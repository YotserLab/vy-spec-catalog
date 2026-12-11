# Spec (generated; do not edit)

**Open-source team communication platform where members chat in channels, groups and direct messages, with roles, moderation, omnichannel support and Matrix federation.**  (size L)

**Users:** member: Registered user with the global 'user' role who creates rooms, sends messages and manages own subscriptions; guest: Unauthenticated or restricted visitor with a minimal permission set (view public rooms, limited DMs); admin: Server administrator holding the 'admin' role with full permission management and settings access; visitor: Anonymous omnichannel visitor identified by a token who chats with agents through livechat rooms; livechat_agent: Staff member handling omnichannel inquiries from the queue with department-scoped access; livechat_manager: Omnichannel supervisor managing departments, agents, transfers and analytics; bot: Programmatic account with bot-scoped permissions for integrations and apps; federated_external: Remote user mirrored from a federated Matrix homeserver with the restricted federated-external role; room_owner: Member holding the room-scoped owner role on a specific room with elevated room permissions; room_moderator: Member holding the room-scoped moderator or leader role with member-management rights in that room

**Scope:** Room types (channel, private group, direct message, livechat) and their creation, naming, archive, readonly and deletion rules; Subscription as membership plus per-user read state, unread/mention counters, read receipts and notification preferences; Message lifecycle: send validation, system message types, edit/delete permissions and time windows, mentions, threads and pinning; Authorization model: global roles to permission ids, room-scoped checks, custom roles, guest restrictions and ABAC rooms; Omnichannel inquiries: visitor chats, departments, agent routing, SLA, on-hold and transcripts; Moderation reports, review console, bulk message deletion and moderation audit records; Matrix federation: federated rooms/users, invite flow, remote sync and discussions (prid/pmid)

**Out of scope:** Client rendering, Meteor reactivity internals, UI components and real-time transport details; Apps engine marketplace, UI Kit and third-party app development APIs; Push notification delivery providers, email pipeline and mobile specifics; Data import/export internals, backups and deployment topology; E2E encryption key exchange internals, calls and video conference signaling

## rooms (RM) - Room lifecycle - channel/private/direct/livechat types, creation permissions, join codes, archive/readonly state and membership governance.
- **Room**: id, t, name, fname, u, msgs, usersCount, broadcast, featured, announcement, topic, joinCodeRequired, encrypted, ro, archived, teamId, prid, pmid, default
- **Subscription**: rid, u, roles, status, open, unread
- States Room: writable -> readonly
- States Subscription: joined -> invited -> banned -> removed
- `RM-R01` Rooms have a type code - 'c' public channel, 'p' private group, 'd' direct message and 'l' livechat - and creation requires the matching permission create-c, create-p, create-d or create-l.
- `RM-R02` Creating a direct message ('d') with another user reuses the existing room that contains exactly the same member set instead of creating duplicates.
- `RM-R03` Direct message room names are derived from member display names and recomputed whenever a member's name or username changes, skipping members whose subscription is still INVITED.
- `RM-R04` Channels ('c') and private groups ('p') have a unique normalized name; groups additionally support a joinCodeRequired flag that gates entry.
- `RM-R05` A room can be archived (archived=true, requires archive-room permission held by admin or room owner) which hides it from active lists until unarchived by an admin.
- `RM-R06` Setting ro=true makes the room read-only; non-privileged members cannot send or delete messages unless their username is in the room's unmuted list or they hold post-readonly.
- `RM-R07` Room roles (owner, moderator, leader) are stored on each member's subscription and governed by room role priorities; only users with set-owner/set-moderator/set-leader rights can grant them.
- `RM-R08` Adding a user to a joined room requires add-user-to-joined-room scoped to the room; adding to arbitrary channels or groups requires the admin-only add-user-to-any-* permissions.
- `RM-R09` Banning a user sets their subscription status to BANNED, removing access while keeping the record; unban restores membership.
- `RM-R10` Invite subscriptions carry status INVITED plus an inviter reference; the invitee must accept before the subscription becomes active and their messages count normally.
- `RM-R11` Deleting a channel or group requires delete-c or delete-p held by admin or room owner and removes the room together with its subscriptions and message references.
- `RM-R12` Rooms linked to a team (teamId/teamMain) inherit team membership rules; moving a room into a team requires move-room-to-team permission.
- `RM-R13` Broadcast rooms restrict message visibility to room members only and require view-broadcast-member-list to enumerate members.
- `RM-R14` Featured rooms (featured=true) are highlighted in listings for members who can view them.
- `RM-R15` Private rooms ('p') and livechat rooms ('l') are invisible to non-members; public channels ('c') are discoverable through directory listings and search.

**Stories:**
- `RM-UC01` [P1] Member creates a public channel (RM-R01, RM-R04)
  - Given a member with create-c, when they create channel 'engineering', then a room of type 'c' is created with them as owner and other members get subscriptions
  - Given a taken channel name, when another user creates the same name, then creation is rejected
- `RM-UC02` [P1] Two users start a direct message (RM-R02, RM-R03)
  - Given users A and B with no existing DM, when A opens a DM with B, then a 'd' room containing exactly A and B is created
  - Given an existing DM room, when A opens a DM with B again, then the same room is returned instead of a new one
- `RM-UC03` [P1] Moderator makes a room read-only during an incident (RM-R06)
  - Given an owner sets ro=true, when a regular member tries to post, then the send is rejected while an admin with post-readonly can still post
  - Given a member in the unmuted list, when they post in the read-only room, then the message is accepted
- `RM-UC04` [P2] Admin archives a stale channel (RM-R05, RM-R11)
  - Given a channel, when an owner archives it, then it is hidden from active room lists until an admin unarchives it
  - Given a channel, when an admin deletes it, then the room, subscriptions and message references are removed
- `RM-UC05` [P2] Owner appoints a room moderator (RM-R07, RM-R08)
  - Given an owner grants the moderator role to a member, when that member adds a user, then add-user-to-joined-room scoped to the room permits it

## messages (MSG) - Message lifecycle - user vs system messages, send validation, edit/delete windows, mentions, threads and pinning.
- **Message**: id, rid, u, msg, ts, t, tmid, threads, reactions, pinned, editedAt, attachments, mentions
- **Thread**: tmid, count, lastReply
- States Message: sent -> edited -> deleted
- States Thread: open -> replied -> resolved
- `MSG-R01` Every user message targets a room the sender can access and pass send validation for; archived rooms, blocked pairs and muted senders reject the send.
- `MSG-R02` Sending is rejected when the room is read-only (ro=true) unless the sender holds post-readonly or is on the room's unmuted list.
- `MSG-R03` A sender whose username appears in room.muted cannot send messages until unmuted by a moderator.
- `MSG-R04` Mutually blocking subscriptions (blocked/blocker flags) between two users in the same room reject message delivery between them.
- `MSG-R05` System messages (types like user-joined, room-archived, subscription-role-added) are generated by the platform and cannot be authored through the normal send path.
- `MSG-R06` Editing requires access to the room, the edit-message permission for others' messages or ownership for own messages, and respects the configured edit time limit unless bypass-time-limit-edit-and-delete applies.
- `MSG-R07` Deleting requires the canDeleteMessage evaluation where force-delete-message bypasses all checks, delete-message covers any message, delete-own-message covers own messages, and Message_AllowDeleting must be enabled.
- `MSG-R08` Within the configured block-delete window (Message_AllowDeleting_BlockDeleteInMinutes) only recent messages may be deleted; bypass-time-limit-edit-and-delete exempts bots/apps.
- `MSG-R09` Mentions of @all and @here require the mention-all and mention-here permissions; @channel resolves to online members only.
- `MSG-R10` Threaded replies attach to a parent message via tmid; thread reply counts and last-reply metadata update the parent and subscription tunread tracking.
- `MSG-R11` Pinning a message requires pin-message held by owner, moderator or admin and records the pinned flag surfaced in room listings.
- `MSG-R12` Reactions and thread participation are tracked per subscription (tunread, tunreadUser, tunreadGroup) so unread mentions survive room-level read state.
- `MSG-R13` Messages support attachments uploaded through the upload pipeline; attachment metadata is embedded in the message document and served via signed media URLs.
- `MSG-R14` Markdown content is parsed at send time into a structured AST stored with the message so clients render consistently without re-parsing.

**Stories:**
- `MSG-UC01` [P1] Member sends a message in a channel (MSG-R01, MSG-R02, MSG-R03)
  - Given a member subscribed to a writable channel, when they send a message, then it is stored with author, timestamp and parsed markdown and broadcast to subscribers
  - Given the room is read-only, when a regular member sends, then the send fails with a read-only error
- `MSG-UC02` [P1] Member edits then deletes own message (MSG-R06, MSG-R07, MSG-R08)
  - Given the member authored the message within the edit window, when they edit it, then editedAt is set and the new content replaces the old
  - Given the delete window has passed, when the member tries to delete, then deletion is rejected unless they hold bypass-time-limit-edit-and-delete
- `MSG-UC03` [P1] Moderator cleans up rule-breaking content (MSG-R07, MSG-R08)
  - Given a moderator holds delete-message, when they delete another user's old message, then it is removed regardless of the time window
  - Given an admin holds force-delete-message, when they delete any message, then all permission and window checks are bypassed
- `MSG-UC04` [P2] Member starts a thread discussion (MSG-R10, MSG-R12)
  - Given a message in a room, when a member replies with tmid set, then the reply joins the thread and the parent thread counters update
  - Given unread thread replies mention the member, when they read the room, then tunread still flags the thread until opened
- `MSG-UC05` [P3] Room owner pins an important announcement (MSG-R11)
  - Given an owner pins a message, when members list the room, then the pinned message surfaces in the pinned collection

## subscriptions (SUB) - Subscription lifecycle - membership record doubling as per-user read state, unread counters, read receipts, mute/block and notification preferences.
- **Subscription**: id, rid, u, roles, status, open, ls, lr, unread, userMentions, groupMentions, tunread, tunreadUser, tunreadGroup, alert, name, fname, notification_prefs
- **MessageReads**: tmid, userId, ls
- States Subscription: unread -> read -> unread
- `SUB-R01` A Subscription is the membership record linking a user to a room; it carries room roles, unread counters, last-seen (ls) and last-read (lr) timestamps plus per-user display name.
- `SUB-R02` New messages increment the subscription unread counter and mention counters; messages mentioning the user specifically increment userMentions.
- `SUB-R03` Marking a room read sets ls to the latest message timestamp, zeroes unread and mention counters, and is skipped while unread thread replies remain unless readThreads is requested.
- `SUB-R04` Read receipts (MessageReads rows keyed by message id and user id) record who has seen a specific message for read-receipt features.
- `SUB-R05` Opening a room (open=true) and closing it are subscription-level UI state independent of read state.
- `SUB-R06` Per-subscription notification preferences (desktopNotifications, mobilePushNotifications, emailNotifications set to all/mentions/nothing) override user-level defaults for that room.
- `SUB-R07` Muting a user in a room adds their username to room.muted so they cannot send; the subscription unmuted list on the room exempts specific users from read-only restrictions.
- `SUB-R08` Leaving a room removes or deactivates the subscription; rejoining creates a fresh subscription unless an invite or ban record exists.
- `SUB-R09` Subscription status INVITED marks pending membership requiring acceptance; BANNED marks an active ban enforced at access-check time.
- `SUB-R10` Direct message room names live on each participant's subscription (name/fname fields) so the sidebar shows the other participant's name.
- `SUB-R11` Draft messages are stored per subscription (draft and threadDrafts maps) and survive reloads without entering the room history.
- `SUB-R12` A user can block or be blocked by another within shared rooms via subscription blocked/blocker flags, which rejects message delivery between them.

**Stories:**
- `SUB-UC01` [P1] Member joins a channel and tracks unread (SUB-R01, SUB-R02, SUB-R03)
  - Given a member joins a channel, when new messages arrive, then unread increments per message and mention counters track @mentions
  - Given unread messages exist, when the member opens the room, then ls updates, unread resets and notification queue entries for the user are cleared
- `SUB-UC02` [P1] Member mutes noisy notifications for one room (SUB-R06)
  - Given a member sets emailNotifications to 'nothing' on one subscription, when messages arrive, then no email is sent for that room while other rooms still notify
- `SUB-UC03` [P2] Moderator removes a disruptive member (SUB-R09, SUB-R08)
  - Given a moderator bans a user, when the user tries to access the room, then access is denied until unbanned
  - Given a banned user is unbanned, when they rejoin, then a fresh active subscription is created
- `SUB-UC04` [P2] Member reads thread replies without losing room state (SUB-R03, SUB-R04)
  - Given a room with unread thread replies, when the member marks the room read without readThreads, then the room stays flagged until threads are opened
  - Given a member opens a thread, when other members view the parent message, then MessageReads records their read receipt

## permissions (PER) - Authorization model - global roles mapped to permission ids, room-scoped checks, custom roles and ABAC-managed rooms.
- **Role**: id, name, description, protected, requiredVersion, scope
- **Permission**: id, groupPermissionId, level, roles
- States Permission: granted -> revoked
- `PER-R01` Permissions are identified by kebab-case ids (e.g. delete-message, create-c) and each carries a roles list mapping it to global roles like admin, owner, moderator, user, guest, bot, app and livechat-*.
- `PER-R02` Checks go through Authorization.hasPermission(user, permissionId, scope) which evaluates global roles plus room-scoped roles when a room id is supplied.
- `PER-R03` Room-scoped checks only pass when the user is subscribed to the room or holds the permission globally; non-members cannot satisfy room permissions.
- `PER-R04` Global roles include admin, owner, moderator, user, guest, bot, app, federated-external and livechat-agent/livechat-manager/livechat-monitor; custom roles can be created and assigned per user.
- `PER-R05` assign-roles and assign-admin-role are admin-only; granting room roles uses set-owner, set-moderator and set-leader which require admin or room owner.
- `PER-R06` Editing role-permission mappings requires access-permissions; settings-level permissions additionally require access-setting-permissions.
- `PER-R07` Guest role permissions are restricted such that with a valid license the guest permission set is whitelisted from the license instead of the default constant list.
- `PER-R08` Permissions marked restricted for a role cannot be granted to that role through the permission management API.
- `PER-R09` Group permissions bundle related permissions, so granting a group permission id grants all member permissions to the role.
- `PER-R10` ABAC-enabled rooms evaluate attribute-based rules instead of static role checks; isABACManagedRoom flags such rooms and abacAttributes store their definitions.
- `PER-R11` Bots and apps receive their own role scopes (bot, app) plus impersonation permissions like message-impersonate and send-many-messages.
- `PER-R12` Sensitive permissions stay restricted such that view-logs, view-statistics and user-administration require admin while livechat permissions are scoped to livechat-manager, monitor and agent roles.

**Stories:**
- `PER-UC01` [P1] Admin grants a custom role extra rights (PER-R01, PER-R06, PER-R04)
  - Given an admin with access-permissions, when they add delete-message to a custom role, then users with that role can delete any message in rooms they access
  - Given a non-admin tries to edit permissions, when the API is called, then it is rejected
- `PER-UC02` [P1] Room owner delegates moderation (PER-R02, PER-R03, PER-R05)
  - Given an owner grants moderator role to a member, when that member calls remove-user scoped to the room, then the room-scoped check passes
  - Given a non-member tries the same call, when the scoped permission is evaluated, then it fails because room permissions require membership
- `PER-UC03` [P2] Livechat agent works the queue (PER-R04, PER-R12)
  - Given an agent with livechat-agent role, when they view the omnichannel queue, then queue access is granted while admin-only omnichannel settings stay hidden

## omnichannel (OMNI) - Omnichannel/livechat lifecycle - visitor inquiries, department routing, agent assignment, SLA and transcripts.
- **LivechatInquiry**: id, rid, status, department, v, defaultAgent, priorityId, estimatedWaitingTimeQueue, locked, ts
- **LivechatVisitor**: id, username, token, status, name, phone
- **LivechatDepartment**: id, name, agents, businessHours
- **LivechatContact**: id, name, emails, phone
- States LivechatInquiry: open -> closed
- States LivechatVisitor: online -> busy -> away -> offline
- `OMNI-R01` A visitor starts a chat by creating an inquiry that moves through verifying, queued, taken, ready and open states until the conversation closes.
- `OMNI-R02` Inquiries are routed to a department when one is selected; departments restrict which agents can see and take their chats.
- `OMNI-R03` Routing assigns the inquiry to an available agent (defaultAgent) based on department membership, agent status and sorting mechanism; agents marked busy or offline are skipped.
- `OMNI-R04` Agents must be online (presence status) to receive new inquiries; offline agents are excluded from routing.
- `OMNI-R05` Service level agreements (SLA) attach targets per priority; priority changes and SLA breaches are recorded as system messages in the room.
- `OMNI-R06` Visitors are anonymous principals identified by a token; their subscription grants access only to their own livechat room.
- `OMNI-R07` Agents can transfer a chat to another agent or department; transfer history is written as a system message in the room.
- `OMNI-R08` Chats can be placed on hold and resumed; hold state is visible to agents and visitors through system messages.
- `OMNI-R09` Closing a livechat room requires close-livechat-room; closing other agents' rooms requires close-others-livechat-room held by manager or admin.
- `OMNI-R10` A transcript of the conversation can be sent to the visitor's email when the agent holds send-omnichannel-chat-transcript.
- `OMNI-R11` Livechat contacts are CRM records created or matched from visitor data; agents with create/update-livechat-contact manage them.
- `OMNI-R12` Business hours per department control whether new inquiries are accepted or queued with an away message.
- `OMNI-R13` Canned responses give agents pre-approved reply snippets scoped per department.
- `OMNI-R14` Queue metrics (estimated waiting time, priority weight) order the agent's inquiry list so highest-priority longest-waiting chats surface first.

**Stories:**
- `OMNI-UC01` [P1] Visitor starts a support chat (OMNI-R01, OMNI-R06, OMNI-R02)
  - Given a visitor opens the chat widget, when they send the first message, then an inquiry is created in verifying state and routed to a department
  - Given the inquiry is queued, when an agent takes it, then status moves to taken and the agent joins the room
- `OMNI-UC02` [P1] Agent handles and closes the chat (OMNI-R03, OMNI-R09, OMNI-R10)
  - Given an agent is online in the department, when an inquiry arrives, then routing assigns it and it appears in the agent's queue
  - Given the agent resolved the issue, when they close the room, then the visitor session ends and a transcript can be emailed
- `OMNI-UC03` [P2] Visitor requests human after bot flow (OMNI-R02, OMNI-R07)
  - Given a chat in progress, when the visitor asks for a human, then the inquiry transfers to the requested department with history preserved

## moderation (MOD) - Moderation reports and actions - message/user reporting, review console, bulk deletion and audit of moderation decisions.
- **ModerationReport**: id, message, room, reportedUser, description, reportedBy, ts, moderationInfo, _hidden
- **ModerationAudit**: userId, msgId, roomIds, action, reason, ts
- States ModerationReport: open -> actioned -> hidden
- `MOD-R01` Any authenticated user can report a message by id with a non-empty description; the reporter must be able to access the room containing the message.
- `MOD-R02` Reporting a message the reporter cannot access fails with an invalid message id so room membership is not leaked.
- `MOD-R03` Reports snapshot the message, a trimmed room reference (id, name, type, federated flag) and the reporter identity at creation time; later room/user changes are not reflected.
- `MOD-R04` Reports can also target a user (user report) carrying the reported user's profile snapshot instead of a message.
- `MOD-R05` The moderation console requires view-moderation-console (admin) to list open reports and manage-moderation-actions (admin) to resolve them.
- `MOD-R06` Resolving a report records moderationInfo with moderator id, action name, reason and hiddenAt timestamp on the report document.
- `MOD-R07` deleteReportedMessages bulk-deletes all messages of a reported user; with Message_KeepHistory it clones them as history or hides them and hides attached uploads, otherwise it hard-deletes.
- `MOD-R08` Hiding reports (hideMessageReportsByUserId, hideMessageReportsByMessageId, hideUserReportsByUserId) marks reports resolved with the moderator, reason and action for audit.
- `MOD-R09` Message-level moderation actions flow through Apps events (IPostMessageReported) so app integrations can react to reports.
- `MOD-R10` Deleted messages respect the Message_ShowDeletedStatus setting, which either shows a tombstone status or fully hides the message while keeping read receipts consistent.
- `MOD-R11` Clean room history is an admin-only destructive operation that purges messages from a room beyond retention rules.
- `MOD-R12` Ban, mute and remove-user room actions are performed through subscription status changes audited via system messages in the room.

**Stories:**
- `MOD-UC01` [P1] Member reports an abusive message (MOD-R01, MOD-R02, MOD-R03)
  - Given a member can access the room, when they report a message with a description, then a ModerationReport snapshotting message, room and reporter is created
  - Given a message in a room the reporter cannot access, when they try to report it, then the call fails as if the message did not exist
- `MOD-UC02` [P1] Admin reviews and resolves reports (MOD-R05, MOD-R06, MOD-R08)
  - Given open reports exist, when an admin views the moderation console, then reports are listed and resolving one records moderator, action, reason and timestamp
- `MOD-UC03` [P2] Admin deletes all messages of a reported user (MOD-R07, MOD-R10)
  - Given a user report with associated messages, when the admin runs deleteReportedMessages, then messages are hidden or cloned to history per Message_KeepHistory and attachments are hidden

## federation (FED) - Matrix federation and cross-server discussions - federated rooms/users, invite flow, remote message sync and discussion threads.
- **FederatedRoom**: id, t, name, federated, prid, pmid, xmppFederation
- **FederationKey**: serverName, keyId, publicKey, signatures
- States FederatedRoom: created -> mirrored
- `FED-R01` Federated rooms are flagged on the room document and backed by a remote Matrix room id; local copies keep the same message and membership semantics.
- `FED-R02` Creating a room with federated members ensures each remote user exists locally as a shadow user before subscriptions are created, and invitees start with status INVITED.
- `FED-R03` Remote users receive the federated-external global role, which grants a restricted permission set (create-c/d/p, view rooms, send messages) instead of full member rights.
- `FED-R04` Messages, edits, deletions, reactions, invites, kicks, bans and role changes in federated rooms are mirrored to the remote homeserver through the FederationMatrix service.
- `FED-R05` Federation requires the access-federation permission; viewing federation internals requires the admin-only view-federation-data permission.
- `FED-R06` Federation keys per remote server are stored with key ids, public keys and signatures so inbound events can be verified.
- `FED-R07` Discussions are rooms carrying prid (parent room id) and optionally pmid (parent message id); they cannot be nested - creating a discussion inside a discussion is rejected.
- `FED-R08` Creating a discussion requires the creator to be subscribed to the parent room and able to send messages there; the discussion inherits the parent's type, encryption flag and approximate audience.
- `FED-R09` When pmid is provided, the parent message's room must match prid or the call fails with invalid arguments; the discussion links back to the exact message.
- `FED-R10` Encrypted discussions cannot receive an initial reply message because the reply would break the E2E key exchange assumptions.
- `FED-R11` Matrix invite accept/reject flows update the local subscription status so invited federated users become active members only after accepting.
- `FED-R12` Room name, topic and avatar changes in federated rooms propagate to the remote side so both servers stay consistent.

**Stories:**
- `FED-UC01` [P1] Member opens a discussion on a message (FED-R07, FED-R08, FED-R09)
  - Given a member subscribed to a channel, when they create a discussion on a message, then a child room with prid and pmid is created and the creator is subscribed
  - Given the creator is not subscribed to the parent room, when they try to create a discussion, then it is rejected
  - Given a discussion room, when someone tries to create a nested discussion, then it fails with error-nested-discussion
- `FED-UC02` [P1] Federated room syncs messages across servers (FED-R01, FED-R02, FED-R04)
  - Given a federated channel, when a remote user posts, then the message is saved locally with federation metadata and mirrored back
  - Given a new federated member is invited, when the invite is accepted, then a local subscription activates and future messages reach them
- `FED-UC03` [P2] Remote user joins with limited rights (FED-R03, FED-R05)
  - Given a user from a federated server, when they authenticate locally, then they carry federated-external role permissions only

## Non-functional
- `NF01` Room and subscription counters (msgs, usersCount, unread, mention counts) are maintained on write rather than computed per read.
- `NF02` Permission checks are centralized through the Authorization service and evaluated per request with optional room scope.
- `NF03` System messages are generated server-side for membership, room setting and moderation events so clients render consistent timelines.
- `NF04` Realtime delivery uses per-room subscription streams so only members receive room events.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream RocketChat/Rocket.Chat at commit a456b2b8ad6b6b2cdcdbb8aa381c4d2b981f0ff4 on the develop branch, covering apps/meteor server code and packages/models, core-typings and authorization.
- `A02` Concrete setting values (edit/delete windows, retention, SLA targets) are server settings whose defaults vary per installation.
- `A03` Enterprise-edition features under apps/meteor/ee are included where they define omnichannel and moderation behavior.

## Constraints
- **team**: na: upstream open-source project; no delivery team constraint applies
- **deadline**: na: continuously released upstream software, no deadline
- **budget_monthly**: na: open-source MIT project, no budget constraint
- **infra_allowed**: ['Node.js runtime hosting the Meteor application', 'MongoDB (replica set for production HA)', 'Matrix homeserver federation endpoints', 'SMTP server for email notifications', 'S3-compatible object storage for uploads', 'OAuth/OIDC, SAML, LDAP and CAS auth providers']
- **infra_forbidden**: ['PostgreSQL or other SQL database as the primary store', 'Kafka or a mandatory external message broker for core flows', 'Kubernetes operators, CRDs or service mesh', 'separate realtime service required for baseline deployment']

## Technical plan
- **runtime**: Meteor (Node.js) monolith server with DDP realtime
- **api**: Meteor methods and REST endpoints validated by rest-typings
- **frontend**: React client (Fuselage UI) served by the same Meteor app
- **data**: MongoDB via packages/models named model methods (no ad-hoc queries)
- **realtime**: per-room DDP subscription streams (NF04)
- **federation**: Matrix protocol client mirroring remote rooms into local documents
- `D01` Run as a single Meteor/Node.js server with MongoDB as the only datastore
  - because: Chat UX needs live reactivity; NF01 counters-on-write fits the document store and constraints allow MongoDB replica sets for HA.
  - rejected: Postgres backend plus a separate realtime service
  - accepted_loss: vertical scaling ceiling before sharding
  - revisit_when: horizontal sharding becomes mandatory for a deployment
- `D02` Make the Subscription the single membership record carrying room roles, read state and notification prefs
  - because: SUB-R01 merges membership, counters and per-room preferences so NF01 stays consistent on write.
  - rejected: Separate membership, presence and read-state collections
  - accepted_loss: subscription documents grow wide over time
  - revisit_when: subscription documents exceed MongoDB document size limits
- `D03` Centralize every permission check in the Authorization service keyed by permission id and optional room scope
  - because: NF02 requires one evaluation point; PER-R02/PER-R03 define global plus room-scoped semantics.
  - rejected: Per-feature ad-hoc role checks
  - accepted_loss: every call site depends on the authorization package
  - revisit_when: attribute-based policies replace static roles
- `D04` Mirror federated rooms locally with shadow users holding the restricted federated-external role
  - because: FED-R02/FED-R03 keep local semantics while remote members get a minimal permission set.
  - rejected: Proxying all federated traffic without local state
  - accepted_loss: federated data is duplicated on each server
  - revisit_when: federation traffic volume makes mirroring costly
- `D05` Generate system messages server-side for membership, room setting and moderation events
  - because: NF03 keeps client timelines consistent without trusting clients to author system events.
  - rejected: Letting clients synthesize system messages
  - accepted_loss: extra writes on every membership or moderation change
  - revisit_when: never: the invariant protects auditability

## Data model
- **Room**: id: string, t: enum(c,p,d,l), name: string, fname: string, u: user ref, msgs: int, usersCount: int, broadcast: bool, featured: bool, announcement: string, topic: string, joinCodeRequired: bool, encrypted: bool, ro: bool, archived: bool, teamId: string, prid: string, pmid: string, default: bool
  - rid -> Subscription (one-to-many)
  - rid -> Message (one-to-many)
  - id -> FederatedRoom (one-to-one)
  - rid -> LivechatInquiry (one-to-many)
  - roles -> Role (many-to-many)
- **Subscription**: id: string, rid: string, u: user ref, roles: list, status: enum, open: bool, ls: timestamp, lr: timestamp, unread: int, userMentions: int, groupMentions: int, tunread: int, tunreadUser: int, tunreadGroup: int, alert: enum, name: string, fname: string, notification_prefs: map, blocked: bool, blocker: bool
  - rid -> Room (many-to-one)
  - userId -> MessageReads (one-to-many)
  - roles -> Role (many-to-many)
- **Message**: id: string, rid: string, u: user ref, msg: string, ts: timestamp, t: enum, tmid: string, threads: map, reactions: map, pinned: bool, editedAt: timestamp, attachments: list, mentions: list
  - rid -> Room (many-to-one)
  - tmid -> Thread (one-to-many)
  - message -> ModerationReport (one-to-many)
  - msgId -> ModerationAudit (one-to-many)
- **Thread**: tmid: string, count: int, lastReply: timestamp
  - tmid -> Message (many-to-one)
- **MessageReads**: tmid: string, userId: string, ls: timestamp
  - userId -> Subscription (many-to-one)
- **Role**: id: string, name: string, description: string, protected: bool, requiredVersion: string, scope: enum
  - permissions -> Permission (many-to-many)
  - roles -> Room (many-to-many)
  - roles -> Subscription (many-to-many)
- **Permission**: id: string, groupPermissionId: string, level: enum, roles: list
  - roles -> Role (many-to-many)
- **ModerationReport**: id: string, message: string, room: map, reportedUser: map, description: string, reportedBy: string, ts: timestamp, moderationInfo: map, _hidden: bool
  - message -> Message (many-to-one)
  - room -> Room (many-to-one)
- **ModerationAudit**: userId: string, msgId: string, roomIds: list, action: string, reason: string, ts: timestamp
  - msgId -> Message (many-to-one)
  - roomIds -> Room (many-to-many)
- **LivechatInquiry**: id: string, rid: string, status: enum, department: string, v: visitor ref, defaultAgent: string, priorityId: string, estimatedWaitingTimeQueue: int, locked: bool, ts: timestamp
  - rid -> Room (one-to-one)
  - v -> LivechatVisitor (many-to-one)
  - department -> LivechatDepartment (many-to-one)
- **LivechatVisitor**: id: string, username: string, token: string, status: enum, name: string, phone: string
  - v -> LivechatInquiry (one-to-many)
  - contact -> LivechatContact (many-to-one)
- **LivechatDepartment**: id: string, name: string, agents: list, businessHours: map
  - department -> LivechatInquiry (one-to-many)
- **LivechatContact**: id: string, name: string, emails: list, phone: string
  - contact -> LivechatVisitor (one-to-many)
- **FederatedRoom**: id: string, t: string, name: string, federated: bool, prid: string, pmid: string, xmppFederation: bool
  - id -> Room (one-to-one)
  - serverName -> FederationKey (many-to-one)
- **FederationKey**: serverName: string, keyId: string, publicKey: string, signatures: list
  - serverName -> FederatedRoom (one-to-many)

## Contracts
- Contract `message-stream` [event] messages -> subscriptions -> rooms -> federation -> moderation (MSG-R05, MSG-R10, SUB-R02, FED-R04)
  - idempotency: message ids are unique; clients resubscribe and replay missed events on reconnect (NF04)
  - on_failure: events are persisted documents; a disconnected client resyncs via subscription streams
- Contract `rest-api` [http] rooms -> messages -> subscriptions -> permissions -> moderation -> omnichannel -> federation (RM-R01, PER-R02, MSG-R01, OMNI-R01, FED-R05)
  - idempotency: validated REST routes are idempotent where the verb requires it; mutations return structured errors
- Contract `federation-sync` [event] Matrix homeservers -> federation (FED-R04, FED-R06, FED-R11)
  - idempotency: events verified against stored FederationKey signatures before applying (FED-R06)
  - on_failure: unverified or conflicting events are dropped; the local mirror stays authoritative
- Contract `livechat-routing` [job] omnichannel -> rooms (OMNI-R01, OMNI-R03, OMNI-R04, OMNI-R14)
  - idempotency: inquiry assignment is idempotent per inquiry id; defaultAgent is recorded on the inquiry
  - on_failure: inquiry remains queued until an online agent becomes available (OMNI-R03/R04)
- Contract `upload-pipeline` [http] upload clients -> messages (MSG-R13)
  - idempotency: uploads are staged then embedded; attachment metadata references signed media URLs
- Contract `moderation-app-events` [event] moderation -> Apps engine (MOD-R09, MOD-R06)
  - idempotency: report resolution records moderationInfo once; repeated hides are no-ops
  - on_failure: app notification failure does not block report resolution
- Contract `notification-dispatch` [event] subscriptions -> SMTP server -> push notification providers (SUB-R06)
  - idempotency: per-subscription notification_prefs gate each dispatch (SUB-R06)
  - on_failure: notification failure is logged; message delivery itself is unaffected

---
Gate status: OK
