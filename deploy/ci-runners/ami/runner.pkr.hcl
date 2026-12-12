# The spot runners' image: Ubuntu 24.04 arm64 with the Actions runner, Node 22 (the suites' version and the floor's),
# the packages the server-deps action needs, Chromium and its libraries for the browser tests, a warm npm cache for
# server, agent, ui and pwa, the pre-job policy hook, and the runner module's own start script. A job then skips most
# of its setup. Built by the operator (README, step 6) inside the runners' VPC, from a checkout of main, after
# `terraform init` has downloaded the runner module, whose start script this template reuses at the same pinned
# version. Rebuild at least monthly: the runner's self-update is off (runners.tf), and GitHub stops sending jobs to a
# runner more than 30 days behind its latest release.
#
# Validate with: packer init ami && packer validate -var subnet_id=subnet-0 -var github_repository=owner/repo ami

packer {
  required_plugins {
    amazon = {
      source  = "github.com/hashicorp/amazon"
      version = "= 1.8.0"
    }
  }
}

variable "region" {
  description = "Where the image is built and used (the Terraform root's aws_region)."
  type        = string
  default     = null
}

variable "subnet_id" {
  description = "A public subnet of the runners' VPC (terraform output image_build_subnet_id)."
  type        = string
}

variable "github_repository" {
  description = "owner/name of the one repository the runners serve, baked in for the pre-job hook."
  type        = string
}

variable "instance_type" {
  description = "The build instance (Graviton)."
  type        = string
  default     = "c7g.xlarge"
}

variable "root_volume_gb" {
  description = "The image's root volume; keep in step with the Terraform root's root_volume_gb."
  type        = number
  default     = 40
}

variable "runner_version" {
  description = "actions/runner release, without the v."
  type        = string
  default     = "2.339.0"
}

variable "runner_sha256" {
  description = "sha256 of actions-runner-linux-arm64-<runner_version>.tar.gz, from the release notes."
  type        = string
  default     = "e129f0ffb318df105d5bfe077981e1e064fda500be5e9f115574f490d0e21429"
}

variable "node_primary_version" {
  description = "The Node the suites run on (setup-node's '22' resolves to it from the toolcache)."
  type        = string
  default     = "22.24.0"
}

variable "node_primary_sha256" {
  description = "sha256 of node-v<node_primary_version>-linux-arm64.tar.xz, from nodejs.org's SHASUMS256.txt."
  type        = string
  default     = "2c80687029b236cb3db838be270e061391b6cee0bf32ac9aa303a3f15c405152"
}

variable "node_floor_version" {
  description = "The node floor job's Node (server/test/node-floor.test.ts)."
  type        = string
  default     = "22.16.0"
}

variable "node_floor_sha256" {
  description = "sha256 of node-v<node_floor_version>-linux-arm64.tar.xz, from nodejs.org's SHASUMS256.txt."
  type        = string
  default     = "eab80cb88f8fda1e65f5e8d0420c9809bdb320b03fd34976ab7161b6e703b910"
}

variable "tf_data_dir" {
  description = "Terraform's data directory, where `terraform init` put the runner module. Read from TF_DATA_DIR (README: keep it outside the checkout)."
  type        = string
  default     = env("TF_DATA_DIR")
}

variable "module_dir" {
  description = "The runner module as `terraform init` downloaded it (its images/ and modules/runners/templates/ are read). Default: $TF_DATA_DIR/modules/runners, else the root's .terraform/modules/runners."
  type        = string
  default     = null
}

variable "repo_root" {
  description = "The checkout of main the image is built from (lockfiles for the npm cache). Default: this checkout."
  type        = string
  default     = null
}

locals {
  module_dir = coalesce(var.module_dir, var.tf_data_dir != "" ? "${var.tf_data_dir}/modules/runners" : "${abspath(path.root)}/../.terraform/modules/runners")
  repo_root  = coalesce(var.repo_root, "${abspath(path.root)}/../../..")
  tags = {
    "ci-runners" = "true"
  }
  # The module's start script, as its own pre-built-image templates wrap it (images/start-runner.sh): reads its config
  # and one-job token, runs the runner once as `runner`, then terminates the instance.
  start_runner = templatefile("${local.module_dir}/images/start-runner.sh", {
    start_runner = templatefile("${local.module_dir}/modules/runners/templates/start-runner.sh", { metadata_tags = "enabled" })
  })
}

source "amazon-ebs" "runner" {
  region        = var.region
  ami_name      = "ccrc-spot-runner-arm64-{{timestamp}}"
  instance_type = var.instance_type
  subnet_id     = var.subnet_id

  # A public address for the build's own downloads; Packer's temporary security group admits SSH from the building
  # machine's address only, and is deleted with the build instance.
  associate_public_ip_address               = true
  temporary_security_group_source_public_ip = true
  ssh_username                              = "ubuntu"
  ssh_interface                             = "public_ip"

  source_ami_filter {
    filters = {
      name                = "ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-arm64-server-*"
      root-device-type    = "ebs"
      virtualization-type = "hvm"
      architecture        = "arm64"
    }
    most_recent = true
    # Canonical's image owner, published by Canonical.
    owners = ["099720109477"]
  }

  # IMDSv2 only, one hop, on the build instance; imds_support makes every instance launched from the image default
  # to IMDSv2 too (the launch template sets it again).
  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }
  imds_support = "v2.0"

  encrypt_boot = true
  launch_block_device_mappings {
    device_name           = "/dev/sda1"
    volume_size           = var.root_volume_gb
    volume_type           = "gp3"
    delete_on_termination = true
  }

  tags            = merge(local.tags, { Name = "ccrc-spot-runner-arm64", "ci-runners:runner" = var.runner_version, "ci-runners:node" = var.node_primary_version })
  snapshot_tags   = local.tags
  run_tags        = merge(local.tags, { Name = "ccrc-spot-runner-image-build" })
  run_volume_tags = local.tags
}

build {
  sources = ["source.amazon-ebs.runner"]

  # The lockfiles the warm npm cache is filled from, and the policy hook, from the checkout of main.
  provisioner "shell" {
    inline = ["mkdir -p /tmp/ccrc-build/warm/server /tmp/ccrc-build/warm/agent /tmp/ccrc-build/warm/ui /tmp/ccrc-build/warm/pwa"]
  }
  provisioner "file" {
    sources     = ["${local.repo_root}/server/package.json", "${local.repo_root}/server/package-lock.json"]
    destination = "/tmp/ccrc-build/warm/server/"
  }
  provisioner "file" {
    sources     = ["${local.repo_root}/agent/package.json", "${local.repo_root}/agent/package-lock.json"]
    destination = "/tmp/ccrc-build/warm/agent/"
  }
  provisioner "file" {
    sources     = ["${local.repo_root}/ui/package.json", "${local.repo_root}/ui/package-lock.json"]
    destination = "/tmp/ccrc-build/warm/ui/"
  }
  provisioner "file" {
    sources     = ["${local.repo_root}/pwa/package.json", "${local.repo_root}/pwa/package-lock.json"]
    destination = "/tmp/ccrc-build/warm/pwa/"
  }
  provisioner "file" {
    sources     = ["${path.root}/job-policy.mjs", "${path.root}/job-started.sh", "${path.root}/provision.sh"]
    destination = "/tmp/ccrc-build/"
  }
  provisioner "file" {
    content     = local.start_runner
    destination = "/tmp/ccrc-build/start-runner.sh"
  }

  provisioner "shell" {
    environment_vars = [
      "DEBIAN_FRONTEND=noninteractive",
      "RUNNER_VERSION=${var.runner_version}",
      "RUNNER_SHA256=${var.runner_sha256}",
      "NODE_PRIMARY_VERSION=${var.node_primary_version}",
      "NODE_PRIMARY_SHA256=${var.node_primary_sha256}",
      "NODE_FLOOR_VERSION=${var.node_floor_version}",
      "NODE_FLOOR_SHA256=${var.node_floor_sha256}",
      "GITHUB_REPOSITORY_BAKED=${var.github_repository}",
    ]
    inline = ["sudo -E bash /tmp/ccrc-build/provision.sh"]
  }

  post-processor "manifest" {
    output     = "${path.root}/manifest.json"
    strip_path = true
  }
}
