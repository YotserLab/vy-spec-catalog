# Spec (generated; do not edit)

**Open-source container orchestration control plane that schedules workloads, reconciles desired state and enforces admission and RBAC over a REST API.**  (size L)

**Users:** cluster_admin: Operator who provisions and configures the control plane components (API server, scheduler, controller-manager); workload_owner: Developer or platform engineer who creates, updates and deletes workloads (deployments, jobs, pods) through the API; pod: Container workload managed by controllers; interacts with the API through a ServiceAccount and is subject to scheduling, admission and authorization; kubelet: Node agent that receives bound pods, reports pod status and enforces pod lifecycle locally; rbac_subject: Any authenticated identity (user, group or service account) whose requests are authorized by RBAC rules; scheduler: Control-plane component that assigns pending pods to nodes through the scheduling framework; controller: Reconciliation loop inside kube-controller-manager that drives owned objects toward desired state

**Scope:** Kubernetes object model: namespaced vs cluster-scoped resources, metadata (labels, annotations, ownerReferences, finalizers), resourceVersion concurrency, deletionTimestamp and graceful deletion; API server storage lifecycle: create/update/delete validation, status subresources, optimistic concurrency conflicts and watch/continue listing; Admission chain: mutating and validating webhooks plus built-in plugins (namespace lifecycle, resource quota, limit range, pod security, service account, default toleration seconds); Authorization: configured authorizer modes, union decision semantics, RBAC roles, bindings, subjects, aggregation rules and bootstrap policies; Scheduling framework: filter, score, reserve, permit, bind cycle, resource and affinity/taint fitting, preemption and node scoring weights; Controller reconciliation: workqueue rate limiting, leader election, garbage collection with cascading deletion policies and the core workload controllers (deployment, replicaset, job, daemonset, statefulset)

**Out of scope:** kubelet internals: container runtime, CNI networking, volume mounts and node-level enforcement details; etcd internals: storage engine, compaction and backend consistency guarantees; CRD and API extension authoring, aggregated API servers and apiextensions behavior; kubectl client behavior, YAML tooling, Helm charts and ecosystem operators; Cloud-provider-specific node lifecycle, CSI drivers and device plugins; Ingress controller implementations, service mesh and CNI plugin behavior; Kubernetes dashboard/UI and client-side tooling; The full PromQL-like surface: this spec covers only control-plane business semantics, not every controller in the monorepo

## objects (OBJ) - Kubernetes API object model and storage lifecycle - metadata validation, resourceVersion concurrency, graceful deletion with finalizers and cascading owner references.
- **ObjectMeta**: name, namespace, uid, resource_version, generation, labels, annotations, owner_references, finalizers, creation_timestamp, deletion_timestamp, deletion_grace_period_seconds
- **CustomResource**: api_version, kind, spec, status
- States ObjectMeta: active -> terminating -> deleted
- States CustomResource: created -> updated | deleted
- `OBJ-R01` Every object name must be a valid DNS subdomain of at most 253 characters; namespaced objects additionally require a namespace that is a valid DNS label.
- `OBJ-R02` Label keys and values are validated (name <= 63 chars, value <= 63 chars, alphanumeric plus - _ .); labels are used by selectors to associate objects.
- `OBJ-R03` An update carrying a stale resourceVersion is rejected with a conflict error (HTTP 409), implementing optimistic concurrency; unconditional updates bypass the check.
- `OBJ-R04` CreationTimestamp and UID are system-populated and read-only; a client may not set or change them.
- `OBJ-R05` Annotations are preserved on update by clients that do not own them; managedFields tracks which workflow owns which fields for apply/merge operations.
- `OBJ-R06` Setting a deletion request marks deletionTimestamp and the object enters graceful termination; the timestamp may be shortened but never unset or moved later.
- `OBJ-R07` An object with a non-empty finalizers list is not removed from storage even after deletionTimestamp passes; each finalizer must be cleared by its owner before deletion completes.
- `OBJ-R08` Finalizer entries may be removed in any order; once deletionTimestamp is set, finalizers can only be removed, never added.
- `OBJ-R09` Owner references form a dependency graph; deleting an owner with propagation policy Foreground blocks owner deletion until dependents are deleted, while Background deletes dependents after the owner is gone.
- `OBJ-R10` Propagation policy Orphan removes owner references from dependents so they survive the owner's deletion; orphanDependents and propagationPolicy may not both be set on a delete request.
- `OBJ-R11` Status subresources (e.g. /status) let controllers write status independently of spec; spec updates through the main resource must not overwrite status-owned fields.
- `OBJ-R12` A watch or list with a resourceVersion serves changes from that version; the server can send bookmarks to indicate progress without full object payloads.
- `OBJ-R13` An object's namespace must exist before namespaced objects are created in it, and objects in a namespace that is being terminated are rejected by admission.
- `OBJ-R14` server-side apply requires field ownership declared via managedFields; a field owned by another manager cannot be silently overwritten and conflicts surface as apply errors.
- `OBJ-R15` DeletionGracePeriodSeconds may only be shortened during graceful deletion; a zero value requests immediate deletion, bypassing the grace period.

**Stories:**
- `OBJ-UC01` [P1] Workload owner creates a namespaced object and later updates it with optimistic concurrency (OBJ-R01, OBJ-R03, OBJ-R04)
  - Given a new Pod named demo in namespace default, when POSTed to the pods endpoint, then it is stored with server-assigned UID, creationTimestamp and resourceVersion
  - Given an object at resourceVersion 5 edited concurrently, when an update with resourceVersion 4 arrives, then the API returns a 409 conflict
- `OBJ-UC02` [P1] Deleting an object with finalizers performs graceful termination before removal (OBJ-R06, OBJ-R07, OBJ-R08, OBJ-R15)
  - Given a Pod with a custom finalizer, when DELETE is issued, then deletionTimestamp is set and the object remains until the finalizer is removed
  - Given deletionTimestamp already set, when a client adds a new finalizer, then the update is rejected
- `OBJ-UC03` [P1] Cascading deletion removes dependent objects according to propagation policy (OBJ-R09, OBJ-R10)
  - Given a Deployment owning ReplicaSets owning Pods, when the Deployment is deleted with Background propagation, then dependents are deleted after the owner is removed
  - Given a delete with propagationPolicy Orphan, when the owner is removed, then dependents lose the ownerReference and keep running
- `OBJ-UC04` [P2] Controllers update status through the status subresource without touching spec (OBJ-R11)
  - Given a Deployment with spec.replicas=3, when the controller PATCHes status.availableReplicas, then spec fields remain unchanged and managedFields attribute the write to the status manager
- `OBJ-UC05` [P2] Clients list and watch objects incrementally using resourceVersion (OBJ-R03, OBJ-R12)
  - Given a list response with resourceVersion 42, when a watch starts at 42, then only changes after that version are delivered

## admission (ADM) - API server admission chain - ordering of mutating and validating plugins, webhook reinvocation semantics and built-in admission controls for namespaces, quotas, limits, pod security and service accounts.
- **MutatingWebhookConfiguration**: name, rules, failure_policy, reinvocation_policy, timeout_seconds, client_config
- **ValidatingWebhookConfiguration**: name, rules, failure_policy, timeout_seconds
- **AdmissionPlugin**: name, order, applies_to_resource
- `ADM-R01` Every mutating admission plugin runs before every validating plugin on a create or update; a rejection by any validating plugin aborts the request.
- `ADM-R02` Mutating webhooks run in lexical order of their configuration name and may be reinvoked if a later webhook changed the object; each webhook is reinvoked at most once per admission chain.
- `ADM-R03` A webhook with failurePolicy Fail rejects the request when the webhook endpoint is unreachable or times out; failurePolicy Ignore lets the request proceed.
- `ADM-R04` Webhook reinvocationPolicy IfNeeded makes a mutating webhook eligible for a second call only when an earlier mutation changed the object; Never means exactly one call.
- `ADM-R05` The namespace lifecycle plugin rejects creation of new objects inside a namespace whose phase is Terminating, preventing writes to a namespace being deleted.
- `ADM-R06` ResourceQuota admission rejects creates that would push namespace usage (pods, CPU, memory, counts) over any configured hard limit; quota checks apply to creates and to updates that increase usage.
- `ADM-R07` LimitRange admission injects default requests/limits and default resource values into pods that omit them, and rejects containers exceeding configured max constraints.
- `ADM-R08` The Pod Security admission plugin evaluates pods against a Pod Security Standard level (privileged, baseline, restricted); a violation returns a forbidden error unless the namespace or pod audit/warn annotations relax it.
- `ADM-R09` The ServiceAccount admission plugin automatically mounts the pod's service account token and injects environment variables unless automountServiceAccountToken is disabled.
- `ADM-R10` DefaultTolerationSeconds admission injects tolerations for node taints such as not-ready and unreachable into pods that do not declare them, using configured default durations.
- `ADM-R11` TaintNodesByCondition and NoExecute-style built-in behavior is complemented by the PodTolerationRestriction plugin which can forbid pods from tolerating arbitrary taints without explicit policy.
- `ADM-R12` Admission webhooks receive the full object plus oldObject on updates, operation type and namespace in AdmissionReview; a webhook response may patch the object or return allowed=false with a status message.
- `ADM-R13` The AlwaysAdmit/AlwaysDeny-style internal gates and the ordering guarantee mean a mutating webhook cannot observe validation failures of the same request; ordering is fixed: mutation chain completes before validation chain starts.
- `ADM-R14` A validating admission webhook cannot modify the object; only mutating webhooks and mutating plugins may alter it, and all mutations are visible to subsequent validators.
- `ADM-R15` CEL-based admission (ValidatingAdmissionPolicy) evaluates declarative rules over object fields at request time and returns violations as forbidden errors without external calls.

**Stories:**
- `ADM-UC01` [P1] Cluster admin registers mutating and validating webhooks that run in deterministic order (ADM-R01, ADM-R02, ADM-R03, ADM-R04)
  - Given a mutating webhook that adds a label and a validating webhook that requires it, when a pod is created, then the label is present when validation runs
  - Given webhook endpoint down with failurePolicy Fail, when a pod is created, then the API returns an error naming the webhook
- `ADM-UC02` [P1] Namespace-scoped resource quota and limit ranges shape pod creation (ADM-R06, ADM-R07)
  - Given a namespace quota of 10 pods and 10 already running, when an 11th pod is created, then admission rejects it with a quota exceeded error
  - Given a LimitRange default of 100m CPU, when a pod omits resources, then the pod spec is mutated with the defaults
- `ADM-UC03` [P1] Pod Security admission enforces the namespace Pod Security Standard (ADM-R08)
  - Given a namespace labeled pod-security.kubernetes.io/enforce=restricted, when a privileged pod is created, then admission rejects it
  - Given the same namespace with audit-only enforcement, when the privileged pod is created, then it is admitted and an audit event is recorded
- `ADM-UC04` [P2] ServiceAccount and toleration defaults are injected into pods automatically (ADM-R09, ADM-R10, ADM-R11)
  - Given a pod without automountServiceAccountToken=false, when created, then the service account token volume is mounted
  - Given a pod without tolerations, when created, then default tolerations for not-ready and unreachable are injected

## rbac (RBA) - Kubernetes authorization - configurable authorizer modes, union decision semantics, RBAC roles and bindings with subjects, aggregation rules, bootstrap policies and non-resource URLs.
- **Role**: rules, namespace
- **ClusterRole**: rules, aggregation_rule
- **RoleBinding**: role_ref, subjects, namespace
- **ClusterRoleBinding**: role_ref, subjects
- **PolicyRule**: verbs, api_groups, resources, resource_names, non_resource_urls
- **Subject**: kind (User, Group, ServiceAccount), name, namespace, api_group
- `RBA-R01` The API server evaluates configured authorization modes as a union of authorizers; the first authorizer returning Allow or Deny decides, and NoOpinion defers to the next.
- `RBA-R02` If every authorizer returns NoOpinion the request is denied; an authorizer returning Deny short-circuits later authorizers only when it is ordered first in the configured chain.
- `RBA-R03` Authorization modes are operator-configured (AlwaysAllow, AlwaysDeny, ABAC, Webhook, RBAC, Node); AlwaysAllow authorizes every request and AlwaysDeny authorizes none, including health probes unless exempted.
- `RBA-R04` A PolicyRule grants verbs (get, list, watch, create, update, patch, delete, deletecollection, impersonate, bind, escalate) over apiGroups/resources and optional resourceNames; empty lists mean all values in that dimension.
- `RBA-R05` A RoleBinding in namespace N can only reference a Role in N or a ClusterRole; it grants permissions only within namespace N regardless of the role's scope.
- `RBA-R06` A ClusterRoleBinding grants cluster-wide permissions; combined with Roles it is the only way to authorize non-namespaced resources.
- `RBA-R07` Subjects are Users, Groups or ServiceAccounts; a ServiceAccount subject is namespaced and identified by namespace plus name, and pods authenticate as their bound ServiceAccount.
- `RBA-R08` RBAC has escalation protections: a subject may not grant permissions it does not already hold (escalate verb) unless bound to a role that itself permits escalation.
- `RBA-R09` ClusterRoles support aggregationRule matching labels on other ClusterRoles; matching rules are merged into the aggregating role's rules automatically.
- `RBA-R10` nonResourceURLs in a rule match URL paths outside the API resource tree (e.g. /healthz, /metrics); a leading wildcard path segment matches any suffix.
- `RBA-R11` The Node authorizer restricts kubelet credentials to reading and writing only the resources of pods scheduled to that node and their related objects.
- `RBA-R12` Bootstrap ClusterRoles (system:*-*) are seeded at startup; system:masters is bound to cluster-admin, and controllers receive narrowly scoped roles like system:controller:deployment.
- `RBA-R13` RBAC evaluation is cached per authorizer with short TTLs; binding or role changes propagate to authorizers through watch-driven cache invalidation, not restarts.
- `RBA-R14` Impersonation headers (Impersonate-User, Impersonate-Group, Impersonate-Extra-*) let an authorized caller act as another subject; the impersonate verb must be granted on the target user resource.
- `RBA-R15` ResourceNames restrict a rule to specific object names; it only applies to get, update, patch, delete and watch-by-name style requests, not to list or create.

**Stories:**
- `RBA-UC01` [P1] Cluster admin grants namespace-scoped access via Role and RoleBinding (RBA-R04, RBA-R05, RBA-R07)
  - Given a Role allowing pods get/list in namespace apps, when bound to Group devs in apps, then members can list pods only in apps
  - Given the same binding, when a member tries to list pods in namespace prod, then the request is denied
- `RBA-UC02` [P1] Requests pass through the union authorizer chain and fail closed on NoOpinion (RBA-R01, RBA-R02, RBA-R03)
  - Given modes RBAC and Webhook configured, when RBAC returns NoOpinion, then the Webhook authorizer is consulted
  - Given all authorizers return NoOpinion, when any request arrives, then the API returns 403 Forbidden
- `RBA-UC03` [P2] ClusterRole aggregation composes permissions from labeled roles (RBA-R09)
  - Given ClusterRole admin with aggregationRule matching label rbac.example.com/aggregate-to-admin, when another ClusterRole carries that label with pods delete, then admin's effective rules include pods delete
- `RBA-UC04` [P2] ServiceAccount pods inherit only their bound permissions (RBA-R07, RBA-R12)
  - Given pod using ServiceAccount default in namespace apps, when it calls the API as that account, then it receives only permissions granted by bindings to system:serviceaccount:apps:default
- `RBA-UC05` [P3] Node authorizer confines kubelet credentials to node-scoped resources (RBA-R11)
  - Given a kubelet credential for node-1, when it requests a pod not scheduled on node-1, then the Node authorizer denies it

## scheduling (SCH) - Scheduler control-plane behavior - the filter/score/reserve/permit/bind cycle, node fit plugins (resources, affinity, taints), preemption on fit failure and weighted node scoring.
- **Pod**: spec.node_name, spec.node_selector, spec.affinity, spec.tolerations, spec.containers.resources, spec.priority, spec.priority_class_name
- **Node**: status.allocatable, status.conditions, spec.taints, spec.unschedulable
- **SchedulingCycle**: filter, score, reserve, permit, bind
- `SCH-R01` A pending pod without spec.nodeName enters the scheduling queue; once spec.nodeName is set the pod is skipped by the scheduler and owned by the kubelet on that node.
- `SCH-R02` Each scheduling cycle runs filter plugins (PreFilter, Filter, PostFilter) that eliminate infeasible nodes; if no node passes, the cycle fails with a structured fit-error diagnosis.
- `SCH-R03` PostFilter plugins may trigger preemption: victims with lower priority are nominated for eviction so the pending pod can be scheduled, respecting PodDisruptionBudget-like constraints where enabled.
- `SCH-R04` Scoring plugins assign each feasible node a score; node scores are weighted sums of plugin scores and the highest-scoring node becomes the bind target.
- `SCH-R05` Before binding, the scheduler assumes and reserves the pod's resources in its cache snapshot so concurrent cycles see updated usage and avoid double-booking.
- `SCH-R06` Permit plugins may delay binding; a permit wait holds the pod in the scheduling queue and other cycles must account for the reserved resources.
- `SCH-R07` NodeResourcesFit requires the sum of pod requests (init max plus sum of containers, adjusted for pod overhead) to fit within node allocatable minus existing pod requests; limits are not used for fit.
- `SCH-R08` Node affinity (required and preferred), nodeSelector and pod topology spread act as filter or score constraints that keep pods on or off matching nodes.
- `SCH-R09` A pod tolerates a node taint only if it declares a matching toleration with sufficient tolerationSeconds for NoExecute taints; untolerated taints make the node infeasible.
- `SCH-R10` spec.priority and priorityClassName influence both queue ordering and preemption victims; higher-priority pods preempt lower-priority ones.
- `SCH-R11` The final bind step runs bind plugins and issues a binding request; a failed bind returns the pod to the queue rather than marking it permanently unschedulable.
- `SCH-R12` Unschedulable pods stay Pending with events recording why (insufficient cpu, untolerated taint, affinity mismatch); they are retried when cluster state changes or backoff expires.
- `SCH-R13` VolumeBinding, VolumeZone and VolumeRestrictions plugins constrain scheduling to nodes where the pod's volumes can be attached or are accessible.
- `SCH-R14` InterPodAffinity and InterPodAntiAffinity rules make co-location or separation between pods a hard filter or a soft score depending on required vs preferred terms.
- `SCH-R15` The scheduler runs multiple workers in parallel with a per-node and per-pod cache snapshot; scheduling decisions are made against a consistent snapshot refreshed per cycle.

**Stories:**
- `SCH-UC01` [P1] Pending pod is scheduled onto the best feasible node (SCH-R01, SCH-R02, SCH-R04, SCH-R11)
  - Given a pod with no nodeName and resource requests fitting two nodes, when scheduling runs, then the pod is bound to the node with the highest weighted score
  - Given the bind call fails, when scheduling retries, then the pod returns to Pending without being dropped
- `SCH-UC02` [P1] Resource and taint constraints prevent infeasible placements (SCH-R07, SCH-R09)
  - Given a node with 500m allocatable CPU already requested, when a pod requests 600m, then no filter passes and the pod stays Pending with an insufficient-cpu event
  - Given a node tainted dedicated=gpu:NoSchedule, when a pod lacks the toleration, then the node is filtered out
- `SCH-UC03` [P1] High-priority pod preempts lower-priority victims when nothing fits (SCH-R03, SCH-R10, SCH-R12)
  - Given a high-priority pod that fits no node, when PostFilter runs, then lower-priority pods are nominated for eviction and the pod is scheduled
  - Given the preempted pod's owner recreates it, when it cannot fit, then it remains Pending with a fit-error event
- `SCH-UC04` [P2] Affinity and topology spread steer placement across zones and nodes (SCH-R08, SCH-R13, SCH-R14)
  - Given podAntiAffinity required against pods with label app=db, when a matching pod exists on every node, then the new pod cannot schedule
  - Given topologySpreadConstraints across zones, when scoring runs, then nodes in under-represented zones score higher

## controllers (CTR) - Controller reconciliation in kube-controller-manager - workqueue rate limiting, leader election, garbage collection with cascading policies, and the workload controllers for deployments, replicasets, jobs, daemonsets and statefulsets.
- **Controller**: name, workqueue, sync_handler, rate_limiter
- **ReplicaSet**: spec.replicas, spec.selector, status.replicas, status.ready_replicas
- **Deployment**: spec.replicas, spec.strategy, spec.revision_history_limit, status.conditions
- **Job**: spec.completions, spec.parallelism, spec.backoff_limit, spec.ttl_seconds_after_finished, spec.active_deadline_seconds
- **DaemonSet**: spec.template, spec.update_strategy
- **StatefulSet**: spec.service_name, spec.pod_management_policy, spec.update_strategy
- **GarbageCollector**: graph, attempt_to_delete
- **Pod**: phase, spec.node_name, status.container_statuses
- States Pod: pending -> running -> succeeded | failed | unknown
- States Deployment: progressing -> available | degraded -> progressing
- States ReplicaSet: scaling -> scaled
- States Job: active -> succeeded | failed
- `CTR-R01` Each controller watches owned resources through informers and enqueues affected keys into a rate-limited workqueue; sync failures requeue with exponential backoff up to a configured cap.
- `CTR-R02` With leader election enabled, only the Lease holder runs controller loops; losing the lease stops reconciliation and another replica takes over after lease expiry.
- `CTR-R03` The garbage collector builds a dependency graph from ownerReferences; an object whose owners are all deleted and that has no finalizers blocking it is deleted by the GC.
- `CTR-R04` Cascading deletion uses the owner's propagation policy: Orphan clears dependents' ownerReferences, Background deletes dependents after owner removal, Foreground adds a foregroundDeletion finalizer to the owner until dependents are gone.
- `CTR-R05` A ReplicaSet maintains spec.replicas pods matching its selector by creating missing pods and deleting surplus ones, respecting pod disruption constraints.
- `CTR-R06` A Deployment owns ReplicaSets; rolling update strategy scales up new ReplicaSet while scaling down old within maxSurge and maxUnavailable bounds, and records revision history up to revisionHistoryLimit.
- `CTR-R07` Deployment validation requires at least one of maxUnavailable or maxSurge to be non-zero; maxUnavailable may not exceed 100% of replicas.
- `CTR-R08` A Job creates pods until completions succeed pods are counted; pod failures count against backoffLimit and exceeding it marks the Job failed; parallelism caps concurrent pods.
- `CTR-R09` Job pod templates must use restartPolicy Never or OnFailure (not Always); podFailurePolicy can mark pods Failed without counting against backoffLimit.
- `CTR-R10` A Job with ttlSecondsAfterFinished is automatically deleted by the TTL controller a configurable time after it reaches a terminal condition (Complete or Failed).
- `CTR-R11` A DaemonSet ensures one pod per schedulable node matching its nodeSelector/nodeAffinity, tolerating taints per its update strategy (RollingUpdate or OnDelete).
- `CTR-R12` A StatefulSet provides stable pod names (ordinal suffixes), stable network identity via its governing Service, and ordered pod management (OrderedReady by default) plus RollingUpdate or OnDelete strategies.
- `CTR-R13` The namespace controller finalizes namespace deletion: on Terminating it deletes all namespaced resources, then removes its own finalizer to complete deletion.
- `CTR-R14` Controllers write status through status subresources using resourceVersion-aware updates; conflicts trigger requeue rather than blind overwrite.
- `CTR-R15` CronJob (batch/v1) creates Jobs on a schedule with concurrencyPolicy controlling overlap (Allow, Forbid, Replace) and startingDeadlineSeconds bounding missed schedules.

**Stories:**
- `CTR-UC01` [P1] ReplicaSet keeps the desired replica count of matching pods (CTR-R01, CTR-R05)
  - Given a ReplicaSet with replicas=3 and only 2 matching pods, when sync runs, then a third pod is created
  - Given a sync error, when the handler fails, then the key is requeued with exponential backoff
- `CTR-UC02` [P1] Deployment performs a rolling update within surge/unavailable bounds (CTR-R06, CTR-R07)
  - Given a Deployment updating image with maxSurge=1 and maxUnavailable=0, when sync runs, then a new ReplicaSet pod is created before any old pod is removed
  - Given maxSurge=0 and maxUnavailable=0, when validation runs, then the update is rejected
- `CTR-UC03` [P1] Garbage collection removes objects whose owners are gone (CTR-R03, CTR-R04)
  - Given Pods owned by a ReplicaSet deleted with Background propagation, when the GC observes missing owners, then the pods are deleted
  - Given a delete with Orphan propagation, when the owner is removed, then dependents remain with ownerReferences cleared
- `CTR-UC04` [P1] Job runs to completion or fails after backoff limit (CTR-R08, CTR-R09, CTR-R10)
  - Given a Job with completions=3 and backoffLimit=2, when three pods succeed, then the Job is marked Complete
  - Given three pod failures exceeding backoffLimit, when sync evaluates, then the Job is marked Failed
- `CTR-UC05` [P2] DaemonSet and StatefulSet provide per-node and ordered pod placement (CTR-R11, CTR-R12, CTR-R15)
  - Given a DaemonSet, when a new node joins, then a matching pod is scheduled onto it
  - Given a StatefulSet with 3 replicas, when pods are created, then they are named with ordinals 0,1,2 in order

## Non-functional
- `NF01` The API server serves every resource through REST endpoints backed by etcd; consistency-critical writes use optimistic concurrency with resourceVersion and return conflict errors instead of silent overwrites.
- `NF02` Scheduling is best-effort and non-transactional across nodes; a pod that cannot be placed stays Pending with a structured fit-error diagnosis instead of blocking other pods.
- `NF03` Controllers reconcile asynchronously through per-item rate-limited work queues with exponential backoff, so a failing item does not star out other items.
- `NF04` The control plane is horizontally replicated; only the elected leader runs controller-manager loops, coordinated through Lease objects.
- `NF05` Pod scheduling respects declared resource requests and limits; a pod is only bound when every enabled filter plugin accepts at least one node.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream kubernetes/kubernetes at commit 471bc4539b3d7d4d3d2e550e5048706be691615a on branch master; upstream defaults and version-gated behavior are taken as current.
- `A02` Coverage is partial by design: the core object lifecycle, admission, RBAC, scheduling and reconciliation paths are extracted; kubelet, etcd, CSI/CNI and peripheral controllers are out of scope.
- `A03` Rules describe control-plane semantics only; node-local enforcement (kubelet admission, runtime security) is treated as downstream of the API contract.

## Constraints
- **team**: na: upstream CNCF graduated project (kubernetes/kubernetes) maintained by a large contributor community; no fixed delivery team
- **deadline**: na: no fixed delivery deadline; continuous rolling releases cut from master
- **budget_monthly**: na: no budget; Apache-2.0 self-hosted control plane binaries
- **infra_allowed**: ['etcd v3 backend', 'container runtimes via CRI', 'CNI network plugins', 'kubelet node agents', 'any OS supported by the Go toolchain']
- **infra_forbidden**: ['serverless function platforms', 'a managed control-plane service as a runtime dependency']

## Technical plan
- **api**: kube-apiserver: Go REST server exposing every resource with watch/continue semantics over the storage layer
- **storage**: etcd v3 backend reached through the registry/storage interfaces (NF01)
- **scheduler**: kube-scheduler: filter/score/reserve/permit/bind plugin framework over an internal priority scheduling queue (NF02, NF05)
- **controllers**: kube-controller-manager: leader-elected reconciliation loops driving rate-limited workqueues (NF03, NF04)
- **nodes**: kubelet agents on worker nodes that execute bound pods through CRI runtimes and CNI plugins
- **authn_authz**: union authorizer chain (RBAC, Node, Webhook, ABAC modes) behind webhook/token authentication
- `D01` All resources are served through a REST API backed by etcd with resourceVersion optimistic concurrency
  - because: consistency-critical writes must conflict instead of silently overwriting (NF01, OBJ-R03, OBJ-R12)
  - rejected: last-write-wins storage without version checks
  - accepted_loss: every writer must handle 409 conflicts and retry
  - revisit_when: a transactional multi-object API is required
- `D02` Scheduling is best-effort and non-transactional: a pod that fits no node stays Pending with a structured diagnosis
  - because: scheduling must never block other pods on a single unplaceable pod (NF02, SCH-R02)
  - rejected: two-phase commit style atomic placement across the cluster
  - accepted_loss: bind-time resource reservation is cache-based, not a global lock (SCH-R05)
  - revisit_when: guaranteed placement semantics become a requirement
- `D03` Controllers reconcile asynchronously through per-item rate-limited workqueues with exponential backoff
  - because: a failing item must not starve other items in the same controller (NF03, CTR-R01)
  - rejected: synchronous reconciliation on every watch event
  - accepted_loss: convergence is eventual, not immediate
  - revisit_when: workloads need synchronous apply-style guarantees
- `D04` The control plane replicates horizontally; only the Lease holder runs controller-manager loops
  - because: leader election through Lease objects keeps exactly one reconciler active per controller (NF04, CTR-R02)
  - rejected: a single active controller-manager replica
  - accepted_loss: failover waits for lease expiry before another replica takes over
  - revisit_when: lease failover latency becomes user-visible
- `D05` Authorization is a union of configured authorizers evaluated in order, failing closed on NoOpinion
  - because: operators compose RBAC, Node, Webhook and ABAC modes without a single point of policy truth (RBA-R01, RBA-R02, RBA-R03)
  - rejected: one monolithic authorizer with hard-coded rules
  - accepted_loss: effective permissions are the union of all authorizers, harder to audit
  - revisit_when: a single-policy decision engine replaces the chain

## Data model
- **MutatingWebhookConfiguration**: name, rules, failure_policy, reinvocation_policy, timeout_seconds, client_config
- **ValidatingWebhookConfiguration**: name, rules, failure_policy, timeout_seconds
- **AdmissionPlugin**: name, order, applies_to_resource
- **Controller**: name, workqueue, sync_handler, rate_limiter
- **ReplicaSet**: spec.replicas, spec.selector, status.replicas, status.ready_replicas
  - spec.selector -> Pod (one-to-many)
  - metadata -> ObjectMeta (many-to-one)
- **Deployment**: spec.replicas, spec.strategy, spec.revision_history_limit, status.conditions
  - owner_references -> ReplicaSet (one-to-many)
  - metadata -> ObjectMeta (many-to-one)
- **Job**: spec.completions, spec.parallelism, spec.backoff_limit, spec.ttl_seconds_after_finished, spec.active_deadline_seconds
  - owner_references -> Pod (one-to-many)
  - metadata -> ObjectMeta (many-to-one)
- **DaemonSet**: spec.template, spec.update_strategy
  - spec.template -> Pod (one-to-many)
  - metadata -> ObjectMeta (many-to-one)
- **StatefulSet**: spec.service_name, spec.pod_management_policy, spec.update_strategy
  - owner_references -> Pod (one-to-many)
  - metadata -> ObjectMeta (many-to-one)
- **GarbageCollector**: graph, attempt_to_delete
  - graph -> ObjectMeta (many-to-one)
- **Pod**: phase, spec.node_name, spec.node_selector, spec.affinity, spec.tolerations, spec.containers.resources, spec.priority, spec.priority_class_name, status.container_statuses
  - spec.node_name -> Node (many-to-one)
  - metadata -> ObjectMeta (many-to-one)
- **ObjectMeta**: name, namespace, uid, resource_version, generation, labels, annotations, owner_references, finalizers, creation_timestamp, deletion_timestamp, deletion_grace_period_seconds
- **CustomResource**: api_version, kind, spec, status
  - metadata -> ObjectMeta (many-to-one)
- **Role**: rules, namespace
  - rules -> PolicyRule (one-to-many)
  - metadata -> ObjectMeta (many-to-one)
- **ClusterRole**: rules, aggregation_rule
  - rules -> PolicyRule (one-to-many)
  - metadata -> ObjectMeta (many-to-one)
- **RoleBinding**: role_ref, subjects, namespace
  - role_ref -> Role (many-to-one)
  - role_ref -> ClusterRole (many-to-one)
  - subjects -> Subject (many-to-many)
  - metadata -> ObjectMeta (many-to-one)
- **ClusterRoleBinding**: role_ref, subjects
  - role_ref -> ClusterRole (many-to-one)
  - subjects -> Subject (many-to-many)
  - metadata -> ObjectMeta (many-to-one)
- **PolicyRule**: verbs, api_groups, resources, resource_names, non_resource_urls
- **Subject**: kind (User, Group, ServiceAccount), name, namespace, api_group
- **Node**: status.allocatable, status.conditions, spec.taints, spec.unschedulable
  - spec.node_name -> Pod (one-to-many)
  - metadata -> ObjectMeta (many-to-one)
- **SchedulingCycle**: filter, score, reserve, permit, bind

## Contracts
- Contract `rest_api` [http] api_clients -> objects -> rbac (OBJ-R03, OBJ-R11, OBJ-R12, OBJ-R14)
  - idempotency: writes carry resourceVersion for optimistic concurrency; unconditional updates and deletes are idempotent by object name (OBJ-R03)
- Contract `admission_webhooks` [http] admission -> admission_webhook_endpoints (ADM-R01, ADM-R02, ADM-R03, ADM-R04, ADM-R12, ADM-R14)
  - idempotency: mutating webhooks may be reinvoked at most once per chain when an earlier mutation changed the object (ADM-R02, ADM-R04)
- Contract `pod_binding` [job] scheduling -> objects (SCH-R01, SCH-R02, SCH-R04, SCH-R05, SCH-R06)
  - idempotency: binding sets spec.nodeName once; a pod with nodeName set is skipped by later cycles (SCH-R01)
  - on_failure: unplaceable pods stay Pending with a structured fit-error diagnosis instead of blocking other pods (SCH-R02, NF02)
- Contract `controller_reconcile` [job] controllers -> objects (CTR-R01, CTR-R05, CTR-R06, CTR-R08, CTR-R11, CTR-R12, CTR-R14)
  - idempotency: sync handlers are level-based: reprocessing the same object converges to desired state (CTR-R01)
  - on_failure: sync failures requeue the item with exponential backoff capped by the rate limiter (CTR-R01, NF03)
- Contract `leader_election` [job] controllers -> etcd (CTR-R02)
  - idempotency: Lease acquisition is renewed on a TTL; only the current holder runs reconcile loops (CTR-R02, NF04)
  - on_failure: losing the lease stops reconciliation; another replica takes over after lease expiry (CTR-R02)
- Contract `cascading_deletion` [job] controllers -> objects (CTR-R03, CTR-R04, OBJ-R07, OBJ-R08, OBJ-R09, OBJ-R10)
  - idempotency: the garbage collector deletes an object only when all owners are gone and no finalizers block it (CTR-R03, OBJ-R07)
  - on_failure: objects with pending finalizers remain in Terminating until each finalizer owner clears its entry (OBJ-R07, OBJ-R08)
- Contract `rbac_evaluation` [http] rbac -> api_server (RBA-R01, RBA-R02, RBA-R04, RBA-R05, RBA-R06, RBA-R07, RBA-R13, RBA-R14)
  - idempotency: authorization is a pure per-request decision; role and binding changes propagate via watch-driven cache invalidation (RBA-R13)

---
Gate status: OK
