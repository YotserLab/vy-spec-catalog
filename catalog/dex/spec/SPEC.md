# Spec (generated; do not edit)

**OpenID Connect identity provider that federates end users to upstream identity providers and issues OAuth2/OIDC tokens to relying-party clients.**  (size M)

**Users:** end_user: Person who authenticates through dex via a connector (local password DB, OAuth2/OIDC, SAML, LDAP and others); client_app: OAuth2/OIDC relying party, confidential or public, that requests authorization codes, tokens and introspection; connector_admin: Operator who configures connectors, static passwords, clients and sessions through the config file or the gRPC admin API; upstream_idp: External identity provider that dex delegates authentication to and refreshes identity claims from; resource_server: API that protects resources and calls the introspection endpoint to validate tokens; system: Storage backend implementations and internal collectors that satisfy the storage contract

**Scope:** connector types, credential verification and per-connector grant-type restrictions; authorization request parsing and validation, connector selection, consent and approval; token endpoint grants (authorization_code, refresh_token, password, device_code, client_credentials, token-exchange and ID-JAG); ID/access token claims, scopes, audience rules, introspection and refresh-token rotation; browser sessions, per-client SSO sharing, RP-initiated logout and back-channel logout notifications; device authorization flow (RFC 8628); storage backends, entities, garbage collection, static overlays and the gRPC admin API surface

**Out of scope:** per-provider claim-mapping internals of each upstream connector beyond the shared contract; MFA factor enrollment ceremonies (TOTP/WebAuthn UX) beyond client chain policy and storage; web UI templates, themes and branding; signing backend internals (local keys, Vault) beyond rotation and verification semantics; OIDC discovery document field-by-field contents

## connectors (CON) - Upstream identity provider connectors, the local password database, credential verification, group filtering and per-connector grant restrictions.
- **Connector**: id, type, name, resource_version, config, grant_types
- **Password**: email, hash, hash_from_env, username, name, preferred_username, email_verified, user_id, groups
- States Connector: defined -> resolved -> serving | failed
- States Password: stored -> authenticating -> active | revoked
- `CON-R01` Connector types come from a fixed registry - local password DB, ldap, oidc, oauth, saml (with a samlExperimental alias), github, gitlab, google, microsoft, linkedin, gitea, openshift, keystone, authproxy, atlassian-crowd, bitbucket-cloud and test mocks.
- `CON-R02` A connector implements one mechanism - PasswordConnector for username+password login, CallbackConnector for OAuth2-style redirects, or SAMLConnector for the HTTP POST binding - and may additionally implement RefreshConnector to re-read identity on refresh.
- `CON-R03` Requested OIDC scopes translate to connector scopes - offline_access asks the upstream for a refresh token and groups asks for group claims.
- `CON-R04` A connector's grantTypes restricts which grants it may serve; empty allows all of authorization_code, refresh_token, implicit, password, device_code and token-exchange.
- `CON-R05` A client's allowedConnectors restricts which connectors it may authenticate through; empty allows all, and both checks run on every token request so tightened config revokes future use.
- `CON-R06` Local password login looks up accounts by case-insensitive email and verifies bcrypt hashes whose cost must be at least the bcrypt default and at most 16.
- `CON-R07` Static connectors, static passwords and static clients shadow stored entries with the same id/email, are preferred on reads, and reject every write.
- `CON-R08` A user who authenticates upstream but belongs to none of the connector's required groups is rejected with HTTP 403 and a generic not-in-required-groups page.
- `CON-R09` Connectors distinguish upstream unavailability (retryable server error) from credential rejection (access_denied or invalid_grant) so clients do not retry bad credentials forever.
- `CON-R10` When the upstream reports the user deleted or disabled, refresh returns invalid_grant so the client performs a fresh login instead of retrying.
- `CON-R11` ConnectorData (upstream tokens and claims needed for refresh and upstream logout) is never exposed to end users, clients or the API.
- `CON-R12` The browser session stores only the connector's LogoutSessionData, never the full connector data, so upstream credentials stay out of the session record.
- `CON-R13` Opened connector instances are cached by ID and reopened when the stored resourceVersion changes; a connector whose config fails to resolve is unavailable.
- `CON-R14` The local password connector's refresh rejects tokens whose user was deleted or whose stored UserID no longer matches the email's current UserID, mapping both to a user-revoked error.
- `CON-R15` Email is the password account's identifier and is treated case-insensitively; storage backends that cannot store '@' or '.' in IDs must map it.

**Stories:**
- `CON-UC01` [P1] End user logs in through a federated connector (CON-R02, CON-R03, CON-R08)
  - Given an OIDC connector and a user in a required group, when the callback returns a valid identity, then the login is finalized and the flow continues to consent
  - Given a user in none of the required groups, when authentication succeeds upstream, then the user sees a 403 not-in-required-groups page
  - Given a SAML connector, when the IdP POSTs a response whose InResponseTo does not match the auth request, then authentication fails
- `CON-UC02` [P1] End user logs in with a local password account (CON-R06, CON-R14, CON-R15)
  - Given a stored bcrypt hash with acceptable cost and the correct password, when the user submits the login form, then an identity with the stored groups is produced
  - Given a wrong password or unknown email, when the user submits the form, then the form re-renders with an error and no session is created
  - Given the password was deleted after a refresh token was issued, when the client refreshes, then the grant returns invalid_grant
- `CON-UC03` [P2] Operator restricts which connectors a client and a grant may use (CON-R04, CON-R05)
  - Given a client with allowedConnectors naming only connector A, when a request arrives with connector_id B, then the authorization request is rejected
  - Given a connector whose grantTypes excludes password, when a password grant targets it, then the token endpoint rejects the request
- `CON-UC04` [P2] Client uses the resource owner password grant against the configured password connector (CON-R02, CON-R09)
  - Given oauth2.passwordConnector configured, when a client posts username and password with openid scope, then tokens are issued on success and access_denied on bad credentials
  - Given the password connector is an OAuth-style connector, when the password grant is attempted, then the request fails as an invalid connector type
- `CON-UC05` [P3] Operations team diagnoses upstream IdP outages (CON-R09, CON-R10)
  - Given the upstream IdP is unreachable during refresh, when the client retries, then the server returns a retryable error rather than invalid_grant
  - Given the upstream reports the user disabled, when the client refreshes, then invalid_grant prompts a new login

## clients (CLI) - OAuth2 client registration data, authorization request validation, connector selection, consent, MFA chain policy and cross-client audience trust.
- **Client**: id, secret, redirect_uris, post_logout_redirect_uris, backchannel_logout_uri, refresh_token_lifetime, trusted_peers, public, name, logo_url, allowed_connectors, mfa_chain, sso_shared_with, client_credentials_claims
- **AuthRequest**: id, client_id, response_types, scopes, redirect_uri, nonce, state, force_approval_prompt, prompt, max_age, auth_time, expiry, logged_in, claims, connector_id, connector_data, pkce, hmac_key, mfa_validated
- States AuthRequest: pending -> authenticated -> mfa_pending -> consent_pending -> approved -> issued | rejected | expired
- `CLI-R01` client_id must resolve to a stored or static client; an unknown ID produces a displayed HTML error and is never redirected to the client.
- `CLI-R02` redirect_uri must exactly equal a registered redirectURIs entry; a public client with no registered URIs additionally accepts only the out-of-band URN, the device callback path, or http loopback URIs.
- `CLI-R03` An invalid client_id, unregistered redirect_uri or disallowed connector selection is shown as an HTML error page, never redirected to the client.
- `CLI-R04` scope must contain openid; the recognized set is openid, offline_access, email, profile, groups, federated:id and audience:server:client_id:<peer>, anything else yields invalid_scope.
- `CLI-R05` A cross-client audience scope is honored only when the peer client lists the requester in trustedPeers; a client implicitly trusts itself.
- `CLI-R06` code_challenge_method defaults to plain when absent, must be one of the configured methods (default S256 and plain), and PKCE can be enforced server-wide.
- `CLI-R07` response_type accepts combinations of code, id_token and token drawn from the server-enabled set; token alone is invalid, implicit types require nonce, and token with the out-of-band redirect is rejected.
- `CLI-R08` An optional connector_id must name an existing connector allowed for the client and permitted for the derived grant type - device callback maps to device_code, implicit types to implicit, everything else to authorization_code.
- `CLI-R09` prompt accepts none, login, consent and select_account; approval_prompt=force or prompt=consent forces the approval screen and max_age must be a non-negative integer.
- `CLI-R10` prompt=none never renders login, MFA or consent; it either issues silently or redirects with login_required, interaction_required or consent_required.
- `CLI-R11` Consent is skipped when disabled server-wide or when previously granted scopes cover the requested ones with openid excluded; approval records the granted scopes on the user identity.
- `CLI-R12` A client may declare an ordered MFA chain of configured authenticator IDs; an empty chain falls back to the server default and unknown IDs fail config validation.
- `CLI-R13` refreshTokenLifetime must be standalone or session; any other value fails configuration validation.
- `CLI-R14` Public clients cannot use the client_credentials grant and cannot hold ID-JAG policies, and every ID-JAG audienceClientIDs entry must appear in allowedAudiences.
- `CLI-R15` post_logout_redirect_uri must exactly match a client's registered postLogoutRedirectURIs and requires a valid id_token_hint.

**Stories:**
- `CLI-UC01` [P1] Client application runs the authorization code flow (CLI-R01, CLI-R02, CLI-R04, CLI-R07)
  - Given a registered confidential client and a matching redirect_uri, when the browser hits /auth with code response_type and openid scope, then an auth request is stored and login begins
  - Given an unregistered redirect_uri, when the request arrives, then an HTML error is displayed and nothing is redirected
  - Given response_type token without nonce or with the oob redirect, when the request arrives, then it is rejected with invalid_request
- `CLI-UC02` [P1] End user reviews and approves client scopes (CLI-R11)
  - Given skipApprovalScreen disabled and no prior consent, when the user finishes login, then the approval screen lists the requested scopes
  - Given the user approves, when the consent is persisted, then a later request for a subset of those scopes skips the screen
  - Given approval_prompt=force, when the user already consented, then the approval screen is shown again
- `CLI-UC03` [P2] Trusted peer requests tokens audienced to another client (CLI-R04, CLI-R05)
  - Given client B lists client A in trustedPeers, when A requests scope audience:server:client_id:B, then the ID token audience includes B and azp is A
  - Given B does not trust A, when A requests the same scope, then the request fails with invalid_scope
- `CLI-UC04` [P2] Native or browserless public client authenticates (CLI-R02, CLI-R06)
  - Given a public client with no registered URIs, when it uses http://localhost:8080/callback or the oob URN, then the redirect is accepted
  - Given PKCE enforced globally, when a request lacks code_challenge, then it is rejected with invalid_request
- `CLI-UC05` [P3] Client enforces MFA during login (CLI-R12)
  - Given a client with mfaChain [totp], when a user without a confirmed factor reaches dispatch, then the flow redirects to MFA enrollment or verification
  - Given a client with no mfaChain and no server default, when login completes, then no MFA step runs

## tokens (TOK) - Token endpoint grants, ID and access token claims, refresh-token lifecycle and rotation, client credentials, token exchange and introspection.
- **AuthCode**: id, client_id, redirect_uri, nonce, scopes, connector_id, connector_data, claims, expiry, session_id, auth_time, pkce
- **RefreshToken**: id, token, obsolete_token, created_at, last_used, client_id, connector_id, connector_data, claims, scopes, nonce
- **RefreshTokenRef**: id, client_id, created_at, last_used, session_id
- **OfflineSessions**: user_id, conn_id, refresh, connector_data
- **Keys**: signing_key, signing_key_pub, verification_keys, next_rotation
- States AuthCode: issued -> redeemed | expired
- States RefreshToken: issued -> active -> rotated -> expired | revoked
- `TOK-R01` An authorization code is single-use - redemption deletes it atomically before minting, so a concurrent second redemption fails with invalid_grant.
- `TOK-R02` Code exchange requires client authentication, a non-expired code bound to that client, the same redirect_uri as the authorization request, and a valid PKCE code_verifier when a challenge was stored.
- `TOK-R03` Every token response includes an access token; an ID token is added only when openid was requested, and a refresh token only under TOK-R06.
- `TOK-R04` ID token claims are scope-gated - email adds email and email_verified, profile adds name and preferred_username, groups adds groups, federated:id adds federated_claims - and nonce, auth_time and sid are carried from the authorization.
- `TOK-R05` The ID token audience contains the client ID plus trusted peer IDs named by cross-client scopes, azp is set when more than one audience exists, sub encodes the userID+connectorID pair, and at_hash/c_hash bind the access token and code.
- `TOK-R06` A refresh token is issued only when the connector implements refresh, allows the refresh_token grant, and the client requested offline_access.
- `TOK-R07` With rotation enabled each refresh replaces the token secret; the previous token stays redeemable only inside the configured reuse interval and then returns the rotated token - later reuse fails as invalid_grant.
- `TOK-R08` Refresh tokens expire by absolute lifetime from creation and/or inactivity window from last use, each disabled when zero; expired or revoked lookups return invalid_grant.
- `TOK-R09` A refresh token presented by a client other than the one it was issued to is rejected as claimed-by-another-client and answered with invalid_grant.
- `TOK-R10` A refresh request may narrow scopes but never widen beyond the originally authorized set; omitted scopes default to the original set.
- `TOK-R11` With sessions enabled, refresh resolves identity from stored UserIdentity claims without calling upstream; without sessions it calls the connector's Refresh with stored connector data.
- `TOK-R12` An upstream invalid_grant or a user-revoked signal during refresh maps to invalid_grant so clients start a new login instead of retrying.
- `TOK-R13` client_credentials requires a confidential client, issues tokens whose subject is the client ID, never issues refresh tokens, and rejects the offline_access and federated:id scopes.
- `TOK-R14` Token exchange (RFC 8693) requires connector_id naming a connector that verifies subject tokens; subject_token_type must be an ID or access token and requested_token_type defaults to access token or may request an ID token, returning a single token plus issued_token_type.
- `TOK-R15` Introspection reports active=false with HTTP 200 for unknown, expired, revoked or wrong-secret tokens; for clients with refreshTokenLifetime=session it also reports inactive when the token's sid names an ended session.

**Stories:**
- `TOK-UC01` [P1] Client redeems an authorization code for tokens (TOK-R01, TOK-R02, TOK-R03, TOK-R05)
  - Given a valid code, client credentials, matching redirect_uri and PKCE verifier, when the client posts to /token, then access, ID and optionally refresh tokens are issued
  - Given the same code redeemed twice, when the second request arrives, then it fails with invalid_grant
  - Given a code issued to client A, when client B presents it, then it fails with invalid_grant
- `TOK-UC02` [P1] Client refreshes an access token (TOK-R06, TOK-R07, TOK-R08, TOK-R10, TOK-R11)
  - Given a valid refresh token and offline_access originally granted, when the client refreshes with a narrower scope, then new tokens are issued with the narrowed scopes
  - Given a refresh requesting a scope outside the original set, when the request arrives, then it fails with invalid_request
  - Given rotation enabled and reuse interval elapsed, when the old token is replayed, then it fails with invalid_grant
- `TOK-UC03` [P2] Confidential client obtains machine tokens (TOK-R13)
  - Given a confidential client posting client_credentials with profile scope, when the grant runs, then tokens carry the client ID as subject and no refresh token
  - Given a public client attempting client_credentials, when the grant runs, then it fails with unauthorized_client
  - Given offline_access requested, when the grant runs, then it fails with invalid_scope
- `TOK-UC04` [P2] Client exchanges a subject token for a new token (TOK-R14)
  - Given a valid ID token subject_token and connector_id of a verifying connector, when the client requests an access token, then a single access token with issued_token_type is returned
  - Given an unsupported subject_token_type, when the request arrives, then it fails with invalid_request
- `TOK-UC05` [P3] Resource server introspects a token (TOK-R15)
  - Given an expired access token, when a resource server posts it to /token/introspect, then the response is HTTP 200 with active=false
  - Given a session-bound client's token whose session ended, when it is introspected, then it reports active=false even before token expiry

## sessions (SES) - Browser auth sessions, per-client SSO sharing, consent persistence, account locking, RP-initiated logout and back-channel logout notifications.
- **AuthSession**: id, secret, user_id, connector_id, client_states, connector_data, created_at, last_activity, ip_address, user_agent, absolute_expiry, idle_expiry, logout_state
- **ClientAuthState**: authenticated_at, last_activity, last_token_issued_at, via_sso
- **LogoutState**: post_logout_redirect_uri, state, client_id, connector_id, connector_state
- **UserIdentity**: user_id, connector_id, claims, consents, mfa_secrets, webauthn_credentials, created_at, last_login, blocked_until
- States AuthSession: issued -> active -> expired -> deleted
- States UserIdentity: created -> active -> locked -> deleted
- `SES-R01` A session is one signed-in browser identified by a random ID plus a random secret; the cookie carries both encrypted, is HttpOnly, SameSite=Lax and Secure on https, and is scoped to the issuer path.
- `SES-R02` The cookie secret is compared in constant time; undecodable cookies, secret mismatches and unknown or expired sessions are cleared and treated as anonymous.
- `SES-R03` Sessions expire at an absolute lifetime from creation and an idle timeout from last activity; presenting an expired session deletes it immediately.
- `SES-R04` A login on a browser holding a session for the same user and connector updates that session; a session for a different user or connector is deleted and replaced.
- `SES-R05` Each client in a session records authenticatedAt, lastActivity and lastTokenIssuedAt, and token issuance refreshes the session idle expiry.
- `SES-R06` SSO reuse requires the source client's ssoSharedWith to name the target client or "*", or the server default "all" when unset; an explicit empty list shares with no one and SSO-derived states never act as sources, preventing transitive chains.
- `SES-R07` Tokens carry sid naming the issuing session; sid records origin and is carried unchanged across refreshes even after the session ends.
- `SES-R08` RP-initiated logout is authorized by the session cookie, not id_token_hint; a hint matching user, connector and sid skips confirmation while any other hint or a hint-less GET requires user confirmation.
- `SES-R09` post_logout_redirect_uri must exactly match the client's registered postLogoutRedirectURIs and requires id_token_hint; logout without a live session still honors a valid redirect.
- `SES-R10` Logout revokes refresh tokens only for clients whose refreshTokenLifetime is session; standalone clients keep their tokens working after logout.
- `SES-R11` Ending a session posts a signed logout token with a 2-minute lifetime and the backchannel-logout event to each participating client's registered URI; delivery is best-effort with a 5-second timeout, no retries and redirects refused.
- `SES-R12` Upstream logout runs through connectors implementing logout interfaces; stateful connectors validate the callback cryptographically and a failed validation keeps the session, while an upstream-reported failed logout still ends the local session.
- `SES-R13` LogoutState is one-shot - the callback consumes it only if it still equals the stored value, so a stale callback cannot complete a newer logout attempt.
- `SES-R14` Sessions, sid claims, persisted consent, MFA and account locking exist only when the sessions feature is enabled.
- `SES-R15` Administrative session deletion or termination notifies back-channel clients and revokes every refresh token the user holds on that connector, broader than RP-initiated logout.

**Stories:**
- `SES-UC01` [P1] Browser login creates or continues a session (SES-R01, SES-R02, SES-R03, SES-R04)
  - Given no session cookie, when a user completes login, then a new AuthSession is stored and an encrypted cookie is set
  - Given a live session for the same user and connector, when the user logs in again, then the same session is updated and the cookie renewed
  - Given a cookie whose secret does not match storage, when any session-trusting path runs, then the cookie is cleared and the user is anonymous
- `SES-UC02` [P1] User authenticated to one client is silently authorized for a sharing client (SES-R06, SES-R07)
  - Given client A shares with "*" and the user has a direct auth state on A, when the user authorizes client B on the same connector, then B is issued without re-authentication
  - Given B's state was derived via SSO, when the user authorizes client C, then C is not covered by B's derived state
  - Given client A has an explicit empty ssoSharedWith, when the user authorizes B, then full authentication is required
- `SES-UC03` [P1] User logs out through an RP (SES-R08, SES-R09, SES-R10, SES-R12, SES-R13)
  - Given a live session and an id_token_hint matching it, when the RP calls /logout with a registered post_logout_redirect_uri, then the session ends and the browser is redirected with state echoed
  - Given a hint for a different session, when /logout is called, then the user must confirm before the session ends
  - Given a session-bound client and a standalone client, when logout completes, then only the session-bound client's refresh tokens are revoked
  - Given a SAML connector, when the upstream callback fails signature validation, then the Dex session is kept
- `SES-UC04` [P2] Relying parties learn about session termination (SES-R11, SES-R15)
  - Given a session with two clients having backchannel_logout_uri, when the session is deleted via the admin API, then each client receives a signed logout token POST and all user refresh tokens on the connector are revoked
  - Given a client without backchannel_logout_uri, when the session ends, then no notification is attempted for it
- `SES-UC05` [P2] Locked account is refused at login and refresh (SES-R14)
  - Given a stored identity whose blocked_until is in the future, when the user authenticates, then login is rejected with an account-locked error
  - Given the same locked identity and a valid refresh token, when the client refreshes, then the grant returns invalid_grant naming the lock expiry

## device (DEV) - OAuth2 device authorization grant (RFC 8628) - device code issuance, user code verification, browser authorization and polling token retrieval.
- **DeviceRequest**: user_code, device_code, client_id, client_secret, scopes, expiry
- **DeviceToken**: device_code, status, token, expiry, last_request_time, poll_interval_seconds, pkce
- States DeviceToken: pending -> complete | expired
- `DEV-R01` The device code endpoint authenticates the client and returns device_code, user_code, verification URIs, expires_in and a 5-second poll interval; a request without scope defaults to openid.
- `DEV-R02` User codes are 8 characters from a vowel-free alphabet formatted XXXX-XXXX, and verification accepts case, separator and whitespace variations.
- `DEV-R03` Entering a valid user code redirects into the normal authorization flow with the device callback as redirect_uri, and the client_secret is never placed in that browser redirect.
- `DEV-R04` The device callback redeems the auth code only when it was issued to the same client and a redirect whose path ends with the device callback path; mismatches are rejected to prevent cross-client token theft.
- `DEV-R05` Polling a pending device returns authorization_pending; polls faster than the interval return slow_down and raise the interval by 5 seconds; expired codes return expired_token.
- `DEV-R06` A completed device token returns the stored token response only after PKCE code_verifier verification, and a device token can complete only once.
- `DEV-R07` Device requests and device tokens share the configured requests-valid-for lifetime, defaulting to 5 minutes, and are garbage-collected after expiry.

**Stories:**
- `DEV-UC01` [P1] Device completes the authorization code flow through a browser (DEV-R01, DEV-R03, DEV-R04, DEV-R05, DEV-R06)
  - Given an authenticated client posting to /device/code, when the request is valid, then a device_code and user_code are issued with a 5-minute expiry
  - Given the user enters the user code and authorizes in the browser, when the device polls with the device_code, then the stored token response is returned once
  - Given an auth code issued to a different client or a non-device redirect, when the device callback runs, then it is rejected
- `DEV-UC02` [P2] Device polls within the required interval (DEV-R05)
  - Given a pending device polled before its interval elapsed, when the token endpoint receives the poll, then it returns slow_down and increases the poll interval by 5 seconds
  - Given a device polled after expiry, when the request arrives, then it returns expired_token
- `DEV-UC03` [P3] Operator reviews device flow constraints (DEV-R02, DEV-R07)
  - Given a user typing the code lowercase without the dash, when verification runs, then it matches the stored XXXX-XXXX code
  - Given a device request older than the configured lifetime, when the user tries to verify, then it is treated as invalid or expired

## storage (STR) - Storage backend contract, supported engines, entity catalog, atomic update semantics, garbage collection, static overlays and the gRPC admin API.
- **AuthRequest**: id, client_id, response_types, scopes, redirect_uri, nonce, state, expiry, logged_in, claims, connector_id, pkce, hmac_key
- **AuthCode**: id, client_id, redirect_uri, scopes, connector_id, claims, expiry, session_id
- **Client**: id, secret, redirect_uris, public
- **RefreshToken**: id, token, obsolete_token, client_id, connector_id, claims, scopes
- **Password**: email, hash, user_id, groups
- **OfflineSessions**: user_id, conn_id, refresh, connector_data
- **UserIdentity**: user_id, connector_id, claims, consents, blocked_until
- **AuthSession**: id, secret, user_id, connector_id, client_states, absolute_expiry, idle_expiry
- **Connector**: id, type, name, resource_version, config, grant_types
- **DeviceRequest**: user_code, device_code, client_id, scopes, expiry
- **DeviceToken**: device_code, status, token, expiry, poll_interval_seconds
- **Keys**: signing_key, verification_keys, next_rotation
- `STR-R01` Supported storage backends are memory, sqlite3, postgres, mysql, etcd and kubernetes CRDs, with two SQL ORM stacks selectable by feature flag, and every backend must pass the same conformance suite.
- `STR-R02` The storage contract requires atomic compare-and-swap updates through updater functions that may be retried and must not read storage inside the updater.
- `STR-R03` Updaters must modify fields on the old object rather than construct new structs, so fields added in later versions survive updates.
- `STR-R04` Garbage collection deletes expired auth requests, auth codes, device requests, device tokens and auth sessions on a configurable interval defaulting to 5 minutes.
- `STR-R05` Object IDs are 16-character lowercase base32 random strings beginning with a letter for Kubernetes-name safety; device codes are 32 characters and user codes 8 vowel-free characters.
- `STR-R06` Static config entries for clients, passwords and connectors are read-only overlays - reads prefer them over stored duplicates and writes targeting them fail.
- `STR-R07` MFA secrets and WebAuthn credentials are stored without application-level encryption; encryption at rest is delegated to the storage backend or disk.
- `STR-R08` Signing keys rotate on schedule and retired keys remain as verification keys until their expiry so previously issued tokens still verify.
- `STR-R09` Offline sessions, user identities and auth sessions are keyed by user and connector pairs so the same upstream user under different connectors stays distinct.
- `STR-R10` Every backend exposes a health check that writes and deletes a short-lived auth request to prove the store is usable.
- `STR-R11` The gRPC admin API exposes CRUD for clients, passwords, connectors, auth sessions, user identities, refresh tokens and MFA devices, plus consent revocation and password verification.

**Stories:**
- `STR-UC01` [P1] A storage backend proves conformance before deployment (STR-R01, STR-R02, STR-R03)
  - Given any supported backend, when the conformance suite runs, then CRUD, atomic updates, timezone handling, keys rotation data and garbage collection behave identically
  - Given an updater retried by the backend on conflict, when it runs twice, then it produces the same result because it never reads storage
- `STR-UC02` [P2] Expired flow artifacts are collected automatically (STR-R04, STR-R10)
  - Given auth requests, codes, device entries and sessions past expiry, when the collector runs, then they are deleted and a health check confirms the backend still works
- `STR-UC03` [P2] Operator pins resources through static config (STR-R06)
  - Given a static client whose ID also exists in storage, when a client is read, then the static definition wins and updates to it fail
  - Given a dynamic client not in static config, when the admin API updates it, then the change persists
- `STR-UC04` [P3] Operator inspects and revokes credentials through the admin API (STR-R09, STR-R11)
  - Given two connectors returning the same upstream user ID, when identities are listed, then they appear as separate user+connector records
  - Given an admin revokes consent for a user and client, when the user next authorizes, then the approval screen is shown again

## Non-functional
- `NF01` Client secrets, refresh-token secrets, session secrets, nonces and connector state are compared in constant time.
- `NF02` Every storage backend must pass the same conformance suite covering CRUD, atomic compare-and-swap updates, timezones and garbage collection.
- `NF03` Expired auth requests, auth codes, device requests, device tokens and auth sessions are garbage-collected on a configurable interval defaulting to 5 minutes.
- `NF04` User-facing errors are generic HTML pages or OAuth2 error codes; internal details are only written to server logs.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream dexidp/dex at commit ed1680fa539afca4ec20871f7829ff730582935d on the master branch.
- `A02` Sessions, MFA, the sessions/identities admin API and ID-JAG issuance are feature-flagged; rules describe behavior when the flags are enabled.
- `A03` Two storage implementations exist for SQL backends (classic and ent-based ORM) selected by a feature flag; they are treated as one backend family.
- `A04` UserIdentity.BlockedUntil is enforced on login and refresh but no public API sets it; it appears writable only by editing storage directly.

## Constraints
- **team**: Open-source project (dexidp/dex) maintained by the dexidp org and contributors.
- **deadline**: na: evergreen identity provider without a fixed delivery deadline
- **budget_monthly**: na: single-binary deployment; cost depends on the chosen storage backend
- **infra_allowed**: ['single Go binary deployment', 'storage backends: memory, sqlite3, postgres, mysql, etcd or Kubernetes CRDs (STR-R01)', 'upstream identity providers through connectors (OIDC, OAuth2, SAML, LDAP, GitHub, GitLab and others)', 'gRPC admin API for configuration management']
- **infra_forbidden**: ['proprietary identity-provider lock-in (dex must federate to external IdPs, CON-R01)', 'mandatory external database (memory and sqlite3 backends must keep working)']

## Technical plan
- **backend**: single Go binary exposing OAuth2/OIDC HTTP endpoints and a gRPC admin API
- **storage**: pluggable storage interface with memory, sqlite3, postgres, mysql, etcd and Kubernetes CRD backends
- **frontend**: server-rendered login, consent, device and logout pages (no SPA)
- **connectors**: PasswordConnector, CallbackConnector and SAMLConnector implementations per upstream IdP
- **crypto**: go-jose/go-webauthn libraries for JWT signing, PKCE and MFA
- `D01` Pluggable storage interface with a shared conformance suite over memory, sqlite, postgres, mysql, etcd and Kubernetes CRD backends
  - because: NF02 requires every backend to pass the same conformance suite and constraints.infra_allowed permits any of the listed backends
  - rejected: A single hard-coded database schema
  - accepted_loss: Two SQL ORM stacks are maintained behind a feature flag (A03)
  - revisit_when: a new backend cannot provide atomic compare-and-swap updates (STR-R02)
- `D02` Upstream IdPs sit behind three connector mechanisms (password, callback, SAML) with per-connector grant-type restrictions
  - because: CON-R02 fixes the mechanism registry and constraints.infra_allowed requires federation to external identity providers
  - rejected: Bespoke login code paths per upstream provider
  - accepted_loss: Connector configuration surface grows with each provider
  - revisit_when: a new IdP protocol cannot be expressed by the three mechanisms
- `D03` Refresh tokens rotate on use with a bounded reuse interval instead of static long-lived secrets
  - because: TOK-R07 limits the replay window; NF01 requires constant-time secret comparison
  - rejected: Non-rotating refresh tokens with only absolute expiry
  - accepted_loss: Clients must handle invalid_grant by starting a fresh login (TOK-R12)
  - revisit_when: rotation semantics break a major relying-party ecosystem
- `D04` Browser sessions live in an encrypted cookie carrying id plus secret with absolute and idle expiry
  - because: SES-R01 to SES-R03 define the cookie contract; constraints.infra_allowed allows the memory backend so no server-side session store is required
  - rejected: A server-side session table as the source of truth
  - accepted_loss: Session state is limited to what fits the cookie payload
  - revisit_when: session payload requirements exceed practical cookie size

## Data model
- **Client**: id, secret, redirect_uris, post_logout_redirect_uris, backchannel_logout_uri, refresh_token_lifetime, trusted_peers, public, name, logo_url, allowed_connectors, mfa_chain, sso_shared_with, client_credentials_claims
  - client_id -> AuthRequest (one-to-many)
  - client_id -> AuthCode (one-to-many)
  - client_id -> RefreshToken (one-to-many)
  - client_id -> RefreshTokenRef (one-to-many)
  - client_id -> DeviceRequest (one-to-many)
  - client_id -> LogoutState (one-to-many)
- **AuthRequest**: id, client_id, response_types, scopes, redirect_uri, nonce, state, force_approval_prompt, prompt, max_age, auth_time, expiry, logged_in, claims, connector_id, connector_data, pkce, hmac_key, mfa_validated
  - client_id -> Client (many-to-one)
  - connector_id -> Connector (many-to-one)
  - logged_in -> AuthSession (many-to-one)
- **Connector**: id, type, name, resource_version, config, grant_types
  - connector_id -> AuthRequest (one-to-many)
  - connector_id -> AuthSession (one-to-many)
  - connector_id -> UserIdentity (one-to-many)
  - conn_id -> OfflineSessions (one-to-many)
  - connector_id -> LogoutState (one-to-many)
- **Password**: email, hash, hash_from_env, username, name, preferred_username, email_verified, user_id, groups
  - type -> Connector (many-to-one)
- **DeviceRequest**: user_code, device_code, client_id, client_secret, scopes, expiry
  - client_id -> Client (many-to-one)
  - device_code -> DeviceToken (one-to-one)
- **DeviceToken**: device_code, status, token, expiry, last_request_time, poll_interval_seconds, pkce
  - device_code -> DeviceRequest (one-to-one)
- **AuthSession**: id, secret, user_id, connector_id, client_states, connector_data, created_at, last_activity, ip_address, user_agent, absolute_expiry, idle_expiry, logout_state
  - connector_id -> Connector (many-to-one)
  - user_id -> UserIdentity (many-to-one)
  - client_states -> ClientAuthState (one-to-many)
  - logout_state -> LogoutState (one-to-one)
  - session_id -> AuthCode (one-to-many)
  - session_id -> RefreshTokenRef (one-to-many)
- **ClientAuthState**: authenticated_at, last_activity, last_token_issued_at, via_sso
  - client_states -> AuthSession (many-to-one)
- **LogoutState**: post_logout_redirect_uri, state, client_id, connector_id, connector_state
  - client_id -> Client (many-to-one)
  - connector_id -> Connector (many-to-one)
  - logout_state -> AuthSession (many-to-one)
- **UserIdentity**: user_id, connector_id, claims, consents, mfa_secrets, webauthn_credentials, created_at, last_login, blocked_until
  - connector_id -> Connector (many-to-one)
  - user_id -> OfflineSessions (one-to-one)
- **AuthCode**: id, client_id, redirect_uri, nonce, scopes, connector_id, connector_data, claims, expiry, session_id, auth_time, pkce
  - client_id -> Client (many-to-one)
  - connector_id -> Connector (many-to-one)
  - session_id -> AuthSession (many-to-one)
- **RefreshToken**: id, token, obsolete_token, created_at, last_used, client_id, connector_id, connector_data, claims, scopes, nonce
  - client_id -> Client (many-to-one)
  - connector_id -> Connector (many-to-one)
  - obsolete_token -> RefreshToken (many-to-one)
- **RefreshTokenRef**: id, client_id, created_at, last_used, session_id
  - client_id -> Client (many-to-one)
  - session_id -> AuthSession (many-to-one)
- **OfflineSessions**: user_id, conn_id, refresh, connector_data
  - conn_id -> Connector (many-to-one)
  - conn_id -> UserIdentity (many-to-one)
- **Keys**: signing_key, signing_key_pub, verification_keys, next_rotation

## Contracts
- Contract `authorize-flow` [http] clients -> connectors -> tokens -> sessions (A, u, t, h, o, r, i, z, a, t, i, o, n,  , r, e, q, u, e, s, t,  , v, a, l, i, d, a, t, i, o, n, ,,  , c, o, n, n, e, c, t, o, r,  , s, e, l, e, c, t, i, o, n, ,,  , c, o, n, s, e, n, t,  , a, n, d,  , a, p, p, r, o, v, a, l,  , -, >,  , C, L, I, -, R, 0, 4, ,,  , C, L, I, -, R, 0, 8, ,,  , C, L, I, -, R, 1, 0, ,,  , C, L, I, -, R, 1, 1, ,,  , S, E, S, -, R, 0, 5)
  - idempotency: auth requests are single-use and expire; replays fail validation (CLI-R10, TOK-R02)
- Contract `connector-verification` [http] connectors -> sessions -> tokens (C, o, n, n, e, c, t, o, r,  , v, e, r, i, f, i, e, s,  , c, r, e, d, e, n, t, i, a, l, s,  , a, n, d,  , r, e, f, r, e, s, h, e, s,  , i, d, e, n, t, i, t, y,  , c, l, a, i, m, s,  , -, >,  , C, O, N, -, R, 0, 2, ,,  , C, O, N, -, R, 0, 3, ,,  , C, O, N, -, R, 0, 8, ,,  , C, O, N, -, R, 0, 9, ,,  , C, O, N, -, R, 1, 0, ,,  , T, O, K, -, R, 1, 1, ,,  , T, O, K, -, R, 1, 2)
  - idempotency: credential checks are read-only; upstream failures map to retryable or invalid_grant distinctly (CON-R09, CON-R10)
- Contract `token-issuance` [http] tokens -> clients (T, o, k, e, n,  , e, n, d, p, o, i, n, t,  , g, r, a, n, t, s,  , m, i, n, t,  , a, c, c, e, s, s, ,,  , I, D,  , a, n, d,  , r, e, f, r, e, s, h,  , t, o, k, e, n, s,  , -, >,  , T, O, K, -, R, 0, 1, ,,  , T, O, K, -, R, 0, 2, ,,  , T, O, K, -, R, 0, 3, ,,  , T, O, K, -, R, 0, 6, ,,  , T, O, K, -, R, 0, 7, ,,  , T, O, K, -, R, 1, 3, ,,  , T, O, K, -, R, 1, 4)
  - idempotency: authorization codes are single-use; refresh rotation tolerates reuse inside the interval (TOK-R01, TOK-R07)
- Contract `device-flow` [http] device -> clients -> tokens (R, F, C,  , 8, 6, 2, 8,  , d, e, v, i, c, e,  , a, u, t, h, o, r, i, z, a, t, i, o, n,  , w, i, t, h,  , p, o, l, l, i, n, g,  , a, n, d,  , s, l, o, w, _, d, o, w, n,  , -, >,  , D, E, V, -, R, 0, 1, ,,  , D, E, V, -, R, 0, 4, ,,  , D, E, V, -, R, 0, 5, ,,  , D, E, V, -, R, 0, 6)
  - idempotency: device token completes only once; polling states are idempotent (DEV-R05, DEV-R06)
- Contract `storage-backends` [http] storage -> PostgreSQL -> MySQL -> SQLite -> etcd -> Kubernetes API (S, t, o, r, a, g, e,  , c, o, n, t, r, a, c, t,  , C, R, U, D, ,,  , C, A, S,  , u, p, d, a, t, e, s, ,,  , G, C,  , a, n, d,  , h, e, a, l, t, h,  , c, h, e, c, k, s,  , -, >,  , S, T, R, -, R, 0, 1, ,,  , S, T, R, -, R, 0, 2, ,,  , S, T, R, -, R, 0, 4, ,,  , S, T, R, -, R, 1, 0)
  - idempotency: updaters use atomic compare-and-swap and may be retried safely (STR-R02)
- Contract `backchannel-logout` [http] sessions -> relying-party back-channel endpoints (R, P,  , l, o, g, o, u, t,  , p, o, s, t, s,  , s, i, g, n, e, d,  , l, o, g, o, u, t,  , t, o, k, e, n, s,  , t, o,  , c, l, i, e, n, t,  , b, a, c, k, -, c, h, a, n, n, e, l,  , U, R, I, s,  , -, >,  , S, E, S, -, R, 0, 8, ,,  , S, E, S, -, R, 0, 9, ,,  , S, E, S, -, R, 1, 1, ,,  , S, E, S, -, R, 1, 5)
  - idempotency: logout token carries a 2-minute lifetime; delivery is best-effort (SES-R11)
- Contract `admin-api` [http] storage -> gRPC admin clients (g, R, P, C,  , a, d, m, i, n,  , A, P, I,  , e, x, p, o, s, e, s,  , C, R, U, D,  , o, v, e, r,  , s, t, o, r, e, d,  , e, n, t, i, t, i, e, s,  , -, >,  , S, T, R, -, R, 0, 6, ,,  , S, T, R, -, R, 1, 1)
  - idempotency: admin CRUD operations are ordinary storage writes; deletes are idempotent (STR-R11)

---
Gate status: OK
