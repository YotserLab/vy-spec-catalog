import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import initSqlJs from "sql.js";

export interface ProjectRecord {
  slug: string;
  name: string;
  tagline: string;
  category: string;
  repo: string;
  url: string;
  ref: string;
  commit_sha: string;
  license: string;
  language: string;
  size: string;
  focus: string;
  coverage: string;
  status: string;
  extracted_at: string;
  domain_count: number;
  rule_count: number;
  story_count: number;
  p1_story_count: number;
  tags: string[];
  packs: string[];
  learnings: string[];
}

export interface DomainDetail {
  project_slug: string;
  name: string;
  prefix: string;
  rule_count: number;
  story_count: number;
  p1_story_count: number;
  raw_yaml: string;
  rules: Array<{ id: string; text: string }>;
  stories: Array<{
    id: string;
    priority: string;
    story: string;
    acceptance: string[];
  }>;
}

export interface DecisionRecord {
  id: string;
  decision: string;
  because: string;
  rejected: string;
  accepted_loss: string;
  revisit_when: string;
}

export async function loadProjectDecisions(slug: string): Promise<DecisionRecord[]> {
  const db = await openCatalogDb();
  if (!db) return [];

  try {
    const escaped = slug.replace(/'/g, "''");
    let rows: Array<DecisionRecord & { project_slug: string }> = [];
    try {
      rows = rowsFromExec<DecisionRecord & { project_slug: string }>(
        db.exec(
          `SELECT id, decision, because, rejected, accepted_loss, revisit_when FROM decisions WHERE project_slug = '${escaped}' ORDER BY id ASC`,
        ),
      );
    } catch {
      return [];
    }
    return rows.map((r) => ({
      id: r.id,
      decision: r.decision,
      because: r.because,
      rejected: r.rejected,
      accepted_loss: r.accepted_loss,
      revisit_when: r.revisit_when,
    }));
  } finally {
    db.close();
  }
}

export interface CatalogSnapshot {
  projects: ProjectRecord[];
  totals: {
    projects: number;
    domains: number;
    rules: number;
    stories: number;
    p1_stories: number;
  };
  categories: string[];
}

async function openCatalogDb() {
  const dbPath = join(process.cwd(), "build", "catalog.db");
  if (!existsSync(dbPath)) {
    return null;
  }
  const wasmPath = join(
    process.cwd(),
    "node_modules",
    "sql.js",
    "dist",
    "sql-wasm.wasm",
  );
  const SQL = await initSqlJs({
    locateFile: () => wasmPath,
  });
  const bytes = readFileSync(dbPath);
  return new SQL.Database(new Uint8Array(bytes));
}

function rowsFromExec<T extends Record<string, unknown>>(
  result: Array<{ columns: string[]; values: unknown[][] }>,
): T[] {
  if (!result.length) return [];
  const { columns, values } = result[0]!;
  return values.map((row) =>
    Object.fromEntries(columns.map((col, idx) => [col, row[idx]])) as T,
  );
}

export async function loadCatalogSnapshot(): Promise<CatalogSnapshot> {
  const db = await openCatalogDb();
  if (!db) {
    return {
      projects: [],
      totals: { projects: 0, domains: 0, rules: 0, stories: 0, p1_stories: 0 },
      categories: [],
    };
  }

  try {
    const rawProjects = rowsFromExec<
      Omit<ProjectRecord, "tags" | "packs" | "learnings"> & {
        tags_json: string;
        packs_json: string;
        learnings_json: string;
      }
    >(db.exec("SELECT * FROM projects ORDER BY name ASC"));

    const projects: ProjectRecord[] = rawProjects.map((p) => ({
      slug: p.slug,
      name: p.name,
      tagline: p.tagline,
      category: p.category,
      repo: p.repo,
      url: p.url,
      ref: p.ref,
      commit_sha: p.commit_sha,
      license: p.license,
      language: p.language,
      size: p.size,
      focus: p.focus,
      coverage: p.coverage,
      status: p.status,
      extracted_at: p.extracted_at,
      domain_count: Number(p.domain_count),
      rule_count: Number(p.rule_count),
      story_count: Number(p.story_count),
      p1_story_count: Number(p.p1_story_count),
      tags: JSON.parse(p.tags_json || "[]") as string[],
      packs: JSON.parse(p.packs_json || "[]") as string[],
      learnings: JSON.parse(p.learnings_json || "[]") as string[],
    }));

    const totals = projects.reduce(
      (acc, p) => ({
        projects: acc.projects + 1,
        domains: acc.domains + p.domain_count,
        rules: acc.rules + p.rule_count,
        stories: acc.stories + p.story_count,
        p1_stories: acc.p1_stories + p.p1_story_count,
      }),
      { projects: 0, domains: 0, rules: 0, stories: 0, p1_stories: 0 },
    );

    const categories = [...new Set(projects.map((p) => p.category))].sort();
    return { projects, totals, categories };
  } finally {
    db.close();
  }
}

export async function loadProjectDomains(slug: string): Promise<DomainDetail[]> {
  const db = await openCatalogDb();
  if (!db) return [];

  try {
    const escaped = slug.replace(/'/g, "''");
    const domains = rowsFromExec<{
      project_slug: string;
      name: string;
      prefix: string;
      rule_count: number;
      story_count: number;
      p1_story_count: number;
      raw_yaml: string;
    }>(
      db.exec(
        `SELECT * FROM domains WHERE project_slug = '${escaped}' ORDER BY name ASC`,
      ),
    );

    const rules = rowsFromExec<{
      domain_name: string;
      id: string;
      text: string;
    }>(
      db.exec(
        `SELECT domain_name, id, text FROM rules WHERE project_slug = '${escaped}' ORDER BY id ASC`,
      ),
    );

    const stories = rowsFromExec<{
      domain_name: string;
      id: string;
      priority: string;
      story: string;
      acceptance_json: string;
    }>(
      db.exec(
        `SELECT domain_name, id, priority, story, acceptance_json FROM stories WHERE project_slug = '${escaped}' ORDER BY priority ASC, id ASC`,
      ),
    );

    return domains.map((d) => ({
      ...d,
      rule_count: Number(d.rule_count),
      story_count: Number(d.story_count),
      p1_story_count: Number(d.p1_story_count),
      rules: rules
        .filter((r) => r.domain_name === d.name)
        .map(({ id, text }) => ({ id, text })),
      stories: stories
        .filter((s) => s.domain_name === d.name)
        .map(({ id, priority, story, acceptance_json }) => ({
          id,
          priority,
          story,
          acceptance: JSON.parse(acceptance_json || "[]") as string[],
        })),
    }));
  } finally {
    db.close();
  }
}
