# Spec (generated; do not edit)

**Distributed vector database that stores points with vectors and payloads in collections and serves filtered similarity search, recommendation and aggregation over REST and gRPC.**  (size L)

**Users:** vector_client: Application inserting points, running vector queries, managing payloads and payload indexes through REST or gRPC; operator: Engineer running the cluster who configures collections, shards, snapshots, replication and access control

**Scope:** Collection lifecycle with dense/sparse/multi-vector configs; HNSW and quantization tuning; shard count/replication/write consistency and sharding keys; point upsert/update/delete with WAL and ordering guarantees; universal query API with filters and payload indexes; segment storage with optimizers and proxies; snapshots and shard transfers; Raft consensus for metadata operations and RBAC access control

**Out of scope:** Client SDKs and language bindings; Qdrant Edge embeddable crate internals; GPU index build internals beyond configuration; inference model providers; benchmarking and load-test tooling; UI and managed-cloud concerns

## collections (COL) - Collection lifecycle covering vector configurations, index tuning, sharding and replication parameters, aliases and payload index declarations.
- **CollectionConfig**: name, vectors, sparse_vectors, shard_number, replication_factor, write_consistency_factor, hnsw_config, quantization_config, optimizer_config, on_disk_payload, created_at, metadata
- **VectorParams**: size, distance, datatype, multivector_config, hnsw_config
- **SparseVectorParams**: index, modifier
- **ShardPlacement**: shard_key, replication_factor
- **CollectionAlias**: name, collection_name
- States CollectionConfig: creating -> active -> altering | deleted
- States CollectionAlias: bound -> rebound | deleted
- `COL-R01` Creating a collection requires a unique name and a vectors config that is either a single unnamed dense vector or a map of named vectors.
- `COL-R02` Every dense vector declares a size and a distance metric limited to Cosine, Euclid, Dot or Manhattan.
- `COL-R03` shard_number, replication_factor and write_consistency_factor each default to 1, and write_consistency_factor cannot exceed replication_factor.
- `COL-R04` With automatic sharding, points are distributed across shards by a stable hash of the point id; custom sharding requires explicit shard keys on writes.
- `COL-R05` HNSW configuration controls graph degree m, ef_construct derived from indexing_effort, full_scan_threshold and index memory placement; m equal to 0 disables graph indexing.
- `COL-R06` Quantization config (scalar int8, product, binary or turbo variants) can be set per collection or per named vector to trade precision for memory.
- `COL-R07` on_disk flags and per-vector memory placement decide whether vectors, payloads and the HNSW graph live in RAM or on disk.
- `COL-R08` Sparse vectors are configured separately from dense vectors and carry their own index parameters for lexical matching.
- `COL-R09` Collection aliases map a name to a collection, can be updated in bulk, and resolve to the target collection on every operation.
- `COL-R10` Collection metadata stores arbitrary JSON and a created_at timestamp assigned once at creation.
- `COL-R11` Updating a collection applies config diffs and recreates optimizers when core config changes; incompatible parameter changes are rejected.
- `COL-R12` Deleting a collection removes all its shards, stored points and references permanently.
- `COL-R13` Payload indexes are declared per field with types keyword, integer, float, geo, text, bool or uuid to accelerate filtered queries.

**Stories:**
- `COL-UC01` [P1] Developer creates a collection for embeddings (COL-R01, COL-R02, COL-R03)
  - Given no collection named products, when created with a 384-dim Cosine vector, then it becomes active and accepts points of that size
  - Given a vector of wrong size, when a point is upserted, then the write is rejected
- `COL-UC02` [P1] Developer configures multi-vector and sparse search (COL-R01, COL-R08)
  - Given named vectors image and text plus a sparse vector, when a query targets one by name, then results use that vector's index
- `COL-UC03` [P2] Operator scales a collection across shards and replicas (COL-R03, COL-R04)
  - Given shard_number 4 and replication_factor 2, when points are written, then each id lands on a deterministic shard replicated twice
- `COL-UC04` [P2] Developer enables quantization to reduce memory (COL-R06, COL-R07)
  - Given an int8 scalar quantization config, when applied to a collection, then vectors are stored quantized with configurable reranking
- `COL-UC05` [P3] Developer binds an alias for blue-green reindexing (COL-R09)
  - Given collection v2, when alias products points to it, then queries on products resolve to v2
- `COL-UC06` [P3] Developer declares payload indexes for fast filters (COL-R13)
  - Given a keyword index on field category, when filtering by category, then the query planner uses the index

## points (POI) - Point write path covering upsert, partial update, delete and payload operations with WAL durability, ordering guarantees and shard routing.
- **Point**: id, vector, vectors, payload
- **PointInsertOperation**: points, shard_key, ordering, wait, timeout
- **UpdateOperation**: points, points_selector, payload, vectors
- **PointsSelector**: point_ids, filter
- **PointBatchOperation**: operations
- States Point: received -> logged -> applied -> visible | deleted
- States UpdateOperation: validated -> dispatched -> applied | rejected
- `POI-R01` Point ids are either unsigned 64-bit integers or UUID strings, and must be unique within a collection.
- `POI-R02` Upsert inserts a new point or fully replaces an existing point's vectors and payload with the same id.
- `POI-R03` Batch update applies a sequence of point operations in one request, each dispatched to the shard owning its points.
- `POI-R04` Delete accepts a points selector of explicit ids or a filter expression, optionally narrowed by shard_key.
- `POI-R05` Payload operations set, overwrite or clear payload fields on selected points without modifying their vectors.
- `POI-R06` With wait false the request returns once the update is durably logged; with wait true it blocks until the update is applied and visible to reads.
- `POI-R07` Write ordering weak (default), medium or strong controls consistency guarantees; strong routes writes through the permanent leader.
- `POI-R08` Every update is appended to the owning shard's WAL before application so restarts can replay it.
- `POI-R09` Points route to shards by stable hash of the point id under automatic sharding or by the explicit shard_key under custom sharding.
- `POI-R10` Conditional upsert writes only when a payload filter matches the existing point, acting as a compare-and-set.
- `POI-R11` Points missing declared vectors or carrying vectors of the wrong size or datatype are rejected during validation.
- `POI-R12` An optional timeout bounds how long the request waits for the update to be applied.

**Stories:**
- `POI-UC01` [P1] Application indexes embedding vectors with payloads (POI-R01, POI-R02, POI-R09, POI-R11)
  - Given a collection expecting 384-dim vectors, when a point with id 42, vector and payload is upserted, then it becomes searchable
  - Given a point with a 128-dim vector, when upserted, then it is rejected for size mismatch
- `POI-UC02` [P1] Application bulk-loads points with wait disabled (POI-R03, POI-R06, POI-R08)
  - Given 10,000 points, when sent as batch upserts with wait=false, then each shard logs them to its WAL and acknowledges quickly
- `POI-UC03` [P1] Application deletes points by payload filter (POI-R04)
  - Given points tagged expired=true, when delete is called with that filter, then only matching points are removed
- `POI-UC04` [P2] Application updates payloads without rewriting vectors (POI-R05)
  - Given existing points, when set_payload adds a price field, then payloads update while vectors stay untouched
- `POI-UC05` [P2] Application enforces per-region writes with custom sharding (POI-R09, POI-R07)
  - Given a custom-sharded collection, when a point is written with shard_key region_eu, then it lands only on shards for that key
- `POI-UC06` [P3] Application performs conditional upsert (POI-R10)
  - Given a point whose version payload equals 3, when conditional upsert requires version=3, then the write applies; otherwise it is skipped

## query (QUE) - Read path covering the universal query API with nearest/recommend/discover/context/order_by lookups, payload filters, indexes, pagination, aggregation and consistency.
- **QueryRequest**: query, filter, limit, offset, score_threshold, hnsw_ef, params, shard_key
- **QueryVariant**: nearest, recommend, discover, context, order_by
- **Filter**: must, should, must_not, min_should
- **QueryResponse**: points, next_page_offset
- **ScrollRequest**: filter, limit, offset
- States QueryRequest: received -> planned -> fanned_out -> merged -> returned
- States ScrollRequest: started -> paging | exhausted
- `QUE-R01` The universal query endpoint accepts nearest, recommend, discover, context and order_by lookups in a single request shape.
- `QUE-R02` Queries target a named vector in multi-vector collections and support prefetch stages that filter before vector search.
- `QUE-R03` Filters combine must, should, must_not and min_should conditions over payload fields including match, range, geo and text conditions.
- `QUE-R04` Declared payload indexes of type keyword, integer, float, geo, text, bool or uuid accelerate the matching conditions.
- `QUE-R05` limit and offset paginate query results while scroll uses next_page_offset tokens for stable pagination over changing data.
- `QUE-R06` score_threshold discards results below a minimum score and exact search bypasses approximate index traversal when requested.
- `QUE-R07` Read requests fan out to all replicas of each relevant shard and merge results honoring read_consistency levels majority, quorum or all.
- `QUE-R08` Facet count and group_by aggregate matching points over payload fields in dedicated endpoints.
- `QUE-R09` Recommend and discover queries consume positive and negative example vectors supplied directly or retrieved via lookups.
- `QUE-R10` Sampled search returns a random subset of points matching a filter for approximate analytics.
- `QUE-R11` Query timeouts bound execution and surface a timeout error instead of hanging the request.

**Stories:**
- `QUE-UC01` [P1] Application finds nearest neighbors with a payload filter (QUE-R01, QUE-R02, QUE-R03)
  - Given a collection, when a nearest query with filter category=shoes runs, then only matching points are ranked by vector distance
- `QUE-UC02` [P1] Application paginates large result sets (QUE-R05)
  - Given 5000 matching points, when scrolling with limit 100, then each page returns a next_page_offset until exhausted
- `QUE-UC03` [P1] Application gets recommendations from examples (QUE-R01, QUE-R09)
  - Given positive and negative example point ids, when a recommend query runs, then results favor positives and avoid negatives
- `QUE-UC04` [P2] Application aggregates facet counts over results (QUE-R08)
  - Given a filter on in-stock items, when facet count runs on brand, then per-brand counts over matching points are returned
- `QUE-UC05` [P2] Operator requires majority-consistent reads (QUE-R07)
  - Given replication_factor 3, when read_consistency majority is set, then results reflect at least two replicas
- `QUE-UC06` [P3] Application samples points for analytics (QUE-R10)
  - Given a broad filter, when sampled search requests 1000 points, then a random matching subset is returned

## storage (STO) - Shard and segment storage covering WAL durability, optimizer pipelines, proxy segments, deferred points, snapshots and shard transfers.
- **Segment**: id, vector_count, payload_count, deleted_ratio
- **WalEntry**: shard_id, operation, index
- **OptimizerConfig**: deleted_threshold, indexing_threshold, flush_interval_sec, max_optimization_threads
- **Snapshot**: name, size, checksum
- **ShardReplica**: shard_id, peer_id, state
- States Segment: active -> optimizing -> merged | vacuumed | deleted
- States Snapshot: creating -> ready | failed
- States ShardReplica: active -> partial -> dead | recovering
- `STO-R01` Each shard persists every applied update in its WAL before exposing it to reads.
- `STO-R02` Optimizer workers merge small segments, build vector indexes and vacuum deleted vectors driven by deleted_threshold and indexing_threshold settings.
- `STO-R03` While a segment is being optimized, new writes go to a proxy segment so reads remain available.
- `STO-R04` With prevent_unoptimized enabled, points in unindexed segments are excluded from read results until optimization finishes.
- `STO-R05` flush_interval_sec controls how often in-memory state is flushed to segments and max_optimization_threads bounds optimizer parallelism per shard.
- `STO-R06` Collection and shard snapshots capture a consistent point-in-time state for backup, recovery and transfer.
- `STO-R07` Shard transfers move snapshot data between peers and drive resharding, replica changes and load rebalancing.
- `STO-R08` On restart a shard replays its WAL tail and loads snapshots to restore its state.
- `STO-R09` on_disk storage places vectors, payloads and the HNSW graph on disk with configurable memory placement instead of RAM.
- `STO-R10` Strict mode configuration can make the shard reject writes or queries that violate declared constraints.

**Stories:**
- `STO-UC01` [P1] Cluster survives restart without data loss (STO-R01, STO-R08)
  - Given acknowledged writes, when a node restarts, then WAL replay and snapshots restore all points
- `STO-UC02` [P1] Optimizers keep search fast under write load (STO-R02, STO-R03)
  - Given many small segments, when merge optimization runs, then segments consolidate while queries keep serving via proxy writes
- `STO-UC03` [P2] Operator takes a collection snapshot for backup (STO-R06)
  - Given a collection, when a snapshot is created, then a restorable point-in-time copy is listed and downloadable
- `STO-UC04` [P2] Cluster rebalances shards across peers (STO-R07)
  - Given uneven shard distribution, when a transfer is requested, then shard data moves to the target peer via snapshot transfer
- `STO-UC05` [P3] Operator reduces memory footprint with on-disk storage (STO-R09)
  - Given a large collection, when vectors and payload are placed on disk, then RAM usage drops while search remains functional

## operations (OPS) - Cluster operations covering Raft consensus for metadata, RBAC access control with audit logging, snapshot APIs, shard transfer orchestration, cluster status and telemetry.
- **ConsensusOperation**: type, collection, index
- **RbacKey**: jwt, access
- **AccessMode**: global, collection
- **ClusterPeer**: id, uri, state
- **AuditEntry**: subject, method, collection, decision
- States ConsensusOperation: proposed -> committed | rejected
- States RbacKey: active -> revoked | expired
- States ClusterPeer: active -> partial | dead
- `OPS-R01` Collection metadata operations such as create, update, delete, aliases and payload index changes go through Raft consensus so every node agrees on cluster state.
- `OPS-R02` RBAC authenticates requests with JWT keys carrying either global access or a list of per-collection access modes.
- `OPS-R03` Access checks emit audit log entries recording subject, method, collection and decision for protected operations.
- `OPS-R04` Snapshot APIs create, list and recover collection or shard snapshots, and recovery can verify a SHA256 checksum.
- `OPS-R05` Shard snapshot upload allows restoring a local shard from an uploaded snapshot file, overwriting existing shard data.
- `OPS-R06` Cluster APIs expose peer status, shard distribution, consensus state and telemetry for operators.
- `OPS-R07` A single-node deployment bypasses consensus and applies cluster operations locally.
- `OPS-R08` REST and gRPC APIs expose equivalent operations; the REST surface is specified by an OpenAPI document kept in the repository.
- `OPS-R09` Internal consensus and update endpoints are restricted to cluster peers and are not part of the public client surface.
- `OPS-R10` Hardware and request metrics are exposed for observability without affecting request semantics.

**Stories:**
- `OPS-UC01` [P1] Operator creates a collection on a multi-node cluster (OPS-R01, OPS-R07)
  - Given a three-node cluster, when a collection is created, then the operation commits through Raft and all nodes see it
- `OPS-UC02` [P1] Operator restricts a client key to one collection (OPS-R02, OPS-R03)
  - Given a JWT with read access only on collection products, when it queries another collection, then access is denied and audited
- `OPS-UC03` [P2] Operator restores a shard from a snapshot file (OPS-R04, OPS-R05)
  - Given an uploaded shard snapshot with valid checksum, when recovery runs, then the shard data is replaced by the snapshot content
- `OPS-UC04` [P2] Operator inspects cluster health (OPS-R06, OPS-R10)
  - Given a running cluster, when cluster status is queried, then peer states, shard placement and metrics are returned
- `OPS-UC05` [P3] Operator runs a single-node deployment (OPS-R07)
  - Given one node, when collections are created, then operations apply locally without Raft election

## Non-functional
- `NF01` Point updates are durable once appended to the shard WAL; wait=true blocks until the update is applied and visible while wait=false returns after logging.
- `NF02` HNSW graph degree m and ef_construct derived from indexing_effort trade index build time and memory against search recall and latency.
- `NF03` write_consistency_factor bounds how many shard replicas must acknowledge a write before it is considered successful.
- `NF04` Full-scan is preferred over HNSW traversal when the estimated matching points fall below the configured full_scan_threshold.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream qdrant/qdrant at commit 9195906acdca6701c8cff9e348e3779ba7be4a9e on branch master.
- `A02` Coverage targets the server paths in src and lib (REST/gRPC APIs, storage, collection, shard, segment, consensus); the embeddable edge crate and client SDKs are out of scope.
- `A03` Access control is modeled as optional JWT-based RBAC with global or per-collection access modes; TLS termination is a deployment concern.

## Constraints
- **team**: single upstream open-source project; spec describes existing behavior, not a planned build
- **deadline**: na
- **budget_monthly**: na
- **infra_allowed**: ['local disk segments and WAL', 'object storage for snapshots', 'raft consensus', 'grpc and rest transports']
- **infra_forbidden**: ['external databases', 'per-collection dedicated processes', 'synchronous cross-shard transactions']

## Technical plan
- **language**: Rust
- **api**: gRPC + REST on one service
- **consensus**: Raft over cluster peers for collection metadata
- **storage**: per-shard segments on local disk + WAL
- **snapshots**: collection snapshots to local disk or object storage
- **payload index**: inverted index per collection config
- **vector index**: HNSW per vector config
- `D01` Raft consensus for metadata, not for point data
  - because: constraints.infra_allowed names raft; point writes stay shard-local for throughput while collection config stays consistent
  - rejected: Consensus on every write — kills write throughput
  - accepted_loss: Metadata ops serialize through leader
  - revisit_when: Multi-region active-active becomes a goal
- `D02` WAL per shard with configurable write ordering (weak/medium/strong)
  - because: POI rules require durability choice per write; one durability level cannot serve all
  - rejected: Always-sync WAL — throughput loss for search-only workloads
  - accepted_loss: weak ordering can lose recent writes on crash
  - revisit_when: Users demand stronger defaults
- `D03` Universal query API with variants (nearest/recommend/discover/context/order_by)
  - because: QUE rules show one endpoint covering ANN and discovery without separate APIs
  - rejected: Separate search endpoints per variant — API sprawl
  - accepted_loss: Query planner complexity inside one endpoint
  - revisit_when: A variant needs fundamentally different transport

## Data model
- **CollectionConfig**: name: number, vectors: string, sparse_vectors: string, shard_number: number, replication_factor: number, write_consistency_factor: number, hnsw_config: string, quantization_config: string, optimizer_config: number, on_disk_payload: string, created_at: timestamp, metadata: json
- **VectorParams**: size: string, distance: string, datatype: string, multivector_config: number, hnsw_config: string
- **SparseVectorParams**: index: bool, modifier: number
- **ShardPlacement**: shard_key: string, replication_factor: number
- **CollectionAlias**: name: number, collection_name: number
- **ConsensusOperation**: type: string, collection: string, index: bool
- **RbacKey**: jwt: string, access: string
- **AccessMode**: global: string, collection: string
- **ClusterPeer**: id: uuid, uri: string, state: string
- **AuditEntry**: subject: string, method: number, collection: string, decision: string
- **Point**: id: uuid, vector: string, vectors: string, payload: json
- **PointInsertOperation**: points: string, shard_key: string, ordering: string, wait: bool, timeout: number
- **UpdateOperation**: points: string, points_selector: string, payload: json, vectors: string
- **PointsSelector**: point_ids: uuid[], filter: string
- **PointBatchOperation**: operations: string
- **QueryRequest**: query: string, filter: string, limit: number, offset: number, score_threshold: number, hnsw_ef: string, params: json, shard_key: string
- **QueryVariant**: nearest: string, recommend: number, discover: string, context: string, order_by: string
- **Filter**: must: number, should: string, must_not: number, min_should: number
- **QueryResponse**: points: string, next_page_offset: number
- **ScrollRequest**: filter: string, limit: number, offset: number
- **Segment**: id: uuid, vector_count: number, payload_count: number, deleted_ratio: string
- **WalEntry**: shard_id: uuid, operation: string, index: bool
- **OptimizerConfig**: deleted_threshold: number, indexing_threshold: number, flush_interval_sec: number, max_optimization_threads: number
- **Snapshot**: name: number, size: string, checksum: string
- **ShardReplica**: shard_id: uuid, peer_id: uuid, state: string

## Contracts
- Contract `client_api` [http] ['collections', 'points', 'query', 'operations'] -> qdrant-clients -> qdrant-ui (COL-R01, POI-R01, POI-R04, QUE-R01, QUE-R05, OPS-R01)
  - idempotency: upsert by point id; writes carry ordering token
- Contract `raft_consensus` [event] ['operations'] -> collections -> storage (OPS-R02, OPS-R04, OPS-R07, COL-R10)
  - idempotency: log entries sequenced by term+index
  - on_failure: leader step-down; uncommitted entries replayed per OPS rules
- Contract `snapshot_io` [job] ['storage'] -> object-storage -> local-disk (STO-R05, STO-R07, STO-R09, OPS-R10)
  - idempotency: snapshot name unique per collection
  - on_failure: partial snapshot discarded; retry per STO rules

---
Gate status: OK
