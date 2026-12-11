# Spec (generated; do not edit)

**File-based PHP CMS: pages are markdown files with YAML frontmatter in a folder tree, managed via blueprints, media, taxonomy and GPM packages.**  (size M)

**Users:** guest: anonymous visitor reading published pages; editor: back-end user authorized to create and edit pages through the admin panel; admin: administrator managing configuration, packages, themes and user accounts

**Scope:** page tree, routes, ordering, visibility and date-based publishing; frontmatter fields, blueprint schemas and validation; per-page media files with metadata sidecars and image manipulation; taxonomy types applied to pages and collection filtering; GPM package install, enable, update and uninstall for plugins and themes; layered YAML configuration with compiled cache

**Out of scope:** admin panel UI internals (separate plugin, not in this repository); form submissions, user login/accounts plugin internals; theme/plugin development API beyond package installation; search indexing and multi-language routing beyond translation files

## pages (PAG) - File-based pages - folder + markdown structure, frontmatter fields, routes, ordering, visibility, publish dates and cascade unpublish.
- **Page**: folder, file, title, slug, route, order, visible, published, publish_date, unpublish_date, date, template, language, taxonomy, media_order
- **PageHeader**: frontmatter, markdown
- States Page: unpublished -> published | hidden
- `PAG-R01` A page is a folder containing a markdown file; the folder name may carry a numeric order prefix like 01.Home that is stripped from the slug.
- `PAG-R02` Frontmatter is a YAML block at the top of the markdown file holding fields such as title, date, template, published, publish_date, unpublish_date, order, visible, taxonomy and routes.
- `PAG-R03` The page route is built from ancestor slugs; a routes.default frontmatter field overrides the computed route and old routes become aliases that redirect.
- `PAG-R04` Sibling order comes from folder prefixes and frontmatter order values; collections can also sort children by title, date or folder name with asc/desc direction.
- `PAG-R05` published=false hides the page from routing and menus; visible controls menu visibility independently of routability.
- `PAG-R06` When publish dates are enabled, a future publish_date keeps the page unpublished and a past unpublish_date unpublishes it; cache lifetime is shortened so the flip happens at the exact second.
- `PAG-R07` A page marked cascade_unpublish unpublishes all descendants; descendants keep their own published flag and return when the ancestor is republished.
- `PAG-R08` Only published pages appear in navigation and taxonomy indexes; unpublished pages are excluded even if routable flags would allow them.
- `PAG-R09` Pages support translations as sibling markdown files per language; each translation carries its own published flag and route.
- `PAG-R10` Saving or deleting a page rebuilds the affected cache so route and listing changes are immediately visible.
- `PAG-R11` Page content is markdown processed to HTML; Twig inside frontmatter is gated by a security check when enabled.
- `PAG-R12` Deleting a page removes its folder including media and meta files; there is no soft-delete or trash in core.

**Stories:**
- `PAG-UC01` [P1] Editor creates and publishes a page (PAG-R01, PAG-R02, PAG-R03, PAG-R05)
  - Given an editor creates folder 03.about with about.md, when saved, then the page is reachable at /about
  - Given frontmatter published: false, when a guest requests the route, then the page is not found
  - Given routes.default set, when the page renders links, then they use the custom route and old route redirects
- `PAG-UC02` [P1] Scheduled publishing flips visibility at the right second (PAG-R06, PAG-R10)
  - Given publish_date tomorrow, when the site is browsed today, then the page returns 404 and cache expires at publish time
  - Given unpublish_date in the past, when the page is requested, then it is no longer routable
- `PAG-UC03` [P2] Editor unpublishes a section and later restores it (PAG-R05, PAG-R07, PAG-R08)
  - Given a parent with cascade_unpublish, when unpublished, then all descendant pages become unreachable but keep their own published flag
  - Given the parent is republished, when descendants are requested, then they return to their previous visibility
- `PAG-UC04` [P3] Editor orders and translates pages (PAG-R04, PAG-R09)
  - Given children with order values, when a collection lists them, then they follow the configured sort
  - Given a pt-br translation file, when a visitor switches language, then the translated route resolves

## blueprints (BLP) - Blueprint YAML schemas that define forms, fields, validation and defaults for pages, config and flex objects.
- **Blueprint**: name, form, extends, import, scope, trusted
- **BlueprintField**: type, label, default, validate, options, fields
- `BLP-R01` A blueprint is a YAML file describing a form made of tabs, sections and typed fields; it drives both validation and the admin form.
- `BLP-R02` Field types include text, textarea, markdown editor, toggle, select, datetime, array, object, taxonomy picker, pagemedia and custom types.
- `BLP-R03` Blueprints can extend a parent blueprint and import shared field fragments; child definitions merge with or append to the parent form.
- `BLP-R04` Fields declare defaults and validation rules (type, min, max, pattern); invalid data is rejected with field-level errors.
- `BLP-R05` A blueprint is bound to a scope (e.g. a page type or config section); the matching blueprint validates data saved under that scope.
- `BLP-R06` Trusted blueprints may embed Twig and dynamic handlers; untrusted ones cannot execute arbitrary logic.
- `BLP-R07` Processed form data is flattened and merged into frontmatter; missing fields fall back to blueprint defaults.
- `BLP-R08` Admins can override or extend core blueprints by placing files in the user blueprints directory, which takes precedence.
- `BLP-R09` Authorization can be attached to fields or sections so unauthorized users do not see or cannot modify them.
- `BLP-R10` The same blueprint mechanism validates configuration files, keeping config keys consistent with declared types and defaults.

**Stories:**
- `BLP-UC01` [P1] Editor edits page fields validated by the blueprint (BLP-R01, BLP-R02, BLP-R04, BLP-R07)
  - Given a page blueprint with a required title field, when the editor saves empty title, then validation fails with a field error
  - Given valid data, when saved, then values are written into frontmatter honoring blueprint defaults
- `BLP-UC02` [P2] Admin customizes a blueprint for a page type (BLP-R03, BLP-R08)
  - Given a user blueprint extending the default page blueprint, when a page is edited, then the extended fields appear
  - Given an admin blueprint file, when the site loads, then it takes precedence over the system blueprint

## media (MED) - Per-page media files living beside the markdown file, with metadata sidecars, ordering and image manipulation.
- **MediaFile**: filename, folder, type, size, order, metadata
- **MediaMedium**: path, meta_file, width, height, variants
- `MED-R01` Each page folder may contain media files; a page exposes them through a media collection keyed by filename.
- `MED-R02` Numeric order prefixes on media filenames control listing order, same convention as page folders.
- `MED-R03` A .meta.yaml sidecar file stores extra metadata (caption, credit, custom fields) for a media file; reserved keys are stripped from user metadata.
- `MED-R04` Image media support on-the-fly manipulation such as crop, resize and filters through named variants requested in templates.
- `MED-R05` Media files are served through Grav's media routes with caching headers; originals are never modified by variant generation.
- `MED-R06` Deleting or renaming a media file updates the page media collection and invalidates the relevant cache.
- `MED-R07` Only authorized editors may upload, rename or delete media through the admin panel; front-end visitors only read.
- `MED-R08` Media metadata declared in a page blueprint controls which fields are editable and validated for that page type.

**Stories:**
- `MED-UC01` [P1] Editor uploads an image to a page (MED-R01, MED-R02, MED-R07)
  - Given an editor uploads photo.jpg to a page folder, when the page renders, then the media collection includes it
  - Given a guest requests the media route, when the file exists, then it is served read-only
- `MED-UC02` [P2] Editor sets caption and ordering via metadata (MED-R02, MED-R03, MED-R08)
  - Given a .meta.yaml sidecar, when the medium loads, then custom metadata fields merge into the medium object
  - Given media ordered by filename prefix, when a gallery lists them, then they follow the prefix order
- `MED-UC03` [P2] Template requests a resized variant (MED-R04, MED-R05)
  - Given an image medium, when a template requests a crop variant, then a derived image is generated and cached without touching the original

## taxonomy (TAX) - Configured taxonomy types applied via page frontmatter, indexed only for published pages and usable as collection filters.
- **TaxonomyType**: name, templates
- **TaxonomyItem**: taxonomy, key, label, page_count
- `TAX-R01` Taxonomy types are declared in site configuration (e.g. category, tag); pages assign values through the taxonomy frontmatter map.
- `TAX-R02` Only published pages contribute to the taxonomy index; unpublished pages are skipped entirely.
- `TAX-R03` Nested taxonomy values are flattened to dot-notation keys so hierarchical terms share a single namespace.
- `TAX-R04` Taxonomy templates define how each term renders its listing page.
- `TAX-R05` URL-based taxonomy filters can auto-filter page collections, enabled via system.pages.url_taxonomy_filters.
- `TAX-R06` A taxonomy value change on a page requires rebuilding the index or cache to take effect in listings.

**Stories:**
- `TAX-UC01` [P1] Editor tags a page and visitors browse by tag (TAX-R01, TAX-R02, TAX-R04)
  - Given a published page with taxonomy.category: news, when the category term page renders, then the page is listed
  - Given an unpublished page with the same tag, when the term page renders, then the page is absent
- `TAX-UC02` [P2] Visitor filters a collection via URL taxonomy params (TAX-R03, TAX-R05)
  - Given url_taxonomy_filters enabled, when a visitor opens a collection URL with taxonomy params, then only matching pages are listed

## packages (PKG) - GPM package manager - install, enable, update and uninstall plugins and themes from zip archives with dependency checks.
- **Package**: name, type, version, author, dependencies, grav_compatibility, enabled, path
- **RemotePackage**: name, version, source, dependencies
- States Package: installed -> enabled | disabled -> upgraded | uninstalled
- `PKG-R01` Packages are plugins or themes distributed as zip archives; each declares name, version, author and dependencies in its package manifest.
- `PKG-R02` Installation extracts the archive into the plugins or themes directory after validating entry paths and size limits; unsafe entries are rejected.
- `PKG-R03` Declared dependencies are checked before install; packages incompatible with the running Grav version are refused.
- `PKG-R04` Packages can be enabled or disabled without removal; disabled packages stay on disk but are inactive.
- `PKG-R05` Updates compare the installed version with the remote repository version and upgrade in place, preserving configuration.
- `PKG-R06` Uninstall removes the package directory; packages that cannot be cleanly removed report an error to the admin.
- `PKG-R07` Grav core itself is upgradeable through the same package mechanism with a major-version compatibility gate.
- `PKG-R08` Only administrators may install, update or uninstall packages; every operation is logged in the GPM history where supported.

**Stories:**
- `PKG-UC01` [P1] Admin installs a plugin from a zip (PKG-R01, PKG-R02, PKG-R03)
  - Given a valid plugin zip, when the admin installs it, then files land in user/plugins and the package is enabled
  - Given a zip with path traversal entries, when installation runs, then it is rejected before extraction
  - Given a package requiring a newer Grav, when install is attempted, then it is refused
- `PKG-UC02` [P2] Admin updates packages from the remote repository (PKG-R05, PKG-R07)
  - Given a newer remote version, when the admin updates, then the package is upgraded in place
  - Given a major-version boundary for core, when an update is offered, then routine upgrade is blocked
- `PKG-UC03` [P3] Admin disables then uninstalls a package (PKG-R04, PKG-R06)
  - Given an installed package, when disabled, then it remains on disk but stops running
  - Given a disabled package, when uninstalled, then its directory is removed

## config (CFG) - Layered YAML configuration - blueprint defaults merged with system, site and environment files, compiled into cache.
- **ConfigEntry**: key, value, source, type
- **ConfigFile**: path, scope, checksum, timestamp
- `CFG-R01` Configuration is layered YAML: blueprint-defined defaults are merged with system defaults and site overrides, later layers winning per key.
- `CFG-R02` Config keys are dot-notated paths (e.g. system.pages.publish_dates) resolved through blueprint-typed schemas.
- `CFG-R03` Merged configuration is compiled into a cached object; the cache rebuilds only when source files change (checksum/timestamp).
- `CFG-R04` Site configuration lives outside the code repository in the user config directory, keeping secrets out of version control.
- `CFG-R05` Per-environment paths allow different config locations for dev, staging and production deployments.
- `CFG-R06` Invalid config values are caught by blueprint validation when edited through the admin; raw file edits bypass validation.
- `CFG-R07` Toggling date-based publishing, caching or Twig frontmatter processing changes page behavior without code changes.

**Stories:**
- `CFG-UC01` [P1] Admin changes a site setting (CFG-R01, CFG-R02, CFG-R06)
  - Given an admin edits system.pages.publish_dates, when saved, then the merged config reflects the new value
  - Given a blueprint-validated field, when an invalid value is submitted, then validation rejects it
- `CFG-UC02` [P2] Cache rebuilds when config files change (CFG-R03, CFG-R05)
  - Given a config file is modified, when the next request runs, then the compiled config is regenerated
  - Given unchanged files, when requests run, then the cached config is reused

## Non-functional
- `NF01` Page and config responses are served from compiled cache; a cache rebuild happens only when sources change.
- `NF02` All frontmatter and YAML is parsed safely; unsafe Twig in frontmatter is gated by a security check.
- `NF03` Markdown output escapes raw HTML unless explicitly allowed by configuration.
- `NF04` Package archives are validated before extraction: unsafe entry paths and oversized payloads are rejected.
- `NF05` Every page write invalidates the affected cache entries so changes are visible immediately.

## Assumptions (assumed, not confirmed)
- `A01` The admin panel, login and form plugins ship as separate packages; this spec covers the core page/config/media/package layer only.
- `A02` Authentication is delegated to plugins and flex user accounts; only the authorization hook in blueprints is specified.
- `A03` Single-site deployment per Grav instance; multi-site is achieved via separate instances or base routes.

## Constraints
- **team**: getgrav/grav maintainers plus community contributors
- **deadline**: na: upstream follows a rolling release cadence with no fixed deadline
- **budget_monthly**: na: open-source project without a hosting budget
- **infra_allowed**: ['PHP runtime with the extensions declared in composer.json', 'a web server docroot serving the project folder', 'writable user/, cache/ and tmp/ directories']
- **infra_forbidden**: ['MySQL', 'PostgreSQL']

## Technical plan
- **runtime**: PHP (>=8.x) with the extensions declared in composer.json
- **framework**: custom Grav core built on Symfony Cache, Yaml and HttpFoundation components
- **storage**: file-based: pages as markdown files with YAML frontmatter in folders, YAML config, no database
- **templating**: Twig for page templates and blueprint-driven forms
- **package_manager**: GPM installs plugins and themes from validated zip archives
- **cache**: compiled YAML config and page cache under cache/, rebuilt only when sources change
- `D01` Store pages as folders of markdown files with YAML frontmatter instead of database rows
  - because: content stays git-friendly and editable outside the CMS, and no database server is required to run
  - rejected: a relational database as the content store
  - accepted_loss: no relational queries over content; listings depend on the compiled cache
  - revisit_when: when a deployment needs content volumes beyond what the filesystem cache model handles
- `D02` Layer YAML configuration through blueprint-typed schemas and compile it into a cached object
  - because: defaults, system and site layers merge per dot-notation key while blueprints keep config keys typed and validated
  - rejected: hard-coded configuration constants or untyped config arrays
  - accepted_loss: raw file edits bypass blueprint validation
  - revisit_when: when config surface grows beyond what blueprint schemas can express
- `D03` Use blueprints to drive both validation and the admin form from a single schema
  - because: one field definition produces validation rules, defaults and the editing UI, including authorization hooks
  - rejected: separate validation and form definitions that can drift apart
  - accepted_loss: admin editing depends on the separate admin plugin implementing the blueprint form
  - revisit_when: na: core contract stable across releases
- `D04` Gate Twig inside frontmatter behind a security check
  - because: NF02 requires unsafe Twig in frontmatter to be explicitly enabled, limiting template injection from content authors
  - rejected: always allowing Twig in frontmatter
  - accepted_loss: some dynamic frontmatter use cases need the option enabled
  - revisit_when: na: security gate is the shipped behavior

## Data model
- **Page**: folder, file, title, slug, route, order, visible, published, publish_date, unpublish_date, date, template, language, taxonomy, media_order
  - file -> PageHeader (one-to-one)
  - taxonomy -> TaxonomyItem (many-to-many)
- **PageHeader**: frontmatter, markdown
- **Blueprint**: name, form, extends, import, scope, trusted
  - extends -> Blueprint (many-to-one)
  - form -> BlueprintField (one-to-many)
- **BlueprintField**: type, label, default, validate, options, fields
  - fields -> BlueprintField (one-to-many)
- **MediaFile**: filename, folder, type, size, order, metadata
  - folder -> Page (many-to-one)
  - filename -> MediaMedium (one-to-one)
- **MediaMedium**: path, meta_file, width, height, variants
- **TaxonomyType**: name, templates
  - name -> TaxonomyItem (one-to-many)
- **TaxonomyItem**: taxonomy, key, label, page_count
  - taxonomy -> TaxonomyType (many-to-one)
- **Package**: name, type, version, author, dependencies, grav_compatibility, enabled, path
  - dependencies -> Package (many-to-many)
- **RemotePackage**: name, version, source, dependencies
- **ConfigEntry**: key, value, source, type
- **ConfigFile**: path, scope, checksum, timestamp

## Contracts
- Contract `gpm_package_install` [job] GPM package repository -> packages (PKG-R02, PKG-R03, PKG-R05, PKG-R08)
  - idempotency: reinstalling the same version is a no-op; updates compare versions before upgrading in place
  - on_failure: unsafe archives, unmet dependencies or incompatible Grav versions are refused and leave no partial package directory
- Contract `page_render` [screen] pages -> site visitor browser (PAG-R03, PAG-R08, PAG-R11)
  - idempotency: page output is derived from file contents and compiled cache; repeated requests render the same result
- Contract `media_variant_serving` [http] media -> site visitor browser (MED-R04, MED-R05, MED-R06)
  - idempotency: variant generation never modifies originals; variants are cached and served with cache headers
- Contract `taxonomy_index_rebuild` [job] taxonomy -> pages (TAX-R02, TAX-R06)
  - idempotency: rebuilding the index from published pages yields the same term set for the same content
  - on_failure: a failed rebuild keeps the previous index until the next cache invalidation
- Contract `config_compile` [job] config -> pages -> blueprints -> taxonomy (CFG-R01, CFG-R03)
  - idempotency: merged config compiles to the same cached object while source checksums and timestamps are unchanged
  - on_failure: an unchanged checksum skips recompilation; a failed compile falls back to the last cached config

---
Gate status: OK
