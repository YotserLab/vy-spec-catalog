# Spec (generated; do not edit)

**Data platform that wraps any SQL database in a live schema model exposing REST and GraphQL APIs, granular policy-based permissions, automation flows, versioning and file management.**  (size M)

**Users:** admin: Staff member holding a policy with admin_access true, bypassing every permission rule; app_user: Authenticated staff member whose access is the union of policies attached directly or through nested roles; public: Unauthenticated caller whose access comes from the public policy and shared-item tokens; api_client: Integration authenticating with a static token or user credentials, bound to the same policy rules

**Scope:** collections, fields and relations layered over arbitrary SQL schemas including system collections; items CRUD with permissions, presets, validation rules, nested relational mutations and event hooks; users, nested roles, attachable policies, granular permissions and dynamic filter variables; files, folders, pluggable storage and shared links with passwords and limits; automation flows with event, schedule, operation, webhook and manual triggers; activity log, revisions, content versions and comments

**Out of scope:** auth provider internals (OAuth, SAML, LDAP) and TFA mechanics beyond their flags; the Vue admin app, interfaces, displays, layouts, dashboards, panels and presets; GraphQL schema generation, WebSocket realtime protocol and MCP endpoints; extension SDK, marketplace and deployment/git-sync tooling; notifications delivery preferences, AI operations internals and translation string management; licensing/entitlement internals beyond the visible enforcement points

## schema (SCH) - Schema layer mapping existing SQL tables plus Directus system collections into collections, fields and relations that drive the API surface.
- **Collection**: collection, icon, note, color, singleton, hidden, translations, accountability, group, sort_field, versioning
- **Field**: collection, field, type, special, required, readonly, hidden, note, sort, group, validation, conditions, display, interface, options
- **Relation**: many_collection, many_field, one_collection, one_field, junction_collection, sort_field, one_allowed_collections
- States Collection: table_detected -> configured -> hidden | deleted_with_data
- States Field: column_detected -> configured -> alias_or_virtual | deleted_with_column
- `SCH-R01` Collection and field mutations require an accountability with admin access; non-admin calls are rejected with Forbidden.
- `SCH-R02` A collection name is required, non-empty, may not start or end with whitespace, may not start with directus_, may not contain a slash and must be unique.
- `SCH-R03` Collections named directus_* are system collections managed by the platform and regular users cannot create them.
- `SCH-R04` Creating a collection requires schema or meta; an existing table can also be adopted by writing only its meta row.
- `SCH-R05` Field types include database scalar types plus alias types; the alias family is exactly alias, o2m, m2m, m2a, o2a, files and translations.
- `SCH-R06` The type of an alias field can never be changed to another type, and a non-alias field can never become an alias.
- `SCH-R07` A primary key column can never be made nullable.
- `SCH-R08` Field metadata on system fields is managed by the platform and cannot be created or edited like regular field meta rows.
- `SCH-R09` A field flagged special conceal, hash or encrypt is never readable back in API output and is skipped when restoring revisions.
- `SCH-R10` Deleting a collection also removes its field metas, relations, presets, revisions, activity and permission rows, and unlinks child collections grouped under it.
- `SCH-R11` Every collection and field change emits filter hooks before applying and action hooks after, so extensions can veto or react.
- `SCH-R12` A collection flagged singleton is served as a single item; reads and writes go through the singleton endpoints and hold exactly one row.
- `SCH-R13` Relational fields (o2m, m2m, m2a, o2a, translations) exist only as metadata over a junction or target table and hold no own column.
- `SCH-R14` Enabling versioning on a collection is a meta flag that allows content versions; disabling or removing it makes version reads invalid.

**Stories:**
- `SCH-UC01` [P1] Admin registers a new collection over the database (SCH-R01, SCH-R02, SCH-R04)
  - Given a non-admin token, when it creates a collection, then the request is rejected
  - Given a name starting with directus_, when the admin saves, then validation rejects the name
  - Given a name already in use, when the admin saves, then the request is rejected
  - Given an existing unmanaged table, when the admin writes only its meta, then the collection is adopted
- `SCH-UC02` [P1] Admin adds and edits fields on a collection (SCH-R05, SCH-R06, SCH-R07, SCH-R11)
  - Given an o2m field, when the admin tries to change its type to string, then the request is rejected
  - Given a primary key column, when the admin marks it nullable, then the request is rejected
  - Given a field update, when it is applied, then a fields.update filter hook ran first
- `SCH-UC03` [P2] Admin deletes a collection (SCH-R10)
  - Given a collection with items and permissions, when the admin deletes it, then its permissions, activity, revisions and presets are removed as well
- `SCH-UC04` [P2] Admin marks a collection as singleton (SCH-R12)
  - Given a singleton collection, when a client reads it, then a single row is returned instead of a list

## items (ITM) - Generic CRUD over any collection where every mutation is filtered by permission rules, presets and validation, records activity, and emits filter and action hooks.
- **Item**: primary_key, fields, user_created, date_created, user_updated, date_updated
- **Query**: fields, filter, search, sort, limit, offset, page, deep, alias, version, meta, aggregate
- States Item: created -> updated | deleted
- `ITM-R01` Every read or mutation is filtered by the caller permissions for that collection and action; a caller with admin access bypasses all checks.
- `ITM-R02` Reading or mutating an item whose primary key fails the collection permission filter answers as if the item did not exist (Forbidden), never revealing restricted rows.
- `ITM-R03` On create and update, fields not listed in the permission fields list are stripped, permission presets are applied, and the field-level validation rules are enforced.
- `ITM-R04` Mutations emit a filter hook (items.create/update/delete) before applying and an action hook after; errors inside nested relational writes bubble up and cancel the whole transaction.
- `ITM-R05` Authenticated mutations record an activity row and a revision row storing the delta, linked by parent for nested relational changes.
- `ITM-R06` Reading with a version parameter returns the item merged with that version delta; versionRaw merges over the plain read result.
- `ITM-R07` A batch update requires every payload element to carry its primary key; an element without a key is rejected.
- `ITM-R08` Singleton collections expose dedicated read and upsert paths that always target the single row.
- `ITM-R09` Search uses the fields marked searchable; deep applies nested query filters to relational field queries.
- `ITM-R10` Accountability tracking fields (user_created, user_updated, date_created, date_updated) are set by the system when collection accountability is enabled, not by the client.
- `ITM-R11` Deleting items removes rows physically; related junction rows cascade per the declared relations.
- `ITM-R12` Primary keys are auto-generated (uuid or auto-increment) unless the collection allows client-provided keys; an existing key on create is rejected as not unique.
- `ITM-R13` The meta query option returns count metadata like total_count and filter_count alongside or instead of items.
- `ITM-R14` Fields declared non-nullable or required by field meta must be present in create payloads unless a preset or database default fills them.

**Stories:**
- `ITM-UC01` [P1] App user creates and edits an item under permissions (ITM-R01, ITM-R02, ITM-R03, ITM-R05)
  - Given a role with create permission on the collection, when the user posts a valid item, then it is stored and an activity plus revision row exist
  - Given a field outside the permitted fields list, when the user submits it, then that field is stripped from the write
  - Given a payload violating the validation rule, when the user saves, then the mutation is rejected
- `ITM-UC02` [P1] Public user reads only permitted items (ITM-R01, ITM-R02)
  - Given the public policy allows reads where status equals published, when a draft item is requested by id, then the answer is a not-allowed error rather than the item
- `ITM-UC03` [P1] Client reads a content version of an item (ITM-R06)
  - Given an item with a saved version delta, when the client reads with version key, then the response is the main item overlaid with the delta
- `ITM-UC04` [P2] Flow or extension observes mutations through hooks (ITM-R04)
  - Given a filter hook throwing on create, when the item is posted, then the whole mutation is rejected
  - Given a nested relational write failing inside a create, when it runs, then the entire transaction rolls back
- `ITM-UC05` [P2] Admin treats a collection as a singleton (ITM-R08)
  - Given a singleton collection, when the client posts to the singleton endpoint, then the single row is upserted

## access (ACC) - Users, nestable roles and attachable policies carrying access flags and granular per-collection permissions with dynamic variables, plus invite, registration and reset flows.
- **User**: id, email, password, first_name, last_name, status, role, provider, external_identifier, tfa_secret, token
- **Role**: id, name, icon, description, parent
- **Policy**: id, name, icon, ip_access, enforce_tfa, admin_access, app_access
- **Permission**: id, policy, collection, action, permissions, validation, presets, fields, limit
- **Access**: id, role, user, policy, sort
- States User: draft -> invited -> unverified -> active -> suspended | archived | deleted
- States Role: created -> policies_attached -> nested_under_parent | deleted
- States Permission: created -> scoped -> deleted
- `ACC-R01` Access checks resolve to an accountability merged from every policy attached to the user directly or through their role chain; admin_access true on any policy grants full access.
- `ACC-R02` A permission row grants one action (create, read, update, delete or share) on a collection, narrowed by item filters, field lists, validation rules, presets and an optional item limit.
- `ACC-R03` The public accountability is a dedicated policy attached to the null role, holding the permissions unauthenticated callers get.
- `ACC-R04` app_access and admin_access flags live on policies and are OR-merged; ip_access lists are unioned and enforce_tfa is OR-merged across attached policies.
- `ACC-R05` Permission filters support dynamic variables ($CURRENT_USER, $CURRENT_ROLE, $CURRENT_ROLES, $CURRENT_POLICIES) resolved per request from the caller data.
- `ACC-R06` Roles can nest under a parent role, and a user's effective policies are their own plus every policy on the whole role chain.
- `ACC-R07` User emails are validated and unique case-insensitively, including duplicates inside a single batch.
- `ACC-R08` Passwords must match the auth_password_policy regex from settings and are stored argon2-hashed.
- `ACC-R09` Inviting creates a user with status invited and emails a JWT invite token scoped invite; accepting requires that scope plus status invited and sets password and status active.
- `ACC-R10` Public self-registration is rejected unless enabled in settings and the requested role is in the allowed registration roles; with email verification the user starts unverified and a scoped token activates them.
- `ACC-R11` Password reset emails a JWT scoped password-reset carrying a hash of the current password, so the token becomes invalid after any password change; reset requires an active user.
- `ACC-R12` The last remaining admin user can never be deleted or lose access.
- `ACC-R13` tfa_secret is never settable through the API, and provider and external_identifier are admin-only fields.
- `ACC-R14` A policy's ip_access list restricts where its permissions apply and enforce_tfa requires two-factor before access is granted.
- `ACC-R15` Permission reads merge in the minimal app permissions, and custom filter rules beyond the recommended set are gated behind a license entitlement.

**Stories:**
- `ACC-UC01` [P1] Admin composes roles and policies for a user (ACC-R01, ACC-R02, ACC-R04, ACC-R06)
  - Given a user whose role attaches a policy with read on articles, when they request an article, then the item loads
  - Given two attached policies, when app_access is true on either, then the user can open the app
  - Given a nested child role, when it resolves, then policies on the parent chain apply too
- `ACC-UC02` [P1] Public caller reads public items only (ACC-R03)
  - Given no credentials, when a request hits a collection with a public read permission, then only filtered items are returned
  - Given no credentials, when a request hits a collection without public permission, then it is rejected
- `ACC-UC03` [P1] Admin invites a user who activates (ACC-R07, ACC-R08, ACC-R09)
  - Given an unused email, when the admin invites, then a user with status invited is created and a link is sent
  - Given the invite token and a policy-compliant password, when the invitee accepts, then the account turns active
  - Given a token signed for another scope, when it is used to accept, then the request is rejected
- `ACC-UC04` [P1] User resets a forgotten password (ACC-R11)
  - Given an active user, when the reset email is sent, then the token works exactly once until the password changes
  - Given a reset token used after a password change, when submitted, then it is rejected
- `ACC-UC05` [P2] Permissions filter data per user dynamically (ACC-R02, ACC-R05)
  - Given a read permission filtered on owner equals $CURRENT_USER.id, when a user lists items, then only their own rows return
  - Given a permission limited to 100 rows, when a user lists items, then at most 100 rows return
- `ACC-UC06` [P2] Last admin protection (ACC-R12)
  - Given the only admin user, when an admin tries to delete or suspend them, then the request is rejected

## files (FIL) - File storage through pluggable drivers with metadata extraction and thumbnails, folder organization, and share links guarded by dates, use limits and passwords.
- **File**: id, storage, filename_disk, filename_download, title, type, folder, uploaded_by, uploaded_on, modified_on, filesize, width, height, duration, embed, description, location, tags, metadata, focal_point_x, focal_point_y, tus_id, tus_data
- **Folder**: id, name, parent
- **Share**: id, name, collection, item, role, password, user_created, date_start, date_end, times_used, max_uses
- States File: uploading -> stored -> replaced | deleted
- States Share: active -> expired_or_used_up | deleted
- `FIL-R01` filename_disk is the file primary key plus the extension derived from filename_download or the mimetype, and the stored name is sanitized against path traversal.
- `FIL-R02` Uploading to an existing file id is a replacement: bytes go to a temp file first, old file and thumbnails are deleted, and the temp file moves to the final name so the file id and URL stay stable.
- `FIL-R03` A truncated upload stream is rejected as too large; a failed new upload deletes both the database record and the stored bytes while a failed replacement only deletes the temp file.
- `FIL-R04` The storage location must be one of the configured STORAGE_LOCATIONS and defaults to the first configured location; a missing folder defaults to the settings storage_default_folder.
- `FIL-R05` A file without a declared type is stored as application/octet-stream, and MIME types are checked against the FILES_MIME_TYPE_ALLOW_LIST plus any per-field restriction.
- `FIL-R06` Image width, height and other metadata are extracted after the write and stored on the file record; filesize is measured on the stored object, not the request.
- `FIL-R07` Deleting a file removes the record and its stored object plus generated thumbnails for its key prefix.
- `FIL-R08` Creating a share requires the share action permission on the target collection and item, and changing the target re-validates share access on the new item.
- `FIL-R09` user_created on a share cannot be set manually.
- `FIL-R10` A share login succeeds only inside the date_start to date_end window and while times_used is below max_uses (null means unlimited); each successful login increments times_used.
- `FIL-R11` A share with a password verifies it argon2-style before issuing a token, and any failed or ineligible share login returns invalid credentials.
- `FIL-R12` A successful share login issues a JWT carrying the share id with no user or role, and records a session so the link can be revoked by deleting the share.
- `FIL-R13` Assets are served through the asset endpoint with optional transformations; private storage locations gate delivery behind access checks.

**Stories:**
- `FIL-UC01` [P1] App user uploads a file (FIL-R01, FIL-R03, FIL-R04, FIL-R05)
  - Given a valid image, when the user uploads it, then the file is stored under an id-derived filename with extracted metadata
  - Given a truncated stream, when the upload ends early, then it is rejected and nothing is left stored
  - Given a MIME type outside the allow list, when the user imports it, then the upload is rejected
- `FIL-UC02` [P1] Editor replaces a file in place (FIL-R02)
  - Given an existing file, when the editor uploads new bytes to its id, then the record keeps the id and the old object and thumbnails are removed
  - Given a failing replacement, when the temp write fails, then the original file stays intact
- `FIL-UC03` [P1] Editor shares an item with an external link (FIL-R08, FIL-R09, FIL-R10, FIL-R11, FIL-R12)
  - Given share permission on the item, when the editor creates a share, then the link exists
  - Given a share past its date_end, when the link is used, then login is rejected
  - Given a share whose times_used reached max_uses, when the link is used, then login is rejected
  - Given a password-protected share and a wrong password, when the link is used, then login is rejected
  - Given a successful share login, when it completes, then times_used increments and a share-scoped token is issued
- `FIL-UC04` [P2] Admin manages folders and default upload destination (FIL-R04)
  - Given a configured default folder, when a file is uploaded without a folder, then it lands in the default

## flows (FLW) - Automation flows that trigger on item events, cron schedules, webhooks, manual calls or other flows and execute chained operations whose resolve or reject paths pick the next step.
- **Flow**: id, name, icon, color, description, status, trigger, options, operation, accountability, folder
- **Operation**: id, name, key, type, position_x, position_y, options, resolve, reject, flow
- States Flow: inactive -> active -> inactive | inactive_license -> deleted
- States Operation: chained -> resolved | rejected
- `FLW-R01` Flow triggers are exactly event, schedule, operation, webhook and manual, and a flow must be status active to be registered.
- `FLW-R02` An event trigger of type filter intercepts and may alter the payload before write, while type action observes after the fact; scope items.create, items.update or items.delete requires selecting collections.
- `FLW-R03` A schedule trigger registers a cron job only when the cron expression validates; invalid expressions are warned and skipped.
- `FLW-R04` A manual trigger requires authentication, requires the target collection to be in the flow options collections, requires a non-empty keys array unless requireSelection is off, and non-admin callers must have read permission on the collection and each key.
- `FLW-R05` A webhook trigger exposes an HTTP endpoint whose method defaults to GET, may run asynchronously returning immediately, and GET responses are cacheable unless disabled.
- `FLW-R06` An operation-triggered flow is called by another flow's operation and unknown flow ids warn and return null; unknown webhook or manual flow ids are rejected.
- `FLW-R07` Each operation runs with its options templated over the keyed data, its result is stored under its own key and copied to $last, and a success follows the resolve edge while a failure follows the reject edge.
- `FLW-R08` An operation result must be JSON-serializable or it counts as a failure; undefined values become null so later templating keeps working.
- `FLW-R09` When a filter-typed event flow, or a non-async manual or webhook flow with error_on_reject, ends on a reject, the last error is thrown back to the caller.
- `FLW-R10` Flow accountability is null, activity or all; activity logs a run row per execution and all also stores the steps and keyed data as a revision with env values and secret keys redacted.
- `FLW-R11` Operation results in the $env context only expose variables in FLOWS_ENV_ALLOW_LIST, and options of log and AI operations are redacted before logging.
- `FLW-R12` Changes to a flow reload the manager through the bus; reloads are queued, retried twice on failure and never leave the manager empty because flows are read before unloading.
- `FLW-R13` Deleting a flow nulls resolve and reject pointers of its operations before cascade deletion, so no dangling foreign keys remain.
- `FLW-R14` The return option picks what a manual or webhook call answers: $all returns the keyed data map, a path returns that value, and the default is $last.

**Stories:**
- `FLW-UC01` [P1] Admin builds a flow reacting to item events (FLW-R01, FLW-R02, FLW-R07, FLW-R09)
  - Given an active flow on items.create filter, when an item is created, then the flow can alter the payload before it is stored
  - Given the last operation rejects in a filter flow, when it finishes, then the original mutation is aborted
  - Given an operation result that is not serializable, when it runs, then the flow takes the reject edge
- `FLW-UC02` [P1] Staff triggers a manual flow on selected items (FLW-R04, FLW-R14)
  - Given a manual flow limited to collection articles, when a call targets another collection, then it is rejected
  - Given requireSelection on and an empty keys array, when the flow is triggered, then it is rejected
  - Given a non-admin without read permission on one of the keys, when the flow is triggered, then it is rejected
  - Given a successful run, when the flow returns, then the caller gets the value at the configured return path or the last operation result
- `FLW-UC03` [P1] External system calls a webhook flow (FLW-R05, FLW-R14)
  - Given a webhook flow without a method, when it is called via GET, then it executes and answers the return value
  - Given an async webhook flow, when it is called, then it responds immediately without the result
- `FLW-UC04` [P2] Flow execution is tracked (FLW-R10, FLW-R11)
  - Given accountability all, when the flow runs, then an activity row and a revision holding steps and data are recorded with secrets redacted
  - Given accountability null, when the flow runs, then nothing is logged

## history (HIS) - Audit trail recording activity rows for every authenticated mutation, revision deltas per change, content versions layered over items, and item comments with mentions.
- **Activity**: id, action, user, timestamp, ip, user_agent, origin, collection, item, comment
- **Revision**: id, activity, collection, item, data, delta, parent
- **Version**: id, key, name, collection, item, hash, delta, user_created, date_created
- **Comment**: id, collection, item, comment, user_created, date_created
- States Version: draft -> saved_delta -> promoted_to_main | deleted
- States Revision: recorded -> reverted | retained_until_timeframe
- `HIS-R01` Every authenticated create, update or delete records an activity row with action, user, ip, user agent and origin; anonymous or system writes record none.
- `HIS-R02` Each activity that changed data stores a revision with the prepared delta, and nested relational changes store child revisions pointing at the parent revision.
- `HIS-R03` Reverting a revision writes back the stored data minus fields whose special flags include conceal, hash or encrypt, which are never restorable.
- `HIS-R04` Activity and revision reads are filtered by the configured activity_historical_timeframe and revision_historical_timeframe retention windows.
- `HIS-R05` A content version requires a unique key and name optional; creating one is rejected when the collection has versioning disabled.
- `HIS-R06` The version keys published and main are reserved; an item-less version must use the key draft and a singleton collection allows only one item-less version.
- `HIS-R07` Saving a version captures the hash of the main item; promoting fails with a hash mismatch when the main item changed since the version was captured.
- `HIS-R08` A version stores only the delta against the main item and reading a version merges that delta over main.
- `HIS-R09` Promoting a version applies its delta to the item through the items service as the promoting user, so the same permissions, validations and hooks apply.
- `HIS-R10` Creating a comment requires comment and collection, records a comment activity row, and sends a notification to every user mentioned by id.
- `HIS-R11` Mentioned user ids in a comment are replaced by user names in the outgoing notification, resolving to Unknown User when the id does not exist.
- `HIS-R12` user_created on comments and shares cannot be set or changed through the API, and moving a comment to another item or collection revalidates update access on the target.
- `HIS-R13` Login, logout, upload, version_save, revert, comment, run and install are distinct activity actions alongside create, update and delete.
- `HIS-R14` Revision reads are limited so callers only see history for items their permissions already expose.

**Stories:**
- `HIS-UC01` [P1] Item changes leave a complete audit trail (HIS-R01, HIS-R02, HIS-R04, HIS-R13)
  - Given an authenticated user updating an item, when the update completes, then an activity row with their identity and a revision with the delta exist
  - Given a query for old activity, when entries fall outside the retention window, then they are not returned
- `HIS-UC02` [P1] Editor reverts an item to a past revision (HIS-R03)
  - Given a revision storing data, when the editor reverts it, then only fields that differ from current values are written back
  - Given a revision on a field with special hash, when the editor reverts it, then that field is skipped
- `HIS-UC03` [P1] Editor works on a content version and promotes it (HIS-R05, HIS-R06, HIS-R07, HIS-R08, HIS-R09)
  - Given a collection without versioning enabled, when a version is created, then it is rejected
  - Given a version named published, when it is saved, then the reserved key is rejected
  - Given the main item changed since the version save, when the editor promotes, then the promotion fails with a hash mismatch
  - Given a saved version, when the editor promotes it, then the item gets the delta and a normal update activity is recorded
- `HIS-UC04` [P2] Editor mentions a colleague in a comment (HIS-R10, HIS-R11, HIS-R12)
  - Given a comment mentioning a user id, when it is created, then that user receives a notification with the mention rendered as their name
  - Given a comment mentioning an id that does not exist, when it is created, then the notification renders Unknown User

## Non-functional
- `NF01` Every authenticated request resolves to an accountability (user, role, policies, share) that is merged from all attached policies before any query is filtered by permissions.
- `NF02` Permission filters may embed dynamic variables like $CURRENT_USER resolved per request against the requester's data.
- `NF03` Passwords are argon2-hashed and signed URLs, share links and invite/reset tokens are JWTs signed with the project secret, carrying a scope claim that is always verified.
- `NF04` Schema mutations (collections, fields) are admin-only and invalid payloads are rejected before any table or metadata change is applied.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream directus/directus at commit 0fc20813d2216314f7b31b17cbce16c970aa665b on branch main, licensed MSCL-1.0-GPL.
- `A02` The legacy webhooks collection was removed upstream; outgoing delivery is covered through flows.
- `A03` License-seat entitlements (flows count, custom permission rules, user limits) are recorded only where the code visibly enforces them.

## Constraints
- **team**: na: upstream open-source project (directus/directus); no single delivery team
- **deadline**: na: upstream open-source project; no fixed deadline
- **budget_monthly**: na: self-hosted open-source software; operators fund their own infra
- **infra_allowed**: ['node.js 20+ runtime', 'supported SQL database (postgresql, mysql, sqlite, oracle, mssql, cockroachdb)', 'redis-compatible cache and job queue', 's3-compatible object storage']
- **infra_forbidden**: []

## Technical plan
- **backend**: Node.js 20+ / TypeScript monorepo; Express API in api/ with service layer and Knex query builder
- **database**: SQL via Knex; PostgreSQL as reference dialect (also MySQL, SQLite, Oracle, MSSQL, CockroachDB)
- **cache_queue**: Redis-compatible store for cache and Bull job queues
- **storage**: Pluggable storage drivers; local disk default, S3-compatible for production
- **admin_ui**: Vue 3 SPA (out of spec scope; API-first design)
- `D01` Single Node API over Knex introspecting arbitrary SQL schemas instead of per-dialect ORM models
  - because: Directus must support 6+ SQL dialects; runtime schema introspection keeps one code path (NF04 validates schema mutations before apply)
  - rejected: Per-database ORM mappings and a schema-per-tenant service split
  - accepted_loss: Query builder instead of type-safe ORM; raw SQL escapes possible
  - revisit_when: A supported dialect needs features Knex cannot express
- `D02` Flows engine interprets stored operation JSON (request, webhook, schedule triggers) rather than user-supplied scripts
  - because: Operations are data, so flows stay auditable, serializable and safe to store (FLW rules)
  - rejected: Sandboxed arbitrary code execution per flow
  - accepted_loss: Flows cannot express arbitrary logic; complex steps need extensions
  - revisit_when: Extensions marketplace demands a richer step runtime
- `D03` Pluggable storage drivers with local-disk default and an S3-compatible driver for scale
  - because: Files can be large binaries; keeping bytes out of the SQL database preserves backup size and DB performance (FIL rules)
  - rejected: Storing all files as blobs in the primary database
  - accepted_loss: Operators must configure and secure external storage separately
  - revisit_when: A deployment targets fully self-contained single-node installs

## Data model
- **Collection**: collection, icon, note, color, singleton, hidden, translations, accountability, group, sort_field, versioning
  - collection -> Field (one-to-many)
  - many_collection -> Relation (one-to-many)
- **Field**: collection, field, type, special, required, readonly, hidden, note, sort, group, validation, conditions, display, interface, options
  - collection -> Collection (many-to-one)
- **Relation**: many_collection, many_field, one_collection, one_field, junction_collection, sort_field, one_allowed_collections
  - junction_collection -> Collection (many-to-many)
- **Item**: primary_key, fields, user_created, date_created, user_updated, date_updated
  - user_created -> User (many-to-one)
- **Query**: fields, filter, search, sort, limit, offset, page, deep, alias, version, meta, aggregate
- **User**: id, email, password, first_name, last_name, status, role, provider, external_identifier, tfa_secret, token
  - role -> Role (many-to-one)
  - user -> Access (one-to-many)
- **Role**: id, name, icon, description, parent
  - parent -> Role (many-to-one)
  - role -> Access (one-to-many)
- **Policy**: id, name, icon, ip_access, enforce_tfa, admin_access, app_access
  - policy -> Permission (one-to-many)
- **Permission**: id, policy, collection, action, permissions, validation, presets, fields, limit
  - policy -> Policy (many-to-one)
  - collection -> Collection (many-to-one)
- **Access**: id, role, user, policy, sort
  - user -> User (many-to-one)
  - role -> Role (many-to-one)
  - policy -> Policy (many-to-one)
- **File**: id, storage, filename_disk, filename_download, title, type, folder, uploaded_by, uploaded_on, modified_on, filesize, width, height, duration, embed, description, location, tags, metadata, focal_point_x, focal_point_y, tus_id, tus_data
  - folder -> Folder (many-to-one)
  - uploaded_by -> User (many-to-one)
- **Folder**: id, name, parent
  - parent -> Folder (many-to-one)
- **Share**: id, name, collection, item, role, password, user_created, date_start, date_end, times_used, max_uses
  - collection -> Collection (many-to-one)
  - user_created -> User (many-to-one)
- **Flow**: id, name, icon, color, description, status, trigger, options, operation, accountability, folder
  - flow -> Operation (one-to-many)
  - folder -> Folder (many-to-one)
- **Operation**: id, name, key, type, position_x, position_y, options, resolve, reject, flow
  - flow -> Flow (many-to-one)
- **Activity**: id, action, user, timestamp, ip, user_agent, origin, collection, item, comment
  - user -> User (many-to-one)
- **Revision**: id, activity, collection, item, data, delta, parent
  - activity -> Activity (many-to-one)
- **Version**: id, key, name, collection, item, hash, delta, user_created, date_created
  - user_created -> User (many-to-one)
- **Comment**: id, collection, item, comment, user_created, date_created
  - user_created -> User (many-to-one)

## Contracts
- Contract `rest_api` [http] items -> access (ITM-R01, ITM-R02, ACC-R03, ACC-R05)
  - idempotency: GET reads are side-effect free; PATCH/PUT upsert by primary key; POST creates new items
  - on_failure: na: synchronous request/response
- Contract `flow_webhook_delivery` [http] flows -> webhook endpoints (FLW-R01, FLW-R05, FLW-R07)
  - idempotency: flow operation runs once per trigger event; webhook body carries the flow event payload
- Contract `file_upload_tus` [http] files -> tus clients (FIL-R01, FIL-R03)
  - idempotency: tus resumable upload keyed by tus_id; chunk writes are idempotent
- Contract `scheduled_flows` [job] flows -> task scheduler (FLW-R03, FLW-R04, HIS-R01)
  - idempotency: schedule trigger fires once per configured cron slot
  - on_failure: failed run is logged to Activity and retried by the job queue

---
Gate status: OK
