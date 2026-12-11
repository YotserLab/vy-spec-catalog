# Spec (generated; do not edit)

**Help desk where clients open tickets by web, email or API, agents triage them through departments, assignments and replies, and SLA plans plus filters keep response times enforceable.**  (size M)

**Users:** admin: Administrator staff member with full permissions who configures departments, SLA plans, filters and settings; agent: Staff member who works tickets inside the departments and role permissions granted to them; client: End user who opens and follows tickets through the web portal or by email; api_client: External integration creating tickets through the API with a key bound to its source IP

**Scope:** ticket status lifecycle, closing and reopening rules, assignment, claim, release, transfer and referrals; SLA plans, grace periods, business-hours schedules, due dates, overdue marking and escalation flags; departments, teams, staff availability, per-department roles and assignment restrictions; ticket filters, match rules, automated actions, rejections and the ban list; canned responses scoped to departments; client users, accounts, organizations, domain mapping, sharing and collaborators

**Out of scope:** knowledge base, FAQ and canned article publishing; task management details beyond their effect on ticket closeability; plugin framework, authentication backends and password or session mechanics; email fetching and SMTP configuration internals; custom forms and field internals beyond required-field effects on tickets; ticket merge, link and thread-combination internals; reports, dashboards, export and the agent UI presentation layer

## tickets (TKT) - Ticket lifecycle from creation to close, with agent assignment, transfer, referrals, thread entries and answered tracking.
- **Ticket**: id, number, user_id, status_id, dept_id, sla_id, topic_id, staff_id, team_id, email_id, source, isoverdue, isanswered, duedate, est_duedate, closed, reopened, lastupdate, created
- **TicketStatus**: id, name, state, flags, sort
- **Thread**: id, object_id, object_type
- **ThreadEntry**: id, thread_id, type, staff_id, user_id, poster, body, created
- **ThreadReferral**: id, thread_id, object_type, object_id, created
- **Collaborator**: id, thread_id, user_id, isactive, created
- States Ticket: open -> closed -> open | archived | deleted
- States ThreadReferral: active -> consumed_by_assignment | revoked
- `TKT-R01` A ticket status is an admin-defined record mapped to one of the states open, closed, archived or deleted, so multiple named statuses can share a state.
- `TKT-R02` A ticket may only be closed when it has no open tasks, no missing required fields and, when configured, a help topic set.
- `TKT-R03` Closing a ticket stamps the close time, records the closing agent, and clears the overdue flag plus any past due and estimated due dates.
- `TKT-R04` A closed ticket may reopen only when its status, its department and its help topic all allow reopening.
- `TKT-R05` On reopen the ticket is auto-assigned to the closing agent or last respondent only when that agent is available and can still access the department, otherwise it returns to the unassigned pool, and the estimated due date is recomputed.
- `TKT-R06` A new end-user message marks the ticket unanswered and reopens it when reopenable, but an incoming auto-reply does not reopen a closed ticket.
- `TKT-R07` An agent response marks the ticket answered and records that agent as the last respondent.
- `TKT-R08` Assignment accepts one agent or one team, requires the assignee to be available and assignable under the department's restrictions, and a self-assignment is treated as a claim that sends no assignment alert.
- `TKT-R09` Assigning a party that holds a referral on the ticket consumes and deletes that referral.
- `TKT-R10` A referral grants a staff member, team or department thread access without changing assignment, and referring the current assignee or current department is rejected.
- `TKT-R11` An agent or team assignment can only be released while the ticket is open; releasing staff and team assignments is independent.
- `TKT-R12` Transferring to another department requires the transfer permission, drops an assignee who is not assignable under the target department's member policy, reopens a closed ticket and adopts the department's SLA when the current one is transient or missing.
- `TKT-R13` A client may not open more tickets than the configured maximum open-ticket limit; staff-origin tickets bypass the limit and reaching it exactly triggers an over-limit notice.
- `TKT-R14` Email-origin tickets from addresses with no registered user are rejected when the system is configured to accept only registered clients.
- `TKT-R15` Choosing a status mapped to the deleted state performs a hard delete and is only permitted to agents holding the delete permission.

**Stories:**
- `TKT-UC01` [P1] Client opens a ticket and an agent resolves it (TKT-R07, TKT-R08, TKT-R02, TKT-R03)
  - Given a new ticket, when an available agent is assigned and replies, then the ticket is marked answered and the agent is recorded as last respondent
  - Given a ticket with an open task, when an agent tries to close it, then the close is rejected with a reason
- `TKT-UC02` [P1] Client message reopens a closed ticket safely (TKT-R04, TKT-R05, TKT-R06)
  - Given a closed reopenable ticket, when the client posts a new message, then the ticket reopens and is auto-assigned to the closing agent when still eligible
  - Given a closing agent who is now on vacation, when the ticket reopens, then it returns to the unassigned pool
  - Given an incoming auto-reply, when it lands on a closed ticket, then the ticket stays closed
- `TKT-UC03` [P1] Agent transfers a ticket to another department (TKT-R12)
  - Given an assigned agent who is not a member of the target department with members-only assignment, when the transfer completes, then the assignee is cleared
  - Given a closed ticket, when it is transferred, then it reopens in the target department
  - Given a ticket on a transient SLA, when it is transferred, then the target department SLA is adopted
- `TKT-UC04` [P2] Agent refers a ticket for visibility without reassigning it (TKT-R09, TKT-R10)
  - Given a referred team, when the ticket is later assigned to that team, then the referral is deleted
  - Given a referral request for the current assignee, when the agent submits it, then the referral is rejected
- `TKT-UC05` [P2] System enforces open-ticket limits and registration policy (TKT-R13, TKT-R14)
  - Given a client at the maximum open-ticket count, when they open another ticket via web, then the ticket is denied
  - Given an email from an unregistered address with registered-only mode on, when it arrives, then no ticket is created

## sla (SLA) - SLA plans with grace periods resolved inside business-hours schedules, estimated due dates and cron-driven overdue marking.
- **SlaPlan**: id, name, grace_period, schedule_id, flags, isactive, notes
- **BusinessHoursSchedule**: id, name, timezone_id, description
- **TicketDue**: ticket_id, sla_id, duedate, est_duedate, isoverdue
- States SlaPlan: inactive -> active -> inactive
- States TicketDue: on_time -> overdue -> cleared
- `SLA-R01` An SLA plan defines a grace period in hours and an optional business-hours schedule; due computation adds the grace inside the requested schedule, else the plan schedule, else the system default schedule, else plain clock hours.
- `SLA-R02` A ticket's estimated due date is computed from its SLA, while a manually set due date takes precedence over the estimate when evaluating overdue.
- `SLA-R03` An SLA flagged transient is replaced by the destination department's SLA when the ticket is transferred.
- `SLA-R04` Reopening a ticket recomputes its estimated due date from the current SLA.
- `SLA-R05` The scheduled overdue scan flags only open tickets whose manual due date or estimated due date is in the past, bounded to a fixed batch of tickets per run.
- `SLA-R06` Marking a ticket overdue sets the overdue flag and logs an overdue event; clearing the flag removes it without annulling the logged event.
- `SLA-R07` An SLA flagged to disable alerts suppresses the overdue alert for tickets on that plan.
- `SLA-R08` Closing a ticket clears its overdue flag and nulls due and estimated due dates that are already in the past.
- `SLA-R09` An SLA plan may carry a priority-escalation flag that is meant to escalate an overdue ticket's priority.
- `SLA-R10` Departments expose a default SLA adopted by tickets that have no SLA or a transient one.

**Stories:**
- `SLA-UC01` [P1] Ticket due date is derived from the SLA inside business hours (SLA-R01, SLA-R02)
  - Given an SLA with a business-hours schedule, when a ticket adopts it, then the estimated due date lands on the next working time after the grace hours
  - Given no schedule anywhere, when the due date is computed, then the grace period is added as plain clock hours
- `SLA-UC02` [P1] Overdue scan flags late open tickets in batches (SLA-R05, SLA-R06, SLA-R07)
  - Given an open ticket whose due date passed, when the cron scan runs, then the ticket is flagged overdue and an overdue event is logged
  - Given a ticket on a no-alerts SLA, when it becomes overdue, then no overdue alert is sent
- `SLA-UC03` [P2] Transfer and lifecycle changes keep SLA state consistent (SLA-R03, SLA-R04, SLA-R08)
  - Given a ticket on a transient SLA transferred to a department with a default SLA, when the transfer completes, then the new SLA applies
  - Given a closed ticket with a past estimated due date, when it reopens, then the estimate is recomputed

## staffing (STF) - Departments, teams and staff members with availability, per-department roles and assignment restriction policies.
- **Department**: id, name, manager_id, sla_id, email_id, tpl_id, flags, ispublic, ticket_auto_response, message_auto_response
- **Staff**: id, dept_id, role_id, username, email, isactive, isadmin, onvacation, assigned_only, isvisible, signature, max_page_size
- **Team**: id, name, isenabled, notes
- **Role**: id, name, permissions, flags
- **DeptAccess**: id, staff_id, dept_id, role_id, flags
- **TeamMembership**: id, team_id, staff_id, flags
- States Department: active -> archived
- States Staff: active -> locked | on_vacation -> active
- States Team: enabled -> disabled
- `STF-R01` A staff member is available for assignment only when their account is active and they are not flagged on vacation.
- `STF-R02` A staff member has one primary department with its role plus extended department-access entries, each carrying its own role.
- `STF-R03` The effective role for a ticket is the role of the staff member for the ticket's department; when the member has no role there but is assigned and configured to use their primary role, the primary role applies, otherwise a create-and-view only role is granted.
- `STF-R04` A staff member flagged assigned-only sees only open or closed tickets assigned to them or their teams or referred to them or their teams, regardless of department membership.
- `STF-R05` Department assignment policy is one of all agents, members only, or primary members only; a candidate failing the policy or being unavailable cannot be assigned.
- `STF-R06` A department flagged to disable auto-claim prevents the claim-on-response behavior that would otherwise assign the responding agent.
- `STF-R07` A department flagged to disable reopen auto-assign prevents reopening tickets from being reassigned to the closing or last responding agent.
- `STF-R08` An archived department blocks ticket reopening and is excluded from active selection lists.
- `STF-R09` A public department may append its department signature to outgoing replies; a private one may not.
- `STF-R10` A department controls whether new-ticket and new-message auto-responses go to clients independently.
- `STF-R11` A team is a named group of staff used as an assignment and alert target; assigning a ticket to a team leaves the agent slot empty.
- `STF-R12` A department manager is a staff member referenced by the department and is a fixed recipient of optional manager alerts.

**Stories:**
- `STF-UC01` [P1] Department restriction policy controls who can take a ticket (STF-R01, STF-R05, STF-R03)
  - Given a members-only department, when an agent outside the department is proposed, then the assignment is rejected
  - Given an agent with no role in the ticket department, when they are assigned with primary-role fallback, then their primary role applies to that ticket
- `STF-UC02` [P1] Agent availability gates assignment and reopen auto-assignment (STF-R01, STF-R07)
  - Given an agent flagged on vacation, when a ticket is assigned or reopened to them, then they are not eligible
  - Given a department disabling reopen auto-assign, when a ticket reopens, then it returns unassigned
- `STF-UC03` [P2] Team assignment and limited agent visibility (STF-R04, STF-R11)
  - Given a ticket assigned to a team, when an assigned-only member of that team views it, then access is granted
- `STF-UC04` [P2] Department flags tune auto-responses and signatures (STF-R09, STF-R10)
  - Given a department with new-ticket auto-response disabled, when a ticket is created there, then no new-ticket auto-response is sent

## filters (FLT) - Admin-defined ticket filters with match rules per intake origin, automated actions on create, rejections and the system ban list.
- **Filter**: id, name, execorder, isactive, target, email_id, match_all_rules, stop_onmatch, reject_ticket, use_replyto_email, disable_autoresponse, dept_id, status_id, priority_id, sla_id, team_id, staff_id, topic_id, canned_response_id
- **FilterRule**: id, filter_id, what, how, val, isactive
- **FilterAction**: id, filter_id, type, configuration, sort
- States Filter: inactive -> active -> flagged_inactive_dependency
- `FLT-R01` A filter only applies to tickets arriving through its target channel, and email-target filters can be further restricted to a single configured mailbox.
- `FLT-R02` Each filter rule tests one field of the ticket, user, organization or email metadata with a comparison how and a value, and inactive rules are skipped.
- `FLT-R03` A filter with match-all-rules requires every active rule to match, while a filter without it matches when any rule matches.
- `FLT-R04` Rule comparisons support equal, not equal, contains, not contains, starts with, ends with, regex match and regex not match depending on the field type.
- `FLT-R05` Filters execute in their configured execution order and a filter flagged stop-on-match ends the filter pass after it applies.
- `FLT-R06` A filter flagged reject makes ticket creation fail with a rejection naming the filter, so no ticket is stored.
- `FLT-R07` Ticket and communication actions such as reject, use reply-to, disable auto-response, canned response, route department, set priority, set SLA, assign agent, assign team, set topic, set status and send email are registered filter action types.
- `FLT-R08` Send-email actions apply after the ticket is created while all other action types apply before creation completes.
- `FLT-R09` The ban list is a system filter whose email-equals rules cause a matching incoming address to be rejected before a ticket is created.
- `FLT-R10` When a filter references a department, topic or SLA that is later deactivated or deleted, the affected filters are flagged and their actions stop firing until repaired.

**Stories:**
- `FLT-UC01` [P1] Filter routes incoming tickets by content rules (FLT-R01, FLT-R02, FLT-R03, FLT-R07)
  - Given an email filter requiring all rules to match, when one rule fails, then the filter does not apply
  - Given a matching filter with a route-department action, when a ticket is created, then the ticket lands in the routed department
- `FLT-UC02` [P1] Banned or rejected senders never create tickets (FLT-R06, FLT-R09)
  - Given a ban-list email, when a ticket request arrives, then creation fails before a ticket exists
  - Given a reject-flagged filter, when all its rules match, then the submission is rejected with the filter named
- `FLT-UC03` [P2] Filter execution ordering and dependency decay (FLT-R05, FLT-R08, FLT-R10)
  - Given a stop-on-match filter that applies, when the pass continues, then no later filter is evaluated for that ticket
  - Given a filter routing to a deleted department, when the dependency is removed, then the filter is flagged inactive instead of failing silently

## customers (CUS) - Client users, optional registered accounts, organizations with email-domain mapping, ticket sharing and collaborators.
- **User**: id, org_id, default_email_id, name, flags, created, updated
- **UserAccount**: id, user_id, username, status, timezone_id, lang, registered
- **Organization**: id, name, manager, domain, account_manager_id, sharing, flags, created, updated
- **UserEmail**: id, user_id, address
- **OrganizationMembership**: org_id, user_id
- **OrgCollaborator**: thread_id, user_id, isactive
- States UserAccount: unconfirmed -> confirmed | locked -> confirmed
- `CUS-R01` A client user is identified by email address; a first ticket for an unknown valid address creates the user with the mailbox part as the default name.
- `CUS-R02` A new user whose email domain maps to an organization is attached to it automatically unless an explicit organization id is provided.
- `CUS-R03` Organization domain mapping is a comma-separated list where an entry with a leading dot matches all subdomains and a plain entry matches the exact domain only.
- `CUS-R04` A user account carries status flags confirmed, locked, require-password-reset and forbid-password-reset, and a ticket needs no confirmed account to exist.
- `CUS-R05` Organization sharing flags let members see tickets raised by the primary contact or by everybody in the organization.
- `CUS-R06` An organization can automatically add its members or its primary contacts as collaborators on tickets its members open.
- `CUS-R07` An organization can automatically assign its account manager to tickets opened by its members.
- `CUS-R08` A collaborator is a user attached to a ticket thread who receives notices and can post while their collaborator record is active.
- `CUS-R09` User and organization records feed ticket-filter matching, so a filter can match on user or organization fields even for a first-time sender whose email domain maps to an organization.
- `CUS-R10` Ticket-facing user identity is the email address; a user can hold multiple emails with one default address.

**Stories:**
- `CUS-UC01` [P1] Unknown sender becomes a user and joins a mapped organization (CUS-R01, CUS-R02, CUS-R03)
  - Given an email from a domain mapped to an organization, when the ticket is created, then the new user is attached to that organization
  - Given a mapped leading-dot domain, when a user from a subdomain opens a ticket, then the organization match still applies
- `CUS-UC02` [P1] Organization members see each other's tickets when sharing is enabled (CUS-R05, CUS-R06)
  - Given share-everybody enabled, when a member opens a ticket, then other organization members can view it
  - Given auto-collaboration for members, when a member opens a ticket, then the members are added as collaborators
- `CUS-UC03` [P2] Collaborators follow and post on a ticket thread (CUS-R08)
  - Given an active collaborator, when the ticket receives activity, then the collaborator is notified and can post replies

## canned (CAN) - Canned responses as department-scoped reply templates that agents insert into responses and filters can auto-send.
- **CannedResponse**: id, dept_id, title, response, notes, isenabled, created, updated
- `CAN-R01` A canned response is a titled reply template that may carry attachments and can be enabled or disabled without deleting it.
- `CAN-R02` A canned response scoped to a department is visible only to staff with access to that department, while a response with no department is global and visible to all staff.
- `CAN-R03` Staff without full department visibility permission see only canned responses of their own departments plus the global ones.
- `CAN-R04` A filter can attach a canned response to be sent automatically when it matches an incoming ticket.
- `CAN-R05` Inserting a canned response substitutes ticket variables so the reply is personalized to the ticket and recipient.
- `CAN-R06` Managing canned responses requires the canned manage permission; staff can manage department responses only when they can access that department.

**Stories:**
- `CAN-UC01` [P2] Agent inserts a canned response into a reply (CAN-R01, CAN-R02, CAN-R03, CAN-R05)
  - Given an enabled global canned response, when any agent replies, then it is available for insertion
  - Given a department-scoped response, when an agent outside that department lists responses, then it is hidden
- `CAN-UC02` [P2] Filter auto-sends a canned response on matching tickets (CAN-R04)
  - Given a filter with a canned-response action, when a matching ticket arrives, then the canned response is sent as the reply

## Non-functional
- `NF01` Time-bound behavior such as overdue detection runs through scheduled cron passes that process tickets in bounded batches rather than a full-table scan.
- `NF02` Agent authorization is evaluated per ticket by resolving the agent effective role for the ticket department, falling back to a create-and-view-only role when no department role applies.
- `NF03` Every state change and administrative action on a ticket writes a thread event or note so the ticket history is reconstructible.
- `NF04` Ticket-facing identities are emails and hashed numbers, never internal sequential ids.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream osTicket/osTicket at commit c0cb19a46003b4891ee56e54bb01b0ae83a2938d on the develop branch.
- `A02` Coverage targets ticket operations and the admin objects that govern them; installer, upgrader and UI internals are out of scope.
- `A03` The SLA priority-escalation flag check uses a logical AND rather than a bitmask in code, so it is assumed the intended semantic is a per-flag bit check even though any set flag currently enables it.
- `A04` One osTicket installation serves a single organization, so tenant isolation is not applicable.

## Constraints
- **team**: na: upstream open-source project with no fixed delivery team
- **deadline**: na: rolling upstream release cadence
- **budget_monthly**: na: self-hosted PHP app; infra cost borne by the deployer
- **infra_allowed**: ['apache or nginx with php-fpm', 'mysql or mariadb', 'cron daemon for fetch_email, SLA escalation and overdue passes', 'smtp for outbound mail and pop3/imap for inbound ticket email', 'optional ldap/ad authentication backend']
- **infra_forbidden**: ['mandatory elasticsearch or external search service', 'mandatory queue workers or message broker', 'microservices deployment']

## Technical plan
- **app**: PHP monolith: staff control panel, client portal and API in one codebase
- **web**: apache or nginx with php-fpm
- **database**: MySQL/MariaDB with InnoDB
- **jobs**: cron scripts (fetch_email, SLA escalation, overdue and task passes) per NF01
- **mail**: POP3/IMAP inbound fetch and SMTP outbound for ticket-by-email
- **api**: REST-style API authenticated by key bound to source IP
- `D01` Monolithic PHP app plus cron scripts, no queue workers or service split
  - because: osTicket targets simple shared-hosting style deployments; cron passes satisfy NF01 bounded-batch processing
  - rejected: microservices or a mandatory message broker
  - accepted_loss: long-running work must fit cron batch bounds
  - revisit_when: deployment constraints require asynchronous job queues
- `D02` Bitmask flags for permissions, ticket states and entity options
  - because: upstream convention packs state and capability into integer flag columns
  - rejected: normalized enum tables for every flag combination
  - accepted_loss: flag semantics are implicit; see assumption A03 on the priority-escalation check
  - revisit_when: flag combinations become unmanageable
- `D03` Ticket filters as declarative match-rules plus ordered actions
  - because: automated triage (assign, reject, tag, canned reply) is data-driven per installation
  - rejected: hardcoded event hooks per use case
  - accepted_loss: complex conditions need many FilterRule rows
  - revisit_when: rule expressiveness blocks real automation needs
- `D04` Thread model unifying replies, notes, referrals and audit events
  - because: NF03 requires every state change to leave reconstructible history
  - rejected: separate audit log plus message tables
  - accepted_loss: thread entries are polymorphic across object types
  - revisit_when: audit requirements demand a dedicated immutable log

## Data model
- **Ticket**: id, number, user_id, status_id, dept_id, sla_id, topic_id, staff_id, team_id, email_id, source, isoverdue, isanswered, duedate, est_duedate, closed, reopened, lastupdate, created
  - user_id -> User (many-to-one)
  - status_id -> TicketStatus (many-to-one)
  - dept_id -> Department (many-to-one)
  - sla_id -> SlaPlan (many-to-one)
  - staff_id -> Staff (many-to-one)
  - team_id -> Team (many-to-one)
  - ticket_id -> TicketDue (one-to-many)
  - thread_id -> Collaborator (one-to-many)
- **TicketStatus**: id, name, state, flags, sort
- **Thread**: id, object_id, object_type
- **ThreadEntry**: id, thread_id, type, staff_id, user_id, poster, body, created
  - thread_id -> Thread (many-to-one)
  - staff_id -> Staff (many-to-one)
  - user_id -> User (many-to-one)
- **ThreadReferral**: id, thread_id, object_type, object_id, created
  - thread_id -> Thread (many-to-one)
- **Collaborator**: id, thread_id, user_id, isactive, created
  - thread_id -> Thread (many-to-one)
  - user_id -> User (many-to-one)
- **SlaPlan**: id, name, grace_period, schedule_id, flags, isactive, notes
  - schedule_id -> BusinessHoursSchedule (many-to-one)
  - sla_id -> Ticket (one-to-many)
  - sla_id -> TicketDue (one-to-many)
  - sla_id -> Department (one-to-many)
  - sla_id -> Filter (one-to-many)
- **BusinessHoursSchedule**: id, name, timezone_id, description
- **TicketDue**: ticket_id, sla_id, duedate, est_duedate, isoverdue
  - ticket_id -> Ticket (many-to-one)
  - sla_id -> SlaPlan (many-to-one)
- **Department**: id, name, manager_id, sla_id, email_id, tpl_id, flags, ispublic, ticket_auto_response, message_auto_response
  - manager_id -> Staff (many-to-one)
  - sla_id -> SlaPlan (many-to-one)
  - dept_id -> Staff (one-to-many)
  - dept_id -> DeptAccess (one-to-many)
  - dept_id -> Ticket (one-to-many)
  - dept_id -> Filter (one-to-many)
  - dept_id -> CannedResponse (one-to-many)
- **Staff**: id, dept_id, role_id, username, email, isactive, isadmin, onvacation, assigned_only, isvisible, signature, max_page_size
  - dept_id -> Department (many-to-one)
  - role_id -> Role (many-to-one)
  - staff_id -> DeptAccess (one-to-many)
  - staff_id -> TeamMembership (one-to-many)
  - staff_id -> Ticket (one-to-many)
  - staff_id -> ThreadEntry (one-to-many)
- **Team**: id, name, isenabled, notes
  - team_id -> TeamMembership (one-to-many)
  - team_id -> Ticket (one-to-many)
  - team_id -> Filter (one-to-many)
- **Role**: id, name, permissions, flags
- **DeptAccess**: id, staff_id, dept_id, role_id, flags
  - staff_id -> Staff (many-to-one)
  - dept_id -> Department (many-to-one)
  - role_id -> Role (many-to-one)
- **TeamMembership**: id, team_id, staff_id, flags
  - team_id -> Team (many-to-one)
  - staff_id -> Staff (many-to-one)
- **User**: id, org_id, default_email_id, name, flags, created, updated
  - org_id -> Organization (many-to-one)
  - user_id -> UserAccount (one-to-one)
  - user_id -> UserEmail (one-to-many)
  - user_id -> OrganizationMembership (one-to-many)
  - user_id -> Ticket (one-to-many)
  - user_id -> ThreadEntry (one-to-many)
  - user_id -> Collaborator (one-to-many)
  - user_id -> OrgCollaborator (one-to-many)
- **UserAccount**: id, user_id, username, status, timezone_id, lang, registered
  - user_id -> User (many-to-one)
- **Organization**: id, name, manager, domain, account_manager_id, sharing, flags, created, updated
  - org_id -> User (one-to-many)
  - org_id -> OrganizationMembership (one-to-many)
- **UserEmail**: id, user_id, address
  - user_id -> User (many-to-one)
- **OrganizationMembership**: org_id, user_id
  - org_id -> Organization (many-to-one)
  - user_id -> User (many-to-one)
- **OrgCollaborator**: thread_id, user_id, isactive
  - thread_id -> Thread (many-to-one)
  - user_id -> User (many-to-one)
- **Filter**: id, name, execorder, isactive, target, email_id, match_all_rules, stop_onmatch, reject_ticket, use_replyto_email, disable_autoresponse, dept_id, status_id, priority_id, sla_id, team_id, staff_id, topic_id, canned_response_id
  - filter_id -> FilterRule (one-to-many)
  - filter_id -> FilterAction (one-to-many)
  - dept_id -> Department (many-to-one)
  - status_id -> TicketStatus (many-to-one)
  - sla_id -> SlaPlan (many-to-one)
  - team_id -> Team (many-to-one)
  - staff_id -> Staff (many-to-one)
  - canned_response_id -> CannedResponse (many-to-one)
- **FilterRule**: id, filter_id, what, how, val, isactive
  - filter_id -> Filter (many-to-one)
- **FilterAction**: id, filter_id, type, configuration, sort
  - filter_id -> Filter (many-to-one)
- **CannedResponse**: id, dept_id, title, response, notes, isenabled, created, updated
  - dept_id -> Department (many-to-one)

## Contracts
- Contract `email_ingest` [job] Mail server (POP3/IMAP/SMTP) -> tickets (TKT-R03, CUS-R05)
  - idempotency: messages tracked by message id; re-fetch skips already-imported mail
  - on_failure: fetch errors logged; cron retries on next pass without losing the mailbox cursor
- Contract `ticket_notifications` [job] tickets -> Mail server (POP3/IMAP/SMTP) (TKT-R08, TKT-R10)
  - idempotency: auto-responses suppressed per ticket state; replies sent once per thread entry
  - on_failure: SMTP failure logged; ticket state unchanged and cron/queue retries delivery
- Contract `sla_escalation` [job] sla -> tickets (SLA-R05, SLA-R07, TKT-R11)
  - idempotency: cron pass recomputes due/overdue from schedules; re-runs are idempotent
  - on_failure: failed ticket is skipped and retried on the next cron pass per NF01
- Contract `api_ticket_creation` [http] API clients -> tickets (TKT-R02, TKT-R04)
  - idempotency: API key bound to source IP; duplicate submits create distinct tickets unless client dedupes
- Contract `filter_pipeline` [event] tickets -> filters (FLT-R01, FLT-R04, TKT-R05)
  - idempotency: filters ordered by execorder with stop_onmatch; re-evaluation is deterministic per ticket state
  - on_failure: filter errors logged; ticket creation continues unfiltered rather than blocking intake

---
Gate status: OK
