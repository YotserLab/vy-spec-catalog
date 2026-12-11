# Spec (generated; do not edit)

**Open-source platform for building LLM applications — chatbots, agents and workflows — with knowledge bases, model providers and workspace collaboration.**  (size L)

**Users:** owner: Workspace owner with full control including ownership transfer; admin: Workspace administrator managing members, providers and settings; editor: Workspace member who can build and edit apps and workflows; normal: Workspace member who uses published apps and granted resources; dataset_operator: Workspace member restricted to knowledge base management; end_user: External consumer interacting with published apps via web or API; api_client: Programmatic client calling app service APIs with app API keys

**Scope:** workspaces, members, roles and email invitations; apps in five modes with draft/publish versioning, site and API exposure; knowledge datasets with document indexing pipeline and permissions; visual workflows with node executions, triggers and run tracking; model providers, encrypted credentials, quotas and load balancing; end-user accounts, conversations, messages and feedback

**Out of scope:** account registration, login and password recovery flows; billing plans, subscriptions and payment processing; plugin marketplace internals and tool provider implementations; agent roster/sandbox runtime internals; frontend UI behavior and i18n

## workspace (WRK) - Tenant workspaces with members, roles, invitations and workspace-level customization.
- **Workspace**: id, name, plan, status, createdAt
- **Member**: id, workspaceId, accountId, role, current
- **Invitation**: id, workspaceId, email, role, token, expiresAt, status
- **CustomConfig**: id, workspaceId, keys
- States Invitation: pending -> accepted | expired
- States Member: active -> removed
- `WRK-R01` Every account-scoped resource belongs to exactly one workspace identified by tenant id; all console queries are scoped to the active workspace.
- `WRK-R02` Workspace roles are owner, admin, editor, normal or dataset_operator; privileged roles are owner and admin.
- `WRK-R03` Only owners can transfer ownership or delete the workspace; only privileged roles can change member roles or remove members.
- `WRK-R04` Members are invited by email with a role and a token; accepting the invite creates the membership.
- `WRK-R05` Invitations are permission-checked per workspace setting (allow_member_invite) and rate-limited by a per-workspace lock.
- `WRK-R06` A workspace has at most one owner; the owner role cannot be invited and ownership changes only through an explicit owner-initiated transfer.
- `WRK-R07` Workspace members can customize branding, token strategy and interface settings within workspace-scoped config.
- `WRK-R08` Removing a member revokes their workspace access; resources they created remain owned by the workspace.

**Stories:**
- `WRK-UC01` [P1] Owner invites a teammate as editor (WRK-R04, WRK-R05)
  - Given an owner session, when an invite is sent with role editor, then an invitation token is created and emailed
  - Given a workspace with member invites disabled, when a non-privileged member invites, then it is rejected
- `WRK-UC02` [P1] Admin promotes a member to admin (WRK-R02, WRK-R03, WRK-R06)
  - Given an admin session, when a member role is updated to admin, then the member gains privileged permissions
  - Given the sole owner, when a demotion is attempted, then it is rejected
- `WRK-UC03` [P2] Member leaves the workspace (WRK-R08)
  - Given a member, when they leave or are removed, then their membership ends and workspace resources persist

## apps (APP) - Applications built on the platform in five modes with draft/publish versioning, API access and rate limits.
- **App**: id, tenantId, name, mode, status, enableSite, enableApi, apiRpm, apiRph, isPublic, workflowId, appModelConfigId, createdBy, createdAt
- **AppModelConfig**: id, appId, modelId, prePrompt, promptConfig
- **AppApiKey**: id, appId, token, lastUsedAt
- States App: normal -> disabled ; draft -> published (workflow apps)
- States AppApiKey: active -> deleted
- `APP-R01` Apps have one of five modes — completion, chat, advanced-chat, agent-chat or workflow — which determines how they execute and which configuration applies.
- `APP-R02` Workflow-based apps keep a draft workflow graph and a published version; only the published version serves end-user traffic.
- `APP-R03` Publishing requires the draft workflow to be valid; restoring from a source requires the source workflow to be published.
- `APP-R04` An app can expose a web app site (enable_site), a service API (enable_api) or both, independently toggled.
- `APP-R05` Service API access is authenticated by per-app API keys that can be listed, created and revoked by workspace members with app permission.
- `APP-R06` Each app supports rate limits expressed as requests per minute (api_rpm) and per hour (api_rph) applied to API traffic.
- `APP-R07` App model configuration binds the app to a provider model with pre-prompt, prompt engineering settings and moderation options.
- `APP-R08` Apps created by agent flows are bound to a roster Agent and switch to agent-chat mode when the agent has session support.
- `APP-R09` App access within the workspace is restricted to creator, maintainer and explicitly granted members; public flag controls external visibility.
- `APP-R10` App statistics and conversation logs are exportable by members with the corresponding permission.

**Stories:**
- `APP-UC01` [P1] Builder drafts and publishes a workflow app (APP-R02, APP-R03)
  - Given a workflow app draft, when it is published, then end users run the published version
  - Given an unpublished source workflow, when restore is attempted, then it is rejected
- `APP-UC02` [P1] Member creates an API key for an app (APP-R04, APP-R05)
  - Given an app with API enabled, when a member creates a key, then external clients can call the app API with it
  - Given the key is revoked, when a request arrives, then it is rejected
- `APP-UC03` [P2] End user chats with a published chat app under rate limits (APP-R06, APP-R07)
  - Given api_rpm configured, when requests exceed the limit, then they are throttled
  - Given the app model config, when a message arrives, then it is processed by the bound model with the configured prompts

## datasets (KNW) - Knowledge bases (datasets) that ingest documents into searchable segments with permission control.
- **Dataset**: id, tenantId, name, description, permission, indexingTechnique, runtimeMode, createdBy, createdAt
- **DatasetDocument**: id, datasetId, name, dataSourceType, indexingStatus, displayStatus, tokens, createdAt
- **DocumentSegment**: id, documentId, content, status, keywords, indexNodeId
- **DatasetPermission**: id, datasetId, accountId, hasPermission
- States DatasetDocument: waiting -> parsing -> cleaning -> splitting -> indexing -> completed | error | paused
- States DocumentSegment: waiting -> indexing -> completed | error | paused | re_segment
- `KNW-R01` Every dataset belongs to one workspace and stores documents that are parsed, split into segments and indexed for retrieval.
- `KNW-R02` Document indexing progresses through waiting, parsing, cleaning, splitting and indexing before reaching completed; failures land in error and can be paused.
- `KNW-R03` A paused document can be resumed or its indexing restarted, resetting affected segments for reprocessing.
- `KNW-R04` Dataset visibility is controlled by a permission level — only me, all team members or partial members — plus per-account permission rows.
- `KNW-R05` Documents can come from local upload, online document, website crawl, notion import or online drive sources.
- `KNW-R06` Each segment stores content plus indexing metadata (keywords, position, tokens) used by the retrieval pipeline.
- `KNW-R07` Datasets can run in general mode or rag_pipeline mode, changing how retrieval executes at query time.
- `KNW-R08` Dataset API access uses dedicated API tokens bound to specific datasets with their own rate limits.
- `KNW-R09` External knowledge sources (e.g. web connectors) are managed per workspace and attached to datasets.
- `KNW-R10` Documents support metadata fields (key-value pairs) that filter retrieval results.

**Stories:**
- `KNW-UC01` [P1] Member uploads a document to a dataset and waits for indexing (KNW-R01, KNW-R02)
  - Given a dataset, when a document is uploaded, then it moves through indexing states until completed
  - Given an indexing failure, when it occurs, then the document lands in error state
- `KNW-UC02` [P1] Owner restricts a dataset to specific members (KNW-R04)
  - Given a dataset, when permission is set to partial members, then only listed accounts can use it
  - Given permission only_me, when another member queries, then access is denied
- `KNW-UC03` [P2] App retrieves context from a dataset at chat time (KNW-R06, KNW-R07, KNW-R10)
  - Given a chat app bound to a dataset, when a query runs, then segments matching metadata and similarity filters are returned

## workflows (WFL) - Visual workflow graphs that execute node pipelines for apps, with draft/publish separation and run tracking.
- **Workflow**: id, tenantId, appId, type, version, graph, features, createdBy, createdAt
- **WorkflowRun**: id, workflowId, tenantId, status, elapsedTime, totalTokens, createdAt
- **WorkflowNodeExecution**: id, nodeId, nodeType, status, inputs, outputs, elapsedTime
- **WorkflowTrigger**: id, workflowId, nodeId, triggerType, config
- States WorkflowRun: running -> succeeded | failed | stopped
- States WorkflowNodeExecution: running -> succeeded | failed | stopped | paused
- `WFL-R01` A workflow is a directed graph of typed nodes (LLM, knowledge retrieval, code, HTTP, condition, iteration, etc.) serialized as versioned JSON.
- `WFL-R02` Apps keep a draft workflow for editing and a published workflow for execution; only published versions serve production traffic.
- `WFL-R03` Workflow runs record a status of running, succeeded, failed or stopped plus elapsed time and token usage.
- `WFL-R04` Each node execution inside a run records its own status, inputs, outputs and elapsed time for observability.
- `WFL-R05` Runs can be paused for human input and resumed, or stopped manually before completion.
- `WFL-R06` Triggers (scheduled, webhook, plugin events) start workflow runs outside interactive sessions.
- `WFL-R07` Failed node executions mark the run failed and preserve partial outputs for debugging.
- `WFL-R08` Workflow versions are immutable once published; edits happen on the draft and are promoted by publishing.
- `WFL-R09` Draft autosaves are hash-checked so an empty or stale autosave cannot overwrite a populated draft.
- `WFL-R10` Workflow logs and statistics are exportable per app for analysis.

**Stories:**
- `WFL-UC01` [P1] Builder edits draft and publishes workflow (WFL-R02, WFL-R08, WFL-R09)
  - Given a draft workflow, when the builder autosaves, then only valid non-empty payloads replace the draft
  - Given a published workflow, when edits are made, then they affect only the draft until republished
- `WFL-UC02` [P1] End user triggers a run via an app (WFL-R02, WFL-R03, WFL-R04)
  - Given a published app workflow, when invoked, then a run record tracks node-level execution and final status
  - Given a node failure, when it occurs, then the run ends failed with the failing node marked
- `WFL-UC03` [P2] Scheduled trigger fires a workflow automatically (WFL-R06)
  - Given a workflow with a schedule trigger, when the schedule fires, then a new run is created without user interaction

## providers (PRV) - Model providers and credentials that supply LLM access to apps, with per-workspace credential management.
- **Provider**: id, tenantId, providerName, providerType, credentialId, isValid, quotaType, quotaLimit, quotaUsed
- **ProviderCredential**: id, tenantId, providerName, credentialName, encryptedConfig, credentialSourceType
- **ProviderModel**: id, tenantId, providerName, modelName, modelType, isValid
- States Provider: configured -> valid | invalid (credential check)
- States ProviderCredential: active -> deleted
- `PRV-R01` Providers are registered per workspace with a type (hosted API, self-hosted, custom) and an optional credential.
- `PRV-R02` Credentials store encrypted configuration per provider and credential name; multiple named credentials can exist per provider.
- `PRV-R03` Providers can enforce quota limits (tokens or requests) tracked per workspace with usage counters.
- `PRV-R04` Each provider exposes a list of models with type (LLM, embedding, rerank, speech, moderation) and validity flags.
- `PRV-R05` Model load balancing can distribute requests across multiple credentials or endpoints of the same provider.
- `PRV-R06` Custom model declarations let workspaces register models not returned by the provider's default catalog.
- `PRV-R07` Provider credentials support source types distinguishing workspace-owned from system or plugin-provided credentials.
- `PRV-R08` Credential validity is checked against the upstream provider; invalid credentials mark the provider unusable until fixed.
- `PRV-R09` Apps bind to a specific provider model through app model configuration; the binding resolves at run time.

**Stories:**
- `PRV-UC01` [P1] Admin adds an OpenAI credential and enables models (PRV-R02, PRV-R04, PRV-R08)
  - Given an admin session, when an API key credential is saved, then it is stored encrypted and provider models become available
  - Given an invalid key, when validated, then the provider is marked invalid
- `PRV-UC02` [P1] Workspace sets a token quota on a provider (PRV-R03)
  - Given a provider, when a quota limit is configured, then usage is tracked and requests beyond the limit are rejected
- `PRV-UC03` [P2] Builder configures load balancing across credentials (PRV-R05)
  - Given multiple credentials for one provider, when load balancing is enabled, then requests are distributed across them

## endusers (EUS) - End-user accounts that consume published apps via web or API, with conversations and token auth.
- **EndUser**: id, tenantId, appId, sessionId, externalUserId, name, email, lastActiveAt
- **Conversation**: id, appId, fromSource, fromEndUserId, name, status, createdAt
- **Message**: id, conversationId, query, answer, messageFiles, feedback, createdAt
- **EndUserToken**: id, appId, token, lastUsedAt
- States Conversation: active -> archived
- States EndUser: active -> deleted
- `EUS-R01` End users are scoped per app; the same person gets distinct end-user records per application.
- `EUS-R02` End users authenticate via session tokens or API tokens issued for the app.
- `EUS-R03` Conversations group messages by end user and source (web app or API), preserving the full query-answer history.
- `EUS-R04` Each message stores the query, the answer, attached files and optional user feedback (like/dislike with comment).
- `EUS-R05` End-user visible features depend on app configuration: suggested questions, file upload, voice input and citation display.
- `EUS-R06` Message feedback from end users and admins is recorded separately for quality tracking.
- `EUS-R07` Conversation variables let apps pass structured inputs (e.g. customer name) into prompts at runtime.
- `EUS-R08` End-user sessions support token strategies (must, allow, not allow, uuid) controlling anonymous vs identified access.
- `EUS-R09` Saved messages allow end users to bookmark responses for later retrieval.

**Stories:**
- `EUS-UC01` [P1] End user opens a published chat app and asks a question (EUS-R02, EUS-R03, EUS-R04)
  - Given a published app, when an end user sends a message, then a conversation stores the query and generated answer
  - Given the same session, when a follow-up arrives, then it joins the existing conversation
- `EUS-UC02` [P1] API client calls the app service endpoint (EUS-R02, EUS-R05)
  - Given a valid app API key, when a completion request arrives, then it executes the app and returns the answer
  - Given file upload enabled, when a file is sent, then it is attached to the message
- `EUS-UC03` [P2] End user rates an answer (EUS-R04, EUS-R06)
  - Given a message, when the end user submits feedback, then it is recorded against that message

## Non-functional
- `NF01` All tenant-scoped queries filter by workspace id; membership roles are checked per request.
- `NF02` Provider credentials are stored encrypted at rest and never returned in plaintext.
- `NF03` Workflow runs and node executions record status, elapsed time and token usage for observability.
- `NF04` Document indexing is asynchronous with explicit states so failures are visible and retryable.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 074ba32 on main; coverage is partial (workspace, apps, datasets, workflows, providers, end users).
- `A02` RBAC permission keys are treated as an optional layer over the base role checks; rules cite role-level behavior.

## Constraints
- **team**: Open-source project (langgenius/dify) maintained by the Dify team and community.
- **deadline**: na: evergreen open-source LLM application platform without a fixed delivery deadline
- **budget_monthly**: na: self-hosted docker-compose deployment; LLM provider costs are the operator's choice
- **infra_allowed**: ['Flask API plus Celery workers (Python)', 'PostgreSQL database (pgvector image available)', 'Redis for queues and cache', 'pluggable vector stores: Weaviate, Qdrant, Milvus, Chroma, Elasticsearch, pgvector, pgvecto-rs, Couchbase, OceanBase, Tencent VectorDB', 'Next.js web console', 'isolated code-execution sandbox and SSRF proxy containers', 'nginx ingress and plugin daemon sidecars']
- **infra_forbidden**: ['proprietary-only model providers (self-hosted and OpenAI-compatible endpoints must work)', 'single-tenant-only deployment (workspace multi-tenancy via tenantId is core, NF01)']

## Technical plan
- **api**: Python Flask REST API (dify-api image)
- **workers**: Celery workers for indexing, mail and asynchronous tasks
- **database**: PostgreSQL (dedicated pgvector image available)
- **cache_queue**: Redis for Celery queues and caching
- **vector_store**: pluggable: Weaviate, Qdrant, Milvus, Chroma, Elasticsearch, pgvector, pgvecto-rs, Couchbase, OceanBase, Tencent VectorDB
- **web**: Next.js console (dify-web image)
- **sandbox**: isolated code-execution sandbox container for code nodes
- **proxy**: SSRF proxy sidecar guarding outbound HTTP nodes
- **ingress**: nginx plus certbot; optional plugin daemon for tools
- `D01` Flask API plus Celery workers on PostgreSQL/Redis with a pluggable vector store
  - because: NF04 requires asynchronous document indexing with visible states and constraints.infra_allowed lists exactly these components
  - rejected: A single-process deployment without background workers
  - accepted_loss: Operators must run api, worker, db, redis and a vector store
  - revisit_when: indexing throughput exceeds worker capacity under constraints.infra_allowed
- `D02` Provider credentials stored encrypted at rest and resolved to models at run time
  - because: NF02 forbids plaintext credential exposure and PRV-R02 defines encrypted per-name credentials
  - rejected: Storing provider secrets in plaintext configuration
  - accepted_loss: Credential rotation requires re-encryption of stored config
  - revisit_when: key-management requirements outgrow application-level encryption
- `D03` Draft and published workflow versions; only published graphs serve end-user traffic
  - because: WFL-R02 and WFL-R08 make published versions immutable while drafts autosave safely (WFL-R09)
  - rejected: Live-editing the graph that production runs execute
  - accepted_loss: An explicit publish step adds friction to iteration
  - revisit_when: hot-reload editing of production graphs becomes a requirement
- `D04` Workspace multi-tenancy via tenantId filtering on every scoped query
  - because: NF01 and WRK-R01 make the workspace the isolation boundary across all domains
  - rejected: Schema-per-tenant or database-per-tenant isolation
  - accepted_loss: Tenant isolation is enforced in application code, not the datastore
  - revisit_when: compliance requires hard storage-level tenant isolation

## Data model
- **Workspace**: id, name, plan, status, createdAt
  - workspaceId -> Member (one-to-many)
  - workspaceId -> Invitation (one-to-many)
  - workspaceId -> CustomConfig (one-to-one)
  - tenantId -> App (one-to-many)
  - tenantId -> Dataset (one-to-many)
  - tenantId -> Provider (one-to-many)
  - tenantId -> Workflow (one-to-many)
  - tenantId -> EndUser (one-to-many)
- **Member**: id, workspaceId, accountId, role, current
  - workspaceId -> Workspace (many-to-one)
  - accountId -> DatasetPermission (one-to-many)
- **Invitation**: id, workspaceId, email, role, token, expiresAt, status
  - workspaceId -> Workspace (many-to-one)
- **CustomConfig**: id, workspaceId, keys
  - workspaceId -> Workspace (many-to-one)
- **App**: id, tenantId, name, mode, status, enableSite, enableApi, apiRpm, apiRph, isPublic, workflowId, appModelConfigId, createdBy, createdAt
  - tenantId -> Workspace (many-to-one)
  - workflowId -> Workflow (one-to-one)
  - appModelConfigId -> AppModelConfig (one-to-one)
  - appId -> AppApiKey (one-to-many)
  - appId -> EndUser (one-to-many)
  - appId -> Conversation (one-to-many)
  - appId -> EndUserToken (one-to-many)
- **AppModelConfig**: id, appId, modelId, prePrompt, promptConfig
  - appId -> App (many-to-one)
  - modelId -> ProviderModel (many-to-one)
- **AppApiKey**: id, appId, token, lastUsedAt
  - appId -> App (many-to-one)
- **Dataset**: id, tenantId, name, description, permission, indexingTechnique, runtimeMode, createdBy, createdAt
  - tenantId -> Workspace (many-to-one)
  - datasetId -> DatasetDocument (one-to-many)
  - datasetId -> DatasetPermission (one-to-many)
- **DatasetDocument**: id, datasetId, name, dataSourceType, indexingStatus, displayStatus, tokens, createdAt
  - datasetId -> Dataset (many-to-one)
  - documentId -> DocumentSegment (one-to-many)
- **DocumentSegment**: id, documentId, content, status, keywords, indexNodeId
  - documentId -> DatasetDocument (many-to-one)
- **DatasetPermission**: id, datasetId, accountId, hasPermission
  - datasetId -> Dataset (many-to-one)
  - accountId -> Member (many-to-one)
- **EndUser**: id, tenantId, appId, sessionId, externalUserId, name, email, lastActiveAt
  - tenantId -> Workspace (many-to-one)
  - appId -> App (many-to-one)
  - fromEndUserId -> Conversation (one-to-many)
- **Conversation**: id, appId, fromSource, fromEndUserId, name, status, createdAt
  - appId -> App (many-to-one)
  - fromEndUserId -> EndUser (many-to-one)
  - conversationId -> Message (one-to-many)
- **Message**: id, conversationId, query, answer, messageFiles, feedback, createdAt
  - conversationId -> Conversation (many-to-one)
- **EndUserToken**: id, appId, token, lastUsedAt
  - appId -> App (many-to-one)
- **Provider**: id, tenantId, providerName, providerType, credentialId, isValid, quotaType, quotaLimit, quotaUsed
  - tenantId -> Workspace (many-to-one)
  - credentialId -> ProviderCredential (many-to-one)
  - providerName -> ProviderModel (one-to-many)
- **ProviderCredential**: id, tenantId, providerName, credentialName, encryptedConfig, credentialSourceType
  - tenantId -> Workspace (many-to-one)
  - providerName -> Provider (one-to-many)
- **ProviderModel**: id, tenantId, providerName, modelName, modelType, isValid
  - providerName -> Provider (many-to-one)
  - modelId -> AppModelConfig (one-to-many)
- **Workflow**: id, tenantId, appId, type, version, graph, features, createdBy, createdAt
  - tenantId -> Workspace (many-to-one)
  - appId -> App (many-to-one)
  - workflowId -> WorkflowRun (one-to-many)
  - workflowId -> WorkflowTrigger (one-to-many)
- **WorkflowRun**: id, workflowId, tenantId, status, elapsedTime, totalTokens, createdAt
  - workflowId -> Workflow (many-to-one)
  - tenantId -> Workspace (many-to-one)
  - nodeId -> WorkflowNodeExecution (one-to-many)
- **WorkflowNodeExecution**: id, nodeId, nodeType, status, inputs, outputs, elapsedTime
  - nodeId -> WorkflowRun (many-to-one)
- **WorkflowTrigger**: id, workflowId, nodeId, triggerType, config
  - workflowId -> Workflow (many-to-one)
  - nodeId -> WorkflowNodeExecution (many-to-one)

## Contracts
- Contract `llm-invocation` [http] ['apps', 'workflows'] -> providers (A, p, p, s,  , a, n, d,  , w, o, r, k, f, l, o, w, s,  , r, e, s, o, l, v, e,  , p, r, o, v, i, d, e, r,  , m, o, d, e, l, s,  , t, h, r, o, u, g, h,  , a, p, p,  , m, o, d, e, l,  , c, o, n, f, i, g, u, r, a, t, i, o, n,  , -, >,  , A, P, P, -, R, 0, 7, ,,  , P, R, V, -, R, 0, 4, ,,  , P, R, V, -, R, 0, 5, ,,  , P, R, V, -, R, 0, 9, ,,  , W, F, L, -, R, 0, 1)
  - idempotency: each run/node execution is recorded with status, elapsed time and token usage (WFL-R03, WFL-R04)
- Contract `model-catalog` [http] providers -> LLM provider endpoints (P, r, o, v, i, d, e, r,  , c, r, e, d, e, n, t, i, a, l, s,  , a, r, e,  , v, a, l, i, d, a, t, e, d,  , a, g, a, i, n, s, t,  , u, p, s, t, r, e, a, m,  , a, n, d,  , e, x, p, o, s, e,  , t, y, p, e, d,  , m, o, d, e, l, s,  , -, >,  , P, R, V, -, R, 0, 1, ,,  , P, R, V, -, R, 0, 2, ,,  , P, R, V, -, R, 0, 4, ,,  , P, R, V, -, R, 0, 8)
  - idempotency: model lists are refreshed from upstream; validity flags mark unusable credentials (PRV-R04, PRV-R08)
- Contract `indexing-pipeline` [job] datasets -> vector stores (D, o, c, u, m, e, n, t, s,  , a, r, e,  , p, a, r, s, e, d, ,,  , s, e, g, m, e, n, t, e, d,  , a, n, d,  , i, n, d, e, x, e, d,  , i, n, t, o,  , t, h, e,  , v, e, c, t, o, r,  , s, t, o, r, e,  , -, >,  , K, N, W, -, R, 0, 1, ,,  , K, N, W, -, R, 0, 2, ,,  , K, N, W, -, R, 0, 3, ,,  , K, N, W, -, R, 0, 5, ,,  , K, N, W, -, R, 0, 6, ,,  , K, N, W, -, R, 1, 0)
  - idempotency: documents progress through explicit states; pause/resume/restart reprocess safely (KNW-R02, KNW-R03)
  - on_failure: indexing failures land in error state with visible status and can be retried (KNW-R02, NF04)
- Contract `knowledge-retrieval` [http] datasets -> apps -> workflows (S, e, g, m, e, n, t, s,  , f, e, e, d,  , r, e, t, r, i, e, v, a, l,  , i, n,  , g, e, n, e, r, a, l,  , o, r,  , r, a, g, _, p, i, p, e, l, i, n, e,  , m, o, d, e,  , -, >,  , K, N, W, -, R, 0, 4, ,,  , K, N, W, -, R, 0, 6, ,,  , K, N, W, -, R, 0, 7, ,,  , K, N, W, -, R, 0, 8)
  - idempotency: retrieval reads indexed segments; permissions filter datasets per member (KNW-R04, KNW-R07)
- Contract `app-api-access` [http] endusers -> apps (E, n, d,  , u, s, e, r, s,  , a, n, d,  , A, P, I,  , c, l, i, e, n, t, s,  , i, n, v, o, k, e,  , p, u, b, l, i, s, h, e, d,  , a, p, p, s,  , w, i, t, h,  , t, o, k, e, n, s,  , -, >,  , A, P, P, -, R, 0, 4, ,,  , A, P, P, -, R, 0, 5, ,,  , A, P, P, -, R, 0, 6, ,,  , E, U, S, -, R, 0, 1, ,,  , E, U, S, -, R, 0, 2, ,,  , E, U, S, -, R, 0, 8)
  - idempotency: per-app API keys authenticate calls; rate limits cap rpm/rph per app (APP-R05, APP-R06)
- Contract `conversation-history` [http] endusers -> apps -> workflows -> providers (C, h, a, t,  , m, e, s, s, a, g, e, s,  , s, t, o, r, e,  , q, u, e, r, y, ,,  , a, n, s, w, e, r, ,,  , f, i, l, e, s,  , a, n, d,  , f, e, e, d, b, a, c, k,  , -, >,  , E, U, S, -, R, 0, 3, ,,  , E, U, S, -, R, 0, 4, ,,  , E, U, S, -, R, 0, 5, ,,  , E, U, S, -, R, 0, 6, ,,  , E, U, S, -, R, 0, 7)
  - idempotency: conversations group messages per end user and source preserving history (EUS-R03)
- Contract `workflow-triggers` [job] workflows -> webhook callers -> scheduled triggers -> plugin events (T, r, i, g, g, e, r, s,  , s, t, a, r, t,  , w, o, r, k, f, l, o, w,  , r, u, n, s,  , o, u, t, s, i, d, e,  , i, n, t, e, r, a, c, t, i, v, e,  , s, e, s, s, i, o, n, s,  , -, >,  , W, F, L, -, R, 0, 3, ,,  , W, F, L, -, R, 0, 4, ,,  , W, F, L, -, R, 0, 5, ,,  , W, F, L, -, R, 0, 6, ,,  , W, F, L, -, R, 0, 7, ,,  , W, F, L, -, R, 1, 0)
  - idempotency: triggers start runs idempotently per configured schedule/webhook event (WFL-R06)
  - on_failure: failed node executions mark the run failed and preserve partial outputs (WFL-R05, WFL-R07)
- Contract `member-invitations` [job] workspace -> SMTP mail server (M, e, m, b, e, r, s,  , a, r, e,  , i, n, v, i, t, e, d,  , b, y,  , e, m, a, i, l,  , w, i, t, h,  , r, o, l, e,  , a, n, d,  , t, o, k, e, n,  , -, >,  , W, R, K, -, R, 0, 3, ,,  , W, R, K, -, R, 0, 4, ,,  , W, R, K, -, R, 0, 5, ,,  , W, R, K, -, R, 0, 6)
  - idempotency: one invitation row per email+workspace with token and expiry (WRK-R04, WRK-R05)
  - on_failure: failed invite email leaves the pending invitation usable via token (WRK-R04)
- Contract `agent-tooling` [http] apps -> plugin daemon -> agent runtime sandbox -> code-execution sandbox (A, g, e, n, t,  , f, l, o, w, s,  , b, i, n, d,  , a, p, p, s,  , t, o,  , a,  , r, o, s, t, e, r,  , a, g, e, n, t,  , a, n, d,  , s, e, s, s, i, o, n,  , s, u, p, p, o, r, t,  , -, >,  , A, P, P, -, R, 0, 8, ,,  , W, F, L, -, R, 0, 1)
  - idempotency: agent-bound apps run through the roster agent session; sandbox calls are per-execution (APP-R08)

---
Gate status: OK
