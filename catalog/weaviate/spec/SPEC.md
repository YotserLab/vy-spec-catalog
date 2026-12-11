# Spec (generated; do not edit)

**Open-source vector database that stores objects and their embeddings, serves vector, keyword and hybrid search, and supports multi-tenancy, replication and pluggable vectorizer modules.**  (size L)

**Users:** api_client: Application or service that stores objects, runs searches and manages schema through the REST, GraphQL or gRPC APIs; operator: Engineer who deploys and configures the cluster, enables modules, manages nodes, replication and access control

**Scope:** collection schema: class names, property data types, vector and inverted indexes, replication and multi-tenancy configuration; object lifecycle: create, read, update, delete and batch operations on objects and cross-references, including auto-schema and TTL; search semantics: nearVector, nearText, BM25/keyword and hybrid search, pagination, filters, sorting and consistency levels; replication: replication factor, consistency levels, conflict resolution and asynchronous repair; module contracts: vectorizer, generative and reranker modules, per-class and per-property vectorization settings

**Out of scope:** Weaviate Cloud managed service specifics, billing and console UI; Client SDK behavior and generated API stubs; Internal shard compaction, WAL and storage-engine format details; Full PromQL-like filter language grammar; only filter effects on queries are covered; Authentication internals of OIDC providers and external identity systems

## collections (COL) - Collection (class) schema lifecycle: naming, property data types, vector and inverted index configuration, replication factor, multi-tenancy settings and what may change after creation.
- **Class**: name, description, vectorizer, vector_index_type, vector_index_config, vector_config, properties, replication_config, multi_tenancy_config, inverted_index_config, object_ttl_config
- **Property**: name, data_type, tokenization, index_filterable, index_searchable, index_range_filters, nested_properties, vectorize_property_name, vectorizer
- **NamedVector**: name, vector_index_type, vector_index_config, vectorizer
- States Class: created -> updated -> deleted
- States Property: defined -> indexed -> deprecated
- `COL-R01` A class name must match ^[A-Z][_0-9A-Za-z]{0,254}$ — uppercase first letter, then letters, digits or underscore, at most 255 characters.
- `COL-R02` Property data types are a fixed set (text, int, number, boolean, date, geoCoordinates, phoneNumber, blob, blobHash, uuid, object, crefs and array variants); any other type is rejected.
- `COL-R03` Auto-schema is enabled by default and infers property types on write: RFC3339 strings become date, UUID strings become uuid, JSON numbers become number, booleans become boolean, other strings become text.
- `COL-R04` A class update may not introduce a class-level vector index on a class that never had one; new vectors must be declared as named vectors.
- `COL-R05` Several vector index fields are immutable once set, including quantization distance and bits for RQ and the vectorizer configuration of a named vector.
- `COL-R06` The deprecated indexInverted flag cannot be combined with indexFilterable, indexSearchable or indexRangeFilters on the same property.
- `COL-R07` Each named vector may have its own vector index type (hnsw, flat, dynamic) and vectorizer; legacy single-vector configuration only applies to classes that already have one.
- `COL-R08` HNSW defaults are maxConnections 32, efConstruction 128, ef -1 (auto), cleanupIntervalSeconds 300 and flatSearchCutoff 40000; validation requires maxConnections between 4 and 2047 and efConstruction at least 4.
- `COL-R09` HNSW distance defaults to cosine; supported distance metrics include cosine, dot, l2-squared, manhattan, hamming, and compression only applies to distances it supports.
- `COL-R10` Quantization configs (PQ, BQ, SQ, RQ) are disabled by default; PQ defaults to 256 centroids and a 100000-object training limit, and RQ defaults to a 10000-object training limit.
- `COL-R11` A class replication factor below the server minimum or above the configured maximum is rejected; when unset it defaults to the global minimum, and the deletion strategy defaults to TimeBasedResolution.
- `COL-R12` Multi-tenancy is configured per class with enabled, autoTenantCreation and autoTenantActivation flags; when disabled, objects carrying a tenant are rejected.
- `COL-R13` Tenant activity statuses are ACTIVE, INACTIVE and OFFLOADED for user input, with OFFLOADING and ONLOADING reserved as transitional read-only states; legacy names HOT, COLD, FROZEN, FREEZING and UNFREEZING are still accepted and mapped.
- `COL-R14` Updating collection properties that conflict with an in-flight reindex or partial property mutation is rejected with a conflict error.
- `COL-R15` A class-level desiredCount other than 1 is rejected during schema parsing.

**Stories:**
- `COL-UC01` [P1] Client creates a collection with typed properties and a vectorizer (COL-R01, COL-R02, COL-R07)
  - Given no existing class, when a client creates a class with valid name and properties, then the class is persisted and queryable
  - Given an invalid class name starting with a lowercase letter, when creating the class, then the request is rejected with a validation error
- `COL-UC02` [P1] Client adds objects with new properties and auto-schema infers their types (COL-R02, COL-R03)
  - Given a class without a 'createdAt' property, when an object arrives with an RFC3339 string value, then the property is created with date type
  - Given a class with a property declared as int, when an object sends a string, then the write is rejected
- `COL-UC03` [P2] Operator configures replication and multi-tenancy on a collection (COL-R11, COL-R12, COL-R13)
  - Given a class with replication factor 3 on a cluster allowing it, when created, then every shard is placed on 3 nodes
  - Given multi-tenancy enabled with autoTenantCreation, when an object arrives for an unknown tenant, then the tenant is created automatically
- `COL-UC04` [P2] Client evolves a collection schema without breaking stored vectors (COL-R04, COL-R05, COL-R06)
  - Given a class without vector config, when updating it to add one, then the update is rejected and a named vector must be used
  - Given a class with HNSW config, when updating immutable fields like quantization distance, then the update is rejected

## objects (OBJ) - Object lifecycle inside collections: UUID assignment and uniqueness, schema validation on every write, batch operations with per-object errors, cross-references, tenant routing and time-to-live expiry.
- **Object**: id, class, tenant, properties, vector, vectors, creation_time_unix, update_time_unix
- **CrossReference**: beacon, schema
- **BatchResult**: objects, per_object_errors, deletion_time
- States Object: created -> updated -> deleted
- States CrossReference: unresolved -> resolved
- `OBJ-R01` When an object is created without an ID the server generates a UUID v4; a supplied ID must be a valid UUID and is normalized to lowercase before the existence check.
- `OBJ-R02` Creating an object whose ID already exists in the same class and tenant is rejected as invalid user input; updating an existing object replaces its properties.
- `OBJ-R03` Every object write is validated against the class schema, and properties outside the schema are rejected unless auto-schema infers and creates them first.
- `OBJ-R04` Batch object creation processes each object independently: per-object failures are reported in the response entry without aborting the rest of the batch, and an object in a non-existent class yields an error entry.
- `OBJ-R05` Batch delete removes every object matching a filter inside a class and tenant and returns a deletion timestamp for replication.
- `OBJ-R06` Object TTL expiration is the value of the deleteOn property (or _creationTimeUnix/_lastUpdateTimeUnix) plus defaultTtl seconds; a custom deleteOn property must be a date property that is filterable or range-indexed.
- `OBJ-R07` TTL defaultTtl must meet a configurable minimum when deleteOn is a timestamp property; a smaller value is rejected, and expired objects are removed by a periodic coordinator.
- `OBJ-R08` Cross-references use beacon URNs of the form weaviate://localhost/<Class>/<uuid>; multi-target references collect several beacons under one property.
- `OBJ-R09` On a multi-tenant collection every object operation requires a tenant name; missing tenant and object/tenant mismatches are rejected as multi-tenancy errors.
- `OBJ-R10` A tenant in a transitional or offloaded activity state rejects schema-mutating and object operations until its status settles; deprecated HOT/COLD/FROZEN names are normalized before checks.
- `OBJ-R11` Deleting an object removes it by ID within its class and tenant; a delete of a non-existent object reports not-found rather than silently succeeding.
- `OBJ-R12` Objects carry server-managed creation and last-update timestamps that are exposed as internal properties and used by TTL and queries.
- `OBJ-R13` Vector-less objects are valid: an object may be stored with properties only and vectors added later or supplied by a vectorizer module.
- `OBJ-R14` Reference properties validate that target beacons resolve to classes declared in the schema; unknown classes or malformed beacons are rejected.
- `OBJ-R15` Batch requests honor the same schema and authorization checks per object as single-object writes; a forbidden object does not silently pass inside a batch.

**Stories:**
- `OBJ-UC01` [P1] Client creates and retrieves an object with a server-assigned ID (OBJ-R01, OBJ-R03)
  - Given a valid class, when an object without ID is created, then the server assigns a lowercase UUID and returns it
  - Given an object with a property not in the schema, when auto-schema is disabled, then the write is rejected
- `OBJ-UC02` [P1] Client writes many objects in one batch and inspects per-object results (OBJ-R04)
  - Given a batch of 100 objects where 3 fail validation, when submitted, then 97 succeed and each failure carries its own error
- `OBJ-UC03` [P2] Client links objects through cross-reference properties (OBJ-R08, OBJ-R14)
  - Given two objects in different classes, when a reference property holds the target beacon, then the reference resolves in queries
  - Given a beacon pointing to an undeclared class, when writing the object, then the write is rejected
- `OBJ-UC04` [P2] Operator relies on TTL to expire session-like objects (OBJ-R06, OBJ-R07)
  - Given a class with TTL enabled and deleteOn _creationTimeUnix, when defaultTtl seconds elapse, then the object is deleted
  - Given deleteOn naming a non-date or non-indexed property, when configuring TTL, then the config is rejected

## search (SRH) - Query semantics across REST, GraphQL and gRPC: vector, near-object, keyword (BM25), hybrid and filtered search, pagination and result limits, sorting and consistency levels.
- **SearchParams**: near_vector, near_text, near_object, hybrid, where_filter, sort, limit, offset, certainty, distance, consistency_level
- **SearchResult**: objects, score, certainty, vector
- States SearchParams: validated -> executed -> paginated
- `SRH-R01` nearVector accepts either a certainty (0..1, higher is closer) or a distance threshold, and setting both is rejected.
- `SRH-R02` nearText resolves the query text into a vector through the class's configured text vectorizer module before searching.
- `SRH-R03` Hybrid search fuses a BM25 keyword ranking with a vector ranking using an alpha weight in [0,1]; alpha 0 is pure keyword and alpha 1 is pure vector, and a query cannot combine nearText and nearVector inside hybrid.
- `SRH-R04` Hybrid fusion uses either ranked (reciprocal-rank fusion) or relativeScore (normalized-score fusion); when omitted it defaults to relativeScore.
- `SRH-R05` Hybrid sub-searches fetch at least offset+limit candidates so the fused page is fully populated; deep boost requests may fetch up to Boost.Depth regardless of the hybrid maximum.
- `SRH-R06` The default result limit is 10 for REST and 100 for GraphQL, and requests may not return more than the server maximum of 10000 results by default.
- `SRH-R07` A where filter only applies to properties indexed as filterable or range-filterable; filters on non-indexed properties are rejected or ignored per index capability.
- `SRH-R08` Sorting supports asc and desc on a single property path; sorting by uuid or cross-reference properties is rejected, and internal properties may be sorted.
- `SRH-R09` Reads accept consistency levels ONE (one replica), QUORUM (majority of replicas per shard) and ALL (every replica); QUORUM of n replicas requires floor(n/2)+1 reachable answers.
- `SRH-R10` BM25 keyword search is tuned per class with k1 (default 1.2) and b (default 0.75) parameters controlling term-frequency and document-length weighting.
- `SRH-R11` Aggregation groups results by a property and computes metrics (count, sum, average, min, max, top occurrences) over matching objects.
- `SRH-R12` Per-request HNSW search effort (ef) and HFresh search probe are capped independently of the result limit, defaulting to a maximum of 10000.
- `SRH-R13` Nested cross-reference expansion is bounded by a configurable depth (default 5) and a nested cross-reference limit (default 100000).
- `SRH-R14` A search against a class that does not exist in the schema is rejected with a validation error rather than returning an empty result set.
- `SRH-R15` Vector search can target a named vector; when a class has multiple vectors the target vector must be specified or a default is resolved deterministically.

**Stories:**
- `SRH-UC01` [P1] Client performs a semantic search over a collection (SRH-R01, SRH-R02, SRH-R06)
  - Given objects with vectors, when a client sends nearVector with a vector, then results are ordered by vector distance
  - Given nearText on a class with a text2vec vectorizer, when queried, then the text is vectorized and results ranked by similarity
- `SRH-UC02` [P1] Client combines keyword and vector ranking in one hybrid query (SRH-R03, SRH-R04, SRH-R05)
  - Given a hybrid query with alpha 0.5, when executed, then keyword and vector rankings are fused into a single ranked list
  - Given a hybrid query with both nearText and nearVector parameters, when submitted, then it is rejected
- `SRH-UC03` [P2] Client paginates and filters search results (SRH-R06, SRH-R07, SRH-R08)
  - Given 500 matching objects, when the client requests limit 10 offset 20, then objects 21-30 are returned
  - Given a sort on a uuid property, when submitted, then the request is rejected
- `SRH-UC04` [P2] Client chooses read consistency for replicated data (SRH-R09)
  - Given a class replicated on 3 nodes, when querying with QUORUM, then at least 2 replicas must answer for the shard
  - Given a node down, when querying with ALL, then the query fails rather than returning partial data

## replication (RPL) - Replication and consistency: per-class replication factor, synchronous write replication, ONE/QUORUM/ALL read consistency, conflict-resolution strategies and asynchronous repair of diverged replicas.
- **ReplicationConfig**: factor, deletion_strategy, async_config
- **Shard**: name, replicas, physical, virtual
- **Replica**: node, version, status
- **AsyncReplicationRun**: frequency, hashtree_height, propagation_delay, propagation_batch_size
- States Replica: in_sync -> diverged -> repaired
- States Shard: balanced -> under_replicated -> rebalanced
- `RPL-R01` Every class has a replication factor bounded by the server minimum (default 1) and optional maximum; writes are replicated synchronously to all factor copies before acknowledgement.
- `RPL-R02` Read consistency ONE returns after one replica answers, QUORUM requires floor(n/2)+1 replicas per shard, and ALL requires every replica; an unreachable quorum target fails the request.
- `RPL-R03` The replication deletion strategy resolves diverged replicas and defaults to TimeBasedResolution; alternatives are DeleteOnConflict (newer write wins) and NoAutomatedResolution (manual repair).
- `RPL-R04` A repairer compares replica contents on reads and propagates the winning copy to diverged replicas according to the deletion strategy.
- `RPL-R05` Asynchronous replication runs periodic hashtree diff calculations at a configurable frequency and propagates detected changes in batches with configurable delay, size and concurrency.
- `RPL-R06` In a multi-tenant collection each tenant maps to its own shard, so tenant data is replicated independently of other tenants.
- `RPL-R07` Schema changes to replication factor are validated against available nodes; a factor exceeding reachable storage candidates is rejected.
- `RPL-R08` Replica placement prefers spreading copies across distinct nodes; a shard cannot place more replicas than there are eligible nodes.
- `RPL-R09` Versioned schema ensures readers see a consistent schema version during replication operations; schema updates propagate through RAFT before being applied.
- `RPL-R10` Batch writes honor the same replication factor and consistency semantics as single-object writes.
- `RPL-R11` Deletes propagate to all replicas; a deleted object is tombstoned so divergent replicas converge to the same resolution strategy.
- `RPL-R12` Async replication configuration covers diff frequency, hashtree height, propagation delay, batch size, concurrency, timeouts and a propagation limit per run.
- `RPL-R13` Nodes report replication status per class and shard so operators can detect under-replicated or diverged shards.
- `RPL-R14` Reads that cannot reach the requested consistency level return a not-enough-replicas error rather than silently degrading to a lower level.

**Stories:**
- `RPL-UC01` [P1] Client writes an object replicated across nodes and reads it back (RPL-R01, RPL-R02)
  - Given replication factor 3, when an object is created, then all 3 replicas acknowledge before the client sees success
  - Given one replica down, when reading with QUORUM on factor 3, then the read succeeds from the 2 remaining replicas
- `RPL-UC02` [P1] Diverged replicas are detected and repaired automatically (RPL-R03, RPL-R04)
  - Given two replicas holding different values for the same object, when a read triggers the repairer, then the winning copy is propagated per the deletion strategy
- `RPL-UC03` [P2] Operator configures asynchronous replication for large classes (RPL-R05, RPL-R12)
  - Given async replication enabled with frequency 60s, when a run executes, then hashtree diffs detect drift and propagate batches up to the configured limit
- `RPL-UC04` [P2] Client reads tenant data isolated per shard in a multi-tenant class (RPL-R06, RPL-R02)
  - Given two tenants in one class, when querying tenant A with ALL, then only tenant A's shard replicas are consulted

## modules (MOD) - Pluggable module contracts: vectorizer settings per class/property, external embedding calls, generative and reranker capabilities, and how modules interact with schema and search.
- **ModuleConfig**: module_name, model, vectorize_class_name, vectorize_property_name, properties
- **PropertyVectorSettings**: skip, vectorize_property_name, weight
- **Module**: name, type, capabilities
- States ModuleConfig: configured -> validated -> active
- `MOD-R01` A vectorizer module binds to a class or named vector through moduleConfig carrying model, vectorizeClassName, vectorizePropertyName and per-property overrides.
- `MOD-R02` Vectorizer defaults are: properties indexed unless skipped, class name vectorized, property names not vectorized.
- `MOD-R03` Module config validation fails when every vectorizable property is excluded via skip, because no text would remain to embed.
- `MOD-R04` The vectorized text combines class name (when enabled), property names (when enabled), property values and per-property weights; the same pipeline vectorizes nearText query strings.
- `MOD-R05` Vectorizer modules call external embedding APIs; batch writes vectorize objects in batches where the provider supports it, and provider failures surface as write or search errors.
- `MOD-R06` Generative modules answer natural-language generate fields in queries using retrieved object context as prompt input.
- `MOD-R07` Reranker modules reorder an initial candidate set by relevance score before the final page is cut.
- `MOD-R08` nearText and text-based hybrid queries require the class to have a configured text vectorizer module; its absence is an error, not an empty result.
- `MOD-R09` Multi-vector vectorizers produce several vectors per object that are stored and searched through named vector targets.
- `MOD-R10` A class referencing a module that is not enabled in the deployment configuration fails schema validation.
- `MOD-R11` Specialized query modules (QnA, NER, spellcheck, text2vec summary/sum) expose module-specific parameters on GraphQL/REST queries.
- `MOD-R12` Per-property vector settings allow skip, vectorizePropertyName and weight overrides that change what text a property contributes to the vector.
- `MOD-R13` Vector dimensions produced by a vectorizer must match the configured vector index dimensions; mismatched vectors are rejected on write.
- `MOD-R14` Objects may carry explicit user-supplied vectors instead of module-generated ones; supplying both follows the vectorizer's skip/own-vector rules.

**Stories:**
- `MOD-UC01` [P1] Client configures a text2vec module on a collection and writes text objects (MOD-R01, MOD-R02, MOD-R04)
  - Given a class with text2vec-openai moduleConfig, when objects with text properties are written, then vectors are generated and stored
  - Given vectorizeClassName false, when vectorizing, then the class name is excluded from the embedded text
- `MOD-UC02` [P1] Client runs semantic search with nearText through the configured vectorizer (MOD-R04, MOD-R08)
  - Given a class with a vectorizer, when a nearText query arrives, then the query string is embedded and searched
  - Given a class without any vectorizer, when a nearText query arrives, then the request errors
- `MOD-UC03` [P2] Client uses generative and reranker modules for RAG-style queries (MOD-R06, MOD-R07)
  - Given retrieved objects, when a generate field is queried, then the generative module answers using them as context
  - Given hybrid results, when a reranker module is configured, then candidates are reordered by rerank score
- `MOD-UC04` [P2] Operator tunes which properties feed the vector (MOD-R03, MOD-R12)
  - Given a property marked skip, when vectorizing an object, then that property's text is excluded
  - Given all vectorizable properties skipped, when saving moduleConfig, then validation fails

## Non-functional
- `NF01` Reads accept a consistency level of ONE, QUORUM or ALL replicas, and QUORUM requires a majority (floor(n/2)+1) of reachable replicas per shard.
- `NF02` Search requests honor server-wide default and maximum result limits so unbounded queries cannot exhaust memory.
- `NF03` Every persisted write is replicated synchronously to the configured factor of nodes before acknowledgement; asynchronous replication repairs drift in the background.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream weaviate/weaviate at commit 3b13d0952e573ea218422bf5c699ff36cd9eb4af on branch main.
- `A02` Coverage is partial and focuses on schema/object/search/replication/module contracts; storage engine internals (LSM compaction, HNSW graph construction) are abstracted.
- `A03` Authentication covers the authentication/authorization model only; external OIDC provider configuration is out of scope.

## Constraints
- **team**: Upstream open-source project; spec describes extracted upstream behavior, not a product being built
- **deadline**: na: catalog extraction, no deadline
- **budget_monthly**: na: no budget
- **infra_allowed**: ['read-only clone of the upstream repository', 'Go toolchain for schema checks']
- **infra_forbidden**: ['writing inside the upstream repository', 'committing vendored source code']

## Technical plan
- **language**: Go
- **api**: REST + GraphQL + gRPC
- **storage**: LSM store + HNSW vector indexes per class
- **schema**: classes with typed properties, named vectors, multi-tenancy
- **modules**: vectorizer/reranker/generative plugin modules calling external providers
- **replication**: per-class replication factor with sync writes and async repair
- **consistency**: tunable consistency levels per query/write
- `D01` Modules call external providers for vectorization/ reranking/generation
  - because: MOD rules define module contracts; keeps core provider-agnostic
  - rejected: Built-in single provider — locks users to one vendor
  - accepted_loss: Module latency and external dependency per request
  - revisit_when: Local embedding models become first-class
- `D02` Per-class replication with sync write quorum and async repair
  - because: RPL rules require configurable consistency vs latency
  - rejected: Single-node or always-sync — no trade-off space
  - accepted_loss: Async mode risks stale reads
  - revisit_when: Stronger default consistency demanded
- `D03` Multi-tenancy via tenant key on objects with per-tenant shard routing
  - because: COL rules show tenant isolation without separate classes
  - rejected: Class-per-tenant — schema explosion
  - accepted_loss: Tenant count bounded by shard layout
  - revisit_when: Tenant-per-shard limits hit

## Data model
- **Class**: name: number, description: string, vectorizer: string, vector_index_type: string, vector_index_config: string, vector_config: string, properties: json, replication_config: string, multi_tenancy_config: number, inverted_index_config: string, object_ttl_config: string
  - class -> Object (one-to-many)
- **Property**: name: number, data_type: string, tokenization: number, index_filterable: string, index_searchable: string, index_range_filters: string, nested_properties: string, vectorize_property_name: bool, vectorizer: string
- **NamedVector**: name: number, vector_index_type: string, vector_index_config: string, vectorizer: string
- **ModuleConfig**: module_name: number, model: number, vectorize_class_name: bool, vectorize_property_name: bool, properties: json
- **PropertyVectorSettings**: skip: bool, vectorize_property_name: bool, weight: number
- **Module**: name: number, type: string, capabilities: string
- **Object**: id: uuid, class: string, tenant: string, properties: json, vector: string, vectors: string, creation_time_unix: timestamp, update_time_unix: timestamp
  - class -> Class (many-to-one)
- **CrossReference**: beacon: string, schema: number
- **BatchResult**: objects: string, per_object_errors: string, deletion_time: timestamp
- **ReplicationConfig**: factor: string, deletion_strategy: string, async_config: string
- **Shard**: name: number, replicas: string, physical: string, virtual: string
- **Replica**: node: string, version: number, status: string
- **AsyncReplicationRun**: frequency: string, hashtree_height: number, propagation_delay: number, propagation_batch_size: number
- **SearchParams**: near_vector: string, near_text: string, near_object: string, hybrid: string, where_filter: string, sort: bool, limit: number, offset: number, certainty: string, distance: string, consistency_level: string
- **SearchResult**: objects: string, score: number, certainty: string, vector: string

## Contracts
- Contract `data_api` [http] ['collections', 'objects', 'search'] -> weaviate-clients -> application-backends (COL-R01, OBJ-R01, OBJ-R05, SRH-R01, SRH-R04, SRH-R08)
  - idempotency: object upsert by UUID; batch returns per-object errors
- Contract `batch_import` [job] ['objects'] -> collections (OBJ-R05, OBJ-R07, OBJ-R10, COL-R05)
  - idempotency: BatchResult per-object status
  - on_failure: per-object errors reported; batch continues per OBJ rules
- Contract `module_calls` [http] ['modules'] -> embedding-providers -> generative-models -> rerankers (MOD-R02, MOD-R05, MOD-R08, MOD-R11, SRH-R10)
  - idempotency: provider call cached per input hash
  - on_failure: module error surfaces on request; configurable fallback per MOD rules
- Contract `replication_sync` [event] ['replication'] -> objects -> collections (RPL-R01, RPL-R04, RPL-R07, RPL-R10, RPL-R13)
  - idempotency: replica version vectors detect divergence
  - on_failure: async repair run heals diverged replicas per RPL rules

---
Gate status: OK
