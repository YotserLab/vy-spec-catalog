#!/usr/bin/env bun
/**
 * CLI for managing, validating, and indexing vy-spec-catalog entries.
 * Zero external runtime dependencies: uses Bun.YAML + bun:sqlite (with FTS5).
 */

import { Database } from "bun:sqlite";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";

export const SITE_URL = "https://spec-catalog.yotserlab.com";
export const ROOT_DIR = resolve(dirname(import.meta.path), "..");
export const CATALOG_DIR = join(ROOT_DIR, "catalog");
export const PUBLIC_DATA_DIR = join(ROOT_DIR, "public", "data");
export const PUBLIC_WASM_DIR = join(ROOT_DIR, "public", "wasm");

export const ALLOWED_CATEGORIES = new Set([
  "auth",
  "billing",
  "cms",
  "crm",
  "devtools",
  "ecommerce",
  "erp",
  "messaging",
  "project-management",
  "scheduling",
  "storage",
  "workflow",
  "other",
]);
export const ALLOWED_SIZES = new Set(["S", "M", "L"]);
export const ALLOWED_COVERAGES = new Set(["partial", "core", "full"]);
export const ALLOWED_STATUSES = new Set(["draft", "verified"]);

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const COMMIT_RE = /^[0-9a-fA-F]{7,40}$/;
const REPO_RE = /^[^/\s]+\/[^/\s]+$/;

export interface CatalogMeta {
  slug: string;
  name: string;
  tagline: string;
  category: string;
  tags: string[];
  source: {
    repo: string;
    url: string;
    ref: string;
    commit: string;
    license: string;
    language: string;
  };
  scope: {
    size: "S" | "M" | "L";
    focus: string;
    coverage: "partial" | "core" | "full";
  };
  extraction: {
    extracted_at: string;
    vy_spec_version: string;
    status: "draft" | "verified";
  };
  learnings: string[];
  context?: {
    external_systems?: string[];
    actors?: string[];
    deployment?: string;
  };
}

export interface DomainSummary {
  name: string;
  rules: number;
  stories: number;
  p1_stories: number;
}

export interface SpecMetrics {
  domain_count: number;
  rule_count: number;
  story_count: number;
  p1_story_count: number;
  packs: string[];
  domains: DomainSummary[];
  has_plan: boolean;
  has_report: boolean;
}

export interface CatalogEntry extends CatalogMeta {
  path: string;
  metrics: SpecMetrics;
}

export interface DomainRow {
  project_slug: string;
  name: string;
  prefix: string;
  rule_count: number;
  story_count: number;
  p1_story_count: number;
  raw_yaml: string;
}

export interface RuleRow {
  project_slug: string;
  domain_name: string;
  id: string;
  text: string;
}

export interface StoryRow {
  project_slug: string;
  domain_name: string;
  id: string;
  priority: string;
  story: string;
  acceptance_json: string;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isNonEmptyStr = (v: unknown): v is string =>
  typeof v === "string" && v.trim().length > 0;

export function parseYamlFile(path: string): unknown {
  const raw = readFileSync(path, "utf8");
  return Bun.YAML.parse(raw);
}

export function findVySpecCheck(explicit?: string): string | null {
  const candidates = [
    explicit,
    process.env.VY_SPEC_CHECK,
    join(homedir(), ".gemini/config/skills/vy-spec/scripts/check.py"),
    "/mnt/projetos/IDEs/skills/vy-spec/scripts/check.py",
  ].filter((p): p is string => Boolean(p));

  return candidates.find((p) => existsSync(p) && statSync(p).isFile()) ?? null;
}

export function validateMeta(data: unknown, expectedSlug: string): string[] {
  if (!isRecord(data)) {
    return ["meta.yaml must be a YAML mapping"];
  }

  const errors: string[] = [];

  const slug = data.slug;
  if (!isNonEmptyStr(slug) || !SLUG_RE.test(slug)) {
    errors.push("slug must be a non-empty kebab-case string");
  } else if (slug !== expectedSlug) {
    errors.push(`slug '${slug}' must match folder name '${expectedSlug}'`);
  }

  if (!isNonEmptyStr(data.name)) {
    errors.push("name must be a non-empty string");
  }

  const tagline = data.tagline;
  if (!isNonEmptyStr(tagline)) {
    errors.push("tagline must be a non-empty string");
  } else if (tagline.length > 160) {
    errors.push("tagline must be <= 160 characters");
  }

  if (typeof data.category !== "string" || !ALLOWED_CATEGORIES.has(data.category)) {
    errors.push(`category must be one of: ${[...ALLOWED_CATEGORIES].sort().join(", ")}`);
  }

  if (
    !Array.isArray(data.tags) ||
    data.tags.length === 0 ||
    !data.tags.every((t) => isNonEmptyStr(t) && t === t.toLowerCase())
  ) {
    errors.push("tags must be a non-empty list of lowercase strings");
  }

  const source = data.source;
  if (!isRecord(source)) {
    errors.push("source must be a mapping");
  } else {
    if (!isNonEmptyStr(source.repo) || !REPO_RE.test(source.repo)) {
      errors.push("source.repo must be in 'owner/repo' format");
    }
    if (!isNonEmptyStr(source.url) || !source.url.startsWith("https://")) {
      errors.push("source.url must start with 'https://'");
    }
    if (!isNonEmptyStr(source.ref)) {
      errors.push("source.ref must be a non-empty string");
    }
    if (!COMMIT_RE.test(String(source.commit ?? ""))) {
      errors.push("source.commit must be a 7-40 character hex SHA");
    }
    if (!isNonEmptyStr(source.license)) {
      errors.push("source.license must be a non-empty SPDX identifier");
    }
    if (!isNonEmptyStr(source.language)) {
      errors.push("source.language must be a non-empty string");
    }
  }

  const scope = data.scope;
  if (!isRecord(scope)) {
    errors.push("scope must be a mapping");
  } else {
    if (typeof scope.size !== "string" || !ALLOWED_SIZES.has(scope.size)) {
      errors.push(`scope.size must be one of: ${[...ALLOWED_SIZES].sort().join(", ")}`);
    }
    if (!isNonEmptyStr(scope.focus)) {
      errors.push("scope.focus must be a non-empty string");
    }
    if (typeof scope.coverage !== "string" || !ALLOWED_COVERAGES.has(scope.coverage)) {
      errors.push(`scope.coverage must be one of: ${[...ALLOWED_COVERAGES].sort().join(", ")}`);
    }
  }

  const extraction = data.extraction;
  if (!isRecord(extraction)) {
    errors.push("extraction must be a mapping");
  } else {
    const extractedAt =
      extraction.extracted_at instanceof Date
        ? extraction.extracted_at.toISOString().slice(0, 10)
        : String(extraction.extracted_at ?? "");
    if (!DATE_RE.test(extractedAt)) {
      errors.push("extraction.extracted_at must be YYYY-MM-DD");
    }
    if (!isNonEmptyStr(String(extraction.vy_spec_version ?? ""))) {
      errors.push("extraction.vy_spec_version must be a non-empty string");
    }
    if (typeof extraction.status !== "string" || !ALLOWED_STATUSES.has(extraction.status)) {
      errors.push(`extraction.status must be one of: ${[...ALLOWED_STATUSES].sort().join(", ")}`);
    }
  }

  if (
    !Array.isArray(data.learnings) ||
    data.learnings.length === 0 ||
    !data.learnings.every((item) => isNonEmptyStr(item))
  ) {
    errors.push("learnings must be a non-empty list of non-empty strings");
  }

  const context = data.context;
  if (context !== undefined) {
    if (!isRecord(context)) {
      errors.push("context must be a mapping when present");
    } else {
      for (const key of ["external_systems", "actors"] as const) {
        const list = context[key];
        if (list !== undefined && (!Array.isArray(list) || !list.every(isNonEmptyStr))) {
          errors.push(`context.${key} must be a list of non-empty strings`);
        }
      }
      if (context.deployment !== undefined && !isNonEmptyStr(context.deployment)) {
        errors.push("context.deployment must be a non-empty string");
      }
    }
  }

  return errors;
}

export function listEntryDirs(catalogDir = CATALOG_DIR): string[] {
  if (!existsSync(catalogDir)) return [];
  return readdirSync(catalogDir)
    .filter((name) => !name.startsWith("."))
    .map((name) => join(catalogDir, name))
    .filter((full) => statSync(full).isDirectory())
    .sort();
}

export function summarizeSpec(specDir: string): SpecMetrics {
  const specFile = join(specDir, "spec.yaml");
  const rawSpec = existsSync(specFile) ? parseYamlFile(specFile) : {};
  const specData = isRecord(rawSpec) ? rawSpec : {};

  const domainsDir = join(specDir, "domains");
  const domainFiles = existsSync(domainsDir)
    ? readdirSync(domainsDir)
        .filter((f) => f.endsWith(".yaml"))
        .sort()
        .map((f) => join(domainsDir, f))
    : [];

  const domains: DomainSummary[] = domainFiles.flatMap((df) => {
    const parsed = parseYamlFile(df);
    if (!isRecord(parsed)) return [];
    const rules = isRecord(parsed.rules) ? Object.keys(parsed.rules) : [];
    const ucValues = isRecord(parsed.use_cases)
      ? Object.values(parsed.use_cases)
      : Array.isArray(parsed.use_cases)
        ? parsed.use_cases
        : [];
    const p1Count = ucValues.filter(
      (uc) => isRecord(uc) && String(uc.priority ?? "").toUpperCase() === "P1",
    ).length;

    return [
      {
        name: basename(df, ".yaml"),
        rules: rules.length,
        stories: ucValues.length,
        p1_stories: p1Count,
      },
    ];
  });

  const packs = Array.isArray(specData.packs)
    ? specData.packs.map((p) => String(p))
    : [];

  return {
    domain_count: domains.length,
    rule_count: domains.reduce((acc, d) => acc + d.rules, 0),
    story_count: domains.reduce((acc, d) => acc + d.stories, 0),
    p1_story_count: domains.reduce((acc, d) => acc + d.p1_stories, 0),
    packs,
    domains,
    has_plan: existsSync(join(specDir, "plan.yaml")),
    has_report: existsSync(join(specDir, "SPEC.md")),
  };
}

export function buildEntryIndex(entryDir: string): CatalogEntry {
  const meta = parseYamlFile(join(entryDir, "meta.yaml")) as CatalogMeta;
  const normalizedExtractedAt =
    (meta.extraction?.extracted_at as unknown) instanceof Date
      ? ((meta.extraction.extracted_at as unknown) as Date).toISOString().slice(0, 10)
      : String(meta.extraction?.extracted_at ?? "");

  return {
    ...meta,
    extraction: {
      ...meta.extraction,
      extracted_at: normalizedExtractedAt,
    },
    path: `catalog/${basename(entryDir)}`,
    metrics: summarizeSpec(join(entryDir, "spec")),
  };
}

export function extractSpecRecords(entryDir: string): {
  domains: DomainRow[];
  rules: RuleRow[];
  stories: StoryRow[];
} {
  const slug = basename(entryDir);
  const domainsDir = join(entryDir, "spec", "domains");
  if (!existsSync(domainsDir)) {
    return { domains: [], rules: [], stories: [] };
  }

  const domainFiles = readdirSync(domainsDir)
    .filter((f) => f.endsWith(".yaml"))
    .sort()
    .map((f) => join(domainsDir, f));

  const domains: DomainRow[] = [];
  const rules: RuleRow[] = [];
  const stories: StoryRow[] = [];

  for (const df of domainFiles) {
    const rawYaml = readFileSync(df, "utf8");
    const parsed = Bun.YAML.parse(rawYaml);
    if (!isRecord(parsed)) continue;

    const domainName = basename(df, ".yaml");
    const ruleEntries = isRecord(parsed.rules) ? Object.entries(parsed.rules) : [];
    const ucEntries = isRecord(parsed.use_cases) ? Object.entries(parsed.use_cases) : [];
    const p1Count = ucEntries.filter(
      ([, uc]) => isRecord(uc) && String(uc.priority ?? "").toUpperCase() === "P1",
    ).length;

    domains.push({
      project_slug: slug,
      name: domainName,
      prefix: String(parsed.prefix ?? ""),
      rule_count: ruleEntries.length,
      story_count: ucEntries.length,
      p1_story_count: p1Count,
      raw_yaml: rawYaml,
    });

    for (const [id, text] of ruleEntries) {
      rules.push({
        project_slug: slug,
        domain_name: domainName,
        id: String(id),
        text: String(text),
      });
    }

    for (const [id, uc] of ucEntries) {
      if (!isRecord(uc)) continue;
      stories.push({
        project_slug: slug,
        domain_name: domainName,
        id: String(id),
        priority: String(uc.priority ?? ""),
        story: String(uc.story ?? ""),
        acceptance_json: JSON.stringify(uc.acceptance ?? []),
      });
    }
  }

  return { domains, rules, stories };
}

export interface DecisionRow {
  project_slug: string;
  id: string;
  decision: string;
  because: string;
  rejected: string;
  accepted_loss: string;
  revisit_when: string;
}

export interface ContractRow {
  project_slug: string;
  id: string;
  kind: string;
  producer: string;
  consumers: string;
  detail: string;
}

export function extractPlanRecords(entryDir: string): {
  decisions: DecisionRow[];
  contracts: ContractRow[];
} {
  const slug = basename(entryDir);
  const planPath = join(entryDir, "spec", "plan.yaml");
  if (!existsSync(planPath)) return { decisions: [], contracts: [] };

  let parsed: unknown;
  try {
    parsed = Bun.YAML.parse(readFileSync(planPath, "utf8"));
  } catch {
    return { decisions: [], contracts: [] };
  }
  if (!isRecord(parsed)) return { decisions: [], contracts: [] };

  const decisions: DecisionRow[] = [];
  if (isRecord(parsed.decisions)) {
    for (const [id, raw] of Object.entries(parsed.decisions)) {
      if (isRecord(raw)) {
        decisions.push({
          project_slug: slug,
          id: String(id),
          decision: String(raw.decision ?? ""),
          because: String(raw.because ?? ""),
          rejected: String(raw.rejected ?? ""),
          accepted_loss: String(raw.accepted_loss ?? ""),
          revisit_when: String(raw.revisit_when ?? ""),
        });
      } else if (typeof raw === "string") {
        decisions.push({
          project_slug: slug,
          id: String(id),
          decision: raw,
          because: "",
          rejected: "",
          accepted_loss: "",
          revisit_when: "",
        });
      }
    }
  }

  const contracts: ContractRow[] = [];
  if (isRecord(parsed.contracts)) {
    const asList = (v: unknown): string =>
      Array.isArray(v) ? v.map(String).join(", ") : String(v ?? "");
    for (const [id, raw] of Object.entries(parsed.contracts)) {
      if (!isRecord(raw)) {
        contracts.push({
          project_slug: slug,
          id: String(id),
          kind: "",
          producer: "",
          consumers: "",
          detail: String(raw),
        });
        continue;
      }
      const detailParts = [
        raw.idempotency ? `idempotency: ${raw.idempotency}` : "",
        raw.on_failure ? `on_failure: ${raw.on_failure}` : "",
        Array.isArray(raw.rules) ? `rules: ${raw.rules.join(", ")}` : "",
      ].filter(Boolean);
      contracts.push({
        project_slug: slug,
        id: String(id),
        kind: String(raw.kind ?? ""),
        producer: asList(raw.producer),
        consumers: asList(raw.consumers),
        detail: detailParts.join("; "),
      });
    }
  }

  return { decisions, contracts };
}

export function buildSqliteDb(
  entryDirs: string[],
  entries: CatalogEntry[],
  dbPath: string,
  searchDbPath?: string,
): void {
  mkdirSync(dirname(dbPath), { recursive: true });
  const tmpDbPath = `${dbPath}.tmp-${process.pid}`;
  const tmpSearchPath = searchDbPath
    ? `${searchDbPath}.tmp-${process.pid}`
    : undefined;

  const searchDb = tmpSearchPath
    ? (() => {
        const sdb = new Database(tmpSearchPath, { create: true });
        sdb.exec(`
          PRAGMA journal_mode = DELETE;
          CREATE TABLE search (
            kind TEXT NOT NULL,
            project_slug TEXT NOT NULL,
            ref_id TEXT NOT NULL,
            title TEXT NOT NULL,
            body TEXT NOT NULL
          );
          CREATE INDEX idx_search_slug ON search(project_slug);
        `);
        return sdb;
      })()
    : null;
  const insertSearch = searchDb?.prepare(
    "INSERT INTO search VALUES (?, ?, ?, ?, ?)",
  );

  const db = new Database(tmpDbPath, { create: true });
  try {
    db.exec(`
      PRAGMA journal_mode = DELETE;
      PRAGMA page_size = 4096;

      CREATE TABLE projects (
        slug TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        tagline TEXT NOT NULL,
        category TEXT NOT NULL,
        repo TEXT NOT NULL,
        url TEXT NOT NULL,
        ref TEXT NOT NULL,
        commit_sha TEXT NOT NULL,
        license TEXT NOT NULL,
        language TEXT NOT NULL,
        size TEXT NOT NULL,
        focus TEXT NOT NULL,
        coverage TEXT NOT NULL,
        status TEXT NOT NULL,
        extracted_at TEXT NOT NULL,
        domain_count INTEGER NOT NULL,
        rule_count INTEGER NOT NULL,
        story_count INTEGER NOT NULL,
        p1_story_count INTEGER NOT NULL,
        tags_json TEXT NOT NULL,
        packs_json TEXT NOT NULL,
        learnings_json TEXT NOT NULL
      );

      CREATE TABLE domains (
        project_slug TEXT NOT NULL,
        name TEXT NOT NULL,
        prefix TEXT NOT NULL,
        rule_count INTEGER NOT NULL,
        story_count INTEGER NOT NULL,
        p1_story_count INTEGER NOT NULL,
        raw_yaml TEXT NOT NULL,
        PRIMARY KEY (project_slug, name),
        FOREIGN KEY (project_slug) REFERENCES projects(slug)
      );

      CREATE TABLE rules (
        project_slug TEXT NOT NULL,
        domain_name TEXT NOT NULL,
        id TEXT NOT NULL,
        text TEXT NOT NULL,
        PRIMARY KEY (project_slug, id),
        FOREIGN KEY (project_slug) REFERENCES projects(slug)
      );

      CREATE TABLE stories (
        project_slug TEXT NOT NULL,
        domain_name TEXT NOT NULL,
        id TEXT NOT NULL,
        priority TEXT NOT NULL,
        story TEXT NOT NULL,
        acceptance_json TEXT NOT NULL,
        PRIMARY KEY (project_slug, id),
        FOREIGN KEY (project_slug) REFERENCES projects(slug)
      );

      CREATE TABLE decisions (
        project_slug TEXT NOT NULL,
        id TEXT NOT NULL,
        decision TEXT NOT NULL,
        because TEXT NOT NULL,
        rejected TEXT NOT NULL,
        accepted_loss TEXT NOT NULL,
        revisit_when TEXT NOT NULL,
        PRIMARY KEY (project_slug, id),
        FOREIGN KEY (project_slug) REFERENCES projects(slug)
      );

      CREATE TABLE contracts (
        project_slug TEXT NOT NULL,
        id TEXT NOT NULL,
        kind TEXT NOT NULL,
        producer TEXT NOT NULL,
        consumers TEXT NOT NULL,
        detail TEXT NOT NULL,
        PRIMARY KEY (project_slug, id),
        FOREIGN KEY (project_slug) REFERENCES projects(slug)
      );

      CREATE VIRTUAL TABLE catalog_fts USING fts5(
        kind,
        project_slug,
        ref_id,
        title,
        body
      );
    `);

    const insertProject = db.prepare(
      "INSERT INTO projects VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const insertDomain = db.prepare(
      "INSERT INTO domains VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    const insertRule = db.prepare("INSERT INTO rules VALUES (?, ?, ?, ?)");
    const insertStory = db.prepare(
      "INSERT INTO stories VALUES (?, ?, ?, ?, ?, ?)",
    );
    const insertFts = db.prepare(
      "INSERT INTO catalog_fts VALUES (?, ?, ?, ?, ?)",
    );
    const insertDecision = db.prepare(
      "INSERT INTO decisions VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    const insertContract = db.prepare(
      "INSERT INTO contracts VALUES (?, ?, ?, ?, ?, ?)",
    );

    const insertAll = db.transaction(() => {
      searchDb?.exec("BEGIN");
      for (let i = 0; i < entries.length; i++) {
        const entryDir = entryDirs[i]!;
        const entry = entries[i]!;
        const m = entry.metrics;

        insertProject.run(
          entry.slug,
          entry.name,
          entry.tagline,
          entry.category,
          entry.source.repo,
          entry.source.url,
          entry.source.ref,
          String(entry.source.commit),
          entry.source.license,
          entry.source.language,
          entry.scope.size,
          entry.scope.focus,
          entry.scope.coverage,
          entry.extraction.status,
          entry.extraction.extracted_at,
          m.domain_count,
          m.rule_count,
          m.story_count,
          m.p1_story_count,
          JSON.stringify(entry.tags ?? []),
          JSON.stringify(m.packs ?? []),
          JSON.stringify(entry.learnings ?? []),
        );

        insertFts.run(
          "project",
          entry.slug,
          entry.slug,
          entry.name,
          [
            entry.tagline,
            entry.category,
            entry.scope.focus,
            ...(entry.tags ?? []),
            ...(entry.learnings ?? []),
          ].join(" "),
        );
        insertSearch?.run(
          "project",
          entry.slug,
          entry.slug,
          entry.name,
          [
            entry.tagline,
            entry.category,
            entry.scope.focus,
            ...(entry.tags ?? []),
            ...(entry.learnings ?? []),
          ].join(" "),
        );

        const records = extractSpecRecords(entryDir);
        for (const d of records.domains) {
          insertDomain.run(
            d.project_slug,
            d.name,
            d.prefix,
            d.rule_count,
            d.story_count,
            d.p1_story_count,
            d.raw_yaml,
          );
        }
        for (const r of records.rules) {
          insertRule.run(r.project_slug, r.domain_name, r.id, r.text);
          insertFts.run("rule", r.project_slug, r.id, r.domain_name, r.text);
          insertSearch?.run("rule", r.project_slug, r.id, r.domain_name, r.text);
        }
        for (const s of records.stories) {
          insertStory.run(
            s.project_slug,
            s.domain_name,
            s.id,
            s.priority,
            s.story,
            s.acceptance_json,
          );
          insertFts.run("story", s.project_slug, s.id, s.domain_name, s.story);
          insertSearch?.run("story", s.project_slug, s.id, s.domain_name, s.story);
        }

        const plan = extractPlanRecords(entryDir);
        for (const d of plan.decisions) {
          insertDecision.run(
            d.project_slug,
            d.id,
            d.decision,
            d.because,
            d.rejected,
            d.accepted_loss,
            d.revisit_when,
          );
          const decisionBody = [
            d.decision,
            d.because ? `because: ${d.because}` : "",
            d.rejected ? `rejected: ${d.rejected}` : "",
            d.accepted_loss ? `accepted loss: ${d.accepted_loss}` : "",
          ]
            .filter(Boolean)
            .join(" — ");
          insertFts.run("decision", d.project_slug, d.id, "architecture decision", decisionBody);
          insertSearch?.run("decision", d.project_slug, d.id, "architecture decision", decisionBody);
        }
        for (const c of plan.contracts) {
          insertContract.run(
            c.project_slug,
            c.id,
            c.kind,
            c.producer,
            c.consumers,
            c.detail,
          );
          const contractBody = `${c.producer} -> ${c.consumers}${c.detail ? ` — ${c.detail}` : ""}`;
          insertFts.run("contract", c.project_slug, c.id, c.kind || "contract", contractBody);
          insertSearch?.run("contract", c.project_slug, c.id, c.kind || "contract", contractBody);
        }
      }
      searchDb?.exec("COMMIT");
    });

    insertAll();
    db.exec("VACUUM;");
  } finally {
    db.close();
    if (searchDb) {
      searchDb.exec("VACUUM;");
      searchDb.close();
    }
  }
  // Atomic publish: readers never see a half-written database
  renameSync(tmpDbPath, dbPath);
  if (tmpSearchPath && searchDbPath) renameSync(tmpSearchPath, searchDbPath);
}

export function renderCatalogMarkdown(entries: CatalogEntry[]): string {
  const header = [
    "# vy-spec-catalog Index",
    "",
    `Portal: \`${SITE_URL}\``,
    "",
    `Total projects: **${entries.length}**`,
    "",
  ];

  if (entries.length === 0) {
    return [
      ...header,
      "_No catalog entries yet. Add one with `bun run new <slug>`._",
      "",
    ].join("\n");
  }

  const rows = [
    "| Project | Category | Size | Domains | Rules | Stories | Status | Source |",
    "|---|---|---:|---:|---:|---:|---|---|",
    ...entries.map((e) => {
      const m = e.metrics;
      const nameLink = m.has_report
        ? `[${e.name}](${e.path}/spec/SPEC.md)`
        : `[${e.name}](${e.path}/meta.yaml)`;
      const repoLink = `[${e.source.repo}](${e.source.url})`;
      return `| ${nameLink} | \`${e.category}\` | ${e.scope.size} | ${m.domain_count} | ${m.rule_count} | ${m.story_count} | \`${e.extraction.status}\` | ${repoLink} |`;
    }),
    "",
  ];

  return [...header, ...rows].join("\n");
}

async function runVySpecAsync(
  checkScript: string,
  cwd: string,
  args: string[],
) {
  const proc = Bun.spawn(["python3", checkScript, ...args], {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return {
    exitCode,
    stdout: stdout.trim(),
    stderr: stderr.trim(),
  };
}

function runVySpec(checkScript: string, cwd: string, args: string[]) {
  const proc = Bun.spawnSync(["python3", checkScript, ...args], {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    exitCode: proc.exitCode,
    stdout: proc.stdout.toString().trim(),
    stderr: proc.stderr.toString().trim(),
  };
}

function buildMetaTemplate(slug: string, size: string): string {
  const today = new Date().toISOString().slice(0, 10);
  const title = slug
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

  return [
    `slug: "${slug}"`,
    `name: "${title}"`,
    `tagline: "TODO: concise one-line description of the upstream project"`,
    `category: "other"`,
    `tags:`,
    `  - todo`,
    ``,
    `source:`,
    `  repo: "owner/repo"`,
    `  url: "https://github.com/owner/repo"`,
    `  ref: "main"`,
    `  commit: "0000000"`,
    `  license: "MIT"`,
    `  language: "TypeScript"`,
    ``,
    `scope:`,
    `  size: "${size}"`,
    `  focus: "TODO: core domains covered by this spec"`,
    `  coverage: "partial"`,
    ``,
    `extraction:`,
    `  extracted_at: "${today}"`,
    `  vy_spec_version: "1.0"`,
    `  status: "draft"`,
    ``,
    `learnings:`,
    `  - "TODO: record key architectural decisions or production edge cases learned from this repo"`,
    ``,
  ].join("\n");
}

function cmdNew(slug: string, size: string, vySpecCheck?: string): number {
  if (!SLUG_RE.test(slug)) {
    console.error(`ERROR: invalid slug '${slug}' (use lowercase kebab-case)`);
    return 1;
  }
  if (!ALLOWED_SIZES.has(size)) {
    console.error(`ERROR: invalid size '${size}' (use S, M, or L)`);
    return 1;
  }

  const entryDir = join(CATALOG_DIR, slug);
  if (existsSync(entryDir)) {
    console.error(`ERROR: catalog entry '${slug}' already exists at ${entryDir}`);
    return 1;
  }

  mkdirSync(entryDir, { recursive: true });
  writeFileSync(join(entryDir, "meta.yaml"), buildMetaTemplate(slug, size), "utf8");

  const checkScript = findVySpecCheck(vySpecCheck);
  if (checkScript) {
    const res = runVySpec(checkScript, entryDir, ["init", size]);
    if (res.exitCode !== 0) {
      if (res.stdout) console.log(res.stdout);
      if (res.stderr) console.error(res.stderr);
      return res.exitCode;
    }
    console.log(`Scaffolded ${entryDir} (meta.yaml + vy-spec init ${size})`);
  } else {
    mkdirSync(join(entryDir, "spec"), { recursive: true });
    console.log(`Scaffolded ${entryDir} (meta.yaml only; vy-spec check.py not found)`);
  }
  return 0;
}

async function cmdValidate(skipVySpec: boolean, vySpecCheck?: string): Promise<number> {
  const entries = listEntryDirs(CATALOG_DIR);
  if (entries.length === 0) {
    console.log("OK: 0 catalog entries (nothing to validate yet)");
    return 0;
  }

  const checkScript = skipVySpec ? null : findVySpecCheck(vySpecCheck);
  if (!skipVySpec && !checkScript) {
    console.error(
      "ERROR: vy-spec check.py not found (set VY_SPEC_CHECK or pass --skip-vy-spec)",
    );
    return 1;
  }

  // Phase 1: cheap checks (meta.yaml + spec/ presence), collect vy-spec queue
  const jobs: { slug: string; entryDir: string }[] = [];
  const results = new Map<
    string,
    { ok: boolean; metaErrors: string[]; vyOut?: string; vyErr?: string }
  >();

  for (const entryDir of entries) {
    const slug = basename(entryDir);
    const metaPath = join(entryDir, "meta.yaml");
    if (!existsSync(metaPath)) {
      results.set(slug, { ok: false, metaErrors: ["missing meta.yaml"] });
      continue;
    }
    const metaErrors = validateMeta(parseYamlFile(metaPath), slug);
    if (!existsSync(join(entryDir, "spec"))) {
      results.set(slug, { ok: false, metaErrors: [...metaErrors, "missing spec/ directory"] });
      continue;
    }
    if (checkScript) jobs.push({ slug, entryDir });
    else results.set(slug, { ok: metaErrors.length === 0, metaErrors });
  }

  // Phase 2: vy-spec check.py in parallel (VY_VALIDATE_JOBS workers, default 5)
  const jobsTotal = jobs.length;
  if (checkScript && jobsTotal > 0) {
    const concurrency = Math.max(1, Number(process.env.VY_VALIDATE_JOBS ?? "5"));
    let next = 0;
    let done = 0;
    await Promise.all(
      Array.from({ length: Math.min(concurrency, jobsTotal) }, async () => {
        while (next < jobsTotal) {
          const { slug, entryDir } = jobs[next++];
          const res = await runVySpecAsync(checkScript, entryDir, ["check"]);
          results.set(slug, {
            ok: res.exitCode === 0,
            metaErrors: results.get(slug)?.metaErrors ?? [],
            vyOut: res.stdout,
            vyErr: res.stderr,
          });
          done++;
          if (done % 25 === 0 || done === jobsTotal) {
            console.error(`[validate] ${done}/${jobsTotal} specs checked`);
          }
        }
      }),
    );
  }

  // Phase 3: report in catalog order
  let hasErrors = false;
  for (const entryDir of entries) {
    const slug = basename(entryDir);
    const r = results.get(slug) ?? { ok: false, metaErrors: ["internal: no result"] };
    if (!r.ok) {
      hasErrors = true;
      if (r.metaErrors.length > 0) {
        console.error(`FAIL [${slug}]: ${r.metaErrors.join("; ")}`);
      }
      if (r.vyOut || r.vyErr) {
        console.error(`FAIL [${slug}]: vy-spec check failed:`);
        if (r.vyOut) console.error(r.vyOut);
        if (r.vyErr) console.error(r.vyErr);
      }
      if (r.metaErrors.length === 0 && !r.vyOut && !r.vyErr) {
        console.error(`FAIL [${slug}]: validation failed`);
      }
      continue;
    }
    console.log(`OK   [${slug}]`);
  }

  return hasErrors ? 1 : 0;
}

function cmdReport(vySpecCheck?: string): number {
  const checkScript = findVySpecCheck(vySpecCheck);
  if (!checkScript) {
    console.error("ERROR: vy-spec check.py not found (set VY_SPEC_CHECK)");
    return 1;
  }

  for (const entryDir of listEntryDirs(CATALOG_DIR)) {
    const res = runVySpec(checkScript, entryDir, ["report"]);
    if (res.exitCode !== 0) {
      console.error(`FAIL [${basename(entryDir)}]: ${res.stderr || res.stdout}`);
      return res.exitCode;
    }
    console.log(`REPORT [${basename(entryDir)}]: spec/SPEC.md updated`);
  }
  return 0;
}

function syncSqlJsWasm(): boolean {
  const src = join(ROOT_DIR, "node_modules", "sql.js", "dist", "sql-wasm.wasm");
  if (!existsSync(src)) return false;
  mkdirSync(PUBLIC_WASM_DIR, { recursive: true });
  copyFileSync(src, join(PUBLIC_WASM_DIR, "sql-wasm.wasm"));
  return true;
}

function cmdIndex(): number {
  const entryDirs = listEntryDirs(CATALOG_DIR);
  const entries = entryDirs.map(buildEntryIndex);

  mkdirSync(PUBLIC_DATA_DIR, { recursive: true });
  const indexPath = join(PUBLIC_DATA_DIR, "index.json");
  const payload = {
    site: SITE_URL,
    generated_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    count: entries.length,
    entries,
  };
  writeFileSync(indexPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");

  const dbPath = join(ROOT_DIR, "build", "catalog.db");
  const searchDbPath = join(PUBLIC_DATA_DIR, "catalog-search.db");
  buildSqliteDb(entryDirs, entries, dbPath, searchDbPath);
  const wasmCopied = syncSqlJsWasm();

  const catalogMd = join(ROOT_DIR, "CATALOG.md");
  writeFileSync(catalogMd, renderCatalogMarkdown(entries), "utf8");

  const wasmNote = wasmCopied ? ", public/wasm/sql-wasm.wasm" : "";
  console.log(
    `Indexed ${entries.length} entries -> ${relative(ROOT_DIR, indexPath)}, ${relative(ROOT_DIR, dbPath)}${wasmNote}, CATALOG.md`,
  );
  return 0;
}

function parseFlag(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  return idx !== -1 ? args[idx + 1] : undefined;
}

async function main(argv: string[]): Promise<number> {
  const vySpecCheck = parseFlag(argv, "--vy-spec-check");
  const positional = argv.filter((arg, i) => {
    if (arg.startsWith("--")) return false;
    const prev = argv[i - 1];
    return prev !== "--size" && prev !== "--vy-spec-check";
  });

  const [command, ...rest] = positional;
  switch (command) {
    case "new": {
      const slug = rest[0];
      if (!slug) {
        console.error("Usage: bun run new <slug> [--size S|M|L]");
        return 1;
      }
      const size = parseFlag(argv, "--size") ?? "M";
      return cmdNew(slug, size, vySpecCheck);
    }
    case "validate":
      return cmdValidate(argv.includes("--skip-vy-spec"), vySpecCheck);
    case "report":
      return cmdReport(vySpecCheck);
    case "index":
      return cmdIndex();
    default:
      console.error(
        "Usage: bun scripts/catalog.ts <new|validate|report|index> [options]",
      );
      return 1;
  }
}

if (import.meta.main) {
  process.exit(await main(process.argv.slice(2)));
}
