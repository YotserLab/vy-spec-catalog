# Spec (generated; do not edit)

**Private certificate authority that issues X.509 and SSH certificates to workloads through configurable enrollment provisioners.**  (size M)

**Users:** admin: CA administrator managing roots, provisioners, policy and revocations through the admin API; api_client: Workload or tool requesting, renewing or revoking certificates via sign endpoints and provisioner tokens; acme_client: ACME protocol client (certbot, step CLI) managing accounts, orders and challenges

**Scope:** root and intermediate CA lifecycle, certificate chains and issuance pipeline; enrollment provisioners (JWK, OIDC, K8sSA, cloud identity, ACME, SCEP, Nebula) with per-provisioner claims; X.509 sign, renew, rekey and revoke flows with templates, constraints and policy engines; ACME protocol: accounts, orders, challenges (http-01, dns-01, tls-alpn-01, device-attest-01) and finalization; SSH user and host certificate signing, renewal and revocation; admin API for provisioner, admin, policy, webhook and ACME configuration

**Out of scope:** linkedca/RA remote authority synchronization details; autocert and ACME client-side automation internals; SCEP protocol wire details beyond enrollment authorization; UI clients, Helm charts and deployment packaging; metrics, monitoring and audit-log storage internals

## ca (CAU) - Private CA organized in root and intermediate issuers, with the X.509 sign, renew, rekey, revoke and chain pipeline.
- **Root**: id, name, certificate, key, createdAt
- **Intermediate**: id, name, issuerId, certificate, key, createdAt
- **IssuedCertificate**: serial, certificate, issuerId, provisionerId, isCA, notBefore, notAfter, revoked, createdAt
- **RevocationRecord**: serial, reasonCode, reason, tokenId, revokedAt
- **CRL**: issuerId, thisUpdate, nextUpdate, revokedSerials
- States IssuedCertificate: issued -> renewed -> revoked | expired
- `CAU-R01` The CA is organized as root key(s) and one or more intermediate issuers; issued certificates chain through an intermediate signed by a root.
- `CAU-R02` Only CA certificates may sign other CA certificates; path length and basic constraints are enforced during template validation and chain verification.
- `CAU-R03` A sign request must pass CSR signature verification, provisioner authorization, certificate validators, modifiers, enforcers and the authority constraint and policy engines before signing.
- `CAU-R04` Signed certificates are backdated by a configurable amount (default 1 minute) to tolerate client clock skew.
- `CAU-R05` Actual signing is delegated to a Certificate Authority Service backend (softcas, cloud CAS, stepcas or vaultcas) selected by configuration.
- `CAU-R06` Revocation records the serial number, reason code, reason text, authorizing token id and timestamp; revoking an already revoked serial is rejected.
- `CAU-R07` Revocation requires an admin token, an mTLS client certificate or a provisioner token whose subject matches the certificate serial number.
- `CAU-R08` Renew and rekey preserve every certificate attribute except the validity window, authority and subject key ids; rekey additionally replaces the public key.
- `CAU-R09` Certificate chains returned to clients include the issuing intermediate and the available root certificates.
- `CAU-R10` CRLs can be generated per issuer when the configured CAS backend supports CRL generation.
- `CAU-R11` Webhooks may enrich sign requests before certificate creation and authorize or reject them after creation.
- `CAU-R12` The authority policy engine enforces allowed and denied common names, DNS domains, IP ranges, email addresses and URI domains for X.509 certificates.

**Stories:**
- `CAU-UC01` [P1] Workload obtains a short-lived TLS certificate via a provisioner token (CAU-R03, CAU-R04, CAU-R05, CAU-R09)
  - Given a valid provisioner token and CSR, when the sign endpoint is called, then a certificate chaining to the intermediate is returned, backdated by the configured amount
  - Given a CSR whose signature does not verify, when sign is attempted, then the request is rejected before any certificate is created
- `CAU-UC02` [P1] Workload renews its certificate before expiry (CAU-R08)
  - Given an unexpired certificate issued by a provisioner with renewal enabled, when renew is called, then a new certificate identical except for the validity window is issued
  - Given a certificate whose provisioner disabled renewal, when renew is called, then it is rejected
- `CAU-UC03` [P1] Admin revokes a compromised certificate (CAU-R06, CAU-R07)
  - Given an admin token, when revoke is called with serial and reason, then a revocation record is stored and the CAS marks the certificate revoked
  - Given an already revoked serial, when revoke is called again, then it is rejected
- `CAU-UC04` [P2] Rekey replaces the public key keeping all other attributes (CAU-R08)
  - Given a valid certificate and a new public key, when rekey is called, then the new certificate keeps subject, SANs and usages but carries the new key
- `CAU-UC05` [P2] Authority policy blocks disallowed names (CAU-R12)
  - Given a policy denying a DNS domain, when a CSR requests a SAN in that domain, then signing is rejected
- `CAU-UC06` [P3] Relying party fetches the issuer CRL (CAU-R10)
  - Given a softcas backend, when the CRL endpoint is called for an issuer, then a CRL listing revoked serials is returned

## provisioners (PRV) - Named enrollment methods that authorize certificate requests and constrain the resulting certificates through claims, templates and options.
- **Provisioner**: id, type, name, claims, claimsEnabled, options, key, disabled, createdAt
- **Token**: jti, subject, audience, issuedAt, expiresAt, provisionerId
- States Provisioner: active -> disabled
- States Token: issued -> expired
- `PRV-R01` A provisioner is a named enrollment method of a supported type such as JWK, OIDC, K8sSA, AWS, GCP, Azure, ACME, SCEP, Nebula, X5C or SSHPOP.
- `PRV-R02` Authorizing a sign request yields sign options constraining the certificate, including allowed SANs, validity duration, template data and key usages.
- `PRV-R03` JWK provisioner tokens are JWTs verified against public keys registered on the provisioner and must carry valid audience, subject and expiry claims.
- `PRV-R04` OIDC provisioner tokens are validated against the configured issuer discovery document, signature keys, audience and allowed subjects or groups.
- `PRV-R05` Cloud provisioners (AWS, GCP, Azure) authorize requests by verifying the workload identity document or token of the instance making the call.
- `PRV-R06` The Kubernetes service account provisioner authorizes tokens projected into pods by the cluster API server.
- `PRV-R07` ACME provisioner enrollment is delegated to the ACME protocol flow; SCEP provisioner enrollment serves MDM devices through the SCEP endpoint.
- `PRV-R08` Per-provisioner claims define minimum, maximum and default certificate durations and may disable renewal or enable the SSH CA; unset claims fall back to global claims.
- `PRV-R09` A disabled provisioner rejects new authorizations while certificates it already issued remain governed by its claims.
- `PRV-R10` Every issued certificate embeds a provisioner extension identifying the authorizing provisioner; renewals load that provisioner from the extension.
- `PRV-R11` Provisioners may carry X.509 and SSH certificate templates plus custom modifiers that adjust the certificate before validation.
- `PRV-R12` Claims validation rejects configurations where minimum, maximum or default durations are not positive or inconsistent.

**Stories:**
- `PRV-UC01` [P1] Workload authenticates with a JWK token to get sign options (PRV-R01, PRV-R02, PRV-R03, PRV-R10)
  - Given a JWK provisioner with a registered key, when a client posts a valid JWT and CSR, then sign options constraining SANs and duration are returned
  - Given a token signed by an unregistered key, when authorization is attempted, then it is rejected
- `PRV-UC02` [P1] Cloud VM obtains a certificate via instance identity (PRV-R05)
  - Given an AWS provisioner, when a request carries a valid instance identity document signature, then the VM is authorized for the configured role
  - Given an identity document for a different account, when authorization is attempted, then it is rejected
- `PRV-UC03` [P2] Admin tunes certificate lifetimes per provisioner (PRV-R08, PRV-R12)
  - Given a provisioner with max duration of 24h, when a CSR requests 30 days, then the issued certificate validity is clamped or rejected per claims
  - Given claims with min greater than max, when the provisioner is saved, then validation fails
- `PRV-UC04` [P2] Admin disables a compromised provisioner (PRV-R09, PRV-R10)
  - Given a disabled provisioner, when a new token is presented, then authorization fails while previously issued certificates can still renew if claims allow
- `PRV-UC05` [P3] Kubernetes pod gets a certificate via service account token (PRV-R06)
  - Given a K8sSA provisioner bound to a service account, when a pod presents its projected token, then it is authorized for the configured certificate claims

## acme (ACM) - ACME protocol implementation (RFC 8555 style) for certificate enrollment via accounts, orders, authorizations and challenges.
- **ACMEAccount**: id, jwkThumbprint, status, contact
- **Order**: id, accountId, status, expiresAt, identifiers
- **Authorization**: id, identifier, status, challenges
- **Challenge**: id, type, token, value, status, validatedAt
- States ACMEAccount: pending -> valid -> deactivated
- States Order: pending -> ready -> valid | invalid
- States Authorization: pending -> valid | invalid
- States Challenge: pending -> processing -> valid | invalid
- `ACM-R01` The directory endpoint advertises the newNonce, newAccount, newOrder, authz, challenge and finalize endpoints required by ACME clients.
- `ACM-R02` Accounts are keyed by the JWK thumbprint of the account key; contact information is optional and status is valid, pending or deactivated.
- `ACM-R03` Every ACME request must carry a valid anti-replay nonce; nonces are single-use and expire quickly.
- `ACM-R04` An order contains one or more dns or ip identifiers and transitions pending to ready once all authorizations are valid, then to valid after finalization.
- `ACM-R05` Each identifier requires an authorization carrying challenges; supported challenge types are http-01, dns-01, tls-alpn-01 and device-attest-01.
- `ACM-R06` http-01 validation fetches the key authorization from http://<identifier>/.well-known/acme-challenge/<token> on the HTTP port (configurable insecure port).
- `ACM-R07` tls-alpn-01 validation expects a TLS handshake negotiating acme-tls/1 presenting a certificate with the critical acmeValidationV1 extension containing the SHA-256 of the key authorization.
- `ACM-R08` dns-01 validation checks the _acme-challenge TXT record through the configured DNS resolver.
- `ACM-R09` Order finalization requires a ready order, a CSR with a valid signature and public key matching expectations, and identifiers consistent with the order.
- `ACM-R10` The issued certificate carries the order identifiers as SANs and embeds the ACME account as a permanent identifier.
- `ACM-R11` Orders and authorizations expire after a configured window; expired orders cannot be finalized.
- `ACM-R12` The ACME provisioner restricts allowed identifiers, challenge types and attestation formats through its configuration.
- `ACM-R13` device-attest-01 supports attestation formats for Android, Apple, TPM and step devices verified against the provisioner configuration.

**Stories:**
- `ACM-UC01` [P1] Client obtains a certificate for a domain via http-01 (ACM-R02, ACM-R03, ACM-R04, ACM-R05, ACM-R06, ACM-R09, ACM-R10)
  - Given a registered account, when the client creates an order for example.com and completes the http-01 challenge, then finalizing with a matching CSR returns a certificate with the domain as SAN
  - Given a request without a valid nonce, when any endpoint is called, then it is rejected
- `ACM-UC02` [P1] Client validates domain ownership via tls-alpn-01 (ACM-R07)
  - Given a tls-alpn-01 challenge, when the validator connects and the peer presents a certificate with the acmeValidationV1 extension matching the key authorization, then the challenge becomes valid
  - Given a certificate missing the critical acmeValidationV1 extension, when validated, then the challenge fails
- `ACM-UC03` [P2] Client validates via dns-01 TXT record (ACM-R08)
  - Given a dns-01 challenge, when the _acme-challenge TXT record contains the key authorization, then the challenge becomes valid
- `ACM-UC04` [P2] Order expires before finalization (ACM-R11)
  - Given an order past its expiration, when finalize is attempted, then it is rejected and the order cannot complete
- `ACM-UC05` [P3] Device enrolls via device-attest-01 with a TPM attestation (ACM-R13, PRV-R07)
  - Given an ACME provisioner with TPM attestation enabled, when a device presents a valid attestation, then the order authorization validates and a device certificate is issued

## ssh (SSH) - SSH certificate authority issuing user and host certificates with principals, validity windows and extensions.
- **SSHCertificate**: serial, keyId, principals, certType, validAfter, validBefore, extensions, publicKey, revoked
- **TrustedCAKey**: certificate, certType
- States SSHCertificate: issued -> expired | revoked
- `SSH-R01` SSH certificate signing is enabled globally or per provisioner through the enableSSHCA claim; when disabled, SSH endpoints reject requests.
- `SSH-R02` A user SSH certificate binds an SSH public key to a list of principals (usernames or roles), a validity window and extensions such as permit-pty and port forwarding.
- `SSH-R03` A host SSH certificate binds a host public key to host principals (DNS names or IP addresses) with its own validity window.
- `SSH-R04` RenewSSH and RekeySSH preserve principals, certificate type, extensions and validity duration; rekey additionally replaces the public key.
- `SSH-R05` SSH revocation records the certificate key id and blocks future authorization for that certificate.
- `SSH-R06` SSH sign authorization returns sign options (principals, cert type, extensions, time-to-live) constrained by the provisioner template and claims.
- `SSH-R07` SSH certificates use the same templating engine as X.509 certificates with SSH-specific template data.
- `SSH-R08` The CA can emit sshd configuration including TrustedUserCAKeys and user certificates for the provisioner management principal.
- `SSH-R09` SSH certificate validity is bounded by the provisioner claims for SSH certificate duration.
- `SSH-R10` The authority maintains separate SSH policy engines for user and host names enforcing allowed and denied principals.

**Stories:**
- `SSH-UC01` [P1] Engineer gets a short-lived SSH user certificate (SSH-R01, SSH-R02, SSH-R06, SSH-R09)
  - Given SSH CA enabled and a valid token, when a user public key is submitted with principals, then a user certificate with the requested principals and TTL is returned
  - Given SSH CA disabled, when a sign request arrives, then it is rejected
- `SSH-UC02` [P1] Server gets a host certificate for a hostname (SSH-R03, SSH-R10)
  - Given a host sign request for server.example.com, when the authority policy allows the name, then a host certificate listing that principal is issued
  - Given a denied principal pattern, when the host certificate is validated, then signing is rejected
- `SSH-UC03` [P2] User renews SSH certificate before expiry (SSH-R04)
  - Given an unexpired SSH certificate, when renew is called, then a new certificate identical except validity window is issued
- `SSH-UC04` [P2] Admin revokes a leaked SSH certificate (SSH-R05)
  - Given a valid SSH certificate, when it is revoked by key id, then subsequent authorization attempts for it fail

## admin (ADM) - Admin API for managing admins, provisioners, authority policy, ACME settings and webhooks, protected by JWK admin tokens.
- **Admin**: id, subject, type, name, key, disabled, createdAt
- **AdminToken**: jti, adminId, issuedAt, expiresAt
- States Admin: active -> disabled
- States AdminToken: issued -> expired
- `ADM-R01` Admin API requests authenticate with a JWT signed by a key registered to an admin; the token carries the admin subject and type claims.
- `ADM-R02` Admins can be created, listed, updated and disabled; the first admin is bootstrapped during CA initialization.
- `ADM-R03` Admins can create, update, delete and list provisioners of every supported type including their claims and options.
- `ADM-R04` Admins can configure the authority policy defining allowed and denied names for X.509 and SSH, including wildcard handling.
- `ADM-R05` Admins can configure ACME provisioner settings such as enabled challenges, attestation formats, options and global ACME claims.
- `ADM-R06` Admins can register webhooks that enrich sign requests and authorize certificates after signing.
- `ADM-R07` A disabled admin or an expired admin token cannot authenticate to the admin API.
- `ADM-R08` Admin operations that mutate configuration are rejected when the presented token does not carry the required admin type.

**Stories:**
- `ADM-UC01` [P1] Admin bootstraps the first administrator (ADM-R02, ADM-R01)
  - Given an uninitialized CA, when init runs with admin parameters, then the first admin with a registered key is created
  - Given an existing admin, when they create another admin with a public key, then the new admin can authenticate with tokens signed by that key
- `ADM-UC02` [P1] Admin creates a JWK provisioner for CI workloads (ADM-R03, PRV-R01)
  - Given an admin token, when a JWK provisioner with claims is created, then workloads can obtain sign options with tokens signed by the provisioner keys
- `ADM-UC03` [P2] Admin restricts allowed certificate names by policy (ADM-R04, CAU-R12)
  - Given an admin sets allowed DNS domains, when a certificate requests a SAN outside them, then signing is rejected by the policy engine
- `ADM-UC04` [P2] Admin disables a compromised admin account (ADM-R07)
  - Given a disabled admin, when they present a valid token, then admin API access is denied
- `ADM-UC05` [P3] Admin registers a post-sign authorization webhook (ADM-R06, CAU-R11)
  - Given a webhook URL, when a certificate is signed, then the webhook is consulted and can reject the issuance

## Non-functional
- `NF01` Certificate signing is delegated to a pluggable Certificate Authority Service (softcas, cloud CAS, stepcas, vaultcas).
- `NF02` Signed certificates are backdated by a configurable amount (default 1 minute) to tolerate client clock skew.
- `NF03` All mutating admin operations require an admin token; all sign operations require a provisioner-authorized token or ACME order.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream smallstep/certificates at commit 2acc1ee on master; coverage is partial (CA, provisioners, ACME, SSH, admin API).
- `A02` Device attestation formats (Android, Apple, TPM, step) are summarized under device-attest-01 without per-format detail.

## Constraints
- **team**: Smallstep (smallstep/certificates) maintainers plus open-source contributors (Apache-2.0)
- **deadline**: na: continuous open-source releases, no fixed deadline
- **budget_monthly**: na: self-hosted open-source; infrastructure budget belongs to each adopter
- **infra_allowed**: ['Go runtime (step-ca binary or container)', 'BadgerDB or BoltDB embedded database', 'PostgreSQL or MySQL database backend', 'softcas, cloud CAS or step-ca CAS signing backends', 'Docker container image and Helm chart']

## Technical plan
- **language**: Go (step-ca binary or container)
- **api**: REST sign/renew/revoke API, admin API and SSH CA endpoints
- **protocol**: ACME directory with http-01, dns-01, tls-alpn-01 and device-attest-01 challenges
- **database**: BadgerDB or BoltDB embedded store; PostgreSQL or MySQL backends optional
- **cas**: Pluggable Certificate Authority Service: softcas default, cloud CAS, stepcas or vaultcas
- **templates**: Go text templates with custom modifiers for X.509 and SSH certificates
- **authn**: Provisioner tokens (JWK, OIDC, K8sSA, cloud identity, ACME, SCEP, Nebula) plus admin JWTs
- `D01` Delegate all cryptographic signing to a pluggable Certificate Authority Service with softcas as the default backend
  - because: Production CAs need HSM or cloud KMS custody without changing issuance logic (NF01, CAU-R05).
  - rejected: Keeping private keys only inside the step-ca process with no CAS abstraction
  - accepted_loss: Every sign operation pays a CAS round-trip and CAS availability gates issuance
  - revisit_when: A CAS backend cannot express required key operations
- `D02` Model every enrollment method as a named provisioner carrying its own claims, templates and options
  - because: One CA serves heterogeneous workloads - humans, VMs, pods, devices - each needing different auth and lifetime rules (PRV-R01, PRV-R02, PRV-R08).
  - rejected: A single global signing policy applied to all requesters
  - accepted_loss: Provisioner configuration surface grows and mis-scoped claims widen issuance
  - revisit_when: Provisioner types exceed what the options schema can express
- `D03` Implement ACME as a first-class protocol domain alongside the REST sign API
  - because: Standard clients (certbot, step CLI, ACME-aware ingress controllers) require RFC 8555 semantics including nonces, orders and challenges (ACM-R01, ACM-R03).
  - rejected: Forcing ACME clients through the proprietary sign API
  - accepted_loss: Two issuance front-ends must stay consistent on policy and templates
  - revisit_when: ACME protocol revisions require breaking changes
- `D04` Enforce an authority policy engine plus per-provisioner claims on every sign request
  - because: Names, IPs, durations and EKUs must be bounded centrally so a leaked provisioner token cannot mint unrestricted certificates (CAU-R12, PRV-R08, PRV-R12).
  - rejected: Trusting provisioner tokens to self-declare all certificate fields
  - accepted_loss: Legitimate edge-case certificates need explicit policy allow rules
  - revisit_when: Policy expressiveness blocks a valid enterprise pattern

## Data model
- **Root**: id, name, certificate, key, createdAt
  - issuerId -> Intermediate (one-to-many)
- **Intermediate**: id, name, issuerId, certificate, key, createdAt
  - issuerId -> Root (many-to-one)
  - issuerId -> IssuedCertificate (one-to-many)
  - issuerId -> CRL (one-to-many)
- **IssuedCertificate**: serial, certificate, issuerId, provisionerId, isCA, notBefore, notAfter, revoked, createdAt
  - issuerId -> Intermediate (many-to-one)
  - provisionerId -> Provisioner (many-to-one)
  - serial -> RevocationRecord (one-to-one)
- **RevocationRecord**: serial, reasonCode, reason, tokenId, revokedAt
  - serial -> IssuedCertificate (many-to-one)
  - tokenId -> Token (many-to-one)
- **CRL**: issuerId, thisUpdate, nextUpdate, revokedSerials
  - issuerId -> Intermediate (many-to-one)
- **Provisioner**: id, type, name, claims, claimsEnabled, options, key, disabled, createdAt
  - provisionerId -> Token (one-to-many)
  - provisionerId -> IssuedCertificate (one-to-many)
  - claims -> SSHCertificate (one-to-many)
- **Token**: jti, subject, audience, issuedAt, expiresAt, provisionerId
  - provisionerId -> Provisioner (many-to-one)
  - tokenId -> RevocationRecord (one-to-many)
- **ACMEAccount**: id, jwkThumbprint, status, contact
  - accountId -> Order (one-to-many)
- **Order**: id, accountId, status, expiresAt, identifiers
  - accountId -> ACMEAccount (many-to-one)
  - id -> Authorization (one-to-many)
- **Authorization**: id, identifier, status, challenges
  - challenges -> Challenge (one-to-many)
  - id -> Order (many-to-one)
- **Challenge**: id, type, token, value, status, validatedAt
- **SSHCertificate**: serial, keyId, principals, certType, validAfter, validBefore, extensions, publicKey, revoked
- **TrustedCAKey**: certificate, certType
  - keyId -> SSHCertificate (one-to-many)
- **Admin**: id, subject, type, name, key, disabled, createdAt
  - adminId -> AdminToken (one-to-many)
- **AdminToken**: jti, adminId, issuedAt, expiresAt
  - adminId -> Admin (many-to-one)

## Contracts
- Contract `x509-sign-api` [http] ca -> workload-clients (i, s, s, u, a, n, c, e,  , p, i, p, e, l, i, n, e,  , -, >,  , C, A, U, -, R, 0, 1, ., ., C, A, U, -, R, 0, 4, ;,  , r, e, v, o, c, a, t, i, o, n,  , a, u, t, h, o, r, i, z, a, t, i, o, n,  , -, >,  , C, A, U, -, R, 0, 7, ;,  , p, o, l, i, c, y,  , e, n, f, o, r, c, e, m, e, n, t,  , -, >,  , C, A, U, -, R, 1, 2)
  - idempotency: Renew and rekey preserve all certificate attributes except validity; sign requires CSR signature verification plus provisioner authorization (CAU-R03, CAU-R08)
- Contract `acme-directory` [http] acme -> acme-clients (d, i, r, e, c, t, o, r, y,  , m, e, t, a, d, a, t, a,  , -, >,  , A, C, M, -, R, 0, 1, ;,  , o, r, d, e, r, /, a, u, t, h, o, r, i, z, a, t, i, o, n,  , l, i, f, e, c, y, c, l, e,  , -, >,  , A, C, M, -, R, 0, 4, ,,  , A, C, M, -, R, 0, 5, ;,  , f, i, n, a, l, i, z, a, t, i, o, n,  , -, >,  , A, C, M, -, R, 0, 9)
  - idempotency: Nonces are single-use; accounts keyed by JWK thumbprint; expired orders cannot be finalized (ACM-R02, ACM-R03, ACM-R11)
- Contract `challenge-validation` [http] acme -> dns-resolver -> workload-clients (h, t, t, p, -, 0, 1,  , f, e, t, c, h,  , -, >,  , A, C, M, -, R, 0, 6, ;,  , t, l, s, -, a, l, p, n, -, 0, 1,  , h, a, n, d, s, h, a, k, e,  , -, >,  , A, C, M, -, R, 0, 7, ;,  , d, n, s, -, 0, 1,  , T, X, T,  , l, o, o, k, u, p,  , -, >,  , A, C, M, -, R, 0, 8)
  - idempotency: Each challenge validates once and records validatedAt; failed validation leaves the authorization pending (ACM-R06, ACM-R07, ACM-R08)
- Contract `admin-api` [http] admin -> admin-console (p, r, o, v, i, s, i, o, n, e, r,  , a, n, d,  , p, o, l, i, c, y,  , c, o, n, f, i, g, u, r, a, t, i, o, n,  , -, >,  , A, D, M, -, R, 0, 3, ,,  , A, D, M, -, R, 0, 4, ;,  , w, e, b, h, o, o, k,  , r, e, g, i, s, t, r, a, t, i, o, n,  , -, >,  , A, D, M, -, R, 0, 6)
  - idempotency: Mutating operations require a valid unexpired admin JWT; disabled admins are rejected (ADM-R01, ADM-R07, ADM-R08)
- Contract `cas-signing-backend` [http] ca -> cas-backend (C, A, S,  , d, e, l, e, g, a, t, i, o, n,  , -, >,  , C, A, U, -, R, 0, 5, ;,  , c, h, a, i, n,  , a, s, s, e, m, b, l, y,  , -, >,  , C, A, U, -, R, 0, 9, ;,  , C, R, L,  , g, e, n, e, r, a, t, i, o, n,  , w, h, e, n,  , s, u, p, p, o, r, t, e, d,  , -, >,  , C, A, U, -, R, 1, 0)
  - idempotency: Signing is delegated per request; the CAS backend owns key custody and signature generation (CAU-R05)
- Contract `certificate-webhooks` [http] ca -> webhook-endpoints (p, r, e, -, i, s, s, u, a, n, c, e,  , e, n, r, i, c, h, m, e, n, t,  , a, n, d,  , a, u, t, h, o, r, i, z, a, t, i, o, n,  , -, >,  , C, A, U, -, R, 1, 1)
  - idempotency: Webhooks enrich sign requests and can authorize or reject before certificate creation; each sign request triggers them once (CAU-R11, ADM-R06)
- Contract `ssh-certificate-api` [http] ssh -> workload-clients (u, s, e, r,  , a, n, d,  , h, o, s, t,  , c, e, r, t, i, f, i, c, a, t, e,  , b, i, n, d, i, n, g,  , -, >,  , S, S, H, -, R, 0, 2, ,,  , S, S, H, -, R, 0, 3, ;,  , S, S, H,  , p, o, l, i, c, y,  , e, n, g, i, n, e, s,  , -, >,  , S, S, H, -, R, 1, 0, ;,  , c, l, a, i, m, s, -, b, o, u, n, d, e, d,  , v, a, l, i, d, i, t, y,  , -, >,  , S, S, H, -, R, 0, 9)
  - idempotency: RenewSSH and RekeySSH preserve principals, type, extensions and duration; revocation blocks future authorization by key id (SSH-R04, SSH-R05)

---
Gate status: OK
