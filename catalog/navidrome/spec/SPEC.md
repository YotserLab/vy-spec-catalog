# Spec (generated; do not edit)

**Self-hosted music streaming server that scans audio libraries, serves Subsonic-compatible clients, manages per-user libraries, playlists, shares and scrobbling.**  (size M)

**Users:** admin: Server administrator who manages users, libraries, radios, shares and server settings; listener: Registered user with credentials who streams permitted libraries and manages own playlists, queue and scrobbles; share_visitor: Unauthenticated visitor accessing a public share link with optional expiry and bitrate limits; client_app: Authenticated API client (Subsonic, Jellyfin, native) identified by a grant token with scopes

**Scope:** user accounts, admin flag, library associations and token grants; music libraries, filesystem scanning, missing-file detection and playlist file import; playlists including smart playlists with criteria rules and refresh; public shares with expiration, visit tracking and download/bitrate options; per-user play queue, playback sessions, play counts and external scrobbling

**Out of scope:** audio transcoding pipeline internals (ffmpeg invocation details) beyond reported session fields; cover art storage formats and image processing internals; plugin system mechanics and third-party scrobbler provider implementations; podcasts, radio browsing UI, lyrics providers and metadata enrichment internals; UI screens, mobile apps and the native REST API surface details; backup/restore tooling and deployment packaging

## users (USR) - User accounts, admin flag, library associations, password epoch token invalidation and API grants.
- **User**: id, user_name, name, email, is_admin, last_login_at, last_access_at, created_at, updated_at, scrobble_filter, libraries, password, token_epoch, new_password, current_password
- **Grant**: id, user_id, name, client, client_version, scopes, provider, secret_hash, user_epoch, created_at, last_used_at, last_used_ip
- **Player**: id, user_id, name, client, user_agent, ip, last_seen, transcoding_id, max_bit_rate, report_real_path, scrobble_enabled, api_key
- States Grant: issued -> used -> revoked
- `USR-R01` Username lookup is case-insensitive through a NOCASE collation, and username uniqueness is enforced by a unique index using that collation.
- `USR-R02` Admin users automatically have access to every library regardless of explicit library associations.
- `USR-R03` New non-admin users are automatically associated with every library flagged DefaultNewUsers.
- `USR-R04` Changing a user's password bumps token_epoch inside the same UPDATE, atomically invalidating all previously issued tokens for that user.
- `USR-R05` Each grant stores the user_epoch at mint time; a grant whose epoch differs from the user's current epoch is rejected and stale epochs are deleted.
- `USR-R06` Grants carry space-separated scopes, a secret hash, provider, client name and version, and track last-used timestamp and IP.
- `USR-R07` Grants idle beyond the configured threshold are deleted, and grants can be revoked individually or en masse except an optionally kept current one.
- `USR-R08` A user changing their own password must supply CurrentPassword unless the stored password was auto-generated.
- `USR-R09` The ScrobbleFilter field must be valid criteria JSON and must not contain limit, limit-percent, offset or refresh-delay fields.
- `USR-R10` Admin-only features such as the jukebox (when configured admin-only) and user management require the IsAdmin flag.
- `USR-R11` Every user tracks LastLoginAt and LastAccessAt timestamps updated on authentication and activity.
- `USR-R12` Player records are matched per user, client and user agent, and each player may hold its own API key and scrobble-enabled flag.

**Stories:**
- `USR-UC01` [P1] Admin creates a listener account (USR-R01, USR-R03)
  - Given a new non-admin user, when the account is created, then it is auto-associated with all libraries flagged default_new_users
  - Given two usernames differing only by case, when lookup runs, then they resolve to the same account
  - Given an admin user, when libraries are listed, then all libraries are accessible without explicit association
- `USR-UC02` [P1] User changes password and old sessions die (USR-R04, USR-R05, USR-R08)
  - Given a user with active grants, when the password changes, then token_epoch increments and all old grants become invalid
  - Given a user changing their own password, when CurrentPassword is wrong, then the change is rejected
  - Given an admin resetting another user's password, when it completes, then only that user's grants are invalidated, not the admin's
- `USR-UC03` [P1] Client obtains and uses an API grant (USR-R05, USR-R06, USR-R07)
  - Given valid credentials, when a client authenticates, then a grant with scopes and secret hash is issued
  - Given a grant minted before a password change, when it is used, then it is rejected due to epoch mismatch
  - Given a grant idle past the threshold, when cleanup runs, then the grant is deleted
- `USR-UC04` [P2] Admin configures scrobble exclusion filter (USR-R09)
  - Given a criteria JSON without paging fields, when saved as ScrobbleFilter, then it is accepted
  - Given criteria JSON containing a limit field, when saved, then validation rejects it
  - Given malformed JSON, when saved, then validation rejects it

## libraries (LIB) - Music libraries rooted at filesystem paths, incremental and full scans, missing-file tracking and media file metadata.
- **Library**: id, name, path, remote_path, last_scan_at, last_scan_started_at, full_scan_in_progress, default_new_users, pid_album, pid_track, scanned_pid_album, scanned_pid_track, total_songs, total_albums, total_artists, total_folders, total_files, total_missing_files, total_size, total_duration
- **MediaFile**: id, pid, library_id, folder_id, path, title, album, artist, album_artist, album_id, track_number, disc_number, year, duration, bit_rate, codec, genre, compilation, lyrics, bpm, explicit_status, mbz_recording_id, participants, tags, missing, birth_time, created_at, updated_at, annotations
- **Folder**: id, library_id, parent_id, name, path
- States MediaFile: scanned -> available -> missing -> available
- `LIB-R01` Each library has a name, a filesystem path, an optional remote path and aggregated counters for songs, albums, artists, folders, files, missing files, size and duration.
- `LIB-R02` An incremental scan imports only audio files whose modification time is newer than the stored record or that are marked missing; a full scan reimports every file.
- `LIB-R03` Tracks present in the database but absent from the filesystem scan are marked Missing true, and albums containing missing tracks are touched for later refresh phases.
- `LIB-R04` Only one scan runs at a time per server; a concurrent scan request is rejected with an already-scanning error.
- `LIB-R05` A scan becomes effectively full when requested as full, when a full scan is already in progress, or when any included library changed its persistent-ID configuration since its last scan.
- `LIB-R06` Libraries may override the global persistent-ID specs for album and track IDs; a change forces a full rescan to regroup identifiers.
- `LIB-R07` The DefaultNewUsers flag on a library controls automatic association of newly created non-admin users.
- `LIB-R08` A filesystem watcher monitors each library path and triggers scans after a configurable wait period.
- `LIB-R09` Track artists are modeled as participants with roles; the legacy artist and album-artist display fields are deprecated but still populated.
- `LIB-R10` MusicBrainz identifiers (recording, release track, album, release group, artist) are stored per track and album for external matching.
- `LIB-R11` Scans can target specific folders or all libraries, and folder entries carry audio files plus nested subfolders discovered by walking the tree.
- `LIB-R12` Ignore patterns exclude matching files and folders from scanning.
- `LIB-R13` ReplayGain, codec, bit rate, sample rate, bit depth and channel count are probed and stored per media file during import.
- `LIB-R14` MediaFile annotations store per-item play count, play date, rating, starred flag and average rating shared across entity types.

**Stories:**
- `LIB-UC01` [P1] Admin adds a music library and scans it (LIB-R01, LIB-R04, LIB-R05)
  - Given a name and path, when the admin creates the library, then scan timestamps and counters initialize empty
  - Given a scan already running, when a second scan is requested, then it is rejected as already scanning
  - Given a never-scanned library, when an incremental scan runs, then all files are imported because no baseline exists
- `LIB-UC02` [P1] Incremental scan picks up changed and new files (LIB-R02, LIB-R03)
  - Given a track whose file mtime is unchanged, when an incremental scan runs, then the track is not reimported
  - Given a track file deleted from disk, when the scan runs, then the track is marked missing and its album is queued for refresh
  - Given a previously missing track that reappears, when the scan runs, then it is imported and becomes available again
- `LIB-UC03` [P2] Admin changes persistent ID configuration (LIB-R05, LIB-R06)
  - Given a library whose PID specs differ from the last finished scan, when any scan is requested, then it runs as a full scan
  - Given a library-level PID override, when computing IDs, then the override wins over the global config
- `LIB-UC04` [P2] Listener streams a track from a permitted library (LIB-R09, LIB-R14)
  - Given a track with participants, when the client requests it, then artist roles resolve through participants rather than deprecated fields
  - Given a track the listener rated, when the track is fetched, then its annotation carries rating and play count

## playlists (PLS) - User playlists including smart playlists defined by criteria, file imports, ordering and ownership rules.
- **Playlist**: id, name, comment, owner_id, owner_name, public, sync, path, duration, size, song_count, uploaded_image, external_image_url, created_at, updated_at, imported_hash, rules, evaluated_at
- **PlaylistTrack**: id, playlist_id, media_file_id, media_file
- States Playlist: created -> populated -> synced_or_evaluated
- `PLS-R01` Every playlist has an owner; writable-by checks pass for admins or the playlist owner only.
- `PLS-R02` A playlist is smart when its Rules field contains a non-nil expression; smart playlists evaluate criteria instead of storing fixed tracks.
- `PLS-R03` Smart playlists and synced playlists are not directly track-editable through track mutation endpoints.
- `PLS-R04` Song count, total duration and total size are recomputed from the track list on every mutation.
- `PLS-R05` Smart playlist evaluation uses the playlist's own RefreshDelay when set, otherwise the server default, and records EvaluatedAt.
- `PLS-R06` An unchanged smart playlist file skips re-evaluation, while M3U imports always re-resolve entries so newly added tracks appear.
- `PLS-R07` Uploaded M3U imports are capped by a maximum track count per request and serialized through a single import slot.
- `PLS-R08` NSP playlist files are supported in addition to M3U, and playlist-to-playlist references inside criteria are normalized relative to the referencing playlist's path.
- `PLS-R09` Tracks keep a positional string id; reorder moves a track to a new position atomically.
- `PLS-R10` Playlists imported from disk store an ImportedHash so unchanged files can be detected and skipped.
- `PLS-R11` The public flag controls anonymous access; NSP files may set it from the file while M3U uses the server default.
- `PLS-R12` Playlist images come from an uploaded image or an external image URL, falling back to generated artwork.

**Stories:**
- `PLS-UC01` [P1] Listener creates and populates a playlist (PLS-R01, PLS-R04, PLS-R09)
  - Given a listener, when they create a playlist and add tracks, then song count, duration and size recompute
  - Given another listener's playlist, when they try to edit it, then the write is rejected unless admin
  - Given tracks in a playlist, when one is reordered, then positions update and ordering persists
- `PLS-UC02` [P1] Admin imports an M3U playlist file (PLS-R07, PLS-R10, PLS-R11)
  - Given an M3U file within the track limit, when imported, then entries resolve to media files and the playlist is created
  - Given an upload exceeding the max track count, when imported, then it is rejected with too-many-entries
  - Given the same file imported twice unchanged, when the second import runs, then the stored hash detects it
  - Given an NSP file marking the playlist public, when imported, then the public flag comes from the file
- `PLS-UC03` [P1] Listener uses a smart playlist (PLS-R02, PLS-R03, PLS-R05, PLS-R08)
  - Given criteria rules, when the playlist is fetched, then matching tracks are evaluated dynamically
  - Given a smart playlist, when the listener tries to add a track directly, then track editing is rejected
  - Given a child-playlist reference with a relative path, when rules normalize, then the path resolves against the playlist's own directory
  - Given the refresh delay elapsed, when the playlist is read, then it re-evaluates and updates EvaluatedAt
- `PLS-UC04` [P2] Admin manages playlists across users (PLS-R01, PLS-R03)
  - Given an admin, when they edit another user's playlist, then the write succeeds
  - Given a synced playlist, when tracks are mutated, then editing is rejected because sync owns the content

## shares (SHR) - Public share links over albums, artists, playlists or track lists with expiration, visit tracking and stream options.
- **Share**: id, user_id, username, description, downloadable, expires_at, last_visited_at, resource_ids, resource_type, contents, format, max_bit_rate, visit_count, created_at, updated_at, tracks, albums
- States Share: created -> active -> expired
- `SHR-R01` A share references one or more resource ids plus a resource type of album, playlist, artist or individual tracks.
- `SHR-R02` When no expiration is set at creation, the share expires after the server's default share expiration period.
- `SHR-R03` Loading a share whose expires_at is in the past returns an expired error; otherwise LastVisitedAt updates and VisitCount increments.
- `SHR-R04` The downloadable flag controls whether visitors may download, MaxBitRate caps streaming quality and Format selects the output format.
- `SHR-R05` A human-readable contents label is generated from the resource type, naming the artist, album, playlist or track group.
- `SHR-R06` Share cover art derives from the shared resource's artwork, or from a randomly chosen track when the resource is a track list.
- `SHR-R07` Shares belong to their creating user; the owner id is immutable after creation.
- `SHR-R08` Track lists in a share can be empty when tracks went missing or the owner lost library access, and the share still loads.

**Stories:**
- `SHR-UC01` [P1] Listener creates a share link for an album (SHR-R01, SHR-R02, SHR-R05)
  - Given an album id, when the listener creates a share, then a link with resource type album and a contents label is produced
  - Given no explicit expiration, when the share is saved, then expires_at defaults to now plus the configured period
  - Given a playlist share, when created, then the contents label names the playlist
- `SHR-UC02` [P1] Visitor opens a share link (SHR-R03, SHR-R08)
  - Given an active share, when a visitor loads it, then visit count increments and last visited updates
  - Given an expired share, when a visitor loads it, then an expired error is returned
  - Given a share whose tracks all went missing, when loaded, then it still resolves with empty tracks
- `SHR-UC03` [P2] Visitor streams or downloads shared content (SHR-R04, SHR-R06)
  - Given a non-downloadable share, when the visitor requests a download, then it is denied
  - Given a max bitrate on the share, when the visitor streams, then quality is capped at that bitrate
  - Given a track-list share, when artwork is requested, then a random track's cover art is used

## playback (PBK) - Per-user play queue, registered players, playback sessions and stream reporting fields.
- **PlayQueue**: id, user_id, current, position, changed_by, items, created_at, updated_at
- **Player**: id, user_id, name, client, user_agent, ip, last_seen, transcoding_id, max_bit_rate, report_real_path, scrobble_enabled, api_key
- `PBK-R01` Each user has a single play queue storing the ordered item ids, the current index, the playback position in milliseconds and the id of who last changed it.
- `PBK-R02` Retrieving a queue can return only item ids or fully hydrated media files depending on the caller's need.
- `PBK-R03` Clearing a queue removes the stored queue for that user.
- `PBK-R04` Players are matched per user, client and user agent; a new session reuses or updates the matching player record.
- `PBK-R05` Each player stores its IP, last-seen time, active transcoding id, max bitrate, real-path reporting flag and scrobble-enabled flag.
- `PBK-R06` A player may hold an API key that can be looked up directly for authentication.
- `PBK-R07` Playback reports are keyed by client id; a late stop report for a different track than the current session is ignored.
- `PBK-R08` Playback state transitions are playing, paused and stopped, tracked per client session.
- `PBK-R09` Scrobble submission can be disabled per player via the scrobble-enabled flag without affecting play counts.

**Stories:**
- `PBK-UC01` [P1] Listener manages their play queue (PBK-R01, PBK-R02, PBK-R03)
  - Given a listener, when they enqueue tracks, then the queue stores item ids, current index, position and changed-by
  - Given a queue with items, when the client requests ids only, then media files are not hydrated
  - Given an existing queue, when the listener clears it, then the stored queue is removed
- `PBK-UC02` [P1] Client registers and reports playback (PBK-R04, PBK-R05, PBK-R07, PBK-R08)
  - Given a client identifying itself, when it first reports, then a player record is created or matched by user, client and user agent
  - Given an active session on track A, when a late stop for track B arrives, then it is ignored without ending the session
  - Given a pause report, when processed, then the session state becomes paused
- `PBK-UC03` [P2] Listener controls scrobbling per device (PBK-R06, PBK-R09)
  - Given a player with scrobble disabled, when tracks finish, then play counts still increment but no external scrobble is dispatched
  - Given a player API key, when a request presents it, then the matching player is resolved

## scrobbling (SCR) - Play counting, external scrobble submission, per-service buffering and per-user scrobble filters.
- **Scrobble**: id, media_file_id, user_id, submission_time
- **ScrobbleEntry**: id, service, user_id, play_time, enqueue_time, media_file_id, media_file
- `SCR-R01` A scrobble record stores the media file id, the user id and the submission timestamp.
- `SCR-R02` Outbound scrobbles are buffered per service and per user with play time and enqueue time, then processed in order via next and dequeue operations.
- `SCR-R03` A stopped playback only counts as a scrobble when the stop position reaches the threshold of the smaller of 50 percent of track duration and 240 seconds.
- `SCR-R04` Reaching the scrobble threshold increments the play count even when external scrobbling is disabled for that player.
- `SCR-R05` An external scrobble is dispatched only when the player's scrobble-enabled flag is true and the track artist is not the unknown-artist placeholder.
- `SCR-R06` A user's ScrobbleFilter criteria excludes matching tracks from external scrobblers while still counting plays; evaluation failures fail open.
- `SCR-R07` Now-playing reports are forwarded to scrobblers the user is authorized for.
- `SCR-R08` Plugin scrobblers are wrapped in buffered scrobblers that resolve the current plugin instance lazily through a loader.
- `SCR-R09` Manual scrobble submissions with submission=true are recorded directly with their own timestamp.
- `SCR-R10` Buffered entries can be discarded per service, and queue length is observable for monitoring.

**Stories:**
- `SCR-UC01` [P1] Listener finishes a track and it scrobbles (SCR-R03, SCR-R04, SCR-R05)
  - Given a 3-minute track stopped at 2 minutes, when playback stops, then it scrobbles because the position exceeds the threshold
  - Given a 10-minute track stopped at 3 minutes, when playback stops, then it does not scrobble because 3 minutes is below the 240-second cap threshold
  - Given a player with scrobbling disabled, when the threshold is reached, then the play count increments but no external scrobble is sent
  - Given a track by the unknown artist, when the threshold is reached, then no external scrobble is dispatched
- `SCR-UC02` [P1] Listener excludes genres from scrobbling (SCR-R06, SCR-R09)
  - Given a ScrobbleFilter matching jazz tracks, when a jazz track finishes, then its play count increments but external scrobblers skip it
  - Given a ScrobbleFilter that fails to parse, when a track finishes, then scrobbling proceeds unfiltered
  - Given a manual submission, when accepted, then a scrobble is recorded with the given submission time
- `SCR-UC03` [P2] System processes the scrobble buffer (SCR-R02, SCR-R08, SCR-R10)
  - Given queued entries for a service and user, when the worker runs, then entries are dispatched in enqueue order and dequeued
  - Given a plugin scrobbler that is replaced, when the next entry processes, then the loader resolves the current instance
  - Given a failing service, when entries are discarded for it, then its pending queue is cleared

## Non-functional
- `NF01` Usernames are matched case-insensitively through a NOCASE collation, while password verification uses the stored encrypted password.
- `NF02` A password change bumps token_epoch in the same UPDATE statement, atomically invalidating all previously issued tokens for that user.
- `NF03` Play counts, play dates and ratings are stored as annotations shared by tracks, albums and artists, updated inside a single transaction.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream navidrome/navidrome at commit b96daf2af3f148f1b2db9e950b57ca3b4049e82c on the master branch.
- `A02` Coverage targets the core server behavior; the Subsonic, Jellyfin and native REST API layers are treated as equivalent contracts over the same services.
- `A03` Scrobbling covers the built-in buffered scrobbler mechanism; individual external provider plugins are out of scope.

## Constraints
- **team**: na: upstream is a community open-source project; the catalog entry documents existing behavior
- **deadline**: na: self-hosted music server with no delivery deadline
- **budget_monthly**: na: zero recurring cost - one Go binary with a SQLite database
- **infra_allowed**: ['single VPS or container host', 'SQLite database on local disk', 'ffmpeg binary on PATH for transcoding', 'outbound HTTPS to scrobbling services and MusicBrainz']
- **infra_forbidden**: ['kubernetes', 'kafka', 'rabbitmq', 'managed database cluster']

## Technical plan
- **language_runtime**: Go
- **datastore**: single SQLite database via go-sqlite3
- **api**: Subsonic-compatible plus Jellyfin and native REST endpoints
- **streaming**: direct file streaming or ffmpeg-based transcoding per client
- **background**: buffered scrobble workers and filesystem watcher scans
- `D01` single Go binary serving all API surfaces over one SQLite database
  - because: upstream navidrome is a self-contained server matching the constraints.infra_allowed single-host model
  - rejected: per-service databases or a separate streaming tier
  - accepted_loss: one process bounds concurrent scan and stream throughput
  - revisit_when: deployments need horizontal scaling or very large libraries
- `D02` Subsonic-compatible API as the primary client contract
  - because: upstream exposes Subsonic semantics with Jellyfin and native extensions over the same services
  - rejected: inventing a brand-new protocol as the only contract
  - accepted_loss: Subsonic quirks constrain endpoint design
  - revisit_when: a new client ecosystem demands a different primary API
- `D03` filesystem scan with persistent IDs and missing-file tracking instead of inotify-only sync
  - because: LIB-R02 to LIB-R08 require incremental and full scans, watcher-triggered refresh and regrouping on persistent-ID changes
  - rejected: real-time-only file watching without reconciliation scans
  - accepted_loss: large libraries take a full scan to reach consistency
  - revisit_when: watcher reliability makes periodic reconciliation unnecessary
- `D04` scrobbles are buffered per service and user then flushed by workers
  - because: SCR-R02, SCR-R08 and SCR-R10 require ordered buffered submission tolerant of provider outages
  - rejected: synchronous HTTP call per scrobble
  - accepted_loss: scrobbles can lag behind playback by the buffer window
  - revisit_when: external providers guarantee delivery or buffering moves to a durable queue

## Data model
- **User**: id, user_name, name, email, is_admin, last_login_at, last_access_at, created_at, updated_at, scrobble_filter, libraries, password, token_epoch, new_password, current_password
  - libraries -> Library (many-to-many)
- **Grant**: id, user_id, name, client, client_version, scopes, provider, secret_hash, user_epoch, created_at, last_used_at, last_used_ip
  - user_id -> User (many-to-one)
- **Player**: id, user_id, name, client, user_agent, ip, last_seen, transcoding_id, max_bit_rate, report_real_path, scrobble_enabled, api_key
  - user_id -> User (many-to-one)
- **Library**: id, name, path, remote_path, last_scan_at, last_scan_started_at, full_scan_in_progress, default_new_users, pid_album, pid_track, scanned_pid_album, scanned_pid_track, total_songs, total_albums, total_artists, total_folders, total_files, total_missing_files, total_size, total_duration
- **MediaFile**: id, pid, library_id, folder_id, path, title, album, artist, album_artist, album_id, track_number, disc_number, year, duration, bit_rate, codec, genre, compilation, lyrics, bpm, explicit_status, mbz_recording_id, participants, tags, missing, birth_time, created_at, updated_at, annotations
  - library_id -> Library (many-to-one)
  - folder_id -> Folder (many-to-one)
- **Folder**: id, library_id, parent_id, name, path
  - library_id -> Library (many-to-one)
  - parent_id -> Folder (many-to-one)
- **Playlist**: id, name, comment, owner_id, owner_name, public, sync, path, duration, size, song_count, uploaded_image, external_image_url, created_at, updated_at, imported_hash, rules, evaluated_at
  - owner_id -> User (many-to-one)
- **PlaylistTrack**: id, playlist_id, media_file_id, media_file
  - playlist_id -> Playlist (many-to-one)
  - media_file_id -> MediaFile (many-to-one)
- **Share**: id, user_id, username, description, downloadable, expires_at, last_visited_at, resource_ids, resource_type, contents, format, max_bit_rate, visit_count, created_at, updated_at, tracks, albums
  - user_id -> User (many-to-one)
- **PlayQueue**: id, user_id, current, position, changed_by, items, created_at, updated_at
  - user_id -> User (many-to-one)
  - items -> MediaFile (many-to-many)
- **Scrobble**: id, media_file_id, user_id, submission_time
  - media_file_id -> MediaFile (many-to-one)
  - user_id -> User (many-to-one)
- **ScrobbleEntry**: id, service, user_id, play_time, enqueue_time, media_file_id, media_file
  - user_id -> User (many-to-one)
  - media_file_id -> MediaFile (many-to-one)

## Contracts
- Contract `sonic_api` [http] subsonic_client -> users -> playback (USR-R01, USR-R04, PBK-R01, PBK-R02)
  - idempotency: read endpoints are naturally idempotent; mutating calls use token-authenticated requests
- Contract `library_scan` [job] libraries -> libraries (LIB-R02, LIB-R03, LIB-R04, LIB-R05, LIB-R08, LIB-R11)
  - idempotency: incremental scans only import files newer than stored records or marked missing per LIB-R02
  - on_failure: scan errors are reported to the caller and the watcher retries after its wait period per LIB-R04 and LIB-R08
- Contract `share_access` [http] share_visitor -> shares (SHR-R01, SHR-R02, SHR-R03, SHR-R08)
  - idempotency: loading a share only updates LastVisitedAt and VisitCount per SHR-R03
- Contract `scrobble_submit` [event] scrobbling -> scrobble_service (SCR-R02, SCR-R05, SCR-R07, SCR-R08)
  - idempotency: buffered entries dequeue once per service per SCR-R02
  - on_failure: provider failures keep entries buffered for later retries per SCR-R02 and SCR-R10
- Contract `metadata_lookup` [http] libraries -> musicbrainz (LIB-R10, LIB-R13)
  - idempotency: MusicBrainz identifiers are stored per track and album for stable external matching per LIB-R10

---
Gate status: OK
