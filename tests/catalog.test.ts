import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  buildEntryIndex,
  buildSqliteDb,
  type CatalogMeta,
  renderCatalogMarkdown,
  summarizeSpec,
  validateMeta,
} from "../scripts/catalog.ts";

function validMeta(slug = "calcom"): CatalogMeta {
  return {
    slug,
    name: "Cal.com",
    tagline: "Open-source scheduling infrastructure",
    category: "scheduling",
    tags: ["calendar", "booking"],
    source: {
      repo: "calcom/cal.com",
      url: "https://github.com/calcom/cal.com",
      ref: "v4.7.0",
      commit: "abcdef1",
      license: "AGPL-3.0",
      language: "TypeScript",
    },
    scope: {
      size: "M",
      focus: "Booking lifecycle and availability",
      coverage: "partial",
    },
    extraction: {
      extracted_at: "2026-12-07",
      vy_spec_version: "1.0",
      status: "draft",
    },
    learnings: [
      "Separates recurring availability rules from date overrides.",
    ],
  };
}

describe("vy-spec-catalog", () => {
  test("valid meta passes validation", () => {
    expect(validateMeta(validMeta("calcom"), "calcom")).toEqual([]);
  });

  test("slug mismatch fails validation", () => {
    const errors = validateMeta(validMeta("calcom"), "other-slug");
    expect(errors.some((e) => e.includes("must match folder name"))).toBe(true);
  });

  test("invalid category and commit fail validation", () => {
    const meta = validMeta("calcom");
    meta.category = "invalid-cat";
    meta.source.commit = "not-a-sha";
    const errors = validateMeta(meta, "calcom");
    expect(errors.some((e) => e.includes("category"))).toBe(true);
    expect(errors.some((e) => e.includes("source.commit"))).toBe(true);
  });

  test("summarizeSpec counts domains, rules, and stories", () => {
    const root = mkdtempSync(join(tmpdir(), "vy-spec-catalog-"));
    try {
      const specDir = join(root, "spec");
      const domainsDir = join(specDir, "domains");
      mkdirSync(domainsDir, { recursive: true });

      writeFileSync(
        join(specDir, "spec.yaml"),
        "packs:\n  - base\n  - security\n  - auth\n",
        "utf8",
      );
      writeFileSync(
        join(domainsDir, "booking.yaml"),
        [
          "prefix: BKG",
          "rules:",
          "  BKG-R01: Rule one",
          "  BKG-R02: Rule two",
          "use_cases:",
          "  BKG-UC01:",
          "    priority: P1",
          "    story: Book slot",
          "  BKG-UC02:",
          "    priority: P2",
          "    story: Reschedule",
          "",
        ].join("\n"),
        "utf8",
      );

      const summary = summarizeSpec(specDir);
      expect(summary.domain_count).toBe(1);
      expect(summary.rule_count).toBe(2);
      expect(summary.story_count).toBe(2);
      expect(summary.p1_story_count).toBe(1);
      expect(summary.packs).toEqual(["base", "security", "auth"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("renderCatalogMarkdown includes site URL and project links", () => {
    const md = renderCatalogMarkdown([
      {
        ...validMeta("calcom"),
        path: "catalog/calcom",
        metrics: {
          domain_count: 2,
          rule_count: 14,
          story_count: 5,
          p1_story_count: 3,
          packs: ["base"],
          domains: [],
          has_plan: false,
          has_report: true,
        },
      },
    ]);
    expect(md).toContain("https://spec-catalog.yotserlab.com");
    expect(md).toContain("Cal.com");
    expect(md).toContain("catalog/calcom/spec/SPEC.md");
  });

  test("buildSqliteDb creates relational tables and FTS5 search index", () => {
    const root = mkdtempSync(join(tmpdir(), "vy-spec-catalog-db-"));
    try {
      const entryDir = join(root, "calcom");
      const domainsDir = join(entryDir, "spec", "domains");
      mkdirSync(domainsDir, { recursive: true });

      writeFileSync(
        join(entryDir, "meta.yaml"),
        [
          'slug: "calcom"',
          'name: "Cal.com"',
          'tagline: "Open-source scheduling infrastructure"',
          'category: "scheduling"',
          "tags:",
          "  - calendar",
          "  - booking",
          "source:",
          '  repo: "calcom/cal.com"',
          '  url: "https://github.com/calcom/cal.com"',
          '  ref: "v4.7.0"',
          '  commit: "abcdef1"',
          '  license: "AGPL-3.0"',
          '  language: "TypeScript"',
          "scope:",
          '  size: "M"',
          '  focus: "Booking lifecycle and availability"',
          '  coverage: "partial"',
          "extraction:",
          '  extracted_at: "2026-12-07"',
          '  vy_spec_version: "1.0"',
          '  status: "draft"',
          "learnings:",
          '  - "Separates recurring availability rules from date overrides."',
          "",
        ].join("\n"),
        "utf8",
      );
      writeFileSync(
        join(entryDir, "spec", "spec.yaml"),
        "packs:\n  - base\n  - security\n",
        "utf8",
      );
      writeFileSync(
        join(domainsDir, "booking.yaml"),
        [
          "prefix: BKG",
          "rules:",
          '  BKG-R01: "A booking cannot overlap an existing busy slot in the host timezone."',
          "use_cases:",
          "  BKG-UC01:",
          "    priority: P1",
          '    story: "Guest books an available slot"',
          "    acceptance:",
          '      - "Given an open slot, when guest confirms, then booking is created"',
          "",
        ].join("\n"),
        "utf8",
      );

      const entry = buildEntryIndex(entryDir);
      const dbPath = join(root, "catalog.db");
      buildSqliteDb([entryDir], [entry], dbPath);

      const db = new Database(dbPath, { readonly: true });
      try {
        const projects = db
          .query("SELECT slug, rule_count FROM projects")
          .all() as Array<{ slug: string; rule_count: number }>;
        expect(projects).toEqual([{ slug: "calcom", rule_count: 1 }]);

        const hits = db
          .query(
            "SELECT kind, ref_id FROM catalog_fts WHERE catalog_fts MATCH 'timezone'",
          )
          .all() as Array<{ kind: string; ref_id: string }>;
        expect(hits).toEqual([{ kind: "rule", ref_id: "BKG-R01" }]);
      } finally {
        db.close();
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
