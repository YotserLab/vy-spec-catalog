# Spec (generated; do not edit)

**Service mesh control plane that maintains a catalog of nodes, services and health checks, a key-value store with sessions and locks, intentions and ACLs, federated across datacenters.**  (size L)

**Users:** operator: Cluster administrator who joins servers, manages ACL policies, config entries and federation; service_owner: Team registering services and checks on agents and consuming discovery results; acl_client: API consumer authenticating with an ACL token scoped by policies; proxy: Consul connect sidecar or gateway consuming intentions and certificates

**Scope:** catalog registration of nodes and services, service kinds, tag overrides, anti-entropy sync and deregistration; key-value store entries with CAS, flags, transactions, sessions and distributed lock acquisition; health checks of type TTL, HTTP, TCP, UDP, gRPC, alias and OS service with passing/warning/critical statuses and aggregation; intentions allowing or denying traffic between service identities; ACL tokens, policies, access levels and evaluation over catalog objects; sessions with TTL, behaviors and lock delay semantics; server Raft replication, Serf gossip membership, WAN federation across datacenters and autopilot server health

**Out of scope:** Consul Connect data plane details (xDS generation, certificate issuance internals, Envoy extensions); service-default, proxy-default, service-resolver and other config entry semantics beyond intentions; DNS and HTTP API interface details, prepared queries and transaction endpoint payload format; catalog v2 (v2 catalog API) experimental resource model; enterprise partitions, namespaces, admin partitions and ACL replication details; UI console and CLI presentation details; raft snapshot format and FSM internals; license and billing concepts

## catalog (CAT) - Service and node registration in the catalog, anti-entropy sync, service kinds and tag overrides, plus the KV store with CAS, flags and transactions.
- **Node**: id, node, address, datacenter, meta, tagged_addresses
- **Service**: id, service, tags, meta, port, address, kind, enable_tag_override
- **KVEntry**: key, value, flags, session, lock_index, modify_index, create_index
- States Service: registered -> deregistered
- States KVEntry: absent -> present -> locked -> unlocked | deleted
- `CAT-R01` Nodes and services are registered on an agent and replicated to the catalog; deregistering removes the service from discovery.
- `CAT-R02` A service registration must belong to a node and may declare address, port, tags, meta, weights and checks.
- `CAT-R03` Service kinds include typical, connect-proxy, mesh-gateway, terminating-gateway, ingress-gateway, api-gateway and inference-gateway.
- `CAT-R04` When enable_tag_override is set, service instance tags override the service-level tags during catalog sync.
- `CAT-R05` KV entries are keyed by path, hold opaque bytes plus flags and an optional session, and track create and modify indexes.
- `CAT-R06` KV writes support compare-and-swap on the modify index so concurrent writers cannot silently overwrite each other.
- `CAT-R07` KV supports delete, recursive delete-tree and lock acquire/release operations bound to sessions.
- `CAT-R08` Multi-key operations go through the transaction endpoint applying KV, node, service, check and session ops atomically.
- `CAT-R09` Agents reconcile local state with the catalog via anti-entropy sync, correcting drift between agent and server state.
- `CAT-R10` Health-filtered discovery returns only passing and warning instances and weights them for DNS responses.

**Stories:**
- `CAT-UC01` [P1] Service registers on an agent and becomes discoverable (CAT-R01, CAT-R02, CAT-R09)
  - Given a node agent, when a service is registered locally, then anti-entropy syncs it to the catalog and discovery returns it
- `CAT-UC02` [P1] Client writes a KV value with CAS protection (CAT-R05, CAT-R06)
  - Given an existing KV entry, when a writer CAS-updates with the current modify index, then the write succeeds only if unchanged
- `CAT-UC03` [P2] Distributed lock acquired via KV session (CAT-R07)
  - Given a session, when a client acquires a KV lock key, then other sessions cannot acquire it until release or expiry

## health (HLT) - Health checks of multiple types driving passing, warning and critical statuses for nodes and services, with thresholds and maintenance mode.
- **CheckDefinition**: id, name, node, service_id, check_type, interval, timeout, ttl, success_before_passing, failures_before_warning, failures_before_critical, notes
- **CheckStatus**: status, output, notes
- **Node**: status
- **Service**: status
- States CheckStatus: passing -> warning -> critical | maintenance
- States Service: passing -> warning -> critical | maintenance
- `HLT-R01` Check types include TTL, HTTP, TCP, UDP, gRPC, alias, H2PING and OS service; interval-based types require an interval.
- `HLT-R02` A check status is one of passing, warning or critical, updated with output and notes.
- `HLT-R03` A node or service aggregate status is the worst status among its associated checks.
- `HLT-R04` HTTP, TCP, UDP, gRPC and H2PING checks run on the configured interval and mark critical after the configured consecutive failures.
- `HLT-R05` A TTL check stays in its last status until the app updates it; exceeding the TTL without update marks it critical.
- `HLT-R06` success_before_passing, failures_before_warning and failures_before_critical thresholds gate status transitions to avoid flapping.
- `HLT-R07` Alias checks mirror the status of another node or service check instead of probing directly.
- `HLT-R08` Maintenance mode overrides normal check evaluation and reports the node or service as maintenance.
- `HLT-R09` Checks can be node-level or bound to a specific service; service health combines node and service checks.
- `HLT-R10` Deregistering a service removes its associated checks from the catalog.

**Stories:**
- `HLT-UC01` [P1] HTTP check monitors a service endpoint on an interval (HLT-R01, HLT-R04, HLT-R06)
  - Given an HTTP check with interval and failures_before_critical 2, when two consecutive probes fail, then the check turns critical
- `HLT-UC02` [P1] App updates a TTL check to stay healthy (HLT-R05, HLT-R02)
  - Given a TTL check, when the app updates status before TTL expiry, then the check remains passing
- `HLT-UC03` [P2] Operator enables maintenance on a node (HLT-R08, HLT-R03)
  - Given a node with passing checks, when maintenance is enabled, then the node reports maintenance instead of passing

## intentions (INT) - Service-to-service intentions that allow or deny connections, managed as config entries and enforced by connect proxies.
- **Intention**: source_name, source_type, source_namespace, source_peer, destination_name, destination_type, destination_namespace, destination_partition, action, description, precedence, permissions
- **ConfigEntry**: kind, name, namespace
- States Intention: absent -> allow | deny
- `INT-R01` An intention allows or denies connections from a source identity to a destination service or destination config entry.
- `INT-R02` When no intention matches a connection, traffic is allowed by default.
- `INT-R03` Intention names and namespaces support the wildcard specifier so a single rule can cover many services.
- `INT-R04` Overlapping intentions resolve by precedence computed from how many fields are exact versus wildcard; more specific matches win.
- `INT-R05` Destination-type intentions can carry per-action L7 permissions that proxies enforce on allowed traffic.
- `INT-R06` Intentions are stored as intentions config entries and replicate through Raft to all servers and datacenters.
- `INT-R07` Legacy intention CRUD is superseded by config entry management; legacy writes still compute precedence for compatibility.
- `INT-R08` Connect proxies and gateways evaluate intentions on behalf of workloads; the control plane only distributes them.

**Stories:**
- `INT-UC01` [P1] Operator denies traffic from one service to another (INT-R01, INT-R04)
  - Given a deny intention from api to db, when a proxy evaluates the connection, then it is refused
- `INT-UC02` [P2] Default allow when no intentions exist (INT-R02)
  - Given no intentions configured, when any service connects, then traffic is permitted
- `INT-UC03` [P3] Wildcard intention covers a whole namespace (INT-R03, INT-R04)
  - Given a wildcard-source deny to a destination, when any matching source connects, then it is refused unless a more specific allow exists

## acl (ACL) - ACL tokens and policies granting deny, read, list and write access over catalog objects, with anonymous and default-policy fallbacks.
- **ACLToken**: accessor_id, secret_id, policies, roles, local, type
- **ACLPolicy**: name, description, rules
- **ACLRole**: name, policies
- States ACLToken: active -> expired
- `ACL-R01` Access levels are deny, read, list and write; write grants read and list, list grants read and list, and read grants only read.
- `ACL-R02` Policy rules match exact names or name prefixes per object type, and the most specific matching rule decides.
- `ACL-R03` A deny at the most specific matching level denies immediately; broader allow rules cannot override it.
- `ACL-R04` Tokens carry policies and roles; effective permissions are the union compiled into a chained authorizer.
- `ACL-R05` Requests without a token resolve to the anonymous token; requests with an unknown token are denied.
- `ACL-R06` When ACLs are disabled every request is permitted; the default policy allow or deny applies when enabled.
- `ACL-R07` Token secret IDs authenticate requests; accessor IDs identify tokens for management and are never usable as credentials.
- `ACL-R08` Management tokens can manage ACL objects themselves while client tokens are restricted to catalog operations.
- `ACL-R09` In multi-datacenter deployments tokens created in the primary DC replicate to secondary DCs.
- `ACL-R10` When the primary DC is unreachable for token resolution, requests are evaluated against the down policy authorizer.

**Stories:**
- `ACL-UC01` [P1] Operator grants read-only catalog access to a team token (ACL-R01, ACL-R04, ACL-R05)
  - Given a policy granting service_prefix read, when the token lists services, then reads succeed and writes are denied
- `ACL-UC02` [P1] Anonymous request is constrained by anonymous token rules (ACL-R05, ACL-R06)
  - Given no token and ACLs enabled, when a request arrives, then only anonymous token permissions apply
- `ACL-UC03` [P2] Operator revokes a token (ACL-R07, ACL-R04)
  - Given a token accessor ID, when deleted, then its secret ID no longer resolves to permissions

## sessions (SES) - Sessions binding node and service checks plus KV locks to a TTL, with release or delete behavior and lock delay on invalidation.
- **Session**: id, name, node, behavior, ttl, lock_delay, node_checks, service_checks
- **KVLock**: key, session, lock_index
- States Session: active -> invalidated | destroyed
- States KVLock: unlocked -> locked -> lock_delayed -> unlocked
- `SES-R01` A session groups node checks, service checks and KV locks under a TTL that must be renewed before expiry.
- `SES-R02` Session TTL is capped at 24 hours and each renewal extends validity by the configured TTL.
- `SES-R03` On invalidation, behavior release frees held KV locks while behavior delete removes the locked keys.
- `SES-R04` Lock delay postpones re-acquisition of a released lock key and may not exceed 60 seconds.
- `SES-R05` Destroying a session invalidates it immediately and applies its configured KV behavior.
- `SES-R06` Sessions are scoped to a datacenter and changes replicate through Raft.
- `SES-R07` Checks associated to a session are deregistered when the session is invalidated.

**Stories:**
- `SES-UC01` [P1] Client acquires a distributed lock tied to its session (SES-R01, SES-R04)
  - Given an active session, when a client locks a KV key, then other sessions cannot acquire it until release or invalidation
- `SES-UC02` [P1] Session expires and lock is released (SES-R02, SES-R03)
  - Given a session with behavior release that stops renewing, when TTL expires, then its KV locks are freed
- `SES-UC03` [P2] Operator destroys a session explicitly (SES-R05, SES-R07)
  - Given an active session, when destroyed, then its checks and locks are cleaned up immediately

## cluster (CLU) - Server Raft replication, Serf gossip membership, WAN federation across datacenters, read consistency modes and autopilot server health.
- **Server**: name, address, datacenter, role, raft_state, serf_status
- **Client**: node_id, node, address, datacenter, serf_status
- **Datacenter**: name, leader, servers, clients
- **AutopilotState**: healthy, failure_tolerance, leader
- States Server: follower -> candidate -> leader | nonvoter
- States Client: alive -> leaving -> left | failed
- `CLU-R01` Servers replicate all catalog state through Raft; only the leader applies writes and followers apply committed entries.
- `CLU-R02` Agents join the LAN gossip ring via Serf; servers also join the WAN gossip ring for cross-datacenter federation.
- `CLU-R03` Each datacenter runs an independent Raft cluster; WAN gossip shares the service catalog between datacenters while KV stays local.
- `CLU-R04` Write requests on followers are forwarded to the leader; stale reads may be served locally without forwarding.
- `CLU-R05` Read consistency modes allow stale, default or consistent reads, and blocking queries wait on min query index up to a max wait.
- `CLU-R06` Autopilot promotes and demotes Raft voters and removes failed servers once they exceed the last-contact threshold.
- `CLU-R07` Cluster health reports healthy flag and failure tolerance equal to absorbable server failures.
- `CLU-R08` Bootstrap requires bootstrap_expect or retry_join addresses before servers elect a Raft leader.
- `CLU-R09` Serf member status alive, leaving, left or failed drives catalog membership and autopilot decisions.
- `CLU-R10` Raft snapshots and restores provide disaster recovery for catalog and KV state.

**Stories:**
- `CLU-UC01` [P1] Operator bootstraps a 3-server datacenter (CLU-R01, CLU-R08, CLU-R09)
  - Given 3 servers with bootstrap_expect 3, when they gossip and elect a leader, then the cluster reports healthy
- `CLU-UC02` [P2] Client reads with stale consistency for speed (CLU-R04, CLU-R05)
  - Given a follower server, when a stale read arrives, then it serves local state without leader contact
- `CLU-UC03` [P2] Second datacenter joins via WAN federation (CLU-R02, CLU-R03)
  - Given a second DC with retry_join_wan, when it joins WAN gossip, then catalog state replicates across DCs

## Non-functional
- `NF01` All catalog and KV mutations are committed through Raft on the leader; followers replicate the log.
- `NF02` Agents sync local state to the catalog via anti-entropy on a periodic interval so drift is corrected.
- `NF03` Health check state transitions are monotonic per check and a service's aggregate status is the worst of its node and service checks.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream hashicorp/consul at commit f0d9b47d7afd4352f4a891ced1c6625fabac3f18 on branch main, Community Edition.
- `A02` Enterprise-only behavior (partitions, namespaces, admin partitions, network segments) is out of scope.
- `A03` Connect proxy data plane and xDS internals are out of scope; only the control-plane catalog, intentions and ACL contracts are described.

## Constraints
- **team**: HashiCorp Consul maintainers and platform operators running self-managed clusters
- **deadline**: na: continuous upstream releases without fixed deadlines
- **budget_monthly**: na: open-source (BUSL) project; operators fund their own servers
- **infra_allowed**: ['go', 'linux', 'windows', 'docker', 'vm', 'raft', 'serf-gossip']
- **infra_forbidden**: ['external-database']

## Technical plan
- **language**: Go
- **consensus**: HashiCorp Raft over raft-boltdb/bbolt replicated log
- **membership**: Serf SWIM gossip for LAN and WAN rings
- **state_store**: go-memdb in-memory state machine plus Raft log
- **api**: HTTP API, gRPC and DNS interface
- **agent_model**: Consul agent per host; servers form the Raft cluster
- `D01` Raft consensus for all catalog and KV mutations
  - because: NF01 and CLU-R01 give a single-writer leader replicating to followers; rejected multi-master stores; accepted_loss: write throughput bounded by Raft; revisit_when: single-datacenter Raft limits are hit
  - rejected: multi-master or leaderless replication
  - accepted_loss: all writes serialize through the Raft leader
  - revisit_when: write volume outgrows Raft in one datacenter
- `D02` Serf gossip for membership and WAN federation
  - because: CLU-R02 and CLU-R03 join LAN and WAN rings dynamically; rejected static member lists; accepted_loss: gossip churn edge cases; revisit_when: membership scale grows
  - rejected: static cluster membership configuration
  - accepted_loss: membership depends on gossip convergence
  - revisit_when: cluster sizes make gossip convergence slow
- `D03` Anti-entropy sync between each agent and the catalog
  - because: NF02 and CAT-R09 periodically reconcile local state with the catalog; rejected push-only state propagation; accepted_loss: drift persists until the next sync; revisit_when: sync interval becomes a bottleneck
  - rejected: push-only state propagation without reconciliation
  - accepted_loss: agent drift is corrected only periodically
  - revisit_when: reconciliation lag becomes unacceptable
- `D04` ACL tokens compiled into a chained authorizer
  - because: ACL-R04 unions token policies and roles into one authorizer evaluated per request; rejected per-request policy evaluation; accepted_loss: token revocation propagates asynchronously; revisit_when: the auth model changes
  - rejected: evaluating raw policy rules on every request
  - accepted_loss: revocations take time to propagate
  - revisit_when: finer-grained or instant revocation is required

## Data model
- **ACLToken**: accessor_id: string, secret_id: string, policies: string[], roles: string[], local: bool, type: enum
  - policies -> ACLPolicy (many-to-many)
  - roles -> ACLRole (many-to-many)
- **ACLPolicy**: name: string, description: string, rules: map
- **ACLRole**: name: string, policies: string[]
  - policies -> ACLPolicy (many-to-many)
- **Node**: id: string, node: string, address: string, datacenter: string, meta: map, tagged_addresses: map
  - datacenter -> Datacenter (many-to-one)
  - node -> Service (one-to-many)
  - node -> CheckDefinition (one-to-many)
  - node -> Session (one-to-many)
- **Service**: id: string, service: string, tags: string[], meta: map, port: int, address: string, kind: enum, enable_tag_override: bool
  - node -> Node (many-to-one)
  - destination_name -> Intention (one-to-many)
- **KVEntry**: key: string, value: bytes, flags: int, session: string, lock_index: uint64, modify_index: uint64, create_index: uint64
  - session -> Session (many-to-one)
  - key -> KVLock (one-to-many)
- **Server**: name: string, address: string, datacenter: string, role: enum, raft_state: enum, serf_status: enum
  - datacenter -> Datacenter (many-to-one)
- **Client**: node_id: string, node: string, address: string, datacenter: string, serf_status: enum
  - node_id -> Node (many-to-one)
  - datacenter -> Datacenter (many-to-one)
- **Datacenter**: name: string, leader: string, servers: string[], clients: string[]
  - datacenter -> Server (one-to-many)
  - datacenter -> Client (one-to-many)
  - name -> AutopilotState (one-to-one)
- **AutopilotState**: healthy: bool, failure_tolerance: int, leader: string
  - leader -> Datacenter (many-to-one)
- **CheckDefinition**: id: string, name: string, node: string, service_id: string, check_type: enum, interval: duration, timeout: duration, ttl: duration, success_before_passing: int, failures_before_warning: int, failures_before_critical: int, notes: string
  - node -> Node (many-to-one)
  - service_id -> Service (many-to-one)
- **CheckStatus**: status: enum, output: string, notes: string
  - name -> CheckDefinition (one-to-one)
- **Intention**: source_name: string, source_type: enum, source_namespace: string, source_peer: string, destination_name: string, destination_type: enum, destination_namespace: string, destination_partition: string, action: enum, description: string, precedence: int, permissions: map
  - destination_name -> Service (many-to-one)
  - destination_name -> ConfigEntry (many-to-one)
- **ConfigEntry**: kind: string, name: string, namespace: string
- **Session**: id: string, name: string, node: string, behavior: enum, ttl: duration, lock_delay: duration, node_checks: string[], service_checks: string[]
  - node -> Node (many-to-one)
  - session -> KVEntry (one-to-many)
  - session -> KVLock (one-to-many)
- **KVLock**: key: string, session: string, lock_index: uint64
  - session -> Session (many-to-one)
  - key -> KVEntry (many-to-one)

## Contracts
- Contract `http-api` [http] catalog -> acl -> health -> intentions -> sessions -> cluster -> consul-clients -> consul-cli (C, A, T, -, R, 0, 1, ,,  , C, A, T, -, R, 0, 5, ,,  , C, A, T, -, R, 0, 6, ,,  , C, A, T, -, R, 0, 8, ,,  , A, C, L, -, R, 0, 5)
  - idempotency: KV CAS on modify index prevents lost updates (CAT-R06)
- Contract `raft-replication` [event] cluster -> catalog -> health -> intentions -> sessions -> acl (C, L, U, -, R, 0, 1, ,,  , C, L, U, -, R, 0, 4, ,,  , C, L, U, -, R, 0, 6)
  - idempotency: only committed Raft entries apply on followers (CLU-R01)
  - on_failure: writes on followers forward to the leader; leader failover via Raft election (CLU-R04, CLU-R06)
- Contract `agent-anti-entropy` [job] catalog -> consul-agents (C, A, T, -, R, 0, 9, ,,  , C, L, U, -, R, 0, 4)
  - idempotency: reconciliation is idempotent; drift corrected each sync (CAT-R09)
  - on_failure: next sync interval retries; local state remains until reconciled
- Contract `health-checks` [job] health -> catalog (H, L, T, -, R, 0, 2, ,,  , H, L, T, -, R, 0, 3, ,,  , H, L, T, -, R, 0, 4, ,,  , H, L, T, -, R, 0, 5, ,,  , H, L, T, -, R, 0, 6)
  - idempotency: check statuses are monotonic per check with threshold gating (NF03, HLT-R06)
  - on_failure: TTL expiry and failure thresholds mark checks critical; aggregate is worst-of (HLT-R03)
- Contract `intention-distribution` [event] intentions -> connect-proxies -> connect-gateways (I, N, T, -, R, 0, 2, ,,  , I, N, T, -, R, 0, 6, ,,  , I, N, T, -, R, 0, 8)
  - idempotency: intentions replicate through Raft to all servers and datacenters (INT-R06)
  - on_failure: proxies keep last known intentions until replication delivers the update; default allow when unmatched (INT-R02)
- Contract `session-locks` [http] sessions -> catalog -> consul-clients (S, E, S, -, R, 0, 1, ,,  , S, E, S, -, R, 0, 3, ,,  , S, E, S, -, R, 0, 5, ,,  , S, E, S, -, R, 0, 7, ,,  , C, A, T, -, R, 0, 7)
  - idempotency: lock acquisition bound to session; lock delay prevents immediate re-acquire (SES-R04)
- Contract `kv-transaction` [http] catalog -> consul-clients (C, A, T, -, R, 0, 7, ,,  , C, A, T, -, R, 0, 8)
  - idempotency: multi-key ops apply atomically through the transaction endpoint (CAT-R08)
- Contract `serf-membership` [event] cluster -> catalog -> consul-agents (C, L, U, -, R, 0, 2, ,,  , C, L, U, -, R, 0, 3, ,,  , C, L, U, -, R, 0, 9)
  - idempotency: member status alive/leaving/left/failed drives catalog membership (CLU-R09)
  - on_failure: failed members are reaped by Serf failure detection and autopilot (CLU-R06, CLU-R09)

---
Gate status: OK
