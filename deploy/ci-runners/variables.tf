# Inputs. Anything that names the account, the organisation, the repository or a person has NO default: it comes from
# the operator's private terraform.tfvars (README, "Where the private values live"). The defaults below are design
# values from the fast-merge spec, not facts about any deployment.

variable "aws_region" {
  description = "Region the runners, their network and their functions live in."
  type        = string
}

variable "github_repository" {
  description = "The one repository the runners serve, as owner/name. The webhook ignores every other repository."
  type        = string

  validation {
    condition     = can(regex("^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$", var.github_repository))
    error_message = "github_repository must be owner/name."
  }
}

variable "alert_emails" {
  description = "Who the budget alarm and the budget stop notify."
  type        = list(string)

  validation {
    condition     = length(var.alert_emails) > 0
    error_message = "At least one address must hear the budget alarm."
  }
}

variable "prefix" {
  description = "Prefix of every resource name, and the ghr:environment tag the permissions boundary keys on."
  type        = string
  default     = "ci-runners"
}

variable "runners_enabled" {
  description = "false creates only the network, the boundary and the budget (step 4 of the README), so the image can be built inside the VPC before any runner exists."
  type        = bool
  default     = true
}

variable "runner_group_name" {
  description = "The organisation runner group, limited to the one repository (README, step 1)."
  type        = string
  default     = "ccrc-spot"
}

variable "runner_label" {
  description = "The label a job names to run here. The runners also carry self-hosted, linux and arm64."
  type        = string
  default     = "ccrc-spot"
}

variable "instance_types" {
  description = "Graviton types the spot request may draw from, 4 vCPU each like the hosted standard runner. More types mean deeper spot capacity."
  type        = list(string)
  default     = ["c7g.xlarge", "c8g.xlarge", "m7g.xlarge", "m8g.xlarge"]

  validation {
    condition     = length(var.instance_types) > 0 && alltrue([for t in var.instance_types : can(regex("^[a-z]+[0-9]+g[a-z]*\\.[a-z0-9]+$", t))])
    error_message = "Only Graviton (arm64) instance types: the image is arm64."
  }
}

variable "max_concurrent_instances" {
  description = "Hard cap on runner instances at once. A scoped queue run is about 20 jobs; the cap bounds the worst hour at about cap x the spot price."
  type        = number
  default     = 20

  validation {
    condition     = var.max_concurrent_instances >= 1 && var.max_concurrent_instances <= 40
    error_message = "max_concurrent_instances must be between 1 and 40."
  }
}

variable "monthly_budget_usd" {
  description = "Spend ceiling for a calendar month. The alarm fires at 80% of it, and at 100% the budget action stops new instances."
  type        = number
  default     = 300
}

variable "vpc_cidr" {
  description = "The runners' own VPC. Nothing peers with it, so it only needs to be private address space."
  type        = string
  default     = "10.200.0.0/16"
}

variable "ami_name_filter" {
  description = "Name filter of the image the runners boot (ami/runner.pkr.hcl names its images this way)."
  type        = string
  default     = "ccrc-spot-runner-arm64-*"
}

variable "ami_owners" {
  description = "Owners searched for the image. self: the image is built in this account."
  type        = list(string)
  default     = ["self"]
}

variable "root_volume_gb" {
  description = "Root volume of each runner. The image holds the Node toolcache, Chromium and a warm npm cache."
  type        = number
  default     = 40
}

variable "log_retention_days" {
  description = "Retention of the functions' log groups."
  type        = number
  default     = 14
}
