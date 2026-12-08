# CI deploys: GitHub Actions assumes a narrow role via OIDC (no long-lived AWS keys in GitHub),
# uploads a release bundle to S3, then runs the fixed honeytrace-deploy SSM document on the
# instance. The role cannot run arbitrary commands: it may only invoke that one document.

resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

data "aws_iam_policy_document" "github_deploy_trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    # Only jobs that run in the protected "production" environment of this repository.
    # The environment already exists as "Production" (created by Vercel); GitHub matches the
    # workflow's `environment: production` case-insensitively but puts the stored name in the token.
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values = [
        "repo:${var.github_repository}:environment:production",
        "repo:${var.github_repository}:environment:Production",
      ]
    }
  }
}

resource "aws_iam_role" "github_deploy" {
  name                 = "${var.project_name}-github-deploy"
  assume_role_policy   = data.aws_iam_policy_document.github_deploy_trust.json
  max_session_duration = 3600
}

data "aws_iam_policy_document" "github_deploy" {
  statement {
    sid       = "UploadReleases"
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.artifacts.arn}/releases/*"]
  }

  statement {
    sid     = "RunDeployDocumentOnHoneypot"
    actions = ["ssm:SendCommand"]
    resources = [
      aws_ssm_document.deploy.arn,
      aws_instance.honeytrace.arn,
    ]
  }

  statement {
    sid       = "ReadCommandResults"
    actions   = ["ssm:GetCommandInvocation", "ssm:ListCommandInvocations"]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "github_deploy" {
  name   = "${var.project_name}-github-deploy"
  role   = aws_iam_role.github_deploy.id
  policy = data.aws_iam_policy_document.github_deploy.json
}

resource "aws_ssm_document" "deploy" {
  name            = "${var.project_name}-deploy"
  document_type   = "Command"
  document_format = "YAML"

  content = yamlencode({
    schemaVersion = "2.2"
    description   = "Install a HoneyTrace release bundle from S3 and activate it"
    parameters = {
      release = {
        type           = "String"
        description    = "Git commit SHA of the release bundle"
        allowedPattern = "^[0-9a-f]{40}$"
      }
    }
    mainSteps = [{
      action = "aws:runShellScript"
      name   = "deploy"
      inputs = {
        timeoutSeconds = "600"
        runCommand = [
          "set -euo pipefail",
          "SHA='{{ release }}'",
          "BUCKET='${aws_s3_bucket.artifacts.bucket}'",
          "DEST=/opt/honeytrace/releases/$SHA",
          "TMP=$(mktemp -d)",
          "trap 'rm -rf \"$TMP\"' EXIT",
          "aws s3 cp --only-show-errors s3://$BUCKET/releases/$SHA.tar.gz \"$TMP/r.tgz\"",
          "aws s3 cp --only-show-errors s3://$BUCKET/releases/$SHA.tar.gz.sha256 \"$TMP/r.sha256\"",
          "echo \"$(cat \"$TMP/r.sha256\")  $TMP/r.tgz\" | sha256sum -c -",
          "rm -rf \"$DEST\" && install -d -m 0755 \"$DEST\"",
          "tar -xzf \"$TMP/r.tgz\" -C \"$DEST\" --no-same-owner",
          "chown -R root:root \"$DEST\" && chmod -R go-w \"$DEST\"",
          "install -d -m 0750 /etc/honeytrace",
          "printf 'HONEYTRACE_BACKUP_S3_BUCKET=%s\\n' '${aws_s3_bucket.backups.bucket}' > /etc/honeytrace/infra.env",
          "\"$DEST/infra/host/deploy.sh\" \"$SHA\"",
        ]
      }
    }]
  })
}
