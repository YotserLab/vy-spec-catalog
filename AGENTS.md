# AGENTS.md — vy-spec-catalog

Primary rules for agents working in `vy-spec-catalog` (`https://spec-catalog.yotserlab.com`).

## Purpose
This repository stores curated, machine-verifiable `vy-spec` specifications extracted from real open-source GitHub repositories, plus **Bun + TypeScript** tooling to validate and compile them into static artifacts (`dist/catalog.db` SQLite + FTS5 and `dist/index.json`) for Cloudflare Pages / WASM or Cloudflare D1.

## Structure & Conventions
- Every cataloged project lives in `catalog/<slug>/` with:
  - `meta.yaml` (validated against `schemas/meta.schema.yaml` by `bun run validate`)
  - `spec/` (standard `vy-spec` folder validated by `vy-spec/scripts/check.py` when running locally)
- Never edit `dist/index.json`, `dist/catalog.db`, or `CATALOG.md` manually; regenerate them with `bun run index`.
- Keep tooling in **TypeScript (Bun)** with functional patterns and minimal/zero runtime dependencies so Cloudflare builds never require Python.

## Adding a New Project Spec
1. Choose a short kebab-case `<slug>` (e.g., `calcom`, `plane`, `medusa`, `ghost`, `lago`).
2. Run `bun run new <slug> --size <S|M|L>`.
3. Fill `catalog/<slug>/meta.yaml` with exact `source.repo`, `source.url`, `source.ref`, `source.commit`, `source.license`, `scope.focus`, and `learnings`.
4. Inspect the upstream repo (cloned in `/tmp` or read-only reference — never commit upstream source code into this repo) and follow `vy-spec` `adopt` rules (`SKILL.md` / `references/adopt.md`) to populate `catalog/<slug>/spec/`.
5. Do **not** copy literal source code into YAML files; describe abstract business rules, entities, states, permissions, and Given/When/Then scenarios.
6. Run:
   - `bun run validate`
   - `bun run report`
   - `bun run index`
   - `bun test`

## Git & Documentation
- Conventional Commits in English (`feat(catalog): add calcom scheduling spec`).
- Update `HANDOFF.md` and append to `LOGWORK.md` after meaningful milestones.

## vy-spec protocol (mandatory)
For a new app or large feature, DO NOT write code before the spec passes the gate.
1. Read `../../../IDEs/skills/vy-spec/SKILL.md` and follow the flow (`/vy-spec new`: short interview -> YAML spec in `spec/` -> review -> plan).
2. Gate: `python ../../../IDEs/skills/vy-spec/scripts/check.py check` must finish with OK. Before coding: `check --plan`.
3. Changing an existing spec: `python ../../../IDEs/skills/vy-spec/scripts/check.py feature <name>`, update the domains, then `check`.
4. Implement (`/vy-spec implement`): `python ../../../IDEs/skills/vy-spec/scripts/check.py next --start`, code + tests citing the rule IDs (e.g. `ORD-R01`), `python ../../../IDEs/skills/vy-spec/scripts/check.py done T01`, repeat.
5. At the end: `python ../../../IDEs/skills/vy-spec/scripts/check.py finish` must print FINISHED. Behavior changed? Update the spec first.
6. If the project keeps a `LOGWORK.md`: append durable findings (deviations, spec fixes mid-loop) when a task group ends, and the final entry after `finish` — cite IDs only, do not repeat what `spec/` already records. Update `HANDOFF.md` if it exists.
7. Lost? `python ../../../IDEs/skills/vy-spec/scripts/check.py status` shows where the project is and the next step.
Small bugfixes and visual tweaks do not need a spec.
