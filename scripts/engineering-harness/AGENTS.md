# Engineering harness source

For Icarus first-playable recovery, validate current owner precedence and exact source identity before dispatch. Keep rejected LOD and body-correction trials out of runtime selection. Record import, visual inspection and owner decisions separately.

Keep workflow and checkpoint JSON compatible with any caller of the Node CLI.
Provider-specific Codex settings belong in `.codex/`. Use existing verification
entrypoints with fixed arguments and explicit prerequisite checks.

Keep external workflow operations read-only and scoped to the reviewed target.
Pass credentials by reference. Project tool output into validated fields and
keep raw external text out of summaries, errors and checkpoints. Preserve actual
failure, blocked and unrun classifications.

Run `pnpm test:harness` for changes here. For Codex configuration changes, run
`python3 scripts/engineering-harness/codex-config-check.py` when the installed
CLI is available; the restricted and worker profiles additionally need a
system-installed Codex binary. Run `python3 scripts/engineering-harness/source-scan.py`
to check changed source for credential shapes before staging. Document changes to
command contracts in the harness runbook.
