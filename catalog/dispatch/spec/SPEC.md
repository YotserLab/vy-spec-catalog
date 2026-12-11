# Spec (generated; do not edit)

**Security incident management platform where detection signals are filtered, deduplicated and turned into cases that analysts triage and escalate into managed incidents.**  (size M)

**Users:** org_owner: Organization owner with full administrative rights over org and projects; org_manager: Organization manager who administers projects and members; org_admin: Organization admin with elevated management permissions; org_member: Organization member who works cases and incidents; plugin: External integration plugin (Slack conversation, on-call paging, storage) acting on behalf of a project; external_sender: Alerting system POSTing signal instances to the API

**Scope:** signal definitions, instances, filters (snooze, deduplicate) and canary signals; case lifecycle from new through triage, escalation, stable and closed, with resolution reasons; escalation of a case into an incident exactly once, copying context and timeline events; incident lifecycle active/stable/closed with roles, tasks, reports and costs; participants and role assignment for cases and incidents; organizations, projects, per-org/per-project user roles and default-project fallback

**Out of scope:** user authentication, SSO, MFA and password flows (DispatchUser creation mechanics); Slack/message rendering, plugin transports and external service integrations; AI/NLP features, canvas, evergreen cases, feedback forms and conference bridges; cost model math details and document generation internals; frontend UI and API schema documentation

## signals (SIG) - Detection signals ingested from external systems, filtered by snooze/deduplicate rules and optionally converted into cases.
- **Signal**: id, name, description, variant, externalId, createCase, caseTypeId, casePriorityId, caseSeverityId, conversationTarget, oncallServiceId, entityTypes, filters, workflows, engagements, tags
- **SignalInstance**: id, signalId, caseId, projectId, raw, filterAction, canary, conversationTarget, caseTypeId, casePriorityId, oncallServiceId, engagementThreadTs, entities, createdAt
- **SignalFilter**: id, name, expression, mode, action, expiration, window, projectId
- **SignalEngagement**: id, name, description, message, requireMfa, entityTypeId, creatorId
- States SignalInstance: ingested -> filtered -> cased
- `SIG-R01` A signal instance id must be a valid UUIDv4 when provided in the raw payload; invalid formats are rejected with an error naming the signal.
- `SIG-R02` Signal filters have a mode (active or inactive) and an action; inactive filters are skipped entirely.
- `SIG-R03` A snooze filter marks the instance snoozed when its expression matches the instance entities; an absent expression snoozes regardless of entity.
- `SIG-R04` A snoozed instance never proceeds to case creation and never participates in deduplication.
- `SIG-R05` Deduplication attaches the new instance to the case of an earlier instance of the same signal whose entities match the filter expression and whose creation falls inside the filter window.
- `SIG-R06` Without any deduplicate filter, instances of the same signal are deduplicated against a default 1-hour lookback window.
- `SIG-R07` Canary instances are stored but skip filtering consequences: they are exempt from snooze/deduplicate matching and never create cases.
- `SIG-R08` A signal only creates a case when its createCase flag is enabled; otherwise the instance is stored without side effects.
- `SIG-R09` Instance-level case type, priority, severity, conversation target and on-call service override the signal's own defaults, which in turn override the case type defaults.
- `SIG-R10` When the resolved on-call service returns an email, that user becomes the case assignee; otherwise the current user or case-type fallback applies.
- `SIG-R11` A deduplicated instance that lands on a case with a conversation updates the signal message at most once per 5 seconds per case.
- `SIG-R12` Signal, filter and engagement names are unique per project.
- `SIG-R13` Signal engagements can require MFA before an identity engages with the signal.

**Stories:**
- `SIG-UC01` [P1] External system sends a detection alert that becomes a new case (SIG-R01, SIG-R08, SIG-R09, SIG-R10, SIG-R12)
  - Given a signal with createCase enabled, when a valid instance arrives, then a case is created in status new linked to the instance
  - Given a raw id that is not UUIDv4, when the instance is created, then it is rejected with a format error
- `SIG-UC02` [P1] Repeated alerts for the same entity are deduplicated into one case (SIG-R05, SIG-R06, SIG-R11)
  - Given an earlier instance of the same signal with matching entities inside the window, when a duplicate arrives, then it is attached to the existing case with filterAction deduplicate
  - Given no deduplicate filter configured, when two instances arrive within one hour, then the second deduplicates against the default window
- `SIG-UC03` [P2] Admin snoozes noisy signals for a maintenance window (SIG-R02, SIG-R03, SIG-R04)
  - Given an active snooze filter matching the entity, when an instance arrives, then it is stored with filterAction snooze and no case is created
  - Given the same filter set to inactive mode, when an instance arrives, then the filter is ignored
- `SIG-UC04` [P3] Canary signal validates the pipeline without side effects (SIG-R07)
  - Given a canary instance, when it is processed, then it is stored but creates no case and is excluded from dedup matching

## cases (CAS) - Triage cases created manually or from signals, with an explicit status transition matrix, resolution tracking and one-time escalation into incidents.
- **Case**: id, name, title, description, status, resolution, resolutionReason, visibility, dedicatedChannel, projectId, caseTypeId, caseSeverityId, casePriorityId, reporterId, assigneeId, resolvedById, escalatedAt, signalThreadTs, tags, related, duplicates, incidents, caseNotes, caseCosts
- **CaseType**: id, name, conversationTarget, oncallServiceId, visibility, autoClose, caseSeverityId
- **CaseNotes**: id, content, caseId, lastUpdatedById
- States Case: new -> triage | escalated | stable | closed ; triage -> escalated | stable | closed ; escalated -> stable | closed ; stable -> closed ; closed -> new | triage | stable | escalated (reactivation)
- `CAS-R01` Case statuses are new, triage, escalated, stable and closed; transitions run through explicit flows that stamp escalatedAt and emit timeline events.
- `CAS-R02` Entering triage from new runs the triage flow; entering escalated from new first runs triage then escalation; entering closed from new or triage first runs triage.
- `CAS-R03` Escalating a case creates at most one incident; if the case already has incidents the escalation is skipped.
- `CAS-R04` The created incident inherits the case title (or an override), description prefixed with escalation context, project, and priority falling back from incident to case priority; the case reporter or assignee becomes incident reporter.
- `CAS-R05` Case participant roles map onto incident roles during escalation; the assignee becomes incident commander unless one is already assigned, in which case they become a participant.
- `CAS-R06` All case timeline events are copied to the escalated incident with the source annotated as copied from the case name.
- `CAS-R07` A case without a dedicated channel requires its case type to define a conversation target, otherwise creation is rejected.
- `CAS-R08` Case visibility defaults to the case type visibility and can be overridden per case.
- `CAS-R09` On creation the assignee resolves in order: explicit assignee, case-type on-call service lookup, then the creating user; the reporter role is assigned when provided.
- `CAS-R10` Closing a case records the acting user as resolvedBy and requires a resolution reason from the defined set (benign, contained, escalated, false positive, information gathered, insufficient information, mitigated, operational error, policy violation, user acknowledged).
- `CAS-R11` A case type with autoClose enabled closes the case automatically after signal-driven creation, with resolution reason user_acknowledged.
- `CAS-R12` Deleting a case removes it along with its notes; related cases, duplicates and linked incidents are reference links, not ownership.
- `CAS-R13` Case names are unique per project and used for lookup and display.
- `CAS-R14` Cases, incidents and signal definitions carry a Postgres full-text search vector weighted over name, title and description fields.

**Stories:**
- `CAS-UC01` [P1] Analyst creates a case manually and assigns it (CAS-R07, CAS-R08, CAS-R09, CAS-R13)
  - Given a case type without conversation target, when a case is created without dedicated channel, then creation is rejected
  - Given an explicit assignee, when the case is created, then that user gets the assignee participant role
- `CAS-UC02` [P1] Analyst moves a case through triage to stable (CAS-R01, CAS-R02)
  - Given a new case, when status changes to escalated, then triage flow runs first and escalatedAt is stamped
  - Given a triage case, when status changes to stable, then the stable flow runs
- `CAS-UC03` [P1] Analyst escalates a case into an incident (CAS-R03, CAS-R04, CAS-R05, CAS-R06)
  - Given a triage case, when it is escalated, then an active incident is created with context and the case timeline copied
  - Given a case that already has an incident, when escalation is attempted again, then no second incident is created
- `CAS-UC04` [P2] Analyst closes a case with a resolution reason (CAS-R10, CAS-R12)
  - Given an escalated case, when it is closed with reason mitigated, then resolvedBy is set to the acting user and status becomes closed
- `CAS-UC05` [P2] Signal-driven case auto-closes per case type config (CAS-R11)
  - Given a case type with autoClose, when the signal creation flow completes, then the case is closed with reason user_acknowledged

## incidents (INC) - Declared security incidents with commander/reporter roles, status lifecycle, tasks, reports and cost tracking.
- **Incident**: id, name, title, description, status, visibility, resolution, incidentTypeId, incidentPriorityId, projectId, commanderId, reporterId, reportedAt, stableAt, closedAt, participantsTeam, participantsLocation, commandersLocation, reportersLocation, delayExecutiveReportReminder, delayTacticalReportReminder
- **IncidentTask**: id, title, status, source, incidentId, assigneeId
- **IncidentCost**: id, incidentId, costModelId, totalCost
- **Report**: id, incidentId, type, content, createdAt
- States Incident: active -> stable | closed ; stable -> active | closed ; closed -> active | stable (reactivation)
- `INC-R01` Incident statuses are active, stable and closed with timestamps reportedAt, stableAt and closedAt stamped by transition flows.
- `INC-R02` Moving an incident to closed always passes through the stable flow first when coming from active; stable to closed runs the closed flow.
- `INC-R03` Reactivating a closed incident to active or stable restores participants and resends tactical report reminders.
- `INC-R04` Every incident has exactly one commander and one reporter participant role; role changes are logged as assessment events.
- `INC-R05` A status change updates the conversation topic when the incident is not closed.
- `INC-R06` Tactical and executive reports are tracked per incident; reminders are scheduled with configurable delays.
- `INC-R07` Incident tasks have status open or resolved and originate either from the incident or its post-incident review.
- `INC-R08` Incident costs are aggregated per incident from cost models; cost entries belong to a single incident.
- `INC-R09` Incident visibility defaults to open and can be restricted per incident.
- `INC-R10` Incident type, priority and severity resolve by name with fallback to the project default when not specified; incident type names are unique per project.

**Stories:**
- `INC-UC01` [P1] Commander stabilizes then closes an incident (INC-R01, INC-R02, INC-R05)
  - Given an active incident, when the commander marks it stable, then stableAt is stamped and a tactical report reminder is scheduled
  - Given a stable incident, when it is closed, then closedAt is stamped and the conversation topic stops updating
- `INC-UC02` [P1] Team reactivates a closed incident (INC-R03, INC-R04)
  - Given a closed incident, when it is set back to active, then participants are reactivated and report reminders are resent
- `INC-UC03` [P2] Scribe tracks tasks during the incident (INC-R07)
  - Given an open incident task, when it is resolved, then its status becomes resolved
- `INC-UC04` [P2] Executive requests cost summary (INC-R08)
  - Given an incident with cost entries, when costs are queried, then the aggregated total per incident is returned

## participants (PAR) - People attached to cases and incidents with typed roles (assignee, commander, reporter, scribe, liaison, observer) and add/remove/reactivate flows.
- **Participant**: id, caseId, incidentId, individualId, team, department, location, addedReason
- **ParticipantRole**: id, participantId, role
- **Individual**: id, email, name, projectId
- States Participant: active -> removed -> reactivated
- `PAR-R01` Participant roles are assignee, incident commander, liaison, scribe, participant, observer and reporter.
- `PAR-R02` An individual is identified by email within a project and is created on demand when first referenced.
- `PAR-R03` Adding a participant that already exists reactivates or updates their roles instead of duplicating them.
- `PAR-R04` Removing a case participant also removes them from the case's linked incident.
- `PAR-R05` Case status transitions to closed or reactivation reactivate the case's participants accordingly.
- `PAR-R06` Exactly one incident commander and one reporter are expected per incident; additional commanders demote earlier assignments per escalation mapping.
- `PAR-R07` Team participants are resolved alongside individual participants when creating case resources.
- `PAR-R08` Participant additions record the reason they were added for audit purposes.

**Stories:**
- `PAR-UC01` [P1] Analyst adds a subject-matter expert to a case (PAR-R02, PAR-R03, PAR-R08)
  - Given a new email, when the analyst adds them as participant, then an individual is created and attached with the chosen role
  - Given an existing participant, when they are added again, then roles are updated rather than duplicated
- `PAR-UC02` [P1] Commander is reassigned during an incident (PAR-R01, PAR-R06)
  - Given an incident with a commander, when a new commander is assigned, then the role moves and the change is logged
- `PAR-UC03` [P2] Case closes and later reopens (PAR-R04, PAR-R05)
  - Given a closed case linked to an incident, when it reopens, then participants are reactivated

## organizations (ORG) - Multi-tenant organization and project model with per-org and per-project user roles, default fallbacks and member self-join rules.
- **Organization**: id, name, slug, default, description, bannerEnabled, bannerColor, bannerText
- **Project**: id, name, displayName, description, default, color, annualEmployeeCost, businessYearHours, ownerEmail, organizationId, enabled, allowSelfJoin, sendDailyReports, sendWeeklyReports, stablePriorityId
- **DispatchUser**: id, email, name
- **DispatchUserOrganization**: id, userId, organizationId, role
- **DispatchUserProject**: id, userId, projectId, role
- `ORG-R01` Organization names are unique; the slug is auto-generated from the name with underscores as separators.
- `ORG-R02` Exactly one organization can be flagged default and is used when no organization is specified.
- `ORG-R03` Project lookups fall back to the organization's default project when the requested name does not resolve.
- `ORG-R04` Projects belong to an organization and carry an enabled flag; disabled projects are excluded from resolution.
- `ORG-R05` A project can allow self-join so members enroll themselves; otherwise membership is granted by admins.
- `ORG-R06` User roles exist per organization (owner, manager, admin, member) and per project membership, evaluated independently.
- `ORG-R07` Owners are identified by the owner role on the organization membership; managers and admins have progressively narrower rights.
- `ORG-R08` Projects define cost assumptions (annual employee cost, business year hours) used by incident cost accounting.
- `ORG-R09` Projects can schedule daily and weekly reports and designate a stable-state priority threshold.
- `ORG-R10` Tenant data is isolated per organization slug through separate database sessions per tenant.

**Stories:**
- `ORG-UC01` [P1] Request resolves project and organization context (ORG-R01, ORG-R03, ORG-R04, ORG-R10)
  - Given a request without a project name, when resources are resolved, then the organization's default project is used
  - Given a disabled project, when it is requested by name, then resolution falls back to default
- `ORG-UC02` [P1] Member self-enrolls into a project (ORG-R05, ORG-R06)
  - Given a project with allowSelfJoin, when a member joins, then a project membership is created without admin action
- `ORG-UC03` [P2] Admin assigns per-project role (ORG-R06, ORG-R07)
  - Given an org member, when an admin grants a project role, then permissions are evaluated per project independently of org role

## Non-functional
- `NF01` Every business entity exposes integer primary keys; signal instances use UUIDv4 ids and reject non-UUID raw ids.
- `NF02` Signal deduplication defaults to a 1-hour lookback window when no active deduplicate filter exists; filter-based dedup uses the filter's own window in seconds (default 3600).
- `NF03` Case and incident status changes are dispatched through explicit transition flows that also stamp timestamps (escalatedAt, stableAt, closedAt) and emit timeline events.
- `NF04` Scheduled jobs run per project (auto-tagger, reports, cost tracking) through a project-scoped scheduler.
- `NF05` Multi-tenancy is schema-per-organization: core tables live in dispatch_core and tenant data is isolated per organization slug.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit dd2837e on branch main; the repository is archived (read-only since September 2025) and coverage is partial.
- `A02` Plugin integrations (on-call paging, conversation backends, storage) are described only at the points where core flows invoke them.
- `A03` Case auto-close applies when the case type has autoClose enabled and the signal-driven creation flow finishes; the scheduling cadence is upstream detail.

## Constraints
- **team**: na: upstream open-source project (Netflix/dispatch); archived upstream, no delivery team
- **deadline**: na: upstream project archived read-only since September 2025
- **budget_monthly**: na: self-hosted open-source software; operators fund their own infra
- **infra_allowed**: ['python 3.11+ runtime', 'postgresql database with schema-per-organization tenancy', 'docker containers']
- **infra_forbidden**: []

## Technical plan
- **backend**: Python 3.11+ FastAPI application (src/dispatch) with service-layer managers
- **orm**: SQLAlchemy 2 models with alembic migrations
- **database**: PostgreSQL; schema-per-organization tenancy with shared dispatch_core schema (NF05)
- **jobs**: in-process scheduled jobs per project via the schedule runner (NF04)
- **frontend**: React SPA served separately (out of spec scope)
- `D01` Schema-per-organization PostgreSQL tenancy with a shared dispatch_core schema
  - because: Organizations must be hard-isolated; per-org schemas keep tenant data separated without row-level security complexity (NF05)
  - rejected: Shared-schema multi-tenancy with organization_id filters on every query
  - accepted_loss: Cross-organization reporting requires federation or export; schema migrations run per org
  - revisit_when: Org count makes per-org schema migrations too slow
- `D02` Integer primary keys for business entities, UUIDv4 for signal instances
  - because: Signal instances arrive from external systems with their own ids; UUIDs avoid collisions while ints keep joins cheap (NF01)
  - rejected: UUID primary keys everywhere or external ids as primary keys
  - accepted_loss: Two id styles to handle in code and serializers
  - revisit_when: never expected; ids are already public API surface
- `D03` Signal deduplication via filter windows with a 1-hour default lookback
  - because: Alerting systems retry and flap; a bounded lookback collapses duplicates without unbounded state (NF02)
  - rejected: Exact-once dedup by external id only, or no dedup
  - accepted_loss: Genuinely repeated signals inside the window are suppressed
  - revisit_when: Operators need sub-window dedup granularity per signal type
- `D04` Case/incident status changes go through explicit transition flows that stamp timestamps and emit timeline events
  - because: Every lifecycle change must be auditable and idempotent; transitions are the single place that enforces ordering (NF03)
  - rejected: Free-form status field updates scattered across endpoints
  - accepted_loss: New statuses require touching the transition map
  - revisit_when: State machine grows enough to need a dedicated workflow engine

## Data model
- **Organization**: id, name, slug, default, description, bannerEnabled, bannerColor, bannerText
  - organizationId -> Project (one-to-many)
  - organizationId -> DispatchUserOrganization (one-to-many)
- **Project**: id, name, displayName, description, default, color, annualEmployeeCost, businessYearHours, ownerEmail, organizationId, enabled, allowSelfJoin, sendDailyReports, sendWeeklyReports, stablePriorityId
  - organizationId -> Organization (many-to-one)
  - projectId -> DispatchUserProject (one-to-many)
  - projectId -> Individual (one-to-many)
  - projectId -> SignalInstance (one-to-many)
  - projectId -> SignalFilter (one-to-many)
  - projectId -> Case (one-to-many)
  - projectId -> Incident (one-to-many)
- **DispatchUser**: id, email, name
  - userId -> DispatchUserOrganization (one-to-many)
  - userId -> DispatchUserProject (one-to-many)
- **DispatchUserOrganization**: id, userId, organizationId, role
  - userId -> DispatchUser (many-to-one)
  - organizationId -> Organization (many-to-one)
- **DispatchUserProject**: id, userId, projectId, role
  - userId -> DispatchUser (many-to-one)
  - projectId -> Project (many-to-one)
- **Signal**: id, name, description, variant, externalId, createCase, caseTypeId, casePriorityId, caseSeverityId, conversationTarget, oncallServiceId, entityTypes, filters, workflows, engagements, tags
  - caseTypeId -> CaseType (many-to-one)
  - signalId -> SignalInstance (one-to-many)
- **SignalInstance**: id, signalId, caseId, projectId, raw, filterAction, canary, conversationTarget, caseTypeId, casePriorityId, oncallServiceId, engagementThreadTs, entities, createdAt
  - signalId -> Signal (many-to-one)
  - caseId -> Case (many-to-one)
  - projectId -> Project (many-to-one)
- **SignalFilter**: id, name, expression, mode, action, expiration, window, projectId
  - projectId -> Project (many-to-one)
- **SignalEngagement**: id, name, description, message, requireMfa, entityTypeId, creatorId
  - creatorId -> DispatchUser (many-to-one)
- **Case**: id, name, title, description, status, resolution, resolutionReason, visibility, dedicatedChannel, projectId, caseTypeId, caseSeverityId, casePriorityId, reporterId, assigneeId, resolvedById, escalatedAt, signalThreadTs, tags, related, duplicates, incidents, caseNotes, caseCosts
  - projectId -> Project (many-to-one)
  - caseTypeId -> CaseType (many-to-one)
  - caseId -> CaseNotes (one-to-many)
  - caseId -> Participant (one-to-many)
  - caseId -> SignalInstance (one-to-many)
  - incidents -> Incident (many-to-many)
- **CaseType**: id, name, conversationTarget, oncallServiceId, visibility, autoClose, caseSeverityId
  - caseTypeId -> Case (one-to-many)
  - caseTypeId -> Signal (one-to-many)
- **CaseNotes**: id, content, caseId, lastUpdatedById
  - caseId -> Case (many-to-one)
- **Incident**: id, name, title, description, status, visibility, resolution, incidentTypeId, incidentPriorityId, projectId, commanderId, reporterId, reportedAt, stableAt, closedAt, participantsTeam, participantsLocation, commandersLocation, reportersLocation, delayExecutiveReportReminder, delayTacticalReportReminder
  - projectId -> Project (many-to-one)
  - incidentId -> IncidentTask (one-to-many)
  - incidentId -> IncidentCost (one-to-many)
  - incidentId -> Report (one-to-many)
  - cases -> Case (many-to-many)
- **IncidentTask**: id, title, status, source, incidentId, assigneeId
  - incidentId -> Incident (many-to-one)
- **IncidentCost**: id, incidentId, costModelId, totalCost
  - incidentId -> Incident (many-to-one)
- **Report**: id, incidentId, type, content, createdAt
  - incidentId -> Incident (many-to-one)
- **Participant**: id, caseId, incidentId, individualId, team, department, location, addedReason
  - caseId -> Case (many-to-one)
  - incidentId -> Incident (many-to-one)
  - individualId -> Individual (many-to-one)
  - participantId -> ParticipantRole (one-to-many)
- **ParticipantRole**: id, participantId, role
  - participantId -> Participant (many-to-one)
- **Individual**: id, email, name, projectId
  - projectId -> Project (many-to-one)

## Contracts
- Contract `signal_ingest_api` [http] alerting systems -> signals -> cases (SIG-R01, SIG-R03, SIG-R07, CAS-R01)
  - idempotency: signal instance dedup by UUID plus dedup-filter lookback window (NF02); retries collapse
  - on_failure: na: synchronous request/response
- Contract `case_escalation` [event] cases -> incidents (CAS-R06, CAS-R07, CAS-R08, INC-R01)
  - idempotency: escalation copies context exactly once; escalatedAt guards re-entry
  - on_failure: failed escalation retries; case remains in escalated state until incident exists
- Contract `project_scheduler` [job] organizations -> cases -> incidents (ORG-R01, INC-R08, CAS-R12)
  - idempotency: each scheduled job run is keyed by project + schedule slot (NF04)
  - on_failure: failed run is logged and retried on next scheduled tick
- Contract `plugin_dispatch` [http] cases -> slack -> on-call paging -> conversation backends -> storage plugins (CAS-R10, INC-R05)
  - idempotency: plugin calls carry case/incident ids; plugins dedupe on their side
  - on_failure: na: synchronous plugin call; core state already committed

---
Gate status: OK
