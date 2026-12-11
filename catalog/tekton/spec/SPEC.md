# Spec (generated; do not edit)

**Kubernetes-native CI/CD engine that runs containerized build steps declared as Tasks and Pipelines, executed as Pods with params, results, workspaces and remote resolution.**  (size L)

**Users:** cluster_admin: Platform operator who installs Tekton, configures feature flags, resolvers, service accounts and trusted resources; pipeline_author: Developer who writes and publishes Task, ClusterTask, Pipeline and ClusterPipeline definitions in git or the cluster; pipeline_operator: CI user who creates, monitors, cancels and retries TaskRuns and PipelineRuns through kubectl or API; ci_automation: CI/CD system or bot that submits PipelineRuns programmatically and reads status and results via the Kubernetes API; viewer: Read-only observer who inspects runs, logs, events and results without changing resources

**Scope:** Task and ClusterTask CRD model: steps, sidecars, params, results, workspaces, stepTemplate and volumes; TaskRun execution: taskRef/taskSpec resolution, retries, timeout, workspace binding, Pod creation and status conditions; Pipeline and ClusterPipeline CRD model: task DAG via runAfter, when expressions, params, matrix fan-out, finally tasks and results; PipelineRun execution: pipelineRef/pipelineSpec, granular timeouts, taskRunSpecs overrides, child TaskRuns and lifecycle control; Remote resolution of Tasks and Pipelines through resolvers (git, cluster, hub, bundle, http, cloud-events) and ResolutionRequest; Results contract: extraction from step output, size limits, interpolation syntax and aggregation into PipelineRun results; Extensibility: StepAction reusable step snippets and CustomRun/Run integration for custom task types

**Out of scope:** tektoncd/chains, tektoncd/triggers, tektoncd/results and other sibling controllers living in separate repositories; Tekton Dashboard UI internals and the tkn CLI command surface; Entrypoint binary implementation details beyond the container contract it enforces; Remote resolver implementations themselves (they are separate binaries); Conversion webhook and storage-version migration mechanics

## tasks (TSK) - Task and ClusterTask CRD model: ordered container steps, sidecars, params, results, workspaces and pod-level configuration.
- **Task**: name, namespace, spec
- **ClusterTask**: name, spec
- **TaskSpec**: steps, sidecars, params, results, workspaces, step_template, volumes, compute_resources
- **Step**: name, image, script, args, env, timeout
- **TaskParam**: name, type, default, description
- **TaskResult**: name, type, description, properties
- **WorkspaceDeclaration**: name, description, optional, mount_path
- `TSK-R01` A Task declares an ordered list of Steps that run sequentially inside a single Pod per TaskRun, with the workspace mounted under /workspace.
- `TSK-R02` A Task must declare at least one step; a TaskSpec with no steps fails validation.
- `TSK-R03` Params declared in spec.params must be supplied by the TaskRun unless they declare a default value.
- `TSK-R04` Param values are interpolated into step args, env vars, scripts, results and workspaces using the $(params.name) syntax, including array indexing for array params.
- `TSK-R05` Param types default to string; array and object param types are alpha features gated by feature flags.
- `TSK-R06` A Task may declare Results extracted from step output files and the termination message; result names must be unique within the Task.
- `TSK-R07` A Task may declare Sidecars that start before the steps and are terminated after the last step finishes.
- `TSK-R08` stepTemplate provides shared container settings (env, volumeMounts, securityContext, resources) inherited by every step unless overridden per step.
- `TSK-R09` A Task may declare Volumes that are mounted into the TaskRun Pod and referenced by steps and sidecars.
- `TSK-R10` A Task may declare required Workspaces that every TaskRun must bind to a concrete volume source.
- `TSK-R11` A step may set its own timeout; if unset the TaskRun-level timeout (default 60 minutes) applies to the whole run.
- `TSK-R12` ClusterTask is the cluster-scoped variant of Task, readable by all namespaces and intended for shared build definitions.
- `TSK-R13` Task results can be typed as string, array or object; non-string types are alpha features.
- `TSK-R14` A Task may declare compute resource requests and limits applied to the whole TaskRun Pod.

**Stories:**
- `TSK-UC01` [P1] Pipeline author defines a reusable build Task with params, steps and results (TSK-R01, TSK-R03, TSK-R06)
  - Given a Task with a required param and two sequential steps, when a TaskRun supplies the param, then both steps execute in order in one Pod
  - Given a Task declaring a result, when its step writes the result file, then the result is captured on the TaskRun status
- `TSK-UC02` [P2] Author shares a Task cluster-wide via ClusterTask (TSK-R12)
  - Given a ClusterTask defined once, when TaskRuns in different namespaces reference it, then all resolve the same definition
- `TSK-UC03` [P2] Author adds a sidecar service container to a Task (TSK-R07)
  - Given a Task with a database sidecar, when steps run, then the sidecar is available for the duration and stopped after the last step

## taskruns (TRN) - TaskRun execution lifecycle: resolving the Task, binding workspaces and params, running one Pod with retries and timeout, and reporting status.
- **TaskRun**: name, namespace, task_ref, task_spec, params, workspaces, retries, timeout, pod_template, status
- **TaskRunStatus**: conditions, task_spec, results, steps, sidecars, child_references
- **WorkspaceBinding**: name, empty_dir, persistent_volume_claim, config_map, secret, projected, csi
- States TaskRun: absent -> pending -> running -> succeeded | failed | cancelled | timed_out
- `TRN-R01` A TaskRun references its Task either by taskRef (name, optionally kind ClusterTask) or by an inline taskSpec; at most one of the two may be set.
- `TRN-R02` taskRef resolution fails the TaskRun with a resolution error when the named Task or ClusterTask does not exist or is forbidden by trusted-resources policy.
- `TRN-R03` Each TaskRun attempt runs in its own Pod whose name derives from the TaskRun name; the controller rewrites each step's entrypoint.
- `TRN-R04` retries declares how many additional attempts run after a failed attempt; the default is zero unless configured in config-defaults.
- `TRN-R05` timeout bounds each attempt; when unset it defaults to 60 minutes and expiry marks the attempt TaskRunTimeout.
- `TRN-R06` A TaskRun must bind every workspace declared by its Task to a volume source; unbound required workspaces fail validation.
- `TRN-R07` Workspace bindings support emptyDir, PersistentVolumeClaim, ConfigMap, Secret, projected volumes and CSI volumes.
- `TRN-R08` The Succeeded condition reports reasons including Started, Running, Succeeded, Failed, ToBeRetried, TaskRunCancelled, TaskRunTimeout, PodCreationFailed and validation/resolution failures.
- `TRN-R09` Setting spec.status to Cancelled requests cancellation; the controller deletes the backing Pod and marks the run cancelled.
- `TRN-R10` podTemplate customizes the TaskRun Pod with nodeSelector, tolerations, serviceAccountName, volumes and security settings.
- `TRN-R11` stepSpecs and sidecarSpecs (alpha) patch step and sidecar container fields at run time without editing the Task.
- `TRN-R12` status.taskSpec records the fully resolved Task spec and status.results records extracted results for downstream consumption.
- `TRN-R13` computeResources on the TaskRun override the Task's declared resource requests and limits.
- `TRN-R14` debug mode pauses step execution at breakpoints using a debug container and special commands.
- `TRN-R15` A TaskRun is namespaced; cluster-scoped access is only through ClusterTask references, and managedBy can delegate reconciliation to another controller.

**Stories:**
- `TRN-UC01` [P1] Operator triggers a TaskRun from a Task with params and workspace bindings (TRN-R01, TRN-R03, TRN-R06, TRN-R08)
  - Given a Task requiring a git workspace, when the TaskRun binds it to a PVC, then a Pod starts and steps execute sequentially
  - Given the Pod completes successfully, when status is read, then the Succeeded condition is true with reason Succeeded
- `TRN-UC02` [P1] Operator cancels a running TaskRun (TRN-R09, TRN-R08)
  - Given a running TaskRun, when spec.status is set to Cancelled, then the Pod is deleted and the condition reports TaskRunCancelled
- `TRN-UC03` [P2] Failed TaskRun is retried automatically (TRN-R04, TRN-R05, TRN-R08)
  - Given retries=2 and a failing step, when the first attempt fails, then up to two more attempts run before the run is marked Failed
- `TRN-UC04` [P3] Operator debugs a failing TaskRun interactively (TRN-R14)
  - Given debug enabled, when a step hits a breakpoint, then execution pauses until the operator continues or fails the step

## pipelines (PLN) - Pipeline and ClusterPipeline CRD model: DAG of tasks with runAfter ordering, when guards, params, matrix fan-out, finally tasks and declared results.
- **Pipeline**: name, namespace, spec
- **ClusterPipeline**: name, spec
- **PipelineSpec**: tasks, params, workspaces, results, artifacts, finally
- **PipelineTask**: name, task_ref, task_spec, run_after, when, retries, timeout, matrix, params, workspaces, pipeline_ref, pipeline_spec
- `PLN-R01` A Pipeline declares a graph of tasks; each task may force ordering through runAfter naming predecessor task names.
- `PLN-R02` Tasks whose dependencies are satisfied run in parallel; the graph is validated to be acyclic and all runAfter references must exist.
- `PLN-R03` A task may carry when expressions gating execution on param values, task statuses or results; false conditions skip the task.
- `PLN-R04` finally tasks always execute after all regular tasks finish, whether they succeeded or failed, and cannot declare runAfter.
- `PLN-R05` Params declared on the Pipeline must be supplied by the PipelineRun or declare defaults; they interpolate into task params via $(params.name).
- `PLN-R06` Matrix fans a task out into multiple TaskRuns, one per combination of parameter values; matrix param types must match the task's declared types.
- `PLN-R07` Pipeline results aggregate values from completed tasks and params using $(tasks.<task>.results.<name>) and $(params.<name>) expressions.
- `PLN-R08` Pipeline workspaces are declared once and bound per task through workspace mappings to the task's declared workspaces.
- `PLN-R09` Each task references a Task by taskRef or embeds a taskSpec; pipelineRef and pipelineSpec (alpha) nest a child Pipeline as a child PipelineRun.
- `PLN-R10` A Pipeline may declare OCI artifact inputs and outputs bound per task through artifact references.
- `PLN-R11` Per-task retries and timeout are configurable on each PipelineTask and apply to every TaskRun the task creates.
- `PLN-R12` ClusterPipeline is the cluster-scoped variant usable from any namespace, like ClusterTask.
- `PLN-R13` A Pipeline task that is skipped by when expressions does not block downstream tasks that depend only on its status being terminal.
- `PLN-R14` Task result and param references inside the Pipeline are validated at admission; references to undeclared or wrong-type values fail.

**Stories:**
- `PLN-UC01` [P1] Author defines a build-test-deploy Pipeline with ordered and parallel tasks (PLN-R01, PLN-R02, PLN-R05)
  - Given tasks build -> test -> deploy chained by runAfter, when the PipelineRun starts, then build and independent tasks run first and deploy waits for test
  - Given parallel tasks with no shared dependencies, when the run starts, then they execute concurrently
- `PLN-UC02` [P1] Author guarantees cleanup with finally tasks (PLN-R04)
  - Given a finally task, when a regular task fails, then the finally task still runs before the PipelineRun reports Failed
- `PLN-UC03` [P2] Author fans out tests across a matrix of versions (PLN-R06, PLN-R11)
  - Given a matrix over three Go versions, when the task runs, then three TaskRuns are created, one per version
- `PLN-UC04` [P2] Author aggregates task results into a Pipeline result (PLN-R07)
  - Given a task producing a commit-sha result, when the Pipeline completes, then the pipeline result exposes it via $(tasks.build.results.commit-sha)

## pipelineruns (PRN) - PipelineRun execution: resolving the Pipeline, scheduling child TaskRuns across the DAG, enforcing timeouts, lifecycle control and reporting aggregated status.
- **PipelineRun**: name, namespace, pipeline_ref, pipeline_spec, params, timeouts, task_run_template, task_run_specs, workspaces, artifacts, status
- **PipelineRunStatus**: conditions, pipeline_spec, task_runs, child_references, results, finally
- **TimeoutFields**: pipeline, tasks, finally
- States PipelineRun: absent -> pending -> running -> succeeded | completed | failed | cancelled | timed_out
- `PRN-R01` A PipelineRun references its Pipeline by pipelineRef (Pipeline or ClusterPipeline, optionally remote) or embeds a pipelineSpec; at most one may be set.
- `PRN-R02` Params supplied to the PipelineRun must satisfy the Pipeline's declared params; missing required params fail with ParameterMissing.
- `PRN-R03` timeouts.pipeline bounds the whole run and must be >= timeouts.tasks + timeouts.finally; task and finally timeouts bound their phases.
- `PRN-R04` spec.status=Cancelled cancels the run immediately; CancelledRunFinally and StoppedRunFinally let running tasks finish and still execute finally tasks.
- `PRN-R05` spec.status=PipelineRunPending postpones scheduling until the status is cleared, marking the run PipelineRunPending.
- `PRN-R06` The controller creates one child TaskRun per scheduled pipeline task (per matrix combination), named via taskRunTemplate naming and recorded in status.childReferences.
- `PRN-R07` The Succeeded condition reports reasons including Started, Running, Succeeded, Completed (with skipped tasks), Failed, Cancelled, PipelineRunPending, PipelineRunStopping and timeout variants.
- `PRN-R08` taskRunSpecs and taskRunTemplate patch fields (retries, timeout, podTemplate, stepSpecs, computeResources) on generated TaskRuns without editing the Pipeline.
- `PRN-R09` status.pipelineSpec records the resolved Pipeline definition and status.results exposes the Pipeline's declared results after completion.
- `PRN-R10` PipelineRun workspaces must bind every workspace the Pipeline declares, matching by name.
- `PRN-R11` Artifacts inputs on the PipelineRun must match names declared in the Pipeline's artifact inputs.
- `PRN-R12` A failed or skipped dependency prevents dependent tasks from scheduling; when-guarded tasks evaluate against current param and result values.
- `PRN-R13` managedBy is immutable and, when set to another controller, exempts the run from default Tekton reconciliation.
- `PRN-R14` Timeout expiry first tries to stop new scheduling; if finally tasks also exceed their timeout the run reports PipelineRunTimeoutRunningFinally.

**Stories:**
- `PRN-UC01` [P1] Operator submits a PipelineRun and watches the DAG execute (PRN-R01, PRN-R02, PRN-R06, PRN-R07)
  - Given a PipelineRun referencing a Pipeline with params, when submitted, then child TaskRuns appear per task and the run reaches Succeeded or Completed
  - Given a task skipped by a when expression, when the run finishes, then the Succeeded reason is Completed rather than Succeeded
- `PRN-UC02` [P1] Operator cancels a long-running PipelineRun but keeps finally cleanup (PRN-R04, PRN-R14)
  - Given CancelledRunFinally, when set, then no new tasks start, running tasks finish and finally tasks execute before the run reports cancelled
- `PRN-UC03` [P2] Automation overrides task retries and pod settings per run (PRN-R08)
  - Given taskRunSpecs targeting task 'build', when the PipelineRun is created, then the generated TaskRun carries the overridden retries and podTemplate
- `PRN-UC04` [P3] Operator holds a PipelineRun pending until approval (PRN-R05)
  - Given status PipelineRunPending, when set at creation, then no TaskRuns are created until the field is cleared

## resolution (RES) - Remote resolution of Tasks and Pipelines: ResolutionRequest lifecycle, built-in resolver kinds, params interpolation and trusted-resource verification.
- **ResolutionRequest**: name, namespace, spec, status
- **ResolutionRequestSpec**: params, service_account, timeout
- **TaskRef**: name, resolver, params, bundle
- **PipelineRef**: name, resolver, params, bundle
- States ResolutionRequest: pending -> resolved | failed
- `RES-R01` A taskRef or pipelineRef with a resolver field triggers remote resolution instead of an in-cluster lookup; params carry resolver-specific inputs.
- `RES-R02` Built-in resolver kinds include git, cluster, hub, bundle, http and cloud-events, each enabled by its own feature flag in the resolvers namespace.
- `RES-R03` Remote resolution creates a ResolutionRequest resource that the matching resolver claims via label selectors and resolves asynchronously.
- `RES-R04` The resolved payload must be a valid Tekton resource of the expected kind; the controller validates it before use.
- `RES-R05` Params declared in the ref are interpolated into the remote spec, including result and param references where supported.
- `RES-R06` Bundle resolver fetches Tekton Bundles from OCI registries and verifies them against trusted-resources policy when enabled.
- `RES-R07` Git resolver fetches raw YAML from a git repository at a ref, optionally a subdirectory, using credentials from secrets.
- `RES-R08` Cluster resolver resolves cluster-scoped Tekton resources by name without remote fetching.
- `RES-R09` Resolution requests carry their own timeout; unresolved or failed requests fail the parent TaskRun or PipelineRun.
- `RES-R10` A resolver cache (default TTL 5 minutes, max 1000 entries) avoids refetching bundle and git resources on every reconcile.
- `RES-R11` The default resolver type can be configured cluster-wide so refs without an explicit resolver use it (alpha).
- `RES-R12` ResolutionRequest status reports the resolved resource or the failure reason visible on the parent run.

**Stories:**
- `RES-UC01` [P1] PipelineRun references a Task stored in a git repository (RES-R01, RES-R03, RES-R07)
  - Given a taskRef with resolver git and a repo URL, when the PipelineRun starts, then a ResolutionRequest fetches the Task YAML and the TaskRun proceeds
  - Given the remote file is not valid YAML for a Task, when resolution completes, then the run fails with a resolution error
- `RES-UC02` [P2] Operator pins a Task by signed OCI bundle (RES-R06, RES-R10)
  - Given a bundle ref, when resolved, then the bundle is fetched from the OCI registry, verified and cached for subsequent runs
- `RES-UC03` [P3] Cluster-scoped resource resolved without network fetch (RES-R08)
  - Given taskRef resolver cluster with a ClusterTask name, when the TaskRun reconciles, then the in-cluster ClusterTask is used directly

## results (RSL) - Results contract: how step output becomes Task results, how results interpolate into downstream tasks and Pipeline results, and the size limits enforced.
- **TaskResult**: name, type, description, properties
- **PipelineResult**: name, type, description, value
- **RunResult**: name, value, type
- `RSL-R01` Results are produced by steps writing files under the results directory or emitting them in the container termination message.
- `RSL-R02` Sidecar results are extracted from sidecar logs after the sidecar terminates.
- `RSL-R03` A result value exceeding max-result-size (default 4096 bytes) is truncated or rejected and surfaces as a failure reason on the run.
- `RSL-R04` Results are referenced with $(results.name) inside the same Task and $(tasks.<task>.results.<name>) or $(taskrun.results.<name>) across a Pipeline.
- `RSL-R05` Array and object result types allow structured values but are alpha features.
- `RSL-R06` Result names must match a restricted format and be unique per Task; invalid names fail validation.
- `RSL-R07` Pipeline results are computed only from successfully completed tasks; referencing results of failed or skipped tasks fails the run.
- `RSL-R08` TaskRun status.results and PipelineRun status.results expose the final extracted values to API consumers.
- `RSL-R09` Result references in when expressions can gate downstream tasks on produced values.
- `RSL-R10` Params and results share the same interpolation engine, so result values can feed params of later tasks.

**Stories:**
- `RSL-UC01` [P1] Downstream task consumes a commit SHA produced by an earlier task (RSL-R04, RSL-R07, RSL-R10)
  - Given task 'build' emits result commit-sha, when task 'push' runs, then its param resolves to the emitted value
  - Given 'build' fails, when 'push' would start, then the PipelineRun fails instead of scheduling it
- `RSL-UC02` [P2] Pipeline exposes an aggregated result to the caller (RSL-R07, RSL-R08)
  - Given pipeline result image-tag = $(tasks.build.results.tag), when the PipelineRun completes, then status.results contains the resolved value
- `RSL-UC03` [P3] Oversized result is surfaced as failure (RSL-R03)
  - Given a step emits a result larger than max-result-size, when the TaskRun finishes, then the run reports TaskRunResultLargerThanAllowedLimit

## extensions (EXT) - Extensibility surface: StepAction reusable step snippets and CustomRun/Run integration letting external controllers implement custom task types.
- **StepAction**: name, namespace, spec
- **StepActionSpec**: image, script, params, results, workspaces, env
- **CustomRun**: name, namespace, spec, status
- **CustomRunSpec**: custom_ref, custom_spec, params, workspaces, timeout
- States CustomRun: absent -> pending -> running -> succeeded | failed | cancelled | timed_out
- `EXT-R01` A StepAction encapsulates a reusable step definition (image, script, params, results, workspaces) invoked from Tasks via stepActionRef.
- `EXT-R02` StepAction params and results follow the same interpolation and extraction contract as Task steps.
- `EXT-R03` A Task may mix regular steps and StepAction invocations in its steps list.
- `EXT-R04` CustomRun executes a custom task type resolved through customRef naming an external CRD and controller implementing the Tekton Run contract.
- `EXT-R05` The CustomRun controller is not part of this repo; the API type and validation live here while execution is delegated to the referenced controller.
- `EXT-R06` CustomRun status must expose a Succeeded condition and results consumable by Pipelines like TaskRun results.
- `EXT-R07` CustomRun supports retries, timeout and workspace bindings with the same semantics as TaskRun.
- `EXT-R08` v1beta1 CustomRun is the supported shape; older v1alpha1 Run types are deprecated and converted.
- `EXT-R09` StepActions are namespaced and referenceable across Pipelines in the same namespace.
- `EXT-R10` Custom task types declare their own spec fields; Tekton validates only the envelope (customRef, params, workspaces, timeout).

**Stories:**
- `EXT-UC01` [P1] Author reuses a containerized step across many Tasks via StepAction (EXT-R01, EXT-R03, EXT-R02)
  - Given a StepAction 'notify', when a Task lists it in steps with params, then it executes like an inline step
- `EXT-UC02` [P2] Platform integrates a proprietary runner as a custom task type (EXT-R04, EXT-R06)
  - Given a Pipeline task referencing a CustomRun-based task type, when the PipelineRun schedules it, then the external controller runs it and reports Succeeded plus results
- `EXT-UC03` [P3] Author migrates legacy v1alpha1 Run definitions (EXT-R08)
  - Given a v1alpha1 Run manifest, when applied, then it is converted to the v1beta1 CustomRun shape

## Non-functional
- `NF01` Each TaskRun executes in its own Kubernetes Pod; steps inside a TaskRun run sequentially in that single Pod.
- `NF02` The controller reconciles TaskRuns and PipelineRuns with bounded retries, emitting Kubernetes Events and status conditions for every transition.
- `NF03` All resources are Kubernetes CRDs in user namespaces (Tasks, TaskRuns, Pipelines, PipelineRuns) with cluster-scoped variants (ClusterTask, ClusterPipeline).
- `NF04` Task and Pipeline YAML can be fetched from remote sources (git, OCI bundles, HTTP, hub) through the resolution framework behind feature flags.
- `NF05` Results larger than max-result-size (default 4096 bytes) are rejected and mark the run failed.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream tektoncd/pipeline at commit 7fd4d09196fc088f1f434876bbb9aeaa83d4f49d on branch main.
- `A02` Coverage focuses on the v1 API and its v1beta1/v1alpha1 conversion surface; deprecated API versions are noted but not modeled in depth.
- `A03` Chains, Triggers and Results controllers are separate repositories and are out of scope even though they consume these CRDs.

## Constraints
- **team**: Tekton community contributors under the Continuous Delivery Foundation (CNCF)
- **deadline**: na: rolling open-source releases on main with no fixed delivery deadline
- **budget_monthly**: na: open-source controllers; cost is the Kubernetes cluster they run on
- **infra_allowed**: ['Kubernetes cluster running the Tekton controllers via static manifests or the Operator', 'container registry for step images and OCI bundles', 'git repositories reachable by the git and bundle resolvers', 'cluster-scoped ClusterTask and ClusterPipeline shared definitions']
- **infra_forbidden**: ['bare-metal or VM CI agents without a Kubernetes API (controllers require it)', 'proprietary hosted CI control plane (Tekton is self-hosted infrastructure)']

## Technical plan
- **language**: Go controllers using knative/pkg reconciler patterns
- **api**: Kubernetes CRDs (Tasks, TaskRuns, Pipelines, PipelineRuns) with cluster-scoped variants (NF03)
- **execution**: one Pod per TaskRun attempt; steps run sequentially inside it (NF01)
- **state**: Kubernetes objects as desired state; reconcilers emit Events and status conditions (NF02)
- **resolution**: ResolutionRequest resources claimed asynchronously by resolver binaries (NF04)
- **results**: bounded result extraction from files and termination messages, max 4096 bytes (NF05)
- **extensions**: StepAction snippets and CustomRun envelope delegating to external task controllers
- `D01` All Tekton resources are Kubernetes CRDs reconciled by controllers
  - because: declarative desired state gives retries, status conditions and events through the platform reconciler (NF02, NF03)
  - rejected: a custom scheduler and database for run state
  - accepted_loss: the whole system is bound to the Kubernetes API and its RBAC model
  - revisit_when: non-Kubernetes executors become a hard requirement
- `D02` Each TaskRun attempt runs in its own Pod with steps sequential inside it
  - because: container isolation per run matches CI trust boundaries and lets each step declare its own image (NF01)
  - rejected: shared long-lived worker pools executing steps in-process
  - accepted_loss: per-run Pod startup latency and cluster scheduling load
  - revisit_when: Pod-per-run overhead dominates small fast tasks
- `D03` Remote Task and Pipeline resolution is asynchronous via ResolutionRequest resources
  - because: git, OCI and HTTP fetches must not block reconciliation and each resolver is a feature-flagged extension (NF04)
  - rejected: synchronous remote fetch inside the reconciler
  - accepted_loss: an extra CRD and added latency for every remote reference
  - revisit_when: resolution latency or failure modes need a redesign
- `D04` Results are extracted from step output files and termination messages capped by max-result-size
  - because: a bounded contract keeps status objects small and interpolation predictable (NF05)
  - rejected: unbounded log streams as the result transport
  - accepted_loss: large artifacts must move through OCI references and workspaces instead
  - revisit_when: the size cap blocks legitimate result payloads

## Data model
- **Task**: name, namespace, spec
  - spec -> TaskSpec (one-to-one)
  - task_ref -> TaskRun (one-to-many)
- **ClusterTask**: name, spec
  - spec -> TaskSpec (one-to-one)
  - task_ref -> TaskRun (one-to-many)
- **TaskSpec**: steps, sidecars, params, results, workspaces, step_template, volumes, compute_resources
  - steps -> Step (one-to-many)
  - params -> TaskParam (one-to-many)
  - results -> TaskResult (one-to-many)
  - workspaces -> WorkspaceDeclaration (one-to-many)
- **Step**: name, image, script, args, env, timeout
- **TaskParam**: name, type, default, description
  - params -> TaskSpec (many-to-one)
- **TaskResult**: name, type, description, properties
  - results -> TaskSpec (many-to-one)
- **WorkspaceDeclaration**: name, description, optional, mount_path
  - workspaces -> TaskSpec (many-to-one)
  - name -> WorkspaceBinding (one-to-many)
- **TaskRun**: name, namespace, task_ref, task_spec, params, workspaces, retries, timeout, pod_template, status
  - task_ref -> Task (many-to-one)
  - task_ref -> ClusterTask (many-to-one)
  - task_spec -> TaskSpec (many-to-one)
  - workspaces -> WorkspaceBinding (one-to-many)
  - status -> TaskRunStatus (one-to-one)
- **TaskRunStatus**: conditions, task_spec, results, steps, sidecars, child_references
  - results -> RunResult (one-to-many)
- **WorkspaceBinding**: name, empty_dir, persistent_volume_claim, config_map, secret, projected, csi
  - name -> WorkspaceDeclaration (many-to-one)
- **Pipeline**: name, namespace, spec
  - spec -> PipelineSpec (one-to-one)
  - pipeline_ref -> PipelineRun (one-to-many)
- **ClusterPipeline**: name, spec
  - spec -> PipelineSpec (one-to-one)
  - pipeline_ref -> PipelineRun (one-to-many)
- **PipelineSpec**: tasks, params, workspaces, results, artifacts, finally
  - tasks -> PipelineTask (one-to-many)
  - params -> TaskParam (one-to-many)
  - results -> PipelineResult (one-to-many)
  - workspaces -> WorkspaceDeclaration (one-to-many)
- **PipelineTask**: name, task_ref, task_spec, run_after, when, retries, timeout, matrix, params, workspaces, pipeline_ref, pipeline_spec
  - task_ref -> TaskRef (many-to-one)
  - task_spec -> TaskSpec (many-to-one)
  - pipeline_ref -> PipelineRef (many-to-one)
  - pipeline_spec -> PipelineSpec (many-to-one)
  - task_run_specs -> TaskRun (one-to-many)
- **PipelineRun**: name, namespace, pipeline_ref, pipeline_spec, params, timeouts, task_run_template, task_run_specs, workspaces, artifacts, status
  - pipeline_ref -> Pipeline (many-to-one)
  - pipeline_ref -> ClusterPipeline (many-to-one)
  - pipeline_spec -> PipelineSpec (many-to-one)
  - timeouts -> TimeoutFields (one-to-one)
  - status -> PipelineRunStatus (one-to-one)
  - task_run_specs -> TaskRun (one-to-many)
- **PipelineRunStatus**: conditions, pipeline_spec, task_runs, child_references, results, finally
  - task_runs -> TaskRun (one-to-many)
  - results -> RunResult (one-to-many)
- **TimeoutFields**: pipeline, tasks, finally
  - timeouts -> PipelineRun (many-to-one)
- **ResolutionRequest**: name, namespace, spec, status
  - spec -> ResolutionRequestSpec (one-to-one)
- **ResolutionRequestSpec**: params, service_account, timeout
- **TaskRef**: name, resolver, params, bundle
  - name -> Task (many-to-one)
  - name -> ClusterTask (many-to-one)
- **PipelineRef**: name, resolver, params, bundle
  - name -> Pipeline (many-to-one)
  - name -> ClusterPipeline (many-to-one)
- **PipelineResult**: name, type, description, value
  - results -> PipelineSpec (many-to-one)
- **RunResult**: name, value, type
  - name -> PipelineResult (many-to-one)
- **StepAction**: name, namespace, spec
  - spec -> StepActionSpec (one-to-one)
- **StepActionSpec**: image, script, params, results, workspaces, env
- **CustomRun**: name, namespace, spec, status
  - spec -> CustomRunSpec (one-to-one)
- **CustomRunSpec**: custom_ref, custom_spec, params, workspaces, timeout

## Contracts
- Contract `run-submission` [http] Kubernetes API server -> pipelineruns -> taskruns -> resolution (TRN-R01, TRN-R02, PRN-R01, PRN-R02, RES-R03)
  - idempotency: submitting the same PipelineRun or TaskRun spec twice creates distinct named objects; status updates are reconciler-owned and idempotent (PRN-R01, TRN-R01)
- Contract `pod-execution` [job] taskruns -> pipelineruns (TRN-R03, TRN-R04, TRN-R05, TRN-R06, TRN-R08, PRN-R06, PRN-R12)
  - idempotency: each attempt runs in its own Pod; retry creates a new attempt and results/status converge on the final attempt (TRN-R03, TRN-R04)
  - on_failure: failed attempts retry per the retries field; timeout marks TaskRunTimeout; parent PipelineRuns still execute finally tasks (TRN-R04, TRN-R05, PRN-R04)
- Contract `resolution-queue` [queue] resolution -> remote resolver binaries (RES-R01, RES-R03, RES-R04, RES-R06, RES-R07, RES-R09, RES-R10)
  - idempotency: a ResolutionRequest is claimed once via label selectors and resolved payloads are validated before use (RES-R03, RES-R04)
  - on_failure: unresolved or failed requests fail the parent TaskRun or PipelineRun after their own timeout (RES-R09, RES-R12)
- Contract `results-propagation` [event] results -> pipelineruns (RSL-R01, RSL-R02, RSL-R03, RSL-R04, RSL-R07, RSL-R08)
  - idempotency: result names are unique per Task and extraction is deterministic from step output and termination messages (RSL-R01, RSL-R06)
  - on_failure: results over max-result-size are rejected and mark the run failed; referencing results of failed tasks fails the run (RSL-R03, RSL-R07)
- Contract `oci-artifact-fetch` [http] oci container registries -> resolution (RES-R06, PLN-R10)
  - idempotency: bundle resolution verifies against trusted-resources policy and the resolver cache deduplicates refetches (RES-R06, RES-R10)

---
Gate status: OK
