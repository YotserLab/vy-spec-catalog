# Spec (generated; do not edit)

**Heyform is an open-source form builder: teams create branded forms with logic, payments and integrations, and collect validated submissions from anonymous respondents.**  (size L)

**Users:** user: Registered account owner; manages profile, sessions and account lifecycle.; owner: Workspace owner role; full control including ownership and billing-adjacent settings.; admin: Workspace admin role; elevated member management per role guard.; collaborator: Workspace member who creates and edits forms in assigned projects.; member: Workspace member with restricted project access.; respondent: Anonymous person who opens and submits a published form.; api-key: Programmatic credential acting on behalf of its owner within granted scopes.

**Scope:** User accounts, sessions, verification codes and scheduled account deletion; Workspaces (teams), roles, invitations and ownership management; Projects and project membership inside a workspace; Form builder data: fields, logic, variables, translations, draft/publish, trash lifecycle, quotas; Public submission endpoint: tokens, validation, IP/quota/choice limits, spam, categories, privacy; Third-party app integrations with OAuth/API-key auth and delivery records; Stripe Connect payments on form fields; Scoped REST API keys and the MCP endpoint

**Out of scope:** The webapp UI implementation details (React components, styling); Heyform Cloud hosted billing/plan enforcement beyond quota flags; Email template content and deliverability; Self-hosted infrastructure concerns (Docker, MongoDB/PostgreSQL ops)

## users (USR) - Heyform accounts with email/OAuth login, device sessions, verification codes and scheduled deletion.
- **User**: id, email, name, passwordHash, emailVerified, isBlocked, isDeletionScheduled, deletionScheduledAt, lang, socialAccounts
- **Session**: userId, deviceId, lastSeenAt, expiresAt
- **VerificationCode**: key, code, expiresAt
- States User: active -> deletion_scheduled -> deleted
- States Session: active -> expired | revoked
- `USR-R01` Accounts are identified by a unique email; login accepts password or social OAuth providers linked to the account.
- `USR-R02` Passwords are stored only as bcrypt hashes; plaintext values are never persisted.
- `USR-R03` A successful login creates or renews a session keyed by device id, expiring after the configured session max age (15 days by default).
- `USR-R04` Credential attempts are rate-limited per key: at most 5 failures inside a 15-minute window before requests are rejected.
- `USR-R05` Email verification codes are 6-digit numeric codes valid for a bounded time, with at most 5 outstanding codes per key.
- `USR-R06` A verification code is single-use: it is consumed on first check and rejected when expired or unknown.
- `USR-R07` Resending a verification code is throttled by a short cooldown and a daily cap per address (20/day by default).
- `USR-R08` Account deletion requires an emailed confirmation code; verifying it schedules deletion after a grace interval (2 days by default) that can be cancelled.
- `USR-R09` When the grace period ends, the user is removed from every workspace and project, social accounts are deleted, and the user record is deleted.
- `USR-R10` A user who is the last owner of a workspace cannot leave it silently: the workspace and its forms are dissolved instead.
- `USR-R11` Changing the account email requires a verification code sent to the new address.
- `USR-R12` Every authentication event (login, OAuth, failures) is recorded as a user activity for audit.
- `USR-R13` Password reset uses a single-use emailed code; on success all existing sessions of the user are invalidated and an alert email is sent.
- `USR-R14` Sessions are carried in cookies configured for the deployment (HttpOnly/Secure/SameSite) and cross-origin access is restricted by CORS configuration.

**Stories:**
- `USR-UC01` [P1] User registers and verifies email to activate the account (USR-R01, USR-R05, USR-R06)
  - Given a new email, when the user registers and submits the emailed code, then the account is verified and can log in
  - Given a used or expired code, when the user submits it again, then it is rejected
- `USR-UC02` [P1] User logs in and stays signed in across sessions (USR-R03, USR-R04)
  - Given valid credentials, when the user logs in, then a device session is created with the configured max age
  - Given 6 failed attempts in 15 minutes, when another attempt arrives, then it is rejected until the window resets
- `USR-UC03` [P2] User schedules and cancels account deletion (USR-R08, USR-R09, USR-R10)
  - Given a valid deletion code, when confirmed, then deletion is scheduled and an alert email is sent
  - Given a scheduled deletion, when the user cancels before the deadline, then the account stays active

## workspaces (WKS) - Multi-tenant workspaces with owner/admin/collaborator/member roles, email and link invitations, and serialized ownership changes.
- **Workspace**: id, name, ownerId, ownerIds, inviteCode, inviteCodeExpireAt, removeBranding, settings
- **WorkspaceMember**: teamId, memberId, role, lastSeenAt
- **WorkspaceInvitation**: teamId, email, expiresAt
- States WorkspaceMember: active -> removed
- States WorkspaceInvitation: pending -> accepted | expired | revoked
- States Workspace: active -> deleted
- `WKS-R01` Every workspace keeps at least one owner; removing the last owner is rejected.
- `WKS-R02` Ownership changes (grant, revoke, transfer) require the actor to be an owner and run serialized under a per-workspace membership lock.
- `WKS-R03` Ownership transfer replaces the actor with the target as owner when the target is not already an owner.
- `WKS-R04` Members join a workspace through an emailed invitation or the workspace invite link code; the code expires and is rotated on schedule.
- `WKS-R05` Email invitations expire 7 days after creation; sending them is throttled to 100 recipients per hour per user and per workspace.
- `WKS-R06` Removing a member also removes their project memberships across all workspace projects; owners cannot be removed as members.
- `WKS-R07` When a member leaves or is removed, or a new member joins, project memberships are synchronized automatically.
- `WKS-R08` Deleting a workspace deletes all of its projects and, transitively, the forms they contain.
- `WKS-R09` Workspace roles are owner, admin, collaborator and member; privileged operations are gated by role checks in addition to membership.
- `WKS-R10` Non-owner members only see projects they explicitly belong to; owners see all projects in the workspace.
- `WKS-R11` The removeBranding workspace setting controls whether the Heyform branding is hidden on public forms.
- `WKS-R12` Membership and administrative actions are recorded as workspace activity entries, complementing per-user auth activity records.

**Stories:**
- `WKS-UC01` [P1] Owner invites teammates by email (WKS-R04, WKS-R05)
  - Given a workspace with an invite code, when the owner submits member emails, then invitation emails are sent and throttled per hour
  - Given an expired invitation, when the invitee tries to join, then it is rejected
- `WKS-UC02` [P1] Owner transfers ownership safely (WKS-R01, WKS-R02, WKS-R03)
  - Given two owners, when one transfers ownership to a member, then the member becomes owner and the actor loses ownership
  - Given a sole owner, when a removal is attempted, then it is rejected
- `WKS-UC03` [P2] Member is removed and loses project access (WKS-R06, WKS-R07, WKS-R10)
  - Given a member in 3 projects, when they are removed from the workspace, then all project memberships are deleted

## projects (PRJ) - Projects group forms inside a workspace; membership controls which members can see them.
- **Project**: id, teamId, name, ownerId, createdAt
- **ProjectMember**: projectId, memberId
- States Project: active -> deleted
- States ProjectMember: active -> removed
- `PRJ-R01` Every project belongs to exactly one workspace and inherits its tenancy boundary.
- `PRJ-R02` A member who joins a workspace is automatically added to the workspace's default project so they can see its forms.
- `PRJ-R03` Non-owner members can only access projects where they hold a project membership; owners bypass this check.
- `PRJ-R04` Forms are scoped to a project; moving a form requires membership in both source and target projects.
- `PRJ-R05` Deleting a project deletes its forms; deleting the workspace deletes all its projects.
- `PRJ-R06` Project names are validated (non-empty, trimmed, up to 100 characters) on create and rename.
- `PRJ-R07` The default project is the one created together with the workspace and is resolved explicitly when adding joiners.

**Stories:**
- `PRJ-UC01` [P1] Workspace member accesses only their projects (PRJ-R02, PRJ-R03, PRJ-R04)
  - Given a new workspace member, when they join, then they are added to the default project
  - Given a member outside project B, when they request a form in B, then access is denied
- `PRJ-UC02` [P2] Owner organizes forms by moving them between projects (PRJ-R04, PRJ-R06)
  - Given a form in project A, when the owner moves it to project B, then its projectId updates and members of B gain access

## forms (FRM) - Forms hold fields, logic, variables, translations and settings; edits are drafted and only publishing makes them live.
- **Form**: id, teamId, projectId, memberId, name, description, kind, interactiveMode, fields, draftFields, logics, draftLogics, variables, hiddenFields, translations, settings, themeSettings, stripeAccount, status, version, publishedAt, fieldsUpdatedAt, retentionAt, suspended
- **FormField**: id, kind, title, properties, layout, validations
- States Form: draft -> published -> trashed -> deleted
- `FRM-R01` A form belongs to a workspace and a project and counts against the workspace form quota; the quota is unlimited when set to -1.
- `FRM-R02` Field, logic, hidden-field and variable edits are written to drafts; publishing copies the draft fields and logics to the live version and stamps publishedAt once.
- `FRM-R03` A published form is publicly reachable only while settings.active is true, the form is not suspended, and the current time is inside the configured open/closed window.
- `FRM-R04` Moving a form to trash sets status TRASH and deactivates it; restore returns it to NORMAL; only trashed forms can be permanently deleted.
- `FRM-R05` Trashed forms carry a retention deadline; a scheduled job permanently deletes trashed forms once the deadline passes.
- `FRM-R06` The public form payload never exposes secrets: passwords, Stripe credentials and quiz scores or expected answers are stripped before serving.
- `FRM-R07` Form settings support password protection, Google reCAPTCHA, time limit, open/close expiration window, progress bar, question list, navigation arrows and a language switcher.
- `FRM-R08` A password-protected form verifies the password server-side against a bcrypt hash and issues a short-lived encrypted token bound to the form and anonymous visitor.
- `FRM-R09` Legacy plaintext form passwords are migrated to bcrypt hashes transparently on the first successful verification.
- `FRM-R10` Form logic (navigate, calculate) and variables are evaluated on the server at submission time against the published version, never trusting client state.
- `FRM-R11` AI-powered form translation is budgeted at 50 translation jobs per hour per user and per workspace; exceeding either budget rejects the request.
- `FRM-R12` Translations are stored per language against published text paths; outdated translations are recomputed when fields change.
- `FRM-R13` Every public form open increments the form visit counter used by analytics and reports.
- `FRM-R14` Uploads (form images and file-answer attachments) are validated against a MIME allowlist plus magic-byte signatures, stored on local disk or S3, and served inline only for images.
- `FRM-R15` Forms are searchable by name within the caller's workspace scope.

**Stories:**
- `FRM-UC01` [P1] Member builds and publishes a form (FRM-R01, FRM-R02, FRM-R03)
  - Given a draft form, when the member edits fields and publishes, then the live fields update and publishedAt is set
  - Given a published form, when settings.active is false, then the public endpoint rejects submissions
- `FRM-UC02` [P1] Member trashes and later purges a form (FRM-R04, FRM-R05)
  - Given a published form, when moved to trash, then it becomes inactive and status TRASH
  - Given a trashed form past retention, when the purge job runs, then the form is permanently deleted
- `FRM-UC03` [P2] Owner protects a form with a password (FRM-R07, FRM-R08, FRM-R09)
  - Given a password-protected form, when a visitor submits a wrong password, then verification fails
  - Given a legacy plaintext password, when the correct password is verified, then it is stored as a bcrypt hash

## submissions (SUB) - Anonymous respondents open a form, pass captcha/password/time checks, and their answers are validated, limited, categorized and stored.
- **Submission**: id, formId, teamId, title, category, status, answers, hiddenFields, variables, ip, language, userAgent, startAt, endAt, pseudonymId
- **SubmissionIpLimit**: formId, ip, count, expiredAt
- States Submission: received -> stored -> categorized -> exported | deleted
- `SUB-R01` Opening a form requires it to exist, be active, not suspended and inside its open window; each open increments the visit counter and returns an encrypted open token.
- `SUB-R02` Completing a submission requires a valid open token; when the form has a password, a valid password token bound to the visitor is also required.
- `SUB-R03` Answers are validated on the server against the published fields and logic; invalid submissions are rejected with per-field errors and nothing is stored.
- `SUB-R04` A submission the logic marks as discarded, or a time-up partial submission with no valid answers, returns success but stores nothing and sends no notifications.
- `SUB-R05` A per-form IP limit counts submissions per client IP (or per anonymous device id when configured by device) and rejects submissions over the configured count, honoring an optional time window.
- `SUB-R06` When an IP-limited submission fails to store for another reason, the consumed IP count is released so the respondent can retry.
- `SUB-R07` A per-form submission quota is enforced under a lock against the authoritative stored count; exceeding it rejects the submission.
- `SUB-R08` Options configured with per-choice limits reject the submission naming the full option, checked under the same lock as the quota.
- `SUB-R09` When spam filtering is enabled, answers and IP are checked and flagged submissions are categorized as spam instead of inbox.
- `SUB-R10` When archive is disabled, submissions are stored with private status; otherwise they are public and categorized inbox by default.
- `SUB-R11` When pseudonym generation is enabled, each stored submission gets a collision-retried XXXX-XXXX pseudonym id that is returned to the respondent.
- `SUB-R12` Client IPs are stored with submissions unless disabled by configuration; when disabled, limits and dedup use an HMAC hash of the address instead.
- `SUB-R13` Respondents behind shared NAT can be limited per device instead of per IP when the form enables limit-by-device.
- `SUB-R14` Team members can recategorize submissions (inbox, spam, starred, archive), edit stored answers, mark as private and delete them; exports are produced on demand.
- `SUB-R15` Each stored submission queues notification emails to the form owner and configured extra recipients in the form's language; per-form settings control reply-to, subject naming and skipping the owner, and failed recipients are retried without re-mailing successes.

**Stories:**
- `SUB-UC01` [P1] Respondent completes a published form (SUB-R01, SUB-R02, SUB-R03, SUB-R10)
  - Given an open published form, when the respondent submits valid answers, then a submission is stored in the inbox category
  - Given an invalid answer, when submitted, then the request fails with field errors and nothing is stored
- `SUB-UC02` [P1] Form enforces quota and IP limits (SUB-R05, SUB-R06, SUB-R07, SUB-R08, SUB-R13)
  - Given the quota is reached, when another submission arrives, then it is rejected with a quota error
  - Given a failed store after IP check, when the error propagates, then the IP counter is released
- `SUB-UC03` [P2] Owner triages submissions (SUB-R09, SUB-R14)
  - Given spam filtering enabled, when a submission is flagged, then it lands in the spam category
  - Given submissions in inbox, when the owner marks one starred, then its category updates

## integrations (INT) - Third-party apps (Slack, Sheets, etc.) attach to a form and receive each submission asynchronously with reconnect handling.
- **App**: uniqueId, name, category, status, authType, clientId, redirectUri
- **Integration**: id, formId, appId, config, connectionId, apiKey, apiKeyHint, status
- **IntegrationConnection**: id, teamId, provider, accountId, scopes, tokenVersion
- **IntegrationRecord**: integrationId, submissionId, status, attempts, deliveredAt
- States Integration: pending -> active -> disabled | needs_reconnect
- States App: pending -> active -> discarded | banned
- `INT-R01` An integration binds exactly one marketplace app to one form; the (formId, appId) pair is unique per form.
- `INT-R02` Every stored submission queues a delivery job for each active integration of the form.
- `INT-R03` When an app's OAuth grant is revoked or expired, the integration moves to needs_reconnect and deliveries are held until the account is reconnected.
- `INT-R04` After reconnect, held records are resent automatically for integrations that became active again.
- `INT-R05` Apps authenticated by API key store the secret encrypted server-side and only expose a hint to clients.
- `INT-R06` Delivery records are kept for 30 days and purged by a scheduled job; they let owners inspect what was sent.
- `INT-R07` A delivery job that finishes after its integration was deleted cannot resurrect records or notifications.
- `INT-R08` Marketplace apps are moderated: entries move through pending, active, discarded and banned states.
- `INT-R09` Per-app job options (retry/backoff) come from the app definition, not from user input.

**Stories:**
- `INT-UC01` [P1] Member connects an app to a form (INT-R01, INT-R02)
  - Given a form without a Slack integration, when the member configures it, then each new submission queues a delivery
  - Given an existing integration for the app, when configured again, then the config updates instead of duplicating
- `INT-UC02` [P2] Integration recovers after OAuth expiry (INT-R03, INT-R04)
  - Given a revoked OAuth grant, when a delivery is attempted, then the integration is marked needs_reconnect and the record is held
  - Given the member reconnects the account, when resend runs, then held records are delivered

## payments (PAY) - Form owners connect a Stripe account; payment fields charge respondents via PaymentIntents confirmed by webhook.
- **StripeAccount**: accountId, email, chargesEnabled
- **PaymentIntent**: id, amount, currency, status, metadata
- **PaymentAnswer**: submissionId, fieldId, amount, currency, billingDetails, pendingPaymentIntentId, paymentIntentId
- States PaymentIntent: requires_payment -> succeeded | failed
- `PAY-R01` Connecting Stripe uses OAuth; the account is accepted only when charges are enabled and details are submitted.
- `PAY-R02` A payment field's amount and currency are resolved from the published form configuration and variables, never from respondent-supplied values.
- `PAY-R03` On submission with a payment answer and a connected Stripe account, a PaymentIntent is created on the connected account and its client secret is returned to the respondent.
- `PAY-R04` The payment answer stores a pending payment intent id; it is marked paid only when the webhook confirms the matching intent succeeded.
- `PAY-R05` The Stripe webhook payload signature is verified before any state change.
- `PAY-R06` Revoking the Stripe account flags the form so future payment submissions cannot charge.

**Stories:**
- `PAY-UC01` [P1] Respondent pays for a form (PAY-R02, PAY-R03, PAY-R04, PAY-R05)
  - Given a form with a payment field and connected Stripe, when the respondent submits, then a PaymentIntent client secret is returned
  - Given a forged webhook, when it arrives with an invalid signature, then it is rejected
  - Given a successful payment, when the webhook arrives, then the answer's paymentIntentId is set
- `PAY-UC02` [P2] Owner disconnects Stripe (PAY-R01, PAY-R06)
  - Given a connected account missing charges_enabled, when OAuth completes, then onboarding fails
  - Given a connected account, when revoked, then the form no longer creates payment intents

## api-access (API) - Users mint scoped API keys (ak-heyform-...) to manage workspaces, projects, forms and submissions via REST and MCP.
- **ApiKey**: id, ownerId, tokenHash, tokenPrefix, tokenSuffix, name, scopes, workspaceAccess, workspaces, projects, expiresAt, lastUsedAt
- **WorkspaceApiAccess**: workspaceId, scopes, projectIds
- States ApiKey: active -> revoked | expired
- `API-R01` API keys have the format ak-heyform- followed by 64 alphanumeric characters; only a hash of the token is stored.
- `API-R02` Requests authenticate with a Bearer token; malformed tokens, unknown hashes, expired keys and keys of blocked or deletion-scheduled owners are rejected.
- `API-R03` Scopes are drawn from a fixed set: workspaces, projects, forms, members and submissions in read/write, plus users:read.
- `API-R04` Each endpoint enforces its required scope; a key without it gets forbidden even if the owner has UI access.
- `API-R05` Key access can be limited to all workspaces or a selected set, and within them to selected projects only.
- `API-R06` API-created resources go through the same validation as the UI: names, form drafts sanitization, choice branching, CSS safety and answer validation.
- `API-R07` The MCP endpoint exposes the same operations as tools; destructive tools require explicit confirmation metadata while additive tools are flagged.
- `API-R08` API keys cannot exceed the owner's own permissions: workspace membership and project membership still apply underneath.
- `API-R09` List endpoints paginate with page/limit parameters (default page size 30 for submissions) and reject out-of-scope identifiers.

**Stories:**
- `API-UC01` [P1] User creates a scoped key and reads submissions (API-R01, API-R02, API-R03, API-R04, API-R05)
  - Given a key with submissions:read on workspace W, when listing submissions of a form in W, then data is returned
  - Given a key without forms:write, when creating a form, then the request is forbidden
- `API-UC02` [P2] Agent uses the MCP endpoint (API-R02, API-R07)
  - Given a valid key, when an MCP client calls list_forms, then only in-scope projects' forms are returned

## Non-functional
- `NF01` Public endpoints are unauthenticated but rate-limited and token-gated; submission writes are serialized per form for quota correctness.
- `NF02` Secrets (passwords, API keys, Stripe credentials, form passwords) are stored hashed or encrypted and never returned to clients.
- `NF03` Delivery and analytics side effects are asynchronous via queues so submission latency stays bounded.
- `NF04` The server supports MongoDB and PostgreSQL repositories behind the same interfaces.
- `NF05` A health endpoint exposes liveness for deployment probes.
- `NF06` Background work runs on Bull queues with deterministic job ids for deduplication and configured retry/backoff.

## Assumptions (assumed, not confirmed)
- `A01` Assumed the 'next' branch (v3 rewrite, NestJS monorepo) is the canonical codebase since it is the default branch and release source.
- `A02` Assumed default limits from environments (session 15d, deletion grace 2d, invites 7d, records 30d, translation 50/h) are representative; they are configurable.

## Constraints
- **team**: open-source community maintainers; no fixed delivery team
- **deadline**: na: rolling community release model, no fixed deadline
- **budget_monthly**: na: community edition is free and self-hosted
- **infra_allowed**: ['docker-compose self-hosted deployment', 'MongoDB', 'PostgreSQL', 'Redis', 'S3-compatible object storage', 'Node.js 22 runtime']

## Technical plan
- **backend**: NestJS (TypeScript) modular monolith in pnpm monorepo packages/server
- **frontend**: React SPA (packages/webapp) + embeddable form-renderer package
- **database**: MongoDB or PostgreSQL behind shared repository interfaces (DATABASE_DIALECT switch)
- **cache_queue**: Redis for sessions, per-form submission locks and Bull job queues
- **storage**: local disk or S3-compatible object storage for uploads and replay payloads
- **jobs**: Bull queues with deterministic job ids, retry/backoff (NF06)
- **integrations**: per-app modules under apps/ (Google Sheets, OAuth2 providers, Privatus Analytics, generic webhook)
- `D01` Keep MongoDB and PostgreSQL repositories behind the same interfaces selected by DATABASE_DIALECT.
  - because: Self-hosters run either database; the dual-repository pattern (NF04) avoids forcing a migration.
  - rejected: Single database engine or ORM abstraction layer.
  - accepted_loss: Two repository implementations per entity must be kept in sync.
  - revisit_when: One dialect is dropped upstream or a third engine is requested.
- `D02` Serialize submission writes per form with a Redis lock and enforce quotas against the stored count.
  - because: Quota and per-choice limits must be exact under concurrent respondents (NF01, SUB-R07).
  - rejected: Read-then-write without locking or approximate counters.
  - accepted_loss: A hot form serializes its submissions, bounding write throughput per form.
  - revisit_when: Sharding or a dedicated counter store becomes necessary at scale.
- `D03` Deliver integrations and notifications asynchronously via Bull queues after the submission is stored.
  - because: Third-party latency must not block the respondent (NF03, INT-R02).
  - rejected: Synchronous webhook/HTTP calls inside the submit request.
  - accepted_loss: Deliveries are eventually consistent and need retry/reconnect handling (INT-R03).
  - revisit_when: A delivery SLA tighter than queue latency is required.
- `D04` Store only hashes of API keys and form passwords; verify Stripe webhooks by signature before mutating state.
  - because: Secrets must never be recoverable from the database or spoofable (NF02, API-R01, PAY-R05).
  - rejected: Storing plaintext credentials or skipping webhook signature checks.
  - accepted_loss: Key/password recovery is impossible; rotation requires issuing new secrets.
  - revisit_when: A compliance regime demands auditable secret rotation.

## Data model
- **ApiKey**: id: string, ownerId: ref User, tokenHash: string, tokenPrefix: string, tokenSuffix: string, name: string, scopes: list, workspaceAccess: enum, workspaces: list, projects: list, expiresAt: datetime, lastUsedAt: datetime
  - ownerId -> User (many-to-one)
- **WorkspaceApiAccess**: workspaceId: ref Workspace, scopes: list, projectIds: list
  - workspaceId -> Workspace (many-to-one)
- **Form**: id: string, teamId: ref Workspace, projectId: ref Project, memberId: ref User, name: string, description: string, kind: enum, interactiveMode: enum, fields: json, draftFields: json, logics: json, draftLogics: json, variables: json, hiddenFields: json, translations: json, settings: json, themeSettings: json, stripeAccount: string, status: enum, version: int, publishedAt: datetime, fieldsUpdatedAt: datetime, retentionAt: datetime, suspended: bool
  - teamId -> Workspace (many-to-one)
  - projectId -> Project (many-to-one)
  - memberId -> User (many-to-one)
  - formId -> Submission (one-to-many)
- **FormField**: id: string, kind: enum, title: string, properties: json, layout: json, validations: json
- **App**: uniqueId: string, name: string, category: string, status: enum, authType: enum, clientId: string, redirectUri: string
- **Integration**: id: string, formId: ref Form, appId: ref App, config: json, connectionId: ref IntegrationConnection, apiKey: encrypted, apiKeyHint: string, status: enum
  - formId -> Form (many-to-one)
  - appId -> App (many-to-one)
  - connectionId -> IntegrationConnection (many-to-one)
  - integrationId -> IntegrationRecord (one-to-many)
- **IntegrationConnection**: id: string, teamId: ref Workspace, provider: string, accountId: string, scopes: list, tokenVersion: int
  - teamId -> Workspace (many-to-one)
- **IntegrationRecord**: integrationId: ref Integration, submissionId: ref Submission, status: enum, attempts: int, deliveredAt: datetime
  - integrationId -> Integration (many-to-one)
  - submissionId -> Submission (many-to-one)
- **StripeAccount**: accountId: string, email: string, chargesEnabled: bool
- **PaymentIntent**: id: string, amount: int, currency: string, status: enum, metadata: json
- **PaymentAnswer**: submissionId: ref Submission, fieldId: ref FormField, amount: int, currency: string, billingDetails: json, pendingPaymentIntentId: string, paymentIntentId: string
  - submissionId -> Submission (many-to-one)
  - fieldId -> FormField (many-to-one)
- **Project**: id: string, teamId: ref Workspace, name: string, ownerId: ref User, createdAt: datetime
  - teamId -> Workspace (many-to-one)
  - ownerId -> User (many-to-one)
  - projectId -> ProjectMember (one-to-many)
  - projectId -> Form (one-to-many)
- **ProjectMember**: projectId: ref Project, memberId: ref User
  - projectId -> Project (many-to-one)
  - memberId -> User (many-to-one)
- **Submission**: id: string, formId: ref Form, teamId: ref Workspace, title: string, category: string, status: enum, answers: json, hiddenFields: json, variables: json, ip: string, language: string, userAgent: string, startAt: datetime, endAt: datetime, pseudonymId: string
  - formId -> Form (many-to-one)
  - teamId -> Workspace (many-to-one)
- **SubmissionIpLimit**: formId: ref Form, ip: string, count: int, expiredAt: datetime
  - formId -> Form (many-to-one)
- **User**: id: string, email: string, name: string, passwordHash: string, emailVerified: bool, isBlocked: bool, isDeletionScheduled: bool, deletionScheduledAt: datetime, lang: string, socialAccounts: json
  - userId -> Session (one-to-many)
  - ownerId -> ApiKey (one-to-many)
  - memberId -> WorkspaceMember (one-to-many)
- **Session**: userId: ref User, deviceId: string, lastSeenAt: datetime, expiresAt: datetime
  - userId -> User (many-to-one)
- **VerificationCode**: key: string, code: string, expiresAt: datetime
- **Workspace**: id: string, name: string, ownerId: ref User, ownerIds: list, inviteCode: string, inviteCodeExpireAt: datetime, removeBranding: bool, settings: json
  - ownerId -> User (many-to-one)
  - teamId -> Project (one-to-many)
  - teamId -> WorkspaceMember (one-to-many)
  - teamId -> WorkspaceInvitation (one-to-many)
  - teamId -> Form (one-to-many)
  - teamId -> Submission (one-to-many)
- **WorkspaceMember**: teamId: ref Workspace, memberId: ref User, role: enum, lastSeenAt: datetime
  - teamId -> Workspace (many-to-one)
  - memberId -> User (many-to-one)
- **WorkspaceInvitation**: teamId: ref Workspace, email: string, expiresAt: datetime
  - teamId -> Workspace (many-to-one)

## Contracts
- Contract `public-form-read` [http] forms -> submissions (F, R, M, -, R, 0, 3, ,,  , F, R, M, -, R, 0, 6, ,,  , S, U, B, -, R, 0, 1)
  - idempotency: form opens are counted but idempotent per open token
- Contract `submission-create` [http] submissions -> forms -> payments -> integrations (S, U, B, -, R, 0, 2, ,,  , S, U, B, -, R, 0, 3, ,,  , S, U, B, -, R, 0, 5, ,,  , S, U, B, -, R, 0, 7)
  - idempotency: server-side validation and per-form lock make retries safe (SUB-R03, SUB-R07)
- Contract `integration-delivery` [queue] submissions -> integrations (I, N, T, -, R, 0, 2, ,,  , I, N, T, -, R, 0, 3, ,,  , I, N, T, -, R, 0, 4, ,,  , I, N, T, -, R, 0, 6)
  - idempotency: one delivery job per active integration per submission (INT-R02)
  - on_failure: integration moves to needs_reconnect; held records resend after reconnect (INT-R03, INT-R04)
- Contract `stripe-webhook` [http] Stripe -> payments (P, A, Y, -, R, 0, 4, ,,  , P, A, Y, -, R, 0, 5)
  - idempotency: webhook signature verified; payment answer marked paid only for matching succeeded intent (PAY-R04, PAY-R05)
- Contract `stripe-oauth-connect` [http] payments -> Stripe (P, A, Y, -, R, 0, 1)
  - idempotency: OAuth callback binds the connected account once charges are enabled (PAY-R01)
- Contract `integration-oauth` [http] integrations -> Google -> Slack (I, N, T, -, R, 0, 3, ,,  , I, N, T, -, R, 0, 5)
  - idempotency: OAuth grants stored as IntegrationConnection with token versioning (INT-R05)
- Contract `ai-translation` [job] forms -> OpenAI (F, R, M, -, R, 1, 1, ,,  , F, R, M, -, R, 1, 2)
  - idempotency: 50 jobs/hour/user and /workspace budget; deterministic job ids dedupe (FRM-R11)
  - on_failure: budget exhaustion rejects the request; translations recompute on field change (FRM-R12)
- Contract `scoped-rest-api` [http] api-access -> workspaces -> projects -> forms -> submissions (A, P, I, -, R, 0, 2, ,,  , A, P, I, -, R, 0, 3, ,,  , A, P, I, -, R, 0, 4, ,,  , A, P, I, -, R, 0, 8)
  - idempotency: Bearer ak-heyform key auth; every endpoint enforces its scope (API-R02, API-R04)
- Contract `mcp-tools` [http] api-access -> workspaces -> projects -> forms -> submissions (A, P, I, -, R, 0, 7)
  - idempotency: same operations as REST; destructive tools require explicit confirmation (API-R07)

---
Gate status: OK
