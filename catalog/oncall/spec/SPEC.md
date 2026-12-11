# Spec (generated; do not edit)

**Incident management platform where alerts received through integrations are grouped, routed by channel filters and escalated through on-call schedules until acknowledged or resolved.**  (size M)

**Users:** org_admin: Organization administrator who manages users, teams, schedules, escalation chains and channels; team_admin: Team-scoped administrator managing resources shared with the team; member: Organization member who can be on-call, acknowledge and resolve alert groups; service_account: Machine identity that creates alert receive channels and sends alerts; external_caller: Alerting system (Prometheus, Grafana, Alertmanager) POSTing alerts to a channel token

**Scope:** alert receive channels, channel filters and routing to escalation chains; escalation chains and ordered escalation steps with wait times and notify targets; on-call schedules with shifts, rotations, overrides and iCal exports; shift swap requests between schedule users; alert groups with acknowledge, resolve, silence and autoresolve lifecycle; organizations, teams, users, service accounts and RBAC permission checks

**Out of scope:** user authentication, SSO and Grafana login mechanics (auth_token, social_auth); Slack, Telegram, email and phone notification transport details; Grafana plugin embedding and Grafana alerting sync internals; Grafana Incident (api_for_grafana_incident) product flow; heartbeats, exotel/zvonok phone provider specifics and mobile app push; UI screens, chatops message rendering and email templates

## alerts (ALT) - Alert receive channels that ingest external alerts, route them through channel filters and group them into alert groups with an acknowledge/resolve/silence lifecycle.
- **AlertReceiveChannel**: id, publicPrimaryKey, organizationId, teamId, authorId, serviceAccountId, integration, token, allowSourceBasedResolving, verbalName, deletedAt, groupingIdTemplate, resolveConditionTemplate, acknowledgeConditionTemplate, rateLimitedInSlackAt
- **ChannelFilter**: id, publicPrimaryKey, alertReceiveChannelId, escalationChainId, order, filteringTerm, filteringTermType, filteringLabels, isDefault, notifyInSlack, notifyInTelegram, slackChannelId
- **AlertGroup**: id, publicPrimaryKey, channelId, channelFilterId, distinction, isOpenForGrouping, resolved, resolvedAt, resolvedBy, acknowledged, acknowledgedAt, acknowledgedBy, silenced, silencedAt, silencedUntil, silencedByUser, rawEscalationSnapshot, maintenanceUuid, rootAlertGroupId, responseTime
- **Alert**: id, publicPrimaryKey, alertGroupId, title, message, startsAt, endsAt, status, wipedAt
- **AlertGroupLogRecord**: id, type, reason, authorId, actionSource, createdAt
- States AlertGroup: new -> acknowledged -> resolved ; new|acknowledged -> silenced ; silenced -> previous state when silencedUntil passes
- `ALT-R01` Every alert receive channel has a unique token used by external callers to POST alerts.
- `ALT-R02` Channels are soft-deleted via deletedAt; at most one active direct-paging integration exists per organization and team.
- `ALT-R03` Incoming alerts are routed by evaluating channel filters in stored order and the first satisfying filter wins; the default filter matches any alert and acts as fallback.
- `ALT-R04` A filter matches by regex against the raw alert payload, by a Jinja2 expression evaluating to truthy, or by requiring every configured label pair to be present with equal values.
- `ALT-R05` A filter that fails to compile (invalid regex or Jinja2) or whose labels are missing never matches; the error is logged and matching continues.
- `ALT-R06` Alerts are grouped into an alert group keyed by channel, channel filter and grouping distinction; the database enforces at most one open group per combination.
- `ALT-R07` A custom grouping id template can override the default distinction so alerts from different sources merge or split as configured.
- `ALT-R08` An alert carrying a resolve signal auto-resolves the latest open group of the same distinction when the channel allows source-based resolving.
- `ALT-R09` Acknowledging or resolving records the actor, timestamp and source (user, backsync or alert source) in the group's log records.
- `ALT-R10` Silencing an already resolved or acknowledged group first un-resolves and un-acknowledges it, then applies the silence; silence therefore takes precedence in derived status.
- `ALT-R11` Silence with a positive delay sets silencedUntil and schedules an unsilence task plus a delayed escalation step; silence without delay silences forever.
- `ALT-R12` Derived status precedence is resolved, then acknowledged, then silenced, then new.
- `ALT-R13` An alert group flagged as a maintenance incident stops being treated as a regular incident until maintenance is disabled.
- `ALT-R14` Wiping a group resolves it with reason wiped, clears its distinction and title, and wipes all its alerts.
- `ALT-R15` When an integration is rate-limited in Slack, the channel records rateLimitedInSlackAt and a rate-limit message task.

**Stories:**
- `ALT-UC01` [P1] External alerting system sends an alert to a channel token (ALT-R01, ALT-R03, ALT-R04, ALT-R06)
  - Given a channel with filters, when an alert matches the first filter, then it is routed to that filter's escalation chain
  - Given no filter matches, when the alert arrives, then the default filter handles it
  - Given an identical open group exists, when a new alert arrives, then it is added to that group instead of creating a duplicate
- `ALT-UC02` [P1] Responder acknowledges and resolves an alert group (ALT-R09, ALT-R12)
  - Given a new alert group, when a user acknowledges it, then status becomes acknowledged and a log record is written
  - Given an acknowledged group, when it is resolved, then status becomes resolved
- `ALT-UC03` [P1] Responder silences a noisy group for a period (ALT-R10, ALT-R11, ALT-R12)
  - Given an acknowledged group, when it is silenced for 2 hours, then it becomes unacknowledged and silenced until that time
  - Given a silenced group with silencedUntil in the future, when time passes the deadline, then it returns to its previous state
- `ALT-UC04` [P2] Monitoring system resolves incidents automatically (ALT-R08)
  - Given a channel allowing source-based resolving, when an OK signal arrives for an open group, then the group is resolved automatically
- `ALT-UC05` [P2] Admin wipes a group created by mistake (ALT-R14)
  - Given an open alert group, when an admin wipes it, then it is resolved as wiped, loses its title and distinction, and its alerts are wiped

## escalation (ESC) - Escalation chains and their ordered steps that notify on-call users, groups, schedules or teams until the alert group resolves.
- **EscalationChain**: id, publicPrimaryKey, organizationId, teamId, name
- **EscalationPolicy**: id, publicPrimaryKey, escalationChainId, order, step, waitDelay, notifyScheduleId, notifyToGroupId, notifyToTeamMembersId, notifyToUsersQueue, fromTime, toTime, numAlertsInWindow, numMinutesInWindow, customWebhookId, severity, important
- `ESC-R01` Escalation chain names are unique per organization.
- `ESC-R02` Escalation steps are ordered within a chain and the pair (escalation chain, order) is unique at the database level.
- `ESC-R03` The step type must belong to the internal API step whitelist; unknown step values are rejected.
- `ESC-R04` Steps flagged as important are rejected for step types that have no important variant (wait, notify-all, final-resolve, webhook, time-window and repeat-escalation steps).
- `ESC-R05` Each step type accepts only its own set of related fields; submitting a field belonging to a different step type is rejected as an invalid combination.
- `ESC-R06` Slack-specific steps are rejected when the organization has no Slack team identity configured.
- `ESC-R07` The declare-incident step is rejected when the organization does not have the feature enabled.
- `ESC-R08` A repeat-escalation step restarts the chain from the beginning and is capped at 5 repetitions.
- `ESC-R09` Important variants of notify steps target the same recipients but mark the notification as important; internal API exposes default steps and maps them to important variants when requested.
- `ESC-R10` Escalation chains belong to an organization and may be scoped to a team or shared organization-wide when team is null.
- `ESC-R11` Copying an escalation chain creates a new chain with fresh public keys and preserves each step's notify targets and user queue.
- `ESC-R12` Internal API representations of steps render verbal descriptions such as wait N minutes or notify users one by one (round-robin).

**Stories:**
- `ESC-UC01` [P1] Admin builds an escalation chain that waits then notifies the on-call schedule (ESC-R01, ESC-R02, ESC-R03, ESC-R05, ESC-R10)
  - Given a valid wait step and a notify-schedule step, when the admin creates the chain, then steps are stored in order with unique positions
  - Given a step type wait, when the admin submits notify_schedule in the same step, then the request is rejected as an invalid combination
- `ESC-UC02` [P1] Admin adds conditional escalation steps (ESC-R04, ESC-R05, ESC-R08)
  - Given a wait step, when the admin marks it important, then the request is rejected because wait has no important variant
  - Given a repeat-escalation step, when the alert group stays unresolved, then escalation restarts at most 5 times
- `ESC-UC03` [P2] Admin copies an existing chain for another team (ESC-R01, ESC-R10, ESC-R11)
  - Given an existing chain with steps, when the admin copies it to a team, then a new chain is created with the same steps and recipients
- `ESC-UC04` [P2] Admin configures Slack-dependent or incident steps (ESC-R06, ESC-R07)
  - Given an organization without Slack configured, when the admin adds a Slack user-group step, then the request is rejected
  - Given declare-incident disabled for the organization, when the step is submitted, then the request is rejected

## schedules (SCH) - On-call schedules made of dated shifts with rotations, overrides and iCal export, plus gap and empty-shift detection.
- **OnCallSchedule**: id, publicPrimaryKey, organizationId, teamId, name, timeZone, slackChannelId, slackUserGroupId, notifyOnCallShiftFreq, mentionOnCallStart, mentionOnCallNext, notifyEmptyOnCall, hasGaps, gapsReportSentAt, hasEmptyShifts, emptyShiftsReportSentAt
- **CustomOnCallShift**: id, publicPrimaryKey, organizationId, teamId, scheduleId, name, timeZone, source, type, start, duration, rotationStart, frequency, interval, until, weekStart, byDay, byMonth, byMonthday, users, rollingUsers, startRotationFromUserIndex, priorityLevel, updatedShiftId
- **ScheduleEvent**: start, end, users, priorityLevel
- States CustomOnCallShift: created -> ended_early | superseded
- `SCH-R01` An on-call schedule belongs to an organization, may belong to a team, and exposes a unique public key.
- `SCH-R02` Schedule variants exist for web-managed, iCal-imported and calendar-driven schedules, sharing the same shift model.
- `SCH-R03` A shift has one of four types: single event, recurrent event, rolling-users rotation, or override; overrides replace underlying coverage for their window.
- `SCH-R04` Recurrent shifts support hourly, daily, weekly and monthly frequencies with interval, until, week start and iCal-style by-day, by-month and by-monthday rules.
- `SCH-R05` Rolling-users shifts rotate a queue of user groups starting at start_rotation_from_user_index and rotation_start; each rotation slot assigns one group.
- `SCH-R06` The final schedule resolves rotations and overrides into concrete events sorted by start time, merging overlapping intervals.
- `SCH-R07` Editing a started web shift soft-deletes it by truncating until to the current time; for override shifts the duration is also shortened to match.
- `SCH-R08` Deleting a shift that is not yet started removes it hard and relinks the updated_shift chain of the schedule.
- `SCH-R09` Schedules cache primary and overrides iCal files and regenerate the final schedule iCal whenever shifts change.
- `SCH-R10` A background check scans the next N days for coverage gaps and empty shifts and sends a report at most once per schedule per report date.
- `SCH-R11` Empty on-call notification mode selects who is told about empty slots: all channel members, the person from the previous slot, or a plain informational message.
- `SCH-R12` Shift swap requests are applied when computing final events, annotating affected users with the swap request reference.
- `SCH-R13` Shift times are interpreted in the shift or schedule time zone and normalized to UTC for storage and iCal export.
- `SCH-R14` A schedule quality report computes per-user on-call duration and a balance score over a date range.

**Stories:**
- `SCH-UC01` [P1] Admin creates a weekly rolling-users rotation covering 24/7 (SCH-R01, SCH-R03, SCH-R05, SCH-R06, SCH-R13)
  - Given three user groups and a weekly rotation, when shifts are resolved, then each week slot is assigned to the next group in rotation
  - Given an override shift overlapping the rotation, when the final schedule is computed, then the override users take precedence in that window
- `SCH-UC02` [P1] Admin deletes a shift that already started (SCH-R07)
  - Given a started web shift, when it is deleted, then the shift keeps existing with until truncated to now instead of being removed
  - Given an override shift started in the past, when it is deleted, then its duration is shortened to end at now
- `SCH-UC03` [P2] Admin previews a shift before saving (SCH-R06)
  - Given an unsaved rotation, when preview is requested, then concrete schedule events are returned without persisting anything
- `SCH-UC04` [P2] System detects uncovered days in a schedule (SCH-R10, SCH-R11)
  - Given a schedule with a gap tomorrow, when the gap check runs, then a report is sent and gapsReportSentAt prevents a duplicate report the same day

## shift-swaps (SWP) - Requests where an on-call user asks another schedule member to take over (part of) their shift.
- **ShiftSwapRequest**: id, publicPrimaryKey, scheduleId, swapStart, swapEnd, description, beneficiaryId, benefactorId, slackMessageId, deletedAt, createdAt, updatedAt
- States ShiftSwapRequest: open -> taken ; open -> past_due ; open|taken -> deleted
- `SWP-R01` A shift swap request status is derived: open, taken (benefactor set), past_due (start passed untaken) or deleted (deletedAt set).
- `SWP-R02` Swap start and end are guaranteed to be stored in UTC when created through the internal API.
- `SWP-R03` The beneficiary cannot take their own swap request; the attempt is rejected.
- `SWP-R04` Only open requests can be taken; requests that are taken, past due or deleted are rejected.
- `SWP-R05` Deleting a request is a soft delete setting deletedAt; the final schedule iCal is refreshed afterwards.
- `SWP-R06` Possible benefactors are the users related to the schedule, excluding the beneficiary.
- `SWP-R07` Taking a request sets the benefactor, notifies the beneficiary and updates the Slack message attached to the request.
- `SWP-R08` The description field is limited to 3000 characters.
- `SWP-R09` Follow-up reminders are scheduled at fixed offsets before the swap start (4 weeks down to 12 hours).
- `SWP-R10` A public key with the SSR prefix uniquely identifies each request.

**Stories:**
- `SWP-UC01` [P1] On-call user asks a colleague to cover their shift (SWP-R01, SWP-R02, SWP-R06, SWP-R08, SWP-R10)
  - Given an on-call user in a schedule, when they create a swap request for a future window, then it appears as open for other schedule users
  - Given a request window in the past, when listing requests, then it shows as past_due
- `SWP-UC02` [P1] Colleague takes the swap (SWP-R03, SWP-R04, SWP-R07)
  - Given an open request, when another schedule user takes it, then the benefactor is set and the beneficiary is notified
  - Given the beneficiary tries to take their own request, when the take is attempted, then it is rejected
  - Given an already taken request, when a second user tries to take it, then it is rejected
- `SWP-UC03` [P2] Requester cancels the swap request (SWP-R01, SWP-R05)
  - Given an open request, when the requester deletes it, then deletedAt is set and the status becomes deleted

## organizations (ORG) - Multi-tenant organization model with teams, users, service accounts and RBAC permission checks that scope every other domain.
- **Organization**: id, publicPrimaryKey, stackId, orgId, name, isMoved, defaultSlackChannelId, alertGroupTableColumns, provisionedPlugins
- **Team**: id, publicPrimaryKey, organizationId, teamId, name, email, avatarUrl, isSharingResourcesToAll
- **User**: id, publicPrimaryKey, userId, organizationId, username, role, permissions, isActive, notificationRule
- **ServiceAccount**: id, grafanaId, organizationId, name
- `ORG-R01` An organization is unique per (stackId, orgId) pair representing the Grafana stack tenant.
- `ORG-R02` A team is unique per (organization, teamId) and its name is limited to 300 characters.
- `ORG-R03` A user is unique per (userId, organization, isActive); setting isActive to null on deletion allows the same user to be re-added later.
- `ORG-R04` When RBAC is enabled for the organization, authorization checks the user's permissions JSON using IRM-converted permission values; otherwise it falls back to legacy role comparison.
- `ORG-R05` Legacy role checks pass when the user's role is at most the permission's fallback role, so admins implicitly hold editor-level permissions.
- `ORG-R06` A team resource is visible to all organization users only when isSharingResourcesToAll is true; otherwise only team members and admins can access it.
- `ORG-R07` A service account is unique per (grafanaId, organization) and can author alert receive channels.
- `ORG-R08` Under the free subscription strategy, phone calls and SMS share one per-user daily quota and emails have a separate per-user daily quota.
- `ORG-R09` Each organization can customize which columns its alert group table shows.
- `ORG-R10` Provisioning the Grafana plugin creates credentials for the organization and revoking it removes them; UI plugin id is derived per organization.
- `ORG-R11` Every business object (channels, schedules, chains, teams, users) is scoped to an organization; cross-organization access is denied by queryset filtering.
- `ORG-R12` A user may always manage their own notification settings; managing another user's settings requires the user_settings_admin permission within the same organization.

**Stories:**
- `ORG-UC01` [P1] Grafana stack provisions a new organization tenant (ORG-R01, ORG-R10, ORG-R11)
  - Given a new (stackId, orgId) pair, when the organization is created, then all its resources are isolated from other organizations
- `ORG-UC02` [P1] Admin adds a team member and shares resources (ORG-R02, ORG-R03, ORG-R06)
  - Given a team with isSharingResourcesToAll false, when a non-member user lists its resources, then they are not visible
  - Given the flag set to true, when any organization user lists them, then they are visible
- `ORG-UC03` [P1] Permission check for a protected action (ORG-R04, ORG-R05)
  - Given RBAC enabled, when a user lacks the permission in their JSON, then the action is denied even if their legacy role would allow it
  - Given RBAC disabled, when an admin performs an editor-level action, then it is allowed by role fallback
- `ORG-UC04` [P2] Free-tier user hits notification quota (ORG-R08)
  - Given the daily phone+SMS quota exhausted, when another call or SMS is attempted for that user, then no notifications remain
- `ORG-UC05` [P2] User updates another member's notification settings (ORG-R12)
  - Given a user without user_settings_admin permission, when they update another user's settings, then it is rejected; updating their own is allowed

## Non-functional
- `NF01` All public-facing objects expose a unique public primary key with a type prefix (A, C, E, F, I, O, R, S, SSR, T, U) generated at creation.
- `NF02` Open alert groups are deduplicated at the database level by the combination of channel, channel filter, grouping distinction and open-for-grouping flag.
- `NF03` Escalation chain steps are ordered and unique per chain; repeat-escalation steps are capped at 5 repetitions.
- `NF04` Shift swap and delete operations are soft (timestamps, truncated until) rather than hard deletes so history and in-flight schedules stay consistent.
- `NF05` Subscription quotas limit phone calls, SMS and emails per user under the free strategy; exceeded quotas reject notifications.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit af0fbd4 on branch dev; coverage is partial (alerts, escalation, schedules, shift swaps, organizations).
- `A02` Auth integration with Grafana IRM/RBAC is described only at the permission-check level; token issuance is out of scope.
- `A03` Channel filter matching order follows the stored order with the default filter acting as fallback.

## Constraints
- **team**: Grafana OnCall team (AGPL-3.0)
- **deadline**: na: ongoing open-source incident management product
- **budget_monthly**: na: self-hosted Django application
- **infra_allowed**: ['relational database (PostgreSQL or MySQL via Django ORM)', 'Celery broker RabbitMQ or Redis', 'notification providers Slack, Telegram, email, SMS/voice via Twilio or Exotel']
- **infra_forbidden**: ['mandatory container orchestration for core scheduling']

## Technical plan
- **language**: Python 3
- **framework**: Django + Django REST Framework with Celery workers and Channels-free polling API
- **backend**: engine/ Django project with apps per domain (alerts, schedules, integrations, user_management)
- **database**: relational database via Django ORM (PostgreSQL or MySQL; django_mysql supported)
- **queue**: Celery broker RabbitMQ or Redis for escalations, notifications and scheduled tasks
- **frontend**: React SPA (grafana-plugin) embedding engine APIs plus public API
- **notifications**: provider apps for Slack, Telegram, email, SMS/voice (Twilio, Exotel), webhooks and mobile push
- `D01` Every public object exposes a prefixed publicPrimaryKey generated at creation
  - because: NF01 keeps API identifiers stable and typed across channels, schedules, users and alert groups for the Grafana plugin
  - rejected: raw sequential database ids
  - accepted_loss: an extra unique column maintained per object type
  - revisit_when: key generation becomes a write-path bottleneck
- `D02` Open alert groups are deduplicated at the database level by channel, channel filter, distinction and open flag
  - because: NF02 guarantees at most one open group per combination under concurrent alert ingestion
  - rejected: application-level locking or post-insert cleanup
  - accepted_loss: a partial unique index couples grouping semantics to schema
  - revisit_when: grouping rules outgrow the fixed column set
- `D03` Escalation, notification and reminder work runs as Celery tasks on a RabbitMQ or Redis broker
  - because: constraints allow a Celery broker; wait steps, rate-limit handling and unsilence timers need durable async retries
  - rejected: executing escalation synchronously inside the alert POST
  - accepted_loss: broker becomes a required runtime dependency for alerting latency
  - revisit_when: broker outages delay paging beyond acceptable incident response time
- `D04` Schedule-affecting mutations (shift edits, swap deletes) are soft deletes or timestamp truncations
  - because: NF04 keeps history and in-flight schedules consistent while the final iCal regenerates
  - rejected: hard deletes of started shifts
  - accepted_loss: queries must always filter deletedAt/until
  - revisit_when: soft-deleted row volume degrades schedule reads

## Data model
- **AlertReceiveChannel**: id, publicPrimaryKey, organizationId, teamId, authorId, serviceAccountId, integration, token, allowSourceBasedResolving, verbalName, deletedAt, groupingIdTemplate, resolveConditionTemplate, acknowledgeConditionTemplate, rateLimitedInSlackAt
  - organizationId -> Organization (many-to-one)
  - teamId -> Team (many-to-one)
  - authorId -> User (many-to-one)
  - serviceAccountId -> ServiceAccount (many-to-one)
  - alertReceiveChannelId -> ChannelFilter (one-to-many)
  - channelId -> AlertGroup (one-to-many)
- **ChannelFilter**: id, publicPrimaryKey, alertReceiveChannelId, escalationChainId, order, filteringTerm, filteringTermType, filteringLabels, isDefault, notifyInSlack, notifyInTelegram, slackChannelId
  - alertReceiveChannelId -> AlertReceiveChannel (many-to-one)
  - escalationChainId -> EscalationChain (many-to-one)
  - channelFilterId -> AlertGroup (one-to-many)
- **AlertGroup**: id, publicPrimaryKey, channelId, channelFilterId, distinction, isOpenForGrouping, resolved, resolvedAt, resolvedBy, acknowledged, acknowledgedAt, acknowledgedBy, silenced, silencedAt, silencedUntil, silencedByUser, rawEscalationSnapshot, maintenanceUuid, rootAlertGroupId, responseTime
  - channelId -> AlertReceiveChannel (many-to-one)
  - channelFilterId -> ChannelFilter (many-to-one)
  - rootAlertGroupId -> AlertGroup (many-to-one)
  - rootAlertGroupId -> AlertGroup (one-to-many)
  - alertGroupId -> Alert (one-to-many)
- **Alert**: id, publicPrimaryKey, alertGroupId, title, message, startsAt, endsAt, status, wipedAt
  - alertGroupId -> AlertGroup (many-to-one)
- **AlertGroupLogRecord**: id, type, reason, authorId, actionSource, createdAt
  - authorId -> User (many-to-one)
- **EscalationChain**: id, publicPrimaryKey, organizationId, teamId, name
  - organizationId -> Organization (many-to-one)
  - teamId -> Team (many-to-one)
  - escalationChainId -> ChannelFilter (one-to-many)
  - escalationChainId -> EscalationPolicy (one-to-many)
- **EscalationPolicy**: id, publicPrimaryKey, escalationChainId, order, step, waitDelay, notifyScheduleId, notifyToGroupId, notifyToTeamMembersId, notifyToUsersQueue, fromTime, toTime, numAlertsInWindow, numMinutesInWindow, customWebhookId, severity, important
  - escalationChainId -> EscalationChain (many-to-one)
  - notifyScheduleId -> OnCallSchedule (many-to-one)
- **OnCallSchedule**: id, publicPrimaryKey, organizationId, teamId, name, timeZone, slackChannelId, slackUserGroupId, notifyOnCallShiftFreq, mentionOnCallStart, mentionOnCallNext, notifyEmptyOnCall, hasGaps, gapsReportSentAt, hasEmptyShifts, emptyShiftsReportSentAt
  - organizationId -> Organization (many-to-one)
  - teamId -> Team (many-to-one)
  - notifyScheduleId -> EscalationPolicy (one-to-many)
  - scheduleId -> CustomOnCallShift (one-to-many)
  - scheduleId -> ShiftSwapRequest (one-to-many)
- **CustomOnCallShift**: id, publicPrimaryKey, organizationId, teamId, scheduleId, name, timeZone, source, type, start, duration, rotationStart, frequency, interval, until, weekStart, byDay, byMonth, byMonthday, users, rollingUsers, startRotationFromUserIndex, priorityLevel, updatedShiftId
  - organizationId -> Organization (many-to-one)
  - teamId -> Team (many-to-one)
  - scheduleId -> OnCallSchedule (many-to-one)
  - updatedShiftId -> CustomOnCallShift (many-to-one)
  - updatedShiftId -> CustomOnCallShift (one-to-many)
- **ScheduleEvent**: start, end, users, priorityLevel
- **ShiftSwapRequest**: id, publicPrimaryKey, scheduleId, swapStart, swapEnd, description, beneficiaryId, benefactorId, slackMessageId, deletedAt, createdAt, updatedAt
  - scheduleId -> OnCallSchedule (many-to-one)
  - beneficiaryId -> User (many-to-one)
  - benefactorId -> User (many-to-one)
- **Organization**: id, publicPrimaryKey, stackId, orgId, name, isMoved, defaultSlackChannelId, alertGroupTableColumns, provisionedPlugins
  - organizationId -> AlertReceiveChannel (one-to-many)
  - organizationId -> EscalationChain (one-to-many)
  - organizationId -> OnCallSchedule (one-to-many)
  - organizationId -> CustomOnCallShift (one-to-many)
  - organizationId -> Team (one-to-many)
  - organizationId -> User (one-to-many)
  - organizationId -> ServiceAccount (one-to-many)
- **Team**: id, publicPrimaryKey, organizationId, teamId, name, email, avatarUrl, isSharingResourcesToAll
  - organizationId -> Organization (many-to-one)
  - teamId -> AlertReceiveChannel (one-to-many)
  - teamId -> EscalationChain (one-to-many)
  - teamId -> OnCallSchedule (one-to-many)
  - teamId -> CustomOnCallShift (one-to-many)
- **User**: id, publicPrimaryKey, userId, organizationId, username, role, permissions, isActive, notificationRule
  - organizationId -> Organization (many-to-one)
  - authorId -> AlertReceiveChannel (one-to-many)
  - authorId -> AlertGroupLogRecord (one-to-many)
  - beneficiaryId -> ShiftSwapRequest (one-to-many)
  - benefactorId -> ShiftSwapRequest (one-to-many)
- **ServiceAccount**: id, grafanaId, organizationId, name
  - organizationId -> Organization (many-to-one)
  - serviceAccountId -> AlertReceiveChannel (one-to-many)

## Contracts
- Contract `alert-ingest` [http] Alert sources (Prometheus, Grafana, Alertmanager) -> alerts (ALT-R01, ALT-R03, ALT-R06, ALT-R08)
  - idempotency: unique channel token plus grouping by channel/filter/distinction dedupes repeated alerts; resolve signals auto-resolve open groups
  - on_failure: na: synchronous http POST
- Contract `escalation-dispatch` [queue] alerts -> escalation -> schedules (ESC-R02, ESC-R08, ESC-R09)
  - idempotency: each escalation step fires once per open group; repeat-escalation is capped at 5
  - on_failure: Celery retries with backoff; exhausted tasks leave the group open for manual or next-step handling
- Contract `schedule-ical` [http] schedules -> iCalendar clients (SCH-R06, SCH-R09, SCH-R13)
  - idempotency: final schedule iCal is regenerated deterministically whenever shifts change
  - on_failure: na: read-only export
- Contract `swap-notifications` [event] shift-swaps -> Slack (SWP-R05, SWP-R07, SWP-R09)
  - idempotency: Slack message id stored on the request dedupes follow-up reminders
  - on_failure: reminder tasks reschedule; deletedAt requests stop further notifications
- Contract `notification-quota` [job] organizations -> Email provider -> SMS/voice provider (Twilio, Exotel) (ORG-R08, ORG-R12)
  - idempotency: per-user daily counters reset each day; exceeding quota rejects the send
  - on_failure: failed sends are retried by the provider task; quota state is authoritative in DB

---
Gate status: OK
