## vy-spec protocol (mandatory)
For a new app or large feature, DO NOT write code before the spec passes the gate.
1. Read `../../../../../IDEs/skills/vy-spec/SKILL.md` and follow the flow (`/vy-spec new`: short interview -> YAML spec in `spec/` -> review -> plan).
2. Gate: `python ../../../../../IDEs/skills/vy-spec/scripts/check.py check` must finish with OK. Before coding: `check --plan`.
3. Changing an existing spec: `python ../../../../../IDEs/skills/vy-spec/scripts/check.py feature <name>`, update the domains, then `check`.
4. Implement (`/vy-spec implement`): `python ../../../../../IDEs/skills/vy-spec/scripts/check.py next --start`, code + tests citing the rule IDs (e.g. `ORD-R01`), `python ../../../../../IDEs/skills/vy-spec/scripts/check.py done T01`, repeat.
5. At the end: `python ../../../../../IDEs/skills/vy-spec/scripts/check.py finish` must print FINISHED. Behavior changed? Update the spec first.
6. If the project keeps a `LOGWORK.md`: append durable findings (deviations, spec fixes mid-loop) when a task group ends, and the final entry after `finish` — cite IDs only, do not repeat what `spec/` already records. Update `HANDOFF.md` if it exists.
7. Lost? `python ../../../../../IDEs/skills/vy-spec/scripts/check.py status` shows where the project is and the next step.
Small bugfixes and visual tweaks do not need a spec.
