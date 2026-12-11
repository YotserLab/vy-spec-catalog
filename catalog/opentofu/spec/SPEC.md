# Spec (generated; do not edit)

**OpenTofu is a CLI that turns declarative HCL configuration into remote infrastructure through plan, apply and state workflows.**  (size L)

**Users:** operator: Person or CI job running tofu lifecycle commands against a configuration; config_author: Author who writes and reviews .tf configuration, modules and variables; module_consumer: Team consuming published modules and providers as dependencies

**Scope:** HCL configuration parsing: terraform, provider, resource, data, variable, output, locals, module, moved, removed, import and check blocks; plan, apply, destroy, refresh, validate, fmt, output, show, console and import CLI workflows; plan modes normal, destroy and refresh-only, plus saved plan files; state document model with serial, lineage, locking, refresh and state editing subcommands; backend abstraction with local and remote state storage and workspaces; provider requirements, plugin installation, schema negotiation and dependency lock file; module sources, module calls, inputs, outputs and tofu get/init installation; tofu test discovery of .tftest.hcl files, run blocks, assert, variables and provider mocks

**Out of scope:** individual provider resource schemas and their CRUD semantics (plugin boundary); remote backend service implementations (S3, Azure, Consul internals); registry server API and namespace publication policies; HCL language specification details beyond what the config loader enforces; UI rendering internals of the jsonformat/jsonplan output views; enterprise or non-Community features (none exist upstream)

## config (CFG) - Declarative HCL configuration model: files, blocks, meta-arguments and validation before any plan is produced.
- **Configuration**: root_module, child_modules, provider_blocks, terraform_block, moved_blocks, removed_blocks, import_blocks
- **ResourceBlock**: type, name, provider, count, for_each, depends_on, lifecycle
- **DataBlock**: type, name, provider, count, for_each
- **ModuleBlock**: source, version, providers, count, for_each
- `CFG-R01` All *.tf and *.tf.json files in a directory are parsed and merged into a single module namespace.
- `CFG-R02` A resource or data block is identified by type and name; duplicate type+name in one module is an error.
- `CFG-R03` count and for_each are mutually exclusive on the same block and produce zero or more instances.
- `CFG-R04` depends_on declares ordering only; it does not pass values between objects.
- `CFG-R05` moved blocks declare address moves (resource, module, output) applied to state during the next plan or apply.
- `CFG-R06` removed blocks detach objects from state without destroying remote objects unless lifecycle.destroy is true.
- `CFG-R07` import blocks bring existing remote objects into state using provider-specific identity arguments.
- `CFG-R08` check blocks define named conditions asserted after apply; failures surface as check results, not plan errors.
- `CFG-R09` provider blocks configure provider instances; alias creates an alternate configuration addressable per resource.
- `CFG-R10` terraform block holds required_version, required_providers and backend configuration.
- `CFG-R11` Syntax, type and reference errors are reported as diagnostics before any plan or state read happens.
- `CFG-R12` files ending in .tftest.hcl are test files and are never loaded as configuration.
- `CFG-R13` provider = "alias.name" on a resource or data block selects a non-default provider configuration.
- `CFG-R14` terraform_data and other built-in resources resolve without an external provider plugin.

**Stories:**
- `CFG-UC01` [P1] config_author writes a valid module that validate accepts (CFG-R01, CFG-R02, CFG-R11)
  - Given a directory with main.tf defining aws_instance.web, when tofu validate runs, then it reports Success
  - Given two resource blocks with the same type and name, when tofu validate runs, then it reports a duplicate error
- `CFG-UC02` [P1] operator moves a resource address without recreating it (CFG-R05, CFG-R06)
  - Given moved { from = aws_instance.a, to = aws_instance.b }, when plan runs, then state is renamed with no destroy/create
  - Given removed { from = aws_instance.a }, when apply runs, then the object leaves state but is not destroyed
- `CFG-UC03` [P2] config_author expands a resource over a set (CFG-R03, CFG-R04)
  - Given for_each = toset([a,b]), when plan runs, then two instances aws_x.a and aws_x.b appear
  - Given both count and for_each on one block, when validate runs, then an error is reported

## variables (VAR) - Input variables, outputs and value resolution for root and child modules.
- **Variable**: name, type, default, sensitive, nullable, description, validation
- **OutputValue**: name, value, sensitive, depends_on
- **VariableAssignment**: source, value
- `VAR-R01` A variable without a default is required; plan or apply fails or prompts when no value is provided.
- `VAR-R02` type constraints coerce or convert values; an unconvertible value is an error.
- `VAR-R03` nullable = false rejects an explicit null; default true when unset.
- `VAR-R04` sensitive = true marks the value so it is redacted from CLI output, plan rendering and state-sensitive propagation.
- `VAR-R05` validation blocks enforce condition + error_message on the variable value at plan time.
- `VAR-R06` Variable precedence, lowest to highest: default < TF_VAR_ environment < terraform.tfvars(.json) < *.auto.tfvars(.json) < -var/-var-file flags.
- `VAR-R07` Outputs of the root module are persisted in state and readable via tofu output and remote-state data sources.
- `VAR-R08` Child module outputs are exposed to the caller only as declared output values via module.<name>.<output>.
- `VAR-R09` Passing an undeclared variable to a module is an error; declared-but-unused inputs are allowed.
- `VAR-R10` -var-file accepts HCL or JSON (.tfvars.json) and fails on unknown syntax.
- `VAR-R11` Sensitive outputs are redacted in CLI output and -json marks them sensitive without exposing the plaintext value.
- `VAR-R12` Root module input values are not stored in state; only outputs and resource attributes are.

**Stories:**
- `VAR-UC01` [P1] operator supplies a required variable at plan time (VAR-R01, VAR-R06, VAR-R10)
  - Given variable 'region' without default, when tofu plan runs without a value, then it prompts or errors
  - Given -var-file=prod.tfvars, when plan runs, then values in the file override environment variables
- `VAR-UC02` [P1] config_author protects a secret variable (VAR-R04, VAR-R05)
  - Given sensitive = true, when plan output is rendered, then the value appears as (sensitive value)
  - Given a validation block whose condition fails, when plan runs, then the custom error_message is shown
- `VAR-UC03` [P2] module_consumer calls a module with inputs and reads outputs (VAR-R08, VAR-R09)
  - Given module 'vpc' declaring output 'id', when root references module.vpc.id, then the value resolves
  - Given an input not declared by the child module, when plan runs, then an error is reported

## state (ST) - State document model, locking, refresh and state editing operations.
- **StateDocument**: lineage, serial, outputs, resources, check_results
- **ResourceInstance**: address, provider, attributes, status
- **StateSnapshot**: lineage, serial, payload
- **StateLock**: id, operation, who, created
- States ResourceInstance: managed -> tainted -> managed | forgotten
- `ST-R01` State is a JSON document mapping resource instance addresses to their last-known remote attributes and outputs.
- `ST-R02` Every state write increments serial and keeps lineage; a changed lineage means a different state family.
- `ST-R03` Plan, apply, destroy, refresh and state write commands hold a state lock for the operation duration.
- `ST-R04` A lock conflict aborts the operation; tofu force-unlock <id> removes a stale lock only by explicit operator action.
- `ST-R05` Before planning, OpenTofu refreshes managed resources so state reflects current remote objects (refresh can be disabled).
- `ST-R06` taint marks an instance for replacement at the next apply; untaint clears the mark.
- `ST-R07` state mv renames a resource or module address in state without touching remote objects.
- `ST-R08` state rm removes instances from state only; the remote objects are left unmanaged.
- `ST-R09` state pull prints the current state as JSON; state push overwrites remote state and refuses older serial or different lineage unless -force is given.
- `ST-R10` State files can contain sensitive attribute values; they must be stored and shared only through backend access controls.
- `ST-R11` Workspace selection changes which state document is used; each workspace has its own lineage and serial.
- `ST-R12` An empty state (no resources) plans creation of everything declared in configuration.
- `ST-R13` Failed applies leave a partially updated state that the next plan reconciles.

**Stories:**
- `ST-UC01` [P1] operator inspects and edits state safely (ST-R02, ST-R07, ST-R08, ST-R09)
  - Given state with aws_instance.a, when tofu state mv aws_instance.a aws_instance.b runs, then the address changes and remote object is untouched
  - Given a remote state with higher serial, when tofu state push runs without -force, then it refuses
- `ST-UC02` [P1] operator locks out concurrent writers during apply (ST-R03, ST-R04)
  - Given an apply running, when a second plan starts on the same state, then it fails on lock acquisition
  - Given a crashed operation leaving a lock, when tofu force-unlock runs, then the lock file is removed
- `ST-UC03` [P2] operator reconciles drift with refresh (ST-R05)
  - Given remote object changed out-of-band, when tofu plan runs, then the plan reflects refreshed state

## plan-apply (PLN) - Plan/apply lifecycle, plan modes, saved plan files and change application.
- **Plan**: mode, changes, prior_state, config_snapshot, applyable
- **Change**: address, action, before, after
- **PlanFile**: plan, prior_state, config_snapshot
- States Plan: planned -> approved -> applied | discarded
- States Change: pending -> no-op | create | update | delete | replace
- `PLN-R01` tofu plan computes a diff between refreshed state and configuration without changing remote objects.
- `PLN-R02` Plan modes are normal, destroy and refresh-only; refresh-only emits no change actions.
- `PLN-R03` tofu destroy produces a destroy-mode plan that deletes every managed instance bound to state.
- `PLN-R04` plan -out=<file> saves a plan file; tofu apply <file> applies exactly that plan without re-planning.
- `PLN-R05` apply of a saved plan fails when the state changed since the plan was created (stale plan).
- `PLN-R06` apply without a saved plan file computes a fresh plan and requires approval unless -auto-approve is set.
- `PLN-R07` -destroy on plan or the destroy command marks all managed resources for deletion; data sources are not destroyed.
- `PLN-R08` replacement (delete + create) occurs when a ForceNew attribute changes or the instance is tainted.
- `PLN-R09` A plan with no changes reports no changes and apply is a no-op.
- `PLN-R10` Provider or evaluation errors during plan abort before any change is applied.
- `PLN-R11` tofu import <addr> <id> plans an import of an existing remote object into state.
- `PLN-R12` After a successful apply, state is persisted with the new serial and outputs are updated.
- `PLN-R13` refresh-only plan updates state attributes to match remote objects without proposing changes.

**Stories:**
- `PLN-UC01` [P1] operator reviews a plan then applies it (PLN-R01, PLN-R04, PLN-R06)
  - Given changed config, when tofu plan -out=tfplan runs, then no remote change happens
  - Given tfplan file, when tofu apply tfplan runs, then only the planned actions execute
- `PLN-UC02` [P1] operator tears down infrastructure (PLN-R03, PLN-R07)
  - Given applied state, when tofu destroy runs, then every managed instance is planned for deletion
  - Given destroy plan, when apply runs, then remote objects are removed and state becomes empty
- `PLN-UC03` [P2] operator reconciles drift without changing config (PLN-R02, PLN-R13)
  - Given out-of-band remote edit, when tofu plan -refresh-only -out=rp runs, then state matches remote with no change actions
  - Given rp file, when tofu apply rp runs, then only the refreshed state is written

## providers (PRV) - Provider requirements, plugin installation, schema negotiation and dependency locking.
- **ProviderRequirement**: source, version_constraint
- **ProviderPlugin**: source, version, protocol, local_path
- **DependencyLock**: provider, version, hashes
- **ProviderSchema**: resource_types, data_sources, functions
- `PRV-R01` tofu init installs every provider declared in required_providers and records them in .terraform.lock.hcl.
- `PRV-R02` The lock file pins exact provider versions with checksums per target platform.
- `PRV-R03` Provider schemas (managed resources, data sources, functions) are fetched from the plugin during init and plan.
- `PRV-R04` Providers install from the public registry, filesystem mirrors, network mirrors or local plugin directories.
- `PRV-R05` tofu providers lists required, locked and installed providers and reports mismatches.
- `PRV-R06` A version constraint with no matching release fails init with an explicit error.
- `PRV-R07` Each resource or data type is bound to exactly one provider; ambiguous or missing bindings are errors.
- `PRV-R08` Provider credentials come from provider block attributes fed by variables, never hardcoded in configuration.
- `PRV-R09` Provider plugins are separate executables speaking a versioned gRPC protocol; a plugin crash fails the operation.
- `PRV-R10` tofu providers schema -json emits machine-readable schemas for tooling.
- `PRV-R11` init -upgrade allows selecting newer versions within constraints and rewrites the lock file.
- `PRV-R12` terraform_data is provided by the built-in tofu provider and needs no installation.

**Stories:**
- `PRV-UC01` [P1] operator bootstraps a fresh checkout (PRV-R01, PRV-R02, PRV-R03)
  - Given required_providers declaring aws ~> 5.0, when tofu init runs, then the matching version installs and the lock file is written
  - Given a second init, when dependencies are unchanged, then plugins are reused and lock hashes verified
- `PRV-UC02` [P2] config_author upgrades a provider within constraints (PRV-R05, PRV-R11)
  - Given constraint >= 4.0, when tofu init -upgrade runs, then the newest matching version is selected and locked
  - Given tofu providers runs, when lock and install drift, then it reports the mismatch

## modules (MOD) - Reusable child modules: sources, installation, inputs, outputs and upgrades.
- **ModuleCall**: source, version, providers, inputs
- **ModulePackage**: source, version, local_path
- **ModuleOutput**: name, value, sensitive
- `MOD-R01` A module block requires a source; local paths are relative to the calling module.
- `MOD-R02` Registry sources use namespace/name/provider format with optional version constraints.
- `MOD-R03` VCS and archive sources (git, mercurial, s3, gcs, http) are downloaded and cached under .terraform/modules.
- `MOD-R04` tofu init downloads and installs all module dependencies declared in the configuration tree.
- `MOD-R05` tofu get downloads modules without configuring providers or the backend.
- `MOD-R06` Child module inputs come from the module block arguments; undeclared inputs are rejected.
- `MOD-R07` Only declared outputs of a child module are visible to the caller via module.<name>.<output>.
- `MOD-R08` The providers meta-argument inside a module block maps provider configurations into the child.
- `MOD-R09` init -upgrade or -upgrade-module=<name> re-resolves module versions within constraints.
- `MOD-R10` A module directory without a module block referencing it is not loaded or installed.
- `MOD-R11` Module calls support count and for_each to instantiate the same source multiple times.

**Stories:**
- `MOD-UC01` [P1] config_author composes infrastructure from a published module (MOD-R02, MOD-R04, MOD-R06, MOD-R07)
  - Given module 'vpc' source terraform-aws-modules/vpc/aws ~> 5.0, when tofu init runs, then the module is downloaded and installed
  - Given the module declares output 'vpc_id', when root references module.vpc.vpc_id, then it resolves
- `MOD-UC02` [P2] operator refreshes module dependencies (MOD-R05, MOD-R09)
  - Given a git-sourced module, when tofu get runs, then the latest commit within the ref is fetched
  - Given init -upgrade-module=network, when init runs, then only that module is re-resolved

## workspaces (WSK) - Named workspaces isolating state documents within one backend configuration.
- **Workspace**: name, state_key, lineage, serial
- **WorkspaceState**: workspace, state_document
- States Workspace: created -> selected -> deleted
- `WSK-R01` Every backend has a default workspace named default that always exists.
- `WSK-R02` tofu workspace new <name> creates a new workspace with empty state; select switches the active workspace.
- `WSK-R03` The local backend stores non-default workspace state under terraform.tfstate.d/<name>/terraform.tfstate.
- `WSK-R04` Remote backends isolate workspaces by prefixing or namespacing the state key.
- `WSK-R05` tofu workspace delete removes the workspace state; deleting default is rejected.
- `WSK-R06` All lifecycle commands operate on the currently selected workspace implicitly.
- `WSK-R07` Each workspace keeps an independent state lineage and serial.
- `WSK-R08` tofu workspace list shows existing workspaces; show prints the current one.

**Stories:**
- `WSK-UC01` [P1] operator maintains parallel environments in one config (WSK-R02, WSK-R04, WSK-R07)
  - Given default workspace applied, when tofu workspace new staging runs, then staging starts with empty state
  - Given staging selected, when tofu apply runs, then only staging state is written
- `WSK-UC02` [P2] operator retires an environment (WSK-R05)
  - Given workspace 'old' exists, when tofu workspace delete old runs, then its state is removed
  - Given default workspace, when tofu workspace delete default runs, then it is rejected

## testing (TST) - tofu test execution of .tftest.hcl files with run blocks, assertions and provider mocks.
- **TestFile**: name, variables, run_blocks, mocks
- **RunBlock**: command, variables, providers, plan_options, asserts
- **Assertion**: condition, error_message
- **MockProvider**: target, values
- States RunBlock: pending -> running -> passed | failed
- `TST-R01` tofu test discovers *.tftest.hcl files in the configuration directory and tests directory.
- `TST-R02` A run block executes command = plan or apply; apply creates real infrastructure and cleans up afterwards.
- `TST-R03` Each run block can set variables, provider aliases and plan_options overriding the command defaults.
- `TST-R04` assert blocks inside a run evaluate condition expressions; failure marks the run failed.
- `TST-R05` expect_failures lists checkable objects (variables, outputs, check blocks, resources, data sources) expected to fail.
- `TST-R06` mock_provider blocks replace provider responses with canned values so tests need no cloud credentials.
- `TST-R07` override_resource, override_data and override_module blocks substitute computed values for targeted objects.
- `TST-R08` Global variables declared at file level apply to all run blocks unless overridden locally.
- `TST-R09` Each run block executes in an isolated state so runs do not leak resources into each other.
- `TST-R10` tofu test exits non-zero when any run block fails; -filter selects files by name pattern.

**Stories:**
- `TST-UC01` [P1] config_author validates infrastructure behavior without cloud access (TST-R02, TST-R04, TST-R06)
  - Given main.tftest.hcl with run { command = apply } and an assert on an output, when tofu test runs, then the assert is evaluated against real state
  - Given mock_provider aws with canned ami, when tofu test runs, then no AWS credentials are needed
- `TST-UC02` [P2] config_author asserts validation failures (TST-R05)
  - Given a variable validation that must fail, when run { expect_failures = [var.env] } executes, then the failure is expected and the run passes

## Non-functional
- `NF01` Plan and apply hold a state lock for the whole operation so concurrent writers cannot interleave.
- `NF02` Provider plugins run as separate processes communicating over a versioned gRPC protocol, isolated from the core.
- `NF03` Sensitive variable and output values are redacted from CLI output and plan rendering.
- `NF04` Dependency versions are pinned in .terraform.lock.hcl with per-platform checksums verified at install.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream opentofu/opentofu at commit ff835fd3c01371ed8833f2500a7e2e0efd314447 on branch main (MPL-2.0).
- `A02` Coverage is partial: deep provider plugin protocol and every remote-state backend are summarized, not exhaustively specified.
- `A03` Provisioner execution details (local-exec, remote-exec) are treated as out of scope beyond their config surface.

## Constraints
- **team**: OpenTofu community under the Linux Foundation (originally IBM/Spacelift fork maintainers)
- **deadline**: na: continuous-release CLI tool
- **budget_monthly**: na: open-source CLI; state backends and registries are operator-provided
- **infra_allowed**: ['local filesystem state', 'remote state backends (S3, Azure Blob, GCS, Consul, HTTP)', 'provider plugin binaries over versioned gRPC', 'OpenTofu Registry for modules/providers']
- **infra_forbidden**: ['mandatory hosted control plane', 'closed plugin protocol', 'proprietary state format lock-in']

## Technical plan
- **language**: Go CLI (single `tofu` binary)
- **config**: HCL2 parsed via hcl/v2; native syntax plus JSON variant
- **plugins**: provider and provisioner binaries over a versioned gRPC protocol, spawned as child processes
- **state**: lineage+serial state documents with optional remote backends and state locking
- **modules**: module installer resolving local paths, git, registry and HTTP sources into .terraform/modules
- **testing**: tofu test runner executing .tftest.hcl run blocks with plan/apply and mocked providers
- `D01` Keep the core as a single Go binary that orchestrates provider plugins over gRPC
  - because: PRV/NF02 rules require provider isolation and a stable plugin protocol; child processes bound blast radius
  - rejected: in-process provider SDK calls
  - accepted_loss: plugin lifecycle management (install, handshake, kill) is core complexity
  - revisit_when: plugin startup or schema-transfer overhead dominates plan time
- `D02` Version state documents with lineage and serial and lock during plan/apply
  - because: ST/WSK/NF01 rules require detecting concurrent writers and stale state before mutations
  - rejected: stateless diffing without a state document
  - accepted_loss: every backend must implement locking semantics correctly
  - revisit_when: lock-free designs or CRDT state merge become practical
- `D03` Pin dependency versions in .terraform.lock.hcl with per-platform checksums
  - because: PRV/NF04 rules require reproducible installs verified against recorded hashes
  - rejected: floating latest-version resolution
  - accepted_loss: lock file churn on provider upgrades and multi-platform checksum management
  - revisit_when: supply-chain tooling replaces per-platform checksum lists
- `D04` Implement tofu test as real plan/apply runs inside run blocks instead of a separate mock-only harness
  - because: TST rules require asserting on planned/applied state with variables, providers and mocks
  - rejected: pure unit tests of HCL expressions
  - accepted_loss: test runs execute the full engine and are slower than mocks alone
  - revisit_when: test suite size makes full plan/apply runs prohibitive

## Data model
- **Configuration**: root_module, child_modules, provider_blocks, terraform_block, moved_blocks, removed_blocks, import_blocks
  - child_modules -> ModuleBlock (one-to-many)
  - root_module -> ResourceBlock (one-to-many)
- **ResourceBlock**: type, name, provider, count, for_each, depends_on, lifecycle
  - provider -> ProviderRequirement (many-to-one)
  - depends_on -> ResourceBlock (many-to-many)
- **DataBlock**: type, name, provider, count, for_each
  - provider -> ProviderRequirement (many-to-one)
- **ModuleBlock**: source, version, providers, count, for_each
  - providers -> ProviderRequirement (many-to-many)
- **ModuleCall**: source, version, providers, inputs
  - source -> ModulePackage (many-to-one)
- **ModulePackage**: source, version, local_path
- **ModuleOutput**: name, value, sensitive
- **Plan**: mode, changes, prior_state, config_snapshot, applyable
  - prior_state -> StateDocument (many-to-one)
  - config_snapshot -> Configuration (many-to-one)
  - changes -> Change (one-to-many)
- **Change**: address, action, before, after
  - address -> ResourceInstance (many-to-one)
- **PlanFile**: plan, prior_state, config_snapshot
  - plan -> Plan (one-to-one)
  - prior_state -> StateDocument (many-to-one)
  - config_snapshot -> Configuration (many-to-one)
- **ProviderRequirement**: source, version_constraint
- **ProviderPlugin**: source, version, protocol, local_path
- **DependencyLock**: provider, version, hashes
  - provider -> ProviderPlugin (many-to-one)
- **ProviderSchema**: resource_types, data_sources, functions
- **StateDocument**: lineage, serial, outputs, resources, check_results
  - resources -> ResourceInstance (one-to-many)
- **ResourceInstance**: address, provider, attributes, status
  - provider -> ProviderPlugin (many-to-one)
- **StateSnapshot**: lineage, serial, payload
- **StateLock**: id, operation, who, created
- **TestFile**: name, variables, run_blocks, mocks
  - variables -> Variable (many-to-many)
  - run_blocks -> RunBlock (one-to-many)
  - mocks -> MockProvider (many-to-many)
- **RunBlock**: command, variables, providers, plan_options, asserts
  - variables -> Variable (many-to-many)
  - providers -> MockProvider (many-to-many)
  - asserts -> Assertion (one-to-many)
- **Assertion**: condition, error_message
- **MockProvider**: target, values
- **Variable**: name, type, default, sensitive, nullable, description, validation
- **OutputValue**: name, value, sensitive, depends_on
  - depends_on -> Variable (many-to-many)
- **VariableAssignment**: source, value
- **Workspace**: name, state_key, lineage, serial
  - workspace -> WorkspaceState (one-to-many)
- **WorkspaceState**: workspace, state_document
  - workspace -> Workspace (many-to-one)
  - state_document -> StateDocument (many-to-one)

## Contracts
- Contract `provider_plugin_protocol` [http] providers -> config -> plan-apply -> state (PRV-R01, PRV-R02, PRV-R03, PRV-R04, PRV-R05, PRV-R06, PRV-R07, PRV-R08, PRV-R09, PRV-R10, PRV-R11, PRV-R12, CFG-R01, CFG-R02, CFG-R03, CFG-R04, CFG-R05, CFG-R06, PLN-R01, PLN-R02, PLN-R03, ST-R01, ST-R02)
- Contract `state_backend` [http] state -> workspaces -> plan-apply -> testing (ST-R01, ST-R02, ST-R03, ST-R04, ST-R05, ST-R06, ST-R07, ST-R08, ST-R09, ST-R10, ST-R11, ST-R12, ST-R13, WSK-R01, WSK-R02, WSK-R03, WSK-R04, WSK-R05, WSK-R06, WSK-R07, WSK-R08, PLN-R04, PLN-R05)
- Contract `plan_apply_lifecycle` [job] plan-apply -> state -> providers -> variables -> config (PLN-R01, PLN-R02, PLN-R03, PLN-R04, PLN-R05, PLN-R06, PLN-R07, PLN-R08, PLN-R09, PLN-R10, PLN-R11, PLN-R12, PLN-R13, ST-R01, ST-R02, ST-R03, VAR-R01, VAR-R02, CFG-R01)
  - idempotency: saved plan files are content-addressed; apply replays the recorded changes against refreshed state
  - on_failure: failed apply leaves state serial unchanged or advanced atomically; lock is released on exit
- Contract `module_install` [http] modules -> config -> providers (MOD-R01, MOD-R02, MOD-R03, MOD-R04, MOD-R05, MOD-R06, MOD-R07, MOD-R08, MOD-R09, MOD-R10, MOD-R11, CFG-R01, CFG-R02, CFG-R03, CFG-R04)
- Contract `test_run` [job] testing -> plan-apply -> providers -> variables (TST-R01, TST-R02, TST-R03, TST-R04, TST-R05, TST-R06, TST-R07, TST-R08, TST-R09, TST-R10, PLN-R01, VAR-R01, PRV-R01)
  - idempotency: each run block executes against a fresh state snapshot; re-runs are independent
  - on_failure: failed assertions mark the run failed with diagnostics; state from failed runs is discarded

---
Gate status: OK
