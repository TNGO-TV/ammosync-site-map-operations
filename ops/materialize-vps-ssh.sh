#!/usr/bin/env bash
# Write the Cloud Agent hop key from VPS_SSH_PRIVATE_KEY. Never echo the key.
set -euo pipefail

if [[ -z "${VPS_SSH_PRIVATE_KEY:-}" ]]; then
  echo "VPS_SSH_PRIVATE_KEY is not set" >&2
  exit 1
fi

umask 077
mkdir -p "$HOME/.ssh"
chmod 700 "$HOME/.ssh"

key_file="$HOME/.ssh/id_ed25519"
python3 - "$key_file" <<'PY'
import os, sys
from pathlib import Path
out = Path(sys.argv[1])
text = os.environ["VPS_SSH_PRIVATE_KEY"].replace("\r\n", "\n").replace("\r", "\n").strip()
if "BEGIN" in text and "END" in text and "\n" not in text:
    text = text.replace("-----BEGIN OPENSSH PRIVATE KEY-----", "-----BEGIN OPENSSH PRIVATE KEY-----\n")
    text = text.replace("-----END OPENSSH PRIVATE KEY-----", "\n-----END OPENSSH PRIVATE KEY-----")
    lines = text.split("\n")
    if len(lines) >= 3:
        body = "".join(lines[1:-1]).replace(" ", "")
        wrapped = "\n".join(body[i:i+70] for i in range(0, len(body), 70))
        text = f"{lines[0]}\n{wrapped}\n{lines[-1]}"
low = text.lstrip()
if low.startswith("ssh-ed25519 ") or low.startswith("ssh-rsa ") or "BEGIN PUBLIC KEY" in text:
    sys.stderr.write("VPS_SSH_PRIVATE_KEY looks like a public key. Paste the private file instead.\n")
    sys.exit(1)
if "BEGIN" not in text or "PRIVATE KEY" not in text:
    sys.stderr.write("VPS_SSH_PRIVATE_KEY is not an OpenSSH/PEM private key.\n")
    sys.exit(1)
if len(text) < 200:
    sys.stderr.write("VPS_SSH_PRIVATE_KEY is too short to be a private key.\n")
    sys.exit(1)
out.write_text(text + "\n")
os.chmod(out, 0o600)
PY

cat > "$HOME/.ssh/config" <<'EOF'
Host boston boston-vps
  HostName 2.25.250.28
  User ammosync
  IdentityFile ~/.ssh/id_ed25519
  IdentitiesOnly yes
  StrictHostKeyChecking accept-new

Host za za-vps
  HostName 41.222.36.225
  User ammosync
  IdentityFile ~/.ssh/id_ed25519
  IdentitiesOnly yes
  StrictHostKeyChecking accept-new
EOF
chmod 600 "$HOME/.ssh/config"

echo "Wrote ~/.ssh/id_ed25519 and Host boston / za. Key material not printed."
