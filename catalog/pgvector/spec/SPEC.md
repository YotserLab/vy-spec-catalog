# Spec (generated; do not edit)

**PostgreSQL extension that adds vector similarity types (vector, halfvec, sparsevec, bit), distance operators and IVFFlat/HNSW approximate indexes for nearest-neighbor search inside SQL.**  (size M)

**Users:** sql_client: Application or analyst issuing SQL to store embeddings and run distance-ranked queries; db_operator: Database administrator who installs the extension, creates indexes and tunes index parameters

**Scope:** vector, halfvec, sparsevec and bit types: input formats, dimension limits, finite-element validation, typmod enforcement, casts and storage footprint; distance operators and functions (L2, inner product, cosine, L1, Hamming, Jaccard), arithmetic and comparison operators, vector aggregates; IVFFlat and HNSW approximate indexes: operator classes, build parameters, query-time knobs and iterative scans; nearest-neighbor query patterns: ORDER BY distance with LIMIT, filtered search and per-transaction parameter overrides

**Out of scope:** PostgreSQL core storage, MVCC, planner and executor internals; extension packaging and installation (Makefile, Docker, PGXS) beyond CREATE EXTENSION; embedding generation pipelines, vector databases outside PostgreSQL and client ORM behavior; quantization schemes other than binary_quantize and the resulting bit distances; Postgres version-specific vacuum and parallel index internals

## vector-types (VTY) - Vector value types (vector, halfvec, sparsevec, bit): text and array input, dimension limits, finite-element validation, typmod enforcement, casts and storage footprint.
- **Vector**: dim, elements, typmod
- **Halfvec**: dim, elements, typmod
- **Sparsevec**: total_dims, nonzero_entries, positions
- **Bit**: length_bits, value
- `VTY-R01` A vector stores single-precision float32 elements and accepts between 1 and 16,000 dimensions.
- `VTY-R02` Every vector element must be finite; input containing NaN, Infinity or -Infinity is rejected with a data exception.
- `VTY-R03` A halfvec stores half-precision float16 elements under the same 1 to 16,000 dimension bound and finite-element validation.
- `VTY-R04` A sparsevec stores only its non-zero float32 elements keyed by position, accepts up to 16,000 non-zero elements, and carries total dimensions separately.
- `VTY-R05` A declared dimension typmod such as vector(3) is enforced on input; vectors with a different dimension count are rejected rather than padded or truncated.
- `VTY-R06` binary_quantize produces a bit vector by mapping each element's sign to one bit, keeping only elements greater than zero as set.
- `VTY-R07` Vector and halfvec text input is a bracketed comma-separated list like '[1,2,3]'; sparsevec input uses '{index:value,...}/total_dims' notation.
- `VTY-R08` Array-to-vector conversions accept one-dimensional int4, float4, float8 and numeric arrays; multi-dimensional arrays, NULL elements and unsupported types are rejected.
- `VTY-R09` Casts exist between vector, halfvec and sparsevec in both directions; narrowing to halfvec loses precision because float32 becomes float16.
- `VTY-R10` Storage footprint scales linearly with size: vector uses 4*dim+8 bytes, halfvec 2*dim+8 bytes, sparsevec 8*nonzero+16 bytes.
- `VTY-R11` SQL NULL vectors are distinct from zero vectors; NULLs bypass distance functions and are never added to an index.
- `VTY-R12` Converting a vector to a float4 array and back preserves element values within float32 precision.

**Stories:**
- `VTY-UC01` [P1] Client stores an embedding as a typed vector column (VTY-R01, VTY-R02, VTY-R05, VTY-R07)
  - Given a column declared vector(3), when '[1,2,3]' is inserted, then the row stores a 3-dimensional vector
  - Given the same column, when '[1,2]' is inserted, then the insert fails with a dimension mismatch error
  - Given any vector input, when an element is NaN or infinite, then the input is rejected before storage
- `VTY-UC02` [P2] Client converts between dense, half-precision and sparse representations (VTY-R03, VTY-R04, VTY-R09)
  - Given a vector column, when vector_to_halfvec is applied, then values are stored at half precision and can be cast back to vector
  - Given a sparse embedding, when '{1:0.5,3:0.2}/100' is parsed, then only positions 1 and 3 carry non-zero values
- `VTY-UC03` [P2] Client builds a binary-quantized representation for fast distance checks (VTY-R06)
  - Given a vector with mixed positive and negative elements, when binary_quantize is applied, then each element sign becomes one bit of a bit value

## distance-operators (OPR) - Distance functions and operators (L2, inner product, cosine, L1, Hamming, Jaccard), element-wise arithmetic, comparisons and vector aggregates.
- **DistanceResult**: left, right, metric, value
- **VectorAggregate**: sum_state, count
- `OPR-R01` The '<->' operator returns Euclidean (L2) distance as float8, taking the square root of the sum of squared element differences.
- `OPR-R02` The '<#>' operator returns the negative inner product so that larger values mean more similar under ORDER BY DESC.
- `OPR-R03` The '<=>' operator returns cosine distance clamped to a [-1,1] similarity range; it yields NaN when either operand has zero norm.
- `OPR-R04` The '<+>' operator returns taxicab (L1) distance; the bit type exposes only '<~>' Hamming and '<%>' Jaccard distances.
- `OPR-R05` Every binary distance function requires equal dimensions and raises a data exception reporting both dimension counts on mismatch.
- `OPR-R06` Element-wise '+', '-' and '*' operators require equal dimensions; '||' concatenates two vectors into one of summed dimension count.
- `OPR-R07` Comparison operators order vectors lexicographically by element values, providing the default btree ordering for vector, halfvec and sparsevec.
- `OPR-R08` avg and sum aggregates work over vector and halfvec; avg of an empty set returns NULL and sum accumulates element-wise.
- `OPR-R09` Cosine similarity for retrieval is expressed as 1 minus cosine distance; inner-product similarity negates the '<#>' result.
- `OPR-R10` hamming_distance counts differing bit positions between two bit values of equal length.
- `OPR-R11` jaccard_distance returns 1 - |intersection|/|union| of set bits, and returns 1 when the two bit vectors share no set bits.
- `OPR-R12` l2_normalize divides each element by the Euclidean norm and returns the zero vector unchanged when the norm is zero.
- `OPR-R13` subvector extracts a contiguous 1-based slice; count below 1 or a start beyond the last dimension is rejected, while the start and end are clamped into range.
- `OPR-R14` vector_spherical_distance returns the angular distance acos(inner product)/pi assuming unit-norm inputs, clamping the product to [-1,1].

**Stories:**
- `OPR-UC01` [P1] Client ranks rows by distance to a query embedding (OPR-R01, OPR-R02, OPR-R03, OPR-R04, OPR-R05)
  - Given two 3-d vectors, when '<->' is applied, then the result equals the Euclidean distance between them
  - Given vectors of different dimensions, when any distance operator is applied, then the operation fails with a dimension mismatch error
  - Given a zero vector, when '<=>' is applied, then the result is NaN
- `OPR-UC02` [P2] Client aggregates embeddings per group (OPR-R08)
  - Given a GROUP BY query over embeddings, when AVG is used, then each group returns the element-wise average vector
  - Given an empty group, when AVG is used, then the result is NULL
- `OPR-UC03` [P3] Client derives normalized, sliced and quantized forms of embeddings (OPR-R12, OPR-R13, OPR-R06)
  - Given a zero vector, when l2_normalize is applied, then the zero vector is returned unchanged
  - Given subvector(v, 2, 2) on a 4-d vector, when evaluated, then a 2-element vector with elements 2 and 3 is returned

## approximate-indexes (IDX) - IVFFlat and HNSW approximate nearest-neighbor indexes: per-metric operator classes, build parameters, query-time knobs, iterative scans and filtered search.
- **IvfflatIndex**: lists, probes, centroids
- **HnswIndex**: m, ef_construction, ef_search, graph_layers
- **IndexScan**: tuples_visited, memory_used, exact
- States IvfflatIndex: built -> queried -> rebuilt
- States HnswIndex: built -> queried -> vacuumed
- `IDX-R01` Without an index every distance query computes exact distances over all matching rows; adding an approximate index changes which rows are visited and can change results.
- `IDX-R02` Each distance metric needs its own operator class, such as vector_l2_ops, vector_ip_ops, vector_cosine_ops, vector_l1_ops and the bit_hamming_ops/bit_jaccard_ops variants.
- `IDX-R03` An HNSW index builds a multi-layer graph that accepts incremental inserts, so it can be created on an empty table because there is no training step.
- `IDX-R04` HNSW build parameters are m (max connections per layer, default 16) and ef_construction (candidate list size, default 64, capped at 1000).
- `IDX-R05` The HNSW query parameter ef_search (default 40, capped at 1000) controls the candidate list size per scan; higher values improve recall at the cost of speed.
- `IDX-R06` hnsw.max_scan_tuples (default 20,000) caps tuples visited per scan and hnsw.scan_mem_multiplier (default 1) caps scan memory as a multiple of work_mem.
- `IDX-R07` hnsw.iterative_scan defaults to strict_order and supports off, relaxed_order and strict_order modes for continuing a scan after filters discard tuples.
- `IDX-R08` An IVFFlat index partitions vectors into lists via k-means trained at build time; the default lists value is 100 and the maximum is 32,768.
- `IDX-R09` Rows inserted into an existing IVFFlat index are assigned to the list whose centroid minimizes the index's distance function; centroids are not retrained on insert.
- `IDX-R10` ivfflat.probes controls how many lists each query visits; the default -1 resolves to round(sqrt(lists)) and setting probes equal to lists gives exact search.
- `IDX-R11` Indexable dimensions are lower than storage limits: vector 2,000, halfvec 4,000, bit 64,000 and sparsevec 1,000 non-zero elements.
- `IDX-R12` Filtered nearest-neighbor queries combine the vector index with a btree or other index on the filter column; partial or partitioned indexes suit selective filters.
- `IDX-R13` NULL vectors are never indexed, and zero vectors are excluded from cosine-distance indexes because their similarity is undefined.

**Stories:**
- `IDX-UC01` [P1] Operator adds approximate search to a vector column (IDX-R01, IDX-R02, IDX-R03, IDX-R08)
  - Given a table with embeddings, when CREATE INDEX ... USING hnsw is run, then ORDER BY distance LIMIT k queries use the index and return approximate neighbors
  - Given an empty table, when an HNSW index is created, then the index builds successfully without data
  - Given an IVFFlat index, when created before data is loaded, then recall suffers because centroids were trained on little data
- `IDX-UC02` [P1] Operator tunes recall versus speed per query (IDX-R04, IDX-R05, IDX-R06, IDX-R07, IDX-R10)
  - Given a running query, when SET LOCAL ivfflat.probes is raised, then more lists are scanned and recall improves within the transaction
  - Given hnsw.ef_search set to 100, when a nearest-neighbor query runs, then the scan explores a larger candidate list than the default 40
  - Given iterative scan strict_order, when a filtered query discards tuples, then the scan continues until enough matching tuples are found or scan limits hit
- `IDX-UC03` [P2] Client runs filtered nearest-neighbor search (IDX-R11, IDX-R12, IDX-R13)
  - Given a vector column over 2,000 dimensions, when an HNSW index is attempted, then index creation is rejected
  - Given a WHERE clause on a category column, when the query runs, then the planner can combine the vector index with an index on the filter column
  - Given rows with NULL embeddings, when the index is built, then those rows are skipped

## Non-functional
- `NF01` Distance functions compute exact float8 results over stored elements; approximate indexes trade recall for scan speed under configurable budgets.
- `NF02` Index builds parallelize with max_parallel_maintenance_workers (default 2) and honor maintenance_work_mem limits.
- `NF03` Index scans are bounded by hnsw.max_scan_tuples (default 20,000) and work_mem multiplied by hnsw.scan_mem_multiplier (default 1).

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream pgvector/pgvector at commit 5ffa949c3f286ec8fe3b37ec4c17dd24d2522afc on branch master.
- `A02` Behavior reflects the current 1.x line; defaults that changed in 1.0 (iterative scans, sqrt(lists) probes) are cited where relevant.
- `A03` Coverage is partial: rarely used cast combinations and per-type arithmetic edge cases are summarized rather than enumerated.

## Constraints
- na: single C extension inside the host database; no team, deadline or infra constraints apply to the extraction

## Technical plan
- **form**: PostgreSQL extension written in C
- **types**: vector, halfvec, sparsevec, bit value types with typmod dimension checks
- **operators**: distance operators (<->, <#>, <=>, <+>, etc.) and element-wise functions
- **indexes**: ivfflat and hnsw approximate nearest-neighbor indexes
- **access**: standard SQL via PostgreSQL parser and executor
- `D01` Implement as a C extension inside PostgreSQL rather than an external service
  - because: Constraints declare na infra and single-extension scope; embedding search must join with relational data in one query
  - rejected: Separate vector database — breaks transactional joins and duplicates storage
  - accepted_loss: Tied to PostgreSQL release cycles and extension ABI
  - revisit_when: PostgreSQL embedding search is superseded by native support
- `D02` Two index families (ivfflat lists-based, hnsw graph-based) with per-metric operator classes
  - because: Different recall/latency/build-cost trade-offs per IDX rules; one size cannot fit all workloads
  - rejected: Single index type — cannot serve both cheap builds and high recall
  - accepted_loss: Two code paths to maintain and tune
  - revisit_when: A third access pattern (e.g. learned indexes) matures

## Data model
- **IvfflatIndex**: lists: number, probes: number, centroids: number
- **HnswIndex**: m: number, ef_construction: number, ef_search: number, graph_layers: string
- **IndexScan**: tuples_visited: string, memory_used: number, exact: bool
- **DistanceResult**: left: string, right: string, metric: number, value: json
- **VectorAggregate**: sum_state: number, count: number
- **Vector**: dim: number, elements: number, typmod: number
- **Halfvec**: dim: number, elements: number, typmod: number
- **Sparsevec**: total_dims: number, nonzero_entries: number, positions: number
- **Bit**: length_bits: number, value: json

## Contracts
- Contract `vector_sql_api` [http] ['postgresql-clients'] -> vector-types -> distance-operators -> approximate-indexes (VTY-R01, VTY-R04, OPR-R01, OPR-R05, IDX-R01)
  - idempotency: na: SQL is declarative; writes idempotent by primary key
- Contract `index_maintenance` [job] ['approximate-indexes'] -> vector-types -> distance-operators (IDX-R03, IDX-R07, IDX-R10, IDX-R12)
  - idempotency: index build is transactional per table
  - on_failure: failed build leaves prior index usable; VACUUM/REINDEX recovers per IDX rules

---
Gate status: OK
