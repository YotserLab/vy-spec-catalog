# Spec (generated; do not edit)

**CLI that builds machine images from declarative HCL2 (or legacy JSON) templates by orchestrating pluggable builders, provisioners, post-processors and data sources.**  (size L)

**Users:** operator: Person or CI pipeline that runs packer commands to validate and build images; template_author: Maintainer who writes HCL2 templates with variables, sources, builds and blocks; plugin_author: Developer who writes external plugins implementing builder/provisioner/post-processor/data-source components

**Scope:** HCL2 template syntax (source, variable, locals, build, data, packer blocks) and legacy JSON templates; input variable precedence, type constraints, validation rules, sensitive variables and varfiles; build orchestration: builder run, provisioner hooks, post-processor chains, parallel builds, error modes; plugin discovery, naming, installation via init/plugins commands and RPC communication; CLI command surface, exit codes, UI modes, checkpoint telemetry opt-out; artifacts and built-in post-processors (manifest, checksum, compress, artifice), SBOM generation, HCP Packer registry block

**Out of scope:** builder plugin implementations themselves; they live in separate plugin repos (e.g. amazon, virtualbox, qemu); communicator implementations details (SSH/WinRM/Docker) beyond their role in provisioners; HCP Packer service internals; only client-side upload behavior is covered; acceptance-test infrastructure (acctest) that boots real cloud resources; Vagrant post-processor specifics and third-party plugin behavior

## templates (TPL) - HCL2 template model — source, variable, locals, build and data blocks, variable precedence, varfiles and legacy JSON support.
- **Template**: directory, files, variables, sources, builds, datasources
- **Variable**: name, type, default, description, sensitive, validations, values
- **SourceBlock**: type, name, config
- **BuildBlock**: name, sources, provisioners, post_processors, error_cleanup_provisioner
- `TPL-R01` An HCL2 config is a directory of .hcl files evaluated as one template; subdirectories are not merged automatically.
- `TPL-R02` A 'source "<type>.<name>"' block instantiates a builder component; 'build' blocks reference sources by address or embed them inline.
- `TPL-R03` A 'variable' block declares name, type, default, description, sensitive flag and validation rules; a used variable must be set or have a default.
- `TPL-R04` Variable values are collected in order — default, environment variables prefixed PACKER_VAR_, auto-loaded and -var-file varfiles, then -var arguments — and the last assignment wins.
- `TPL-R05` Every supplied variable value must be convertible to the declared type constraint; failures produce diagnostics naming the source.
- `TPL-R06` locals' blocks evaluate expressions once per config and cannot be set externally; they may reference input variables.
- `TPL-R07` Variables marked sensitive are masked in logs and UI output.
- `TPL-R08` Variable 'validation' blocks enforce custom conditions; a false result fails the parse with the declared error message.
- `TPL-R09` data' blocks declare data sources whose values are fetched during preparation and can feed builder configs.
- `TPL-R10` The 'packer' block holds required_plugins (name to version+source), version constraints and HCP registry settings.
- `TPL-R11` -only and -except accept comma-separated glob patterns applied to builds, sources, provisioners and post-processors.
- `TPL-R12` Legacy JSON templates remain supported; 'fix' applies deprecation fixers and 'hcl2_upgrade' converts them to HCL2.
- `TPL-R13` Template functions include file(), templatefile(), timestamp(), uuid(), env and path functions plus plugin-exposed helpers.
- `TPL-R14` Only one 'error-cleanup-provisioner' block is allowed per build; it runs when the build fails.

**Stories:**
- `TPL-UC01` [P1] Template author writes an HCL2 template with variables and a build (TPL-R01, TPL-R02, TPL-R03)
  - Given a directory with template.pkr.hcl, when packer validate runs, then sources, variables and builds are parsed as one config
  - Given a variable without default or supplied value, when the template is evaluated, then validation fails naming the unset variable
- `TPL-UC02` [P1] Operator overrides variables via env, varfiles and flags (TPL-R04, TPL-R05)
  - Given variable 'region' default 'us-east-1', when PACKER_VAR_region=eu-west-1 and -var region=ap-south-1 are set, then 'ap-south-1' wins
  - Given a -var value incompatible with the declared type, when parsed, then a diagnostic reports the conversion failure
- `TPL-UC03` [P2] Operator selects a subset of builds with only/except (TPL-R11)
  - Given builds 'amazon-ebs.ubuntu' and 'virtualbox-iso.ubuntu', when -only=amazon-ebs.* runs, then only the amazon build executes
- `TPL-UC04` [P3] Maintainer upgrades a legacy JSON template (TPL-R12, TPL-R13)
  - Given a template.json, when hcl2_upgrade runs, then an equivalent .pkr.hcl is generated

## builds (BLD) - Build orchestration — prepare, builder run, sequential provisioners, post-processor chains, parallelism, error handling and artifact lifecycle.
- **Build**: name, type, builder, provisioners, post_processors, cleanup_provisioner, on_error, debug
- **Artifact**: builder_id, files, builder_metadata
- **Provisioner**: type, only_except, pause_before, timeout, max_retries, continue_on_error
- **PostProcessor**: type, name, config, keep_input_artifact
- States Build: prepared -> running -> succeeded | failed
- States Artifact: created -> processed -> kept | destroyed
- `BLD-R01` A build is identified by its source address (e.g. 'amazon-ebs.ubuntu'); each build runs one builder instance.
- `BLD-R02` Build execution requires Prepare() before Run(); Run panics if Prepare was not called.
- `BLD-R03` Provisioners run inside the builder via the provision hook, sequentially in template declaration order, against the builder's communicator.
- `BLD-R04` Provisioners can be filtered per build with 'only'/'except' and wrapped with pause_before, timeout, max_retries and continue_on_error behaviors.
- `BLD-R05` Provisioners require a communicator; if the builder exposes none (e.g. communicator 'none'), the provision hook fails with an explanatory error.
- `BLD-R06` An 'error-cleanup-provisioner' block is registered on the cleanup hook and runs when the build errors.
- `BLD-R07` Post-processors run after the builder artifact exists, in declared order within each chain; chains run sequentially.
- `BLD-R08` Each post-processor receives the previous artifact and returns a new one; a nil artifact halts that chain without error.
- `BLD-R09` keep_input_artifact defaults to the post-processor's recommendation; a user override is honored unless the post-processor forces keeping for integrity.
- `BLD-R10` Artifacts not kept are Destroy()ed; the original builder artifact is deleted unless a post-processor kept it; destroy failures accumulate as errors.
- `BLD-R11` Multiple builds run concurrently bounded by -parallelism; each build reports targeted UI output prefixed by build name.
- `BLD-R12` -on-error selects cleanup (default), abort, ask or run-cleanup-provisioner behavior when a build fails.
- `BLD-R13` Cancellation via context stops post-processor execution and prevents new builds from starting; in-flight work sees ctx.Done().
- `BLD-R14` -debug wraps provisioners so they can pause for interactive debugging; -force ignores communicator state checks.
- `BLD-R15` Build results are collected per build name; errors across components are aggregated into a multi-error returned to the command.

**Stories:**
- `BLD-UC01` [P1] Operator runs a full build end to end (BLD-R01, BLD-R02, BLD-R03, BLD-R07)
  - Given a prepared build, when Run executes, then builder produces an artifact, provisioners run in order, then post-processors transform it
  - Given a build whose builder returns nil artifact, when Run continues, then post-processors are skipped and nil is returned
- `BLD-UC02` [P1] Operator runs several builds in parallel (BLD-R11, BLD-R15)
  - Given 3 builds and -parallelism=2, when packer build runs, then at most 2 builds execute concurrently
- `BLD-UC03` [P2] Operator controls failure behavior (BLD-R06, BLD-R12, BLD-R14)
  - Given a failing build with -on-error=run-cleanup-provisioner, when the builder errors, then the error-cleanup-provisioner executes
  - Given -debug, when a provisioner reaches a breakpoint, then execution pauses for interactive input
- `BLD-UC04` [P2] Operator interrupts a running build (BLD-R13)
  - Given builds in progress, when SIGINT arrives, then context cancellation stops post-processors and no new builds start

## plugins (PLG) - Component plugins — discovery by naming convention and search order, plugin directories, installation via init/plugins commands and RPC serving.
- **Plugin**: name, type, version, path, source
- **Component**: type, name, plugin
- **PluginSet**: builders, provisioners, post_processors, data_sources
- `PLG-R01` Components (builders, provisioners, post-processors, data sources) are provided by external plugin binaries named 'packer-plugin-<type>-<name>' or 'packer-plugin-<name>'.
- `PLG-R02` Discovery searches the executable directory, then the plugin folder, then the current working directory; later matches override earlier ones so CWD has highest priority.
- `PLG-R03` The plugin folder comes from PACKER_PLUGIN_PATH when set — a single path only, multiple paths are rejected — otherwise <config-dir>/plugins.
- `PLG-R04` Plugin binaries may carry a version suffix in the filename used to select the latest installed version of each plugin.
- `PLG-R05` packer init' downloads and installs plugins declared in required_plugins blocks; 'plugins install' installs arbitrary plugin specs.
- `PLG-R06` plugins required' lists what the template needs, 'plugins installed' lists discovered plugins, and 'plugins remove' deletes installed ones.
- `PLG-R07` Plugins are served over RPC by a plugin server; the 'execute' command dispatches a component type to the right server.
- `PLG-R08` Serialization uses gob by default; protobuf is used when the 'execute -protobuf' flag is set and the plugin supports it.
- `PLG-R09` Unknown component references fail with an error listing available components, aided by did-you-mean suggestions.
- `PLG-R10` Internal components (e.g. shell, file, manifest, checksum provisioners/post-processors) ship inside core and are always discoverable without installation.
- `PLG-R11` Component configuration is prepared by sending the raw config to the plugin's Prepare method before any run.
- `PLG-R12` A plugin is invoked as a separate process spawned on demand; the core binary never links plugin code directly.

**Stories:**
- `PLG-UC01` [P1] Operator installs plugins required by a template (PLG-R05, PLG-R06)
  - Given a template with required_plugins, when packer init runs, then matching plugin binaries are fetched into the plugin folder
  - Given a template with required_plugins, when packer plugins required runs, then the template's required plugins are listed
- `PLG-UC02` [P1] Core discovers an installed builder plugin (PLG-R01, PLG-R02, PLG-R03)
  - Given packer-plugin-amazon-ebs_v1.2.3 in the plugin folder, when a build references source 'amazon-ebs.x', then the plugin is discovered and used
  - Given the same plugin name in both plugin folder and CWD, when discovery runs, then the CWD copy wins
- `PLG-UC03` [P2] Plugin author implements a component (PLG-R07, PLG-R08, PLG-R11, PLG-R12)
  - Given a plugin binary implementing the SDK, when packer execute calls its component, then config is Prepared then Provision/PostProcess/Run is invoked over RPC

## commands (CMD) - CLI command surface — build, validate, inspect, console, fmt, fix, init, plugins management, utility commands, exit codes and UI modes.
- **Command**: name, flags, exit_code
- **CliArgs**: template_path, variables, var_files, only, except, parallelism, on_error, debug, force
- `CMD-R01` The command set includes build, console, execute, fix, fmt, hcl2_upgrade, init, inspect, plugins (with installed/install/remove/required), validate, version, sbom-generate and verify-attestation.
- `CMD-R02` plugins' subcommands are also reachable via the singular alias 'plugin'.
- `CMD-R03` Commands return integer exit codes to the shell; 0 means success, non-zero (typically 1) signals failure, and fmt -check returns 3 when files need formatting.
- `CMD-R04` validate' parses the template and prepares components without running builders; -syntax-only stops after parsing.
- `CMD-R05` inspect' prints a summary of the template's variables, sources and builds; -machine-readable switches output format.
- `CMD-R06` console' opens an interactive HCL expression evaluator bound to the parsed template.
- `CMD-R07` fmt' rewrites .pkr.hcl and .pkrvars.hcl files to canonical format; -check only reports drift with exit code 3 and -write=false previews.
- `CMD-R08` fix' applies deprecation fixers to legacy JSON templates in place or to a target directory.
- `CMD-R09` version' prints the Packer version and build; checkpoint may append update information.
- `CMD-R10` sbom-generate' produces an SBOM document for a build's artifacts and 'verify-attestation' checks artifact attestations.
- `CMD-R11` Build flags include -var, -var-file, -only, -except, -parallelism, -on-error, -debug, -force, -machine-readable and -timestamp-ui.
- `CMD-R12` init' installs required plugins declared in the template's required_plugins blocks before other commands need them.

**Stories:**
- `CMD-UC01` [P1] Operator validates then builds a template (CMD-R04, CMD-R11)
  - Given an invalid template, when packer validate runs, then diagnostics are printed and exit code is non-zero
  - Given a valid template, when packer build -var-file=prod.pkrvars.hcl runs, then the build executes with those values
- `CMD-UC02` [P2] Template author formats and inspects templates (CMD-R05, CMD-R06, CMD-R07)
  - Given unformatted .pkr.hcl files, when packer fmt -check runs, then exit code 3 reports needed changes
  - Given a valid template, when packer inspect runs, then variables, sources and builds are summarized
- `CMD-UC03` [P3] Maintainer migrates a legacy JSON template (CMD-R08, CMD-R01)
  - Given template.json with deprecated fields, when packer fix runs, then fixers rewrite the deprecated syntax

## artifacts (ART) - Build artifacts and their post-processing — artifact interface, built-in post-processors, SBOMs and HCP Packer registry integration.
- **Artifact**: builder_id, files, builder_metadata, id
- **Manifest**: output_path, artifact_files, builder_type, build_name, custom_data
- **SBOM**: name, format, compressed_data
- **HCPRegistryConfig**: bucket_name, description, labels, bucket_labels
- States Artifact: created -> processed -> kept | destroyed
- `ART-R01` An artifact represents a single build output — typically one or more files plus builder metadata — and implements Files(), Id(), String() and Destroy().
- `ART-R02` Post-processors transform an input artifact into an output artifact; the manifest post-processor writes 'packer-manifest.json' by default listing artifact files and build metadata.
- `ART-R03` The checksum post-processor computes checksums of artifact files for integrity verification.
- `ART-R04` The compress post-processor compresses artifact files (e.g. gzip) as a new artifact.
- `ART-R05` The artifice post-processor uploads artifact files to remote storage (e.g. Amazon S3) using an artifice endpoint.
- `ART-R06` The 'hcp-sbom' provisioner generates SBOMs during the build; collected SBOMs are attached to build metadata.
- `ART-R07` sbom-generate' produces an SBOM document for artifacts and 'verify-attestation' validates artifact attestations.
- `ART-R08` An 'hcp_packer_registry' block in the template configures HCP Packer upload; bucket_name must be 3-36 ASCII letters, digits and hyphens.
- `ART-R09` hcp_packer_registry 'labels' is deprecated in favor of 'bucket_labels'; the two are mutually exclusive.
- `ART-R10` HCP integration can also be enabled via environment (HCP_PACKER_BUCKET_NAME / HCP_PACKER_REGISTRY) when no block is present.
- `ART-R11` Built-in data sources 'hcp-packer-iteration', 'hcp-packer-version', 'hcp-packer-image' and 'hcp-packer-artifact' expose HCP registry data to templates.
- `ART-R12` Artifact files are addressed by absolute or relative paths and post-processors may rename or reorganize them.

**Stories:**
- `ART-UC01` [P1] Operator builds an image and collects a manifest (ART-R01, ART-R02)
  - Given a build ending with the manifest post-processor, when it runs, then packer-manifest.json lists the artifact files and build metadata
- `ART-UC02` [P2] Operator publishes artifacts to HCP Packer (ART-R08, ART-R09, ART-R10, ART-R11)
  - Given a template with hcp_packer_registry bucket_name 'my-bucket', when the build runs, then build metadata and artifacts are uploaded to that bucket
  - Given both labels and bucket_labels set, when the template parses, then a diagnostic reports them as mutually exclusive
- `ART-UC03` [P3] Operator generates and verifies provenance data (ART-R06, ART-R07)
  - Given the hcp-sbom provisioner in a build, when it completes, then SBOM data is attached to the build metadata
  - Given artifacts with attestations, when verify-attestation runs, then attestation validity is reported

## Non-functional
- `NF01` Parallel builds are bounded by the -parallelism flag; values below 1 are clamped to unlimited concurrency.
- `NF02` Checkpoint telemetry is sent once per invocation unless disabled in the config file; signatures cache in the config dir.
- `NF03` Plugin RPC prefers protobuf when both sides support it; gob remains the default unless -protobuf is passed to execute.
- `NF04` UI output supports human, machine-readable (-machine-readable) and timestamped (-timestamp-ui) modes.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream hashicorp/packer at commit a6b45ea98389ea2b8affcc35d0544d5656ed7dfb on branch main.
- `A02` Builder/provisioner/post-processor plugin internals are covered only through core orchestration contracts.
- `A03` Legacy JSON template support is documented as still functional, with fixers migrating templates to HCL2.

## Constraints
- **team**: na: upstream open-source project (BUSL-1.1), community-maintained
- **deadline**: na: no deadline; upstream ships releases on its own cadence
- **budget_monthly**: na: CLI running on the operator machine; cost is the target cloud infrastructure only
- **infra_allowed**: ['Go >= 1.26 toolchain', 'local filesystem for templates and artifacts', 'plugin binaries over RPC on stdin/stdout (gob or protobuf)', 'HTTPS to HCP Packer and plugin release sources', 'any builder target (VM, cloud, container) via plugins']
- **infra_forbidden**: ['Kubernetes orchestration', 'Kafka event streaming', 'microservices decomposition', 'service mesh']

## Technical plan
- **language**: Go >= 1.26 single static binary
- **template_engine**: HCL2 (hashicorp/hcl) with legacy JSON template support
- **plugin_protocol**: RPC over stdin/stdout, gob by default with optional protobuf
- **state**: in-memory per run; no database
- **artifact_store**: local filesystem output directory
- **telemetry**: go-checkpoint HTTPS calls with opt-out
- `D01` Keep builders, provisioners, post-processors and data sources as external plugin processes
  - because: core ships without any cloud SDK; plugins isolate target-specific code and keep the CLI small (constraints.infra_allowed)
  - rejected: linking every builder into the core binary
  - accepted_loss: RPC serialization cost and plugin version skew on every component call
  - revisit_when: plugin startup overhead becomes the build bottleneck
- `D02` Orchestrate builds in-process with bounded parallelism instead of a job queue
  - because: NF01 bounds concurrency with -parallelism; a CLI run is short-lived so a queue adds nothing (constraints.infra_allowed)
  - rejected: a persistent job queue or daemon
  - accepted_loss: no resume of interrupted builds; -on-error cleanup must run in-process
  - revisit_when: upstream adds resumable builds
- `D03` Describe templates in HCL2 with typed variables and keep JSON only via fix/hcl2_upgrade
  - because: HCL2 gives validation, sensitive masking and expressions; JSON stays for backward compatibility (constraints.infra_allowed)
  - rejected: dropping JSON template support immediately
  - accepted_loss: two template parsers to maintain during migration
  - revisit_when: JSON template usage drops to zero upstream

## Data model
- **Artifact**: builder_id, files, builder_metadata, id
  - builder_id -> Build (many-to-one)
- **Manifest**: output_path, artifact_files, builder_type, build_name, custom_data
  - artifact_files -> Artifact (one-to-one)
- **SBOM**: name, format, compressed_data
- **HCPRegistryConfig**: bucket_name, description, labels, bucket_labels
- **Build**: name, type, builder, provisioners, post_processors, cleanup_provisioner, on_error, debug
  - builder -> Artifact (one-to-many)
  - provisioners -> Provisioner (one-to-many)
  - post_processors -> PostProcessor (one-to-many)
- **Provisioner**: type, only_except, pause_before, timeout, max_retries, continue_on_error
- **PostProcessor**: type, name, config, keep_input_artifact
  - config -> Artifact (one-to-many)
- **Command**: name, flags, exit_code
- **CliArgs**: template_path, variables, var_files, only, except, parallelism, on_error, debug, force
  - template_path -> Template (many-to-one)
- **Plugin**: name, type, version, path, source
- **Component**: type, name, plugin
  - plugin -> Plugin (many-to-one)
- **PluginSet**: builders, provisioners, post_processors, data_sources
- **Template**: directory, files, variables, sources, builds, datasources
  - variables -> Variable (one-to-many)
  - sources -> SourceBlock (one-to-many)
  - builds -> BuildBlock (one-to-many)
- **Variable**: name, type, default, description, sensitive, validations, values
- **SourceBlock**: type, name, config
- **BuildBlock**: name, sources, provisioners, post_processors, error_cleanup_provisioner
  - sources -> SourceBlock (many-to-many)
  - provisioners -> Provisioner (many-to-many)
  - post_processors -> PostProcessor (many-to-many)
  - error_cleanup_provisioner -> Provisioner (many-to-one)

## Contracts
- Contract `hcp-registry-upload` [http] artifacts -> HCP Packer (ART-R08, ART-R09, ART-R10, ART-R11)
  - idempotency: upload is keyed by bucket and build iteration; re-runs overwrite the same iteration
- Contract `plugin-download` [http] plugins -> GitHub Releases (PLG-R05, PLG-R06, CMD-R12)
  - idempotency: init installs each required_plugins entry once; installed versions are verified on re-run
- Contract `checkpoint-telemetry` [http] commands -> checkpoint.hashicorp.com (CMD-R09)
  - idempotency: one checkpoint call per invocation; result cached via the signature file

---
Gate status: OK
