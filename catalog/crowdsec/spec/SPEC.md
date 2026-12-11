# Spec (generated; do not edit)

**Collaborative detection engine that ingests logs into alerts, derives ban/captcha decisions, serves them to bouncers, and syncs with the Crowdsec console.**  (size L)

**Users:** operator: Local administrator using cscli and the LAPI JWT to manage watchers, alerts, decisions, allowlists and hub items; watcher: Crowdsec agent machine authenticated by JWT that posts security alerts to the LAPI; bouncer: Enforcement component (firewall, reverse proxy, WAF) that pulls decisions with an API key or client certificate; capi_service: Crowdsec Central API exchanging the community threat-intel blocklist, allowlists and telemetry; papi_console: Enrolled console reached through PAPI that receives alert and decision synchronization

**Scope:** alert ingestion through the LAPI, profile evaluation that derives decisions, allowlist skipping and alert storage; decision model with scopes, types, durations, manual add/import, expiration, filtering and streaming to bouncers; bouncer registration via cscli, auto-creation on first pull, TLS and API-key authentication, last-pull tracking; hub item lifecycle (parsers, scenarios, postoverflows, contexts, appsec configs and rules, collections) with install, upgrade, taint and dependencies; console synchronization through CAPI (community blocklist pull, alerts push, allowlists) and PAPI (decision sync for enrolled machines)

**Out of scope:** log acquisition backends (file, syslog, kafka, windows event log readers) and the parsing/grok pipeline internals; bouncer implementations themselves (firewall drivers, nginx/traefik/envoy plugins); the console (CAPI/PAPI server side) and its multi-tenant management; notification plugins (email, slack, webhook senders) and their delivery semantics; appsec event ingestion internals beyond the shared alert pipeline; cscli output formatting and interactive UX details

## alerts (ALT) - Alert ingestion through the LAPI with allowlist skipping, profile evaluation that derives decisions, plugin fan-out and batched persistence.
- **Alert**: id, uuid, machine_id, scenario, scenario_version, scenario_hash, message, source_scope, source_value, events_count, capacity, leakspeed, simulated, kind, started_at, stopped_at, created_at, remediation
- **Profile**: name, filters, decisions, duration_expr, on_success, on_failure
- States Alert: received -> stored -> flushed | deleted
- `ALT-R01` Alerts are posted by watchers authenticated with JWT; each alert is stamped with the caller's machine ID and a generated UUID.
- `ALT-R02` An alert whose source is allowlisted is skipped entirely before any profile evaluation or storage.
- `ALT-R03` Allowlist checks apply only to IP and range scopes; other scopes are never allowlist-filtered.
- `ALT-R04` Alerts arriving without decisions are evaluated against every profile; each matching profile contributes its decisions.
- `ALT-R05` Alerts that already carry decisions, such as cscli imports, bypass profile evaluation and are stored as remediation alerts.
- `ALT-R06` Profile filters are boolean expressions over the alert; a matching filter triggers the profile's decision templates.
- `ALT-R07` A profile decision inherits the alert's source value and scenario, takes its scope from the profile or falls back to the alert source scope, and its origin is crowdsec plus an optional profile suffix.
- `ALT-R08` Profile on_success break stops evaluating further profiles for the alert; on_failure controls whether errors skip, apply or break.
- `ALT-R09` Alerts matching a profile are forwarded to notification plugins through a channel before storage.
- `ALT-R10` Decisions generated from profiles inherit the simulated flag when the profile decision or the alert is simulated.
- `ALT-R11` Stored alerts are flushed in batches by a scheduled job that removes old alerts without active decisions.
- `ALT-R12` Re-posting an alert with an existing UUID does not duplicate it; only missing associated decisions are added.

**Stories:**
- `ALT-UC01` [P1] Watcher posts a security alert and profiles turn it into decisions (ALT-R01, ALT-R04, ALT-R06, ALT-R07)
  - Given a watcher JWT, when it posts an alert without decisions, then profiles evaluate it and matching profiles append decisions before storage
  - Given an alert matching no profile, when it is stored, then it persists with no decisions
- `ALT-UC02` [P1] Operator imports manual decisions through cscli without profile evaluation (ALT-R05, ALT-R12)
  - Given a cscli decision add request, when the alert arrives with its own decision, then profiles are skipped and the alert is stored as remediation
  - Given a re-posted alert UUID, when it already exists with all decisions, then nothing is duplicated
- `ALT-UC03` [P2] Allowlisted sources never generate alerts (ALT-R02, ALT-R03)
  - Given an alert whose IP source is allowlisted, when it is posted, then it is skipped and never stored
  - Given an alert with a non-IP scope, when checked against allowlists, then the allowlist does not apply
- `ALT-UC04` [P2] Notification plugins receive matched alerts (ALT-R08, ALT-R09)
  - Given a profile that matches with on_success break, when the alert is evaluated, then the plugin channel receives it once and later profiles are skipped
  - Given a profile filter that errors with on_failure continue, when evaluated, then the next profile still runs
- `ALT-UC05` [P3] Operator lists and filters stored alerts (ALT-R01, ALT-R11)
  - Given stored alerts, when the operator queries with scenario, ip, range, since or simulated filters, then matching alerts are returned
  - Given old alerts whose decisions all expired, when the flush job runs, then they are removed

## decisions (DEC) - Decision lifecycle from creation through alert profiles or manual import, expiration by until timestamp, filtering, manual deletion and streaming to bouncers.
- **Decision**: id, uuid, scenario, scope, value, type, origin, duration, until, simulated, start_ip, end_ip, ip_size
- **AlertDecisionLink**: alert_id, decision_id
- States Decision: active -> expired -> deleted
- `DEC-R01` A decision carries scenario, scope, value, type, origin, a Go duration and an absolute until timestamp computed at insert time.
- `DEC-R02` Decision scope is normalized; IP and range scopes are stored as integer start/end addresses plus an IP size for containment queries.
- `DEC-R03` Decisions expire when the current time passes until; expired decisions remain stored until flushed or explicitly deleted.
- `DEC-R04` Deleting decisions by ID or filter sets their until to now rather than removing rows, and the deletion is forwarded to the console sync channel.
- `DEC-R05` Decisions can be added manually through cscli as a synthetic alert carrying the decision, with origin crowdsec-cscli.
- `DEC-R06` Bulk decision imports accept JSON or CSV, apply per-item defaults for missing duration, scope, reason and type, and run in batches.
- `DEC-R07` Manual decision adds on IP or range scopes are refused when the value is allowlisted unless the bypass flag is set.
- `DEC-R08` Bouncers pull active decisions filtered by their query parameters; a HEAD request answers status only without side effects.
- `DEC-R09` The decisions stream returns new decisions by id cursor plus expired decisions keyed on until, paginated by a configured page size.
- `DEC-R10` The stream limits concurrent connections and queued requests, answering 503 when a request cannot get a slot in time.
- `DEC-R11` Decision filters support scenario, scope, type, origin, value containment, ip and range lookups, simulated flag and time bounds.
- `DEC-R12` Simulated decisions and alerts are flagged end to end so dashboards can separate test traffic from real enforcement.

**Stories:**
- `DEC-UC01` [P1] Bouncer pulls and streams the active decision set (DEC-R08, DEC-R09, DEC-R10)
  - Given an authenticated bouncer, when it queries decisions, then active decisions are returned with durations computed relative to now
  - Given a streaming request, when new and expired decisions exist, then the stream emits both sections paginated by id and until
  - Given more concurrent streams than the configured limit, when a request waits beyond max queue wait, then it is refused with 503
- `DEC-UC02` [P1] Decisions expire naturally and can be force-expired (DEC-R03, DEC-R04)
  - Given a decision whose until has passed, when a bouncer pulls, then it is reported in the expired section or filtered out of active results
  - Given a DELETE on a decision, when it matches, then its until is set to now and the deletion propagates to console sync
- `DEC-UC03` [P2] Operator adds and imports manual decisions (DEC-R05, DEC-R06, DEC-R07)
  - Given an operator adding a ban for an IP, when the value is not allowlisted, then a synthetic alert with a cscli-origin decision is stored
  - Given an allowlisted IP without the bypass flag, when adding a decision, then the command refuses
  - Given a CSV or JSON decision list, when importing with defaults, then missing fields are filled and decisions are created in batches
- `DEC-UC04` [P2] Operator inspects decisions with filters and simulation support (DEC-R11, DEC-R12)
  - Given stored decisions, when filtering by scenario, scope, ip containment or simulated, then matching decisions are returned
  - Given simulated decisions, when listed, then they are marked simulated and distinguishable from real ones
- `DEC-UC05` [P3] Community blocklist decisions replace older entries atomically (DEC-R02, DEC-R04)
  - Given a community blocklist update, when new decisions arrive for a value, then older decisions of the same origin and value are deleted and new ones inserted in one transaction

## bouncers (BNC) - Bouncer lifecycle: cscli registration with one-time API keys, SHA-512 hashed storage, auto-creation on first authenticated pull, TLS client-cert auth and pull tracking.
- **Bouncer**: id, name, api_key_hash, auth_type, ip_address, revoked, auto_created, last_pull, stream_cursor, bouncer_type, version
- States Bouncer: registered -> active -> revoked
- `BNC-R01` Bouncers are registered through cscli with a generated or caller-supplied API key that is displayed once and stored only as a SHA-512 hash.
- `BNC-R02` An API-key request authenticates by hashing the presented key and matching it against stored hashes for the api-key auth type.
- `BNC-R03` When a valid key matches bouncers without a recorded IP, the first request binds the caller IP and auto-creates a per-IP bouncer entry.
- `BNC-R04` A bouncer registered manually with an empty IP is adopted by the first IP that authenticates with its key.
- `BNC-R05` With mTLS configured, a valid client certificate auto-creates a bouncer named CN@IP when absent and rejects bouncers whose auth type is not tls.
- `BNC-R06` HEAD requests on decision endpoints authenticate the key without creating bouncer entries or updating pull state.
- `BNC-R07` Every successful decisions pull updates the bouncer's last_pull timestamp at most once per minute.
- `BNC-R08` The decisions stream persists a cursor so the next pull resumes from the last delivered decision id.
- `BNC-R09` Bouncer names must be unique; duplicate registration fails with a constraint error.
- `BNC-R10` Bouncers can be deleted by name individually or in bulk; deleting a missing name reports not found.
- `BNC-R11` Bouncer IP, type and version are updated from authenticated requests so operators can see where each bouncer connects from.
- `BNC-R12` The API key header is X-Api-Key and requests without it are rejected before any bouncer lookup.

**Stories:**
- `BNC-UC01` [P1] Operator registers a bouncer and it starts pulling decisions (BNC-R01, BNC-R02, BNC-R03, BNC-R12)
  - Given an operator running cscli bouncers add, when the command completes, then the plaintext key is shown once and only its SHA-512 hash is stored
  - Given a bouncer presenting that key, when it queries decisions from a new IP, then a per-IP auto-created entry is bound and decisions are served
  - Given a request without the X-Api-Key header, when it hits a bouncer route, then it is rejected
- `BNC-UC02` [P1] Bouncer uses mutual TLS instead of an API key (BNC-R05, BNC-R06)
  - Given TLS configured with allowed bouncer OUs, when a bouncer connects with a valid certificate, then a CN@IP bouncer is auto-created and decisions are served
  - Given an existing bouncer whose auth type is api-key, when it connects with a certificate, then authentication fails
- `BNC-UC03` [P2] Bouncer resumes decision sync after reconnect (BNC-R07, BNC-R08)
  - Given a bouncer that pulled decisions earlier, when it reconnects to the stream, then it receives only decisions after its stored cursor plus newly expired ones
  - Given repeated pulls within a minute, when last_pull updates, then it is written at most once per minute
- `BNC-UC04` [P3] Operator prunes inactive or unwanted bouncers (BNC-R10, BNC-R11)
  - Given registered bouncers, when the operator deletes one by name, then it can no longer authenticate
  - Given bouncer traffic, when requests arrive, then the stored IP, type and version reflect the latest connection

## hub (HUB) - Crowdsec Hub item lifecycle managed by cscli: index fetch, item types, install states, version and taint tracking, dependencies and collections.
- **HubItem**: type, name, version, state, tainted, tainted_by, belongs_to_collections, local_path, local_version, local_hash
- **HubCollection**: name, sub_items, dependencies
- States HubItem: not-installed -> installed -> outdated | tainted | local
- States HubCollection: not-installed -> installed -> outdated | tainted
- `HUB-R01` Hub items are typed as parsers, postoverflows, scenarios, contexts, appsec-configs, appsec-rules or collections; collections are the only type that can have sub-items.
- `HUB-R02` Item state is not-installed, installed, outdated, tainted or local; local items were created by the user and have no hub counterpart.
- `HUB-R03` An installed item whose local content hash matches no known version is marked tainted, and the taint propagates to every collection containing it.
- `HUB-R04` The hub index is fetched from a remote index provider; updating is only allowed before the local sync has populated items.
- `HUB-R05` Installing an item resolves its dependencies first; collections install their sub-items together.
- `HUB-R06` Removing an item first computes which dependencies are safe to remove, keeping those still needed by other installed items.
- `HUB-R07` Local version is detected by comparing the local file hash against each published version's hash.
- `HUB-R08` Upgrading installs the latest index version for every installed item, with interactive or force modes.
- `HUB-R09` Items fully qualified as type:author/name are resolved against the hub index; unknown types or names fail.
- `HUB-R10` The runtime hub state is rebuilt by scanning the local filesystem, so manually added files appear as local or tainted items.

**Stories:**
- `HUB-UC01` [P1] Operator bootstraps detection content from the hub (HUB-R04, HUB-R01, HUB-R05)
  - Given a fresh install, when the operator runs hub update then installs a collection, then the index is fetched and the collection plus its dependencies are installed
  - Given an item type outside the known set, when referenced, then it is rejected
- `HUB-UC02` [P1] Operator upgrades hub content safely (HUB-R07, HUB-R08, HUB-R03)
  - Given installed items, when hub upgrade runs, then each is updated to its latest index version
  - Given a locally modified item, when inspected, then it is marked tainted and its parent collections show the taint
- `HUB-UC03` [P2] Operator removes items without breaking dependents (HUB-R06, HUB-R10)
  - Given a collection installed with dependencies, when it is removed, then only dependencies no longer needed by other items are removed
  - Given a hand-written file dropped into the hub directory, when the hub syncs, then it appears as a local item
- `HUB-UC04` [P3] Operator inspects item states (HUB-R02, HUB-R09)
  - Given mixed installed and local items, when listed, then each shows installed, outdated, tainted or local status
  - Given an item referenced as type:author/name, when resolved, then the matching index entry is returned

## console-sync (CON) - Outbound synchronization with Crowdsec services: CAPI pulls the community blocklist and allowlists while pushing alerts, and PAPI syncs decisions for enrolled machines.
- **ConsoleCredentials**: login, machine_id, enrolled, token
- **CommunityBlocklist**: origin, scenario, decisions, pull_cursor
- **AllowlistLink**: id, name, content
- States ConsoleCredentials: unenrolled -> enrolled -> revoked
- States CommunityBlocklist: stale -> updated
- `CON-R01` The CAPI client authenticates with console credentials; when the machine is not enrolled, decision synchronization is disabled but alert push may still run.
- `CON-R02` The community blocklist is pulled from CAPI links; each update replaces older decisions of the same origin and value inside one transaction.
- `CON-R03` Community decisions whose values are locally allowlisted or whitelisted are filtered out before insertion.
- `CON-R04` Alerts are pushed to CAPI as signals honoring per-scenario trust and console sharing configuration; oversized batches are split by item count and byte size.
- `CON-R05` Console allowlists are pulled and applied both to new alerts and retroactively to existing decisions.
- `CON-R06` Deleted local decisions are propagated to the console through a dedicated channel so remote copies expire consistently.
- `CON-R07` PAPI syncs decisions and alerts for machines enrolled in a console, forwarding deletions through the same channel.
- `CON-R08` Pull scheduling uses randomized intervals so many instances do not synchronize in lockstep.
- `CON-R09` Console-synced alerts keep their origin markers so the UI can distinguish community decisions from local ones.
- `CON-R10` The sync state, enrollment status and last pull cursors are persisted so restarts resume without reprocessing.

**Stories:**
- `CON-UC01` [P1] Instance pulls the community blocklist and enforces it locally (CON-R01, CON-R02, CON-R03)
  - Given valid console credentials, when the blocklist pull runs, then community decisions are stored and older same-value entries are replaced atomically
  - Given a community decision for an allowlisted IP, when applied, then it is filtered out
- `CON-UC02` [P1] Instance shares alerts with the console while respecting privacy config (CON-R04, CON-R09)
  - Given generated alerts, when the push runs, then they are sent as signals filtered by scenario trust and sharing configuration
  - Given a batch exceeding size limits, when sent, then it is split into compliant chunks
- `CON-UC03` [P2] Operator configures console enrollment and allowlist sync (CON-R01, CON-R05, CON-R07)
  - Given an enrolled machine, when PAPI sync runs, then decisions and alerts propagate to the console including deletions
  - Given console allowlists, when pulled, then they suppress matching alerts and expire matching decisions
- `CON-UC04` [P3] Fleet of instances avoids synchronized pulls (CON-R08, CON-R10)
  - Given many instances on the same schedule, when pulls are computed, then randomized jitter spreads them over time
  - Given a restart, when sync resumes, then persisted cursors prevent reprocessing already-synced items

## Non-functional
- `NF01` Alert and decision identifiers are database-generated integers; alerts carry a client-generated UUID for idempotent re-posts.
- `NF02` Bouncer API keys are stored only as SHA-512 hashes; the plaintext key is shown once at creation and cannot be retrieved.
- `NF03` Machine passwords are stored as bcrypt hashes and JWT login issues short-lived tokens with a refresh endpoint.
- `NF04` LAPI endpoints are split into JWT-authenticated machine routes, API-key bouncer routes and routes accepting either credential.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream crowdsecurity/crowdsec at commit 8a7a177463d6e2a4505eed6e83a624c68319edd7 on branch master.
- `A02` The detection pipeline (acquisition, grok parsing, scenario evaluation) is described only through the alert contract it produces.
- `A03` CAPI and PAPI are described from the LAPI client side; the remote services' internals are out of scope.

## Constraints
- **team**: na: community-maintained open-source project, no single owning team
- **deadline**: na: no fixed deadline; releases follow upstream maintainers
- **budget_monthly**: na: self-hosted security engine with no mandatory SaaS spend
- **infra_allowed**: ['go', 'bbolt', 'sqlite', 'postgres', 'mysql', 'rest-api', 'docker']
- **infra_forbidden**: ['kubernetes', 'kafka', 'microservices']

## Technical plan
- **language**: Go single-binary services (LAPI, CAPI/PAPI clients, cscli)
- **datastore**: Embedded bbolt by default; SQL backends (Postgres/MySQL/SQLite) via the same store interface
- **api**: REST LAPI for watchers, bouncers and cscli; streaming endpoint for decision pulls
- **auth**: JWT for machines, SHA-512-hashed API keys for bouncers, optional mTLS auto-registration
- **hub**: Content-hashed YAML items on the local filesystem with a remote hub index
- `D01` Default persistence is an embedded bbolt store behind a database interface, with SQL backends optional
  - because: constraints allow bbolt/sqlite/postgres/mysql; an embedded store keeps single-node installs zero-dependency while SQL serves larger fleets
  - rejected: Requiring an external database for every installation
  - accepted_loss: bbolt is single-writer, so very large decision volumes need the SQL backend
  - revisit_when: Decision or alert throughput outgrows embedded storage on target deployments
- `D02` Alerts flow through allowlist pre-filtering then profile evaluation that derives decisions in the same request
  - because: ALT-R02 to ALT-R08 define the pipeline order; deriving decisions at ingest keeps bouncer pulls read-only
  - rejected: Asynchronous decision computation after alert storage
  - accepted_loss: Profile evaluation latency is paid on the alert ingestion path
  - revisit_when: Profile counts or alert rates make synchronous evaluation a bottleneck
- `D03` Bouncers authenticate with hashed API keys (stored SHA-512, shown once) and optionally auto-register via mTLS client certificates
  - because: NF02 forbids retrievable plaintext keys; BNC-R02 to BNC-R05 define hash lookup, first-IP binding and mTLS adoption
  - rejected: Long-lived bearer tokens or certificate-only auth without API keys
  - accepted_loss: A stolen API key remains valid until revoked; there is no per-request rotation
  - revisit_when: Deployments require shorter credential lifetimes or per-decision authorization
- `D04` Decision pulls are cursor-paginated streams that persist the last delivered position per bouncer
  - because: BNC-R08 and DEC-R09 require resumable pulls covering both new decisions by id and expirations by until
  - rejected: Full decision table dumps on every pull
  - accepted_loss: Stream state adds a cursor column and reconnect logic to every bouncer client
  - revisit_when: Push-based decision delivery replaces the pull model
- `D05` Hub runtime state is rebuilt by scanning the local filesystem and comparing content hashes against the index
  - because: HUB-R07 and HUB-R10 make local edits visible and detect tainted items without a separate registry
  - rejected: A central database of installed items as the source of truth
  - accepted_loss: Manual file edits outside cscli are interpreted as taints, not ignored
  - revisit_when: Hub content needs signed provenance beyond hash comparison

## Data model
- **Alert**: id, uuid, machine_id, scenario, scenario_version, scenario_hash, message, source_scope, source_value, events_count, capacity, leakspeed, simulated, kind, started_at, stopped_at, created_at, remediation
  - machine_id -> Bouncer (many-to-one)
- **Profile**: name, filters, decisions, duration_expr, on_success, on_failure
- **Bouncer**: id, name, api_key_hash, auth_type, ip_address, revoked, auto_created, last_pull, stream_cursor, bouncer_type, version
- **ConsoleCredentials**: login, machine_id, enrolled, token
- **CommunityBlocklist**: origin, scenario, decisions, pull_cursor
- **AllowlistLink**: id, name, content
- **Decision**: id, uuid, scenario, scope, value, type, origin, duration, until, simulated, start_ip, end_ip, ip_size
- **AlertDecisionLink**: alert_id, decision_id
  - alert_id -> Alert (many-to-one)
  - decision_id -> Decision (many-to-one)
- **HubItem**: type, name, version, state, tainted, tainted_by, belongs_to_collections, local_path, local_version, local_hash
  - belongs_to_collections -> HubCollection (many-to-many)
- **HubCollection**: name, sub_items, dependencies
  - sub_items -> HubItem (many-to-many)

## Contracts
- Contract `alert-ingest` [http] CrowdSec Agent -> alerts (ALT-R01, ALT-R02, ALT-R03, ALT-R04, ALT-R05, ALT-R12)
  - idempotency: Re-posting an alert with an existing UUID does not duplicate it (ALT-R12, NF01)
- Contract `profile-to-decision` [http] alerts -> decisions (ALT-R06, ALT-R07, ALT-R08, ALT-R10)
  - idempotency: Matching filters deterministically derive decisions; on_success break makes evaluation order-significant (ALT-R06, ALT-R08)
- Contract `decision-stream` [http] decisions -> bouncers (DEC-R08, DEC-R09, DEC-R10, BNC-R07, BNC-R08, BNC-R12)
  - idempotency: Cursor-paginated stream resumes from the persisted position; HEAD requests authenticate without side effects (BNC-R06, DEC-R09)
- Contract `alert-notifications` [event] alerts -> Notification Plugins (ALT-R09)
  - idempotency: Each matching profile forwards once per alert evaluation (ALT-R09)
  - on_failure: Plugin delivery failure does not roll back alert storage; the alert remains queryable
- Contract `console-sync` [job] console-sync -> CrowdSec Console (CON-R01, CON-R02, CON-R03, CON-R04, CON-R05, CON-R06, CON-R07, CON-R08, CON-R10)
  - idempotency: Pull cursors and randomized intervals make repeated syncs converge without lockstep (CON-R08, CON-R10)
  - on_failure: Failed pulls keep persisted cursors and retry on the next randomized interval
- Contract `hub-index-fetch` [http] Hub Index -> hub (HUB-R04, HUB-R05, HUB-R09, HUB-R10)
  - idempotency: Index updates are allowed only before local changes; installs resolve dependencies first (HUB-R04, HUB-R05)

---
Gate status: OK
