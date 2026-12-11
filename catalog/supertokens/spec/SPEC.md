# Spec (generated; do not edit)

**Authentication core where tenants configure sign-in recipes and factors, and users hold rotating sessions protected by theft detection across a multitenancy hierarchy.**  (size M)

**Users:** end_user: Person signing in through recipe factors and holding sessions; tenant_admin: Operator configuring recipes, factors and core config for a tenant; backend_sdk: Application backend calling the core API to create and verify sessions

**Scope:** session creation, access token signing and validity, refresh token rotation, theft detection and revocation; multitenancy hierarchy, tenant creation permissions, first factors and core config validation; recipe-level constraints for emailpassword, passwordless, email verification and MFA factors

**Out of scope:** third-party provider implementations and OAuth client internals; dashboard, SAML, OAuth provider and bulk import internals; SDK-side implementation in Node, Python or Go; enterprise features licensed under the ee directory; deployment, database migrations and hosting

## sessions (SES) - Session creation, access token minting with jitter, refresh token rotation with grace window, theft detection classification and anti-CSRF enforcement.
- **Session**: sessionHandle, userId, recipeUserId, userDataInJWT, userDataInDatabase, expiry, refreshTokenHash2, prevRefreshTokenHash2, refreshTokenRotatedAt, useStaticKey
- **RefreshToken**: token, sessionHandle, expiry, createdTime, parentRefreshTokenHash1, parentRefreshTokenHash2, antiCsrfToken
- **AccessToken**: token, sessionHandle, userId, refreshTokenHash1, expiry, userData, antiCsrfToken, version
- States Session: created -> refreshed -> expired_or_revoked
- `SES-R01` Access tokens default to 3600 seconds of validity and refresh tokens default to 100 days (144000 minutes) of validity, configurable per tenant.
- `SES-R02` Every freshly minted access token has its validity randomly shortened by a jitter fraction of at most 0.25 with a default of 0.05.
- `SES-R03` Session handles are random UUIDs, and sessions of non-default tenants carry the tenant ID as a suffix on the handle.
- `SES-R04` User data placed in the JWT payload may not contain any protected claim of the access token version in use; such payloads are rejected before the session row is written.
- `SES-R05` Session creation for SQL storage inserts the session row under the same user lock that account link and unlink operations take, inside one transaction, so a session created concurrently with an unlink cannot survive it.
- `SES-R06` When anti-CSRF is enabled and the stored refresh token carries an anti-CSRF token, refresh requires a matching anti-CSRF value and rejects mismatches as unauthorised.
- `SES-R07` Every successful refresh rotates the refresh token: the previous double hash becomes the stored previous hash, the rotation timestamp is updated and a brand new refresh token is returned.
- `SES-R08` A presented token matching the stored previous hash within the rotation grace window is re-rotated rather than rejected, but the original session expiry is preserved; the grace period defaults to 30 seconds and is configurable from 0 to 300 seconds.
- `SES-R09` Refresh token reuse outside the grace window is classified as RECENT_PREV when the token matches the previous hash, ORPHANED_BRANCH when it is a child of a displaced previous token, and STALE_LINEAGE otherwise.
- `SES-R10` STALE_LINEAGE reuse always raises token theft detection; RECENT_PREV and ORPHANED_BRANCH raise theft detection unless the tenant recent-token-reuse behaviour is configured to downgrade them to an unauthorised error.
- `SES-R11` A refresh for a session missing from storage or past its expiry is rejected as unauthorised before any rotation occurs.
- `SES-R12` The signing key mode, static or dynamic, is persisted on the session row, and a refresh requesting a different mode updates the row so subsequent access tokens use the requested key type.
- `SES-R13` Access token validity overrides passed at session creation or refresh are validated per tenant and out-of-range values are rejected.
- `SES-R14` Successful session creation and refresh record activity events used for last-active tracking, with the refresh event subject to throttling.
- `SES-R15` The tokens returned to callers carry external user IDs resolved through user ID mapping, while storage rows use SuperTokens internal IDs.

**Stories:**
- `SES-UC01` [P1] Backend creates a session for a signed-in user (SES-R01, SES-R02, SES-R04, SES-R15)
  - Given default config, when a session is created, then the access token validity is at most 3600 seconds minus jitter
  - Given a JWT payload containing a protected claim, when creation is attempted, then it is rejected before any row is written
- `SES-UC02` [P1] Refresh rotation keeps concurrent retries working (SES-R07, SES-R08)
  - Given a refresh token rotated one second ago, when the previous token is presented within the grace window, then a new token pair is returned preserving session expiry
  - Given default config, when the grace period is read, then it is 30 seconds
- `SES-UC03` [P1] Stolen refresh token replay is detected (SES-R09, SES-R10)
  - Given a token outside the lineage, when presented, then STALE_LINEAGE theft detection is raised
  - Given a previous token replayed after the grace window with downgrade behaviour configured, when presented, then an unauthorised error is raised instead of theft detection
- `SES-UC04` [P2] Account unlink cannot leave surviving sessions (SES-R05)
  - Given an unlink in progress, when a session creation races it, then the session is either created against the resolved identity or caught by the unlink revocation

## multitenancy (MT) - Connection URI domain, app and tenant hierarchy with cascading write permissions, factor configuration, validated core config and staged deletion.
- **TenantIdentifier**: connectionUriDomain, appId, tenantId
- **TenantConfig**: tenantIdentifier, emailPasswordConfig, thirdPartyConfig, passwordlessConfig, firstFactors, requiredSecondaryFactors, coreConfig
- States TenantConfig: created -> configured -> deleted
- `MT-R01` The multitenancy hierarchy is connection URI domain containing apps containing tenants, and the default value at each level is the public identifier.
- `MT-R02` Creating or updating a non-base tenant requires the multi-tenancy feature to be enabled.
- `MT-R03` A non-public tenant may only create or update itself; cross-tenant writes require the public tenant of the same app, and cross-app writes require the public app of the same connection URI domain.
- `MT-R04` The base tenant, with null connection URI domain, app and tenant, cannot carry any core config entries; attempting to set them is rejected as a base config modification.
- `MT-R05` Tenant core config keys are validated against the union of valid core config fields and storage config fields; unknown keys are rejected as invalid config.
- `MT-R06` Config keys protected from SuperTokens SaaS users cannot be changed through tenant updates even when the key itself is valid.
- `MT-R07` The public tenant cannot be deleted, and only requests scoped to the public tenant may delete other tenants.
- `MT-R08` Tenant deletion first removes tenant data in the target storage, tolerating a target storage where the tenant is already missing, and only then removes the tenant row from the base table before refreshing the in-memory tenant list.
- `MT-R09` A null firstFactors array means every factor is enabled; when it is a set, only the listed factor identifiers are enabled for the tenant.
- `MT-R10` Enabling passwordless through the legacy boolean input expands into four concrete first factors, otp-phone, otp-email, link-phone and link-email.
- `MT-R11` When any of the legacy recipe booleans disables a recipe while firstFactors is null, the factor set materializes as the full six-factor set before removals are applied.
- `MT-R12` Tenant identifiers are normalized and validated before use, and operations on missing tenants or apps raise tenant-or-app-not-found errors.

**Stories:**
- `MT-UC01` [P1] Public tenant admin provisions a new tenant (MT-R02, MT-R03, MT-R05)
  - Given multi-tenancy disabled, when a tenant creation is attempted, then a feature-not-enabled error is raised
  - Given a config key unknown to core and storage, when the tenant is written, then invalid config is rejected
- `MT-UC02` [P1] Tenant deletion is staged and idempotent (MT-R07, MT-R08)
  - Given the public tenant id, when deletion is attempted, then it is rejected
  - Given target storage already missing the tenant, when deletion runs, then the base row is still removed
- `MT-UC03` [P1] Legacy recipe booleans expand into factor sets (MT-R09, MT-R10, MT-R11)
  - Given null firstFactors and passwordless enabled, when processed, then otp-phone otp-email link-phone and link-email are added
  - Given null firstFactors and all recipes enabled, when processed, then every factor remains enabled
- `MT-UC04` [P2] Protected SaaS config keys resist modification (MT-R04, MT-R06)
  - Given a protected key with a changed value, when the tenant update is attempted, then it is rejected

## recipes (REC) - Recipe-level constraints for emailpassword, passwordless, email verification, TOTP MFA and user identity resolution across account linking and user ID mapping.
- **RecipeUser**: recipeUserId, primaryUserId, email, loginMethod
- **PasswordlessCode**: codeId, deviceId, email, phoneNumber, linkCode, userInputCode, expiry, attempts
- **EmailVerificationToken**: token, userId, email, expiry
- States PasswordlessCode: created -> consumed_or_expired
- `REC-R01` Email verification tokens default to a 24-hour lifetime, while password reset and WebAuthn account recovery tokens default to one hour.
- `REC-R02` Passwordless codes default to a 15-minute lifetime and at most 5 incorrect code input attempts, both configurable per tenant.
- `REC-R03` TOTP verification allows at most 5 failed attempts before rate limiting, and the rate-limit cooldown defaults to 900 seconds.
- `REC-R04` Signing up with an email already registered in the same tenant for the emailpassword recipe is rejected as a duplicate email.
- `REC-R05` Users are internally identified by SuperTokens IDs while external user ID mappings translate IDs for API input and output, including inside session tokens.
- `REC-R06` Account linking resolves a recipe user ID to its primary user ID under a user lock, and sessions created after linking carry the primary user identity.
- `REC-R07` The factor identifiers enabled for a tenant come from the recipe names emailpassword and thirdparty plus the four passwordless factors otp-phone, otp-email, link-phone and link-email.
- `REC-R08` Emailpassword password hashing uses the configured core hashing algorithm, and verification compares against the stored hash rather than plaintext.
- `REC-R09` Sessions created against a recipe user that later becomes linked are revoked or resolved against the new primary identity because creation and unlink share the same user lock.
- `REC-R10` A tenant can declare required secondary factors, which force MFA verification after first-factor sign-in independently of which first factors are enabled.
- `REC-R11` Passwordless sign-in supports both user-input one-time codes and magic link codes tied to the same device or browser context.
- `REC-R12` Expired or fully consumed passwordless codes cannot be used, and consuming a code invalidates it against replay.

**Stories:**
- `REC-UC01` [P1] User signs up and signs in with email and password (REC-R04, REC-R08)
  - Given an existing emailpassword user with the same email in the tenant, when sign-up is attempted, then duplicate email is rejected
  - Given a correct password, when verified, then comparison happens against the configured algorithm hash
- `REC-UC02` [P1] Passwordless code sign-in respects lifetime and attempt limits (REC-R02, REC-R12)
  - Given a code older than 15 minutes with default config, when submitted, then it is invalid
  - Given five wrong attempts, when a sixth is submitted, then the code can no longer be consumed
- `REC-UC03` [P1] TOTP brute force is rate limited (REC-R03)
  - Given five failed TOTP attempts, when another is submitted, then the user is rate limited for 900 seconds by default
- `REC-UC04` [P2] Linked accounts resolve to one primary identity (REC-R05, REC-R06, REC-R09)
  - Given two linked recipe users, when a session is created for either, then tokens carry the primary user ID
- `REC-UC05` [P2] Tenant requires MFA as a second factor (REC-R10)
  - Given requiredSecondaryFactors configured, when a user completes first-factor sign-in, then the secondary factor must be completed

## Non-functional
- `NF01` Refresh tokens are never stored in plaintext; the session row keeps the double SHA-256 hash of the current token plus the previous hash and rotation timestamp.
- `NF02` Session mutations that affect token lineage run inside storage transactions so concurrent refreshes cannot fork the lineage silently.
- `NF03` Multitenancy entities form a strict hierarchy of connection URI domain, app and tenant, and every storage operation is scoped to a fully qualified tenant identifier.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit b179aedddfeaa9577fd0a464998ea672f443fdb8 on master; coverage is partial and focused on recipes, sessions and multi-tenancy.
- `A02` Numeric defaults are taken from core config defaults and may be overridden per tenant through core config.

## Constraints
- **team**: Supertokens open-source team plus community contributors
- **deadline**: na: continuous-release authentication core, not deadline-bound
- **budget_monthly**: na: self-hosted core service; no per-tenant infrastructure budget
- **infra_allowed**: ['Java runtime built with Gradle', 'SQLite for embedded or single-node deployments', 'PostgreSQL, MySQL or MongoDB through the storage plugin interface', 'In-process cron jobs for expired token cleanup', 'JWKS endpoint exposing asymmetric JWT signing keys']
- **infra_forbidden**: ['kubernetes as a runtime requirement', 'kafka', 'service mesh', 'mandatory Redis']

## Technical plan
- **runtime**: Java core service built with Gradle; recipe modules for emailpassword, passwordless, emailverification, thirdparty and MFA
- **api**: HTTP REST core driver interface plus a JWKS endpoint for asymmetric signing keys
- **storage**: Pluggable storage plugin interface: SQLite embedded, PostgreSQL, MySQL or MongoDB implementations
- **sessions**: Storage-backed sessions with double SHA-256 refresh token hashes, rotation, grace window and theft detection
- **tenancy**: Multitenancy hierarchy connectionUriDomain > app > tenant scoping every storage operation (NF03)
- **scheduling**: In-process cron jobs for expired session, code and token cleanup
- **deployment**: Single Java process (jar or Docker image) per tenant scope
- `D01` Store only double SHA-256 hashes of refresh tokens and detect theft through rotation lineage (NF01, SES-R07 to SES-R10)
  - because: Token theft detection requires comparing presented tokens against current and previous hashes; plaintext or reversible storage would defeat the purpose
  - rejected: Storing plaintext or reversibly encrypted refresh tokens; stateless-only JWT sessions
  - accepted_loss: A short rotation grace window (default 30s) lets a just-rotated token be re-rotated once
  - revisit_when: A deployment requires zero-tolerance replay with no grace window
- `D02` Abstract persistence behind a storage plugin interface supporting SQLite, PostgreSQL, MySQL and MongoDB
  - because: constraints.infra_allowed lists all four backends; operators pick the datastore without changing the core
  - rejected: Single ORM-bound datastore; database-per-recipe schemas
  - accepted_loss: Each plugin reimplements the same query surface and must be kept in parity
  - revisit_when: A new storage engine demand exceeds the plugin maintenance cost
- `D03` Scope every storage operation by the fully qualified tenant identifier across the connectionUriDomain/app/tenant hierarchy (NF03)
  - because: One core instance serves many tenants; composite scoping avoids schema-per-tenant provisioning
  - rejected: Schema or database per tenant; row-level security pushed to the database
  - accepted_loss: Composite keys and tenant checks on every query path
  - revisit_when: Tenant counts or isolation requirements outgrow key-prefix scoping
- `D04` Run token-lineage mutations inside storage transactions guarded by the user lock (NF02, SES-R05)
  - because: Concurrent refresh and account-link operations must not fork session lineage silently
  - rejected: Lock-free session updates; best-effort lineage checks
  - accepted_loss: Every refresh pays a transactional write and lock contention on hot users
  - revisit_when: Refresh throughput demands a lock-free lineage design
- `D05` Materialize first-factor enablement per tenant from firstFactors plus legacy recipe booleans (MT-R09 to MT-R11)
  - because: Older tenants configured recipes by booleans while newer ones use factor lists; normalization keeps one runtime model
  - rejected: Two parallel configuration models checked at sign-in time
  - accepted_loss: Config write paths must expand and validate the factor set
  - revisit_when: Legacy boolean inputs are fully retired

## Data model
- **TenantIdentifier**: connectionUriDomain: string, appId: string, tenantId: string
  - tenantIdentifier -> TenantConfig (one-to-one)
- **TenantConfig**: tenantIdentifier: TenantIdentifier ref, emailPasswordConfig: object, thirdPartyConfig: object, passwordlessConfig: object, firstFactors: list, requiredSecondaryFactors: list, coreConfig: map
- **RecipeUser**: recipeUserId: uuid, primaryUserId: uuid, email: string, loginMethod: string
  - sessions -> Session (one-to-many)
  - tokens -> EmailVerificationToken (one-to-many)
- **PasswordlessCode**: codeId: uuid, deviceId: string, email: string, phoneNumber: string, linkCode: string, userInputCode: string, expiry: timestamp, attempts: int
- **EmailVerificationToken**: token: string, userId: uuid FK, email: string, expiry: timestamp
  - userId -> RecipeUser (many-to-one)
- **Session**: sessionHandle: uuid, userId: uuid, recipeUserId: uuid FK, userDataInJWT: map, userDataInDatabase: map, expiry: timestamp, refreshTokenHash2: hash, prevRefreshTokenHash2: hash, refreshTokenRotatedAt: timestamp, useStaticKey: bool
  - recipeUserId -> RecipeUser (many-to-one)
  - refresh_tokens -> RefreshToken (one-to-many)
  - access_tokens -> AccessToken (one-to-many)
- **RefreshToken**: token: string hash, sessionHandle: uuid FK, expiry: timestamp, createdTime: timestamp, parentRefreshTokenHash1: hash, parentRefreshTokenHash2: hash, antiCsrfToken: string
  - sessionHandle -> Session (many-to-one)
  - parentRefreshTokenHash1 -> RefreshToken (many-to-one)
- **AccessToken**: token: jwt, sessionHandle: uuid FK, userId: uuid, refreshTokenHash1: hash, expiry: timestamp, userData: map, antiCsrfToken: string, version: int
  - sessionHandle -> Session (many-to-one)

## Contracts
- Contract `session_api` [http] sessions -> Application backend SDKs (S, E, S, -, R, 0, 1,  , S, E, S, -, R, 0, 6,  , S, E, S, -, R, 0, 7,  , S, E, S, -, R, 0, 8,  , S, E, S, -, R, 0, 9,  , S, E, S, -, R, 1, 0,  , S, E, S, -, R, 1, 1)
  - idempotency: Refresh rotates tokens atomically; re-presenting the previous hash inside the grace window re-rotates instead of forking
- Contract `recipe_auth_api` [http] recipes -> Application backend SDKs (R, E, C, -, R, 0, 1,  , R, E, C, -, R, 0, 2,  , R, E, C, -, R, 0, 4,  , R, E, C, -, R, 0, 8,  , R, E, C, -, R, 1, 1,  , R, E, C, -, R, 1, 2)
  - idempotency: Sign-in/up calls are validated per tenant; duplicate emails and consumed codes are rejected
- Contract `tenant_config_api` [http] multitenancy -> Application backend SDKs -> SuperTokens dashboard (M, T, -, R, 0, 1,  , M, T, -, R, 0, 3,  , M, T, -, R, 0, 4,  , M, T, -, R, 0, 5,  , M, T, -, R, 0, 7,  , M, T, -, R, 1, 2)
  - idempotency: Tenant create/update is idempotent per fully qualified identifier; protected config keys are rejected
- Contract `jwt_signing_keys` [http] sessions -> Application backend SDKs -> API gateways (S, E, S, -, R, 0, 4,  , S, E, S, -, R, 1, 2,  , S, E, S, -, R, 1, 3)
  - idempotency: JWKS exposure is read-only; key rotation is picked up on refresh via the persisted session key mode
- Contract `token_cleanup_job` [job] sessions -> recipes -> multitenancy (S, E, S, -, R, 0, 1,  , R, E, C, -, R, 0, 1,  , R, E, C, -, R, 0, 2)
  - idempotency: Cleanup deletes only rows past their configured expiry; reruns are harmless
  - on_failure: na: cleanup is best-effort scheduled work; failures retry on the next cron tick
- Contract `account_linking` [http] recipes -> sessions (R, E, C, -, R, 0, 5,  , R, E, C, -, R, 0, 6,  , R, E, C, -, R, 0, 9,  , S, E, S, -, R, 0, 5)
  - idempotency: Link/unlink resolve recipe users under the user lock so sessions cannot survive a concurrent unlink

---
Gate status: OK
