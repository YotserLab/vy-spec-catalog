# Spec (generated; do not edit)

**Workflow automation platform where project members compose versioned flows, install integration pieces, execute trigger-driven runs and pause work for human decisions or external signals.**  (size M)

**Users:** project_admin: Project administrator with full flow, piece, run and approval management in the project; project_editor: Project member who creates and edits flows, publishes versions, installs pieces and operates runs; project_viewer: Project member with read-only visibility into flows, runs and piece metadata; external_user: Unauthenticated person submitting a public form, chat, webhook reply or approval response; system: Internal scheduler, queue, worker and deadline sweeper acting without an interactive user

**Scope:** flow creation, draft editing, validation, publication, enablement and deletion; piece metadata resolution, installation, release compatibility, usage accounting and custom-piece deletion; flow-run queueing, cancellation, archiving, retry, retention and parent-child dispatch; waitpoints, delayed resume, webhook replies, human forms or chat and publish approval routing

**Out of scope:** user authentication, SSO, invitations, platform administration and audit-log internals; billing, license enforcement and cloud credit accounting internals; implementation details of individual community pieces and third-party APIs; agent, MCP, table, knowledge-base and embedded-enterprise feature internals; frontend builder behavior, visual design and localization; database migration mechanics and worker sandbox implementation details

## flows (FLW) - Versioned automation definitions, draft mutation, validation, publication, enablement and deletion.
- **Flow**: id, projectId, folderId, status, externalId, publishedVersionId, metadata, operationStatus, timeSavedPerRun, ownerId, templateId, createdBy, workerGroupId
- **FlowVersion**: id, flowId, displayName, schemaVersion, trigger, connectionIds, agentIds, updatedBy, valid, state, backupFiles, notes
- **Folder**: id, projectId, displayName
- States Flow: disabled -> enabled -> disabled -> deleting
- States FlowVersion: draft -> locked
- `FLW-R01` A new flow is created disabled, has no published version, receives a generated external id when none is supplied and is written together with its first empty draft version in one transaction.
- `FLW-R02` externalId is unique within a project only while operationStatus is not DELETING, so a deleting flow cannot block reuse of the same external id.
- `FLW-R03` A flow version is either DRAFT or LOCKED; publication applies LOCK_FLOW and uses the locked version id as publishedVersionId.
- `FLW-R04` When the latest version is already locked, the next structural draft mutation first clones a new draft from that locked snapshot; if the first mutation fails, the newly created draft is removed.
- `FLW-R05` Draft mutations run inside distributed lock flow-draft-update-{flowId}, while status and publish operations run inside flow-status-change-{flowId}.
- `FLW-R06` A flow cannot be enabled or republished enabled unless its trigger is selected; a piece trigger without triggerName raises FLOW_OPERATION_INVALID.
- `FLW-R07` Before publication, missing required actions and unresolvable references are checked unless the operation explicitly skips the required-actions check.
- `FLW-R08` Publication routes through publish hooks as PUBLISH_NOW or NEEDS_APPROVAL; NEEDS_APPROVAL submits the exact candidate version and returns without changing publishedVersionId or flow status.
- `FLW-R09` A successful publication disables the prior trigger source when needed, sets publishedVersionId inside a transaction, notifies workers and then changes status.
- `FLW-R10` A piece trigger republish is considered trigger-unchanged only when the trigger pieceName, triggerName, input and pieceVersion all match the previously published trigger while the requested status is ENABLED.
- `FLW-R11` CHANGE_STATUS to the current status is a no-op, but changing to a different status without publishedVersionId fails with publish-before-enable validation.
- `FLW-R12` Flow deletion uses operationStatus DELETING and asynchronous cleanup; project deletion cascades flow rows, versions and runs, while publishedVersion deletion is restricted by the flow relation.

**Stories:**
- `FLW-UC01` [P1] Editor creates a flow and prepares its first draft (FLW-R01, FLW-R02)
  - Given a unique external id in the project, when creation succeeds, then the flow is disabled and publishedVersionId is null
  - Given no external id, when creation succeeds, then the system generates one
  - Given a duplicate external id in a live flow, when creation is attempted, then validation rejects it
- `FLW-UC02` [P1] Editor modifies a flow after publication (FLW-R03, FLW-R04, FLW-R05)
  - Given latest version state LOCKED, when a step is edited, then a new DRAFT is cloned before the operation is applied
  - Given the clone is created but the edit is invalid, when the write fails, then the clone is deleted
  - Given two simultaneous edits, when they reach the service, then they execute one at a time under the same distributed lock
- `FLW-UC03` [P1] Editor publishes and enables a valid flow (FLW-R06, FLW-R07, FLW-R08, FLW-R09)
  - Given a missing trigger selection, when enablement is requested, then publication fails before changing status
  - Given the publish route is PUBLISH_NOW, when publication succeeds, then the locked version id becomes publishedVersionId
  - Given the publish route is NEEDS_APPROVAL, when publication is requested, then no immediate publication or status change occurs
- `FLW-UC04` [P2] Publisher republishes without unnecessary trigger churn (FLW-R09, FLW-R10)
  - Given only non-trigger steps changed, when republishing enabled, then republish and trigger-unchanged detection preserve the trigger registration path
  - Given the piece version changed, when republishing, then the trigger is not treated as unchanged

## pieces (PCE) - Integration piece metadata, version resolution, registry or archive installation, compatibility filtering and usage protection.
- **PieceMetadata**: id, name, authors, displayName, logoUrl, projectUsage, description, platformId, version, minimumSupportedRelease, maximumSupportedRelease, auth, actions, triggers, pieceType, categories, deprecated, packageType, archiveId, i18n
- **PiecePackage**: packageType, pieceType, pieceName, pieceVersion, archiveId, platformId
- States PieceMetadata: available -> installed -> deprecated | deleted
- `PCE-R01` PieceMetadata rows are uniquely identified by name, version and platformId; platformId null represents non-platform-scoped metadata.
- `PCE-R02` PackageType is ARCHIVE or REGISTRY, while PieceType is CUSTOM or OFFICIAL; private archives and custom registry packages carry platformId, but official registry packages do not.
- `PCE-R03` resolveExactVersion resolves the requested piece name and exact or wildcard version in the caller platform context rather than returning an unrelated platform's custom piece.
- `PCE-R04` Registry entries are filtered by the current server release using minimumSupportedRelease and maximumSupportedRelease before exact versions are selected.
- `PCE-R05` Installing a piece version persists metadata once per name, version and platform; repeated installation of the same row is idempotent or rejected by uniqueness rather than creating duplicates.
- `PCE-R06` projectUsage is a usage counter updated independently of the immutable metadata fields and is used to report how many projects depend on the piece.
- `PCE-R07` Only custom pieces can be deleted through the delete operation; official pieces are rejected with a validation error.
- `PCE-R08` A custom piece cannot be deleted while any flow still uses it; the error names one blocking flow or a bounded list of blocking flows.
- `PCE-R09` Deprecated pieces remain resolvable for existing flows but are hidden from normal listing unless includeHidden is requested.
- `PCE-R10` ARCHIVE piece metadata references a file through archiveId, and that archive file cannot be removed while the metadata row references it.

**Stories:**
- `PCE-UC01` [P1] Builder discovers and resolves a compatible piece version (PCE-R01, PCE-R03, PCE-R04, PCE-R09)
  - Given several registry versions, when the server release is outside a version's supported range, then that version is not selected
  - Given a deprecated piece, when hidden pieces are excluded, then normal listing omits it
  - Given a platform-scoped custom piece, when another platform resolves the same name, then it is not visible
- `PCE-UC02` [P1] Administrator installs a custom archive piece (PCE-R02, PCE-R05, PCE-R10)
  - Given an archive package and platform id, when installation succeeds, then metadata stores packageType ARCHIVE, pieceType CUSTOM and archiveId
  - Given the same name, version and platform is installed twice, when uniqueness is enforced, then only one metadata row exists
  - Given metadata references the archive, when file deletion is attempted directly, then referential integrity restricts it
- `PCE-UC03` [P1] Administrator removes an unused custom piece (PCE-R07, PCE-R08)
  - Given an official piece, when deletion is requested, then validation rejects it
  - Given a custom piece used by three flows, when deletion is requested, then the error explains the piece is still used
  - Given no flow uses the custom piece, when deletion succeeds, then all versions scoped to that platform and piece name are removed

## runs (RUN) - Durable execution records, queue dispatch, retries, cancellation, retention, archiving and parent-child runs.
- **FlowRun**: id, projectId, flowId, flowVersionId, environment, logsFileId, parentRunId, parentWaitpointId, dispatchIndex, failParentOnFailure, status, tags, startTime, finishTime, timeline, failedStep, archivedAt, stepNameToTest, stepsCount, triggeredBy
- **StepOutput**: stepName, status, input, output, errorMessage, durationMs
- States FlowRun: QUEUED -> RUNNING -> PAUSED -> RUNNING -> SUCCEEDED | FAILED | TIMEOUT | CANCELED | QUOTA_EXCEEDED | MEMORY_LIMIT_EXCEEDED | LOG_SIZE_EXCEEDED | INTERNAL_ERROR
- `RUN-R01` FlowRunStatus is one of FAILED, QUOTA_EXCEEDED, INTERNAL_ERROR, PAUSED, QUEUED, RUNNING, SUCCEEDED, MEMORY_LIMIT_EXCEEDED, TIMEOUT, CANCELED or LOG_SIZE_EXCEEDED.
- `RUN-R02` Terminal statuses are SUCCEEDED, TIMEOUT, FAILED, QUOTA_EXCEEDED, MEMORY_LIMIT_EXCEEDED, LOG_SIZE_EXCEEDED and CANCELED; INTERNAL_ERROR is terminal only when internal errors are not being ignored, while QUEUED, RUNNING and PAUSED are nonterminal.
- `RUN-R03` The failed-state family is FAILED, INTERNAL_ERROR, QUOTA_EXCEEDED, TIMEOUT and MEMORY_LIMIT_EXCEEDED.
- `RUN-R04` Cancellation is offered only for PAUSED and QUEUED runs by default, cascades to descendant child runs and is executed with bounded concurrency of 10.
- `RUN-R05` Archiving sets archivedAt but does not delete the run; normal list queries exclude archived rows unless includeArchived is true.
- `RUN-R06` Retry FROM_FAILED_STEP requeues the same run only when its current database status is a failed state, QUEUED or RUNNING; otherwise the retry fails as not retryable.
- `RUN-R07` Retry FROM_FAILED_STEP is forbidden for child or step-dispatched runs having parentWaitpointId or dispatchIndex; the user must retry the dispatching parent instead.
- `RUN-R08` Terminal runs outside the project execution-data retention window cannot be retried and produce FLOW_RUN_RETRY_OUTSIDE_RETENTION.
- `RUN-R09` Retry ON_LATEST_VERSION starts a new BEGIN execution using the latest locked flow version, preserving environment, parent linkage and failParentOnFailure.
- `RUN-R10` If the trigger step itself failed, retry resolves its output payload and executes the trigger again; otherwise the existing run resumes from the failed-step state.
- `RUN-R11` Parent-bound retry dispatch uses a thirty-second backoff when a parent run is blocked on the child run.
- `RUN-R12` Every run remains scoped to project, flow and immutable flowVersionId; a run does not silently migrate to a new version except through explicit ON_LATEST_VERSION retry creating another run.

**Stories:**
- `RUN-UC01` [P1] System executes a flow run through a durable lifecycle (RUN-R01, RUN-R02, RUN-R12)
  - Given a queued run, when a worker starts it, then status is nonterminal and progress remains queryable
  - Given execution succeeds, when completion is written, then finishTime is set and the status is terminal
  - Given a published flow changes later, when the old run is read, then flowVersionId still points at the executed version
- `RUN-UC02` [P1] User retries a failed run from the failed step (RUN-R06, RUN-R07, RUN-R08, RUN-R10)
  - Given a FAILED root run inside retention, when FROM_FAILED_STEP retry begins, then the row is conditionally requeued
  - Given a SUCCEEDED run, when FROM_FAILED_STEP retry begins, then FLOW_RUN_NOT_RETRYABLE is returned
  - Given a child dispatched run, when retry is attempted, then validation directs the user to retry the parent
  - Given the trigger failed, when retry is dispatched, then trigger execution begins again with its payload
- `RUN-UC03` [P1] User retries a run on the latest published definition (RUN-R09)
  - Given a newer locked version exists, when ON_LATEST_VERSION retry is used, then a new run starts against that latest version
  - Given the old run was a child, when the retry is created, then parent linkage and failParentOnFailure are retained
- `RUN-UC04` [P2] User cancels and archives queued work (RUN-R04, RUN-R05)
  - Given a queued parent with queued children, when cancellation succeeds, then parent and descendants are canceled
  - Given a running run, when default cancellation filtering is used, then it is not selected
  - Given archived runs exist, when default listing runs, then they are hidden without deletion

## approvals (APR) - Human input, publish approval routing, waitpoints, delayed resume and external completion signals.
- **Waitpoint**: id, flowRunId, projectId, type, version, status, stepName, resumeDateTime, responseToSend, workerHandlerId, httpRequestId, resumePayload, sealed, policy, deadLetteredAt
- **WaitpointSignal**: id, waitpointId, projectId, status, refId, sequence, label, result
- **FormResponse**: id, title, props, projectId, version
- **ChatUIResponse**: id, title, props, projectId, platformLogoUrl, platformName
- States Waitpoint: PENDING -> COMPLETED -> CONSUMED | dead_lettered
- `APR-R01` Pause types are DELAY, WEBHOOK and BARRIER; every waitpoint belongs to exactly one flow run and project.
- `APR-R02` A waitpoint is uniquely keyed by flowRunId and stepName, so repeated creation for the same paused step returns the existing waitpoint instead of duplicating it.
- `APR-R03` Waitpoint status progresses from PENDING to COMPLETED when a resume payload arrives and then to CONSUMED when the worker or resume path has taken ownership of it.
- `APR-R04` A completion update is conditional on status PENDING; if another delivery already completed or consumed the waitpoint, later duplicate signals are ignored.
- `APR-R05` Delay waitpoints may carry resumeDateTime, and requested deadlines are clamped so they do not exceed the containing flow run lifetime.
- `APR-R06` Webhook waitpoints can carry responseToSend and httpRequestId so the original HTTP caller receives the configured response when the run resumes or completes the pause.
- `APR-R07` Deadline sweeping scans indexed live PENDING rows with non-null resumeDateTime and dead-letters overdue waitpoints rather than relying only on in-memory timers.
- `APR-R08` Completed BARRIER waitpoints that remain undelivered are recovered by a separate indexed sweep, with stale or unrecoverable barriers marked deadLetteredAt.
- `APR-R09` A run failure discards unrelated non-barrier waitpoints for downstream steps, while barrier waitpoints and the failed step's own waitpoint are preserved according to the failure cleanup rule.
- `APR-R10` Public form lookup accepts only forms-piece triggers named form_submission or file_submission; chat lookup accepts only forms-piece trigger chat_submission.
- `APR-R11` Public human-input lookup uses the published version by default and returns not found when the flow is absent or unpublished unless draft lookup is explicitly requested.
- `APR-R12` Publish approval is a hook decision around publication: NEEDS_APPROVAL submits the flow version and requested status, while approval or rejection internals are owned by the implementing edition.

**Stories:**
- `APR-UC01` [P1] Engine pauses a run and later resumes it exactly once (APR-R01, APR-R02, APR-R03, APR-R04)
  - Given a run pauses at step approval, when the pause is created twice, then the same flowRunId and stepName waitpoint is reused
  - Given a resume signal arrives, when the row is PENDING, then it becomes COMPLETED with resumePayload
  - Given duplicate signals race, when one completion succeeds, then the loser does not overwrite the completed payload
  - Given the worker consumes the completion, when delivery finishes, then status becomes CONSUMED
- `APR-UC02` [P1] Delay or webhook pause survives worker restart (APR-R05, APR-R06, APR-R07)
  - Given a delayed resume time, when the process restarts, then the deadline sweep can rediscover the pending row from the database
  - Given a webhook pause configured with a response, when resume occurs, then responseToSend is available for the waiting HTTP request
  - Given a requested deadline beyond the run lifetime, when the waitpoint is created, then the deadline is clamped
- `APR-UC03` [P1] External user opens a public form or chat experience (APR-R10, APR-R11)
  - Given a published form_submission trigger, when a public form is requested, then form props and resolved piece version are returned
  - Given an unpublished flow without draft mode, when a public form is requested, then not found is returned
  - Given a non-forms trigger, when a public chat is requested, then not found is returned
- `APR-UC04` [P2] Publish request requires approval in an approving edition (APR-R12)
  - Given routePublish returns NEEDS_APPROVAL, when publish is requested, then the candidate version and requested status are submitted for approval
  - Given approval is pending, when the core service returns, then publishedVersionId and flow status are unchanged

## Non-functional
- `NF01` Flow draft writes and status changes are serialized with distributed locks so concurrent editors or publishers cannot interleave mutations of the same flow.
- `NF02` Piece registry lookups are cached and deduplicated while metadata records carry minimum and maximum supported server releases for compatibility filtering.
- `NF03` Run list queries are indexed for project, environment, flow, status, creation time and archive state rather than scanning all executions.
- `NF04` Waitpoint deadline recovery uses database indexes over live pending deadlines and undelivered completed barriers instead of worker memory alone.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream main at commit 6ca2e08; coverage is partial and centered on flows, pieces, runs and approvals.
- `A02` Enterprise hooks are described only at their public seams; internals of enterprise approval policy, billing and managed authorization remain out of scope.
- `A03` Actor names collapse project and platform permission variants into the broader admin, editor and viewer families used by the spec.

## Constraints
- **team**: Activepieces upstream team and community
- **deadline**: na: open-source platform with continuous releases
- **budget_monthly**: na: self-hosted open-source deployment
- **infra_allowed**: ['PostgreSQL (pgvector image)', 'Redis 7 for BullMQ queue and locks', 'Docker Compose app+worker', 'Kubernetes via upstream Helm chart']
- **infra_forbidden**: ['SQLite-only persistence', 'MySQL-only persistence', 'external SaaS queue as sole broker']

## Technical plan
- **api**: TypeScript Fastify server (packages/server/api) exposing REST + Socket.IO endpoints
- **engine**: Deno-based flow engine (packages/server/engine) executing piece actions inside an isolate
- **queue**: BullMQ on Redis for run dispatch, retries and scheduled triggers
- **database**: PostgreSQL (pgvector image) via TypeORM for flows, runs, pieces and waitpoints
- **workers**: AP_CONTAINER_TYPE=WORKER processes pulling jobs from the same Redis queues
- **frontend**: React web app (packages/web) for flow editing, run inspection and approvals
- **pieces**: installable piece packages fetched from the community piece registry
- `D01` Publish flows as immutable FlowVersion snapshots; draft edits clone a new draft away from the locked published version
  - because: FLW rules require published runs to keep executing the exact version they started on while drafts keep evolving
  - rejected: single mutable flow document edited in place
  - accepted_loss: version proliferation needs retention and clone-on-write bookkeeping
  - revisit_when: flow definitions grow large enough that cloning costs matter
- `D02` Execute runs asynchronously through BullMQ queues on Redis with worker replicas
  - because: RUN rules require queueing, retries, cancellation and parent-child dispatch across horizontally scaled workers
  - rejected: synchronous in-request execution of flows
  - accepted_loss: Redis becomes a hard runtime dependency and queue depth must be monitored
  - revisit_when: a deployment cannot tolerate the Redis dependency
- `D03` Model human pauses as Waitpoint rows with resume dates and signals instead of blocking worker threads
  - because: NF04 and APR rules require deadline recovery via DB indexes over pending deadlines, independent of worker memory
  - rejected: long-lived in-memory suspensions inside the engine
  - accepted_loss: resume latency depends on the sweeper interval
  - revisit_when: sub-second resume latency becomes a requirement
- `D04` Run untrusted piece code inside a Deno isolate sandbox provided by the engine
  - because: pieces are third-party installable packages; the isolate confines their filesystem and network access
  - rejected: executing pieces in the API process with full privileges
  - accepted_loss: piece code is limited to the isolate's Deno APIs and permissions model
  - revisit_when: a piece needs capabilities the isolate cannot grant

## Data model
- **Flow**: id, projectId, folderId, status, externalId, publishedVersionId, metadata, operationStatus, timeSavedPerRun, ownerId, templateId, createdBy, workerGroupId
  - folderId -> Folder (many-to-one)
  - publishedVersionId -> FlowVersion (many-to-one)
- **FlowVersion**: id, flowId, displayName, schemaVersion, trigger, connectionIds, agentIds, updatedBy, valid, state, backupFiles, notes
  - flowId -> Flow (many-to-one)
- **Folder**: id, projectId, displayName
- **PieceMetadata**: id, name, authors, displayName, logoUrl, projectUsage, description, platformId, version, minimumSupportedRelease, maximumSupportedRelease, auth, actions, triggers, pieceType, categories, deprecated, packageType, archiveId, i18n
- **PiecePackage**: packageType, pieceType, pieceName, pieceVersion, archiveId, platformId
- **FlowRun**: id, projectId, flowId, flowVersionId, environment, logsFileId, parentRunId, parentWaitpointId, dispatchIndex, failParentOnFailure, status, tags, startTime, finishTime, timeline, failedStep, archivedAt, stepNameToTest, stepsCount, triggeredBy
  - flowId -> Flow (many-to-one)
  - flowVersionId -> FlowVersion (many-to-one)
  - parentRunId -> FlowRun (many-to-one)
  - parentWaitpointId -> Waitpoint (many-to-one)
- **StepOutput**: stepName, status, input, output, errorMessage, durationMs
- **Waitpoint**: id, flowRunId, projectId, type, version, status, stepName, resumeDateTime, responseToSend, workerHandlerId, httpRequestId, resumePayload, sealed, policy, deadLetteredAt
  - flowRunId -> FlowRun (many-to-one)
- **WaitpointSignal**: id, waitpointId, projectId, status, refId, sequence, label, result
  - waitpointId -> Waitpoint (many-to-one)
- **FormResponse**: id, title, props, projectId, version
- **ChatUIResponse**: id, title, props, projectId, platformLogoUrl, platformName

## Contracts
- Contract `flow_publish` [http] flows -> pieces -> runs (FLW-R05, FLW-R06, FLW-R07, FLW-R08, FLW-R09, FLW-R10, PCE-R02, RUN-R01)
- Contract `run_enqueue` [queue] flows -> runs (RUN-R02, RUN-R03, RUN-R04, RUN-R05, RUN-R06, RUN-R07)
  - idempotency: run ids are unique per dispatch; retried enqueues dedupe by run id
  - on_failure: failed enqueue leaves the flow run in a retryable failed state surfaced in the run list
- Contract `waitpoint_signal` [http] approvals -> runs -> flows (APR-R01, APR-R02, APR-R03, APR-R04, APR-R05, APR-R06, APR-R07, APR-R08)
- Contract `waitpoint_deadline_sweep` [job] approvals -> runs (APR-R09, APR-R10, APR-R11, APR-R12, RUN-R08, RUN-R09)
  - on_failure: expired waitpoints are dead-lettered and the parent run fails or resumes per its policy
- Contract `piece_install` [http] pieces -> flows -> runs (PCE-R01, PCE-R03, PCE-R04, PCE-R05, PCE-R06, PCE-R07, PCE-R08, PCE-R09, PCE-R10, FLW-R11, FLW-R12)

---
Gate status: OK
