# Spec (generated; do not edit)

**Budibase is a low-code platform where builders create internal web apps backed by tables (internal or external datasources), screens, automations and role-based access, published to end users.**  (size L)

**Users:** platform_admin: Instance or tenant administrator managing workspaces, apps, users, groups and global settings; builder: User allowed to create and edit apps, tables, screens, automations and queries; app_admin: App-level ADMIN role; manages roles, permissions, datasources and automations inside one app; power_user: App-level POWER role; elevated app user inheriting BASIC; basic_user: Logged-in app user with WRITE builtin permissions; public_user: Unauthenticated visitor; only PUBLIC-permitted resources are visible; automation: System actor that runs automation triggers and steps

**Scope:** app lifecycle: create, rename, duplicate, disable, delete; internal tables with typed schema, constraints, views and relationships; row CRUD, attachments, search and formula fields; screens, layouts, routing and components; automations with triggers, filters and steps; users, invites, groups and app-level roles; role inheritance and per-resource permissions; external datasources and saved queries

**Out of scope:** Budibase Cloud billing and deployment pipelines (pro/); AI agents and LLM features; mobile native apps; app theming marketplace; public REST API token management details

## app (APP) - Lifecycle of workspace apps: creation, editing metadata, duplication, disable and removal.
- **WorkspaceApp**: id, name, url, navigation, theme, customTheme, isDefault, disabled, projectIds
- States WorkspaceApp: active -> disabled -> deleted
- `APP-R01` Creating an app requires a unique name and generates a URL slug derived from it; duplicate slugs are rejected.
- `APP-R02` A new app starts with a default navigator and a default font theme, and isDefault is false.
- `APP-R03` Duplicating an app copies its screens, tables, datasources, automations and settings into a new app with new IDs.
- `APP-R04` Disabling an app keeps its data but prevents it from being served to end users until re-enabled.
- `APP-R05` Deleting an app removes its dedicated database and all app resources permanently.
- `APP-R06` Renaming an app preserves its URL unless a new URL is explicitly provided.
- `APP-R07` At most one app per workspace may be marked isDefault; changing default transfers the flag.
- `APP-R08` App metadata updates are validated so name and URL stay non-empty strings within length limits.
- `APP-R09` Assigning projects to an app propagates the assignment to the app's dependent resources.
- `APP-R10` If an app operation fails, the error is returned and no partial resource is left visible.
- `APP-R11` Each app stores its tables, rows, screens, datasources and automations in a dedicated database isolated from other apps in the workspace.

**Stories:**
- `APP-UC01` [P1] Builder creates an app and sees it listed (APP-R01, APP-R02)
  - Given a workspace with no apps, when a builder creates an app named 'CRM', then an app with a derived URL slug appears in the app list
  - Given the create form, when the name is empty, then validation fails and no app is created
- `APP-UC02` [P1] Builder duplicates an existing app as a template (APP-R03)
  - Given an app with tables and screens, when the builder duplicates it, then a new app contains equivalent resources with different IDs
- `APP-UC03` [P2] Admin disables an app temporarily (APP-R04)
  - Given a published app, when an admin disables it, then its URL no longer serves the app

## table (TAB) - Internal tables and their typed schema: columns, constraints, views, relationships and evolution rules.
- **Table**: id, name, sourceType, schema, views, primary, primaryDisplay, indexes, rowHeight
- **FieldSchema**: name, type, subtype, constraints, autocolumn, default
- **View**: id, name, schema, sort, filters, groupBy, calculationFields
- `TAB-R01` A table column has a fixed type (string, number, boolean, date, attachment, link, formula, auto, options, array, json) chosen at creation.
- `TAB-R02` Changing an existing column's type is forbidden; the save is rejected with an error.
- `TAB-R03` Column names must be unique case-insensitively within a table.
- `TAB-R04` Renaming a LINK (relationship) column is forbidden.
- `TAB-R05` Column renames on internal tables are tracked as pending renames and applied to stored rows asynchronously.
- `TAB-R06` Field constraints enforce presence (required), length min/max, numeric range, datetime earliest/latest, option inclusion and email format on row writes.
- `TAB-R07` OPTIONS and ARRAY columns reject values outside their declared inclusion list.
- `TAB-R08` LINK columns store no data on the row; they declare one-to-many, many-to-one or many-to-many relationships between tables.
- `TAB-R09` Many-to-many relationships on external datasources use junction tables whose foreign-key columns are marked as auto columns.
- `TAB-R10` Auto columns (created_at, updated_at, auto ID, created_by, updated_by) are system-managed and cannot be edited as regular values.
- `TAB-R11` Formula columns compute values from other columns; static formulas are evaluated at write time and dynamic ones at read time.
- `TAB-R12` Every table has a primaryDisplay column used as the human-readable identifier in pickers and links.
- `TAB-R13` Views save a named projection of a table (columns, sort, filters, grouping, calculations) and sync their schema when columns are added.
- `TAB-R14` Deleting a table removes it and its rows; views and links referencing it are cleaned up.
- `TAB-R15` New tables default permissions so only the ADMIN builtin role can read and write until changed.

**Stories:**
- `TAB-UC01` [P1] Builder creates a table with typed columns (TAB-R01, TAB-R03, TAB-R06)
  - Given the table editor, when the builder adds a required 'email' string column, then rows missing it are rejected
  - Given an existing table, when the builder tries to change a column type, then the save fails
- `TAB-UC02` [P1] Builder links two tables with a relationship (TAB-R08, TAB-R09)
  - Given an Orders table and a Customers table, when the builder adds a many-to-one link, then order rows reference customer row IDs
- `TAB-UC03` [P2] Builder creates a filtered view over a table (TAB-R13)
  - Given a tasks table, when the builder saves a view filtered by status, then the view lists only matching rows

## row (ROW) - Row data operations on internal and external tables: create, read, update, delete, attachments, search and formulas.
- **Row**: id, tableId, data, rev, createdAt, updatedAt
- **Attachment**: url, key, size, extension
- **SearchQuery**: luceneQuery, sort, limit, skip
- `ROW-R01` Rows are stored per table; each row has a unique generated ID and a CouchDB-style revision for optimistic concurrency.
- `ROW-R02` Writing a row validates values against the table schema constraints declared in TAB-R06 and TAB-R07.
- `ROW-R03` Auto columns are populated by the system on create/update and cannot be supplied by the client.
- `ROW-R04` LINK fields accept a list of related row IDs on write and are expanded with display values on read.
- `ROW-R05` Static formula columns are computed and stored at write time; dynamic formulas are computed at read time.
- `ROW-R06` Attachment columns store metadata referencing files uploaded to object storage; files are uploaded before the row references them.
- `ROW-R07` Row updates use the row's current revision; a stale revision causes a conflict error instead of silent overwrite.
- `ROW-R08` Deleting a row removes it permanently; dependent links from other rows are cleaned up.
- `ROW-R09` Row listing supports Lucene-based search, sorting and pagination; invalid Lucene syntax returns a query error.
- `ROW-R10` Querying rows enforces the caller's effective role permissions for the table (READ/WRITE levels).
- `ROW-R11` Bulk row operations (import CSV, bulk update) apply the same schema validation per row and report per-row failures.
- `ROW-R12` Rows written through the public API expose the same permission checks as in-app access.
- `ROW-R13` If a row write fails validation, no partial data is persisted and the error identifies the failing field.
- `ROW-R14` Created_by/updated_by auto columns record the acting user or system identity.
- `ROW-R15` Dates are stored as ISO strings; datetime columns support date-only, time-only and timezone-ignoring subtypes.

**Stories:**
- `ROW-UC01` [P1] App user creates a row through a form (ROW-R01, ROW-R02, ROW-R13)
  - Given a permitted table, when a user submits valid data, then a row with a generated ID is created
  - Given an invalid value, when the user submits, then the write is rejected naming the field
- `ROW-UC02` [P1] User searches and pages through rows (ROW-R09, ROW-R10)
  - Given 500 rows, when a user searches with a Lucene query, then only matching rows within the page are returned
- `ROW-UC03` [P2] User uploads an attachment to a row (ROW-R06)
  - Given a file, when uploaded via the attachments endpoint, then the row stores its metadata and serves it back

## screen (SCR) - App screens built from layouts, components, routing and navigation metadata.
- **Screen**: id, name, layoutId, routing, props, components, showNavigation, variant
- **Layout**: id, name, props, components
- **Component**: id, type, styles, children, eventHandlers
- **Navigation**: links, logoUrl
- `SCR-R01` A screen belongs to exactly one app and optionally references a shared layout (header/footer/body).
- `SCR-R02` Every screen has a routing entry mapping a URL route to a role; unauthenticated access only resolves PUBLIC-routed screens.
- `SCR-R03` Each route within an app must be unique per role assignment; duplicate routes are rejected.
- `SCR-R04` Components nest inside layout regions; each component has a type, styles and optional children and event handlers.
- `SCR-R05` Data-bound components (table, form, detail) reference a table or view and a defined field mapping.
- `SCR-R06` Navigation defines the links and logo shown to app users; at most the configured navigation is rendered.
- `SCR-R07` Screen-level event handlers (onLoad, button clicks) trigger actions such as row operations, navigation or automations.
- `SCR-R08` A screen can be marked homeScreen for its role so it renders at the app root.
- `SCR-R09` Screens support custom CSS and per-screen background/gradient overrides.
- `SCR-R10` Deleting a screen removes its route; links pointing to it become invalid and must be fixed.
- `SCR-R11` PDF-variant screens render a printable document layout instead of the standard app shell.
- `SCR-R12` If a screen fails to render, the client shows an error state instead of partial content.

**Stories:**
- `SCR-UC01` [P1] Builder designs a screen bound to a table (SCR-R01, SCR-R04, SCR-R05)
  - Given a tasks table, when the builder adds a table component bound to it, then end users see the rows
- `SCR-UC02` [P1] Builder assigns routes per role (SCR-R02, SCR-R03, SCR-R08)
  - Given an admin screen and a public screen, when a visitor opens the app root, then only the PUBLIC-routed screen renders
- `SCR-UC03` [P2] Builder wires a button to create a row (SCR-R07)
  - Given a form screen, when the user clicks submit, then the configured row-create action runs and shows feedback

## automation (AUT) - Automations composed of a trigger, optional filters and an ordered list of action/logic steps.
- **Automation**: id, name, definition, disabled, trigger, steps, schema
- **AutomationStep**: id, type, stepId, inputs, outputs, internal
- **AutomationRun**: id, automationId, status, trigger, logs, outputs
- States Automation: enabled -> disabled
- States AutomationRun: queued -> running -> success | failed | stopped
- `AUT-R01` An automation has exactly one trigger (row saved/updated/deleted, app action, webhook, cron schedule, row action or email) followed by ordered steps.
- `AUT-R02` Row triggers fire only for changes on the configured table; row updated triggers may filter on changed fields.
- `AUT-R03` Trigger-level filters evaluate row data before the run starts; a failed filter stops the run with TRIGGER_FILTER_NOT_MET.
- `AUT-R04` Disabled automations never trigger and cannot be invoked externally.
- `AUT-R05` Steps execute sequentially; each step declares typed inputs and outputs bound to previous step results.
- `AUT-R06` Supported step categories include row CRUD, queries, API requests, scripts, filters, loops, delays, email, webhooks to Slack/Discord/Zapier/n8n and AI actions.
- `AUT-R07` A failing step marks the run failed and stops subsequent steps unless the step handles errors.
- `AUT-R08` App-action automations can be invoked from screens with typed fields that are coerced to the trigger schema.
- `AUT-R09` Webhook triggers expose a unique URL per automation; inbound payloads become trigger fields.
- `AUT-R10` Cron triggers run on a schedule; reboot triggers re-fire missed schedules after server restart in self-hosted single-tenant mode.
- `AUT-R11` Test runs execute synchronously and are marked as test runs so side effects and quotas are isolated.
- `AUT-R12` Automation runs are queued asynchronously; quotas limit concurrent automation steps.
- `AUT-R13` Row-action triggers flatten submitted fields into the trigger payload and strip reserved keys like appId and triggeredBy.
- `AUT-R14` Deleting an automation removes its trigger registrations; pending queued runs may still complete.
- `AUT-R15` Automation definitions validate that referenced tables, columns and steps exist before saving.

**Stories:**
- `AUT-UC01` [P1] Builder creates a row-saved automation that sends email (AUT-R01, AUT-R02, AUT-R05, AUT-R06)
  - Given a table, when a row is saved and filters pass, then the automation runs its steps in order
  - Given the trigger filter does not match, when a row is saved, then no steps execute
- `AUT-UC02` [P1] Builder tests an automation before publishing (AUT-R11)
  - Given a draft automation, when the builder runs a test, then results return synchronously marked as a test run
- `AUT-UC03` [P2] External system triggers an automation via webhook (AUT-R09, AUT-R13)
  - Given an enabled webhook automation, when an HTTP request hits its URL, then the payload fields feed the steps

## user (USR) - Global users, app membership, invites, groups, authentication and SSO identity.
- **User**: id, email, firstName, lastName, tenantId, roles, builder, admin, userGroups, status, ssoId
- **Invite**: id, email, info, expiresAt
- **UserGroup**: id, name, memberUserIds
- **UserBindings**: userId, roleId, globalId, provider, providerType
- States User: invited -> active -> inactive | deleted
- `USR-R01` Users authenticate by email; email uniqueness is enforced per tenant.
- `USR-R02` A user's roles map app IDs to role IDs; BUILDER and ADMIN flags grant app-management capabilities separately from data roles.
- `USR-R03` Inviting a user creates a pending invite with target apps, roles, builder and group assignments; accepting converts it into an active user.
- `USR-R04` Invite-derived assignments translate creator app access into builder access on the invited apps.
- `USR-R05` SSO users are identified by provider type and ssoId; local password login is disabled for pure SSO accounts.
- `USR-R06` Password reset flows set forceResetPassword so the user must choose a new password at next login.
- `USR-R07` User status can be active or inactive; inactive users cannot authenticate or hold effective permissions.
- `USR-R08` Groups collect users and can be assigned to roles so permissions apply to all members.
- `USR-R09` Removing a user's app access revokes their role entry for that app; global admin/builder flags are managed separately.
- `USR-R10` SCIM-synced users are marked with scimInfo and managed by the identity provider lifecycle.
- `USR-R11` Sensitive fields (password hashes, provider secrets) are stripped from API responses.
- `USR-R12` Deleting a user removes their memberships and sessions; historical created_by references remain as snapshots.
- `USR-R13` Platform-level roles (owner, admin, workspace manager, builder) are global to the installation and operate across all workspaces.

**Stories:**
- `USR-UC01` [P1] Admin invites a user to an app with a role (USR-R03, USR-R04)
  - Given an invite for app 'CRM' with role BASIC, when the user accepts, then they can read/write permitted rows
- `USR-UC02` [P1] User logs in with email and password (USR-R01, USR-R07)
  - Given an active user, when credentials are valid, then a session is issued; inactive users are rejected
- `USR-UC03` [P2] Admin assigns users to a group with table access (USR-R08)
  - Given a group granted WRITE on a table, when a member logs in, then they can edit its rows

## role (ROL) - App roles, builtin permission sets, inheritance and per-resource permission grants.
- **Role**: id, name, permissionId, inherits, permissions, uiMetadata
- **BuiltinPermission**: id, name, permissions
- **Permission**: type, level
- `ROL-R01` Permission levels are READ, WRITE, EXECUTE and ADMIN; WRITE implies READ on the same resource.
- `ROL-R02` Builtin permission sets are PUBLIC, READ_ONLY, WRITE, POWER and ADMIN, each bundling default permissions per resource type.
- `ROL-R03` Builtin roles form an inheritance chain ADMIN > POWER > BASIC > PUBLIC, with BUILDER as a separate app-editing role.
- `ROL-R04` Custom roles declare a base builtin permissionId plus optional inheritance from other roles; effective permissions are the union along the chain.
- `ROL-R05` Permissions are granted per resource type (table, screen, automation, query, view, webhook, row action, builder, creator) with explicit levels.
- `ROL-R06` A user's effective permissions on an app are computed from their assigned role plus every inherited role, cached per request.
- `ROL-R07` Users with no explicit app role default to the PUBLIC role; PUBLIC users may be anonymous.
- `ROL-R08` Granting a role access to a new resource auto-propagates consistent defaults so dependent resources stay reachable.
- `ROL-R09` Removing a permission from a role revokes it for all member users on next request.
- `ROL-R10` Role names/IDs must be unique within the app; builtin role IDs cannot be reassigned to custom roles.
- `ROL-R11` Only users whose effective permissions include ADMIN on the roles resource can modify role definitions.
- `ROL-R12` Table-level permissions support role lists for read and write separately, enabling column of access per role.

**Stories:**
- `ROL-UC01` [P1] Admin creates a custom role inheriting BASIC (ROL-R04, ROL-R05)
  - Given a custom role inheriting BASIC, when assigned to a user, then the user gets BASIC plus the custom grants
- `ROL-UC02` [P1] Admin restricts a table to specific roles (ROL-R01, ROL-R12)
  - Given a table granted WRITE to role 'Editors', when a BASIC user queries it, then access is denied
- `ROL-UC03` [P2] Public visitor reaches a public screen (ROL-R07)
  - Given a screen routed to PUBLIC, when an anonymous visitor opens it, then PUBLIC-permitted data renders

## datasource (DSC) - External datasources (SQL databases, REST APIs, cloud services) and saved queries that power app tables.
- **Datasource**: id, name, type, source, config, schemas, entities, isDeployed
- **Query**: id, name, datasourceId, query, fields, schema, parameters
- **RestTemplate**: id, name, path, method, headers, body
- `DSC-R01` A datasource declares a type (SQL integration, REST, Airtable, etc.) and connection config; credentials are stored encrypted.
- `DSC-R02` SQL datasources expose schemas and tables introspected from the remote database; tables map to app Table entities.
- `DSC-R03` External tables mirror the remote schema; column types map to Budibase field types with externalType preserved.
- `DSC-R04` Many-to-many links on external datasources are materialized through junction tables managed by Budibase.
- `DSC-R05` REST datasources can define RestTemplates describing endpoint path, method, headers and body for reusable calls.
- `DSC-R06` Datasource auth supports basic auth, API keys, OAuth2 and none; OAuth2 tokens refresh automatically.
- `DSC-R07` Saved queries bind parameters and define an output schema; they run against the datasource at request time.
- `DSC-R08` Query results are cached per request context; schema changes in the remote DB require re-introspection.
- `DSC-R09` Row writes to external tables translate Budibase field values into the remote column types.
- `DSC-R10` Datasource secrets are never returned by the API; responses mask credential fields.
- `DSC-R11` Testing a datasource connection reports success or the remote error without persisting changes.
- `DSC-R12` Deleting a datasource breaks dependent tables and queries; the deletion is blocked or cascades explicitly.
- `DSC-R13` External table row revisions use a synthetic rev field since remote DBs lack CouchDB revisions.

**Stories:**
- `DSC-UC01` [P1] Builder connects a Postgres datasource and picks tables (DSC-R01, DSC-R02, DSC-R03)
  - Given valid connection config, when the builder tests it, then schemas and tables are listed for selection
- `DSC-UC02` [P1] Builder creates a saved query with parameters (DSC-R07)
  - Given a SQL datasource, when the builder saves a parameterized query, then screens can bind its outputs
- `DSC-UC03` [P2] App reads rows from an external table (DSC-R09, DSC-R13)
  - Given an external table bound to a screen, when users page rows, then remote rows render with synthetic revisions

## Non-functional
- `NF01` App screen and row API responses are served under 500 ms p95 for tables up to 10k rows in dev benchmarks.
- `NF02` Every mutating request is authenticated; unauthenticated access only reaches PUBLIC-permission resources.
- `NF03` All stored credentials (datasource passwords, SMTP, OAuth secrets) are encrypted at rest and never returned by the API.
- `NF04` Monorepo packages build and lint with pinned dependencies in the lockfile.

## Assumptions (assumed, not confirmed)
- `A01` Spec covers the open-source packages (server, worker, backend-core, builder, frontend-core); pro/cloud-only features are out of scope.
- `A02` Permission checks are described at resource level (READ/WRITE/EXECUTE/ADMIN) without enumerating every endpoint.

## Constraints
- **team**: Budibase open-source community and Budibase Ltd contributors
- **deadline**: na: community open-source project with no fixed delivery deadline
- **budget_monthly**: na: self-hosted open-source; cost is limited to the operator's own infrastructure
- **infra_allowed**: ['couchdb (one database per app plus shared workspace DB)', 'redis (cache, sessions, queues)', 's3-compatible object storage such as MinIO or AWS S3 for attachments', 'smtp server for automation email steps', 'oidc/scim identity provider for SSO']
- **infra_forbidden**: ['vendor-hosted-only services required for core runtime (auth, storage, queues)']

## Technical plan
- **backend_api**: Node.js/TypeScript Koa server (packages/server)
- **background_worker**: Node.js worker process (packages/worker) for automation execution and scheduled jobs
- **shared_core**: packages/backend-core for db access, security and users; packages/types for the document model
- **database**: Apache CouchDB: one dedicated database per app plus a shared workspace database
- **cache_queue**: Redis for cache, sessions and job queues
- **object_storage**: S3-compatible object storage (MinIO or AWS S3) for attachments, local disk fallback
- **frontend_builder**: Svelte SPA (packages/builder + frontend-core) for app building and runtime
- **auth**: email/password sessions, OIDC/SCIM SSO, per-app role-based permissions
- `D01` Each app gets a dedicated CouchDB database isolated from other apps in the workspace
  - because: per-app isolation by design (APP-R11): independent data lifecycle, deletion and scaling
  - rejected: single shared database with app_id columns on every document
  - accepted_loss: cross-app queries need workspace-level APIs instead of direct joins
  - revisit_when: workloads need cross-app relational queries at scale
- `D02` Roles are builtin permission sets (PUBLIC, READ_ONLY, WRITE, POWER, ADMIN) plus custom roles inheriting a builtin base and other roles
  - because: uniform permission levels READ/WRITE/EXECUTE/ADMIN (ROL-R01) with an inheritance chain (ROL-R03) keep authorization predictable
  - rejected: per-user permission grants without role abstraction
  - accepted_loss: effective permissions must be computed as a union along the inheritance chain on each request
  - revisit_when: permission matrices grow beyond what role unions can express
- `D03` Automations run asynchronously through a job queue consumed by the worker process
  - because: automation runs are queued with concurrency quotas (AUT-R12) so heavy steps never block API requests
  - rejected: synchronous in-request execution of automation steps
  - accepted_loss: run results are eventually consistent; test runs are the synchronous escape hatch (AUT-R11)
  - revisit_when: latency-sensitive automations need sub-second end-to-end execution
- `D04` External SQL/REST datasources are mapped into Budibase tables with junction tables for many-to-many links
  - because: lets screens, rows and automations treat remote data like internal tables (DSC-R02, DSC-R04, TAB-R09)
  - rejected: per-datasource bespoke query UI without a unified table model
  - accepted_loss: remote schema drift requires re-introspection (DSC-R08) and remote rows use a synthetic rev (DSC-R13)
  - revisit_when: a datasource type cannot be expressed through the table/row abstraction

## Data model
- **WorkspaceApp**: id, name, url, navigation, theme, customTheme, isDefault, disabled, projectIds
  - app's dedicated database (APP-R11) -> Table (one-to-many)
  - app's dedicated database (APP-R11) -> Screen (one-to-many)
- **Automation**: id, name, definition, disabled, trigger, steps, schema
  - steps -> AutomationStep (one-to-many)
  - AutomationRun.automationId -> AutomationRun (one-to-many)
- **AutomationStep**: id, type, stepId, inputs, outputs, internal
  - Automation.definition.steps -> Automation (many-to-one)
- **AutomationRun**: id, automationId, status, trigger, logs, outputs
  - automationId -> Automation (many-to-one)
- **Datasource**: id, name, type, source, config, schemas, entities, isDeployed
  - Query.datasourceId -> Query (one-to-many)
  - datasource (DSC-R05) -> RestTemplate (one-to-many)
- **Query**: id, name, datasourceId, query, fields, schema, parameters
  - datasourceId -> Datasource (many-to-one)
- **RestTemplate**: id, name, path, method, headers, body
  - datasource (DSC-R05) -> Datasource (many-to-one)
- **Role**: id, name, permissionId, inherits, permissions, uiMetadata
  - permissions -> Permission (many-to-many)
  - inherits -> Role (many-to-many)
- **BuiltinPermission**: id, name, permissions
  - permissions -> Permission (many-to-many)
- **Permission**: type, level
- **Row**: id, tableId, data, rev, createdAt, updatedAt
  - tableId -> Table (many-to-one)
  - attachment columns in data (ROW-R06) -> Attachment (one-to-many)
- **Attachment**: url, key, size, extension
  - row attachment column -> Row (many-to-one)
- **SearchQuery**: luceneQuery, sort, limit, skip
- **Screen**: id, name, layoutId, routing, props, components, showNavigation, variant
  - app's dedicated database (APP-R11) -> WorkspaceApp (many-to-one)
  - layoutId -> Layout (many-to-one)
  - components -> Component (one-to-many)
  - data-bound components (SCR-R05) -> Table (many-to-many)
- **Layout**: id, name, props, components
  - components -> Component (one-to-many)
- **Component**: id, type, styles, children, eventHandlers
  - children -> Component (one-to-many)
- **Navigation**: links, logoUrl
- **Table**: id, name, sourceType, schema, views, primary, primaryDisplay, indexes, rowHeight
  - app's dedicated database (APP-R11) -> WorkspaceApp (many-to-one)
  - schema -> FieldSchema (one-to-many)
  - views -> View (one-to-many)
  - Row.tableId -> Row (one-to-many)
  - LINK columns (TAB-R08) -> Table (many-to-many)
- **FieldSchema**: name, type, subtype, constraints, autocolumn, default
  - Table.schema -> Table (many-to-one)
- **View**: id, name, schema, sort, filters, groupBy, calculationFields
  - Table.views -> Table (many-to-one)
- **User**: id, email, firstName, lastName, tenantId, roles, builder, admin, userGroups, status, ssoId
  - roles -> Role (many-to-many)
  - userGroups -> UserGroup (many-to-many)
  - Invite.email -> Invite (one-to-many)
- **Invite**: id, email, info, expiresAt
  - email -> User (many-to-one)
- **UserGroup**: id, name, memberUserIds
  - memberUserIds -> User (many-to-many)
- **UserBindings**: userId, roleId, globalId, provider, providerType
  - userId -> User (many-to-one)
  - roleId -> Role (many-to-one)

## Contracts
- Contract `row_api` [http] row -> screen -> automation (ROW-R01, ROW-R02, ROW-R07, ROW-R09, ROW-R10, ROW-R13)
  - idempotency: row writes validated against schema and applied with CouchDB rev optimistic concurrency (ROW-R07, ROW-R13)
- Contract `screen_runtime` [screen] screen -> app -> role (SCR-R01, SCR-R02, SCR-R03, SCR-R05, SCR-R07)
  - idempotency: screens are read-only builder artifacts; renders are idempotent (SCR-R12)
- Contract `automation_queue` [queue] ['row', 'automation'] -> automation (AUT-R01, AUT-R02, AUT-R03, AUT-R05, AUT-R07, AUT-R12)
  - idempotency: each AutomationRun is a distinct queued record; test runs are isolated (AUT-R11, AUT-R12)
  - on_failure: a failing step marks the run failed and stops subsequent steps; errors land in AutomationRun.logs (AUT-R07)
- Contract `automation_webhook` [http] automation -> external_webhook_callers (AUT-R09, AUT-R13, AUT-R04)
  - idempotency: each inbound payload creates a run; replays produce duplicate runs unless the automation deduplicates
  - on_failure: invalid payloads fail the run before steps execute; trigger filters stop non-matching runs (AUT-R03)
- Contract `cron_triggers` [job] automation -> automation (AUT-R10, AUT-R04, AUT-R12)
  - idempotency: cron fires once per schedule occurrence; missed schedules re-fire once after restart (AUT-R10)
  - on_failure: missed or failed cron runs are logged on the AutomationRun; disabled automations never fire (AUT-R04, AUT-R10)
- Contract `datasource_queries` [http] datasource -> table -> row (DSC-R02, DSC-R07, DSC-R08, DSC-R09, DSC-R13)
  - idempotency: saved queries are parameterized and re-executed per request; results cached per request context (DSC-R07, DSC-R08)
  - on_failure: remote errors surface to the caller; schema drift requires re-introspection (DSC-R08, DSC-R11)
- Contract `user_management` [http] user -> role -> app (USR-R01, USR-R02, USR-R03, USR-R05, USR-R07, USR-R08)
  - idempotency: invites are single-use with expiresAt; accepting creates the user once (USR-R03)

---
Gate status: OK
