# Spec (generated; do not edit)

**Open-source BI platform where teams connect databases, explore data with questions and models, assemble dashboards, control access via collections and permissions, and subscribe to alerts and reports.**  (size L)

**Users:** superuser: Instance administrator with unrestricted access to all content, settings and user management; admin: User with administrative application permissions but not necessarily superuser; analyst: Curator who can create and edit questions, models and dashboards in collections they can write; viewer: Read-only user who can view questions and dashboards permitted by collection and data permissions; public_viewer: Anonymous visitor reaching content through public share links or signed embedding tokens; recipient: External email address subscribed to alerts or dashboard pulses without a Metabase account

**Scope:** collection tree with personal collections, library collections, trash and per-collection permissions; questions (cards): GUI/MBQL and native SQL query types, models (dataset cards), display and visualization settings; dashboards composed of dashcards with parameters and tabs; database connections, table and field metadata synced by drivers, fingerprints and field values; permission model: application permissions, collection read/write, data permissions (view-data, create-queries, download-results), block permissions and row-level sandboxing; pulses (dashboard subscriptions) and alerts on cards with email/Slack/webhook channels and schedules; public sharing via public_uuid links and signed JWT embedding; serialization (serdes) export/import of content as YAML with portable entity references; user accounts: signup, invites, password reset, sessions, SSO and MFA hooks

**Out of scope:** SQL dialect semantics and query planning inside each driver; frontend rendering internals of visualizations and the embedding SDK; enterprise-only features (impersonation, advanced permissions, SSO specifics) beyond the OSS contract boundary; driver implementation details for each warehouse type; audit log internals and usage analytics collection; deployment packaging, Docker images and upgrade orchestration

## collections (COL) - Hierarchical collections that organize questions, models, dashboards and tables, with per-collection read/write permissions and a trash lifecycle.
- **Collection**: id, name, description, location, type, namespace, authority_level, personal_owner_id, archived, is_remote_synced
- **CollectionItem**: id, collection_id, model, model_id, created_at
- States Collection: active -> archived -> restored (trash holds archived items until restore or permanent removal)
- `COL-R01` Collections form a tree via a materialized path `location`; the root collection is the implicit parent of top-level collections.
- `COL-R02` A collection has a `type` constraining what it may hold (e.g. tables-only, metrics-only, dashboard library types) and a `namespace` for built-in/system collections.
- `COL-R03` Personal collections have `personal_owner_id` set and are visible only to that owner plus administrators.
- `COL-R04` `authority_level` marks collections whose contents are authoritative/canonical; remote-synced collections clear it.
- `COL-R05` Archiving a collection archives everything inside it (questions, dashboards, models) into the Trash collection; alerts on archived cards are deleted and recipients notified.
- `COL-R06` Restoring a collection restores its contents and requires write permission on the destination parent collection.
- `COL-R07` Collection permissions resolve to read, read-and-write or none per user, with children inheriting ancestor grants unless explicitly overridden.
- `COL-R08` The Trash collection is a fixed system collection identified by a special type and location prefix.
- `COL-R09` Library collections (a namespace group) always sync from remote sources; users curate them as canonical content locations.
- `COL-R10` Collection items reference content polymorphically by model name plus model_id.
- `COL-R11` Content cannot be placed in a collection whose type does not accept that model.

**Stories:**
- `COL-UC01` [P1] Analyst creates a nested collection structure for a team (COL-R01, COL-R02, COL-R10)
  - Given the root collection, when an analyst creates 'Finance' with a child 'Revenue', then the child's location path records the hierarchy
- `COL-UC02` [P1] Admin archives a collection containing dashboards (COL-R05, COL-R06, COL-R07)
  - Given a collection with dashboards, when archived, then the dashboards move to Trash and alerts are removed
  - Given write access on the parent, when restored, then contents return to the collection
- `COL-UC03` [P2] Viewer browses a shared collection tree (COL-R03, COL-R07)
  - Given read permission on a parent, when the viewer lists children, then only readable collections and items appear

## questions (QUE) - Questions (cards) — saved MBQL/native queries, models (dataset cards), segments and metrics — with display settings, parameters and query metadata.
- **Card**: id, name, description, display, visualization_settings, dataset_query, collection_id, collection_position, dataset, query_type, result_metadata, cache_ttl, archived, public_uuid, enable_embedding, embedding_params
- States Card: active -> archived -> restored via collection trash
- `QUE-R01` Every card belongs to a collection (`collection_id` is required); dashboard questions additionally carry `collection_position` and cannot have `collection_id` set manually.
- `QUE-R02` `query_type` distinguishes GUI (MBQL) questions from native SQL questions; `dataset_query` holds the normalized query document.
- `QUE-R03` A card flagged `dataset` is a model: a reusable dataset other questions can query as their source.
- `QUE-R04` `display` selects the visualization type and `visualization_settings` carries per-display configuration validated on save.
- `QUE-R05` `result_metadata` caches column types and names from the last run so listing and rendering do not re-query.
- `QUE-R06` `cache_ttl` optionally overrides the instance default query-result cache duration for the card.
- `QUE-R07` Cards support dashboard-style parameters and `parameter_mappings`; template tags in native queries are resolved at run time.
- `QUE-R08` `public_uuid` (encrypted) enables public share links; `made_public_by_id` records who published it.
- `QUE-R09` `enable_embedding` plus `embedding_params` controls signed-JWT embedding; embedding params may be locked to prevent override.
- `QUE-R10` Archiving a card removes it from listings and stops its alerts; it can be restored through the Trash collection.
- `QUE-R11` Card execution is permission-checked against the underlying database/table data permissions, not just collection access.
- `QUE-R12` Cards can be favorited per user; favorites are user-specific.

**Stories:**
- `QUE-UC01` [P1] Analyst creates a question over a table and saves it to a collection (QUE-R01, QUE-R02, QUE-R04)
  - Given a readable table, when the analyst builds an MBQL query and saves, then the card appears in the collection
- `QUE-UC02` [P1] Analyst creates a model reused by other questions (QUE-R03, QUE-R07)
  - Given a saved question, when marked as model, then other questions can select it as their source dataset
- `QUE-UC03` [P2] Owner publishes a question via public link (QUE-R08, QUE-R11)
  - Given a card the user can write, when made public, then anyone with the UUID can run it within its data permissions

## dashboards (DSH) - Dashboards that arrange cards (dashcards) on a grid with parameters, tabs, public sharing and embedding.
- **Dashboard**: id, name, description, parameters, collection_id, archived, public_uuid, made_public_by_id, enable_embedding, embedding_params
- **DashboardCard**: id, dashboard_id, card_id, row, col, size_x, size_y, series, parameter_mappings, visualization_settings
- **DashboardTab**: id, dashboard_id, name
- States Dashboard: active -> archived -> restored via collection trash
- `DSH-R01` Every dashboard belongs to a collection; its cards are linked through dashcard rows carrying grid position (row/col/size_x/size_y) and optional series.
- `DSH-R02` `parameters` define dashboard-level filters (date, category, ID lists) that map to cards via each dashcard's `parameter_mappings`.
- `DSH-R03` Dashboards support tabs (`DashboardTab`) that group dashcards without changing card ownership.
- `DSH-R04` A dashcard may override the card's visualization_settings for dashboard context without modifying the card.
- `DSH-R05` `public_uuid` enables unauthenticated public links; `enable_embedding` enables signed-JWT embedding, and `embedding_params` can lock parameters.
- `DSH-R06` `made_public_by_id` records who published the dashboard.
- `DSH-R07` Archiving a dashboard archives it within its collection; pulses attached to it are affected by the archive lifecycle.
- `DSH-R08` Dashboard execution checks read permission on the dashboard and on every underlying card's data permissions.
- `DSH-R09` Dashboards can be subscribed via pulses that snapshot card results on a schedule to channels.
- `DSH-R10` Dashboard parameters passed at run time are validated against the parameter definitions; invalid values are rejected.

**Stories:**
- `DSH-UC01` [P1] Analyst assembles a dashboard from existing questions (DSH-R01, DSH-R02)
  - Given saved cards, when placed on the grid, then dashcards record positions and parameter mappings
- `DSH-UC02` [P1] Owner shares a dashboard publicly (DSH-R05, DSH-R06, DSH-R08)
  - Given a dashboard the user can write, when made public, then anonymous viewers can open it and run permitted cards
- `DSH-UC03` [P2] Viewer filters a dashboard by a date parameter (DSH-R02, DSH-R10)
  - Given a dashboard with a date parameter, when the viewer picks a range, then each mapped card re-queries with the filter

## warehouses (WH) - Database connections and synced table/field metadata — fingerprints, semantic types, field values and sync schedules.
- **Database**: id, name, engine, details, is_full_sync, is_on_demand, metadata_sync_schedule, cache_field_values_schedule, points_of_interest, is_sample, is_audit
- **Table**: id, name, display_name, description, schema, db_id, active, visibility_type, data_layer, entity_type, field_order, data_authority
- **Field**: id, name, display_name, base_type, semantic_type, effective_type, database_type, database_position, fingerprint, coercion_strategy, visibility_type
- States Table: synced-active -> deactivated_at set on active=false -> reactivated
- `WH-R01` A Database record stores engine plus encrypted `details` (credentials never returned in plain text) and engine-specific options.
- `WH-R02` Sync settings distinguish `is_full_sync` from `is_on_demand`; when user-controlled scheduling is enabled both `metadata_sync_schedule` and `cache_field_values_schedule` crons must be set.
- `WH-R03` Table `active=false` sets deactivation timestamps; inactive tables are hidden from browse and cannot back new questions until reactivated.
- `WH-R04` Table `visibility_type`/`data_layer` classify quality (final/internal/hidden); hidden tables are not synced or browsable.
- `WH-R05` Field `base_type` is the warehouse type; `semantic_type` adds business meaning (PK, FK, category, etc.) used by the query processor.
- `WH-R06` Field `fingerprint` caches statistical profile (distinct counts, min/max) computed during analyze sync; `coercion_strategy` records type coercion applied at query time.
- `WH-R07` `effective_type` must equal `base_type` unless a coercion strategy justifies the divergence; divergent values are normalized back.
- `WH-R08` `database_position` preserves the warehouse column order; `field_order` on the table controls display ordering (database/alphabetical/custom/smart).
- `WH-R09` Field values (distinct value lists) are cached on a per-field schedule for filter widgets, respecting the cache_field_values_schedule.
- `WH-R10` Sync never deletes user-set metadata (display names, descriptions, semantic types) when re-discovering tables.
- `WH-R11` Sample and audit databases are flagged (`is_sample`, `is_audit`) and treated specially for onboarding and auditing.
- `WH-R12` Database connection details are validated against the driver before save, including host allow-lists where configured.

**Stories:**
- `WH-UC01` [P1] Admin connects a Postgres database and syncs metadata (WH-R01, WH-R02)
  - Given valid credentials, when the database is saved and synced, then tables and fields appear for exploration
- `WH-UC02` [P2] Analyst hides a low-quality table from browsing (WH-R03, WH-R04)
  - Given manage-table-metadata permission, when the table's data_layer is set to hidden, then it disappears from browse lists
- `WH-UC03` [P2] System fingerprints fields to power filter widgets (WH-R06, WH-R09)
  - Given a synced database, when analyze runs, then field fingerprints and cached values populate filter options

## permissions (PERM) - Permission model combining application permissions, collection read/write grants and per-database/table data permissions with sandboxing.
- **PermissionsGroup**: id, name, memberships
- **CollectionPermission**: group_id, collection path, access level read|read-and-write
- **DataPermission**: group_id, database/table, permission type, value level
- `PERM-R01` Users belong to PermissionsGroups; all permissions are granted to groups, never directly to users.
- `PERM-R02` When a user lacks an explicit permission value, the least permissive fallback applies.
- `PERM-R03` Collection access resolves to read, read-and-write or none; nested collections inherit ancestor grants through the permission path tree.
- `PERM-R04` Data permissions include view-data (unrestricted/blocked), create-queries (query-builder-and-native/query-builder/no), download-results (one-million-rows/ten-thousand-rows/no), manage-table-metadata, manage-database and transforms.
- `PERM-R05` When multiple groups grant different levels for the same data permission, the most permissive value wins, except legacy-no-self-service which never overrides blocked.
- `PERM-R06` A user must have both collection read access and the relevant data permission to run a question.
- `PERM-R07` Block permissions (advanced) can explicitly deny access to collections or data even when a group would otherwise grant it.
- `PERM-R08` Sandboxing (row-level) restricts which rows a user or group can see by injecting filters at query time; impersonation extends this per-user.
- `PERM-R09` Application permissions (e.g. manage people/groups, subscription, monitoring, setting) are separate from collection and data permissions.
- `PERM-R10` Permission changes are revisioned (application permissions revision, collection permission graph revision) so admins can audit who changed what.
- `PERM-R11` Superusers bypass every permission check.

**Stories:**
- `PERM-UC01` [P1] Admin creates a group with curated data access (PERM-R01, PERM-R04, PERM-R06)
  - Given a group granted view-data on a database and read on its collection, when a member queries a question there, then the query runs
  - Given the same member, when querying outside granted collections, then access is denied
- `PERM-UC02` [P2] Admin restricts CSV downloads for a group (PERM-R04, PERM-R05)
  - Given download-results set to ten-thousand-rows, when a member exports results, then exports beyond the cap are rejected
- `PERM-UC03` [P2] Admin sandboxes a group to a subset of rows (PERM-R08)
  - Given a sandboxed group, when members run questions, then row-level filters restrict results to their allowed subset

## notifications (NTF) - Pulses (dashboard subscriptions) and card alerts delivered on schedules through email, Slack or webhook channels.
- **Pulse**: id, name, cards, dashboard_id, parameters, channels, schedule, skip_if_empty, alert_condition, alert_above_goal, alert_first_only, archived
- **PulseChannel**: id, pulse_id, channel_type, enabled, details, recipients, schedule_type, schedule_day, schedule_hour, schedule_frame
- **PulseChannelRecipient**: id, pulse_channel_id, recipient_type, recipient_id, email_address
- States PulseChannel: enabled -> disabled; each channel carries its own schedule fields
- `NTF-R01` A Pulse either attaches cards directly or references a whole dashboard; dashboard pulses cannot also carry alert conditions.
- `NTF-R02` `alert_condition` is one of rows or goal; `alert_above_goal` and `alert_first_only` refine when alerts fire.
- `NTF-R03` `skip_if_empty` suppresses delivery when a card returns no rows.
- `NTF-R04` Channel types are email (with user or raw-email recipients), Slack (channel target, no recipients) and HTTP webhook; details are stored encrypted.
- `NTF-R05` Schedules are hourly, daily, weekly or monthly with day/hour/frame fields; monthly requires a schedule_frame.
- `NTF-R06` Pulse cards can attach CSV/XLS results and formatting flags (pivot, format rows) per card.
- `NTF-R07` Creating a dashboard subscription requires at least read access to the dashboard; alerts require the card's collection readable.
- `NTF-R08` With advanced permissions, only users who can already see a recipient may add them to a channel.
- `NTF-R09` Raw email recipients are validated against allowed email domains when configured.
- `NTF-R10` Archiving a card deletes its alerts; archiving a collection deletes contained alerts and notifies recipients.
- `NTF-R11` A user sees only pulses they created or are a recipient of.

**Stories:**
- `NTF-UC01` [P1] Viewer subscribes to a weekly dashboard email (NTF-R01, NTF-R04, NTF-R05, NTF-R07)
  - Given read access to a dashboard, when the viewer adds an email channel with weekly schedule, then deliveries go to listed recipients
- `NTF-UC02` [P1] Analyst creates an alert when a metric crosses a goal (NTF-R02, NTF-R03)
  - Given a card with a numeric result, when alert_condition=goal and threshold set, then the alert fires only when crossed
  - Given an empty result, when skip_if_empty is true, then no notification is sent
- `NTF-UC03` [P2] User manages their subscriptions list (NTF-R11)
  - Given multiple users' pulses, when a user lists subscriptions, then only own/recipient pulses appear

## sharing (SHR) - Public share links (public_uuid) and signed-JWT embedding for questions, dashboards and documents.
- **PublicLink**: entity_type (card|dashboard|action|document), public_uuid (encrypted), made_public_by_id, enabled
- **EmbeddingToken**: signed JWT carrying resource id, params and expiry
- States PublicLink: unpublished -> published (uuid issued) -> unpublished (uuid cleared)
- `SHR-R01` Publishing a card or dashboard issues a `public_uuid` stored encrypted; unpublishing clears it and `made_public_by_id` records the actor.
- `SHR-R02` Public lookups resolve by public_uuid prefix against unarchived entities only; archived content is unreachable publicly.
- `SHR-R03` Public access runs the underlying query under the sharer's effective data permissions context recorded at publish time.
- `SHR-R04` Embedding requires `enable_embedding` on the entity plus a valid signed JWT; `embedding_params` can lock parameter values against token override.
- `SHR-R05` Embedding JWTs are signed with the instance embedding secret; invalid or expired tokens are rejected.
- `SHR-R06` Public and embedded viewers cannot see collections, other content or admin surfaces — only the shared resource.
- `SHR-R07` Actions and documents also support public_uuid links following the same prefix-lookup mechanism.
- `SHR-R08` Embed options may hide Metabase chrome and lock parameters per deployment settings.

**Stories:**
- `SHR-UC01` [P1] Analyst shares a dashboard via public link (SHR-R01, SHR-R02, SHR-R06)
  - Given write access, when published, then a UUID link renders the dashboard anonymously
  - Given the dashboard is archived, when the link is opened, then it is unreachable
- `SHR-UC02` [P2] Developer embeds a question in an external app (SHR-R04, SHR-R05)
  - Given enable_embedding and a signed JWT, when loaded, then the question renders with locked params
  - Given an unsigned or expired token, when requested, then access is denied

## users (USR) - User accounts — signup, invites, password reset, sessions, SSO identities, MFA and group membership.
- **User**: id, email, first_name, last_name, password, password_salt, is_active, is_superuser, type, reset_token, reset_triggered, invite_method, tenant_id
- **AuthIdentity**: id, user_id, provider, provider_id, details
- **Session**: id, user_id, created_at, device_info, tenant_id
- States User: invited -> active -> deactivated (is_active=false); deactivated users cannot log in
- `USR-R01` Users authenticate by email plus salted password; passwords are stored as password + password_salt, never plaintext.
- `USR-R02` Signup may be open or invite-only depending on instance settings; invited users receive a token-bound invite that can point at a specific dashboard or question.
- `USR-R03` An invite target only drives the post-signup landing redirect; it grants no access — collection permissions still apply.
- `USR-R04` Password reset uses a `reset_token` with `reset_triggered` timestamp; tokens expire and single-use semantics apply.
- `USR-R05` `is_active=false` deactivates the account; deactivated users cannot authenticate and their sessions are invalidated.
- `USR-R06` Sessions are persisted records tied to user and device info; logout and admin actions can revoke them.
- `USR-R07` SSO providers map external identities to users via AuthIdentity rows keyed by provider + provider_id.
- `USR-R08` MFA is enforced at login when enabled for the user or instance, via the mfa challenge flow.
- `USR-R09` Group membership (PermissionsGroupMembership) is the only path to permissions; users hold no direct grants.
- `USR-R10` User `type` distinguishes personal accounts from system/service accounts.
- `USR-R11` Tenant-scoped deployments filter recipients and content by tenant_id.

**Stories:**
- `USR-UC01` [P1] New user accepts an invite and sets a password (USR-R02, USR-R03, USR-R01)
  - Given a valid invite, when the user completes signup, then an active account exists and lands on the invite target if readable
- `USR-UC02` [P1] User resets a forgotten password (USR-R04)
  - Given a reset request, when the emailed token is used within its window, then the password is updated; expired tokens are rejected
- `USR-UC03` [P2] Admin deactivates a departing employee (USR-R05, USR-R06)
  - Given an active user, when deactivated, then login fails and existing sessions are revoked

## serialization (SER) - Serialization (serdes) that exports and imports Metabase content as YAML entities with portable references and dependency ordering.
- **SerdesEntity**: serdes/meta model name, identity keys forming the entity ref, serialized columns
- **SerdesSpec**: per-model export/import spec describing identity, copy and track fields
- `SER-R01` Each serialized entity carries `:serdes/meta` naming its model; its ref is derived from identity columns (entity id or natural key) rather than raw database ids where portable.
- `SER-R02` Exports run in a single REPEATABLE READ transaction so the dump is a consistent snapshot of the app DB.
- `SER-R03` References between entities (card -> collection, dashcard -> card, pulse -> cards) are stored as portable refs resolved at import.
- `SER-R04` Import resolves refs by matching existing entities or creating them, respecting collection placement and permissions.
- `SER-R05` Entities export in dependency order so a target instance can recreate graphs without dangling references.
- `SER-R06` Specs distinguish identity columns, copied fields and tracked (audit) fields; audit/permission internals are excluded from portable export.
- `SER-R07` Import into collections requires write permission on the destination collection.
- `SER-R08` Serialization covers databases, tables, fields, collections, cards, dashboards, pulses and permissions-related configuration per each model's spec.
- `SER-R09` MBQL queries and visualization settings are normalized before export so YAML is stable across versions.
- `SER-R10` Content remote-synced from another instance is marked `is_remote_synced` and handled distinctly on import.

**Stories:**
- `SER-UC01` [P1] Admin exports a collection graph to YAML and imports it into another instance (SER-R02, SER-R03, SER-R05)
  - Given a collection with dashboards and cards, when exported, then a YAML bundle captures the full dependency graph
  - Given the bundle, when imported into a fresh instance, then entities are recreated with resolved references
- `SER-UC02` [P2] Analyst moves a single question between instances (SER-R01, SER-R07)
  - Given a card export, when imported into a writable collection, then the card is created with its query intact

## Non-functional
- `NF01` Query results for downloads are capped by the per-table download-results permission level (one-million-rows, ten-thousand-rows or none).
- `NF02` Metabase stores credentials and channel details encrypted in the application database.
- `NF03` Every content row carries created_at/updated_at timestamps plus creator/updater foreign keys.
- `NF04` Public share links use unguessable public_uuid values; embedding uses signed JWT tokens.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream metabase/metabase at commit a67ae7f5756ed49b8080d18a6fa21f668c5f3ea2 on branch master.
- `A02` Coverage targets the OSS src/metabase tree; enterprise/ modules are referenced only at contract boundaries.
- `A03` The Clojure backend and REST API are the source of truth; React frontend behavior is represented only where it defines user-visible rules.
- `A04` Query execution internals (QP middleware, driver SQL generation) are out of scope; only the card/dashboard query contract is described.

## Constraints
- **team**: Metabase core team; AGPL with separate commercial license for enterprise code
- **budget_monthly**: na: open-source project
- **infra_allowed**: ['self-hosted', 'docker', 'kubernetes', 'cloud']
- **infra_forbidden**: []

## Technical plan
- **backend**: Clojure on the JVM (Ring/Jetty) serving the REST and embed APIs
- **frontend**: ClojureScript SPA for the main application
- **metadata**: application database (Postgres/MySQL/H2) for users, collections, cards, dashboards, permissions
- **query**: MBQL compiled to native SQL per warehouse via JDBC drivers
- **jobs**: Quartz scheduler for metadata sync, pulses, alerts, serialization and cache warming
- **auth**: session tokens, SSO/LDAP providers and signed JWTs for embedding
- `D01` Single JVM application with Clojure backend and frontend
  - because: upstream ships one deployable; constraints infra_allowed covers self-hosted and containers
  - rejected: service-per-feature split
  - accepted_loss: monolith scaling and independent deploys
  - revisit_when: multi-region or team-scale deployment demands decomposition
- `D02` Application database for metadata; warehouses queried live over JDBC
  - because: NF02 stores credentials and channel details encrypted in the application database
  - rejected: metadata stored inside each warehouse
  - accepted_loss: query load lands on customer warehouses
  - revisit_when: warehouse-side pushdown or caching proves insufficient
- `D03` Unguessable public_uuid links plus signed JWT embedding tokens
  - because: NF04 public share links use unguessable public_uuid values; embedding uses signed JWTs
  - rejected: sequential ids exposed in public URLs
  - accepted_loss: revocation relies on token expiry and flags
  - revisit_when: granular per-resource embed scopes are required

## Data model
- **Collection**: id, name, description, location, type, namespace, authority_level, personal_owner_id, archived, is_remote_synced
  - personal_owner_id -> User (many-to-one)
  - collection_id -> CollectionItem (one-to-many)
- **CollectionItem**: id, collection_id, model, model_id, created_at
  - collection_id -> Collection (many-to-one)
  - model_id -> Card (many-to-one)
- **Dashboard**: id, name, description, parameters, collection_id, archived, public_uuid, made_public_by_id, enable_embedding, embedding_params
  - collection_id -> Collection (many-to-one)
  - made_public_by_id -> User (many-to-one)
  - dashboard_id -> DashboardCard (one-to-many)
  - dashboard_id -> DashboardTab (one-to-many)
- **DashboardCard**: id, dashboard_id, card_id, row, col, size_x, size_y, series, parameter_mappings, visualization_settings
  - dashboard_id -> Dashboard (many-to-one)
  - card_id -> Card (many-to-one)
- **DashboardTab**: id, dashboard_id, name
  - dashboard_id -> Dashboard (many-to-one)
- **Pulse**: id, name, cards, dashboard_id, parameters, channels, schedule, skip_if_empty, alert_condition, alert_above_goal, alert_first_only, archived
  - dashboard_id -> Dashboard (many-to-one)
  - cards -> Card (many-to-many)
  - pulse_id -> PulseChannel (one-to-many)
- **PulseChannel**: id, pulse_id, channel_type, enabled, details, recipients, schedule_type, schedule_day, schedule_hour, schedule_frame
  - pulse_id -> Pulse (many-to-one)
  - pulse_channel_id -> PulseChannelRecipient (one-to-many)
- **PulseChannelRecipient**: id, pulse_channel_id, recipient_type, recipient_id, email_address
  - pulse_channel_id -> PulseChannel (many-to-one)
  - recipient_id -> User (many-to-one)
- **PermissionsGroup**: id, name, memberships
  - memberships -> User (many-to-many)
  - group_id -> CollectionPermission (one-to-many)
  - group_id -> DataPermission (one-to-many)
- **CollectionPermission**: group_id, collection path, access level read|read-and-write
  - group_id -> PermissionsGroup (many-to-one)
  - collection path -> Collection (many-to-one)
- **DataPermission**: group_id, database/table, permission type, value level
  - group_id -> PermissionsGroup (many-to-one)
  - database/table -> Database (many-to-one)
- **Card**: id, name, description, display, visualization_settings, dataset_query, collection_id, collection_position, dataset, query_type, result_metadata, cache_ttl, archived, public_uuid, enable_embedding, embedding_params
  - collection_id -> Collection (many-to-one)
  - dataset -> Database (many-to-one)
- **SerdesEntity**: serdes/meta model name, identity keys forming the entity ref, serialized columns
- **SerdesSpec**: per-model export/import spec describing identity, copy and track fields
- **PublicLink**: entity_type (card|dashboard|action|document), public_uuid (encrypted), made_public_by_id, enabled
  - made_public_by_id -> User (many-to-one)
  - entity_type -> Card (many-to-one)
  - entity_type -> Dashboard (many-to-one)
- **EmbeddingToken**: signed JWT carrying resource id, params and expiry
- **User**: id, email, first_name, last_name, password, password_salt, is_active, is_superuser, type, reset_token, reset_triggered, invite_method, tenant_id
  - user_id -> AuthIdentity (one-to-many)
  - user_id -> Session (one-to-many)
- **AuthIdentity**: id, user_id, provider, provider_id, details
  - user_id -> User (many-to-one)
- **Session**: id, user_id, created_at, device_info, tenant_id
  - user_id -> User (many-to-one)
- **Database**: id, name, engine, details, is_full_sync, is_on_demand, metadata_sync_schedule, cache_field_values_schedule, points_of_interest, is_sample, is_audit
- **Table**: id, name, display_name, description, schema, db_id, active, visibility_type, data_layer, entity_type, field_order, data_authority
  - db_id -> Database (many-to-one)
- **Field**: id, name, display_name, base_type, semantic_type, effective_type, database_type, database_position, fingerprint, coercion_strategy, visibility_type

## Contracts
- Contract `query-warehouse` [http] warehouses -> data-warehouses (WH-R01, WH-R02, WH-R03, WH-R04, WH-R05, WH-R06, WH-R07, WH-R08, WH-R09, WH-R10, WH-R11, WH-R12, QUE-R01, QUE-R02, QUE-R03, QUE-R04, QUE-R05, QUE-R06, QUE-R07, QUE-R08, QUE-R09, QUE-R10, QUE-R11, QUE-R12)
  - idempotency: queries are read-only; result downloads capped by permission level (NF01)
  - on_failure: query timeout or driver error surfaces to the card; results not cached as success
- Contract `serve-content` [http] questions -> web-clients (QUE-R01, QUE-R02, QUE-R03, DSH-R01, DSH-R02, DSH-R03, DSH-R04, DSH-R05, DSH-R06, DSH-R07, DSH-R08, DSH-R09, DSH-R10, COL-R01, COL-R02, COL-R03, COL-R04, COL-R05, COL-R06, COL-R07, COL-R08, COL-R09, COL-R10, COL-R11)
  - idempotency: GET-oriented content API; public links gated by public_uuid
  - on_failure: permission or archived checks return 403/404 before data access
- Contract `send-pulse` [job] notifications -> email -> slack (NTF-R01, NTF-R02, NTF-R03, NTF-R04, NTF-R05, NTF-R06, NTF-R07, NTF-R08, NTF-R09, NTF-R10, NTF-R11)
  - idempotency: pulse schedule and skip_if_empty prevent duplicate sends per tick
  - on_failure: failed channel logged; next scheduled tick retries
- Contract `authenticate` [http] sso-providers -> users (USR-R01, USR-R02, USR-R03, USR-R04, USR-R05, USR-R06, USR-R07, USR-R08, USR-R09, USR-R10, USR-R11)
  - idempotency: session tokens expire; SSO assertions verified per login
  - on_failure: failed SSO falls back to password auth or denies access
- Contract `embed-content` [http] sharing -> embedding-clients (SHR-R01, SHR-R02, SHR-R03, SHR-R04, SHR-R05, SHR-R06, SHR-R07, SHR-R08)
  - idempotency: signed JWT params bound to resource id and expiry
  - on_failure: invalid or expired token rejected; disabled embedding returns error
- Contract `transfer-serialization` [job] serialization -> metabase-peer (SER-R01, SER-R02, SER-R03, SER-R04, SER-R05, SER-R06, SER-R07, SER-R08, SER-R09, SER-R10)
  - idempotency: serdes specs define identity keys per entity for upsert on import
  - on_failure: version mismatch rejected; partial import rolled back per spec
- Contract `enforce-permissions` [http] permissions -> questions -> dashboards -> collections -> warehouses (PERM-R01, PERM-R02, PERM-R03, PERM-R04, PERM-R05, PERM-R06, PERM-R07, PERM-R08, PERM-R09, PERM-R10, PERM-R11)
  - idempotency: group membership and collection/data permissions evaluated per request
  - on_failure: denied permission returns 403 before query execution

---
Gate status: OK
