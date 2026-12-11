# Spec (generated; do not edit)

**Self-hosted live streaming server where an operator ingests an RTMP broadcast, transcodes it to HLS variants, serves viewers with live chat, and federates the stream to the fediverse.**  (size L)

**Users:** admin: Server operator who configures streams, chat, integrations and federation through the admin API; moderator: Authenticated chat participant holding the MODERATOR scope who can moderate chat and users; viewer: Anonymous or authenticated website visitor who watches the HLS stream and participates in chat; broadcaster: External encoder that publishes RTMP using a configured stream key; external_api_user: Third-party integration holding a scoped bearer access token; federated_server: Remote ActivityPub server that follows, likes, announces or delivers chat actions

**Scope:** RTMP ingest authentication, single-broadcaster enforcement and stream lifecycle transitions; HLS output variants, passthrough modes, latency levels and transcoding pipeline behavior; Live chat over websocket: messages, display names, colors, rate limiting, filters and moderation; Viewer counting, playback health metrics and stats persistence; Admin authentication, external API tokens, IP bans, webhook delivery and notifications; ActivityPub federation, followers, directory listing and remote follow

**Out of scope:** React/Next.js admin and viewer UI implementation details; Plugin WASM engine internals beyond the auth gate and chat filter contracts; ffmpeg codec implementation and hardware acceleration specifics; S3-compatible storage provider protocol details; Recording/VOD storage beyond offline playlist behavior; Native mobile/TV clients and embed player internals; Emoji asset management endpoints

## ingest (ING) - RTMP ingest authentication, single-broadcaster enforcement and the online/offline stream lifecycle.
- **StreamKey**: key, comment
- **CurrentBroadcast**: output_settings, latency_level
- **StreamStatus**: online, last_connect_time, last_disconnect_time, stream_title, viewer_count, session_max_viewer_count, overall_max_viewer_count
- States StreamStatus: offline -> live -> offline
- `ING-R01` Inbound RTMP publishing is only accepted on the /live/ path and the trailing segment must constant-time match a configured stream key or the temporary CLI override key.
- `ING-R02` Only one broadcaster may be connected at a time; a second authenticated RTMP connection is closed immediately without taking over the existing stream.
- `ING-R03` At startup, if no stream key is configured and no temporary key was provided, streaming ingest is disabled and an error is logged; a missing admin password aborts startup entirely.
- `ING-R04` An inbound RTMP connection that yields no readable packet for 10 seconds is treated as disconnected and the stream goes offline.
- `ING-R05` When a stream connects, online side effects run once per go-live, including session stats reset, storage setup, a go-live chat action, welcome messages and a stream-started webhook.
- `ING-R06` When a stream disconnects, status flips offline, broadcaster info clears, a stream-stopped webhook fires and a federation leave announcement is sent when federation is enabled.
- `ING-R07` After a broadcast ends, each output variant's playlist is rewritten to loop an offline clip until the offline cleanup timer completes the transition.
- `ING-R08` A disconnect that arrives with no current broadcast (failed stream) skips the variant rewrite and transitions straight to offline content.
- `ING-R09` Admin can force-disconnect the active broadcaster, which tears down the RTMP connection and moves the stream offline.
- `ING-R10` A temporary stream key passed at startup replaces the persisted key list for ingest authentication only.
- `ING-R11` Stream title updates while live propagate to status responses and trigger a stream-title-updated event.
- `ING-R12` Each go-live resets the session max viewer counter while the overall max viewer counter persists across sessions.

**Stories:**
- `ING-UC01` [P1] Broadcaster goes live with a valid stream key (ING-R01, ING-R05)
  - Given a configured stream key, when an encoder publishes to /live/<key>, then the FLV stream is piped to the transcoder and online side effects fire once
  - Given an invalid key, when an encoder publishes, then the RTMP connection is closed and no stream starts
  - Given a temporary CLI key override, when an encoder publishes with it, then ingest accepts it even if persisted keys differ
- `ING-UC02` [P1] Second broadcaster is rejected while live (ING-R02)
  - Given an active broadcast, when a second RTMP connection authenticates, then it is closed and the existing stream is untouched
- `ING-UC03` [P1] Stream ends and offline state is restored (ING-R04, ING-R06, ING-R07)
  - Given a live stream, when the encoder stops sending packets for 10 seconds, then the stream is treated as disconnected
  - Given a graceful disconnect, when the stream ends, then variant playlists are rewritten to the offline clip and a stream-stopped webhook is dispatched
  - Given a failed stream with no broadcast settings, when it disconnects, then the server transitions to offline without rewriting variants
- `ING-UC04` [P2] Admin manages stream configuration (ING-R03, ING-R09, ING-R11)
  - Given no stream key configured, when the server starts, then an error is logged and ingest stays disabled
  - Given a live stream, when the admin forces disconnect, then the broadcaster connection is closed and the stream goes offline
  - Given a new stream title, when the admin saves it, then status responses and subscribers see the updated title

## transcode (TRN) - HLS output variants, passthrough modes, latency levels and the ffmpeg transcoding pipeline.
- **StreamOutputVariant**: name, video_passthrough, audio_passthrough, video_bitrate, audio_bitrate, scaled_width, scaled_height, framerate, cpu_usage_level
- **LatencyLevel**: level, seconds_per_segment, segment_count
- **TranscoderJob**: codec, input, variants, status
- States TranscoderJob: idle -> running -> stopped | failed
- `TRN-R01` Each configured output variant produces one HLS rendition; video passthrough copies the source video and audio passthrough or zero audio bitrate copies the source audio.
- `TRN-R02` A variant with Framerate 0 defaults to 24 fps unless video passthrough is enabled, in which case framerate reports 0.
- `TRN-R03` At most one of ScaledWidth and ScaledHeight may be set per variant to preserve aspect ratio; setting neither disables scaling.
- `TRN-R04` Video bitrate is capped so audio gets a 192 kbps reservation and the encoder max is 1.08 times the allocated video bitrate with the buffer size equal to that max.
- `TRN-R05` Five latency levels map to fixed HLS timings: 1s x25 segments, 2s x15, 3s x10 (default), 4s x8 and 5s x5.
- `TRN-R06` The ffmpeg binary path and video/audio codec selection are server configuration values that the transcoder reads when building the encode command.
- `TRN-R07` A variant display name prefers an explicit name, falls back to "Source" for video passthrough, then resolution or bitrate templates.
- `TRN-R08` When multiple variants exist the highest-quality index prefers a video-passthrough variant, then the highest video bitrate.
- `TRN-R09` A variant marked audio passthrough overrides its audio bitrate setting and copies the source audio stream.
- `TRN-R10` Stream output variants and latency level apply at go-live from the current broadcast settings snapshot.
- `TRN-R11` HLS playlists and segments are written to local storage or uploaded to S3-compatible storage, and playlist URLs are rewritten to the configured video serving endpoint.
- `TRN-R12` Storage cleanup removes old HLS segments beyond the retention limit, both for local files and remote S3 objects.

**Stories:**
- `TRN-UC01` [P1] Admin configures adaptive bitrate variants (TRN-R01, TRN-R03, TRN-R04)
  - Given two variants at different resolutions, when a stream goes live, then each produces a separate HLS rendition
  - Given a variant with only ScaledHeight set, when encoding runs, then width is derived to preserve aspect ratio
  - Given a video bitrate of 4000, when limits are computed, then the encoder is capped near 1.08 times the video-minus-audio allocation
- `TRN-UC02` [P1] Admin selects latency level (TRN-R05, TRN-R10)
  - Given latency level 2, when a stream connects, then segments are 3 seconds long with 10 segments per playlist
  - Given a changed latency level, when the next stream goes live, then the new timing applies from the broadcast snapshot
- `TRN-UC03` [P2] Passthrough variant for low-CPU streaming (TRN-R01, TRN-R02, TRN-R09)
  - Given a video-passthrough variant, when the stream encodes, then the source video is copied without re-encoding and framerate reports 0
  - Given an audio-passthrough variant with a bitrate set, when encoding runs, then the audio is still copied because passthrough overrides bitrate

## chat (CHT) - Live chat over websocket with display-name management, rate limiting, content filters and moderation controls.
- **ChatUser**: id, display_name, previous_names, display_color, scopes, is_bot, disabled_at, created_at
- **ChatMessage**: id, body, user, timestamp, visible
- **ChatClient**: id, user, ip_address, access_token, connected_at
- States ChatUser: active -> disabled
- `CHT-R01` Chat connects over websocket; connections are rejected when chat is disabled, when the client IP is banned, or when the concurrent connection limit is exceeded.
- `CHT-R02` Inbound chat payloads are capped at 2048 bytes; oversized messages are dropped with a client notice and the socket read limit is twice the cap.
- `CHT-R03` When spam protection is enabled, non-moderator messages pass a token-bucket rate limiter; exceeding it rejects messages for a cooldown period, and moderators are exempt.
- `CHT-R04` When the slur filter is enabled, messages containing profane language are dropped with a client notice.
- `CHT-R05` Display names are sanitized to at most 30 characters; empty or whitespace-only names are rejected with a sync of the current name back to the client.
- `CHT-R06` A display name containing a configured forbidden name (case-insensitive substring match) cannot be claimed, and a name already registered by another user is rejected.
- `CHT-R07` Renaming to the same name is a no-op; successful renames broadcast a name-change event, record the previous name and fire a webhook.
- `CHT-R08` Display color changes are rejected when the requested color exceeds the maximum allowed value.
- `CHT-R09` User messages are dropped while the stream has been offline for more than 5 minutes; join and welcome messages only appear while the stream is online.
- `CHT-R10` Established-users-only mode rejects chat events from accounts younger than 15 minutes unless the user is a moderator.
- `CHT-R11` When chat authentication is required, messages from unauthenticated non-moderator users are rejected with an action notice.
- `CHT-R12` A user "parted" chat message is deferred by 10 seconds; a reconnect within that window cancels the part and is not treated as a new join.
- `CHT-R13` Join and part broadcasts are gated by the join/part-messages setting, but join/part webhooks fire regardless of that setting.
- `CHT-R14` Chat history is pruned so only roughly the last 2 hours of messages are retained.
- `CHT-R15` Moderators can toggle message visibility; hidden messages remain stored but are excluded from public views and a visibility-update event is broadcast.

**Stories:**
- `CHT-UC01` [P1] Viewer sends a chat message while live (CHT-R02, CHT-R03, CHT-R09)
  - Given the stream is online and spam protection on, when a viewer sends a message within the rate limit, then it broadcasts to all clients and is persisted
  - Given the stream went offline 6 minutes ago, when a viewer sends a message, then it is silently dropped
  - Given a message over 2048 bytes, when it arrives, then it is discarded and the sender gets a size notice
- `CHT-UC02` [P1] Viewer picks a display name (CHT-R05, CHT-R06, CHT-R07)
  - Given a 40-character proposed name, when submitted, then it is truncated to 30 characters before validation
  - Given a name containing a forbidden substring, when submitted, then the rename is rejected with an explanatory action
  - Given a name already used by a registered user, when submitted, then the client is told to authenticate instead
  - Given the same name as current, when submitted, then the client state is resent without a broadcast
- `CHT-UC03` [P1] Moderator moderates chat (CHT-R15, CHT-R03)
  - Given a stored message, when a moderator hides it, then the message is excluded from history views and a visibility-update event is broadcast
  - Given a moderator floods messages, when spam protection is on, then the rate limiter does not apply to them
- `CHT-UC04` [P2] Chat access controls engage (CHT-R01, CHT-R10, CHT-R11)
  - Given chat authentication required, when an anonymous user sends a message, then it is rejected with an authentication notice
  - Given established-users-only mode, when a 5-minute-old account sends a message, then it is rejected until the account ages past the threshold
  - Given the IP is banned, when a client connects to chat, then the connection is refused with 403
- `CHT-UC05` [P3] Quick reconnect does not spam join/part (CHT-R12, CHT-R13)
  - Given a user disconnects and reconnects within 10 seconds, when the second connection registers, then no part or join broadcast or webhook fires
  - Given join/part messages disabled, when a user joins, then the webhook still fires while the visible message is suppressed

## viewers (VWV) - Viewer counting, session and lifetime peak stats, playback health metrics and stats persistence.
- **Viewer**: client_id, ip_address, user_agent, first_seen, last_seen, geo
- **PlaybackClient**: client_id, viewer_id, ip_address, playback_health, source
- **PlaybackClientHealth**: bandwidth_kbps, latency_seconds, download_seconds, bitrate_kbps, error_count, quality_variant_changes, player_state, source
- **Stats**: stream_connected, last_connect_time, last_disconnect_time, viewers, session_max_viewer_count, overall_max_viewer_count
- `VWV-R01` A viewer is only counted while a stream is live; activity updates LastSeen and is a silent no-op when offline.
- `VWV-R02` Viewers with no activity for 15 seconds are pruned by a sweep that runs every 5 seconds.
- `VWV-R03` A brand-new viewer raises the session max and, transitively, the overall max viewer counters.
- `VWV-R04` Stats are saved to the database once per minute and restored on startup.
- `VWV-R05` Viewer identity is keyed by a client ID derived from the request, so the same client updates rather than duplicates.
- `VWV-R06` GeoIP enrichment runs asynchronously and attaches country details to the stored viewer when the lookup completes.
- `VWV-R07` Playback health accepts measurements reported by the player or observed server-side; a nil measurement means unknown rather than zero.
- `VWV-R08` A playback client is identified by the player-supplied CMCD session ID when present, otherwise by the viewer identity.
- `VWV-R09` When hide-viewer-count is enabled, the public status response omits the viewer count field.
- `VWV-R10` Stream health is summarized as a healthy percentage over recent playback measurements and exposed to admins.

**Stories:**
- `VWV-UC01` [P1] Viewer count reflects live audience (VWV-R01, VWV-R02, VWV-R03)
  - Given the stream is live, when a viewer reports activity, then they appear in the active viewer set and peak counters update
  - Given a viewer silent for over 15 seconds, when the prune sweep runs, then they are removed from the active set
  - Given the stream is offline, when activity arrives, then no viewer is recorded
- `VWV-UC02` [P2] Admin inspects playback quality (VWV-R07, VWV-R08, VWV-R10)
  - Given a player reporting CMCD metrics, when playback health is queried, then bandwidth, latency and error measurements are attributed to that session
  - Given two players behind one IP, when both report CMCD session IDs, then they are tracked as separate playback clients
  - Given a player that reports nothing, when health is queried, then measurements show unknown rather than zero
- `VWV-UC03` [P3] Stats survive restart (VWV-R04, VWV-R05)
  - Given stats saved within the last minute, when the server restarts, then last connect/disconnect times and counters are restored
  - Given the same client reconnects, when activity resumes, then the existing viewer record is updated instead of duplicated

## integrations (INT) - Admin authentication, external API access tokens, IP bans, webhook delivery and go-live notifications.
- **AdminCredential**: password
- **ExternalAPIUser**: id, display_name, access_token, scopes, last_used_at, is_bot
- **IPBan**: address, note
- **Webhook**: id, url, events, secret, last_used
- **NotificationConfig**: discord_webhook, discord_enabled, browser_push_enabled, go_live_message
- States IPBan: none -> banned -> removed
- `INT-R01` Admin API endpoints require HTTP Basic auth against the configured admin password; a successful basic-auth request primes a session cookie usable as an alternative auth path.
- `INT-R02` Startup aborts when no admin password is configured.
- `INT-R03` External API users are created by an admin with a name and a list of scopes drawn from a fixed valid set; an access token is generated server-side.
- `INT-R04` Third-party requests authenticate with a Bearer token that must match a stored token holding the required scope; authenticated responses get wildcard CORS and the token's last-used timestamp is updated.
- `INT-R05` User-token endpoints (chat websocket and moderation) reject banned IP addresses and disabled users before serving the request.
- `INT-R06` IP bans are added with an optional note by admins or moderators, listed, and removable; a banned address is refused on authenticated user paths.
- `INT-R07` A webhook subscribes to a subset of a fixed set of valid event types; saving a webhook with any unknown event type is rejected.
- `INT-R08` Webhook delivery POSTs a JSON payload to the configured URL with an owncast-signature header containing an HMAC-SHA256 signature over timestamp plus body using the webhook secret, with a 30 second timeout.
- `INT-R09` Successful webhook deliveries update the webhook's last-used timestamp; failures are logged and do not retry indefinitely.
- `INT-R10` Go-live notifications can post to a configured Discord webhook and send browser push alerts when their respective settings are enabled.
- `INT-R11` Disabling a chat user marks them disabled with a moderation-only reason, and their reason is never exposed in public chat or webhook payloads.
- `INT-R12` Granting or revoking the MODERATOR scope controls whether a user can perform moderation actions on chat and users.

**Stories:**
- `INT-UC01` [P1] Admin creates a scoped API integration (INT-R03, INT-R04)
  - Given a valid scope list, when the admin creates an API user, then a bearer token is returned once and stored
  - Given a token lacking the required scope, when a request hits a scoped endpoint, then it is denied with 401
  - Given a valid token, when a request succeeds, then the integration's last-used timestamp updates and CORS is wildcard
- `INT-UC02` [P1] Admin registers and manages a webhook (INT-R07, INT-R08, INT-R09)
  - Given an event name outside the valid set, when saving the webhook, then the save is rejected
  - Given a stream-started event, when it fires, then each subscribed webhook receives a signed JSON POST within 30 seconds
  - Given a failing endpoint, when delivery fails, then the error is logged without blocking other deliveries
- `INT-UC03` [P1] Moderator bans an abusive IP (INT-R05, INT-R06)
  - Given a banned IP, when a user-token request arrives from it, then access is denied before token validation completes
  - Given an active ban, when the admin lists bans, then the address and note are returned
  - Given a ban entry, when the admin removes it, then subsequent requests from that address are allowed
- `INT-UC04` [P2] Admin rotates credentials and moderates users (INT-R01, INT-R02, INT-R11, INT-R12)
  - Given a valid admin password, when admin endpoints are called with basic auth, then they succeed and a session cookie is primed
  - Given an empty admin password at startup, when the server boots, then startup fails
  - Given a disabled user, when their details are fetched publicly, then the disabled reason is not exposed

## federation (FED) - ActivityPub federation as a single stream actor, follower management, directory listing and remote engagement.
- **Follower**: actor_iri, inbox, shared_inbox, name, username, image, timestamp, disabled_at, first_validation_failure_at
- **FederatedServer**: host, priority, disabled_at
- **APActivity**: type, actor, object, signature, delivery_status
- States Follower: requested -> accepted -> disabled | removed
- `FED-R01` Each Owncast instance federates as a single actor representing its live stream; it does not present a social timeline and does not follow individual fediverse accounts.
- `FED-R02` When federation is enabled and a stream goes live, an immediate stream-status ping is sent to followers and a periodic ticker keeps the listing fresh until the stream ends.
- `FED-R03` On stream end, a stream-going-offline activity is sent so followers drop the stream from live listings immediately.
- `FED-R04` Inbound inbox activities are verified via HTTP signatures before asynchronous processing; unsigned or invalid deliveries are rejected.
- `FED-R05` Follow requests create Follower records; admins can accept or reject them, and rejected followers are stored disabled.
- `FED-R06` A scheduled validation job re-resolves follower actor IRIs in small batches; a follower unreachable for 7 consecutive days of failures is removed.
- `FED-R07` Successful validation refreshes the follower's inbox, shared inbox, name, username and avatar; failures clear on the next success.
- `FED-R08` Remote engagement (follow, like, repost, quote, mention, reply) is rendered into chat as fediverse action events and dispatched to chat and webhook subscribers.
- `FED-R09` Outbound activities target each follower's inbox or shared inbox, with per-server priority ordering delivery attempts.
- `FED-R10` When directory registration is enabled, the instance advertises its live stream status to the owncast directory service.
- `FED-R11` Remote follow of a stream from another Owncast server is supported via dedicated remote-follow endpoints.

**Stories:**
- `FED-UC01` [P1] Stream goes live to fediverse followers (FED-R01, FED-R02, FED-R03)
  - Given federation enabled and followers present, when the stream goes live, then a stream ping is sent immediately and repeated on a ticker
  - Given a live federated stream, when it ends, then a going-offline activity is delivered so followers update listings
  - Given federation disabled, when the stream cycles, then no federation traffic is emitted
- `FED-UC02` [P2] Remote server follows the stream (FED-R04, FED-R05, FED-R09)
  - Given a signed Follow activity, when it arrives at the inbox, then a pending follower record is created
  - Given an unsigned activity, when it arrives, then it is rejected before processing
  - Given an accepted follower, when a stream event occurs, then the activity is delivered to their inbox or shared inbox
- `FED-UC03` [P2] Dead followers are pruned automatically (FED-R06, FED-R07)
  - Given a follower whose actor IRI fails resolution repeatedly, when failures span 7 days, then the follower is removed
  - Given a follower that resolves again, when validation succeeds, then stored actor data refreshes and the failure clock clears
- `FED-UC04` [P3] Fediverse engagement appears in chat (FED-R08, FED-R11)
  - Given a remote like or follow, when the activity is processed, then a fediverse chat action event is broadcast and webhooks fire
  - Given a remote Owncast server, when it follows this stream remotely, then the follow is recorded through the remote-follow flow

## Non-functional
- `NF01` Chat websocket messages are capped at 2048 bytes payload and read limit is twice that value.
- `NF02` Stream stats are persisted to SQLite at most once per minute and viewers are pruned after 15 seconds of silence.
- `NF03` Webhook deliveries use a 30 second HTTP timeout and HMAC-SHA256 request signatures.
- `NF04` Chat message history is pruned to roughly the last 2 hours to limit retained personal data.
- `NF05` The RTMP listener accepts exactly one authenticated broadcaster at a time and rejects further connections.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream owncast/owncast at commit 72979498d67ba76129a9820c035278ba6498b526 on the develop branch.
- `A02` Coverage targets the built-in local RTMP ingest engine; remote stream engines are modeled only through the stream lifecycle events they emit.
- `A03` Admin credentials are a single configured password; multi-user admin accounts do not exist.

## Constraints
- **team**: na: upstream open-source project with no fixed delivery team
- **deadline**: na: rolling upstream release cadence
- **budget_monthly**: na: self-hosted single binary; infra cost borne by the operator
- **infra_allowed**: ['single VPS or dedicated host running the owncast binary or docker image', 'local disk for HLS segments and SQLite database', 's3-compatible object storage for optional segment/backup offload', 'reverse proxy with TLS termination', 'outbound HTTPS for webhook delivery and ActivityPub federation']
- **infra_forbidden**: ['kubernetes cluster required', 'managed streaming CDN required', 'multi-node clustering']

## Technical plan
- **server**: single Go binary (Fiber HTTP) embedding admin and viewer web assets
- **database**: SQLite for config, chat history, stats and federation state
- **ingest**: built-in RTMP server accepting exactly one authenticated broadcaster (NF05)
- **transcode**: ffmpeg-based transcoder producing HLS output variants and latency levels
- **realtime**: websocket chat channel; HLS.js playback on viewer clients
- **federation**: in-process ActivityPub server/client for fediverse follow, like, announce
- **delivery**: docker image or bare binary behind a TLS reverse proxy
- `D01` Single Go binary with embedded SQLite
  - because: self-hosted appliance simplicity: one process, one file, no external services
  - rejected: external database or clustered deployment
  - accepted_loss: vertical scale ceiling and no HA failover
  - revisit_when: constraints change to require clustered streaming
- `D02` Built-in RTMP ingest plus ffmpeg transcode to HLS variants
  - because: NF05 enforces a single authenticated broadcaster; HLS variants cover bandwidth tiers and latency levels
  - rejected: SRT/Zixi ingest, managed CDN packaging or per-viewer transcoding
  - accepted_loss: one ingest protocol and ffmpeg CPU cost per variant
  - revisit_when: broadcasters require lower-latency or redundant ingest
- `D03` Chat over websocket with 2048-byte payload cap and roughly 2-hour retention
  - because: NF01 caps message size and NF04 bounds retained personal data
  - rejected: unbounded chat history or third-party chat service
  - accepted_loss: long-form chat context is unavailable
  - revisit_when: retention or moderation requirements change
- `D04` ActivityPub federation implemented in-process
  - because: follow, like, announce and remote chat actions need signed delivery without an external bridge
  - rejected: external federation sidecar or ActivityPub-as-a-service
  - accepted_loss: federation code lives inside the server binary
  - revisit_when: federation scope outgrows the embedded implementation
- `D05` Webhooks delivered over HTTP with HMAC-SHA256 signatures and 30s timeout
  - because: NF03 defines signature and timeout behavior for external integrations
  - rejected: unsigned callbacks or websocket-only notifications
  - accepted_loss: endpoints must verify signatures to trust payloads
  - revisit_when: delivery guarantees beyond at-least-once are required

## Data model
- **StreamKey**: key, comment
- **CurrentBroadcast**: output_settings, latency_level
- **StreamStatus**: online, last_connect_time, last_disconnect_time, stream_title, viewer_count, session_max_viewer_count, overall_max_viewer_count
- **StreamOutputVariant**: name, video_passthrough, audio_passthrough, video_bitrate, audio_bitrate, scaled_width, scaled_height, framerate, cpu_usage_level
- **LatencyLevel**: level, seconds_per_segment, segment_count
- **TranscoderJob**: codec, input, variants, status
  - variants -> StreamOutputVariant (many-to-many)
- **ChatUser**: id, display_name, previous_names, display_color, scopes, is_bot, disabled_at, created_at
- **ChatMessage**: id, body, user, timestamp, visible
  - user -> ChatUser (many-to-one)
- **ChatClient**: id, user, ip_address, access_token, connected_at
  - user -> ChatUser (many-to-one)
- **Viewer**: client_id, ip_address, user_agent, first_seen, last_seen, geo
- **PlaybackClient**: client_id, viewer_id, ip_address, playback_health, source
  - viewer_id -> Viewer (many-to-one)
- **PlaybackClientHealth**: bandwidth_kbps, latency_seconds, download_seconds, bitrate_kbps, error_count, quality_variant_changes, player_state, source
- **Stats**: stream_connected, last_connect_time, last_disconnect_time, viewers, session_max_viewer_count, overall_max_viewer_count
- **AdminCredential**: password
- **ExternalAPIUser**: id, display_name, access_token, scopes, last_used_at, is_bot
- **IPBan**: address, note
- **Webhook**: id, url, events, secret, last_used
- **NotificationConfig**: discord_webhook, discord_enabled, browser_push_enabled, go_live_message
- **Follower**: actor_iri, inbox, shared_inbox, name, username, image, timestamp, disabled_at, first_validation_failure_at
- **FederatedServer**: host, priority, disabled_at
- **APActivity**: type, actor, object, signature, delivery_status

## Contracts
- Contract `rtmp_ingest` [http] RTMP encoder -> ingest (ING-R01, ING-R04, ING-R07)
  - idempotency: single broadcaster enforced; reconnect with same stream key resumes the session
- Contract `hls_playback` [http] transcode -> HLS player clients -> Reverse proxy (TRN-R03, TRN-R07, VWV-R03)
  - idempotency: segment files are immutable per stream session; playlist refresh is read-only
- Contract `chat_websocket` [http] chat -> Viewer web client (CHT-R02, CHT-R05, CHT-R09)
  - idempotency: messages appended once per send; reconnect replays retained window
- Contract `webhook_delivery` [event] integrations -> Webhook endpoints (INT-R05, INT-R07)
  - idempotency: each event carries a unique id; receivers dedupe on it
  - on_failure: failed deliveries retried with backoff until 30s timeout budget is exhausted, then logged
- Contract `ap_federation` [event] federation -> ActivityPub servers (FED-R03, FED-R06, FED-R09)
  - idempotency: activities signed once and deduplicated by activity id on both sides
  - on_failure: delivery retried per follower inbox state; repeated validation failures disable the follower
- Contract `stats_rollup` [job] viewers -> Admin dashboard (VWV-R05, VWV-R08)
  - idempotency: stats persisted at most once per minute per NF02; re-runs merge counters
  - on_failure: persistence failure logged; live counters keep working in memory

---
Gate status: OK
