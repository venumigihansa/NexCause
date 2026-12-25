#!/usr/bin/env bash
# Builds the four NexCause service images from this checkout and loads them
# into a Kind cluster, so the cluster runs the code in your working tree.
#
# Usage: ./scripts/build-local-images.sh [kind-cluster-name]   (default: rca-lab)
set -euo pipefail

cluster="${1:-rca-lab}"
tag="local"
root="$(cd "$(dirname "$0")/.." && pwd)"
workdir="$(mktemp -d)"
trap 'rm -rf "$workdir"' EXIT

images=(
  "deployment-manager:deployment-manager-service"
  "frontend:frontend"
  "rca-agent:rca-agent-service"
  "mcp-server:rca-mcp-server"
)

if ! kind get clusters | grep -qx "$cluster"; then
  echo "Kind cluster '$cluster' was not found. Create it first: kind create cluster --name $cluster" >&2
  exit 1
fi

for entry in "${images[@]}"; do
  name="${entry%%:*}"
  context="${entry#*:}"
  image="nexcause-${name}:${tag}"
  echo "==> Building ${image} from ${context}/"
  # Package installs inside Docker builds can fail on a flaky network; retry once.
  docker build -t "$image" "$root/$context" || docker build -t "$image" "$root/$context"
  echo "==> Loading ${image} into Kind cluster ${cluster}"
  docker save "$image" -o "$workdir/${name}.tar"
  kind load image-archive "$workdir/${name}.tar" --name "$cluster"
  rm -f "$workdir/${name}.tar"
done

echo
echo "Done. Install or upgrade with -f deployments/values-kind-local-images.yaml to use these images."
