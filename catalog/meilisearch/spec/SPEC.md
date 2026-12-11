# Spec (generated; do not edit)

**Lightning-fast, typo-tolerant search engine that indexes JSON documents into lightweight per-index databases and serves ranked full-text search with facets through a REST API.**  (size L)

**Users:** operator: Engineer or SRE who configures indexes, API keys, dumps and snapshots and monitors the task queue; client_app: Application that indexes documents, configures settings and runs search queries through the REST API; end_user_frontend: Search UI or backend-for-frontend that queries indexes, often through scoped API keys or tenant tokens

**Scope:** task queue lifecycle: registration, autobatching, statuses, filtering, cancellation and deletion; index lifecycle: uid rules, implicit creation, updates, deletion, atomic swaps, stats and compaction; document ingestion: upsert by primary key, partial updates, deletion by id or filter, JSON/NDJSON/CSV payloads, primary key inference; index settings: searchable/filterable/sortable/displayed attributes, ranking rules, synonyms, stop words, typo tolerance, distinct attribute, faceting and pagination limits; search execution: full-text and placeholder queries, filters, sorting, pagination modes, facet distribution, highlighting/cropping, multi-search and facet search; access control: master key, scoped API keys with index patterns and expiration, tenant tokens with injected search filters; backups: dump and snapshot creation tasks, versioned dump import and database upgrade tasks

**Out of scope:** the vector embedder implementations and model downloads (openai/rest embedders internals); the experimental AI chat routes, MCP endpoints and analytics pipelines; network/multi-node topology features (they exist as task kinds but replication is not covered); meilitool CLI internals and fuzz targets; SDK clients and the JavaScript/Python/Ruby/etc client libraries

## tasks (TSK) - Asynchronous task queue: every mutating operation registers a task that moves through enqueued, processing and a terminal status, with autobatching, filtering, cancellation and deletion.
- **Task**: uid, index_uid, kind, status, enqueued_at, started_at, finished_at, error
- **TaskDetails**: received_documents, indexed_documents, primary_key, updated_at, canceled_by
- **Batch**: task_ids, kind, index_uid
- States Task: enqueued -> processing -> succeeded | failed | canceled
- States Batch: formed -> processed -> committed | aborted
- `TSK-R01` Every API operation that changes state or runs asynchronously registers a task; the response returns a task uid that clients poll via GET /tasks or GET /indexes/{uid}/tasks.
- `TSK-R02` Task status transitions are enqueued, processing, then exactly one terminal state of succeeded, failed or canceled.
- `TSK-R03` Consecutive enqueued tasks affecting the same index are autobatched into a single batch when their kinds are compatible, such as document additions or settings updates.
- `TSK-R04` A batch stops accumulating when a task cannot be batched with the current kind, when index creation mismatches, or when a document import carries a different primary key than the batch.
- `TSK-R05` When a batch fails or hits a stop reason, the tasks it contains fail together and the error is recorded per task.
- `TSK-R06` Only enqueued tasks can be canceled; tasks already processing cannot be canceled through the task cancelation API.
- `TSK-R07` Canceling upgrade-database tasks also cancels failed or enqueued upgrade tasks so a failed upgrade can be rolled back.
- `TSK-R08` Only tasks in a terminal state (succeeded, failed or canceled) can be deleted from the task store.
- `TSK-R09` Task listing supports filters on index uids, statuses, kinds, task uids, canceled-by uid and enqueue time, with limit/offset pagination and sortable fields.
- `TSK-R10` Task details expose per-kind progress such as received_documents, indexed_documents, primary_key and error information for debugging.
- `TSK-R11` Index-scoped operations that create an index implicitly (first document addition or settings update) register the same task kinds as explicit index creation.
- `TSK-R12` Task cancelation and task deletion are themselves registered as tasks, keeping the queue history auditable.
- `TSK-R13` Webhooks register URLs with optional headers that are called with the task result when a task finishes; URLs and header names/values are validated at registration.

**Stories:**
- `TSK-UC01` [P1] Client submits a document addition and polls until it is indexed (TSK-R01, TSK-R02, TSK-R10)
  - Given a document addition request, when it returns, then the response carries a task uid in enqueued status
  - Given the scheduler processes the task, when polling GET /tasks/{uid}, then status moves to succeeded with indexed_documents counted
- `TSK-UC02` [P1] Operator cancels a backlog of enqueued document imports (TSK-R06, TSK-R09, TSK-R12)
  - Given enqueued documentAdditionOrUpdate tasks, when a taskCancelation with a matching filter is registered, then matched enqueued tasks transition to canceled
  - Given a task already processing, when cancelation targets it, then it is not canceled
- `TSK-UC03` [P2] Operator inspects why a batch failed (TSK-R04, TSK-R05, TSK-R10)
  - Given two consecutive document imports with different primary keys, when autobatching runs, then the second task fails the batch with a primary key mismatch error
  - Given a failed task, when GET /tasks/{uid} is called, then details show the error and partial progress

## indexes (IDX) - Index lifecycle and identity: uid format rules, implicit creation on first write, update/delete as tasks, and atomic index swapping.
- **Index**: uid, primary_key, created_at, updated_at
- **IndexSwap**: indexes, rename
- **IndexStats**: number_of_documents, is_indexing, field_distribution
- States Index: implicit_or_explicit -> updated -> deleted
- States IndexSwap: requested -> swapped_atomically
- `IDX-R01` An index uid must be non-empty, at most 400 bytes, and contain only ASCII alphanumerics, hyphens and underscores.
- `IDX-R02` An index can be created explicitly via POST /indexes or implicitly when the first document addition or settings update targets a non-existent uid and the API key allows index creation.
- `IDX-R03` Creating an index that already exists fails with index_already_exists; updating or deleting a missing index fails with index_not_found.
- `IDX-R04` Index updates (uid display name/primary key changes where allowed) and deletions are asynchronous tasks like all other mutations.
- `IDX-R05` Deleting an index removes all of its documents, settings and indexed data permanently; the operation cannot be undone.
- `IDX-R06` Index swapping exchanges pairs of index uids in a single atomic task; either every swap in the request succeeds or none do.
- `IDX-R07` A swap request may set rename=true on a pair, which moves the first index's contents to the second uid instead of exchanging them.
- `IDX-R08` Index stats report number_of_documents, is_indexing, field distribution and file sizes, and are computed from the index databases.
- `IDX-R09` Index compaction is a dedicated task kind that rewrites the index databases to reclaim space after many updates and deletions.
- `IDX-R10` Index uids are case-sensitive identifiers used in URLs and API keys; authorization checks match them against key index patterns.

**Stories:**
- `IDX-UC01` [P1] Client creates an index and indexes its first documents (IDX-R01, IDX-R02, IDX-R04)
  - Given a valid uid, when POST /indexes registers it, then an indexCreation task is enqueued
  - Given no index exists, when documents are added with allow_index_creation, then the index is created implicitly and the task reports the inferred or provided primary key
  - Given an invalid uid with spaces or symbols, when the request is parsed, then it fails with index_uid_format error
- `IDX-UC02` [P1] Operator swaps two indexes atomically for zero-downtime reindexing (IDX-R06, IDX-R07)
  - Given indexes a and b, when a swap request lists the pair, then after the task succeeds searches on a return b's former documents and vice versa
  - Given a swap request with two pairs where one pair is invalid, when the task processes, then no swap is applied
- `IDX-UC03` [P2] Operator deletes and recreates an index cleanly (IDX-R05, TSK-R08)
  - Given an existing index, when DELETE /indexes/{uid} completes, then all documents and settings are gone and a new index can reuse the uid
  - Given a completed indexDeletion task, when it is deleted from the task store, then only the task record is removed

## documents (DOC) - Document ingestion and retrieval: upsert by primary key, partial updates, deletion by id or filter, supported payload formats and primary key inference.
- **Document**: id, fields, primary_key
- **DocumentBatch**: payload, format, primary_key
- **DocumentDeletion**: index_uid, document_ids, filter
- States Document: added_or_updated -> indexed -> searchable | deleted
- States DocumentBatch: received -> validated -> indexed | failed
- `DOC-R01` Documents are upserted by primary key; adding a document whose id already exists replaces the stored fields entirely for that id.
- `DOC-R02` A document id must be a string or an integer; documents missing the primary key field or carrying multiple matching fields are rejected.
- `DOC-R03` When no primary key is set and none is provided, the engine infers it from the first document's field names ending in id (case-insensitive); zero or multiple candidates fail with an inference error listing the candidates.
- `DOC-R04` The primary key, once set on an index, cannot be changed; a later request specifying a different primary key fails the task.
- `DOC-R05` Document payloads are accepted as a JSON array of objects, NDJSON lines, or CSV rows with a configurable delimiter.
- `DOC-R06` Partial document updates merge the provided fields into the existing document; a dedicated edition task kind handles field-level edits.
- `DOC-R07` Documents can be deleted by explicit id list, by all documents matching a filter expression, or by clearing the whole index.
- `DOC-R08` Deletion by filter evaluates the filter against filterable attributes and removes every matching document.
- `DOC-R09` Each document batch reports received_documents and indexed_documents counts in the task details so partial failures are visible.
- `DOC-R10` Documents are retrievable individually by id or in bulk through GET endpoints returning the stored JSON fields.
- `DOC-R11` Newly indexed documents become searchable only after the indexing task succeeds; there is no manual refresh step.
- `DOC-R12` Field values support nested objects and arrays; attributes used for filtering, sorting or faceting must first be declared in settings.

**Stories:**
- `DOC-UC01` [P1] Client bulk-indexes a JSON dataset (DOC-R01, DOC-R03, DOC-R05, DOC-R09, DOC-R11)
  - Given a JSON array payload, when POST /indexes/{uid}/documents is called, then a documentAdditionOrUpdate task indexes each object by its inferred or declared primary key
  - Given a first document with fields productId and name, when no primaryKey is given, then productId is inferred as the primary key
  - Given two fields ending in id, when inference runs, then the task fails listing both candidates
- `DOC-UC02` [P1] Client updates and deletes documents selectively (DOC-R06, DOC-R07, DOC-R08)
  - Given an existing document, when PATCH /indexes/{uid}/documents merges new fields, then only the provided fields are updated
  - Given a delete request with a filter on a filterable attribute, when the task succeeds, then only matching documents are removed
- `DOC-UC03` [P2] Client retrieves documents by id (DOC-R10)
  - Given indexed documents, when GET /indexes/{uid}/documents/{id} is called, then the stored fields are returned as JSON

## settings (SET) - Per-index tunables: displayed/searchable/filterable/sortable attributes, ranking rules, synonyms, stop words, typo tolerance, distinct attribute, faceting and pagination limits.
- **IndexSettings**: displayed_attributes, searchable_attributes, filterable_attributes, sortable_attributes, ranking_rules, synonyms, stop_words, typo_tolerance, distinct_attribute, faceting, pagination, localized_attributes, embedders
- States IndexSettings: default -> partially_updated -> reset
- `SET-R01` Settings updates are partial merges applied as settingsUpdate tasks; sending null for a field resets it to its default value.
- `SET-R02` searchableAttributes defaults to all fields; only listed attributes are matched by text queries, and their order defines attribute ranking weight.
- `SET-R03` filterableAttributes and sortableAttributes default to empty; only declared attributes can appear in filters, sorts and facet distributions.
- `SET-R04` displayedAttributes defaults to all fields and controls which document fields are returned in hits; an empty list returns only metadata.
- `SET-R05` rankingRules is an ordered list of criteria applied to refine matches; the default order is words, typo, proximity, attributeRank, sort, wordPosition, exactness.
- `SET-R06` Custom sort ranking rules of the form attribute:asc or attribute:desc can be inserted into rankingRules and require the attribute to be sortable.
- `SET-R07` synonyms map normalized query words to lists of equivalent words applied at query time; typo tolerance still applies unless disabled for the term.
- `SET-R08` stopWords are removed from indexing and ignored in queries; nonSeparatorTokens keep specific token sequences together during tokenization.
- `SET-R09` typoTolerance is enabled by default with oneTypo at 5 characters and twoTypos at 9; disableOnWords, disableOnAttributes and disableOnNumbers exempt matching terms from typo derivation.
- `SET-R10` distinctAttribute keeps only the best-ranked document per distinct value during search, collapsing duplicates in result sets.
- `SET-R11` faceting.maxValuesPerFacet defaults to 100 and bounds how many facet values are returned per facet attribute.
- `SET-R12` pagination.maxTotalHits defaults to 1000 and bounds the sum of page*hitsPerPage or offset+limit so deep pagination cannot exhaust resources.
- `SET-R13` localizedAttributes declare per-language attributes so tokenization and matching use the right rules for each locale.
- `SET-R14` embedders settings configure vector embedding sources and models for semantic and hybrid search; they are validated together with ranking rules.

**Stories:**
- `SET-UC01` [P1] Operator tunes an index for product search (SET-R02, SET-R03, SET-R05, SET-R06)
  - Given searchableAttributes [title, description], when a query matches only in description, then the document ranks lower than a title match per attribute ranking
  - Given sortableAttributes [price], when a custom ranking rule price:asc is added, then sorting by price works in search requests
- `SET-UC02` [P1] Operator configures typo tolerance and synonyms (SET-R07, SET-R09)
  - Given synonyms {sneaker: [running shoe]}, when a user searches sneaker, then documents containing running shoe also match
  - Given a 4-character query word, when typo tolerance is enabled with default thresholds, then no typo derivations are generated for it
- `SET-UC03` [P2] Operator protects the engine from unbounded pagination and facets (SET-R10, SET-R11, SET-R12)
  - Given pagination.maxTotalHits 1000, when a request asks for offset+limit beyond it, then the request fails with invalid_search pagination error
  - Given faceting.maxValuesPerFacet 50, when a facet has 200 values, then only the top 50 by count are returned

## search (SRCH) - Query execution: placeholder and full-text search, filter expressions, ranking criteria, pagination modes, facet distribution, formatting and federated multi-search.
- **SearchQuery**: q, filter, sort, facets, attributes_to_search, matching_strategy
- **SearchResult**: hits, estimated_total_hits, facet_distribution, processing_time_ms
- **SearchHit**: id, fields, formatted, ranking_score
- **FederatedSearch**: queries, federation_options
- States SearchQuery: parsed -> planned -> executed -> responded
- States SearchResult: computed -> paginated -> formatted
- `SRCH-R01` A search request accepts q (optional), filter, sort, facets, attributesToSearch, attributesToRetrieve, attributesToHighlight, attributesToCrop and matching parameters.
- `SRCH-R02` Omitting q performs a placeholder search returning all documents ordered by the ranking rules; matchingStrategy=last (default) or all controls how many query terms must match.
- `SRCH-R03` Filter expressions compare filterable attributes with =, !=, >, >=, <, <=, TO, IN, EXISTS, NOT, AND, OR and parentheses; values must be declared filterable in settings.
- `SRCH-R04` Sort accepts attribute asc/desc and _geoPoint; sortable attributes must be declared and geo sort uses a computed distance.
- `SRCH-R05` Results paginate either by page (1-based) plus hitsPerPage, or by offset plus limit; pagination.maxTotalHits bounds the reachable window.
- `SRCH-R06` Facet distribution returns value counts per requested facet attribute, capped by faceting.maxValuesPerFacet, and respects the applied filters.
- `SRCH-R07` Hits contain document fields plus _formatted variants when attributesToFormat is set, with highlight and crop markers controlled by attributesToHighlight/Crop and cropMarker.
- `SRCH-R08` showRankingScore exposes the internal ranking score; rankingScoreThreshold drops hits below a score cutoff.
- `SRCH-R09` Multi-search (federated search) executes several queries in one request, optionally merging results across indexes with weighted ranking.
- `SRCH-R10` The facet search endpoint searches within facet values of a given attribute, supporting q filtering and hitsPerPage pagination.
- `SRCH-R11` Search responses report estimatedTotalHits (an estimate, not an exact count), facetDistribution and processingTimeMs.
- `SRCH-R12` attributesToRetrieve and displayedAttributes control which fields appear in hits; requesting a non-displayed attribute returns it absent or formatted per settings.
- `SRCH-R13` Typo derivations, stop words and synonyms are applied during query parsing; exactness and proximity criteria then rank candidates.
- `SRCH-R14` Searches against a non-existent index fail with index_not_found; index-scoped API keys restrict which uids are searchable.

**Stories:**
- `SRCH-UC01` [P1] Client runs a full-text search with facets (SRCH-R01, SRCH-R02, SRCH-R06, SRCH-R11)
  - Given indexed products, when q=running and facets=[brand], then hits are ranked by ranking rules and facetDistribution lists brand counts
  - Given an empty q, when placeholder search runs, then all documents are returned ordered by ranking rules
- `SRCH-UC02` [P1] Client combines text query with structured filters and sort (SRCH-R03, SRCH-R04, SRCH-R05)
  - Given filterableAttributes [price, brand], when filter='price > 100 AND brand = Nike' with sort price:asc, then only matching documents return ordered by price
  - Given page=2 hitsPerPage=20, when results return, then hits 21-40 are shown with estimatedTotalHits
- `SRCH-UC03` [P2] Client highlights matches and crops long fields (SRCH-R07, SRCH-R08, SRCH-R13)
  - Given attributesToHighlight [description] and cropLength, when a hit matches, then _formatted.description contains highlight markers around matched terms
  - Given rankingScoreThreshold, when a hit scores below it, then it is excluded from results
- `SRCH-UC04` [P2] Client federates one query across several indexes (SRCH-R09)
  - Given a multi-search request with queries for two indexes, when it executes, then each sub-query returns its own hits under its index uid

## auth (AUT) - Access control: optional master key, API keys with actions and index patterns, expiration, tenant tokens that inject per-search filters, and default keys.
- **ApiKey**: uid, key, actions, indexes, expires_at, description, name
- **MasterKey**: value
- **TenantToken**: search_rules, api_key_uid, signature
- **AuthFilter**: key_authorized_indexes, search_rules, allow_index_creation
- States ApiKey: created -> active -> expired | deleted
- States TenantToken: issued -> validated -> applied | rejected
- `AUT-R01` When MEILI_MASTER_KEY is not set, the instance runs without authentication in development mode; when set, every request must carry a valid credential.
- `AUT-R02` The master key must be at least 16 bytes; a generated master key is 32 random bytes base64url-encoded.
- `AUT-R03` API keys consist of a uid plus actions, index uid patterns and an optional expiresAt that must be a future datetime or the key never authorizes.
- `AUT-R04` Authorization checks per request verify that the key grants the required action on the target index uid, including wildcard index patterns.
- `AUT-R05` Index-scoped keys cannot hold actions that deny index scope, such as global administration actions, when their indexes list is restricted.
- `AUT-R06` On first startup with an empty auth store, default keys are created: an admin key with all actions, a search key and a read-only admin key.
- `AUT-R07` Tenant tokens are signed with the master key, embed search rules mapping index patterns to filters, and only authorize search on the indexes the underlying API key allows.
- `AUT-R08` When multiple index patterns match an index, the most restrictive matching pattern determines the applicable search rules.
- `AUT-R09` Tenant token filters are applied in addition to the request's own filter, never replacing it.
- `AUT-R10` API key values are derived from the key uid and master key, so they cannot be forged without knowing the master key.
- `AUT-R11` Key management actions (keys.create, keys.get, keys.update, keys.delete) themselves require an API key authorized for them.
- `AUT-R12` Expired keys are rejected at authorization time even though the key record remains stored.

**Stories:**
- `AUT-UC01` [P1] Operator issues a scoped search-only key for a frontend (AUT-R03, AUT-R04, AUT-R05)
  - Given a new key with actions [search, documents.get] and indexes [products*], when it queries products index, then access is granted
  - Given the same key, when it calls an admin action or another index, then the request is rejected
- `AUT-UC02` [P1] Backend issues tenant tokens restricting users to their own documents (AUT-R07, AUT-R08, AUT-R09)
  - Given a tenant token mapping index * to filter user_id = 42, when a search runs, then only documents matching the injected filter are returned
  - Given a request that also passes its own filter, when evaluated, then both filters apply conjunctively
- `AUT-UC03` [P2] Operator rotates credentials by expiring old keys (AUT-R03, AUT-R11, AUT-R12)
  - Given a key with expiresAt in the past, when a request uses it, then authorization fails even though the key still exists
  - Given a key without keys.* actions, when it tries to create another key, then the request is denied

## dumps (DMP) - Backup and migration artifacts: dump creation tasks producing versioned archives of indexes, documents, tasks and API keys, snapshot creation, and dump import at startup.
- **Dump**: uid, path, version, created_at
- **Snapshot**: uid, path, created_at
- **DumpContents**: indexes, tasks, api_keys, settings
- States Dump: requested -> created -> downloadable | imported
- States Snapshot: requested -> created -> restorable
- `DMP-R01` POST /dumps registers a dumpCreation task that writes a versioned .dump archive into the configured dumps directory.
- `DMP-R02` A dump contains every index with its documents and settings, the pending task queue and the API keys, enabling full instance migration.
- `DMP-R03` POST /snapshots registers a snapshotCreation task that copies the raw database files into the snapshots directory for filesystem-level backup.
- `DMP-R04` Dumps are versioned; importing an older dump runs compatibility readers that migrate its contents to the current version at startup via --import-dump.
- `DMP-R05` Snapshot and dump files are written inside server-configured directories and are downloadable through dedicated endpoints.
- `DMP-R06` Creating a dump while the instance is running captures a consistent view of indexes and the task queue at task processing time.
- `DMP-R07` Version upgrades of the database are themselves tasks (upgradeDatabase) that migrate on-disk data between Meilisearch versions.
- `DMP-R08` An experimental export task can stream index data to a remote URL authenticated with an API key.
- `DMP-R09` Dump and snapshot creation require dumps.create and snapshots.create actions respectively on the API key.
- `DMP-R10` Deleting dump or snapshot artifacts is a filesystem operation outside the task queue.

**Stories:**
- `DMP-UC01` [P1] Operator backs up the whole instance before an upgrade (DMP-R01, DMP-R02, DMP-R04)
  - Given a running instance, when POST /dumps completes, then a .dump file exists containing all indexes, documents, tasks and API keys
  - Given a dump from an older version, when the server starts with --import-dump, then the compat reader migrates it and the data is searchable
- `DMP-UC02` [P2] Operator takes a filesystem snapshot for fast restore (DMP-R03, DMP-R05)
  - Given a running instance, when POST /snapshots completes, then the snapshots directory contains a snapshot folder with the database files
- `DMP-UC03` [P3] Operator upgrades Meilisearch across versions (DMP-R04, DMP-R07)
  - Given a database from version N, when the server starts on version N+1, then an upgradeDatabase task migrates the data before serving requests

## Non-functional
- `NF01` pagination.maxTotalHits defaults to 1000, bounding page*hitsPerPage and offset+limit so deep pagination cannot exhaust memory.
- `NF02` faceting.maxValuesPerFacet defaults to 100, capping facet value cardinality per attribute per query.
- `NF03` Typo tolerance derives at most two typo variants per query term, enabled only for words of 5+ characters (oneTypo) and 9+ characters (twoTypos) by default.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream meilisearch/meilisearch at commit d69a83292733db5153c040cec35c3911205250ad on branch main.
- `A02` Coverage focuses on the community edition core; enterprise-edition modules (network topology, some analytics) are noted but not detailed.
- `A03` Experimental features such as chats, MCP and dynamic search rules are mentioned only where they intersect core behavior.

## Constraints
- **team**: single upstream project; spec describes existing behavior
- **deadline**: na
- **budget_monthly**: na
- **infra_allowed**: ['single-node']
- **infra_forbidden**: ['multi-node-cluster-specific controls']

## Technical plan
- **core**: Rust single binary serving a HTTP REST API
- **storage**: LMDB via heed for index data, tasks and settings
- **engine**: inverted index with typo tolerance, faceting, ranking rules and vector/embedders support
- **tasks**: internal async task queue processing document, settings, index and key mutations
- **auth**: master key bootstrap plus scoped API keys and signed tenant tokens for search-only access
- **dumps**: binary dump and snapshot export/import
- `D01` Rust core with LMDB storage, single-node first
  - because: constraints infra_allowed lists single-node and infra_forbidden bans multi-node-cluster controls; one binary simplifies self-hosting
  - rejected: distributed cluster-first design
  - accepted_loss: horizontal scale limited to vertical growth
  - revisit_when: cluster edition demands shared-nothing shards
- `D02` Async task queue for every mutation
  - because: index updates, settings changes and document writes enqueue tasks with observable status
  - rejected: synchronous read-modify-write on the index
  - accepted_loss: write visibility delayed until task processing completes
  - revisit_when: real-time update SLAs appear
- `D03` Tenant tokens for search-scoped access
  - because: auth domain issues signed tokens restricting indexes and filters for end-user search
  - rejected: session-based auth only
  - accepted_loss: token issuance and signature management
  - revisit_when: fine-grained per-document ACLs are required

## Data model
- **ApiKey**: uid, key, actions, indexes, expires_at, description, name
- **MasterKey**: value
- **TenantToken**: search_rules, api_key_uid, signature
  - api_key_uid -> ApiKey (many-to-one)
- **AuthFilter**: key_authorized_indexes, search_rules, allow_index_creation
  - key -> ApiKey (one-to-one)
- **Document**: id, fields, primary_key
- **DocumentBatch**: payload, format, primary_key
  - payload -> Document (one-to-many)
- **DocumentDeletion**: index_uid, document_ids, filter
  - index_uid -> Index (many-to-one)
- **Dump**: uid, path, version, created_at
  - uid -> DumpContents (one-to-one)
- **Snapshot**: uid, path, created_at
- **DumpContents**: indexes, tasks, api_keys, settings
  - indexes -> Index (one-to-many)
  - tasks -> Task (one-to-many)
  - api_keys -> ApiKey (one-to-many)
- **Index**: uid, primary_key, created_at, updated_at
  - uid -> IndexSettings (one-to-one)
- **IndexSwap**: indexes, rename
  - indexes -> Index (many-to-many)
- **IndexStats**: number_of_documents, is_indexing, field_distribution
  - uid -> Index (one-to-one)
- **SearchQuery**: q, filter, sort, facets, attributes_to_search, matching_strategy
- **SearchResult**: hits, estimated_total_hits, facet_distribution, processing_time_ms
  - hits -> SearchHit (one-to-many)
- **SearchHit**: id, fields, formatted, ranking_score
- **FederatedSearch**: queries, federation_options
  - queries -> SearchQuery (one-to-many)
- **IndexSettings**: displayed_attributes, searchable_attributes, filterable_attributes, sortable_attributes, ranking_rules, synonyms, stop_words, typo_tolerance, distinct_attribute, faceting, pagination, localized_attributes, embedders
- **Task**: uid, index_uid, kind, status, enqueued_at, started_at, finished_at, error
  - index_uid -> Index (many-to-one)
  - uid -> TaskDetails (one-to-one)
- **TaskDetails**: received_documents, indexed_documents, primary_key, updated_at, canceled_by
- **Batch**: task_ids, kind, index_uid
  - task_ids -> Task (many-to-many)

## Contracts
- Contract `enqueue-mutation` [queue] indexes -> tasks (TSK-R01, TSK-R02, TSK-R03, TSK-R04, TSK-R05, TSK-R06, TSK-R07, TSK-R08, TSK-R09, TSK-R10, TSK-R11, TSK-R12, TSK-R13)
  - idempotency: each mutation returns a task uid; batches group related task uids
  - on_failure: failed tasks carry an error payload; batch siblings may be canceled
- Contract `update-documents` [http] indexer-apps -> documents (DOC-R01, DOC-R02, DOC-R03, DOC-R04, DOC-R05, DOC-R06, DOC-R07, DOC-R08, DOC-R09, DOC-R10, DOC-R11, DOC-R12)
  - idempotency: document upserts keyed by primary_key; deletions by id or filter
- Contract `search-index` [http] api-clients -> search (SRCH-R01, SRCH-R02, SRCH-R03, SRCH-R04, SRCH-R05, SRCH-R06, SRCH-R07, SRCH-R08, SRCH-R09, SRCH-R10, SRCH-R11, SRCH-R12, SRCH-R13, SRCH-R14)
  - idempotency: queries are read-only; federated search merges per-index hits
- Contract `configure-index` [http] api-clients -> settings -> indexes (SET-R01, SET-R02, SET-R03, SET-R04, SET-R05, SET-R06, SET-R07, SET-R08, SET-R09, SET-R10, SET-R11, SET-R12, SET-R13, SET-R14, IDX-R01, IDX-R02, IDX-R03, IDX-R04, IDX-R05, IDX-R06, IDX-R07, IDX-R08, IDX-R09, IDX-R10)
  - idempotency: settings updates enqueue tasks like other mutations
- Contract `import-dump` [job] dump-file -> dumps (DMP-R01, DMP-R02, DMP-R03, DMP-R04, DMP-R05, DMP-R06, DMP-R07, DMP-R08, DMP-R09, DMP-R10)
  - idempotency: dump import is versioned; re-import of same dump is detectable
  - on_failure: failed import leaves prior instance data intact; version mismatch rejected
- Contract `authorize` [http] api-clients -> auth (AUT-R01, AUT-R02, AUT-R03, AUT-R04, AUT-R05, AUT-R06, AUT-R07, AUT-R08, AUT-R09, AUT-R10, AUT-R11, AUT-R12)
  - idempotency: API key actions and index scopes checked per request; tenant token signature verified
  - on_failure: expired or unauthorized keys rejected with 401/403

---
Gate status: OK
