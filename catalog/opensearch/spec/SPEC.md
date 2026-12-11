# Spec (generated; do not edit)

**Distributed search and analytics engine that stores documents in sharded Lucene indices, serves near-real-time queries and aggregates, and coordinates cluster state across nodes.**  (size L)

**Users:** operator: Engineer or SRE who creates indices, tunes cluster settings, monitors health and runs reindex/snapshot operations; client_app: Application that indexes, searches and deletes documents through the REST or transport APIs; admin_tool: Dashboards, Alerting or operational tooling that reads cluster health, tasks and cat APIs

**Scope:** index lifecycle: creation, shard/replica settings, open/close, blocks, aliases, mappings and dynamic mapping; document indexing: index/create/update/delete op types, optimistic concurrency via seq_no/primary_term, realtime get, refresh semantics, bulk API; search execution: query DSL composition, distributed query-then-fetch, pagination bounds, search_after, point-in-time, sorting, _source filtering, aggregations; cluster coordination: shard allocation, replica promotion, cluster health states, disk watermarks, allocation filtering, reroute, segment replication; async task tracking: task registration, results in .tasks, wait_for_completion, cancellation; ingestion: pipelines with processors and failure policies, reindex, update/delete by query

**Out of scope:** index lifecycle: creation, shard/replica settings, open/close, blocks, aliases, mappings and dynamic mapping; document indexing: index/create/update/delete op types, optimistic concurrency via seq_no/primary_term, realtime get, refresh semantics, bulk API; search execution: query DSL composition, distributed query-then-fetch, pagination bounds, search_after, point-in-time, sorting, _source filtering, aggregations; cluster coordination: shard allocation, replica promotion, cluster health states, disk watermarks, allocation filtering, reroute, segment replication; async task tracking: task registration, results in .tasks, wait_for_completion, cancellation; ingestion: pipelines with processors and failure policies, reindex, update/delete by query

## index-management (IDX) - Index lifecycle: creation with shard/replica settings, open/close state, blocks, mappings and aliases, and the fixed shard count that forces rollover or shrink for growth.
- **Index**: name, number_of_shards, number_of_replicas, state, blocks, aliases
- **IndexSettings**: refresh_interval, max_result_window, number_of_replicas, auto_expand_replicas
- **IndexMapping**: fields, dynamic, meta
- **IndexBlock**: name, kind
- **Alias**: name, index, filter, routing
- States Index: created -> open | closed
- States IndexMapping: implicit -> explicit -> blocked_by_write_block
- `IDX-R01` Creating an index requires a name and a mapping or settings payload; when index.number_of_shards is omitted it defaults to 1 and index.number_of_replicas defaults to 1.
- `IDX-R02` index.number_of_shards is immutable after creation; changing shard count requires rollover, shrink or reindex, and a single index may not exceed 1024 shards.
- `IDX-R03` index.number_of_replicas is dynamic and can be changed at runtime; index.auto_expand_replicas can grow or shrink replicas automatically between bounds when a node joins or leaves.
- `IDX-R04` An index has two states, open and closed; a closed index stays in cluster metadata but blocks all read and write operations on its shards until reopened.
- `IDX-R05` Cluster and index blocks (read, write, read_only, read_only_allow_delete, metadata, search_only) are metadata-level switches that reject matching operations before they reach shards.
- `IDX-R06` The flood-stage disk watermark marks every index on the affected node with the read_only_allow_delete block, which rejects indexing and updates but still permits deletes.
- `IDX-R07` index.refresh_interval controls how often in-memory indexed documents become searchable; the default is 1 second and -1 disables automatic refresh.
- `IDX-R08` Dynamic mapping adds new fields automatically when an unmapped field is first indexed, governed by the index.mapping.dynamic setting; strict dynamic rejects documents containing unmapped fields.
- `IDX-R09` An alias is a named pointer to one or more indices that can carry a filter and routing rules, letting queries span or partition logical names without copying data.
- `IDX-R10` The create index API accepts wait_for_active_shards to control whether the call returns before all shard copies are active, defaulting to 1.
- `IDX-R11` Deleting an index removes its shards, translog and stored documents; when wildcard patterns are used the request requires explicit acknowledgement and matching indices are deleted atomically.
- `IDX-R12` A frozen or search_only index block rejects write and indexing operations respectively while keeping the index visible for reads or search-only workloads.

**Stories:**
- `IDX-UC01` [P1] Operator creates an index with explicit shard and replica layout (IDX-R01, IDX-R02, IDX-R03, IDX-R10)
  - Given a cluster, when PUT /products is called with number_of_shards 3 and number_of_replicas 1, then the index is created with 3 primaries and 1 replica each and the call waits for active shards
  - Given an existing index, when number_of_shards is changed via settings, then the update is rejected as immutable
- `IDX-UC02` [P1] Operator freezes writes on a hot index without deleting it (IDX-R04, IDX-R05, IDX-R06)
  - Given an index exceeding the flood-stage disk watermark, when indexing is attempted, then writes are rejected but deletes still succeed via read_only_allow_delete
  - Given a closed index, when a search or index request arrives, then the request fails with index closed
- `IDX-UC03` [P2] Operator searches a logical name backed by multiple concrete indices (IDX-R09)
  - Given indices products-2024 and products-2025, when an alias products points to both with a filter, then a search on products returns merged hits restricted by the alias filter
- `IDX-UC04` [P2] Operator changes replica count live as nodes join or leave (IDX-R03, IDX-R11)
  - Given auto_expand_replicas configured, when a node leaves the cluster, then replica count is recomputed within the configured bounds

## documents (DOC) - Document indexing, versioning and deletion: index/create/update op types, optimistic concurrency with seq_no and primary_term, realtime get and refresh semantics, and bulk execution.
- **Document**: index, id, seq_no, primary_term, version, source
- **IndexRequest**: index, id, op_type, if_seq_no, if_primary_term, version_type
- **BulkRequest**: actions, refresh
- **TranslogOperation**: operation, seq_no
- States Document: indexed -> searchable_after_refresh | deleted
- States IndexRequest: received -> validated -> indexed | version_conflict | rejected
- `DOC-R01` The index API upserts a document by id; op_type=index replaces an existing document while op_type=create fails with document_already_exists if the id already exists.
- `DOC-R02` An index request without an explicit id auto-generates one; when _id is omitted the engine assigns a UUID.
- `DOC-R03` Each successful write assigns a monotonically increasing seq_no and primary_term; optimistic concurrency is enforced by sending if_seq_no and if_primary_term, and mismatches return version_conflict_engine_exception.
- `DOC-R04` version_type controls version semantics: internal derives versions from seq_no, external accepts caller-supplied versions that must be greater than the current one, and external_gte also accepts equal versions.
- `DOC-R05` Documents become searchable only after a refresh; index.refresh_interval (default 1s) refreshes automatically, and the explicit _refresh API forces a refresh synchronously.
- `DOC-R06` The realtime get API reads the translog and returns the latest version of a document by id even before it has been refreshed into searchable segments.
- `DOC-R07` Update requests merge the partial document with the stored source or run a scripted upsert; update by query applies the same operation across documents matching a query.
- `DOC-R08` Delete operations can target a single id, a list of ids, or all documents matching a query; deletes write a tombstone that is resolved at refresh time.
- `DOC-R09` The bulk API accepts newline-delimited action/source pairs, executes each action independently, and returns per-item status codes plus a top-level errors flag.
- `DOC-R10` Bulk and index requests support a refresh parameter (true, false, or wait_for) controlling whether the call refreshes affected shards before returning.
- `DOC-R11` A write to an index whose write block, read_only block or frozen state rejects the operation returns index_request_blocked_exception before any shard is touched.
- `DOC-R12` Document source is stored as the _source field and can be disabled per index via index.mapping._source settings to save storage at the cost of retrieval.

**Stories:**
- `DOC-UC01` [P1] Client indexes and retrieves documents idempotently (DOC-R01, DOC-R02, DOC-R05, DOC-R06)
  - Given a new document id, when POST /products/_doc is called, then the document is indexed and becomes searchable within the refresh interval
  - Given an existing id, when op_type=create is used, then the request fails with document_already_exists
  - Given a just-indexed unrefreshed document, when GET /products/_doc/<id> is called, then the latest version is returned from the translog
- `DOC-UC02` [P1] Client uses optimistic concurrency to avoid lost updates (DOC-R03, DOC-R04)
  - Given a document at seq_no 5, when an index request carries if_seq_no 5 and the current seq_no is 7, then the request fails with version_conflict_engine_exception
  - Given version_type external, when a supplied version is not greater than the stored version, then the write is rejected
- `DOC-UC03` [P2] Client bulk-loads a dataset and checks per-item results (DOC-R09, DOC-R10)
  - Given a bulk payload with 1000 actions, when it is submitted, then the response lists per-item status codes and errors=true when any item failed
  - Given refresh=wait_for, when the bulk request returns, then all affected shards have been refreshed
- `DOC-UC04` [P2] Operator deletes documents matching a query (DOC-R08, DOC-R11)
  - Given a delete_by_query on a filtered set, when it completes, then matching documents stop appearing in searches after refresh
  - Given a read_only index, when a delete by query is issued, then the request is rejected by the index block

## search (SRCH) - Search execution: query DSL composition, distributed query-then-fetch execution, bounded pagination with search_after and point-in-time, sorting, source filtering and aggregations.
- **SearchRequest**: index, query, from, size, sort, _source, track_total_hits
- **Query**: type, clauses
- **PIT**: id, keep_alive
- **SearchAfter**: sort_values
- **Aggregation**: name, type, field
- States SearchRequest: parsed -> routed_to_shards -> fetched -> reduced -> responded
- States PIT: created -> kept_alive -> expired_or_deleted
- `SRCH-R01` A search request routes the query to every shard copy of the target indices, executes the query phase on each shard, then fetches and scores documents only on the shards that produced top hits.
- `SRCH-R02` search.type defaults to query_then_fetch; dfs_query_then_fetch adds a distributed term-frequency collection phase for more accurate scoring at higher cost.
- `SRCH-R03` from + size pagination is bounded by index.max_result_window (default 10000); requests beyond the window are rejected.
- `SRCH-R04` track_total_hits accepts true, false or an integer threshold; by default totals are counted accurately only up to the configured threshold and reported as a lower bound beyond it.
- `SRCH-R05` search_after continues pagination from the last sort values of the previous page and requires an explicit sort; it avoids the deep-offset cost of large from values.
- `SRCH-R06` A point-in-time (PIT) is created with a mandatory keep_alive, pins the index view for consistent pagination, and expires when keep_alive elapses unless the PIT is deleted explicitly.
- `SRCH-R07` Queries compose via bool must/should/filter/must_not clauses; leaf queries include match, term, range, exists, wildcard, regexp, fuzzy and geo variants, plus script queries.
- `SRCH-R08` Sorting requires the sort field to be indexed with doc values or fielddata; unmapped_type lets a sort on a missing field be treated as a declared type instead of failing.
- `SRCH-R09` The _source parameter filters which stored fields are returned per hit, including wildcard includes/excludes, to reduce payload size without affecting matching.
- `SRCH-R10` Aggregations run per shard and are merged on the coordinating node; common types include terms, range, date_histogram, avg/sum/min/max and nested variants.
- `SRCH-R11` Filtering context clauses (bool.filter, post_filter) exclude documents without contributing to the score, while must clauses affect both matching and scoring.
- `SRCH-R12` Search hits return _id, _index, _score and the filtered _source by default; explain, version and seq_no/primary_term can be requested per hit for diagnostics and concurrency.
- `SRCH-R13` terminate_after bounds how many documents each shard collects per query phase, letting callers trade completeness for speed on large result sets.
- `SRCH-R14` A search against a closed index or an index covered by a read or metadata block is rejected with index_request_blocked or index_closed_exception.

**Stories:**
- `SRCH-UC01` [P1] Client runs a paginated keyword search across an index (SRCH-R01, SRCH-R02, SRCH-R03, SRCH-R04)
  - Given an index with documents, when a match query is issued with from 0 and size 10, then each shard returns its top hits and the coordinator merges them by score
  - Given from+size exceeding max_result_window, when the search is issued, then the request is rejected
- `SRCH-UC02` [P1] Client deep-paginates with point-in-time and search_after (SRCH-R05, SRCH-R06)
  - Given a PIT created with keep_alive 5m and an explicit sort, when search_after carries the last sort values, then the next page is consistent with the pinned view
  - Given keep_alive elapsed, when the PIT id is used again, then the request fails with search_context_missing_exception
- `SRCH-UC03` [P2] Client aggregates facet counts over filtered results (SRCH-R10, SRCH-R11)
  - Given a terms aggregation on a filterable field, when the search runs, then per-shard counts are merged into global counts without affecting hit scoring
- `SRCH-UC04` [P2] Client trims response payload with source filtering (SRCH-R09, SRCH-R12)
  - Given a query with _source includes for two fields, when hits are returned, then each hit contains only the requested stored fields plus metadata

## cluster (CLU) - Cluster topology and shard lifecycle: primary/replica allocation, cluster health computation, disk watermarks, index recovery and shard relocation controls.
- **ClusterHealth**: status, active_shards, unassigned_shards
- **Shard**: index, shard_id, role, state
- **Node**: name, roles, disk_usage
- **AllocationFilter**: attribute, include, exclude
- States Shard: initializing -> started | relocating -> started | unassigned
- States ClusterHealth: green -> yellow -> red | recovering
- `CLU-R01` Every index is split into number_of_shards primary shards; each primary may have up to number_of_replicas replica copies distributed across nodes.
- `CLU-R02` Replica shards are never primary-eligible; when a primary fails, a replica is promoted to primary and the shard recovers before the index returns to green.
- `CLU-R03` Cluster health is green when every shard of every index has an active copy, yellow when all primaries are active but at least one replica is missing, and red when at least one primary shard is unassigned.
- `CLU-R04` Shards move through initializing, relocating and started states; a relocating shard copies data to the target node and cuts over atomically.
- `CLU-R05` Disk watermarks gate allocation at 85% (low), 90% (high) and 95% (flood stage) of node disk; crossing low stops new allocations to that node and high stops shard movement away from it.
- `CLU-R06` Flood stage marks all indices on the node read_only_allow_delete and also blocks auto-release of shards, forcing an operator to free disk before writes resume.
- `CLU-R07` cluster.blocks.read_only and cluster.blocks.read_only_allow_delete apply cluster-wide and reject writes or deletes on every index without touching shard-level blocks.
- `CLU-R08` Shard allocation can be filtered per index or cluster-wide by node attributes, node names or ip ranges through cluster.routing.allocation.include/exclude/require settings.
- `CLU-R09` The cluster reroute API accepts commands (allocate_stale_primary, move, cancel) to manually assign or cancel shard relocations for recovery or maintenance.
- `CLU-R10` Segment replication uses search-only replicas that poll their primary's segments instead of translog replay, isolating read load from the indexing path.
- `CLU-R11` Recovery of a replica or relocated shard reuses the translog to replay recent operations before falling back to a full file copy when the gap is too large.
- `CLU-R12` Cluster state is published by the cluster manager and applied on every node; updates are versioned and conflicts resolve by term and version.
- `CLU-R13` Index-level shard allocation filtering (index.routing.allocation.*) overrides cluster-level settings for that index's shards.
- `CLU-R14` Unassigned shards report a reason (allocation_decision, node_left, disk watermark, throttled) in the cluster allocation explain API to aid diagnosis.

**Stories:**
- `CLU-UC01` [P1] Operator monitors cluster health during node loss (CLU-R02, CLU-R03, CLU-R11)
  - Given a node holding replica shards leaves, when the cluster detects the loss, then health degrades to yellow while primaries stay active
  - Given a node holding a primary shard leaves, when no replica exists, then health reports red and the shard is unassigned until recovery
- `CLU-UC02` [P1] Operator responds to disk pressure before the flood stage (CLU-R05, CLU-R06, CLU-R07)
  - Given a node crosses 90% disk, when shards would relocate away, then allocation honors the high watermark and keeps shards in place
  - Given a node crosses 95% disk, when an index request arrives, then it is rejected by read_only_allow_delete while deletes still work
- `CLU-UC03` [P2] Operator pins indices to node roles with allocation filtering (CLU-R08, CLU-R13, CLU-R14)
  - Given hot nodes tagged with attribute tier=hot, when an index sets index.routing.allocation.require.tier=hot, then its shards only allocate on hot nodes
  - Given an unassigned shard, when the allocation explain API is called, then it returns the reason and the decisions that were considered
- `CLU-UC04` [P3] Operator reroutes a stuck shard manually (CLU-R09)
  - Given a stale primary shard, when a reroute allocate_stale_primary command is issued, then the shard is allocated to a chosen node and recovered

## tasks (TSK) - Asynchronous task tracking: long-running operations register tasks, results persist in the .tasks system index, callers can wait or poll, and cancellable tasks expose a cancel API.
- **Task**: task_id, action, status, start_time, running_time, parent_task_id
- **TaskResult**: task_id, status, error, response
- **CancellableTask**: task_id, cancellation_requested
- States Task: created -> running -> completed | failed | cancelled
- `TSK-R01` Operations that support asynchronous execution register a task when wait_for_completion=false; the response then contains a task id instead of the final result.
- `TSK-R02` Passing wait_for_completion=true blocks the request until the task finishes and returns the task result inline, subject to a timeout parameter.
- `TSK-R03` Task results are persisted in the .tasks system index so completed and failed operations remain inspectable after the coordinating request returns.
- `TSK-R04` GET _tasks lists running and recently completed tasks and accepts filters on actions, nodes, parent_task_id and detailed flag for per-shard progress.
- `TSK-R05` A task can only be cancelled if its action implements the cancellable task contract; non-cancellable tasks reject _cancel with an error.
- `TSK-R06` Cancelling a task also cancels all of its descendant tasks spawned by batched or sliced operations.
- `TSK-R07` Task status values are created (registered, not started), running, completed, failed, killed, cancelled and timed_out; finished tasks move to the results store.
- `TSK-R08` Batched operations such as reindex with slices produce a parent task whose children run in parallel; task info exposes the parent/child hierarchy.
- `TSK-R09` Task cancellation requests go through the node tasks cancel API which routes by task id or by matching action/node/parent filters.
- `TSK-R10` A failed task stores its failure reason and partial progress in the result document; downstream operations can detect failure without re-running.
- `TSK-R11` Completed task results are cleaned by index lifecycle management of the .tasks index; they are operational data, not user documents.
- `TSK-R12` Task operations are namespaced as cluster:monitor/task/* actions, so authorization is enforced by the security layer against cluster-level privileges rather than index-level permissions.

**Stories:**
- `TSK-UC01` [P1] Client submits a long reindex without blocking (TSK-R01, TSK-R02, TSK-R08)
  - Given a reindex request with wait_for_completion=false, when it returns, then the response carries a task id that can be polled via _tasks
  - Given a sliced reindex, when the parent task is inspected, then child tasks appear with the parent_task_id linkage
- `TSK-UC02` [P1] Operator inspects and cancels a stuck task (TSK-R04, TSK-R05, TSK-R06, TSK-R09)
  - Given a running delete_by_query task, when POST _tasks/<id>/_cancel is issued, then the task and its descendants transition to cancelled
  - Given a non-cancellable task, when _cancel is issued, then the request fails with a clear error
- `TSK-UC03` [P2] Operator audits a failed operation after the client disconnected (TSK-R03, TSK-R10)
  - Given a completed failed task, when GET _tasks/<id> is called, then the stored result shows the error and partial counts

## ingestion (ING) - Ingestion pipelines, bulk-by-query operations and reindex: processor chains with failure policies, simulate endpoints, update/delete by query and cross-index document copying.
- **IngestPipeline**: id, processors, version
- **Processor**: type, params, on_failure
- **ReindexRequest**: source, dest, slices, conflicts
- **BulkByScroll**: query, slice, max_docs
- States IngestPipeline: created -> updated -> deleted
- States Processor: configured -> executed -> failed_with_policy
- `ING-R01` An ingest pipeline is an ordered chain of processors applied to documents before indexing; the default pipeline can be set cluster-wide and per-index pipelines can be attached to index requests.
- `ING-R02` Each processor may declare on_failure processors and an ignore_failure flag; failures invoke the on-failure chain or are swallowed instead of rejecting the document.
- `ING-R03` Built-in processor families cover grok, date, set, remove, rename, lowercase/uppercase, geoip, user_agent, attachment and script transformations.
- `ING-R04` The _ingest/pipeline/_simulate endpoint runs a document through a pipeline without indexing, returning the transformed document and any processor failure metadata for debugging.
- `ING-R05` Reindex copies documents from a source index or query to a destination index, optionally running a script and supporting slices for parallel execution.
- `ING-R06` Reindex conflicts follow a conflicts parameter: abort stops on version conflicts, proceed counts and skips conflicting documents.
- `ING-R07` Update-by-query and delete-by-query run as bulk-by-scroll tasks: they iterate a scroll snapshot, apply the operation per document, and report updated/deleted/failed counts.
- `ING-R08` Bulk-by-scroll operations support slices that partition the work into parallel scroll contexts coordinated as child tasks under one parent task.
- `ING-R09` A reindex or update-by-query request accepts max_docs and size to bound how many documents are processed per batch or in total.
- `ING-R10` Scripted upserts and scripted updates execute Painless scripts server-side; scripts run in a sandboxed context with access only to the document and params.
- `ING-R11` Reindexing into an index with a different mapping relies on dynamic mapping of the destination; unmapped fields may be added automatically or rejected per destination dynamic setting.
- `ING-R12` Pipeline simulation and dry-run parameters let operators preview processor output and reindex counts before committing changes.

**Stories:**
- `ING-UC01` [P1] Operator enriches incoming documents with an ingest pipeline (ING-R01, ING-R02, ING-R03, ING-R04)
  - Given a pipeline with a grok processor and a date processor, when a document is indexed through it, then fields are extracted and parsed before storage
  - Given a processor that throws on malformed input with on_failure drop, when a bad document arrives, then the document is dropped and tagged instead of failing the request
  - Given the simulate endpoint, when a sample document is posted, then the response shows each processor's output without indexing
- `ING-UC02` [P1] Operator copies an index to a new mapping via reindex (ING-R05, ING-R06, ING-R11)
  - Given source index old and dest index new, when reindex runs with slices=4, then documents are copied in parallel slices and conflicts are counted
  - Given a destination mapping without dynamic fields, when a source document has an unmapped field, then the document is rejected per destination dynamic rules
- `ING-UC03` [P2] Operator updates documents matching a query in bulk (ING-R07, ING-R08, ING-R09)
  - Given update_by_query with a scripted update on a filtered set, when it completes, then only matching documents are modified and failures are reported per document
  - Given conflicts=proceed, when a document changed during the scroll, then the conflict is skipped and counted rather than aborting the job

## Non-functional
- `NF01` Index refresh interval defaults to 1 second, bounding search visibility latency for newly indexed documents.
- `NF02` Deep pagination via from+size is bounded by index.max_result_window defaulting to 10000 to protect coordinating nodes from unbounded result windows.
- `NF03` Disk watermark thresholds (85%, 90%, 95%) throttle allocation and protect nodes from running out of disk before the flood stage.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream opensearch-project/OpenSearch at commit bcf38f36b9231b9faf51d57e12c2e9afbb5c6727 on branch main.
- `A02` Coverage focuses on server core plus the reindex module; plugins in separate repositories are out of scope.
- `A03` Security authorization is abstracted to action namespacing because the security plugin is not part of this repository.

## Constraints
- **team**: single upstream project; spec describes existing behavior
- **deadline**: na
- **budget_monthly**: na
- **infra_allowed**: ['single-node', 'multi-node cluster']
- **infra_forbidden**: ['managed-service-specific controls']

## Technical plan
- **engine**: Java on the JVM with Lucene index format and a REST/Netty HTTP layer
- **cluster**: master-eligible, data, ingest and coordinating node roles with shard routing and replication
- **storage**: translog plus segment merges; refresh interval defaulting to 1 second
- **ingest**: ingest pipelines with processor chains and per-processor on_failure handling
- **async**: task framework for reindex, bulk-by-scroll, shard allocation and index lifecycle
- **security**: fine-grained access control plugin, TLS and audit logging
- `D01` Java/Lucene engine behind a REST layer with plugin architecture
  - because: upstream builds on Lucene's proven index format; plugins extend ingest, security and analysis
  - rejected: rewriting the core in a systems language
  - accepted_loss: JVM memory footprint versus native engines
  - revisit_when: edge or embedded footprints become critical
- `D02` Translog durability with 1s refresh interval
  - because: NF01 bounds search visibility latency while translog covers crash recovery
  - rejected: fsync-per-document indexing
  - accepted_loss: up to ~1s delay before new docs are searchable
  - revisit_when: sub-second visibility becomes a hard SLA
- `D03` Disk watermarks (85/90/95%) driving shard allocation
  - because: NF03 throttles allocation and protects nodes before the flood stage
  - rejected: manual-only shard placement
  - accepted_loss: watermark events can surprise operators
  - revisit_when: storage autoscaling removes the pressure
- `D04` PIT plus search_after for deep pagination
  - because: NF02 bounds from+size by index.max_result_window (default 10000)
  - rejected: unbounded offset pagination
  - accepted_loss: clients manage PIT lifecycle
  - revisit_when: scroll-style access covers all deep-read use cases

## Data model
- **ClusterHealth**: status, active_shards, unassigned_shards
- **Shard**: index, shard_id, role, state
  - index -> Index (many-to-one)
- **Node**: name, roles, disk_usage
  - shards -> Shard (one-to-many)
- **AllocationFilter**: attribute, include, exclude
- **Document**: index, id, seq_no, primary_term, version, source
  - index -> Index (many-to-one)
- **IndexRequest**: index, id, op_type, if_seq_no, if_primary_term, version_type
  - index -> Index (many-to-one)
  - id -> Document (many-to-one)
- **BulkRequest**: actions, refresh
  - actions -> Document (many-to-many)
- **TranslogOperation**: operation, seq_no
  - seq_no -> Document (many-to-one)
- **Index**: name, number_of_shards, number_of_replicas, state, blocks, aliases
  - name -> IndexSettings (one-to-one)
  - name -> IndexMapping (one-to-one)
  - blocks -> IndexBlock (one-to-many)
  - index -> Shard (one-to-many)
  - name -> Alias (one-to-many)
- **IndexSettings**: refresh_interval, max_result_window, number_of_replicas, auto_expand_replicas
- **IndexMapping**: fields, dynamic, meta
- **IndexBlock**: name, kind
  - name -> Index (many-to-one)
- **Alias**: name, index, filter, routing
  - index -> Index (many-to-one)
- **IngestPipeline**: id, processors, version
  - processors -> Processor (one-to-many)
- **Processor**: type, params, on_failure
- **ReindexRequest**: source, dest, slices, conflicts
  - source/dest -> Index (many-to-many)
- **BulkByScroll**: query, slice, max_docs
  - index -> Index (many-to-one)
- **SearchRequest**: index, query, from, size, sort, _source, track_total_hits
  - index -> Index (many-to-many)
  - query -> Query (one-to-one)
  - pit -> PIT (many-to-one)
- **Query**: type, clauses
- **PIT**: id, keep_alive
- **SearchAfter**: sort_values
- **Aggregation**: name, type, field
- **Task**: task_id, action, status, start_time, running_time, parent_task_id
  - task_id -> TaskResult (one-to-one)
- **TaskResult**: task_id, status, error, response
- **CancellableTask**: task_id, cancellation_requested
  - task_id -> Task (many-to-one)

## Contracts
- Contract `index-documents` [http] bulk-ingesters -> documents (DOC-R01, DOC-R02, DOC-R03, DOC-R04, DOC-R05, DOC-R06, DOC-R07, DOC-R08, DOC-R09, DOC-R10, DOC-R11, DOC-R12)
  - idempotency: external versioning via if_seq_no/if_primary_term; op_type create/index/update
  - on_failure: version conflict returns 409; client retries with refreshed version
- Contract `apply-ingest-pipeline` [http] bulk-ingesters -> ingestion (ING-R01, ING-R02, ING-R03, ING-R04, ING-R05, ING-R06, ING-R07, ING-R08, ING-R09, ING-R10, ING-R11, ING-R12)
  - idempotency: pipeline processors applied in order per document
  - on_failure: processor on_failure routes to drop/tag/redirect per config
- Contract `persist-and-refresh` [queue] documents -> tasks (DOC-R01, DOC-R05, DOC-R06, DOC-R07, DOC-R08, TSK-R01, TSK-R02, TSK-R03, TSK-R04, TSK-R05, TSK-R06, TSK-R07, TSK-R08, TSK-R09, TSK-R10, TSK-R11, TSK-R12)
  - idempotency: translog seq_no dedups replayed operations
  - on_failure: translog replay recovers unrefreshed docs; refresh makes them searchable
- Contract `search-query` [http] search-clients -> search (SRCH-R01, SRCH-R02, SRCH-R03, SRCH-R04, SRCH-R05, SRCH-R06, SRCH-R07, SRCH-R08, SRCH-R09, SRCH-R10, SRCH-R11, SRCH-R12, SRCH-R13, SRCH-R14)
  - idempotency: read-only; PIT keeps point-in-time consistent across pages
  - on_failure: max_result_window breach returns error; PIT expiry requires restart
- Contract `manage-cluster` [http] admin-clients -> cluster -> index-management -> tasks (CLU-R01, CLU-R02, CLU-R03, CLU-R04, CLU-R05, CLU-R06, CLU-R07, CLU-R08, CLU-R09, CLU-R10, CLU-R11, CLU-R12, CLU-R13, CLU-R14, IDX-R01, IDX-R02, IDX-R03, IDX-R04, IDX-R05, IDX-R06, IDX-R07, IDX-R08, IDX-R09, IDX-R10, IDX-R11, IDX-R12)
  - idempotency: index settings/mappings updates are PUT-idempotent where supported
  - on_failure: invalid settings rejected; long operations tracked as cancellable tasks
- Contract `run-async-task` [job] ingestion -> tasks (ING-R09, ING-R10, ING-R11, ING-R12, TSK-R01, TSK-R02, TSK-R03, TSK-R04, TSK-R05, TSK-R06, TSK-R07, TSK-R08, TSK-R09, TSK-R10, TSK-R11, TSK-R12)
  - idempotency: reindex/bulk-by-scroll track progress as tasks with parent linkage
  - on_failure: task failure recorded in TaskResult; cancellation honored via CancellableTask

---
Gate status: OK
