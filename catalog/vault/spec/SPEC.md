# Spec (generated; do not edit)

**HashiCorp Vault: secrets manager with mounted secrets engines, ACL-governed tokens, leases, PKI and audit logging.**  (size L)

**Users:** operator: Administrator who mounts engines, writes policies, manages tokens and configures audit devices; client: Application or user holding a Vault token that reads secrets or authenticates via an auth method; authenticator: Auth method backend (userpass, AppRole, JWT, etc.) that verifies credentials and issues tokens

**Scope:** Mount table: enabling, disabling, tuning, remounting and path-conflict rules for secrets and auth engines; Request routing to mounted backends and generic read/write/delete/list semantics on secret paths; ACL policy language, capability evaluation, token-bound policies and deny rules; Token lifecycle: creation, lookup, use-count, revocation trees, orphan and periodic/batch tokens; Auth methods: login flows producing tokens with policies, TTLs and metadata; Leases and the expiration manager: issue, renew, revoke, periodic tokens and irrecoverable leases; PKI secrets engine: roles, issue/sign, revocation, tidy and certificate storage; Audit devices: enable/disable, request/response logging, HMAC salting, filtering and elision

**Out of scope:** Seal/unseal, barrier encryption, shamir and recovery key ceremonies; Replication, performance standby, namespaces enterprise features and billing; Identity entities/groups and OIDC provider internals beyond token-policy linkage; UI, CLI and HTTP API serialization details (covered only where they define behavior); Individual secrets engine internals (KV versioning, database dynamic creds, SSH signing specifics) beyond mount-level rules; ACME protocol endpoints of the PKI engine; Plugin catalog, external plugin loading and Go plugin lifecycle

## secrets-engines (SEC) - Mount table and request routing: enabling/disabling/remounting secrets and auth engines and dispatching logical requests to mounted backends.
- **MountEntry**: path, type, accessor, uuid, config, options, local, tainted, namespace
- **MountTable**: entries, root, seal wrap, audit
- **RouteEntry**: backend, prefix, mountEntry
- States MountEntry: enabled -> unmounting -> removed | remounted
- States MountTable: persisted -> loaded -> persisted
- `SEC-R01` Mount paths are normalized to end with a slash and must not overlap an existing mount path in the same namespace; overlapping or conflicting paths are rejected with a conflict error.
- `SEC-R02` Protected paths (e.g. sys/, cubbyhole/) cannot be mounted by operators; singleton mount types cannot be mounted more than once.
- `SEC-R03` Mounting creates a MountEntry with a UUID, backend-aware UUID and a human-friendly accessor; the accessor is stable across remounts while UUIDs may change.
- `SEC-R04` Unmounting marks the entry tainted (write-ahead) before removal so a crash mid-unmount can be recovered; a tainted entry blocks conflicting operations until cleanup.
- `SEC-R05` Each request path is routed to the longest matching mount prefix; unmatched paths fall to the system backend or return unsupported-path errors.
- `SEC-R06` Local mounts are excluded from replication and perf-standby forwarding; their data stays node-local.
- `SEC-R07` Mount tuning (default/max lease TTL, listing visibility, audit key elision, passthrough headers, token type) is stored per mount and consulted at request time without reloading the backend.
- `SEC-R08` Remounting moves a mount to a new path atomically, updating the mount table and router together; the accessor and UUID are preserved.
- `SEC-R09` A mount's plugin type is resolved from the plugin catalog; built-in and external plugin mounts share the same routing and ACL enforcement.
- `SEC-R10` Listing visibility controls whether LIST operations on the mount root reveal child keys to callers lacking explicit read capability.
- `SEC-R11` Seal-wrapped mounts encrypt stored secrets with the barrier seal; unsealing restores them transparently.
- `SEC-R12` Cubbyhole storage is per-token: each token sees only its own cubbyhole paths, isolated by the token's cubbyhole ID.

**Stories:**
- `SEC-UC01` [P1] Operator mounts a KV secrets engine at a path (SEC-R01, SEC-R03, SEC-R05)
  - Given no conflicting mount, when an operator enables a kv mount at secret/, then requests under secret/ route to that backend with its own storage view
- `SEC-UC02` [P1] Operator unmounts an engine safely (SEC-R04)
  - Given an active mount, when unmount is invoked, then the entry is tainted and removed with storage cleanup; a crash leaves a recoverable tainted state
- `SEC-UC03` [P2] Operator moves a mount to a new path (SEC-R08)
  - Given a mount at old/, when remounted to new/, then requests under new/ hit the same backend and storage while old/ no longer routes

## policies-acl (POL) - ACL policy language and capability evaluation: parsing policies, computing effective permissions per token, and enforcing them on every request.
- **Policy**: name, type, rules, templated
- **ACLPermissions**: capabilities bitmap, allowed/denied parameters, min/max wrapping TTL, MFA methods, control group
- **Capability**: create, read, update, delete, list, sudo, deny, patch, subscribe, recover
- `POL-R01` A policy is HCL text mapping path patterns to capability lists; paths support glob wildcards and the root policy path grants capabilities on every path.
- `POL-R02` Capabilities are create, read, update, delete, list, sudo, deny, patch, subscribe and recover; a path with no matching granting rule resolves to deny.
- `POL-R03` deny capability overrides every granting capability on the same path for the same operation, regardless of other policies.
- `POL-R04` Capabilities are additive across policies: the effective permission bitmap is the union of all granting policies, while deny always wins.
- `POL-R05` sudo capability is required for operations marked sudo-only by the backend (e.g. seal, step-down) and is never implied by other capabilities.
- `POL-R06` Policy paths may include parameters constraints: allowed_parameters whitelists values, denied_parameters blacklists them, and required_parameters mandates presence.
- `POL-R07` min_wrapping_ttl and max_wrapping_ttl bound response wrapping durations; control_group attaches a lease-control group to matching operations.
- `POL-R08` Templated policies are rendered per identity entity/group at evaluation time; non-templated policies are parsed once at write time.
- `POL-R09` Every request's authorization checks the token's policies plus its inline policy plus identity-derived policies (unless no_identity_policies is set) against the request path and operation.
- `POL-R10` Token lookup returns the token's effective policies; sys/capabilities-self reports the caller's resolved capabilities per path without revealing other tokens' policies.
- `POL-R11` Bound CIDRs restrict where a token may be used; requests from outside the bound CIDRs are rejected even with valid capabilities.
- `POL-R12` A token's accessor (not its ID) is the stable handle for lookup, renewal and revocation APIs so the secret token value is never re-exposed.

**Stories:**
- `POL-UC01` [P1] Operator writes a policy granting read on a KV path (POL-R01, POL-R02, POL-R04)
  - Given a policy 'path "secret/data/*" { capabilities = ["read"] }', when a token with that policy reads secret/data/foo, then access is granted; write is denied
- `POL-UC02` [P1] Deny rule overrides grants (POL-R03)
  - Given one policy granting read on secret/* and another denying secret/prod, when reading secret/prod, then access is denied
- `POL-UC03` [P2] Operator inspects effective capabilities of a token (POL-R10, POL-R09)
  - Given a token with multiple policies, when sys/capabilities-self is called, then the resolved per-path capabilities reflect the union minus denies

## auth-tokens (AUT) - Auth methods and the token store: login ceremonies issuing tokens, token creation/lookup/use-count, revocation trees, roles and token types.
- **TokenEntry**: id, accessor, parent, policies, inlinePolicy, ttl, explicitMaxTTL, numUses, period, boundCIDRs, role, cubbyholeID
- **Auth**: clientToken, policies, metadata, leaseDuration, renewable
- **TokenRole**: name, allowed policies, TTL bounds, token type
- States TokenEntry: created -> active -> expired | revoked
- `AUT-R01` An auth method mount authenticates client credentials at its login path and returns an Auth containing a newly created token (or lease), the token's policies, TTLs and metadata.
- `AUT-R02` A created token records its policies, inline policy, parent token, role, TTL, explicit max TTL, num_uses, bound CIDRs and a cubbyhole ID; the raw token value is returned once and never stored.
- `AUT-R03` Token IDs are stored salted (HMAC with the barrier salt); lookup by ID requires the salt so raw IDs cannot be enumerated from storage.
- `AUT-R04` Each token use increments num_uses; a token configured with num_uses is revoked automatically when its count is exhausted, and -1 marks the final in-flight use.
- `AUT-R05` Revoking a token revokes its entire child tree (descendant tokens and their leases) unless the orphan path is used, which detaches children from the parent.
- `AUT-R06` Token roles constrain token creation: allowed policies, TTL bounds, token type and CIDR bindings are enforced; creating against a role requires the role's allowed parameters to match.
- `AUT-R07` Batch tokens are single-use tokens that mint child tokens and cannot themselves be renewed; they are marked by token type and revoked after use.
- `AUT-R08` Periodic tokens carry a period and are automatically renewed by the expiration manager until revoked; their TTL is capped by the mount's max lease TTL.
- `AUT-R09` Orphan tokens have no parent and are not revoked when their creating token is revoked; they must be managed explicitly by accessor.
- `AUT-R10` Renewing a token extends its TTL up to explicit_max_ttl; the response returns the new TTL and the token remains renewable only if created renewable.
- `AUT-R11` Lookup-by-accessor returns token metadata without exposing the token ID value; accessor-based renewal and revocation require the accessor plus the token's own authorization.
- `AUT-R12` A token's cubbyhole provides per-token private storage at cubbyhole/ paths, isolated by cubbyholeID and readable only with the token's own capabilities.

**Stories:**
- `AUT-UC01` [P1] Client logs in via an auth method and receives a token (AUT-R01, AUT-R02)
  - Given valid credentials at auth/userpass/login, when login succeeds, then an Auth with client_token, policies, lease_duration and renewable flag is returned
- `AUT-UC02` [P1] Operator revokes a compromised token and its children (AUT-R05)
  - Given a token with child tokens and leases, when revoke-tree is invoked, then the token, descendants and their leases are all revoked
- `AUT-UC03` [P2] Operator mints a constrained token via a role (AUT-R06, AUT-R02)
  - Given a token role allowing only policy app-read with max TTL 1h, when a token is created against it requesting other policies, then creation is rejected
- `AUT-UC04` [P3] Client stores a private value in its cubbyhole (AUT-R12)
  - Given a token, when it writes cubbyhole/secret, then only that token can read it back; another token sees nothing

## leases (LSE) - Lease lifecycle managed by the expiration manager: lease entries, renewal with TTL bounds, revocation (single, prefix, force, by token) and periodic renewal.
- **LeaseEntry**: leaseID, clientToken, path, secret, auth, issueTime, expireTime, lastRenewalTime, loginRole
- **ExpirationManager**: leases, revocation jobs, restore state
- States LeaseEntry: active -> renewed -> expired | revoked | irrevocable
- `LSE-R01` Every secret-issuing response carries a lease ID; the expiration manager stores a LeaseEntry recording the client token, path, secret/auth payload and issue/expiry times.
- `LSE-R02` Renewing a lease asks the issuing backend to extend the secret; the resulting TTL is clamped by the request increment, the secret's own TTL/max TTL and the mount's lease bounds, and the lease's expiry is updated.
- `LSE-R03` Tokens cannot be renewed through the lease-renew endpoint; only secret leases are renewable, and a lease with no secret is rejected.
- `LSE-R04` A lease cannot be renewed across namespaces; the lease's stored namespace must match the request namespace.
- `LSE-R05` Revoking a lease invokes the backend's revoke function for the lease path, then removes the entry; batch-token-associated leases are constrained by the batch token's lifetime.
- `LSE-R06` Revoking by token revokes every lease and child token associated with that token, used when a token is revoked or expires.
- `LSE-R07` Revoke-prefix removes all leases under a path prefix; force-revoke removes lease entries even when backend revocation fails, marking them for manual cleanup.
- `LSE-R08` A lease whose revocation repeatedly fails is marked irrevocable (RevokeErr set); it stops automatic retry and requires force revocation or manual removal.
- `LSE-R09` Periodic tokens are automatically renewed by the expiration manager at each period until revoked; non-periodic leases expire at their TTL and trigger revocation jobs.
- `LSE-R10` Lease restoration after restart reloads persisted lease entries and schedules their expiry/revocation jobs; in-memory lease state is rebuilt from storage.
- `LSE-R11` Tidy operations expire leases past their expiry, revoke them, and reclaim storage; lease count metrics reflect active leases per mount.
- `LSE-R12` Lease events (issue, renew, revoke, expiry) are emitted to the activity log with operation outcomes for observability.

**Stories:**
- `LSE-UC01` [P1] Client renews a database credential lease (LSE-R02, LSE-R03)
  - Given an active secret lease, when sys/leases/renew is called with an increment, then the backend extends the credential and the response carries the new lease ID and TTL
- `LSE-UC02` [P1] Operator revokes all leases under a mount path (LSE-R07)
  - Given leases under pki/issue/web, when revoke-prefix is called on that prefix, then all matching lease entries are revoked and removed
- `LSE-UC03` [P2] Periodic token keeps itself alive (LSE-R09)
  - Given a periodic token, when each period elapses, then the expiration manager renews it automatically until explicit revocation

## pki (PKI) - PKI secrets engine: CA hierarchy management, certificate roles, issue/sign with role constraints, revocation, CRLs, tidy and certificate storage.
- **RoleEntry**: name, allowed domains, allow subdomains, allow wildcards, key type, TTL, max TTL, key usage, ext key usage, generate lease
- **IssuerEntry**: name, issuer type, key, certificate chain, revocation tier
- **CertificateEntry**: serial, certificate, private key optional, metadata
- States IssuerEntry: self-signed root | generated intermediate | imported -> active -> revoked
- States CertificateEntry: issued -> stored -> revoked | expired | tidied
- `PKI-R01` A PKI mount manages issuers (root CAs, intermediates, imported CAs) each with its own key and certificate chain; issuance selects the issuer from the path or the role's configured issuer.
- `PKI-R02` Roles define issuance policy: allowed domains, allow_subdomains, allow_glob_domains, allow_wildcards, key types, TTL/max TTL, key usage, ext key usage, not-before duration and CN/SAN sourcing from CSR or request.
- `PKI-R03` issue/:role generates a new private key and certificate (or CSR internally) constrained by the role; sign/:role signs a caller-supplied CSR under the same role constraints; key_type 'any' is forbidden for issue.
- `PKI-R04` Requested TTL is clamped between the role's TTL and max TTL and the mount's lease TTL bounds; not_before_duration delays validity start.
- `PKI-R05` Certificates are stored by serial number with their PEM bundle and optional metadata unless the role sets no_store (and no_store_metadata controls metadata persistence).
- `PKI-R06` Revoke accepts a serial number or PEM certificate, marks the certificate revoked, updates the CRL and enqueues revocation propagation; revoking an unknown serial is an error.
- `PKI-R07` CRLs are rebuilt from the revocation store per configured expiry and URLs (crl_distribution_points, issuing_certificates, ocsp_servers); manual resign is available.
- `PKI-R08` Tidy removes expired certificates and revoked certificates older than the safety buffer (per-issuer safety buffers supported); it runs asynchronously with status/cancel endpoints and requires positive safety buffers.
- `PKI-R09` Issuer revocation cascades: revoking an issuer revokes its certificate and can enforce revocation of the whole issuer subtree depending on revocation tier.
- `PKI-R10` Certificate fetch endpoints (cert/<serial>, ca, ca_chain) return stored PEMs; ca returns the issuing CA certificate of the mount or named issuer.
- `PKI-R11` OIDC-style metadata endpoints expose issuer URLs configured via /config/urls; the mount's AIA/CRL distribution points are generated from those URLs.
- `PKI-R12` Certificate issuance can optionally generate a lease (generate_lease on the role) so the cert is revoked automatically when the lease expires.

**Stories:**
- `PKI-UC01` [P1] Client requests a certificate for an allowed domain (PKI-R02, PKI-R03, PKI-R04)
  - Given role web allowing example.com, when issue/web is called with common_name app.example.com and ttl 720h, then a signed cert within the role bounds is returned
  - Given common_name evil.com, when issue/web is called, then issuance fails
- `PKI-UC02` [P1] Operator revokes a compromised certificate (PKI-R06, PKI-R07)
  - Given an issued cert serial, when revoke is called, then the cert is marked revoked and appears on the next CRL
- `PKI-UC03` [P2] Operator generates an intermediate signed by the root (PKI-R01, PKI-R03)
  - Given a root issuer, when generate-intermediate is called with a CSR, then a signed intermediate issuer is created under the root

## audit (AUD) - Audit device subsystem: enabling file/socket/syslog backends, request/response log entries, HMAC salting, header filtering and entry filtering.
- **AuditBackend**: type, path, options, salt, formatter
- **AuditEntry**: type request|response, mountPoint, path, operation, auth, request, response, error
- **EntryFormatter**: header formatter, elision rules, filter
- States AuditBackend: disabled -> enabled -> disabled
- States AuditEntry: created -> formatted -> written to sinks
- `AUD-R01` Audit devices are enabled at audit_type/ paths with a type (file, socket, syslog) and options; enabling validates the destination (e.g. file path writability) before activation.
- `AUD-R02` Every logical request produces a request audit entry and every response a response entry, each carrying type, timestamp, mount point/type, namespace, operation, path, auth context, request data and response data or error.
- `AUD-R03` The audit broker writes each entry to all enabled devices; an entry is considered delivered when at least one device succeeds, and delivery failures are surfaced as errors for sensitive operations.
- `AUD-R04` Sensitive fields (tokens, keys, passwords) are HMAC'd with a per-device persisted salt before writing; accessor values may be HMAC'd while raw IDs are elided per configuration.
- `AUD-R05` List-operation responses have their data elided by default to avoid dumping secret inventories into audit logs; non-HMAC request/response keys are configurable per mount.
- `AUD-R06` Request headers pass through a header formatter that HMACs configured sensitive headers (e.g. Authorization, Cookie) and drops others per policy.
- `AUD-R07` Audit filters accept boolean expressions over mount_point, mount_type, namespace, operation and path; only matching entries are written, and the filter is validated at configuration time.
- `AUD-R08` Audit device options are validated on write: file paths must be writable local destinations, socket/syslog addresses must parse, and prefix options constrain log content.
- `AUD-R09` Disabling an audit device stops new entries from being routed to it; in-flight entries complete or fail independently per device.
- `AUD-R10` Audit entries support configurable formatters (JSON, CLF) and a non-persistent salt mode for environments where per-device salt persistence is undesirable.
- `AUD-R11` The auth block of an entry records the token accessor (HMAC'd), policies, display name and entity alias without exposing the raw token.

**Stories:**
- `AUD-UC01` [P1] Operator enables file audit logging (AUD-R01, AUD-R02, AUD-R04)
  - Given a writable file path, when audit_type/file is enabled, then every request/response is appended as a formatted entry with sensitive fields HMAC'd
- `AUD-UC02` [P2] Operator filters audit to a single mount (AUD-R07)
  - Given filter 'mount_point == "pki/"', when entries are produced, then only pki mount entries reach the device
- `AUD-UC03` [P2] Sensitive request fails when no audit sink accepts it (AUD-R03)
  - Given all audit devices failing, when a request is processed, then the audit error is surfaced according to sensitivity policy

## Non-functional
- `NF01` Every request and response passing through an enabled audit device is logged; if no audit device succeeds, sensitive requests fail closed per audit configuration.
- `NF02` Secret values and sensitive fields are HMAC'd with a per-device salt in audit entries and elided in list responses.
- `NF03` Token and lease lookups use salted IDs; raw token values are never stored or logged.
- `NF04` Lease revocation and token revocation are serialized per lease/token through locks to prevent double-processing.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream OSS behavior at commit 1dbd3f21bceca24be1b451bdc071e2d8711686a3 on main; enterprise-only features are excluded.
- `A02` Coverage is partial: core mount/ACL/token/lease/PKI/audit semantics are specified; individual engine internals are summarized at mount level.
- `A03` The sys/ internal API surface is represented by its business effects (mount, policy, token, lease operations) rather than endpoint-by-endpoint.

## Constraints
- **team**: na: upstream is maintained by HashiCorp/IBM; the catalog team maintains this spec
- **deadline**: na: ongoing catalog curation with no fixed deadline
- **budget_monthly**: na: self-hosted Go binary or cluster; only infrastructure costs apply
- **infra_allowed**: ['Go binary server or cluster with TLS listener on port 8200', 'integrated Raft storage backend or external storage (Consul, PostgreSQL, MySQL, etcd, cloud backends)', 'file, socket and syslog audit devices', 'Go plugin and external plugin mounts for secrets/auth backends']
- **infra_forbidden**: ['mandatory external control plane or SaaS dependency', 'managed secrets service as a requirement', 'Kubernetes operator as a requirement for core operation']

## Technical plan
- **language**: Go
- **api**: HTTP+JSON sys/ and secret-engine endpoints, CLI and UI as thin clients
- **storage**: pluggable physical backend; integrated Raft default, Consul/PostgreSQL/MySQL/etcd/cloud supported
- **core**: barrier-encrypted logical/physical split with mount table routing (out of scope: seal/unseal)
- **plugins**: Go plugins and external plugin processes mounted as secrets/auth backends
- **audit**: pluggable audit devices (file, socket, syslog) behind an audit broker
- `D01` Barrier-encrypted storage with pluggable physical backends, Raft integrated by default
  - because: Single-binary operability for self-hosted installs; constraints allow external storage but none is mandatory
  - rejected: Requiring an external database for every deployment
  - accepted_loss: Raft quorum operations add clustering complexity
  - revisit_when: Geo-replication or performance-standby needs outgrow the OSS feature set
- `D02` HCL ACL policy language with additive capabilities and deny-always-wins evaluation per request
  - because: POL-R01..R04 give fine-grained least privilege over arbitrary path patterns without per-resource roles
  - rejected: Static role lists or per-secret ACL entries
  - accepted_loss: Policy debugging requires the capabilities-self endpoint (POL-R10)
  - revisit_when: Policy counts or evaluation cost become a bottleneck
- `D03` Token accessor as the stable non-secret handle; token IDs stored salted
  - because: NF03 requires that raw token values are never stored or logged; AUT-R03/AUT-R11 encode the lookup model
  - rejected: Storing or returning raw token IDs for management operations
  - accepted_loss: Management APIs must use accessors, complicating token migration
  - revisit_when: A token format change makes accessor-based lookup obsolete
- `D04` Central expiration manager owns lease TTLs, renewal and revocation trees
  - because: LSE-R01..LSE-R12 require serialized issue/renew/revoke per NF04; dynamic secrets need a single revocation authority
  - rejected: Per-backend ad-hoc timers for lease expiry
  - accepted_loss: Lease state is a single point that must be persisted and restored (LSE-R10)
  - revisit_when: Horizontal scaling requires replicated expiration without a standby

## Data model
- **MountEntry**: path: string normalized, type: string plugin type, accessor: string stable, uuid: string, config: map, options: map, local: boolean, tainted: boolean, namespace: string
  - table -> MountTable (many-to-one)
  - mountEntry -> RouteEntry (one-to-many)
- **MountTable**: entries: map path->MountEntry, root: string, seal_wrap: string, audit: bool
  - entries -> MountEntry (one-to-many)
- **RouteEntry**: backend: string, prefix: string, mountEntry: fk MountEntry
  - mountEntry -> MountEntry (many-to-one)
- **Policy**: name: string, type: string acl|token, rules: HCL text, templated: boolean
  - policies -> TokenEntry (many-to-many)
  - allowed_policies -> TokenRole (many-to-many)
- **ACLPermissions**: capabilities: bitmap, allowed_parameters: list, denied_parameters: list, min_wrapping_ttl: duration, max_wrapping_ttl: duration, mfa_methods: list, control_group: string
- **Capability**: name: enum create|read|update|delete|list|sudo|deny|patch|subscribe|recover
- **TokenEntry**: id: salted string, accessor: string, parent: fk TokenEntry, policies: list Policy, inlinePolicy: string, ttl: duration, explicitMaxTTL: duration, numUses: integer, period: duration, boundCIDRs: list, role: string, cubbyholeID: string
  - parent -> TokenEntry (many-to-one)
  - policies -> Policy (many-to-many)
  - clientToken -> LeaseEntry (one-to-many)
- **Auth**: clientToken: string, policies: list, metadata: map, leaseDuration: duration, renewable: boolean
  - clientToken -> TokenEntry (one-to-one)
- **TokenRole**: name: string, allowed_policies: list Policy, ttl_bounds: range, token_type: enum
  - allowed_policies -> Policy (many-to-many)
- **LeaseEntry**: leaseID: string, clientToken: fk TokenEntry, path: string, secret: map, auth: map, issueTime: timestamp, expireTime: timestamp, lastRenewalTime: timestamp, loginRole: string
  - clientToken -> TokenEntry (many-to-one)
- **ExpirationManager**: leases: map leaseID->LeaseEntry, revocation_jobs: queue, restore_state: bool
  - leases -> LeaseEntry (one-to-many)
- **RoleEntry**: name: string, allowed_domains: list, allow_subdomains: bool, allow_wildcards: bool, key_type: enum, ttl: duration, max_ttl: duration, key_usage: list, ext_key_usage: list, generate_lease: bool
- **IssuerEntry**: name: string, issuer_type: enum, key: pem, certificate_chain: list, revocation_tier: string
- **CertificateEntry**: serial: string, certificate: pem, private_key: pem optional, metadata: map
- **AuditBackend**: type: enum file|socket|syslog, path: string, options: map, salt: bytes persisted, formatter: string
  - device -> AuditEntry (one-to-many)
- **AuditEntry**: type: request|response, mountPoint: string, path: string, operation: string, auth: map, request: map, response: map, error: string
  - device -> AuditBackend (many-to-one)
- **EntryFormatter**: header_formatter: string, elision_rules: list, filter: expression

## Contracts
- Contract `secrets_request_routing` [http] vault_clients -> secrets-engines (SEC-R01, SEC-R05, SEC-R07, SEC-R10)
  - idempotency: secret reads/writes are path-addressed; lease-bearing responses are renewed via sys/leases, not retried blindly
- Contract `mount_management` [http] vault_clients -> secrets-engines (SEC-R01, SEC-R02, SEC-R03, SEC-R04, SEC-R08)
  - idempotency: mount enable/disable/remount are idempotent on path; unmount uses tainted write-ahead per SEC-R04
- Contract `acl_evaluation` [http] secrets-engines -> policies-acl (POL-R01, POL-R03, POL-R04, POL-R06, POL-R09)
  - idempotency: capability evaluation is pure per request; no state mutated (POL-R09)
- Contract `token_lifecycle` [http] auth_methods -> auth-tokens (AUT-R01, AUT-R02, AUT-R03, AUT-R04, AUT-R05)
  - idempotency: login issues a fresh token each call; token creation honors num_uses and TTL bounds (AUT-R02, AUT-R04)
- Contract `lease_expiration` [job] leases -> secrets-engines -> auth-tokens (LSE-R01, LSE-R02, LSE-R05, LSE-R08, LSE-R09, LSE-R11)
  - idempotency: issue/renew/revoke are serialized per lease per NF04; revocation is idempotent once removed (LSE-R05, LSE-R08)
  - on_failure: repeated revocation failure marks the lease irrevocable and surfaces the error (LSE-R08)
- Contract `pki_issuance` [http] pki_clients -> pki (PKI-R02, PKI-R03, PKI-R04, PKI-R05, PKI-R06)
  - idempotency: issue/:role generates a fresh keypair+cert per call; revoke by serial is idempotent (PKI-R03, PKI-R06)
- Contract `audit_broker` [event] secrets-engines -> audit (AUD-R02, AUD-R03, AUD-R04, AUD-R07)
  - idempotency: each entry is written to all enabled devices; delivery requires at least one success (AUD-R03)
  - on_failure: sensitive requests fail closed when no audit device succeeds per NF01 (AUD-R03)

---
Gate status: OK
