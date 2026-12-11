# Spec (generated; do not edit)

**Fast typo-tolerant search engine that indexes JSON documents into collections and serves ranked, faceted and vector search over a REST API.**  (size L)

**Users:** api_client: Application issuing document writes, imports, searches and curation management through the REST API with an API key; operator: Engineer running the node or cluster who manages API keys, analytics, snapshots, dictionaries and cluster membership

**Scope:** Collection schema lifecycle with typed fields and nested-field auto-creation; document create/update/upsert/emplace and JSONL import/export/delete; ranked search with typo tolerance; filters; facets; grouping; geo and vector queries; multi-search; curation overrides and synonym sets; API key auth with scoped search keys; analytics events and rules; Raft-based multi-node replication and snapshots

**Out of scope:** Client SDKs and UI; hosting and TLS deployment concerns; index storage engine internals; embedding model training; conversation/AI assistant features beyond search parameters; benchmark tooling

## collections (COL) - Lifecycle of collections and their field schemas, plus aliases and presets that bind reusable search parameters to a collection.
- **Collection**: name, fields, created_at, num_documents, default_sorting_field, enable_nested_fields, token_separators, symbols_to_index, metadata
- **FieldSchema**: name, type, optional, facet, index, sort, infix, store, locale, stem, range_index, num_dim
- **CollectionAlias**: name, collection_name
- **SearchPreset**: name, value
- **CollectionSummary**: name, num_documents, created_at
- States Collection: created -> active -> altering | deleted
- States CollectionAlias: bound -> rebound | deleted
- `COL-R01` Creating a collection requires a unique name and a fields schema; creating a name that already exists fails.
- `COL-R02` Every field declares a name and a type; supported types include string, string array, int32/int64, float, bool, geopoint, object and vector embedding types.
- `COL-R03` Field flags optional (default false meaning required), facet (default false), index (default true), sort, infix, store (default true) and locale control indexing, faceting and retrieval.
- `COL-R04` Numeric field types default sort to true while embedding vector fields default sort to false; geopoint and geopolygon fields always keep sort enabled for geo search.
- `COL-R05` The range_index flag is only valid on numeric fields, and track_missing_values is only valid on indexed optional fields.
- `COL-R06` default_sorting_field must reference a sortable numeric field, and when sort_by is absent from a search it is applied in descending order.
- `COL-R07` Altering a collection may add fields and adjust flags but cannot remove fields or change their types incompatibly; changes are validated before applying.
- `COL-R08` Deleting a collection permanently removes its documents, indexes and search data.
- `COL-R09` With enable_nested_fields, undeclared dot-path fields are auto-created as nested object fields instead of being rejected during document writes.
- `COL-R10` Fields declared with an embed configuration generate vector embeddings at index time through a configured embedder.
- `COL-R11` token_separators and symbols_to_index on the collection customize tokenization for all its fields unless a field overrides them.
- `COL-R12` An alias maps a name to exactly one collection and can be used anywhere a collection name is accepted, including search and document endpoints.
- `COL-R13` A preset stores reusable search parameter values that are merged into requests issued against its bound collection or alias.
- `COL-R14` Collection summaries expose maintained metadata such as created_at and num_documents.

**Stories:**
- `COL-UC01` [P1] Developer creates a collection with a typed field schema (COL-R01, COL-R02, COL-R03)
  - Given no existing collection named products, when a client posts a schema with name and fields, then the collection is created and listed
  - Given a field without the optional flag, when a document misses that field, then the write is rejected as invalid
- `COL-UC02` [P1] Developer alters a collection to add a new optional field (COL-R07)
  - Given an existing collection, when an alter request adds an optional field, then subsequent documents may carry it and old documents remain valid
- `COL-UC03` [P2] Developer binds an alias to a collection for zero-downtime reindexing (COL-R12)
  - Given collection products_v1, when an alias products is created pointing to it, then searches on products resolve to products_v1
- `COL-UC04` [P3] Developer enables nested fields for schemaless JSON documents (COL-R09)
  - Given a collection with enable_nested_fields, when a document contains address.city, then the nested field is indexed without prior schema declaration

## documents (DOC) - Document write path where JSON documents are validated against the collection schema, assigned sequence ids, batched and indexed for search.
- **Document**: id, fields, seq_id
- **DocumentWriteRequest**: action, batch_size, dirty_values, return_doc, return_id
- **ImportResult**: line_number, success, document, error
- **DocumentDeletion**: filter_by, document_ids
- States Document: staged -> indexed | rejected
- States ImportResult: pending -> indexed | failed
- `DOC-R01` Document writes support four actions — create, update, upsert and emplace — selected by the action parameter, defaulting to create on import.
- `DOC-R02` A document id must be a string; when absent on create, upsert or emplace a new id is generated from the collection sequence id.
- `DOC-R03` Action create on an existing id fails with a conflict, while update on a missing id fails with not found.
- `DOC-R04` Single-document writes return the stored document or an error; batch import accepts newline-delimited JSON and answers one status object per line.
- `DOC-R05` Import batches default to 40 documents per batch and can be tuned with batch_size; repeated ids inside a batch are split so later writes observe earlier ones.
- `DOC-R06` The dirty_values parameter controls whether invalid field values are coerced or rejected during indexing; strict mode rejects the document with a field-level error.
- `DOC-R07` Documents can be exported as newline-delimited JSON, optionally narrowed by a filter_by expression.
- `DOC-R08` Documents can be deleted by explicit ids or by a filter_by expression, and the response reports the number deleted.
- `DOC-R09` Writes are validated against the collection schema including required fields, field types and declared nested fields before being committed to the store and index.
- `DOC-R10` Document writes also carry return_doc and return_id flags controlling how much of the stored document is echoed back in responses.
- `DOC-R11` Reference fields declared in the schema keep referential integrity by backfilling or cleaning up dependent documents on write and delete.

**Stories:**
- `DOC-UC01` [P1] Developer indexes documents into a collection (DOC-R01, DOC-R02, DOC-R09)
  - Given a collection with required title field, when a valid document is posted with action create, then it is stored and searchable
  - Given a document missing the required field, when posted, then it is rejected with a validation error naming the field
- `DOC-UC02` [P1] Developer bulk-imports documents from JSONL (DOC-R04, DOC-R05)
  - Given a file of newline-delimited documents, when imported with batch_size 40, then each line gets a per-line success or error status
- `DOC-UC03` [P1] Developer updates existing documents without duplicates (DOC-R01, DOC-R03)
  - Given an existing document id, when action update posts new field values, then the document is replaced
  - Given a missing id, when action create posts it, then it is inserted; when action update posts it, then a not-found error is returned
- `DOC-UC04` [P2] Developer deletes documents matching a filter (DOC-R08)
  - Given documents tagged category=old, when delete is called with filter_by category:=old, then matching documents are removed and a count returned
- `DOC-UC05` [P3] Developer exports documents for migration (DOC-R07)
  - Given a populated collection, when export is requested with a filter, then matching documents stream as JSONL

## search (SEA) - Ranked search execution over collections covering query parsing, typo tolerance, filters, facets, grouping, sorting, geo and vector queries, and multi-search fan-out.
- **SearchRequest**: q, query_by, query_by_weights, filter_by, facet_by, sort_by, group_by, page, per_page, vector_query
- **SearchResponse**: hits, found, page, facets, grouped_hits, search_cutoff
- **MultiSearchRequest**: searches
- **SearchCutoff**: elapsed_ms, hits
- States SearchRequest: received -> validated -> executed -> ranked -> paginated
- States SearchCutoff: running -> completed | cutoff
- `SEA-R01` A search requires a q parameter or voice_query; the wildcard query matches all documents and only then allows omitting query_by.
- `SEA-R02` query_by lists one or more fields to search and query_by_weights must have the same number of entries when provided.
- `SEA-R03` Typo tolerance defaults to 2 typos with prefix matching, requiring at least 4 characters for one typo and 7 for two; num_typos, prefix and infix are configurable per query or field.
- `SEA-R04` filter_by accepts boolean expressions over indexed fields including exact match, numeric ranges, geo radius and nested field access.
- `SEA-R05` sort_by orders results by declared sort fields ascending or descending, and falls back to default_sorting_field or match score when absent.
- `SEA-R06` facet_by returns value counts per field capped by max_facet_values (default 10), and facet_query searches within facet values of a facet field.
- `SEA-R07` group_by clusters hits by field values with group_limit per group (default 3) bounded by a configurable maximum.
- `SEA-R08` Pagination uses page and per_page (default 10, maximum 250) or offset; limit_hits caps the total number of hits retrievable per query (default 1,000,000).
- `SEA-R09` vector_query performs semantic or hybrid search over embedding fields and can be combined with keyword query_by for reranked results.
- `SEA-R10` multi_search executes several searches in one request, each bound to its own collection or alias with optional shared parameters.
- `SEA-R11` geo queries filter by radius around a point or sort by distance using geopoint fields.
- `SEA-R12` A search exceeding its time budget stops early, marks the response with search_cutoff metadata and returns partial results unless exhaustive_search is set.
- `SEA-R13` enable_curations and enable_synonyms toggle curated overrides and synonym expansion per query, and curation_tags filter which rules apply.
- `SEA-R14` Results can be highlighted with configurable fields, tags, snippet sizes and full-field highlighting for display.
- `SEA-R15` Collection presets merge default parameter values into a search before request parameters override them.

**Stories:**
- `SEA-UC01` [P1] End user searches with typo tolerance and filters (SEA-R01, SEA-R02, SEA-R03, SEA-R04)
  - Given a collection, when q=iphon is searched against query_by=title, then documents matching iphone variants are returned ranked by match
  - Given filter_by category:=phone, when applied with a text query, then only matching category documents appear
- `SEA-UC02` [P1] End user pages through results (SEA-R08)
  - Given 500 matching documents, when per_page=10 and page=3, then hits 21-30 are returned with found=500
  - Given per_page=300, when requested, then the request is rejected because the maximum is 250
- `SEA-UC03` [P1] End user gets faceted and grouped results (SEA-R06, SEA-R07)
  - Given facet_by=brand and group_by=category, when a search runs, then facet counts and grouped hits are returned
- `SEA-UC04` [P2] Developer runs semantic vector search (SEA-R09)
  - Given a collection with embedding fields, when vector_query embeds a query, then nearest vectors are returned with hybrid reranking when configured
- `SEA-UC05` [P2] Developer batches multiple searches in one call (SEA-R10)
  - Given three queries across different collections, when sent via multi_search, then each returns its own hits in one response
- `SEA-UC06` [P3] End user searches near a location (SEA-R11)
  - Given a geopoint field, when a radius filter around coordinates is applied, then only points inside the radius are returned

## curation (CUR) - Search tuning resources: curation rules that pin, hide or rewrite results per query, and synonym sets that expand query terms.
- **CurationSet**: name, items
- **CurationRule**: query, match, filter_by, tags, stem, synonyms, includes, excludes, sort_by, replace_query, remove_matched_tokens, metadata
- **SynonymSet**: name, items
- **SynonymItem**: id, synonyms
- States CurationRule: defined -> matched | unmatched
- States SynonymItem: active -> deleted
- `CUR-R01` A curation rule must declare either tags or a query together with a match condition; rules also accept filter_by.
- `CUR-R02` Curation items pin hits at explicit positions via includes and remove hits via excludes.
- `CUR-R03` A curation may override filter_by and sort_by for matched queries and may carry arbitrary metadata returned in search responses.
- `CUR-R04` replace_query substitutes the query text and remove_matched_tokens drops matched tokens; specifying both is rejected.
- `CUR-R05` A curation filter_by may contain placeholders evaluated per request, making the rule dynamic.
- `CUR-R06` Curations can require stemming or synonym expansion inside the rule matching itself via stem and synonyms flags.
- `CUR-R07` Synonym sets group items where each item maps an id to a list of equivalent terms expanded during query processing.
- `CUR-R08` Searches may select which synonym sets apply through synonym_sets and can disable expansion with enable_synonyms or demote matches with demote_synonym_match.
- `CUR-R09` Synonym expansion honors synonym_num_typos capped at 2 so expanded terms tolerate typos within the limit.
- `CUR-R10` Curation tags on a search request restrict which rules are eligible to match.
- `CUR-R11` Stopword sets and stemming dictionaries are global named resources upserted through dedicated endpoints and referenced by collections and rules.

**Stories:**
- `CUR-UC01` [P1] Merthan pins a product for a promotional query (CUR-R01, CUR-R02)
  - Given a curation rule matching query=shoes, when it includes product id p1 at position 1, then p1 appears first for that query
- `CUR-UC02` [P1] Developer hides out-of-stock items from results (CUR-R01, CUR-R02, CUR-R03)
  - Given a rule with filter_by inStock:=false and excludes, when matched, then excluded ids never appear and the filter is overridden
- `CUR-UC03` [P2] Developer expands queries with synonyms (CUR-R07, CUR-R08)
  - Given a synonym item phone -> [mobile, cellphone], when q=phone is searched, then documents matching mobile also appear
- `CUR-UC04` [P2] Developer rewrites abusive or empty queries (CUR-R04)
  - Given a rule matching an empty query, when replace_query sets a default term, then results reflect the substituted query
- `CUR-UC05` [P3] Developer targets rules by tags (CUR-R10)
  - Given a search with curation_tags=mobile, when rules exist with and without that tag, then only tagged rules apply

## operations (OPS) - Node operations covering API key lifecycle and scoped search keys, analytics event ingestion and rules, Raft replication, snapshots, health and rate limiting.
- **ApiKey**: value_prefix, description, actions, collections, expires_at
- **ScopedSearchKey**: parent_key, embedded_params, hmac
- **AnalyticsEvent**: user_id, name, type, params
- **AnalyticsRule**: name, event_type, type, params
- **RaftNode**: role, term, applied_index
- **Snapshot**: path, index
- States ApiKey: active -> expired
- States RaftNode: follower -> candidate -> leader -> follower
- States AnalyticsEvent: buffered -> flushed | dropped
- `OPS-R01` API keys require description, actions and collections; actions accept wildcards, resource:action and resource prefix forms while collections accept wildcards or regexes.
- `OPS-R02` An API key whose expires_at timestamp has passed is rejected on every request.
- `OPS-R03` Scoped search keys embed search parameters signed with an HMAC derived from the parent key, and the parent key must allow only the documents:search action.
- `OPS-R04` Parameters embedded in a scoped key are merged into the request and can restrict but never broaden the parent key's collection scope or expiry.
- `OPS-R05` Analytics events are ingested per collection with user_id, name, type and parameters and buffered in memory before being flushed to durable storage.
- `OPS-R06` Analytics rules map event types such as click, conversion, visit and custom to query-time behavior used by personalization models.
- `OPS-R07` A flush endpoint forces buffered analytics events to be persisted and a status endpoint reports whether flushing is in progress.
- `OPS-R08` In multi-node mode every write commits through Raft consensus and each node tracks an applied index that gates when it may serve reads and writes.
- `OPS-R09` A snapshot endpoint triggers a Raft snapshot of node state for backup or disaster recovery.
- `OPS-R10` Health and metrics endpoints expose node status, resource usage and Prometheus metrics without mutating state.
- `OPS-R11` Fields configured with a remote embedder trigger outbound HTTP calls to the configured embedding endpoint with configurable timeout and retry count.
- `OPS-R12` Write requests reaching a node that has not caught up with the leader's applied log are rejected with a retryable error.
- `OPS-R13` Excess requests are shed by rate limiting before reaching request handlers.

**Stories:**
- `OPS-UC01` [P1] Operator issues scoped API keys for frontend search (OPS-R01, OPS-R02, OPS-R03, OPS-R04)
  - Given a parent key allowing only documents:search on collection products, when a scoped key embeds filter_by, then searches succeed only within that scope
  - Given a scoped key whose embedded expires_at passed, when used, then the request is rejected
- `OPS-UC02` [P1] Client application records search analytics events (OPS-R05, OPS-R07)
  - Given analytics rules defined, when click events are posted with user_id and parameters, then they are buffered and later flushed to storage
- `OPS-UC03` [P2] Operator inspects cluster health during rollout (OPS-R08, OPS-R10, OPS-R12)
  - Given a three-node Raft cluster, when one follower lags, then writes are rejected until it catches up and health reports the applied index
- `OPS-UC04` [P2] Operator takes a snapshot before upgrading (OPS-R09)
  - Given a running node, when the snapshot endpoint is called, then a restorable snapshot of the node state is produced
- `OPS-UC05` [P3] Operator configures rate limits under load (OPS-R13)
  - Given a configured per-IP rate limit, when a client exceeds it, then excess requests are rejected before processing

## Non-functional
- `NF01` Search responses are bounded by a default maximum of 250 hits per page and a default total fetch cap of 1,000,000 hits per query.
- `NF02` Document imports are processed in batches (default batch size 40 documents) and report a per-line success or error status.
- `NF03` In a multi-node deployment all write operations go through Raft consensus and are only served once the node has caught up with the applied log index.
- `NF04` API keys support expiry timestamps, per-resource actions and per-collection scoping with optional HMAC-signed embedded search parameters.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream typesense/typesense at commit dd7c62bbf5c8e8af678cf189f248d987a2764544 on branch v31.
- `A02` The spec covers the core REST API surface (collections, documents, search, curation, synonyms, analytics, keys, health, snapshot); proxy and debug endpoints are out of scope.
- `A03` Access control is modeled as API keys with actions and collection scope; TLS and network-level auth are deployment concerns.

## Constraints
- **team**: single upstream open-source project; spec describes existing behavior, not a planned build
- **deadline**: na
- **budget_monthly**: na
- **infra_allowed**: ['rocksdb durable store', 'in-memory inverted index', 'raft consensus', 'local disk snapshots']
- **infra_forbidden**: ['external databases', 'per-collection dedicated processes', 'synchronous cross-node transactions outside raft']

## Technical plan
- **language**: C++
- **storage**: RocksDB for durable state + in-memory inverted index
- **consensus**: Raft for cluster metadata
- **api**: REST + typed JSON
- **indexing**: inverted index with typo tolerance, faceting, grouping
- **vector search**: HNSW-backed vector fields
- **features**: aliases, curation rules, synonyms, scoped search keys, analytics
- `D01` Single-node-first design with optional Raft cluster
  - because: COL/OPS rules support standalone and clustered modes; constraints allow raft but forbid external DBs
  - rejected: Cluster-only design — raises the floor for small deployments
  - accepted_loss: Cluster ops (snapshots, rebalancing) add complexity
  - revisit_when: Cluster becomes the default deployment
- `D02` RocksDB for durability, in-memory structures for query speed
  - because: constraints.infra_allowed names rocksdb + in-memory inverted index; search latency requires memory
  - rejected: Pure on-disk index — too slow for typo-tolerant search
  - accepted_loss: Memory bounds collection size
  - revisit_when: Memory-efficient index structures mature
- `D03` Scoped search keys (HMAC-embedded params) for frontend-safe search
  - because: OPS rules require restricting queries without exposing master key
  - rejected: Master key in browser — full access leak
  - accepted_loss: Key parameters fixed at generation time
  - revisit_when: Dynamic per-request scoping needed

## Data model
- **Collection**: name: number, fields: json, created_at: timestamp, num_documents: number, default_sorting_field: string, enable_nested_fields: bool, token_separators: number, symbols_to_index: number, metadata: json
- **FieldSchema**: name: number, type: string, optional: bool, facet: bool, index: bool, sort: bool, infix: bool, store: bool, locale: string, stem: number, range_index: string, num_dim: number
- **CollectionAlias**: name: number, collection_name: number
- **SearchPreset**: name: number, value: json
- **CollectionSummary**: name: number, num_documents: number, created_at: timestamp
- **CurationSet**: name: number, items: json
- **CurationRule**: query: string, match: number, filter_by: string, tags: json, stem: number, synonyms: number, includes: string, excludes: string, sort_by: string, replace_query: string, remove_matched_tokens: number, metadata: json
- **SynonymSet**: name: number, items: json
- **SynonymItem**: id: uuid, synonyms: number
- **Document**: id: uuid, fields: json, seq_id: uuid
- **DocumentWriteRequest**: action: string, batch_size: number, dirty_values: bool, return_doc: bool, return_id: uuid
- **ImportResult**: line_number: number, success: string, document: number, error: string
- **DocumentDeletion**: filter_by: string, document_ids: uuid[]
- **ApiKey**: value_prefix: string, description: string, actions: string, collections: string, expires_at: timestamp
- **ScopedSearchKey**: parent_key: string, embedded_params: number, hmac: number
- **AnalyticsEvent**: user_id: uuid, name: number, type: string, params: json
- **AnalyticsRule**: name: number, event_type: string, type: string, params: json
- **RaftNode**: role: string, term: number, applied_index: string
- **Snapshot**: path: string, index: bool
- **SearchRequest**: q: string, query_by: string, query_by_weights: number, filter_by: string, facet_by: string, sort_by: string, group_by: string, page: number, per_page: number, vector_query: string
- **SearchResponse**: hits: string, found: string, page: number, facets: string, grouped_hits: string, search_cutoff: string
- **MultiSearchRequest**: searches: json
- **SearchCutoff**: elapsed_ms: number, hits: string

## Contracts
- Contract `search_api` [http] ['search', 'curation', 'collections'] -> search-clients -> application-backends (SEA-R01, SEA-R04, SEA-R08, SEA-R11, CUR-R01, CUR-R05, COL-R13)
  - idempotency: na: search is read-only
- Contract `document_import` [job] ['application-backends', 'documents'] -> collections (DOC-R01, DOC-R03, DOC-R05, DOC-R07, COL-R05)
  - idempotency: upsert by document id; seq_id orders writes
  - on_failure: per-line ImportResult errors; batch continues per DOC rules
- Contract `key_management` [http] ['operations'] -> search-clients -> operators (OPS-R01, OPS-R02, OPS-R04, OPS-R05)
  - idempotency: key actions immutable per issuance
- Contract `analytics_events` [event] ['search'] -> operations (OPS-R06, OPS-R07, OPS-R08, SEA-R14)
  - idempotency: event ids dedup analytics
  - on_failure: na: analytics is best-effort per OPS rules
- Contract `raft_replication` [event] ['operations'] -> operations (OPS-R09, OPS-R10, OPS-R11, OPS-R12)
  - idempotency: log term+index ordering
  - on_failure: leader re-election; followers catch up via snapshots per OPS rules

---
Gate status: OK
