# Spec (generated; do not edit)

**Cloud-native distributed search engine for observability data that ingests logs and traces into immutable splits on object storage and serves root-leaf queries with ES-compatible APIs.**  (size L)

**Users:** data_producer: Application or pipeline sending logs/traces through the ingest API or message-queue sources; search_client: Analyst or service querying indexes via REST, gRPC or the Elasticsearch-compatible API; index_admin: Operator who creates indexes, templates, retention policies and doc mappings; cluster_operator: Engineer who deploys nodes, chooses services and the metastore backend, and tunes ingest/indexing/search settings

**Scope:** index lifecycle: creation, doc mapping modes and update restrictions, indexing/search settings, merge and retention policies, templates, partitioning; ingestion: REST ingest API commit modes, ingest V1/V2 services, WAL shards, queue sources and queue limits; indexing pipeline: actor chain, control-plane plans, merge pipeline, cooperative indexing and publish sequencing; splits: staged/published/deleted lifecycle, self-describing .split format, storage backends, GC grace periods and delete tasks; search: root-leaf execution, query language, sorting, aggregations, pagination and the scroll API; cluster: chitchat gossip membership, node services, metastore backends, control-plane scheduling and the janitor

**Out of scope:** the embedded React web UI behavior and Kibana-style dashboards; VRL transform language semantics beyond its position in the pipeline; Tantivy internals: segment formats, postings and codec details below the split bundle; AWS Lambda leaf-search deployment specifics; per-source connector authentication details (Kafka SASL, Pub/Sub credentials)

## indexes (IDX) - Index lifecycle and configuration: creation, doc mapping modes and update restrictions, indexing/search settings, merge and retention policies, templates and partitioning.
- **IndexConfig**: index_id, doc_mapping, indexing_settings, search_settings, retention_policy, partition_key
- **DocMapping**: mode, fields, tokenizers, timestamp_field, partition_key, doc_mapping_uid
- **IndexTemplate**: template_id, index_pattern, index_config
- **RetentionPolicy**: period, evaluation_schedule, jitter
- States IndexConfig: created -> active -> deleted
- States DocMapping: v1 -> v2 -> vN
- `IDX-R01` Creating an index registers its config in the metastore; creating an index whose ID already exists fails with an error.
- `IDX-R02` Doc mapping mode lenient ignores unmapped fields, strict rejects documents containing unmapped fields, and dynamic, the default, indexes unmapped fields per dynamic_mapping options.
- `IDX-R03` dynamic_mapping is only allowed with mode=dynamic; combining it with lenient or strict is rejected during config validation.
- `IDX-R04` A doc mapping update must keep the same timestamp_field; changing it is rejected because committed splits depend on it.
- `IDX-R05` Tokenizer updates are allowed only by adding new tokenizers; removing or renaming existing tokenizers is rejected.
- `IDX-R06` Every accepted doc mapping update assigns a fresh doc_mapping_uid so splits built under different mappings stay distinguishable.
- `IDX-R07` commit_timeout_secs (default 60) and split_num_docs_target (default 10,000,000 docs) control when the indexing pipeline publishes a split.
- `IDX-R08` Doc store settings default to compression level 8 and block size 1,000,000 bytes.
- `IDX-R09` Three merge policies exist: stable_log (default; merge_factor 10, max_merge_factor 12, maturation 48h, min_level_num_docs 100,000), limit_merge and no_merge.
- `IDX-R10` A retention policy declares a period, an evaluation schedule defaulting to hourly, and an optional jitter that spreads evaluation load across indexes.
- `IDX-R11` Index templates automatically create indexes for incoming document index IDs that match the template pattern, using a predefined index config.
- `IDX-R12` partition_key routes documents into at most max_num_partitions partitions (default 100) to spread indexing work across the cluster.
- `IDX-R13` Search settings define default_search_fields consulted when a query names no field, plus the fields eligible for sorting and aggregations.
- `IDX-R14` Deleting an index marks its config and splits for removal; physical cleanup is performed asynchronously by the janitor, not inline.

**Stories:**
- `IDX-UC01` [P1] Admin creates an index and starts ingesting documents (IDX-R01, IDX-R02, IDX-R07)
  - Given no existing index, when a valid index config is posted, then the index is registered and accepts documents
  - Given an existing index ID, when create is called again, then the request fails
  - Given mode strict, when a document contains an unmapped field, then the document is rejected
- `IDX-UC02` [P1] Admin evolves the doc mapping without breaking committed data (IDX-R04, IDX-R05, IDX-R06)
  - Given an index with timestamp_field set, when an update changes it, then the update is rejected
  - Given an update that only adds tokenizers, when applied, then it succeeds and old splits keep their original tokenizers
  - Given an accepted update, when splits are indexed afterwards, then they record the new doc_mapping_uid
- `IDX-UC03` [P2] Admin bounds storage with retention and merge policies (IDX-R09, IDX-R10)
  - Given a retention policy of 7 days evaluated daily, when the schedule fires, then splits older than the period are marked for deletion
  - Given the default stable_log merge policy, when immature splits accumulate, then the merge planner groups them toward the 10,000,000-doc target
- `IDX-UC04` [P3] Admin auto-provisions indexes from a template (IDX-R11, IDX-R12)
  - Given a template matching index IDs by pattern, when documents arrive for a new matching index, then the index is created automatically
  - Given a partition_key configured, when documents are indexed, then they are routed into at most max_num_partitions partitions

## ingest (ING) - Document ingestion: the REST ingest API with commit modes, ingest V1/V2 services, WAL-backed shards assigned by the control plane, and message-queue sources.
- **IngestRequest**: index_id, docs, commit_mode
- **Shard**: shard_id, source_id, ingester_id, state, publish_position
- **SourceConfig**: source_id, source_type, params, enabled
- States Shard: open -> unavailable | closed
- States IngestRequest: received -> validated -> queued -> committed
- `ING-R01` The ingest API accepts newline-delimited JSON documents at api/v1/<index>/ingest and returns the ingest result for the batch.
- `ING-R02` commit=auto returns once documents are queued, commit=wait_for waits until normal split rules commit them, and commit=force triggers an immediate commit and waits for it.
- `ING-R03` Ingest V2 is enabled and used by default; the legacy V1 service remains for migration and is controlled by QW_ENABLE_INGEST_V2 and QW_DISABLE_INGEST_V1.
- `ING-R04` V2 routes writes to WAL shards whose ingester is assigned by the control plane, so the receiving node may forward documents to another indexer.
- `ING-R05` V2 flushes every WAL write to the operating system before acknowledging; it does not fsync, so a host failure can lose acknowledged documents.
- `ING-R06` V2 parses and validates documents synchronously and returns schema or JSON errors in the ingest response; V1 only logged such errors.
- `ING-R07` ingest_api.max_queue_memory_usage and ingest_api.max_queue_disk_usage bound the ingest queues; exceeding them produces 429 responses that clients should retry.
- `ING-R08` ingest_api.replication_factor exists for V2 WAL replication but is documented as not yet effective.
- `ING-R09` Sources pull documents from external systems such as Kafka, Kinesis, Pulsar, SQS, Google Pub/Sub, files, stdin and void, and each source is configured per index.
- `ING-R10` Shard states are open (accepts writes), unavailable (hosting ingester down) and closed (sealed once the publish position reaches end of file).
- `ING-R11` V2 tracks per-shard indexing progress in a dedicated metastore shards table instead of index metadata checkpoints used by V1.

**Stories:**
- `ING-UC01` [P1] Client streams documents into an index through the ingest API (ING-R01, ING-R02, ING-R03)
  - Given an existing index, when JSON lines are POSTed to the ingest endpoint, then the response reports the batch result
  - Given commit=force, when the request returns, then the documents are committed in a published split
  - Given commit=auto, when the request returns, then documents may not yet appear in search results
- `ING-UC02` [P1] Client relies on acknowledged writes surviving a process crash (ING-R04, ING-R05, ING-R10, ING-R11)
  - Given a V2 ingest request, when acknowledged, then the WAL record was flushed to the OS even if the ingester is remote
  - Given an ingester failure, when its shards are inspected, then they transition to unavailable and writes are reassigned
  - Given a closed shard, when its publish position reaches the end, then the shard is eligible for cleanup
- `ING-UC03` [P2] Operator connects a message queue as an ingest source (ING-R07, ING-R09)
  - Given a Kafka source configured on an index, when messages arrive on the topic, then they are ingested like API documents
  - Given full ingest queues, when a producer keeps sending, then it receives 429 and retries

## indexing (IND) - Actor-based indexing pipeline, control-plane scheduling of indexing and merge work, commit triggering, split serialization and cooperative indexing.
- **IndexingPipeline**: actors, workbench
- **IndexingPlan**: index_uid, tasks, assignments
- **MergePlan**: candidate_splits, merge_operations
- `IND-R01` The ingest indexing pipeline is a chain of actors running Source, DocProcessor, Indexer, IndexSerializer, Packager, Uploader, Sequencer and Publisher in order.
- `IND-R02` A parallel merge pipeline with its own planner, scheduler and executor compacts splits independently of the ingest path.
- `IND-R03` The control plane emits indexing plans that assign indexing work to indexer nodes; running indexers pick up new doc mappings and settings on the next plan.
- `IND-R04` enable_cooperative_indexing lets indexer nodes share indexing workbenches to bound memory when many indexes are actively written.
- `IND-R05` IndexingResources bounds per-index heap usage, defaulting to a 2 GiB heap per indexer workbench.
- `IND-R06` Packager and Uploader persist split files to object storage before the metastore publishes the split, so a split only becomes searchable after upload completes.
- `IND-R07` The Sequencer assigns publish positions to serialized splits so split ordering within an index stays consistent.
- `IND-R08` DocProcessor applies VRL transforms and doc mapping validation before documents reach the Indexer.
- `IND-R09` Merge operations respect the configured merge policy and produce a merged split that records its parent_split_ids lineage.
- `IND-R10` The compactor service is an opt-in standalone role responsible for merge execution in dedicated deployments.

**Stories:**
- `IND-UC01` [P1] Ingested documents flow through the pipeline into published splits (IND-R01, IND-R06, IND-R07, IND-R08)
  - Given queued documents, when the pipeline runs, then they are processed, serialized, uploaded and published as a split
  - Given a document violating the doc mapping, when DocProcessor runs, then it is rejected before indexing
  - Given two concurrent pipelines, when splits publish, then each receives a distinct sequencer position
- `IND-UC02` [P1] Control plane distributes indexing load across the cluster (IND-R03, IND-R04, IND-R10)
  - Given an updated index config, when the control plane emits a new plan, then indexers apply it on their next cycle
  - Given dozens of active indexes, when cooperative indexing is enabled, then workbench memory stays bounded
  - Given a dedicated compactor node, when merge work is scheduled, then it executes merges without running ingest indexing
- `IND-UC03` [P2] Merge pipeline keeps split count bounded over time (IND-R02, IND-R09)
  - Given immature splits below split_num_docs_target, when the merge planner runs, then candidates are grouped per the merge policy
  - Given a completed merge, when the new split publishes, then it records the parent split IDs it replaced

## splits (SPL) - Split lifecycle and storage: staged/published/deleted states, the self-describing .split file format, object-storage backends, garbage collection grace periods and delete tasks.
- **Split**: split_id, index_uid, state, num_docs, time_range, parent_split_ids, delete_opstamp
- **SplitFile**: footer, hotcache, bundle_ranges, trailer
- **DeleteTask**: opstamp, query, splits_applied
- States Split: staged -> published -> marked_for_deletion -> deleted
- States DeleteTask: created -> applied_to_splits
- `SPL-R01` Every file in storage must be registered in the metastore; a split moves staged -> published -> marked_for_deletion and is physically removed only after a grace period.
- `SPL-R02` A .split file is a self-contained bundle of Tantivy index files plus Quickwit metadata, closed by a footer holding JSON bundle ranges, a hotcache section and length prefixes.
- `SPL-R03` An optional fixed-size footer trailer (magic QWFT) lets readers locate the footer from the object tail; writers keep the legacy format unless QW_ENABLE_SPLIT_FOOTER_TRAILER=true.
- `SPL-R04` Readers must accept splits both with and without the trailer; the trailer rolls out only after all readers are upgraded.
- `SPL-R05` Storage backends abstract object stores behind a common trait covering S3-compatible, Azure Blob, Google Cloud Storage, local filesystem and in-memory RAM storage.
- `SPL-R06` The janitor garbage-collects splits marked for deletion only after a grace period of 32 minutes by default, so in-flight queries can finish.
- `SPL-R07` Staged splits are garbage-collected after a 24-hour grace period to recover from failed uploads.
- `SPL-R08` A delete task targets an index with a search query and a monotonically increasing opstamp per index; splits record the last applied delete opstamp.
- `SPL-R09` Applying a delete task rewrites matching splits and stamps them with the task opstamp; splits created afterwards inherit the latest opstamp so new deletes reapply correctly.
- `SPL-R10` Retention evaluation is driven by the janitor on each state refresh using the index retention policy schedule.
- `SPL-R11` Splits carry a time range in metadata so search can prune splits outside start_timestamp/end_timestamp without opening them.

**Stories:**
- `SPL-UC01` [P1] Published splits are searchable and safely deleted later (SPL-R01, SPL-R06)
  - Given a published split, when it is marked for deletion, then it stays in storage for the grace period before physical removal
  - Given a running scroll query, when the grace period elapses, then the split is still available because deletion waits 32 minutes
- `SPL-UC02` [P1] Client deletes documents matching a query from an index (SPL-R08, SPL-R09)
  - Given a delete task with query Q, when applied to a split, then matching docs are removed and the split records the task opstamp
  - Given a split created after the task, when indexed, then its delete_opstamp already reflects the latest task
- `SPL-UC03` [P2] Operator stores splits on a chosen object-store backend (SPL-R02, SPL-R05)
  - Given an index root URI on S3, Azure, GCS, local disk or RAM, when splits publish, then files land on that backend through the storage trait
  - Given a split file, when opened, then the footer alone provides the offsets needed to read every bundled file

## search (SRC) - Distributed search: root-leaf query execution, query language and filters, sorting semantics, aggregations, pagination and the scroll API.
- **SearchRequest**: query, index_ids, start_timestamp, end_timestamp, start_offset, max_hits, sort_by, aggs
- **SearchResponse**: hits, num_hits, elapsed_time_micros
- **ScrollContext**: ulid, split_metadatas, partial_doc_cache, start_offset
- States ScrollContext: created -> paged -> expired
- `SRC-R01` Search follows a root-leaf pattern where root nodes parse the query, fan out to leaf nodes that search their assigned splits in parallel, and merge partial results at the root.
- `SRC-R02` Queries support a Lucene-like query language over fields, plus start_timestamp/end_timestamp filters in seconds that enable split-level time pruning.
- `SRC-R03` max_hits defaults to 20 and start_offset skips leading hits; each leaf returns its top start_offset+max_hits documents so the root can merge correctly.
- `SRC-R04` Multi-index search accepts comma-separated index IDs or glob patterns matching the regex ^[a-zA-Z*][a-zA-Z0-9-_.\*]{0,254}$ without consecutive asterisks.
- `SRC-R05` sort_by accepts one or two fast fields or BM25 _score; sorting is descending by default and a leading hyphen reverses it.
- `SRC-R06` Documents missing a sort field always sort after documents that have one, regardless of ascending or descending order.
- `SRC-R07` Equal-sort documents are tie-broken by GlobalDocId composed of SplitId, SegmentId and DocId in the same direction as the first sort field.
- `SRC-R08` Without sort_by, results come back in descending GlobalDocId order, effectively showing the most recently created splits first.
- `SRC-R09` Aggregation requests in the aggs parameter compute metrics over matching documents and are merged across leaves like hits.
- `SRC-R10` The scroll API returns a _scroll id encoding a ULID, start offset, page size and search_after key; contexts are replicated on up to 2 servers via rendezvous hashing.
- `SRC-R11` Scroll results are consistent with the index state at the original request because the context pins the split list, and the scroll lifetime is capped at 30 minutes without extension.
- `SRC-R12` A scroll page is served from a cached batch of partial hit addresses when available, otherwise a new leaf search runs using search_after.
- `SRC-R13` Leaf nodes cache split data on local disk to avoid re-downloading splits across queries.

**Stories:**
- `SRC-UC01` [P1] Client searches an index with a query and gets ranked hits (SRC-R01, SRC-R02, SRC-R03, SRC-R05)
  - Given an index with published splits, when a field query runs, then matching docs return ordered by score or requested sort
  - Given max_hits 20 default, when a query matches more docs, then only the top 20 are returned with num_hits reporting the total
  - Given start_timestamp and end_timestamp, when set, then only splits overlapping the range are searched
- `SRC-UC02` [P1] Client pages deep into results with the scroll API (SRC-R10, SRC-R11, SRC-R12)
  - Given a search with scroll enabled, when _scroll id is posted repeatedly, then successive pages return without re-running the full query each time
  - Given 30 minutes elapsed, when another scroll call arrives, then the context is expired and the call fails
  - Given a partial-doc cache miss, when a page is requested, then leaves run a search_after query for that page
- `SRC-UC03` [P2] Client sorts and aggregates across fast fields (SRC-R05, SRC-R06, SRC-R07, SRC-R09)
  - Given sort_by=-timestamp, when results return, then newest documents come first with missing values last
  - Given two docs equal on the sort field, when ordered, then GlobalDocId breaks the tie deterministically
  - Given an aggs request, when the query completes, then aggregation buckets are merged across all leaves

## cluster (CLU) - Cluster membership and services: chitchat gossip discovery, node roles, metastore backends, control-plane scheduling and the janitor service.
- **ClusterMember**: node_id, addr, services, state
- **MetastoreBackend**: kind, uri, connection
- **NodeService**: service_name, enabled
- States ClusterMember: joining -> active -> leaving
- `CLU-R01` Cluster membership uses the chitchat gossip protocol; nodes discover each other and their enabled services through the shared cluster state.
- `CLU-R02` A node can enable any subset of services: searcher, indexer, compactor, control-plane, metastore, metastore read replica and janitor.
- `CLU-R03` The metastore has two backends, a file-backed store for development and a PostgreSQL store for production, selected by the metastore URI.
- `CLU-R04` A metastore read replica role serves read-only gRPC metastore traffic from a PostgreSQL replica so searchers can offload reads.
- `CLU-R05` The control plane schedules indexing tasks and merge work and assigns shards and splits to nodes, making placement decisions centrally.
- `CLU-R06` The janitor periodically refreshes metastore state and runs garbage collection for expired splits, staged splits and retention policy.
- `CLU-R07` Index, split, source, template and shard metadata records share one versioned serialization scheme so older serialized forms remain readable.
- `CLU-R08` All persisted metastore resources except the node quickwit config are covered by backward-compatibility rules: new fields need serde defaults and breaking changes need a version bump.
- `CLU-R09` Service discovery is capability-based: nodes advertise enabled services and callers route requests to members advertising the needed service.
- `CLU-R10` Node configuration files declare enabled_services; when none are set, every supported service except opt-in standalone ones runs by default.
- `CLU-R11` The server exposes Prometheus metrics on /metrics and health endpoints /health/livez, /health/startupz and /health/readyz.

**Stories:**
- `CLU-UC01` [P1] Operator runs a multi-node cluster with dedicated roles (CLU-R01, CLU-R02, CLU-R09, CLU-R10)
  - Given nodes with different enabled_services, when the cluster forms, then each advertises only its roles and requests route accordingly
  - Given no enabled_services configured, when a node starts, then it runs all default services including searcher and indexer
- `CLU-UC02` [P1] Operator chooses the metastore backend for the deployment (CLU-R03, CLU-R04)
  - Given a file:// metastore URI, when the cluster runs, then index metadata is stored in the shared filesystem or object store
  - Given a postgres:// metastore URI, when the cluster runs, then metadata lives in PostgreSQL and read replicas can serve reads
- `CLU-UC03` [P2] Cluster upgrades preserve stored metadata compatibility (CLU-R07, CLU-R08)
  - Given metadata serialized by an older version, when the new binary reads it, then it deserializes through the versioned wrapper
  - Given a format change, when released, then only the newest version is written while all past versions remain readable

## Non-functional
- `NF01` Ingested documents become searchable only after a split is published, triggered by split_num_docs_target (default 10,000,000 docs) or commit_timeout_secs (default 60).
- `NF02` Acknowledged ingest V2 writes are flushed to the OS before acknowledgment but not fsync'd, bounding durability at process-crash level.
- `NF03` Deleted or staged splits remain in storage for grace periods (32 minutes and 24 hours respectively) before physical garbage collection.
- `NF04` Search leaf nodes return at most start_offset+max_hits partial hits per split so the root merge stays bounded by the requested page size.
- `NF05` Indexing workbench heap is bounded by IndexingResources heap_size, defaulting to 2 GiB per index.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream quickwit-oss/quickwit at commit 7b5f040b8a091765c2d37c38dac081d4c1e61863 on branch main.
- `A02` Coverage is partial: REST/gRPC surface behavior is extracted per domain while protobuf field-level details and UI code are summarized.
- `A03` Ingest V2 is treated as the current default; V1 differences are recorded where they change observable behavior.

## Constraints
- **team**: na: upstream open-source project (quickwit-oss/quickwit); no delivery team
- **deadline**: na: upstream open-source project; no delivery deadline
- **budget_monthly**: na: upstream open-source project; no hosting budget
- **infra_allowed**: ['object storage for splits (S3-compatible, Azure Blob, Google Cloud Storage or local filesystem)', 'PostgreSQL or file-based metastore (metastore_uri)', 'single-node or multi-node cluster of quickwit services in one binary', 'ingest sources on Kafka, Kinesis, Pulsar, SQS, Google Pub/Sub, files or stdin', 'Docker Compose or Helm chart deployment']
- **infra_forbidden**: ['relational database engines other than PostgreSQL for the metastore', 'block storage without an object-store or filesystem backend for split files']

## Technical plan
- **language**: Rust workspace of quickwit-* crates in a single binary
- **storage**: Tantivy segments bundled into immutable self-describing .split files on object storage
- **metastore**: PostgreSQL via sqlx, or file-based metastore on object storage
- **cluster**: chitchat UDP gossip for membership; gRPC control plane for scheduling
- **api**: REST + gRPC ingest/query endpoints plus an Elasticsearch-compatible API
- **ingest**: WAL shards with pluggable queue and file sources
- `D01` Run every node service (ingester, indexer, searcher, janitor, metastore client) inside one Rust binary selected by configuration.
  - because: Upstream ships a single binary hosting all services; constraints.infra_allowed budgets a single-node or multi-node cluster of that binary.
  - rejected: Separate per-service binaries per node role
  - accepted_loss: All services share one release train and resource envelope per node.
  - revisit_when: If operators need independent scaling or upgrades per service.
- `D02` Persist index data as immutable .split files on object storage and keep only metadata in the metastore.
  - because: SPL-R02 and NF03 require durable, cheap-to-GC split storage; constraints.infra_allowed mandates an object-store or filesystem backend and forbids other RDBMS engines.
  - rejected: Storing index segments inside the metastore relational database
  - accepted_loss: Object-store latency on the read path and a hard dependency on object storage.
  - revisit_when: If object storage cost or latency dominates the workload.
- `D03` Route ingest through WAL shards assigned by the control plane before documents reach the indexing pipeline.
  - because: ING-R04, ING-R10 and ING-R11 decouple ingest from indexing and give per-shard ordering via publish positions (IND-R07).
  - rejected: Synchronous direct indexing on the ingest path
  - accepted_loss: Two-phase commit complexity plus WAL storage overhead per shard.
  - revisit_when: If ingest volumes drop enough for synchronous indexing.
- `D04` Use the chitchat gossip protocol for cluster membership instead of an external consensus or coordination service.
  - because: The cluster domain only needs eventually-consistent membership and failure detection; constraints.infra_forbidden rules out extra coordination infrastructure beyond metastore and object storage.
  - rejected: etcd/ZooKeeper-backed membership
  - accepted_loss: Membership state is eventually consistent and can lag during partitions.
  - revisit_when: If deployments need strongly consistent membership for compliance reasons.

## Data model
- **ClusterMember**: node_id, addr, services, state
- **MetastoreBackend**: kind, uri, connection
- **NodeService**: service_name, enabled
- **IndexConfig**: index_id, doc_mapping, indexing_settings, search_settings, retention_policy, partition_key
  - doc_mapping -> DocMapping (one-to-one)
  - retention_policy -> RetentionPolicy (one-to-one)
  - index_config -> IndexTemplate (one-to-many)
- **DocMapping**: mode, fields, tokenizers, timestamp_field, partition_key, doc_mapping_uid
- **IndexTemplate**: template_id, index_pattern, index_config
  - index_config -> IndexConfig (many-to-one)
- **RetentionPolicy**: period, evaluation_schedule, jitter
- **IndexingPipeline**: actors, workbench
- **IndexingPlan**: index_uid, tasks, assignments
  - index_uid -> IndexConfig (many-to-one)
- **MergePlan**: candidate_splits, merge_operations
  - candidate_splits -> Split (many-to-many)
- **IngestRequest**: index_id, docs, commit_mode
  - index_id -> IndexConfig (many-to-one)
- **Shard**: shard_id, source_id, ingester_id, state, publish_position
  - source_id -> SourceConfig (many-to-one)
- **SourceConfig**: source_id, source_type, params, enabled
- **SearchRequest**: query, index_ids, start_timestamp, end_timestamp, start_offset, max_hits, sort_by, aggs
  - index_ids -> IndexConfig (many-to-many)
- **SearchResponse**: hits, num_hits, elapsed_time_micros
- **ScrollContext**: ulid, split_metadatas, partial_doc_cache, start_offset
  - split_metadatas -> Split (many-to-many)
- **Split**: split_id, index_uid, state, num_docs, time_range, parent_split_ids, delete_opstamp
  - index_uid -> IndexConfig (many-to-one)
  - parent_split_ids -> Split (many-to-many)
- **SplitFile**: footer, hotcache, bundle_ranges, trailer
  - split -> Split (one-to-one)
- **DeleteTask**: opstamp, query, splits_applied
  - splits_applied -> Split (many-to-many)

## Contracts
- Contract `ingest-rest` [http] Data producer -> ingest (ING-R01, ING-R02, ING-R06)
  - idempotency: NDJSON batches are re-parseable; commit modes control durability (ING-R02)
- Contract `ingest-wal-handoff` [queue] ingest -> indexing (ING-R04, ING-R05, ING-R10, ING-R11, IND-R01)
  - idempotency: WAL writes flush to OS before ack; publish positions order splits per shard (ING-R05, IND-R07)
  - on_failure: Unavailable shards are reassigned by the control plane; unflushed WAL entries are replayed (ING-R10)
- Contract `split-publish` [event] indexing -> splits (IND-R06, IND-R07, SPL-R01)
  - idempotency: Sequencer assigns publish positions so split ordering stays consistent (IND-R07)
  - on_failure: Failed publishes retry; staged splits are GC'd after a 24h grace period (SPL-R07)
- Contract `split-storage` [http] splits -> Object storage (SPL-R02, SPL-R05, SPL-R07)
  - idempotency: Split files are immutable once staged; staged uploads are idempotent by split id (SPL-R02)
- Contract `metastore-access` [http] Metastore backend -> indexes -> ingest -> indexing -> splits -> search (IDX-R01, ING-R11, SPL-R01, SPL-R08)
  - idempotency: Metastore writes are transactional per index/shard operation (IDX-R01, ING-R11)
- Contract `search-fanout` [http] search -> cluster (SRC-R01, SRC-R02, SRC-R03, SRC-R10, SRC-R11)
  - idempotency: Queries are read-only; leaf results merge deterministically by sort key (SRC-R05, SRC-R07)
- Contract `queue-sources` [queue] ['Kafka', 'Amazon Kinesis', 'Apache Pulsar', 'Amazon SQS', 'Google Pub/Sub'] -> ingest (ING-R09, ING-R10)
  - idempotency: Each source tracks offsets/checkpoints independently per ING-R09
  - on_failure: Source connectors retry with backoff; shard state machine isolates unhealthy ingesters (ING-R10)

---
Gate status: OK
