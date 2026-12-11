# Spec (generated; do not edit)

**HTTP publish-subscribe service where producers POST notifications to named topics and subscribers receive them by stream, poll or push integrations.**  (size S)

**Users:** publisher: Client that publishes messages to topics, authenticated or anonymous depending on ACL; subscriber: Client that streams or polls topic messages and registers push endpoints; user: Registered account holder managing tokens, reservations and topic access entries; anonymous: Unauthenticated client evaluated as the everyone principal by ACL checks; admin: Server administrator managing users, tiers and access entries through the admin API

**Scope:** topic naming, implicit creation, disallowed names and total-topic limits; message publishing: fields, priority, tags, UTF-8 handling, attachments, Matrix and UnifiedPush entry points; message cache, expiry, scheduled and delayed delivery, sequence IDs and delete/clear actions; subscribe streaming and polling with since markers and server-side filters; users, roles, ACL permissions with wildcard patterns, reservations, tokens and tiers; per-visitor rate limits for requests, messages, emails, calls, bandwidth, subscriptions and topic creation

**Out of scope:** web app and mobile client behavior, Matrix room protocol details and template function catalogs; Firebase/APNs, web push, Twilio and SMTP delivery internals beyond their dispatch triggers; Stripe billing flows, paid-tier provisioning and webhook handling; clustering protocol, admin socket commands and deployment/ops configuration beyond defaults; email-to-publish gateway parsing details and account email/phone verification flows

## pubsub (PUB) - Topics and message publish/subscribe flow, cache and expiry, priorities, scheduled delivery, sequence IDs, delete/clear actions, polling and filters.
- **Topic**: id, subscribers, last_access, stale
- **Message**: id, sequence_id, time, expires, event, topic, title, message, priority, tags, click, icon, actions, attachment, poll_id, content_type, encoding
- **Attachment**: name, type, size, expires, url
- **Subscriber**: id, user_id, topic_id
- **CachedMessage**: id, mid, topic, time, expires, published
- States Message: published -> cached -> expired | delivered_late | deleted
- States Topic: materialized -> active -> stale -> evicted
- States Subscriber: connected -> open -> streaming | polling -> closed
- `PUB-R01` A topic name is 1 to 64 characters of letters, digits, dashes and underscores with no slashes; names on the server's disallowed list are rejected on publish and subscribe.
- `PUB-R02` A topic is created implicitly on first publish or subscribe; the server rejects new topics once the in-memory map reaches the total topic limit (15000 by default) or the visitor's topic-creation bucket is empty.
- `PUB-R03` A message is valid UTF-8 text or base64; the request body is truncated at the message size limit (4096 bytes default), and bodies larger than that or not valid UTF-8 are treated as attachment uploads instead.
- `PUB-R04` Title is capped at 1024 bytes and the total size of all tags at 512 bytes; publish fields may arrive as headers, query params or a JSON body.
- `PUB-R05` Priority is an integer 1 to 5 mapping to min, low, default, high and max; names and aliases parse to the same values and an absent priority defaults to 3.
- `PUB-R06` The delay parameter schedules delivery by setting the message time in the future, bounded by configured min (10 s default) and max (3 days default) windows; delayed messages require cache enabled and forbid email and call dispatch.
- `PUB-R07` A client-provided sequence ID replaces the message ID for scheduling: publishing with the same sequence ID deletes the pending scheduled message with that ID, and a delete action message removes it too.
- `PUB-R08` A published message is cached with an expiry of publish time plus the visitor's message-expiry limit; expired rows and expired attachment files are pruned by the periodic manager.
- `PUB-R09` Subscribers receive an open event on connect, keepalive events every keepalive interval (45 s default), and only messages passing the server-side filters on ID, title, message text, priority and tags.
- `PUB-R10` The since parameter accepts a Unix timestamp, a duration, a message ID, or the keywords all, none and latest; polls replay cached messages and are charged against the visitor's daily bandwidth budget.
- `PUB-R11` The scheduled flag on a poll or subscription includes not-yet-published delayed messages in the replay.
- `PUB-R12` A poll request message is a control event carrying a poll ID that triggers upstream forwarding and is never cached or emailed.
- `PUB-R13` Delete and clear action messages carry a sequence ID, are dispatched like normal messages, and additionally delete the matching pending scheduled message plus its attachment files for the delete variant.
- `PUB-R14` Each visitor may hold a bounded number of concurrent subscriptions (30 by default); exceeding the limit returns 429.
- `PUB-R15` A delayed message whose attachment would expire before its delivery time is rejected, and attachment expiry is clamped to never outlive the message.

**Stories:**
- `PUB-UC01` [P1] Publisher sends an immediate notification to a topic (PUB-R01, PUB-R03, PUB-R04, PUB-R05)
  - Given a valid topic name and UTF-8 body under the size limit, when the publisher POSTs, then the message is dispatched to subscribers and cached
  - Given a priority of urgent, when the message is published, then it is stored as priority 5
  - Given a disallowed topic name, when publish is attempted, then it is rejected
  - Given a title over 1024 bytes, when publish is attempted, then it is rejected
- `PUB-UC02` [P1] Subscriber streams topic messages (PUB-R09, PUB-R10, PUB-R14)
  - Given a connected subscriber, when the stream opens, then an open event is sent before cached and live messages
  - Given a since value of a message ID, when the subscriber connects, then only messages after that ID are replayed
  - Given a visitor already at the subscription limit, when another subscribe is attempted, then it is rejected with 429
- `PUB-UC03` [P1] Publisher schedules a delayed message (PUB-R06, PUB-R07, PUB-R15)
  - Given a delay of 2 hours, when the message is published, then it is cached unpublished until the due time
  - Given a delay below the minimum, when publish is attempted, then it is rejected as too small
  - Given an existing pending message with sequence ID s, when a new message publishes with the same s, then the old pending message is deleted
  - Given a delayed message with an attachment expiring before delivery, when publish is attempted, then it is rejected
- `PUB-UC04` [P2] Subscriber polls missed messages after being offline (PUB-R10, PUB-R11)
  - Given cached messages, when the client polls with since all, then all unexpired cached messages are returned and bandwidth is charged
  - Given the scheduled flag, when the client polls, then pending delayed messages are included in the response
- `PUB-UC05` [P2] Publisher retracts a scheduled message (PUB-R07, PUB-R13)
  - Given a pending message with sequence ID s, when the publisher sends a delete action with s, then the pending message and its attachments are removed
  - Given a delete action, when it is published, then a message_delete event reaches subscribers

## access (ACC) - Users, roles, ACL grants with wildcard patterns, topic reservations, access tokens, tiers and per-visitor rate limits.
- **User**: id, name, hash, role, tier_id, sync_topic, provisioned
- **Grant**: id, username, topic_pattern, read, write, provisioned
- **Token**: token, token_hash, user_id, label, last_access, last_origin, expires, provisioned
- **Tier**: id, code, name, messages_limit, messages_expiry_duration, emails_limit, calls_limit, reservations_limit, attachment_file_size_limit, attachment_total_size_limit, attachment_expiry_duration, attachment_bandwidth_limit
- **Reservation**: username, topic, everyone_permission
- **Visitor**: key, ip, user_id, subscription_count
- States Token: issued -> used -> expired | deleted ; provisioned -> locked
- States User: active -> deleted ; provisioned -> config_locked
- States Reservation: created -> released
- `ACC-R01` Roles are admin, user and anonymous; an admin bypasses every ACL check, and anonymous requests evaluate as the everyone principal.
- `ACC-R02` A permission is read, write, read-write or deny-all over a topic pattern that may contain a single trailing-style wildcard; deny-all grants nothing.
- `ACC-R03` ACL lookup picks the grant whose pattern matches the topic, preferring the user's own grant over everyone, a longer pattern over a shorter one, and write over read at equal length; if nothing matches, the server's default access applies.
- `ACC-R04` A user always has full access to their own sync topic, regardless of the server default access.
- `ACC-R05` A reservation grants the owner read-write on the topic plus a second everyone-level entry, and creating one is rejected when other users already hold grants on the topic or the reservation limit is reached.
- `ACC-R06` Access tokens are 32-character strings with a tk_ prefix, stored only as SHA-256 hashes, carrying a label, expiry, last-access timestamp and origin; only a bounded number (60) is kept per user.
- `ACC-R07` An expired or unknown token fails authentication, while a valid token records its last-access time and origin IP asynchronously.
- `ACC-R08` Users and tokens created from server provisioning are marked provisioned and cannot be changed or deleted through the API.
- `ACC-R09` Passwords are hashed with bcrypt at cost 10, and authentication runs a dummy hash comparison on failure paths to blunt timing attacks.
- `ACC-R10` The network API cannot create or change admin users; the role field is only honored on the local admin socket.
- `ACC-R11` Each visitor is rate limited per kind with a token bucket plus a daily counter: requests burst 60 refilling every 5 s, subscription slots 30, topic creation 100/min, emails 16/hour, account actions 6/day and auth failures 30/min.
- `ACC-R12` Hitting a limit returns HTTP 429 with Retry-After plus RateLimit-Policy and RateLimit headers carrying quota, window, remaining and reset values.
- `ACC-R13` A tier bundles message, email, call, reservation and attachment limits that replace visitor defaults for the user, and changing a user's tier revalidates the reservation count against the new limit.
- `ACC-R14` A user-management action that would drop the reservation count below an existing count is rejected rather than truncating reservations.
- `ACC-R15` A visitor flagged for subscriber rate limiting on a UnifiedPush topic shifts publish limits to the topic's rate visitor instead of the publisher.

**Stories:**
- `ACC-UC01` [P1] Admin locks a topic to a specific user (ACC-R01, ACC-R02, ACC-R03)
  - Given an everyone-deny default and a read-write grant for user alice on topic alerts, when alice publishes, then it succeeds and anonymous publishes are rejected
  - Given grants on alerts* and alerts-prod, when a request hits alerts-prod, then the longer matching pattern wins
  - Given no matching grant and default read-write, when anyone publishes, then default access allows it
- `ACC-UC02` [P1] User issues and uses an access token (ACC-R06, ACC-R07, ACC-R08)
  - Given a new token request with a label and expiry, when it is created, then the full token is returned once and only its hash is stored
  - Given an expired token, when it is presented, then authentication fails as if no token existed
  - Given a provisioned token, when the user tries to delete it via the API, then the change is rejected
- `ACC-UC03` [P1] Anonymous publisher is throttled (ACC-R11, ACC-R12)
  - Given a visitor who exhausted the request bucket, when they publish again, then the response is 429 with Retry-After and RateLimit headers
  - Given a burst of auth failures beyond 30/min, when they continue, then the visitor accumulates ban weight at double rate
- `ACC-UC04` [P2] User reserves a topic name (ACC-R05)
  - Given a topic with no existing grants, when a user reserves it, then they get read-write and everyone gets the configured entry
  - Given a topic already granted to another user, when a reservation is attempted, then it is rejected
  - Given a user at their tier's reservation limit, when they reserve another topic, then it is rejected
- `ACC-UC05` [P2] Admin assigns a tier and limits change (ACC-R13, ACC-R14)
  - Given a tier with a 5-reservation limit and a user holding 7, when the admin applies the tier, then the change is rejected
  - Given a user moved to a tier, when their limits are read, then tier values replace the visitor defaults

## Non-functional
- `NF01` Rate limiting is enforced per visitor key (IP or user) with token buckets plus daily counters for messages, emails and calls, persisted in a store so counts survive restarts.
- `NF02` The message cache is shared storage (SQLite or Postgres); delayed delivery is implemented by claiming due rows, making it safe across cluster failover.
- `NF03` All publisher-controlled strings are sanitized to valid UTF-8 early in the publish path so downstream consumers receive clean input.
- `NF04` Error responses carry a numeric code, an HTTP status and an optional documentation link in a uniform JSON format.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream binwiederhier/ntfy at commit 8669d8f55d00c2c3b1681c69cafedc5367f610cc on branch main.
- `A02` Quoted numbers are stock defaults (e.g. 12h cache, 4096-byte message limit, 60-request burst); self-hosted deployments can override them.
- `A03` Tier-managed limits only take effect for authenticated users on a tier; anonymous visitors use server-wide visitor defaults.

## Constraints
- **team**: binwiederhier/ntfy open-source community (single-maintainer project, MIT license)
- **deadline**: na: community project without a delivery deadline
- **budget_monthly**: na: self-hosted open-source service without hosting budget
- **infra_allowed**: ['single Go binary on Linux/Windows/macOS', 'SQLite or PostgreSQL message cache', 'single node or ntfy cluster', 'config file plus environment variables', 'optional Firebase/APNs, Twilio, SMTP and UnifiedPush external services']
- **infra_forbidden**: ['managed SaaS database as a hard requirement', 'multi-tenant organization isolation layer', 'kubernetes as a required runtime']

## Technical plan
- **server**: Go HTTP server (ntfy server) exposing REST endpoints for publish, subscribe, user, token, tier and reservation management
- **cache**: SQLite or PostgreSQL backing the message cache, scheduled-delivery rows and persisted visitor rate-limit counters (NF02)
- **auth**: bcrypt password hashing and SHA-256 access-token hashes with topic-pattern ACL grants evaluated per request (ACC rules)
- **delivery**: upstream integrations: Firebase/APNs push, Twilio calls, SMTP email and UnifiedPush relay dispatch
- **attachments**: filesystem attachment store with per-file expiry, size caps and visitor bandwidth accounting
- `D01` Back the message cache with SQLite or PostgreSQL instead of an in-process map only
  - because: NF02 requires delayed delivery to claim due rows safely across cluster failover and visitor counters to survive restarts (NF01)
  - rejected: pure in-memory cache with per-node state
  - accepted_loss: the cache becomes a hard dependency for scheduling and rate limiting
  - revisit_when: a deployment needs sub-millisecond cache reads that SQLite cannot provide
- `D02` Rate-limit each visitor with token buckets plus persisted daily counters keyed by IP or user
  - because: NF01 and ACC-R11 require quotas that survive restarts and reset daily
  - rejected: per-request in-memory counters that reset on restart
  - accepted_loss: counter writes add storage traffic on hot publish paths
  - revisit_when: visitor volume makes daily counters the bottleneck
- `D03` Evaluate topic access with ordered ACL grant matching (everyone vs user, longest pattern, write over read)
  - because: ACC-R02/R03 define a deterministic precedence that admins rely on to lock topics down
  - rejected: first-match or role-only authorization
  - accepted_loss: every publish/subscribe pays a grant lookup plus pattern match
  - revisit_when: grant tables grow large enough to need caching or indexing beyond the pattern match
- `D04` Sanitize all publisher-controlled strings to valid UTF-8 at the publish boundary
  - because: NF03 requires downstream consumers (stream, poll, email, push) to receive clean input
  - rejected: passing raw bytes through to subscribers and integrations
  - accepted_loss: invalid publisher input is silently replaced rather than rejected
  - revisit_when: a consumer needs the original byte payload

## Data model
- **User**: id, name, hash, role, tier_id, sync_topic, provisioned
  - tier_id -> Tier (many-to-one)
- **Grant**: id, username, topic_pattern, read, write, provisioned
  - username -> User (many-to-one)
- **Token**: token, token_hash, user_id, label, last_access, last_origin, expires, provisioned
  - user_id -> User (many-to-one)
- **Tier**: id, code, name, messages_limit, messages_expiry_duration, emails_limit, calls_limit, reservations_limit, attachment_file_size_limit, attachment_total_size_limit, attachment_expiry_duration, attachment_bandwidth_limit
- **Reservation**: username, topic, everyone_permission
  - username -> User (many-to-one)
  - topic -> Topic (many-to-one)
- **Visitor**: key, ip, user_id, subscription_count
  - user_id -> User (many-to-one)
- **Topic**: id, subscribers, last_access, stale
  - topic_id -> Subscriber (one-to-many)
- **Message**: id, sequence_id, time, expires, event, topic, title, message, priority, tags, click, icon, actions, attachment, poll_id, content_type, encoding
  - topic -> Topic (many-to-one)
- **Attachment**: name, type, size, expires, url
- **Subscriber**: id, user_id, topic_id
  - user_id -> User (many-to-one)
  - topic_id -> Topic (many-to-one)
- **CachedMessage**: id, mid, topic, time, expires, published
  - topic -> Topic (many-to-one)

## Contracts
- Contract `publish_http` [http] publisher clients -> pubsub -> access (PUB-R01, PUB-R02, PUB-R03, PUB-R04, PUB-R05, ACC-R01, ACC-R02, ACC-R03)
- Contract `subscribe_http` [http] subscriber clients -> pubsub -> access (PUB-R09, PUB-R10, PUB-R11, PUB-R14, ACC-R01, ACC-R03)
- Contract `delayed_delivery` [job] pubsub -> pubsub (PUB-R06, PUB-R07, PUB-R13, PUB-R15)
  - idempotency: claiming a due scheduled row removes it from the pending set, so a retried sweep never publishes twice
  - on_failure: a row that cannot be claimed stays pending until its expiry and is pruned by the periodic manager
- Contract `external_dispatch` [event] pubsub -> Firebase/APNs push -> Twilio calls -> SMTP email (PUB-R06, PUB-R12)
  - idempotency: each integration dispatch is keyed by message ID so retries do not double-send the same notification
  - on_failure: a failed upstream send is retried by the integration with backoff and eventually logged; the cached message remains available for poll
- Contract `rate_limit` [job] access -> pubsub (ACC-R11, ACC-R12, ACC-R15)
  - idempotency: token-bucket and daily counters are keyed by visitor, so repeated checks are idempotent reads
  - on_failure: if the counter store is unavailable the visitor falls back to per-process in-memory limits

---
Gate status: OK
