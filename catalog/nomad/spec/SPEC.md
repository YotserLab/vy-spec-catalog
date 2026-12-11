# Spec (generated; do not edit)

**Workload orchestrator that schedules declarative job specifications onto a cluster of servers and clients, running them with quotas, namespaces, ACLs and rolling deployments.**  (size L)

**Users:** operator: Cluster administrator who submits jobs, manages namespaces, quotas and ACL policies and promotes deployments; developer: User with a scoped ACL token who submits and inspects jobs inside assigned namespaces; client_node: Nomad client agent that registers with servers, advertises resources and runs task allocations; server_node: Nomad server agent that holds cluster state in Raft, schedules work and serves the RPC/API

**Scope:** job specification validation, registration, versioning, deregistration and job types (service, batch, system, sysbatch); periodic and parameterized (dispatchable) jobs, job priorities and multiregion placement; constraint, affinity and spread based scheduling, resource feasibility, quotas and preemption; allocation lifecycle, desired vs client status, rescheduling policy and node drain/eviction; deployment strategies (rolling, canary), health checks, promotion, rollback and auto-revert; namespaces with quota bindings, driver and network restrictions and ACL policy enforcement; tokens, policies, roles and capability evaluation for the ACL system; server/client roles, Raft state replication, Serf gossip, region federation and autopilot health

**Out of scope:** task driver implementations (docker, exec, raw_exec, java, qemu) and container runtime details; service discovery registration content in Consul/Vault beyond ACL claims; CSI volume plugin implementations and storage backend specifics; UI console, CLI presentation details and enterprise-only features (audit, namespaces RBAC, Sentinel); multi-region WAN gossip transport encryption internals and TLS certificate management; autoscaler and scaling policy event processing beyond policy CRUD

## jobs (JOB) - Job specification validation, registration, versioning, periodic and parameterized dispatch, and job lifecycle status.
- **Job**: id, name, namespace, type, version, status, priority, region, datacenters, task_groups, periodic, parameterized_job, stop
- **TaskGroup**: name, count, networks, update, reschedule, tasks
- **Task**: name, driver, config, resources, lifecycle
- **JobVersion**: version, job_snapshot
- States Job: pending -> running -> dead
- `JOB-R01` A job must declare a name, ID, namespace, valid type, at least one task group and non-empty datacenters; multiregion placement requires an enterprise license.
- `JOB-R02` Valid job types are service, batch, system and sysbatch; a missing or unknown type is rejected.
- `JOB-R03` Every update to a registered job creates a new monotonically increasing version snapshot of the full specification.
- `JOB-R04` A job ID containing a space or null character, or a name containing a null character, is rejected.
- `JOB-R05` Task group names must be unique within a job; a duplicate group name is a validation error.
- `JOB-R06` Service jobs keep long-running allocations until stopped; batch jobs complete when their work finishes.
- `JOB-R07` System jobs place one allocation on every feasible node and sysbatch jobs rerun on every node treating successful exits as complete.
- `JOB-R08` A periodic config is only valid on batch or sysbatch jobs and requires a cron spec or list of specs.
- `JOB-R09` A parameterized job is only valid on batch or sysbatch jobs; dispatching produces child jobs marked Dispatched.
- `JOB-R10` Job priority defaults to 50 and must be at least 1; higher priorities schedule before lower ones.
- `JOB-R11` System jobs may not declare affinity or spread blocks.
- `JOB-R12` Deregistering a job stops it and moves it to dead once all evaluations and allocations are terminal; purge removes it from state.
- `JOB-R13` A dispatched child job copies the parameterized parent's spec and records the dispatch payload and an optional idempotency token.
- `JOB-R14` A job update cannot change its type, toggle periodic or parameterized status, or set the read-only Dispatched flag; violations are rejected.

**Stories:**
- `JOB-UC01` [P1] Operator registers a service job and Nomad schedules it (JOB-R01, JOB-R02, JOB-R03, JOB-R06)
  - Given a valid service job spec, when it is registered, then a pending job is created and evaluations are enqueued
- `JOB-UC02` [P2] Operator runs a batch job on a cron schedule (JOB-R08, JOB-R06)
  - Given a batch job with periodic enabled and a cron spec, when the schedule fires, then a child job is launched
- `JOB-UC03` [P2] Operator dispatches a parameterized job with a payload (JOB-R09, JOB-R13)
  - Given a parameterized batch job, when dispatched with payload data, then a new dispatched job instance is created

## scheduling (SCH) - Feasibility checking, constraints, affinity and spread scoring, priority ordering, preemption and quota enforcement during placement.
- **Constraint**: ltarget, rtarget, operand
- **Affinity**: name, weight, terms, preference
- **Spread**: attribute, weight, percentages
- **Evaluation**: job_id, status, quota_limit_reached
- **Node**: id, name, datacenter, node_pool, status, attributes, resources, meta
- States Evaluation: pending -> complete | blocked | failed
- `SCH-R01` A node is only feasible for an allocation when it passes every hard constraint of the job, group and task.
- `SCH-R02` A node must have enough CPU, memory, device and network resources to satisfy the task's requests before placement.
- `SCH-R03` Supported constraint operands include equality and inequality, regexp, version, semver, set_contains variants, distinct_hosts, distinct_property and is_set/is_not_set.
- `SCH-R04` Constraint operators that require a right-hand target reject empty values at validation time.
- `SCH-R05` Affinity terms carry weights that adjust ranking so preferred node attributes score higher without excluding nodes.
- `SCH-R06` Spread targets an attribute with percentage targets so allocations distribute across its values instead of binpacking.
- `SCH-R07` Evaluations are processed in job priority order, and equal priorities fall back to creation order.
- `SCH-R08` When no feasible node exists and preemption is enabled, higher-priority allocations may be evicted to free resources for the pending allocation.
- `SCH-R09` When a namespace quota limit is exhausted the evaluation is marked blocked with the reached quota instead of creating allocations.
- `SCH-R10` System jobs are scheduled once per feasible node without using the generic priority-ordered reconciler.
- `SCH-R11` A node must be registered, ready and not ineligible for its allocations to be placed on it.

**Stories:**
- `SCH-UC01` [P1] Job allocation lands only on nodes matching its constraints (SCH-R01, SCH-R03, SCH-R04, SCH-R11)
  - Given a job with a kernel constraint, when evaluated, then only nodes whose kernel matches receive allocations
- `SCH-UC02` [P2] High priority job preempts lower priority work under resource pressure (SCH-R07, SCH-R08)
  - Given a cluster at capacity and a higher-priority job submitted, when evaluated, then lower-priority allocations are evicted to make room
- `SCH-UC03` [P2] Spread distributes replicas across availability zones (SCH-R06)
  - Given a spread on the zone attribute, when a group has 3 allocations, then they are placed across zones per the percentages

## deployments (DEP) - Rolling and canary deployments driven by an update strategy, with health tracking, manual promotion, pause and auto-revert rollback.
- **Deployment**: id, job_id, job_version, status, status_description, allocations, task_states, canaries, progress_deadline
- **UpdateStrategy**: max_parallel, min_healthy_time, healthy_deadline, progress_deadline, health_check, auto_revert, auto_promote, canary
- **AllocDeploymentStatus**: deployment_id, healthy, canary
- States Deployment: initializing -> pending -> running -> successful | failed | cancelled | paused | blocked | unblocking
- `DEP-R01` Updating a job creates a deployment that migrates allocations incrementally up to max_parallel at a time.
- `DEP-R02` The default update strategy is max_parallel 1, health check "checks", min_healthy_time 10s, healthy_deadline 5m and progress_deadline 10m.
- `DEP-R03` health_check must be one of checks, task_states or manual; anything else is rejected at validation.
- `DEP-R04` Auto promote requires a canary count greater than zero.
- `DEP-R05` Min healthy time must be strictly less than the healthy deadline, which in turn must be less than the progress deadline when set.
- `DEP-R06` An allocation becomes healthy only after staying healthy for min_healthy_time; exceeding healthy_deadline without health marks it unhealthy.
- `DEP-R07` If no allocation reaches healthy within progress_deadline the deployment fails.
- `DEP-R08` A deployment fails when one of its new allocations is marked unhealthy.
- `DEP-R09` Canary count allocates that many canary instances first; promotion is manual unless auto_promote is set.
- `DEP-R10` Pause freezes deployment progress without failing it; promote, run and unblock resume progression manually.
- `DEP-R11` Fail or a failed deployment with auto_revert rolls the job back to the previous stable version.
- `DEP-R12` Manual health check mode requires an operator to set each allocation's deployment health explicitly.

**Stories:**
- `DEP-UC01` [P1] Operator rolls a new job version without downtime (DEP-R01, DEP-R02, DEP-R06)
  - Given a running service job with an update block, when a new version is registered, then a deployment creates new allocations up to max_parallel while old ones keep running
- `DEP-UC02` [P2] Operator canaries a release and promotes it manually (DEP-R04, DEP-R09, DEP-R10)
  - Given canary 2 and auto_promote false, when canaries become healthy, then the deployment waits for a manual promote
- `DEP-UC03` [P2] Failed deployment auto-reverts to the last stable version (DEP-R08, DEP-R11)
  - Given auto_revert true and an allocation going unhealthy, when the deployment fails, then the job is rolled back to the previous version

## allocations (ALC) - Allocation lifecycle, desired vs client status, restart and reschedule policies, node drain eviction and lost allocation handling.
- **Allocation**: id, job_id, task_group, node_id, desired_status, client_status, deployment_status, reschedule_tracker
- **RestartPolicy**: attempts, interval, delay, mode
- **ReschedulePolicy**: attempts, interval, delay, delay_function, max_delay, unlimited
- **NodeDrain**: node_id, deadline, force
- States Allocation: pending -> running -> complete | failed | lost
- `ALC-R01` An allocation's desired status is run, stop or evict; evict means stop triggered by drain or preemption.
- `ALC-R02` Client status progresses pending to running and ends terminal in complete, failed or lost; unknown is non-terminal.
- `ALC-R03` Terminal allocations are complete, failed and lost; running and pending are non-terminal.
- `ALC-R04` Desired stop or evict prevents rescheduling even if the client status later reports failure.
- `ALC-R05` The default service restart policy allows 2 restarts per 30 minutes with a 15s delay; the default batch policy allows 3 restarts per 24 hours.
- `ALC-R06` Restart mode fail marks the allocation failed once attempts are exhausted; mode delay waits for the next interval instead.
- `ALC-R07` The default service reschedule policy reschedules unlimited times with exponential delay capped at 1 hour; batch defaults to 1 attempt per 24 hours.
- `ALC-R08` Reschedule delay must be at least 1 second and delay_function must be exponential, constant or fibonacci.
- `ALC-R09` Reschedule unlimited cannot be combined with attempts greater than zero and requires a delay.
- `ALC-R10` Draining a node marks its allocations desired evict and stops them before the drain deadline; force drain ignores the deadline.
- `ALC-R11` An allocation on a node that stops heartbeating can be marked lost so the scheduler can replace it.
- `ALC-R12` Allocations desired stop or evict that still report running are reaped once their terminal state is confirmed.

**Stories:**
- `ALC-UC01` [P1] Failed service allocation is automatically replaced (ALC-R02, ALC-R04, ALC-R07, ALC-R08)
  - Given a running service alloc that fails, when reschedule policy allows, then a new allocation is created for the group
- `ALC-UC02` [P1] Operator drains a node for maintenance (ALC-R01, ALC-R10)
  - Given a node with running allocations, when drained, then allocations get desired evict and stop within the deadline
- `ALC-UC03` [P3] Lost allocation on dead node is replaced (ALC-R11)
  - Given a node that stops heartbeating, when its allocations are marked lost, then new allocations are scheduled elsewhere

## namespaces (NSC) - Namespaces grouping jobs with quota bindings, driver and network mode restrictions, plus quota specs limiting CPU, memory, devices and storage per region.
- **Namespace**: name, description, quota, capabilities, meta, required_extra_claims, optional_extra_claims
- **QuotaSpec**: name, description, limits
- **QuotaLimit**: region, region_limit
- **QuotaResources**: cpu, cores, memory_mb, memory_max_mb, devices, secrets_mb, storage, node_pools
- States QuotaSpec: active -> deleted
- `NSC-R01` A namespace name must match the pattern of 1 to 128 alphanumeric or hyphen characters and its description is limited to 256 characters.
- `NSC-R02` A namespace can bind at most one quota spec by name; jobs in the namespace account usage against that quota.
- `NSC-R03` When enabled task drivers are set on a namespace, only listed drivers are allowed; disabled drivers are always rejected.
- `NSC-R04` When enabled network modes are set on a namespace, only listed modes are allowed; disabled modes are always rejected; host is the default mode.
- `NSC-R05` A quota limit applies per region and can cap CPU, cores, memory, memory_max, devices, secrets, variable and host volume storage and per-node-pool usage.
- `NSC-R06` A quota resource value of zero means unlimited and a negative value means fully disallowed.
- `NSC-R07` Scheduling stops creating allocations for a namespace once any of its quota limits is reached, and the evaluation records which limit was hit.
- `NSC-R08` Deleting a namespace requires all its jobs and allocations terminal and no associated volumes, variables or quotas; the default namespace cannot be deleted.
- `NSC-R09` Required extra claims on a namespace must be present on workload identity tokens for jobs in that namespace.

**Stories:**
- `NSC-UC01` [P1] Operator caps a team's resource consumption with a quota (NSC-R02, NSC-R05, NSC-R06, NSC-R07)
  - Given a namespace bound to a quota with memory limit, when usage reaches the limit, then new allocations are blocked
- `NSC-UC02` [P2] Operator restricts a namespace to specific task drivers (NSC-R03)
  - Given a namespace enabling only the docker driver, when a job uses exec, then registration is rejected
- `NSC-UC03` [P3] Operator creates an isolated namespace for a team (NSC-R01, NSC-R02)
  - Given a valid namespace name, when created with a quota, then jobs submitted there account against it

## acl (ACL) - Token, policy and role based access control evaluated per namespace, with fine-grained job, deployment, alloc, node pool, host volume and variable capabilities.
- **ACLToken**: accessor_id, secret_id, policies, roles, namespaces, no_default_policy, type
- **ACLPolicy**: name, description, rules
- **ACLRole**: name, policies, description
- States ACLToken: active -> expired
- `ACL-R01` Every request is authorized by resolving its token into a set of namespace-scoped capabilities from attached policies and roles.
- `ACL-R02` The deny capability overrides every other capability within its matching namespace scope.
- `ACL-R03` Policy namespace names support glob patterns, and the most specific match determines the effective capabilities.
- `ACL-R04` The submit-job shorthand expands into fine-grained capabilities such as register-job, evaluate-job and plan-job; granular caps can replace it.
- `ACL-R05` Requests presenting no token resolve to the anonymous token; when ACLs are disabled all requests are permitted.
- `ACL-R06` Token secret IDs are stored only as hashes; the plaintext secret is returned once at creation.
- `ACL-R07` Roles bundle multiple policies and tokens may attach both policies and roles; capabilities are the union with deny winning.
- `ACL-R08` Node pool, host volume, variables, operator and sentinel objects each have their own capability sets with the same deny-precedence semantics.
- `ACL-R09` The reserved leader token is used internally for Raft-applied operations and is not usable as a client credential.
- `ACL-R10` Workload identity tokens issued to allocations carry namespace-scoped claims limiting what the workload can access.

**Stories:**
- `ACL-UC01` [P1] Operator grants a developer submit rights in one namespace only (ACL-R01, ACL-R02, ACL-R04, ACL-R07)
  - Given a policy allowing submit-job in namespace team-a, when the developer submits there, then registration succeeds and other namespaces deny
- `ACL-UC02` [P2] Unauthenticated request is limited to the anonymous token (ACL-R05)
  - Given no token on a request, when ACLs are enabled, then only capabilities granted to the anonymous token apply
- `ACL-UC03` [P3] Operator revokes a leaked token (ACL-R06, ACL-R07)
  - Given a token accessor ID, when revoked, then requests presenting its secret ID are denied

## cluster (CLU) - Server and client roles, Raft-replicated state, Serf gossip membership, region federation and autopilot server health management.
- **Server**: name, region, datacenter, role, raft_state, serf_status
- **Client**: name, node_id, datacenter, status, scheduling_eligibility, drain_strategy
- **Region**: name
- **AutopilotState**: healthy, failure_tolerance, leader
- States Client: initializing -> ready -> down | disconnected
- States Server: follower -> candidate -> leader | nonvoter
- `CLU-R01` Servers replicate all cluster state through a Raft log; only the leader applies writes and followers apply committed entries.
- `CLU-R02` Clients join the cluster through Serf gossip, advertise node attributes and resources, and hold no Raft state.
- `CLU-R03` Node status moves from initializing to ready; a node that stops heartbeating becomes down and eventually disconnected.
- `CLU-R04` A node is schedulable only when status is ready, it has no drain strategy and scheduling eligibility is eligible.
- `CLU-R05` Autopilot promotes and demotes Raft voters and removes failed servers once they exceed the last-contact threshold.
- `CLU-R06` Autopilot reports cluster health with a failure tolerance equal to the number of server failures the cluster can absorb.
- `CLU-R07` Servers across regions federate through WAN gossip so jobs and evaluations can be replicated between peers.
- `CLU-R08` The leader server serializes all state machine changes through Raft apply; RPC writes on followers are forwarded to the leader.
- `CLU-R09` Bootstrap requires either an expected server count or retry-join addresses before the cluster elects a leader.
- `CLU-R10` A drained or ineligible node keeps its allocations running until they are migrated or stopped by the drain deadline.

**Stories:**
- `CLU-UC01` [P1] Operator forms a 3-server cluster and clients join (CLU-R01, CLU-R02, CLU-R03, CLU-R09)
  - Given 3 servers with bootstrap expect 3, when they gossip and elect a leader, then clients can join and register nodes
- `CLU-UC02` [P2] Operator inspects cluster health via autopilot (CLU-R05, CLU-R06)
  - Given a healthy 3-server cluster, when health is queried, then failure tolerance 1 and healthy true are reported
- `CLU-UC03` [P3] Dead server is removed automatically (CLU-R05)
  - Given a server that stops responding past the threshold, when autopilot cleans up, then it is removed from Raft peers

## Non-functional
- `NF01` All cluster state changes are committed through Raft; only the leader applies writes and followers replicate the log.
- `NF02` Evaluation and scheduling run asynchronously through a worker pool, so job submission returns before placement finishes.
- `NF03` A scheduling decision must satisfy every hard constraint and fit within node CPU, memory, device and network resources before an allocation is created.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream hashicorp/nomad at commit d7d6b9c2844222284be750cc647d8c363498c5b4 on branch main, Community Edition.
- `A02` Enterprise-only behavior (fine-grained namespace RBAC, audit logging, Vault/Consul cluster restrictions) is out of scope.
- `A03` The job submitter is represented by ACL capabilities; authentication transport (TLS, mTLS) is a deployment concern.

## Constraints
- **team**: Nomad open-source community (hashicorp/nomad maintainers)
- **deadline**: na: community open-source project without a fixed delivery deadline
- **budget_monthly**: na: self-hostable open-source codebase; cost is limited to the operator's own infrastructure
- **infra_allowed**: ['go toolchain to build from source', 'serf+raft server cluster (ports 4647/4648)', 'docker, containerd, exec or raw_exec task drivers on clients', 'optional consul for service discovery']
- **infra_forbidden**: ['external database required for cluster state (Raft log is authoritative)', 'kubernetes api server as a scheduling dependency']

## Technical plan
- **backend**: Go single binary split into nomad server (Raft FSM + scheduler) and nomad client agent
- **consensus**: embedded Raft log for cluster state with Serf gossip for membership; no external datastore (constraints.infra_forbidden)
- **api**: HTTP/JSON API plus CLI; clients and servers also exchange RPC over the Serf/Raft ports
- **drivers**: task drivers: docker, containerd, exec, raw_exec, java, qemu and mock for tests
- **tenancy**: namespaces with quotas plus ACL tokens, policies and roles
- `D01` All cluster state is replicated through an embedded Raft log; servers form a Serf gossip ring for membership only
  - because: an orchestrator must not depend on an external database for its own state; Raft gives consensus and replayable FSM application (constraints.infra_forbidden)
  - rejected: external sql/kv datastore as the source of truth
  - accepted_loss: server state is bounded by Raft log compaction and snapshotting
  - revisit_when: state size outgrows practical Raft snapshot sizes
- `D02` Jobs are declarative specs compiled by the scheduler into allocations placed on eligible nodes honoring constraints, affinities, spreads and quotas
  - because: placement must be deterministic and auditable; every rejected node produces an evaluation record (SCH-R01, SCH-R04, SCH-R08)
  - rejected: imperative per-node assignment APIs
  - accepted_loss: scheduling is eventually consistent until evaluations settle
  - revisit_when: placement latency requires a different scheduling architecture
- `D03` Rolling updates run through UpdateStrategy with max_parallel, health checks, progress deadlines and auto_revert
  - because: production workloads need bounded blast radius and automatic rollback on unhealthy allocations (DEP-R04, DEP-R07)
  - rejected: stop-the-world redeploys of all allocations
  - accepted_loss: mixed-version allocation sets exist during the rollout window
  - revisit_when: canary analysis needs external metrics beyond Nomad health checks
- `D04` Multi-tenancy is enforced by namespaces carrying quotas, plus ACL tokens resolving policies and roles per request
  - because: shared clusters need hard resource ceilings and auditable authorization without per-job ACLs (NSC-R03, ACL-R03)
  - rejected: cluster-wide ACLs without namespace scoping
  - accepted_loss: namespace quota accounting adds bookkeeping to every allocation
  - revisit_when: fine-grained per-allocation quotas beyond namespace ceilings are required
- `D05` Task execution is abstracted behind drivers so the same job spec runs on docker, exec, qemu or raw_exec runtimes
  - because: workloads range from containers to binaries and VMs; driver isolation keeps core scheduling runtime-agnostic (JOB-R05, ALC-R02)
  - rejected: container-only scheduling
  - accepted_loss: driver-specific features leak into task config blocks
  - revisit_when: a new runtime cannot be expressed inside the existing driver contract

## Data model
- **Job**: id, name, namespace, type, version, status, priority, region, datacenters, task_groups, periodic, parameterized_job, stop
  - namespace -> Namespace (many-to-one)
  - task_groups -> TaskGroup (one-to-many)
  - version -> JobVersion (one-to-many)
  - job_id -> Deployment (one-to-many)
  - job_id -> Allocation (one-to-many)
  - job_id -> Evaluation (one-to-many)
- **TaskGroup**: name, count, networks, update, reschedule, tasks
  - Job.task_groups membership -> Job (many-to-one)
  - tasks -> Task (one-to-many)
  - update -> UpdateStrategy (one-to-one)
  - reschedule -> ReschedulePolicy (one-to-one)
- **Task**: name, driver, config, resources, lifecycle
  - TaskGroup.tasks membership -> TaskGroup (many-to-one)
- **JobVersion**: version, job_snapshot
  - Job.version pointer -> Job (many-to-one)
- **Namespace**: name, description, quota, capabilities, meta, required_extra_claims, optional_extra_claims
  - namespace -> Job (one-to-many)
  - quota -> QuotaSpec (one-to-one)
- **QuotaSpec**: name, description, limits
  - limits -> QuotaLimit (one-to-many)
  - Namespace.quota -> Namespace (many-to-one)
- **QuotaLimit**: region, region_limit
  - embedded resources -> QuotaResources (one-to-one)
- **QuotaResources**: cpu, cores, memory_mb, memory_max_mb, devices, secrets_mb, storage, node_pools
- **ACLToken**: accessor_id, secret_id, policies, roles, namespaces, no_default_policy, type
  - policies -> ACLPolicy (many-to-many)
  - roles -> ACLRole (many-to-many)
  - namespaces -> Namespace (many-to-many)
- **ACLPolicy**: name, description, rules
  - policies -> ACLToken (many-to-many)
  - policies -> ACLRole (many-to-many)
- **ACLRole**: name, policies, description
  - policies -> ACLPolicy (many-to-many)
  - roles -> ACLToken (many-to-many)
- **Server**: name, region, datacenter, role, raft_state, serf_status
  - region -> Region (many-to-one)
- **Client**: name, node_id, datacenter, status, scheduling_eligibility, drain_strategy
  - node_id -> Node (many-to-one)
- **Region**: name
- **AutopilotState**: healthy, failure_tolerance, leader
  - leader -> Server (many-to-one)
- **Node**: id, name, datacenter, node_pool, status, attributes, resources, meta
  - node_id -> Allocation (one-to-many)
  - node_id -> Client (one-to-many)
  - node_id -> NodeDrain (one-to-many)
- **Allocation**: id, job_id, task_group, node_id, desired_status, client_status, deployment_status, reschedule_tracker
  - job_id -> Job (many-to-one)
  - task_group -> TaskGroup (many-to-one)
  - node_id -> Node (many-to-one)
  - Deployment.allocations membership -> Deployment (many-to-one)
  - AllocDeploymentStatus.canary -> AllocDeploymentStatus (one-to-many)
- **RestartPolicy**: attempts, interval, delay, mode
- **ReschedulePolicy**: attempts, interval, delay, delay_function, max_delay, unlimited
- **NodeDrain**: node_id, deadline, force
  - node_id -> Node (many-to-one)
  - Client.drain_strategy -> Client (many-to-one)
- **Deployment**: id, job_id, job_version, status, status_description, allocations, task_states, canaries, progress_deadline
  - job_id -> Job (many-to-one)
  - job_version -> JobVersion (many-to-one)
  - allocations -> Allocation (one-to-many)
  - deployment_id -> AllocDeploymentStatus (one-to-many)
- **UpdateStrategy**: max_parallel, min_healthy_time, healthy_deadline, progress_deadline, health_check, auto_revert, auto_promote, canary
- **AllocDeploymentStatus**: deployment_id, healthy, canary
  - deployment_id -> Deployment (many-to-one)
  - canary -> Allocation (many-to-one)
- **Constraint**: ltarget, rtarget, operand
- **Affinity**: name, weight, terms, preference
- **Spread**: attribute, weight, percentages
- **Evaluation**: job_id, status, quota_limit_reached
  - job_id -> Job (many-to-one)
  - quota_limit_reached -> Namespace (many-to-one)

## Contracts
- Contract `http_api` [http] jobs -> nomad_cli -> ui_browser -> automation_tool (JOB-R02, JOB-R06, NSC-R02, ACL-R02)
  - idempotency: job registration is keyed by job id+namespace; re-registering the same spec creates a new JobVersion without side effects (JOB-R02, JOB-R06)
- Contract `acl_enforcement` [http] acl -> jobs -> namespaces -> allocations (ACL-R01, ACL-R04, ACL-R06, ACL-R07, ACL-R09)
  - idempotency: every mutating request resolves token -> policies -> rules once per call; denials are deterministic per ACL rules (ACL-R04, ACL-R07)
- Contract `raft_replication` [event] cluster -> scheduling -> deployments -> jobs (CLU-R02, CLU-R03, CLU-R05, CLU-R06, CLU-R08)
  - idempotency: Raft log entries apply in order; FSM application is deterministic so followers converge to identical state (CLU-R03, CLU-R06)
  - on_failure: followers replay missed log entries or receive InstallSnapshot; a partitioned leader steps down on losing quorum (CLU-R05, CLU-R08)
- Contract `alloc_lifecycle` [event] allocations -> deployments -> scheduling (ALC-R03, ALC-R06, ALC-R08, ALC-R10, DEP-R08)
  - idempotency: client status updates are monotonic per allocation; desired vs client status reconciliation is idempotent (ALC-R03, ALC-R06)
  - on_failure: lost clients mark allocations failed and trigger ReschedulePolicy or deployment rollback per strategy (ALC-R08, DEP-R08)
- Contract `quota_gate` [job] namespaces -> scheduling (NSC-R03, NSC-R04, NSC-R06, SCH-R09, SCH-R10)
  - idempotency: quota usage is recomputed from live allocations per region; placement that would exceed a limit is rejected with an Evaluation record (NSC-R04, SCH-R09)
  - on_failure: evaluations that hit quota limits are blocked and re-queued when usage drops or the spec changes (NSC-R06, SCH-R10)

---
Gate status: OK
