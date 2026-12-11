#!/usr/bin/env bun
/**
 * Generates Mermaid diagram definitions for every catalog entry.
 *
 * Sources (all deterministic, derived from spec YAML):
 *   - meta.yaml `context:` (optional)  -> system context view (actors, externals)
 *   - spec/domains/*.yaml `states:`    -> stateDiagram-v2 per domain
 *   - spec/domains/*.yaml `entities:`  -> classDiagram entity model per domain
 *   - spec/domains/*.yaml `use_cases`  -> sequenceDiagram for top P1 stories
 *
 * Output: public/data/diagrams/<slug>.json consumed by the Astro project page.
 * Run: `bun run diagrams`
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

const ROOT_DIR = resolve(dirname(import.meta.path), "..");
const CATALOG_DIR = join(ROOT_DIR, "catalog");
const OUT_DIR = join(ROOT_DIR, "public", "data", "diagrams");

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const parseYamlFile = (path: string): unknown => Bun.YAML.parse(readFileSync(path, "utf8"));

/** Strip characters that break Mermaid labels; keep it readable. */
const clean = (s: string, max = 90): string =>
  s.replace(/["\[\]{}()|<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

const mermaidId = (s: string): string =>
  s.replace(/[^a-zA-Z0-9_]/g, "_").replace(/^_+|_+$/g, "") || "X";

interface Diagram {
  id: string;
  kind: "context" | "model" | "states" | "sequence" | "er" | "contracts" | "decisions";
  domain?: string;
  title: string;
  mermaid: string;
}

/* ---------------- context (system-level) ---------------- */

function contextDiagram(
  meta: Record<string, unknown>,
  domains: string[],
  extraExternals: string[] = [],
): string | null {
  const ctx = isRecord(meta.context) ? meta.context : {};
  const actors = Array.isArray(ctx.actors) ? ctx.actors.map(String) : [];
  const externals = [
    ...new Set([
      ...(Array.isArray(ctx.external_systems) ? ctx.external_systems.map(String) : []),
      ...extraExternals,
    ]),
  ];
  const name = String(meta.name ?? "System");
  const focus = String(isRecord(meta.scope) ? (meta.scope as Record<string, unknown>).focus ?? "" : "");

  if (actors.length === 0 && externals.length === 0 && domains.length === 0) return null;

  const lines: string[] = ["flowchart LR"];
  actors.forEach((a, i) => {
    lines.push(`  actor${i}["${clean(a)}"] --> sys`);
  });
  if (actors.length === 0) {
    lines.push(`  user(["Users"]) --> sys`);
  }
  lines.push(`  sys["${clean(name)}"]`);
  domains.slice(0, 12).forEach((d, i) => {
    lines.push(`  sys --> d${i}["${clean(d)}"]`);
  });
  externals.forEach((e, i) => {
    lines.push(`  sys <--> ext${i}["${clean(e)}"]`);
  });
  if (focus) lines.push(`  classDef note fill:none,stroke:none,color:#64748b,font-size:11px`);
  return lines.join("\n");
}

/* ---------------- entity model (classDiagram) ---------------- */

function modelDiagram(domain: Record<string, unknown>): string | null {
  const entities = isRecord(domain.entities) ? domain.entities : {};
  const names = Object.keys(entities);
  if (names.length === 0) return null;

  const lines = ["classDiagram"];
  for (const name of names.slice(0, 15)) {
    const fields = entities[name];
    const raw = String(name);
    const cls = /^[A-Za-z_][A-Za-z0-9_]*$/.test(raw) ? raw : `C_${mermaidId(raw)}`;
    lines.push(`  class ${cls} {`);
    if (Array.isArray(fields)) {
      for (const f of fields.slice(0, 20)) lines.push(`    +${clean(String(f), 60)}`);
    }
    lines.push("  }");
  }
  return lines.join("\n");
}

/* ---------------- state machine (stateDiagram-v2) ---------------- */

function parseTransitions(value: unknown): string[][] {
  // Accepts "a -> b | c -> d" style strings; each top-level `|` branch is a chain.
  const raw = Array.isArray(value) ? value.map(String) : [String(value ?? "")];
  const chains: string[][] = [];
  for (const line of raw) {
    for (const branch of line.split("|")) {
      const parts = branch
        .split("->")
        .map((p) => clean(p, 50))
        .filter((p) => p.length > 0 && !/^na\b/i.test(p));
      if (parts.length >= 2) chains.push(parts);
    }
  }
  return chains;
}

function statesDiagram(domain: Record<string, unknown>): string | null {
  const states = isRecord(domain.states) ? domain.states : {};
  const entries = Object.entries(states)
    .map(([entity, value]) => ({ entity, chains: parseTransitions(value) }))
    .filter((e) => e.chains.length > 0);
  if (entries.length === 0) return null;

  const lines = ["stateDiagram-v2"];
  for (const { entity, chains } of entries) {
    const sid = `S_${mermaidId(entity)}`;
    lines.push(`  state "${clean(entity, 60)}" as ${sid} {`);
    const labels = new Map<string, string>(); // id -> label
    const idOf = (label: string) => {
      const id = mermaidId(label);
      if (!labels.has(id)) labels.set(id, clean(label, 50));
      return id;
    };
    const edges: string[] = [];
    const seen = new Set<string>();
    for (const chain of chains) {
      for (let i = 0; i < chain.length - 1; i++) {
        const a = idOf(chain[i]!);
        const b = idOf(chain[i + 1]!);
        const key = `${a}->${b}`;
        if (!seen.has(key)) {
          seen.add(key);
          edges.push(`    ${a} --> ${b}`);
        }
      }
    }
    for (const [id, label] of labels) {
      lines.push(`    state "${label}" as ${id}`);
    }
    lines.push(...edges);
    lines.push("  }");
  }
  return lines.join("\n");
}

/* ---------------- sequence (from P1 use cases) ---------------- */

function sequenceDiagram(
  domain: Record<string, unknown>,
  specUsers: string[],
): string[] {
  const useCases = isRecord(domain.use_cases) ? domain.use_cases : {};
  const permissions = isRecord(domain.permissions) ? Object.keys(domain.permissions) : [];

  const actors = (permissions.length > 0 ? permissions : specUsers)
    .slice(0, 3)
    .map((a) => clean(a, 40));
  if (actors.length === 0) actors.push("Actor");

  const p1 = Object.entries(useCases)
    .filter(([, uc]) => isRecord(uc) && String(uc.priority ?? "").toUpperCase() === "P1")
    .slice(0, 2);

  const out: string[] = [];
  for (const [id, uc] of p1) {
    if (!isRecord(uc)) continue;
    const story = clean(String(uc.story ?? id), 100);
    const acceptance = Array.isArray(uc.acceptance) ? uc.acceptance.map(String) : [];

    const lines = ["sequenceDiagram"];
    actors.forEach((a, i) => {
      lines.push(`  actor A${i} as "${a}"`);
    });
    lines.push(`  participant SYS as "${clean(String(domain.domain ?? "System"), 40)}"`);
    lines.push(`  A0->>SYS: ${story}`);
    for (const acc of acceptance.slice(0, 5)) {
      lines.push(`  Note over SYS: ${clean(acc, 140)}`);
    }
    out.push(lines.join("\n"));
  }
  return out;
}

/* ---------------- plan.yaml-derived diagrams ---------------- */

const REL_CARD: Record<string, string> = {
  "one-to-one": "||--||",
  "one-to-many": "||--o{",
  "many-to-one": "}o--||",
  "many-to-many": "}o--o{",
};

/** ER diagram from plan.yaml data_model entities + relations (cross-domain). */
function erDiagram(plan: Record<string, unknown>): string | null {
  const dm = isRecord(plan.data_model) ? plan.data_model : {};
  const entries = Object.entries(dm).filter(([, v]) => isRecord(v) || Array.isArray(v));
  if (entries.length === 0) return null;

  const idMap = new Map<string, string>();
  const usedIds = new Set<string>();
  const idOf = (name: string): string => {
    if (idMap.has(name)) return idMap.get(name)!;
    const base = /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : `E_${mermaidId(name)}`;
    let id = base;
    let n = 2;
    while (usedIds.has(id)) id = `${base}_${n++}`;
    usedIds.add(id);
    idMap.set(name, id);
    return id;
  };

  const lines = ["erDiagram"];
  let relCount = 0;
  for (const [name, v] of entries.slice(0, 30)) {
    const rec = isRecord(v) ? v : {};
    const fields = Array.isArray(rec.fields) ? rec.fields : Array.isArray(v) ? v : [];
    const rels = Array.isArray(rec.relations) ? rec.relations : [];
    const eid = idOf(String(name));
    lines.push(`  ${eid} {`);
    for (const f of fields.slice(0, 15)) {
      const s = String(f);
      const idx = s.indexOf(":");
      const attr = mermaidId(idx === -1 ? s.trim() : s.slice(0, idx).trim());
      const type =
        idx === -1
          ? "string"
          : mermaidId(s.slice(idx + 1).trim().split(/\s+/)[0] ?? "string") || "string";
      if (attr) lines.push(`    ${type} ${attr}`);
    }
    lines.push("  }");
    for (const r of rels) {
      if (!isRecord(r) || relCount >= 80) continue;
      const to = r.to ? idOf(String(r.to)) : null;
      if (!to || to === eid) continue;
      const card = REL_CARD[String(r.kind)] ?? "||--o{";
      const label = clean(String(r.via ?? ""), 30);
      lines.push(`  ${eid} ${card} ${to}${label ? ` : "${label}"` : ""}`);
      relCount++;
    }
  }
  return relCount > 0 ? lines.join("\n") : null;
}

/** Integration/contract map: producer domain -> consumer domains/external. */
function contractsDiagram(
  plan: Record<string, unknown>,
  domains: string[],
): string | null {
  const ct = isRecord(plan.contracts) ? plan.contracts : {};
  const entries = Object.entries(ct);
  if (entries.length === 0) return null;
  const external = Array.isArray(plan.external) ? plan.external.map(String) : [];
  const actors = new Set([...domains, ...external]);
  // normalized lookup so "storefront clients" matches external "storefront_clients"
  const normOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  const actorNorm = new Map([...actors].map((a) => [normOf(a), a]));
  const resolveActor = (name: string): string | null => actorNorm.get(normOf(name)) ?? null;

  const nid = (name: string, i: number) =>
    domains.includes(name) ? `dom_${mermaidId(name)}` : `ext_${mermaidId(name) || i}`;

  const asList = (v: unknown): string[] =>
    (Array.isArray(v) ? v : v ? [v] : []).map(String);

  const lines = ["flowchart LR"];
  const used = new Set<string>();
  let edgeCount = 0;
  for (const [cname, v] of entries) {
    if (edgeCount >= 50) break;
    const rec = isRecord(v) ? v : null;
    const producers = asList(rec?.producer ?? cname);
    const consumers = asList(rec?.consumers);
    const kind = String(rec?.kind ?? "http");
    const targets = consumers.length > 0 ? consumers : domains.slice(0, 1);
    for (const prodRaw of producers) {
      const producer = resolveActor(prodRaw) ?? prodRaw;
      for (const consRaw of targets) {
        if (edgeCount >= 50) break;
        const cons = resolveActor(consRaw) ?? consRaw;
        if (!resolveActor(prodRaw) && !resolveActor(consRaw)) continue;
        const p = nid(producer, edgeCount);
        const c = nid(cons, edgeCount + 1000);
        if (!used.has(p)) {
          used.add(p);
          lines.push(
            `  ${p}["${clean(producer, 50)}"]${domains.includes(producer) ? "" : ":::ext"}`,
          );
        }
        if (!used.has(c)) {
          used.add(c);
          lines.push(
            `  ${c}["${clean(cons, 50)}"]${domains.includes(cons) ? "" : ":::ext"}`,
          );
        }
        lines.push(`  ${p} -->|${clean(`${kind} ${cname}`, 60)}| ${c}`);
        edgeCount++;
      }
    }
  }
  if (edgeCount === 0) return null;
  lines.push("  classDef ext fill:#1e293b,stroke:#475569,color:#cbd5e1");
  return lines.join("\n");
}

/** ADR-lite decisions as a small graph. */
function decisionsDiagram(plan: Record<string, unknown>): string | null {
  const dec = isRecord(plan.decisions) ? plan.decisions : {};
  const entries = Object.entries(dec).filter(([, v]) => isStr(v) || isRecord(v));
  if (entries.length === 0) return null;

  const lines = ["flowchart TD"];
  entries.slice(0, 12).forEach(([id, v], i) => {
    const rec = isRecord(v) ? v : {};
    const text = isRecord(v) ? String(rec.decision ?? "") : String(v);
    const because = isRecord(v) ? String(rec.because ?? "") : "";
    const label = clean(`${id}: ${text}${because ? ` — ${because}` : ""}`, 160);
    lines.push(`  d${i}["${label}"]`);
    if (i > 0) lines.push(`  d${i - 1} -.-> d${i}`);
  });
  return lines.join("\n");
}

const isStr = (v: unknown): v is string => typeof v === "string";

/* ---------------- driver ---------------- */

function diagramsForEntry(entryDir: string): Diagram[] {
  const slug = basename(entryDir);
  const meta = parseYamlFile(join(entryDir, "meta.yaml"));
  const metaObj = isRecord(meta) ? meta : {};
  const specPath = join(entryDir, "spec", "spec.yaml");
  const spec = existsSync(specPath) ? parseYamlFile(specPath) : {};
  const specObj = isRecord(spec) ? spec : {};
  const specUsers = isRecord(specObj.users)
    ? Object.keys(specObj.users).map(clean)
    : [];

  const planPath = join(entryDir, "spec", "plan.yaml");
  const plan = existsSync(planPath) ? parseYamlFile(planPath) : {};
  const planObj = isRecord(plan) ? plan : {};
  const planExternal = Array.isArray(planObj.external) ? planObj.external.map(String) : [];

  const domainsDir = join(entryDir, "spec", "domains");
  const domainFiles = existsSync(domainsDir)
    ? readdirSync(domainsDir).filter((f) => f.endsWith(".yaml")).sort()
    : [];

  const diagrams: Diagram[] = [];
  const domainNames: string[] = [];

  const ctx = contextDiagram(
    metaObj,
    domainFiles.map((f) => basename(f, ".yaml")),
    planExternal,
  );
  if (ctx) {
    diagrams.push({
      id: "context",
      kind: "context",
      title: "System context (derived from spec)",
      mermaid: ctx,
    });
  }

  for (const df of domainFiles) {
    const domainName = basename(df, ".yaml");
    domainNames.push(domainName);
    let parsed: unknown;
    try {
      parsed = parseYamlFile(join(domainsDir, df));
    } catch {
      continue;
    }
    if (!isRecord(parsed)) continue;

    const model = modelDiagram(parsed);
    if (model) {
      diagrams.push({
        id: `${domainName}-model`,
        kind: "model",
        domain: domainName,
        title: `${domainName}: entity model`,
        mermaid: model,
      });
    }

    const states = statesDiagram(parsed);
    if (states) {
      diagrams.push({
        id: `${domainName}-states`,
        kind: "states",
        domain: domainName,
        title: `${domainName}: state machines`,
        mermaid: states,
      });
    }

    for (const [i, seq] of sequenceDiagram(parsed, specUsers).entries()) {
      diagrams.push({
        id: `${domainName}-seq-${i + 1}`,
        kind: "sequence",
        domain: domainName,
        title: `${domainName}: ${i === 0 ? "primary" : "secondary"} flow (UC-derived)`,
        mermaid: seq,
      });
    }
  }

  // plan.yaml-derived diagrams (spec_version 2)
  const domainNamesList = domainFiles.map((f) => basename(f, ".yaml"));

  const er = erDiagram(planObj);
  if (er) {
    diagrams.push({
      id: "data-model",
      kind: "er",
      title: "Data model with relations (plan.yaml)",
      mermaid: er,
    });
  }

  const contracts = contractsDiagram(planObj, domainNamesList);
  if (contracts) {
    diagrams.push({
      id: "contracts",
      kind: "contracts",
      title: "Contracts & integrations (plan.yaml)",
      mermaid: contracts,
    });
  }

  const decisions = decisionsDiagram(planObj);
  if (decisions) {
    diagrams.push({
      id: "decisions",
      kind: "decisions",
      title: "Architecture decisions (ADR-lite)",
      mermaid: decisions,
    });
  }

  return diagrams;
}

export function runDiagrams(): number {
  if (!existsSync(CATALOG_DIR)) {
    console.error(`ERROR: catalog dir not found at ${CATALOG_DIR}`);
    return 1;
  }
  mkdirSync(OUT_DIR, { recursive: true });

  const entries = readdirSync(CATALOG_DIR)
    .filter((n) => !n.startsWith("."))
    .map((n) => join(CATALOG_DIR, n))
    .filter((p) => {
      try {
        return statSync(p).isDirectory();
      } catch {
        return false;
      }
    })
    .sort();

  let totalDiagrams = 0;
  let withDiagrams = 0;
  for (const entryDir of entries) {
    const slug = basename(entryDir);
    const diagrams = diagramsForEntry(entryDir);
    if (diagrams.length === 0) continue;
    withDiagrams++;
    totalDiagrams += diagrams.length;
    const meta = parseYamlFile(join(entryDir, "meta.yaml"));
    const name = isRecord(meta) ? String(meta.name ?? slug) : slug;
    writeFileSync(
      join(OUT_DIR, `${slug}.json`),
      JSON.stringify(
        {
          slug,
          name,
          generated_at: new Date().toISOString(),
          diagrams,
        },
        null,
        2,
      ) + "\n",
      "utf8",
    );
  }

  console.log(
    `Generated ${totalDiagrams} diagrams across ${withDiagrams} entries -> ${OUT_DIR}`,
  );
  return 0;
}

if (import.meta.main) {
  process.exit(runDiagrams());
}
