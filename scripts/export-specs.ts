// export-specs.ts — normalize every catalog spec/ folder into a single JSON payload
// consumed by the interactive viewer (public/js/spec-viewer.js).
// Port of the vy-spec Go CLI normalization (cli/spec.go), plus per-domain `patterns`.
// Output: public/data/specs/<slug>.json

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";

const root = new URL("..", import.meta.url).pathname;
const catalogDir = join(root, "catalog");
const outDir = join(root, "public", "data", "specs");

type AnyMap = Record<string, unknown>;

function loadYaml(path: string): AnyMap {
  if (!existsSync(path)) return {};
  // uniqueKeys:false mirrors gopkg.in/yaml.v3 non-strict behaviour
  // (some specs repeat entity keys under `states:` — last write wins).
  const doc = parseYaml(readFileSync(path, "utf8"), { uniqueKeys: false });
  return doc && typeof doc === "object" ? (doc as AnyMap) : {};
}

const str = (v: unknown): string => (v == null ? "" : String(v));
const strs = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((x) => String(x)) : [];
const intOf = (v: unknown): number =>
  typeof v === "number" ? Math.trunc(v) : 0;
const asMap = (v: unknown): AnyMap =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as AnyMap) : {};
const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const RULE_ID_RE = /\b[A-Z]{2,6}-R\d{2,3}\b/g;

function parseStates(flow: string): [string, string][] {
  const edges: [string, string][] = [];
  for (const chain of flow.split("|")) {
    const seq = chain
      .split("->")
      .map((s) => s.trim())
      .filter(Boolean);
    for (let i = 0; i + 1 < seq.length; i++) {
      edges.push([seq[i]!, seq[i + 1]!]);
    }
  }
  return edges;
}

function exportSpec(specDir: string) {
  const spec = loadYaml(join(specDir, "spec.yaml"));
  const ex: AnyMap = {
    spec_version: intOf(spec.spec_version) || 1,
    size: str(spec.size),
    vision: str(spec.vision),
    users: spec.users ?? null,
    scope: spec.scope ?? null,
    out_of_scope: spec.out_of_scope ?? null,
    non_functional: spec.non_functional ?? null,
    constraints: spec.constraints ?? null,
    assumptions: spec.assumptions ?? null,
    domains: strs(spec.domains),
    external: [] as string[],
    entities: [] as unknown[],
    states: [] as unknown[],
    contracts: [] as unknown[],
    tasks: [] as unknown[],
    rules: {} as AnyMap,
    use_cases: {} as AnyMap,
    prefixes: {} as Record<string, string>,
    patterns: {} as Record<string, string[]>,
    patterns_detail: {} as Record<string, AnyMap>,
    decisions: {} as AnyMap,
    checklist: {} as AnyMap,
    stack: {} as AnyMap,
  };

  const domains = ex.domains as string[];
  const entDom: Record<string, string> = {};
  const entFields: Record<string, string[]> = {};

  for (const name of domains) {
    const dom = loadYaml(join(specDir, "domains", `${name}.yaml`));
    if (!Object.keys(dom).length) continue;
    (ex.prefixes as Record<string, string>)[name] = str(dom.prefix);
    (ex.patterns as Record<string, string[]>)[name] = strs(dom.patterns);
    const pDet = asMap(dom.pattern_details);
    if (Object.keys(pDet).length)
      (ex.patterns_detail as Record<string, AnyMap>)[name] = pDet;

    for (const [en, fields] of Object.entries(asMap(dom.entities))) {
      entDom[en] = name;
      entFields[en] = strs(fields);
    }
    for (const [rid, txt] of Object.entries(asMap(dom.rules))) {
      (ex.rules as AnyMap)[rid] = str(txt);
    }
    for (const [uc, v] of Object.entries(asMap(dom.use_cases))) {
      (ex.use_cases as AnyMap)[uc] = v;
    }
    for (const [en, flow] of Object.entries(asMap(dom.states))) {
      (ex.states as unknown[]).push({
        entity: en,
        domain: name,
        edges: parseStates(str(flow)),
      });
    }
  }

  const plan = loadYaml(join(specDir, "plan.yaml"));
  ex.stack = asMap(plan.stack);
  ex.decisions = asMap(plan.decisions);
  ex.external = strs(plan.external);

  const entities: unknown[] = [];
  const seen = new Set<string>();
  for (const [en, v] of Object.entries(asMap(plan.data_model))) {
    const e: AnyMap = {
      name: en,
      domain: entDom[en] ?? "",
      fields: [] as string[],
      relations: [] as unknown[],
    };
    seen.add(en);
    let fields: unknown = v;
    let rels: unknown = null;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      fields = (v as AnyMap).fields;
      rels = (v as AnyMap).relations;
    }
    e.fields = strs(fields);
    for (const r of asList(rels)) {
      if (r && typeof r === "object") {
        const rm = r as AnyMap;
        (e.relations as unknown[]).push({
          to: str(rm.to),
          kind: str(rm.kind),
          ...(str(rm.via) ? { via: str(rm.via) } : {}),
        });
      }
    }
    entities.push(e);
  }
  // entities declared only in domains/ (no data_model entry) still show up
  for (const [en, fields] of Object.entries(entFields)) {
    if (seen.has(en)) continue;
    entities.push({ name: en, domain: entDom[en] ?? "", fields, relations: [] });
  }
  entities.sort((a, b) =>
    (a as AnyMap).name < (b as AnyMap).name ? -1 : 1,
  );
  ex.entities = entities;

  const contracts: unknown[] = [];
  for (const [name, v] of Object.entries(asMap(plan.contracts))) {
    const c: AnyMap = { name, kind: "http", consumers: [], rules: [] };
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const d = v as AnyMap;
      c.kind = str(d.kind) || "http";
      if (str(d.producer)) c.producer = str(d.producer);
      c.consumers = strs(d.consumers);
      c.rules = strs(d.rules);
      if (str(d.idempotency)) c.idempotency = str(d.idempotency);
      if (str(d.on_failure)) c.on_failure = str(d.on_failure);
    } else {
      c.rules = str(v).match(RULE_ID_RE) ?? [];
    }
    contracts.push(c);
  }
  contracts.sort((a, b) =>
    (a as AnyMap).name < (b as AnyMap).name ? -1 : 1,
  );
  ex.contracts = contracts;

  const tasksYaml = loadYaml(join(specDir, "tasks.yaml"));
  const tasks: unknown[] = [];
  for (const [tid, v] of Object.entries(tasksYaml)) {
    if (!v || typeof v !== "object") continue;
    const d = v as AnyMap;
    tasks.push({
      id: tid,
      title: str(d.title),
      ...(str(d.story) ? { story: str(d.story) } : {}),
      rules: strs(d.rules),
      depends_on: strs(d.depends_on),
      status: str(d.status) || "todo",
    });
  }
  tasks.sort((a, b) => ((a as AnyMap).id < (b as AnyMap).id ? -1 : 1));
  ex.tasks = tasks;

  const checklist = loadYaml(join(specDir, "checklist.yaml"));
  if (Object.keys(checklist).length) ex.checklist = checklist;

  return ex;
}

mkdirSync(outDir, { recursive: true });

const slugs = readdirSync(catalogDir, { withFileTypes: true })
  .filter(
    (d) =>
      d.isDirectory() &&
      existsSync(join(catalogDir, d.name, "spec", "spec.yaml")),
  )
  .map((d) => d.name)
  .sort();

let done = 0;
const failures: string[] = [];
for (const slug of slugs) {
  try {
    const spec = exportSpec(join(catalogDir, slug, "spec"));
    writeFileSync(join(outDir, `${slug}.json`), JSON.stringify(spec));
    done++;
  } catch (err) {
    failures.push(slug);
    console.error(`export-specs: ${slug} failed: ${(err as Error).message}`);
  }
}

console.log(`export-specs: ${done}/${slugs.length} specs exported to public/data/specs/`);
if (failures.length) {
  console.error(`export-specs: failures: ${failures.join(", ")}`);
  process.exit(1);
}
