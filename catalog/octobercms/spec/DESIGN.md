# Design (generated; do not edit)

> File-based CMS on Laravel where developers build themes with pages, layouts, partials and plugin components, and editors manage structured content, media and backend users.  (size M)

## Architecture

**Stack:**

- **app**: Laravel 12 / PHP 8.2 application (October CMS 4.x) serving frontend theme pages and backend ajax controllers
- **theme**: file-based Twig themes with ini page configs, PHP lifecycle sections and plugin-registered components
- **content**: Tailor blueprints generating dedicated database tables for entries, globals, submissions and imports/exports
- **users**: backend user accounts with roles, permission maps, throttling and access logs
- **media**: Laravel filesystem disks backing the media library with cached folder listings (NF01)
- **plugins**: composer packages plus an update manager that tracks builds, runs migrations and fetches from the October marketplace gateway (PLG-R08)

**Structure:**

- `app/: Laravel application core and modules`
- `modules/: October core modules (backend, cms, tailor, media, system, editor)`
- `plugins/: installable plugin packages`
- `themes/: file-based theme directories`

**External systems:**

- visitor clients
- backend users
- October marketplace
- SMTP email servers

## Decisions

### D01: Keep themes as files on disk (manifest, pages, layouts, partials, assets) instead of database-stored templates

**Because:** CMS-R01/R02 require themes to version with code and inherit from parent themes, which file layout expresses naturally

**Rejected:** database-driven page and layout storage

**Accepted loss:** theme editing requires filesystem access or a file manager, and caching must be invalidated on file changes (CMS-R12)

**Revisit when:** non-technical editors need to create themes without filesystem access

### D02: Generate a dedicated database table per Tailor blueprint rather than an EAV or JSON document store

**Because:** TAL-R01/R02 require schema migrations that propose column changes against a real table per content type

**Rejected:** single JSON column per blueprint or generic EAV tables

**Accepted loss:** each schema needs its own migration lifecycle and table management

**Revisit when:** blueprint count makes per-table migrations a bottleneck

### D03: Resolve plugin and theme installs through composer packages coordinated by the update manager with per-plugin version history

**Because:** PLG-R05/R06/R07 require ordered update migrations and rollback to previous builds

**Rejected:** direct file copying or a single mutable plugin directory

**Accepted loss:** updates depend on composer and the marketplace gateway being reachable

**Revisit when:** offline-first updates become a requirement

### D04: Cache media folder listings and plugin disabled/registration lookups with invalidation on change

**Because:** NF01/NF02 require avoiding disk rescans and provider rescans on every request

**Rejected:** reading the filesystem and plugin registry on each request

**Accepted loss:** cache invalidation bugs can serve stale listings until TTL or explicit flush

**Revisit when:** cache staleness causes user-visible inconsistencies


## Data Model

### User

Fields: id, first_name, last_name, login, email, password, role_id, group_id, permissions, is_activated, is_password_expired, password_changed_at, reset_password_at, language

Relations:
- `role_id` → **UserRole** (many-to-one)
- `group_id` → **UserGroup** (many-to-one)
### UserRole

Fields: id, code, name, description, permissions, is_system

Relations:
- `role_id` → **User** (one-to-many)
### UserGroup

Fields: id, name, users_count

Relations:
- `group_id` → **User** (one-to-many)
### UserThrottle

Fields: id, user_id, throttle_key, attempts, last_attempt_at

Relations:
- `user_id` → **User** (many-to-one)
### AccessLog

Fields: id, user_id, action, subject_type, subject_id, ip_address, user_agent, created_at

Relations:
- `user_id` → **User** (many-to-one)
### UserPreference

Fields: id, user_id, context, key, value

Relations:
- `user_id` → **User** (many-to-one)
### Theme

Fields: folder, name, code, description, author, homepage, parent_theme, config

Relations:
- `parent_theme` → **Theme** (many-to-one)
- `folder` → **Page** (one-to-many)
- `folder` → **Layout** (one-to-many)
- `folder` → **Partial** (one-to-many)
### Page

Fields: file_path, title, url, layout, ini_section, markup, php_section, css_section, js_section, view_bag

Relations:
- `folder` → **Theme** (many-to-one)
- `layout` → **Layout** (many-to-one)
### Layout

Fields: file_path, title, markup, sections, parent_layout

Relations:
- `folder` → **Theme** (many-to-one)
- `parent_layout` → **Layout** (many-to-one)
### Partial

Fields: file_path, name, markup, parameters

Relations:
- `folder` → **Theme** (many-to-one)
### Component

Fields: name, owner, properties, partials, ajax_handlers, lifecycle_hooks

Relations:
- `owner` → **Plugin** (many-to-one)
### MediaLibraryItem

Fields: path, name, type, size, last_modified, mime_type, is_folder, is_image, dimensions

Relations:
- `path` → **MediaFolder** (many-to-one)
### MediaFolder

Fields: path, item_count, children

Relations:
- `path` → **MediaLibraryItem** (one-to-many)
### SiteDefinition

Fields: id, name, app_url, is_custom_url, is_host_restricted, allow_hosts, locale, hard_locale, is_prefixed, route_prefix, theme, is_primary, enabled, role_restrictions

Relations:
- `theme` → **Theme** (many-to-one)
- `site_definitions` → **SiteGroup** (many-to-many)
### SiteGroup

Fields: id, name, site_definitions

Relations:
- `site_definitions` → **SiteDefinition** (many-to-many)
### Plugin

Fields: id, namespace, author, name, description, code, folder, version, provider_class, enabled

Relations:
- `plugin_id` → **PluginVersion** (one-to-many)
- `plugin_id` → **Dependency** (one-to-many)
### PluginVersion

Fields: id, plugin_id, build, version, description, applied_at

Relations:
- `plugin_id` → **Plugin** (many-to-one)
### Dependency

Fields: plugin_id, depends_on_plugin_id, required_version

Relations:
- `plugin_id` → **Plugin** (many-to-one)
- `depends_on_plugin_id` → **Plugin** (many-to-one)
### ContentSchema

Fields: uuid, blueprint_handle, table_name, fields, groups, multisite, soft_delete

Relations:
- `blueprint_uuid` → **EntryRecord** (one-to-many)
- `blueprint_uuid` → **GlobalRecord** (one-to-many)
- `blueprint_uuid` → **SubmissionRecord** (one-to-many)
### EntryRecord

Fields: id, blueprint_uuid, title, slug, content_group, published_at, published_at_date, expired_at, status_code, is_enabled, parent_id, draft_mode, site_id

Relations:
- `blueprint_uuid` → **ContentSchema** (many-to-one)
- `parent_id` → **EntryRecord** (many-to-one)
- `site_id` → **SiteDefinition** (many-to-one)
### GlobalRecord

Fields: id, blueprint_uuid, title, values

Relations:
- `blueprint_uuid` → **ContentSchema** (many-to-one)
### SingleRecord

Fields: id, blueprint_uuid, values

Relations:
- `blueprint_uuid` → **ContentSchema** (many-to-one)
### SubmissionRecord

Fields: id, blueprint_uuid, uuid, data, status_code, ip_address, submitted_at

Relations:
- `blueprint_uuid` → **ContentSchema** (many-to-one)
### PreviewToken

Fields: id, token, table_name, record_id, expires_at

Relations:
- `record_id` → **EntryRecord** (many-to-one)
### RecordImport

Fields: id, blueprint_uuid, file, status, results

Relations:
- `blueprint_uuid` → **ContentSchema** (many-to-one)
### RecordExport

Fields: id, blueprint_uuid, format, file, filters

Relations:
- `blueprint_uuid` → **ContentSchema** (many-to-one)

## Interfaces

### `page_render` [screen]

**Flow:** cms-theme → visitor clients

**Rules:** CMS-R02, CMS-R03, CMS-R04, CMS-R05, CMS-R08, CMS-R09, CMS-R12

### `backend_ajax` [http]

**Flow:** backend users → backend-users → tailor-content → media-library → cms-theme

**Rules:** USR-R01, USR-R04, USR-R10, TAL-R11, MED-R03, CMS-R10

**Idempotency:** backend actions are request-scoped; destructive operations use explicit form submissions rather than blind retries

**On failure:** validation failures render form errors inline; access denials return 403 without mutating state

### `submission_notify` [event]

**Flow:** tailor-content → SMTP email servers

**Rules:** TAL-R08, TAL-R09, TAL-R10, NF04

**Idempotency:** each accepted submission sends one notification keyed by the submission record uuid

**On failure:** a failed notification does not lose the submission record; the record stays stored for retry or manual resend

### `user_invite` [event]

**Flow:** backend-users → SMTP email servers

**Rules:** USR-R07, USR-R08

**Idempotency:** invitation emails are keyed by the reset code stored on the user, so resending replaces rather than duplicates

**On failure:** if the mail send fails the user record remains created and the invite can be resent

### `marketplace_gateway` [http]

**Flow:** plugins-system → October marketplace

**Rules:** PLG-R05, PLG-R08, PLG-R09

**Idempotency:** package fetches and update checks are read-only against the gateway; installs are keyed by plugin namespace and version

**On failure:** a missing project key or unreachable gateway leaves installed plugins untouched and reports the update as failed

### `record_io` [job]

**Flow:** backend users → tailor-content

**Rules:** TAL-R11

**Idempotency:** import rows are validated per row and reported individually; re-running an import creates a new RecordImport record

**On failure:** a failed import or export is recorded on the job record with per-row results instead of aborting silently


---
*Generated by `CHECK report` from `plan.yaml` — edit the source, not this file.*

