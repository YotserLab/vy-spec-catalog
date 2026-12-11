# Spec (generated; do not edit)

**Link management platform where workspace members create short links on custom or shared domains and measure clicks, leads and sales.**  (size M)

**Users:** owner: Workspace owner who manages domains, billing-linked features and all links; member: Workspace member who creates and edits links in the workspace; visitor: Anonymous end user who clicks a short link and is redirected; api_client: External integration calling the REST API with a workspace token

**Scope:** create, edit, archive and delete short links; redirect resolution with geo, device, password, expiration and A/B test routing; custom domain registration, verification and per-domain redirect behavior; click recording, deduplication and aggregated analytics; outgoing webhooks for link, lead and sale events

**Out of scope:** user authentication, SSO and workspace invitations; billing plans, subscriptions and invoices; affiliate/partner program and payouts; QR code generation and design customization; integrations marketplace (Zapier, Make, Slack, Segment)

## links (LNK) - Creation, validation, update and lifecycle of short links inside a workspace.
- **Link**: id, domain, key, url, shortLink, archived, expiresAt, expiredUrl, disabledAt, password, trackConversion, proxy, rewrite, ios, android, geo, testVariants, testStartedAt, testCompletedAt, externalId, tenantId, publicStats, doIndex, clicks, leads, conversions, sales, saleAmount, projectId, userId, folderId, createdAt, updatedAt
- **Tag**: id, name, color, projectId
- **LinkTag**: id, linkId, tagId
- States Link: active -> archived | disabled | expired (expired and disabled are terminal for redirection until re-enabled)
- `LNK-R01` The destination URL is required for every link and must parse as a valid URL; only the root-domain key "_root" may have an empty destination.
- `LNK-R02` The pair (domain, key) is unique across the entire platform; creating a duplicate key on the same domain is rejected with a conflict error.
- `LNK-R03` Keys are normalized before saving — leading and trailing slashes stripped, keys starting with "_" rejected, punycode-encoded; on Dub-owned domains unicode diacritics are also stripped to prevent phishing and typo squatting.
- `LNK-R04` Reserved paths, platform default redirects and blacklisted keys cannot be used as link keys on dub.sh and dub.link.
- `LNK-R05` On Dub-owned domains, keys of 3 characters or less require a Pro plan or above; on dub.link, keys of 5 characters or less require a Business plan or above.
- `LNK-R06` Setting a redirect for the root domain ("_root" key) requires a Pro plan or above; free-plan workspaces are forbidden.
- `LNK-R07` Links created on dub.sh or dub.link are rejected when the destination URL is flagged as malicious.
- `LNK-R08` Dub-owned themed domains (e.g. chatg.pt, spti.fi) only accept destination URLs whose hostname or apex domain is in the domain's allowed hostnames list.
- `LNK-R09` Geo targeting, device targeting (ios/android) and A/B testing cannot be used on Dub-owned themed domains.
- `LNK-R10` A/B testing (testVariants) can only be enabled when conversion tracking (trackConversion) is enabled for the link.
- `LNK-R11` A nested key containing "/" on a Dub-owned domain can only be created when the workspace owns the link of the parent key on that domain.
- `LNK-R12` externalId is unique per workspace; creating or upserting a link with an externalId that already exists in the workspace is rejected with a conflict error.
- `LNK-R13` UTM parameters passed at creation or update are merged into the destination URL as query parameters; passing an empty value clears the parameter.
- `LNK-R14` Free-plan workspaces cannot create links on registered .link domains provisioned by the platform.
- `LNK-R15` Archiving a link is a soft organization action — archived links are hidden from the default listing unless explicitly requested, and deletion is permanent per link or in bulk.

**Stories:**
- `LNK-UC01` [P1] Member creates a short link with an auto-generated key and sees it in the workspace (LNK-R01, LNK-R02, LNK-R03, LNK-R07)
  - Given a valid destination URL, when the member creates a link without a key, then a random key is generated and the link appears in the workspace list
  - Given a URL flagged as malicious, when the member creates a dub.sh link, then the creation is rejected as unprocessable
- `LNK-UC02` [P1] Member creates a link with a custom key on a workspace domain (LNK-R02, LNK-R03, LNK-R04, LNK-R05)
  - Given the key 'github' is free, when the member creates the link, then the pair (domain, key) is saved
  - Given the key already exists on that domain, when the member creates the link, then a conflict error is returned
  - Given a free-plan workspace and key 'ab', when the member creates the link on dub.sh, then it is forbidden because the key has 3 characters or less
- `LNK-UC03` [P2] Member edits a link adding UTM parameters, expiration and geo targeting (LNK-R09, LNK-R13)
  - Given an existing link, when the member sets utm_source to 'youtube', then the destination URL is rebuilt with the query parameter
  - Given a custom workspace domain, when the member adds geo targeting, then the per-country URLs are saved
- `LNK-UC04` [P2] API client upserts a link by externalId for idempotent migration (LNK-R12)
  - Given a link with externalId 'ext_123' exists, when the client creates another link with the same externalId, then a conflict error is returned
- `LNK-UC05` [P2] Member configures an A/B test with two destination variants (LNK-R10)
  - Given trackConversion disabled, when the member sets testVariants, then the update is rejected as unprocessable
  - Given trackConversion enabled, when the member sets two variants with percentages, then the test is scheduled
- `LNK-UC06` [P3] Member archives old links and deletes them in bulk (LNK-R15)
  - Given an active link, when the member archives it, then it disappears from the default listing

## redirection (RED) - Runtime resolution of a short link click into a redirect, rewrite or error page.
- **LinkResolution**: domain, key, clickId, ip, country, region, city, userAgent, referer, trigger, timestamp
- States LinkResolution: cache_lookup -> resolved -> redirected | rewritten | password_wall | expired_page | disabled_page | banned_page | notfound_page
- `RED-R01` Link keys are case-insensitive at resolution time unless the domain is configured as case-sensitive; keys are punycode-encoded before lookup.
- `RED-R02` A key with a trailing "+" opens inspect mode (link preview page) instead of redirecting, except when the link is password-protected.
- `RED-R03` Password-protected links rewrite to a password wall when the password is missing or wrong, no click is tracked in that case, and a correct password is stripped from the URL before redirecting.
- `RED-R04` Links belonging to the platform legal workspace render a banned page instead of redirecting.
- `RED-R05` A link with disabledAt set renders a disabled page and does not redirect.
- `RED-R06` A link past its expiresAt redirects with status 302 to its expiredUrl when one is set, otherwise renders an expired page.
- `RED-R07` The destination URL is overridden by geo targeting when the visitor country matches a configured country entry, and by the ios or android URL when the visitor device matches.
- `RED-R08` While an A/B test is running (before testCompletedAt), the destination is chosen among the test variants; after completion the main URL is always used.
- `RED-R09` Unsupported keys (e.g. ending in .php) redirect to the domain root with a no-track flag instead of resolving, because they attract bot traffic.
- `RED-R10` Every redirect response sets X-Robots-Tag noindex except for links on Dub-owned domains or links explicitly marked doIndex.
- `RED-R11` A clickId cookie is minted per domain+key pair with 16 random characters and reused on subsequent clicks of the same link by the same visitor.
- `RED-R12` The hot path resolves links from an edge cache; when the cache backend fails over, the redirect still happens but click tracking is skipped to avoid timeouts.

**Stories:**
- `RED-UC01` [P1] Visitor clicks a short link and is redirected to the destination (RED-R01, RED-R11, RED-R12)
  - Given an active link dub.sh/github, when a visitor opens it, then they are redirected to the destination URL and a clickId cookie is set
  - Given the link is in the edge cache, when the click happens, then no primary database read is needed for resolution
- `RED-UC02` [P1] Visitor opens an expired link with a fallback URL (RED-R06)
  - Given a link with expiresAt in the past and expiredUrl set, when a visitor opens it, then they receive a 302 redirect to the expiredUrl
  - Given a link expired without expiredUrl, when a visitor opens it, then the expired page is rendered
- `RED-UC03` [P1] Visitor opens a password-protected link (RED-R03)
  - Given a protected link and no password, when the visitor opens it, then the password wall is shown and no click is tracked
  - Given the correct password in the pw parameter, when the visitor opens the link, then they are redirected and the parameter is stripped
- `RED-UC04` [P2] Visitors in different countries and devices receive different destinations (RED-R07)
  - Given a link with geo targeting for BR, when a visitor in Brazil clicks, then they are sent to the Brazilian URL while others get the default
  - Given a link with an ios URL, when an iPhone user clicks, then they are redirected to the iOS destination
- `RED-UC05` [P2] Visitor previews a link destination with inspect mode (RED-R02)
  - Given a public link, when the visitor opens the key with a trailing plus sign, then the inspect page is shown instead of the redirect
- `RED-UC06` [P3] An A/B test distributes visitors across variants (RED-R08)
  - Given a running test with two variants, when visitors click, then destinations distribute across variants until testCompletedAt

## domains (DOM) - Registration, verification and configuration of custom domains used for short links.
- **Domain**: id, slug, verified, primary, archived, placeholder, expiredUrl, notFoundUrl, linkRetentionDays, lastChecked, projectId, createdAt
- **RegisteredDomain**: id, slug, projectId, domainId, renewalFee, expiresAt, autoRenewalDisabledAt
- **DefaultDomains**: id, projectId, dubsh, chatgpt, sptifi, gitnew
- States Domain: unverified -> verified -> primary | archived
- `DOM-R01` Domain slugs are unique across the platform and must pass valid domain format validation before being added to a workspace.
- `DOM-R02` Verification is performed against the hosting platform with up to 3 attempts spaced by 2.5 seconds before reporting failure.
- `DOM-R03` Each workspace has exactly one primary domain, which is the default for new links when no domain is specified.
- `DOM-R04` A domain can define its own expiredUrl and notFoundUrl, used as fallbacks for expired links and unknown keys on that domain.
- `DOM-R05` When linkRetentionDays is set on a domain, links on that domain older than the retention window are automatically cleaned up unless cleanup was explicitly disabled.
- `DOM-R06` Domains registered through the platform have a default renewal fee of 1200 cents per year and renew automatically unless auto-renewal is disabled.
- `DOM-R07` Archiving a domain is a soft action; a verified domain keeps its verification status and links on it continue resolving.
- `DOM-R08` Workspaces opt in or out of each Dub-owned default domain (dub.sh, chatg.pt, spti.fi and others) individually through their default domains configuration.

**Stories:**
- `DOM-UC01` [P1] Owner adds a custom domain and verifies DNS configuration (DOM-R01, DOM-R02)
  - Given a valid domain with correct DNS, when the owner triggers verification, then the domain becomes verified within the retry attempts
  - Given a malformed domain slug, when the owner adds it, then validation rejects it before any verification call
- `DOM-UC02` [P1] Owner sets the primary domain used as default for new links (DOM-R03)
  - Given two verified domains, when the owner marks one as primary, then new links without an explicit domain use it
- `DOM-UC03` [P2] Owner configures fallback URLs for expired and unknown links on a domain (DOM-R04)
  - Given a domain with notFoundUrl, when a visitor opens an unknown key, then they are redirected to the configured URL
- `DOM-UC04` [P2] Marketing domain auto-cleans short-lived campaign links after 30 days (DOM-R05)
  - Given a domain with linkRetentionDays 30, when the cleanup job runs, then links older than 30 days are removed
  - Given cleanup was explicitly disabled for a link, when the job runs, then that link is preserved
- `DOM-UC05` [P3] Owner registers a premium .link domain through the platform (DOM-R06)
  - Given a registered domain, when the renewal date approaches, then it auto-renews at the configured fee unless disabled

## analytics (ANA) - Recording and aggregation of click, lead and sale events per link.
- **ClickEvent**: click_id, link_id, workspace_id, domain, key, url, timestamp, ip, identity_hash, continent, country, region, city, latitude, longitude, ua, referer, qr, trigger
- **LinkStats**: clicks, leads, conversions, sales, saleAmount, lastClicked, lastLeadAt, lastConversionAt
- States ClickEvent: detected -> deduplicated -> recorded | skipped
- `ANA-R01` Clicks are deduplicated per identity hash per domain+key pair — only one click per visitor per link is recorded per hour; API-tracked events skip this deduplication.
- `ANA-R02` No click is recorded when the request carries the dub-no-track header or query parameter.
- `ANA-R03` Requests detected as bots are never recorded as clicks, though the redirect still happens.
- `ANA-R04` Scans through the link QR code are recorded with trigger "qr" instead of "link".
- `ANA-R05` The visitor IP address is only stored when it is valid and the visitor country is not in the EU country list; otherwise the IP field is stored empty.
- `ANA-R06` Geolocation fields (country, region, city) fall back to the literal value "Unknown" when the edge platform does not provide them.
- `ANA-R07` Each click increments the link click counter; leads, conversions and sales increment their own counters and saleAmount accumulates revenue in cents.
- `ANA-R08` Link-level statistics are private to the workspace unless the link has publicStats enabled, which exposes them publicly.
- `ANA-R09` When the cache backend fails during deduplication lookup, the click is dropped rather than risking overload of the analytics pipeline.

**Stories:**
- `ANA-UC01` [P1] Platform records a click with geo, device and referrer metadata (ANA-R03, ANA-R05, ANA-R06, ANA-R07)
  - Given a human visitor in the US, when they click a link, then a click event is recorded with IP, country and user agent and the counter increments
  - Given a visitor in Germany, when they click, then the event is recorded with an empty IP field
  - Given a bot user agent, when the request arrives, then no click event is recorded
- `ANA-UC02` [P1] Repeated clicks from the same visitor are deduplicated within one hour (ANA-R01)
  - Given a visitor who clicked a link 30 minutes ago, when they click again, then no new click event is recorded
  - Given a visitor who clicked 61 minutes ago, when they click again, then a new event is recorded
- `ANA-UC03` [P2] Workspace owner shares public statistics for a link (ANA-R08)
  - Given a link with publicStats enabled, when an anonymous visitor queries the stats endpoint, then aggregated numbers are returned
  - Given a link without publicStats, when an anonymous visitor queries stats, then access is denied
- `ANA-UC04` [P2] Marketing team measures QR code scans separately from direct clicks (ANA-R04)
  - Given a scan through the QR code, when the click is recorded, then the event trigger is qr

## webhooks (WHK) - Outgoing webhook subscriptions that deliver link, lead and sale events to workspace endpoints.
- **Webhook**: id, projectId, installationId, receiver, name, url, secret, triggers, linkScope, consecutiveFailures, lastFailedAt, disabledAt, createdAt
- **LinkWebhook**: id, linkId, webhookId
- **FolderWebhook**: id, folderId, webhookId
- States Webhook: active -> failing -> disabled | active (failure count resets on success)
- `WHK-R01` Supported triggers are exactly link.created, link.updated, link.deleted, link.clicked, lead.created and sale.created.
- `WHK-R02` Every webhook has a secret with prefix "whsec_" used to sign each delivery; the signature is sent in the Dub-Signature HTTP header.
- `WHK-R03` Each delivered event carries a unique id with prefix "evt_" so receivers can deduplicate.
- `WHK-R04` A failed delivery increments consecutiveFailures; a successful delivery resets the counter and clears lastFailedAt.
- `WHK-R05` Workspace owners are notified by email when consecutiveFailures reaches 5, 10 or 15.
- `WHK-R06` At 20 consecutive failures the webhook is automatically disabled (disabledAt set), owners are notified and it stops receiving events.
- `WHK-R07` The linkScope filter (workspace, folders or specific links) only applies to the link.clicked trigger; other triggers always fire workspace-wide.
- `WHK-R08` A webhook scoped to folders can reference at most 100 folders.
- `WHK-R09` Events are only published to webhooks whose disabledAt is null.

**Stories:**
- `WHK-UC01` [P1] API client subscribes an endpoint to link lifecycle events (WHK-R01, WHK-R02, WHK-R03)
  - Given a webhook subscribed to link.created, when a member creates a link, then a signed event with an evt_ id is delivered to the endpoint
  - Given the endpoint URL, when the event is delivered, then the Dub-Signature header can be verified with the whsec_ secret
- `WHK-UC02` [P1] Failing endpoint gets its webhook automatically disabled (WHK-R04, WHK-R05, WHK-R06)
  - Given 4 consecutive failures, when the fifth delivery fails, then owners receive a failure notification email
  - Given 19 consecutive failures, when the twentieth fails, then the webhook is disabled and stops receiving events
  - Given a webhook with 3 consecutive failures, when a delivery succeeds, then the counter resets to zero
- `WHK-UC03` [P2] Growth team listens to clicks only on links inside specific folders (WHK-R07, WHK-R08, WHK-R09)
  - Given a webhook scoped to folder A with the link.clicked trigger, when a link in folder B is clicked, then no event is delivered
  - Given a webhook scoped to 101 folders, when it is saved, then validation rejects the scope

## Non-functional
- `NF01` Redirect resolution is served from an edge-cached copy of the link so the hot path does not hit the primary database.
- `NF02` IPs of visitors located in EU countries are never stored in click analytics.
- `NF03` All persistence uses a relational database with uniqueness constraints on domain+key and workspace+externalId.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit d491d09 on main; coverage is partial (core link lifecycle and analytics).
- `A02` Plan names (free, pro, business) are treated as opaque tiers; exact per-plan feature matrix is out of scope.

## Constraints
- **team**: na: upstream open-source project (dubinc/dub) maintained by a small core team; no fixed delivery team
- **deadline**: na: no fixed delivery deadline; continuous upstream development on main
- **budget_monthly**: na: no budget; self-hosted or self-deployed SaaS-style stack chosen by the operator
- **infra_allowed**: ['vercel edge and serverless', 'planetscale mysql via prisma', 'upstash redis', 'upstash qstash', 'tinybird clickhouse']
- **infra_forbidden**: []

## Technical plan
- **frontend**: Next.js 15 + React 19 monorepo (turbo/pnpm) under apps/web with Tailwind
- **backend**: Next.js API routes and server actions; no separate backend service
- **database**: PlanetScale MySQL via Prisma ORM with schema split under apps/web/prisma/schema (NF03)
- **cache**: Upstash Redis for edge-cached link resolution and click deduplication (NF01, ANA-R01)
- **analytics**: Tinybird (ClickHouse) columnar store fed by click events; relational counters on the link row (ANA-R07)
- **jobs**: Upstash QStash for durable outbound webhook delivery and scheduled work
- `D01` Link resolution is served from an edge-cached copy of the link data
  - because: the redirect hot path must not hit the primary database at click volume (NF01, RED-R12)
  - rejected: resolving every redirect through a relational database query
  - accepted_loss: link edits propagate to the edge cache with a delay
  - revisit_when: cache invalidation latency becomes user-visible
- `D02` Click analytics go to Tinybird while transactional state stays in PlanetScale MySQL
  - because: click volume and query shape differ fundamentally from workspace/link CRUD
  - rejected: storing every click row in the relational database
  - accepted_loss: two datastores to keep consistent; stats counters denormalized onto Link
  - revisit_when: analytics queries need transactional joins with link state
- `D03` Outbound webhooks are delivered through QStash with a consecutive-failure counter that auto-disables dead endpoints
  - because: webhook delivery needs durable retries without running in-process workers (WHK-R04, WHK-R06)
  - rejected: fire-and-forget HTTP posts from the request path
  - accepted_loss: delivery latency is queue-bound, not synchronous
  - revisit_when: customers demand synchronous webhook confirmation
- `D04` Every tenant-scoped row carries projectId and uniqueness is enforced per workspace (domain+key, workspace+externalId)
  - because: multi-tenant isolation must hold at the database level, not only in application filters (LNK-R02, LNK-R12, NF03)
  - rejected: relying on application-level workspace checks alone
  - accepted_loss: every query must remember the workspace scope
  - revisit_when: row-level security replaces application scoping

## Data model
- **ClickEvent**: click_id, link_id, workspace_id, domain, key, url, timestamp, ip, identity_hash, continent, country, region, city, latitude, longitude, ua, referer, qr, trigger
  - link_id -> Link (many-to-one)
- **LinkStats**: clicks, leads, conversions, sales, saleAmount, lastClicked, lastLeadAt, lastConversionAt
  - id -> Link (one-to-one)
- **Domain**: id, slug, verified, primary, archived, placeholder, expiredUrl, notFoundUrl, linkRetentionDays, lastChecked, projectId, createdAt
  - domainId -> RegisteredDomain (one-to-many)
  - projectId -> DefaultDomains (one-to-many)
  - domain -> Link (one-to-many)
- **RegisteredDomain**: id, slug, projectId, domainId, renewalFee, expiresAt, autoRenewalDisabledAt
  - domainId -> Domain (many-to-one)
- **DefaultDomains**: id, projectId, dubsh, chatgpt, sptifi, gitnew
- **Link**: id, domain, key, url, shortLink, archived, expiresAt, expiredUrl, disabledAt, password, trackConversion, proxy, rewrite, ios, android, geo, testVariants, testStartedAt, testCompletedAt, externalId, tenantId, publicStats, doIndex, clicks, leads, conversions, sales, saleAmount, projectId, userId, folderId, createdAt, updatedAt
  - domain -> Domain (many-to-one)
  - id -> LinkTag (one-to-many)
  - id -> LinkWebhook (one-to-many)
  - id -> ClickEvent (one-to-many)
  - id -> LinkResolution (one-to-many)
- **Tag**: id, name, color, projectId
  - id -> LinkTag (one-to-many)
- **LinkTag**: id, linkId, tagId
  - linkId -> Link (many-to-one)
  - tagId -> Tag (many-to-one)
- **LinkResolution**: domain, key, clickId, ip, country, region, city, userAgent, referer, trigger, timestamp
  - clickId -> Link (many-to-one)
- **Webhook**: id, projectId, installationId, receiver, name, url, secret, triggers, linkScope, consecutiveFailures, lastFailedAt, disabledAt, createdAt
  - id -> LinkWebhook (one-to-many)
  - id -> FolderWebhook (one-to-many)
- **LinkWebhook**: id, linkId, webhookId
  - linkId -> Link (many-to-one)
  - webhookId -> Webhook (many-to-one)
- **FolderWebhook**: id, folderId, webhookId
  - webhookId -> Webhook (many-to-one)

## Contracts
- Contract `link_resolution` [http] redirection -> links -> analytics (RED-R01, RED-R03, RED-R07, RED-R08, RED-R12, ANA-R01, ANA-R03)
  - idempotency: redirects are safe to retry; clicks deduplicate per identity hash per domain+key per hour (ANA-R01, RED-R12)
- Contract `outbound_webhooks` [event] webhooks -> webhook_receivers (WHK-R01, WHK-R02, WHK-R04, WHK-R06, WHK-R09)
  - idempotency: each event carries a unique evt_ id so receivers deduplicate (WHK-R03)
  - on_failure: failed deliveries increment consecutiveFailures; at 20 failures the webhook is auto-disabled and owners notified (WHK-R04, WHK-R06)
- Contract `analytics_pipeline` [event] analytics -> tinybird (ANA-R01, ANA-R05, ANA-R07, ANA-R09)
  - idempotency: click events carry unique click_id; aggregation recomputes counters idempotently (ANA-R07)
  - on_failure: on cache-backend failure the click is dropped rather than risking pipeline overload (ANA-R09)
- Contract `domain_verification` [http] domains -> domain_registrar (DOM-R01, DOM-R02, DOM-R07)
  - idempotency: verification is retried up to 3 attempts spaced 2.5s before reporting failure (DOM-R02)

---
Gate status: OK
