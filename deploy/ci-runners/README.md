# Spot runners on AWS

Ephemeral Graviton (arm64) spot instances that run this repository's merge-queue jobs and the culprit's bisect, one job
per instance, created when a job asks for one and terminated when it ends. Nothing stays warm. The design is the
fast-merge spec's track B (`docs/superpowers/specs/2026-12-10-fast-merge-design.md`, §15); the steps that switch it on
are the plan's P2 (`docs/superpowers/plans/2026-12-10-fast-merge.md`). Until the operator sets `CI_POOL_EVENTS`, no
workflow routes a job here.

What is in this directory:

| File | What it is |
|---|---|
| `main.tf`, `variables.tf`, `outputs.tf`, `versions.tf`, `backend.tf` | The Terraform root. No value in it names an account, a region, the repository or a person |
| `network.tf` | The runners' own VPC: three public subnets, an internet gateway, no NAT gateway, the default security group emptied |
| `iam.tf` | The permissions boundary on every role of the stack, and the runner's own minimal role |
| `runners.tf` | The maintained [`github-aws-runners`](https://github.com/github-aws-runners/terraform-aws-github-runner) module, pinned to one version: ephemeral JIT runners on spot |
| `spot.tf` | EC2 Spot's service-linked role |
| `budget.tf` | The monthly budget, its 80% alarm, and the action that stops new instances at 100% |
| `fetch-lambdas.sh` | Downloads the module's two Lambda bundles and checks their pinned sha256 |
| `ami/runner.pkr.hcl`, `ami/provision.sh` | The image: Ubuntu 24.04 arm64, the runner, Node 22.24.0 and 22.16.0, the server suite's packages, Chromium, a warm npm cache |
| `ami/job-policy.mjs`, `ami/job-started.sh` | The pre-job hook baked into the image, which refuses every job that is not a trusted row of spec §15.1 |

`server/test/ci-runners-isolation.test.ts` and `server/test/ci-runners-job-policy.test.ts` pin the isolation properties
and the hook's rule.

## How it isolates

- **Its own VPC.** Nothing peers with it, nothing else of the account lives in it, and no resource of this stack looks
  up an existing network. Each runner has a public address and a security group with **no ingress** and egress to TCP
  443 and 80 only.
- **Why no NAT gateway.** A NAT gateway costs about 35 USD a month per AZ before any traffic, plus a charge per GB.
  It would buy a private address for each runner, but the empty ingress list already makes the public address useless
  to anyone else, and the runners' traffic goes to GitHub, npm and the browser download on the internet anyway. VPC
  endpoints would cost about 8 USD a month each per AZ and would carry only the start script's two SSM calls.
- **IMDSv2 only, hop limit 1**, on the image and on the launch template, so no container reaches the metadata service.
  The image also drops the job user's own traffic to it (an nftables rule keyed on the `runner` user), and the job user
  has no sudo and no docker group. So a job's steps never hold an AWS credential.
- **The instance role** may read its config parameters, read and delete its own one-job token, and terminate its own
  instance. Nothing else.
- **A permissions boundary on every role** (the module's functions and the runner's): it caps each at EC2, SSM, SQS,
  CloudWatch Logs, `iam:PassRole` and KMS through SSM and SQS, then denies any parameter outside this stack's root, any
  instance not tagged with this stack's environment, any launch outside this VPC, any role but the runner's, and any
  queue or log group not named for this stack. A module upgrade cannot widen a role past it.
- **One job per instance.** The runner registers just in time for one job, the pre-job hook checks that job against
  spec §15.1 before any step runs, and the instance terminates itself afterwards.
- **One repository.** The webhook ignores every other repository, the runners register into an organisation runner
  group limited to this repository, and the hook refuses any other.
- **Spend.** At most `max_concurrent_instances` (20) instances at once. A monthly budget (300 USD) mails at 80% of
  actual spend and at 100% of forecast spend, and at 100% of actual spend attaches a deny of `RunInstances` and
  `CreateFleet` to the scale-up function's role. The budget measures spot usage of the runner types: a member account of
  an organisation cannot activate a cost-allocation tag itself.
- **Tags.** Every resource carries `ci-runners = true`.

## Where the private values live

In a directory of the operator's own, **outside this repository**: `terraform.tfvars` (from `terraform.tfvars.example`),
`backend.hcl` (the state bucket, key, region and lock table), and a small bootstrap that creates the state bucket and
the lock table. The GitHub App's key and the webhook secret never touch a file in either place: they go straight into
SSM (step 5).

## Operator steps, in order

Run these from a shell of your own, never from a session. `<private>` is your private directory, `<owner>/<repo>` this
repository, `<org>` its organisation, and `AWS_PROFILE` names your credentials for the runners' account.

**1. The runner group** (once):

```
gh auth refresh -h github.com -s admin:org
REPO_ID=$(gh api repos/<owner>/<repo> --jq .id)
gh api -X POST orgs/<org>/actions/runner-groups -f name=ccrc-spot -f visibility=selected \
  -F allows_public_repositories=true -F "selected_repository_ids[]=$REPO_ID" --jq .id
```

Check, in the organisation's Actions settings, that fork pull-request workflows still "Require approval for all external
contributors".

**2. The GitHub App** (once). In the organisation's settings: Developer settings, GitHub Apps, New GitHub App.
- Name: any free name. Homepage URL: this repository's URL.
- Webhook: untick **Active** for now (step 7 turns it on).
- Repository permissions: **Actions: Read-only**, **Checks: Read-only**, **Metadata: Read-only**.
- Organization permissions: **Self-hosted runners: Read and write**. Nothing else.
- Where can this App be installed: **Only on this account**.

Create it and note the App ID. Generate a private key (a `.pem` download). Install the App on the organisation with
**Only select repositories**, and pick this repository.

**3. The state bucket and lock table** (once):

```
cd <private>/bootstrap && terraform init && terraform apply
```

**4. The network, the boundary and the budget** (from a checkout of `main`). Keep Terraform's working directory
outside the checkout: the repository's text-scanning tests walk `deploy/`, and a provider binary there breaks them.

```
cd deploy/ci-runners
export TF_DATA_DIR=<private>/tf-data      # an absolute path; keep it set for every later step
./fetch-lambdas.sh
terraform init -backend-config=<private>/backend.hcl
terraform apply -var-file=<private>/terraform.tfvars -var runners_enabled=false
```

**5. The App's three parameters in SSM, by the operator only.** The key goes from the `.pem` into SSM through a file
only you can read, never through a command line or a Terraform value:

```
P=/github-action-runners/ci-runners/app
umask 077; T=$(mktemp -d)
aws ssm put-parameter --name "$P/github_app_id" --type SecureString --value '<app id>' --tags Key=ci-runners,Value=true
base64 < <path to the .pem> | tr -d '\n' > "$T/key"
aws ssm put-parameter --name "$P/github_app_key_base64" --type SecureString --value "file://$T/key" --tags Key=ci-runners,Value=true
openssl rand -hex 32 > "$T/webhook-secret"
aws ssm put-parameter --name "$P/github_app_webhook_secret" --type SecureString --value "file://$T/webhook-secret" --tags Key=ci-runners,Value=true
```

Keep `$T/webhook-secret` for step 7, then `rm -rf "$T"`, and delete the `.pem` or move it to your password manager.

**6. The image** (and again at least monthly, because the runner's self-update is off). Packer reads the runner
module's start script from `$TF_DATA_DIR/modules/runners`, so it is the pinned version's:

```
packer init ami
packer build -var region=<region> -var github_repository=<owner>/<repo> \
  -var subnet_id=$(terraform output -raw image_build_subnet_id) ami
```

**7. The runners, then the webhook:**

```
terraform apply -var-file=<private>/terraform.tfvars
terraform output -raw webhook_endpoint
```

In the App's settings: tick Webhook **Active**, set the URL to that endpoint, the secret to the contents of
`$T/webhook-secret`, content type `application/json`, and under Subscribe to events tick **Workflow job** only. Save.

**8. Canary and switch.** The plan's P2 steps: the canary, the negative test, one full run, then
`CI_POOL_EVENTS=["merge_group","workflow_run"]`. The way back at any time:

```
gh variable set CI_POOL_EVENTS --repo <owner>/<repo> --body '[]'
```

## When the budget stops

At 100% of the month's ceiling the budget action attaches `ci-runners-budget-stop` to the scale-up function's role, and
no new instance starts; queued jobs wait, so set `CI_POOL_EVENTS` to `[]` to send them to hosted runners. To resume
after raising the ceiling or at the month's turn:

```
aws budgets describe-budget-actions-for-budget --account-id <account> --budget-name ci-runners-monthly --query 'Actions[].ActionId'
aws budgets execute-budget-action --account-id <account> --budget-name ci-runners-monthly --action-id <id> --execution-type REVERSE_BUDGET_ACTION
```

## Teardown

`terraform destroy -var-file=<private>/terraform.tfvars` removes everything it created, the Spot service-linked role
included. Then delete the three SSM parameters, deregister the images and their snapshots, and delete the App and the
runner group.
