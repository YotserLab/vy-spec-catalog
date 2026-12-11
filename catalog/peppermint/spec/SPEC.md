# Spec (generated; do not edit)

**Internal helpdesk ticketing where staff create, assign, comment on and close tickets for clients, with email intake and webhook notifications.**  (size M)

**Users:** admin: Administrator (isAdmin flag) who bypasses all permission checks and manages configuration; agent: Staff member with role-based permissions (issue::*, client::*, etc.) who works tickets; external_user: End customer identified by email who sees only tickets matching their email address; imap_service: Background IMAP poller that turns inbound emails into tickets and public comments; webhook_consumer: External system receiving ticket_created and ticket_status_changed webhook events

**Scope:** ticket lifecycle; comments and files; client records; personal notebook notes; users/roles/teams; webhooks and email integrations

**Out of scope:** authentication flows detail (login; OAuth; SAML); client-side UI; object storage backend; uptime monitoring UI; analytics tracking

## tickets (TKT) - Ticket lifecycle with workflow status, completion flag, priority, type, assignment, comments, files and time tracking.
- **Ticket**: id, Number, title, detail, name, email, note, priority, status, type, isComplete, hidden, locked, fromImap, following, createdBy, teamId, userId, clientId, linked
- **Comment**: id, text, public, reply, replyEmail, edited, editedAt, previous, userId, ticketId
- **TicketFile**: id, filename, path, mime, encoding, size, ticketId, userId
- **TimeTracking**: id, title, comment, time, userId, clientId, ticketId
- States Ticket: open -> closed -> open
- `TKT-R01` Every ticket gets an autoincrement Number used as its human-facing identifier in notifications and messages.
- `TKT-R02` On creation priority defaults to low, type is lowercased and defaults to support, isComplete is false, fromImap is false and detail is stored as a JSON string.
- `TKT-R03` Ticket workflow status is one of hold, needs_support, in_progress, in_review or done, defaulting to needs_support.
- `TKT-R04` Ticket type is one of bug, feature, support, incident, service, maintenance, access or feedback.
- `TKT-R05` isComplete is the open/closed flag; the status/update endpoint sets it from a boolean and is separate from the workflow status enum.
- `TKT-R06` Hidden tickets are excluded from every list and count endpoint; the hidden flag is toggled via a dedicated endpoint.
- `TKT-R07` The locked flag is stored on the ticket via a dedicated endpoint to signal edit restriction.
- `TKT-R08` Updating a ticket notifies followers only when priority or workflow status actually changed values.
- `TKT-R09` Transferring a ticket assigns it to a user (sending assignment email and notification) or clears the assignee when no user is given; it requires issue::transfer.
- `TKT-R10` Transferring a ticket to a client sets clientId, or clears it when no client is given.
- `TKT-R11` A comment stores text with a public flag defaulting to false (internal note) and a reply flag; a public comment on a ticket with an email address emails the customer.
- `TKT-R12` Subscribing adds the user id to the ticket's following array and rejects duplicates; the creator is treated as an implicit follower for notifications.
- `TKT-R13` Status changes, priority changes, comments and assignments create in-app notifications for all followers plus the creator, excluding the acting user.
- `TKT-R14` External users only see tickets whose email matches their account email and that are not hidden.
- `TKT-R15` Deleting a ticket is a hard delete that cascades to its comments and requires issue::delete.

**Stories:**
- `TKT-UC01` [P1] Agent creates a ticket for a client and assigns it (TKT-R01, TKT-R02, TKT-R09)
  - Given a create request without priority, when the ticket is saved, then priority is low, type is support, isComplete is false and a Number is assigned
  - Given an assignee, when the ticket is created, then the assignee gets an email and notification
- `TKT-UC02` [P1] Agent works a ticket through comments and status changes (TKT-R03, TKT-R05, TKT-R11, TKT-R13)
  - Given an open ticket, when status/update sets isComplete true, then followers and the creator get notifications and status-changed webhooks fire
  - Given a public comment on a ticket with an email, when posted, then the customer receives an email reply
  - Given an internal comment (public false), when posted, then no customer email is sent
- `TKT-UC03` [P1] External customer views only their own tickets (TKT-R14)
  - Given tickets from multiple requesters, when an external user lists tickets, then only tickets matching their email and not hidden are returned
- `TKT-UC04` [P2] Agent triages the queue with hide, lock and assignment (TKT-R06, TKT-R07, TKT-R09, TKT-R10)
  - Given a noisy ticket, when hidden is set true, then it disappears from open, completed, unassigned and count endpoints
  - Given an unassigned ticket, when transfer runs with no user, then userId is cleared
- `TKT-UC05` [P2] User subscribes to ticket updates (TKT-R12, TKT-R13)
  - Given a user not following a ticket, when subscribe runs, then their id is appended to following
  - Given a user already following, when subscribe runs again, then it returns already-following without duplicating

## clients (CLI) - Client (customer organization/contact) records that group tickets and time entries.
- **Client**: id, name, email, contactName, number, notes, active, createdAt, updatedAt
- `CLI-R01` A client requires name, email (unique across clients) and contactName; number and notes are optional.
- `CLI-R02` number is coerced to a string on create and update.
- `CLI-R03` active defaults to true and marks whether the client is current.
- `CLI-R04` Tickets reference a client via clientId; transferring a ticket can set or clear this link.
- `CLI-R05` Time tracking entries may reference a client via clientId.
- `CLI-R06` Client creation and updates are guarded by client::create and client::update permissions.
- `CLI-R07` Client deletion is a hard delete guarded by client::delete.
- `CLI-R08` Ticket list endpoints embed a slim client projection (id, name, number) rather than the full record.

**Stories:**
- `CLI-UC01` [P1] Agent registers a client and links tickets to it (CLI-R01, CLI-R02, CLI-R04)
  - Given client data, when created, then name, email and contactName are stored and number becomes a string
  - Given two clients with the same email, when the second is created, then a uniqueness violation occurs
- `CLI-UC02` [P2] Agent maintains the client directory (CLI-R06, CLI-R07, CLI-R08)
  - Given a user without client::delete, when delete is attempted, then permission is denied when roles are active
  - Given a ticket list, when fetched, then each ticket embeds only id, name and number of its client

## notebook (NTE) - Personal markdown notebook notes owned by each user, plus unused todos and knowledge-base models.
- **Notes**: id, title, note, Favourited, createdBy, userId, createdAt, updatedAt
- **Todos**: id, text, done, createdBy, userId, createdAt, updatedAt
- States Todos: todo -> done
- `NTE-R01` A note requires title and note content plus the creating user's id.
- `NTE-R02` Notes are private to their owner: listing and updates are filtered by the session user's id.
- `NTE-R03` Updating a note only touches title and content fields for the owner's own record.
- `NTE-R04` Favourited is a boolean flag on notes defaulting to false.
- `NTE-R05` Note create, read, update and delete are guarded by document::create, document::read, document::update and document::delete permissions.
- `NTE-R06` The Todos model stores text, a done flag defaulting to false and an owner, but exposes no API endpoints in this codebase.
- `NTE-R07` The knowledgeBase model stores title, content, tags, author, public flag and an optional ticket link, but exposes no API endpoints in this codebase.

**Stories:**
- `NTE-UC01` [P1] Agent keeps personal markdown notes (NTE-R01, NTE-R02, NTE-R03, NTE-R05)
  - Given a session user, when a note is created, then it is stored with that user's id
  - Given two users with notes, when one lists notebooks, then only their own notes are returned
  - Given another user's note id, when update is attempted, then the owner-scoped where clause matches nothing
- `NTE-UC02` [P3] Schema reserves todos and knowledge base for future use (NTE-R06, NTE-R07)
  - Given the Prisma schema, when inspected, then Todos and knowledgeBase models exist without controllers

## access (ACC) - Users, teams, role-based permissions and instance configuration governing who can do what.
- **User**: id, name, email, password, image, emailVerified, isAdmin, language, notify_ticket_created, notify_ticket_status_changed, notify_ticket_comments, notify_ticket_assigned, firstLogin, external_user, out_of_office, out_of_office_message, out_of_office_start, out_of_office_end, teamId
- **Role**: id, name, description, permissions, isDefault
- **Team**: id, name
- **Session**: id, sessionToken, userId, expires, userAgent, ipAddress, apiKey
- **Config**: id, notifications, sso_provider, sso_active, roles_active, feature_previews, first_time_setup, encryption_key
- `ACC-R01` A user requires name and a unique email; password is optional for externally provisioned users.
- `ACC-R02` isAdmin grants unconditional access to every permission check.
- `ACC-R03` Permission enforcement is active only when config.roles_active is true; otherwise requirePermission passes everyone through.
- `ACC-R04` A user's effective permissions are the union of permissions from all assigned roles plus the role flagged isDefault.
- `ACC-R05` Permission names are namespaced strings like issue::create, client::read, document::update, user::manage, role::manage, team::manage, webhook::create, email_template::manage and settings::manage.
- `ACC-R06` Users carry per-event notification flags (ticket created, status changed, comments, assigned) defaulting to true, plus out-of-office fields with start and end timestamps.
- `ACC-R07` external_user marks accounts that only see tickets matching their email; firstLogin tracks whether the user completed onboarding.
- `ACC-R08` A team groups users and can own tickets via teamId on both sides.
- `ACC-R09` Sessions store a unique sessionToken with expiry, user agent, IP and an apiKey flag distinguishing API sessions.
- `ACC-R10` Instance config holds SSO provider settings, feature flags (roles_active, feature_previews, sso_active), notification channel config and a first_time_setup flag.
- `ACC-R11` Password reset uses a PasswordResetToken with a unique code; profile updates cover name, image, language and notification preferences.

**Stories:**
- `ACC-UC01` [P1] Admin enables role-based permissions (ACC-R02, ACC-R03, ACC-R04, ACC-R05)
  - Given roles_active false, when any permission-guarded endpoint is called, then the check passes
  - Given roles_active true, when a user lacks issue::delete, then delete returns 401/403
  - Given an admin user, when any permission is required, then access is always granted
- `ACC-UC02` [P1] User manages personal notification preferences and out-of-office (ACC-R06, ACC-R07, ACC-R11)
  - Given a user, when notification flags are updated, then per-event email preferences are stored
  - Given out_of_office true with start and end, when stored, then the window is recorded on the user
- `ACC-UC03` [P2] Admin organizes staff into teams (ACC-R08)
  - Given users and tickets, when a teamId is set, then both users and tickets reference the same team

## integrations (INT) - Outbound webhooks, inbound IMAP email intake, outbound email templates and notification channels.
- **Webhooks**: id, name, url, type, active, secret, createdBy
- **EmailQueue**: id, name, username, password, hostname, tls, active, teams, serviceType
- **Imap_Email**: id, from, subject, body, text, html, emailQueueId
- **Email**: id, active, user, pass, secure, host, reply, port, serviceType
- **emailTemplate**: id, html, type
- **notifications**: id, read, text, userId, ticketId
- `INT-R01` A webhook requires name, url, type (ticket_created or ticket_status_changed), active flag, optional secret and the creating user id.
- `INT-R02` Only active webhooks receive events; every ticket creation fires ticket_created to all active webhooks of that type.
- `INT-R03` Every isComplete status change fires ticket_status_changed to all active webhooks; Discord URLs receive a username/avatar payload while others get a plain data body.
- `INT-R04` IMAP polling iterates all configured mailboxes, opens INBOX, fetches UNSEEN messages from today and marks them Seen after processing.
- `INT-R05` An inbound email whose subject contains re: or ref: plus a ticket UUID becomes a public comment on that ticket; a missing UUID or unknown ticket aborts processing with an error.
- `INT-R06` An inbound email without reply markers creates a new ticket with fromImap true, priority low, sender as name/email and the HTML or text body as detail.
- `INT-R07` Reply comments extracted from quoted email keep only non-hidden, non-signature, non-quoted fragments.
- `INT-R08` Email queue entries support serviceType gmail (OAuth2 XOAUTH2) or other (password auth) with TLS on port 993 or plain on 143.
- `INT-R09` Outbound ticket emails cover created, assigned, comment and status events; public comments email the ticket's requester address.
- `INT-R10` In-app notifications record read state per user and link to a ticket; followers plus creator are notified except the actor.
- `INT-R11` Email templates are stored per Template type (ticket_created, ticket_status_changed, ticket_assigned, ticket_comment) as raw HTML managed via email_template::manage.
- `INT-R12` User notification flags gate which events produce outbound email for that user.

**Stories:**
- `INT-UC01` [P1] Ticket creation fans out to webhooks and email (INT-R01, INT-R02, INT-R09)
  - Given an active ticket_created webhook, when a ticket is created, then the webhook receives the ticket payload
  - Given an inactive webhook, when a ticket is created, then nothing is sent
- `INT-UC02` [P1] Customer emails become tickets or replies (INT-R04, INT-R05, INT-R06, INT-R07)
  - Given an unseen email with a ref: subject containing a known ticket UUID, when polled, then a public reply comment is added
  - Given an unseen email without reply markers, when polled, then a new fromImap ticket is created with priority low
  - Given a reply subject without a UUID, when processed, then an error is raised and no comment is created
- `INT-UC03` [P2] Followers get in-app notifications for ticket activity (INT-R10, INT-R12)
  - Given a ticket with followers, when its status changes, then each follower except the actor gets an unread notification
  - Given a user who disabled comment notifications, when a comment is added, then no comment email is sent to them

## Non-functional
- `NF01` Permission enforcement applies only when config.roles_active is true; admins always pass and unchecked endpoints rely on session checks.
- `NF02` Ticket list endpoints consistently exclude hidden tickets; open/closed views split on the isComplete flag.
- `NF03` Ticket detail is stored as a JSON-serialized string, not a normalized structure.
- `NF04` In-app notifications are created for ticket followers plus the creator, excluding the actor who triggered the event.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit ba6e217 on main; coverage is partial and limited to the stated focus.
- `A02` Todos, knowledgeBase and Uptime models exist in the schema but have no API controllers, so they are treated as unused.
- `A03` Endpoints without requirePermission are assumed to rely on session checks only; this may be an upstream gap.

## Constraints
- **team**: na: upstream community project maintained by Peppermint-Lab contributors, no fixed delivery team
- **deadline**: na: continuous-release open-source project with no fixed deadline
- **budget_monthly**: na: self-hosted software; infrastructure cost is borne by each deployment operator
- **infra_allowed**: ['PostgreSQL database via Prisma', 'IMAP mailboxes and SMTP server for email intake and notifications', 'outbound HTTPS endpoints for customer webhooks', 'Node.js runtime for the Fastify API and Next.js client']
- **infra_forbidden**: ['databases other than PostgreSQL', 'proprietary or SaaS-only dependencies']

## Technical plan
- **api**: Node.js + Fastify REST API with Prisma ORM over PostgreSQL
- **client**: Next.js web application in the same turbo monorepo
- **auth**: Session tokens plus optional SSO provider configuration
- **email**: IMAP polling with imap/mailparser libs and SMTP outbound via nodemailer-style transports
- **integrations**: Outbound HTTP webhooks with HMAC secret signing
- `D01` Single Fastify API monolith with Prisma schema as the data layer
  - because: a typed Prisma schema keeps the helpdesk model consistent and self-hosting simple
  - rejected: microservices split per domain
  - accepted_loss: all domains share one deployable unit and database
  - revisit_when: ticket volume or mailbox count outgrows a single API process
- `D02` Inbound email via IMAP polling instead of push
  - because: customer mailboxes only expose pull access; polling UNSEEN messages is the only reliable intake
  - rejected: requiring customers to configure inbound email webhooks
  - accepted_loss: new tickets from email arrive with polling latency
  - revisit_when: mailbox count makes polling intervals too slow
- `D03` Role-based permissions as union of role grants gated by a config flag
  - because: admins bypass checks while agents get namespaced permissions only when roles_active is on (ACC-R03, ACC-R04)
  - rejected: per-user permission lists without roles
  - accepted_loss: coarse-grained permissions until roles are enabled
  - revisit_when: customers need per-user overrides beyond role unions

## Data model
- **User**: id, name, email, password, image, emailVerified, isAdmin, language, notify_ticket_created, notify_ticket_status_changed, notify_ticket_comments, notify_ticket_assigned, firstLogin, external_user, out_of_office, out_of_office_message, out_of_office_start, out_of_office_end, teamId
  - teamId -> Team (many-to-one)
  - userId -> Session (one-to-many)
  - userId -> Ticket (one-to-many)
  - createdBy -> Ticket (one-to-many)
  - userId -> Comment (one-to-many)
  - userId -> TicketFile (one-to-many)
  - userId -> TimeTracking (one-to-many)
  - userId -> Notes (one-to-many)
  - userId -> Todos (one-to-many)
  - userId -> notifications (one-to-many)
  - createdBy -> Webhooks (one-to-many)
- **Role**: id, name, description, permissions, isDefault
- **Team**: id, name
  - teamId -> User (one-to-many)
  - teamId -> Ticket (one-to-many)
- **Session**: id, sessionToken, userId, expires, userAgent, ipAddress, apiKey
  - userId -> User (many-to-one)
- **Config**: id, notifications, sso_provider, sso_active, roles_active, feature_previews, first_time_setup, encryption_key
- **Client**: id, name, email, contactName, number, notes, active, createdAt, updatedAt
  - clientId -> Ticket (one-to-many)
  - clientId -> TimeTracking (one-to-many)
- **Webhooks**: id, name, url, type, active, secret, createdBy
  - createdBy -> User (many-to-one)
- **EmailQueue**: id, name, username, password, hostname, tls, active, teams, serviceType
  - emailQueueId -> Imap_Email (one-to-many)
- **Imap_Email**: id, from, subject, body, text, html, emailQueueId
  - emailQueueId -> EmailQueue (many-to-one)
- **Email**: id, active, user, pass, secure, host, reply, port, serviceType
- **emailTemplate**: id, html, type
- **notifications**: id, read, text, userId, ticketId
  - userId -> User (many-to-one)
  - ticketId -> Ticket (many-to-one)
- **Notes**: id, title, note, Favourited, createdBy, userId, createdAt, updatedAt
  - userId -> User (many-to-one)
- **Todos**: id, text, done, createdBy, userId, createdAt, updatedAt
  - userId -> User (many-to-one)
- **Ticket**: id, Number, title, detail, name, email, note, priority, status, type, isComplete, hidden, locked, fromImap, following, createdBy, teamId, userId, clientId, linked
  - teamId -> Team (many-to-one)
  - userId -> User (many-to-one)
  - createdBy -> User (many-to-one)
  - clientId -> Client (many-to-one)
  - ticketId -> Comment (one-to-many)
  - ticketId -> TicketFile (one-to-many)
  - ticketId -> TimeTracking (one-to-many)
  - ticketId -> notifications (one-to-many)
- **Comment**: id, text, public, reply, replyEmail, edited, editedAt, previous, userId, ticketId
  - ticketId -> Ticket (many-to-one)
  - userId -> User (many-to-one)
- **TicketFile**: id, filename, path, mime, encoding, size, ticketId, userId
  - ticketId -> Ticket (many-to-one)
  - userId -> User (many-to-one)
- **TimeTracking**: id, title, comment, time, userId, clientId, ticketId
  - ticketId -> Ticket (many-to-one)
  - userId -> User (many-to-one)
  - clientId -> Client (many-to-one)

## Contracts
- Contract `rest-api` [http] tickets -> peppermint web client (TKT-R01, TKT-R02, CLI-R01, NTE-R02)
  - idempotency: ticket numbers are autoincrement; creates are validated and duplicates rejected by unique constraints
- Contract `outbound-webhooks` [http] integrations -> customer webhook endpoints (INT-R01, INT-R02, INT-R03)
  - idempotency: each event fires once per active webhook of the matching type; Discord URLs get a user-agent header
- Contract `imap-intake` [job] integrations -> tickets (INT-R04, INT-R05, INT-R06, INT-R07)
  - idempotency: only UNSEEN messages from today are fetched and marked seen after processing
  - on_failure: failed fetches are retried on the next poll; messages are not marked seen until processed
- Contract `outbound-email` [job] integrations -> SMTP server (INT-R08, INT-R09, INT-R11, INT-R12)
  - idempotency: one email per event per recipient gated by per-user notification flags
  - on_failure: failed sends are retried by the mail queue; undeliverable addresses are logged

---
Gate status: OK
