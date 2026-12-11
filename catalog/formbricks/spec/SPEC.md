# Spec (generated; do not edit)

**Experience-management platform where members author surveys, target contacts through triggers and segments, and ingest responses through public endpoints.**  (size M)

**Users:** owner: Organization owner with full control over workspaces, members, teams, billing flags and surveys; manager: Organization manager who administers workspaces, teams, integrations and surveys; member: Regular organization member who authors surveys and reads responses inside granted workspaces; respondent: Anonymous or identified end user who sees a survey and submits response data through the public client API; api_client: External caller authenticated with an organization API key scoped to workspaces by permission

**Scope:** survey document structure, status lifecycle, publish guards and locked fields after publish; display options, scheduling, segments, triggers and attribute targeting; response creation and update, partial and finished states, dedup folding, quotas and outcome; single-use links, PIN protection, verified email, recaptcha and anonymize policy; organizations, workspaces, memberships, teams, invites and API key permissions; webhook subscriptions, signed delivery, SSRF protections and pipeline events

**Out of scope:** user authentication, identity providers, sessions and two-factor setup; Stripe billing, plan catalog, checkout sessions and license procurement; unify-feedback analysis engine, dashboards, charts and AI smart tools; workflows automation engine, MCP server tools and creatives attribution; admin app UI screens, survey editor rendering and link-survey page markup; retention sweep internals beyond their externally visible policy rules

## surveys (SRV) - Survey document model and lifecycle - blocks and questions, status transitions, publish guards, post-publish locks, languages, visibility and archival.
- **Survey**: id, name, type, workspaceId, createdBy, ownerId, visibility, status, questions, blocks, endings, welcomeCard, variables, hiddenFields, displayOption, recontactDays, displayLimit, segmentId, delay, autoClose, publishOn, closeOn, archivedAt, singleUse, pin, isVerifyEmailEnabled, isCaptureIpEnabled, isAnonymizeResponsesEnabled, displayPercentage, surveyClosedMessage, languages, embeddedData, slug
- **SurveyLanguage**: surveyId, languageId, default, enabled
- **Language**: id, code, alias, workspaceId
- **EmbeddedData**: id, key, name, source, dataType, defaultValue, locked, surveyId, workspaceId, directoryId
- States Survey: draft -> inProgress -> paused -> inProgress | completed | archived
- `SRV-R01` A survey belongs to one workspace, is typed link or app, and stores content as JSON blocks, questions, endings, welcome card, variables and hidden fields.
- `SRV-R02` An app survey cannot be published to a non-draft status without at least one trigger or a creative that opens it.
- `SRV-R03` Once a survey is no longer draft, question codes, question types and option texts are locked; only option texts the editor explicitly unlocked may change.
- `SRV-R04` An archived survey is read-only and must be restored before any edit; archive and restore write archivedAt directly and bypass the edit guards.
- `SRV-R05` The unvalidated save path is refused unless both the stored and the submitted status are draft.
- `SRV-R06` The default survey language can only change while the survey has zero responses, serialized by an advisory lock and a row lock that waits for concurrent response inserts.
- `SRV-R07` Writes that touch a live survey's stored content carry the previously read updatedAt so a competing publish committed in between makes the write fail instead of losing texts.
- `SRV-R08` publishOn and closeOn schedule availability, autoClose stops the survey after a fixed count of completed responses and displayPercentage samples the share of matched respondents.
- `SRV-R09` displayOption is one of displayOnce, displayMultiple, displaySome or respondMultiple; recontactDays and displayLimit pace repeat showings to the same contact.
- `SRV-R10` Survey visibility is workspace or restricted; restricted surveys are readable only by their owner and organization owners and managers.
- `SRV-R11` Every accepted visibility change increments visibilityVersion, and a pending flag tracks until the permission service acknowledges the projection.
- `SRV-R12` An embedded data field is local to a survey or shared in the workspace library; a shared key is unique per workspace and immutable, and a locked ingested field ignores submitted values.
- `SRV-R13` Survey languages link enabled languages to the survey with exactly one default; language codes are unique per workspace.

**Stories:**
- `SRV-UC01` [P1] Member publishes a survey (SRV-R02, SRV-R03, SRV-R05)
  - Given a draft app survey with no trigger and no creative, when the member publishes, then the save is rejected
  - Given a published survey, when a save changes a question type, then the save is rejected as a locked field
  - Given a draft save with skip validation, when the stored survey is already live, then the write is refused
- `SRV-UC02` [P1] Member edits a live survey safely under concurrency (SRV-R06, SRV-R07)
  - Given a survey with responses, when a save changes the default language, then the save is rejected
  - Given two writers saving the same live survey, when the second writer's base update is stale, then its write fails instead of overwriting
- `SRV-UC03` [P2] Member controls who can see a survey (SRV-R10, SRV-R11)
  - Given a restricted survey, when a regular member without ownership opens it, then read is denied
  - Given an accepted visibility change, when the projection lags, then visibilityPending stays true until acknowledged
- `SRV-UC04` [P2] Member archives and restores a survey (SRV-R04)
  - Given an archived survey, when a save arrives, then it is rejected as read-only
  - Given an archived survey, when the member restores it, then edits are accepted again
- `SRV-UC05` [P3] Member declares shared embedded data fields (SRV-R12)
  - Given a shared embedded field key already in the workspace library, when another survey links it, then the stored definition wins over the payload's claim
  - Given a locked ingested field, when a response submits a value for it, then the default is stored instead

## responses (RSP) - Public response ingest - creation and update of partial and finished responses, dedup folding, gates, the ingest contract, quotas, outcome and pipeline events.
- **Response**: id, surveyId, contactId, finished, data, variables, ttc, meta, ingestFlags, calBookings, outcome, notShown, contactAttributes, singleUseId, language, displayId, endingId, createdAt
- **Tag**: id, name, workspaceId
- **SurveyQuota**: id, surveyId, name, limit, logic, action, endingCardId, countPartialSubmissions
- **ResponseQuotaLink**: responseId, quotaId, status
- States Response: partial -> finished
- States ResponseQuotaLink: evaluated -> screenedIn | screenedOut
- `RSP-R01` A response is created only for an inProgress survey that belongs to the addressed workspace; a survey in any other status rejects with not-accepting-submissions.
- `RSP-R02` Response updates merge new answers into stored data until finished is true; a finished response refuses every further update with a stable already-finished error, rechecked under a row lock inside the write transaction.
- `RSP-R03` A single-use link survey requires the submission to carry the canonical single-use id derived from the URL suId and suToken, and the survey plus singleUseId pair is unique.
- `RSP-R04` A finished link-survey submission identical to a finished response the same contact created within 60 seconds folds into it, returning the existing id without a new row or event; only identified contacts and link surveys fold.
- `RSP-R05` PIN-protected surveys verify a server-issued PIN token on create and update; verified-email surveys ignore a client-supplied verifiedEmail on update because the address was stamped at create.
- `RSP-R06` The ingest contract runs server-side on every write: undeclared or locked embedded-data values are dropped or defaulted, failed coercions and oversize values produce ingestFlags, and Cal booking records are split out of data into calBookings.
- `RSP-R07` Answers to elements listed in the stored not-shown record are removed before the write; an update that sends no not-shown record reuses the stored one.
- `RSP-R08` Meta keys are whitelisted server-side; the IP address is stored only when isCaptureIpEnabled is on and anonymize is off, and anonymize mode drops or redacts reserved fields per their declared privacy.
- `RSP-R09` File-upload answers are validated against the survey blocks and a multiple-choice other text above the character limit is rejected.
- `RSP-R10` Every create and update evaluates the survey quotas inside the write transaction: a matched quota already full screens the response out, links it as screenedOut and answers quotaFull, while the quota action ends or continues the survey.
- `RSP-R11` Pipeline events responseCreated, responseUpdated and responseFinished enqueue after the write commits, and responseFinished fires exactly once per response at its own false-to-true transition.
- `RSP-R12` A reviewer lowQuality outcome hides the response from analysis exports and feedback records but is never deleted and stays in every count, list, webhook and integration.
- `RSP-R13` Linking a contactId is refused when the contacts feature is not enabled for the organization.
- `RSP-R14` Response data is validated against the survey questions and blocks; the survey for an update is always resolved from the stored response, never from the request body.
- `RSP-R15` Only a finished response computes the total time-to-completion across question timings; partial updates keep their per-question ttc.

**Stories:**
- `RSP-UC01` [P1] Respondent submits a partial then finished response (RSP-R01, RSP-R02, RSP-R14, RSP-R15)
  - Given an inProgress survey, when the respondent posts first answers, then a partial response is created
  - Given the same response id, when the respondent puts more answers plus finished true, then data is merged and the response is finished
  - Given a finished response, when another update arrives, then it is rejected as already finished
- `RSP-UC02` [P1] Mail scanner and recipient submit identical answers (RSP-R04)
  - Given a contact with a finished response from 30 seconds ago with identical data, when the same finished submission repeats, then the existing id is returned and nothing new is stored
  - Given a different answer set, when the submission repeats, then a new response is created
- `RSP-UC03` [P1] Gated link survey enforces its protections at ingest (RSP-R03, RSP-R05)
  - Given a single-use survey, when the submission carries a mismatched singleUseId, then it is rejected
  - Given a PIN survey and no valid token, when the respondent submits, then it is rejected as PIN protected
  - Given a verified-email survey, when an update carries a forged verifiedEmail, then the value is dropped
- `RSP-UC04` [P2] Quota screens a response out when full (RSP-R10)
  - Given a quota whose limit is reached, when a matching response is written, then it is linked screenedOut and the caller sees quotaFull
  - Given a quota configured to end the survey, when it fills, then the respondent is sent to the quota ending or the survey ends
- `RSP-UC05` [P2] Anonymized survey strips identifying metadata (RSP-R06, RSP-R08)
  - Given anonymize enabled, when a response is created, then no IP is stored and reserved fields are dropped or redacted per their privacy
  - Given a submission with extra meta keys, when it is stored, then only whitelisted meta survives

## targeting (TGT) - Who sees a survey and when - action-class triggers, segments and attribute filters, contact identity, displays and recontact pacing.
- **ActionClass**: id, name, key, type, noCodeConfig, workspaceId
- **SurveyTrigger**: id, surveyId, actionClassId
- **Segment**: id, title, description, isPrivate, filters, workspaceId, directoryId
- **SurveyAttributeFilter**: id, attributeKeyId, surveyId, condition, value
- **Contact**: id, directoryId, workspaceId
- **ContactAttributeKey**: id, key, name, isUnique, type, dataType, directoryId, workspaceId
- **ContactAttribute**: id, contactId, attributeKeyId, value, valueNumber, valueDate
- **Display**: id, surveyId, contactId, creativeId, createdAt
- States Display: shown -> responded
- `TGT-R01` An action class is typed code (tracked by a unique key) or noCode (CSS selector or page config); name and key are each unique per workspace.
- `TGT-R02` A survey trigger joins a survey to an action class with at most one row per pair; firing the action marks the survey eligible for display subject to its filters.
- `TGT-R03` A segment is a filter tree over contact attributes, device, survey interactions and nested segments, combined with AND and OR connectors.
- `TGT-R04` An attribute filter with a missing attribute value fails every operator except isNotSet; isSet requires a non-empty value.
- `TGT-R05` A survey attribute filter restricts display to contacts whose attribute equals or notEquals a configured value, one filter per survey and attribute key.
- `TGT-R06` A contact attribute key declares a dataType of string, number or date persisted into value, valueNumber or valueDate, and isUnique keys such as userId identify a contact inside its directory.
- `TGT-R07` showConditions on an app survey are evaluated in the respondent browser when a trigger fires; startLogic rules run before the first question on load.
- `TGT-R08` A display row records each survey shown and is created only for an inProgress survey of the addressed workspace, with creative attribution checked server-side when a creative opened it.
- `TGT-R09` A display carrying a userId materializes a contact in the workspace contact directory by its unique userId attribute before the display links to it.
- `TGT-R10` Recontact pacing combines the survey displayOption, recontactDays and displayLimit so a contact is re-shown only within the configured cadence.

**Stories:**
- `TGT-UC01` [P1] Member wires a survey to in-app triggers and a segment (TGT-R01, TGT-R02, TGT-R03)
  - Given a code action class with key checkout_completed, when the app tracks it, then every survey triggered by it becomes eligible
  - Given a segment combining attribute plan equals enterprise AND device mobile, when a desktop free contact triggers the action, then the survey is not shown
- `TGT-UC02` [P1] Respondent action records a display with contact identity (TGT-R08, TGT-R09)
  - Given a userId never seen, when a display is created, then a contact with the userId attribute is materialized first
  - Given a paused survey, when a display is posted, then it is rejected as not accepting submissions
  - Given a creativeId not tied to the survey, when a display claims it, then the attribution is dropped
- `TGT-UC03` [P2] Member restricts a survey to attribute-filtered contacts (TGT-R04, TGT-R05)
  - Given a filter country equals Germany, when a contact without that attribute triggers the survey, then it is not shown
  - Given a filter plan notEquals free, when a contact has plan pro, then the survey is shown
- `TGT-UC04` [P2] Contacts are deduplicated by unique attribute keys (TGT-R06)
  - Given a directory where userId is a unique attribute key, when two submissions carry the same userId, then they resolve to the same contact
- `TGT-UC05` [P3] Repeat exposure is paced per contact (TGT-R10)
  - Given a displayOnce survey, when the same contact triggers it again, then it is not shown
  - Given a respondMultiple survey, when the contact finishes it and triggers again within recontactDays, then it is not re-shown

## organization (ORG) - Tenant structure and membership - organizations, workspaces, roles, teams with per-workspace permissions, invites, API keys and retention policies.
- **Organization**: id, name, billing, isAIEnabled, limits, isContactsEnabled, isResponseMetadataEnabled, isInAppSurveyEnabled, retentionPolicy
- **Workspace**: id, name, organizationId, slug, retentionPolicy
- **Team**: id, name, organizationId
- **TeamUser**: teamId, userId, role
- **WorkspaceTeam**: workspaceId, teamId, permission
- **Membership**: organizationId, userId, role, status
- **Invite**: id, email, name, organizationId, role, teamIds, expiresAt, accepted
- **ApiKey**: id, hashedKey, label, organizationId
- **ApiKeyWorkspace**: apiKeyId, workspaceId, permission
- **RetentionPolicy**: id, scope, responsesDays, contactsDays, action, warnDays
- **RetentionExemption**: id, retentionPolicyId, targetType, targetId
- States Membership: pending -> active | inactive
- `ORG-R01` An organization groups members and workspaces; every survey, contact, webhook and integration hangs off a workspace inside one organization.
- `ORG-R02` A membership role is owner, manager or member; billing.payments.stripe from billing is gated to the owner.
- `ORG-R03` A team assigns users a team role of admin or contributor; a team admin may edit the team's own membership but has no organization role.
- `ORG-R04` A team is granted per-workspace permission of read, readWrite or manage; workspace manage resolves from membership role or team grants and lets a manager edit survey-level fields such as visibility.
- `ORG-R05` An invite binds an email to an organization role and optional team grants until it is accepted or expires.
- `ORG-R06` An API key holds per-workspace permissions of read, write or manage; permissionRequirements make handlers declare the level each operation needs.
- `ORG-R07` Auth is established once per call and passed as context so workspace ownership is rechecked per request against the session or key.
- `ORG-R08` Workspace creation seeds a default segment, the default language and starter action classes, and personal-account workspaces seed nothing so their idempotent flag skips recreating starter data.
- `ORG-R09` A retention policy declares response and contact day limits plus an action of delete or anonymize; warnDays warns before the destructive action.
- `ORG-R10` A retention exemption protects a single survey or contact and is enforced by a partial unique index on its target type and target id.
- `ORG-R11` Organization feature flags such as contacts, response metadata and in-app surveys gate whole capability groups at the permission layer rather than per endpoint.

**Stories:**
- `ORG-UC01` [P1] Manager grants a team controlled workspace access (ORG-R03, ORG-R04)
  - Given a team granted readWrite on workspace A only, when a team member edits a survey in workspace B, then the edit is denied
  - Given a team admin who is not an organization manager, when they add a user to their own team, then it is allowed
- `ORG-UC02` [P1] Owner scopes an API key per workspace (ORG-R06, ORG-R07)
  - Given a key with write on workspace A, when it calls a write endpoint for workspace B, then it is denied
  - Given a key with only read permission, when it calls a manage operation, then it is denied
- `ORG-UC03` [P2] Owner invites a member directly into teams (ORG-R05)
  - Given an invite carrying team grants, when the invitee accepts, then the membership and team roles are created
  - Given an expired invite, when the invitee accepts, then it is rejected
- `ORG-UC04` [P2] Retention exempts protected targets (ORG-R09, ORG-R10)
  - Given a survey under an exemption, when the retention sweep runs, then its responses are kept
  - Given a second exemption for the same survey, when it is created, then the unique index rejects the duplicate
- `ORG-UC05` [P3] Feature flags gate whole capability groups (ORG-R11)
  - Given contacts disabled, when a response links a contactId, then it is refused

## integrations (INT) - Outbound data plumbing - webhook subscriptions, signed and re-validated delivery with SSRF protections, pipeline consumers and third-party integrations.
- **Webhook**: id, name, url, source, triggers, surveyIds, secret, createdAt
- **Integration**: id, type, config, workspaceId
- **Pipeline**: id, workspaceId, type, channelId, channelName, enabled, events, config, campaigns, createdBy
- `INT-R01` A webhook subscribes to triggers responseCreated, responseUpdated or responseFinished, may filter to a set of surveys, and a test trigger validates connectivity on demand.
- `INT-R02` Webhook delivery fetches only http or https URLs; credentials or userinfo in the URL are rejected at delivery time.
- `INT-R03` The delivery request re-validates the URL against a CIDR block list covering private, link-local, reserved, NAT64, Teredo and 6to4 ranges plus IPv4-mapped forms, and allows no redirects.
- `INT-R04` Delivery resolves DNS once and pins a dispatcher to the resolved public addresses so a second resolution cannot rebind to an internal IP, with the hostname kept for TLS.
- `INT-R05` Deliveries follow the Standard Webhooks scheme with an id, timestamp and secret-computed signature the consumer verifies.
- `INT-R06` Pipeline consumers process responseCreated and responseFinished events per workspace; an enabled pipeline posts to its configured channel, and the outbox is processed by at least one worker.
- `INT-R07` An integration type is one of googleSheets, notion, airtable or slack, holds OAuth config and is unique per workspace and type.
- `INT-R08` A finishing response creates or completes a feedback record so downstream integrations see one record per finished response.
- `INT-R09` The response pipeline is a durable five-step sequence - persist, notify, contact enrichment, integrations and final completion - so an interrupted run resumes from its last step.
- `INT-R10` Delivery failures, DNS blocks and unknown-host errors are surfaced as typed delivery errors so a consumer can tell a refused endpoint from a transient failure.

**Stories:**
- `INT-UC01` [P1] Member subscribes a webhook to finished responses (INT-R01, INT-R05)
  - Given a webhook for responseFinished on survey S, when a response on S finishes, then a signed delivery is attempted
  - Given a webhook filtered to survey S, when a response on another survey finishes, then no delivery is attempted
- `INT-UC02` [P1] Malicious webhook targets are refused (INT-R02, INT-R03, INT-R04)
  - Given a URL embedding user:pass credentials, when delivery runs, then it is refused before any request
  - Given a URL resolving to 169.254.169.254, when delivery runs, then the metadata address is blocked
  - Given a hostname resolving once to a public IP then to 127.0.0.1, when delivery runs, then the pinned dispatcher still reaches only the first resolution's public address
- `INT-UC03` [P2] Pipeline delivers a finished response to a channel (INT-R06, INT-R08, INT-R09)
  - Given an enabled pipeline on responseFinished, when a response finishes, then the event reaches the channel
  - Given a pipeline run interrupted mid-way, when the worker resumes, then it continues from the persisted step without repeating finished ones
- `INT-UC04` [P2] Member connects a spreadsheet integration (INT-R07)
  - Given a googleSheets integration configured, when a response finishes, then the mapped questions are appended
  - Given an existing slack integration, when a second slack integration is created, then the uniqueness on workspace and type rejects it

## Non-functional
- `NF01` Tenant data is isolated by workspace inside an organization, and uniqueness constraints are scoped to the workspace, organization or contact directory rather than global.
- `NF02` Authorization facts such as survey visibility are projected asynchronously to the permission service, fenced by a monotonically increasing visibility version.
- `NF03` Public ingest endpoints re-validate every client-supplied value server-side; reserved fields, calBookings and ingestFlags are always server-computed, never accepted from the request.
- `NF04` Time-to-completion, meta and reserved fields are written from a fixed server whitelist so arbitrary keys cannot reach stored response data.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream formbricks/formbricks at commit 464a1c0f0ae68b79b8bff6bc2706801f79dba50e on branch main.
- `A02` Coverage targets the survey-to-response core; enterprise-edition internals are recorded only where they define observable ingest or permission behavior.
- `A03` The environmentId of older SDKs is resolved to a workspace by a compatibility layer treated as a single client id.

## Constraints
- **team**: Formbricks GmbH core team plus open-source contributors; multi-tenant SaaS operated by the vendor
- **deadline**: na: continuously shipped open-source product, no fixed deadline
- **budget_monthly**: na: VC-backed company product, no public budget
- **infra_allowed**: ['Node.js / TypeScript with Next.js 16 and React', 'PostgreSQL 18 with pgvector via Prisma ORM', 'Redis / Valkey for cache, rate limiting and BullMQ queues', 'SpiceDB (AuthZed) permission service', 'BullMQ background jobs in packages/jobs', 'S3-compatible object storage', 'Docker Compose and Helm chart deployment']
- **infra_forbidden**: ['MongoDB or other non-PostgreSQL primary database', 'in-process-only authorization bypassing SpiceDB projections']

## Technical plan
- **backend**: TypeScript monorepo (Turborepo): Next.js 16 app in apps/web plus packages/* libraries
- **database**: PostgreSQL 18 with pgvector image, accessed via Prisma ORM in packages/database
- **cache_queue**: Redis / Valkey for cache and rate limiting; BullMQ queues in packages/jobs
- **authz**: SpiceDB (AuthZed) permission service fed by async visibility projections fenced by a version (see NF02)
- **storage**: S3-compatible object storage via packages/storage for file-upload answers
- **deploy**: Docker Compose (docker/docker-compose.yml) and Helm charts for Kubernetes
- `D01` Authorization facts are projected asynchronously to SpiceDB fenced by a visibility version
  - because: Synchronous permission checks would couple every write to the authz service; fencing keeps projections ordered (see NF02)
  - rejected: Checking permissions only in Postgres - duplicates the relationship graph SpiceDB already models
  - accepted_loss: Permission changes are eventually consistent; stale grants persist until projection catches up
  - revisit_when: Projection lag causes visible authorization errors
- `D02` Public ingest re-validates every client value server-side against a fixed whitelist
  - because: Public endpoints are unauthenticated attack surface; reserved fields must never be client-writable (see NF03, NF04)
  - rejected: Trusting SDK-serialized payloads - allows arbitrary keys and forged reserved fields
  - accepted_loss: Duplicated validation logic between client SDK and server
  - revisit_when: Schema versioning makes dual validation unsustainable
- `D03` BullMQ durable jobs carry the five-step response pipeline (persist, notify, enrichment, integrations, finalize)
  - because: Webhook and integration fan-out must survive process restarts and retry independently (see INT-R09)
  - rejected: Inline post-response processing in the request - ingest latency and lost deliveries on crash
  - accepted_loss: Pipeline stages are at-least-once; consumers must tolerate duplicates
  - revisit_when: Pipeline ordering guarantees become a product requirement
- `D04` Monorepo with shared packages (database, jobs, surveys, storage) consumed by apps/web
  - because: The web app, workers and libraries share Prisma schema, types and pipeline code
  - rejected: Separate repositories per service - version skew across the ingest contract
  - accepted_loss: Build orchestration complexity (Turborepo) and a single deployable boundary
  - revisit_when: A component needs independent release cadence
- `D05` Helm charts deploy the stack to Kubernetes
  - because: constraints.infra_allowed lists Helm/Kubernetes deployment and upstream ships charts/ for it
  - rejected: Docker Compose only - lacks the scaling and service management multi-tenant SaaS needs
  - accepted_loss: Kubernetes operational burden for self-hosters; Compose remains supported
  - revisit_when: Self-hosted demand shifts to simpler orchestrators

## Data model
- **Organization**: id: string, name: string, billing: json, isAIEnabled: bool, limits: json, isContactsEnabled: bool, isResponseMetadataEnabled: bool, isInAppSurveyEnabled: bool, retentionPolicy: json
  - organizationId -> Workspace (one-to-many)
  - organizationId -> Membership (one-to-many)
  - organizationId -> Team (one-to-many)
  - organizationId -> Invite (one-to-many)
  - organizationId -> ApiKey (one-to-many)
- **Workspace**: id: string, name: string, organizationId: string, slug: string, retentionPolicy: json
  - organizationId -> Organization (many-to-one)
  - workspaceId -> Survey (one-to-many)
  - workspaceId -> Contact (one-to-many)
  - workspaceId -> Segment (one-to-many)
  - workspaceId -> Language (one-to-many)
  - workspaceId -> ContactAttributeKey (one-to-many)
  - workspaceId -> EmbeddedData (one-to-many)
  - workspaceId -> WorkspaceTeam (one-to-many)
- **Team**: id: string, name: string, organizationId: string
  - organizationId -> Organization (many-to-one)
  - teamId -> TeamUser (one-to-many)
  - teamId -> WorkspaceTeam (one-to-many)
- **TeamUser**: teamId: string, userId: string, role: string
  - teamId -> Team (many-to-one)
- **WorkspaceTeam**: workspaceId: string, teamId: string, permission: string
  - workspaceId -> Workspace (many-to-one)
  - teamId -> Team (many-to-one)
- **Membership**: organizationId: string, userId: string, role: string, status: string
  - organizationId -> Organization (many-to-one)
- **Invite**: id: string, email: string, name: string, organizationId: string, role: string, teamIds: list, expiresAt: datetime, accepted: bool
  - organizationId -> Organization (many-to-one)
- **ApiKey**: id: string, hashedKey: string, label: string, organizationId: string
  - organizationId -> Organization (many-to-one)
  - apiKeyId -> ApiKeyWorkspace (one-to-many)
- **ApiKeyWorkspace**: apiKeyId: string, workspaceId: string, permission: string
  - apiKeyId -> ApiKey (many-to-one)
  - workspaceId -> Workspace (many-to-one)
- **RetentionPolicy**: id: string, scope: string, responsesDays: int, contactsDays: int, action: string, warnDays: int
  - retentionPolicyId -> RetentionExemption (one-to-many)
- **RetentionExemption**: id: string, retentionPolicyId: string, targetType: string, targetId: string
  - retentionPolicyId -> RetentionPolicy (many-to-one)
- **Survey**: id: string, name: string, type: string, workspaceId: string, createdBy: string, ownerId: string, visibility: string, status: string, questions: json, blocks: json, endings: json, welcomeCard: json, variables: json, hiddenFields: list, displayOption: string, recontactDays: int, displayLimit: int, segmentId: string, delay: int, autoClose: int, publishOn: datetime, closeOn: datetime, archivedAt: datetime, singleUse: bool, pin: bool, isVerifyEmailEnabled: bool, isCaptureIpEnabled: bool, isAnonymizeResponsesEnabled: bool, displayPercentage: int, surveyClosedMessage: string, languages: list, embeddedData: json, slug: string
  - workspaceId -> Workspace (many-to-one)
  - segmentId -> Segment (many-to-one)
  - surveyId -> Response (one-to-many)
  - surveyId -> SurveyQuota (one-to-many)
  - surveyId -> SurveyLanguage (one-to-many)
  - surveyId -> SurveyTrigger (one-to-many)
  - surveyId -> Display (one-to-many)
  - surveyId -> EmbeddedData (one-to-many)
  - surveyId -> SurveyAttributeFilter (one-to-many)
  - surveyIds -> Webhook (one-to-many)
- **SurveyLanguage**: surveyId: string, languageId: string, default: bool, enabled: bool
  - surveyId -> Survey (many-to-one)
  - languageId -> Language (many-to-one)
- **Language**: id: string, code: string, alias: string, workspaceId: string
  - workspaceId -> Workspace (many-to-one)
  - languageId -> SurveyLanguage (one-to-many)
- **EmbeddedData**: id: string, key: string, name: string, source: string, dataType: string, defaultValue: string, locked: bool, surveyId: string, workspaceId: string, directoryId: string
  - surveyId -> Survey (many-to-one)
  - workspaceId -> Workspace (many-to-one)
- **Response**: id: string, surveyId: string, contactId: string, finished: bool, data: json, variables: json, ttc: int, meta: json, ingestFlags: json, calBookings: json, outcome: json, notShown: json, contactAttributes: json, singleUseId: string, language: string, displayId: string, endingId: string, createdAt: datetime
  - surveyId -> Survey (many-to-one)
  - contactId -> Contact (many-to-one)
  - responseId -> ResponseQuotaLink (one-to-many)
- **Tag**: id: string, name: string, workspaceId: string
  - workspaceId -> Workspace (many-to-one)
- **SurveyQuota**: id: string, surveyId: string, name: string, limit: int, logic: json, action: string, endingCardId: string, countPartialSubmissions: bool
  - surveyId -> Survey (many-to-one)
  - quotaId -> ResponseQuotaLink (one-to-many)
- **ResponseQuotaLink**: responseId: string, quotaId: string, status: string
  - responseId -> Response (many-to-one)
  - quotaId -> SurveyQuota (many-to-one)
- **ActionClass**: id: string, name: string, key: string, type: string, noCodeConfig: json, workspaceId: string
  - workspaceId -> Workspace (many-to-one)
  - actionClassId -> SurveyTrigger (one-to-many)
- **SurveyTrigger**: id: string, surveyId: string, actionClassId: string
  - surveyId -> Survey (many-to-one)
  - actionClassId -> ActionClass (many-to-one)
- **Segment**: id: string, title: string, description: string, isPrivate: bool, filters: json, workspaceId: string, directoryId: string
  - workspaceId -> Workspace (many-to-one)
  - segmentId -> Survey (one-to-many)
- **SurveyAttributeFilter**: id: string, attributeKeyId: string, surveyId: string, condition: string, value: string
  - surveyId -> Survey (many-to-one)
  - attributeKeyId -> ContactAttributeKey (many-to-one)
- **Contact**: id: string, directoryId: string, workspaceId: string
  - workspaceId -> Workspace (many-to-one)
  - contactId -> Response (one-to-many)
  - contactId -> ContactAttribute (one-to-many)
  - contactId -> Display (one-to-many)
- **ContactAttributeKey**: id: string, key: string, name: string, isUnique: bool, type: string, dataType: string, directoryId: string, workspaceId: string
  - workspaceId -> Workspace (many-to-one)
  - attributeKeyId -> ContactAttribute (one-to-many)
- **ContactAttribute**: id: string, contactId: string, attributeKeyId: string, value: string, valueNumber: float, valueDate: datetime
  - contactId -> Contact (many-to-one)
  - attributeKeyId -> ContactAttributeKey (many-to-one)
- **Display**: id: string, surveyId: string, contactId: string, creativeId: string, createdAt: datetime
  - surveyId -> Survey (many-to-one)
  - contactId -> Contact (many-to-one)
- **Webhook**: id: string, name: string, url: string, source: string, triggers: list, surveyIds: list, secret: string, createdAt: datetime
  - surveyIds -> Survey (many-to-many)
- **Integration**: id: string, type: string, config: json, workspaceId: string
  - workspaceId -> Workspace (many-to-one)
- **Pipeline**: id: string, workspaceId: string, type: string, channelId: string, channelName: string, enabled: bool, events: list, config: json, campaigns: list, createdBy: string
  - workspaceId -> Workspace (many-to-one)

## Contracts
- Contract `public_response_ingest` [http] responses -> respondent -> api_client (RSP-R01, RSP-R02, RSP-R04, RSP-R06, RSP-R10)
  - idempotency: Finished link-survey submissions identical within 60s fold into the stored response
  - on_failure: Validation errors return typed responses; partial responses remain updatable until finished
- Contract `webhook_delivery` [event] responses -> Webhook subscribers (INT-R01, INT-R02, INT-R03, INT-R04, INT-R05, INT-R10)
  - idempotency: Standard Webhooks signature carries an id; consumers can dedupe on the delivery id
  - on_failure: Delivery failures surface as typed delivery errors; retries are handled by the delivery pipeline
- Contract `response_pipeline` [queue] responses -> integrations (INT-R06, INT-R08, INT-R09)
  - idempotency: Pipeline steps are durable and keyed per response; finishing creates or completes one feedback record
  - on_failure: BullMQ retries failed steps; step ordering is preserved per response
- Contract `permission_projection` [event] surveys -> SpiceDB (SRV-R07, ORG-R05)
  - idempotency: Each projection carries a monotonically increasing visibility version; stale writes are fenced out
  - on_failure: Projection failures retry via the job queue until SpiceDB catches up

---
Gate status: OK
