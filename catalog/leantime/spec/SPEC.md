# Spec (generated; do not edit)

**Lean project management where teams run strategy-to-execution projects with milestones, tickets, sprints, timesheets, idea boards and client workspaces.**  (size M)

**Users:** site_owner: Instance owner with full administrative rights across all projects; site_admin: Instance administrator managing users, roles, settings and all projects; manager: Manager-level user who sees all projects and can delete projects company-wide; editor: User with editor capabilities who creates and edits tickets, timesheets and project content; commenter: User limited to commenting on tickets and ideas; readonly: User with read-only access to assigned projects; client_user: External client contact linked to a client organization and its projects

**Scope:** project lifecycle, types, hierarchy, visibility settings, budgets and duplication; ticket and milestone lifecycle, statuses, priorities, estimates, dependencies and sprint assignment; sprint date ranges and current/upcoming resolution per project; timesheet timers, manual entries, kinds, invoicing flags and access rules; idea boards with staged items, sorting and fail-closed authorization; global role ladder, project membership roles, clients and client users

**Out of scope:** authentication flows, sessions, OAuth/OIDC/LDAP/SAML login and two-factor details; comments domain rules, notifications delivery, calendar, files, wiki and blueprints canvases; reports engine, dashboard widgets, search providers and CSV import/export; plugins, marketplace, API token management and audit log internals

## projects (PRJ) - Project lifecycle, container hierarchy, visibility settings, budgets, members and duplication.
- **Project**: id, name, details, clientId, type, parent, state, start, end, hourBudget, dollarBudget, psettings, sortIndex, progress
- **ProjectMember**: userId, projectId, projectRole
- States Project: open -> closed -> open | open -> archived | closed -> archived
- `PRJ-R01` A project may only be nested under a parent whose type is program or strategy; nesting under a regular project is refused.
- `PRJ-R02` Project state is open, closed or archived (-1); only a write that transitions into archived from another state fires the archived event.
- `PRJ-R03` Project creation requires the global projects.create capability and stores type project with psettings defaulting to restricted.
- `PRJ-R04` Deleting a project requires the global projects.delete capability, available to manager level and above, and removes all user-project relations.
- `PRJ-R05` Project visibility psettings is all, clients or restricted; restricted shows only directly assigned members while all and clients widen access to every user or the client's users.
- `PRJ-R06` Each project member carries a projectRole stored in the user-project relation; members without a projectRole are skipped on save.
- `PRJ-R07` Duplicating a project copies tickets, milestones, goals and members, remapping milestone and parent references through an id map so copies reference copies.
- `PRJ-R08` Project dates are submitted in the user's timezone and stored in UTC, with start at beginning of day and end at end of day.
- `PRJ-R09` A project may carry hourBudget and dollarBudget values used for budget tracking against logged time.
- `PRJ-R10` Editing a project requires the global projects.edit capability and rejects edits that would create a cyclic parent relationship.
- `PRJ-R11` A user assigned to a project resolves a per-project role from their relation; the role may be inherited or an assignable project role, never an admin or owner role.
- `PRJ-R12` Project types include project, program and strategy; only container types may act as parents in the hierarchy.

**Stories:**
- `PRJ-UC01` [P1] Manager creates a project under a program (PRJ-R01, PRJ-R03, PRJ-R08, PRJ-R12)
  - Given a program project, when a manager creates a project with parent set to it, then the project is created nested under the program
  - Given a regular project as parent, when creation is attempted, then the parent is ignored and the project becomes top-level
  - Given user-local start and end dates, when the project is stored, then they are persisted in UTC
- `PRJ-UC02` [P1] Manager assigns members with per-project roles (PRJ-R05, PRJ-R06, PRJ-R11)
  - Given a restricted project, when a member without relation is added, then they cannot see it until assigned
  - Given psettings all, when any user lists projects, then the project is visible without direct assignment
  - Given a member entry without projectRole, when the project is saved, then that entry is skipped
- `PRJ-UC03` [P1] Editor duplicates a project for a new client (PRJ-R07, PRJ-R03)
  - Given an existing project with tickets and milestones, when it is duplicated, then copies of tickets point at copied milestones via the id map
  - Given assignSameUsers enabled, when duplication runs, then members are copied with their project roles
- `PRJ-UC04` [P2] Manager archives and deletes a finished project (PRJ-R02, PRJ-R04, PRJ-R10)
  - Given an open project, when its state is set to archived, then the archived event fires once
  - Given an already archived project re-saved, when edited again, then no duplicate archived event fires
  - Given a manager, when deleting the project, then the project and all user relations are removed
- `PRJ-UC05` [P3] Editor edits project settings without creating a cycle (PRJ-R10, PRJ-R12)
  - Given project A under program P, when an edit sets A's parent to a descendant of A, then the cyclic parent is rejected
  - Given the edit omits type, when saved, then the previous project type is preserved

## tickets (TKT) - Tickets and milestones lifecycle, statuses, estimates, dependencies, sprint assignment and project moves.
- **Ticket**: id, headline, type, description, projectId, editorId, userId, priority, status, date, dateToFinish, timeToFinish, storypoints, planHours, hourRemaining, sprint, milestoneid, dependingTicketId, tags, collaborators, sortIndex, acceptanceCriteria, outcomeImpact, editFrom, editTo, parentHeadline
- **TicketStatusLabel**: id, projectId, name, statusType, kanbanCol, sortKey
- States Ticket: new -> in_progress -> done | any -> archived
- `TKT-R01` Tickets and milestones share one table distinguished by type; milestone is a type value alongside task, subtask, story and bug.
- `TKT-R02` Creating a ticket requires tickets.create capability in the target project combined with access to that project.
- `TKT-R03` A new ticket defaults to the project's NEW-type status; unknown status strings are rejected instead of silently becoming done.
- `TKT-R04` An empty headline rejects ticket creation with an error and stores nothing.
- `TKT-R05` Each project defines status labels mapping numeric status ids to statusType NEW, INPROGRESS or DONE, which drive kanban columns and done filtering.
- `TKT-R06` A ticket may carry storypoints, planHours, hourRemaining and an effort label; priority is one of five ordered levels from Critical to Lowest.
- `TKT-R07` A ticket may link a dependingTicketId parent, a milestoneid milestone and a sprint id within the same project scope.
- `TKT-R08` markTicketDone resolves the project's first DONE-type status and patches to it; markTicketReopen resolves the first NEW-type status; both require tickets.edit in the ticket's project.
- `TKT-R09` The JSON-RPC patch entry point rejects unknown fields, lists them as ignoredFields, and in strict mode fails the whole patch when any field is unknown.
- `TKT-R10` Tickets can be filtered and grouped by status type, milestone, sprint, assignee, priority and dependency, with done tickets excludable via NOT_DONE.
- `TKT-R11` Moving a ticket to another project requires tickets.edit in both the source and the target project.
- `TKT-R12` Subtasks are tickets whose parent chain resolves through dependingTicketId; descendants report the root ancestor as their effective parent.
- `TKT-R13` Deleting a ticket requires tickets.delete in its project; subtasks and related records are handled by the repository delete.
- `TKT-R14` Collaborators and assignees added to a ticket must be users who can see the ticket's project.

**Stories:**
- `TKT-UC01` [P1] Editor creates a ticket in a project (TKT-R02, TKT-R03, TKT-R04, TKT-R14)
  - Given an editor assigned to the project, when they create a ticket with a headline, then it is stored with the project's default NEW status
  - Given an empty headline, when creation is attempted, then an error is returned and nothing is stored
  - Given a collaborator without project access, when added, then they are filtered out
- `TKT-UC02` [P1] Editor moves a ticket across kanban statuses (TKT-R05, TKT-R08, TKT-R09)
  - Given a ticket in NEW status, when markTicketDone runs, then its status becomes the project's first DONE-type status
  - Given a done ticket, when markTicketReopen runs, then its status becomes the first NEW-type status
  - Given a patch with an unknown field, when submitted non-strict, then the field is ignored and listed; strict mode rejects the patch
- `TKT-UC03` [P1] Editor plans a ticket with estimate and milestone (TKT-R06, TKT-R07, TKT-R12)
  - Given a ticket, when storypoints, planHours and hourRemaining are set, then they are stored for progress computation
  - Given a milestone and sprint in the same project, when linked, then milestoneid and sprint are stored on the ticket
  - Given a subtask chain, when parents are resolved, then the root ancestor is reported as the effective parent
- `TKT-UC04` [P2] Editor moves a ticket to another project (TKT-R11, TKT-R02)
  - Given edit rights on both projects, when the ticket moves, then its projectId changes and history records the move
  - Given edit rights only on the source, when the move is attempted, then it is refused
- `TKT-UC05` [P2] Editor filters the board by status type and milestone (TKT-R10, TKT-R05)
  - Given a project with custom status labels, when filtering by NOT_DONE, then only tickets whose statusType is not DONE are returned
  - Given a milestone filter, when applied, then only tickets linked to those milestone ids are returned

## sprints (SPR) - Sprint entities as dated iterations per project and their resolution as current or upcoming.
- **Sprint**: id, name, projectId, startDate, endDate, modified
- States Sprint: upcoming -> active -> finished
- `SPR-R01` A sprint belongs to exactly one project and carries a name, startDate and endDate.
- `SPR-R02` The current sprint of a project is the sprint whose startDate is before now and endDate is after now, earliest start first.
- `SPR-R03` The upcoming sprint of a project is the sprint with the nearest future startDate.
- `SPR-R04` Future sprints are listed by descending startDate and filtered to those whose endDate is still in the future.
- `SPR-R05` Tickets reference their sprint by sprint id stored on the ticket; sprint membership is a ticket field, not a join table.
- `SPR-R06` Creating, editing or deleting sprints requires editor-level capability within the sprint's project.

**Stories:**
- `SPR-UC01` [P1] Editor plans sprints for a project (SPR-R01, SPR-R06)
  - Given an editor, when they create a sprint with name and date range, then it is stored against the project
  - Given a readonly user, when they try to create a sprint, then it is refused
- `SPR-UC02` [P1] System resolves the current sprint for planning views (SPR-R02, SPR-R03, SPR-R04)
  - Given sprints past, current and future, when the current sprint is requested, then the one spanning now is returned
  - Given no sprint spans now, when requested, then the result is empty and the upcoming sprint is the nearest future start
  - Given ended sprints, when listing future sprints, then only those with endDate after now appear
- `SPR-UC03` [P2] Editor assigns tickets to a sprint (SPR-R05, SPR-R06)
  - Given a ticket, when sprint is set to a sprint id of the same project, then the ticket reports that sprint
  - Given a sprint of another project, when assigned, then the reference is rejected by project scoping

## timesheets (TSH) - Punch-clock timers, manual time entries, kinds, invoicing flags and timesheet access rules.
- **Timesheet**: id, userId, ticketId, workDate, kind, hours, invEmpl, invComp, paid
- **PunchClock**: id, userId, punchIn
- States PunchClock: running -> booked | discarded
- `TSH-R01` Timesheet kinds are exactly GENERAL_BILLABLE, GENERAL_NOT_BILLABLE, PROJECTMANAGEMENT, DEVELOPMENT, BUGFIXING_NOT_BILLABLE and TESTING.
- `TSH-R02` Reading another user's timesheet requires timesheets.manage; reading your own requires timesheets.view.
- `TSH-R03` Logging or editing time on a ticket requires timesheets.create and view access to the ticket's real project; non-manage users can only book for themselves.
- `TSH-R04` punchIn creates a running timer row for the session user on a ticket; punchOut computes hours as elapsed seconds divided by 3600 rounded to 2 decimals.
- `TSH-R05` punchOut deletes the timer and accumulates the hours onto the user's existing entry for the same ticket, work date and kind inside a transaction; entries under 1 minute book nothing.
- `TSH-R06` Timesheet entries are unique per user, ticket, work date and kind; writing an existing combination accumulates hours instead of duplicating.
- `TSH-R07` The work date of a punch-out entry is derived from the punch-in timestamp converted to the user's timezone start of day.
- `TSH-R08` Timesheet entries may carry invoice flags invEmpl, invComp and paid plus an hourly rate used for invoicing and reporting.
- `TSH-R09` Updating another user's timesheet requires timesheets.manage; without it only the owner's entries can be changed.
- `TSH-R10` Deleting a timesheet entry requires timesheets.delete for own entries or timesheets.manage for others' entries.
- `TSH-R11` Weekly timesheet views aggregate a user's entries per project and ticket over a date range.
- `TSH-R12` A ticket's plan hours come from the ticket's planHours field and booked hours come from the sum of its timesheet entries.

**Stories:**
- `TSH-UC01` [P1] Editor clocks time on a ticket with the timer (TSH-R04, TSH-R05, TSH-R07)
  - Given an editor with access to the ticket's project, when they punch in and later punch out, then a timesheet entry is created for the elapsed hours
  - Given a session shorter than 1 minute, when punch out runs, then no hours are booked
  - Given an existing entry for the same day and kind, when punch out runs, then hours accumulate onto it inside a transaction
- `TSH-UC02` [P1] Editor logs time manually against a ticket (TSH-R01, TSH-R03, TSH-R06)
  - Given an editor, when they log 2 hours of DEVELOPMENT on a ticket, then an entry is stored with that kind
  - Given an existing entry for the same user, ticket, date and kind, when hours are upserted, then they accumulate rather than duplicate
  - Given a user without access to the ticket's project, when logging, then it is refused
- `TSH-UC03` [P2] Manager reviews and edits another user's timesheet (TSH-R02, TSH-R09, TSH-R10)
  - Given a manager with timesheets.manage, when they edit another user's entry, then the update is allowed
  - Given an editor without manage, when they try to edit another user's entry, then it is refused
  - Given a user deleting their own entry, when timesheets.delete is held, then it is removed
- `TSH-UC04` [P2] Manager marks entries for invoicing (TSH-R08, TSH-R12)
  - Given timesheet entries, when invEmpl, invComp and paid flags are set, then they are stored for invoice generation
  - Given a ticket with planHours, when booked hours are summed, then the remaining estimate derives from entries
- `TSH-UC05` [P3] User discards a running timer without booking (TSH-R04, TSH-R05)
  - Given a running punch clock on a ticket, when discard is called, then the timer row is removed and no hours are booked

## ideas (IDA) - Idea boards and staged idea items sharing the canvas tables with fail-closed project authorization.
- **IdeaBoard**: id, title, projectId, author, type
- **IdeaItem**: id, canvasId, box, author, description, status, assumptions, data, conclusion, sortindex, milestoneId, tags
- States IdeaItem: idea -> research -> prototype -> validation -> implemented | deferred
- `IDA-R01` Idea boards are canvas records of type idea belonging to a project, with a title and author.
- `IDA-R02` Idea items live in the shared canvas item table keyed by canvasId and box; every read and write must resolve the real project through the board's canvas type.
- `IDA-R03` Creating an idea item authorizes ideas.create against the project resolved from the canvasId, never the caller-supplied project id, and fails closed when the canvas is not an idea board.
- `IDA-R04` Updating an idea item authorizes ideas.edit against the existing item's real project before writing, and relocating the item to another board additionally requires edit on the target board's project.
- `IDA-R05` Idea item ids that are not plain integers or strings are rejected before any lookup to avoid coercion to id 1.
- `IDA-R06` Idea items carry a sortindex within their board and can be reordered by submitting a sorting array.
- `IDA-R07` An idea item may link a milestoneId referencing a ticket of type milestone and counts its comments through the comment module.
- `IDA-R08` Deleting an idea board removes its items only after verifying the board is of type idea, protecting other canvas families sharing the tables.
- `IDA-R09` Idea stages are idea, research, prototype, validation, implemented and deferred, each mapped to a status label and color.

**Stories:**
- `IDA-UC01` [P1] Editor creates an idea board and adds ideas (IDA-R01, IDA-R03, IDA-R09)
  - Given an editor, when they create an idea board for a project, then a canvas of type idea is stored with their authorship
  - Given the board, when they add an idea item, then it is created with status idea on that board's project
  - Given a canvasId that is not an idea board, when creating an item, then the call fails closed
- `IDA-UC02` [P1] Editor moves an idea through stages and reorders the board (IDA-R04, IDA-R06, IDA-R09)
  - Given an idea item, when its status changes to research, then the stage is stored and labeled accordingly
  - Given a sorting payload, when reorder runs, then sortindex values update for the listed items
  - Given edit rights only on project A, when editing an item of project B, then it is refused
- `IDA-UC03` [P2] Editor relocates an idea to another board (IDA-R04, IDA-R02)
  - Given edit rights on both projects, when the item's canvasId changes to another idea board, then the relocation succeeds
  - Given edit rights only on the source project, when relocating, then it is refused
  - Given a target canvas that is not an idea board, when relocating, then it fails closed
- `IDA-UC04` [P2] Editor deletes an idea board (IDA-R08, IDA-R01)
  - Given an idea board with items, when deleted, then the board and its items are removed
  - Given an id belonging to another canvas family, when delete is attempted, then the type guard prevents deleting foreign items

## users (USR) - Global role ladder, project membership roles, client organizations and client users.
- **User**: id, firstname, lastname, username, email, role, clientId, status, profileId
- **Client**: id, name, street, zip, city, state, country, phone, internet, email
- **ProjectRelation**: userId, projectId, projectRole
- States User: active -> disabled
- `USR-R01` Global roles form a fixed ladder readonly, commenter, editor, manager, admin, owner where each level includes the capabilities of the levels below.
- `USR-R02` Project membership is stored as a user-project relation carrying a projectRole; only assignable project roles may be stored, never admin or owner roles.
- `USR-R03` Roles at manager level and above see all projects without requiring direct assignment.
- `USR-R04` A user's effective project access combines their global role capability, their project relation role and the project's psettings visibility.
- `USR-R05` A client is an organization record with contact fields that groups projects via project.clientId and users via user.clientId.
- `USR-R06` Client users are users whose clientId points at a client; removing a user from a client clears their clientId.
- `USR-R07` Deleting a client is refused or cascades only after checking whether the client still has projects; projects keep their own lifecycle.
- `USR-R08` Only active users (status a) receive project notifications and can be assigned work.
- `USR-R09` Custom roles may be defined per installation and are resolved into the same capability checks as built-in roles.
- `USR-R10` Adding a user to a project dispatches member-added events only for members whose projectRole was actually saved.

**Stories:**
- `USR-UC01` [P1] Admin creates a client and links users and projects (USR-R05, USR-R06)
  - Given an admin, when they create a client with contact details, then the client record is stored
  - Given a user, when their clientId is set to the client, then they become a client user of that client
  - Given a project with clientId set, when listing client projects, then the project appears under the client
- `USR-UC02` [P1] Manager assigns a user to a project with a project role (USR-R02, USR-R04, USR-R10)
  - Given a project, when a manager assigns a user with an assignable projectRole, then the relation is stored and events fire for saved members only
  - Given an admin-level role value, when assigned as projectRole, then it is rejected as not assignable
  - Given the project's psettings is restricted, when an unassigned user queries it, then it is invisible to them
- `USR-UC03` [P1] System resolves what a user can see across projects (USR-R01, USR-R03, USR-R04)
  - Given a manager, when listing projects, then all projects are visible without assignment
  - Given an editor assigned to one restricted project, when listing, then only accessible projects appear
  - Given a project with psettings all, when an unassigned editor queries, then it is visible through the widened setting
- `USR-UC04` [P2] Admin deactivates a user (USR-R08, USR-R06)
  - Given an active user, when their status is set inactive, then they stop receiving notifications and new assignments
  - Given a client user removed from the client, when clientId is cleared, then they lose client-scoped visibility

## Non-functional
- `NF01` Timestamps are stored in UTC while user-facing dates are interpreted in the user's timezone and converted at the boundary.
- `NF02` Ticket status is resolved through per-project status labels that classify each numeric status into NEW, INPROGRESS or DONE types.
- `NF03` Shared canvas tables are keyed by canvasId plus item box, so every canvas-family read and write must resolve the owning project from the canvas type and fail closed.
- `NF04` Authorization combines a global role capability check with project-scoped membership and per-project visibility settings.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream leantime/leantime at commit f2d67fc1c2c4a4077b79b1c9c5159e4de3d26e97 on the master branch.
- `A02` Coverage targets domain services, repositories and permission checks for projects, tickets, sprints, timesheets, ideas and users/clients; controllers, templates and the JSON-RPC transport are out of scope.
- `A03` Status labels are per-project customizable; the seed defaults map ids 3,1,4,2,0,-1 to new, blocked, in progress, waiting, done and archived.
- `A04` Assumed the punch clock tracks one running timer per user per ticket; concurrent timers across different tickets were not fully verified.

## Constraints
- **team**: na: upstream leantime/leantime maintained by a small core team; no fixed delivery team
- **deadline**: na: no fixed deadline; rolling releases from master
- **budget_monthly**: na: no budget; AGPL-3.0 self-hosted application
- **infra_allowed**: ['MySQL 8 or MariaDB 10.6+', 'Redis', 'S3-compatible file storage', 'SMTP mail', 'optional LDAP/OIDC/SAML providers']
- **infra_forbidden**: ['shared-schema multi-tenancy', 'databases without transaction support']

## Technical plan
- **backend**: PHP 8.2+ on Laravel 12 with custom Leantime\Core bootstrap and ~42 domain modules under app/Domain
- **data_access**: Core/Db repository layer (raw SQL + query builder) over zp_-prefixed tables; models are plain data structures
- **database**: MySQL 8 / MariaDB 10.6+ primary store
- **api**: JSON-RPC surface leantime.rpc.{domain}.{service}.{method} exposing domain service methods
- **frontend**: server-rendered Blade plus legacy tpl.php templates, HTMX partials and jQuery/Bootstrap JS
- **jobs_events**: Laravel queue jobs and a string-based event dispatcher (DispatchesEvents trait)
- `D01` Business logic lives in domain services and repositories; the same service methods are exposed as the JSON-RPC API
  - because: one implementation serves both the UI and API clients, keeping rules single-sourced (A02 focus on service-level behavior)
  - rejected: separate API controllers duplicating service logic
  - accepted_loss: any public service method is callable via RPC; the @api annotation is not enforced
  - revisit_when: upstream enforces explicit API allow-lists
- `D02` Canvas-family data shares zp_canvas/zp_canvas_items tables keyed by canvasId and box, and every access resolves the owning project from the canvas type and fails closed
  - because: a bare-id read could land on a foreign canvas type or project (NF03, IDA-R02, IDA-R03, IDA-R04)
  - rejected: per-canvas-type tables or trusting the caller-supplied project id
  - accepted_loss: every canvas read/write pays an extra resolution and authorization step
  - revisit_when: canvas types move to dedicated tables
- `D03` Effective access combines a global role capability, the user-project relation role and the project psettings visibility
  - because: authorization must hold for manager-level bypass, client users and restricted projects alike (NF04, USR-R01, USR-R04, PRJ-R05)
  - rejected: a single global permission check or UI-only filtering
  - accepted_loss: permission resolution is computed per request across three sources
  - revisit_when: a centralized policy engine replaces the layered checks
- `D04` Timestamps are stored in UTC while user-facing dates are interpreted in the user's timezone at the boundary
  - because: project dates, punch-out work dates and sprint windows must render consistently per user (NF01, PRJ-R08, TSH-R07)
  - rejected: storing user-local times or a single display timezone
  - accepted_loss: every date boundary needs explicit timezone conversion
  - revisit_when: upstream adopts a single canonical timezone model
- `D05` Timesheet entries are unique per user, ticket, work date and kind; writes accumulate hours instead of duplicating rows
  - because: punch-out and manual edits of the same slot must merge deterministically (TSH-R06, TSH-R05)
  - rejected: one row per punch event or allowing duplicate entries
  - accepted_loss: historical per-event detail is not retained, only accumulated hours
  - revisit_when: audit requirements demand per-event timesheet rows

## Data model
- **IdeaBoard**: id, title, projectId, author, type
  - projectId -> Project (many-to-one)
  - canvasId -> IdeaItem (one-to-many)
- **IdeaItem**: id, canvasId, box, author, description, status, assumptions, data, conclusion, sortindex, milestoneId, tags
  - canvasId -> IdeaBoard (many-to-one)
  - milestoneId -> Ticket (many-to-one)
- **Project**: id, name, details, clientId, type, parent, state, start, end, hourBudget, dollarBudget, psettings, sortIndex, progress
  - parent -> Project (many-to-one)
  - parent -> Project (one-to-many)
  - clientId -> Client (many-to-one)
  - projectId -> ProjectMember (one-to-many)
  - projectId -> ProjectRelation (one-to-many)
  - projectId -> Ticket (one-to-many)
  - projectId -> Sprint (one-to-many)
  - projectId -> IdeaBoard (one-to-many)
- **ProjectMember**: userId, projectId, projectRole
  - projectId -> Project (many-to-one)
  - userId -> User (many-to-one)
- **Sprint**: id, name, projectId, startDate, endDate, modified
  - projectId -> Project (many-to-one)
  - sprint -> Ticket (one-to-many)
- **Ticket**: id, headline, type, description, projectId, editorId, userId, priority, status, date, dateToFinish, timeToFinish, storypoints, planHours, hourRemaining, sprint, milestoneid, dependingTicketId, tags, collaborators, sortIndex, acceptanceCriteria, outcomeImpact, editFrom, editTo, parentHeadline
  - projectId -> Project (many-to-one)
  - dependingTicketId -> Ticket (many-to-one)
  - dependingTicketId -> Ticket (one-to-many)
  - sprint -> Sprint (many-to-one)
  - status -> TicketStatusLabel (many-to-one)
  - ticketId -> Timesheet (one-to-many)
  - milestoneId -> IdeaItem (one-to-many)
- **TicketStatusLabel**: id, projectId, name, statusType, kanbanCol, sortKey
  - projectId -> Project (many-to-one)
- **Timesheet**: id, userId, ticketId, workDate, kind, hours, invEmpl, invComp, paid
  - userId -> User (many-to-one)
  - ticketId -> Ticket (many-to-one)
- **PunchClock**: id, userId, punchIn
  - userId -> User (many-to-one)
- **User**: id, firstname, lastname, username, email, role, clientId, status, profileId
  - clientId -> Client (many-to-one)
  - project_relation -> Project (many-to-many)
  - userId -> ProjectMember (one-to-many)
  - userId -> ProjectRelation (one-to-many)
  - userId -> Timesheet (one-to-many)
  - userId -> PunchClock (one-to-many)
- **Client**: id, name, street, zip, city, state, country, phone, internet, email
  - clientId -> Project (one-to-many)
  - clientId -> User (one-to-many)
- **ProjectRelation**: userId, projectId, projectRole
  - projectId -> Project (many-to-one)
  - userId -> User (many-to-one)

## Contracts
- Contract `json_rpc_api` [http] api_clients -> projects -> tickets -> sprints -> timesheets -> ideas -> users (TKT-R09, TKT-R02, SPR-R06, TSH-R03, IDA-R03, USR-R02)
  - idempotency: service methods are invoked per call; writes upsert where the repository defines accumulation, e.g. timesheet slots (TSH-R06)
- Contract `domain_events` [event] ['projects', 'tickets', 'sprints', 'timesheets', 'ideas', 'users'] -> event_listeners (USR-R10, PRJ-R02, TKT-R08)
  - idempotency: events are string-named and dispatched once per triggering action, e.g. member-added only for saved roles (USR-R10)
  - on_failure: listener failures are logged and do not roll back the triggering write; archive fires only on transition into archived (PRJ-R02)
- Contract `project_duplication` [job] projects -> tickets -> projects (PRJ-R07)
  - idempotency: duplicating a project copies tickets, milestones, goals and members with milestone and parent references remapped through an id map (PRJ-R07)
  - on_failure: na: duplication runs synchronously inside the service call; failures surface as errors to the caller

---
Gate status: OK
