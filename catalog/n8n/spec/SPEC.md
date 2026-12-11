# Spec (generated; do not edit)

**Workflow automation platform where project members compose node graphs, publish trigger-driven automations, connect credentials safely and inspect executions.**  (size M)

**Users:** project_admin: Project administrator with full workflow, credential and execution management in the project; project_editor: Project member who creates, edits, publishes, executes and deletes workflows and credentials; project_viewer: Project member with read-only access to workflows, credentials and executions; api_client: External automation calling the REST API with instance or project-scoped permissions; system: Internal scheduler, publisher and recovery processes acting without an interactive user

**Scope:** workflow creation, validation, versioning, publication, archiving and deletion; trigger activation through webhooks, schedules and polling; credential creation, encryption, sharing constraints, OAuth lifecycle and connection testing; execution lifecycle, retries, waiting, cancellation, deduplication and crash recovery

**Out of scope:** user authentication, SSO, invitations and instance administration; billing, licensing enforcement and cloud plan limits; individual integration node implementations and their third-party APIs; AI agents, evaluations, MCP servers, chat hub and data tables; source control, workflow review approvals and enterprise policy engine details; frontend canvas interactions and visual design

## workflows (WKF) - Authoring, validation, versioning, publication lifecycle, archiving and deletion of workflow graphs.
- **Workflow**: id, name, description, nodes, connections, settings, staticData, pinData, versionId, activeVersionId, versionCounter, triggerCount, isArchived, parentFolderId, createdAt, updatedAt
- **WorkflowVersion**: workflowId, versionId, nodes, connections, settings, authors, autosaved, createdAt
- **Project**: id, type, name
- **SharedWorkflow**: workflowId, projectId, role
- States Workflow: draft -> published -> unpublished | archived -> deleted | restored
- States WorkflowVersion: draft_version -> published_version -> superseded | unpublished
- `WKF-R01` A workflow name is required, has 1 to 128 characters and is unique across the instance; the name helper appends the next numeric suffix when suggesting an unused name.
- `WKF-R02` A newly created workflow is always inactive, receives a fresh versionId, and is owned through a workflow:owner sharing row in the selected project.
- `WKF-R03` A caller-supplied workflow id must be a safe object key, and creating with an id that already exists is rejected.
- `WKF-R04` On save, missing node ids and missing webhook ids are generated, and credential references are rejected when sharing is licensed and the acting user cannot access them.
- `WKF-R05` Pinned data alone may not exceed 12 MB, and serialized workflow plus pinned data may not exceed 16 MB minus a 2048-byte request allowance.
- `WKF-R06` An update carrying expectedChecksum is rejected with a conflict when the current workflow checksum differs, unless the caller explicitly uses force save.
- `WKF-R07` An archived workflow cannot be updated or activated; unarchiving creates a new version while leaving it unpublished.
- `WKF-R08` Archiving a published workflow first unpublishes it, clears activeVersionId, marks the legacy active flag false and saves a history version.
- `WKF-R09` A workflow must be archived before deletion; in publication-service mode a still-published workflow or one with pending unpublished trigger teardown cannot be deleted.
- `WKF-R10` Deleting a workflow first removes executions in batches, then deprovisions its scheduled jobs, removes caller allowlist entries and deletes the workflow row in one transaction.
- `WKF-R11` A changed error-workflow reference must point to an accessible published workflow with an active Error Trigger, compatible engine version and caller policy admitting the workflow.
- `WKF-R12` Workflow reads and writes are scoped through project membership or direct sharing; users without the required scope receive not-found style errors rather than resource details.

**Stories:**
- `WKF-UC01` [P1] Project editor creates a workflow draft in a project (WKF-R01, WKF-R02, WKF-R03, WKF-R04)
  - Given a unique valid name and accessible credentials, when the editor creates the workflow, then it is inactive, versioned and owned by the project
  - Given an existing workflow id, when creation uses the same id, then the request is rejected
- `WKF-UC02` [P1] Editor updates a workflow without overwriting another editor's changes (WKF-R06, WKF-R12)
  - Given a stale expected checksum, when the editor saves, then a conflict error is returned and no update is written
  - Given force save enabled, when the editor saves with a stale checksum, then the update proceeds
- `WKF-UC03` [P1] Owner archives then deletes an obsolete workflow (WKF-R07, WKF-R08, WKF-R09, WKF-R10)
  - Given a published workflow, when the owner archives it, then it is unpublished and marked archived
  - Given an unarchived workflow, when the owner deletes without force, then deletion is rejected
  - Given an archived workflow, when deletion completes, then executions, schedules and the workflow row are removed
- `WKF-UC04` [P2] Editor pins test data for manual workflow design (WKF-R05)
  - Given pinned data larger than 12 MB, when the workflow is saved, then validation rejects it
  - Given workflow plus pinned data over the combined limit, when the workflow is saved, then validation rejects it
- `WKF-UC05` [P2] Editor configures an error workflow for production failures (WKF-R11)
  - Given an unpublished error handler workflow, when the editor saves the reference, then it is rejected
  - Given a published error workflow with an active Error Trigger and caller permission, when saved, then the reference is accepted

## triggers (TRG) - Publication-time validation and runtime registration of webhook, schedule and polling triggers.
- **TriggerNode**: id, name, type, typeVersion, disabled, parameters, webhookId
- **WebhookEndpoint**: workflowId, webhookPath, method, node, webhookId, pathLength
- **PublicationTriggerStatus**: workflowId, nodeId, versionId, status, triggerKind, errorMessage
- **ScheduledJob**: id, name, ownerType, ownerId, ownerMemberId, taskType, payload, cronExpression, timezone, enabled, nextRunAt, maxAttempts, timeoutSeconds, misfirePolicy
- **PollerState**: workflowId, nodeId, cursor, consecutiveErrors, backoffUntil
- States PublicationTriggerStatus: pending -> activated | failed
- States ScheduledJob: enabled -> materialized -> dispatched | skipped | dead_lettered | disabled
- States PollerState: clean -> backing_off -> clean
- `TRG-R01` A workflow cannot publish unless it has at least one enabled trigger-like node: active trigger, poll trigger, webhook trigger or schedule trigger.
- `TRG-R02` Publishing validates only enabled nodes reachable from a trigger-like start node; missing required credentials, invalid required parameters or unknown node types in reachable nodes block publication.
- `TRG-R03` An enabled reachable node with a required input that has no connected source blocks publication; unreachable islands and nodes supplying only disabled consumers do not.
- `TRG-R04` Every enabled trigger node must have a unique node id of at most 64 characters when publication statuses are used; missing, duplicated or longer ids block publication.
- `TRG-R05` Webhook paths are normalized by trimming whitespace and one leading or trailing slash; the pair (webhookPath, method) is the database primary key.
- `TRG-R06` Registering a webhook path already held by another workflow is rejected, while the same workflow may refresh its own stale registration row.
- `TRG-R07` Publication is rejected when two nodes in the candidate workflow, or a candidate node and another published workflow, resolve the same method and webhook path.
- `TRG-R08` Dynamic webhook templates must include the node webhook id as their first path segment, and routing chooses the candidate with the most matching static segments.
- `TRG-R09` A Schedule Trigger deduplication key is workflowId, nodeId and the scheduled firing instant in ISO format; redelivery of the same occurrence is skipped after the execution handoff exists.
- `TRG-R10` A scheduled occurrence whose workflow is unpublished, missing a published version, missing its node or blocked by policy is skipped rather than retried forever.
- `TRG-R11` Poll triggers deliberately carry no deduplication key; duplicate occurrences may poll twice and the later cursor write wins.
- `TRG-R12` A failed poll increments consecutiveErrors and backs off exponentially up to 30 minutes; HTTP 401 or 403 is permanent and starts at 30 minutes, while 429 or Retry-After is transient with that wait as a floor capped at 1 hour.
- `TRG-R13` A successful poll clears consecutiveErrors and backoffUntil for that workflow and node.
- `TRG-R14` Durable scheduled jobs default to at most 5 attempts and a 300-second attempt timeout unless the registering owner overrides those values.

**Stories:**
- `TRG-UC01` [P1] Editor publishes a workflow with a healthy trigger graph (TRG-R01, TRG-R02, TRG-R03, TRG-R04)
  - Given one enabled schedule trigger and all required inputs connected, when the workflow publishes, then trigger registration starts
  - Given no enabled trigger-like node, when publishing is attempted, then validation rejects the workflow
  - Given an unreachable node missing credentials, when publishing is attempted, then that unreachable node does not block publication
- `TRG-UC02` [P1] Webhook trigger exposes a unique public endpoint (TRG-R05, TRG-R06, TRG-R07, TRG-R08)
  - Given path /lead-capture/ and method POST, when registration happens, then the stored path is lead-capture
  - Given another published workflow owns POST lead-capture, when publication is attempted, then a webhook conflict error is raised
  - Given two dynamic templates match a request, when routing occurs, then the template with more matching static segments wins
- `TRG-UC03` [P1] Scheduler materializes a daily schedule occurrence exactly once (TRG-R09, TRG-R10, TRG-R14)
  - Given a due schedule occurrence, when the handler runs, then an execution is created with the occurrence-derived deduplication key
  - Given the same occurrence is redelivered after handoff, when the handler runs again, then no second execution is created
  - Given the workflow was unpublished before the occurrence, when the handler runs, then the occurrence is skipped
- `TRG-UC04` [P2] Polling trigger survives source outages without hammering the API (TRG-R11, TRG-R12, TRG-R13)
  - Given a poll fails with HTTP 429 and Retry-After 120 seconds, when failure is recorded, then the next poll waits at least 120 seconds
  - Given a poll fails with HTTP 401, when failure is recorded, then backoff is 30 minutes
  - Given a later poll succeeds, when success is recorded, then failure counters and backoff are cleared

## credentials (CRD) - Creation, encryption, validation, sharing constraints, OAuth lifecycle and testing of reusable connection credentials.
- **Credential**: id, name, description, data, type, isManaged, isGlobal, isResolvable, resolvableAllowFallback, resolverId, usageScope, pendingAuthorizationExpiresAt, createdAt, updatedAt
- **SharedCredential**: credentialId, projectId, role
- **CredentialType**: name, displayName, properties, extends, test, authenticate
- **InstanceCredentialAssignment**: credentialId, credentialUseId
- `CRD-R01` A credential name is required with 3 to 128 characters, its type is required with at most 128 characters, and description is trimmed to at most 512 characters with blank stored as null.
- `CRD-R02` Required credential properties declared by the credential type must be present or have a non-empty default before the credential can be saved.
- `CRD-R03` OAuth URL fields accept only http or https URLs unless they are expressions; OAuth2 checks authUrl, accessTokenUrl and serverUrl, OAuth1 checks authUrl, requestTokenUrl and accessTokenUrl.
- `CRD-R04` Credential data is encrypted before it is stored; ordinary reads decrypt then redact password fields, OAuth token data, CSRF secrets and configured JSON leaves instead of exposing secrets.
- `CRD-R05` Redacted password and OAuth fields round-trip through updates: unchanged sentinel values are replaced from stored data, while a newly supplied value replaces the secret.
- `CRD-R06` Managed credentials cannot be updated or disconnected by users because their data is controlled by the platform.
- `CRD-R07` Creating or changing a globally shared credential requires the global credential:shareGlobally scope; without it the request is forbidden.
- `CRD-R08` End-user resolvable credentials cannot be created in or moved into personal projects, and lifecycle changes require credential:createEndUser in the owning project.
- `CRD-R09` Switching a resolvable credential back to static or changing shared fields invalidates every per-user connection derived from the old shared configuration.
- `CRD-R10` Pending OAuth authorization is only valid for project-scoped non-resolvable credentials; rows wait at most 1 hour, are hidden from lists, and expired rows are deleted by an hourly cleanup task.
- `CRD-R11` Instance provider connections cannot be globally shared, end-user resolvable or managed, and their credential type cannot be changed after creation.
- `CRD-R12` An instance credential assigned to at least one credential use cannot be deleted until those assignments are removed.
- `CRD-R13` Only OAuth1 or OAuth2 credential types can be disconnected; disconnect removes oauthTokenData and accountIdentifier after proving the stored data still decrypts.
- `CRD-R14` A stored OAuth token is carried forward across ordinary updates unless the OAuth app changes or a client-credentials grant would reissue the token; users cannot write oauthTokenData directly.
- `CRD-R15` Testing a stored credential requires effective use access rather than see-only access and decrypts the secret only for the live connection test.

**Stories:**
- `CRD-UC01` [P1] Project editor creates a validated credential without exposing its secret (CRD-R01, CRD-R02, CRD-R04, CRD-R15)
  - Given all required fields, when the editor creates the credential, then the stored data is encrypted
  - Given a missing required field without a default, when creation is attempted, then validation rejects it
  - Given a saved password credential, when the editor reads it back, then the password is represented by the redaction sentinel
- `CRD-UC02` [P1] Editor updates a credential without accidentally erasing secrets (CRD-R05, CRD-R14)
  - Given the password field still contains the redaction sentinel, when metadata is updated, then the stored password is retained
  - Given the OAuth client id changes, when the credential is saved, then the old OAuth token is not blindly reused
- `CRD-UC03` [P1] User connects an OAuth credential through the authorization popup (CRD-R03, CRD-R10, CRD-R13)
  - Given a project-scoped fixed OAuth credential, when authorization starts, then a pending row expires after 1 hour if never completed
  - Given a closed browser tab before callback, when the hourly cleanup runs after expiry, then the pending credential row is deleted
  - Given a non-OAuth credential, when disconnect is requested, then the request is rejected
- `CRD-UC04` [P2] Project admin governs end-user and globally shared credentials (CRD-R07, CRD-R08, CRD-R09)
  - Given a personal project, when creating a resolvable credential is attempted, then it is forbidden
  - Given an editor without credential:createEndUser, when converting a credential to end-user, then it is forbidden
  - Given shared fields of a resolvable credential change, when the update commits, then existing per-user connections are invalidated
- `CRD-UC05` [P2] Instance administrator maintains provider connections (CRD-R11, CRD-R12)
  - Given an instance credential assigned to a credential use, when deletion is attempted, then deletion is rejected with the assignment reason
  - Given an instance credential, when changing its auth type is attempted, then validation tells the user to create a new connection

## executions (EXE) - Durable record, retry, waiting, cancellation, deduplication and crash recovery of workflow runs.
- **Execution**: id, mode, status, createdAt, startedAt, stoppedAt, deletedAt, workflowId, workflowVersionId, waitTill, retryOf, retrySuccessId, deduplicationKey, storedAt, jsonSizeBytes, binaryDataSizeBytes, resumeAttempts, usedPrivateCredentials
- **ExecutionData**: executionId, data, workflowData
- **ExecutionAnnotation**: executionId, vote, tags, note
- **BinaryDataSize**: jsonSizeBytes, binaryDataSizeBytes
- States Execution: new -> running -> waiting -> running -> success | error | crashed | canceled | unknown
- `EXE-R01` Execution status is one of canceled, crashed, error, new, running, success, unknown or waiting; terminal statuses are exactly canceled, crashed, error and success.
- `EXE-R02` Only new, running or unknown executions may be overwritten to crashed by recovery; waiting and terminal executions are never crash-recovered.
- `EXE-R03` An execution with waitTill set enters waiting; resuming clears waitTill before the run continues.
- `EXE-R04` Cancellation writes status canceled, sets stoppedAt, clears waitTill and records a cancellation error, racing completion by requiring the previously observed status on update.
- `EXE-R05` A queued execution with status new cannot be retried, an execution without executionData cannot be retried, and a successful finished execution cannot be retried.
- `EXE-R06` A retry starts a new root execution in mode retry with retryOf pointing at the original execution, and it removes only the last failed task result so prior successful node data is reused.
- `EXE-R07` A retry using dynamic credentials is forbidden for everyone except the user whose identity ran the original execution.
- `EXE-R08` When retrying with loadWorkflow, every node remaining on the execution stack must still exist by name in the current workflow or the retry fails.
- `EXE-R09` deduplicationKey is optional, at most 255 characters and unique when present; duplicate insertion is converted into a duplicate-execution outcome rather than a second logical execution.
- `EXE-R10` If the newest executions of an active workflow reach the configured crash count, default 3, and every one crashed, the workflow is automatically deactivated and the project owner or admin is notified.
- `EXE-R11` Crash recovery reconstructs missing node results from event logs when available, marking unfinished nodes crashed and assigning executionTime 0 to the crashed node.
- `EXE-R12` Execution rows are soft-deleted through deletedAt for normal deletion, while workflow deletion hard-deletes executions in batches before removing the workflow.
- `EXE-R13` jsonSizeBytes counts only the serialized execution bundle excluding binary data, binaryDataSizeBytes counts deduplicated offloaded binary blobs, and the two sizes are additive.
- `EXE-R14` storedAt records the execution payload location as db, fs, s3 or az, while the relational execution row remains the queryable index.

**Stories:**
- `EXE-UC01` [P1] Workflow run persists a queryable execution from start to terminal status (EXE-R01, EXE-R03, EXE-R13, EXE-R14)
  - Given a triggered workflow, when execution starts, then a row exists in new or running status with workflowId and mode
  - Given a Wait node schedules a resume instant, when the engine pauses, then the row is waiting with waitTill set
  - Given binary data is offloaded, when sizes are persisted, then JSON and binary byte counts remain separate
- `EXE-UC02` [P1] User retries a failed execution from its failure point (EXE-R05, EXE-R06, EXE-R07, EXE-R08)
  - Given a failed execution with executionData, when the owner retries it, then a new mode retry execution links retryOf to the original
  - Given a successful execution, when retry is attempted, then a conflict error is returned
  - Given dynamic credentials ran as another user, when a different user retries, then access is forbidden
  - Given loadWorkflow and a renamed stack node, when retry is attempted, then the retry fails naming the missing node
- `EXE-UC03` [P1] User cancels a running or waiting execution (EXE-R04)
  - Given a waiting execution, when the user cancels it, then status becomes canceled and waitTill is null
  - Given the execution finishes before cancellation lands, when the conditional update fails, then the finished outcome is preserved
- `EXE-UC04` [P1] Scheduler redelivery does not duplicate a logical execution (EXE-R09)
  - Given an execution exists with a deduplication key, when the same key is inserted again, then the duplicate is detected and no second logical execution is acknowledged
- `EXE-UC05` [P2] Crash recovery marks interrupted work and protects the instance from crash loops (EXE-R02, EXE-R10, EXE-R11)
  - Given a running execution after process crash, when recovery finds no finish logs, then it becomes crashed
  - Given a waiting execution after process crash, when recovery runs, then its waiting status is preserved
  - Given the latest 3 executions all crashed, when recovery evaluates the workflow, then it is deactivated and the responsible owner or admin is notified

## Non-functional
- `NF01` Credential secret material is encrypted before persistence and decrypted only for execution, testing or controlled raw-data use.
- `NF02` Webhook lookup uses a cache-backed hot path for static paths and falls back to database lookup for misses and dynamic templates.
- `NF03` The publication write and its trigger-registration outbox or manager handoff are transactionally separated so a published version is durable before asynchronous registration completes.
- `NF04` Execution payloads may be stored in the database, filesystem, S3 or Azure storage while keeping the execution row queryable.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream master at commit c145956; coverage is partial and centered on workflows, triggers, credentials and executions.
- `A02` Enterprise-only behavior is included only where it directly shapes these four domains; licensing mechanics themselves are out of scope.
- `A03` Actor names collapse several project and sharing roles into the upstream project admin, editor and viewer role families.

## Constraints
- **team**: na: upstream is a venture-backed open-source project; the catalog entry documents existing behavior
- **deadline**: na: continuous-release SaaS/self-hosted product with no fixed deadline
- **budget_monthly**: na: community edition has no license cost; enterprise features are out of scope
- **infra_allowed**: ['single Node.js process with SQLite for small deployments', 'PostgreSQL or MySQL for shared deployments', 'Redis plus worker processes for queue mode', 'S3 or Azure Blob storage for execution payloads']
- **infra_forbidden**: ['kafka']

## Technical plan
- **language_runtime**: TypeScript on Node.js
- **datastore**: SQLite, PostgreSQL or MySQL depending on deployment size
- **execution_storage**: database, filesystem, S3 or Azure Blob for payloads
- **triggers**: webhook, schedule and polling triggers inside the main process
- **scaling**: single process, or queue mode with dedicated workers over Redis
- `D01` TypeScript monorepo with a CLI package hosting the server, workers and workers UI
  - because: upstream n8n is a pnpm workspace where packages/cli carries the runtime
  - rejected: separate repositories per concern
  - accepted_loss: one release train couples server, UI and nodes together
  - revisit_when: a component needs an independent release cadence
- `D02` workflows as versioned node graphs executed by a graph engine
  - because: WKF and TRG rules require publish/unpublish, versioning and trigger activation over stored graphs
  - rejected: imperative script-style automations without a graph model
  - accepted_loss: the engine must interpret node types and expressions at runtime
  - revisit_when: typed compiled workflows become the primary authoring model
- `D03` publication and trigger registration are split by a durable outbox handoff
  - because: NF03 requires a published version to be durable before asynchronous registration completes
  - rejected: registering triggers inside the publication transaction
  - accepted_loss: a brief window where a version is published but triggers are not yet active
  - revisit_when: trigger registration can be made synchronous without hurting publish latency
- `D04` execution payloads may be offloaded to filesystem or object storage
  - because: NF04 keeps execution rows queryable while large payloads leave the database
  - rejected: storing all payloads inline in the database
  - accepted_loss: two storage systems must be kept consistent on writes
  - revisit_when: payload sizes stay small enough that database storage is simpler
- `D05` queue mode runs workers over Redis when horizontal execution scaling is needed
  - because: constraints.infra_allowed lists Redis plus worker processes as the sanctioned scale-out path
  - rejected: shared-nothing multi-instance without a broker
  - accepted_loss: queue mode adds operational components that single-process mode avoids
  - revisit_when: a single process meets throughput targets for the deployment

## Data model
- **Workflow**: id, name, description, nodes, connections, settings, staticData, pinData, versionId, activeVersionId, versionCounter, triggerCount, isArchived, parentFolderId, createdAt, updatedAt
  - activeVersionId -> WorkflowVersion (many-to-one)
- **WorkflowVersion**: workflowId, versionId, nodes, connections, settings, authors, autosaved, createdAt
  - workflowId -> Workflow (many-to-one)
- **Project**: id, type, name
- **SharedWorkflow**: workflowId, projectId, role
  - workflowId -> Workflow (many-to-one)
  - projectId -> Project (many-to-one)
- **TriggerNode**: id, name, type, typeVersion, disabled, parameters, webhookId
- **WebhookEndpoint**: workflowId, webhookPath, method, node, webhookId, pathLength
  - workflowId -> Workflow (many-to-one)
- **PublicationTriggerStatus**: workflowId, nodeId, versionId, status, triggerKind, errorMessage
  - workflowId -> Workflow (many-to-one)
  - versionId -> WorkflowVersion (many-to-one)
- **ScheduledJob**: id, name, ownerType, ownerId, ownerMemberId, taskType, payload, cronExpression, timezone, enabled, nextRunAt, maxAttempts, timeoutSeconds, misfirePolicy
- **PollerState**: workflowId, nodeId, cursor, consecutiveErrors, backoffUntil
  - workflowId -> Workflow (many-to-one)
- **Credential**: id, name, description, data, type, isManaged, isGlobal, isResolvable, resolvableAllowFallback, resolverId, usageScope, pendingAuthorizationExpiresAt, createdAt, updatedAt
  - type -> CredentialType (many-to-one)
- **SharedCredential**: credentialId, projectId, role
  - credentialId -> Credential (many-to-one)
  - projectId -> Project (many-to-one)
- **CredentialType**: name, displayName, properties, extends, test, authenticate
  - extends -> CredentialType (many-to-one)
- **InstanceCredentialAssignment**: credentialId, credentialUseId
  - credentialId -> Credential (many-to-one)
- **Execution**: id, mode, status, createdAt, startedAt, stoppedAt, deletedAt, workflowId, workflowVersionId, waitTill, retryOf, retrySuccessId, deduplicationKey, storedAt, jsonSizeBytes, binaryDataSizeBytes, resumeAttempts, usedPrivateCredentials
  - workflowId -> Workflow (many-to-one)
  - workflowVersionId -> WorkflowVersion (many-to-one)
  - retryOf -> Execution (many-to-one)
  - retrySuccessId -> Execution (many-to-one)
- **ExecutionData**: executionId, data, workflowData
  - executionId -> Execution (one-to-one)
- **ExecutionAnnotation**: executionId, vote, tags, note
  - executionId -> Execution (many-to-one)
- **BinaryDataSize**: jsonSizeBytes, binaryDataSizeBytes

## Contracts
- Contract `workflow_api` [http] api_client -> workflows (WKF-R01, WKF-R04, WKF-R06, WKF-R12)
  - idempotency: na: REST calls use optimistic checksums such as expectedChecksum per WKF-R06
- Contract `webhook_endpoint` [http] webhook_caller -> triggers (TRG-R05, TRG-R06, TRG-R07, TRG-R08, EXE-R09)
  - idempotency: deduplicationKey on executions prevents duplicate runs per EXE-R09
- Contract `schedule_dispatch` [job] triggers -> executions (TRG-R09, TRG-R10, TRG-R14, EXE-R03)
  - idempotency: scheduled occurrences deduplicate on workflowId, nodeId and schedule key per TRG-R09
  - on_failure: misfire and retry policies with maxAttempts and timeoutSeconds bound failures per TRG-R10 and TRG-R14
- Contract `poll_trigger` [job] triggers -> executions (TRG-R11, TRG-R12, TRG-R13)
  - idempotency: na: poll triggers deliberately carry no deduplication key per TRG-R11
  - on_failure: consecutive errors trigger exponential backoff until backoffUntil per TRG-R12 and TRG-R13
- Contract `node_api_calls` [http] credentials -> external_api (CRD-R04, CRD-R15, EXE-R07)
  - idempotency: na: each node decides its own idempotency against the target API
- Contract `execution_api` [http] api_client -> executions (EXE-R01, EXE-R05, EXE-R06, EXE-R09, EXE-R12)
  - idempotency: retry creates a new root execution linked by retryOf per EXE-R06

---
Gate status: OK
