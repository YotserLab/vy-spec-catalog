# Spec (generated; do not edit)

**Saltcorn is a no-code platform: admins define typed tables, views and pages, and end users interact through role-gated, plugin-extensible interfaces.**  (size L)

**Users:** root-admin: Operator of the whole installation; manages tenants, plugins and global config.; tenant-admin: Administrator of one tenant/schema; manages its tables, views, pages and plugins within policy.; admin: Privileged in-app role (low role id) that can edit schema objects and triggers.; user: Registered end user with a role id; accesses views, pages and rows per min_role and ownership.; anonymous: Unauthenticated visitor; treated as role 100 and limited to public objects.

**Scope:** User accounts: signup, password policy, email verification, reset tokens, roles, API tokens; Optional multi-tenancy via per-tenant database schemas, sessions and plugin policy; Tables and fields: types, required/unique constraints, role gates, ownership and Postgres RLS; Views: role/public gates, authorize hooks, get/post separation, pagination; Pages, page groups and menus composing the site and mobile apps; Triggers, workflows and plugin actions on table events; File uploads on local disk or S3 with per-tenant stores and role-gated reads; Plugin and pack installation with dependency checks and tenant restrictions; In-app notifications, event log, search and scheduled jobs

**Out of scope:** The visual builder UI internals (page/view editors markup); Mobile app binaries (saltcorn-mobile-app) beyond page-group targeting; Third-party plugin implementations themselves; The scapi REST API surface in detail (covered via API token rules)

## users (USR) - User accounts with configurable password policy, email verification, password reset tokens, privilege-ordered roles and per-user API tokens.
- **User**: id, email, password, role_id, language, verified_on, reset_password_token, reset_password_expiry, api_token
- **Role**: id, role
- **ApiToken**: user_id, token
- States User: unverified -> verified
- `USR-R01` Signup creates a user with a bcrypt-hashed password; emails must be valid and unique.
- `USR-R02` Password policy is configurable: minimum length (default 8), common-password blocklist, optional complexity regex or per-class requirements (upper, lower, number, special).
- `USR-R03` Email verification uses a single-use token of at least 10 characters; verifying can elevate the user's role when elevate_verified is configured.
- `USR-R04` Password reset issues a UUID token that is stored hashed and expires after 1 day; resetting the password clears the token.
- `USR-R05` Roles are ordered by privilege: lower role id means more privilege; anonymous requests act as role 100 and new users default to role 80.
- `USR-R06` Users can hold multiple API tokens (UUIDs stored per user); generating them is gated by the min_role_apikeygen config.
- `USR-R07` Each user has a language preference used for emails and UI.
- `USR-R08` Password changes and verification state changes emit events (e.g. UserVerified) consumed by triggers and notifications.
- `USR-R09` Optional config plain_password_triggers stores plaintext passwords to feed external triggers; it is off by default.

**Stories:**
- `USR-UC01` [P1] Visitor signs up and verifies email (USR-R01, USR-R02, USR-R03)
  - Given a valid email and acceptable password, when signup completes, then the user exists unverified with hashed password
  - Given a common password like 'password123', when signup is attempted, then it is rejected by the blocklist
  - Given a verification token, when submitted, then verified_on is set and role may be elevated
- `USR-UC02` [P1] User resets a forgotten password (USR-R04)
  - Given a reset request, when the emailed token is used within 1 day, then the password is updated and the token cleared
  - Given an expired or reused token, when submitted, then reset fails
- `USR-UC03` [P2] Privileged user mints an API token (USR-R05, USR-R06)
  - Given a user below min_role_apikeygen, when requesting a token, then it is denied
  - Given sufficient role, when a token is generated, then a new UUID token is stored for API auth

## tenancy (TEN) - Optional multi-tenant mode isolates each tenant in its own database schema with inherited config, per-tenant sessions and restricted plugin installs.
- **Tenant**: schema, config, fixed_configuration
- **TenantSession**: session_id, tenant
- States Tenant: created -> active
- States TenantSession: active -> destroyed
- `TEN-R01` Multi-tenant mode (SALTCORN_MULTI_TENANT) gives each tenant its own database schema; all internal tables are prefixed with the tenant schema.
- `TEN-R02` Tenant schema resolution happens per request; every query, RLS policy and file listing is scoped to the current tenant.
- `TEN-R03` Subdomain tenants may install only the fixed plugins (base-plugin, sbadmin2), git/github plugins when tenants_install_git is set, or npm plugins marked safe in the store.
- `TEN-R04` Sessions are stored per tenant in the database session store; tenant sessions can be destroyed independently.
- `TEN-R05` Tenants inherit root configuration unless overridden in tenant_inherit_cfgs or fixed_configuration.
- `TEN-R06` File storage and file metadata are per tenant; each tenant has its own file list.
- `TEN-R07` User records carry the tenant they belong to; cross-tenant user visibility does not exist.

**Stories:**
- `TEN-UC01` [P1] Root admin onboards a subdomain tenant (TEN-R01, TEN-R03, TEN-R05)
  - Given multi-tenant mode, when a tenant is created, then its tables live in a dedicated schema
  - Given a subdomain tenant, when installing an unsafe npm plugin, then it is rejected by policy
- `TEN-UC02` [P2] Tenant admin works inside inherited config (TEN-R04, TEN-R05, TEN-R06)
  - Given a tenant with inherited config, when a user logs in, then the session is stored under that tenant only
  - Given tenant files, when listed, then only that tenant's files appear

## tables (TAB) - Tables define typed fields with constraints, per-table role gates and optional Postgres row-level security driven by ownership.
- **Table**: id, name, min_role_read, min_role_write, ownership_field_id, ownership_formula, rls_enabled
- **Field**: id, table_id, name, type, required, is_unique, attributes, input_type
- **TableConstraint**: table_id, type, columns
- States Table: created -> configured -> deleted
- `TAB-R01` A table is a named set of typed fields; field types determine validation, SQL column type and UI widget.
- `TAB-R02` A required field maps to a NOT NULL column; an is_unique field adds a database unique constraint.
- `TAB-R03` min_role_read and min_role_write gate row access by role id; lower role ids are more privileged.
- `TAB-R04` Row ownership is defined by ownership_field_id or an ownership_formula that must evaluate to true for the owner.
- `TAB-R05` When rls_enabled on PostgreSQL, ownership RLS creates owner and elevated policies per command (SELECT/INSERT/UPDATE/DELETE) so write thresholds cannot widen reads.
- `TAB-R06` RLS is enforced only inside a request context where user id and role are set as transaction-local GUCs; unenforceable ownership formulas disable RLS instead of failing silently.
- `TAB-R07` Field values are validated server-side per type (required, format, referential) before any write.
- `TAB-R08` Table and field administration routes are gated by admin or the min_role_edit_tables / min_role_inspect_tables configs.
- `TAB-R09` Deleting a table removes its fields, views and triggers that depend on it.
- `TAB-R10` SQL identifiers (table and column names) are sanitized before interpolation and values are bound as parameters, so schema names cannot inject SQL.

**Stories:**
- `TAB-UC01` [P1] Admin builds a table with typed fields (TAB-R01, TAB-R02, TAB-R07)
  - Given a new table, when a required unique email field is added, then inserts enforce NOT NULL and uniqueness
  - Given an invalid value for the type, when a row is saved, then validation rejects it
- `TAB-UC02` [P1] Owner-scoped rows via RLS (TAB-R04, TAB-R05, TAB-R06)
  - Given a table with ownership formula and rls_enabled on Postgres, when a user queries, then only own rows plus elevated-role rows return
  - Given SQLite, when RLS is requested, then it is a no-op and app-level checks apply
- `TAB-UC03` [P2] Role-gated table access (TAB-R03, TAB-R08)
  - Given min_role_read 40, when an anonymous or role-80 user lists rows, then access is denied
  - Given insufficient admin role, when editing table config, then the route rejects it

## views (VW) - Views render table data through viewtemplates with role gates, plugin authorize hooks and separate get/post authorization.
- **View**: id, name, table_id, viewtemplate, min_role, is_public, configuration
- **ViewTemplate**: name, get_view, post_view
- States View: created -> configured -> deleted
- `VW-R01` Every view requires either min_role or is_public; is_public maps to min_role 100 (fully public).
- `VW-R02` View authorization combines plugin authorize_view hooks with min_role: an explicit hook allow/deny wins, otherwise role <= min_role decides.
- `VW-R03` Authorization is evaluated separately for get (read) and post (write) actions, including named custom routes.
- `VW-R04` Views over remote tables proxy authorization and data to the owning server so hooks never run client-side.
- `VW-R05` View rendering supports states, queries, aggregations and embedded sub-views defined in the viewtemplate.
- `VW-R06` List-style views support pagination, sorting and filtering within the authorized query.
- `VW-R07` Editing views is admin-gated like other schema objects.

**Stories:**
- `VW-UC01` [P1] Public listing page over a table (VW-R01, VW-R02, VW-R06)
  - Given an is_public view, when an anonymous user opens it, then rows render paginated
  - Given min_role 40, when a role-80 user opens it, then access is denied
- `VW-UC02` [P1] Authorized form view posts a row (VW-R02, VW-R03, TAB-R07)
  - Given a view allowing posts for a role, when the user submits valid data, then a row is created after field validation
  - Given a hook denying the action, when the user posts, then it is rejected regardless of min_role
- `VW-UC03` [P2] Plugin customizes view access (VW-R02, VW-R04)
  - Given an authorize_view hook returning allow, when min_role would deny, then access is granted

## pages (PAG) - Pages compose segments (HTML, embedded views, files) into navigable sites and mobile apps, gated by role like views.
- **Page**: id, name, title, min_role, layout, page_group, is_home
- **PageGroup**: id, name, default_view_template, members
- **MenuItem**: name, type, label, url, location, device_targeting
- States Page: created -> deleted
- `PAG-R01` Pages carry min_role and use the same authorize pattern as views: plugin hooks may allow/deny, otherwise role <= min_role decides.
- `PAG-R02` Page content is a list of segments (HTML, embedded views, images/files, tags) rendered server-side.
- `PAG-R03` Pages are organized into page groups that provide layout chrome and defaults; groups can target device classes (web, mobile, tablet, console, smarttv, wearable).
- `PAG-R04` Navigation menus link pages, views and external URLs with locations and per-device visibility (e.g. disable_on_mobile).
- `PAG-R05` A page can be marked as home and rendered as the tenant landing page.
- `PAG-R06` Editing pages, groups and menus is restricted to admin or configured minimum roles.
- `PAG-R07` Embedded views inside pages inherit their own authorization; page access does not bypass view min_role.

**Stories:**
- `PAG-UC01` [P1] Admin composes a public landing page (PAG-R02, PAG-R03, PAG-R05)
  - Given a page group with a home page, when an anonymous visitor arrives, then the composed segments render
  - Given an embedded view segment, when the visitor lacks its min_role, then that segment is not authorized
- `PAG-UC02` [P2] Admin builds a mobile app shell (PAG-R03, PAG-R04)
  - Given a mobile page group, when pages are added, then the app navigation exposes them on mobile devices
  - Given a menu item with disable_on_mobile, when rendered on mobile, then it is hidden

## actions (ACT) - Triggers bind table events to plugin actions, single actions or multi-step workflows, each with its own role gate.
- **Trigger**: id, name, table_id, when_trigger, action, channel, min_role
- **Workflow**: name, steps
- **WorkflowStep**: step_action_name, configuration, order
- **Action**: name, type, run
- States Trigger: active -> disabled -> deleted
- `ACT-R01` A trigger binds a when_trigger event on a table (insert, update, delete) to an action: a plugin action, a Workflow, or a Multi-step action.
- `ACT-R02` Each trigger has min_role and is authorized through plugin authorize_trigger hooks combined with role <= min_role, same pattern as views.
- `ACT-R03` A Workflow executes its steps in order; each step invokes a named action with the shared context.
- `ACT-R04` A Multi-step action resolves each step's action at run time and stops on step failure.
- `ACT-R05` Trigger execution is logged with trigger name, action and row identity for audit and debugging.
- `ACT-R06` Editing triggers and workflows requires admin or the min_role_edit_triggers config.
- `ACT-R07` Actions come from plugins and the base plugin; unknown action names fail the trigger run rather than being silently skipped when resolvable.

**Stories:**
- `ACT-UC01` [P1] Row insert fires a notification workflow (ACT-R01, ACT-R03, ACT-R05)
  - Given a trigger on insert calling a Workflow, when a row is created, then each step's action runs in order and the run is logged
  - Given a failing step, when the workflow runs, then the run is marked failed
- `ACT-UC02` [P1] Role-gated trigger invocation (ACT-R02, ACT-R06)
  - Given a trigger with min_role 40, when a role-80 user triggers the event, then the action does not run for them
  - Given insufficient admin role, when editing the trigger, then the route rejects it
- `ACT-UC03` [P2] Plugin hook overrides trigger access (ACT-R02, ACT-R07)
  - Given an authorize_trigger hook allowing, when min_role would deny, then the action runs

## files (FIL) - Files are tenant-scoped, stored on local disk or S3, with image resizing and optional role-based read access.
- **File**: id, filename, mime_type, size_kb, location, s3_store, min_role_read, created_at
- **FileStore**: type, path_or_bucket
- States File: uploaded -> referenced -> deleted
- `FIL-R01` Each tenant has its own file store and file list; file metadata lives in _sc_files scoped by tenant schema.
- `FIL-R02` Files are stored either on local disk under the configured upload directory or in S3 when storage_s3_enabled is set; s3_store records which.
- `FIL-R03` Images get resized variants stored with a _resized_ name prefix for thumbnails.
- `FIL-R04` Files can carry min_role_read metadata; access checks compare the reader's role id against it, and S3 objects may embed the same metadata.
- `FIL-R05` File downloads default to attachment disposition except images, which may be served inline.
- `FIL-R06` Direct S3 links can be enabled by config to skip proxying bytes through the app.
- `FIL-R07` File fields in tables reference File records; uploaded content size is tracked in KB on the record.

**Stories:**
- `FIL-UC01` [P1] User uploads an image for a page or table row (FIL-R01, FIL-R02, FIL-R03)
  - Given S3 enabled, when a file is uploaded, then metadata records s3_store and bytes go to the bucket
  - Given an image upload, when processed, then resized variants are generated
- `FIL-UC02` [P2] Restricted file access (FIL-R04, FIL-R05)
  - Given a file with min_role_read 40, when a role-80 user requests it, then access is denied
  - Given a PDF, when downloaded, then it is served as attachment not inline

## plugins (PLG) - Plugins extend Saltcorn with types, actions, viewtemplates and auth; install sources and per-tenant policy control what may load.
- **Plugin**: name, version, location, source, dependencies, is_fixed
- **Pack**: name, tables, views, pages, plugins
- States Plugin: available -> installed -> enabled -> disabled | removed
- States Pack: available -> installed -> removed
- `PLG-R01` Plugins install from npm, git/github, local store or bundled packages; base-plugin and sbadmin2 are fixed plugins always present.
- `PLG-R02` Tenant plugin policy: root tenant may use any plugin; subdomain tenants are limited to fixed plugins, git sources when tenants_install_git is set, and store plugins marked safe.
- `PLG-R03` Installing a plugin resolves and checks its dependencies before loading; version upgrades and downgrades are explicit operations.
- `PLG-R04` Packs bundle tables, views, pages, menus and plugins into a single installable/upgradeable unit.
- `PLG-R05` Plugins provide the extension points the platform calls: field types, actions, viewtemplates, auth methods, storage and authorize hooks.
- `PLG-R06` Removing a plugin that views depend on is guarded: the system lists dependent views before removal.
- `PLG-R07` Plugin code runs server-side inside the tenant's request context, so tenant schema resolution applies to its queries.

**Stories:**
- `PLG-UC01` [P1] Admin installs a plugin on the root tenant (PLG-R01, PLG-R03)
  - Given a plugin spec, when installed, then dependencies resolve and the plugin loads its types/actions
  - Given a dependency conflict, when installing, then the install fails with an error
- `PLG-UC02` [P1] Subdomain tenant tries restricted install (PLG-R02, TEN-R03)
  - Given a subdomain tenant, when installing an unsafe npm plugin, then policy rejects it
  - Given tenants_install_git enabled, when installing a git plugin, then it is allowed
- `PLG-UC03` [P2] Admin applies a pack (PLG-R04, PLG-R06)
  - Given a pack, when installed, then its tables, views and pages are created together
  - Given views depending on a plugin, when removing it, then dependents are reported first

## notifications (NTF) - In-app notifications per user, an event log for system events, full-text search and cron-scheduled jobs.
- **Notification**: id, user_id, message, read, created_at
- **EventLog**: id, event, user, table, row, created_at
- **ScheduledJob**: name, cron, action
- States Notification: unread -> read -> deleted
- `NTF-R01` Notifications are per-user records with read/unread state; users can mark single or all as read and delete them.
- `NTF-R02` Creating a notification can additionally send email when the target user has notify_email configured.
- `NTF-R03` System events (signups verified, trigger runs, admin actions) are appended to an event log queryable by privileged users.
- `NTF-R04` Trigger runs write log entries naming the trigger, action and affected row for traceability.
- `NTF-R05` Full-text search spans content across tables and pages for authorized users.
- `NTF-R06` Scheduled jobs run defined actions on cron schedules managed by the scheduler.
- `NTF-R07` Crash and error reports are captured in a crash log for administrators.

**Stories:**
- `NTF-UC01` [P1] User triages notifications (NTF-R01, NTF-R02)
  - Given unread notifications, when the user marks all read, then unread count drops to zero
  - Given notify_email enabled, when a notification is created, then an email is also queued
- `NTF-UC02` [P2] Admin audits system activity (NTF-R03, NTF-R04, NTF-R07)
  - Given trigger executions, when the admin opens the event log, then each run is listed with trigger, action and row

## Non-functional
- `NF01` Authorization is enforced server-side on every route via role ids and plugin hooks; anonymous is role 100.
- `NF02` Row-level security on PostgreSQL uses transaction-local GUCs so policies evaluate the requesting user, never a pooled connection's leftovers.
- `NF03` Passwords are bcrypt-hashed; reset tokens are UUIDs stored hashed with 1-day expiry.
- `NF04` Secrets and storage credentials come from environment/config, never from tenant-editable settings.
- `NF05` Multi-tenant isolation is physical (separate schemas) rather than only query filters.

## Assumptions (assumed, not confirmed)
- `A01` Assumed role ids follow the fixtures convention (1 admin, 40 staff, 80 user, 100 anonymous) and that lower id means higher privilege, per role <= min_role checks.
- `A02` Assumed default config values (min_password_length 8, check_common_passwords on, elevate_verified unset) reflect a fresh install.

## Constraints
- **team**: saltcorn/saltcorn open-source community project
- **deadline**: na: catalog extraction of an existing open-source project, no delivery deadline
- **budget_monthly**: na: self-hosted open-source product, no subscription budget
- **infra_allowed**: ['Node.js runtime', 'PostgreSQL database', 'Docker or Docker Compose deployment', 'local filesystem or S3-compatible object storage for files', 'SMTP server for outbound email']
- **infra_forbidden**: ['dedicated message broker required for core runtime', 'external cache server required for core runtime', 'external search engine required for core runtime']

## Technical plan
- **runtime**: Node.js monorepo: packages/server (Express app) + packages/saltcorn-data
- **database**: PostgreSQL via node-postgres, with per-tenant schemas and row-level security
- **frontend**: Server-rendered pages via craft.js page builder plus React admin UI (saltcorn-sbadmin2)
- **plugins**: live-plugin-manager loads npm, git and local plugins server-side in the tenant request context
- **storage**: local filesystem or S3-compatible object store behind a per-tenant FileStore abstraction
- **jobs**: in-process node-cron scheduled jobs for cron actions and notifications
- `D01` Serve UI, REST API, plugins and scheduled jobs from a single Node/Express process
  - because: Upstream is one monorepo whose packages/server is a single Express application; docker-compose runs one app container plus Postgres
  - rejected: Splitting domains into independently deployed services (microservices)
  - accepted_loss: All tenants and domains share one release cadence and process
  - revisit_when: Upstream extracts a service or introduces a second runtime
- `D02` Isolate tenants by PostgreSQL schema and enforce ownership via RLS with transaction-local GUCs
  - because: NF02 and NF05: multi-tenant mode gives each tenant its own schema and RLS policies evaluate the requesting user set per transaction
  - rejected: Shared-schema tenancy relying only on application-level filters
  - accepted_loss: Schema-per-tenant limits horizontal sharding options
  - revisit_when: Upstream adds a shared-schema tenancy mode or external DB-per-tenant
- `D03` Extend the platform through plugins loaded at runtime instead of growing core features
  - because: PLG-R05: plugins provide field types, actions, viewtemplates, auth methods, storage and authorize hooks; PLG-R07 runs plugin code inside the tenant request context
  - rejected: Hard-coding every extension point into the core codebase
  - accepted_loss: Plugin code executes in-process, so a misbehaving plugin can affect the whole app
  - revisit_when: Upstream sandboxes plugins or moves them to a separate runtime
- `D04` Store files on local disk or S3 behind a per-tenant FileStore abstraction
  - because: FIL-R02 records s3_store per file and TEN-R06 scopes file metadata per tenant; FIL-R06 can serve direct S3 links
  - rejected: Mandating a single object-storage backend
  - accepted_loss: Two storage code paths must stay behaviorally equivalent
  - revisit_when: Upstream adds a third storage backend or removes local disk

## Data model
- **User**: id, email, password, role_id, language, verified_on, reset_password_token, reset_password_expiry, api_token
  - role_id -> Role (many-to-one)
  - user_id -> ApiToken (one-to-many)
  - tenant -> Tenant (many-to-one)
- **Role**: id, role
  - role_id -> User (one-to-many)
- **ApiToken**: user_id, token
  - user_id -> User (many-to-one)
- **Tenant**: schema, config, fixed_configuration
  - tenant -> TenantSession (one-to-many)
  - tenant -> User (one-to-many)
- **TenantSession**: session_id, tenant
  - tenant -> Tenant (many-to-one)
- **Table**: id, name, min_role_read, min_role_write, ownership_field_id, ownership_formula, rls_enabled
  - table_id -> Field (one-to-many)
  - table_id -> View (one-to-many)
  - table_id -> Trigger (one-to-many)
- **Field**: id, table_id, name, type, required, is_unique, attributes, input_type
  - table_id -> Table (many-to-one)
- **TableConstraint**: table_id, type, columns
  - table_id -> Table (many-to-one)
- **View**: id, name, table_id, viewtemplate, min_role, is_public, configuration
  - table_id -> Table (many-to-one)
  - viewtemplate -> ViewTemplate (many-to-one)
- **ViewTemplate**: name, get_view, post_view
  - default_view_template -> PageGroup (one-to-many)
- **Page**: id, name, title, min_role, layout, page_group, is_home
  - page_group -> PageGroup (many-to-one)
- **PageGroup**: id, name, default_view_template, members
  - location -> MenuItem (one-to-many)
- **MenuItem**: name, type, label, url, location, device_targeting
- **Trigger**: id, name, table_id, when_trigger, action, channel, min_role
  - table_id -> Table (many-to-one)
  - action -> Workflow (many-to-one)
- **Workflow**: name, steps
  - steps -> WorkflowStep (one-to-many)
- **WorkflowStep**: step_action_name, configuration, order
  - step_action_name -> Action (many-to-one)
- **Action**: name, type, run
- **File**: id, filename, mime_type, size_kb, location, s3_store, min_role_read, created_at
  - s3_store -> FileStore (many-to-one)
- **FileStore**: type, path_or_bucket
  - location -> File (one-to-many)
- **Notification**: id, user_id, message, read, created_at
  - user_id -> User (many-to-one)
- **EventLog**: id, event, user, table, row, created_at
  - user -> User (many-to-one)
- **ScheduledJob**: name, cron, action
  - action -> Action (many-to-one)
- **Plugin**: name, version, location, source, dependencies, is_fixed
- **Pack**: name, tables, views, pages, plugins
  - plugins -> Plugin (one-to-many)

## Contracts
- Contract `table_data_api` [http] tables -> api_clients (TAB-R01, TAB-R03, TAB-R05, TAB-R07, TAB-R10)
  - idempotency: Row reads are side-effect free; writes are validated per field type and bound as parameters (TAB-R07, TAB-R10)
- Contract `plugin_endpoints` [http] plugins -> external_http_clients (PLG-R05, PLG-R07, VW-R04)
  - idempotency: Plugin-defined routes run inside the tenant request context, so tenant schema and role checks apply to every call (PLG-R07)
- Contract `tenant_auth_api` [http] users -> tenancy -> api_clients (USR-R01, USR-R04, USR-R05, USR-R06, TEN-R04)
  - idempotency: Login and session resolution are side-effect free; password reset tokens are single-use UUIDs stored hashed (USR-R04)
- Contract `file_storage` [http] files -> s3_object_storage (FIL-R02, FIL-R04, FIL-R06, TEN-R06)
  - idempotency: Uploads are content-addressed by tenant file record; S3 objects may carry min_role_read metadata (FIL-R04)
- Contract `trigger_events` [event] tables -> actions -> notifications (ACT-R01, ACT-R02, ACT-R03, ACT-R04, ACT-R05, NTF-R04)
  - idempotency: Each trigger run is logged with trigger name, action and row identity, making replays traceable (ACT-R05, NTF-R04)
  - on_failure: A failing action is logged and the workflow stops on step failure; the row write itself is not rolled back (ACT-R04, ACT-R05)
- Contract `notification_email` [job] notifications -> smtp_server (NTF-R01, NTF-R02, NTF-R06, NTF-R07)
  - idempotency: Notifications are per-user records with read state; the optional email is a side channel keyed to the notification (NTF-R01, NTF-R02)
  - on_failure: Email delivery failure does not remove the in-app notification; crash and error reports go to the crash log (NTF-R02, NTF-R07)

---
Gate status: OK
