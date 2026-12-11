// The spot runners' isolation pins (fast-merge spec §15, track B as revised for AWS spot runners, D-TBD-spot-runners).
//
// `deploy/ci-runners/` is a Terraform root and a Packer template that build ephemeral Graviton spot runners for this
// public repository in an AWS account that also runs other things. What keeps those other things safe, and keeps a
// job from reaching anything but GitHub and the package registries, is a handful of settings that are one keystroke
// from gone: IMDSv2 with a hop limit of 1, a security group with no ingress and a short egress list, a VPC of its own
// with no NAT and no peering, a permissions boundary on every role, an instance role that can touch only its own
// instance and its own parameters, ephemeral JIT runners on spot, a cap on concurrent instances, and a budget whose
// action stops new instances. Each `it` below reads the tracked files as text and pins one of them, so deleting or
// loosening it is a red suite, not a review comment. Nothing here runs Terraform or Packer: CI has neither, and the
// pins are about what the files SAY, which is what an apply would do.
//
// Red-first (measured when this file landed): every case was red with `deploy/ci-runners/` absent, and the mutation
// rows at the end of the file were each measured red by editing the named line and green on revert.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = path.join(REPO, 'deploy', 'ci-runners');
const read = (rel: string): string => readFileSync(path.join(DIR, rel), 'utf8');

/** Every `.tf` file of the root, concatenated, comments stripped (a pin must not be satisfied by a comment). */
function terraform(): string {
  return readdirSync(DIR).filter((f) => f.endsWith('.tf')).sort()
    .map((f) => stripComments(read(f))).join('\n');
}

function stripComments(text: string): string {
  return text.split('\n').map((line) => {
    // Drop `#` and `//` comments outside a string. HCL here never puts `#` inside a string except in
    // the budget's usage-type map, which uses no `#`, so a plain scan is enough.
    let inString = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"' && line[i - 1] !== '\\') inString = !inString;
      if (!inString && (c === '#' || (c === '/' && line[i + 1] === '/'))) return line.slice(0, i);
    }
    return line;
  }).join('\n');
}

/** The body of the first block (`{ … }`) or list (`[ … ]`) whose header matches `header` (a regex source),
 *  by bracket matching. */
function block(text: string, header: string): string {
  const m = new RegExp(header + String.raw`\s*[{[]`).exec(text);
  if (!m) throw new Error(`no block matches /${header}/`);
  const open = m[0][m[0].length - 1];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  for (let i = m.index + m[0].length - 1; i < text.length; i++) {
    if (text[i] === open) depth++;
    if (text[i] === close) { depth--; if (depth === 0) return text.slice(m.index + m[0].length, i); }
  }
  throw new Error(`block /${header}/ never closes`);
}

/** The `statement { … }` of a policy document whose `sid` is `sid`. */
function statement(doc: string, sid: string): string {
  const at = doc.search(new RegExp(String.raw`sid\s*=\s*"${sid}"`));
  if (at < 0) throw new Error(`no statement ${sid}`);
  const start = doc.lastIndexOf('statement', at);
  return block(doc.slice(start), 'statement');
}

const attr = (body: string, name: string): string | undefined =>
  new RegExp(String.raw`(?:^|\n)\s*${name}\s*=\s*([^\n]+)`).exec(body)?.[1].trim();

describe('the Terraform root exists and pins its module', () => {
  it('uses the maintained runner module at one exact version', () => {
    const mod = block(terraform(), String.raw`module\s+"runners"`);
    expect(attr(mod, 'source')).toBe('"github-aws-runners/github-runner/aws"');
    // An exact version, never a range: a module upgrade changes Lambdas, IAM and the start script at once.
    expect(attr(mod, 'version')).toMatch(/^"\d+\.\d+\.\d+"$/);
  });

  it('commits the provider lock file, so the providers are pinned by hash too', () => {
    expect(existsSync(path.join(DIR, '.terraform.lock.hcl'))).toBe(true);
    expect(read('.terraform.lock.hcl')).toMatch(/provider "registry\.terraform\.io\/hashicorp\/aws"/);
  });

  it('fetches the Lambda bundles by pinned digest, for the same release as the module', () => {
    const mod = block(terraform(), String.raw`module\s+"runners"`);
    const version = attr(mod, 'version')!.replace(/"/g, '');
    const fetch = read('fetch-lambdas.sh');
    expect(fetch).toContain(`MODULE_VERSION=${version}`);
    for (const zip of ['webhook', 'runners']) {
      expect(fetch, `${zip}.zip has a pinned sha256`).toMatch(new RegExp(`${zip}\\.zip\\s+[0-9a-f]{64}`));
    }
    expect(fetch).toMatch(/sha256sum -c|shasum -a 256 -c/);
  });
});

describe('ephemeral Graviton spot runners, one job each', () => {
  const mod = (): string => block(terraform(), String.raw`module\s+"runners"`);

  it('is ephemeral with JIT configuration', () => {
    expect(attr(mod(), 'enable_ephemeral_runners')).toBe('true');
    expect(attr(mod(), 'enable_jit_config')).toBe('true');
  });

  it('is arm64, on Graviton instance types only', () => {
    expect(attr(mod(), 'runner_architecture')).toBe('"arm64"');
    const types = block(terraform(), String.raw`variable\s+"instance_types"`);
    const listed = [...(attr(types, 'default') ?? '').matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(listed.length).toBeGreaterThanOrEqual(3);
    for (const t of listed) expect(t, `${t} is a Graviton type`).toMatch(/^[a-z]+\d+g[a-z]*\.[a-z0-9]+$/);
    // The validation keeps an operator's tfvars on Graviton too.
    expect(types).toMatch(/validation\s*\{/);
  });

  it('is spot, with no on-demand failover', () => {
    expect(attr(mod(), 'instance_target_capacity_type')).toBe('"spot"');
    expect(mod()).not.toMatch(/enable_runner_on_demand_failover_for_errors\s*=\s*\[\s*"/);
    expect(attr(mod(), 'instance_allocation_strategy')).toBe('"price-capacity-optimized"');
  });

  it('caps concurrent instances with a bounded variable and keeps no warm runners', () => {
    expect(attr(mod(), 'runners_maximum_count')).toBe('var.max_concurrent_instances');
    const cap = block(terraform(), String.raw`variable\s+"max_concurrent_instances"`);
    expect(cap).toMatch(/validation\s*\{[^}]*var\.max_concurrent_instances\s*<=\s*\d+/s);
    expect(terraform()).not.toMatch(/\bpool_config\s*=/);
    expect(terraform()).not.toMatch(/\bidle_config\s*=/);
  });

  it('runs from the pre-built AMI, with the runner binary in the image and no user data', () => {
    expect(attr(mod(), 'enable_userdata')).toBe('false');
    expect(attr(mod(), 'enable_runner_binaries_syncer')).toBe('false');
    expect(attr(mod(), 'runner_run_as')).toBe('"runner"');
  });

  it('serves this one repository, through an organisation runner group, under its own label', () => {
    expect(attr(mod(), 'repository_white_list')).toBe('[var.github_repository]');
    expect(attr(mod(), 'enable_organization_runners')).toBe('true');
    expect(attr(mod(), 'runner_group_name')).toBe('var.runner_group_name');
    expect(attr(mod(), 'runner_extra_labels')).toBe('[var.runner_label]');
  });

  it('reads the GitHub App from parameters the operator creates, never from a Terraform value', () => {
    const app = block(mod(), String.raw`github_app\s*=`);
    for (const k of ['key_base64_ssm', 'id_ssm', 'webhook_secret_ssm']) expect(app).toMatch(new RegExp(`${k}\\s*=`));
    expect(app).not.toMatch(/\bkey_base64\s*=/);
    expect(app).not.toMatch(/\bwebhook_secret\s*=/);
    // A data source over a parameter would copy the private key into the state file.
    expect(terraform()).not.toMatch(/data\s+"aws_ssm_parameter"/);
  });
});

describe('the instance cannot be reached, and its jobs cannot reach the account', () => {
  const mod = (): string => block(terraform(), String.raw`module\s+"runners"`);

  it('requires IMDSv2 with a hop limit of 1 on every runner', () => {
    const md = block(mod(), String.raw`runner_metadata_options\s*=`);
    expect(attr(md, 'http_tokens')).toBe('"required"');
    expect(attr(md, 'http_put_response_hop_limit')).toBe('1');
  });

  it('has a security group with no ingress, and egress to HTTP and HTTPS only', () => {
    const egress = block(mod(), String.raw`runner_egress_rules\s*=`);
    const ports = [...egress.matchAll(/from_port\s*=\s*(\d+)[\s\S]*?to_port\s*=\s*(\d+)/g)].map((m) => `${m[1]}-${m[2]}`);
    expect(ports.sort()).toEqual(['443-443', '80-80']);
    expect(egress).not.toMatch(/protocol\s*=\s*"-1"/);
    expect(terraform()).not.toMatch(/\bingress\s*\{/);
    expect(terraform()).not.toMatch(/type\s*=\s*"ingress"/);
    expect(terraform()).not.toMatch(/aws_vpc_security_group_ingress_rule/);
    // The VPC's default security group is emptied, so nothing attached to it by mistake gets the default rules.
    const def = block(terraform(), String.raw`resource\s+"aws_default_security_group"\s+"\w+"`);
    expect(def).not.toMatch(/ingress|egress/);
  });

  it('lives in a VPC of its own, with no NAT gateway, peering, transit attachment or lookup of an existing network', () => {
    expect(terraform()).toMatch(/resource\s+"aws_vpc"\s+"\w+"/);
    for (const forbidden of ['aws_nat_gateway', 'aws_vpc_peering_connection', 'aws_ec2_transit_gateway_vpc_attachment',
      'aws_vpn_gateway', 'data\\s+"aws_vpc"', 'data\\s+"aws_subnet', 'data\\s+"aws_security_group']) {
      expect(terraform(), forbidden).not.toMatch(new RegExp(forbidden));
    }
    expect(attr(mod(), 'vpc_id')).toBe('aws_vpc.this.id');
    expect(attr(mod(), 'associate_public_ipv4_address')).toBe('true');
  });

  it('gives the runner no SSM session, no CloudWatch agent and no SSH key', () => {
    expect(attr(mod(), 'enable_ssm_on_runners')).toBe('false');
    expect(attr(mod(), 'enable_cloudwatch_agent')).toBe('false');
    expect(mod()).not.toMatch(/\bkey_name\s*=/);
  });

  it('puts a permissions boundary on every role the module creates and on the runner role', () => {
    expect(attr(mod(), 'role_permissions_boundary')).toBe('aws_iam_policy.boundary.arn');
    const role = block(terraform(), String.raw`resource\s+"aws_iam_role"\s+"runner"`);
    expect(attr(role, 'permissions_boundary')).toBe('aws_iam_policy.boundary.arn');
    const ov = block(mod(), String.raw`iam_overrides\s*=`);
    expect(attr(ov, 'override_runner_role')).toBe('true');
    expect(attr(ov, 'runner_role_arn')).toBe('aws_iam_role.runner.arn');
  });

  it('bounds every role to its own parameters, queues, logs, VPC and runner role', () => {
    const b = block(terraform(), String.raw`data\s+"aws_iam_policy_document"\s+"boundary"`);
    for (const sid of ['OnlyOwnParameters', 'OnlyOwnInstances', 'OnlyOwnNetwork', 'OnlyOwnRunnerRole', 'OnlyOwnQueues', 'OnlyOwnLogs']) {
      const st = statement(b, sid);
      expect(attr(st, 'effect'), sid).toBe('"Deny"');
    }
    // No service beyond what the module's functions and the runner use.
    const ceiling = statement(b, 'ServiceCeiling');
    const list = /actions\s*=\s*\[([^\]]*)\]/.exec(ceiling)?.[1] ?? '';
    const actions = [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(actions.length).toBeGreaterThan(0);
    for (const a of actions) {
      expect(a, `${a} is within the ceiling's services`).toMatch(/^(ec2|ssm|sqs|logs):\*$|^kms:(Decrypt|GenerateDataKey)$|^iam:PassRole$/);
    }
  });

  it('lets the runner role touch only its own instance and its own parameters', () => {
    const doc = block(terraform(), String.raw`data\s+"aws_iam_policy_document"\s+"runner"`);
    const lists = [...doc.matchAll(/\bactions\s*=\s*\[([^\]]*)\]/g)].map((m) => m[1]).join(' ');
    const actions = [...lists.matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort();
    expect([...new Set(actions)]).toEqual([
      'ec2:TerminateInstances',
      'ssm:DeleteParameter', 'ssm:GetParameter', 'ssm:GetParameters', 'ssm:GetParametersByPath',
    ]);
    // Terminate is limited to the caller's own instance.
    expect(doc).toMatch(/aws:ARN[\s\S]*ec2:SourceInstanceARN/);
  });
});

describe('the spend ceiling', () => {
  it('has a monthly budget with an 80% alarm', () => {
    const b = block(terraform(), String.raw`resource\s+"aws_budgets_budget"\s+"\w+"`);
    expect(attr(b, 'limit_amount')).toMatch(/var\.monthly_budget_usd/);
    expect(attr(b, 'time_unit')).toBe('"MONTHLY"');
    expect(b).toMatch(/threshold\s*=\s*80\b/);
    expect(block(terraform(), String.raw`variable\s+"monthly_budget_usd"`)).toMatch(/default\s*=\s*300\b/);
  });

  it('stops new instances automatically at 100% by attaching a deny to the scale-up role', () => {
    const a = block(terraform(), String.raw`resource\s+"aws_budgets_budget_action"\s+"\w+"`);
    expect(attr(a, 'action_type')).toBe('"APPLY_IAM_POLICY"');
    expect(attr(a, 'approval_model')).toBe('"AUTOMATIC"');
    expect(block(a, String.raw`action_threshold`)).toMatch(/action_threshold_value\s*=\s*100\b/);
    const deny = block(terraform(), String.raw`data\s+"aws_iam_policy_document"\s+"stop_scale_up"`);
    expect(deny).toMatch(/effect\s*=\s*"Deny"/);
    expect(deny).toMatch(/"ec2:RunInstances"/);
    expect(deny).toMatch(/"ec2:CreateFleet"/);
  });
});

describe('tags and account neutrality', () => {
  it('tags every provider-created resource ci-runners', () => {
    const provider = block(terraform(), String.raw`provider\s+"aws"`);
    expect(block(provider, 'default_tags')).toMatch(/tags\s*=\s*local\.tags/);
    expect(terraform()).toMatch(/"ci-runners"\s*=\s*"true"/);
    expect(attr(block(terraform(), String.raw`module\s+"runners"`), 'tags')).toBe('local.tags');
  });

  it('gives no variable a default that names an account, a region, a repository or a person', () => {
    for (const name of ['aws_region', 'github_repository', 'alert_emails']) {
      const v = block(terraform(), String.raw`variable\s+"${name}"`);
      expect(v, name).not.toMatch(/\bdefault\s*=/);
    }
  });

  it('tracks no state, no variable file, no backend values and no account number', () => {
    const tracked = execFileSync('git', ['ls-files', 'deploy/ci-runners'], { cwd: REPO }).toString().trim().split('\n');
    for (const f of tracked) {
      expect(f).not.toMatch(/\.tfstate|\.tfvars$|backend\.hcl$|\.pem$|\.zip$|manifest\.json$/);
      const text = statSync(path.join(REPO, f)).isFile() ? readFileSync(path.join(REPO, f), 'utf8') : '';
      // Twelve-digit runs are AWS account ids. The one allowed is Canonical's public image owner, named as such.
      const ids = [...text.matchAll(/(?<![0-9a-f])\d{12}(?![0-9a-f])/g)].map((m) => m[0]).filter((id) => id !== '099720109477');
      expect(ids, `${f} names an account id`).toEqual([]);
      expect(text, f).not.toMatch(/arn:aws:[a-z0-9-]+:[a-z0-9-]*:\d{12}:/);
    }
    expect(tracked).toContain('deploy/ci-runners/.gitignore');
    const ignore = read('.gitignore');
    for (const pat of ['.terraform/', '*.tfstate', '*.tfvars', '*.zip', '*_override.tf']) expect(ignore).toContain(pat);
  });
});

describe('the Packer image', () => {
  const pkr = (): string => stripComments(read('ami/runner.pkr.hcl'));

  it('builds Ubuntu 24.04 arm64 from Canonical, pinned plugin, tagged ci-runners', () => {
    expect(pkr()).toMatch(/ubuntu-noble-24\.04-arm64-server-\*/);
    expect(pkr()).toMatch(/owners\s*=\s*\["099720109477"\]/);
    expect(pkr()).toMatch(/version\s*=\s*"=\s*\d+\.\d+\.\d+"/);
    expect(pkr()).toMatch(/"ci-runners"\s*=\s*"true"/);
  });

  it('requires IMDSv2 with a hop limit of 1 on the build instance and on every instance launched from the image', () => {
    const md = block(pkr(), 'metadata_options');
    expect(attr(md, 'http_tokens')).toBe('"required"');
    expect(attr(md, 'http_put_response_hop_limit')).toBe('1');
    expect(attr(pkr(), 'imds_support')).toBe('"v2.0"');
    expect(attr(pkr(), 'encrypt_boot')).toBe('true');
  });

  it('installs the runner and both Node versions by pinned sha256', () => {
    const p = pkr();
    for (const v of ['runner_sha256', 'node_primary_sha256', 'node_floor_sha256']) {
      expect(attr(block(p, String.raw`variable\s+"${v}"`), 'default'), v).toMatch(/^"[0-9a-f]{64}"$/);
    }
    expect(attr(block(p, String.raw`variable\s+"node_primary_version"`), 'default')).toBe('"22.24.0"');
    expect(attr(block(p, String.raw`variable\s+"node_floor_version"`), 'default')).toBe('"22.16.0"');
    const sh = read('ami/provision.sh');
    expect(sh).toMatch(/sha256sum -c/);
  });

  it('gives the job user no sudo, no docker and no route to the instance metadata service', () => {
    const sh = read('ami/provision.sh');
    expect(sh).toMatch(/useradd[^\n]*\brunner\b/);
    expect(sh).not.toMatch(/sudoers|usermod[^\n]*-aG?\s*(sudo|docker|wheel|adm)/);
    expect(sh).not.toMatch(/docker-ce|docker\.io|containerd/);
    expect(sh).toMatch(/meta skuid "?runner"?[^\n]*169\.254\.169\.254[^\n]*reject/);
    expect(sh).toMatch(/fd00:ec2::254/);
  });

  it('bakes the pre-job hook, which refuses any job the policy does not admit', () => {
    const sh = read('ami/provision.sh');
    expect(sh).toMatch(/ACTIONS_RUNNER_HOOK_JOB_STARTED=\/opt\/ccrc-ci\/job-started\.sh/);
    expect(read('ami/job-started.sh')).toMatch(/exec \/opt\/ccrc-ci\/node\/bin\/node \/opt\/ccrc-ci\/job-policy\.mjs hook/);
  });
});
