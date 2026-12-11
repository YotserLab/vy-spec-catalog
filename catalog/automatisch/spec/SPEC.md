# Spec (generated; do not edit)

**Self-hostable automation platform where users build flows of trigger plus action steps that call third-party apps, with webhook, scheduler and polling triggers.**  (size M)

**Users:** automation_builder: User who designs flows, connects app credentials and publishes them; admin: Instance administrator who manages users, roles, app catalog and instance configuration; api_client: External system calling the REST API or MCP endpoint with an API token; webhook_sender: Third-party service or end user POSTing to a flow's webhook endpoint

**Scope:** flow definition with ordered trigger and action steps, folders and publish lifecycle; step structure types single, paths and branch with parent-child validation; execution engine iterating trigger items through action steps with per-step records; built-in and third-party apps exposing triggers and actions resolved by key; connections storing app credentials with verification, draft and OAuth client support; inbound webhook endpoints synchronous and asynchronous, scheduler and polling triggers; REST API v1 for flows, executions, apps, templates and users behind API tokens

**Out of scope:** frontend dashboard screens, form rendering and React components; billing plans, subscriptions, trials and quota pricing details beyond run gating; enterprise SSO/SAML, RBAC internals and license enforcement mechanics; individual app connector implementations beyond their trigger/action contract; MCP server tool internals beyond flow invocation results; email delivery, template marketplace and import/export file formats

## flows (FLW) - Flow definitions with ordered steps, folders, publish lifecycle, execution intervals and cloud quota gating.
- **Flow**: id, name, user_id, folder_id, remote_webhook_id, active, execution_interval, published_at, deleted_at, created_at, updated_at
- **Step**: id, flow_id, key, name, app_key, type, structural_type, parent_step_id, branch_conditions, connection_id, status, position, parameters, webhook_path, deleted_at
- **Folder**: id, name, user_id
- States Flow: draft -> published -> paused -> published | deleted
- States Step: incomplete -> completed
- `FLW-R01` A flow requires a name and belongs to a user; a new flow is created with an initial trigger step at position 1 and an action step at position 2.
- `FLW-R02` Publishing or activating a flow is rejected while any step has status incomplete, and a flow must keep at least one trigger and one action step.
- `FLW-R03` Steps are ordered by position within a flow, inserting a step after another shifts the positions of all following steps.
- `FLW-R04` A step is either type action or trigger, has structural type single, paths or branch, and a branch step requires at least one branch condition.
- `FLW-R05` A step may only be a child of a parent step whose structural type is branch or paths.
- `FLW-R06` A flow's execution interval is one of 1, 2, 5, 10, 15, 30 or 60 minutes with default 15; without a valid license it is forced to 15 minutes.
- `FLW-R07` Publishing a non-webhook flow registers a repeatable background job keyed by the flow id using the trigger's own interval when defined, otherwise the flow execution interval as a cron pattern.
- `FLW-R08` Unpublishing a polling or scheduler flow removes its repeatable job, while webhook triggers call registerHook on publish and unregisterHook on unpublish.
- `FLW-R09` Publishing sets published_at, and the derived status is draft when inactive, paused when the owner cannot run flows, otherwise published.
- `FLW-R10` A flow may be assigned to a folder owned by the same user, or to no folder.
- `FLW-R11` Flows, steps and folders are soft-deleted via deleted_at rather than removed.
- `FLW-R12` In cloud mode a non-test run is blocked when the owner is in trial-expired state without an active subscription inside plan quota.
- `FLW-R13` Flow listing filters by name substring, published or draft status, folder including the no-folder case, and owner, ordered by active descending then updated_at descending.
- `FLW-R14` A flow can be exported and imported as JSON carrying its steps and configuration.

**Stories:**
- `FLW-UC01` [P1] Builder creates a flow and publishes it (FLW-R01, FLW-R02, FLW-R07, FLW-R09)
  - Given a new flow, when it is created, then it contains a trigger step at position 1 and an action step at position 2 in draft status
  - Given a flow with an incomplete step, when the builder tries to publish, then validation rejects with incomplete steps
  - Given a complete polling flow, when the builder publishes it, then a repeatable job keyed by the flow id is registered
- `FLW-UC02` [P1] Builder organizes flows into folders (FLW-R10, FLW-R11)
  - Given two folders owned by the builder, when a flow is assigned to one, then the folder reference is stored
  - Given a folder owned by another user, when the builder assigns it, then the lookup fails
- `FLW-UC03` [P2] Builder edits step order and structure (FLW-R03, FLW-R04, FLW-R05)
  - Given steps at positions 2 and 3, when a step is inserted after position 2, then the old steps shift to positions 3 and 4
  - Given a branch step without conditions, when it is saved, then validation rejects it
  - Given a single-type parent, when a step tries to attach under it, then validation rejects the parent structural type
- `FLW-UC04` [P2] Builder configures how often a flow runs (FLW-R06, FLW-R07)
  - Given a valid license, when the builder sets interval 5, then the flow schedules every 5 minutes
  - Given no valid license, when the builder sets interval 1, then the stored interval is forced to 15
- `FLW-UC05` [P3] Builder unpublishes a flow to stop scheduled runs (FLW-R08, FLW-R09)
  - Given a published polling flow, when the builder unpublishes it, then its repeatable job is removed and status becomes draft
  - Given a published webhook flow, when the builder unpublishes it, then the remote hook is unregistered

## executions (EXE) - Execution records produced per trigger item, per-step results, failure semantics, resume via delay and synchronous responses.
- **Execution**: id, flow_id, test_run, internal_id, status, deleted_at, created_at
- **ExecutionStep**: id, execution_id, step_id, data_in, data_out, status, error_details, deleted_at
- States Execution: running -> success | failure
- States ExecutionStep: pending -> success | failure
- `EXE-R01` Each processed trigger item creates one Execution with a test_run flag and a successful trigger ExecutionStep storing the step parameters as data_in and the raw item as data_out.
- `EXE-R02` Each action step appends an ExecutionStep recording computed parameters as data_in, raw output as data_out on success, and error details with status failure on error.
- `EXE-R03` Errors classified as early exit or already processed are not recorded as step failures.
- `EXE-R04` The parent Execution status is set to failure when its step is a failure and success otherwise, updated on every inserted step.
- `EXE-R05` When the trigger produces multiple initial data items, the engine creates one Execution per item and iterates them in reverse order.
- `EXE-R06` A failed action step does not stop the flow; iteration continues with the next step unless a filter or response step ends it.
- `EXE-R07` A filter step whose output is falsy stops the flow, returning HTTP 422 to synchronous webhook callers.
- `EXE-R08` A delay action on an asynchronous non-test run enqueues a resume job with the computed delay and returns, continuing the same execution at the next step.
- `EXE-R09` A respondWith or respondWithVoiceXml action returns its statusCode, headers and body to a synchronous webhook caller.
- `EXE-R10` Trigger items whose meta.internalId was already processed in the same execution are skipped via an already-processed signal in non-test runs.
- `EXE-R11` Test runs process only the first initial data item, can stop at a chosen step, and webhook or forms test runs replay the last stored execution step output.
- `EXE-R12` An error while gathering trigger initial data still creates an Execution with a failed trigger ExecutionStep carrying the error details.
- `EXE-R13` Each successful non-test ExecutionStep increments the owner's monthly consumed task count where cloud quotas apply.
- `EXE-R14` Executions can be filtered by flow name substring, status success or failure, and creation date range.

**Stories:**
- `EXE-UC01` [P1] A webhook triggers a flow and each step records its result (EXE-R01, EXE-R02, EXE-R04)
  - Given an active webhook flow, when a request arrives, then an Execution and a successful trigger ExecutionStep are created
  - Given an action step that throws, when it runs, then its ExecutionStep has status failure with error details while the Execution reflects the failure
  - Given all steps succeed, when the last step completes, then the Execution status is success
- `EXE-UC02` [P1] Builder runs a test execution of a flow (EXE-R11, EXE-R01)
  - Given a draft flow, when the builder test-runs it, then only the first trigger item is processed and the run is flagged test_run
  - Given a webhook trigger test run, when no prior output exists, then the trigger step produces no items
- `EXE-UC03` [P1] Platform handles a failing action without losing the execution record (EXE-R02, EXE-R06, EXE-R14)
  - Given an action step that fails, when the error is captured, then the step records failure details and iteration continues to the next step
  - Given a failed execution, when the builder lists executions with status failure, then it appears in the filtered list
- `EXE-UC04` [P2] Flow pauses itself with a delay step and resumes later (EXE-R08)
  - Given an asynchronous published flow reaching a delay step, when the delay elapses, then a resume job continues the same execution at the next step
  - Given a synchronous webhook flow, when it reaches a delay step, then the delay does not defer the response path
- `EXE-UC05` [P2] Synchronous webhook caller receives the flow's response (EXE-R07, EXE-R09)
  - Given a sync webhook flow with respondWith, when the request arrives, then the caller receives the step's status code, headers and body
  - Given the data is filtered out, when the filter step evaluates falsy, then the caller receives 422
- `EXE-UC06` [P3] Polling trigger emits many items in one run (EXE-R05, EXE-R10)
  - Given a trigger emitting 3 new items, when the flow runs, then 3 separate Executions are created
  - Given an item whose internalId was already processed, when it is emitted again, then it is skipped

## apps (APP) - App catalog of triggers and actions, connections storing credentials with verification, OAuth clients and webhook signature checks.
- **AppDefinition**: key, name, supports_connections, triggers, actions, auth
- **Connection**: id, key, data, formatted_data, user_id, oauth_client_id, verified, draft, deleted_at
- **OAuthClient**: id, formatted_auth_defaults, user_id
- States Connection: draft -> verified | unverified
- `APP-R01` Apps are code-defined modules resolved by appKey and command key exposing triggers and actions; a step with unknown appKey or key resolves no command.
- `APP-R02` A trigger definition must declare a pollInterval, be of type webhook, or be a scheduler or MCP trigger key, otherwise the app fails to load.
- `APP-R03` A connection stores credentials in data and formatted_data, belongs to a user, optionally references an OAuth client, and carries verified and draft flags.
- `APP-R04` Verifying a connection runs the app's credential verification and sets verified true and draft false on success.
- `APP-R05` An inbound webhook to a flow whose trigger app is not webhook or forms is rejected with 401 when the connection's verifyWebhook check fails.
- `APP-R06` Apps declaring supportsConnections false, such as webhook, scheduler, delay, filter and datastore, require no connection to run.
- `APP-R07` Resetting a connection clears formatted_data except for screenName and leaves credentials for re-entry.
- `APP-R08` OAuth client defaults are merged into a connection's formatted_data when the connection references that client.
- `APP-R09` Step parameters are computed at run time from the step's setup and dynamic fields merged with prior execution step outputs.
- `APP-R10` Apps without a verifyWebhook auth hook accept webhook requests without signature verification.

**Stories:**
- `APP-UC01` [P1] Builder connects a third-party app account (APP-R03, APP-R04, APP-R08)
  - Given app credentials submitted, when verification succeeds, then the connection is stored verified and not draft
  - Given an OAuth-based app, when the builder picks an OAuth client, then its auth defaults merge into the connection data
  - Given a connection referencing an OAuth client, when the client is removed, then the connection keeps working with stored credentials
- `APP-UC02` [P1] Platform verifies webhook signatures for connected apps (APP-R05, APP-R06, APP-R10)
  - Given a flow triggered by a connected app's webhook, when the signature check fails, then the request is rejected with 401
  - Given a built-in webhook app flow, when any request arrives, then no connection check is required
  - Given an app without verifyWebhook, when a webhook arrives, then verification passes by default
- `APP-UC03` [P2] Builder resets a broken connection (APP-R07)
  - Given a connection with a screenName, when it is reset, then formatted_data keeps only screenName for re-authentication
- `APP-UC04` [P2] Engine resolves app commands at run time (APP-R01, APP-R09)
  - Given a step referencing appKey github and a trigger key, when the flow runs, then the matching trigger command executes
  - Given prior execution steps with outputs, when an action computes parameters, then dynamic fields resolve against those outputs

## triggers (TRG) - Trigger kinds — inbound webhooks synchronous and asynchronous, scheduler and polling intervals, remote webhook subscriptions, forms and MCP.
- **TriggerStep**: id, flow_id, app_key, key, parameters, webhook_path, connection_id
- **WebhookEndpoint**: flow_id, path, remote_webhook_id
- States WebhookEndpoint: registered -> unregistered
- `TRG-R01` POST, PUT, PATCH and GET requests to the flow webhook endpoint queue an asynchronous execution and answer 204; the /sync variant runs inline and returns the respondWith output.
- `TRG-R02` A webhook request for an unpublished flow executes as a test run rather than a real execution.
- `TRG-R03` The webhook request body, headers and query are passed to the trigger as the request payload, and the built-in catch-raw-webhook trigger wraps them with a random internal id.
- `TRG-R04` Scheduler triggers everyNMinutes, everyHour, everyDay, everyWeek and everyMonth compute their cron pattern from trigger parameters.
- `TRG-R05` Polling triggers declare a pollInterval in minutes and are scheduled through the same repeatable-job mechanism as interval flows.
- `TRG-R06` Third-party triggers may register a remote webhook subscription on publish, stored as remote_webhook_id on the flow, and unregister it on unpublish.
- `TRG-R07` A forms trigger exposes a public form carrying the webhook URL and optional async redirect URL.
- `TRG-R08` An MCP trigger runs the flow as an MCP tool and returns a success payload with data or an error message.
- `TRG-R09` On cloud instances, webhook requests are rejected with 422 before execution when the flow owner's quota is exceeded and the run is not a test.
- `TRG-R10` Webhook routes accept any origin via CORS and cap the request body at the configured size limit while retaining the raw body.

**Stories:**
- `TRG-UC01` [P1] Third-party service calls a flow webhook (TRG-R01, TRG-R02, TRG-R03, TRG-R10)
  - Given an active webhook flow, when a POST arrives, then the endpoint answers 204 and the execution is queued with body, headers and query
  - Given an inactive flow, when a POST arrives, then the run is flagged as a test run
  - Given an oversized body, when the request arrives, then it is rejected by the body size limit
- `TRG-UC02` [P1] Synchronous webhook caller gets the flow response (TRG-R01, TRG-R07)
  - Given a sync webhook flow ending in respondWith, when the request arrives, then the HTTP response carries the step's status, headers and body
- `TRG-UC03` [P1] Scheduler trigger fires a flow on a cron pattern (TRG-R04, TRG-R05)
  - Given a published flow with an every-day scheduler trigger, when the cron time arrives, then the flow executes with schedule metadata
  - Given a polling trigger with pollInterval 15, when the flow is published, then it repeats every 15 minutes
- `TRG-UC04` [P2] App webhook subscription lifecycle follows publish state (TRG-R06, FLW-R08)
  - Given a third-party trigger with registerHook, when the flow is published, then the remote subscription is created and its id stored on the flow
  - Given the same flow unpublished, when unpublish runs, then the remote subscription is removed
- `TRG-UC05` [P2] Public form collects submissions into a flow (TRG-R07, TRG-R03)
  - Given a forms trigger flow, when the public form is fetched, then it exposes the webhook URL and async redirect URL
  - Given a form submission, when it posts to the webhook, then the submission becomes the trigger payload
- `TRG-UC06` [P3] MCP client invokes a flow as a tool (TRG-R08, TRG-R09)
  - Given an MCP-enabled flow, when a tool call arrives, then the flow runs and returns mcpSuccess with data or mcpError
  - Given a quota-exceeded cloud owner, when a webhook arrives for a non-test run, then the request is rejected with 422

## api (API) - REST API v1 and MCP endpoint authenticated by API tokens for managing flows, executions, apps, templates and users.
- **ApiToken**: id, user_id, token, deleted_at, created_at
- States ApiToken: active -> revoked
- `API-R01` The REST API is mounted under /api/v1 and every route requires a valid API token belonging to a user.
- `API-R02` An API token is 48 random bytes encoded as hex, giving 96 characters, and is generated on creation.
- `API-R03` The v1 API is enterprise-gated; on non-enterprise instances the routes are unavailable.
- `API-R04` Flow endpoints support list, create, get, delete and status update; executions support list and get; apps, templates, users and user-invitations have their own routers.
- `API-R05` The MCP router is mounted separately under /api/v1/mcp and also requires enterprise mode.
- `API-R06` OpenAPI documentation for the v1 API is maintained alongside the routes.

**Stories:**
- `API-UC01` [P1] API client manages flows programmatically (API-R01, API-R02, API-R04)
  - Given a valid API token, when the client lists flows, then only flows owned by the token's user are returned
  - Given an invalid or missing token, when the client calls any v1 route, then authentication fails
  - Given a created API token, when inspected, then it is a 96-character hex string
- `API-UC02` [P2] API client reads execution history (API-R01, API-R04)
  - Given executions exist, when the client lists them, then results can be filtered by flow name, status and date range
  - Given an execution id, when the client fetches it, then its steps with data_in, data_out and error details are returned
- `API-UC03` [P3] Instance exposes the API contract (API-R03, API-R06)
  - Given an enterprise instance, when the client opens the OpenAPI document, then the v1 endpoints are documented
  - Given a non-enterprise instance, when the client calls /api/v1, then the router is unavailable

## Non-functional
- `NF01` Flow execution is queued through Redis-backed BullMQ workers; synchronous webhook flows run inline and return the respondWith output.
- `NF02` Executions and execution steps are append-only records per run; the parent execution status mirrors the latest step status.
- `NF03` User data is scoped by owner; folders, flows and connections are only reachable through their owning user.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream automatisch/automatisch at commit 41f3c56a163103cae761bb44f03638cb84e859ee on the main branch.
- `A02` Files suffixed .ee. are enterprise-licensed; their API surface is described where it gates platform behavior but license enforcement is out of scope.
- `A03` The repository license is AGPL-3.0 for community files with a separate commercial enterprise license for .ee. files.

## Constraints
- **team**: upstream community (automatisch/automatisch), open-source automation platform
- **deadline**: na: community project with no delivery deadline
- **budget_monthly**: na: free self-hosted software; AGPL core with separately licensed enterprise extras
- **infra_allowed**: ['postgresql database', 'redis for bullmq job queues', 'single-node docker compose deployment']
- **infra_forbidden**: ['kafka', 'service-mesh']

## Technical plan
- **backend**: Node.js + Express REST API (packages/backend/src/server)
- **database**: PostgreSQL via Knex migrations and Objection ORM models
- **queue**: BullMQ on Redis for flow executions, repeatable scheduler jobs and delayed resumes
- **sandbox**: isolated-vm for executing app-provided code safely
- **auth**: API tokens (48-byte hex) for REST/MCP; session auth for the web app; OAuth clients for connections
- **integrations**: axios HTTP client, xmlrpc, fast-xml-parser, oauth-1.0a for app connectors
- **frontend**: React SPA in packages/web
- **extras**: MCP server (@modelcontextprotocol/sdk), langchain agents, Sentry, rudderstack analytics
- `D01` PostgreSQL with Knex + Objection ORM for all domain state
  - because: flows, steps, executions and connections are relational; constraints.infra_allowed lists postgresql
  - rejected: a document store for flow definitions
  - accepted_loss: schema migrations are required for every model change
  - revisit_when: the deployment target moves away from Postgres
- `D02` BullMQ on Redis for executions, repeatable jobs and delayed resumes
  - because: the execution engine needs retries, scheduling and per-step isolation; redis is already required per constraints.infra_allowed
  - rejected: in-process timers and setTimeout for scheduling
  - accepted_loss: redis becomes a hard runtime dependency
  - revisit_when: queue throughput outgrows a single redis instance
- `D03` isolated-vm sandbox for running app-provided trigger/action code
  - because: third-party app code must not compromise the host process
  - rejected: eval or require inside the main Node process
  - accepted_loss: sandboxed code cannot use all Node APIs
  - revisit_when: apps need capabilities the sandbox cannot provide
- `D04` All trigger kinds (webhook, scheduler, polling, MCP, forms) normalized into one trigger step contract
  - because: the execution engine iterates trigger items through action steps uniformly (EXE-R01, EXE-R05)
  - rejected: a separate engine per trigger type
  - accepted_loss: polling triggers add latency bounded by pollInterval
  - revisit_when: near-real-time polling becomes a requirement

## Data model
- **Flow**: id, name, user_id, folder_id, remote_webhook_id, active, execution_interval, published_at, deleted_at, created_at, updated_at
  - folder_id -> Folder (many-to-one)
  - flow_id -> Step (one-to-many)
  - flow_id -> TriggerStep (one-to-many)
  - remote_webhook_id -> WebhookEndpoint (one-to-one)
  - flow_id -> Execution (one-to-many)
- **Step**: id, flow_id, key, name, app_key, type, structural_type, parent_step_id, branch_conditions, connection_id, status, position, parameters, webhook_path, deleted_at
  - flow_id -> Flow (many-to-one)
  - parent_step_id -> Step (many-to-one)
  - connection_id -> Connection (many-to-one)
  - step_id -> ExecutionStep (one-to-many)
- **TriggerStep**: id, flow_id, app_key, key, parameters, webhook_path, connection_id
  - flow_id -> Flow (many-to-one)
  - id -> Step (one-to-one)
  - connection_id -> Connection (many-to-one)
- **WebhookEndpoint**: flow_id, path, remote_webhook_id
  - flow_id -> Flow (many-to-one)
- **Folder**: id, name, user_id
  - folder_id -> Flow (one-to-many)
- **Execution**: id, flow_id, test_run, internal_id, status, deleted_at, created_at
  - flow_id -> Flow (many-to-one)
  - execution_id -> ExecutionStep (one-to-many)
- **ExecutionStep**: id, execution_id, step_id, data_in, data_out, status, error_details, deleted_at
  - execution_id -> Execution (many-to-one)
  - step_id -> Step (many-to-one)
- **AppDefinition**: key, name, supports_connections, triggers, actions, auth
  - key -> Connection (one-to-many)
- **Connection**: id, key, data, formatted_data, user_id, oauth_client_id, verified, draft, deleted_at
  - key -> AppDefinition (many-to-one)
  - oauth_client_id -> OAuthClient (many-to-one)
  - connection_id -> Step (one-to-many)
  - connection_id -> TriggerStep (one-to-many)
- **OAuthClient**: id, formatted_auth_defaults, user_id
  - oauth_client_id -> Connection (one-to-many)
- **ApiToken**: id, user_id, token, deleted_at, created_at

## Contracts
- Contract `rest-api-v1` [http] ['flows', 'executions', 'apps', 'triggers'] -> api clients (API-R01, API-R02, API-R04, API-R06)
  - idempotency: GET endpoints are read-only; status updates are explicit PUTs (API-R04)
- Contract `mcp-endpoint` [http] ['flows', 'triggers'] -> MCP clients (API-R05, TRG-R08)
  - idempotency: MCP tool calls run the flow; test runs and webhook semantics bound side effects (TRG-R08)
- Contract `webhook-trigger` [http] triggers -> webhook senders (TRG-R01, TRG-R02, TRG-R03, TRG-R10, APP-R05)
  - idempotency: each request queues an async execution; unpublished flows run as test runs (TRG-R01, TRG-R02)
- Contract `scheduler-polling` [job] triggers -> flows -> executions (TRG-R04, TRG-R05, FLW-R06, FLW-R07, FLW-R08)
  - idempotency: repeatable BullMQ jobs keyed by flow id; publish/unpublish registers or removes them (FLW-R07, FLW-R08)
  - on_failure: failed job runs mark the Execution failed; the next scheduled tick retries (EXE-R12)
- Contract `flow-execution-engine` [job] flows -> executions -> third-party apps (EXE-R01, EXE-R02, EXE-R04, EXE-R06, EXE-R10)
  - idempotency: trigger items deduplicated by meta.internalId within an execution (EXE-R10)
  - on_failure: failed steps do not stop the flow unless filtered; parent Execution records failure (EXE-R04, EXE-R06, EXE-R07)
- Contract `delayed-resume` [job] executions -> flows (EXE-R08)
  - idempotency: delay actions enqueue a resume job with computed delay; duplicates collapse per internalId (EXE-R08)
  - on_failure: resume job failure leaves the Execution in its last recorded step status for inspection
- Contract `app-action-dispatch` [http] executions -> third-party apps (APP-R01, APP-R09, EXE-R02, EXE-R06)
  - idempotency: step parameters computed per run; action results recorded as ExecutionStep data_out (APP-R09, EXE-R02)
  - on_failure: action errors are recorded on the ExecutionStep and the flow continues (EXE-R06)
- Contract `oauth-connection-flow` [http] apps -> OAuth providers (APP-R03, APP-R04, APP-R08, APP-R10)
  - idempotency: OAuth client defaults merged into formatted_data; verification sets verified flag (APP-R04, APP-R08)
  - on_failure: failed verification leaves the connection as draft for retry (APP-R04)
- Contract `remote-webhook-subscription` [job] triggers -> third-party apps (TRG-R06, FLW-R07, FLW-R08)
  - idempotency: subscription registered once per publish, removed on unpublish (TRG-R06)
  - on_failure: subscription failure leaves remote_webhook_id unset; webhook triggers still work

---
Gate status: OK
