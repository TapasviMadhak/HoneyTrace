data "aws_iam_policy_document" "honeytrace_assume_role" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "honeytrace" {
  name               = "${var.project_name}-instance-role"
  assume_role_policy = data.aws_iam_policy_document.honeytrace_assume_role.json

  tags = {
    Name = "${var.project_name}-instance-role"
  }
}

data "aws_iam_policy_document" "honeytrace_backup_write_only" {
  statement {
    actions = [
      "s3:AbortMultipartUpload",
      "s3:PutObject",
    ]

    resources = [
      "${aws_s3_bucket.backups.arn}/sqlite/*",
    ]
  }
}

resource "aws_iam_role_policy" "honeytrace_backup_write_only" {
  name   = "${var.project_name}-backup-write-only"
  role   = aws_iam_role.honeytrace.id
  policy = data.aws_iam_policy_document.honeytrace_backup_write_only.json
}

data "aws_iam_policy_document" "honeytrace_read_releases" {
  statement {
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.artifacts.arn}/releases/*"]
  }
}

resource "aws_iam_role_policy" "honeytrace_read_releases" {
  name   = "${var.project_name}-read-releases"
  role   = aws_iam_role.honeytrace.id
  policy = data.aws_iam_policy_document.honeytrace_read_releases.json
}

resource "aws_iam_role_policy_attachment" "honeytrace_ssm_core" {
  role       = aws_iam_role.honeytrace.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_instance_profile" "honeytrace" {
  name = "${var.project_name}-instance-profile"
  role = aws_iam_role.honeytrace.name
}
