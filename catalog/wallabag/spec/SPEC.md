# Spec (generated; do not edit)

**Self-hosted PHP/Symfony read-it-later app (wallabag) that fetches and stores article content, organizes it with tags and annotations, and exposes REST API, RSS, OPDS and import/export.**  (size M)

**Users:** user: Registered account owning entries, tags usage, annotations, feeds, site credentials and per-user config; admin: User with ROLE_ADMIN who can manage other users via the admin area; super_admin: User with ROLE_SUPER_ADMIN who additionally manages instance settings; api_client: Third-party app calling the REST API with an OAuth2 bearer token; anonymous: Visitor who can only reach public entry shares when the owner enabled share_public; feed_reader: RSS/OPDS client authenticating with username plus per-user feed token

**Scope:** entry creation by URL with server-side content extraction, archive/star/read toggles and permanent delete; public per-entry sharing via unguessable uid gated by owner setting; tags with automatic tagging rules and mass tag operations; annotations (highlight quotes with comments) per entry; RSS feed subscriptions that stage items for review or auto-import as entries; bulk import from many services/formats with URL deduplication and export to epub/pdf/json/xml/txt/csv/md; OAuth2 API, RSS/OPDS token access, 2FA, site credentials and admin user management

**Out of scope:** the Twig UI templates, JavaScript frontend and browser extension internals; Graby extractor internals and per-site extractor rules; queue broker internals (RabbitMQ/Redis consumers) beyond dispatch semantics; translation files and theming; the anonymous public share page rendering details; email-to-wallabag (MailImport) protocol internals; OPDS catalog metadata details beyond shelf/digest endpoints

## entries (EN) - Article entries saved by URL with server-side content extraction, archive/star/read toggles, public uid sharing, mass actions and filtered lists.
- **Entry**: id, url, hashedUrl, givenUrl, hashedGivenUrl, originUrl, title, content, isArchived, archivedAt, isStarred, starredAt, isNotParsed, uid, readingTime, domainName, mimetype, language, publishedAt, publishedBy, previewPicture, httpStatus, user
- States Entry: saved -> archived | saved -> starred | saved -> shared | saved -> deleted
- `EN-R01` Saving an entry whose URL already exists for the same user updates the existing entry instead of creating a duplicate; deduplication matches on the hashed URL.
- `EN-R02` Entry content is extracted server-side from the URL; when extraction fails the entry stores a localized error HTML, isNotParsed is set and the raw URL is kept for later refetch.
- `EN-R03` Caller-supplied content is HTML-cleaned and used as prefetched content; supplied fields override fetched metadata.
- `EN-R04` Archiving sets isArchived and archivedAt; unstarring resets both flags with their timestamps; unread is derived as not archived.
- `EN-R05` Starring sets isStarred and starredAt independently of the archive state.
- `EN-R06` Public sharing generates an unguessable uid on the entry; removing the uid revokes the public link; the public page requires the owner's share_public setting enabled.
- `EN-R07` Reloading an entry refetches content and returns HTTP 304 when the content is unchanged or the fetch fails.
- `EN-R08` Deleting an entry is permanent and removes it with its annotations and tag associations.
- `EN-R09` Mass actions (toggle read/archive, toggle star, tag, delete) require per-entry ownership checks and reject the whole request on the first unauthorized entry.
- `EN-R10` Entry lists cover all, unread (not archived), archive, starred, untagged and annotated views plus full-text search, all scoped to the owner.
- `EN-R11` Reading time is computed from stripped text at 200 words per minute by default and can be adjusted per user reading speed.
- `EN-R12` When a fetch follows redirects, originUrl keeps the pre-redirect URL unless an ignore-origin rule matches, in which case the entry URL is updated to the final URL.
- `EN-R13` domainName is derived from the URL host and a default title falls back to the URL path basename or host when title is empty.
- `EN-R14` publishedAt accepts date strings or unix timestamps; language is validated as a locale and previewPicture must be a valid URL or it is discarded.
- `EN-R15` API batch entry creation accepts at most 10 URLs per request and returns per-URL results including the entry id.

**Stories:**
- `EN-UC01` [P1] User saves an article URL and wallabag fetches its content (EN-R01, EN-R02, EN-R03, EN-R13)
  - Given a new URL, when the entry is created, then content, title, language and preview picture are extracted and stored
  - Given an unreachable URL, when the entry is created, then it is stored with the fetching-error content flagged not parsed
  - Given the same URL saved again, when creating, then the existing entry is updated instead of duplicated
- `EN-UC02` [P1] User archives, stars and deletes entries (EN-R04, EN-R05, EN-R08)
  - Given an unread entry, when archived, then it leaves the unread list and archivedAt is set
  - Given a starred entry, when unstarred, then isStarred and starredAt are cleared
  - Given an entry, when deleted, then it and its annotations are permanently removed
- `EN-UC03` [P2] User shares an entry via public link (EN-R06)
  - Given share_public enabled, when the user shares an entry, then a uid is generated and the public page renders the entry
  - Given share_public disabled on the owner config, when an anonymous visitor opens the uid link, then access is denied
  - Given a shared entry, when unshared, then the uid is removed and the link stops working
- `EN-UC04` [P2] User mass-edits entries from a list (EN-R09, EN-R10)
  - Given 3 owned entries selected, when mass-archiving, then all 3 are archived atomically
  - Given a selection containing another user's entry, when the mass action runs, then access is denied
- `EN-UC05` [P3] API client creates entries in batch (EN-R15, EN-R01)
  - Given 5 URLs, when posted to the entries list endpoint, then each returns its entry id or existing entry
  - Given 11 URLs, when posted, then the request fails with a bad request error

## tags (TG) - Global tag entities linked to entries, automatic tagging rules evaluated on content fetch, and ignore-origin rules controlling redirect URL tracking.
- **Tag**: id, label, slug, entries
- **TaggingRule**: id, rule, tags, config
- **IgnoreOriginUserRule**: id, rule, config
- `TG-R01` Tags are global entities (label plus slug) shared across users; per-user visibility derives only from the entries they are attached to.
- `TG-R02` Tag lookup for assignment is by exact label; a '-' prefix in mass tag input removes the tag instead of adding it.
- `TG-R03` Tagging rules store a RulerZ expression evaluated against entry fields plus a list of tag labels applied automatically whenever an entry content is fetched or created.
- `TG-R04` Automatic tagging failures are logged and never block entry creation; a bulk re-tag action can reapply all rules to existing entries.
- `TG-R05` Mass tag operations create missing tags on the fly and apply add/remove per entry after ownership validation.
- `TG-R06` API entry tag endpoints accept comma-separated tag names and replace the full tag set on PATCH semantics.
- `TG-R07` Ignore-origin rules (instance-wide plus per-user) are RulerZ expressions evaluated on parsed URL parts; a match replaces the entry URL with the final redirected URL and skips recording originUrl.
- `TG-R08` Without a matching ignore-origin rule, redirect handling records originUrl only for meaningful URL changes; trailing-slash, scheme-only or fragment-only changes update the URL silently.
- `TG-R09` Instance-level ignore-origin rules apply to all users and are manageable only by admins.
- `TG-R10` Deleting a tag removes it from all entries across users without deleting the entries.

**Stories:**
- `TG-UC01` [P1] User tags entries manually and via rules (TG-R02, TG-R03, TG-R04)
  - Given mass tag input 'news,-old', when applied, then tag news is added and tag old removed on each selected entry
  - Given a tagging rule matching the entry domain, when the entry is fetched, then the configured tags are attached automatically
- `TG-UC02` [P2] User prevents origin URL tracking for matching redirects (TG-R07)
  - Given an ignore-origin rule matching the redirect, when an entry is fetched, then entry.url becomes the final URL and originUrl stays empty
  - Given no matching rule and a host change, when a redirect occurs, then originUrl keeps the original URL
  - Given only a trailing-slash difference, when a redirect occurs, then the entry URL is updated without recording originUrl
- `TG-UC03` [P3] Admin manages instance-wide ignore-origin rules (TG-R08)
  - Given an admin, when creating an instance ignore-origin rule, then it applies to entries of all users
  - Given a regular user, when accessing instance rule management, then access is denied
  - Given an invalid rule expression, when evaluated during fetch, then the rule is skipped with a warning

## annotations (AN) - Per-entry annotations combining a highlighted quote, optional comment text and text ranges, exposed via JSON endpoints.
- **Annotation**: id, text, quote, ranges, createdAt, updatedAt, user, entry
- `AN-R01` An annotation belongs to exactly one entry and one user and stores text, quote, ranges plus created/updated timestamps.
- `AN-R02` Creating an annotation requires ownership of the parent entry; the annotation inherits the current user.
- `AN-R03` Updating an annotation requires ownership of the annotation (via its entry owner); invalid input returns 400 and unknown ids return 404.
- `AN-R04` Deleting an annotation requires ownership and is permanent.
- `AN-R05` Listing annotations is scoped to a single entry the user owns.
- `AN-R06` Entries that have at least one annotation appear in the dedicated annotated list view.

**Stories:**
- `AN-UC01` [P1] User annotates a passage of an entry (AN-R01, AN-R02, AN-R05)
  - Given an owned entry, when an annotation with quote and text is posted, then it is persisted and returned as JSON
  - Given an entry owned by another user, when creating an annotation, then access is denied
  - Given annotations on an entry, when listing, then only that entry's annotations are returned
- `AN-UC02` [P2] User edits and deletes annotations (AN-R03, AN-R04)
  - Given an existing annotation, when updated with valid data, then text/quote/ranges are changed and updatedAt bumps
  - Given invalid JSON or form data, when updating, then the request fails with 400
  - Given an annotation, when deleted, then it is permanently removed

## feeds (FD) - RSS/Atom feed subscriptions per user that stage new items for review or automatically import them as entries.
- **FeedUrl**: id, title, url, updatedAt, automatic, user, items
- **FeedItem**: id, url, urlHash, title, image, publishedAt, isTrashed
- States FeedItem: new -> imported | new -> trashed
- `FD-R01` A feed subscription stores title and URL per user with an automatic flag controlling import behavior.
- `FD-R02` Fetching a feed resolves redirects to the final feed URL and stores it back on the subscription.
- `FD-R03` Each fetch processes at most 10 new items and deduplicates by sha256 hash of the item URL against known items.
- `FD-R04` A feed keeps at most 200 staged items; items missing from the latest feed are pruned beyond that limit.
- `FD-R05` Automatic feeds import each new item directly as an entry for the feed owner and mark the staged item trashed; queue dispatch is used when configured.
- `FD-R06` Manual feed items can be saved individually, which creates an entry through the standard import path and skips duplicates by URL.
- `FD-R07` Dismissing an item marks it trashed without creating an entry; purging a feed deletes all its staged items.
- `FD-R08` Feed item URLs must pass feed URL validation or they are skipped during fetch.

**Stories:**
- `FD-UC01` [P1] User subscribes to an RSS feed and reviews new items (FD-R01, FD-R02, FD-R03, FD-R04)
  - Given a valid feed URL, when subscribed and fetched, then up to 10 new items are staged with title, date and image
  - Given the same feed fetched twice, when items were already known, then no duplicates are staged
  - Given a feed that moved URL, when fetched, then the subscription URL is updated to the resolved one
- `FD-UC02` [P1] Automatic feed imports items as entries (FD-R05)
  - Given an automatic subscription, when new items arrive, then each becomes an entry owned by the feed owner and the staged item is trashed
- `FD-UC03` [P2] User saves or dismisses staged items (FD-R06, FD-R07)
  - Given a staged item, when saved, then an entry is created with fetched content and the item is consumed
  - Given a staged item whose URL is already an entry, when saved, then no duplicate entry is created
  - Given a staged item, when dismissed, then it is marked trashed and never imported

## import_export (IE) - Bulk import of bookmarks/articles from many external formats with per-user URL deduplication, and export of entries to multiple formats.
- **Entry**: url, hashedUrl
- `IE-R01` Import supports formats from Pocket (HTML/CSV), Instapaper, Pinboard, Delicious, browser HTML, URL lists, Shaarli, Omnivore, Readability, Elcurator, Feeds and wallabag v1/v2 exports; importers can be disabled via configuration.
- `IE-R02` Every imported item is validated and entries whose hashed URL already exists for the user are skipped and counted, not duplicated.
- `IE-R03` Imported entries go through the standard content fetch pipeline unless the format supplies content directly; published dates and tags are preserved when present.
- `IE-R04` Import runs synchronously by default and can be dispatched to RabbitMQ or Redis queues for large files.
- `IE-R05` Export supports epub, pdf, json, xml, txt, csv and md formats for a single entry or for filtered collections (all, unread, starred, archive, tag, untagged, search, annotated, same domain).
- `IE-R06` Export availability per format is controlled by per-user internal settings that default to enabled.
- `IE-R07` Exported filenames are sanitized and generated from the export content.

**Stories:**
- `IE-UC01` [P1] User imports bookmarks from Pocket HTML export (IE-R01, IE-R02, IE-R03)
  - Given a Pocket HTML export file, when imported, then each bookmark becomes an entry with fetched content, preserving dates and tags
  - Given a URL already saved, when the file is imported, then that item is skipped and counted as skipped
- `IE-UC02` [P2] User exports entries to EPUB (IE-R05, IE-R06)
  - Given starred entries, when exporting as epub, then a book file containing those entries is downloaded
  - Given export_pdf disabled in settings, when requesting PDF export, then the format is unavailable
- `IE-UC03` [P3] API client exports a single entry (IE-R05)
  - Given an owned entry id, when calling the entry export endpoint with format json, then the serialized entry data is returned

## access (AC) - User accounts and roles, OAuth2 API tokens, two-factor authentication, encrypted site credentials, token-based RSS/OPDS access and public sharing gate.
- **User**: id, username, email, roles, config, siteCredentials
- **SiteCredential**: id, host, username, password, user
- **Client**: id, user
- `AC-R01` Roles form a hierarchy ROLE_SUPER_ADMIN > ROLE_ADMIN > ROLE_USER; admins inherit user rights and super admins inherit both.
- `AC-R02` All entry, annotation, feed, tag-assignment and credential operations check ownership; non-owners are denied.
- `AC-R03` The REST API authenticates via OAuth2 bearer tokens issued through the token endpoint; anonymous access is allowed only for API documentation endpoints.
- `AC-R04` Two-factor authentication supports email codes, Google Authenticator and backup codes; enabling 2FA requires completing the second factor at login.
- `AC-R05` Site credentials store host, username and password per user, encrypted at rest with a dedicated key file, and are used to authenticate during content fetch.
- `AC-R06` Site credential management can be hidden instance-wide via the restricted_access setting.
- `AC-R07` RSS feeds and OPDS catalogs are accessed with username plus the user's feed token; invalid pairs resolve to 404.
- `AC-R08` Per-entry public sharing additionally requires the owner's share_public internal setting, which defaults to enabled.
- `AC-R09` User deletion cascades to entries, config, site credentials, OAuth clients and feed subscriptions.
- `AC-R10` Registration and password reset endpoints are public; admin user management requires ROLE_ADMIN.

**Stories:**
- `AC-UC01` [P1] User registers, logs in and uses the app (AC-R01, AC-R02, AC-R10)
  - Given a registered user, when logging in, then only own entries are visible across all lists
  - Given a user with 2FA enabled, when logging in, then the second factor must be completed before access
- `AC-UC02` [P1] API client obtains a token and reads entries (AC-R03)
  - Given valid user credentials, when requesting an OAuth2 token, then API calls with the bearer token act as that user
  - Given no token, when calling a protected API endpoint, then access is denied
- `AC-UC03` [P2] User stores credentials for a paywalled site (AC-R05, AC-R06)
  - Given restricted_access enabled, when managing site credentials, then only authorized roles can access the feature
  - Given a stored credential for a host, when fetching an entry from that host, then the credentials are used for authentication
- `AC-UC04` [P3] Reader consumes RSS or OPDS feed (AC-R07)
  - Given username and valid feed token, when requesting the unread feed, then an XML feed of unread entries is returned
  - Given an invalid token, when requesting the feed, then the user is not found

## Non-functional
- `NF01` Entry content is fetched and cleaned server-side by the Graby library; fetch failures store a localized error HTML and mark the entry as not parsed.
- `NF02` URLs are stored hashed (sha1 of urldecoded URL) for deduplication lookups per user; the raw URL remains the canonical field.
- `NF03` Per-user site credentials are encrypted at rest using a key file under the data directory.
- `NF04` Heavy imports can be dispatched to RabbitMQ or Redis producers when configured; otherwise they run synchronously.
- `NF05` Public share pages are HTTP-cacheable for 7 hours (25200 seconds) when enabled.
- `NF06` API mass entry creation is limited to 10 URLs per request by default configuration.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream wallabag/wallabag at commit 449f64009c645b9d9f2fe3fb82ff00ba2b22c489 on the master branch.
- `A02` Graby content extraction quality and site-specific rules are treated as an external library boundary.
- `A03` The extraction targets the current 2.7 development line; the API is versioned implicitly by endpoint paths.
- `A04` Per-user internal settings (craue config) are treated as configuration, with defaults noted where relevant.

## Constraints
- **team**: wallabag open-source community
- **deadline**: na: self-hosted application released on maintainer schedule
- **budget_monthly**: na: self-hosted open-source application without hosted billing
- **infra_allowed**: ['PHP runtime with Symfony', 'MySQL, PostgreSQL or SQLite database', 'filesystem data directory for keys and exports', 'optional RabbitMQ or Redis for queued imports']
- **infra_forbidden**: ['mandatory external message broker', 'mandatory container orchestration', 'hosted multi-tenant SaaS requirement']

## Technical plan
- **framework**: PHP / Symfony monolith with Doctrine ORM and Twig templates
- **extraction**: Graby content-extraction library for server-side article fetching and cleaning
- **api**: REST API with OAuth2 bearer tokens plus RSS and OPDS endpoints
- **async**: optional RabbitMQ or Redis producers for imports and feed fetches, synchronous fallback
- **storage**: relational DB (MySQL, PostgreSQL or SQLite) plus a filesystem data directory
- `D01` Fetch and clean article content server-side through the Graby library at save time
  - because: NF01 requires stored entries to be readable offline; fetch failures degrade to a localized error page flagged isNotParsed
  - rejected: client-side or on-read fetching of article bodies
  - accepted_loss: sites that change markup after save keep stale extracted content until reload
  - revisit_when: a second extraction backend or readability fallback is adopted
- `D02` Deduplicate entries per user by sha1 hash of the urldecoded URL stored in hashedUrl
  - because: NF02 makes URL-variant duplicates collapse while keeping the raw URL canonical
  - rejected: exact-string URL comparison or global cross-user dedup
  - accepted_loss: two users saving the same article each store their own copy
  - revisit_when: shared/team libraries need cross-user deduplication
- `D03` Dispatch heavy imports and feed fetches to RabbitMQ or Redis when configured, otherwise run them synchronously
  - because: NF04 keeps self-hosted installs working without a broker while letting large imports scale out
  - rejected: mandatory queue infrastructure or always-synchronous processing
  - accepted_loss: behavior differs between queued and synchronous deployments
  - revisit_when: one execution mode becomes the only supported path
- `D04` Expose the REST API via OAuth2 bearer tokens and RSS/OPDS via username plus per-user feed token
  - because: AC-R03/AC-R07 separate API clients from feed readers while keeping both scoped to the owning user
  - rejected: session-cookie auth for API clients or a single shared feed credential
  - accepted_loss: feed tokens must be rotated independently of the account password
  - revisit_when: a unified token scheme replaces both credential types
- `D05` Encrypt per-user site credentials at rest with a key file under the data directory
  - because: NF03 protects stored third-party passwords without requiring an external secrets manager
  - rejected: plaintext storage or mandatory KMS integration
  - accepted_loss: losing the data directory key file makes stored credentials unrecoverable
  - revisit_when: deployments standardize on an external secrets backend

## Data model
- **User**: id, username, email, roles, config, siteCredentials
  - siteCredentials -> SiteCredential (one-to-many)
  - clients -> Client (one-to-many)
  - entries -> Entry (one-to-many)
  - annotations -> Annotation (one-to-many)
  - feeds -> FeedUrl (one-to-many)
- **SiteCredential**: id, host, username, password, user
  - user -> User (many-to-one)
- **Client**: id, user
  - user -> User (many-to-one)
- **Entry**: id, url, hashedUrl, givenUrl, hashedGivenUrl, originUrl, title, content, isArchived, archivedAt, isStarred, starredAt, isNotParsed, uid, readingTime, domainName, mimetype, language, publishedAt, publishedBy, previewPicture, httpStatus, user
  - user -> User (many-to-one)
  - annotations -> Annotation (one-to-many)
  - tags -> Tag (many-to-many)
- **Annotation**: id, text, quote, ranges, createdAt, updatedAt, user, entry
  - entry -> Entry (many-to-one)
  - user -> User (many-to-one)
- **FeedUrl**: id, title, url, updatedAt, automatic, user, items
  - user -> User (many-to-one)
  - items -> FeedItem (one-to-many)
- **FeedItem**: id, url, urlHash, title, image, publishedAt, isTrashed
  - feed -> FeedUrl (many-to-one)
- **Tag**: id, label, slug, entries
  - entries -> Entry (many-to-many)
- **TaggingRule**: id, rule, tags, config
  - tags -> Tag (many-to-many)
- **IgnoreOriginUserRule**: id, rule, config
  - user -> User (many-to-one)

## Contracts
- Contract `rest_api_oauth` [http] access -> api clients (OAuth2 bearer tokens) (AC-R03, EN-R01, EN-R15, EN-R09, AN-R05, TG-R06, IE-R05)
  - idempotency: entry creation dedups by hashedUrl per user; batch creation is capped at 10 URLs per request
- Contract `content_fetch` [http] entries -> external websites (article content via Graby) (EN-R02, EN-R07, EN-R12, EN-R13)
  - idempotency: reload returns HTTP 304 when extracted content is unchanged; refetches replace content atomically
- Contract `feed_fetch_job` [job] feeds -> entries (FD-R02, FD-R03, FD-R04, FD-R05, FD-R06, FD-R07, FD-R08)
  - idempotency: each fetch dedups staged items by sha256 URL hash and processes at most 10 new items per run
  - on_failure: a failed fetch leaves the subscription intact; the next scheduled run retries from the stored feed URL
- Contract `import_dispatch` [queue] import_export -> entries (IE-R02, IE-R03, IE-R04)
  - idempotency: imported items skip URLs whose hashedUrl already exists for the user, so re-running an import is safe
  - on_failure: queued import failures are logged and the file can be re-submitted; synchronous mode surfaces the error directly
- Contract `rss_opds_access` [http] feeds -> feed readers (RSS/OPDS clients) (AC-R07, AC-R08)
  - idempotency: feed endpoints are read-only and scoped by username plus feed token
- Contract `export_render` [http] import_export -> api clients (OAuth2 bearer tokens) (IE-R05, IE-R06, IE-R07)
  - idempotency: exports are generated on demand from current entry state; filenames are sanitized per export content

---
Gate status: OK
