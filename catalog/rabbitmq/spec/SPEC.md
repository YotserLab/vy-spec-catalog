# Spec (generated; do not edit)

**Multi-protocol AMQP broker where publishers send to exchanges, bindings route to queues, and consumers acknowledge with policies for TTL, dead-lettering, overflow and replication.**  (size L)

**Users:** client: AMQP 0-9-1 client application that declares topology, publishes messages and consumes with acknowledgements; operator: Broker administrator who manages users, virtual hosts, permissions and policies through CLI or management tools; administrator: User carrying the administrator tag who bypasses per-vhost permission checks

**Scope:** connections and channels: multiplexed protocol sessions, per-channel error domains and connection limits; access control: users, tags, virtual hosts and configure/write/read/topic permissions; exchanges and bindings: direct, fanout, topic and headers routing with the default exchange; queues: classic, quorum and stream types, declare equivalence, durability, exclusive and auto-delete; messages: publish routing, mandatory returns, publisher confirms, consumer acknowledgements, dead-lettering, TTL and length limits; policies and parameters: pattern-matched queue/exchange settings with merge strategies; cluster: Erlang node membership and Raft replication for quorum queues and streams

**Out of scope:** MQTT, STOMP and WebSocket protocol adapters and their protocol-specific features; management plugin HTTP API and UI internals; federation, shovel and other plugin behaviors beyond core routing; external auth backends (LDAP, OAuth2, HTTP) beyond the permission model they feed; AMQP 1.0 session/link details; the spec targets AMQP 0-9-1 semantics

## access (ACC) - Virtual-host-scoped multi-tenancy with users carrying tags and per-vhost configure/write/read/topic permission regexes enforced on every AMQP operation.
- **User**: username, password_hash, tags, authz_backends
- **VirtualHost**: name, default_permissions
- **Permission**: vhost, user, configure, write, read
- **TopicPermission**: vhost, user, exchange, write_pattern, read_pattern
- States User: active -> disabled | deleted
- States VirtualHost: active -> deleted
- States Permission: active -> updated -> cleared
- `ACC-R01` Every connection authenticates a user against a virtual host; all topology objects the user touches must live in that vhost.
- `ACC-R02` A user may carry tags such as administrator, management, policymaker, monitoring and impersonator; the administrator tag bypasses configure/write/read checks.
- `ACC-R03` Per-vhost permissions are three regex lists: configure (declare/delete topology), write (publish) and read (consume); a resource name must match the corresponding pattern.
- `ACC-R04` Topic permissions further restrict publish and consume per exchange with separate write and read topic patterns evaluated on the routing key.
- `ACC-R05` An operation on a resource outside the user's permission patterns fails with an access-refused channel error.
- `ACC-R06` Passwords are stored hashed by the internal auth backend; credential validation rules (minimum length, regexp) are enforced when set.
- `ACC-R07` The default virtual host "/" exists on a fresh node and grants new users full permissions on it by default.
- `ACC-R08` Deleting a virtual host removes all of its exchanges, queues, bindings, users' permissions and policies.
- `ACC-R09` A user authenticating with the impersonator tag may assert a different user_id on connections and messages; other users are refused when the claimed id differs.
- `ACC-R10` Authentication can be delegated to configured auth backends; a user record refreshes tags from the backends so a revoked tag stops applying.
- `ACC-R11` Clearing a user's permissions on a vhost removes all configure/write/read grants; there is no partial clear per pattern.
- `ACC-R12` Connection and channel limits (frame size, heartbeat, max channels) are negotiated per connection and enforced independently of permissions.

**Stories:**
- `ACC-UC01` [P1] Operator creates a vhost and a restricted user for a tenant application (ACC-R01, ACC-R03)
  - Given a user with write permission only on 'orders.*', when it publishes to 'billing.*', then the publish is refused
  - Given the same user, when it declares a queue in the vhost, then the declare is refused without configure permission
- `ACC-UC02` [P1] Administrator manages the broker without per-vhost grants (ACC-R02)
  - Given a user tagged administrator, when it performs any configure/write/read operation, then the permission checks are bypassed
- `ACC-UC03` [P2] Tenant removes all access by clearing permissions (ACC-R11)
  - Given a user with permissions on vhost V, when the operator clears them, then every subsequent operation on V is refused

## exchanges (EXC) - Typed exchanges route published messages to bound queues by routing key (direct, fanout, topic) or header matching, plus the default exchange that binds every queue by name.
- **Exchange**: name, type, durable, auto_delete, arguments
- **Binding**: source_exchange, destination_queue_or_exchange, routing_key, arguments
- **Message**: routing_key, headers, body, delivery_mode, mandatory
- States Exchange: active -> deleted
- States Binding: active -> deleted
- `EXC-R01` An exchange has a type (direct, fanout, topic, headers or a plugin-provided type), a name and durability; redeclaring with different attributes fails with a precondition error.
- `EXC-R02` A direct exchange routes a message only to queues bound with the exact routing key.
- `EXC-R03` A fanout exchange ignores the routing key and routes every message to all bound queues.
- `EXC-R04` A topic exchange routes by dot-separated words where '*' matches one word and '#' matches zero or more trailing words.
- `EXC-R05` A headers exchange routes by matching all (or any, per argument) message headers against the binding arguments; the routing key is ignored.
- `EXC-R06` The default exchange (empty name, type direct) implicitly binds every queue by its name, so publishing with routing key equal to the queue name delivers directly to it.
- `EXC-R07` Exchange-to-exchange bindings are supported, letting routed messages chain through multiple exchanges before reaching queues.
- `EXC-R08` Each vhost ships built-in exchanges (amq.direct, amq.fanout, amq.topic, amq.headers) that cannot be deleted.
- `EXC-R09` Publishing to an exchange with no matching bindings is not an error; the message is dropped unless the mandatory flag requests a basic.return.
- `EXC-R10` Exchange and queue names are scoped binaries limited by frame size; redeclare of an auto-delete exchange recreates it while in use.

**Stories:**
- `EXC-UC01` [P1] Publisher sends an order event routed by topic to interested services (EXC-R04, EXC-R09)
  - Given a topic exchange with bindings 'orders.*' and 'orders.eu.#', when a message is published with routing key 'orders.eu.created', then both bound queues receive it
  - Given no matching binding, when the publisher sets mandatory, then the broker returns the message unroutable
- `EXC-UC02` [P1] Service consumes every event via a fanout exchange (EXC-R03)
  - Given a fanout exchange bound to two queues, when any message is published, then both queues receive a copy regardless of routing key
- `EXC-UC03` [P2] Workload sharding via consistent-hash exchange plugin type (EXC-R01)
  - Given an exchange of a plugin type with its arguments, when a message is published, then the plugin routing function selects the bound queues per its algorithm

## queues (QUE) - Three queue implementations with different durability and replication trade-offs, strict redeclare equivalence, and policies that tune length, TTL and dead-lettering.
- **Queue**: name, type, durable, exclusive, auto_delete, arguments, policy, state
- **Policy**: name, pattern, apply_to, definition, priority
- States Queue: declared -> running -> deleted
- `QUE-R01` A queue is declared with a name, durability, exclusivity, auto-delete flag, arguments and an optional x-queue-type selecting classic (default), quorum or stream.
- `QUE-R02` Redeclaring an existing queue must match its durable, exclusive, auto-delete, type and arguments; any mismatch fails with a precondition error.
- `QUE-R03` Quorum queues must be durable, non-exclusive and non-auto-delete; they replicate via Raft across cluster nodes with a configurable replica count.
- `QUE-R04` Stream queues are append-only replicated logs; consumers read by offset and the queue cannot be declared exclusive, auto-delete or non-durable.
- `QUE-R05` Classic queues live on a single node; they can be mirrored historically but modern deployments rely on quorum queues for replication.
- `QUE-R06` An exclusive queue is bound to the declaring connection and is deleted when that connection closes.
- `QUE-R07` An auto-delete queue is deleted once its last consumer cancels.
- `QUE-R08` A policy is a pattern-matched definition applied to queues (and optionally exchanges); multiple matching policies merge by priority and per-key merge strategy.
- `QUE-R09` Operator policies match all objects and cannot be overridden by regular policies on the keys they set.
- `QUE-R10` Queue arguments and policy keys include x-max-length, x-max-length-bytes, x-message-ttl, x-expires, x-overflow, x-dead-letter-exchange, x-dead-letter-routing-key and x-delivery-limit.
- `QUE-R11` A non-durable queue loses all messages when the node restarts or the queue is deleted; durable queues survive broker restart.
- `QUE-R12` Deleting or purging a queue removes its messages and bindings; quorum and stream deletions propagate through the cluster.

**Stories:**
- `QUE-UC01` [P1] Service declares a quorum queue for replicated work distribution (QUE-R01, QUE-R03)
  - Given a cluster, when a durable quorum queue is declared, then it is replicated to the configured number of nodes
  - Given a redeclare with a different x-queue-type, when the same name is declared, then a precondition error is returned
- `QUE-UC02` [P1] Operator applies a policy capping queue length with dead-lettering (QUE-R08, QUE-R10)
  - Given a policy matching 'orders.*' with max-length 10000 and a dead-letter exchange, when a matching queue is declared, then the effective arguments include both settings
- `QUE-UC03` [P2] Temporary per-connection queue for request-reply (QUE-R06)
  - Given an exclusive auto-delete queue declared on a connection, when the connection closes, then the queue is deleted

## messages (MSG) - End-to-end message path from publish through exchange routing to queue storage and consumer acknowledgement, including dead-lettering, TTL expiry and overflow policies.
- **Message**: routing_key, headers, body, delivery_mode, mandatory, persistent, timestamp
- **Delivery**: delivery_tag, consumer, requeue_count
- **DeadLetter**: source_queue, dead_letter_exchange, dead_letter_routing_key, reason
- States Message: routed -> queued -> delivered -> acked | dead_lettered | expired | dropped
- `MSG-R01` A message is persisted only when it is published with delivery_mode 2 (persistent) to a durable queue; otherwise it lives in memory only.
- `MSG-R02` Enabling publisher confirms makes the broker acknowledge each published message once it is accepted by all target queues; the confirm carries the publish sequence number.
- `MSG-R03` Publishing with the mandatory flag returns unroutable messages to the publisher via basic.return instead of silently dropping them.
- `MSG-R04` A consumer acknowledges deliveries with ack (single or multiple); nack or reject with requeue returns the message to the queue, without requeue sends it to dead-lettering when configured.
- `MSG-R05` Unacknowledged deliveries are requeued when the consumer's channel closes; the consumer timeout returns stuck deliveries after a configured inactivity period.
- `MSG-R06` Per-message TTL expires a message after its TTL; per-queue message TTL applies to all messages lacking an earlier per-message expiry.
- `MSG-R07` When a queue exceeds x-max-length or x-max-length-bytes, the oldest message is dropped by default or publishing is rejected when overflow is reject-publish.
- `MSG-R08` Dead-lettering moves a message to the configured dead-letter exchange when it is rejected without requeue, expires by TTL, or overflows a max-length queue; the dead-letter routing key defaults to the original routing key.
- `MSG-R09` Dead-letter cycles are detected by tracking the dead-lettered exchange/queue pair and the message is dropped instead of looping forever.
- `MSG-R10` Quorum queues use x-delivery-limit to cap redeliveries; exceeding it dead-letters or drops the message depending on overflow strategy.
- `MSG-R11` A message rejected with requeue=true after its delivery limit is still redelivered; delivery limits apply only to quorum queues.
- `MSG-R12` Streams deliver messages by explicit offset; consumers track their position and can re-read from an earlier offset within retention.

**Stories:**
- `MSG-UC01` [P1] Consumer processes messages with manual acknowledgement and requeue on failure (MSG-R04, MSG-R05)
  - Given a delivered message, when the consumer nacks with requeue, then it returns to the queue for redelivery
  - Given a channel that closes with unacked deliveries, when the broker cleans up, then those messages become ready again
- `MSG-UC02` [P1] Failed orders land in a dead-letter queue for inspection (MSG-R08, MSG-R09)
  - Given a queue with a dead-letter exchange, when a message is rejected without requeue, then it is republished to the dead-letter exchange with reason headers
  - Given a message that already dead-lettered once through the same exchange, when it would cycle, then it is dropped
- `MSG-UC03` [P2] Publisher confirms orders are durably stored before acknowledging (MSG-R01, MSG-R02)
  - Given publisher confirms enabled, when a persistent message is published to a durable quorum queue, then the confirm arrives after the quorum accepts it

## cluster (CLU) - RabbitMQ nodes form an Erlang cluster sharing metadata; quorum queues and streams replicate data via Raft while classic queues remain node-local.
- **Node**: name, cluster, role, partitions
- **QuorumQueueReplica**: queue, node, role
- **StreamPartition**: stream, node, offset
- States Node: running -> partitioned -> stopped
- States QuorumQueueReplica: follower -> leader | candidate
- `CLU-R01` Nodes join a cluster via Erlang distribution; all nodes must share the same cookie and compatible versions for cluster features to work.
- `CLU-R02` Queue, exchange, binding, user and policy metadata is replicated cluster-wide through the metadata store so every node sees the same topology.
- `CLU-R03` A quorum queue places replicas on distinct cluster nodes; the replica count is set at declaration or via policy and defaults to cluster size within limits.
- `CLU-R04` Each quorum queue elects a Raft leader; publishes and consumes go through the leader and followers replicate the log.
- `CLU-R05` When a quorum queue leader fails, a new leader is elected and consumers resume from the replicated log without message loss for acknowledged messages.
- `CLU-R06` Stream queues are partitioned append-only logs replicated via the stream coordinator; consumers track offsets per partition.
- `CLU-R07` Classic queues are not replicated; if their node fails, the queue and its messages are unavailable until the node returns.
- `CLU-R08` Network partitions cause quorum queues to lose quorum and reject or delay writes until a majority is reachable; classic queues keep serving on their node.
- `CLU-R09` A node can be drained to move its quorum queue leaders and classic queue contents off before shutdown; drain marks the node so the cluster stops routing new work to it.
- `CLU-R10` Mixed-version clusters are supported during upgrades with feature flags gating incompatible behavior.

**Stories:**
- `CLU-UC01` [P1] Quorum queue survives a node failure without losing acknowledged messages (CLU-R04, CLU-R05)
  - Given a 3-node quorum queue, when the leader node stops, then a follower is elected and publishing and consuming resume
- `CLU-UC02` [P2] Operator drains a node before maintenance (CLU-R09)
  - Given a drained node, when it still runs, then the cluster routes no new quorum queue leaders or classic queue clients to it

## Non-functional
- `NF01` All topology objects (exchanges, queues, bindings, users, permissions, policies) are scoped to a virtual host; objects in different vhosts are invisible to each other.
- `NF02` Channel-level protocol errors close only the offending channel; connection-level errors close the whole connection.
- `NF03` Messages marked non-persistent or routed to transient queues are not written to disk; persistence requires both a durable queue and delivery_mode 2.
- `NF04` Quorum queues and streams replicate through the Ra library (Raft) across cluster nodes; classic queues are single-node.
- `NF05` Resource alarms (memory and disk watermarks) block publishers cluster-wide until usage drops below the watermark.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream rabbitmq/rabbitmq-server at commit 0ba4db2d031fc8b793251fdc2785e3e04b007e12 on branch main.
- `A02` Only core broker behavior in deps/rabbit is extracted; plugin protocols and management tooling are excluded except where they define shared semantics.
- `A03` AMQP 1.0 is treated as an alternate protocol front-end; the spec captures the shared queue/exchange model rather than per-protocol link semantics.
- `A04` Classic queue mirroring was removed in modern releases; replication coverage focuses on quorum queues and streams.

## Constraints
- **infra_allowed**: ['single node', 'Erlang cluster', 'mixed-version cluster during upgrades']
- **infra_forbidden**: ['external database for core state', 'non-Erlang runtime']
- **team**: upstream open-source maintainers; no single-vendor constraint

## Technical plan
- **language**: Erlang/OTP
- **protocol**: AMQP 0-9-1 (+AMQP 1.0, MQTT, STOMP plugins)
- **queue types**: classic, quorum (Raft), stream
- **routing**: exchanges (direct, fanout, topic, headers, consistent-hash) + bindings
- **clustering**: Erlang distribution; metadata replicated, quorum queues replicate via Raft
- **management**: HTTP API + management UI plugin
- **persistence**: message store + raft logs on disk
- `D01` Three queue types with explicit durability/replication trade-offs
  - because: QUE rules show quorum queues for replicated work, classic for speed, streams for logs; one type cannot fit all
  - rejected: Single queue implementation — either slow or fragile
  - accepted_loss: Operators must choose correctly per workload
  - revisit_when: A unified implementation reaches parity
- `D02` Erlang/OTP runtime mandated by upstream constraints
  - because: Fault-tolerant distributed broker needs OTP supervisors and distribution
  - rejected: Rewrite in another runtime — upstream constraint forbids it
  - accepted_loss: Smaller contributor pool vs mainstream languages
  - revisit_when: never: runtime is a project invariant
- `D03` Mandatory/mandatory flag + publisher confirms for durability signaling
  - because: MSG rules require publishers to know when messages are durably stored
  - rejected: Fire-and-forget publish only — silent data loss
  - accepted_loss: Confirm round-trip adds latency
  - revisit_when: Throughput SLOs make confirms optional by default

## Data model
- **User**: username: number, password_hash: string, tags: json, authz_backends: string
- **VirtualHost**: name: number, default_permissions: number
- **Permission**: vhost: string, user: string, configure: string, write: string, read: string
- **TopicPermission**: vhost: string, user: string, exchange: string, write_pattern: string, read_pattern: string
- **Node**: name: number, cluster: string, role: string, partitions: string
- **QuorumQueueReplica**: queue: string, node: string, role: string
- **StreamPartition**: stream: bool, node: string, offset: number
- **Exchange**: name: number, type: string, durable: bool, auto_delete: bool, arguments: json
- **Binding**: source_exchange: string, destination_queue_or_exchange: string, routing_key: string, arguments: json
- **Message**: body: json, delivery_mode: number, headers: string, mandatory: bool, persistent: bool, routing_key: string, timestamp: timestamp
- **Delivery**: delivery_tag: string, consumer: number, requeue_count: number
- **DeadLetter**: source_queue: string, dead_letter_exchange: string, dead_letter_routing_key: string, reason: string
- **Queue**: name: number, type: string, durable: bool, exclusive: bool, auto_delete: bool, arguments: json, policy: string, state: string
- **Policy**: name: number, pattern: string, apply_to: string, definition: string, priority: string

## Contracts
- Contract `amqp_publish` [event] ['amqp-publishers'] -> exchanges -> messages (EXC-R01, EXC-R02, MSG-R01, MSG-R05)
  - idempotency: dedup via message ids where configured
  - on_failure: returned unroutable when mandatory; dropped otherwise per MSG rules
- Contract `queue_delivery` [queue] ['queues', 'messages'] -> amqp-consumers (MSG-R02, MSG-R03, MSG-R04, QUE-R01)
  - idempotency: at-least-once; consumer ack/nack/requeue controls redelivery
  - on_failure: reject with requeue=false dead-letters via DLX per MSG rules
- Contract `cluster_replication` [event] ['cluster'] -> queues -> messages (CLU-R01, CLU-R03, CLU-R05, MSG-R06)
  - idempotency: Raft log ordering for quorum queues
  - on_failure: minority partition rejects writes; minority-side reads continue per CLU rules
- Contract `management_api` [http] ['queues', 'exchanges', 'access', 'cluster'] -> management-ui -> operators (QUE-R02, EXC-R05, ACC-R01, CLU-R07)
  - idempotency: na: management is declarative CRUD

---
Gate status: OK
