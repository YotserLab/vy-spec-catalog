# Spec (generated; do not edit)

**Zeebe is a horizontally scalable, distributed workflow engine that executes BPMN processes and DMN decisions on partitioned event-sourced log streams with multi-tenant isolation.**  (size L)

**Users:** process_developer: Author of BPMN process and DMN decision models deployed to the engine and of expressions, listeners and job worker properties; job_worker: Client process subscribed to task types that activates jobs, executes work and reports results; task_worker: Client user or service that claims, assigns and completes Zeebe user tasks through the task API; tenant_admin: Administrator who manages tenants and their entity ownership in a multi-tenant deployment; tenant_api_token: Non-human client credential authorized per tenant for engine commands such as deploying, starting instances and publishing messages; cluster_operator: Operator who runs brokers, manages partitions, rebalancing, snapshots and cluster scaling

**Scope:** BPMN process deployment and versioning; process instance lifecycle and element state transitions; variables and FEEL expressions; job lifecycle with retries; timeouts; backoff and incidents; user task lifecycle with listeners and denial; message correlation and signal broadcast; timers; DMN decision evaluation; multi-tenancy and tenant-scoped authorization

**Out of scope:** Operate; Tasklist and Optimize webapps; Identity service internals; Optimize analytics; client SDKs and exporters; backup/restore internals; gateway REST/gRPC protocol details; frontend screens

## processes (PRC) - BPMN process definitions, deployments and versioning, process instance lifecycle, element state transitions, variables and cancellation in Zeebe.
- **ProcessDefinition**: bpmn_process_id, version, resource_name, checksum, tenant_id
- **Deployment**: deployment_key, resources, distributions, tenant_id
- **ProcessInstance**: process_instance_key, bpmn_process_id, version, business_key, status, tenant_id, variables
- **ElementInstance**: element_instance_key, element_id, element_type, flow_scope_key, state
- States ProcessInstance: activating -> activated -> completing -> completed | terminated | canceled
- States ElementInstance: activating -> activated -> completing -> completed | terminating -> terminated
- `PRC-R01` A deployment packages one or more BPMN process or DMN decision resources with checksums, is distributed to every partition, and becomes available once distribution completes on all of them.
- `PRC-R02` Each deployment of the same BPMN process id produces a new version; version tags can label versions for lookup.
- `PRC-R03` A process instance is created against a BPMN process id, optionally pinned to a specific process definition key and version, or resolved to the latest version.
- `PRC-R04` Instance creation accepts variables, fetch-variable references, start instructions, tags, a business key, a root process instance key and a tenant id.
- `PRC-R05` A process instance walks its BPMN elements through activating, activated, completing and completed states, with sequence flows connecting elements.
- `PRC-R06` Cancellation terminates a process instance and all of its child BPMN elements; a separate CANCELING record is written for audit purposes.
- `PRC-R07` Suspension buffers commands for the instance, suspends its jobs and subscriptions, then resumes them in order before the instance is fully resumed.
- `PRC-R08` Process variables form a document scoped to the process instance; child scopes can hold local variables that merge into the process instance document.
- `PRC-R09` Expressions in the process model are evaluated with the FEEL expression language against process variables.
- `PRC-R10` Execution listeners run as jobs before element activation or completion finishes; the element pauses until listener jobs complete.
- `PRC-R11` Boundary and event-subprocess elements are activated by events such as timers, messages, signals or errors correlated to the instance.
- `PRC-R12` Every state transition is written as an append-only log record processed by stream processors, so instances can be replayed and recovered after failure.
- `PRC-R13` Process instance migration moves an instance to a different process definition version at specified element mapping points.
- `PRC-R14` An element that fails evaluation or has no retries left raises an incident instead of silently failing.

**Stories:**
- `PRC-UC01` [P1] Developer deploys a BPMN process and starts an instance that runs to completion (PRC-R01, PRC-R02, PRC-R03, PRC-R05)
  - Given a valid BPMN resource, when it is deployed, then a new process definition version is created and distributed to all partitions
  - Given a deployed process, when an instance is created with variables, then the instance activates its start event and progresses through sequence flows to completion
- `PRC-UC02` [P1] Operator cancels a running instance including children (PRC-R06)
  - Given a running instance with active child elements, when cancel is called, then the instance and all children transition to terminated and a canceling record is logged
- `PRC-UC03` [P2] Operator suspends and resumes an instance without losing buffered commands (PRC-R07)
  - Given a running instance, when suspend is called, then jobs and subscriptions are suspended and incoming commands are buffered
  - Given a suspended instance, when resume is called, then buffered commands drain and jobs resume before the instance reports resumed
- `PRC-UC04` [P3] Developer migrates a long-running instance to a new process version (PRC-R13)
  - Given an active instance on an old version, when migration maps its current elements to the new version, then the instance continues on the new definition

## jobs (JOB) - Job lifecycle for worker tasks in Zeebe: activation with leases, retries with backoff, timeouts, error handling, incidents and job updates.
- **Job**: job_key, type, task_type, element_instance_key, retries, timeout, backoff, recurring_time, worker_lease, tenant_id, variables, headers
- States Job: activatable -> activated -> completed | failed -> activatable | timed_out | canceled
- `JOB-R01` A BPMN element that needs external work (service task, business rule task, script) creates a job with a task type, retries, timeout and retry backoff evaluated from expressions.
- `JOB-R02` Workers activate jobs for task types they subscribe to; activation assigns a lease that fences the job to that worker.
- `JOB-R03` A worker completes a job with a result; completion advances the owning element instance.
- `JOB-R04` When a worker fails a job with retries remaining, the job is retried immediately if no backoff is set or scheduled at received time plus retry backoff.
- `JOB-R05` When a job fails with zero retries left, an incident of type JOB_NO_RETRIES is raised on the element instance and the job is not retried.
- `JOB-R06` A worker can throw an error event by job type or error code so the process can handle it through BPMN error boundaries.
- `JOB-R07` A job that is not completed before its timeout is marked TIMED_OUT and becomes available for retry or incident handling.
- `JOB-R08` Job retries, timeout and priority can be updated while the job is active through update commands.
- `JOB-R09` A job can yield, returning itself to the activatable pool so other jobs get a chance before it is activated again.
- `JOB-R10` Job commands are rejected when the job is in the wrong state, the lease does not match, or the tenant does not own the resource.
- `JOB-R11` Fail commands validate and merge their variables into the element instance's variable document before the job is failed.
- `JOB-R12` Job activation supports batch activation so a worker can fetch many jobs of subscribed types in one request.
- `JOB-R13` Job types are free-form strings shared between BPMN job worker properties and the worker subscription; there is no central registry validation at runtime.

**Stories:**
- `JOB-UC01` [P1] Worker executes a service task job to completion (JOB-R01, JOB-R02, JOB-R03)
  - Given a process reaches a service task, when the element activates, then a job with the configured task type, retries and timeout is created
  - Given a subscribed worker activates the job, when it completes with a result, then the element continues and variables are merged
- `JOB-UC02` [P1] Failed job retries with backoff then raises an incident (JOB-R04, JOB-R05, JOB-R07)
  - Given a job fails with retries left and backoff set, when the failure is processed, then the job recurs at received time plus backoff
  - Given retries reach zero, when the job fails again, then a JOB_NO_RETRIES incident is raised and the instance waits for resolution
- `JOB-UC03` [P2] Worker signals a BPMN error through the job (JOB-R06)
  - Given a boundary error event on the element, when the worker throws an error with a matching code, then the process takes the error path instead of failing the job

## usertasks (UTK) - Zeebe user task lifecycle including creation, assignment, claiming, updates, task listeners and completion denial.
- **UserTask**: user_task_key, element_instance_key, assignee, candidate_groups, candidate_users, due_date, follow_up_date, priority, action, form_key, tenant_id, variables
- **UserTaskListener**: job_key, listener_id, task_listener_type
- States UserTask: creating -> created -> completing -> completed | canceling -> canceled
- `UTK-R01` When a BPMN user task element activates, the engine creates a user task record with assignee, candidate groups, candidate users, due date, follow-up date, priority and action properties.
- `UTK-R02` A user task can carry a form key or inline form definition that clients use to render the task.
- `UTK-R03` Users claim or self-assign tasks by setting themselves as assignee; claim is rejected when the task is already assigned to someone else.
- `UTK-R04` Completing a user task requires the task to be in created state and, when configured, the completer to be authorized for the task's candidates or assignee.
- `UTK-R05` A completion can carry variables that are merged into the process instance's variable document.
- `UTK-R06` Task listeners run as jobs on task lifecycle events such as assignment, completion and update; the user task command pauses until listener jobs finish.
- `UTK-R07` A task listener can deny a completion; the denial writes a completion-denied record and reverts the user task to created state.
- `UTK-R08` Canceling a user task follows a canceling state that allows canceling listeners to run before the task is canceled.
- `UTK-R09` User tasks support assignment and update commands that change assignee, candidate groups, candidate users, due dates and priority while the task is active.
- `UTK-R10` Job worker properties on user tasks (timeout, retries, backoff, headers) apply to the listener jobs spawned by the task.
- `UTK-R11` Zeebe engine user tasks are API-driven; tasklist-specific features like candidate filtering are left to clients consuming the task query API.

**Stories:**
- `UTK-UC01` [P1] Worker completes a user task and the process continues (UTK-R01, UTK-R04, UTK-R05)
  - Given a process reaches a user task with candidate group sales, when a user completes it with variables, then the task transitions to completed and variables merge into the instance
  - Given the task is not in created state, when complete is called, then the command is rejected
- `UTK-UC02` [P2] Task listener validates a completion and can deny it (UTK-R06, UTK-R07)
  - Given a completion listener that rejects the payload, when completion is requested, then the listener job runs and the task reverts to created with a completion-denied record
- `UTK-UC03` [P3] User claims and updates an assigned task (UTK-R03, UTK-R09)
  - Given a task with candidate users, when a candidate claims it, then the assignee is set to that user
  - Given an assigned task, when update changes the due date, then the task reflects the new due date

## events (EVT) - BPMN events in Zeebe: message correlation by name and key with TTL, signal broadcast, timers, errors and escalation handling.
- **Message**: name, correlation_key, time_to_live, message_id, variables, tenant_id
- **MessageSubscription**: element_instance_key, message_name, correlation_key, open
- **Signal**: signal_name, variables, tenant_id
- **Timer**: due_date, target_element_instance_key, repetitions, element_id
- States Message: published -> correlated | expired
- States Timer: created -> triggered | canceled | suspended -> resumed
- `EVT-R01` A message is published with a name, a correlation key, variables and a time-to-live; subscriptions match on name and correlation key.
- `EVT-R02` When a published message correlates to an open subscription, the subscribed element (typically a receive task or event-based gateway) is triggered with the message variables.
- `EVT-R03` A message that cannot correlate is buffered until its TTL expires and is then discarded.
- `EVT-R04` A message start event can start a process instance when a message with its name and correlation key is published; pending start requests track deduplication and expiry.
- `EVT-R05` Message correlation can cross partitions, using correlation-key locks so concurrent publishers and subscribers stay consistent.
- `EVT-R06` A signal is broadcast by name to all subscribed catch or boundary signal events across instances of the tenant.
- `EVT-R07` A timer records a due date and target element instance; when the due date passes, a TRIGGER command fires the timer's element.
- `EVT-R08` Timers support repetitions and are suspended and resumed together with their process instance.
- `EVT-R09` An error thrown by a job or raised by an element triggers error boundary events on the matching scope; an unhandled error raises an incident.
- `EVT-R10` Escalation events propagate to a parent scope when a child scope cannot handle them, following the BPMN escalation hierarchy.
- `EVT-R11` Event subprocesses and boundary events register subscriptions when their scope activates and close them when it completes or terminates.

**Stories:**
- `EVT-UC01` [P1] Process waits on a message that arrives later and continues (EVT-R01, EVT-R02, EVT-R03)
  - Given a receive task subscribed to name payment with correlation key order-1, when a message with that name and key is published, then the receive task completes with the message variables
  - Given no subscription matches, when a message is published, then it is buffered until its TTL expires
- `EVT-UC02` [P1] Incoming message starts a new process instance via message start event (EVT-R04, EVT-R05)
  - Given a process with a message start event, when a matching message is published, then a new instance starts with the message variables
- `EVT-UC03` [P2] Timer fires after a delay and triggers a boundary event (EVT-R07, EVT-R08)
  - Given an intermediate timer with a due date, when the due date passes, then the timer triggers and the process continues on the timer path
- `EVT-UC04` [P3] Signal broadcasts to all subscribed instances (EVT-R06)
  - Given several instances wait on signal name shutdown, when the signal is broadcast, then every matching subscription is triggered

## decisions (DEC) - DMN decision definitions and evaluation in Zeebe, decision requirements graphs, called decisions and decision result variables.
- **DecisionDefinition**: decision_id, decision_name, decision_version, decision_requirements_id, tenant_id
- **DecisionRequirements**: decision_requirements_id, decision_requirements_key, dmn_xml, tenant_id
- **DecisionEvaluation**: decision_instance_key, decision_id, decision_requirements_key, result, evaluated_decisions
- States DecisionEvaluation: evaluating -> evaluated | failed
- `DEC-R01` DMN decision requirements XML is deployed like process resources and yields versioned decision definitions identified by decision id and version.
- `DEC-R02` A business rule task with decisionId evaluates the referenced decision using input variables mapped to decision inputs.
- `DEC-R03` Decision evaluation uses the FEEL expression language for input entries, output entries, literal expressions and unary tests.
- `DEC-R04` A called decision element evaluates a nested decision inside the same decision requirements graph and maps its outputs.
- `DEC-R05` The evaluation result is exposed to the process as the decision result variable, typically a JSON object keyed by output names.
- `DEC-R06` Result variable mappings copy selected outputs into named process variables using value expressions.
- `DEC-R07` A decision evaluation that fails raises an incident of type CALLED_DECISION_ERROR or DECISION_EVALUATION_ERROR on the element instance.
- `DEC-R08` Decision definitions are tenant-scoped like process definitions; evaluations resolve within the caller's tenant.
- `DEC-R09` Deploying a decision requirements document validates the DMN XML and rejects invalid definitions.

**Stories:**
- `DEC-UC01` [P1] Process evaluates a DMN decision and branches on the result (DEC-R01, DEC-R02, DEC-R05, DEC-R06)
  - Given a deployed decision requirements with a decision, when a business rule task references it, then the decision evaluates with mapped inputs
  - Given the evaluation completes, when result mappings apply, then the selected outputs become process variables the gateway can evaluate
- `DEC-UC02` [P2] Nested decision calls compose a decision requirements graph (DEC-R04)
  - Given a decision that calls another decision in the same requirements, when the parent evaluates, then the child decision is evaluated first and its outputs feed the parent
- `DEC-UC03` [P3] Invalid decision evaluation surfaces as an incident (DEC-R07)
  - Given a decision whose expression fails, when evaluated, then an incident is raised and the element waits for resolution instead of silently failing

## tenants (TEN) - Multi-tenancy in Zeebe: tenant-owned resources, tenant checks on commands, tenant management and authorization integration.
- **Tenant**: tenant_id, name, entities
- **TenantEntity**: tenant_id, entity_type, entity_key
- States Tenant: active -> deleted
- `TEN-R01` Every tenant-owned record carries a tenant id; the default tenant identifier is used when no tenant is specified.
- `TEN-R02` Commands against tenant-owned resources are checked so a caller can only act on resources of tenants it is authorized for.
- `TEN-R03` Deployments, process definitions, decision definitions, process instances, user tasks, messages and signals are all tenant-scoped.
- `TEN-R04` A tenant can be created, updated and deleted; deleting a tenant removes its entity associations.
- `TEN-R05` Tenants are associated with owned entities through tenant-entity mappings that authorize resource access.
- `TEN-R06` Resource lookups resolve within the caller's tenant, so identical BPMN process ids in different tenants are independent.
- `TEN-R07` Tenant checks run as command preconditions; violations reject the command with an authorization error rather than partially applying it.
- `TEN-R08` Authorization decisions can be delegated to an external identity service, keeping the engine independent of user management.
- `TEN-R09` Cluster-level operations such as rebalancing and partition scaling are not tenant-scoped.

**Stories:**
- `TEN-UC01` [P1] Two tenants run the same process id independently (TEN-R01, TEN-R03, TEN-R06)
  - Given two tenants each deploy a process with id order-process, when instances are created per tenant, then each tenant's instances use its own definition versions
- `TEN-UC02` [P2] Admin manages tenant lifecycle and entity ownership (TEN-R04, TEN-R05)
  - Given a tenant, when entities are assigned to it, then commands by authorized callers on those entities pass tenant checks
- `TEN-UC03` [P2] Unauthorized cross-tenant command is rejected (TEN-R02, TEN-R07)
  - Given a caller authorized only for tenant A, when it cancels an instance of tenant B, then the command is rejected with an authorization error

## Non-functional
- `NF01` Every state change is appended to a partitioned, replicated event log and applied to in-memory state through stream processors, so instances survive broker restarts via log replay and snapshots.
- `NF02` Commands are processed per partition key, giving deterministic ordering within a process instance while allowing horizontal scaling across partitions.
- `NF03` Expressions are evaluated with the FEEL language against scoped process variables; failed evaluations raise incidents rather than corrupting state.
- `NF04` Jobs are activated in batches per subscribed task type with worker leases that fence stale completions.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream camunda/camunda (Zeebe engine core) at commit b90909c169bc9aa8f716e9fd0f3444cab5e81d26 on branch main; coverage is partial.
- `A02` Camunda 8 Web Modeler, Operate and Tasklist applications and the Identity service are out of scope; only engine behavior is specified.
- `A03` Compensation events, ad-hoc subprocesses, cases and agent definitions exist in the codebase but are not covered by the extracted rules.

## Constraints
- **team**: Camunda GmbH and the camunda/camunda open-source community
- **deadline**: na: commercial-backed open-source engine; releases follow Camunda's roadmap, not a fixed deadline
- **budget_monthly**: na: self-hostable engine; cost is limited to the operator's own cluster infrastructure
- **infra_allowed**: ['zeebe brokers forming a partitioned replicated log cluster', 'rocksdb local state per broker', 's3-compatible or filesystem snapshot storage', 'grpc gateway for clients']
- **infra_forbidden**: ['kafka as the internal log store (Zeebe uses its own replicated log)', 'vendor-hosted-only control plane required at runtime']

## Technical plan
- **language_runtime**: Java monorepo (camunda/camunda) covering Zeebe engine, gateway and clients
- **engine_core**: stream processor: command processors validate and append records; event appliers fold them into state (PRC-R12)
- **state_store**: RocksDB per partition holding the materialized engine state
- **cluster_log**: partitioned replicated append-only log; per-partition-key ordering gives deterministic instance order (NF02)
- **gateway**: gRPC gateway exposing commands and queries to job workers, task workers and operations clients
- **expression_language**: FEEL for process variables, DMN decision tables and result mappings (NF03)
- **tenancy**: tenant_id carried on every tenant-owned record, enforced as command preconditions (TEN-R01, TEN-R07)
- `D01` The engine is an event-sourced state machine: every transition is an append-only log record replayed into RocksDB state
  - because: instances survive broker restarts via log replay and snapshots, and ordering per partition key is deterministic (NF01, NF02, PRC-R12)
  - rejected: direct mutable state updates without a replicated log
  - accepted_loss: every command pays log append plus stream processing latency
  - revisit_when: workloads need synchronous read-your-writes semantics the log cannot provide
- `D02` External work is modeled as jobs with worker leases, retries, backoff, timeouts and incidents
  - because: leases fence stale workers and zero-retry failures raise JOB_NO_RETRIES incidents instead of silent loss (JOB-R02, JOB-R04, JOB-R05, JOB-R07, NF04)
  - rejected: synchronous in-engine execution of service tasks
  - accepted_loss: job latency depends on worker poll cycles and backoff schedules
  - revisit_when: sub-millisecond task execution becomes a requirement
- `D03` Multi-tenancy is enforced as command preconditions with tenant_id on every tenant-owned record
  - because: cross-tenant commands are rejected before mutation, keeping identical process ids independent per tenant (TEN-R01, TEN-R02, TEN-R06, TEN-R07)
  - rejected: row-level security filters applied after command processing
  - accepted_loss: every command and record carries tenant resolution overhead
  - revisit_when: a deployment mode without tenant isolation is needed
- `D04` FEEL is the single expression language for variables, DMN tables and result mappings
  - because: one evaluator covers process expressions, decision evaluation and output mapping, and failures raise incidents rather than corrupting state (NF03, PRC-R09, DEC-R03, DEC-R06)
  - rejected: per-feature expression languages (JUEL, SpEL, custom)
  - accepted_loss: FEEL coverage limits which expressions are expressible
  - revisit_when: a required expression feature is missing from FEEL
- `D05` Message correlation matches on name plus correlation key with a TTL buffer, coordinated across partitions by correlation-key locks
  - because: publishers and subscribers on different partitions stay consistent and uncorrelated messages expire cleanly (EVT-R01, EVT-R03, EVT-R05)
  - rejected: per-partition independent correlation without cross-partition locking
  - accepted_loss: correlated messages may wait for their subscription partition
  - revisit_when: message volumes make correlation-key locking a bottleneck

## Data model
- **ProcessDefinition**: bpmn_process_id, version, resource_name, checksum, tenant_id
  - Deployment.resources (PRC-R01) -> Deployment (many-to-one)
  - ProcessInstance.bpmn_process_id+version -> ProcessInstance (one-to-many)
  - tenant_id -> Tenant (many-to-one)
- **Deployment**: deployment_key, resources, distributions, tenant_id
  - resources -> ProcessDefinition (one-to-many)
  - resources (DEC-R01) -> DecisionRequirements (one-to-many)
  - tenant_id -> Tenant (many-to-one)
- **ProcessInstance**: process_instance_key, bpmn_process_id, version, business_key, status, tenant_id, variables
  - bpmn_process_id + version (PRC-R03) -> ProcessDefinition (many-to-one)
  - element instances (PRC-R05) -> ElementInstance (one-to-many)
  - tenant_id -> Tenant (many-to-one)
- **ElementInstance**: element_instance_key, element_id, element_type, flow_scope_key, state
  - process instance scope (PRC-R05) -> ProcessInstance (many-to-one)
  - Job.element_instance_key -> Job (one-to-many)
  - MessageSubscription.element_instance_key -> MessageSubscription (one-to-many)
  - Timer.target_element_instance_key -> Timer (one-to-many)
  - UserTask.element_instance_key -> UserTask (one-to-many)
- **Job**: job_key, type, task_type, element_instance_key, retries, timeout, backoff, recurring_time, worker_lease, tenant_id, variables, headers
  - element_instance_key -> ElementInstance (many-to-one)
  - UserTaskListener.job_key -> UserTaskListener (one-to-many)
  - tenant_id -> Tenant (many-to-one)
- **UserTask**: user_task_key, element_instance_key, assignee, candidate_groups, candidate_users, due_date, follow_up_date, priority, action, form_key, tenant_id, variables
  - element_instance_key -> ElementInstance (many-to-one)
  - lifecycle listeners (UTK-R06) -> UserTaskListener (one-to-many)
  - tenant_id -> Tenant (many-to-one)
- **UserTaskListener**: job_key, listener_id, task_listener_type
  - job_key -> Job (many-to-one)
- **Message**: name, correlation_key, time_to_live, message_id, variables, tenant_id
  - name + correlation_key (EVT-R01) -> MessageSubscription (one-to-many)
  - tenant_id -> Tenant (many-to-one)
- **MessageSubscription**: element_instance_key, message_name, correlation_key, open
  - element_instance_key -> ElementInstance (many-to-one)
  - message_name + correlation_key -> Message (many-to-one)
- **Signal**: signal_name, variables, tenant_id
  - tenant_id -> Tenant (many-to-one)
- **Timer**: due_date, target_element_instance_key, repetitions, element_id
  - target_element_instance_key -> ElementInstance (many-to-one)
- **DecisionRequirements**: decision_requirements_id, decision_requirements_key, dmn_xml, tenant_id
  - Deployment.resources (DEC-R01) -> Deployment (many-to-one)
  - decision_requirements_id -> DecisionDefinition (one-to-many)
  - tenant_id -> Tenant (many-to-one)
- **DecisionDefinition**: decision_id, decision_name, decision_version, decision_requirements_id, tenant_id
  - decision_requirements_id -> DecisionRequirements (many-to-one)
  - DecisionEvaluation.decision_id -> DecisionEvaluation (one-to-many)
  - tenant_id -> Tenant (many-to-one)
- **DecisionEvaluation**: decision_instance_key, decision_id, decision_requirements_key, result, evaluated_decisions
  - decision_id -> DecisionDefinition (many-to-one)
  - decision_requirements_key -> DecisionRequirements (many-to-one)
  - calling element instance -> ProcessInstance (many-to-one)
- **Tenant**: tenant_id, name, entities
  - tenant_id -> TenantEntity (one-to-many)
- **TenantEntity**: tenant_id, entity_type, entity_key
  - tenant_id -> Tenant (many-to-one)

## Contracts
- Contract `deployment_api` [http] processes -> decisions -> tenants -> process_developers (PRC-R01, PRC-R02, PRC-R03, DEC-R01, DEC-R09, TEN-R03)
  - idempotency: redeploying identical resources yields the same checksums; versions increment per process id (PRC-R01, PRC-R02, DEC-R01)
- Contract `job_activation` [queue] jobs -> job_worker_applications (JOB-R01, JOB-R02, JOB-R03, JOB-R04, JOB-R05, JOB-R06, JOB-R07, JOB-R10, JOB-R12)
  - idempotency: activation assigns a worker lease that fences duplicates; batch activation fetches many jobs per request (JOB-R02, JOB-R12)
  - on_failure: failed jobs retry with backoff or raise JOB_NO_RETRIES incidents; timed-out jobs become activatable again (JOB-R04, JOB-R05, JOB-R07)
- Contract `user_task_api` [http] usertasks -> task_worker_applications (UTK-R01, UTK-R02, UTK-R03, UTK-R04, UTK-R05, UTK-R06, UTK-R07, UTK-R08, UTK-R09)
  - idempotency: claim and complete are state-guarded; completing a non-created task is rejected (UTK-R03, UTK-R04)
  - on_failure: listener denial reverts the task to created via a completion-denied record (UTK-R07)
- Contract `message_publication` [event] events -> processes (EVT-R01, EVT-R02, EVT-R03, EVT-R04, EVT-R05, EVT-R06, EVT-R07)
  - idempotency: subscriptions match on name plus correlation key; duplicate correlation resolves to the open subscription (EVT-R01, EVT-R02)
  - on_failure: uncorrelated messages are buffered until TTL expiry then discarded (EVT-R03)
- Contract `decision_evaluation` [http] decisions -> processes (DEC-R02, DEC-R03, DEC-R04, DEC-R05, DEC-R06, DEC-R07, DEC-R08)
  - idempotency: evaluating the same inputs against the same decision version yields the same result (DEC-R02, DEC-R03)
  - on_failure: evaluation failures raise CALLED_DECISION_ERROR or DECISION_EVALUATION_ERROR incidents (DEC-R07, PRC-R14)
- Contract `tenant_authorization` [http] tenants -> processes -> jobs -> usertasks -> events -> decisions (TEN-R01, TEN-R02, TEN-R03, TEN-R05, TEN-R06, TEN-R07, TEN-R08)
  - idempotency: tenant checks are command preconditions; repeated checks are pure lookups (TEN-R02, TEN-R07)
  - on_failure: unauthorized cross-tenant commands are rejected with an authorization error before mutation (TEN-R02, TEN-R07)
- Contract `partitioned_log` [queue] ['processes', 'jobs', 'usertasks', 'events', 'decisions'] -> cluster_operators (PRC-R12, PRC-R05, PRC-R06, PRC-R07, JOB-R10)
  - idempotency: log records are append-only and replayed deterministically; snapshots bound replay length (PRC-R12, NF01)
  - on_failure: broker restart replays the log and re-applies snapshots; in-flight commands are retried by clients

---
Gate status: OK
