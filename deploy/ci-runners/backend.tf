# State lives in an S3 bucket with a DynamoDB lock, both in the runners' account, named in the operator's private
# backend.hcl and passed with `terraform init -backend-config=<path>/backend.hcl` (README, step 3). The bucket and the
# table are created once by the private bootstrap; nothing here names them.
terraform {
  backend "s3" {}
}
