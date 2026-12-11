# Spec (generated; do not edit)

**Fast static analysis tool that matches user-written YAML/JSON rules against source code in many languages and reports security and bug findings.**  (size L)

**Users:** developer: Engineer writing or running Semgrep rules against local code; security_engineer: AppSec user curating rule packs, scanning CI pipelines and triaging findings; ci_pipeline: Automation running semgrep scan or semgrep ci and gating on exit codes or uploaded results; platform_user: User authenticating to the Semgrep AppSec Platform for hosted scanning and findings management

**Scope:** rule schema: languages, paths, pattern constructs, metavariables, modes (search, taint, join, extract) and options; target discovery: scanning roots, .semgrepignore, gitignore, language detection, size and binary limits; config resolution: registry IDs, URLs, local files, auto config, validation and secrets-origin checks; findings pipeline: matching, nosemgrep suppression, severity filter, autofix, baseline and test annotations; output formats, exit codes, metrics and the semgrep ci platform flow

**Out of scope:** proprietary Pro engine features and Semgrep AppSec Platform internals; rule pack authoring guides and registry curation workflows; supply-chain (SCA) dependency resolution internals beyond rule binding; editor extensions and IDE integrations; performance benchmarks and engine implementation details

## rules (RUL) - Semgrep rule schema covering languages, paths, pattern constructs, metavariables, matching modes (search, taint, join, extract) and per-rule options.
- **Rule**: id, message, severity, languages, paths, mode, pattern, metavariables, options, fix
- **RuleFile**: rules, source
- States Rule: parsed -> validated -> scheduled | rejected
- `RUL-R01` A rule file is YAML or JSON with a top-level rules list where each rule declares id, message, severity, languages and at least one pattern construct.
- `RUL-R02` Rule severity is INFO, WARNING or ERROR and defaults to INFO when omitted.
- `RUL-R03` The languages field selects which parsers apply, and the generic language resolves to the engine named in options.generic_engine.
- `RUL-R04` A rule written for javascript implicitly also applies to typescript targets.
- `RUL-R05` paths.include and paths.exclude scope which target files a rule may match inside.
- `RUL-R06` Rules run in search mode by default, with taint, join and extract modes selected through the mode field and their dedicated keys.
- `RUL-R07` pattern-either is a disjunction of patterns while patterns is a conjunction supporting pattern-not, pattern-not-regex, pattern-inside and pattern-not-inside.
- `RUL-R08` Metavariables such as $X bind matched code fragments that metavariable-regex, metavariable-pattern, metavariable-comparison and focus-metavariable can further constrain or extract.
- `RUL-R09` The ellipsis operator matches any sequence of code and the deep expression form matches nested occurrences.
- `RUL-R10` Taint rules report sinks reachable from declared sources through dataflow, with taint options controlling propagation assumptions.
- `RUL-R11` Join rules correlate findings produced by other rules through shared metavariable bindings.
- `RUL-R12` Extract rules parse the content bound to a metavariable in another language and run destination rules on the extracted result.
- `RUL-R13` The options block tunes per-rule behavior including generic engine choice and taint propagation flags.
- `RUL-R14` Supply-chain rules bind lockfile ecosystems through depends-on declarations evaluated per dependency.
- `RUL-R15` Secrets-product rules loaded from non-registry sources are marked with local origin so their postprocessors do not execute.

**Stories:**
- `RUL-UC01` [P1] Developer writes a search-mode rule and runs it against code (RUL-R01, RUL-R06, RUL-R07, RUL-R08)
  - Given a YAML rule with pattern and languages, when a scan runs, then matching code produces findings with metavariable bindings
  - Given pattern-either with two patterns, when code matches either branch, then a finding is reported
- `RUL-UC02` [P1] Security engineer uses taint rules for injection-style bugs (RUL-R06, RUL-R10, RUL-R13)
  - Given pattern-sources and pattern-sinks, when tainted data flows to a sink, then the sink location is reported
  - Given taint options disabling safe-function assumptions, when propagation runs, then assumptions follow the configured flags
- `RUL-UC03` [P2] Rule author scopes rules to paths and languages (RUL-R03, RUL-R04, RUL-R05)
  - Given paths.exclude matching test files, when scanning runs, then the rule never evaluates them
  - Given a javascript rule, when typescript files are scanned, then the rule applies to them too
- `RUL-UC04` [P3] Advanced rules chain through join and extract modes (RUL-R11, RUL-R12)
  - Given a join rule over two base rules, when both produce correlated findings, then the join emits a combined finding
  - Given an extract rule, when the metavariable content parses in the destination language, then dependent rules run on it

## targets (TGT) - Scanning root resolution, target discovery honoring ignore files and VCS state, language detection by extension and shebang, and target filtering limits.
- **ScanningRoot**: path, kind
- **Target**: path, language, size, skipped_reason
- **TargetingLog**: scanned, skipped
- States Target: discovered -> language_filtered -> included | skipped
- `TGT-R01` Scanning roots are files or directories, and a dash argument reads targets from standard input.
- `TGT-R02` Target discovery walks each root while honoring .semgrepignore patterns and, unless disabled, .gitignore rules.
- `TGT-R03` Files are assigned to languages by extension and, for extensionless executables, by shebang line.
- `TGT-R04` Files with unknown extensions are skipped unless scan-unknown-extensions is enabled.
- `TGT-R05` Binary files are excluded by default and can be re-included or force-excluded via exclude-binary-files.
- `TGT-R06` Files larger than max-target-bytes are skipped before parsing.
- `TGT-R07` CLI include and exclude globs filter candidate targets before language filtering.
- `TGT-R08` In a git working tree, target selection can be limited to files tracked or changed according to git.
- `TGT-R09` Every skipped target is recorded with a reason such as semgrepignore match, gitignore match, unsupported language or size limit.
- `TGT-R10` The x-ls option lists resolved targets with their language without running the scan.
- `TGT-R11` Rule-level paths.include and paths.exclude further restrict which targets each rule evaluates.

**Stories:**
- `TGT-UC01` [P1] Developer scans a project directory (TGT-R01, TGT-R02, TGT-R03)
  - Given a project root, when scanning runs, then supported files are discovered and assigned languages
  - Given a .semgrepignore entry, when discovery walks the tree, then matching files are skipped with a recorded reason
- `TGT-UC02` [P1] CI limits scan scope with globs and size caps (TGT-R06, TGT-R07, TGT-R09)
  - Given --include limited to src, when targets resolve, then only matching paths are scanned
  - Given a file over max-target-bytes, when discovery reaches it, then it is skipped and logged
- `TGT-UC03` [P2] Operator inspects what would be scanned (TGT-R10, TGT-R04, TGT-R05)
  - Given x-ls enabled, when the command runs, then targets print with languages and no findings are produced
  - Given unknown extensions, when scan-unknown-extensions is off, then those files are skipped
- `TGT-UC04` [P3] Scan respects version control state (TGT-R02, TGT-R08)
  - Given a git repository, when discovery runs, then gitignored files are excluded unless novcs disables git awareness
  - Given a diff-limited scan, when git reports changed files, then only those become targets

## findings (FND) - Match results and post-processing covering metavariable bindings, nosemgrep suppression, severity filtering, autofix, baseline diffs and rule test annotations.
- **Finding**: rule_id, path, start, end, metavars, severity, is_ignored, fingerprint
- **Autofix**: fix_pattern, replacement
- States Finding: matched -> ignored | filtered | reported
- `FND-R01` Each finding records rule ID, file path, start and end positions, metavariable bindings, severity and a fingerprint.
- `FND-R02` A nosemgrep comment on the finding line marks it ignored, can be scoped to specific rule IDs, and is honored unless nosemgrep handling is disabled.
- `FND-R03` The severity option filters reported findings to the chosen levels of INFO, WARNING and ERROR.
- `FND-R04` Autofix rewrites matched code using the rule fix pattern or a CLI-provided replacement.
- `FND-R05` baseline-commit restricts reported findings to those introduced since the given commit by diffing against it.
- `FND-R06` Taint findings can carry dataflow traces explaining how a value reached the sink.
- `FND-R07` Rules loaded from different config sources get rewritten unique IDs so findings remain attributable.
- `FND-R08` --error makes the scan exit with code 1 when non-ignored findings exist; without it findings alone do not fail the command.
- `FND-R09` Test mode checks findings against ruleid, todoruleid, ok and todook annotations in annotated test files.
- `FND-R10` Findings expose enough metadata for SARIF, GitLab SAST and other formatters to reconstruct locations and rule references.

**Stories:**
- `FND-UC01` [P1] Developer triages findings with inline suppression (FND-R01, FND-R02, FND-R03)
  - Given a finding on a line with a nosemgrep comment, when results are filtered, then it is marked ignored and hidden by default
  - Given --severity ERROR, when findings include INFO matches, then only ERROR findings are reported
- `FND-UC02` [P1] CI gates on new findings only (FND-R05, FND-R08)
  - Given a baseline commit, when the scan runs, then pre-existing findings are excluded and only new ones reported
  - Given findings and --error, when the scan finishes, then the process exits with code 1
- `FND-UC03` [P2] Developer applies automatic fixes (FND-R04, FND-R01)
  - Given a rule with a fix pattern, when autofix runs, then matched code is rewritten in place
  - Given --replacement, when autofix runs, then matches are replaced with the given text
- `FND-UC04` [P2] Rule author validates rules with annotated tests (FND-R09, FND-R06)
  - Given test files with ruleid annotations, when --test runs, then missing expected findings and unexpected findings are reported
  - Given a taint finding with traces enabled, when output is produced, then the dataflow path is attached

## configuration (CFG) - Rule config resolution from registry IDs, URLs, local paths and auto, schema validation, rule merging and secrets-origin security checks.
- **ConfigSource**: kind, location, rules
- **ResolvedConfig**: config_id, rules, errors
- States ConfigSource: requested -> resolved -> validated | failed
- `CFG-R01` The --config option accepts registry IDs with r/, p/ or s/ prefixes, URLs, local files and directories, and may be repeated to merge sources.
- `CFG-R02` The special auto config resolves rules recommended for the project and requires metrics collection to be enabled.
- `CFG-R03` Each config string resolves as registry ID, then URL, then local path; unresolvable configs are skipped while their errors are collected.
- `CFG-R04` Rule files are schema-validated and rules whose declared version range excludes the current semgrep are filtered out with errors.
- `CFG-R05` Rules from different config sources are de-duplicated and assigned rewritten unique IDs for output attribution.
- `CFG-R06` --pattern with --lang builds a synthetic single-rule config without any config file.
- `CFG-R07` The SEMGREP_RULES environment variable supplies default config strings when --config is absent.
- `CFG-R08` Secrets rules loaded from non-registry sources are marked with local origin so their postprocessors do not execute.
- `CFG-R09` --validate runs rule validation over resolved configs and reports the count of valid rules and configuration errors.
- `CFG-R10` Rules whose language is unsupported by the installed engine produce per-rule errors instead of aborting the whole scan.
- `CFG-R11` Config strings starting with p/ identify supply-chain packs and s/ snippet sources in the registry scheme.
- `CFG-R12` A missing or empty rules document yields a configuration error rather than a silent empty scan.

**Stories:**
- `CFG-UC01` [P1] Developer runs a curated registry pack (CFG-R01, CFG-R03, CFG-R05)
  - Given --config p/security-audit, when configs resolve, then registry rules download and merge into the run
  - Given two config sources defining the same rule, when rules are collected, then each gets a unique rewritten ID
- `CFG-UC02` [P1] Developer scans with auto-recommended rules (CFG-R02, CFG-R07)
  - Given --config auto with metrics enabled, when the scan runs, then project-appropriate rules are resolved automatically
  - Given SEMGREP_RULES set, when no --config is passed, then those configs are used
- `CFG-UC03` [P2] Operator validates rules before scanning (CFG-R04, CFG-R09, CFG-R10)
  - Given an invalid rule file, when --validate runs, then schema errors are reported with the rule count
  - Given a rule for an unsupported language, when scanning runs, then an error is recorded for that rule only
- `CFG-UC04` [P2] Local secrets rules are safely restricted (CFG-R08, CFG-R11)
  - Given a local secrets rule with a postprocessor, when it loads, then origin is marked local and the postprocessor is disabled
  - Given a p/ prefixed config, when it resolves, then it is treated as a supply-chain pack source

## output (OUT) - Report formats and destinations, exit code taxonomy, metrics telemetry, the semgrep ci platform flow and diagnostic logging.
- **ScanReport**: results, errors, paths, time
- **OutputSettings**: format, output_path, error_on_findings, strict
- States ScanReport: produced -> formatted -> written | failed
- `OUT-R01` Output formats include text, JSON, SARIF, JUnit XML, Vim, Emacs, GitLab SAST and GitLab Secrets, each selectable with dedicated flags.
- `OUT-R02` JSON output follows the semgrep output schema carrying results, errors, scanned paths and timing.
- `OUT-R03` SARIF output maps findings into code-scanning results with rule metadata.
- `OUT-R04` Metrics telemetry is collected by default and can be disabled via the metrics option or SEMGREP_SEND_METRICS.
- `OUT-R05` semgrep ci runs the scan and uploads results to the Semgrep AppSec Platform, exiting based on blocking findings.
- `OUT-R06` Exit codes distinguish findings (1), fatal (2), target parse failure (3), rule parse failure (4), unparseable YAML (5), missing config (7), invalid language (8) and invalid API key (13).
- `OUT-R07` --strict escalates warnings into errors for the run.
- `OUT-R08` Verbosity flags control debug, trace and structured logging detail.
- `OUT-R09` Timeout options bound matching work per target so pathological rules cannot hang a scan.
- `OUT-R10` Scans execute rules across multiple jobs by default with a configurable parallelism level.
- `OUT-R11` semgrep login and token configuration authenticate the optional platform upload flow.

**Stories:**
- `OUT-UC01` [P1] CI consumes JSON or SARIF output (OUT-R01, OUT-R02, OUT-R03)
  - Given --json, when the scan completes, then a schema-conformant document is written to the output path
  - Given --sarif, when findings exist, then results map to SARIF code-scanning entries
- `OUT-UC02` [P1] Pipeline gates on findings and metrics policy (OUT-R04, OUT-R06, OUT-R07)
  - Given --error and findings, when the scan ends, then the process exits with code 1
  - Given metrics disabled, when the scan runs, then no telemetry is sent
- `OUT-UC03` [P2] Team uses semgrep ci with the platform (OUT-R05, OUT-R11)
  - Given a valid token, when semgrep ci runs, then results upload and the exit reflects blocking findings
  - Given no token, when ci runs with explicit configs, then results print locally without upload
- `OUT-UC04` [P3] Operator debugs a slow or failing scan (OUT-R08, OUT-R09, OUT-R10)
  - Given --verbose or debug flags, when the scan runs, then detailed diagnostics are emitted
  - Given a timeout threshold, when a rule exceeds it, then the affected targets are reported as timed out

## Non-functional
- `NF01` Keyword prefiltering and target indexing keep scans fast enough for CI use on large repositories.
- `NF02` Metrics telemetry is sent by default and can be disabled via flag or environment variable.
- `NF03` Scans run multi-process by default with a configurable job count.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream semgrep/semgrep at commit f769b01a94fbe8cb4f71bc71a6590f37c0596b0a on branch develop.
- `A02` Coverage is partial and focuses on the OSS CLI contract; Pro-only engine capabilities are excluded.
- `A03` The registry and Semgrep AppSec Platform are treated as external services whose internals are out of scope.

## Constraints
- **team**: semgrep/semgrep open-source community (Semgrep Inc.); hosted AppSec Platform is a separate offering
- **deadline**: na: catalog extraction of an existing open-source project, no delivery deadline
- **budget_monthly**: na: self-hosted open-source product, no subscription budget for core scanning
- **infra_allowed**: ['Python 3 runtime for the CLI', 'OCaml toolchain (opam, dune) for building semgrep-core', 'local filesystem for scan targets and rule files', 'HTTPS access to the rule registry and optional AppSec Platform']
- **infra_forbidden**: ['server or database required for local scans', 'mandatory cloud account for core scanning']

## Technical plan
- **cli**: Python CLI (cli/, uv-managed) orchestrating scans, config resolution and platform upload
- **engine**: OCaml semgrep-core invoked over RPC: tree-sitter parsing to Generic AST, then pattern/taint matching
- **rules**: YAML/JSON rule files resolved from registry IDs, URLs or local paths
- **targets**: filesystem/git target discovery honoring .semgrepignore and .gitignore
- **output**: terminal text plus JSON, SARIF, JUnit XML, Vim, Emacs and GitLab formatter backends
- `D01` Split the product into a Python CLI orchestrator and an OCaml semgrep-core engine communicating over RPC
  - because: Upstream architecture: the Python CLI handles orchestration and platform communication while OCaml owns parsing and matching performance (NF01)
  - rejected: A single-language implementation in Python or OCaml only
  - accepted_loss: Two language toolchains must be built and versioned together
  - revisit_when: Upstream completes the Python-to-OCaml migration and drops the RPC boundary
- `D02` Run rules across multiple worker jobs by default with configurable parallelism
  - because: NF03 and OUT-R10: scans execute rules across multiple jobs by default; OUT-R09 bounds per-target matching time
  - rejected: Single-process sequential rule evaluation
  - accepted_loss: Job scheduling overhead and memory footprint grow with job count
  - revisit_when: Upstream makes single-process the default or changes the job model
- `D03` Send metrics telemetry by default with an opt-out flag and environment variable
  - because: NF02 and OUT-R04: metrics are collected by default and can be disabled via the metrics option or SEMGREP_SEND_METRICS
  - rejected: Opt-in telemetry only
  - accepted_loss: Users who do not opt out share usage metrics
  - revisit_when: Upstream changes the telemetry default or removes metrics
- `D04` Resolve configs from registry, URL and local sources, then de-duplicate rules with rewritten unique IDs
  - because: CFG-R01 defines the source precedence and CFG-R05/FND-R07 keep findings attributable after ID rewriting
  - rejected: Requiring a single config source per scan
  - accepted_loss: Rule ID rewriting means reported IDs differ from source files
  - revisit_when: Upstream changes config merging or ID attribution

## Data model
- **ConfigSource**: kind, location, rules
  - config_id -> ResolvedConfig (one-to-many)
- **ResolvedConfig**: config_id, rules, errors
  - config_id -> ConfigSource (many-to-one)
  - rules -> Rule (one-to-many)
- **Rule**: id, message, severity, languages, paths, mode, pattern, metavariables, options, fix
  - source -> RuleFile (many-to-one)
  - rule_id -> Finding (one-to-many)
- **RuleFile**: rules, source
  - rules -> Rule (one-to-many)
- **ScanningRoot**: path, kind
  - path -> Target (one-to-many)
- **Target**: path, language, size, skipped_reason
  - path -> ScanningRoot (many-to-one)
- **TargetingLog**: scanned, skipped
- **Finding**: rule_id, path, start, end, metavars, severity, is_ignored, fingerprint
  - rule_id -> Rule (many-to-one)
  - fix -> Autofix (one-to-one)
- **Autofix**: fix_pattern, replacement
- **ScanReport**: results, errors, paths, time
  - results -> Finding (one-to-many)
- **OutputSettings**: format, output_path, error_on_findings, strict

## Contracts
- Contract `config_resolution` [http] configuration -> semgrep_registry -> local_filesystem (CFG-R01, CFG-R03, CFG-R04, CFG-R05, CFG-R09, CFG-R12, RUL-R01, RUL-R04)
  - idempotency: Config resolution is deterministic per source set; duplicate rules are de-duplicated with rewritten unique IDs (CFG-R03, CFG-R05)
- Contract `scan_execution` [job] targets -> rules -> findings (TGT-R01, TGT-R02, TGT-R03, TGT-R06, TGT-R09, RUL-R06, RUL-R10, FND-R01, FND-R06, OUT-R06, OUT-R09, OUT-R10)
  - idempotency: Each target is scanned once per resolved rule set; nosemgrep suppression and severity filters make reporting deterministic (FND-R02, FND-R03)
  - on_failure: Per-target timeouts bound pathological rules (OUT-R09); config and rule errors are collected while unsupported-language rules degrade per rule (CFG-R10); exit codes classify failures (OUT-R06)
- Contract `findings_report` [screen] findings -> output (FND-R01, FND-R02, FND-R03, FND-R04, FND-R05, FND-R07, FND-R08, FND-R09, FND-R10, OUT-R01, OUT-R02, OUT-R03)
  - idempotency: Findings carry rule ID, path, positions, metavars, severity and fingerprint so every formatter reconstructs the same locations (FND-R01, FND-R10)
- Contract `platform_upload` [http] output -> semgrep_platform (OUT-R04, OUT-R05, OUT-R06, OUT-R11, FND-R08, FND-R10)
  - idempotency: semgrep ci exits based on blocking findings; login/token auth gates the upload (OUT-R05, OUT-R11)
- Contract `metrics_telemetry` [http] output -> metrics_endpoint (OUT-R04, OUT-R08)
  - idempotency: Metrics are opt-out via flag or SEMGREP_SEND_METRICS; disabling does not change scan behavior (OUT-R04)

---
Gate status: OK
