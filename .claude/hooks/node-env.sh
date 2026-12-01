#!/usr/bin/env bash
# SessionStart: put the Node version pinned in .nvmrc first on PATH for this session's Bash commands.
# Usage: node-env.sh [dir-with-.nvmrc]  (default: $CLAUDE_PROJECT_DIR)
root="${1:-${CLAUDE_PROJECT_DIR:-$PWD}}"
want=$(tr -d 'v \n' <"$root/.nvmrc" 2>/dev/null)
want=${want:-24}
bin=""
for base in "${NVM_DIR:-$HOME/.nvm}" /usr/local/opt/nvm /opt/homebrew/opt/nvm; do
  bin=$(ls -d "$base"/versions/node/v"$want".*/bin 2>/dev/null | sort -V | tail -1)
  [ -n "$bin" ] && break
done
if [ -z "$bin" ]; then
  echo "Node $want not found via nvm — run: nvm install $want"
  exit 0
fi
[ -n "${CLAUDE_ENV_FILE:-}" ] && echo "export PATH=\"$bin:\$PATH\"" >>"$CLAUDE_ENV_FILE"
echo "Node $("$bin/node" --version) active for Bash commands (pinned by .nvmrc)."
