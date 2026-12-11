# Spec (generated; do not edit)

**Self-hosted team messaging platform where users post in channels and threads inside teams, governed by scoped roles, permissions, file uploads and compliance exports.**  (size L)

**Users:** system_admin: Server administrator holding the system_admin role with all permissions including server and compliance administration; team_admin: Team administrator managing members, channels and settings of one or more teams; channel_member: Regular user who belongs to teams and channels and posts messages; guest: Restricted user limited to explicitly granted teams and channels; bot: Automated account created via the bot service that posts and acts through integrations; api_client: External program or integration calling the REST API with a user or bot access token

**Scope:** posts with threading, edits, soft deletes, pins, reactions, mentions and file attachments; channels of types open, private, direct and group scoped to teams with membership and roles; teams with open or invite-only type, membership roles and profile fields; user accounts with username, email, password and auth-service rules plus sessions and access tokens; role-based permissions organized by system, team, channel and group scopes with assignable schemes; file uploads via resumable upload sessions producing file metadata records; compliance message export jobs producing downloadable archives of channel history

**Out of scope:** plugins, marketplace and plugin framework internals; calls, WebRTC, screen sharing and real-time audio/video; playbooks, boards, channels playbooks and other satellite products; LDAP, SAML, OAuth and OpenID Connect provider flows and MFA internals; websocket event protocol details and mobile push notification delivery; data retention policies and message purge jobs beyond compliance export; shared channels federation between separate Mattermost servers

## posts (PST) - Posts are the unit of communication inside channels, supporting threads, edits, soft deletes, pins, reactions, mentions and file attachments.
- **Post**: id, create_at, update_at, edit_at, delete_at, is_pinned, user_id, channel_id, root_id, message, message_source, type, props, file_ids, reply_count, last_reply_at
- **Reaction**: user_id, post_id, emoji_name
- `PST-R01` A post belongs to exactly one channel and one author, and its message length is capped by the server MaxPostSize measured in runes.
- `PST-R02` A post with a root_id is a thread reply; the root post carries denormalized reply_count and last_reply_at.
- `PST-R03` Post creation accepts a client pending_post_id so retried submissions return the already-created post instead of duplicating it.
- `PST-R04` Editing a post sets edit_at, bumps update_at and preserves the pre-edit message in message_source for repopulating edit boxes.
- `PST-R05` Deleting a post is a soft delete that sets delete_at; the post remains in storage for compliance and thread structure.
- `PST-R06` Only users with permission can edit or delete a post; authors can typically edit or delete their own posts within limits.
- `PST-R07` Posts can be pinned and unpinned inside a channel by members with pin permission.
- `PST-R08` Post type distinguishes user messages from system-generated posts such as join/leave notifications and auto-responders.
- `PST-R09` Reactions are per-user per-emoji records on a post, and the post carries a denormalized has_reactions flag.
- `PST-R10` File attachments are linked to a post through file_ids referencing FileInfo records uploaded beforehand.
- `PST-R11` Bot-authored posts are marked with a from_bot prop and webhook-originated posts with a from_webhook prop.
- `PST-R12` Posts can carry mentions that resolve to channel mentions and user mentions used for notifications and auto-follow.
- `PST-R13` Persistent-notification posts are restricted to direct channels and bounded by a configured maximum recipient count.
- `PST-R14` Post message size validation runs before any markdown processing so oversized payloads are rejected early.
- `PST-R15` Posts expose an ETag derived from the post id and update_at for optimistic concurrency on edits.

**Stories:**
- `PST-UC01` [P1] Member posts a message in a channel and sees it with replies (PST-R01, PST-R02, PST-R08)
  - Given a channel member, when they post a message within the size limit, then the post is created with create_at and appears in the channel
  - Given a root post, when a member replies with root_id set, then the reply is created and the root's reply_count increases
- `PST-UC02` [P1] Member edits then deletes their own post (PST-R04, PST-R05, PST-R06)
  - Given the author's post, when they edit the message, then edit_at is set and message_source keeps the original
  - Given the author's post, when they delete it, then delete_at is set and the post no longer renders normally
- `PST-UC03` [P2] Member reacts to and pins a post (PST-R07, PST-R09)
  - Given a post, when a member adds an emoji reaction, then a reaction record exists and has_reactions becomes true
  - Given pin permission, when a member pins the post, then is_pinned is set
- `PST-UC04` [P2] Client retries a post creation without duplicating (PST-R03)
  - Given a create request with pending_post_id that already succeeded, when retried, then the existing post is returned

## channels (CHN) - Channels are team-scoped conversation containers of types open, private, direct and group, with membership, naming rules and permission schemes.
- **Channel**: id, team_id, type, name, display_name, header, purpose, creator_id, scheme_id, delete_at, total_msg_count, last_post_at, discoverable
- **ChannelMember**: channel_id, user_id, roles, delete_at
- `CHN-R01` Channel type is one of O (open/public), P (private), D (direct message), G (group message) or S (space); direct and group channels encode participant ids in the name.
- `CHN-R02` Channel names must match a lowercase alphanumeric pattern allowing hyphens and underscores with a minimum length, and display names are capped at 64 runes, header at 1024 and purpose at 250.
- `CHN-R03` Regular channels belong to a team via team_id; direct and group channels span teams.
- `CHN-R04` Open channels can be joined by team members; private channels require an explicit membership grant or invitation to read and post.
- `CHN-R05` Channel membership is tracked per user with scheme-derived roles, and members who remain keep their roles when the scheme changes.
- `CHN-R06` Group-constrained channels only allow members that satisfy the linked group constraint.
- `CHN-R07` Deleting a channel is a soft delete via delete_at, and the default channel cannot be deleted.
- `CHN-R08` A channel may reference a permission scheme via scheme_id that defines role-to-permission mappings for its members.
- `CHN-R09` The discoverable flag is only valid on private channels, letting members find them without an invitation.
- `CHN-R10` Channel banner info is only allowed on open and private channel types.
- `CHN-R11` Channels maintain denormalized counters total_msg_count and last_post_at updated as posts arrive.
- `CHN-R12` Renaming a channel updates both name and display name after validation.

**Stories:**
- `CHN-UC01` [P1] Team admin creates a private channel and adds members (CHN-R01, CHN-R02, CHN-R04, CHN-R05)
  - Given a team admin, when they create a private channel with a valid name, then the channel exists and only added members can post
  - Given a non-member, when they try to read the private channel, then access is denied
- `CHN-UC02` [P1] Member joins an open channel and posts (CHN-R04, CHN-R11)
  - Given an open channel, when a team member joins, then they become a channel member and can post
- `CHN-UC03` [P2] Member opens a direct message channel with another user (CHN-R01, CHN-R03)
  - Given two users, when a DM is requested, then a D-type channel named by participant ids is reused or created
- `CHN-UC04` [P2] Admin deletes a channel (CHN-R07)
  - Given a channel, when an authorized user deletes it, then delete_at is set and it disappears from listings

## teams (TMS) - Teams are top-level workspaces that own channels and members, typed open or invite-only, with membership roles and descriptive fields.
- **Team**: id, name, display_name, description, type, email, company_name, allowed_domains, invite_id, delete_at
- **TeamMember**: team_id, user_id, roles, delete_at
- `TMS-R01` Team display name is required, between 1 and 64 runes, and the team name is capped at 64 characters and must be a valid team identifier.
- `TMS-R02` Team type is either O (open, anyone can join) or I (invite-only, membership requires an invite).
- `TMS-R03` Every team carries an invite_id used for invitation links.
- `TMS-R04` Team membership assigns roles such as team_admin, team_user and team_guest that scope what members can do.
- `TMS-R05` Team admins manage team membership, channels and team settings; regular members participate in open channels.
- `TMS-R06` Deleting a team is a soft delete via delete_at that cascades to its channels and memberships.
- `TMS-R07` Team descriptive fields (email, company name, allowed domains, description) have configured length limits and the email must be a valid address when present.
- `TMS-R08` Reserved team names are rejected at creation.

**Stories:**
- `TMS-UC01` [P1] Admin creates a team and members join (TMS-R01, TMS-R02, TMS-R03, TMS-R04)
  - Given a valid team name and display name, when created, then the team exists with an invite_id
  - Given an open team, when a user joins, then they become a team member with the default member role
- `TMS-UC02` [P1] Team admin manages members and roles (TMS-R04, TMS-R05)
  - Given a team admin, when they change a member's role to team_admin, then the member gains admin permissions on the team
- `TMS-UC03` [P2] Admin deletes a team (TMS-R06)
  - Given a team, when deleted, then delete_at is set and its channels and memberships are removed

## users (USR) - User accounts with username, email, password and auth-service rules, plus sessions and access tokens that authenticate API calls.
- **User**: id, username, email, nickname, first_name, last_name, position, roles, auth_service, auth_data, is_bot, delete_at, props
- **Session**: user_id, token, device_id, expires_at, type
- `USR-R01` Usernames are 1 to 64 characters of lowercase letters, digits, dot, hyphen and underscore; reserved names all, channel, matterbot and system are rejected, and remote-auth users may additionally allow colon.
- `USR-R02` Email is required, at most 128 characters and must be a valid address for non-remote users.
- `USR-R03` Passwords are capped at 72 characters.
- `USR-R04` User roles are a space-separated list of system role ids; the system_guest role marks guest accounts.
- `USR-R05` Auth service distinguishes email/password from remote providers (LDAP, SAML, OAuth, magic link); a user cannot carry both a password and remote auth_data.
- `USR-R06` Sessions authenticate via cookies (MMAUTHTOKEN, MMUSERID, MMCSRF) and personal access tokens are sessions of type UserAccessToken.
- `USR-R07` Bots are user records flagged is_bot, created through the bot service for integrations.
- `USR-R08` Profile fields have rune limits: nickname 64, first and last name 64 each, position 128.
- `USR-R09` Deactivated users (delete_at set) cannot authenticate or appear in active listings.
- `USR-R10` Mention keys per user are limited to 500 keys and 50000 bytes total.

**Stories:**
- `USR-UC01` [P1] User registers with email and password and logs in (USR-R01, USR-R02, USR-R05, USR-R06)
  - Given a valid username and email, when the user signs up, then the account is created with email auth service
  - Given valid credentials, when the user logs in, then a session with auth cookies is issued
- `USR-UC02` [P1] User creates a personal access token for API access (USR-R06)
  - Given an authenticated user, when they create an access token, then API calls with the token act as that user
- `USR-UC03` [P2] Admin deactivates a user (USR-R09)
  - Given an active user, when an admin deactivates them, then they can no longer log in or post

## permissions (PRM) - Role-based permissions organized by system, team, channel and group scopes, resolved through schemes assigned to teams and channels.
- **Role**: id, name, display_name, description, scope, type, permissions, scheme_managed, built_in
- **Scheme**: id, name, scope, roles, delete_at
- `PRM-R01` Permissions are string identifiers grouped by scope (system, team, channel, group) covering read, write and administer-style operations.
- `PRM-R02` Built-in roles exist per scope such as system_admin, system_user, system_guest, team_admin, team_user, channel_admin, channel_user and channel_guest.
- `PRM-R03` The system_admin role holds every permission id and cannot be reduced.
- `PRM-R04` Schemes map role ids to permission lists and can be assigned to teams and channels via scheme_id.
- `PRM-R05` Permission checks resolve the requesting user's roles across system, team and channel scopes for the target resource.
- `PRM-R06` Guest users receive only guest-scoped role permissions and are barred from most channels unless granted.
- `PRM-R07` Custom roles can be created inside a scope with arbitrary permission sets for delegation.
- `PRM-R08` Scheme-managed built-in roles cannot be edited or deleted directly; only custom roles and scheme assignments change.
- `PRM-R09` Some permissions gate server administration through sysconsole scopes separate from content permissions.

**Stories:**
- `PRM-UC01` [P1] Admin assigns a custom scheme to a channel restricting member permissions (PRM-R04, PRM-R05, PRM-R07)
  - Given a channel with a custom scheme, when a member without the post permission tries to post, then the request is denied
- `PRM-UC02` [P1] System admin performs a server administration action (PRM-R03, PRM-R09)
  - Given a system_admin user, when they call a sysconsole endpoint, then the permission check passes
  - Given a non-admin user, when they call the same endpoint, then it is denied
- `PRM-UC03` [P2] Admin creates a custom channel role (PRM-R07, PRM-R08)
  - Given an admin, when they create a custom role in the channel scope, then it can be assigned inside a scheme

## files (FIL) - File uploads go through resumable upload sessions that track offset and size, producing FileInfo metadata records linked to channels and posts.
- **UploadSession**: id, type, user_id, channel_id, filename, file_size, file_offset, path
- **FileInfo**: id, creator_id, post_id, channel_id, name, extension, size, mime_type, width, height, has_preview_image, delete_at
- `FIL-R01` Uploads use upload sessions that record filename, declared size and received byte offset; the upload completes when file_offset equals file_size.
- `FIL-R02` FileInfo records link a file to a channel and optionally to a post via post_id; posts reference files through file_ids.
- `FIL-R03` File metadata exposes name, extension, size, mime type and image dimensions, while storage paths and content are never sent to clients.
- `FIL-R04` Supported file types get generated preview images and thumbnails recorded on the FileInfo.
- `FIL-R05` File deletion is a soft delete via delete_at on the FileInfo record.
- `FIL-R06` Server configuration enforces a maximum file size for uploads.
- `FIL-R07` Remote cluster uploads are supported for shared channels through a distinct upload session type.

**Stories:**
- `FIL-UC01` [P1] Member uploads a file and attaches it to a post (FIL-R01, FIL-R02, FIL-R03)
  - Given an upload session, when bytes are sent until offset equals size, then a FileInfo is created
  - Given a FileInfo, when attached to a post via file_ids, then the post shows the file metadata
- `FIL-UC02` [P2] Member downloads an attached file (FIL-R03)
  - Given a file attached to a post in a readable channel, when a member requests it, then the content is served without exposing storage paths

## compliance (CMP) - Compliance exports produce downloadable archives of message history through scheduled daily or ad-hoc message export jobs.
- **Compliance**: id, type, status, batch_size, upload_buffer, download_url
- **MessageExport**: team_id, channel_id, user_id, post_id, post_create_at, post_update_at, post_delete_at, post_edit_at, post_message, post_type, post_root_id, post_props, post_file_ids
- States Compliance: created -> running -> finished | failed | removed
- `CMP-R01` Compliance export is executed as a message_export job that produces a downloadable export file.
- `CMP-R02` Compliance records move through created, running, finished, failed or removed statuses.
- `CMP-R03` Exports run either daily on schedule or ad-hoc on demand and can be scoped by team, channel, user and time range.
- `CMP-R04` Each exported post record captures team, channel, author, post id, create/update/delete/edit timestamps, message, type, root id, props and file ids.
- `CMP-R05` Export iterates posts ordered by update timestamp using a cursor of last update timestamp plus post id, bounded by an until-update cutoff.
- `CMP-R06` Exported files are uploaded to configured storage and remain downloadable until removed.
- `CMP-R07` Compliance operations require elevated permission held by system administrators.
- `CMP-R08` Soft-deleted posts still appear in exports carrying their delete_at timestamp so history is complete.

**Stories:**
- `CMP-UC01` [P1] Admin runs an ad-hoc compliance export and downloads the archive (CMP-R01, CMP-R03, CMP-R06)
  - Given a system admin, when they request an ad-hoc export for a team and date range, then a compliance job is created and progresses to finished with a download url
- `CMP-UC02` [P1] Daily scheduled export runs automatically (CMP-R02, CMP-R03)
  - Given a configured daily compliance job, when the schedule fires, then a new export runs and completes
- `CMP-UC03` [P2] Export includes deleted posts for audit completeness (CMP-R04, CMP-R08)
  - Given a post that was deleted, when the export covers its update window, then the record includes the message and delete_at timestamp

## audit (AUD) - Audit records capture administrative and security-relevant events with actor, status, prior and resulting state for later query.
- **AuditRecord**: event_name, status, actor, event_data, meta, error
- `AUD-R01` Audit records capture the event name, a status of attempt, success or fail, and the acting user, session, client and IP address.
- `AUD-R02` Event data includes the request parameters plus prior state and resulting state of the modified entity and its object type.
- `AUD-R03` Audit metadata records the API path and cluster id so records correlate with the originating request.
- `AUD-R04` Audit records are persisted through the audit store and are retrievable per user with pagination.
- `AUD-R05` Failed events are logged with fail status and structured error details.
- `AUD-R06` Advanced audit logging requires a configured audit target; without one, policy-decision audit logging has no effect.

**Stories:**
- `AUD-UC01` [P1] Admin reviews who changed what and when (AUD-R01, AUD-R02, AUD-R04)
  - Given an administrative change, when it completes, then an audit record exists with actor, prior state and resulting state
  - Given an admin, when they query audit records, then paginated results are returned
- `AUD-UC02` [P2] Operator correlates an audit event with the API call (AUD-R03, AUD-R05)
  - Given a failed request, when inspecting its audit record, then status is fail with error details and the api path is recorded

## Non-functional
- `NF01` All entities use 26-character lowercase alphanumeric identifiers and millisecond-precision Unix timestamps for create, update, edit and delete instants.
- `NF02` Deletion is soft: entities carry delete_at timestamps and remain queryable for compliance and restore purposes.
- `NF03` Channel and post text limits are enforced in runes on the server before persistence.
- `NF04` Permission checks are resolved per request against the user's system, team and channel roles.
- `NF05` File storage paths and thumbnails are never exposed in API responses; only metadata is returned.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream mattermost/mattermost server at commit 249a11f66cfbede088f96537844e4cc971b222e8 on branch master.
- `A02` Enterprise-only features (advanced permissions, data retention policies, shared channels) are excluded or marked partial.
- `A03` Real-time delivery via websockets is described only through the post/channel mutation contract, not the event stream.

## Constraints
- **team**: na: company-backed open-core project with core and enterprise teams
- **deadline**: na: continuous upstream development with monthly ESR/ES releases
- **budget_monthly**: na: self-hosted open-source edition without dedicated infrastructure budget
- **infra_allowed**: ['PostgreSQL database', 'Redis cache and pub/sub', 'Elasticsearch/OpenSearch for search', 'S3-compatible object storage or MinIO', 'SMTP relay', 'LDAP, SAML and OAuth identity providers']
- **infra_forbidden**: ['Kafka as a hard dependency', 'Kubernetes as a hard runtime requirement']

## Technical plan
- **backend**: Go server (mattermost/server channels and platform) exposing the REST API v4
- **database**: PostgreSQL as system of record for all entities
- **cache**: Redis for cache, sessions and pub/sub fan-out
- **search**: Elasticsearch/OpenSearch optional for message search
- **files**: local filesystem, S3-compatible object storage or MinIO for uploads
- **realtime**: websocket hub inside the server pushing post and channel events to clients
- **auth**: email/password plus LDAP, SAML and OAuth remote auth providers
- **frontend**: React/TypeScript webapp served by the server (out of spec scope)
- `D01` A single Go server binary handles API, websockets, auth and background jobs over PostgreSQL and Redis.
  - because: One binary keeps self-hosting simple and keeps post, channel and permission state transactional.
  - rejected: Splitting chat, auth and file handling into separately deployed services.
  - accepted_loss: Very large installs must scale the monolith horizontally rather than per component.
  - revisit_when: Deployment scale demands independent scaling of subsystems.
- `D02` Permissions are scoped ABAC: role ids map to permission ids across system, team, channel and group scopes.
  - because: PRM-R01 and PRM-R05 resolve checks per request against roles in every applicable scope.
  - rejected: A single global role per user with no scoped grants.
  - accepted_loss: Permission resolution runs on every protected request.
  - revisit_when: Permission-check latency becomes a measurable bottleneck.
- `D03` Deletion is soft everywhere via delete_at timestamps on posts, channels, teams and users.
  - because: NF02 keeps entities recoverable and compliance exports complete (CMP-R08).
  - rejected: Hard delete with a separate archive pipeline.
  - accepted_loss: Storage grows until retention jobs purge old rows.
  - revisit_when: Compliance retention policies require physical purge guarantees.
- `D04` Compliance export runs as a message_export job iterating posts ordered by update timestamp through a cursor.
  - because: CMP-R05 bounds memory by paging on last-update plus post id up to an until-update cutoff.
  - rejected: Synchronous full-history export inside a single request.
  - accepted_loss: Exports lag real time and require storage for the produced archive.
  - revisit_when: Export latency or storage constraints tighten.

## Data model
- **User**: id, username, email, nickname, first_name, last_name, position, roles, auth_service, auth_data, is_bot, delete_at, props
  - user_id -> Session (one-to-many)
- **Session**: user_id, token, device_id, expires_at, type
  - user_id -> User (many-to-one)
- **Team**: id, name, display_name, description, type, email, company_name, allowed_domains, invite_id, delete_at
  - team_id -> TeamMember (one-to-many)
- **TeamMember**: team_id, user_id, roles, delete_at
  - team_id -> Team (many-to-one)
  - user_id -> User (many-to-one)
- **Channel**: id, team_id, type, name, display_name, header, purpose, creator_id, scheme_id, delete_at, total_msg_count, last_post_at, discoverable
  - team_id -> Team (many-to-one)
  - creator_id -> User (many-to-one)
  - scheme_id -> Scheme (many-to-one)
  - channel_id -> ChannelMember (one-to-many)
- **ChannelMember**: channel_id, user_id, roles, delete_at
  - channel_id -> Channel (many-to-one)
  - user_id -> User (many-to-one)
- **Post**: id, create_at, update_at, edit_at, delete_at, is_pinned, user_id, channel_id, root_id, message, message_source, type, props, file_ids, reply_count, last_reply_at
  - user_id -> User (many-to-one)
  - channel_id -> Channel (many-to-one)
  - root_id -> Post (many-to-one)
  - post_id -> Reaction (one-to-many)
- **Reaction**: user_id, post_id, emoji_name
  - user_id -> User (many-to-one)
  - post_id -> Post (many-to-one)
- **Role**: id, name, display_name, description, scope, type, permissions, scheme_managed, built_in
- **Scheme**: id, name, scope, roles, delete_at
  - roles -> Role (many-to-many)
- **UploadSession**: id, type, user_id, channel_id, filename, file_size, file_offset, path
  - user_id -> User (many-to-one)
  - channel_id -> Channel (many-to-one)
- **FileInfo**: id, creator_id, post_id, channel_id, name, extension, size, mime_type, width, height, has_preview_image, delete_at
  - creator_id -> User (many-to-one)
  - post_id -> Post (many-to-one)
  - channel_id -> Channel (many-to-one)
- **Compliance**: id, type, status, batch_size, upload_buffer, download_url
- **MessageExport**: team_id, channel_id, user_id, post_id, post_create_at, post_update_at, post_delete_at, post_edit_at, post_message, post_type, post_root_id, post_props, post_file_ids
  - team_id -> Team (many-to-one)
  - channel_id -> Channel (many-to-one)
  - user_id -> User (many-to-one)
  - post_id -> Post (many-to-one)
- **AuditRecord**: event_name, status, actor, event_data, meta, error

## Contracts
- Contract `rest_api_v4` [http] API client -> posts -> channels -> users -> teams (USR-R06, PRM-R05, PST-R03, PST-R15)
  - idempotency: post creation accepts a client pending_post_id so retried submissions return the existing post
- Contract `websocket_events` [event] posts -> Web client (PST-R03, CHN-R11)
  - idempotency: events carry post and channel ids so clients can deduplicate redeliveries
  - on_failure: clients recover missed events by reloading channel state; the server does not replay a durable event log
- Contract `file_upload_session` [http] Web client -> files (FIL-R01, FIL-R02, FIL-R03)
  - idempotency: upload sessions resume by byte offset until file_offset equals file_size
- Contract `compliance_export` [job] compliance -> Compliance storage (CMP-R01, CMP-R02, CMP-R05, CMP-R06)
  - idempotency: each export record iterates posts once by update-timestamp cursor bounded by an until-update cutoff
  - on_failure: failed exports move to failed status and can be retried or run ad-hoc again
- Contract `remote_auth` [http] LDAP/AD directory -> users (USR-R05)
  - idempotency: remote auth resolves users by external id without creating duplicates
- Contract `audit_recording` [event] posts -> audit (AUD-R01, AUD-R05, AUD-R03)
  - idempotency: each mutating request produces one audit record with attempt, success or fail status
  - on_failure: audit write failures are logged with fail status and do not roll back the originating request

---
Gate status: OK
