# IAM. Two things live here.
#
# 1. A permissions boundary on EVERY role of this stack: the module's function roles (role_permissions_boundary in
#    runners.tf) and the runner's own role below. The module's stock policies are written for an account of their own
#    (ssm:PutParameter and ec2:CreateTags on "*", for example). This account also runs other workloads, so the boundary
#    caps each role at a few services and then denies, by explicit Deny, any touch of a parameter, instance, network,
#    queue, log group or role that is not this stack's. A role's effective permissions are its policies AND the
#    boundary, so no module upgrade can widen them past it.
#
# 2. The runner's instance role, created here instead of by the module (iam_overrides), with only what the module's
#    start script needs on a pre-built image with metadata tags on: read its config, read and delete its own one-job
#    token, and terminate its own instance. No DescribeTags, no CloudWatch, no SSM session. A job cannot use even that:
#    the image drops the job user's traffic to the metadata service (ami/provision.sh), and the hop limit of 1 keeps
#    any container off it too.

data "aws_iam_policy_document" "boundary" {
  statement {
    sid    = "ServiceCeiling"
    effect = "Allow"
    actions = [
      "ec2:*",
      "ssm:*",
      "sqs:*",
      "logs:*",
      "iam:PassRole",
      "kms:Decrypt",
      "kms:GenerateDataKey",
    ]
    resources = ["*"]
  }

  # Parameters: only this stack's root, which holds the App's parameters, the runner config and the one-job tokens.
  statement {
    sid    = "OnlyOwnParameters"
    effect = "Deny"
    actions = [
      "ssm:PutParameter",
      "ssm:DeleteParameter",
      "ssm:DeleteParameters",
      "ssm:GetParameter",
      "ssm:GetParameters",
      "ssm:GetParametersByPath",
      "ssm:GetParameterHistory",
      "ssm:LabelParameterVersion",
      "ssm:UnlabelParameterVersion",
      "ssm:AddTagsToResource",
      "ssm:RemoveTagsFromResource",
    ]
    not_resources = [local.ssm_arn, "${local.ssm_arn}/*"]
  }

  # Instances: only those tagged with this stack's environment. Tags written in the launch call itself
  # (ec2:CreateAction) are how a new instance gets that tag, so they pass.
  statement {
    sid    = "OnlyOwnInstances"
    effect = "Deny"
    actions = [
      "ec2:TerminateInstances",
      "ec2:StopInstances",
      "ec2:StartInstances",
      "ec2:RebootInstances",
      "ec2:ModifyInstanceAttribute",
      "ec2:ModifyInstanceMetadataOptions",
      "ec2:AssociateIamInstanceProfile",
      "ec2:ReplaceIamInstanceProfileAssociation",
      "ec2:CreateTags",
      "ec2:DeleteTags",
    ]
    resources = ["*"]

    condition {
      test     = "StringNotEquals"
      variable = "aws:ResourceTag/ghr:environment"
      values   = [var.prefix]
    }
    condition {
      test     = "StringNotEquals"
      variable = "ec2:CreateAction"
      values   = ["RunInstances", "CreateFleet"]
    }
  }

  # Launches: only into this VPC's subnets, security groups and network interfaces. The Null test keeps the deny to
  # resources that carry the key, so a CreateFleet authorisation step without it is not refused by accident.
  statement {
    sid     = "OnlyOwnNetwork"
    effect  = "Deny"
    actions = ["ec2:RunInstances", "ec2:CreateFleet"]
    resources = [
      "arn:${local.partition}:ec2:*:*:subnet/*",
      "arn:${local.partition}:ec2:*:*:security-group/*",
      "arn:${local.partition}:ec2:*:*:network-interface/*",
    ]

    condition {
      test     = "StringNotEquals"
      variable = "ec2:Vpc"
      values   = [aws_vpc.this.arn]
    }
    condition {
      test     = "Null"
      variable = "ec2:Vpc"
      values   = ["false"]
    }
  }

  # Instance profiles: only the runner's role can be handed to an instance. Its ARN is built from its name, not read
  # from the role, because the role carries this boundary (a reference would be a cycle).
  statement {
    sid           = "OnlyOwnRunnerRole"
    effect        = "Deny"
    actions       = ["iam:PassRole"]
    not_resources = [local.runner_role_arn]
  }

  # Queues: only this stack's (the module names them <prefix>-…).
  statement {
    sid           = "OnlyOwnQueues"
    effect        = "Deny"
    actions       = ["sqs:*"]
    not_resources = ["arn:${local.partition}:sqs:${var.aws_region}:${local.account}:${var.prefix}-*"]
  }

  # Logs: only this stack's function log groups.
  statement {
    sid           = "OnlyOwnLogs"
    effect        = "Deny"
    actions       = ["logs:*"]
    not_resources = ["arn:${local.partition}:logs:${var.aws_region}:${local.account}:log-group:/aws/lambda/${var.prefix}-*"]
  }

  # Keys: only through SSM and SQS, for this stack's SecureString parameters and encrypted queues.
  statement {
    sid       = "KeysOnlyThroughOwnServices"
    effect    = "Deny"
    actions   = ["kms:Decrypt", "kms:GenerateDataKey"]
    resources = ["*"]

    condition {
      test     = "StringNotEquals"
      variable = "kms:ViaService"
      values   = ["ssm.${var.aws_region}.amazonaws.com", "sqs.${var.aws_region}.amazonaws.com"]
    }
  }
}

resource "aws_iam_policy" "boundary" {
  name        = "${var.prefix}-boundary"
  path        = "/${var.prefix}/"
  description = "Permissions boundary of every ${var.prefix} role: own parameters, instances, VPC, queues and logs only."
  policy      = data.aws_iam_policy_document.boundary.json
}

data "aws_iam_policy_document" "runner_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

locals {
  runner_role_arn = "arn:${local.partition}:iam::${local.account}:role/${var.prefix}/${var.prefix}-runner"
}

resource "aws_iam_role" "runner" {
  name                 = "${var.prefix}-runner"
  path                 = "/${var.prefix}/"
  assume_role_policy   = data.aws_iam_policy_document.runner_trust.json
  permissions_boundary = aws_iam_policy.boundary.arn
}

data "aws_iam_policy_document" "runner" {
  # The runner's config (run_as, agent mode, token path), which the module writes and the start script reads.
  statement {
    sid       = "ReadRunnerConfig"
    actions   = ["ssm:GetParameter", "ssm:GetParameters", "ssm:GetParametersByPath"]
    resources = [local.runner_config_arn, "${local.runner_config_arn}/*"]
  }

  # The one-job JIT config, which the scale-up function writes per instance: this instance's only (the parameter is
  # tagged with its instance id), read once and deleted.
  statement {
    sid       = "ReadOwnToken"
    actions   = ["ssm:GetParameter", "ssm:GetParameters", "ssm:DeleteParameter"]
    resources = ["${local.runner_tokens_arn}/*"]

    condition {
      test     = "StringLike"
      variable = "ec2:SourceInstanceARN"
      values   = ["*/$${aws:ResourceTag/InstanceId}"]
    }
  }

  # When the job ends, the start script terminates its own instance, and only its own.
  statement {
    sid       = "TerminateSelf"
    actions   = ["ec2:TerminateInstances"]
    resources = ["*"]

    condition {
      test     = "StringEquals"
      variable = "aws:ARN"
      values   = ["$${ec2:SourceInstanceARN}"]
    }
  }
}

resource "aws_iam_role_policy" "runner" {
  name   = "runner"
  role   = aws_iam_role.runner.id
  policy = data.aws_iam_policy_document.runner.json
}

resource "aws_iam_instance_profile" "runner" {
  name = "${var.prefix}-runner"
  path = "/${var.prefix}/"
  role = aws_iam_role.runner.name
}
