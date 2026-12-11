# Spec (generated; do not edit)

**Open-source headless CMS framework where developers model collections, globals, access policies and hooks, and expose documents over REST, GraphQL and local APIs.**  (size M)

**Users:** developer: Engineer who declares collections, globals, fields, access policies and hooks in the Payload config; admin: Authenticated back-office user of an auth collection who manages content through admin or API; api_client: External integration calling the REST, GraphQL or local API, optionally with an API key; anonymous: Unauthenticated request evaluated by access functions

**Scope:** collection and global schema modeling with typed fields, validation, localization and indexes; document CRUD with drafts, versions, publishing, unpublishing, trash and scheduled publishing; access control per operation and per field, including Where-constraint results and overrideAccess; auth collections: login with lockout, email verification, password reset, unlock, JWT sessions and API keys; upload collections: file storage, mime restrictions, image sizes and focal point; collection, field and global lifecycle hooks around every operation

**Out of scope:** admin panel React UI, Live Preview and rich text editor internals; plugin internals (stripe, ecommerce, seo, search, form-builder, nested-docs, redirects, import-export, cloud storage adapters, multi-tenant); GraphQL schema generation specifics and db adapter SQL details; email provider implementations and email template administration; jobs/queues/workflow scheduler internals beyond the scheduled-publish task; telemetry, MCP server and AI features

## collections (COL) - Declarative schema model of collections and globals, their field types, validation rules, storage naming and versioning options.
- **CollectionDef**: slug, fields, auth, upload, versions, trash, hooks, access, dbName, admin
- **FieldDef**: name, type, required, unique, defaultValue, localized, validate, index, access, hooks
- **GlobalDef**: slug, fields, versions, access, hooks
- `COL-R01` Every collection and global requires a unique slug and a non-empty fields list; field names cannot contain dots.
- `COL-R02` Data field types are exactly text, textarea, number, checkbox, select, radio, date, email, richText, relationship, upload, array, blocks, group, point, json, code, slug and join; ui, row, collapsible, tabs and tab are layout-only and hold no value.
- `COL-R03` Fields flagged localized store one value per configured locale; fields support required, unique, defaultValue, custom validate functions and index flags.
- `COL-R04` Relationship fields reference existing collection slugs and may be to-many; upload fields reference collections configured with upload.
- `COL-R05` auth true marks a collection as an auth collection adding login and credential fields; upload true marks it as a file collection; versions enables version storage and drafts enables draft/publish with autosaveInterval defaulting to 2000 ms and optional maxVersions.
- `COL-R06` Globals are singleton config types sharing the field model but holding exactly one document per slug, with their own access and versions options.
- `COL-R07` trash true enables soft delete on the collection storing a deletedAt timestamp; without it deletes are permanent.
- `COL-R08` dbName overrides the physical table or storage collection name; changing it on existing data requires a manual migration.
- `COL-R09` Compound indexes declared in config are sanitized and applied to the database adapter.
- `COL-R10` defaultPopulate and per-request select/depth control which relationship and upload fields are populated by default.
- `COL-R11` A join field is virtual, computed by querying the target collection, and is never stored on the document.
- `COL-R12` Collections may register custom endpoints and a custom ID type; the database adapter supplies id, createdAt and updatedAt system fields.
- `COL-R13` useAsTitle, useAsThumbnail, defaultSort and admin options only affect admin presentation and do not change stored data.
- `COL-R14` Field-level access functions (create, read, update, validate) can independently allow or deny each operation per field, falling back to update access for validate when omitted.

**Stories:**
- `COL-UC01` [P1] Developer defines a collection with typed fields and validation (COL-R01, COL-R02, COL-R03)
  - Given a collection config with slug posts and fields title (text, required) and tags (array), when Payload sanitizes the config, then the collection is registered
  - Given a field name containing a dot, when the config is sanitized, then an invalid field name error is raised
  - Given a field of type ui, when documents are written, then it contributes no stored value
- `COL-UC02` [P1] Developer enables drafts and versioning on a collection (COL-R05)
  - Given versions.drafts enabled, when autosaveInterval is omitted, then it defaults to 2000 ms
  - Given maxVersions set to 10, when an eleventh version is saved, then the oldest version is pruned
- `COL-UC03` [P2] Developer models a global singleton for site settings (COL-R06)
  - Given a global config with slug settings, when read and update operations run, then a single shared document is returned and mutated
- `COL-UC04` [P2] Developer marks a collection as auth or upload (COL-R05, COL-R07)
  - Given upload true on a collection, when documents are created, then file metadata fields are managed by the upload pipeline
  - Given trash true on a collection, when a document is deleted, then deletedAt is set instead of removing the row

## documents (DOC) - Document lifecycle for collections and globals covering CRUD, drafts, versions, publishing, trash, scheduled publishing and list queries.
- **Document**: id, createdAt, updatedAt, _status, deletedAt, data
- **Version**: id, parent, version, latest, autosave, updatedAt
- **ScheduledPublishJob**: doc, global, locale, user
- States Document: draft -> published -> draft; any -> trashed -> restored | permanently_deleted
- States Version: saved -> superseded -> pruned
- States ScheduledPublishJob: scheduled -> executed | cancelled
- `DOC-R01` Creating with the draft argument or draft query parameter true saves _status draft when the collection has drafts enabled; otherwise the document is saved as published.
- `DOC-R02` Updating with draft true writes a draft version without changing the published state; publishing sets _status published and unpublishing sets it back to draft.
- `DOC-R03` Read operations accept a draft flag that returns the latest saved version content in place of the published document when one exists.
- `DOC-R04` Every create, update, publish and restore writes a Version row capturing the full document; autosave writes versions flagged autosave from the client at the configured autosaveInterval.
- `DOC-R05` When versions.drafts.maxVersions is set, saving a version prunes older versions beyond that count.
- `DOC-R06` restoreVersion copies the content of an existing version into a new save, producing a new current version rather than mutating history.
- `DOC-R07` find operations default to pagination enabled with limit 10; limit 0 disables pagination, and where, sort, select, depth, locale and page parameters refine the query.
- `DOC-R08` Collections with trash enabled soft-delete by setting deletedAt; default reads exclude trashed documents and the trash parameter includes or restores them.
- `DOC-R09` Bulk update and delete operations accept a where constraint and apply to every matching document.
- `DOC-R10` When localization is enabled with per-locale status, each locale carries its own _status and publishAllLocales controls whether all locales publish together.
- `DOC-R11` Entities with versions.drafts.schedulePublish get a scheduled-publish queue job that flips _status at the scheduled time; jobs missing the scheduling user identity fail closed.
- `DOC-R12` depth controls how many levels of relationship and upload fields are populated; join fields are resolved by query, not stored.
- `DOC-R13` The docAccess operation evaluates the current user's access functions and returns which CRUD and version operations are permitted on a document.
- `DOC-R14` Globals share the same draft, version and publish semantics as collections but operate on their single stored document.
- `DOC-R15` Collections may declare a custom ID type; the database adapter still provides id, createdAt and updatedAt system fields.

**Stories:**
- `DOC-UC01` [P1] Admin drafts and publishes a document on a drafts-enabled collection (DOC-R01, DOC-R02, DOC-R04)
  - Given a drafts-enabled collection, when a document is created with draft true, then _status is draft and a version row is written
  - Given a draft document, when it is updated with draft false, then _status becomes published and a new version is written
  - Given a published document, when it is updated with draft true, then the published version remains while a newer draft version exists
- `DOC-UC02` [P1] API client lists documents with filters and pagination (DOC-R07, DOC-R12)
  - Given 25 documents, when find runs without parameters, then page 1 returns 10 documents with pagination metadata
  - Given limit 0, when find runs, then all matching documents return unpaginated
  - Given a where constraint on a text field, when find runs, then only matching documents return
- `DOC-UC03` [P1] Admin restores a document to an older version (DOC-R06, DOC-R05)
  - Given three saved versions, when the first is restored, then the document content matches it and a new version is appended
  - Given maxVersions 2 and three versions, when another version saves, then the oldest is pruned
- `DOC-UC04` [P2] Admin schedules a document for future publication (DOC-R11)
  - Given schedulePublish enabled, when a publish is scheduled, then a queue job flips _status at the scheduled time
  - Given a legacy scheduled job without user identity, when it runs, then it fails closed instead of publishing anonymously
- `DOC-UC05` [P2] Admin trashes and restores documents on a trash-enabled collection (DOC-R08)
  - Given a trash-enabled collection, when a document is deleted, then deletedAt is set and default finds exclude it
  - Given a trashed document, when trash true is passed, then the document is visible and can be restored

## access (ACC) - Declarative access control evaluated per operation on collections, globals and fields, returning allow, deny or a query constraint.
- **AccessPolicy**: operation, scope, result
- **FieldAccess**: field, operation, result
- `ACC-R01` Every collection and global can declare an access function per operation (create, read, update, delete, readVersions, validate, unlock, admin) that receives the request and may be async.
- `ACC-R02` An access function returning false rejects the operation with Forbidden; returning true allows it; returning a Where object restricts the operation to matching documents.
- `ACC-R03` When no access function is declared for an operation, the request must carry an authenticated user or the operation is rejected with Forbidden.
- `ACC-R04` overrideAccess true bypasses every access check and is only honored in server-side code; it must never be set on behalf of an end user.
- `ACC-R05` Read, update and delete access constraints are merged into the database where clause so unauthorized documents are filtered out of queries and bulk operations.
- `ACC-R06` Field-level access functions independently control create, read and update per field; a denied field is stripped from output or rejected from input without failing the whole document.
- `ACC-R07` The docAccess operation returns, for the current user, the set of permitted operations on a specific document.
- `ACC-R08` Auth collections expose unlock access only when maxLoginAttempts is configured, and validate access falls back to update access when omitted.
- `ACC-R09` Permission introspection aggregates every collection and global operation into a permissions object the admin panel uses to render or hide actions.
- `ACC-R10` Access functions run after authentication strategies resolve req.user and receive req with locale, depth and query context.
- `ACC-R11` Draft-version reads are subject to read access on the versions table in addition to document read access.

**Stories:**
- `ACC-UC01` [P1] Developer restricts a collection to its author (ACC-R02, ACC-R05)
  - Given an access read function returning where author equals req.user.id, when another user lists documents, then only their own documents return
  - Given the same policy, when another user updates a foreign document by id, then the operation is rejected or matches nothing
- `ACC-UC02` [P1] Anonymous visitor is denied writes on a protected collection (ACC-R03)
  - Given no access function and no authenticated user, when create is called, then Forbidden is raised
  - Given an authenticated user and no access function, when create is called, then the operation proceeds
- `ACC-UC03` [P2] Admin hides a sensitive field from non-privileged users (ACC-R06)
  - Given a field with read access returning false for a role, when that role reads the document, then the field is absent from the response
  - Given the same field with update access false, when that role writes it, then the value is ignored or rejected
- `ACC-UC04` [P2] API client inspects allowed operations before acting (ACC-R07, ACC-R09)
  - Given a user without delete permission, when docAccess runs on a document, then delete is absent from the result

## users (USR) - Auth collections and authentication operations covering login lockout, email verification, password reset, sessions, API keys and first-user bootstrap.
- **AuthUser**: id, email, username, hash, salt, loginAttempts, lockUntil, _verified, apiKeyIndex, sessions
- **PasswordResetToken**: user, token, expiration
- **ApiKey**: user, index, last4
- States AuthUser: unverified -> verified; unlocked -> locked -> unlocked
- States PasswordResetToken: issued -> consumed | expired
- States ApiKey: active -> revoked
- `USR-R01` auth collections authenticate by email or username plus password; disableLocalStrategy turns off password login entirely.
- `USR-R02` A failed password increments loginAttempts; reaching maxLoginAttempts sets lockUntil to now plus lockTime, and login while locked is rejected with a locked error.
- `USR-R03` An expired lockUntil restarts loginAttempts at 1 on the next failure, and a successful login resets loginAttempts and lockUntil.
- `USR-R04` With verify enabled, login and API-key authentication require _verified true; unverified users get an unverified-email error and a verification email flow confirms the address.
- `USR-R05` forgotPassword issues a single-use reset token with expiration; resetPassword validates it, stores a new salt plus hash, clears lockUntil and loginAttempts, consumes the token and revokes all sessions when sessions are enabled.
- `USR-R06` Login issues a JWT containing a session id; logout revokes that session, and refreshTokens optionally issues a refresh token tradeable after expiry.
- `USR-R07` useApiKey generates an API key stored only as an HMAC-SHA256 index plus last four characters; the Authorization header format is "<collection> API-Key <key>".
- `USR-R08` registerFirstUser creates the initial admin user only while no user exists in the admin collection; afterwards first-user registration is closed.
- `USR-R09` Passwords are hashed with configurable iterations (passwordHashIterations); on login a stale hash is opportunistically rehashed without failing the request.
- `USR-R10` The unlock operation clears lockUntil and loginAttempts and is gated by the collection unlock access function, exposed only when maxLoginAttempts is configured.
- `USR-R11` The me operation returns the authenticated user processed through the collection read pipeline including field access and hooks.
- `USR-R12` Username support is optional per auth collection; when enabled users may log in with either username or email.

**Stories:**
- `USR-UC01` [P1] Admin signs in with email and password (USR-R01, USR-R06)
  - Given valid credentials, when login runs, then a JWT with a session id is returned and loginAttempts reset
  - Given a locked account, when login runs, then a locked error is raised before password verification
- `USR-UC02` [P1] Anonymous user recovers a forgotten password (USR-R05)
  - Given a valid reset token, when resetPassword runs, then the password changes, the token is consumed and sessions are revoked
  - Given an expired or reused token, when resetPassword runs, then it is rejected
- `USR-UC03` [P1] API client authenticates with an API key (USR-R07, USR-R04)
  - Given a valid API key on a verified collection, when the key belongs to a verified user, then the request authenticates
  - Given the same key on an unverified user, when the request runs, then authentication fails
- `USR-UC04` [P2] Admin unlocks a brute-forced account (USR-R10, USR-R02)
  - Given a user at maxLoginAttempts, when unlock runs with permission, then lockUntil and loginAttempts clear and login succeeds again

## uploads (MED) - Upload collections that store files with metadata, mime restrictions, generated sizes, focal point cropping and protected file access.
- **MediaFile**: id, filename, mimeType, filesize, width, height, url, focalX, focalY, sizes, doc
- `MED-R01` A collection with upload enabled stores files and exposes managed metadata fields including filename, mimeType, filesize, width, height, url, focalX, focalY and generated sizes.
- `MED-R02` Upload config mimeTypes acts as an allowlist; when set, files whose detected mime type is not listed are rejected.
- `MED-R03` Executable, script, html and other dangerous file types are always rejected by the built-in restriction list even when a mimeTypes allowlist is configured.
- `MED-R04` File content is verified by probing the real mime type from bytes, not trusting the client filename or extension; SVG, XML, PDF and ISO base media files get dedicated inspection.
- `MED-R05` imageSizes config generates resized variants stored alongside the original; the focal point (focalX, focalY) controls crop positioning.
- `MED-R06` Creating an upload document without a file is rejected unless the collection is saved as draft or filesRequiredOnCreate is false.
- `MED-R07` Static file URLs are served under the configured staticURL and file access checks reuse the collection read access with an isReadingStaticFile flag.
- `MED-R08` Deleting an upload document removes the stored file and its generated variants from storage.
- `MED-R09` Filenames are sanitized before storage and duplicate filenames within a collection are resolved deterministically.
- `MED-R10` Uploads may come from multipart requests, URL fetches or base64 data, all converging on the same file pipeline.

**Stories:**
- `MED-UC01` [P1] Admin uploads an image with generated sizes (MED-R01, MED-R05)
  - Given an upload collection with imageSizes, when a JPEG is uploaded, then the document stores url, sizes and focal point fields
  - Given a focal point set, when a size is generated, then the crop centers on that point
- `MED-UC02` [P1] System rejects a disallowed file type (MED-R02, MED-R03, MED-R04)
  - Given mimeTypes allowing only images, when an executable is uploaded, then it is rejected by both allowlist and blocklist
  - Given a file renamed to .png but containing a script, when uploaded, then content probing rejects it
- `MED-UC03` [P2] Anonymous visitor requests a protected file (MED-R07)
  - Given read access restricted to authenticated users, when an anonymous request fetches the file URL, then access is denied

## hooks (HOK) - Server-side lifecycle hooks on collections, globals and fields that run around every operation and can mutate data or short-circuit results.
- **HookDef**: event, scope, handler
- `HOK-R01` Collection hooks wrap each operation in a fixed order: beforeOperation, beforeValidate, beforeChange, afterChange, beforeRead, afterRead and afterOperation; delete flows use beforeDelete and afterDelete.
- `HOK-R02` beforeValidate and beforeChange hooks may mutate the incoming data before validation and persistence; afterChange and afterRead hooks may transform the returned document.
- `HOK-R03` An afterOperation hook may return a value to short-circuit the operation result, and afterError hooks run when an operation throws.
- `HOK-R04` Field-level hooks (beforeValidate, beforeChange, afterChange, afterRead, beforeDuplicate) run per field inside the collection or global hook pipeline.
- `HOK-R05` Auth collections add login-scoped hooks beforeLogin, afterLogin, afterLogout, afterForgotPassword, afterMe and afterRefresh that only wrap their matching operations.
- `HOK-R06` The me and refresh collection hooks can return early to skip the default operation logic entirely.
- `HOK-R07` Hooks receive the request with user, locale, depth and context, may be async, and run identically for local API, REST and GraphQL entry points.
- `HOK-R08` Globals support the same non-auth hook set as collections, applied to their single document.
- `HOK-R09` beforeDuplicate runs when duplicating a document and may return null so the field falls back to its defaultValue.

**Stories:**
- `HOK-UC01` [P1] Developer normalizes data before validation (HOK-R01, HOK-R02)
  - Given a beforeChange hook uppercasing a title, when a document is created, then the stored title is uppercased
  - Given a beforeValidate hook rejecting empty slugs, when validation runs, then the error surfaces as a validation error
- `HOK-UC02` [P1] Developer short-circuits an operation in afterOperation (HOK-R03)
  - Given an afterOperation hook returning a cached result, when the operation completes, then the hook result replaces the default response
- `HOK-UC03` [P2] Developer hooks auth events (HOK-R05, HOK-R06)
  - Given an afterLogin hook recording the session, when login succeeds, then the hook runs with the authenticated user
  - Given a me hook returning early, when me is called, then default logic is skipped

## Non-functional
- `NF01` REST, GraphQL and Local API entry points execute the same collection and global operations, so validation, access checks and hooks cannot diverge between transports.
- `NF02` Passwords are stored only as salt plus iterated hash and API keys only as an HMAC index plus last four characters; plaintext secrets are never persisted.
- `NF03` Multi-step writes run inside a transaction that commits or rolls back as a whole.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream payloadcms/payload at commit 59317e9f9bffac2882402da12d6f71aff99c4cd2 on the main branch.
- `A02` Coverage is partial and limited to the stated focus; plugin-provided features are excluded.
- `A03` The admin actor abstracts any authenticated user of the configured admin auth collection; exact role names are project-defined.

## Constraints
- **team**: na: upstream open-source framework (MIT); adopters define their own team
- **deadline**: na: framework releases follow the upstream schedule; adopters pin versions
- **budget_monthly**: na: runs inside the adopter's Node.js app; infra cost is theirs
- **infra_allowed**: ['Node.js/TypeScript host app (Next.js or custom)', 'REST, GraphQL and local API transports', 'MongoDB via mongoose or SQL via Drizzle (Postgres, SQLite, D1)', 'database-backed jobs queue with scheduled tasks', 'local filesystem or S3-compatible storage adapters', 'admin UI hosted by the adopter']
- **infra_forbidden**: ['Kubernetes orchestration', 'Kafka event streaming', 'microservices decomposition', 'service mesh']

## Technical plan
- **runtime**: Node.js / TypeScript inside the host application
- **api**: REST, GraphQL and local API over one operation pipeline
- **database**: adapter pattern: mongoose (MongoDB) or Drizzle (Postgres, SQLite, D1)
- **storage**: local filesystem or S3-compatible via storage adapters
- **jobs**: database-backed jobs queue with scheduled tasks
- **auth**: per-collection auth config: JWT sessions, API keys, strategies
- `D01` Run every transport (REST, GraphQL, local) through one collection operation pipeline
  - because: NF01 requires validation, access checks and hooks to behave identically across entry points
  - rejected: separate per-transport implementations
  - accepted_loss: every operation pays the full pipeline cost even for trusted local calls (mitigated by overrideAccess)
  - revisit_when: a transport needs divergent semantics upstream
- `D02` Store versions as full-document snapshots and drafts as _status on the version
  - because: DOC-R04 and DOC-R05 capture complete history so restoreVersion needs no diff replay
  - rejected: a change-log model storing only deltas
  - accepted_loss: storage grows linearly with versions; maxVersions pruning bounds it
  - revisit_when: version storage cost forces a diff format
- `D03` Keep db and storage behind pluggable adapters so core stays storage-agnostic
  - because: the db-mongodb, db-postgres, db-sqlite, db-d1-sqlite and plugin-cloud-storage packages prove the adapter boundary upstream
  - rejected: a single hardcoded database and filesystem
  - accepted_loss: adapter feature gaps (transactions, indexes, mime probing) must be reimplemented per backend
  - revisit_when: a required feature cannot be expressed in one adapter

## Data model
- **AccessPolicy**: operation, scope, result
  - scope -> CollectionDef (many-to-one)
- **FieldAccess**: field, operation, result
  - field -> FieldDef (many-to-one)
- **CollectionDef**: slug, fields, auth, upload, versions, trash, hooks, access, dbName, admin
  - fields -> FieldDef (one-to-many)
  - hooks -> HookDef (one-to-many)
  - access -> AccessPolicy (one-to-many)
- **FieldDef**: name, type, required, unique, defaultValue, localized, validate, index, access, hooks
- **GlobalDef**: slug, fields, versions, access, hooks
  - fields -> FieldDef (one-to-many)
  - hooks -> HookDef (one-to-many)
- **Document**: id, createdAt, updatedAt, _status, deletedAt, data
  - Document -> Version (one-to-many)
- **Version**: id, parent, version, latest, autosave, updatedAt
  - parent -> Document (many-to-one)
- **ScheduledPublishJob**: doc, global, locale, user
  - doc -> Document (many-to-one)
  - global -> GlobalDef (many-to-one)
- **HookDef**: event, scope, handler
  - scope -> CollectionDef (many-to-one)
- **MediaFile**: id, filename, mimeType, filesize, width, height, url, focalX, focalY, sizes, doc
  - doc -> Document (many-to-one)
- **AuthUser**: id, email, username, hash, salt, loginAttempts, lockUntil, _verified, apiKeyIndex, sessions
- **PasswordResetToken**: user, token, expiration
  - user -> AuthUser (many-to-one)
- **ApiKey**: user, index, last4
  - user -> AuthUser (many-to-one)

## Contracts
- Contract `content-api` [http] collections -> REST/GraphQL clients (COL-R01, COL-R02, COL-R04, DOC-R01, DOC-R02, DOC-R03, DOC-R04, DOC-R07)
  - idempotency: find/create/update keyed by collection slug and id; drafts and versions make writes convergent
- Contract `auth-api` [http] users -> admin users -> api clients (USR-R01, USR-R02, USR-R04, USR-R05, USR-R06, USR-R07, USR-R10, USR-R11)
  - idempotency: login issues a JWT per session; reset tokens are single-use; API keys are HMAC-indexed
- Contract `file-upload-api` [http] uploads -> admin users -> api clients (MED-R01, MED-R02, MED-R04, MED-R05, MED-R07, MED-R08, MED-R10)
  - idempotency: multipart, URL and base64 inputs converge on one pipeline; filename dedupe is deterministic
- Contract `access-enforcement` [http] access -> collections -> documents (ACC-R01, ACC-R02, ACC-R03, ACC-R04, ACC-R05, ACC-R06)
  - idempotency: access functions are pure evaluations; the same request yields the same decision
- Contract `scheduled-publish` [job] documents -> documents (DOC-R11)
  - idempotency: the job flips _status once at the scheduled time; reruns are no-ops after publish
  - on_failure: a failed job retries via the jobs queue; the document stays in draft until published

---
Gate status: OK
