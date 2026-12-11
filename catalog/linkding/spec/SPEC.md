# Spec (generated; do not edit)

**Self-hosted bookmark manager (Django) for organizing URLs with tags, notes, archiving, read-later flags and web archiving.**  (size M)

**Users:** user: Authenticated account that owns bookmarks, tags, bundles and profile settings; superuser: Admin who manages users, global settings and raw data via the Django admin; guest: Unauthenticated visitor who can browse public shared bookmarks and feeds, never write; api_client: External app or browser extension calling the REST API with an API token; sso_user: Account provisioned via OIDC or authentication proxy instead of local password

**Scope:** bookmark CRUD with normalized-URL deduplication, title/description/notes, unread and archived flags; tag parsing (case-insensitive, sanitized names), bulk tagging and tag merge; bookmark bundles (saved filter presets) and full-text/boolean search; bookmark sharing between authenticated users and anonymous public sharing; HTML snapshots, web archive snapshots, favicon and preview image loading as background tasks; Netscape HTML import/export and RSS feeds; REST API token management and multi-user administration via Django admin

**Out of scope:** the frontend template rendering details and progressive web app install behavior; browser extension and bookmarklet implementation (consumers of the API); OIDC provider configuration internals and authentication proxy server behavior; Web archive provider rate-limit policy beyond retry/backoff mechanics; Monolith-based snapshots (deprecated code path kept in the repo)

## bookmarks (BK) - Bookmark CRUD with normalized-URL deduplication, archive/unread/shared flags, notes, search and bulk operations owned per user.
- **Bookmark**: id, url, url_normalized, title, description, notes, unread, is_archived, shared, web_archive_snapshot_url, favicon_file, preview_image_file, date_added, date_modified, owner
- States Bookmark: active -> archived | active -> unread | unread -> read
- `BK-R01` Creating a bookmark whose normalized URL already exists for the same owner updates the existing bookmark instead of creating a duplicate.
- `BK-R02` The normalized URL strips tracking parameters and fragments so equivalent URLs deduplicate; fallback matches exact URL when normalization is empty.
- `BK-R03` On URL change during update, a new web archive snapshot is requested; favicon and preview are always reloaded.
- `BK-R04` Archive and unarchive set the flag and bump date_modified without deleting the bookmark or its assets.
- `BK-R05` Unread is a boolean flag toggled independently of archive state; new bookmarks may default to unread via profile setting.
- `BK-R06` Notes are free-form text stored on the bookmark and included in search results and Netscape export inside a linkding-notes marker.
- `BK-R07` Bulk actions (archive, unarchive, delete, tag, untag, read, unread, share, unshare, refresh, snapshot) apply only to bookmarks owned by the acting user.
- `BK-R08` Bulk select-across applies the action to every bookmark matching the current query, not only the selected page.
- `BK-R09` Title falls back to the URL for display when empty; description is independently editable.
- `BK-R10` date_added and date_modified are preserved when provided via the API, enabling sync of external timestamps.
- `BK-R11` Editing a bookmark to a URL already bookmarked by the same owner is rejected as a validation error.
- `BK-R12` Deleting a bookmark hard-deletes it and removes its stored preview image file.
- `BK-R13` Search query syntax supports terms,
- `BK-R14` Lists default to newest first and support sort by added/modified/title ascending or descending; title sort uses the resolved title (title or URL).
- `BK-R15` Bookmark lists paginate server-side; the UI uses a per-user page size (default 30, minimum 10) and the REST API uses limit/offset pagination with page size 100.

**Stories:**
- `BK-UC01` [P1] User saves a new bookmark with URL and optional tags (BK-R01, BK-R02, BK-R09, BK-R10)
  - Given a URL with tracking parameters, when the user creates a bookmark, then the stored url_normalized matches an existing bookmark and the existing one is updated
  - Given a new URL, when created, then date_added and date_modified default to now unless provided
  - Given empty title, when displayed, then the URL is shown as the title
- `BK-UC02` [P1] User archives and unarchives bookmarks (BK-R04, BK-R07)
  - Given an active bookmark, when archived, then it moves to the archived list and keeps all data
  - Given an archived bookmark, when unarchived, then it returns to the active list
  - Given a bookmark owned by another user, when bulk archive targets it, then it is not modified
- `BK-UC03` [P2] User marks bookmarks unread/read for later (BK-R05, BK-R07)
  - Given a read bookmark, when marked unread, then it appears in the unread feed and filter
  - Given bulk select across pages, when marked read, then all matching owned bookmarks become read
- `BK-UC04` [P2] User searches bookmarks with query syntax (BK-R13, BK-R14)
  - Given query 'foo #tag !excluded', when searching, then only bookmarks matching term, tag and exclusion are returned
  - Given a malformed query, when searching, then the result list is empty
  - Given sort title_asc, when listing, then bookmarks are ordered by resolved title

## tags (TG) - Per-user tag management with sanitized case-insensitive names, automatic creation on bookmark save, bulk tag/untag and tag merge.
- **Tag**: id, name, date_added, owner
- `TG-R01` Tag names are sanitized by trimming, replacing inner spaces with hyphenes and dropping empty entries.
- `TG-R02` Tag names are unique per owner case-insensitively; lookups match name__iexact and reuse the existing tag.
- `TG-R03` Duplicate tag names differing only by case are deduplicated on parse, sorted alphabetically case-insensitive.
- `TG-R04` Saving a bookmark replaces its tag set with the parsed tag string; missing tags are created for the owner automatically.
- `TG-R05` Bulk tag adds associations to owned bookmarks without removing existing tags; bulk untag removes only the specified tags.
- `TG-R06` Tag names longer than 64 characters are rejected on import and truncated from tag assignment.
- `TG-R07` Auto-tagging rules in the user profile can append additional tag names when a bookmark is saved; failures are logged and do not block saving.
- `TG-R08` Merging tags reassigns every bookmark from the source tags to the target tag and then deletes the source tags atomically.
- `TG-R09` Deleting a tag removes all bookmark associations; bookmarks themselves are not deleted.
- `TG-R10` Tag lists in search can be filtered by

**Stories:**
- `TG-UC01` [P1] User saves bookmark with a tag string (TG-R01, TG-R02, TG-R04)
  - Given tag string 'Foo Bar, baz', when saving, then tags 'Foo-Bar' and 'baz' are created/reused and attached
  - Given an existing tag 'foo-bar' and input 'Foo-Bar', when saving, then the existing tag is reused without duplication
- `TG-UC02` [P2] User merges several tags into one (TG-R08, TG-R09)
  - Given bookmarks tagged a, b and c and target tag t, when merging a,b into t, then all bookmarks carry t and tags a and b no longer exist
- `TG-UC03` [P3] User bulk-tags selected bookmarks (TG-R05)
  - Given 3 bookmarks, when bulk-tagged with 'x', then all 3 have tag x and keep prior tags
  - Given bookmarks already tagged x, when bulk-untagged 'x', then only the x association is removed

## bundles (BD) - Bookmark bundles - saved, ordered filter presets combining free-text search, any/all/excluded tags and unread/shared filters per user.
- **BookmarkBundle**: id, name, search, any_tags, all_tags, excluded_tags, filter_unread, filter_shared, order, owner
- `BD-R01` A bundle requires a name and stores search text, space-separated tag lists for any/all/excluded and unread/shared tri-state filters.
- `BD-R02` Bundle filtering matches bookmarks where any_tags requires at least one match, all_tags requires every tag and excluded_tags rejects any match.
- `BD-R03` Bundle search terms match title, description, notes and URL case-insensitively.
- `BD-R04` Bundles are ordered per user; new bundles append at the end and deletion re-indexes the remaining order.
- `BD-R05` Applying a bundle combines its filters with the current search query and user ownership scoping.
- `BD-R06` A bundle reference in a feed or search resolves only for bundles owned by the requesting user.

**Stories:**
- `BD-UC01` [P2] User creates a bundle preset for a recurring query (BD-R01, BD-R04)
  - Given a new bundle, when created without order, then it is appended after the last existing bundle
  - Given bundle deletion, when confirmed, then remaining bundles are re-ordered sequentially
- `BD-UC02` [P2] User applies a bundle to filter bookmarks (BD-R02, BD-R03, BD-R05)
  - Given a bundle with all_tags 'a b' and excluded_tags 'c', when applied, then only bookmarks having both a and b and neither c-related tag are listed
  - Given bundle filter_unread yes, when applied, then only unread bookmarks are returned

## sharing (SH) - Sharing of bookmarks between authenticated users and anonymous public access, including shared views and RSS feeds.
- **Bookmark**: shared
- **UserProfile**: enable_sharing, enable_public_sharing
- **FeedToken**: key, user
- `SH-R01` A bookmark is shareable only by its owner; non-owners get 404 on write attempts.
- `SH-R02` Shared bookmarks are visible to authenticated users only if the owner enabled sharing; anonymous users additionally require public sharing enabled.
- `SH-R03` The shared bookmarks view exposes no bulk actions; mutations on shared bookmarks are rejected.
- `SH-R04` Shared queries can be filtered per target user via the user parameter, restricted to bookmarks from that user.
- `SH-R05` Feed tokens are 40-hex-character keys, one per user; feed endpoints resolve the user from the token and never expose private bookmarks.
- `SH-R06` The public shared feed requires no token and returns only bookmarks whose owner enabled both sharing and public sharing.
- `SH-R07` Feed items default to 100 entries, support q/unread/shared/bundle filters and sanitize control characters from title and description.
- `SH-R08` A shared bookmark read by a non-owner is read-only; POST actions on non-owned bookmarks return 404.
- `SH-R09` Unsharing removes the bookmark from all shared views immediately; no history is kept.

**Stories:**
- `SH-UC01` [P1] User enables sharing and marks bookmarks shared (SH-R01, SH-R02)
  - Given owner enabled sharing, when a bookmark is marked shared, then authenticated users see it in the shared view
  - Given owner did not enable public sharing, when an anonymous visitor opens the shared page, then the bookmark is not listed
- `SH-UC02` [P2] Anonymous visitor browses public shared bookmarks (SH-R02, SH-R03, SH-R08)
  - Given public sharing enabled and a shared bookmark, when guest opens it, then title, description and URL are visible
  - Given a guest attempts to archive a shared bookmark, when the request is sent, then it fails with 404
- `SH-UC03` [P3] User subscribes to an RSS feed of shared bookmarks (SH-R05, SH-R06, SH-R07)
  - Given a valid feed token, when requesting the shared feed with user param, then only that user's shared bookmarks are returned
  - Given no token, when requesting the public shared feed, then only bookmarks with both sharing flags are listed

## assets (AS) - Per-bookmark generated assets: web archive snapshots, local HTML snapshots, uploaded files, favicons and preview images managed as background tasks.
- **BookmarkAsset**: id, bookmark, file, file_size, asset_type (snapshot|upload), content_type (text/html|application/pdf), display_name, status (pending|complete|failure), gzip
- **Bookmark**: web_archive_snapshot_url, favicon_file, preview_image_file
- States BookmarkAsset: pending -> complete | pending -> failure
- `AS-R01` A web archive snapshot is requested on bookmark creation and on URL change, only when the user enabled web archive integration and background tasks are not disabled.
- `AS-R02` An existing web archive snapshot is not recreated unless force update is requested (URL change).
- `AS-R03` Web archive snapshot failures (rate limiting, provider errors) are logged and leave web_archive_snapshot_url empty; a fallback archive URL is synthesized from the bookmark date for display.
- `AS-R04` Local HTML snapshots create a pending BookmarkAsset processed by a single locked background task that works through pending assets sequentially.
- `AS-R05` HTML snapshot creation can be disabled per request or globally; uploads of user-provided snapshot files are rejected when asset upload is disabled.
- `AS-R06` Favicons and preview images are downloaded in background tasks only when the corresponding profile flag is enabled and background tasks run.
- `AS-R07` Favicon/preview/snapshot background tasks exit silently when the bookmark no longer exists.
- `AS-R08` Assets are only accessible through bookmark-level authorization; asset download re-checks bookmark read access and returns 404 for missing files.
- `AS-R09` Deleting a bookmark cascades to its assets; deleting an asset removes the stored file from disk.
- `AS-R10` Bulk refresh metadata reloads title/description from the website and regenerates the preview image for owned bookmarks.
- `AS-R11` Imported or missing favicons and previews are scheduled only for bookmarks that lack them.

**Stories:**
- `AS-UC01` [P1] New bookmark triggers background asset generation (AS-R01, AS-R04, AS-R06)
  - Given user enabled web archive integration, when bookmark is created, then a snapshot task is queued
  - Given snapshots enabled, when bookmark is created, then a pending snapshot asset exists until the worker completes it
  - Given favicons disabled in profile, when bookmark is created, then no favicon task is queued
- `AS-UC02` [P2] User uploads a custom HTML snapshot for a bookmark (AS-R05, AS-R08)
  - Given asset upload enabled, when a file is uploaded for an owned bookmark, then an asset record is created and downloadable
  - Given asset upload disabled, when upload is attempted, then the request is forbidden
- `AS-UC03` [P3] Bookmark deletion cleans up generated files (AS-R09)
  - Given a bookmark with preview image and assets, when deleted, then the database rows and stored files are removed

## access (AC) - Authentication and authorization modes: local password login, OIDC SSO, authentication proxy, API tokens, guest profile and per-owner data isolation.
- **User**: id, username
- **UserProfile**: user
- **ApiToken**: key, user, name
- **FeedToken**: key, user
- **GlobalSettings**: landing_page, guest_profile_user
- `AC-R01` Every owned resource query filters by owner=request.user; cross-user reads return 404, not 403.
- `AC-R02` API requests authenticate via a bearer ApiToken (40 hex chars) or session; tokens are named per user and revocable.
- `AC-R03` OIDC login can be enabled by configuration; username is derived from a configurable claim (default email).
- `AC-R04` Authentication proxy mode trusts a configurable username header and creates/logs in users without passwords; it replaces password backends when enabled.
- `AC-R05` Unauthenticated requests receive a standard profile (with favicons enabled) or the configured guest profile user profile.
- `AC-R06` GlobalSettings is a singleton; attempts to create a second instance are rejected.
- `AC-R07` Guests cannot perform writes; bookmark create/edit, bulk actions and token management require authentication.
- `AC-R08` CORS is only applied to API paths for explicitly configured origins; credentials are never allowed so cross-origin clients must use API tokens.
- `AC-R09` Login form can be disabled by configuration when an auth proxy or OIDC is the intended entry point.
- `AC-R10` Superusers manage users, global settings (landing page, guest profile) and raw data through the Django admin site.
- `AC-R11` Entities are identified by auto-increment integer primary keys that are exposed in URLs and API payloads.

**Stories:**
- `AC-UC01` [P1] User logs in and manages bookmarks (AC-R01, AC-R02, AC-R07)
  - Given valid credentials, when user logs in, then only own bookmarks are listed
  - Given an API token, when calling the REST API, then requests act as the token owner
  - Given no session, when calling write endpoints, then authentication is required
- `AC-UC02` [P2] Admin configures global settings and guest access (AC-R05, AC-R06, AC-R10)
  - Given a superuser, when editing global settings, then landing page and guest profile can be changed once only
  - Given a guest profile user configured, when an anonymous visitor browses, then that profile's display preferences apply
- `AC-UC03` [P3] Deployment uses SSO via OIDC or auth proxy (AC-R03, AC-R04, AC-R09)
  - Given OIDC enabled, when a user authenticates via the provider, then a local account is created from the username claim
  - Given auth proxy enabled, when a request carries the username header, then the user is authenticated without a password

## Non-functional
- `NF01` Background work (favicons, previews, metadata, web archive, HTML snapshots) runs as queued Huey tasks and is skipped entirely when LD_DISABLE_BACKGROUND_TASKS is set.
- `NF02` HTML snapshot processing is serialized by a single task lock because single-file cannot run instances in parallel; pending assets are picked up on worker startup.
- `NF03` Background tasks retry up to 5 times with exponential backoff starting at 15 seconds.
- `NF04` Database URL uniqueness is enforced per owner via a normalized URL field that strips tracking parameters and fragments.
- `NF05` Shared-bookmark visibility is evaluated per request against owner profile flags; missing bookmarks are reported as 404 rather than 403 to avoid enumeration.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream sissbruecker/linkding at commit 33a9c58f57225a81d820ebd47bae653264fcbc59 on the master branch.
- `A02` Local user/password and OIDC/proxy authentication share the same bookmark rules; SSO provisioning details are treated as configuration.
- `A03` Single-user deployments are modeled as one user account with optional auth disabled by reverse-proxy login.
- `A04` The deprecated Monolith snapshot path and CDX API snapshot loading were removed/stubbed upstream and are excluded.

## Constraints
- **team**: na: upstream open-source project; no delivery team constraint verified
- **deadline**: na: no deadline; continuous upstream development on master
- **budget_monthly**: na: self-hosted Django stack with no mandated cloud spend
- **infra_allowed**: ['single host or container running Django via uwsgi plus a worker process for Huey tasks', 'SQLite file storage (default) or PostgreSQL via LD_DB_ENGINE=postgres', 'outbound HTTP access to bookmarked sites, favicons, preview services and web.archive.org', 'optional OIDC identity provider or trusted reverse-proxy auth for SSO']
- **infra_forbidden**: ['multi-tenant SaaS hosting with per-customer databases; the model is one instance with per-user ownership', 'environments that cannot run a persistent Huey worker or serialize the HTML snapshot task lock (NF01, NF02)']

## Technical plan
- **language**: Django 6 + Django REST Framework (Python), server-rendered templates plus JSON API
- **db**: SQLite by default (data/db.sqlite3); PostgreSQL via LD_DB_ENGINE=postgres; Huey task queue backed by SQLite
- **background**: Huey queued tasks for favicons, previews, metadata, HTML snapshots and web archive (NF01-NF03)
- **auth**: local password, OIDC (mozilla-django-oidc) or trusted auth proxy; API bearer tokens
- **storage**: local filesystem for snapshots, favicons and preview images under the data dir
- `D01` Bookmark uniqueness is enforced on a normalized URL per owner that strips tracking parameters and fragments
  - because: NF04 and BK-R01/R02 require deduplication so re-saving a link updates instead of duplicating; normalization lives in a stored field for indexed lookups
  - rejected: exact-URL uniqueness or client-side dedup only (rejected: tracking params and fragments would defeat dedup; server must be authoritative)
  - accepted_loss: distinct URLs that differ only in tracking params collapse; rare false merges possible
  - revisit_when: users report legitimate distinct pages being merged
- `D02` All background work runs as Huey tasks with up to 5 exponential-backoff retries and a global lock for HTML snapshots
  - because: NF01-NF03 require queueing, retries and serialization; single-file HTML snapshotting cannot run in parallel (NF02)
  - rejected: synchronous asset generation in request path (rejected: would make bookmark saves slow and block on remote fetches)
  - accepted_loss: assets appear asynchronously; failures are silent after retries and need manual refresh
  - revisit_when: asset staleness complaints or queue backlog under heavy use
- `D03` Sharing is a per-bookmark flag gated by owner profile flags, evaluated per request with 404-not-403 for missing content
  - because: NF05 and SH-R01..R03 need per-request visibility checks that do not leak bookmark existence to unauthorized users
  - rejected: ACL tables per bookmark or public-by-default sharing (rejected: SH rules keep sharing owner-controlled and simple)
  - accepted_loss: sharing granularity is all-or-nothing per bookmark; no per-user share lists
  - revisit_when: users need targeted sharing to specific users
- `D04` REST API uses named, revocable per-user bearer tokens in addition to session auth
  - because: AC-R02 requires token auth for extensions and scripts; named tokens allow selective revocation
  - rejected: single shared API key or OAuth-only access (rejected: AC-R02 needs per-user named revocable tokens; OIDC is optional)
  - accepted_loss: tokens are bearer credentials; a leaked token grants full user access until revoked
  - revisit_when: a security requirement for scoped/short-lived tokens emerges

## Data model
- **User**: id, username
  - user -> UserProfile (one-to-one)
  - user -> ApiToken (one-to-many)
  - user -> FeedToken (one-to-many)
  - owner -> Bookmark (one-to-many)
  - owner -> BookmarkBundle (one-to-many)
  - owner -> Tag (one-to-many)
- **UserProfile**: user, enable_sharing, enable_public_sharing
  - user -> User (one-to-one)
- **ApiToken**: key, user, name
  - user -> User (many-to-one)
- **FeedToken**: key, user
  - user -> User (many-to-one)
- **GlobalSettings**: landing_page, guest_profile_user
- **Bookmark**: id, url, url_normalized, title, description, notes, unread, is_archived, shared, web_archive_snapshot_url, favicon_file, preview_image_file, date_added, date_modified, owner
  - owner -> User (many-to-one)
  - bookmark -> BookmarkAsset (one-to-many)
- **BookmarkAsset**: id, bookmark, file, file_size, asset_type, content_type, display_name, status, gzip
  - bookmark -> Bookmark (many-to-one)
- **BookmarkBundle**: id, name, search, any_tags, all_tags, excluded_tags, filter_unread, filter_shared, order, owner
  - owner -> User (many-to-one)
- **Tag**: id, name, date_added, owner
  - owner -> User (many-to-one)

## Contracts
- Contract `rest_api` [http] bookmarks -> browser extension -> bookmarklet clients -> external API clients (BK-R01, BK-R02, BK-R07, BK-R08, BK-R10, BK-R15, AC-R02)
  - idempotency: create deduplicates on url_normalized per owner; edit to an already-bookmarked URL is rejected (BK-R01, BK-R11)
- Contract `asset_pipeline` [queue] assets -> web.archive.org -> bookmarked sites -> favicon services (AS-R01, AS-R02, AS-R03, AS-R04, AS-R06, AS-R07, AS-R09)
  - idempotency: pending BookmarkAsset rows are the unit of work; completed assets are not recreated unless force update (AS-R02, AS-R04)
  - on_failure: tasks retry up to 5 times with exponential backoff from 15s; final failure leaves status=failure and empty snapshot URL with synthesized fallback (AS-R03, NF03)
- Contract `feeds` [http] sharing -> RSS readers (SH-R01, SH-R02, SH-R04, SH-R05, SH-R06)
  - idempotency: feed tokens are stable per user; feed content reflects current shared bookmarks (SH-R04..SH-R09)
- Contract `authentication` [http] access -> OIDC identity provider -> trusted auth proxy -> Django session clients (AC-R02, AC-R03, AC-R04, AC-R05, AC-R07, AC-R09)
  - idempotency: OIDC/proxy login provisions or logs in the mapped user idempotently per request (AC-R03, AC-R04)
- Contract `internal_admin` [screen] access -> superuser (AC-R06, AC-R10)
  - idempotency: GlobalSettings is a singleton; second instance creation is rejected (AC-R06)

---
Gate status: OK
