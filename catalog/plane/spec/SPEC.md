# Spec (generated; do not edit)

**Project management platform where workspace members track issues through customizable states and plan work in time-boxed cycles and feature modules.**  (size M)

**Users:** admin: Workspace or project administrator with full control including configuration; member: Project member who creates, edits and moves issues, cycles and modules; guest: Restricted user with limited read or comment access to shared work

**Scope:** issue creation, states, priorities, sequencing, archival and relations; state groups and per-project state customization; time-boxed cycles with timezone-aware windows and issue transfer; modules grouping issues with lifecycle statuses

**Out of scope:** user authentication, OAuth and workspace invitations; pages, wikis and collaborative documents; intake/triage workflows and external importers; notifications, webhooks and the real-time collaboration server; analytics dashboards and reporting endpoints

## issues (ISS) - Core work item with per-project sequencing, customizable states, priorities, hierarchy and archival.
- **Issue**: id, project_id, parent_id, state_id, name, description_html, description_stripped, priority, point, estimate_point_id, start_date, target_date, sequence_id, sort_order, completed_at, archived_at, is_draft, type_id, external_source, external_id, created_at, updated_at, deleted_at
- **State**: id, project_id, name, color, slug, sequence, group, is_triage, default
- **IssueRelation**: id, issue, related_issue, relation_type
- States Issue: backlog -> unstarted -> started -> completed | cancelled (groups, not individual states, drive completion); any non-triage issue can be archived once completed or cancelled
- `ISS-R01` Issue priority is exactly one of urgent, high, medium, low or none, defaulting to none.
- `ISS-R02` The legacy point estimate is an integer between 0 and 12 inclusive.
- `ISS-R03` Every issue receives a per-project sequence_id incremented from the highest existing sequence, assigned under a project-scoped database advisory lock so concurrent creates cannot collide.
- `ISS-R04` New issues are appended to their state column with a sort_order 10000 greater than the current maximum in that state.
- `ISS-R05` completed_at is set automatically when the issue state enters the completed group and cleared when it leaves, whenever the state changes.
- `ISS-R06` An issue without a state is assigned the project default non-triage state, falling back to any non-triage state of the project.
- `ISS-R07` Only issues in completed or cancelled state groups can be archived; archiving others is rejected with an error.
- `ISS-R08` Default issue listings exclude issues in triage states, archived issues, drafts and issues of archived projects.
- `ISS-R09` The HTML description is stripped of tags into a plain-text column on every save for search and display.
- `ISS-R10` State names are unique per project among non-deleted states; the project default state cannot be deleted.
- `ISS-R11` States belong to exactly one group - backlog, unstarted, started, completed, cancelled or triage - and new states get a sequence 15000 higher than the current project maximum.
- `ISS-R12` New projects are seeded with six default states - Backlog, Todo, In Progress, Done, Cancelled and Triage, with Backlog as the default.
- `ISS-R13` An issue can be a sub-issue of at most one parent, and relations between issues include blocking, duplicate and relates-to types.

**Stories:**
- `ISS-UC01` [P1] Member creates an issue in the project backlog (ISS-R03, ISS-R04, ISS-R06, ISS-R09)
  - Given a project, when the member creates an issue without a state, then it lands in the default state with the next sequence id
  - Given two simultaneous creates, when both commit, then the sequence ids differ and have no collision
- `ISS-UC02` [P1] Member moves an issue to Done and completion is stamped (ISS-R05)
  - Given an issue in progress, when moved to a completed-group state, then completed_at is set
  - Given a completed issue, when moved back to started, then completed_at is cleared
- `ISS-UC03` [P1] Member archives finished issues (ISS-R07, ISS-R08)
  - Given a completed issue, when archived, then it disappears from default listings
  - Given a started issue, when archive is attempted, then it is rejected
- `ISS-UC04` [P2] Admin customizes project states (ISS-R10, ISS-R11, ISS-R12)
  - Given a new project, when states are listed, then the six seeded states exist with Backlog as default
  - Given the default state, when deletion is attempted, then it is rejected
  - Given a state name already used in the project, when creating another, then it violates uniqueness
- `ISS-UC05` [P2] Member organizes sub-issues and blocking relations (ISS-R13)
  - Given issue A blocking issue B, when the relation is created, then B shows as blocked by A
- `ISS-UC06` [P3] Member estimates effort with points (ISS-R02)
  - Given a point value of 13, when saving, then validation rejects it

## cycles (CYC) - Time-boxed iterations that group issues, with timezone-aware active windows and end-of-cycle issue transfer.
- **Cycle**: id, project_id, name, description, start_date, end_date, owned_by_id, sort_order, progress_snapshot, archived_at, timezone, version, created_at, deleted_at
- **CycleIssue**: id, issue_id, cycle_id
- States Cycle: draft -> upcoming -> current -> completed (derived from dates, never stored) ; any cycle can be archived
- `CYC-R01` Cycle status is derived from its dates in the project timezone - draft when both dates are null, upcoming before start, current inside the window and completed after end.
- `CYC-R02` Start date and end date must either both be set or both be null; providing only one is rejected with status 400.
- `CYC-R03` A completed cycle (end date in the past) cannot be edited except for its sort_order; any other update is rejected with status 400.
- `CYC-R04` An archived cycle cannot be updated at all.
- `CYC-R05` Cycle datetimes are stored in UTC but compared and displayed in the project timezone.
- `CYC-R06` New cycles are prepended to the cycle ordering with a sort_order 10000 below the current project minimum.
- `CYC-R07` An issue belongs to a cycle at most once; the (cycle, issue) pair is unique among non-deleted rows.
- `CYC-R08` Transferring incomplete issues to another cycle is rejected when the destination cycle is already completed.
- `CYC-R09` Cycle progress snapshots are recorded as JSON when issues are transferred out at cycle end.
- `CYC-R10` At least one active cycle per project is computed by comparing the current instant converted to the project timezone against the UTC-stored window.

**Stories:**
- `CYC-UC01` [P1] Member creates a two-week cycle (CYC-R01, CYC-R02, CYC-R06)
  - Given both dates set, when the cycle is created, then it appears as upcoming before the start date
  - Given only a start date, when creating, then the request is rejected with 400
- `CYC-UC02` [P1] Member adds issues to the current cycle (CYC-R07)
  - Given an issue already in the cycle, when added again, then uniqueness is enforced
- `CYC-UC03` [P1] Cycle ends and incomplete issues transfer to the next cycle (CYC-R08, CYC-R09)
  - Given a completed source cycle, when transferring to an active cycle, then incomplete issues move and a progress snapshot is recorded
  - Given a completed destination cycle, when transferring, then it is rejected
- `CYC-UC04` [P2] Editing a finished cycle is blocked (CYC-R03, CYC-R04)
  - Given a completed cycle, when the member edits the name, then it is rejected with 400
  - Given a completed cycle, when only sort_order changes, then it is allowed
- `CYC-UC05` [P2] Cycle window respects the project timezone (CYC-R05, CYC-R10)
  - Given a project in Kolkata time, when midnight passes locally, then cycle status flips using local dates not UTC dates

## modules (MOD) - Feature-level groupings of issues with their own lifecycle status, lead and membership.
- **Module**: id, project_id, name, description, status, lead_id, start_date, target_date, sort_order, archived_at, created_at, deleted_at
- **ModuleIssue**: id, module_id, issue_id
- **ModuleMember**: id, module_id, member_id
- States Module: backlog -> planned -> in-progress -> completed | paused | cancelled
- `MOD-R01` Module status is exactly one of backlog, planned, in-progress, paused, completed or cancelled, defaulting to planned.
- `MOD-R02` Module names are unique per project among non-deleted modules.
- `MOD-R03` New modules are prepended to the ordering with a sort_order 10000 below the current project minimum.
- `MOD-R04` A module has at most one lead user but any number of members.
- `MOD-R05` An issue can be linked to a module through a module-issue row and removing the link does not delete the issue.
- `MOD-R06` Modules are soft deleted; a deleted module name can be reused by a new module in the same project.
- `MOD-R07` Module start and target dates are plain dates without time components, unlike cycle datetimes.

**Stories:**
- `MOD-UC01` [P1] Member creates a module for a feature area (MOD-R01, MOD-R02, MOD-R03)
  - Given a new module, when created without status, then it starts as planned
  - Given a duplicate name in the project, when creating, then uniqueness rejects it
- `MOD-UC02` [P1] Member links issues to a module and tracks progress (MOD-R05)
  - Given a module with issues, when an issue is unlinked, then the issue itself remains in the project
- `MOD-UC03` [P2] Module moves through its lifecycle (MOD-R01)
  - Given a planned module, when work starts, then it moves to in-progress and later completed
- `MOD-UC04` [P2] Member deletes a module and recreates it (MOD-R06)
  - Given a soft-deleted module, when a new module reuses the name, then creation succeeds
- `MOD-UC05` [P3] Lead and members are assigned (MOD-R04)
  - Given a module, when a lead is assigned, then exactly one lead exists while many members can join

## Non-functional
- `NF01` Issue sequence numbers are assigned per project inside a transaction holding a PostgreSQL advisory lock keyed by the project, so concurrent creation never collides or skips.
- `NF02` All cycle start and end datetimes are stored in UTC and interpreted in the project timezone for status computation and display.
- `NF03` Deletion of issues, states, cycles and modules is soft deletion using a deleted_at timestamp; uniqueness constraints apply only to non-deleted rows.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 327244d on preview/main; coverage is partial (issues, cycles, modules).
- `A02` Role values are numeric (admin 20, member 15, guest 5) and permission checks compare against these levels.

## Constraints
- **team**: na: upstream community project maintained by Plane contributors, no fixed delivery team
- **deadline**: na: continuous-release open-source project with no fixed deadline
- **budget_monthly**: na: self-hosted software; infrastructure cost is borne by each deployment operator
- **infra_allowed**: ['PostgreSQL database', 'Redis for the Celery broker and Django Channels layer', 'local filesystem or S3-compatible storage via django-storages', 'SMTP server for notifications']
- **infra_forbidden**: ['databases other than PostgreSQL', 'proprietary or SaaS-only dependencies']

## Technical plan
- **api**: Django + Django REST Framework monolith behind a proxy app
- **db**: PostgreSQL with advisory locks and partial unique indexes on non-deleted rows
- **jobs**: Celery workers on a Redis broker with django-celery-beat scheduling and django-celery-results state
- **realtime**: Django Channels over Redis for live updates (out of extracted scope)
- **client**: React web app plus a separate space/docs app in the pnpm monorepo
- `D01` Single Django monolith exposing a REST API for all work objects
  - because: issues, cycles and modules share project scoping and benefit from one ORM and admin surface
  - rejected: microservices split per work-object domain
  - accepted_loss: all domains share one deployable unit and database
  - revisit_when: workspace scale demands dedicated services per domain
- `D02` Per-project issue sequence assigned inside a transaction holding a PostgreSQL advisory lock
  - because: concurrent issue creation must never collide or skip numbers (NF01)
  - rejected: sequence columns or application-level counters without locking
  - accepted_loss: issue creation serializes briefly per project
  - revisit_when: advisory-lock contention shows up under heavy import workloads
- `D03` Soft deletion via deleted_at with uniqueness enforced only on non-deleted rows
  - because: deleted names can be reused while history is preserved (NF03)
  - rejected: hard deletes with audit tables
  - accepted_loss: every unique constraint needs a partial index predicate
  - revisit_when: storage growth from soft-deleted rows becomes a problem
- `D04` UTC storage with project-timezone interpretation for cycle windows
  - because: cycle status and display depend on the project timezone, not the server (NF02)
  - rejected: storing cycle datetimes already converted to local time
  - accepted_loss: every read path must convert through the project timezone
  - revisit_when: projects span multiple timezones as first-class entities

## Data model
- **Issue**: id, project_id, parent_id, state_id, name, description_html, description_stripped, priority, point, estimate_point_id, start_date, target_date, sequence_id, sort_order, completed_at, archived_at, is_draft, type_id, external_source, external_id, created_at, updated_at, deleted_at
  - state_id -> State (many-to-one)
  - parent_id -> Issue (many-to-one)
  - issue -> IssueRelation (one-to-many)
  - issue_id -> CycleIssue (one-to-many)
  - issue_id -> ModuleIssue (one-to-many)
- **State**: id, project_id, name, color, slug, sequence, group, is_triage, default
  - state_id -> Issue (one-to-many)
- **IssueRelation**: id, issue, related_issue, relation_type
  - issue -> Issue (many-to-one)
  - related_issue -> Issue (many-to-one)
- **Cycle**: id, project_id, name, description, start_date, end_date, owned_by_id, sort_order, progress_snapshot, archived_at, timezone, version, created_at, deleted_at
  - cycle_id -> CycleIssue (one-to-many)
- **CycleIssue**: id, issue_id, cycle_id
  - issue_id -> Issue (many-to-one)
  - cycle_id -> Cycle (many-to-one)
- **Module**: id, project_id, name, description, status, lead_id, start_date, target_date, sort_order, archived_at, created_at, deleted_at
  - module_id -> ModuleIssue (one-to-many)
  - module_id -> ModuleMember (one-to-many)
- **ModuleIssue**: id, module_id, issue_id
  - module_id -> Module (many-to-one)
  - issue_id -> Issue (many-to-one)
- **ModuleMember**: id, module_id, member_id
  - module_id -> Module (many-to-one)

## Contracts
- Contract `rest-api` [http] issues -> plane web client -> third-party API clients (ISS-R03, ISS-R08, ISS-R10, CYC-R02, MOD-R02)
  - idempotency: sequence ids are unique per project under an advisory lock; updates use optimistic version fields where present
- Contract `celery-tasks` [job] issues -> issues (ISS-R05, CYC-R09)
  - idempotency: tasks are keyed by entity id; django-celery-results records execution state for dedup
  - on_failure: failed tasks retry with Celery backoff and remain inspectable in django-celery-results

---
Gate status: OK
