# Spec (generated; do not edit)

**Self-hosted automation platform where users connect typed agents into event-propagation graphs, schedule them, control them and group them into scenarios.**  (size M)

**Users:** owner: Registered user who creates agents, links, scenarios, credentials and services; admin: User flagged admin who can access the admin area and manage other users; api_client: External caller that invokes agent web-request endpoints or the Rails API

**Scope:** agent types, options validation, schedules and enabled/disabled/deactivated lifecycle; event creation, payload, expiration and watermark-based propagation to receivers; links between agents and control links with run/enable/disable/configure actions; scenarios grouping agents with ownership and deletion modes; per-user named credentials consumed by agents via Liquid interpolation; user accounts, invitation codes, deactivation and admin flag

**Out of scope:** individual agent type implementations (WebsiteAgent, EmailAgent and ~80 others) beyond the shared Agent contract; user authentication internals (Devise modules, OmniAuth providers, sessions); web request endpoint parameter handling per agent type; delayed job worker infrastructure, watchdog and queue tuning; Liquid template syntax and formatting details; scenario import/export file formats and diagrams rendering

## agents (AGT) - Agent model contract, type registry, options validation, scheduling, lifecycle flags, execution locks, dry-run and agent logs.
- **Agent**: id, type, name, options, memory, schedule, disabled, deactivated, keep_events_for, propagate_immediately, last_checked_event_id, events_count, last_check_at, last_receive_at, last_event_at, last_error_log_at
- **AgentLog**: id, agent_id, message, level, inbound_event_id, outbound_event_id
- States Agent: created -> enabled -> disabled -> enabled | deactivated
- `AGT-R01` An agent requires a name and an owner; its type must be one of the registered agent classes and cannot change after creation.
- `AGT-R02` Each agent type declares capabilities via class flags: cannot_be_scheduled, cannot_receive_events, cannot_create_events, can_control_other_agents, can_dry_run and no_bulk_receive.
- `AGT-R03` A schedulable agent's schedule must be one of the fixed SCHEDULES values (every_Nm/h/d, named hours, noon, midnight, 1am-11pm or never); unschedulable agents always have schedule nil.
- `AGT-R04` keep_events_for must be one of the retention schedule values in seconds, where 0 means events never expire.
- `AGT-R05` Agent sources, receivers, controllers, control_targets and scenarios must all be owned by the same user as the agent.
- `AGT-R06` A non-global service assigned to an agent must be owned by the agent's user.
- `AGT-R07` Disabled or deactivated agents are skipped by both scheduled checks and event propagation.
- `AGT-R08` disable! saves without validations so an agent with now-invalid options can still be turned off.
- `AGT-R09` Every check and receive job runs under a per-agent advisory execution lock with timeout AGENT_EXECUTION_LOCK_TIMEOUT (default 30s).
- `AGT-R10` An exception inside check or receive is logged to the agent's logs at error level and re-raised so the job fails.
- `AGT-R11` On create, last_checked_event_id is set to the current maximum event id so existing history is not replayed.
- `AGT-R12` Changing keep_events_for rewrites expires_at for all of the agent's events in bulk.
- `AGT-R13` Agents with missing gem dependencies are unavailable and skipped by jobs until dependencies are met.
- `AGT-R14` Dry-run requires can_dry_run; it runs check or receive in readonly mode collecting would-be events, memory and logs without persisting anything.
- `AGT-R15` Agent logs keep at most the configured length (default 200) newest entries, messages are scrubbed of invalid bytes and truncated to 10,000 characters; level >= 4 updates last_error_log_at.

**Stories:**
- `AGT-UC01` [P1] Owner creates and schedules an agent (AGT-R01, AGT-R02, AGT-R03)
  - Given a valid type and schedule, when the owner saves the agent, then it is created enabled
  - Given a type that cannot be scheduled, when saved, then schedule is forced to nil
  - Given an invalid schedule string, when saved, then validation rejects it
- `AGT-UC02` [P1] Scheduler triggers agent checks (AGT-R07, AGT-R09, AGT-R10)
  - Given an enabled agent on a schedule, when the scheduler runs, then an AgentCheckJob is enqueued
  - Given a disabled agent, when the scheduler runs, then no job is enqueued for it
  - Given the agent is already executing, when a second job arrives, then it waits on the execution lock or fails on timeout
- `AGT-UC03` [P1] Owner dry-runs an agent before enabling it (AGT-R14)
  - Given a dry-runnable agent, when the owner runs dry-run with an event, then receive executes without saving and returns collected events and log
  - Given a non-dry-runnable agent, when dry-run is attempted, then it raises that dry-run is unsupported
- `AGT-UC04` [P2] Owner disables a broken agent (AGT-R08)
  - Given an agent whose options no longer validate, when the owner disables it, then the save succeeds without validations
- `AGT-UC05` [P2] Events expire per agent retention (AGT-R04, AGT-R12)
  - Given keep_events_for of 1 day, when an event is created, then expires_at is set 1 day out
  - Given keep_events_for changed from forever to 7 days, when saved, then all existing events get expires_at recomputed

## events (EVT) - Event payloads, expiration, watermark-based propagation to receivers and re-emission.
- **Event**: id, agent_id, user_id, payload, lat, lng, expires_at, created_at
- **LinkWatermark**: link_id, event_id_at_creation
- States Event: created -> propagated -> expired -> deleted | reemitted
- `EVT-R01` An event belongs to an agent and copies that agent's user; its payload is a serialized JSON object.
- `EVT-R02` Creating an event sets expires_at from the agent's keep_events_for; 0 means expires_at stays nil (forever).
- `EVT-R03` Each link stores event_id_at_creation equal to the source's newest event id (or 0) at link creation time.
- `EVT-R04` Propagation delivers only events with id greater than both the link watermark and the receiver's last_checked_event_id.
- `EVT-R05` Propagation skips disabled and deactivated receivers and receivers whose agent type no longer exists.
- `EVT-R06` After propagation, each receiver's last_checked_event_id is set to the maximum delivered event id in the same transaction.
- `EVT-R07` Agents flagged no_bulk_receive get one job per event id; all others get a single job with the full id list.
- `EVT-R08` Receivers with propagate_immediately=true are enqueued for receive! immediately when the event is created.
- `EVT-R09` The periodic receive! scan runs under a global advisory lock and updates watermarks inside one transaction.
- `EVT-R10` An expired event (expires_at in the past) is deleted by cleanup; affected agents' events_count caches are recomputed.
- `EVT-R11` On MySQL the newest event id is always excluded from expiration deletion to protect the AUTO_INCREMENT counter.
- `EVT-R12` reemit! creates a brand-new event on the same agent with the same payload and location.
- `EVT-R13` Events may carry optional lat/lng location; a radius is derived from horizontal/vertical accuracy or accuracy payload fields.

**Stories:**
- `EVT-UC01` [P1] Source agent emits an event that reaches receivers (EVT-R01, EVT-R04, EVT-R06, EVT-R09)
  - Given a link from source to receiver, when the source creates an event, then the periodic scan queues the receiver with that event id
  - Given events older than the link watermark, when propagation runs, then they are never delivered
  - Given delivery completes, when the transaction commits, then the receiver's last_checked_event_id equals the max event id
- `EVT-UC02` [P1] Owner links agents expecting no history replay (EVT-R03, EVT-R04)
  - Given a source with 50 existing events, when a new link is created, then only events after the watermark propagate
  - Given an agent created fresh, when it is linked, then last_checked_event_id starts at the global max event id
- `EVT-UC03` [P2] Receiver needs events immediately (EVT-R08, EVT-R07)
  - Given a receiver with propagate_immediately, when a source creates an event, then receive! is enqueued right away
  - Given a receiver flagged no_bulk_receive, when three events arrive, then three separate receive jobs run
- `EVT-UC04` [P2] Old events are cleaned up (EVT-R02, EVT-R10, EVT-R11)
  - Given events past expires_at, when cleanup runs, then they are deleted and events_count is recomputed
  - Given keep_events_for is 0, when events are created, then expires_at is nil and they never expire
- `EVT-UC05` [P3] Owner re-emits an event (EVT-R12)
  - Given an existing event, when reemit! is called, then a new event with the same payload and location is created

## links (LNK) - Event links between agents and control links that let controller agents run, enable, disable or configure targets.
- **Link**: id, source_id, receiver_id, event_id_at_creation
- **ControlLink**: id, controller_id, control_target_id
- States Link: created -> propagating -> removed
- States ControlLink: created -> active -> removed
- `LNK-R01` A link connects a source agent to a receiver agent; both endpoints and any control link endpoints must be owned by the same user.
- `LNK-R02` Creating a link snapshots the source's newest event id as event_id_at_creation (0 when none exist).
- `LNK-R03` Deleting a link stops future propagation; already delivered events and watermarks are unaffected.
- `LNK-R04` A control link connects a controller agent to a control target; both must be owned by the same user.
- `LNK-R05` Only agent types flagged can_control_other_agents may act as controllers.
- `LNK-R06` The run action queues an AgentCheckJob for each enabled, schedulable target; disabled targets are logged and skipped, unschedulable targets log an error.
- `LNK-R07` The enable action sets disabled=false on targets and optionally clears pending events first when drop_pending_events is truthy.
- `LNK-R08` The disable action calls disable! on targets, skipping validations.
- `LNK-R09` The configure action deep-merges configure_options into each target's options; it requires a non-empty hash.
- `LNK-R10` The action value may be a Liquid template evaluated per target with a 'target' variable exposing agent attributes.
- `LNK-R11` A run action on an unschedulable target is rejected at validation time with "cannot be scheduled".
- `LNK-R12` Per-target control failures are logged as errors on the controller without aborting the remaining targets.

**Stories:**
- `LNK-UC01` [P1] Owner wires source to receiver (LNK-R01, LNK-R02)
  - Given two owned agents, when the owner creates a link, then event_id_at_creation equals the source's newest event id
  - Given agents owned by different users, when linking is attempted, then validation rejects it
- `LNK-UC02` [P1] Commander agent controls targets on schedule (LNK-R05, LNK-R06, LNK-R08)
  - Given a commander with a run action and an enabled schedulable target, when triggered, then an AgentCheckJob is queued
  - Given a disabled target, when run executes, then it logs that the run was ignored
  - Given a disable action, when triggered, then each target is disabled without validation
- `LNK-UC03` [P2] Commander reconfigures targets dynamically (LNK-R09, LNK-R10, LNK-R12)
  - Given configure_options with Liquid, when triggered per target, then options deep-merge with interpolated values
  - Given configure without a non-empty hash, when saved, then validation rejects the agent
  - Given one target update raises, when control! runs, then the error is logged and other targets still process
- `LNK-UC04` [P2] Owner removes a link (LNK-R03)
  - Given an existing link, when deleted, then subsequent events from the source no longer reach the receiver

## scenarios (SCN) - Scenario grouping of agents with ownership rules and bulk deletion modes.
- **Scenario**: id, name, user_id, tag_fg_color, tag_bg_color, icon, scenario_count
- **ScenarioMembership**: scenario_id, agent_id
- States Scenario: created -> active -> destroyed
- `SCN-R01` A scenario requires a name and an owner; its agents must all belong to the same user.
- `SCN-R02` tag_fg_color and tag_bg_color must be nil or valid hex colors (#rgb or
- `SCN-R03` icon must be nil or match word characters and dashes only.
- `SCN-R04` Agents join a scenario through memberships; an agent can belong to multiple scenarios.
- `SCN-R05` Destroying a scenario with mode all_agents deletes every member agent; mode unique_agents deletes only agents that belong to no other scenario.
- `SCN-R06` Deleting a user deletes their scenarios, agents and events via dependent destruction.
- `SCN-R07` Cloning or importing agents preserves scenario_ids so membership is restored.

**Stories:**
- `SCN-UC01` [P1] Owner groups related agents into a scenario (SCN-R01, SCN-R04)
  - Given owned agents, when the owner adds them to a scenario, then memberships are created
  - Given an agent owned by another user, when added, then validation rejects the scenario
- `SCN-UC02` [P2] Owner deletes a scenario and its agents (SCN-R05)
  - Given a scenario whose agents belong only to it, when destroyed with unique_agents, then those agents are deleted
  - Given an agent shared with another scenario, when destroyed with unique_agents, then that agent survives
  - Given mode all_agents, when destroyed, then every member agent is deleted regardless of other memberships

## credentials (CRD) - Per-user named credentials that agents resolve by name during Liquid interpolation.
- **UserCredential**: id, user_id, credential_name, credential_value, mode
- States UserCredential: created -> updated -> destroyed
- `CRD-R01` A credential requires a name and a value and belongs to exactly one user.
- `CRD-R02` credential_name is unique per user, case-sensitive.
- `CRD-R03` mode must be one of text or java_script and defaults to text when blank.
- `CRD-R04` Name and value are stripped of surrounding whitespace before save.
- `CRD-R05` credential_value is stored in plaintext in the database; no encryption at rest is applied.
- `CRD-R06` An agent resolves a credential by calling credential(name), which looks up the owner's user_credentials by name and caches the result per agent instance.
- `CRD-R07` The credential cache is cleared whenever the agent record is reloaded.
- `CRD-R08` Credentials are destroyed together with their user.

**Stories:**
- `CRD-UC01` [P1] Owner stores a secret for agents to use (CRD-R01, CRD-R02, CRD-R05)
  - Given an owner, when they save a credential with a unique name, then it is stored and usable by their agents
  - Given an existing credential name differing only by case, when a duplicate is saved, then uniqueness rejects it
- `CRD-UC02` [P1] Agent interpolates a credential into options (CRD-R06, CRD-R07)
  - Given a credential named api_key, when an agent calls credential('api_key'), then the stored value is returned
  - Given the agent was reloaded, when credential is called again, then a fresh lookup happens
- `CRD-UC03` [P2] Owner manages credential lifecycle (CRD-R03, CRD-R04, CRD-R08)
  - Given a credential saved without mode, when validated, then mode defaults to text
  - Given a name with surrounding spaces, when saved, then the stored name is trimmed
  - Given a user is destroyed, when dependent cleanup runs, then their credentials are deleted

## users (USR) - User accounts, username rules, invitation codes, deactivation and the admin flag.
- **User**: id, username, email, admin, deactivated_at, invitation_code, scenario_count, agent_count
- States User: registered -> active -> deactivated -> activated | destroyed
- `USR-R01` A user requires a username of 3-190 characters containing only letters, numbers, underscores and dashes, unique case-insensitively.
- `USR-R02` Sign-up requires a valid invitation code when invitation codes are in use and the instance does not require confirmed email flow exemptions.
- `USR-R03` A user is active when deactivated_at is nil; authentication is refused for deactivated users.
- `USR-R04` deactivate! sets deactivated_at and marks every agent of the user deactivated inside one transaction.
- `USR-R05` activate! clears deactivated_at and re-enables every agent of the user inside one transaction.
- `USR-R06` Destroying a user deletes their agents, scenarios, events and user credentials via dependent destruction.
- `USR-R07` Only users with admin=true may access the admin area.
- `USR-R08` Login lookup matches either username or email case-insensitively.

**Stories:**
- `USR-UC01` [P1] New user registers (USR-R01, USR-R02)
  - Given a valid username and invitation code, when the user registers, then the account is created
  - Given a username with invalid characters or under 3 chars, when registering, then validation rejects it
  - Given an invalid invitation code, when registering, then validation rejects it
- `USR-UC02` [P1] Owner deactivates their account (USR-R03, USR-R04)
  - Given an active user, when deactivate! runs, then deactivated_at is set and all their agents become deactivated
  - Given a deactivated user, when they try to authenticate, then active_for_authentication? returns false
- `USR-UC03` [P2] Owner reactivates account (USR-R05)
  - Given a deactivated user, when activate! runs, then deactivated_at clears and all their agents become enabled
- `USR-UC04` [P3] Admin accesses admin area (USR-R07)
  - Given a non-admin user, when accessing admin pages, then they are redirected with an admin-required alert

## Non-functional
- `NF01` Each agent check/receive job runs under a per-agent advisory execution lock with a timeout that defaults to 30 seconds and is configurable via AGENT_EXECUTION_LOCK_TIMEOUT.
- `NF02` Event propagation runs under a single global advisory lock inside one transaction, serializing the watermark scan across all agents.
- `NF03` Agent logs are capped at a configurable length (default 200 entries) per agent and each message is truncated to 10,000 characters.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream huginn/huginn at commit c769b539642887c6d7b4ac13e474a402d0a925f5 on branch master.
- `A02` Coverage targets the shared Agent/Event/Link/Scenario/User models and job layer; the ~80 concrete agent subclasses are treated as plugin types.
- `A03` Rails/ActiveJob/DelayedJob mechanics are recorded as scheduling behavior, not framework detail.

## Constraints
- **team**: huginn/huginn open-source community maintainers
- **deadline**: na: community-driven project, no fixed deadline
- **budget_monthly**: na: MIT-licensed self-hosted software
- **infra_allowed**: ['Ruby on Rails monolith', 'MySQL or PostgreSQL', 'DelayedJob database-backed workers', 'Docker single-process and multi-process images', 'nginx front proxy']

## Technical plan
- **backend**: Ruby on Rails monolith (app/models, app/jobs) with ~80 typed agent subclasses
- **database**: MySQL (default mysql2 adapter) or PostgreSQL via DATABASE_ADAPTER
- **jobs**: DelayedJob database-backed queue; scheduler enqueues AgentCheckJob/AgentReceiveJob
- **frontend**: Rails server-rendered UI (ERB + JS modules) for agents, scenarios and credentials
- **deployment**: Docker single-process and multi-process images behind nginx; Heroku-ish deployment/ dir
- `D01` Propagate events with per-link watermarks (event_id_at_creation, last_checked_event_id) inside one global-lock transaction.
  - because: Watermarks guarantee receivers never see history predating the link and propagation stays consistent under concurrency (EVT-R03..R06, NF02).
  - rejected: Broadcast-to-all or per-receiver polling without persisted watermarks.
  - accepted_loss: A single global lock serializes propagation; very large graphs propagate in one pass.
  - revisit_when: Propagation latency on huge graphs demands partitioned locks.
- `D02` Run every agent check/receive under a per-agent advisory execution lock with a configurable timeout.
  - because: The same agent must never run concurrently with itself; failures must surface as job errors (AGT-R09, AGT-R10, NF01).
  - rejected: Database row locks or optimistic scheduling without mutual exclusion.
  - accepted_loss: A stuck agent blocks its own queue slot until the lock times out.
  - revisit_when: Per-agent throughput requirements exceed single-flight execution.
- `D03` Store user credential values in plaintext in the database.
  - because: Upstream stores credential_value unencrypted so agents can interpolate it into any request (CRD-R05).
  - rejected: Envelope encryption at rest.
  - accepted_loss: DB dumps expose credential secrets; operators must protect backups.
  - revisit_when: A deployment requires encryption at rest for compliance.
- `D04` Model control actions (run/enable/disable/configure) as first-class ControlLink records evaluated per target.
  - because: Controllers need auditable, per-target fan-out with Liquid-templated options (LNK-R04..R12).
  - rejected: Free-form agent-to-agent calls without persisted links.
  - accepted_loss: Control links add graph complexity users must understand.
  - revisit_when: Users need conditional or scheduled control flows.

## Data model
- **Agent**: id: bigint, type: string, name: string, options: json, memory: json, schedule: string, disabled: bool, deactivated: bool, keep_events_for: int, propagate_immediately: bool, last_checked_event_id: bigint, events_count: int, last_check_at: datetime, last_receive_at: datetime, last_event_at: datetime, last_error_log_at: datetime
  - agent_id -> AgentLog (one-to-many)
  - agent_id -> Event (one-to-many)
  - source_id -> Link (one-to-many)
  - receiver_id -> Link (one-to-many)
  - controller_id -> ControlLink (one-to-many)
  - control_target_id -> ControlLink (one-to-many)
  - agent_id -> ScenarioMembership (one-to-many)
- **AgentLog**: id: bigint, agent_id: ref Agent, message: text, level: int, inbound_event_id: ref Event, outbound_event_id: ref Event
  - agent_id -> Agent (many-to-one)
  - inbound_event_id -> Event (many-to-one)
  - outbound_event_id -> Event (many-to-one)
- **UserCredential**: id: bigint, user_id: ref User, credential_name: string, credential_value: text, mode: enum
  - user_id -> User (many-to-one)
- **Event**: id: bigint, agent_id: ref Agent, user_id: ref User, payload: json, lat: float, lng: float, expires_at: datetime, created_at: datetime
  - agent_id -> Agent (many-to-one)
  - user_id -> User (many-to-one)
- **LinkWatermark**: link_id: ref Link, event_id_at_creation: bigint
  - link_id -> Link (one-to-one)
- **Link**: id: bigint, source_id: ref Agent, receiver_id: ref Agent, event_id_at_creation: bigint
  - source_id -> Agent (many-to-one)
  - receiver_id -> Agent (many-to-one)
  - link_id -> LinkWatermark (one-to-one)
- **ControlLink**: id: bigint, controller_id: ref Agent, control_target_id: ref Agent
  - controller_id -> Agent (many-to-one)
  - control_target_id -> Agent (many-to-one)
- **Scenario**: id: bigint, name: string, user_id: ref User, tag_fg_color: string, tag_bg_color: string, icon: string, scenario_count: int
  - user_id -> User (many-to-one)
  - scenario_id -> ScenarioMembership (one-to-many)
- **ScenarioMembership**: scenario_id: ref Scenario, agent_id: ref Agent
  - scenario_id -> Scenario (many-to-one)
  - agent_id -> Agent (many-to-one)
- **User**: id: bigint, username: string, email: string, admin: bool, deactivated_at: datetime, invitation_code: string, scenario_count: int, agent_count: int
  - user_id -> UserCredential (one-to-many)
  - user_id -> Event (one-to-many)
  - user_id -> Scenario (one-to-many)

## Contracts
- Contract `agent-scheduled-run` [job] agents -> events (A, G, T, -, R, 0, 3, ,,  , A, G, T, -, R, 0, 9, ,,  , A, G, T, -, R, 1, 0, ,,  , A, G, T, -, R, 1, 4, ,,  , A, G, T, -, R, 1, 5)
  - idempotency: per-agent advisory execution lock; deterministic schedule values; keep_events_for governs expiry (AGT-R03, AGT-R09)
  - on_failure: exceptions are logged to agent logs at error level and re-raised so the job fails (AGT-R10)
- Contract `event-propagation` [queue] events -> agents (E, V, T, -, R, 0, 3, ,,  , E, V, T, -, R, 0, 4, ,,  , E, V, T, -, R, 0, 5, ,,  , E, V, T, -, R, 0, 6, ,,  , E, V, T, -, R, 0, 7, ,,  , E, V, T, -, R, 0, 8, ,,  , E, V, T, -, R, 0, 9)
  - idempotency: watermark scan delivers only events newer than link and receiver marks, in one transaction (EVT-R04, EVT-R06)
  - on_failure: propagate_immediately receivers enqueue receive! at creation; periodic scan runs under global lock (EVT-R08, EVT-R09)
- Contract `event-expiry-cleanup` [job] events -> agents (E, V, T, -, R, 0, 2, ,,  , E, V, T, -, R, 1, 0, ,,  , E, V, T, -, R, 1, 1, ,,  , E, V, T, -, R, 1, 2, ,,  , A, G, T, -, R, 0, 4)
  - idempotency: expired events deleted and events_count caches recomputed; MySQL keeps newest id (EVT-R10, EVT-R11)
  - on_failure: keep_events_for changes rewrite expires_at in bulk (AGT-R12)
- Contract `control-link-actions` [job] links -> agents (L, N, K, -, R, 0, 4, ,,  , L, N, K, -, R, 0, 5, ,,  , L, N, K, -, R, 0, 6, ,,  , L, N, K, -, R, 0, 7, ,,  , L, N, K, -, R, 0, 8, ,,  , L, N, K, -, R, 0, 9, ,,  , L, N, K, -, R, 1, 0, ,,  , L, N, K, -, R, 1, 1, ,,  , L, N, K, -, R, 1, 2)
  - idempotency: run/enable/disable/configure fan out per target; per-target failures logged without aborting (LNK-R12)
  - on_failure: disabled targets skipped; unschedulable run rejected at validation (LNK-R06, LNK-R11)
- Contract `credential-resolution` [http] credentials -> agents (C, R, D, -, R, 0, 1, ,,  , C, R, D, -, R, 0, 2, ,,  , C, R, D, -, R, 0, 3, ,,  , C, R, D, -, R, 0, 5, ,,  , C, R, D, -, R, 0, 6, ,,  , C, R, D, -, R, 0, 7, ,,  , C, R, D, -, R, 0, 8)
  - idempotency: credential(name) resolves owner credential by name and caches per agent instance (CRD-R06, CRD-R07)
- Contract `scenario-membership` [screen] scenarios -> agents (S, C, N, -, R, 0, 1, ,,  , S, C, N, -, R, 0, 2, ,,  , S, C, N, -, R, 0, 3, ,,  , S, C, N, -, R, 0, 4, ,,  , S, C, N, -, R, 0, 5, ,,  , S, C, N, -, R, 0, 7)
  - idempotency: agents join via memberships; destroy modes decide which member agents are deleted (SCN-R04, SCN-R05)
- Contract `user-lifecycle` [http] users -> agents -> scenarios -> credentials (U, S, R, -, R, 0, 3, ,,  , U, S, R, -, R, 0, 4, ,,  , U, S, R, -, R, 0, 5, ,,  , U, S, R, -, R, 0, 6, ,,  , S, C, N, -, R, 0, 6)
  - idempotency: deactivate!/activate! flip every agent of the user in one transaction (USR-R04, USR-R05)

---
Gate status: OK
