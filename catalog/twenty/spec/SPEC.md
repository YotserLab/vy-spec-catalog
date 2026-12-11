# Spec (generated; do not edit)

**Open-source CRM where workspace teams model custom objects and fields, move opportunities through pipeline stages and link tasks, notes and timeline activities to records.**  (size M)

**Users:** workspace_admin: Workspace administrator who creates custom objects and fields and manages workspace metadata; member: Workspace member who creates and updates CRM records, tasks and notes; system_jobs: Internal workspace migrations, query hooks and timeline listeners that enforce invariants automatically

**Scope:** custom object and field metadata validation, lifecycle and workspace migrations; opportunity pipeline stages, amounts, relations and the kanban by-stage view; tasks, notes, junction link records and timeline activity generation

**Out of scope:** user authentication, sign-in providers, workspaces billing and subscriptions; email and calendar synchronization pipelines and their provider connectors; workflow automation builder, branching logic and step execution engine; dashboards, chart widgets and analytics aggregation execution; front-end rendering, theming and design-system behavior

## custom_objects (COB) - Workspace-scoped object and field metadata validation and lifecycle enforced before workspace migrations.
- **ObjectMetadata**: universalIdentifier, workspace_id, nameSingular, namePlural, labelSingular, labelPlural, isSystem, isRemote, isActive, isLabelSyncedWithName, labelIdentifierFieldMetadataUniversalIdentifier
- **FieldMetadata**: universalIdentifier, objectMetadataUniversalIdentifier, name, type, label, isSystem, isActive, isNullable, defaultValue, options
- **WorkspaceMigration**: workspace_id, actions, status, created_at
- States ObjectMetadata: draft -> active -> inactive | deleted
- States FieldMetadata: active -> inactive | deleted
- `COB-R01` Object singular and plural names must each be 1 to 63 characters, start with a lowercase letter, contain only alphanumeric characters and be camelCase; reserved metadata keywords are rejected.
- `COB-R02` Object singular and plural names cannot be identical ignoring case, and no other object in the workspace may share the singular or plural name in either direction.
- `COB-R03` When isLabelSyncedWithName is true, validation fails unless singular and plural names stay derivable from their labels.
- `COB-R04` Creating an object whose universal identifier already exists in the optimistic flat-object maps is rejected.
- `COB-R05` Remote objects are rejected both on creation and deletion because remote objects are not supported.
- `COB-R06` System objects cannot be updated except for the overrides and isActive properties, and system objects cannot be deleted outside system builds.
- `COB-R07` Standard objects belonging to the twenty standard application cannot be deleted by non-standard callers.
- `COB-R08` Updating an object's label identifier field reference to null is rejected, and the field currently referenced as label identifier cannot be deactivated.
- `COB-R09` System fields accept updates only to universalSettings and isActive, including overrides; any other updated property fails validation.
- `COB-R10` Relation and morph-relation fields reject updates to any property outside the relation-comparison allowlist.
- `COB-R11` Field names follow the same 1 to 63 character, lowercase-start alphanumeric rule as object names, and reserved keywords are rejected for non-standard callers.
- `COB-R12` Renaming a field is validated against name availability, composite column-name collisions and formulas that read the old field name.

**Stories:**
- `COB-UC01` [P1] Administrator creates a custom object with valid names (COB-R01, COB-R02, COB-R04)
  - Given nameSingular vendor and namePlural vendors, when validation runs, then no error is produced
  - Given another object already named vendors, when creation validates, then it fails with object-already-exists
- `COB-UC02` [P1] Administrator tries to mutate a system object (COB-R06, COB-R07, COB-R08)
  - Given a system object, when a column other than isActive or overrides is updated, then validation fails
  - Given the label identifier field, when it is deactivated, then validation fails
- `COB-UC03` [P2] Administrator edits a relation field (COB-R09, COB-R10, COB-R12)
  - Given a relation field, when a non-relation property is updated, then validation fails listing the forbidden properties

## pipelines (PIPE) - Opportunity records, stage select semantics, amount currency, record relations and the standard kanban by-stage view.
- **Opportunity**: id, workspace_id, name, amount, closeDate, stage, position, companyId, pointOfContactId, createdBy, created_at, updated_at, deleted_at
- **Company**: id, workspace_id, name
- **Person**: id, workspace_id, name, emails
- States Opportunity: NEW -> SCREENING -> MEETING -> PROPOSAL -> CUSTOMER | deleted
- `PIPE-R01` Opportunity stage is a non-nullable SELECT field whose standard options in positions 0 through 4 are NEW, SCREENING, MEETING, PROPOSAL and CUSTOMER, with default value NEW.
- `PIPE-R02` Opportunity amount is a nullable CURRENCY composite field; no transition validation forbids moving between any two stages.
- `PIPE-R03` Opportunity company and pointOfContact are nullable MANY_TO_ONE relations to company and person with onDelete SET_NULL, so deleting the related record detaches rather than deleting the opportunity.
- `PIPE-R04` The standard By Stage view is a kanban view grouped by the stage field that aggregates amount with the SUM operation.
- `PIPE-R05` The standard kanban view groups appear in stage order NEW, SCREENING, MEETING, PROPOSAL, CUSTOMER at positions 0 to 4 and are all visible.
- `PIPE-R06` Every record carries a system-managed non-nullable float position defaulting to 0 used for ordering inside views and groups.
- `PIPE-R07` Record createdBy and updatedBy are system ACTOR fields that are not UI-editable and default to a MANUAL source named System with null workspace member.
- `PIPE-R08` The opportunity index table view exists separately from the kanban view, so the same records are listable without stage grouping.
- `PIPE-R09` Person duplicate-detection criteria exist in standard metadata so person records linked as point of contact participate in deduplication.
- `PIPE-R10` Opportunities, people and companies are workspace-scoped records; cross-workspace reads never leak through the workspace ORM context.

**Stories:**
- `PIPE-UC01` [P1] Member creates an opportunity and advances it through the pipeline (PIPE-R01, PIPE-R02)
  - Given a new opportunity without explicit stage, when it is created, then stage is NEW
  - Given an opportunity at SCREENING, when the member sets stage to PROPOSAL, then no transition validation blocks it
- `PIPE-UC02` [P1] Company linked to opportunities is deleted (PIPE-R03)
  - Given an opportunity linked to a company, when the company is deleted, then the opportunity survives with companyId null
- `PIPE-UC03` [P1] Member opens the by-stage kanban board (PIPE-R04, PIPE-R05, PIPE-R06)
  - Given opportunities in several stages, when the By Stage view renders, then one visible group exists per stage in the standard order and amounts aggregate with SUM

## activities (ACT) - Tasks, notes, polymorphic junction link records, cascade soft-delete or restore behavior and timeline activity generation.
- **Task**: id, workspace_id, title, bodyV2, status, position, dueAt, created_at, deleted_at
- **Note**: id, workspace_id, title, bodyV2, position, created_at, deleted_at
- **TaskTarget**: id, taskId, targetPersonId, targetCompanyId, targetOpportunityId, custom, created_at, deleted_at
- **NoteTarget**: id, noteId, targetPersonId, targetCompanyId, targetOpportunityId, custom, created_at, deleted_at
- **TimelineActivity**: id, happensAt, timelineActivityTypeId, objectSingularName, recordId, linkedRecordId, properties
- States Task: to-do -> in-progress -> done | deleted
- States TaskTarget: active -> soft_deleted -> restored
- States TimelineActivity: created -> updated_happens_at | deleted
- `ACT-R01` Task status is a SELECT field with standard options for to-do, in-progress and done stored as uppercase snake-case wire values, with the to-do option as default.
- `ACT-R02` Tasks and notes are linked to person, company or opportunity records through taskTarget and noteTarget junction records, never through direct foreign keys on the task or note.
- `ACT-R03` A junction record carries one foreign key per linkable object type and exactly one target key is set per link; custom objects extend noteTarget and taskTarget with their own target keys.
- `ACT-R04` Deleting a task soft-deletes every taskTarget row whose taskId matches, and restoring the task restores those same junction rows.
- `ACT-R05` Deleting a note soft-deletes every noteTarget row whose noteId matches, and restoring the note restores those same junction rows.
- `ACT-R06` The delete and restore cascades run as post-query hooks on deleteOne and restoreOne operations and do nothing when the payload is empty.
- `ACT-R07` Timeline activities are generated from object record events only when source or junction routing rules exist for the object; otherwise the whole batch is skipped.
- `ACT-R08` Timeline activity properties keep only the event diff, and events with no audit-logged field changes produce no payload.
- `ACT-R09` When an updated event changes the source record happensAt resolution, linked timeline activities have their happensAt synchronized even if the field itself is hidden from the timeline.
- `ACT-R10` Timeline rows record the actor, workspace member resolution and a cached display name of the linked record at generation time.
- `ACT-R11` Timeline generation runs in a system workspace context after the original mutation completes, so listener failures never roll back the triggering record write.
- `ACT-R12` Linking one note or task to several records means one junction record per target, each created independently.

**Stories:**
- `ACT-UC01` [P1] Member creates a task and links it to a person and a company (ACT-R01, ACT-R02, ACT-R03, ACT-R12)
  - Given a task in the default to-do status, when the member links it to a person, then a taskTarget row with only targetPersonId set is created
  - Given the same task, when the member also links a company, then a second independent taskTarget row is created
- `ACT-UC02` [P1] Member deletes and restores a note (ACT-R04, ACT-R05, ACT-R06)
  - Given a note with two noteTarget rows, when the note is deleted, then both junction rows are soft-deleted
  - Given the soft-deleted junction rows, when the note is restored, then they are restored
- `ACT-UC03` [P2] Record event produces a timeline activity (ACT-R07, ACT-R08, ACT-R09, ACT-R11)
  - Given an object without routing rules, when record events fire, then no timeline rows are written
  - Given a diff-bearing event on a ruled object, when the listener runs, then a timeline row storing only the diff is inserted

## Non-functional
- `NF01` Every object, field, record, junction and timeline row is scoped to a single workspace and processed inside workspace-migration or workspace-ORM transactions.
- `NF02` Metadata changes are validated before workspace migrations run, so an invalid object or field definition never produces partial schema changes.
- `NF03` Timeline generation runs asynchronously as event listeners outside the request path and is skipped entirely for objects without rules.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 4e036d8 on main; coverage is partial and limited to the stated focus.

## Constraints
- **team**: na: upstream is an open-source project (twentyhq/twenty) with no fixed delivery team
- **deadline**: na: continuous open-source delivery, no fixed deadline
- **budget_monthly**: na: self-hosted open-source software; hosting cost belongs to the operator
- **infra_allowed**: ['postgresql', 'redis', 'docker-compose']
- **infra_forbidden**: ['managed-only services without a self-hosted path']

## Technical plan
- **backend**: NestJS (TypeScript) modular monolith exposing a GraphQL API, TypeORM entities and a workspace-scoped ORM context
- **frontend**: React 18 SPA built with Vite, Jotai state and Linaria styling
- **database**: PostgreSQL 16 with one schema per workspace plus shared metadata tables
- **queue**: Redis-backed workers executing workspace migrations and async timeline jobs
- **hosting**: Docker Compose self-hosted images published as twentycrm/twenty
- `D01` Objects and fields are described by metadata rows (ObjectMetadata, FieldMetadata) and applied through per-workspace migrations instead of static SQL per object
  - because: Custom objects are user-defined at runtime; metadata plus workspace migrations keep validation centralized (COB-R01, COB-R04) and avoid per-object DDL on the request path
  - rejected: One physical table per custom object created by raw DDL
  - accepted_loss: Every query pays metadata indirection and migrations fan out per workspace
  - revisit_when: Workspace count or field-type complexity makes per-workspace migrations a bottleneck
- `D02` Workspace isolation is enforced by a dedicated schema and ORM context per workspace
  - because: Tenant isolation must hold for every record read and write (PIPE-R10, NF01); schema-per-workspace makes cross-workspace leaks structurally impossible
  - rejected: Shared tables with workspace_id filters enforced only in application code
  - accepted_loss: Instance commands and migrations must run once per workspace
  - revisit_when: Workspace count makes schema fan-out or backup cost unacceptable
- `D03` Timeline activities and cascades run as async listeners outside the request path on Redis-backed workers
  - because: Record mutations must stay fast and timeline generation is skipped for objects without rules (ACT-R07, NF03)
  - rejected: Synchronous timeline writes inside the record mutation transaction
  - accepted_loss: Timeline rows are eventually consistent and listener failures are only logged
  - revisit_when: Downstream features need read-your-writes timeline guarantees

## Data model
- **Task**: id, workspace_id, title, bodyV2, status, position, dueAt, created_at, deleted_at
  - taskId -> TaskTarget (one-to-many)
- **Note**: id, workspace_id, title, bodyV2, position, created_at, deleted_at
  - noteId -> NoteTarget (one-to-many)
- **TaskTarget**: id, taskId, targetPersonId, targetCompanyId, targetOpportunityId, custom, created_at, deleted_at
  - taskId -> Task (many-to-one)
  - targetPersonId -> Person (many-to-one)
  - targetCompanyId -> Company (many-to-one)
  - targetOpportunityId -> Opportunity (many-to-one)
- **NoteTarget**: id, noteId, targetPersonId, targetCompanyId, targetOpportunityId, custom, created_at, deleted_at
  - noteId -> Note (many-to-one)
  - targetPersonId -> Person (many-to-one)
  - targetCompanyId -> Company (many-to-one)
  - targetOpportunityId -> Opportunity (many-to-one)
- **TimelineActivity**: id, happensAt, timelineActivityTypeId, objectSingularName, recordId, linkedRecordId, properties
- **ObjectMetadata**: universalIdentifier, workspace_id, nameSingular, namePlural, labelSingular, labelPlural, isSystem, isRemote, isActive, isLabelSyncedWithName, labelIdentifierFieldMetadataUniversalIdentifier
  - labelIdentifierFieldMetadataUniversalIdentifier -> FieldMetadata (many-to-one)
- **FieldMetadata**: universalIdentifier, objectMetadataUniversalIdentifier, name, type, label, isSystem, isActive, isNullable, defaultValue, options
  - objectMetadataUniversalIdentifier -> ObjectMetadata (many-to-one)
- **WorkspaceMigration**: workspace_id, actions, status, created_at
- **Opportunity**: id, workspace_id, name, amount, closeDate, stage, position, companyId, pointOfContactId, createdBy, created_at, updated_at, deleted_at
  - companyId -> Company (many-to-one)
  - pointOfContactId -> Person (many-to-one)
- **Company**: id, workspace_id, name
- **Person**: id, workspace_id, name, emails

## Contracts
- Contract `graphql_api` [http] Twenty Frontend -> custom_objects -> pipelines -> activities (M, e, t, a, d, a, t, a,  , v, a, l, i, d, a, t, i, o, n,  , g, a, t, e, s,  , e, v, e, r, y,  , o, b, j, e, c, t,  , a, n, d,  , f, i, e, l, d,  , c, h, a, n, g, e,  , -, >,  , C, O, B, -, R, 0, 1, ,,  , C, O, B, -, R, 0, 2, ;,  , r, e, c, o, r, d,  , a, c, c, e, s, s,  , s, t, a, y, s,  , i, n, s, i, d, e,  , t, h, e,  , w, o, r, k, s, p, a, c, e,  , O, R, M,  , c, o, n, t, e, x, t,  , -, >,  , P, I, P, E, -, R, 1, 0)
  - idempotency: Queries are read-only and idempotent; mutations carry updatedAt-style optimistic checks and are not retried blindly
  - on_failure: na: synchronous http; failed mutations surface GraphQL errors to the caller
- Contract `workspace_migration_job` [job] custom_objects -> custom_objects (D, u, p, l, i, c, a, t, e,  , o, b, j, e, c, t,  , i, d, e, n, t, i, f, i, e, r, s,  , a, r, e,  , r, e, j, e, c, t, e, d,  , b, e, f, o, r, e,  , m, i, g, r, a, t, i, o, n,  , -, >,  , C, O, B, -, R, 0, 4, ;,  , s, y, s, t, e, m,  , o, b, j, e, c, t, s,  , c, a, n, n, o, t,  , b, e,  , d, e, l, e, t, e, d,  , b, y,  , m, i, g, r, a, t, i, o, n, s,  , -, >,  , C, O, B, -, R, 0, 7)
  - idempotency: Migration actions are recorded on the WorkspaceMigration row and resume from recorded status
  - on_failure: A failed migration leaves the WorkspaceMigration status failed; no partial schema change is committed (NF02)
- Contract `timeline_activity_events` [event] pipelines -> activities (T, i, m, e, l, i, n, e,  , a, c, t, i, v, i, t, i, e, s,  , a, r, e,  , g, e, n, e, r, a, t, e, d,  , o, n, l, y,  , w, h, e, n,  , r, o, u, t, i, n, g,  , r, u, l, e, s,  , e, x, i, s, t,  , -, >,  , A, C, T, -, R, 0, 7, ;,  , j, u, n, c, t, i, o, n,  , c, a, s, c, a, d, e, s,  , r, u, n,  , a, s,  , p, o, s, t, -, q, u, e, r, y,  , h, o, o, k, s,  , -, >,  , A, C, T, -, R, 0, 6)
  - idempotency: Timeline rows deduplicate per record event and keep only the event diff (ACT-R08)
  - on_failure: Listener failures are logged after the mutation completes; timeline generation is skipped for objects without routing rules (NF03)

---
Gate status: OK
