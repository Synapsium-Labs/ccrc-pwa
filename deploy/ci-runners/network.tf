# The runners' own VPC. Nothing peers with it, nothing routes into it, and nothing else of the account lives in it.
#
# No NAT gateway: each runner gets a public IPv4 address in a public subnet, and its security group (the module's,
# runners.tf) has no ingress at all, so the address only carries the runner's own outbound connections. A NAT gateway
# would add about 35 USD a month per AZ before any traffic, for no isolation the empty ingress list does not already
# give (README, "Why no NAT gateway"). VPC endpoints are not needed either: the runners talk to GitHub, npm and the
# browser download, which are on the internet anyway, and to SSM and EC2 for their own bootstrap, which they reach
# over the same public path with SigV4.

data "aws_availability_zones" "available" {
  state = "available"

  filter {
    name   = "opt-in-status"
    values = ["opt-in-not-required"]
  }
}

locals {
  azs = slice(data.aws_availability_zones.available.names, 0, min(3, length(data.aws_availability_zones.available.names)))
}

resource "aws_vpc" "this" {
  cidr_block           = var.vpc_cidr
  enable_dns_support   = true
  enable_dns_hostnames = true

  tags = { Name = var.prefix }
}

resource "aws_internet_gateway" "this" {
  vpc_id = aws_vpc.this.id
  tags   = { Name = var.prefix }
}

resource "aws_subnet" "public" {
  count = length(local.azs)

  vpc_id            = aws_vpc.this.id
  availability_zone = local.azs[count.index]
  cidr_block        = cidrsubnet(var.vpc_cidr, 4, count.index)
  # The launch template asks for the public address; nothing else launched here gets one by default.
  map_public_ip_on_launch = false

  tags = { Name = "${var.prefix}-public-${local.azs[count.index]}" }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.this.id
  tags   = { Name = "${var.prefix}-public" }
}

resource "aws_route" "internet" {
  route_table_id         = aws_route_table.public.id
  destination_cidr_block = "0.0.0.0/0"
  gateway_id             = aws_internet_gateway.this.id
}

resource "aws_route_table_association" "public" {
  count = length(aws_subnet.public)

  subnet_id      = aws_subnet.public[count.index].id
  route_table_id = aws_route_table.public.id
}

# The VPC's default security group, emptied: no rule at all, so anything attached to it by mistake can neither be
# reached nor reach out.
resource "aws_default_security_group" "this" {
  vpc_id = aws_vpc.this.id
  tags   = { Name = "${var.prefix}-default-closed" }
}
