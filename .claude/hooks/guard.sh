#!/usr/bin/env bash
# PreToolUse: block commands that skip quality gates or destroy work, and edits to secret files.
set -uo pipefail
input=$(cat)
tool=$(jq -r '.tool_name // empty' <<<"$input")

deny() {
  jq -n --arg r "$1" '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: $r}}'
  exit 0
}

case "$tool" in
Bash)
  cmd=$(jq -r '.tool_input.command // ""' <<<"$input")
  grep -Eq -- '--no-verify|-c +core\.hooksPath' <<<"$cmd" &&
    deny "Skipping git hooks is not allowed (AGENTS.md §11). Fix the failing check instead."
  grep -Eq 'git +push\b.*(--force|--force-with-lease|[[:space:]]-f([[:space:]]|$))' <<<"$cmd" &&
    deny "Force-push is not allowed. Ask the human first."
  grep -Eq 'git +(reset +--hard|clean +-[a-zA-Z]*f|checkout +-- +\.|restore +(--staged +)?\.( |$))' <<<"$cmd" &&
    deny "Destructive git command blocked. Commit or 'git stash -u' first, or ask the human."
  grep -Eq 'rm +-[a-zA-Z]*r[a-zA-Z]* +(/|~|\$HOME|\.\.)( |/?$)' <<<"$cmd" &&
    deny "Recursive delete outside the repo blocked."
  grep -Eq 'docker +(system|volume|image) +prune' <<<"$cmd" &&
    deny "Global Docker prune affects other projects. Use 'docker compose down -v' for this project."
  ;;
Edit | Write | MultiEdit | NotebookEdit)
  path=$(jq -r '.tool_input.file_path // .tool_input.notebook_path // ""' <<<"$input")
  base=$(basename "$path")
  case "$base" in
  .env.example | .env.sample) ;;
  .env | .env.*) deny "Secrets live only in .env, edited by a human. Update .env.example (safe defaults) instead." ;;
  *.pem | *.key | id_rsa* | id_ed25519*) deny "Private key files must not be written by an agent." ;;
  esac
  ;;
esac
exit 0
