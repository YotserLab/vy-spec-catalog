# Spec (generated; do not edit)

**Distributed event streaming platform that stores partitioned, replicated append-only logs and serves them through producer, consumer, group-coordination and admin protocols.**  (size L)

**Users:** producer_app: Application that publishes records to topics with optional keys, idempotence and transactions; consumer_app: Application that reads partitions through consumer groups, commits offsets and handles rebalances; admin: Operator or tooling that creates, alters, describes and deletes topics and manages ACLs and broker configs; broker: Broker node that hosts partition replicas and serves produce and fetch requests for its leaders; controller: KRaft controller node that owns the metadata quorum and makes cluster-level decisions

**Scope:** KRaft cluster membership and metadata management for topics, partitions and leadership; Partition replication, in-sync replica tracking, leader election and log end offsets; Log segment storage, indexes, retention and log compaction; Producer client behavior for batching, partitioning, acknowledgements, idempotence and retries; Consumer client behavior for fetching, offset commits, resets and isolation levels; Consumer group coordination with generations, rebalancing, static membership and offset storage; ACL authorization model with principals, resource types, operations and allow/deny semantics

**Out of scope:** Kafka Connect runtime, connectors, transformations and its REST API; Kafka Streams DSL, processors and exactly-once stream semantics; Transaction coordinator internals beyond the producer-visible commit and abort contract; SASL authentication mechanism details; only the authorization (ACL) layer is covered; ZooKeeper-based metadata mode, which the extracted KRaft implementation replaces; Quotas, delegation tokens, tiered storage, share groups and performance tuning minutiae; Shell tooling, REST proxy, UI and benchmark utilities

## metadata (META) - KRaft cluster membership, topic and partition lifecycle, leader assignment, auto-creation and per-topic configuration.
- **Topic**: name, partitions, replication_factor, configs
- **Partition**: id, leader, replicas, isr, epoch
- **Broker**: node_id, host, port, rack
- **Controller**: node_id, quorum_members
- **MetadataLog**: offset, record, epoch
- States Topic: creating -> active -> deleting -> deleted
- States Partition: leaderless -> active -> leaderless
- States Broker: started -> fenced -> shut_down
- `META-R01` Cluster nodes run as broker, controller or combined roles; controller nodes form a Raft quorum that persists all cluster metadata in an internal replicated log.
- `META-R02` Topic creation is executed by the controller, which assigns a leader broker and replica set per partition and records the change in the metadata log.
- `META-R03` Creating a topic with a replication factor greater than the number of available brokers is rejected.
- `META-R04` The default replication factor is 1 and the default partition count per topic is 1 unless broker configuration overrides them.
- `META-R05` Auto topic creation is enabled by default; producing to or requesting metadata for an unknown topic implicitly creates it using cluster defaults.
- `META-R06` Deleting a topic removes its metadata through the controller and instructs every hosting replica broker to delete the local log data.
- `META-R07` Clients learn partition leadership and replica placement only from metadata responses, which report the leader node id for each partition.
- `META-R08` Per-topic log configuration overrides broker defaults, and topic configs can be altered incrementally through the admin API without recreating the topic.
- `META-R09` The internal consumer offsets topic is auto-created with replication factor 3 by default and a partition count from offsets.topic.num.partitions.
- `META-R10` A metadata change is visible to brokers only after the controller commits it to the quorum log and brokers apply the new metadata records.
- `META-R11` Replica reassignments are controller-driven multi-step operations that add new replicas before removing old ones to avoid data loss.
- `META-R12` Requests naming a nonexistent partition or topic fail with an unknown-topic or unknown-partition error unless auto-creation applies.
- `META-R13` Topic names are case-sensitive strings; the '*' wildcard only expands inside ACL resource patterns, never as a literal topic name.
- `META-R14` A partition leader must be one of its assigned replicas; the controller never assigns leadership outside the replica set.
- `META-R15` Brokers cache cluster metadata in memory and serve metadata, produce and fetch requests from that cache without querying the controller per request.

**Stories:**
- `META-UC01` [P1] Operator creates a replicated topic ready for produce and consume (META-R02, META-R03, META-R04, META-R14)
  - Given a running cluster, when the admin creates a topic with 3 partitions and replication factor 2, then each partition has one leader and two replicas
  - Given only one broker online, when creating a topic with replication factor 3, then the request fails
- `META-UC02` [P1] Producer triggers auto-creation of a missing topic (META-R05, META-R12)
  - Given auto.create.topics.enable true, when a producer sends to an unknown topic, then the topic is created with cluster defaults and the produce succeeds
  - Given auto-create disabled, when metadata for an unknown topic is requested, then the request fails with unknown topic
- `META-UC03` [P1] Operator deletes a topic and frees broker storage (META-R06)
  - Given an existing topic, when the admin deletes it, then metadata no longer lists it and replica brokers remove the local log directories
- `META-UC04` [P2] Admin tunes a topic without recreating it (META-R08, META-R10)
  - Given a topic with default retention, when the admin alters retention.ms, then subsequent retention checks use the new value after metadata propagates
- `META-UC05` [P2] Clients discover leaders before sending data (META-R07, META-R12, META-R15)
  - Given a partition, when a client refreshes metadata, then the response names the leader broker for that partition
  - Given a metadata response naming a dead leader, when the client refreshes again, then it obtains the new leader after controller election

## replication (REPL) - Partition leadership, follower fetch replication, in-sync replica tracking, leader election and high watermark advancement.
- **PartitionReplica**: partition, broker, log_end_offset, high_watermark, leader_epoch
- **ISR**: members, leader
- **FollowerFetch**: fetch_offset, leader_epoch, max_bytes
- **FetchSession**: session_id, partitions
- States PartitionReplica: follower -> leader | out_of_sync
- States ISR: complete -> shrunk -> expanded | shrunk -> offline
- States FetchSession: open -> closed | expired
- `REPL-R01` Every partition has exactly one leader that serves all produce and consumer fetch requests; followers never serve client reads directly.
- `REPL-R02` Followers continuously fetch record batches from the leader starting at their local log end offset and append them in order.
- `REPL-R03` A follower joins the ISR when it has fetched up to the leader log end offset within replica.lag.time.max.ms, default 30000 ms.
- `REPL-R04` A follower that stops fetching or lags more than replica.lag.time.max.ms behind is shrunk out of the ISR by the leader.
- `REPL-R05` On leader failure the controller elects a new leader only among ISR members; with unclean election disabled by default a fully out-of-sync ISR leaves the partition offline.
- `REPL-R06` Unclean leader election, when enabled, may elect a non-ISR replica as a last resort and can lose acknowledged writes.
- `REPL-R07` ISR shrink and expansion is evaluated by the leader on a timer and the controller periodically retries expansion for eligible followers.
- `REPL-R08` Follower fetch requests carry the leader epoch; on epoch mismatch the follower truncates divergent records to match the authoritative leader log.
- `REPL-R09` Replica fetches are bounded by replica.fetch.max.bytes default 1048576 bytes, replica.fetch.wait.max.ms default 500 ms and replica.fetch.min.bytes default 1.
- `REPL-R10` The high watermark advances only to offsets replicated to all in-sync replicas, and consumers only read records below the high watermark.
- `REPL-R11` Each partition keeps a single ordered log per leader epoch; failover never reorders records within a partition.
- `REPL-R12` Leader-side fetch handling throttles per-replica and per-request sizes to protect the leader from follower overload.
- `REPL-R13` A broker that leaves the controller alive set loses its fetch assignments and its hosted replicas become unavailable.
- `REPL-R14` Partition reassignment adds replicas on target brokers and waits for them to catch up before removing old replicas.
- `REPL-R15` Replica fetcher threads maintain one connection per source broker and retry with backoff while the broker is unreachable.

**Stories:**
- `REPL-UC01` [P1] Follower keeps up with the leader and stays in the ISR (REPL-R02, REPL-R03, REPL-R09)
  - Given a new follower at offset 0, when it fetches from the leader, then it appends batches and is added to the ISR once caught up
  - Given fetch.max.bytes 1 MiB, when the leader has more data, then each fetch response is capped at that size
- `REPL-UC02` [P1] Consumer only sees fully replicated records (REPL-R10, REPL-R01)
  - Given records replicated to only the leader, when a consumer fetches, then it does not receive records above the high watermark
  - Given the leader fails, when a new leader is elected from the ISR, then consumers resume fetching from it after metadata refresh
- `REPL-UC03` [P1] Slow follower is removed from the ISR (REPL-R04, REPL-R05)
  - Given a follower that stops fetching for over replica.lag.time.max.ms, when the leader evaluates the ISR, then the follower is shrunk out
  - Given the leader dies while the ISR has one remaining member, when the controller elects, then that member becomes leader
- `REPL-UC04` [P2] Follower recovers after divergence (REPL-R08, REPL-R11)
  - Given a follower with records written under an old leader epoch, when it fetches and the leader reports a newer epoch, then it truncates to the leader log end offset
- `REPL-UC05` [P2] Operator rebalances partitions across brokers safely (REPL-R14)
  - Given a reassignment, when new replicas finish catching up, then old replicas are removed without losing committed data

## storage (STOR) - Append-only partition logs: record batches, segment files and indexes, retention by time and size, and background log compaction.
- **PartitionLog**: partition, segments, log_start_offset
- **LogSegment**: base_offset, size_bytes, max_timestamp, index_interval
- **RecordBatch**: base_offset, producer_id, sequence, records
- **IndexEntry**: offset, position
- **DeleteMarker**: key, offset, timestamp
- States LogSegment: active -> sealed -> deleted
- States PartitionLog: open -> deleted
- States RecordBatch: appended -> compacted -> removed
- `STOR-R01` Each partition log is an append-only sequence of record batches identified by monotonically increasing base offsets.
- `STOR-R02` Records inside a batch carry individual keys, values, headers and timestamps and the batch may be compressed per configured codec.
- `STOR-R03` The log is split into segment files that roll when they reach log.segment.bytes default 1 GiB or when log.roll.hours default 168 hours elapses.
- `STOR-R04` Each segment maintains sparse offset and time indexes built at log.index.interval.bytes default 4096 bytes to bound index size.
- `STOR-R05` A segment becomes immutable once a newer segment is active; only the active segment receives appends.
- `STOR-R06` Retention deletes whole segments older than log.retention.hours default 168 hours or exceeding log.retention.bytes default unlimited, checked every 300000 ms.
- `STOR-R07` cleanup.policy may combine delete and compact; delete drops whole segments by retention while compact keeps the latest record per key.
- `STOR-R08` Compaction rewrites segments keeping only the latest record per key and drops delete markers older than delete.retention.ms default 86400000 ms.
- `STOR-R09` The log cleaner runs in the background on a schedule and never blocks produce or fetch on the active segment.
- `STOR-R10` A single record larger than message.max.bytes default about 1 MiB is rejected, and requests above socket.request.max.bytes default 100 MiB are refused.
- `STOR-R11` On startup each log is recovered by validating segment checksums and truncating to the last valid offset.
- `STOR-R12` Deleting a topic removes all its log directories before the metadata cleanup completes.
- `STOR-R13` The log start offset advances as retention deletes segments, and consumers below it are reset per their auto.offset.reset policy.
- `STOR-R14` Time-index lookups let offset queries resolve timestamp-based offsets without scanning the whole log.
- `STOR-R15` Idempotent producer batches keep sequence numbers so the broker can deduplicate retried writes within its retained window.

**Stories:**
- `STOR-UC01` [P1] Records are appended to a partition in offset order (STOR-R01, STOR-R02, STOR-R05)
  - Given a partition, when records are produced, then each batch gets the next base offset and only the active segment grows
  - Given a sealed segment, when new records arrive, then they go to the new active segment
- `STOR-UC02` [P1] Retention bounds disk usage per partition (STOR-R03, STOR-R06, STOR-R13)
  - Given retention.hours default 168, when a segment is entirely older, then the retention check deletes it
  - Given log.retention.bytes set, when the log exceeds it, then oldest segments are deleted first
- `STOR-UC03` [P2] Compacted topic keeps only latest value per key (STOR-R07, STOR-R08, STOR-R09)
  - Given cleanup.policy compact and repeated keys, when the cleaner runs, then only the newest record per key remains
  - Given a delete marker older than delete.retention.ms, when compaction runs, then the marker and its tombstoned record are removed
- `STOR-UC04` [P2] Broker restart recovers logs safely (STOR-R11)
  - Given a crash mid-append, when the broker restarts, then it truncates the corrupt tail and resumes appending at the last valid offset
- `STOR-UC05` [P3] Timestamp-based offset lookup resolves quickly (STOR-R04, STOR-R14)
  - Given a ListOffsets request by timestamp, when the broker answers, then it uses the time index instead of scanning all records

## producer (PROD) - Producer client behavior: record batching and partitioning, acknowledgements, idempotent and transactional writes, retries and buffering.
- **ProducerRecord**: topic, partition, key, value, headers, timestamp
- **RecordBatch**: partition, base_sequence, records
- **ProducerState**: producer_id, epoch, in_flight
- **DeliveryResult**: offset, timestamp, exception
- States ProducerRecord: buffered -> sending -> acknowledged | failed | expired
- States ProducerState: active -> fenced | closed
- `PROD-R01` Records are grouped by topic-partition and batched up to batch.size default 16384 bytes before being sent.
- `PROD-R02` linger.ms default 5 waits briefly to accumulate a fuller batch, trading latency for throughput.
- `PROD-R03` Without a key the default partitioner uses sticky partitioning so consecutive records prefer the same partition within a batch window.
- `PROD-R04` With a key the partition is chosen by hashing the key, giving per-key ordering and spread across partitions.
- `PROD-R05` acks defaults to all, so the broker waits for the full ISR before acknowledging the produce request.
- `PROD-R06` Idempotence is enabled by default, assigning each producer a unique producer id and epoch plus per-partition sequence numbers for deduplication.
- `PROD-R07` Idempotent production requires max.in.flight.requests.per.connection of at most 5 so the broker can retain enough batches to dedupe retries.
- `PROD-R08` Failed sends are retried up to retries default Integer.MAX_VALUE bounded by delivery.timeout.ms default 120000 ms; expired records fail with a timeout.
- `PROD-R09` Records exceeding the broker message.max.bytes limit are rejected and the failure is reported to the producer callback.
- `PROD-R10` A transactional producer binds writes to a transactional.id; commit publishes records atomically while abort discards them.
- `PROD-R11` The producer buffer holds at most buffer.memory default 33554432 bytes; when full, send blocks up to max.block.ms before timing out.
- `PROD-R12` Metadata refresh failures retry with backoff starting at retry.backoff.ms and capped at retry.backoff.max.ms.
- `PROD-R13` send returns before broker acknowledgment; delivery outcome arrives asynchronously via callback or future.
- `PROD-R14` compression.type (default none) selects the codec applied per record batch before transmission.
- `PROD-R15` max.request.size default 1048576 bytes bounds the size of a single produce request.

**Stories:**
- `PROD-UC01` [P1] Application publishes records to a topic reliably (PROD-R01, PROD-R02, PROD-R05, PROD-R13)
  - Given records sent in quick succession, when linger.ms elapses or batch.size fills, then one produce request carries the batch
  - Given acks all, when only the leader has the record, then the send is not acknowledged until the ISR replicates it
- `PROD-UC02` [P1] Keyed records keep per-key ordering on one partition (PROD-R03, PROD-R04)
  - Given the same key produced twice, when metadata shows N partitions, then both records land on the same partition
  - Given records without keys, when sent within one batch window, then they prefer a sticky partition before spreading
- `PROD-UC03` [P1] Retried delivery does not duplicate records (PROD-R06, PROD-R07, PROD-R08)
  - Given a retried batch with the same producer id and sequence, when the broker already stored it, then the duplicate is dropped
  - Given delivery.timeout.ms exceeded, when retries remain, then the record fails with a timeout error
- `PROD-UC04` [P2] Transactional producer commits or aborts atomically (PROD-R10)
  - Given records sent inside a transaction, when commit is called, then all records become visible atomically
  - Given abort, when the transaction ends, then its records are never visible to consumers
- `PROD-UC05` [P3] Producer survives broker metadata churn (PROD-R12)
  - Given a stale metadata cache, when a produce hits an unknown leader, then the producer refreshes metadata with backoff and retries

## consumer (CONS) - Consumer client behavior: long-polling fetches, offset commits and resets, poll-time bounds and transaction isolation.
- **TopicPartition**: topic, partition
- **FetchedRecord**: offset, key, value, timestamp
- **CommittedOffset**: group, topic_partition, offset, metadata, commit_timestamp
- **ConsumerFetchOffset**: topic_partition, next_offset
- States CommittedOffset: committed -> expired -> reset
- States ConsumerFetchOffset: fetched -> committed | reset
- `CONS-R01` Consumers fetch from the partition leader using long-polling fetch requests bounded by fetch.max.wait.ms default 500 ms.
- `CONS-R02` fetch.min.bytes default 1 makes the broker answer as soon as any data exists, while larger values trade latency for throughput.
- `CONS-R03` Fetch responses are capped by fetch.max.bytes default 52428800 bytes and max.partition.fetch.bytes default 1048576 bytes per partition.
- `CONS-R04` poll returns at most max.poll.records default 500 records per call.
- `CONS-R05` Records are consumed in offset order within each partition, with no ordering guarantee across partitions.
- `CONS-R06` Committed offsets are stored per group, topic and partition; they are written explicitly or automatically every auto.commit.interval.ms default 5000 ms.
- `CONS-R07` Auto-commit is enabled by default and commits the offsets of the last returned poll, which can skip or duplicate records on rebalance or crash.
- `CONS-R08` A group member must heartbeat within session.timeout.ms default 45000 ms or it is treated as dead and a rebalance starts.
- `CONS-R09` Consumers must call poll within max.poll.interval.ms default 300000 ms; exceeding it removes the member from the group.
- `CONS-R10` auto.offset.reset default latest starts at the log end offset when no valid committed offset exists; earliest resets to the log start.
- `CONS-R11` isolation.level read_committed hides records from aborted transactions; read_uncommitted, the default, returns them.
- `CONS-R12` A committed offset below the current log start offset is invalid and the consumer applies auto.offset.reset.
- `CONS-R13` Seek and position control the fetch offset independently of committed offsets, which only track progress for the group.
- `CONS-R14` Fetch requests carry the current group generation; after a rebalance, stale-generation requests are rejected.
- `CONS-R15` Subscriptions by explicit topic list or regex pattern both resolve to a partition assignment owned by the group protocol.

**Stories:**
- `CONS-UC01` [P1] Consumer group reads a topic partition by partition (CONS-R01, CONS-R03, CONS-R04, CONS-R05)
  - Given a partition with data, when the consumer polls, then it receives records in offset order up to max.poll.records
  - Given no new data, when fetch.max.wait.ms elapses, then the fetch returns empty rather than blocking forever
- `CONS-UC02` [P1] Consumer resumes from committed offsets (CONS-R06, CONS-R07, CONS-R10)
  - Given a committed offset, when the consumer restarts, then it resumes fetching from that offset
  - Given no committed offset, when auto.offset.reset is latest, then it starts at the log end offset
- `CONS-UC03` [P1] Group member failure triggers rebalance and reassignment (CONS-R08, CONS-R09, CONS-R14)
  - Given a member that stops heartbeating past session.timeout.ms, when the coordinator detects it, then a new generation starts and partitions are reassigned
  - Given a rebalance completed, when the old member sends a fetch, then it is rejected for the stale generation
- `CONS-UC04` [P2] Consumer skips aborted transaction records (CONS-R11)
  - Given isolation.level read_committed, when a transaction aborts, then its records are never returned to the consumer
  - Given the default read_uncommitted, when aborted records exist, then they are returned
- `CONS-UC05` [P2] Retention deletes data the consumer had not read (CONS-R12, CONS-R10)
  - Given the committed offset falls below log start offset, when the consumer fetches, then it resets per auto.offset.reset instead of failing

## groups (GRP) - Consumer group coordination: generations, join and sync rebalancing, partition assignment, static membership and committed offset storage.
- **ConsumerGroup**: group_id, state, generation, members
- **GroupMember**: member_id, instance_id, assignment, session_deadline
- **OffsetCommit**: group, topic_partition, offset, metadata, commit_timestamp
- **Coordinator**: group_id, broker, epoch
- States ConsumerGroup: empty -> preparing_rebalance -> completing_rebalance -> stable -> empty | dead
- States GroupMember: joining -> syncing -> stable -> leaving | fenced
- `GRP-R01` The classic group protocol coordinates members through JoinGroup, SyncGroup, Heartbeat, LeaveGroup, OffsetCommit and OffsetFetch requests served by an elected group coordinator.
- `GRP-R02` On member join or failure the group advances to a new generation; all members must rejoin and the coordinator reassigns partitions across the new member set.
- `GRP-R03` Assignment strategies such as range, roundrobin, sticky and cooperative-sticky decide which member owns which partitions of each subscribed topic.
- `GRP-R04` Each generation has a unique id; members presenting a stale generation are fenced and their requests rejected.
- `GRP-R05` Cooperative rebalancing revokes only the partitions that move between members, avoiding the full stop-the-world pause of eager rebalancing.
- `GRP-R06` The group coordinator is elected per group on a broker, and group metadata plus committed offsets persist in the internal __consumer_offsets topic.
- `GRP-R07` Committed offsets are keyed by group, topic and partition and carry metadata and timestamp, enabling reset tooling and inspection.
- `GRP-R08` Static membership via group.instance.id lets a restarting member reclaim its previous assignment without triggering a full rebalance.
- `GRP-R09` A member that leaves cleanly sends LeaveGroup and its partitions are reassigned immediately; an unclean death waits for session.timeout.ms.
- `GRP-R10` Offset commits from a stale generation or expired session are rejected so old members cannot corrupt group state.
- `GRP-R11` The newer consumer protocol selected by group.protocol=consumer moves partition assignment to the broker while keeping group, offset and fencing semantics.
- `GRP-R12` Pending offset commits are flushed to the offsets topic on the configured commit interval and become visible after the flush completes.
- `GRP-R13` Committed offsets expire after offsets.retention.minutes default 10080 minutes once the group has no active members.
- `GRP-R14` DescribeGroups exposes each member's assignment, generation and coordinator so operators can debug rebalances.
- `GRP-R15` Group lifecycle transitions to Dead when the last member leaves and all its committed offsets have expired.

**Stories:**
- `GRP-UC01` [P1] Consumers in a group split partitions without duplication (GRP-R01, GRP-R02, GRP-R03)
  - Given two members subscribed to one topic, when they join, then the coordinator assigns every partition to exactly one member
  - Given a member joins later, when the new generation completes, then partitions are redistributed across all members
- `GRP-UC02` [P1] Committed offsets survive restarts (GRP-R06, GRP-R07, GRP-R12)
  - Given committed offsets, when all members leave and restart, then the group resumes from the last committed offsets
  - Given a commit, when the offsets topic flush completes, then other group members can fetch the new offset
- `GRP-UC03` [P1] Failed member is detected and partitions reassigned (GRP-R02, GRP-R09, GRP-R10)
  - Given a member that dies without leaving, when session.timeout.ms elapses, then a rebalance assigns its partitions to survivors
  - Given the dead member reconnects with the old generation, when it sends requests, then they are rejected as stale
- `GRP-UC04` [P2] Static member restarts without a rebalance (GRP-R08, GRP-R09)
  - Given group.instance.id set, when the member restarts within its session, then it rejoins with its previous assignment and no other member loses partitions
- `GRP-UC05` [P2] Operator inspects group state during an incident (GRP-R14, GRP-R15)
  - Given a group mid-rebalance, when DescribeGroups runs, then it shows members, generation and per-member assignments

## acl (ACL) - Authorization model: authenticated principals, typed resources, per-operation allow/deny ACLs, wildcards and super users.
- **Principal**: type, name
- **Acl**: principal, resource_type, resource_name, operation, permission_type
- **Resource**: type, name
- **AclBinding**: acl_id, resource, operation
- `ACL-R01` Every request is authorized against the principal extracted from the authenticated connection, such as a User principal or the anonymous principal.
- `ACL-R02` Resources are typed as TOPIC, GROUP, CLUSTER or TRANSACTIONAL_ID and each ACL binds one operation to one named resource.
- `ACL-R03` Operations include READ, WRITE, CREATE, DELETE, ALTER, DESCRIBE, DESCRIBE_CONFIGS, ALTER_CONFIGS, CLUSTER_ACTION, IDEMPOTENT_WRITE and delegation-token operations.
- `ACL-R04` Permission types are ALLOW and DENY, and a matching DENY overrides any matching ALLOW for the same request.
- `ACL-R05` Resource names support the wildcard '*' to match every resource of a type, and ANY matches any resource in filter and describe queries.
- `ACL-R06` A principal listed in super.users bypasses all ACL checks and retains full administrative access.
- `ACL-R07` When no authorizer is configured every request is allowed; when one is configured, requests without a matching ALLOW are denied by default.
- `ACL-R08` Producing requires WRITE on each topic, fetching requires READ, and idempotent produce additionally requires IDEMPOTENT_WRITE on the cluster resource.
- `ACL-R09` Group coordination requests are authorized against the GROUP resource and require READ for join, sync, heartbeat, leave and offset operations.
- `ACL-R10` Admin operations require their specific operation: topic creation needs CREATE, deletion needs DELETE and config changes need ALTER_CONFIGS.
- `ACL-R11` Describe requests filter results to resources the principal may see instead of failing the whole request.
- `ACL-R12` ACL changes propagate through the metadata log so every broker enforces the same authorization rules.
- `ACL-R13` Authorization failures surface to clients as topic authorization failed, group authorization failed or cluster authorization failed errors per request.
- `ACL-R14` Requests on behalf of another principal via delegation tokens are checked against both the token and the impersonated principal.
- `ACL-R15` Filtered describe results never reveal the existence of resources the principal is not authorized to see.

**Stories:**
- `ACL-UC01` [P1] Producer publishes only to authorized topics (ACL-R01, ACL-R08, ACL-R07)
  - Given WRITE allowed on topic orders, when the producer sends to orders, then the produce succeeds
  - Given no ACL for topic payments, when the producer sends to payments, then the request fails with topic authorization failed
- `ACL-UC02` [P1] Consumer joins only authorized groups (ACL-R09, ACL-R11)
  - Given READ allowed on group analytics, when the consumer joins, then join and heartbeat succeed
  - Given DescribeGroups, when the principal lacks DESCRIBE on a group, then that group is filtered out of the response
- `ACL-UC03` [P1] Admin grants wildcard access to a team (ACL-R05, ACL-R02, ACL-R12)
  - Given an ACL granting READ on resource pattern '*', when any consumer fetches any topic, then the fetch is authorized
  - Given a new ACL added on one broker, when it propagates via metadata, then all brokers enforce it
- `ACL-UC04` [P2] DENY overrides a broad ALLOW (ACL-R04)
  - Given ALLOW READ on '*' and DENY READ on topic secrets, when a consumer fetches secrets, then it is denied while other topics remain readable
- `ACL-UC05` [P2] Super user performs cluster administration (ACL-R06)
  - Given the admin principal in super.users, when it runs any admin operation, then authorization always passes

## Non-functional
- `NF01` Socket requests are capped at socket.request.max.bytes default 100 MiB and individual messages larger than message.max.bytes default about 1 MiB are rejected.
- `NF02` Producers retry failed deliveries up to Integer.MAX_VALUE attempts by default, bounded by delivery.timeout.ms default 120000 ms.
- `NF03` Consumers long-poll fetch requests for up to fetch.max.wait.ms default 500 ms while waiting for fetch.min.bytes default 1 byte of data.
- `NF04` A replica must fetch up to the leader log end offset within replica.lag.time.max.ms default 30000 ms to stay in the in-sync replica set.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream apache/kafka at commit 911dc8d2663813a59d2b47364d1807c709bedf4b on branch trunk.
- `A02` Only KRaft metadata mode is covered; ZooKeeper-based operation is out of scope.
- `A03` Coverage is partial by design; only core broker, client, replication and group-coordinator behavior was extracted.
- `A04` Producer and consumer configuration defaults cited are those of the clients module at the pinned commit.

## Constraints
- **infra_allowed**: ['self-hosted broker and controller nodes running the JVM', 'local or mounted log directories striped across disks', 'pluggable SASL and SSL listeners for authentication']
- **infra_forbidden**: ['a single-node deployment that cannot honor replication guarantees', 'ZooKeeper or any external metadata store for cluster state']

## Technical plan
- **runtime**: JVM broker and controller nodes; clients in Java plus other language SDKs
- **metadata**: KRaft quorum controller owning a replicated metadata log (no external store)
- **storage**: per-partition append-only logs striped across local or mounted disks, segmented with sparse indexes
- **replication**: leader/follower ISR model; followers fetch from leader, high watermark bounds reads
- **protocol**: binary TCP protocol with idempotent/transactional producer semantics and consumer group coordination
- **security**: SASL and SSL listeners plus ACLs bound to principals and resources
- `D01` KRaft controller quorum replaces ZooKeeper for cluster metadata
  - because: constraints.infra_forbidden bans any external metadata store; the replicated metadata log with epochs preserves fencing
  - rejected: ZooKeeper-backed controller
  - accepted_loss: controller quorum adds operational surface versus a single metadata source
  - revisit_when: mixed-version clusters still require the ZooKeeper path
- `D02` Partitioned append-only log with ISR-bounded replication
  - because: NF04 replica lag bound (replica.lag.time.max.ms) keeps the in-sync replica set well-defined; constraints require honoring replication guarantees
  - rejected: single-writer queue without replicas
  - accepted_loss: replication overhead per partition and per record
  - revisit_when: workloads are proven safe on single-node deployments
- `D03` Consumer groups coordinated broker-side with explicit committed offsets
  - because: NF03 long-poll fetch plus group rebalancing gives at-least-once consumption and horizontal scale
  - rejected: client-side-only partition assignment
  - accepted_loss: rebalances pause consumption during membership changes
  - revisit_when: exactly-once stream processing becomes a hard requirement

## Data model
- **Principal**: type, name
- **Acl**: principal, resource_type, resource_name, operation, permission_type
  - principal -> Principal (many-to-one)
  - resource_name -> Resource (many-to-one)
- **Resource**: type, name
- **AclBinding**: acl_id, resource, operation
  - acl_id -> Acl (many-to-one)
  - resource -> Resource (many-to-one)
- **TopicPartition**: topic, partition
  - topic -> Topic (many-to-one)
  - partition -> Partition (many-to-one)
- **FetchedRecord**: offset, key, value, timestamp
  - topic_partition -> TopicPartition (many-to-one)
- **CommittedOffset**: group, topic_partition, offset, metadata, commit_timestamp
  - group -> ConsumerGroup (many-to-one)
  - topic_partition -> TopicPartition (many-to-one)
- **ConsumerFetchOffset**: topic_partition, next_offset
  - topic_partition -> TopicPartition (many-to-one)
- **ConsumerGroup**: group_id, state, generation, members
  - members -> GroupMember (one-to-many)
- **GroupMember**: member_id, instance_id, assignment, session_deadline
  - member_id -> ConsumerGroup (many-to-one)
- **OffsetCommit**: group, topic_partition, offset, metadata, commit_timestamp
  - group -> ConsumerGroup (many-to-one)
  - topic_partition -> TopicPartition (many-to-one)
- **Coordinator**: group_id, broker, epoch
  - group_id -> ConsumerGroup (many-to-one)
- **Topic**: name, partitions, replication_factor, configs
  - partitions -> Partition (one-to-many)
- **Partition**: id, leader, replicas, isr, epoch
  - leader -> Broker (many-to-one)
- **Broker**: node_id, host, port, rack
- **Controller**: node_id, quorum_members
  - node_id -> Broker (one-to-one)
- **MetadataLog**: offset, record, epoch
- **ProducerRecord**: topic, partition, key, value, headers, timestamp
  - topic -> Topic (many-to-one)
- **RecordBatch**: partition, base_sequence, records, base_offset, producer_id, sequence
  - partition -> Partition (many-to-one)
  - producer_id -> ProducerState (many-to-one)
  - base_offset -> LogSegment (many-to-one)
- **ProducerState**: producer_id, epoch, in_flight
- **DeliveryResult**: offset, timestamp, exception
- **PartitionReplica**: partition, broker, log_end_offset, high_watermark, leader_epoch
  - partition -> Partition (many-to-one)
  - broker -> Broker (many-to-one)
- **ISR**: members, leader
  - members -> PartitionReplica (many-to-many)
- **FollowerFetch**: fetch_offset, leader_epoch, max_bytes
- **FetchSession**: session_id, partitions
  - partitions -> TopicPartition (many-to-many)
- **PartitionLog**: partition, segments, log_start_offset
  - partition -> Partition (one-to-one)
  - segments -> LogSegment (one-to-many)
- **LogSegment**: base_offset, size_bytes, max_timestamp, index_interval
  - base_offset -> RecordBatch (one-to-many)
- **IndexEntry**: offset, position
  - position -> LogSegment (many-to-one)
- **DeleteMarker**: key, offset, timestamp
  - offset -> PartitionLog (many-to-one)

## Contracts
- Contract `produce-records` [queue] producer -> replication -> storage (PROD-R01, PROD-R02, PROD-R03, PROD-R04, PROD-R05, PROD-R06, PROD-R07, PROD-R08)
  - idempotency: producer id + sequence dedup; idempotent and transactional producers supported
  - on_failure: producer retries with backoff until delivery.timeout.ms (default 120s), then fails the batch
- Contract `replicate-log` [queue] replication -> storage (REPL-R01, REPL-R02, REPL-R03, REPL-R04, REPL-R05, REPL-R06, REPL-R07, REPL-R08, REPL-R09, REPL-R10)
  - idempotency: followers refetch by offset; leader epoch fences stale replicas
  - on_failure: lagging follower drops from ISR; truncation and refetch restore consistency
- Contract `fetch-records` [queue] storage -> consumer (CONS-R01, CONS-R02, CONS-R03, CONS-R04, CONS-R05, CONS-R06, CONS-R07, CONS-R08, CONS-R09, CONS-R10)
  - idempotency: fetches are offset-based and replayable; commits advance the group offset
  - on_failure: consumer retries fetch; uncommitted offsets redeliver after rebalance
- Contract `commit-offsets` [queue] groups -> metadata (GRP-R01, GRP-R02, GRP-R03, GRP-R04, GRP-R05, GRP-R06, GRP-R07, GRP-R08, GRP-R09, GRP-R10)
  - idempotency: offset commits are keyed by group+topic-partition and may be compacted
  - on_failure: coordinator failover re-elects; uncommitted progress is lost and redelivered
- Contract `authorize-request` [http] acl -> producer -> consumer -> groups (ACL-R01, ACL-R02, ACL-R03, ACL-R04, ACL-R05, ACL-R06, ACL-R07, ACL-R08, ACL-R09, ACL-R10, ACL-R11, ACL-R12, ACL-R13, ACL-R14, ACL-R15)
  - idempotency: stateless check per request against principal, resource type and operation

---
Gate status: OK
