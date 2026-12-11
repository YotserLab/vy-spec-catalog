# Spec (generated; do not edit)

**CLI and Go library that renders Kubernetes manifests from kustomization files, composing bases, overlays, generators, patches and transformers into plain YAML.**  (size M)

**Users:** author: Person who writes kustomization.yaml files, bases, overlays, patches, generators and plugin configs; operator: Person or CI pipeline that runs kustomize build/edit on a local directory or remote git URL

**Scope:** kustomization file discovery, loading, validation and deprecated-field handling; resources and components accumulation, recursive bases and remote (git/HTTP) loading; builtin generators for ConfigMaps, Secrets and Helm charts with hash-suffixed names; patches (strategic merge, JSON6902, unified) with target selectors and ordering; builtin transformers: namespace, prefix/suffix, labels, annotations, images, replicas, replacements, vars; external exec/fn plugins, validators and custom transformer configurations; kustomize CLI build and edit commands, flags and output behavior

**Out of scope:** Kubernetes API server behavior; kustomize only emits YAML, it never applies resources; kubectl apply/rollout and cluster-side controllers; Helm chart authoring; kustomize only consumes rendered charts; The kyaml low-level YAML toolkit internals beyond what the build pipeline uses; Kustomize v3 legacy behavior differences not present in this codebase

## kustomization (KUS) - Kustomization file discovery, resource and component accumulation, remote bases, load restrictions and local-config filtering.
- **Kustomization**: kind, api_version, resources, components, namespace, name_prefix, name_suffix, deprecated_fields
- **Resource**: api_version, kind, name, namespace, origin
- States Kustomization: source -> loaded -> accumulated -> customized
- States Resource: declared -> accumulated -> transformed -> output
- `KUS-R01` A directory is a kustomization when it contains exactly one of kustomization.yaml, kustomization.yml or Kustomization; zero or multiple matches fail the build.
- `KUS-R02` Unknown fields in the kustomization file are rejected, and kind must be Kustomization (apiVersion v1beta1) or Component (apiVersion v1alpha1).
- `KUS-R03` A resources entry resolving to a file is parsed as YAML manifests (multi-document allowed); an entry resolving to a directory or remote URL is built as a nested kustomization.
- `KUS-R04` A nested kustomization is fully customized (its own transformers applied) before its output merges into the parent accumulator; the parent's transformers run afterwards.
- `KUS-R05` Resources are identified by apiVersion+kind+name+namespace; two accumulated resources with the same id fail the build with a duplicate-id error.
- `KUS-R06` Remote bases load from git URLs with an optional ?ref= parameter and files over HTTP(S); they are fetched and built like local paths.
- `KUS-R07` With root-only load restrictions (the default), every file a kustomization reads must live inside its root directory; '..' escapes are rejected.
- `KUS-R08` A resource annotated with 'config.kubernetes.io/local-config: true' is dropped from the build output unless local configs are explicitly included.
- `KUS-R09` components entries must point to directories whose kustomization has kind Component; component output merges into the referencing kustomization's accumulator without standalone emission.
- `KUS-R10` Deprecated fields (bases, commonLabels, imageTags, patchesJson6902, patchesStrategicMerge, vars) still function but print deprecation warnings to stderr.
- `KUS-R11` crds entries supply CustomResourceDefinition schemas so custom resources are recognized as operands and their reference fields are known.
- `KUS-R12` openapi.path loads an OpenAPI schema document used to validate custom resources and locate name/namespace reference fields during patching.
- `KUS-R13` A kustomization namespace propagates to HelmChart entries in descendant kustomizations when the chart does not set its own namespace.
- `KUS-R14` Any accumulation or parse failure aborts the whole build; the error message names the offending file or resource id.

**Stories:**
- `KUS-UC01` [P1] Author builds an overlay that customizes a shared base kustomization (KUS-R03, KUS-R04, KUS-R05)
  - Given a base directory with kustomization.yaml and a deployment, when an overlay lists the base under resources, then the base is built first and the overlay's transformers apply to its output
  - Given two bases emitting a Deployment named app, when the overlay builds, then the build fails with a duplicate-id error
- `KUS-UC02` [P2] Author reuses a Component across several kustomizations (KUS-R09, KUS-R10)
  - Given a directory with kind Component containing a namespace transformer, when referenced via components, then its rules apply inside the referencing kustomization and no separate output is produced
  - Given a components entry pointing to a kind Kustomization, when built, then the build fails reporting the expected kind Component
- `KUS-UC03` [P2] Author builds from a remote git base pinned to a ref (KUS-R06, KUS-R07)
  - Given a resources entry 'https://github.com/org/repo//base?ref=v1.2.0', when built, then the base at that ref is fetched and customized like a local directory
  - Given a kustomization reading '../outside/file.yaml', when built with root-only restrictions, then the build fails with a security error

## generators (GEN) - Built-in generators for ConfigMaps, Secrets and Helm charts, key-value sources, merge/replace behavior and content-hash name suffixes.
- **GeneratorEntry**: name, namespace, behavior, literals, files, envs, options
- **GeneratedResource**: kind, name, data, hash_suffix
- **HelmChart**: name, repo, version, values_file
- States GeneratorEntry: declared -> resolved -> emitted
- States GeneratedResource: generated -> hashed -> operand
- States HelmChart: declared -> inflated -> emitted
- `GEN-R01` configMapGenerator and secretGenerator create one resource per entry from literals, files and env files.
- `GEN-R02` A files entry accepts "key=path"; without "key=" the file basename becomes the key, and a directory source iterates files whose basename is a valid key.
- `GEN-R03` envs files are parsed as KEY=VALUE lines, blank lines and '#' comments are skipped, and a key repeated across sources fails the build.
- `GEN-R04` A generated resource name is namePrefix + name + content hash suffix; setting disableNameSuffixHash (globally or per generator) removes the suffix.
- `GEN-R05` The hash suffix is deterministic, derived from the sha256 of the generated content, so identical content yields an identical name across builds.
- `GEN-R06` behavior 'create' fails when a resource with the same id already exists; 'merge' merges data keys into the existing resource; 'replace' substitutes it entirely.
- `GEN-R07` Generated resources become ordinary operands afterwards, so name prefix/suffix, labels, namespace, patches and images all apply to them.
- `GEN-R08` secretGenerator defaults type to Opaque, accepts a type override, and normalizes stringData into data like the Kubernetes API server.
- `GEN-R09` helmCharts entries render charts through the built-in HelmChartInflationGenerator; helmGlobals supplies chartHome and configHome.
- `GEN-R10` generatorOptions apply to every generator unless a per-generator options block overrides them field by field.
- `GEN-R11` The generators field accepts inline YAML configs or file paths for custom generator plugins, loaded like transformers.
- `GEN-R12` labels, annotations and the immutable flag declared in generatorOptions are copied onto each generated resource.

**Stories:**
- `GEN-UC01` [P1] Author generates a ConfigMap from literals and an env file (GEN-R01, GEN-R03, GEN-R04, GEN-R05)
  - Given literals 'app=web' and envs 'config.env', when built, then a ConfigMap named <prefix>-<name>-<hash> contains both key sets
  - Given the same generator inputs in two different overlays, when built, then both produce the identical hashed name
  - Given a repeated key in two env files, when built, then the build fails reporting the duplicate key
- `GEN-UC02` [P2] Author merges a Secret patch over a base Secret via behavior (GEN-R06, GEN-R08)
  - Given a base Secret with keys a and b, when a secretGenerator with behavior merge adds key c, then the output Secret keeps a and b and gains c
  - Given a secretGenerator with behavior replace on an existing Secret, when built, then the emitted Secret contains only the generator's keys
- `GEN-UC03` [P2] Author inflates a Helm chart as part of the build (GEN-R09, GEN-R10)
  - Given a helmCharts entry with name, repo and version, when built with --enable-helm, then the rendered chart resources join the operand set
  - Given helmGlobals chartHome set, when the chart inflates, then charts resolve under that home directory

## patches (PAT) - Patches field and legacy patch fields, target selectors, strategic-merge vs JSON6902 semantics and patch ordering.
- **Patch**: path, inline_patch, target, options, patch_kind
- States Patch: declared -> resolved -> applied
- `PAT-R01` A patches entry must set exactly one of patch (inline content) or path (file); setting both or neither fails the build.
- `PAT-R02` A patch without target is matched to resources by its own metadata (name and kind); a patch with target selects by group/version/kind/name/namespace plus label and annotation selectors.
- `PAT-R03` The patch text is auto-detected as strategic-merge or JSON6902; content matching neither format, or ambiguous content, fails the build.
- `PAT-R04` Strategic merge patches merge maps recursively and replace scalars and lists; custom resources merge correctly only when their CRD schema is known.
- `PAT-R05` JSON6902 patches apply RFC 6902 operations (add, remove, replace, move, copy, test) to every selected resource.
- `PAT-R06` Legacy patchesStrategicMerge and patchesJson6902 entries are folded into the patches list; patchesJson6902 requires a target selector.
- `PAT-R07` A patch that selects no resource fails the build.
- `PAT-R08` By default a patch cannot change the target's name or kind; options.allowNameChange and options.allowKindChange opt in per patch.
- `PAT-R09` Patches apply in listed order, each one seeing the result of the previous patches, and multiple patches may target the same resource.
- `PAT-R10` A single patch file may hold multiple documents; each document is applied independently to its matching target.

**Stories:**
- `PAT-UC01` [P1] Author overrides a Deployment image in an overlay with a strategic merge patch (PAT-R02, PAT-R04)
  - Given a base Deployment, when a patch file sets spec.template.spec.containers[0].image, then the overlay output carries the new image
  - Given a patch file whose metadata.name matches no resource, when built, then the build fails
- `PAT-UC02` [P2] Author applies a JSON6902 patch to resources selected by label (PAT-R02, PAT-R05, PAT-R08)
  - Given a target selecting kind Deployment with labelSelector app=web, when a JSON6902 patch adds an env var, then every matching Deployment gains it
  - Given a patch that renames metadata.name without allowNameChange, when built, then the build fails

## transformers (TRN) - Built-in transformers (namespace, prefix/suffix, labels, annotations, images, replicas, replacements, vars) and their fixed application order.
- **TransformerConfig**: namespace, name_prefix, name_suffix, labels, common_annotations, images, replicas, replacements, vars
- **Resource**: api_version, kind, name, namespace, labels, back_references
- States TransformerConfig: declared -> configured -> applied
- States Resource: accumulated -> renamed -> referenced -> output
- `TRN-R01` Builtin transformers run in a fixed order per kustomization level: strategic merge patches, unified patches, namespace, namePrefix, nameSuffix, labels, annotations, JSON6902 patches, replicas, images, replacements.
- `TRN-R02` namePrefix and nameSuffix rename resources and then rewrite all known back-references (subjects, secretKeyRef, configMapKeyRef, service selectors) to the new names.
- `TRN-R03` Back-references inside custom resources or non-standard fields are not rewritten unless field specs are supplied via configurations or CRD schemas.
- `TRN-R04` namespace sets metadata.namespace on every namespaced resource; cluster-scoped kinds are left unchanged.
- `TRN-R05` A labels entry adds pairs to metadata.labels only; includeSelectors also updates selector and pod-template fields, includeTemplates and includeVolumeClaimTemplates widen it further; commonLabels acts like includeSelectors.
- `TRN-R06` Label keys and values must be valid Kubernetes label syntax; invalid pairs fail the build.
- `TRN-R07` commonAnnotations adds key-value pairs to metadata.annotations of every accumulated resource.
- `TRN-R08` images entries match containers by image name; newName renames the image, newTag replaces the tag, tagSuffix appends to it, and digest replaces tag and digest together, taking precedence over newTag.
- `TRN-R09` replicas entries set spec.replicas on the named workload resources.
- `TRN-R10` replacements copy a value from a source fieldPath, or a literal sourceValue, into N target fieldPaths selected by a selector minus reject selectors.
- `TRN-R11` Deprecated vars substitute $(NAME) placeholders with values read from referenced resource fields after names have been finalized.
- `TRN-R12` After all transformers run, generated resources get their content-hash name suffix, and back-references are fixed again before output.
- `TRN-R13` sortOptions.order (legacy by default, or fifo) controls output ordering; a kustomization sortOptions overrides the CLI --reorder flag.
- `TRN-R14` buildMetadata originAnnotations, transformerAnnotations and managedByLabel control provenance annotations; managedByLabel adds a label recording the kustomize version.

**Stories:**
- `TRN-UC01` [P1] Author applies namespace, prefix and labels across an overlay (TRN-R01, TRN-R02, TRN-R04, TRN-R05)
  - Given a base Deployment and ServiceAccount, when the overlay sets namespace prod, namePrefix team-, and labels app=web, then every namespaced resource is renamed, re-namespaced and labelled, and RoleBinding subjects follow the rename
  - Given a custom resource referencing the Deployment by name, when prefixed, then the reference is not rewritten unless field specs cover it
- `TRN-UC02` [P2] Author uses replacements to copy a value between resources (TRN-R10)
  - Given a ConfigMap holding an endpoint and a Deployment env var target, when a replacement copies metadata.name to spec.template.spec.containers[0].env[0].value, then the output carries the copied value
- `TRN-UC03` [P2] Operator pins image digests without editing manifests (TRN-R08)
  - Given an image entry name nginx with digest sha256:abc, when built, then every container using nginx runs by digest regardless of its tag

## plugins (PLG) - External generator, transformer and validator plugins (exec and KRM fn), plugin loading restrictions and custom transformer configurations.
- **PluginConfig**: kind, api_version, path_or_inline, runtime
- **Validator**: config, must_not_modify
- States PluginConfig: declared -> resolved -> executed
- States Validator: declared -> executed -> verified
- `PLG-R01` generators, transformers and validators entries accept inline YAML configs or file paths that describe a plugin invocation.
- `PLG-R02` Exec plugins run as local subprocesses speaking the KRM function protocol, exchanging a ResourceList as JSON on stdin and stdout.
- `PLG-R03` Running exec and container plugins requires --enable-alpha-plugins; plugin binaries resolve from the plugin config home (KUSTOMIZE_PLUGIN_HOME or the XDG config dir).
- `PLG-R04` fn plugins are KRM functions executed with configurable network access, volume mounts and environment variables via fn options.
- `PLG-R05` configurations entries merge custom fieldSpecs into the builtin transformer configs so custom fields participate in prefix, suffix, labels, namespace and annotations.
- `PLG-R06` Validators run like transformers but must leave the resource map unchanged; any modification fails the build.
- `PLG-R07` helmCharts is implemented as a builtin generator plugin driven by helmGlobals and helmCharts fields rather than external plugin loading.
- `PLG-R08` Plugin loading honors plugin restrictions, so plugin files must stay inside allowed roots unless restrictions are disabled.

**Stories:**
- `PLG-UC01` [P1] Author wires a custom exec transformer into a kustomization (PLG-R01, PLG-R02, PLG-R03)
  - Given a transformers entry pointing to a plugin config, when built with --enable-alpha-plugins, then the plugin binary runs and its output ResourceList replaces the input
  - Given the same kustomization without --enable-alpha-plugins, when built, then plugin execution is rejected
- `PLG-UC02` [P2] Author extends builtin transformers to cover custom resource fields (PLG-R05)
  - Given a configurations file adding a fieldSpec for spec.template.spec.containers[].image, when an images entry runs, then the custom field is rewritten
- `PLG-UC03` [P2] Author adds a validator that rejects invalid manifests (PLG-R06)
  - Given a validators entry running a checking function, when it mutates a resource, then the build fails reporting the validator changed the resource map

## cli (CLI) - kustomize command surface: build rendering, output and restriction flags, helm and plugin enablement, edit subcommands and error behavior.
- **Command**: name, args, flags, output
- States Command: invoked -> executed -> exited
- `CLI-R01` kustomize build DIR renders the kustomization under DIR (or '.' when omitted) to multi-document YAML on stdout; DIR may be a local path or a git URL with an optional ?ref=.
- `CLI-R02` The --output/-o flag writes the rendered manifests to a file or directory instead of stdout.
- `CLI-R03` --load-restrictor accepts LoadRestrictionsRootOnly (default) or LoadRestrictionsNone, which disables the root-only file restriction.
- `CLI-R04` helmCharts rendering requires --enable-helm; --helm-command, --helm-api-versions, --helm-kube-version and --helm-debug tune the Helm invocation.
- `CLI-R05` --enable-alpha-plugins enables exec and fn plugins; --network, --network-name, --mount and --env control fn function execution.
- `CLI-R06` --enable-managedby-label adds a label recording the kustomize version to every output resource.
- `CLI-R07` kustomize edit subcommands modify kustomization.yaml in place, including add/remove resources, set name prefix or suffix, and fix deprecated fields.
- `CLI-R08` Deprecation warnings for legacy fields print to stderr so stdout stays clean YAML.
- `CLI-R09` Any accumulation, plugin or transform failure exits non-zero with an error message; partial manifests are not printed.

**Stories:**
- `CLI-UC01` [P1] Operator renders a local overlay to a file in CI (CLI-R01, CLI-R02, CLI-R09)
  - Given a directory with kustomization.yaml, when 'kustomize build . -o out.yaml' runs, then out.yaml holds the multi-document rendered manifests
  - Given a kustomization with a failing patch, when built, then the command exits non-zero and prints no manifests
- `CLI-UC02` [P2] Operator builds a remote git base with relaxed load restrictions (CLI-R01, CLI-R03)
  - Given a git URL with ?ref=, when 'kustomize build <url> --load-restrictor LoadRestrictionsNone' runs, then the remote kustomization renders to stdout

## Non-functional
- `NF01` Builds are deterministic; identical inputs produce byte-identical output including generated-name hashes.
- `NF02` Content hash suffixes are 10 characters derived from sha256 of the generated resource, computed once at the root build.
- `NF03` Deprecation warnings go to stderr so stdout remains valid multi-document YAML.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes kubernetes-sigs/kustomize api+cli modules at commit 046e4a1610746b2c8223985b1190463f56c9f2f7 on branch master.
- `A02` Helm chart inflation is covered at the kustomization contract level; helm CLI internals belong to the helm project.
- `A03` The fn-plugin container runtime details are summarized; exact OCI/runtime flags are CLI surface, not business rules.

## Constraints
- **team**: na: upstream kubernetes-sigs project maintained by SIG contributors; no fixed delivery team
- **deadline**: na: no fixed deadline; rolling releases from master
- **budget_monthly**: na: no budget; Apache-2.0 Go CLI and library
- **infra_allowed**: ['local filesystem', 'git remotes', 'HTTP(S) endpoints', 'Helm chart repositories', 'container runtime for fn plugins']
- **infra_forbidden**: ['Kubernetes API server access during build', 'persistent state between invocations']

## Technical plan
- **cli**: kustomize CLI (Go) exposing build and edit subcommands over the krusty API
- **engine**: api/krusty accumulation pipeline: load -> accumulate -> customize -> emit YAML
- **yaml**: kyaml low-level YAML toolkit for parse, patch and field-path manipulation
- **generators**: builtin generators for ConfigMap, Secret and Helm chart inflation with content-hash names
- **plugins**: exec and fn (KRM function) plugins gated behind --enable-alpha-plugins
- **output**: multi-document YAML on stdout or files; deterministic bytes (NF01)
- `D01` kustomize renders Kubernetes manifests client-side and never contacts a cluster during build
  - because: builds must be deterministic and offline; cluster access is forbidden by constraints.infra_forbidden and determinism is required by NF01
  - rejected: server-side or cluster-aware templating
  - accepted_loss: no live cluster state (CRDs, webhooks) can influence rendering unless schemas are supplied via openapi/crds fields
  - revisit_when: users demand cluster-aware rendering as a first-class mode
- `D02` Generated resources get a 10-char content-hash name suffix derived once at the root build
  - because: identical inputs must produce byte-identical output while name changes still trigger rollouts on content change (NF01, NF02, GEN-R04, GEN-R05)
  - rejected: hashing per build level or omitting hashes entirely
  - accepted_loss: generated names change whenever content changes, which can surprise git diffs
  - revisit_when: a stable-name mode becomes the default upstream
- `D03` Builtin transformers run in a fixed order per kustomization level
  - because: patches, namespace, prefix/suffix, labels and replacements must compose predictably regardless of declaration order (TRN-R01)
  - rejected: user-defined transformer ordering
  - accepted_loss: power users cannot reorder builtin transformations
  - revisit_when: upstream exposes configurable transformer ordering
- `D04` External plugins are gated behind --enable-alpha-plugins and speak the KRM function protocol
  - because: exec plugins exchange ResourceList JSON on stdin/stdout and fn plugins run as containers; keeping them opt-in limits the trusted surface (PLG-R02, PLG-R03, PLG-R04)
  - rejected: loading arbitrary plugins by default
  - accepted_loss: plugin users must pass an explicit flag
  - revisit_when: plugins graduate from alpha and the flag is removed

## Data model
- **Command**: name, args, flags, output
  - args -> Kustomization (many-to-one)
- **Kustomization**: kind, api_version, resources, components, namespace, name_prefix, name_suffix, deprecated_fields
  - resources -> Resource (one-to-many)
  - patches -> Patch (one-to-many)
  - transformers -> TransformerConfig (one-to-many)
  - generators -> GeneratorEntry (one-to-many)
- **Resource**: api_version, kind, name, namespace, origin, labels, back_references
  - back_references -> Resource (many-to-many)
  - target -> Patch (many-to-one)
- **GeneratorEntry**: name, namespace, behavior, literals, files, envs, options
  - name -> GeneratedResource (one-to-many)
- **GeneratedResource**: kind, name, data, hash_suffix
  - name -> GeneratorEntry (many-to-one)
- **HelmChart**: name, repo, version, values_file
  - name -> GeneratedResource (one-to-many)
- **Patch**: path, inline_patch, target, options, patch_kind
  - target -> Resource (many-to-one)
- **PluginConfig**: kind, api_version, path_or_inline, runtime
  - config -> Validator (one-to-many)
- **Validator**: config, must_not_modify
  - config -> PluginConfig (many-to-one)
  - config -> Resource (many-to-many)
- **TransformerConfig**: namespace, name_prefix, name_suffix, labels, common_annotations, images, replicas, replacements, vars
  - namespace -> Resource (one-to-many)

## Contracts
- Contract `remote_base_loading` [http] kustomization -> git_server -> http_file_server (KUS-R03, KUS-R06, KUS-R07)
  - idempotency: remote bases resolve by git ref/commit or HTTP URL; identical refs render identically (KUS-R06)
- Contract `helm_inflation` [http] generators -> helm_repository (GEN-R09, PLG-R07, CLI-R04)
  - idempotency: charts are pinned by repo+version and inflated once per build; output feeds ordinary resources (GEN-R09)
- Contract `exec_plugins` [job] plugins -> exec_plugin_binary (PLG-R01, PLG-R02, PLG-R03, PLG-R08, CLI-R05, CLI-R09)
  - idempotency: each plugin invocation exchanges a ResourceList JSON document on stdin/stdout (PLG-R02)
  - on_failure: a plugin failure aborts the whole build and no partial manifests are printed (CLI-R09)
- Contract `fn_containers` [job] plugins -> container_runtime (PLG-R04, CLI-R05, CLI-R09)
  - idempotency: fn functions run as containers with declared network, mount and env options per invocation (PLG-R04)
  - on_failure: a failing container function fails the build; no partial output is emitted (CLI-R09)
- Contract `build_pipeline` [job] cli -> manifest_pipeline (CLI-R01, CLI-R02, CLI-R03, CLI-R08, CLI-R09, KUS-R14, PAT-R07)
  - idempotency: identical inputs produce byte-identical multi-document YAML including hash suffixes (NF01, NF02)
  - on_failure: any accumulation, plugin or transform failure exits non-zero with stderr diagnostics and clean stdout (CLI-R08, CLI-R09)

---
Gate status: OK
