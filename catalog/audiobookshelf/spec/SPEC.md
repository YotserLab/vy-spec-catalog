# Spec (generated; do not edit)

**Audiobookshelf is a self-hosted audiobook and podcast server that scans media folders, streams audio with transcoding, syncs progress across devices and shares content with users and guests.**  (size L)

**Users:** root: instance owner; cannot be deleted; full admin access; admin: manages libraries, users, settings, backups and sharing; user: library member with granular permissions (update, delete, download, upload, explicit content, tags); guest: read-only or limited account without a password-managed profile; device: external players (web, mobile, podcast apps) using sessions and API keys

**Scope:** library scanning and metadata; book/podcast/series/author catalog; collections and playlists; per-user listening progress; playback sessions and streaming; users and permissions; share links and RSS feeds; backups; transcoding

**Out of scope:** payments or subscriptions; multi-server federation; DRM; native app store distribution

## libraries (LIB) - Media libraries backed by filesystem folders, scanned on schedule or on file-watcher events to build the catalog.
- **Library**: id, name, displayOrder, icon, mediaType(book|podcast), provider, lastScan, settings, folders
- **LibraryFolder**: id, path, libraryId
- **LibraryItem**: id, ino, path, relPath, mediaId, mediaType, isFile, isMissing, isInvalid, libraryFiles, title fields
- States LibraryItem: active -> missing -> active | invalid
- `LIB-R01` Each library has a media type of book or podcast and contains one or more filesystem folders that are scanned recursively.
- `LIB-R02` A library can be scanned manually at any time and automatically on a cron expression configured in its settings.
- `LIB-R03` Unless disabled in server settings or per-library settings, a filesystem watcher triggers rescans when files change under library folders.
- `LIB-R04` Scans detect library items by folder and merge multi-file books into a single item with ordered audio files; items with no audio and no ebook file are marked missing.
- `LIB-R05` Library items carry isMissing and isInvalid flags; missing items reappear automatically when media files return.
- `LIB-R06` Metadata precedence across sources (abs metadata file, metadata.json, nfo file, embedded tags, online providers) is configurable per library.
- `LIB-R07` Podcast libraries sync against RSS feeds, download new episodes according to schedule and retention settings, and remove episodes exceeding maxEpisodesToKeep.
- `LIB-R08` Podcast auto-download honors autoDownloadEpisodes, a cron schedule, maxNewEpisodesToDownload and the podcast's release date window.
- `LIB-R09` Library items are matched across scans by filesystem inode first and path second, so moved files keep their identity.
- `LIB-R10` Each scan records lastScan timestamp and version so incremental logic can skip unchanged content.
- `LIB-R11` Only admins can create, modify, delete or trigger scans of libraries; regular users only read accessible libraries.

**Stories:**
- `LIB-UC01` [P1] Admin creates a book library pointing at a folder so audiobooks are cataloged (LIB-R01, LIB-R02, LIB-R11)
  - Given an admin session, when admin creates a library with name, media type book and folder path, then the library is stored and a scan can be triggered
  - Given a non-admin user, when they call library creation endpoints, then access is forbidden
- `LIB-UC02` [P1] Server keeps the catalog in sync as files are added, moved or removed (LIB-R02, LIB-R03, LIB-R05, LIB-R09)
  - Given a configured auto-scan cron, when the schedule fires, then the library is rescanned
  - Given a book folder whose files are deleted, when a scan runs, then the library item is flagged missing
  - Given a file moved within the library, when a scan runs, then the item keeps its id via inode matching
- `LIB-UC03` [P2] Admin subscribes to a podcast feed that auto-downloads new episodes (LIB-R07, LIB-R08)
  - Given a podcast with autoDownloadEpisodes and a cron schedule, when new episodes publish, then they are downloaded up to maxNewEpisodesToDownload
  - Given episodes beyond maxEpisodesToKeep, when retention runs, then the oldest episodes are removed

## catalog (CAT) - Content model: authors, series, books with chapters and ebook files, podcast episodes, collections and playlists.
- **Author**: id, name
- **Series**: id, name, description
- **Book**: id, title, subtitle, publishedYear, publisher, description, isbn, asin, language, explicit, abridged, duration, narrators, audioFiles, ebookFile, chapters, tags, genres
- **Podcast**: id, title, author, feedURL, releaseDate, explicit, autoDownloadEpisodes, autoDownloadSchedule, maxEpisodesToKeep, maxNewEpisodesToDownload
- **PodcastEpisode**: id, title, pubDate, audioFile, ebookFile
- **Collection**: id, name, description, books
- **Playlist**: id, name, description, mediaItems
- `CAT-R01` Books link to authors and series through join entities; removing an author or series detaches it from books without deleting them.
- `CAT-R02` A book aggregates ordered audio files as chapters, an optional ebook file and metadata such as isbn, asin, duration, narrators, tags and genres.
- `CAT-R03` Books marked explicit are hidden from users lacking the accessExplicitContent permission in listings and detail access.
- `CAT-R04` Podcast episodes belong to a podcast and carry publication date, audio file and optional ebook; podcast metadata comes from its RSS feed.
- `CAT-R05` Collections group books manually; playlists group arbitrary media items (books and podcast episodes) in a custom order.
- `CAT-R06` Multi-file books can be merged into a single audio file by a background task that preserves chapters and embeds cover and metadata.
- `CAT-R07` Book metadata can be edited per field by authorized users; cover images can be replaced or fetched from configured metadata providers.
- `CAT-R08` External metadata providers (iTunes, Google Books, Audible, Audnexus, MusicBrainz, OpenLibrary, FantLab, custom) supply cover and metadata lookups on demand.
- `CAT-R09` Series and author pages aggregate their books; series ordering inside an author follows scan-defined order.
- `CAT-R10` Deleting a book removes its files only when the user has delete permission; catalog rows cascade to progress, sessions and shares.

**Stories:**
- `CAT-UC01` [P1] User browses authors, series and books to find something to listen to (CAT-R01, CAT-R02, CAT-R03, CAT-R09)
  - Given scanned books linked to an author, when user opens the author page, then all their books and series are listed
  - Given an explicit book and a user without explicit permission, when listings load, then the book is hidden
  - Given a book with chapters, when user opens it, then chapter list with durations is available
- `CAT-UC02` [P1] User organizes favorites into collections and listening queues into playlists (CAT-R05)
  - Given books A and B, when user adds them to a collection, then both appear in it for that user
  - Given a playlist, when user reorders items, then playback follows the custom order
- `CAT-UC03` [P2] Admin merges a multi-file audiobook into one file for smoother playback (CAT-R06, CAT-R07)
  - Given a book with multiple audio files, when merge runs, then a single file with chapters is produced and the book points to it
  - Given a failed merge, when the task ends, then the original files remain unchanged

## progress (PRG) - Per-user listening progress over books and podcast episodes, driving continue-listening and finished states.
- **MediaProgress**: id, userId, mediaItemId, mediaItemType, duration, currentTime, isFinished, finishedAt, hideFromContinueListening, ebookLocation, ebookProgress, podcastId
- States MediaProgress: listening -> finished -> listening (unfinish resets)
- `PRG-R01` Each user has at most one progress record per media item (book or podcast episode); updates apply to that record.
- `PRG-R02` Progress stores duration and currentTime in seconds; derived progress is currentTime/duration clamped between 0 and 1.
- `PRG-R03` Marking isFinished sets finishedAt timestamp and progress to 1; unmarking clears finishedAt, resets progress to 0 and currentTime to 0.
- `PRG-R04` hideFromContinueListening removes the item from the user's continue-listening shelf without deleting progress.
- `PRG-R05` Ebook progress is tracked separately via ebookLocation and ebookProgress for items that bundle an ebook file.
- `PRG-R06` Podcast episode progress references its parent podcast so feeds and stats can aggregate correctly.
- `PRG-R07` Deleting a media item, user or podcast cascade-deletes the related progress records.
- `PRG-R08` Continue-listening ordering prioritizes unfinished items by most recent playback activity.

**Stories:**
- `PRG-UC01` [P1] User resumes an audiobook where they stopped on any device (PRG-R01, PRG-R02, PRG-R08)
  - Given progress at 120s of a 600s book, when user opens continue listening, then the item appears and resumes near 120s
  - Given two unfinished items, when shelf loads, then the most recently played comes first
- `PRG-UC02` [P1] User marks an item finished or hides it from continue listening (PRG-R03, PRG-R04)
  - Given a playing book, when user marks it finished, then finishedAt is set and progress shows 100%
  - Given a finished item, when user unmarks it, then progress resets to 0 and currentTime to 0
  - Given any progress, when user hides it, then it leaves continue listening but data is kept
- `PRG-UC03` [P2] User tracks ebook reading position alongside audio progress (PRG-R05)
  - Given a book with an ebook file, when user reads to chapter 5, then ebookLocation and ebookProgress are stored

## sessions (SES) - Authenticated sessions and playback sessions that track who is listening, from which device and client.
- **Session**: id, ipAddress, userAgent, createdAt, lastOnlineAt, token
- **PlaybackSession**: id, userId, mediaItemId, mediaItemType, displayTitle, displayAuthor, duration, playMethod, mediaPlayer, startTime, currentTime, timeListening, coverPath, mediaMetadata
- **Device**: deviceId, clientName, clientVersion, deviceName, deviceVersion, ipAddress
- States PlaybackSession: open -> closed
- `SES-R01` Each login creates an auth session recording IP address, user agent and timestamps; sessions expire and are cleaned up by a scheduled job.
- `SES-R02` A playback session opens when a user starts playing media and records item, player, method, start time and cover.
- `SES-R03` Playback sessions track currentTime and accumulated timeListening so clients can show live listening activity to other users.
- `SES-R04` Users can see other users' open playback sessions (who is listening to what) but only admins can close sessions belonging to others.
- `SES-R05` Closing or disconnecting a playback session finalizes timeListening; a new play creates a new session.
- `SES-R06` Only one open playback session per user+item is kept coherent; conflicting opens close the stale session.
- `SES-R07` Devices are identified by a client-generated deviceId plus client name/version, enabling per-device session views.

**Stories:**
- `SES-UC01` [P1] User sees who else is currently listening and to what (SES-R02, SES-R03, SES-R04)
  - Given user A playing book X, when user B loads the sessions page, then A's session with title X is visible
  - Given user B tries to close A's session, when not admin, then the request is forbidden
- `SES-UC02` [P1] Admin inspects and terminates sessions for security or cleanup (SES-R01, SES-R04, SES-R05)
  - Given an admin session, when admin lists sessions, then all users' auth and playback sessions are shown
  - Given an idle auth session past cleanup, when the cron runs, then it is removed

## users (USR) - User accounts with types (root, admin, user, guest), granular JSON permissions, lock/active flags and API keys.
- **User**: id, username, email, pash, type(root|admin|user|guest), token, isActive, isLocked, lastSeen, permissions, bookmarks, extraData
- **ApiKey**: id, name, description, userId, expiresAt, lastUsedAt, isActive, permissions
- States User: active <-> locked | deleted (root cannot be deleted)
- `USR-R01` The root user is created on first setup, cannot be deleted and implicitly has all permissions.
- `USR-R02` User type determines baseline rights: admin manages everything except root-only actions; user and guest get only granted JSON permissions.
- `USR-R03` Per-user permissions include accessExplicitContent, delete, update, download, upload, item tag selection and library access lists; inactive users lose permission-gated abilities.
- `USR-R04` Users can be locked (isLocked) to block login without deleting the account, and deactivated (isActive false) to strip effective permissions.
- `USR-R05` Only admins can create, edit, lock or delete other users; users can update only their own profile fields.
- `USR-R06` Passwords are stored hashed (pash field); authentication supports username/password, sessions and optional OpenID Connect (authOpenIDSub in extraData).
- `USR-R07` API keys are JWTs issued per user with optional expiry and permissions; only their active flag and owner can be updated after creation.
- `USR-R08` Deleting a user removes their sessions, media progress, playback sessions and API keys.
- `USR-R09` lastSeen is updated on activity so admins can see who is online.

**Stories:**
- `USR-UC01` [P1] First visitor sets up the server and becomes root admin (USR-R01, USR-R06)
  - Given a fresh server, when setup completes, then a root user exists and can log in
  - Given the root user, when delete is attempted, then it is refused
- `USR-UC02` [P1] Admin creates a limited user who can listen but not delete or download (USR-R02, USR-R03, USR-R05)
  - Given admin session, when admin creates a user without delete/download permissions, then that user gets 403 on those actions
  - Given a locked user, when they try to authenticate, then login is denied
- `USR-UC03` [P2] User creates an API key for a third-party player (USR-R07)
  - Given a logged user, when they create an API key with expiry, then a JWT is returned and stored with lastUsedAt tracking

## access (ACC) - Authorization enforcement: admin gates, per-action permissions, library scoping, explicit content and tag restrictions.
- **UserPermissions**: accessExplicitContent, delete, update, download, upload, selectedTagsNotAccessible, itemTagsSelected, libraries
- `ACC-R01` Endpoints fall into two tiers: admin-or-up only (libraries, users, settings, backups, shares, stats, providers, feeds admin) and permission-checked actions for regular users.
- `ACC-R02` Mutating actions check granular permissions: DELETE requires canDelete, PATCH/POST on content requires canUpdate, downloads require canDownload, uploads require canUpload.
- `ACC-R03` Users only access libraries listed in their permissions; a default library is the first accessible one in display order.
- `ACC-R04` Library items marked explicit (media or metadata flag) are denied to users without accessExplicitContent, including in listings and detail endpoints.
- `ACC-R05` Tag restrictions can either whitelist itemTagsSelected or blacklist via selectedTagsNotAccessible; matching is applied in library item queries.
- `ACC-R06` Guest users are blocked from self-service account endpoints and receive only what their permissions allow.
- `ACC-R07` Permission checks happen server-side per request in controller middleware; hiding UI elements is not the enforcement mechanism.
- `ACC-R08` API keys carry their own permissions and are validated as JWTs independent of the session user.

**Stories:**
- `ACC-UC01` [P1] Admin restricts a member to one library and no downloads (ACC-R01, ACC-R02, ACC-R03)
  - Given a user limited to library A, when they request items in library B, then access is denied
  - Given a user without download permission, when they call a download endpoint, then 403 is returned
  - Given a user without update permission, when they PATCH a book, then 403 is returned
- `ACC-UC02` [P1] Server hides explicit content from members without the permission (ACC-R04, ACC-R05)
  - Given an explicit podcast episode and a user lacking accessExplicitContent, when feeds load, then the episode is excluded
  - Given tag restrictions configured, when listings load, then only matching items appear

## sharing (SHA) - Public share links for books and RSS feeds that expose content without full accounts.
- **MediaItemShare**: id, slug, mediaItemId, mediaItemType, expiresAt, createdBy
- **Feed**: id, title, entityType, entityId, feedURL, lastUpdated
- **FeedEpisode**: id, feedId, title, pubDate, audioURL, ebookURL
- States MediaItemShare: open -> expired -> removed
- `SHA-R01` Only admins can create media item shares; each share gets a unique slug and optional expiration timestamp.
- `SHA-R02` Opening a share link creates a share playback session tied to a share_session_id cookie; only one open share session per share is kept.
- `SHA-R03` Share sessions can stream audio tracks and covers but only within the shared item; starting beyond the duration clamps the start time.
- `SHA-R04` Expired shares are removed lazily on access and proactively by a scheduled expiry check.
- `SHA-R05` RSS feeds are generated per entity (collection, playlist, library item) and regenerated when the entity or its children change.
- `SHA-R06` Feeds expose episode entries with audio and ebook enclosure URLs; feeds whose entity no longer exists are removed automatically.
- `SHA-R07` Feed access respects the same content rules as the app for the requesting user where authentication applies.

**Stories:**
- `SHA-UC01` [P1] Admin shares an audiobook via a public link that guests can stream (SHA-R01, SHA-R02, SHA-R03)
  - Given admin session, when admin creates a share for book X, then a slug URL is returned
  - Given the share URL, when a guest opens it, then a share session starts and audio streams without login
  - Given an expired share, when accessed, then it is treated as not found
- `SHA-UC02` [P2] User subscribes to a collection feed in a podcast app (SHA-R05, SHA-R06)
  - Given a collection feed URL, when a podcast client fetches it, then current items appear as episodes
  - Given an item added to the collection, when feed regenerates, then the new episode appears

## operations (OPS) - Background tasks, transcoding and HLS streaming, backups, cache, notifications and file-system tools.
- **Task**: id, type, data, progress, status
- **Backup**: id, fullPath, createdAt, size
- **Stream**: id, sessionId, ffmpeg, playlistPath, segmentLength
- States Task: queued -> running -> done | failed
- `OPS-R01` Long operations (scans, merges, metadata writes, cover fetches) run as background tasks with progress tracking; clients poll task status.
- `OPS-R02` Audio playback streams progressively; HLS transcoding via ffmpeg produces segmented output on demand per playback session.
- `OPS-R03` Transcoding forces AAC for incompatible sources such as FLAC when the client requires it; seek uses input seeking for fast start.
- `OPS-R04` Direct file streaming concatenates multi-file books into a single logical stream without re-encoding when possible.
- `OPS-R05` Backups are admin-only, produced as zip archives of server data and restorable through the backup controller.
- `OPS-R06` Cache can be inspected and purged by admins; API metadata responses are cached to reduce provider and DB load.
- `OPS-R07` Notifications (email and in-app) are sent through pluggable managers with per-user settings; failures are logged without breaking the triggering action.
- `OPS-R08` File system endpoints let admins browse server folders for library configuration, restricted to admin-or-up.

**Stories:**
- `OPS-UC01` [P1] User plays an audiobook that must be transcoded for their browser (OPS-R02, OPS-R03)
  - Given a FLAC book and a client requiring AAC, when playback starts, then an HLS stream with AAC segments is produced
  - Given a compatible MP3 book, when playback starts, then direct streaming is used without transcoding
- `OPS-UC02` [P1] Admin creates a backup before upgrading the server (OPS-R05)
  - Given admin session, when backup is requested, then a zip archive is generated and listed
  - Given a non-admin user, when backup endpoints are called, then access is forbidden
- `OPS-UC03` [P2] Admin merges books and watches task progress (OPS-R01)
  - Given a merge request, when the task runs, then progress is reported and completion emits updated item events

## Non-functional
- `NF01` Audio must stream progressively without downloading whole files; transcoding to HLS happens on demand per playback session.
- `NF02` Scans and metadata tasks run in the background and must not block API responses.

## Assumptions (assumed, not confirmed)
- `A01` Assumed guest accounts are a distinct user type with restricted permissions rather than anonymous access.
- `A02` Assumed podcast RSS feeds are generated per entity and refreshed when child entities change.

## Constraints
- **team**: upstream community (advplyr/audiobookshelf), single-maintainer-led open-source project
- **deadline**: na: community project with no delivery deadline
- **budget_monthly**: na: free self-hosted software; no commercial budget
- **infra_allowed**: ['single-node docker container or bare metal', 'embedded sqlite database', 'locally mounted media filesystem', 'external ffmpeg binary for transcoding', 'reverse proxy (nginx/caddy)']
- **infra_forbidden**: ['kubernetes', 'external managed database', 'distributed object storage for media']

## Technical plan
- **backend**: Node.js + Express 4 REST API
- **database**: SQLite via Sequelize ORM (server/Database.js)
- **auth**: express-session + passport/passport-jwt for API keys; optional OpenID Connect via openid-client
- **realtime**: socket.io for live listening activity
- **media**: direct file streaming plus on-demand HLS transcoding through the external ffmpeg binary (BinaryManager)
- **background**: in-process TaskManager, CronManager and filesystem Watcher (no external queue)
- **email**: nodemailer over SMTP
- **frontend**: separate Vue SPA client served by the same server
- `D01` Persist everything in embedded SQLite through Sequelize
  - because: single-node self-hosted app per constraints.infra_allowed; zero external services to operate
  - rejected: PostgreSQL/MySQL requiring a separate database server
  - accepted_loss: no multi-instance or horizontal scaling
  - revisit_when: multi-server deployments become a requirement
- `D02` Transcode to HLS on demand per playback session using the ffmpeg binary
  - because: NF01 requires progressive streaming; NF02 keeps CPU work off the request path via background tasks
  - rejected: pre-transcoding the whole library at scan time
  - accepted_loss: CPU spikes and latency on first play of incompatible codecs
  - revisit_when: playback volume makes on-demand transcoding a bottleneck
- `D03` Issue API keys as JWTs validated independently of the session user
  - because: third-party players need stateless scoped credentials (USR-R07, ACC-R08)
  - rejected: requiring full user sessions for every client
  - accepted_loss: revocation relies on the key's active flag and expiry
  - revisit_when: finer-grained per-key revocation or rotation is needed
- `D04` Fetch metadata lazily from external providers and cache results
  - because: provider APIs are slow and rate-limited; NF02 forbids blocking API responses
  - rejected: eager metadata sync of the whole catalog
  - accepted_loss: stale metadata until caches expire or are purged (OPS-R06)
  - revisit_when: metadata freshness becomes a hard requirement

## Data model
- **Author**: id, name
- **Series**: id, name, description
- **Book**: id, title, subtitle, publishedYear, publisher, description, isbn, asin, language, explicit, abridged, duration, narrators, audioFiles, ebookFile, chapters, tags, genres
  - bookAuthors -> Author (many-to-many)
  - seriesBooks -> Series (many-to-many)
  - collectionBooks -> Collection (many-to-many)
  - playlistItems -> Playlist (many-to-many)
  - mediaItemId -> MediaProgress (one-to-many)
  - mediaItemId -> PlaybackSession (one-to-many)
  - mediaItemId -> MediaItemShare (one-to-many)
- **Podcast**: id, title, author, feedURL, releaseDate, explicit, autoDownloadEpisodes, autoDownloadSchedule, maxEpisodesToKeep, maxNewEpisodesToDownload
  - author -> Author (many-to-one)
  - episodes -> PodcastEpisode (one-to-many)
  - entityId -> Feed (one-to-many)
  - podcastId -> MediaProgress (one-to-many)
- **PodcastEpisode**: id, title, pubDate, audioFile, ebookFile
  - podcastId -> Podcast (many-to-one)
  - mediaItemId -> MediaProgress (one-to-many)
  - mediaItemId -> PlaybackSession (one-to-many)
  - playlistItems -> Playlist (many-to-many)
  - mediaItemId -> MediaItemShare (one-to-many)
- **Collection**: id, name, description, books
  - books -> Book (many-to-many)
  - entityId -> Feed (one-to-many)
- **Playlist**: id, name, description, mediaItems
  - mediaItems -> Book (many-to-many)
  - mediaItems -> PodcastEpisode (many-to-many)
  - entityId -> Feed (one-to-many)
- **Library**: id, name, displayOrder, icon, mediaType(book|podcast), provider, lastScan, settings, folders
  - folders -> LibraryFolder (one-to-many)
  - items -> LibraryItem (one-to-many)
  - data -> Task (one-to-many)
- **LibraryFolder**: id, path, libraryId
  - libraryId -> Library (many-to-one)
- **LibraryItem**: id, ino, path, relPath, mediaId, mediaType, isFile, isMissing, isInvalid, libraryFiles, title fields
  - libraryId -> Library (many-to-one)
- **MediaProgress**: id, userId, mediaItemId, mediaItemType, duration, currentTime, isFinished, finishedAt, hideFromContinueListening, ebookLocation, ebookProgress, podcastId
  - userId -> User (many-to-one)
  - mediaItemId -> Book (many-to-one)
  - mediaItemId -> PodcastEpisode (many-to-one)
  - podcastId -> Podcast (many-to-one)
- **Session**: id, ipAddress, userAgent, createdAt, lastOnlineAt, token
  - userId -> User (many-to-one)
- **PlaybackSession**: id, userId, mediaItemId, mediaItemType, displayTitle, displayAuthor, duration, playMethod, mediaPlayer, startTime, currentTime, timeListening, coverPath, mediaMetadata
  - userId -> User (many-to-one)
  - mediaItemId -> Book (many-to-one)
  - mediaItemId -> PodcastEpisode (many-to-one)
  - sessionId -> Stream (one-to-many)
- **Device**: deviceId, clientName, clientVersion, deviceName, deviceVersion, ipAddress
- **User**: id, username, email, pash, type(root|admin|user|guest), token, isActive, isLocked, lastSeen, permissions, bookmarks, extraData
  - userId -> ApiKey (one-to-many)
  - userId -> MediaProgress (one-to-many)
  - userId -> PlaybackSession (one-to-many)
  - userId -> UserPermissions (one-to-one)
- **ApiKey**: id, name, description, userId, expiresAt, lastUsedAt, isActive, permissions
  - userId -> User (many-to-one)
- **UserPermissions**: accessExplicitContent, delete, update, download, upload, selectedTagsNotAccessible, itemTagsSelected, libraries
  - libraries -> Library (many-to-many)
- **MediaItemShare**: id, slug, mediaItemId, mediaItemType, expiresAt, createdBy
  - mediaItemId -> Book (many-to-one)
  - mediaItemId -> PodcastEpisode (many-to-one)
  - createdBy -> User (many-to-one)
- **Feed**: id, title, entityType, entityId, feedURL, lastUpdated
  - feedId -> FeedEpisode (one-to-many)
- **FeedEpisode**: id, feedId, title, pubDate, audioURL, ebookURL
  - feedId -> Feed (many-to-one)
- **Task**: id, type, data, progress, status
- **Backup**: id, fullPath, createdAt, size
- **Stream**: id, sessionId, ffmpeg, playlistPath, segmentLength
  - sessionId -> PlaybackSession (many-to-one)

## Contracts
- Contract `rest-api` [http] ['access', 'users', 'sessions', 'catalog', 'libraries', 'progress', 'sharing', 'operations'] -> media players (ACC-R01, ACC-R02, ACC-R08)
  - idempotency: reads are idempotent; mutations use per-endpoint permission checks (ACC-R02)
- Contract `playback-stream` [http] operations -> media players (OPS-R02, OPS-R03, OPS-R04, SES-R02)
  - idempotency: GET range requests stream progressively; repeatable without side effects (OPS-R04)
- Contract `hls-transcode` [job] sessions -> operations (OPS-R02, OPS-R03)
  - idempotency: stream keyed by sessionId; a new play reuses or replaces the open session (SES-R06)
  - on_failure: ffmpeg failure aborts the stream; the client falls back to direct streaming or an error
- Contract `library-scan` [job] libraries -> operations -> catalog (LIB-R02, LIB-R05, OPS-R01)
  - idempotency: tasks are queued with progress and polled; re-running a scan is safe (OPS-R01)
  - on_failure: task status becomes failed and the error is logged; the library retries on the next scan
- Contract `podcast-ingestion` [job] libraries -> catalog (LIB-R07, LIB-R08)
  - idempotency: episodes matched by GUID/audio URL; retention caps bound re-downloads (LIB-R07, LIB-R08)
  - on_failure: failed fetch records a sync error; the next cron run retries (LIB-R02)
- Contract `listening-presence` [event] sessions -> media players (SES-R03, SES-R04)
  - idempotency: socket.io events are best-effort; clients reconcile via REST
  - on_failure: dropped events only delay presence display; REST session endpoints remain authoritative (SES-R04)
- Contract `rss-feed` [http] sharing -> podcast clients (SHA-R05, SHA-R06)
  - idempotency: feed URL returns current episodes; regeneration replaces content atomically (SHA-R05)
- Contract `share-session` [http] sharing -> operations -> media players (SHA-R01, SHA-R02, SHA-R03)
  - idempotency: one open share session per share via share_session_id cookie (SHA-R02)
- Contract `metadata-providers` [http] metadata providers -> catalog (CAT-R07, CAT-R08)
  - idempotency: lookups are cached in ApiCacheManager; repeated requests hit cache (OPS-R06)
- Contract `openid-login` [http] users -> OIDC identity providers (USR-R06)
  - idempotency: OIDC callback links authOpenIDSub once per user (USR-R06)
- Contract `backup-archive` [job] operations (OPS-R05)
  - idempotency: each backup produces a new zip archive; restore is admin-only (OPS-R05)
  - on_failure: failed backup leaves no partial archive listed; error is logged for the admin

---
Gate status: OK
