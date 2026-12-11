# Spec (generated; do not edit)

**Headless CMS where developers model content types and back-office editors create, localize, publish and expose documents over generated APIs.**  (size M)

**Users:** super_admin: First admin panel user holding the strapi-super-admin role that bypasses every permission check; admin: Back-office staff member signing into the admin panel, authorized through RBAC roles and conditions; api_client: External integration calling the Content API with a scoped API token; end_user: Registered front-end user of the host application, authenticated with a JWT through a role

**Scope:** content type and component schema modeling (kinds, field types, relations, draft-and-publish and localization flags); document lifecycle with draft and published versions, per-locale variants, relations and bulk publication; admin panel users, roles, field and locale-level permissions and permission conditions; content API tokens, admin tokens, their expiration, permission ceilings and audit; front-end user registration, login, email confirmation, password reset and role assignment; media library files, folders, image formats and provider behavior; webhooks subscribed to content events with per-content-type filters

**Out of scope:** admin panel React UI behavior, previews, releases and review workflows (EE); data transfer/import/export protocol internals beyond transfer token rules; GraphQL plugin resolvers, documentation plugin and custom field implementations; database schema sync internals, migrations ordering and server lifecycle; email provider implementations and email template administration; audit log storage internals, MCP/AI features and cloud/Sentry plugins

## content-model (MOD) - Definition of content types and components (kinds, attribute types, relations, draft-and-publish and localization flags) that the database layer turns into tables.
- **ContentType**: uid, kind, singularName, pluralName, displayName, description, attributes, draftAndPublish, pluginOptions
- **Component**: uid, category, displayName, icon, attributes
- **Field**: name, type, required, unique, private, minLength, maxLength, min, max, default, enum, targetField, component, repeatable, relation, target, mappedBy, inversedBy
- States ContentType: defined -> synced_to_database -> deleted
- States Component: defined -> referenced_by_content_types | deleted
- `MOD-R01` A content type kind is exactly collectionType or singleType, and its uid follows api::name.name, plugin::name.name, strapi::name or admin::name.
- `MOD-R02` Content type names must match /^[A-Za-z][_0-9A-Za-z]*$/, singularName and pluralName must differ from each other, and reserved model names are rejected.
- `MOD-R03` Scalar attribute types are exactly media, string, text, richtext, blocks, json, enumeration, password, email, integer, biginteger, float, decimal, date, time, datetime, timestamp, boolean and relation.
- `MOD-R04` Beyond scalar types an attribute can be uid, component, dynamiczone or a registered customField, and attribute names must match /^[A-Za-z][_0-9A-Za-z]*$/.
- `MOD-R05` An enumeration attribute must declare at least one value, values must be unique, and its default must be one of the declared values.
- `MOD-R06` A uid attribute may only target a field of type string or text.
- `MOD-R07` Collection types may use every relation kind; single types cannot declare manyToOne or manyToMany relations.
- `MOD-R08` Component fields reference an existing component and are either single or repeatable; components may contain components but no relations to themselves.
- `MOD-R09` Enabling draftAndPublish or i18n localization is a schema option flag per content type, applied when the schema syncs on restart.
- `MOD-R10` Editing or deleting a content type rewrites its schema files and the changes only take effect after the server restarts; the builder mutates files, not live tables.
- `MOD-R11` Deleting a content type removes its schema and, on the next sync, its stored data; deleting a component used by a content type is rejected until references are removed.
- `MOD-R12` A field flagged private is kept in the schema but is stripped from sanitized Content API responses.

**Stories:**
- `MOD-UC01` [P1] Admin creates a collection type with fields to expose content (MOD-R01, MOD-R02, MOD-R03, MOD-R10)
  - Given valid names and a kind of collectionType, when the admin saves the content type, then the schema file is written and pending a restart
  - Given a singularName equal to the pluralName, when the admin saves, then validation rejects the content type
  - Given a name starting with a digit, when the admin saves, then validation rejects the invalid name
- `MOD-UC02` [P1] Admin adds an enumeration and a uid field to a content type (MOD-R05, MOD-R06)
  - Given an enumeration with no values, when the admin saves, then validation rejects the field
  - Given an enumeration whose default is not among its values, when the admin saves, then validation rejects it
  - Given a uid field targeting an integer attribute, when the admin saves, then validation rejects the target
- `MOD-UC03` [P2] Admin models a relation on a single type (MOD-R01, MOD-R07)
  - Given a singleType, when the admin adds a manyToMany relation, then validation rejects the relation kind
  - Given a singleType, when the admin adds a oneToOne relation, then the schema accepts it
- `MOD-UC04` [P2] Admin reuses a component inside several content types (MOD-R08, MOD-R11)
  - Given a component still referenced by a content type, when the admin deletes it, then deletion is rejected
  - Given a repeatable component field, when the schema syncs, then entries may hold an ordered list of component instances

## documents (DOC) - Lifecycle of content entries as documents made of draft and published rows per locale, their publication transitions, localization and locales administration.
- **Document**: documentId, locale, publishedAt, firstPublishedAt, createdBy, updatedBy, fields
- **Locale**: id, code, name, isDefault
- States Document: draft -> published -> unpublished | draft_discarded -> deleted
- States Locale: created -> default -> deleted
- `DOC-R01` A document is identified by documentId; draft rows have a null publishedAt and published rows a set publishedAt, and one documentId can own several locale rows of each kind.
- `DOC-R02` Reads default to status draft when status is missing or invalid; the only valid statuses are draft and published, and status is ignored on content types without draft-and-publish.
- `DOC-R03` Create always writes a draft row; passing status published triggers a publish of the new draft right after creation.
- `DOC-R04` publishedAt and firstPublishedAt sent in write payloads are discarded; publish sets publishedAt and firstPublishedAt itself.
- `DOC-R05` Publish replaces the published rows of the requested locales with copies of the drafts, deletes the previous published rows and re-points incoming relations to the new published rows.
- `DOC-R06` Unpublish deletes the published rows of the requested locales and leaves the drafts untouched.
- `DOC-R07` Discard-draft deletes the draft rows of the requested locales and recreates them from the published versions; it is rejected when no requested locale has a published version to restore.
- `DOC-R08` Deleting a document removes both draft and published rows for the requested locales; requesting a draft-only delete is rejected.
- `DOC-R09` Publishing or deleting requires a non-empty documentId; an empty documentId is rejected outright.
- `DOC-R10` Publishing the first published version of a locale inherits non-localized field values from an already published sibling locale instead of copying the draft.
- `DOC-R11` Updating a localized entry copies its non-localized field values to every other locale row in the same draft or published status.
- `DOC-R12` A locale code is unique; the initial locale defaults to en, is stored as the default and the default locale cannot be deleted.
- `DOC-R13` Deleting a locale deletes every localized entry stored under that locale code.
- `DOC-R14` A locale parameter value must match a BCP-47-style pattern of a 2-3 letter language with optional subtags and never exceed 35 characters; unknown or malformed locales are rejected.
- `DOC-R15` When strictRelations is enabled, required media and relation fields are enforced on non-draft writes.

**Stories:**
- `DOC-UC01` [P1] Editor drafts an entry and publishes it (DOC-R01, DOC-R03, DOC-R04, DOC-R05)
  - Given a new entry, when the editor saves it without a status, then a draft row with null publishedAt is created
  - Given a draft, when the editor publishes the document, then a published row copying the draft exists and the draft stays
  - Given a payload setting publishedAt manually, when the editor saves, then the stored publishedAt stays null
- `DOC-UC02` [P1] Editor discards draft changes to restore the published version (DOC-R07)
  - Given a draft diverging from its published version, when the editor discards the draft, then the draft is recreated from the published row
  - Given a document that was never published, when the editor discards the draft, then the request is rejected because nothing can be restored
- `DOC-UC03` [P1] Editor unpublishes or deletes a document (DOC-R06, DOC-R08, DOC-R09)
  - Given a published document, when the editor unpublishes it, then the published row is deleted and the draft remains
  - Given a delete request with status draft, when the editor submits it, then the request is rejected
  - Given a delete request, when it completes, then both draft and published rows are gone
- `DOC-UC04` [P2] Admin manages locales for localized content (DOC-R11, DOC-R12, DOC-R13, DOC-R14)
  - Given a second locale, when the editor updates a shared field in one locale, then sibling locales in the same status receive the same value
  - Given the default locale, when the admin tries to delete it, then the request is rejected
  - Given a locale with entries, when the admin deletes the locale, then every entry under that code is deleted
- `DOC-UC05` [P2] Editor publishes a new locale for the first time (DOC-R10)
  - Given a published English row and an unpublished French draft sharing fields, when the editor publishes French, then French inherits the shared fields from the published English row

## access (ACC) - Admin panel accounts, RBAC roles with field and locale-scoped permissions and conditions, and the API, admin and transfer tokens that authenticate programmatic access.
- **AdminUser**: id, email, firstname, lastname, password, isActive, registrationToken, roles
- **Role**: id, name, code, description
- **Permission**: id, action, subject, fields, locales, conditions, role, apiToken
- **ApiToken**: id, kind, name, type, accessKey, lifespan, expiresAt, lastUsedAt, permissions, adminUserOwner
- States AdminUser: invited -> active -> deactivated | deleted
- States ApiToken: created -> in_use -> expired | regenerated -> revoked
- States Role: created -> assigned_to_users -> deletable_when_empty | deleted
- `ACC-R01` When no admin role exists, bootstrap seeds Super Admin, Editor and Author roles and assigns Super Admin to every existing admin user.
- `ACC-R02` A user holding the super admin role bypasses every permission check.
- `ACC-R03` Role names are unique, role codes cannot be updated, and built-in role codes are strapi-super-admin, strapi-editor and strapi-author.
- `ACC-R04` The super admin role can never be deleted, and a role can only be deleted while no user is assigned to it.
- `ACC-R05` At least one active user with the super admin role must always remain; removing that role from or deactivating or deleting the last super admin is rejected.
- `ACC-R06` Admin user emails are normalized to lowercase and must be unique; inviting a user creates an inactive account with a registration token that is cleared on first registration.
- `ACC-R07` An admin password must be at least 8 characters, at most 72 bytes, and contain a lowercase letter, an uppercase letter and a digit; passwords are stored bcrypt-hashed.
- `ACC-R08` A permission grants an action on a subject optionally narrowed by fields, locales and conditions; built-in conditions are is-creator (createdBy equals the user) and has-same-role-as-creator.
- `ACC-R09` Granting admin permissions to a role or token is capped by the requester's own permissions; a non-super-admin cannot grant permissions it does not hold, and conditions are inherited, never taken from the request.
- `ACC-R10` API tokens have a kind of content-api or admin; content-api tokens have a type of read-only, full-access or custom, and only custom tokens carry a permission list that must contain valid registered actions.
- `ACC-R11` A read-only token may only call routes whose scope ends in find or findOne, a full-access token calls any route, and a custom token calls only routes whose every scope is granted by its permissions.
- `ACC-R12` Token lifespan must be unlimited or exactly 7, 30 or 90 days; expiresAt is lifespan added to creation time, and an expired token authenticates as Unauthorized.
- `ACC-R13` A token secret is a 256-hex random key stored only as an HMAC-SHA512 hash plus an encrypted copy; the plaintext is returned once at creation or regeneration and never in list or get responses.
- `ACC-R14` Admin-kind tokens belong to an admin user owner, cannot carry legacy type or content-api permissions, and their permissions are reconciled down when the owner loses permissions.
- `ACC-R15` lastUsedAt on a token is refreshed at most once per hour of use.

**Stories:**
- `ACC-UC01` [P1] Super admin invites an admin user who activates and is protected by the last-super-admin rule (ACC-R05, ACC-R06, ACC-R07)
  - Given an invitation, when the admin creates it, then the user exists with isActive false and a registration token
  - Given a weak password like abc123, when the invitee registers, then validation rejects it
  - Given the only super admin, when an admin tries to deactivate or delete that user, then the request is rejected
- `ACC-UC02` [P1] Admin manages roles and their permissions (ACC-R02, ACC-R03, ACC-R04, ACC-R08, ACC-R09)
  - Given a role name already in use, when the admin saves the role, then the request is rejected
  - Given a role still assigned to a user, when the admin deletes it, then deletion is rejected
  - Given a non-super-admin granting a permission it does not hold, when it saves, then the grant is rejected
  - Given an is-creator condition on a permission, when a non-creator calls the action, then access is denied
- `ACC-UC03` [P1] Admin issues a content-api token with a scoped type (ACC-R10, ACC-R11, ACC-R12, ACC-R13)
  - Given a custom token, when the admin omits permissions, then creation is rejected
  - Given a read-only token, when it calls a mutating route, then access is denied
  - Given a lifespan of 10 days, when the admin creates the token, then validation rejects the lifespan
  - Given a created token, when it is listed afterwards, then the access key is absent from the response
- `ACC-UC04` [P2] Admin token follows its owner ceiling (ACC-R14)
  - Given an admin token whose owner loses a permission, when the token is reconciled, then that permission is removed from the token
  - Given a request authenticated by an admin token granting more than it holds, when it saves, then the grant is rejected

## users (USR) - Front-end user accounts managed by the users-permissions plugin — registration, JWT login, email confirmation, password reset and role-based route permissions.
- **EndUser**: id, username, email, password, provider, confirmed, blocked, confirmationToken, resetPasswordToken, role
- **UserRole**: id, name, type, description, permissions, users
- **UPSettings**: unique_email, allow_register, email_confirmation, email_reset_password, email_confirmation_redirection, default_role
- States EndUser: registered -> confirmed -> blocked | deleted
- States UserRole: seeded -> customized -> deleted_users_moved_to_public
- `USR-R01` Registration is rejected when the allow_register setting is off, and the request body may only contain username, email, password plus the configured register.allowedFields.
- `USR-R02` Emails are stored lowercase; an email or username matching an existing account of the same provider is rejected, and when unique_email is on the same check spans every provider.
- `USR-R03` A new user is assigned the role matching the default_role setting (authenticated by default) and is created confirmed unless email_confirmation is on.
- `USR-R04` When email_confirmation is on, registration sends a confirmation email with a 40-hex token and returns no JWT; visiting the link confirms the user, clears the token and issues a JWT or redirects.
- `USR-R05` Login accepts an identifier matching email (lowercase) or username plus a password; a missing password, wrong password, unconfirmed account when confirmation is required, or a blocked user are all rejected.
- `USR-R06` The public and authenticated roles are seeded at bootstrap; the public role cannot be deleted and deleting any other role moves its users to the public role.
- `USR-R07` Role permission rows are keyed as type.controller.action; only enabled actions are stored per role and they gate content-API routes.
- `USR-R08` Forgot-password always answers ok even for unknown or blocked emails; for a real user it stores a 128-hex resetPasswordToken before sending the email so an admin can still build the link if sending fails.
- `USR-R09` Reset-password requires code, password and passwordConfirmation; a valid code clears resetPasswordToken, sets the new password and issues a JWT.
- `USR-R10` Change-password requires authentication, validates the current password and rejects a new password equal to the current one.
- `USR-R11` Send-email-confirmation returns sent true for unknown emails, rejects already-confirmed users and rejects blocked users.
- `USR-R12` Disabling a provider in settings rejects any login attempt through that provider.
- `USR-R13` Password fields of a user are bcrypt-hashed by the document service and are never returned by the sanitized user responses.
- `USR-R14` When jwtManagement is refresh, login and register return a refreshToken plus a short-lived JWT bound to a device id.

**Stories:**
- `USR-UC01` [P1] Visitor registers and gets a usable account (USR-R01, USR-R02, USR-R03, USR-R04)
  - Given default settings, when a visitor registers with a unique email, then the user is created confirmed with the authenticated role and a JWT is returned
  - Given email_confirmation on, when a visitor registers, then a confirmation email is sent and no JWT is returned
  - Given an email already used by a local account, when a visitor registers with it, then the request is rejected
  - Given allow_register off, when a visitor registers, then the request is rejected
- `USR-UC02` [P1] User logs in or is rejected (USR-R05)
  - Given a confirmed unblocked local user, when it logs in with the right identifier and password, then a JWT is returned
  - Given a user registered while email_confirmation is on and never confirmed, when it logs in, then the request is rejected
  - Given a blocked user, when it logs in, then the request is rejected
- `USR-UC03` [P1] User resets a forgotten password (USR-R08, USR-R09)
  - Given an unknown email, when forgot-password is called, then the response is ok with nothing sent
  - Given a valid reset code and matching confirmation, when reset-password is called, then the password is updated and a JWT returned
  - Given a used reset code, when reset-password is called again, then the request is rejected
- `USR-UC04` [P2] Admin manages front-end roles (USR-R06, USR-R07)
  - Given the public role, when the admin deletes it, then the request is rejected
  - Given a role with users, when the admin deletes it, then those users are moved to the public role
- `USR-UC05` [P2] Authenticated user changes password (USR-R10)
  - Given a wrong current password, when the user changes password, then the request is rejected
  - Given a new password equal to the current one, when the user changes password, then the request is rejected

## media (MED) - Media library storing uploaded files through a pluggable provider, organizing them in a materialized-path folder tree and generating thumbnails and responsive image formats.
- **File**: id, name, alternativeText, caption, focalPoint, hash, ext, mime, size, sizeInBytes, width, height, formats, url, provider, folder, folderPath, related
- **Folder**: id, name, pathId, path, parent
- States File: uploaded -> processed -> replaced | deleted
- States Folder: created -> nested -> moved -> deleted_recursively
- `MED-R01` The stored MIME type prefers a server-detected type, falls back to the declared Content-Type unless it is application/octet-stream, and defaults to application/octet-stream.
- `MED-R02` A file exceeding the provider size limit is rejected before any provider write; the default limit is 1 GB and the check applies equally to uploads and replacements on the post-optimization file.
- `MED-R03` Resizable images get a thumbnail plus one variant per configured breakpoint in formats; non-images and faulty images get no formats, and a faulty image is rejected.
- `MED-R04` Replacing a file keeps the same hash and ext so its URL never changes, and clears width, height and formats before regenerating them only when the new file is an image.
- `MED-R05` Replacing a file with a non-image deletes the formats the old image left on the provider; replacing across providers uploads to the configured provider without deleting on the old one.
- `MED-R06` Folder names are required, may not contain slashes or start or end with a space, and must be unique among siblings sharing the same parent.
- `MED-R07` Each folder gets a pathId equal to max existing plus one and a materialized path of parent path plus pathId, so the root path is its own pathId.
- `MED-R08` Moving a folder inside itself or one of its descendants is rejected; a move rewrites the path of every descendant.
- `MED-R09` Deleting folders deletes every descendant folder by path prefix and every file whose folderPath is under the deleted paths.
- `MED-R10` A file URL is signed at read time only when the configured provider reports itself private and the file was stored by that provider; formats are signed the same way.
- `MED-R11` The hash is generated from the normalized basename, so the display name may change while the stored file identity stays stable.
- `MED-R12` refId, ref and field metadata attach a file to an entry's media field at upload; the replace path drops them so an existing file is never detached from entries that use it.

**Stories:**
- `MED-UC01` [P1] Editor uploads an image into a folder (MED-R01, MED-R02, MED-R03, MED-R11)
  - Given a valid image under the size limit, when the editor uploads it, then the file is stored with detected MIME plus thumbnail and breakpoint formats
  - Given a file above the size limit, when the editor uploads it, then the upload is rejected before touching the provider
  - Given a corrupted image, when the editor uploads it, then the upload is rejected as not a valid image
- `MED-UC02` [P1] Editor replaces a file keeping its URL (MED-R04, MED-R05)
  - Given an existing image, when the editor replaces it with another image, then hash and URL stay and formats are regenerated
  - Given an existing image, when the editor replaces it with a non-image, then the new file is stored and the old formats are deleted from the provider
- `MED-UC03` [P2] Editor organizes the folder tree (MED-R06, MED-R07, MED-R08, MED-R09)
  - Given two sibling folders with the same name, when the editor saves the second, then validation rejects the duplicate
  - Given a folder, when the editor moves it inside its own subtree, then the request is rejected
  - Given a folder containing subfolders and files, when the editor deletes it, then descendants and their files are deleted
- `MED-UC04` [P2] API client reads files on a private provider (MED-R10)
  - Given a private provider, when a file is read, then url and every format url are freshly signed
  - Given a public provider, when a file is read, then urls are returned unsigned

## webhooks (WHK) - Outbound webhooks subscribed to content lifecycle events, with per-content-type event filters, custom headers and a queued dispatcher.
- **Webhook**: id, name, url, headers, events, contentTypeEvents, isEnabled
- **WebhookDelivery**: event, createdAt, payload, statusCode, message
- States Webhook: enabled -> disabled -> enabled | deleted
- States WebhookDelivery: enqueued -> delivered | failed_no_retry
- `WHK-R01` A webhook requires a name, a URL matching a valid URL shape and a non-null events list; in production the URL must resolve to a public host and localhost targets are rejected.
- `WHK-R02` Custom headers must be a map whose values are non-empty strings.
- `WHK-R03` Built-in subscribable events are entry.create, entry.update, entry.delete, entry.publish, entry.unpublish and entry.draft-discard; plugins may register more and unknown events are rejected.
- `WHK-R04` contentTypeEvents maps a content type uid to extra events; uids must exist or already be stored on the webhook, and events already covered by the global list are stripped before saving.
- `WHK-R05` A webhook is created enabled and only enabled webhooks receive deliveries.
- `WHK-R06` A delivery POSTs JSON with event, createdAt and the event payload, an X-Strapi-Event header and merged default plus webhook headers, with a 10 second timeout.
- `WHK-R07` Deliveries run on a worker queue of concurrency 5; a failed HTTP status returns statusCode plus the response body, and a network failure reports statusCode 500 with no retry.
- `WHK-R08` The manual trigger sends a trigger-test event with an empty payload and returns the delivery result.
- `WHK-R09` When deduplicateReleaseWebhooks is enabled, an entry.publish or entry.unpublish raised by a release action is skipped for webhooks subscribed to releases.publish.
- `WHK-R10` Updating a webhook re-registers its listeners and deleting it removes them; when the last webhook for an event is removed the listener is dropped.
- `WHK-R11` Creating, updating and deleting webhooks emits audit log events with the changed fields.

**Stories:**
- `WHK-UC01` [P1] Admin creates a webhook for content events (WHK-R01, WHK-R02, WHK-R03, WHK-R05)
  - Given a name, a public URL and entry.publish, when the admin saves, then the webhook is stored enabled
  - Given a localhost URL in production, when the admin saves, then validation rejects the URL
  - Given an unknown event name, when the admin saves, then validation rejects the event
  - Given a header with an empty value, when the admin saves, then validation rejects the headers
- `WHK-UC02` [P1] Content event reaches subscribed webhooks (WHK-R04, WHK-R05, WHK-R06, WHK-R07)
  - Given an enabled webhook on entry.publish, when an entry is published, then a POST with X-Strapi-Event entry.publish is sent
  - Given a disabled webhook, when the event fires, then no delivery happens
  - Given a webhook only subscribed to entry.create for a specific content type, when that event fires for another type, then no delivery happens
  - Given a target that times out, when the delivery is attempted, then the run reports statusCode 500 without retry
- `WHK-UC03` [P2] Admin tests a webhook before using it (WHK-R08)
  - Given a webhook, when the admin triggers it, then a trigger-test event is posted and the status code is returned
- `WHK-UC04` [P2] Admin updates or removes a webhook (WHK-R10, WHK-R11)
  - Given a webhook listening to entry.create, when the admin removes that event, then later creates no longer deliver to it
  - Given a webhook, when the admin updates it, then an audit log entry records the changed fields

## Non-functional
- `NF01` Every document row is keyed by a documentId plus locale plus a draft-or-published marker, so drafts and published versions coexist as separate rows and publish never updates rows in place.
- `NF02` API token secrets are stored only as an HMAC-SHA512 hash plus an encrypted copy, and token list responses never return the plaintext access key.
- `NF03` Admin passwords are hashed with bcrypt and must be at least 8 characters, at most 72 bytes, and contain a lowercase letter, an uppercase letter and a digit.
- `NF04` A single Strapi instance serves one tenant; data isolation between roles and front-end users is enforced by permission engines at query level, not by separate schemas.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream strapi/strapi at commit 896ca219d3cb8db255dc2c282ab9bacb77447031 on the develop branch.
- `A02` Enterprise-only behaviors (review workflows, releases, SSO, audit log detail) are recorded only where their hooks are visible in CE code paths.
- `A03` The document service is the canonical write path; the deprecated entity service reuses the same validations and is not speced separately.

## Constraints
- **team**: Strapi Technologies company plus open-source community contributors
- **deadline**: na: continuous-release open-source framework, not deadline-bound
- **budget_monthly**: na: no budget; self-hosted Node.js deployment
- **infra_allowed**: ['Node.js 22-26 runtime', 'SQLite via better-sqlite3 as the default database', 'PostgreSQL, MySQL or MariaDB through the Knex query layer', 'Local filesystem or S3-compatible upload provider for media', 'SMTP email provider for auth and notification emails']
- **infra_forbidden**: ['kubernetes as a runtime requirement', 'kafka', 'service mesh', 'mandatory Redis']

## Technical plan
- **backend**: Node.js TypeScript on Koa; Strapi DI container with register/bootstrap lifecycle
- **admin_panel**: React 18 + Redux admin app (packages/core/admin), dual strapi-server/strapi-admin entries
- **database**: Knex query layer over better-sqlite3 (default), PostgreSQL, MySQL or MariaDB
- **content_api**: REST Content API generated from content-type schemas; GraphQL via plugin
- **auth**: JWT for admin panel and users-permissions plugin; bcrypt password hashing; HMAC-SHA512 API token secrets
- **media**: Upload provider plugins (local filesystem default, S3-compatible alternatives)
- **events**: In-process lifecycle events feeding webhook deliveries on a concurrency-5 worker queue
- **deployment**: Single Node.js process (`strapi start`) or Docker container
- `D01` Document service as the single canonical write path for content, keyed by documentId + locale + draft/published marker (NF01)
  - because: Draft and published rows coexist so publish never mutates in place; one write path keeps validations consistent
  - rejected: Direct entity-service writes per caller; version columns on a single row
  - accepted_loss: Duplicate storage for draft and published copies of every localized entry
  - revisit_when: Storage cost of dual rows becomes material at scale
- `D02` Schema-driven content types stored as JSON schema.json with auto-generated tables, no hand-written migrations
  - because: constraints.team includes community contributors; declarative schemas remove migration toil for plugin and user content types
  - rejected: Hand-maintained SQL migrations per content type
  - accepted_loss: Schema changes are constrained by what the sync layer can express
  - revisit_when: A content type needs DDL the schema sync cannot generate
- `D03` RBAC permission engine evaluated at query level with field/locale/condition narrowing, capped by the requester's own permissions (NF04)
  - because: Single-tenant instances still need role, API-token and front-end-user isolation without separate schemas
  - rejected: Row-level security in the database; per-tenant schemas
  - accepted_loss: Permission checks run in application code on every query
  - revisit_when: Query-level enforcement proves too costly for large permission matrices
- `D04` Webhooks delivered asynchronously on an in-process worker queue instead of an external broker
  - because: Deliveries are fire-and-forget HTTP POSTs; constraints.infra_forbidden rules out mandatory brokers for the default deployment
  - rejected: Kafka or RabbitMQ backed event bus
  - accepted_loss: Webhook deliveries are lost on process restart and capped at concurrency 5
  - revisit_when: Delivery durability guarantees are required by integrations

## Data model
- **AdminUser**: id: int, email: string unique lowercase, firstname: string, lastname: string, password: bcrypt hash, isActive: bool, registrationToken: string, roles: list of Role
  - roles -> Role (many-to-many)
- **Role**: id: int, name: string unique, code: string immutable, description: string
- **Permission**: id: int, action: string, subject: string, fields: list, locales: list, conditions: list, role: Role ref, apiToken: ApiToken ref
  - role -> Role (many-to-one)
  - apiToken -> ApiToken (many-to-one)
- **ApiToken**: id: int, kind: enum(content-api,admin), name: string, type: enum(read-only,full-access,custom), accessKey: HMAC hash + encrypted copy, lifespan: enum(unlimited,7d,30d,90d), expiresAt: timestamp, lastUsedAt: timestamp, permissions: list, adminUserOwner: AdminUser ref
  - permissions -> Permission (one-to-many)
  - adminUserOwner -> AdminUser (many-to-one)
- **ContentType**: uid: string, kind: enum(collection-type,single-type), singularName: string, pluralName: string, displayName: string, description: string, attributes: map of Field, draftAndPublish: bool, pluginOptions: map
  - attributes -> Field (one-to-many)
- **Component**: uid: string, category: string, displayName: string, icon: string, attributes: map of Field
- **Field**: name: string, type: string, required: bool, unique: bool, private: bool, minLength: int, maxLength: int, min: number, max: number, default: any, enum: list, targetField: string, component: uid, repeatable: bool, relation: string, target: uid, mappedBy: string, inversedBy: string
  - attributes -> ContentType (many-to-one)
- **Document**: documentId: string, locale: string BCP-47, publishedAt: timestamp, firstPublishedAt: timestamp, createdBy: ref, updatedBy: ref, fields: map
  - locale -> Locale (many-to-one)
- **Locale**: id: int, code: string BCP-47 unique, name: string, isDefault: bool
- **File**: id: int, name: string, alternativeText: string, caption: string, focalPoint: object, hash: string, ext: string, mime: string, size: string, sizeInBytes: int, width: int, height: int, formats: map, url: string, provider: string, folder: Folder ref, folderPath: string, related: morph ref
  - folder -> Folder (many-to-one)
- **Folder**: id: int, name: string, pathId: int, path: string, parent: Folder ref
  - parent -> Folder (many-to-one)
- **EndUser**: id: int, username: string, email: string, password: bcrypt hash, provider: string, confirmed: bool, blocked: bool, confirmationToken: string, resetPasswordToken: string, role: UserRole ref
  - role -> UserRole (many-to-one)
- **UserRole**: id: int, name: string, type: string, description: string, permissions: list of Permission, users: list of EndUser
  - permissions -> Permission (one-to-many)
- **UPSettings**: unique_email: bool, allow_register: bool, email_confirmation: bool, email_reset_password: bool, email_confirmation_redirection: string, default_role: UserRole ref
  - default_role -> UserRole (many-to-one)
- **Webhook**: id: int, name: string, url: url, headers: map, events: list, contentTypeEvents: map, isEnabled: bool
- **WebhookDelivery**: event: string, createdAt: timestamp, payload: object, statusCode: int, message: string

## Contracts
- Contract `content_api` [http] documents -> Content API clients (D, O, C, -, R, 0, 1,  , D, O, C, -, R, 0, 2,  , D, O, C, -, R, 0, 3,  , D, O, C, -, R, 0, 5,  , D, O, C, -, R, 1, 5)
  - idempotency: Draft/published rows keyed by documentId+locale make repeated reads consistent; writes are validated per DOC rules
- Contract `admin_api` [http] access -> Strapi admin panel (A, C, C, -, R, 0, 2,  , A, C, C, -, R, 0, 8,  , A, C, C, -, R, 0, 9,  , A, C, C, -, R, 1, 3)
  - idempotency: Admin CRUD endpoints are idempotent per resource id; permission grants are capped by requester permissions
- Contract `users_permissions_api` [http] users -> Strapi front-end applications (U, S, R, -, R, 0, 1,  , U, S, R, -, R, 0, 5,  , U, S, R, -, R, 0, 8)
  - idempotency: JWT-authenticated endpoints are idempotent per HTTP method semantics
- Contract `media_library` [http] media -> Strapi admin panel -> Content API clients (M, E, D, -, R, 0, 1,  , M, E, D, -, R, 0, 5,  , M, E, D, -, R, 0, 8)
  - idempotency: Uploads create a new File row per call; reads and deletes are idempotent
- Contract `webhook_delivery` [event] webhooks -> Webhook subscribers (W, H, K, -, R, 0, 3,  , W, H, K, -, R, 0, 5,  , W, H, K, -, R, 0, 6,  , W, H, K, -, R, 0, 7)
  - idempotency: na: each lifecycle event produces one delivery record; manual trigger sends a test event
  - on_failure: Failed deliveries record statusCode plus message and are not retried (failed_no_retry); delivery concurrency is capped at 5
- Contract `content_type_builder` [screen] content-model -> Strapi admin panel (M, O, D, -, R, 0, 1,  , M, O, D, -, R, 0, 4,  , M, O, D, -, R, 0, 8)
  - idempotency: Schema edits apply idempotently through schema sync; uid conflicts are rejected

---
Gate status: OK
