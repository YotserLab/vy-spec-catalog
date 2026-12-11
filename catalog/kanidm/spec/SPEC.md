# Spec (generated; do not edit)

**Self-hosted identity server storing accounts, groups and credentials, issuing OAuth2/OIDC, LDAP and Kerberos identities.**  (size L)

**Users:** person: Human who owns an account, authenticates and manages credentials and sessions; service_account: Machine identity (OAuth2 client, linked service) that consumes tokens or authenticates on behalf of flows; anonymous_session: Unauthenticated pre-login session that is not yet bound to an account

**Scope:** person account lifecycle, validity windows, disable and recovery semantics; group membership, nested groups, cycles and referential integrity; credential types, softlock policies, TOTP, backup codes, passkeys and reauthentication; authentication sessions, auth state machine and user auth tokens; OAuth2/OIDC provider: authorize, consent, PKCE, grants, device flow, userinfo, discovery and token management

**Out of scope:** LDAP and Kerberos wire protocol details and Unix credential integration; SCIM provisioning protocol endpoints; RADIUS and SMS/identity-verification channel implementations; CLI tooling, Unix integration scripts and demo tooling; storage engine internals, replication and database schema details

## accounts (ACC) - Person accounts as directory entries with a validity window, anonymous pre-auth accounts, sync accounts and password management.
- **Person**: uuid, name, spn, displayname, mail, accountvalidfrom, accountexpire, recycled_ts
- **Credential**: uuid, type, password, totp, webauthn, backup_codes, primary
- **SessionToken**: uuid, target, issued, expires, purpose
- **AppPassword**: uuid, name, secret, expiry
- States Person: active -> expired | recycled -> purged
- States Credential: active -> locked | deleted -> recycled -> purged
- States SessionToken: issued -> expired | revoked -> recycled -> purged
- `ACC-R01` Every account is a directory entry addressed by UUID and a unique name enforced by server plugins during write transactions.
- `ACC-R02` An account is usable only inside its valid window defined by accountValidFrom and accountExpire; authentication outside the window is denied.
- `ACC-R03` Disabling an account clears accountValidFrom and sets accountExpire to the current time, ending validity immediately.
- `ACC-R04` Anonymous accounts are a protected object type that cannot be converted into real accounts through write operations.
- `ACC-R05` Anonymous sessions are not persisted as session records; only their expiry time bounds their validity.
- `ACC-R06` New cleartext passwords must respect the configured minimum and maximum length bounds plus a badlist check.
- `ACC-R07` New cleartext passwords must additionally pass an entropy score threshold evaluated with the account's related identity inputs as context.
- `ACC-R08` Password changes generate a fresh hashed credential and update the primary credential pointer atomically inside one write transaction.
- `ACC-R09` Admin-initiated account password regeneration returns the new cleartext password once to the operator.
- `ACC-R10` Accounts synced from external sources currently cannot receive credential updates through normal flows.
- `ACC-R11` Deleting an entry moves it to tombstone then to recycle-bin state; recycled entries retain attributes but are excluded from live membership resolution.
- `ACC-R12` Every account may hold at most one primary credential used as the default for authentication until another is promoted.

**Stories:**
- `ACC-UC01` [P1] Person sets and rotates their password (ACC-R06, ACC-R07, ACC-R08, ACC-R12)
  - Given a valid account, when a password longer than the maximum is submitted, then the change is rejected with a quality error
  - Given a weak password failing the entropy threshold, when it is submitted, then the change is rejected
  - Given a new password passes all checks, when it is applied, then the primary credential points to the new credential
- `ACC-UC02` [P1] Operator disables a compromised account (ACC-R03, ACC-R02)
  - Given an active account, when disable is invoked, then accountExpire becomes now and authentication is denied
  - Given a disabled account, when the user tries to authenticate, then the attempt fails on the validity window check
- `ACC-UC03` [P2] Admin resets a forgotten password and receives cleartext once (ACC-R09)
  - Given an admin session with sufficient privilege, when a password regeneration is requested, then a new cleartext password is returned once
- `ACC-UC04` [P2] Account deletion moves the entry through tombstone to recycle bin (ACC-R11)
  - Given a live account, when it is deleted, then it first becomes a tombstone and later a recycled entry
  - Given a recycled account, when it is revived inside the recycle window, then it becomes live again

## groups (GRP) - Group membership model with direct and indirect memberof relations, nesting, cycles and referential cleanup.
- **Group**: uuid, name, spn, member, memberof, directmemberof, description
- **MemberEntry**: uuid, name, class, memberof, directmemberof
- States Group: active -> deleted -> recycled -> purged
- States MemberEntry: active -> deleted -> recycled -> purged
- `GRP-R01` Group members are stored as member references on the group entry pointing to member entry UUIDs.
- `GRP-R02` directmemberof is the computed reverse relation listing only groups the entry directly belongs to.
- `GRP-R03` memberof is the transitive closure of directmemberof plus the memberof of every ancestor group.
- `GRP-R04` Group nesting is unrestricted, including cycles; an entry inside a cyclic group transitively becomes a memberof of itself.
- `GRP-R05` Referenced entry deletions are cleaned up by referential integrity before membership is recomputed so dangling member references cannot survive.
- `GRP-R06` Membership recomputation runs after referential integrity inside the same write transaction so no stale group reference can leak into another entry.
- `GRP-R07` When an entry becomes recycled or tombstoned, its direct memberof data is preserved under recycled-memberof attributes for later revival.
- `GRP-R08` Membership and memberof attributes are only meaningful on entries that are MO-capable, meaning they carry the required class or auxiliary class.
- `GRP-R09` Dynamic groups can be declared through filter expressions so membership is computed instead of stored.
- `GRP-R10` Groups may carry a service principal name used by protocols that need a group token rather than a person identity.

**Stories:**
- `GRP-UC01` [P1] Nested group membership propagates to ancestors (GRP-R02, GRP-R03, GRP-R08)
  - Given entry C is a direct member of group B and B is a member of A, when membership is computed, then C is memberof both A and B but directmemberof only B
  - Given an entry that is not MO-capable, when group relations are recomputed, then it carries no memberof attributes
- `GRP-UC02` [P1] Cyclic group nesting is handled deterministically (GRP-R04)
  - Given A member of B, B member of C and C member of A, when membership is computed, then every entry is memberof all three groups including itself
- `GRP-UC03` [P2] Deleting a member cleans its group references consistently (GRP-R05, GRP-R06, GRP-R07)
  - Given a member entry is deleted, when the write transaction commits, then no other entry retains a dangling reference to it
  - Given a deleted entry that is revived inside the recycle window, when revival runs, then its prior direct membership is restored
- `GRP-UC04` [P2] Dynamic group membership follows a filter (GRP-R09)
  - Given a dynamic group with a filter matching some entries, when entries are created or modified, then matching entries appear as members without manual assignment

## credentials (CRE) - Credential types and factors, progressive softlock policies, TOTP and backup codes, passkeys and step-up reauthentication.
- **Credential**: uuid, type, password, totp_map, webauthn_map, backup_codes, timestamp
- **SoftLockState**: count, unlock_at, reset_at, policy
- **ReauthSession**: uuid, target, mechs, expires
- **AppPassword**: uuid, name, secret, expiry
- States Credential: active -> locked -> unlocked | deleted -> recycled -> purged
- States SoftLockState: init -> locked -> unlocked
- States ReauthSession: issued -> consumed | expired -> deleted
- `CRE-R01` An account credential is atomic: all factors attached to it must succeed, and a factor from another credential never satisfies it.
- `CRE-R02` Credential types are password, generated password, password-with-MFA (TOTP plus security keys plus optional backup codes) and passkey-only.
- `CRE-R03` Password softlock applies progressive unlock delays per failure count tier with a daily reset window.
- `CRE-R04` TOTP softlock locks the credential until the next TOTP step after a small number of failures.
- `CRE-R05` WebAuthn softlock only imposes a short fixed delay to slow repeated attempts without a long lockout.
- `CRE-R06` Generated passwords are created server-side from randomness and returned to the caller once.
- `CRE-R07` TOTP enrollment stores a secret per label and issues backup codes that are consumed on successful use.
- `CRE-R08` Passkey registration and authentication validate the relying-party origin allowlist, user verification and, for registration, attestation.
- `CRE-R09` Sensitive operations such as reading passwords, changing credentials and managing sessions require a fresh reauthentication within a validity window.
- `CRE-R10` App passwords are named, revocable tokens that authenticate as the account but carry reduced scope and an optional expiry.
- `CRE-R11` Each account keeps at most one credential marked primary; promotion selects which credential authentication tries first.
- `CRE-R12` Credential update sessions drive multi-step changes through explicit states so partial enrollments never leave inconsistent credentials.

**Stories:**
- `CRE-UC01` [P1] User enrolls TOTP and receives backup codes (CRE-R02, CRE-R07, CRE-R12)
  - Given an active credential, when TOTP enrollment completes, then a secret and a set of backup codes are stored
  - Given a backup code is used successfully, when the credential verifies, then that code is removed from the set
- `CRE-UC02` [P1] Repeated wrong passwords trigger progressive softlock (CRE-R03)
  - Given a password credential, when failures accumulate within a day, then unlock delay grows across failure count tiers and resets at the daily boundary
- `CRE-UC03` [P1] Sensitive operation requires step-up reauthentication (CRE-R09)
  - Given a stale or missing reauth session, when the user requests a password read, then the operation is denied until a fresh auth completes
- `CRE-UC04` [P2] User registers a passkey on an allowed origin (CRE-R08, CRE-R02)
  - Given a WebAuthn assertion from a non-allowed origin, when registration is attempted, then it is rejected
  - Given a passkey-only credential, when the user authenticates with the passkey, then the credential succeeds
- `CRE-UC05` [P2] User creates and revokes an app password (CRE-R10)
  - Given an authenticated session, when an app password is created, then a named token with optional expiry is issued
  - Given an app password exists, when it is revoked, then it can no longer authenticate

## auth-sessions (SES) - Authentication state machine, auth session handlers, user auth tokens and session lifecycle management.
- **AuthSession**: uuid, mech, target, credential_uuid, state, expires
- **AuthState**: choose, continue, external, denied, success
- **UserAuthToken**: jws, purpose, scope, target, expires
- **SessionRecord**: uuid, target, issued, expires
- States AuthState: init -> choose | continue | external -> success | denied
- States AuthSession: started -> credential_selected -> validated -> ended
- States UserAuthToken: issued -> expired | revoked
- `SES-R01` Authentication progresses through a state machine that offers credential choices, continues allowed steps, redirects to external providers, denies with a reason or succeeds with a signed token.
- `SES-R02` An auth session is bound to a specific credential UUID so softlock state applies per credential rather than per account.
- `SES-R03` Successful authentication issues a user auth token as a signed JWT carrying the account subject and a purpose.
- `SES-R04` User auth tokens carry a scope of read-only or read-write that constrains which operations the session may perform.
- `SES-R05` Sessions and tokens expire after their configured lifetime and are rejected once expired regardless of signature validity.
- `SES-R06` Auth sessions record which authentication mechanism and credential completed them so audit and reauthentication decisions can be made.
- `SES-R07` Anonymous auth sessions never persist session records; they rely solely on their expiry to bound validity.
- `SES-R08` A privileged or reauthentication flow is distinguished from a normal login so sensitive operations can demand the stronger path.
- `SES-R09` Session records can be listed per account and individually destroyed, which invalidates the corresponding token.
- `SES-R10` External authentication flows may delegate to OAuth2 providers by emitting redirect or token requests as part of the auth state.

**Stories:**
- `SES-UC01` [P1] User authenticates with password and receives a token (SES-R01, SES-R02, SES-R03, SES-R06)
  - Given a valid credential, when auth completes, then a signed user auth token is issued bound to that credential
  - Given a wrong password, when auth is attempted, then the state transitions to denied or continue depending on remaining mechanisms
- `SES-UC02` [P1] Read-only token cannot perform write operations (SES-R04)
  - Given a token issued with read-only scope, when a write operation is attempted, then it is denied
- `SES-UC03` [P2] User lists and destroys their sessions (SES-R05, SES-R09)
  - Given an authenticated session, when sessions are listed, then only that account's live session records are shown
  - Given a session record, when it is destroyed, then its token is invalidated
- `SES-UC04` [P2] External provider step inside authentication (SES-R10, SES-R01)
  - Given an account requiring an external OAuth2 provider, when auth reaches that step, then the state emits an external redirect request

## oauth2 (OAU) - OAuth2/OIDC provider covering authorization with PKCE, consent, grants, device flow, userinfo, discovery and token lifecycle.
- **OAuth2Client**: uuid, origin, redirect_uris, client_type, pkce, consent_prompt, scope_maps
- **AuthorizationRequest**: client, redirect_uri, scopes, state, nonce, pkce_challenge
- **OAuth2Session**: uuid, account, client, scopes, access_expires_at, refresh_token
- **AccessToken**: jwt, iss, aud, sub, scope, exp
- States OAuth2Session: authorizing -> authorized -> token_issued -> expired | revoked
- States AuthorizationRequest: received -> permitted -> code_issued | rejected
- `OAU-R01` Authorization requires a registered client whose redirect_uri exactly matches one of its registered URIs.
- `OAU-R02` Confidential clients authenticate with client credentials while public clients rely on PKCE.
- `OAU-R03` PKCE S256 is supported and can be required per client; public clients must not be able to skip it.
- `OAU-R04` Scopes are filtered through the client's configured scope maps; requested scopes outside the map are rejected or reduced.
- `OAU-R05` Consent is requested when the client enables the consent prompt or no prior consent exists for that client and account.
- `OAU-R06` Successful authorization issues an authorization code bound to the client, redirect_uri and requested scopes.
- `OAU-R07` Token exchange supports authorization code, refresh token, client credentials, token exchange and device code grants.
- `OAU-R08` Refresh tokens are rotated on use and carry the session identity so reuse can be detected and revoked.
- `OAU-R09` Device flow follows the limited-input-device pattern: the device polls with a user code until the user authorizes in a browser.
- `OAU-R10` Access tokens are JWTs carrying issuer, audience, subject, scopes and expiry, verifiable via published JWKS.
- `OAU-R11` Userinfo returns claims only for the granted scopes, and PII-bearing scopes are tracked separately for audit.
- `OAU-R12` Token introspection reports active status plus claims, while revocation invalidates access and refresh tokens per RFC 7009 semantics.
- `OAU-R13` Discovery endpoints expose authorization, token, introspection, revocation, userinfo and JWKS metadata plus OIDC discovery and webfinger.
- `OAU-R14` Authorization failures redirect back to the client with an OAuth2 error code unless the request itself is invalid.
- `OAU-R15` An expired or missing OAuth2 session during authorize forces reauthentication before consent can proceed.

**Stories:**
- `OAU-UC01` [P1] User authorizes a public client with PKCE (OAU-R01, OAU-R03, OAU-R06)
  - Given a registered redirect_uri and S256 challenge, when authorize succeeds, then an authorization code is returned via redirect
  - Given a mismatched redirect_uri, when authorize is attempted, then the request is rejected before any redirect
- `OAU-UC02` [P1] Client exchanges code for tokens and later refreshes (OAU-R07, OAU-R08, OAU-R10)
  - Given a valid code and verifier, when token exchange runs, then access, refresh and optional ID tokens are issued
  - Given a used refresh token presented again, when exchange runs, then reuse is detected and the session tokens are revoked
- `OAU-UC03` [P1] Userinfo returns only granted scope claims (OAU-R11)
  - Given a token with email scope, when userinfo is called, then email claims appear
  - Given a token without email scope, when userinfo is called, then email claims are absent
- `OAU-UC04` [P2] Limited-input device completes device flow (OAU-R09)
  - Given a device code request, when the user authorizes in a browser, then the polling device receives tokens
  - Given the device polls before authorization, when a poll request arrives, then it receives a pending response until expiry
- `OAU-UC05` [P2] Resource server introspects and revokes tokens (OAU-R12)
  - Given an active access token, when introspected, then active true with claims is returned
  - Given a revoked token, when introspected, then only active false is returned

## Non-functional
- `NF01` Entries are addressed by UUID plus a display name; unique-attribute enforcement is performed by server plugins during write transactions.
- `NF02` Soft-deleted entries transition to a tombstone and then a recycle-bin state before purge, preserving referential data during the recycle window.
- `NF03` Credential softlock delays are evaluated per credential against the current server time so failed attempts cannot be bypassed by retrying earlier.
- `NF04` Authentication state and OAuth2 authorization state are persisted server-side so flows survive client restarts within their validity windows.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 9934d9a0980803e665fa923f9fa567cf5dc6f6f6 on master; coverage is partial and focused on accounts, groups, credentials, auth sessions and OAuth2.
- `A02` LDAP/Kerberos/SCIM/Radius surfaces are excluded; account and group rules describe only what those protocols would consume indirectly.
- `A03` Password-quality feedback wording is summarized; only the enforced thresholds and checks are specified.

## Constraints
- **team**: na: open-source project maintained by the Kanidm community (Firstyear); no single delivery team
- **deadline**: na: continuously released upstream project with no fixed delivery deadline
- **budget_monthly**: na: self-hosted open-source server; no hosted-service budget
- **infra_allowed**: ['single-host deployment of the kanidmd Rust binary', 'embedded SQLite database inside the kanidmd data volume', 'HTTPS listener on port 443 with optional LDAP, Kerberos and SCIM listeners', 'Docker image distribution (kanidm/server)']
- **infra_forbidden**: ['external relational database as a requirement (kanidm embeds SQLite)', 'mandatory multi-node replication topology', 'managed cloud identity service dependency']

## Technical plan
- **runtime**: Rust single binary (kanidmd) serving HTTPS on port 443
- **storage**: embedded SQLite via rusqlite inside the kanidmd data volume (server/lib be/idl_sqlite)
- **protocols**: OIDC/OAuth2, LDAP, Kerberos and SCIM endpoints inside one process
- **ui**: server-rendered admin console and account pages (askama templates in server/core)
- **crypto**: argon2 password hashing, JWT access tokens with published JWKS, WebAuthn/TOTP/backup-code credentials
- **config**: server.toml plus kanidmd CLI for bootstrap, recover-account and online backup
- `D01` Store the whole directory in embedded SQLite inside the kanidmd process
  - because: kanidm is a single-node identity server; an embedded store removes an external database from the deployment (constraints.infra_allowed)
  - rejected: external PostgreSQL/MySQL backend requiring a second service
  - accepted_loss: no multi-node write scaling; horizontal scaling needs future replication work
  - revisit_when: clustering or write throughput beyond single-node SQLite is required
- `D02` Persist OAuth2 authorization state and auth sessions server-side
  - because: authorize flows, device polling and consent must survive client restarts within their validity windows (NF04)
  - rejected: fully stateless JWT-only authorization requests
  - accepted_loss: extra stored state and cleanup for every in-flight flow
  - revisit_when: deployments need stateless authorize endpoints across many nodes
- `D03` Ship directory, protocols, crypto and web UI in one Rust binary
  - because: minimal deployment surface for self-hosted operators (constraints.infra_allowed)
  - rejected: JVM or scripting-language multi-service stack
  - accepted_loss: slower iteration on protocol edge cases than managed runtimes
  - revisit_when: protocol surface outgrows single-process throughput
- `D04` Move deleted entries through tombstone to recycle bin before purge
  - because: referential integrity and group membership must survive accidental deletes during the recycle window (NF02)
  - rejected: hard delete with immediate referential cascade
  - accepted_loss: storage growth and a scheduled purge interval to operate
  - revisit_when: compliance requires guaranteed immediate erasure of deleted entries

## Data model
- **Person**: uuid: uuid, name: string, spn: string, displayname: string, mail: string, accountvalidfrom: timestamp, accountexpire: timestamp, recycled_ts: timestamp
  - member -> Group (many-to-many)
  - memberof -> Group (many-to-many)
- **Credential**: uuid: uuid, type: string, password: string, totp: map, webauthn: map, backup_codes: list, primary: boolean, totp_map: map, webauthn_map: map, timestamp: timestamp
  - entry -> Person (many-to-one)
- **SessionToken**: uuid: uuid, target: uuid, issued: timestamp, expires: timestamp, purpose: string
  - target -> Person (many-to-one)
- **AppPassword**: uuid: uuid, name: string, secret: string, expiry: timestamp
  - AppPassword -> Person (many-to-one)
- **AuthSession**: uuid: uuid, mech: string, target: uuid, credential_uuid: uuid, state: string, expires: timestamp
  - target -> Person (many-to-one)
  - credential_uuid -> Credential (many-to-one)
- **AuthState**: choose: boolean, continue: boolean, external: boolean, denied: boolean, success: boolean
- **UserAuthToken**: jws: string, purpose: string, scope: string, target: uuid, expires: timestamp
  - target -> Person (many-to-one)
- **SessionRecord**: uuid: uuid, target: uuid, issued: timestamp, expires: timestamp
  - target -> Person (many-to-one)
- **SoftLockState**: count: int, unlock_at: timestamp, reset_at: timestamp, policy: string
  - SoftLockState -> Credential (one-to-one)
- **ReauthSession**: uuid: uuid, target: uuid, mechs: list, expires: timestamp
  - target -> Person (many-to-one)
- **Group**: uuid: uuid, name: string, spn: string, member: list, memberof: list, directmemberof: list, description: string
  - member -> MemberEntry (many-to-many)
  - memberof -> MemberEntry (many-to-many)
- **MemberEntry**: uuid: uuid, name: string, class: string, memberof: list, directmemberof: list
  - memberof -> Group (many-to-many)
- **OAuth2Client**: uuid: uuid, origin: string, redirect_uris: list, client_type: string, pkce: string, consent_prompt: string, scope_maps: map
- **AuthorizationRequest**: client: uuid, redirect_uri: string, scopes: list, state: string, nonce: string, pkce_challenge: string
  - client -> OAuth2Client (many-to-one)
- **OAuth2Session**: uuid: uuid, account: uuid, client: uuid, scopes: list, access_expires_at: timestamp, refresh_token: string
  - account -> Person (many-to-one)
  - client -> OAuth2Client (many-to-one)
- **AccessToken**: jwt: string, iss: string, aud: string, sub: string, scope: string, exp: int
  - sub -> Person (many-to-one)

## Contracts
- Contract `oidc-authorize-endpoint` [http] oauth2 -> OIDC client application (OAU-R01, OAU-R02, OAU-R03, OAU-R04, OAU-R05, OAU-R06, OAU-R14, OAU-R15)
  - idempotency: authorization codes are single-use and bound to client, redirect_uri and scopes (OAU-R06)
- Contract `oidc-token-userinfo-discovery` [http] oauth2 -> OIDC client application (OAU-R07, OAU-R08, OAU-R09, OAU-R10, OAU-R11, OAU-R12, OAU-R13)
  - idempotency: refresh tokens rotate on use; reuse is detected and revoked (OAU-R08)
- Contract `authentication-api` [http] auth-sessions -> Browser user (SES-R01, SES-R02, SES-R03, SES-R04, SES-R05, SES-R07, SES-R09)
  - idempotency: sessions and tokens are rejected once expired regardless of signature validity (SES-R05)
- Contract `credential-management` [http] credentials -> Browser user (CRE-R01, CRE-R02, CRE-R04, CRE-R07, CRE-R08, CRE-R09, CRE-R11)
  - idempotency: password changes generate a fresh hashed credential and update the primary pointer atomically (ACC-R08)
- Contract `entry-purge-job` [job] accounts (ACC-R11, GRP-R07)
  - idempotency: purge events are idempotent sweeps over tombstone, recycled and delete-after states (ACC-R11)
  - on_failure: the interval actor retries the purge sweep on the next PURGE_FREQUENCY tick and logs failures

---
Gate status: OK
