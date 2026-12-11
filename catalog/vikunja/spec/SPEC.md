# Spec (generated; do not edit)

**Self-hosted to-do platform where users organize tasks into nested projects, share them with users and teams, and automate repeating work.**  (size M)

**Users:** owner: Project owner who created the project and holds full control; member: User or team member with shared access to a project at read, write or admin level; assignee: User delegated to work on a specific task; sharee: User or team receiving a shared project or a public link share

**Scope:** task lifecycle: creation, completion, recurrence, reminders, soft deletion; projects as nested containers with archival and trash; delegation through assignees and sharing through user, team and link shares; permission levels read, write and admin

**Out of scope:** user authentication, OpenID and registration; CalDAV protocol implementation; kanban views, buckets and saved filters; migrations from other to-do platforms; webhooks, notifications and subscriptions

## tasks (TSK) - Task lifecycle with completion, three recurrence modes, absolute and relative reminders, and trash retention.
- **Task**: id, title, description, project_id, done, done_at, due_date, start_date, end_date, repeat_after, repeat_mode, priority, percent_done, index, identifier, hex_color, bucket_id, cover_image_attachment_id, position, created, updated, deleted_at
- **TaskReminder**: id, task_id, reminder, relative_period, relative_to
- States Task: open -> done -> open (repeating tasks reopen automatically when marked done) ; open or done -> trashed (30 days) -> purged
- `TSK-R01` done_at is system-controlled - set to now when a task is marked done and cleared when unmarked; clients cannot write it.
- `TSK-R02` Repeat mode is exactly one of 0 (repeat after repeat_after seconds), 1 (repeat all dates monthly, ignoring repeat_after) or 2 (repeat from the current date rather than the last set date).
- `TSK-R03` Marking a repeating task as done immediately reopens it and advances its due date and reminders by the repeat amount instead of staying done.
- `TSK-R04` When a repeating task reopens, checklist items in its description are reset to unchecked for the next occurrence.
- `TSK-R05` repeat_after is capped at ten years in seconds; larger or negative values are rejected as invalid repeat intervals.
- `TSK-R06` Reminders with a relative period must declare what they are relative to (due date, start date or end date); a relative period without a target is rejected.
- `TSK-R07` Relative reminders are materialized into absolute timestamps whenever the task dates change.
- `TSK-R08` Reminders are deduplicated by exact unix timestamp and stored sorted chronologically.
- `TSK-R09` Deleting a task soft deletes it into trash where it remains restorable for 30 days before permanent purge.
- `TSK-R10` Each task gets a per-project sequential index forming the identifier pattern PROJECTKEY-N; the index is unique within the project.
- `TSK-R11` Updating a task project_id moves it to another project, which requires write access to the target project.
- `TSK-R12` percent_done is a floating point progress value between 0 and 1 independent of the done flag.

**Stories:**
- `TSK-UC01` [P1] Member completes a one-off task (TSK-R01)
  - Given an open task, when marked done, then done_at is set by the server
  - Given a done task, when unmarked, then done_at is cleared
- `TSK-UC02` [P1] Weekly repeating task reschedules itself (TSK-R02, TSK-R03, TSK-R04)
  - Given repeat mode 0 with repeat_after of one week, when marked done, then the task reopens with due date one week later
  - Given a description with checked items, when the task reopens, then all checkboxes are unchecked again
- `TSK-UC03` [P1] Monthly report repeats on calendar months (TSK-R02)
  - Given repeat mode 1, when marked done, then all dates advance by one month regardless of repeat_after
- `TSK-UC04` [P2] Member sets a reminder one day before the due date (TSK-R06, TSK-R07, TSK-R08)
  - Given a relative reminder of minus one day on the due date, when saved, then the absolute reminder is computed from the due date
  - Given a relative period without a relative-to, when saved, then it is rejected
  - Given two identical reminder times, when saved, then only one is stored
- `TSK-UC05` [P2] Member restores a trashed task (TSK-R09)
  - Given a task trashed yesterday, when restored, then it returns with its data intact
  - Given a task trashed 31 days ago, when the purge runs, then it is permanently removed
- `TSK-UC06` [P3] Member moves a task to another project (TSK-R11)
  - Given write access to the target project, when updating project_id, then the task moves
  - Given no access to the target project, when moving, then it is forbidden

## projects (PRJ) - Nested project containers that own tasks, support archival and trash, and carry per-project identifiers.
- **Project**: id, title, description, identifier, hex_color, owner_id, parent_project_id, is_archived, position, created, updated, deleted_at, deleted_by_id
- States Project: active -> archived (read-only) | trashed (30 days) -> purged ; archived projects can be unarchived
- `PRJ-R01` The project identifier is at most 10 characters and unique among the projects its creator can access; it builds task identifiers like PROJ-123.
- `PRJ-R02` Projects nest through parent_project_id; sending an explicit 0 detaches the project to the top level and requires admin permission.
- `PRJ-R03` Archived projects are read-only - tasks inside them cannot be modified until the project is unarchived.
- `PRJ-R04` Deleting a project moves it to trash recording deleted_at and the deleting user; trashed projects are permanently removed after 30 days.
- `PRJ-R05` Project position is a float used for ordering when listing all projects, same mechanism as task positions.
- `PRJ-R06` Project titles are required and limited to 250 characters.
- `PRJ-R07` A project reports is_shared when it or any parent project is shared with users or teams; link shares do not count.
- `PRJ-R08` The maximum permission of the requesting user on a project is computed as 0 read, 1 read-write or 2 admin, or null when not computed.

**Stories:**
- `PRJ-UC01` [P1] Owner creates a project hierarchy (PRJ-R01, PRJ-R02, PRJ-R06)
  - Given identifier PROJ, when tasks are created, then they display as PROJ-1, PROJ-2
  - Given an identifier longer than 10 characters, when saving, then validation rejects it
- `PRJ-UC02` [P1] Owner archives a finished project (PRJ-R03)
  - Given an archived project, when a member edits a task inside, then the write is rejected
- `PRJ-UC03` [P1] Owner trashes and restores a project (PRJ-R04)
  - Given a trashed project, when 30 days pass, then it is purged permanently
  - Given a trashed project, when restored within the window, then deleted_at clears
- `PRJ-UC04` [P2] Member detaches a child project to top level (PRJ-R02)
  - Given admin permission, when parent is set to 0, then the project becomes top level
  - Given write-only permission, when detaching, then it is rejected
- `PRJ-UC05` [P3] Shared flag reflects parent sharing (PRJ-R07)
  - Given a parent shared with a team, when reading the child, then is_shared is true

## delegation (DEL) - Assignment of tasks to users and sharing of projects with users, teams and public links at graded permission levels.
- **TaskAssignee**: id, task_id, user_id, created
- **ProjectUser**: id, project_id, user_id, permission, created, updated
- **ProjectTeam**: id, project_id, team_id, permission, created, updated
- **LinkShare**: id, hash, project_id, permission, name, created, updated
- States LinkShare: active -> deleted (no expiration states; deletion is the only terminal transition)
- `DEL-R01` Permission levels for sharing are exactly 0 read-only, 1 read-write and 2 admin; any other value is invalid.
- `DEL-R02` Assignees are replaced as a full set on update - any current assignee absent from the new list is removed, and passing an empty list removes all assignees.
- `DEL-R03` Only users with access to the task project can become assignees; assignment checks the project of the task.
- `DEL-R04` Sharing a project with a user or team stores one permission level per target, independently editable and revocable.
- `DEL-R05` Team shares propagate the team permission to every team member without creating individual user share rows.
- `DEL-R06` Link shares expose a project publicly through an opaque hash at one of the standard permission levels.
- `DEL-R07` A link share with read-write or admin permission still requires users to authenticate to write; anonymous visitors get read-only behavior.
- `DEL-R08` Permissions from multiple share paths combine by taking the maximum - direct user share, any team share and link share never reduce each other.

**Stories:**
- `DEL-UC01` [P1] Owner delegates a task to two members (DEL-R02, DEL-R03)
  - Given two assignees, when updating with only one, then the other is removed
  - Given a user without project access, when assigned, then the assignment is rejected
- `DEL-UC02` [P1] Owner shares a project with a team as read-write (DEL-R01, DEL-R04, DEL-R05)
  - Given a team share at level 1, when a team member opens the project, then they can edit tasks
  - Given permission level 3, when sharing, then validation rejects it
- `DEL-UC03` [P1] Permissions combine across share types (DEL-R08)
  - Given a direct read share and a team write share, when computing access, then the user writes
- `DEL-UC04` [P2] Owner publishes a read-only link share (DEL-R06, DEL-R07)
  - Given a read link share, when an anonymous visitor opens the hash, then they see the project without editing
- `DEL-UC05` [P3] Owner clears all assignees at once (DEL-R02)
  - Given three assignees, when updating with an empty list, then all assignments are deleted

## Non-functional
- `NF01` Soft-deleted tasks and projects are kept in trash for 30 days before permanent removal.
- `NF02` Task identifiers are derived per project from the project identifier plus a per-project unique index, for example PROJ-12.
- `NF03` System-controlled timestamps (done_at, created, updated, deleted_at) are set by the server and ignored on writes.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 0a1920b on main; coverage is partial (tasks, projects, recurrence, delegation).
- `A02` Permission values use the documented mapping 0 read, 1 read-write, 2 admin regardless of internal integer encoding.

## Constraints
- **team**: go-vikunja open-source community
- **deadline**: na: self-hosted application released on maintainer schedule
- **budget_monthly**: na: self-hosted open-source application without hosted billing
- **infra_allowed**: ['single Go binary', 'SQLite, MySQL or PostgreSQL database', 'optional SMTP server for mail']
- **infra_forbidden**: ['mandatory external message broker', 'container orchestration requirement', 'hosted multi-tenant SaaS']

## Technical plan
- **api**: Go REST API v2 on labstack/echo with OpenAPI-generated clients for web and mobile
- **orm**: xorm + xormigrate schema migrations over SQLite, MySQL or PostgreSQL
- **events**: watermill gochannel in-process pub/sub for domain events (task/project changes)
- **jobs**: pkg/cron scheduled tasks for trash purge and reminder handling
- **frontend**: Vue 3 + TypeScript SPA consuming the generated API client
- `D01` Expose a versioned REST API (/api/v2) described by OpenAPI, with /api/v1 frozen
  - because: upstream ships a single typed contract that web, mobile and third-party clients share; generated clients keep frontend types in sync
  - rejected: GraphQL or per-feature ad-hoc endpoints
  - accepted_loss: clients must track API versions instead of negotiating a flexible query language
  - revisit_when: a second first-class client protocol is required
- `D02` Persist all models through xorm with xormigrate migrations supporting SQLite, MySQL and PostgreSQL
  - because: self-hosted installs must run on a single binary with any of the three supported databases
  - rejected: database-specific SQL or a single required engine
  - accepted_loss: queries stay portable, which rules out engine-specific features
  - revisit_when: a supported database is dropped or a new engine is added
- `D03` Publish domain events through watermill's in-process gochannel pub/sub
  - because: task and project mutations must notify subscribers (mail, webhooks, caches) without coupling them to the CRUD transaction
  - rejected: an external broker such as Kafka or Redis Streams as a hard dependency
  - accepted_loss: events are not durable across restarts and cannot fan out to other processes
  - revisit_when: multi-instance deployments need cross-process event delivery
- `D04` Soft-delete tasks and projects into a 30-day trash purged by a scheduled cron job
  - because: NF01 requires restorable deletion with a bounded retention window
  - rejected: immediate hard delete or indefinite retention
  - accepted_loss: deleted rows accumulate for up to 30 days
  - revisit_when: retention policy becomes configurable per deployment

## Data model
- **Task**: id, title, description, project_id, done, done_at, due_date, start_date, end_date, repeat_after, repeat_mode, priority, percent_done, index, identifier, hex_color, bucket_id, cover_image_attachment_id, position, created, updated, deleted_at
  - project_id -> Project (many-to-one)
  - reminders -> TaskReminder (one-to-many)
  - assignees -> TaskAssignee (one-to-many)
- **TaskReminder**: id, task_id, reminder, relative_period, relative_to
  - task_id -> Task (many-to-one)
- **Project**: id, title, description, identifier, hex_color, owner_id, parent_project_id, is_archived, position, created, updated, deleted_at, deleted_by_id
  - parent_project_id -> Project (many-to-one)
  - tasks -> Task (one-to-many)
  - user_shares -> ProjectUser (one-to-many)
  - team_shares -> ProjectTeam (one-to-many)
  - link_shares -> LinkShare (one-to-many)
- **TaskAssignee**: id, task_id, user_id, created
  - task_id -> Task (many-to-one)
- **ProjectUser**: id, project_id, user_id, permission, created, updated
  - project_id -> Project (many-to-one)
- **ProjectTeam**: id, project_id, team_id, permission, created, updated
  - project_id -> Project (many-to-one)
- **LinkShare**: id, hash, project_id, permission, name, created, updated
  - project_id -> Project (many-to-one)

## Contracts
- Contract `rest_api_v2` [http] ['tasks', 'projects', 'delegation'] -> web and mobile clients (REST) (TSK-R01, TSK-R02, TSK-R03, TSK-R05, TSK-R06, TSK-R07, TSK-R08, TSK-R09, TSK-R10, TSK-R11, PRJ-R01, PRJ-R02, PRJ-R03, PRJ-R04, PRJ-R06, DEL-R01, DEL-R02, DEL-R04, DEL-R06)
  - idempotency: PUT replaces full resource state (e.g. assignee set); PATCH updates are field-scoped and safe to retry
- Contract `task_project_events` [event] ['tasks', 'projects'] -> internal event subscribers (watermill) (TSK-R03, PRJ-R04, DEL-R05)
  - idempotency: each mutation publishes one event per committed change; subscribers must tolerate duplicates
  - on_failure: publish failure is logged and does not roll back the committed task or project change
- Contract `trash_purge_job` [job] tasks -> projects (TSK-R09, PRJ-R04)
  - idempotency: purge selects rows whose deleted_at is older than 30 days, so reruns are naturally idempotent
  - on_failure: a failed purge run is retried on the next cron tick; rows remain until successfully deleted

---
Gate status: OK
