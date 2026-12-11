# Spec (generated; do not edit)

**Kanban project management where teams move tasks across columns and swimlanes with position ordering, work-in-progress limits and automatic transitions.**  (size S)

**Users:** app_admin: Application administrator with full control over users and projects; project_manager: Project-level manager who configures columns, swimlanes and restrictions; project_member: Project member who creates and moves tasks; project_viewer: Read-only project user

**Scope:** board structure: columns, swimlanes, positions and task limits; task movement rules including column move restrictions and position reordering; task lifecycle: open, close, recurrence and time tracking

**Out of scope:** user authentication, LDAP and OAuth providers; automatic actions engine configuration; notifications and email integration; plugins and external integrations; subtasks, comments, attachments and activity streams

## boards (BRD) - Board structure of columns and swimlanes with position ordering, task limits and move restrictions.
- **Project**: id, name, is_active, task_limit, per_swimlane_task_limits, owner_id
- **Column**: id, title, position, project_id, task_limit, description, hide_in_dashboard
- **Swimlane**: id, name, position, is_active, project_id, description
- States Swimlane: active -> inactive (inactive swimlanes are hidden but keep their tasks) | removed
- `BRD-R01` Column titles are unique per project; the pair (title, project) has a database uniqueness constraint.
- `BRD-R02` Swimlane names are unique per project with the same constraint pattern as columns.
- `BRD-R03` Task positions are integers scoped to the column-swimlane cell; the first position is 1 and moving to the bottom assigns max position plus 1.
- `BRD-R04` A task move validates that the task, target column and target swimlane all belong to the same project, otherwise the move is silently rejected.
- `BRD-R05` Moving a task to a new position rewrites positions of all open tasks in both source and destination cells inside one transaction, shifting positions greater than or equal to the insertion point.
- `BRD-R06` Moving a task updates both date_moved and date_modification timestamps.
- `BRD-R07` Closed tasks are not moved when the move is requested with the open-tasks-only flag, which is the default behavior.
- `BRD-R08` Column move restrictions can block transitions between specific source and destination columns per project role, optionally applying only to tasks assigned to the user.
- `BRD-R09` Columns have an optional task limit where zero means unlimited; projects can apply limits per swimlane instead of per column.
- `BRD-R10` A position below 1 is rejected immediately without touching the database.

**Stories:**
- `BRD-UC01` [P1] Member drags a task to another column (BRD-R04, BRD-R05, BRD-R06)
  - Given a task in Todo, when moved to In Progress at position 2, then positions of both columns are rewritten in one transaction
  - Given a column of another project, when moving, then the move is rejected
- `BRD-UC02` [P1] Member reorders tasks within a column (BRD-R03, BRD-R05, BRD-R10)
  - Given three tasks, when the first moves to position 3, then the others shift up
  - Given position 0, when moving, then the move is rejected
- `BRD-UC03` [P1] Manager restricts who can move tasks to Done (BRD-R08)
  - Given a restriction from Review to Done for members, when a member drags a task to Done, then the move is blocked
- `BRD-UC04` [P2] Column fills up to its work-in-progress limit (BRD-R09)
  - Given a column with task limit 3 and three tasks, when a fourth arrives, then the limit is highlighted as exceeded
- `BRD-UC05` [P2] Closed tasks stay in place during board reorganization (BRD-R07)
  - Given a closed task, when a move is requested with the default flag, then the operation returns without moving it

## tasks (TSK) - Task lifecycle from creation through completion with recurrence rules, time tracking and priority.
- **Task**: id, title, description, date_creation, date_completed, date_due, date_started, date_moved, date_modification, color_id, project_id, column_id, swimlane_id, owner_id, creator_id, position, score, is_active, priority, time_spent, time_estimated, reference, recurrence_status, recurrence_trigger, recurrence_factor, recurrence_timeframe, recurrence_basedate, recurrence_parent, recurrence_child
- States Task: open -> closed -> open (is_active 1 or 0; closing sets date_completed, reopening clears it)
- `TSK-R01` Task status is the boolean is_active where 1 means open and 0 means closed.
- `TSK-R02` Time spent and time estimated are stored as float hours on the task.
- `TSK-R03` Recurrence triggers are exactly three - when the task moves from the first column, when it moves to the last column, or when it is closed.
- `TSK-R04` A recurring task duplicates itself when its trigger fires, linking parent and child through recurrence_parent and recurrence_child.
- `TSK-R05` The recurrence due date of the child is computed from a factor and timeframe applied either on the existing due date or on the completion date, depending on recurrence_basedate.
- `TSK-R06` Lead time is measured between date_started and date_completed, falling back to now when the task is not completed.
- `TSK-R07` Tasks are permanently deleted cascade-style with their project, column and swimlane; there is no soft delete.
- `TSK-R08` Every task mutation fires typed events (create, update, close, open, move_column, move_swimlane, move_position, assignee_change) consumed by the automatic actions engine.
- `TSK-R09` New tasks default to the first column and default swimlane of the project with position at the bottom.
- `TSK-R10` Priority is an integer where higher means more important, defaulting to 0.

**Stories:**
- `TSK-UC01` [P1] Member creates a task on the board (TSK-R01, TSK-R09)
  - Given a project, when the member creates a task, then it lands open in the first column at the bottom position
- `TSK-UC02` [P1] Member closes and reopens a task (TSK-R01, TSK-R08)
  - Given an open task, when closed, then is_active becomes 0, date_completed is set and a close event fires
  - Given a closed task, when reopened, then date_completed clears and an open event fires
- `TSK-UC03` [P1] Recurring weekly task clones itself when done (TSK-R03, TSK-R04, TSK-R05)
  - Given recurrence on close with factor 1 week, when the task closes, then a child copy appears linked to the parent with a due date one week later
- `TSK-UC04` [P2] Member tracks time on a task (TSK-R02, TSK-R06)
  - Given time_estimated 4 and time_spent 6, when the task is read, then it shows as over estimate
- `TSK-UC05` [P3] Automatic actions react to task events (TSK-R08)
  - Given an action listening on task close, when the task closes, then the event carries the task payload

## Non-functional
- `NF01` All dates are stored as unix timestamps in integer columns, not as database datetime types.
- `NF02` Task moves rewrite the position of every task in the affected column-swimlane cell inside a single transaction.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit e3107e8 on master; coverage is partial (boards, swimlanes, task transitions).

## Constraints
- **team**: kanboard/kanboard upstream community (small maintainer team)
- **deadline**: na: continuously developed upstream project on the master branch
- **budget_monthly**: na: open-source project without a hosting or infrastructure budget
- **infra_allowed**: ['php_runtime', 'sqlite_mysql_postgres_sqlserver', 'apache_or_nginx', 'docker']
- **infra_forbidden**: ['static_hosting_without_database', 'managed_saas_dependency']

## Technical plan
- **language**: PHP application with an MVC-style controller/action dispatch
- **database**: Driver-agnostic SQL over SQLite, MySQL, PostgreSQL or SQL Server; all dates are unix timestamp integers (NF01)
- **web**: Apache or Nginx serving the board UI and JSON API actions
- **board**: Columns and swimlanes scoped per project with integer positions inside each column-swimlane cell
- **tasks**: Tasks with open/closed flag, recurrence duplication and per-cell position rewriting inside one transaction (NF02)
- **events**: Typed in-process events fired on every task mutation for listeners and plugins
- `D01` Plain integer positions scoped to each column-swimlane cell, fully rewritten on every move inside a single transaction.
  - because: Simple and correct at Kanboard's scale; every affected cell position is rewritten atomically (BRD-R03, BRD-R05, NF02).
  - rejected: Fractional indexing or a gap-based ordering scheme.
  - accepted_loss: Every move rewrites positions of all open tasks in both source and destination cells.
  - revisit_when: Boards grow large enough that position rewrites become a measurable bottleneck.
- `D02` Silent rejection of invalid moves by returning false instead of raising errors.
  - because: Move validation is project-scoped and invalid input is treated as a no-op for UI robustness (BRD-R04).
  - rejected: Exceptions or error pages on invalid move requests.
  - accepted_loss: Callers cannot distinguish a rejected move from a successful no-op without checking state.
  - revisit_when: API consumers need explicit error codes for rejected moves.
- `D03` Recurrence implemented by duplicating the task and linking parent and child in both directions.
  - because: Each recurrence is an independent task with its own lifecycle; two due-date semantics (from due date vs from completion) are preserved by one flag (TSK-R04, TSK-R05).
  - rejected: A scheduler that mutates the same task row in place.
  - accepted_loss: Recurring series accumulate one row per occurrence with no series-level grouping beyond the parent link.
  - revisit_when: Users need series-level edit or cancellation semantics.

## Data model
- **Project**: id, name, is_active, task_limit, per_swimlane_task_limits, owner_id
  - columns -> Column (one-to-many)
  - swimlanes -> Swimlane (one-to-many)
  - tasks -> Task (one-to-many)
- **Column**: id, title, position, project_id, task_limit, description, hide_in_dashboard
  - project_id -> Project (many-to-one)
  - tasks -> Task (one-to-many)
- **Swimlane**: id, name, position, is_active, project_id, description
  - project_id -> Project (many-to-one)
  - tasks -> Task (one-to-many)
- **Task**: id, title, description, date_creation, date_completed, date_due, date_started, date_moved, date_modification, color_id, project_id, column_id, swimlane_id, owner_id, creator_id, position, score, is_active, priority, time_spent, time_estimated, reference, recurrence_status, recurrence_trigger, recurrence_factor, recurrence_timeframe, recurrence_basedate, recurrence_parent, recurrence_child
  - project_id -> Project (many-to-one)
  - column_id -> Column (many-to-one)
  - swimlane_id -> Swimlane (many-to-one)
  - recurrence_parent -> Task (many-to-one)
  - recurrence_child -> Task (one-to-many)

## Contracts
- Contract `task_move` [http] tasks -> boards (BRD-R04, BRD-R05, BRD-R06, BRD-R07, BRD-R10, TSK-R09)
  - idempotency: A move validates task, column and swimlane belong to the same project, then rewrites positions of all open tasks in both cells inside one transaction; repeating the same move is a no-op (BRD-R04, BRD-R05, NF02).
  - on_failure: na: synchronous request; invalid moves return false and leave state unchanged (BRD-R04).
- Contract `task_events` [event] tasks -> Kanboard event listeners and plugins (TSK-R08)
  - idempotency: Every mutation fires exactly one typed event (create, update, close, open, move_column, move_swimlane, move_position) per change (TSK-R08).
  - on_failure: na: in-process event dispatch; a failing listener does not roll back the committed task change.
- Contract `recurrence` [job] tasks -> tasks (TSK-R03, TSK-R04, TSK-R05)
  - idempotency: Each trigger fires once per matching move; the duplicated child links back via recurrence_parent/recurrence_child so it cannot retrigger the same rule (TSK-R03, TSK-R04).
  - on_failure: The duplicate is created synchronously inside the triggering move; a failure aborts the move rather than leaving a half-created recurrence (TSK-R04).
- Contract `column_restriction` [http] boards -> tasks (BRD-R08, BRD-R09)
  - idempotency: Restrictions are evaluated per project role and source/destination column pair; the same evaluation yields the same verdict for the same role (BRD-R08).
  - on_failure: na: synchronous check; a restricted move is rejected like any other invalid move (BRD-R04).

---
Gate status: OK
