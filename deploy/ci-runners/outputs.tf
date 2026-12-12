output "vpc_id" {
  description = "The runners' VPC."
  value       = aws_vpc.this.id
}

output "image_build_subnet_id" {
  description = "A public subnet of the runners' VPC for the image build (ami/runner.pkr.hcl's subnet_id)."
  value       = aws_subnet.public[0].id
}

output "app_parameter_names" {
  description = "The three SecureString parameters the operator creates for the GitHub App (README, step 5)."
  value       = local.app_parameters
}

output "webhook_endpoint" {
  description = "The URL the GitHub App's webhook calls (README, step 7)."
  value       = var.runners_enabled ? module.runners[0].webhook.endpoint : null
}

output "runner_labels" {
  description = "The labels a job names to run here."
  value       = ["self-hosted", "linux", "arm64", var.runner_label]
}
