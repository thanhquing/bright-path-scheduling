#!/usr/bin/env bash
# Stop: do not let the agent hand back while changed code fails lint or typecheck.
# Usage: stop-gate.sh [repo-root]  (default: $CLAUDE_PROJECT_DIR)
set -uo pipefail
input=$(cat)
[ "$(jq -r '.stop_hook_active // false' <<<"$input")" = "true" ] && exit 0

root="${1:-${CLAUDE_PROJECT_DIR:-$PWD}}"
[ -f "$root/package.json" ] && [ -d "$root/node_modules" ] && [ -d "$root/.git" ] || exit 0
cd "$root" || exit 0
for d in "${NVM_DIR:-$HOME/.nvm}"/versions/node/v24*/bin /usr/local/opt/nvm/versions/node/v24*/bin; do
  [ -d "$d" ] && PATH="$d:$PATH"
done

paths=(apps packages e2e)
[ -n "$(git status --porcelain -- "${paths[@]}" 2>/dev/null)" ] || exit 0

key=$({
  git diff HEAD -- "${paths[@]}" 2>/dev/null
  git ls-files -z --others --exclude-standard -- "${paths[@]}" | xargs -0 cat 2>/dev/null
} | shasum | cut -c1-16)
stamp="node_modules/.cache/stop-gate"
mkdir -p "$(dirname "$stamp")"
[ -f "$stamp" ] && [ "$(cat "$stamp")" = "$key" ] && exit 0

if out=$({ ./node_modules/.bin/biome check . && npm run -s typecheck; } 2>&1); then
  echo "$key" >"$stamp"
  exit 0
fi
echo "Quality gate: lint/typecheck fails on uncommitted changes. Fix before handing back:" >&2
echo "$out" | tail -60 >&2
exit 2
