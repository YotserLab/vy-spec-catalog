# Spec (generated; do not edit)

**Industry-standard OCI container runtime daemon managing content, images, snapshots, containers and tasks via a namespaced gRPC API with CRI and shim-based runtime support.**  (size L)

**Users:** daemon_operator: Person who installs, configures and operates the containerd daemon, its plugins, snapshotters and runtimes; client_application: Any client (ctr, nerdctl, Docker/Moby, CRI consumers) that calls the containerd gRPC API within a namespace; kubelet: Kubernetes node agent that drives the CRI plugin to create pod sandboxes, pull images and run containers; runtime_shim: Per-task or per-pod shim process that speaks ttRPC/gRPC to containerd and invokes the OCI runtime engine (e.g. runc); garbage_collector: Internal scheduler that removes unreferenced content, snapshots and images based on leases and GC labels

**Scope:** Namespaces: client-selected multi-tenancy boundary, namespace labels for per-namespace defaults, reserved names; Content store and snapshots: digest-verified ingest, snapshot prepare/commit/view kinds, pluggable snapshotters and image unpack; Image store: name resolution, pull/push/tag/remove, transfer service jobs and registry auth; Container and task lifecycle: state machine, exec/pause/resize/kill/stop/delete, event emission; Leases and garbage collection: lease lifecycle, GC reference/root labels and the conservative background scheduler; Runtime v2 shims: ttRPC shim API, runtime handler configuration, shim lifecycle and optional capabilities; CRI plugin: kubelet-facing RuntimeService/ImageService, pod sandbox with pause container, CNI networking and image GC protection

**Out of scope:** OCI runtime engine internals (runc, crun, youki) beyond the shim contract; CNI plugin implementations; containerd only invokes CNI for pod networking via CRI; Kubernetes control plane semantics; only the kubelet-facing CRI surface is covered; High-level tools (ctr, nerdctl, Docker/Moby) client behavior; NRI plugin authoring and sandbox controller plugin internals; Registry protocol internals beyond pull/push/transfer service behavior; Windows-specific job object and host process details

## namespace (NSP) - Namespaces as the multi-tenancy boundary - how clients select a namespace, how namespace labels set per-namespace defaults, and the reserved version namespace.
- **Namespace**: name, labels
- **NamespaceLabel**: key, value, namespace
- States Namespace: absent -> created -> labeled -> deleted
- `NSP-R01` Every API call requires a namespace set on the request context; calls without a namespace are rejected.
- `NSP-R02` Namespaces provide administrative multi-tenancy only; the docs explicitly state they are not a security feature and clients may switch namespaces freely.
- `NSP-R03` Resources with the same name may exist in different namespaces without conflict; container/image/task names are only unique within their namespace.
- `NSP-R04` Content blobs are shared across namespaces by digest, but image names, metadata and container records are namespaced.
- `NSP-R05` The namespace named "version" is reserved and cannot be used for tenant data.
- `NSP-R06` Namespaces may carry labels; containerd.io/defaults/snapshotter and containerd.io/defaults/runtime labels on a namespace set per-namespace default snapshotter and runtime.
- `NSP-R07` Labels on the default namespace are not consulted for namespace defaults.
- `NSP-R08` Namespaces are created implicitly on first use within a client context or explicitly via the namespaces service / ctr namespaces command.
- `NSP-R09` Deleting a namespace removes all namespaced resources within it through normal resource lifecycle and garbage collection.

**Stories:**
- `NSP-UC01` [P1] Client performs operations inside an explicit namespace (NSP-R01, NSP-R02, NSP-R03)
  - Given a context with namespace 'myns', when a container named web is created, then it is stored only in 'myns' and invisible to other namespaces
  - Given two namespaces each with an image named app:v1, when both are listed, then each namespace shows its own image record
- `NSP-UC02` [P2] Operator sets per-namespace default snapshotter and runtime via labels (NSP-R06, NSP-R07)
  - Given namespace k8s.io labeled containerd.io/defaults/snapshotter=btrfs, when a pod sandbox is created in it, then the btrfs snapshotter is used by default
  - Given labels only on the default namespace, when another namespace runs, then its own labels (or none) decide defaults
- `NSP-UC03` [P2] Client attempts an API call without a namespace (NSP-R01)
  - Given a context without a namespace, when any containerd API is called, then the request fails with a missing-namespace error

## content (CNT) - Content store and snapshots - content-addressed blob ingest with digest verification, snapshot prepare/commit/view lifecycle, and image unpack into snapshots.
- **ContentBlob**: digest, size, media_type, ref_count
- **IngestRef**: ref, expected_digest, expected_size, status
- **Snapshot**: key, kind, parent, labels, mounts
- States IngestRef: active -> committed | aborted
- States Snapshot: active -> committed -> removed
- `CNT-R01` Content is stored by digest (sha256 by default); identical blobs are stored once and shared across namespaces.
- `CNT-R02` Ingest requires a unique ref; the client streams bytes and the daemon verifies size and digest before commit.
- `CNT-R03` Committing an ingest whose bytes do not match the expected digest or size fails and the ingest ref is abandoned.
- `CNT-R04` Readers can fetch content by digest with offset/reader support for ranged reads; missing digests return not-found.
- `CNT-R05` Snapshots have kinds - active (mutable, writable layer), committed (read-only layer), and view (combined mount of committed layers plus optional active layer).
- `CNT-R06` A committed snapshot records its parent and chain of lower snapshots; removal of a snapshot with dependents is rejected unless forced per plugin semantics.
- `CNT-R07` Preparing an active snapshot from a parent returns mounts the caller uses as the container rootfs upper layer.
- `CNT-R08` Committing an active snapshot produces a committed snapshot capturing its filesystem diff; the active snapshot is removed on commit.
- `CNT-R09` Unpacking an image applies each layer blob onto successive committed snapshots using the configured snapshotter; skipped layers produce the same result as unpacked ones.
- `CNT-R10` The default snapshotter is overlayfs; alternative snapshotters (native, btrfs, zfs, devmapper, fuse-overlayfs, stargz, nydus) are selected per operation or namespace default.
- `CNT-R11` Snapshotter mounts may return multiple mount entries including bind mounts for subdirectories inside the container rootfs.
- `CNT-R12` Content and snapshots are garbage-collected only when unreferenced; leases and GC labels protect in-use resources (see leases domain).

**Stories:**
- `CNT-UC01` [P1] Client pulls image content into the content store (CNT-R01, CNT-R02, CNT-R03)
  - Given an ingest ref with expected digest, when bytes are streamed and committed, then the blob is stored once and readable by that digest
  - Given corrupted bytes, when commit is requested, then the ingest fails digest/size verification and no blob is stored
- `CNT-UC02` [P1] Client creates a container root filesystem via snapshots (CNT-R05, CNT-R07, CNT-R08)
  - Given a committed image layer chain, when an active snapshot is prepared and committed, then a new committed snapshot exists capturing the layer diff
  - Given a view snapshot over the chain, when mounts are requested, then an overlay mount exposing the full rootfs is returned
- `CNT-UC03` [P2] Client unpacks an image for a container (CNT-R09, CNT-R10)
  - Given image manifest blobs in the content store, when unpack runs with the overlayfs snapshotter, then each layer becomes a committed snapshot in order and a view snapshot is ready for container creation

## images (IMG) - Image store and image lifecycle - image name resolution to descriptors, pull/push/tag operations, transfer service jobs, and unpacking into snapshots.
- **ImageRecord**: name, target_descriptor, labels, created_at, updated_at
- **TransferJob**: operation, progress, status, error
- **RemoteImage**: ref, descriptor, platform
- States ImageRecord: absent -> created -> updated -> removed
- States TransferJob: created -> running -> completed | failed
- `IMG-R01` An image name (e.g. docker.io/library/redis:5.0.9) resolves to a descriptor via the configured resolver; the descriptor may be a manifest or an index.
- `IMG-R02` When the descriptor is an index, the platform matching the host os/architecture is selected and its manifest descriptor used.
- `IMG-R03` Pulling stores all referenced blobs (config, layers) in the content store, records the image name -> target descriptor in the image store, and unpacks into snapshots unless skipped.
- `IMG-R04` Image records carry labels including GC references to their target content so the image protects blobs from collection.
- `IMG-R05` Tagging creates a new image name record pointing at the same target descriptor; untagging removes only that name.
- `IMG-R06` Pushing uploads blobs referenced by the descriptor, skipping content the registry already has, then pushes the manifest/index last.
- `IMG-R07` The transfer service executes pull/push/copy jobs between registries and local content with progress reporting and resumable ingest refs.
- `IMG-R08` Removing an image deletes the name record; underlying content persists until garbage collection finds it unreferenced.
- `IMG-R09` Unpack is idempotent per snapshotter - already-unpacked layers are skipped based on snapshot existence checks.
- `IMG-R10` Image names are namespaced; the same image name may exist independently in different namespaces.
- `IMG-R11` Registry authentication uses configured hosts credentials (hosts.toml / Docker config compatible) resolved per registry host.
- `IMG-R12` Image verification plugins may validate descriptors/signatures during pull before content is committed.

**Stories:**
- `IMG-UC01` [P1] Client pulls an image by name (IMG-R01, IMG-R02, IMG-R03, IMG-R09)
  - Given ref redis:5.0.9, when pulled on linux/amd64, then the matching manifest is fetched, blobs stored and image record created in the namespace
  - Given the same image pulled twice, when unpack runs again, then existing snapshots are skipped
- `IMG-UC02` [P2] Client copies an image between registries via the transfer service (IMG-R06, IMG-R07)
  - Given a registry-to-registry copy job, when it runs, then blobs are streamed through content ingest and the destination manifest is pushed last with progress events
- `IMG-UC03` [P2] Client tags and removes image names without touching content (IMG-R05, IMG-R08)
  - Given image app:v1, when tagged app:latest, then both names resolve to the same descriptor; removing app:v1 leaves app:latest and the content intact

## lifecycle (LCY) - Container and task lifecycle - creating containers from images and snapshots, task state machine, exec/resize/pause/resume/kill/stop/delete, and event emission.
- **Container**: id, image, snapshot_key, runtime, spec, labels
- **Task**: container_id, pid, status, exit_code, io
- States Task: UNKNOWN -> CREATED -> RUNNING -> STOPPED | PAUSED
- States Container: created -> running -> stopped -> removed
- `LCY-R01` A container record binds an image, a snapshot key and a runtime type; it is created before any task exists for it.
- `LCY-R02` Creating a task requires the container's snapshot mounts and OCI spec; the shim creates the container process but the task stays CREATED until started.
- `LCY-R03` Task status transitions are UNKNOWN, CREATED, RUNNING, STOPPED, PAUSING, PAUSED; transitions are driven by shim-reported events.
- `LCY-R04` Kill sends a signal to all processes in the task; stop requests graceful exit then kills after the timeout expires.
- `LCY-R05` Deleting a task removes its runtime state and rootfs mounts; deleting a STOPPED task is required before its container can be fully cleaned by GC.
- `LCY-R06` Exec creates additional processes inside a running task's namespaces; stdio is streamed over the task's IO fifos or direct FIFOs.
- `LCY-R07` Pause uses cgroup freezer (or runtime equivalent) to suspend all task processes; resume thaws them; PAUSING is the transitional state.
- `LCY-R08` Resize updates the task's terminal/console size via the shim, affecting processes like shells inside the container.
- `LCY-R09` Every lifecycle mutation emits a typed event (container/task create, start, exit, delete, etc.) on the events service for subscribers.
- `LCY-R10` A container cannot be deleted while it has non-STOPPED tasks; the client must stop/delete tasks first.
- `LCY-R11` Task IO is attached via fifos opened by the shim; stdin/stdout/stderr are multiplexed by the client-side shim protocol.
- `LCY-R12` The runtime used for a task is selected by the container's runtime label/type resolved through configured runtime handlers (e.g. io.containerd.runc.v2).

**Stories:**
- `LCY-UC01` [P1] Client runs a container end to end (LCY-R01, LCY-R02, LCY-R03)
  - Given an image and snapshot, when a container and task are created and started, then the task reports RUNNING and emits create/start events
  - Given the process exits, when the shim reports exit, then task status becomes STOPPED with the exit code recorded
- `LCY-UC02` [P1] Client stops and removes a container (LCY-R04, LCY-R05, LCY-R10)
  - Given a RUNNING task, when stop is requested with a timeout, then the process exits gracefully or is killed after timeout and task becomes STOPPED
  - Given a container with a STOPPED task, when container delete is issued, then the record is removed once the task is deleted
- `LCY-UC03` [P2] Client execs into a running container (LCY-R06, LCY-R11)
  - Given a RUNNING task, when exec /bin/sh is requested, then a new process starts in the container namespaces with streamed stdio
- `LCY-UC04` [P2] Client pauses and resumes a task (LCY-R07)
  - Given a RUNNING task, when pause is issued, then status passes through PAUSING to PAUSED and processes are frozen; resume returns it to RUNNING

## leases (LSE) - Leases and garbage collection - lease lifecycle protecting resources, GC reference labels, and the scheduled mark-and-sweep collector.
- **Lease**: id, labels, expiration, resource_refs
- **GCResource**: type, labels, refs
- **GCScheduler**: pause_threshold, deletion_threshold, mutation_threshold, schedule_delay
- States Lease: created -> active -> expired -> deleted
- States GCResource: referenced -> unreferenced -> collected
- `LSE-R01` A lease is a named resource created by a client; resources associated with a lease context are retained until the lease expires or is deleted.
- `LSE-R02` The Go client's WithLease creates a lease with a default 24-hour expiration so abandoned resources are eventually collectible.
- `LSE-R03` A lease may be set on any API request via the containerd-lease gRPC header, causing created resources to be attached to that lease.
- `LSE-R04` Leases can carry labels; containerd.io/gc.expire (rfc3339) makes the GC delete the lease after that time.
- `LSE-R05` containerd.io/gc.root marks a resource as a GC root; it and everything it references are kept regardless of other references.
- `LSE-R06` GC reference labels (containerd.io/gc.ref.content, gc.ref.snapshot.<snapshotter>, gc.bref.*) declare relationships the GC must honor when marking.
- `LSE-R07` containerd.io/gc.flat on a lease ignores label references of leased resources; references from elsewhere still count.
- `LSE-R08` The GC scheduler keeps the metadata database unlocked at least ~98% of the time by scheduling runs based on measured lock pause time.
- `LSE-R09` GC runs after deletions, after mutation_threshold database writes (default 100), or on schedule_delay; deletion_threshold=0 means deletions do not trigger immediate GC.
- `LSE-R10` A synchronous GC can be requested during resource removal so freed space is reclaimed immediately when requested.
- `LSE-R11` Content, snapshots and images with no lease, no root label and no incoming references are garbage collected; in-use resources survive.
- `LSE-R12` Deleting a lease removes its resource associations; resources that lose all protection become eligible for the next GC pass.

**Stories:**
- `LSE-UC01` [P1] Client protects resources during a multi-step operation with a lease (LSE-R01, LSE-R02, LSE-R03)
  - Given a context created via WithLease, when content and snapshots are ingested, then they are attached to the lease and survive until it is deleted or expires
  - Given the client crashes, when 24 hours pass, then the lease expires and its unreferenced resources become collectible
- `LSE-UC02` [P1] GC reclaims unreferenced image content (LSE-R05, LSE-R08, LSE-R11)
  - Given an image removed and no leases or labels referencing its blobs, when GC runs, then the blobs and snapshots are deleted while referenced content remains
- `LSE-UC03` [P2] Client pins a snapshot chain as a GC root (LSE-R05, LSE-R06)
  - Given a snapshot labeled gc.root, when GC runs, then the snapshot and all snapshots/content it references are retained even without a lease

## runtime (RTM) - Runtime v2 shim architecture - how containerd delegates task execution to shim processes over ttRPC/gRPC, runtime handler configuration and shim lifecycle management.
- **RuntimeHandler**: type, path, options, platforms
- **ShimProcess**: id, runtime_type, socket, task_ids, pid
- States ShimProcess: spawned -> listening -> exited | killed
- `RTM-R01` containerd never launches containers directly; it creates filesystem state and delegates execution to a runtime shim over ttRPC on a Unix socket (named pipe on Windows).
- `RTM-R02` A shim is spawned per container or per group of containers (e.g. Kubernetes pods group by sandbox-id label) and outlives individual task restarts.
- `RTM-R03` The shim receives CreateTask options including the OCI spec, bundle path and runtime engine binary path, then invokes the engine (e.g. runc) to create/start/stop containers.
- `RTM-R04` Runtime v2 API is minimal and scoped to container execution lifecycle - create, start, delete, kill, wait, pause, resume, exec, resize, stats and checkpoint/restore where supported.
- `RTM-R05` Runtimes are configured as named handlers (e.g. io.containerd.runc.v2) mapping to shim binaries with platform-specific options.
- `RTM-R06` A container selects its runtime via runtime type/label resolved to a configured handler; unknown runtime types fail task creation.
- `RTM-R07` The shim reports task state changes and exit events back to containerd, which forwards them as typed events.
- `RTM-R08` Shim processes are children of containerd (reparented appropriately) and are cleaned up when their last task exits, subject to shim-specific retention.
- `RTM-R09` Runtime v3 exists as a newer shim API alongside v2; the API version is negotiated per shim connection.
- `RTM-R10` Checkpoint/restore support is optional per runtime and advertised through shim capabilities; unsupported operations return an error.
- `RTM-R11` NRI (Node Resource Interface) plugins can observe and modify task create/update events inside containerd before shim invocation.

**Stories:**
- `RTM-UC01` [P1] containerd runs a task through the runc shim (RTM-R01, RTM-R03, RTM-R04, RTM-R05)
  - Given a container with runtime io.containerd.runc.v2, when a task is created, then containerd spawns containerd-shim-runc-v2, sends CreateTask over ttRPC and the shim invokes runc with the bundle
- `RTM-UC02` [P2] Kubernetes pod containers share one shim (RTM-R02)
  - Given containers labeled with the same io.kubernetes.cri.sandbox-id, when tasks are created, then they are handled by a single shim instance
- `RTM-UC03` [P2] Client requests a runtime feature the shim lacks (RTM-R10)
  - Given a shim without checkpoint support, when checkpoint is requested, then the operation returns an unsupported error rather than partial state

## cri (CRI) - CRI plugin - the Kubernetes-facing service that translates kubelet RuntimeService and ImageService requests into containerd operations for pod sandboxes, containers and images.
- **PodSandbox**: id, name, namespace, metadata, linux/netns, state
- **Container**: id, sandbox_id, name, image, state
- **ContainerConfig**: sandbox_id, name, image, command, mounts, resources
- States PodSandbox: SANDBOX_READY -> NOTREADY -> DEAD
- States Container: created -> running -> exited | unknown
- `CRI-R01` The CRI plugin implements the Kubernetes CRI RuntimeService and ImageService gRPC APIs consumed by kubelet.
- `CRI-R02` RunPodSandbox creates the pod network namespace and configures it via CNI before starting the pause/sandbox container inside it.
- `CRI-R03` Each pod sandbox runs a pause container that holds the pod's namespaces and cgroups; app containers join the sandbox's namespaces.
- `CRI-R04` CreateContainer builds an OCI spec from the CRI ContainerConfig (image, command, env, mounts, resources, security context) inside the target sandbox.
- `CRI-R05` StopPodSandbox stops all containers in the sandbox then removes the sandbox; RemovePodSandbox deletes sandbox state and CNI network resources.
- `CRI-R06` ImageService PullImage delegates to the image store with registry auth and platform selection; ImageStatus reports local presence and digests.
- `CRI-R07` ExecSync runs a process in a container and returns combined output; attach streams stdin/stdout/stderr over the CRI attach endpoint.
- `CRI-R08` ContainerStatus and sandbox status are reported to kubelet including exit codes, ready state and labels/annotations.
- `CRI-R09` UpdateRuntimeConfig applies runtime-level settings (e.g. cgroup driver, default runtime) without restarting containers.
- `CRI-R10` CRI resources are namespaced internally (typically under the 'k8s.io' or 'moby' namespace depending on configuration).
- `CRI-R11` PodSandboxConfig carries metadata, hostname, DNS, security context and Linux namespace options that shape the sandbox's namespaces and mounts.
- `CRI-R12` CRI image garbage collection is driven by kubelet image GC requests; the plugin marks images in use by sandboxes/containers to protect them.

**Stories:**
- `CRI-UC01` [P1] Kubelet creates and starts a pod (CRI-R01, CRI-R02, CRI-R03, CRI-R04, CRI-R05)
  - Given a PodSandboxConfig, when RunPodSandbox is called, then CNI configures the netns and a pause container runs in SANDBOX_READY state
  - Given the sandbox ready, when CreateContainer+StartContainer run, then the app container executes inside the pod namespaces
- `CRI-UC02` [P1] Kubelet pulls an image for a container (CRI-R06, CRI-R12)
  - Given an image ref, when PullImage is called, then content is fetched, unpacked and ImageStatus reports it present with its digest
- `CRI-UC03` [P2] Kubelet execs into a running container (CRI-R07)
  - Given a running container, when ExecSync is called with a command, then output and exit code are returned synchronously
- `CRI-UC04` [P2] Kubelet tears down a completed pod (CRI-R05, CRI-R08)
  - Given a pod with exited containers, when StopPodSandbox then RemovePodSandbox run, then containers stop, sandbox state is removed and CNI resources are released

## Non-functional
- `NF01` All API operations are scoped to a client-supplied namespace; cross-namespace access requires switching namespace context and is not a security boundary.
- `NF02` Content is content-addressed by digest; ingested blobs are verified against expected digests before commit and duplicate content is stored once.
- `NF03` Garbage collection is scheduled conservatively - it keeps the metadata database unlocked at least ~98% of the time and only runs after mutations or on configured thresholds.
- `NF04` Leases have a default expiration of 24 hours when created through the Go client so abandoned resources are eventually collected.
- `NF05` The CRI plugin must keep pod sandbox and container lifecycle semantics compatible with kubelet expectations, including CNI network setup before sandbox start.
- `NF06` Snapshotters are pluggable; overlayfs is the default and mount-based snapshotters require appropriate kernel/filesystem support.
- `NF07` Runtime v2 shims communicate with containerd over ttRPC on Unix sockets (named pipes on Windows) and decouple containerd upgrades from runtime engine upgrades.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream containerd/containerd at commit d0b3e1ff7acbe01a8205ff486abb02fadb536f31 on branch main (containerd 2.x line); v1 API details are treated as legacy.
- `A02` Coverage is partial by design: namespaces, content store, snapshots, image store, container/task lifecycle, leases and GC, runtime v2 shims and the CRI plugin are extracted; individual snapshotter and runtime engine implementations are out of scope.
- `A03` Rules describe daemon semantics only; client-side convenience behavior in ctr/nerdctl is assumed and not re-specified.

## Constraints
- **team**: containerd maintainers (CNCF) and platform operators running container workloads
- **deadline**: na: rolling upstream releases without fixed deadlines
- **budget_monthly**: na: open-source daemon; operators fund their own hosts
- **infra_allowed**: ['go', 'linux-kernel', 'grpc', 'bbolt', 'overlayfs', 'ttprc', 'runc']
- **infra_forbidden**: ['external-database']

## Technical plan
- **language**: Go
- **api**: gRPC services for containers, content, images, snapshots, tasks, leases, events, namespaces, transfer and CRI
- **metadata_db**: bbolt embedded key-value store
- **snapshotters**: overlayfs default; native, btrfs, zfs, devmapper and fuse-overlayfs pluggable
- **runtime**: Runtime v2/v3 shims over ttRPC invoking OCI runtimes such as runc
- **cri**: CRI plugin exposing RuntimeService and ImageService to kubelet
- **networking**: CNI invoked by the CRI plugin for pod sandbox networking
- `D01` Namespaces as an administrative multi-tenancy boundary only
  - because: NF01 and NSP-R02 state namespaces are not a security feature; rejected hard per-namespace isolation; accepted_loss: tenants share the daemon trust domain; revisit_when: stronger isolation is demanded via user namespaces or sandboxed runtimes
  - rejected: hard security isolation per namespace
  - accepted_loss: namespace separation is administrative, not a security boundary
  - revisit_when: multi-tenant isolation requirements emerge
- `D02` Content-addressable store verified by digest before commit
  - because: NF02 and CNT-R02/CNT-R03 verify size and digest during ingest; rejected mutable blob references; accepted_loss: digest computation cost on ingest; revisit_when: new hash algorithms are needed
  - rejected: mutable or unverified blob references
  - accepted_loss: every ingest pays digest verification cost
  - revisit_when: additional content hash algorithms are required
- `D03` Leases plus a conservative background GC scheduler
  - because: NF03, NF04 and LSE-R08 keep the metadata database unlocked at least ~98% of the time; rejected eager refcounting only; accepted_loss: garbage accumulates until thresholds trip; revisit_when: storage pressure grows
  - rejected: eager reference counting without scheduled GC
  - accepted_loss: unreferenced resources linger until GC runs
  - revisit_when: disk pressure demands more aggressive collection
- `D04` Shim-based runtime delegation over ttRPC
  - because: NF07 and RTM-R01 keep containerd from launching containers directly; rejected in-process runtime execution; accepted_loss: one shim process per task group; revisit_when: the runtime v3 API consolidates the shim contract
  - rejected: in-process container execution inside the daemon
  - accepted_loss: an extra shim process per task or pod group
  - revisit_when: Runtime v3 becomes the stable shim API
- `D05` CRI plugin owning pod sandbox lifecycle for kubelet
  - because: NF05 and CRI-R01/R02 run CNI networking and the pause container before sandbox start; rejected delegating pod semantics to clients; accepted_loss: kubelet compatibility constrains the plugin; revisit_when: the CRI specification changes
  - rejected: client-driven pod sandbox assembly
  - accepted_loss: CRI must track kubelet expectations exactly
  - revisit_when: the upstream CRI spec evolves

## Data model
- **Namespace**: name: string, labels: map
  - name -> NamespaceLabel (one-to-many)
  - namespace -> PodSandbox (one-to-many)
- **NamespaceLabel**: key: string, value: string, namespace: string
  - namespace -> Namespace (many-to-one)
- **ContentBlob**: digest: string, size: int64, media_type: string, ref_count: int
  - expected_digest -> IngestRef (one-to-many)
- **IngestRef**: ref: string, expected_digest: string, expected_size: int64, status: enum
  - expected_digest -> ContentBlob (many-to-one)
- **Snapshot**: key: string, kind: enum, parent: string, labels: map, mounts: map[]
  - parent -> Snapshot (many-to-one)
  - snapshot_key -> Container (one-to-many)
- **ImageRecord**: name: string, target_descriptor: map, labels: map, created_at: timestamp, updated_at: timestamp
  - target_descriptor -> ContentBlob (many-to-one)
- **TransferJob**: operation: enum, progress: int, status: enum, error: string
- **RemoteImage**: ref: string, descriptor: map, platform: string
  - operation -> TransferJob (many-to-one)
- **Lease**: id: string, labels: map, expiration: timestamp, resource_refs: string[]
  - resource_refs -> GCResource (many-to-many)
- **GCResource**: type: string, labels: map, refs: string[]
  - refs -> Lease (many-to-many)
  - type -> GCScheduler (many-to-one)
- **GCScheduler**: pause_threshold: duration, deletion_threshold: duration, mutation_threshold: int, schedule_delay: duration
  - type -> GCResource (one-to-many)
- **Container**: id: string, sandbox_id: string, name: string, image: string, state: enum, snapshot_key: string, runtime: string, spec: map, labels: map
  - sandbox_id -> PodSandbox (many-to-one)
  - snapshot_key -> Snapshot (many-to-one)
  - container_id -> Task (one-to-many)
  - image -> ImageRecord (many-to-one)
- **Task**: container_id: string, pid: int, status: enum, exit_code: int, io: map
  - container_id -> Container (many-to-one)
  - io -> ShimProcess (many-to-one)
- **PodSandbox**: id: string, name: string, namespace: string, metadata: map, linux_netns: string, state: enum
  - namespace -> Namespace (many-to-one)
  - sandbox_id -> Container (one-to-many)
- **ContainerConfig**: sandbox_id: string, name: string, image: string, command: string[], mounts: map[], resources: map
  - sandbox_id -> PodSandbox (many-to-one)
- **RuntimeHandler**: type: string, path: string, options: map, platforms: string[]
  - runtime_type -> ShimProcess (one-to-many)
- **ShimProcess**: id: string, runtime_type: string, socket: string, task_ids: string[], pid: int
  - runtime_type -> RuntimeHandler (many-to-one)
  - task_ids -> Task (one-to-many)

## Contracts
- Contract `containers-api` [http] lifecycle -> ctr -> nerdctl -> moby -> kubelet (L, C, Y, -, R, 0, 1, ,,  , L, C, Y, -, R, 0, 3, ,,  , L, C, Y, -, R, 0, 5, ,,  , L, C, Y, -, R, 0, 9, ,,  , L, C, Y, -, R, 1, 0)
  - idempotency: task operations are idempotent per state machine; delete requires STOPPED tasks (LCY-R10)
- Contract `content-ingest` [http] content -> ctr -> nerdctl -> images (C, N, T, -, R, 0, 1, ,,  , C, N, T, -, R, 0, 2, ,,  , C, N, T, -, R, 0, 3, ,,  , C, N, T, -, R, 0, 4)
  - idempotency: content is stored once by digest; duplicate ingest is deduplicated (CNT-R01)
- Contract `image-transfer` [job] images -> container-registries (I, M, G, -, R, 0, 6, ,,  , I, M, G, -, R, 0, 7, ,,  , I, M, G, -, R, 0, 9, ,,  , I, M, G, -, R, 1, 2)
  - idempotency: unpack is idempotent per snapshotter; pushes skip blobs the registry has (IMG-R09, IMG-R06)
  - on_failure: transfer job records status and error; retries resume from recorded progress
- Contract `snapshot-unpack` [job] content -> images (C, N, T, -, R, 0, 9, ,,  , C, N, T, -, R, 1, 0, ,,  , I, M, G, -, R, 0, 3)
  - idempotency: already-unpacked layers are skipped via snapshot existence checks (IMG-R09)
  - on_failure: failed layer unpack aborts the pull; next pull retries from committed snapshots
- Contract `task-events` [event] runtime -> lifecycle -> containerd-clients (R, T, M, -, R, 0, 7, ,,  , L, C, Y, -, R, 0, 9)
  - idempotency: shim state changes map to typed containerd events (RTM-R07)
  - on_failure: shim exit and task state re-reconciled via shim wait; events re-emitted on reconnect
- Contract `gc-scheduler` [job] leases -> content -> images (L, S, E, -, R, 0, 8, ,,  , L, S, E, -, R, 0, 9, ,,  , L, S, E, -, R, 1, 1, ,,  , C, N, T, -, R, 1, 2)
  - idempotency: GC keeps resources with leases, roots or incoming references (LSE-R11)
  - on_failure: scheduler reschedules after schedule_delay; thresholds prevent metadata DB starvation (LSE-R08, LSE-R09)
- Contract `cri-runtime-api` [http] cri -> kubelet (C, R, I, -, R, 0, 1, ,,  , C, R, I, -, R, 0, 2, ,,  , C, R, I, -, R, 0, 3, ,,  , C, R, I, -, R, 0, 5, ,,  , C, R, I, -, R, 0, 8)
  - idempotency: sandbox and container lifecycle reports status back to kubelet (CRI-R08)
- Contract `cri-image-service` [http] cri -> kubelet (C, R, I, -, R, 0, 6, ,,  , C, R, I, -, R, 1, 2)
  - idempotency: image GC driven by kubelet requests; in-use images marked by sandboxes (CRI-R12)
- Contract `shim-ttprc` [event] runtime -> lifecycle (R, T, M, -, R, 0, 3, ,,  , R, T, M, -, R, 0, 4, ,,  , R, T, M, -, R, 0, 7, ,,  , R, T, M, -, R, 0, 8)
  - idempotency: shim API version negotiated per connection (RTM-R09)
  - on_failure: shim restart reconnects over the socket; task state queried via shim wait
- Contract `namespace-scoping` [http] namespace -> lifecycle -> content -> images -> cri (N, S, P, -, R, 0, 1, ,,  , N, S, P, -, R, 0, 2, ,,  , N, S, P, -, R, 0, 4)
  - idempotency: every API call requires a namespace context (NSP-R01)

---
Gate status: OK
