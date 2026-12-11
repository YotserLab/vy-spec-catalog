# Spec (generated; do not edit)

**Vulnerability, misconfiguration, secret, license and crypto scanner for container images, filesystems, repositories, SBOMs, VMs and Kubernetes clusters.**  (size L)

**Users:** operator: Engineer or CI job running trivy scans with flags and config files against a chosen target; ci_pipeline: Automation that consumes exit codes and generated report files to gate builds; downstream_tool: Tools such as code scanners or dependency trackers that ingest SARIF, CycloneDX or SPDX output

**Scope:** target kinds image, filesystem, rootfs, repository, SBOM, VM and Kubernetes; artifact analysis, OS and language package detection and OS end-of-life detection; vulnerability database and Java DB download, metadata and freshness logic; vulnerability, misconfiguration, secret, license and crypto detection behavior; .trivyignore, severity and status filters, VEX suppression and Rego post-filters; report formats, exit codes, analysis cache, client/server mode and utility commands

**Out of scope:** trivy-checks policy internals and the vulnerability DB build pipeline; plugin SDK and WASM module authoring details; trivy-operator, Kubernetes admission webhook and commercial extensions; registry authentication internals and OCI transport retries; UI dashboards and third-party report consumers

## targets (TGT) - Target kinds, artifact adapters, layer-aware package analysis, OS and language package detection, SBOM/VM/Kubernetes ingestion and artifact metadata.
- **ScanTarget**: kind, name, reference
- **ArtifactInfo**: artifact_id, artifact_type, os, image_metadata, repo_metadata, bom
- **Package**: name, version, ecosystem, pkg_type, file_path, layer
- **OperatingSystem**: family, name, eosl
- States ScanTarget: selected -> analyzed -> scanned | failed
- States ArtifactInfo: resolved -> analyzed -> enriched
- `TGT-R01` Trivy accepts target kinds image, filesystem, rootfs, repository, SBOM, VM and Kubernetes, each resolved through a dedicated artifact adapter.
- `TGT-R02` Container images are analyzed layer by layer and packages are attributed to the layer that introduced them, so packages deleted by a later layer are not reported.
- `TGT-R03` Filesystem analysis walks the tree while skipping hidden VCS directories and user-configured excluded paths.
- `TGT-R04` Detected packages are classified as OS packages or language packages and grouped per lockfile or manifest that produced them.
- `TGT-R05` OS identification reads image config or package databases to determine distribution family and version used for vulnerability matching.
- `TGT-R06` Language analyzers detect packages from lockfiles and manifests of ecosystems including npm, Python, Maven, Go modules, RubyGems, Cargo, NuGet, Composer and OS package metadata.
- `TGT-R07` Repository targets resolve the git remote URL, branch and commit so findings carry provenance.
- `TGT-R08` SBOM targets accept CycloneDX and SPDX documents and are converted into an internal package inventory instead of being re-analyzed.
- `TGT-R09` VM targets are analyzed from disk images through the same artifact abstraction without booting the guest OS.
- `TGT-R10` Kubernetes targets enumerate workloads and consolidate the container images they reference for scanning.
- `TGT-R11` Artifact metadata records OS end-of-life status which later drives exit-on-eol behavior.
- `TGT-R12` Each result groups findings per target with packages, vulnerabilities, misconfigurations, secrets, licenses and crypto findings collected under one entry.

**Stories:**
- `TGT-UC01` [P1] Operator scans a container image end to end (TGT-R01, TGT-R02, TGT-R04, TGT-R05)
  - Given an image name, when the scan runs, then layers are analyzed and OS plus language packages are detected per layer
  - Given a package removed by a later layer, when results are produced, then it is not reported as installed
- `TGT-UC02` [P1] Operator scans a local filesystem or git repository (TGT-R03, TGT-R04, TGT-R06, TGT-R07)
  - Given a project directory, when fs scanning runs, then manifest and lockfile analyzers produce a package inventory
  - Given a git repository target, when analysis completes, then the remote URL and commit are recorded in artifact metadata
- `TGT-UC03` [P2] Operator converts or scans an existing SBOM (TGT-R08, TGT-R12)
  - Given a CycloneDX or SPDX document, when the sbom command runs, then packages are ingested and vulnerabilities matched against them
  - Given an unsupported SBOM format, when the target is resolved, then the command fails before scanning
- `TGT-UC04` [P3] Operator scans a Kubernetes cluster or VM image (TGT-R09, TGT-R10, TGT-R11)
  - Given a kubeconfig context, when k8s scanning runs, then workload images are collected and scanned
  - Given a VM disk image, when the scan runs, then it is analyzed without booting the guest OS

## database (VDB) - Vulnerability database and Java DB lifecycle as OCI artifacts, metadata-driven freshness checks, download throttling and offline skip flags.
- **VulnerabilityDatabase**: path, schema_version, metadata, downloaded_at, next_update
- **JavaDatabase**: path, version, downloaded_at, next_update
- **DatabaseMetadata**: version, next_update, downloaded_at
- States VulnerabilityDatabase: absent -> downloading -> cached -> stale -> updating
- States JavaDatabase: absent -> downloading -> cached -> stale
- `VDB-R01` The vulnerability DB is distributed as an OCI artifact named trivy-db fetched from GHCR with a GCR mirror as fallback.
- `VDB-R02` Before scanning, metadata.json decides freshness and a missing DB or metadata file, schema mismatch or expired NextUpdate triggers a download.
- `VDB-R03` A DB downloaded less than one hour ago is never re-downloaded even when NextUpdate has already passed.
- `VDB-R04` skip-db-update forbids the first download and fails when the local schema version is unsupported.
- `VDB-R05` The downloaded OCI layer is a gzipped tarball verified and unpacked into the cache directory before metadata is refreshed.
- `VDB-R06` metadata.json records schema version, next update time and download timestamp consumed by staleness checks.
- `VDB-R07` Java packages use a separate trivy-java-db OCI artifact updated lazily once per run with a 24-hour throttle and roughly a 3-day cache horizon.
- `VDB-R08` Java DB schema mismatch or expired metadata triggers re-download unless skip-java-db-update is set, and a missing first-run DB cannot be skipped.
- `VDB-R09` Misconfiguration checks ship as a separate downloadable checks bundle artifact governed by its own update flag.
- `VDB-R10` Clean commands remove cached databases and analysis blobs independently so the next run re-downloads what it needs.

**Stories:**
- `VDB-UC01` [P1] First run downloads the vulnerability DB before scanning (VDB-R01, VDB-R02, VDB-R05, VDB-R06)
  - Given no cached DB, when a scan starts, then the OCI artifact is downloaded, verified and unpacked into the cache
  - Given a fresh metadata.json, when the scan starts, then no download happens
- `VDB-UC02` [P1] Repeat scans reuse the cached DB within the throttle window (VDB-R03, VDB-R06)
  - Given a DB downloaded 30 minutes ago with expired NextUpdate, when a scan runs, then the download is skipped
  - Given NextUpdate passed and the DB is older than one hour, when a scan runs, then the DB is refreshed
- `VDB-UC03` [P2] Air-gapped operator skips DB updates on an existing cache (VDB-R04, VDB-R08)
  - Given a valid cached DB, when skip-db-update is set, then scanning proceeds without contacting registries
  - Given no cached DB, when skip-db-update is set, then the run fails explaining the first download cannot be skipped
- `VDB-UC04` [P2] Java ecosystems trigger the Java DB lifecycle (VDB-R07, VDB-R08)
  - Given a scan containing Java packages, when detection runs, then the Java DB is updated at most once per run
  - Given Java DB metadata older than its horizon, when a scan runs, then it is re-downloaded unless skip is set

## scanning (SCN) - Vulnerability matching against the DB, status and severity resolution, license classification and crypto findings.
- **DetectedVulnerability**: vulnerability_id, pkg_name, installed_version, fixed_version, severity, severity_source, status, data_source, primary_url
- **DetectedLicense**: pkg_name, category, severity
- **CryptoFinding**: rule_id, asset, severity
- States DetectedVulnerability: detected -> enriched -> filtered | ignored
- `SCN-R01` Vulnerability matching compares installed package versions against affected ranges from the DB per ecosystem and operating system.
- `SCN-R02` A vulnerability status becomes fixed when a fixed version exists, otherwise affected unless the vendor advisory reports another status.
- `SCN-R03` ignore-unfixed drops vulnerabilities that have no fixed version for the installed package.
- `SCN-R04` ignore-status filters findings by status values such as affected, fixed, will_not_fix and fix_deferred.
- `SCN-R05` severity-source defines the ordered list of advisory sources used to pick severity, with auto as the default.
- `SCN-R06` Package-specific vendor severities, such as per-package Debian ratings, override the generic severity of the same CVE.
- `SCN-R07` A vulnerability whose detail cannot be loaded from the DB keeps severity UNKNOWN instead of failing the scan.
- `SCN-R08` License findings classify license expressions recursively, where AND takes the maximum severity category and OR the minimum.
- `SCN-R09` License categories map to severities and a configurable risk threshold decides which license findings are reported.
- `SCN-R10` Crypto scanning reports weak or deprecated algorithms, keys and certificates found in container images only.
- `SCN-R11` Findings are grouped per target and sorted by severity before being written to the report.
- `SCN-R12` Vulnerability, license and crypto findings all pass through the same ignore-file and severity filters before reporting.

**Stories:**
- `SCN-UC01` [P1] Operator scans packages and gets matched vulnerabilities with severity and fix status (SCN-R01, SCN-R02, SCN-R05, SCN-R11)
  - Given a package with a known CVE, when the scan runs, then the finding carries severity, source, status and fixed version when available
  - Given multiple findings per target, when the report is written, then they are sorted by severity
- `SCN-UC02` [P1] Operator reduces noise with unfixed and status filters (SCN-R03, SCN-R04, SCN-R12)
  - Given ignore-unfixed enabled, when a vulnerability has no fixed version, then it is dropped from results
  - Given ignore-status set to affected, when a fixed vulnerability is found, then it remains while affected ones are dropped
- `SCN-UC03` [P2] Operator selects which advisory source defines severity (SCN-R05, SCN-R06, SCN-R07)
  - Given severity-source listing a vendor first, when severities are resolved, then the vendor rating wins over NVD
  - Given a CVE missing from the DB, when enrichment runs, then the finding keeps UNKNOWN severity and the scan continues
- `SCN-UC04` [P2] Operator audits licenses and crypto material (SCN-R08, SCN-R09, SCN-R10)
  - Given a dual-licensed package expression, when classification runs, then OR picks the least severe category
  - Given an image with weak crypto assets, when crypto scanning is enabled, then findings are emitted for that target only

## misconfiguration (MISC) - Infrastructure-as-code scanning over Terraform, CloudFormation, ARM, Kubernetes, Helm, Dockerfile, JSON/YAML, Ansible and Terraform plan, driven by a downloadable Rego checks bundle.
- **Misconfiguration**: id, avd_id, title, severity, status, namespace, cause_metadata, resolution
- **Check**: id, status, namespace
- States Misconfiguration: evaluated -> pass | fail | exception
- `MISC-R01` IaC scanning detects Terraform, CloudFormation, ARM templates, Kubernetes manifests, Helm charts, Dockerfiles, generic JSON/YAML, Ansible and Terraform plan JSON and snapshot formats.
- `MISC-R02` Built-in checks ship as a downloadable checks bundle of Rego policies fetched from an OCI artifact unless embedded policies are used.
- `MISC-R03` Each check result carries an AVD identifier, severity, namespace, cause metadata and resolution guidance.
- `MISC-R04` A misconfiguration result is PASS, FAIL or EXCEPTION and only FAIL counts as a finding for exit-code purposes.
- `MISC-R05` include-non-failures keeps successful checks in the report for audit visibility.
- `MISC-R06` Namespaces filter which check bundles apply, allowing only built-in or only custom policies to run.
- `MISC-R07` Custom Rego policies can be supplied through policy paths with optional data paths for shared context.
- `MISC-R08` Terraform variable files and Helm values files can be injected so parameterized configurations are evaluated with real values.
- `MISC-R09` Deprecated checks are excluded unless include-deprecated-checks is enabled.
- `MISC-R10` Rego evaluation errors are bounded by a configurable error limit instead of aborting the whole scan.
- `MISC-R11` Misconfiguration findings pass through the same severity and ignore-file filters as other result kinds.
- `MISC-R12` Compliance reports map check results onto published benchmarks such as Docker CIS and Kubernetes CIS profiles.

**Stories:**
- `MISC-UC01` [P1] Operator scans IaC files and gets AVD-identified findings (MISC-R01, MISC-R02, MISC-R03, MISC-R04)
  - Given a directory with Terraform files, when misconfig scanning runs, then each violated check produces a FAIL result with an AVD ID
  - Given a passing check, when exit-code is set, then it does not contribute to a failing exit
- `MISC-UC02` [P2] Operator scopes checks with namespaces and custom policies (MISC-R06, MISC-R07, MISC-R10)
  - Given a namespace filter, when scanning runs, then only checks from the selected bundles execute
  - Given a custom policy path, when scanning runs, then its rules join the built-in checks unless namespaces exclude them
- `MISC-UC03` [P2] Operator evaluates parameterized IaC with real variable values (MISC-R08, MISC-R09, MISC-R11)
  - Given tfvars and Helm values files, when the scan runs, then checks evaluate the resolved configuration
  - Given deprecated checks present, when include-deprecated-checks is off, then they are skipped
- `MISC-UC04` [P3] Operator produces a compliance report (MISC-R12, MISC-R05)
  - Given a compliance profile such as docker-cis, when the report is generated, then results are mapped onto that specification
  - Given include-non-failures, when the report is written, then PASS results appear alongside failures

## secrets (SEC) - Secret detection through built-in and custom regular-expression rules with keyword prefiltering, streaming chunked reads, allow rules and skip patterns.
- **SecretFinding**: rule_id, category, severity, title, start_line, end_line, match, code
- **SecretRule**: id, category, regex, keywords, path, allow_rules, exclude_block
- **AllowRule**: regexes, paths
- States SecretFinding: detected -> allowed | reported
- `SEC-R01` Secret scanning uses built-in regular-expression rules where keywords act as a cheap prefilter before regex evaluation.
- `SEC-R02` Files matching default or configured skip patterns, including VCS internals, lockfiles, package manifests and binary media, are never scanned for secrets.
- `SEC-R03` Files are scanned in a streaming fashion in chunks with an overlap region so secrets spanning chunk boundaries are still detected.
- `SEC-R04` Each finding records rule ID, category, severity, title, line range, the matched secret and surrounding code context.
- `SEC-R05` Findings are deduplicated by rule, offset and line after streaming completes.
- `SEC-R06` Custom allow rules suppress findings whose matched value matches configured regexes and are merged with built-in allow rules.
- `SEC-R07` Paths matched by allow rules skip scanning of the whole file before detectors run.
- `SEC-R08` Invalid UTF-8 sequences in file content are replaced and a single warning is emitted per run.
- `SEC-R09` Custom rules defined in the secret config extend the built-in rule set and can carry their own path, keywords and allow rules.
- `SEC-R10` Secret findings pass through the same severity filter and ignore-file mechanism as other result kinds.

**Stories:**
- `SEC-UC01` [P1] Operator scans a filesystem for leaked credentials (SEC-R01, SEC-R02, SEC-R04, SEC-R10)
  - Given a file containing an AWS key pattern, when secret scanning runs, then a finding with rule ID, lines and match is produced
  - Given a lockfile path, when scanning runs, then it is skipped by the default skip patterns
- `SEC-UC02` [P1] Large files are scanned without loading them entirely in memory (SEC-R03, SEC-R05, SEC-R08)
  - Given a file larger than the chunk buffer, when scanning runs, then overlapping chunks still catch secrets crossing boundaries
  - Given a secret matched twice at the same offset, when results finalize, then only one finding remains
- `SEC-UC03` [P2] Operator suppresses false positives with allow rules (SEC-R06, SEC-R07)
  - Given an allow rule matching a placeholder token, when scanning runs, then matching findings are suppressed
  - Given an allow rule covering a path, when scanning runs, then the file is skipped entirely
- `SEC-UC04` [P2] Operator adds organization-specific detectors (SEC-R09, SEC-R01)
  - Given a custom rule with regex and keywords in the config, when scanning runs, then it detects the new secret type alongside built-ins

## results (RES) - Post-scan filtering pipeline covering .trivyignore entries with paths, PURLs and expiration, severity and status filters, VEX suppression and custom Rego policies.
- **IgnoreFinding**: id, paths, purls, expired_at, statement
- **IgnoreConfig**: entries
- **VexStatement**: vulnerability_id, status, justification
- States IgnoreFinding: active -> expired | applied
- `RES-R01` .trivyignore accepts entries with id, optional paths, purls, expired_at and statement fields.
- `RES-R02` An ignore entry without paths applies to the finding everywhere; with paths it applies only under those file paths.
- `RES-R03` expired_at entries stop suppressing findings once the expiration date passes.
- `RES-R04` purls restrict ignores to specific package URLs and apply only to vulnerability findings.
- `RES-R05` show-suppressed keeps ignored findings visible in the report instead of deleting them silently.
- `RES-R06` Severity filters drop findings below the configured severities for every result kind.
- `RES-R07` VEX documents and repositories suppress vulnerabilities marked as not_affected or fixed, and are fetched lazily per run.
- `RES-R08` A Rego policy file can drop or annotate findings programmatically after built-in filtering.
- `RES-R09` License findings honor an ignore-licenses list in addition to the ignore file.
- `RES-R10` Filtering runs per result target before the report is written, so suppressed counts reflect each group.

**Stories:**
- `RES-UC01` [P1] Operator suppresses known findings with .trivyignore (RES-R01, RES-R02, RES-R03)
  - Given an ignore entry with an id and no paths, when scanning runs, then the finding is suppressed in every target
  - Given an entry whose expired_at has passed, when scanning runs, then the finding is reported again
- `RES-UC02` [P1] Operator scopes ignores to files or packages (RES-R02, RES-R04)
  - Given an ignore entry with paths, when the same finding appears elsewhere, then it is still reported outside those paths
  - Given an entry with purls, when a different package has the same CVE, then only the listed package is suppressed
- `RES-UC03` [P2] Operator applies VEX and custom policy suppression (RES-R07, RES-R08)
  - Given a VEX statement marking a CVE not_affected, when filtering runs, then the vulnerability is removed from results
  - Given a Rego policy file, when filtering runs, then matching findings are dropped or annotated per policy logic
- `RES-UC04` [P3] Operator audits suppressed findings (RES-R05, RES-R10)
  - Given show-suppressed enabled, when the report is written, then ignored findings appear marked as suppressed

## reporting (RPT) - Report generation across table, JSON, template, SARIF, CycloneDX, SPDX, GitHub and cosign formats, exit-code semantics, analysis cache and client/server mode.
- **Report**: schema_version, report_id, created_at, artifact_id, artifact_name, artifact_type, metadata, results
- **AnalysisCache**: blob_key, artifact_digest, analysis_result
- States Report: generated -> filtered -> written | failed
- States AnalysisCache: miss -> computing -> hit
- `RPT-R01` Reports are emitted in table, JSON, template, SARIF, CycloneDX, SPDX, SPDX-JSON, GitHub and cosign-vuln formats.
- `RPT-R02` SBOM generation reuses the CycloneDX and SPDX writers over the artifact package inventory.
- `RPT-R03` JSON output embeds schema version, a UUIDv7 report ID, creation time, artifact identity and collected metadata.
- `RPT-R04` Container image artifact IDs hash the image ID with registry and repository so equal images under different registries get distinct IDs.
- `RPT-R05` Table output groups findings per target with severity ordering and optional dependency tree rendering.
- `RPT-R06` exit-code makes the process fail with the configured code when any result contains findings, and exit-on-eol fails on detected end-of-life operating systems.
- `RPT-R07` Cache backends support filesystem storage as default for image scans, in-memory for filesystem scans and Redis for shared caches.
- `RPT-R08` Analysis results are cached per artifact blob so repeated scans of unchanged layers skip re-analysis.
- `RPT-R09` Client/server mode sends the artifact to a remote Trivy server over RPC instead of scanning locally.
- `RPT-R10` The server command exposes the same scanning pipeline over the RPC interface for remote execution.
- `RPT-R11` Clean commands remove cached blobs, the vulnerability DB and the Java DB independently.
- `RPT-R12` Compliance reports map scan results onto published benchmarks such as Docker CIS and Kubernetes CIS profiles.

**Stories:**
- `RPT-UC01` [P1] Operator produces a JSON report for downstream tooling (RPT-R01, RPT-R03, RPT-R06)
  - Given a completed scan, when format json is set, then a document with schema version, report ID and per-target results is written
  - Given findings and exit-code configured, when the command finishes, then the process exits with that code
- `RPT-UC02` [P1] CI gates builds on vulnerability findings (RPT-R05, RPT-R06, RPT-R12)
  - Given severity filters applied, when findings remain, then exit-code returns the configured failure code
  - Given a compliance profile, when the report is generated, then results are mapped onto the benchmark
- `RPT-UC03` [P2] Repeated scans benefit from the analysis cache (RPT-R07, RPT-R08, RPT-R11)
  - Given an unchanged image scanned twice, when the second run executes, then cached layer analysis is reused
  - Given trivy clean, when the cache is cleared, then the next run recomputes analysis blobs
- `RPT-UC04` [P2] Operator offloads scanning to a remote server (RPT-R09, RPT-R10)
  - Given a running trivy server, when client mode is used, then the artifact is transmitted over RPC and results returned

## Non-functional
- `NF01` Secret scanning streams files in 64KB chunks with a 4KB overlap so memory stays constant regardless of file size.
- `NF02` The vulnerability DB is refreshed at most once per hour and the Java DB at most once per day per cache.
- `NF03` Scan results are cached per artifact blob so unchanged layers are not re-analyzed on repeat runs.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream aquasecurity/trivy at commit 8149a26c14689a90903bf69c5b191583ff7f5cad on branch main.
- `A02` Coverage focuses on the OSS CLI; commercial features, plugins ecosystem and operator integrations are out of scope.
- `A03` Rego policy authoring and the trivy-checks repository contents are treated as external inputs, not scanned behavior.

## Constraints
- **team**: na: open-source project maintained by Aqua Security and community contributors
- **deadline**: na: rolling upstream releases; no fixed deadline
- **budget_monthly**: na: free CLI tool; only cache disk and outbound bandwidth cost
- **infra_allowed**: ['single Go binary run as a one-shot CLI', 'local filesystem cache directory for databases and analysis blobs', 'outbound HTTPS to GHCR/GCR OCI registries for DB and checks bundles', 'container image, VM, Kubernetes cluster and git repository targets', 'optional Redis cache backend for shared server deployments', 'optional trivy server over RPC for client/server mode']
- **infra_forbidden**: ['kafka', 'microservices', 'service mesh']

## Technical plan
- **language**: Go single-binary CLI
- **database**: downloaded OCI artifacts (trivy-db, trivy-java-db, checks bundle) unpacked into a local cache dir
- **analyzers**: per-ecosystem package detectors for OS and language packages
- **policies**: Rego policies evaluated by an embedded OPA engine
- **reports**: table, JSON, template, SARIF, CycloneDX, SPDX, GitHub and cosign-vuln formats
- **modes**: local scan plus client/server RPC mode
- **cache**: filesystem, in-memory or Redis analysis cache
- `D01` Vulnerability, Java and checks databases are distributed as OCI artifacts pulled from GHCR with GCR fallback
  - because: VDB-R01: versioned, integrity-checked distribution without a bespoke database server
  - rejected: a custom vulnerability database API
  - accepted_loss: first run requires registry egress
  - revisit_when: registry availability becomes an operational problem
- `D02` Secret scanning streams files in chunks with an overlap region
  - because: NF01 keeps memory constant regardless of file size
  - rejected: loading whole files into memory
  - accepted_loss: more complex chunk-boundary handling
  - revisit_when: never
- `D03` Misconfiguration checks ship as a downloadable Rego bundle evaluated by an embedded OPA engine
  - because: MISC-R02: checks update independently of the binary release
  - rejected: hard-coded Go checks only
  - accepted_loss: supply-chain trust in the checks bundle
  - revisit_when: the check bundle format changes upstream
- `D04` All findings pass through one ignore-file, severity and VEX filter pipeline before reporting
  - because: RES-R07 and RES-R10: suppression must behave uniformly across result kinds
  - rejected: per-detector filtering logic
  - accepted_loss: the central filter must understand every finding shape
  - revisit_when: a new result kind bypasses the pipeline

## Data model
- **VulnerabilityDatabase**: path, schema_version, metadata, downloaded_at, next_update
- **JavaDatabase**: path, version, downloaded_at, next_update
- **DatabaseMetadata**: version, next_update, downloaded_at
- **Misconfiguration**: id, avd_id, title, severity, status, namespace, cause_metadata, resolution
- **Check**: id, status, namespace
- **Report**: schema_version, report_id, created_at, artifact_id, artifact_name, artifact_type, metadata, results
  - artifact_id -> ArtifactInfo (many-to-one)
- **AnalysisCache**: blob_key, artifact_digest, analysis_result
- **IgnoreFinding**: id, paths, purls, expired_at, statement
- **IgnoreConfig**: entries
  - entries -> IgnoreFinding (one-to-many)
- **VexStatement**: vulnerability_id, status, justification
  - vulnerability_id -> DetectedVulnerability (many-to-one)
- **DetectedVulnerability**: vulnerability_id, pkg_name, installed_version, fixed_version, severity, severity_source, status, data_source, primary_url
- **DetectedLicense**: pkg_name, category, severity
- **CryptoFinding**: rule_id, asset, severity
- **SecretFinding**: rule_id, category, severity, title, start_line, end_line, match, code
- **SecretRule**: id, category, regex, keywords, path, allow_rules, exclude_block
  - allow_rules -> AllowRule (many-to-many)
- **AllowRule**: regexes, paths
- **ScanTarget**: kind, name, reference
- **ArtifactInfo**: artifact_id, artifact_type, os, image_metadata, repo_metadata, bom
- **Package**: name, version, ecosystem, pkg_type, file_path, layer
- **OperatingSystem**: family, name, eosl

## Contracts
- Contract `database_sync` [job] ghcr-oci-registry -> database (V, D, B, -, R, 0, 1, ,,  , V, D, B, -, R, 0, 2, ,,  , V, D, B, -, R, 0, 3, ,,  , V, D, B, -, R, 0, 5, ,,  , V, D, B, -, R, 0, 6, ,,  , V, D, B, -, R, 0, 7)
  - idempotency: metadata.json freshness and schema version checks prevent redundant downloads (VDB-R02, VDB-R06)
  - on_failure: missing or expired DB triggers re-download; skip-db-update fails fast on unsupported schema (VDB-R04, VDB-R05)
- Contract `target_scan` [job] targets -> scanning -> misconfiguration -> secrets (T, G, T, -, R, 0, 1, ,,  , T, G, T, -, R, 0, 2, ,,  , T, G, T, -, R, 1, 0, ,,  , S, C, N, -, R, 0, 1, ,,  , M, I, S, C, -, R, 0, 1, ,,  , S, E, C, -, R, 0, 3)
  - idempotency: analysis results cached per artifact blob so unchanged layers are not re-analyzed (RPT-R08)
  - on_failure: per-target errors are collected into the report; exit code reflects findings (RPT-R06)
- Contract `result_filter_report` [job] results -> reporting (R, E, S, -, R, 0, 1, ,,  , R, E, S, -, R, 0, 6, ,,  , R, E, S, -, R, 0, 7, ,,  , R, E, S, -, R, 0, 8, ,,  , R, P, T, -, R, 0, 1, ,,  , R, P, T, -, R, 0, 5)
  - idempotency: filters are deterministic per finding set; suppressed counts reflect each target group (RES-R10)
  - on_failure: Rego evaluation errors are bounded by a configurable limit instead of aborting the scan (MISC-R10)
- Contract `vex_fetch` [http] vex-repositories -> results (R, E, S, -, R, 0, 7, ,,  , S, C, N, -, R, 0, 4)
  - idempotency: VEX documents are fetched lazily once per run and suppress not_affected or fixed vulnerabilities (RES-R07)
- Contract `remote_server_rpc`: trivy client/server mode sends the artifact to a remote server over RPC -> RPT-R09, RPT-R10
- Contract `sbom_input`: SBOM targets accept CycloneDX and SPDX documents converted into the internal package inventory -> TGT-R08, RPT-R02

---
Gate status: OK
