# Spec (generated; do not edit)

**Self-hosted media server that organizes personal media into typed libraries, enforces per-user access policies, and tracks playback progress and collections per user.**  (size M)

**Users:** admin: Server administrator who manages users, libraries, policies, sessions and collections; library_user: Household or team member who browses permitted libraries, plays items and manages personal favorites and ratings; client_app: Authenticated client application or device holding an access token and reporting playback progress

**Scope:** user accounts, credentials, permissions and parental restrictions; authentication, device allowlists, session limits and remote control rules; media libraries, content types, scanning triggers and item deletion semantics; per-user playback progress, played state, resume positions and version selection; collections (box sets), favorites, likes and ratings per user

**Out of scope:** plugin system, transcoding engine, HLS/encoding details and media format probing internals; Live TV channel guide, DVR scheduling and tuner management; DLNA renderer implementation and SyncPlay group mechanics beyond the access permission; metadata provider plugins and internet metadata matching internals; dashboard/web UI, backup/restore tooling and deployment packaging; external authentication providers beyond the default local provider contract

## users (USR) - User accounts, credentials, permission policies, parental restrictions and account lifecycle guards.
- **User**: id, username, normalized_username, password, must_update_password, authentication_provider_id, password_reset_provider_id, invalid_login_attempt_count, last_login_date, last_activity_date, login_attempts_before_lockout, max_active_sessions, enable_user_preference_access, max_parental_rating_score, max_parental_rating_sub_score, remote_client_bitrate_limit, sync_play_access, row_version
- **UserPolicy**: is_hidden, is_disabled, enable_remote_access, enable_media_playback, enable_content_deletion, enable_content_downloading, enable_public_sharing, enable_collection_management, enable_subtitle_management, enable_all_devices, enable_all_folders, enable_all_channels, enabled_devices, enabled_folders, enabled_channels, blocked_media_folders, blocked_channels, blocked_tags, allowed_tags, block_unrated_items, access_schedules, login_attempts_before_lockout, max_active_sessions, max_parental_rating
- **Permission**: user_id, kind, value
- **AccessSchedule**: day_of_week, start_time, end_time
- `USR-R01` A username must consist of unicode letters, numbers, dashes, underscores, apostrophes or periods, must not be "." or "..", and is required non-empty.
- `USR-R02` Username uniqueness is enforced case-insensitively through the stored NormalizedUsername uppercase value, and a rename must differ from the old name.
- `USR-R03` Deleting the last remaining user in the system is forbidden.
- `USR-R04` Deleting the last remaining administrator user is forbidden.
- `USR-R05` A failed authentication increments InvalidLoginAttemptCount; when the count reaches LoginAttemptsBeforeLockout the IsDisabled permission is set and a lockout event is published.
- `USR-R06` A user with the IsDisabled permission cannot authenticate, and a user without EnableRemoteAccess can only authenticate from the local network.
- `USR-R07` Authentication is denied when the current time falls outside every AccessSchedule window configured for the user.
- `USR-R08` An administrator user cannot have their password changed to an empty value.
- `USR-R09` New users default to hidden, with media playback and transcoding enabled, collection and subtitle management disabled, and SyncPlay access set to create-and-join groups.
- `USR-R10` When EnableAllFolders is false only EnabledFolders are visible; the same allowlist pattern applies to devices and live TV channels, and BlockedMediaFolders and BlockedChannels always exclude entries.
- `USR-R11` AllowedTags restricts items to those tags, BlockedTags excludes them, and BlockUnratedItems hides item types without a rating; unrated blocking is evaluated per item type.
- `USR-R12` MaxParentalRating and MaxParentalSubRating cap the rating score and subscore a user may see; a null cap means no limit.
- `USR-R13` On startup with zero users, a user named after the OS account name (or "MyJellyfinUser" when invalid) is created with administrator, content-deletion and remote-control-of-other-users permissions.
- `USR-R14` Passwords are stored as iterated salted password hashes; on successful login with an older hash algorithm or iteration count the hash is migrated to the current default.
- `USR-R15` Every User save increments the RowVersion concurrency token so stale writes are detected.

**Stories:**
- `USR-UC01` [P1] Admin creates a new library user (USR-R01, USR-R02, USR-R09)
  - Given a valid unique username, when the admin creates the user, then the user is stored hidden with default playback-enabled policy
  - Given an existing username differing only by case, when the admin creates a user, then creation is rejected as duplicate
  - Given the username '..', when the admin creates a user, then validation rejects it
- `USR-UC02` [P1] User authenticates and account lockout engages (USR-R05, USR-R06)
  - Given LoginAttemptsBeforeLockout is 3 and two prior failures, when the third password fails, then the account is disabled and a lockout event fires
  - Given a disabled user, when they attempt login, then authentication is denied with an account-disabled error
  - Given a successful login, when the user authenticates, then InvalidLoginAttemptCount resets to zero and last login dates update
- `USR-UC03` [P1] Admin applies parental restrictions to a user (USR-R07, USR-R12, USR-R11)
  - Given an access schedule allowing only weekday evenings, when the user authenticates on a weekend, then login is denied as not allowed at this time
  - Given a max parental rating score, when the user browses libraries, then items rated above the cap are hidden
  - Given blocked tags configured, when the user lists items, then items carrying those tags are excluded
- `USR-UC04` [P2] Admin deletes a user safely (USR-R03, USR-R04)
  - Given exactly one user exists, when the admin tries to delete it, then deletion is rejected
  - Given exactly one administrator exists, when the admin tries to delete that admin, then deletion is rejected
  - Given a normal deletable user, when the admin deletes it, then the user row and its permissions are removed and a deletion event is published
- `USR-UC05` [P2] Admin renames a user (USR-R02)
  - Given a user renamed to a name that already exists ignoring case, when the rename runs, then it is rejected
  - Given the same old and new name, when the rename runs, then it is rejected as identical

## sessions (SES) - Client sessions, device access tokens, authentication flow, session limits and remote-control permissions.
- **SessionInfo**: id, user_id, user_name, client, device_id, device_name, device_type, application_version, remote_end_point, last_activity_date, last_playback_check_in, last_paused_date, now_playing_item, now_playing_queue, playlist_item_id, additional_users, capabilities, play_state, transcoding_info
- **Device**: id, user_id, app, app_version, device_name, device_id, access_token
- **AuthenticationRequest**: username, password, user_id, app, app_version, device_id, device_name, remote_end_point
- States SessionInfo: created -> active -> ended
- `SES-R01` Creating a session requires non-empty app, device_id, device_name and app_version values.
- `SES-R02` Session authentication enforces username and password verification unless the direct (passwordless) internal path is used.
- `SES-R03` Authenticating a user on a device that already holds tokens revokes the existing tokens for that user and device before issuing a new one.
- `SES-R04` When MaxActiveSessions is at least 1 and the user already has that many sessions, new session authentication is rejected.
- `SES-R05` A device id not permitted by the user's device policy (EnableAllDevices false with an EnabledDevices allowlist) is rejected at session creation.
- `SES-R06` The access token is bound to a Device record; logout by token or device revokes that device's access.
- `SES-R07` Sending commands to another user's session or attaching a user to a session requires the EnableRemoteControlOfOtherUsers permission, except for public sessions with no owning user.
- `SES-R08` A user already primary on a session cannot be added as an additional user, and additional users must exist.
- `SES-R09` Playback stop reports with negative PositionTicks are rejected as out of range.
- `SES-R10` Sessions are listed ordered by LastActivityDate descending.
- `SES-R11` Clients report capabilities and now-viewing items per session, updating the session state used for remote control and now-playing views.
- `SES-R12` A successful user-session authentication updates LastActivityDate and LastLoginDate, while token-level authentication does not.
- `SES-R13` Revoking all tokens for a user keeps the current access token valid while invalidating the user's other devices.

**Stories:**
- `SES-UC01` [P1] Client app logs in and obtains an access token (SES-R01, SES-R02, SES-R03, SES-R04, SES-R05)
  - Given valid credentials and a new device, when the client authenticates, then a Device record and access token are created and a SessionInfo is logged
  - Given the user already authenticated on the same device, when the client re-authenticates, then old tokens for that device are revoked first
  - Given MaxActiveSessions is 2 and two sessions exist, when a third login is attempted, then it is rejected at the session limit
  - Given a device id outside the user's allowlist, when the client authenticates, then it is rejected as not allowed from this device
- `SES-UC02` [P1] Client reports playback progress during streaming (SES-R09, SES-R11, SES-R12)
  - Given an active playback, when the client posts progress with a valid position, then the session's now-playing item and playstate update
  - Given a stop report with negative PositionTicks, when it arrives, then it is rejected as out of range
  - Given repeated progress reports, when they arrive, then LastActivityDate refreshes keeping the session alive
- `SES-UC03` [P2] User controls playback on another device (SES-R07, SES-R08)
  - Given EnableRemoteControlOfOtherUsers is false, when the user sends a play command to another user's session, then it is denied with a security error
  - Given a public session with no owning user, when any authenticated user sends a command, then it is allowed
  - Given the primary user of a session, when they try to add themselves as an additional user, then it is rejected
- `SES-UC04` [P2] Admin revokes a user's tokens (SES-R06, SES-R13)
  - Given a user with tokens on three devices, when the admin revokes user tokens excluding the current session, then the other devices' tokens become invalid
  - Given a valid access token, when the client logs out, then the corresponding device is removed and its token stops working

## libraries (LIB) - Media libraries as virtual folders, content types, scan triggers, item hierarchy and deletion semantics.
- **VirtualFolderInfo**: name, locations, collection_type, library_options, refresh_progress, refresh_status
- **LibraryOptions**: enabled, enable_realtime_monitor, automatic_refresh_interval_days, path_infos, save_local_metadata, enable_internet_providers, enable_automatic_series_grouping, enable_embedded_titles, enable_embedded_episode_infos, season_zero_display_name, automatically_add_to_collection, type_options, preferred_metadata_language, metadata_country_code
- **BaseItem**: id, name, path, parent_id, collection_type, source_type, is_locked, official_rating, date_created, date_modified, primary_version_id
- **MediaPathInfo**: path, network_path
- States VirtualFolderInfo: configured -> refreshing -> idle
- `LIB-R01` Each library is a VirtualFolderInfo with a name, one or more filesystem locations and a collection type of movies, tvshows, music, musicvideos, homevideos, boxsets, books or mixed.
- `LIB-R02` A ".collection" marker file inside a folder overrides its content type with the collection type named by the filename.
- `LIB-R03` Server-level ContentTypes configuration maps folder names to content types and can inherit the override to subpaths.
- `LIB-R04` Realtime filesystem monitoring only applies to libraries with EnableRealtimeMonitor true and never applies to plugin folders.
- `LIB-R05` A completed filesystem change triggers a refresh only after a fixed 45-second debounce delay.
- `LIB-R06` Each library refreshes automatically every AutomaticRefreshIntervalDays days when the interval is positive.
- `LIB-R07` Updating library options publishes a library-options-updated event so dependent caches refresh.
- `LIB-R08` Deleting an item optionally removes its source files and stored metadata according to the delete options flags; channel-source items never delete file locations.
- `LIB-R09` Deleting a primary-version video clears the PrimaryVersionId on its alternate versions so they are not orphaned.
- `LIB-R10` Alternate versions of the same video are resolved into versions of one item during scanning.
- `LIB-R11` Automatic series grouping is enabled by default and can be disabled per library.
- `LIB-R12` Season zero display name defaults to "Specials" and is configurable per library.
- `LIB-R13` Library scan progress is exposed per virtual folder through RefreshProgress and RefreshStatus.
- `LIB-R14` Items inside libraries the user cannot see are excluded from views; content type inheritance resolves the effective type from the top-level folder.
- `LIB-R15` Embedded titles, extras titles and episode info can be read from media files per library toggles, independent of internet providers.

**Stories:**
- `LIB-UC01` [P1] Admin adds a media library (LIB-R01, LIB-R04, LIB-R06)
  - Given a name, locations and collection type, when the admin adds a virtual folder, then a library with those options is created
  - Given EnableRealtimeMonitor is true, when files change under the library path, then a refresh is scheduled after the debounce delay
  - Given EnableRealtimeMonitor is false, when files change, then no realtime refresh is triggered for that library
- `LIB-UC02` [P1] Scan resolves folder structure into typed items (LIB-R02, LIB-R03, LIB-R10, LIB-R11)
  - Given a folder containing a marker file named 'movies.collection', when the scan runs, then the folder content type resolves to movies
  - Given two video files that are alternate versions of the same title, when the scan runs, then they resolve into versions of one item
  - Given automatic series grouping enabled, when episodes are scanned, then they are grouped under their series
- `LIB-UC03` [P1] Admin deletes an item from the library (LIB-R08, LIB-R09)
  - Given delete options requesting file removal, when the item is deleted, then source files and metadata paths are removed before the item row is deleted
  - Given a channel-source item, when it is deleted with delete-from-external-provider, then no file location is deleted
  - Given a primary-version video with alternate versions, when it is deleted, then alternate versions have their PrimaryVersionId cleared
- `LIB-UC04` [P2] User browses a library with inherited content type (LIB-R14, LIB-R12)
  - Given a subfolder inside a tvshows library, when the user lists its children, then items inherit the tvshows content type from the top folder
  - Given a specials season folder, when displayed, then it uses the configured season-zero display name

## playback (PLN) - Per-user playback progress, played state, resume positions, delivery method and multi-version resume selection.
- **PlaybackProgressInfo**: item_id, session_id, media_source_id, audio_stream_index, subtitle_stream_index, is_paused, is_muted, position_ticks, playback_start_time_ticks, volume_level, play_method, live_stream_id, play_session_id, repeat_mode, playback_order, now_playing_queue, playlist_item_id
- **UserItemData**: key, item_id, played, played_percentage, playback_position_ticks, play_count, last_played_date, is_favorite, likes, rating
- **VersionResumeData**: version_id, playback_position_ticks, played
- States PlaybackProgressInfo: playing -> paused -> stopped
- `PLN-R01` Progress below MinResumePct of the item runtime is ignored and the stored position is reset to zero.
- `PLN-R02` Progress above MaxResumePct or within the last second of runtime marks the item played and clears the resume position.
- `PLN-R03` When runtime is known and shorter than MinResumeDurationSeconds, any progress marks the item played.
- `PLN-R04` When the item runtime is unknown, any reported progress marks the item played.
- `PLN-R05` Items that do not support played status never store Played true and always keep position at zero.
- `PLN-R06` Items that do not support position-tick resume may be marked played but always store PlaybackPositionTicks zero.
- `PLN-R07` Audiobooks use minute-based thresholds MinAudiobookResume and MaxAudiobookResume instead of the percentage thresholds.
- `PLN-R08` PlayMethod is one of Transcode, DirectStream or DirectPlay and is reported with each progress event.
- `PLN-R09` For items with alternate versions, resume selects the most recently played version among versions having a nonzero position or played flag, and completing one version marks every alternate played with cleared resume points.
- `PLN-R10` User data is stored per user and item under a composite key, so two users have independent played, position, favorite and rating values.
- `PLN-R11` PlayedPercentage, PlayCount, LastPlayedDate, IsFavorite, Likes and Rating are all stored per user and item.
- `PLN-R12` Resetting playback stream selections clears the remembered audio and subtitle choices for that user and item.
- `PLN-R13` Progress reports missing a runtime fall back to treating the position as the full runtime for playstate evaluation.
- `PLN-R14` Playback progress updates publish user-data-saved events so listings, latest views and notifications stay consistent.
- `PLN-R15` A progress report only updates played state when PositionTicks is present; audio and subtitle selection changes persist independently of position.

**Stories:**
- `PLN-UC01` [P1] Resume playback from saved position (PLN-R01, PLN-R02, PLN-R10, PLN-R09)
  - Given a movie watched to 40 percent, when the user reopens it, then playback resumes at the stored PlaybackPositionTicks
  - Given progress below MinResumePct, when progress is reported, then no resume position is stored
  - Given progress past MaxResumePct, when progress is reported, then the item is marked played with zero position
  - Given multiple versions of one title, when resume data is fetched, then the most recently played version's position is returned
- `PLN-UC02` [P1] Mark content as played or unplayed (PLN-R04, PLN-R05, PLN-R06)
  - Given an item of unknown runtime, when any progress arrives, then it is marked played
  - Given a folder-type item that does not support played status, when played is set true, then Played stays false and position stays zero
  - Given an audiobook, when remaining time drops below MaxAudiobookResume minutes, then it is marked played
- `PLN-UC03` [P1] Track favorites, likes and ratings per user (PLN-R10, PLN-R11)
  - Given two users viewing the same item, when one marks it favorite and the other does not, then each sees their own favorite state
  - Given a user rating an item, when the rating is saved, then Rating, PlayCount and LastPlayedDate persist per user-item key
- `PLN-UC04` [P2] Client reports playback progress during streaming (PLN-R08, PLN-R13, PLN-R14, PLN-R15)
  - Given a transcode session, when progress reports arrive with PlayMethod Transcode, then the stored progress records the delivery method
  - Given a report without runtime, when playstate updates, then the position is treated as full runtime for evaluation
  - Given a report without PositionTicks, when it arrives, then played state is unchanged but remembered audio or subtitle selections still persist
  - Given a report marking completion, when playstate updates, then every alternate version of the item is also marked played with cleared resume points

## collections (COL) - Collections (box sets) backed by folders on disk, membership management, rating aggregation and listing collapse.
- **BoxSet**: id, name, path, linked_children, display_order, is_locked, provider_ids, library_folder_ids, official_rating, date_created, date_modified
- **CollectionFolder**: id, name, path, children
- **LinkedChild**: item_id, linked_child_type
- `COL-R01` Creating a collection requires the collections library folder to resolve; otherwise creation fails with an error.
- `COL-R02` A new collection is stored as a folder named "<sanitized name> [boxset]" inside the collections library folder, where the name is sanitized to a filesystem-safe filename.
- `COL-R03` Adding items to a collection ignores ids already linked and rejects unknown item ids and ids that do not resolve to a BoxSet collection.
- `COL-R04` Removing items deletes the matching LinkedChild entries, warns and skips ids not present in the collection, then persists the change.
- `COL-R05` After membership changes the collection's OfficialRating is recomputed as the lowest-scored distinct child official rating ordered by rating score, keeping the previous rating when no child has one.
- `COL-R06` A collection's default display order is PremiereDate.
- `COL-R07` Creating a collection with initial items performs a full metadata refresh so locally saved metadata prevents later internet metadata lookup for that collection.
- `COL-R08` Adding or removing items queues a forced metadata refresh of the collection at high priority and fires collection-modified events.
- `COL-R09` A collection can be locked via IsLocked to protect its metadata from being overwritten by providers.
- `COL-R10` In listings, items belonging to a box set are collapsed so the collection represents them instead of showing each child.
- `COL-R11` Items that are alternate versions of a video already represented by its collection are also collapsed.
- `COL-R12` Collections can be queried per user for the collections containing a given item id.

**Stories:**
- `COL-UC01` [P1] Admin creates a collection with items (COL-R01, COL-R02, COL-R03, COL-R07)
  - Given a valid name and item ids, when the admin creates the collection, then a '<name> [boxset]' folder is created and items are linked
  - Given the collections library folder cannot be resolved, when creation is attempted, then it fails with an error
  - Given an item id that does not exist, when items are added, then the operation is rejected
- `COL-UC02` [P1] Admin edits collection membership (COL-R03, COL-R04, COL-R05, COL-R08)
  - Given an item already in the collection, when it is added again, then it is not duplicated in LinkedChildren
  - Given a member item removed, when removal completes, then the LinkedChild entry is gone and a forced refresh is queued
  - Given children with different official ratings, when membership changes, then the collection rating becomes the lowest-scored distinct child rating
  - Given an id not in the collection, when removal is attempted, then it is skipped with a warning
- `COL-UC03` [P2] User browses libraries without duplicate collection children (COL-R10, COL-R11)
  - Given a listing containing both a box set and its member items, when results render, then only the box set appears for those items
  - Given a video whose alternate version belongs to a collection, when results render, then the video is collapsed as well
- `COL-UC04` [P2] Admin locks a collection against metadata overwrite (COL-R09)
  - Given a locked collection, when a metadata refresh runs, then provider metadata does not overwrite the collection's fields

## Non-functional
- `NF01` Usernames are stored with an uppercase NormalizedUsername so uniqueness and lookup are case-insensitive regardless of database collation.
- `NF02` User records carry a RowVersion concurrency token incremented on every save to detect concurrent writes.
- `NF03` Playback positions and dates are stored as UTC ticks and timestamps; per-user data is keyed by user plus item.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream jellyfin/jellyfin at commit 7ea2828de337a4a6be1afe8bc62e7bf15aa2aec0 on the master branch.
- `A02` Coverage targets the default local authentication provider; plugin authentication providers such as LDAP are modeled only through the provider contract.
- `A03` Numeric thresholds for resume behavior (MinResumePct, MaxResumePct, MinResumeDurationSeconds, MinAudiobookResume, MaxAudiobookResume) are server configuration read at playstate update time.

## Constraints
- **team**: Jellyfin project community (open-source media server)
- **deadline**: na: continuous upstream development, no release deadline
- **budget_monthly**: na: open-source project, no budget data
- **infra_allowed**: ['dotnet', 'aspnet-core', 'sqlite', 'postgresql', 'mysql', 'docker']
- **infra_forbidden**: ['kafka']

## Technical plan
- **backend**: C# .NET 10 ASP.NET Core Web API (Jellyfin.Server + Emby.Server.Implementations)
- **database**: Entity Framework Core; SQLite default with SQL Server, PostgreSQL and MySQL providers
- **realtime**: WebSocket sessions and SignalR-style real-time updates to connected clients
- **media**: Filesystem-backed libraries scanned into a typed item tree; collections stored as folders on disk
- **clients**: REST API consumed by web dashboard and third-party client apps with per-device access tokens
- `D01` Store playback progress, favorites, likes and ratings per user-item composite key with UTC ticks
  - because: Two users must have independent played, position, favorite and rating values for the same item (PLN-R10, PLN-R11, NF03)
  - rejected: Per-item global playback state
  - accepted_loss: Every progress report writes a keyed row instead of updating shared state
  - revisit_when: Storage volume of per-user rows becomes a scaling problem
- `D02` Enforce case-insensitive usernames via a stored NormalizedUsername and guard every User save with a RowVersion concurrency token
  - because: Collation-independent uniqueness and detection of concurrent writes on hot user records (NF01, NF02, USR-R02, USR-R15)
  - rejected: Database-collation-dependent uniqueness checks
  - accepted_loss: Every user save pays a concurrency-token check
  - revisit_when: EF concurrency conflicts show up in production telemetry
- `D03` Treat libraries as virtual folders over filesystem locations with periodic scans and a 45-second debounced realtime monitor
  - because: Network filesystem events are unreliable and delayed; scans plus debounce keep the item tree consistent without hammering the disk (LIB-R04..LIB-R06)
  - rejected: Realtime-only updates with no periodic full scan
  - accepted_loss: Changes can take up to ~45 seconds plus scan time to appear
  - revisit_when: Users demand near-instant library updates on fast local storage
- `D04` Bind access tokens to Device records and enforce session limits plus per-user device allowlists at authentication time
  - because: Re-authenticating a device revokes its old tokens and MaxActiveSessions bounds concurrent sessions (SES-R03, SES-R04, SES-R05, SES-R06)
  - rejected: Stateless long-lived tokens without device binding
  - accepted_loss: Token revocation requires device-record bookkeeping
  - revisit_when: Token volume outgrows the device table
- `D05` Evaluate resume and played thresholds server-side from configuration at playstate update time
  - because: Clients report raw progress; MinResumePct, MaxResumePct and audiobook minute thresholds decide played/resume centrally (PLN-R01..PLN-R07, A03)
  - rejected: Client-computed played state
  - accepted_loss: Threshold tuning requires server config changes, not client updates
  - revisit_when: Users need per-user resume threshold customization

## Data model
- **BoxSet**: id: uuid, name: string, path: string, linked_children: list, display_order: enum, is_locked: bool, provider_ids: list, library_folder_ids: list, official_rating: string, date_created: datetime, date_modified: datetime
  - linked_children -> LinkedChild (one-to-many)
  - id -> BaseItem (one-to-one)
- **CollectionFolder**: id: uuid, name: string, path: string, children: list
  - children -> BaseItem (one-to-many)
- **LinkedChild**: item_id: fk BaseItem, linked_child_type: enum
  - item_id -> BaseItem (many-to-one)
  - item_id -> BoxSet (many-to-one)
- **VirtualFolderInfo**: name: string, locations: list of paths, collection_type: enum, library_options: LibraryOptions, refresh_progress: int, refresh_status: enum
  - library_options -> LibraryOptions (one-to-one)
  - locations -> MediaPathInfo (one-to-many)
- **LibraryOptions**: enabled: bool, enable_realtime_monitor: bool, automatic_refresh_interval_days: int, path_infos: list, save_local_metadata: bool, enable_internet_providers: bool, enable_automatic_series_grouping: bool, enable_embedded_titles: bool, enable_embedded_episode_infos: bool, season_zero_display_name: string, automatically_add_to_collection: bool, type_options: map, preferred_metadata_language: string, metadata_country_code: string
  - library_options -> VirtualFolderInfo (one-to-one)
- **BaseItem**: id: uuid, name: string, path: string, parent_id: fk BaseItem, collection_type: enum, source_type: enum, is_locked: bool, official_rating: string, date_created: datetime, date_modified: datetime, primary_version_id: fk BaseItem
  - parent_id -> BaseItem (many-to-one)
  - primary_version_id -> BaseItem (many-to-one)
  - item_id -> PlaybackProgressInfo (one-to-many)
  - item_id -> UserItemData (one-to-many)
  - version_id -> VersionResumeData (one-to-many)
- **MediaPathInfo**: path: string, network_path: string
- **PlaybackProgressInfo**: item_id: fk BaseItem, session_id: fk SessionInfo, media_source_id: uuid, audio_stream_index: int, subtitle_stream_index: int, is_paused: bool, is_muted: bool, position_ticks: long, playback_start_time_ticks: long, volume_level: int, play_method: enum, live_stream_id: uuid, play_session_id: uuid, repeat_mode: enum, playback_order: enum, now_playing_queue: list, playlist_item_id: uuid
  - item_id -> BaseItem (many-to-one)
  - session_id -> SessionInfo (many-to-one)
- **UserItemData**: key: composite user+item, item_id: fk BaseItem, played: bool, played_percentage: float, playback_position_ticks: long, play_count: int, last_played_date: datetime, is_favorite: bool, likes: list, rating: int
  - item_id -> BaseItem (many-to-one)
  - key -> User (many-to-one)
- **VersionResumeData**: version_id: fk BaseItem, playback_position_ticks: long, played: bool
  - version_id -> BaseItem (many-to-one)
- **SessionInfo**: id: uuid, user_id: fk User, user_name: string, client: string, device_id: string, device_name: string, device_type: string, application_version: string, remote_end_point: string, last_activity_date: datetime, last_playback_check_in: datetime, last_paused_date: datetime, now_playing_item: fk BaseItem, now_playing_queue: list, playlist_item_id: uuid, additional_users: list, capabilities: list, play_state: enum, transcoding_info: map
  - user_id -> User (many-to-one)
  - device_id -> Device (many-to-one)
  - now_playing_item -> BaseItem (many-to-one)
  - session_id -> PlaybackProgressInfo (one-to-many)
- **Device**: id: uuid, user_id: fk User, app: string, app_version: string, device_name: string, device_id: string, access_token: string
  - user_id -> User (many-to-one)
  - device_id -> SessionInfo (one-to-many)
- **AuthenticationRequest**: username: string, password: string, user_id: fk User, app: string, app_version: string, device_id: string, device_name: string, remote_end_point: string
  - user_id -> User (many-to-one)
- **User**: id: uuid, username: string, normalized_username: string uppercase, password: string hash, must_update_password: bool, authentication_provider_id: string, password_reset_provider_id: string, invalid_login_attempt_count: int, last_login_date: datetime, last_activity_date: datetime, login_attempts_before_lockout: int, max_active_sessions: int, enable_user_preference_access: bool, max_parental_rating_score: int, max_parental_rating_sub_score: int, remote_client_bitrate_limit: int, sync_play_access: enum, row_version: int
  - user_id -> Permission (one-to-many)
  - user_id -> SessionInfo (one-to-many)
  - user_id -> Device (one-to-many)
  - key -> UserItemData (one-to-many)
  - id -> UserPolicy (one-to-one)
- **UserPolicy**: is_hidden: bool, is_disabled: bool, enable_remote_access: bool, enable_media_playback: bool, enable_content_deletion: bool, enable_content_downloading: bool, enable_public_sharing: bool, enable_collection_management: bool, enable_subtitle_management: bool, enable_all_devices: bool, enable_all_folders: bool, enable_all_channels: bool, enabled_devices: list, enabled_folders: list, enabled_channels: list, blocked_media_folders: list, blocked_channels: list, blocked_tags: list, allowed_tags: list, block_unrated_items: bool, access_schedules: list, login_attempts_before_lockout: int, max_active_sessions: int, max_parental_rating: int
- **Permission**: user_id: fk User, kind: enum, value: bool|string
  - user_id -> User (many-to-one)
- **AccessSchedule**: day_of_week: enum, start_time: time, end_time: time

## Contracts
- Contract `media_browse_api` [http] ['libraries', 'collections'] -> client apps (I, t, e, m,  , a, n, d,  , c, o, l, l, e, c, t, i, o, n,  , l, i, s, t, i, n, g,  , r, e, s, p, e, c, t, s,  , l, i, b, r, a, r, y,  , v, i, s, i, b, i, l, i, t, y, ,,  , c, o, n, t, e, n, t, -, t, y, p, e,  , i, n, h, e, r, i, t, a, n, c, e,  , a, n, d,  , b, o, x, -, s, e, t,  , c, o, l, l, a, p, s, e,  , -, >,  , L, I, B, -, R, 1, 4, ,,  , C, O, L, -, R, 1, 0, ,,  , C, O, L, -, R, 1, 1, ,,  , C, O, L, -, R, 1, 2)
  - idempotency: na: read endpoints; listings collapse collection children deterministically (COL-R10, LIB-R14)
- Contract `session_auth_api` [http] ['sessions', 'users'] -> client apps (S, e, s, s, i, o, n,  , c, r, e, a, t, i, o, n,  , e, n, f, o, r, c, e, s,  , c, r, e, d, e, n, t, i, a, l, s, ,,  , d, e, v, i, c, e,  , a, l, l, o, w, l, i, s, t, s, ,,  , s, e, s, s, i, o, n,  , l, i, m, i, t, s,  , a, n, d,  , t, o, k, e, n,  , b, i, n, d, i, n, g,  , -, >,  , S, E, S, -, R, 0, 1, ., ., S, E, S, -, R, 0, 6, ,,  , U, S, R, -, R, 0, 5, ,,  , U, S, R, -, R, 0, 6)
  - idempotency: Re-authenticating on a device revokes its previous tokens before issuing new ones (SES-R03)
- Contract `playback_progress_api` [http] ['playback'] -> client apps (P, r, o, g, r, e, s, s,  , r, e, p, o, r, t, s,  , d, r, i, v, e,  , r, e, s, u, m, e, ,,  , p, l, a, y, e, d,  , s, t, a, t, e, ,,  , p, l, a, y,  , c, o, u, n, t, s,  , a, n, d,  , p, e, r, -, u, s, e, r,  , r, a, t, i, n, g, s,  , -, >,  , P, L, N, -, R, 0, 1, ., ., P, L, N, -, R, 1, 1, ,,  , S, E, S, -, R, 0, 9)
  - idempotency: Reports without PositionTicks update only stream selections; duplicate progress reports converge on the same stored state (PLN-R13, PLN-R15)
- Contract `websocket_events` [event] ['users', 'libraries', 'playback'] -> client apps (L, o, c, k, o, u, t, ,,  , l, i, b, r, a, r, y, -, o, p, t, i, o, n, s,  , a, n, d,  , u, s, e, r, -, d, a, t, a,  , c, h, a, n, g, e, s,  , p, u, b, l, i, s, h,  , e, v, e, n, t, s,  , t, o,  , c, o, n, n, e, c, t, e, d,  , c, l, i, e, n, t, s,  , -, >,  , U, S, R, -, R, 0, 5, ,,  , L, I, B, -, R, 0, 7, ,,  , P, L, N, -, R, 1, 4)
  - idempotency: na: events are notifications; clients refetch authoritative state
  - on_failure: na: a disconnected client misses events and resyncs on reconnect; no server-side retry contract
- Contract `library_scan_job` [job] ['libraries'] -> collections (F, i, l, e, s, y, s, t, e, m,  , s, c, a, n, s,  , a, n, d,  , d, e, b, o, u, n, c, e, d,  , r, e, a, l, t, i, m, e,  , t, r, i, g, g, e, r, s,  , r, e, b, u, i, l, d,  , t, y, p, e, d,  , i, t, e, m, s,  , a, n, d,  , q, u, e, u, e,  , c, o, l, l, e, c, t, i, o, n,  , r, e, f, r, e, s, h, e, s,  , -, >,  , L, I, B, -, R, 0, 5, ,,  , L, I, B, -, R, 0, 6, ,,  , L, I, B, -, R, 1, 0, ,,  , C, O, L, -, R, 0, 7)
  - idempotency: Scans are idempotent over the item tree; refresh progress and status are exposed per folder (LIB-R13)
  - on_failure: A failed scan leaves the previous item tree intact; the next scheduled or triggered refresh retries (LIB-R05, LIB-R06)
- Contract `metadata_provider_lookup` [http] ['libraries'] -> internet metadata providers (I, n, t, e, r, n, e, t,  , a, n, d,  , e, m, b, e, d, d, e, d,  , m, e, t, a, d, a, t, a,  , p, r, o, v, i, d, e, r, s,  , e, n, r, i, c, h,  , i, t, e, m, s,  , u, n, l, e, s, s,  , l, o, c, k, e, d,  , o, r,  , l, o, c, a, l, l, y,  , s, a, v, e, d,  , -, >,  , L, I, B, -, R, 1, 5, ,,  , C, O, L, -, R, 0, 5, ,,  , C, O, L, -, R, 0, 9)
  - idempotency: Locked items and locally saved metadata skip provider lookups (LIB-R15, COL-R09)
  - on_failure: na: provider failures leave embedded-title fallbacks and existing metadata unchanged (LIB-R15)

---
Gate status: OK
