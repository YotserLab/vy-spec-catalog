# Spec (generated; do not edit)

**Privacy-focused web analytics platform that collects pageviews and events without cookies or stored personal data.**  (size M)

**Users:** owner: User who owns websites and sees their stats; team_member: Member of a team with access to shared websites; visitor: End user of a tracked website whose pageviews are collected; viewer: Anonymous person opening a public share link

**Scope:** collect pageviews, custom events, pixels and link events through the tracker endpoint; cookieless session and visit resolution with rotating salts; visitor identification via distinct id with anonymous session claiming; website management, stats reset and public share links

**Out of scope:** user accounts, login and two-factor authentication; teams administration and invitations; reports, funnels, retention and revenue analytics queries; session replay and heatmaps; cloud billing and usage quotas

## collection (CLT) - Ingestion of pageviews and events sent by the tracker script or pixels.
- **WebsiteEvent**: id, websiteId, sessionId, visitId, createdAt, urlPath, urlQuery, pageTitle, hostname, referrerPath, referrerQuery, referrerDomain, eventType, eventName, tag, utmSource, utmMedium, utmCampaign, utmContent, utmTerm, gclid, fbclid, msclkid, ttclid, lifatid, twclid, lcp, inp, cls, fcp, ttfb
- States WebsiteEvent: received -> filtered -> enriched -> stored | dropped
- `CLT-R01` Events whose user agent is detected as a bot are discarded and the endpoint answers with a fake success payload instead of an error, unless the bot check is disabled.
- `CLT-R02` Requests from blocked IPs are rejected with forbidden before any processing.
- `CLT-R03` The event type is derived, never client-chosen — link events when a pixel link id is present, pixel events for pixels, custom events when a name is given, otherwise pageview.
- `CLT-R04` UTM parameters and click ids (gclid, fbclid, msclkid, ttclid, li_fat_id, twclid) are extracted server-side from the event URL query string, not trusted from the payload.
- `CLT-R05` The referrer domain is never stored for self-referrals — when the referrer hostname equals the event hostname it is saved as empty.
- `CLT-R06` Hostnames are canonicalized by stripping the www prefix before storing or comparing.
- `CLT-R07` When the remove trailing slash setting is enabled, trailing slashes are stripped from paths except the root path itself.
- `CLT-R08` Event timestamps can be supplied by the client for historical imports; without one the server time is used.
- `CLT-R09` A collection cache token signed by the server lets repeat calls skip the website lookup, and it carries the resolved session and visit forward.
- `CLT-R10` A payload for a website id that does not exist is rejected with bad request before any tracking happens.
- `CLT-R11` Text fields are truncated to their column limits and URI-decoded safely — malformed encodings never crash ingestion.

**Stories:**
- `CLT-UC01` [P1] Tracker sends a pageview and it is stored with attribution data (CLT-R03, CLT-R04, CLT-R05, CLT-R06)
  - Given a pageview with utm_source in the URL, when it is collected, then the event is stored as pageview with the UTM values extracted
  - Given a referrer on the same domain, when the event is stored, then the referrer domain is empty
- `CLT-UC02` [P1] Bot traffic never pollutes the analytics (CLT-R01)
  - Given a crawler user agent, when the event arrives, then nothing is stored and the response looks like success
- `CLT-UC03` [P1] Marketing custom event carries a name and data payload (CLT-R03)
  - Given an event with name signup, when it is collected, then it is stored as a custom event with its data
- `CLT-UC04` [P2] Data import backfills historical events with original timestamps (CLT-R08)
  - Given an event payload with a timestamp from last week, when it is collected, then the stored creation time matches the supplied timestamp
- `CLT-UC05` [P2] Instance owner enables strict path normalization (CLT-R07)
  - Given remove trailing slash enabled, when a pageview for /docs/ arrives, then it is stored as /docs while / stays /

## sessions (SES) - Cookieless resolution of visitor sessions and visits from request fingerprints.
- **Session**: id, websiteId, browser, os, device, screen, language, country, region, city, distinctId, createdAt
- **Visit**: id, sessionId, startedAt
- **SessionLink**: websiteId, sessionId, distinctId, createdAt
- States Visit: active -> expired (after 30 minutes of inactivity a new visit id is minted)
- `SES-R01` The session id is a hash of website id, visitor IP, user agent, rotating salt and distinct id — no cookie or random id is needed to recognize a returning visitor.
- `SES-R02` The session salt rotates with the calendar — by default it is derived from the start of the current month, and configurable rotation periods can make it shorter; a fixed custom string is also supported.
- `SES-R03` A client-supplied salt is mixed into the server salt and can only split sessions further, never merge sessions across visitors.
- `SES-R04` A visit expires after 30 minutes of inactivity — the next event mints a fresh visit id under the same session.
- `SES-R05` The visit id incorporates a hash of the start of the current hour, so visit boundaries never depend on stored state.
- `SES-R06` Events with client-supplied historical timestamps never reset the visit inactivity clock.
- `SES-R07` When a visitor identifies with a distinct id, their anonymous session is reused only if the fingerprint (IP plus user agent) is unchanged and the session is not already claimed by a different identity.
- `SES-R08` Claiming an anonymous session for an identity is atomic — concurrent identify calls cannot both claim the same session, and a claim failure never blocks event collection.
- `SES-R09` A session whose fingerprint genuinely changed (IP or user agent rotation) is never reused for an identity, even if the distinct id matches.

**Stories:**
- `SES-UC01` [P1] Returning visitor is recognized without any cookie (SES-R01, SES-R02)
  - Given the same IP and user agent within the same salt period, when the visitor returns, then events land in the same session
  - Given a salt rotation at month end, when the visitor returns next month, then a new session starts
- `SES-UC02` [P1] Visitor inactive for 31 minutes starts a new visit (SES-R04, SES-R05)
  - Given a visitor whose last event was 29 minutes ago, when they send an event, then the visit continues
  - Given a visitor whose last event was 31 minutes ago, when they send an event, then a new visit id is minted in the same session
- `SES-UC03` [P2] Logged-in user identifies and keeps their anonymous history (SES-R07, SES-R08, SES-R09)
  - Given an anonymous session with unchanged fingerprint, when the visitor identifies, then past anonymous events join the identified session
  - Given a session already claimed by another identity, when a second identity identifies, then a new session is created instead of merging
  - Given a rotated IP since the anonymous events, when the visitor identifies, then the anonymous session is not reused

## websites (WEB) - Management of tracked websites, their data lifecycle and public sharing.
- **Website**: id, name, domain, resetAt, userId, teamId, createdBy, shareId, deletedAt, createdAt
- **ShareLink**: id, websiteId, token, createdAt
- States Website: active -> reset (stats zeroed) | deleted (soft delete)
- `WEB-R01` Resetting a website zeroes all its collected statistics by recording the reset timestamp, which filters events in queries — the raw events are not deleted row by row.
- `WEB-R02` Deleting a website is a soft delete that keeps the row with deletedAt set.
- `WEB-R03` A public share link exposes read-only stats of exactly one website to anyone with the token, without requiring an account.
- `WEB-R04` A website belongs either to a user or to a team, never both — ownership determines who can manage it.
- `WEB-R05` The website domain is optional free text, because collection authenticity comes from the website id in the payload, not from domain validation.

**Stories:**
- `WEB-UC01` [P1] Owner registers a website and starts collecting (WEB-R04)
  - Given a name and domain, when the owner creates the website, then events sent with its id are accepted
- `WEB-UC02` [P1] Owner resets a website to restart measuring from zero (WEB-R01)
  - Given a website with historical events, when the owner resets it, then stats queries return empty while the raw rows still exist
- `WEB-UC03` [P2] Owner shares a public read-only dashboard link with a client (WEB-R03)
  - Given a share link token, when an anonymous viewer opens it, then they see the website stats without logging in
- `WEB-UC04` [P3] Owner deletes a website (WEB-R02)
  - Given a website, when the owner deletes it, then it disappears from listings but the row remains soft-deleted

## Non-functional
- `NF01` Visitor sessions are derived from a hash of IP plus user agent plus rotating salt — the raw IP is never persisted in the events database.
- `NF02` Bot traffic is discarded at collection time with a deceptive success response instead of an error.
- `NF03` The collection endpoint accepts events without any authentication token because tracker payloads are public by design.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 71b7be5 on master; coverage is partial (collection pipeline and website management only).
- `A02` Both storage backends (PostgreSQL and ClickHouse) are treated as one logical store; backend-specific differences are out of scope.

## Constraints
- **team**: na: upstream is the open-source umami-software/umami project with no fixed delivery team
- **deadline**: na: continuous open-source delivery, no fixed deadline
- **budget_monthly**: na: self-hosted open-source software; cloud quotas belong to the hosted offering
- **infra_allowed**: ['postgresql', 'clickhouse', 'docker-compose']
- **infra_forbidden**: ['cookie-based visitor tracking stores', 'managed-only analytics services without self-host']

## Technical plan
- **backend**: Next.js application with API routes and Prisma ORM
- **database**: PostgreSQL for relational data; ClickHouse as the analytics event store (treated as one logical store)
- **tracker**: Lightweight client tracker script posting events to the collection endpoint
- **hosting**: Docker Compose self-hosted image (ghcr.io/umami-software/umami)
- `D01` Sessions and visits are derived, not stored per visitor: ids are hashes of website id, IP, user agent, rotating salt and distinct id
  - because: Privacy-by-design requires that no cookie or raw IP is persisted; hashing keeps sessions linkable only ephemerally (NF01, SES-R01)
  - rejected: Server-set tracking cookies or storing raw IPs
  - accepted_loss: Fingerprint rotation (VPN, IP changes) splits one human into several sessions
  - revisit_when: Accuracy requirements force a consent-gated identity mechanism
- `D02` Event analytics live in ClickHouse while configuration stays in PostgreSQL behind a single logical store
  - because: High-volume event writes need columnar storage while websites and teams stay relational; both backends are interchangeable at the spec level (A02)
  - rejected: Writing all analytics events into PostgreSQL only
  - accepted_loss: Two storage systems must be migrated and backed up together
  - revisit_when: ClickHouse operational cost exceeds its write-throughput benefit
- `D03` Bot traffic is discarded at collection time with a deceptive success payload
  - because: Fake success prevents bots from retrying or fingerprinting the filter while keeping dashboards clean (NF02, CLT-R01)
  - rejected: Returning an error status for detected bots
  - accepted_loss: Bot detection false positives silently drop legitimate events
  - revisit_when: False-positive reports justify a sampling or quarantine path

## Data model
- **WebsiteEvent**: id, websiteId, sessionId, visitId, createdAt, urlPath, urlQuery, pageTitle, hostname, referrerPath, referrerQuery, referrerDomain, eventType, eventName, tag, utmSource, utmMedium, utmCampaign, utmContent, utmTerm, gclid, fbclid, msclkid, ttclid, lifatid, twclid, lcp, inp, cls, fcp, ttfb
  - websiteId -> Website (many-to-one)
  - sessionId -> Session (many-to-one)
  - visitId -> Visit (many-to-one)
- **Session**: id, websiteId, browser, os, device, screen, language, country, region, city, distinctId, createdAt
  - websiteId -> Website (many-to-one)
  - sessionId -> Visit (one-to-many)
- **Visit**: id, sessionId, startedAt
  - sessionId -> Session (many-to-one)
- **SessionLink**: websiteId, sessionId, distinctId, createdAt
  - websiteId -> Website (many-to-one)
  - sessionId -> Session (many-to-one)
- **Website**: id, name, domain, resetAt, userId, teamId, createdBy, shareId, deletedAt, createdAt
  - websiteId -> WebsiteEvent (one-to-many)
  - websiteId -> Session (one-to-many)
  - websiteId -> ShareLink (one-to-many)
- **ShareLink**: id, websiteId, token, createdAt
  - websiteId -> Website (many-to-one)

## Contracts
- Contract `tracker_endpoint` [http] Umami Tracker Script -> collection (B, o, t,  , t, r, a, f, f, i, c,  , i, s,  , d, i, s, c, a, r, d, e, d,  , w, i, t, h,  , a,  , d, e, c, e, p, t, i, v, e,  , s, u, c, c, e, s, s,  , -, >,  , C, L, T, -, R, 0, 1, ;,  , u, n, k, n, o, w, n,  , w, e, b, s, i, t, e,  , i, d, s,  , a, r, e,  , r, e, j, e, c, t, e, d,  , b, e, f, o, r, e,  , t, r, a, c, k, i, n, g,  , -, >,  , C, L, T, -, R, 1, 0)
  - idempotency: Each request appends its events; a signed collection cache token lets repeat calls skip the website lookup (CLT-R09)
  - on_failure: na: synchronous http; bots get a fake success payload and malformed payloads are rejected or sanitized (CLT-R01, CLT-R11)
- Contract `dashboard_api` [http] Umami Dashboard -> websites -> sessions (W, e, b, s, i, t, e,  , o, w, n, e, r, s, h, i, p,  , i, s,  , e, i, t, h, e, r,  , u, s, e, r,  , o, r,  , t, e, a, m, ,,  , n, e, v, e, r,  , b, o, t, h,  , -, >,  , W, E, B, -, R, 0, 4, ;,  , d, e, l, e, t, i, n, g,  , a,  , w, e, b, s, i, t, e,  , i, s,  , a,  , s, o, f, t,  , d, e, l, e, t, e,  , -, >,  , W, E, B, -, R, 0, 2)
  - idempotency: Stats reads are pure queries over stored events; reset only filters by resetAt without deleting rows (WEB-R01)
  - on_failure: na: synchronous http; unauthorized reads return forbidden
- Contract `share_link_stats` [http] Share Link Visitor -> websites (A,  , s, h, a, r, e,  , l, i, n, k,  , e, x, p, o, s, e, s,  , r, e, a, d, -, o, n, l, y,  , s, t, a, t, s,  , o, f,  , e, x, a, c, t, l, y,  , o, n, e,  , w, e, b, s, i, t, e,  , w, i, t, h, o, u, t,  , l, o, g, i, n,  , -, >,  , W, E, B, -, R, 0, 3)
  - idempotency: Read-only stats query keyed by the share token; no state is mutated
  - on_failure: na: synchronous http; invalid or revoked tokens are rejected

---
Gate status: OK
