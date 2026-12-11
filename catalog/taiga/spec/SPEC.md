# Spec (generated; do not edit)

**Scrum project management where teams organize epics, user stories, tasks and issues into backlogs and sprints with per-project statuses, roles and story points.**  (size M)

**Users:** project_owner: User who owns the project and has admin privileges over it; project_admin: Member flagged is_admin with full administrative permissions on the project; project_member: Member whose permissions come from the project role assigned to them; public_user: Authenticated user who is not a member but the project is public; anonymous: Unauthenticated visitor when the project allows anonymous permissions

**Scope:** projects: slug, panels, privacy model, defaults and archive/block states; memberships: roles, invitations, per-project permission calculation; user stories and tasks: statuses, points by role, ordering across backlog/sprint/kanban; sprints: date-ranged milestones that group stories, tasks and issues; issues: status, type, severity, priority taxonomy; epics: grouping of user stories with ordering

**Out of scope:** user accounts, authentication providers and password flows; wiki pages, notifications preferences and timeline internals; attachments storage and rendering; importers, exporters and webhooks internals; search engine implementation and front-end rendering

## projects (PRJ) - Project entity with panels, privacy model, per-project defaults, slug generation and lifecycle states.
- **Project**: id, name, slug, description, logo, owner_id, is_private, anon_permissions, public_permissions, is_epics_activated, is_backlog_activated, is_kanban_activated, is_wiki_activated, is_issues_activated, is_contact_activated, default_epic_status_id, default_us_status_id, default_points_id, default_task_status_id, default_priority_id, default_severity_id, default_issue_status_id, default_issue_type_id, default_swimlane_id, creation_template_id, blocked_code, archived_code, total_milestones, total_story_points
- **ProjectTemplate**: id, name, description
- States Project: active -> blocked (blocked_code set) | archived (archived_code set)
- `PRJ-R01` Project slug is unique, generated under a database advisory lock, optionally prefixed with the owner username when configured.
- `PRJ-R02` A private project clears both anon_permissions and public_permissions; a public project unions its lists with the built-in view permissions.
- `PRJ-R03` Effective permissions are the union of role permissions (members), public_permissions (authenticated non-members) and anon_permissions (anonymous), with admins and superusers receiving everything.
- `PRJ-R04` Panels (epics, backlog, kanban, wiki, issues, contact) are independent boolean activations on the project.
- `PRJ-R05` When the backlog panel is deactivated, stored total_milestones and total_story_points are reset to null.
- `PRJ-R06` Each project defines default status, points, priority, severity, issue type and swimlane used when entities are created without explicit values.
- `PRJ-R07` A project can be created from a project template that seeds statuses, roles and other configuration.
- `PRJ-R08` A project carries blocked_code and archived_code fields from fixed choice lists; a project can also be blocked automatically when its owner leaves.
- `PRJ-R09` Videoconference extra data is cleared whenever no videoconference system is selected, and the looking-for-people note is cleared when the flag is off.
- `PRJ-R10` Projects expose cached counters for fans and timeline activity refreshed by a dedicated totals job.

**Stories:**
- `PRJ-UC01` [P1] User creates a private project (PRJ-R01, PRJ-R02, PRJ-R06)
  - Given an authenticated user, when creating a private project, then anon and public permission lists are empty and default statuses are seeded
- `PRJ-UC02` [P1] Admin toggles project panels (PRJ-R04, PRJ-R05)
  - Given a project with backlog activated, when the admin deactivates it, then stored milestone and story-point totals become null
- `PRJ-UC03` [P2] Public project exposes view permissions to anonymous visitors (PRJ-R02, PRJ-R03)
  - Given a public project, when an anonymous user lists user stories, then only anon_permissions apply
- `PRJ-UC04` [P3] Owner leaves and their projects get blocked (PRJ-R08)
  - Given projects owned by a departing user, when the account is cancelled, then each project receives a blocked code

## members (MBR) - Project memberships with roles, admin flag, email invitations and per-project permission resolution.
- **Membership**: id, user_id, project_id, role_id, is_admin, email, token, token_expires_at, invited_by_id, invitation_extra_text, user_order, created_at
- **Role**: id, name, slug, permissions, order, computable
- States Membership: invited (no user, token pending) -> active (user bound) -> removed
- `MBR-R01` A membership is unique per (user, project); a user cannot hold two memberships in the same project.
- `MBR-R02` Membership role is a project-scoped role whose permission list contributes to the member's effective permissions.
- `MBR-R03` The is_admin flag on a membership grants all admin permissions in addition to member permissions; the project owner is implicitly admin.
- `MBR-R04` Superusers receive every admin and member permission on every project.
- `MBR-R05` Invitations are memberships without a bound user, carrying email, token, token_expires_at and invited_by metadata.
- `MBR-R06` Only project admins may add or remove members and manage roles.
- `MBR-R07` When a user account is cancelled, all their memberships are deleted and projects they own are blocked with a dedicated code.
- `MBR-R08` Editing a role's permission list recomputes role points across all user stories of the project.
- `MBR-R09` Memberships expose a user_order field for deterministic member listing.

**Stories:**
- `MBR-UC01` [P1] Admin invites a member by email (MBR-R05, MBR-R06)
  - Given a project admin, when inviting an email with a role, then a membership row exists without user and with an expiry token
- `MBR-UC02` [P1] Member permissions are computed from role plus flags (MBR-R02, MBR-R03, MBR-R04)
  - Given a member whose role allows modify_us, when editing a user story, then the request is allowed; an admin member can also delete_project-scoped actions
- `MBR-UC03` [P2] Admin changes a role's permissions (MBR-R08)
  - Given a role edit, when saved, then every user story of the project gets role points recalculated for the new computable roles
- `MBR-UC04` [P2] Departing user is removed from all projects (MBR-R07)
  - Given a user cancellation, when memberships are deleted, then owned projects show a blocked code

## userstories (USR) - User stories and their tasks with project-scoped statuses, role-based points, multi-view ordering and computed closure.
- **UserStory**: id, ref, project_id, milestone_id, owner_id, status_id, is_closed, subject, description, assigned_to_id, assigned_users, points, backlog_order, sprint_order, kanban_order, finish_date, swimlane_id, client_requirement, team_requirement, generated_from_issue_id, generated_from_task_id
- **Task**: id, ref, user_story_id, project_id, milestone_id, owner_id, status_id, subject, us_order, taskboard_order, finished_date, assigned_to_id, is_iocaine
- **RolePoints**: user_story_id, role_id, points_id
- **UserStoryStatus**: id, name, slug, order, is_closed, is_archived, wip_limit
- **Points**: id, name, value
- States UserStory: open -> closed -> open (is_closed flag plus finish_date set/cleared)
- States Task: open -> closed (derived from status.is_closed; finished_date recorded)
- `USR-R01` Every epic, user story, task and issue gets a ref from a single per-project sequence, unique across all four entity types within the project.
- `USR-R02` A user story defaults to the project's default user-story status and owner set to the creator when created.
- `USR-R03` Status, swimlane and milestone assigned to a user story must belong to the same project or the save is rejected.
- `USR-R04` A user story is closed when it has no tasks and its status is closed, or when every task's status is closed; otherwise it is open.
- `USR-R05` Closing a user story sets finish_date to now; reopening clears finish_date; the change cascades to recompute the milestone closed flag.
- `USR-R06` A task inherits the milestone of its parent user story on save and keeps it synchronized when the story moves sprint.
- `USR-R07` Ordering uses backlog_order when the story has no milestone, sprint_order inside a sprint and kanban_order per project-status-swimlane cell.
- `USR-R08` Moving a user story to a different status, swimlane, sprint or project resets its kanban/backlog/sprint order to the end of the target cell.
- `USR-R09` Bulk reordering rewrites the order field of every affected story sequentially inside one operation and reports updated orders to the client.
- `USR-R10` Each computable project role gets a RolePoints row per user story, initialized with the project default points; removing a role deletes its role points.
- `USR-R11` Total story points of a user story is the sum of non-null role point values, or null when all values are null.
- `USR-R12` A task gets a us_order within its user story and a taskboard_order within its status cell; is_iocaine marks externally sourced tasks.

**Stories:**
- `USR-UC01` [P1] Member creates a user story in the backlog (USR-R01, USR-R02, USR-R07)
  - Given a project, when a member creates a story, then it gets the next project ref, the default status and a backlog_order at the end
- `USR-UC02` [P1] Story closes automatically when all tasks close (USR-R04, USR-R05)
  - Given a story with two open tasks, when the last task closes, then the story is_closed becomes true and finish_date is set
- `USR-UC03` [P1] Member drags stories to reorder the backlog (USR-R09)
  - Given five stories in the backlog, when two are moved before another, then all affected backlog_order values are rewritten sequentially
- `USR-UC04` [P2] Member assigns story points per role (USR-R10, USR-R11)
  - Given a project with dev and qa roles, when points are set per role, then total points sums the non-null values
- `USR-UC05` [P2] Story moves from backlog to sprint carrying its tasks (USR-R06, USR-R07)
  - Given a story with tasks in the backlog, when moved to a sprint, then the story uses sprint_order and its tasks inherit the milestone

## sprints (SPR) - Sprints implemented as date-ranged milestones that group user stories, standalone tasks and issues with computed closure.
- **Milestone**: id, name, slug, project_id, owner_id, estimated_start, estimated_finish, closed, disponibility, order
- **SprintContent**: user_story_id, task_id, issue_id, milestone_id
- States Milestone: open -> closed -> open (closed flag recomputed from member entities)
- `SPR-R01` A sprint is a milestone with estimated_start and estimated_finish dates; the start must not be after the finish.
- `SPR-R02` Milestone name and slug are unique per project; slug is auto-generated from the name when absent.
- `SPR-R03` A sprint closes when at least one entity type is present and every user story, standalone task and issue assigned to it is closed.
- `SPR-R04` Reopening happens automatically when any assigned entity becomes open again.
- `SPR-R05` Bulk-moving user stories into a sprint rewrites sprint_order sequentially, sets the milestone on the stories and propagates the milestone to their tasks.
- `SPR-R06` Bulk-moving standalone tasks or issues into a sprint updates only their milestone field.
- `SPR-R07` Stories and tasks not assigned to any sprint live in the backlog and use backlog/us_order fields instead of sprint_order.
- `SPR-R08` Milestone statistics compute total and closed story points across member user stories, including per-day closed-point series.
- `SPR-R09` Milestone disponibility is a float field defaulting to zero representing planned availability.

**Stories:**
- `SPR-UC01` [P1] Member creates a two-week sprint (SPR-R01, SPR-R02)
  - Given a project, when creating a milestone with start before finish, then the sprint exists with a unique slug
  - Given start after finish, when saving, then validation fails
- `SPR-UC02` [P1] Sprint closes when all content is done (SPR-R03, SPR-R04)
  - Given a sprint with one open story, when the story closes, then sprint.closed becomes true; reopening the story reopens the sprint
- `SPR-UC03` [P1] Member bulk-moves stories into the sprint (SPR-R05, SPR-R07)
  - Given backlog stories, when moved into sprint S, then sprint_order is rewritten, milestone is set and tasks follow
- `SPR-UC04` [P2] Member reviews sprint points progress (SPR-R08)
  - Given a sprint with stories worth 8 points of which 5 are closed, when statistics are computed, then total_points is 8 and closed_points is 5

## issues (ISS) - Bug/issue tracking entities with project-scoped status, type, severity and priority taxonomies.
- **Issue**: id, ref, project_id, milestone_id, owner_id, status_id, type_id, severity_id, priority_id, subject, description, assigned_to_id, finished_date, client_requirement, team_requirement
- **IssueStatus**: id, name, slug, order, is_closed
- **IssueType**: id, name, order
- **Severity**: id, name, order
- **Priority**: id, name, order
- States Issue: open -> closed (derived: status.is_closed; finished_date recorded)
- `ISS-R01` An issue gets its ref from the shared per-project sequence like every other work entity.
- `ISS-R02` Unset status, type, severity and priority fall back to the project defaults at save time.
- `ISS-R03` An issue is closed purely by its status flag; there is no separate is_closed field.
- `ISS-R04` Issue status, like story and task statuses, is project-scoped and unique by name and slug per project.
- `ISS-R05` Severity and priority are ordered project-level taxonomies without closed semantics.
- `ISS-R06` Issue type is a project-level ordered taxonomy defaulting via the project default_issue_type.
- `ISS-R07` Issues can belong to a sprint milestone; milestone closure counts assigned issues.
- `ISS-R08` Issues support due dates through the shared due-date mixin and external reference arrays for importer traceability.
- `ISS-R09` finished_date records completion time when the issue reaches a closed status.

**Stories:**
- `ISS-UC01` [P1] Member files a bug with severity and priority (ISS-R01, ISS-R02)
  - Given a project, when creating an issue without explicit taxonomy, then project defaults apply and a project-unique ref is assigned
- `ISS-UC02` [P1] Issue closes via status change (ISS-R03, ISS-R09)
  - Given an open issue, when its status becomes a closed one, then is_closed reports true and finished_date is set
- `ISS-UC03` [P2] Member assigns an issue to a sprint (ISS-R07)
  - Given a sprint, when an issue is moved into it, then the issue counts toward sprint closure rules

## epics (EPC) - Epics that group user stories through an ordered relation, with project-scoped status and auto-assigned color.
- **Epic**: id, ref, project_id, owner_id, status_id, subject, description, color, epics_order, assigned_to_id, client_requirement, team_requirement
- **RelatedUserStory**: user_story_id, epic_id, order
- States Epic: open -> closed (derived from project epic status is_closed flag)
- `EPC-R01` An epic gets its ref from the shared per-project sequence and defaults to the project default epic status.
- `EPC-R02` Epic status is a project-scoped taxonomy unique by name and slug per project, ordered by an explicit order field.
- `EPC-R03` Each epic gets a randomly chosen predefined hex color when none is provided.
- `EPC-R04` Epics order themselves by epics_order, a timestamp-based big integer appended at creation.
- `EPC-R05` A user story can belong to many epics; the (user_story, epic) pair is unique and carries its own order.
- `EPC-R06` Bulk creation of epics from text lines assigns one subject per line and project defaults.
- `EPC-R07` Related user stories inside an epic are ordered through the relation's order field, rewritable in bulk.
- `EPC-R08` Epic closure derives from its status flag like other work entities; there is no stored is_closed.

**Stories:**
- `EPC-UC01` [P1] Member creates an epic and links stories (EPC-R01, EPC-R05)
  - Given a project, when creating an epic, then it gets a project ref, default status and random color; linking a story creates an ordered relation
- `EPC-UC02` [P1] Member bulk-creates epics from pasted lines (EPC-R06)
  - Given three lines of text, when bulk-created, then three epics exist with one subject each
- `EPC-UC03` [P2] Member reorders stories inside an epic (EPC-R07)
  - Given an epic with three stories, when order is patched in bulk, then the relation order fields are rewritten

## Non-functional
- `NF01` All entity refs are integers allocated from a per-project database sequence shared across epics, user stories, tasks and issues.
- `NF02` OCC-protected entities carry an integer version field; conflicting concurrent edits are rejected when the client version is stale.
- `NF03` All ordering fields are big integers defaulting to the current timestamp in microseconds or milliseconds, allowing append-at-end semantics.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit ac6755f on main; coverage is partial (projects, members, user stories, tasks, sprints, issues, epics).
- `A02` Sprints are milestones: the upstream model has no separate sprint entity; sprint semantics come from milestone date ranges and bulk-move endpoints.

## Constraints
- **team**: Taiga open-source maintainers (Kaleidos) plus the contributor community
- **deadline**: na: rolling open-source releases with no fixed delivery deadline
- **budget_monthly**: na: self-hosted Django application; cost is the app server, database and Celery broker
- **infra_allowed**: ['Django application served by gunicorn behind a reverse proxy', 'PostgreSQL database (psycopg2); MySQL supported through the Django ORM', 'Celery workers on an AMQP broker (RabbitMQ) with a Redis result backend', 'separate Angular frontend consuming the REST API']
- **infra_forbidden**: ['serverless-only deployment (long-running Django process and Celery workers required)', 'managed SaaS control plane (upstream is self-hosted first)']

## Technical plan
- **language**: Python 3 with Django 3.2 and Django REST Framework
- **db**: PostgreSQL via psycopg2; MySQL supported through the Django ORM
- **api**: DRF REST API under taiga/apps with routers per app
- **jobs**: Celery workers on an AMQP broker (RabbitMQ) with a Redis result backend
- **frontend**: separate Angular SPA (taiga-front) consuming the REST API
- **ordering**: big-integer timestamp ordering fields and a per-project ref sequence (NF01, NF03)
- `D01` One per-project integer sequence allocates refs shared by epics, user stories, tasks and issues
  - because: refs must be unique across all four entity types within a project and stable for external references (NF01, USR-R01)
  - rejected: per-entity-type sequences or UUID refs
  - accepted_loss: a single hot sequence row per project under heavy concurrent creation
  - revisit_when: ref allocation contention shows up in large projects or bulk imports
- `D02` List ordering uses timestamp-based big integers defaulting to now
  - because: append-at-end semantics need no reindexing of siblings on every move (NF03)
  - rejected: dense integer positions that shift on every reorder
  - accepted_loss: ordering depends on clock granularity and leaves gaps
  - revisit_when: sub-millisecond ordering precision or dense ranks become requirements
- `D03` Effective permissions are computed as the union of role, public and anonymous permission lists with is_admin override
  - because: one project serves members, authenticated non-members and anonymous visitors under a single model (PRJ-R03)
  - rejected: per-object ACL tables
  - accepted_loss: permissions are coarse-grained lists, not per-entity grants
  - revisit_when: per-entity or per-field permissions become necessary
- `D04` Sprints are milestones with date ranges plus bulk-move endpoints, not a separate entity
  - because: milestone semantics already cover grouping, closure rules and statistics (A02, SPR-R01, SPR-R03)
  - rejected: a dedicated sprint table duplicating milestone fields
  - accepted_loss: sprint-specific concerns must fit the milestone schema
  - revisit_when: sprint planning needs fields milestones cannot hold

## Data model
- **Project**: id, name, slug, description, logo, owner_id, is_private, anon_permissions, public_permissions, is_epics_activated, is_backlog_activated, is_kanban_activated, is_wiki_activated, is_issues_activated, is_contact_activated, default_epic_status_id, default_us_status_id, default_points_id, default_task_status_id, default_priority_id, default_severity_id, default_issue_status_id, default_issue_type_id, default_swimlane_id, creation_template_id, blocked_code, archived_code, total_milestones, total_story_points
  - project_id -> Membership (one-to-many)
  - project_id -> UserStory (one-to-many)
  - project_id -> Task (one-to-many)
  - project_id -> Milestone (one-to-many)
  - project_id -> Issue (one-to-many)
  - project_id -> Epic (one-to-many)
  - creation_template_id -> ProjectTemplate (many-to-one)
- **ProjectTemplate**: id, name, description
  - creation_template_id -> Project (one-to-many)
- **Membership**: id, user_id, project_id, role_id, is_admin, email, token, token_expires_at, invited_by_id, invitation_extra_text, user_order, created_at
  - project_id -> Project (many-to-one)
  - role_id -> Role (many-to-one)
- **Role**: id, name, slug, permissions, order, computable
  - role_id -> Membership (one-to-many)
  - role_id -> RolePoints (one-to-many)
- **UserStory**: id, ref, project_id, milestone_id, owner_id, status_id, is_closed, subject, description, assigned_to_id, assigned_users, points, backlog_order, sprint_order, kanban_order, finish_date, swimlane_id, client_requirement, team_requirement, generated_from_issue_id, generated_from_task_id
  - project_id -> Project (many-to-one)
  - milestone_id -> Milestone (many-to-one)
  - status_id -> UserStoryStatus (many-to-one)
  - user_story_id -> Task (one-to-many)
  - user_story_id -> RolePoints (one-to-many)
  - user_story_id -> SprintContent (one-to-many)
  - RelatedUserStory -> Epic (many-to-many)
- **Task**: id, ref, user_story_id, project_id, milestone_id, owner_id, status_id, subject, us_order, taskboard_order, finished_date, assigned_to_id, is_iocaine
  - user_story_id -> UserStory (many-to-one)
  - project_id -> Project (many-to-one)
  - milestone_id -> Milestone (many-to-one)
  - task_id -> SprintContent (one-to-many)
- **RolePoints**: user_story_id, role_id, points_id
  - user_story_id -> UserStory (many-to-one)
  - role_id -> Role (many-to-one)
  - points_id -> Points (many-to-one)
- **UserStoryStatus**: id, name, slug, order, is_closed, is_archived, wip_limit
  - status_id -> UserStory (one-to-many)
- **Points**: id, name, value
  - points_id -> RolePoints (one-to-many)
- **Milestone**: id, name, slug, project_id, owner_id, estimated_start, estimated_finish, closed, disponibility, order
  - project_id -> Project (many-to-one)
  - milestone_id -> UserStory (one-to-many)
  - milestone_id -> Task (one-to-many)
  - milestone_id -> Issue (one-to-many)
  - milestone_id -> SprintContent (one-to-many)
- **SprintContent**: user_story_id, task_id, issue_id, milestone_id
  - milestone_id -> Milestone (many-to-one)
  - user_story_id -> UserStory (many-to-one)
  - task_id -> Task (many-to-one)
  - issue_id -> Issue (many-to-one)
- **Issue**: id, ref, project_id, milestone_id, owner_id, status_id, type_id, severity_id, priority_id, subject, description, assigned_to_id, finished_date, client_requirement, team_requirement
  - project_id -> Project (many-to-one)
  - milestone_id -> Milestone (many-to-one)
  - status_id -> IssueStatus (many-to-one)
  - type_id -> IssueType (many-to-one)
  - severity_id -> Severity (many-to-one)
  - priority_id -> Priority (many-to-one)
  - issue_id -> SprintContent (one-to-many)
- **IssueStatus**: id, name, slug, order, is_closed
  - status_id -> Issue (one-to-many)
- **IssueType**: id, name, order
  - type_id -> Issue (one-to-many)
- **Severity**: id, name, order
  - severity_id -> Issue (one-to-many)
- **Priority**: id, name, order
  - priority_id -> Issue (one-to-many)
- **Epic**: id, ref, project_id, owner_id, status_id, subject, description, color, epics_order, assigned_to_id, client_requirement, team_requirement
  - project_id -> Project (many-to-one)
  - epic_id -> RelatedUserStory (one-to-many)
- **RelatedUserStory**: user_story_id, epic_id, order
  - epic_id -> Epic (many-to-one)
  - user_story_id -> UserStory (many-to-one)

## Contracts
- Contract `project-rest-api` [http] projects -> Angular frontend -> third-party API clients (PRJ-R01, PRJ-R03, PRJ-R04, PRJ-R06, MBR-R01, MBR-R02)
  - idempotency: entity refs come from the per-project sequence so retried creates cannot duplicate work items; ordering fields are append-at-end (NF01, NF03)
- Contract `work-tracking-api` [http] userstories -> Angular frontend (USR-R01, USR-R03, USR-R04, USR-R05, USR-R07, USR-R08, SPR-R05, ISS-R02, EPC-R05)
  - idempotency: bulk moves and reorders rewrite order fields sequentially in one operation and report updated orders to the client (USR-R09)
- Contract `totals-job` [job] projects -> projects (PRJ-R05, PRJ-R10, SPR-R08)
  - idempotency: the totals job recomputes cached counters from current entity state, so repeated runs converge (PRJ-R10)
  - on_failure: a failed run leaves previously cached counters in place until the next scheduled execution

---
Gate status: OK
