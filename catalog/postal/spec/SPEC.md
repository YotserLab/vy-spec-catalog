# Spec (generated; do not edit)

**Self-hosted mail delivery platform where organizations run servers that route inbound mail to endpoints and send outbound mail with suppression lists, spam checks and webhooks.**  (size M)

**Users:** platform_admin: Instance administrator who manages users, organizations and global IP pools; org_admin: Organization administrator who manages servers, domains, routes, credentials and webhooks; org_member: Organization member restricted to assigned servers unless granted all-servers access; api_client: External system authenticating with a server API credential to send and inspect messages; smtp_client: Remote mail server or MUA submitting mail over SMTP, possibly authenticated by credential or IP

**Scope:** organization, server, user and IP pool tenancy model; domain ownership verification (DNS/email), DKIM key lifecycle and DNS record checks; routes with Endpoint/Accept/Hold/Bounce/Reject modes and per-route spam handling; SMTP, HTTP and address endpoints for inbound and outbound delivery; message queue processing, spam inspection, retries, bounces and suppression lists; outgoing webhooks with signed payloads and retry schedule; API and SMTP credentials including IP-based relay authorization

**Out of scope:** user sign-up, password reset and OIDC login flows (only roles/permissions modeled); mailbox storage, IMAP/JMAP access and webmail (Postal routes mail to endpoints, it does not host mailboxes); billing, plans and usage metering; postal UI screens and visual states; DNS server operation and MX hosting configuration of the host itself

## organization (ORG) - Tenancy model of Postal — organizations own servers, and users join organizations with per-server or all-servers access.
- **User**: id, uuid, emailAddress, firstName, lastName, passwordDigest, admin, emailVerifiedAt, emailVerificationToken, passwordResetToken, passwordResetTokenValidUntil, oidcIssuer, oidcUid, timeZone, createdAt, updatedAt
- **Organization**: id, uuid, name, permalink, timeZone, ownerId, ipPoolId, suspendedAt, suspensionReason, deletedAt, createdAt, updatedAt
- **OrganizationUser**: id, organizationId, userId, admin, allServers
- **Server**: id, uuid, organizationId, name, permalink, mode, priority, sendLimit, sendLimitApproachingAt, sendLimitExceededAt, spamThreshold, spamFailureThreshold, outboundSpamThreshold, postmasterAddress, privacyMode, allowSender, rawMessageRetentionDays, rawMessageRetentionSize, messageRetentionDays, ipPoolId, suspendedAt, suspensionReason, deletedAt, createdAt, updatedAt
- **IPPool**: id, uuid, name, default, createdAt, updatedAt
- **IPPoolRule**: id, uuid, ownerType, ownerId, ipPoolId, fromText, toText
- **OrganizationIPPool**: id, organizationId, ipPoolId
- States Server: active -> suspended -> active (suspension is reversible; soft delete is terminal)
- States Organization: active -> suspended -> active | deleted (soft delete is terminal)
- `ORG-R01` Every resource (server, domain, route, credential, webhook, IP pool rule) belongs to exactly one organization through its server or direct owner link; queries and writes are scoped to that organization.
- `ORG-R02` An organization member marked admin can manage every server of the organization; a non-admin member can only manage servers explicitly assigned to them unless allServers is true.
- `ORG-R03` The pair (organization, server name) is unique case-insensitively, and the server permalink is unique per organization, lowercase alphanumeric with hyphens, and cannot equal a reserved word (new, all, search, stats, edit, manage, delete, destroy, remove).
- `ORG-R04` An organization permalink follows the same lowercase-hyphen format, is unique case-insensitively and is generated from the organization name with numeric suffixes until free.
- `ORG-R05` A platform admin can create, suspend and delete organizations and users and manage global IP pools; regular users can only reach organizations they belong to.
- `ORG-R06` Suspending a server or organization stores suspendedAt and a suspensionReason and blocks its operation until unsuspended; deletion is a soft delete via deletedAt.
- `ORG-R07` An organization has exactly one owner; transferring ownership promotes the new owner to org admin with allServers and updates the owner reference.
- `ORG-R08` Exactly one IP pool can be marked default; creating an organization automatically assigns it the default pool when one exists.
- `ORG-R09` An IP pool rule matches messages by From or To address patterns (one per line) and assigns the message to a specific IP pool for outbound delivery.
- `ORG-R10` A server name is unique within its organization ignoring case; the default server mode is Live and the alternative is Development.
- `ORG-R11` IP pools and IP addresses are managed only by platform admins; organizations reference pools through join records.
- `ORG-R12` A user can belong to multiple organizations; the active organization is selected per request by permalink.

**Stories:**
- `ORG-UC01` [P1] Organization owner creates a server that hosts mail domains (ORG-R01, ORG-R03, ORG-R08)
  - Given an organization with the default IP pool, when the owner creates a server named 'prod', then the server is created with the default pool assigned
  - Given a server named 'Prod' already exists, when the owner creates another 'prod', then validation rejects it as a duplicate
- `ORG-UC02` [P1] Platform admin suspends a misbehaving server with a reason (ORG-R06)
  - Given an active server, when the admin suspends it with a reason, then suspendedAt is set and the server status shows Suspended
  - Given a suspended server, when the admin unsuspends it, then it returns to active
- `ORG-UC03` [P2] Org admin restricts a member to specific servers (ORG-R02, ORG-R07)
  - Given a member with allServers false and two assigned servers, when they open the organization, then only those servers are manageable
  - Given the member is promoted to admin, when they list servers, then all organization servers are visible
- `ORG-UC04` [P2] Admin routes traffic for specific senders through a dedicated IP pool (ORG-R08, ORG-R09)
  - Given an IP pool rule matching From 'news@example.com', when a message is queued from that address, then it is assigned an IP from that pool
- `ORG-UC05` [P3] User transfers organization ownership to another member (ORG-R07)
  - Given an org with owner A and member B, when the owner transfers ownership to B, then B becomes admin with allServers and owner of the organization

## domains (DOM) - Sending domains owned by a server — ownership verification via DNS or email, DKIM key lifecycle and DNS record generation.
- **Domain**: id, uuid, name, ownerType, ownerId, serverId, verificationMethod, verificationToken, verifiedAt, mxStatus, mxError, spfStatus, spfError, dkimStatus, dkimError, returnPathStatus, returnPathError, dkimPrivateKey, dkimIdentifierString, pendingDkimPrivateKey, pendingDkimIdentifierString, incoming, outgoing, useForAny, createdAt, updatedAt
- States Domain: unverified -> verified (verification via DNS or email; DKIM pending key -> active key on publish)
- `DOM-R01` Domain names must be lowercase alphanumeric with dots and hyphens and are unique per owner (organization or server) ignoring case.
- `DOM-R02` A domain starts unverified; verification completes either by publishing a DNS TXT record containing the verification token or by clicking a verification email sent to a well-known alias (postmaster, webmaster, admin, administrator, hostmaster).
- `DOM-R03` Verification method is either DNS or Email; changing the method regenerates the verification token.
- `DOM-R04` Each domain owns a generated RSA DKIM keypair; the public key is published as a DNS TXT record under a unique 6-character identifier, and the private key is never exposed through the API.
- `DOM-R05` Rotating the DKIM key while the current key is active stores the new key as pending under a new identifier; the pending key only becomes active after its DNS record is verified, so signing never breaks mid-rotation.
- `DOM-R06` A pending DKIM key can be cancelled, reverting to the currently active key.
- `DOM-R07` DNS checks track MX, SPF, DKIM and return-path status independently, each storing an ok/error state and a human-readable error; a domain can be verified while some checks still fail.
- `DOM-R08` Domains can be flagged incoming-only, outgoing-only or useForAny to control whether they accept inbound mail, send outbound mail, or serve as a bounce return-path domain.
- `DOM-R09` Verification email addresses are drawn from a fixed alias list; the verification email contains a token link that marks the domain verified when followed.
- `DOM-R10` The return-path (bounce) domain is derived from the domain configuration and is checked via DNS like MX/SPF/DKIM.

**Stories:**
- `DOM-UC01` [P1] Admin adds a domain and verifies it via DNS (DOM-R01, DOM-R02, DOM-R07)
  - Given a new domain 'mail.example.com', when the admin requests DNS verification, then a TXT record value with the verification token is shown
  - Given the TXT record is published, when the admin clicks verify, then verifiedAt is set
- `DOM-UC02` [P1] Admin rotates the DKIM key without interrupting signing (DOM-R04, DOM-R05, DOM-R06)
  - Given an active DKIM key, when the admin regenerates it, then a pending key with a new identifier is created and signing continues with the old key
  - Given the pending key's DNS record is published, when it is activated, then the pending key becomes the signing key
- `DOM-UC03` [P2] Admin verifies domain ownership by email when DNS is unavailable (DOM-R02, DOM-R03, DOM-R09)
  - Given verification method Email, when verification is requested, then emails are sent to postmaster@domain and the other aliases
  - Given a verification email was sent, when the admin clicks the token link in it, then the domain is marked verified
- `DOM-UC04` [P3] Admin restricts a domain to outbound-only sending (DOM-R08)
  - Given a domain with incoming disabled, when mail arrives for it, then no incoming route is matched for that domain

## routes (RT) - Mail routing rules that decide what happens to messages addressed to a local part on a domain — forward to endpoints or accept, hold, bounce or reject.
- **Route**: id, uuid, serverId, domainId, endpointId, endpointType, name, spamMode, mode, token, createdAt, updatedAt
- **SMTPEndpoint**: id, uuid, serverId, name, hostname, sslMode, port, error, disabledUntil, lastUsedAt, createdAt, updatedAt
- **HTTPEndpoint**: id, uuid, serverId, name, url, encoding, format, stripReplies, includeAttachments, timeout, error, disabledUntil, lastUsedAt, createdAt, updatedAt
- **AddressEndpoint**: id, uuid, serverId, address, lastUsedAt, createdAt, updatedAt
- **AdditionalRouteEndpoint**: id, routeId, endpointId, endpointType
- States SMTPEndpoint: active -> disabled (disabledUntil timestamp) -> active
- States HTTPEndpoint: active -> disabled (disabledUntil timestamp) -> active
- `RT-R01` A route name is a local part matching lowercase letters, digits, dots and hyphens, the wildcard '*' or the reserved '__returnpath__'; combined with its domain it identifies the recipient address.
- `RT-R02` Route names are unique per server; the pair (server, route name, domain) cannot be duplicated.
- `RT-R03` A route mode is one of Endpoint (deliver to endpoint(s)), Accept (accept and discard), Hold (accept and park), Bounce (reject and send a bounce) or Reject (reject silently).
- `RT-R04` Mode Endpoint requires an endpoint; modes Accept, Hold, Bounce and Reject forbid endpoints and forbid additional endpoints.
- `RT-R05` A route's domain must belong to the same server as the route; the special __returnpath__ route is the only route allowed without a domain.
- `RT-R06` The endpoint of a route must belong to the same server as the route.
- `RT-R07` A route in Endpoint mode may list additional endpoints; delivering to a route creates one queued message per endpoint (primary plus each additional).
- `RT-R08` SMTP endpoints accept only hostnames of lowercase letters, digits, dots and hyphens, an SSL mode of None, Auto, STARTTLS or TLS, and an optional integer port defaulting to 25.
- `RT-R09` HTTP endpoints require an http or https URL, an encoding of BodyAsJSON or FormData, a format of Hash or RawMessage, and a timeout between 5 and 60 seconds defaulting to 5.
- `RT-R10` Address endpoints forward to a single email address on one of the server's domains.
- `RT-R11` Deleting an SMTP or HTTP endpoint rewrites every route that used it to mode Reject so no route is left pointing at a missing endpoint.
- `RT-R12` Each route exposes a random 8-character token forming a forward address token@route-domain used for return-path handling; tokens are unique.
- `RT-R13` Route spam modes are Mark (deliver flagged), Quarantine (hold the message) or Fail (hard fail the message); spam handling only applies to incoming messages, never to manually queued ones.
- `RT-R14` Endpoints that fail repeatedly are automatically disabled for a period (disabledUntil) and re-enabled after the cooldown; lastUsedAt is updated on every successful use.

**Stories:**
- `RT-UC01` [P1] Admin creates a catch-all route delivering inbound mail to an HTTP endpoint (RT-R01, RT-R03, RT-R04, RT-R06, RT-R09)
  - Given domain 'example.com' and an HTTP endpoint on the same server, when the admin creates route '*' in Endpoint mode, then every inbound address on the domain is delivered to that endpoint
  - Given an endpoint belonging to another server, when the admin creates the route, then validation rejects it
- `RT-UC02` [P1] Admin routes a mailbox to multiple destinations (RT-R04, RT-R07)
  - Given route 'sales@example.com' in Endpoint mode with two additional endpoints, when a message arrives, then three queued messages are created, one per endpoint
- `RT-UC03` [P2] Admin sets a route to bounce all mail for a retired address (RT-R03, RT-R12)
  - Given route 'old@example.com' in Bounce mode, when mail arrives, then the sender receives a bounce referencing the original message
- `RT-UC04` [P2] Admin configures spam handling per route (RT-R13)
  - Given route spam mode Quarantine, when a spam-scored message arrives, then the message is held instead of delivered
  - Given the same message queued manually, when processed, then spam mode does not apply
- `RT-UC05` [P3] Endpoint is deleted while routes still reference it (RT-R11)
  - Given an HTTP endpoint used by two routes, when it is deleted, then both routes switch to Reject mode

## delivery (MSG) - Outbound and inbound message pipeline — queueing, spam inspection, endpoint delivery, retries, bounces, suppression lists and send limits.
- **QueuedMessage**: id, serverId, messageId, domain, routeId, lockedBy, lockedAt, retryAfter, attempts, ipAddressId, manual, batchKey, priority, createdAt, updatedAt
- **Message**: id, uuid, serverId, scope, endpointType, endpointId, rcptTo, sender, subject, status, held, holdExpiry, spam, spamScore, threat, inspected, tag, bounce, bounceForId, timestamp, createdAt
- **Delivery**: id, messageId, status, details, output, timestamp
- **Suppression**: id, type, address, reason, timestamp, keepUntil
- States Message: Pending -> Sent | SoftFail(delayed) -> HardFail | Held -> expired (held messages expire after the hold window)
- States QueuedMessage: queued -> locked -> processed (removed from queue) | retry_after
- `MSG-R01` Every queued message carries a scope of incoming or outgoing; outgoing messages are produced when mail is accepted via SMTP/API for a route, incoming when remote mail arrives for a local route.
- `MSG-R02` Before delivery, a message must still exist in the message database, belong to a domain that exists, and have at least one RCPT TO recipient; violations hard fail immediately.
- `MSG-R03` Messages are inspected by configured spam checkers (SpamAssassin, Rspamd, ClamAV); the resulting spam score and threat flag are stored and spam headers (X-Postal-Spam, score, threshold) are appended to incoming messages.
- `MSG-R04` A server has a spam threshold that flags a message as spam and a higher spam failure threshold that hard fails it; outgoing messages also fail when the score exceeds the server's outbound spam threshold.
- `MSG-R05` Route spam mode decides the fate of flagged incoming mail — Mark delivers it flagged, Quarantine holds it, Fail hard fails it; manually requeued messages bypass this rule.
- `MSG-R06` A credential flagged hold parks every non-manual message authenticated by it; manual retries bypass the hold.
- `MSG-R07` Recipients on the suppression list (type recipient, unexpired keepUntil) have outgoing messages held with a Held delivery; suppression entries auto-expire after a configurable number of days (default 30) and are pruned by a scheduled task.
- `MSG-R08` A recipient is automatically added to the suppression list after a hard fail within the last 24 hours or when outgoing delivery attempts are exhausted (default maximum 18 attempts); a successful send removes the recipient from the list.
- `MSG-R09` Delivery results are Sent, SoftFail (retry later), HardFail (permanent) or Held; each attempt writes a delivery record and triggers the matching webhook event (MessageSent, MessageDelayed, MessageDeliveryFailed, MessageHeld).
- `MSG-R10` Soft failures and connection errors requeue the message with retry_after backoff and reallocate an outbound IP address; attempts are capped and reaching the cap hard fails the message — incoming messages then get a bounce, outgoing recipients get suppressed.
- `MSG-R11` Held messages carry a hold expiry (default 7 days); expired holds are cleaned up so messages cannot be parked forever.
- `MSG-R12` A server send limit pauses outbound delivery when the daily send volume reaches the limit (messages held), flags approaching at 90% of the limit, and triggers SendLimitApproaching/SendLimitExceeded webhook events plus email warnings at most once per hour.
- `MSG-R13` Servers in Development mode hold all outbound messages instead of sending; suspended servers hold every queued message regardless of scope.
- `MSG-R14` Raw messages are retained for a configurable number of days and megabytes; parsed message metadata is retained separately (defaults 30 days/2048 MB raw, 60 days metadata); privacy mode restricts what is stored.
- `MSG-R15` Bounce messages are detected and linked back to the original outgoing message (bounceForId), marking it Bounced and triggering MessageBounced; unmatched bounces to the return path hard fail unless a __returnpath__ route exists.

**Stories:**
- `MSG-UC01` [P1] Outbound message is queued, inspected and delivered to the endpoint (MSG-R02, MSG-R03, MSG-R09, MSG-R10)
  - Given a queued outgoing message with a valid recipient, when processed, then spam inspection runs and the message is sent to the route endpoint
  - Given the endpoint returns a temporary failure, when processed, then the message is requeued with retry_after and attempts incremented
- `MSG-UC02` [P1] Recipient on the suppression list never receives mail (MSG-R07, MSG-R08)
  - Given recipient@x on the suppression list, when an outgoing message is processed, then it is held with reason 'recipient on suppression list'
  - Given the recipient had a hard fail in the last 24 hours, when processing completes, then the recipient is added to the suppression list
- `MSG-UC03` [P1] Incoming spam is quarantined per route configuration (MSG-R03, MSG-R05)
  - Given route spam mode Quarantine and a message scoring above the spam threshold, when processed, then the message is held as quarantined
  - Given the same message manually requeued, when processed, then the route spam mode is ignored
- `MSG-UC04` [P2] Server hits its daily send limit (MSG-R12)
  - Given send volume reaches send_limit, when the next message is processed, then it is held and sendLimitExceededAt is set
  - Given volume is between 90% and 100% of the limit, when processed, then the message is still sent but sendLimitApproachingAt is set
- `MSG-UC05` [P2] Delivery attempts exhausted (MSG-R10, MSG-R08)
  - Given an outgoing message with 18 failed attempts, when processed again, then it hard fails and the recipient is added to the suppression list
  - Given an incoming message with exhausted attempts, when processed, then it hard fails and a bounce is sent to the sender
- `MSG-UC06` [P3] Bounce from remote server is linked to the original message (MSG-R15)
  - Given an incoming bounce referencing message id 42, when processed, then message 42 is marked Bounced and MessageBounced webhook fires

## webhooks (WHK) - Outgoing webhook subscriptions per server — event selection, signed delivery, retry schedule and delivery log.
- **Webhook**: id, uuid, serverId, name, url, enabled, sign, allEvents, lastUsedAt, createdAt, updatedAt
- **WebhookEvent**: id, webhookId, event, createdAt
- **WebhookRequest**: id, uuid, serverId, webhookId, event, url, payload, attempts, error, retryAfter, lockedBy, lockedAt, createdAt
- States WebhookRequest: pending -> delivered (destroyed on success) | retry scheduled (retryAfter) | failed permanently after 5 attempts
- `WHK-R01` A webhook subscribes to one or more of the fixed event types — MessageSent, MessageDelayed, MessageDeliveryFailed, MessageHeld, MessageBounced, MessageLinkClicked, MessageLoaded, DomainDNSError — or to all events via the allEvents flag which replaces the per-event list.
- `WHK-R02` Webhook URLs must be valid http or https URLs; disabled webhooks stop receiving deliveries but keep their configuration.
- `WHK-R03` Every webhook delivery POSTs a JSON payload containing event, timestamp, payload and a request uuid; when signing is enabled the request carries a signature so receivers can verify authenticity.
- `WHK-R04` Only 2xx responses count as success; on success the request record is destroyed and the webhook's lastUsedAt is updated.
- `WHK-R05` Failed deliveries retry up to 5 attempts with fixed backoff intervals of 2, 3, 6, 10 and 15 minutes; each attempt is recorded in the message database webhook log with status code, truncated body and will-retry flag.
- `WHK-R06` After the 5th failed attempt the request is marked failed permanently and is no longer retried.
- `WHK-R07` Server-level events SendLimitApproaching and SendLimitExceeded are triggered to all enabled webhooks regardless of the subscribed event list semantics used for message events.
- `WHK-R08` Webhook requests are claimed by workers via locking (lockedBy/lockedAt) so concurrent workers never deliver the same request twice.
- `WHK-R09` Delivery attempts have a 5-second HTTP timeout; the recorded response body is truncated before storage.

**Stories:**
- `WHK-UC01` [P1] Admin subscribes a webhook to message delivery events (WHK-R01, WHK-R02, WHK-R03)
  - Given an enabled webhook for 'MessageSent', when a message is delivered, then a signed POST is sent to the webhook URL with the event payload
  - Given allEvents enabled, when any supported event fires, then the webhook receives it
- `WHK-UC02` [P1] Endpoint is down and deliveries retry with backoff (WHK-R04, WHK-R05, WHK-R06)
  - Given the webhook URL returns 500, when delivery is attempted, then the request is rescheduled 2 minutes later and attempt count increments
  - Given 5 failed attempts, when the last retry fails, then the request is marked failed and not retried again
- `WHK-UC03` [P2] Server approaches its send limit (WHK-R07)
  - Given send volume crosses 90% of the limit, when the event triggers, then enabled webhooks receive SendLimitApproaching with volume and limit payload
- `WHK-UC04` [P3] Admin inspects webhook delivery history (WHK-R05, WHK-R09)
  - Given several attempts on a webhook, when the admin views deliveries, then each attempt shows event, URL, attempt number, status code and truncated response body

## credentials (CRD) - Credentials that authenticate API and SMTP clients of a server — API keys, SMTP passwords and IP-based relay authorization.
- **Credential**: id, uuid, serverId, key, type, name, options, hold, lastUsedAt, createdAt, updatedAt
- `CRD-R01` A credential belongs to a server and has a type of API (REST/programmatic access via key header), SMTP (SMTP AUTH password) or SMTP-IP (an IP network allowed to relay without a password).
- `CRD-R02` API and SMTP credential keys are generated server-side (24 random alphanumeric characters), unique case-insensitively, and cannot be changed after creation.
- `CRD-R03` Every use of a credential — API call, SMTP AUTH or IP-based relay match — updates lastUsedAt; usage is classified as Active, Quiet, Dormant or Inactive/Unused by recency.
- `CRD-R04` The hold flag on a credential causes every non-manual outgoing message authenticated by it to be held before delivery; clearing the flag resumes normal delivery.
- `CRD-R05` SMTP-IP credentials store an IPv4 or IPv6 network in CIDR notation as their key; when an unauthenticated SMTP client attempts to relay, the server picks the matching network with the longest prefix and treats the client as authenticated.
- `CRD-R06` Deleting a credential invalidates it immediately for API, SMTP AUTH and IP-based relay authentication.
- `CRD-R07` Credentials are scoped to a single server; an API key authenticates only against that server's resources and is rejected on suspended servers.
- `CRD-R08` The API authenticates via the X-Server-API-Key header; the SMTP interface accepts the key as the AUTH password.

**Stories:**
- `CRD-UC01` [P1] Admin creates an API credential and sends mail with it (CRD-R01, CRD-R02, CRD-R03, CRD-R08)
  - Given an API credential on server S, when a send request carries its key in X-Server-API-Key, then the message is accepted for server S and lastUsedAt updates
  - Given the server is suspended, when the key is used, then the API rejects the request
- `CRD-UC02` [P2] Admin puts a credential on hold to pause its traffic (CRD-R04)
  - Given a credential with hold enabled, when a message authenticated by it is queued, then the message is held before delivery
  - Given hold is disabled, when the next message is processed, then it delivers normally
- `CRD-UC03` [P2] Trusted network relays without SMTP AUTH (CRD-R05)
  - Given an SMTP-IP credential for 203.0.113.0/24, when an unauthenticated SMTP client from 203.0.113.7 tries to relay, then the relay is accepted as that credential
  - Given two matching networks, when the client connects, then the longest prefix match wins

## Non-functional
- `NF01` Message processing is asynchronous through a database-backed queue with worker locking so multiple workers never process the same queued message twice.
- `NF02` Outbound delivery chooses an IP address from the server's IP pool per message and reallocates on retry.
- `NF03` Webhook and delivery payloads truncate stored bodies (512 chars webhook payload, 250 chars delivery details/output) to bound database growth.
- `NF04` Raw MIME messages are auto-purged by retention days and size caps configured per server.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 7cd8bf8 on main; coverage is partial (core routing, delivery, suppression and webhook behavior; web UI flows not modeled).
- `A02` Spam inspection backends (SpamAssassin, Rspamd, ClamAV) are treated as interchangeable inspectors; per-inspector configuration is out of scope.
- `A03` Click/open tracking domains are out of scope; only their existence as server resources is noted.

## Constraints
- **team**: na: cataloged upstream project (postalserver/postal); no delivery team
- **deadline**: na: no deadline; continuously developed open-source project
- **budget_monthly**: na: self-hosted open-source project; no budget constraint
- **infra_allowed**: ['single host or small cluster running web and worker roles (NF01)', 'MySQL via the mysql2 adapter', 'outbound SMTP/HTTP delivery to endpoint servers']
- **infra_forbidden**: ['kubernetes', 'kafka', 'service-mesh']

## Technical plan
- **backend**: Ruby on Rails 8
- **database**: MySQL via mysql2
- **queue**: database-backed worker queue with row locking, no external broker (NF01)
- **frontend**: server-rendered Rails views with JS assets
- **inbound**: SMTP receiver plus HTTP endpoints on routes
- **outbound**: SMTP delivery with per-message IP allocation from IP pools (NF02)
- **spam**: SpamAssassin, Rspamd or ClamAV checkers (MSG-R03)
- `D01` Use a database-backed queue with worker row locking instead of Redis or a dedicated broker
  - because: multiple workers must never double-process a queued message without adding infrastructure (NF01, constraints.infra_allowed)
  - rejected: Redis-backed Sidekiq or a RabbitMQ broker
  - accepted_loss: queue throughput is bounded by database polling
  - revisit_when: message volume saturates database-backed polling
- `D02` Keep the app stateless apart from MySQL so web and worker roles scale independently
  - because: horizontal scaling without sticky sessions fits the small-cluster infra in constraints.infra_allowed
  - rejected: a session-affine monolith holding in-memory job state
  - accepted_loss: all worker coordination goes through the database, adding latency
  - revisit_when: latency requirements demand in-memory coordination
- `D03` Route inbound mail to pluggable endpoint types (SMTP, HTTP, address) instead of hosting mailboxes
  - because: Postal is a delivery router, not a mailbox provider (out_of_scope: no IMAP/JMAP/webmail)
  - rejected: built-in mailbox storage and IMAP access
  - accepted_loss: users must run separate mail storage for mailboxes
  - revisit_when: mailbox hosting becomes a product requirement

## Data model
- **Credential**: id, uuid, serverId, key, type, name, options, hold, lastUsedAt, createdAt, updatedAt
  - serverId -> Server (many-to-one)
- **QueuedMessage**: id, serverId, messageId, domain, routeId, lockedBy, lockedAt, retryAfter, attempts, ipAddressId, manual, batchKey, priority, createdAt, updatedAt
  - serverId -> Server (many-to-one)
  - messageId -> Message (many-to-one)
  - routeId -> Route (many-to-one)
- **Message**: id, uuid, serverId, scope, endpointType, endpointId, rcptTo, sender, subject, status, held, holdExpiry, spam, spamScore, threat, inspected, tag, bounce, bounceForId, timestamp, createdAt
  - serverId -> Server (many-to-one)
  - bounceForId -> Message (many-to-one)
  - messageId -> Delivery (one-to-many)
- **Delivery**: id, messageId, status, details, output, timestamp
  - messageId -> Message (many-to-one)
- **Suppression**: id, type, address, reason, timestamp, keepUntil
- **Domain**: id, uuid, name, ownerType, ownerId, serverId, verificationMethod, verificationToken, verifiedAt, mxStatus, mxError, spfStatus, spfError, dkimStatus, dkimError, returnPathStatus, returnPathError, dkimPrivateKey, dkimIdentifierString, pendingDkimPrivateKey, pendingDkimIdentifierString, incoming, outgoing, useForAny, createdAt, updatedAt
  - serverId -> Server (many-to-one)
  - ownerId -> Organization (many-to-one)
  - domainId -> Route (one-to-many)
- **User**: id, uuid, emailAddress, firstName, lastName, passwordDigest, admin, emailVerifiedAt, emailVerificationToken, passwordResetToken, passwordResetTokenValidUntil, oidcIssuer, oidcUid, timeZone, createdAt, updatedAt
  - userId -> OrganizationUser (one-to-many)
- **Organization**: id, uuid, name, permalink, timeZone, ownerId, ipPoolId, suspendedAt, suspensionReason, deletedAt, createdAt, updatedAt
  - ownerId -> User (many-to-one)
  - ipPoolId -> IPPool (many-to-one)
  - organizationId -> Server (one-to-many)
  - organizationId -> OrganizationUser (one-to-many)
  - organizationId -> OrganizationIPPool (one-to-many)
- **OrganizationUser**: id, organizationId, userId, admin, allServers
  - organizationId -> Organization (many-to-one)
  - userId -> User (many-to-one)
- **Server**: id, uuid, organizationId, name, permalink, mode, priority, sendLimit, sendLimitApproachingAt, sendLimitExceededAt, spamThreshold, spamFailureThreshold, outboundSpamThreshold, postmasterAddress, privacyMode, allowSender, rawMessageRetentionDays, rawMessageRetentionSize, messageRetentionDays, ipPoolId, suspendedAt, suspensionReason, deletedAt, createdAt, updatedAt
  - organizationId -> Organization (many-to-one)
  - ipPoolId -> IPPool (many-to-one)
  - serverId -> Domain (one-to-many)
  - serverId -> Route (one-to-many)
  - serverId -> Credential (one-to-many)
  - serverId -> QueuedMessage (one-to-many)
  - serverId -> SMTPEndpoint (one-to-many)
  - serverId -> HTTPEndpoint (one-to-many)
  - serverId -> AddressEndpoint (one-to-many)
  - serverId -> Webhook (one-to-many)
- **IPPool**: id, uuid, name, default, createdAt, updatedAt
  - ipPoolId -> IPPoolRule (one-to-many)
  - ipPoolId -> OrganizationIPPool (one-to-many)
- **IPPoolRule**: id, uuid, ownerType, ownerId, ipPoolId, fromText, toText
  - ipPoolId -> IPPool (many-to-one)
  - ownerId -> Organization (many-to-one)
- **OrganizationIPPool**: id, organizationId, ipPoolId
  - organizationId -> Organization (many-to-one)
  - ipPoolId -> IPPool (many-to-one)
- **Route**: id, uuid, serverId, domainId, endpointId, endpointType, name, spamMode, mode, token, createdAt, updatedAt
  - serverId -> Server (many-to-one)
  - domainId -> Domain (many-to-one)
  - endpointId -> SMTPEndpoint (many-to-one)
  - endpointId -> HTTPEndpoint (many-to-one)
  - endpointId -> AddressEndpoint (many-to-one)
  - routeId -> QueuedMessage (one-to-many)
  - routeId -> AdditionalRouteEndpoint (one-to-many)
- **SMTPEndpoint**: id, uuid, serverId, name, hostname, sslMode, port, error, disabledUntil, lastUsedAt, createdAt, updatedAt
  - serverId -> Server (many-to-one)
- **HTTPEndpoint**: id, uuid, serverId, name, url, encoding, format, stripReplies, includeAttachments, timeout, error, disabledUntil, lastUsedAt, createdAt, updatedAt
  - serverId -> Server (many-to-one)
- **AddressEndpoint**: id, uuid, serverId, address, lastUsedAt, createdAt, updatedAt
  - serverId -> Server (many-to-one)
- **AdditionalRouteEndpoint**: id, routeId, endpointId, endpointType
  - routeId -> Route (many-to-one)
  - endpointId -> SMTPEndpoint (many-to-one)
  - endpointId -> HTTPEndpoint (many-to-one)
  - endpointId -> AddressEndpoint (many-to-one)
- **Webhook**: id, uuid, serverId, name, url, enabled, sign, allEvents, lastUsedAt, createdAt, updatedAt
  - serverId -> Server (many-to-one)
  - webhookId -> WebhookEvent (one-to-many)
  - webhookId -> WebhookRequest (one-to-many)
- **WebhookEvent**: id, webhookId, event, createdAt
  - webhookId -> Webhook (many-to-one)
- **WebhookRequest**: id, uuid, serverId, webhookId, event, url, payload, attempts, error, retryAfter, lockedBy, lockedAt, createdAt
  - serverId -> Server (many-to-one)
  - webhookId -> Webhook (many-to-one)

## Contracts
- Contract `smtp_inbound` [queue] SMTP clients and mail servers -> routes -> delivery (RT-R03, MSG-R01, MSG-R02)
  - idempotency: each accepted message is enqueued once; the SMTP transaction rejects on failure so the sender retries
  - on_failure: connection errors reject the SMTP transaction before enqueue; already-queued messages are unaffected
- Contract `endpoint_delivery` [job] delivery -> routes (MSG-R09, MSG-R10, MSG-R15, RT-R14)
  - idempotency: delivery attempts are recorded per message; retries resume from the stored status
  - on_failure: SoftFail requeues with retry_after backoff and reallocates the outbound IP (MSG-R10); HardFail records the delivery and may suppress the recipient (MSG-R08, MSG-R09)
- Contract `http_api` [http] HTTP API clients -> credentials -> delivery (CRD-R08, MSG-R01, MSG-R02)
  - idempotency: API sends are keyed by server credential; repeated identical sends create distinct messages by design
- Contract `spam_inspection` [job] delivery -> SpamAssassin -> Rspamd -> ClamAV (MSG-R03, MSG-R04, MSG-R05)
  - idempotency: inspection runs once per message before delivery; the score and threat flag are stored on the message
  - on_failure: checker failures are evaluated against the server spam thresholds; flagged mail follows the route spam mode (MSG-R04, MSG-R05)
- Contract `message_events` [event] delivery -> webhooks (WHK-R01, WHK-R07, MSG-R09)
  - idempotency: each message event produces at most one WebhookEvent row per subscribed webhook
  - on_failure: the message lifecycle continues regardless; webhook delivery is retried independently (WHK-R05, WHK-R06)
- Contract `webhook_post` [http] webhooks -> Webhook subscriber endpoints (WHK-R03, WHK-R04, WHK-R05, WHK-R09)
  - idempotency: each request carries a uuid and optional signature; only 2xx counts as success (WHK-R04)
- Contract `domain_verification` [job] domains -> public DNS (DOM-R02, DOM-R04, DOM-R07, DOM-R10)
  - idempotency: DNS checks are re-runnable and overwrite mx/spf/dkim/return-path status each run (DOM-R07)
  - on_failure: failed checks store an error status that is retried on the next check cycle

---
Gate status: OK
