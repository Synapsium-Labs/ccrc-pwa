# EC2 Spot's service-linked role, which every spot request in an account needs and which this account does not have
# yet. Created here, by Terraform with the operator's credentials, so the scale-up function's role needs no
# iam:CreateServiceLinkedRole (the module's create_service_linked_role_spot would grant it on every service-linked role).
# It is account-wide by AWS's design; nothing else in the account uses spot today. If an apply reports that it already
# exists, import it: terraform import aws_iam_service_linked_role.spot <its ARN>.
resource "aws_iam_service_linked_role" "spot" {
  aws_service_name = "spot.amazonaws.com"
}
