# Spec (generated; do not edit)

**Helpdesk platform where agents handle customer tickets while automation, macros and service-level agreements control prioritization, escalation and response deadlines.**  (size M)

**Users:** admin: Administrator who configures ticket automation, macros, SLAs and system settings; agent: Support agent who creates and works tickets within granted groups; customer: End customer who creates tickets and follows up on own or shared-organization tickets; system: Scheduler and background automation acting as the built-in system user

**Scope:** ticket creation, update, lifecycle, permissions, merging, pending states and assignment timeouts; SLA selection, business-calendar deadline calculation and escalation scheduling; escalation warning and escalation event processing with daily deduplication; action-based and time-based trigger definition, execution and loop protection; macro definition, group restrictions, single-ticket application and bulk execution

**Out of scope:** mail channel ingestion, postmaster filtering and outbound channel configuration; user authentication, roles administration, SSO and account lifecycle; chat, knowledge base, reporting, AI agents and third-party issue tracker integrations; REST and GraphQL schema details beyond the behavior needed for the focused domains; user interface state, styling and localization

## tickets (TIC) - Creation, lifecycle, permissions, contact timestamps, merging and assignment behavior of support tickets.
- **Ticket**: id, number, title, group_id, state_id, priority_id, owner_id, customer_id, organization_id, note, first_response_at, close_at, last_close_at, last_contact_at, last_contact_agent_at, last_contact_customer_at, last_owner_update_at, article_count, escalation_at, pending_time, preferences, created_at, updated_at
- **Article**: id, ticket_id, type_id, sender_id, from, to, subject, body, internal, message_id, origin_by_id, preferences, created_at, updated_at
- **State**: id, name, state_type_id, next_state_id, ignore_escalation, default_create, default_follow_up, default_close, active
- **Priority**: id, name, default_create, ui_icon, ui_color, active
- **Group**: id, name, active, assignment_timeout, follow_up_possible, reopen_time_in_days
- States Ticket: new -> open -> closed | pending reminder | pending action | merged; closed -> open when reopening is permitted; pending action -> configured next state
- States Article: draft input -> created -> communication | internal | system
- `TIC-R01` Every ticket must belong to a group; attempting to create one without group_id fails authorization validation before persistence.
- `TIC-R02` A missing ticket number is generated before creation, the number must be unique, and generation gives up after 49,999 collisions.
- `TIC-R03` Ticket titles are limited to 250 characters by the datastore, and whitespace, tab and carriage-return characters are each replaced by a plain space before saving.
- `TIC-R04` A new ticket without an explicit state receives the single state flagged default_create; without an explicit priority it receives the single priority flagged default_create.
- `TIC-R05` A ticket without an owner is assigned to the system user id 1, and a non-closed ticket whose owner is inactive, lacks ticket.agent or lacks full access to its group is reset to that unassigned owner.
- `TIC-R06` An unknown customer supplied by email is validated, looked up case-insensitively and otherwise created active without a password; a phone customer is normalized and rejected when the normalized number has fewer than 6 characters.
- `TIC-R07` When the state changes to a type that is not pending reminder or pending action, pending_time is cleared; any saved pending_time has its seconds reset to zero.
- `TIC-R08` The pending processor handles due tickets in batches of 500: pending action tickets move to their state's configured next_state, while pending reminder tickets emit a reminder_reached event without changing state.
- `TIC-R09` Entering a closed state sets close_at once and refreshes last_close_at when the state changes or no previous close time exists.
- `TIC-R10` The first public, non-internal agent communication article sets first_response_at once; if the ticket is still in the default_create state, that article moves it to the default_follow_up state.
- `TIC-R11` Public non-internal communication articles update last_contact_at plus the customer or agent contact timestamp; system and internal articles do not update those contact timestamps.
- `TIC-R12` A ticket cannot merge into itself or into a ticket already in the merged state; a successful merge moves articles and links in one transaction, then sets the source ticket to merged and owner to system user id 1.
- `TIC-R13` Outside import mode, only one state may use the merged state type, and that merged state cannot be edited beyond audit metadata or destroyed.
- `TIC-R14` Agent ticket access is checked per group and action (read, create, change, full or delete); customers can access only their own tickets or tickets of a shared organization they belong to, and only a user with the global admin permission may destroy a ticket.
- `TIC-R15` For active groups with a nonzero assignment_timeout, the auto-unassign processor scans at most 600 candidate tickets per group and resets owners to system user id 1 when the last owner update is older than the timeout.

**Stories:**
- `TIC-UC01` [P1] Agent creates a ticket for a customer with defaults applied (TIC-R01, TIC-R02, TIC-R04, TIC-R05, TIC-R06)
  - Given a valid group and a new customer email, when the agent creates the ticket, then a unique numbered ticket is saved with default state, default priority and an active customer
  - Given no group, when the agent creates the ticket, then creation is rejected before the ticket is persisted
- `TIC-UC02` [P1] Agent answers a new customer ticket and the ticket becomes open work (TIC-R10, TIC-R11)
  - Given a ticket in the default_create state, when the agent sends a public communication article, then first_response_at is set and the state becomes the default_follow_up state
  - Given an internal note, when the agent saves it, then neither first_response_at nor the public contact timestamps are set by that note
- `TIC-UC03` [P1] System processes due pending tickets (TIC-R07, TIC-R08)
  - Given a pending action ticket whose pending_time is in the past, when the processor runs, then the ticket moves to the configured next state
  - Given a ticket leaving a pending state manually, when it is saved, then pending_time is cleared
- `TIC-UC04` [P2] Agent merges a duplicate ticket into the main ticket (TIC-R12, TIC-R13)
  - Given two different unmerged tickets, when the agent merges the duplicate into the main ticket, then the duplicate becomes merged and its articles belong to the main ticket
  - Given the target is already merged, when the agent attempts the merge, then the operation is rejected as unprocessable
- `TIC-UC05` [P2] Customer follows up on a ticket in a shared organization (TIC-R14)
  - Given the ticket organization is shared and the customer belongs to it, when the customer reads the ticket, then access is granted
  - Given the customer belongs to another organization, when the customer reads the ticket, then access is denied
- `TIC-UC06` [P3] System unassigns stale tickets in a group with assignment timeout (TIC-R15)
  - Given an owned open ticket whose last owner update is older than the group timeout, when auto-unassign runs, then the owner becomes the system user

## escalations (ESC) - Business-time calculation, scheduling, warning and deduplication of ticket escalation events.
- **TicketEscalation**: ticket_id, escalation_at, first_response_escalation_at, update_escalation_at, close_escalation_at, first_response_in_min, first_response_diff_in_min, update_in_min, update_diff_in_min, close_in_min, close_diff_in_min
- **Calendar**: id, name, timezone, business_hours, public_holidays, default, ical_url, updated_at
- **DailyEventLock**: id, lock_type, lock_activator, date, ticket_id, related_object_type, related_object_id, updated_at
- **EscalationEvent**: ticket_id, article_id, type, user_id, created_at
- States TicketEscalation: unscheduled -> scheduled -> warning_due -> escalated | cleared | recalculated
- States DailyEventLock: created -> active_for_day | expired_cleanup
- `ESC-R01` After a ticket transaction commits, escalation information is recalculated on a freshly loaded copy unless import mode is active, the ticket was destroyed or the save is already a calculation callback.
- `ESC-R02` When no SLA or no calendar applies, first-response, update, close and next escalation timestamps are all cleared.
- `ESC-R03` A ticket state flagged ignore_escalation disables forward escalation scheduling for that ticket, while close and contact timestamps may still be recalculated for statistics.
- `ESC-R04` escalation_at is the earliest still-open deadline among first_response_escalation_at, update_escalation_at and close_escalation_at; completed first-response and close deadlines are excluded.
- `ESC-R05` The first-response deadline is ticket creation time plus first_response_time business minutes and becomes empty once first_response_at exists.
- `ESC-R06` With response_time, the update deadline starts at the last customer contact only while the agent has not responded; with update_time it starts at the last agent contact or ticket creation time.
- `ESC-R07` The close deadline is ticket creation time plus solution_time business minutes and becomes empty once close_at exists.
- `ESC-R08` Periods spent in states flagged ignore_escalation are reconstructed from ticket state history and excluded as breaks from business-time elapsed calculations.
- `ESC-R09` Elapsed statistics are stored in minutes and their diff fields are SLA target minutes minus elapsed minutes, so a negative diff means the target was missed.
- `ESC-R10` Update statistics keep the longest measured timespan: a non-forced recalculation does not replace an existing value with a smaller or empty one.
- `ESC-R11` The escalation processor scans tickets with escalation_at up to 15 minutes in the future in batches of 500; past deadlines produce escalation events and future deadlines produce escalation_warning events.
- `ESC-R12` A daily event lock is unique per lock type, activator, ticket, related object and date, so time-based consumers can run only once per day for that combination even across racing transactions.
- `ESC-R13` Changing escalation_at deletes escalation and escalation_warning locks, changing pending_time deletes reminder locks, and locks older than one week are deleted by cleanup.
- `ESC-R14` Changes to an SLA's condition, calendar, first_response_time, update_time or solution_time, destroying an SLA, or changing relevant calendar data enqueue a rebuild of open tickets.
- `ESC-R15` A nil, zero or negative SLA time span produces no deadline for that measurement.

**Stories:**
- `ESC-UC01` [P1] System calculates initial escalation deadlines for a new SLA-backed ticket (ESC-R04, ESC-R05, ESC-R07, ESC-R15)
  - Given a 24/7 calendar SLA with 60 minutes first response and 180 minutes solution time, when a ticket is created, then first-response and close deadlines are set and escalation_at is the first-response deadline
  - Given an SLA without solution_time, when the ticket is calculated, then no close deadline is scheduled
- `ESC-UC02` [P1] System warns before escalation and escalates after the deadline passes (ESC-R11)
  - Given escalation_at is 10 minutes in the future, when the processor runs, then an escalation_warning event is produced
  - Given escalation_at is in the past, when the processor runs, then an escalation event is produced
- `ESC-UC03` [P1] Time-based automation runs at most once per ticket and activator in a day (ESC-R12, ESC-R13)
  - Given a trigger already locked for a ticket and activator today, when the same event is processed again, then the lock prevents a second execution
  - Given escalation_at changed after the lock was created, when the ticket is saved, then escalation locks for that ticket are removed
- `ESC-UC04` [P2] Agent response completes first-response measurement with a positive or negative diff (ESC-R05, ESC-R09)
  - Given a 60-minute first-response target and a response after 30 business minutes, when calculation runs, then first_response_in_min is 30 and the diff is 30
  - Given the response occurs after 90 business minutes, when calculation runs, then the diff is -30
- `ESC-UC05` [P2] Administrator changes an SLA and open tickets are recalculated (ESC-R01, ESC-R14)
  - Given an open ticket matched to an SLA, when the SLA solution_time changes, then a rebuild job recalculates the open ticket with forced calculation
  - Given a closed ticket, when the rebuild job runs, then its escalation_at is not changed
- `ESC-UC06` [P3] Ticket spends time in pending states without consuming business escalation time (ESC-R08)
  - Given a ticket entered an ignore_escalation state for two hours, when elapsed statistics are calculated, then those two hours are treated as a break

## sla (SLA) - Definition, validation, deterministic selection and audit of service-level agreements applied to tickets.
- **SLA**: id, name, condition, calendar_id, first_response_time, response_time, update_time, solution_time, created_at, updated_at
- **SLAAssignment**: ticket_id, sla_id, calendar_id, matched, fallback, assigned_at
- **AuditLog**: id, action_type, auditable_type, auditable_id, auditable_name, user_id, value_from, value_to, preferences, created_at
- States SLA: configured -> active_configuration | destroyed
- States SLAAssignment: unassigned -> conditional_match | fallback_match | unmatched -> recalculated
- `SLA-R01` An SLA name is required and unique case-insensitively.
- `SLA-R02` An SLA condition is validated as a ticket selector before create or update, and an invalid selector raises an invalid-attribute error.
- `SLA-R03` An SLA may define response_time or update_time, but defining both makes the record invalid.
- `SLA-R04` first_response_time, response_time, update_time and solution_time are optional minute spans; empty or non-positive spans produce no deadline.
- `SLA-R05` SLAs are evaluated ordered by name and then creation time; the first SLA with a condition matching the ticket wins.
- `SLA-R06` An SLA with a blank condition matches any ticket but is only used as fallback when no conditional SLA matches that ticket.
- `SLA-R07` When several conditional SLAs match the same ticket, the alphabetically earlier name wins even if it was created later.
- `SLA-R08` Ticket attributes and article attributes can both participate in a flat SLA selector, and every flat selector condition must match for the SLA to apply.
- `SLA-R09` Creating, updating or destroying an SLA writes an audit log entry with before and after snapshots; id, timestamps, audit-user fields and note are excluded from those snapshots.
- `SLA-R10` Only users with the admin.sla permission may use the SLA administration endpoints.

**Stories:**
- `SLA-UC01` [P1] Administrator creates a valid SLA for a customer segment (SLA-R01, SLA-R02, SLA-R03, SLA-R04)
  - Given a unique name, valid ticket selector and response_time without update_time, when the admin saves the SLA, then it is persisted
  - Given both response_time and update_time, when the admin saves the SLA, then validation rejects it
  - Given an invalid selector condition, when the admin saves the SLA, then an invalid-attribute error is raised
- `SLA-UC02` [P1] System selects the correct SLA for a ticket (SLA-R05, SLA-R06, SLA-R07, SLA-R08)
  - Given two matching conditional SLAs named AAA and ZZZ, when selection runs, then AAA is assigned
  - Given no conditional SLA matches and a blank-condition SLA exists, when selection runs, then the blank-condition SLA is assigned
  - Given a condition requiring a ticket priority and an article subject, when only the priority matches, then the SLA is not assigned
- `SLA-UC03` [P2] Administrator audits lifecycle changes of an SLA (SLA-R09)
  - Given an existing SLA, when the admin changes its solution time, then an update audit entry stores the before and after snapshots
  - Given an existing SLA, when the admin destroys it, then a destroy audit entry stores the final snapshot
- `SLA-UC04` [P2] Non-administrative staff is prevented from managing SLAs (SLA-R10)
  - Given an agent without admin.sla, when the agent opens the SLA administration endpoint, then access is denied

## triggers (TRG) - Definition and execution of action-based and time-based ticket automation, including recursion, notification and webhook safeguards.
- **Trigger**: id, name, condition, perform, activator, execution_condition_mode, disable_notification, active, note, created_at, updated_at
- **TriggerExecution**: ticket_id, trigger_id, article_id, activator_type, loop_count, executed, skipped_reason
- **EmailAction**: recipient, subject, body, internal, include_attachments, sign, encryption
- **WebhookAction**: webhook_id, endpoint, payload, delivery_id, response_status, attempts
- **AuditLog**: id, action_type, auditable_type, auditable_id, auditable_name, user_id, value_from, value_to, created_at
- States Trigger: inactive -> active | inactive
- States TriggerExecution: candidate -> matched -> executed | skipped_condition | skipped_duplicate | skipped_loop_limit
- States WebhookAction: enqueued -> delivered | retrying -> discarded
- `TRG-R01` A trigger name is required and unique case-insensitively.
- `TRG-R02` Creating, updating or destroying a trigger writes an audit log entry with before and after snapshots, excluding id, timestamps, audit-user fields and note.
- `TRG-R03` activator must be action or time, and execution_condition_mode must be selective or always.
- `TRG-R04` A trigger condition must be a valid ticket selector; invalid selectors and empty comparison values are rejected before saving.
- `TRG-R05` A note action requires body, subject and internal; an email action requires body, recipient and subject; an SMS action requires body and recipient; a webhook action requires webhook_id.
- `TRG-R06` Tag actions accept add, remove or replace; values are comma-split, stripped, deduplicated and rejected when no nonblank tag remains.
- `TRG-R07` A perform configuration that sets a pending reminder or pending action state must also set ticket.pending_time.
- `TRG-R08` Only active action triggers run for ticket transaction events, and they are evaluated in case-insensitive alphabetical name order.
- `TRG-R09` In selective mode an action trigger requires a relevant ticket or article change to satisfy its condition; in always mode the same condition can match on any ticket update.
- `TRG-R10` A trigger is tracked per ticket in a recursion chain and is skipped if it has already executed for that ticket in that chain.
- `TRG-R11` Recursive trigger processing is disabled by default; when disabled, changes caused by triggers do not execute further triggers.
- `TRG-R12` When recursion is enabled, processing stops after the configured maximum loop depth; the default depth is 10 and the setting offers values from 1 to 20.
- `TRG-R13` Time triggers run only for reminder_reached, escalation and escalation_warning events and are deduplicated once per trigger, ticket, activator and day in the instance default timezone.
- `TRG-R14` An email action creates a System email article after ticket save; recipients are deduplicated and system, invalid, auto-response or delivery-blocked addresses are skipped, with default loop protection of 10 per ticket and 30 total per recipient in 10 minutes.
- `TRG-R15` A webhook action enqueues one after-commit job per unique webhook id; failed requests are executed up to 5 times total with waits of 10, 20, 30 and 40 seconds, final failure is logged, signed requests include SHA1 and SHA256 HMAC headers plus a unique X-Zammad-Delivery id, and jobs whose trigger, ticket or article vanished are discarded without a request.

**Stories:**
- `TRG-UC01` [P1] Administrator creates an action trigger that updates matching new tickets (TRG-R01, TRG-R03, TRG-R04, TRG-R05, TRG-R08)
  - Given an active action trigger whose condition matches ticket creation, when a matching ticket is created, then its configured ticket attribute action is executed
  - Given a second trigger with the same name using different casing, when the admin saves it, then validation rejects the duplicate
- `TRG-UC02` [P1] System prevents trigger recursion from looping forever (TRG-R10, TRG-R11, TRG-R12)
  - Given recursive processing disabled, when a trigger update would match another trigger, then the second trigger is not executed
  - Given recursive processing enabled and maximum depth 2, when triggers keep changing matching attributes, then processing stops at that depth
  - Given a trigger already ran in the current chain, when it matches again, then it is skipped as a duplicate
- `TRG-UC03` [P1] System executes a time trigger once when a reminder or escalation event is reached (TRG-R13)
  - Given a time trigger and a due pending reminder, when reminder_reached is processed, then the trigger executes and writes its time-trigger history
  - Given the same trigger, ticket, activator and day, when the event is processed again, then the daily lock skips the second execution
- `TRG-UC04` [P2] Customer receives a safeguarded trigger email (TRG-R14)
  - Given a valid customer recipient, when the email action runs, then a System email article is created for the ticket
  - Given ten trigger emails were already sent to the recipient for the ticket in ten minutes, when another action runs, then the recipient is skipped
- `TRG-UC05` [P2] External system receives a signed webhook with retry behavior (TRG-R15)
  - Given two configured webhook ids with duplicates in mixed string and integer form, when the action runs, then one job per distinct webhook is enqueued
  - Given the endpoint fails, when the job retries, then later attempts wait increasingly by ten-second multiples until five total executions
- `TRG-UC06` [P3] Administrator configures a trigger to pend a ticket until a specific time (TRG-R07)
  - Given an action that selects a pending state without pending_time, when the admin saves the trigger, then validation requires the pending time
  - Given the same action with pending_time, when the admin saves the trigger, then validation accepts it

## macros (MAC) - Reusable ticket action bundles, their visibility and group restrictions, and single-ticket or bulk application semantics.
- **Macro**: id, name, perform, active, ux_flow_next_up, note, group_ids, created_at, updated_at
- **MacroApplication**: macro_id, ticket_id, user_id, input, executed, failed_reason
- **BulkUpdate**: user_id, ticket_ids, total, processed_count, failed_ticket_ids, status
- **AuditLog**: id, action_type, auditable_type, auditable_id, auditable_name, user_id, value_from, value_to, created_at
- States Macro: inactive -> active | inactive
- States MacroApplication: requested -> validated -> applied | skipped_inapplicable | failed
- States BulkUpdate: pending -> running -> succeeded | failed
- `MAC-R01` A macro name is required and unique case-insensitively.
- `MAC-R02` Creating, updating or destroying a macro writes an audit log entry with before and after snapshots, excluding id, timestamps, audit-user fields and note.
- `MAC-R03` Macro perform entries use the same required-value validation as ticket automation: note, email, SMS and webhook actions must include their required payload fields.
- `MAC-R04` A macro that sets a pending reminder or pending action state must also set ticket.pending_time.
- `MAC-R05` ux_flow_next_up must be one of none, next_task, next_task_on_close or next_from_overview.
- `MAC-R06` An inactive macro is never performable on a ticket.
- `MAC-R07` A macro without assigned groups applies to every ticket; a grouped macro applies only to tickets in its groups, and the mass endpoint rejects the request with the blocking ticket ids when any selected ticket is outside them.
- `MAC-R08` Only users with admin.macro may create, update or destroy macros; agents may list and apply only active macros available to their groups.
- `MAC-R09` An unrestricted active macro is visible to every ticket agent; a restricted active macro appears in the agent list only when its groups intersect the agent's change or create group access.
- `MAC-R10` Macro actions execute by phase: attribute updates before save, notes and emails after save, webhooks after commit; an attribute update for a nonexistent ticket column raises and stops the run.
- `MAC-R11` In user-selecting macro actions, pre_condition current_user.id resolves to the executing user and a not_set pre-condition writes system user id 1.
- `MAC-R12` Applying a macro to one ticket locks that ticket and runs inside the ticket update transaction using the normal update validators.
- `MAC-R13` Bulk macro execution skips the ticket update validators, isolates each ticket in its own transaction, and classifies failures as inaccessible when authorization failed or invalid otherwise.
- `MAC-R14` Bulk selectors return at most 2,000 ticket ids; 20 or more selected tickets use a background job by default, which processes chunks of 100 tickets and emits progress every 10 processed tickets.
- `MAC-R15` When a background bulk update finishes, the initiating user receives an online notification containing total and failed_count, and the bulk status becomes succeeded only when no tickets failed.

**Stories:**
- `MAC-UC01` [P1] Administrator creates an active macro with valid ticket actions (MAC-R01, MAC-R03, MAC-R04, MAC-R05)
  - Given a unique name, valid perform payload and allowed next-up flow, when the admin saves the macro, then it is persisted
  - Given a close action and an invalid next-up flow, when the admin saves the macro, then validation rejects it
  - Given a pending-state action without pending_time, when the admin saves the macro, then validation requires the pending time
- `MAC-UC02` [P1] Agent applies an available macro to one ticket (MAC-R06, MAC-R07, MAC-R08, MAC-R12)
  - Given an active unrestricted macro and update access to the ticket, when the agent applies it, then its attribute actions are saved transactionally
  - Given an inactive macro, when the agent applies it, then no ticket change is performed
  - Given a grouped macro for another group, when the agent applies it to the ticket, then it is not performable
- `MAC-UC03` [P1] Agent bulk-applies a macro to a small selection of tickets (MAC-R13, MAC-R14)
  - Given fewer than 20 selected tickets, when the agent starts the bulk update, then it runs inline and returns counts of inaccessible and invalid tickets
  - Given one ticket fails authorization and another succeeds, when the bulk update runs, then only the failed ticket is rolled back and classified as inaccessible
- `MAC-UC04` [P2] Agent bulk-applies a macro to a large selection in the background (MAC-R14, MAC-R15)
  - Given 100 or more selected tickets, when the agent starts the bulk update, then a pending status is emitted and the work is queued in chunks of at most 100 tickets
  - Given all tickets succeed, when the final chunk finishes, then the user receives a completion notification and status succeeded
  - Given two tickets fail, when the final chunk finishes, then failed_count is 2 and status is failed
- `MAC-UC05` [P2] Agent sees only macros valid for their group access (MAC-R08, MAC-R09)
  - Given a macro restricted to group A and an agent with change access to group A, when the agent lists macros, then the macro is included
  - Given the same macro and an agent without access to group A, when the agent lists macros, then the macro is excluded
- `MAC-UC06` [P3] Macro assigns ownership to the executing agent (MAC-R10, MAC-R11)
  - Given a macro owner action with current_user.id, when the agent applies it, then the ticket owner becomes that executing agent

## Non-functional
- `NF01` Escalation deadlines and elapsed-time statistics are calculated in business minutes using the SLA calendar timezone, business hours, holidays and ticket state breaks.
- `NF02` Ticket creation, ticket update, merge and single macro application are transactional, so a failure prevents partial persistence of that unit of work.
- `NF03` Ticket numbers are unique, automation names are unique case-insensitively, and daily automation locks are backed by a uniqueness constraint.
- `NF04` Webhook requests use 30-second read and total timeouts by default; both values are configurable through environment variables.
- `NF05` User-controlled HTML in ticket notes, article bodies and automation notes is sanitized before persistence or rendering.
- `NF06` Automation templates do not interpolate hidden configuration values such as the application secret into generated note content.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 027ed41 on the default branch; coverage is partial and focused on tickets, escalations, triggers, macros and SLAs.
- `A02` Role-to-permission assignment is treated as configuration; the spec uses the permission names checked by the code rather than modeling role administration.
- `A03` Seed states, priorities, loop limits and automation defaults can be changed by administrators unless a rule explicitly says the behavior is fixed.

## Constraints
- **team**: Single extractor writing a read-only spec; no upstream code changes
- **deadline**: na: catalog extraction, no deadline
- **budget_monthly**: na: no budget
- **infra_allowed**: ['read-only clone of the upstream repository', 'local dev stack via bin/dev (Rails, PostgreSQL, Redis)']
- **infra_forbidden**: ['writing inside the upstream repository', 'committing vendored source', 'running the full integration suite without Docker']

## Technical plan
- **backend**: Ruby on Rails 8 monolith (app/) with service objects in app/services/service and Pundit policies
- **api**: GraphQL schema in app/graphql/gql for the Vue apps; legacy REST controllers for the CoffeeScript frontend
- **frontend**: Vue 3 + TypeScript apps (desktop/mobile) built with Vite and pnpm; legacy CoffeeScript/Spine frontend on the Rails asset pipeline
- **database**: PostgreSQL via the pg gem; schema managed by Rails migrations
- **realtime**: Redis-backed ActionCable/GraphQL subscriptions for live updates
- **jobs**: Background processors for escalation, pending tickets, bulk updates and auto-unassign
- `D01` Single Rails monolith serving REST and GraphQL APIs to two frontends
  - because: Ticket writes must be transactional across articles, states and automation (TIC-R09, MAC-R12); one process keeps ticket-update transactions atomic
  - rejected: Separate API and worker services; would split the ticket transaction boundary the rules depend on
  - accepted_loss: Web and background load share one deployable; scaling is vertical or via process count
  - revisit_when: Ticket update throughput outgrows a single Puma/worker pool
- `D02` GraphQL with subscriptions over Redis for new features, REST kept for the legacy CoffeeScript frontend
  - because: New stack needs typed real-time updates for ticket lists; legacy clients cannot be rewritten at once
  - rejected: Forcing all clients onto GraphQL immediately; would break the maintained CoffeeScript UI
  - accepted_loss: Two API surfaces to keep consistent; schema changes must be reflected in both
  - revisit_when: The CoffeeScript frontend is fully retired
- `D03` Automation (triggers, macros) executes inside the ticket transaction with recursion limits and daily locks
  - because: TRG-R10..R13 and MAC-R12 require per-ticket loop tracking and atomic apply; ESC-R12 uses daily event locks for time-based dedup
  - rejected: Fully asynchronous trigger evaluation; ordering and recursion semantics would be lost
  - accepted_loss: Long automation chains lengthen the ticket transaction; bulk paths isolate per ticket instead (MAC-R13)
  - revisit_when: Automation depth or volume makes ticket transactions exceed acceptable latency

## Data model
- **Ticket**: id, number, title, group_id, state_id, priority_id, owner_id, customer_id, organization_id, note, first_response_at, close_at, last_close_at, last_contact_at, last_contact_agent_at, last_contact_customer_at, last_owner_update_at, article_count, escalation_at, pending_time, preferences, created_at, updated_at
  - group_id -> Group (many-to-one)
  - state_id -> State (many-to-one)
  - priority_id -> Priority (many-to-one)
  - ticket_id -> Article (one-to-many)
  - ticket_id -> TicketEscalation (one-to-one)
  - ticket_id -> SLAAssignment (one-to-one)
  - ticket_id -> TriggerExecution (one-to-many)
  - ticket_id -> EscalationEvent (one-to-many)
  - ticket_id -> DailyEventLock (one-to-many)
  - ticket_id -> MacroApplication (one-to-many)
  - ticket_ids -> BulkUpdate (many-to-many)
- **Article**: id, ticket_id, type_id, sender_id, from, to, subject, body, internal, message_id, origin_by_id, preferences, created_at, updated_at
  - ticket_id -> Ticket (many-to-one)
  - article_id -> TriggerExecution (one-to-many)
- **State**: id, name, state_type_id, next_state_id, ignore_escalation, default_create, default_follow_up, default_close, active
  - state_id -> Ticket (one-to-many)
  - next_state_id -> State (many-to-one)
- **Priority**: id, name, default_create, ui_icon, ui_color, active
  - priority_id -> Ticket (one-to-many)
- **Group**: id, name, active, assignment_timeout, follow_up_possible, reopen_time_in_days
  - group_id -> Ticket (one-to-many)
  - group_ids -> Macro (many-to-many)
- **TicketEscalation**: ticket_id, escalation_at, first_response_escalation_at, update_escalation_at, close_escalation_at, first_response_in_min, first_response_diff_in_min, update_in_min, update_diff_in_min, close_in_min, close_diff_in_min
  - ticket_id -> Ticket (one-to-one)
- **Calendar**: id, name, timezone, business_hours, public_holidays, default, ical_url, updated_at
  - calendar_id -> SLA (one-to-many)
- **DailyEventLock**: id, lock_type, lock_activator, date, ticket_id, related_object_type, related_object_id, updated_at
  - ticket_id -> Ticket (many-to-one)
- **EscalationEvent**: ticket_id, article_id, type, user_id, created_at
  - ticket_id -> Ticket (many-to-one)
- **Macro**: id, name, perform, active, ux_flow_next_up, note, group_ids, created_at, updated_at
  - group_ids -> Group (many-to-many)
  - id -> MacroApplication (one-to-many)
- **MacroApplication**: macro_id, ticket_id, user_id, input, executed, failed_reason
  - macro_id -> Macro (many-to-one)
  - ticket_id -> Ticket (many-to-one)
- **BulkUpdate**: user_id, ticket_ids, total, processed_count, failed_ticket_ids, status
  - ticket_ids -> Ticket (many-to-many)
- **AuditLog**: id, action_type, auditable_type, auditable_id, auditable_name, user_id, value_from, value_to, created_at
  - auditable_id -> Ticket (many-to-one)
- **SLA**: id, name, condition, calendar_id, first_response_time, response_time, update_time, solution_time, created_at, updated_at
  - calendar_id -> Calendar (many-to-one)
  - id -> SLAAssignment (one-to-many)
- **SLAAssignment**: ticket_id, sla_id, calendar_id, matched, fallback, assigned_at
  - ticket_id -> Ticket (many-to-one)
  - sla_id -> SLA (many-to-one)
  - calendar_id -> Calendar (many-to-one)
- **Trigger**: id, name, condition, perform, activator, execution_condition_mode, disable_notification, active, note, created_at, updated_at
  - trigger_id -> TriggerExecution (one-to-many)
- **TriggerExecution**: ticket_id, trigger_id, article_id, activator_type, loop_count, executed, skipped_reason
  - ticket_id -> Ticket (many-to-one)
  - trigger_id -> Trigger (many-to-one)
  - article_id -> Article (many-to-one)
- **EmailAction**: recipient, subject, body, internal, include_attachments, sign, encryption
  - trigger_id -> Trigger (many-to-one)
- **WebhookAction**: webhook_id, endpoint, payload, delivery_id, response_status, attempts
  - trigger_id -> Trigger (many-to-one)

## Contracts
- Contract `graphql_api` [http] API client -> tickets -> escalations -> macros -> sla -> triggers (TIC-R14, MAC-R08, SLA-R10)
  - idempotency: Mutations that change a ticket run inside the ticket update transaction; retries are safe because state transitions are validated (TIC-R09, MAC-R12)
  - on_failure: na: synchronous request/response; errors surface as GraphQL errors to the client
- Contract `rest_api` [http] API client -> tickets -> escalations -> macros -> sla -> triggers (TIC-R01, TIC-R14, MAC-R08)
  - idempotency: Legacy REST endpoints follow the same service layer and validations as GraphQL mutations
  - on_failure: na: synchronous request/response; errors return HTTP status codes to the client
- Contract `ticket_transaction_automation` [event] tickets -> triggers -> macros -> escalations (TRG-R08, TRG-R09, TRG-R10, TRG-R11, TRG-R12, MAC-R12)
  - idempotency: Triggers are tracked per ticket in a recursion chain and daily locks deduplicate time-based events (TRG-R10, ESC-R12)
  - on_failure: Trigger failures are recorded in TriggerExecution.skipped_reason/failed_reason and do not roll back the committed ticket update (TRG-R15 analog, MAC-R13)
- Contract `escalation_processor` [job] escalations -> tickets -> escalations (ESC-R11, ESC-R12, ESC-R13)
  - idempotency: Daily event locks are unique per lock type, activator, ticket and date so a deadline fires once per day (ESC-R12)
  - on_failure: A failed batch leaves escalation_at unchanged; the next scan retries tickets still within the 15-minute lookahead window (ESC-R11)
- Contract `pending_processor` [job] tickets -> tickets -> escalations (TIC-R08, MAC-R04, TRG-R07)
  - idempotency: Batches of 500 due tickets; state transitions are validated so reprocessing is safe (TIC-R08)
  - on_failure: Pending tickets remain pending with pending_time intact and are retried on the next run
- Contract `webhook_delivery` [job] triggers -> webhook endpoint (TRG-R15, MAC-R10)
  - idempotency: One after-commit job per unique webhook id; delivery_id tracks attempts (TRG-R15)
  - on_failure: Failed requests are retried with backoff up to the configured attempt limit; response_status is persisted on the action (TRG-R15, NF04)
- Contract `bulk_macro_update` [job] macros -> tickets (MAC-R13, MAC-R14, MAC-R15)
  - idempotency: Each ticket runs in its own transaction; processed_count and failed_ticket_ids track partial results (MAC-R13)
  - on_failure: Per-ticket failures are isolated and reported in failed_ticket_ids; the bulk update completes with partial success (MAC-R13, MAC-R14)

---
Gate status: OK
