# Spec (generated; do not edit)

**One-click PaaS control plane that deploys apps to Docker Swarm behind an nginx reverse proxy with Let's Encrypt SSL, multi-node clusters and a versioned REST API.**  (size M)

**Users:** admin: Single administrator who manages apps, deployments, SSL, clusters, backups and the instance password via dashboard or API; deploy_token: CI/CD pipeline or script holding a per-app deploy token that can trigger builds without a user session; webhook: Git hosting provider (GitHub, Bitbucket, Gitlab) calling push webhooks to trigger rebuilds; anonymous: Unauthenticated caller that can only reach the login endpoint and public app routes

**Scope:** App definitions: naming, env vars, ports, volumes, tags, projects, rename/delete and per-app flags; Deploy pipeline: image sources, serialized build queue, version tracking, swarm service reconciliation and runtime status; Delivery triggers: per-app deploy tokens and git push webhooks with branch filtering; Edge routing: nginx server blocks, custom domains, redirects, websocket/basic-auth, atomic config reload; Certificates: Let's Encrypt issuance via certbot webroot, DNS checks, per-domain SSL state and delegated renewal; Clusters: swarm node join over SSH, node pinning, swarm DNS load balancing, backup/restore and disk cleanup; Auth and API: password+TOTP login, JWT sessions with token versioning, login throttling, versioned REST API

**Out of scope:** Frontend dashboard implementation (maintained in caprover-frontend repository); Pro/paid features internals (OTP management UI details, pro data store) beyond auth hooks; One-click app template repository contents and community app definitions; Docker Swarm, nginx and certbot internals beyond CapRover's control contract; caprover-cli command surface and captain-definition schema documentation

## apps (APP) - Application definitions: naming rules, registration defaults, env vars, ports, volumes, tags, projects, rename/delete and per-app configuration.
- **AppDefinition**: app_name, project_id, description, instance_count, node_id, env_vars, ports, volumes, tags, custom_domain, deployed_version, has_persistent_data, not_expose_as_web_app, force_ssl, websocket_support, http_auth
- States AppDefinition: registered -> configured -> deployed -> deleted
- `APP-R01` App names allow only lowercase letters, digits and single hyphens up to 49 characters and must be unique across the instance.
- `APP-R02` Registering an app creates a definition with defaults (1 instance, captain network, empty env/ports/volumes, deployedVersion 0) and immediately schedules a placeholder deploy.
- `APP-R03` hasPersistentData restricts the app to a single instance because swarm cannot safely replicate stateful workloads.
- `APP-R04` notExposeAsWebApp excludes the app from nginx server blocks and public domain generation.
- `APP-R05` envVars are key/value pairs injected into the container environment at deploy time and editable via full or partial update.
- `APP-R06` ports map containerPort to hostPort with optional tcp/udp protocol and ingress/host publish mode; both ports are required and must be valid port numbers.
- `APP-R07` volumes mount either a named docker volume or a host path into containerPath; setting both or neither is rejected, and volume names must satisfy docker volume naming rules.
- `APP-R08` tags are free-form labels used to organize and filter apps.
- `APP-R09` A projectId groups apps under a project; registration and update fail when the project does not exist.
- `APP-R10` Rename changes the appName, regenerates derived service/volume names, and resets hasDefaultSubDomainSsl to false.
- `APP-R11` Delete accepts either appName or appNames (never both), removes the definition and swarm service, and optionally deletes named volumes only after a safety check.
- `APP-R12` Update validates repoInfo completeness (branch and repo required, auth via sshKey or user+password) and rejects pre-encrypted SSH keys; redirectDomainStatusCode must be 301 or 302.
- `APP-R13` containerHttpPort defaults to 80 and defines the port the nginx reverse proxy forwards to for the app.
- `APP-R14` httpAuth optionally enables HTTP basic authentication on the app's public domains using a username and a hashed password.
- `APP-R15` forceSsl forces HTTPS redirects, websocketSupport toggles websocket proxy headers, and customNginxConfig overrides the default server template per app.

**Stories:**
- `APP-UC01` [P1] Admin registers a new app with a project and deploys the placeholder (APP-R01, APP-R02, APP-R09)
  - Given a valid unique appName and existing projectId, when register runs, then an app definition with default values exists and a placeholder deploy is scheduled
  - Given an invalid name with uppercase or consecutive hyphens, when register runs, then it fails with STATUS_ERROR_BAD_NAME
- `APP-UC02` [P1] Admin configures ports, volumes, env vars and persistence for an app (APP-R03, APP-R05, APP-R06, APP-R07)
  - Given a volume entry with both volumeName and hostPath, when update runs, then it is rejected
  - Given hasPersistentData true, when instanceCount is raised above 1, then the app is restricted to a single replica
- `APP-UC03` [P2] Admin renames and deletes apps including volume cleanup (APP-R10, APP-R11)
  - Given an app rename request, when it succeeds, then the old definition key is removed and SSL state is reset
  - Given appNames array, when delete runs with volumes list, then only volumes passing the safety check are removed and failures are reported as partial success

## deployments (DEP) - Deploy pipeline: image sources (tar, captain-definition, git), serialized build queue, version tracking, swarm service reconciliation, runtime status and registry credentials.
- **AppVersion**: version, deployed_image_name, git_hash, timestamp
- **BuildQueueEntry**: app_name, source, promise
- **AppRuntime**: status, desired_instances, running_instances, tasks, latest_failure
- States AppVersion: pending -> built -> deployed
- States AppRuntime: unavailable -> running | degraded | stopped
- `DEP-R01` Deploy sources are an uploaded image tar, inline captain-definition JSON, or a git RepoInfo; one-click templates generate captain definitions consumed by the same pipeline.
- `DEP-R02` Each deploy creates a new app version; a failed build leaves the version without deployedImageName while previous versions remain deployable.
- `DEP-R03` Builds run one at a time globally; a queued build for the same app replaces its pending source, and queued builds for other apps run FIFO after the active build.
- `DEP-R04` After a successful build the image name is recorded on the version and the swarm service is reconciled via ensureServiceInitedAndUpdated.
- `DEP-R05` App runtime status is derived from swarm tasks as running, degraded, stopped or unavailable, reporting desired versus running instance counts and per-task states.
- `DEP-R06` instanceCount maps to swarm service replicas and nodeId pins the service to a specific swarm node validated against the cluster node list.
- `DEP-R07` preDeployFunction executes custom code before the service update and serviceUpdateOverride injects extra fields into the docker service update object.
- `DEP-R08` An app deploy token sent via the app token header authorizes build triggers for that app only when enabled in its config, bypassing user JWT auth.
- `DEP-R09` Push webhooks from GitHub, Bitbucket and Gitlab trigger a rebuild only when a pushed branch matches the configured repoInfo.branch; unrecognized payloads trigger unconditionally.
- `DEP-R10` The unusedImages endpoint lists images not referenced by any app version and deleteImages removes them for registry/storage cleanup.
- `DEP-R11` Docker registry credentials stored per registry provide auth for pulling private images and pushing built images; one registry may be designated the default push registry.
- `DEP-R12` RepoInfo passwords and SSH keys are encrypted at rest inside the app definition store and never returned in API responses.
- `DEP-R13` Per-app build logs are buffered in memory, streamed to API clients and cleared when a new deploy starts.
- `DEP-R14` The detached query flag returns from registration before the deploy completes, decoupling app creation from build time.
- `DEP-R15` App runtime details expose up to ten most recent historical tasks per app alongside current tasks.

**Stories:**
- `DEP-UC01` [P1] Admin deploys an app from a git repo or uploaded source and watches the build (DEP-R01, DEP-R02, DEP-R03, DEP-R04, DEP-R13)
  - Given a git RepoInfo source, when deploy is scheduled, then a new version is created, the image is built and the swarm service is updated
  - Given a build already running, when another app deploys, then it queues and starts after the active build finishes
- `DEP-UC02` [P1] CI triggers a rebuild via deploy token or git push webhook (DEP-R08, DEP-R09, DEP-R12)
  - Given an enabled deploy token, when a build request carries the token header without JWT, then only that app's build is triggered
  - Given a GitHub push to a non-tracked branch, when the webhook fires, then no build is scheduled
- `DEP-UC03` [P2] Admin inspects runtime status and scales instances across cluster nodes (DEP-R05, DEP-R06, DEP-R15)
  - Given instanceCount 3 on a 2-node cluster, when runtime is queried, then desiredInstances is 3 and task states show placement per node
  - Given a nodeId that is not in the swarm, when update sets it, then the request fails validation

## ssl-routing (SSR) - Edge routing: nginx reverse proxy server blocks per app and custom domain, SSL flags, redirects, websocket and basic-auth injection, atomic config reload and access logs.
- **ServerBlock**: public_domain, local_domain, has_ssl, force_ssl, websocket_support, http_basic_auth, redirect_to, nginx_template
- States ServerBlock: absent -> rendered -> validated -> active
- `SSR-R01` The load balancer generates one nginx server block per app publicDomain (<appName>.<rootDomain>) plus one per registered customDomain.
- `SSR-R02` SSL on the default subdomain is enabled only when the root domain itself has a certificate and the app sets hasDefaultSubDomainSsl.
- `SSR-R03` redirectDomain issues a 301 or 302 redirect to another domain, choosing http or https based on whether the target domain has a certificate.
- `SSR-R04` forceSsl redirects plain HTTP requests to HTTPS for domains that have certificates.
- `SSR-R05` websocketSupport adds Upgrade/Connection headers so websocket traffic proxies correctly through nginx.
- `SSR-R06` customNginxConfig overrides the default server template per app; the global defaultAppNginxConfig applies otherwise.
- `SSR-R07` Config generation writes a future config file, validates it with nginx -t inside the nginx container, and only then swaps it in and reloads; failure keeps the previous config.
- `SSR-R08` Apps flagged notExposeAsWebApp produce no server block and are unreachable through the public domains.
- `SSR-R09` When httpAuth is configured, the server block embeds HTTP basic auth credentials so the proxy challenges before forwarding.
- `SSR-R10` GoAccess access logging is optional per deployment; when enabled each server block writes a per-domain access log path.
- `SSR-R11` Self-signed fake certificates are served as placeholders for domains until real certificates are issued.

**Stories:**
- `SSR-UC01` [P1] Admin exposes an app on its default subdomain and a custom domain (SSR-R01, SSR-R02, SSR-R08)
  - Given an app named shop, when configs regenerate, then server blocks exist for shop.<rootDomain> and each custom domain proxying to the app service
  - Given notExposeAsWebApp true, when configs regenerate, then no server block is produced for that app
- `SSR-UC02` [P1] Admin enables SSL, force-SSL, websocket support and a redirect domain (SSR-R03, SSR-R04, SSR-R05)
  - Given forceSsl and a certificate, when an HTTP request arrives, then nginx redirects to HTTPS
  - Given redirectDomain set, when a request hits the app domain, then nginx returns 301/302 to the redirect target with scheme matching target cert presence
- `SSR-UC03` [P2] Admin pushes a broken custom nginx config and the reload fails safely (SSR-R06, SSR-R07)
  - Given a customNginxConfig that fails nginx -t, when configs regenerate, then the previous working config stays active and the error is reported

## certificates (CRT) - TLS certificates: Let's Encrypt issuance via certbot webroot, per-domain cert state, DNS resolution checks, certificate listing and delegated renewal.
- **Certificate**: domain, cert_path, key_path, issuer, expiry
- **DomainCheck**: domain, resolves_to_caprover
- States Certificate: absent -> requested -> issued -> renewed -> expired
- `CRT-R01` Domain names are validated against a hostname regex before any certificate operation; empty or malformed domains are rejected.
- `CRT-R02` Enabling SSL creates a webroot directory served by nginx and runs certbot certonly --webroot for the domain.
- `CRT-R03` Issued certificates live under the letsencrypt live directory as /live/<domain>/fullchain.pem and /live/<domain>/privkey.pem.
- `CRT-R04` Certificate state is tracked per app: hasDefaultSubDomainSsl for the subdomain and hasSsl per customDomain entry.
- `CRT-R05` Custom domain SSL requires the domain to already be associated with the app and to resolve to the CapRover server IP.
- `CRT-R06` The DomainResolveChecker verifies a domain resolves to this server before SSL enablement proceeds.
- `CRT-R07` Issued certificates are enumerated by parsing certbot certificates output inside the certbot container.
- `CRT-R08` Renewal is delegated to certbot's own scheduled mechanism inside its container; CapRover does not implement its own renewal loop.

**Stories:**
- `CRT-UC01` [P1] Admin enables SSL for an app's default subdomain (CRT-R01, CRT-R02, CRT-R04)
  - Given a valid domain and reachable ACME challenge, when enableSslForApp runs, then a certificate is issued and hasDefaultSubDomainSsl becomes true
  - Given an invalid domain string, when SSL enable runs, then it fails before contacting certbot
- `CRT-UC02` [P1] Admin enables SSL for a custom domain after DNS verification (CRT-R05, CRT-R06)
  - Given a custom domain resolving elsewhere, when enableCustomDomainSsl runs, then it fails the resolution check
  - Given a custom domain already on the app and resolving correctly, when SSL enable runs, then the domain's hasSsl flag is set
- `CRT-UC03` [P3] Admin lists issued certificates for audit (CRT-R03, CRT-R07)
  - Given issued certificates, when the cert list is requested, then each domain with cert and key paths is returned

## clusters (CLU) - Cluster and operations: Docker Swarm managers/workers joined over SSH, node pinning, swarm DNS load balancing, backup/restore of captain data and disk cleanup.
- **SwarmNode**: node_id, hostname, role, status, availability
- **Backup**: meta, data_archive, restore_instructions
- States SwarmNode: joining -> active -> draining -> removed
- States Backup: created -> downloaded -> restored
- `CLU-R01` CapRover runs on Docker Swarm; every app deploys as a swarm service and nodes are either managers or workers.
- `CLU-R02` Adding a node requires the remote IP, captain IP, SSH private key, SSH user and port, plus a configured default docker registry.
- `CLU-R03` Node join is performed over SSH: the remote host installs Docker and joins the swarm as manager or worker using the captain join token flow.
- `CLU-R04` App nodeId pins the swarm service to a specific node; empty nodeId lets the swarm scheduler place replicas anywhere.
- `CLU-R05` The nginx load balancer runs as a swarm service reachable on every node, and apps are addressed by their swarm service DNS name.
- `CLU-R06` The nodes endpoint lists swarm nodes with role, status and availability (active, drain or pause).
- `CLU-R07` Backup packages captain data and metadata into a downloadable archive; restore uses restore-instructions.json to remap stored nodeIds to the new swarm's node IDs.
- `CLU-R08` Restoration runs in two phases: phase one joins nodes per the instructions, phase two restores data and rebuilds services.
- `CLU-R09` An optional self-hosted docker registry can be enabled under a registry subdomain for private image storage.
- `CLU-R10` Disk cleanup removes unused docker images, stopped containers and build cache while reporting reclaimed space.

**Stories:**
- `CLU-UC01` [P1] Admin scales the cluster by joining a worker node (CLU-R02, CLU-R03, CLU-R06)
  - Given SSH access and a default registry, when a worker node is added, then it installs docker and joins the swarm and appears in the node list
  - Given no default registry configured, when adding a node, then the request fails with a registry-required error
- `CLU-UC02` [P1] Admin pins an app to a specific node and verifies placement (CLU-R04, CLU-R05)
  - Given a valid swarm nodeId, when set on the app, then all replicas are constrained to that node
  - Given nodeId removed, when the service updates, then the swarm scheduler places replicas freely
- `CLU-UC03` [P2] Admin backs up captain data and restores onto a new cluster (CLU-R07, CLU-R08)
  - Given a backup archive, when restore phase one runs on a fresh install, then nodes are rejoined and nodeIds remapped before data restore in phase two

## auth-access (AUT) - Authentication and API access: single admin password with bcrypt, optional TOTP second factor, JWT sessions with token versioning, login throttling and namespaced API routing.
- **AdminUser**: hashed_password, otp_enabled, token_version
- **AuthToken**: jwt, expires_in, cookie
- States AuthToken: issued -> valid -> expired | revoked
- `AUT-R01` CapRover is single-user per namespace; the admin authenticates with a password and optionally a TOTP one-time code.
- `AUT-R02` New passwords require at least 8 characters, at most 29 characters, and a UTF-8 bcrypt input of at most 72 bytes; until changed, the built-in default password applies.
- `AUT-R03` Successful login returns a JWT valid for 480 hours in the response body and sets an auth cookie for browser sessions.
- `AUT-R04` The JWT embeds namespace and tokenVersion; changing the password rotates tokenVersion and invalidates every previously issued token.
- `AUT-R05` Failed logins are recorded in a queue of the last 5 attempts; a failure within 30 seconds of the oldest triggers a 30-second backoff error.
- `AUT-R06` When OTP is enabled, login requires a valid TOTP token; wrong OTP and wrong password return the same generic invalid-credentials error.
- `AUT-R07` The x-namespace header must equal the root namespace; any other value is rejected before routing.
- `AUT-R08` The REST API is versioned under /api/v<version>; unsupported versions are rejected.
- `AUT-R09` changepassword requires the current password to be correct and applies the same length and bcrypt-byte validation to the new password.
- `AUT-R10` All /user routes require a valid JWT except login, the build-trigger pseudo-user (deploy token) and the push webhook pseudo-user.

**Stories:**
- `AUT-UC01` [P1] Admin logs in with password and optional OTP and receives a JWT (AUT-R01, AUT-R02, AUT-R03, AUT-R06)
  - Given correct password and valid OTP when enabled, when login runs, then a 480h JWT is returned and an auth cookie is set
  - Given OTP enabled and missing otpToken, when login runs, then it fails with OTP required
- `AUT-UC02` [P1] Admin changes password and all old sessions are revoked (AUT-R04, AUT-R09)
  - Given the old password correct, when changepassword runs, then a new bcrypt hash is stored and tokenVersion rotates invalidating old JWTs
  - Given a wrong old password, when changepassword runs, then it fails without changing the hash
- `AUT-UC03` [P2] Attacker brute-forces the login endpoint (AUT-R05, AUT-R06)
  - Given 5 failed logins with the oldest under 30 seconds ago, when another attempt arrives, then it is rejected with a backoff error
  - Given wrong password and wrong OTP, when login runs, then the same generic error is returned for both

## Non-functional
- `NF01` All persistent state lives under /captain/data in a JSON file store; service names, volume names, labels, secrets and cert paths are compatibility contracts.
- `NF02` Deploys are serialized through a single global build queue so only one image build runs at a time.
- `NF03` Before mutating or deleting Docker resources, CapRover verifies it owns the exact resource and prefers a safe no-op over touching shared resources.
- `NF04` The REST API is versioned (currently v2) and response shapes are preserved for backward compatibility with existing installations.
- `NF05` Secrets such as repo passwords, SSH keys, deploy tokens and the admin password hash are encrypted or hashed at rest and never returned in API responses.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream caprover/caprover at commit f29cfdb149c2232201eec3a8ff5885fdefb84884 on branch master.
- `A02` CapRover is single-admin per namespace; there are no end-user accounts, roles or multi-tenancy beyond the root namespace.
- `A03` Coverage focuses on the backend control plane; the frontend, CLI and template ecosystem are out of scope.
- `A04` Docker Swarm is assumed as the only supported orchestration backend; swarm service semantics are delegated to Docker.

## Constraints
- **team**: CapRover open-source community (captain-definition ecosystem)
- **deadline**: na: community open-source project without a fixed delivery deadline
- **budget_monthly**: na: self-hosted on the operator's own Docker host; cost is infrastructure only
- **infra_allowed**: ['docker swarm (required orchestration backend)', 'nginx reverse proxy', "certbot with Let's Encrypt", 'node.js runtime', 'json file store under /captain/data']
- **infra_forbidden**: ['kubernetes or non-swarm orchestrators as deploy target', 'vendor-hosted-only control plane']

## Technical plan
- **language_runtime**: TypeScript/Node.js backend (caprover repo) plus captain-definition app schema
- **persistence**: JSON file store under /captain/data; service names, volume names, labels and cert paths are compatibility contracts (NF01)
- **orchestration**: Docker Swarm: every app deploys as a swarm service; nginx ingress reachable on every node (CLU-R01, CLU-R05)
- **edge_proxy**: nginx with one generated server block per app domain; config validated by nginx -t then atomically swapped (SSR-R01, SSR-R07)
- **tls**: certbot certonly --webroot inside a dedicated container; renewal delegated to certbot (CRT-R02, CRT-R08)
- **auth**: single-admin bcrypt password + optional TOTP, JWT sessions 480h with tokenVersion rotation (AUT-R01, AUT-R03, AUT-R04)
- **api**: versioned REST API under /api/v<version> preserving response shapes (AUT-R08, NF04)
- **build_pipeline**: serialized global build queue producing docker images reconciled into swarm services (NF02, DEP-R03)
- `D01` CapRover is single-admin per namespace: one bcrypt password plus optional TOTP, no end-user accounts
  - because: the product is a personal/small-team PaaS; one credential with tokenVersion rotation keeps auth simple and revocable (AUT-R01, AUT-R04)
  - rejected: multi-user RBAC like a full IAM system
  - accepted_loss: no per-user audit attribution inside the instance
  - revisit_when: teams need multiple admins with distinct permissions
- `D02` All deploys serialize through one global build queue; a queued build for the same app replaces its pending source
  - because: docker builds are resource-heavy and swarm reconciliation must not interleave (NF02, DEP-R03)
  - rejected: parallel per-app build pipelines
  - accepted_loss: deploy throughput is capped at one build at a time
  - revisit_when: build volume justifies isolated builder workers per app
- `D03` Persistent state is plain JSON files under /captain/data, and derived names (service, volume, labels, cert paths) are treated as contracts
  - because: operators can inspect and back up state with standard tools, and upgrades must not break existing deployments (NF01, CLU-R07)
  - rejected: an embedded database requiring migration tooling
  - accepted_loss: no transactional guarantees across multi-file updates; code must verify ownership before mutating docker resources (NF03)
  - revisit_when: state size or concurrency outgrows file-based storage
- `D04` nginx config is generated to a future file, validated with nginx -t inside the container, then atomically swapped
  - because: a broken generated config must never take down routing for all apps (SSR-R07)
  - rejected: in-place edits or reload without validation
  - accepted_loss: every routing change pays a full config generation plus validation cycle
  - revisit_when: config generation cost becomes measurable at large app counts
- `D05` SSL lifecycle is delegated to certbot running certonly --webroot in its own container; CapRover only tracks per-domain state
  - because: certbot already solves ACME protocols, renewals and rate limits; CapRover stores only domain/cert-path bookkeeping (CRT-R02, CRT-R07, CRT-R08)
  - rejected: implementing ACME client logic inside CapRover
  - accepted_loss: certificate behavior depends on the bundled certbot version
  - revisit_when: a provider other than Let's Encrypt becomes a first-class target

## Data model
- **AppDefinition**: app_name, project_id, description, instance_count, node_id, env_vars, ports, volumes, tags, custom_domain, deployed_version, has_persistent_data, not_expose_as_web_app, force_ssl, websocket_support, http_auth
  - deployed versions (DEP-R02) -> AppVersion (one-to-many)
  - BuildQueueEntry.app_name -> BuildQueueEntry (one-to-many)
  - runtime derived from swarm tasks (DEP-R05) -> AppRuntime (one-to-one)
  - public_domain per app (SSR-R01) -> ServerBlock (one-to-many)
  - node_id -> SwarmNode (many-to-one)
  - app domains (CRT-R04) -> Certificate (one-to-many)
- **AppVersion**: version, deployed_image_name, git_hash, timestamp
  - app_name -> AppDefinition (many-to-one)
- **BuildQueueEntry**: app_name, source, promise
  - app_name -> AppDefinition (many-to-one)
- **AppRuntime**: status, desired_instances, running_instances, tasks, latest_failure
  - app_name -> AppDefinition (one-to-one)
  - task placement across swarm nodes (DEP-R05, DEP-R06) -> SwarmNode (many-to-many)
- **AdminUser**: hashed_password, otp_enabled, token_version
  - JWT sessions embedding token_version (AUT-R03, AUT-R04) -> AuthToken (one-to-many)
- **AuthToken**: jwt, expires_in, cookie
- **SwarmNode**: node_id, hostname, role, status, availability
  - node_id -> AppDefinition (one-to-many)
  - restore_instructions nodeIds (CLU-R08) -> Backup (many-to-many)
- **Backup**: meta, data_archive, restore_instructions
- **Certificate**: domain, cert_path, key_path, issuer, expiry
  - app domain association (CRT-R05) -> AppDefinition (many-to-one)
- **DomainCheck**: domain, resolves_to_caprover
  - domain -> Certificate (many-to-one)
- **ServerBlock**: public_domain, local_domain, has_ssl, force_ssl, websocket_support, http_basic_auth, redirect_to, nginx_template
  - appName-derived public_domain (SSR-R01) -> AppDefinition (many-to-one)
  - has_ssl per domain (CRT-R04) -> Certificate (many-to-one)

## Contracts
- Contract `rest_api` [http] auth-access -> apps -> deployments -> ssl-routing -> certificates -> clusters -> dashboard_clients (AUT-R07, AUT-R08, AUT-R10)
  - idempotency: API is versioned under /api/v<version>; reads are side-effect free (AUT-R08, NF04)
- Contract `login_session` [http] auth-access -> dashboard_clients (AUT-R01, AUT-R02, AUT-R03, AUT-R04, AUT-R05, AUT-R06, AUT-R09)
  - idempotency: failed logins throttled by last-5-attempt queue; tokenVersion rotation revokes all prior JWTs (AUT-R04, AUT-R05)
- Contract `deploy_trigger` [http] deployments -> apps -> ci_cd_pipelines (DEP-R01, DEP-R02, DEP-R08, DEP-R14)
  - idempotency: per-app deploy token authorizes only that app's builds when enabled (DEP-R08)
- Contract `git_push_webhook` [http] git_providers -> deployments (DEP-R09)
  - idempotency: rebuild only when the pushed branch matches the configured branch (DEP-R09)
- Contract `build_pipeline` [job] deployments -> docker_swarm (DEP-R01, DEP-R02, DEP-R03, DEP-R04, DEP-R05, DEP-R13)
  - idempotency: one global queue; a queued build for the same app replaces its pending source (DEP-R03)
  - on_failure: failed build leaves the version without deployed_image_name while the previous version keeps running; build logs buffered then cleared on next deploy (DEP-R02, DEP-R13)
- Contract `nginx_routing` [job] ssl-routing -> nginx_proxy (SSR-R01, SSR-R03, SSR-R04, SSR-R05, SSR-R06, SSR-R07, SSR-R08, SSR-R09, SSR-R11)
  - idempotency: config regenerated deterministically per app domain set; nginx -t gates the atomic swap (SSR-R07)
  - on_failure: invalid generated config is rejected by nginx -t and never swapped in; apps flagged notExposeAsWebApp get no block (SSR-R07, SSR-R08)
- Contract `ssl_issuance` [job] certificates -> certbot -> ssl-routing (CRT-R01, CRT-R02, CRT-R03, CRT-R04, CRT-R05, CRT-R06, CRT-R07, CRT-R08)
  - idempotency: certbot certonly is idempotent per domain; state tracked per app domain flags (CRT-R02, CRT-R04)
  - on_failure: self-signed placeholder certs are served until real issuance succeeds; custom domain SSL requires DNS resolution to the CapRover IP (CRT-R05, CRT-R06, SSR-R11)
- Contract `cluster_management` [http] clusters -> docker_swarm -> docker_registry (CLU-R01, CLU-R02, CLU-R03, CLU-R04, CLU-R05, CLU-R06, CLU-R09, CLU-R10)
  - idempotency: node join over SSH is declarative; listing nodes reflects live swarm state (CLU-R03, CLU-R06)
- Contract `backup_restore` [job] clusters -> swarm_nodes (CLU-R07, CLU-R08)
  - idempotency: backup archives captain data; restore remaps nodeIds from restore_instructions for the new cluster (CLU-R07, CLU-R08)
  - on_failure: two-phase restore joins nodes first, then restores data and rebuilds services; partial restores are rerunnable per instructions

---
Gate status: OK
