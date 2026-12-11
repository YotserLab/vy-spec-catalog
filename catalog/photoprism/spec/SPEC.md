# Spec (generated; do not edit)

**Self-hosted AI photo management application that indexes originals into a searchable library with albums, face recognition, labels, places and shared links.**  (size L)

**Users:** owner: Instance administrator who manages users, config, indexing and all content; user: Registered account with a role (admin, guest, visitor) browsing their own library scope; guest: Unauthenticated or share-link visitor limited to explicitly shared content; api_client: OAuth2 client application with a client role and scoped API access

**Scope:** photo indexing lifecycle, media typing, capture dates, quality scoring and soft deletion; manual, folder, moment, month and state albums with per-user/team permission bitmasks; AI-derived labels, face clustering into subjects, and geolocation places/cells; users, sessions, OAuth clients, shares, passcode and public mode; thumbnails, video transcoding sidecars, import worker and orphan cleanup

**Out of scope:** frontend UI screens and Vue components; cluster/replication mode internals beyond role definitions; RAW development engine details and ffmpeg command construction; external AI provider integrations (OpenAI, Ollama) beyond scheduling rules; WebDAV and MCP protocol details beyond the permission gates

## photos (PHO) - Photo indexing lifecycle - media type detection, capture date, quality score, labels and soft deletion.
- **Photo**: uid, uuid, takenAt, takenSrc, photoType, typeSrc, title, titleSrc, caption, favorite, private, scan, stack, placeId, cellId, country, year, month, day, quality, faces, indexedAt, checkedAt, deletedAt
- **File**: uid, photoUid, fileName, fileType, fileRoot, fileSidecar, fileMissing, fileHash, fileSize
- **Details**: cameraId, lensId, iso, exposure, focalLength, resolution, duration
- **Duplicate**: fileName, fileRoot, fileHash, fileSize, modTime
- States Photo: new (IndexedAt null) -> indexed ; indexed -> reindexed ; indexed -> deleted
- `PHO-R01` Each Photo links to one or more File records; FileRoot "/" holds originals, "sidecar" generated derivatives, "import" the import folder and "samples" bundled samples.
- `PHO-R02` PhotoType is a main media type (image, video, RAW); SetMediaType only upgrades to a type with higher source priority and records the winning source in TypeSrc.
- `PHO-R03` TakenAt is resolved from trusted EXIF or filename metadata first, then file modification time, then estimation; TakenSrc records which source won.
- `PHO-R04` PhotoQuality is a heuristic review score - favorite adds 3, trusted capture date or location adds 1, pre-2008 or high-resolution adds 1, non-screenshot adds 1 - and is recomputed on every index.
- `PHO-R05` IndexedAt is set once when indexing completes and is never reset; CheckedAt is refreshed on re-checks without touching IndexedAt.
- `PHO-R06` Deleting a photo sets DeletedAt (soft delete) so it disappears from queries; purge removes the index entry and remaining sidecar files.
- `PHO-R07` Exact duplicates are recorded in the duplicates table keyed by file name, root, content hash, size and mod time; re-indexing skips files already known.
- `PHO-R08` Burst or related shots can be grouped via PhotoStack; the stacked representative is the best-quality non-sidecar original.
- `PHO-R09` Vision labels are generated only when the photo has no model-generated labels or regeneration is forced; labels with zero probability or deleted labels are skipped.
- `PHO-R10` Favorite, Private and Scan flags alter visibility and processing: private photos are hidden from shared and public views, scan marks documents for OCR-style review.
- `PHO-R11` Vision tasks (labels, faces, NSFW detection, captions) are scheduled through config filters; captions are generated only when ShouldGenerateCaption passes.
- `PHO-R12` Folder albums are auto-created per subdirectory of originals; re-indexing repairs stale collision titles while preserving user-custom titles.

**Stories:**
- `PHO-UC01` [P1] Indexer scans originals folder and creates photo entries (PHO-R01, PHO-R03, PHO-R05)
  - Given a JPEG in originals/subdir with EXIF date, when indexed, then a Photo exists with TakenAt from EXIF and IndexedAt set
  - Given the same file re-indexed, when it is checked again, then CheckedAt updates but IndexedAt stays unchanged
- `PHO-UC02` [P1] Indexer detects media type and quality (PHO-R02, PHO-R04)
  - Given a RAW file, when indexed, then PhotoType becomes raw and a JPEG sidecar derivative is generated
  - Given a favorite high-res photo, when quality is recomputed, then PhotoQuality reflects the heuristic score
- `PHO-UC03` [P1] User deletes a photo from the library (PHO-R06)
  - Given an indexed photo, when the user deletes it, then DeletedAt is set and it no longer appears in listings
  - Given a purged photo, when cleanup runs, then its index entry and sidecar files are removed
- `PHO-UC04` [P2] Indexer generates AI labels for new photos (PHO-R09, PHO-R11)
  - Given a photo with no labels, when vision runs, then classify labels are attached
  - Given a photo already having model labels and no force flag, when vision runs, then labels are not regenerated
- `PHO-UC05` [P2] Re-import of the same file is deduplicated (PHO-R07)
  - Given a file already indexed with the same hash, when it is imported again, then it is recorded as duplicate and skipped

## albums (ALB) - Album organization - manual, folder, moment, month and state albums with per-user/team permission grants.
- **Album**: uid, parentUid, slug, path, type, title, filter, order, state, favorite, private, thumb, createdBy, publishedAt, deletedAt
- **PhotoAlbum**: photoUid, albumUid
- **AlbumUser**: uid, userUid, teamUid, perm
- States Album: draft (unpublished) -> published ; published -> deleted
- `ALB-R01` Albums have a type - manual "album", auto "folder" per originals subdirectory, "moment", "month" and "state" for review workflows.
- `ALB-R02` Non-manual albums are resolved by type plus slug or filter expression; manual albums resolve by slug or title, with slug preferred.
- `ALB-R03` Albums support nesting via ParentUID so sub-albums can be grouped under a parent.
- `ALB-R04` AlbumUser grants a user or team a permission bitmask on an album: none, view, react, comment, upload, edit, share or all.
- `ALB-R05` An unpublished album is visible only to its creator until PublishedAt is set; published albums follow their AlbumUser grants.
- `ALB-R06` Photos are linked to albums many-to-many through PhotoAlbum rows; removing a photo deletes only the relation, not the photo.
- `ALB-R07` Deleting an album soft-deletes it and removes its photo relations; the photos themselves remain in the library.
- `ALB-R08` Moment, month and state albums select members dynamically through their AlbumFilter expression instead of fixed PhotoAlbum rows.
- `ALB-R09` Folder albums use path-first lookup on AlbumPath and update album_path on re-index; user-custom titles are preserved while stale collision titles are repaired.
- `ALB-R10` Album slug uniqueness is scoped per type and parent context; title similarity is used only as a fallback lookup for manual albums.

**Stories:**
- `ALB-UC01` [P1] User creates a manual album and adds photos (ALB-R01, ALB-R02, ALB-R06)
  - Given a user creates album 'Vacation 2024', when it is saved, then an Album of type album exists and photos can be linked via PhotoAlbum rows
  - Given the album is looked up by title, when FindAlbum runs, then it resolves by slug or title match
- `ALB-UC02` [P1] Owner shares an album with another user granting edit rights (ALB-R04, ALB-R05)
  - Given album shared with PermEdit, when the member opens it, then they can modify album contents but not delete the album
  - Given an unpublished album, when a non-creator requests it, then it is not visible
- `ALB-UC03` [P1] Indexer creates folder albums automatically (ALB-R01, ALB-R09)
  - Given originals/2024/Trip contains photos, when indexed, then a folder-type album for that path exists and its photos are linked
  - Given a renamed folder, when re-indexed, then the album path is updated and custom titles preserved
- `ALB-UC04` [P2] User reviews photos in a state album then publishes it (ALB-R08, ALB-R05)
  - Given a state album with filter for unreviewed photos, when members open it, then matching photos appear dynamically
  - Given the album is published, when shared members list it, then it becomes visible to them
- `ALB-UC05` [P3] User deletes an album keeping the photos (ALB-R07)
  - Given an album with 50 photos, when it is deleted, then the album and PhotoAlbum rows are removed but all photos remain

## subjects (SUB) - AI-derived metadata - vision labels, face detection and subject clustering, and geolocation places/cells.
- **Label**: uid, slug, customSlug, name, favorite, priority, nsfw, description, notes, photoCount, deletedAt
- **PhotoLabel**: photoUid, labelUid, uncertainty, labelSrc
- **Subject**: uid, type, src, slug, name, alias, birthday, about, favorite, hidden, private, excluded, verified, photoCount, deletedAt
- **Face**: id, src, kind, hidden, subjUid, samples, collisions, embedModel, matchedAt
- **Place**: uid, name, countryCode
- **Cell**: id, center, radius
- States Face: detected -> clustered -> matched ; matched -> reopened -> reclustered
- States Subject: unverified -> verified ; visible -> hidden | private | excluded -> visible
- `SUB-R01` Vision labels attach to photos via PhotoLabel with an uncertainty score; labels with 100% uncertainty or deleted labels are never attached.
- `SUB-R02` Label slugs are unique; a CustomSlug may override the generated slug, and labels support categories, favorites, priority and an NSFW flag.
- `SUB-R03` Faces are detected per photo and stored with a face embedding and detection metadata; hidden faces are excluded from clustering and display.
- `SUB-R04` Detected faces are clustered into Subjects; each Subject has a unique name, optional alias, birthday, bio and verified flag marking confirmed identity.
- `SUB-R05` Face-to-subject matching uses embedding similarity with sample and collision radii; ambiguous faces stay unmatched for review.
- `SUB-R06` A subject marked Hidden, Private or Excluded is filtered out of public and shared views while remaining in the owner's library.
- `SUB-R07` Photo locations resolve to a Place (named location) and a Cell (spatial grid bucket); CellAccuracy records how precisely the position is known.
- `SUB-R08` Country, year, month and day are denormalized onto the Photo from its resolved location and capture timestamp for fast calendar and map queries.
- `SUB-R09` Label PhotoCount and Subject PhotoCount are maintained counters reflecting current associations.
- `SUB-R10` NSFW-flagged labels mark photos for filtering; whether they are shown depends on instance detection settings.

**Stories:**
- `SUB-UC01` [P1] Indexer labels a photo with vision results (SUB-R01, SUB-R02, SUB-R09)
  - Given vision returns 'beach' at 80% confidence, when labels are saved, then a PhotoLabel links the photo to the beach label with that uncertainty
  - Given a label already exists, when it is attached again, then FirstOrCreate reuses the same Label entity
- `SUB-UC02` [P1] Faces are clustered into a named person (SUB-R03, SUB-R04, SUB-R05)
  - Given similar face embeddings across photos, when clustering runs, then they group under one Subject
  - Given a face with ambiguous similarity, when matching runs, then it remains unmatched for manual review
- `SUB-UC03` [P1] Photo location resolves to place and cell (SUB-R07, SUB-R08)
  - Given GPS coordinates in a known city, when the photo is indexed, then PlaceID, CellID, Country, Year, Month and Day are populated
- `SUB-UC04` [P2] User marks a subject private (SUB-R06)
  - Given a subject flagged Private, when a guest browses shared content, then that subject's faces and photos are not shown
- `SUB-UC05` [P2] Admin verifies a face cluster identity (SUB-R04, SUB-R05)
  - Given an unmatched cluster named 'Alice', when the owner confirms faces, then they are assigned to the Alice subject and Verified is set

## access-control (AUT) - Authentication and authorization - users with ACL roles, sessions, OAuth clients, shares, passcode and public mode.
- **User**: uid, name, email, role, scope, superAdmin, canLogin, expiresAt, webdav, mcp, basePath, uploadPath, verifiedAt
- **Session**: id, userUid, clientUid, authProvider, authMethod, authScope, grantType, expires, timeout, lastActive, loginIp
- **Client**: uid, userUid, name, role, type, url, authProvider, authScope, authExpires, secretHash
- **UserShare**: userUid, shareUid, perm, expiresAt
- **Passcode**: hash, enabled
- States Session: active -> expired | revoked
- States User: active -> disabled -> deleted
- `AUT-R01` User accounts carry an ACL role - admin, guest or visitor - resolved through the central acl.Rules matrix that maps role, resource and action to a permission.
- `AUT-R02` Sessions have an absolute expiry and an idle timeout in seconds (-1 means infinite); a successful login regenerates the session token.
- `AUT-R03` API clients authenticate via OAuth2 grants with a client role (admin, instance, service, portal, client) and scope string checked through ScopePermits.
- `AUT-R04` Contributor-role users are confined to their configured BasePath and UploadPath and cannot browse outside it.
- `AUT-R05` User shares grant a permission bitmask (view, react, comment, upload, edit, share, all) on a target resource with an optional expiration.
- `AUT-R06` Users may be disabled (CanLogin false), given an ExpiresAt date, or soft-deleted; disabled users cannot authenticate.
- `AUT-R07` A passcode can protect the instance; in public mode the literal token "public" grants access while token validation is disabled.
- `AUT-R08` Admin endpoints require an admin-tier role; client and user sessions are denied administrative resources regardless of shares.
- `AUT-R09` WebDAV and MCP access are gated per user by dedicated flags plus the role's resource permission.
- `AUT-R10` Session records store provider, method, issuer, scope and grant type for audit; LoginIP and UserAgent capture the origin of each login.

**Stories:**
- `AUT-UC01` [P1] User logs in and gets a session (AUT-R01, AUT-R02)
  - Given valid credentials, when login succeeds, then a Session is created with expiry and idle timeout and a fresh token
  - Given an expired session, when a request arrives, then it is rejected and the user must log in again
- `AUT-UC02` [P1] API client uses OAuth2 client credentials (AUT-R03, AUT-R08)
  - Given a client with role client and read scope, when it calls a write endpoint, then the scope check denies it
  - Given a client with admin role, when it calls an admin endpoint, then it is allowed
- `AUT-UC03` [P1] Owner shares photos with a guest via link (AUT-R05)
  - Given a share with PermView, when the guest opens it, then they can view but not edit the shared content
- `AUT-UC04` [P2] Admin disables a user account (AUT-R06, AUT-R08)
  - Given CanLogin set false, when the user attempts login, then authentication fails
  - Given an ExpiresAt in the past, when the user authenticates, then the account is treated as expired
- `AUT-UC05` [P2] Contributor uploads only inside base path (AUT-R04)
  - Given a contributor with BasePath /uploads, when it requests files outside that path, then access is denied
- `AUT-UC06` [P3] Instance protected by passcode in public mode (AUT-R07)
  - Given passcode enabled, when a visitor without the code accesses the UI, then they are prompted before any content loads

## media-pipeline (MED) - File pipeline - thumbnails and derivatives, video transcoding sidecars, import worker and orphan cleanup.
- **File**: uid, photoUid, fileName, fileType, fileRoot, fileSidecar, fileMissing, filePrimary, fileCodec
- **Job**: kind, status, progress
- **ImportJob**: path, move, removeExisting
- **Thumb**: sizeName, width, height, url
- States Job: queued -> running -> done | failed
- `MED-R01` Thumbnails are generated per configured size into the thumbnail store as related files; only the primary file of a photo owns generated sidecars.
- `MED-R02` Video files flagged for AVC playback get a single transcoded sidecar shared by playback, conversion and background jobs; it is created once and reused.
- `MED-R03` Import and index flows never overwrite non-empty destination files unless force is set; replacing an empty file is allowed without force.
- `MED-R04` The import worker moves or copies files from the import path into originals preserving relative paths, then indexes them; a Move option deletes the source after success.
- `MED-R05` Files whose content does not match their extension are moved or copied into a refused-files location instead of being indexed as media.
- `MED-R06` Existing duplicates in originals may be removed during import only when the library demonstrably holds the identical content.
- `MED-R07` Cleanup deletes orphaned index entries (photos whose files vanished), stale thumbnails and leftover sidecar files outside originals.
- `MED-R08` Insufficient disk space aborts index and import runs early rather than filling the volume.
- `MED-R09` Indexing and importing wait for in-progress face-model migrations to finish before touching face data.
- `MED-R10` Files are discovered by walking configured roots with ignore rules; unsupported extensions are skipped.

**Stories:**
- `MED-UC01` [P1] Import worker moves photos into the library (MED-R04, MED-R05)
  - Given /import/2024/a.jpg, when import runs with Move, then the file lands in originals/2024/a.jpg, the source is removed and the photo is indexed
  - Given a .jpg whose bytes are actually a text file, when import scans it, then it is diverted to refused files
- `MED-UC02` [P1] Thumbnails generated on demand and cached (MED-R01)
  - Given a newly indexed photo, when thumbs are requested, then sized derivatives exist and subsequent requests are served from cache
  - Given a related sidecar file, when thumbs generate, then it does not own separate generated sidecars
- `MED-UC03` [P1] Cleanup removes orphans after files were deleted externally (MED-R07)
  - Given a photo whose original file was deleted on disk, when cleanup runs, then the index entry and its thumbnails are removed
- `MED-UC04` [P2] Video gets an AVC playback sidecar (MED-R02, MED-R03)
  - Given an H.265 video, when playback is requested, then a single AVC transcode sidecar is created and reused by all consumers
  - Given the destination sidecar already has content, when conversion runs without force, then it is not overwritten
- `MED-UC05` [P2] Import aborts on low disk space (MED-R08)
  - Given free space below the configured reserve, when index starts, then it aborts before processing files

## Non-functional
- `NF01` All timestamps are stored as instants; capture date resolves through a source-priority chain recorded in TakenSrc.
- `NF02` Indexing is idempotent - IndexedAt is immutable once set and re-indexing only refreshes CheckedAt.
- `NF03` Media pipeline never overwrites non-empty files without an explicit force flag.
- `NF04` Database dialects supported are SQLite (default), MariaDB/MySQL and experimental PostgreSQL via GORM.
- `NF05` Vision workloads are scheduled through configurable filters so CPU/GPU cost is controllable per instance.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 8b096e4 on develop; coverage is partial (library domains, not UI or cluster internals).
- `A02` Album permission bits follow the upstream bitmask order none/view/react/comment/upload/edit/share/all.

## Constraints
- **team**: na: upstream community project maintained by PhotoPrism contributors, no fixed delivery team
- **deadline**: na: continuous-release open-source project with no fixed deadline
- **budget_monthly**: na: self-hosted software; storage and compute cost is borne by each deployment operator
- **infra_allowed**: ['MariaDB or MySQL database', 'local filesystem or mounted storage for originals, sidecars and thumbnails', 'ONNX runtime for vision labels and face recognition', 'ffmpeg/ffprobe for video probing and transcoding sidecars', 'OAuth2/OIDC providers and SMTP server']
- **infra_forbidden**: ['databases other than the MySQL family', 'proprietary or SaaS-only dependencies']

## Technical plan
- **api**: Go monolith exposing REST API, WebDAV and OAuth2 endpoints
- **orm**: native SQL layer over MariaDB/MySQL with migrations
- **media**: filesystem originals plus generated thumbnails and video sidecars via ffmpeg
- **vision**: ONNX runtime models for labels, face detection/clustering, NSFW and captions
- **jobs**: in-process background scheduler for indexing, import, cleanup and vision tasks
- `D01` Single Go monolith serving API, WebDAV and background workers
  - because: one binary keeps self-hosted installs simple and shares the index in memory
  - rejected: microservices split per media pipeline stage
  - accepted_loss: indexing, vision and API share one process and its memory budget
  - revisit_when: library size or vision throughput exceeds single-node capacity
- `D02` In-process job scheduler instead of an external broker
  - because: indexing and cleanup are sequential per library and an external queue adds ops cost
  - rejected: external message broker for internal jobs
  - accepted_loss: jobs pause during restarts and upgrades
  - revisit_when: multi-node cluster mode needs distributed job claiming
- `D03` Content-addressed file layout with hash-based duplicate detection
  - because: exact duplicates are keyed by file name, root, content hash, size and mod time (PHO-R07)
  - rejected: perceptual-hash-only deduplication
  - accepted_loss: visually identical files with different bytes are not deduplicated
  - revisit_when: users demand near-duplicate detection

## Data model
- **User**: uid, name, email, role, scope, superAdmin, canLogin, expiresAt, webdav, mcp, basePath, uploadPath, verifiedAt
  - userUid -> Session (one-to-many)
  - userUid -> Client (one-to-many)
  - userUid -> UserShare (one-to-many)
  - userUid -> AlbumUser (one-to-many)
  - createdBy -> Album (one-to-many)
- **Session**: id, userUid, clientUid, authProvider, authMethod, authScope, grantType, expires, timeout, lastActive, loginIp
  - userUid -> User (many-to-one)
  - clientUid -> Client (many-to-one)
- **Client**: uid, userUid, name, role, type, url, authProvider, authScope, authExpires, secretHash
  - userUid -> User (many-to-one)
- **UserShare**: userUid, shareUid, perm, expiresAt
  - userUid -> User (many-to-one)
  - shareUid -> Album (many-to-one)
- **Passcode**: hash, enabled
- **Album**: uid, parentUid, slug, path, type, title, filter, order, state, favorite, private, thumb, createdBy, publishedAt, deletedAt
  - parentUid -> Album (many-to-one)
  - createdBy -> User (many-to-one)
  - albumUid -> PhotoAlbum (one-to-many)
  - shareUid -> UserShare (one-to-many)
  - uid -> AlbumUser (one-to-many)
- **PhotoAlbum**: photoUid, albumUid
  - photoUid -> Photo (many-to-one)
  - albumUid -> Album (many-to-one)
- **AlbumUser**: uid, userUid, teamUid, perm
  - userUid -> User (many-to-one)
  - uid -> Album (many-to-one)
- **File**: uid, photoUid, fileName, fileType, fileRoot, fileSidecar, fileMissing, fileHash, fileSize, filePrimary, fileCodec
  - photoUid -> Photo (many-to-one)
- **Job**: kind, status, progress
- **ImportJob**: path, move, removeExisting
- **Thumb**: sizeName, width, height, url
- **Photo**: uid, uuid, takenAt, takenSrc, photoType, typeSrc, title, titleSrc, caption, favorite, private, scan, stack, placeId, cellId, country, year, month, day, quality, faces, indexedAt, checkedAt, deletedAt
  - photoUid -> File (one-to-many)
  - photoUid -> PhotoLabel (one-to-many)
  - photoUid -> PhotoAlbum (one-to-many)
  - placeId -> Place (many-to-one)
  - cellId -> Cell (many-to-one)
- **Details**: cameraId, lensId, iso, exposure, focalLength, resolution, duration
  - photoUid -> Photo (one-to-one)
- **Duplicate**: fileName, fileRoot, fileHash, fileSize, modTime
- **Label**: uid, slug, customSlug, name, favorite, priority, nsfw, description, notes, photoCount, deletedAt
  - labelUid -> PhotoLabel (one-to-many)
- **PhotoLabel**: photoUid, labelUid, uncertainty, labelSrc
  - photoUid -> Photo (many-to-one)
  - labelUid -> Label (many-to-one)
- **Subject**: uid, type, src, slug, name, alias, birthday, about, favorite, hidden, private, excluded, verified, photoCount, deletedAt
  - subjUid -> Face (one-to-many)
- **Face**: id, src, kind, hidden, subjUid, samples, collisions, embedModel, matchedAt
  - subjUid -> Subject (many-to-one)
- **Place**: uid, name, countryCode
  - placeId -> Photo (one-to-many)
  - cellId -> Cell (one-to-many)
- **Cell**: id, center, radius
  - cellId -> Photo (one-to-many)

## Contracts
- Contract `rest-api` [http] photos -> photoprism web client -> WebDAV clients (PHO-R01, PHO-R05, ALB-R06, AUT-R08)
  - idempotency: GET endpoints are read-only; mutations use uid-keyed resources and reject duplicates
- Contract `webdav` [http] access-control -> WebDAV clients (AUT-R04, AUT-R09)
  - idempotency: WebDAV verbs are gated per user by the webdav flag plus role resource permissions
- Contract `oauth2-clients` [http] OAuth2/OIDC providers -> access-control (AUT-R02, AUT-R03, AUT-R10)
  - idempotency: clients authenticate via OAuth2 grants; session records store provider, method, scope and grant type
- Contract `indexing-job` [job] media-pipeline -> photos (PHO-R05, MED-R03, MED-R04, MED-R07, MED-R08)
  - idempotency: IndexedAt is set once and never reset; re-checks only refresh CheckedAt (PHO-R05)
  - on_failure: insufficient disk space aborts index and import runs early; cleanup removes orphaned entries (MED-R07, MED-R08)
- Contract `vision-jobs` [job] subjects -> photos (PHO-R09, PHO-R11, SUB-R01, SUB-R03, MED-R09)
  - idempotency: vision tasks skip photos that already have model-generated labels unless regeneration is forced (PHO-R09)
  - on_failure: jobs wait for face-model migrations to finish before touching face data (MED-R09)
- Contract `album-shares` [http] albums -> photoprism web client (ALB-R04, ALB-R05, AUT-R05)
  - idempotency: share links carry a permission bitmask and expiry; permission checks resolve through the ACL rules matrix

---
Gate status: OK
