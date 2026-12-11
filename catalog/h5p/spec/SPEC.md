# Spec (generated; do not edit)

**H5P PHP core library that lets CMS integrations (Drupal, WordPress, custom frameworks) validate, store, render, upgrade and share interactive HTML5 content packages.**  (size L)

**Users:** admin: Site administrator who can install/update libraries, configure hub registration and manage content through the host CMS; author: Content creator who uploads .h5p packages, edits content params and metadata and exports content; viewer: End user who views published H5P content and may download, embed or copy it subject to display options and permissions

**Scope:** H5P package (.h5p zip) validation: structure, JSON schemas, file whitelists, size limits and dependency completeness; library lifecycle: install, patch upgrades, dependency typing and weight ordering, cached asset invalidation; content lifecycle: insert/update, params filtering against semantics, dependency resolution, slug generation, copy and delete; display options and per-content permissions for frame, download, embed, copyright, about and copy; H5P Hub integration: site registration, usage statistics, content type cache, content publish/unpublish; H5P event taxonomy for content, results, settings and library actions with log levels and stats counters

**Out of scope:** host CMS integration code (Drupal/WordPress modules implementing H5PFrameworkInterface); H5P content type and library JavaScript implementations themselves; editor UI behavior beyond semantics-driven validation; user results/xAPI statement storage beyond the event counters defined here; hub server-side implementation

## packaging (PAC) - Validation of uploaded .h5p packages - zip structure, JSON schemas, file whitelists, size limits, library folder rules and dependency completeness.
- **H5PPackage**: title, language, main_library, embed_types, preloaded_dependencies, dynamic_dependencies, content_type, license
- **LibraryPackage**: machine_name, title, major_version, minor_version, patch_version, runnable, semantics, language_files, preloaded_js, preloaded_css, core_api
- **ValidationIssue**: code, message, severity
- States H5PPackage: uploaded -> validated -> stored | rejected
- `PAC-R01` An upload must carry the .h5p extension and be a readable zip archive; the temporary package file and extraction tree are deleted on every failure path.
- `PAC-R02` Each file inside the package must not exceed the configured max file size and the total uncompressed size must not exceed the configured max total size.
- `PAC-R03` Files and folders whose name starts with '.' or '_' are skipped during both validation and extraction.
- `PAC-R04` A content package requires a valid h5p.json and content/content.json; h5p.json must satisfy the required schema (title up to 255 chars, language pattern, mainLibrary name, embedTypes limited to iframe and div) plus optional license, authors and dependency fields.
- `PAC-R05` Files under content/ are checked against the content file whitelist and library files against the extended library whitelist by extension, unless file checking is disabled by configuration.
- `PAC-R06` Every library folder must contain a valid library.json (machineName, major/minor/ patch versions, runnable flag), an optional valid semantics.json, language files matching the language-code naming pattern, and every preloadedJs/preloadedCss path must exist on disk.
- `PAC-R07` A library folder name must equal the machineName or machineName-majorVersion. minorVersion read from library.json.
- `PAC-R08` All dependencies declared by included libraries and by h5p.json (preloaded, dynamic and editor) must resolve to libraries inside the package or already installed; unresolved dependencies fail validation unless the main library itself has an upgrade.
- `PAC-R09` A library declaring a coreApi requirement newer than the installed core API version is rejected with an api-version-unsupported error.
- `PAC-R10` New library installation inside a package requires the update-libraries permission; without it library folders are not installed and missing-library errors are reported.
- `PAC-R11` Upgrade-only validation keeps just the already-installed libraries plus any newly required dependencies, ignoring unrelated bundled libraries.
- `PAC-R12` Validation failures are reported to the host through error messages carrying stable codes (e.g. missing-h5p-extension, not-in-whitelist, missing-required-library) while informational messages report non-fatal conditions.

**Stories:**
- `PAC-UC01` [P1] Author uploads a complete .h5p content package (PAC-R01, PAC-R04, PAC-R08)
  - Given a zip with .h5p extension containing h5p.json, content/content.json and all required libraries, when validated, then the package is accepted for storage
- `PAC-UC02` [P1] Author uploads a package that misses a dependency (PAC-R08, PAC-R10)
  - Given a package whose library requires an absent dependency, when validated, then it is rejected with missing-required-library unless the user may update libraries
- `PAC-UC03` [P2] Admin installs a library-only package (PAC-R06, PAC-R07, PAC-R09)
  - Given a package with skipContent, when validated, then library folders are checked for library.json, folder naming and coreApi compatibility

## libraries (LIB) - H5P library lifecycle - versioning by machineName and major.minor, patch upgrades, typed dependency resolution with load weights, and cache invalidation for dependent content.
- **Library**: id, machine_name, title, major_version, minor_version, patch_version, runnable, embed_types, fullscreen, core_api, semantics
- **LibraryDependency**: library_id, machine_name, major_version, minor_version, dependency_type, weight
- **CachedAsset**: key, library_id, files
- States Library: installed -> updated | removed
- `LIB-R01` A library is identified by machineName plus major and minor version; the patch version upgrades in place while a different major or minor version is stored as a separate library record.
- `LIB-R02` Saving a package stores each new or upgraded library folder through the file storage interface, persists its data and rewrites its preloaded, dynamic and editor dependency records.
- `LIB-R03` An uploaded library replaces the installed one only when it has the same major and minor version and a strictly newer patch version; older or equal packages are skipped without touching dependencies.
- `LIB-R04` Installing or updating a library deletes cached asset bundles that reference it and clears filtered parameters plus cached export files for every content using it.
- `LIB-R05` Dependency resolution is recursive over preloaded, dynamic and editor types, assigns each dependency a load weight in traversal order, and reports missing-library-dependency errors for unresolvable entries.
- `LIB-R06` Preloaded dependencies of an editor dependency are promoted to editor dependencies so editor-only code never leaks into the runtime bundle.
- `LIB-R07` Dependencies are deduplicated by type plus machineName, so the same library may be tracked once per dependency type.
- `LIB-R08` Candidate upgrade versions for a library are those with a higher major version or the same major with a higher minor version; patch-only differences are not offered.
- `LIB-R09` Library version equality ignores patch version - same machineName, major and minor means the same library for dependency matching.
- `LIB-R10` In development mode libraries may be loaded from a filesystem development path instead of the database, letting authors test unreleased library code.
- `LIB-R11` Library strings use the form "machineName major.minor" and folder names use "machineName-major.minor" optionally suffixed with ".patchVersion".
- `LIB-R12` Deleting a library removes its record and dependencies; content usage records keep pointing at the library id until content is re-filtered or deleted.

**Stories:**
- `LIB-UC01` [P1] Admin installs a new library bundled in a package (LIB-R01, LIB-R02, LIB-R05)
  - Given a valid library folder, when the package is saved, then the library record, its files and typed dependency rows exist and dependent content caches are invalidated
- `LIB-UC02` [P1] Admin uploads a patch release of an installed library (LIB-R03, LIB-R04)
  - Given an installed library at patch N, when a package with same major.minor and patch N+1 arrives, then files and record are replaced and dependent content is re-filtered
- `LIB-UC03` [P2] System resolves the full dependency tree for content rendering (LIB-R05, LIB-R06, LIB-R07)
  - Given a content type with nested dependencies, when dependencies are resolved, then a flat weighted list is produced with editor subtrees marked as editor type

## content (CON) - H5P content lifecycle - params filtering against library semantics, dependency and addon resolution, slug generation, caching, copy, export and delete.
- **Content**: id, title, library, params, filtered, filtered_hash, slug, metadata, disable, main_library_version
- **ContentDependency**: content_id, library_id, dependency_type, weight
- **ContentExport**: filename, content_id
- `CON-R01` Content stores its params as a JSON string plus a reference to its main library (machineName with major and minor version) resolved from the package h5p.json preloadedDependencies matching mainLibrary.
- `CON-R02` On every save the raw params are validated and filtered against the main library semantics; fields not declared in the semantics are dropped from the stored output.
- `CON-R03` Text semantics strip disallowed HTML tags and style attributes via an allowlist; text fields without tag semantics are HTML-escaped, and values may be truncated to maxLength or blanked when they fail an optional regexp.
- `CON-R04` Filtered params are cached on the content record with a sha256 filtered_hash; when the cached filtered value exists and exports are not required, filtering is skipped.
- `CON-R05` When filtered params change, the content's library usage is recomputed, its user data is reset, a slug is generated if missing and the cached export file is rebuilt.
- `CON-R06` A content slug is the slugified title plus a numeric suffix, incremented until the slug is reported available by the framework.
- `CON-R07` Copying content clones its file directory to the new id and copies its library usage records so both versions share the same dependency set.
- `CON-R08` Deleting content removes its file directory, its cached export file named slug-id.h5p (or id.h5p) and all content data rows.
- `CON-R09` Addons whose configured text regex matches anywhere in the content params inject their library as a preloaded dependency, at most once per addon.
- `CON-R10` Loading content validates and filters its metadata fields (title, authors, license, years, source, comments) and reshapes the stored library columns into a library object.
- `CON-R11` The resolved dependency set of content is persisted as library usage rows so the system knows exactly which library versions each content requires.
- `CON-R12` The embed type defaults to div when the content requests div and the library supports it, otherwise it falls back to iframe.
- `CON-R13` Content can carry a disable bitmask controlling frame, download, embed, copyright and about display options independently of site defaults.

**Stories:**
- `CON-UC01` [P1] Author uploads new interactive content (CON-R01, CON-R02, CON-R11)
  - Given a valid package, when saved, then content references its main library, params are filtered and library usage rows record the resolved dependencies
- `CON-UC02` [P1] Author edits existing content params (CON-R04, CON-R05)
  - Given content with cached filtered params, when params change, then filtering reruns, user data resets, slug and export file are regenerated
- `CON-UC03` [P2] Author duplicates content for reuse (CON-R07)
  - Given existing content, when copied to a new id, then files and library usage are cloned under the new id
- `CON-UC04` [P2] System renders content for a viewer (CON-R10, CON-R12)
  - Given stored content, when loaded, then metadata is validated and the embed type is chosen from content preference and library support

## display (DSP) - Display options and content permissions - the bitmask that hides frame, download, embed, copyright and about controls, site-level option overrides and permission bits checked through the host framework.
- **DisplayOption**: frame, download, embed, copyright, about, copy
- **ContentPermission**: download_h5p, embed_h5p, create_restricted, update_libraries, install_recommended, copy_h5p
- `DSP-R01` A content disable value is a bitmask where frame=1, download=2, embed=4, copyright=8 and about=16 disable the corresponding viewer control.
- `DSP-R02` Each display option has a behaviour - never show, always show, controlled by author with a default on or off, or controlled by permissions.
- `DSP-R03` Site-level options set to always show or never show force the download and embed options regardless of per-content author settings.
- `DSP-R04` Viewer display options are computed by combining the content disable mask, site option overrides and the requesting user's permissions.
- `DSP-R05` Editor display options expose only the toggles the author is allowed to change and record the current effective state for each option.
- `DSP-R06` The copy/reuse option is enabled only when the framework reports the copy permission for that content.
- `DSP-R07` Content permissions are discrete bits - download h5p, embed h5p, create restricted, update libraries, install recommended libraries and copy h5p - evaluated through the host framework hasPermission hook per content id.
- `DSP-R08` A library may restrict its embed types to iframe and/or div and declare fullscreen support; these capabilities bound what viewers can do with the content.
- `DSP-R09` Storable display options are converted back into a single integer bitmask for persistence, with forced site options written as their effective boolean.

**Stories:**
- `DSP-UC01` [P1] Author restricts download and embed on a piece of content (DSP-R01, DSP-R05)
  - Given editable display options, when the author disables download and embed, then the stored mask sets bits 2 and 4 and viewers no longer see those controls
- `DSP-UC02` [P1] Viewer sees only permitted controls (DSP-R03, DSP-R04, DSP-R07)
  - Given site options forcing download off and a user without copy permission, when view options are computed, then download and copy are hidden
- `DSP-UC03` [P2] Admin configures global display behavior (DSP-R02, DSP-R03, DSP-R09)
  - Given site option always-show for embed, when options are stored, then embed is forced on for every content regardless of author choice

## hub (HUB) - H5P Hub integration - site registration with uuid, usage statistics opt-in, content type metadata cache, and content publish/retrieve/unpublish over authenticated endpoints.
- **HubSite**: uuid, hub_secret, platform_name, platform_version, h5p_version, site_type, disabled
- **HubContent**: hub_id, title, published, files, content_type
- **ContentTypeCache**: machine_name, metadata, lang, checked_at
- States HubContent: unpublished -> published -> unpublished
- `HUB-R01` On first hub contact the site posts platform data (name, versions, site type, core API version) to the sites endpoint and stores the returned uuid as site_uuid; a failed registration disables the hub with an error message.
- `HUB-R02` Hub API calls authenticate with a Basic header of base64(site_uuid:hub_secret); missing uuid or secret produces a dedicated error.
- `HUB-R03` Usage statistics (installed libraries, content counts and event counters) are sent to the hub only when the send_usage_statistics option is enabled; otherwise only registration data is sent.
- `HUB-R04` The hub response updates the local content type cache, and library tutorial URLs are stored per machineName for editor use.
- `HUB-R05` Hub endpoints are fixed paths - content-types, sites, metadata, contents and account registration - under the hub-api.h5p.org domain.
- `HUB-R06` Publishing content posts data plus files to the contents endpoint, switching to a PUT with _method override when updating an existing hub content id.
- `HUB-R07` Retrieving hub content by id returns 404 as "not shared on the OER Hub" info with a null result; other failures raise a communication exception.
- `HUB-R08` Unpublishing sets published=0 through a PUT to the content endpoint and reports success only on HTTP 200.
- `HUB-R09` Hub metadata is cached per language together with a checked timestamp so repeated lookups do not hit the network.
- `HUB-R10` Failing server setup requirements (ZipArchive, mbstring, PHP version, write access, SSL) automatically disable hub communication until an admin re-enables it in settings.

**Stories:**
- `HUB-UC01` [P1] Site registers itself with the H5P Hub (HUB-R01, HUB-R02)
  - Given no stored site_uuid, when hub libraries are fetched, then registration data is posted, the returned uuid is persisted and subsequent calls carry the Basic header
- `HUB-UC02` [P2] Author publishes content to the OER hub (HUB-R06, HUB-R03)
  - Given registered site credentials, when content is published, then data and files are posted and usage statistics are included only if opted in
- `HUB-UC03` [P2] Admin disables hub after setup failure (HUB-R10)
  - Given missing SSL or ZipArchive, when setup is checked, then hub_is_enabled is cleared and errors explain how to re-enable

## events (EVT) - H5P event taxonomy - typed events for content, results, settings and library actions with configurable log levels, statistics counters and host-delegated persistence.
- **H5PEvent**: type, sub_type, content_id, content_title, library_name, library_version, created_at
- **EventStat**: counter, value
- `EVT-R01` Events are typed as content, results, settings or library, each with documented subtypes such as create, update, upgrade, delete, embed, shortcode insert and set.
- `EVT-R02` The static log level controls persistence - none logs nothing, all logs everything, and actions (the default) logs only content create/update/upgrade/delete variants and library create/update.
- `EVT-R03` Statistics counters increment for content shortcode inserts, library loads in the editor, results page views for content, and every logged action regardless of level.
- `EVT-R04` Each event record carries created_at timestamp, type, sub_type, content id, content title, library name and library version, with empty values normalized to empty string or zero rather than null.
- `EVT-R05` A static log_time value of 30 days expresses the intended retention window for event records.
- `EVT-R06` Persistence is abstract - save() and saveStats() must be implemented by the host integration, and the core supplies ready-made data and format arrays.
- `EVT-R07` Creating an event instance automatically triggers save and/or saveStats depending on the event classification, so callers never persist manually.

**Stories:**
- `EVT-UC01` [P1] System records a content lifecycle action (EVT-R01, EVT-R02, EVT-R04)
  - Given default log level actions, when content is created via upload, then an event with type content and sub_type create upload is persisted with content and library fields
- `EVT-UC02` [P2] Host consumes aggregated usage statistics (EVT-R03, EVT-R06)
  - Given events flowing through the system, when stats are counted, then shortcode inserts, editor library loads, results views and actions increment counters the host can read

## Non-functional
- `NF01` Uploaded packages are bounded by configurable maxFileSize per file and maxTotalSize for the whole archive; files or folders starting with '.' or '_' are skipped during extraction.
- `NF02` Package validation requires PHP ZipArchive and mbstring; missing either aborts validation and upload with a dedicated error code.
- `NF03` Content params are filtered through library semantics on every save - unknown fields are dropped, text is XSS-filtered against allowed tags and styles, and filtered output is cached with a sha256 hash for change detection.
- `NF04` Library identity is machineName plus major.minor version; patch version upgrades in place while a different major or minor version is a separate library record.
- `NF05` Hub communication is disabled automatically when server requirements (ZipArchive, mbstring, PHP version, write access, SSL) fail, and can be re-enabled from settings.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream h5p/h5p-php-library at commit 8cafe4ddb3c586014152b672908027a61197a6fc on branch master.
- `A02` Only the core PHP classes in the repository root (H5PValidator, H5PStorage, H5PExport, H5PCore, H5PContentValidator, H5PMetadata, H5PEventBase, file storage) are extracted; the bundled JS/CSS client runtime and fonts are out of scope.
- `A03` Authorization decisions are delegated to the host framework through H5PFrameworkInterface::hasPermission and mayUpdateLibraries; the spec describes the permission model the core expects rather than a concrete user store.

## Constraints
- **team**: h5p/h5p-php-library maintainers plus community contributors
- **deadline**: na: upstream follows a rolling release cadence with no fixed deadline
- **budget_monthly**: na: open-source library without a hosting budget
- **infra_allowed**: ['PHP runtime with the ZipArchive and mbstring extensions', 'a writable content storage directory via the file storage interface', 'a host CMS implementing H5PFrameworkInterface for persistence and permissions']
- **infra_forbidden**: ['Kafka', 'Elasticsearch']

## Technical plan
- **language**: PHP core library (H5P* classes in the repository root)
- **storage**: file storage through H5PFileStorageInterface; metadata delegated to the host CMS database
- **interface**: H5PFrameworkInterface implemented by the host CMS (Drupal, WordPress, custom)
- **packaging**: .h5p zip validation, whitelist extraction and library installation
- **hub**: HTTPS REST client for site registration, usage stats and content publish on the H5P Hub
- **assets**: cached JS/CSS bundles per library version, invalidated on library changes
- `D01` Delegate persistence, permissions and user storage to the host CMS through H5PFrameworkInterface
  - because: A03 records that the library ships no user store or auth; hasPermission and mayUpdateLibraries keep it CMS-agnostic
  - rejected: a built-in database schema and account system inside the library
  - accepted_loss: every behavior depends on the correctness of the host implementation
  - revisit_when: na: framework delegation is the library's core contract
- `D02` Filter content params through library semantics and cache the result with a sha256 filtered_hash
  - because: CON-R03 strips disallowed markup via an allowlist and CON-R04 skips refiltering while the hash is unchanged
  - rejected: storing and serving raw author params without semantic filtering
  - accepted_loss: filtering cost on first save and cache invalidation on library updates
  - revisit_when: when semantics coverage needs per-field granularity beyond the allowlist
- `D03` Identify libraries by machineName plus major.minor version, upgrading patch versions in place
  - because: NF04 keeps one record per minor line so patch releases reuse install state while major/minor changes get new records
  - rejected: treating every patch release as a distinct library identity
  - accepted_loss: minor-version boundaries force content re-resolution of dependencies
  - revisit_when: na: versioning scheme is fixed by the H5P spec
- `D04` Validate package archives against whitelists and size limits before extracting any file
  - because: NF01 and NF02 bound per-file and total sizes and PAC-R01..R12 reject unsafe entries before they touch storage
  - rejected: extract-then-validate or trusting archive contents
  - accepted_loss: validation must fully parse h5p.json and every library.json upfront
  - revisit_when: na: pre-extraction validation is the shipped security boundary
- `D05` Disable hub communication automatically when server requirements fail
  - because: NF05 gates hub calls on ZipArchive, mbstring, PHP version, write access and SSL so misconfigured sites fail safe
  - rejected: attempting hub calls and surfacing repeated transport errors
  - accepted_loss: sites missing requirements silently lose hub features until re-enabled
  - revisit_when: when requirement checks become dynamically re-evaluated per request

## Data model
- **H5PPackage**: title, language, main_library, embed_types, preloaded_dependencies, dynamic_dependencies, content_type, license
  - preloaded_dependencies -> LibraryPackage (many-to-many)
  - dynamic_dependencies -> LibraryPackage (many-to-many)
- **LibraryPackage**: machine_name, title, major_version, minor_version, patch_version, runnable, semantics, language_files, preloaded_js, preloaded_css, core_api
  - machine_name -> Library (one-to-one)
- **ValidationIssue**: code, message, severity
- **Library**: id, machine_name, title, major_version, minor_version, patch_version, runnable, embed_types, fullscreen, core_api, semantics
  - library_id -> LibraryDependency (one-to-many)
  - library_id -> CachedAsset (one-to-many)
  - library -> Content (one-to-many)
- **LibraryDependency**: library_id, machine_name, major_version, minor_version, dependency_type, weight
  - library_id -> Library (many-to-one)
- **CachedAsset**: key, library_id, files
  - library_id -> Library (many-to-one)
- **Content**: id, title, library, params, filtered, filtered_hash, slug, metadata, disable, main_library_version
  - library -> Library (many-to-one)
  - content_id -> ContentDependency (one-to-many)
  - content_id -> ContentExport (one-to-many)
- **ContentDependency**: content_id, library_id, dependency_type, weight
  - content_id -> Content (many-to-one)
  - library_id -> Library (many-to-one)
- **ContentExport**: filename, content_id
  - content_id -> Content (many-to-one)
- **DisplayOption**: frame, download, embed, copyright, about, copy
- **ContentPermission**: download_h5p, embed_h5p, create_restricted, update_libraries, install_recommended, copy_h5p
- **HubSite**: uuid, hub_secret, platform_name, platform_version, h5p_version, site_type, disabled
- **HubContent**: hub_id, title, published, files, content_type
- **ContentTypeCache**: machine_name, metadata, lang, checked_at
  - machine_name -> Library (many-to-one)
- **H5PEvent**: type, sub_type, content_id, content_title, library_name, library_version, created_at
  - content_id -> Content (many-to-one)
- **EventStat**: counter, value

## Contracts
- Contract `hub_api` [http] hub -> H5P Hub (HUB-R01, HUB-R02, HUB-R03, HUB-R04, HUB-R05, HUB-R09)
  - idempotency: site registration and usage stats are re-posted idempotently by site uuid; metadata is cached per language with a checked timestamp
- Contract `hub_content_publish` [http] hub -> H5P Hub (HUB-R06, HUB-R07, HUB-R08)
  - idempotency: publish posts content data plus files and unpublish PUTs published=0, so repeating either converges to the same hub state
- Contract `package_validation_install` [job] packaging -> libraries (PAC-R01, PAC-R02, PAC-R04, PAC-R06, PAC-R08, PAC-R10, LIB-R02, LIB-R03)
  - idempotency: reinstalling the same package version is a no-op; patch upgrades replace in place while major/minor changes create new records
  - on_failure: validation failures are reported to the host with stable error codes and nothing is extracted on failure
- Contract `content_params_filtering` [job] content -> libraries (CON-R02, CON-R03, CON-R04, CON-R05, CON-R11, LIB-R05)
  - idempotency: filtered params are cached with a sha256 filtered_hash; unchanged input skips refiltering and dependency recomputation
  - on_failure: invalid params or missing dependencies are rejected at save time before any state is written
- Contract `event_persistence` [job] events -> host CMS event store (EVT-R02, EVT-R04, EVT-R06, EVT-R07)
  - idempotency: event records are append-only with created_at timestamps; stats counters increment monotonically per counter name
  - on_failure: the configured static log level gates persistence; save failures surface to the host framework

---
Gate status: OK
