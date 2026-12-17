#!/usr/bin/env bash
# Return the working tree to the clean demo starting point (tag step-0-clean).
set -euo pipefail

TAG="${1:-step-0-clean}"

if ! git rev-parse -q --verify "refs/tags/${TAG}" >/dev/null; then
  echo "Tag ${TAG} not found. Create it first: git tag ${TAG}" >&2
  exit 1
fi

echo "This discards ALL uncommitted work and moves HEAD to ${TAG}."
read -r -p "Type 'reset' to continue: " answer
if [[ "${answer}" != "reset" ]]; then
  echo "Aborted."
  exit 1
fi

git reset --hard "${TAG}"
git clean -fd -- src test openspec
echo "Reset to ${TAG}."
