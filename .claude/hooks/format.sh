#!/usr/bin/env bash
# PostToolUse(Edit|Write): format + lint the edited file with the repo's Biome.
# Unfixable issues go back to the agent (exit 2) so it fixes them right away.
set -uo pipefail
for d in "${NVM_DIR:-$HOME/.nvm}"/versions/node/v24*/bin /usr/local/opt/nvm/versions/node/v24*/bin; do
  [ -d "$d" ] && PATH="$d:$PATH"
done

f=$(jq -r '.tool_input.file_path // .tool_response.filePath // empty')
[ -n "$f" ] && [ -f "$f" ] || exit 0
case "$f" in *.ts | *.tsx | *.js | *.jsx | *.mjs | *.cjs | *.json | *.jsonc | *.css) ;; *) exit 0 ;; esac
case "$f" in */node_modules/* | */dist/* | */generated/* | */playwright-report/*) exit 0 ;; esac

root=$(dirname "$f")
while [ "$root" != "/" ] && [ ! -f "$root/biome.json" ] && [ ! -f "$root/biome.jsonc" ]; do
  root=$(dirname "$root")
done
[ -x "$root/node_modules/.bin/biome" ] || exit 0

if out=$(cd "$root" && ./node_modules/.bin/biome check --write --no-errors-on-unmatched "$f" 2>&1); then
  exit 0
fi
echo "Biome could not auto-fix $f. Fix these now (AGENTS.md conventions):" >&2
echo "$out" | tail -40 >&2
exit 2
