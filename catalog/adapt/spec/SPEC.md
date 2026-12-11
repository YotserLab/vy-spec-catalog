# Spec (generated; do not edit)

**Server-based authoring tool for the Adapt eLearning framework where authors manage multi-tenant courses made of hierarchical content objects, reusable plugin packages, assets and published builds.**  (size M)

**Users:** admin: Super Admin role holder with a wildcard allow policy on every resource; author: Course Creator or course owner who edits course content, assets and publishing settings; member: Authenticated user who can browse shared courses, use output endpoints and self-service account actions; guest: Unauthenticated visitor limited to install, login, language and password-reset routes

**Scope:** multi-tenant user, role and policy-based access control; course content hierarchy (content object, article, block, component, config) with per-tenant isolation and sharing; plugin package lifecycle for components, extensions, menus and themes from a bower registry or zip upload; course preview, publish, export and import with grunt-based builds and zip downloads; asset library with content-addressed file storage, thumbnails and trash/restore; tags and tag autocomplete for content and courses

**Out of scope:** Adapt Framework course runtime behavior (player, tracking, assessments) beyond the JSON the authoring tool produces; frontend UI implementation details; authentication strategy internals beyond role assignment and policy checks; mailer delivery mechanics and email template content; database schema internals beyond the entities listed per domain

## content (CNT) - Course entity, hierarchical content tree (content object, article, block, component), course config, sharing, duplication, tags and rebuild triggers.
- **Course**: id, tenant_id, title, hero_image, tags, is_shared, share_with_users, created_by, created_at, updated_at, updated_by, has_preview
- **ContentObject**: id, course_id, parent_id, sort_order, type, title, is_deleted
- **Article**: id, course_id, parent_id, sort_order, title
- **Block**: id, course_id, parent_id, sort_order, title
- **Component**: id, course_id, parent_id, sort_order, component, component_type, data
- **Config**: id, course_id, theme, menu, default_language, question_weight, generate_sourcemap, extensions
- **Tag**: id, title, is_deleted
- `CNT-R01` A course belongs to exactly one tenant and stores title, hero image, tags, sharing flags, creator and audit timestamps; all child content rows carry the course and tenant ids.
- `CNT-R02` Creating a course grants the creator a user policy allowing create, read, update and delete on that course resource, and automatically creates its config object with default language en, ltr direction, question weight 1 and default drawer/accessibility settings.
- `CNT-R03` Course content is a tree keyed by parent id with fixed child types - content object contains articles and nested content objects, article contains blocks, block contains components - and every level carries an integer sort order.
- `CNT-R04` A new content object is appended at max sibling sort order plus one; updating an object's parent re-numbers the sort order of both the old and new sibling groups.
- `CNT-R05` Deleting a course or a content object cascades to all descendant content rows, components and linked course assets belonging to the same course.
- `CNT-R06` Deleting a course additionally requires delete permission on the wildcard course resource, so an author with access to a single shared course cannot delete it.
- `CNT-R07` Content access is allowed when the caller has full course CRUD policy, is the course creator, the course is shared with everyone, or the caller id is listed in share_with_users, and never across tenants.
- `CNT-R08` Every create, update or delete on contentobject, article, block or component stamps the parent course updated_at and updated_by with the acting user.
- `CNT-R09` Changing course theme settings or custom style, changing a config generate_sourcemap flag, or adding/removing the last instance of a component type in a course triggers a course rebuild event consumed by the output layer.
- `CNT-R10` Duplicating a course copies the course, all content collections, config and course assets with parent-id remapping, titles the copy "Copy of <title>", clears has_preview and sets created_by to the current user; orphaned children whose parent was not copied are skipped.
- `CNT-R11` Selecting a menu for a course writes the menu type name into config._menu and triggers a course rebuild.
- `CNT-R12` Tag titles are unique case-insensitively, have commas stripped and surrounding whitespace trimmed; creating an existing tag returns the existing record instead of a duplicate.
- `CNT-R13` The my-course listing returns only courses created by the caller while the shared listing returns courses flagged is_shared or listing the caller in share_with_users.
- `CNT-R14` Moving a component to a different parent block rewrites the courseasset records that referenced the old parent so asset links stay attached to the component.
- `CNT-R15` Config retrieval resolves by course id - a search by config id is translated to the owning course id - and returns at most the single config row of that course.

**Stories:**
- `CNT-UC01` [P1] Author creates a course and gets a ready-to-edit content tree with default config (CNT-R01, CNT-R02)
  - Given an authenticated author, when a course is created, then the course, its config object and a full-access policy for the creator exist
- `CNT-UC02` [P1] Author builds a page hierarchy of content objects, articles, blocks and components (CNT-R03, CNT-R04)
  - Given a course, when a content object is created under a parent, then it is appended at the end of the sibling order and children of the fixed type chain can be nested
- `CNT-UC03` [P1] Author deletes a course and all its content is removed (CNT-R05, CNT-R06, CNT-R07)
  - Given a course the author owns, when it is deleted, then all descendant content rows and course assets are deleted; a user with only shared-course access cannot delete it
- `CNT-UC04` [P2] Author duplicates a course to reuse its structure (CNT-R10)
  - Given an existing course, when duplicated, then a new course titled 'Copy of ...' exists with remapped content ids, no preview flag and the duplicator as creator
- `CNT-UC05` [P2] Author shares a course with all users or specific users (CNT-R07, CNT-R13)
  - Given a shared course, when another tenant user lists shared courses, then the course appears and its content is readable but not editable
- `CNT-UC06` [P3] Author applies a menu theme preset to a course (CNT-R11, CNT-R09)
  - Given a course and an installed menu type, when the menu is selected, then config._menu stores the menu name and a rebuild is scheduled

## plugins (PLG) - Plugin package lifecycle for the four bower-based content types (component, extension, menu, theme) including registry install, zip upload, versioning, visibility flags and removal.
- **PluginType**: id, type, name, version, display_name, description, component, target_attribute, is_available_in_editor, is_added_by_default, framework, is_local_package
- **PluginPackage**: name, version, type, files
- **PluginUse**: plugin_type_id, course_id
- States PluginType: active -> removed
- `PLG-R01` Plugin packages are bower packages of four types - component, extension, menu and theme - each identified by the keyword adapt-<type> and required to declare a name, a semver version and a model schema file.
- `PLG-R02` A package may declare a framework semver range; installation is skipped when the installed Adapt framework version does not satisfy that range.
- `PLG-R03` Name and version are unique per type collection; installing a new version removes all older versions of the same name and repoints legacy content references to the new type id.
- `PLG-R04` A newly installed version inherits the is_available_in_editor and is_added_by_default flags from the previously installed latest version of the same name.
- `PLG-R05` A package target_attribute must be unique across all four plugin type collections; installing a package whose target attribute is already claimed fails.
- `PLG-R06` Non-master tenants only see plugin types flagged is_available_in_editor, while master tenant users see the full catalog including hidden entries.
- `PLG-R07` Plugin types flagged is_added_by_default are automatically enabled on every newly created course config.
- `PLG-R08` A zip upload must contain a directory with a bower.json declaring one of the four plugin keys; the upload is marked as a local package, checked for framework compatibility and processed in strict mode where missing keyword, version or schema is a hard error.
- `PLG-R09` Deleting a plugin type removes its versioned package folders, the tenant source copy, the bower cache entry and the catalog record; deleting a theme also deletes its theme presets.
- `PLG-R10` Updating a plugin type only permits the whitelisted flags is_available_in_editor and is_added_by_default; all other attributes are ignored.
- `PLG-R11` A version check compares the installed version with the latest registry version via semver and reports updateable only when a newer version exists and satisfies the installed framework range.
- `PLG-R12` Packages missing the required keyword, version or schema file are silently ignored during registry sync and rejected during strict zip upload.
- `PLG-R13` Every installed package version is copied into a per-tenant adapt_framework source folder so course builds can compile against exactly the plugins the tenant installed.

**Stories:**
- `PLG-UC01` [P1] Author installs a new component type from the registry (PLG-R01, PLG-R02, PLG-R03)
  - Given a valid adapt-component package, when installed, then a componenttype record is created, older versions of the same name are removed and tenant source files are copied
- `PLG-UC02` [P1] Author uploads a plugin package as a zip file (PLG-R08, PLG-R12)
  - Given a zip containing a folder with bower.json declaring adapt-theme, when uploaded, then it is registered as a local themetype after framework compatibility checks
- `PLG-UC03` [P2] Author upgrades installed plugins to their latest compatible version (PLG-R11, PLG-R03, PLG-R04)
  - Given an outdated componenttype, when the update endpoint runs, then the newer version is installed, flags are preserved and the catalog keeps only the latest version
- `PLG-UC04` [P2] Author hides a plugin from the editor without uninstalling it (PLG-R06, PLG-R10)
  - Given an installed plugin, when is_available_in_editor is cleared, then non-master tenants no longer list it while master users still can
- `PLG-UC05` [P3] Admin removes a plugin type and inspects which courses used it (PLG-R09)
  - Given an installed plugin type, when deleted, then catalog record, files, caches and theme presets (for themes) are removed

## access (ACC) - Multi-tenant access control - tenants, users, roles, policy statements, permission evaluation, invitations, password reset and account lifecycle.
- **Tenant**: id, name, display_name, is_master, is_deleted, database
- **User**: id, tenant_id, email, first_name, last_name, password_hash, roles, is_deleted, failed_login_count
- **Role**: id, name, version, statement
- **Policy**: id, user_id, statement
- **PasswordReset**: id, user_id, token, expires
- States Tenant: active -> deleted
- States User: active -> deleted
- `ACC-R01` Authorization is evaluated per request from policy statements of shape effect (allow or deny), action list and resource URN urn:x-adapt:<tenantid><path>; a matching deny short-circuits and wins over any allow.
- `ACC-R02` Effective statements are the union of the caller's role statements - with the {{tenantid}} placeholder replaced by the caller tenant - and the caller's own policy documents.
- `ACC-R03` The HTTP method maps to an action (post=create, get=read, put/patch=update, delete=delete), the resource URN is built from the caller tenant id and request path, and requests matching the built-in ignore-route list bypass the check entirely.
- `ACC-R04` Three default roles ship with the system - Super Admin allows all actions on urn:x-adapt:*/*, Authenticated User grants read-only access to user, output, shared, subscribed and autocomplete resources, and Course Creator grants broad content, asset, output and plugin read/write access.
- `ACC-R05` Role names are unique; creating a role whose name already exists fails.
- `ACC-R06` Tenant names are unique and required; the database name is derived from the name with unsafe characters stripped and must be at most 64 characters, defaulting other connection fields to the global database configuration.
- `ACC-R07` Only the master tenant receives a filesystem with the Adapt framework installed; non-master tenants are created without a framework filesystem.
- `ACC-R08` Deleting a tenant through the API is a soft delete that sets is_deleted; a separate hard delete removes the tenant record and its filesystem directory.
- `ACC-R09` Self-service profile update only accepts whitelisted fields and requires the payload id and previous email to match the session user; password changes are bcrypt-hashed and reset the failed login counter.
- `ACC-R10` An administrator resetting another user's password is only permitted when SMTP is not configured, and the reset notifies the user by email when possible.
- `ACC-R11` Deleting a user requires delete permission on the user's tenant-scoped URN resource; bulk user actions only support delete and restore by toggling is_deleted.
- `ACC-R12` Inviting a user requires create permission on the invite endpoint and sends an email containing a link to the password-reset flow.
- `ACC-R13` Login is rejected for users whose tenant record is missing or flagged is_deleted.
- `ACC-R14` Password reset is token based - a reset token is stored, retrievable by token value, and completing the reset replaces the stored bcrypt hash.

**Stories:**
- `ACC-UC01` [P1] Admin creates a tenant and its first users (ACC-R06, ACC-R07)
  - Given no tenant with that name, when created, then a tenant record with derived db config exists and only a master tenant gets a framework filesystem
- `ACC-UC02` [P1] Author manages course access through roles and policies (ACC-R01, ACC-R02, ACC-R04)
  - Given a user with the Course Creator role, when calling a content endpoint, then the role statements allow the action unless a deny statement matches
- `ACC-UC03` [P1] Member updates own profile and password (ACC-R09)
  - Given a logged-in user, when updating own profile with matching id and previous email, then only whitelisted fields change and a new password is stored hashed
- `ACC-UC04` [P2] Admin deletes a tenant without losing data irreversibly (ACC-R08)
  - Given an existing tenant, when deleted via API, then is_deleted is set and the record remains until a hard delete removes it with its filesystem
- `ACC-UC05` [P2] User recovers access via password reset token (ACC-R14)
  - Given a reset token was issued, when retrieved by token, then the reset record is returned and completing the flow stores a new bcrypt hash

## output (OUT) - Course output pipeline - preview, publish, export and import of Adapt courses through grunt builds, theme/menu application, zip packaging and build-status polling.
- **CourseBuild**: course_id, tenant_id, build_folder, rebuild_flag, download_zip
- **ImportJob**: course_id, tenant_id, user_id, unzipped_folder, import_info
- States CourseBuild: stale -> building -> built
- `OUT-R01` Output modes are preview, publish and export; preview never produces a zip download while publish and export always rebuild and package the build folder into a zip archive.
- `OUT-R02` The course JSON is assembled from all content collections sorted by sort order, nested extension, menu and theme settings are flattened to top-level attributes, and the config gains an enabled-components list derived from the distinct component types used.
- `OUT-R03` During sanitization the course record is rewritten for the framework - its id becomes the literal 'course', its type 'course' - and its latest tracking id is set to the number of blocks in the course.
- `OUT-R04` A rebuild runs when the mode is publish or export, the force query flag is set, the build folder lacks index.html, or the .rebuild flag file exists; otherwise the cached build is reused.
- `OUT-R05` Content changes that require regeneration write the .rebuild flag into the course build folder via the rebuildCourse event, and a successful build clears the flag.
- `OUT-R06` The build applies the course theme and menu by copying them into per-user temporary plugin folders, then runs the framework grunt server-build in dev mode when generate_sourcemap is enabled and prod mode otherwise.
- `OUT-R07` A successful grunt build emits a previewCreated event; publish and export additionally zip the build output into download.zip named after the slugified course title and emit zipCreated.
- `OUT-R08` The export endpoint requires course-level permission and that the caller tenant matches the course tenant; the produced zip is stored per user and served back only to that user.
- `OUT-R09` Import is a two-step flow - importsourcecheck unzips the upload, validates the course package structure and plugin framework compatibility and writes importInfo, then importsource installs missing plugins, imports assets and content, enables default extensions and remaps asset references.
- `OUT-R10` A partially failed import surfaces a PartialImportError carrying an http status so the client can distinguish partial success from total failure.
- `OUT-R11` The build-status poll endpoint proxies to the configured build server only for authenticated users and only when the returned job tenant matches the caller tenant.

**Stories:**
- `OUT-UC01` [P1] Author previews a course in the browser (OUT-R01, OUT-R04, OUT-R06)
  - Given a course with a previous build and no rebuild flag, when preview is requested, then the cached build is served without recompiling
- `OUT-UC02` [P1] Author publishes a course and downloads the zip (OUT-R01, OUT-R05, OUT-R07)
  - Given a course with pending changes, when published, then the framework rebuilds, the .rebuild flag clears and a slugified zip is produced
- `OUT-UC03` [P2] Author exports a course package for backup or transfer (OUT-R08, OUT-R07)
  - Given a course the author can access, when exported, then a zip is generated and only downloadable by the exporting user
- `OUT-UC04` [P2] Author imports a previously exported course package (OUT-R09, OUT-R10)
  - Given a valid exported zip, when import runs, then plugins and assets are installed, content is recreated and default extensions are enabled

## assets (AST) - Asset library - file upload to content-addressed storage, metadata and thumbnails, per-asset permissions, trash/restore lifecycle and course asset linking.
- **Asset**: id, title, description, repository, filename, directory, path, thumbnail_path, tags, created_by, date_created, is_deleted
- **CourseAsset**: id, course_id, asset_id, content_type, content_type_parent_id
- States Asset: active -> trashed -> active | deleted
- `AST-R01` File uploads are bounded by the configured max upload size and are written through the configured file storage repository, defaulting to the local filesystem plugin.
- `AST-R02` Stored files are content-addressed by SHA-1 hash under assets/<hh>/<hh>/<hash>.<ext>, so identical file content maps to the same stored object.
- `AST-R03` Uploads request metadata and thumbnail generation with configured thumbnail dimensions; the thumbnail path is only recorded when the storage actually produced one.
- `AST-R04` Creating an asset record grants the uploading user a policy allowing create, read, update and delete on that asset resource.
- `AST-R05` Default asset queries exclude is_deleted records; trashing sets is_deleted and restoring clears it, both guarded by delete permission on the asset.
- `AST-R06` Permanently deleting an asset removes the database record and deletes the stored file through its repository.
- `AST-R07` If asset record creation fails after the file was stored, the stored file is deleted as compensation so no orphan binary remains.
- `AST-R08` Course asset records link an asset to a course and to the content item (type plus parent id) that uses it, and content deletion hooks clean up references to removed items.
- `AST-R09` Assets can be served by id, as thumbnails, or through a shared-asset endpoint used by courses shared with other users.
- `AST-R10` Asset tags are stored as a list parsed from a comma-separated upload field.

**Stories:**
- `AST-UC01` [P1] Author uploads an image for use in a course (AST-R01, AST-R02, AST-R03, AST-R04)
  - Given a file within the size limit, when uploaded, then it is stored under its SHA-1 path with metadata and thumbnail and the uploader gets full access to the record
- `AST-UC02` [P1] Author trashes and later restores or deletes an asset (AST-R05, AST-R06)
  - Given an existing asset, when it is trashed then it disappears from default queries, when restored then it reappears, and when deleted then both record and file are removed
- `AST-UC03` [P2] Author links an asset to course content and it follows the content (AST-R08)
  - Given an uploaded asset, when attached to a component, then a courseasset record ties asset, course and content parent ids together

## Non-functional
- `NF01` Every tenant-owned document carries a _tenantId and content queries are executed against the caller's tenant database connection.
- `NF02` Authorization is evaluated per request as a policy statement list (role statements merged with user policy statements); a deny effect short-circuits and wins over allows.
- `NF03` Course builds are cached - preview reuses the last build unless a rebuild flag, force query or publish/export mode is requested; every successful grunt build emits previewCreated.
- `NF04` Uploaded files are bounded by a configured maxFileUploadSize and stored content-addressed by SHA-1 hash so identical files share one stored object.
- `NF05` Passwords are stored as bcrypt hashes; failed login attempts increment failedLoginCount on the user record.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream adaptlearning/adapt_authoring at commit 02dc8c87b857131900d3735e421190ebe7c2d0ce on branch master.
- `A02` Only core server behavior in lib/, plugins/content, plugins/output, plugins/auth and plugins/filestorage is extracted; the frontend SPA and third-party auth strategies beyond the local plugin are out of scope.
- `A03` The default output plugin 'adapt' is the only publish/import implementation covered; other output plugin types are treated as pluggable extensions.

## Constraints
- **team**: Adapt Learning upstream community
- **deadline**: na: community project released on maintainer schedule
- **budget_monthly**: na: self-hosted open-source authoring tool
- **requires_mongodb**: True
- **infra_allowed**: ['Node.js Express server', 'MongoDB via Mongoose', 'local filesystem for course builds and assets', 'single-server deployment']
- **infra_forbidden**: ['PostgreSQL as primary store', 'Redis dependency', 'managed multi-tenant SaaS partitioning']

## Technical plan
- **server**: Node.js Express 4 application (server.js, routes/, lib/) with Mongoose 5 data layer
- **database**: MongoDB storing tenants, users, roles, policies, courses, content objects, plugins and assets
- **build_pipeline**: Grunt (Gruntfile.js) compiling course JSON into preview/publish builds with grunt-contrib-* tasks
- **plugins**: bower registry packages plus zip upload, managed by lib/pluginmanager.js and lib/bowermanager.js
- **storage**: content-addressed file storage under the tenant data dir keyed by SHA-1
- **frontend**: frontend/src SPA for the authoring UI
- `D01` Authorize every request by merging role statements with user policy statements where a deny effect short-circuits
  - because: NF02 requires per-request policy evaluation with explicit deny precedence across tenants
  - rejected: static role checks without per-user policy documents
  - accepted_loss: policy evaluation runs on every request and statements must be kept small
  - revisit_when: policy evaluation shows up in request latency profiles
- `D02` Tag every tenant-owned document with _tenantId and run content queries on the caller's tenant database connection
  - because: NF01 enforces tenant isolation at the data layer rather than only in controllers
  - rejected: shared collections filtered only by application-level checks
  - accepted_loss: schema and migrations must carry the tenant field everywhere
  - revisit_when: a single-tenant deployment mode is offered
- `D03` Build courses through the Grunt pipeline and cache builds, rebuilding only on flag, force or publish/export
  - because: NF03 makes preview fast while publish and export always produce a fresh build
  - rejected: on-the-fly rendering of course JSON on every preview request
  - accepted_loss: build artifacts consume disk and stale-cache bugs are possible
  - revisit_when: build times or artifact storage become a bottleneck
- `D04` Store uploaded files content-addressed by SHA-1 so identical files share one stored object
  - because: NF04 deduplicates assets and makes integrity checks trivial
  - rejected: per-upload unique filenames
  - accepted_loss: deleting one reference must not remove the shared object while others use it
  - revisit_when: hash collisions or storage layout limits become a concern

## Data model
- **Tenant**: id, name, display_name, is_master, is_deleted, database
- **User**: id, tenant_id, email, first_name, last_name, password_hash, roles, is_deleted, failed_login_count
  - tenant_id -> Tenant (many-to-one)
- **Role**: id, name, version, statement
- **Policy**: id, user_id, statement
  - user_id -> User (many-to-one)
- **PasswordReset**: id, user_id, token, expires
  - user_id -> User (many-to-one)
- **Course**: id, tenant_id, title, hero_image, tags, is_shared, share_with_users, created_by, created_at, updated_at, updated_by, has_preview
  - tenant_id -> Tenant (many-to-one)
- **ContentObject**: id, course_id, parent_id, sort_order, type, title, is_deleted
  - course_id -> Course (many-to-one)
  - parent_id -> ContentObject (many-to-one)
- **Article**: id, course_id, parent_id, sort_order, title
  - course_id -> Course (many-to-one)
  - parent_id -> ContentObject (many-to-one)
- **Block**: id, course_id, parent_id, sort_order, title
  - course_id -> Course (many-to-one)
  - parent_id -> Article (many-to-one)
- **Component**: id, course_id, parent_id, sort_order, component, component_type, data
  - course_id -> Course (many-to-one)
  - parent_id -> Block (many-to-one)
- **Config**: id, course_id, theme, menu, default_language, question_weight, generate_sourcemap, extensions
  - course_id -> Course (many-to-one)
- **Tag**: id, title, is_deleted
- **PluginType**: id, type, name, version, display_name, description, component, target_attribute, is_available_in_editor, is_added_by_default, framework, is_local_package
- **PluginPackage**: name, version, type, files
- **PluginUse**: plugin_type_id, course_id
  - plugin_type_id -> PluginType (many-to-one)
  - course_id -> Course (many-to-one)
- **CourseBuild**: course_id, tenant_id, build_folder, rebuild_flag, download_zip
  - course_id -> Course (many-to-one)
- **ImportJob**: course_id, tenant_id, user_id, unzipped_folder, import_info
  - course_id -> Course (many-to-one)
  - user_id -> User (many-to-one)
- **Asset**: id, title, description, repository, filename, directory, path, thumbnail_path, tags, created_by, date_created, is_deleted
  - created_by -> User (many-to-one)
- **CourseAsset**: id, course_id, asset_id, content_type, content_type_parent_id
  - course_id -> Course (many-to-one)
  - asset_id -> Asset (many-to-one)

## Contracts
- Contract `content_crud` [http] content -> assets -> plugins (CNT-R01, CNT-R02, CNT-R03, CNT-R04, CNT-R05, CNT-R06, CNT-R07, CNT-R08, CNT-R09, CNT-R10)
- Contract `course_preview_publish` [job] output -> content -> plugins (OUT-R01, OUT-R02, OUT-R03, OUT-R04, OUT-R05, OUT-R06, OUT-R07, CNT-R14, CNT-R15)
  - on_failure: a failed grunt build leaves the previous build intact and reports the error to the author
- Contract `course_import` [job] output -> content -> plugins -> assets (OUT-R08, OUT-R09, OUT-R10, OUT-R11, CNT-R11, CNT-R12, CNT-R13)
  - on_failure: import failures roll back partial content writes and surface import_info errors
- Contract `plugin_lifecycle` [http] plugins -> content -> output (PLG-R01, PLG-R02, PLG-R03, PLG-R04, PLG-R05, PLG-R06, PLG-R07, PLG-R08, PLG-R09, PLG-R10)
- Contract `asset_library` [http] assets -> content (AST-R01, AST-R02, AST-R03, AST-R04, AST-R05, AST-R06, AST-R07, AST-R08, AST-R09, AST-R10)
- Contract `access_policy_check` [http] access -> content -> plugins -> output -> assets (ACC-R01, ACC-R02, ACC-R03, ACC-R04, ACC-R05, ACC-R06, ACC-R07, ACC-R08, ACC-R09, ACC-R10, ACC-R11, ACC-R12, ACC-R13, ACC-R14)

---
Gate status: OK
