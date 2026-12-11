# Spec (generated; do not edit)

**Open-source real-time messaging server where users own topics (direct chats, groups, channels, self notes), negotiate per-user access modes and exchange sequenced messages with presence and push.**  (size L)

**Users:** user: Registered account with a numeric uid who owns a me topic, contacts and topic subscriptions; anonymous_user: Light-authenticated session (LevelAnon) with restricted default access to topics; root_user: Superuser authenticated at LevelRoot who can access the sys topic and administrative functions; device: Push-capable client device registered on the user for offline notifications; plugin: External RPC plugin service invoked on message, topic and subscription lifecycle events

**Scope:** user accounts with multiple auth records (basic password, anonymous, code, token, REST), auth levels (none, anon, auth, root), unique tags and registered push devices; topic categories (me, fnd, p2p, grp, chn, sys, slf) with create/load lifecycle, suspension, deletion and per-topic sequential ids; subscription access negotiation with want/given bitmask modes (join, read, write, presence, approve, share, delete, owner), invites, approvals and bans; message publishing, broadcast with seq ids, attachments, no-echo, read/recv/delete markers and unread counts; presence and contact notifications through the me topic, including incognito mode and last-seen data; file uploads with lifecycle states and pluggable media backends; client sessions over websocket, long polling and gRPC, multiplexing, API keys and push delivery; sys topic for root users and plugin RPC hooks

**Out of scope:** client applications (web/desktop/mobile) and the Tinode protocol wire format details beyond packet semantics; database schema specifics per backend (postgres, mysql, mongodb, rethinkdb) and cluster internals; push provider credentials (FCM, APNs, tnpg) and their delivery guarantees; WebRTC call media handling (signaling only is described); draft content editing and preview formatting details

## accounts (ACC) - User accounts with pluggable auth records and levels, unique tags, push devices and suspend/delete lifecycle.
- **User**: uid, state, access_default, public, trusted, tags, devices, last_seen
- **AuthRecord**: uid, auth_level, method, login, secret_hash, expires_at
- **DeviceDef**: device_id, platform, last_seen, lang
- States User: ok -> suspended -> ok | deleted
- `ACC-R01` A user is identified by a server-issued numeric uid; the user record stores default access modes, public and trusted profile data, tags and registered devices.
- `ACC-R02` Authentication is delegated to named authenticators (basic, anonymous, code, token, REST) each producing an auth level (none, anon, auth, root) and optionally an expiry time.
- `ACC-R03` Basic auth stores bcrypt password hashes keyed by a login name that must match the login pattern and length limits; passwords must meet the configured minimum length.
- `ACC-R04` Anonymous authentication creates or reuses a light-authenticated record at LevelAnon with restricted access compared to LevelAuth.
- `ACC-R05` Auth records may carry an expiration timestamp; expired records fail authentication.
- `ACC-R06` Unique indexed tags (for example email or phone) allow finding a user by tag; immutable tag namespaces are configured server-side.
- `ACC-R07` Each user can register multiple push devices with platform, language and last-seen metadata used for offline notifications.
- `ACC-R08` A suspended user cannot authenticate new privileged actions and cannot be invited to topics; existing sessions keep their cached state until refreshed.
- `ACC-R09` Deleting a user removes or suspends all topics they belong to or own and removes their subscriptions across topics.
- `ACC-R10` The me topic (usrXXX) stores the user's own record - public/trusted profile, contacts and last-seen data.
- `ACC-R11` Default access for P2P topics is configurable per user so new direct chats start with chosen permissions for auth and anonymous peers.

**Stories:**
- `ACC-UC01` [P1] User registers with login and password (ACC-R02, ACC-R03, ACC-R06)
  - Given a new login and password meeting policy, when the user authenticates with basic auth, then an auth record is stored and the user can open sessions at LevelAuth
  - Given a login violating the pattern or a short password, when registration is attempted, then the request fails with a policy error
- `ACC-UC02` [P1] User logs in with an existing credential (ACC-R02, ACC-R05, ACC-R08)
  - Given a valid non-expired auth record, when the user authenticates, then the session gets the record's auth level
  - Given a suspended user, when they try to be invited to a topic, then the invite is denied
- `ACC-UC03` [P2] User registers a push device (ACC-R07)
  - Given an authenticated user, when a device registers with platform and token, then it is stored for push delivery

## topics (TOP) - Topic categories, naming scheme, lifecycle (create, load, suspend, delete) and per-topic sequential message ids.
- **Topic**: name, category, state, owner, seq_id, del_id, sub_count, access_auth, access_anon, public, trusted, aux
- **Subscription**: user, topic, mode_want, mode_given, del_id, read_seq_id, recv_seq_id
- `TOP-R01` Topic names encode their category by prefix - usr (me), fnd (find), p2p (direct), grp/chn (group/channel), sys (system) and slf (self notes) - and the name is the primary key.
- `TOP-R02` A topic is created lazily on first join; the server assigns an owner for group topics and a monotonically increasing SeqId for messages.
- `TOP-R03` P2P topics are named p2p<lowerUid><higherUid> and are shared by exactly two users; either participant sees the other user's id as the topic name.
- `TOP-R04` Group topics (grp) support a subscriber cap (default 256); exceeding it rejects new subscriptions with a policy error.
- `TOP-R05` Channel topics (chn) are read-only views into a group - channel readers get fixed read/join/presence access and cannot be promoted to subscribers.
- `TOP-R06` Each subscription records per-user DelId, ReadSeqId and RecvSeqId markers used for unread counts and catch-up.
- `TOP-R07` Deleting a group topic is allowed only for the topic owner; deleting me/fnd/slf topics is allowed only for the owning user and deleting a P2P topic requires being one of its two participants.
- `TOP-R08` A suspended or deleted user causes their associated topics to be removed or suspended; when both P2P participants are deleted the P2P topic is suspended.
- `TOP-R09` Topic metadata (desc, sub, tags, cred, aux) is updated via meta set and announced to plugins and subscribers.
- `TOP-R10` Topics can be paused (rejecting messages) or marked read-only (suspended) at runtime; deleted topics cannot be revived.
- `TOP-R11` Public and trusted fields hold user-controlled profile data visible per subscription rules; trusted is never settable through the fnd topic.

**Stories:**
- `TOP-UC01` [P1] Two users start a direct chat (TOP-R01, TOP-R02, TOP-R03)
  - Given two users, when the first opens the p2p topic, then the topic and both subscriptions are created with default access modes
  - Given the topic exists, when the second user joins, then they attach to the same topic and see each other's messages
- `TOP-UC02` [P1] Owner deletes a group topic (TOP-R07, TOP-R10)
  - Given a group topic owned by a user, when the owner deletes it, then the topic is marked deleted and removed from live topics
  - Given a non-owner member, when they try to delete the topic, then the request is denied
- `TOP-UC03` [P2] Subscriber count cap protects group topics (TOP-R04)
  - Given a group topic at the subscriber cap, when a new user subscribes, then the request fails with a policy error

## access (ACS) - Subscription access negotiation between want and given bitmask modes, invites, approvals, bans and ownership rules.
- **AccessMode**: join, read, write, presence, approve, share, delete, owner
- **SubscriptionGrant**: user, mode_want, mode_given
- States SubscriptionGrant: invited -> active -> banned | revoked
- `ACS-R01` Effective permission is the bitwise intersection of the user's wanted mode and the granted mode; a user can never act beyond what both sides allow.
- `ACS-R02` Subscribing requires the granted mode to include Join; if the grant lacks Join the subscription is rejected with a permission error.
- `ACS-R03` New subscribers to group topics receive the topic's default access for their auth level; the wanted mode defaults to the same value unless explicitly requested.
- `ACS-R04` In P2P topics each participant sets the other's granted mode; the granted mode is clamped to the P2P bitmask and always retains Approve.
- `ACS-R05` Only a sharer (Share bit in effective mode) can invite another user; only an admin (Owner+Approve) can set an explicit non-default granted mode.
- `ACS-R06` Only the topic owner can transfer ownership; granting Owner to a non-owner is rejected and the owner cannot be banned or stripped of ownership.
- `ACS-R07` Approving or declining access uses the same subscription flow; a re-invite resends the invite without changing modes, while a mode change updates the stored grant.
- `ACS-R08` Removing Join from a user's granted mode bans them - the user is evicted from the topic and cannot resubscribe while the ban stands.
- `ACS-R09` Re-subscribing after deletion restores the previously granted mode, preventing invite spam from resetting permissions; wanted mode is restored from the prior subscription.
- `ACS-R10` The sys topic is restricted to root-level users and grants fixed system access modes.
- `ACS-R11` Group topics broadcast the union of all subscribers' wanted and granted modes so clients can compute effective permissions.
- `ACS-R12` Channel readers hold immutable read-only grants; access requests targeting channel promotion are rejected.

**Stories:**
- `ACS-UC01` [P1] User subscribes to a public group topic (ACS-R01, ACS-R02, ACS-R03)
  - Given a group topic with default auth access, when a user subscribes without explicit modes, then the subscription is stored and the user can read and write per the intersection
  - Given a grant without Join, when the user subscribes, then the request is denied
- `ACS-UC02` [P1] Member invites a contact into a private group (ACS-R05, ACS-R06, ACS-R08)
  - Given a member with Share permission, when they invite another user, then a pending subscription is created and the invitee is notified
  - Given a plain member without Share, when they try to invite, then the request is denied
- `ACS-UC03` [P2] Owner transfers ownership of a group (ACS-R06)
  - Given the topic owner, when they grant Owner to another member, then ownership transfers
  - Given a non-owner approver, when they try to grant Owner, then the request is denied
- `ACS-UC04` [P2] Approver bans a disruptive member (ACS-R08, ACS-R09)
  - Given an approver, when they remove Join from a member's grant, then the member is evicted and cannot resubscribe
  - Given a banned user, when they try to resubscribe, then the ban is restored from the prior grant

## messaging (MSG) - Message publishing, sequenced broadcast, attachments, read/receive/delete markers and unread counts across topic subscribers.
- **Message**: seq_id, topic, from, head, content, created_at, attachments
- **PerUserMarkers**: del_id, read_seq_id, recv_seq_id
- `MSG-R01` A user may publish to a topic only when the effective mode includes Write; violations are rejected with a permission error.
- `MSG-R02` Published content is saved with a server-assigned SeqId (lastID+1) and broadcast to all subscriber sessions as a data message with head and content.
- `MSG-R03` Notes produce info messages that update read/recv markers without counting as regular content; read and recv seq markers advance monotonically per subscriber.
- `MSG-R04` A sender's own read/recv markers advance to the new SeqId so their own message is not counted unread; other subscribers keep their markers until they fetch or receive.
- `MSG-R05` The noEcho flag suppresses delivery back to the sender's session while still broadcasting to others.
- `MSG-R06` Messages may carry attachments referencing previously uploaded files; attachment ids are stored with the message.
- `MSG-R07` Message deletion requires the Delete bit in the effective mode and deletes by seq ranges; deleted ranges are tracked in per-user DelId and topic DelId.
- `MSG-R08` Unread counts are computed per subscriber from read marker to topic lastID minus deleted ranges; counts update when access modes change reader status.
- `MSG-R09` Suspended or deleted topics reject new messages; paused topics reject all traffic until resumed.
- `MSG-R10` Message content is size-limited by server configuration and head keys like 'sender' are server-controlled to prevent spoofing.
- `MSG-R11` Broadcasts notify plugins on create and update events for message lifecycle hooks.

**Stories:**
- `MSG-UC01` [P1] User sends a message in a group (MSG-R01, MSG-R02, MSG-R04)
  - Given a subscriber with Write permission, when they publish content, then the message is stored with the next SeqId and broadcast to all subscribers
  - Given a subscriber without Write, when they publish, then the request is denied
- `MSG-UC02` [P1] Recipient reads messages and unread count drops (MSG-R03, MSG-R08)
  - Given unread messages in a topic, when the recipient fetches them, then their read marker advances and the unread count decreases
- `MSG-UC03` [P2] Sender publishes without echo to other devices (MSG-R05)
  - Given a user with two sessions, when they publish with noEcho, then the sending session does not receive the broadcast while the other does

## presence (PRS) - Online/offline/away presence and contact notifications delivered through the me topic, including incognito mode and last-seen tracking.
- **PresenceState**: online, offline, away, ua_update
- **ContactSubscription**: user, topic, online, enabled
- States PresenceState: offline -> online -> away -> offline
- `PRS-R01` Presence changes are published on the user's me topic and fanned out to contacts subscribed to that user's p2p topics and groups.
- `PRS-R02` Contacts receive online, offline, away and user-agent notifications only when the effective modes of both sides allow presence updates.
- `PRS-R03` A user can mark a contact relationship as not interested so presence updates are filtered per subscription.
- `PRS-R04` Incognito mode removes the Presence bit from the user's me subscription so contacts never learn the user is online and last-seen stays stale.
- `PRS-R05` Going temporarily offline (+dis) hides online status from contacts without unsubscribing; the state is kept in memory only.
- `PRS-R06` When a contact comes online, interested parties may receive a delayed presence reply; incognito users never reveal being online in replies.
- `PRS-R07` Last-seen timestamp and user agent are tracked per user and updated on activity unless incognito.
- `PRS-R08` Offline subscribers receive presence notifications when a watched user changes state, filtered by stored want/given modes.
- `PRS-R09` The fnd topic's per-session public tag controls which contacts can find the user; removing the tag hides the user from discovery.
- `PRS-R10` User-agent changes are announced to contacts as activity signals and are suppressed in incognito mode.

**Stories:**
- `PRS-UC01` [P1] Contact sees friend come online (PRS-R01, PRS-R02, PRS-R07)
  - Given two users with mutual presence permission, when one connects, then the other receives an online notification
  - Given the user goes offline, when the session closes, then contacts receive an offline notification
- `PRS-UC02` [P2] User enables incognito mode (PRS-R04, PRS-R06, PRS-R10)
  - Given incognito mode, when the user connects, then contacts do not receive online notifications and last-seen does not update
- `PRS-UC03` [P3] User hides from discovery (PRS-R09)
  - Given the fnd public tag is removed, when another user searches contacts, then the user is not found

## files (FIL) - File upload lifecycle with pluggable media backends, MIME validation, size limits and attachment references in messages.
- **FileUpload**: file_id, user, mime_type, size, location, etag, status
- States FileUpload: started -> completed | failed -> deleted
- `FIL-R01` Uploads are assigned a server file id and stored via a configured media handler (filesystem or S3-compatible); the record tracks mime type, size, location and etag.
- `FIL-R02` Upload status moves through started, completed, failed and deleted; failed uploads are cleaned up best-effort.
- `FIL-R03` MIME type is validated against an allowed list; unrecognized or disallowed types are rejected or normalized before storage.
- `FIL-R04` Messages reference uploaded files by attachment ids stored with the message head/content.
- `FIL-R05` Download requests are authorized per file ownership or message access; large file transfers stream through dedicated HTTP/gRPC endpoints.
- `FIL-R06` Deleted uploads are removed from storage by a garbage-collection routine.
- `FIL-R07` Upload and download authenticate the requester and bind the file to the owning uid.

**Stories:**
- `FIL-UC01` [P1] User uploads an image and attaches it to a message (FIL-R01, FIL-R02, FIL-R04)
  - Given an authenticated user, when they upload a file, then a file record is created and the upload completes
  - Given a completed upload, when the user sends a message with the attachment id, then recipients can fetch the file
- `FIL-UC02` [P2] Unauthorized user tries to download a private file (FIL-R05, FIL-R07)
  - Given a file owned by another user, when an unrelated user requests it, then access is denied

## sessions (SES) - Client sessions over websocket, long polling and gRPC, session multiplexing, API keys and transport-level request routing.
- **Session**: sid, uid, auth_level, transport, user_agent, topics
- `SES-R01` A session is created per client connection after authentication and carries the uid, auth level, transport type and user agent.
- `SES-R02` The same user may hold multiple concurrent sessions (devices); broadcasts reach every session of a subscriber unless noEcho or skip rules apply.
- `SES-R03` Multiplexed sessions (grp-prefixed) let one connection subscribe to many topics; per-topic messages are demultiplexed by topic name.
- `SES-R04` Transports include websocket, HTTP long polling and gRPC streaming; all converge on the same hub message loop.
- `SES-R05` API keys are HMAC-signed tokens encoding version, app id, key sequence, root flag and signature; a root-flagged key grants root privileges.
- `SES-R06` Session state (uid, auth level, subscriptions) is cached server-side; cluster nodes may share session state through the session store.
- `SES-R07` Topic subscriptions register the session in the topic's per-user table; leaving a topic unregisters the session.
- `SES-R08` The hub routes client messages to the owning topic goroutine by topic name; unknown topics are initialized on demand.
- `SES-R09` In-flight requests are tracked per session so responses correlate to the originating request id.
- `SES-R10` User-agent changes on the me topic are debounced and announced to contacts as activity.

**Stories:**
- `SES-UC01` [P1] User connects from two devices (SES-R01, SES-R02, SES-R07)
  - Given a user with two sessions, when a message arrives for their subscription, then both sessions receive the broadcast
- `SES-UC02` [P2] Service authenticates with an API key (SES-R05)
  - Given a valid signed API key, when a request arrives, then the session gets the encoded auth level including root when flagged
- `SES-UC03` [P3] Client subscribes to many topics over one connection (SES-R03, SES-R08)
  - Given a multiplexed session, when it subscribes to several topics, then messages for each topic are routed to the right subscription

## system (SYS) - System topic for root users, plugin RPC hooks, server statistics and cluster coordination.
- **SysTopic**: name, subscribers, messages
- **PluginHook**: event, topic, payload
- `SYS-R01` The sys topic is subscribable and writable only by root-level users; other users get permission denied.
- `SYS-R02` System access modes are fixed (join, read, write, presence, delete) and cannot be negotiated like normal topics.
- `SYS-R03` Plugins register RPC hooks invoked on message create/update, topic create/update/delete and subscription create/update/delete events.
- `SYS-R04` Plugin calls are best-effort and must not block the message path; failures are logged.
- `SYS-R05` Server statistics (live topics, messages, sessions) are exposed for monitoring and the stats endpoint.
- `SYS-R06` Cluster mode rehashes topic ownership across nodes; topics migrate when the ring changes.
- `SYS-R07` A cluster leader coordinates rehashing and plugin-wide state.
- `SYS-R08` Configuration (auth validators, media handler, push service, limits) is loaded at startup from a config file and immutable tags namespaces are registered then.

**Stories:**
- `SYS-UC01` [P2] Root user monitors system events on sys topic (SYS-R01, SYS-R02)
  - Given a root user, when they subscribe to sysXXX, then they receive system messages
  - Given a normal user, when they try to subscribe to sys, then access is denied
- `SYS-UC02` [P3] Plugin reacts to message events (SYS-R03, SYS-R04)
  - Given a registered plugin, when a message is created in a topic, then the plugin hook is invoked without blocking delivery

## Non-functional
- `NF01` Users are identified by a numeric uid (types.Uid); topics are named usrXXX (me), fndXXX (find), p2pXXXYYY (direct), grpXXX/chnXXX (group/channel), sysXXX and slfXXX (self notes).
- `NF02` Access modes are bitmask flags J(oin), R(ead), W(rite), P(resence), A(pprove), S(hare), D(elete), O(wner); effective permission is the intersection of want and given.
- `NF03` Every topic assigns monotonically increasing SeqId to messages and tracks per-subscriber DelId, ReadSeqId and RecvSeqId markers for read/unread state.
- `NF04` User and topic records carry ObjState values OK(0), Suspended(10), Deleted(20), Undefined(30); suspended users cannot be invited and suspended topics become read-only.
- `NF05` Message size is limited (default 512 KiB) and group topics cap subscribers (default 256); limits are server configuration.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream tinode/chat at commit fd8801cdea3f2984008b0cdf38a253060515ce04 on branch main.
- `A02` Only the Go server under server/ is extracted; chatbot, exporter, monitoring, pbx and client SDKs are out of scope.
- `A03` The Tinode protocol packet semantics (meta get/set/del, sub/unsub, pub, note, info, pres) are described at the business level, not the JSON wire format.
- `A04` Drafty rich-text content is treated as opaque message content; formatting rules are out of scope.

## Constraints
- **team**: na: upstream open-source project (tinode/chat) maintained by the Tinode team; no fixed delivery team
- **deadline**: na: no fixed delivery deadline; continuous upstream development on main
- **budget_monthly**: na: no budget; self-hosted Go server with pluggable database and media backends
- **infra_allowed**: ['go server', 'mysql', 'postgresql', 'mongodb', 'rethinkdb', 'filesystem media', 's3-compatible media', 'websocket', 'long polling', 'grpc', 'push providers fcm/apns/tnpg']
- **infra_forbidden**: []

## Technical plan
- **language**: Go server under server/ (main.go, hub.go, datamodel.go, handlers per transport)
- **transports**: websocket (hdl_websock.go), HTTP long polling (hdl_longpoll.go) and gRPC streaming (hdl_grpc.go) converging on one packet handler (SES-R04)
- **persistence**: pluggable DB adapters under server/db for mysql, postgres, mongodb and rethinkdb selected by config (SES-R06, SYS-R08)
- **media**: pluggable media handlers storing uploads on filesystem or S3-compatible backends (FIL-R01)
- **push**: push delivery service with provider credentials for FCM/APNs/tnpg, best-effort like plugins (SYS-R04)
- **routing**: hub routes client packets to the owning topic goroutine by topic name; multiplexed grp sessions share one connection (SES-R02, SES-R03, SES-R08)
- **extensibility**: RPC plugin hooks on message/topic/subscription lifecycle events, non-blocking (SYS-R03, SYS-R04)
- `D01` Each topic runs as its own goroutine with per-topic sequential SeqId, and all transports converge on the same packet handler
  - because: per-topic serialization gives free ordering of messages and markers without a distributed lock (MSG-R02, NF03, SES-R04, SES-R08)
  - rejected: a single global queue or per-message database transactions
  - accepted_loss: a hot topic serializes all its traffic through one goroutine
  - revisit_when: single-topic throughput becomes a bottleneck
- `D02` Access is negotiated as bitmask want/given modes whose effective permission is the intersection
  - because: p2p, group and channel topics need per-user permission negotiation without a role system (ACS-R01, ACS-R04, NF02)
  - rejected: fixed role lists per topic type
  - accepted_loss: every permission check must compute the intersection
  - revisit_when: permission matrices become too complex to reason about
- `D03` Persistence is behind a pluggable adapter supporting mysql, postgres, mongodb and rethinkdb
  - because: self-hosted deployments differ in datastore and the constraints allow all four (constraints.infra_allowed, SES-R06)
  - rejected: committing to a single database
  - accepted_loss: every query pattern must be implemented per adapter
  - revisit_when: an adapter falls behind on required features
- `D04` Presence rides the me topic and fnd topic as ordinary messages filtered per contact, with an incognito mode that strips the Presence bit
  - because: reusing the messaging path keeps presence consistent with subscriptions and needs no separate channel (PRS-R01, PRS-R04, TOP-R01)
  - rejected: a dedicated presence protocol or websocket channel
  - accepted_loss: presence fan-out cost grows with contact count
  - revisit_when: presence traffic dominates bandwidth

## Data model
- **User**: uid, state, access_default, public, trusted, tags, devices, last_seen
  - uid -> AuthRecord (one-to-many)
  - devices -> DeviceDef (one-to-many)
  - uid -> Topic (one-to-many)
  - uid -> Session (one-to-many)
  - uid -> PresenceState (one-to-one)
- **AuthRecord**: uid, auth_level, method, login, secret_hash, expires_at
  - uid -> User (many-to-one)
- **DeviceDef**: device_id, platform, last_seen
  - device_id -> User (many-to-one)
- **Topic**: name, category, state, owner, seq_id, del_id, sub_count, access_auth, access_anon, public, trusted, aux
  - owner -> User (many-to-one)
  - name -> Subscription (one-to-many)
  - seq_id -> Message (one-to-many)
  - access_auth -> AccessMode (many-to-many)
- **Subscription**: user, topic, mode_want, mode_given, del_id, read_seq_id
  - user -> User (many-to-one)
  - topic -> Topic (many-to-one)
  - mode_given -> AccessMode (many-to-one)
  - user -> PerUserMarkers (one-to-one)
- **SubscriptionGrant**: user, mode_want, mode_given
  - user -> User (many-to-one)
  - mode_given -> AccessMode (many-to-one)
  - user -> Subscription (one-to-one)
- **AccessMode**: join, read, write, presence, approve, share, delete, owner
  - mode_given -> Subscription (one-to-many)
  - mode_given -> SubscriptionGrant (one-to-many)
- **Message**: seq_id, topic, from, head, content, created_at, attachments
  - topic -> Topic (many-to-one)
  - from -> User (many-to-one)
  - attachments -> FileUpload (many-to-many)
  - seq_id -> PerUserMarkers (one-to-many)
- **PerUserMarkers**: del_id, read_seq_id, recv_seq_id
  - user -> Subscription (many-to-one)
  - seq_id -> Message (many-to-one)
- **FileUpload**: file_id, user, mime_type, size, location, etag, status
  - user -> User (many-to-one)
  - attachments -> Message (many-to-many)
- **PresenceState**: online, offline, away, ua_update
  - uid -> User (many-to-one)
  - user -> ContactSubscription (one-to-many)
- **ContactSubscription**: user, topic, online, enabled
  - user -> User (many-to-one)
  - topic -> Topic (many-to-one)
- **Session**: sid, uid, auth_level, transport, user_agent, topics
  - uid -> User (many-to-one)
  - topics -> Topic (many-to-many)
- **SysTopic**: name, subscribers, messages
  - name -> PluginHook (one-to-many)
  - subscribers -> Session (one-to-many)
- **PluginHook**: event, topic, payload
  - topic -> SysTopic (many-to-one)
  - topic -> Topic (many-to-one)
  - payload -> Message (many-to-one)

## Contracts
- Contract `realtime_protocol` [http] sessions -> tinode_clients (SES-R01, SES-R02, SES-R03, SES-R04, SES-R05, SES-R07, SES-R09)
  - idempotency: packets are request/response correlated by request id; repeated subscribes re-apply the same want/given modes (SES-R09, ACS-R09)
- Contract `message_pipeline` [event] messaging -> topics -> access -> system (MSG-R01, MSG-R02, MSG-R03, MSG-R04, MSG-R05, MSG-R06, MSG-R07, MSG-R08, MSG-R09, MSG-R10, MSG-R11)
  - idempotency: each message gets a server-assigned SeqId so replays and reconnects are idempotent per topic (MSG-R02, MSG-R08)
  - on_failure: delivery is best-effort within a connected session set; offline users read missed messages from markers on reconnect (MSG-R08, PRS-R08)
- Contract `presence_fanout` [event] presence -> tinode_clients (PRS-R01, PRS-R02, PRS-R03, PRS-R04, PRS-R05, PRS-R06, PRS-R07, PRS-R08, PRS-R09, PRS-R10)
  - idempotency: presence is state, not a log; latest state wins and incognito strips the Presence bit (PRS-R04, PRS-R05)
  - on_failure: missed presence events are healed by last-seen timestamps and delayed replies on next activity (PRS-R06, PRS-R07)
- Contract `file_uploads` [http] files -> media_backends (FIL-R01, FIL-R02, FIL-R03, FIL-R04, FIL-R05, FIL-R06, FIL-R07)
  - idempotency: uploads are tracked by file_id with etag; messages reference uploaded ids and failed uploads are cleaned up (FIL-R01, FIL-R02, MSG-R06)
- Contract `plugin_hooks` [event] system -> plugin_services (SYS-R03, SYS-R04, SYS-R05, SYS-R06, SYS-R07, SYS-R08)
  - idempotency: hooks are best-effort and idempotent per lifecycle event; failures are logged and never block the message path (SYS-R03, SYS-R04)
  - on_failure: plugin call failures are logged and dropped; the messaging path continues unaffected (SYS-R04)
- Contract `access_negotiation` [http] access -> topics (ACS-R01, ACS-R02, ACS-R03, ACS-R04, ACS-R05, ACS-R06, ACS-R07, ACS-R08, ACS-R09, ACS-R10, ACS-R11, ACS-R12)
  - idempotency: want/given modes are idempotent bitmasks; re-subscribing restores the previously granted mode (ACS-R01, ACS-R08, ACS-R09)

---
Gate status: OK
