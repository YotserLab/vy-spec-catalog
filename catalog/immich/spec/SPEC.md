# Spec (generated; do not edit)

**Self-hosted photo and video management system that backs up, organizes and serves personal media libraries with ML-powered search, sharing and multi-client access.**  (size L)

**Users:** admin: Server administrator who configures the instance, manages users and runs system maintenance; user: Authenticated person who owns a personal library of assets and shares selected media with others; shared_guest: Unauthenticated visitor who accesses media through a shared link with limited capabilities; api_client: External app or script authenticating with an API key for the same user; partner: Another registered user with whom the user has an explicit bidirectional asset-sharing relationship; album_owner: User acting with the owner role on a specific album; album_editor: User acting with the editor role on a specific album; album_viewer: User acting with the viewer role on a specific album

**Scope:** User accounts, authentication methods and sessions; Asset lifecycle from upload through trash to permanent deletion, including deduplication; Albums with owner/editor/viewer roles and album asset membership; External libraries that import media from mounted folders or network shares; Partners and shared links as the two sharing mechanisms; Facial recognition producing people and searchable face embeddings; Tags with hierarchical closure and asset stacks for burst sequences; Timeline and on-this-day/birthday memories plus smart search; Background job pipeline that processes uploads asynchronously

**Out of scope:** Web, mobile and CLI client internals beyond the API contracts they consume; Machine-learning model training and ONNX runtime internals; Video transcoding codec details beyond job lifecycle; i18n translation files, documentation site and marketing assets; Mobile-specific offline sync and native Rust core

## users-auth (USR) - User accounts, authentication methods (password, OAuth, passkey, mobile code), sessions, API keys and the admin flag.
- **User**: email, name, is_admin, status, profile, oauth_id, should_change_password
- **Session**: token, device_type, device_os, expires_at, updated_at
- **ApiKey**: name, permissions, expires_at
- **AuthChallenge**: type, expires_at, data
- States User: absent -> active -> removing -> deleted
- `USR-R01` A user is identified by a unique email address and stores an optional OAuth provider id used to link external identities.
- `USR-R02` Authentication supports password login, OAuth callback, WebAuthn passkey and a mobile-app login code challenge.
- `USR-R03` Successful authentication issues a session token; sessions carry device metadata and expire after a configurable lifetime.
- `USR-R04` API keys are issued per user with a permission subset and optional expiration; requests authenticate as that user with the key's permissions.
- `USR-R05` The first registered user on a fresh instance is automatically promoted to admin; subsequent users are regular users.
- `USR-R06` A user with is_admin true can perform administrative endpoints such as user management and system config; all others get forbidden.
- `USR-R07` User deletion is asynchronous: the user enters status removing, owned assets are queued for deletion, then the account reaches deleted.
- `USR-R08` A user may change their own password and is optionally forced to change it on next login when should_change_password is set.
- `USR-R09` Login challenges (passkey registration, passkey authentication, app login) are single-use and expire after a short TTL.
- `USR-R10` OAuth sign-in maps provider profile claims to user attributes; an existing OAuth id reuses the same user account.
- `USR-R11` Sessions can be listed and revoked individually or all at once by the owning user.
- `USR-R12` Users can update their own profile fields (name, avatar, password) but cannot change is_admin or status.
- `USR-R13` Registration can be restricted by admin configuration; when signup is disabled, new accounts cannot be created publicly.
- `USR-R14` A new user starts with empty libraries; usage statistics and storage quota tracking are computed from owned assets.
- `USR-R15` Authenticated requests resolve to an AuthDto carrying the user and its effective permissions for the rest of the pipeline.

**Stories:**
- `USR-UC01` [P1] New user registers and logs in to reach their empty library (USR-R01, USR-R02, USR-R03, USR-R05)
  - Given a fresh instance, when the first user signs up with email and password, then the account is created and flagged admin
  - Given valid credentials, when the user logs in, then a session token is returned and subsequent requests are authenticated
- `USR-UC02` [P1] User manages API keys for external tooling (USR-R04)
  - Given an authenticated user, when they create an API key with read permissions, then requests bearing the key act as that user
- `USR-UC03` [P2] Admin deletes a user account (USR-R06, USR-R07)
  - Given an admin, when they delete a user, then the user enters removing state and owned assets are queued for deletion
- `USR-UC04` [P3] User revokes an active session (USR-R11)
  - Given an active session, when the user deletes it, then its token no longer authenticates

## assets (AST) - Asset lifecycle: upload, metadata extraction, checksums/deduplication, trash and restore, permanent deletion and file organization.
- **Asset**: owner_id, type, status, device_id, device_asset_id, file_created_at, local_date_time, duration, checksum, original_path, resized_path
- **AssetFile**: type, path, size
- **AssetJobStatus**: smart_search, ocr, duplicate_detection, faces
- States Asset: absent -> active -> trashed -> deleted
- `AST-R01` An asset has type image or video and is owned by exactly one user; only the owner (or admin) may mutate or delete it.
- `AST-R02` Upload creates the asset in a pending state with file bytes stored under the upload storage folder; metadata jobs enrich it asynchronously.
- `AST-R03` Each file is identified by checksum and file type (original, resized, preview, thumbnail); duplicate checksums may coexist as separate assets.
- `AST-R04` Device-scoped upload uses deviceId plus deviceAssetId for idempotency so retried mobile uploads do not create duplicates.
- `AST-R05` Moving an asset to trash sets status trashed and records deletedAt; trashed assets are excluded from normal listings.
- `AST-R06` Restore returns a trashed asset to active status and clears the trash timestamp.
- `AST-R07` Trashed assets older than the configured trash retention window are automatically queued for permanent deletion.
- `AST-R08` Permanent deletion is asynchronous: the asset status becomes deleted, files are removed from storage by a background job and audit rows remain.
- `AST-R09` Batch operations (trash, restore, delete) apply atomically per asset and report per-item results for large requests.
- `AST-R10` Asset metadata such as EXIF, location, duration and embedded preview is extracted by background jobs, never synchronously during upload.
- `AST-R11` Asset visibility to non-owners comes only through albums, partners or shared links; there is no public asset URL.
- `AST-R12` Download of original or resized files requires the asset.download permission resolved through the same ACL as viewing.
- `AST-R13` Asset edit history (non-destructive edits like rotation or crop) is stored as separate edit records with generated preview files.
- `AST-R14` Usage statistics such as asset count, storage size and timeline counts are computed per user for quota display.
- `AST-R15` Stack and album membership are separate associations; removing an asset from an album never changes its ownership or status.

**Stories:**
- `AST-UC01` [P1] User uploads a photo and it becomes searchable after background processing (AST-R02, AST-R10)
  - Given an upload request with file bytes, when accepted, then the asset exists pending and a processing job is queued
  - Given processing completes, when the user lists assets, then metadata such as date and dimensions is populated
- `AST-UC02` [P1] User trashes and restores an asset within the retention window (AST-R05, AST-R06, AST-R07)
  - Given an active asset, when trashed then restored before expiry, then it returns to active and remains listed
  - Given an asset trashed longer than the configured window, when the cleanup job runs, then it is permanently deleted
- `AST-UC03` [P2] Mobile client retries an interrupted upload idempotently (AST-R04)
  - Given a deviceAssetId already uploaded, when the client retries with the same id, then the existing asset is returned without duplication
- `AST-UC04` [P2] User deletes assets permanently (AST-R08, AST-R09)
  - Given trashed assets, when the user confirms permanent deletion, then each asset transitions to deleted and files are cleaned asynchronously

## albums (ALB) - Album CRUD, owner/editor/viewer membership roles, album asset ordering and activity feed, album-level sharing and downloads.
- **Album**: album_name, description, owner_id, album_thumbnail_asset_id, is_activity_enabled, is_pinned, order, deleted_at
- **AlbumUser**: user_id, role, is_owner
- **AlbumAsset**: asset_id, order
- States Album: absent -> active -> deleted
- `ALB-R01` Every album has exactly one owner user; the owner can transfer ownership to another member.
- `ALB-R02` Album members carry a role of owner, editor or viewer; only owner and editor may add or remove assets.
- `ALB-R03` Viewers can read album contents and download assets but cannot modify membership, metadata or asset list.
- `ALB-R04` Album membership is many-to-many with users; removing a member revokes their access immediately.
- `ALB-R05` Album deletion is soft (deletedAt) and cascades removal of album_user and album_asset rows.
- `ALB-R06` Album assets store an explicit order value so manual sorting persists across clients.
- `ALB-R07` An album may designate one asset as its cover thumbnail, validated to be a member of the album.
- `ALB-R08` Activity feed records album events (asset added, member invited) when isActivityEnabled is true.
- `ALB-R09` Albums support bulk asset addition and removal; duplicate adds of the same asset are idempotent.
- `ALB-R10` Users may pin albums for personal ordering; pinning is per-user metadata, not shared.
- `ALB-R11` Album statistics such as asset count and storage usage are computed on demand.
- `ALB-R12` Adding an asset to an album does not copy it; the same asset can belong to many albums.
- `ALB-R13` Only the owner may delete the album or change its sharing settings; editors cannot delete.
- `ALB-R14` Album names default to "Untitled Album" and are free text limited only by storage constraints.
- `ALB-R15` Inviting a user to an album creates an album_user row and triggers a notification to the invitee.

**Stories:**
- `ALB-UC01` [P1] User creates an album and invites members with roles (ALB-R01, ALB-R02, ALB-R04, ALB-R15)
  - Given a user, when they create an album and add a viewer member, then the member can read but not edit
  - Given an editor member, when they add assets, then members see the new assets in order
- `ALB-UC02` [P1] User organizes assets into an album with manual ordering (ALB-R06, ALB-R09, ALB-R12)
  - Given album assets, when the user reorders them, then the new order persists and duplicates are not created
- `ALB-UC03` [P2] Owner deletes an album without deleting the underlying assets (ALB-R05)
  - Given an album with assets, when the owner deletes it, then membership rows are removed but assets remain owned by their users

## libraries (LIB) - External libraries that scan mounted folders or network shares, import new media as assets and track offline/imported state.
- **Library**: name, owner_id, import_paths, exclusion_patterns, concurrency, scan
- **LibraryAsset**: asset_id, path, status
- States Library: absent -> active -> deleting
- States LibraryAsset: absent -> discovered -> imported -> offline | deleted
- `LIB-R01` A library belongs to one user and groups one or more import paths on the server filesystem or network shares.
- `LIB-R02` Scan jobs walk import paths recursively and create LibraryAsset entries for discovered files.
- `LIB-R03` Newly discovered files are imported as assets owned by the library owner, reusing the normal upload pipeline.
- `LIB-R04` Files already imported are matched by checksum or path so rescans do not duplicate assets.
- `LIB-R05` Exclusion patterns defined on the library skip matching paths during scans.
- `LIB-R06` Library assets track an offline state when their source file disappears from the import path.
- `LIB-R07` Deleting a library optionally deletes its imported assets or only the library record; the choice is explicit.
- `LIB-R08` Scan concurrency is configurable per library to bound filesystem and database load.
- `LIB-R09` Library changes (import, offline, online, refresh) are recorded so clients can react to membership changes.
- `LIB-R10` A library cannot be scanned while a previous scan is still running; scans are serialized per library.
- `LIB-R11` Imported assets keep their original file path metadata so sidecar writes and edits stay consistent.
- `LIB-R12` Library statistics expose counts of imported and offline assets for the owner.
- `LIB-R13` Only the owner may modify import paths, exclusions or trigger scans; admins have read access only.
- `LIB-R14` Removing a single library asset marks it offline without deleting the underlying imported asset.
- `LIB-R15` Library deletion is asynchronous through a check-then-delete job pair to handle large libraries safely.

**Stories:**
- `LIB-UC01` [P1] User creates a library pointing at a mounted folder and imports its photos (LIB-R01, LIB-R02, LIB-R03, LIB-R04)
  - Given a mounted folder, when the user creates a library and scans, then each media file becomes an owned asset
  - Given the same import paths, when the scan repeats, then unchanged files are not imported again
- `LIB-UC02` [P2] Source file removed from the mount goes offline (LIB-R06, LIB-R09)
  - Given an imported library asset, when the file disappears from the import path, then its library status becomes offline
- `LIB-UC03` [P3] User deletes a library and chooses asset disposition (LIB-R07, LIB-R15)
  - Given a library, when the owner deletes it with asset deletion chosen, then a background job removes assets and the library record

## sharing (SHR) - Two sharing mechanisms: partners (user-to-user bidirectional sharing) and shared links (token URLs for albums or individual assets with scoped capabilities).
- **Partner**: shared_by_id, shared_with_id
- **SharedLink**: key, type, album_id, description, expires_at, allow_upload, allow_download, show_exif, password, slug
- **SharedLinkAsset**: shared_link_id, asset_id
- States Partner: absent -> active -> removed
- States SharedLink: absent -> active -> expired | revoked
- `SHR-R01` A partner relationship is a directed pair (sharedById, sharedWithId) between two registered users; creating a duplicate pair is rejected.
- `SHR-R02` Partner sharing is directional: the sharedBy user exposes their timeline assets to sharedWith, who may also share back only by creating the reverse pair.
- `SHR-R03` Removing a partner revokes access immediately and notifies both sides through resource-change events.
- `SHR-R04` A shared link is identified by an unguessable key and optionally a human-readable unique slug.
- `SHR-R05` A shared link targets either a whole album or an explicit set of individual assets via shared_link_asset rows.
- `SHR-R06` Links can expire at a configured timestamp; expired links reject all access.
- `SHR-R07` Links support an optional password that must be verified before content is served.
- `SHR-R08` allowDownload=false hides download affordances; allowUpload=true lets guests add assets to an album link; showExif=false strips EXIF from responses.
- `SHR-R09` Only the link creator (or admin) may update or delete the link; guests cannot enumerate other links.
- `SHR-R10` Partner asset visibility is computed live: assets added after the partnership are visible without re-sharing.
- `SHR-R11` Shared link asset sets are fixed at creation for individual links; album links reflect current album membership.
- `SHR-R12` Guest uploads through a link create assets owned by the link creator, not the guest.
- `SHR-R13` Deleting the underlying album or assets invalidates the corresponding link content without deleting the link row.
- `SHR-R14` Both mechanisms record audit entries so the owner can review who accessed shared content.
- `SHR-R15` Shared link responses are rate-limited and never expose owner identity beyond what the link settings allow.

**Stories:**
- `SHR-UC01` [P1] User shares an album via a password-protected expiring link (SHR-R04, SHR-R05, SHR-R06, SHR-R07, SHR-R08)
  - Given an album, when the owner creates a link with password and expiry, then guests must authenticate and see only allowed fields
  - Given an expired link, when a guest requests it, then access is denied
- `SHR-UC02` [P1] Two users establish partner sharing (SHR-R01, SHR-R02, SHR-R03)
  - Given user A adds user B as partner, when B views timeline, then A's assets are visible to B but not vice versa
- `SHR-UC03` [P2] Guest uploads a photo through an album shared link (SHR-R08, SHR-R12)
  - Given an album link with allowUpload, when a guest submits a file, then the asset is created owned by the link creator

## people-faces (PPL) - Facial recognition pipeline producing Person and PersonGroup records, merge/assign strategies and searchable face embeddings.
- **Person**: owner_id, name, thumbnail_path, is_hidden, birth_date
- **PersonUser**: person_id, user_id
- **PersonGroup**: owner_id, name, person_ids
- **Face**: asset_id, person_id, embedding, bbox
- States Person: absent -> detected -> named -> merged | hidden
- States Face: absent -> detected -> assigned -> reassigned
- `PPL-R01` Face detection jobs produce Face records with bounding boxes and embeddings for each detected face in an asset.
- `PPL-R02` Detected faces are clustered into Person records owned by the asset owner; unnamed people default to generated labels.
- `PPL-R03` A person may be renamed, hidden from the people page, assigned a birth date or merged into another person.
- `PPL-R04` Person merge is destructive: faces and asset links move to the surviving person and the merged record is removed.
- `PPL-R05` Face reassignment lets the owner move a single face to a different person or mark it as not-a-person.
- `PPL-R06` PersonGroup clusters group multiple people (e.g. a family) for bulk operations like album creation.
- `PPL-R07` Face search compares a query embedding against stored embeddings and returns the closest matching assets.
- `PPL-R08` People pages list only the requesting user's persons; there is no cross-user person visibility.
- `PPL-R09` Person thumbnails are generated from the highest-quality face crop and stored under the profile storage folder.
- `PPL-R10` Hiding a person excludes them from the default people listing without deleting face data.
- `PPL-R11` Facial recognition state is tracked per user so bulk jobs can be queued and resumed.
- `PPL-R12` Person updates support a strategy of self-only versus everyone-shared-with-partners.
- `PPL-R13` Face detection runs as a queue-all-then-per-asset job pair so new uploads are processed incrementally.
- `PPL-R14` Deleting a person removes its face assignments but never deletes the underlying assets.
- `PPL-R15` Person audit rows record merges, renames and assignments for history reconstruction.

**Stories:**
- `PPL-UC01` [P1] User names a detected person and sees all their photos (PPL-R02, PPL-R03, PPL-R08)
  - Given detected faces clustered as unnamed people, when the user names one, then assets containing that face are listed under the person
- `PPL-UC02` [P1] User merges two duplicate person records (PPL-R04)
  - Given two person records for the same human, when merged, then all faces belong to the survivor and the duplicate is gone
- `PPL-UC03` [P2] User searches by face similarity (PPL-R07)
  - Given a face crop query, when searched, then assets are returned ordered by embedding similarity
- `PPL-UC04` [P3] User creates a person group and generates an album (PPL-R06)
  - Given a person group, when the user requests an album, then an album containing all group members' assets is created

## tags-stacks (TAG) - User-defined tags with hierarchical closure, asset-tag many-to-many links, stacks for burst sequences and duplicate detection.
- **Tag**: owner_id, value, parent_id, color
- **TagAsset**: tag_id, asset_id
- **TagClosure**: ancestor_id, descendant_id, depth
- **Stack**: owner_id, primary_asset_id, asset_ids
- **AssetJobStatus**: duplicate_detection
- States Tag: absent -> active -> deleted
- States Stack: absent -> active -> dissolved
- `TAG-R01` Tags are owned by a user, identified by a unique value per owner, and support an optional parent for hierarchy.
- `TAG-R02` Tag hierarchy is materialized in a closure table so querying all assets under a tag subtree is a single join.
- `TAG-R03` Moving a tag under a new parent rewrites closure rows so descendants keep correct ancestor paths.
- `TAG-R04` Tag deletion removes the tag, its closure rows and all tag_asset links; assets themselves are untouched.
- `TAG-R05` Tag colors are optional visual hints stored on the tag for client rendering.
- `TAG-R06` An asset may carry many tags and a tag may label many assets; adding the same pair twice is idempotent.
- `TAG-R07` Stack groups assets captured in burst sequences; one asset is designated primary and others reference it.
- `TAG-R08` Dissolving a stack removes the grouping but keeps every asset and its tags intact.
- `TAG-R09` Stacks are auto-suggested from capture timestamps and can be manually created or edited.
- `TAG-R10` Duplicate detection compares checksums and perceptual similarity to flag likely duplicate assets per user.
- `TAG-R11` Duplicate detection is opt-in per user through a queue job and results are advisory, never auto-deleted.
- `TAG-R12` Tag and stack listings are scoped to the requesting user; no cross-user tag visibility exists.
- `TAG-R13` Bulk tag assignment applies the same tag set to many assets atomically per asset.
- `TAG-R14` Renaming a tag updates the value while preserving id, color, hierarchy position and asset links.
- `TAG-R15` Audit rows record tag creation, rename, hierarchy moves and deletions for each owner.

**Stories:**
- `TAG-UC01` [P1] User tags assets and filters by tag subtree (TAG-R01, TAG-R02, TAG-R06)
  - Given a parent tag with children, when the user filters by the parent, then assets tagged with descendants are included
- `TAG-UC02` [P2] User groups burst photos into a stack (TAG-R07, TAG-R08)
  - Given consecutive burst assets, when stacked, then one primary represents the group and dissolving restores individual assets
- `TAG-UC03` [P3] User reviews detected duplicates (TAG-R10, TAG-R11)
  - Given duplicate detection enabled, when the job completes, then likely duplicates are listed for manual review without deletion

## memories-timeline (MEM) - Timeline views over assets by capture date, generated memories (on-this-day, birthday) and memory asset groupings.
- **Memory**: owner_id, type, data, seen_at, algorithm
- **MemoryAsset**: memory_id, asset_id
- **TimelineBucket**: time_bucket, asset_count
- States Memory: generated -> seen | dismissed
- `MEM-R01` Timeline buckets group a user's assets by capture date so clients render a chronological photo grid.
- `MEM-R02` Assets without a valid capture date fall back to file creation time for timeline placement.
- `MEM-R03` Memory generation jobs periodically produce candidate memories per user from their asset history.
- `MEM-R04` On-this-day memories surface assets captured on the same calendar date in previous years.
- `MEM-R05` Birthday memories surface photos of a person leading up to their stored birth date.
- `MEM-R06` Each memory links one or more assets through memory_asset rows and carries a type and algorithm version.
- `MEM-R07` Marking a memory as seen records seenAt so it is not resurfaced as new.
- `MEM-R08` Memory cleanup jobs remove memories whose assets were deleted or trashed beyond recovery.
- `MEM-R09` Memory state per user is tracked so generation resumes incrementally after interruptions.
- `MEM-R10` Only the owner can see, update or delete their memories; memories are never shared via partners.
- `MEM-R11` Timeline and memory queries exclude trashed and deleted assets.
- `MEM-R12` Memory ordering supports configurable sort and pagination for infinite-scroll clients.
- `MEM-R13` Calendar heatmap statistics aggregate asset counts per day for activity visualization.
- `MEM-R14` Memory generation respects user configuration that can disable automatic memories.
- `MEM-R15` Audit rows record memory creation and dismissal events per owner.

**Stories:**
- `MEM-UC01` [P1] User browses the timeline and sees a new on-this-day memory (MEM-R01, MEM-R03, MEM-R04, MEM-R07)
  - Given assets from previous years, when the timeline loads, then an on-this-day memory appears and is marked seen after viewing
- `MEM-UC02` [P2] User gets a birthday memory for a known person (MEM-R05)
  - Given a person with a birth date, when the date approaches, then a birthday memory collects their photos
- `MEM-UC03` [P3] User views calendar activity heatmap (MEM-R13)
  - Given asset history, when the heatmap is requested, then per-day counts are returned for the visible range

## search-processing (SRH) - Asynchronous processing pipeline: BullMQ job queues, smart search and OCR text indexing, sidecar file writing and storage migrations.
- **Job**: name, queue, data, status
- **Workflow**: owner_id, name, triggers, steps
- **WorkflowStep**: workflow_id, type, config
- **SmartSearch**: asset_id, embedding
- **Ocr**: asset_id, text, bbox
- States Job: queued -> active -> completed | failed | delayed
- States Workflow: draft -> active -> paused | archived
- `SRH-R01` Every background task is a named job dispatched to a typed queue; each job name has exactly one registered handler enforced at startup.
- `SRH-R02` Jobs are idempotent: re-queuing the same work item does not corrupt state, and failed jobs retry with backoff.
- `SRH-R03` Queue-all job names enqueue per-asset child jobs so bulk operations fan out without blocking the API.
- `SRH-R04` Job completion can chain follow-up jobs (e.g. thumbnails then video encode) through an onDone callback registry.
- `SRH-R05` Smart search embeds asset metadata and visual content into searchable vectors populated by a dedicated job.
- `SRH-R06` OCR jobs extract text regions with bounding boxes so assets are findable by visible text.
- `SRH-R07` Natural-language search queries are embedded and matched against stored embeddings to rank assets.
- `SRH-R08` Sidecar jobs write metadata back into original media files or companion files when configured.
- `SRH-R09` Storage template migrations move files between storage folder layouts without data loss, tracked per file.
- `SRH-R10` Integrity report jobs checksum stored files against the database to detect corruption or missing objects.
- `SRH-R11` Workflows let users define event-triggered automation (e.g. on asset upload) composed of typed steps.
- `SRH-R12` Workflow triggers fire on asset lifecycle events and execute steps asynchronously like manual jobs.
- `SRH-R13` Job status per asset tracks which processing stages (smart search, OCR, faces, duplicates) completed.
- `SRH-R14` Maintenance mode pauses non-essential queues while allowing admin operations to continue.
- `SRH-R15` Admins can manually queue named jobs (e.g. re-encode video, regenerate thumbnails) for specific assets.

**Stories:**
- `SRH-UC01` [P1] Newly uploaded asset is processed end-to-end by the pipeline (SRH-R01, SRH-R03, SRH-R04, SRH-R13)
  - Given a new asset, when upload completes, then thumbnail, metadata, faces and smart-search jobs run and statuses update
- `SRH-UC02` [P1] User searches assets by natural language (SRH-R05, SRH-R07)
  - Given indexed assets, when the user submits a text query, then matching assets are returned ranked by similarity
- `SRH-UC03` [P2] User creates a workflow triggered on upload (SRH-R11, SRH-R12)
  - Given a workflow with an asset-upload trigger, when a matching asset arrives, then its steps execute asynchronously
- `SRH-UC04` [P3] Admin runs a storage migration after upgrade (SRH-R09)
  - Given a new storage template, when the migration job runs, then files are moved and database paths updated atomically per file

## Non-functional
- `NF01` Uploads of large files are streamed to storage and registered as pending assets before background processing completes their metadata.
- `NF02` Every mutating operation writes audit rows so asset, album, user and person history is reconstructable.
- `NF03` Fine-grained permissions are evaluated per request; shared resources enforce their own ACLs in addition to the caller's permissions.
- `NF04` Background jobs are idempotent and retryable; queue handlers are registered exactly once per job name at startup.
- `NF05` The REST API is versioned and documented through an OpenAPI spec shared by web, mobile and SDK clients.
- `NF06` External integrations (OAuth providers, SMTP, Apprise notifications, machine-learning service, reverse geocoding) are optional and configured per deployment.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream immich-app/immich at commit c1e251705ec8afb817fea0514f0b3c5cc1664289 on branch main.
- `A02` Coverage focuses on the NestJS server domain model and business rules; client apps and ML internals are out of scope.
- `A03` Asset status lifecycle is modeled as active, trashed and deleted; permanent removal is a background job, not an immediate delete.
- `A04` Admin capabilities are modelled as a flag on the user plus maintenance-scoped permissions rather than a separate role entity.

## Constraints
- **team**: na: catalog spec; upstream maintained by the immich-app open-source community
- **deadline**: na: catalog spec extracted from upstream, not a delivery project
- **budget_monthly**: na: open-source self-hosted; only infrastructure costs apply
- **infra_allowed**: ['docker-compose self-hosted stack (server, PostgreSQL+pgvector, Redis/Valkey, machine-learning)', 'S3-compatible or filesystem object storage for media files', 'OAuth providers and SMTP for notifications']
- **infra_forbidden**: ['serverless-only deployment (long-running API, workers and ML service are required)']

## Technical plan
- **api**: NestJS (TypeScript) server exposing REST and WebSocket endpoints, Prisma ORM over PostgreSQL
- **database**: PostgreSQL with pgvector/vectorchord extensions for embeddings and full-text search
- **queue**: BullMQ on Redis (Valkey) for all background jobs
- **ml**: Python FastAPI machine-learning service running CLIP/face models (PyTorch/ONNX)
- **clients**: React web SPA, Flutter mobile apps consuming the REST API and websockets
- **storage**: filesystem or S3-compatible object storage for media and thumbnails
- `D01` Run every background task as a named BullMQ job on Redis queues
  - because: the asset pipeline (thumbnails, OCR, faces, duplicates, library scans) is long-running and resumable; SRH-R01 to SRH-R04 model exactly this
  - rejected: in-process worker threads inside the API
  - accepted_loss: an extra Redis service and job-state bookkeeping
  - revisit_when: constraints require a single process without external services
- `D02` Keep machine learning in a separate Python service
  - because: face detection, CLIP embeddings and OCR need PyTorch models that do not run inside the Node.js API
  - rejected: running ONNX models inside the NestJS process
  - accepted_loss: a second deployable with its own model weights and GPU/CPU sizing
  - revisit_when: constraints forbid running a second service or model runtime is replaced by an external API
- `D03` Store search embeddings in PostgreSQL via pgvector/vectorchord
  - because: NF-scale self-hosting favors one database; vector search shares backups and transactions with metadata
  - rejected: a dedicated vector database (e.g. Qdrant/Weaviate)
  - accepted_loss: index tuning limits at very large libraries
  - revisit_when: vector query latency or recall degrades at target library sizes
- `D04` Deduplicate uploads by checksum and make device uploads idempotent via deviceId+deviceAssetId
  - because: mobile retries and library rescans must not create duplicate assets (AST-R03, AST-R04, LIB-R04)
  - rejected: trusting client-supplied uniqueness only
  - accepted_loss: checksum computation cost on large files
  - revisit_when: perceptual dedup replaces checksum dedup for near-identical media
- `D05` Enforce a fine-grained requireAccess permission matrix with shared-resource ACLs for albums, links and partners
  - because: assets have no public visibility; access is derived per request from ownership, album roles, partners and shared links (AST-R11)
  - rejected: role-only checks without resource-level ACLs
  - accepted_loss: permission resolution on every request
  - revisit_when: a policy engine externalizes these checks

## Data model
- **User**: email, name, is_admin, status, profile, oauth_id, should_change_password
- **Session**: token, device_type, device_os, expires_at, updated_at
  - user_id -> User (many-to-one)
- **ApiKey**: name, permissions, expires_at
  - user_id -> User (many-to-one)
- **AuthChallenge**: type, expires_at, data
- **Asset**: owner_id, type, status, device_id, device_asset_id, file_created_at, local_date_time, duration, checksum, original_path, resized_path
  - owner_id -> User (many-to-one)
- **AssetFile**: type, path, size
  - asset_id -> Asset (many-to-one)
- **AssetJobStatus**: smart_search, ocr, duplicate_detection, faces
  - asset_id -> Asset (one-to-one)
- **Album**: album_name, description, owner_id, album_thumbnail_asset_id, is_activity_enabled, is_pinned, order, deleted_at
  - owner_id -> User (many-to-one)
  - album_thumbnail_asset_id -> Asset (many-to-one)
- **AlbumUser**: user_id, role, is_owner
  - album_id -> Album (many-to-one)
  - user_id -> User (many-to-one)
- **AlbumAsset**: asset_id, order
  - album_id -> Album (many-to-one)
  - asset_id -> Asset (many-to-one)
- **Library**: name, owner_id, import_paths, exclusion_patterns, concurrency, scan
  - owner_id -> User (many-to-one)
- **LibraryAsset**: asset_id, path, status
  - library_id -> Library (many-to-one)
  - asset_id -> Asset (many-to-one)
- **Memory**: owner_id, type, data, seen_at, algorithm
  - owner_id -> User (many-to-one)
- **MemoryAsset**: memory_id, asset_id
  - memory_id -> Memory (many-to-one)
  - asset_id -> Asset (many-to-one)
- **TimelineBucket**: time_bucket, asset_count
- **Person**: owner_id, name, thumbnail_path, is_hidden, birth_date
  - owner_id -> User (many-to-one)
- **PersonUser**: person_id, user_id
  - person_id -> Person (many-to-one)
  - user_id -> User (many-to-one)
- **PersonGroup**: owner_id, name, person_ids
  - owner_id -> User (many-to-one)
- **Face**: asset_id, person_id, embedding, bbox
  - asset_id -> Asset (many-to-one)
  - person_id -> Person (many-to-one)
- **Job**: name, queue, data, status
- **Workflow**: owner_id, name, triggers, steps
  - owner_id -> User (many-to-one)
- **WorkflowStep**: workflow_id, type, config
  - workflow_id -> Workflow (many-to-one)
- **SmartSearch**: asset_id, embedding
  - asset_id -> Asset (many-to-one)
- **Ocr**: asset_id, text, bbox
  - asset_id -> Asset (many-to-one)
- **Partner**: shared_by_id, shared_with_id
  - shared_by_id -> User (many-to-one)
  - shared_with_id -> User (many-to-one)
- **SharedLink**: key, type, album_id, description, expires_at, allow_upload, allow_download, show_exif, password, slug
  - album_id -> Album (many-to-one)
  - user_id -> User (many-to-one)
- **SharedLinkAsset**: shared_link_id, asset_id
  - shared_link_id -> SharedLink (many-to-one)
  - asset_id -> Asset (many-to-one)
- **Tag**: owner_id, value, parent_id, color
  - owner_id -> User (many-to-one)
  - parent_id -> Tag (many-to-one)
- **TagAsset**: tag_id, asset_id
  - tag_id -> Tag (many-to-one)
  - asset_id -> Asset (many-to-one)
- **TagClosure**: ancestor_id, descendant_id, depth
  - ancestor_id -> Tag (many-to-one)
  - descendant_id -> Tag (many-to-one)
- **Stack**: owner_id, primary_asset_id, asset_ids
  - owner_id -> User (many-to-one)
  - primary_asset_id -> Asset (many-to-one)

## Contracts
- Contract `asset_upload_api` [http] assets -> mobile_app -> web_app (AST-R02, AST-R03, AST-R04)
  - idempotency: deviceId+deviceAssetId dedupe makes retried mobile uploads safe (AST-R04)
- Contract `background_job_pipeline` [queue] assets -> search-processing (SRH-R01, SRH-R02, SRH-R03, AST-R10)
  - idempotency: jobs are idempotent and re-queueing the same work item is safe (SRH-R02)
  - on_failure: failed jobs retry with backoff; per-asset job status tracks completion (SRH-R02, SRH-R13)
- Contract `ml_inference_service` [http] search-processing -> ml_service (SRH-R05, SRH-R06, PPL-R01, PPL-R07)
  - idempotency: embeddings and detections are recomputed deterministically per asset
- Contract `realtime_notifications` [event] assets -> web_app -> mobile_app (ALB-R08, SHR-R03, LIB-R09)
  - idempotency: na: websocket notifications are fire-and-forget; clients refetch state
  - on_failure: na: missed notifications are recovered by client refetch
- Contract `shared_link_access` [http] sharing -> shared_guests (SHR-R04, SHR-R05, SHR-R06, SHR-R07, SHR-R08)
  - idempotency: read-only content access keyed by unguessable link key
- Contract `library_scan` [job] libraries -> libraries (LIB-R02, LIB-R04, LIB-R05, LIB-R10)
  - idempotency: scans are serialized per library and matched by checksum/path so reruns do not duplicate (LIB-R04, LIB-R10)
  - on_failure: scan failures leave library assets marked offline until the next successful scan (LIB-R06)

---
Gate status: OK
