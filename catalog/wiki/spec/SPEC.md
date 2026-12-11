# Spec (generated; do not edit)

**For teams needing a self-hosted knowledge base, Wiki.js turns Markdown/visual pages into a permissioned, searchable, multi-site wiki with git-backed storage and real-time collaboration.**  (size L)

**Users:** reader: Person (anonymous guest or account) who reads published pages, searches and comments where page rules allow; author: Account member who creates, edits, moves, comments on and deletes pages within granted page permissions; admin: Holder of manage:system or manage:* permissions administering users, groups, sites, storage and settings; api_client: Personal access token, API key or MCP OAuth grant calling the REST API or MCP server with declared scopes

**Scope:** Pages with path/locale identity, publish states (draft, published, scheduled window), aliases, tags, templates and password locks; Group-driven page permission rules (match kinds, modes, specificity bands) plus global and elevated permissions; Authentication strategies, sessions, TOTP 2FA, passkeys, API keys, personal access tokens, SCIM provisioning; Render pipeline that sanitizes HTML per author permissions, extracts TOC/links/search text and queues rendering; Page history as full-version snapshots enabling diff, restore and recycle-bin recovery; Storage targets (db, disk, S3, GCS, Azure, git, SFTP) with an outbox that replays changes as remote commits; Comments with annotations, live notes, ratings, page watching and notification fan-out; Multi-site hosting by hostname, site assets, navigation tree and placement automations

**Out of scope:** Frontend editor internals (visual editor canvas, block editor widgets); Importer implementations for Confluence, MediaWiki, DokuWiki, XWiki, HedgeDoc; Theme/CSS authoring internals and Iconify set management; Billing, subscriptions and payment flows (none exist); Frontend i18n completeness tooling

## pages (PAG) - A page is the core content unit - addressed by site+locale+path, versioned on every change, and moved through draft/published/scheduled states.
- **Page**: id, siteId, locale, path, hash, alias, title, description, icon, editor, contentType, content, render, publishState, publishStartDate, publishEndDate, isBrowsable, isSearchable, isEditLocked, isTemplate, password, tags, relations, localeGroupId, toc, scripts, config, ratings, authorId, creatorId, createdAt, updatedAt, contentUpdatedAt, lastReviewedAt, lifecycleBanner
- **PageHistory**: id, pageId, action, authorId, meta, changedFields, createdAt
- **PageAlias**: alias
- **PageTag**: name
- States Page: draft -> published | scheduled
- `PAG-R01` A page is uniquely identified by the triple (siteId, locale, path); creating or moving onto an occupied path is refused with a conflict.
- `PAG-R02` Page creation requires a non-empty trimmed title and, for body-bearing editors, non-empty content; bodyless editors (blog, feedback, redirect) keep a settings document instead.
- `PAG-R03` New pages default to publishState published; a scheduled page must carry a start or an end date or the save is refused.
- `PAG-R04` A page is live when published, or scheduled and inside its window (on/after start, before end, either bound optional); draft is never live.
- `PAG-R05` A non-live page is visible only to actors holding write:pages or manage:pages on it; anonymous readers and API keys never see unpublished pages.
- `PAG-R06` On a published page the start/end dates are metadata (e.g. blog post dates) and do not gate visibility; they gate only scheduled pages.
- `PAG-R07` The redirect editor produces a doorway page that defaults to non-browsable and non-searchable, and its target must be a rooted wiki path or an http(s) URL.
- `PAG-R08` isEditLocked blocks every write path (update, convert, move, delete, owners, lifecycle rules) with a locked error, except changes ingested by a storage import where the remote is authoritative.
- `PAG-R09` isTemplate is honored only when the author holds manage:pages on the page; other authors' flag values are ignored rather than refused.
- `PAG-R10` A password-protected page withholds its render from readers until unlocked; the password itself is stored on the page row.
- `PAG-R11` Moving a page may change path, locale and title in one operation; a locale change detaches the page from its translation set first.
- `PAG-R12` After a move, inbound links and aliases pointing at the old address are re-resolved where the mover holds permission; failures are reported as skipped relinks.
- `PAG-R13` Deleting a page writes a 'deleted' history version holding the full snapshot, removes the row, its tree entry and navigation menu, and notifies watchers.
- `PAG-R14` Restoring a page reuses the same id from the deletion version so all prior versions and /_version/ links return; a stale versionId is refused with conflict.
- `PAG-R15` On restore, embedded scripts and styles come back only if the restorer holds write:scripts/write:styles at the destination, and a taken alias or occupied path is refused or dropped.

**Stories:**
- `PAG-UC01` [P1] Author creates a Markdown page under a path and it becomes live immediately. (PAG-R01, PAG-R02, PAG-R03, PAG-R04)
  - Given write:pages on /docs, when an author saves title and content at /docs/intro, then the page is published, searchable and browsable by default
  - Given /docs/intro exists, when another author creates at the same path and locale, then the request fails with a duplicate-path conflict
- `PAG-UC02` [P1] Author schedules a page to appear inside a date window. (PAG-R03, PAG-R04, PAG-R06)
  - Given a scheduled page with start tomorrow, when a reader views it today, then it is answered as not found; the same page is visible to its editors
- `PAG-UC03` [P1] Author moves a page and its inbound links follow. (PAG-R11, PAG-R12)
  - Given page A linking to /old/path, when an editor moves it to /new/path, then the link is rewritten where permitted and skipped entries are reported
- `PAG-UC04` [P2] Author deletes a page and later restores it from the recycle bin. (PAG-R13, PAG-R14, PAG-R15)
  - Given a deleted page, when restored with the current deletion versionId, then the same id, content and history return; scripts return only for authors holding write:scripts
- `PAG-UC05` [P2] Admin locks a page against edits. (PAG-R08)
  - Given isEditLocked true, when any write path attempts an edit, then it is refused with 423 unless the write comes from a storage import
- `PAG-UC06` [P3] Author marks a page as a template for the From Template dialog. (PAG-R09)
  - Given an author with manage:pages on the page, when saving isTemplate true, then the flag is stored; without it the value is ignored

## permissions (PRM) - Page access is decided by pooled group rules - match kind, path/tag selector, mode and specificity - plus group-wide global permissions with elevated guards.
- **Group**: id, name, permissions, rules, tfaRequired, isSystem, externalId, isProvisioned
- **GroupRule**: roles, match, mode, path, tags, sites, locales
- **UserGroup**: userId, groupId
- `PRM-R01` Nothing is granted by default - a permission with no matching rule is denied, so an empty group can read nothing.
- `PRM-R02` A group grants page permissions only through rules, each naming permissions (roles), a match kind, a path or tags selector, a mode and optional site/locale scoping.
- `PRM-R03` Match kinds ordered weakest to strongest - path prefix, path suffix, path subtree, regex, any tag, all tags, exact path; tag rules outrank loose path rules regardless of depth.
- `PRM-R04` When several rules match a permission on a page, the most specific wins by band, then path length, then match kind, then mode.
- `PRM-R05` Modes order ALLOW < DENY < FORCEALLOW - a DENY overrides ALLOWs at equal specificity and FORCE ALLOW overrides DENY.
- `PRM-R06` A rule speaks only for the sites and locales it names; empty scoping lists mean the whole instance.
- `PRM-R07` An actor's effective rules are the pooled rules of all their groups; anonymous requests resolve as the GUESTS system group.
- `PRM-R08` Group-wide permissions (access:admin, manage:users, manage:groups, manage:sites, manage:storage, manage:theme, read:audit, manage:system and others) are checked per route and flattened onto the session at login.
- `PRM-R09` manage:system bypasses every permission check everywhere; five elevated permissions (write:users, manage:users, write:groups, manage:groups, manage:system) guard each other's administration.
- `PRM-R10` Only a manage:system holder may move users into or out of elevated groups; manage:users may not touch accounts belonging to manage:system groups.
- `PRM-R11` manage:groups is stopped only by manage:system while write:groups is stopped by any elevated permission when editing group membership.
- `PRM-R12` Group rules are cached in memory and every write reloads them locally and publishes a refresh so all HA instances converge.
- `PRM-R13` Locale-scoped permissions (read:locale, write:locale and companions like glossary management) are decided by rules limited to site+locale, falling back per documented precedence.
- `PRM-R14` The guests group's rules may only grant a restricted allowlist of page permissions; system groups cannot be edited like normal groups.

**Stories:**
- `PRM-UC01` [P1] Admin closes a docs branch to guests with a DENY rule and opens one subtree with FORCE ALLOW. (PRM-R01, PRM-R03, PRM-R04, PRM-R05)
  - Given a guests rule DENY on path docs, when a guest reads docs/secret, then denied; docs/public tagged 'public' with FORCE ALLOW on the tag is readable
- `PRM-UC02` [P1] Logged-in user in two groups gets pooled permissions. (PRM-R07)
  - Given groups A (read /a) and B (write /b), when the user requests /b/page, then B's write rule applies; rules from both groups are candidates
- `PRM-UC03` [P1] Anonymous visitor reads public pages. (PRM-R07, PRM-R14)
  - Given no session, when a page is requested, then access is decided by the GUESTS group's rules; with no grant the page is denied
- `PRM-UC04` [P2] Admin changes a group's rules and all instances see it. (PRM-R12)
  - Given a rule edit, when saved, then the local cache reloads and a pub/sub message makes peer instances reload before the next request
- `PRM-UC05` [P2] manage:users admin tries to edit a manage:system user. (PRM-R09, PRM-R10)
  - Given a caller holding manage:users but not manage:system, when editing a manage:system group member, then the request is refused

## identity (IDS) - Accounts authenticate through pluggable strategies with TOTP 2FA, passkeys, sessions, API keys, personal tokens and SCIM provisioning.
- **User**: id, email, name, handle, auth, meta, passkeys, prefs, isActive, isVerified, isSystem, lastLoginAt, externalId, isProvisioned
- **AuthStrategy**: id, module, isEnabled, config, enforceTfa
- **UserKey**: userId, token, kind, meta, expiresAt
- **ApiKey**: id, keyShort, permissions, expiresAt
- **PersonalToken**: id, userId, name, keyShort, scopes, expiration, lastUsedAt, clientId, refreshHash
- **OAuthClient**: id, clientId, grants
- States User: unverified -> active -> disabled
- `IDS-R01` A user signs in through an enabled authentication strategy module (local, ldap, oidc, saml, etc.) selected per site or globally.
- `IDS-R02` Local auth stores the password hash inside the user's auth blob per strategy; secrets are never returned by the API - only state flags like isPasswordSet and isTfaSetup.
- `IDS-R03` TOTP 2FA can be required by the strategy (enforceTfa), by the user (tfaRequired) or by any group the user belongs to (tfaRequired on the group).
- `IDS-R04` A 2FA continuation token survives at most 5 wrong codes before it is destroyed and the login must restart.
- `IDS-R05` Sessions carry authenticated user and flattened group permissions; logout and session purge tasks revoke them.
- `IDS-R06` API keys authenticate requests with their own permission set, evaluated against the key's permissions rather than the session's.
- `IDS-R07` Personal access tokens store only an 8-char key tail plus scopes like pages:write; a write scope implies read; routes must declare config.scope for a token to be accepted.
- `IDS-R08` OAuth grants for MCP clients mint short-lived access tokens accepted on /_mcp only, with rotating refresh tokens stored as SHA-256 hashes.
- `IDS-R09` SCIM provisioning manages users and groups via bearer token; DELETE is honored only for accounts/groups the client owns (isProvisioned).
- `IDS-R10` A user's @handle is optional, unique case-insensitively and is the only way they can be mentioned in comments.
- `IDS-R11` Elevated-permission guards apply to every user/group write surface including SCIM, not just the admin API.
- `IDS-R12` Deactivating or deleting a user cascades their sessions, tokens, ratings and group memberships; provisioned accounts can be re-adopted by a directory on next write.
- `IDS-R13` Passkeys are stored per user in the passkeys blob and count as a remaining way into the account when evaluating lockout of other providers.
- `IDS-R14` Strategy config props marked sensitive are masked as SENSITIVE_MASK on read and an unchanged mask on write keeps the stored secret.

**Stories:**
- `IDS-UC01` [P1] User logs in with local credentials and lands on their redirect target. (IDS-R01, IDS-R02, IDS-R05)
  - Given an enabled local strategy and valid credentials, when the user logs in, then a session is created with flattened group permissions and the configured redirect applies
- `IDS-UC02` [P1] User with TOTP enabled completes the second factor. (IDS-R03, IDS-R04)
  - Given a valid password, when TOTP is required, then a continuation token is issued; after 5 wrong codes the token is destroyed and login restarts
- `IDS-UC03` [P1] Author creates a scoped personal access token for scripts. (IDS-R07)
  - Given scopes pages:write and comments:read, when the token is created, then only routes declaring matching config.scope accept it and the secret is shown once
- `IDS-UC04` [P2] Admin provisions users from an identity directory via SCIM. (IDS-R09, IDS-R12)
  - Given a SCIM bearer token, when it deletes a provisioned user, then the account is removed; deleting a manually created account is refused
- `IDS-UC05` [P2] MCP client obtains access through OAuth consent. (IDS-R08)
  - Given a registered OAuth client and user consent, when tokens are issued, then access tokens work only on /_mcp and refresh rotates the stored hash

## rendering (REN) - The render pipeline post-processes editor HTML into sanitized render, TOC, search text and links, queues browser rendering and re-renders on changes.
- **PageRenderQueue**: id, pageId, contentHash, status, attempts
- **RenderedPage**: render, toc, searchContent, links
- States PageRenderQueue: queued -> rendering -> done | failed
- `REN-R01` Every save post-processes the submitted render through sanitize, producing the stored render plus TOC, search text and extracted links.
- `REN-R02` Sanitization strips everything the saving author may not embed - iframes and styles require write:scripts and write:styles page permissions respectively.
- `REN-R03` Scripts and styles in stored render come back empty on restore unless the restorer holds the matching embed permission.
- `REN-R04` The same sanitize rules are applied to browser-side previews, so what an author sees matches what is stored.
- `REN-R05` Post-processing extracts heading anchors (slugified), builds the TOC honoring a configurable depth, collects outbound links for the link graph and flattens search text.
- `REN-R06` Icon references are inlined after sanitization; content produced after the sanitizer is never re-checked.
- `REN-R07` Pages are rendered asynchronously through a render queue keyed by content hash; the scheduled render-pages task drains it in slices and re-queues leftovers.
- `REN-R08` A save whose sanitized output differs from expectations can be re-rendered by comparing the stored content hash; rerender requests are queued per page.
- `REN-R09` Search indexing consumes searchContent and title/path into a tsvector built with the page locale's dictionary; locale moves trigger reindexing.
- `REN-R10` The app shell served to non-JS clients describes the page from the stored row - title, description, render for indexable pages - cached and invalidated on every page change.

**Stories:**
- `REN-UC01` [P1] Author saves a page with headings, links and an iframe. (REN-R01, REN-R02, REN-R05)
  - Given write:pages but not write:scripts, when saving HTML with an iframe, then the stored render has the iframe stripped while headings, TOC and links are extracted
- `REN-UC02` [P1] Batch of edits is rendered without blocking saves. (REN-R07)
  - Given queued render jobs, when the render-pages task runs, then it processes a slice and hands the remainder to a fresh job
- `REN-UC03` [P2] Admin triggers a full re-render after upgrading the renderer. (REN-R08)
  - Given pages whose content hash predates the renderer, when re-render is requested, then each page's render is regenerated and stored with the new hash

## storage (STO) - Content is mirrored to pluggable storage targets; an ordered outbox replays accepted changes as commits so git-like targets converge across instances.
- **StorageTarget**: id, siteId, module, isEnabled, contentTypes, assetDelivery, config, state
- **StorageOutbox**: id, targetId, kind, op, path, previousPath, label, message, data, actorId, batchId, createdAt
- **StorageSyncState**: targetId, remote, branch, commit, updatedAt
- States StorageOutbox: pending -> replayed
- `STO-R01` Each site configures storage targets per module (db, disk, s3, gcs, azure, git, sftp) selecting which content types are written and optionally served back.
- `STO-R02` Every page save, move and delete mirrors the page to its targets; assets are written to asset-capable targets in parallel.
- `STO-R03` For targets whose local copy is not shared (e.g. git working copy per pod), each change is recorded in the outbox as put/delete/move with a snapshot of the file bytes.
- `STO-R04` The sync task replays outbox entries oldest-first as commits on whichever instance runs it, so the database queue is the shared truth across HA instances.
- `STO-R05` A batchId groups changes made by one job (e.g. Check and Fix Content) into a single commit rather than one per change.
- `STO-R06` storageSyncState records the remote, branch and last agreed commit; a retargeted remote or branch restarts sync rather than diffing against an unknown commit.
- `STO-R07` An import from a target is authoritative: it may write locked pages and deletions that normal saves refuse, tracked by an importing async context.
- `STO-R08` Pages and assets adopted from storage get their identity from the stored metadata; collisions with existing assets are guarded before adoption.
- `STO-R09` Target health is recorded as state (healthy/warning/error with message) by the storage model as it dispatches, surfaced on the admin status card.
- `STO-R10` Sensitive module config props are masked on read and an unchanged mask on write preserves the stored secret.
- `STO-R11` Asset delivery can stream or redirect via direct access URLs; servedTypes must be a subset of stored types.
- `STO-R12` Orphaned storage entries are reconciled by comparing the target's file listing against known pages and assets during sync.

**Stories:**
- `STO-UC01` [P1] Author saves a page and it is committed to the git target. (STO-R02, STO-R03, STO-R04)
  - Given a git target enabled for pages, when a page is saved, then an outbox put entry with the file bytes is queued and the next sync commits it with the author's message
- `STO-UC02` [P1] Two HA instances both accept writes. (STO-R03, STO-R04, STO-R06)
  - Given two instances writing to one git remote, when sync runs, then both instances' outbox entries replay in id order as commits regardless of which pod made them
- `STO-UC03` [P2] Admin runs Check and Fix Content producing many changes. (STO-R05)
  - Given a content-fix run touching 40 pages, when sync replays, then the changes sharing a batchId become one commit
- `STO-UC04` [P2] Git remote gains a page edited externally. (STO-R07, STO-R08)
  - Given a remote commit adding a page, when sync pulls, then the page is adopted into the wiki even if a same-path local page was edit-locked

## collaboration (COL) - Readers and authors interact around pages through comments with annotations, live notes, ratings, watching and notification fan-out.
- **Comment**: id, pageId, parentId, content, authorId, authorName, authorEmail, authorIP, meta, deletedAt, createdAt, updatedAt
- **CommentAnnotation**: id, commentId, position, note, anchor, resolvedBy, resolvedAt
- **LiveNote**: id, pageId, content, revisions
- **PageRating**: pageId, userId, kind, value
- **PageWatch**: pageId, userId
- **Notification**: id, userId, category, variant, data, readAt
- States Comment: active -> deleted (soft via deletedAt; replies may keep a placeholder)
- `COL-R01` Comments attach to a page and may reply one level deep; a reply cannot carry page annotations - only a thread-starting comment can.
- `COL-R02` A comment and its annotations are written in one transaction, so a comment never exists without the passages it annotates.
- `COL-R03` Comment authors are denormalized onto the row (name, email, IP) and @mentions resolve against user handles.
- `COL-R04` Deleting a comment keeps it as a placeholder while it has replies; a moderator may delete a whole thread cascade-style.
- `COL-R05` Live notes are collaborative per-page documents with revision rows; untouched ones are purged by a scheduled task.
- `COL-R06` Ratings are per user per page under the site's active scale (thumbs or stars); re-rating replaces the row and totals are cached on the page.
- `COL-R07` Page watching subscribes a user to page events; watchers receive notifications for comments, edits and lifecycle changes.
- `COL-R08` Notification categories (comment reply, mention, watched page, page created/deleted, lifecycle, review requested, feedback status) fan out to watchers and mentioned users with per-user channel preferences.
- `COL-R09` User notification preferences store only deviations from category defaults; setting back to default deletes the row.
- `COL-R10` Notification delivery runs through scheduled workers that dispatch events and drain mail, with purge tasks cleaning old notifications.
- `COL-R11` Page approval workflows let reviewers approve or reject suggested edits before they apply, tracked as page edit submissions.
- `COL-R12` Comment list endpoints are authorized per page rules (read:comments / write:comments), not by global route permissions.

**Stories:**
- `COL-UC01` [P1] Reader comments on a passage of a page. (COL-R01, COL-R02, COL-R03, COL-R12)
  - Given write:comments on the page, when a reader posts a comment with two text anchors, then the comment and both annotations exist atomically and mentions resolve
- `COL-UC02` [P1] Author deletes a comment thread. (COL-R04)
  - Given a comment with replies, when deleted without withReplies, then it remains as a placeholder; with withReplies the whole thread cascades
- `COL-UC03` [P2] Reader rates a page with stars. (COL-R06)
  - Given stars mode active, when a user rates 4 stars twice, then one row exists and the page's cached rating reflects the latest value
- `COL-UC04` [P2] Watcher is notified of page changes. (COL-R07, COL-R08, COL-R10)
  - Given a user watching a page, when it is edited or receives a comment, then a notification is queued for that user per their channel preferences

## sites (SIT) - One instance hosts multiple sites resolved by hostname, each with its own config, assets, content and lifecycle.
- **Site**: id, hostname, isEnabled, config, createdAt
- **SiteAsset**: siteId, kind, data
- States Site: disabled -> enabled
- `SIT-R01` A site's hostname is unique; the wildcard hostname '*' acts as catch-all when no exact hostname mapping exists.
- `SIT-R02` Hostname resolution prefers an exact match and falls back to '*' unless strict resolution is requested.
- `SIT-R03` A site carries a JSON config (title, description, SEO, locale defaults, maintenance mode) merged over instance defaults.
- `SIT-R04` Site logos, favicons and login backgrounds are stored as bytea rows keyed by (siteId, kind) so they survive an empty data directory.
- `SIT-R05` createSite seeds the site's own navigation menu; every site write reloads hostname mappings locally and broadcasts a reload to peer instances.
- `SIT-R06` deleteSite refuses while the site still has live content unless forced; in one transaction it removes menus, storage targets, approval rules, tags, page history and inbound cross-site links.
- `SIT-R07` A forced site delete cascades pages, assets, tree entries, comments, ratings, watches and render queue rows for that site only.
- `SIT-R08` Maintenance mode and read-only restrictions are driven by site config and enforced on routes.
- `SIT-R09` The sitemap lists only pages the GUESTS group may read; robots.txt and sitemap.xml are generated per site SEO settings.
- `SIT-R10` Site assets are served under /_site and cached hard; an absent upload falls back to the built-in asset.

**Stories:**
- `SIT-UC01` [P1] Admin adds a second site on its own hostname. (SIT-R01, SIT-R02, SIT-R05)
  - Given hostname docs.example.com, when created, then requests to that host resolve to the new site while other hosts still hit '*'
- `SIT-UC02` [P1] Admin uploads a site logo. (SIT-R04, SIT-R10)
  - Given an enabled site, when a logo is uploaded, then it is stored as a siteAssets row and served under /_site
- `SIT-UC03` [P2] Admin deletes an empty site. (SIT-R06)
  - Given a site with no live pages, when deleted, then its config rows go in one transaction; a site with content refuses unless forced
- `SIT-UC04` [P3] Crawler fetches sitemap. (SIT-R09)
  - Given guests rules granting /public, when sitemap.xml is requested, then only guest-readable published pages are listed

## navigation (NAV) - The tree mirrors pages, folders and assets per site+locale; menus are inherited down the tree and automations keep them in sync.
- **TreeEntry**: id, siteId, locale, folderPath, fileName, hash, type, title, navigationMode, navigationId, tags, meta
- **NavigationMenu**: id, siteId, locale, items
- `NAV-R01` Every page, folder and asset has a tree entry scoped by (siteId, locale) with an ltree folderPath and an encoded fileName.
- `NAV-R02` Folder paths are unique per site+locale via a digest unique index; concurrent folder creation cannot duplicate a folder.
- `NAV-R03` Each entry's navigationMode is inherit or override; a page inherits the menu of its nearest ancestor that overrides, falling back to the site-wide menu for its locale.
- `NAV-R04` A site-wide menu exists per (siteId, locale) and is the fallback sidebar for pages that inherit nothing closer.
- `NAV-R05` Creating a page or folder triggers navigation automation that places it in its parent folder's menu when that menu automates placement.
- `NAV-R06` Deleting a page removes its menu link; moving a page migrates the link to the new location; relabeling updates link labels.
- `NAV-R07` Menus keyed by a tree entry are deleted with the entry; orphaned menus are purged by a scheduled task.
- `NAV-R08` Tree folderPath uses ltree for hierarchy queries while locale stays a plain string; labels are encoded so non-Latin names are safe.
- `NAV-R09` Moving or copying a page carries its sidebar inheritance decision - copies start on the menu their new location inherits.
- `NAV-R10` Assets appear in the tree for file-manager browsing but have no sidebar inheritance.

**Stories:**
- `NAV-UC01` [P1] Reader browses the sidebar of a page. (NAV-R03, NAV-R04)
  - Given a page under /docs with no override, when rendered, then the sidebar shows the nearest overriding ancestor menu or the site-wide locale menu
- `NAV-UC02` [P1] Author creates a page inside an automated folder. (NAV-R05, NAV-R01)
  - Given a folder whose menu auto-places children, when a page is created under it, then a link to the page appears in that menu
- `NAV-UC03` [P2] Author moves a page across folders. (NAV-R06, NAV-R09)
  - Given a menu link to /a/page, when the page moves to /b/page, then the link migrates to the new path and inherits /b's menu context

## Non-functional
- `NF01` Page uniqueness per (site, locale, path) is enforced by a database unique index, so concurrent creates cannot produce duplicates.
- `NF02` Every page change writes a full-version pageHistory row; rendered HTML is deliberately not stored in history.
- `NF03` Whether a page is live is decided by one SQL condition shared by every read path, so listings, search and views cannot disagree.
- `NF04` Page permission rules are pooled in memory per request and reloaded cluster-wide via pub/sub whenever a group's rules change.
- `NF05` Rendered HTML is sanitized against the saving author's embed permissions (write:scripts, write:styles) before storage and again for previews.
- `NF06` Storage targets receive changes through an ordered outbox of put/delete/move entries replayed as commits; a sync state row records the last agreed remote commit.
- `NF07` Scheduled publishing compares publishStartDate/publishEndDate as UTC instants; either bound may be open.

## Assumptions (assumed, not confirmed)
- `A01` Assumed the scarlett branch (Wiki.js 3.x development) is the canonical upstream state; the spec describes the code as committed there.
- `A02` Assumed the GUESTS system group is how anonymous access is expressed; readers without an account act through its rules.

## Constraints
- **team**: na: upstream open-source project maintained by the requarks/Wiki.js team and community
- **deadline**: na: rolling upstream releases on the scarlett branch; no project deadline
- **budget_monthly**: na: open-source project without a project budget
- **infra_allowed**: ['self-hosted Node.js server, single process or HA cluster', 'PostgreSQL database', 'optional S3, GCS, Azure Blob, git or SFTP storage targets']
- **infra_forbidden**: ['external search engine as a hard dependency']

## Technical plan
- **runtime**: Node.js + TypeScript backend on Fastify; separate frontend build
- **api**: REST endpoints under /_api with per-route scope config plus an MCP server at /_mcp for OAuth-granted clients
- **database**: PostgreSQL via drizzle-orm and the pg driver
- **realtime**: Yjs/lib0 documents over @fastify/websocket for live notes and presence
- **auth**: pluggable strategy modules (local, ldapts, openid-client, node-saml) with @fastify/session sessions
- **storage**: pluggable targets: db, disk, AWS S3, GCS, Azure Blob, git via simple-git, SFTP via ssh2-sftp-client
- **jobs**: in-process scheduled workers for render queue drain, storage outbox sync, notifications and purges
- **search**: PostgreSQL tsvector built with the page locale's dictionary; no external search engine
- `D01` Every page change writes a full-version pageHistory row and rendered HTML is excluded from history
  - because: NF02: full snapshots make diff, restore and recycle-bin recovery independent of incremental state
  - rejected: Diff-only or patch-based history
  - accepted_loss: Storage grows with every save on every page
  - revisit_when: History size becomes a capacity problem
- `D02` Page liveness is decided by one SQL condition shared by every read path
  - because: NF03: listings, search and views cannot disagree about whether a page is live
  - rejected: Per-endpoint status filtering logic
  - accepted_loss: The single predicate carries all publish/schedule semantics and must stay correct
  - revisit_when: Query performance requires splitting the condition
- `D03` Storage targets receive changes through an ordered outbox table replayed as remote commits
  - because: NF06 and STO-R04: the database queue is the shared truth across HA instances and pods without shared filesystems
  - rejected: Direct writes to remote storage on each save
  - accepted_loss: Remote storage lags the database until the sync task drains the outbox
  - revisit_when: Sync lag becomes user-visible on asset delivery
- `D04` Group permission rules are pooled in memory per request and reloaded cluster-wide via pub/sub on write
  - because: NF04 and PRM-R12: rule evaluation must be fast on every read while staying convergent across instances
  - rejected: Evaluating group rules from the database on every request
  - accepted_loss: A brief stale window exists until the pub/sub reload lands
  - revisit_when: Permission changes must be effective instantly cluster-wide
- `D05` Stored render is sanitized against the saving author's embed permissions, and again for previews
  - because: NF05: scripts and styles require write:scripts/write:styles so stored HTML never exceeds author privilege
  - rejected: Sanitizing once at render time only
  - accepted_loss: Authors without embed permissions lose scripts/styles on save
  - revisit_when: A privileged re-sanitization pipeline replaces per-author filtering

## Data model
- **Page**: id: uuid, siteId: integer, locale: string, path: string, hash: string, alias: string, title: string, description: string, icon: string, editor: string, contentType: string, content: text, render: text, publishState: enum, publishStartDate: timestamp, publishEndDate: timestamp, isBrowsable: boolean, isSearchable: boolean, isEditLocked: boolean, isTemplate: boolean, password: string, tags: list, relations: json, localeGroupId: uuid, toc: json, scripts: text, config: json, ratings: json, authorId: integer, creatorId: integer, createdAt: timestamp, updatedAt: timestamp, contentUpdatedAt: timestamp, lastReviewedAt: timestamp, lifecycleBanner: string
  - siteId -> Site (many-to-one)
  - authorId -> User (many-to-one)
  - pageId -> PageHistory (one-to-many)
  - pageId -> PageRenderQueue (one-to-many)
  - pageId -> Comment (one-to-many)
  - pageId -> LiveNote (one-to-many)
  - pageId -> PageRating (one-to-many)
  - pageId -> PageWatch (one-to-many)
  - hash -> TreeEntry (one-to-one)
- **PageHistory**: id: integer, pageId: integer, action: enum, authorId: integer, meta: json, changedFields: list, createdAt: timestamp
  - pageId -> Page (many-to-one)
  - authorId -> User (many-to-one)
- **PageAlias**: alias: string
- **PageTag**: name: string
- **Comment**: id: integer, pageId: integer, parentId: integer, content: text, authorId: integer, authorName: string, authorEmail: string, authorIP: string, meta: json, deletedAt: timestamp, createdAt: timestamp, updatedAt: timestamp
  - pageId -> Page (many-to-one)
  - parentId -> Comment (many-to-one)
  - authorId -> User (many-to-one)
  - commentId -> CommentAnnotation (one-to-many)
- **CommentAnnotation**: id: integer, commentId: integer, position: json, note: text, anchor: json, resolvedBy: integer, resolvedAt: timestamp
  - commentId -> Comment (many-to-one)
- **LiveNote**: id: integer, pageId: integer, content: json, revisions: list
  - pageId -> Page (many-to-one)
- **PageRating**: pageId: integer, userId: integer, kind: enum, value: integer
  - pageId -> Page (many-to-one)
  - userId -> User (many-to-one)
- **PageWatch**: pageId: integer, userId: integer
  - pageId -> Page (many-to-one)
  - userId -> User (many-to-one)
- **Notification**: id: integer, userId: integer, category: string, variant: string, data: json, readAt: timestamp
  - userId -> User (many-to-one)
- **User**: id: integer, email: string, name: string, handle: string, auth: json, meta: json, passkeys: json, prefs: json, isActive: boolean, isVerified: boolean, isSystem: boolean, lastLoginAt: timestamp, externalId: string, isProvisioned: boolean
  - auth -> AuthStrategy (many-to-one)
  - userId -> UserKey (one-to-many)
  - userId -> PersonalToken (one-to-many)
  - userId -> UserGroup (many-to-many)
- **AuthStrategy**: id: integer, module: string, isEnabled: boolean, config: json, enforceTfa: boolean
- **UserKey**: userId: integer, token: string, kind: enum, meta: json, expiresAt: timestamp
  - userId -> User (many-to-one)
- **ApiKey**: id: integer, keyShort: string, permissions: json, expiresAt: timestamp
- **PersonalToken**: id: integer, userId: integer, name: string, keyShort: string, scopes: list, expiration: timestamp, lastUsedAt: timestamp, clientId: integer, refreshHash: string
  - userId -> User (many-to-one)
  - clientId -> OAuthClient (many-to-one)
- **OAuthClient**: id: integer, clientId: string, grants: list
  - clientId -> PersonalToken (one-to-many)
- **TreeEntry**: id: integer, siteId: integer, locale: string, folderPath: ltree, fileName: string, hash: string, type: enum, title: string, navigationMode: enum, navigationId: integer, tags: list, meta: json
  - siteId -> Site (many-to-one)
  - hash -> Page (one-to-one)
  - navigationId -> NavigationMenu (many-to-one)
- **NavigationMenu**: id: integer, siteId: integer, locale: string, items: json
  - siteId -> Site (many-to-one)
- **Group**: id: integer, name: string, permissions: json, rules: list, tfaRequired: boolean, isSystem: boolean, externalId: string, isProvisioned: boolean
  - rules -> GroupRule (one-to-many)
  - groupId -> UserGroup (many-to-many)
- **GroupRule**: roles: list, match: enum, mode: enum, path: string, tags: list, sites: list, locales: list
  - rules -> Group (many-to-one)
- **UserGroup**: userId: integer, groupId: integer
  - userId -> User (many-to-one)
  - groupId -> Group (many-to-one)
- **PageRenderQueue**: id: integer, pageId: integer, contentHash: string, status: enum, attempts: integer
  - pageId -> Page (many-to-one)
- **RenderedPage**: render: text, toc: json, searchContent: text, links: list
- **Site**: id: integer, hostname: string, isEnabled: boolean, config: json, createdAt: timestamp
  - siteId -> SiteAsset (one-to-many)
  - siteId -> StorageTarget (one-to-many)
  - siteId -> Page (one-to-many)
  - siteId -> TreeEntry (one-to-many)
  - siteId -> NavigationMenu (one-to-many)
- **SiteAsset**: siteId: integer, kind: string, data: bytea
  - siteId -> Site (many-to-one)
- **StorageTarget**: id: integer, siteId: integer, module: string, isEnabled: boolean, contentTypes: list, assetDelivery: enum, config: json, state: json
  - siteId -> Site (many-to-one)
  - targetId -> StorageOutbox (one-to-many)
  - targetId -> StorageSyncState (one-to-one)
- **StorageOutbox**: id: integer, targetId: integer, kind: enum, op: enum, path: string, previousPath: string, label: string, message: string, data: json, actorId: integer, batchId: string, createdAt: timestamp
  - targetId -> StorageTarget (many-to-one)
  - actorId -> User (many-to-one)
- **StorageSyncState**: targetId: integer, remote: string, branch: string, commit: string, updatedAt: timestamp
  - targetId -> StorageTarget (one-to-one)

## Contracts
- Contract `pages-rest-api` [http] pages -> wiki-frontend -> api-client (PAG-R01, PAG-R04, PAG-R05, PAG-R08)
  - idempotency: Reads are idempotent; page writes are guarded by the shared liveness condition and unique (siteId, locale, path) index (PAG-R01, PAG-R04)
- Contract `render-queue` [job] rendering -> pages (REN-R01, REN-R02, REN-R07, REN-R08)
  - idempotency: Queue entries are keyed by content hash; identical saves dedupe and rerenders compare the stored hash (REN-R07, REN-R08)
  - on_failure: Failed renders retry on the next scheduled drain; leftovers are re-queued in slices
- Contract `storage-outbox-sync` [job] storage -> remote-storage (STO-R02, STO-R03, STO-R04, STO-R05, STO-R06)
  - idempotency: Outbox entries replay oldest-first as commits; batchId groups one job's changes into a single commit (STO-R04, STO-R05)
  - on_failure: Failed commits stay queued; storageSyncState records the last agreed remote commit and restarts on retarget (STO-R06)
- Contract `page-change-events` [event] pages -> storage -> navigation -> collaboration (PAG-R13, STO-R02, NAV-R06, COL-R07)
  - idempotency: History write and row mutation are transactional; consumers observe committed state only (PAG-R13, NF02)
  - on_failure: In-process consumers run in the request transaction; a consumer failure rolls back the page change
- Contract `identity-api` [http] identity -> wiki-frontend -> api-client (IDS-R01, IDS-R05, IDS-R06, IDS-R07)
  - idempotency: Login and token issuance are non-idempotent; sessions and tokens are revoked on logout and purge tasks (IDS-R05, IDS-R07)
- Contract `mcp-api` [http] identity -> mcp-client (IDS-R08)
  - idempotency: OAuth access tokens are short-lived and accepted only on /_mcp; refresh tokens rotate as SHA-256 hashes (IDS-R08)
- Contract `collaboration-api` [http] collaboration -> wiki-frontend -> api-client (COL-R01, COL-R02, COL-R06, COL-R12)
  - idempotency: Comment and annotation writes are transactional; ratings replace the per-user row (COL-R02, COL-R06)
- Contract `notification-dispatch` [job] collaboration -> smtp-server (COL-R07, COL-R08, COL-R10)
  - idempotency: Notification fan-out dedupes per user preference row; re-rating replaces rather than duplicates (COL-R09)
  - on_failure: Scheduled workers retry dispatch and drain mail; purge tasks clean old notifications (COL-R10)
- Contract `permission-evaluation`: in-process group-rule pooling evaluated on every page, site and navigation read; writes reload locally and publish a cluster refresh -> PRM-R01, PRM-R04, PRM-R05, PRM-R07, PRM-R12

---
Gate status: OK
