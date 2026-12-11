# Spec (generated; do not edit)

**Go library (go-webauthn/webauthn) implementing the WebAuthn/FIDO2 relying-party side: registration and authentication ceremonies, attestation verification and credential management.**  (size M)

**Users:** rp_developer: Go developer embedding the library as the Relying Party in a web application; end_user: Person registering or authenticating with a FIDO2 authenticator (security key or passkey)

**Scope:** Relying Party configuration: RP ID, origins, timeouts, mediation, attestation and signature policy; Registration ceremony: creation options, challenge/session issuance, attestation verification, credential record creation; Authentication ceremony: assertion options, discoverable/passkey login, signature, user-handle and credential ownership checks; Attestation statement formats, attestation policies and FIDO MDS metadata validation; Credential state: counters, clone warning, backup flags, extension results

**Out of scope:** Client-side (browser/authenticator) WebAuthn API usage and JavaScript; Credential/user persistence schema; the library documents recommended storage but does not provide it; FIDO MDS service fetching and caching internals beyond the metadata.Provider interface; CTAP1/U2F hybrid transports beyond the fido-u2f attestation format; Passkey sync-provider UX, account recovery and step-up policy decisions

## ceremonies (CER) - Relying Party configuration, ceremony begin/finish orchestration, session data, challenges, origins and timeouts shared by registration and login.
- **Config**: rpid, rpOrigins, rpOpaqueOrigins, rpTopOrigins, timeouts, mediation defaults
- **SessionData**: challenge, relyingPartyID, origin, userID, allowedCredentialIDs, expires, userVerification, extensions
- **WebAuthn**: config
- States SessionData: issued -> consumed | expired
- `CER-R01` A WebAuthn instance requires a Config with RPID and at least one permitted origin; configuration is re-validated on every Begin and Finish call.
- `CER-R02` Every Begin* call generates a fresh random challenge of at least 16 bytes and returns SessionData that must be stored server-side until the matching Finish* call.
- `CER-R03` Finish* calls reject a session whose recorded user ID does not match the user, whose challenge is missing/too short, or whose expiry has passed when expiry is enforced.
- `CER-R04` Origins configured as http(s) URLs match by canonical scheme-and-host semantics; opaque origins (android:, chrome-extension:, file://) match only by exact string comparison and only as conveyed response values.
- `CER-R05` Cross-origin ceremonies are disabled by default (RPAllowCrossOrigin false); when enabled, a client-supplied Top Origin must satisfy the configured verification mode against RPTopOrigins.
- `CER-R06` When no explicit timeout is set, ceremonies default to the configured login/registration timeout, or the user-verification-discouraged variant when UV is discouraged; Enforce mode sets session expiry from that timeout.
- `CER-R07` Conditional mediation ceremonies suppress user-presence requirements where the specification allows; mediation is recorded in SessionData and carried through the ceremony.
- `CER-R08` Client extension outputs that were not requested are governed by ExtensionsUnsolicitedOutputPolicy; session-relevant extension inputs are snapshotted into SessionData.Extensions and verified at Finish.
- `CER-R09` The FIDO AppID and AppIDExclude extensions are cleared from options unless the credential/allow list actually contains a legacy FIDO U2F credential.
- `CER-R10` A Begin* option that returns an error aborts the ceremony before any session data is produced; validation failures return protocol errors with details.
- `CER-R11` SessionData must be delivered atomically and unmodified between Begin and Finish; dropping or reshaping fields causes verification failure.

**Stories:**
- `CER-UC01` [P1] RP developer starts a ceremony and stores the session (CER-R01, CER-R02, CER-R11)
  - Given a valid Config, when BeginRegistration is called, then creation options with a random challenge and SessionData are returned for server-side storage
- `CER-UC02` [P1] RP rejects a ceremony with a tampered or expired session (CER-R03, CER-R06)
  - Given SessionData with a challenge below 16 bytes or an expired Expires, when Finish is called, then the ceremony fails with a bad-request error
- `CER-UC03` [P2] RP configures cross-origin and opaque-origin policies (CER-R04, CER-R05)
  - Given RPAllowCrossOrigin false, when a response carries a different Top Origin, then verification fails; with opaque origins only exact matches are accepted

## registration (REG) - Credential creation ceremony: creation options, attestation object verification, credential record construction and authenticator filtering.
- **Credential**: id, publicKey, attestationType, attestationFormat, transport, flags, authenticator, attestation, extensions
- **CredentialCreation**: response options, mediation
- **AttestationObject**: fmt, attStmt, authData
- States CredentialCreation: initiated -> verified -> credential issued
- `REG-R01` BeginMediatedRegistration emits PublicKeyCredentialCreationOptions carrying RP entity, user entity, challenge, credential parameters, authenticator selection, attestation preference and extensions; it validates RPID as a domain, requires non-empty RP name and at least one credential parameter.
- `REG-R02` The user handle sent to the authenticator is the user's WebAuthnID, encoded as base64url by default or as a raw UTF-8 string when EncodeUserIDAsString is set; it must satisfy the user-handle bounds after options are applied.
- `REG-R03` Authenticator attachment defaults from the most preferred hint that implies one when the RP did not select an attachment explicitly.
- `REG-R04` FinishRegistration parses the attestation response and delegates to CreateCredential, which rejects a user whose WebAuthnID differs from session.UserID, an expired session, or a malformed challenge.
- `REG-R05` CreateCredential verifies the attestation object against the stored challenge, RP ID, origins and session parameters, including user-verification and user-presence requirements derived from the session.
- `REG-R06` An attestation whose BackupState flag is set while BackupEligible is clear is rejected as invalid.
- `REG-R07` Client and authenticator extension results are verified against the session-recorded extension inputs for the create ceremony before the credential is issued.
- `REG-R08` The issued Credential stores the credential ID, COSE public key, attestation type/format, transports, authenticator data (AAGUID, sign count, attachment), flags and the raw attestation evidence needed for later verification.
- `REG-R09` A requested credBlob extension that produced no authenticator output is recorded as explicitly not stored on the credential.
- `REG-R10` ValidateFilteredCredential rejects a credential when backup eligibility is prohibited but the credential is backup-eligible, when its AAGUID is not in PermittedAAGUIDs (zero AAGUID is never excluded), or when its AAGUID is in ProhibitedAAGUIDs; permitted and prohibited lists are mutually exclusive.
- `REG-R11` For the fido-u2f attestation format the credential's AAGUID is treated as zero regardless of the reported value, because the U2F signature does not cover it.

**Stories:**
- `REG-UC01` [P1] RP registers a new passkey for a user (REG-R01, REG-R02, REG-R05, REG-R08)
  - Given a user and valid Config, when BeginRegistration then CreateCredential succeed, then a Credential with ID, public key, attestation data and flags is produced for storage
- `REG-UC02` [P1] RP rejects a registration response for the wrong user or origin (REG-R04, REG-R05)
  - Given SessionData for user A, when CreateCredential is called with user B, then it fails with an ID-mismatch error
- `REG-UC03` [P2] RP enforces authenticator filtering policy (REG-R10, REG-R11)
  - Given PermittedAAGUIDs configured, when a credential reports a non-permitted AAGUID, then CreateCredential fails with a policy-restriction error

## authentication (AUT) - Authentication/assertion ceremony: assertion options, login validation, credential ownership, user handles, signature counter and flag updates.
- **CredentialAssertion**: response options, mediation
- **Authenticator**: aaguid, signCount, cloneWarning, attachment
- **CredentialFlags**: userPresent, userVerified, backupEligible, backupState
- States CredentialAssertion: initiated -> verified -> authenticated
- `AUT-R01` BeginLogin builds assertion options from the user's registered credentials as the allowCredentials list; a user with no credentials cannot begin a non-discoverable login.
- `AUT-R02` BeginDiscoverableLogin omits allowed credentials so the authenticator selects among resident credentials; the user is resolved at Finish time via DiscoverableUserHandler from rawID and userHandle.
- `AUT-R03` FinishPasskeyLogin rejects a session that was not started as discoverable (non-empty session.UserID), a blank user handle, or a nil/failed DiscoverableUserHandler lookup.
- `AUT-R04` ValidateLogin rejects when the user does not own every credential in the session's allowed list, when the asserted credential ID is not owned by the user or not in the session's allowed list, or when a returned userHandle differs from the user's WebAuthnID.
- `AUT-R05` When MDS is configured, login re-validates the credential's AAGUID, attestation type and format against authenticator metadata and fails if the authenticator is untrusted or revoked.
- `AUT-R06` Assertion verification checks the stored challenge, ceremony type, RP ID hash (or AppID hash when the FIDO AppID extension applied), origin(s), flags for user verification/presence as required by the session, and the signature over authenticatorData plus the SHA-256 client-data hash using the stored credential public key.
- `AUT-R07` A credential whose stored BackupEligible flag differs from the flag in the new assertion is rejected as inconsistent.
- `AUT-R08` On successful login the authenticator sign counter is updated; a counter that does not increase (and is not the 0->0 case) sets CloneWarning instead of advancing.
- `AUT-R09` Credential flags are updated from the new assertion; UserVerified only advances from false to true when the session authorized UV initialization via WithLoginAuthorizeUVInitialization, and BackupState only advances when BackupEligible is set.
- `AUT-R10` An unknown credential ID returns ErrorUnknownCredential rather than a generic bad-request error, letting the RP distinguish unknown credentials.
- `AUT-R11` ValidateDiscoverableLogin is a compatibility wrapper over ValidatePasskeyLogin that discards the resolved user.

**Stories:**
- `AUT-UC01` [P1] User authenticates with a registered security key (AUT-R01, AUT-R04, AUT-R06)
  - Given a user with a credential and a valid session, when the assertion verifies, then the credential is returned and its counter/flags are updated
  - Given an assertion signed by a different credential, when ValidateLogin runs, then it fails with ErrorUnknownCredential
- `AUT-UC02` [P1] User logs in with a discoverable passkey without prior identity (AUT-R02, AUT-R03, AUT-R04)
  - Given a discoverable session, when the response carries a userHandle, then the handler resolves the user and validation proceeds against that user's credentials
- `AUT-UC03` [P2] RP detects a possibly cloned authenticator (AUT-R08)
  - Given a stored sign count of 10, when an assertion arrives with counter 10 or lower, then CloneWarning is set and the counter is not advanced

## attestation (ATT) - Attestation statement formats, attestation policy, trust-path validation and FIDO Metadata Service integration.
- **AttestationStatement**: fmt, attStmt, x5c, sig, certInfo
- **AttestationPolicy**: required formats, self attestation rules
- **MetadataProvider**: aaguid lookup, status
- `ATT-R01` Attestation formats are registered by name in a global registry; packed, tpm, android-key, android-safetynet, apple, fido-u2f and compound are built in, and none means the attestation statement is ignored.
- `ATT-R02` The attestation object carries fmt, attStmt and authData; the credential public key must be a valid COSE_Key for its declared algorithm before attestation verification proceeds.
- `ATT-R03` Packed attestation verifies either a self-attestation signature over authData plus clientDataHash with the credential key, or a certificate-chain signature validated against metadata trust anchors.
- `ATT-R04` TPM attestation validates the TPMT_ATTEST structure, the certInfo hash binding and the AIK certificate chain; Android Key validates the key-description extension chain; Apple validates the nonce extension in the credCert.
- `ATT-R05` SafetyNet and Android Key attestations are rejected when the package name or certificate digest does not match the relying party's registered application identity.
- `ATT-R06` The compound format is verified by recursively verifying each contained attestation statement.
- `ATT-R07` fido-u2f attestation verifies the U2F signature over 0x00 || rpIdHash || clientDataHash || credentialId || publicKey using the attestation certificate.
- `ATT-R08` The AttestationPolicy controls which attestation types and trust paths are acceptable; the zero value selects the most restrictive spec-compliant behavior, and a policy can require attestation or forbid self-attestation.
- `ATT-R09` When an MDS provider is configured, registration and login validate the authenticator's AAGUID against metadata: trust anchors, attestation types, status (e.g. revoked/prohibited) and certificate constraints.
- `ATT-R10` Attestation signature verification honors the configured SignaturePolicy for algorithms such as RS1/RS256/ES256/PS256 and rejects unknown or disallowed algorithms.
- `ATT-R11` Registering a new attestation format at runtime via RegisterAttestationFormat makes the format verifiable without library changes.

**Stories:**
- `ATT-UC01` [P1] RP accepts a packed attestation from a hardware key (ATT-R01, ATT-R02, ATT-R03)
  - Given an attestation object with fmt packed and a valid x5c chain, when CreateCredential runs, then attestation verification succeeds and the credential records the attestation evidence
- `ATT-UC02` [P2] RP rejects attestation from an untrusted or revoked authenticator model (ATT-R09)
  - Given an MDS provider reporting the AAGUID as prohibited, when a login or registration is validated, then it fails with a bad-request error
- `ATT-UC03` [P3] RP registers a custom attestation format (ATT-R11)
  - Given a validation handler for a new fmt name, when RegisterAttestationFormat is called, then objects with that fmt are verified by the handler

## Non-functional
- `NF01` Ceremony challenges are at least 16 bytes generated from crypto/rand; the library generates 32-byte challenges.
- `NF02` WebAuthn instance methods are safe for concurrent use provided the Config is not mutated concurrently; Begin/Finish re-validate the Config on every call.
- `NF03` SessionData must be stored server-side and atomically between Begin and Finish; the library does not persist it.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 97d3de649b4a6903e5f52e3f4b5933ef0c3c5cc8 on main; coverage is partial and focused on ceremonies, registration, authentication and attestation.
- `A02` Credential storage layout is documentation guidance only; persistence is the relying party's responsibility.
- `A03` Signature and attestation policy zero values select the most restrictive/spec-required behavior; finer policy semantics are summarized, not exhaustively enumerated.

## Constraints
- **team**: na: upstream open-source library maintained by the go-webauthn maintainers
- **deadline**: na: library follows upstream tags; no delivery deadline
- **budget_monthly**: na: open-source project without a project budget
- **infra_allowed**: ['in-process Go runtime embedded in the relying-party application']
- **infra_forbidden**: ['external runtime services required by the library itself']

## Technical plan
- **language**: Go library (module github.com/go-webauthn/webauthn), go 1.26+
- **protocol**: WebAuthn/FIDO2 registration and authentication ceremonies; CBOR payloads via fxamacker/cbor
- **crypto**: crypto/* stdlib + go-webauthn/x; JWT helpers via golang-jwt/jwt; TPM attestation via go-tpm
- **attestation**: format registry (packed, tpm, android-key, android-safetynet, apple, fido-u2f, none, compound); FIDO MDS behind the metadata.Provider interface
- **persistence**: none in-library; the relying party stores SessionData between Begin and Finish and Credential records
- `D01` Ship as an embeddable Go library, not a service
  - because: WebAuthn is relying-party-agnostic protocol logic; a library lets each RP own HTTP transport, sessions and user storage
  - rejected: A bundled web server with its own user store
  - accepted_loss: Every relying party must implement SessionData persistence, CSRF/origin checks and credential storage
  - revisit_when: A maintained reference deployment is requested upstream
- `D02` Require server-side SessionData between Begin and Finish, never client-carried state
  - because: NF03 and CER-R11: the challenge, origin and allowed-credential binding must be stored atomically and unmodified
  - rejected: Stateless signed session blobs returned to the client
  - accepted_loss: The relying party needs durable session storage
  - revisit_when: A spec-sanctioned stateless ceremony mode is standardized
- `D03` Attestation trust is policy-driven via AttestationPolicy plus an optional MDS metadata provider
  - because: ATT-R08 and ATT-R09: the zero policy selects the most restrictive behavior and MDS availability varies by authenticator vendor
  - rejected: A hardcoded trust anchor list inside the library
  - accepted_loss: The relying party must configure the policy correctly for its authenticator fleet
  - revisit_when: MDS coverage gaps appear for enterprise authenticators
- `D04` A non-increasing authenticator sign counter sets cloneWarning instead of failing the login
  - because: AUT-R08: counter resets happen on synced passkeys; hard-failing would lock legitimate users out
  - rejected: Rejecting any login whose counter does not advance
  - accepted_loss: Cloned authenticators are flagged for the RP rather than blocked by the library
  - revisit_when: A relying party requires strict clone rejection as policy

## Data model
- **Config**: rpid: string, rpOrigins: list, rpOpaqueOrigins: list, rpTopOrigins: list, timeouts: duration, mediation defaults: enum
  - config -> WebAuthn (one-to-one)
- **SessionData**: challenge: bytes, relyingPartyID: string, origin: string, userID: string, allowedCredentialIDs: list, expires: timestamp, userVerification: enum, extensions: json
  - allowedCredentialIDs -> Credential (many-to-many)
- **WebAuthn**: config: Config
- **CredentialCreation**: response options: PublicKeyCredentialCreationOptions, mediation: enum
- **Credential**: id: bytes, publicKey: COSE_Key, attestationType: string, attestationFormat: string, transport: list, flags: CredentialFlags, authenticator: Authenticator, attestation: AttestationStatement, extensions: json
  - authenticator -> Authenticator (many-to-one)
  - flags -> CredentialFlags (one-to-one)
  - attestation -> AttestationStatement (one-to-one)
- **AttestationObject**: fmt: string, attStmt: json, authData: bytes
  - attStmt -> AttestationStatement (one-to-one)
- **AttestationStatement**: fmt: string, attStmt: json, x5c: list, sig: bytes, certInfo: bytes
- **AttestationPolicy**: required formats: list, self attestation rules: enum
- **MetadataProvider**: aaguid lookup: function, status: enum
- **CredentialAssertion**: response options: PublicKeyCredentialRequestOptions, mediation: enum
- **Authenticator**: aaguid: uuid, signCount: integer, cloneWarning: boolean, attachment: enum
- **CredentialFlags**: userPresent: boolean, userVerified: boolean, backupEligible: boolean, backupState: boolean

## Contracts
- Contract `registration-options-endpoint` [http] ceremonies -> relying-party-app (CER-R01, CER-R02, REG-R01, REG-R02)
  - idempotency: Every Begin call mints a fresh challenge and produces no persisted side effects (CER-R02, CER-R10)
- Contract `registration-finish-endpoint` [http] registration -> ceremonies -> attestation -> relying-party-app (REG-R04, REG-R05, REG-R08, ATT-R02, ATT-R08, CER-R03)
  - idempotency: Finish consumes the session challenge once; replayed, expired or mismatched sessions fail (CER-R03, REG-R04)
- Contract `authentication-options-endpoint` [http] ceremonies -> relying-party-app (AUT-R01, AUT-R02, CER-R02)
  - idempotency: BeginLogin and BeginDiscoverableLogin issue fresh challenges per call (CER-R02, AUT-R01, AUT-R02)
- Contract `authentication-finish-endpoint` [http] authentication -> ceremonies -> attestation -> relying-party-app (AUT-R04, AUT-R06, AUT-R08, AUT-R10, CER-R03)
  - idempotency: Assertion verification is single-use per challenge; unknown credential IDs return ErrorUnknownCredential (AUT-R10)
- Contract `mds-metadata-lookup` [http] attestation -> fido-mds (ATT-R09, ATT-R05)
  - idempotency: AAGUID lookups are read-only; the provider caches metadata externally (ATT-R09)

---
Gate status: OK
