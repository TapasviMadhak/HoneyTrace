# Deployment & operations

HoneyTrace runs on a single EC2 instance (`i-0404081312b3a6771`, Amazon Linux 2023, ap-south-1,
Elastic IP `13.234.121.199`). Everything that defines it lives in this repository:

| Layer | Where | Applied by |
| --- | --- | --- |
| AWS (VPC, security group, EC2, IAM, S3, deploy role, SSM document) | `infra/terraform/` | `terraform apply` from an admin machine |
| Host (nginx, systemd units, firewall, sshd, sysctl, backups, auto-updates) | `infra/host/` | `infra/host/install.sh`, run on every deploy |
| App (Go API + ingest, React dashboard) | `api/`, `ingest/`, `dashboard/` | GitHub Actions `deploy` workflow |
| Cowrie + Tailscale (fresh host only) | `infra/bootstrap/` | by hand, once |

## Request path

```
Internet ──443──▶ nginx ──▶ /            static dashboard   (/opt/honeytrace/current/dashboard)
                        └─▶ /api, /healthz ─▶ honeytrace-api on 127.0.0.1:8080
Internet ──22───▶ iptables REDIRECT ──▶ Cowrie :2222  (honeypot)
Tailnet  ──22───▶ OpenSSH (bound to the Tailscale IP only)
Admin    ───────▶ SSM Session Manager (no inbound port)
```

The security group allows inbound 22, 80 and 443 only. Port 8080 is not reachable from outside.
Egress is limited to TCP 80/443 and Tailscale's UDP ports.

## Layout on the host

```
/opt/honeytrace/releases/<sha>/   one directory per release: bin/, dashboard/, infra/host/
/opt/honeytrace/current           symlink to the active release
/opt/honeytrace/data/             SQLite DB + GeoLite2 (owned by the honeytrace user)
/etc/honeytrace/honeytrace.env    non-secret settings (from infra/host/config/honeytrace.env)
/etc/honeytrace/secrets.env       API keys, root:honeytrace 0640, never in git
/etc/honeytrace/infra.env         bucket names written by the deploy document
```

Services (all in `infra/host/systemd/`):

* `honeytrace-api`, `honeytrace-ingest`: run as the unprivileged `honeytrace` user with a systemd sandbox.
* `honeytrace-firewall`: port-22 redirect to Cowrie and the Cowrie egress jail (no IMDS, VPC, loopback or tailnet access). Re-applied at every boot.
* `honeytrace-backup.timer`: nightly SQLite snapshot, 7 days locally, copied to the backups bucket (instance can write, not read or delete; 30-day expiry).
* `dnf-automatic.timer`: security updates only, no automatic reboot.
* `certbot-renew.timer` with a deploy hook that reloads nginx.

## How a deploy works

1. Push to `main` (or run the **deploy** workflow by hand).
2. GitHub Actions runs the Go tests, builds static Linux binaries and the dashboard, and packs them
   with `infra/host/` into `<sha>.tar.gz` plus a SHA-256 checksum.
3. The job assumes `honeytrace-github-deploy` through GitHub OIDC (no AWS keys stored in GitHub).
   That role can only upload to `releases/` in the artifacts bucket and run the
   `honeytrace-deploy` SSM document on this one instance.
4. The SSM document downloads the bundle, verifies the checksum, unpacks it to
   `/opt/honeytrace/releases/<sha>` and runs `infra/host/deploy.sh`, which:
   * runs `install.sh` to converge nginx, units, firewall, sshd and OS hardening,
   * switches `/opt/honeytrace/current`, restarts the services,
   * waits for `/healthz`; if it fails, switches back to the previous release and fails the job.
5. The workflow smoke-tests `https://honeytrace.tapasvimadhak.works/healthz`.

## Secrets

Secrets are only in `/etc/honeytrace/secrets.env` on the host. To change one, open a session:

```bash
aws ssm start-session --target i-0404081312b3a6771 --region ap-south-1
sudo -e /etc/honeytrace/secrets.env
sudo systemctl restart honeytrace-api honeytrace-ingest
```

Keys read by the app: `HONEYTRACE_API_KEY` (operator key for admin routes, generated on first
install if missing), `GROQ_API_KEY`, `GROQ_MODEL`, `ABUSEIPDB_API_KEY`, `GREYNOISE_API_KEY`,
`HONEYTRACE_IGNORE_IPS`, `HONEYTRACE_ADMIN_IP`. Never set `HONEYTRACE_DEV_MODE` in production
(install.sh strips it). To read the operator key: `sudo grep HONEYTRACE_API_KEY /etc/honeytrace/secrets.env`.

## Changing AWS

```bash
cd infra/terraform
terraform init          # state: s3://honeytrace-tfstate-tapasvi, lock table honeytrace-tf-lock
terraform plan
terraform apply
```

The `infra` workflow checks formatting and validity on every PR; plans and applies are run by an
admin. After the first apply, set these variables on the GitHub environment `Production` (it already exists; Vercel created it)
`AWS_DEPLOY_ROLE_ARN` (`terraform output -raw github_deploy_role_arn`) and `ARTIFACTS_BUCKET`
(`terraform output -raw artifacts_bucket_name`). Restricting that environment to the `main` branch
is recommended.

## Common tasks

| Task | Command (in an SSM session) |
| --- | --- |
| Service status | `systemctl status honeytrace-api honeytrace-ingest cowrie nginx` |
| Logs | `journalctl -u honeytrace-api -f` |
| Roll back | `sudo /opt/honeytrace/releases/<older-sha>/infra/host/deploy.sh <older-sha>` |
| Re-apply host config | `sudo /opt/honeytrace/current/infra/host/install.sh` |
| Firewall rules | `sudo iptables -t nat -S HT-PREROUTING; sudo iptables -S HT-COWRIE-OUT` |
| Test cert renewal | `sudo certbot renew --dry-run` |
| Run a backup now | `sudo systemctl start honeytrace-backup` |

## Rebuilding the host from scratch

1. `terraform apply` (creates the instance with SSM, no inbound admin ports).
2. In an SSM session, clone this repo and run `infra/bootstrap/bootstrap.sh` (Cowrie) and
   `infra/bootstrap/setup_tailscale.sh`, then `sudo tailscale up --ssh`.
3. Point DNS at the Elastic IP and issue the certificate:
   `sudo certbot certonly --webroot -w /usr/share/nginx/html -d honeytrace.tapasvimadhak.works -d api.honeytrace.tapasvimadhak.works`
   (nginx needs a temporary port-80 server for the first issue).
4. Restore `/opt/honeytrace/data/honeytrace.db` from the backups bucket and copy in GeoLite2-City.mmdb.
5. Write `/etc/honeytrace/secrets.env`, then run the **deploy** workflow.

## Not used

Vercel and Cloudflare are not part of the request path. DNS for `tapasvimadhak.works` is hosted on
Vercel's nameservers; that is the only Vercel dependency. The Vercel project's PR previews and the
Cloudflare Workers project "honeytrace" can be disconnected from this repository.
