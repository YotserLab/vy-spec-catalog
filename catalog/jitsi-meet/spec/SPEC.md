# Spec (generated; do not edit)

**Web conferencing client and its Prosody/XMPP server plugins that create rooms, authenticate participants, enforce roles and provide in-meeting moderation.**  (size L)

**Users:** participant: Person joining a conference, either as anonymous guest or JWT-authenticated user; moderator: Participant granted owner affiliation who manages roles, media and lobby inside a conference; backend_service: Trusted internal service calling authenticated server-to-server endpoints (end meeting, kick, room info); visitor_node: Secondary Prosody node mirroring occupants of the main conference for scale

**Scope:** conference lifecycle on the MUC layer, occupant caps, passwords, display names, end-meeting and breakout rooms; participant roles, affiliation grants, kicking, per-media muting and display-name privacy; anonymous and JWT authentication, token claims to roles and room access, system tokens for admin endpoints; members-only lobby with admit/deny, per-media-type AV moderation whitelists, and server-side chat moderation, correction and retraction

**Out of scope:** lib-jitsi-meet WebRTC stack, JVB media forwarding and jicofo conference focus internals; JaaS/SaaS billing, salesforce and calendar integrations; recording infrastructure (Jibri) orchestration details beyond participant-facing commands; E2EE implementation, noise suppression and virtual background processing; mobile native apps and React Native specific features; whiteboard, polls, transcription and other in-meeting apps detail

## conference (CN) - Conference lifecycle in the XMPP MUC layer - room creation on first join, occupant join/leave, display names, occupant caps, passwords, meeting termination, breakout rooms and join rate limiting.
- **Conference**: room_jid, name, created_by, max_occupants, password_protected, state
- **Occupant**: nick, real_jid, role, affiliation, display_name
- **BreakoutRoom**: name, occupants, main_room
- States Conference: none -> active -> ended | destroyed
- States Occupant: none -> joined -> left | kicked
- `CN-R01` A conference is a MUC room addressed as name@conference.domain that exists while at least one occupant is present and is destroyed after the last occupant leaves plus a short TTL.
- `CN-R02` The first occupant to join creates the room configuration; later occupants join the existing room.
- `CN-R03` Occupants must provide a display name; joins without one are rejected when the display-name check is enabled.
- `CN-R04` Anonymous participants authenticate with randomly generated guest JIDs and can resume a previous session by its JID.
- `CN-R05` The number of occupants is capped by a per-room max_occupants value or the global default; excess joins are rejected as service-unavailable.
- `CN-R06` JIDs or domains on the configured whitelist bypass the occupant-count check.
- `CN-R07` When a room password is set, joining requires the correct passcode, and a dedicated endpoint lets trusted services validate a passcode for a room.
- `CN-R08` A moderator or trusted backend service can end the meeting for all occupants through an authenticated server-to-server endpoint.
- `CN-R09` Ending with silent-reconnect destroys the room with an alternate-venue JID so clients reconnect silently instead of showing a meeting-ended screen.
- `CN-R10` Breakout rooms are separate MUC rooms created and managed by moderators; occupants are moved between the main room and breakout rooms and room rosters are broadcast periodically.
- `CN-R11` A breakout room closes a few seconds after its last occupant leaves.
- `CN-R12` Join and leave presence is rate limited per room with token buckets (defaults about 3 joins and 5 leaves per second) and bounded FIFO queues to prevent presence storms.
- `CN-R13` A backend service can remove a participant by occupant id or by SIP phone number through an authenticated endpoint.
- `CN-R14` Healthcheck rooms and the focus component nick are exempt from lobby and occupant-limit checks.
- `CN-R15` Guest display names stored in chat history are annotated with their source so late joiners can distinguish token users from guests.

**Stories:**
- `CN-UC01` [P1] First participant creates the conference and others join (CN-R01, CN-R02, CN-R03)
  - Given an empty deployment, when the first user joins a room name, then the MUC room is created and the user becomes an occupant
  - Given display-name check enabled, when a user joins without a name, then the join is rejected
- `CN-UC02` [P1] Room reaches occupant cap (CN-R05, CN-R06)
  - Given a room at max occupants, when another user joins, then the join is rejected service-unavailable
  - Given a whitelisted domain, when its user joins a full room, then the cap is bypassed
- `CN-UC03` [P1] Moderator ends the meeting for everyone (CN-R08, CN-R09)
  - Given a valid system token, when end-meeting is called, then the room is destroyed and clients show meeting ended or silently reconnect
  - Given an invalid or missing token, when end-meeting is called, then it is rejected
- `CN-UC04` [P2] Moderator splits participants into breakout rooms (CN-R10, CN-R11)
  - Given a moderator, when they create a breakout room and move occupants, then occupants join the breakout MUC and the main room broadcasts updates
  - Given the last occupant leaves a breakout room, when the TTL elapses, then the room is destroyed
- `CN-UC05` [P2] Join storm is throttled (CN-R12)
  - Given joins arriving faster than the bucket allows, when the queue fills, then excess joins are delayed in FIFO order rather than rejected

## participants (PT) - Participant roles and permissions inside a conference - MUC affiliation to moderator role mapping, granting and revoking roles, kicking, muting media and display-name privacy.
- **ParticipantRole**: occupant_jid, affiliation, role, features
- **MediaState**: participant, audio_muted, video_muted, desktop_muted
- States ParticipantRole: member -> moderator -> member
- `PT-R01` MUC owner affiliation maps to the moderator role; token claims with affiliation owner, moderator or teacher, or moderator true, grant owner affiliation automatically on join.
- `PT-R02` Other authenticated token users receive member affiliation; anonymous guests receive no affiliation.
- `PT-R03` Granting or revoking affiliation is restricted to actors with sufficient MUC affiliation; only owners can grant owner.
- `PT-R04` A moderator can grant moderator status to another participant; the change is broadcast through presence so all clients update roles.
- `PT-R05` A moderator can kick an occupant, removing them from the room roster; the action is also available to trusted backend services by occupant id or SIP number.
- `PT-R06` Moderators can mute or unmute a participant's audio, video or desktop-share media independently per media type.
- `PT-R07` When affiliation changes, affected sessions receive refreshed permissions and features so their allowed actions update without rejoining.
- `PT-R08` When the hide-display-name option is enabled, display names are filtered from presence sent to non-moderator occupants.
- `PT-R09` Chat messages carry an annotated display name in history so late joiners see who authored each message even after renames.
- `PT-R10` Visitor node occupants mirror main-room participants; role and moderation state stays consistent across the mirrored nodes.

**Stories:**
- `PT-UC01` [P1] JWT moderator joins and gets moderator powers automatically (PT-R01, PT-R02)
  - Given a token with moderator claim, when the user joins, then they get owner affiliation and moderator role
  - Given a token without moderator claims, when the user joins, then they get member affiliation
- `PT-UC02` [P1] Moderator grants moderator rights to a participant (PT-R04, PT-R03)
  - Given a moderator in the room, when they grant moderator to a participant, then presence broadcasts the new affiliation and the participant gains moderator powers
  - Given a non-moderator, when they try to grant, then the affiliation change is denied
- `PT-UC03` [P1] Moderator removes a disruptive participant (PT-R05, PT-R06)
  - Given a moderator, when they kick a participant, then the occupant leaves and can only return by joining again
  - Given a moderator, when they mute a participant's video, then that media type is blocked while audio continues
- `PT-UC04` [P2] Affiliation change refreshes permissions live (PT-R07)
  - Given an owner grants affiliation to a member, when the change is processed, then the member's session gets updated features without reconnecting

## authn (AU) - Authentication for conference access - anonymous guest identities with session resumption, JWT verification via shared secret or ASAP key server, token claims mapped to roles and room access, and separate system tokens for admin endpoints.
- **AuthToken**: jwt, issuer, audience, expires_at
- **Session**: jid, auth_method, claims, resumed
- **SystemToken**: key_pair, scope, room_binding
- States Session: unauthenticated -> authenticated -> resumed | expired
- `AU-R01` Two authentication methods exist: anonymous guest login with a randomly generated JID, and token login with a JWT.
- `AU-R02` A JWT is verified against the configured app secret or against ASAP public keys fetched from a key server or cache URL; accepted issuers and audiences are configurable lists.
- `AU-R03` Token context.user supplies the display name, avatar and feature flags used for the session.
- `AU-R04` Token context.user affiliation or moderator claims map to MUC owner affiliation and moderator role; other authenticated users get member affiliation.
- `AU-R05` The token room claim must match the target room; claims may be a tenant or base domain, a room name or a wildcard, and regex claims are allowed with bounded pattern length.
- `AU-R06` The token sub claim is checked against the expected tenant domain; a mismatch is flagged and denies the join only when the room disallows unauthenticated access.
- `AU-R07` Admin endpoints such as end-meeting and kick-participant require a system token signed with a dedicated key pair, so user login tokens are not accepted.
- `AU-R08` Anonymous sessions can resume by presenting their previous JID, since the generated username is random.
- `AU-R09` Malformed or unverifiable tokens are rejected before any claim checks; verification failures are counted by metric.
- `AU-R10` When a hibernating session resumes, the JWT-derived authorization state is refreshed from the resuming connection.
- `AU-R11` Feature flags in the token context can grant capabilities such as lobby bypass without a moderator present.

**Stories:**
- `AU-UC01` [P1] Guest joins without an account (AU-R01, AU-R04, AU-R08)
  - Given anonymous auth enabled, when a user joins without credentials, then a random guest JID is issued and the user becomes a participant
  - Given a returning guest, when they resume with their previous JID, then the session continues
- `AU-UC02` [P1] Moderator joins with a JWT (AU-R02, AU-R03, AU-R04)
  - Given a valid JWT with moderator claims, when the user joins, then they authenticate and receive moderator role and token features
  - Given an expired or bad-signature token, when the user tries to join, then authentication fails
- `AU-UC03` [P1] Token restricts access to a specific room (AU-R05, AU-R06)
  - Given a token whose room claim does not match the room, when the user joins, then the join is denied
  - Given a regex room claim, when it matches the pattern, then the join proceeds
- `AU-UC04` [P2] Backend service calls admin endpoint (AU-R07)
  - Given a valid system token, when the service calls end-meeting, then the request is authorized for any room
  - Given a regular user JWT on the admin endpoint, when called, then it is rejected

## moderation (MD) - In-conference moderation controls - members-only lobby with admit/deny, per-media-type audio/video moderation whitelists, and server-side chat message moderation, correction and retraction.
- **LobbyRoom**: room_jid, paired_main_room, state
- **LobbyRequest**: occupant_jid, display_name, state
- **AvWhitelist**: media_type, moderator_jids, approved_jids, start_muted
- States LobbyRequest: waiting -> admitted | denied
- States AvWhitelist: disabled -> enabled -> disabled
- `MD-R01` When a moderator sets the room to members-only, a paired persistent lobby room is created on the configured lobby component.
- `MD-R02` Non-member join attempts while the lobby is enabled are rejected with a reference to the lobby room; whitelisted JIDs or domains and the correct room password bypass the lobby.
- `MD-R03` Joins without a display name are rejected when the display-name requirement is enabled.
- `MD-R04` Participants inside the lobby room can only see and message the moderators, not each other.
- `MD-R05` A moderator admits a lobby participant by inviting them into the main room or denies them by kicking; each decision broadcasts a lobby notification to the main room.
- `MD-R06` AV moderation is toggled per media type (audio, video, desktop) by a moderator; enabling seeds the whitelist with all current moderators and forces new publications of that media type to start muted.
- `MD-R07` Only whitelisted occupants may unmute a moderated media type; approving a participant adds their JID to the whitelist and notifies them.
- `MD-R08` Disabling AV moderation clears the whitelist and restores the media type's previous start-muted value.
- `MD-R09` Chat message moderation is honored only from occupants with the moderator role; the target history entry is replaced by a tombstone and its stored corrections are dropped.
- `MD-R10` A participant may retract only their own message; the history entry is removed outright and the retraction stanza itself is not stored.
- `MD-R11` Message corrections are honored only for messages authored by the same occupant that have not been moderated; corrections to missing history are relayed but not stored.
- `MD-R12` Rooms advertise whether server-side message moderation is enabled so clients only offer moderate, edit and retract actions the server will enforce.
- `MD-R13` Moderation, retraction and correction requests are enforced server-side in the room history and forwarded to visitor nodes, which mirror the same rules.

**Stories:**
- `MD-UC01` [P1] Moderator enables lobby and admits a waiting participant (MD-R01, MD-R02, MD-R05)
  - Given a members-only room, when a non-member joins, then they are redirected to the lobby room
  - Given a waiting participant, when a moderator invites them, then they join the main room and a lobby-access-granted notification is broadcast
- `MD-UC02` [P1] Moderator enables audio moderation for a noisy participant (MD-R06, MD-R07, MD-R08)
  - Given AV moderation enabled for audio, when a non-whitelisted participant unmutes, then they stay muted until approved
  - Given a moderator approves the participant, when notified, then the participant may unmute audio
- `MD-UC03` [P2] Moderator retracts a spam message (MD-R09, MD-R12)
  - Given a moderator-role occupant, when they moderate a message, then the history entry becomes a tombstone and late joiners never see the original text
  - Given a non-moderator, when they try to moderate, then the request is dropped
- `MD-UC04` [P2] Author retracts their own message (MD-R10, MD-R11)
  - Given a message author, when they retract it, then the history entry is removed and other occupants receive the retraction
  - Given a correction for a moderated message, when submitted, then it is dropped

## Non-functional
- `NF01` Join and leave presence per room is token-bucket rate limited (defaults 3 and 5 per second) with bounded queues of 1000 entries.
- `NF02` Breakout room rosters are broadcast to clients at most every 0.3 seconds to avoid flooding.
- `NF03` JWT room regex claims are limited to patterns of at most 128 characters with a single wildcard.
- `NF04` Admin endpoints are reachable only on internal network paths and are never exposed through the public web server.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream jitsi/jitsi-meet at commit 091e882c8899cff51207d3dbef5eac38c5a35dc6 on branch master.
- `A02` Coverage is partial and focuses on the web client plus the bundled Prosody plugins that implement conference, auth and moderation rules.
- `A03` Exact option defaults (rate limits, TTLs) are deployment-configurable; the values cited are the code defaults.

## Constraints
- **team**: 8x8 / jitsi open-source community (jitsi-meet web app plus bundled Prosody plugins)
- **deadline**: na: continuously developed upstream project on the master branch
- **budget_monthly**: na: open-source project without a hosting or infrastructure budget
- **infra_allowed**: ['prosody_xmpp_server', 'jitsi_videobridge', 'jicofo_focus', 'nginx_or_caddy_web_server', 'coturn_turn_server', 'docker_or_kubernetes_deployment']
- **infra_forbidden**: ['client_only_without_media_bridge', 'managed_saas_dependency', 'ephemeral_serverless_signaling']

## Technical plan
- **client**: React/TypeScript web app (lib-jitsi-meet) joining conferences over WebRTC
- **signaling**: Prosody XMPP server with bundled Lua plugins (MUC rooms, lobby, auth, moderation)
- **focus**: Jicofo conference focus component selecting media paths and tracking conferences
- **media**: Jitsi Videobridge (JVB) forwarding WebRTC media over the Colibri protocol
- **web**: nginx/Caddy terminating TLS and proxying HTTP components to Prosody
- **nat**: coturn TURN/STUN relay for restrictive networks
- **auth**: Anonymous JID login or JWT verified against the app secret or ASAP public keys
- `D01` XMPP/MUC as the signaling backbone instead of a custom WebSocket protocol.
  - because: MUC provides rooms, presence, roles and affiliation primitives that the spec maps directly to conferences and participants (CN-R01, PT-R01).
  - rejected: A bespoke signaling server speaking a custom room protocol.
  - accepted_loss: Presence semantics and stanza overhead constrain signaling efficiency.
  - revisit_when: A lighter-weight protocol is needed for constrained clients or edge deployments.
- `D02` Server-side enforcement of lobby admission, AV moderation and chat moderation inside Prosody plugins.
  - because: Clients cannot be trusted to enforce membership or media rules; admin endpoints stay on internal paths (NF04, MD-R13).
  - rejected: Client-only enforcement of lobby and moderation rules.
  - accepted_loss: Moderation logic is split across several Lua plugins rather than one service.
  - revisit_when: A unified moderation service replaces the per-plugin stanza handlers.
- `D03` A dedicated ASAP key pair for admin endpoints, separate from user login JWTs.
  - because: User tokens must never authorize privileged calls such as end-meeting or kick (AU-R07); constraints.infra_forbidden excludes managed SaaS dependencies, so keys are operator-managed.
  - rejected: Reusing participant JWTs for administrative endpoints.
  - accepted_loss: Operators manage two key sets and cannot bind admin tokens to a room.
  - revisit_when: A single scoped-token model with audience separation is adopted upstream.

## Data model
- **AuthToken**: jwt, issuer, audience, expires_at
- **Session**: jid, auth_method, claims, resumed
  - jid -> Occupant (one-to-one)
- **SystemToken**: key_pair, scope, room_binding
- **Conference**: room_jid, name, created_by, max_occupants, password_protected, state
  - occupants -> Occupant (one-to-many)
  - breakout_rooms -> BreakoutRoom (one-to-many)
  - lobby_room -> LobbyRoom (one-to-one)
- **Occupant**: nick, real_jid, role, affiliation, display_name
  - occupant_jid -> ParticipantRole (one-to-one)
  - media_states -> MediaState (one-to-many)
- **BreakoutRoom**: name, occupants, main_room
  - main_room -> Conference (many-to-one)
- **LobbyRoom**: room_jid, paired_main_room, state
  - paired_main_room -> Conference (one-to-one)
  - requests -> LobbyRequest (one-to-many)
- **LobbyRequest**: occupant_jid, display_name, state
  - lobby_room -> LobbyRoom (many-to-one)
- **AvWhitelist**: media_type, moderator_jids, approved_jids, start_muted
  - room -> Conference (many-to-one)
- **ParticipantRole**: occupant_jid, affiliation, role, features
  - occupant_jid -> Occupant (many-to-one)
- **MediaState**: participant, audio_muted, video_muted, desktop_muted
  - participant -> ParticipantRole (many-to-one)

## Contracts
- Contract `muc_signaling` [event] conference -> participants -> moderation (CN-R01, CN-R02, CN-R05, CN-R06, CN-R12, PT-R02, PT-R10)
  - idempotency: Join/leave presence is token-bucket rate limited per room with bounded queues so bursts do not flood state (CN-R12, NF01).
  - on_failure: Excess joins are rejected and presence updates beyond the queue bounds are deferred or dropped rather than blocking the room (CN-R12).
- Contract `jwt_login` [http] authn -> conference -> participants (AU-R01, AU-R02, AU-R03, AU-R04, AU-R05, AU-R06, AU-R08, AU-R10, AU-R11)
  - idempotency: The same JWT yields the same session claims; malformed or unverifiable tokens are rejected before claim checks (AU-R02, AU-R09).
  - on_failure: na: synchronous token verification; failures reject the join, they do not retry.
- Contract `admin_endpoints` [http] conference -> Trusted backend services (jicofo, JaaS) (AU-R07, CN-R08, CN-R09, CN-R13)
  - idempotency: System tokens authorize each admin call independently and are intentionally not bound to a room (AU-R07).
  - on_failure: na: synchronous authenticated calls; unauthorized or malformed requests are rejected.
- Contract `lobby_admission` [event] moderation -> conference -> participants (MD-R01, MD-R02, MD-R04, MD-R05)
  - idempotency: Each lobby admit or deny decision is applied once to the occupant state and recorded on the LobbyRequest (MD-R05).
  - on_failure: Denied join attempts are redirected to the lobby room; non-member joins are rejected with a reference to it (MD-R02, MD-R05).
- Contract `av_moderation` [event] moderation -> participants (MD-R06, MD-R07, MD-R08, PT-R06)
  - idempotency: Whitelists are seeded once when moderation is enabled per media type; re-approving an occupant is a no-op (MD-R06, MD-R07).
  - on_failure: Disabling moderation clears the whitelist and restores the previous start-muted value, so no participant stays stuck muted (MD-R08).
- Contract `chat_moderation` [event] moderation -> participants -> conference (MD-R09, MD-R10, MD-R11, MD-R12, MD-R13, PT-R09)
  - idempotency: Moderation, retraction and correction are honored only from the moderator role or the message author and mutate the stored history entry (MD-R09, MD-R10, MD-R11).
  - on_failure: Requests from non-privileged occupants are ignored; the history entry remains unchanged (MD-R09, MD-R12, MD-R13).

---
Gate status: OK
