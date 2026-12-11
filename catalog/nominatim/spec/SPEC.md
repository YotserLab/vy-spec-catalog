# Spec (generated; do not edit)

**Self-hosted geocoding service that imports OpenStreetMap data into PostgreSQL and answers forward search, reverse geocoding, place lookup and details queries over HTTP.**  (size L)

**Users:** anonymous: Unauthenticated API client issuing search, reverse, lookup, details and status requests; user: Authenticated API client with the same read-only query access plus configured access controls; administrator: Operator who runs the import, replication, indexing, freeze and maintenance CLI commands

**Scope:** forward search endpoint with free-text and structured queries, limits, dedupe and filters; reverse geocoding endpoint mapping coordinates to features via zoom-to-rank mapping; lookup, details, status, deletable and polygons endpoints; initial database import pipeline from OSM extracts through osm2pgsql into placex tables; replication-based continuous updates with sequence tracking, diff size caps and indexing flags; freeze mode that drops update-only tables for read-only serving

**Out of scope:** the OSM website frontend and its API (covered by the openstreetmap spec); osm2pgsql internals, ICU tokenizer algorithms and sanitizer rule details; ASGI server scaffolding (Falcon/Starlette adapters) beyond endpoint behavior; TIGER/US postcode and special phrases import internals beyond their role in import; authentication and rate limiting of the HTTP layer, which is deployment-specific; frontend/UI concerns - Nominatim is a backend service

## search (SRC) - Forward geocoding search endpoint - accepts a free-text query or structured address parts, clamps result limits, deduplicates and filters by country, viewbox, feature type and data layer.
- **SearchResult**: place_id, osm_type, osm_id, display_name, lat, lon, category, type, rank, boundingbox
- `SRC-R01` A search accepts either a free-text q parameter or structured parts (amenity, street, city, county, state, postalcode, country) but never both together.
- `SRC-R02` The limit parameter defaults to 10 and is clamped between 1 and 50 results.
- `SRC-R03` When dedupe is enabled (the default) the backend fetches extra candidates and drops results sharing the same OSM id or the same category, display name and address rank.
- `SRC-R04` countrycodes restricts results to the given comma-separated country list.
- `SRC-R05` viewbox optionally biases or bounds results; bounded=1 makes it a hard filter instead of a preference.
- `SRC-R06` featureType maps to rank ranges - country 4, state 8, city 14-16, settlement 8-20 - and forces address-layer filtering.
- `SRC-R07` The layer parameter accepts a comma-separated list of data layers; unknown layer names are rejected and multiple layers are unioned.
- `SRC-R08` A query consisting only of coordinates is treated as a reverse lookup with a 0.1 degree radius.
- `SRC-R09` exclude_place_ids removes previously returned places from subsequent queries.
- `SRC-R10` include and exclude parameters filter results by feature class or type names.
- `SRC-R11` Structured queries with no recognized parts fall back to searching the joined text.

**Stories:**
- `SRC-UC01` [P1] User searches for an address by free text (SRC-R01, SRC-R02, SRC-R03)
  - Given q='1600 Pennsylvania Ave', when searched, then up to 10 deduplicated results are returned in the requested format
  - Given both q and city parameters, when submitted, then the request is rejected as invalid usage
- `SRC-UC02` [P1] User searches within a region (SRC-R04, SRC-R05)
  - Given countrycodes=de and a viewbox with bounded=1, when searched, then only German results inside the box are returned
  - Given bounded absent, when searched with a viewbox, then results outside the box may still appear ranked lower
- `SRC-UC03` [P2] User searches for a category of places (SRC-R06, SRC-R10)
  - Given featureType=city, when searched, then only results with rank between 14 and 16 are returned
  - Given exclude=place:house, when searched, then matching excluded types are filtered out
- `SRC-UC04` [P3] User searches structured address fields (SRC-R01, SRC-R11)
  - Given city and country parameters without q, when searched, then the structured address search runs over those parts
  - Given only unrecognized structured parts, when searched, then the joined text is used as the query

## reverse (REV) - Reverse geocoding endpoint - maps a coordinate to the most relevant containing feature, with zoom mapped to a rank ceiling and optional address, geometry and layer filters.
- **ReverseResult**: place_id, osm_type, osm_id, display_name, lat, lon, category, rank, boundingbox
- `REV-R01` Reverse requires numeric lat and lon parameters; the coordinate is looked up for the closest matching feature.
- `REV-R02` The zoom parameter is clamped to 0-18 and mapped through a fixed table to a maximum feature rank, so higher zoom prefers smaller features.
- `REV-R03` addressdetails defaults to true on reverse results and returns the hierarchical address parts.
- `REV-R04` extratags, namedetails and entrances flags add extra tag names, all name variants and entrance nodes to the result.
- `REV-R05` Polygon output may be requested as geojson, kml, svg or text; geojson also applies to geojson/geocodejson formats, and the number of selected output types is capped by configuration.
- `REV-R06` polygon_threshold simplifies returned geometry with a configurable tolerance.
- `REV-R07` The layer parameter filters which data layers may produce the reverse result.
- `REV-R08` When no feature matches the coordinate, the endpoint returns an empty result set rather than an error.
- `REV-R09` Entrances may be included as separate point results when requested.

**Stories:**
- `REV-UC01` [P1] User drops a pin and gets the address (REV-R01, REV-R02, REV-R03)
  - Given lat=52.5 and lon=13.4 with default zoom, when reversed, then the most relevant feature at that zoom's rank ceiling is returned with address details
  - Given zoom=3, when reversed, then only country-level or larger features are eligible
- `REV-UC02` [P2] User requests polygon geometry for a result (REV-R05, REV-R06)
  - Given polygon_geojson=1 and polygon_threshold=0.001, when reversed, then the result geometry is returned as simplified GeoJSON
  - Given more polygon output types than the configured maximum, when requested, then the request is rejected
- `REV-UC03` [P3] User restricts reverse to specific data layers (REV-R07)
  - Given layer=address,poi, when reversed, then only features from those layers are considered

## places (PLS) - Place lookup, details, status and diagnostics endpoints - resolve places by OSM id, internal place_id or postcode, fetch full details, and report database freshness and import problems.
- **Place**: place_id, osm_type, osm_id, class, type, name, address, extratags, geometry
- **ImportStatus**: lastimportdate, sequence_id, indexed
- `PLS-R01` Details accepts exactly one identifier style - place_id, postcode reference, or osmtype plus osmid with optional class - and rejects requests missing all of them.
- `PLS-R02` Details returns 404 when no place matches the given identifier.
- `PLS-R03` Lookup accepts a comma-separated osm_ids list where each id must start with N, W, R, n or w followed by digits; malformed entries are skipped.
- `PLS-R04` Lookup rejects requests exceeding the configured maximum number of object ids.
- `PLS-R05` Lookup of an empty or fully invalid id list returns an empty result set.
- `PLS-R06` Details can include address parts, entrances, linked places, parent hierarchy and keywords via boolean flags.
- `PLS-R07` Details polygon output is limited to geojson, and group_hierarchy controls address grouping in the output.
- `PLS-R08` Status reports software version, database version, last import date in UTC and an OK message; HTTP status is 500 when the internal status is non-zero.
- `PLS-R09` The deletable endpoint lists OSM objects marked for deletion that are kept in the database to minimize disruption.
- `PLS-R10` The polygons endpoint lists import polygon errors, filterable by days, class and reduced flag, capped at 1000 rows.

**Stories:**
- `PLS-UC01` [P1] User resolves an OSM object to full place details (PLS-R01, PLS-R02, PLS-R06)
  - Given osmtype=W and osmid=123 with addressdetails, when details is called, then the way's full record with address parts is returned
  - Given a place_id that does not exist, when details is called, then a 404 error is returned
- `PLS-UC02` [P1] User batch-resolves known OSM ids (PLS-R03, PLS-R04, PLS-R05)
  - Given osm_ids=N123,W456,R789, when lookup is called, then up to the configured maximum matching places are returned
  - Given more ids than the configured maximum, when lookup is called, then the request is rejected
- `PLS-UC03` [P2] Operator checks database freshness (PLS-R08)
  - Given a healthy database, when status is called, then status 0, software version and last import date are returned with HTTP 200
  - Given an unhealthy status, when status is called, then the payload reports the error and HTTP 500 is returned
- `PLS-UC04` [P3] Operator inspects import problems (PLS-R09, PLS-R10)
  - Given polygons?days=7&reduced=1, when called, then only area-reduced errors from the last 7 days are listed, newest first, up to 1000

## import (IMP) - Initial database build - an OSM extract is loaded through osm2pgsql into staging tables, data is copied into the placex search tables in parallel, postcodes and indices are computed, and the database may be frozen for read-only serving.
- **ImportRun**: osm_files, threads, reverse_only, no_partitions, no_updates, stage
- **ImportStatus**: lastimportdate, sequence_id, indexed
- States ImportRun: prepared -> osm_loaded -> data_loaded -> indexed -> frozen
- `IMP-R01` Import requires at least one OSM input file unless continuing an interrupted import or only preparing the database skeleton.
- `IMP-R02` --continue resumes at one of the stages import-from-file, load-data, indexing or db-postprocess and cannot be combined with --osm-file or --prepare-database.
- `IMP-R03` Database skeleton creation builds the PostGIS-backed schema and grants for the configured web user.
- `IMP-R04` osm2pgsql loads the OSM file(s) into planet_osm staging tables with a cache size guessed from file size and available memory unless overridden.
- `IMP-R05` After loading, data tables are truncated, then placex and location_property_osmline are populated from staging in parallel chunks keyed by osm_id modulo thread count.
- `IMP-R06` A reverse-only import skips creating search tables and indexes so only reverse geocoding is possible.
- `IMP-R07` Postcodes are computed and search indices created unless disabled; invalid leftover indices from a failed run are dropped first.
- `IMP-R08` An import that produces no placex rows fails unless ignore-errors is set.
- `IMP-R09` --no-updates omits tables only needed for later replication updates; freeze drops remaining update-only tables and the flatnode file.
- `IMP-R10` A frozen database is detected by the absence of the place table and cannot accept replication updates.

**Stories:**
- `IMP-UC01` [P1] Operator builds a Nominatim database from a planet extract (IMP-R01, IMP-R04, IMP-R05, IMP-R07)
  - Given an .osm.pbf file, when import runs, then osm2pgsql loads staging tables and placex is populated in parallel chunks before indices are built
  - Given an import producing zero placex rows, when the check runs, then the import fails unless ignore-errors was given
- `IMP-UC02` [P2] Operator builds a reverse-only database (IMP-R06)
  - Given --reverse-only, when import runs, then search tables and indices are skipped and the /search endpoint reports unavailable
- `IMP-UC03` [P2] Operator resumes an interrupted import (IMP-R02)
  - Given --continue load-data, when run, then only the data-loading stage and later stages execute
  - Given --continue with --osm-file, when run, then the arguments are rejected
- `IMP-UC04` [P3] Operator freezes a finished database (IMP-R09, IMP-R10)
  - Given a completed database, when frozen, then update-only tables and the flatnode file are dropped and is_frozen reports true

## replication (REP) - Continuous update pipeline - the database tracks an OSM replication sequence, periodically downloads diffs up to a size cap, applies them through osm2pgsql in append mode, flushes deletions and records progress with an indexed flag.
- **ReplicationState**: sequence_id, lastimportdate, indexed
- **DiffBatch**: sequence_from, sequence_to, size_kb
- States ReplicationState: uninitialized -> active -> lagging -> up_to_date
- `REP-R01` Replication must be initialized before updates; init maps the database date minus a 3-hour safety margin to a replication sequence and fails if the service is unreachable.
- `REP-R02` check_for_updates compares the stored sequence with the replication service state and reports up-to-date or new-data-available exit codes.
- `REP-R03` Each update downloads diffs starting at sequence_id + 1 up to a configured maximum size in KB.
- `REP-R04` Before downloading, the updater sleeps until the configured update interval has elapsed since the last import date.
- `REP-R05` When data is waiting to be indexed, an indexed_only run skips the download and reports more pending.
- `REP-R06` Applied diffs are written to a temp file, loaded by osm2pgsql in append mode with JIT disabled, then pending deletions are flushed.
- `REP-R07` After a successful apply, the stored sequence and timestamp advance and the indexed flag is set false until indexing completes.
- `REP-R08` An update that finds no new diffs leaves the status untouched and reports no changes.
- `REP-R09` The --once flag exits after a single update; --catch-up keeps running until no changes remain.
- `REP-R10` After replication updates, indexing runs unless disabled, restoring the indexed flag.

**Stories:**
- `REP-UC01` [P1] Operator initializes replication on a fresh import (REP-R01, REP-R02)
  - Given a database with an import date, when --init runs, then the replication sequence is stored and check reports the current state
  - Given an unreachable replication URL, when --init runs, then it fails with a usage error
- `REP-UC02` [P1] Daemon applies pending diffs on an interval (REP-R03, REP-R04, REP-R06, REP-R07)
  - Given pending diffs and elapsed interval, when update runs, then diffs are downloaded, osm2pgsql appends them, deletions flush and the sequence advances with indexed=false
  - Given the interval has not elapsed, when update runs, then it sleeps until the interval boundary
- `REP-UC03` [P2] Operator catches up after downtime (REP-R09, REP-R03)
  - Given many pending sequences, when --catch-up runs, then updates repeat in capped batches until no changes remain
- `REP-UC04` [P2] Update skipped while indexing is pending (REP-R05, REP-R10)
  - Given indexed=false and indexed_only mode, when update runs, then it reports more pending without downloading
  - Given an update with do_index enabled, when indexing finishes, then the indexed flag returns to true

## Non-functional
- `NF01` All query endpoints are read-only against the imported database; writes happen only through import and replication jobs.
- `NF02` Search candidate fetching over-allocates results when dedupe is on so post-filtering still fills the requested limit.
- `NF03` Replication state is a single import_status row holding last import date, sequence id and indexed flag.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream osm-search/Nominatim at commit ae97141e7e438aecd369be765be81126b520ec7d on branch master.
- `A02` The service is primarily consumed via its v1 HTTP API; CLI sub-commands are described as operator workflows.
- `A03` Deployment concerns (reverse proxies, TLS, container orchestration) are out of scope.

## Constraints
- **team**: Nominatim community (osm-search/Nominatim maintainers)
- **deadline**: na: community open-source project without a fixed delivery deadline
- **budget_monthly**: na: self-hostable open-source codebase; cost is limited to the operator's own infrastructure
- **infra_allowed**: ['postgresql with postgis extension', 'icu tokenizer and osm2pgsql for import', 'python 3 runtime', 'openstreetmap .osm.pbf extracts']
- **infra_forbidden**: ['proprietary geocoding api as a data dependency', 'non-postgresql primary datastore']

## Technical plan
- **backend**: Python 3 service exposing a v1 HTTP API via Falcon/Starlette ASGI adapters
- **database**: PostgreSQL + PostGIS as the single datastore; ICU tokenizer and osm2pgsql feed the import pipeline
- **import**: CLI-driven osm2pgsql import of .osm.pbf extracts into placex tables
- **replication**: sequence-tracked diff replication with capped batch sizes and an indexing flag
- **api**: read-only HTTP endpoints: /search, /reverse, /lookup, /details, /status
- `D01` All geocoding state lives in one PostgreSQL/PostGIS database populated offline; the HTTP layer is strictly read-only
  - because: query latency must stay low and predictable; writes only happen through import and replication jobs (NF01, constraints.infra_forbidden)
  - rejected: serving queries from a separate search engine index
  - accepted_loss: freshness is bounded by replication lag and indexing progress
  - revisit_when: replication lag exceeds acceptable freshness for a deployment
- `D02` Import is a staged CLI pipeline (osm2pgsql load, indexing, partitioning) resumable per stage
  - because: planet-scale imports take hours; operators need restartable stages instead of one monolithic run (IMP-R02, IMP-R04)
  - rejected: single transactional import of the whole planet file
  - accepted_loss: a failed import leaves partially loaded tables until rerun
  - revisit_when: staged import cannot satisfy memory or time budgets
- `D03` Replication applies capped-size diff batches tracked by a single import_status row holding sequence id and indexed flag
  - because: continuous updates must be resumable and observable; one status row is the single source of truth (NF03, REP-R04)
  - rejected: applying diffs directly without sequence tracking
  - accepted_loss: query results can lag the latest OSM state until indexing completes
  - revisit_when: multi-region replication needs per-shard status tracking
- `D04` Freeze mode drops update-only tables so the database serves pure read queries
  - because: read-only replicas and archival deployments save storage and simplify backups (IMP-R09)
  - rejected: keeping update tables on read-only instances
  - accepted_loss: frozen databases can never resume replication without reimport
  - revisit_when: a deployment needs freeze/unfreeze cycles without reimport

## Data model
- **Place**: place_id, osm_type, osm_id, class, type, name, address, extratags, geometry
  - place_id -> SearchResult (one-to-many)
  - place_id -> ReverseResult (one-to-many)
- **ImportRun**: osm_files, threads, reverse_only, no_partitions, no_updates, stage
  - import_status row written by the run -> ImportStatus (one-to-one)
- **ImportStatus**: lastimportdate, sequence_id, indexed
  - sequence_id -> ReplicationState (one-to-one)
  - sequence range tracking -> DiffBatch (one-to-many)
- **ReplicationState**: sequence_id, lastimportdate, indexed
  - sequence_from/sequence_to -> DiffBatch (one-to-many)
- **DiffBatch**: sequence_from, sequence_to, size_kb
  - sequence range -> ReplicationState (many-to-one)
- **SearchResult**: place_id, osm_type, osm_id, display_name, lat, lon, category, type, rank, boundingbox
  - place_id -> Place (many-to-one)
- **ReverseResult**: place_id, osm_type, osm_id, display_name, lat, lon, category, rank, boundingbox
  - place_id -> Place (many-to-one)

## Contracts
- Contract `search_api` [http] search -> api_client -> reverse_proxy (SRC-R01, SRC-R03, SRC-R05, SRC-R07, SRC-R09)
  - idempotency: search is a pure read; identical queries return identical results until the dataset changes (SRC-R01, SRC-R04)
- Contract `reverse_api` [http] reverse -> api_client (REV-R01, REV-R02, REV-R04, REV-R06, REV-R08)
  - idempotency: reverse lookup is deterministic per (lat, lon, zoom); results only change when underlying places change (REV-R02, REV-R05)
- Contract `place_details_api` [http] places -> api_client (PLS-R01, PLS-R02, PLS-R04, PLS-R06, PLS-R08)
  - idempotency: lookup/details resolve by stable place_id/osm identity; unknown ids return not-found without side effects (PLS-R02, PLS-R05)
- Contract `osm_import` [job] import -> places -> search -> reverse (IMP-R01, IMP-R02, IMP-R03, IMP-R04, IMP-R07)
  - idempotency: import is resumable per stage; rerunning the same extract converges to the same placex state (IMP-R01, IMP-R03)
  - on_failure: failed stages leave import_status at the last completed stage; operators rerun the failed stage without reimporting everything (IMP-R04, IMP-R07)
- Contract `replication_sync` [job] replication -> places -> import (REP-R01, REP-R02, REP-R03, REP-R05, REP-R06, REP-R08)
  - idempotency: diff batches apply in sequence order and update the single import_status row atomically with indexing flag (REP-R03, REP-R05)
  - on_failure: oversized diff batches are split to the size cap; a failed batch is retried from the recorded sequence id (REP-R02, REP-R06, REP-R08)

---
Gate status: OK
