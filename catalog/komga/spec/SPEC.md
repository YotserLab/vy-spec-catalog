# Spec (generated; do not edit)

**Komga is a self-hosted comics, manga and ebook server that scans local folders, serves media to web readers and e-reader devices, and tracks per-user reading progress.**  (size L)

**Users:** admin: manages libraries, users, settings, scans and content metadata; reader: browses, streams and downloads books according to assigned library access and content restrictions; device: external reader apps (OPDS, Kobo, KOReader, Tachiyomi/Mihon) that sync progress

**Scope:** library scanning and lifecycle; series/books/media model; read progress and statuses; users and roles; library sharing and content restrictions; read lists and collections; device sync and OPDS feeds

**Out of scope:** file storage beyond the configured library roots; payments or subscriptions; multi-server federation; native mobile apps

## libraries (LIB) - Root folders configured by admins whose contents are periodically scanned to build the catalog.
- **Library**: id, name, root, scanOnStartup, scanInterval, scanCbx, scanPdf, scanEpub, scanForceModifiedTime, scanDirectoryExclusions, oneshotsDirectory, emptyTrashAfterScan, hashFiles, hashPages, hashKoreader, analyzeDimensions, unavailableDate
- `LIB-R01` Library names are unique; adding or renaming to an existing name fails with a duplicate-name error.
- `LIB-R02` Library root paths must not be nested inside or contain another library's root path.
- `LIB-R03` A library scans on startup only when scanOnStartup is enabled, and then periodically at the configured scanInterval (disabled, hourly, every 6/12h, daily, weekly).
- `LIB-R04` Each scan honors the enabled media-type flags: CBX/CBR via scanCbx, PDF via scanPdf and EPUB via scanEpub.
- `LIB-R05` Directories listed in scanDirectoryExclusions are skipped during a scan.
- `LIB-R06` Files under the configured oneshotsDirectory are imported as standalone books flagged as oneshots, outside series grouping.
- `LIB-R07` When the configured root folder is missing, the library is marked unavailable (unavailableDate set) and a LibraryUpdated event is published; a successful later scan clears it.
- `LIB-R08` Books and series that disappear from disk during a scan are soft-deleted; when emptyTrashAfterScan is enabled they are permanently deleted right after the scan.
- `LIB-R09` scanForceModifiedTime forces re-analysis of files even when their modification time did not change.
- `LIB-R10` Libraries optionally compute file hashes (hashFiles on by default), per-page hashes (hashPages) and KOReader hashes (hashKoreader) during analysis.
- `LIB-R11` Admins can trigger an immediate scan of a library root folder or a single series on demand, outside the schedule.
- `LIB-R12` Deleting a library removes its catalog data; file deletion on disk only happens through explicit per-book file deletion, not through library deletion.
- `LIB-R13` Scans, book analysis, hashing and conversions run as asynchronous background tasks; clients can poll task status and failures do not block other tasks.

**Stories:**
- `LIB-UC01` [P1] Admin registers a library pointing at a folder so its comics are cataloged (LIB-R01, LIB-R02, LIB-R03)
  - Given no libraries, when admin creates a library with name and root path, then the library is stored and scheduled for scanning
  - Given an existing library named X, when admin creates another library named X, then creation fails with duplicate-name error
  - Given library root inside another library root, when admin tries to create it, then creation fails with path-contained error
- `LIB-UC02` [P1] Admin configures scan options so only wanted file types and directories are indexed (LIB-R04, LIB-R05, LIB-R06, LIB-R09)
  - Given scanPdf disabled, when a scan runs over a folder with PDF and CBZ files, then only CBZ files produce books
  - Given an excluded directory, when a scan runs, then files under it are not imported
  - Given oneshotsDirectory set, when a file there is scanned, then it becomes a book with oneshot flag
- `LIB-UC03` [P2] Admin empties the trash of a library to permanently remove deleted content (LIB-R08)
  - Given soft-deleted books in a library with emptyTrashAfterScan, when a scan completes, then deleted books and their metadata are permanently removed

## content (CON) - Series, books and media files discovered by scans, with metadata, thumbnails and lifecycle.
- **Series**: id, name, url, libraryId, bookCount, oneshot, deletedDate, metadata
- **Book**: id, name, url, libraryId, seriesId, number, numberSort, fileSize, fileHash, fileLastModified, deletedDate, oneshot, media
- **Media**: status, mediaType, profile, pages, pageCount, files, epubDivinaCompatible, epubIsKepub
- **SeriesMetadata**: status, title, titleSort, summary, readingDirection, publisher, ageRating, language, genres, tags, totalBookCount, sharingLabels, links, alternateTitles, locks
- **BookMetadata**: title, summary, number, numberSort, releaseDate, authors, notableEntities, isbn, links, tags, locks
- States Book: active -> deleted(trash) -> purged
- States Series: active -> deleted(trash) -> purged
- States Media: UNKNOWN -> READY | ERROR | UNSUPPORTED | OUTDATED
- `CON-R01` During a scan, books are grouped into a series by their containing directory; the series name comes from the directory name or import files.
- `CON-R02` A series absent from the latest scan results is soft-deleted together with its books; a series returning to disk with matching books by size and hash is restored.
- `CON-R03` Permanently deleting a book also deletes its media analysis, thumbnails, metadata, projections and removes it from every read list.
- `CON-R04` Media type is detected from file content, not extension; unrecognized content yields Media status UNSUPPORTED.
- `CON-R05` An EPUB file that fails EPUB validation yields Media status ERROR instead of being guessed as another format.
- `CON-R06` When re-analysis detects a different page count than before, all read progress for that book is adjusted: completed books move to the new last page, others reset to page 1.
- `CON-R07` Media reaches READY only when pages/files are extracted successfully; analysis failures set status ERROR and store an error comment code.
- `CON-R08` Metadata fields flagged with a lock are never overwritten by imports or metadata patches; unlocked fields accept the new values.
- `CON-R09` Series and book metadata normalize tags, genres and sharing labels to trimmed lowercase; language is normalized to a BCP-47 tag.
- `CON-R10` CBZ conversion is allowed only for media types listed as convertible whose status is READY; the operation aborts if the destination exists or the converted file fails verification (must be zip, contain all pages and files).
- `CON-R11` Extension repair rewrites the file extension to match the detected media type, only for media types with a known extension mapping, and fails if the target file already exists.
- `CON-R12` Book ordering inside a series uses file-derived numbering; when number and numberSort are both locked, automatic resorting skips that book.
- `CON-R13` Deleting the files of a book removes them from disk but keeps catalog entries until the next scan soft-deletes them.
- `CON-R14` Each entity can hold multiple thumbnails; exactly one thumbnail is marked selected per book, series, read list or collection.
- `CON-R15` Catalog listings support pagination and filtering by library, read status and metadata fields such as genres, tags and series status.

**Stories:**
- `CON-UC01` [P1] Reader browses the catalog of series and books produced by library scans (CON-R01, CON-R04, CON-R07)
  - Given a folder with CBZ files grouped in directories, when a scan runs, then series and books appear in the catalog
  - Given a file whose content is not a supported media type, when analyzed, then it is marked UNSUPPORTED and not readable
  - Given a scanned folder, when a book file is removed and scan runs, then the book disappears from active listings
- `CON-UC02` [P1] Admin edits series metadata that is protected by locks against future imports (CON-R08, CON-R09)
  - Given a series with titleLock enabled, when a new import provides a different title, then the stored title is kept
  - Given a metadata patch with '  My Tag  ', when applied, then it is stored as 'my tag'
- `CON-UC03` [P2] Admin converts a CBR book to CBZ so more readers can open it (CON-R10)
  - Given a READY CBR book in a library with convertToCbz enabled, when conversion runs, then a CBZ file replaces it and the book is re-scanned
  - Given conversion output missing pages, when verification runs, then conversion aborts and the original file is kept
- `CON-UC04` [P2] Admin restores a series whose files reappear after being trashed (CON-R02)
  - Given a soft-deleted series, when identical files (same size and hash) reappear and a scan runs, then the series and books are restored

## reading (REA) - Per-user reading progress over books, with derived read status and device locators.
- **ReadProgress**: bookId, userId, page, completed, readDate, deviceId, deviceName, locator
- `REA-R01` Each user has at most one progress record per book, identified by the pair user+book.
- `REA-R02` Marking progress requires the page number to be within 1 and the analyzed page count of the book; out-of-range pages are rejected.
- `REA-R03` A progress marked with completed=true is stored at the last page; reaching the last page through normal progress also sets completed.
- `REA-R04` EPUB books store a reading locator (position/CFI) with the progress; marking progress on an EPUB that is not Divina-compatible is rejected.
- `REA-R05` Derived read status is UNREAD when no progress exists, READ when progress is completed, and IN_PROGRESS otherwise.
- `REA-R06` Deleting a book or a user deletes all related progress records; deleting a user's progress resets the book to UNREAD for that user.
- `REA-R07` Progress updates also record device id and device name for later sync between devices.
- `REA-R08` Books without completed analysis (media not READY) cannot receive page-based progress.

**Stories:**
- `REA-UC01` [P1] Reader marks the page they reached so the book resumes where they left off (REA-R01, REA-R02, REA-R03, REA-R05)
  - Given a book with 20 pages and no progress, when reader marks page 7, then status becomes IN_PROGRESS and page 7 is stored
  - Given progress at page 20 of 20, when saved, then completed is true and status becomes READ
  - Given no progress record, when the book is listed, then read status shows UNREAD
  - Given a book with 20 pages, when reader marks page 25, then the request is rejected
- `REA-UC02` [P1] Reader marks a book as fully read or unread in one action (REA-R03, REA-R05, REA-R06)
  - Given a book in progress, when reader marks it completed, then progress stores the last page and status becomes READ
  - Given a completed book, when reader deletes the progress, then status returns to UNREAD
- `REA-UC03` [P2] Reader continues an EPUB at the exact position saved by another device (REA-R04, REA-R07)
  - Given EPUB progress with a locator, when reader opens the book, then the reader resumes at the stored position
  - Given an EPUB not Divina-compatible, when reader tries to save page progress, then the request is rejected

## users (USR) - User accounts, roles, sessions, API keys and the first-admin claim flow.
- **KomgaUser**: id, email, password, roles, sharedLibrariesIds, sharedAllLibraries, restrictions
- **ApiKey**: userId, key, comment
- **AuthenticationActivity**: user, timestamp
- `USR-R01` Before any account exists, the server can be claimed through a dedicated endpoint that creates the first user with the ADMIN role; after that the endpoint refuses new claims.
- `USR-R02` User email must be unique case-insensitively and match a basic email format; duplicates are rejected.
- `USR-R03` Passwords are stored only in encoded form; plaintext passwords are never persisted.
- `USR-R04` Roles are ADMIN, FILE_DOWNLOAD, PAGE_STREAMING, KOBO_SYNC and KOREADER_SYNC; new users default to FILE_DOWNLOAD and PAGE_STREAMING.
- `USR-R05` Changing a user's roles, content restrictions or library sharing expires all of that user's existing sessions.
- `USR-R06` Changing a user's password optionally expires all sessions, controlled by the caller.
- `USR-R07` Deleting a user also deletes their read progress, client settings, sync points, authentication activities and API keys, and expires their sessions.
- `USR-R08` API keys belong to a user, require a unique comment per user, are stored encoded and are generated with retries until unique.
- `USR-R09` Authentication accepts HTTP Basic credentials, session cookies, optional OAuth2 providers when configured, remember-me tokens and API keys.
- `USR-R10` User management endpoints require the ADMIN role; regular users can only read and update their own profile and password.
- `USR-R11` Admin flag derives from the ADMIN role; admins implicitly access all libraries regardless of sharing settings.

**Stories:**
- `USR-UC01` [P1] First visitor claims a fresh server and becomes its administrator (USR-R01, USR-R04)
  - Given a fresh server with no users, when visitor submits email and password via claim endpoint, then an ADMIN user is created and can log in
  - Given at least one user exists, when someone calls the claim endpoint again, then the request is refused
- `USR-UC02` [P1] Admin creates reader accounts and restricts which libraries they see (USR-R02, USR-R04, USR-R05, USR-R10)
  - Given an admin session, when admin creates a user with email already taken, then creation fails
  - Given a reader limited to library A, when admin removes library A from sharing, then the reader's sessions expire and they lose access
  - Given a non-admin user, when they call user management endpoints, then requests are forbidden
- `USR-UC03` [P2] Reader generates an API key to access the API from scripts or devices (USR-R08, USR-R09)
  - Given a logged user, when they create an API key with a comment, then a key is returned once and stored encoded
  - Given a key comment already used by the same user, when creating another key with it, then creation fails

## access (ACC) - Authorization model: authentication requirements, roles, library sharing and content restrictions.
- **ContentRestrictions**: ageRestriction(age+ALLOW_ONLY|EXCLUDE), labelsAllow, labelsExclude
- `ACC-R01` All API, OPDS and SSE endpoints require authentication except the claim endpoint, OAuth2 provider listing, global client settings list, EPUB font resources, the OPDS auth document and the KOReader user-creation endpoint.
- `ACC-R02` Page-level endpoints require the PAGE_STREAMING role; file download endpoints require the FILE_DOWNLOAD role.
- `ACC-R03` Administrative endpoints (libraries, users, settings, scans, file system browsing, announcements) require the ADMIN role.
- `ACC-R04` A non-admin user sees only libraries listed in sharedLibrariesIds, or all libraries when sharedAllLibraries is true; admins always see all libraries.
- `ACC-R05` With an ALLOW_ONLY age restriction, content is allowed only when its age rating is set and not greater than the limit; without an age rating the content is denied.
- `ACC-R06` With an EXCLUDE age restriction, content whose age rating is greater than or equal to the limit is denied.
- `ACC-R07` When labelsAllow is non-empty, content must carry at least one allowed sharing label; labelsExclude always denies content carrying an excluded label, and exclusion wins over inclusion.
- `ACC-R08` Label comparisons are case-insensitive and trimmed; an allow label that is also excluded is removed from the allow list at storage time.
- `ACC-R09` When multiple restriction types apply (age and labels), content is allowed if any configured restriction passes, but any configured deny rule still blocks it.
- `ACC-R10` Content restrictions are evaluated on the series metadata of the book; series-level checks use the series metadata directly.
- `ACC-R11` Requests for content outside a user's libraries return FORBIDDEN when the library is known, and NOT_FOUND when the resource identifier does not exist.
- `ACC-R12` Book page, thumbnail and EPUB resource responses carry restrictive content-security headers so embedded content cannot execute scripts.

**Stories:**
- `ACC-UC01` [P1] Admin limits a reader to specific libraries and age ratings (ACC-R04, ACC-R05, ACC-R06, ACC-R07)
  - Given a reader shared only library A, when they request a book in library B, then access is forbidden
  - Given a reader with EXCLUDE age 18, when they open a series rated 18, then access is denied
  - Given a reader with labelsAllow 'school', when they open a series without that label, then access is denied
  - Given a series labeled 'restricted' and a reader excluding 'restricted', when they open it, then access is denied even if other rules pass
- `ACC-UC02` [P1] Reader uses an e-reader app that authenticates with dedicated roles (ACC-R01, ACC-R02, ACC-R03)
  - Given a user with only PAGE_STREAMING, when they call a page endpoint, then it succeeds but file download is forbidden
  - Given a user without ADMIN, when they call library management endpoints, then requests are forbidden
  - Given no session, when calling any protected endpoint, then authentication is required

## organization (ORG) - Global organization structures grouping content: series collections and read lists.
- **SeriesCollection**: id, name, ordered, seriesIds, filtered, thumbnail
- **ReadList**: id, name, summary, ordered, bookIds(position->book), filtered, thumbnail
- `ORG-R01` Collection and read list names are unique across their type; duplicates are rejected on create and update.
- `ORG-R02` Read lists and collections are global entities shared by all users; they are not owned by a single account.
- `ORG-R03` An ordered read list stores explicit positions mapping to book ids, allowing manual ordering independent of series numbering.
- `ORG-R04` A book may belong to multiple read lists; removing a book from the catalog removes it from every read list.
- `ORG-R05` Series collections hold an ordered list of series ids; ordered flag controls whether manual order is respected.
- `ORG-R06` When settings enable it, empty read lists and empty collections are automatically deleted.
- `ORG-R07` Read lists can be imported by matching a ComicRack export file against catalog books.
- `ORG-R08` Each read list and collection can store multiple thumbnails with one selected, following the same thumbnail housekeeping rules as books.

**Stories:**
- `ORG-UC01` [P1] Reader creates a read list and orders books manually (ORG-R01, ORG-R02, ORG-R03, ORG-R04)
  - Given no read list named 'Favorites', when reader creates it, then it appears for all users
  - Given an ordered read list, when reader reorders books, then positions reflect the new order
  - Given a book in two read lists, when the book is deleted, then it disappears from both
- `ORG-UC02` [P1] Reader groups series into a collection for thematic browsing (ORG-R01, ORG-R05)
  - Given a collection named 'Sci-Fi', when reader adds series A and B, then both appear inside it
  - Given an existing collection named 'Sci-Fi', when reader tries to create another with the same name, then creation fails
- `ORG-UC03` [P3] Reader imports a read list exported from ComicRack (ORG-R07)
  - Given a ComicRack list file, when reader imports it, then matching books are added to a new read list

## sync (SYN) - Synchronization of reading state and content with external devices and feeds (OPDS, Kobo, KOReader, Tachiyomi/Mihon).
- **SyncPoint**: userId, deviceId, deviceName, entityType, lastSyncDate
- **R2Progression**: bookId, userId, locator, page
- **R2Device**: deviceId, deviceName
- `SYN-R01` Each user can hold multiple sync points, one per device and entity type, recording the timestamp of the last successful sync.
- `SYN-R02` Incremental sync returns only changes created after the client's last sync point for that device and entity type.
- `SYN-R03` KOReader devices fetch a device-specific sync token and receive only books whose read progress changed since the previous sync point.
- `SYN-R04` Progress synced from a device updates the same user+book progress record used by the web reader, including page, completion and locator.
- `SYN-R05` Tachiyomi/Mihon read progress endpoints map external chapter-style progress onto book completion, marking books completed when the external progress indicates finished.
- `SYN-R06` KOReader page mapping relies on the per-book KOReader hash and per-page hashes when enabled so external positions translate to internal pages.
- `SYN-R07` OPDS v1 and v2 feeds expose navigation (libraries, series) and acquisitions (page streaming, file download) authenticated per user and filtered by that user's access.
- `SYN-R08` EPUB books can be served to readers with on-the-fly format conversion and image resizing, transparently adapting pages to the requesting client.
- `SYN-R09` Page streaming endpoints support conditional requests via ETag/last-modified so unchanged pages return 304 without re-reading the archive.

**Stories:**
- `SYN-UC01` [P1] Reader opens an OPDS client to browse and read the same catalog (SYN-R07, SYN-R09)
  - Given an authenticated OPDS client, when it requests the feed, then only libraries and content the user can access are listed
  - Given an unchanged page, when client re-requests it, then a 304 response is returned without payload
- `SYN-UC02` [P1] Reader finishes a book on KOReader and sees it marked read on the web (SYN-R01, SYN-R03, SYN-R04, SYN-R06)
  - Given KOReader sync enabled, when the device reports progress, then the user's web read status reflects it
  - Given a sync point exists, when the device syncs again, then only changes after the last sync date are returned
- `SYN-UC03` [P2] Reader keeps progress consistent between web reader and Tachiyomi/Mihon (SYN-R02, SYN-R05)
  - Given external read progress for a book, when the user opens it in the web reader, then status matches the synced completion

## Non-functional
- `NF01` Books up to hundreds of MB must stream page-by-page without full-file buffering; analysis runs as background tasks after scan.
- `NF02` Reads of already-analyzed content must not re-parse archives; analysis results are persisted per book.

## Assumptions (assumed, not confirmed)
- `A01` Assumed read lists and series collections are global entities shared by all users, since they carry no owner field.
- `A02` Assumed OPDS feeds are generated per authenticated user and honor the same restrictions as the REST API.

## Constraints
- **team**: gotson/komga upstream community (Gauthier Roebroeck and contributors)
- **deadline**: na: continuously developed upstream project on master
- **budget_monthly**: na: open-source self-hosted media server without a hosting budget
- **infra_allowed**: ['single-node Spring Boot JVM deployment or Docker container', 'embedded SQLite database plus isolated SQLite files for tasks and sessions', 'local filesystem or mounted network share as library roots', 'optional reverse proxy for HTTPS']
- **infra_forbidden**: ['multi-server clustered deployment', 'external object storage or cloud drive as the media source of truth', 'managed multi-tenant SaaS hosting']

## Technical plan
- **backend**: Kotlin on Spring Boot (WebFlux + Spring MVC mix) with jOOQ for persistence, Flyway migrations and Spring Security
- **database**: embedded SQLite for catalog data, tasks and sessions (three separate database files under komga.config-dir)
- **media**: on-demand archive parsing (CBZ/CBR/EPUB/PDF) into page streams; Lucene index for search; background task queue in tasks.sqlite
- **api**: REST API (springdoc OpenAPI), OPDS v1/v2 feeds, KOReader/Kindle/Tachiyomi-compatible sync endpoints and SSE events
- **frontend**: Vue webui (next-ui) consuming the REST API; komga-tray desktop wrapper is out of scope
- `D01` Keep the catalog in embedded SQLite with jOOQ and Flyway instead of an external RDBMS
  - because: single-node self-hosted deployments need zero database administration; jOOQ gives typed SQL over the generated schema
  - rejected: requiring MySQL/PostgreSQL as a hard dependency for every install
  - accepted_loss: no multi-writer concurrency beyond SQLite locking; scale is bounded by one host
  - revisit_when: a deployment profile needs concurrent writers beyond a single node
- `D02` Analyze books asynchronously after scan and persist analysis results per book
  - because: NF01 and NF02 require page streaming without full buffering and forbid re-parsing already analyzed archives
  - rejected: synchronous archive parsing inside scan or read requests
  - accepted_loss: newly scanned books are unavailable for page reads until background analysis finishes
  - revisit_when: analysis latency becomes a user-facing complaint at scale
- `D03` Soft-delete books and series that disappear from disk and only purge on the next scan
  - because: CON rules require scans to reconcile filesystem state without losing read progress on transient mount failures
  - rejected: hard-deleting catalog rows the moment files vanish
  - accepted_loss: stale entries linger until a scan confirms deletion (or emptyTrashAfterScan purges them)
  - revisit_when: storage guarantees make transient file absence impossible
- `D04` Expose reading progress to e-reader devices through dedicated sync endpoints (KOReader hash, Tachiyomi mapping) plus OPDS feeds
  - because: SYN and REA rules require external devices to converge on the same per-user progress records
  - rejected: a single generic sync API ignoring each device protocol's quirks
  - accepted_loss: each device family needs its own adapter and hash mapping logic
  - revisit_when: a new device protocol family is added

## Data model
- **Library**: id, name, root, scanOnStartup, scanInterval, scanCbx, scanPdf, scanEpub, scanForceModifiedTime, scanDirectoryExclusions, oneshotsDirectory, emptyTrashAfterScan, hashFiles, hashPages, hashKoreader, analyzeDimensions, unavailableDate
  - id -> Series (one-to-many)
- **Series**: id, name, url, libraryId, bookCount, oneshot, deletedDate, metadata
  - libraryId -> Library (many-to-one)
  - id -> Book (one-to-many)
  - metadata -> SeriesMetadata (one-to-one)
  - id -> SeriesCollection (many-to-many)
- **Book**: id, name, url, libraryId, seriesId, number, numberSort, fileSize, fileHash, fileLastModified, deletedDate, oneshot, media
  - libraryId -> Library (many-to-one)
  - seriesId -> Series (many-to-one)
  - media -> Media (one-to-one)
  - id -> ReadProgress (one-to-many)
  - id -> R2Progression (one-to-many)
  - id -> ReadList (many-to-many)
- **Media**: status, mediaType, profile, pages, pageCount, files, epubDivinaCompatible, epubIsKepub
- **SeriesMetadata**: status, title, titleSort, summary, readingDirection, publisher, ageRating, language, genres, tags, totalBookCount, sharingLabels, links, alternateTitles, locks
- **BookMetadata**: title, summary, number, numberSort, releaseDate, authors, notableEntities, isbn, links, tags, locks
- **ContentRestrictions**: ageRestriction(age+ALLOW_ONLY|EXCLUDE), labelsAllow, labelsExclude
- **SeriesCollection**: id, name, ordered, seriesIds, filtered, thumbnail
  - seriesIds -> Series (many-to-many)
- **ReadList**: id, name, summary, ordered, bookIds(position->book), filtered, thumbnail
  - bookIds -> Book (many-to-many)
- **ReadProgress**: bookId, userId, page, completed, readDate, deviceId, deviceName, locator
  - bookId -> Book (many-to-one)
  - userId -> KomgaUser (many-to-one)
  - deviceId -> R2Device (many-to-one)
- **SyncPoint**: userId, deviceId, deviceName, entityType, lastSyncDate
  - userId -> KomgaUser (many-to-one)
- **R2Progression**: bookId, userId, locator, page
  - bookId -> Book (many-to-one)
  - userId -> KomgaUser (many-to-one)
- **R2Device**: deviceId, deviceName
  - deviceId -> ReadProgress (one-to-many)
- **KomgaUser**: id, email, password, roles, sharedLibrariesIds, sharedAllLibraries, restrictions
  - sharedLibrariesIds -> Library (many-to-many)
  - restrictions -> ContentRestrictions (one-to-one)
  - id -> ApiKey (one-to-many)
  - id -> AuthenticationActivity (one-to-many)
  - id -> ReadProgress (one-to-many)
- **ApiKey**: userId, key, comment
  - userId -> KomgaUser (many-to-one)
- **AuthenticationActivity**: user, timestamp
  - user -> KomgaUser (many-to-one)

## Contracts
- Contract `komga-rest-api` [http] content -> webui clients -> API clients (C, O, N, -, R, 0, 1,  , C, O, N, -, R, 0, 2,  , L, I, B, -, R, 0, 3,  , L, I, B, -, R, 1, 1,  , R, E, A, -, R, 0, 1,  , U, S, R, -, R, 0, 8)
  - idempotency: na: REST mutations are caller-driven; API keys authenticate per user (USR-R08)
- Contract `opds-feeds` [http] content -> OPDS reader apps (S, Y, N, -, R, 0, 7,  , A, C, C, -, R, 0, 1,  , A, C, C, -, R, 0, 2,  , R, E, A, -, R, 0, 5)
  - idempotency: feeds are generated per user per request honoring the same restrictions as the REST API
- Contract `koreader-progress-sync` [http] sync -> KOReader devices (S, Y, N, -, R, 0, 3,  , S, Y, N, -, R, 0, 4,  , S, Y, N, -, R, 0, 6,  , R, E, A, -, R, 0, 4,  , R, E, A, -, R, 0, 7)
  - idempotency: device sync token plus per-page hashes make repeated progress posts converge to one record
- Contract `tachiyomi-progress-sync` [http] sync -> Tachiyomi/Mihon apps (S, Y, N, -, R, 0, 5,  , S, Y, N, -, R, 0, 2,  , R, E, A, -, R, 0, 3,  , R, E, A, -, R, 0, 5)
  - idempotency: chapter-style progress maps onto book completion deterministically
- Contract `library-scan-jobs` [job] libraries -> background task queue (L, I, B, -, R, 0, 3,  , L, I, B, -, R, 0, 4,  , L, I, B, -, R, 0, 5,  , L, I, B, -, R, 0, 8,  , L, I, B, -, R, 0, 9,  , L, I, B, -, R, 1, 1,  , L, I, B, -, R, 1, 3)
  - idempotency: scans reconcile filesystem state; re-scanning unchanged files is a no-op unless scanForceModifiedTime applies
  - on_failure: failed tasks stay in tasks.sqlite for retry/polling per LIB-R13
- Contract `book-analysis` [job] content -> background task queue (C, O, N, -, R, 0, 6,  , C, O, N, -, R, 1, 3,  , L, I, B, -, R, 1, 3,  , R, E, A, -, R, 0, 8)
  - idempotency: analysis results persist per book; already-analyzed books are not re-parsed
  - on_failure: the book stays in a non-READY media state and the task can be retried

---
Gate status: OK
