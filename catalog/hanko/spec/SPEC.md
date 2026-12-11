# Spec (generated; do not edit)

**Passwordless-first auth service verifying passkeys, passwords, passcodes and TOTP, issuing JWT sessions and emitting signed webhooks.**  (size M)

**Users:** end_user: Person who registers, logs in and manages credentials; identified by email/username within a tenant; app_client: Backend or frontend application that calls the flow API, management API and /sessions/validate; admin: Operator using the management/admin API to manage users, sessions, webhooks and tenant configuration; system: Internal flow engine, services and workers that persist state, send email and deliver webhooks

**Scope:** user identity model, tenant scoping, emails, username and user lifecycle; passkeys and security keys via WebAuthn (attestation, assertion, MFA-only credentials, backup state, signature counter); password credentials (bcrypt and Firebase scrypt formats) and email passcodes (TTL, try limits, charsets); session JWTs, session persistence, idle timeout, revocation and logout; flow engine state machines for login, registration, credential onboarding/usage, MFA, profile and device trust; webhook event taxonomy, config/DB hooks, signed payloads and failure disabling; organizations, roles and trusted devices where they intersect the auth surface

**Out of scope:** SAML SSO request/response protocol internals (entity config exists but the ceremony is excluded); third-party OAuth provider exchange internals beyond the shared flow action contract; frontend/element UI rendering and theming; frontend SDK internals (hanko-elements, hanko-frontend-sdk); JWK key storage backends (local DB, AWS KMS) beyond signing semantics

## users (USR) - User identity model, tenant scoping, email and username ownership, user lifecycle and deletion.
- **User**: id, public_id, tenant_id, emails, username, metadata, created_at, updated_at
- **Email**: id, user_id, address, primary, verified
- **Username**: id, user_id, username
- **Identity**: user_id, provider_id
- **UserMetadata**: user_id, key, value
- States User: absent -> created -> active -> deleted
- `USR-R01` Every user, email, credential, session and flow record is scoped by tenant_id; cross-tenant lookups return not found rather than leaking existence.
- `USR-R02` A user has an internal UUID id distinct from a shorter public_id that is exposed in APIs and JWT-related flows.
- `USR-R03` A user may own multiple email addresses, at most one marked primary; email uniqueness is enforced per tenant.
- `USR-R04` A username, when the username feature is enabled, is unique per tenant and bound 1:1 to a user.
- `USR-R05` Registration creates the user, its primary email and optional username atomically inside the registration flow; failure rolls back all of them.
- `USR-R06` Deleting a user removes or disables dependent credentials, sessions and flow state so no orphaned authentication path remains.
- `USR-R07` User metadata is stored as key-value pairs on the user record and is not used for authorization decisions.
- `USR-R08` Third-party identities (OAuth providers) are stored as Identity rows linking provider subject IDs to a user without replacing the local credential model.

**Stories:**
- `USR-UC01` [P1] User registers with email and passkey (USR-R03, USR-R05)
  - Given a valid email and completed passkey attestation, when the registration flow finishes, then a user with primary email and passkey credential exists
  - Given registration fails at credential onboarding, when the flow aborts, then no user row remains
- `USR-UC02` [P2] Admin deletes a user (USR-R06)
  - Given an existing user with passkeys and sessions, when an admin deletes the user, then credentials and sessions are removed or invalidated

## passkeys (PKY) - WebAuthn passkeys and security keys - creation options, attestation verification, assertion verification, MFA-only credentials, backup state and signature counter enforcement.
- **WebauthnCredential**: id, user_id, public_key, attestation_type, transports, backup_eligible, backup_state, sign_count, user_handle, mfa_only, last_used_at, tenant_id
- **WebauthnSessionData**: id, challenge, operation, allowed_credential_ids, user_id, expires_at, tenant_id
- States WebauthnSessionData: created -> consumed | expired
- States WebauthnCredential: created -> active -> (backup_state may flip on assertion)
- `PKY-R01` Every WebAuthn ceremony begins by persisting WebauthnSessionData (challenge, operation type registration or authentication, allowed credential IDs, expiry) scoped to the tenant; the session data ID is required to verify the response.
- `PKY-R02` Passkey creation options require a resident key (discoverable credential) and apply the configured user-verification requirement and attestation preference.
- `PKY-R03` Security-key creation options discourage resident keys, allow a configured authenticator attachment, and mark the resulting credential mfa_only so it cannot be used as a first factor.
- `PKY-R04` Attestation verification parses the credential creation response, validates it against the stored session data via the WebAuthn handler, and deletes the session data on success; failure leaves the credential uncreated.
- `PKY-R05` When registering an additional credential for an existing user, creation options exclude already-registered credential IDs to prevent duplicate authenticators.
- `PKY-R06` Assertion options for passkeys use discoverable login (no allowed-credential list) unless a specific user is known; security-key (MFA) requests always restrict allowed credentials to the user's registered authenticators.
- `PKY-R07` Assertion verification requires a stored credential matching the credential ID and a WebAuthnSessionData record; unknown credentials and MFA-only credentials used outside an MFA context are rejected.
- `PKY-R08` On each successful assertion the credential's last_used_at, backup_eligible and backup_state are refreshed from authenticator flags, and the stored sign counter is updated.
- `PKY-R09` If both stored and received signature counters are non-zero, the received counter must be strictly greater than the stored one; equality or regression rejects the assertion as a cloned-authenticator signal.
- `PKY-R10` A credential carrying a custom user_handle uses that handle as the WebAuthn user ID during validation so discoverable logins resolve the correct user.
- `PKY-R11` WebAuthn session data is single-use - it is deleted after a successful attestation or assertion verification.

**Stories:**
- `PKY-UC01` [P1] User registers a new passkey (PKY-R01, PKY-R02, PKY-R04, PKY-R11)
  - Given a generation of creation options, when the authenticator returns a valid attestation response, then a WebauthnCredential is persisted and the session data is deleted
  - Given a second attestation for an already-registered authenticator, when options are generated, then the credential ID is excluded
- `PKY-UC02` [P1] User logs in with a passkey (discoverable) (PKY-R01, PKY-R06, PKY-R07, PKY-R08, PKY-R09)
  - Given assertion options without allowed credentials, when a valid assertion arrives, then the owning user is resolved and the credential counters update
  - Given a cloned authenticator replaying an old counter, when the assertion is verified, then it is rejected
- `PKY-UC03` [P2] User completes MFA with a security key (PKY-R03, PKY-R06, PKY-R07)
  - Given an mfa_only credential, when used in a first-factor assertion, then it is rejected; when used in the MFA step, then it is accepted

## credentials (CRD) - Password credentials, email passcodes and TOTP secrets - hashing, verification, attempt limits, expiry and delivery.
- **PasswordCredential**: id, user_id, password, tenant_id, created_at, updated_at
- **Passcode**: id, code, ttl, try_count, tenant_id, created_at, updated_at
- **OTPSecret**: id, user_id, secret, tenant_id
- States Passcode: issued -> verified | expired | attempts_exhausted
- `CRD-R01` Passwords are stored only as bcrypt hashes at cost 12; plaintext passwords are never persisted.
- `CRD-R02` Password verification accepts bcrypt hashes and Firebase-style $fbscrypt$ strings (scrypt-derived key plus AES-CTR-encrypted signer key), comparing derived keys in constant time.
- `CRD-R03` Passwords are limited to 72 bytes, the bcrypt input limit; longer input cannot be verified.
- `CRD-R04` Passcodes are generated as 6-digit numeric codes by default, optionally alphanumeric (ambiguous characters excluded) or a static code when configured; the plaintext code is only emailed, never stored.
- `CRD-R05` Each passcode is bcrypt-hashed before storage, carries a TTL in seconds from tenant config (default 300), and is tenant-scoped.
- `CRD-R06` Verifying a passcode bcrypt-compares the submitted value; each failure increments try_count and the third failure makes the passcode permanently unusable.
- `CRD-R07` A successful passcode verification deletes the passcode row, making it single-use; expired or exhausted passcodes are rejected before comparison.
- `CRD-R08` Sending a passcode renders subject/body from tenant email templates and language, and only dispatches through the configured email delivery when email delivery is enabled.
- `CRD-R09` Password recovery creates a PasswordCredential when none exists or updates the existing hash in place.
- `CRD-R10` TOTP secrets are stored per user and tenant; enrollment and verification follow the standard time-based OTP contract (secret plus time step).

**Stories:**
- `CRD-UC01` [P1] User logs in with password (CRD-R01, CRD-R02, CRD-R03)
  - Given a stored bcrypt hash, when the correct password is submitted, then verification succeeds
  - Given a $fbscrypt$ migrated hash, when the correct password is submitted, then the derived key comparison succeeds
  - Given a wrong password, when verification runs, then it fails with invalid credentials
- `CRD-UC02` [P1] User verifies an email passcode (CRD-R04, CRD-R05, CRD-R06, CRD-R07)
  - Given a sent passcode, when the correct code arrives before TTL expiry, then the passcode is deleted and verification succeeds
  - Given three wrong submissions, when the next attempt arrives, then the passcode is rejected as attempts exhausted
  - Given an expired passcode, when any code arrives, then it is rejected before comparison
- `CRD-UC03` [P2] User sets or recovers a password (CRD-R01, CRD-R09)
  - Given no password credential, when recovery runs, then a new bcrypt credential is created
  - Given an existing credential, when recovery runs, then only the hash is replaced

## sessions (SES) - Session JWTs, session persistence, cookie handling, idle timeout, revocation, logout and session-limit eviction.
- **Session**: id, user_id, session_id, user_agent, ip_address, expires_at, last_used, tenant_id
- **SessionJWTClaims**: sub, session_id, email, username, iat, exp, aud, iss, custom_template_claims
- States Session: active -> idle_expired | revoked | logged_out | limit_evicted | deleted
- `SES-R01` A session JWT carries sub=user ID, a fresh UUIDv4 session_id claim, email/username when present, iat, exp, audience and optional issuer; custom claims may be injected via the configured JWT template.
- `SES-R02` The session JWT lifetime equals the configured session lifespan (default 12h) measured from issuance; the cookie MaxAge mirrors that lifespan.
- `SES-R03` Cookie attributes (name, domain, HttpOnly, SameSite, Secure) come from tenant session config; the token is also accepted via Authorization Bearer header on validate.
- `SES-R04` A session row is persisted per login recording user agent, IP address, expiry and last_used; validation requires both a valid JWT signature and an existing session row.
- `SES-R05` Successful validation refreshes last_used; when idle_timeout is configured, a session idle longer than the timeout is deleted, the cookie is cleared, and a session.delete.passive_expire webhook fires.
- `SES-R06` idle_expires_at in the validate response is min(last_used + idle_timeout, JWT exp) and is omitted when idle timeout is disabled.
- `SES-R07` Logout deletes the session row and clears the cookie; the JWT itself remains cryptographically valid but fails validation because the session row is gone.
- `SES-R08` Users and admins can list active sessions and revoke individual sessions; revocation deletes the row so the JWT is immediately invalid.
- `SES-R09` A configurable maximum concurrent sessions evicts the oldest sessions when exceeded, firing session.delete.limit webhooks.
- `SES-R10` Session deletion paths emit typed webhook subtypes distinguishing flow issuance, explicit logout, self-service revocation, admin revocation, idle expiry and limit eviction.

**Stories:**
- `SES-UC01` [P1] Client validates a session cookie (SES-R01, SES-R04, SES-R05)
  - Given a valid JWT and live session row, when /sessions/validate is called, then claims, expiration, idle_expires_at and organizations are returned
  - Given a JWT whose session row was deleted, when validate is called, then is_valid=false
  - Given a session idle beyond idle_timeout, when validate is called, then the session is deleted, the cookie cleared and the response reports invalid
- `SES-UC02` [P1] User logs out (SES-R03, SES-R07, SES-R10)
  - Given an active session, when logout runs, then the session row is deleted, the cookie cleared and a session.delete.explicit webhook fires
- `SES-UC03` [P2] Session limit evicts oldest sessions (SES-R09, SES-R10)
  - Given max sessions configured and a new login exceeding the limit, when the session is created, then the oldest sessions are deleted with limit-eviction webhooks

## flows (FLW) - Flow engine state machines - flow lifecycle, CSRF tokens, states, actions, hooks, subflows and session issuance.
- **Flow**: id, name, state, tenant_id, csrf_token, stash, created_at, updated_at
- **FlowAction**: action_id, name, payload
- States Flow: created -> in_progress -> completed | expired | cancelled
- `FLW-R01` Flows are named state machines (login, registration, credential_onboarding, credential_usage, mfa_creation, mfa_usage, profile, device_trust, capabilities, token_exchange) composed of states, actions and hooks.
- `FLW-R02` Starting a flow returns a flow ID and a random 32-character CSRF token; every subsequent action call must present the matching CSRF token or it is rejected.
- `FLW-R03` Executing an action regenerates the CSRF token, so clients must use the token from the latest response.
- `FLW-R04` Each state exposes a fixed set of named actions (e.g. webauthn_generate_request_options, webauthn_verify_assertion_response, password_login, verify_passcode); actions not valid in the current state are rejected.
- `FLW-R05` Actions delegate to services (webauthn, password, passcode, TOTP) and stash intermediate results (user id, credentials, session data IDs) in the flow stash for later hooks.
- `FLW-R06` Hooks run at defined points (e.g. hook_issue_session, hook_send_passcode, hook_persist_webauthn_credential) and perform side effects like persisting users, issuing sessions or sending email.
- `FLW-R07` Complex flows are composed from subflows - credential usage, credential onboarding, user details, MFA and capabilities - so the same building blocks serve login, registration and profile updates.
- `FLW-R08` A completed login-type flow issues a session JWT via the session manager and sets the session cookie; the session issuance is a hook, not an action return value.
- `FLW-R09` Flow state and stash are persisted in the database per tenant, allowing multi-step ceremonies to survive across requests.
- `FLW-R10` The token_exchange flow exchanges a third-party OAuth code for a session using a dedicated rate limiter separate from interactive flows.

**Stories:**
- `FLW-UC01` [P1] User completes passwordless login through the flow API (FLW-R01, FLW-R02, FLW-R03, FLW-R04, FLW-R08)
  - Given a started login flow, when the client posts valid actions with the current CSRF token, then states advance until a session cookie is issued
  - Given a stale CSRF token, when an action is posted, then it is rejected and the client must refetch flow state
- `FLW-UC02` [P1] Registration flow onboards passkey and password (FLW-R05, FLW-R06, FLW-R07)
  - Given a registration flow, when passkey attestation and password actions succeed, then hooks persist the user, credential and session atomically in the flow transaction
- `FLW-UC03` [P2] MFA challenge during login (FLW-R04, FLW-R07)
  - Given a user with MFA enrolled, when password login succeeds, then the flow transitions to an MFA state requiring a passcode or security-key assertion before session issuance

## webhooks (WHK) - Webhook event taxonomy, config and database hooks, signed JWT payloads, delivery worker, failure disabling and expiry.
- **WebhookConfigHook**: url, events, timeout, enabled
- **WebhookDBHook**: id, url, events, failures, expire_at, tenant_id
- **WebhookEvent**: name, payload
- **JobData**: token, evt
- States WebhookDBHook: active -> disabled_by_failures | expired
- `WHK-R01` Events follow a dotted taxonomy - user.*, email.send, session.* - where session events carry subtypes for creation and deletion causes (flow, admin, explicit, logout, revoke, passive_expire, limit).
- `WHK-R02` Hooks come from two sources merged at trigger time: static config hooks and database webhook rows scoped to the tenant; DB hooks are loaded fresh on every trigger so changes apply without restart.
- `WHK-R03` Event matching is prefix-based - a hook subscribed to "session" receives all session.* events, and "session.delete" receives all deletion subtypes.
- `WHK-R04` Each trigger generates a signed JWT containing sub "hanko webhooks", iat, 5-minute expiry, audience (session audience or WebAuthn RP ID), the event name under "evt" and the event payload under "data"; the token is signed with the tenant's JWK.
- `WHK-R05` Delivery is a POST of JSON JobData {token, evt} to the hook URL with Content-Type application/json and a default 10-second timeout.
- `WHK-R06` Delivery runs asynchronously in a worker goroutine fed by a per-trigger channel; Trigger returns without waiting for HTTP completion.
- `WHK-R07` On delivery failure a database hook's failure counter increments; exceeding 5 failures disables the hook, while a successful delivery resets the counter to zero.
- `WHK-R08` When webhook time expiration is allowed, hooks past their expire_at (default horizon 30 days) are disabled before delivery is attempted.
- `WHK-R09` Disabled or expired hooks are skipped silently; IsEnabled gates every delivery attempt.
- `WHK-R10` user.* events re-fetch the user before triggering so webhook consumers receive the post-change state; email.send events carry the rendered subject and bodies.

**Stories:**
- `WHK-UC01` [P1] Session creation notifies subscribers (WHK-R01, WHK-R02, WHK-R04, WHK-R05)
  - Given a hook subscribed to session.create, when a login flow issues a session, then a POST arrives with a signed JWT whose evt is session.create.flow and data describes the session
- `WHK-UC02` [P1] Failing endpoint gets disabled (WHK-R05, WHK-R07, WHK-R09)
  - Given a DB webhook whose endpoint always errors, when 6 deliveries fail, then the hook is disabled and subsequent events are skipped
  - Given a later successful delivery before the threshold, when it succeeds, then the failure counter resets
- `WHK-UC03` [P2] Admin manages webhook endpoints (WHK-R02, WHK-R03)
  - Given an admin creates a DB webhook for user.*, when a user is created, then only matching hooks receive the event

## Non-functional
- `NF01` Passwords and passcodes are stored only as bcrypt hashes (cost 12); passcodes are never persisted in plaintext.
- `NF02` Password verification accepts bcrypt hashes and Firebase-style $fbscrypt$ hashes (scrypt + AES-CTR signer key), comparing derived keys in constant time.
- `NF03` WebAuthn ceremonies persist ephemeral session data that is deleted after a successful verification.
- `NF04` Session JWTs are signed by tenant-scoped JWKs; verification requires both a valid signature and an existing session record.
- `NF05` Webhook payloads are delivered as POSTs with a 10-second default timeout; delivery failures increment a failure counter that disables the hook after 5 failures.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream teamhanko/hanko at commit dc2997908f77b4648d3fe7940c39c1ead2d09e7d on the main branch.
- `A02` Multi-tenancy is enabled per tenant config; all rules apply within a single tenant boundary.
- `A03` Flow API v1 is the primary auth surface; the management/admin API is described only where it intersects user, session and webhook lifecycle.
- `A04` TOTP is implemented as a credential service but its enrollment/usage flow states are summarized under credentials.

## Constraints
- **team**: teamhanko maintainers and community contributors
- **deadline**: na: open-source service with rolling releases
- **budget_monthly**: na: self-hosted open-source deployment
- **infra_allowed**: ['PostgreSQL', 'optional Redis for flow locker and rate limiting', 'SMTP email server', 'Docker Compose (deploy/docker-compose)', 'Kubernetes via deploy/k8s manifests']
- **infra_forbidden**: ['SQLite-only persistence', 'external SaaS as sole authentication backend']

## Technical plan
- **api**: Go 1.x backend (backend/) exposing REST APIs: flow API, management/admin API, sessions validate; labstack/echo v4
- **database**: PostgreSQL via pgx/v5 (backend/persistence), schema-per-tenant selection
- **cache**: optional Redis for flow locker store and distributed rate limiting; in-memory fallback
- **crypto**: WebAuthn ceremonies (go-webauthn style), bcrypt/scrypt password hashes, JWK-signed session JWTs
- **email**: SMTP client for passcode and notification emails
- **webhooks**: per-trigger worker goroutines delivering signed JSON POSTs
- `D01` Validate sessions with both a tenant-JWK-signed JWT and an existing session row
  - because: NF04 and SES rules require revocation by deleting the row even while the JWT remains cryptographically valid
  - rejected: stateless JWT-only validation with no server-side session record
  - accepted_loss: every session validation costs a database lookup
  - revisit_when: session lookup latency becomes a measured bottleneck
- `D02` Model authentication as persistent server-side flow state machines with per-execution CSRF tokens
  - because: FLW rules require resumable multi-step ceremonies (login, registration, MFA) that survive redirects and SDK clients
  - rejected: stateless token-per-step API without server-side flow state
  - accepted_loss: flow rows accumulate and need expiry cleanup
  - revisit_when: flow volume makes cleanup or storage a problem
- `D03` Store passwords and email passcodes only as bcrypt hashes (cost 12), never plaintext
  - because: NF01 and CRD rules forbid persisting secrets in plaintext; passcodes are also single-use
  - rejected: plaintext or reversible storage of passcodes
  - accepted_loss: passcode verification requires a hash comparison per attempt
  - revisit_when: bcrypt cost must be raised for new compliance requirements
- `D04` Deliver webhooks fire-and-forget through per-trigger workers with failure counting that disables hooks
  - because: NF05 and WHK rules require bounded retries and automatic disabling after 5 consecutive failures
  - rejected: synchronous webhook delivery inside the request path
  - accepted_loss: webhook loss is possible once a hook is disabled
  - revisit_when: consumers need guaranteed delivery semantics
- `D05` Persist ephemeral WebAuthn session data (challenge, allowed credentials) that is deleted after one successful verification
  - because: NF03 requires single-use ceremony data to prevent replay
  - rejected: reusable or stateless challenge storage
  - accepted_loss: abandoned ceremonies leave rows until expiry
  - revisit_when: expiry cleanup becomes measurable overhead

## Data model
- **User**: id, public_id, tenant_id, emails, username, metadata, created_at, updated_at
  - user_id -> Email (one-to-many)
  - user_id -> Username (one-to-many)
  - user_id -> Identity (one-to-many)
  - user_id -> UserMetadata (one-to-many)
  - user_id -> PasswordCredential (one-to-many)
  - user_id -> OTPSecret (one-to-many)
  - user_id -> WebauthnCredential (one-to-many)
  - user_id -> Session (one-to-many)
- **Email**: id, user_id, address, primary, verified
  - user_id -> User (many-to-one)
- **Username**: id, user_id, username
  - user_id -> User (many-to-one)
- **Identity**: user_id, provider_id
  - user_id -> User (many-to-one)
- **UserMetadata**: user_id, key, value
  - user_id -> User (many-to-one)
- **PasswordCredential**: id, user_id, password, tenant_id, created_at, updated_at
  - user_id -> User (many-to-one)
- **Passcode**: id, code, ttl, try_count, tenant_id, created_at, updated_at
- **OTPSecret**: id, user_id, secret, tenant_id
  - user_id -> User (many-to-one)
- **WebauthnCredential**: id, user_id, public_key, attestation_type, transports, backup_eligible, backup_state, sign_count, user_handle, mfa_only, last_used_at, tenant_id
  - user_id -> User (many-to-one)
- **WebauthnSessionData**: id, challenge, operation, allowed_credential_ids, user_id, expires_at, tenant_id
  - user_id -> User (many-to-one)
- **Session**: id, user_id, session_id, user_agent, ip_address, expires_at, last_used, tenant_id
  - user_id -> User (many-to-one)
- **SessionJWTClaims**: sub, session_id, email, username, iat, exp, aud, iss, custom_template_claims
- **WebhookConfigHook**: url, events, timeout, enabled
- **WebhookDBHook**: id, url, events, failures, expire_at, tenant_id
- **WebhookEvent**: name, payload
- **JobData**: token, evt
- **Flow**: id, name, state, tenant_id, csrf_token, stash, created_at, updated_at
- **FlowAction**: action_id, name, payload

## Contracts
- Contract `flow_api` [http] flows -> users -> passkeys -> credentials -> sessions (FLW-R01, FLW-R02, FLW-R03, FLW-R04, FLW-R05, FLW-R06, FLW-R07, FLW-R08, FLW-R09, FLW-R10)
  - idempotency: flow actions are guarded by per-execution CSRF tokens; retried requests with stale tokens are rejected
- Contract `session_validation` [http] sessions -> app clients (SES-R01, SES-R02, SES-R03, SES-R04, SES-R05, SES-R06, SES-R07, SES-R08, SES-R09, SES-R10)
  - idempotency: validation is a pure read; repeated calls are safe
- Contract `passcode_email` [job] credentials -> SMTP email server (CRD-R01, CRD-R02, CRD-R03, CRD-R04, CRD-R05, CRD-R06, CRD-R07, CRD-R08, CRD-R09, CRD-R10)
  - idempotency: each passcode row is single-use; resending issues a new passcode
  - on_failure: SMTP failure leaves the passcode unverified until TTL expiry; the user can request a new one
- Contract `webhook_delivery` [event] webhooks -> webhook consumer endpoints (WHK-R01, WHK-R02, WHK-R03, WHK-R04, WHK-R05, WHK-R06, WHK-R07, WHK-R08, WHK-R09, WHK-R10)
  - idempotency: payloads carry a job token; consumers may dedupe on it
  - on_failure: delivery failures increment the hook failure counter; DB hooks disable after more than 5 consecutive failures

---
Gate status: OK
