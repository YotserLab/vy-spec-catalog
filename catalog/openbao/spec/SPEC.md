# Spec (generated; do not edit)

**OpenBao is a secrets management server where operators seal a barrier, mount secret and auth engines, issue policy-scoped tokens and lease credentials that expire and revoke.**  (size L)

**Users:** operator: Cluster operator performing init, unseal, seal, HA and namespace administration outside token auth; admin: Token holder with root or sudo policy managing mounts, policies, auth methods, tokens and leases; machine_client: Application authenticating through an auth method such as userpass, approle or jwt to obtain a token and leased credentials; reader: Token holder with read and list capabilities on selected paths; system: Internal expiration manager, audit broker, HA replication and barrier workers acting without an interactive user

**Scope:** KV v2 secrets engine versioning, check-and-set, soft delete, destroy and retention limits; token lifecycle, token types, auth methods userpass, approle and jwt, and login rules; ACL policy parsing, capability evaluation, deny precedence and parameter constraints; lease issue, renew, revoke, expiry sweep and batch token restrictions; barrier init, Shamir unseal shares, seal, auto-unseal, HA standby and namespaces

**Out of scope:** database, pki, ssh, transit, kubernetes, rabbitmq and totp engine internals; UI behavior, CLI command surface and plugin catalog management; audit device implementations beyond their request/response contract; enterprise-only features and cloud offering specifics; replication, performance standby and DR internals

## kv (KVS) - KV v2 secrets engine with per-key versioning, check-and-set writes, soft delete, destroy, undelete and configurable retention limits.
- **SecretKey**: path, currentVersion, maxVersions, casRequired, metadataCasRequired, deleteVersionAfter, customMetadata
- **SecretVersion**: version, data, createdTime, deletionTime, destroyed
- **MountConfig**: maxVersions, casRequired, deleteVersionAfter
- States SecretVersion: active -> deleted -> destroyed
- States SecretKey: active -> deleted
- `KVS-R01` Every write to a key creates a new version numbered from the key metadata's current version plus one; reads without a version parameter return the latest.
- `KVS-R02` Reading a specific version returns its data; versions marked deleted or destroyed answer not found while metadata still reports their state.
- `KVS-R03` A write carrying cas must match the key's current version or it fails; cas is mandatory when the mount config cas_required or the key's cas_required is set.
- `KVS-R04` max_versions on the mount or per-key metadata permanently deletes the oldest versions once the count is exceeded, evaluated on each write.
- `KVS-R05` delete marks the current version with a deletion time (soft delete); undelete clears it while the version remains within the delete_version_after window.
- `KVS-R06` destroy permanently removes one or more versions' data; destroyed versions can never be read, undeleted or written again.
- `KVS-R07` delete_version_after on the mount or key automatically destroys versions older than the configured duration; a key-level value cannot exceed the mount's.
- `KVS-R08` metadata_cas_required forces a cas token match when writing key metadata such as max_versions, custom_metadata or delete_version_after.
- `KVS-R09` custom_metadata accepts an arbitrary string map stored on the key metadata and returned on metadata reads.
- `KVS-R10` Listing supports subkeys so clients can enumerate the tree under a path.

**Stories:**
- `KVS-UC01` [P1] Client rotates a secret with optimistic concurrency (KVS-R01, KVS-R03, KVS-R05)
  - Given key api at version 3, when a write supplies cas 3, then version 4 is created
  - Given the key moved to version 4 meanwhile, when the same write arrives, then it fails the cas check
  - Given a deleted current version, when undelete is called inside the window, then it becomes readable again
- `KVS-UC02` [P1] Operator bounds storage with retention limits (KVS-R04, KVS-R06, KVS-R07, KVS-R08)
  - Given max_versions 5, when a sixth version is written, then the oldest version is permanently deleted
  - Given delete_version_after set, when a version ages past it, then it is destroyed and unreadable
  - Given metadata_cas_required, when metadata is patched without the current cas, then it fails
- `KVS-UC03` [P2] Client inspects version history and metadata (KVS-R02, KVS-R09, KVS-R10)
  - Given versions 1 to 4, when version 2 is requested, then its stored data is returned
  - Given a destroyed version, when it is read, then not found is returned
  - Given custom metadata saved, when metadata is read, then the map is returned

## auth (AUT) - Token lifecycle and auth methods userpass, approle and jwt issuing policy-scoped, TTL-bound tokens with renewable, batch, service and orphan types.
- **Token**: id, policies, ttl, maxTtl, explicitMaxTtl, period, renewable, numUses, type, orphan, displayName, meta, boundCidrs
- **AuthMount**: path, type, defaultLeaseTtl, maxLeaseTtl
- **AppRole**: roleName, bindSecretId, secretIdTtl, secretIdNumUses, secretIdBoundCidrs, tokenPolicies, tokenTtl, tokenMaxTtl, tokenNumUses, tokenPeriod, tokenType
- **SecretId**: accessor, numUses, ttl, cidrList, expirationTime
- States Token: active -> expired -> revoked
- States SecretId: active -> consumed | expired | revoked
- `AUT-R01` Every successful login through an auth method returns a token carrying resolved policies, a TTL, a renewable flag and an optional lease.
- `AUT-R02` Token TTL is bounded by the mount's max lease TTL and the system default and maximum; explicit_max_ttl caps the total lifetime across renewals.
- `AUT-R03` Token types are service (default, revocable), batch (non-revocable, non-renewable, encrypted at rest, cannot register leases) and orphan (no parent link).
- `AUT-R04` A root policy token can only be created by a root parent token, and batch tokens can never carry the root policy.
- `AUT-R05` num_uses decrements on each token use; when it reaches zero the token is scheduled for revocation, and a role's token_num_uses caps any child token's limit.
- `AUT-R06` userpass login bcrypt-verifies the password and returns the same error for unknown user or wrong password; each user carries its own policies, TTL and bound CIDRs.
- `AUT-R07` approle login requires role_id, plus secret_id when bind_secret_id is set; each secret_id has its own TTL, usage limit and bound CIDR list.
- `AUT-R08` A secret_id's CIDR list must be a subset of the role's secret_id_bound_cidrs and login from outside those CIDRs is refused.
- `AUT-R09` When a secret_id's last allowed use succeeds its entry is deleted, so concurrent replays of the same credential fail.
- `AUT-R10` Tokens include the default policy unless no_default_policy is set; token_period yields a non-expiring token that must be renewed periodically.
- `AUT-R11` display_name and meta are stored on the token for audit and are returned by token lookup.
- `AUT-R12` Creating an orphan token (no parent) requires sudo privileges; role-based orphans come from the role's orphan flag.

**Stories:**
- `AUT-UC01` [P1] Application obtains a short-lived token via approle (AUT-R01, AUT-R07, AUT-R08, AUT-R09)
  - Given a role with bind_secret_id, when login presents role_id and a valid secret_id, then a token with the role's policies is issued
  - Given the secret_id has one use left, when login succeeds, then the secret_id entry is deleted
  - Given login from an unbound CIDR, when the request arrives, then it is refused
- `AUT-UC02` [P1] Admin issues constrained service tokens (AUT-R02, AUT-R04, AUT-R05, AUT-R10)
  - Given explicit_max_ttl set, when renewals exceed it, then the token cannot renew further
  - Given a non-root parent, when a root-policy token is requested, then it is refused
  - Given num_uses 1, when the token is used once, then it is revoked
- `AUT-UC03` [P2] User logs in with username and password (AUT-R06)
  - Given a valid user entry, when login presents the right password, then a token with the user's policies is issued
  - Given a wrong password or unknown user, when login is attempted, then the same invalid credentials error is returned

## acl (ACL) - ACL policy model with path capabilities, most-specific-match precedence, explicit deny, parameter constraints and login-time templating.
- **Policy**: name, rules, type, paths
- **PathRule**: path, capabilities, deniedParameters, requiredParameters, mfaMethods, paginationLimit, responseKeysFilterPath
- `ACL-R01` A policy maps path patterns to capabilities create, read, update, delete, list, patch, sudo and deny, plus optional parameter and MFA constraints.
- `ACL-R02` When several path rules match, the most specific rule wins; ties break toward the longest literal prefix and fewer wildcards.
- `ACL-R03` An explicit deny capability in any attached policy denies the operation and cannot be overridden by allow rules from other policies.
- `ACL-R04` A token holding the root capability bypasses all path capability checks.
- `ACL-R05` Capabilities are evaluated per request against path and operation in core before dispatch to the mount; list operations may fall back to read semantics.
- `ACL-R06` A token's effective ACL is the union of every attached policy's rules, resolved at token creation or through its auth role.
- `ACL-R07` denied_parameters and required_parameters constrain request data per path, and pagination_limit caps list response sizes for callers unaware of pagination.
- `ACL-R08` Policy rules may template identity entity or group attributes at login so paths can reference caller attributes.
- `ACL-R09` Response keys can be filtered through response_keys_filter_path so sensitive fields are hidden from clients lacking broader rights.

**Stories:**
- `ACL-UC01` [P1] Admin scopes a token to one mount with limited capabilities (ACL-R01, ACL-R05, ACL-R06)
  - Given a policy allowing read on secret/data/app, when the token lists other mounts, then it is denied
  - Given the same token, when it writes to secret/data/app, then update capability is required
- `ACL-UC02` [P1] Deny rule overrides broad allows (ACL-R02, ACL-R03, ACL-R04)
  - Given one policy allows secret/* and another denies secret/prod, when the token reads secret/prod/db, then the most specific deny wins
  - Given a root token, when any path is requested, then the check passes regardless of policies
- `ACL-UC03` [P2] Policy uses caller attributes via templating (ACL-R08, ACL-R07)
  - Given a policy path containing an identity attribute placeholder, when a token logs in, then the rule resolves against that caller's attributes
  - Given required_parameters on a path, when a request omits them, then it is denied

## leases (LSE) - Lease lifecycle for credentials issued by secret engines, with TTL, renewable flag, explicit max, async revocation jobs and batch token restrictions.
- **Lease**: leaseId, path, ttl, expireTime, renewable, explicitMaxTtl, clientToken, auth, revokePending
- States Lease: active -> expired -> revoked | irrevocable
- `LSE-R01` A secret-issuing response carries lease_id, lease_duration and renewable; core registers the lease in the expiration manager keyed by lease id.
- `LSE-R02` Renew extends the lease by the requested increment up to explicit_max_ttl; leases marked non-renewable refuse renewal.
- `LSE-R03` Revocation is asynchronous, a revocation job calls the backend's revoke path then removes the lease; failures retry and can mark the lease irrevocable.
- `LSE-R04` Clients authenticated by batch tokens cannot have leases registered, renewed or revoked through the lease endpoints.
- `LSE-R05` The expiration manager sweeps expired leases and triggers revocation; expired leases are not renewable.
- `LSE-R06` Revoking a token revokes every lease and child token in its tree, except orphan tokens which have no parent linkage.
- `LSE-R07` Lease lookup by client token is maintained as a secondary index, except for orphan batch tokens which are excluded.
- `LSE-R08` Leases whose stored token is empty or invalid are revoked during cleanup sweeps.

**Stories:**
- `LSE-UC01` [P1] Client renews a database credential lease before expiry (LSE-R01, LSE-R02, LSE-R05)
  - Given an active renewable lease, when renew is called within explicit max, then its expiry extends
  - Given a non-renewable lease, when renew is attempted, then it fails
  - Given the lease expired, when renew is attempted, then it fails as expired
- `LSE-UC02` [P1] Admin revokes a token and its leased credentials (LSE-R03, LSE-R06, LSE-R04)
  - Given a token with leases and children, when it is revoked, then all leases and child tokens are revoked
  - Given a batch-token client, when lease registration is attempted, then it is refused
  - Given a revocation backend failure, when the job retries, then the lease is retried before being marked irrevocable
- `LSE-UC03` [P2] Orphan lease survives parent-less revocation semantics (LSE-R06, LSE-R07)
  - Given an orphan token lease, when the lookup index is consulted, then orphan batch tokens are excluded

## operator (OPS) - Cluster operator lifecycle covering init with Shamir unseal shares, seal and unseal, auto-unseal, recovery keys, HA active/standby and the single root namespace of OSS.
- **Barrier**: sealed, keyring, sealConfig
- **SealConfig**: secretShares, secretThreshold, pgpKeys, recoveryShares, recoveryThreshold
- **UnsealKey**: share, pgpEncrypted
- **Namespace**: id, path, sealed
- States Barrier: sealed -> unsealed -> sealed
- States Namespace: active -> sealed -> active
- `OPS-R01` Init generates a random root key and splits it into secret_shares Shamir shares requiring secret_threshold to reconstruct; shares may be PGP-encrypted.
- `OPS-R02` While sealed every barrier storage operation fails; providing threshold unseal keys reconstructs the root key and opens the barrier.
- `OPS-R03` Seal drops the in-memory primary key and rejects all operations until unsealed again; auto-unseal uses stored or external KMS keys instead of manual shares.
- `OPS-R04` Recovery key shares allow seal migration and root token generation recovery without exposing the barrier unseal keys.
- `OPS-R05` HA deployments run one active core and standby cores that forward client requests; the active core alone runs expiration and revocation jobs.
- `OPS-R06` OSS OpenBao exposes only the root namespace; mounts, policies, tokens and leases all live under it.
- `OPS-R07` Audit devices of type file, socket, http or syslog record each request and response in configured format; enabling an audit device requires sudo.

**Stories:**
- `OPS-UC01` [P1] Operator initializes and unseals a fresh cluster (OPS-R01, OPS-R02, OPS-R03)
  - Given init with 5 shares and threshold 3, when 3 distinct shares are submitted, then the barrier unseals
  - Given only 2 shares, when unseal is attempted, then the barrier stays sealed
  - Given an unsealed cluster, when seal is called, then all storage operations fail until unsealed
- `OPS-UC02` [P2] Operator enables audit logging (OPS-R07)
  - Given a sudo token, when a file audit device is enabled, then requests and responses are written in the configured format

## Non-functional
- `NF01` All persisted data is encrypted by the security barrier; a sealed barrier rejects every storage operation.
- `NF02` Authorization is evaluated in core before dispatch to any mount, on every request.
- `NF03` Lease revocation is asynchronous and retried, never blocking the API caller.
- `NF04` Token and policy state is stored in the barrier and replicated through the HA active/standby model.
- `NF05` Unseal requires a configurable Shamir threshold of key shares, never a single stored master key.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream main at commit 46655ee; coverage is partial and centered on the KV engine, auth and tokens, ACL, leases and operator seal lifecycle.
- `A02` Actor names collapse root, sudo and policy-derived capabilities into admin, reader and machine_client families.
- `A03` Enterprise and cloud-only code paths are excluded; OSS namespace support is a single root namespace.

## Constraints
- **team**: OpenBao community (MPL-2.0; community fork of Vault)
- **deadline**: na: ongoing secrets management server
- **budget_monthly**: na: self-hosted; optional external KMS for auto-unseal
- **infra_allowed**: ['integrated Raft storage for single-node and HA clusters', 'external storage backends (Consul, etcd, PostgreSQL, MySQL, S3-compatible, Azure Blob, GCS, DynamoDB)', 'auto-unseal via cloud KMS or PKCS#11 HSM', 'audit devices file, socket, HTTP or syslog']
- **infra_forbidden**: ['mandatory external database when Raft storage is configured', 'mandatory container orchestration']

## Technical plan
- **language**: Go
- **framework**: OpenBao server forked from Vault architecture: core, barrier, mounts, expiration manager
- **backend**: single Go binary exposing HTTP API with integrated storage or pluggable physical backends
- **storage**: integrated Raft for HA clusters; external backends Consul, etcd, PostgreSQL, MySQL, S3, Azure Blob, GCS, DynamoDB via physical layer
- **security**: security barrier encrypts all persisted data; Shamir unseal shares or auto-unseal via external KMS/PKCS#11
- **high_availability**: active/standby cores; standbys forward requests, active core runs expiration and revocation jobs
- **audit**: audit devices file, socket, HTTP or syslog recording each request and response
- **ui**: built-in web UI served by the binary
- `D01` All persisted data is encrypted by the security barrier and a sealed barrier rejects every storage operation
  - because: NF01 makes confidentiality independent of mount choice; seal drops the in-memory key (OPS-R03)
  - rejected: per-mount or application-level encryption only
  - accepted_loss: every read/write pays barrier encrypt/decrypt cost
  - revisit_when: hardware crypto offload makes barrier cost negligible
- `D02` Unseal uses Shamir threshold shares, with auto-unseal via stored or external KMS keys as an alternative
  - because: NF05 forbids a single stored master key; constraints infra_allowed permits cloud KMS and PKCS#11
  - rejected: a single unseal key file
  - accepted_loss: operators must safeguard shares or integrate a KMS
  - revisit_when: a deployment class cannot meet the threshold ceremony
- `D03` Secret leases register in an expiration manager; revocation is an asynchronous retried job
  - because: NF03 forbids blocking API callers on backend revocation; LSE-R03/R05 define sweep semantics
  - rejected: synchronous revoke inside the request path
  - accepted_loss: revocation lag until the job runs
  - revisit_when: compliance requires synchronous revocation guarantees
- `D04` Integrated Raft storage is the default HA backend alongside pluggable external backends
  - because: constraints infra_allowed lists Raft; self-contained HA avoids mandating Consul/etcd for small clusters
  - rejected: requiring an external consensus store for all deployments
  - accepted_loss: Raft snapshots and restore need operational care
  - revisit_when: cluster size outgrows Raft's practical limits
- `D05` ACL evaluation happens in core before dispatch to any mount on every request
  - because: NF02 centralizes authorization; ACL-R05 evaluates path+operation per request
  - rejected: delegating authz to each secrets engine
  - accepted_loss: every request pays policy evaluation
  - revisit_when: policy count makes evaluation a measured hot path

## Data model
- **SecretKey**: path, currentVersion, maxVersions, casRequired, metadataCasRequired, deleteVersionAfter, customMetadata
- **SecretVersion**: version, data, createdTime, deletionTime, destroyed
- **MountConfig**: maxVersions, casRequired, deleteVersionAfter
- **Token**: id, policies, ttl, maxTtl, explicitMaxTtl, period, renewable, numUses, type, orphan, displayName, meta, boundCidrs
  - clientToken -> Lease (one-to-many)
- **AuthMount**: path, type, defaultLeaseTtl, maxLeaseTtl
- **AppRole**: roleName, bindSecretId, secretIdTtl, secretIdNumUses, secretIdBoundCidrs, tokenPolicies, tokenTtl, tokenMaxTtl, tokenNumUses, tokenPeriod, tokenType
- **SecretId**: accessor, numUses, ttl, cidrList, expirationTime
- **Policy**: name, rules, type, paths
- **PathRule**: path, capabilities, deniedParameters, requiredParameters, mfaMethods, paginationLimit, responseKeysFilterPath
- **Lease**: leaseId, path, ttl, expireTime, renewable, explicitMaxTtl, clientToken, auth, revokePending
  - clientToken -> Token (many-to-one)
- **Barrier**: sealed, keyring, sealConfig
- **SealConfig**: secretShares, secretThreshold, pgpKeys, recoveryShares, recoveryThreshold
- **UnsealKey**: share, pgpEncrypted
- **Namespace**: id, path, sealed

## Contracts
- Contract `kv-read-write` [http] Client applications -> kv -> acl (KVS-R01, KVS-R03, KVS-R10, ACL-R05)
  - idempotency: check-and-set via cas token makes conditional writes idempotent; versioned reads are deterministic
  - on_failure: na: synchronous http
- Contract `token-login` [http] Client applications -> auth -> acl (AUT-R01, AUT-R06, AUT-R07, AUT-R09)
  - idempotency: each login issues a fresh token; num_uses and TTL bound reuse
  - on_failure: failed logins return the same error for unknown user or bad credential
- Contract `lease-lifecycle` [job] leases -> kv -> auth (LSE-R01, LSE-R03, LSE-R05, LSE-R06)
  - idempotency: lease ids key the expiration manager; renew extends up to explicit_max_ttl
  - on_failure: revocation job retries backend revoke; failures can mark the lease irrevocable
- Contract `audit-recording` [event] operator -> Audit endpoints (OPS-R07)
  - idempotency: each request/response pair is logged once in configured format
  - on_failure: audit device failure policy applies per device (blocking or non-blocking)
- Contract `ha-forwarding` [http] operator -> Client applications (OPS-R05)
  - idempotency: standby cores forward client requests to the active core transparently
  - on_failure: active core failover promotes a standby; in-flight requests retry

---
Gate status: OK
