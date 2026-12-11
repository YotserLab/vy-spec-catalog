# Spec (generated; do not edit)

**Distributed vector database that stores entities with scalar, vector and structured fields, builds vector and scalar indexes, and serves low-latency similarity and filtered search across partitions.**  (size L)

**Users:** api_client: Application or SDK that creates collections, inserts data, builds indexes and runs search/query requests; admin: Operator who manages databases, collections, partitions, users, roles and privileges through the management API

**Scope:** collection schema: naming rules, field data types, primary key and auto-ID, partition key, clustering key, dynamic field and TTL; index creation: vector index types and params, metric types per data type, scalar auto-index and explicit NGRAM for text; write path: insert, upsert and delete semantics, duplicate primary keys, idempotency keys and per-request consistency; read path: search and query over loaded collections/partitions, consistency levels Strong/Bounded/Eventually/Session and guarantee timestamps; partitions: partition key mode vs named partitions, creation, loading and pruning; RBAC security: users, roles, privileges and grants managed by coordinators

**Out of scope:** Internal segment storage format, WAL implementation and compaction internals (Go/C++ engine detail); Coordinator scheduling internals (querycoord/datacoord channel assignment algorithms); Client SDK behavior and language-specific APIs; Streaming/CDC replication topology internals beyond user-visible semantics; WebUI assets and embedded admin console rendering

## collections (COL) - Collection and field schema rules: naming constraints, data types, primary key and auto-ID, partition key, clustering key, dynamic fields, TTL and load/release lifecycle.
- **Collection**: name, description, fields, num_partitions, ttl, consistency_level, load_status
- **Field**: name, data_type, is_primary_key, auto_id, is_partition_key, is_clustering_key, is_dynamic, nullable, default_value, index_params
- **Database**: name
- States Collection: created -> loaded -> released -> dropped
- States Field: defined -> indexed -> altered
- `COL-R01` Collection, field, partition and database names are limited to 255 characters, must start with a letter or underscore, and may only contain letters, digits and underscores (plus configured allowed characters).
- `COL-R02` A collection must declare exactly one primary key field of type Int64 or VarChar; collections without a primary key are rejected unless they are external collections.
- `COL-R03` At most one field may set autoID, and only the primary key field may do so; autoID generates Int64 values when the client omits them.
- `COL-R04` Reserved field names RowID, Timestamp and __virtual_pk__ cannot be used in user schemas because the server injects them.
- `COL-R05` A partition key field must be a single non-nullable Int64 or VarChar field that is not the primary key; struct-array sub-fields cannot be partition keys.
- `COL-R06` When partition key mode is used the collection gets a configurable number of physical partitions (default 16 when num_partitions is 0), and num_partitions may only be set together with a partition key field.
- `COL-R07` A clustering key field groups data for search locality and cannot be skipped from loading; it is optional.
- `COL-R08` Dynamic fields cannot be declared explicitly on a field; dynamic schema is enabled at collection level via enableDynamicField so unknown fields are accepted on write.
- `COL-R09` Collection TTL accepts -1 (disabled) or a positive integer up to 100 years in seconds; TTL based on a field requires a Timestamptz field and is mutually exclusive with collection-level TTL.
- `COL-R10` Search and query requests require the collection (and targeted partitions) to be loaded; unloaded data returns a not-loaded error unless auto-load is enabled.
- `COL-R11` Fields may opt out of loading via skip-loading type params, but primary key, partition key and clustering key fields cannot skip loading.
- `COL-R12` Multiple vector fields per collection are supported only when the enableMultipleVectorFields feature is on; otherwise at most one vector field is allowed.
- `COL-R13` Altering a collection cannot add a partition key field or drop an existing one; primary key and autoID properties are immutable once created.
- `COL-R14` Field data types cover scalars (Bool, Int8-Int64, Float, Double, String/VarChar, Date, Timestamptz), JSON, Array, Bytes, FloatVector, Float16Vector, BFloat16Vector, BinaryVector, SparseFloatVector, Geoshape and struct fields.
- `COL-R15` Databases group collections; every request carries a database context defaulting to "default" and database names follow the same naming rules as collections.

**Stories:**
- `COL-UC01` [P1] Client creates a collection with a primary key and vector field (COL-R01, COL-R02, COL-R14)
  - Given a valid schema with an Int64 primary key and a FloatVector field, when CreateCollection runs, then the collection is created
  - Given a schema without a primary key, when CreateCollection runs, then it is rejected
  - Given a name starting with a digit, when creating a collection, then it is rejected
- `COL-UC02` [P1] Client enables auto-ID so inserts may omit the primary key (COL-R02, COL-R03)
  - Given a primary key field with autoID true, when an insert omits the key, then the server generates a unique Int64
  - Given autoID on a non-primary field, when creating the collection, then it is rejected
- `COL-UC03` [P2] Client configures partition key mode for tenant-like isolation (COL-R05, COL-R06)
  - Given a VarChar partition key field and num_partitions 4, when the collection is created, then data routes to partitions by key hash
  - Given num_partitions without a partition key field, when creating the collection, then it is rejected
- `COL-UC04` [P2] Client loads a collection before searching (COL-R10, COL-R11)
  - Given a created but unloaded collection, when search runs, then it fails with collection not loaded
  - Given a loaded collection with a skip-load scalar field, when queried, then that field is not returned

## indexes (IDX) - Index lifecycle and parameter rules: AUTOINDEX defaults per vector data type, supported index types per field type, metric types, HNSW parameter bounds and scalar index selection.
- **Index**: field_name, index_type, metric_type, params, build_state
- **VectorField**: data_type, dimension
- States Index: creating -> building -> ready -> dropped
- `IDX-R01` AUTOINDEX on a FloatVector field resolves to HNSW_SQ on CPU builds (M 18, efConstruction 240, sq_type SQ4U, refine FP16, metric COSINE) and to GPU_CAGRA on CUDA builds.
- `IDX-R02` AUTOINDEX on an IntVector field resolves to HNSW with M 18, efConstruction 240 and metric COSINE.
- `IDX-R03` AUTOINDEX on a BinaryVector field resolves to BIN_IVF_FLAT with nlist 1024 and metric HAMMING.
- `IDX-R04` AUTOINDEX on a SparseFloatVector field resolves to SPARSE_INVERTED_INDEX with metric IP; the BM25 metric is an alternative for text-like sparse vectors.
- `IDX-R05` Metric types are validated per data type — FloatVector supports L2, IP and COSINE, SparseFloatVector supports IP and BM25, BinaryVector supports HAMMING and JACCARD, and IntVector supports L2, IP, COSINE and MaxSim variants.
- `IDX-R06` HNSW parameters are bounded: M between 1 and 2048 and efConstruction between 1 and the maximum integer; out-of-range values are rejected.
- `IDX-R07` TEXT fields require an explicit NGRAM index; AUTOINDEX and other scalar index types are rejected for TEXT.
- `IDX-R08` Scalar auto-index (disabled by default) picks an index type per data type — bool, int, float, timestamptz and others get configured defaults — when the client omits index_type or uses AUTOINDEX.
- `IDX-R09` Supported vector index types include AUTOINDEX, HNSW, HNSW_SQ, IVF_FLAT, IVF_SQ8, IVF_PQ, FLAT, DISKANN, GPU_CAGRA, SPARSE_INVERTED_INDEX, SPARSE_WAND and BIN_IVF_FLAT/BIN_FLAT.
- `IDX-R10` Scalar index types include BITMAP, BITMAP_SLICING, INVERTED, STL_SORT, TRI and BST variants; an unrecognized index type is rejected before reaching coordinators.
- `IDX-R11` Index parameters are validated against per-type constraints before the task is accepted; invalid param maps or unknown keys fail fast at the proxy.
- `IDX-R12` Indexes may be created or dropped on a loaded collection; builds run asynchronously and search uses whatever index state is ready.
- `IDX-R13` Geoshape fields are indexed with an RTREE index for geo queries; JSON fields support scalar indexes with optional cast type/function parameters.
- `IDX-R14` Each vector field may carry its own index configuration; a collection with multiple vector fields requires the multiple-vector-fields feature.

**Stories:**
- `IDX-UC01` [P1] Client creates a vector index with explicit HNSW params (IDX-R05, IDX-R06, IDX-R09)
  - Given a FloatVector field, when creating an HNSW index with M 16 and metric COSINE, then the index is accepted
  - Given M 3000, when creating the index, then it is rejected as out of range
  - Given metric_type HAMMING on a FloatVector field, when creating the index, then it is rejected
- `IDX-UC02` [P1] Client relies on AUTOINDEX for a float vector field (IDX-R01, IDX-R11)
  - Given AUTOINDEX on a FloatVector field, when the index is created, then it resolves to HNSW_SQ with the configured defaults
- `IDX-UC03` [P2] Client builds an NGRAM index on a TEXT field (IDX-R07, IDX-R10)
  - Given a TEXT field, when creating an AUTOINDEX, then it is rejected and NGRAM is required
  - Given a VarChar field, when creating an NGRAM index with ngram params, then text search works
- `IDX-UC04` [P2] Client enables scalar auto-indexing for filter fields (IDX-R08)
  - Given scalar auto-index enabled, when creating a collection with int and bool fields, then default bitmap/inverted indexes are chosen per type

## writes (WRT) - Write-path semantics: insert, upsert (full and partial/JSON-path) and delete, duplicate primary-key handling, auto-ID generation, idempotency keys and write acknowledgement.
- **InsertRequest**: collection, fields_data, idempotency_key, partition
- **UpsertRequest**: collection, fields_data, update_fields, json_paths
- **DeleteRequest**: collection, primary_keys, filter_expr, partition
- **WriteResult**: insert_count, delete_count, upserted_count, timestamp
- States WriteResult: accepted -> persisted -> acknowledged
- `WRT-R01` Insert appends rows to a collection; the server returns the number of inserted rows and a timestamp used for session consistency.
- `WRT-R02` Duplicate primary keys inside a single insert or upsert request are rejected as invalid parameters.
- `WRT-R03` Upsert inserts rows whose primary key does not exist and updates rows whose primary key already exists, keyed on the collection's primary key field.
- `WRT-R04` Partial upsert updates only the specified fields or JSON paths of existing entities; PATH_REPLACE-style operations require every primary key in the request to already exist.
- `WRT-R05` Delete removes rows matching primary keys or a filter expression within a collection/partition scope and returns the number of deleted rows.
- `WRT-R06` When the primary key field has autoID enabled, omitted primary key values are generated server-side and returned in the result.
- `WRT-R07` Insert and upsert accept an idempotency key; retried requests with the same key are deduplicated within a bounded idempotency window.
- `WRT-R08` Unknown fields in a write are accepted only when the collection has dynamic fields enabled; otherwise they are rejected or dropped per schema rules.
- `WRT-R09` Writes are routed by partition — explicit partition name, partition key hash, or the default partition — and acknowledged after persistence to the write-ahead log.
- `WRT-R10` A write to a collection that does not exist or a partition that does not exist is rejected with a parameter or not-found error.
- `WRT-R11` Field values are validated against the declared field data type and dimension before persistence; mismatched vector dimensions or scalar types are rejected.
- `WRT-R12` Struct and array fields accept nested field data that must match the declared sub-field schema; duplicate sub-field names in one row are rejected.
- `WRT-R13` Writes can be issued with a consistency level that is recorded on the result timestamp; session consistency uses the returned timestamp to bound later reads.
- `WRT-R14` Batch writes exceeding configured limits (rows per request, message size) are rejected or chunked per deployment limits rather than partially applied silently.
- `WRT-R15` Function-generated fields (embedding/BM25 function outputs) are computed from other fields during the write when declared in the schema.

**Stories:**
- `WRT-UC01` [P1] Client inserts entities with an auto-ID primary key (WRT-R01, WRT-R06)
  - Given a collection with autoID primary key, when inserting rows without the key, then server-generated IDs are returned
  - Given two rows in one request with the same PK, when inserting, then the request is rejected
- `WRT-UC02` [P1] Client upserts entities to insert-or-update by primary key (WRT-R03, WRT-R04)
  - Given an existing PK, when upserting new field values, then the entity is updated
  - Given a new PK, when upserting, then the entity is inserted
- `WRT-UC03` [P2] Client retries a write safely using an idempotency key (WRT-R07)
  - Given an insert that timed out, when retried with the same idempotency key, then the duplicate is not applied twice
- `WRT-UC04` [P2] Client deletes entities by filter or primary key (WRT-R05)
  - Given a filter matching 10 rows, when deleting, then the delete count reflects removed rows
  - Given a delete on a non-existent collection, when submitted, then it errors

## queries (QRY) - Read-path semantics: vector search, scalar query, filtering, grouping, pagination, consistency levels and guarantee timestamps over loaded data.
- **SearchRequest**: collection, anns_field, data, limit, offset, filter_expr, output_fields, consistency_level, params
- **QueryRequest**: collection, expr, output_fields, consistency_level
- **SearchResult**: ids, fields_data, scores, topks
- States QueryRequest: validated -> routed_to_shards -> executed -> paginated
- `QRY-R01` Search performs approximate nearest-neighbor lookup on a declared vector field combined with an optional scalar filter expression, returning top-k scored results.
- `QRY-R02` Query retrieves scalar field data by primary key or filter expression without vector ranking; it does not require an index on the queried field.
- `QRY-R03` Search and query require the target collection and partitions to be loaded; unloaded targets fail unless auto-load is enabled.
- `QRY-R04` Consistency levels are Strong (read up to latest timestamp), Bounded (read up to now minus a grace period, default 60s), Eventually (no freshness guarantee) and Session (read-your-writes within a client session).
- `QRY-R05` A request-level consistency level overrides the collection default unless use_default_consistency is set; an explicit guarantee timestamp can be supplied for Strong reads.
- `QRY-R06` Results support limit/offset pagination, output field selection, group-by aggregation and order-by on scalar fields.
- `QRY-R07` Search parameters (ef, radius, params map) tune the vector index per request and are validated against index capabilities.
- `QRY-R08` Scalar filter expressions combine conditions on indexed fields; fields without suitable indexes may force full scans and slower queries.
- `QRY-R09` Queries targeting specific partition names or partition-key values prune irrelevant partitions before execution.
- `QRY-R10` Function-generated fields (sparse vector, BM25) can be produced at query time from text inputs and searched alongside dense vectors.
- `QRY-R11` Search can return scores alongside fields; score output is optional and depends on the metric type of the index.
- `QRY-R12` Very large result sets can be iterated with a server-side iterator instead of a single offset/limit page.
- `QRY-R13` A collection or partition that does not exist is rejected; querying a dropped collection errors rather than returning empty results.
- `QRY-R14` Multi-vector collections allow hybrid search combining dense and sparse (or multiple) vector rankings in one request.

**Stories:**
- `QRY-UC01` [P1] Client performs a vector similarity search with a filter (QRY-R01, QRY-R03, QRY-R04)
  - Given a loaded collection with a vector index, when searching with topk 10 and a filter, then top-10 scored rows are returned
  - Given an unloaded collection, when searching, then it fails with collection not loaded
- `QRY-UC02` [P1] Client reads entities back by primary key after writing (QRY-R02, QRY-R04, QRY-R05)
  - Given a just-inserted row, when querying with Session consistency in the same session, then the row is visible
  - Given Eventually consistency, when querying immediately after insert, then the row may not be visible yet
- `QRY-UC03` [P2] Client aggregates and paginates scalar data (QRY-R06, QRY-R08)
  - Given matching rows, when querying with limit and offset, then the requested page is returned
  - Given a filter on a non-indexed field, when querying, then it executes but may be slow
- `QRY-UC04` [P2] Client runs hybrid dense+sparse search (QRY-R10, QRY-R14)
  - Given text and vector inputs, when running hybrid search, then results fuse both rankings

## partitions (PAR) - Partition lifecycle: the default partition, named partitions, partition-key mode routing, loading/unloading and partition pruning for reads and writes.
- **Partition**: name, collection, state, num_rows
- **PartitionKey**: field_name, num_partitions
- States Partition: created -> loaded -> released -> dropped
- `PAR-R01` Every collection has a default partition named "_default" that receives all writes when no partition is specified.
- `PAR-R02` Named partitions are created with unique names inside a collection; partition names follow the same length and character rules as collection names.
- `PAR-R03` Writes may target a named partition explicitly; without a partition the default partition is used.
- `PAR-R04` In partition-key mode the partition key field value is hashed to one of the collection's physical partitions; the count defaults to 16 when num_partitions is 0.
- `PAR-R05` Partition-key mode fixes the physical partition set at collection creation; data for a key always routes to the same physical partition.
- `PAR-R06` Loading a collection loads its partitions; individual partitions may be loaded or released independently for resource control.
- `PAR-R07` Search and query may restrict execution to named partitions or partition-key values, pruning partitions that cannot contain matches.
- `PAR-R08` Dropping a partition deletes all its data permanently; there is no soft-delete or trash for partition contents.
- `PAR-R09` A write or read naming a non-existent partition is rejected with a parameter or not-found error.
- `PAR-R10` Partition statistics (row count, memory) are exposed per collection and per partition for capacity planning.
- `PAR-R11` Loading state is tracked per partition; queries on a released partition fail with partition not loaded unless auto-load applies.
- `PAR-R12` Partition key fields cannot be the primary key and must be non-nullable Int64 or VarChar (see COL-R05); inserts missing the partition key value are rejected.
- `PAR-R13` Named partitions and partition-key mode can coexist in a collection; explicit partition tags route writes while the key mode manages physical layout.
- `PAR-R14` Replicas of a partition are placed across nodes by the coordinator; a partition's availability depends on its replica placement.

**Stories:**
- `PAR-UC01` [P1] Client organizes data into named partitions per tenant (PAR-R01, PAR-R02, PAR-R03)
  - Given a collection, when creating partitions tenantA and tenantB, then writes tagged with each name land in the right partition
  - Given an untagged write, when inserting, then it lands in _default
- `PAR-UC02` [P1] Client uses partition key mode for automatic tenant routing (PAR-R04, PAR-R05, PAR-R12)
  - Given a partition key field and 16 partitions, when inserting rows with different keys, then rows distribute across physical partitions by hash
  - Given a row missing the partition key value, when inserting, then it is rejected
- `PAR-UC03` [P2] Client loads only needed partitions to save memory (PAR-R06, PAR-R07, PAR-R11)
  - Given two partitions, when loading only one and searching it, then results return while the other partition is skipped
  - Given a query on a released partition, when executed, then it fails with partition not loaded
- `PAR-UC04` [P3] Client drops an obsolete partition (PAR-R08)
  - Given a partition with data, when dropping it, then all its rows are permanently deleted

## security (SEC) - RBAC model: users, roles, privileges and grants, the bootstrap root user, privilege groups and per-request authorization checks.
- **User**: name, password, role_names
- **Role**: name, privilege_group, privileges
- **PrivilegeGroup**: name, privileges
- **Grant**: role, object, privilege
- States User: created -> active -> dropped
- States Grant: granted -> revoked
- `SEC-R01` The cluster bootstraps a built-in root user whose default password is "Milvus" (configurable, max 72 chars); the root user holds all privileges.
- `SEC-R02` Privileges are named actions on object scopes (global, database, collection, partition); requests are authorized by matching role grants against the target object.
- `SEC-R03` Built-in privilege groups exist for read-only (query/search/describe privileges), read-write (adds insert/upsert/delete/index/partition/load) and admin (adds create/drop collection and user management).
- `SEC-R04` The admin role bypasses object-level checks and can perform any operation; privilege checks for other roles evaluate grant patterns with wildcard matching.
- `SEC-R05` Users are created with a password and assigned roles; dropping a user revokes its access immediately.
- `SEC-R06` Roles can be granted privileges directly or through privilege groups; privileges can be revoked individually or by dropping the role.
- `SEC-R07` Every authenticated API request carries the user identity; unauthorized requests fail with a permission-denied error before reaching coordinators.
- `SEC-R08` HTTP management endpoints require root credentials via Basic Auth; non-root users are rejected with 403 even with a valid password.
- `SEC-R09` Role and user names follow the same naming rules as collections; privilege names come from a fixed enum and unknown privileges are rejected.
- `SEC-R10` RBAC metadata is managed through rootcoord tasks and propagated to proxies so authorization decisions use the latest grants.
- `SEC-R11` Database-scoped grants restrict access to collections inside that database; the "default" database holds resources created without an explicit database.
- `SEC-R12` Privilege groups may be customized via configuration (admin privilege group list), changing which privileges the built-in admin role covers.

**Stories:**
- `SEC-UC01` [P1] Operator creates a read-only user for reporting clients (SEC-R03, SEC-R05, SEC-R07)
  - Given a role with the read-only privilege group, when assigned to a user, then the user can search and query but cannot insert
  - Given an insert by that user, when executed, then it fails with permission denied
- `SEC-UC02` [P1] Operator bootstraps access with the root user (SEC-R01, SEC-R04, SEC-R08)
  - Given the default deployment, when authenticating as root with the configured password, then all operations are permitted
  - Given a non-root user on an HTTP management endpoint, when called, then it is rejected with 403
- `SEC-UC03` [P2] Operator scopes privileges to a database (SEC-R02, SEC-R11)
  - Given a grant on database db1, when the user accesses a collection in db2, then it is denied
  - Given the same grant, when accessing a collection in db1, then it is allowed

## Non-functional
- `NF01` Search and query requests only read loaded data; unloaded collections or partitions are rejected unless auto-load is enabled.
- `NF02` Read consistency is expressed as a guarantee timestamp: Strong reads up to the latest timestamp, Bounded lags by a configurable grace period (default 60s), Eventually reads without a freshness guarantee.
- `NF03` Collection and field names are limited to 255 characters and must start with a letter or underscore.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream milvus-io/milvus at commit e98840a321c4f217515c900c3641dbad2e1b436e on branch master.
- `A02` Coverage is partial and focuses on proxy-facing API semantics (collections, indexes, DML/DQL, partitions, RBAC); coordinator internals and the C++ segcore engine are abstracted.
- `A03` Consistency semantics are described at the guarantee-timestamp level implemented by the proxy; session consistency tracking detail is summarized.

## Constraints
- **team**: Upstream open-source project; spec describes extracted upstream behavior, not a product being built
- **deadline**: na: catalog extraction, no deadline
- **budget_monthly**: na: no budget
- **infra_allowed**: ['read-only clone of the upstream repository', 'Go toolchain for schema checks']
- **infra_forbidden**: ['writing inside the upstream repository', 'committing vendored source code']

## Technical plan
- **api**: gRPC/HTTP proxy layer with language SDKs for clients
- **coordinators**: rootcoord, datacoord, querycoord and indexcoord roles for metadata, segments, queries and index builds
- **workers**: datanode for ingest/search and indexnode for index construction
- **storage**: object storage segments as source of truth plus WAL and a message stream
- **metadata**: etcd for cluster and collection metadata
- **index**: HNSW, IVF, PQ, SCANN and other vector index frameworks
- `D01` Coordinator roles plus datanode/indexnode workers
  - because: ingest, query and index build scale independently across node roles
  - rejected: monolithic single-node engine
  - accepted_loss: operational complexity of multiple coordinator processes
  - revisit_when: small deployments prefer the standalone profile
- `D02` Object storage as source of truth with WAL and message stream
  - because: durability and shared storage let any node serve any segment
  - rejected: replica-only local storage
  - accepted_loss: object storage latency on segment reads
  - revisit_when: local NVMe caching absorbs the read path
- `D03` Read consistency expressed as guarantee timestamps
  - because: NF02 offers Strong, Bounded (default 60s grace) and Eventually levels
  - rejected: single mandatory strong consistency
  - accepted_loss: bounded level permits a staleness window
  - revisit_when: regulation demands strict serializable reads
- `D04` RBAC with users, roles, privilege groups and grants
  - because: security domain separates role membership from object-level privileges
  - rejected: single admin token model
  - accepted_loss: grant management overhead
  - revisit_when: tenant-per-cluster isolation is preferred

## Data model
- **Collection**: name, description, fields, num_partitions, ttl, consistency_level, load_status
  - fields -> Field (one-to-many)
  - name -> Partition (one-to-many)
  - name -> SearchRequest (one-to-many)
  - collection -> InsertRequest (one-to-many)
  - collection -> UpsertRequest (one-to-many)
  - collection -> DeleteRequest (one-to-many)
  - collection -> QueryRequest (one-to-many)
- **Field**: name, data_type, is_primary_key, auto_id, is_partition_key, is_clustering_key, is_dynamic, nullable, default_value, index_params
  - index_params -> Index (one-to-many)
- **Database**: name
- **Index**: field_name, index_type, metric_type, params, build_state
  - field_name -> Field (many-to-one)
  - field_name -> VectorField (one-to-one)
- **VectorField**: data_type, dimension
  - field_name -> Index (many-to-one)
- **Partition**: name, collection, state, num_rows
  - collection -> Collection (many-to-one)
  - name -> InsertRequest (one-to-many)
  - name -> UpsertRequest (one-to-many)
  - name -> DeleteRequest (one-to-many)
- **PartitionKey**: field_name, num_partitions
  - field_name -> Field (many-to-one)
- **SearchRequest**: collection, anns_field, data, limit, offset, filter_expr, output_fields, consistency_level, params
  - collection -> Collection (many-to-one)
- **QueryRequest**: collection, expr, output_fields, consistency_level
  - collection -> Collection (many-to-one)
- **SearchResult**: ids, fields_data, scores, topks
- **User**: name, password, role_names
  - role_names -> Role (many-to-many)
- **Role**: name, privilege_group, privileges
  - privilege_group -> PrivilegeGroup (many-to-one)
- **PrivilegeGroup**: name, privileges
- **Grant**: role, object, privilege
  - role -> Role (many-to-one)
- **InsertRequest**: collection, fields_data, idempotency_key, partition
  - collection -> Collection (many-to-one)
  - partition -> Partition (many-to-one)
- **UpsertRequest**: collection, fields_data, update_fields, json_paths
  - collection -> Collection (many-to-one)
  - partition -> Partition (many-to-one)
- **DeleteRequest**: collection, primary_keys, filter_expr, partition
  - collection -> Collection (many-to-one)
  - partition -> Partition (many-to-one)
- **WriteResult**: insert_count, delete_count, upserted_count, timestamp

## Contracts
- Contract `write-vectors` [queue] client-sdks -> writes (WRT-R01, WRT-R02, WRT-R03, WRT-R04, WRT-R05, WRT-R06, WRT-R07, WRT-R08, WRT-R09, WRT-R10, WRT-R11, WRT-R12, WRT-R13, WRT-R14, WRT-R15)
  - idempotency: InsertRequest carries idempotency_key; upserts are naturally idempotent
  - on_failure: client retries; WAL replay recovers acknowledged writes after crash
- Contract `search-vectors` [http] client-sdks -> queries (QRY-R01, QRY-R02, QRY-R03, QRY-R04, QRY-R05, QRY-R06, QRY-R07, QRY-R08, QRY-R09, QRY-R10, QRY-R11, QRY-R12, QRY-R13, QRY-R14)
  - idempotency: ANN search is read-only at a consistency level
  - on_failure: unloaded partitions rejected unless auto-load enabled (NF01)
- Contract `manage-schema` [http] client-sdks -> collections -> indexes -> partitions (COL-R01, COL-R02, COL-R03, COL-R04, COL-R05, COL-R06, COL-R07, COL-R08, COL-R09, COL-R10, COL-R11, COL-R12, COL-R13, COL-R14, COL-R15, IDX-R01, IDX-R02, IDX-R03, IDX-R04, IDX-R05, IDX-R06, IDX-R07, IDX-R08, IDX-R09, IDX-R10, IDX-R11, IDX-R12, IDX-R13, IDX-R14, PAR-R01, PAR-R02, PAR-R03, PAR-R04, PAR-R05, PAR-R06, PAR-R07, PAR-R08, PAR-R09, PAR-R10, PAR-R11, PAR-R12, PAR-R13, PAR-R14)
  - idempotency: DDL operations are idempotent where the engine supports create-if-not-exists
  - on_failure: invalid schema rejected with field-level error
- Contract `authorize` [http] security -> collections -> writes -> queries (SEC-R01, SEC-R02, SEC-R03, SEC-R04, SEC-R05, SEC-R06, SEC-R07, SEC-R08, SEC-R09, SEC-R10, SEC-R11, SEC-R12)
  - idempotency: privilege check per request against role grants
  - on_failure: insufficient privilege rejected before execution
- Contract `persist-segments` [queue] writes -> object-storage -> message-stream (WRT-R01, WRT-R05, WRT-R08, WRT-R09, WRT-R10, WRT-R11, WRT-R12, WRT-R13, WRT-R14, WRT-R15)
  - idempotency: segment flush is idempotent by segment id
  - on_failure: WAL replay and message stream redelivery recover unflushed data

---
Gate status: OK
