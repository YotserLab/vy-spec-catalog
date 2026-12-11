# Spec (generated; do not edit)

**For teams running internal support, Trudesk is a self-hosted helpdesk where customers raise tickets into groups and agents triage them via statuses, priorities, tags, notes and attachments.**  (size M)

**Users:** requester: End user who creates tickets in public groups and follows replies; agent: Support user, moderator or admin who works tickets (status, assignee, comments, notes); admin: Administrator managing users, roles, groups, departments, taxonomy and settings; api_client: Programmatic consumer of the REST API authenticated by token or JWT

**Scope:** Ticket creation via UI, public form or API with subject, issue, group, type, priority, tags; Configurable ticket statuses, types, priorities and tags seeded at install; Groups, departments and teams defining which tickets each user can see; Comments, internal notes, attachments, subscribers and append-only history per ticket; Role-based permission grants checked per action on the server; Soft delete/restore of tickets, admin-only; In-app notifications, notice banners and new-ticket emails to group recipients; Overdue detection driven by status slatimer flag and priority overdueIn minutes; REST API v1 (session or accesstoken header) and v2 (JWT)

**Out of scope:** Real-time chat internals (conversations/messages exist but are out of extracted scope); LDAP/SSO provider details and plugin marketplace internals; Elasticsearch indexing pipeline internals; Mobile app specifics and reporting chart rendering; Multi-currency billing (none exists)

## tickets (TKT) - A ticket is the core work item - it carries owner, group, type, status, priority, tags, discussion threads and an append-only history.
- **Ticket**: uid, owner, group, assignee, type, status, priority, tags, subject, issue, dueDate, closedDate, deleted, comments, notes, attachments, history, subscribers, date, updated
- **Comment**: owner, date, comment, deleted
- **InternalNote**: owner, date, note, deleted
- **Attachment**: owner, name, date, path, type
- **HistoryEntry**: action, date, owner, description
- **Counter**: _id, next
- `TKT-R01` Every new ticket receives a unique sequential uid from an atomic counter increment; uid is required, unique and used in public ticket URLs.
- `TKT-R02` A ticket requires owner, group, type, status, priority, subject and issue; API creation defaults the status to the first status by order when omitted.
- `TKT-R03` API creation sets owner to the request user unless an owner is supplied, sanitizes subject and issue HTML, renders the issue from Markdown, seeds history with ticket:created and makes the creator the first subscriber.
- `TKT-R04` Every mutation (status, assignee, type, priority, group, due date, subject, issue, comment, note, attachment add or remove) appends a HistoryEntry recording actor, action and description.
- `TKT-R05` setStatus sets closedDate to now when the target status isResolved and clears it otherwise, recording the status name in history.
- `TKT-R06` setAssignee rejects a user whose role grants neither tickets:update nor agent:*; clearing the assignee is always allowed.
- `TKT-R07` Assigning an assignee through the UI flow also adds that user as a subscriber so they receive ticket updates.
- `TKT-R08` addSubscriber is idempotent per user; subscriber lists are deduplicated.
- `TKT-R09` All list queries exclude tickets with deleted=true; deletion is a soft flag set by softDelete, never a hard removal.
- `TKT-R10` Only admins can list deleted tickets and restore them; restore clears the deleted flag.
- `TKT-R11` API responses strip the notes array for callers lacking the tickets:notes permission.
- `TKT-R12` A ticket is overdue when it is not deleted, its status has slatimer=true and (updated or date) plus the priority overdueIn minutes is in the past.
- `TKT-R13` Public ticket submission, when enabled by setting, creates a user with a random 6-character password, a public group named after the submitter email and a ticket using configured default type, status and first priority; the plain password is returned once.
- `TKT-R14` Comments and internal notes are edited or removed by embedded id; unknown ids are rejected and removal deletes the entry while recording history.
- `TKT-R15` Attachments are embedded subdocuments with owner, sanitized name, date, type and storage path; removing one records history with the attachment name.

**Stories:**
- `TKT-UC01` [P1] Requester creates a ticket through the public form or API and it lands in their group with the default status. (TKT-R01, TKT-R02, TKT-R03, TKT-R13)
  - Given public tickets enabled, when a visitor submits fullname, email, subject and issue, then a user, a public group and a ticket are created and the plain password is returned once
  - Given an authenticated user, when they POST a ticket with subject and issue, then the ticket gets the next sequential uid, status order 0 and the creator as owner and subscriber
- `TKT-UC02` [P1] Agent triages a ticket by changing status, assigning it and adding comments, notes and attachments. (TKT-R04, TKT-R05, TKT-R06, TKT-R07, TKT-R14, TKT-R15)
  - Given an open ticket, when an agent sets status to a resolved one, then closedDate is stamped and a history entry records the new status name
  - Given a ticket, when an agent assigns a support-role user, then that user becomes assignee and subscriber and history records the assignment
- `TKT-UC03` [P1] Ticket moves between statuses repeatedly during its life. (TKT-R05)
  - Given a resolved ticket, when an agent reopens it to a non-resolved status, then closedDate is cleared
- `TKT-UC04` [P2] Admin reviews and restores soft-deleted tickets. (TKT-R09, TKT-R10)
  - Given a deleted ticket, when an admin restores it, then it reappears in listings; a non-admin cannot list deleted tickets
- `TKT-UC05` [P2] API client lists and filters tickets by group, status, tag or type. (TKT-R09, TKT-R02)
  - Given tickets in several groups, when the client queries by group id and status, then only non-deleted matching tickets are returned
- `TKT-UC06` [P3] Ops reviews overdue tickets for SLA reporting. (TKT-R12)
  - Given a ticket untouched for longer than its priority overdueIn minutes in a slatimer status, when overdue is computed, then the ticket is included

## taxonomy (TAX) - Configurable lookup data - statuses, types, priorities and tags - that gives tickets their workflow shape.
- **TicketStatus**: name, uid, order, htmlColor, isResolved, isLocked, slatimer
- **TicketType**: name, priorities
- **TicketPriority**: name, overdueIn, htmlColor, default
- **Tag**: name, normalized
- `TAX-R01` Install seeds four locked statuses - New (order 0), Open (order 1), Pending (order 2) and Closed (order 3, isResolved) - each with a sequential uid from the status counter.
- `TAX-R02` Status listings are sorted by order; reordering rewrites each status order index from the submitted id list.
- `TAX-R03` A status flagged isResolved resolves tickets on transition; slatimer includes the status in overdue computation; isLocked blocks deletion.
- `TAX-R04` Deleting a status first reassigns every ticket to a supplied newStatusId, then removes the status unless it is locked.
- `TAX-R05` Ticket types have unique sanitized names and hold an ordered list of allowed priorities; adding or removing a priority mutates that list.
- `TAX-R06` Deleting a type is refused while it is the configured mailer default type; otherwise all tickets are reassigned to newTypeId before removal.
- `TAX-R07` Priorities carry overdueIn minutes (default 2880 = 48 hours), a color and a default flag.
- `TAX-R08` Deleting a priority reassigns all tickets to newPriority first and is refused for the default priority.
- `TAX-R09` Tags have unique sanitized names plus a normalized lowercase copy used for sorting and lookup; tag listings sort by normalized.
- `TAX-R10` Create, update, delete and reorder of statuses, types, priorities and tags are admin-only operations.
- `TAX-R11` Status updates may change name, color, isResolved and slatimer; order changes only happen through the dedicated order endpoint.
- `TAX-R12` Status uid values come from the same atomic counter mechanism as tickets, under the 'status' counter key.

**Stories:**
- `TAX-UC01` [P1] Admin customizes the workflow by renaming statuses, toggling resolved/SLA flags and reordering them. (TAX-R02, TAX-R03, TAX-R11)
  - Given the seeded statuses, when admin marks a custom status isResolved and moves it in the order list, then tickets set to it get closedDate and listings reflect the new order
- `TAX-UC02` [P2] Admin deletes a type or priority and migrates tickets to a replacement. (TAX-R04, TAX-R06, TAX-R08)
  - Given tickets using priority P1, when admin deletes P1 choosing P2, then all those tickets point to P2 before P1 is removed
- `TAX-UC03` [P2] Requester or agent browses available tags for filtering. (TAX-R09)
  - Given tags 'Billing' and 'bug', when tags are listed, then they are sorted by normalized lowercase name

## access (ACC) - Users, roles with grant-based permissions, and the group/department/team structure that scopes ticket visibility.
- **User**: username, password, fullname, email, role, title, accessToken, resetPassHash, resetPassExpire, tOTPKey, hasL2Auth, preferences, deleted, lastOnline
- **Role**: name, normalized, grants
- **Group**: name, members, sendMailTo, public
- **Department**: name, normalized, teams, groups, allGroups, publicGroups
- **Team**: name, normalized, members
- States User: active -> deleted
- `ACC-R01` Roles are documents whose grants list accepts '*', 'type:*' or space-separated 'type:action' entries; canThis matches an action 'type:action' against those grants.
- `ACC-R02` Install seeds default roles - admin with '*' plus moderator, support and user roles with scoped ticket, comment, notes, dashboard, reports and notices grants.
- `ACC-R03` A user requires a unique lowercase username and a unique email; the password is bcrypt-hashed with a salt only when the password field changes.
- `ACC-R04` accessToken, password, reset hashes and TOTP secrets are select:false fields and are never serialized by default.
- `ACC-R05` API v1 accepts session auth or an accesstoken header resolving to a user; API v2 requires JWT via passport; missing or invalid credentials return 401.
- `ACC-R06` Groups hold deduplicated members and sendMailTo recipient lists plus a public flag; adding an existing member is a no-op and removing an absent member is a no-op.
- `ACC-R07` Department visibility resolves as - if any of the user's departments has allGroups the user sees all groups; else publicGroups merges public groups with explicitly listed groups; otherwise only the listed groups.
- `ACC-R08` A user's visible tickets are those whose group belongs to the resolved group set plus public groups.
- `ACC-R09` Users flagged deleted are rejected at ticket creation and excluded from member listings.
- `ACC-R10` Users may enable TOTP second-factor auth (hasL2Auth, tOTPKey) with a reset hash and expiry flow.
- `ACC-R11` Password reset uses resetPassHash plus resetPassExpire; both fields stay hidden from serialization.
- `ACC-R12` Teams are named deduplicated user lists; departments bind teams to groups; names are sanitized with a normalized lowercase copy.
- `ACC-R13` Department names are unique; the normalized lowercase form is stored alongside for case-insensitive matching.
- `ACC-R14` User, role, group, department, taxonomy and settings management endpoints are guarded by admin or per-action permission middleware.

**Stories:**
- `ACC-UC01` [P1] Admin creates a user with a role and the user can log in and create tickets. (ACC-R03, ACC-R05)
  - Given a valid email and password, when the admin saves the user, then the password is stored bcrypt-hashed and login returns an access token usable on API v1
- `ACC-UC02` [P1] Agent sees only tickets of groups their departments grant. (ACC-R07, ACC-R08)
  - Given a department with allGroups=false listing one group, when the agent lists tickets, then only tickets of that group plus public groups appear
- `ACC-UC03` [P2] API client authenticates with a personal access token. (ACC-R05, ACC-R04)
  - Given a valid accesstoken header, when the client calls GET /api/v1/tickets, then the owning user context is used; a bad token returns 401
- `ACC-UC04` [P2] Admin reorganizes departments, teams and groups. (ACC-R06, ACC-R12, ACC-R13)
  - Given a department bound to a team, when a member is added twice, then the member list stays deduplicated and visibility follows the department rules

## notifications (NTF) - In-app notifications, banner notices and new-ticket emails keep agents aware of ticket activity.
- **Notice**: name, message, color, fontColor, active, activeDate, alertWindow
- **Notification**: owner, title, message, type, data, unread, created
- States Notification: unread -> read
- `NTF-R01` Only one notice can be active at a time; notices carry name, message, colors, active flag, activeDate and an optional alertWindow flag.
- `NTF-R02` In-app notifications are per-user with type 0 (success), 1 (warning) or 2 (error), unread default true; the full list returns the latest 100 and the badge count the latest 5.
- `NTF-R03` On ticket creation a socket event is pushed to every non-deleted member of the ticket's group and to members of teams belonging to departments that contain the group.
- `NTF-R04` Creation emails go to group sendMailTo plus team members, excluding the ticket owner, deduplicated by email, using the new-ticket template.
- `NTF-R05` Saving an existing ticket emits ticket:updated with populated owner, assignee, comments, notes, subscribers, history, type, tags, group and priority so clients refresh live.
- `NTF-R06` Deleting a ticket emits ticket:deleted and subscriber changes emit ticket:subscriber:update.
- `NTF-R07` A user can mark a notification read (unread=false) or delete all of their own notifications.
- `NTF-R08` Email delivery depends on mailer settings; send failures are logged and never block the ticket save.

**Stories:**
- `NTF-UC01` [P1] Agent sees a newly created ticket live and gets an email if configured. (NTF-R03, NTF-R04, NTF-R08)
  - Given a group with sendMailTo members and a department team, when a ticket is created, then all non-deleted members get a socket event and the deduplicated email list excluding the owner receives new-ticket mail
- `NTF-UC02` [P2] Admin publishes a banner notice for all users. (NTF-R01)
  - Given no active notice, when admin activates one, then getActive returns it; only a single notice is active at once
- `NTF-UC03` [P2] User reviews and clears their in-app notifications. (NTF-R02, NTF-R07)
  - Given unread notifications, when the user clears them, then all notifications owned by that user are deleted

## Non-functional
- `NF01` Ticket and status uids are assigned by an atomic counter increment with upsert, so ids are sequential and unique under concurrency.
- `NF02` All free-text user input is HTML-sanitized and XSS-filtered before persistence; issue bodies are rendered from Markdown then sanitized.
- `NF03` Every list query filters deleted=false; deletion is a soft flag, never a hard removal of tickets.
- `NF04` API v1 accepts session auth or an accesstoken header; API v2 requires JWT via passport; missing or invalid credentials return 401.
- `NF05` Passwords are bcrypt-hashed only when modified; accessToken, password, reset hashes and TOTP secrets use select:false and are never serialized by default.

## Assumptions (assumed, not confirmed)
- `A01` Assumed statuses, types, priorities and tags are per-installation configurable documents seeded by the installer, not hard-coded enums.
- `A02` Assumed ticket status transitions are unrestricted (any status to any status); resolution is a flag on the status document.

## Constraints
- **team**: na: open-source helpdesk maintained by a small core team
- **deadline**: na: rolling upstream releases; no fixed deadline
- **budget_monthly**: na: self-hosted free software; infrastructure cost is the operator's
- **infra_allowed**: ['Node.js application server', 'MongoDB for ticket, user and taxonomy storage', 'Elasticsearch for ticket search indexing', 'SMTP server for ticket notification emails', 'socket.io channel for real-time in-app notifications']
- **infra_forbidden**: ['kubernetes', 'kafka', 'microservices', 'service mesh']

## Technical plan
- **runtime**: Node.js/Express application server
- **database**: MongoDB via mongoose; comments, notes, attachments and history are embedded ticket subdocuments
- **search**: Elasticsearch index for ticket search
- **auth**: session or accesstoken header for API v1; JWT via passport for API v2
- **realtime**: socket.io events for ticket updates and in-app notifications
- **mail**: SMTP mailer for new-ticket and notice emails
- `D01` Comments, notes, attachments and history are embedded arrays inside the Ticket document
  - because: TKT-R04: every mutation appends a history entry atomically with the ticket write
  - rejected: separate collections per child entity
  - accepted_loss: document growth and no independent child queries
  - revisit_when: ticket documents approach the MongoDB size limit
- `D02` Tickets are soft-deleted via a deleted flag and every list query filters it
  - because: NF03 and TKT-R09/TKT-R10 require recoverable deletion with admin restore
  - rejected: hard deletion of ticket documents
  - accepted_loss: storage growth from deleted tickets
  - revisit_when: never
- `D03` API v1 accepts session or accesstoken auth while API v2 requires JWT
  - because: ACC-R05: backward compatibility with existing integrations while moving to token auth
  - rejected: a single auth scheme for both API versions
  - accepted_loss: two authentication paths to maintain
  - revisit_when: the v1 API is retired upstream
- `D04` Ticket and status uids come from an atomic counter with upsert
  - because: NF01: sequential unique ids under concurrent creation
  - rejected: ObjectId or random identifiers for public ticket urls
  - accepted_loss: a counter collection hot spot
  - revisit_when: id gaps or counter throughput become a problem

## Data model
- **User**: username, password, fullname, email, role, title, accessToken, resetPassHash, resetPassExpire, tOTPKey, hasL2Auth, preferences, deleted, lastOnline
  - role -> Role (many-to-one)
- **Role**: name, normalized, grants
- **Group**: name, members, sendMailTo, public
  - members -> User (many-to-many)
- **Department**: name, normalized, teams, groups, allGroups, publicGroups
  - groups -> Group (many-to-many)
  - teams -> Team (many-to-many)
- **Team**: name, normalized, members
  - members -> User (many-to-many)
- **Notice**: name, message, color, fontColor, active, activeDate, alertWindow
- **Notification**: owner, title, message, type, data, unread, created
  - owner -> User (many-to-one)
- **TicketStatus**: name, uid, order, htmlColor, isResolved, isLocked, slatimer
- **TicketType**: name, priorities
  - priorities -> TicketPriority (one-to-many)
- **TicketPriority**: name, overdueIn, htmlColor, default
- **Tag**: name, normalized
- **Ticket**: uid, owner, group, assignee, type, status, priority, tags, subject, issue, dueDate, closedDate, deleted, comments, notes, attachments, history, subscribers, date, updated
  - group -> Group (many-to-one)
  - owner -> User (many-to-one)
  - assignee -> User (many-to-one)
  - status -> TicketStatus (many-to-one)
  - type -> TicketType (many-to-one)
  - priority -> TicketPriority (many-to-one)
  - tags -> Tag (many-to-many)
- **Comment**: owner, date, comment, deleted
  - owner -> Ticket (many-to-one)
- **InternalNote**: owner, date, note, deleted
  - owner -> Ticket (many-to-one)
- **Attachment**: owner, name, date, path, type
  - owner -> Ticket (many-to-one)
- **HistoryEntry**: action, date, owner, description
  - owner -> Ticket (many-to-one)
- **Counter**: _id, next

## Contracts
- Contract `ticket_api` [http] api-clients -> tickets -> taxonomy -> access (T, K, T, -, R, 0, 2, ,,  , T, K, T, -, R, 0, 3, ,,  , T, K, T, -, R, 0, 4, ,,  , T, K, T, -, R, 0, 9, ,,  , A, C, C, -, R, 0, 5)
  - idempotency: GET reads are idempotent; every mutation appends a HistoryEntry (TKT-R04)
- Contract `ticket_events` [event] tickets -> notifications (T, K, T, -, R, 0, 4, ,,  , T, K, T, -, R, 0, 5, ,,  , N, T, F, -, R, 0, 3, ,,  , N, T, F, -, R, 0, 5, ,,  , N, T, F, -, R, 0, 6)
  - idempotency: events are emitted once per mutation; subscriber addition is idempotent per user (TKT-R08)
  - on_failure: socket emission is best-effort; failures never block the ticket save (NTF-R08)
- Contract `email_notifications` [job] notifications -> mail-server (N, T, F, -, R, 0, 4, ,,  , N, T, F, -, R, 0, 8)
  - idempotency: recipients deduplicated by email; owner excluded from creation mail (NTF-R04)
  - on_failure: send failures are logged and never block the ticket save (NTF-R08)
- Contract `public_submission` [http] public-requesters -> tickets -> access (T, K, T, -, R, 1, 3, ,,  , A, C, C, -, R, 0, 9)
  - idempotency: when enabled, submission auto-creates a user with a random password and a public group (TKT-R13)
- Contract `overdue_detection`: overdue flag derives from slatimer status plus priority overdueIn minutes -> TKT-R12, TAX-R03, TAX-R07

---
Gate status: OK
