# Spec (generated; do not edit)

**OpenProject is a Ruby on Rails project management platform where teams track hierarchical work packages with statuses, types, relations and budgets inside projects.**  (size M)

**Users:** admin: Instance administrator with global permissions including type and status management; member: Project member whose role grants work package, budget and cost permissions per project; anonymous: Unauthenticated visitor limited to public projects and work packages

**Scope:** work package entity, required fields, statuses, types, priorities and milestones; work package hierarchy and typed relations with scheduling lag; budgets with material and labor items and spend tracking from time/cost entries; time entries and cost entries with rates and limits; projects, workspace hierarchy, statuses, members and role permissions

**Out of scope:** user authentication, LDAP, SAML, OIDC and API tokens; Gantt/chart rendering, boards, calendar and backlogs UI; meetings, documents, news, forums and wiki modules; notifications, reminders delivery and webhooks; BIM, storages integration and enterprise-only features beyond flags noted; import/export formats and reporting dashboards

## work-packages (WPK) - Core work item with project-scoped sequence identifiers, statuses, types, priorities, milestones and journaled history.
- **WorkPackage**: id, project_id, type_id, status_id, priority_id, parent_id, subject, description, start_date, due_date, done_ratio, estimated_hours, remaining_hours, author_id, reporter_id, assigned_to_id, responsible_id, sequence_number, identifier, created_at, updated_at
- **Status**: id, name, category, position, is_default, is_readonly, default_done_ratio, excluded_from_totals
- **Type**: id, name, position, is_milestone
- **IssuePriority**: id, name, position, is_default
- States Status: to_do -> in_progress -> closed (category drives closed and overdue behavior)
- `WPK-R01` A work package requires subject (max 255 chars unless the type variant defines a replacement), priority, project, type, author and status.
- `WPK-R02` Due date must be on or after the start date when both are set.
- `WPK-R03` A work package's type must be enabled in its project via project type configuration.
- `WPK-R04` A milestone type may not have different start and due dates and may not be a parent of another work package.
- `WPK-R05` A work package's parent must exist, not be itself, share the same project and may not be a milestone.
- `WPK-R06` Statuses belong to category to_do, in_progress or closed; a closed status makes the work package closed and blocks edits, while a readonly status blocks modifications.
- `WPK-R07` done_ratio is an integer percentage 0-100; when the done-ratio-by-status setting is on, the status default_done_ratio overrides the stored value.
- `WPK-R08` Estimated, remaining and derived remaining hours must be zero or positive when set.
- `WPK-R09` A work package is overdue when its due date is before today and it is not closed.
- `WPK-R10` Each work package gets a semantic identifier '<project identifier>-<sequence number>' unique per project, with sequence numbers allocated in atomic blocks and re-allocated when moved to another project.
- `WPK-R11` Renaming a project's identifier rewrites work package identifiers and keeps alias rows so old identifiers keep resolving.
- `WPK-R12` Types and statuses are ordered lists with unique case-insensitive names; the default status cannot be readonly and a status in use cannot be deleted.
- `WPK-R13` Every work package change is journaled with before/after values and supports internal comments visible only to users with the internal-comments permission.

**Stories:**
- `WPK-UC01` [P1] Member creates a work package in a project (WPK-R01, WPK-R03, WPK-R10)
  - Given a project with type enabled, when a member creates a work package, then it receives the next sequence identifier and required fields are enforced
  - Given a type not enabled in the project, when create is attempted, then it is rejected
- `WPK-UC02` [P1] Member moves a work package to a closed status (WPK-R06, WPK-R07)
  - Given an open work package, when its status becomes closed-category, then it is treated as closed and overdue checks stop applying
- `WPK-UC03` [P1] Member builds a work package hierarchy (WPK-R04, WPK-R05)
  - Given two work packages in the same project, when one is set as parent of the other, then the hierarchy is stored
  - Given a milestone, when it is set as parent, then it is rejected
- `WPK-UC04` [P2] Admin configures statuses and types (WPK-R12)
  - Given a status used by work packages, when deletion is attempted, then it is rejected
  - Given two statuses with the same name differing only by case, when saving, then uniqueness is violated
- `WPK-UC05` [P3] Member tracks progress with done ratio and hours (WPK-R07, WPK-R08, WPK-R09)
  - Given done_ratio 101, when saving, then validation rejects it
  - Given a past due date on an open package, when listed, then it is flagged overdue

## relations (REL) - Typed directed relations between work packages including scheduling predecessors, blockers, duplicates and hierarchy.
- **Relation**: id, from_id, to_id, relation_type, lag
- **WorkPackageHierarchy**: ancestor_id, descendant_id, generations
- `REL-R01` Relation types are relates, follows, precedes, blocks, blocked, duplicates, duplicated, includes, partof, requires, required, parent and child, where reversed types are derived views of the same stored relation.
- `REL-R02` Scheduling relations follow a predecessor with a lag in non-working days bounded between -2000 and 2000.
- `REL-R03` A work package's soonest feasible start is the maximum over its scheduling predecessors of predecessor finish plus lag, snapped to the next working day.
- `REL-R04` A work package counts as blocked only when at least one blocking predecessor is still open.
- `REL-R05` Parent-child hierarchy is a dedicated closure-tree relation, not a regular relation row, enabling ancestor and descendant queries.
- `REL-R06` Relations cannot create cycles; closure tree detection rejects a work package becoming its own ancestor.
- `REL-R07` Relations are only visible or creatable between work packages the user can see and edit.
- `REL-R08` Duplicate relations collapse to a single canonical direction so A-duplicates-B and B-duplicated-by-A describe the same edge.

**Stories:**
- `REL-UC01` [P1] Member links a blocking work package (REL-R01, REL-R04)
  - Given open package A and open package B, when A blocks B, then B reports blocked
  - Given A closed, when B is checked, then B is no longer blocked by A
- `REL-UC02` [P1] Scheduler derives earliest start from precedes relations (REL-R02, REL-R03)
  - Given A precedes B with lag 2 over a weekend, when B's earliest start is computed, then it lands on the correct working day
- `REL-UC03` [P2] Member builds subtask hierarchy (REL-R05, REL-R06)
  - Given package C, when it becomes child of B which is child of A, then descendants of A include C
  - Given A as ancestor of B, when B is set as parent of A, then the cycle is rejected

## budgets (BUD) - Project budgets combining a base amount with material and labor line items, tracked against actual spend from time and cost entries.
- **Budget**: id, project_id, author_id, subject, description, fixed_date, base_amount
- **LaborBudgetItem**: id, budget_id, principal_id, hours, amount, comments
- **MaterialBudgetItem**: id, budget_id, cost_type_id, units, amount, comments
- `BUD-R01` A budget requires subject (1-255 chars), project, author and fixed_date.
- `BUD-R02` The planned budget equals base_amount plus the sum of all material and labor budget item costs.
- `BUD-R03` A labor budget item requires a positive hours value and a valid principal, with comments capped at 255 chars.
- `BUD-R04` A material budget item requires a positive units value and a cost type, with comments capped at 255 chars.
- `BUD-R05` Spent amount is the sum of time entries and cost entries linked to the budget's work packages, using overridden costs when present.
- `BUD-R06` Available budget is planned minus spent, and budget_ratio reports the spent share as a rounded whole-number percentage.
- `BUD-R07` Budgets are visible only in projects where the user holds the view_budgets permission, except admins who see all.
- `BUD-R08` Editing budget items is only allowed when the user holds edit_budgets in the budget's project.
- `BUD-R09` Budget item amounts and units are parsed from localized number strings before validation.
- `BUD-R10` Deleting a budget destroys its line items and nullifies the budget reference on work packages.

**Stories:**
- `BUD-UC01` [P1] Member creates a budget with labor and material items (BUD-R01, BUD-R02, BUD-R03, BUD-R04)
  - Given a project, when a budget is created with base amount and items, then planned total equals base plus item costs
  - Given a labor item with zero hours, when saving, then it is rejected
- `BUD-UC02` [P1] Member reviews budget spend against plan (BUD-R05, BUD-R06)
  - Given time and cost entries on linked work packages, when the budget is shown, then spent reflects overridden costs where set
  - Given spent equals planned, when ratio is computed, then it reports 100
- `BUD-UC03` [P2] Member updates existing budget line items (BUD-R08, BUD-R09)
  - Given a member without edit_budgets, when updating items, then changes are not applied

## costs (CST) - Time entries and cost entries logging effort and expenses against work packages, with rates, overridden costs and configurable limits.
- **TimeEntry**: id, user_id, project_id, entity_id, entity_type, spent_on, hours, comments, rate_id, overridden_costs, start_time, end_time, budget_id
- **CostEntry**: id, user_id, logged_by_id, project_id, entity_id, entity_type, cost_type_id, units, spent_on, costs, overridden_costs, comments
- **CostType**: id, name, unit_name, is_default
- **CostRate**: id, name, hourly_rate, project_id
- `CST-R01` A time entry requires user, project, spent_on date and entity; hours are required unless the entry is ongoing.
- `CST-R02` A cost entry requires entity, project, user, logged_by, cost type, units and spent_on date.
- `CST-R03` Entry entity types are restricted to an allowlist of supported types such as work packages.
- `CST-R04` Comments on time entries are capped at 1000 characters and on cost entries at 255.
- `CST-R05` When start and end time tracking is enabled, a time entry must carry a valid integer start time.
- `CST-R06` Effective entry cost prefers overridden_costs over the computed costs value.
- `CST-R07` Instance settings can cap hours per entry, hours per day, restrict logging to working days, forbid past months and limit entries to the user's own working hours.
- `CST-R08` A cost entry without an explicit project inherits the project from its entity.
- `CST-R09` Entries can be linked to a budget and a cost rate; rates may be project-scoped or default hourly rates.
- `CST-R10` Cost types are ordered enumerations that can be marked default, and deleting one in use is rejected.

**Stories:**
- `CST-UC01` [P1] Member logs time against a work package (CST-R01, CST-R07)
  - Given a work package, when a member logs 2 hours, then a time entry exists for that user and date
  - Given hours exceeding the per-entry cap, when saving, then it is rejected
- `CST-UC02` [P1] Member logs a material cost (CST-R02, CST-R06, CST-R08)
  - Given a work package, when a member logs 3 units of a cost type, then a cost entry is created under the work package's project
  - Given overridden costs set, when totals are computed, then the override is used
- `CST-UC03` [P2] Admin configures cost types and rates (CST-R09, CST-R10)
  - Given a cost type used by entries, when deletion is attempted, then it is rejected

## projects (PRJ) - Projects as containers with workspace-type hierarchy, health status codes, enabled types, members and role-based permissions.
- **Project**: id, name, identifier, description, active, public, workspace_type, status_code, parent_id, templated
- **Member**: id, principal_id, project_id, entity_id, entity_type
- **Role**: id, name, builtin, position, permissions
- **MemberRole**: member_id, role_id, inherited_from_id
- States Project: active -> archived (active=false); status_code is a health enum independent of lifecycle
- `PRJ-R01` A project requires a name of at most 255 characters, stored squished, and gets a unique slug identifier used in work package identifiers.
- `PRJ-R02` Projects have a workspace_type of project, program or portfolio, and a parent may only be of an allowed type for that workspace type.
- `PRJ-R03` Project status_code is one of on_track, at_risk, off_track, not_started, finished or discontinued.
- `PRJ-R04` Archiving a project sets active=false; archived projects are excluded from active scopes but data is retained.
- `PRJ-R05` A project is visible only when active and either public, administered, or the user holds a membership.
- `PRJ-R06` A member must have at least one non-inherited role; inherited roles come from parent workspace memberships and cannot be removed individually.
- `PRJ-R07` Roles carry a set of boolean permission flags such as view_work_packages, add_work_packages, edit_work_packages, manage_types and view_budgets.
- `PRJ-R08` Permissions are checked per project; a role's flags only apply inside projects where the member holds that role.
- `PRJ-R09` Members can also be attached to a specific entity such as a work package or version for scoped access.
- `PRJ-R10` Project identifiers are unique and must match a slug-safe format; renaming triggers alias rewrites for work package identifiers.

**Stories:**
- `PRJ-UC01` [P1] Admin creates a project and enables types (PRJ-R01, PRJ-R02, PRJ-R10)
  - Given valid input, when a project is created, then it gets a unique slug identifier and a workspace type
  - Given a portfolio parent, when a project is created under it, then it is allowed; the reverse is rejected
- `PRJ-UC02` [P1] Member accesses project work packages (PRJ-R05, PRJ-R06, PRJ-R07, PRJ-R08)
  - Given a member with view_work_packages role, when listing work packages, then only that project's packages are visible
  - Given a non-member on a private project, when access is attempted, then it is denied
- `PRJ-UC03` [P2] Admin archives a finished project (PRJ-R04)
  - Given an active project, when archived, then it disappears from active listings but its work packages remain

## Non-functional
- `NF01` Work package identifiers use the project identifier slug plus a per-project sequence number, unique on (project_id, sequence_number), with sequence blocks reserved atomically.
- `NF02` Work package hierarchy is stored as a closure tree; hierarchy mutations run inside savepoints so advisory locks do not stall concurrent work package writes.
- `NF03` Budgets and work packages journal every change, keeping an append-only activity history with comments.
- `NF04` All monetary amounts use decimal arithmetic and per-entry overridden costs take precedence over computed costs.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 100897b on dev; coverage is partial (work packages, relations, budgets, costs, projects).
- `A02` Status is_readonly requires an enterprise token upstream; the spec records the flag semantics without gating.
- `A03` Role permissions are boolean flags on roles; builtin roles (anonymous, non-member) are seeded per instance.

## Constraints
- **team**: OpenProject GmbH core team plus community contributors
- **deadline**: na: open-source project with rolling releases
- **budget_monthly**: na: self-hosted open-source deployment; commercial editions are upstream business
- **infra_allowed**: ['PostgreSQL (required)', 'Redis for caching and background jobs', 'Puma application server', 'Docker image deployment']
- **infra_forbidden**: ['MySQL-only persistence', 'SQLite-only persistence', 'proprietary hosted control plane']

## Technical plan
- **backend**: Ruby on Rails monolith (app/ modules) with service objects per domain
- **database**: PostgreSQL with closure-table hierarchy and journaled (audited) writes
- **cache_queue**: Redis plus GoodJob/DelayedJob-style background workers for jobs
- **frontend**: Angular/Rails-served UI plus Primer design system; API-first REST
- **packaging**: Official Docker image and Helm chart for self-hosting
- `D01` Keep a modular Rails monolith with per-domain service objects instead of splitting services
  - because: WPK/PRJ rules need cross-domain transactions (journal, sequence allocation, closure-tree updates) that NF02 requires to run inside savepoints; a monolith keeps those atomic
  - rejected: microservices per domain with distributed transactions
  - accepted_loss: single deployable unit scales vertically before horizontal sharding is needed
  - revisit_when: a single instance can no longer absorb write load or a domain needs independent release cadence
- `D02` Store work package hierarchy as a closure table updated inside savepoints
  - because: WPK-R05 and REL rules require ancestor/descendant queries and hierarchy mutations that must not stall concurrent writes (NF02)
  - rejected: adjacent-list parent_id traversal on every read
  - accepted_loss: closure rows must be maintained on every reparent operation
  - revisit_when: hierarchy depth or write volume makes closure maintenance the bottleneck
- `D03` Journal every work package and budget change in an append-only activity table
  - because: WPK-R13 and BUD rules require before/after history and internal comments; NF03 demands auditable change tracking
  - rejected: relying on database triggers or external audit log only
  - accepted_loss: journal writes add one insert per mutation and storage grows over time
  - revisit_when: journal volume makes reads or storage cost material

## Data model
- **Budget**: id, project_id, author_id, subject, description, fixed_date, base_amount
  - project_id -> Project (many-to-one)
- **LaborBudgetItem**: id, budget_id, principal_id, hours, amount, comments
  - budget_id -> Budget (many-to-one)
- **MaterialBudgetItem**: id, budget_id, cost_type_id, units, amount, comments
  - budget_id -> Budget (many-to-one)
  - cost_type_id -> CostType (many-to-one)
- **TimeEntry**: id, user_id, project_id, entity_id, entity_type, spent_on, hours, comments, rate_id, overridden_costs, start_time, end_time, budget_id
  - project_id -> Project (many-to-one)
  - rate_id -> CostRate (many-to-one)
  - budget_id -> Budget (many-to-one)
- **CostEntry**: id, user_id, logged_by_id, project_id, entity_id, entity_type, cost_type_id, units, spent_on, costs, overridden_costs, comments
  - project_id -> Project (many-to-one)
  - cost_type_id -> CostType (many-to-one)
- **CostType**: id, name, unit_name, is_default
- **CostRate**: id, name, hourly_rate, project_id
  - project_id -> Project (many-to-one)
- **Project**: id, name, identifier, description, active, public, workspace_type, status_code, parent_id, templated
  - parent_id -> Project (many-to-one)
- **Member**: id, principal_id, project_id, entity_id, entity_type
  - project_id -> Project (many-to-one)
- **Role**: id, name, builtin, position, permissions
- **MemberRole**: member_id, role_id, inherited_from_id
  - member_id -> Member (many-to-one)
  - role_id -> Role (many-to-one)
- **Relation**: id, from_id, to_id, relation_type, lag
  - from_id -> WorkPackage (many-to-one)
  - to_id -> WorkPackage (many-to-one)
- **WorkPackageHierarchy**: ancestor_id, descendant_id, generations
  - ancestor_id -> WorkPackage (many-to-one)
  - descendant_id -> WorkPackage (many-to-one)
- **WorkPackage**: id, project_id, type_id, status_id, priority_id, parent_id, subject, description, start_date, due_date, done_ratio, estimated_hours, remaining_hours, author_id, reporter_id, assigned_to_id, responsible_id, sequence_number, identifier, created_at, updated_at
  - project_id -> Project (many-to-one)
  - status_id -> Status (many-to-one)
  - type_id -> Type (many-to-one)
  - priority_id -> IssuePriority (many-to-one)
  - parent_id -> WorkPackage (many-to-one)
- **Status**: id, name, category, position, is_default, is_readonly, default_done_ratio, excluded_from_totals
- **Type**: id, name, position, is_milestone
- **IssuePriority**: id, name, position, is_default

## Contracts
- Contract `rest_api` [http] projects -> work-packages -> relations -> budgets -> costs (PRJ-R01, PRJ-R02, PRJ-R03, PRJ-R04, PRJ-R05, PRJ-R06, PRJ-R07, PRJ-R08, PRJ-R09, PRJ-R10, WPK-R01, WPK-R02, WPK-R03, WPK-R04, WPK-R05, WPK-R06, WPK-R07, WPK-R08, WPK-R09, WPK-R10, WPK-R11, WPK-R12, WPK-R13, REL-R01, REL-R02, REL-R03, REL-R04, REL-R05, REL-R06, REL-R07, REL-R08, BUD-R01, BUD-R02, BUD-R03, BUD-R04, BUD-R05, BUD-R06, BUD-R07, BUD-R08, BUD-R09, BUD-R10, CST-R01, CST-R02, CST-R03, CST-R04, CST-R05, CST-R06, CST-R07, CST-R08, CST-R09, CST-R10)
- Contract `activity_journal` [event] work-packages -> budgets -> costs -> relations (WPK-R13, BUD-R09, BUD-R10, CST-R09, CST-R10)
  - idempotency: journal entries are append-only rows keyed by journal id; replays are deduplicated by that id
  - on_failure: journal write failure rolls back the triggering mutation so history never diverges from state
- Contract `budget_spend_tracking` [event] costs -> budgets (CST-R01, CST-R02, CST-R03, CST-R04, CST-R05, BUD-R05, BUD-R06, BUD-R07, BUD-R08)
  - idempotency: spent totals are recomputed from entries; duplicate entry ids cannot double-count
  - on_failure: entry creation and spend update commit in one transaction; a failure rejects the entry
- Contract `hierarchy_closure_update` [job] work-packages -> relations (WPK-R05, REL-R01, REL-R02, REL-R03, REL-R04, REL-R05, REL-R06, REL-R07, REL-R08)
  - idempotency: closure rows are rebuilt deterministically from the parent tree for a given state
  - on_failure: closure maintenance runs inside the reparent transaction; failure aborts the hierarchy change

---
Gate status: OK
