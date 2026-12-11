# Spec (generated; do not edit)

**Keep ingests alerts from many monitoring tools, deduplicates and correlates them into incidents, and runs declarative YAML workflows that notify, ticket and remediate.**  (size L)

**Users:** admin: Tenant administrator with full read/write/delete/update/execute scopes; noc: NOC analyst with read scope plus workflow execution, able to self-assign incidents; ingest-key: API key holding the webhook role, used by external systems to push alerts; workflow-key: API key holding the workflowrunner role, used to trigger workflows via API

**Scope:** alert ingestion via generic and provider-specific event endpoints; alert fingerprinting, deduplication rules and enrichment; YAML-defined workflows with triggers, steps, conditions, foreach, throttle and actions; incidents created by CEL rules with grouping, thresholds and resolution policies; alert provider installation, webhook challenges and OAuth2 flows; RBAC roles and tenant API keys for authentication; maintenance windows and alert audit trail

**Out of scope:** keep-ui frontend internals and screen states; topology service-graph processing internals; AI features (summaries, predictions, suggestions) internals; observability stack configuration (otel, prometheus, elk); enterprise-edition (ee) licensed features

## alerts (ALT) - Alert ingestion, fingerprinting, deduplication rules, enrichment, statuses and maintenance windows.
- **Alert**: id, tenantId, timestamp, providerType, providerId, event, fingerprint, alertHash, status, lastReceived
- **LastAlert**: tenantId, fingerprint, alertId, alertHash, timestamp, firstTimestamp
- **AlertEnrichment**: id, tenantId, alertFingerprint, enrichments, timestamp
- **AlertDeduplicationRule**: id, tenantId, name, providerType, providerId, fingerprintFields, ignoreFields, fullDeduplication, enabled
- **AlertAudit**: tenantId, fingerprint, userId, action, description, timestamp
- States Alert: firing -> acknowledged | resolved | suppressed | maintenance | pending
- `ALT-R01` Every ingested alert belongs to a tenant and records provider type, provider id, the raw event payload and a receive timestamp.
- `ALT-R02` The alert fingerprint groups occurrences of the same problem; without fingerprint fields the alert name is the fingerprint.
- `ALT-R03` With fingerprint fields configured, the fingerprint is the SHA-256 hex digest of the configured field values; unmatched fields are skipped.
- `ALT-R04` If none of the configured fingerprint fields exist on the alert, all alerts of that provider share the same fingerprint and a warning is logged.
- `ALT-R05` The alert hash is a SHA-256 of the alert JSON after removing the rule's ignore fields; the default rule ignores only lastReceived.
- `ALT-R06` An alert is a full duplicate when its hash equals the last alert hash stored for its fingerprint, flagging isFullDuplicate.
- `ALT-R07` An alert is a partial duplicate when the fingerprint was seen before but the hash differs, flagging isPartialDuplicate.
- `ALT-R08` A custom deduplication rule is matched by provider id and provider type; providers without one fall back to the default full-deduplication rule.
- `ALT-R09` Rules are evaluated in order and stop at the first rule that marks the alert as a duplicate; each evaluation logs a deduplication event of type full, partial or none.
- `ALT-R10` Alert status is one of firing, resolved, acknowledged, suppressed, pending and maintenance; resolved alerts drive incident resolution.
- `ALT-R11` The LastAlert table stores the most recent alert per tenant and fingerprint together with its hash, used for dedup comparison and last-received enrichment.
- `ALT-R12` Enrichments are stored per alert fingerprint as arbitrary key-values and are disposed once consumed or when a new alert for the fingerprint arrives.
- `ALT-R13` A maintenance window whose CEL matches an alert marks it maintenance or suppressed depending on the rule, or ignores it when the status is in ignore_statuses.
- `ALT-R14` Acknowledging, dismissing or enriching an alert writes an audit record with actor, action and description.
- `ALT-R15` Alert timestamps are truncated to milliseconds and raw payloads are only persisted when raw-alert storage is enabled.

**Stories:**
- `ALT-UC01` [P1] External system pushes a firing alert via the events API (ALT-R01, ALT-R02, ALT-R10, ALT-R11)
  - Given a valid API key, when an alert event is posted, then it is persisted with tenant, provider and firing status
  - Given the same alert name posted twice, when both arrive, then both share one fingerprint
- `ALT-UC02` [P1] Repeated identical alert is detected as duplicate (ALT-R05, ALT-R06, ALT-R08, ALT-R09)
  - Given an alert already stored, when an identical alert arrives, then it is flagged isFullDuplicate and a dedup event is recorded
  - Given a changed alert with the same fingerprint, when it arrives, then it is flagged isPartialDuplicate
- `ALT-UC03` [P1] Alert inside a maintenance window is suppressed (ALT-R13, ALT-R10)
  - Given a maintenance rule matching the alert, when the alert is processed, then its status becomes suppressed or maintenance
  - Given the alert status is in the rule ignore_statuses, when processed, then maintenance windows do not apply
- `ALT-UC04` [P2] Analyst acknowledges and enriches an alert (ALT-R12, ALT-R14)
  - Given a firing alert, when an analyst acknowledges it, then status becomes acknowledged and an audit record is written
  - Given an enrichment on a fingerprint, when a new alert with that fingerprint arrives, then the enrichment is disposed

## workflows (WFL) - YAML-defined automation workflows with alert and incident triggers, steps, conditions, foreach, throttling and actions.
- **Workflow**: id, tenantId, name, description, revision, workflowRaw, isDisabled, isDeleted, interval, provisioned, provisionedFile
- **WorkflowVersion**: workflowId, revision, workflowRaw, isValid, isCurrent, updatedBy, updatedAt
- **WorkflowExecution**: id, workflowId, workflowRevision, tenantId, status, started, triggeredBy, executionNumber, error, executionTime
- **WorkflowToAlertExecution**: workflowId, workflowExecutionId, alertFingerprint, eventId, workflowStatus
- States WorkflowExecution: running -> success | error | providers_not_configured
- `WFL-R01` A workflow is a YAML document with id, description, triggers, steps and actions; the raw YAML is stored verbatim.
- `WFL-R02` An alert trigger evaluates its CEL expression (legacy filters are converted to CEL) against each ingested alert; a trigger without filters or cel always matches.
- `WFL-R03` only_on_change and severity_changed trigger options skip the run when none of the listed fields changed versus the previous alert of the same fingerprint.
- `WFL-R04` An incident trigger runs the workflow only for the listed incident events (for example created or updated).
- `WFL-R05` Steps run sequentially in declared order; continue=false stops the workflow after a successful step and continue_on_error=true keeps going after a step failure.
- `WFL-R06` A step or action with foreach iterates over context items, zipping multiple paths when several are declared.
- `WFL-R07` Each step may declare named conditions (threshold, assert, stddev); all conditions are evaluated and their results stored in the context before the run decision.
- `WFL-R08` A step may declare a throttle; one_until_resolved suppresses the action while the previous run's alert is still unresolved.
- `WFL-R09` A step may declare on_failure retry with a count and interval applied when the step errors.
- `WFL-R10` The concurrency strategy decides same-fingerprint overlap - nonparallel skips, nonparallel_with_retry re-queues for the next cycle, parallel always runs.
- `WFL-R11` Every workflow edit creates a new WorkflowVersion revision; only valid revisions execute and the latest is marked current.
- `WFL-R12` Disabled or deleted workflows are never scheduled or run.
- `WFL-R13` Provisioned workflows are loaded from files, are read-only via the API and record their provisioned file.
- `WFL-R14` A workflow may declare an interval so the scheduler runs it periodically even without triggers.
- `WFL-R15` Each execution records status, start time, trigger source, logs, error and a per-timeslot execution number; a failed first execution emails the creator once.

**Stories:**
- `WFL-UC01` [P1] Member creates a workflow that notifies Slack on critical alerts (WFL-R01, WFL-R02, WFL-R07)
  - Given a workflow YAML with an alert trigger filtering severity critical, when a matching alert arrives, then the workflow is queued to run
  - Given a non-matching alert, when it arrives, then the workflow does not run
- `WFL-UC02` [P1] Workflow sends one notification per incident until resolved (WFL-R08, WFL-R10)
  - Given a previous run whose alert is still unresolved, when the workflow triggers again, then the throttled action is skipped
  - Given the previous alert resolved, when the workflow triggers, then the action runs again
- `WFL-UC03` [P1] Admin edits a workflow and rolls back via revisions (WFL-R11, WFL-R12)
  - Given an existing workflow, when it is edited, then a new revision is stored and marked current
  - Given a disabled workflow, when an alert arrives, then it does not run
- `WFL-UC04` [P2] Scheduled workflow runs on its interval (WFL-R14, WFL-R15)
  - Given a workflow with interval 60, when the scheduler ticks, then an execution is recorded with triggered_by interval

## incidents (INC) - Incidents correlated from alerts by CEL rules with grouping, thresholds, naming templates, merging and resolution policies.
- **Incident**: id, tenantId, runningNumber, status, severity, forcedSeverity, userGeneratedName, generatedSummary, assignee, ruleId, ruleFingerprint, resolveOn, alertsCount, affectedServices, sources, incidentType, isVisible, isPredicted, isCandidate, mergedIntoIncidentId, mergedAt, mergedBy
- **AlertToIncident**: alertId, incidentId, tenantId, timestamp, isCreatedByAi
- **Rule**: id, tenantId, name, definitionCel, timeframe, groupingCriteria, threshold, createOn, resolveOn, incidentNameTemplate, incidentPrefix, requireApprove, multiLevel, isDeleted
- States Incident: firing -> acknowledged | resolved | merged | deleted
- `INC-R01` A rule matches an alert when its CEL definition evaluates true against the alert payload.
- `INC-R02` Alerts are grouped into incidents by a rule fingerprint computed from the rule's grouping criteria fields.
- `INC-R03` An incident stays invisible until the number of firing alerts reaches the rule threshold; create_on=any makes it visible on the first alert while all requires every rule group matched.
- `INC-R04` A rule with require_approve keeps the incident hidden until a human approves it.
- `INC-R05` The incident resolves automatically according to resolve_on - all alerts resolved, first resolved, last resolved or never.
- `INC-R06` Manually changing an incident to resolved sets its end time; changing to resolved or acknowledged enriches all linked alert fingerprints with the status.
- `INC-R07` Changing incident status self-assigns the acting user as assignee and writes audit records for assign and status change.
- `INC-R08` The incident name comes from incident_name_template where {{ alert.field }} placeholders merge distinct values across linked alerts; incident_prefix prepends PREFIX-runningNumber.
- `INC-R09` running_number is a per-tenant auto-incrementing sequence assigned at creation.
- `INC-R10` Incidents are typed manual, ai, rule or topology depending on what created them.
- `INC-R11` Merging sets merged_into_incident_id, merged_at and merged_by on the source incident and marks it merged.
- `INC-R12` Deleting an incident is a hard delete that removes it and its alert links and emits a deleted workflow event.
- `INC-R13` Each alert linked to an incident updates last-seen and the incident's affected services and sources.
- `INC-R14` Alerts carrying previous_status maintenance skip incident creation when they predate the last resolved alert of the same fingerprint.
- `INC-R15` When an alert resolves, incidents linked to it are re-evaluated and may auto-resolve.

**Stories:**
- `INC-UC01` [P1] Rule creates an incident when threshold of grouped alerts is reached (INC-R01, INC-R02, INC-R03, INC-R09)
  - Given a rule grouping by host with threshold 3, when 3 firing alerts for one host arrive, then a visible incident is created with the next running number
  - Given fewer alerts than the threshold, when they arrive, then the incident stays invisible
- `INC-UC02` [P1] Incident auto-resolves when all alerts resolve (INC-R05, INC-R15)
  - Given an incident with resolve_on all, when the last linked alert resolves, then the incident status becomes resolved
  - Given resolve_on never, when all alerts resolve, then the incident stays firing
- `INC-UC03` [P1] Analyst acknowledges and assigns an incident (INC-R06, INC-R07)
  - Given a firing incident, when an analyst sets it acknowledged, then linked alerts are enriched and the analyst becomes assignee
- `INC-UC04` [P2] Two incidents are merged into one (INC-R11)
  - Given two firing incidents, when one is merged into the other, then the source is marked merged with merged_by and merged_at

## providers (PRV) - Alert source providers - installation, webhook challenges, OAuth2, ingestion methods, actions and provisioning.
- **Provider**: id, tenantId, type, installedBy, validatedScopes, provisioned, providerMetadata
- **ProviderExecutionLog**: id, tenantId, providerId, timestamp, logMessage, logLevel, context
- `PRV-R01` Each provider type is defined in code with a category, tags, supported methods, OAuth scopes and optional fingerprint fields.
- `PRV-R02` Installing a provider stores its type and secrets configuration scoped to the tenant; unknown types are rejected.
- `PRV-R03` Providers ingest alerts by webhook (external system posts to the provider events URL), by consume/poll loops or by on-demand query.
- `PRV-R04` A GET webhook challenge endpoint lets providers verify ownership of their webhook URL.
- `PRV-R05` OAuth2 providers exchange an authorization payload for tokens that are stored as provider secrets.
- `PRV-R06` Provider configuration is validated on save and OAuth scopes are checked against the provider's declared scopes.
- `PRV-R07` The same provider abstraction serves outbound actions via notify, topology via pull_topology and incident ingestion via incident webhooks.
- `PRV-R08` A provider's declared fingerprint fields drive how its alerts are fingerprinted for deduplication and correlation.
- `PRV-R09` Events posted to a provider-specific URL are routed to that provider instance; the generic events endpoint serves the built-in keep provider without installation.
- `PRV-R10` Provider execution logs are only persisted when provider log storage is enabled.
- `PRV-R11` Provisioned providers are defined from files and are read-only through the API.
- `PRV-R12` Deleting a provider removes its stored configuration and secrets for the tenant.

**Stories:**
- `PRV-UC01` [P1] Admin installs a webhook-based alert provider (PRV-R02, PRV-R03, PRV-R04)
  - Given a provider type, when an admin installs it with secrets, then a provider record is created for the tenant
  - Given the provider webhook URL, when the external tool verifies it, then the challenge endpoint responds
- `PRV-UC02` [P1] Monitoring tool pushes alerts to the provider endpoint (PRV-R03, PRV-R08, PRV-R09)
  - Given an installed provider, when alerts are posted to its events URL, then they are formatted with the provider fingerprint fields and ingested
- `PRV-UC03` [P2] OAuth2 provider connects via authorization flow (PRV-R05, PRV-R06)
  - Given an OAuth2 provider, when the authorization payload is submitted, then tokens are exchanged and stored as provider configuration

## access (IAM) - Tenant-scoped RBAC roles and API keys that authenticate users, webhook senders and workflow runners.
- **Tenant**: id, name, configuration
- **TenantApiKey**: tenantId, referenceId, keyHash, isSystem, isDeleted, role, createdBy, createdAt, lastUsed
- **User**: id, tenantId, username, lastSignIn, createdAt
- States TenantApiKey: active -> deleted
- `IAM-R01` Authentication accepts an API key header, an Authorization bearer token resolved by the configured identity manager, or query-param api_key.
- `IAM-R02` API keys are stored hashed per tenant; the raw key is never persisted and keys track last_used.
- `IAM-R03` Each API key carries a role - admin, noc, webhook or workflowrunner - that defines its scopes.
- `IAM-R04` Scopes follow verb:resource convention; admin holds all wildcards, noc holds read:* and execute:workflows, webhook holds write:alert and write:incident, workflowrunner holds write:workflows and execute:workflows.
- `IAM-R05` Every protected endpoint declares required scopes and the role is checked before the request proceeds.
- `IAM-R06` Deleted API keys are rejected unless explicitly included in lookups.
- `IAM-R07` Tenant data isolation is enforced by tenant_id on every record; requests resolve the tenant from the authenticated entity.
- `IAM-R08` OIDC/SSO login delegates credential verification to the configured identity manager and maps the result to a Keep role.
- `IAM-R09` A system API key can be auto-created per tenant for internal integrations and is marked is_system.
- `IAM-R10` Read-only deployments reject mutating API keys except configured bypass keys.
- `IAM-R11` API errors are returned as HTTP exceptions carrying a status code and a detail message.

**Stories:**
- `IAM-UC01` [P1] Admin creates an API key for alert ingestion (IAM-R02, IAM-R03, IAM-R04)
  - Given an admin, when a webhook-role key is created, then only its hash is stored and it can post alerts but not read them
- `IAM-UC02` [P1] External system authenticates with its API key (IAM-R01, IAM-R05, IAM-R06)
  - Given a valid non-deleted key, when it calls an endpoint within its scopes, then the request is authorized
  - Given a deleted key, when it calls the API, then authentication fails
- `IAM-UC03` [P2] User logs in via SSO identity provider (IAM-R08, IAM-R07)
  - Given OIDC configured, when a user authenticates through the provider, then a Keep session is established with the mapped role and tenant

## Non-functional
- `NF01` Every persisted record carries tenant_id and all queries filter by tenant for isolation.
- `NF02` Alert timestamps are stored truncated to millisecond precision for stable ordering.
- `NF03` Alert event processing is asynchronous via arq worker jobs retried up to 5 times on failure.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 30be488 on main; coverage is partial (alerts, workflows, incidents, providers, access).
- `A02` Keep is a Python (FastAPI) backend with a React frontend; the extraction focuses on backend/API behavior.
- `A03` Auth via OIDC providers (Keycloak, Authentik, etc.) is delegated to external identity managers; only role mapping is described.

## Constraints
- **team**: na: open-source project maintained by the Keep community; no single delivery team
- **deadline**: na: continuously released upstream project with no fixed delivery deadline
- **budget_monthly**: na: self-hosted open-source platform; no hosted-service budget
- **infra_allowed**: ['docker-compose deployment (api, ui, websocket server)', 'SQLite via SQLAlchemy as the zero-dependency default database', 'PostgreSQL or MySQL via DATABASE_CONNECTION_STRING', 'Redis only when the arq async worker profile is enabled', 'optional S3-compatible storage, Prometheus/Grafana and OpenTelemetry profiles', 'external OIDC provider (Keycloak, Authentik) via oauth2proxy']
- **infra_forbidden**: ['MongoDB as a required datastore (only a legacy alert provider remains)', 'Kafka or Elasticsearch as a requirement for core alert ingestion', 'managed multi-tenant control plane']

## Technical plan
- **backend**: Python FastAPI modular monolith (keep/api) with SQLAlchemy 2 data layer
- **database**: SQLAlchemy dialects: SQLite default, PostgreSQL and MySQL via DATABASE_CONNECTION_STRING
- **queue**: arq workers on Redis for async alert processing (optional profile)
- **realtime**: Soketi/Pusher websocket server feeding the Next.js UI
- **frontend**: Next.js app (keep-ui)
- **providers**: pluggable alert providers: webhook, consume/poll loops, on-demand query, streaming sources
- **observability**: Prometheus metrics endpoint and optional Grafana dashboards; OpenTelemetry instrumentation
- **auth**: tenant API keys with RBAC scopes; optional OIDC via oauth2proxy/Keycloak
- `D01` Default the datastore to SQLite through SQLAlchemy with PostgreSQL/MySQL dialects
  - because: self-hosters get a working install with zero external services while operators can scale to a real RDBMS (constraints.infra_allowed)
  - rejected: MongoDB-only document store
  - accepted_loss: alert payloads lose document-store flexibility and need relational mapping
  - revisit_when: payload flexibility requirements outgrow the relational model
- `D02` Process alert events asynchronously through arq jobs on Redis
  - because: ingestion must not block on dedup, incident rules and workflow fan-out; jobs retry up to 5 times (NF03, constraints.infra_allowed)
  - rejected: synchronous in-request alert processing
  - accepted_loss: a Redis service is required for the async profile
  - revisit_when: queue volume justifies evaluating a different job backend
- `D03` Define workflows and incident rules as versioned YAML plus CEL
  - because: operators can review, diff and provision automation as files, and CEL keeps rules inspectable (WFL-R01, INC-R01)
  - rejected: GUI-only or code-only automation definitions
  - accepted_loss: CEL/YAML learning curve and bounded expressiveness
  - revisit_when: users demand a visual workflow designer at parity
- `D04` Keep heavy integrations optional behind provider plugins
  - because: streaming brokers, log stores, object storage and OIDC are opt-in per constraints; the core runs on SQLite plus optional Redis
  - rejected: requiring the full observability and streaming stack for a minimal install
  - accepted_loss: a wider provider matrix to test and document
  - revisit_when: one optional integration becomes core to the default install

## Data model
- **Tenant**: id: uuid, name: string, configuration: json
- **TenantApiKey**: tenantId: uuid, referenceId: string, keyHash: string, isSystem: boolean, isDeleted: boolean, role: string, createdBy: string, createdAt: timestamp, lastUsed: timestamp
  - tenantId -> Tenant (many-to-one)
- **User**: id: uuid, tenantId: uuid, username: string, lastSignIn: timestamp, createdAt: timestamp
  - tenantId -> Tenant (many-to-one)
- **Alert**: id: uuid, tenantId: uuid, timestamp: timestamp, providerType: string, providerId: string, event: string, fingerprint: string, alertHash: string, status: string, lastReceived: timestamp
  - tenantId -> Tenant (many-to-one)
  - Alert -> AlertToIncident (one-to-many)
  - Alert -> AlertAudit (one-to-many)
- **LastAlert**: tenantId: uuid, fingerprint: string, alertId: uuid, alertHash: string, timestamp: timestamp, firstTimestamp: timestamp
  - tenantId -> Tenant (many-to-one)
  - alertId -> Alert (many-to-one)
- **AlertEnrichment**: id: uuid, tenantId: uuid, alertFingerprint: string, enrichments: json, timestamp: timestamp
  - tenantId -> Tenant (many-to-one)
  - alertFingerprint -> Alert (many-to-one)
- **AlertDeduplicationRule**: id: uuid, tenantId: uuid, name: string, providerType: string, providerId: string, fingerprintFields: list, ignoreFields: list, fullDeduplication: boolean, enabled: boolean
  - tenantId -> Tenant (many-to-one)
  - providerId -> Provider (many-to-one)
- **AlertAudit**: tenantId: uuid, fingerprint: string, userId: string, action: string, description: string, timestamp: timestamp
  - tenantId -> Tenant (many-to-one)
  - fingerprint -> Alert (many-to-one)
- **Incident**: id: uuid, tenantId: uuid, runningNumber: int, status: string, severity: string, forcedSeverity: string, userGeneratedName: string, generatedSummary: string, assignee: string, ruleId: uuid, ruleFingerprint: string, resolveOn: string, alertsCount: int, affectedServices: list, sources: list, incidentType: string, isVisible: boolean, isPredicted: boolean, isCandidate: boolean, mergedIntoIncidentId: uuid, mergedAt: timestamp, mergedBy: string
  - tenantId -> Tenant (many-to-one)
  - ruleId -> Rule (many-to-one)
  - mergedIntoIncidentId -> Incident (many-to-one)
  - Incident -> AlertToIncident (one-to-many)
- **AlertToIncident**: alertId: uuid, incidentId: uuid, tenantId: uuid, timestamp: timestamp, isCreatedByAi: boolean
  - alertId -> Alert (many-to-one)
  - incidentId -> Incident (many-to-one)
  - tenantId -> Tenant (many-to-one)
- **Rule**: id: uuid, tenantId: uuid, name: string, definitionCel: string, timeframe: int, groupingCriteria: list, threshold: int, createOn: string, resolveOn: string, incidentNameTemplate: string, incidentPrefix: string, requireApprove: boolean, multiLevel: boolean, isDeleted: boolean
  - tenantId -> Tenant (many-to-one)
  - ruleId -> Incident (one-to-many)
- **Provider**: id: uuid, tenantId: uuid, type: string, installedBy: string, validatedScopes: list, provisioned: boolean, providerMetadata: json
  - tenantId -> Tenant (many-to-one)
  - Provider -> ProviderExecutionLog (one-to-many)
  - providerId -> AlertDeduplicationRule (one-to-many)
- **ProviderExecutionLog**: id: uuid, tenantId: uuid, providerId: uuid, timestamp: timestamp, logMessage: string, logLevel: string, context: json
  - tenantId -> Tenant (many-to-one)
  - providerId -> Provider (many-to-one)
- **Workflow**: id: uuid, tenantId: uuid, name: string, description: string, revision: int, workflowRaw: string, isDisabled: boolean, isDeleted: boolean, interval: string, provisioned: boolean, provisionedFile: string
  - tenantId -> Tenant (many-to-one)
  - Workflow -> WorkflowVersion (one-to-many)
  - Workflow -> WorkflowExecution (one-to-many)
  - Workflow -> WorkflowToAlertExecution (one-to-many)
- **WorkflowVersion**: workflowId: uuid, revision: int, workflowRaw: string, isValid: boolean, isCurrent: boolean, updatedBy: string, updatedAt: timestamp
  - workflowId -> Workflow (many-to-one)
- **WorkflowExecution**: id: uuid, workflowId: uuid, workflowRevision: int, tenantId: uuid, status: string, started: timestamp, triggeredBy: string, executionNumber: int, error: string, executionTime: float
  - tenantId -> Tenant (many-to-one)
  - workflowId -> Workflow (many-to-one)
  - WorkflowExecution -> WorkflowToAlertExecution (one-to-many)
- **WorkflowToAlertExecution**: workflowId: uuid, workflowExecutionId: uuid, alertFingerprint: string, eventId: string, workflowStatus: string
  - workflowId -> Workflow (many-to-one)
  - workflowExecutionId -> WorkflowExecution (many-to-one)
  - alertFingerprint -> Alert (many-to-one)

## Contracts
- Contract `alert-events-api` [http] alerts -> incidents -> workflows (ALT-R04, ALT-R07, ALT-R08, ALT-R09, ALT-R10, ALT-R11)
  - idempotency: fingerprint plus alertHash dedup marks partial vs full duplicates (ALT-R07, ALT-R11)
- Contract `provider-webhook-ingest` [http] providers -> alerts (PRV-R03, PRV-R04, PRV-R08, PRV-R09)
  - idempotency: provider-specific URLs route to the installed provider; generic endpoint serves the built-in provider (PRV-R09)
- Contract `alert-processing-jobs` [job] alerts -> incidents -> workflows (ALT-R09, ALT-R10, INC-R01, INC-R02, WFL-R02)
  - idempotency: dedup evaluation is deterministic per fingerprint; repeated deliveries collapse via LastAlert (ALT-R11)
  - on_failure: arq retries failed jobs up to 5 times before marking the event failed (NF03)
- Contract `streaming-provider` [queue] Kafka cluster -> providers (PRV-R03, PRV-R08)
  - idempotency: provider consume loops track offsets; alerts still dedup by fingerprint downstream (ALT-R07)
  - on_failure: provider execution logs record failures when log storage is enabled (PRV-R10); the consumer loop restarts from its stored offset
- Contract `workflow-actions` [http] workflows -> Slack -> Microsoft Teams -> PagerDuty -> Jira -> SMTP relay -> Webhook endpoint (WFL-R05, WFL-R06, WFL-R08, WFL-R09, WFL-R15)
  - idempotency: step retry counts and continue_on_error bound action failures; throttle and one_until_resolved suppress repeats (WFL-R08, WFL-R09)
- Contract `provider-outbound-actions` [http] providers -> Alert management tool (PRV-R05, PRV-R06, PRV-R07, PRV-R12)
  - idempotency: notify and incident webhooks are issued per provider configuration; OAuth tokens are stored as provider secrets (PRV-R05, PRV-R07)

---
Gate status: OK
