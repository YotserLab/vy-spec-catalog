# Spec (generated; do not edit)

**Modern self-hosted full-stack mail server combining SMTP, IMAP, webmail and admin UI with per-account storage, aliases, DKIM signing, ruleset-based delivery and a retrying outbound queue.**  (size M)

**Users:** mail_admin: Server administrator who configures domains, accounts, aliases, DKIM selectors, routes and web server settings; account_user: Mailbox owner who sends and receives email through SMTP/IMAP/webmail, manages aliases visibility and spam training; api_client: Integration using the webapi/webhooks to submit transactional mail and receive delivery events; remote_mta: External mail server delivering inbound SMTP or receiving outbound deliveries from the queue

**Scope:** domain and account configuration model, destinations, catchall addresses and login addresses; credentials storage (password hashes, SCRAM mechanisms) and login sessions; alias definition, expansion, posting rights and member visibility; DKIM selectors, signing on submission and DNS-facing parameters; destination mailboxes and delivery rulesets with spam-filtering side effects; outbound delivery queue: routing, retries, DSN, suppression list and webhook events; per-account storage model: mailboxes, special-use flags, UIDs, message flags and quota accounting

**Out of scope:** IMAP/SMTP wire protocol command parsing and extension negotiation details; DNS record generation UX in the admin web interface and ACME certificate internals; spam classifier internals (Bayesian filter math, reputation scoring formulas); TLS/certificate management details beyond domain enablement effects; webmail UI screens, settings pages and admin interface layout

## accounts (ACC) - Hosted domains, accounts, destinations and catchall addresses, credentials and login sessions, per-account quotas and sending limits.
- **Domain**: name, disabled, localpart_catchall_separator, localpart_case_sensitive, dkim, dmarc, routes
- **Account**: name, domain, full_name, description, destinations, login_disabled, quota_message_size, no_custom_password, max_outgoing_messages_per_day, max_first_time_recipients_per_day
- **Destination**: address, mailbox, rulesets, smtp_error, full_name
- **LoginSession**: account_name, login_address, expires
- States Domain: enabled -> disabled
- States Account: enabled -> login_disabled
- `ACC-R01` A domain can be disabled, which skips ACME, rejects inbound SMTP with a temporary error and rejects submissions from its addresses, while accounts on it can still log in and read mail.
- `ACC-R02` Localpart catchall separators make delivery decisions on the part before the separator, so user+tag@domain delivers to user@domain.
- `ACC-R03` Localpart case sensitivity is configurable per domain; when unset, matching is case-insensitive.
- `ACC-R04` An account's destinations map email addresses to delivery targets; an '@domain' key acts as catchall for unmatched addresses, and an account without destinations cannot log in.
- `ACC-R05` Any configured destination address of an account can be used to log in via IMAP, SMTP or web interfaces.
- `ACC-R06` Passwords are stored as bcrypt for password auth plus CRAM-MD5, SCRAM-SHA-1 and SCRAM-SHA-256 verifier data for SASL mechanisms.
- `ACC-R07` With NoCustomPassword set, users can only set randomly generated passwords, preventing password reuse; admins can still set custom passwords.
- `ACC-R08` LoginDisabled rejects all protocol logins with the configured message while inbound deliveries to the account's addresses continue to be accepted.
- `ACC-R09` Login sessions are limited in number per account; creating a new session removes the oldest, and each use extends expiry.
- `ACC-R10` QuotaMessageSize caps total stored message bytes per account; deliveries that would exceed it fail, and a negative value means unlimited.
- `ACC-R11` FromIDLoginAddresses let a login address generate unique SMTP MAIL FROM ids so DSNs can be correlated back to the original message and recipient.
- `ACC-R12` Outgoing volume is capped per account at MaxOutgoingMessagesPerDay (default 1000) and MaxFirstTimeRecipientsPerDay (default 200) per 24 hours.

**Stories:**
- `ACC-UC01` [P1] Admin onboards a domain and account (ACC-R04, ACC-R05, ACC-R10)
  - Given a configured domain and account with destination user@domain, when mail arrives for user@domain, then it is delivered to that destination's mailbox
  - Given an account with no destinations, when a login is attempted, then it is rejected
- `ACC-UC02` [P1] User logs in with any of their addresses (ACC-R05, ACC-R08, ACC-R09)
  - Given an account with two destination addresses, when the user logs in with either, then the session is created for the same account
  - Given LoginDisabled set, when the user logs in, then the configured error is returned while inbound mail still arrives
- `ACC-UC03` [P2] Catchall addressing delivers tagged variants (ACC-R02, ACC-R03, ACC-R04)
  - Given separator '+' configured, when mail arrives for user+news@domain, then it is delivered as user@domain
  - Given a case-insensitive domain, when mail arrives for USER@domain, then it matches the lowercase destination
- `ACC-UC04` [P2] Admin disables a domain during migration (ACC-R01)
  - Given a disabled domain, when remote SMTP delivers to it, then a temporary error is returned; when an account on it logs in, then login still succeeds
- `ACC-UC05` [P3] System enforces outbound rate limits (ACC-R12)
  - Given an account that sent 1000 messages in 24h, when it submits another, then submission is rejected until the window slides

## aliases (ALR) - Email alias definition and expansion for local accounts, posting rights, member visibility and duplicate-delivery suppression.
- **Alias**: address, member_addresses, post_public, list_members, allow_msg_from, domain
- States Alias: active -> removed
- `ALR-R01` Alias member addresses must currently be addresses of local accounts; expansion delivers a copy to each member's configured destination.
- `ALR-R02` A member address that is also an explicit SMTP recipient receives the message only once.
- `ALR-R03` When the message From-header address is a member of the alias, that member does not receive the message.
- `ALR-R04` With PostPublic false, only members - verified through the DMARC-like checked message From address - may post to the alias.
- `ALR-R05` ListMembers controls whether members can see the addresses of other members.
- `ALR-R06` AllowMsgFrom permits members to send messages with the alias address in the From header.
- `ALR-R07` Alias addresses support internationalized localparts and domains like account addresses.

**Stories:**
- `ALR-UC01` [P1] Mail to an alias fans out to members (ALR-R01, ALR-R02, ALR-R03)
  - Given alias team@dom with members a@dom and b@dom, when mail arrives for team@dom, then both members' destinations receive a copy
  - Given member a@dom is also an explicit RCPT TO, when the alias expands, then a@dom receives the message only once
  - Given the sender's From is member a@dom, when the alias expands, then a@dom does not receive its own post
- `ALR-UC02` [P1] Restricted alias rejects non-member posts (ALR-R04, ALR-R06)
  - Given PostPublic false, when a non-member sends to the alias, then delivery is rejected
  - Given AllowMsgFrom true and a member posts, when the From header uses the alias address, then the message is accepted
- `ALR-UC03` [P2] Member views the list roster (ALR-R05)
  - Given ListMembers true, when a member queries the alias, then other member addresses are visible; given false, then they are hidden

## dkim (DKM) - Per-domain DKIM selectors, signing of submitted messages, canonicalization and DNS-facing parameters.
- **DKIMConfig**: selectors, sign
- **Selector**: name, hash, canonicalization, headers, expiration, private_key_file, algorithm
- States Selector: configured -> active -> retired
- `DKM-R01` Signing uses the selectors listed in the domain DKIM Sign list; each selector requires a corresponding DNS record.
- `DKM-R02` Selector hash defaults to sha256; sha1 is supported but not recommended.
- `DKM-R03` Canonicalization supports relaxed and simple modes for headers and body independently.
- `DKM-R04` When no header list is configured, a reasonable default set of headers is signed; configured lists override it.
- `DKM-R05` Each signature carries an expiration period (e.g. 72h) so receivers can reject stale signatures.
- `DKM-R06` Private keys are RSA or ed25519 in PKCS8 PEM form.
- `DKM-R07` DKIM signing happens at SMTP submission for messages whose From domain is a configured domain with active selectors; signing failures are logged and counted but do not reject the message.
- `DKM-R08` A disabled domain's submissions are rejected before signing is attempted.

**Stories:**
- `DKM-UC01` [P1] Admin enables DKIM signing for a domain (DKM-R01, DKM-R06)
  - Given a domain with selector 'mox' and Sign ['mox'], when a user submits mail From user@domain, then the DATA response includes a DKIM-Signature header for selector mox._domainkey
- `DKM-UC02` [P1] Signature parameters shape the signature (DKM-R02, DKM-R03, DKM-R04, DKM-R05)
  - Given a selector with relaxed header canonicalization and custom headers, when signing, then only listed headers are covered and the signature records the expiration
- `DKM-UC03` [P2] Signing failure does not block mail (DKM-R07)
  - Given a missing or unreadable private key, when submission occurs, then the error is logged, a metric incremented, and the message is still accepted unsigned

## rulesets (RUL) - Per-destination mailbox routing with ordered rulesets matching SMTP transaction and message headers, plus spam-filter side effects.
- **Destination**: address, mailbox, rulesets, smtp_error, message_auth_required_smtp_error
- **Ruleset**: smtp_mail_from_regexp, msg_from_regexp, verified_domain, headers_regexp, is_forward, list_allow_domain, accept_rejects_to_mailbox, mailbox
- States Ruleset: configured -> matched -> delivered
- `RUL-R01` Inbound delivery to a destination evaluates its rulesets in order and delivers to the first matching ruleset's mailbox, falling back to the destination mailbox.
- `RUL-R02` Rulesets match on SMTP MAIL FROM regexp, message From regexp, SPF/DKIM-verified domain, and header regexp pairs - all configured header regexps must match.
- `RUL-R03` Header and address matching is case-insensitive with whitespace trimmed; a repeated header only needs one instance to match.
- `RUL-R04` A destination SMTPError rejects recipients during SMTP RCPT TO with the configured code - 421 temporary or 550 permanent.
- `RUL-R05` MessageAuthRequiredSMTPError adds a DMARC-like check rejecting messages at DATA without aligned SPF or DKIM pass on the From domain.
- `RUL-R06` IsForward changes spam handling only - it does not affect matching - and requires SMTPMailFromRegexp plus VerifiedDomain.
- `RUL-R07` ListAllowDomain exempts verified mailing-list traffic from further spam checks including DMARC reject evaluation.
- `RUL-R08` AcceptRejectsToMailbox delivers spam-classified messages matching the ruleset to the given mailbox instead of rejecting during SMTP.
- `RUL-R09` Ruleset junk-flag bookkeeping records list-id headers so ruleset changes after delivery can be reconciled.

**Stories:**
- `RUL-UC01` [P1] Admin routes mailing lists to dedicated mailboxes (RUL-R01, RUL-R02)
  - Given a destination with a ruleset matching List-ID header, when mail arrives matching it, then it is delivered to the ruleset mailbox instead of Inbox
- `RUL-UC02` [P1] Destination rejects unwanted recipients at RCPT TO (RUL-R04)
  - Given SMTPError '550 5.1.1 user unknown', when a remote MTA sends RCPT TO for that destination, then the transaction is rejected with that response
- `RUL-UC03` [P2] Forwarded mail bypasses unfair spam rejection (RUL-R06, RUL-R07, RUL-R08)
  - Given a ruleset with IsForward matching the forwarding server, when a forwarded message would fail DMARC, then it is not rejected for DMARC reasons
  - Given ListAllowDomain matching a verified list domain, when mail arrives, then spam checks are skipped
- `RUL-UC04` [P2] Auth-required destination blocks unauthenticated From domains (RUL-R05)
  - Given MessageAuthRequiredSMTPError set, when a message arrives whose From domain has no aligned SPF or DKIM pass, then it is rejected at DATA with the configured permanent error

## queue (QUE) - Outbound delivery queue - submission, per-domain grouping, route selection, retries, DSN, suppression list and webhook events.
- **QueueMessage**: id, sender_account, recipients, next_attempt, attempts, base_id
- **RetiredMessage**: event, delivered, keep_until
- **Suppression**: address, account
- **OutgoingWebhook**: url, events, authorization
- States QueueMessage: queued -> delivering -> delivered | failed | suppressed | canceled
- `QUE-R01` Outbound messages are queued per recipient domain so deliveries to the same domain can share one SMTP transaction.
- `QUE-R02` Each delivery attempt evaluates account routes, then domain routes, then global routes; the first matching route's transport is used.
- `QUE-R03` Route matching considers envelope From/To domains (dot-prefixed domains match subdomains) and MinimumAttempts for smarthost fallback after direct failures.
- `QUE-R04` Delivery outcomes are classified as ok, okpartial, timeout, canceled, temperror, permerror or error and drive retry scheduling.
- `QUE-R05` Permanently failed deliveries generate a DSN back to the sender account, and repeated failures add addresses to the suppression list.
- `QUE-R06` Retired messages are kept for KeepRetiredMessagePeriod (e.g. 168h) for DSN matching, suppression and debugging, then removed.
- `QUE-R07` Webhook events emitted are delivered, suppressed, delayed, failed, relayed, expanded, canceled and unrecognized, filtered by the configured event list.
- `QUE-R08` An admin cancel marks matching messages failed, sends a DSN and emits canceled or failed webhook events.
- `QUE-R09` Suppressed addresses are skipped on later delivery attempts without generating new DSNs.
- `QUE-R10` Messages matching the same BaseID across recipients are delivered in a single SMTP transaction when the remote accepts grouping.

**Stories:**
- `QUE-UC01` [P1] Submitted mail is queued and delivered with retries (QUE-R01, QUE-R02, QUE-R04)
  - Given a submission to two recipients at different domains, when queued, then each domain group is delivered in its own SMTP transaction
  - Given a temporary remote failure, when the attempt ends, then the message is rescheduled for a later attempt
- `QUE-UC02` [P1] Permanent failure produces DSN and suppression (QUE-R05, QUE-R09)
  - Given a remote 5xx rejection, when delivery fails permanently, then a DSN is delivered to the sender account and repeat sends to that address are suppressed
- `QUE-UC03` [P2] Admin routes mail through a smarthost after direct failures (QUE-R03)
  - Given a route with MinimumAttempts 3 and a smarthost transport, when direct delivery has failed 3 times, then the next attempt uses the smarthost
- `QUE-UC04` [P2] Delivery events reach configured webhooks (QUE-R07, QUE-R08)
  - Given an outgoing webhook subscribed to 'failed', when a delivery permanently fails, then a webhook POST with the failed event is queued
  - Given an admin cancels a queued delivery, when processed, then a canceled event is emitted and a DSN sent

## storage (STO) - Per-account storage model - mailboxes with special-use flags, UIDs and validity, message flags and counts, quota accounting and login sessions.
- **Mailbox**: id, name, parent_id, uid_validity, uid_next, special_use, keywords, counts
- **Message**: id, mailbox_id, uid, flags, size, parse_version, expunged
- **Annotation**: mailbox_id, key, value
- **DiskUsage**: message_size
- States Mailbox: active -> expunged
- States Message: stored -> flagged -> expunged
- `STO-R01` Each account has an isolated directory with its own database and message files; mailbox and message records are scoped to that account.
- `STO-R02` Mailbox names are unique among non-expunged mailboxes and use slash-separated hierarchy with a parent reference.
- `STO-R03` Special-use flags (Archive, Draft, Junk, Sent, Trash) mark mailboxes so clients know their role.
- `STO-R04` Each mailbox has a UIDValidity and UIDNext; renaming a mailbox to a previously existing name invalidates UIDs by changing UIDValidity.
- `STO-R05` Mailbox counts track total, deleted, unread and unseen messages plus total size, updated on every change and broadcast to connected clients.
- `STO-R06` Messages carry IMAP flags including \Seen, \Deleted, \Answered, \Draft, \Flagged and junk-related keywords stored per mailbox.
- `STO-R07` Keywords set on messages are registered in the mailbox keyword list and exposed via IMAP FLAGS.
- `STO-R08` DiskUsage sums all stored message bytes for quota accounting against QuotaMessageSize.
- `STO-R09` Private IMAP annotations are stored per mailbox or globally per account under /private/ keys.
- `STO-R10` Message parse versions trigger re-parsing of stored messages when the parser evolves.

**Stories:**
- `STO-UC01` [P1] User stores and reads messages in mailboxes (STO-R01, STO-R02, STO-R06)
  - Given an account, when a message is appended to INBOX, then it gets the next UID, counts update and connected clients are notified
- `STO-UC02` [P1] Special-use mailboxes are recognized (STO-R03, STO-R04)
  - Given the Sent mailbox, when a client lists mailboxes, then it carries the Sent special-use flag
  - Given a mailbox renamed onto a previously existing name, when UIDs are requested, then UIDValidity differs so clients resynchronize
- `STO-UC03` [P2] Quota accounting reflects stored mail (STO-R08, STO-R05)
  - Given messages totaling near the account quota, when another delivery arrives, then DiskUsage determines whether it fits
- `STO-UC04` [P3] Clients set keywords and annotations (STO-R07, STO-R09)
  - Given a message flagged with a custom keyword, when the mailbox FLAGS response is built, then the keyword is listed

## Non-functional
- `NF01` Each account is an isolated directory with its own database and message files; cross-account data access goes through config lookups.
- `NF02` Internationalized email is supported - localparts and domains may be Unicode/IDNA and matching respects per-domain case sensitivity.
- `NF03` Outbound sending is rate-limited per account to 1000 messages and 200 first-time recipients per 24-hour window by default.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream mjl-/mox at commit b32f0def9763b2644ad7bd1e8b3894786e80858b.
- `A02` Coverage targets the domain model and delivery pipeline; protocol parsing and admin UI are out of scope.
- `A03` Dual licensing (MIT/MPL-2.0) noted; spec describes behavior, not license terms per component.

## Constraints
- **team**: na: upstream is a single-maintainer open-source project; the catalog entry documents existing behavior
- **deadline**: na: self-hosted mail server with no delivery deadline
- **budget_monthly**: na: zero recurring cost - one Go binary with SQLite storage
- **infra_allowed**: ['single VPS or container host', 'SQLite-backed config database and per-account storage directories', 'outbound SMTP/IMAP ports plus an optional ACME certificate flow']
- **infra_forbidden**: ['kubernetes', 'kafka', 'rabbitmq', 'managed database cluster']

## Technical plan
- **language_runtime**: Go
- **datastore**: SQLite config database plus per-account storage directories
- **protocols**: SMTP, IMAP, webmail and admin web UI on one listener set
- **delivery**: in-process outbound queue with retries, DSN and suppression list
- **deployment**: single binary via systemd unit or Docker container
- `D01` single Go binary serves SMTP, IMAP, webmail and admin UI
  - because: upstream mox is designed as one self-contained server on a single host, matching the constraints.infra_allowed single-VPS model
  - rejected: split per-protocol services behind a load balancer
  - accepted_loss: one instance cannot horizontally scale beyond account sharding
  - revisit_when: deployment must span multiple nodes or exceed single-host throughput
- `D02` per-account isolated directories each with its own database and message files
  - because: NF01 requires account isolation and makes quota, scanning and backup boundaries trivial
  - rejected: shared schema with account_id columns on every table
  - accepted_loss: higher disk overhead and no cross-account queries
  - revisit_when: account counts or IO patterns make per-account directories a bottleneck
- `D03` in-process outbound queue with retry classification, DSN and suppression list
  - because: reliability must not depend on an external broker, which constraints.infra_forbidden rules out
  - rejected: delegating delivery to an external message broker
  - accepted_loss: queued state lives only on the host disk
  - revisit_when: multi-node outbound delivery or broker-grade durability is required
- `D04` DKIM signing inside the submission path with per-domain selectors
  - because: DKM-R01 to DKM-R08 require signing at SMTP submission with DNS-facing parameters per domain
  - rejected: a separate signing service or milter
  - accepted_loss: signing failures degrade to logged errors instead of rejects
  - revisit_when: DMARC enforcement demands stricter failure handling

## Data model
- **Domain**: name, disabled, localpart_catchall_separator, localpart_case_sensitive, dkim, dmarc, routes
  - dkim -> DKIMConfig (one-to-one)
- **Account**: name, domain, full_name, description, destinations, login_disabled, quota_message_size, no_custom_password, max_outgoing_messages_per_day, max_first_time_recipients_per_day
  - domain -> Domain (many-to-one)
  - destinations -> Destination (one-to-many)
- **Destination**: address, mailbox, rulesets, smtp_error, full_name, message_auth_required_smtp_error
  - mailbox -> Mailbox (many-to-one)
  - rulesets -> Ruleset (one-to-many)
- **LoginSession**: account_name, login_address, expires
  - account_name -> Account (many-to-one)
- **Alias**: address, member_addresses, post_public, list_members, allow_msg_from, domain
  - domain -> Domain (many-to-one)
  - member_addresses -> Account (many-to-many)
- **DKIMConfig**: selectors, sign
  - selectors -> Selector (one-to-many)
- **Selector**: name, hash, canonicalization, headers, expiration, private_key_file, algorithm
- **QueueMessage**: id, sender_account, recipients, next_attempt, attempts, base_id
  - sender_account -> Account (many-to-one)
  - recipients -> Destination (many-to-many)
- **RetiredMessage**: event, delivered, keep_until
- **Suppression**: address, account
  - account -> Account (many-to-one)
- **OutgoingWebhook**: url, events, authorization
- **Ruleset**: smtp_mail_from_regexp, msg_from_regexp, verified_domain, headers_regexp, is_forward, list_allow_domain, accept_rejects_to_mailbox, mailbox
  - mailbox -> Mailbox (many-to-one)
- **Mailbox**: id, name, parent_id, uid_validity, uid_next, special_use, keywords, counts
  - parent_id -> Mailbox (many-to-one)
- **Message**: id, mailbox_id, uid, flags, size, parse_version, expunged
  - mailbox_id -> Mailbox (many-to-one)
- **Annotation**: mailbox_id, key, value
  - mailbox_id -> Mailbox (many-to-one)
- **DiskUsage**: message_size

## Contracts
- Contract `submission_api` [http] api_client -> accounts -> queue (ACC-R05, ACC-R11, QUE-R02)
  - idempotency: na: SMTP submission has no idempotency key; duplicates are detected by content and queue BaseID grouping
- Contract `inbound_delivery` [event] remote_mta -> rulesets -> storage (RUL-R01, RUL-R02, RUL-R04, RUL-R05, ACC-R02)
  - idempotency: deliveries are idempotent per message and mailbox UID
  - on_failure: temporary SMTP errors ask the sending server to retry later per RUL-R04
- Contract `outbound_queue` [queue] queue -> remote_mta (QUE-R01, QUE-R02, QUE-R03, QUE-R04, QUE-R05, QUE-R08, QUE-R10)
  - idempotency: BaseID groups one logical message across recipients in a single transaction per QUE-R10
  - on_failure: permanent failures generate a DSN to the sender and repeated failures populate the suppression list per QUE-R05 and QUE-R09
- Contract `webhook_events` [event] queue -> api_client (QUE-R07, QUE-R08)
  - idempotency: each event is emitted once per queue state transition per QUE-R07
  - on_failure: failed webhook calls are retried by the queue delivery machinery
- Contract `webmail_screen` [screen] accounts -> account_user (ACC-R04, ACC-R05, ACC-R09)

---
Gate status: OK
