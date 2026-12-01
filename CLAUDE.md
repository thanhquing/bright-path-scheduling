@AGENTS.md

# Claude Code notes

- `.claude/settings.json` hooks enforce the conventions above: Biome format/lint on every
  edit, a guard against hook-skipping / destructive commands / `.env` edits, and a Stop gate
  that runs lint + typecheck on changed code. When a hook reports a problem, fix the code —
  never work around the hook.
- Use the `make` targets in AGENTS.md §9; they are the same for every contributor.
- A feature is not done until it works in the running app (`make up`, then the Playwright
  spec or a real browser), not just in unit tests.
- Progress and scope live in `docs/features.json` and `docs/PROGRESS.md`. Read both (plus
  `git log --oneline -15`) before starting work in a new session.
