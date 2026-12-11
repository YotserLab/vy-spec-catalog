# Spec (generated; do not edit)

**Self-hostable Matrix homeserver that stores accounts, rooms and events and relays federated traffic between clients and peer servers.**  (size L)

**Users:** user: Authenticated Matrix client user who joins rooms and exchanges messages; moderator: Room member whose power level allows membership and state administration; remote_server: Peer homeserver exchanging signed federation transactions; admin: Server operator who configures limits, deactivates accounts and moderates globally

**Scope:** room creation, join rules, membership lifecycle (invite, join, knock, leave, ban) and power levels; event model, auth-event requirements, state resolution inputs, persistence of rejected and outlier events, redaction and history visibility; federation request signing and key verification, send transactions, per-destination queues, retries, backfill and EDUs; login flows, device-bound access tokens, rotating refresh tokens, third-party identifiers and account suspension

**Out of scope:** end-to-end encryption key sharing and Olm/Megolm cryptography internals; media repository storage, thumbnails and voice/video call focus management; application service registration protocol and puppet users detail; OIDC/SSO provider integration internals and CAS ticket validation; admin REST API surface, reporting and moderation tooling endpoints; search indexing, retention policies and server notices delivery; push gateway providers (APNs/FCM/WebPush) delivery internals

## rooms (RM) - Room creation, membership lifecycle (invite, join, knock, leave, ban), join rules and power levels that decide who may change membership.
- **Room**: room_id, creator, version, join_rule, unfederatable
- **Membership**: user_id, membership, power_level, event_id
- **PowerLevelState**: users_default, events_default, invite, kick, ban, redact
- **JoinRuleState**: join_rule, allow
- States Membership: none -> invite -> join -> leave | knock -> join | ban
- `RM-R01` A room is created by an m.room.create state event whose sender becomes creator; the create event must have no prev_events and no prev_state_events.
- `RM-R02` The room version is read from the create event content and fixes which event formats, auth rules and federation behaviors the room uses for its lifetime.
- `RM-R03` The m.room.join_rules state event accepts join_rule values public, invite, knock, private and restricted; restricted additionally reads an allow list of user or server ids.
- `RM-R04` A public room lets any authenticated user join; an invite room only accepts joins backed by a valid invite event; a private room rejects direct joins.
- `RM-R05` A restricted room only allows joins when the joining user's id or server name matches an entry in the allow list.
- `RM-R06` Every membership change is a state event whose state_key is the target user id, and the sender may only target themselves unless their power level meets the required level.
- `RM-R07` Sending an invite requires the sender's power level to be at least the room's invite level; a banned user cannot be invited, join or knock.
- `RM-R08` Joining via invite requires the invite event to appear in the join's auth_events and to have been sent by a user allowed to invite.
- `RM-R09` A knock creates a pending membership request visible to moderators, who may deny it by sending a leave membership event for the knocker.
- `RM-R10` Kicking a user requires the kick power level; banning additionally blocks future joins until an unban membership event is sent by someone with ban level.
- `RM-R11` Rejecting an invite is a leave event targeting the invitee; when the inviter is remote the rejection is forwarded to the inviter's server.
- `RM-R12` Every local membership change is published as a new event and fanned out to all remote servers that have members in the room.
- `RM-R13` A suspended account cannot invite, join or knock; a shadow-banned user's invite is rejected after a random delay of 1 to 10 seconds.
- `RM-R14` Unless the server allows per-room profiles, displayname and avatar_url supplied in membership events are stripped and replaced with the target's global profile.
- `RM-R15` Membership events displayname and avatar_url longer than the configured maximum lengths are rejected as bad JSON.

**Stories:**
- `RM-UC01` [P1] User joins a public room (RM-R03, RM-R04, RM-R12)
  - Given a room with join_rule public, when a user sends a join membership event, then a joined membership event is persisted and replicated to member servers
  - Given a room with join_rule invite and no invite, when a user tries to join, then the request is rejected
- `RM-UC02` [P1] Invited user accepts and joins (RM-R07, RM-R08, RM-R06)
  - Given a valid invite in auth_events, when the invitee joins, then the join event is accepted
  - Given a join referencing an invite sent by a non-privileged user, when checked, then it is rejected
- `RM-UC03` [P2] Moderator bans a disruptive member (RM-R10, RM-R07)
  - Given a moderator with ban power level, when they send a ban membership event, then the target cannot rejoin until unbanned
  - Given a user below ban level, when they try to ban, then the event fails auth
- `RM-UC05` [P2] Invited user rejects the invite (RM-R11)
  - Given an invite from a remote server, when the invitee leaves, then a leave event is sent and the rejection is relayed to the inviter's server
- `RM-UC04` [P3] User knocks on a knock-enabled room and moderator approves (RM-R09, RM-R04)
  - Given a room with join_rule knock, when a user knocks, then a pending knock membership is recorded
  - Given a pending knock, when a moderator sends an invite, then the knocker can join

## events (EV) - Event model and lifecycle - canonical hashing, depth, state resolution inputs, auth-event requirements, persistence of rejected and outlier events, redaction and history visibility.
- **Event**: event_id, room_id, sender, type, state_key, depth, content, auth_events, prev_events, signatures, rejected_reason, outlier
- **StateSnapshot**: room_id, state_map, depth
- **RedactionEvent**: event_id, redacts, content
- States Event: received -> authed -> persisted -> redacted | rejected
- `EV-R01` Every event carries an event_id derived from a hash of its canonical JSON content, so identical content maps to the same id and duplicates are idempotent.
- `EV-R02` An event's depth equals the maximum depth of its prev_events plus one, capped at the maximum 64-bit signed integer.
- `EV-R03` State events carry a non-empty state_key; for the same type and state_key only the newest event contributes to current state.
- `EV-R04` The auth_events list must include the room create event plus the state events required to authorize the event type, such as power levels, membership and join rules.
- `EV-R05` An event that fails authorization is still persisted marked as rejected with a reason, so room history remains consistent across servers.
- `EV-R06` An event whose prev or auth events are not yet known is stored as an outlier and is processed once the missing dependencies arrive.
- `EV-R07` The canonical JSON of a PDU must not exceed 65536 bytes and each of sender, room_id, type, state_key and event_id is limited to 255 characters.
- `EV-R08` A redaction event replaces the target event's content with an empty object while preserving type, state_key and signatures; the sender needs redact power level or must be the original sender.
- `EV-R09` A sender may only write state events for themselves unless their power level meets the send level required for that event type.
- `EV-R10` Membership events require the target user's own membership event to be present in auth_events so state can be computed.
- `EV-R11` Events arriving for a room the server is not a member of are dropped unless they qualify as an invite rescission leave.
- `EV-R12` history_visibility state controls reads: invited users see events since their invite, joined users see all, shared allows peeking non-members, world_readable is public.
- `EV-R13` Every persisted room event is fanned out to all remote homeservers that have joined members, and each recipient re-runs authorization independently.
- `EV-R14` Third-party invite membership events must carry a verified third_party_signed block before they are honored.
- `EV-R15` Events older than the room's minimum retained depth do not trigger push notification actions.

**Stories:**
- `EV-UC01` [P1] Client sends a message event and it is persisted and fanned out (EV-R02, EV-R04, EV-R07, EV-R13)
  - Given a joined member, when they send a valid m.room.message, then the event is persisted with depth prev+1 and delivered to member servers
  - Given an oversized PDU, when submitted, then it is rejected before persistence
- `EV-UC02` [P1] Malicious or buggy event fails auth but is stored as rejected (EV-R04, EV-R05)
  - Given an event missing required auth_events, when received, then it is persisted with a rejected reason instead of breaking the room
- `EV-UC03` [P1] Event arrives before its dependencies (EV-R06, EV-R10)
  - Given a PDU whose auth_events are unknown, when received, then it is held as an outlier until dependencies are fetched
  - Given the dependencies later arrive, when processed, then the outlier is de-outliered and evaluated
- `EV-UC04` [P2] User redacts their own message (EV-R08)
  - Given a message event, when its sender sends a redaction, then the target content becomes empty and the redaction is signed
  - Given another user's event and insufficient power level, when redaction is attempted, then it is rejected
- `EV-UC05` [P2] Non-member reads room history per visibility rules (EV-R12)
  - Given history_visibility joined, when a non-member queries events, then only events after a hypothetical join boundary rules allow are hidden
  - Given history_visibility world_readable, when anyone queries, then all events are returned

## federation (FE) - Server-to-server transport - X-Matrix request signing and key verification, /send transactions carrying PDUs and EDUs, per-destination send queues with retries, backfill and outlier handling.
- **FederationTransaction**: origin, pdus, edus, signatures
- **ServerKey**: server_name, key_id, verify_key, valid_until
- **SendQueue**: destination, pending_pdus, pending_edus, retry_interval
- **BackfillRequest**: room_id, from_token, limit, min_depth
- States SendQueue: idle -> sending -> retrying -> idle
- `FE-R01` Every federation request is authenticated by an X-Matrix authorization header whose signature covers the method, URI, origin, destination and canonical JSON body, verified against the origin server's published keys.
- `FE-R02` When the signature includes a destination it must equal the receiving server name, otherwise the request is rejected as unauthorized.
- `FE-R03` If a federation domain whitelist is configured, requests from origins not on the list are denied before signature checks complete.
- `FE-R04` A /send transaction batches PDUs and EDUs and the entire transaction JSON is signed as a whole by the sending server.
- `FE-R05` A received PDU is rejected when it lists more than 20 prev_events or more than 10 auth_events.
- `FE-R06` An event already known locally is ignored on redelivery unless it was previously stored as an outlier, in which case it is de-outliered and processed.
- `FE-R07` PDUs for rooms the receiving server is not a member of are dropped, except leave events that rescind an invite addressed to a local user.
- `FE-R08` When a received PDU references unknown prev events, the server requests them via backfill from the sending server, bounded by the room's minimum known depth.
- `FE-R09` A PDU that fails authorization only because dependencies cannot be fetched is kept as an outlier rather than rejected outright.
- `FE-R10` Outgoing room events are queued per destination server and packed into transactions of at most 50 PDUs plus EDUs, with reserved slots for receipts and device updates.
- `FE-R11` Failed sends to a destination retry with exponential backoff recorded per destination; destinations in backoff are skipped until their retry time.
- `FE-R12` Read receipts, presence updates, to-device messages and device list updates travel as EDUs inside the same per-destination transaction stream as PDUs.
- `FE-R13` Server signing keys are published through a well-known key endpoint and rotated over time; receivers fetch and cache the origin's keys to verify signatures.
- `FE-R14` Remote membership changes (join, invite, knock) received via federation go through the same authorization rules as local ones after any missing state is fetched.
- `FE-R15` Third-party signed invites are verified against the configured identity server before the invited membership is honored.

**Stories:**
- `FE-UC01` [P1] Receive a signed transaction with room events (FE-R01, FE-R02, FE-R04, FE-R05)
  - Given a valid X-Matrix signature from a known origin, when a /send transaction arrives, then each PDU is authenticated and processed
  - Given a signature whose destination mismatches, when the request arrives, then it is rejected 401
- `FE-UC02` [P1] Fan out a local event to all remote member servers (FE-R10, FE-R12)
  - Given a new room event, when the send queue runs, then up to 50 PDUs and pending EDUs are packed per destination transaction
- `FE-UC05` [P1] Reject a forged federation request (FE-R01, FE-R03)
  - Given a request with an invalid signature, when received, then it is rejected before any event processing
  - Given an origin outside the whitelist, when configured, then the request is denied
- `FE-UC03` [P2] Backfill missing history for a received event (FE-R08, FE-R09)
  - Given a PDU with unknown prev_events, when processed, then a backfill request is sent to the origin bounded by min_depth
  - Given dependencies still unavailable, when auth fails, then the event is stored as outlier not rejected
- `FE-UC04` [P2] Retry delivery to an unreachable server (FE-R11, FE-R10)
  - Given a failed transaction send, when backoff elapses, then the destination queue retries the pending PDUs and EDUs

## authn (AU) - Client authentication - login types, device-bound access tokens, single-use rotating refresh tokens with session expiry caps, third-party identifiers for recovery and rate limiting.
- **UserAccount**: user_id, password_hash, deactivated, suspended
- **Device**: device_id, user_id, display_name
- **AccessToken**: token, user_id, device_id, expiry
- **RefreshToken**: token_id, user_id, device_id, expiry_ts, ultimate_session_expiry_ts, has_next_access_token_been_used, has_next_refresh_token_been_refreshed
- **Session**: access_token, refresh_token, device_id, state
- **ThirdPartyId**: medium, address, user_id
- States Session: active -> refreshed -> expired | revoked
- States RefreshToken: valid -> consumed | expired
- `AU-R01` Login supports password, login token, SSO redirect, CAS, JWT bearer and application service token flows; successful login issues an access token and optionally a refresh token bound to a device.
- `AU-R02` An access token identifies a user and device and is presented in the Authorization header of client API requests.
- `AU-R03` Refreshing consumes the presented refresh token and issues a new access token plus a new refresh token in a single rotation.
- `AU-R04` A refresh token is invalid once either the issued access token or the issued refresh token has been used; reuse is rejected.
- `AU-R05` When a session has an ultimate expiry, every renewed access and refresh token lifetime is capped so no token outlives it.
- `AU-R06` Logout invalidates the device's tokens; logout of all devices revokes every session of the user.
- `AU-R07` Login and registration endpoints are rate limited per client IP and per identifier to slow brute force.
- `AU-R08` Password reset uses a token sent to a bound third-party identifier (email or phone number) and email addresses are canonicalised to lowercase before storage.
- `AU-R09` Each login may register or reuse a device; every device keeps its own token set and its own encryption keys.
- `AU-R10` Deactivating an account invalidates its tokens and prevents new logins while leaving the account's events in rooms intact.
- `AU-R11` A refresh token is signature-verified before lookup; unknown, malformed, expired or already-consumed tokens are rejected with unauthorized or forbidden errors.
- `AU-R12` Third-party identifiers are stored canonicalised and bind a user to an email or msisdn used for recovery and notifications.
- `AU-R13` Suspended accounts cannot create new sessions for room actions such as inviting, joining or knocking.

**Stories:**
- `AU-UC01` [P1] User logs in with password and gets device-bound tokens (AU-R01, AU-R02, AU-R09)
  - Given valid credentials, when the user logs in, then an access token and refresh token are issued for a device
  - Given the access token, when the user calls the API, then the request is attributed to that user and device
- `AU-UC02` [P1] Client silently renews an expiring session (AU-R03, AU-R04, AU-R05)
  - Given a valid refresh token, when the client refreshes, then a new access and refresh token pair is issued and the old refresh token is consumed
  - Given a session with ultimate expiry, when refreshing past it, then the request is rejected
- `AU-UC03` [P2] User resets password via email (AU-R08, AU-R12)
  - Given a bound email, when password reset is requested, then a token is sent to the canonicalised address
  - Given the reset token, when submitted with a new password, then credentials are updated
- `AU-UC04` [P2] User logs out of all devices (AU-R06)
  - Given an authenticated session, when logout-all is called, then every device token of the user is revoked
- `AU-UC05` [P3] Admin deactivates a compromised account (AU-R10, AU-R13)
  - Given an admin action, when the account is deactivated, then existing tokens stop working and new logins are rejected

## Non-functional
- `NF01` The canonical JSON of a single PDU is limited to 65536 bytes; oversized events are rejected before persistence.
- `NF02` Event depth is capped at the maximum 64-bit signed integer to keep ordering arithmetic safe across servers.
- `NF03` A federation transaction carries at most 50 PDUs and a bounded number of EDUs per destination.
- `NF04` Failed federation sends retry per destination with exponential backoff so one unreachable server does not block others.
- `NF05` Refresh tokens are single-use and rotated on every refresh, bounding the window of token replay.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream element-hq/synapse at commit 643ed53f314c948704aa03850a56d3d3e68b4f37 on branch develop.
- `A02` Coverage is partial and targets the room, event, federation and authentication core; media, E2EE, appservices and admin tooling are excluded.
- `A03` Power level defaults and per-room-version variations are described generically; exact numeric defaults depend on room version and configuration.

## Constraints
- **team**: Element (matrix.org) Synapse maintainers plus the Matrix contributor community
- **deadline**: na: rolling open-source releases on the develop branch with no fixed delivery deadline
- **budget_monthly**: na: self-hosted Python homeserver; cost is the server and its PostgreSQL database
- **infra_allowed**: ['single Python homeserver process (with worker processes for federation and media)', 'PostgreSQL database, SQLite for development; LISTEN/NOTIFY for multi-worker deployments', 'federation client API and well-known key endpoints over HTTPS', 'optional reverse proxy for client and federation listeners']
- **infra_forbidden**: ['multi-region active-active homeserver (one authoritative server per domain)', 'serverless deployment (long-running process with persistent state)']

## Technical plan
- **language**: Python on Twisted with Rust helper components for hot paths
- **db**: PostgreSQL for persistent state (SQLite for development), LISTEN/NOTIFY for worker coordination
- **api**: Matrix Client-Server API and Federation API over HTTP/JSON
- **events**: content-addressed event ids with canonical JSON and depth ordering
- **federation**: per-destination send queues packing PDUs and EDUs into signed transactions
- **authn**: device-bound access tokens plus rotating single-use refresh tokens
- `D01` Event ids are hashes of canonical JSON content rather than server-assigned sequences
  - because: redelivery of the same PDU deduplicates naturally and identical content maps to the same id across servers (EV-R01, FE-R06)
  - rejected: per-server sequential event ids requiring origin lookup
  - accepted_loss: event ids carry no ordering information; depth and prev_events provide it
  - revisit_when: the event model changes in ways that break hash stability
- `D02` Rejected and outlier events are persisted instead of dropped
  - because: federated rooms must converge on consistent state even when dependencies arrive late (EV-R05, EV-R06, FE-R08, FE-R09)
  - rejected: drop-and-retry model that loses rejected-event evidence
  - accepted_loss: storage grows with events that could not yet be authorized
  - revisit_when: outlier accumulation becomes a storage or latency problem
- `D03` Outgoing federation traffic uses per-destination queues with exponential backoff
  - because: one unreachable server must not delay delivery to every other destination (FE-R10, FE-R11, NF04)
  - rejected: a single global send queue shared by all destinations
  - accepted_loss: per-destination queue bookkeeping and partial-failure states
  - revisit_when: destination count makes per-destination state too expensive
- `D04` Refresh tokens are single-use rotating pairs bound to a device with an ultimate session expiry
  - because: token replay windows must stay minimal while still allowing renewal (AU-R03, AU-R04, AU-R05, NF05)
  - rejected: long-lived static refresh tokens or stateless-only sessions
  - accepted_loss: every refresh costs a database write and token rotation
  - revisit_when: token volume makes the database write path a bottleneck

## Data model
- **UserAccount**: user_id, password_hash, deactivated, suspended
  - user_id -> Device (one-to-many)
  - user_id -> AccessToken (one-to-many)
  - user_id -> RefreshToken (one-to-many)
  - user_id -> ThirdPartyId (one-to-many)
  - user_id -> Membership (one-to-many)
- **Device**: device_id, user_id, display_name
  - user_id -> UserAccount (many-to-one)
  - device_id -> AccessToken (one-to-many)
  - device_id -> RefreshToken (one-to-many)
  - device_id -> Session (one-to-one)
- **AccessToken**: token, user_id, device_id, expiry
  - user_id -> UserAccount (many-to-one)
  - device_id -> Device (many-to-one)
  - token -> Session (one-to-one)
- **RefreshToken**: token_id, user_id, device_id, expiry_ts, ultimate_session_expiry_ts, has_next_access_token_been_used, has_next_refresh_token_been_refreshed
  - user_id -> UserAccount (many-to-one)
  - device_id -> Device (many-to-one)
  - token_id -> Session (one-to-one)
- **Session**: access_token, refresh_token, device_id, state
  - device_id -> Device (many-to-one)
  - access_token -> AccessToken (many-to-one)
  - refresh_token -> RefreshToken (many-to-one)
- **ThirdPartyId**: medium, address, user_id
  - user_id -> UserAccount (many-to-one)
- **Event**: event_id, room_id, sender, type, state_key, depth, content, auth_events, prev_events, signatures, rejected_reason, outlier
  - room_id -> Room (many-to-one)
  - sender -> UserAccount (many-to-one)
  - room_id -> StateSnapshot (many-to-one)
  - event_id -> RedactionEvent (one-to-one)
- **StateSnapshot**: room_id, state_map, depth
  - room_id -> Room (many-to-one)
  - room_id -> Event (one-to-many)
- **RedactionEvent**: event_id, redacts, content
  - redacts -> Event (many-to-one)
- **FederationTransaction**: origin, pdus, edus, signatures
  - origin -> ServerKey (many-to-one)
- **ServerKey**: server_name, key_id, verify_key, valid_until
  - destination -> SendQueue (one-to-many)
  - origin -> FederationTransaction (one-to-many)
- **SendQueue**: destination, pending_pdus, pending_edus, retry_interval
  - destination -> ServerKey (many-to-one)
  - destination -> FederationTransaction (one-to-many)
- **BackfillRequest**: room_id, from_token, limit, min_depth
  - room_id -> Room (many-to-one)
- **Room**: room_id, creator, version, join_rule, unfederatable
  - creator -> UserAccount (many-to-one)
  - room_id -> Event (one-to-many)
  - room_id -> Membership (one-to-many)
  - room_id -> StateSnapshot (one-to-one)
  - room_id -> PowerLevelState (one-to-one)
  - room_id -> JoinRuleState (one-to-one)
- **Membership**: user_id, membership, power_level, event_id
  - user_id -> UserAccount (many-to-one)
  - room_id -> Room (many-to-one)
  - event_id -> Event (many-to-one)
- **PowerLevelState**: users_default, events_default, invite, kick, ban, redact
  - room_id -> Room (many-to-one)
- **JoinRuleState**: join_rule, allow
  - room_id -> Room (many-to-one)

## Contracts
- Contract `client-server-api` [http] events -> Matrix clients (EV-R01, EV-R02, EV-R03, EV-R08, EV-R12, EV-R13, RM-R06, RM-R12)
  - idempotency: send requests carry content-derived event_ids so retries are deduplicated; reads are safe to repeat (EV-R01, EV-R13)
- Contract `login-and-tokens` [http] authn -> Matrix clients (AU-R01, AU-R02, AU-R03, AU-R04, AU-R05, AU-R07, AU-R11)
  - idempotency: refresh consumes the presented token once and issues a rotated pair; replayed refresh tokens are rejected (AU-R03, AU-R04, AU-R11)
- Contract `federation-send-queue` [queue] federation -> remote homeservers (FE-R04, FE-R06, FE-R10, FE-R11, FE-R12)
  - idempotency: transactions are signed whole and capped at 50 PDUs plus EDUs; redelivered PDUs are ignored once known (FE-R04, FE-R06, FE-R10, NF03)
  - on_failure: failed sends retry per destination with exponential backoff; unreachable destinations are skipped until their retry time (FE-R11, NF04)
- Contract `federation-receive` [http] remote homeservers -> federation (FE-R01, FE-R02, FE-R03, FE-R05, FE-R07, FE-R14)
  - idempotency: each received PDU is re-authorized independently and known events are ignored unless they de-outlier stored events (FE-R01, FE-R06)
- Contract `federation-backfill` [http] federation -> remote homeservers (FE-R08, EV-R06, EV-R13)
  - idempotency: backfill requests are bounded by room minimum known depth and the requested limit; re-requests converge on the same events (FE-R08)

---
Gate status: OK
