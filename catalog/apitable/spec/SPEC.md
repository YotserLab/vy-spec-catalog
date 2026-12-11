# Spec (generated; do not edit)

**Self-hostable no-code database platform where teams organize datasheets, dashboards and automations inside permissioned workspaces (spaces) and share them through revocable public links.**  (size L)

**Users:** account_holder: Registered user identified by email with password, SMS or email-code login; space_main_admin: Creator of a space who owns it, is the only full administrator and cannot quit; space_sub_admin: Member granted a custom role with a subset of space resource permissions; space_member: Regular member of a space with default member permissions; space_visitor: Person holding a public share link who can read or edit shared nodes without login; anonymous: Unauthenticated visitor requesting login verification codes or opening public share links; system: Internal services such as databus, room server, schedulers and audit publishers acting without an interactive user

**Scope:** space creation, member roles, sub-admin roles, invitations and join applications; node tree operations (create, move, copy, delete, trash and restore) for datasheets, folders, dashboards, forms and mirrors; public node sharing links with read-only or editable props and expiry conditions; automation robots composed of typed triggers and actions with run history and limits; datasheet and record persistence operations performed server-side; file asset upload validation, signature URLs and security-audit callbacks; account registration, login channels and credential-attempt throttling

**Out of scope:** real-time collaborative editing and databus change-propagation internals; frontend datasheet rendering, views and field-type editors in the browser; template marketplace browsing and publishing internals beyond quote usage; widget iframe runtime, widget-sdk and AI chat bot internals; billing and subscription plan internals beyond the public feature-limit checks; organization-level SSO/LDAP provider configuration internals

## spaces (SPC) - Workspaces (spaces) that group members, roles, permissions and subscription-driven limits.
- **Space**: id, spaceId, name, owner, creator, props, preDeletionTime, isDeleted
- **Member**: id, spaceId, userId, memberName, email, mobile, isAdmin, isActive, status
- **SpaceRole**: id, spaceId, roleCode, resourceCodes
- **SpaceApply**: id, spaceId, userId, applyStatus, notifyApplyStatus
- **Invitation**: id, spaceId, inviteType, email, link
- States Space: active -> pre_deleted -> deleted | active
- States SpaceApply: pending -> approved | refused | invalidated
- States Member: active -> inactive -> pre_deleted | deleted
- `SPC-R01` Creating a space requires the user to be under the per-user space-count limit; the creator becomes the main admin member and space owner in one transaction.
- `SPC-R02` A newly created space gets a ROOT node, a root team and copies the default template node into the root before finishing.
- `SPC-R03` A space starts with file sharing, invitations, node export, external copy and attachment download enabled, join-by-application disabled and mobile display and watermark disabled.
- `SPC-R04` Deleting a space first sets a pre-deletion time and deactivates every member except the main admin; final delete logically removes the space and its domain bindings.
- `SPC-R05` A space in pre-deletion cannot be re-entered by ordinary members but can be restored by clearing the pre-deletion time.
- `SPC-R06` The main admin cannot quit the space directly; ownership must be transferred first.
- `SPC-R07` A space can have only one main admin; changing the main admin checks the target member limit and forbids operating on the current main admin.
- `SPC-R08` A sub-admin role binds one member to a generated role code plus a set of space resource codes; sub-admin operations on the main admin are forbidden.
- `SPC-R09` A member can hold at most one pending join application per space, and only while the space joinable flag is enabled.
- `SPC-R10` An already-active member of the space cannot submit a join application.
- `SPC-R11` Approving or refusing a join application requires the reviewer to hold the INVITE_MEMBER resource permission and rejects already processed or expired applications.
- `SPC-R12` Adding members beyond the subscription seat limit fails with a seats-over-limit error unless the plan is paid and unlimited.
- `SPC-R13` Creating folder-type nodes beyond the free-plan file-node limit fails with a file-numbers-over-limit error.
- `SPC-R14` Creating AI chat bot nodes beyond the plan's agent quota fails with a chat-bot-over-limit error.
- `SPC-R15` Space invitations support email invite, file import and shareable link types recorded on the invitation entity.

**Stories:**
- `SPC-UC01` [P1] Account holder creates a space and becomes its main admin (SPC-R01, SPC-R02, SPC-R03)
  - Given an account holder under the space limit, when they create a space named Acme, then a space with a root node, root team and default template exists and they are its admin member
  - Given a user at the space-count limit, when they try to create another space, then creation fails with a number-limit error
- `SPC-UC02` [P1] Main admin invites members and grants a sub-admin role (SPC-R08, SPC-R12)
  - Given a main admin, when they grant member M a role with resource code INVITE_MEMBER, then M can process join applications
  - Given a full seat plan, when a new member is added, then the operation fails with a seats-over-limit error
- `SPC-UC03` [P2] Visitor applies to join a joinable space and admin approves (SPC-R09, SPC-R10, SPC-R11)
  - Given a joinable space and a non-member, when they apply twice, then the second application is rejected as duplicate
  - Given a pending application, when an admin without INVITE_MEMBER processes it, then the operation is denied
- `SPC-UC04` [P2] Main admin deletes a space in two phases (SPC-R04, SPC-R05, SPC-R06)
  - Given an active space, when the main admin pre-deletes it, then members except the admin lose access
  - Given a pre-deleted space, when the admin cancels deletion, then members regain access

## nodes (NOD) - Hierarchical content tree of a space holding datasheets, folders, dashboards, forms and other typed nodes with per-node roles.
- **Node**: id, nodeId, spaceId, parentId, type, name, isDeleted, preDeletionTime
- **NodeDesc**: id, nodeId, description
- **NodeFavorite**: id, memberId, nodeId
- **NodeRole**: id, nodeId, memberId, roleCode
- States Node: active -> rubbish -> deleted | active
- `NOD-R01` Nodes have typed kinds including folder, datasheet, form, dashboard, mirror, datapage, canvas, word doc, automation, AI chat bot, asset file and datadoc.
- `NOD-R02` Every node belongs to exactly one space and operations that resolve a node verify the node-space consistency before mutating.
- `NOD-R03` The ROOT node of a space can never be moved, deleted or copied.
- `NOD-R04` Folder nodes and AI chat bot nodes cannot be copied as a whole.
- `NOD-R05` Moving a node forbids making it a child of itself or of any node inside its own subtree, and batch moves reject a parent that is itself being moved.
- `NOD-R06` Copying a node optionally copies record data; copying a datasheet that links other datasheets is rejected when the linked-column count exceeds the limit.
- `NOD-R07` Deleting a node requires node-operation permission and marks dependent datasheet records as deleted.
- `NOD-R08` Deleted nodes enter a rubbish state retained for a configurable number of days that defaults to seven.
- `NOD-R09` A rubbish node can be recovered under a chosen parent until retention expires; after expiry it becomes permanently deleted.
- `NOD-R10` Each node can carry per-member roles reader, editor, manager, updater and owner; the anonymous role exists for public access and cannot be assigned.
- `NOD-R11` Permission checks compare role hierarchy, so an editable share requires at least editor while a read-only share requires at least reader on every visible node.
- `NOD-R12` Members can favorite nodes and their visits are recorded for recents and reminders.
- `NOD-R13` Node descriptions are stored and updated separately from the node entity.
- `NOD-R14` Excel files can be imported to create datasheet nodes inside a space.
- `NOD-R15` Node search and listing are scoped by space and can filter by node type.

**Stories:**
- `NOD-UC01` [P1] Member creates and organizes datasheet nodes in the tree (NOD-R02, NOD-R05, NOD-R07)
  - Given a member with node permission, when they create a datasheet under a folder, then the node appears in the space tree
  - Given a folder, when a member tries to move it inside itself, then the move is rejected
- `NOD-UC02` [P1] Member deletes a node and recovers it from rubbish (NOD-R07, NOD-R08, NOD-R09)
  - Given an active node, when a permitted member deletes it, then it enters rubbish and is restorable within the retention window
  - Given a node past retention, when a member lists rubbish, then it no longer appears
- `NOD-UC03` [P2] Member copies a datasheet with or without data (NOD-R04, NOD-R06)
  - Given a datasheet, when a member copies it with data enabled, then a new node with copied records is created
  - Given a folder, when a member tries to copy it, then the operation is rejected
- `NOD-UC04` [P2] Admin assigns per-node roles to members (NOD-R10, NOD-R11)
  - Given a node, when a member is granted editor role, then they can edit it while readers only view

## shares (SHA) - Public share links for space nodes that expose read-only or editable access to anonymous visitors.
- **NodeShareSetting**: id, nodeId, shareId, props, isEnabled, updatedBy
- **NodeShareOperate**: id, shareId, operate
- States NodeShareSetting: disabled -> enabled -> disabled
- `SHA-R01` Enabling a share accepts exactly one boolean prop at a time and it must be true; the props record whether viewers may edit (canBeEdited) and whether they may save data (canBeStored).
- `SHA-R02` Share enablement is serialized with a five-second Redis lock per node and rapid toggles are rejected as invite-too-often.
- `SHA-R03` The ROOT node and DASHBOARD nodes cannot be shared.
- `SHA-R04` The first enablement generates a share id; later updates reuse it and each change is recorded as a space audit event.
- `SHA-R05` A share link is valid only while its setting is enabled, the node exists and is not ROOT, and the space is not pre-deleted.
- `SHA-R06` A share link becomes invalid when the space disables the file-sharable global feature.
- `SHA-R07` Share responses carry space feature flags for joinable applications, copying data to external tools and downloading attachments.
- `SHA-R08` For folder nodes, the shared tree is filtered to descendants where the sharer holds at least the required role (editor when editing is allowed, reader otherwise).
- `SHA-R09` A share is invalid when the member who last updated it no longer exists in the space and has no fallback role through the root team.
- `SHA-R10` Anonymous visitors can read share info and store share data through the public endpoints without a session.
- `SHA-R11` Operations on a node that has an active share are guarded so direct member operations respect the share state.

**Stories:**
- `SHA-UC01` [P1] Member enables a read-only public link for a datasheet (SHA-R01, SHA-R03, SHA-R04)
  - Given a datasheet, when a member enables sharing with canBeEdited false, then a share id is returned
  - Given a dashboard, when a member tries to share it, then the operation is rejected
- `SHA-UC02` [P1] Visitor opens a share link and views allowed nodes (SHA-R05, SHA-R06, SHA-R08)
  - Given an enabled share on a folder, when a visitor opens it, then only descendants where the sharer has sufficient role appear
  - Given a space that disabled file sharing, when a visitor opens an old link, then the link reports expired
- `SHA-UC03` [P2] Member updates share props or disables the link (SHA-R02, SHA-R04, SHA-R11)
  - Given an enabled share, when the member disables it, then visitors can no longer resolve the link
  - Given two rapid toggles, when the second arrives within the lock window, then it is rejected as too frequent

## automation (AUT) - Automation robots bound to space nodes, composed of chained typed triggers and actions executed by the databus service.
- **AutomationRobot**: id, robotId, resourceId, name, isDeleted, updatedBy
- **AutomationTrigger**: id, triggerId, robotId, triggerTypeId, prevTriggerId, resourceId, input
- **AutomationAction**: id, actionId, robotId, actionTypeId, prevActionId, input
- **AutomationRunHistory**: id, robotId, triggerId, status, startedAt
- States AutomationRobot: active -> deleted
- States AutomationRunHistory: pending -> running -> succeeded | failed
- `AUT-R01` An automation robot is bound to exactly one resource node inside a space.
- `AUT-R02` Trigger types are limited to form submitted, record matches conditions, record created, button clicked and scheduled time arrive.
- `AUT-R03` Action types are limited to send mail and send request.
- `AUT-R04` Triggers and actions are created only for an existing robot and each robot enforces a maximum trigger count and action count.
- `AUT-R05` Triggers and actions are chained through previous-id references that define execution order.
- `AUT-R06` A scheduled-time trigger registers a schedule for its trigger id; changing a trigger's type resets its schedule configuration to an empty object.
- `AUT-R07` Action create, update and delete are delegated to the databus automation service which returns robot-not-exist or limit errors mapped to business exceptions.
- `AUT-R08` Send-mail action inputs mask password operand values as asterisks whenever the configuration is serialized for reading.
- `AUT-R09` Updating a send-mail action detects password changes and revalidates the new credential before persisting.
- `AUT-R10` Copying a node copies its automation robots, triggers and actions and preserves the copied robot references.
- `AUT-R11` Deleting a node checks automation references first and rejects links that would point to foreign nodes.
- `AUT-R12` Robot deletions are propagated to the databus service and run history records each execution attempt of a robot.
- `AUT-R13` Any trigger or robot mutation updates the robot's updater timestamp.

**Stories:**
- `AUT-UC01` [P1] Member builds a robot that emails on record creation (AUT-R01, AUT-R04, AUT-R05, AUT-R07)
  - Given a datasheet node, when a member creates a robot with a record-created trigger and a send-mail action, then the robot is stored via databus
  - Given a robot at its trigger limit, when another trigger is added, then creation fails with a trigger-limit error
- `AUT-UC02` [P1] Member schedules an automation trigger (AUT-R02, AUT-R06)
  - Given a robot, when a scheduled-time trigger is created with a schedule config, then the schedule is registered
  - Given a scheduled trigger, when its type is changed, then the schedule config resets to empty
- `AUT-UC03` [P2] Member views robot configuration without exposing secrets (AUT-R08, AUT-R09)
  - Given a send-mail action with a password, when its config is fetched, then the password appears masked
- `AUT-UC04` [P2] Member copies a datasheet carrying automations (AUT-R10, AUT-R11)
  - Given a datasheet with robots, when it is copied, then the copy owns equivalent robots and triggers

## datasheets (DSH) - Server-persisted datasheet structures and record operations behind node type datasheet.
- **Datasheet**: id, dstId, nodeId, name, revision, isDeleted
- **DatasheetRecord**: id, dstId, recordId, data, revision
- **DatasheetMeta**: id, dstId, meta
- **DatasheetOperation**: id, dstId, operation
- **DatasheetRecordComment**: id, recordId, content
- **DatasheetRecordSubscription**: id, recordId, memberId
- States Datasheet: active -> deleted
- `DSH-R01` A datasheet is backed by a node of datasheet type and carries its own datasheet id, name and revision.
- `DSH-R02` Creating a datasheet persists its metadata and initial structure inside one transaction and fails atomically on error.
- `DSH-R03` Renaming a datasheet requires both a non-blank datasheet id and a non-blank name.
- `DSH-R04` Deleting datasheet nodes marks the datasheet entity as deleted rather than removing rows immediately.
- `DSH-R05` Records can be batch-created and batch-saved for a datasheet with revision tracking.
- `DSH-R06` Record data can be copied between datasheets and single-field data can be copied within or across datasheets.
- `DSH-R07` Deleting fields removes their stored values from all records of the datasheet.
- `DSH-R08` Copying a datasheet maps its fields to the target and can optionally copy record data, rejecting copies whose linked-column count exceeds the limit.
- `DSH-R09` Members can be reminded about record operations only when a node id and view id are supplied for notification.
- `DSH-R10` Records support comments and per-member subscriptions for change notifications.

**Stories:**
- `DSH-UC01` [P1] Member creates a datasheet and enters records (DSH-R01, DSH-R02, DSH-R05)
  - Given a space member, when they create a datasheet, then a node plus datasheet entity with metadata exist
  - Given a datasheet, when records are batch-saved, then revisions advance atomically
- `DSH-UC02` [P1] Member copies a datasheet with data (DSH-R06, DSH-R08)
  - Given a populated datasheet, when it is copied with data enabled, then the target receives mapped fields and records
  - Given a datasheet linking too many columns, when copied, then the copy is rejected
- `DSH-UC03` [P2] Member deletes a field and its data (DSH-R07)
  - Given a datasheet with a field, when the field is deleted, then its values disappear from all records
- `DSH-UC04` [P3] Member comments on a record and subscribes to it (DSH-R10)
  - Given a record, when a member comments and subscribes, then both are persisted for notifications

## assets (AST) - File assets uploaded into spaces, stored in object storage with checksum dedup, signature uploads and security-audit callbacks.
- **Asset**: id, spaceId, nodeId, checksum, headSum, fileSize, path, mimeType, isDeleted
- **AssetAudit**: id, assetId, auditType, result
- **AssetUploadToken**: id, nodeId, token
- States Asset: uploading -> active -> deleted
- `AST-R01` Space file uploads require a node id that resolves to a space; HTML mime types are always rejected.
- `AST-R02` Upload attempts are gated by a man-machine verification secret and throttled through Redis keys.
- `AST-R03` Assets are persisted keyed by checksum and head sum so identical content deduplicates.
- `AST-R04` Remote-URL uploads fetch the target content and reject files whose type cannot be resolved.
- `AST-R05` Direct-to-storage signature URLs are issued only when signature upload is enabled for the deployment.
- `AST-R06` Object-storage upload callbacks finalize the asset record after the binary lands.
- `AST-R07` Uploaded assets can pass through security-audit callbacks that may disable risky content scenes.
- `AST-R08` Assets can be flagged as template assets for reuse in templates.
- `AST-R09` Every attach operation is recorded in an asset audit trail per space.

**Stories:**
- `AST-UC01` [P1] Member uploads a file into a space node (AST-R01, AST-R02, AST-R03)
  - Given a node in a space, when a member uploads a PNG, then an asset record with checksum is stored
  - Given an HTML file, when a member uploads it, then the upload is rejected
- `AST-UC02` [P2] Client uploads directly to object storage via signature (AST-R05, AST-R06)
  - Given signature upload enabled, when a client requests a signature URL, then it receives a signed upload URL
  - Given signature upload disabled, when a client requests one, then it fails
- `AST-UC03` [P3] System audits an uploaded asset for risky content (AST-R07, AST-R09)
  - Given an uploaded asset, when the audit callback flags a scene, then the result is recorded and content may be disabled

## accounts (ACC) - User accounts with email registration and password, SMS-code, email-code or SSO login channels.
- **User**: id, username, email, mobilePhone, nickName, avatar, status
- **Session**: id, userId, token, expiresAt
- **DeveloperAsset**: id, userId, type, manifest
- States Session: active -> expired | revoked
- `ACC-R01` Registration requires a syntactically valid email address that is not already registered.
- `ACC-R02` Login supports four channels: password, SMS code, email code and SSO auth.
- `ACC-R03` SMS-code login requires an area code, a mobile number and a valid SMS code.
- `ACC-R04` Email-code login requires a valid email address and a valid email code.
- `ACC-R05` Password login failures are counted per account in Redis and the fifth consecutive failure locks further password attempts as login-too-often.
- `ACC-R06` Login and registration verification codes are validated through scoped captcha processors for email and SMS targets.
- `ACC-R07` A successful login issues a session token and logout invalidates it.
- `ACC-R08` Developer accounts can own developer assets that back embeddable widgets.

**Stories:**
- `ACC-UC01` [P1] Visitor registers with an email and password (ACC-R01)
  - Given an unused valid email, when a visitor registers, then an account is created
  - Given an already registered email, when they register again, then it fails
- `ACC-UC02` [P1] User logs in with password or email code (ACC-R02, ACC-R04, ACC-R05)
  - Given valid credentials, when the user logs in, then a session is issued
  - Given five wrong passwords, when the user tries again, then login is throttled
- `ACC-UC03` [P2] User logs in via SMS code while roaming (ACC-R02, ACC-R03, ACC-R06)
  - Given a mobile number and valid SMS code, when the user logs in, then a session is issued

## Non-functional
- `NF01` Share-link enablement is serialized with a short-lived Redis lock per node so concurrent toggles cannot race.
- `NF02` Space, member and node-role lookups are cached and invalidated on membership changes to avoid repeated database reads.
- `NF03` Automation trigger and action writes for a robot are delegated to the databus service, which enforces per-robot count limits.
- `NF04` Password login failures are counted per account in Redis and rejected after five consecutive wrong attempts.
- `NF05` Trashed nodes are retained for a configurable number of days (seven by default) before becoming unrecoverable.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream develop at commit c9255a7; coverage is partial and centered on the backend-server Java services plus node permission roles.
- `A02` Datasheet record CRUD is split between this backend and the databus/room services; only the server-persisted operations are specified.
- `A03` Role names collapse the internal role codes (reader, editor, manager, updater, owner) into readable permission families.
- `A04` Space subscription checks are described only through their observable limit enforcement, not entitlement internals.

## Constraints
- **team**: apitable/apitable upstream community (AGPL-3.0)
- **deadline**: na: continuously developed upstream project on the develop branch
- **budget_monthly**: na: open-source self-hosted platform without an infrastructure budget
- **infra_allowed**: ['mysql', 'redis', 'rabbitmq', 'minio_s3_compatible', 'nginx_gateway', 'websocket_room_server']
- **infra_forbidden**: ['postgres_as_primary_store', 'embedded_sqlite', 'serverless_only_deployment']

## Technical plan
- **backend**: Java 17+ Spring Boot (WebFlux) multi-module Gradle build (backend-server)
- **realtime**: NestJS room-server for WebSocket collaboration plus databus wasm service for automation writes
- **frontend**: React + TypeScript pnpm/nx monorepo under packages/
- **gateway**: nginx reverse proxy (gateway/conf.d)
- **datastore**: MySQL primary store
- **cache_queue**: Redis for locks, counters and throttling; RabbitMQ for async jobs
- **object_storage**: MinIO / S3-compatible for assets
- **templating**: server-rendered email via Spring mail and Thymeleaf
- `D01` Split the platform into a Spring Boot API server, a NestJS room-server for realtime collaboration and a wasm databus service for automation (constraints.infra_allowed).
  - because: Collaborative editing and automation need a dedicated realtime/CRDT path that the request/response API cannot provide (NF03).
  - rejected: A single monolith handling websockets and automation inline.
  - accepted_loss: More deployables and a service boundary to keep consistent.
  - revisit_when: Operational cost of the extra services outweighs isolation benefits.
- `D02` Serialize share toggles and abuse counters with short-lived Redis locks and keys (NF01, NF04).
  - because: Cheap distributed coordination avoids races without a heavier lock service.
  - rejected: Database row locks or a dedicated lock manager.
  - accepted_loss: Redis becomes a hard dependency for correctness of those paths.
  - revisit_when: Redis outage tolerance requirements increase.
- `D03` Soft-delete nodes into a rubbish state with timed retention instead of immediate hard delete (NF05).
  - because: Users need recovery windows; retention bounds storage growth.
  - rejected: Immediate physical deletion with backups only.
  - accepted_loss: Deleted data stays queryable until retention expires.
  - revisit_when: Compliance requires shorter or configurable-per-space retention.
- `D04` Route automation trigger/action mutations through the databus service which enforces per-robot limits (NF03).
  - because: Automation chains are eventually-consistent runtime state; centralizing writes keeps limits consistent.
  - rejected: Inline automation persistence inside the Spring Boot API.
  - accepted_loss: Automation availability depends on the databus service.
  - revisit_when: Databus becomes a bottleneck or single point of failure in production.

## Data model
- **Space**: id, spaceId, name, owner, creator, props, preDeletionTime, isDeleted
  - owner -> Member (one-to-many)
  - spaceId -> Node (one-to-many)
  - spaceId -> Asset (one-to-many)
  - spaceId -> SpaceApply (one-to-many)
  - spaceId -> Invitation (one-to-many)
- **Member**: id, spaceId, userId, memberName, email, mobile, isAdmin, isActive, status
  - spaceId -> Space (many-to-one)
  - userId -> User (many-to-one)
  - memberId -> NodeRole (one-to-many)
  - memberId -> NodeFavorite (one-to-many)
  - memberId -> DatasheetRecordSubscription (one-to-many)
- **SpaceRole**: id, spaceId, roleCode, resourceCodes
  - spaceId -> Space (many-to-one)
- **SpaceApply**: id, spaceId, userId, applyStatus, notifyApplyStatus
  - spaceId -> Space (many-to-one)
  - userId -> User (many-to-one)
- **Invitation**: id, spaceId, inviteType, email, link
  - spaceId -> Space (many-to-one)
- **Node**: id, nodeId, spaceId, parentId, type, name, isDeleted, preDeletionTime
  - spaceId -> Space (many-to-one)
  - parentId -> Node (many-to-one)
  - nodeId -> Datasheet (one-to-one)
  - nodeId -> NodeDesc (one-to-one)
  - nodeId -> NodeRole (one-to-many)
  - nodeId -> NodeFavorite (one-to-many)
  - nodeId -> NodeShareSetting (one-to-one)
  - resourceId -> AutomationRobot (one-to-many)
  - nodeId -> Asset (one-to-many)
- **NodeDesc**: id, nodeId, description
  - nodeId -> Node (many-to-one)
- **NodeFavorite**: id, memberId, nodeId
  - memberId -> Member (many-to-one)
  - nodeId -> Node (many-to-one)
- **NodeRole**: id, nodeId, memberId, roleCode
  - nodeId -> Node (many-to-one)
  - memberId -> Member (many-to-one)
- **NodeShareSetting**: id, nodeId, shareId, props, isEnabled, updatedBy
  - nodeId -> Node (many-to-one)
  - shareId -> NodeShareOperate (one-to-many)
- **NodeShareOperate**: id, shareId, operate
  - shareId -> NodeShareSetting (many-to-one)
- **AutomationRobot**: id, robotId, resourceId, name, isDeleted, updatedBy
  - resourceId -> Node (many-to-one)
  - robotId -> AutomationTrigger (one-to-many)
  - robotId -> AutomationAction (one-to-many)
  - robotId -> AutomationRunHistory (one-to-many)
- **AutomationTrigger**: id, triggerId, robotId, triggerTypeId, prevTriggerId, resourceId, input
  - robotId -> AutomationRobot (many-to-one)
  - prevTriggerId -> AutomationTrigger (many-to-one)
- **AutomationAction**: id, actionId, robotId, actionTypeId, prevActionId, input
  - robotId -> AutomationRobot (many-to-one)
  - prevActionId -> AutomationAction (many-to-one)
- **AutomationRunHistory**: id, robotId, triggerId, status, startedAt
  - robotId -> AutomationRobot (many-to-one)
  - triggerId -> AutomationTrigger (many-to-one)
- **Datasheet**: id, dstId, nodeId, name, revision, isDeleted
  - nodeId -> Node (many-to-one)
  - dstId -> DatasheetRecord (one-to-many)
  - dstId -> DatasheetMeta (one-to-one)
  - dstId -> DatasheetOperation (one-to-many)
- **DatasheetRecord**: id, dstId, recordId, data, revision
  - dstId -> Datasheet (many-to-one)
  - recordId -> DatasheetRecordComment (one-to-many)
  - recordId -> DatasheetRecordSubscription (one-to-many)
- **DatasheetMeta**: id, dstId, meta
  - dstId -> Datasheet (many-to-one)
- **DatasheetOperation**: id, dstId, operation
  - dstId -> Datasheet (many-to-one)
- **DatasheetRecordComment**: id, recordId, content
  - recordId -> DatasheetRecord (many-to-one)
- **DatasheetRecordSubscription**: id, recordId, memberId
  - recordId -> DatasheetRecord (many-to-one)
  - memberId -> Member (many-to-one)
- **Asset**: id, spaceId, nodeId, checksum, headSum, fileSize, path, mimeType, isDeleted
  - spaceId -> Space (many-to-one)
  - nodeId -> Node (many-to-one)
  - checksum -> AssetAudit (one-to-many)
- **AssetAudit**: id, assetId, auditType, result
  - assetId -> Asset (many-to-one)
- **AssetUploadToken**: id, nodeId, token
  - nodeId -> Node (many-to-one)
- **User**: id, username, email, mobilePhone, nickName, avatar, status
  - userId -> Member (one-to-many)
  - userId -> Session (one-to-many)
  - userId -> DeveloperAsset (one-to-many)
- **Session**: id, userId, token, expiresAt
  - userId -> User (many-to-one)
- **DeveloperAsset**: id, userId, type, manifest
  - userId -> User (many-to-one)

## Contracts
- Contract `node_tree_api` [http] nodes -> spaces -> datasheets -> assets -> shares (NOD-R02, NOD-R03, NOD-R05, NOD-R06, NOD-R07, NOD-R15, DSH-R01)
  - idempotency: Create/move/copy operations are guarded by node-space consistency and subtree checks (NOD-R02, NOD-R05).
- Contract `trash_lifecycle` [job] nodes -> datasheets (NOD-R08, NOD-R09, DSH-R04)
  - idempotency: Deleted nodes keep rows until retention expiry; recovery restores the same subtree (NOD-R08, NOD-R09, DSH-R04).
  - on_failure: Expired rubbish becomes permanently unrecoverable; failed recovery leaves the node in rubbish state (NOD-R09).
- Contract `share_link_api` [http] shares -> nodes -> spaces (SHA-R02, SHA-R04, SHA-R05, SHA-R08, SHA-R10, NOD-R11)
  - idempotency: First enablement generates the share id; later toggles reuse it under a Redis lock (SHA-R02, SHA-R04).
- Contract `automation_pipeline` [event] automation -> databus automation service (AUT-R04, AUT-R05, AUT-R07, AUT-R12, DSH-R09)
  - idempotency: Trigger/action chains are ordered by prev-id references; robot writes are delegated to databus with count limits (AUT-R04, AUT-R05, AUT-R07).
  - on_failure: Databus returns robot-not-exists for stale robots; run history records each failed attempt (AUT-R07, AUT-R12).
- Contract `record_events` [event] datasheets -> automation -> shares (DSH-R05, DSH-R10, AUT-R02, AUT-R03)
  - idempotency: Record create/match events fire triggers once per committed revision (DSH-R05, AUT-R02).
  - on_failure: Failed automation runs are logged in AutomationRunHistory without rolling back the record write (AUT-R12).
- Contract `asset_upload` [job] assets -> MinIO / S3-compatible object storage (AST-R03, AST-R05, AST-R06, AST-R07, AST-R09)
  - idempotency: Assets keyed by checksum/headSum deduplicate identical content; callbacks finalize after the binary lands (AST-R03, AST-R06).
  - on_failure: Security-audit callbacks may disable risky scenes; failed uploads leave no asset record (AST-R06, AST-R07).
- Contract `auth_session` [http] accounts -> spaces -> nodes (ACC-R02, ACC-R05, ACC-R07, SPC-R01)
  - idempotency: Login issues one session token; logout invalidates it; fifth password failure locks the account (ACC-R05, ACC-R07).

---
Gate status: OK
