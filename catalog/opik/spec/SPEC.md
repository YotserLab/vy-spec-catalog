# Spec (generated; do not edit)

**LLM observability and evaluation platform that ingests traces and spans per workspace and manages datasets, experiments and prompt versions.**  (size L)

**Users:** sdk_developer: Engineer who instruments an LLM application and sends traces, spans, feedback scores, dataset items and experiment results through the API or SDKs; workspace_member: Person who browses, annotates and evaluates traces, datasets, experiments and prompts inside a workspace; workspace_admin: Person who configures workspace settings, AI provider keys, retention rules and permissions; platform_operator: Person who deploys and operates the self-hosted backend and its storage dependencies

**Scope:** workspace context resolution and per-resource permission checks on private API endpoints; project lifecycle, auto-creation by name and per-project metrics aggregation; trace and span ingestion (single and batch), updates, deletion, search and feedback scores; dataset items, streaming writes and versioned snapshots with tags, diff and restore; experiment lifecycle (running to terminal states), experiment items and dataset version linking; prompt templates, immutable versions with commit ids, environments and restore; workspace configurations, retention rules and ingestion rate/usage limits

**Out of scope:** React frontend behavior, dashboards rendering and browser UX; Python and TypeScript SDK internals beyond the API contract they consume; Comet platform cloud authentication, organization billing and multi-org management; Guardrails backend application, optimizer runs and generative UI engine internals; LLM provider integrations used by online evaluators and chat-completion proxying; OpenTelemetry collector deployment and protocol mapping details

## workspaces (WSP) - Workspace context, per-resource permission checks, workspace configurations, retention rules and ingestion usage limits that isolate tenant data.
- **Workspace**: id, name, configurations
- **WorkspaceUserPermission**: permission_name, granted_actions
- **RetentionRule**: id, scope, retention_period, active, created_at
- States RetentionRule: active -> inactive
- `WSP-R01` Every private API request resolves a workspace context from the caller credentials, and all queries and writes are bound to that workspace id.
- `WSP-R02` Each endpoint declares the workspace permissions it requires and rejects callers lacking them with a forbidden error before executing.
- `WSP-R03` Permissions are fine-grained per-resource actions such as project_create, dataset_edit, prompt_delete, trace_delete and trace_span_thread_log.
- `WSP-R04` Reading or changing workspace-level configurations requires the workspace_settings_configure permission.
- `WSP-R05` Creating a retention rule for a scope automatically deactivates the previously active rule covering the same scope.
- `WSP-R06` Retention rules can be listed for the caller workspace and default to showing only active rules unless inactive ones are requested.
- `WSP-R07` Deleting a project publishes deletion events that asynchronously remove its traces, spans and related analytics data.
- `WSP-R08` Trace and span ingestion endpoints count against per-workspace usage quotas in addition to request rate limits.
- `WSP-R09` Usage and metrics endpoints that expose stored content require the original_data_view permission, separate from plain data viewing.
- `WSP-R10` Workspace isolation applies to every Redis key and shared queue so one workspace cannot read or affect another workspace's data.

**Stories:**
- `WSP-UC01` [P1] SDK developer logs a trace into their workspace (WSP-R01, WSP-R02, WSP-R03, WSP-R08)
  - Given valid credentials for workspace W, when a span is posted, then it is stored under W and counted against W's usage quota
  - Given a token without trace_span_thread_log permission, when a span is posted, then the request is rejected with forbidden
- `WSP-UC02` [P1] Workspace admin replaces the data retention policy (WSP-R05, WSP-R04)
  - Given an active retention rule for project scope, when a new rule for the same scope is created, then the old rule becomes inactive
  - Given a member without workspace_settings_configure, when they call the configuration endpoint, then the request is rejected
- `WSP-UC03` [P2] Operator audits cross-workspace isolation of shared caches (WSP-R01, WSP-R10)
  - Given cached state for workspace A, when workspace B issues the same logical request, then B never receives A's cached data

## projects (PRJ) - Project entity lifecycle inside a workspace, auto-creation by name on first write and aggregate metrics over observability data.
- **Project**: id, workspace_id, name, description, created_at, last_updated_at
- States Project: active -> deleted
- `PRJ-R01` A project name is required, must not be blank and cannot exceed the configured maximum length.
- `PRJ-R02` Project names are unique within a workspace; creating a duplicate name fails.
- `PRJ-R03` Writing observability data or an experiment with a project_name that does not exist auto-creates the project in the caller's workspace.
- `PRJ-R04` When both project_id and project_name are provided, project_id takes precedence and project_name is ignored.
- `PRJ-R05` A project can be updated (name, description) and deleted; deletion cascades to its traces, spans and related data asynchronously.
- `PRJ-R06` Projects can be retrieved, listed with filters and bulk-deleted by id list within the caller's workspace.
- `PRJ-R07` A project exposes aggregate metrics including trace and span counts, feedback score names, token usage names and cost summaries.
- `PRJ-R08` Project-scoped queries always filter by the owning workspace; a project id from another workspace is not visible.

**Stories:**
- `PRJ-UC01` [P1] SDK developer logs data to a project by name without pre-creating it (PRJ-R03, PRJ-R04, PRJ-R01)
  - Given no project named payments in workspace W, when a trace is logged with project_name payments, then a project payments is created in W and the trace is attached
  - Given project_id P and project_name other, when data is logged, then it lands in P and other is ignored
- `PRJ-UC02` [P1] Workspace member inspects project health metrics (PRJ-R07, PRJ-R08)
  - Given a project with traces, when its metrics endpoint is called, then trace counts, feedback names and token usage names are returned
  - Given a project id owned by another workspace, when fetched, then it is not found
- `PRJ-UC03` [P2] Member renames and later deletes a project (PRJ-R05, PRJ-R02)
  - Given project old-name, when renamed to taken-name, then the update fails on the uniqueness constraint
  - Given a project marked for deletion, when deletion events are processed, then its traces and spans are removed asynchronously

## observability (OBS) - Trace and span ingestion, updates, search, feedback scores, comments, token usage and cost tracking for LLM application observability.
- **Trace**: id, project_id, workspace_id, name, start_time, end_time, metadata, feedback_scores, token_usage, cost
- **Span**: id, trace_id, parent_span_id, project_id, name, type, input, output, metadata
- **FeedbackScore**: id, name, value, category, source, entity_type, entity_id
- States Trace: created -> updated -> deleted
- States Span: created -> updated -> deleted
- `OBS-R01` A trace groups spans that share the same client-provided traceId string within a project.
- `OBS-R02` A span references an optional parent span; a span without parentSpanId is treated as a root span of its trace.
- `OBS-R03` Creating a single span returns 201 with a Location header; posting a span whose id already exists returns 409 conflict.
- `OBS-R04` Batch span ingestion accepts a list of spans and returns 204 without per-item results; partial failures are not reported per span.
- `OBS-R05` Writing a trace or span with a project_name that does not exist auto-creates the project in the caller's workspace.
- `OBS-R06` Updates to traces and spans are partial: only the fields present in the request change, and batch update applies per id.
- `OBS-R07` Deleting a trace removes the trace and its spans; deleting a span removes only that span.
- `OBS-R08` Feedback scores can attach to a trace, span, experiment or thread and carry a name, a value, an optional category and a source.
- `OBS-R09` Score values are either numerical or categorical; categorical scores must match a category defined for that score name.
- `OBS-R10` Trace and span search filters by project, time range, name, metadata fields and feedback scores with paginated results.
- `OBS-R11` Token usage per model and cost per trace or span are derived from model price tables and stored for workspace and project aggregation.
- `OBS-R12` Comments can be added to traces and edited or deleted by authorized workspace members.
- `OBS-R13` Ingested content may be redacted at read time for callers lacking the original_data_view permission.

**Stories:**
- `OBS-UC01` [P1] SDK developer logs an LLM call as a trace with spans (OBS-R01, OBS-R02, OBS-R03, OBS-R04, OBS-R05)
  - Given project payments, when a trace and two child spans are posted, then the spans group under one trace ordered by parent links
  - Given a batch of spans posted to /batch, when it succeeds, then the response is 204 and all spans are stored
  - Given an existing span id, when the same id is posted again as single create, then the response is 409
- `OBS-UC02` [P1] Member annotates a trace with feedback scores (OBS-R08, OBS-R09)
  - Given a trace, when a numerical score helpful=1 is added, then it is stored against the trace and visible in search filters
  - Given a categorical score with an undefined category, when added, then the request is rejected
- `OBS-UC03` [P2] Member reviews and cleans observability data (OBS-R06, OBS-R07, OBS-R10, OBS-R12)
  - Given a trace with wrong output, when patched with new output, then only output changes and other fields stay
  - Given a bad trace, when deleted, then the trace and its spans no longer appear in search
- `OBS-UC04` [P2] Workspace aggregates spend from logged token usage (OBS-R11)
  - Given traces with token usage for a known model, when cost summaries are requested, then costs are computed from the model price table

## datasets (DAT) - Datasets of structured items inside projects, versioned snapshots with tags, diff statistics and restore-by-copy.
- **Dataset**: id, project_id, name, description, type
- **DatasetItem**: id, dataset_id, data, source, metadata
- **DatasetVersion**: id, dataset_id, version_hash, version_name, is_latest, tags, items_total, items_added, items_modified, items_deleted
- States DatasetVersion: created -> latest -> superseded
- `DAT-R01` A dataset belongs to a project and holds items whose data field is a required non-empty map of arbitrary JSON values.
- `DAT-R02` Dataset items are created through streaming or batch endpoints with server-assigned UUIDs; item ids are not client-chosen.
- `DAT-R03` Dataset items can be imported from existing traces or spans of the same project, keeping a reference to their source.
- `DAT-R04` Item writes on the latest version produce a new dataset version computed as a delta; the newest version is the only one flagged is_latest.
- `DAT-R05` Each dataset version has a sequential version name in the format v1, v2, ... and a short commit-style hash used as its public reference.
- `DAT-R06` A version records items added, modified and deleted relative to its base version and supports tags for named references.
- `DAT-R07` Restoring a version copies its items into a brand-new latest version instead of mutating history; restoring the current latest returns it unchanged.
- `DAT-R08` A diff endpoint compares two versions and reports added, modified, deleted and unchanged item counts based on content hashes.
- `DAT-R09` Deleting a dataset removes its items and all its versions.
- `DAT-R10` Dataset versions can be retrieved by hash, by version name, by tag or by id list in batch.

**Stories:**
- `DAT-UC01` [P1] Developer builds a golden dataset for an LLM feature (DAT-R01, DAT-R02, DAT-R03)
  - Given dataset evals, when items are streamed in, then each item is stored with a server UUID and required data map
  - Given traces in the project, when items-from-traces is called, then dataset items are created referencing those traces
- `DAT-UC02` [P1] Member versions and restores dataset content (DAT-R04, DAT-R05, DAT-R06, DAT-R07)
  - Given latest version v3, when items are edited and a new version is created, then v4 becomes latest with diff counts vs v3
  - Given v2 is not latest, when restored, then a new version copying v2 items becomes latest and v3 remains in history
- `DAT-UC03` [P2] Member compares two dataset versions before an experiment (DAT-R08, DAT-R10)
  - Given versions v2 and v4, when diff is requested, then added, modified, deleted and unchanged counts are returned

## experiments (EXP) - Experiment runs that evaluate a dataset version inside a project, producing experiment items with scores until a terminal state.
- **Experiment**: id, project_id, dataset_id, dataset_version_id, name, status, metadata, finished_at
- **ExperimentItem**: id, experiment_id, dataset_item_id, inputs, outputs, feedback_scores
- States Experiment: running -> completed | cancelled | failed
- `EXP-R01` An experiment belongs to a project and optionally links a dataset version; when omitted it links the latest version of the named dataset.
- `EXP-R02` An experiment created with a project_name that does not exist auto-creates the project, while project_id takes precedence when both are given.
- `EXP-R03` Experiment status starts as running and can only reach the terminal states completed, cancelled or failed; terminal states do not transition back.
- `EXP-R04` Finishing a set of experiments marks running ones completed and emits alert events for downstream consumers.
- `EXP-R05` Cancelling a running experiment stops it and records the cancelled terminal state.
- `EXP-R06` Experiment items are produced while the experiment runs; each item references a dataset item and stores inputs, outputs and feedback scores.
- `EXP-R07` Experiment items support batch creation, streaming retrieval, individual fetch and bulk deletion.
- `EXP-R08` Feedback scores on experiment items use the same numerical/categorical model as trace and span scores.
- `EXP-R09` Experiments can be searched and grouped with aggregations over their items' scores for comparison views.
- `EXP-R10` Deleting an experiment removes the experiment and its items.

**Stories:**
- `EXP-UC01` [P1] Developer runs an experiment over a dataset version (EXP-R01, EXP-R02, EXP-R03)
  - Given dataset evals with latest version v5, when an experiment names the dataset without a version, then it links v5
  - Given a running experiment, when items are logged and finish is called, then status becomes completed and finished_at is set
- `EXP-UC02` [P1] Member aborts a stuck experiment (EXP-R05, EXP-R03)
  - Given a running experiment, when cancel is called, then status becomes cancelled and no further transition is allowed
- `EXP-UC03` [P2] Member compares experiment results side by side (EXP-R06, EXP-R08, EXP-R09)
  - Given two finished experiments on the same dataset, when grouped aggregations are requested, then score averages per experiment are returned

## prompts (PRM) - Prompt templates with immutable versions identified by commit ids, environment links and restore-by-new-version semantics.
- **Prompt**: id, project_id, name, type, description
- **PromptVersion**: id, prompt_id, version_number, commit, template, environments, change_description, tags
- States Prompt: created -> updated -> deleted
- `PRM-R01` A prompt belongs to a project and has a name and a type; prompt names are unique within the project.
- `PRM-R02` Every prompt edit creates a new immutable version with a sequential version number in the format v1, v2, ... and a short commit id.
- `PRM-R03` A caller may supply a commit id at version creation; it must be exactly 8 alphanumeric characters and unique, otherwise a commit is generated.
- `PRM-R04` A prompt version can be linked to named environments; resolving a prompt by environment returns the version linked to it.
- `PRM-R05` Retrieving a prompt version accepts a version number (v<N>), a commit id or an environment name as reference.
- `PRM-R06` Restoring an old version creates a new latest version copying its template instead of mutating history.
- `PRM-R07` Prompt versions can be batch-retrieved by id list or by commit list.
- `PRM-R08` Deleting a prompt removes the prompt and all of its versions.
- `PRM-R09` Version updates can set change descriptions and tags for traceability.

**Stories:**
- `PRM-UC01` [P1] Developer versions a production prompt (PRM-R01, PRM-R02, PRM-R03)
  - Given prompt support-reply, when a new template is saved, then version v2 is created with an 8-char commit and v1 remains unchanged
  - Given a supplied commit 'Ab12Cd34', when it collides with an existing version, then creation fails or regenerates per uniqueness rules
- `PRM-UC02` [P1] Application resolves the production prompt at runtime (PRM-R04, PRM-R05)
  - Given version v3 linked to environment production, when the prompt is fetched with environment production, then v3's template is returned
- `PRM-UC03` [P2] Member rolls back a bad prompt change (PRM-R06, PRM-R02)
  - Given v5 introduced a regression, when v3 is restored, then a new version with v3's content becomes latest and history is preserved

## Non-functional
- `NF01` Trace and span payloads are stored in a columnar analytics database while entity metadata lives in a relational database, so list queries are served by the analytical store.
- `NF02` Trace and span ingestion endpoints are rate-limited per workspace and also count against workspace usage quotas.
- `NF03` Dataset version writes for the same dataset are serialized by a per-dataset lock so concurrent item writes cannot race the latest-version flip.
- `NF04` Every private API operation verifies the caller's workspace context and required permission before touching data.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream comet-ml/opik at commit 4889cd9e22a97f657260bd7607373e7eeb285940 on branch main.
- `A02` Coverage targets the Java backend private API (v1/private) plus its domain services; SDK-side batching and retry behavior is out of scope.
- `A03` Authentication token issuance and validation are delegated to the Comet platform credential layer; only the workspace permission model enforced downstream is specified.
- `A04` Guardrails, optimizer and generative UI subsystems exist in the monorepo but are excluded from this extraction.

## Constraints
- **infra_allowed**: ['self-hosted relational database for entity metadata', 'self-hosted columnar analytics database for traces and spans', 'self-hosted cache and queue infrastructure for async processing']
- **infra_forbidden**: ['mandatory dependency on a hosted SaaS control plane for core ingest and query paths', "single shared quota pool that lets one workspace exhaust another workspace's ingestion budget"]

## Technical plan
- **backend api**: FastAPI (Python) REST services
- **frontend**: React + TypeScript SPA
- **trace/span analytics store**: ClickHouse columnar database
- **entity metadata store**: relational database (SQLAlchemy)
- **async processing**: Redis-backed queues and cache
- **llm integrations**: provider SDK adapters for OpenAI/Anthropic-style APIs
- `D01` Split storage: ClickHouse for high-volume traces/spans, relational DB for projects/datasets/prompts metadata
  - because: Trace volume is orders of magnitude higher than metadata; columnar scans beat row stores for observability queries (constraints.infra_allowed names a columnar analytics database)
  - rejected: Single relational store for everything — cannot serve trace search latency at ingestion scale
  - accepted_loss: Two stores to operate and keep consistent at the project boundary
  - revisit_when: Trace volume drops or ClickHouse operational cost becomes prohibitive
- `D02` SDK-first ingestion over HTTP batch endpoints with server-side validation
  - because: Client SDKs (Python/TS) must log traces without a control plane dependency; constraints.infra_forbidden bans a mandatory hosted control plane
  - rejected: gRPC-only or broker-mediated ingest — adds client complexity for no cataloged benefit
  - accepted_loss: HTTP batching limits per-request throughput vs streaming protocols
  - revisit_when: Ingest SLOs require lower latency or higher throughput
- `D03` Versioned prompts as immutable commits resolved by environment at runtime
  - because: Prompt rollback and A/B resolution need immutable history per PRM rules
  - rejected: Mutable prompt text with audit log — cannot reproduce past experiment inputs
  - accepted_loss: Storage grows with every prompt version
  - revisit_when: Prompt churn makes storage cost matter

## Data model
- **Dataset**: id: uuid, project_id: uuid, name: number, description: string, type: string
  - project_id -> Project (many-to-one)
  - dataset_id -> DatasetItem (one-to-many)
  - dataset_id -> DatasetVersion (one-to-many)
  - dataset_id -> Experiment (one-to-many)
- **DatasetItem**: id: uuid, dataset_id: uuid, data: json, source: string, metadata: json
  - dataset_id -> Dataset (many-to-one)
  - dataset_item_id -> ExperimentItem (one-to-many)
- **DatasetVersion**: id: uuid, dataset_id: uuid, version_hash: string, version_name: number, is_latest: bool, tags: json, items_total: number, items_added: number, items_modified: number, items_deleted: number
  - dataset_id -> Dataset (many-to-one)
  - dataset_version_id -> Experiment (one-to-many)
- **Experiment**: id: uuid, project_id: uuid, dataset_id: uuid, dataset_version_id: uuid, name: number, status: string, metadata: json, finished_at: timestamp
  - project_id -> Project (many-to-one)
  - dataset_id -> Dataset (many-to-one)
  - dataset_version_id -> DatasetVersion (many-to-one)
  - experiment_id -> ExperimentItem (one-to-many)
- **ExperimentItem**: id: uuid, experiment_id: uuid, dataset_item_id: uuid, inputs: json, outputs: json, feedback_scores: number
  - experiment_id -> Experiment (many-to-one)
  - dataset_item_id -> DatasetItem (many-to-one)
- **Trace**: id: uuid, project_id: uuid, workspace_id: uuid, name: number, start_time: timestamp, end_time: timestamp, metadata: json, feedback_scores: number, token_usage: number, cost: number
  - project_id -> Project (many-to-one)
  - workspace_id -> Workspace (many-to-one)
  - trace_id -> Span (one-to-many)
- **Span**: id: uuid, trace_id: uuid, parent_span_id: uuid, project_id: uuid, name: number, type: string, input: json, output: json, metadata: json
  - trace_id -> Trace (many-to-one)
  - project_id -> Project (many-to-one)
- **FeedbackScore**: id: uuid, name: number, value: json, category: string, source: string, entity_type: string, entity_id: uuid
- **Project**: id: uuid, workspace_id: uuid, name: number, description: string, created_at: timestamp, last_updated_at: timestamp
  - project_id -> Dataset (one-to-many)
  - project_id -> Experiment (one-to-many)
  - project_id -> Trace (one-to-many)
  - project_id -> Span (one-to-many)
  - workspace_id -> Workspace (many-to-one)
  - project_id -> Prompt (one-to-many)
- **Prompt**: id: uuid, project_id: uuid, name: number, type: string, description: string
  - project_id -> Project (many-to-one)
  - prompt_id -> PromptVersion (one-to-many)
- **PromptVersion**: id: uuid, prompt_id: uuid, version_number: number, commit: number, template: json, environments: number, change_description: string, tags: json
  - prompt_id -> Prompt (many-to-one)
- **Workspace**: id: uuid, name: number, configurations: string
  - workspace_id -> Trace (one-to-many)
  - workspace_id -> Project (one-to-many)
- **WorkspaceUserPermission**: permission_name: number, granted_actions: string
- **RetentionRule**: id: uuid, scope: string, retention_period: number, active: bool, created_at: timestamp

## Contracts
- Contract `sdk_trace_ingest` [http] ['opik-client-sdk'] -> observability (OBS-R01, OBS-R02, OBS-R03)
  - idempotency: batch id dedup per OBS rules
- Contract `sdk_dataset_write` [http] ['opik-client-sdk'] -> datasets (DAT-R01, DAT-R02, DAT-R03)
  - idempotency: upsert by item id
- Contract `experiment_run` [job] ['experiments'] -> observability -> datasets (EXP-R01, EXP-R02, EXP-R05)
  - idempotency: experiment id + dataset version hash
  - on_failure: mark experiment failed, keep partial items, allow retry/abort per EXP rules
- Contract `prompt_resolve` [http] ['prompts'] -> application-runtime (PRM-R02, PRM-R05, PRM-R07)
  - idempotency: read-only resolve by name+environment
- Contract `ui_api` [http] ['projects', 'workspaces', 'datasets', 'experiments', 'prompts', 'observability'] -> opik-ui -> api-clients (PRJ-R03, WSP-R05, DAT-R06, EXP-R08, PRM-R08, OBS-R11)
  - idempotency: na: read-mostly CRUD with version checks

---
Gate status: OK
