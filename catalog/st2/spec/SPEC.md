# Spec (generated; do not edit)

**Event-driven automation platform where sensors and external triggers fire rules that execute actions, with policies, workflows, inquiries and RBAC.**  (size L)

**Users:** system_admin: StackStorm administrator with the system_admin role who manages packs, users, policies and RBAC grants; pack_admin: User granted admin permissions scoped to specific packs who manages actions, rules, sensors and workflows of those packs; pack_user: User granted view/execute permissions scoped to specific packs who runs actions and sees executions; api_client: External program calling the st2 API or CLI to trigger executions, manage resources and query results; sensor_service: Internal sensor container process that polls or listens to external systems and publishes trigger instances; rules_engine: Internal component that matches trigger instances against enabled rules and enforces policy gates; workflow_runner: Internal runner (orquesta or action-chain) that executes workflow definitions as task graphs

**Scope:** action definitions bound to runner types with typed parameters and secret masking; liveaction and action execution lifecycle from request to terminal status with output records; trigger types, triggers and trigger instances emitted by sensors, timers, webhooks and external sources; rules that match trigger payloads via criteria operators and invoke actions with parameter rendering; policies (concurrency, concurrency by attribute, retry, delay) applied before execution; sensors with polling intervals and trigger type registration; orquesta/action-chain workflow executions and task executions with pause, resume and cancel; inquiries that pause executions pending operator responses; key-value datastore with system/user scopes, secret flag and TTL expiry; RBAC model with predefined system roles, permission grants, user assignments and remote group mappings

**Out of scope:** specific runner implementations (local, remote, http-request, python-script) beyond the runner contract; pack distribution, index and install mechanics; authentication backends themselves (LDAP, Keystone, etc.) and token issuance details; chatops (Hubot/Slack integrations), chatops commands and alias details; UI clients (st2web, contrib UIs) and CLI presentation; rule engine worker internals, message queue transport and scheduling internals

## actions (ACT) - Actions bound to runner types, and the liveaction/action-execution lifecycle from request to terminal status with ordered output.
- **Action**: name, ref, pack, enabled, entry_point, runner_type, parameters, output_schema
- **RunnerType**: name, enabled, runner_module
- **LiveAction**: status, action, parameters, context, delay
- **ActionExecution**: status, action, parameters, result, runner, trigger, rule, parent, children, web_url
- **ActionExecutionOutput**: execution_id, output_type, timestamp, data
- States ActionExecution: requested -> scheduled | delayed -> running -> succeeded | failed | timeout | canceled | abandoned
- `ACT-R01` Content resources such as actions are identified by pack.name, and the same name in different packs refers to different actions.
- `ACT-R02` Every action must reference an existing runner type, and executions are rejected when the runner type is disabled.
- `ACT-R03` An action may be disabled to prevent new executions while preserving existing execution history.
- `ACT-R04` Requesting an execution for an unknown action reference or a disabled action fails validation before anything is scheduled.
- `ACT-R05` An execution request may carry a non-negative delay in seconds; a delayed execution enters delayed status and is released when the delay elapses.
- `ACT-R06` Execution terminal statuses are succeeded, failed, timeout, canceled and abandoned, and no execution transitions out of a terminal status.
- `ACT-R07` Every execution record captures the action reference, resolved runner, parameters, provenance (trigger, rule) and parent/children links for nested runs.
- `ACT-R08` Parameters declared secret in the action or runner parameter schema are masked in API responses, stored output and inquiry results.
- `ACT-R09` The serialized execution parameters must fit within the operating system argument limit (about 131072 bytes minus a safety buffer).
- `ACT-R10` Execution output is appended as timestamped chunks per execution and can be read incrementally for tail-like behavior.
- `ACT-R11` Cancellation is allowed from requested, scheduled, delayed, running, pausing, paused and resuming states and proceeds through canceling to canceled.
- `ACT-R12` Runners that support it may pause a running execution (pausing then paused) and resume it (resuming back to running); inquiry prompts use the pending status.
- `ACT-R13` Execution queries may filter by status, action ref, rule ref, runner name, trigger and parent/child relationships.
- `ACT-R14` When a workflow action finishes, its own execution mirrors the workflow result status (succeeded, failed or the mapped workflow status).

**Stories:**
- `ACT-UC01` [P1] User requests an action execution and sees it reach a terminal status with result and output (ACT-R04, ACT-R05, ACT-R06, ACT-R07, ACT-R10)
  - Given an enabled action, when the user requests an execution with parameters, then a liveaction and execution record are created in requested or scheduled status
  - Given a running execution, when the runner finishes successfully, then the execution status becomes succeeded and the result is stored
  - Given an execution, when the user reads its output, then ordered output chunks are returned
- `ACT-UC02` [P1] User cancels a running execution (ACT-R11)
  - Given a running execution, when the user cancels it, then it transitions through canceling to canceled
  - Given a succeeded execution, when the user cancels it, then the request is rejected because the state is terminal
- `ACT-UC03` [P2] User executes an action with a delay (ACT-R05)
  - Given an execution request with delay 60, when created, then the execution stays delayed until the delay elapses
- `ACT-UC04` [P2] User inspects executions filtered by rule or status (ACT-R13, ACT-R08)
  - Given executions triggered by a rule, when the user filters by rule ref, then only those executions are returned with secrets masked

## rules (RUL) - Rules bind a trigger to an action with criteria matching over the trigger payload, and enforcement records persist match outcomes.
- **Rule**: name, ref, pack, type, trigger, criteria, action, enabled
- **TriggerType**: name, pack, payload_schema, parameters_schema
- **Trigger**: name, pack, type, parameters
- **TriggerInstance**: trigger, payload
- **RuleEnforcement**: trigger_instance, rule, status, execution
- `RUL-R01` A rule binds exactly one trigger reference to one action execution specification, and a disabled rule never fires.
- `RUL-R02` When a trigger instance arrives, only enabled standard-type rules subscribed to that trigger are evaluated.
- `RUL-R03` Rule criteria are key-value conditions evaluated against the trigger payload, and every declared condition must match for the rule to fire.
- `RUL-R04` Criteria support operators for equality, inequality, case-insensitive variants, containment, prefix and suffix, ordering comparison, regex and wildcard patterns, existence, time-of-day window and timestamp difference.
- `RUL-R05` Criteria keys may contain template expressions that are rendered with the trigger instance context before evaluation.
- `RUL-R06` A trigger is uniquely identified by pack, name and a hash of its parameters, so the same pack.name with different parameters yields distinct triggers.
- `RUL-R07` Trigger types declare payload and parameter schemas that producers and consumers rely on for contract checking.
- `RUL-R08` When a rule matches, an action execution is created carrying rule, trigger and trigger instance provenance.
- `RUL-R09` Rule enforcement records persist the outcome of each evaluation (matched, not matched or failed) per trigger instance and rule.
- `RUL-R10` Action parameters declared inside a rule are rendered as templates against the trigger payload before the execution is scheduled.
- `RUL-R11` Backstop-type rules exist for internal failure triggers and are not meant for regular user automation.
- `RUL-R12` Creating or updating a rule requires the referenced trigger and action to exist; invalid references are rejected at write time.
- `RUL-R13` External producers such as webhooks and timers create trigger instances for registered trigger types, and webhook names are normalized by stripping a trailing slash.

**Stories:**
- `RUL-UC01` [P1] User defines a rule that fires an action when a matching trigger instance arrives (RUL-R01, RUL-R02, RUL-R08, RUL-R12)
  - Given a trigger and an action, when the user creates a rule binding them, then the rule is stored enabled
  - Given a matching trigger instance, when the rules engine evaluates it, then an execution for the rule action is created
- `RUL-UC02` [P1] User filters trigger events with criteria before firing (RUL-R03, RUL-R04, RUL-R05)
  - Given a rule with criteria on the payload, when an instance arrives that fails one condition, then the rule does not fire
  - Given criteria using a template expression, when evaluated, then the expression is rendered with the trigger payload
- `RUL-UC03` [P2] User disables a noisy rule without deleting it (RUL-R01, RUL-R02)
  - Given an enabled rule, when the user disables it, then subsequent trigger instances do not fire it but history remains
- `RUL-UC04` [P3] Operator inspects why a rule did or did not fire (RUL-R09)
  - Given a trigger instance, when the operator queries enforcement records, then each evaluated rule shows its outcome

## policies (POL) - Policies gate action executions through pluggable policy types: concurrency, concurrency-by-attribute and retry on failure or timeout.
- **PolicyType**: resource_type, name, module, parameters, enabled
- **Policy**: name, ref, pack, resource_ref, policy_type, parameters, enabled
- `POL-R01` A policy applies to a resource reference (for example an action or rule ref) through a policy type that declares which resource type it governs.
- `POL-R02` Only enabled policies whose policy type is enabled are evaluated when an execution is requested.
- `POL-R03` A resource may have at most one policy of each policy type.
- `POL-R04` A concurrency policy compares the number of active executions of the target resource against a threshold; reaching the threshold either delays or cancels the new execution according to the configured action.
- `POL-R05` Concurrency-by-attribute policies group executions by selected parameter values so the threshold applies independently per attribute combination.
- `POL-R06` A retry policy re-schedules a failed or timed-out execution up to a configured maximum retry count, optionally after a delay, and is not applied to executions that are part of a workflow.
- `POL-R07` Policy application happens before scheduling and can mark the execution delayed, canceled or scheduled depending on the policy outcome.
- `POL-R08` Policies are identified by pack.name and reference their target via resource_ref; disabling a policy stops its enforcement while preserving the definition.

**Stories:**
- `POL-UC01` [P1] User attaches a concurrency policy to an action to cap parallel executions (POL-R01, POL-R03, POL-R04, POL-R07)
  - Given an action with a concurrency policy threshold 2 and delay action, when a third execution is requested while two are active, then the third is marked delayed
  - Given the same setup with cancel action, when a third execution is requested, then it is canceled instead of delayed
- `POL-UC02` [P2] User scopes concurrency per parameter attribute (POL-R05)
  - Given a concurrency-by-attribute policy on a host parameter, when executions for different hosts are requested, then each host may run up to the threshold independently
- `POL-UC03` [P2] User disables a policy temporarily (POL-R02, POL-R08)
  - Given an enabled policy, when the user disables it, then new executions are scheduled without the policy gate

## sensors (SEN) - Sensors are long-running pollers or listeners registered per pack that emit trigger instances for the rules engine.
- **SensorType**: name, ref, pack, artifact_uri, entry_point, trigger_types, poll_interval, enabled
- `SEN-R01` A sensor is identified by pack.name and declares the trigger types it is allowed to emit.
- `SEN-R02` Each sensor may define a polling interval that controls how often its poll method runs; sensors without polling run as event listeners.
- `SEN-R03` Only enabled sensors are loaded and scheduled by the sensor container.
- `SEN-R04` A sensor publishes trigger instances only for trigger types it declared at registration.
- `SEN-R05` Trigger instances emitted by sensors carry a payload validated against the trigger type payload schema when one exists.
- `SEN-R06` Sensor lifecycle is managed by the sensor container, which loads sensor code from the pack artifact and entry point.
- `SEN-R07` Disabling a sensor stops new trigger instances without deleting its definition or history.

**Stories:**
- `SEN-UC01` [P1] Sensor emits a trigger instance that fires a matching rule (SEN-R01, SEN-R03, SEN-R04, SEN-R05)
  - Given an enabled sensor polling every 30 seconds, when its poll detects a change, then a trigger instance is published for its declared trigger type
  - Given a matching enabled rule, when the rules engine receives the instance, then the rule's action execution is created
- `SEN-UC02` [P2] Operator disables a misbehaving sensor (SEN-R03, SEN-R07)
  - Given an enabled sensor, when the operator disables it, then the sensor container stops scheduling it

## workflows (WFL) - Orquesta and action-chain workflows run as executions composed of task executions over a graph, with pause, resume and cancel support.
- **WorkflowExecution**: action_execution, spec, graph, input, status, output, errors, start_timestamp, end_timestamp
- **TaskExecution**: workflow_execution, task_name, task_id, task_route, task_spec, status, result, delay, itemized, items_count, items_concurrency
- States WorkflowExecution: requested -> running -> succeeded | failed | canceled | paused
- States TaskExecution: requested -> scheduled -> running -> succeeded | failed | canceled
- `WFL-R01` A workflow execution is created for an action whose runner type is a workflow runner (orquesta or action-chain) and tracks the parent action execution.
- `WFL-R02` Workflow definitions describe a graph of tasks; each task execution records its task id, route and spec within the workflow execution.
- `WFL-R03` Workflow executions support pausing and resuming; a pausing request waits for active children before reaching paused.
- `WFL-R04` Canceling a workflow cancels its active task executions and reaches canceled once children settle.
- `WFL-R05` Task executions may be itemized to fan out over a list of items with a configurable concurrency limit.
- `WFL-R06` Workflow tasks may declare retry and delay behavior evaluated per task attempt.
- `WFL-R07` Workflow status is derived from task statuses: success requires all required tasks to succeed and failures propagate to the workflow result.
- `WFL-R08` Workflow output and errors are stored on the workflow execution and surfaced through the parent action execution result.
- `WFL-R09` The action execution of a workflow action mirrors the final workflow status (succeeded, failed or mapped status) when the workflow completes.
- `WFL-R10` Nested workflows are supported through child action executions linked by parent/children references.

**Stories:**
- `WFL-UC01` [P1] User runs a workflow action and follows task progress to completion (WFL-R01, WFL-R02, WFL-R07, WFL-R08, WFL-R09)
  - Given a workflow action, when executed, then a workflow execution and task executions are created and the parent action execution reflects progress
  - Given all required tasks succeed, when the workflow finishes, then status is succeeded and output is stored
- `WFL-UC02` [P1] User pauses and resumes a running workflow (WFL-R03)
  - Given a running workflow, when the user requests pause, then it transitions to pausing and then paused once active tasks settle
  - Given a paused workflow, when the user resumes it, then tasks continue
- `WFL-UC03` [P2] User cancels a workflow mid-run (WFL-R04)
  - Given a running workflow, when the user cancels it, then active task executions are canceled and the workflow reaches canceled
- `WFL-UC04` [P2] User runs an itemized task over a list (WFL-R05)
  - Given a task with items and items_concurrency 3, when the workflow reaches it, then items are processed with at most 3 concurrent child executions

## access (RBA) - Role-based access control with predefined system roles, resource-scoped permission grants, user assignments and remote group mappings.
- **Role**: name, description, system, permission_grants
- **PermissionGrant**: resource_uid, resource_type, permission_types
- **UserRoleAssignment**: user, role, source, is_remote
- **GroupToRoleMapping**: group, roles, enabled
- `RBA-R01` Permission checks are evaluated per user and per permission type against resource-scoped grants, not only at the UI layer.
- `RBA-R02` Roles aggregate permission grants; a user receives the union of permissions from all assigned roles.
- `RBA-R03` System roles such as system_admin, admin and observer are predefined and cannot be modified or removed.
- `RBA-R04` The system_admin role grants all permission types and its assignment cannot be revoked.
- `RBA-R05` Permission types are namespaced per resource type with list, view, create, modify, delete and execute-style operations plus an all-permission catch-all.
- `RBA-R06` Permission grants may target a specific resource uid or apply globally within a resource type.
- `RBA-R07` User role assignments are unique per user, role and source, and may be local (file or API) or remote (derived from auth backend groups).
- `RBA-R08` Remote group-to-role mappings translate auth backend group membership into local roles at authentication time.
- `RBA-R09` Group mappings can be disabled without deleting them, stopping future remote role resolution.
- `RBA-R10` Custom roles may be created to compose arbitrary permission grants for specific users or groups.

**Stories:**
- `RBA-UC01` [P1] Admin assigns a role to a user and the user gains its permissions (RBA-R02, RBA-R03, RBA-R07)
  - Given a user with no roles, when an admin assigns a role granting action execute on a pack, then the user can execute actions of that pack
  - Given the system_admin assignment, when an admin tries to revoke it, then the operation is rejected
- `RBA-UC02` [P1] Admin maps an auth backend group to roles (RBA-R08, RBA-R09)
  - Given a remote group mapped to a role, when a member authenticates, then they receive the mapped role permissions
  - Given the mapping is disabled, when members authenticate, then no roles are assigned from it
- `RBA-UC03` [P2] Admin creates a custom role with specific permission grants (RBA-R05, RBA-R06, RBA-R10)
  - Given a custom role with a pack-scoped grant, when assigned to a user, then the user gets only those permissions on that pack

## inquiry (INQ) - Inquiries pause an execution (typically via the inquirer runner) until an authorized responder submits answers, which then resume the execution.
- **Inquiry**: liveaction, status, schema, response, context
- States Inquiry: pending -> succeeded | failed | timeout
- `INQ-R01` An inquiry is tied to a liveaction whose runner supports interactive prompting and keeps the execution in pending status until answered.
- `INQ-R02` Responding to an inquiry requires the requester to hold the appropriate permission for the underlying action resource.
- `INQ-R03` Only one valid response is accepted; once the inquiry reaches a terminal status further responses are rejected.
- `INQ-R04` The response is validated against the inquiry schema before being accepted.
- `INQ-R05` On a valid response the liveaction is updated to succeeded and the runner resumes with the response as its result.
- `INQ-R06` Inquiries that are not answered before their timeout reach the timeout status and the execution ends accordingly.
- `INQ-R07` Secret-typed fields in the inquiry schema have their responses masked in execution output.

**Stories:**
- `INQ-UC01` [P1] Operator responds to an inquiry and the paused execution resumes (INQ-R01, INQ-R02, INQ-R04, INQ-R05)
  - Given a pending inquiry, when an authorized user submits a schema-valid response, then the inquiry succeeds and the execution resumes with the response
  - Given a user without permission, when they try to respond, then the request is rejected
- `INQ-UC02` [P2] Inquiry times out without a response (INQ-R06)
  - Given a pending inquiry past its timeout, when evaluated, then its status becomes timeout and the execution reflects the failure

## datastore (KVS) - Key-value datastore for sharing state between actions, scoped to system or per-user, with secret encryption and TTL expiry.
- **KeyValuePair**: scope, name, value, secret, expire_timestamp
- `KVS-R01` Key-value pairs are identified by scope and name, where scope is system or user and full scopes embed the owning context.
- `KVS-R02` Pairs flagged secret are encrypted at rest and decrypted only for authorized reads.
- `KVS-R03` A pair may carry an expire timestamp after which it is automatically removed by the datastore TTL index.
- `KVS-R04` Actions running as a user can read and write that user's scoped values, enabling per-user state sharing.
- `KVS-R05` System-scoped values are shared across users and require elevated permission to modify.

**Stories:**
- `KVS-UC01` [P1] Action stores and later retrieves a value in the datastore (KVS-R01, KVS-R04)
  - Given an action execution, when it writes key foo in user scope, then a later execution of the same user reads the stored value
- `KVS-UC02` [P2] Pair expires automatically (KVS-R03)
  - Given a pair with expire_timestamp in the past, when the datastore TTL sweep runs, then the pair is deleted

## Non-functional
- `NF01` Action parameters declared secret in the action or runner schema are masked in API responses, execution output and inquiry results.
- `NF02` Every persisted resource carries a deterministic reference (pack.name for content resources, uid) unique within its scope.
- `NF03` Execution records expose web_url links and support filtering by status, action ref, rule ref, runner and parent/child relationships.
- `NF04` Sensor polling uses a per-sensor configurable interval and only enabled sensors are scheduled.
- `NF05` Concurrency and cancellation state sets are explicit constants so delayed, cancelable and completed executions are unambiguous.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream StackStorm/st2 at commit d7293fed0f214e5f9599c2a81646503449ddce96 on branch master (MongoDB persistence era).
- `A02` Spec covers the rules/actions/sensors/workflows core; contrib runners and pack tooling are only modeled at their contract level.
- `A03` Execution internals such as message queues, worker pools and scheduling are described only through the observable execution lifecycle.

## Constraints
- **team**: StackStorm open-source community with Exchange Operators / maintainers
- **deadline**: na: community-driven releases, no fixed deadline
- **budget_monthly**: na: self-hosted open-source; infrastructure budget belongs to each adopter
- **infra_allowed**: ['Python 3 runtime', 'MongoDB for content persistence', 'RabbitMQ message queue', 'Redis', 'Orquesta/action-chain workflow runners', 'Docker containers for services']

## Technical plan
- **language**: Python 3 services (st2api, st2rulesengine, st2sensorcontainer, st2workflowengine, st2garbagecollector, st2timersengine, st2notifiers)
- **api**: st2api REST API plus st2client CLI and chatops
- **data**: MongoDB for content persistence (pymongo/mongoengine)
- **queue**: RabbitMQ via kombu for inter-service messaging
- **cache**: Redis for coordination and caching
- **workflows**: Orquesta and action-chain workflow runners executing task graphs
- **auth**: RBAC engine with local grants plus remote auth backends (LDAP, Keystone)
- **packaging**: Packs (pack.yaml metadata) distributing actions, rules, sensors and workflows
- `D01` Decouple producers from actions: sensors and external systems emit trigger instances that the rules engine matches against enabled rules, gated by policies
  - because: Automation sources and actions evolve independently; criteria matching and enforcement are centralized (RUL-R02, RUL-R08, POL-R02).
  - rejected: Direct action invocation by sensors and webhooks without a rule layer
  - accepted_loss: Every automation path pays the trigger-instance and enforcement-record overhead
  - revisit_when: Trigger volume makes the indirection a measurable bottleneck
- `D02` Execute actions through pluggable runner types and model workflows as task graphs (Orquesta/action-chain) over action executions
  - because: Runners isolate execution environments (local, remote, http-request) and workflows reuse the same execution lifecycle (ACT-R02, WFL-R01).
  - rejected: A single built-in executor for all automation steps
  - accepted_loss: Runner contract must be versioned and each runner duplicates lifecycle handling
  - revisit_when: A new execution substrate cannot be expressed by the runner contract
- `D03` Use pack.name as the content identity for actions, rules, sensors and policies, with RBAC grants scoped per pack
  - because: Packs are the distribution unit; scoping permissions and references by pack keeps multi-source content unambiguous (ACT-R01, RUL-R06, RBA-R05).
  - rejected: Globally unique flat names without pack namespaces
  - accepted_loss: Every content reference carries pack qualification and pack tooling is mandatory
  - revisit_when: Pack distribution model is replaced upstream
- `D04` Keep the datastore as an encrypted-at-rest key-value store with system/user scopes and TTL expiry
  - because: Actions need shared and per-user state without a schema; secrets are masked outside authorized reads (KVS-R01, KVS-R02, KVS-R05).
  - rejected: Per-action database schemas or unencrypted shared state
  - accepted_loss: No relational queries or transactions across keys
  - revisit_when: Workflows need cross-key atomic updates

## Data model
- **Role**: name, description, system, permission_grants
  - permission_grants -> PermissionGrant (one-to-many)
  - role -> UserRoleAssignment (one-to-many)
  - roles -> GroupToRoleMapping (one-to-many)
- **PermissionGrant**: resource_uid, resource_type, permission_types
- **UserRoleAssignment**: user, role, source, is_remote
  - role -> Role (many-to-one)
- **GroupToRoleMapping**: group, roles, enabled
  - roles -> Role (many-to-many)
- **Action**: name, ref, pack, enabled, entry_point, runner_type, parameters, output_schema
  - runner_type -> RunnerType (many-to-one)
  - action -> LiveAction (one-to-many)
  - action -> ActionExecution (one-to-many)
  - resource_ref -> Policy (one-to-many)
- **RunnerType**: name, enabled, runner_module
  - runner_type -> Action (one-to-many)
- **LiveAction**: status, action, parameters, context, delay
  - action -> Action (many-to-one)
  - status -> ActionExecution (one-to-one)
  - liveaction -> Inquiry (one-to-many)
- **ActionExecution**: status, action, parameters, result, runner, trigger, rule, parent, children, web_url
  - action -> Action (many-to-one)
  - rule -> Rule (many-to-one)
  - parent -> ActionExecution (one-to-many)
  - children -> ActionExecution (many-to-many)
  - execution_id -> ActionExecutionOutput (one-to-many)
  - execution -> RuleEnforcement (one-to-many)
  - action_execution -> WorkflowExecution (one-to-one)
- **ActionExecutionOutput**: execution_id, output_type, timestamp, data
  - execution_id -> ActionExecution (many-to-one)
- **KeyValuePair**: scope, name, value, secret, expire_timestamp
- **Inquiry**: liveaction, status, schema, response, context
  - liveaction -> LiveAction (many-to-one)
- **PolicyType**: resource_type, name, module, parameters, enabled
  - policy_type -> Policy (one-to-many)
- **Policy**: name, ref, pack, resource_ref, policy_type, parameters, enabled
  - policy_type -> PolicyType (many-to-one)
- **Rule**: name, ref, pack, type, trigger, criteria, action, enabled
  - trigger -> Trigger (many-to-one)
  - rule -> RuleEnforcement (one-to-many)
  - rule -> ActionExecution (one-to-many)
- **TriggerType**: name, pack, payload_schema, parameters_schema
  - type -> Trigger (one-to-many)
  - trigger_types -> SensorType (many-to-many)
- **Trigger**: name, pack, type, parameters
  - type -> TriggerType (many-to-one)
  - trigger -> TriggerInstance (one-to-many)
  - trigger -> Rule (one-to-many)
- **TriggerInstance**: trigger, payload
  - trigger -> Trigger (many-to-one)
  - trigger_instance -> RuleEnforcement (one-to-many)
- **RuleEnforcement**: trigger_instance, rule, status, execution
  - trigger_instance -> TriggerInstance (many-to-one)
  - rule -> Rule (many-to-one)
  - execution -> ActionExecution (many-to-one)
- **SensorType**: name, ref, pack, artifact_uri, entry_point, trigger_types, poll_interval, enabled
  - trigger_types -> TriggerType (many-to-many)
- **WorkflowExecution**: action_execution, spec, graph, input, status, output, errors, start_timestamp, end_timestamp
  - action_execution -> ActionExecution (many-to-one)
  - workflow_execution -> TaskExecution (one-to-many)
- **TaskExecution**: workflow_execution, task_name, task_id, task_route, task_spec, status, result, delay, itemized, items_count, items_concurrency
  - workflow_execution -> WorkflowExecution (many-to-one)

## Contracts
- Contract `trigger-dispatch` [event] sensors -> rules (s, e, n, s, o, r, s,  , p, u, b, l, i, s, h,  , o, n, l, y,  , d, e, c, l, a, r, e, d,  , t, r, i, g, g, e, r,  , t, y, p, e, s,  , -, >,  , S, E, N, -, R, 0, 4, ,,  , S, E, N, -, R, 0, 5, ;,  , r, u, l, e,  , m, a, t, c, h,  , c, r, e, a, t, e, s,  , e, x, e, c, u, t, i, o, n,  , -, >,  , R, U, L, -, R, 0, 8)
  - idempotency: Trigger instances are persisted before dispatch; rules match only enabled standard-type rules (RUL-R02, SEN-R04)
  - on_failure: Undelivered instances remain queued; enforcement records persist the evaluation outcome (RUL-R09)
- Contract `external-trigger-ingest` [http] external-systems -> rules (e, x, t, e, r, n, a, l,  , p, r, o, d, u, c, e, r, s,  , -, >,  , R, U, L, -, R, 1, 3, ;,  , t, r, i, g, g, e, r,  , i, d, e, n, t, i, t, y,  , b, y,  , p, a, c, k, ., n, a, m, e,  , +,  , p, a, r, a, m, e, t, e, r,  , h, a, s, h,  , -, >,  , R, U, L, -, R, 0, 6)
  - idempotency: Webhook and timer producers create trigger instances for registered triggers; duplicate instances evaluate idempotently (RUL-R13)
- Contract `action-execution-api` [http] actions -> api-client (e, x, e, c, u, t, i, o, n,  , l, i, f, e, c, y, c, l, e,  , a, n, d,  , t, e, r, m, i, n, a, l,  , s, t, a, t, u, s, e, s,  , -, >,  , A, C, T, -, R, 0, 6, ;,  , s, e, c, r, e, t,  , p, a, r, a, m, e, t, e, r,  , m, a, s, k, i, n, g,  , -, >,  , A, C, T, -, R, 0, 8, ;,  , o, u, t, p, u, t,  , c, h, u, n, k, s,  , -, >,  , A, C, T, -, R, 1, 0)
  - idempotency: Execution requests are validated against action ref, runner and delay; retries create new executions but cancellation is state-guarded (ACT-R04, ACT-R11)
- Contract `workflow-orchestration` [job] workflows -> actions (w, o, r, k, f, l, o, w,  , s, t, a, t, u, s,  , d, e, r, i, v, e, d,  , f, r, o, m,  , t, a, s, k,  , s, t, a, t, u, s, e, s,  , -, >,  , W, F, L, -, R, 0, 7, ;,  , p, a, u, s, e, /, r, e, s, u, m, e, /, c, a, n, c, e, l,  , -, >,  , W, F, L, -, R, 0, 3, ,,  , W, F, L, -, R, 0, 4)
  - idempotency: Workflow executions mirror their action execution; task retries and itemized fan-out are tracked per task (WFL-R06, WFL-R09)
  - on_failure: Failed or timed-out workflows reach a terminal status and cancel active children (WFL-R04, WFL-R07)
- Contract `inquiry-response` [http] inquiry -> api-client (r, e, s, p, o, n, s, e,  , v, a, l, i, d, a, t, e, d,  , a, g, a, i, n, s, t,  , s, c, h, e, m, a,  , -, >,  , I, N, Q, -, R, 0, 4, ;,  , t, i, m, e, o, u, t,  , r, e, a, c, h, e, s,  , t, e, r, m, i, n, a, l,  , s, t, a, t, u, s,  , -, >,  , I, N, Q, -, R, 0, 6, ;,  , s, e, c, r, e, t,  , f, i, e, l, d, s,  , m, a, s, k, e, d,  , -, >,  , I, N, Q, -, R, 0, 7)
  - idempotency: Only one valid response is accepted; terminal inquires reject further responses (INQ-R03)
- Contract `rbac-enforcement` [http] access -> api-client -> actions (u, n, i, o, n,  , o, f,  , a, s, s, i, g, n, e, d,  , r, o, l, e,  , g, r, a, n, t, s,  , -, >,  , R, B, A, -, R, 0, 2, ;,  , p, a, c, k, -, s, c, o, p, e, d,  , p, e, r, m, i, s, s, i, o, n,  , t, y, p, e, s,  , -, >,  , R, B, A, -, R, 0, 5, ;,  , r, e, m, o, t, e,  , g, r, o, u, p,  , m, a, p, p, i, n, g, s,  , -, >,  , R, B, A, -, R, 0, 8)
  - idempotency: Permission checks are pure evaluations per user, resource and permission type (RBA-R01, RBA-R02)

---
Gate status: OK
