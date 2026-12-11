# Spec (generated; do not edit)

**Self-hosted read-it-later bookmark manager where users save links, text and files, then enrich them with crawling, AI tagging, smart lists, search and webhooks.**  (size L)

**Users:** user: Registered user who owns bookmarks, tags, lists, rules, feeds, webhooks and subscription; admin: Instance administrator who sets per-user quotas, crawling toggles and plan overrides; collaborator: Registered user invited to a shared list as viewer or editor; anonymous: Unauthenticated visitor who can read public lists via public endpoints

**Scope:** bookmark creation, dedup by URL, re-save semantics, quotas and sources; link crawling pipeline: statuses, reader-view assessment, typed assets and archives; tags with normalized names, AI/human attachment and AI tagging settings; per-user automation rules (events, conditions, actions); manual and smart lists with collaborators, invitations, public sharing and RSS tokens; full-text/semantic/hybrid search, AI summarization, embeddings, highlights and reading progress; users/roles, invites, API keys, webhooks, RSS feed imports, backups and subscription entitlements

**Out of scope:** frontend UI/UX of web, mobile and browser extension clients; Stripe/RevenueCat checkout flows and payment provider internals; plugin internals for queue, asset store, search and vector store backends; crawler sandbox/remote-browser implementation details; OpenAPI spec maintenance and SDK generation; deployment packaging (Docker, Helm, Kubernetes manifests)

## bookmarks (BM) - Bookmark lifecycle covering link/text/asset types, URL dedup, re-save semantics, quotas, sources and post-creation job fan-out.
- **Bookmark**: id, type, title, archived, favourited, userId, source, taggingStatus, summarizationStatus, embeddingStatus
- **BookmarkLink**: url, crawlStatus, crawlStatusCode, crawledAt
- **BookmarkText**: text, sourceUrl
- **BookmarkAsset**: assetType, assetId, fileName, sourceUrl
- `BM-R01` Bookmark types are link (requires url), text (requires text up to 100000 chars) and asset (requires an owned assetId whose contentType is image or pdf); title max 1000 and note max 50000 chars.
- `BM-R02` Creating a link bookmark dedups by exact URL per user; a repeat save returns alreadyExists true, unarchives the bookmark, bumps it to the top of the list and overwrites only the fields the caller supplied.
- `BM-R03` Sources rss and import are exempt from re-save side effects; a duplicate from them returns the existing bookmark untouched as a no-op.
- `BM-R04` Bookmark creation checks the user's bookmark quota inside the same DB transaction as the insert; exceeding it rejects with FORBIDDEN.
- `BM-R05` Every bookmark may record a source (api, web, extension, cli, mobile, singlefile, rss, import) identifying which client created it.
- `BM-R06` archived and favourited are independent boolean flags defaulting to false; archived bookmarks are hidden from the default listing depending on the user's archiveDisplayBehaviour setting.
- `BM-R07` The createdAt field exposed by the API is actually lastSavedAt (bumped on every save); the immutable first-creation timestamp is exposed as firstCreatedAt.
- `BM-R08` New bookmarks start with taggingStatus, summarizationStatus and embeddingStatus set to pending; every type eventually gets a summarization job.
- `BM-R09` After creation, crawl, embed, tag, summarize jobs and a bookmarkAdded webhook are enqueued; sustained high creation rates route these jobs to low-priority queues.
- `BM-R10` Bookmark creation is rate-limited to 30 requests per minute per user.
- `BM-R11` A bookmark is accessible to its owner and to any user who can view at least one list containing it; everyone else receives NOT_FOUND.
- `BM-R12` Deleting a bookmark cascades to its link/text/asset content rows, tag and highlight joins, list memberships and owned assets.
- `BM-R13` crawlPriority accepts low or normal so bulk imports do not starve interactive saves of crawler capacity.

**Stories:**
- `BM-UC01` [P1] User saves a link bookmark from the browser extension (BM-R01, BM-R02, BM-R05, BM-R09)
  - Given a new URL, when createBookmark runs with type link, then a bookmark plus bookmarkLink row are created and crawl jobs are enqueued
  - Given the same URL saved again from the extension, when createBookmark runs, then alreadyExists is true and the bookmark is unarchived and bumped to top
- `BM-UC02` [P1] RSS worker re-imports an already-saved item (BM-R03)
  - Given a bookmark created from source rss, when the feed re-delivers the same URL, then the existing bookmark is returned unchanged
- `BM-UC03` [P2] User saves a text note and an uploaded file (BM-R01)
  - Given text over 100000 chars, when creating a text bookmark, then it is rejected
  - Given an asset whose contentType is not image or pdf, when creating an asset bookmark, then it is rejected as unsupported
- `BM-UC04` [P2] Collaborator views a bookmark through a shared list (BM-R11)
  - Given a bookmark in a list the user can view, when they fetch it, then it is returned
  - Given a bookmark in no shared list, when a non-owner fetches it, then NOT_FOUND is returned
- `BM-UC05` [P3] Admin purges bookmarks of a user over quota (BM-R04)
  - Given a user at bookmarkQuota, when another bookmark is created, then it is rejected with FORBIDDEN

## crawler (CR) - Background crawling pipeline that fetches link bookmarks, assesses reader-view readability, stores typed assets and fans out post-crawl jobs.
- **CrawlJob**: bookmarkId, crawlStatus, crawlStatusCode, crawledAt
- **LinkAsset**: assetType, assetId, bookmarkId
- **ReaderViewAssessment**: status, score, reasons, classifierVersion
- States CrawlJob: pending -> success | failure
- `CR-R01` Each link bookmark tracks crawlStatus (pending, failure or success), crawlStatusCode (default 200) and crawledAt.
- `CR-R02` A successful crawl stores title, description, author, publisher, publish/modify dates, image, favicon, htmlContent and a reader-view assessment (status readable/not_readable/uncertain/unavailable, score, reasons, classifier version).
- `CR-R03` Crawling produces typed assets — banner image, screenshot, PDF, full-page archive, precrawled archive, video and html content — each recorded with its assetType and linked to the bookmark.
- `CR-R04` A caller may supply precrawledArchiveId on creation to attach an existing archive asset instead of downloading a fresh one.
- `CR-R05` Full-page archiving is gated by the crawler.fullPageArchive server config; rule-engine archive downloads always request offlineCopiesOnly archives on the low-priority queue.
- `CR-R06` Text and asset bookmarks are never crawled; asset bookmarks go through preprocessing that extracts text before summarization is enqueued.
- `CR-R07` After a crawl completes, post-crawl jobs are enqueued for inference (tagging and summarization), embeddings, search reindex, video processing and webhooks.
- `CR-R08` probeMetadataAt records when link metadata was last probed so crawl retries can skip re-fetching it.
- `CR-R09` readerViewStatus combined with available assets determines the preferred preview (reader view, screenshot or original page).
- `CR-R10` The crawler supports local and remote browser backends selected by configuration; the remote backend handles JavaScript-heavy pages.
- `CR-R11` Stored htmlContent can be served as readable bookmark content in markdown or plain text format.
- `CR-R12` A failed crawl marks crawlStatus failure with the HTTP status code and keeps prior assets so a later retry can recover.

**Stories:**
- `CR-UC01` [P1] User saves a link and the crawler fetches its content (CR-R01, CR-R02, CR-R03, CR-R07)
  - Given a new link bookmark, when the crawler job runs, then crawlStatus becomes success with metadata, readerView assessment and assets stored
  - Given a completed crawl, when post-crawl jobs run, then tagging, summarization, embedding, search reindex and webhook jobs are enqueued
- `CR-UC02` [P1] User opens the reader view of a crawled article (CR-R02, CR-R09, CR-R11)
  - Given a bookmark assessed readable, when content is requested as markdown, then the stored htmlContent is converted and returned
  - Given an uncertain assessment with a screenshot, when preview is chosen, then the screenshot is preferred
- `CR-UC03` [P2] Rule engine requests a full-page archive for matching bookmarks (CR-R05)
  - Given the downloadFullPageArchive action fires, when the crawl job runs, then archiveFullPage and offlineCopiesOnly are set on the low-priority queue
- `CR-UC04` [P2] Crawl fails on an unreachable site (CR-R12)
  - Given the target returns HTTP 500, when the crawl finishes, then crawlStatus is failure with crawlStatusCode 500
- `CR-UC05` [P3] User uploads a PDF as an asset bookmark (CR-R06)
  - Given an asset bookmark, when preprocessing runs, then text is extracted locally and no crawler job is enqueued

## tags (TG) - Per-user tags with normalized-name matching, AI vs human attachment provenance and user-configurable AI tagging behavior.
- **Tag**: id, name, normalizedName, userId
- **TagAssignment**: bookmarkId, tagId, attachedBy, attachedAt
- `TG-R01` Tag names are unique per user via a unique constraint on (userId, name).
- `TG-R02` normalizedName is a generated column equal to the lowercase name with spaces, hyphens and underscores removed, used for matching and indexed for lookups.
- `TG-R03` tagsOnBookmarks is a join keyed by (bookmarkId, tagId) recording attachedBy as ai or human and attachedAt; re-attaching the same tag is a no-op.
- `TG-R04` AI auto-tagging runs only when the user sets autoTaggingEnabled; generated tag names are normalized according to the user's tagStyle unless it is as-generated.
- `TG-R05` curatedTagIds optionally restricts or steers AI tag suggestions to a user-selected set of existing tags.
- `TG-R06` inferredTagLang configures the language used when the AI generates tag names.
- `TG-R07` Custom prompts can be enabled per scope — all_tagging, text, images or summary — to steer AI tagging and summarization output.
- `TG-R08` Detaching a tag deletes only the join row; the tag itself persists and can be reattached to other bookmarks.
- `TG-R09` Each bookmark tracks taggingStatus as pending, failure or success for its AI tagging pipeline run.

**Stories:**
- `TG-UC01` [P1] User creates a tag and attaches it to a bookmark (TG-R01, TG-R03)
  - Given no tag named 'Read Later', when the user creates it, then a tag row exists for that user
  - Given the tag exists, when attached twice, then only one join row exists
- `TG-UC02` [P1] AI auto-tags a freshly crawled bookmark (TG-R04, TG-R09)
  - Given autoTaggingEnabled true and a crawled link, when inference runs, then tags matching the user's tagStyle are attached with attachedBy ai
  - Given autoTaggingEnabled unset, when inference runs, then no AI tags are attached
- `TG-UC03` [P2] User curates the vocabulary the AI may use (TG-R05, TG-R07)
  - Given curatedTagIds set, when tagging runs, then suggestions are limited to the curated set
  - Given a custom prompt scoped to text, when tagging a text bookmark, then the prompt steers the generated tags
- `TG-UC04` [P3] User removes a tag from one bookmark only (TG-R08)
  - Given a tag on two bookmarks, when detached from one, then the other bookmark keeps it and the tag row survives

## rules (RL) - Per-user automation rules that match bookmark events against conditions and execute actions like tagging, list membership, archiving and archive downloads.
- **Rule**: id, name, enabled, event, condition, userId, tagId
- **RuleAction**: ruleId, action, listId, tagId
- `RL-R01` A rule has an enabled flag (default true), a name, optional description, an event matcher and a condition; referenced tags and lists must belong to the same user via composite foreign keys.
- `RL-R02` Rule events are bookmarkAdded, tagAdded, tagRemoved, addedToList, removedFromList, favourited and archived; list-scoped events additionally match by listIds.
- `RL-R03` Conditions are alwaysTrue, urlContains, urlDoesNotContain, titleContains, titleDoesNotContain, importedFromFeed, bookmarkTypeIs, bookmarkSourceIs, hasTag, isFavourited, isArchived, and 'and'/'or' combinators.
- `RL-R04` Actions are addTag, removeTag, addToList, removeFromList, downloadFullPageArchive, favouriteBookmark and archiveBookmark.
- `RL-R05` Only enabled rules are evaluated, and evaluation is enqueued to a background queue only when at least one enabled rule's event matches the emitted events.
- `RL-R06` addTag uses conflict-do-nothing and removeTag deletes by key, so repeated evaluation of the same event is idempotent.
- `RL-R07` downloadFullPageArchive enqueues a low-priority crawl job with archiveFullPage and offlineCopiesOnly set.
- `RL-R08` When a bookmark matches a rule's condition, every action of that rule executes and each returns a result message; non-matching rules are skipped.

**Stories:**
- `RL-UC01` [P1] User auto-tags bookmarks from a specific RSS feed (RL-R02, RL-R03, RL-R04, RL-R06)
  - Given a rule on event bookmarkAdded with condition importedFromFeed and action addTag, when a bookmark arrives from that feed, then the tag is attached once even on retries
- `RL-UC02` [P1] User archives and favourites matching bookmarks automatically (RL-R03, RL-R04)
  - Given a rule with condition urlContains 'arxiv.org' and actions favouriteBookmark plus archiveBookmark, when a matching bookmark is added, then both flags are set
- `RL-UC03` [P2] User adds bookmarks to a list when tagged (RL-R02, RL-R04)
  - Given a rule on tagAdded for a specific tag with action addToList, when the tag is attached, then the bookmark joins the target list
- `RL-UC04` [P3] Disabled rule does not fire (RL-R05)
  - Given a rule with enabled false, when its event occurs, then no evaluation job is enqueued

## lists (LS) - Manual and smart bookmark lists with nested folders, viewer/editor collaborators, email invitations, public sharing and per-list RSS tokens.
- **List**: id, name, icon, type, query, parentId, public, rssToken, userId
- **ListMembership**: bookmarkId, listId, addedAt, listMembershipId
- **ListCollaborator**: listId, userId, role
- **ListInvitation**: listId, userId, role, status, invitedEmail
- States ListInvitation: pending -> accepted | declined
- `LS-R01` Lists are type manual or smart; manual lists store explicit bookmarksInLists rows while smart lists store a search query evaluated live against the user's bookmarks.
- `LS-R02` Smart list queries must parse completely with a matcher; invalid queries are rejected and bookmarks cannot be added to or removed from smart lists manually.
- `LS-R03` Smart list membership uses the same SQL condition builder as search; nested smart-list references are guarded by a visited-lists limit that returns empty on cycles.
- `LS-R04` Lists nest via parentId; deleting a parent list sets children's parentId to null rather than deleting them.
- `LS-R05` Effective roles are owner (creator), editor, viewer and public; only the owner can manage metadata, collaborators, RSS token and deletion — editors add/remove bookmarks, viewers only read.
- `LS-R06` Collaborators are invited by email with role viewer or editor, producing a pending invitation unique per (listId, userId) with status pending or declined.
- `LS-R07` Removing a collaborator or leaving a list also deletes every bookmark that user added to the list, tracked via listMembershipId; owners cannot leave and must delete the list instead.
- `LS-R08` A list flagged public exposes read-only metadata and its bookmarks through public endpoints; public grants view but never edit or manage.
- `LS-R09` A public list's RSS feed token is a 32-byte hex string that only the owner can regenerate or clear.
- `LS-R10` Smart list preview returns the match count plus up to 3 sample bookmark titles ordered by lastSavedAt desc; regular size counts follow the same condition.
- `LS-R11` bookmarksInLists is keyed by (bookmarkId, listId) so duplicate membership is impossible; addedAt records when the bookmark joined.

**Stories:**
- `LS-UC01` [P1] User creates a manual list and adds bookmarks (LS-R01, LS-R05, LS-R11)
  - Given a manual list, when a bookmark is added twice, then only one membership row exists
  - Given an editor collaborator, when they add a bookmark, then it succeeds; when a viewer tries, then it is forbidden
- `LS-UC02` [P1] User creates a smart list from a search query (LS-R02, LS-R03)
  - Given query 'is:archived tag:news', when the smart list is created, then it contains exactly the matching bookmarks
  - Given a query with free text that does not fully parse, when creating the list, then it is rejected as invalid
- `LS-UC03` [P2] Owner shares a list with a colleague by email (LS-R06, LS-R07)
  - Given an invited email, when the user accepts, then they become a collaborator with the invited role
  - Given a collaborator who added 3 bookmarks, when removed, then those 3 memberships are deleted
- `LS-UC04` [P2] Anonymous visitor reads a public list feed (LS-R08, LS-R09)
  - Given a public list, when an anonymous client calls the public endpoint, then list metadata and bookmarks are returned
  - Given the owner regenerates the RSS token, when the old token is used, then it no longer resolves
- `LS-UC05` [P3] User nests lists into folders (LS-R04)
  - Given a child list, when its parent is deleted, then the child's parentId becomes null and the child survives

## enrichment (EN) - AI-powered enrichment and retrieval: full-text/semantic/hybrid search with a filter query language, summarization, embeddings, highlights, reading progress and chat.
- **SearchQuery**: text, searchMode, matcher, sortOrder, cursor
- **Highlight**: bookmarkId, userId, startOffset, endOffset, color, text, note
- **ReadingProgress**: bookmarkId, userId
- **ChatSession**: id, title, userId
- States ChatSession: active -> archived | deleted
- `EN-R01` Search supports modes fts, semantic and hybrid; semantic and hybrid require server flags experimentalFeatures.semanticSearch and embedding.enableAutoIndexing, otherwise the request fails with BAD_REQUEST.
- `EN-R02` Hybrid semantic search degrades to plain full-text search when the semantic backend errors, instead of failing the request.
- `EN-R03` The search filter language supports is:favourited, is:archived, is:tagged, is:inlist, is:type:*, is:brokenlinks, is:hasnotes, is:hashighlights, negation with '-', plus tag:, list:, rssfeed:, source:, url:, title:, after:, before:, age: and and/or combinators.
- `EN-R04` Search results paginate by cursor fetching limit+1 rows to compute hasMore; default sort is lastSavedAt descending unless relevance is requested.
- `EN-R05` Semantic search requests are rate-limited separately at 300 requests per minute per user.
- `EN-R06` AI summarization stores a summary on the bookmark and tracks summarizationStatus as pending, failure or success.
- `EN-R07` Embeddings are generated per bookmark for semantic search when auto-indexing is enabled; embeddingStatus tracks pending, failure or success.
- `EN-R08` Highlights store startOffset/endOffset, color (red, green, blue or yellow, default yellow), text, prefix, suffix and note, scoped per user per bookmark.
- `EN-R09` Reading progress is tracked per user per bookmark so users can resume where they left off.
- `EN-R10` Chat sessions group messages whose role is user, assistant or toolResult, ordered by creation time, per user.
- `EN-R11` Failures in the tagging, summarization or embedding pipelines mark the corresponding status failure without blocking or deleting the bookmark.

**Stories:**
- `EN-UC01` [P1] User searches bookmarks with filters and text (EN-R03, EN-R04)
  - Given bookmarks tagged news and archived ones, when searching 'rust is:archived -tag:spam', then only matching archived bookmarks are returned
  - Given more results than the page size, when paginating, then nextCursor yields the following page
- `EN-UC02` [P1] User runs semantic search when enabled (EN-R01, EN-R02, EN-R05)
  - Given semantic search disabled server-side, when mode semantic is requested, then BAD_REQUEST is returned
  - Given the vector backend fails during hybrid search, when the request runs, then results degrade to full-text
- `EN-UC03` [P2] User highlights a passage and adds a note (EN-R08)
  - Given a bookmark's text, when a highlight is saved with offsets and color, then it is retrievable per user
- `EN-UC04` [P3] User resumes reading a long article (EN-R09)
  - Given saved reading progress, when the bookmark is reopened, then the client can restore the position
- `EN-UC05` [P3] AI pipeline partially fails on a bookmark (EN-R06, EN-R11)
  - Given the summarization provider errors, when the job finishes, then summarizationStatus is failure and the bookmark remains usable

## access (AC) - Accounts, roles and entitlements plus integrations surface: invites, API keys, outgoing webhooks, RSS feed imports, scheduled backups and admin quotas.
- **User**: id, email, role, bookmarkQuota, storageQuota, manualTierName
- **Invite**: email, token, usedAt, invitedBy
- **ApiKey**: id, userId, key
- **Webhook**: url, token, events, userId
- **Subscription**: userId, stripeCustomerId, status, tier
- States Invite: pending -> used | expired
- States Subscription: trialing -> active -> canceled | past_due | unpaid
- `AC-R01` Users have role admin or user (default user); admins can set per-user bookmarkQuota, storageQuota, browserCrawlingEnabled and manualTierName overrides.
- `AC-R02` manualTierName grants entitlements and blocks Stripe and in-app purchase syncs from downgrading the user until an active paid subscription exists.
- `AC-R03` Subscriptions track Stripe billing (customer id, subscription id, status enum, tier free or paid, cancelAtPeriodEnd) and in-app purchases (store, productId, active or expired) as separate per-user records.
- `AC-R04` Invites are email plus a unique token with usedAt; at most one active invite exists per email and a failure to send the invite email does not fail invite creation.
- `AC-R05` API keys are issued per user and authenticate programmatic access to the REST API on behalf of that user.
- `AC-R06` Webhooks are per-user, capped by webhook.maxWebhooksPerUser, each with a URL, optional bearer token and a set of subscribed events; exceeding the cap is rejected.
- `AC-R07` Webhook delivery POSTs JSON containing jobId, bookmarkId, userId, url, type and operation with an optional Authorization Bearer header, retrying up to retryTimes+1 attempts per subscribed webhook.
- `AC-R08` Per-user backup settings are backupsEnabled (default false), frequency daily or weekly (default weekly) and retentionDays (default 30); produced backups are stored as backup-type assets.
- `AC-R09` Public procedures expose only metadata and bookmarks of lists flagged public; every other endpoint requires an authenticated session or API key.
- `AC-R10` Admin maintenance jobs purge bookmarks over quota, tidy orphaned assets and run data migrations outside the request path.
- `AC-R11` RSS feed subscriptions are per-user with enabled flag, importTags option, lastFetchedAt and lastSuccessfulFetchAt; disabled feeds are never scheduled.
- `AC-R12` Per-user preferences include timezone (default UTC), bookmarkClickAction, archiveDisplayBehaviour and reader-view font settings, all nullable to fall back to client defaults.

**Stories:**
- `AC-UC01` [P1] Admin invites a new user by email (AC-R04)
  - Given no active invite for the email, when an admin invites, then an invite with unique token is created
  - Given an active invite already exists for the email, when inviting again, then it is rejected
- `AC-UC02` [P1] User registers a webhook for bookmark events (AC-R06, AC-R07)
  - Given a webhook subscribed to created events, when a bookmark is created, then a POST with the event payload is delivered with retries
  - Given the user already has maxWebhooks webhooks, when creating another, then it is rejected
- `AC-UC03` [P2] Admin grants a free collaborator plan override (AC-R01, AC-R02)
  - Given manualTierName set, when a Stripe sync reports free tier, then entitlements are not downgraded
- `AC-UC04` [P2] User subscribes an RSS feed that imports tagged items (AC-R11)
  - Given an enabled feed with importTags, when the hourly job runs, then new items become bookmarks with source rss and feed tags applied
  - Given the feed is disabled, when the scheduler runs, then no job is enqueued for it
- `AC-UC05` [P3] Anonymous visitor reads a public list (AC-R09)
  - Given a public list, when public endpoints are called without auth, then only that list's data is returned
  - Given a private list, when public endpoints are called, then nothing is exposed

## Non-functional
- `NF01` Bookmark creation is rate-limited to 30 requests per minute per user; exceeding a 5-minute high-volume threshold (30 creations) routes crawl/embed/tag jobs to low-priority queues.
- `NF02` Search pagination is cursor-based, fetching limit+1 rows to compute hasMore; semantic search is separately rate-limited to 300 requests per minute per user.
- `NF03` The database is SQLite accessed through Drizzle ORM; per-user data is isolated by userId foreign keys with cascade deletes.
- `NF04` Webhook delivery retries up to configured retryTimes+1 attempts per matching webhook with a request timeout.
- `NF05` Tag names are unique per user and matched through a generated normalizedName column (lowercase, spaces/hyphens/underscores stripped).

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 7e5d87b on main; coverage is partial (bookmarks, crawler, tags, rules, lists, enrichment, access).
- `A02` Karakeep is a multi-user single-instance app; 'multi-tenant' in the SaaS sense does not apply.
- `A03` The bookmark's exposed createdAt field is actually lastSavedAt; the immutable creation time is exposed as firstCreatedAt.

## Constraints
- **team**: na: open-source project maintained by the karakeep community; no single delivery team
- **deadline**: na: continuously released upstream project with no fixed delivery deadline
- **budget_monthly**: na: self-hosted open-source app; optional paid cloud tier is out of scope
- **infra_allowed**: ['single docker-compose stack (web, workers, chrome, meilisearch)', 'SQLite database via Drizzle ORM inside the /data volume', 'filesystem asset store under DATA_DIR', 'optional S3 asset store, Redis rate limiter and Restate queue plugins', 'optional OpenAI-compatible LLM API for tagging, summaries and embeddings', 'optional remote Chrome/CDP browser service for JS-heavy crawls']
- **infra_forbidden**: ['mandatory external database (SQLite is embedded in the data volume)', 'mandatory managed search cluster (bundled Meilisearch service is optional but self-contained)', 'mandatory cloud object storage (filesystem store is the default)']

## Technical plan
- **frontend**: Next.js + React + tRPC app (apps/web) with better-auth sessions
- **api**: tRPC routers plus Hono worker service (apps/workers) running node-cron/liteque jobs
- **database**: SQLite via Drizzle ORM and better-sqlite3, per-user isolation by userId foreign keys (NF03)
- **search**: Meilisearch plugin by default compose; Turbopuffer plugin optional (packages/plugins)
- **assets**: filesystem store under DATA_DIR; S3 plugin optional (packages/plugins/assetstore-*)
- **crawler**: Readability/Defuddle + metascraper pipeline; remote Chrome via CDP for JS-heavy pages (CR-R10)
- **queue**: liteque DB-backed queue by default; Restate plugin optional (packages/plugins/queue-*)
- **ai**: optional OpenAI-compatible LLM API for tagging, summarization and embeddings
- `D01` Embed SQLite via Drizzle as the default database
  - because: self-hosted single instance needs zero external services to start (constraints.infra_allowed; NF03)
  - rejected: Postgres-only stack
  - accepted_loss: single-writer concurrency ceiling of a local SQLite file
  - revisit_when: multi-instance deployment or write concurrency outgrows SQLite
- `D02` Abstract search, vector store, queue, asset store and rate limiter behind plugins
  - because: the same codebase serves self-hosted and cloud tiers with swappable backends (constraints.infra_allowed)
  - rejected: hard-coded Meilisearch/S3/Redis dependencies in core
  - accepted_loss: plugin abstraction overhead and a larger tested-combination matrix
  - revisit_when: the plugin surface stabilizes into a smaller set of supported backends
- `D03` Default the job queue to liteque DB polling instead of a dedicated broker
  - because: self-hosters get background crawl/enrichment/rule jobs without operating Redis or another broker (constraints.infra_allowed)
  - rejected: mandatory external message broker for the default install
  - accepted_loss: higher polling latency and extra DB load under heavy queues
  - revisit_when: queue throughput outgrows DB polling and justifies a dedicated broker
- `D04` Isolate browser rendering in a separate Chrome service
  - because: JS-heavy pages need a real browser while web and worker images stay small (constraints.infra_allowed; CR-R10)
  - rejected: bundling Chromium into every worker process
  - accepted_loss: one extra service to operate in the compose stack
  - revisit_when: a lighter renderer covers the crawl corpus acceptably

## Data model
- **User**: id: string, email: string, role: string, bookmarkQuota: int, storageQuota: int, manualTierName: string
  - invitedBy -> Invite (one-to-many)
  - userId -> ApiKey (one-to-many)
  - userId -> Webhook (one-to-many)
  - userId -> Subscription (one-to-many)
  - userId -> Bookmark (one-to-many)
  - userId -> Highlight (one-to-many)
  - userId -> ReadingProgress (one-to-many)
  - userId -> ChatSession (one-to-many)
  - userId -> List (one-to-many)
  - userId -> Rule (one-to-many)
  - userId -> Tag (one-to-many)
- **Invite**: email: string, token: string, usedAt: timestamp, invitedBy: uuid
  - invitedBy -> User (many-to-one)
- **ApiKey**: id: string, userId: uuid, key: string
  - userId -> User (many-to-one)
- **Webhook**: url: string, token: string, events: list, userId: uuid
  - userId -> User (many-to-one)
- **Subscription**: userId: uuid, stripeCustomerId: string, status: string, tier: string
  - userId -> User (many-to-one)
- **Bookmark**: id: string, type: string, title: string, archived: boolean, favourited: boolean, userId: uuid, source: string, taggingStatus: string, summarizationStatus: string, embeddingStatus: string
  - userId -> User (many-to-one)
  - Bookmark -> BookmarkLink (one-to-one)
  - Bookmark -> BookmarkText (one-to-one)
  - Bookmark -> BookmarkAsset (one-to-many)
  - Bookmark -> CrawlJob (one-to-many)
  - Bookmark -> LinkAsset (one-to-many)
  - Bookmark -> ReaderViewAssessment (one-to-one)
  - Bookmark -> Highlight (one-to-many)
  - Bookmark -> ReadingProgress (one-to-one)
  - Bookmark -> ListMembership (one-to-many)
  - Bookmark -> TagAssignment (one-to-many)
- **BookmarkLink**: url: string, crawlStatus: string, crawlStatusCode: int, crawledAt: timestamp
  - BookmarkLink -> Bookmark (one-to-one)
- **BookmarkText**: text: string, sourceUrl: string
  - BookmarkText -> Bookmark (one-to-one)
- **BookmarkAsset**: assetType: string, assetId: string, fileName: string, sourceUrl: string
  - BookmarkAsset -> Bookmark (many-to-one)
- **CrawlJob**: bookmarkId: uuid, crawlStatus: string, crawlStatusCode: int, crawledAt: timestamp
  - bookmarkId -> Bookmark (many-to-one)
- **LinkAsset**: assetType: string, assetId: string, bookmarkId: uuid
  - bookmarkId -> Bookmark (many-to-one)
- **ReaderViewAssessment**: status: string, score: float, reasons: list, classifierVersion: string
  - ReaderViewAssessment -> Bookmark (one-to-one)
- **SearchQuery**: text: string, searchMode: string, matcher: string, sortOrder: string, cursor: string
- **Highlight**: bookmarkId: uuid, userId: uuid, startOffset: int, endOffset: int, color: string, text: string, note: string
  - bookmarkId -> Bookmark (many-to-one)
  - userId -> User (many-to-one)
- **ReadingProgress**: bookmarkId: uuid, userId: uuid
  - bookmarkId -> Bookmark (many-to-one)
  - userId -> User (many-to-one)
- **ChatSession**: id: string, title: string, userId: uuid
  - userId -> User (many-to-one)
- **List**: id: string, name: string, icon: string, type: string, query: string, parentId: uuid, public: boolean, rssToken: string, userId: uuid
  - userId -> User (many-to-one)
  - parentId -> List (one-to-many)
  - List -> ListMembership (one-to-many)
  - List -> ListCollaborator (one-to-many)
  - List -> ListInvitation (one-to-many)
- **ListMembership**: bookmarkId: uuid, listId: uuid, addedAt: timestamp, listMembershipId: string
  - bookmarkId -> Bookmark (many-to-one)
  - listId -> List (many-to-one)
- **ListCollaborator**: listId: uuid, userId: uuid, role: string
  - listId -> List (many-to-one)
  - userId -> User (many-to-one)
- **ListInvitation**: listId: uuid, userId: uuid, role: string, status: string, invitedEmail: string
  - listId -> List (many-to-one)
  - userId -> User (many-to-one)
- **Rule**: id: string, name: string, enabled: boolean, event: string, condition: string, userId: uuid, tagId: uuid
  - userId -> User (many-to-one)
  - tagId -> Tag (many-to-one)
  - Rule -> RuleAction (one-to-many)
- **RuleAction**: ruleId: uuid, action: string, listId: uuid, tagId: uuid
  - ruleId -> Rule (many-to-one)
  - listId -> List (many-to-one)
  - tagId -> Tag (many-to-one)
- **Tag**: id: string, name: string, normalizedName: string, userId: uuid
  - userId -> User (many-to-one)
  - Tag -> TagAssignment (one-to-many)
  - Tag -> Rule (one-to-many)
- **TagAssignment**: bookmarkId: uuid, tagId: uuid, attachedBy: string, attachedAt: timestamp
  - bookmarkId -> Bookmark (many-to-one)
  - tagId -> Tag (many-to-one)

## Contracts
- Contract `bookmark-creation-api` [http] bookmarks -> Web UI user -> API client (BM-R01, BM-R02, BM-R03, BM-R04, BM-R09)
  - idempotency: URL dedup and re-save semantics make repeated creates converge (BM-R02, BM-R03)
- Contract `crawl-jobs` [job] bookmarks -> crawler (CR-R01, CR-R02, CR-R03, CR-R06, CR-R07, CR-R10)
  - idempotency: crawl jobs carry bookmarkId and typed assets dedup by assetId (CR-R03, CR-R04)
  - on_failure: failed crawls leave crawlStatus failure with crawlStatusCode; post-crawl jobs only enqueue after success (CR-R01, CR-R07)
- Contract `post-crawl-enrichment` [job] crawler -> enrichment (CR-R07, EN-R01, EN-R02, TG-R04)
  - idempotency: inference, embedding and reindex jobs are re-enqueueable per bookmark status flags
  - on_failure: status flags (taggingStatus, summarizationStatus, embeddingStatus) bound retries and expose partial completion
- Contract `search-and-reading-api` [http] enrichment -> Web UI user -> API client (EN-R01, EN-R02, EN-R03, EN-R04, EN-R05)
  - idempotency: cursor-based pagination fetches limit+1 rows for hasMore (NF02)
- Contract `automation-rules` [event] bookmarks -> rules (RL-R01, RL-R02, RL-R05, RL-R06, RL-R08)
  - idempotency: addTag uses conflict-do-nothing and removeTag deletes by key, so re-evaluation is idempotent (RL-R06)
  - on_failure: rule evaluation is enqueued per matching event; a failed enqueue does not roll back the bookmark write
- Contract `webhook-delivery` [http] access -> Webhook subscriber endpoint (AC-R06, AC-R07)
  - idempotency: deliveries POST JSON with jobId/bookmarkId/url/type/operation and retry up to configured attempts (AC-R07, NF04)
- Contract `public-list-rss` [http] lists -> RSS reader -> Public list visitor (LS-R08, LS-R09, AC-R09)
  - idempotency: public endpoints expose read-only metadata and bookmarks of public lists only (LS-R08, AC-R09)
- Contract `llm-enrichment-calls` [http] enrichment -> OpenAI-compatible LLM API (EN-R01, EN-R02, TG-R04)
  - idempotency: tagging and summarization results are stored per bookmark status flags, so re-runs overwrite rather than duplicate
- Contract `billing-sync` [http] ['Stripe', 'RevenueCat'] -> access (AC-R02, AC-R03)
  - idempotency: subscription status is synced per user; manualTierName blocks downgrades until an active paid subscription exists (AC-R02, AC-R03)

---
Gate status: OK
