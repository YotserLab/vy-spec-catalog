# Spec (generated; do not edit)

**Offline-first maps and GPS app: downloads OpenStreetMap-derived map data, searches and routes without connectivity, and manages personal bookmarks, tracks and navigation.**  (size M)

**Users:** user: Single local user of the app on mobile or desktop who maps, searches, routes and records tracks

**Scope:** Offline map data download, storage, updates and map styles; Offline search over downloaded map data and bookmarks; Offline routing for car, pedestrian, bicycle, transit and ruler modes; Bookmarks and folders with KML-based persistence and import/export; GPS track recording, filtering, statistics, import/export and archival; User preferences: units, map style, language, developer mode

**Out of scope:** Online map tiles or server-side geocoding (the app works fully offline); Account system, cloud sync or multi-user collaboration; Map data generation pipeline (generator tool) details beyond file formats; Traffic data providers and live traffic tiles

## bookmarks (BKM) - Personal bookmarks organized in named groups/folders, persisted as KML documents, with colors, icons, tracks and areas, plus KML/GPX/GeoJSON/KMZ import and export.
- **Bookmark**: id, localId, name, description, color, icon, customName, position, featureTypes, viewportScale
- **Category**: id, name, description, imageUrl, annotation, visible, authorName, rating, reviewsNumber
- **TrackData**: id, name, description, layers, timestamp, geometry, visible, stops, routerType
- `BKM-R01` Bookmarks are stored as KML documents inside the app's private storage directory, split into named group files that act as folders.
- `BKM-R02` Each bookmark carries name, description, color from a predefined palette, icon type, optional custom name and a viewport scale for how zoomed-in it appears.
- `BKM-R03` Categories (folders) hold a name, optional description, image, annotation, visibility flag, author info, rating and review counters.
- `BKM-R04` Tracks and areas live inside the same KML collection as bookmarks, each with its own id and visibility flag.
- `BKM-R05` Import accepts KML, KMZ (zipped KML), KMB (binary KML), GPX and GeoJSON files and merges their content into the collection.
- `BKM-R06` Export produces KML/KMZ/GPX/GeoJSON files shareable through the platform share sheet, with one file per top-level group when exporting multiple.
- `BKM-R07` Deleting a category moves it to a recently-deleted list so it can be restored instead of being lost immediately.
- `BKM-R08` Bookmark loading runs asynchronously so large collections do not block the UI; imported tracks without timestamps get the import time.
- `BKM-R09` Each bookmark can store elevation information for its position when terrain data is available.
- `BKM-R10` User-created marks receive locally assigned ids that are preserved across saves and imports.

**Stories:**
- `BKM-UC01` [P1] User drops a pin and saves it into a folder (BKM-R01, BKM-R02, BKM-R03)
  - Given a map position, when the user saves a bookmark with name and color into a category, then it persists in the KML collection and renders on the map.
- `BKM-UC02` [P1] User imports a GPX file of saved places (BKM-R05, BKM-R08)
  - Given a GPX file, when import runs, then its waypoints and tracks are merged into the collection asynchronously.
- `BKM-UC03` [P2] User shares a folder as KML via the OS share sheet (BKM-R06)
  - Given a category with content, when export is requested, then a KML file is produced and offered to share apps.

## tracks (TRK) - GPS track recording with signal filtering and decimation, multi-line geometry with timestamps and styled layers, stops, statistics, import/export and archival.
- **GpsTrack**: id, name, description, layers, timestamps, visible, routerType, stops, statistics
- `TRK-R01` GPS recording only runs while the GpsTrackingEnabled setting is on and a position source delivers fixes.
- `TRK-R02` The track filter drops fixes lacking speed data or with horizontal accuracy worse than the configurable threshold (default 250 meters).
- `TRK-R03` The filter also drops replayed duplicate fixes, fixes implying acceleration above 2 m/s², direction reversals beyond 45 degrees and jumps beyond twice the predicted distance.
- `TRK-R04` Close points closer than 10 meters to the last accepted point are decimated out of the recorded track.
- `TRK-R05` A recorded track stores multi-line geometry where each section has at least two points and optionally aligned per-point capture timestamps.
- `TRK-R06` Tracks render with styled layers carrying color and line width, and can hold named intermediate stops on the route.
- `TRK-R07` Track statistics compute distance, duration and elevation metrics shown on the track's place page.
- `TRK-R08` Tracks can be imported and exported through the same KML/KMZ/KMB/GPX/GeoJSON formats as bookmarks.
- `TRK-R09` A built route can be saved as a track preserving its router type and intermediate stops.
- `TRK-R10` Composite tracks combine multiple recorded segments into a single viewable entity.
- `TRK-R11` When location sharing archives data, finished archives keep at most 100 files or 10 archives and respect a minimum free disk space.

**Stories:**
- `TRK-UC01` [P1] User starts GPS recording on a hike (TRK-R01, TRK-R02, TRK-R03, TRK-R04, TRK-R05)
  - Given tracking enabled and movement, when fixes arrive, then noisy and duplicate points are filtered and the clean track is stored with timestamps.
- `TRK-UC02` [P1] User reviews distance and elevation of a recorded track (TRK-R07)
  - Given a stored track, when its place page opens, then computed statistics are displayed.
- `TRK-UC03` [P2] User exports a track as GPX (TRK-R08)
  - Given a track, when GPX export runs, then a file with the path and timestamps is produced for sharing.

## routing (RTE) - Fully offline turn-by-turn routing over downloaded map data for car, pedestrian, bicycle, transit and ruler modes, with road options, alternatives and follow mode.
- **Checkpoints**: start, vias, finish, startDirection
- **Route**: geometry, distance, duration, eta, alternatives, routerType
- **RoutingOptions**: usual, toll, motorway, ferry, dirty, steps, difficultTrail
- `RTE-R01` Five router types exist: Vehicle (car), Pedestrian, Bicycle, Transit and Ruler (straight-line fallback).
- `RTE-R02` Routing runs entirely on locally downloaded map files; cross-border routes connect road graphs of adjacent downloaded countries.
- `RTE-R03` A route request is defined by ordered checkpoints (start, optional via points, finish) plus an optional start direction for car routing.
- `RTE-R04` Per-vehicle road option masks let the user include or exclude toll roads, motorways, ferries, unpaved roads, steps and difficult trails.
- `RTE-R05` Alternative routes can be computed alongside the main route and are rendered muted while the active route is highlighted.
- `RTE-R06` A route-optimization setting can reorder or adjust multi-checkpoint routes when enabled.
- `RTE-R07` Transit routing combines pedestrian walking with scheduled transit segments from the map data.
- `RTE-R08` Traffic-sensitive routers factor live traffic updates into weights and ETA when traffic data is present.
- `RTE-R09` When map data is missing along the way, the router falls back or reports inability instead of producing a partial fake route.
- `RTE-R10` A finished route can be followed turn-by-turn with position tracking and rerouting, or saved as a track keeping its router type and stops.

**Stories:**
- `RTE-UC01` [P1] User routes by car avoiding tolls between two cities offline (RTE-R01, RTE-R02, RTE-R03, RTE-R04)
  - Given downloaded maps and checkpoints, when car routing runs with toll excluded, then a route avoiding toll roads with distance and ETA is produced.
- `RTE-UC02` [P1] User compares alternative routes (RTE-R05)
  - Given a route request with alternatives enabled, when results return, then the main route is active and alternatives render distinctly.
- `RTE-UC03` [P2] User follows a pedestrian route with voice-free turn instructions (RTE-R10)
  - Given a built pedestrian route, when follow mode starts, then the position is tracked against the route and deviations trigger updates.

## map-data (MAP) - Offline map data lifecycle: country hierarchy metadata, .mwm map and .twm terrain downloads, diff-based updates, styles and local storage management.
- **Country**: id, name, status, size, downloadedBytes, totalBytes
- **MapFile**: fileName, version, status, size
- States MapFile: NotDownloaded -> InQueue -> Downloading -> Applying -> OnDisk | OnDiskOutOfDate -> Downloading
- `MAP-R01` The app fetches a country hierarchy and file metadata (names, sizes, versions, checksums) from a metaserver; map content itself comes from file downloads.
- `MAP-R02` Each downloadable unit is a compiled .mwm map file and optionally a .twm terrain file stored under the app's data directory.
- `MAP-R03` Downloaded files move through states NotDownloaded, InQueue, Downloading, Applying (diff update), OnDisk and OnDiskOutOfDate when a newer version exists.
- `MAP-R04` Updates apply binary diffs to existing files instead of redownloading whole maps when possible.
- `MAP-R05` Files are verified against metadata checksums before being trusted on disk; corrupt downloads are retried by the downloader queue.
- `MAP-R06` Seven map styles exist (default, vehicle and outdoors families in light and dark variants, plus merged) and switching style reloads the classifier and drawing rules.
- `MAP-R07` Downloads are blocked on cellular networks unless the user explicitly enables cellular download, which auto-disables after one hour.
- `MAP-R08` Users can delete downloaded maps to free space; deleting parent country data removes its files.
- `MAP-R09` The country tree lets users pick whole countries or drill into regions to download only needed areas.
- `MAP-R10` Map rendering reads only local files; a missing file area simply renders no data rather than failing.

**Stories:**
- `MAP-UC01` [P1] User downloads a country for offline use (MAP-R01, MAP-R02, MAP-R03, MAP-R09)
  - Given the country list, when the user selects a region and confirms, then its .mwm file downloads, verifies and becomes OnDisk.
- `MAP-UC02` [P1] App notifies user that a downloaded map has an update (MAP-R03, MAP-R04)
  - Given an OnDisk file whose metadata version is older, when metadata refreshes, then the file becomes OnDiskOutOfDate and can be diff-updated.
- `MAP-UC03` [P2] User frees space by removing unused countries (MAP-R08)
  - Given downloaded countries, when the user deletes one, then its files are removed and the area no longer renders offline.

## search (SRC) - Fully offline search over downloaded map data: everywhere queries for POIs, streets, addresses and cities, viewport-scoped search, downloader country search and bookmark search.
- **SearchParams**: query, locale, center, radius, categories
- **SearchResult**: name, type, position, address, distance
- `SRC-R01` Search runs entirely offline against downloaded .mwm map files plus the local bookmark collection.
- `SRC-R02` Everywhere search resolves a free-text query into ranked results covering POIs, streets, addresses, cities and raw coordinates.
- `SRC-R03` Viewport search restricts results to the currently visible map area for quick local lookup.
- `SRC-R04` Downloader search answers which downloadable countries or regions contain a place name, helping users pick maps to download.
- `SRC-R05` Search categories come from a synonym table where each entry lists OSN types, translation synonyms and an optional minimum character count before suggestions trigger.
- `SRC-R06` Category matching includes sub-types unless a sub-type defines its own entry.
- `SRC-R07` Results carry localized names, feature type, position and optional address details for display and navigation handoff.
- `SRC-R08` Queries can be skipped when unchanged and results are computed off the UI thread to keep typing responsive.
- `SRC-R09` Bookmarks are searchable through the same interface and return bookmark results alongside map features.

**Stories:**
- `SRC-UC01` [P1] User searches a restaurant name offline (SRC-R01, SRC-R02, SRC-R05, SRC-R07)
  - Given downloaded maps, when the user types a POI name, then ranked local results appear without network access.
- `SRC-UC02` [P1] User finds which country to download for a place (SRC-R04)
  - Given a place name not yet downloaded, when downloader search runs, then the containing region is suggested for download.
- `SRC-UC03` [P2] User searches only within the visible map area (SRC-R03)
  - Given the current viewport, when viewport search runs, then only features inside it are returned.

## preferences (PREF) - User preferences persisted in platform string storage: measurement units, map style, map language, developer mode, tracking toggle and location accuracy threshold.
- **Setting**: key, value
- `PREF-R01` Preferences are stored as string key-value pairs through a platform abstraction so each OS persists them natively.
- `PREF-R02` Measurement units switch between Metric and Imperial and affect distance, speed and elevation formatting app-wide.
- `PREF-R03` Map style selection picks one of seven styles (default, vehicle and outdoors families in light and dark variants, plus merged); dark variants are applied automatically with system dark mode.
- `PREF-R04` A map language code setting controls which localized feature names the map shows.
- `PREF-R05` Developer mode unlocks debug commands and diagnostics and is gated behind a hidden settings toggle.
- `PREF-R06` GPS tracking enablement and the minimum horizontal accuracy threshold for the track filter are user-configurable settings.
- `PREF-R07` Route-optimization and per-vehicle road option masks are persisted as settings so choices survive restarts.
- `PREF-R08` Some settings (donation URL, anonymous id) are configured externally by the metaserver rather than by the user.

**Stories:**
- `PREF-UC01` [P1] User switches distance units to imperial (PREF-R02)
  - Given metric units, when the user selects imperial, then distances, speeds and elevations re-render in miles/feet/mph.
- `PREF-UC02` [P2] User enables developer mode for diagnostics (PREF-R05)
  - Given developer mode off, when enabled through the hidden toggle, then debug commands become available in search.

## Non-functional
- `NF01` All core features (map display, search, routing, bookmarks, tracks) work without network connectivity once map data is downloaded.
- `NF02` Heavy operations (track filtering, bookmark loading, routing) run off the UI thread to keep the interface responsive.
- `NF03` Map data files are verified against checksums from the metadata server before being trusted on disk.
- `NF04` The codebase is C++ with per-platform frontends (Qt desktop, iOS Swift, Android Java/Kotlin) sharing one core library.

## Assumptions (assumed, not confirmed)
- `A01` Single-user local app; no server-side accounts exist in scope.
- `A02` Map data licensing (ODbL/CC terms) is a distribution concern, not a runtime rule.

## Constraints
- **team**: na: upstream open-source project with no fixed delivery team
- **deadline**: na: rolling upstream release cadence
- **budget_monthly**: na: free open-source app; map data hosted by the project
- **infra_allowed**: ['mobile app stores (iOS App Store, Google Play)', 'desktop packages built with Qt (Linux, Windows, macOS)', 'HTTP(S) download of compiled .mwm/.twm map files', 'local device storage for map data, bookmarks and tracks']
- **infra_forbidden**: ['server-side user accounts or cloud sync', 'online-only vector tile servers', 'mandatory telemetry or analytics backend']

## Technical plan
- **core**: C++ core library (geometry, indexer, routing engine, bookmarks/KML, tracks) shared by all platforms
- **platforms**: Qt desktop frontend; iOS Swift and Android Java/Kotlin thin wrappers over the C++ core
- **map_data**: compiled binary .mwm (map) and .twm (terrain) files downloaded over HTTP(S); offline-first
- **routing**: built-in C++ routing engine; results expressed as geometry/distance/duration
- **persistence**: KML for bookmarks, GPX for tracks, platform key-value settings
- `D01` Offline-first compiled binary map files verified by checksum
  - because: NF01 requires all core features without connectivity and NF03 requires checksum verification before trusting files
  - rejected: online vector tiles or server-side map rendering
  - accepted_loss: large initial downloads and slower map-data update cadence
  - revisit_when: constraints change or map sizes exceed device storage budgets
- `D02` One shared C++ core with thin native frontends per platform
  - because: NF04 documents the shared-core architecture; avoids three reimplementations of routing and indexing
  - rejected: per-platform reimplementation in each language
  - accepted_loss: JNI/Swift bridge complexity and harder platform debugging
  - revisit_when: a platform can no longer host the C++ core
- `D03` KML/GPX interchange formats for bookmarks and tracks
  - because: Interoperability with external GIS tools and easy import/export
  - rejected: proprietary-only binary persistence
  - accepted_loss: KML cannot express every internal bookmark field natively
  - revisit_when: interchange requirements grow beyond KML/GPX
- `D04` Heavy work (track filtering, bookmark loading, routing) off the UI thread
  - because: NF02 requires the interface to stay responsive
  - rejected: synchronous computation on the UI thread
  - accepted_loss: extra threading and cancellation plumbing
  - revisit_when: profiling shows the background pipeline is the bottleneck

## Data model
- **Bookmark**: id, localId, name, description, color, icon, customName, position, featureTypes, viewportScale
- **Category**: id, name, description, imageUrl, annotation, visible, authorName, rating, reviewsNumber
- **TrackData**: id, name, description, layers, timestamp, geometry, visible, stops, routerType
- **GpsTrack**: id, name, description, layers, timestamps, visible, routerType, stops, statistics
- **Checkpoints**: start, vias, finish, startDirection
- **Route**: geometry, distance, duration, eta, alternatives, routerType
- **RoutingOptions**: usual, toll, motorway, ferry, dirty, steps, difficultTrail
- **Country**: id, name, status, size, downloadedBytes, totalBytes
  - fileName -> MapFile (one-to-many)
- **MapFile**: fileName, version, status, size
- **SearchParams**: query, locale, center, radius, categories
- **SearchResult**: name, type, position, address, distance
- **Setting**: key, value

## Contracts
- Contract `map_data_download` [http] Organic Maps data server -> map-data (MAP-R01, MAP-R03)
  - idempotency: files replaced atomically after checksum verification; re-download is safe
- Contract `route_computation` [http] routing -> tracks -> bookmarks (RTE-R01, TRK-R05)
  - idempotency: pure function of Checkpoints + RoutingOptions + map data; same input yields same route
- Contract `offline_search` [http] map-data -> search (SRC-R01, MAP-R05)
  - idempotency: read-only query over the local index
- Contract `bookmark_interchange` [job] bookmarks -> KML/GPX interchange files (BKM-R07, TRK-R09)
  - idempotency: export regenerates the file; import validates before merging
  - on_failure: invalid files rejected with an error; partial imports are not committed

---
Gate status: OK
