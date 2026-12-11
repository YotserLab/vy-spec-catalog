# Spec (generated; do not edit)

**Open-source conversational bot builder where workspace members compose graph-based chatbots, publish immutable snapshots and collect structured respondent answers through chat sessions.**  (size M)

**Users:** admin: Workspace administrator who manages members, invitations, plan-gated settings and every typebot in the workspace; member: Non-guest workspace member who authors, edits, publishes and deletes typebots and reads results; collaborator: User granted per-typebot READ, WRITE or FULL_ACCESS, always mirrored as a GUEST workspace member; respondent: Anonymous end user who chats with a published typebot and produces a result; api_client: External integration calling the chat API or authenticated REST API with a user API token

**Scope:** typebot document structure with groups, blocks, items, edges, events and variables; draft editing rules, optimistic concurrency, sanitization and plan gates; variable interpolation, inline code, conditions, AB tests and set-variable history; publish/unpublish of immutable snapshots, chat sessions, result lifecycle and answers; workspaces, member roles, collaborator grants, seats and chats limits; webhook/HTTP blocks, SSRF protections, scoped credentials and result file access

**Out of scope:** user authentication, magic links, OAuth providers and API token management; Stripe checkout, subscription lifecycle and invoice handling beyond plan flags; WhatsApp-specific channel orchestration beyond shared session rules; builder UI screens, drag-and-drop canvas behavior and theme/template marketplaces; template gallery contents, analytics aggregations and telemetry event payloads; self-hosting deployment, SMTP/email templates and radar fraud heuristics internals

## graph (GPH) - Structure, editing and lifecycle of the versioned typebot document - groups, blocks, items, edges, events, variables, identifiers and deletion.
- **Typebot**: id, version, name, icon, groups, events, variables, edges, theme, settings, publicId, customDomain, folderId, workspaceId, spaceId, isArchived, isClosed, whatsAppCredentialsId, riskLevel, resultsTablePreferences, createdAt, updatedAt
- **Group**: id, title, graphCoordinates, blocks
- **Edge**: id, from, to
- **Event**: id, type, graphCoordinates, outgoingEdgeId
- **Variable**: id, name, value, isSessionVariable
- **DashboardFolder**: id, name, parentFolderId, workspaceId
- States Typebot: draft -> published -> unpublished -> published | archived
- `GPH-R01` A typebot stores its whole flow as one versioned JSON document holding ordered canvas-positioned groups, ordered blocks per group, top-level edges, variables, optional events, theme and settings.
- `GPH-R02` Document versions 3, 4 and 5 are legacy and have no events; version 6 documents must keep exactly one start event as the first element of the events tuple, followed by any other event types.
- `GPH-R03` Blocks are discriminated by type across bubble (text, image, video, embed, audio), input (text, number, email, url, date, time, phone, choice, picture choice, payment, rating, file, cards), logic and integration families.
- `GPH-R04` An edge connects a source - a block, a block item, an AB-test path or an event - to a target group and optionally a specific target block.
- `GPH-R05` publicId accepts only letters, digits, dashes and dots, must be unique across all typebots and, on the hosted cloud, must be at least 4 characters long.
- `GPH-R06` customDomain must be a valid domain optionally followed by a path; the domain part must exist among the workspace custom domains and the full domain plus path must be unique across typebots.
- `GPH-R07` An update carrying an updatedAt older than the stored one by more than 5 seconds is rejected with a conflict unless the client explicitly passes the overwrite flag.
- `GPH-R08` Only a fixed whitelist of typebot fields can be updated, and persisted settings are re-sanitized per workspace plan so a FREE workspace always keeps branding enabled and WhatsApp disabled.
- `GPH-R09` On save, credentialsId and proxyCredentialsId not belonging to the typebot workspace are stripped, and a block referencing a webhook id not owned by that typebot is rejected.
- `GPH-R10` On save, a variable bound to an input block is forced to isSessionVariable false, while a variable produced only by a session-scoped computation such as Transcript is forced to isSessionVariable true.
- `GPH-R11` Importing a typebot file re-runs the version migrations and rejects the file when no start event can be resolved after migration.
- `GPH-R12` Deleting a typebot archives its results, deletes its published snapshot, flags isArchived, clears publicId and customDomain and removes the workspace-scoped storage objects.
- `GPH-R13` Blocks of type file input prevent publishing on FREE plans, and detaching WhatsApp credentials also disables WhatsApp in the published snapshot settings.

**Stories:**
- `GPH-UC01` [P1] Member edits a flow and saves the typebot document (GPH-R01, GPH-R04, GPH-R07)
  - Given a typebot in a workspace where the user is a member, when they save reordered groups and a new edge, then the document is persisted as a whole
  - Given a stored updatedAt newer than the submitted one by more than 5 seconds, when the member saves without overwrite, then the update is rejected as a conflict
- `GPH-UC02` [P1] Member assigns share identifiers to a typebot (GPH-R05, GPH-R06)
  - Given a publicId already used by another typebot, when the member saves, then the update is rejected as not available
  - Given a customDomain whose base domain is not registered in the workspace, when the member saves, then the domain is dropped
- `GPH-UC03` [P2] Member imports a typebot JSON file into a workspace (GPH-R02, GPH-R11)
  - Given a v5 file without events, when the member imports it, then migrations convert it to the current version
  - Given a file whose start event cannot be resolved after migration, when the member imports it, then the import is rejected as invalid
- `GPH-UC04` [P2] Member deletes a typebot with existing results (GPH-R12)
  - Given a typebot with results and a published snapshot, when the member deletes it, then the results are archived, the snapshot is removed and the typebot is flagged archived
- `GPH-UC05` [P2] Plan gates are enforced when saving settings and blocks (GPH-R08, GPH-R09, GPH-R10)
  - Given a FREE workspace typebot saved with branding disabled, when the document is sanitized, then branding is forced back on
  - Given a block referencing credentials of another workspace, when the member saves, then the credential reference is stripped

## logic (LGC) - Variable model, text interpolation, condition and AB-test routing inside the flow, and the history captured per result.
- **Variable**: id, name, value, isSessionVariable
- **Condition**: logicalOperator, comparisons
- **Comparison**: id, variableId, comparisonOperator, value
- **SetVariableHistoryItem**: resultId, index, variableId, blockId, blockIndex, value
- **VisitedEdge**: resultId, edgeId, index
- `LGC-R01` A variable value is a string or a list of nullable strings; isSessionVariable marks values that exist only for the current session.
- `LGC-R02` Text templates interpolate {{name}} variables and evaluate {{= code =}} inline expressions; a failing inline expression falls back to plain variable substitution.
- `LGC-R03` A comparison without a variableId or without a comparison operator always evaluates to false.
- `LGC-R04` A condition evaluates its comparisons with AND by default or OR when configured; a condition with an empty comparison list evaluates to false.
- `LGC-R05` The supported comparison operators are exactly Equal to, Not equal, Contains, Does not contain, Greater than, Greater or equal to, Less than, Less or equal to, Is set, Is empty, Starts with, Ends with, Matches regex and Does not match regex.
- `LGC-R06` String comparisons apply Unicode normalization and are case and accent insensitive; when either side is a list the comparison is applied element-wise with every or some semantics per operator.
- `LGC-R07` Greater and less comparisons coerce each side to a number, else to a timestamp, else to its string length; a value starting with a plus sign is never treated as a number.
- `LGC-R08` Regex operators accept /pattern/flags syntax; an invalid or empty pattern is a non-match for Matches regex.
- `LGC-R09` A condition block walks its items in order and follows the outgoing edge of the first item whose condition passes; when none passes it falls back to the block default outgoing edge.
- `LGC-R10` An AB test block draws a random percentage and follows the a item edge when below aPercent (default 50), otherwise the b item edge; a missing edge ends the branch.
- `LGC-R11` A set-variable block supports computed value types such as Now, Today, Moment of the day, Random ID, Environment name, Transcript, User ID and Result ID, and each execution appends an ordered SetVariableHistoryItem for transcript replay.
- `LGC-R12` Every edge traversed during a session appends a VisitedEdge row keyed by resultId and index, preserving the exact walk for analytics and replay.
- `LGC-R13` A typebot link block pushes the linked typebot onto a session queue; when the linked flow ends without merging, its own result is marked completed and execution resumes in the parent typebot.

**Stories:**
- `LGC-UC01` [P1] Builder routes the flow based on a variable value (LGC-R03, LGC-R04, LGC-R09)
  - Given a condition block whose first item requires variable age greater than 18, when the respondent age is 20, then the first item edge is followed
  - Given a condition block where no item passes, when the flow reaches it, then the default outgoing edge is followed
  - Given a condition with an empty comparisons list, when it is evaluated, then it never passes
- `LGC-UC02` [P1] Session computes and stores variable values (LGC-R01, LGC-R11)
  - Given a set-variable block of type Now, when it executes, then the variable holds the current timestamp and a history item is appended
  - Given a variable flagged isSessionVariable, when the result is persisted, then its value is not written to the result
- `LGC-UC03` [P2] Builder splits traffic between two branches (LGC-R10)
  - Given an AB test with aPercent 30, when a random draw below 30 occurs, then the a item edge is followed
  - Given an AB test whose b item has no edge, when the draw falls on b, then the flow branch ends
- `LGC-UC04` [P2] Builder personalizes bubbles with variables and inline code (LGC-R02)
  - Given a text containing {{= name.toUpperCase() =}}, when the variable name is set, then the bubble shows the evaluated expression
  - Given an inline expression that throws, when the text is parsed, then plain variable substitution is applied instead
- `LGC-UC05` [P2] Flow jumps into a linked typebot and comes back (LGC-R13)
  - Given a typebot link to a second published typebot, when the linked flow ends without merging, then its result is completed and the parent flow resumes at the queued edge

## runtime (RUN) - Publication of immutable snapshots and the respondent-facing chat loop - sessions, flow walking, results, answers, logs and session expiry.
- **PublicTypebot**: id, typebotId, version, groups, events, variables, edges, theme, settings, lastActivityAt, createdAt, updatedAt
- **ChatSession**: id, state, isReplying, createdAt, updatedAt
- **Result**: id, typebotId, variables, isCompleted, hasStarted, isArchived, lastChatSessionId, createdAt
- **Answer**: resultId, blockId, groupId, variableId, content
- **AnswerV2**: id, resultId, blockId, content, attachedFileUrls
- **Log**: id, resultId, status, context, description, details
- States PublicTypebot: absent -> published -> updated | unpublished
- States Result: created -> hasStarted -> isCompleted | isArchived
- States ChatSession: active -> waiting_input | waiting_external_event -> active | completed | expired
- `RUN-R01` Publishing copies the draft groups, events, edges, variables, theme and settings into a single PublicTypebot snapshot; republishing overwrites that snapshot in place.
- `RUN-R02` Unpublishing deletes the PublicTypebot snapshot while the draft document and previously collected results are untouched.
- `RUN-R03` Publishing is rejected when the flow contains a file input block on a FREE workspace, and is forbidden when the computed risk score exceeds 80, which also deletes any existing snapshot, unless the typebot or workspace was verified.
- `RUN-R04` startChat resolves the snapshot by publicId or request-host custom domain, and rejects archived or missing bots, closed bots and quarantined or suspended workspaces with the configured bot-closed message.
- `RUN-R05` startChat mints a new session id; isOnlyRegistering registers the state without executing; and preview runs on the draft, requires an authenticated user, never creates a result and returns unfiltered logs.
- `RUN-R06` The walk starts at the start event edge on v6 or the first group outgoing edge on legacy versions, emits consecutive bubbles and stops at the first input block, webhook wait, embed waitForEvent or dedicated-reply action.
- `RUN-R07` Progress metadata is returned only when the theme progress bar is enabled and reports exactly 100 once the flow ends without a pending input.
- `RUN-R08` continueChat requires an existing non-WhatsApp session and rejects it once updatedAt plus the session expiryTimeout has elapsed.
- `RUN-R09` Chat requests are rejected when the request origin is not in the bot security allowedOrigins, except viewer-hosted embeds whose iframe referrer origin is allowed.
- `RUN-R10` A result becomes isCompleted only when the flow ends with no pending input or dedicated reply; once true the flag is never written back to false.
- `RUN-R11` hasStarted is written true only once at least one answer was collected; sessions producing no answer leave the result unstarted.
- `RUN-R12` Only non-session variables holding a value are persisted into Result.variables; session variables are filtered out at save time.
- `RUN-R13` When rememberUser is enabled, startChat with an existing resultId resumes that result answers and variables; otherwise a fresh result id is minted per start.
- `RUN-R14` On live completion the chat session row is deleted while the result, answers, logs, visited edges and variable history are kept; V1 answers are unique per result, block and group so re-answering overwrites, while V2 answers are appended rows that may carry attached file urls.
- `RUN-R15` Result listings expose only rows with hasStarted true and isArchived false ordered by createdAt descending and require read access; deleting results archives them in batches of 100 and removes their stored objects.

**Stories:**
- `RUN-UC01` [P1] Member publishes a draft so respondents can chat (RUN-R01, RUN-R03)
  - Given a draft typebot with write access, when the member publishes, then a snapshot of the current document is created
  - Given a FREE workspace draft containing a file input, when the member publishes, then the publish is rejected
  - Given a bot whose risk score exceeds 80, when the member publishes, then the publish is forbidden and any existing snapshot is deleted
- `RUN-UC02` [P1] Respondent starts a chat and answers until the flow ends (RUN-R04, RUN-R06, RUN-R10, RUN-R11)
  - Given a published bot, when the respondent calls startChat, then a session id and the first message batch plus the pending input are returned
  - Given a session waiting on an input, when the respondent continues with a valid answer, then the flow resumes and the next messages are returned
  - Given a flow that ends without further input, when the last answer is processed, then the result is marked completed and the session row is deleted
- `RUN-UC03` [P1] Member reviews collected results (RUN-R10, RUN-R11, RUN-R12, RUN-R15)
  - Given results with zero answers, when the member lists results, then unstarted rows are excluded
  - Given a completed result, when the member reads it, then only non-session variables with values are present
- `RUN-UC04` [P2] Respondent resumes an abandoned session (RUN-R08, RUN-R13)
  - Given a session updated more than expiryTimeout ago, when the respondent continues, then the request is rejected as expired
  - Given rememberUser enabled and a prior resultId, when the respondent restarts, then previous answers and variables are reloaded
- `RUN-UC05` [P2] Member audits a misbehaving flow in preview versus live (RUN-R05, RUN-R09)
  - Given a live session response, when the client reads logs, then entries flagged as potentially sensitive are filtered out
  - Given a preview run by an authenticated member, when logs are returned, then they are unfiltered and no result row is created
  - Given a request from an origin outside allowedOrigins, when it reaches the chat API, then it is rejected as forbidden

## workspaces (WRK) - Multi-tenant workspaces, member roles, workspace and per-typebot invitations, plan-driven seat and chat limits, and workspace deletion.
- **Workspace**: id, name, icon, plan, stripeId, customChatsLimit, customSeatsLimit, chatsHardLimit, isQuarantined, isSuspended, isPastDue, isVerified, additionalChatsIndex, additionalStorageIndex
- **MemberInWorkspace**: userId, workspaceId, role, createdAt
- **WorkspaceInvitation**: id, email, workspaceId, type
- **CollaboratorsOnTypebots**: userId, typebotId, type
- **Invitation**: email, typebotId, type
- **CustomDomain**: name, workspaceId
- States Workspace: active -> past_due | suspended | quarantined | deleted
- States Invitation: pending -> collaborator_created | revoked
- `WRK-R01` Workspace members hold exactly one of ADMIN, MEMBER or GUEST; only ADMIN members can invite members, change roles, remove members or delete the workspace.
- `WRK-R02` Write access to a typebot requires a non-GUEST workspace membership or a collaborator grant of WRITE or FULL_ACCESS; suspended or past-due workspaces block every write.
- `WRK-R03` Read access to a typebot additionally accepts READ collaborators, anyone when the typebot public share setting is enabled, and users whose email is in the admin allowlist.
- `WRK-R04` A user joining a workspace by invitation gets an explicit role; a user invited to collaborate on a single typebot is materialized as a GUEST member that sees only its granted typebots.
- `WRK-R05` Inviting an email creates the membership directly when the account exists and a pending WorkspaceInvitation otherwise; either path sends an invitation email.
- `WRK-R06` The seats limit counts non-GUEST members plus pending invitations and rejects new invitations once the plan limit is reached; limits are FREE and OFFERED 1, STARTER 2, PRO 5, LIFETIME 8, ENTERPRISE 10, unbounded for UNLIMITED and CUSTOM, and a customSeatsLimit overrides the plan value.
- `WRK-R07` Monthly chat limits are FREE 200, STARTER 2000, PRO 10000 and ENTERPRISE 100000; UNLIMITED, LIFETIME, OFFERED and CUSTOM are unbounded and a customChatsLimit overrides the plan value.
- `WRK-R08` A user can be ADMIN of at most 2 FREE workspaces, and a FREE workspace cannot be created within 24 hours of the last FREE workspace membership created for that user.
- `WRK-R09` Creating a workspace rejects a name the creator already uses in another of their workspaces and always grants the creator the ADMIN role.
- `WRK-R10` Seat counting and invitation creation run inside one serializing transaction so concurrent invites cannot overshoot the seats limit.
- `WRK-R11` Granting a collaborator an email that already holds a grant on the same typebot is rejected as a duplicate; unknown emails get a pending typebot Invitation instead.
- `WRK-R12` Collaborator grants are READ, WRITE or FULL_ACCESS; a GUEST workspace member holding no grant has no typebot access.
- `WRK-R13` Deleting a workspace removes the row, deletes all workspace storage objects and cancels every subscription of its Stripe customer; suspended and quarantined workspaces also block respondent sessions.

**Stories:**
- `WRK-UC01` [P1] Admin invites a teammate to the workspace (WRK-R01, WRK-R05, WRK-R06, WRK-R10)
  - Given an admin inviting an existing user email, when the invite is submitted, then a member row is created and an email is sent
  - Given a FREE workspace that already seats one member, when the admin invites another, then the invite is rejected as seats limit reached
  - Given two concurrent invitations racing for the last seat, when both submit, then only one is accepted
- `WRK-UC02` [P1] Member shares a single typebot with an external collaborator (WRK-R04, WRK-R11, WRK-R12)
  - Given a WRITE invitation to an existing user, when it is submitted, then a collaborator grant and a GUEST membership are created
  - Given an email already granted on the typebot, when the member invites it again, then the invite is rejected as a duplicate
- `WRK-UC03` [P2] Member permissions drive every typebot operation (WRK-R02, WRK-R03)
  - Given a GUEST member without collaborator grant, when they open the typebot, then access is denied
  - Given a suspended workspace, when a member writes to a typebot, then the write is forbidden
- `WRK-UC04` [P2] User creates additional workspaces under free-tier rules (WRK-R08, WRK-R09)
  - Given a user already ADMIN of two FREE workspaces, when they create a third, then the creation is forbidden
  - Given a name already used by one of the user workspaces, when they create the workspace, then it is rejected as a duplicate
- `WRK-UC05` [P3] Admin deletes the whole workspace (WRK-R01, WRK-R13)
  - Given an admin deleting the workspace, when the call succeeds, then the row, its stored files and its Stripe subscriptions are removed

## integrations (INT) - Outbound HTTP and webhook blocks, SSRF defenses, scoped credentials, file uploads and media caching used while a session executes.
- **Webhook**: id, url, method, queryParams, headers, body, typebotId
- **Credentials**: id, workspaceId, userId, name, type, data, iv
- **UploadedFile**: key, workspaceId, typebotId, resultId, fileName
- **RuntimeMediaIdCache**: publicTypebotId, provider, url, mediaId, expiresAt
- **PendingWebhook**: room, blockId, nonce, expiresAt
- States PendingWebhook: issued -> resumed | expired
- `INT-R01` Webhook, Zapier, Make.com and Pabbly Connect blocks interpolate variables into URL, query params, headers and body, execute during the flow and map configured response fields back to variables.
- `INT-R02` Outbound request URLs accept only http and https, and hosts resolving to loopback, private, link-local, cloud metadata or other special-use ranges are rejected, with an env allowlist that exempts only RFC1918 hosts.
- `INT-R03` Requests carrying cloud metadata service headers such as AWS IMDS token headers are rejected before execution.
- `INT-R04` HTTP blocks run through a DNS-pinned dispatcher so re-resolution cannot bypass URL validation, apply a default request timeout and honor a fixed whitelist of hosts allowed a longer timeout.
- `INT-R05` A webhook logic block suspends the session and issues a signed listenForWebhook token scoped to the result room, expiring with the session timeout or after 24 hours by default.
- `INT-R06` Credential payloads are stored encrypted per workspace or per user and decrypted only inside the owning context while the block executes.
- `INT-R07` File input answers are stored under a workspace and typebot scoped results prefix; downloading a result file requires read access to the typebot and returns a temporary signed URL.
- `INT-R08` A failing outbound request records an error log on the result instead of aborting the flow, and execution continues on the configured outgoing edge.
- `INT-R09` Uploaded media URLs are cached per published snapshot and chat provider as media ids so repeated sends to messaging providers skip re-uploading until cache expiry.
- `INT-R10` Result-level logs are shortened to a bounded size before persistence and marked with an explicit status so failed integrations stay inspectable per result.

**Stories:**
- `INT-UC01` [P1] Flow calls an external API and uses its response (INT-R01, INT-R08)
  - Given a webhook block with a variable-mapped response field, when the request succeeds, then the mapped variables hold the response values
  - Given a webhook block whose endpoint returns an error, when it executes, then an error log is attached to the result and the flow continues
- `INT-UC02` [P1] Platform blocks SSRF attempts through user-configured URLs (INT-R02, INT-R03, INT-R04)
  - Given a webhook URL pointing to 169.254.169.254, when the block executes, then the request is rejected
  - Given a hostname that resolves to a private address after DNS lookup, when the block executes, then the request is rejected
  - Given headers containing a cloud metadata token header, when the request is validated, then it is rejected
- `INT-UC03` [P2] Flow waits for an asynchronous external callback (INT-R05)
  - Given a webhook logic block, when it executes, then the session pauses and a signed subscribe token is issued to the client
  - Given an expired pending webhook, when a callback arrives, then the session does not resume
- `INT-UC04` [P2] Respondent uploads a file and a member retrieves it (INT-R07)
  - Given a published bot with a file input, when the respondent answers with a file, then it is stored under the workspace-scoped results prefix
  - Given a member without read access, when they request the result file, then the request is rejected
- `INT-UC05` [P3] Messaging provider reuses cached media uploads (INT-R09)
  - Given a media URL already uploaded for the same snapshot and provider, when the flow sends it again, then the cached media id is reused

## Non-functional
- `NF01` A typebot is a versioned JSON document; stored documents below the current version are transparently migrated on read and preprocessing silently drops structurally invalid edges.
- `NF02` Tenant isolation is enforced by workspace on every resource, and block-level references to credentials or webhooks that do not belong to the owning workspace are stripped or rejected on save.
- `NF03` Live respondents always execute the published snapshot copy, never the editable draft; a republish atomically replaces the snapshot.
- `NF04` Credential payloads are stored encrypted at rest (opaque data plus initialization vector) and decrypted only when the integration executes during a session.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream baptisteArno/typebot.io at commit 0a09550dd68d0d6dafcf9a30459fa66d53dfa991 on branch main.
- `A02` Coverage targets the builder-to-viewer core loop; WhatsApp channel specifics, Stripe billing and authentication are recorded only where they leak into shared rules.
- `A03` Cloud-only constants (publicId minimum length, radar thresholds, seat/chat limits) are recorded as observed upstream; self-hosted deployments may differ.

## Constraints
- **team**: na: upstream is the open-source baptisteArno/typebot.io project with no fixed delivery team
- **deadline**: na: continuous open-source delivery, no fixed deadline
- **budget_monthly**: na: self-hosted open-source software; cloud costs belong to the hosted offering
- **infra_allowed**: ['postgresql', 'redis', 's3-compatible object storage', 'docker-compose']
- **infra_forbidden**: ['managed-only services without a self-hosted path']

## Technical plan
- **backend**: Nx/Bun monorepo of Next.js apps (builder, viewer, workflows) with tRPC-style API handlers and Prisma ORM
- **database**: PostgreSQL 16 via Prisma schema
- **queue**: Redis (ioredis) plus a durable workflows server for long-running session jobs
- **storage**: S3-compatible object storage for result files and uploaded media
- **frontend**: React 19 builder SPA and embeddable chat viewer
- `D01` A typebot flow is stored as one versioned JSON document and publishing copies it into an immutable PublicTypebot snapshot
  - because: Live respondents must never see half-edited drafts; atomic republish keeps executions consistent (NF03, RUN-R01)
  - rejected: Normalizing groups, blocks and edges into relational tables
  - accepted_loss: The document is re-parsed on every read and legacy versions need migration-on-read (NF01)
  - revisit_when: Flows grow large enough that whole-document rewrites become a write bottleneck
- `D02` Chat sessions execute through durable workflow jobs backed by Redis so long pauses (webhook waits, user think time) survive restarts
  - because: Sessions suspend on webhook blocks and expire by timeout; durable execution avoids holding request workers open (INT-R05, RUN-R08)
  - rejected: Keeping session state only in memory or a single request lifecycle
  - accepted_loss: Session state is duplicated across chat session, result and history rows that must be reconciled
  - revisit_when: Workflow engine operational cost outweighs session durability needs
- `D03` Outbound webhook and HTTP blocks are executed through a DNS-pinned dispatcher with scheme and private-range validation
  - because: User-defined URLs are an SSRF vector; validation must survive DNS re-resolution (INT-R02, INT-R04)
  - rejected: Plain fetch with a one-time URL string check
  - accepted_loss: Some legitimate endpoints behind exotic DNS setups may be rejected
  - revisit_when: A supported deployment requires reaching private-network endpoints
- `D04` Credential payloads are stored encrypted per workspace or user and decrypted only inside the owning execution context
  - because: Integrations need secrets at runtime but they must never leak across tenants (NF02, INT-R06)
  - rejected: Storing plaintext credentials or sharing a single workspace key
  - accepted_loss: Credential rotation requires re-encryption passes
  - revisit_when: A key-management service becomes available in the deployment

## Data model
- **Typebot**: id, version, name, icon, groups, events, variables, edges, theme, settings, publicId, customDomain, folderId, workspaceId, spaceId, isArchived, isClosed, whatsAppCredentialsId, riskLevel, resultsTablePreferences, createdAt, updatedAt
  - workspaceId -> Workspace (many-to-one)
  - folderId -> DashboardFolder (many-to-one)
  - whatsAppCredentialsId -> Credentials (many-to-one)
  - groups -> Group (one-to-many)
  - variables -> Variable (one-to-many)
  - edges -> Edge (one-to-many)
  - events -> Event (one-to-many)
- **Group**: id, title, graphCoordinates, blocks
- **Edge**: id, from, to
- **Event**: id, type, graphCoordinates, outgoingEdgeId
  - outgoingEdgeId -> Edge (many-to-one)
- **Variable**: id, name, value, isSessionVariable
- **DashboardFolder**: id, name, parentFolderId, workspaceId
  - workspaceId -> Workspace (many-to-one)
  - parentFolderId -> DashboardFolder (many-to-one)
- **Webhook**: id, url, method, queryParams, headers, body, typebotId
  - typebotId -> Typebot (many-to-one)
- **Credentials**: id, workspaceId, userId, name, type, data, iv
  - workspaceId -> Workspace (many-to-one)
- **UploadedFile**: key, workspaceId, typebotId, resultId, fileName
  - workspaceId -> Workspace (many-to-one)
  - typebotId -> Typebot (many-to-one)
  - resultId -> Result (many-to-one)
- **RuntimeMediaIdCache**: publicTypebotId, provider, url, mediaId, expiresAt
  - publicTypebotId -> PublicTypebot (many-to-one)
- **PendingWebhook**: room, blockId, nonce, expiresAt
- **Condition**: logicalOperator, comparisons
  - comparisons -> Comparison (one-to-many)
- **Comparison**: id, variableId, comparisonOperator, value
  - variableId -> Variable (many-to-one)
- **SetVariableHistoryItem**: resultId, index, variableId, blockId, blockIndex, value
  - resultId -> Result (many-to-one)
  - variableId -> Variable (many-to-one)
- **VisitedEdge**: resultId, edgeId, index
  - resultId -> Result (many-to-one)
  - edgeId -> Edge (many-to-one)
- **PublicTypebot**: id, typebotId, version, groups, events, variables, edges, theme, settings, lastActivityAt, createdAt, updatedAt
  - typebotId -> Typebot (many-to-one)
- **ChatSession**: id, state, isReplying, createdAt, updatedAt
- **Result**: id, typebotId, variables, isCompleted, hasStarted, isArchived, lastChatSessionId, createdAt
  - typebotId -> Typebot (many-to-one)
  - lastChatSessionId -> ChatSession (many-to-one)
  - resultId -> Answer (one-to-many)
  - resultId -> AnswerV2 (one-to-many)
  - resultId -> Log (one-to-many)
- **Answer**: resultId, blockId, groupId, variableId, content
  - resultId -> Result (many-to-one)
  - variableId -> Variable (many-to-one)
- **AnswerV2**: id, resultId, blockId, content, attachedFileUrls
  - resultId -> Result (many-to-one)
- **Log**: id, resultId, status, context, description, details
  - resultId -> Result (many-to-one)
- **Workspace**: id, name, icon, plan, stripeId, customChatsLimit, customSeatsLimit, chatsHardLimit, isQuarantined, isSuspended, isPastDue, isVerified, additionalChatsIndex, additionalStorageIndex
  - workspaceId -> Typebot (one-to-many)
  - workspaceId -> MemberInWorkspace (one-to-many)
- **MemberInWorkspace**: userId, workspaceId, role, createdAt
  - workspaceId -> Workspace (many-to-one)
- **WorkspaceInvitation**: id, email, workspaceId, type
  - workspaceId -> Workspace (many-to-one)
- **CollaboratorsOnTypebots**: userId, typebotId, type
  - typebotId -> Typebot (many-to-one)
- **Invitation**: email, typebotId, type
  - typebotId -> Typebot (many-to-one)
- **CustomDomain**: name, workspaceId
  - workspaceId -> Workspace (many-to-one)

## Contracts
- Contract `builder_api` [http] Typebot Builder -> graph -> workspaces (O, n, l, y,  , w, h, i, t, e, l, i, s, t, e, d,  , f, i, e, l, d, s,  , a, r, e,  , p, e, r, s, i, s, t, e, d,  , a, n, d,  , s, e, t, t, i, n, g, s,  , a, r, e,  , r, e, -, s, a, n, i, t, i, z, e, d,  , -, >,  , G, P, H, -, R, 0, 8, ;,  , w, o, r, k, s, p, a, c, e, -, s, c, o, p, e, d,  , c, r, e, d, e, n, t, i, a, l, s,  , a, n, d,  , w, e, b, h, o, o, k, s,  , a, r, e,  , s, t, r, i, p, p, e, d,  , o, n,  , s, a, v, e,  , -, >,  , G, P, H, -, R, 0, 9)
  - idempotency: Typebot updates carry updatedAt optimistic checks; stale writes are rejected with a conflict (GPH-R07)
  - on_failure: na: synchronous http; validation failures return structured errors to the builder
- Contract `chat_api` [http] Typebot Chat Client -> runtime (L, i, v, e,  , e, x, e, c, u, t, i, o, n,  , a, l, w, a, y, s,  , r, u, n, s,  , t, h, e,  , p, u, b, l, i, s, h, e, d,  , s, n, a, p, s, h, o, t,  , r, e, s, o, l, v, e, d,  , b, y,  , p, u, b, l, i, c, I, d,  , o, r,  , c, u, s, t, o, m,  , d, o, m, a, i, n,  , -, >,  , R, U, N, -, R, 0, 1, ,,  , R, U, N, -, R, 0, 4, ;,  , e, x, p, i, r, e, d,  , s, e, s, s, i, o, n, s,  , a, r, e,  , r, e, j, e, c, t, e, d,  , -, >,  , R, U, N, -, R, 0, 8)
  - idempotency: startChat and continueChat are session-scoped; repeated calls resume the same session or result id
  - on_failure: na: synchronous http; expired or unknown sessions are rejected with explicit errors (RUN-R08)
- Contract `outbound_block_requests` [http] runtime -> Customer Webhook Endpoint (O, u, t, b, o, u, n, d,  , U, R, L, s,  , a, r, e,  , r, e, s, t, r, i, c, t, e, d,  , t, o,  , h, t, t, p, /, h, t, t, p, s,  , a, n, d,  , p, r, i, v, a, t, e,  , r, a, n, g, e, s,  , a, r, e,  , r, e, j, e, c, t, e, d,  , -, >,  , I, N, T, -, R, 0, 2, ;,  , r, e, q, u, e, s, t, s,  , a, r, e,  , p, i, n, n, e, d,  , t, o,  , a,  , v, a, l, i, d, a, t, e, d,  , D, N, S,  , r, e, s, o, l, u, t, i, o, n,  , -, >,  , I, N, T, -, R, 0, 4)
  - idempotency: Each block execution issues a fresh signed request; webhook wait blocks use a nonce-scoped listenForWebhook token (INT-R05)
  - on_failure: A failing outbound request records an error log on the result and the flow continues on the configured outgoing edge (INT-R08)
- Contract `result_export_job` [job] runtime -> Typebot Builder (R, e, s, u, l, t,  , l, i, s, t, i, n, g, s,  , e, x, p, o, s, e,  , o, n, l, y,  , s, t, a, r, t, e, d, ,,  , n, o, n, -, a, r, c, h, i, v, e, d,  , r, o, w, s,  , -, >,  , R, U, N, -, R, 1, 5)
  - idempotency: Export jobs are keyed per request and re-running produces the same filtered result set
  - on_failure: Failed exports surface an error status on the job; result data is never mutated
- Contract `webhook_callback` [event] Customer Webhook Endpoint -> runtime (W, e, b, h, o, o, k,  , b, l, o, c, k, s,  , s, u, s, p, e, n, d,  , t, h, e,  , s, e, s, s, i, o, n,  , a, n, d,  , r, e, s, u, m, e,  , o, n,  , a,  , s, i, g, n, e, d,  , c, a, l, l, b, a, c, k,  , -, >,  , I, N, T, -, R, 0, 5, ;,  , m, e, d, i, a,  , u, p, l, o, a, d, s,  , a, r, e,  , c, a, c, h, e, d,  , p, e, r,  , p, r, o, v, i, d, e, r,  , -, >,  , I, N, T, -, R, 0, 9)
  - idempotency: The listenForWebhook token is nonce-scoped to the session room and expires with the session (INT-R05)
  - on_failure: An unmatched or expired callback leaves the session pending until its timeout rejects it (RUN-R08)
- Contract `result_file_storage` [http] integrations -> S3-compatible storage (F, i, l, e,  , i, n, p, u, t,  , a, n, s, w, e, r, s,  , l, i, v, e,  , u, n, d, e, r,  , a,  , w, o, r, k, s, p, a, c, e, +, t, y, p, e, b, o, t,  , s, c, o, p, e, d,  , p, r, e, f, i, x,  , -, >,  , I, N, T, -, R, 0, 7)
  - idempotency: Files are stored under a workspace and typebot scoped key prefix; re-uploads overwrite the same key (INT-R07)
  - on_failure: na: storage writes are synchronous; failures abort the upload with an error to the respondent

---
Gate status: OK
