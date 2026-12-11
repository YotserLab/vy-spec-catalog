# Spec (generated; do not edit)

**Local ebook library manager and converter: SQLite-backed metadata, formats, devices sync, scraping and an HTTP content server.**  (size L)

**Users:** reader: Person managing an ebook library on desktop, converting formats and sending books to e-reader devices; content_client: HTTP client (browser, e-reader app, KOSync peer) reading the library through the content server; cli_user: Script or automation driving calibre via calibredb / ebook-convert CLI commands; plugin_author: Developer extending calibre with device drivers, metadata sources or input/output plugins; anonymous_local: Unauthenticated client allowed read-only access to the content server from localhost; authenticated_user: Content-server user with credentials allowed read, download, convert and sync; kosync_peer: Remote device syncing reading progress and annotations via the KOSync protocol; admin_operator: Person running the content server and managing its users and settings

**Scope:** Library database: books table, normalized categories (authors, tags, series, publishers, ratings), custom columns, identifiers, languages, covers, notes and virtual libraries; Book lifecycle: adding books and formats, editing metadata, searching, trashing and permanent deletion; Conversion engine: ebook-convert with input/output format plugins, output profiles and per-book conversion recipes; Device layer: driver plugins, USB/MTP/SD detection, book upload with format conversion and OPF metadata, annotation sync back; Content server: HTTP endpoints for browsing, downloading and searching the library, auth modes, KOSync multi-device sync and user management; Metadata scrapers: download plugins per source, identifier-based lookup, manual metadata editing; Scheduled jobs: news download, metadata update, library check, catalog generation

**Out of scope:** GUI rendering details, Qt widget code and viewer internals (spec covers backend/library behavior); E-book viewer/editor UI features and dictionary/spellcheck plugins; News recipe authoring details beyond the scheduled job lifecycle; Mobile app internals (Content Sync) beyond the server-side KOSync protocol; Third-party store integrations and DRM removal plugins

## library (LIB) - Library database — book records, ebook format files, normalized categories, custom columns, identifiers, covers, notes, virtual libraries, trash and schema upgrades.
- **Book**: id, title, sort, timestamp, pubdate, seriesIndex, authorSort, isbn, lccn, path, flags
- **BookFormat**: bookId, format, name, uncompressedSize, data
- **Category**: type, name, id
- **CustomColumn**: label, name, datatype, is_multiple, display, is_editable, is_category
- **Identifier**: bookId, type, value
- **Cover**: bookId, uncompressedSize, data
- **Note**: bookId, title, text, created
- **VirtualLibrary**: name, query
- States Book: active -> trashed -> restored | permanently_deleted ; trashed -> permanently_deleted (expiry sweep)
- `LIB-R01` Each book is a row in the books table plus a folder Author/Title (id)/ under the library root containing one file per ebook format and optionally cover.jpg.
- `LIB-R02` Formats (AZW3, EPUB, PDF, MOBI, etc.) are stored as rows in the data table linking book id to format name and file; a single book can hold multiple formats.
- `LIB-R03` Categories are normalized tables (authors, tags, series, publishers, ratings) joined to books through link tables; removing a book cascades deletes to all link tables via triggers.
- `LIB-R04` Custom columns are user-defined fields with a datatype (text, integer, float, boolean, date, datetime, list, composite); list-type custom columns double as categories.
- `LIB-R05` Identifiers (ISBN, LCCN, etc.) are stored per book with type and value, unique per (book, type); an identifier can be used to detect and merge duplicate books.
- `LIB-R06` A book's cover is stored either as a row in the covers table (uncompressed_size + blob) or as cover.jpg in the book folder depending on library mode.
- `LIB-R07` Deleting a book moves its folder to the .trash directory (split into b/ for books and f/ for format-only entries) instead of erasing it; permanent delete removes the folder and row.
- `LIB-R08` Trash entries older than the configured expiry (minimum one day, default longer) are permanently removed by a sweep that runs at most hourly.
- `LIB-R09` Virtual libraries are named saved searches stored in preferences; a startup virtual library can restrict which books are visible.
- `LIB-R10` Notes are per-book rich-text annotations stored in the database, independent of the ebook files.
- `LIB-R11` The schema upgrades itself through an ordered list of versioned scripts applied at database open; downgrades are not supported after certain versions.
- `LIB-R12` Search is served by a custom SQLite FTS index kept in sync with metadata changes; complex queries support boolean operators, ranges and metadata-field prefixes.
- `LIB-R13` Books added to the library get their metadata parsed from the ebook file when no explicit metadata is supplied, and formats are normalized to upper-case names.
- `LIB-R14` A library carries a unique UUID in the library_id table used to identify the library across devices and sync.

**Stories:**
- `LIB-UC01` [P1] User adds an ebook file to the library (LIB-R01, LIB-R02, LIB-R13)
  - Given an EPUB file, when added, then a book row and folder are created with the file stored as its EPUB format
  - Given a file whose embedded metadata has title and author, when added without explicit metadata, then those values populate the book record
- `LIB-UC02` [P1] User trashes a book and later restores or permanently deletes it (LIB-R07, LIB-R08)
  - Given a book in the library, when deleted, then its folder moves to .trash/b/<id> and the row is removed
  - Given a trash entry older than the expiry, when the sweep runs, then it is permanently removed
- `LIB-UC03` [P1] User organizes books with tags, series and custom columns (LIB-R03, LIB-R04, LIB-R05)
  - Given a book, when tagged and added to a series with index, then link rows join it to the normalized category rows
  - Given a custom column of type list, when set on books, then it behaves as a category in listings
- `LIB-UC04` [P2] User merges two records for the same book via identifiers (LIB-R05)
  - Given two books sharing an ISBN identifier, when merged, then formats and metadata combine into one book record
- `LIB-UC05` [P2] User creates a virtual library from a saved search (LIB-R09, LIB-R12)
  - Given a search query, when saved as a virtual library, then only matching books are listed in that view

## conversion (CVT) - Ebook conversion engine — ebook-convert CLI, input/output format plugins, output profiles and per-book conversion recipes.
- **ConversionJob**: inputPath, inputFormat, outputFormat, options, outputProfile
- **ConversionOption**: bookId, format, serializedOptions
- **OutputProfile**: name, deviceClass, fontSize, lineHeight, margins
- `CVT-R01` Conversion is performed by an engine that reads an input file through an input-format plugin and writes the target format through an output-format plugin; unsupported input or output formats are rejected.
- `CVT-R02` Input formats include EPUB, AZW3, AZW4, MOBI, PRC, FB2, CBZ/CBR, DJVU, DOCX, HTML, TXT, RTF, ODT, PDB, SNB and archive formats; output formats include EPUB, AZW3, AZW4, KFX, MOBI, FB2, DOCX, HTMLZ, LIT, LRF, ODT, PDB, RB, SNB, TCR, TXT.
- `CVT-R03` An output profile (e.g. generic e-ink, Kindle, Kobo, Nook) tunes typography — font size, line height, margins — for a device class; PDF output ignores most profile font settings.
- `CVT-R04` Per-book conversion settings are stored in the conversion_options table keyed by book id and target format, so the same book can keep different recipes per output format.
- `CVT-R05` A conversion run accepts many tuning options (page breaks, heuristics processing, search/replace, embed metadata, cover handling, chapter detection) passed as engine options.
- `CVT-R06` Conversion can run as a background job with progress reporting so the UI stays responsive on large files.
- `CVT-R07` Failed conversions report the error and never leave a partial output file presented as valid.
- `CVT-R08` News/articles fetched from the web are converted to ebook formats through the same engine.
- `CVT-R09` Input plugins may preprocess content (decompression, markup fixups, chapter splitting) before the shared conversion pipeline runs.
- `CVT-R10` Output plugins receive a normalized document model, so format quirks are isolated inside each plugin.

**Stories:**
- `CVT-UC01` [P1] User converts an EPUB to MOBI for an old Kindle (CVT-R01, CVT-R02, CVT-R03)
  - Given an EPUB input and MOBI output, when ebook-convert runs, then a MOBI file is produced
  - Given an unsupported pair like X to Y with no plugin, when requested, then the engine rejects it
- `CVT-UC02` [P1] User saves a per-book recipe for a specific output format (CVT-R04, CVT-R05)
  - Given a book and target format AZW3, when options are saved, then later conversions to AZW3 reuse them while EPUB conversions are unaffected
- `CVT-UC03` [P2] User batch-converts a folder of ebooks (CVT-R06, CVT-R07)
  - Given multiple input files, when batch conversion runs, then progress is reported and a failing file does not corrupt the others

## devices (DEV) - E-reader device layer — driver plugins, USB/MTP/SD detection, book upload with conversion and OPF metadata, and annotation sync back to the library.
- **DeviceDriver**: name, deviceClass, formats, settings
- **DetectedDevice**: name, uid, bus, mountpoint
- **DeviceBook**: path, title, author, size, hasCover
- **DeviceAnnotation**: bookPath, type, text, page, timestamp
- `DEV-R01` Each supported e-reader class has a driver plugin implementing a common contract (detect, open, list books, upload, delete, sync metadata, free space); the UI never talks to devices directly.
- `DEV-R02` Devices are detected over USB (incl. MTP, UMS mass-storage, Android ADB), network or SD-card mounts; a driver claims a device only when its detection predicates match.
- `DEV-R03` Sending books to a device converts each book to a format the device supports, using per-device format preferences and the book's saved conversion recipe when present.
- `DEV-R04` Alongside the ebook files the driver writes device-specific metadata (e.g. metadata.db.opf or vendor index) via add_books_to_metadata/sync_booklists so the device lists title, author and cover.
- `DEV-R05` Upload aborts with FreeSpaceError when the device lacks room; the error message must distinguish main memory from SD card.
- `DEV-R06` Deleting a book on device removes the file and updates the device metadata indexes.
- `DEV-R07` Reading progress and annotations created on the device are read back and stored in the library database (last_read_positions, annotations tables) so progress follows the user across devices.
- `DEV-R08` A device can be ignored by UID so a known device is not re-prompted; detection state is remembered across sessions.
- `DEV-R09` Driver-specific settings (e.g. content server port on the device, file organization rules) are stored per driver and applied on open.
- `DEV-R10` Book files already on the device are listed by parsing the device metadata or filesystem and matched back to library books by path/name.

**Stories:**
- `DEV-UC01` [P1] User sends library books to a connected e-reader (DEV-R02, DEV-R03, DEV-R04)
  - Given a connected Kindle, when two EPUBs are sent, then they are converted to AZW3 and written with updated device metadata
  - Given a device whose driver does not match, when connected, then no books are sent and calibre reports no supported device
- `DEV-UC02` [P1] Device runs out of space mid-send (DEV-R05)
  - Given free space smaller than the books, when upload starts, then FreeSpaceError is raised naming whether memory or card is full
- `DEV-UC03` [P2] Reading progress made on the device appears in the library (DEV-R07)
  - Given a book read on the device to 50%, when the device is opened in calibre, then the library shows last read position 50%
- `DEV-UC04` [P2] User ignores a device they do not want prompted (DEV-R08)
  - Given a device ignored by UID, when connected again, then calibre does not offer to send books to it

## content-server (SRV) - HTTP content server — endpoints for browsing, downloading, converting and syncing the library, plus authentication, brute-force bans, KOSync and user management.
- **ServerUser**: username, passwordHash, permissions
- **ServerLibrary**: id, uuid, path, enabled
- **BanEntry**: key, failures, bannedUntil
- **KosyncPeer**: deviceId, lastSync, books
- States ServerUser: active -> disabled ; password change keeps user active
- `SRV-R01` The content server exposes endpoint families: /get and /book-file for ebook files, /ajax and /interface-data JSON APIs for the web UI, /opds Atom feeds, /fts full-text search, /convert for on-demand conversion, /cdb msgpack protocol for devices, and /kosync for multi-device sync.
- `SRV-R02` Every endpoint declares whether authentication is required; static assets, icons and health checks are public while library data endpoints require auth when enabled.
- `SRV-R03` Authentication supports basic and digest modes with a configurable ban list that blocks keys after repeated failures for a configurable number of minutes.
- `SRV-R04` Without authentication the server allows read access but write/change operations require either auth or the explicit opt-in allowing unauthenticated local connections or whitelisted IPs.
- `SRV-R05` Requests can target a specific library by id in the URL path, letting one server instance serve multiple libraries distinguished by their UUIDs.
- `SRV-R06` A virtual library marked for content-server restriction limits which books anonymous or restricted users can see over HTTP.
- `SRV-R07` Book file downloads are served with ETag caching keyed by book id, format, size and mtime so clients can revalidate cheaply.
- `SRV-R08` KOSync lets multiple devices (desktop, phone, e-reader) sync reading progress, annotations and book lists; peers create users and authenticate through dedicated endpoints.
- `SRV-R09` Server-side users are managed through a users API including self-service password change; user credentials live in a configurable file separate from the library.
- `SRV-R10` On-demand conversion endpoints convert a library book to a requested format for download without modifying the stored formats.
- `SRV-R11` The /cdb protocol endpoint speaks msgpack-or-json for device clients and supports versioned commands.
- `SRV-R12` Metadata download endpoints expose the scraper pipeline over HTTP so remote clients can fetch metadata for books.

**Stories:**
- `SRV-UC01` [P1] Reader browses the library from a browser via OPDS or web UI (SRV-R01, SRV-R02, SRV-R07)
  - Given the server running, when /opds is requested, then an Atom feed of library books is returned
  - Given auth disabled locally, when /ajax/books is requested, then JSON book data is returned without credentials
- `SRV-UC02` [P1] Operator exposes the library remotely with digest auth (SRV-R03, SRV-R04)
  - Given auth_mode digest, when a client connects with valid credentials, then library endpoints respond
  - Given 5 failed logins, when the ban threshold is hit, then that key is banned for the configured minutes
- `SRV-UC03` [P1] E-reader syncs progress via KOSync (SRV-R08, SRV-R09)
  - Given a KOSync peer with credentials, when it syncs, then reading positions and annotations merge across devices
  - Given an unauthenticated peer, when it calls users/auth with bad credentials, then sync is denied
- `SRV-UC04` [P2] Client converts a book on the fly for download (SRV-R10)
  - Given a book in EPUB and a request for MOBI, when the convert endpoint runs, then a MOBI file is returned without storing it
- `SRV-UC05` [P2] Multiple libraries served by one server instance (SRV-R05)
  - Given two libraries with distinct UUIDs, when a request names library_id, then only that library's books are served

## scraper (SCR) - Metadata download sources — plugin-based scrapers (Amazon, Google Books, Open Library, etc.) that fetch book metadata and covers by query or identifier.
- **MetadataSource**: name, capabilities, touchedFields, options
- **DownloadedMetadata**: title, authors, identifiers, comments, rating, series, coverUrl
- **SourcePrefs**: sourceName, selectedFields, timeout, customOptions
- `SCR-R01` Each metadata source is a plugin implementing a common contract with declared capabilities (identify, cover, etc.) and the set of fields it can fill.
- `SCR-R02` Sources are queried by a search string or by an identifier (ISBN, Google Books id, Amazon ASIN, etc.); identifier queries take precedence when available.
- `SCR-R03` A download returns candidate metadata records — title, authors, identifiers, comments, rating, series, publish info and cover URL — that the user reviews before applying.
- `SCR-R04` Sources run through configurable fetch backends (direct HTTP, Qt network, webengine) so scraping works headless and in GUI.
- `SCR-R05` Per-source preferences store which fields to download, timeouts, language/locale options and whether to download covers.
- `SCR-R06` Downloaded comments may contain HTML; sources declare whether their comments are HTML-formatted so the UI renders them correctly.
- `SCR-R07` Cover downloads can be cached by URL; sources declare whether their cached cover URLs are reliable.
- `SCR-R08` Built-in sources include Amazon, Google Books, Open Library, Edelweiss, Google Images and generic search engines; users can install additional source plugins.
- `SCR-R09` A bulk metadata update job iterates library books, queries configured sources per book and applies downloaded fields according to per-field preferences.
- `SCR-R10` Downloaded identifiers are merged into the book's identifier set so future lookups can use them.

**Stories:**
- `SCR-UC01` [P1] User downloads metadata for a book by ISBN (SCR-R02, SCR-R03)
  - Given a book with ISBN, when metadata download runs, then sources return candidate records keyed by that identifier
  - Given candidates from several sources, when the user picks one, then its fields populate the book
- `SCR-UC02` [P1] User downloads a cover image for a book (SCR-R03, SCR-R07)
  - Given a book without cover, when cover download runs, then a cover image from the source is fetched and stored
- `SCR-UC03` [P2] Plugin author adds a new metadata source (SCR-R01, SCR-R08)
  - Given a plugin declaring capabilities and touched fields, when installed, then it appears in the source list and can be queried
- `SCR-UC04` [P2] Bulk metadata update across the library (SCR-R05, SCR-R09, SCR-R10)
  - Given books missing fields, when bulk update runs, then configured sources fill missing fields per preferences and identifiers merge

## jobs (JOB) - Scheduled and background jobs — news fetching via recipes, bulk metadata update, library check/maintenance, catalog generation and save-to-disk.
- **ScheduledJob**: name, schedule, lastRun, enabled
- **NewsRecipe**: name, url, oldestArticle, autoCleanup, filters
- **JobResult**: jobId, status, progress, error
- States ScheduledJob: enabled -> disabled ; run: pending -> running -> done | failed
- `JOB-R01` Jobs run on a schedule or on demand in the background with progress reporting; a running job can be viewed and cancelled.
- `JOB-R02` News fetching is recipe-driven: each recipe defines source URLs/feeds, title and date filters, auto-cleanup CSS rules and article link selectors; matched articles are converted to ebook files and added to the library.
- `JOB-R03` A recipe can specify an oldest-article cutoff so already-seen articles are skipped on subsequent runs.
- `JOB-R04` News downloads store downloaded articles under a configurable library category so they are easy to find and archive.
- `JOB-R05` Bulk metadata update iterates selected books, queries configured metadata sources and applies fields per preferences; it can also download missing covers.
- `JOB-R06` Library check scans the library folder for inconsistencies — missing folders, orphan files, corrupt records — and reports or repairs them.
- `JOB-R07` Save to disk writes in-memory library changes back to metadata.db; it runs automatically and can be triggered manually.
- `JOB-R08` Catalog generation builds a static HTML catalog of the library as a job output.
- `JOB-R09` A failed job reports its error and does not corrupt library state; jobs are independent so one failure does not block others.
- `JOB-R10` Recipe and job definitions are stored as plugin data / preferences so users can share and install them.

**Stories:**
- `JOB-UC01` [P1] User schedules a daily news fetch (JOB-R01, JOB-R02, JOB-R03, JOB-R04)
  - Given a news recipe for a site, when the schedule fires, then new articles are downloaded as ebooks into the news category
  - Given articles already fetched, when the job reruns, then only newer articles are added
- `JOB-UC02` [P1] User runs bulk metadata update on old books (JOB-R05)
  - Given books missing identifiers, when bulk update runs, then configured sources fill missing fields per preferences
- `JOB-UC03` [P2] User checks library integrity after a crash (JOB-R06)
  - Given a folder missing its database row, when library check runs, then the inconsistency is reported or repaired
- `JOB-UC04` [P2] User exports a static catalog (JOB-R08)
  - Given the library, when catalog generation runs, then an HTML catalog of all books is produced

## Non-functional
- `NF01` The library is a folder containing one SQLite metadata.db plus per-book directories Author/Title (id)/ holding format files and cover.jpg; the database is the source of truth for metadata.
- `NF02` Book deletion moves the book folder to the library .trash directory; entries older than the configured expiry (minimum one day) are permanently removed by a periodic sweep.
- `NF03` Database schema evolves via ordered upgrade scripts in db/schema_upgrades.py applied at open time; foreign-key cascade triggers delete dependent rows when a book is removed.
- `NF04` The content server can run without authentication for local use, but auth modes (basic/digest) plus per-IP bans after repeated failures protect remote access; unauthenticated remote write access is opt-in.
- `NF05` Search uses a custom SQLite full-text index (FTS) maintained alongside metadata; saved searches and virtual libraries are stored as preference data.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 83e6085 on master; coverage is partial and focuses on the library core, conversion, devices, content server, scraper and jobs.
- `A02` GUI-only behaviors (dialogs, viewer, main window) are excluded; only behaviors reachable via CLI, content server or device sync are specified.
- `A03` Device specifics are described at the driver-contract level; each e-reader model has its own driver plugin outside this spec.

## Constraints
- **team**: calibre maintainer (Kovid Goyal) and the plugin community
- **deadline**: na: long-running personal open-source project without fixed delivery deadlines
- **budget_monthly**: na: local desktop application; no hosted infrastructure cost
- **infra_allowed**: ['local filesystem library folder', 'sqlite metadata.db', 'embedded local HTTP content server', 'kosync peers on the LAN']
- **infra_forbidden**: ['mandatory cloud services or hosted backend', 'multi-user server database']

## Technical plan
- **core**: Python application; library is a folder with SQLite metadata.db as source of truth (NF01)
- **database**: SQLite metadata.db with custom FTS index, versioned schema upgrade scripts (LIB-R11, NF03)
- **conversion**: plugin-based engine: input-format and output-format plugins normalize to a shared document model
- **devices**: driver-plugin contract (detect/open/books/upload/delete/sync_booklists) for USB, MTP, SD and network devices
- **content_server**: embedded Python HTTP server with per-endpoint auth modes, basic/digest auth and IP ban list
- **sync**: KOSync protocol for multi-device reading progress, annotations and book lists
- **jobs**: background scheduled jobs (news download, metadata update, library check, catalog) with progress reporting
- `D01` The library is a folder: metadata.db holds metadata while ebook files live in per-book Author/Title (id)/ directories
  - because: files stay portable and inspectable; the database is the single metadata source of truth (NF01, LIB-R01)
  - rejected: a single archive or database blob storing ebook contents
  - accepted_loss: metadata and files can drift; library check job exists to repair inconsistencies (JOB-R06)
  - revisit_when: libraries grow beyond what folder scans and SQLite can serve
- `D02` Book deletion is soft: folders move to .trash/b or .trash/f and a capped sweep removes entries past expiry
  - because: accidental deletes are recoverable for at least one day while trash cannot grow unbounded (LIB-R07, LIB-R08, NF02)
  - rejected: immediate permanent deletion
  - accepted_loss: deleted books consume disk until the sweep runs
  - revisit_when: users need configurable per-library trash policies
- `D03` Conversion is plugin-based in both directions through a shared normalized document model
  - because: input plugins handle format quirks on read and output plugins on write, so new formats plug in without touching the engine (CVT-R01, CVT-R10)
  - rejected: per-format-pair converters
  - accepted_loss: conversion fidelity depends on each plugin's coverage of the document model
  - revisit_when: a target format needs semantics the document model cannot express
- `D04` Device support is entirely driver-plugin based behind a common contract, with device metadata written alongside ebook files
  - because: each e-reader vendor has its own index format; drivers encapsulate detection, upload and annotation readback (DEV-R01, DEV-R04)
  - rejected: hardcoded per-device integrations in core
  - accepted_loss: unsupported devices need a community driver plugin
  - revisit_when: a device class appears that cannot be driven through the common contract
- `D05` The content server mixes auth models per endpoint: static assets public, library data auth-gated only when enabled, unauthenticated writes opt-in
  - because: local use stays zero-config while remote access can be locked down per endpoint (SRV-R02, SRV-R04, NF04)
  - rejected: single global auth switch for all endpoints
  - accepted_loss: each endpoint must declare and enforce its own auth requirement
  - revisit_when: remote multi-user deployments need role-based access instead of per-endpoint flags

## Data model
- **Book**: id, title, sort, timestamp, pubdate, seriesIndex, authorSort, isbn, lccn, path, flags
  - BookFormat.bookId -> BookFormat (one-to-many)
  - Cover.bookId -> Cover (one-to-many)
  - Identifier.bookId -> Identifier (one-to-many)
  - Note.bookId -> Note (one-to-many)
  - ConversionOption.bookId -> ConversionOption (one-to-many)
  - matched by metadata (DEV-R10) -> DeviceBook (many-to-many)
  - category link tables (LIB-R03) -> Category (many-to-many)
- **BookFormat**: bookId, format, name, uncompressedSize, data
  - bookId -> Book (many-to-one)
- **Category**: type, name, id
  - category link tables (LIB-R03) -> Book (many-to-many)
- **CustomColumn**: label, name, datatype, is_multiple, display, is_editable, is_category
  - custom column values keyed by book id (LIB-R04) -> Book (many-to-many)
- **Identifier**: bookId, type, value
  - bookId -> Book (many-to-one)
- **Cover**: bookId, uncompressedSize, data
  - bookId -> Book (many-to-one)
- **Note**: bookId, title, text, created
  - bookId -> Book (many-to-one)
- **VirtualLibrary**: name, query
  - saved search query (LIB-R09) -> Book (many-to-many)
- **ConversionJob**: inputPath, inputFormat, outputFormat, options, outputProfile
  - outputProfile -> OutputProfile (many-to-one)
  - keyed by book+format (CVT-R04) -> ConversionOption (many-to-one)
- **ConversionOption**: bookId, format, serializedOptions
  - bookId -> Book (many-to-one)
- **OutputProfile**: name, deviceClass, fontSize, lineHeight, margins
- **DeviceDriver**: name, deviceClass, formats, settings
  - claimed device class (DEV-R02) -> DetectedDevice (one-to-many)
  - books written per device (DEV-R04) -> DeviceBook (one-to-many)
- **DetectedDevice**: name, uid, bus, mountpoint
  - claimed by driver (DEV-R02) -> DeviceDriver (many-to-one)
  - device filesystem -> DeviceBook (one-to-many)
- **DeviceBook**: path, title, author, size, hasCover
  - matched library book (DEV-R10) -> Book (many-to-one)
  - DeviceAnnotation.bookPath -> DeviceAnnotation (one-to-many)
- **DeviceAnnotation**: bookPath, type, text, page, timestamp
  - bookPath -> DeviceBook (many-to-one)
  - stored in last_read_positions/annotations (DEV-R07) -> Book (many-to-one)
- **ScheduledJob**: name, schedule, lastRun, enabled
  - JobResult.jobId -> JobResult (one-to-many)
  - news recipe jobs (JOB-R02) -> NewsRecipe (one-to-many)
- **NewsRecipe**: name, url, oldestArticle, autoCleanup, filters
- **JobResult**: jobId, status, progress, error
  - jobId -> ScheduledJob (many-to-one)
- **ServerUser**: username, passwordHash, permissions
- **ServerLibrary**: id, uuid, path, enabled
  - library_id UUID (LIB-R14) -> Book (one-to-many)
- **BanEntry**: key, failures, bannedUntil
- **KosyncPeer**: deviceId, lastSync, books
  - books -> Book (many-to-many)
- **MetadataSource**: name, capabilities, touchedFields, options
  - SourcePrefs.sourceName -> SourcePrefs (one-to-many)
  - downloaded records (SCR-R03) -> DownloadedMetadata (one-to-many)
- **DownloadedMetadata**: title, authors, identifiers, comments, rating, series, coverUrl
  - source plugin (SCR-R01) -> MetadataSource (many-to-one)
  - merged into book metadata (SCR-R10) -> Book (many-to-one)
- **SourcePrefs**: sourceName, selectedFields, timeout, customOptions
  - sourceName -> MetadataSource (many-to-one)

## Contracts
- Contract `content_server_api` [http] content-server -> library -> kosync_peers -> ebook_reader_devices (SRV-R01, SRV-R02, SRV-R03, SRV-R04, SRV-R05, SRV-R06, SRV-R07, SRV-R11)
  - idempotency: book downloads use ETag caching keyed by book id, format, size and mtime (SRV-R07)
- Contract `kosync_sync` [event] content-server -> kosync_peers (SRV-R08)
  - idempotency: sync exchanges are peer-to-peer document merges; repeated syncs converge (SRV-R08)
  - on_failure: a failed sync leaves both sides unchanged; peers retry on next connection
- Contract `on_demand_conversion` [http] conversion -> content-server (SRV-R10, CVT-R01, CVT-R07)
  - idempotency: converts a copy for download without modifying the stored book files (SRV-R10)
  - on_failure: failed conversions report the error and never present partial output as valid (CVT-R07)
- Contract `device_sync` [job] devices -> library -> conversion (DEV-R01, DEV-R03, DEV-R04, DEV-R05, DEV-R06, DEV-R07, DEV-R10)
  - idempotency: uploads convert per device format preferences; deletes remove file plus device index (DEV-R03, DEV-R06)
  - on_failure: upload aborts with FreeSpaceError distinguishing main memory from SD card; no partial book presented (DEV-R05, DEV-R07)
- Contract `metadata_scraping` [http] scraper -> library -> jobs (SCR-R01, SCR-R02, SCR-R03, SCR-R05, SCR-R09, SCR-R10)
  - idempotency: identifier lookups are deterministic per (type, value); downloaded identifiers merge into the book set (SCR-R02, SCR-R10)
  - on_failure: source failures surface as errors to the caller; bulk update applies per-book results independently (SCR-R09, JOB-R05)
- Contract `scheduled_jobs` [job] jobs -> library -> scraper (JOB-R01, JOB-R02, JOB-R03, JOB-R04, JOB-R05, JOB-R06, JOB-R07, JOB-R08, JOB-R09)
  - idempotency: recipes skip articles older than oldestArticle cutoff on reruns (JOB-R03)
  - on_failure: a failed job reports its error and does not corrupt library state; jobs are independent (JOB-R09)

---
Gate status: OK
