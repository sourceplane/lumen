#!/usr/bin/env bash
# tooling/ci: what a change selects. The scripts' own tests, then this
# repository held to them: every component that ships contains only packages it
# declares as inputs, each Worker's verify lane checks its stage and prod
# settings, and the workflow runs all of it.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/.." && pwd)"
fail=0
ok() { echo "   ok  $1"; }
bad() { echo "   ✕  $1" >&2; fail=1; }

node --test "$here/ci.test.mjs" >/dev/null && ok "the scripts do what they say" || { bad "the scripts do what they say"; node --test "$here/ci.test.mjs" || true; }
node "$root/tooling/ci/check-inputs.mjs" "$root" >/dev/null && ok "every component declares every package it contains" || bad "every component declares every package it contains"

echo "── an undeclared package stops the plan"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
git init -q "$tmp"
mkdir -p "$tmp/apps" "$tmp/packages"
cp -r "$root/apps/projects-worker" "$tmp/apps/"; cp -r "$root/packages/contracts" "$tmp/packages/"
node "$root/tooling/ci/check-inputs.mjs" "$tmp" >/dev/null 2>&1 && ok "a part of the tree, as a bootstrap phase places it, passes" || bad "a part of the tree, as a bootstrap phase places it, passes"
sed -i '/- component: contracts$/{n;d}' "$tmp/apps/projects-worker/component.yaml"
! node "$root/tooling/ci/check-inputs.mjs" "$tmp" >/dev/null 2>&1 && ok "an edge that only orders is refused" || bad "an edge that only orders is refused"

echo "── the Workers and the workflow"
for f in "$root"/apps/*/component.yaml; do
  grep -q '^  type: cloudflare-worker-turbo$' "$f" || continue
  grep -q 'typecheckCommand:.*tooling/ci/dry-run.mjs' "$f" || bad "${f#"$root"/} checks its stage and prod settings on a pull request"
done
for s in check-inputs lockfile-reach pull-request-lanes; do
  grep -q "tooling/ci/$s.mjs" "$root/.github/workflows/ci.yml" && ok "ci.yml runs $s.mjs" || bad "ci.yml runs $s.mjs"
done

if [ "$fail" -ne 0 ]; then echo "ci.test.sh: failure(s)" >&2; exit 1; fi
echo "ci.test.sh: ok"
