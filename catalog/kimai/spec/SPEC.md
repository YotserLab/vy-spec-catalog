# Spec (generated; do not edit)

**Time-tracking application where users record work against customers, projects and activities, priced by configurable rates and invoiced under role and team permissions.**  (size M)

**Users:** user: Regular staff member who records own timesheets and manages their profile; teamlead: Team lead who can act on team members' timesheets and team-scoped projects; admin: Administrator managing structure, teams, invoices and all timesheets; super_admin: Highest role with all permissions, unrevocable core rights and system configuration; api_client: External caller using a personal access token against the JSON API

**Scope:** timesheet records: begin/end/duration validation, running entries, tracking modes and rounding rules; customers, projects, activities with visibility flags, budgets, date windows, locks and team assignments; hourly and fixed rate resolution across user, activity, project and customer levels with weekday factors; export marking, invoice generation, invoice numbering, due dates and invoice statuses; lockdown periods, exported-record immutability and project-level lock dates; role/permission matrix, team membership, teamlead privileges and user access checks

**Out of scope:** authentication, password policy, two-factor and LDAP flows; calendar feeds, bookmarks, quick-entry UI behavior and frontend build; plugin system internals, meta-field type registration and reporting screens; mail delivery, PDF/template rendering internals and translation workflow; working-time contract calculation details beyond approval semantics

## timesheets (TSH) - Timesheet records with begin/end/duration, running entries, tracking modes, rounding and overlap rules.
- **Timesheet**: id, user, activity_id, project_id, begin, end, timezone, date_tz, duration, break, description, rate, internal_rate, fixed_rate, hourly_rate, billable, billable_mode, category, exported
- **Tag**: id, name, color
- **TimesheetMeta**: id, timesheet_id, name, value, visible
- States Timesheet: running -> stopped | running -> deleted | stopped -> deleted | stopped -> exported
- `TSH-R01` A timesheet requires a user, a project and a begin timestamp; activity is required only when the requires-activity configuration is enabled.
- `TSH-R02` A stopped record has end greater than or equal to begin; an end before begin is rejected, and a null end means the record is still running.
- `TSH-R03` Calculated duration equals end minus begin minus break seconds; a finished record with zero duration is rejected unless zero duration is configured allowed, and negative duration is always rejected.
- `TSH-R04` Unless overlapping records are configured allowed, a new or edited timesheet must not overlap another entry of the same user.
- `TSH-R05` The referenced activity, project and customer must all be visible; a deactivated activity, project or customer is rejected.
- `TSH-R06` When the activity is bound to a project, the timesheet project must match it; when the project disallows global activities, a project-less global activity is rejected.
- `TSH-R07` Timesheet begin and end must fall inside the project's start and end window when the project defines one.
- `TSH-R08` Setting end to null resets duration and rate to zero; stopping a running record sets end to now in the record's timezone, and stopping an already stopped record is a no-op.
- `TSH-R09` The active tracking mode decides which fields are editable; default mode allows begin, end and duration, punch mode allows none of them in the UI and duration-only mode allows only duration.
- `TSH-R10` In punch and duration-only modes, updating begin or end through the API requires the edit-other-timesheet permission.
- `TSH-R11` Configured rounding rules adjust begin, end and duration per weekday; default mode rounds begin down and end up to the configured minute step, and modes include default, ceil, floor and closest.
- `TSH-R12` Creating a running record requires the start permission rather than create; saving a running record stops the user's other active entries once their count exceeds the configured hard limit.
- `TSH-R13` The record timezone is corrected to the timesheet owner's timezone on save, so an editor in a different timezone cannot shift the stored values.
- `TSH-R14` Billable is a boolean flag whose effective value can be forced per record (yes/no) or resolved automatically from configuration (auto/default mode).
- `TSH-R15` A duration set manually wins over calculation; getDuration only computes from begin and end when the stored duration is null.

**Stories:**
- `TSH-UC01` [P1] User starts and stops a timer on a project activity (TSH-R01, TSH-R02, TSH-R08, TSH-R12)
  - Given a visible project and activity, when the user starts a record, then a running timesheet with end null is created
  - Given a running record, when the user stops it, then end is set to now and duration is calculated minus break
  - Given the user already runs one record at the hard limit, when they start another, then the oldest active entry is stopped automatically
- `TSH-UC02` [P1] User records a finished entry manually (TSH-R02, TSH-R03, TSH-R04, TSH-R07)
  - Given begin before end, when the record is saved, then duration stores end minus begin minus break
  - Given an existing entry 09:00-10:00, when a second entry 09:30-10:30 is saved with overlapping disabled, then validation rejects it
  - Given a project ending last month, when a record begins today, then validation rejects it as project already ended
- `TSH-UC03` [P1] User edits times on a finished record under rounding rules (TSH-R11, TSH-R15)
  - Given a default rounding rule of 15 minutes, when a record begins at 09:07, then begin is rounded down to 09:00
  - Given a manually stored duration, when begin and end are unchanged, then the stored duration is kept
- `TSH-UC04` [P2] Admin switches the installation to punch-clock mode (TSH-R09, TSH-R10)
  - Given punch mode, when a user edits a record, then begin and end fields are not offered
  - Given punch mode and a user without edit-other-timesheet, when they PATCH begin via the API, then it is rejected
- `TSH-UC05` [P2] Teamlead edits an employee's record from another timezone (TSH-R13)
  - Given a record owned by a user in TZ Europe/Berlin edited by a teamlead in TZ UTC, when it is saved, then the stored timezone stays Europe/Berlin

## structure (STR) - Customers, projects and activities as the tracking hierarchy with visibility, budgets, date windows and team assignments.
- **Customer**: id, name, number, company, country, currency, timezone, vat_id, email, homepage, visible, billable, budget, time_budget, budget_type, invoice_text, invoice_template, teams
- **Project**: id, name, customer_id, order_number, order_date, start, end, locked_until, global_activities, visible, billable, budget, time_budget, budget_type, teams
- **Activity**: id, name, project_id, number, visible, billable, budget, time_budget, budget_type, teams
- **Tag**: id, name
- States Customer: visible -> hidden
- States Project: open -> locked_until_passed | visible -> hidden
- `STR-R01` A customer requires a name of 2-150 characters, a two-letter country code, a currency code and a timezone.
- `STR-R02` The tracking hierarchy is strict in that every timesheet references a project, every project belongs to a customer, and an activity is either bound to one project or global (no project).
- `STR-R03` An invisible customer, project or activity cannot be used for new records; hiding a customer also disables its projects and activities for tracking.
- `STR-R04` A project may define start and end dates; timesheets before start or after end are rejected.
- `STR-R05` A project's locked_until is a calendar date stored without time; timesheets on or before that date are locked for every user regardless of timezone, admins included.
- `STR-R06` Projects can disallow global activities so only project-bound activities are valid for their timesheets.
- `STR-R07` Customers, projects and activities each carry a money budget, a time budget in seconds and an optional budget type; the only supported budget type is month, and any other value is rejected.
- `STR-R08` A monthly budget applies to each month while a null budget type means lifetime totals; budget and rate fields are only exposed to users holding the matching budget or time permission.
- `STR-R09` Team assignment on a customer, project or activity restricts visibility to members of those teams; an entity with no teams is visible to every user, and users allowed to see all data bypass the check.
- `STR-R10` Access is evaluated hierarchically so that activity access requires project access, which requires customer access, each level checking its own team set.
- `STR-R11` Deleting a customer, project or activity cascades to its timesheets and rate rows, so deletion is the destructive path rather than hiding.
- `STR-R12` Billable flags on customer, project and activity provide the default billable value for new timesheets in automatic billable mode.
- `STR-R13` A customer's own invoice template, when set, overrides the template selected in an invoice query unless template overwrite is disabled.

**Stories:**
- `STR-UC01` [P1] Admin creates a customer-project-activity chain for tracking (STR-R01, STR-R02)
  - Given a new customer, when saved without a country, then validation rejects it
  - Given a project without a customer, when saved, then it is rejected because a project belongs to a customer
- `STR-UC02` [P1] Admin restricts a project to a team and members track time on it (STR-R09, STR-R10)
  - Given a project assigned to team T, when a non-member without all-data access opens it, then access is denied
  - Given the same project, when a team T member records time, then both project and customer team checks pass
- `STR-UC03` [P1] Admin closes a project period with a lock date (STR-R05)
  - Given locked_until of 2025-06-30, when a timesheet on 2025-06-30 is edited, then it is locked for every user
  - Given the same project, when a timesheet on 2025-07-01 is edited, then the lock does not apply
- `STR-UC04` [P2] Admin tracks a monthly budget on a project (STR-R07, STR-R08)
  - Given a project with budget type month, when a budget report runs, then consumption is measured per month
  - Given a user without the budget permission, when the project is listed, then budget fields are hidden
- `STR-UC05` [P2] Admin hides a customer mid-year (STR-R03)
  - Given a hidden customer, when a user creates a timesheet on its project, then validation rejects it

## rates (RAT) - Price calculation resolving hourly and fixed rates from activity, project, customer and user levels with weekday factors.
- **ActivityRate**: id, activity_id, user_id, rate, internal_rate, is_fixed
- **ProjectRate**: id, project_id, user_id, rate, internal_rate, is_fixed
- **CustomerRate**: id, customer_id, user_id, rate, internal_rate, is_fixed
- **UserPreference**: name, value
- **WorkingTime**: id, user_id, date, expected, actual, approved_by, approved_at, original_expected
- States WorkingTime: open -> approved | approved -> open
- `RAT-R01` A timesheet price is its stored rate; when the record stores a fixed rate, the price equals the fixed amount regardless of duration.
- `RAT-R02` When no fixed rate is set, the price equals hourly rate times duration in seconds divided by 3600, rounded to two decimals.
- `RAT-R03` Rate resolution picks the best-fitting rate row by score where activity rate scores 5, project rate scores 3, customer rate scores 1, and a user-specific row adds 1 point, preferring the most specific combination.
- `RAT-R04` When no matching rate row exists, the rate falls back to the timesheet user's own hourly-rate and internal-hourly-rate preferences.
- `RAT-R05` An internal rate resolves the same way; a record's internal price is internal hourly rate times duration, while a fixed-rate record computes internal price hourly-style too.
- `RAT-R06` Weekday rate factors configured per weekday multiply the hourly price only when the record carries no explicit rate values; explicit fixed or hourly rates disable factor application.
- `RAT-R07` Rate rows are per-user when their user is set; a rate with a null user applies to every user and loses to a user-specific row at the same level.
- `RAT-R08` Each rate row optionally sets is_fixed so the resolved rate is treated as a flat amount rather than hourly.
- `RAT-R09` Changing user, project or activity on a timesheet re-triggers rate resolution and replaces the stored rate values.
- `RAT-R10` A user's working-time contract stores expected seconds per date; approved working time records approved_by and approved_at, and approval is removed when the expected value is edited.
- `RAT-R11` Editing an approved expected time resets the record to unapproved; only entries with null approved_at can be approved, and the approve permission gates the action.

**Stories:**
- `RAT-UC01` [P1] System prices a new timesheet from layered rate rows (RAT-R01, RAT-R02, RAT-R03)
  - Given only a customer rate of 80, when a timesheet is saved, then hourly rate resolves to 80
  - Given an activity rate of 100 and customer rate of 80, when saved, then the activity rate wins
  - Given a user-specific activity rate, when another user tracks on the same activity, then the generic rate applies to them
- `RAT-UC02` [P1] Project is billed as a flat amount via a fixed rate (RAT-R01, RAT-R08)
  - Given a fixed rate of 500, when a 2-hour timesheet is saved, then the price is 500
  - Given a fixed rate, when the timesheet has an internal price, then it is computed from the hourly internal rate instead of 500
- `RAT-UC03` [P2] Weekend work is priced higher via weekday factors (RAT-R06)
  - Given a Saturday factor of 2 and a record without explicit rates, when priced, then the hourly amount is doubled
  - Given a record with an explicit fixed rate on Saturday, when priced, then no factor is applied
- `RAT-UC04` [P2] Teamlead approves a member's working day (RAT-R10, RAT-R11)
  - Given an unapproved working time row, when the teamlead approves it, then approved_by and approved_at are set
  - Given an approved row, when the expected seconds are changed, then approval fields are cleared

## billing (BIL) - Invoice generation from timesheets with configurable numbering, per-customer terms, statuses and export marking.
- **Invoice**: id, invoice_number, customer_id, user_id, created_at, status, currency, vat, due_days, due_date, payment_date, invoice_filename, comment, subtotal, total, tax
- **InvoiceTemplate**: id, name, title, company, address, vat_id, contact, payment_details, due_days, vat, renderer, calculator, number_generator, language
- **InvoiceModel**: customer, template, invoice_date, due_date, entries, invoice_number
- States Invoice: new -> pending -> paid | new -> pending -> canceled | pending -> canceled | paid -> canceled
- `BIL-R01` Invoice status is one of new, pending, paid or canceled; a newly stored invoice starts as new and status transitions only through explicit setters.
- `BIL-R02` Setting status pending clears the payment date; setting paid marks the payment date, and cancel keeps the stored record rather than deleting it.
- `BIL-R03` The invoice number must be unique; generating a document for a model whose number already exists in storage is rejected with a duplicate-number error.
- `BIL-R04` The invoice number is rendered from a configurable format of placeholders covering date parts, per-customer counters over all time, year, month or day, per-user counters, and customer name or number; each counter loop increments the number until it is unused.
- `BIL-R05` The default number format is {Y}/{cy,3}, meaning year plus a three-digit yearly customer counter.
- `BIL-R06` An invoice model requires a customer and a template; when template overwrite is allowed and the customer has an invoice template, the customer template wins.
- `BIL-R07` The due date defaults to invoice date plus due days, where due days default to 30 and can come from the customer or template.
- `BIL-R08` Currency and VAT default from the customer and can be overridden per model; creating an invoice stores the rendered file name and, when the customer has no template, assigns the used template to the customer.
- `BIL-R09` Creating an invoice marks every included timesheet and exportable row as exported, locking them from regular edits.
- `BIL-R10` Deleting an invoice removes the rendered document file and the record, but does not un-export the previously billed timesheets.
- `BIL-R11` Invoice totals are the sum of entry prices; subtotal is the sum without tax, total adds tax computed from the VAT rate, and each total is a non-negative float.
- `BIL-R12` Only entries that are not yet exported can be selected into a new invoice; re-invoicing the same rows requires them to be un-exported first.

**Stories:**
- `BIL-UC01` [P1] Admin generates an invoice for a customer's unbilled time (BIL-R03, BIL-R04, BIL-R06, BIL-R09)
  - Given a customer with uninvoiced timesheets and a template, when the invoice is created, then a new invoice with a unique number and a rendered file is stored
  - Given the entries on that invoice, when it is saved, then each timesheet is marked exported
- `BIL-UC02` [P1] Admin manages the invoice lifecycle (BIL-R01, BIL-R02)
  - Given a new invoice, when set pending, then payment date is cleared
  - Given a pending invoice, when set paid, then the payment date is recorded
  - Given a paid invoice, when canceled, then the record stays stored with status canceled
- `BIL-UC03` [P2] Numbering collides with an existing invoice (BIL-R03, BIL-R04)
  - Given a stored invoice numbered 2025/001, when a new model produces 2025/001, then the counter increments until a free number is found
- `BIL-UC04` [P2] Customer template overrides the selected one (BIL-R06, BIL-R08)
  - Given a customer with invoice template T1 and a query selecting T2 with overwrite allowed, when the model is built, then T1 is used
- `BIL-UC05` [P3] Admin deletes a stale invoice (BIL-R10)
  - Given an invoice with a rendered PDF, when deleted, then the file and record are removed while its timesheets remain exported

## locking (LOC) - Immutability of timesheets through export marking, lockdown periods and project lock dates, gated by permissions.
- **LockdownSettings**: period_start, period_end, grace_period_end
- **TimesheetLockState**: exported, project_locked_until, in_lockdown_period
- `LOC-R01` A timesheet with the exported flag is immutable for edit and delete unless the actor holds edit-exported permission; exporting is the write-once marker set by invoicing or exports.
- `LOC-R02` A lockdown configuration defines a period start and end plus a grace period end; a timesheet inside the lockdown period can only be edited or deleted by actors with lockdown-override permission.
- `LOC-R03` Between lockdown period end and grace period end, records inside the period may still be changed by actors with the lockdown-grace permission; after the grace period only override works.
- `LOC-R04` Lockdown checks apply to both own and other timesheets with separate permission names; missing the required permission rejects the mutation.
- `LOC-R05` A project lock date (locked_until) blocks create, edit and delete of timesheets on or before that calendar date for every user, including admins; the check compares calendar days, not timestamps.
- `LOC-R06` A running timesheet is never blocked by the export flag, and stopping a running record inside a locked period is still allowed so active timers can always be ended.
- `LOC-R07` Deletion follows the same gates as editing, so exported, lockdown and project-locked records cannot be deleted without the matching override.
- `LOC-R08` Marking timesheets exported is done by the billing and export flows; un-exporting requires a dedicated operation, not a normal edit.
- `LOC-R09` When no lockdown period is configured, only export marking and project locks restrict edits; each lock source is evaluated independently and any one of them can block.

**Stories:**
- `LOC-UC01` [P1] Billed timesheet cannot be edited by its owner (LOC-R01, LOC-R07)
  - Given an exported timesheet and its owner without edit-exported, when they update the description, then it is rejected
  - Given the same record, when they delete it, then it is rejected
- `LOC-UC02` [P1] Admin with override fixes a record during grace period (LOC-R02, LOC-R03)
  - Given a lockdown period ended last week and grace until next week, when a user with lockdown-grace edits a period record, then it succeeds
  - Given the grace period has passed, when the same user edits it, then only lockdown-override holders can change it
- `LOC-UC03` [P1] Project closed on a lock date rejects all edits (LOC-R05)
  - Given a project locked until June 30, when an admin edits a June timesheet, then it is rejected
  - Given the same project, when a July timesheet is edited, then the lock does not block it
- `LOC-UC04` [P2] Running timer survives inside a locked period (LOC-R06)
  - Given a running record started before a project lock takes effect, when the user stops it, then stopping succeeds

## access (ACC) - Roles, permission sets, team membership and voter rules controlling who can act on whose timesheets and structure.
- **User**: id, username, email, alias, roles, enabled, timezone, language, memberships, preferences, color
- **Team**: id, name, members, customers, projects, activities
- **TeamMember**: id, team_id, user_id, teamlead
- **RolePermission**: role, permission, allowed
- States User: enabled -> disabled
- States TeamMember: member -> teamlead | teamlead -> member
- `ACC-R01` Roles are ordered user < teamlead < admin < super_admin; each role ships a default permission set and custom role-permission rows can grant or revoke individual permissions, except super_admin whose permissions cannot be revoked.
- `ACC-R02` Timesheet permissions come in own and other variants (view, create, start, stop, edit, delete, export); a user's own records are governed by the own set and any record of a different user needs the matching other permission.
- `ACC-R03` Other-timesheet actions additionally require team access, meaning the actor must be teamlead of at least one team that contains the record's owner, or hold an admin-level role.
- `ACC-R04` Entity access (customer, project, activity) is granted when the entity has no teams, when actor and entity share a team, or when the actor may see all data; access is inherited down the customer-project-activity chain.
- `ACC-R05` A team has a unique name, members carry a teamlead flag, and the same user can be normal member in one team and lead in another.
- `ACC-R06` A disabled user cannot authenticate or act; enabling and disabling users requires the role permissions and a user cannot deactivate themselves.
- `ACC-R07` Every authenticated user can edit their own profile; editing another user's profile requires edit-other-profile permission.
- `ACC-R08` Permissions are evaluated through voters; a permission absent from the role's set denies the action, and unconfigured permissions fall back to the role defaults.
- `ACC-R09` Sensitive entity fields (budget, time budget, rates, invoice details) require dedicated view permissions on top of entity access.
- `ACC-R10` API access uses the same permission system; a personal API token authenticates as the owning user with all of that user's permissions.

**Stories:**
- `ACC-UC01` [P1] Teamlead edits a member's timesheet (ACC-R02, ACC-R03)
  - Given a teamlead sharing a team with the record owner and holding edit-other-timesheet, when they edit the member's record, then it succeeds
  - Given a user without teamleadship of the owner, when they try the same edit, then it is denied
- `ACC-UC02` [P1] Admin grants an extra permission to the user role (ACC-R01, ACC-R08)
  - Given the user role lacks export-other-timesheet, when an admin adds an allowed role-permission row, then users gain the verb
  - Given a revoke row on a super_admin permission, when saved, then the revoke is rejected
- `ACC-UC03` [P1] Team-scoped project limits who sees it (ACC-R04)
  - Given a project assigned to team T, when a non-member lists projects, then it is hidden
  - Given the project's customer is team-less, when a member lists customers, then the customer stays visible to all
- `ACC-UC04` [P2] Admin disables an account (ACC-R06)
  - Given an enabled user, when an admin disables them, then they can no longer authenticate
  - Given an admin editing their own profile, when they try to disable themselves, then it is rejected
- `ACC-UC05` [P2] API client acts with the owner's permissions (ACC-R10)
  - Given a personal API token of a plain user, when the client lists another user's timesheets, then it is denied

## Non-functional
- `NF01` Timesheet begin and end are stored as instants plus a per-record timezone; a separate date_tz column keeps the user-local calendar day for statistics.
- `NF02` Duration is stored in integer seconds; calculated duration equals end minus begin minus break seconds.
- `NF03` Money values (rate, fixed_rate, hourly_rate, budgets, invoice totals) are non-negative floats in the configured currency.
- `NF04` Timesheet mutations emit pre/post domain events and run inside repository transactions that roll back on validation failure.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream kimai/kimai at commit 0d6c7a38d53b98bea4bcf61ce47d2335ab40ba9b (main branch).
- `A02` Behavior gated by configuration flags (tracking mode, overlapping records, zero duration, hard limit of active entries, lockdown windows) is described as conditional on those settings.
- `A03` The permission matrix is data-driven through configurable role-to-permission mappings; rules cite the shipped defaults.

## Constraints
- **team**: kimai/kimai upstream community (Kimai core team)
- **deadline**: na: continuously developed upstream project on main
- **budget_monthly**: na: open-source time-tracking application without a hosting budget
- **infra_allowed**: ['single PHP-FPM web deployment behind Apache or nginx', 'MySQL/MariaDB, PostgreSQL or SQLite via Doctrine ORM', 'SMTP server for mail delivery', 'optional LDAP directory for authentication']
- **infra_forbidden**: ['NoSQL document store as the primary database', 'mandatory external message broker for core timesheet writes']

## Technical plan
- **backend**: PHP 8 / Symfony 6 application; controllers delegate to services, Doctrine ORM repositories and voters
- **api**: FOSRestBundle JSON API sharing the same permission voters as the web UI; Nelmio ApiDoc documents endpoints
- **persistence**: Doctrine ORM over MySQL/MariaDB, PostgreSQL or SQLite; migrations via doctrine-migrations-bundle
- **frontend**: Twig templates with Stimulus/Bootstrap (Tabler) and webpack-encore assets
- **events**: Symfony EventDispatcher pre/post domain events around timesheet and invoice mutations inside DB transactions
- `D01` Store begin/end as instants plus a per-record timezone and a separate date_tz calendar day
  - because: NF01 and TSH rules require durations and statistics to respect the user's local day across DST changes
  - rejected: a single naive local datetime column without timezone
  - accepted_loss: every timesheet query must consider both instant and local-day columns
  - revisit_when: a timezone-free reporting mode is introduced
- `D02` Resolve prices through a four-level rate lookup (activity, project, customer, user) scored per record
  - because: RAT-R03 to RAT-R08 require deterministic rate resolution with fixed-rate, internal-rate and weekday-factor variants
  - rejected: a single global hourly rate per user
  - accepted_loss: rate rows multiply per level; resolution must be re-run when record fields change (RAT-R09)
  - revisit_when: rate expressions beyond flat amounts and weekday factors are needed
- `D03` Emit Symfony domain events and run mutations inside repository transactions that roll back on validation failure
  - because: NF04 requires atomic writes where validation errors leave no partial state and listeners observe committed intent
  - rejected: fire-and-forget event emission outside the transaction
  - accepted_loss: event listeners share the request transaction and must not block on external I/O
  - revisit_when: a plugin needs guaranteed post-commit asynchronous processing
- `D04` Generate invoices from a template plus model inside a DB transaction, marking included timesheets exported atomically
  - because: BIL-R09 and LOC rules require exported records to become immutable in the same operation that creates the invoice
  - rejected: a separate batch job that marks records after invoice creation
  - accepted_loss: large invoice batches run synchronously in the request or a single worker
  - revisit_when: invoice volume requires chunked asynchronous generation

## Data model
- **User**: id, username, email, alias, roles, enabled, timezone, language, memberships, preferences, color
  - memberships -> TeamMember (one-to-many)
  - preferences -> UserPreference (one-to-many)
- **Team**: id, name, members, customers, projects, activities
  - members -> TeamMember (one-to-many)
  - customers -> Customer (many-to-many)
  - projects -> Project (many-to-many)
  - activities -> Activity (many-to-many)
- **TeamMember**: id, team_id, user_id, teamlead
  - team_id -> Team (many-to-one)
  - user_id -> User (many-to-one)
- **RolePermission**: role, permission, allowed
- **Invoice**: id, invoice_number, customer_id, user_id, created_at, status, currency, vat, due_days, due_date, payment_date, invoice_filename, comment, subtotal, total, tax
  - customer_id -> Customer (many-to-one)
  - user_id -> User (many-to-one)
- **InvoiceTemplate**: id, name, title, company, address, vat_id, contact, payment_details, due_days, vat, renderer, calculator, number_generator, language
- **InvoiceModel**: customer, template, invoice_date, due_date, entries, invoice_number
  - customer -> Customer (many-to-one)
  - template -> InvoiceTemplate (many-to-one)
- **LockdownSettings**: period_start, period_end, grace_period_end
- **TimesheetLockState**: exported, project_locked_until, in_lockdown_period
- **ActivityRate**: id, activity_id, user_id, rate, internal_rate, is_fixed
  - activity_id -> Activity (many-to-one)
  - user_id -> User (many-to-one)
- **ProjectRate**: id, project_id, user_id, rate, internal_rate, is_fixed
  - project_id -> Project (many-to-one)
  - user_id -> User (many-to-one)
- **CustomerRate**: id, customer_id, user_id, rate, internal_rate, is_fixed
  - customer_id -> Customer (many-to-one)
  - user_id -> User (many-to-one)
- **UserPreference**: name, value
- **WorkingTime**: id, user_id, date, expected, actual, approved_by, approved_at, original_expected
  - user_id -> User (many-to-one)
  - approved_by -> User (many-to-one)
- **Customer**: id, name, number, company, country, currency, timezone, vat_id, email, homepage, visible, billable, budget, time_budget, budget_type, invoice_text, invoice_template, teams
  - invoice_template -> InvoiceTemplate (many-to-one)
  - teams -> Team (many-to-many)
  - id -> Project (one-to-many)
  - id -> CustomerRate (one-to-many)
  - id -> Invoice (one-to-many)
- **Project**: id, name, customer_id, order_number, order_date, start, end, locked_until, global_activities, visible, billable, budget, time_budget, budget_type, teams
  - customer_id -> Customer (many-to-one)
  - teams -> Team (many-to-many)
  - id -> Activity (one-to-many)
  - id -> ProjectRate (one-to-many)
  - id -> Timesheet (one-to-many)
- **Activity**: id, name, project_id, number, visible, billable, budget, time_budget, budget_type, teams
  - project_id -> Project (many-to-one)
  - teams -> Team (many-to-many)
  - id -> ActivityRate (one-to-many)
  - id -> Timesheet (one-to-many)
- **Tag**: id, name, color
- **Timesheet**: id, user, activity_id, project_id, begin, end, timezone, date_tz, duration, break, description, rate, internal_rate, fixed_rate, hourly_rate, billable, billable_mode, category, exported
  - user -> User (many-to-one)
  - activity_id -> Activity (many-to-one)
  - project_id -> Project (many-to-one)
  - id -> TimesheetMeta (one-to-many)
- **TimesheetMeta**: id, timesheet_id, name, value, visible
  - timesheet_id -> Timesheet (many-to-one)

## Contracts
- Contract `kimai-json-api` [http] timesheets -> API clients (T, S, H, -, R, 0, 1,  , T, S, H, -, R, 1, 0,  , T, S, H, -, R, 1, 2,  , A, C, C, -, R, 0, 2,  , A, C, C, -, R, 1, 0)
  - idempotency: na: REST mutations are caller-driven; personal API tokens authenticate as the owning user (ACC-R10)
- Contract `timesheet-domain-events` [event] timesheets -> billing -> locking (T, S, H, -, R, 1, 3,  , L, O, C, -, R, 0, 8,  , B, I, L, -, R, 0, 9)
  - idempotency: pre/post events fire once per mutation inside the same transaction
  - on_failure: a listener exception rolls back the enclosing repository transaction (NF04)
- Contract `invoice-generation` [job] billing -> SMTP mail server (B, I, L, -, R, 0, 3,  , B, I, L, -, R, 0, 4,  , B, I, L, -, R, 0, 6,  , B, I, L, -, R, 0, 9,  , B, I, L, -, R, 1, 1)
  - idempotency: invoice numbers are unique; regenerating an existing number fails (BIL-R03)
  - on_failure: the invoice record is not persisted and included timesheets stay unexported for retry
- Contract `export-marking` [http] timesheets -> billing -> API clients (T, S, H, -, R, 1, 4,  , L, O, C, -, R, 0, 8,  , B, I, L, -, R, 0, 9,  , B, I, L, -, R, 1, 2)
  - idempotency: export marking is idempotent per row; already-exported rows are skipped unless un-export permission applies

---
Gate status: OK
