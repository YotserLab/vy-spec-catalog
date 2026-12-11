# Spec (generated; do not edit)

**No-code database platform where teams turn existing or new databases into spreadsheet-like tables with views, sharing and webhooks, over multiple data sources.**  (size M)

**Users:** creator: Base collaborator who can create and manage schema, views and automations; editor: Base collaborator who can edit records but not schema in most cases; viewer: Base collaborator with read-only access to records and shared views; api_client: External integration calling the REST API with a token; anonymous_user: Unauthenticated person accessing a password-protected shared view or public form

**Scope:** table creation, renaming, uniqueness of names and titles, trash and physical naming; column types, type changes, system column protection and title uniqueness; record insert, update, delete and bulk operations with primary key requirements; views of several types, locking modes, personal views and shared views with passwords; webhook configuration, delivery, retry and logging

**Out of scope:** authentication, signup, SSO and workspace invitations; billing, licensing and cloud plan enforcement; frontend UI rendering and interaction states; integrations marketplace plugins beyond webhook delivery; AI features, automations beyond webhooks, and dashboards/documents

## tables (TBL) - Table lifecycle inside a base and source, including naming rules, uniqueness, trash and physical table resolution.
- **Table**: id, base_id, source_id, title, table_name, type, meta, order, created_at, updated_at, deleted, trash_meta
- **Base**: id, title, prefix, sources, default_role
- **Source**: id, base_id, alias, type, is_meta, is_schema_readonly, is_data_readonly, config
- States Table: live -> trashed | renamed | permanently_deleted
- `TBL-R01` Table names are sanitized before validation; leading or trailing whitespace is rejected outright.
- `TBL-R02` The characters dot, forward slash and backslash are rejected in table names, while dollar and question mark are silently replaced with underscores.
- `TBL-R03` On meta sources with a base prefix, the prefix is prepended to the physical table name when not already present.
- `TBL-R04` On databricks sources, spaces in table names are converted to underscores and the name is lowercased.
- `TBL-R05` Within one base and source, the physical table name must be unique excluding the table being updated; duplicates are rejected.
- `TBL-R06` Within one base and source, the display title alias must also be unique; if no title is given it is derived from the table name with the prefix stripped.
- `TBL-R07` Renaming a table on a schema-readonly source is rejected except for pure meta changes that do not alter the physical schema.
- `TBL-R08` A trashed table keeps its physical database table until permanent deletion, so a new table must be assigned a physical name free across both live and trashed tables of the source.
- `TBL-R09` Physical table names are truncated to the dialect identifier length limit while keeping the suffix needed to make them unique.
- `TBL-R10` Deleting a base removes its tables and meta; failure during deletion surfaces as an internal error rather than a partial silent success.
- `TBL-R11` Table create, update and delete operations emit meta events and broadcast them to connected clients.
- `TBL-R12` Duplicate base titles within the same workspace scope are rejected at base creation.

**Stories:**
- `TBL-UC01` [P1] Creator creates a table with a valid unique name (TBL-R01, TBL-R02, TBL-R05, TBL-R06)
  - Given a name with trailing whitespace, when the creator submits it, then creation is rejected
  - Given a name containing a dot, when the creator submits it, then creation is rejected with the offending characters listed
  - Given a name containing a dollar sign, when the creator submits it, then the stored physical name uses underscores instead
  - Given an existing table with the same physical name in the base, when creation is attempted, then a duplicate alias error is returned
- `TBL-UC02` [P1] Creator renames a table on a meta source with a base prefix (TBL-R03, TBL-R04, TBL-R07, TBL-R11)
  - Given a base with prefix nc, when the creator renames to orders, then the physical name becomes nc_orders unless already prefixed
  - Given a schema-readonly source, when the creator attempts a physical rename, then it is rejected
  - Given a successful rename, when other clients are connected, then they receive a table_update broadcast
- `TBL-UC03` [P1] Creator deletes a table and recreates one with the same title (TBL-R08, TBL-R09)
  - Given a trashed table still occupying its physical name, when the creator recreates the same titled table, then a fresh physical name is assigned
  - Given a dialect with a short identifier limit, when the physical name is generated, then it is truncated within the limit while staying unique

## columns (COL) - Column creation, type conversion, system column protection and title uniqueness within tables.
- **Column**: id, fk_model_id, title, column_name, uidt, dt, pk, system, meta, colOptions, order, readonly
- **ColumnTypeChange**: column_id, from_uidt, to_uidt, destructive, data_backup
- States Column: active -> type_converted | deleted
- `COL-R01` Column titles are unique within a table; a rename to an already-used title is rejected as a duplicate alias.
- `COL-R02` Column titles are limited to 255 characters after trimming; longer titles are rejected.
- `COL-R03` System columns of immutable types and primary key columns cannot have their titles changed.
- `COL-R04` System columns such as CreatedTime, LastModifiedTime, CreatedBy, LastModifiedBy, ID, Order, Meta and Deleted accept only meta-only updates like description or display format, never structural changes.
- `COL-R05` System columns cannot be created manually through the API.
- `COL-R06` A system column cannot be deleted.
- `COL-R07` A synced column cannot be structurally updated, except that synced select fields may restyle option color or order.
- `COL-R08` A Formula field cannot be converted in place to a non-formula type; it must be deleted and recreated.
- `COL-R09` On schema-readonly sources, only column types in the readonly-meta allowlist can be added or structurally changed.
- `COL-R10` Column type conversion that loses data requires the destructive conversion path; non-destructive conversions preserve existing values.
- `COL-R11` Only user-visible link columns can be upgraded to the V2 link representation; system columns are excluded.
- `COL-R12` Primary value designation is unique per table; setting a column as primary value clears the flag elsewhere.

**Stories:**
- `COL-UC01` [P1] Creator renames a column to a unique title (COL-R01, COL-R02, COL-R03)
  - Given a column title already used in the same table, when the creator renames another column to it, then a duplicate alias error is returned
  - Given a title over 255 characters, when submitted, then it is rejected
  - Given the primary key column, when a rename is attempted, then it is rejected as system-field-non-modifiable
- `COL-UC02` [P1] Creator converts a column type (COL-R08, COL-R10, COL-R04)
  - Given a formula column, when conversion to a text type is requested, then it is refused with instructions to delete and recreate
  - Given a system column, when a structural update is submitted, then it is rejected while description-only updates succeed
- `COL-UC03` [P2] Creator manages columns on a schema-readonly external source (COL-R09, COL-R05, COL-R06)
  - Given a readonly meta allowlist type, when the column is added, then creation succeeds
  - Given a non-allowlisted structural type, when the column is added on the readonly source, then it is rejected
  - Given a system column on any source, when deletion is attempted, then it is refused

## records (REC) - Row insert, update, delete and bulk operations against tables, with primary key requirements and read-only enforcement.
- **Record**: row_id, table_id, fields, created_at, updated_at, created_by, updated_by
- **BulkOperation**: rows, operation, partial_errors, affected_count
- States Record: present -> updated | deleted
- `REC-R01` Writes to a data-readonly source are rejected at the service layer against the actually resolved source, regardless of how the request was authorized.
- `REC-R02` Bulk operations accept either an array of rows or a single object, which is normalized to a one-element array.
- `REC-R03` Every row in a bulk update or delete must carry its primary key values; a row missing them is rejected with unprocessable entity.
- `REC-R04` Composite primary keys are joined into a single identity key with a fixed separator for duplicate detection.
- `REC-R05` Duplicate primary keys within one bulk payload are rejected before any write occurs.
- `REC-R06` Reading a record that does not exist returns a record-not-found error.
- `REC-R07` Row update requires a row identifier; requests without it are rejected as bad requests.
- `REC-R08` Nested link listings resolve the related table even when it lives in another base through a cross-base link.
- `REC-R09` Invalid serialized sort or filter JSON in a request is rejected as a bad request rather than coerced.
- `REC-R10` Data API payloads are validated against versioned size and shape limits before any database work.

**Stories:**
- `REC-UC01` [P1] Editor inserts or updates rows in bulk (REC-R02, REC-R03, REC-R04, REC-R05)
  - Given a bulk update payload where one row lacks its primary key, when submitted, then the whole request fails with unprocessable entity
  - Given two rows with the same primary key in one payload, when submitted, then the request is rejected before any write
  - Given a table with a composite primary key, when bulk updating, then identity comparison uses the joined key
- `REC-UC02` [P1] Api client writes through the internal batch envelope to a readonly source (REC-R01, REC-R10)
  - Given a data-readonly source, when a write reaches the service through any path, then it is rejected with the source-readonly error
- `REC-UC03` [P2] Viewer reads a missing record (REC-R06, REC-R07)
  - Given a nonexistent row id, when the record is requested, then record-not-found is returned
  - Given an update request without a row id, when submitted, then a bad request error is returned

## views (VEW) - Grid, gallery, form, kanban and calendar views, their lock modes, personal ownership, sync and password-protected sharing.
- **View**: id, fk_model_id, title, type, lock_type, owned_by, created_by, uuid, password, meta, order
- **SharedView**: view_id, uuid, password_hash, allow_sync, meta
- States View: collaborative -> locked | personal | shared
- States SharedView: unshared -> shared_public | shared_password_protected -> unshared
- `VEW-R01` Only creators or owners can modify a locked view, including unlocking it; editors are blocked even though ACL grants view update.
- `VEW-R02` Only creators or owners can change a view lock type to locked.
- `VEW-R03` Editors can only modify personal views they own; creators and owners can modify any personal view.
- `VEW-R04` The last collaborative grid view of a table cannot be converted to personal.
- `VEW-R05` Converting a view to personal assigns ownership to the calling user and is payment-gated on unlicensed on-prem or non-plus cloud instances.
- `VEW-R06` View titles must be unique within a table; duplicates are rejected.
- `VEW-R07` Allow-sync can only be enabled on grid views and only by the owner on a personal view.
- `VEW-R08` Enabling allow-sync on a grid view that is not yet shared automatically creates its share uuid.
- `VEW-R09` Shared view passwords are stored as bcrypt hashes; pre-hashed input or the protected sentinel sent back by clients is never re-hashed or stored.
- `VEW-R10` API responses never expose the stored password; any stored value is replaced by a fixed sentinel before serialization.
- `VEW-R11` Password verification supports bcrypt hashes and a timing-safe plaintext fallback for pre-migration legacy passwords.
- `VEW-R12` Anonymous access to password-protected shared views supplies the password through the xc-password header on every data request.
- `VEW-R13` A view without a stored password is open to anonymous access without any password check.

**Stories:**
- `VEW-UC01` [P1] Owner locks a collaborative view (VEW-R01, VEW-R02)
  - Given a locked view, when an editor tries to modify it, then access is forbidden
  - Given an unlocked view, when an editor tries to lock it, then access is forbidden
- `VEW-UC02` [P1] Editor converts a grid view to personal (VEW-R04, VEW-R05, VEW-R03)
  - Given the only collaborative grid view of a table, when conversion to personal is attempted, then it is rejected
  - Given a successful conversion, when complete, then the caller becomes the owner
- `VEW-UC03` [P1] Creator shares a view with a password and a consumer reads it (VEW-R09, VEW-R10, VEW-R11, VEW-R12, VEW-R13)
  - Given a shared view with a password, when the owner-facing API returns it, then the password field is the sentinel not the hash
  - Given a bcrypt-looking string submitted as a new password, when saved, then the update is skipped and the value never re-hashed
  - Given an anonymous request with the correct xc-password header, when data is read, then access succeeds
- `VEW-UC04` [P2] Owner enables allow sync on a grid view (VEW-R07, VEW-R08)
  - Given a non-grid view, when allow-sync is enabled, then it is rejected
  - Given a grid view without a uuid, when allow-sync is enabled, then a share uuid is created automatically

## webhooks (WBH) - Webhook configuration, delivery policy, retry rules, error classification and delivery logging.
- **Hook**: id, fk_model_id, title, event, operation, url, headers, notification, timeout, retries, retry_interval, active, condition_filters
- **HookLog**: id, hook_id, request_payload, response_payload, error, execution_time, created_at, retry_of
- States Hook: active -> paused | deleted
- States HookLog: delivering -> succeeded | failed | retrying | dropped
- `WBH-R01` Delivery timeout is clamped between 1 and 30 seconds, defaulting to 30 seconds when unset or invalid.
- `WBH-R02` Retries are capped at 10; zero or negative retry settings mean no retries.
- `WBH-R03` Retry interval is clamped between 1 second and 1 hour, defaulting to 60 seconds.
- `WBH-R04` Only network failures, timeouts, HTTP 408, 429 and 5xx responses are retryable; other 4xx responses are never retried.
- `WBH-R05` SSRF-blocked private address errors are never retried.
- `WBH-R06` A Retry-After response header can only lengthen the next retry delay, never shorten the configured interval, and is capped at 1 hour.
- `WBH-R07` Delivery payloads exceeding the configured maximum body size are refused before the HTTP request is made.
- `WBH-R08` Hook logs cap stored request and response bodies at the lesser of the configured maximum body size and 1 megabyte, truncating with a size marker.
- `WBH-R09` Serialized error logs exclude the axios config, request and response objects so full bodies are not duplicated.
- `WBH-R10` A queued retry is dropped when the delivery configuration hash of url, headers or notification changed since the retry was scheduled.
- `WBH-R11` The delivery configuration hash is a sha256 of the stable-sorted serialization of notification, url and headers.
- `WBH-R12` Webhook delivery is executed asynchronously through the jobs system with retry state carried in the job payload.

**Stories:**
- `WBH-UC01` [P1] Creator configures delivery timing within safe bounds (WBH-R01, WBH-R02, WBH-R03)
  - Given a saved timeout of 90 seconds, when delivery runs, then it executes with a 30 second timeout
  - Given retries set to 50, when delivery runs, then at most 10 retries are attempted
  - Given a retry interval of zero, when delivery runs, then the 60 second default applies
- `WBH-UC02` [P1] Platform retries transient failures and gives up on client errors (WBH-R04, WBH-R05, WBH-R06)
  - Given a 500 response, when delivery fails, then a retry is scheduled
  - Given a 404 response, when delivery fails, then no retry is scheduled
  - Given a connection reset, when delivery fails, then it is retried
  - Given a Retry-After of 5 minutes, when rescheduled, then the delay is 5 minutes despite a 60 second configured interval
- `WBH-UC03` [P1] Operator inspects delivery logs without exhausting memory (WBH-R08, WBH-R09)
  - Given a 3 megabyte response body, when the log is written, then the stored body is truncated with a size marker
  - Given a delivery error, when serialized, then the log contains no nested request payload copies
- `WBH-UC04` [P2] Creator edits a hook while a retry is queued (WBH-R10, WBH-R11)
  - Given the url changed after the retry was queued, when the retry fires, then it is dropped instead of delivering stale configuration

## Non-functional
- `NF01` Meta operations are validated against the resolved data source so read-only sources reject schema or data writes regardless of how authorization was reached.
- `NF02` Webhook delivery settings are clamped to fixed ceilings; timeout is capped at 30 seconds and retries at 10.
- `NF03` View passwords are stored as bcrypt hashes and never returned in API responses, which use a sentinel value instead.
- `NF04` A trashed table keeps its physical database table until permanent deletion, so physical names must be resolved across both live and trashed tables.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 26b1d60 on main; coverage is partial and centered on tables, columns, records, views and webhooks.
- `A02` Cloud-only and enterprise-edition-only gates are noted where extracted rules depend on them; plan administration itself is out of scope.

## Constraints
- **team**: NocoDB open-source community (nocodb/nocodb maintainers)
- **deadline**: na: community open-source project without a fixed delivery deadline
- **budget_monthly**: na: self-hostable open-source codebase; cost is limited to the operator's own infrastructure
- **infra_allowed**: ['node.js runtime', 'sqlite/postgresql/mysql/mariadb/mssql/oracle as meta and data sources', 'smtp for outbound notifications']
- **infra_forbidden**: ['vendor-hosted-only platform required for core runtime', 'non-sql data sources for table storage']

## Technical plan
- **backend**: TypeScript/Node.js monorepo (pnpm + lerna); Express 4 REST API and service layer in packages/nocodb
- **frontend**: React 19 single-page app in packages/nc-gui served by the same Node.js process
- **database**: Knex.js query builder over SQL data sources; meta store defaults to SQLite, PostgreSQL/MySQL supported
- **api**: REST API v1/v2 with token auth; outbound webhooks for table record events
- `D01` Table metadata lives in a meta database while row data stays in the attached source database, queried through Knex
  - because: NocoDB must wrap existing databases without copying data; the meta store only holds bases, tables, columns, views and hooks (NF01)
  - rejected: mirroring all source data into an internal store
  - accepted_loss: every read/write crosses two databases and must handle source-specific SQL dialects
  - revisit_when: a source dialect cannot be expressed through Knex and needs a custom driver
- `D02` A single Node.js process serves the REST API, the React SPA and webhook delivery
  - because: self-hosting stays a one-container deployment and shares auth, meta access and event emission (constraints.infra_allowed)
  - rejected: separate API and UI deployments with an internal service mesh
  - accepted_loss: UI and API scale and fail together
  - revisit_when: operators need independent scaling of API and frontend
- `D03` Webhook delivery is an HTTP POST per hook event with clamped timeout and bounded retries, failures logged per attempt
  - because: external consumers need at-least-once notification without a message broker; ceilings keep delivery predictable (NF02)
  - rejected: durable queue with guaranteed delivery ordering
  - accepted_loss: consumers can miss events during downtime and must reconcile via the API
  - revisit_when: enterprise users demand exactly-once or ordered webhook delivery
- `D04` View and shared-view passwords are stored as bcrypt hashes and masked in API responses
  - because: shared views are reachable by anonymous visitors, so credentials must never leak through reads (NF03)
  - rejected: plaintext or reversible encryption of view passwords
  - accepted_loss: password verification is intentionally slow per request
  - revisit_when: bcrypt cost becomes a measurable latency problem

## Data model
- **Base**: id, title, prefix, sources, default_role
  - base_id -> Table (one-to-many)
  - base_id -> Source (one-to-many)
- **Source**: id, base_id, alias, type, is_meta, is_schema_readonly, is_data_readonly, config
  - base_id -> Base (many-to-one)
- **Table**: id, base_id, source_id, title, table_name, type, meta, order, created_at, updated_at, deleted, trash_meta
  - base_id -> Base (many-to-one)
  - source_id -> Source (many-to-one)
  - fk_model_id -> Column (one-to-many)
  - table_id -> Record (one-to-many)
  - fk_model_id -> View (one-to-many)
  - fk_model_id -> Hook (one-to-many)
- **Column**: id, fk_model_id, title, column_name, uidt, dt, pk, system, meta, colOptions, order, readonly
  - fk_model_id -> Table (many-to-one)
  - column_id -> ColumnTypeChange (one-to-many)
- **ColumnTypeChange**: column_id, from_uidt, to_uidt, destructive, data_backup
  - column_id -> Column (many-to-one)
- **Record**: row_id, table_id, fields, created_at, updated_at, created_by, updated_by
  - table_id -> Table (many-to-one)
- **BulkOperation**: rows, operation, partial_errors, affected_count
- **View**: id, fk_model_id, title, type, lock_type, owned_by, created_by, uuid, password, meta, order
  - fk_model_id -> Table (many-to-one)
  - view_id -> SharedView (one-to-many)
- **SharedView**: view_id, uuid, password_hash, allow_sync, meta
  - view_id -> View (many-to-one)
- **Hook**: id, fk_model_id, title, event, operation, url, headers, notification, timeout, retries, retry_interval, active, condition_filters
  - fk_model_id -> Table (many-to-one)
  - hook_id -> HookLog (one-to-many)
- **HookLog**: id, hook_id, request_payload, response_payload, error, execution_time, created_at, retry_of
  - hook_id -> Hook (many-to-one)
  - retry_of -> HookLog (many-to-one)

## Contracts
- Contract `rest_api` [http] records -> tables -> views -> api_client -> shared_view_visitor (REC-R01, REC-R03, REC-R05, TBL-R02, TBL-R05, VEW-R01, VEW-R04)
  - idempotency: record reads are side-effect free; writes address rows by primary key with last-write semantics (REC-R01, REC-R02)
- Contract `schema_lifecycle` [http] tables -> columns -> records (TBL-R03, TBL-R07, COL-R02, COL-R05, COL-R09)
  - idempotency: schema changes are validated against the resolved source before commit; read-only sources reject writes (NF01)
- Contract `webhook_delivery` [event] webhooks -> api_client -> webhook_target (WBH-R01, WBH-R04, WBH-R05, WBH-R08, WBH-R09)
  - idempotency: one POST per hook event per attempt; HookLog rows keyed by hook_id make retries observable (WBH-R04, WBH-R08)
  - on_failure: failed deliveries retry up to the configured ceiling then stop; each attempt is logged with error and payload (WBH-R05, WBH-R09, NF02)

---
Gate status: OK
