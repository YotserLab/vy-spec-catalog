# Spec (generated; do not edit)

**Kubernetes package manager that renders Go templates from charts, manages releases stored as cluster secrets and coordinates chart repositories.**  (size L)

**Users:** operator: Person or CI pipeline running helm commands to install, upgrade and inspect releases on a cluster; chart_author: Maintainer who creates, packages and publishes charts to repositories or OCI registries

**Scope:** chart format validation, dependencies, lock file and packaging; Go template rendering, values precedence and merging, capabilities and schema validation; release entity, states, storage backends, naming and history limits; install, upgrade, rollback, uninstall, hooks, waiting and failure handling; chart repositories, index.yaml, caching and OCI registries with credentials

**Out of scope:** kubectl and cluster-side controllers; Helm only issues Kubernetes API calls; helm plugin mechanism and plugin SDK internals; helmfile, helm-dashboard and other third-party wrappers; differences between dev-v3 (Helm v3) and main (Helm v4) branches beyond noted rules; Kubernetes RBAC enforcement details inside the cluster

## charts (CH) - Chart package format, Chart.yaml validation, dependencies with lock file, packaging and lint.
- **Chart**: name, version, api_version, type, description, maintainers, dependencies, values, templates, charts
- **Dependency**: name, version_range, repository, alias, condition, tags, enabled, import_values
- **Lock**: generated, digest, dependencies
- States Chart: source -> packaged -> published
- States Dependency: declared -> resolved -> locked
- `CH-R01` A chart requires Chart.yaml declaring apiVersion (v1 or v2), name and version; the directory is not a chart without it.
- `CH-R02` Chart version must be valid SemVer greater than 0.0.0-0; name must be a single path segment without dots or slashes.
- `CH-R03` Chart type is 'application' or 'library' (empty means application); library charts provide reusable templates consumed by other charts.
- `CH-R04` Metadata strings are sanitized at load: whitespace collapses to single spaces and non-printable characters are removed.
- `CH-R05` Dependencies declare name, version range, repository URL, optional alias, condition, tags and import-values; duplicate name or alias is rejected.
- `CH-R06` Dependency version is a semver range resolved against the repository index; the best matching version is selected.
- `CH-R07` 'helm dependency update' downloads resolved charts into charts/ and writes Chart.lock recording resolved versions and a digest of Chart.yaml dependencies.
- `CH-R08` 'helm dependency build' fails when Chart.lock is missing or its digest does not match the current Chart.yaml dependencies.
- `CH-R09` Packaging produces a gzipped tarball named <name>-<version>.tgz preserving the chart directory structure.
- `CH-R10` Lint validates Chart.yaml (required fields, types, semver), dependencies and rendered templates, reporting errors and warnings per file.
- `CH-R11` Subcharts under charts/ are loaded recursively; dependencies listed in Chart.yaml must exist under charts/ or be fetched first.

**Stories:**
- `CH-UC01` [P1] Chart author scaffolds and packages a chart (CH-R01, CH-R02, CH-R09)
  - Given a directory with valid Chart.yaml and templates, when packaged, then a <name>-<version>.tgz archive is produced
  - Given a Chart.yaml missing apiVersion, when loaded, then validation fails with a required-field error
- `CH-UC02` [P1] Chart with dependencies resolves and locks versions (CH-R05, CH-R06, CH-R07, CH-R08)
  - Given a dependency on 'postgresql' version '~12.0.0', when dependency update runs, then the highest matching 12.x chart is downloaded and Chart.lock is written
  - Given an edited Chart.yaml after locking, when dependency build runs, then it fails reporting the lock is out of sync
- `CH-UC03` [P2] Author lints a chart before publishing (CH-R10)
  - Given a chart with an invalid version, when linted, then an error severity message names Chart.yaml and the version rule

## templates (TMP) - Go template rendering engine, values precedence and merging, capabilities, schema validation and template functions.
- **Values**: chart_defaults, user_files, cli_overrides, merged
- **Template**: name, source, rendered, hooks
- **Capabilities**: kube_version, api_versions
- States Template: source -> parsed -> rendered | failed
- `TMP-R01` Effective values merge chart defaults with user-supplied -f/--values files in order, then --set-json, --set, --set-string, --set-file and --set-literal overrides.
- `TMP-R02` '-f' accepts '-' for stdin and URLs for remote files; later sources override earlier ones key by key.
- `TMP-R03` Value coalescing merges maps recursively while scalars and arrays are replaced; parent chart values override subchart values.
- `TMP-R04` A null value removes the key during coalescing; subchart values live under a top-level key named after the subchart.
- `TMP-R05` The --set flag parses key=value pairs with type inference for booleans and numbers; --set-string forces string values.
- `TMP-R06` The --set-file flag reads file content as a string value; --set-json accepts JSON objects or key=value JSON syntax.
- `TMP-R07` Templates are Go text/template with Sprig functions plus tpl, include, required, fail and lookup.
- `TMP-R08` required(warn, value) fails rendering when the value is empty, except in lint mode where it only warns; fail(msg) aborts rendering.
- `TMP-R09` Strict rendering sets missingkey=error so references to absent map keys fail; the default mode renders missing keys as zero values.
- `TMP-R10` .Capabilities exposes KubeVersion and APIVersions of the target cluster, overridable with --kube-version.
- `TMP-R11` The lookup function queries the cluster for a resource during rendering when enabled; DNS-dependent template functions require --enable-dns.
- `TMP-R12` Rendered files are split on '---' document separators; files whose base name starts with '_' are partials and are not rendered as manifests.
- `TMP-R13` NOTES.txt renders like other templates but its output is informational only and never applied to the cluster.
- `TMP-R14` Values are validated against the chart's JSON schema (values.schema.json) unless --skip-schema-validation is set.

**Stories:**
- `TMP-UC01` [P1] Operator overrides chart values at install time (TMP-R01, TMP-R02, TMP-R05, TMP-R06)
  - Given chart defaults replicaCount=1, when the operator passes --set replicaCount=3, then the rendered manifest uses 3
  - Given two -f files setting the same key, when merged, then the later file wins
  - Given --set-string version=1.10, when rendered, then the value stays the string '1.10' not a number
- `TMP-UC02` [P1] Chart author writes templates with guards and helpers (TMP-R07, TMP-R08, TMP-R09, TMP-R12)
  - Given a template calling required on an absent value, when rendered strictly, then rendering fails with the warn message
  - Given a file named _helpers.tpl, when manifests are sorted, then it is treated as a partial and produces no resource
- `TMP-UC03` [P2] Values are checked against the chart schema (TMP-R14)
  - Given a schema requiring image.tag, when values omit it, then install fails validation before rendering
  - Given --skip-schema-validation, when values violate the schema, then rendering proceeds anyway

## releases (REL) - Release entity, naming, states, storage backends, history limits and ownership tracking.
- **Release**: name, namespace, version, chart, config, manifest, hooks, info, labels, status
- **StorageRecord**: key, owner, name, status, version, chart
- States Release: pending-install -> deployed | failed -> pending-upgrade -> deployed | pending-rollback -> deployed | superseded | uninstalled
- `REL-R01` A release is identified by name and namespace; each revision stores a record keyed 'sh.helm.release.v1.<name>.v<version>'.
- `REL-R02` Release names must match the Kubernetes name regex and be at most 53 characters; '--generate-name' derives '<chart-base>-<unix-timestamp>'.
- `REL-R03` '--name-template' renders a Go template to produce the release name; it cannot be combined with an explicit name argument.
- `REL-R04` Release states are pending-install, pending-upgrade, pending-rollback, deployed, failed, uninstalling, uninstalled, superseded and unknown.
- `REL-R05` Every install, upgrade or rollback creates a new revision; the previously deployed revision is marked 'superseded'.
- `REL-R06` Storage backends are Kubernetes Secrets (default), ConfigMaps, SQL databases and in-memory; records carry owner=helm plus name, status, version and chart labels.
- `REL-R07` History is limited to 10 revisions per release by default; 0 disables the limit and older revisions are pruned on create.
- `REL-R08` Resources applied by Helm carry meta.helm.sh/release-name and meta.helm.sh/release-namespace annotations for ownership tracking.
- `REL-R09` Release info stores chart metadata, merged config values, the rendered manifest, hooks, notes and timestamps.
- `REL-R10` Listing defaults to deployed releases only; superseded revisions are hidden unless requested via filters or -a.
- `REL-R11` Uninstall marks the release 'uninstalled' and deletes its owned resources; '--keep-history' retains the records.
- `REL-R12` A failed operation leaves the release in 'failed' state with the partial manifest recorded for inspection.

**Stories:**
- `REL-UC01` [P1] Operator installs a chart and inspects its release record (REL-R01, REL-R05, REL-R06, REL-R09)
  - Given chart 'web' installed as release 'web-prod', when stored, then a Secret named sh.helm.release.v1.web-prod.v1 exists with owner=helm
  - Given a second install of the same name, when it runs, then revision v2 is created and v1 becomes superseded
- `REL-UC02` [P1] Operator reviews release history and status (REL-R04, REL-R07, REL-R10)
  - Given 12 revisions of a release, when history-max is 10, then only the 10 most recent records are kept
  - Given a failed upgrade, when listing with default filters, then the failed release still appears because it is not superseded
- `REL-UC03` [P2] Operator uninstalls keeping history (REL-R08, REL-R11)
  - Given a deployed release, when uninstall runs with --keep-history, then resources are deleted and the record stays as uninstalled

## lifecycle (LIC) - Install, upgrade, rollback and uninstall operations, hook execution, waiting, dry-run and failure handling.
- **Operation**: type, release, chart, values, dry_run, timeout, wait
- **HookExecution**: hook, event, phase, started_at, completed_at
- States Operation: planned -> rendering -> applying -> waiting -> hooks -> done | failed
- `LIC-R01` Install renders templates, runs pre-install hooks, applies resources to the cluster, optionally waits, then runs post-install hooks.
- `LIC-R02` Upgrade requires an existing release; it creates a new revision with pre-upgrade hooks before applying and post-upgrade hooks after.
- `LIC-R03` Rollback renders a previous revision's stored manifest as a new revision with pre/post-rollback hooks; it does not edit history in place.
- `LIC-R04` Uninstall runs pre-delete hooks, deletes owned resources respecting the cascade policy (background default, foreground, orphan), then post-delete hooks.
- `LIC-R05` Hooks are manifests annotated 'helm.sh/hook' for events pre-install, post-install, pre-upgrade, post-upgrade, pre-rollback, post-rollback, pre-delete, post-delete and test.
- `LIC-R06` Hooks of the same event run ordered by 'helm.sh/hook-weight' then by resource kind install order.
- `LIC-R07` Hook delete policies are 'hook-succeeded', 'hook-failed' and 'before-hook-creation' (the default).
- `LIC-R08` A failed hook aborts the operation and marks the release failed; --no-hooks skips hook execution entirely for that operation.
- `LIC-R09` --rollback-on-failure uninstalls the release automatically on failure; --cleanup-on-fail also deletes resources created by the failed operation.
- `LIC-R10` --wait blocks until resources report ready; --wait-for-jobs additionally waits for Jobs; the per-operation timeout defaults to 300 seconds.
- `LIC-R11` Dry-run renders and validates without persisting the release record or mutating the cluster (client or server strategy).
- `LIC-R12` Resources lacking Helm ownership annotations cause install/upgrade to fail unless --take-ownership is set.
- `LIC-R13` CRDs under crds/ install before chart templates and are skipped with --skip-crds; Helm does not upgrade existing CRDs.
- `LIC-R14` --reuse-values merges the previous release's values with new overrides; --reset-values discards them; --reset-then-reuse-values applies both in order.
- `LIC-R15` --replace reuses a release name only when the previous release was deleted but remains in history; it is documented as unsafe.

**Stories:**
- `LIC-UC01` [P1] Operator installs a chart end to end (LIC-R01, LIC-R05, LIC-R10)
  - Given a chart with a pre-install hook Job, when install runs, then the hook completes before resources are applied
  - Given --wait, when all resources are ready, then the release is marked deployed; otherwise it fails on timeout
- `LIC-UC02` [P1] Failed install rolls back automatically (LIC-R08, LIC-R09)
  - Given --rollback-on-failure and a failing hook, when install fails, then the release is uninstalled and marked failed
  - Given no rollback flag and a failing hook, when install fails, then the release stays failed with resources in place
- `LIC-UC03` [P2] Operator upgrades preserving previous values (LIC-R02, LIC-R14)
  - Given a deployed release, when upgrade runs with --reuse-values and --set image.tag=v2, then old values merge with the new override
  - Given --reset-values, when upgrade runs, then only chart defaults plus new flags apply

## repositories (REP) - Chart repositories, index.yaml format and caching, OCI registries, credentials and provenance.
- **Repository**: name, url, cached_index
- **ChartIndex**: api_version, generated, entries, server
- **IndexEntry**: name, version, urls, digest, created
- States Repository: added -> indexed -> updated | removed
- States ChartIndex: fetched -> cached -> stale
- `REP-R01` 'helm repo add' registers a name to URL mapping; the index is fetched from <url>/index.yaml unless the URL is a local file path.
- `REP-R02` index.yaml requires apiVersion 'v1'; chart entries are keyed by name and each version lists urls and a sha256 digest.
- `REP-R03` 'helm repo update' refreshes the cached index files; dependency resolution and chart lookup read the local cache, not the remote.
- `REP-R04` 'helm repo list' shows configured repositories with their URLs; 'helm repo remove' deletes the entry and its cache.
- `REP-R05` Downloading a chart resolves its file URL from the index entry relative to the repository URL.
- `REP-R06` OCI registries are addressed as 'oci://host/path'; charts push as OCI artifacts carrying chart metadata as annotations.
- `REP-R07` OCI tags cannot contain '+'; semver build metadata '+' is stored as '_' on push and restored to '+' on pull.
- `REP-R08` 'helm registry login' and 'logout' manage credentials per registry in the local credential store; pulls and pushes use them for auth.
- `REP-R09` Charts referenced directly as oci:// URLs do not require 'helm repo add'; the registry is resolved on demand.
- `REP-R10` 'helm package --sign' and 'helm verify' use PGP to sign and verify chart provenance (.prov) files tied to the index digest.
- `REP-R11` Repository URLs may be http or https; index entries with multiple urls are tried in order until one succeeds.

**Stories:**
- `REP-UC01` [P1] Operator adds a repository and installs a chart from it (REP-R01, REP-R02, REP-R03, REP-R05)
  - Given 'helm repo add stable https://charts.example.com', when update runs, then index.yaml is fetched and cached
  - Given chart 'app' version 1.2.0 in the index, when installed, then the .tgz downloads from the entry URL
- `REP-UC02` [P1] Operator publishes a chart to an OCI registry (REP-R06, REP-R07, REP-R08)
  - Given version 1.0.0+build.5, when pushed to oci://registry.example.com/charts, then the tag becomes 1.0.0_build.5
  - Given stored registry credentials, when pulling the chart back, then the '+' is restored in the version
- `REP-UC03` [P2] Maintainer verifies a downloaded chart's provenance (REP-R10)
  - Given a chart with a valid .prov signature matching the index digest, when verified, then the check passes
  - Given a tampered archive, when verified, then the digest comparison fails

## Non-functional
- `NF01` Per-operation Kubernetes timeout defaults to 300 seconds and covers waits for resources and hook jobs.
- `NF02` Release history defaults to 10 revisions per release name; 0 disables pruning.
- `NF03` Release names must match the Kubernetes name regex and are capped at 53 characters.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream helm/helm at commit 726597fae99d1400d383b3be8be0e09134d425a1 on branch main (Helm v4).
- `A02` Helm v3 (dev-v3 branch) compatibility rules are noted only where they change observable behavior.
- `A03` Storage focuses on the default Secrets driver; ConfigMap, SQL and memory drivers share the same record contract.

## Constraints
- **team**: helm/helm maintainers (CNCF project) and contributors
- **deadline**: na: open-source CLI with continuous releases
- **budget_monthly**: na: open-source tool, no hosted service
- **infra_allowed**: ['a Kubernetes cluster as the only target platform', 'OCI or HTTP(S) chart repositories', 'local filesystem cache under XDG/HOME', 'Go 1.24+ toolchain for building']
- **infra_forbidden**: ['server-side daemon or in-cluster controller', 'non-Kubernetes target platforms']

## Technical plan
- **cli**: Go CLI (cmd/helm + pkg/cmd, cobra) — install, upgrade, rollback, uninstall, package, repo, registry commands
- **engine**: Go template engine (pkg/engine) with Sprig functions rendering chart templates
- **cluster**: k8s.io/client-go abstraction (pkg/kube) issuing Kubernetes API calls only; Helm runs no controllers
- **storage**: release storage driver interface (pkg/storage): Secrets default, ConfigMap, SQL and memory drivers
- **charts**: chart format v2 (pkg/chart/v2) plus v3 in internal/chart/v3; dependencies resolved via Chart.yaml + Chart.lock
- **repositories**: HTTP(S) index.yaml repositories with local cache, plus OCI registry support (pkg/registry)
- `D01` Store each release as a Kubernetes Secret (default driver) behind a storage driver interface
  - because: REL rules and NF01/NF03 tie release records to cluster-scoped names and timeouts; secrets keep release state next to the workload it manages, and the driver interface keeps ConfigMap/SQL/memory alternatives per constraints.infra_allowed
  - rejected: a Helm-owned database or local-only state file as the release store
  - accepted_loss: release history is bounded by cluster secret retention and NF02 pruning defaults
  - revisit_when: clusters forbid secret storage or history limits prove insufficient
- `D02` Render charts with Go templates plus Sprig inside a sandboxed engine that only sees declared capabilities
  - because: TMP rules require deterministic rendering gated by Capabilities (kube version, API versions) and values precedence
  - rejected: server-side or cluster-side template rendering
  - accepted_loss: template authors must work within Sprig's function set and Helm's value model
  - revisit_when: charts need functions Sprig cannot express
- `D03` Resolve chart dependencies at package/install time into Chart.lock so builds are reproducible
  - because: CH rules require locked dependency digests so the same chart resolves identically on every run
  - rejected: floating dependency resolution at render time
  - accepted_loss: lock files must be regenerated whenever dependency ranges change
  - revisit_when: lock maintenance becomes a frequent source of drift
- `D04` Treat chart repositories as either HTTP(S) index.yaml endpoints or OCI registries behind one repository abstraction
  - because: REP rules require index generation, caching and credential handling to behave identically for both transports
  - rejected: separate code paths with divergent semantics per transport
  - accepted_loss: OCI support must emulate index.yaml semantics that OCI does not natively provide
  - revisit_when: OCI-native discovery replaces index.yaml workflows
- `D05` Execute lifecycle operations (install/upgrade/rollback/uninstall) as client-side action objects that diff desired vs current manifests and wait on Kubernetes readiness
  - because: LIC rules require three-way merge, hooks with phases, timeouts (NF01) and failure rollbacks without any cluster-side agent
  - rejected: a cluster operator/controller performing releases
  - accepted_loss: a closed Helm CLI cannot manage a release after it exits; state lives only in release records
  - revisit_when: users need continuous reconciliation of drifted releases

## Data model
- **Chart**: name, version, api_version, type, description, maintainers, dependencies, values, templates, charts
  - dependencies -> Dependency (one-to-many)
- **Dependency**: name, version_range, repository, alias, condition, tags, enabled, import_values
- **Lock**: generated, digest, dependencies
- **Values**: chart_defaults, user_files, cli_overrides, merged
- **Template**: name, source, rendered, hooks
- **Capabilities**: kube_version, api_versions
- **Release**: name, namespace, version, chart, config, manifest, hooks, info, labels, status
  - chart -> Chart (many-to-one)
  - key -> StorageRecord (one-to-one)
- **StorageRecord**: key, owner, name, status, version, chart
  - key -> Release (one-to-one)
- **Operation**: type, release, chart, values, dry_run, timeout, wait
  - release -> Release (many-to-one)
- **HookExecution**: hook, event, phase, started_at, completed_at
- **Repository**: name, url, cached_index
  - cached_index -> ChartIndex (one-to-many)
- **ChartIndex**: api_version, generated, entries, server
  - entries -> IndexEntry (one-to-many)
- **IndexEntry**: name, version, urls, digest, created

## Contracts
- Contract `cli_commands` [screen] lifecycle -> operator CLI -> CI pipelines (LIC-R01, LIC-R02, LIC-R03, LIC-R04, LIC-R05, LIC-R06, LIC-R07, LIC-R08, LIC-R09, LIC-R10, LIC-R11, LIC-R12, LIC-R13, LIC-R14, LIC-R15, REL-R01, REL-R02, REL-R03, REL-R04, REL-R05, REL-R06, REL-R07, REL-R08, REL-R09, REL-R10, REL-R11, REL-R12)
  - idempotency: install/upgrade/rollback are keyed by release name+namespace; reruns converge on release state
- Contract `template_render` [screen] templates -> operator CLI -> CI pipelines (TMP-R01, TMP-R02, TMP-R03, TMP-R04, TMP-R05, TMP-R06, TMP-R07, TMP-R08, TMP-R09, TMP-R10, TMP-R11, TMP-R12, TMP-R13, TMP-R14, CH-R01, CH-R02, CH-R03, CH-R04, CH-R05, CH-R06, CH-R07, CH-R08, CH-R09, CH-R10, CH-R11)
  - idempotency: rendering is pure: same chart + values + capabilities produce the same manifests
- Contract `chart_repository` [http] repositories -> app clients -> CI pipelines (REP-R01, REP-R02, REP-R03, REP-R04, REP-R05, REP-R06, REP-R07, REP-R08, REP-R09, REP-R10, REP-R11)
  - idempotency: index fetches are cacheable by URL; repo index generation is deterministic per chart set
- Contract `oci_registry` [http] repositories -> OCI registries (REP-R01, REP-R02, REP-R03, REP-R04, REP-R05, REP-R06, REP-R07, REP-R08, REP-R09, REP-R10, REP-R11)
  - idempotency: chart push/pull is content-addressed by digest; re-pushing the same chart version is rejected
- Contract `release_storage` [http] releases -> Kubernetes cluster (REL-R01, REL-R02, REL-R03, REL-R04, REL-R05, REL-R06, REL-R07, REL-R08, REL-R09, REL-R10, REL-R11, REL-R12)
  - idempotency: storage records are keyed by release name+version; writes are create-or-update per key

---
Gate status: OK
