# Spec (generated; do not edit)

**Secrets scanner that walks git history, staged diffs, directories, stdin or reader streams and reports credentials matched by configurable rules.**  (size M)

**Users:** operator: Developer or CI job running gitleaks scans against repos, directories or piped content; ci_pipeline: Automation that consumes exit codes and report files (JSON, SARIF, JUnit) to gate builds; library_consumer: Go developer embedding the Detector API inside another tool

**Scope:** git history, staged diff, directory, single file, stdin and protect scan modes; fragment production, archive traversal, binary detection and size limits; rule-based detection with keywords, entropy, secret groups, required rules and decoding passes; allowlists, gitleaks:allow comments, baseline files and .gitleaksignore fingerprints; TOML configuration resolution and extension with disabled rules; report formats, redaction, exit codes and SCM links

**Out of scope:** pre-commit hook installation scripts and editor integrations; hosted platforms or APIs that consume gitleaks reports; machine-learning or CEL-based finding validation experiments; performance tuning internals of the regex engine; translation of findings into remediation workflows

## sources (SRC) - Scan entry points (git history, staged diff, directory, file, stdin, protect) and fragment production including archive traversal, binary skipping and metadata enrichment.
- **Source**: kind, path, reader
- **Fragment**: raw, file_path, commit_sha, start_line, commit_info, symlink_file
- States Fragment: discovered -> read -> yielded | skipped
- `SRC-R01` The git command scans repository history through git log patches by default, while --staged or --pre-commit switch to a git diff of staged or unstaged changes.
- `SRC-R02` The dir command walks a filesystem path yielding one fragment per file, file scans a single file, stdin reads piped content and protect scans the current diff for pre-commit use.
- `SRC-R03` Fragment file paths are normalized to forward slashes while the original Windows path is kept for matching.
- `SRC-R04` Binary files are detected by content sniffing on the first chunk and skipped.
- `SRC-R05` Empty files and files larger than max-target-megabytes are skipped before reading.
- `SRC-R06` Permission-denied directories are skipped with a warning and do not abort the scan.
- `SRC-R07` Archives and compressed files are identified by content and scanned recursively only up to max-archive-depth, which defaults to zero meaning no archive traversal.
- `SRC-R08` Symlinks are skipped unless follow-symlinks is set, and followed symlinks report both the real path and the symlink path.
- `SRC-R09` Git fragments carry commit SHA, author, email, date, message and a generated SCM link when the remote platform is recognized.
- `SRC-R10` The config file and the baseline file are never scanned as targets.
- `SRC-R11` Fragment processing runs concurrently under a bounded semaphore shared across the scan.
- `SRC-R12` Each fragment records its starting line so findings map back to absolute file positions.

**Stories:**
- `SRC-UC01` [P1] Operator scans full git history of a repository (SRC-R01, SRC-R09, SRC-R12)
  - Given a git repository, when gitleaks git runs, then every commit patch is scanned and findings carry commit metadata
  - Given a recognized GitHub remote, when a finding is produced, then it includes a link to the commit file view
- `SRC-UC02` [P1] Operator scans a directory tree for committed secrets (SRC-R02, SRC-R04, SRC-R05, SRC-R06)
  - Given a project directory, when dir scanning runs, then each readable file yields a fragment and binaries are skipped
  - Given an unreadable subdirectory, when the walk reaches it, then it is skipped with a warning and scanning continues
- `SRC-UC03` [P2] CI scans staged changes before commit (SRC-R01, SRC-R02)
  - Given staged changes, when git --staged runs, then only the staged diff is scanned
  - Given piped content, when stdin runs, then the stream is scanned as a single source
- `SRC-UC04` [P3] Operator scans inside archives and follows symlinks (SRC-R07, SRC-R08)
  - Given max-archive-depth set, when an archive is encountered, then nested entries are scanned up to that depth
  - Given follow-symlinks enabled, when a symlinked file is found, then both its real and link paths are reported

## detection (DET) - Rule evaluation pipeline covering keyword prefiltering, regex matching, entropy thresholds, secret groups, required rules, decoding passes, inline and configured suppression.
- **Rule**: rule_id, description, regex, path, keywords, entropy, secret_group, required_rules, allowlists, skip_report
- **Finding**: rule_id, file, commit, start_line, end_line, match, secret, entropy, fingerprint, tags
- States Finding: candidate -> suppressed | reported
- `DET-R01` Each rule pairs an optional path regex with a content regex, and keywords act as a prefilter so regexes only evaluate candidate fragments.
- `DET-R02` A rule with no keywords always runs on every fragment, while a rule with keywords runs only when at least one keyword appears in the content.
- `DET-R03` Content goes through repeated decoding passes up to max-decode-depth, defaulting to 5, so encoded secrets are unwrapped before matching.
- `DET-R04` Findings record rule ID, description, file, line and column range, match, secret, tags, commit metadata and Shannon entropy.
- `DET-R05` When the regex has capture groups, the reported secret comes from secretGroup or the first non-empty capture group.
- `DET-R06` A rule-level entropy threshold skips findings whose secret entropy is at or below the configured value.
- `DET-R07` The gitleaks:allow signature on the finding's line suppresses it unless ignore-gitleaks-allow is set.
- `DET-R08` Findings are checked against global and per-rule allowlists covering commits, paths, regexes and stopwords, with OR or AND match conditions.
- `DET-R09` Required rules turn a rule into a composite that depends on auxiliary matches within configurable line or column distance.
- `DET-R10` Every finding gets a fingerprint built from commit, file, rule ID and start line, or file, rule ID and start line without a commit.
- `DET-R11` A baseline suppresses findings identical on all compared fields, and enabling redact relaxes the match and secret comparison.
- `DET-R12` Generic rules are deduplicated in favor of more specific rules matching the same secret at the same location.
- `DET-R13` Fragment-level errors are logged and skipped so one bad fragment does not abort the source scan.
- `DET-R14` enable-rule restricts scanning to the listed rule IDs only.
- `DET-R15` A path-only rule with no content regex emits a finding when the file path itself matches.

**Stories:**
- `DET-UC01` [P1] Operator detects secrets with the default rule set (DET-R01, DET-R02, DET-R04, DET-R14)
  - Given a fragment containing an API key pattern, when scanning runs, then a finding with location, match and entropy is produced
  - Given enable-rule set to one ID, when scanning runs, then only that rule evaluates fragments
- `DET-UC02` [P1] Encoded and high-entropy secrets are still caught (DET-R03, DET-R05, DET-R06)
  - Given a base64-encoded secret, when decoding passes run, then the decoded content is matched and decoding metadata is attached to the finding
  - Given a low-entropy match under an entropy threshold, when the rule evaluates, then the finding is skipped
- `DET-UC03` [P1] Known false positives are suppressed inline and via allowlists (DET-R07, DET-R08, DET-R12)
  - Given a line containing gitleaks:allow, when the finding is produced, then it is skipped unless the flag disables the signature
  - Given a generic and a specific rule hitting the same secret, when results finalize, then only the specific finding remains
- `DET-UC04` [P2] Baseline and multi-part rules manage recurring and composite findings (DET-R09, DET-R10, DET-R11, DET-R15)
  - Given a baseline file, when an identical finding appears, then it is suppressed while new findings are reported
  - Given a composite rule, when the primary match lacks its required companion nearby, then no finding is emitted

## configuration (CFG) - TOML configuration resolution order, rule schema, allowlist semantics, config extension via useDefault or path, disabled rules and .gitleaksignore fingerprints.
- **GitleaksConfig**: title, path, rules, keywords, allowlists, extend, min_version
- **RuleConfig**: id, regex, path, keywords, entropy, secret_group, required, allowlists, skip_report
- **AllowlistConfig**: description, condition, commits, paths, regex_target, regexes, stop_words, target_rules
- States GitleaksConfig: discovered -> loaded -> extended -> validated
- `CFG-R01` Config resolution order is the --config flag, the GITLEAKS_CONFIG env var, inline GITLEAKS_CONFIG_TOML content, a .gitleaks.toml next to the target, then the embedded default config.
- `CFG-R02` A config declares rules with id, description, optional regex and path matchers, keywords, entropy, secretGroup, tags, allowlists, required rules and skipReport.
- `CFG-R03` An allowlist must contain at least one of commits, paths, regexes or stopwords to be valid.
- `CFG-R04` Allowlist regexes test against the secret, the regex match or the whole line depending on regexTarget, which defaults to the secret.
- `CFG-R05` All rule keywords are collected into a single prefilter structure shared by the detector.
- `CFG-R06` Configs can extend another config file or the default rule set through extend.path or extend.useDefault, up to a maximum extension depth.
- `CFG-R07` extend.disabledRules removes rules inherited from an extended config, warning when a disabled ID does not exist there.
- `CFG-R08` Global allowlists may declare targetRules to apply only to specific rules instead of every rule.
- `CFG-R09` .gitleaksignore accepts fingerprints of the form file:rule-id:start-line and commit:file:rule-id:start-line, skipping blank lines and comments.
- `CFG-R10` extend.path and extend.useDefault cannot both be set in the same config.
- `CFG-R11` Required rule references are validated at load time and must point to existing rule IDs.
- `CFG-R12` minVersion in a config is validated so outdated gitleaks binaries refuse incompatible configs.

**Stories:**
- `CFG-UC01` [P1] Operator relies on the embedded default rules (CFG-R01, CFG-R05)
  - Given no config flag or file, when a scan starts, then the embedded default rule set is used
  - Given a target directory containing .gitleaks.toml, when scanning runs, then that file becomes the config
- `CFG-UC02` [P1] Organization extends defaults with custom rules and disables noisy ones (CFG-R06, CFG-R07, CFG-R02)
  - Given a config with extend.useDefault, when it loads, then default rules merge with custom ones
  - Given disabledRules listing a default rule, when the config loads, then that rule no longer runs
- `CFG-UC03` [P2] Operator writes precise allowlists (CFG-R03, CFG-R04, CFG-R08)
  - Given an allowlist with paths and stopwords, when a matching finding appears, then it is suppressed per the match condition
  - Given targetRules on a global allowlist, when other rules match, then the allowlist does not apply to them
- `CFG-UC04` [P2] Team maintains .gitleaksignore for known findings (CFG-R09, DET-R10)
  - Given a fingerprint line in .gitleaksignore, when the same finding recurs, then it is skipped
  - Given an invalid fingerprint format, when the file loads, then a warning is logged and the line ignored

## reporting (RPT) - Findings lifecycle into reports across JSON, CSV, JUnit, SARIF and template formats, redaction, exit codes, verbose output and diagnostics.
- **FindingReport**: findings, report_path, report_format
- **ReportWriter**: format, output
- States FindingReport: collected -> filtered -> written
- `RPT-R01` Reports are emitted in JSON, CSV, JUnit, SARIF and template formats selected by report-format or report-template.
- `RPT-R02` JSON reports serialize the full finding list with indentation; report-path accepts a file path or dash for stdout.
- `RPT-R03` SARIF output embeds the ordered rule set so results map back to rule metadata for code scanning integration.
- `RPT-R04` The redact flag masks secrets in logs and reports, accepting a percentage from 0 to 100 where 100 fully replaces the secret.
- `RPT-R05` exit-code controls the process exit status when leaks are found, defaulting to 1.
- `RPT-R06` Verbose mode prints each finding as it is detected while normal mode prints a summary at the end.
- `RPT-R07` timeout bounds the whole command in seconds, and zero disables the limit.
- `RPT-R08` Log levels range from trace to fatal and control detector diagnostics verbosity.
- `RPT-R09` Diagnostics flags enable pprof CPU and memory profiling, execution tracing or an HTTP debug endpoint.
- `RPT-R10` Findings count toward the exit decision only after baseline, ignore and allowlist suppression has run.
- `RPT-R11` Scan duration and totals are reported in the summary line at command end.

**Stories:**
- `RPT-UC01` [P1] CI produces a SARIF report and fails on leaks (RPT-R01, RPT-R03, RPT-R05)
  - Given findings exist, when report-format sarif is set, then a SARIF 2.1.0 document with rule metadata is written
  - Given findings and exit-code 42, when the command ends, then the process exits with code 42
- `RPT-UC02` [P1] Operator inspects secrets safely with redaction (RPT-R04, RPT-R06)
  - Given redact enabled, when findings print, then the secret field shows REDACTED or a partial mask
  - Given verbose mode, when a finding is detected, then it is printed immediately with location details
- `RPT-UC03` [P2] Operator generates machine-readable JSON for downstream tooling (RPT-R02, RPT-R10)
  - Given report-path pointing to a file, when scanning completes, then findings serialize as indented JSON
  - Given only baseline-suppressed findings, when the command ends, then the exit code stays zero
- `RPT-UC04` [P3] Operator profiles a slow scan (RPT-R07, RPT-R09)
  - Given diagnostics http enabled, when the scan runs, then pprof endpoints serve profiling data
  - Given timeout set, when the scan exceeds it, then the context cancels the operation

## Non-functional
- `NF01` Directory and file scanning runs concurrently under a bounded semaphore so many fragments process in parallel.
- `NF02` Keywords from all rules feed a single Aho-Corasick prefilter so regexes only run on candidate fragments.
- `NF03` Content is re-scanned through decoding passes up to a configurable depth to unwrap encoded secrets.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream gitleaks/gitleaks at commit 5f6ec56cfa6f8c67648d863582c7ae2f206d5c1c on branch master.
- `A02` Coverage targets the OSS CLI and exported Detector API; enterprise or hosted variants are out of scope.
- `A03` The default embedded rule set is treated as data; only its structure and matching behavior are specified.

## Constraints
- **team**: gitleaks open-source community
- **deadline**: na: rolling community releases on the maintainer schedule
- **budget_monthly**: na: single static Go binary without hosted infrastructure
- **infra_allowed**: ['single host running the gitleaks binary', 'any filesystem path or git repository readable by the process', 'CI job step consuming exit codes and report files']
- **infra_forbidden**: ['mandatory long-running daemon or network service', 'mandatory persistent database', 'mandatory centralized scan coordinator']

## Technical plan
- **core**: single Go binary (gitleaks) plus an embeddable Detector API for Go consumers
- **sources**: git log patch walking, staged diffs, filesystem walk, single file, stdin and io.Reader fragment producers
- **detection**: regex rules with keyword prefilter via Aho-Corasick and bounded concurrent fragment processing (NF01, NF02)
- **decode**: iterative decoding passes up to max-decode-depth to unwrap encoded secrets (NF03)
- **config**: TOML configuration resolved from flag, env var or inline content with extend and per-rule disable
- **report**: JSON, CSV, JUnit, SARIF and template writers with optional redaction and SCM links
- `D01` Ship as one self-contained Go binary with no daemon, network listener or persistent store
  - because: constraints.infra_forbidden excludes daemons and databases; SRC rules cover git, dir, stdin and file scans that run to completion
  - rejected: client-server scanner or hosted scanning service
  - accepted_loss: findings are ephemeral; dedup across runs requires a baseline file
  - revisit_when: users need incremental scanning state across runs
- `D02` Prefilter fragments with a single Aho-Corasick automaton built from all rule keywords before running regexes
  - because: NF02 makes keyword matching cheap so expensive regexes only run on candidate fragments
  - rejected: running every rule regex against every fragment
  - accepted_loss: rules without keywords must always run, keeping a slower path
  - revisit_when: keyword coverage misses secret shapes in benchmarks
- `D03` Re-scan content through decoding passes up to a configurable depth (default 5)
  - because: NF03 unwraps base64 and similar encodings that hide secrets from single-pass matching
  - rejected: single-pass detection only
  - accepted_loss: deeply nested encodings still evade detection and each pass costs CPU
  - revisit_when: false negatives on encoded secrets appear in reports
- `D04` Emit machine-readable reports (JSON, SARIF, JUnit, CSV) plus a baseline file for diffing findings
  - because: RPT rules serve CI gating and code-scanning integrations; baselines suppress known findings
  - rejected: console-only output
  - accepted_loss: report schema changes can break downstream parsers
  - revisit_when: a new report format is requested by an integration

## Data model
- **GitleaksConfig**: title, path, rules, keywords, allowlists, extend, min_version
  - rules -> RuleConfig (one-to-many)
  - allowlists -> AllowlistConfig (one-to-many)
- **RuleConfig**: id, regex, path, keywords, entropy, secret_group, required, allowlists, skip_report
  - allowlists -> AllowlistConfig (one-to-many)
- **AllowlistConfig**: description, condition, commits, paths, regex_target, regexes, stop_words, target_rules
- **Rule**: rule_id, description, regex, path, keywords, entropy, secret_group, required_rules, allowlists, skip_report
  - rule_id -> Finding (one-to-many)
- **Finding**: rule_id, file, commit, start_line, end_line, match, secret, entropy, fingerprint, tags
  - rule_id -> Rule (many-to-one)
  - fingerprint -> FindingReport (many-to-one)
- **FindingReport**: findings, report_path, report_format
  - findings -> Finding (one-to-many)
- **ReportWriter**: format, output
- **Source**: kind, path, reader
  - reader -> Fragment (one-to-many)
- **Fragment**: raw, file_path, commit_sha, start_line, commit_info, symlink_file

## Contracts
- Contract `scan_pipeline` [job] sources -> configuration -> detection -> reporting (SRC-R01, SRC-R02, SRC-R04, SRC-R05, DET-R01, DET-R02, RPT-R01)
  - on_failure: scan errors abort the run with a non-zero exit code; unreadable fragments are logged and skipped per SRC rules
- Contract `detector_api` [http] detection -> configuration -> reporting -> sources (DET-R01, DET-R03, DET-R04, DET-R05, RPT-R02, RPT-R04)
- Contract `config_resolution` [http] configuration -> detection (CFG-R01, CFG-R02, CFG-R03, CFG-R04)
- Contract `report_output` [screen] reporting -> CI pipelines and pre-commit hooks consuming exit codes and reports (RPT-R01, RPT-R02, RPT-R03, RPT-R05, RPT-R08)

---
Gate status: OK
