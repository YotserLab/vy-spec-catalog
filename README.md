# vy-spec-catalog

Curated database of machine-verifiable **vy-spec** specifications extracted from notable open-source GitHub projects — 371 projects and counting.

- **Live site:** https://spec-catalog.yotserlab.com (static deploy on Cloudflare Pages)
- **Runtime / Tooling:** **Bun + TypeScript** (zero external runtime dependencies: built-in `Bun.YAML` and `bun:sqlite` with FTS5)
- **Frontend:** Astro 7 + Tailwind CSS 4, fully static — search runs client-side in SQLite WASM (sql.js, FTS5)

## What's inside

Each of the **371 catalog entries** is a reverse-engineered, machine-verifiable spec of a real open-source project (Airbyte, Kubernetes, Supabase, n8n, Odoo…), written in the [vy-spec](https://github.com/YotserLab/vy-spec) format:

- `spec.yaml` — vision, users, scope, non-functional requirements, constraints, assumptions
- `domains/*.yaml` — entities, states, permissions, business rules and Given/When/Then acceptance scenarios
- `plan.yaml` — stack, ADR-lite decisions, data model with relations, typed contracts
- `meta.yaml` — upstream repo, pinned commit, license, scope focus, extraction learnings

The web portal renders every spec in an interactive viewer: tabs for domains, rules, stories, entities, decisions, contracts, patterns (UML diagrams with real upstream class names), mermaid diagrams and a force-directed dependency graph.

## Repository Structure

```text
vy-spec-catalog/
├── catalog/<slug>/         # one directory per project
│   ├── meta.yaml           # source repo metadata, license, learnings
│   └── spec/               # standard vy-spec directory (validated by check.py)
├── schemas/meta.schema.yaml# contract for meta.yaml
├── scripts/
│   ├── catalog.ts          # Bun CLI: new, validate, report, index
│   └── export-specs.ts     # exports per-spec JSONs for the viewer
├── src/                    # Astro site (pages, layouts, search island)
├── public/                 # viewer JS, generated data, sql-wasm
├── dev.sh                  # local dev server (./dev.sh --check to validate first)
├── deploy.sh               # one-command build + Cloudflare Pages deploy
├── wrangler.jsonc          # Cloudflare Pages config
└── CATALOG.md              # generated Markdown index table
```

## Quick Start

```bash
# Local dev server (index + astro dev on http://localhost:4321)
./dev.sh

# Validate all 371 entries (parallel, ~40s) + dev server
./dev.sh --check

# Build + deploy to production (spec-catalog.yotserlab.com)
./deploy.sh
```

## Catalog CLI

```bash
# Scaffold a new catalog entry (creates meta.yaml + runs vy-spec init)
bun run new calcom --size M

# Validate all entries (meta.yaml + vy-spec check.py gate, 5 parallel workers)
bun run validate
bun run validate --skip-vy-spec   # fast: meta schema only

# Regenerate SPEC.md reports for all entries
bun run report

# Regenerate index.json, catalog.db (SQLite + FTS5) and CATALOG.md
bun run index
```

## Extraction Principles

1. **Core domains first:** don't adopt an entire giant repository at once. Start with 1–3 core business domains (`scope.focus`).
2. **Evidence from code:** every rule reflects real behavior in the cited commit/tag. Unknowns become `assumptions` or `open_questions`.
3. **Respect licenses:** always cite the upstream repository, commit/tag, and license in `meta.yaml`. Never copy literal source code into YAML files.
4. **Capture learnings:** record non-obvious production edge cases and architectural trade-offs in `meta.yaml` under `learnings`.

## Running Tests

```bash
bun test
```
