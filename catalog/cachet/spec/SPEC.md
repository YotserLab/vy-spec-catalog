# Spec (generated; do not edit)

**Cachet is a self-hosted status page: operators report component health and incidents, subscribers get notified, and visitors see aggregated uptime.**  (size L)

**Users:** admin: Dashboard admin (level admin) managing components, incidents, schedules, metrics, users and settings; staff: Dashboard user (level user) managing status content without admin privileges; visitor: Anonymous status-page visitor who sees only public/visible data; subscriber: Email subscriber who verifies their address and receives status notifications

**Scope:** components and component groups with health statuses and tags; overall system status aggregation for the public status page; incidents with status updates, templates, visibility, stickied flag and component linking; maintenance schedules linked to components with notification suppression; metrics and metric points with sum/average calculation and visibility levels; subscribers with email verification, global or per-component subscriptions and email notifications; dashboard users with admin/user levels, invites, signup and API tokens

**Out of scope:** theme and localization internals; update-check beacon and GitHub integration details; dashboard UI screen states beyond API behavior; setup wizard step-by-step flow

## components (CMP) - Monitored components grouped for display, with five health statuses that aggregate into the overall system status.
- **Component**: id, name, description, link, status, enabled, order, groupId, tags, createdAt, updatedAt
- **ComponentGroup**: id, name, order, collapsed
- States Component: unknown -> operational | performance_issues | partial_outage | major_outage
- `CMP-R01` Component status is an integer 0 to 4 mapping to unknown, operational, performance issues, partial outage and major outage.
- `CMP-R02` Only enabled components count toward the overall system status and public listings.
- `CMP-R03` The system status is danger when the percentage of enabled components in major outage reaches the configurable major_outage_rate, default 50 percent.
- `CMP-R04` The system status is success when every enabled component is operational and no incident is unresolved.
- `CMP-R05` Components not assigned to a group are shown under the fallback other-components group.
- `CMP-R06` Changing a component's status emits a status-changed event unless the update is flagged silent.
- `CMP-R07` Incident creation or update may set a component's status silently so subscribers are not notified of the component change itself.
- `CMP-R08` Component tags are synced from a comma-separated list on update and stored as tag records.
- `CMP-R09` Components have an order field controlling their position on the status page and dashboard.
- `CMP-R10` Private components are hidden from guests and only visible to authenticated dashboard users.
- `CMP-R11` Deleting a component also cleans up its subscriptions so subscribers stop receiving its events.
- `CMP-R12` The public API exposes component reads without a token while writes require a valid API token.

**Stories:**
- `CMP-UC01` [P1] Operator registers components grouped on the status page (CMP-R01, CMP-R05, CMP-R09)
  - Given an enabled component, when the status page loads, then it appears under its group in order
  - Given a component without a group, when listed, then it appears under the fallback group
- `CMP-UC02` [P1] Visitor sees overall system status derived from components (CMP-R02, CMP-R03, CMP-R04)
  - Given half the enabled components in major outage, when status is computed, then the system reports danger
  - Given all enabled components operational and no unresolved incident, when computed, then the system reports success
- `CMP-UC03` [P2] Silent component status change during incident reporting (CMP-R06, CMP-R07)
  - Given an incident update with a component status, when applied, then the component status changes without emitting a notification event

## incidents (INC) - Incidents with investigation status updates, message templates, visibility control and optional component linkage.
- **Incident**: id, name, status, message, visible, stickied, notifications, componentId, occurredAt, userId, deletedAt, createdAt
- **IncidentUpdate**: id, incidentId, status, message, userId, createdAt
- **IncidentTemplate**: id, name, slug, template
- States Incident: investigating -> identified | watching -> fixed
- `INC-R01` An incident requires a name, a message, a status and a visibility flag to be created.
- `INC-R02` Incident status is one of investigating, identified, watching and fixed; fixed marks the incident resolved.
- `INC-R03` Every incident update copies its status onto the parent incident, so the incident always reflects the latest update.
- `INC-R04` An incident may link to a component and optionally change that component's status silently.
- `INC-R05` Incidents with visible false are hidden from guests; authenticated users see a broader visibility range.
- `INC-R06` Stickied incidents are pinned at the top of the status page incident list.
- `INC-R07` The notifications flag and system settings decide whether subscribers are emailed about the incident.
- `INC-R08` An incident template renders the message through a sandboxed Twig environment with template variables and incident fields.
- `INC-R09` occurred_at defaults to now; a custom timestamp must parse as Y-m-d H:i or creation fails.
- `INC-R10` Creating, updating or deleting an incident emits events that store an audit action and trigger notifications.
- `INC-R11` Only visible incidents send email notifications to subscribers.
- `INC-R12` Deleting an incident removes it and emits a removed event.
- `INC-R13` Incident updates are listed chronologically under their incident on the status page.
- `INC-R14` The status page groups incidents by occurred_at calendar day.

**Stories:**
- `INC-UC01` [P1] Operator reports an incident and posts updates (INC-R01, INC-R02, INC-R03)
  - Given a new incident, when the first update is posted, then the incident status mirrors the update status
  - Given an incident, when it is fixed, then is_resolved becomes true
- `INC-UC02` [P1] Visitor browses past incidents grouped by day (INC-R05, INC-R11, INC-R14)
  - Given a hidden incident, when a guest loads the status page, then it is not listed
  - Given incidents on two days, when the page loads, then they are grouped by occurred_at day
- `INC-UC03` [P2] Operator uses a template to create an incident (INC-R08, INC-R09)
  - Given an incident template slug, when creating an incident, then the message renders from template variables
  - Given an invalid occurred_at format, when creating, then creation fails with a timestamp error

## schedules (SCH) - Scheduled maintenance windows linked to components, with lifecycle statuses and notification suppression.
- **Schedule**: id, name, message, status, scheduledAt, completedAt, createdAt
- **ScheduleComponent**: scheduleId, componentId
- States Schedule: upcoming -> in_progress -> complete
- `SCH-R01` Schedule status is an integer between 0 and 2 mapping to upcoming, in progress and complete.
- `SCH-R02` A schedule links to components through a pivot table so affected components are known.
- `SCH-R03` Schedules whose scheduled_at has passed and are not complete count as in progress.
- `SCH-R04` While at least one schedule is in progress, subscriber notifications can be suppressed by the suppress_notifications_in_maintenance setting.
- `SCH-R05` Creating, updating or deleting a schedule emits events that store an audit action and may email subscribers.
- `SCH-R06` A schedule shows on the public status page as maintenance with its scheduled_at timestamp.
- `SCH-R07` Completing a schedule records completed_at; only upcoming and in-progress schedules are shown as active maintenance.

**Stories:**
- `SCH-UC01` [P1] Operator schedules maintenance for selected components (SCH-R01, SCH-R02, SCH-R06)
  - Given selected components, when a schedule is created, then it links them and appears as upcoming maintenance
  - Given scheduled_at in the past and status upcoming, when evaluated, then it counts as in progress
- `SCH-UC02` [P2] Notifications are muted during maintenance (SCH-R04)
  - Given an in-progress schedule and suppression enabled, when a component status changes, then subscribers are not emailed

## metrics (MET) - Custom metrics with sum or average calculation, visibility levels and timestamped points.
- **Metric**: id, name, description, suffix, calcType, visibility, defaultValue
- **MetricPoint**: id, metricId, value, counter, createdAt
- `MET-R01` Metric calculation type is sum (0) or average (1) and determines how points are aggregated for display.
- `MET-R02` A metric point's calculated value equals its value multiplied by its counter.
- `MET-R03` A metric point's created_at is rounded to the nearest 30-second interval before storage.
- `MET-R04` Metric visibility is authenticated-only (0), guest-visible (1) or hidden (2), controlling who sees it.
- `MET-R05` A metric point requires a numeric value; missing or non-numeric values fail validation.
- `MET-R06` Creating, updating or deleting a metric or point emits an event that stores an audit action.

**Stories:**
- `MET-UC01` [P1] Operator defines a metric and pushes points (MET-R01, MET-R05, MET-R02)
  - Given a metric, when a point with value 10 and counter 2 is posted, then its calculated value is 20
  - Given a point without a numeric value, when posted, then validation fails
- `MET-UC02` [P2] Visitor views metrics allowed by visibility (MET-R04)
  - Given a guest-visible metric, when the status page loads, then its graph is shown
  - Given a hidden metric, when a guest loads, then it is not shown

## subscribers (SUB) - Status-page subscribers identified by email, verified via code, subscribed globally or per component, notified by email.
- **Subscriber**: id, email, phoneNumber, slackWebhookUrl, verifyCode, verifiedAt, global, createdAt
- **Subscription**: id, subscriberId, componentId
- States Subscriber: unverified -> verified
- `SUB-R01` A subscriber is identified by email; subscribing with an existing email returns the existing subscriber.
- `SUB-R02` Subscribing without a component list subscribes to all components; with a list only those components.
- `SUB-R03` A subscriber becomes verified when verified_at is set, typically via a verification code sent by email.
- `SUB-R04` The global flag is true when the subscriber is subscribed to every enabled component.
- `SUB-R05` On a component status change, verified global subscribers and verified subscribers of that component are emailed, deduplicated.
- `SUB-R06` Unsubscribing deletes all the subscriber's subscriptions and then the subscriber record.
- `SUB-R07` Updating a subscriber's component subscriptions recomputes the global flag against the enabled components.
- `SUB-R08` A subscriber may carry optional phone_number and slack_webhook_url contact channels alongside email.
- `SUB-R09` Only verified subscribers receive notification emails.

**Stories:**
- `SUB-UC01` [P1] Visitor subscribes to status updates for chosen components (SUB-R01, SUB-R02, SUB-R03, SUB-R09)
  - Given a new email, when subscribing to two components, then a subscriber with two subscriptions is created and a verification is sent
  - Given an unverified subscriber, when a component changes status, then no email is sent
- `SUB-UC02` [P1] Verified subscriber is notified of a component status change (SUB-R04, SUB-R05, SUB-R09)
  - Given a verified global subscriber, when any component changes status, then they receive one notification
  - Given a verified subscriber of another component, when a component changes, then they are not notified
- `SUB-UC03` [P2] Subscriber unsubscribes completely (SUB-R06)
  - Given a subscriber with subscriptions, when unsubscribing, then all subscriptions and the subscriber are deleted

## users (USR) - Dashboard users with admin and user levels, email invites, self-signup and per-user API tokens for the public API.
- **User**: id, username, email, password, apiToken, level, createdAt
- **Invite**: id, email, code, claimedAt, createdAt
- `USR-R01` User level is admin (1) or user (2); admin-only routes are guarded by the admin middleware.
- `USR-R02` API writes authenticate via the X-Cachet-Token header resolved to a user's api_token; reads are public.
- `USR-R03` The API read group requires no token while the write group rejects requests without a valid token.
- `USR-R04` An invite is claimed once by setting claimed_at and lets the invited user set credentials.
- `USR-R05` Signup creates a level-user account during initial setup.
- `USR-R06` Each user can generate an API token used for API authentication.
- `USR-R07` Dashboard access requires an authenticated web session; anonymous visitors only reach public pages.

**Stories:**
- `USR-UC01` [P1] Admin invites a teammate who claims the invite (USR-R04, USR-R01)
  - Given an invite, when claimed, then claimed_at is set and the user can sign in
  - Given a level-user account, when accessing admin routes, then access is denied
- `USR-UC02` [P1] Integration authenticates to the write API with a token (USR-R02, USR-R03, USR-R06)
  - Given a valid api_token, when posting a component, then the write succeeds
  - Given no token, when posting a component, then a 401 is returned

## Non-functional
- `NF01` Public API reads require no token while all writes require a valid X-Cachet-Token API token.
- `NF02` Metric point timestamps are rounded to 30-second intervals before storage.
- `NF03` Status page incident history is grouped by occurred_at calendar day with configurable days per page.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream Cachet 2.4 branch at commit d466699; the 3.x branch is a skeleton and was not used.
- `A02` Single-tenant self-hosted deployment; there is no multi-tenant isolation in the extracted domains.
- `A03` Notifications are email-based via Laravel notifications; SMS/Slack channels exist as subscriber fields.

## Constraints
- **team**: Cachet open-source community (cachethq)
- **deadline**: na: community open-source project; the 2.4 branch is the maintained product line
- **budget_monthly**: na: self-hosted PHP application; cost is limited to the operator's own infrastructure
- **infra_allowed**: ['mysql', 'postgresql', 'sqlite', 'smtp mail server for notifications', 'laravel queue driver (sync, database or redis)']
- **infra_forbidden**: ['vendor-hosted-only services required for core runtime']

## Technical plan
- **backend**: PHP Laravel application (2.4 branch): controllers, managers, repositories, Eloquent models
- **database**: relational DB via Laravel database config: MySQL (default), PostgreSQL or SQLite
- **frontend**: Blade templates for the public status page and the dashboard UI
- **queue**: Laravel queue for notifications and scheduled jobs (sync driver by default)
- **mail**: Laravel mail notifications via SMTP (MAIL_DRIVER) to subscribers
- **api**: REST API v1 under /api/v1 with public reads and X-Cachet-Token writes
- `D01` Overall system status is computed on read from enabled components and unresolved incidents, not stored
  - because: a single aggregate can never drift from component truth; thresholds like major_outage_rate stay configurable (CMP-R02, CMP-R03, CMP-R04)
  - rejected: persisted status flag updated by every component change
  - accepted_loss: each status-page read recomputes the aggregation over components
  - revisit_when: status pages with thousands of components need cached aggregates
- `D02` Incident updates sync their status onto the parent incident and incident creation may silently update a linked component
  - because: the incident always reflects its latest update (INC-R03) and component changes caused by incidents do not spam subscribers (INC-R04, CMP-R07)
  - rejected: independent incident and component status lifecycles
  - accepted_loss: component status can change as a side effect of incident writes
  - revisit_when: operators need component status decoupled from incident updates
- `D03` Subscribers are email-identified, verified via a code, and notified only when verified
  - because: prevents spam to arbitrary addresses and keeps a per-component or global subscription model (SUB-R01, SUB-R03, SUB-R09)
  - rejected: unverified one-click subscriptions
  - accepted_loss: delivery depends on the subscriber completing email verification
  - revisit_when: additional channels (SMS, Slack) become first-class verified contacts
- `D04` API v1 reads are public while writes require the X-Cachet-Token header mapped to a user api_token
  - because: status data is meant to be consumed publicly while mutations stay authenticated (USR-R02, USR-R03, CMP-R12)
  - rejected: token required for all API access
  - accepted_loss: write endpoints must resolve and check the token on every request
  - revisit_when: fine-grained per-token scopes are needed

## Data model
- **Component**: id, name, description, link, status, enabled, order, groupId, tags, createdAt, updatedAt
  - groupId -> ComponentGroup (many-to-one)
  - Incident.componentId -> Incident (one-to-many)
  - ScheduleComponent.componentId -> ScheduleComponent (one-to-many)
  - Subscription.componentId -> Subscription (one-to-many)
- **ComponentGroup**: id, name, order, collapsed
  - groupId -> Component (one-to-many)
- **Incident**: id, name, status, message, visible, stickied, notifications, componentId, occurredAt, userId, deletedAt, createdAt
  - componentId -> Component (many-to-one)
  - userId -> User (many-to-one)
  - IncidentUpdate.incidentId -> IncidentUpdate (one-to-many)
- **IncidentUpdate**: id, incidentId, status, message, userId, createdAt
  - incidentId -> Incident (many-to-one)
  - userId -> User (many-to-one)
- **IncidentTemplate**: id, name, slug, template
- **Metric**: id, name, description, suffix, calcType, visibility, defaultValue
  - MetricPoint.metricId -> MetricPoint (one-to-many)
- **MetricPoint**: id, metricId, value, counter, createdAt
  - metricId -> Metric (many-to-one)
- **Schedule**: id, name, message, status, scheduledAt, completedAt, createdAt
  - scheduleId -> ScheduleComponent (one-to-many)
  - ScheduleComponent -> Component (many-to-many)
- **ScheduleComponent**: scheduleId, componentId
  - scheduleId -> Schedule (many-to-one)
  - componentId -> Component (many-to-one)
- **Subscriber**: id, email, phoneNumber, slackWebhookUrl, verifyCode, verifiedAt, global, createdAt
  - Subscription.subscriberId -> Subscription (one-to-many)
  - Subscription.componentId -> Component (many-to-many)
- **Subscription**: id, subscriberId, componentId
  - subscriberId -> Subscriber (many-to-one)
  - componentId -> Component (many-to-one)
- **User**: id, username, email, password, apiToken, level, createdAt
  - Incident.userId -> Incident (one-to-many)
  - IncidentUpdate.userId -> IncidentUpdate (one-to-many)
  - Invite.email -> Invite (one-to-many)
- **Invite**: id, email, code, claimedAt, createdAt
  - claimed email -> User (many-to-one)

## Contracts
- Contract `public_status_api` [http] components -> incidents -> metrics -> schedules -> public_visitors (CMP-R02, CMP-R03, CMP-R04, CMP-R10, CMP-R12, SCH-R06, MET-R04)
  - idempotency: reads are side-effect free; repeated reads return the same aggregated status
- Contract `write_api` [http] users -> components -> incidents -> schedules -> metrics -> subscribers -> external_api_clients (USR-R02, USR-R03, USR-R06, CMP-R12)
  - idempotency: mutations authenticated via X-Cachet-Token; creates use natural keys where defined
- Contract `incident_notifications` [event] incidents -> subscribers -> components (INC-R07, INC-R10, INC-R11, SUB-R05, SUB-R09)
  - idempotency: notification emails deduplicated per subscriber per event (SUB-R05)
  - on_failure: notification failure does not roll back the incident; mail is queued and failures surface in logs (INC-R10, INC-R11)
- Contract `component_status_events` [event] components -> incidents -> subscribers (CMP-R06, CMP-R07, CMP-R11, SUB-R05)
  - idempotency: status-changed events suppressed when the update is flagged silent (CMP-R06, CMP-R07)
  - on_failure: a failed notification does not revert the component status change
- Contract `maintenance_notifications` [event] schedules -> subscribers (SCH-R04, SCH-R05, SUB-R09)
  - idempotency: in-progress schedules suppress subscriber notifications when configured (SCH-R04)
  - on_failure: schedule writes still succeed if notification dispatch fails; audit event already stored (SCH-R05)
- Contract `subscriber_verification` [http] subscribers -> email_subscribers (SUB-R01, SUB-R02, SUB-R03, SUB-R06, SUB-R09)
  - idempotency: subscribing with an existing email returns the existing subscriber (SUB-R01)

---
Gate status: OK
