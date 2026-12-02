# Progress log

Append one entry per finished feature, decision, or blocker. Newest at the bottom.
A new session (human or agent) reads this, `features.json`, and `git log --oneline -15`
before doing anything else.

| Time (+min) | Feature / topic | What changed | Verified by | Next |
|---|---|---|---|---|
| +0 | bootstrap | Project created from starter template | `make verify` | Kickoff |
| +5 | kickoff | Brief from the rendered PDF (text layer is scrambled); 4 questions sent to the assessor | `docs/BRIEF.md` | Shape |
| +8 | shape | One feature: conflict-guarded booking + move; ADRs 0001–0003; constraint design proven on a throwaway Postgres | `docs/ARCHITECTURE.md` | Skeleton |
| +20 | F-00/F-01/F-02 backend | Schema with exclusion constraints, rules, service, routes, seed with audit | 25 unit + 24 int green | Web |
| +25 | F-00/F-01/F-02 web + e2e | Day view, book/move panels (built by a Sonnet sub-agent from my spec, reviewed) | 19 web + 7 e2e green twice | Docs |
| +31 | fix | Same-day move refused on an over-full tutor day (found by e2e); no-op moves no longer recorded; past days read-only in UI | e2e + unit | Ship |
| — | decision | Assessor replied that the answers are in the brief; defaults kept (BRIEF Q1–Q4) | — | — |
| +40 | verify | Independent evaluator: no P0; P1 doc fixes done (SECURITY results, meta, placeholder) | evaluator scorecard | Ship prep |
| +73 | UI | Time-grid day board fits one screen (owner: "Not scroll. See it."); built by a Sonnet sub-agent from my spec | 29 web + 7 e2e + 32 browser cases | Handoff |
| +90 | handoff | Clean-room clone runs with Docker only; README quick check; packaged for GitHub and zip | clean-room + make verify | Submit |
