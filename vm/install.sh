#!/usr/bin/env bash
# Builds the base snapshot. Runs as root, and can only reach BASE_HOSTS (server/compute/policy.ts).
# Rhino setup follows https://developer.rhino3d.com/guides/compute/compute-linux-getting-started/
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
VM=/opt/nodepen-vm   # uploaded by server/compute/sandbox.ts startBase()

echo "== .NET 10"
wget -q https://dotnet.microsoft.com/download/dotnet/scripts/v1/dotnet-install.sh -O /tmp/dotnet-install.sh
bash /tmp/dotnet-install.sh --version 10.0.102 --install-dir /usr/share/dotnet
ln -sf /usr/share/dotnet/dotnet /usr/local/bin/dotnet

echo "== rhino-compute and yak"
wget -qO- https://mcneel-packages.s3.amazonaws.com/mcneel-packages.gpg.key | gpg --dearmor -o /usr/share/keyrings/mcneel-archive-keyring.gpg
echo "deb [signed-by=/usr/share/keyrings/mcneel-archive-keyring.gpg] https://mcneel-packages.s3.amazonaws.com/deb stable main" \
  > /etc/apt/sources.list.d/mcneel.list
apt-get update
apt-get install -y rhino-compute yak-cli

echo "== scripts"
install -d -m 0755 /opt/scripts /etc/rhino-compute
install -d -m 0755 -o solver -g solver /var/log/rhino-compute
for f in run-compute.sh wait-healthy.sh solve.sh; do
  install -m 0755 "$VM/$f" "/opt/scripts/$f"
done

echo "== nodepen-solve (NodePen to Grasshopper converter)"
dotnet publish "$VM/nodepen-solve/nodepen-solve.csproj" -c Release -o /opt/nodepen-solve

rm -rf "$VM"
echo "base install complete"
