# Spec (generated; do not edit)

**dbt Core parses a project of SQL models, seeds, snapshots and tests into a manifest, then runs selected nodes on a warehouse adapter and records JSON artifacts.**  (size L)

**Users:** analytics_engineer: Writes dbt models, seeds, snapshots and tests and runs dbt commands to transform warehouse data.; data_platform_engineer: Runs dbt in CI/CD, deploys state for deferral, and consumes run_results.json, manifest.json and catalog.json artifacts.; adapter_maintainer: Implements the adapter layer (connections, materializations, relations) that dbt calls into.

**Scope:** project parsing into manifest; node selection; task execution and statuses; snapshot strategy; manifest/run_results/catalog artifacts; state-based deferral

**Out of scope:** warehouse adapters themselves; dbt Cloud hosting; dbt Semantic Layer UI; IDE plugins; dbt Fusion v2 engine

## manifest (MAN) - Parsing a dbt project (models, seeds, snapshots, tests, sources, exposures, metrics) into a manifest with a resolved dependency graph.
- **Project**: name, version, profile, model_paths, macro_paths, seed_paths, snapshot_paths, test_paths
- **Node**: unique_id, resource_type, name, package_name, path, raw_code, config, depends_on, refs, sources, metrics, disabled
- **Source**: unique_id, source_name, name, loader, loaded_at_field, freshness, quoting
- **Exposure**: unique_id, name, type, owner, depends_on
- **Manifest**: nodes, sources, macros, docs, exposures, metrics, semantic_models, saved_queries, disabled, metadata
- States Node: defined -> parsed -> disabled | error
- `MAN-R01` A dbt project is a directory with dbt_project.yml declaring resource paths; every file under those paths becomes a node whose unique_id is package.resource_type.name.
- `MAN-R02` Only models, seeds and snapshots are refable nodes; ref() can only point to those three resource types.
- `MAN-R03` Sources are declared in YAML under a source name with tables, loader and loaded_at_field; freshness warn_after and error_after thresholds are optional.
- `MAN-R04` Tests attach to models, seeds, snapshots or sources; singular tests are SQL files while generic tests are defined once and instantiated per target.
- `MAN-R05` Snapshots capture slowly changing dimensions and must declare a unique key plus a strategy (timestamp or check).
- `MAN-R06` Seeds are CSV files under seed paths loaded into the warehouse as tables; column types can be overridden in a seeds YAML properties file.
- `MAN-R07` A node's config resolves from dbt_project.yml by directory hierarchy, then from in-file config blocks; the in-file value wins over project-level values.
- `MAN-R08` Parsing resolves ref(), source() and metric references into depends_on edges so the manifest holds a directed acyclic graph of nodes.
- `MAN-R09` A cycle in the dependency graph fails parsing with a cycle error instead of producing an executable manifest.
- `MAN-R10` Nodes can be disabled with enabled: false; disabled nodes are recorded in manifest.disabled and excluded from selection and execution.
- `MAN-R11` dbt deps installs package dependencies from packages.yml into the packages directory before parsing, and their nodes join the manifest under their own package name.
- `MAN-R12` dbt parse builds the manifest without executing nodes or requiring a live warehouse connection; only profile and project config are required.
- `MAN-R13` Versioned models declare a versions list in YAML; ref('name', version=v) binds to a specific version and v: latest is the default alias.
- `MAN-R14` Exposures and metrics reference upstream nodes through depends_on; an exposure of type dashboard, notebook, analysis, ml or application records an owner and URL.
- `MAN-R15` Saved queries and semantic models bind metrics to dimensions and entities for the Semantic Layer; they are parsed into the manifest like other node types.

**Stories:**
- `MAN-UC01` [P1] Analytics engineer turns a folder of SQL files into an executable manifest (MAN-R01, MAN-R02, MAN-R08, MAN-R12)
  - Given a project with models referencing each other via ref(), when dbt parse runs, then manifest.json lists every node with resolved depends_on edges
  - Given a ref() to a resource type that is not refable, when parsing runs, then an error is raised
  - Given a valid project, when dbt parse runs without a warehouse connection, then the manifest is still produced
- `MAN-UC02` [P2] Engineer declares external tables as sources and monitors their freshness (MAN-R03, MAN-R04)
  - Given a source YAML with loaded_at_field and freshness thresholds, when the manifest is built, then the source node carries freshness config
  - Given a generic test defined in a package, when it is attached to a model, then a test node is instantiated for that model
- `MAN-UC03` [P3] Engineer documents downstream consumers of the warehouse (MAN-R10, MAN-R14, MAN-R15)
  - Given an exposure depending on three models, when parsing runs, then the exposure node lists those models in depends_on
  - Given a node with enabled: false, when selection runs, then the node is absent from the selected set but present in manifest.disabled

## selection (SEL) - Node selection syntax that chooses which manifest nodes a task executes, including graph operators, selection methods and indirect selection modes.
- **SelectionSpec**: raw_selector, method, value, parents_depth, children_depth, childrens_parents
- **NodeSelector**: selected_uids, excluded_uids, indirect_selection
- **IndirectSelection**: mode
- `SEL-R01` A bare selector names a node by name, unique_id, package or path and selects exactly the matching nodes.
- `SEL-R02` A +N prefix selects the node plus its N-th degree ancestors; + without a number selects all ancestors.
- `SEL-R03` A +N suffix selects the node plus its N-th degree descendants; + without a number selects all descendants.
- `SEL-R04` The @ prefix selects the parents of the parents of the matched nodes (second-degree ancestors only).
- `SEL-R05` method:value selectors filter by attributes such as tag, source, path, package, config, test_type, state, exposure, metric, result, version or access.
- `SEL-R06` Multiple selectors combine with union, and the ! prefix or exclusion argument removes matching nodes from the selection.
- `SEL-R07` Space-separated selector components form a union, while a comma inside one component forms an intersection of its parts.
- `SEL-R08` Indirect selection decides whether tests attached to selected nodes are pulled in: eager includes all, cautious includes only tests of selected nodes, buildable keeps the build graph consistent and empty includes none.
- `SEL-R09` The state:modified method compares the current manifest against a deferred manifest from a previous target directory and selects nodes whose definition changed.
- `SEL-R10` Selection operates on the parsed manifest before execution; unselected nodes are never queued even if a selected node depends on them implicitly through indirect tests.
- `SEL-R11` Selectors that match nothing produce a warning or an error depending on the command rather than silently running everything.
- `SEL-R12` Resource-type filters in selectors restrict matches to one node type such as model, test, seed, snapshot or source.

**Stories:**
- `SEL-UC01` [P1] Engineer runs only downstream dependents of a changed model (SEL-R03, SEL-R06)
  - Given model orders with two downstream models, when the engineer selects orders+, then orders and both descendants are queued
  - Given a selection of orders+test_type:singular, when the task runs, then only matching nodes execute
- `SEL-UC02` [P2] CI pipeline runs only nodes changed versus the production manifest (SEL-R05, SEL-R09)
  - Given a deferred manifest from production, when the engineer selects state:modified, then only nodes whose compiled definition changed are selected
- `SEL-UC03` [P3] Engineer controls whether tests run alongside selected models (SEL-R08)
  - Given a model with attached tests, when indirect selection is empty, then the tests are not queued; when eager, they are

## execution (EXE) - Task execution of selected manifest nodes on a thread pool with statuses, dependency-aware skipping, hooks and retry.
- **ExecutionResult**: results, elapsed_time
- **NodeResult**: node, status, timing, thread_id, execution_time, adapter_response, message, failures
- **RunStatus**: success, error, fail, warn, skipped, partial_success, no_op
- **BatchResult**: batch_results
- States NodeResult: queued -> running -> success | error | fail | warn | skipped | partial success
- `EXE-R01` Each command maps to executable node types: run executes models, test executes tests, seed loads seeds, snapshot executes snapshots, build executes models, tests, seeds and snapshots together.
- `EXE-R02` dbt build schedules nodes in dependency order so every parent finishes before its children start.
- `EXE-R03` Selected nodes run in parallel on a thread pool whose size is bounded by the configured threads value.
- `EXE-R04` When a node finishes in error, fail or partial success, every downstream dependent node is marked skipped without being executed.
- `EXE-R05` A run is considered successful only when no node ends in error, fail, runtime error, partial success or skipped; warn results do not fail the run.
- `EXE-R06` dbt retry reads the previous run_results.json and re-executes only nodes whose last status was error, fail, skipped, runtime error or partial success.
- `EXE-R07` With fail-fast enabled, the first node error stops scheduling new nodes and cancels remaining work.
- `EXE-R08` on-run-start hooks execute once before the node queue and on-run-end hooks once after it, inside the same invocation.
- `EXE-R09` Every executed node produces a result recording status, timing breakdown, thread id, adapter response, message and failure count.
- `EXE-R10` A seed task loads CSV rows into a warehouse table, replacing existing contents on full refresh and appending otherwise.
- `EXE-R11` A snapshot task reads configured strategies to detect changed rows and inserts or updates the snapshot table accordingly.
- `EXE-R12` A test task fails a node when its failing row count is greater than zero; a warn severity records warn instead of failing.
- `EXE-R13` dbt compile renders each selected node's executable SQL into target/compiled without running it against the warehouse.
- `EXE-R14` dbt retry reuses the flags of the original invocation, allowing only vars and threads to be overridden on the retry command line.
- `EXE-R15` Microbatch models execute in time-windowed batches; a partial batch failure yields partial success and per-batch detail is written to batch_results.json.

**Stories:**
- `EXE-UC01` [P1] Engineer runs a full dbt build and gets a pass or fail verdict (EXE-R01, EXE-R02, EXE-R05, EXE-R09)
  - Given selected models and tests, when dbt build runs, then parents complete before children and the run succeeds only with zero errors, fails or skips
  - Given one failing model, when the run finishes, then its dependents are skipped and run_results.json records each node status
- `EXE-UC02` [P1] Engineer retries only the nodes that failed in the previous run (EXE-R06, EXE-R14)
  - Given a run_results.json with two errors and five successes, when dbt retry runs, then only the two failed nodes execute
  - Given retry with --vars override, when the retried nodes compile, then the new vars apply
- `EXE-UC03` [P2] Engineer stops a long run early when something is wrong (EXE-R04, EXE-R07)
  - Given fail-fast enabled and an early node error, when the queue continues, then no new nodes are scheduled
  - Given a node error without fail-fast, when dependents are reached, then they are marked skipped
- `EXE-UC04` [P3] Engineer runs a microbatch model over a backfill window (EXE-R15)
  - Given a microbatch model with a lookback window, when it runs, then batches execute per window and partial failures report partial success

## artifacts (ART) - JSON artifacts written to the target directory — manifest, run results, catalog, freshness and batch results — used for retry, deferral and docs.
- **Artifact**: name, schema_version, path
- **FreshnessResult**: status, max_loaded_at, snapshotted_at, age, criteria
- `ART-R01` When write_json is enabled, dbt writes manifest.json into the target directory containing the full parsed manifest including nodes, sources, macros, exposures and metadata.
- `ART-R02` Every task run writes run_results.json with one result entry per executed node plus total elapsed time.
- `ART-R03` dbt docs generate writes catalog.json containing warehouse metadata such as column names, types and table statistics for documented nodes.
- `ART-R04` dbt source freshness writes sources.json recording per-source status, max loaded timestamp, snapshot time, age and the warn/error thresholds applied.
- `ART-R05` Microbatch model runs additionally write batch_results.json with per-batch status and timing detail.
- `ART-R06` Artifacts are serialized against versioned JSON schemas stored with dbt so different dbt versions can read compatible artifacts.
- `ART-R07` Repeated parses reuse a saved partial-parse file to avoid re-parsing unchanged project files.
- `ART-R08` State comparison and deferral read manifest.json and run_results.json from a configurable previous target/state directory.
- `ART-R09` The state:result selection method reads the previous run_results.json to select nodes by their last status such as error or success.
- `ART-R10` Catalog and docs generation require a live warehouse connection, unlike dbt parse which does not.
- `ART-R11` dbt docs generate additionally produces static HTML documentation under target/ alongside catalog.json.
- `ART-R12` Artifact files land under target/ by default, and the target path is configurable per project or invocation.

**Stories:**
- `ART-UC01` [P1] CI consumes run results to decide deployment and retry (ART-R02, ART-R06, ART-R09)
  - Given a finished dbt run, when CI reads target/run_results.json, then it finds per-node statuses and can select failed nodes for retry
- `ART-UC02` [P2] Engineer generates warehouse documentation (ART-R03, ART-R10, ART-R11)
  - Given a working warehouse connection, when dbt docs generate runs, then catalog.json and HTML docs are written under target/
- `ART-UC03` [P2] Engineer defers unselected nodes to production relations (ART-R01, ART-R08)
  - Given a production manifest in a state directory, when a run uses defer, then unbuilt nodes resolve to the production manifest's relations

## Non-functional
- `NF01` Parsing and manifest building must finish before execution and must be repeatable for the same project and dependencies.
- `NF02` Node execution is parallelized across a thread pool bounded by the configured threads count.
- `NF03` Every execution writes run_results.json and, when write_json is on, manifest.json to the target directory.
- `NF04` Artifacts (manifest, run_results, catalog) are versioned JSON schemas so older dbt versions can still read them.
- `NF05` dbt emits structured events and logs during parsing and execution rather than only plain text output.

## Assumptions (assumed, not confirmed)
- `A01` Assumed the spec covers dbt Core 1.x (Python engine); the newer Rust Fusion engine is out of scope.
- `A02` Assumed adapter-specific behaviors (materializations on a given warehouse) are out of scope; only adapter-facing contracts are described.
- `A03` Assumed multi-user collaboration and scheduling are handled by external orchestrators, not dbt itself.
- `A04` Assumed warehouse credentials live in profiles.yml outside the project repository and are never committed.

## Constraints
- **team**: na: community-maintained open-source project stewarded by dbt Labs and contributors
- **deadline**: na: no fixed deadline; releases follow the upstream maintainers
- **budget_monthly**: na: open-source CLI; users bring their own warehouse
- **infra_allowed**: ['python', 'jinja2', 'agate', 'dbt-adapters', 'any-sql-warehouse']
- **infra_forbidden**: ['kafka', 'service-mesh']

## Technical plan
- **language**: Python CLI (dbt Core) invoked per command: parse, run, test, build, seed, snapshot, docs generate
- **templating**: Jinja2 for model SQL and YAML rendering
- **data_processing**: agate for seed/CSV handling
- **warehouse_access**: dbt-adapters protocol implemented per warehouse (Postgres, Snowflake, BigQuery, etc.)
- **artifacts**: Versioned JSON schemas written under target/ (manifest.json, run_results.json, catalog.json, sources.json)
- `D01` Everything is manifest-first: parse resolves refs, sources and configs into a dependency graph before any execution
  - because: NF01 requires repeatable parsing; MAN-R08 and MAN-R09 make depends_on edges and cycle rejection parse-time concerns
  - rejected: Interpreting refs at execution time per node
  - accepted_loss: Parse cost is paid on every invocation even for narrow selections
  - revisit_when: Partial-parse coverage proves insufficient for very large projects
- `D02` Warehouse access goes through the dbt-adapters protocol so core never imports a vendor driver
  - because: The adapter_maintainer user role and EXE rules require swappable connections, materializations and relation handling
  - rejected: Core implementing per-warehouse SQL directly
  - accepted_loss: Adapter capability differences leak into core conditionals
  - revisit_when: Adapter API churn forces frequent core releases
- `D03` Artifacts are versioned JSON contracts written to target/, readable by older dbt versions
  - because: NF03 and NF04 make manifest.json, run_results.json, catalog.json and sources.json the integration surface for CI, deferral and docs
  - rejected: Binary or undocumented serialization formats
  - accepted_loss: Every artifact schema change must maintain backward-compatible readers
  - revisit_when: Artifact consumers need streaming or incremental formats
- `D04` One selector syntax (name, graph operators, method:value, state:, unions and exclusions) feeds every command
  - because: SEL-R01 to SEL-R12 unify selection across run, test, build, retry and docs
  - rejected: Per-command selection dialects
  - accepted_loss: The selector grammar is dense and hard to extend without breaking parses
  - revisit_when: Selector complexity outgrows the current grammar
- `D05` Node execution uses a thread pool bounded by the configured threads count with fail-fast and dependency-ordered scheduling
  - because: NF02 bounds parallelism; EXE-R02, EXE-R04 and EXE-R07 define ordering, skip propagation and fail-fast
  - rejected: Unbounded async execution or one-thread-per-node
  - accepted_loss: Parallelism is capped by threads even when the warehouse could take more
  - revisit_when: Warehouse-side concurrency limits make thread tuning the bottleneck

## Data model
- **Artifact**: name, schema_version, path
- **FreshnessResult**: status, max_loaded_at, snapshotted_at, age, criteria
- **ExecutionResult**: results, elapsed_time
  - results -> NodeResult (one-to-many)
- **NodeResult**: node, status, timing, thread_id, execution_time, adapter_response, message, failures
  - node -> Node (many-to-one)
- **RunStatus**: success, error, fail, warn, skipped, partial_success, no_op
- **BatchResult**: batch_results
  - batch_results -> NodeResult (one-to-many)
- **Project**: name, version, profile, model_paths, macro_paths, seed_paths, snapshot_paths, test_paths
- **Node**: unique_id, resource_type, name, package_name, path, raw_code, config, depends_on, refs, sources, metrics, disabled
  - depends_on -> Node (many-to-many)
  - sources -> Source (many-to-many)
  - refs -> Node (many-to-many)
- **Source**: unique_id, source_name, name, loader, loaded_at_field, freshness, quoting
- **Exposure**: unique_id, name, type, owner, depends_on
  - depends_on -> Node (many-to-many)
- **Manifest**: nodes, sources, macros, docs, exposures, metrics, semantic_models, saved_queries, disabled, metadata
  - nodes -> Node (one-to-many)
  - sources -> Source (one-to-many)
  - exposures -> Exposure (one-to-many)
- **SelectionSpec**: raw_selector, method, value, parents_depth, children_depth, childrens_parents
- **NodeSelector**: selected_uids, excluded_uids, indirect_selection
  - selected_uids -> Node (many-to-many)
- **IndirectSelection**: mode

## Contracts
- Contract `manifest-parse` [job] manifest -> selection -> execution (MAN-R08, MAN-R09, MAN-R11, MAN-R12)
  - idempotency: Parsing the same project and dependencies yields the same manifest (NF01, MAN-R12)
  - on_failure: Parse errors (cycles, bad refs) abort before execution; partial-parse cache is only reused on clean state (MAN-R09, ART-R07)
- Contract `selection-resolution` [job] selection -> execution (SEL-R01, SEL-R05, SEL-R06, SEL-R08, SEL-R10, SEL-R11)
  - idempotency: Selection operates on the parsed manifest; unselected nodes are never queued (SEL-R10)
  - on_failure: Empty or invalid selectors warn or error per command rather than silently running nothing (SEL-R11)
- Contract `warehouse-execution` [job] execution -> Data Warehouse (EXE-R02, EXE-R03, EXE-R04, EXE-R05, EXE-R06, EXE-R07, EXE-R09)
  - idempotency: Node results record per-node status so retry re-executes only failed nodes (EXE-R06, EXE-R09)
  - on_failure: Node errors skip downstream dependents; run fails only when required nodes exhaust retries (EXE-R04, EXE-R05, EXE-R07)
- Contract `artifact-publication` [job] artifacts -> CI Systems -> BI tools consuming catalog.json (ART-R01, ART-R02, ART-R03, ART-R04, ART-R05, ART-R06, ART-R10, ART-R12)
  - idempotency: Artifacts are rewritten deterministically per run; readers pin schema_version (ART-R06, NF04)
  - on_failure: Artifact write failures surface as task errors; catalog/docs require a live warehouse connection (ART-R10)
- Contract `dependency-install` [job] manifest -> Package Registry (hub.getdbt.com) (MAN-R11, MAN-R12)
  - idempotency: dbt deps installs declared packages before parse; repeated installs converge on packages.yml pins (MAN-R11)
  - on_failure: Dependency resolution failure aborts before parsing; no partial manifest is produced

---
Gate status: OK
