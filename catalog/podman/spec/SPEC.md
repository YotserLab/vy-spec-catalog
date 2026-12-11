# Spec (generated; do not edit)

**Daemonless Docker-compatible container engine for running OCI containers, pods, images, volumes and networks locally, rootless or remote.**  (size L)

**Users:** rootless_user: Unprivileged user running podman via user namespaces and rootlesskit; the primary supported mode on Linux desktops; root_user: Administrator running podman as root on a Linux host with full engine access; api_client: Remote client (podman-remote, Go bindings, CI) driving the engine through the podman system service REST API; system_admin: Operator who installs and configures registries.conf, containers-storage, CNI/netavark plugins, aardvark-dns, quadlet generators and podman machines

**Scope:** Container lifecycle in libpod: OCI spec generation, states, stop/kill/pause, healthchecks, restart policies, exec/attach, commit/export; Pod model: shared namespaces, infra container, aggregate states, shared volumes and lifecycle commands; Image lifecycle: pull/push/tag/build via buildah, containers-storage, registries auth, save/load, prune, signing; Volume lifecycle: named/anonymous/bind/tmpfs storage, drivers, mount/export/import, cleanup; Network lifecycle: netavark/CNI drivers (bridge, macvlan, ipvlan, none), aardvark-dns, port publishing, rootless pasta/slirp4netns; Quadlet: declarative systemd unit generation from .container/.pod/.volume/.network/.kube/.build/.image files; Kubernetes interoperability: podman play kube, kube down/generate/apply; Remote surface: podman system service REST API, podman-remote, bindings, connections/contexts, events, podman machine VMs

**Out of scope:** Buildah build engine internals (bud flags, cache implementation) beyond how podman build delegates to it; containers/image and containers/storage library internals beyond observable image/volume behavior; CNI plugin and netavark/aardvark-dns implementation internals; conmon and OCI runtime (runc/crun) internals; podman compose orchestration (delegates to external compose providers); Desktop UI (Podman Desktop) and Kube Play YAML generation details; Windows/macOS client-only code paths beyond podman machine behavior

## containers (CNR) - Container lifecycle in libpod: OCI spec generation, states, stop/kill/pause semantics, healthchecks, restart policies, exec/attach, filesystem and image operations.
- **Container**: id, name, image, state, created, started, finished, exit_code, health, restart_policy, labels, env, mounts, networks, ports, pid, conmon_pid
- States Container: configured -> created -> running | paused | exited | stopped -> removing
- `CNR-R01` A container is described by an OCI runtime configuration generated from CLI flags or a container config, executed by an OCI runtime (runc/crun) under conmon supervision.
- `CNR-R02` Container states progress configured -> created -> running -> paused/exited/stopped -> removing, with unknown marking an error state.
- `CNR-R03` podman run combines create and start; podman create stores the container in created state without executing its process.
- `CNR-R04` podman stop sends SIGTERM to PID 1 and escalates to SIGKILL after the stop timeout (default 10 seconds) before the container reports exited.
- `CNR-R05` podman kill delivers a specified signal (default SIGKILL) to the container's PID 1; --all targets every container on the host.
- `CNR-R06` podman pause freezes all container processes via the cgroup freezer and unpause resumes them; paused containers reject exec until resumed.
- `CNR-R07` Restart policies are no/none (never restart), always (restart unconditionally), on-failure (restart on non-zero exit) and unless-stopped (restart unless explicitly stopped).
- `CNR-R08` A healthcheck defined by CMD, interval, start-period, retries and timeout is executed periodically by conmon and reported as starting, healthy or unhealthy.
- `CNR-R09` podman exec runs a new process inside a running container sharing its namespaces; it fails when the container is not running.
- `CNR-R10` podman attach connects the client stdio to the container's main process; detaching leaves the container running and its output available via logs.
- `CNR-R11` Environment variables and labels are stored per container and returned by inspect/export; secret values are injected via --env, --env-file or --secret rather than baked into the image.
- `CNR-R12` podman cp copies files between the container filesystem and the host in either direction; podman mount exposes the container rootfs read-only at a host path.
- `CNR-R13` podman rm requires the container to be stopped unless --force is given; podman rm --all removes all stopped containers and podman container prune removes them in bulk.
- `CNR-R14` podman commit creates a new image from a container's filesystem state; podman export writes the rootfs as a tarball and podman import restores one into the image store.
- `CNR-R15` podman wait blocks until a container exits and returns its exit code, enabling scripting of dependent actions.

**Stories:**
- `CNR-UC01` [P1] User runs a container from an image with env vars, published ports and a restart policy (CNR-R01, CNR-R03, CNR-R07, CNR-R11)
  - Given an image name and -p and --restart flags, when podman run executes, then the container starts in running state with mapped ports and the requested restart policy recorded
  - Given a container that exits with code 1 and restart policy on-failure, when the process exits, then podman restarts it
- `CNR-UC02` [P1] User inspects, execs into and stops a running container (CNR-R04, CNR-R09, CNR-R10)
  - Given a running container, when podman exec runs a command, then it executes inside the container's namespaces
  - Given a running container, when podman stop is issued, then SIGTERM is sent and after the timeout SIGKILL forces exit
- `CNR-UC03` [P2] User cleans up stopped containers and unused images (CNR-R13, IMG-R06)
  - Given stopped containers exist, when podman container prune runs, then all stopped containers are removed and running ones untouched

## pods (POD) - Pod model: grouping of containers that share namespaces, the infra container, pod states aggregation, lifecycle commands and shared volumes.
- **Pod**: id, name, state, labels, containers, volumes, infra_container, created
- States Pod: created -> running | paused | degraded -> stopped | exited -> removing
- `POD-R01` A pod groups containers that share a single network namespace (and optionally IPC and UTS namespaces) so they reach each other on localhost.
- `POD-R02` Creating a pod starts an infra (pause) container that holds the shared namespaces; member containers join the pod's namespaces instead of creating their own.
- `POD-R03` Pod states are created, running, paused, degraded, stopped, exited and error; degraded means at least one but not all member containers are running.
- `POD-R04` podman pod start starts the infra container then member containers in creation order; podman pod stop stops members then infra.
- `POD-R05` podman pod kill and podman pod pause act on all member containers at once; podman pod unpause resumes the shared namespaces.
- `POD-R06` podman pod rm removes the pod and every member container; --force removes members that are still running.
- `POD-R07` Volumes declared on pod create are shared mounts available to every container added to the pod.
- `POD-R08` Containers added to a pod cannot define their own network namespace settings; their network config is ignored in favor of the pod's.
- `POD-R09` podman pod logs, top and stats aggregate output and metrics across all member containers of the pod.
- `POD-R10` Pod members resolve each other by name via aardvark-dns; the pod name is also resolvable as a DNS alias inside the pod.
- `POD-R11` podman pod clone copies the pod definition and member container configurations into a new pod.
- `POD-R12` podman pod prune removes all stopped pods in bulk; podman pod exists and ps support the same name and label filters as containers.

**Stories:**
- `POD-UC01` [P1] User creates a pod with an infra container and adds app containers sharing its network (POD-R01, POD-R02, POD-R07, POD-R08)
  - Given a pod created with --share net, when a container is added with podman run --pod, then it shares the pod network namespace and resolves pod members by name
  - Given a pod volume, when two member containers mount it, then both see the same files
- `POD-UC02` [P1] User starts, inspects and stops the whole pod as a unit (POD-R03, POD-R04, POD-R05, POD-R06)
  - Given a pod with running members, when podman pod stop runs, then every member and the infra container stop in order
  - Given one member crashed and others running, when pod status is read, then the pod reports degraded
- `POD-UC03` [P2] User removes pods and their containers during cleanup (POD-R06, POD-R12)
  - Given stopped pods exist, when podman pod prune runs, then all stopped pods and their containers are removed

## images (IMG) - Image lifecycle: content-addressed manifests and layers in containers-storage, registry pull/push with auth, tagging, build via buildah, save/load and pruning.
- **Image**: id, names, digest, size, created, layers, architecture, os, labels, history
- States Image: absent -> present -> tagged -> untagged -> removed
- `IMG-R01` Images are content-addressed manifests plus layers stored in containers-storage; every image operation resolves names or IDs against this local store.
- `IMG-R02` podman pull downloads an image from a registry resolved by registries.conf, including unqualified-search registries for short names.
- `IMG-R03` Registry authentication is performed by podman login/logout and stored per registry; pull and push of private images require valid credentials.
- `IMG-R04` podman tag creates an additional name pointing to the same image ID; podman untag removes one name and podman rmi removes a name or the image itself.
- `IMG-R05` podman rmi refuses to remove an image still used by a container unless --force is given; podman image prune removes dangling or unused images.
- `IMG-R06` podman build builds images from a Containerfile using buildah, supporting multi-stage builds, layer caching and --secret mounts that never enter the image.
- `IMG-R07` podman save exports images to a tar archive and podman load imports them back; podman import creates an image from a rootfs tarball.
- `IMG-R08` podman image history shows the layer history of an image and podman image tree and podman image diff inspect layered filesystem contents.
- `IMG-R09` podman image mount mounts an image's filesystem read-only on the host for inspection; podman image unmount releases it.
- `IMG-R10` podman search queries registries for matching image names; podman image exists checks whether a name or ID is present locally.
- `IMG-R11` Image signing and verification use sigstore signatures (podman image sign/verify); registries.conf policy controls TLS and insecure-registry acceptance.
- `IMG-R12` podman image scp copies images between hosts over SSH; podman image trust manages per-registry policy scopes.

**Stories:**
- `IMG-UC01` [P1] User pulls an image, tags it for a private registry and pushes it with credentials (IMG-R02, IMG-R03, IMG-R04)
  - Given registry credentials stored by podman login, when podman push runs against a private registry, then the image is uploaded and a digest is reported
  - Given a pulled image, when podman tag adds a new name, then both names resolve to the same image ID
- `IMG-UC02` [P1] User builds an image from a Containerfile and runs a container from it (IMG-R06)
  - Given a Containerfile with multi-stage build and cached layers, when podman build runs, then a runnable image is produced in containers-storage
  - Given --secret during build, when the image is inspected, then the secret value is absent from the layers
- `IMG-UC03` [P2] User archives, transfers and cleans up images (IMG-R05, IMG-R07, IMG-R12)
  - Given images saved to tar, when podman load runs on another host, then the images become available locally
  - Given dangling images, when podman image prune runs, then only unused layers are removed

## volumes (VOL) - Volume lifecycle: named and anonymous persistent storage via containers-storage drivers, bind mounts, tmpfs, mount/export/import and cleanup semantics.
- **Volume**: name, driver, mountpoint, options, labels, scope, created, in_use
- States Volume: absent -> created -> mounted -> unmounted -> removed
- `VOL-R01` Volumes are named or anonymous persistent directories managed by containers-storage volume drivers and referenced by containers at mount time.
- `VOL-R02` podman volume create makes a named volume; podman volume inspect shows driver, mountpoint and options; podman volume rm removes volumes not in use.
- `VOL-R03` podman volume rename renames an unused volume; rename fails while any container still references the volume.
- `VOL-R04` podman volume mount mounts a volume on the host filesystem (requires root privileges) and podman volume unmount releases it; --all acts on every mounted volume.
- `VOL-R05` podman volume export streams volume content as a tar archive and podman volume import restores a volume from such an archive.
- `VOL-R06` podman volume prune removes all unused volumes in bulk; --all additionally removes volumes not referenced by any container config.
- `VOL-R07` A bind mount maps a host path directly into the container; a named volume mounts storage managed by podman; tmpfs mounts exist only for the container's lifetime.
- `VOL-R08` Anonymous volumes created by -v /container/path without a name receive a generated name; --rm on run deletes them when the container is removed.
- `VOL-R09` A volume cannot be removed while a container uses it; podman volume rm --force deletes the volume reference anyway where supported.
- `VOL-R10` Volume options (for example NFS type, device and o= options) are passed to the driver at mount and recorded in volume inspect output.
- `VOL-R11` podman volume reload refreshes volume state after external changes to the volume store.

**Stories:**
- `VOL-UC01` [P1] User creates a named volume and mounts it into a container for persistent data (VOL-R01, VOL-R02, VOL-R07)
  - Given a created named volume, when a container mounts it, then data written inside persists after the container is removed
  - Given a bind mount, when the container writes files, then they appear directly on the host path
- `VOL-UC02` [P2] User inspects, mounts on host and exports volume data (VOL-R04, VOL-R05)
  - Given a volume, when podman volume export runs, then a tar stream of its content is produced on stdout
  - Given a mounted volume, when podman volume unmount runs, then the host mountpoint is released
- `VOL-UC03` [P3] User renames and prunes unused volumes (VOL-R03, VOL-R06, VOL-R09)
  - Given unused volumes exist, when podman volume prune runs, then only volumes not referenced by containers are removed
  - Given a volume in use by a container, when podman volume rm runs, then the removal fails

## networks (NET) - Network lifecycle: CNI/netavark plugins, bridge/macvlan/ipvlan/none drivers, aardvark-dns name resolution, port publishing, connect/disconnect and rootless networking.
- **Network**: name, driver, subnets, gateway, dns_enabled, labels, options, created
- States Network: absent -> created -> active -> removed
- `NET-R01` Podman networks are implemented by CNI/netavark plugins; the default private bridge network named podman is created automatically.
- `NET-R02` podman network create supports drivers bridge (default), macvlan, ipvlan and none; --network none gives a container no external connectivity.
- `NET-R03` Bridge networks assign container IPs from configured subnets, provide NAT-based outbound connectivity and support port publishing.
- `NET-R04` aardvark-dns resolves container names to their IPs within a network, enabling service discovery by container or pod name.
- `NET-R05` podman network connect attaches a container to an additional network with optional aliases; podman network disconnect detaches it.
- `NET-R06` podman network inspect reports driver, subnets, gateway, DNS settings and per-network options for a named network.
- `NET-R07` podman network rm removes a network only when no containers are attached; podman network prune removes all unused networks.
- `NET-R08` Port publishing maps host ports to container ports for tcp, udp or sctp and can bind to a specific host IP.
- `NET-R09` Rootless networking forwards published ports through pasta or slirp4netns since the user cannot bind privileged host ports directly.
- `NET-R10` DNS for containers is controlled by --dns, --dns-search and --dns-option flags or aardvark-dns when enabled on the network.
- `NET-R11` Network labels and options (for example internal, disable_dns and mtu) are recorded and returned by inspect and list.
- `NET-R12` podman network reload re-reads network configuration and plugin state after external changes.

**Stories:**
- `NET-UC01` [P1] User creates a bridge network and runs containers that discover each other by name (NET-R01, NET-R02, NET-R03, NET-R04)
  - Given a created bridge network, when two containers join it, then each resolves the other's name to its assigned IP
  - Given --network none, when a container runs, then it has loopback only and no external route
- `NET-UC02` [P1] User publishes ports and connects containers to multiple networks (NET-R05, NET-R08, NET-R09)
  - Given a container with -p 8080:80, when it listens on port 80, then host port 8080 forwards to it (via pasta/slirp4netns when rootless)
  - Given a container on two networks, when network connect adds a second, then it can be reached on both subnets
- `NET-UC03` [P2] User inspects and removes unused networks (NET-R06, NET-R07, NET-R12)
  - Given unused networks exist, when podman network prune runs, then only networks with no attached containers are removed
  - Given a network with attached containers, when podman network rm runs, then the removal fails

## quadlets (QUA) - Quadlet: declarative .container/.pod/.volume/.network/.kube/.build/.image files compiled by quadlet-generator into systemd units for rootful and rootless containers.
- **QuadletFile**: path, extension, section_keys, install_section
- **GeneratedUnit**: name, type, dependencies, wanted_by
- States QuadletFile: absent -> installed -> active -> removed
- `QUA-R01` Quadlet files use extensions .container, .pod, .volume, .network, .kube, .build and .image and are compiled into systemd units by quadlet-generator.
- `QUA-R02` Keys inside a .container file (Image=, ContainerName=, PublishPort=, Volume=, Environment=) map directly to podman run/create flags.
- `QUA-R03` An [Install] section declares systemd integration via WantedBy, Also, DefaultInstance and Alias keys.
- `QUA-R04` A .pod unit creates a pod and .container units can depend on it via Pod=, sharing its network namespace.
- `QUA-R05` .volume and .network units materialize podman volumes and networks before dependent .container units start.
- `QUA-R06` .kube units run podman play kube on Kubernetes YAML; .build and .image units produce container images via buildah/podman build.
- `QUA-R07` podman quadlet install copies a file into the generator directory; list, print, rm and exists manage generated units.
- `QUA-R08` Quadlet supports both system scope (/etc/containers/systemd) and user scope (~/.config/containers/systemd) generators.
- `QUA-R09` ExecStartPost and related hooks run additional podman commands after the generated unit starts or stops.
- `QUA-R10` Generated units only take effect after systemd daemon-reload and appear in systemctl alongside native units.

**Stories:**
- `QUA-UC01` [P1] User defines a .container file and gets a systemd-managed container (QUA-R01, QUA-R02, QUA-R03, QUA-R10)
  - Given a .container file with Image= and PublishPort= keys, when the generator runs, then a systemd service unit equivalent to podman run --rm is produced
  - Given [Install] WantedBy=default.target, when the unit is enabled, then it starts with the system
- `QUA-UC02` [P1] User composes a pod with shared network and volumes via .pod plus .container files (QUA-R04, QUA-R05)
  - Given a .pod file and member .container files referencing Pod=, when started, then all members share the pod network namespace and declared volumes
- `QUA-UC03` [P2] User deploys Kubernetes YAML and image builds as systemd units (QUA-R06, QUA-R09)
  - Given a .kube file pointing at a manifest, when the unit starts, then podman play kube applies it and ExecStartPost hooks run podman commands

## kube-play (KUB) - Kubernetes YAML interoperability: podman play kube converts k8s manifests into pods/containers/secrets, kube down removes generated resources, kube generate exports podman objects as YAML, and kube apply pushes to clusters.
- **KubeManifest**: source, kinds, namespaces
- **GeneratedResource**: kind, name, labels, podman_object
- States KubeManifest: absent -> parsed -> applied -> torn_down
- `KUB-R01` podman play kube converts Kubernetes YAML (pods, deployments, replica sets, daemon sets, services, secrets) into podman pods, containers, volumes and secrets.
- `KUB-R02` Workload controllers such as Deployment are expanded into pod replicas; Services become port publishing rules on the generated pods.
- `KUB-R03` Kubernetes Secrets and ConfigMaps are materialized as tmpfs mounts or podman volumes inside the generated containers.
- `KUB-R04` Generated resources carry io.podman.kube labels so podman kube down can identify and remove exactly what play kube created.
- `KUB-R05` podman kube down removes pods, containers and volumes created by a previous play kube run for the same manifest.
- `KUB-R06` podman play kube accepts manifests from a file path, stdin (-) or an HTTP(S) URL and supports --replace to tear down existing resources first.
- `KUB-R07` Play options include --creds for registry credentials, --seccomp-profile-root for custom seccomp profiles and --network/--dns overrides.
- `KUB-R08` Kinds that cannot be represented in podman (for example Ingress, RBAC and CRDs) are skipped and reported in the PlayKubeReport.
- `KUB-R09` podman kube generate converts existing podman pods, containers and volumes into Kubernetes YAML manifests.
- `KUB-R10` podman kube apply pushes local podman pod, container or volume definitions to a Kubernetes cluster when a kubeconfig file is provided.

**Stories:**
- `KUB-UC01` [P1] User applies a Kubernetes Deployment YAML and gets running podman pods (KUB-R01, KUB-R02, KUB-R04)
  - Given a Deployment manifest with 3 replicas, when podman play kube runs, then 3 podman pods are created with containers matching the spec
  - Given a Service manifest, when play kube runs, then the generated pods publish the service ports
- `KUB-UC02` [P1] User tears down resources created by play kube (KUB-R04, KUB-R05)
  - Given resources labeled by play kube, when podman kube down runs, then only those resources are removed and unrelated pods stay untouched
- `KUB-UC03` [P2] User converts between podman and Kubernetes representations (KUB-R08, KUB-R09, KUB-R10)
  - Given a podman pod, when podman kube generate runs, then a Kubernetes Pod YAML is emitted
  - Given a manifest with unsupported kinds, when play kube runs, then a report lists the skipped kinds

## remote-api (API) - Remote access surface: podman system service REST API (compat + libpod), podman-remote CLI, bindings client, contexts/connections, events streaming, SSH stdio and podman machine VMs.
- **ServiceEndpoint**: protocol, address, tls, timeout, api_version
- **Connection**: name, uri, identity, default
- **Machine**: name, provider, state, cpus, memory, disk
- States ServiceEndpoint: absent -> listening -> stopped
- States Machine: absent -> created -> running -> stopped -> deleted
- `API-R01` podman system service exposes a versioned REST API over unix sockets, TCP or SSH-forwarded stdio; the version is negotiated through the URL path prefix.
- `API-R02` The API is served by podman itself in-process (no separate daemon); requests execute libpod operations with the privileges of the service account.
- `API-R03` TCP endpoints support TLS via --tls-cert, --tls-key and --tls-client-ca; unix socket endpoints are local-only and need no TLS.
- `API-R04` podman-remote and the Go bindings client speak the same REST API as local podman; they select endpoints through named connections and contexts.
- `API-R05` podman system connection add/login/logout manage registry credentials for remote endpoints; podman system context selects the active connection.
- `API-R06` The /events endpoint streams libpod events for container, pod, image, network and volume lifecycle changes to API clients.
- `API-R07` Compat API endpoints mirror the Docker Engine API surface while libpod-specific endpoints live under /libpod for podman-only features.
- `API-R08` podman system service --time=0 keeps the service alive indefinitely; dial-stdio pipes the API over SSH without opening a network port.
- `API-R09` podman machine manages lightweight VMs (QEMU, Apple Hypervisor, WSL2, Hyper-V) that provide a Linux podman engine on macOS and Windows.
- `API-R10` podman machine init creates the VM disk image; start, stop, restart, ssh, inspect, list and rm manage its lifecycle; podman auto-connects to the machine socket.
- `API-R11` Remote API requests carry no per-user authorization beyond socket permissions or TLS client certs; the service account's UID determines access.
- `API-R12` Unsupported API versions are rejected with an error; clients pin a major API version and the server negotiates compatible endpoints.

**Stories:**
- `API-UC01` [P1] User exposes the podman API and drives it with podman-remote or the bindings client (API-R01, API-R03, API-R04, API-R07)
  - Given podman system service --time=0 unix:///run/podman/podman.sock, when podman-remote --url points at it, then all container operations work identically to local podman
  - Given a TCP endpoint with TLS flags, when a client connects without a valid cert, then the connection is refused
- `API-UC02` [P1] User connects to a remote podman host over SSH without opening ports (API-R08, API-R05)
  - Given ssh access to a host running podman system service --time=0, when podman system connection add uses ssh://, then podman-remote executes commands on the remote engine
- `API-UC03` [P2] User on macOS or Windows runs podman inside a managed VM (API-R09, API-R10)
  - Given podman machine init on macOS, when podman machine start runs, then a VM boots and podman commands transparently target it via its socket
  - Given a running machine, when podman machine ssh is invoked, then an interactive shell inside the VM opens

## Non-functional
- `NF01` Podman is daemonless; every CLI/API invocation runs libpod in-process so a crash of one command cannot corrupt a shared daemon state.
- `NF02` Rootless operation must work without root privileges via user namespaces, rootlesskit, pasta or slirp4netns for networking.
- `NF03` State is persisted in containers-storage (boltdb/graph drivers) and survives restarts; containers are restored to their last state on engine startup.
- `NF04` The REST API is versioned under a URL prefix and keeps backward compatibility for supported major versions.
- `NF05` Long-running containers are supervised by conmon, which reaps the container process and forwards signals even if the CLI exits.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream containers/podman at commit cd77b3f7ed7cec9ab0772ff4a0588aa48923c5a1 on branch main.
- `A02` Coverage is partial: buildah internals, containers/image, containers/storage, CNI/netavark/aardvark-dns and OCI runtimes are treated as external dependencies described only at their contract boundary.
- `A03` There is no multi-user authorization model; access control is OS-level (UID, socket permissions, TLS) rather than application roles.
- `A04` podman compose is out of scope because it delegates to external compose providers rather than implementing orchestration itself.

## Constraints
- **team**: na: cataloged upstream project (containers/podman); no delivery team
- **deadline**: na: no deadline; continuously developed open-source project
- **budget_monthly**: na: self-hosted open-source project; no budget constraint
- **infra_allowed**: ['Linux host with user namespaces for rootless mode (NF02)', 'systemd for service management and Quadlet units', 'QEMU, Apple Hypervisor, WSL2 or Hyper-V for podman machine VMs', 'containers-storage on local filesystem (NF03)']
- **infra_forbidden**: ['kubernetes cluster', 'kafka', 'service-mesh']

## Technical plan
- **cli**: Go CLI built on cobra
- **engine**: libpod run in-process, daemonless (NF01)
- **runtime**: OCI runtime (runc/crun) supervised by conmon (NF05)
- **api**: versioned REST over unix socket, TCP or SSH stdio (NF04)
- **storage**: containers-storage with boltdb/graph drivers (NF03)
- **network**: netavark/CNI plugins plus aardvark-dns
- **build**: image builds delegated to buildah
- **init**: systemd units via Quadlet; podman machine VMs via QEMU/Hypervisor.framework/WSL2/Hyper-V
- `D01` Run the engine daemonless inside each CLI or API-serving process
  - because: a single failing command cannot corrupt shared daemon state (NF01)
  - rejected: a persistent privileged daemon like the Docker engine model
  - accepted_loss: no shared in-memory cache; every invocation re-reads containers-storage
  - revisit_when: remote API latency or multi-client contention demands a daemon
- `D02` Persist all engine state in containers-storage on the host filesystem
  - because: state survives restarts and works rootless without external services (NF02, NF03)
  - rejected: an external database for container/image/volume metadata
  - accepted_loss: storage-driver quirks and manual storage maintenance
  - revisit_when: storage backend diversity outgrows overlay and driver support
- `D03` Supervise long-running containers with conmon instead of the client process
  - because: the monitor reaps the container process and forwards signals even when the CLI exits (NF05)
  - rejected: client-held stdio and lifecycle without a monitor process
  - accepted_loss: one extra process per running container
  - revisit_when: the OCI runtime interface changes the supervision model
- `D04` Expose a Docker-compatible REST API surface alongside libpod-specific endpoints
  - because: existing Docker tooling and CI keep working while pod-specific features stay reachable (NF04)
  - rejected: a podman-only API breaking Docker clients
  - accepted_loss: the compat layer must track Docker API changes
  - revisit_when: Docker API drift makes compatibility unsustainable

## Data model
- **Container**: id, name, image, state, created, started, finished, exit_code, health, restart_policy, labels, env, mounts, networks, ports, pid, conmon_pid
  - image -> Image (many-to-one)
  - networks -> Network (many-to-many)
  - mounts -> Volume (many-to-many)
- **Image**: id, names, digest, size, created, layers, architecture, os, labels, history
  - image -> Container (one-to-many)
- **Pod**: id, name, state, labels, containers, volumes, infra_container, created
  - containers -> Container (one-to-many)
  - volumes -> Volume (one-to-many)
- **Network**: name, driver, subnets, gateway, dns_enabled, labels, options, created
  - networks -> Container (many-to-many)
- **Volume**: name, driver, mountpoint, options, labels, scope, created, in_use
  - mounts -> Container (many-to-many)
- **KubeManifest**: source, kinds, namespaces
  - kinds -> GeneratedResource (one-to-many)
- **GeneratedResource**: kind, name, labels, podman_object
- **QuadletFile**: path, extension, section_keys, install_section
  - install_section -> GeneratedUnit (one-to-many)
- **GeneratedUnit**: name, type, dependencies, wanted_by
  - name -> QuadletFile (many-to-one)
- **ServiceEndpoint**: protocol, address, tls, timeout, api_version
  - uri -> Connection (one-to-many)
- **Connection**: name, uri, identity, default
  - uri -> ServiceEndpoint (many-to-one)
- **Machine**: name, provider, state, cpus, memory, disk
  - name -> ServiceEndpoint (one-to-one)

## Contracts
- Contract `engine_rest_api` [http] remote-api -> podman-remote and Go bindings (API-R01, API-R03, API-R07, API-R11)
  - idempotency: REST calls map 1:1 to libpod operations; mutating calls are not retried automatically
- Contract `image_registry` [http] OCI image registries -> images (IMG-R02, IMG-R04, IMG-R12)
  - idempotency: pull/tag/push are keyed by image name and digest; repeated pulls reuse local layers
- Contract `image_build` [job] images -> buildah (IMG-R06, QUA-R06)
  - idempotency: layer cache makes rebuilds incremental; a repeated build reproduces the same image ID
  - on_failure: build errors abort the build and return diagnostics; cached layers remain for retry
- Contract `kube_apply` [job] kube-play -> pods -> containers -> volumes (KUB-R01, KUB-R03, KUB-R05, KUB-R09)
  - idempotency: re-applying the same manifest converges to the same objects; kube down removes what play kube created (KUB-R05)
  - on_failure: partial failures are reported per generated resource; podman kube down reverses created objects
- Contract `quadlet_generate` [job] quadlets -> systemd (QUA-R02, QUA-R04, QUA-R06, QUA-R10)
  - idempotency: generation is deterministic from .container/.pod/.volume/.network/.kube files; rerunning overwrites generated units
  - on_failure: an invalid file fails generation with diagnostics; existing units stay untouched until daemon-reload
- Contract `machine_lifecycle` [job] remote-api -> QEMU and other hypervisors (API-R05, API-R09)
  - idempotency: machine create/init are keyed by machine name; repeated start on a running machine is a no-op
  - on_failure: a failed machine operation leaves the prior machine state; the machine can be inspected, stopped or deleted

---
Gate status: OK
