# Spec (generated; do not edit)

**Container engine daemon exposing a versioned REST API to create, run, network and store OCI images and Linux/Windows containers.**  (size L)

**Users:** operator: Person or automation driving the Docker API or CLI to manage images, containers, networks, volumes and builds; plugin: Daemon plugin (network, volume, authorization) that extends drivers or mediates API requests

**Scope:** image references, pull and push to registries, tagging, deletion conflicts, inspect and history; container lifecycle, states, restart policies with backoff, exec, attach, pause and resource updates; networks, drivers, port publishing, embedded DNS, connect and disconnect; named, anonymous, bind and tmpfs volumes and volume drivers; image builds through BuildKit with Dockerfile instructions, layers, cache, secrets and mounts; API transport over unix socket or TCP+TLS, versioning, authz plugins and health endpoints

**Out of scope:** swarm mode orchestration, services, tasks and overlay networking details; checkpoint/restore (CRIU), live-restore and containerd image store internals; CDI device injection, devicemapper and graphdrivers other than overlayfs; Kubernetes integration via the cri plugin; buildkit itself as a separate project; only the daemon-side contract is described; credential helper binaries and registry token exchange internals

## images (IMG) - Image references, pull and push to registries, tagging, deletion conflicts, inspect and history.
- **Image**: id, repo_tags, repo_digests, size, os, architecture, created, parent_id
- **Registry**: name, mirrors, auth_config
- **ImageReference**: name, tag, digest
- States Image: present -> tagged -> untagged | deleted
- `IMG-R01` An image reference is a repository name plus an optional tag or an optional @digest; pulling without a tag defaults to the 'latest' tag.
- `IMG-R02` Pulling a multi-architecture image index selects the image matching the requested platform, or the host platform when none is requested.
- `IMG-R03` Pulling multiple platforms in one request is rejected; only one platform can be selected per pull.
- `IMG-R04` Registry authentication is resolved from the client's auth configuration; pulling a private image without credentials fails with an authorization error.
- `IMG-R05` Retagging an image adds or overwrites a repository:tag reference pointing to the image ID; an existing tag is silently repointed.
- `IMG-R06` Deleting an image removes only the named reference; the image and its layers stay while other tags or digests still reference them.
- `IMG-R07` An image cannot be deleted while a running container uses it; stopped containers and extra references are soft conflicts that require force.
- `IMG-R08` Dangling images have no repository tag or digest reference and are the only images removed by image prune.
- `IMG-R09` Pushing uploads the image layers and manifest to the registry and publishes the requested tag or digest reference.
- `IMG-R10` Loading a saved image archive or importing a tarball creates image records in the local store without contacting a registry.
- `IMG-R11` Image history reports each layer's created timestamp, creation command and size walking back through parent images.
- `IMG-R12` Inspecting an image returns its config, OS, architecture, size, layer list and creation metadata.
- `IMG-R13` Image and container listings filter by ID or name substring, label selector, dangling status and state; results are bounded by limit and offset.

**Stories:**
- `IMG-UC01` [P1] Operator pulls an image by name and tag and runs it (IMG-R01, IMG-R02, IMG-R04)
  - Given 'alpine' with no tag, when the operator pulls it, then the daemon fetches the 'latest' tag for the host platform
  - Given a private registry image without credentials, when the pull runs, then it fails with an authorization error
- `IMG-UC02` [P1] Operator tags, pushes and later deletes an image (IMG-R05, IMG-R06, IMG-R09)
  - Given a local image, when the operator tags it registry.example.com/app:v1, then the new reference points to the same image ID
  - Given two tags on one image, when one tag is deleted, then the image remains available under the other tag
- `IMG-UC03` [P2] Operator deletes an image that containers still reference (IMG-R06, IMG-R07, IMG-R08)
  - Given a running container using the image, when the operator deletes it, then the delete fails with a conflict error
  - Given only dangling images, when the operator prunes with age 0, then all of them are removed

## containers (CON) - Container lifecycle from create to remove, states, restart policies with backoff, exec, attach and resource updates.
- **Container**: id, name, image, state, exit_code, pid, created, started_at, finished_at, restart_policy, oom_killed
- **ExecInstance**: id, container_id, pid, exit_code, running
- States Container: created -> running | paused -> running | exited | dead
- States ExecInstance: created -> running -> exited
- `CON-R01` Container names are unique on the daemon; creating or renaming a container to an existing name is rejected with a conflict.
- `CON-R02` Creating a container requires a locally resolvable image reference; a missing image fails creation because pull is a separate operation.
- `CON-R03` A new container starts in 'created' state; start transitions it to 'running' and starting an already-running container returns an error.
- `CON-R04` Container states are created, running, paused, restarting, removing, exited and dead; invalid state filters are rejected.
- `CON-R05` Stop sends SIGTERM, waits the configured timeout (default 10 seconds) then sends SIGKILL; kill sends the requested signal immediately.
- `CON-R06` Restart policies are 'no', 'always', 'on-failure' with optional maximum retry count, and 'unless-stopped'.
- `CON-R07` 'always' restarts on any exit, 'unless-stopped' restarts unless manually stopped, and 'on-failure' restarts only on non-zero exit up to the retry limit (0 means unlimited).
- `CON-R08` Restart backoff starts at 100ms, doubles per retry and caps at 1 minute; a run lasting 10 seconds or more resets the backoff.
- `CON-R09` Pause freezes the container's processes; only unpause or kill/stop can act on a paused container.
- `CON-R10` Removing a container requires it to be stopped; force removal kills a running container first and then deletes it.
- `CON-R11` Wait blocks until the container exits and returns its exit code, including the code of an OOM-killed process.
- `CON-R12` Exec runs a new process inside a running container; the default user is the container's configured user and detach returns immediately.
- `CON-R13` Rename changes the container's unique name; the name must remain unique and follows the same naming rules as create.
- `CON-R14` Update modifies live resource constraints such as CPU shares, memory limit and pids limit on a running container.
- `CON-R15` A container marked for removal cannot be started, restarted or executed into; the removal flag is cleared only by completing or aborting removal.

**Stories:**
- `CON-UC01` [P1] Operator creates and starts a container from a local image (CON-R01, CON-R02, CON-R03)
  - Given an image present locally, when the operator creates 'web' and starts it, then it transitions created -> running
  - Given a second container named 'web', when creation is attempted, then it fails with a name conflict
  - Given a missing image reference, when the operator creates a container, then creation fails without pulling
- `CON-UC02` [P1] A failing container is restarted according to its restart policy (CON-R06, CON-R07, CON-R08)
  - Given an 'on-failure:3' container exiting with code 1, when it exits, then it restarts up to 3 times and stops after the limit
  - Given a container that ran for 30 seconds then failed, when the restart backoff applies, then the delay resets to 100ms
  - Given an 'unless-stopped' container stopped manually, when it exits, then it is not restarted
- `CON-UC03` [P2] Operator inspects and cleans up stopped containers (CON-R10, CON-R11, CON-R15)
  - Given a running container, when the operator removes it without force, then removal fails
  - Given a stopped container, when wait is called after a completed run, then it returns the recorded exit code

## networks (NET) - Network creation, drivers, container attachment, port publishing, embedded DNS and network lifecycle.
- **Network**: id, name, driver, scope, internal, ipam, options, containers
- **NetworkEndpoint**: network_id, container_id, ipv4_address, ipv6_address, aliases, links, port_bindings
- States Network: created -> active -> removed
- States NetworkEndpoint: attached -> detached
- `NET-R01` The daemon pre-creates the 'bridge', 'host' and 'none' networks; containers without an explicit network attach to the default bridge.
- `NET-R02` The 'none' network gives the container no external connectivity; 'host' shares the host network namespace directly.
- `NET-R03` User-defined bridge networks provide an embedded DNS resolver at 127.0.0.11 resolving container names and network aliases.
- `NET-R04` Port publishing applies NAT rules on the host; publishing to host port 0 or omitting it allocates an ephemeral host port.
- `NET-R05` A container can be attached to multiple networks simultaneously, each attachment getting its own endpoint, IP and aliases.
- `NET-R06` A network cannot be removed while endpoints are attached; containers must disconnect first.
- `NET-R07` 'internal' networks allow container-to-container traffic but block external connectivity outside the network.
- `NET-R08` Supported drivers are bridge (default for user networks), host, none, ipvlan, macvlan, windows and remote plugins; overlay is scoped to swarm.
- `NET-R09` Static IPv4 or IPv6 assignment requires the address to fall inside an IPAM subnet configured on the network.
- `NET-R10` Network inspect reports the driver, IPAM pools, per-endpoint addresses, aliases and port bindings.
- `NET-R11` Container links add name-based resolution entries inside the default bridge network for legacy compatibility.

**Stories:**
- `NET-UC01` [P1] Operator creates a bridge network and attaches two containers that reach each other by name (NET-R01, NET-R03, NET-R05)
  - Given a user-defined bridge network, when two containers attach, then each can resolve the other's name via 127.0.0.11
  - Given a container with no network option, when it starts, then it attaches to the default bridge network
- `NET-UC02` [P1] Operator publishes a container port on the host (NET-R04)
  - Given a container exposing port 80, when the operator publishes '8080:80', then host port 8080 forwards to the container
  - Given a publish to host port 0, when the endpoint is created, then an ephemeral host port is allocated and reported
- `NET-UC03` [P2] Operator isolates a network and disconnects containers (NET-R06, NET-R07)
  - Given a network with attached containers, when removal is attempted, then it fails until all endpoints disconnect
  - Given an internal network, when a container tries to reach the internet, then external traffic is blocked

## volumes (VOL) - Named and anonymous volumes, bind and tmpfs mounts, volume drivers and lifecycle.
- **Volume**: name, driver, mountpoint, labels, scope, options, anonymous
- **Mount**: type, source, target, read_only
- States Volume: created -> referenced -> orphaned -> removed
- `VOL-R01` The 'local' driver is the default; named volumes are directories managed by the daemon under its root.
- `VOL-R02` Creating a volume without a name generates a random ID and marks the volume anonymous.
- `VOL-R03` A volume cannot be removed while any container references it.
- `VOL-R04` Each mount point declared without a source gets an anonymous volume created automatically at container start.
- `VOL-R05` A bind mount maps a host path directly into the container; a named volume maps a daemon-managed directory.
- `VOL-R06` tmpfs mounts are RAM-backed, are not persistent and disappear when the container stops.
- `VOL-R07` Volume prune removes volumes not referenced by any container; the all flag also removes named (non-anonymous) volumes.
- `VOL-R08` Mount options select the mechanism: 'bind' for host paths, 'volume' for named volumes, 'tmpfs' for RAM storage and plugin drivers for remote storage.
- `VOL-R09` Inspecting a volume reports its driver, mountpoint, labels, scope, options and creation time.
- `VOL-R10` A named volume persists data across container removal; deleting the container does not delete the volume.

**Stories:**
- `VOL-UC01` [P1] Operator creates a named volume and mounts it in a container (VOL-R01, VOL-R05, VOL-R10)
  - Given a volume 'data', when a container mounts it at /data, then files written survive container removal
  - Given the same path on the host, when the operator uses a bind mount instead, then the host directory is exposed directly
- `VOL-UC02` [P1] Container start auto-creates anonymous volumes for unnamed mount points (VOL-R02, VOL-R04)
  - Given a container with a VOLUME declaration and no source, when it starts, then an anonymous volume is created and mounted
  - Given no name at create time, when the operator creates a volume, then it receives a generated ID and the anonymous label
- `VOL-UC03` [P2] Operator prunes unused volumes (VOL-R03, VOL-R07)
  - Given a volume referenced by a running container, when prune runs, then the volume is kept
  - Given only unreferenced anonymous volumes, when prune runs without all, then they are removed and named volumes are kept

## build (BLD) - Image builds via BuildKit: context resolution, Dockerfile instructions, layers and cache, secrets and mounts.
- **BuildRequest**: context, dockerfile, tags, build_args, secrets, cache_from, platform
- **BuildSession**: id, status, progress, result_image
- States BuildSession: queued -> building -> done | failed
- `BLD-R01` The build context is a local directory, a tar archive or a remote URL (git or http); it is uploaded to the daemon before building.
- `BLD-R02` '.dockerignore' excludes files from the context using Go filepath patterns; ignored paths can never escape the context root.
- `BLD-R03` Build executes through BuildKit; the Dockerfile frontend parses and executes instructions in order.
- `BLD-R04` Each filesystem-changing instruction produces a layer; cache reuse depends on the parent layer and the instruction inputs.
- `BLD-R05` FROM selects the base image; multi-stage builds let later stages reference earlier ones by name or index.
- `BLD-R06` COPY and ADD copy files from the build context; ADD additionally auto-extracts local tar archives and can fetch remote URLs.
- `BLD-R07` ENV, ARG, WORKDIR, USER, EXPOSE, LABEL, VOLUME, STOPSIGNAL, SHELL, CMD and ENTRYPOINT configure image metadata and runtime defaults.
- `BLD-R08` RUN --mount=type=cache|secret|tmpfs mounts ephemeral data for the command without persisting it in the resulting layer.
- `BLD-R09` Build secrets are mounted only for the duration of the build and are never written into image layers.
- `BLD-R10` A successful build stores the resulting image in the local image store; tagging happens as part of the build request.
- `BLD-R11` Build args are substituted into instructions but do not persist in the final image unless re-declared with ENV.
- `BLD-R12` Cancelling a build session terminates the build and releases the context without producing an image.

**Stories:**
- `BLD-UC01` [P1] Operator builds an image from a local context and tags it (BLD-R01, BLD-R03, BLD-R10)
  - Given a directory with a Dockerfile, when the operator builds with tag app:v1, then the image is stored locally tagged app:v1
  - Given a remote git URL as context, when the build starts, then the daemon fetches and unpacks the context first
- `BLD-UC02` [P1] Dockerfile instructions produce a reproducible layered image (BLD-R04, BLD-R05, BLD-R06)
  - Given a Dockerfile with FROM, COPY and RUN, when built twice unchanged, then the second build reuses cached layers
  - Given a multi-stage Dockerfile, when the final stage builds, then only artifacts copied forward remain in the image
- `BLD-UC03` [P2] Operator passes secrets and build args without leaking them into layers (BLD-R08, BLD-R09, BLD-R11)
  - Given a RUN --mount=type=secret step, when the build finishes, then the secret value is absent from all layers
  - Given --build-arg TOKEN=abc, when the image is inspected, then TOKEN is not in the image config unless ENV re-declared it

## access (ACC) - Daemon API transport, TLS, versioning, authorization plugins and health endpoints.
- **APIRequest**: method, path, api_version, auth_token
- **Listener**: protocol, address, tls
- **AuthorizationPlugin**: name, rules
- States APIRequest: received -> authorized -> handled | rejected
- `ACC-R01` The daemon API listens by default on the Unix socket /var/run/docker.sock (named pipe on Windows); TCP listeners require explicit host flags.
- `ACC-R02` The API is versioned by URL prefix and header; requests without a version use the daemon's default API version.
- `ACC-R03` Requests asking for an API version below the daemon minimum or above its default are rejected with a version error.
- `ACC-R04` When TLS is not configured, only local socket clients can reach the daemon; TCP without TLS is rejected unless explicitly allowed as insecure.
- `ACC-R05` With no authorization plugins configured, every request reaching the API is allowed; plugins can only deny or allow per request.
- `ACC-R06` Authorization plugins inspect method, path and headers and may modify the response; a plugin denial returns 403.
- `ACC-R07` The /_ping endpoint returns 200 OK for HEAD and GET health checks without requiring authorization.
- `ACC-R08` The daemon exposes an /info endpoint reporting version, driver, plugins, security options and resource limits.
- `ACC-R09` API errors return a JSON body with message and an optional details field; HTTP status reflects the error class (400 invalid, 404 not found, 409 conflict).

**Stories:**
- `ACC-UC01` [P1] CLI client talks to the daemon over the local socket (ACC-R01, ACC-R02, ACC-R07)
  - Given the default daemon, when a client calls /_ping on the unix socket, then it returns 200 OK
  - Given a request without a version prefix, when it is handled, then the default API version applies
- `ACC-UC02` [P2] Operator exposes the API over TLS for remote clients (ACC-R04)
  - Given --tls with certificates, when a remote client connects with --tlsverify, then requests are served over HTTPS
  - Given a plain TCP listener without TLS, when a request arrives, then it is rejected as insecure
- `ACC-UC03` [P3] Authorization plugin restricts dangerous endpoints (ACC-R05, ACC-R06)
  - Given an authz plugin denying DELETE /containers, when a client deletes a container, then the request returns 403
  - Given no authz plugin, when any valid API request arrives, then it is allowed

## Non-functional
- `NF01` The daemon API is versioned; minimum supported version is 1.24 and the default equals the daemon's maximum.
- `NF02` Restart backoff for containers doubles from 100ms up to a 1 minute cap and resets after a 10 second run.
- `NF03` Image deletion is conflict-checked: running containers are hard conflicts, stopped containers and extra references are soft conflicts.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream moby/moby at commit 989e9a87e0dce99ca594125f0d36cb8bd22a6708 on branch master.
- `A02` Coverage is partial; swarm, checkpoint/restore, CDI and non-default storage drivers are excluded.
- `A03` Only the BuildKit build path is described; the legacy builder was removed upstream.

## Constraints
- **team**: na: upstream open-source project (moby/moby); no product team behind this spec
- **deadline**: na: spec documents existing upstream behavior, no delivery deadline
- **budget_monthly**: na: open-source infrastructure software, no recurring budget
- **infra_allowed**: ['Linux host', 'unix socket or TCP+TLS listener', 'overlayfs storage driver', 'optional containerd image store', 'OCI/Docker container packaging']
- **infra_forbidden**: ['kubernetes', 'kafka']

## Technical plan
- **language**: Go daemon (moby/moby) using runc for OCI container execution
- **api**: versioned REST API over unix socket or TCP+TLS; minimum API version 1.24
- **runtime**: overlayfs storage driver by default; optional containerd image store
- **build**: BuildKit (moby/buildkit) for image builds with secrets and cache mounts
- **extensibility**: pluggable network, volume and authorization drivers
- **orchestration**: single-node engine; swarm mode is out of scope
- `D01` Expose a versioned REST API over unix socket or TCP+TLS
  - because: clients pin API versions; the socket is implicitly trusted and remote access requires TLS plus optional authz plugins (NF01, ACC rules)
  - rejected: unversioned or CLI-only control surface
  - accepted_loss: version compatibility matrix to maintain forever
  - revisit_when: a new transport makes HTTP versioning obsolete
- `D02` Restart containers with exponential backoff capped at one minute
  - because: crash-looping containers must not spin; backoff doubles from 100ms and resets after a 10 second run (NF02)
  - rejected: fixed-interval restart or immediate retry
  - accepted_loss: delayed recovery for transient crashes
  - revisit_when: workload patterns need per-policy backoff curves
- `D03` Conflict-check image deletion against running containers and references
  - because: deleting an in-use image must fail loudly; running containers are hard conflicts, stopped ones soft (NF03)
  - rejected: best-effort delete that orphans running containers
  - accepted_loss: delete requests can fail where users expect success
  - revisit_when: reference counting makes conflicts rare enough to relax
- `D04` Build images exclusively through BuildKit
  - because: the legacy builder was removed upstream; BuildKit provides layer cache, secrets and mount support (BLD rules)
  - rejected: maintaining a second builder path
  - accepted_loss: BuildKit becomes a hard dependency of the daemon
  - revisit_when: BuildKit is replaced upstream
- `D05` Extend the engine through network, volume and authorization plugins
  - because: drivers differ per platform and authz policies differ per deployment (ACC, NET, VOL rules)
  - rejected: hardcoding drivers and authz logic in the daemon
  - accepted_loss: plugin lifecycle and compatibility burden
  - revisit_when: plugin protocol limitations block a required driver

## Data model
- **APIRequest**: method, path, api_version, auth_token
  - auth_token -> AuthorizationPlugin (many-to-one)
- **Listener**: protocol, address, tls
- **AuthorizationPlugin**: name, rules
- **BuildRequest**: context, dockerfile, tags, build_args, secrets, cache_from, platform
  - id -> BuildSession (one-to-many)
- **BuildSession**: id, status, progress, result_image
  - result_image -> Image (many-to-one)
- **Container**: id, name, image, state, exit_code, pid, created, started_at, finished_at, restart_policy, oom_killed
  - image -> Image (many-to-one)
  - container_id -> ExecInstance (one-to-many)
  - container_id -> NetworkEndpoint (one-to-many)
- **ExecInstance**: id, container_id, pid, exit_code, running
  - container_id -> Container (many-to-one)
- **Image**: id, repo_tags, repo_digests, size, os, architecture, created, parent_id
  - parent_id -> Image (many-to-one)
  - name+tag -> ImageReference (one-to-many)
- **Registry**: name, mirrors, auth_config
- **ImageReference**: name, tag, digest
  - name+tag -> Image (many-to-one)
  - name -> Registry (many-to-one)
- **Network**: id, name, driver, scope, internal, ipam, options, containers
  - network_id -> NetworkEndpoint (one-to-many)
- **NetworkEndpoint**: network_id, container_id, ipv4_address, ipv6_address, aliases, links, port_bindings
  - network_id -> Network (many-to-one)
  - container_id -> Container (many-to-one)
- **Volume**: name, driver, mountpoint, labels, scope, options, anonymous
- **Mount**: type, source, target, read_only
  - source -> Volume (many-to-one)

## Contracts
- Contract `docker_api` [http] ['containers', 'images', 'networks', 'volumes', 'build'] -> Docker CLI -> Docker client SDK -> container orchestrator (CON-R01, IMG-R01, NET-R01, VOL-R01, BLD-R01, ACC-R01)
  - idempotency: mutating endpoints are idempotent where the API defines it (PUT-style updates); creates return 409 on conflict
- Contract `build_session` [job] build -> images (BLD-R03, BLD-R08, BLD-R10)
  - idempotency: build cache makes identical rebuilds reuse layers; session id tracks progress
  - on_failure: failed sessions report status and logs; the daemon keeps no partial image
- Contract `registry_pull_push` [http] images -> container registry (IMG-R04, IMG-R05, IMG-R06, IMG-R09)
  - idempotency: pulls deduplicate by digest; pushes are rejected when the manifest already exists unchanged
- Contract `authz_plugin_check` [http] access -> authorization plugin (ACC-R04, ACC-R05, ACC-R06)
  - idempotency: authorization decisions are pure per request; plugins must answer allow/deny deterministically

---
Gate status: OK
