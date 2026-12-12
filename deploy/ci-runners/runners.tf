# The runners: the maintained github-aws-runners module, pinned to one exact version (an upgrade changes its
# functions, its IAM and the start script baked into the image at once, so it is a reviewed edit of this line, of
# fetch-lambdas.sh's MODULE_VERSION and digests, and a fresh image).
#
# What it builds here: a webhook (API Gateway HTTP API and a function) that GitHub calls for every workflow_job event
# of the App's installation; a queue; a scale-up function that, for each queued job carrying the runner label of the
# one allowed repository, mints a just-in-time runner configuration, stores it as this instance's one-job token and
# starts ONE spot instance from the pre-built image; and a scale-down function that removes runners that never got a
# job. The instance runs one job, then terminates itself. Nothing stays warm.

module "runners" {
  source  = "github-aws-runners/github-runner/aws"
  version = "8.1.2"
  count   = var.runners_enabled ? 1 : 0

  aws_region = var.aws_region
  vpc_id     = aws_vpc.this.id
  subnet_ids = aws_subnet.public[*].id
  prefix     = var.prefix
  tags       = local.tags

  # The GitHub App, from three SecureString parameters the operator creates (README, step 5). The module reads them
  # at run time; nothing of the key passes through a Terraform variable or the state.
  github_app = {
    key_base64_ssm     = { name = local.app_parameters.github_app_key_base64, arn = "arn:${local.partition}:ssm:${var.aws_region}:${local.account}:parameter${local.app_parameters.github_app_key_base64}" }
    id_ssm             = { name = local.app_parameters.github_app_id, arn = "arn:${local.partition}:ssm:${var.aws_region}:${local.account}:parameter${local.app_parameters.github_app_id}" }
    webhook_secret_ssm = { name = local.app_parameters.github_app_webhook_secret, arn = "arn:${local.partition}:ssm:${var.aws_region}:${local.account}:parameter${local.app_parameters.github_app_webhook_secret}" }
  }

  # One repository, through an organisation runner group that the operator limits to it (README, step 1). The App
  # then needs only the organisation permission "Self-hosted runners", not the repository's Administration.
  enable_organization_runners = true
  runner_group_name           = var.runner_group_name
  repository_white_list       = [var.github_repository]
  runner_extra_labels         = [var.runner_label]
  runner_name_prefix          = "${var.runner_label}-"

  # One job per instance, registered just in time, never kept warm.
  enable_ephemeral_runners      = true
  enable_jit_config             = true
  delay_webhook_event           = 0
  disable_runner_autoupdate     = true
  runners_maximum_count         = var.max_concurrent_instances
  enable_job_queued_check       = true
  eventbridge                   = { enable = false }
  enable_runner_binaries_syncer = false

  # Graviton, on spot, drawing from several types and every AZ of the VPC.
  runner_architecture           = "arm64"
  instance_types                = var.instance_types
  instance_target_capacity_type = "spot"
  instance_allocation_strategy  = "price-capacity-optimized"
  # The Spot service-linked role comes from spot.tf, so the scale-up function needs no iam:CreateServiceLinkedRole.
  create_service_linked_role_spot = false

  # The pre-built image (ami/runner.pkr.hcl): the runner, Node, the toolchain and the start script are in it, so the
  # instance needs no user data.
  enable_userdata = false
  runner_os       = "linux"
  runner_run_as   = "runner"
  ami = {
    filter = { name = [var.ami_name_filter], state = ["available"] }
    owners = var.ami_owners
  }
  block_device_mappings = [{
    device_name = "/dev/sda1"
    volume_size = var.root_volume_gb
    volume_type = "gp3"
    encrypted   = true
  }]

  # The instance: IMDSv2 only, one hop (no container reaches it), tags readable from metadata so the start script
  # needs no DescribeTags. A public address and no NAT (network.tf).
  runner_metadata_options = {
    instance_metadata_tags      = "enabled"
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }
  associate_public_ipv4_address = true
  enable_ssm_on_runners         = false
  enable_cloudwatch_agent       = false

  # No ingress (the module's group has none), and egress to HTTP and HTTPS only: GitHub, npm, the browser download and
  # the AWS APIs the start script calls. DNS and time go to the VPC resolver and the time service, which security
  # groups do not filter.
  runner_egress_rules = [
    {
      cidr_blocks      = ["0.0.0.0/0"]
      ipv6_cidr_blocks = null
      prefix_list_ids  = null
      from_port        = 443
      to_port          = 443
      protocol         = "tcp"
      security_groups  = null
      self             = null
      description      = "HTTPS out"
    },
    {
      cidr_blocks      = ["0.0.0.0/0"]
      ipv6_cidr_blocks = null
      prefix_list_ids  = null
      from_port        = 80
      to_port          = 80
      protocol         = "tcp"
      security_groups  = null
      self             = null
      description      = "HTTP out (package mirrors)"
    },
  ]

  # Every role the module creates is held inside the boundary (iam.tf); the runner's own role is ours.
  role_permissions_boundary = aws_iam_policy.boundary.arn
  iam_overrides = {
    override_instance_profile = true
    instance_profile_name     = aws_iam_instance_profile.runner.name
    override_runner_role      = true
    runner_role_arn           = aws_iam_role.runner.arn
  }

  # The module's functions, from the release bundles fetch-lambdas.sh downloads by pinned digest.
  webhook_lambda_zip        = "${path.module}/lambdas/webhook.zip"
  runners_lambda_zip        = "${path.module}/lambdas/runners.zip"
  logging_retention_in_days = var.log_retention_days
}
