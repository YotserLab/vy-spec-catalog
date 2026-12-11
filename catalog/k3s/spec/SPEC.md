# Spec (generated; do not edit)

**Lightweight, single-binary production Kubernetes distribution that lets operators bootstrap a compliant cluster on servers and edge devices with embedded datastore and minimal OS dependencies.**  (size M)

**Users:** cluster_operator: Person who installs, joins and configures k3s server nodes and the control plane datastore; node_operator: Person who runs k3s agent nodes and applies node labels, taints and agent-level configuration; workload_owner: Developer who deploys workloads through the Kubernetes API once the cluster is up; add_on_manager: Operator who drops manifest and Helm chart files into the server manifests directory

**Scope:** Server bootstrap and join: datastore selection (embedded etcd, sqlite via kine, external SQL), cluster token, TLS certificate provisioning and control-plane startup; Agent lifecycle: node registration via token and node-password secrets, kubelet websocket tunneling, OS and kernel setup, labels, taints and component disable flags; Manifest directory deployment: staged application of YAML files and HelmChart CRDs from the server data directory with periodic re-apply; Security posture: secrets encryption at rest, certificate rotation, node-password verification, CIS hardening flags and credential file handling; Upgrade plumbing: release channels, embedded component version pinning and system-upgrade-controller Plans for rolling upgrades

**Out of scope:** Full Kubernetes control-plane internals (scheduler, controllers, kubelet logic) which remain upstream Kubernetes semantics; Helm chart authoring and helm-controller internals; CNI plugin internals (Flannel/Canal backend implementations); Container image formats and containerd internals; system-upgrade-controller internals beyond the k3s-side channel and upgrade plumbing; Windows agent-specific service management details

## cluster (CLS) - Server bootstrap and datastore lifecycle - how a k3s server node selects, initializes or joins the cluster datastore and how cluster TLS material is provisioned.
- **ServerNode**: role, datastore_endpoint, cluster_url, token, tls_sans, server_args, node_name
- **Datastore**: backend, endpoint, credentials, snapshot_path, retain_count
- **ClusterJoin**: cluster_url, token, server, label
- States ServerNode: uninitialized -> initializing -> serving | joining
- States Datastore: uninitialized -> ready | restoring
- `CLS-R01` The first server node bootstraps standalone or with --cluster-init; subsequent servers join the same datastore via --server pointing at an existing server.
- `CLS-R02` The datastore backend is chosen by --datastore-endpoint (etcd, mysql, postgres, mariadb); when unset, embedded etcd is used for servers and sqlite (kine) for single-node installs.
- `CLS-R03` Cluster membership requires a shared token supplied via --token or K3S_TOKEN; the token also derives the node password used for agent registration.
- `CLS-R04` Server TLS certificates are generated locally with SANs covering node IPs, hostnames and configured DNS names; --tls-san appends extra SAN entries.
- `CLS-R05` Embedded etcd runs only on server nodes and is the managed datastore; external SQL databases are reachable only through the configured endpoint credentials.
- `CLS-R06` Datastore snapshots are produced by k3s etcd-snapshot on a configurable cron schedule, written to a configurable directory with a configurable retention count and optional compression.
- `CLS-R07` A failed datastore connection at startup is fatal; the server does not fall back to a different datastore or insecure defaults.
- `CLS-R08` Upstream component arguments pass through --kube-apiserver-arg, --kube-controller-manager-arg, --kube-scheduler-arg, --kubelet-arg and --etcd-arg as key=value pairs; malformed pairs abort startup.
- `CLS-R09` Embedded etcd membership changes are managed only by servers running a local apiserver; nodes without a local apiserver do not alter etcd membership.
- `CLS-R10` Cluster reset is an explicit operator action via --cluster-reset that deletes managed datastore membership and requires removing the reset flag file before a subsequent reset.
- `CLS-R11` On successful join, the server obtains client certificates and kubeconfig through the cluster bootstrap flow before serving the API.
- `CLS-R12` Server startup generates a temporary CA and client certificates used for internal component comms; these are stored under the k3s data directory and not committed to the repo.
- `CLS-R13` The server exposes health, readiness and Prometheus metrics HTTP endpoints so operators and orchestrators can probe liveness and scrape cluster metrics.

**Stories:**
- `CLS-UC01` [P1] Operator bootstraps the first server node of a cluster (CLS-R01, CLS-R02, CLS-R04, CLS-R12)
  - Given a host with no k3s data, when k3s server --cluster-init starts, then it initializes embedded etcd, generates TLS material and serves the Kubernetes API
  - Given --tls-san extra.example.com, when certificates are issued, then the SAN list contains the configured DNS name
- `CLS-UC02` [P1] Operator joins additional server nodes to an existing cluster (CLS-R01, CLS-R03, CLS-R11)
  - Given a running server at https://server1:6443 and a token, when k3s server --server https://server1:6443 starts on a second host, then it joins the shared datastore and becomes a control-plane member
  - Given a missing or wrong token, when the second server starts, then bootstrap fails and it does not serve the API
- `CLS-UC03` [P2] Operator configures an external datastore and snapshotting (CLS-R02, CLS-R05, CLS-R06)
  - Given --datastore-endpoint postgres://user:pass@db:5432/k3s, when the server starts, then cluster state is stored in the external database instead of embedded etcd
  - Given a snapshot schedule and retain count, when k3s etcd-snapshot runs, then compressed snapshots are written to the configured directory and older ones are pruned
- `CLS-UC04` [P2] Operator resets a corrupted embedded etcd cluster (CLS-R09, CLS-R10)
  - Given --cluster-reset and a reset flag already present, when the server restarts, then it refuses to reset again until the flag file is removed

## agent (AGT) - Agent node lifecycle - registration via token and node-password, kubelet API tunneling, OS/kernel setup, node labels and taints, and container runtime configuration.
- **AgentNode**: node_name, server_url, token, node_password, labels, taints, disabled_components, os_config
- **NodePasswordSecret**: node_name, password_hash, owner_reference
- **AgentTunnel**: server_endpoint, protocol, kubelet_api_proxy
- States AgentNode: unregistered -> registered -> ready -> disconnected
- `AGT-R01` An agent starts with --server URL and a token (flags or K3S_URL/K3S_TOKEN env); without both it cannot join the cluster.
- `AGT-R02` The agent registers as a Kubernetes Node via kubelet; the node name defaults to the hostname and can be overridden with --node-name.
- `AGT-R03` Each agent holds a node password stored server-side as a Secret in kube-system; the server verifies the hash before accepting registration from that node name.
- `AGT-R04` The kubelet API is not exposed on agent nodes; kubelet traffic is proxied through a websocket tunnel to the server control plane.
- `AGT-R05` Agent startup performs OS setup - cgroup detection and mounts, required sysctls and kernel modules, honoring --protect-kernel-defaults to avoid overriding host settings.
- `AGT-R06` --node-label and --node-taint set Node labels and taints at registration; labels use key=value and taints key=value:effect format.
- `AGT-R07` --disable accepts component names (coredns, servicelb, traefik, local-storage, metrics-server, flannel, kube-proxy, nodelocaldns); disabling networking components degrades pod networking.
- `AGT-R08` Container image pull credentials and registry mirrors come from /etc/rancher/k3s/registries.yaml; the file supports per-registry mirrors, configs and auth entries.
- `AGT-R09` Agent runtime configuration comes from /etc/rancher/k3s/config.yaml.d and /var/lib/rancher/k3s/agent/etc/containerd/config.toml.d template fragments merged at startup.
- `AGT-R10` The default pod network backend is Flannel VXLAN (UDP 8472); --flannel-backend selects wireguard, host-gw, ipsec or none, and external CNI is supported by disabling flannel.
- `AGT-R11` Node-password secrets gain an OwnerReference to their Node; secrets whose Node is deleted are garbage-collected after a minimum orphan age.
- `AGT-R12` Rootless agent mode runs k3s as an unprivileged user on Linux, requires cgroup v2 and user namespaces, and remaps privileged ports through rootlesskit.

**Stories:**
- `AGT-UC01` [P1] Operator joins a worker node to the cluster (AGT-R01, AGT-R02, AGT-R04)
  - Given K3S_URL and K3S_TOKEN set, when k3s agent starts, then it performs OS setup, registers a Node and proxies kubelet access through the server tunnel
  - Given no server URL or token, when k3s agent starts, then it exits with a configuration error
- `AGT-UC02` [P1] Operator labels and taints a node and disables optional components (AGT-R06, AGT-R07)
  - Given --node-label gpu=true --node-taint dedicated=gpu:NoSchedule, when the agent registers, then the Node carries the label and taint
  - Given --disable=servicelb --disable=traefik, when the agent starts, then those add-ons are not deployed on the cluster
- `AGT-UC03` [P2] Cluster rotates or resets a node password after credential compromise (AGT-R03, AGT-R11)
  - Given a node-password secret exists for node worker-1, when the node registers with a wrong password, then registration is rejected until the password matches or the secret is reset
  - Given the Node worker-1 is deleted, when the orphan age passes, then the node-password secret is garbage-collected
- `AGT-UC04` [P2] Operator configures private registry mirrors for image pulls (AGT-R08)
  - Given a registries.yaml mirror for docker.io, when a pod pulls an image from docker.io, then containerd resolves it through the configured mirror endpoint

## addons (ADD) - Server-side manifest directory deployment - how YAML files and HelmChart CRDs dropped in the server data directory are staged, applied and re-applied on change.
- **ManifestFile**: path, content_hash, mod_time, apply_state
- **Addon**: name, namespace, gvks, applied_at
- **HelmChart**: name, namespace, chart_url, values, failure_policy
- States ManifestFile: pending -> applied | failed -> pending
- States Addon: absent -> applied -> updated -> deleted
- `ADD-R01` k3s stages addon manifests from the server data directory (default manifests/ under the k3s data dir); only server nodes run the deploy controller.
- `ADD-R02` Every .yaml/.yml file in the manifests directory is applied to the cluster as plain Kubernetes objects; files are re-applied when content or modtime changes.
- `ADD-R03` A file containing multiple YAML documents is applied document by document; a document whose GVK was seen before is annotated to record previously applied group-version-kinds.
- `ADD-R04` Deleting a manifest file removes the objects it previously applied, unless the file was marked with the --disable-components mechanism or no longer applies.
- `ADD-R05` Helm-based add-ons are expressed as HelmChart CRs (helm.cattle.io/v1) applied like other manifests; the helm-controller reconciles chart install/upgrade from spec.chart and spec.valuesContent.
- `ADD-R06` Built-in add-ons (coredns, traefik, metrics-server, local-storage, svclb via HelmChart, rolebindings, runtimes) are staged from embedded templates with variable substitution at server start.
- `ADD-R07` Component disable flags (--disable coredns etc.) remove the corresponding embedded manifest before staging, so the add-on never reaches the cluster.
- `ADD-R08` Template placeholders like %{KUBERNETES_API}%, %{SYSTEM_DEFAULT_REGISTRY}% and %{CLUSTER_CIDR}% are substituted when built-in manifests are staged.
- `ADD-R09` Files whose modtime predates a fixed epoch (immutable filesystems) are always re-checked against the recorded checksum instead of relying on modtime.
- `ADD-R10` A deploy failure on one file is logged and retried on the next poll cycle; other files still apply, so one bad manifest does not block the rest.
- `ADD-R11` The watcher polls the manifests directory on a ~15 second interval; changes are picked up without a k3s restart.
- `ADD-R12` HelmChart failurePolicy retry makes the controller keep retrying a failed chart install; forceConflicts lets the chart overwrite resource fields it manages.

**Stories:**
- `ADD-UC01` [P1] Operator drops a custom manifest into the server manifests directory (ADD-R01, ADD-R02, ADD-R11)
  - Given a Deployment yaml written to <datadir>/manifests/myapp.yaml, when the watcher polls, then the objects are applied to the cluster within about 15 seconds
  - Given the file is edited, when content or modtime changes, then the updated objects are re-applied
- `ADD-UC02` [P1] Operator installs a Helm chart add-on via a HelmChart manifest (ADD-R05, ADD-R12)
  - Given a HelmChart CR pointing at a chart URL with valuesContent, when applied, then the helm-controller installs the chart and retries on failure per failurePolicy
- `ADD-UC03` [P2] Operator removes an add-on by deleting its manifest file (ADD-R04, ADD-R07)
  - Given an applied manifest file is deleted from the directory, when the watcher runs, then the objects it managed are removed from the cluster
  - Given --disable=traefik, when the server stages built-ins, then the traefik manifest is never created
- `ADD-UC04` [P3] Cluster runs on an immutable filesystem (e.g. Nix store) (ADD-R09)
  - Given a manifest with modtime before the immutable epoch, when polling, then the file is re-hashed and re-applied only when the checksum differs

## security (SEC) - k3s security posture - secrets encryption at rest, certificate rotation, node-password verification, CIS hardening flags and credential storage on disk.
- **EncryptionConfig**: provider, active_key, previous_keys, secrets_count, reencrypt_state
- **CertificateSet**: ca, serving_cert, client_cert, sans, rotation_state
- **NodePassword**: node_name, password_hash, rotation
- States EncryptionConfig: disabled -> prepare -> active -> rotating -> reencrypt_active -> reencrypt_finished
- States CertificateSet: valid -> expiring -> rotated
- `SEC-R01` --secrets-encryption enables encryption at rest for Kubernetes Secrets using the apiserver encryption provider config generated from local keys.
- `SEC-R02` Enabling or changing encryption runs a two-phase process - prepare generates the config, then a re-encryption pass rewrites stored secrets under the new key.
- `SEC-R03` Encryption providers supported are AES-CBC and SecretBox with 32-byte keys; the identity provider represents encryption disabled.
- `SEC-R04` A re-encryption run paginates Secrets in pages and emits progress/complete Events on affected objects so operators can observe progress.
- `SEC-R05` --rotate-certs triggers background rotation of serving and client certificates before expiry; rotation is non-disruptive on a healthy cluster.
- `SEC-R06` Certificate SANs include all node IPs and hostnames discovered at startup plus operator-configured --tls-san entries.
- `SEC-R07` Node-password secrets are stored as Kubernetes Secrets in kube-system with type k3s.cattle.io/node-password; the plaintext password is never stored server-side, only a hash.
- `SEC-R08` An agent presenting a node name whose password hash does not match is rejected; resetting the password requires updating the agent's token/password configuration.
- `SEC-R09` CIS hardening flags --secrets-encryption, --protect-kernel-defaults and restrictive defaults are part of the secure-by-default posture for production installs.
- `SEC-R10` Private keys and certificates are stored under the k3s data directory with restrictive file permissions and are never embedded in manifests or committed artifacts.
- `SEC-R11` Registries credentials and bootstrap tokens come from files (registries.yaml, config.yaml) or environment; they are passed to containerd without logging plaintext secrets.
- `SEC-R12` The API server audit and authn/z behavior is inherited from upstream Kubernetes flags passed via --kube-apiserver-arg.

**Stories:**
- `SEC-UC01` [P1] Operator enables encryption at rest for Secrets (SEC-R01, SEC-R02, SEC-R03, SEC-R04)
  - Given --secrets-encryption on a running server, when the re-encryption completes, then stored Secrets are unreadable without the encryption key and progress Events were emitted
- `SEC-UC02` [P2] Operator rotates certificates before expiry (SEC-R05, SEC-R06)
  - Given --rotate-certs, when certificates approach expiry, then new certs with the full SAN set are issued and components reload without API downtime
- `SEC-UC03` [P2] Cluster responds to a compromised node password (SEC-R07, SEC-R08)
  - Given a node-password secret for worker-1, when an agent presents the wrong password for that node name, then registration is rejected and the secret hash must be reset to admit the node again
- `SEC-UC04` [P3] Operator hardens a production install per CIS guidance (SEC-R09, SEC-R10, SEC-R12)
  - Given a production install with --secrets-encryption and --protect-kernel-defaults, when audited, then secrets are encrypted at rest and host kernel defaults are not overwritten

## updates (UPD) - Version and upgrade plumbing - release channels, embedded component version pinning, and the system-upgrade-controller integration for rolling k3s upgrades.
- **ReleaseChannel**: name, latest_version, update_url
- **Plan**: name, version, schedule, concurrency, prepared_image
- States ReleaseChannel: stable -> candidate | testing
- States Plan: pending -> running -> complete | failed
- `UPD-R01` k3s releases follow channels (stable, candidate, testing); --channel selects which channel metadata the node consults for updates.
- `UPD-R02` Embedded component versions (Kubernetes, containerd, Flannel, HelmChart CRDs) are pinned in the k3s binary manifest and stamped into staged add-on charts.
- `UPD-R03` Upgrades are driven by the system-upgrade-controller (deployed as a cluster add-on) which creates Plans that cordon, drain and restart nodes on a new image.
- `UPD-R04` A Plan targets either server or agent nodes via the k3s plan selector; server plans run on control-plane nodes and agent plans on workers.
- `UPD-R05` Before upgrading, the controller snapshots the datastore (etcd-snapshot) when configured; snapshot failure can abort the upgrade path depending on plan settings.
- `UPD-R06` Rolling upgrade order respects control-plane quorum - server nodes are upgraded one at a time and the plan completes only when all targeted nodes report the new version.
- `UPD-R07` A node that fails to come back after upgrade keeps its Plan job in a failed state and is not automatically retried indefinitely.
- `UPD-R08` k3s itself does not self-update the running binary; the upgrade mechanism replaces the binary and restarts the service under process supervision.
- `UPD-R09` Channel metadata is fetched over HTTPS from the configured update URL; an unreachable channel leaves nodes on their current version.
- `UPD-R10` Air-gapped installs can pin images and use --system-default-registry plus image-prepull DaemonSets instead of pulling from upstream registries.

**Stories:**
- `UPD-UC01` [P1] Operator upgrades the cluster through a new release channel (UPD-R01, UPD-R02, UPD-R03)
  - Given channel=stable and a new stable release, when the system-upgrade-controller runs, then it creates a Plan that rolls servers then agents onto the new k3s image
- `UPD-UC02` [P1] Cluster performs a zero-downtime rolling server upgrade (UPD-R05, UPD-R06, UPD-R07)
  - Given a 3-server cluster, when the server upgrade plan runs, then servers are upgraded sequentially, each returning healthy before the next, preserving etcd quorum
- `UPD-UC03` [P2] Air-gapped site upgrades without internet access (UPD-R10)
  - Given images pre-pulled to a private registry and --system-default-registry set, when the upgrade plan runs, then nodes pull the new k3s image from the private registry

## Non-functional
- `NF01` k3s ships as a single static binary with minimal OS dependencies; it must run on a POSIX host with a sane kernel and cgroup mounts, plus netfilter for networking.
- `NF02` Embedded etcd datastore is the default clustered storage for servers; sqlite (via kine) is the default for single-server installations and must be usable without external services.
- `NF03` Agent nodes must not expose the kubelet API on the node itself; kubelet access is tunneled to the control plane over websocket for security.
- `NF04` Secrets in the datastore may be encrypted at rest with provider-managed keys; enabling encryption performs a re-encryption pass over stored secrets.
- `NF05` Manifest directory watching applies changed files within roughly a 15-second poll interval; failed files are retried on the next cycle.
- `NF06` Certificate rotation and secrets re-encryption run as background controllers that must complete without downtime on a healthy cluster.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream k3s-io/k3s at commit daf36d108d1da2943bb6bbe935b94c99fb47858c on branch main; behavior of bundled upstream components (Kubernetes, containerd, Flannel) is covered only where k3s configures it.
- `A02` Coverage is partial by design: cluster bootstrap/join, agent registration and tunneling, manifest directory deployment, secrets encryption and upgrade channel plumbing are extracted; upstream Kubernetes internals are out of scope.
- `A03` Rules describe k3s-specific behavior only; generic Kubernetes API semantics are assumed known and not re-specified.

## Constraints
- **team**: k3s-io/k3s upstream community (SUSE/Rancher stewardship)
- **deadline**: na: continuously developed upstream project on the main branch
- **budget_monthly**: na: open-source project without a hosting or infrastructure budget
- **infra_allowed**: ['linux_bare_metal', 'virtual_machines', 'docker', 'arm64_edge_devices', 'self_hosted_control_plane']
- **infra_forbidden**: ['windows_host', 'proprietary_managed_control_plane', 'external_datastore_mandatory']

## Technical plan
- **language**: Go single static binary (k3s) with no external runtime dependencies (NF01)
- **control_plane**: Embedded Kubernetes API server, scheduler and controller-manager
- **datastore**: Embedded etcd default for clusters; sqlite via kine for single-server; external MySQL/PostgreSQL via kine (NF02)
- **runtime**: containerd CRI with Flannel CNI (VXLAN default, wireguard/host-gw/ipsec-vxlan optional)
- **addons**: Manifest directory watch plus HelmChart CRDs (helm.cattle.io/v1) reconciled by a helm-controller add-on
- **agent**: k3s agent nodes registering via kubelet over a websocket tunnel; kubelet API never exposed (NF03)
- **security**: Secrets encryption at rest, certificate rotation, node-password Secrets and CIS hardening flags (NF04)
- **upgrades**: Release channels plus system-upgrade-controller Plans for cordon/drain rolling upgrades
- `D01` Ship a full Kubernetes-compatible control plane as one binary instead of requiring an external distribution.
  - because: k3s is a Kubernetes distribution; constraints.infra_forbidden lists proprietary_managed_control_plane and external_datastore_mandatory, so the control plane must be self-contained (NF01, NF02).
  - rejected: Requiring kubeadm plus separate etcd and add-on installation.
  - accepted_loss: k3s must track and pin upstream Kubernetes, containerd and Flannel versions inside one release.
  - revisit_when: Upstream Kubernetes changes outpace the single-binary packaging model.
- `D02` Embedded etcd for clustered servers and sqlite via kine for single-server installs, with external SQL only via --datastore-endpoint.
  - because: A working cluster must bootstrap with zero external services (NF02); constraints.infra_forbidden forbids external_datastore_mandatory.
  - rejected: Mandating an external etcd cluster or managed database for every install.
  - accepted_loss: sqlite via kine is not intended for multi-server clusters; operators must choose correctly at bootstrap.
  - revisit_when: kine loses parity with etcd for workloads k3s targets.
- `D03` Proxy kubelet traffic through a websocket tunnel to the server instead of exposing the kubelet API on agents.
  - because: Agent nodes must not expose the kubelet API; tunneling keeps the attack surface on the control plane (NF03, AGT-R04).
  - rejected: Exposing kubelet on a node port reachable from the network.
  - accepted_loss: All kubelet traffic transits the server, adding a hop and server load.
  - revisit_when: mTLS kubelet serving on agents becomes the upstream default.
- `D04` Apply add-ons by polling a manifests directory and reconciling HelmChart CRDs instead of a bundled installer.
  - because: Operators can drop YAML or Helm charts into one directory and changes apply within ~15 seconds without restart (ADD-R11, NF05).
  - rejected: A package manager or imperative add-on install commands.
  - accepted_loss: Per-file apply failures are retried blindly on the next poll and there is no dependency ordering across files.
  - revisit_when: Add-on dependency ordering becomes a recurring operator problem.

## Data model
- **ManifestFile**: path, content_hash, mod_time, apply_state
  - path -> Addon (many-to-one)
- **Addon**: name, namespace, gvks, applied_at
  - manifests -> ManifestFile (one-to-many)
  - helm_chart -> HelmChart (one-to-one)
- **HelmChart**: name, namespace, chart_url, values, failure_policy
- **AgentNode**: node_name, server_url, token, node_password, labels, taints, disabled_components, os_config
  - node_name -> NodePasswordSecret (one-to-one)
  - node_name -> AgentTunnel (one-to-one)
  - node_name -> NodePassword (one-to-one)
- **NodePasswordSecret**: node_name, password_hash, owner_reference
  - node_name -> AgentNode (many-to-one)
- **AgentTunnel**: server_endpoint, protocol, kubelet_api_proxy
  - server_endpoint -> ServerNode (many-to-one)
- **ServerNode**: role, datastore_endpoint, cluster_url, token, tls_sans, server_args, node_name
  - datastore_endpoint -> Datastore (many-to-one)
  - cluster_url -> ClusterJoin (one-to-many)
- **Datastore**: backend, endpoint, credentials, snapshot_path, retain_count
- **ClusterJoin**: cluster_url, token, server, label
  - server -> ServerNode (many-to-one)
- **EncryptionConfig**: provider, active_key, previous_keys, secrets_count, reencrypt_state
- **CertificateSet**: ca, serving_cert, client_cert, sans, rotation_state
- **NodePassword**: node_name, password_hash, rotation
  - node_name -> AgentNode (many-to-one)
- **ReleaseChannel**: name, latest_version, update_url
  - channel -> Plan (one-to-many)
- **Plan**: name, version, schedule, concurrency, prepared_image
  - channel -> ReleaseChannel (many-to-one)
  - node_selector -> AgentNode (many-to-many)
  - node_selector -> ServerNode (many-to-many)

## Contracts
- Contract `manifest_apply` [job] addons -> Kubernetes API server (kube-apiserver) (ADD-R01, ADD-R02, ADD-R03, ADD-R04, ADD-R09, ADD-R10, ADD-R11)
  - idempotency: Each manifest file is content-hashed; unchanged files are skipped and per-GVK deletes are tracked so re-apply is safe (ADD-R02, ADD-R03, ADD-R09).
  - on_failure: A failed file is logged and retried on the next ~15s poll while other files still apply (ADD-R10, ADD-R11, NF05).
- Contract `helmchart_reconcile` [job] addons -> helm-controller add-on (ADD-R05, ADD-R06, ADD-R07, ADD-R08, ADD-R12)
  - idempotency: HelmChart CRs are applied like other manifests; the controller reconciles desired state idempotently (ADD-R05).
  - on_failure: failurePolicy retry keeps retrying a failed chart install and forceConflicts resolves field ownership conflicts (ADD-R12).
- Contract `agent_registration` [http] agent -> cluster (AGT-R01, AGT-R02, AGT-R03, AGT-R04, AGT-R06, CLS-R11)
  - idempotency: Node registration is keyed by node name plus node-password hash; rejoining with the same credentials is idempotent (AGT-R03, CLS-R11).
  - on_failure: An agent presenting a wrong password hash is rejected; resetting the password requires operator action (AGT-R03, SEC-R08).
- Contract `secrets_encryption` [job] security -> Kubernetes API server (kube-apiserver) (SEC-R01, SEC-R02, SEC-R03, SEC-R04, SEC-R09)
  - idempotency: Encryption is a two-phase prepare then re-encrypt pass over paginated Secrets; already-encrypted Secrets are skipped (SEC-R01, SEC-R02, SEC-R04).
  - on_failure: Re-encryption emits progress and complete Events per page so operators can track or abort a partial run (SEC-R04).
- Contract `certificate_rotation` [job] security -> cluster -> agent (SEC-R05, SEC-R06, SEC-R10)
  - idempotency: Rotation runs in the background before expiry and is non-disruptive on a healthy cluster (SEC-R05, NF06).
  - on_failure: na: rotation failure leaves the current certificates valid until expiry; operators see rotation_state on CertificateSet.
- Contract `upgrade_plan` [job] updates -> cluster -> agent (UPD-R03, UPD-R04, UPD-R05, UPD-R06, UPD-R07, UPD-R08)
  - idempotency: Each Plan targets a node selector and version; nodes already on the target version are skipped by the controller (UPD-R03, UPD-R04).
  - on_failure: A node that fails to come back keeps its Plan job failed and is not automatically retried; datastore snapshot failure can block the plan (UPD-R05, UPD-R07).
- Contract `channel_metadata` [http] updates -> k3s release channel update server (UPD-R01, UPD-R02, UPD-R09, UPD-R10)
  - idempotency: Channel metadata is fetched over HTTPS; an unreachable channel leaves nodes on their current version (UPD-R01, UPD-R09).
  - on_failure: na: fetch failure is non-fatal; nodes keep running the installed version until the channel is reachable.

---
Gate status: OK
