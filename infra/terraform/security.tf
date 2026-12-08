# Public surface of the honeypot host:
#   22/tcp  -> Cowrie (bait). Real sshd listens only on the Tailscale address.
#   80/tcp  -> nginx, ACME challenges + redirect to HTTPS
#   443/tcp -> nginx, dashboard + API (the API itself binds 127.0.0.1:8080)
# Administration is via SSM Session Manager or Tailscale; neither needs an inbound rule.
#
# Rules are inline on purpose: Terraform then owns the full rule set and removes anything
# added by hand in the console.
locals {
  public_ingress = {
    22  = "Bait SSH on port 22 for Cowrie"
    80  = "HTTP (ACME + redirect to HTTPS)"
    443 = "HTTPS dashboard and API"
  }

  # Web traffic (package repos, AWS APIs, Groq/AbuseIPDB/GreyNoise, Let's Encrypt, Tailscale DERP)
  # plus Tailscale's direct WireGuard and STUN ports. DNS and NTP use the VPC's link-local
  # resolver/time service, which security groups don't filter.
  egress = [
    { protocol = "tcp", port = 443, description = "HTTPS out" },
    { protocol = "tcp", port = 80, description = "HTTP out (package mirrors, OCSP)" },
    { protocol = "udp", port = 41641, description = "Tailscale WireGuard" },
    { protocol = "udp", port = 3478, description = "Tailscale STUN" },
  ]
}

resource "aws_security_group" "honeytrace" {
  name        = "${var.project_name}-sg"
  description = "HoneyTrace bait SSH security group"
  vpc_id      = aws_vpc.honeytrace.id

  dynamic "ingress" {
    for_each = local.public_ingress
    content {
      description = ingress.value
      from_port   = ingress.key
      to_port     = ingress.key
      protocol    = "tcp"
      cidr_blocks = ["0.0.0.0/0"]
    }
  }

  dynamic "egress" {
    for_each = local.egress
    content {
      description = egress.value.description
      from_port   = egress.value.port
      to_port     = egress.value.port
      protocol    = egress.value.protocol
      cidr_blocks = ["0.0.0.0/0"]
    }
  }

  tags = {
    Name = "${var.project_name}-sg"
  }
}
