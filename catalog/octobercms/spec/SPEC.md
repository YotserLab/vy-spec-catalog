# Spec (generated; do not edit)

**File-based CMS on Laravel where developers build themes with pages, layouts, partials and plugin components, and editors manage structured content, media and backend users.**  (size M)

**Users:** visitor: Anonymous frontend visitor who requests themed pages and submits public forms; editor: Backend user who manages content entries, media, submissions and site settings within granted permissions; admin: Backend administrator who manages users, roles, plugins, themes, multisite definitions and system updates; developer: Technical user who authors themes, plugins, components and content schemas

**Scope:** file-based theme pages, layouts, partials, sections and URL routing with parameters; plugin and module registration, boot lifecycle, per-site disabling and versioned updates; Tailor content schemas generating tables for entries, globals, submissions, imports and exports; backend users with roles, permission overrides, password policy, throttling and access logs; media library folders and files with path and extension validation; multisite definitions matched by hostname, route prefix, locale and role

**Out of scope:** the underlying Laravel framework, October Rain library internals and vendor packages; theme/plugin marketplace storefront UI beyond the update manager gateway contract; e-commerce, forums or other plugin-specific business logic; frontend page-builder visual editing and drag-drop layout tools; REST API surface for external integrations beyond backend ajax endpoints

## cms-theme (CMS) - File-based CMS themes composed of pages, layouts, partials and plugin-registered components rendered through a URL router.
- **Theme**: folder, name, code, description, author, homepage, parent_theme, config
- **Page**: file_path, title, url, layout, ini_section, markup, php_section, css_section, js_section, view_bag
- **Layout**: file_path, title, markup, sections, parent_layout
- **Partial**: file_path, name, markup, parameters
- **Component**: name, owner, properties, partials, ajax_handlers, lifecycle_hooks
- `CMS-R01` A theme is a directory containing a theme manifest file plus pages, layouts, partials, content and assets directories; themes may inherit from a parent theme.
- `CMS-R02` A page is a single file combining an ini-style configuration section and Twig markup, with optional PHP, CSS and JS sections, and references exactly one layout.
- `CMS-R03` A page URL supports named parameters, optional parameters, default values and regex constraints; an optional parameter in the middle of the URL is still required.
- `CMS-R04` Plain markup files without page configuration are served as static pages, while configured pages are rendered through their assigned layout.
- `CMS-R05` A layout wraps page markup through a page placeholder and may itself extend a parent layout, forming a chain resolved before rendering.
- `CMS-R06` Partials are reusable markup fragments referenced by name and rendered with caller-supplied parameters inside page, layout or component markup.
- `CMS-R07` Components are classes registered by plugins or app providers under unique names and instantiated with declared properties when their Twig tag appears in markup.
- `CMS-R08` Markup processing expands component, partial, content and snippet tags against the active theme before output reaches the visitor.
- `CMS-R09` An incoming URL is matched against page URL patterns of the resolved site theme, and matched parameters become variables available to page PHP code and components.
- `CMS-R10` URLs listed in CMS exceptions bypass the theme router and are delegated to the application controller instead of rendering a theme page.
- `CMS-R11` Page and layout PHP code sections extend a shared base class exposing onInit, onStart and onEnd lifecycle hooks executed during the request.
- `CMS-R12` When page caching is enabled, rendered pages are cached per theme and URL and must be invalidated when theme files change.
- `CMS-R13` Menu lookup items can reference a CMS page by file and may fall back to a custom URL when the reference type allows it.

**Stories:**
- `CMS-UC01` [P1] Visitor requests a dynamic page URL and receives rendered HTML (CMS-R02, CMS-R03, CMS-R04, CMS-R09, CMS-R05, CMS-R08)
  - Given a theme page with URL /blog/post/:post_id, when a visitor requests /blog/post/10, then the page renders inside its layout with post_id available to its code
  - Given a page URL with an optional trailing parameter with a default, when the visitor omits it, then the default value is used
- `CMS-UC02` [P1] Editor composes a page using layout, partials and registered components (CMS-R05, CMS-R06, CMS-R07, CMS-R08, CMS-R11)
  - Given a page whose markup includes a partial tag and a component tag, when rendered, then both are expanded with the supplied parameters and properties
  - Given a component registered by a plugin, when the markup references it by name, then the component class is instantiated and its partial rendered
- `CMS-UC03` [P2] Developer registers and resolves components and snippets for themes (CMS-R07, CMS-R08)
  - Given a component registered under a code, when markup uses that code, then the manager resolves the owning class and hydrates declared properties
- `CMS-UC04` [P2] Request hits a configured CMS URL exception (CMS-R10)
  - Given a URL listed in cms exceptions, when requested, then the application controller handles it instead of the theme router
- `CMS-UC05` [P3] Editor builds menu items pointing to CMS pages or custom URLs (CMS-R13)
  - Given a page lookup item of type page, when resolved, then its URL is generated from the referenced page file; when type url is allowed, a custom URL may be entered

## tailor-content (TAL) - Tailor content modeling via blueprints that generate database tables for structured entries, globals, submissions and imports/exports.
- **ContentSchema**: uuid, blueprint_handle, table_name, fields, groups, multisite, soft_delete
- **EntryRecord**: id, blueprint_uuid, title, slug, content_group, published_at, published_at_date, expired_at, status_code, is_enabled, parent_id, draft_mode, site_id
- **GlobalRecord**: id, blueprint_uuid, title, values
- **SingleRecord**: id, blueprint_uuid, values
- **SubmissionRecord**: id, blueprint_uuid, uuid, data, status_code, ip_address, submitted_at
- **PreviewToken**: id, token, table_name, record_id, expires_at
- **RecordImport**: id, blueprint_uuid, file, status, results
- **RecordExport**: id, blueprint_uuid, format, file, filters
- States EntryRecord: created -> published -> expired
- States SubmissionRecord: received -> rejected | notified
- `TAL-R01` A content schema (blueprint) declares a handle, field set, content groups and options, and generates a dedicated database table for its records.
- `TAL-R02` Schema changes are applied through a migration layer that proposes column additions, renames and drops and commits them to the generated table.
- `TAL-R03` Every entry record requires a title and a slug unique within its site scope; a missing slug is auto-generated from the title.
- `TAL-R04` An entry is publicly visible only when its published_at is set and not in the future and its expired_at, when set, is in the past; otherwise it is filtered out of frontend queries.
- `TAL-R05` Entries may be organized into content groups within the same schema, and each record stores which group it belongs to.
- `TAL-R06` Entries support hierarchical parent-child relations and can be copied or propagated across multisite definitions when configured.
- `TAL-R07` Globals and single records store one record per blueprint for shared site-wide content edited outside the entries list.
- `TAL-R08` A submission component captures public form posts into a submission record stamped with IP and submission metadata, and can reject further submissions from the same IP within a spam window.
- `TAL-R09` Submission notifications are sent by email to configured recipients using the blueprint notify template when a submission is accepted.
- `TAL-R10` Rejected submissions are permanently purged after a configured retention period via a purge routine.
- `TAL-R11` Record imports accept CSV, JSON or ZIP payloads, validate rows against schema fields, and report per-row results; exports produce files in the same encodings.
- `TAL-R12` Preview tokens allow authorized preview of unpublished or expired entries on the frontend for a limited time instead of exposing them publicly.
- `TAL-R13` Content field types extend the generated model with validation, list columns, form fields and filter scopes defined by the field class.
- `TAL-R14` Entries and submissions are soft-deletable so records can be restored; deleted records are excluded from default queries.

**Stories:**
- `TAL-UC01` [P1] Editor creates a content schema and manages entries through the backend (TAL-R01, TAL-R02, TAL-R03, TAL-R04, TAL-R05)
  - Given a blueprint with fields and groups, when migrated, then a table exists and entries can be created with title, slug and group
  - Given an entry without published_at, when listed on the frontend, then it is not visible; when published_at is set, then it becomes visible
- `TAL-UC02` [P1] Visitor submits a public form bound to a submission blueprint (TAL-R08, TAL-R09, TAL-R10, TAL-R14)
  - Given a submission blueprint with notify recipients, when a visitor posts the form, then a submission record is stored and recipients are emailed
  - Given a prior spam submission from the same IP inside the window, when another post arrives, then it is rejected as spam
- `TAL-UC03` [P2] Editor previews an unpublished entry via a preview token (TAL-R04, TAL-R12)
  - Given an unpublished entry and a valid preview token, when the frontend queries it, then the entry is returned despite failing the published status filter
  - Given no token or an expired token, when the entry is queried, then it stays hidden
- `TAL-UC04` [P2] Editor imports and exports records in bulk (TAL-R11)
  - Given a CSV file matching schema fields, when imported, then rows are validated and results reported per row
  - Given export filters, when an export runs, then a file in the requested encoding is produced
- `TAL-UC05` [P3] Editor manages site-wide globals and single records (TAL-R07)
  - Given a globals blueprint, when edited, then exactly one record per site holds the shared values used by frontend components

## backend-users (USR) - Backend administrator accounts with roles, permission patches, password policy, throttling, preferences and access logging.
- **User**: id, first_name, last_name, login, email, password, role_id, group_id, permissions, is_activated, is_password_expired, password_changed_at, reset_password_at, language
- **UserRole**: id, code, name, description, permissions, is_system
- **UserGroup**: id, name, users_count
- **UserThrottle**: id, user_id, throttle_key, attempts, last_attempt_at
- **AccessLog**: id, user_id, action, subject_type, subject_id, ip_address, user_agent, created_at
- **UserPreference**: id, user_id, context, key, value
- States User: invited -> active -> deactivated
- States UserRole: custom -> system
- `USR-R01` Every backend user belongs to exactly one role and optionally one group; a role carries a permission map that may be overridden per user.
- `USR-R02` Two system roles exist, developer and publisher; system role permissions are locked and cannot be edited through the role form.
- `USR-R03` Permission keys stored by older versions are migrated to current keys via a patch map applied every time permissions are read.
- `USR-R04` A user cannot edit the permissions field on their own account; the field is removed from their user form.
- `USR-R05` Passwords must satisfy a configurable policy covering minimum length and required character classes, validated whenever the password changes.
- `USR-R06` Passwords can be configured to expire after a number of days; expired passwords force the user through a password change gate.
- `USR-R07` Password reset tokens are single-use codes stored on the user with a timestamp and expire after a configurable number of minutes.
- `USR-R08` New users can be created with a generated password and an invitation email sent containing a link to set their own password.
- `USR-R09` Failed login attempts are throttled per account through a throttle record tracking attempts and timestamps.
- `USR-R10` Administrators may only manage users at or below their own role level; when peer management is disabled they can only manage direct reports.
- `USR-R11` Deactivating a user revokes backend access while preserving the account and its audit history.
- `USR-R12` Every backend controller action can write an access log entry capturing user, action, subject, IP and user agent.
- `USR-R13` User preferences store per-user UI state such as list column selections and form layout choices keyed by context.

**Stories:**
- `USR-UC01` [P1] Administrator creates a user, assigns a role and sends an invite (USR-R01, USR-R02, USR-R08, USR-R05)
  - Given an admin creating a user with a role, when saved with send_invite, then an invitation email is sent and the user must set a password meeting policy
  - Given a system role is selected, when the role form opens, then its permissions are disabled for editing
- `USR-UC02` [P1] User signs in and is gated by password state (USR-R05, USR-R06, USR-R09)
  - Given a user whose password is expired, when they sign in, then they are redirected to the password change gate until a compliant password is set
  - Given repeated failed logins, when the throttle threshold is hit, then further attempts are blocked for a cooldown period
- `USR-UC03` [P2] User recovers access via password reset (USR-R07)
  - Given a reset request, when the emailed code is used within the expiry window, then the password can be changed; after expiry or reuse it is rejected
- `USR-UC04` [P2] Administrator manages users within role hierarchy (USR-R01, USR-R04, USR-R10)
  - Given a mid-level admin, when listing users, then only users at or below their role (and direct reports when peer management is off) are manageable
  - Given a user editing their own profile, when the form renders, then the permissions field is absent
- `USR-UC05` [P3] Administrator reviews backend activity (USR-R12, USR-R13)
  - Given a logged backend action, when the access log is queried, then user, action, subject and request metadata are available for audit

## plugins-system (PLG) - Plugin registration, boot lifecycle, per-site disabling, dependency resolution, version history and update management for October modules and plugins.
- **Plugin**: id, namespace, author, name, description, code, folder, version, provider_class, enabled
- **PluginVersion**: id, plugin_id, build, version, description, applied_at
- **Dependency**: plugin_id, depends_on_plugin_id, required_version
- States Plugin: installed -> enabled -> disabled -> updated
- `PLG-R01` Every plugin has a unique namespace identifier and a provider class that registers components, models, routes and assets.
- `PLG-R02` Plugins are loaded then booted through the plugin manager; registration declares extensions while booting activates runtime behavior.
- `PLG-R03` A plugin may declare dependencies on other plugins and the dependency resolver validates them before enabling.
- `PLG-R04` Plugins can be disabled globally or per site definition; a site-disabled plugin does not load for requests matching that site.
- `PLG-R05` Plugin installation, update and rollback run through composer packages plus the update manager, which tracks build numbers and runs plugin migrations.
- `PLG-R06` Each plugin keeps a version history of applied updates so rollbacks can restore a previous build.
- `PLG-R07` Plugin updates ship migration scripts under an updates directory that are executed in order when the plugin version changes.
- `PLG-R08` The update manager authenticates to the October marketplace gateway with a project key and signed requests to fetch plugin details and packages.
- `PLG-R09` System modules and the app itself have independent build numbers and migration/seed routines coordinated by the update manager.
- `PLG-R10` Disabling a plugin is cached so repeated requests do not rescan the plugin registry; the disabled list is invalidated on change.
- `PLG-R11` Plugin registration caches method-based extension lookups to avoid rescanning providers on every request.

**Stories:**
- `PLG-UC01` [P1] Administrator installs and enables a plugin from the marketplace (PLG-R01, PLG-R02, PLG-R03, PLG-R05, PLG-R07)
  - Given a plugin package with a provider class, when installed and enabled, then it registers its components and runs pending update migrations
  - Given a plugin whose dependency is missing, when enabling is attempted, then the dependency resolver reports the failure before activation
- `PLG-UC02` [P1] Administrator disables a plugin for one site only (PLG-R04, PLG-R10)
  - Given a plugin enabled globally but disabled for site B, when a request matches site B, then the plugin does not load; other sites still load it
- `PLG-UC03` [P2] Administrator updates and rolls back a plugin (PLG-R05, PLG-R06, PLG-R07)
  - Given a plugin with recorded versions, when an update is applied, then migrations run and the new build is recorded; when rolled back, then the previous build's migrations determine the state
- `PLG-UC04` [P3] System applies core module migrations during update (PLG-R09)
  - Given a new system build, when the updater runs, then module and app migrations and seeds execute in the defined order

## media-library (MED) - File-based media library with validated paths, extension allow-lists, folder caching, move/copy operations and picker integration for forms.
- **MediaLibraryItem**: path, name, type, size, last_modified, mime_type, is_folder, is_image, dimensions
- **MediaFolder**: path, item_count, children
- `MED-R01` The media library is a folder tree on a configured storage disk; folder listings merge subfolders and files into items.
- `MED-R02` Every path is normalized to a leading-slash form and validated to reject non-UTF-8 input, control characters, reserved filesystem characters and dot-segment traversal.
- `MED-R03` Uploads and writes must pass an extension allow-list; in safe mode, stylesheet source extensions such as less, sass and scss are additionally blocked.
- `MED-R04` Folder listings are cached per folder with a configurable TTL to avoid rescanning the storage disk on every request.
- `MED-R05` File and folder names must be unique within their parent folder; renaming uses a name-exists check that excludes the item itself.
- `MED-R06` Moving a folder copies its whole subtree to the destination; moving a file relocates it and supports rename-on-move.
- `MED-R07` Deleting a folder removes its entire subtree; deleting a file removes only that file.
- `MED-R08` Recursive file search walks all folders and matches the search terms against the item path.
- `MED-R09` Hidden items and dot-prefixed paths can be excluded from listings and are flagged as not visible.
- `MED-R10` Media finder form widgets resolve stored paths back to library items for single or multi selection of files, images and folders.
- `MED-R11` Public media URLs are derived from the configured disk and path; resized image variants are generated on demand.

**Stories:**
- `MED-UC01` [P1] Editor browses, uploads and organizes media files (MED-R01, MED-R02, MED-R03, MED-R05, MED-R06, MED-R07)
  - Given the library root, when listed, then folders and files are returned sorted; when a file is uploaded, then it appears under its folder
  - Given a path containing .. or reserved characters, when any operation runs, then it is rejected before touching the disk
- `MED-UC02` [P2] Editor searches and picks media inside a form widget (MED-R08, MED-R10)
  - Given a search term, when files are searched, then matching items across all folders are returned
  - Given a media finder field, when an item is chosen, then its path is stored on the owning record
- `MED-UC03` [P3] System serves public media and image variants (MED-R11, MED-R04)
  - Given a public media path, when requested, then the file or a resized variant is served from the configured disk

## multisite (SIT) - Multisite support where site definitions select theme, locale and routing context by hostname, URL prefix, locale and role.
- **SiteDefinition**: id, name, app_url, is_custom_url, is_host_restricted, allow_hosts, locale, hard_locale, is_prefixed, route_prefix, theme, is_primary, enabled, role_restrictions
- **SiteGroup**: id, name, site_definitions
- States SiteDefinition: active -> disabled
- `SIT-R01` The primary site is synced automatically and acts as the fallback when no site definition matches a request.
- `SIT-R02` A site definition matches a request by hostname patterns, an optional custom app URL, a route prefix and locale in a defined precedence.
- `SIT-R03` Host patterns support wildcard subdomains converted to regular expressions and matched case-insensitively.
- `SIT-R04` A prefixed site only claims URIs equal to its prefix or starting with prefix/; requests without the prefix are redirected to the prefixed URL.
- `SIT-R05` Route prefixes are stripped before theme routing and re-attached when generating URLs for that site.
- `SIT-R06` A site may restrict itself to specific locales or derive locale from the request; custom locales are validated against configured options.
- `SIT-R07` Site groups organize site definitions and cannot be deleted while still referenced by sites; deleting a group removes its plugin site links.
- `SIT-R08` Plugins and site groups can be linked per site so features are enabled or disabled per site context.
- `SIT-R09` Site definitions can be restricted by backend user role so administrators only see sites matching their role.
- `SIT-R10` Each site resolves its own theme and theme options, so different sites may render different themes.

**Stories:**
- `SIT-UC01` [P1] Request is routed to the correct site definition (SIT-R01, SIT-R02, SIT-R03, SIT-R06)
  - Given a request hostname matching a site allow-host pattern, when routed, then that site definition provides theme, locale and prefix context
  - Given no site matches, when routed, then the primary site definition handles the request
- `SIT-UC02` [P1] Prefixed site serves and generates URLs with its prefix (SIT-R04, SIT-R05)
  - Given site with prefix en, when /blog is requested, then it redirects to /en/blog; when /en/blog is requested, then the theme sees /blog
  - Given a generated page URL for that site, when produced, then the prefix is re-attached
- `SIT-UC03` [P2] Administrator organizes sites into groups and links plugin availability (SIT-R07, SIT-R08)
  - Given a site group used by sites, when deletion is attempted, then it is rejected until the sites are reassigned
  - Given a plugin linked to a site group, when a request resolves a site in that group, then the plugin is available only there
- `SIT-UC04` [P3] Different sites render different themes and locales (SIT-R10, SIT-R06)
  - Given two site definitions with different themes, when each serves a page, then each renders its own theme with its own locale

## Non-functional
- `NF01` Media folder listings are cached with a configurable TTL so repeated browsing does not rescan the storage disk.
- `NF02` Plugin disabled lists and registration lookups are cached to avoid rescanning providers per request.
- `NF03` Password reset tokens expire after a configurable number of minutes and reset codes are single-use.
- `NF04` Submission spam protection rejects repeat posts from the same IP within a configurable window.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit e6ae09c90e1b92eeddb032776a4cedfe205ddb1d on branch 4.x; coverage is partial and focuses on the six extracted domains.
- `A02` October CMS 4.x core modules are distributed under a proprietary EULA while the underlying Rain framework is a separate dependency not vendored in this repo.
- `A03` Tailor submission statuses are described abstractly as received, rejected or notified; exact status codes are blueprint-configurable.

## Constraints
- **team**: October CMS open-source community (octobercms/october, 4.x branch)
- **deadline**: na: community CMS project without a delivery deadline
- **budget_monthly**: na: self-hosted open-source CMS without hosting budget
- **infra_allowed**: ['PHP 8.2+ with Laravel 12', 'MySQL/MariaDB, PostgreSQL or SQLite via Laravel', 'composer package manager', 'local or remote filesystem disks for media', 'single-node web deployment']
- **infra_forbidden**: ['Node.js runtime as a hard requirement', 'mandatory Redis dependency', 'kubernetes as a required runtime']

## Technical plan
- **app**: Laravel 12 / PHP 8.2 application (October CMS 4.x) serving frontend theme pages and backend ajax controllers
- **theme**: file-based Twig themes with ini page configs, PHP lifecycle sections and plugin-registered components
- **content**: Tailor blueprints generating dedicated database tables for entries, globals, submissions and imports/exports
- **users**: backend user accounts with roles, permission maps, throttling and access logs
- **media**: Laravel filesystem disks backing the media library with cached folder listings (NF01)
- **plugins**: composer packages plus an update manager that tracks builds, runs migrations and fetches from the October marketplace gateway (PLG-R08)
- `D01` Keep themes as files on disk (manifest, pages, layouts, partials, assets) instead of database-stored templates
  - because: CMS-R01/R02 require themes to version with code and inherit from parent themes, which file layout expresses naturally
  - rejected: database-driven page and layout storage
  - accepted_loss: theme editing requires filesystem access or a file manager, and caching must be invalidated on file changes (CMS-R12)
  - revisit_when: non-technical editors need to create themes without filesystem access
- `D02` Generate a dedicated database table per Tailor blueprint rather than an EAV or JSON document store
  - because: TAL-R01/R02 require schema migrations that propose column changes against a real table per content type
  - rejected: single JSON column per blueprint or generic EAV tables
  - accepted_loss: each schema needs its own migration lifecycle and table management
  - revisit_when: blueprint count makes per-table migrations a bottleneck
- `D03` Resolve plugin and theme installs through composer packages coordinated by the update manager with per-plugin version history
  - because: PLG-R05/R06/R07 require ordered update migrations and rollback to previous builds
  - rejected: direct file copying or a single mutable plugin directory
  - accepted_loss: updates depend on composer and the marketplace gateway being reachable
  - revisit_when: offline-first updates become a requirement
- `D04` Cache media folder listings and plugin disabled/registration lookups with invalidation on change
  - because: NF01/NF02 require avoiding disk rescans and provider rescans on every request
  - rejected: reading the filesystem and plugin registry on each request
  - accepted_loss: cache invalidation bugs can serve stale listings until TTL or explicit flush
  - revisit_when: cache staleness causes user-visible inconsistencies

## Data model
- **User**: id, first_name, last_name, login, email, password, role_id, group_id, permissions, is_activated, is_password_expired, password_changed_at, reset_password_at, language
  - role_id -> UserRole (many-to-one)
  - group_id -> UserGroup (many-to-one)
- **UserRole**: id, code, name, description, permissions, is_system
  - role_id -> User (one-to-many)
- **UserGroup**: id, name, users_count
  - group_id -> User (one-to-many)
- **UserThrottle**: id, user_id, throttle_key, attempts, last_attempt_at
  - user_id -> User (many-to-one)
- **AccessLog**: id, user_id, action, subject_type, subject_id, ip_address, user_agent, created_at
  - user_id -> User (many-to-one)
- **UserPreference**: id, user_id, context, key, value
  - user_id -> User (many-to-one)
- **Theme**: folder, name, code, description, author, homepage, parent_theme, config
  - parent_theme -> Theme (many-to-one)
  - folder -> Page (one-to-many)
  - folder -> Layout (one-to-many)
  - folder -> Partial (one-to-many)
- **Page**: file_path, title, url, layout, ini_section, markup, php_section, css_section, js_section, view_bag
  - folder -> Theme (many-to-one)
  - layout -> Layout (many-to-one)
- **Layout**: file_path, title, markup, sections, parent_layout
  - folder -> Theme (many-to-one)
  - parent_layout -> Layout (many-to-one)
- **Partial**: file_path, name, markup, parameters
  - folder -> Theme (many-to-one)
- **Component**: name, owner, properties, partials, ajax_handlers, lifecycle_hooks
  - owner -> Plugin (many-to-one)
- **MediaLibraryItem**: path, name, type, size, last_modified, mime_type, is_folder, is_image, dimensions
  - path -> MediaFolder (many-to-one)
- **MediaFolder**: path, item_count, children
  - path -> MediaLibraryItem (one-to-many)
- **SiteDefinition**: id, name, app_url, is_custom_url, is_host_restricted, allow_hosts, locale, hard_locale, is_prefixed, route_prefix, theme, is_primary, enabled, role_restrictions
  - theme -> Theme (many-to-one)
  - site_definitions -> SiteGroup (many-to-many)
- **SiteGroup**: id, name, site_definitions
  - site_definitions -> SiteDefinition (many-to-many)
- **Plugin**: id, namespace, author, name, description, code, folder, version, provider_class, enabled
  - plugin_id -> PluginVersion (one-to-many)
  - plugin_id -> Dependency (one-to-many)
- **PluginVersion**: id, plugin_id, build, version, description, applied_at
  - plugin_id -> Plugin (many-to-one)
- **Dependency**: plugin_id, depends_on_plugin_id, required_version
  - plugin_id -> Plugin (many-to-one)
  - depends_on_plugin_id -> Plugin (many-to-one)
- **ContentSchema**: uuid, blueprint_handle, table_name, fields, groups, multisite, soft_delete
  - blueprint_uuid -> EntryRecord (one-to-many)
  - blueprint_uuid -> GlobalRecord (one-to-many)
  - blueprint_uuid -> SubmissionRecord (one-to-many)
- **EntryRecord**: id, blueprint_uuid, title, slug, content_group, published_at, published_at_date, expired_at, status_code, is_enabled, parent_id, draft_mode, site_id
  - blueprint_uuid -> ContentSchema (many-to-one)
  - parent_id -> EntryRecord (many-to-one)
  - site_id -> SiteDefinition (many-to-one)
- **GlobalRecord**: id, blueprint_uuid, title, values
  - blueprint_uuid -> ContentSchema (many-to-one)
- **SingleRecord**: id, blueprint_uuid, values
  - blueprint_uuid -> ContentSchema (many-to-one)
- **SubmissionRecord**: id, blueprint_uuid, uuid, data, status_code, ip_address, submitted_at
  - blueprint_uuid -> ContentSchema (many-to-one)
- **PreviewToken**: id, token, table_name, record_id, expires_at
  - record_id -> EntryRecord (many-to-one)
- **RecordImport**: id, blueprint_uuid, file, status, results
  - blueprint_uuid -> ContentSchema (many-to-one)
- **RecordExport**: id, blueprint_uuid, format, file, filters
  - blueprint_uuid -> ContentSchema (many-to-one)

## Contracts
- Contract `page_render` [screen] cms-theme -> visitor clients (CMS-R02, CMS-R03, CMS-R04, CMS-R05, CMS-R08, CMS-R09, CMS-R12)
- Contract `backend_ajax` [http] backend users -> backend-users -> tailor-content -> media-library -> cms-theme (USR-R01, USR-R04, USR-R10, TAL-R11, MED-R03, CMS-R10)
  - idempotency: backend actions are request-scoped; destructive operations use explicit form submissions rather than blind retries
  - on_failure: validation failures render form errors inline; access denials return 403 without mutating state
- Contract `submission_notify` [event] tailor-content -> SMTP email servers (TAL-R08, TAL-R09, TAL-R10, NF04)
  - idempotency: each accepted submission sends one notification keyed by the submission record uuid
  - on_failure: a failed notification does not lose the submission record; the record stays stored for retry or manual resend
- Contract `user_invite` [event] backend-users -> SMTP email servers (USR-R07, USR-R08)
  - idempotency: invitation emails are keyed by the reset code stored on the user, so resending replaces rather than duplicates
  - on_failure: if the mail send fails the user record remains created and the invite can be resent
- Contract `marketplace_gateway` [http] plugins-system -> October marketplace (PLG-R05, PLG-R08, PLG-R09)
  - idempotency: package fetches and update checks are read-only against the gateway; installs are keyed by plugin namespace and version
  - on_failure: a missing project key or unreachable gateway leaves installed plugins untouched and reports the update as failed
- Contract `record_io` [job] backend users -> tailor-content (TAL-R11)
  - idempotency: import rows are validated per row and reported individually; re-running an import creates a new RecordImport record
  - on_failure: a failed import or export is recorded on the job record with per-row results instead of aborting silently

---
Gate status: OK
