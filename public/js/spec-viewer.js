// spec-viewer.js — shared interactive vy-spec viewer for the catalog site.
// Vanilla JS, no framework. Mount: <div id="spec-viewer" data-slug="...">.
// Fetches /data/specs/<slug>.json and renders a tabbed, cross-linked spec browser.
// Mermaid diagrams load from CDN with graceful fallback to <pre> source blocks.

(async function () {
  const mountEl = document.getElementById("spec-viewer");
  if (!mountEl) return;
  const slug = mountEl.dataset.slug;
  if (!slug) return;

  // ---------- optional inline meta (learnings etc. from catalog meta.yaml) ----------
  let meta = {};
  try {
    const metaEl = document.getElementById("spec-meta");
    if (metaEl) meta = JSON.parse(metaEl.textContent || "{}");
  } catch {}

  // ---------- fetch spec ----------
  let S = null;
  try {
    const resp = await fetch(`/data/specs/${encodeURIComponent(slug)}.json`);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    S = await resp.json();
  } catch (err) {
    mountEl.innerHTML = `<div class="sv-card sv-error">Failed to load spec data for <b>${slug}</b> (${String(err).replace(/</g, "&lt;")}). Try reloading the page.</div>`;
    return;
  }

  // ---------- mermaid (optional, CDN) ----------
  let mermaid = null;
  const isLight = () => document.documentElement.dataset.theme === "light";
  try {
    mermaid = (await import("https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs")).default;
    mermaid.initialize({ startOnLoad: false, theme: isLight() ? "default" : "dark", securityLevel: "loose" });
  } catch { /* offline or CDN blocked: diagrams render as code blocks */ }

  // ---------- helpers ----------
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const txt = (v) => typeof v === "object" && v !== null
    ? Object.entries(v).map(([k, x]) => `${k}: ${typeof x === "object" && x !== null ? JSON.stringify(x) : x}`).join("; ")
    : esc(v);
  const items = (v) => Array.isArray(v) ? v.map(txt).join("; ") : txt(v);

  // ---------- global index (chips + modal) ----------
  const idx = {}; // id -> {kind, tab, title, html}
  function reg(id, kind, tab, title, html) { if (id) idx[id] = { kind, tab, title, html }; }

  const chip = (id, label) => idx[id]
    ? `<a href="#" class="sv-chip" data-ref="${esc(id)}">${esc(label ?? id)}</a>`
    : esc(label ?? id);
  const chipList = (arr) => (arr || []).map((x) => chip(x)).join(" ");
  const IDRE = /\b([A-Z][A-Z0-9]{1,5}-(?:R|UC)\d+|(?:NF|A|D|T)\d+)\b/g;
  const linkify = (s) => esc(s).replace(IDRE, (m) => (idx[m] ? chip(m) : m));

  const prefixes = S.prefixes || {};
  const domainOf = (id) => (S.domains || []).find((d) => id.startsWith((prefixes[d] || "") + "-")) || "";
  const patBadges = (dn) => ((S.patterns || {})[dn] || [])
    .map((p) => `<span class="sv-pat">${esc(p)}</span>`).join("");

  // ---------- register everything ----------
  for (const d of S.domains || []) {
    const nR = Object.keys(S.rules || {}).filter((r) => r.startsWith((prefixes[d] || "") + "-")).length;
    const nE = (S.entities || []).filter((e) => e.domain === d).length;
    const nU = Object.keys(S.use_cases || {}).filter((u) => u.startsWith((prefixes[d] || "") + "-")).length;
    reg(d, "domain", "domains", "domain: " + d,
      `<p class="sv-dim">${nE} entities · ${nR} rules · ${nU} stories</p><p>${patBadges(d)}</p>`);
  }
  for (const [id, t] of Object.entries(S.rules || {}))
    reg(id, "rule", "rules", id, `<p>${linkify(t)}</p>`);
  for (const [id, v] of Object.entries(S.use_cases || {})) {
    if (!v || typeof v !== "object") continue;
    reg(id, "story", "stories", id, `
      <p>${linkify(v.story || "")} <span class="sv-pill ${String(v.priority || "").toLowerCase()}">${esc(v.priority || "")}</span></p>
      ${(v.acceptance || []).length ? "<h4>Acceptance</h4><ul>" + v.acceptance.map((a) => `<li>${linkify(a)}</li>`).join("") + "</ul>" : ""}
      ${(v.rules || []).length ? "<h4>Rules</h4><p>" + chipList(v.rules) + "</p>" : ""}`);
  }
  for (const [id, t] of Object.entries(S.non_functional && typeof S.non_functional === "object" ? S.non_functional : {}))
    reg(id, "non-functional", "overview", id, `<p>${linkify(t)}</p>`);
  for (const [id, t] of Object.entries(S.assumptions && typeof S.assumptions === "object" ? S.assumptions : {}))
    reg(id, "assumption", "overview", id, `<p>${linkify(t)}</p>`);
  for (const [id, v] of Object.entries(S.decisions || {})) {
    const body = typeof v === "object" && v !== null
      ? `<p>${linkify(v.decision || "")}</p>` +
        ["because", "rejected", "accepted_loss", "revisit_when"].filter((f) => v[f])
          .map((f) => `<h4 class="sv-dec-${f}">${f}</h4><p class="sv-dim">${linkify(v[f])}</p>`).join("")
      : `<p>${linkify(v)}</p>`;
    reg(id, "decision", "decisions", id, body);
  }
  for (const t of S.tasks || [])
    reg(t.id, "task", "overview", t.id, `
      <p><b>${esc(t.title || "")}</b> <span class="sv-pill">${esc(t.status || "")}</span></p>
      ${t.story ? `<p>story: ${chip(t.story)}</p>` : ""}
      ${(t.rules || []).length ? `<p>rules: ${chipList(t.rules)}</p>` : ""}
      ${(t.depends_on || []).length ? `<p>depends on: ${chipList(t.depends_on)}</p>` : ""}`);
  for (const e of S.entities || []) {
    reg(e.name, "entity", "entities", e.name, `
      <p class="sv-dim">domain: ${chip(e.domain)}</p>
      ${(e.fields || []).length ? '<table class="sv-fields"><tr><th>field</th><th>type</th></tr>' +
        e.fields.map((f) => { const [n, t] = f.split(/:(.+)/); return `<tr><td class="sv-id">${esc(n)}</td><td>${linkify(t || "")}</td></tr>`; }).join("") + "</table>" : ""}
      ${(e.relations || []).length ? "<h4>Relations</h4>" + e.relations.map((r) =>
        `<p>${esc(r.kind || "")} → ${chip(r.to)} ${r.via ? `<span class="sv-dim">via ${esc(r.via)}</span>` : ""}</p>`).join("") : ""}`);
  }
  for (const c of S.contracts || [])
    reg(c.name, "contract", "contracts", c.name, `
      <p><span class="sv-pill">${esc(c.kind || "http")}</span>
         ${c.producer ? chip(c.producer) : ""} → ${(c.consumers || []).map((x) => chip(x)).join(" ")}</p>
      ${(c.rules || []).length ? `<p>rules: ${chipList(c.rules)}</p>` : ""}
      ${c.idempotency ? `<p class="sv-dim">idempotency: ${linkify(c.idempotency)}</p>` : ""}
      ${c.on_failure ? `<p class="sv-dim">on_failure: ${linkify(c.on_failure)}</p>` : ""}`);

  // ---------- backlinks ----------
  function backlinks(id) {
    const out = new Set();
    for (const [k, v] of Object.entries(S.use_cases || {}))
      if (v && typeof v === "object" && (v.rules || []).includes(id)) out.add(k);
    for (const t of S.tasks || [])
      if ((t.rules || []).includes(id) || t.story === id || (t.depends_on || []).includes(id)) out.add(t.id);
    for (const c of S.contracts || [])
      if ((c.rules || []).includes(id) || c.producer === id || (c.consumers || []).includes(id)) out.add(c.name);
    for (const e of S.entities || []) {
      if (e.name === id) continue;
      for (const r of e.relations || []) if (r.to === id) out.add(e.name);
      if ((e.fields || []).some((f) => String(f).includes(id))) out.add(e.name);
    }
    for (const [k, v] of Object.entries(S.decisions || {}))
      if (k !== id && typeof v === "object" && v && Object.values(v).some((x) => String(x).includes(id))) out.add(k);
    for (const [k, t] of Object.entries(S.rules || {}))
      if (k !== id && String(t).includes(id)) out.add(k);
    for (const [k, v] of Object.entries(S.use_cases || {})) {
      if (k === id || !v || typeof v !== "object") continue;
      if (String(v.story || "").includes(id) || (v.acceptance || []).some((a) => String(a).includes(id))) out.add(k);
    }
    return [...out].filter((x) => x !== id && idx[x]);
  }

  // ---------- tab model ----------
  const TABS = [];
  const hasRules = Object.keys(S.rules || {}).length > 0;
  const hasStories = Object.values(S.use_cases || {}).some((v) => v && typeof v === "object");
  const hasEntities = (S.entities || []).length > 0;
  const hasDecisions = Object.keys(S.decisions || {}).length > 0;
  const hasContracts = (S.contracts || []).length > 0;
  const hasStates = (S.states || []).some((s) => (s.edges || []).length);
  const hasTasks = (S.tasks || []).length > 0;
  const hasGraph = hasRules || hasEntities;

  TABS.push(["overview", "Overview"]);
  if ((S.domains || []).length) TABS.push(["domains", "Domains"]);
  if (hasRules) TABS.push(["rules", "Rules"]);
  if (hasStories) TABS.push(["stories", "Stories"]);
  if (hasEntities) TABS.push(["entities", "Entities"]);
  if (hasDecisions) TABS.push(["decisions", "Decisions"]);
  if (hasContracts) TABS.push(["contracts", "Contracts"]);
  const hasPatterns = Object.keys(S.patterns || {}).length > 0;
  if (hasPatterns) TABS.push(["patterns", "Patterns"]);
  if (hasEntities || hasContracts || hasStates || hasTasks) TABS.push(["diagrams", "Diagrams"]);
  if (hasGraph) TABS.push(["graph", "Graph"]);

  // ---------- mermaid sources ----------
  const REL = { "one-to-one": "||--||", "one-to-many": "||--o{", "many-to-one": "}o--||", "many-to-many": "}o--o{" };
  function erEmit(ents, fields) {
    let out = "erDiagram\n";
    const names = new Set(ents.map((e) => e.name));
    for (const e of ents) {
      if (fields) {
        out += `  ${e.name} {\n`;
        for (const f of e.fields || []) {
          const [n, t] = f.split(/:(.+)/);
          out += `    ${(t || "").trim().split(/\s+/)[0] || "text"} ${n.trim().replace(/[^A-Za-z0-9_]/g, "_")}\n`;
        }
        out += "  }\n";
      }
      for (const r of e.relations || [])
        out += `  ${e.name} ${REL[r.kind] || "||--o{"} ${r.to} : "${r.via || r.kind}"\n`;
    }
    return out;
  }
  function erDiagrams() {
    if (!hasEntities) return [];
    if (S.entities.length <= 12)
      return [["Data model (ER)", erEmit(S.entities, true)]];
    const byDom = new Map();
    for (const e of S.entities) {
      if (!byDom.has(e.domain)) byDom.set(e.domain, []);
      byDom.get(e.domain).push(e);
    }
    const out = [["Data model (overview, no fields)", erEmit(S.entities, false)]];
    for (const [dom, ents] of byDom) out.push(["ER: " + dom, erEmit(ents, true)]);
    return out;
  }
  function mmNode(n, idmap) {
    if (!idmap.has(n)) idmap.set(n, "mmn" + idmap.size);
    return `${idmap.get(n)}["${String(n).replace(/"/g, "'")}"]`;
  }
  function contractDiagram() {
    const cs = (S.contracts || []).filter((c) => c.producer && (c.consumers || []).length);
    if (!cs.length) return "";
    const idmap = new Map();
    let out = "flowchart LR\n";
    for (const c of cs) {
      const arrow = ["event", "queue", "job"].includes(c.kind) ? "-.->" : "-->";
      for (const k of c.consumers)
        out += `  ${mmNode(c.producer, idmap)} ${arrow}|"${c.name} (${c.kind})"| ${mmNode(k, idmap)}\n`;
    }
    return out;
  }
  function stateCode(s) {
    const ids = new Map();
    const sid = (x) => { if (!ids.has(x)) ids.set(x, "st" + ids.size); return ids.get(x); };
    for (const [a, b] of s.edges) { sid(a); sid(b); }
    let out = "stateDiagram-v2\n";
    for (const [name, id] of ids) out += `  state "${String(name).replace(/"/g, "'")}" as ${id}\n`;
    out += `  [*] --> ${sid(s.edges[0][0])}\n`;
    out += s.edges.map(([a, b]) => `  ${sid(a)} --> ${sid(b)}`).join("\n");
    return out;
  }
  function stateDiagrams() {
    return (S.states || []).filter((s) => (s.edges || []).length).map((s) => ({
      entity: s.entity,
      code: stateCode(s),
    }));
  }
  function taskDiagram() {
    if (!hasTasks) return "";
    let out = "flowchart TD\n";
    for (const t of S.tasks) {
      out += `  ${t.id}["${t.id} ${esc(t.title).replace(/"/g, "")}"]\n`;
      for (const d of t.depends_on || []) out += `  ${d} --> ${t.id}\n`;
    }
    out += "  classDef done fill:#1a7f37,color:#fff\n";
    const done = S.tasks.filter((t) => t.status === "done").map((t) => t.id);
    if (done.length) out += `  class ${done.join(",")} done\n`;
    return out;
  }

  const mm = []; // mermaid sources by index
  function diagramBlock(title, code) {
    if (!code) return "";
    mm.push(code);
    return `${title ? `<h3 class="sv-h3">${esc(title)}</h3>` : ""}<div class="sv-mm" data-mm="${mm.length - 1}">
      <div class="sv-mmbar">
        <button type="button" data-z="out" title="zoom out" aria-label="zoom out">−</button>
        <button type="button" data-z="in" title="zoom in" aria-label="zoom in">+</button>
        <button type="button" data-z="reset" title="reset" aria-label="reset zoom">⟲</button>
        <button type="button" data-z="src" class="sv-srcbtn" title="show source" aria-label="show source">&lt;/&gt;</button>
        <button type="button" data-z="fs" title="fullscreen" aria-label="fullscreen">⛶</button>
        <span class="sv-zl">100%</span>
      </div>
      <div class="sv-stage"><div class="sv-mmi"></div></div>
      <pre class="sv-hidden"></pre>
    </div>`;
  }

  // ---------- tab content builders ----------
  const kv = (m, label) => m && typeof m === "object" && Object.keys(m).length
    ? `<h3 class="sv-h3">${label}</h3><ul>` + Object.entries(m).map(([k, v]) =>
        `<li class="sv-item">${chip(k)} ${linkify(typeof v === "object" && v !== null ? Object.entries(v).map(([a, b]) => `${a}: ${b}`).join("; ") : String(v))}</li>`).join("") + "</ul>" : "";

  function buildOverview() {
    const learnings = meta.learnings || [];
    return `
      ${S.vision ? `<div class="sv-card sv-item"><b>${linkify(S.vision)}</b>
        <span class="sv-pill">size ${esc(S.size)}</span><span class="sv-pill">spec v${esc(S.spec_version)}</span></div>` : ""}
      ${learnings.length ? `<div class="sv-card sv-learnings sv-item"><h3 class="sv-h3 sv-learn-h">Architectural Learnings &amp; Edge Cases</h3>
        <ul>${learnings.map((l) => `<li>${esc(l)}</li>`).join("")}</ul></div>` : ""}
      ${kv(S.users, "Users")}
      ${S.scope ? `<h3 class="sv-h3">Scope</h3><ul>${(Array.isArray(S.scope) ? S.scope : [S.scope]).map((x) => `<li class="sv-item sv-dim">${txt(x)}</li>`).join("")}</ul>` : ""}
      ${S.out_of_scope ? `<h3 class="sv-h3">Out of scope</h3><ul>${(Array.isArray(S.out_of_scope) ? S.out_of_scope : [S.out_of_scope]).map((x) => `<li class="sv-item sv-dim">${txt(x)}</li>`).join("")}</ul>` : ""}
      ${kv(S.non_functional, "Non-functional")}
      ${S.constraints ? `<h3 class="sv-h3">Constraints</h3><div class="sv-card sv-dim sv-item">${items(S.constraints)}</div>` : ""}
      ${kv(S.assumptions, "Assumptions")}
      ${S.stack && Object.keys(S.stack).length ? `<h3 class="sv-h3">Stack</h3><table class="sv-fields">${Object.entries(S.stack).map(([k, v]) => `<tr class="sv-item"><td class="sv-dim">${esc(k)}</td><td>${txt(v)}</td></tr>`).join("")}</table>` : ""}
      ${(S.external || []).length ? `<h3 class="sv-h3">External</h3><p>${S.external.map(esc).join(", ")}</p>` : ""}
      ${hasTasks ? `<h3 class="sv-h3">Tasks</h3><table class="sv-fields"><tr><th></th><th>id</th><th>title</th><th>story</th><th>rules</th><th>deps</th></tr>
        ${S.tasks.map((t) => `<tr class="sv-item"><td class="sv-${t.status}">${esc(t.status)}</td><td>${chip(t.id)}</td>
          <td>${linkify(t.title)}</td><td>${t.story ? chip(t.story) : ""}</td>
          <td>${chipList(t.rules)}</td><td>${chipList(t.depends_on)}</td></tr>`).join("")}</table>` : ""}
      ${S.checklist && Object.keys(S.checklist).length ? `<h3 class="sv-h3">Checklist</h3><table class="sv-fields">${Object.entries(S.checklist).map(([k, v]) => {
        const cls = String(v).startsWith("yes") ? "sv-done" : String(v).startsWith("na:") ? "sv-dim" : "sv-warn";
        return `<tr class="sv-item"><td class="sv-id">${esc(k)}</td><td class="${cls}">${linkify(typeof v === "object" ? JSON.stringify(v) : String(v))}</td></tr>`; }).join("")}</table>` : ""}`;
  }

  function domainParts(dn) {
    const pref = (prefixes[dn] || "") ;
    return {
      pref,
      ents: (S.entities || []).filter((e) => e.domain === dn),
      rules: Object.entries(S.rules || {}).filter(([r]) => r.startsWith(pref + "-")),
      ucs: Object.entries(S.use_cases || {}).filter(([k, v]) => v && typeof v === "object" && k.startsWith(pref + "-")),
      st: (S.states || []).filter((s) => s.domain === dn),
    };
  }

  function buildDomains() {
    return (S.domains || []).map((dn) => {
      const p = domainParts(dn);
      return `<div class="sv-card sv-item" data-id="${esc(dn)}">
        <div class="sv-domhead">
          <b>${chip(dn)}</b>
          ${p.pref ? `<span class="sv-pill sv-prefix">${esc(p.pref)}</span>` : ""}
          <span class="sv-dim sv-counts">${p.ents.length} entities · ${p.rules.length} rules · ${p.ucs.length} stories</span>
        </div>
        ${patBadges(dn) ? `<div class="sv-pats">${patBadges(dn)}</div>` : ""}
        ${p.ents.length ? `<div class="sv-domrow"><span class="sv-dim">entities:</span> ${p.ents.map((e) => chip(e.name)).join(" ")}</div>` : ""}
        ${p.rules.length ? `<div class="sv-domrow"><span class="sv-dim">rules:</span> ${p.rules.map(([r]) => chip(r)).join(" ")}</div>` : ""}
        ${p.ucs.length ? `<div class="sv-domrow"><span class="sv-dim">stories:</span> ${p.ucs.map(([k]) => chip(k)).join(" ")}</div>` : ""}
        ${p.st.map((s) => `<div class="sv-dim sv-states">states ${chip(s.entity)}: ${(s.edges || []).map(([a, b]) => `${esc(a)} → ${esc(b)}`).join(", ")}</div>`).join("")}
      </div>`;
    }).join("");
  }

  function buildRules() {
    return (S.domains || []).map((dn) => {
      const p = domainParts(dn);
      if (!p.rules.length) return "";
      return `<section class="sv-group">
        <h3 class="sv-h3 sv-domtitle">${chip(dn)} ${patBadges(dn)}</h3>
        <ul class="sv-rulelist">${p.rules.map(([r, t]) =>
          `<li class="sv-item sv-rule" data-id="${esc(r)}">${chip(r)} <span>${linkify(t)}</span></li>`).join("")}</ul>
      </section>`;
    }).join("");
  }

  function buildStories() {
    return (S.domains || []).map((dn) => {
      const p = domainParts(dn);
      if (!p.ucs.length) return "";
      return `<section class="sv-group">
        <h3 class="sv-h3 sv-domtitle">${chip(dn)} ${patBadges(dn)}</h3>
        ${p.ucs.map(([k, v]) => `<div class="sv-card sv-item" data-id="${esc(k)}">
          ${chip(k)} <span class="sv-pill ${String(v.priority || "").toLowerCase()}">${esc(v.priority || "")}</span> ${linkify(v.story || "")}
          ${(v.acceptance || []).length ? `<ul>${v.acceptance.map((a) => `<li class="sv-dim">${linkify(a)}</li>`).join("")}</ul>` : ""}
          ${(v.rules || []).length ? `<div>rules: ${chipList(v.rules)}</div>` : ""}
        </div>`).join("")}
      </section>`;
    }).join("");
  }

  function buildEntities() {
    return (S.domains || []).map((dn) => {
      const p = domainParts(dn);
      if (!p.ents.length) return "";
      return `<section class="sv-group">
        <h3 class="sv-h3 sv-domtitle">${chip(dn)} ${patBadges(dn)}</h3>
        ${p.ents.map((e) => `<div class="sv-card sv-item" data-id="${esc(e.name)}">
          <b>${chip(e.name)}</b>
          ${(e.fields || []).length ? `<div class="sv-tablewrap"><table class="sv-fields"><tr><th>field</th><th>type</th></tr>${e.fields.map((f) => {
            const [n, t] = f.split(/:(.+)/);
            return `<tr><td class="sv-id">${esc(n)}</td><td>${linkify(t || "")}</td></tr>`; }).join("")}</table></div>` : ""}
          ${(e.relations || []).map((r) => `<div class="sv-dim">→ ${chip(r.to)} <span class="sv-pill">${esc(r.kind)}</span>${r.via ? " via " + esc(r.via) : ""}</div>`).join("")}
        </div>`).join("")}
      </section>`;
    }).join("");
  }

  function buildDecisions() {
    return Object.entries(S.decisions || {}).map(([k, v]) => {
      if (typeof v !== "object" || v === null)
        return `<div class="sv-card sv-item" data-id="${esc(k)}">${chip(k)} ${linkify(v)}</div>`;
      return `<div class="sv-card sv-item sv-decision" data-id="${esc(k)}">
        <div class="sv-dechead">${chip(k)} <span class="sv-decwhat">${linkify(v.decision || "")}</span></div>
        <dl class="sv-decl">
          ${v.because ? `<div class="sv-decrow"><dt>because</dt><dd>${linkify(v.because)}</dd></div>` : ""}
          ${v.rejected ? `<div class="sv-decrow sv-dec-rejected"><dt>rejected</dt><dd>${linkify(v.rejected)}</dd></div>` : ""}
          ${v.accepted_loss ? `<div class="sv-decrow sv-dec-loss"><dt>accepted loss</dt><dd>${linkify(v.accepted_loss)}</dd></div>` : ""}
          ${v.revisit_when ? `<div class="sv-decrow sv-dec-revisit"><dt>revisit when</dt><dd>${linkify(v.revisit_when)}</dd></div>` : ""}
        </dl>
      </div>`;
    }).join("");
  }

  function buildContracts() {
    return (S.contracts || []).map((c) => `<div class="sv-card sv-item" data-id="${esc(c.name)}">
      <span class="sv-id">${chip(c.name)}</span> <span class="sv-pill">${esc(c.kind)}</span>
      ${c.producer ? `${chip(c.producer)} → ${(c.consumers || []).map((x) => chip(x)).join(" ")}` : ""}
      ${(c.rules || []).length ? `<div>rules: ${chipList(c.rules)}</div>` : ""}
      ${c.idempotency ? `<div class="sv-dim">idempotency: ${linkify(c.idempotency)}</div>` : ""}
      ${c.on_failure ? `<div class="sv-dim">on_failure: ${linkify(c.on_failure)}</div>` : ""}
    </div>`).join("");
  }

  const GOF_PATTERNS = {
    factory: ["creational", "Factory Method / Abstract Factory — object creation is delegated to a factory instead of direct instantiation, so the type produced can vary by configuration or input."],
    builder: ["creational", "Builder — separates construction of a complex object from its representation, step by step."],
    singleton: ["creational", "Singleton — a single shared instance (service container, registry) instead of repeated construction."],
    prototype: ["creational", "Prototype — new objects created by copying a template instance."],
    adapter: ["structural", "Adapter — converts one interface into another expected by clients (ports-and-adapters is its architectural cousin)."],
    decorator: ["structural", "Decorator — behavior added by wrapping an object without subclassing (middleware, wrappers)."],
    facade: ["structural", "Facade — a simplified entry point hiding a complex subsystem."],
    proxy: ["structural", "Proxy — a stand-in controlling access to another object (lazy loading, caching, access control)."],
    composite: ["structural", "Composite — trees of objects treated uniformly (category trees, nested structures)."],
    observer: ["behavioral", "Observer — objects subscribe to events and react when state changes (hooks, listeners, event dispatchers)."],
    strategy: ["behavioral", "Strategy — interchangeable algorithms selected at runtime behind a common interface."],
    command: ["behavioral", "Command — operations encapsulated as objects, enabling queuing, undo and scheduling."],
    state: ["behavioral", "State — behavior varies with internal state, with explicit transitions."],
    "template-method": ["behavioral", "Template Method — skeleton of an algorithm fixed in a base, steps overridden by subclasses."],
    mediator: ["behavioral", "Mediator — components communicate through a central coordinator instead of directly."],
    "chain-of-responsibility": ["behavioral", "Chain of Responsibility — a request passes along a chain of handlers until one handles it."],
    iterator: ["behavioral", "Iterator — sequential access to a collection without exposing its structure."],
  };
  const ARCH_PATTERNS = {
    "state-machine": "Explicit state machine — entity lifecycle modeled as named states with guarded transitions.",
    "soft-delete": "Soft delete — records are flagged deleted instead of removed, preserving history and referential integrity.",
    repository: "Repository — collection-like abstraction over persistence, decoupling domain logic from storage.",
    "value-object": "Value object — small immutable types defined by their attributes (money, currency, email) instead of primitives.",
    "event-sourcing": "Event sourcing / activity stream — state derived from an append-only log of events.",
    outbox: "Outbox — outbound events written in the same transaction as state changes, then dispatched reliably.",
    "embedded-queue": "Embedded queue — background jobs scheduled and processed inside the application itself.",
    "plugin-architecture": "Plugin architecture — extensibility via hook points where modules register behavior.",
    "rbac-matrix": "RBAC matrix — permissions resolved from a role x scope x action matrix.",
    "polymorphic-relation": "Polymorphic relation — a relation targeting multiple entity types via (type, id) pairs.",
    "category-tree": "Category tree — hierarchical self-referencing taxonomy.",
    "ports-and-adapters": "Ports and adapters (hexagonal) — core logic isolated behind interfaces, integrations as adapters.",
    cache: "Cache — computed or fetched data memoized to avoid repeated expensive work.",
  };

  // Canonical UML (mermaid) per pattern. `state-machine` is rendered from the
  // domain's own `states` data instead of a template — see patternUmls().
  const PATTERN_UML = {
    factory: `classDiagram
  Creator --> Product : create()
  Creator <|-- ConcreteCreator
  Product <|-- ConcreteProductA
  Product <|-- ConcreteProductB`,
    builder: `classDiagram
  Director --> Builder : construct()
  Builder <|-- ConcreteBuilder
  ConcreteBuilder ..> Product : produces`,
    singleton: `classDiagram
  class Singleton {
    -static instance$ Singleton
    -Singleton()
    +getInstance()$ Singleton
  }
  Singleton ..> Singleton : instance`,
    prototype: `classDiagram
  class Prototype {
    +clone() Prototype
  }
  Prototype <|-- ConcretePrototypeA
  Prototype <|-- ConcretePrototypeB`,
    adapter: `classDiagram
  Client --> Target
  Adapter ..|> Target
  Adapter --> Adaptee : delegates`,
    decorator: `classDiagram
  Component <|-- ConcreteComponent
  Component <|-- Decorator
  Decorator o-- Component : wraps
  Decorator <|-- ConcreteDecoratorA
  Decorator <|-- ConcreteDecoratorB`,
    facade: `classDiagram
  Client --> Facade
  Facade --> SubsystemA
  Facade --> SubsystemB
  Facade --> SubsystemC`,
    proxy: `classDiagram
  Subject <|.. RealSubject
  Subject <|.. Proxy
  Proxy o--> RealSubject : controls access`,
    composite: `classDiagram
  Component <|-- Leaf
  Component <|-- Composite
  Composite o-- Component : children`,
    observer: `classDiagram
  Subject o-- Observer : subscribers
  Observer <|-- ConcreteObserverA
  Observer <|-- ConcreteObserverB
  Subject ..> Observer : notify()`,
    strategy: `classDiagram
  Context o-- Strategy
  Strategy <|-- ConcreteStrategyA
  Strategy <|-- ConcreteStrategyB`,
    command: `classDiagram
  Invoker --> Command : queue/execute
  Command <|-- ConcreteCommand
  ConcreteCommand --> Receiver : action()`,
    state: `classDiagram
  Context o-- State
  State <|-- ConcreteStateA
  State <|-- ConcreteStateB
  Context ..> State : request() delegates`,
    "template-method": `classDiagram
  class AbstractClass {
    +templateMethod()
    #primitiveOp()*
  }
  AbstractClass <|-- ConcreteClass`,
    mediator: `classDiagram
  Mediator <|-- ConcreteMediator
  Colleague --> Mediator
  Colleague <|-- ConcreteColleagueA
  Colleague <|-- ConcreteColleagueB
  ConcreteMediator o-- Colleague : coordinates`,
    "chain-of-responsibility": `classDiagram
  Client --> Handler
  Handler o-- Handler : successor
  Handler <|-- ConcreteHandlerA
  Handler <|-- ConcreteHandlerB`,
    iterator: `classDiagram
  Client --> Iterator
  Aggregate ..> Iterator : createIterator()
  Iterator <|-- ConcreteIterator
  Aggregate <|-- ConcreteAggregate
  ConcreteIterator ..> ConcreteAggregate : traverses`,
    "soft-delete": `stateDiagram-v2
  [*] --> Active
  Active --> Deleted : delete() flags row
  Deleted --> Active : restore()
  Deleted --> Purged : hard delete (rare)`,
    repository: `classDiagram
  DomainService --> Repository
  Repository <|.. OrmRepository
  Repository <|.. CachedRepository
  OrmRepository ..> Database : persists`,
    "value-object": `classDiagram
  Entity o-- Money
  class Money {
    +amount
    +currency
    +equals(Money) bool
  }
  note for Money "equality by value, immutable, no identity"`,
    "event-sourcing": `sequenceDiagram
  Command->>Aggregate: apply(intent)
  Aggregate->>EventStore: append(events)
  EventStore-->>Projection: replay(event stream)
  Projection-->>ReadModel: update view`,
    outbox: `sequenceDiagram
  Service->>DB: tx: write entity + outbox row
  Worker->>DB: poll unpublished outbox rows
  Worker->>Broker: publish event
  Worker->>DB: mark row published`,
    "embedded-queue": `sequenceDiagram
  Caller->>Queue: enqueue(job)
  Scheduler->>Queue: due jobs scan
  Queue->>Worker: dispatch
  Worker->>Job: perform()
  Worker-->>Queue: ack / retry`,
    "plugin-architecture": `classDiagram
  Host --> PluginAPI : discovers/loads
  PluginAPI <|.. PluginA
  PluginAPI <|.. PluginB
  Host ..> PluginAPI : emits hook points`,
    "rbac-matrix": `classDiagram
  User "*" -- "*" Role : assigned
  Role "*" -- "*" Permission : grants
  class Permission {
    +scope
    +action
  }
  User ..> Permission : allowed? via matrix`,
    "polymorphic-relation": `classDiagram
  class Activity {
    parent_type
    parent_id
  }
  Activity --> ParentRef : (parent_type, parent_id)
  ParentRef <|.. Account
  ParentRef <|.. Lead
  ParentRef <|.. Case`,
    "category-tree": `classDiagram
  Category o-- Category : parent_id (self-ref)
  class Category {
    +id
    +parent_id
    +path
  }`,
    "ports-and-adapters": `classDiagram
  CoreDomain o-- Port : depends on interface only
  Port <|.. RestAdapter
  Port <|.. QueueAdapter
  Port <|.. CliAdapter
  RestAdapter ..> ExternalWorld`,
    cache: `sequenceDiagram
  Client->>Cache: get(key)
  alt cache hit
    Cache-->>Client: value
  else cache miss
    Cache->>Store: fetch/compute
    Store-->>Cache: value
    Cache-->>Client: value (stored)
  end`,
  };

  // Data-driven UML: substitute real spec names (entities, users, contracts,
  // rule ids) into the pattern structure wherever the pattern's roles map
  // cleanly to spec data. Everything else keeps the canonical template above.
  const clsName = (n) => String(n).replace(/[^A-Za-z0-9_]/g, "_");
  const domainEnts = (dn) => (S.entities || []).filter((e) => e.domain === dn);
  const domainRules = (dn) => {
    const p = (prefixes[dn] || "") + "-";
    return Object.keys(S.rules || {}).filter((r) => r.startsWith(p));
  };
  const contractsOf = (doms, kinds) =>
    (S.contracts || []).filter((c) => doms.includes(c.producer) && (!kinds || kinds.includes(c.kind)));

  // per-domain builders return [title, mermaid] pairs; [] means "no data"
  const DATA_UML = {
    "state-machine"(doms) {
      return (S.states || [])
        .filter((s) => doms.includes(s.domain) && (s.edges || []).length)
        .map((s) => ["states: " + s.entity, stateCode(s)]);
    },
    "polymorphic-relation"(doms) {
      return doms.slice(0, 3).flatMap((dn) => {
        const ents = domainEnts(dn);
        const holders = ents.filter((e) =>
          (e.fields || []).some((f) => /^(related)?parent(_type|Id)?\s*:/i.test(f) || /parent(_type|_id|Id|Type)?\s*:/.test(f)));
        if (!holders.length) return [];
        const targets = [...new Set(holders.flatMap((h) =>
          (h.relations || []).filter((r) => /parent/i.test(r.via || "")).map((r) => r.to)))].slice(0, 5);
        let code = "classDiagram\n";
        for (const h of holders.slice(0, 4)) {
          const pf = (h.fields || []).find((f) => /parent/i.test(f));
          code += `  class ${clsName(h.name)} {\n    ${(pf || "parent: (type,id)").trim()}\n  }\n`;
          code += `  ${clsName(h.name)} --> ParentRef\n`;
        }
        for (const t of targets) code += `  ParentRef <|.. ${clsName(t)}\n`;
        if (!targets.length) code += `  ParentRef <|.. AnyParentEntity\n`;
        return [[`${dn}: polymorphic parent`, code]];
      });
    },
    "category-tree"(doms) {
      return doms.slice(0, 3).flatMap((dn) => {
        const selfRef = domainEnts(dn).filter((e) =>
          (e.fields || []).some((f) => new RegExp(`parent.*${e.name}`, "i").test(f)) ||
          (e.relations || []).some((r) => r.to === e.name));
        if (!selfRef.length) return [];
        const e = selfRef[0];
        const n = clsName(e.name);
        return [[`${dn}: ${e.name} tree`,
          `classDiagram\n  ${n} o-- ${n} : parent (self-ref)\n  class ${n} {\n` +
          (e.fields || []).slice(0, 6).map((f) => `    ${f.trim()}\n`).join("") + `  }`]];
      });
    },
    observer(doms) {
      return doms.slice(0, 3).flatMap((dn) => {
        const ents = domainEnts(dn).slice(0, 3);
        const rules = domainRules(dn).slice(0, 5);
        if (!ents.length || !rules.length) return [];
        const sys = (S.users || {}).system ? "system" : "Hooks";
        let code = `classDiagram\n  class ${sys} {\n    <<hooks/listeners>>\n` +
          rules.map((r) => `    ${r}\n`).join("") + `  }\n`;
        for (const e of ents) code += `  ${clsName(e.name)} ..> ${sys} : notifies\n`;
        return [[`${dn}: hooks react to changes`, code]];
      });
    },
    "rbac-matrix"(doms) {
      const actors = Object.keys(S.users || {}).filter((u) => u !== "system").slice(0, 5);
      if (!actors.length) return [];
      let code = "classDiagram\n";
      for (const a of actors) code += `  Actor <|-- ${clsName(a)}\n`;
      code += `  Actor "*" -- "*" Role : assigned\n  Role "*" -- "*" Permission : grants\n` +
        `  class Permission {\n    +scope\n    +action\n  }\n`;
      return [[`roles from spec users`, code]];
    },
    "soft-delete"(doms) {
      return doms.slice(0, 3).flatMap((dn) => {
        const e = domainEnts(dn).find((x) => (x.fields || []).some((f) => /^deleted\b/.test(f)));
        if (!e) return [];
        const n = clsName(e.name);
        return [[`${dn}: ${e.name}`, `stateDiagram-v2\n  [*] --> Active : create ${n}\n` +
          `  Active --> Deleted : delete() sets deleted=true\n` +
          `  Deleted --> Active : restore()\n  Deleted --> [*] : hard delete`]];
      });
    },
    "value-object"(doms) {
      return doms.slice(0, 2).flatMap((dn) => {
        const e = domainEnts(dn).filter((x) => (x.fields || []).length <= 12)
          .sort((a, b) => (a.fields || []).length - (b.fields || []).length)[0];
        if (!e) return [];
        return [[`${dn}: ${e.name}`,
          `classDiagram\n  class ${clsName(e.name)} {\n    <<value object>>\n` +
          (e.fields || []).slice(0, 6).map((f) => `    ${f.trim()}\n`).join("") +
          `    +equals(other) bool\n  }`]];
      });
    },
    repository(doms) {
      return doms.slice(0, 2).flatMap((dn) => {
        const e = domainEnts(dn)[0];
        if (!e) return [];
        const n = clsName(e.name);
        return [[`${dn}: ${e.name}Repository`,
          `classDiagram\n  Service --> ${n}Repository\n  Repository <|.. ${n}Repository\n` +
          `  ${n}Repository ..> ${n} : loads/persists`]];
      });
    },
    "embedded-queue"(doms) {
      const jobs = contractsOf(doms, ["job", "queue"]).slice(0, 3);
      if (!jobs.length) return [];
      let code = "sequenceDiagram\n  Scheduler->>Queue: enqueue due jobs\n";
      for (const j of jobs) code += `  Queue->>Worker: run ${j.name}\n`;
      code += `  Worker-->>Queue: ack / retry`;
      return [[`queue jobs: ${jobs.map((j) => j.name).join(", ")}`, code]];
    },
    outbox(doms) {
      const cs = contractsOf(doms, ["event", "queue", "job"]).slice(0, 2);
      if (!cs.length) return [];
      const dn = cs[0].producer;
      let code = `sequenceDiagram\n  ${clsName(dn)}->>DB: tx: entity + outbox row\n` +
        `  Worker->>DB: poll unpublished\n`;
      for (const c of cs) code += `  Worker->>${clsName(c.name)}: publish (${c.kind})\n`;
      code += `  Worker->>DB: mark published`;
      return [[`outbox producers in ${dn}`, code]];
    },
    "event-sourcing"(doms) {
      return doms.slice(0, 2).flatMap((dn) => {
        const e = domainEnts(dn)[0];
        const fan = contractsOf([dn], ["event", "queue"])[0];
        if (!e) return [];
        return [[`${dn}: ${e.name} stream`,
          `sequenceDiagram\n  Change->>Stream: append (${e.name} event)\n` +
          `  Stream-->>${clsName(fan ? fan.name : "Consumers")}: replay/fan-out\n` +
          `  Stream-->>ReadModel: project`]];
      });
    },
    "ports-and-adapters"(doms) {
      return doms.slice(0, 2).flatMap((dn) => {
        const cs = contractsOf([dn]).slice(0, 4);
        if (!cs.length) return [];
        let code = `classDiagram\n  ${clsName(dn)} o-- Port : core depends on interface\n`;
        for (const c of cs) code += `  Port <|.. ${clsName(c.name)} : ${c.kind}\n`;
        return [[`${dn}: ports/adapters`, code]];
      });
    },
    "plugin-architecture"(doms) {
      return doms.slice(0, 2).flatMap((dn) => {
        const cs = contractsOf([dn]).slice(0, 4);
        const plug = cs.length ? cs.map((c) => c.name) : domainRules(dn).slice(0, 4);
        if (!plug.length) return [];
        let code = `classDiagram\n  ${clsName(dn)} --> HookPoint : emits\n`;
        for (const p of plug) code += `  HookPoint <|.. ${clsName(p)}\n`;
        return [[`${dn}: hook points`, code]];
      });
    },
    factory(doms) {
      return doms.slice(0, 2).flatMap((dn) => {
        const e = domainEnts(dn)[0];
        if (!e) return [];
        const n = clsName(e.name);
        return [[`${dn}: ${e.name}Factory`,
          `classDiagram\n  ${n}Factory --> ${n} : create()\n` +
          `  Factory <|-- ${n}Factory\n  ${n}Factory ..> ${n} : validates & assembles`]];
      });
    },
    cache(doms) {
      const c = contractsOf(doms).filter((x) => (x.consumers || []).length)[0];
      const dn = doms[0];
      const what = c ? c.name : dn;
      return [[`cache around ${what}`,
        `sequenceDiagram\n  Caller->>Cache: get(${clsName(what)})\n` +
        `  alt hit\n    Cache-->>Caller: cached\n  else miss\n` +
        `    Cache->>${clsName(dn)}: compute\n    ${clsName(dn)}-->>Cache: result\n` +
        `    Cache-->>Caller: result (stored)\n  end`]];
    },
  };
  const DATA_UML_MAX = 3; // per-card cap for data-driven diagrams

  // pattern_details.roles ({role: name|[names]}) -> classDiagram: consecutive
  // role groups chain with a `key`-labeled edge; multi-value roles fan out
  // through a hub node named after the role.
  const toList = (v) => v == null ? [] : Array.isArray(v) ? v : [v];
  function rolesUml(roles) {
    let out = "classDiagram\n", prev = null, edges = 0;
    for (const [k, v] of Object.entries(roles)) {
      const vals = toList(v).map((x) => clsName(x)).filter(Boolean);
      if (!vals.length) continue;
      let node;
      if (vals.length === 1) {
        node = vals[0];
      } else {
        node = clsName(k);
        out += `  class ${node}\n`;
        for (const x of vals) out += `  ${node} <|-- ${x}\n`;
      }
      if (prev) { out += `  ${prev} --> ${node} : ${k}\n`; edges++; }
      prev = node;
    }
    return edges ? out : "";
  }

  function patternUmls(pat, doms) {
    // 1. pattern_details.roles — real class names recorded during extraction
    const det = [];
    for (const dn of doms) {
      const d = ((S.patterns_detail || {})[dn] || {})[pat];
      if (d && typeof d === "object" && d.roles && typeof d.roles === "object") {
        const code = rolesUml(d.roles);
        if (code) det.push([d.note ? `${dn} — ${d.note}` : dn, code]);
      }
    }
    if (det.length) {
      const shown = det.slice(0, DATA_UML_MAX);
      return { blocks: shown, more: det.length - shown.length, real: true };
    }
    // 2. derived from entities/states/contracts

    const build = DATA_UML[pat];
    if (build) {
      const all = build(doms);
      if (all.length) {
        const shown = all.slice(0, pat === "state-machine" ? 4 : DATA_UML_MAX);
        return { blocks: shown, more: all.length - shown.length, real: true };
      }
    }
    const code = PATTERN_UML[pat];
    return { blocks: code ? [["", code]] : [], more: 0, real: false };
  }

  function buildPatterns() {
    const byPat = new Map();
    for (const [dn, pats] of Object.entries(S.patterns || {}))
      for (const p of pats || []) {
        if (!byPat.has(p)) byPat.set(p, []);
        byPat.get(p).push(dn);
      }
    if (!byPat.size) return '<p class="sv-dim">No patterns recorded.</p>';
    const rows = [...byPat.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
    const nGof = rows.filter(([p]) => GOF_PATTERNS[p]).length;
    const cards = rows.map(([pat, doms]) => {
      const gof = GOF_PATTERNS[pat];
      const desc = gof ? gof[1] : (ARCH_PATTERNS[pat] || "");
      const catCls = gof ? "gof" : "arch";
      const catLbl = gof ? `GoF ${gof[0]}` : "architectural";
      const { blocks, more, real } = patternUmls(pat, doms);
      const srcPill = blocks.length
        ? `<span class="sv-pill ${real ? "sv-patcat-gof" : ""}">${real ? "from spec data" : "canonical UML"}</span>`
        : "";
      const umlHtml = (blocks.length || more)
        ? `<div class="sv-patumls">${blocks.map(([t, c]) => diagramBlock(t, c)).join("")}${more ? `<p class="sv-dim">+${more} more ${pat === "state-machine" ? "state machine" : "diagram"}${more === 1 ? "" : "s"} in the Diagrams tab</p>` : ""}</div>`
        : "";
      const evidence = doms.flatMap((d) => domainRules(d)).slice(0, 8);
      return `<div class="sv-card sv-item" data-id="pat-${esc(pat)}">
        <div class="sv-domhead"><b>${esc(pat)}</b>
          <span class="sv-pill sv-patcat-${catCls}">${catLbl}</span>
          <span class="sv-dim sv-counts">${doms.length} domain${doms.length === 1 ? "" : "s"}</span>
          ${srcPill}
        </div>
        ${desc ? `<p class="sv-dim sv-patdesc">${esc(desc)}</p>` : ""}
        ${umlHtml}
        <div class="sv-domrow"><span class="sv-dim">used in:</span> ${doms.map((d) => chip(d)).join(" ")}</div>
        ${evidence.length ? `<div class="sv-domrow"><span class="sv-dim">evidence:</span> ${evidence.map((r) => chip(r)).join(" ")}</div>` : ""}
      </div>`;
    }).join("");
    return `<p class="sv-dim">Design patterns detected per domain. <b>${nGof}</b> of ${rows.length} are classic GoF patterns; the rest are architectural/enterprise patterns. Click a domain chip to inspect it.</p>` + cards;
  }

  function buildDiagrams() {
    return erDiagrams().map(([t, c]) => diagramBlock(t, c)).join("") +
      diagramBlock("Contracts", contractDiagram()) +
      stateDiagrams().map((s) => diagramBlock("States: " + s.entity, s.code)).join("") +
      diagramBlock("Task DAG", taskDiagram());
  }

  function buildGraph() {
    return `<div class="sv-gwrap">
      <div class="sv-gtools"></div>
      <canvas class="sv-gcanvas" height="560"></canvas>
      <div class="sv-gtip"></div>
      <div class="sv-ghelp sv-dim">scroll to zoom · drag to pan · drag a node to move it · click a node for details</div>
    </div>`;
  }

  const BUILDERS = {
    overview: buildOverview,
    domains: buildDomains,
    rules: buildRules,
    stories: buildStories,
    entities: buildEntities,
    decisions: buildDecisions,
    contracts: buildContracts,
    patterns: buildPatterns,
    diagrams: buildDiagrams,
    graph: buildGraph,
  };

  // ---------- render shell ----------
  const FILTERABLE = new Set(["overview", "domains", "rules", "stories", "entities", "decisions", "contracts", "patterns"]);
  mountEl.innerHTML = `
    <div class="sv-tabbarwrap">
      <div class="sv-tabbar" role="tablist" aria-label="Spec sections">
        ${TABS.map(([id, label], i) => `<button type="button" role="tab" id="sv-tab-${id}" aria-controls="sv-panel-${id}"
          aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-tab="${id}" class="sv-tab${i === 0 ? " sv-on" : ""}">${label}</button>`).join("")}
      </div>
    </div>
    ${TABS.map(([id], i) => `<div role="tabpanel" id="sv-panel-${id}" aria-labelledby="sv-tab-${id}" data-panel="${id}"
      class="sv-panel${i === 0 ? "" : " sv-hidden"}" tabindex="0">
      ${FILTERABLE.has(id) ? `<input type="search" class="sv-q" placeholder="filter ${id}…" aria-label="filter ${id}">` : ""}
      <div class="sv-body"></div>
    </div>`).join("")}
    <div class="sv-modal" role="dialog" aria-modal="true" aria-label="Item details">
      <div class="sv-mbox">
        <div class="sv-mhead">
          <span class="sv-mt"></span><span class="sv-mk"></span>
          <button type="button" class="sv-mclose" aria-label="close">×</button>
        </div>
        <div class="sv-mbody"></div>
        <div class="sv-mback"></div>
      </div>
    </div>`;

  const panels = {};
  for (const [id] of TABS) panels[id] = mountEl.querySelector(`[data-panel="${id}"]`);
  const renderedTabs = new Set();

  function renderTab(id) {
    if (renderedTabs.has(id)) return;
    renderedTabs.add(id);
    const body = panels[id].querySelector(".sv-body");
    body.innerHTML = BUILDERS[id]();
    if (id === "diagrams" || id === "patterns") initDiagrams(panels[id]);
    if (id === "graph") initGraph(panels[id]);
  }

  // ---------- tab switching + deep links ----------
  function currentHashTab() {
    const m = location.hash.match(/(?:^|#|&)tab=([a-z]+)/);
    return m ? m[1] : null;
  }
  function activate(id, updateHash = true) {
    if (!panels[id]) id = TABS[0][0];
    for (const [tid] of TABS) {
      const on = tid === id;
      const tab = mountEl.querySelector(`[data-tab="${tid}"]`);
      tab.classList.toggle("sv-on", on);
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      panels[tid].classList.toggle("sv-hidden", !on);
    }
    renderTab(id);
    if (updateHash) {
      const url = new URL(location.href);
      url.hash = `tab=${id}`;
      history.pushState(null, "", url);
    }
  }
  mountEl.querySelector(".sv-tabbar").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (b) activate(b.dataset.tab);
  });
  // arrow-key navigation between tabs
  mountEl.querySelector(".sv-tabbar").addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const ids = TABS.map(([id]) => id);
    const cur = ids.indexOf(mountEl.querySelector(".sv-tab.sv-on").dataset.tab);
    const next = ids[(cur + (e.key === "ArrowRight" ? 1 : ids.length - 1)) % ids.length];
    activate(next);
    mountEl.querySelector(`[data-tab="${next}"]`).focus();
  });
  window.addEventListener("hashchange", () => {
    const t = currentHashTab();
    activate(t && panels[t] ? t : TABS[0][0], false);
  });
  activate(currentHashTab() || TABS[0][0], false);

  // ---------- per-tab filtering ----------
  for (const [id] of TABS) {
    if (!FILTERABLE.has(id)) continue;
    const q = panels[id].querySelector(".sv-q");
    q.addEventListener("input", () => {
      const needle = q.value.toLowerCase();
      const body = panels[id].querySelector(".sv-body");
      body.querySelectorAll(".sv-item").forEach((el) => {
        el.classList.toggle("sv-hidden", !!needle && !el.textContent.toLowerCase().includes(needle));
      });
      // hide group headers whose section has no visible items
      body.querySelectorAll(".sv-group").forEach((grp) => {
        if (!needle) { grp.classList.remove("sv-hidden"); return; }
        const any = [...grp.querySelectorAll(".sv-item")].some((el) => !el.classList.contains("sv-hidden"));
        grp.classList.toggle("sv-hidden", !any);
      });
    });
  }

  // ---------- modal ----------
  const modal = mountEl.querySelector(".sv-modal");
  let lastFocus = null;
  function openModal(id) {
    const e = idx[id];
    if (!e) return;
    lastFocus = document.activeElement;
    modal.querySelector(".sv-mt").textContent = e.title;
    modal.querySelector(".sv-mk").textContent = e.kind + (e.tab ? " · " + e.tab : "");
    modal.querySelector(".sv-mbody").innerHTML = e.html;
    const back = backlinks(id);
    modal.querySelector(".sv-mback").innerHTML = back.length
      ? '<span class="sv-dim">referenced by:</span> ' + back.map((x) => chip(x)).join(" ")
      : "";
    modal.classList.add("sv-open");
    modal.querySelector(".sv-mclose").focus();
  }
  function closeModal() {
    modal.classList.remove("sv-open");
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  modal.querySelector(".sv-mclose").addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modal.classList.contains("sv-open")) closeModal();
  });
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-ref]");
    if (a && mountEl.contains(a)) { e.preventDefault(); openModal(a.dataset.ref); }
  });

  // ---------- diagrams: render + pan/zoom ----------
  async function initDiagrams(panel) {
    for (const el of panel.querySelectorAll(".sv-mm")) {
      const i = +el.dataset.mm;
      const inner = el.querySelector(".sv-mmi");
      const pre = el.querySelector("pre");
      pre.textContent = mm[i];
      const label = el.querySelector(".sv-zl");

      if (mermaid) {
        try {
          const { svg } = await mermaid.render("svmm" + i + "-" + Math.random().toString(36).slice(2, 7), mm[i]);
          inner.innerHTML = svg;
        } catch {
          inner.innerHTML = "";
          pre.classList.remove("sv-hidden");
        }
      } else {
        pre.classList.remove("sv-hidden");
      }

      let s = 1, x = 0, y = 0;
      const stage = el.querySelector(".sv-stage");
      const apply = () => {
        inner.style.transform = `translate(${x}px,${y}px) scale(${s})`;
        label.textContent = Math.round(s * 100) + "%";
      };
      {
        const svg = inner.querySelector("svg");
        if (svg) {
          const vbw = svg.viewBox && svg.viewBox.baseVal && svg.viewBox.baseVal.width;
          const vbh = svg.viewBox && svg.viewBox.baseVal && svg.viewBox.baseVal.height;
          if (vbw) {
            svg.style.width = vbw + "px";
            svg.style.height = (vbh || vbw) + "px";
            svg.style.maxWidth = "none";
            if (vbw > stage.clientWidth) { s = Math.max(stage.clientWidth / vbw, 0.05); x = 0; y = 0; }
            apply();
          }
        }
      }
      const onIn = () => { s = Math.min(s * 1.25, 8); apply(); };
      const onOut = () => { s = Math.max(s / 1.25, 0.1); apply(); };
      const onReset = () => { s = 1; x = 0; y = 0; apply(); };
      stage.addEventListener("wheel", (e) => {
        e.preventDefault();
        s = Math.min(Math.max(s * (e.deltaY < 0 ? 1.12 : 0.9), 0.1), 8);
        apply();
      }, { passive: false });
      let drag = null;
      stage.addEventListener("pointerdown", (e) => {
        drag = [e.clientX - x, e.clientY - y];
        stage.classList.add("sv-dragging");
        stage.setPointerCapture(e.pointerId);
      });
      stage.addEventListener("pointermove", (e) => {
        if (drag) { x = e.clientX - drag[0]; y = e.clientY - drag[1]; apply(); }
      });
      stage.addEventListener("pointerup", () => { drag = null; stage.classList.remove("sv-dragging"); });

      el.querySelector(".sv-mmbar").addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        const z = b.dataset.z;
        if (z === "in") onIn();
        if (z === "out") onOut();
        if (z === "reset") onReset();
        if (z === "src") { pre.classList.toggle("sv-hidden"); return; }
        if (z === "fs") {
          const p = document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen();
          if (p && p.catch) p.catch(() => {});
        }
      });
    }
  }

  // ---------- spatial force graph ----------
  function initGraph(panel) {
    const cv = panel.querySelector(".sv-gcanvas");
    if (!cv) return;
    const ctx = cv.getContext("2d");
    const tip = panel.querySelector(".sv-gtip");
    const KCOLOR = { domain: "#58a6ff", entity: "#bc8cff", rule: "#3fb950", story: "#d29922",
      task: "#39c5cf", decision: "#f778ba", contract: "#8b949e", external: "#6e7681",
      nf: "#7ee787", assumption: "#6e7681" };
    const KRAD = { domain: 10, entity: 6.5, rule: 4, story: 5.5, task: 5.5, decision: 6,
      contract: 5, external: 5, nf: 5, assumption: 4 };
    const ECOLOR = { member: "#30363d", rel: "#8957e5", cites: "#484f58", flow: "#1f6feb", dep: "#39c5cf" };

    const N = new Map(), E = [], adj = new Map();
    const add = (id, kind) => {
      if (!N.has(id)) N.set(id, { id, kind, x: (Math.random() - 0.5) * 500, y: (Math.random() - 0.5) * 350, vx: 0, vy: 0 });
      return N.get(id);
    };
    const link = (a, b, kind) => {
      const A = N.get(a), B = N.get(b);
      if (!A || !B || A === B) return;
      E.push({ a: A, b: B, kind });
      if (!adj.has(A)) adj.set(A, new Set());
      adj.get(A).add(B);
      if (!adj.has(B)) adj.set(B, new Set());
      adj.get(B).add(A);
    };

    for (const d of S.domains || []) add(d, "domain");
    for (const e of S.entities || []) add(e.name, "entity");
    for (const id of Object.keys(S.rules || {})) add(id, "rule");
    for (const [id, v] of Object.entries(S.use_cases || {})) if (v && typeof v === "object") add(id, "story");
    for (const t of S.tasks || []) add(t.id, "task");
    for (const id of Object.keys(S.decisions || {})) add(id, "decision");
    if (S.non_functional && typeof S.non_functional === "object")
      for (const id of Object.keys(S.non_functional)) add(id, "nf");
    for (const c of S.contracts || []) if (c.producer || (c.consumers || []).length) add(c.name, "contract");
    const nodeOrExternal = (id) => N.get(id) || add(id, "external");

    for (const e of S.entities || []) {
      link(e.domain, e.name, "member");
      for (const r of e.relations || []) link(e.name, r.to, "rel");
    }
    for (const [id, t] of Object.entries(S.rules || {})) {
      link(domainOf(id), id, "member");
      for (const m of String(t).matchAll(IDRE)) link(id, m[0], "cites");
    }
    for (const [id, v] of Object.entries(S.use_cases || {})) {
      if (!v || typeof v !== "object") continue;
      link(domainOf(id), id, "member");
      for (const r of v.rules || []) link(id, r, "cites");
    }
    for (const t of S.tasks || []) {
      if (t.story) link(t.id, t.story, "cites");
      for (const r of t.rules || []) link(t.id, r, "cites");
      for (const d of t.depends_on || []) link(t.id, d, "dep");
    }
    for (const [id, v] of Object.entries(S.decisions || {})) {
      const t = typeof v === "object" && v ? Object.values(v).join(" ") : String(v);
      for (const m of t.matchAll(IDRE)) link(id, m[0], "cites");
    }
    for (const c of S.contracts || []) {
      if (c.producer) link(nodeOrExternal(c.producer).id, c.name, "flow");
      for (const k of c.consumers || []) link(c.name, nodeOrExternal(k).id, "flow");
    }

    const hidden = new Set();
    const vis = () => [...N.values()].filter((n) => !hidden.has(n.kind));

    // legend / tools
    const tools = panel.querySelector(".sv-gtools");
    const counts = {};
    for (const n of N.values()) counts[n.kind] = (counts[n.kind] || 0) + 1;
    for (const [k, c] of Object.entries(counts)) {
      tools.insertAdjacentHTML("beforeend",
        `<span class="sv-gchip" data-k="${k}" style="color:${KCOLOR[k]}">● ${k} <b>${c}</b></span>`);
    }
    tools.insertAdjacentHTML("beforeend",
      '<button type="button" class="sv-gbtn" data-g="reheat" title="re-layout">↻ layout</button>' +
      '<button type="button" class="sv-gbtn" data-g="fs" title="fullscreen">⛶</button>');
    tools.addEventListener("click", (e) => {
      const g = e.target.closest(".sv-gchip");
      if (g) {
        const k = g.dataset.k;
        hidden.has(k) ? hidden.delete(k) : hidden.add(k);
        g.classList.toggle("sv-off");
        reheat();
        return;
      }
      const b = e.target.closest(".sv-gbtn");
      if (!b) return;
      if (b.dataset.g === "reheat") {
        for (const n of N.values()) { n.x = (Math.random() - 0.5) * 500; n.y = (Math.random() - 0.5) * 350; }
        reheat(1);
      }
      if (b.dataset.g === "fs") {
        const p = document.fullscreenElement ? document.exitFullscreen() : cv.parentElement.requestFullscreen();
        if (p && p.catch) p.catch(() => {});
      }
    });

    let W = 0, H = 0;
    function resize() {
      const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
      W = r.width;
      H = r.height || 560;
      cv.width = W * dpr;
      cv.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    addEventListener("resize", resize);
    document.addEventListener("fullscreenchange", resize);

    let vs = 1, vx = 0, vy = 0;
    const toWorld = (px, py) => [(px - vx) / vs, (py - vy) / vs];
    function center() { vx = W / 2; vy = H / 2; }

    let alpha = 1, hover = null, running = true, dragN = null, panning = null, moved = 0;
    function reheat(a = 0.4) { alpha = Math.max(alpha, a); }
    function step() {
      const nodes = vis();
      for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        let dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy || 1;
        const f = Math.min(900 / d2, 4) * alpha;
        dx /= Math.sqrt(d2); dy /= Math.sqrt(d2);
        a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
      }
      for (const e of E) {
        if (hidden.has(e.a.kind) || hidden.has(e.b.kind)) continue;
        const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y, d = Math.hypot(dx, dy) || 1;
        const f = (d - 60) * 0.015 * alpha;
        e.a.vx += dx / d * f; e.a.vy += dy / d * f; e.b.vx -= dx / d * f; e.b.vy -= dy / d * f;
      }
      for (const n of nodes) {
        if (n !== dragN) { n.vx -= n.x * 0.004 * alpha; n.vy -= n.y * 0.004 * alpha; }
        n.vx *= 0.85; n.vy *= 0.85; n.x += n.vx; n.y += n.vy;
      }
      alpha *= 0.995;
    }

    function draw() {
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      ctx.translate(vx, vy);
      ctx.scale(vs, vs);
      const hovSet = hover ? new Set([hover, ...(adj.get(hover) || [])]) : null;
      for (const e of E) {
        if (hidden.has(e.a.kind) || hidden.has(e.b.kind)) continue;
        ctx.strokeStyle = ECOLOR[e.kind] || "#30363d";
        ctx.globalAlpha = hovSet ? (hovSet.has(e.a) && hovSet.has(e.b) ? 0.9 : 0.06) : 0.55;
        ctx.setLineDash(e.kind === "cites" ? [3, 3] : []);
        ctx.beginPath();
        ctx.moveTo(e.a.x, e.a.y);
        ctx.lineTo(e.b.x, e.b.y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.textAlign = "center";
      ctx.font = "10px ui-monospace,monospace";
      for (const n of N.values()) {
        if (hidden.has(n.kind)) continue;
        const r = KRAD[n.kind] || 5;
        ctx.globalAlpha = hovSet ? (hovSet.has(n) ? 1 : 0.15) : 1;
        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, 7);
        ctx.fillStyle = KCOLOR[n.kind];
        ctx.fill();
        if (n === hover || n.kind === "domain" || vs > 1.6) {
          ctx.fillStyle = isLight() ? "#1c2330" : "#e6edf3";
          ctx.fillText(n.id, n.x, n.y - r - 4);
        }
        if (n === hover) {
          ctx.beginPath();
          ctx.arc(n.x, n.y, r + 3, 0, 7);
          ctx.strokeStyle = isLight() ? "#1c2330" : "#fff";
          ctx.stroke();
        }
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    function nodeAt(wx, wy) {
      let best = null, bd = 1e9;
      for (const n of N.values()) {
        if (hidden.has(n.kind)) continue;
        const d = Math.hypot(n.x - wx, n.y - wy);
        if (d < Math.max((KRAD[n.kind] || 5) + 4, 10 / vs) && d < bd) { bd = d; best = n; }
      }
      return best;
    }

    cv.addEventListener("pointerdown", (e) => {
      const [wx, wy] = toWorld(e.offsetX, e.offsetY);
      dragN = nodeAt(wx, wy);
      moved = 0;
      if (!dragN) panning = [e.offsetX - vx, e.offsetY - vy];
      cv.classList.add("sv-dragging");
      cv.setPointerCapture(e.pointerId);
      if (dragN) reheat(0.1);
    });
    cv.addEventListener("pointermove", (e) => {
      const [wx, wy] = toWorld(e.offsetX, e.offsetY);
      if (dragN) { dragN.x = wx; dragN.y = wy; dragN.vx = dragN.vy = 0; moved++; }
      else if (panning) { vx = e.offsetX - panning[0]; vy = e.offsetY - panning[1]; moved++; }
      else {
        const n = nodeAt(wx, wy);
        if (n !== hover) hover = n;
        if (n) {
          tip.style.display = "block";
          tip.style.left = (e.offsetX + 12) + "px";
          tip.style.top = (e.offsetY + 10) + "px";
          tip.textContent = n.id + " · " + n.kind;
          cv.style.cursor = "pointer";
        } else {
          tip.style.display = "none";
          cv.style.cursor = "grab";
        }
      }
    });
    cv.addEventListener("pointerup", () => {
      cv.classList.remove("sv-dragging");
      if (dragN && moved < 3) openModal(dragN.id);
      dragN = null;
      panning = null;
    });
    cv.addEventListener("wheel", (e) => {
      e.preventDefault();
      const [wx, wy] = toWorld(e.offsetX, e.offsetY);
      vs = Math.min(Math.max(vs * (e.deltaY < 0 ? 1.12 : 0.9), 0.2), 6);
      vx = e.offsetX - wx * vs;
      vy = e.offsetY - wy * vs;
    }, { passive: false });
    cv.addEventListener("pointerleave", () => { hover = null; tip.style.display = "none"; });

    // settle fast, but cap iterations on very large graphs (O(n²) per step)
    const settleIters = N.size > 700 ? 40 : N.size > 400 ? 100 : 260;
    for (let i = 0; i < settleIters; i++) step();
    center();
    function frame() {
      if (running && !panel.classList.contains("sv-hidden")) { step(); draw(); }
      requestAnimationFrame(frame);
    }
    new IntersectionObserver((es) => { running = es[0].isIntersecting; }).observe(cv);
    frame();
  }
})();
