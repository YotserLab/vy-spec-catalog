# Spec (generated; do not edit)

**Open-source health information system for managing organization units, data elements, indicators, routine data entry, tracker programs and data approval.**  (size L)

**Users:** system_admin: Superuser who bypasses permission checks and manages system-wide configuration; metadata_admin: User with administrative rights over metadata such as organization units, data elements, indicators, categories and period types; data_entry_clerk: User allowed to enter and edit routine aggregate data values for assigned datasets and organization units; data_approver: User allowed to approve, unapprove and accept data selections at configured approval levels; program_officer: User managing tracker enrollments, program instances and events in assigned organization units; data_viewer: User reading data values, analytics and exports within organization unit and data set sharing scope

**Scope:** organization unit hierarchy with levels, groups and open/closed dates; metadata model for data elements, indicators, category option sets and datasets with value types; reporting periods, period types and data input periods with closing and reopening; routine aggregate data entry (data value sets), validation, completion and locking; data approval workflows with levels, states and serialized state requests; tracker domain: tracked entity types/instances, enrollments, program instances, stages and events; access control through roles, user groups, sharing and organization unit scoping

**Out of scope:** dashboards, reports and visualizations; analytics read models and aggregate table internals; interpretive content modules, GIS mapping and capture applications; import/export transport details (ADX, DXF, CSV/PDF form rendering); SMS, email and in-app notification delivery internals; DHIS2-to-DHIS2 data exchange, aggregate data exchange and sync endpoints; program rule engine expression syntax beyond its effects on tracker data

## metadata (MET) - Organization units, categories/options and the metadata definitions (data elements, indicators, datasets) that constrain what data can be collected.
- **OrganisationUnit**: uid, name, short_name, parent, level, organisation_unit_type, coordinates, open_date, closed_date, active
- **OrganisationUnitGroup**: uid, name, members
- **CategoryOptionSet**: uid, name, options, render_type, allow_api_use
- **CategoryOption**: uid, name, code, color, start_date, end_date
- **CategoryOptionCombo**: uid, category_options
- **DataElement**: uid, name, short_name, value_type, option_set_id, category_combo, min_value, max_value, aggregation_type, url, active
- **Indicator**: uid, name, short_name, numerator, denominator, value_type, domain, active
- `MET-R01` Organisation units form a single-rooted hierarchy through parent references; assigning a parent that would create a cycle is rejected.
- `MET-R02` Every organisation unit resolves to a numeric level defined by OrganisationUnitLevel configuration and carries open and closed dates bounding its usability for data entry.
- `MET-R03` Organisation unit groups are named collections of units reused for dataset scoping, access and reporting.
- `MET-R04` Category option sets hold ordered options with code, color and start/end dates; options outside their date range are excluded from data entry.
- `MET-R05` A data element declares one value type from a fixed enum (text, number, integer, boolean, date, datetime, coordinate, organization unit, file and related types).
- `MET-R06` A data element with an option set only accepts values that match an option of that set.
- `MET-R07` A data element with categories is disaggregated by a category option combo; every stored data value carries the combo it belongs to.
- `MET-R08` Category option combos are generated as the combination of options across the element's categories and are unique per combination.
- `MET-R09` Data elements may declare minimum/maximum aggregation types (sum, average, last, count and variants) controlling roll-up along the org unit hierarchy.
- `MET-R10` Indicators store numerator and denominator expressions evaluated over data elements; the result uses a declared value type and display format.
- `MET-R11` Metadata objects carry a unique UID, name, short name and active flag; inactive objects are hidden from new data entry.
- `MET-R12` Metadata create, update and delete operations are gated by administrative permissions, and deletion of referenced objects is restricted.

**Stories:**
- `MET-UC01` [P1] Metadata admin builds the organization unit hierarchy and defines data elements (MET-R01, MET-R02, MET-R05, MET-R11)
  - Given no org units, when the admin creates a root and child units with levels, then a hierarchy is stored and cycles are rejected
  - Given a data element definition, when saved with a value type and short name, then it becomes available for dataset assignment
- `MET-UC02` [P2] Metadata admin defines category option sets for disaggregated data collection (MET-R04, MET-R06, MET-R07, MET-R08)
  - Given a category option set with options, when a data element uses it, then only matching option values are accepted
  - Given a data element with two categories, when combos are generated, then each combination of options exists exactly once
- `MET-UC03` [P2] Metadata admin defines an indicator with numerator and denominator expressions (MET-R10, MET-R09)
  - Given numerator and denominator expressions, when the indicator is saved, then analytics can evaluate it with a declared value type

## periods (PER) - Period types, generated period instances, data input periods and their open/closed lifecycle.
- **PeriodType**: id, name, iso_8601, custom, period_length
- **Period**: start_date, end_date, iso_date, period_type_id
- **DataInputPeriod**: id, period_type_id, start_date, end_date, opening_date, closed_date
- States DataInputPeriod: open -> closed | open
- `PER-R01` Period types cover daily, weekly, bi-weekly, monthly, bi-monthly, quarterly, six-monthly, yearly, financial-year variants and custom types.
- `PER-R02` A period is identified by its period type plus an ISO-8601 interval string with start and end dates; the same type+interval pair is unique.
- `PER-R03` Weekly period types start on a configurable weekday, and bi-weekly, quarterly and financial types define their own boundary rules.
- `PER-R04` A dataset declares the period type its data values must use; values with a different period type are rejected on save.
- `PER-R05` Data input periods define reporting windows (start, end, opening and closed dates) per period type, optionally scoped by organization unit.
- `PER-R06` Closing a data input period blocks new data entry for periods ending inside it; reopening is an explicit administrative action.
- `PER-R07` Periods may be generated on demand from their type; relative periods (today, this week, last month) resolve to concrete periods at query time.
- `PER-R08` Future-dated data entry is rejected when the value's period end is after the current date, unless the dataset configuration allows it.

**Stories:**
- `PER-UC01` [P1] Admin configures data input periods so clerks can only enter data inside the window (PER-R05, PER-R06, PER-R04)
  - Given a monthly data input period, when a clerk saves values for a period inside it, then the write is accepted
  - Given the period is closed, when a clerk saves values for it, then the write is rejected
- `PER-UC02` [P2] Admin adjusts or reopens a data input period (PER-R06, PER-R05)
  - Given a closed data input period, when an admin reopens it, then data entry resumes for that window
- `PER-UC03` [P3] User queries data using relative periods (PER-R07, PER-R02)
  - Given a relative period like last month, when a query resolves it, then concrete start/end dates are used

## data-entry (DEV) - Routine aggregate data entry via data value sets, per-value validation, dataset completion and complete data set registrations.
- **DataSet**: uid, name, short_name, period_type_id, category_option_combo_id, companion, domain_type, active
- **DataValue**: data_element_id, period, org_unit_id, category_option_combo_id, attribute_option_combo_id, value, comment
- **DataEntryAudit**: uid, user_id, action, object_uid, timestamp
- **DataSetCompletion**: dataset_id, period, org_unit_id, category_option_combo_id, completed, completed_by
- **CompleteDataSetRegistration**: dataset_id, period, org_unit_id, category_option_combo_id, attributes, exported
- States DataSetCompletion: incomplete -> completed | incomplete
- States CompleteDataSetRegistration: created -> exported | created
- `DEV-R01` A data value is keyed by data element + organization unit + period + category option combo + attribute option combo, and saving upserts on that key.
- `DEV-R02` A data value set may carry delete markers; a delete removes the stored value for its key.
- `DEV-R03` Saving a value set validates that every data element belongs to the target dataset and that each org unit, period and category/attribute combo is usable by that dataset.
- `DEV-R04` A value must be non-empty unless the dataset allows empty values with a comment; empty values with comments are accepted only when configured.
- `DEV-R05` The value must conform to the data element's value type (number, integer, boolean, date, coordinate and related types) before persistence.
- `DEV-R06` When the data element uses an option set, the value must match one of its options; multi-text accepts a comma-separated list of valid options.
- `DEV-R07` A comment, when present, must belong to the element's comment option set and must not exceed 5000 characters.
- `DEV-R08` Two values in the same request that resolve to the same data value key are rejected as a conflict.
- `DEV-R09` Users can only write data for organization units inside their assigned hierarchy and for datasets they have write access to via role or sharing grants.
- `DEV-R10` Attribute option combos may restrict organization units; values whose org unit is not in the attribute option combo hierarchy are rejected.
- `DEV-R11` Data cannot be saved for periods closed by the data input period configuration or locked by an active approval/lock state.
- `DEV-R12` Completing a dataset for an org unit/period/category combo marks the completion as completed and blocks further edits until it is reopened.
- `DEV-R13` A complete data set registration records that a dataset slice was exported; the slice cannot be re-registered until the registration is deleted.
- `DEV-R14` Every data value write and delete produces a data entry audit record with user, action and timestamp.
- `DEV-R15` Imports (XML, JSON, CSV, PDF) run the same validation pipeline as interactive entry and report per-row errors without partial writes on failure.

**Stories:**
- `DEV-UC01` [P1] Clerk submits a data value set for a dataset, period and organization unit (DEV-R01, DEV-R03, DEV-R04, DEV-R05, DEV-R09)
  - Given a dataset slice inside the user's org unit scope, when the clerk saves valid values, then each value is upserted on its key
  - Given a value for a data element not in the dataset, when saving, then the request fails with a conflict and nothing is written
- `DEV-UC02` [P1] Clerk marks a dataset complete after data entry (DEV-R12)
  - Given entered data for a dataset slice, when the clerk marks it complete, then completion is recorded and further edits are blocked
- `DEV-UC03` [P2] Clerk corrects data by deleting and re-entering values (DEV-R02, DEV-R08, DEV-R14)
  - Given a stored value, when the clerk sends a delete marker for its key, then the value is removed and audited
- `DEV-UC04` [P2] Clerk imports data via API payloads (DEV-R15, DEV-R03)
  - Given an import file with valid and invalid rows, when processed, then valid rows persist and invalid rows are reported per row
- `DEV-UC05` [P3] System registers complete data set slices after export (DEV-R13)
  - Given a completed dataset slice, when it is exported, then a registration prevents duplicate export until deleted

## approvals (APR) - Data approval workflows that gate editing of aggregate data through levels and serialized approve/unapprove/accept actions.
- **DataApprovalWorkflow**: id, name, level_count
- **DataApprovalLevel**: id, approval_number, accepted_states, required_states
- **DatasetApprovalState**: dataset_id, org_unit_id, period_id, category_option_combo_id, state, approved_level
- **DataApproval**: workflow_id, dataset_id, period_id, org_unit_id, action, approver_id, comment, timestamp
- States DatasetApprovalState: waiting -> approved | ready -> waiting | unapproved
- `APR-R01` A dataset is subject to approval only when it is assigned to an approval workflow; otherwise its data is unapprovable.
- `APR-R02` Approval state is evaluated per selection of dataset + organization unit + period (+ category and attribute option combos).
- `APR-R03` Selection states include waiting, ready (approval may proceed), approved, unapproved and unapprovable; ready means the next required level can act.
- `APR-R04` Approvers can approve, unapprove, accept or unaccept a selection; each action appends a state request record with user, comment and timestamp.
- `APR-R05` Approving at a level advances the selection only when the required states of preceding levels are satisfied.
- `APR-R06` Unapproving or unaccepting returns the selection to an earlier state and is recorded with the acting user.
- `APR-R07` Data entry and deletion for an approved selection are blocked until it is unapproved; locked selections reject writes.
- `APR-R08` Approval actions check the approver's organization unit hierarchy scope and explicit approve permission for the level.
- `APR-R09` State requests are serialized; concurrent approve/unapprove calls on the same selection conflict instead of double-applying.
- `APR-R10` Every approval transition is persisted in the approval audit with who, when, action and comment.

**Stories:**
- `APR-UC01` [P1] Approver approves a dataset selection at a configured level (APR-R03, APR-R04, APR-R05, APR-R08)
  - Given a ready selection inside the approver's scope, when they approve with a comment, then the state advances and an audit record is written
- `APR-UC02` [P2] Approver unapproves a previously approved selection to allow corrections (APR-R06, APR-R07)
  - Given an approved selection, when an authorized approver unapproves it, then the state reverts and data entry is re-enabled
- `APR-UC03` [P3] Approver accepts data as final (APR-R04, APR-R05)
  - Given an approved selection, when an approver with accept permission accepts it, then the accepted state is recorded

## tracker (TRK) - Tracker domain for individual-level data - tracked entity types and instances, enrollments, program instances, stages and events.
- **TrackedEntityType**: uid, name, tracked_entity_attributes
- **TrackedEntityAttribute**: uid, name, value_type, unique, program_attribute
- **TrackedEntityInstance**: uid, tracked_entity_type_id, org_unit_id, attributes, deleted
- **Program**: uid, name, org_unit_scope, period_type
- **ProgramStage**: uid, program_id, name, repeatable, period_days
- **Enrollment**: uid, tracked_entity_instance_id, program_id, org_unit_id, status, enrolled_date, completed_date
- **ProgramInstance**: uid, enrollment_id, program_stage_id, org_unit_id, status, event_date
- **Event**: uid, program_instance_id, program_stage_id, event_date, org_unit_id, status, completed_date
- States Enrollment: active -> completed | cancelled | active
- States ProgramInstance: active -> completed | cancelled | active
- States Event: active -> completed | skipped | active
- States TrackedEntityInstance: active -> deleted | active
- `TRK-R01` A tracked entity type defines attributes with value types, uniqueness flags and a program attribute flag constraining tracked entity instances.
- `TRK-R02` An attribute marked unique enforces at most one tracked entity instance per organization unit scope sharing the same attribute value.
- `TRK-R03` An enrollment links a tracked entity instance to a program in an organization unit; the instance+program+org unit combination is unique, with status active, completed or cancelled and enrolled/completed dates.
- `TRK-R04` An enrollment can be completed or cancelled, recording the date; a cancelled enrollment can be reactivated only by an explicit status update.
- `TRK-R05` A program instance belongs to an enrollment, occupies a program stage and records an event date; repeatable stages may produce multiple instances.
- `TRK-R06` An event belongs to a program instance and stage; its event date must fall inside the stage's allowed date range.
- `TRK-R07` Event statuses include active, completed, visited, schedule, overdue and skipped; completing an event records its completed date.
- `TRK-R08` Tracker writes honor the same organization unit hierarchy and sharing permissions as aggregate data entry.
- `TRK-R09` Program rules execute on tracker imports to assign attributes, schedule events, set mandatory fields and raise errors or warnings.
- `TRK-R10` Deleting a tracked entity instance is a soft delete; its enrollments and events remain linked but hidden from normal reads.
- `TRK-R11` Tracker import is validated per batch; failed rows produce per-row errors without partial writes of the batch.

**Stories:**
- `TRK-UC01` [P1] Program officer enrolls a tracked entity instance in a program (TRK-R03, TRK-R01, TRK-R08)
  - Given a tracked entity instance and a program, when the officer enrolls it in an org unit, then an active enrollment with enrolled date is created
- `TRK-UC02` [P1] Officer records a stage event during a program instance (TRK-R05, TRK-R06, TRK-R07)
  - Given an active enrollment, when the officer completes a stage event inside its date range, then the event is stored as completed with its date
- `TRK-UC03` [P2] Officer cancels an enrollment (TRK-R04)
  - Given an active enrollment, when cancelled, then status becomes cancelled and the completed/cancel date is recorded
- `TRK-UC04` [P3] Officer imports tracker data in bulk (TRK-R11, TRK-R09)
  - Given a batch with valid and invalid tracker rows, when imported, then valid rows persist and each invalid row reports its error

## access (ACC) - Users, roles, user groups, sharing grants and organization unit scoping that control who can read or write what.
- **User**: uid, username, first_name, surname, email, user_credentials, active, user_roles, organisation_units
- **UserGroup**: uid, name, group_type, sharing_access, members
- **UserRole**: uid, name, role_type, data_sets, organisation_units, authorities
- `ACC-R01` Every authenticated request resolves to a user carrying roles, groups and organization unit scope; superusers bypass all permission checks.
- `ACC-R02` Roles bundle grants over data sets, organization units and attribute option combos plus authorities for system-wide actions.
- `ACC-R03` User groups are typed (data capture, data output, data entry, organisation unit) and control membership used for dataset sharing and org unit scoping.
- `ACC-R04` Data set sharing grants read or write access to specific users or user groups independently of role grants.
- `ACC-R05` Organization unit scope restricts which units a user can read or write; hierarchy membership is enforced by comparing unit levels.
- `ACC-R06` Authorities gate administrative functions such as metadata management, user management and system settings.
- `ACC-R07` Users are associated with organization units directly or through org unit groups, which determine their default data scope.
- `ACC-R08` Anonymous and "everyone" style groups can grant public read access to designated metadata and data.
- `ACC-R09` Disabling a user revokes access immediately while preserving their audit records.
- `ACC-R10` User credentials support password-based and externally delegated authentication providers configured at system level.

**Stories:**
- `ACC-UC01` [P1] Admin configures a data entry clerk with role, groups and org unit scope (ACC-R02, ACC-R03, ACC-R07, ACC-R05)
  - Given a clerk user, when assigned a role with dataset grants and org unit groups, then they can only write data inside those units
- `ACC-UC02` [P1] Admin shares a dataset directly with a user group (ACC-R04)
  - Given a dataset, when shared with write access to a user group, then group members can edit its data regardless of role
- `ACC-UC03` [P2] System blocks a disabled user (ACC-R09, ACC-R01)
  - Given a disabled user, when they attempt any request, then access is denied and past audit records remain
- `ACC-UC04` [P3] Anonymous visitor reads publicly shared metadata (ACC-R08)
  - Given a dataset shared with the anonymous group, when an unauthenticated request arrives, then read access is granted within scope

## Non-functional
- `NF01` A routine data value is uniquely keyed by data element, organization unit, period, category option combo and attribute option combo, so re-saving the same key updates the stored row.
- `NF02` Analytics reads served data from pre-aggregated readable tables; data entry writes target the operational store and completion flags, not the aggregate tables.
- `NF03` Every data write re-checks the acting user's organization unit hierarchy and dataset sharing grants on the server side.
- `NF04` Every metadata object carries a unique UID, a name, a short name and an active flag used to hide it from new data entry.
- `NF05` Approval actions are recorded as serialized state request rows so concurrent approve/unapprove calls cannot double-apply a transition.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream dhis2/dhis2-core at commit 2b1c020c28ae4b4856bb40b4b0bf864f91da20ce on branch master.
- `A02` Only backend behavior in dhis-api, dhis-services, dhis-tracker and dhis-web-api modules is extracted; the Angular frontend, capture apps and analytics engines are excluded.
- `A03` Coverage is partial; dashboards, data quality rules, interpretive analytics and notification delivery are declared out of scope.

## Constraints
- **team**: Open-source project maintained by HISP UiO and the DHIS2 community.
- **deadline**: na: evergreen open-source health information system without a fixed delivery deadline
- **budget_monthly**: na: self-hosted Java application; infrastructure costs are borne by each installation
- **infra_allowed**: ['PostgreSQL as the primary datastore', 'Apache Tomcat deployment of the dhis WAR (or embedded container)', 'Java 17+ runtime built with Maven', 'optional Redis for sessions and caching (spring-session-data-redis)', 'optional ClickHouse analytics engine (clickhouse-jdbc)']
- **infra_forbidden**: ['non-relational primary datastore (metadata integrity and approval serialization rely on relational transactions)', 'proprietary SaaS-only dependencies for core data entry and approval flows']

## Technical plan
- **backend**: Java 17+ Spring Boot WAR split into dhis-api, dhis-services, dhis-web-api and dhis-tracker modules
- **database**: PostgreSQL operational store plus pre-aggregated readable tables for analytics
- **cache_session**: Redis via spring-session-data-redis (optional)
- **analytics**: optional ClickHouse or Doris engines for heavy analytics workloads
- **build**: Maven multi-module reactor build deployed on Tomcat
- **frontend**: Angular web app and Android/iOS capture apps consuming the REST API
- `D01` One Java/Spring Boot modular monolith sharing a single PostgreSQL schema
  - because: NF03 permission re-checks and NF05 serialized approval transitions need shared transactions, and constraints.infra_allowed lists PostgreSQL with a Tomcat WAR deployment
  - rejected: Independent deployable services per DHIS2 module
  - accepted_loss: A single large deployable couples release cadence across modules
  - revisit_when: one module needs independent scaling or release cadence
- `D02` Data entry writes target the operational store while analytics reads are served from pre-aggregated readable tables
  - because: NF02 mandates the write/read split so aggregate queries never scan entry tables
  - rejected: Running analytics directly against operational data value tables
  - accepted_loss: Readable tables lag writes until refresh completes
  - revisit_when: analytics freshness requirements tighten beyond refresh intervals
- `D03` Metadata-driven validation: data elements declare value types and option sets enforced at write time
  - because: DEV-R05 to DEV-R07 and MET-R05 to MET-R08 make metadata the single source of entry validation
  - rejected: Per-dataset bespoke validation schemas
  - accepted_loss: Invalid metadata surfaces as entry-time errors instead of design-time checks
  - revisit_when: the metadata model cannot express a new data type or constraint
- `D04` Approval transitions are serialized state-request rows rather than counters or flags
  - because: NF05 and APR-R09 require concurrent approve/unapprove calls to conflict instead of double-applying
  - rejected: In-memory approval counters updated without serialization
  - accepted_loss: Approval throughput is bounded by row-level serialization
  - revisit_when: approval volumes require batched or partitioned state tracking

## Data model
- **User**: uid, username, first_name, surname, email, user_credentials, active, user_roles, organisation_units
  - user_roles -> UserRole (one-to-many)
  - organisation_units -> OrganisationUnit (many-to-many)
  - user_id -> DataEntryAudit (one-to-many)
  - approver_id -> DataApproval (one-to-many)
- **UserGroup**: uid, name, group_type, sharing_access, members
  - members -> User (one-to-many)
- **UserRole**: uid, name, role_type, data_sets, organisation_units, authorities
  - user_roles -> User (many-to-one)
  - data_sets -> DataSet (one-to-many)
  - organisation_units -> OrganisationUnit (one-to-many)
- **DataApprovalWorkflow**: id, name, level_count
  - level_count -> DataApprovalLevel (one-to-many)
  - workflow_id -> DataApproval (one-to-many)
  - workflow -> DatasetApprovalState (one-to-many)
- **DataApprovalLevel**: id, approval_number, accepted_states, required_states
  - approved_level -> DatasetApprovalState (one-to-many)
- **DatasetApprovalState**: dataset_id, org_unit_id, period_id, category_option_combo_id, state, approved_level
  - dataset_id -> DataSet (many-to-one)
  - org_unit_id -> OrganisationUnit (many-to-one)
  - period_id -> Period (many-to-one)
  - category_option_combo_id -> CategoryOptionCombo (many-to-one)
  - approved_level -> DataApprovalLevel (many-to-one)
- **DataApproval**: workflow_id, dataset_id, period_id, org_unit_id, action, approver_id, comment, timestamp
  - workflow_id -> DataApprovalWorkflow (many-to-one)
  - dataset_id -> DataSet (many-to-one)
  - org_unit_id -> OrganisationUnit (many-to-one)
  - approver_id -> User (many-to-one)
- **DataSet**: uid, name, short_name, period_type_id, category_option_combo_id, companion, domain_type, active
  - period_type_id -> PeriodType (many-to-one)
  - category_option_combo_id -> CategoryOptionCombo (many-to-one)
  - dataset -> DataValue (one-to-many)
  - dataset_id -> DataSetCompletion (one-to-many)
  - dataset_id -> CompleteDataSetRegistration (one-to-many)
  - dataset_id -> DatasetApprovalState (one-to-many)
  - dataset_id -> DataApproval (one-to-many)
- **DataValue**: data_element_id, period, org_unit_id, category_option_combo_id, attribute_option_combo_id, value, comment
  - data_element_id -> DataElement (many-to-one)
  - org_unit_id -> OrganisationUnit (many-to-one)
  - category_option_combo_id -> CategoryOptionCombo (many-to-one)
  - period -> Period (many-to-one)
- **DataEntryAudit**: uid, user_id, action, object_uid, timestamp
  - user_id -> User (many-to-one)
- **DataSetCompletion**: dataset_id, period, org_unit_id, category_option_combo_id, completed, completed_by
  - dataset_id -> DataSet (many-to-one)
  - org_unit_id -> OrganisationUnit (many-to-one)
  - period -> Period (many-to-one)
- **CompleteDataSetRegistration**: dataset_id, period, org_unit_id, category_option_combo_id, attributes, exported
  - dataset_id -> DataSet (many-to-one)
  - org_unit_id -> OrganisationUnit (many-to-one)
  - period -> Period (many-to-one)
- **OrganisationUnit**: uid, name, short_name, parent, level, organisation_unit_type, coordinates, open_date, closed_date, active
  - parent -> OrganisationUnit (many-to-one)
  - org_unit_id -> DataValue (one-to-many)
  - org_unit_id -> DataSetCompletion (one-to-many)
  - org_unit_id -> DatasetApprovalState (one-to-many)
  - org_unit_id -> DataApproval (one-to-many)
  - org_unit_id -> TrackedEntityInstance (one-to-many)
  - org_unit_id -> Enrollment (one-to-many)
  - org_unit_id -> ProgramInstance (one-to-many)
  - org_unit_id -> Event (one-to-many)
- **OrganisationUnitGroup**: uid, name, members
  - members -> OrganisationUnit (one-to-many)
  - members -> User (one-to-many)
- **CategoryOptionSet**: uid, name, options, render_type, allow_api_use
  - options -> CategoryOption (one-to-many)
  - option_set_id -> DataElement (one-to-many)
- **CategoryOption**: uid, name, code, color, start_date, end_date
  - category_options -> CategoryOptionCombo (many-to-many)
- **CategoryOptionCombo**: uid, category_options
  - category_options -> CategoryOption (many-to-many)
  - category_combo -> DataElement (one-to-many)
  - category_option_combo_id -> DataValue (one-to-many)
  - category_option_combo_id -> DataSet (one-to-many)
  - category_option_combo_id -> DatasetApprovalState (one-to-many)
  - category_option_combo_id -> DataSetCompletion (one-to-many)
  - category_option_combo_id -> CompleteDataSetRegistration (one-to-many)
- **DataElement**: uid, name, short_name, value_type, option_set_id, category_combo, min_value, max_value, aggregation_type, url, active
  - option_set_id -> CategoryOptionSet (many-to-one)
  - category_combo -> CategoryOptionCombo (many-to-one)
  - data_element_id -> DataValue (one-to-many)
  - numerator -> Indicator (one-to-many)
- **Indicator**: uid, name, short_name, numerator, denominator, value_type, domain, active
  - numerator -> DataElement (many-to-one)
- **PeriodType**: id, name, iso_8601, custom, period_length
  - period_type_id -> Period (one-to-many)
  - period_type_id -> DataInputPeriod (one-to-many)
  - period_type_id -> DataSet (one-to-many)
  - period_type -> Program (one-to-many)
- **Period**: start_date, end_date, iso_date, period_type_id
  - period_type_id -> PeriodType (many-to-one)
  - period -> DataValue (one-to-many)
  - period -> DataSetCompletion (one-to-many)
  - period -> CompleteDataSetRegistration (one-to-many)
  - period_id -> DatasetApprovalState (one-to-many)
  - period_id -> DataApproval (one-to-many)
- **DataInputPeriod**: id, period_type_id, start_date, end_date, opening_date, closed_date
  - period_type_id -> PeriodType (many-to-one)
- **TrackedEntityType**: uid, name, tracked_entity_attributes
  - tracked_entity_attributes -> TrackedEntityAttribute (one-to-many)
  - tracked_entity_type_id -> TrackedEntityInstance (one-to-many)
- **TrackedEntityAttribute**: uid, name, value_type, unique, program_attribute
  - tracked_entity_attributes -> TrackedEntityType (many-to-one)
- **TrackedEntityInstance**: uid, tracked_entity_type_id, org_unit_id, attributes, deleted
  - tracked_entity_type_id -> TrackedEntityType (many-to-one)
  - org_unit_id -> OrganisationUnit (many-to-one)
  - tracked_entity_instance_id -> Enrollment (one-to-many)
- **Program**: uid, name, org_unit_scope, period_type
  - period_type -> PeriodType (many-to-one)
  - program_id -> ProgramStage (one-to-many)
  - program_id -> Enrollment (one-to-many)
- **ProgramStage**: uid, program_id, name, repeatable, period_days
  - program_id -> Program (many-to-one)
  - program_stage_id -> ProgramInstance (one-to-many)
  - program_stage_id -> Event (one-to-many)
- **Enrollment**: uid, tracked_entity_instance_id, program_id, org_unit_id, status, enrolled_date, completed_date
  - tracked_entity_instance_id -> TrackedEntityInstance (many-to-one)
  - program_id -> Program (many-to-one)
  - org_unit_id -> OrganisationUnit (many-to-one)
  - enrollment_id -> ProgramInstance (one-to-many)
- **ProgramInstance**: uid, enrollment_id, program_stage_id, org_unit_id, status, event_date
  - enrollment_id -> Enrollment (many-to-one)
  - program_stage_id -> ProgramStage (many-to-one)
  - org_unit_id -> OrganisationUnit (many-to-one)
  - program_instance_id -> Event (one-to-many)
- **Event**: uid, program_instance_id, program_stage_id, event_date, org_unit_id, status, completed_date
  - program_instance_id -> ProgramInstance (many-to-one)
  - program_stage_id -> ProgramStage (many-to-one)
  - org_unit_id -> OrganisationUnit (many-to-one)

## Contracts
- Contract `data-entry-api` [http] data-entry -> DHIS2 Capture mobile app -> web capture frontend -> tracker import clients (R, o, u, t, i, n, e,  , d, a, t, a,  , e, n, t, r, y,  , v, a, l, i, d, a, t, e, s,  , a, n, d,  , s, t, o, r, e, s,  , d, a, t, a,  , v, a, l, u, e,  , s, e, t, s,  , -, >,  , D, E, V, -, R, 0, 1, ,,  , D, E, V, -, R, 0, 3, ,,  , D, E, V, -, R, 0, 4, ,,  , D, E, V, -, R, 0, 5, ,,  , D, E, V, -, R, 0, 8, ,,  , D, E, V, -, R, 0, 9, ,,  , D, E, V, -, R, 1, 1, ,,  , D, E, V, -, R, 1, 4, ,,  , D, E, V, -, R, 1, 5)
  - idempotency: data value sets upsert by natural key; delete markers remove values (DEV-R01, DEV-R02)
- Contract `tracker-import` [job] tracker -> data-entry (T, r, a, c, k, e, r,  , i, m, p, o, r, t, s,  , r, u, n,  , p, r, o, g, r, a, m,  , r, u, l, e, s,  , a, n, d,  , w, r, i, t, e,  , e, n, r, o, l, l, m, e, n, t, s, /, e, v, e, n, t, s,  , -, >,  , T, R, K, -, R, 0, 8, ,,  , T, R, K, -, R, 0, 9, ,,  , T, R, K, -, R, 1, 0, ,,  , T, R, K, -, R, 1, 1)
  - idempotency: import validated per batch; failed rows report per-row errors without partial writes (TRK-R11)
  - on_failure: a failed batch rolls back; per-row errors are returned to the importer (TRK-R11, DEV-R14)
- Contract `approval-gating` [http] approvals -> data-entry -> tracker (A, p, p, r, o, v, a, l,  , s, t, a, t, e,  , g, a, t, e, s,  , d, a, t, a,  , e, n, t, r, y,  , a, n, d,  , d, e, l, e, t, i, o, n,  , -, >,  , A, P, R, -, R, 0, 4, ,,  , A, P, R, -, R, 0, 5, ,,  , A, P, R, -, R, 0, 7, ,,  , A, P, R, -, R, 0, 8, ,,  , A, P, R, -, R, 0, 9, ,,  , A, P, R, -, R, 1, 0)
  - idempotency: approval actions append serialized state requests; repeats conflict instead of double-applying (APR-R09)
- Contract `metadata-resolution` [http] metadata -> data-entry -> tracker -> approvals (E, n, t, r, y,  , v, a, l, i, d, a, t, i, o, n,  , r, e, s, o, l, v, e, s,  , d, a, t, a, s, e, t, s, ,,  , e, l, e, m, e, n, t, s, ,,  , p, e, r, i, o, d, s,  , a, n, d,  , o, r, g,  , u, n, i, t, s,  , -, >,  , M, E, T, -, R, 1, 1, ,,  , M, E, T, -, R, 1, 2, ,,  , D, E, V, -, R, 0, 3, ,,  , D, E, V, -, R, 0, 5, ,,  , T, R, K, -, R, 0, 8)
  - idempotency: metadata reads are immutable lookups keyed by UID (MET-R11, MET-R12)
- Contract `period-lifecycle` [job] periods -> data-entry (D, a, t, a,  , i, n, p, u, t,  , p, e, r, i, o, d, s,  , o, p, e, n,  , a, n, d,  , c, l, o, s, e,  , e, n, t, r, y,  , w, i, n, d, o, w, s,  , -, >,  , P, E, R, -, R, 0, 5, ,,  , P, E, R, -, R, 0, 6, ,,  , P, E, R, -, R, 0, 8, ,,  , D, E, V, -, R, 1, 1)
  - idempotency: closing/reopening a data input period flips flags on the same configuration row (PER-R05, PER-R06)
  - on_failure: a failed close leaves the period open and is audited; no partial state (PER-R06)
- Contract `readable-tables-refresh` [job] data-entry -> analytics consumers (C, o, m, p, l, e, t, i, o, n,  , f, l, a, g, s,  , a, n, d,  , e, x, p, o, r, t,  , r, e, g, i, s, t, r, a, t, i, o, n, s,  , d, r, i, v, e,  , a, n, a, l, y, t, i, c, s,  , s, l, i, c, e, s,  , -, >,  , D, E, V, -, R, 1, 2, ,,  , D, E, V, -, R, 1, 3)
  - idempotency: readable-table refresh is recomputed from operational tables; reruns converge (NF02)
  - on_failure: refresh failure leaves stale analytics while entry writes continue unaffected (NF02)
- Contract `access-enforcement` [http] access -> data-entry -> tracker -> metadata -> approvals (R, o, l, e, s, ,,  , g, r, o, u, p, s, ,,  , s, h, a, r, i, n, g,  , a, n, d,  , o, r, g,  , u, n, i, t,  , s, c, o, p, e,  , g, a, t, e,  , e, v, e, r, y,  , w, r, i, t, e,  , -, >,  , A, C, C, -, R, 0, 1, ,,  , A, C, C, -, R, 0, 4, ,,  , A, C, C, -, R, 0, 5, ,,  , A, C, C, -, R, 0, 7, ,,  , A, C, C, -, R, 0, 9, ,,  , D, E, V, -, R, 0, 9, ,,  , T, R, K, -, R, 0, 8, ,,  , A, P, R, -, R, 0, 8)
  - idempotency: every request re-resolves roles, groups and org unit scope (ACC-R01, NF03)

---
Gate status: OK
