# The spend ceiling. Two layers:
#   - a monthly budget that mails at 80% of actual spend and at 100% of forecast spend, and
#   - a budget action that, at 100% of actual spend, attaches a deny of RunInstances and CreateFleet to the scale-up
#     function's role, so no new instance starts until the operator detaches it (README, "When the budget stops").
# The concurrent-instance cap (runners.tf) bounds the burn rate; the action bounds the month. Billing data lags by
# several hours, so the stop lands after the line, by at most a few hours of the capped burn.
#
# What the budget measures: spot usage of the runner types in this region (UsageType "<region code>-SpotUsage:<type>").
# A cost-allocation tag would also catch the small fixed costs, but a member account of an organisation cannot
# activate one itself (the organisation's management account must), so the filter uses the usage type, which needs no
# activation. Spot instance-hours are about nine tenths of this stack's cost (README, cost table).

locals {
  # Billing's region codes for usage types. Extend for another region.
  usage_region_code = {
    "eu-west-1"    = "EU"
    "eu-west-2"    = "EUW2"
    "eu-west-3"    = "EUW3"
    "eu-central-1" = "EUC1"
    "eu-north-1"   = "EUN1"
    "us-east-1"    = "USE1"
    "us-east-2"    = "USE2"
    "us-west-2"    = "USW2"
  }
  spot_usage_types = [for t in var.instance_types : "${local.usage_region_code[var.aws_region]}-SpotUsage:${t}"]
}

resource "aws_budgets_budget" "runners" {
  name         = "${var.prefix}-monthly"
  budget_type  = "COST"
  limit_amount = format("%.2f", var.monthly_budget_usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  cost_filter {
    name   = "UsageType"
    values = local.spot_usage_types
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.alert_emails
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = var.alert_emails
  }
}

data "aws_iam_policy_document" "stop_scale_up" {
  statement {
    sid       = "BudgetStop"
    effect    = "Deny"
    actions   = ["ec2:RunInstances", "ec2:CreateFleet"]
    resources = ["*"]
  }
}

resource "aws_iam_policy" "stop_scale_up" {
  name        = "${var.prefix}-budget-stop"
  path        = "/${var.prefix}/"
  description = "Attached by the budget action at 100% of the month's ceiling: no new runner instance starts."
  policy      = data.aws_iam_policy_document.stop_scale_up.json
}

data "aws_iam_policy_document" "budget_action_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["budgets.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [local.account]
    }
  }
}

resource "aws_iam_role" "budget_action" {
  count = var.runners_enabled ? 1 : 0

  name                 = "${var.prefix}-budget-action"
  path                 = "/${var.prefix}/"
  assume_role_policy   = data.aws_iam_policy_document.budget_action_trust.json
  permissions_boundary = aws_iam_policy.budget_action_boundary.arn
}

# The budget's role may attach and detach the one stop policy on the one scale-up role, and nothing else.
data "aws_iam_policy_document" "budget_action" {
  count = var.runners_enabled ? 1 : 0

  statement {
    actions   = ["iam:AttachRolePolicy", "iam:DetachRolePolicy"]
    resources = [module.runners[0].runners.role_scale_up.arn]

    condition {
      test     = "ArnEquals"
      variable = "iam:PolicyARN"
      values   = [aws_iam_policy.stop_scale_up.arn]
    }
  }
}

data "aws_iam_policy_document" "budget_action_boundary" {
  statement {
    actions   = ["iam:AttachRolePolicy", "iam:DetachRolePolicy"]
    resources = ["arn:${local.partition}:iam::${local.account}:role/${var.prefix}/*"]

    condition {
      test     = "ArnEquals"
      variable = "iam:PolicyARN"
      values   = [aws_iam_policy.stop_scale_up.arn]
    }
  }
}

resource "aws_iam_policy" "budget_action_boundary" {
  name   = "${var.prefix}-budget-action-boundary"
  path   = "/${var.prefix}/"
  policy = data.aws_iam_policy_document.budget_action_boundary.json
}

resource "aws_iam_role_policy" "budget_action" {
  count = var.runners_enabled ? 1 : 0

  name   = "attach-stop"
  role   = aws_iam_role.budget_action[0].id
  policy = data.aws_iam_policy_document.budget_action[0].json
}

resource "aws_budgets_budget_action" "stop" {
  count = var.runners_enabled ? 1 : 0

  budget_name        = aws_budgets_budget.runners.name
  action_type        = "APPLY_IAM_POLICY"
  approval_model     = "AUTOMATIC"
  notification_type  = "ACTUAL"
  execution_role_arn = aws_iam_role.budget_action[0].arn

  action_threshold {
    action_threshold_type  = "PERCENTAGE"
    action_threshold_value = 100
  }

  definition {
    iam_action_definition {
      policy_arn = aws_iam_policy.stop_scale_up.arn
      roles      = [module.runners[0].runners.role_scale_up.name]
    }
  }

  dynamic "subscriber" {
    for_each = var.alert_emails
    content {
      address           = subscriber.value
      subscription_type = "EMAIL"
    }
  }
}
