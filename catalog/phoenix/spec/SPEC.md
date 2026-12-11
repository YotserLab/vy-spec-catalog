# Spec (generated; do not edit)

**Self-hostable LLM observability and evaluation platform: OpenTelemetry traces, sessions, datasets, experiments, evaluators, prompts and a model playground.**  (size L)

**Users:** admin: Deployment administrator with ADMIN role managing users, secrets, settings and retention; member: Authenticated MEMBER who creates datasets, experiments, prompts, evaluators and annotations; viewer: Authenticated VIEWER with read-only access to traces, datasets and experiments; api_client: External application calling the REST v1, GraphQL or OTLP endpoints with an API key; instrumented_app: Application or SDK exporting OpenTelemetry traces to Phoenix; experiment_runner: In-process daemon that claims and executes experiment jobs; system: Built-in SYSTEM principal used by PHOENIX_ADMIN_SECRET bearer tokens and internal jobs

**Scope:** local/OAuth2/LDAP/API-key authentication with SYSTEM, ADMIN, MEMBER and VIEWER roles; projects as the top-level data container with per-project trace retention policies; trace and span ingestion via OTLP and REST, session grouping, span attributes and costs; human and automated annotations on spans, traces, documents and sessions; datasets with versions, examples, revisions and splits; experiments pinned to dataset versions with repetitions, runs and job lifecycle; LLM, code and built-in evaluators producing annotations on experiment runs; prompt management with versions, labels and tags; generative model registry, token pricing, cost computation, secrets and custom providers; agent sessions, MCP server access and the chat-completions playground proxy

**Out of scope:** Frontend React component internals beyond the served GraphQL/REST contracts; Arize AX / cloud offering specifics; this spec covers the open-source server; Sandbox provider implementations for code evaluators beyond the config contract; Generated OpenAPI/GraphQL schema details beyond endpoint behavior

## access (ACC) - Users, roles, authentication methods (local, OAuth2, LDAP, API keys, admin secret) and projects.
- **User**: id, username, email, password_hash, password_salt, user_role_id, reset_password
- **UserRole**: id, name
- **ApiKey**: id, user_id, name, token_hash, scopes, audience, expires_at
- **Project**: id, name, description, trace_retention_policy_id
- **Secret**: key, value, user_id
- States ApiKey: active -> expired | deleted
- States User: active -> password-reset-pending -> active
- `ACC-R01` User roles are SYSTEM, ADMIN, MEMBER and VIEWER stored in user_roles; GraphQL mutations require permission classes such as IsNotReadOnly and IsNotViewer.
- `ACC-R02` Passwords are hashed with PBKDF2-HMAC-SHA256 plus a per-user salt; a password reset flow issues tokens stored in password_reset_tokens.
- `ACC-R03` Authentication supports local basic auth, OAuth2 (including a built-in authorization server with clients, grants, codes and refresh tokens), LDAP and bearer API keys; PHOENIX_ADMIN_SECRET authenticates as the SYSTEM user.
- `ACC-R04` API keys belong to a user, store only a token_hash, and may carry optional scopes, audience and expires_at; expired keys are rejected.
- `ACC-R05` Project names are unique; every trace, session, dataset, experiment, prompt, evaluator and annotation is scoped to a project.
- `ACC-R06` When PHOENIX_ENABLE_AUTH is disabled, requests run without authentication checks as an admin-equivalent principal.
- `ACC-R07` Secrets (model provider keys, credentials) are stored Fernet-encrypted in the secrets table keyed by name; writes of unencrypted values are rejected.
- `ACC-R08` A project optionally links a ProjectTraceRetentionPolicy that deletes old traces on a cron schedule.

**Stories:**
- `ACC-UC01` [P1] Admin creates a user and API key for an integration (ACC-R01, ACC-R03, ACC-R04)
  - Given an admin session, when a MEMBER user is created, then the user can log in and mutate non-admin resources
  - Given an API key with an expiry, when it expires, then requests with it are rejected
- `ACC-UC02` [P1] Service account sends OTLP spans with an API key (ACC-R04, ACC-R05, ACC-R06)
  - Given a valid API key, when spans are posted for project 'prod', then they are stored under that project
  - Given auth disabled, when any request arrives, then it is treated as admin

## traces (TRC) - Trace and span ingestion (OTLP and REST), span attributes, session grouping, search and deletion.
- **Trace**: id, trace_id, project_rowid, project_session_rowid, start_time, end_time, latency_ms
- **Span**: id, span_id, trace_rowid, parent_id, name, span_kind, start_time, end_time, attributes, events, status_code, status_message, token counts
- **ProjectSession**: id, session_id, project_id, start_time, end_time
- **SpanCost**: id, span_rowid, trace_rowid, model_id, total_cost, total_tokens
- States Trace: ingested -> searchable -> deleted by retention or API
- States ProjectSession: created -> aggregated -> deleted (cascades to traces)
- `TRC-R01` Traces are unique by trace_id and belong to a project; a trace derives from its spans' time range and links to a project session when session attributes are present.
- `TRC-R02` Spans carry span_id unique per database (conflicts ignored on SQLite), parent_id, name, span_kind, start/end times, attributes dict, events list and status_code restricted to OK, ERROR or UNSET.
- `TRC-R03` OTLP spans are accepted at the telemetry endpoint and normalized into Phoenix span attributes; REST endpoints also accept span creation directly.
- `TRC-R04` Session identity comes from span attributes (session.id); ProjectSession rows are unique by session_id per deployment and group that session's traces.
- `TRC-R05` LLM-relevant attributes include model name, token counts (prompt/completion), input/output values with mime types, user id, metadata and retrieval documents; cumulative token counts roll up to the trace.
- `TRC-R06` Span kinds follow OpenInference conventions (LLM, TOOL, RETRIEVER, EMBEDDING, AGENT, CHAIN) inferred from OTLP attributes during conversion.
- `TRC-R07` Span search supports filters on attributes, time range, status and sort fields with cursor-based pagination; a deprecated unpaginated list endpoint remains for compatibility.
- `TRC-R08` Deleting a span or trace removes it and cascades to its annotations, costs and experiment run links; session deletion cascades to its traces.
- `TRC-R09` SpanCost rows are computed per span from the generative model registry and token prices, storing prompt/completion cost and token detail rows.

**Stories:**
- `TRC-UC01` [P1] Instrumented app exports an OTLP trace (TRC-R01, TRC-R02, TRC-R03, TRC-R06)
  - Given OTLP spans with session.id, when exported, then a trace and project session are created and searchable
  - Given duplicate span_id on re-export, when inserted on SQLite, then the conflict is ignored
- `TRC-UC02` [P1] User searches spans by attribute filter (TRC-R05, TRC-R07)
  - Given spans with user.id attribute, when filtered by that user, then matching spans are returned with a next cursor
- `TRC-UC03` [P2] Costs are computed for LLM spans (TRC-R09)
  - Given a span with model name and token counts, when costs are computed, then SpanCost rows record prompt and completion cost

## annotations (ANN) - Human and automated annotations on spans, traces, retrieved documents and project sessions, plus reusable annotation configs.
- **SpanAnnotation**: id, span_rowid, name, label, score, explanation, annotator_kind, identifier, source
- **TraceAnnotation**: id, trace_rowid, name, label, score, explanation, annotator_kind, identifier, source
- **DocumentAnnotation**: id, span_rowid, document_position, name, label, score, explanation
- **ProjectSessionAnnotation**: id, project_session_id, name, label, score, explanation
- **ExperimentRunAnnotation**: id, experiment_run_id, name, annotator_kind, label, score, explanation
- **AnnotationConfig**: id, name, config
- **ProjectAnnotationConfig**: id, project_id, annotation_config_id
- `ANN-R01` Annotations attach to a span, trace, retrieved document position or project session and carry name, optional label, score, explanation, metadata, annotator_kind and source (API or APP).
- `ANN-R02` annotator_kind is one of LLM, CODE, HUMAN, DECISION or AGENT, distinguishing automated evaluator output from human feedback.
- `ANN-R03` Annotations are unique per (name, target row, identifier); the identifier distinguishes multiple annotators or runs writing the same metric.
- `ANN-R04` Document annotations additionally key on document_position, annotating individual retrieval documents inside a span.
- `ANN-R05` AnnotationConfig defines reusable annotation schemas; ProjectAnnotationConfig links configs to projects for consistent labeling.
- `ANN-R06` Experiment run annotations are unique per (experiment_run_id, name) and record the same fields plus error for failed evaluations.
- `ANN-R07` Annotation metrics can be aggregated per project for dashboard-style summaries of label and score distributions.

**Stories:**
- `ANN-UC01` [P1] Reviewer labels a span as correct or incorrect (ANN-R01, ANN-R02, ANN-R03)
  - Given a span, when a HUMAN annotation 'correctness' with label 'yes' is posted, then it is stored and visible on the span
  - Given an existing annotation with the same name and identifier, when posted again, then it is updated not duplicated
- `ANN-UC02` [P1] Evaluator writes LLM annotations on experiment runs (ANN-R02, ANN-R06)
  - Given an experiment run, when an LLM evaluator finishes, then an annotation with annotator_kind LLM and its score is attached

## datasets (DST) - Datasets with labels, versioned examples (input/output/metadata revisions) and splits.
- **Dataset**: id, name, description, metadata, user_id
- **DatasetLabel**: id, name, description, color
- **DatasetsDatasetLabel**: dataset_id, dataset_label_id
- **DatasetVersion**: id, dataset_id, description, metadata
- **DatasetExample**: id, dataset_id, span_rowid, external_id
- **DatasetExampleRevision**: id, dataset_example_id, dataset_version_id, input, output, metadata, content_hash, revision_kind
- **DatasetSplit**: id, name, description, color, metadata
- **DatasetSplitDatasetExample**: dataset_split_id, dataset_example_id
- States DatasetExampleRevision: CREATE -> PATCH -> DELETE (per dataset version)
- `DST-R01` Dataset names are globally unique; dataset labels are unique by name with a hex color and link to datasets many-to-many.
- `DST-R02` A dataset example is unique per (dataset_id, external_id) and may reference a source span via span_rowid.
- `DST-R03` Example content lives in DatasetExampleRevision rows keyed by dataset_version_id with revision_kind CREATE, PATCH or DELETE; a dataset version snapshots the dataset state.
- `DST-R04` Revisions store input, output and metadata dicts plus an optional content_hash for deduplication.
- `DST-R05` Dataset splits are named, colored subsets linking examples many-to-many; splits are unique by name.
- `DST-R06` Deleting a dataset cascades to its labels links, versions, examples, revisions and split memberships.
- `DST-R07` Example count is derived by summing CREATE (+1) and DELETE (-1) revisions, not stored.

**Stories:**
- `DST-UC01` [P1] Member builds a dataset from curated examples (DST-R01, DST-R02, DST-R03, DST-R04)
  - Given dataset 'qa', when an example with external_id 'ex-1' and input/output is added, then a CREATE revision exists under the dataset version
  - Given the same external_id again, when updated, then a PATCH revision is added rather than a duplicate example
- `DST-UC02` [P2] Member splits a dataset for evaluation subsets (DST-R05)
  - Given examples in a dataset, when assigned to split 'holdout', then the split lists them for experiment scoping

## experiments (EXP) - Experiments pinned to dataset versions, repetitions, runs, job lifecycle with claiming/heartbeat and execution logs.
- **Experiment**: id, dataset_id, dataset_version_id, name, repetitions, is_ephemeral, project_name
- **ExperimentDatasetSplit**: experiment_id, dataset_split_id
- **ExperimentDatasetExample**: experiment_id, dataset_example_id, dataset_example_revision_id
- **ExperimentRun**: id, experiment_id, dataset_example_id, repetition_number, trace_id, output, start_time, end_time, error
- **ExperimentJob**: id, type, status, claimed_at, claimed_by, cooldown_until, max_concurrency
- **ExperimentPromptTask**: id, model_provider, model_name, template, invocation_parameters, prompt_version_id, custom_provider_id
- **ExperimentEvalOnlyConfig**: id
- **ExperimentTag**: id, experiment_id, dataset_id, name
- **ExperimentLog**: id, experiment_id, category, occurred_at, detail
- States ExperimentJob: stopped -> running -> completed | stopped | error
- States ExperimentRun: pending -> running -> completed | error
- `EXP-R01` An experiment pins a dataset_id and dataset_version_id plus repetitions count; it may scope to dataset splits and specific example revisions.
- `EXP-R02` Experiment tags are unique per (dataset_id, name) and group related experiments under a dataset.
- `EXP-R03` An experiment run is unique per (experiment_id, dataset_example_id, repetition_number) and records trace_id, output, timings, token counts and error.
- `EXP-R04` Experiment jobs are single-table-inheritance rows of type PROMPT (task config with model, template, invocation parameters, optional prompt version or custom provider) or EVAL_ONLY (evaluators only).
- `EXP-R05` Job status is RUNNING, COMPLETED, STOPPED or ERROR; a job is claimed via claimed_at/claimed_by heartbeat and stale claims time out after 2 minutes; toggles respect a cooldown and max_concurrency defaults to 10.
- `EXP-R06` Ephemeral experiments are auto-cleaned based on updated_at and do not persist as named history.
- `EXP-R07` Every task, eval and experiment-level event is logged as ExperimentLog rows with category TASK, EVAL or EXPERIMENT for auditability of runs.
- `EXP-R08` A prompt task cannot set both custom_provider_id and connection config simultaneously (check constraint).

**Stories:**
- `EXP-UC01` [P1] Member runs a prompt experiment over a dataset version (EXP-R01, EXP-R03, EXP-R04, EXP-R05)
  - Given dataset 'qa' version 3 and repetitions 2, when the PROMPT job runs, then one run per example per repetition is created with trace links
  - Given a running job, when the runner stops it, then status becomes STOPPED and pending runs halt
- `EXP-UC02` [P2] Member compares experiment runs via tags (EXP-R02, EXP-R07)
  - Given two experiments tagged 'baseline' and 'candidate' on the same dataset, when listed, then their runs compare per example

## evaluations (EVL) - LLM, code and built-in evaluators, their versions and sandbox configs, attached to datasets and experiment runs.
- **Evaluator**: id, kind, name, description, metadata, user_id
- **LLMEvaluator**: id, prompt_id, prompt_version_tag_id, output_configs
- **CodeEvaluator**: id, language, sandbox_config_id, input_mapping, output_configs
- **CodeEvaluatorVersion**: id, code_evaluator_id, source_code
- **BuiltinEvaluator**: id, key, input_schema, output_configs, synced_at
- **DatasetEvaluators**: id, dataset_id, evaluator_id, name, input_mapping, project_id
- **SandboxConfig**: id, language, provider settings
- **GenerativeModelCustomProvider**: id, provider config, credentials
- States Evaluator: active -> deleted
- `EVL-R01` Evaluator kinds are LLM, CODE and BUILTIN; evaluator names are unique identifiers across all kinds.
- `EVL-R02` An LLM evaluator references a prompt (deletion restricted while referenced), an optional prompt version tag and categorical output configs defining labels and scores.
- `EVL-R03` A code evaluator has a language, optional sandbox config, input mapping and output configs; each CodeEvaluatorVersion stores immutable source_code.
- `EVL-R04` Built-in evaluators are synchronized from the in-memory registry into builtin_evaluators at application startup, keyed by unique key.
- `EVL-R05` DatasetEvaluators attaches any evaluator kind to a dataset with its own name, input mapping, output configs and project scope; deleting a dataset cascades.
- `EVL-R06` Evaluator outputs become annotations with annotator_kind LLM, CODE or BUILTIN-derived kinds on experiment runs or annotated objects.
- `EVL-R07` Prompt versions and LLM evaluators may route through GenerativeModelCustomProvider credentials or deployment secrets instead of built-in providers.

**Stories:**
- `EVL-UC01` [P1] Member creates an LLM evaluator from a prompt (EVL-R01, EVL-R02, EVL-R05)
  - Given a prompt 'toxicity-check', when an LLM evaluator is created against it, then experiment runs get labeled annotations
  - Given the prompt is deleted while referenced, when deletion is attempted, then it is refused
- `EVL-UC02` [P1] Member runs a Python code evaluator in a sandbox (EVL-R03, EVL-R04, EVL-R07)
  - Given a code evaluator with source code, when attached to a dataset and run, then outputs are computed in the configured sandbox
  - Given app startup, when built-in evaluators sync, then registry definitions appear in builtin_evaluators

## prompts (PRM) - Prompt management with immutable versions, template types and formats, labels and version tags.
- **Prompt**: id, name, description, metadata, source_prompt_id
- **PromptVersion**: id, prompt_id, template_type, template_format, template, invocation_parameters, model_provider, model_name, tools, response_format
- **PromptLabel**: id, name, description, color
- **PromptPromptLabel**: prompt_label_id, prompt_id
- **PromptVersionTag**: id, name, prompt_id, prompt_version_id
- States PromptVersion: created -> referenced -> deleted with prompt
- `PRM-R01` Prompt names are unique identifiers; a prompt may be forked from another via source_prompt_id.
- `PRM-R02` Prompt versions are immutable rows per prompt carrying template_type CHAT or STR and template_format F_STRING, MUSTACHE or NONE.
- `PRM-R03` A version stores the template, invocation parameters, optional tools and response format, plus target model_provider and model_name for execution.
- `PRM-R04` Prompt labels are unique global names with optional color, linked many-to-many to prompts.
- `PRM-R05` Prompt version tags are named markers unique per (name, prompt_id) pointing at a specific version; LLM evaluators may pin a tag.
- `PRM-R06` A new version identical in content to an existing one is detected via has_identical_content, avoiding duplicate storage semantics.
- `PRM-R07` Deleting a prompt is refused by the database while an LLM evaluator references it (RESTRICT).

**Stories:**
- `PRM-UC01` [P1] Member versions a chat prompt and tags a release (PRM-R02, PRM-R03, PRM-R05)
  - Given prompt 'support-bot', when a new CHAT version is saved, then it coexists with prior versions
  - Given tag 'v2' on a version, when an evaluator pins it, then that exact version is used
- `PRM-UC02` [P2] Member organizes prompts with labels (PRM-R01, PRM-R04)
  - Given label 'production', when applied to a prompt, then the prompt appears under that label

## platform (PLT) - Generative model registry and pricing, secrets, custom providers, retention policies, playground, agent sessions and MCP access.
- **GenerativeModel**: id, name, provider, name_pattern, type, is_built_in, start_time
- **TokenPrice**: id, model_id, token_type, is_prompt, cost
- **SpanCostDetail**: id, span_cost_id, token_type, is_prompt, cost, tokens, cost_per_token
- **Secret**: key, value, user_id
- **ProjectTraceRetentionPolicy**: id, name, cron_expression, rule
- **AgentSession**: id, project_name, user_id, title, model_provider, model_name, is_ephemeral, heartbeat_at
- **AgentSessionMessage**: id, agent_session_id, message, message_id
- **GenerativeModelCustomProvider**: id, provider, connection config, credentials
- States ProjectTraceRetentionPolicy: defined -> applied by cron -> updated
- States AgentSession: active -> ephemeral-swept | snapshotted
- `PLT-R01` GenerativeModel rows map model names to providers via regex name_pattern; built-in models sync from a cost manifest while custom models are user-defined.
- `PLT-R02` TokenPrice rows price each model's token types separately for prompt and completion; SpanCostDetail stores per-token-type cost, tokens and cost_per_token per span.
- `PLT-R03` Secrets are Fernet-encrypted blobs keyed by name; a before-write listener rejects unencrypted values.
- `PLT-R04` A ProjectTraceRetentionPolicy combines a cron expression with a rule of type max_days, max_count or max_days_or_count to delete traces older than N days or beyond N per project.
- `PLT-R05` The chat-completions endpoint proxies OpenAI-compatible requests to configured model providers for the playground and programmatic use.
- `PLT-R06` Agent sessions store UI messages and snapshots per project; ephemeral sessions are swept by a daemon and heartbeat_at tracks liveness.
- `PLT-R07` Custom model providers let users point Phoenix at OpenAI-compatible endpoints with credential references instead of built-in providers.
- `PLT-R08` User-supplied URLs for custom providers are treated as untrusted: private, loopback and cloud-metadata addresses are blocked unless admin-gated.
- `PLT-R09` An MCP server exposes Phoenix data and tools to MCP clients for agent-driven inspection.

**Stories:**
- `PLT-UC01` [P1] Admin configures retention and a custom provider (PLT-R04, PLT-R07, PLT-R08)
  - Given a policy 'keep 30 days', when the cron runs, then traces older than 30 days in linked projects are deleted
  - Given a custom provider URL on a private address, when saved by a non-admin, then it is rejected
- `PLT-UC02` [P1] Member tests a prompt in the playground (PLT-R05, PLT-R06)
  - Given a model provider configured, when a chat completion is requested, then the provider response streams back and the session is recorded

## Non-functional
- `NF01` Phoenix runs on SQLite by default or PostgreSQL/MySQL via PHOENIX_SQL_DATABASE_URL; the same queries must work on all supported backends.
- `NF02` Span and trace listing uses cursor-based pagination over indexed sort columns.
- `NF03` Experiment jobs are claimed with a heartbeat (claimed_at/claimed_by) and stale claims time out after 2 minutes.
- `NF04` Secrets and credential material are stored Fernet-encrypted; a before-write check rejects unencrypted values.
- `NF05` Data-mutating GraphQL operations are strawberry mutations guarded by permission classes (IsNotReadOnly, IsNotViewer, admin checks).

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream Arize-ai/phoenix at commit f82e60b9249428691c61a7fabc7d3a0fdbcfb35e on branch main.
- `A02` Coverage is partial: the React UI, MCP tool surface and sandbox runtimes are summarized through their server-side contracts.
- `A03` When PHOENIX_ENABLE_AUTH is off, all requests act as an admin-equivalent principal; auth rules apply only when auth is enabled.

## Constraints
- **team**: Arize AI plus open-source contributors
- **deadline**: na
- **budget_monthly**: na
- **infra_allowed**: ['sqlite', 'postgresql', 'mysql', 'fastapi', 'graphql-strawberry', 'otel-ingestion']
- **infra_forbidden**: ['kubernetes-required', 'proprietary-only-database']

## Technical plan
- **api**: FastAPI + Strawberry GraphQL
- **database**: SQLAlchemy over SQLite/PostgreSQL/MySQL
- **trace storage**: OpenTelemetry span schema in relational DB
- **frontend**: React + TypeScript SPA
- **ingestion**: OTLP (gRPC/HTTP) endpoints
- **llm integrations**: provider adapters (OpenAI, Anthropic, Bedrock, etc.)
- **background work**: in-process job queue for experiments and retention
- `D01` Store traces as relational span rows keyed by trace_id rather than a dedicated TSDB
  - because: constraints.infra_allowed lists sqlite/postgresql/mysql only; self-hosted deployments must run without extra infra
  - rejected: ClickHouse/Elasticsearch trace store — adds mandatory infra not in constraints
  - accepted_loss: Very high-volume trace retention needs partitioning/retention policies (PLT rules)
  - revisit_when: Trace volume exceeds single-DB comfort for a deployment
- `D02` Dual API surface: OTLP ingest for SDKs, GraphQL for the UI
  - because: Observability SDKs already speak OTLP (TRC rules); UI needs rich nested queries GraphQL fits
  - rejected: REST-only API — forces UI to chatty multi-call workflows
  - accepted_loss: Two API contracts to version and secure
  - revisit_when: GraphQL tooling cost outweighs query flexibility
- `D03` Experiments run as claimable jobs with heartbeat and cooldown
  - because: ExperimentJob lifecycle (claiming, heartbeat, max_concurrency) survives worker restarts per EXP rules
  - rejected: Fire-and-forget async tasks — lost runs on restart
  - accepted_loss: Job polling latency vs push queues
  - revisit_when: Experiment fan-out demands external queue infra

## Data model
- **User**: id: uuid, username: number, email: number, password_hash: string, password_salt: string, user_role_id: uuid, reset_password: string
  - user_role_id -> UserRole (many-to-one)
  - user_id -> ApiKey (one-to-many)
  - user_id -> Secret (one-to-many)
  - user_id -> Dataset (one-to-many)
  - user_id -> Evaluator (one-to-many)
  - user_id -> AgentSession (one-to-many)
- **UserRole**: id: uuid, name: number
  - user_role_id -> User (one-to-many)
- **ApiKey**: id: uuid, user_id: uuid, name: number, token_hash: string, scopes: string, audience: string, expires_at: timestamp
  - user_id -> User (many-to-one)
- **Project**: id: uuid, name: number, description: string, trace_retention_policy_id: uuid
  - project_id -> ProjectAnnotationConfig (one-to-many)
  - project_id -> DatasetEvaluators (one-to-many)
  - project_id -> ProjectSession (one-to-many)
- **Secret**: key: string, user_id: uuid, value: json
  - user_id -> User (many-to-one)
- **SpanAnnotation**: id: uuid, span_rowid: uuid, name: number, label: string, score: number, explanation: string, annotator_kind: string, identifier: string, source: string
- **TraceAnnotation**: id: uuid, trace_rowid: uuid, name: number, label: string, score: number, explanation: string, annotator_kind: string, identifier: string, source: string
- **DocumentAnnotation**: id: uuid, span_rowid: uuid, document_position: number, name: number, label: string, score: number, explanation: string
- **ProjectSessionAnnotation**: id: uuid, project_session_id: uuid, name: number, label: string, score: number, explanation: string
  - project_session_id -> ProjectSession (many-to-one)
- **ExperimentRunAnnotation**: id: uuid, experiment_run_id: uuid, name: number, annotator_kind: string, label: string, score: number, explanation: string
  - experiment_run_id -> ExperimentRun (many-to-one)
- **AnnotationConfig**: id: uuid, name: number, config: json
  - annotation_config_id -> ProjectAnnotationConfig (one-to-many)
- **ProjectAnnotationConfig**: id: uuid, project_id: uuid, annotation_config_id: uuid
  - project_id -> Project (many-to-one)
  - annotation_config_id -> AnnotationConfig (many-to-one)
- **Dataset**: id: uuid, name: number, description: string, metadata: json, user_id: uuid
  - user_id -> User (many-to-one)
  - dataset_id -> DatasetsDatasetLabel (one-to-many)
  - dataset_id -> DatasetVersion (one-to-many)
  - dataset_id -> DatasetExample (one-to-many)
  - dataset_id -> DatasetEvaluators (one-to-many)
  - dataset_id -> Experiment (one-to-many)
  - dataset_id -> ExperimentTag (one-to-many)
- **DatasetLabel**: id: uuid, name: number, description: string, color: string
  - dataset_label_id -> DatasetsDatasetLabel (one-to-many)
- **DatasetsDatasetLabel**: dataset_id: uuid, dataset_label_id: uuid
  - dataset_id -> Dataset (many-to-one)
  - dataset_label_id -> DatasetLabel (many-to-one)
- **DatasetVersion**: id: uuid, dataset_id: uuid, description: string, metadata: json
  - dataset_id -> Dataset (many-to-one)
  - dataset_version_id -> DatasetExampleRevision (one-to-many)
  - dataset_version_id -> Experiment (one-to-many)
- **DatasetExample**: id: uuid, dataset_id: uuid, span_rowid: uuid, external_id: uuid
  - dataset_id -> Dataset (many-to-one)
  - dataset_example_id -> DatasetExampleRevision (one-to-many)
  - dataset_example_id -> DatasetSplitDatasetExample (one-to-many)
  - dataset_example_id -> ExperimentDatasetExample (one-to-many)
  - dataset_example_id -> ExperimentRun (one-to-many)
- **DatasetExampleRevision**: id: uuid, dataset_example_id: uuid, dataset_version_id: uuid, input: json, output: json, metadata: json, content_hash: string, revision_kind: string
  - dataset_example_id -> DatasetExample (many-to-one)
  - dataset_version_id -> DatasetVersion (many-to-one)
  - dataset_example_revision_id -> ExperimentDatasetExample (one-to-many)
- **DatasetSplit**: id: uuid, name: number, description: string, color: string, metadata: json
  - dataset_split_id -> DatasetSplitDatasetExample (one-to-many)
  - dataset_split_id -> ExperimentDatasetSplit (one-to-many)
- **DatasetSplitDatasetExample**: dataset_split_id: uuid, dataset_example_id: uuid
  - dataset_split_id -> DatasetSplit (many-to-one)
  - dataset_example_id -> DatasetExample (many-to-one)
- **Evaluator**: id: uuid, kind: string, name: number, description: string, metadata: json, user_id: uuid
  - user_id -> User (many-to-one)
  - evaluator_id -> DatasetEvaluators (one-to-many)
- **LLMEvaluator**: id: uuid, prompt_id: uuid, prompt_version_tag_id: uuid, output_configs: string
  - prompt_id -> Prompt (many-to-one)
  - prompt_version_tag_id -> PromptVersionTag (many-to-one)
- **CodeEvaluator**: id: uuid, language: string, sandbox_config_id: uuid, input_mapping: number, output_configs: string
  - sandbox_config_id -> SandboxConfig (many-to-one)
  - code_evaluator_id -> CodeEvaluatorVersion (one-to-many)
- **CodeEvaluatorVersion**: id: uuid, code_evaluator_id: uuid, source_code: string
  - code_evaluator_id -> CodeEvaluator (many-to-one)
- **BuiltinEvaluator**: id: uuid, key: string, input_schema: number, output_configs: string, synced_at: timestamp
- **DatasetEvaluators**: id: uuid, dataset_id: uuid, evaluator_id: uuid, name: number, input_mapping: number, project_id: uuid
  - dataset_id -> Dataset (many-to-one)
  - evaluator_id -> Evaluator (many-to-one)
  - project_id -> Project (many-to-one)
- **SandboxConfig**: id: uuid, language: string, provider settings: string
  - sandbox_config_id -> CodeEvaluator (one-to-many)
- **GenerativeModelCustomProvider**: connection config: string, credentials: string, id: uuid, provider: string, provider config: string
- **Experiment**: id: uuid, dataset_id: uuid, dataset_version_id: uuid, name: number, repetitions: number, is_ephemeral: bool, project_name: number
  - dataset_id -> Dataset (many-to-one)
  - dataset_version_id -> DatasetVersion (many-to-one)
  - experiment_id -> ExperimentDatasetSplit (one-to-many)
  - experiment_id -> ExperimentDatasetExample (one-to-many)
  - experiment_id -> ExperimentRun (one-to-many)
  - experiment_id -> ExperimentTag (one-to-many)
  - experiment_id -> ExperimentLog (one-to-many)
- **ExperimentDatasetSplit**: experiment_id: uuid, dataset_split_id: uuid
  - experiment_id -> Experiment (many-to-one)
  - dataset_split_id -> DatasetSplit (many-to-one)
- **ExperimentDatasetExample**: experiment_id: uuid, dataset_example_id: uuid, dataset_example_revision_id: uuid
  - experiment_id -> Experiment (many-to-one)
  - dataset_example_id -> DatasetExample (many-to-one)
  - dataset_example_revision_id -> DatasetExampleRevision (many-to-one)
- **ExperimentRun**: id: uuid, experiment_id: uuid, dataset_example_id: uuid, repetition_number: number, trace_id: uuid, output: json, start_time: timestamp, end_time: timestamp, error: string
  - experiment_run_id -> ExperimentRunAnnotation (one-to-many)
  - experiment_id -> Experiment (many-to-one)
  - dataset_example_id -> DatasetExample (many-to-one)
  - trace_id -> Trace (many-to-one)
- **ExperimentJob**: id: uuid, type: string, status: string, claimed_at: timestamp, claimed_by: number, cooldown_until: timestamp, max_concurrency: number
- **ExperimentPromptTask**: id: uuid, model_provider: number, model_name: number, template: json, invocation_parameters: number, prompt_version_id: uuid, custom_provider_id: uuid
  - prompt_version_id -> PromptVersion (many-to-one)
- **ExperimentEvalOnlyConfig**: id: uuid
- **ExperimentTag**: id: uuid, experiment_id: uuid, dataset_id: uuid, name: number
  - experiment_id -> Experiment (many-to-one)
  - dataset_id -> Dataset (many-to-one)
- **ExperimentLog**: id: uuid, experiment_id: uuid, category: string, occurred_at: timestamp, detail: string
  - experiment_id -> Experiment (many-to-one)
- **GenerativeModel**: id: uuid, name: number, provider: string, name_pattern: number, type: string, is_built_in: bool, start_time: timestamp
- **TokenPrice**: id: uuid, model_id: uuid, token_type: number, is_prompt: bool, cost: number
- **SpanCostDetail**: id: uuid, span_cost_id: uuid, token_type: number, is_prompt: bool, cost: number, tokens: number, cost_per_token: number
  - span_cost_id -> SpanCost (many-to-one)
- **ProjectTraceRetentionPolicy**: id: uuid, name: number, cron_expression: string, rule: string
- **AgentSession**: id: uuid, project_name: number, user_id: uuid, title: string, model_provider: number, model_name: number, is_ephemeral: bool, heartbeat_at: timestamp
  - user_id -> User (many-to-one)
  - agent_session_id -> AgentSessionMessage (one-to-many)
- **AgentSessionMessage**: id: uuid, agent_session_id: uuid, message: number, message_id: uuid
  - agent_session_id -> AgentSession (many-to-one)
- **Prompt**: id: uuid, name: number, description: string, metadata: json, source_prompt_id: uuid
  - prompt_id -> LLMEvaluator (one-to-many)
  - prompt_id -> PromptVersion (one-to-many)
  - prompt_id -> PromptPromptLabel (one-to-many)
  - prompt_id -> PromptVersionTag (one-to-many)
- **PromptVersion**: id: uuid, prompt_id: uuid, template_type: number, template_format: number, template: json, invocation_parameters: number, model_provider: number, model_name: number, tools: string, response_format: number
  - prompt_version_id -> ExperimentPromptTask (one-to-many)
  - prompt_id -> Prompt (many-to-one)
  - prompt_version_id -> PromptVersionTag (one-to-many)
- **PromptLabel**: id: uuid, name: number, description: string, color: string
  - prompt_label_id -> PromptPromptLabel (one-to-many)
- **PromptPromptLabel**: prompt_label_id: uuid, prompt_id: uuid
  - prompt_label_id -> PromptLabel (many-to-one)
  - prompt_id -> Prompt (many-to-one)
- **PromptVersionTag**: id: uuid, name: number, prompt_id: uuid, prompt_version_id: uuid
  - prompt_version_tag_id -> LLMEvaluator (one-to-many)
  - prompt_id -> Prompt (many-to-one)
  - prompt_version_id -> PromptVersion (many-to-one)
- **Trace**: id: uuid, trace_id: uuid, project_rowid: uuid, project_session_rowid: uuid, start_time: timestamp, end_time: timestamp, latency_ms: number
  - trace_id -> ExperimentRun (one-to-many)
- **Span**: id: uuid, span_id: uuid, trace_rowid: uuid, parent_id: uuid, name: number, span_kind: string, start_time: timestamp, end_time: timestamp, attributes: json, events: json, status_code: string, status_message: number, token counts: number
- **ProjectSession**: id: uuid, session_id: uuid, project_id: uuid, start_time: timestamp, end_time: timestamp
  - project_session_id -> ProjectSessionAnnotation (one-to-many)
  - project_id -> Project (many-to-one)
- **SpanCost**: id: uuid, span_rowid: uuid, trace_rowid: uuid, model_id: uuid, total_cost: number, total_tokens: number
  - span_cost_id -> SpanCostDetail (one-to-many)

## Contracts
- Contract `otlp_ingest` [http] ['otel-exporters', 'phoenix-sdk'] -> traces (TRC-R01, TRC-R02, TRC-R04, ACC-R02)
  - idempotency: span upsert by trace_id+span_id
- Contract `graphql_api` [http] ['access', 'traces', 'annotations', 'datasets', 'evaluations', 'experiments', 'prompts', 'platform'] -> phoenix-ui -> api-clients (ACC-R05, TRC-R06, ANN-R02, DST-R04, EVL-R05, EXP-R05, PRM-R04, PLT-R05)
  - idempotency: mutations carry version/etag checks
- Contract `experiment_jobs` [job] ['experiments'] -> evaluations -> traces -> prompts (EXP-R04, EXP-R06, EXP-R07, EVL-R06)
  - idempotency: job claimed once via claimed_by+heartbeat
  - on_failure: job requeued after cooldown or marked failed per EXP rules
- Contract `llm_provider_calls` [http] ['evaluations', 'experiments', 'prompts', 'platform'] -> llm-providers (EVL-R04, EXP-R03, PLT-R02, PLT-R04)
  - idempotency: provider call ids recorded per request
  - on_failure: na: synchronous call; error recorded on run/span

---
Gate status: OK
