# Spec (generated; do not edit)

**GLPI is an IT service and asset management platform covering helpdesk tickets, approvals, inventory, contracts and organizational rights.**  (size L)

**Users:** admin: Super-administrator configuring entities, profiles, rules, catalogs and system settings; technician: Staff member whose capabilities come from an assigned profile scoped to entities and groups; requester: End user who creates and follows tickets through the helpdesk interface or email; approver: User or group targeted by a validation step who can accept or refuse an approval request

**Scope:** ITIL object lifecycle for tickets, problems and changes with the shared six-status model and per-profile status matrix; ticket actors of type requester, assignee and observer; followups, tasks, solutions and reminders; approval validation workflows with steps, targets, substitutes and per-step decisions; SLA and OLA application, due-date computation and priority matrix; business rules engine for ITIL objects and inventory assets; asset inventory with main assets, components, states, locations, reservations and consumable stocks; contracts with suppliers, renewals, documents and billable items; entities, users, groups, profiles and rights with entity-recursive scoping

**Out of scope:** authentication backends, sessions, password and token mechanics; inventory agent remote collection internals and agent authentication; mail collector piping and SMTP configuration details; dashboard widgets, search engine internals and reporting aggregation; plugin marketplace install and update mechanics; knowbase article authoring beyond its effect on ticket solving; LDAP, OIDC and SSO provider configuration; planning/calendar scheduling internals; backup, upgrade and installation procedures

## itil (TKT) - Shared lifecycle of ITIL objects (tickets, problems, changes) with status matrix, actors, SLA/OLA deadlines, priority computation and deletion rules.
- **Ticket**: id, name, content, status, priority, urgency, impact, entities_id, users_id_recipient, slas_id, olas_id, locations_id, itilcategories_id, requesttypes_id, date, date_mod
- **Problem**: id, name, content, status, priority, entities_id, users_id_recipient
- **Change**: id, name, content, status, priority, entities_id, users_id_recipient
- **ITILActor**: id, itemtype, items_id, type, users_id, groups_id, suppliers_id, contacts_id
- **SLA**: id, name, definition_time, resolution_time, entities_id
- **OLA**: id, name, ticket_timetoown, entities_id
- **StatusMatrix**: profile_id, itemtype, old_status, new_status
- States Ticket: incoming -> assigned -> planned | waiting -> solved -> closed | incoming
- States Problem: incoming -> assigned -> planned | waiting -> solved -> closed | incoming
- States Change: incoming -> assigned -> planned | waiting -> solved -> closed | incoming
- `TKT-R01` Tickets, problems and changes share the same six statuses incoming, assigned, planned, waiting, solved and closed, and which transitions are legal is controlled by a per-profile status matrix rather than hard-coded transitions.
- `TKT-R02` Every ITIL object records three kinds of actors — requester, assignee and observer — each pointing to a user, group, supplier or contact.
- `TKT-R03` Assigning the first assignee actor on an object moves its status to assigned when that status exists and is allowed by the status matrix.
- `TKT-R04` Removing the last assignee does not automatically change the status; status changes always go through the status matrix check.
- `TKT-R05` A closed object may reopen only through the helpdesk requester flow when the requester has followup rights and the active profile status matrix permits closed to incoming or closed to assigned.
- `TKT-R06` SLA (time to resolve) and OLA (time to own) are attached at creation either explicitly or derived from contracts and items linked to the ticket, computing due dates from the ticket creation date.
- `TKT-R07` Changing the SLA or OLA on an existing ticket recomputes the due-date fields from the original creation date and unsets a manually provided due date when the SLA changes.
- `TKT-R08` Priority is normally computed from urgency and impact through a configured priority matrix; a business rule may force a specific priority and mark the field so later rule passes do not recompute it.
- `TKT-R09` A requester may delete their own ticket from the helpdesk only when the ticket has no followups, no tasks and its modification date equals its creation date; otherwise deletion requires the central delete right.
- `TKT-R10` When global ticket validation is enabled, solving or closing requires an accepted approval request, and the requester acceptance step may be configured separately.
- `TKT-R11` Followup, task, solution and validation records carry visibility flags; private entries are hidden from requesters while public ones are shown.
- `TKT-R12` Each ITIL object type can be restricted by a template that marks fields mandatory, read-only, predefined or hidden, and mandatory fields block submission when empty.
- `TKT-R13` Ticket actors of type group expand to member users at runtime, so group assignment grants rights and visibility to every member of the group.
- `TKT-R14` Setting status to solved or closed triggers satisfaction survey availability and clears or keeps overdue indicators according to the object configuration.
- `TKT-R15` Taking an object into account for time-to-own or time-to-resolve statistics is an explicit action that stamps the first assignment or first public followup date and cannot be applied twice.

**Stories:**
- `TKT-UC01` [P1] Requester opens a ticket that is triaged by rules and assigned (TKT-R01, TKT-R02, TKT-R03, TKT-R06, TKT-R08)
  - Given a new ticket with urgency and impact set, when it is saved, then priority is computed from the priority matrix and SLA due dates are derived from the ticket date
  - Given a ticket with no assignee, when a technician is added as assignee actor, then the status becomes assigned
- `TKT-UC02` [P1] Technician solves and closes a ticket while requester can reopen it (TKT-R01, TKT-R05, TKT-R14)
  - Given a solved ticket, when the profile matrix allows solved to closed, then a technician with update rights can close it
  - Given a closed ticket with no followups, when the requester posts a message in the helpdesk, then the ticket reopens to incoming or assigned per the matrix
- `TKT-UC03` [P1] Ticket requires approval before closing (TKT-R10, TKT-R11)
  - Given global validation enabled and a pending validation request, when an approver refuses, then the ticket stays open and the requester sees the refusal
  - Given an approved validation, when the technician solves the ticket, then the close proceeds
- `TKT-UC04` [P2] Technician restricts ticket fields via template (TKT-R12)
  - Given a template marking category mandatory, when a requester submits without it, then the submission is rejected
- `TKT-UC05` [P2] SLA change recomputes deadlines (TKT-R06, TKT-R07)
  - Given a ticket with an SLA due date, when the technician changes the SLA, then due dates recompute from the creation date

## collaboration (COL) - Working records attached to ITIL objects — followups, tasks, solutions, reminders, approval validations and satisfaction surveys.
- **ITILFollowup**: id, itemtype, items_id, users_id, requesttypes_id, begin, end, content, is_private, sourceitems_id
- **TicketTask**: id, itemtype, items_id, users_id_tech, users_id_editor, state, actiontime, begin, end, content, is_private
- **ITILSolution**: id, itemtype, items_id, solutiontypes_id, content, is_private
- **ITILReminder**: id, itemtype, items_id, users_id, date, content, is_private
- **TicketValidation**: id, itemtype, items_id, users_id, status, comment_submission, comment_validation
- **TicketValidationStep**: id, tickets_validations_id, users_id_validate, users_id_substitute, step, status, comment
- **TicketSatisfaction**: id, tickets_id, users_id, type, date, answer, satisfaction
- States TicketTask: todo -> in_progress -> done
- States TicketValidation: waiting -> accepted | refused
- `COL-R01` A followup is a dated entry on an ITIL object marked public or private; private followups are hidden from requesters and observers without technician rights.
- `COL-R02` Adding a public followup by a requester or technician notifies the object's actors according to the notification rules of the object type.
- `COL-R03` A task belongs to an ITIL object, has an assignee technician and an editor, an estimated action time, a begin/end window and a state, and its private flag controls requester visibility.
- `COL-R04` Task state moves through todo, in progress and done, and changing it requires the task update right.
- `COL-R05` An object cannot be marked solved while it still has open tasks unless the configuration allows ignoring them.
- `COL-R06` A solution is a reusable or one-off answer attached to the object with a solution type and visibility flag; private solutions are not exposed to requesters.
- `COL-R07` A reminder schedules a follow-up note for a user at a given date on the object and can be private.
- `COL-R08` An approval request targets users or groups chosen directly, by requester/assignee supervisor, by responsible or by validation steps, and records the requester who asked for it.
- `COL-R09` Each validation request aggregates per-step answers; the request is accepted only when every required step is accepted and refused as soon as any step refuses.
- `COL-R10` An approver who is unavailable can be substituted by a configured substitute who inherits the right to answer that step.
- `COL-R11` Only the target user, a member of a target group, or the designated substitute may answer a validation step; answering twice or answering after the request closed is rejected.
- `COL-R12` The satisfaction survey is offered to the requester after the object is solved or closed and records a rating plus free-text answer per survey type.
- `COL-R13` All collaboration entries are written to the object history so the timeline of the ticket is reconstructible.
- `COL-R14` Copying a solution or followup to the knowbase requires explicit action and stores a reference rather than duplicating content.
- `COL-R15` Time spent on tasks is tracked through begin/end dates and action time, feeding per-technician workload reports.

**Stories:**
- `COL-UC01` [P1] Technician works a ticket with followups and a task (COL-R01, COL-R03, COL-R04)
  - Given an assigned ticket, when the technician adds a private followup and a task in progress, then the requester sees neither the private note nor the task details
  - Given a task moved to done, when the last open task completes, then the ticket can be solved
- `COL-UC02` [P1] Approval gates ticket resolution (COL-R08, COL-R09, COL-R11)
  - Given a ticket routed to a validation group, when one member accepts and another refuses, then the request is refused
  - Given a validation request targeted at a group, when a non-member tries to answer, then the answer is rejected
- `COL-UC03` [P2] Requester answers satisfaction survey (COL-R12)
  - Given a solved ticket, when the requester submits a rating, then the satisfaction record is stored against the ticket
- `COL-UC04` [P2] Approver on leave delegates via substitute (COL-R10, COL-R11)
  - Given a validation step with a configured substitute, when the substitute answers, then the answer is accepted as the step's decision

## catalog (CAT) - Catalog objects that classify and prefill ITIL work — categories, request types, templates and recurrent tickets.
- **ITILCategory**: id, name, knowbaseitemcategories_id, entities_id, is_helpdeskvisible, is_incident, is_problem, is_change
- **RequestType**: id, name, is_helpdeskvisible
- **ITILTemplate**: id, name, itemtype, entities_id
- **TicketTemplate**: id, name, itemtype, predefined_fields, mandatory_fields, readonly_fields, hidden_fields
- **TicketRecurrent**: id, name, itemtype, frequency, begin, end, next_create, status, users_id, requesttypes_id
- States TicketRecurrent: active -> paused | ended
- `CAT-R01` ITIL categories form a tree per entity and can be flagged visible in the helpdesk and applicable to incidents, problems or changes independently.
- `CAT-R02` Request types classify the origin of a request and can be hidden from the helpdesk.
- `CAT-R03` A template binds to an ITIL object type and carries four field sets — predefined values, mandatory fields, read-only fields and hidden fields — applied when the object is created from it.
- `CAT-R04` Mandatory template fields reject submission while empty; read-only fields cannot be changed by the user; hidden fields are removed from forms and forced to their default.
- `CAT-R05` Templates can be scoped to entities and restricted by profile rights, so different entities expose different forms.
- `CAT-R06` A recurrent ticket is a template-like definition with frequency, begin/end window, next generation date, status, requester and request type that spawns child tickets on schedule.
- `CAT-R07` Each generated child ticket inherits actors, category, urgency, impact and content from the recurrent definition and is linked back to it.
- `CAT-R08` A recurrent definition can be paused or ended; ended or past-window definitions stop generating children.
- `CAT-R09` Category visibility in the helpdesk controls which categories a requester may pick; technicians see all categories allowed by their entity.
- `CAT-R10` Deleting a category that is still referenced by tickets is blocked until references are removed, because referential integrity is enforced by usage checks.
- `CAT-R11` Templates and recurrent definitions are per object type, so a ticket template cannot be applied to a change.
- `CAT-R12` Predefined template fields may include actors, category, urgency, impact and content, seeding the new object before user edits.

**Stories:**
- `CAT-UC01` [P1] Requester submits a categorized ticket from the helpdesk (CAT-R01, CAT-R09, CAT-R04)
  - Given a category flagged helpdesk-visible, when the requester picks it, then the ticket is created under that category
  - Given a hidden-from-helpdesk category, when the requester lists categories, then it does not appear
- `CAT-UC02` [P1] Technician uses a template to prefill a ticket (CAT-R03, CAT-R04, CAT-R12)
  - Given a template with mandatory category and predefined urgency, when applied, then urgency is prefilled and an empty category blocks submission
- `CAT-UC03` [P2] Monthly recurrent ticket generates children (CAT-R06, CAT-R07, CAT-R08)
  - Given an active monthly recurrent with next date today, when the cron pass runs, then a child ticket is created and the next date advances
  - Given a paused recurrent, when the cron pass runs, then no child is generated

## assets (AST) - Asset inventory — main assets (computers, network gear, printers, phones) with component inventory, admin-defined states, locations, reservations and consumable stocks.
- **MainAsset**: id, name, itemtype, entities_id, states_id, locations_id, groups_id_tech, users_id, date_mod, is_recursive
- **InventoryAsset**: id, itemtype, items_id, name, serial, otherserial, states_id, locations_id
- **State**: id, name, is_purgeable
- **Location**: id, name, completename, entities_id, is_recursive
- **Reservation**: id, itemtype, items_id, users_id, entities_id, date_begin, date_end, group, comment
- **ConsumableItem**: id, name, consumableitemtypes_id, entities_id, is_orderable, alert_threshold
- States Reservation: booked -> active -> ended
- `AST-R01` Every inventory item has a state chosen from an admin-defined list of State records; states are data, not a fixed enum, and a default state can be configured per entity.
- `AST-R02` Main assets (computers, printers, network equipment, PDUs, phones, generic assets) hold detail inventory records — processors, memory, drives, network cards, operating systems, software versions and more — as child component rows.
- `AST-R03` Each inventory row can carry its own state, location and serial numbers, independent of the parent asset.
- `AST-R04` Locations form a tree per entity with recursive visibility, so an asset placed in a child location inherits the parent's visibility scope.
- `AST-R05` Assigning an asset to a user or a technician group restricts who can update or delete it beyond generic inventory rights.
- `AST-R06` A reservation binds a user to a reservable item for a begin/end window; overlapping reservations of the same item in the same window are rejected, and each reservation gets a unique random group id.
- `AST-R07` Users can only create reservations for themselves unless they hold the reservation create right; the reservation creator defaults to the logged user.
- `AST-R08` Reservation visibility: a user sees their own reservations plus those of items they may view; comments are hidden from non-owners without read rights.
- `AST-R09` Consumable items are orderable stock entries with a per-entity alert threshold; a cron job raises alerts when the remaining quantity drops below the threshold.
- `AST-R10` Deleting an asset or state that is still referenced by tickets, contracts or other objects is blocked by usage checks unless the object is purgeable.
- `AST-R11` Asset states marked purgeable can be removed even when referenced, purging the reference instead of blocking.
- `AST-R12` Remote inventory agents report hardware and software inventories that are merged into main assets by matching rules, updating fields only where the agent data is newer or explicitly allowed.
- `AST-R13` Software inventory on an asset is normalized against a software catalog with versions, so licenses and installations can be reconciled.
- `AST-R14` Network ports and connections are modeled as first-class inventory objects so cabling between assets is traceable.
- `AST-R15` Bulk actions on assets — state change, location move, deletion — apply the same per-item rights and history logging as single edits.

**Stories:**
- `AST-UC01` [P1] Technician registers a computer with full component inventory (AST-R02, AST-R03, AST-R04)
  - Given a new computer asset, when components are added, then each component keeps its own serial and state
  - Given the asset placed in a child location, when listing by parent location, then the asset appears through recursive visibility
- `AST-UC02` [P1] User reserves an asset without double-booking (AST-R06, AST-R07)
  - Given an asset reserved 09:00-10:00, when another user reserves 09:30-10:30, then the second reservation is rejected
  - Given a reservation created by a plain user, when saved, then the user is forced to be the creator
- `AST-UC03` [P2] Consumable stock alert (AST-R09)
  - Given a consumable below its entity threshold, when the cron pass runs, then an alert is generated for managers
- `AST-UC04` [P2] Agent inventory merges into existing asset (AST-R12, AST-R13)
  - Given a known computer reported by an agent, when the import runs, then fields are updated without duplicating the asset

## contracts (CON) - Contracts with suppliers — validity windows, renewal modes, alerts, linked items and documents.
- **Contract**: id, name, contracttypes_id, suppliers_id, entities_id, begin_date, duration, periodicity, end_date, renewal, alert, is_deleted, billable
- **Contract_Item**: id, contracts_id, itemtype, items_id
- **Contract_User**: id, contracts_id, users_id
- **Contract_Supplier**: id, contracts_id, suppliers_id
- **Supplier**: id, name, suppliers_id, entities_id, is_recursive
- **ContractCost**: id, contracts_id, begin_date, end_date, value
- States Contract: draft -> active -> expired | renewed
- `CON-R01` A contract has a begin date, a duration in the contract type's periodicity unit and an optional end date; end date is derived from begin plus duration when not set explicitly.
- `CON-R02` Contract renewal modes are never, tacit and express; tacit renewals auto-extend while express renewals require a new period value.
- `CON-R03` Each contract carries an alert configuration controlling notice and end warnings computed against the entity default alert days.
- `CON-R04` Renewing or editing begin date and duration clears pending end and notice alerts so they are recomputed.
- `CON-R05` Contracts link to assets through contract items, so an asset can be traced to its purchasing contract.
- `CON-R06` Contracts can name responsible users and additional suppliers, and each link is stored as a relation row.
- `CON-R07` A supplier is an organization record with its own entity scope, contacts and recursive visibility, reused by tickets, assets and contracts.
- `CON-R08` Contract costs are periodized entries with begin/end dates and a value, enabling cost-over-time reporting per contract.
- `CON-R09` Documents can be attached to a contract and are subject to the same entity visibility as the contract.
- `CON-R10` Contract types define whether the contract is billable and which periodicity unit duration uses, so the same fields behave differently per type.
- `CON-R11` Deleting a contract used by tickets or assets is a soft delete that keeps referential links readable.
- `CON-R12` Alerts for expiring contracts are raised by scheduled jobs against the contract alert configuration, and each alert links back to the contract.

**Stories:**
- `CON-UC01` [P1] Technician registers a yearly maintenance contract for a supplier (CON-R01, CON-R02, CON-R05, CON-R07)
  - Given a contract with begin date and 12-month duration, when saved, then the end date is computed and linked assets appear under the contract
- `CON-UC02` [P1] Expiring contract raises alerts (CON-R03, CON-R12)
  - Given a contract inside its notice window, when the alert job runs, then a notice alert is created for the responsible users
- `CON-UC03` [P2] Contract renewed tacitly (CON-R02, CON-R04)
  - Given a tacit-renewal contract past end date, when renewal is processed, then a new period is appended and stale alerts cleared

## organization (ORG) - Organizational structure — entities as a visibility tree, users, groups, profiles with per-itemtype rights and delegation.
- **Entity**: id, name, completename, entities_id, sons_ids, comment, is_recursive
- **User**: id, name, realname, firstname, profiles_id, entities_id, is_active
- **Group**: id, name, completename, groups_id, entities_id, is_usergroup
- **Profile**: id, name, interface, rights, statusmatrix
- **User_Group**: id, users_id, groups_id
- **Entity_Group**: id, entities_id, groups_id
- **Delegation**: id, users_id, users_id_delegate, begin_date, end_date
- States Entity: root -> child -> grandchild
- `ORG-R01` Entities form a tree; a user belongs to one entity and, when recursive access is granted, can see and act on objects of descendant entities.
- `ORG-R02` Profiles bundle rights per itemtype per interface (central, helpdesk, self-service, API) and a status matrix controlling allowed status transitions for that profile.
- `ORG-R03` Effective rights for an object are the intersection of profile rights, entity reachability and group membership; missing any layer denies the action.
- `ORG-R04` Groups can contain users and belong to entities; group membership expands the rights and actor visibility of its members.
- `ORG-R05` A group marked as user group is used for self-service scenarios where members act as end users.
- `ORG-R06` A user can delegate their rights to another user for a bounded date window; the delegate inherits the delegator's effective rights only inside the window.
- `ORG-R07` Deactivating a user blocks login and removes them from actor pickers while preserving history references.
- `ORG-R08` Deleting a user is refused while the user is referenced by tickets, assets or contracts unless the references are reassigned first.
- `ORG-R09` Entity deletion is recursive-safe: an entity with children or objects cannot be deleted until they are moved or removed.
- `ORG-R10` Profiles can be cloned and restricted per interface so the same rights bundle behaves differently in central, helpdesk and API contexts.
- `ORG-R11` Root entity administrators see all entities; non-root entity admins are confined to their subtree.
- `ORG-R12` The helpdesk interface exposes only the subset of rights flagged for that interface, so a technician's central-only rights do not leak into the requester portal.

**Stories:**
- `ORG-UC01` [P1] Multi-entity technician works inside subtree (ORG-R01, ORG-R03, ORG-R04)
  - Given a technician in entity B with recursive access, when listing tickets, then tickets of child entities of B appear but sibling entities do not
- `ORG-UC02` [P1] User delegates rights during absence (ORG-R06)
  - Given a delegation from Monday to Friday, when the delegate acts on Thursday, then actions are permitted; on Saturday they are denied
- `ORG-UC03` [P2] Admin clones profile for helpdesk-only technicians (ORG-R02, ORG-R10, ORG-R12)
  - Given a cloned profile with interface helpdesk, when the user opens the central console, then central-only rights are not granted

## rules (RUL) - Rule engine that classifies and mutates ITIL objects and inventory assets on creation or update — criteria-based matching with ordered actions.
- **RuleTicket**: id, name, match, is_active, entities_id, is_recursive
- **RuleProblem**: id, name, match, is_active, entities_id
- **RuleChange**: id, name, match, is_active, entities_id
- **RuleAsset**: id, name, match, is_active, entities_id
- **Rule**: id, name, match, is_active, entities_id
- **RuleCriteria**: id, rules_id, criteria, pattern, condition, condition2
- **RuleAction**: id, rules_id, action_type, field, value
- States Rule: draft -> active -> disabled
- `RUL-R01` Rules exist per target type — ticket, problem, change and asset — and each rule declares whether it runs on object creation, on update, or both.
- `RUL-R02` A rule matches when all its criteria match the object fields; criteria support regex patterns, ranges and comparisons against fields like urgency, impact, category, requester or entity.
- `RUL-R03` When several rules match, they are evaluated in priority order and later rules may override earlier assignments unless an action is marked to stop processing.
- `RUL-R04` Rule actions assign fields, compute values, add validation requests, assign actors or append followups; each action names a target field and a value.
- `RUL-R05` An action that forces the status field marks the object so the automatic status computation is skipped for that save.
- `RUL-R06` Impact and urgency set by rules can trigger priority recomputation through the configured priority matrix unless a rule already forced the priority.
- `RUL-R07` Rules scoped to an entity apply to that entity and, when recursive, to descendant entities.
- `RUL-R08` Rule authors can preview a rule against sample data to see which actions would fire before activating it.
- `RUL-R09` Rules can inject approval requests targeting users, groups, supervisors or responsible parties, turning classification into a workflow gate.
- `RUL-R10` Asset rules assign states, locations and technician groups during inventory import, so scanned devices are automatically placed.
- `RUL-R11` Rule changes take effect on the next matching create or update; already-saved objects are not retroactively modified.
- `RUL-R12` Rule definitions and their criteria/actions are stored as structured rows, so rules can be exported, cloned and audited.
- `RUL-R13` A rule marked inactive or outside its entity scope never fires, regardless of matching criteria.

**Stories:**
- `RUL-UC01` [P1] Incoming ticket auto-categorized and assigned by rules (RUL-R01, RUL-R02, RUL-R04, RUL-R07)
  - Given a rule matching requester domain and urgency critical, when a ticket arrives, then category, assignee group and priority are set automatically
- `RUL-UC02` [P1] Rule forces status and skips recomputation (RUL-R05, RUL-R03)
  - Given a rule that assigns status waiting, when applied, then the object's status stays waiting even if actor changes would normally move it
- `RUL-UC03` [P2] Inventory import auto-places assets (RUL-R10, RUL-R11)
  - Given an asset rule mapping model prefix to a location, when a new asset of that model is imported, then its location and state are set

## Non-functional
- `NF01` Rights are evaluated server-side per object by combining the active profile's per-itemtype rights with entity and group membership, falling back to a deny when the entity is not reachable.
- `NF02` Every create, update and delete on domain objects writes a history entry capturing the actor, timestamp and changed fields, so ticket and asset history is reconstructible.
- `NF03` A single database transaction wraps multi-entity writes such as ticket plus actors plus followups so partial failures roll back.
- `NF04` Status transitions are not enforced by a state machine; they are allowed or denied by a configurable status matrix stored per profile, making the matrix itself a security boundary.
- `NF05` Scheduled cron tasks drive recurring computations such as SLA escalation checks, alert generation for contract and consumable deadlines, and recurring ticket generation.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream glpi-project/glpi at commit 630296a44a445e5cc3b29c5e9d2e6a7a199d18a4 on the default branch 12.0/bugfixes.
- `A02` Coverage targets the business behavior of the helpdesk, inventory, contract and administration modules; presentation, plugin runtime and installer internals are out of scope.
- `A03` GLPI is deployed as a single instance serving many organizations modeled as entities inside one database, so tenant isolation is realized through entity-scoped rights rather than separate databases.
- `A04` The new REST/GraphQL API mirrors the same rights and business rules as the web UI; extraction focuses on the shared service layer rather than endpoint parity.

## Constraints
- **team**: GLPI project (tecnick.com) open-source community with corporate backing
- **deadline**: na: long-lived ITSM product without a delivery deadline
- **budget_monthly**: na: open-source project without paid hosting budget
- **infra_allowed**: ['PHP >=8.3 web application on Apache/nginx with PHP-FPM', 'MariaDB/MySQL via mysqli', 'single-instance multi-entity deployment', 'cron-driven scheduled jobs', 'plugin marketplace extensions']
- **infra_forbidden**: ['microservices or service-mesh topology', 'Kubernetes as a deployment requirement', 'external message broker dependency', 'Elasticsearch as a required store']

## Technical plan
- **backend**: PHP >=8.3 monolith: front/controller + inc/ engine with manager/repository-style service layer
- **database**: MariaDB/MySQL via mysqli (single database, entity-based multi-tenancy inside one schema)
- **api**: in-app REST API plus GraphQL (webonyx/graphql-php) mirroring the same rights and rules as the web UI
- **frontend**: legacy PHP-rendered pages plus Angular admin frontend served under /admin
- **extensions**: plugin marketplace system loading PHP plugins into the same runtime
- **jobs**: cron entry points driving SLA escalation, deadline alerts and recurrent ticket generation (NF05)
- `D01` Model multi-tenancy as an Entity tree inside one database with entity-recursive rights instead of per-tenant databases
  - because: A03 and ORG-R01 to ORG-R03 make entity reachability the isolation boundary; constraints.infra_allowed allows a single-instance deployment
  - rejected: separate databases or schemas per organization
  - accepted_loss: every query must apply entity scoping; a missed scope leaks across entities
  - revisit_when: a deployment requires hard tenant isolation for compliance
- `D02` Evaluate status transitions through a per-profile configurable status matrix rather than a fixed state machine
  - because: NF04 makes the matrix itself a security boundary; TKT-R01 fixes the six shared statuses while profiles decide allowed moves
  - rejected: a hard-coded finite-state machine per object type
  - accepted_loss: misconfigured matrices can permit unexpected transitions; validation is data, not code
  - revisit_when: audit requirements demand enforced state invariants beyond the matrix
- `D03` Route all object mutations through a common engine that writes history entries and honors rule-engine actions
  - because: NF02 requires reconstructible history and NF03 requires transactional multi-entity writes; RUL-R04 to RUL-R06 let rules assign fields and force statuses during the same commit
  - rejected: per-controller ad-hoc writes that skip history or rules
  - accepted_loss: the shared engine is a bottleneck and a single point where bypasses must be prevented
  - revisit_when: a second write path (e.g. bulk import) cannot reuse the engine
- `D04` Expose the same business layer through REST and GraphQL APIs with identical rights checks as the HTML UI
  - because: A04 states API parity is a goal; ORG-R03 rights resolution is shared so API clients cannot exceed UI permissions
  - rejected: a separate API-only authorization model
  - accepted_loss: API surface must be kept in lockstep with engine changes, slowing feature delivery
  - revisit_when: API and UI requirements diverge enough to justify separate models

## Data model
- **Entity**: id, name, completename, entities_id, sons_ids, comment, is_recursive
  - entities_id -> Entity (many-to-one)
- **User**: id, name, realname, firstname, profiles_id, entities_id, is_active
  - profiles_id -> Profile (many-to-one)
  - entities_id -> Entity (many-to-one)
- **Group**: id, name, completename, groups_id, entities_id, is_usergroup
  - groups_id -> Group (many-to-one)
  - entities_id -> Entity (many-to-one)
- **Profile**: id, name, interface, rights, statusmatrix
- **User_Group**: id, users_id, groups_id
  - users_id -> User (many-to-one)
  - groups_id -> Group (many-to-one)
- **Entity_Group**: id, entities_id, groups_id
  - entities_id -> Entity (many-to-one)
  - groups_id -> Group (many-to-one)
- **Delegation**: id, users_id, users_id_delegate, begin_date, end_date
  - users_id -> User (many-to-one)
  - users_id_delegate -> User (many-to-one)
- **Ticket**: id, name, content, status, priority, urgency, impact, entities_id, users_id_recipient, slas_id, olas_id, locations_id, itilcategories_id, requesttypes_id, date, date_mod
  - entities_id -> Entity (many-to-one)
  - users_id_recipient -> User (many-to-one)
  - slas_id -> SLA (many-to-one)
  - olas_id -> OLA (many-to-one)
  - locations_id -> Location (many-to-one)
  - itilcategories_id -> ITILCategory (many-to-one)
  - requesttypes_id -> RequestType (many-to-one)
- **Problem**: id, name, content, status, priority, entities_id, users_id_recipient
  - entities_id -> Entity (many-to-one)
  - users_id_recipient -> User (many-to-one)
- **Change**: id, name, content, status, priority, entities_id, users_id_recipient
  - entities_id -> Entity (many-to-one)
  - users_id_recipient -> User (many-to-one)
- **ITILActor**: id, itemtype, items_id, type, users_id, groups_id, suppliers_id, contacts_id
  - users_id -> User (many-to-one)
  - groups_id -> Group (many-to-one)
  - suppliers_id -> Supplier (many-to-one)
- **SLA**: id, name, definition_time, resolution_time, entities_id
  - entities_id -> Entity (many-to-one)
- **OLA**: id, name, ticket_timetoown, entities_id
  - entities_id -> Entity (many-to-one)
- **StatusMatrix**: profile_id, itemtype, old_status, new_status
  - profile_id -> Profile (many-to-one)
- **ITILFollowup**: id, itemtype, items_id, users_id, requesttypes_id, begin, end, content, is_private, sourceitems_id
  - users_id -> User (many-to-one)
  - requesttypes_id -> RequestType (many-to-one)
- **TicketTask**: id, itemtype, items_id, users_id_tech, users_id_editor, state, actiontime, begin, end, content, is_private
  - users_id_tech -> User (many-to-one)
  - users_id_editor -> User (many-to-one)
- **ITILSolution**: id, itemtype, items_id, solutiontypes_id, content, is_private
- **ITILReminder**: id, itemtype, items_id, users_id, date, content, is_private
  - users_id -> User (many-to-one)
- **TicketValidation**: id, itemtype, items_id, users_id, status, comment_submission, comment_validation
  - users_id -> User (many-to-one)
- **TicketValidationStep**: id, tickets_validations_id, users_id_validate, users_id_substitute, step, status, comment
  - tickets_validations_id -> TicketValidation (many-to-one)
  - users_id_validate -> User (many-to-one)
  - users_id_substitute -> User (many-to-one)
- **TicketSatisfaction**: id, tickets_id, users_id, type, date, answer, satisfaction
  - tickets_id -> Ticket (many-to-one)
  - users_id -> User (many-to-one)
- **MainAsset**: id, name, itemtype, entities_id, states_id, locations_id, groups_id_tech, users_id, date_mod, is_recursive
  - entities_id -> Entity (many-to-one)
  - states_id -> State (many-to-one)
  - locations_id -> Location (many-to-one)
  - groups_id_tech -> Group (many-to-one)
- **InventoryAsset**: id, itemtype, items_id, name, serial, otherserial, states_id, locations_id
  - states_id -> State (many-to-one)
  - locations_id -> Location (many-to-one)
- **State**: id, name, is_purgeable
- **Location**: id, name, completename, entities_id, is_recursive
  - entities_id -> Entity (many-to-one)
- **Reservation**: id, itemtype, items_id, users_id, entities_id, date_begin, date_end, group, comment
  - users_id -> User (many-to-one)
  - entities_id -> Entity (many-to-one)
- **ConsumableItem**: id, name, consumableitemtypes_id, entities_id, is_orderable, alert_threshold
  - entities_id -> Entity (many-to-one)
- **ITILCategory**: id, name, knowbaseitemcategories_id, entities_id, is_helpdeskvisible, is_incident, is_problem, is_change
  - entities_id -> Entity (many-to-one)
- **RequestType**: id, name, is_helpdeskvisible
- **ITILTemplate**: id, name, itemtype, entities_id
  - entities_id -> Entity (many-to-one)
- **TicketTemplate**: id, name, itemtype, predefined_fields, mandatory_fields, readonly_fields, hidden_fields
- **TicketRecurrent**: id, name, itemtype, frequency, begin, end, next_create, status, users_id, requesttypes_id
  - users_id -> User (many-to-one)
  - requesttypes_id -> RequestType (many-to-one)
- **Contract**: id, name, contracttypes_id, suppliers_id, entities_id, begin_date, duration, periodicity, end_date, renewal, alert, is_deleted, billable
  - suppliers_id -> Supplier (many-to-one)
  - entities_id -> Entity (many-to-one)
- **Contract_Item**: id, contracts_id, itemtype, items_id
  - contracts_id -> Contract (many-to-one)
- **Contract_User**: id, contracts_id, users_id
  - contracts_id -> Contract (many-to-one)
  - users_id -> User (many-to-one)
- **Contract_Supplier**: id, contracts_id, suppliers_id
  - contracts_id -> Contract (many-to-one)
  - suppliers_id -> Supplier (many-to-one)
- **Supplier**: id, name, suppliers_id, entities_id, is_recursive
  - entities_id -> Entity (many-to-one)
  - suppliers_id -> Supplier (many-to-one)
- **ContractCost**: id, contracts_id, begin_date, end_date, value
  - contracts_id -> Contract (many-to-one)
- **RuleTicket**: id, name, match, is_active, entities_id, is_recursive
  - entities_id -> Entity (many-to-one)
- **RuleProblem**: id, name, match, is_active, entities_id
  - entities_id -> Entity (many-to-one)
- **RuleChange**: id, name, match, is_active, entities_id
  - entities_id -> Entity (many-to-one)
- **RuleAsset**: id, name, match, is_active, entities_id
  - entities_id -> Entity (many-to-one)
- **Rule**: id, name, match, is_active, entities_id
  - entities_id -> Entity (many-to-one)
- **RuleCriteria**: id, rules_id, criteria, pattern, condition, condition2
  - rules_id -> Rule (many-to-one)
- **RuleAction**: id, rules_id, action_type, field, value
  - rules_id -> Rule (many-to-one)

## Contracts
- Contract `helpdesk_ticket_lifecycle` [http] itil -> collaboration -> rules -> organization (TKT-R01, TKT-R02, TKT-R03, TKT-R05, TKT-R06, COL-R13)
  - idempotency: na: REST/CRUD mutations are naturally idempotent per request; history entries make effects auditable
- Contract `approval_validation_workflow` [http] collaboration -> itil -> organization (COL-R08, COL-R09, COL-R10, COL-R11)
  - idempotency: per-step answers are idempotent upserts; only authorized targets or substitutes may answer (COL-R11)
- Contract `business_rule_engine` [job] rules -> itil -> assets -> catalog (RUL-R01, RUL-R04, RUL-R05, RUL-R06, RUL-R07)
  - idempotency: rules are re-evaluated deterministically on each object write; force-status actions are marked so status computation runs once (RUL-R05)
  - on_failure: a failing rule is logged and skipped; the object write proceeds without that action rather than aborting the whole transaction
- Contract `inventory_asset_management` [http] assets -> catalog -> organization -> contracts (AST-R01, AST-R02, AST-R04, AST-R06, CAT-R01)
  - idempotency: na: inventory CRUD and reservations are request-idempotent within entity rights
- Contract `contract_lifecycle_jobs` [job] contracts -> organization -> catalog (CON-R01, CON-R04, CON-R05, CON-R08)
  - idempotency: renewal and deadline alerts are recomputed from begin/duration; editing clears pending alerts so cron reruns converge (CON-R04)
  - on_failure: a failed cron pass leaves contract state untouched; the next scheduled run recomputes alerts from stored dates
- Contract `api_surface` [http] glpi api clients -> itil -> assets -> contracts -> organization -> catalog -> rules (ORG-R02, ORG-R03, TKT-R01, AST-R05, CON-R07)
  - idempotency: na: REST and GraphQL mutations share the engine's idempotent write path

---
Gate status: OK
