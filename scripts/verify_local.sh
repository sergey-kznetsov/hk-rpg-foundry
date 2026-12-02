#!/usr/bin/env bash
# HKRPG offline checks; deliberately never invokes GitHub Actions.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
if [[ $# -gt 1 ]] || { [[ $# -eq 1 ]] && [[ "$1" != "--build" ]]; }; then
  echo "Usage: bash scripts/verify_local.sh [--build]" >&2
  exit 2
fi

# Build before tests: governance checks the new versioned ZIP path.
# The CI checkout is isolated and does not publish on test failure.
if [[ "${1:-}" == "--build" ]]; then
  python3 scripts/package_system.py
fi
node --experimental-default-type=module --test tests/*.test.mjs
find module -name '*.js' -print0 | xargs -0 -n1 node --experimental-default-type=module --check
node --experimental-default-type=module scripts/check_registry.mjs
node --experimental-default-type=module scripts/audit_icon_descriptions.mjs
node --experimental-default-type=module scripts/audit_all_item_fields.mjs
node --experimental-default-type=module scripts/audit_import_readiness.mjs
node --experimental-default-type=module scripts/check_project_contract.mjs
python3 scripts/package_system.py --check
printf 'Local checks and package verification passed (no GitHub Actions used).\n'
