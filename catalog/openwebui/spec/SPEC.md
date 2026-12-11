# Spec (generated; do not edit)

**Self-hosted AI chat platform where users converse with LLMs through configurable models, tools, knowledge bases and prompts under role-based access control.**  (size L)

**Users:** admin: Instance administrator who manages users, groups, models, tools and global configuration; user: Regular workspace member who chats, creates models and organizes knowledge within granted permissions; pending: Newly registered account awaiting admin approval before using the app; api_client: Programmatic client authenticating with an API key scoped to a user

**Scope:** user accounts, roles, groups and permission-based access grants on resources; chat lifecycle: creation, messages, sharing, folders, archiving, deletion; workspace model registry with base models, presets, versioning and access control; knowledge bases indexing files for retrieval-augmented generation; tools, functions and pipelines extension system with admin-managed code; file upload lifecycle with private-by-default access control

**Out of scope:** user authentication internals (OAuth providers, LDAP, MFA flows); LLM provider integrations (Ollama, OpenAI, Anthropic) details; prompt templates, memories, notes, automations and channels; SCIM provisioning and audit log internals; realtime voice/video and calendar features

## users (USR) - Accounts, roles, groups and permission-based access to workspace resources.
- **User**: id, name, email, role, profileImageUrl, oauth, status, lastActiveAt, updatedAt
- **Group**: id, name, description, permissions, userIds, createdAt
- **AccessGrant**: id, resourceType, resourceId, principalType, principalId, permission
- States User: pending -> user | admin (role changes are admin-only)
- States Group: created -> deleted
- `USR-R01` User roles are one of pending, user or admin; the first registered account becomes admin and subsequent signups default to the configured default user role.
- `USR-R02` Accounts in the pending role cannot use the application until an admin promotes them to user.
- `USR-R03` Only admins can list, update or delete other users, change user roles or manage groups.
- `USR-R04` Groups carry their own permission set that combines with inherited permissions into an effective permission set for members.
- `USR-R05` Every workspace resource (model, tool, file, knowledge base, chat) stores access grants with read and/or write permission per user or group.
- `USR-R06` A NULL access grant list means public read for most resources, but files are private by default when no grant exists.
- `USR-R07` Wildcard grants (user:* with read) are the only valid anyone-principal grant; anyone write or non-wildcard anyone grants are rejected.
- `USR-R08` Non-admin users can only grant access to resources they own or already have write access to, enforced by filtering submitted grants.
- `USR-R09` When an admin deletes a user, the user's chats, files and owned resources are handled according to the configured deletion policy.
- `USR-R10` Users can authenticate via password or OAuth providers configured by the admin; MFA can be required per user.
- `USR-R11` API keys allow programmatic access scoped to the issuing user and can be restricted to specific endpoints.
- `USR-R12` Admins can configure default permissions for all non-admin users via a workspace permission map covering workspace, sharing, access grants, chat, features and settings.

**Stories:**
- `USR-UC01` [P1] First user signs up and becomes the instance admin (USR-R01, USR-R03)
  - Given an empty user table, when the first account signs up, then its role is admin
  - Given users already exist, when a new account signs up, then it gets the default user role
- `USR-UC02` [P1] Admin creates a group and grants members workspace permissions (USR-R04, USR-R12)
  - Given an admin session, when a group is created with permissions, then members inherit the combined effective permissions
- `USR-UC03` [P2] User shares a resource with a group via access grants (USR-R05, USR-R07, USR-R08)
  - Given a resource owner, when they submit access grants for users and groups, then only grants within their own permission are stored
  - Given an anyone write grant attempt, when submitted, then it is rejected because only wildcard read is allowed for anyone

## chats (CHT) - Chat conversations owned by users, with sharing, folders, archiving and access grants.
- **Chat**: id, userId, title, chat, shareId, shareMode, archived, pinned, folderId, tags, createdAt, updatedAt
- **ChatMessage**: id, chatId, parentId, role, content, status, timestamp
- **SharedChat**: id, chatId, userId, shareMode, createdAt
- **Folder**: id, userId, name, parentId
- States Chat: active -> archived ; active -> shared (share_id set) ; archived -> active
- States ChatMessage: active -> edited | deleted
- `CHT-R01` Each chat belongs to a single owner user; only the owner or a user or group with a write access grant can modify chat history or variables.
- `CHT-R02` Reading a chat requires ownership or a read access grant; admins only see other users' chats when the admin chat access setting is enabled.
- `CHT-R03` Sharing a chat creates a share record with a share mode; public share access is controlled by access grants on the shared_chat resource, not by the share id alone.
- `CHT-R04` A shared chat can be opened anonymously only when an anyone read grant exists; otherwise the viewer must have read access to the underlying chat.
- `CHT-R05` A share with continue mode additionally requires write access on the original chat before the viewer can continue the conversation.
- `CHT-R06` Non-owners with write access may only update a restricted set of chat fields (models, machine_id, working_directory, title); variables and folder changes are prohibited.
- `CHT-R07` Messages are stored per chat with parent linkage forming a tree that supports regeneration and forking.
- `CHT-R08` Editing or deleting a message is restricted to the chat owner, or to admins when admin chat access is enabled.
- `CHT-R09` A chat can be archived and unarchived independently of deletion; archived chats are excluded from the default chat list.
- `CHT-R10` Chats can be pinned, tagged and placed into folders; folder membership is enforced when setting working directories on chats inside a folder.
- `CHT-R11` Deleting a chat removes its messages, tags, comments and share records in a single operation.
- `CHT-R12` A chat may have at most one active run at a time; concurrent run requests are tracked per chat.

**Stories:**
- `CHT-UC01` [P1] User creates a chat, sends messages and gets assistant replies (CHT-R01, CHT-R07, CHT-R12)
  - Given an authenticated user, when they create a chat and post a message, then a chat owned by them stores the user and assistant messages
  - Given a chat with a running generation, when a second run is requested, then it is rejected or queued per the active-run rule
- `CHT-UC02` [P1] Owner shares a chat read-only with the workspace (CHT-R03, CHT-R04)
  - Given an owned chat, when the owner shares it and grants anyone read, then an anonymous visitor can open the shared chat
  - Given a shared chat without an anyone grant, when an unrelated user opens the share link, then access is denied
- `CHT-UC03` [P2] Collaborator with write grant renames a shared chat (CHT-R02, CHT-R06)
  - Given a chat shared with write access, when the collaborator updates only the title, then the update succeeds
  - Given the same collaborator, when they try to change chat variables, then the request is rejected

## models (MDL) - Workspace model registry of presets, custom models and base models with access control and versioning.
- **Model**: id, userId, name, baseModelId, params, meta, accessGrants, isActive, versionId, createdAt, updatedAt
- **ModelHistory**: id, modelId, snapshot, userId, commitMessage, createdAt
- **ModelTag**: id, name, models
- States Model: active -> disabled (is_active toggle) ; versions accumulate in history
- `MDL-R01` A model id must be valid (bounded length and charset) and unique across workspace models; duplicate ids are rejected.
- `MDL-R02` Non-admin users may only create models when granted the workspace.models permission, and such models must reference an existing base model id.
- `MDL-R03` A model cannot be based on itself; setting base_model_id equal to the model id is normalized to empty.
- `MDL-R04` Non-admin users cannot create a model whose id collides with an existing connection or base model id.
- `MDL-R05` Every model write is versioned: each save creates a history entry with the form snapshot, author and optional commit message.
- `MDL-R06` Models can be toggled active or inactive; inactive models are hidden from model selection but preserved.
- `MDL-R07` Model access is controlled by access grants on the model resource with read and write permissions per user or group.
- `MDL-R08` Non-admin users can only update or delete models they own or have write access to; admins may bypass access control when configured.
- `MDL-R09` Model metadata may reference knowledge bases, images and voice avatars; the creator must have access to each referenced resource or the write is rejected.
- `MDL-R10` Models support tags for organization and can be exported or imported as portable bundles, with import requiring an import permission.
- `MDL-R11` System-managed connection models (e.g. Ollama, OpenAI) are synced from upstream providers and cannot be edited as workspace models.

**Stories:**
- `MDL-UC01` [P1] User creates a preset model based on a connection model (MDL-R02, MDL-R03, MDL-R05)
  - Given a user with workspace.models permission, when they create a model with a base model id, then a versioned model is stored
  - Given a model without base_model_id created by a non-admin, when submitted, then it is rejected
- `MDL-UC02` [P1] Admin restricts a model to a group via access grants (MDL-R07, MDL-R08)
  - Given a model, when access grants are set to specific users and groups, then only those principals can read or write it
- `MDL-UC03` [P2] User disables a model they own (MDL-R06, MDL-R08)
  - Given an owned active model, when the owner toggles it, then is_active becomes false and the model disappears from selection

## knowledge (KNW) - Knowledge bases that index uploaded files for retrieval-augmented generation.
- **Knowledge**: id, userId, name, description, data, fileIds, accessGrants, createdAt, updatedAt
- **KnowledgeFile**: id, knowledgeId, fileId, name, status, createdAt
- **KnowledgeDirectory**: id, knowledgeId, parentId, name
- States KnowledgeFile: pending -> processing -> completed | failed
- `KNW-R01` A knowledge base belongs to a user and groups one or more files plus optional directories for organization.
- `KNW-R02` Creating a knowledge base requires the user to have access to every file being attached, enforced before insert.
- `KNW-R03` Knowledge bases support access grants with read and write permissions per user or group, same model as other resources.
- `KNW-R04` Deleting a file that belongs to knowledge bases removes it from those collections.
- `KNW-R05` Knowledge content is embedded for vector retrieval; reindexing a single collection is allowed for owners while full reindex requires admin.
- `KNW-R06` External knowledge connections (e.g. S3-compatible stores, web) are managed by admins and count toward per-connection knowledge base limits.
- `KNW-R07` Querying a knowledge base performs hybrid retrieval combining vector similarity and keyword/full-text matching with configurable weights.
- `KNW-R08` Retrieval parameters (top-k, score threshold, reranking, hybrid weights) are configurable per knowledge base and per model.
- `KNW-R09` Directories inside a knowledge base are validated to belong to that same knowledge base before file placement.
- `KNW-R10` Knowledge metadata itself is embedded so collections can be discovered by semantic search.

**Stories:**
- `KNW-UC01` [P1] User creates a knowledge base from uploaded files (KNW-R01, KNW-R02)
  - Given uploaded files the user can access, when they create a knowledge base referencing them, then the collection is created and files are indexed
  - Given a file the user cannot access, when referenced in a new knowledge base, then creation is rejected
- `KNW-UC02` [P1] Admin triggers full reindex of all knowledge bases (KNW-R05)
  - Given admin role, when reindex is requested, then all knowledge base files and metadata vectors are rebuilt
  - Given a non-admin owner, when requesting the same endpoint, then it is rejected
- `KNW-UC03` [P2] Chat model queries a knowledge collection (KNW-R07, KNW-R08)
  - Given a model configured with a knowledge base, when a query runs, then hybrid retrieval returns ranked chunks within the configured threshold

## tools (TOL) - Installable tools, functions and pipelines that extend model capabilities, with admin-managed code and user valves.
- **Tool**: id, userId, name, type, content, meta, accessGrants, isActive, isGlobal, valves, createdAt, updatedAt
- **Function**: id, userId, name, type, content, meta, isActive, isGlobal, valves, createdAt
- **Pipeline**: id, userId, name, content, isActive, valves, createdAt
- **ToolHistory**: id, toolId, snapshot, userId, commitMessage, createdAt
- States Tool: active -> disabled (is_active toggle) ; versions accumulate in history
- States Function: active -> disabled ; global flag marks community functions usable by all
- `TOL-R01` Installing a tool, function or pipeline from a URL or the community registry requires admin role; regular users can only use what is installed.
- `TOL-R02` Every tool and function write is versioned with history entries, diffs and optional production marking.
- `TOL-R03` Tools and functions have admin-level valves (server config) and per-user valves (user preferences); user valves cannot override admin valves.
- `TOL-R04` Only the owner, a write-grant holder or admin may toggle a tool's active state; toggling publishes an enabled/disabled event.
- `TOL-R05` Changing tool or function source code requires admin role or the workspace.tools / workspace.tools_import permission.
- `TOL-R06` A tool marked is_global is available to all users without per-user installation.
- `TOL-R07` Functions are managed almost exclusively by admins; user-facing function endpoints are limited to listing and valve configuration.
- `TOL-R08` Pipelines run user-defined processing chains and can be enabled or disabled by their owner or write-grant holders.
- `TOL-R09` Tools expose their callable specs to the chat runtime so the model can invoke them during a run.
- `TOL-R10` Deleting a tool removes its valves, history and access grants.

**Stories:**
- `TOL-UC01` [P1] Admin installs a tool from a URL (TOL-R01, TOL-R05)
  - Given an admin session, when a tool URL is submitted, then the tool is fetched, validated and stored
  - Given a non-admin without tools permission, when submitting the same URL, then it is rejected
- `TOL-UC02` [P1] User configures their own valves for an enabled tool (TOL-R03, TOL-R04)
  - Given an installed tool, when a user saves user valves, then only their personal configuration is stored
  - Given admin-set valves, when the user submits conflicting values, then admin valves take precedence
- `TOL-UC03` [P2] Owner toggles a tool off (TOL-R04, TOL-R09)
  - Given an owned active tool, when the owner toggles it, then it becomes inactive and its specs are no longer offered to the model

## files (FIL) - Uploaded files lifecycle with access control, knowledge attachment and retrieval indexing.
- **File**: id, userId, name, filename, path, data, meta, collectionName, createdAt, updatedAt
- **FileAccessGrant**: resourceType, resourceId, principalType, principalId, permission
- States File: uploaded -> indexed (when attached to knowledge) -> deleted
- `FIL-R01` Uploaded files belong to the uploading user and are stored with metadata describing type, size and collection.
- `FIL-R02` Files are private by default: without an access grant only the owner can read them, unlike most resources that default to public read.
- `FIL-R03` File access uses the same grant model as other resources, with read and write permissions per user or group.
- `FIL-R04` Deleting a file removes it from any knowledge bases it was attached to.
- `FIL-R05` File content is parsed and chunked for retrieval; supported types include text, PDF, office documents and code.
- `FIL-R06` Files can be downloaded or previewed only by principals with read access; the download endpoint enforces the grant check.
- `FIL-R07` When a file is attached to a knowledge base, its chunks are embedded so they can be retrieved at query time.
- `FIL-R08` Admins can configure upload size limits and allowed file types globally.

**Stories:**
- `FIL-UC01` [P1] User uploads a document and attaches it to a knowledge base (FIL-R01, FIL-R02, FIL-R07)
  - Given an authenticated user, when they upload a file, then it is stored owned by them and private by default
  - Given the uploaded file, when attached to a knowledge base, then its content is parsed and embedded
- `FIL-UC02` [P1] User shares a file with a group (FIL-R03, FIL-R06)
  - Given an owned file, when read and write grants are set for a group, then group members can access it per the grant level
  - Given a user without grants, when they request the file, then access is denied
- `FIL-UC03` [P2] User deletes a file that is indexed (FIL-R04)
  - Given a file attached to a knowledge base, when the owner deletes it, then it is removed from the collection

## Non-functional
- `NF01` All timestamps are stored as unix epoch integers (seconds) in UTC.
- `NF02` Access decisions are evaluated per request through grant tables; no resource listing may leak items the requester cannot read.
- `NF03` Writes to models, tools and functions are versioned so every change is reversible through history.
- `NF04` Chat message trees support regeneration via parent linkage without duplicating sibling branches.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit f8e9e6c on main; coverage is partial (users, chats, models, knowledge, tools, files).
- `A02` BYPASS_ADMIN_ACCESS_CONTROL is treated as an optional deployment flag; rules mention it only where it changes outcomes.

## Constraints
- **team**: na: upstream open-source project with no fixed delivery team
- **deadline**: na: rolling upstream release cadence
- **budget_monthly**: na: self-hosted; infrastructure cost is borne by the deployer
- **infra_allowed**: ['single host via docker compose', 'sqlite file (default) or postgresql for multi-worker', 'redis (optional, required for multi-worker)', 'local filesystem or S3-compatible storage for uploads', 'outbound HTTPS to OpenAI-compatible LLM providers']
- **infra_forbidden**: ['mandatory managed cloud services', 'kubernetes-only deployment', 'windows service host']

## Technical plan
- **backend**: Python FastAPI app serving REST + websocket + static SvelteKit frontend in one process
- **database**: SQLite by default; PostgreSQL for multi-worker deployments
- **cache**: Redis (optional, required for multi-worker)
- **llm_access**: OpenAI-compatible HTTP API to providers (Ollama, OpenAI, Anthropic, etc.)
- **storage**: local filesystem uploads; S3-compatible storage supported
- **realtime**: websocket channel for chat streaming events
- `D01` Single-process FastAPI backend serving API, websocket and frontend assets
  - because: Self-hosted single-container deployment is the primary target; keeps operations simple for home and lab users
  - rejected: microservices split or kubernetes orchestration
  - accepted_loss: horizontal scaling needs Redis and PostgreSQL instead of being free
  - revisit_when: constraints change or multi-node deployments become a requirement
- `D02` Per-request permission checks against AccessGrant rows
  - because: NF02 requires grant evaluation on every request without leaking unreadable resources
  - rejected: role-only checks or cached ACL snapshots
  - accepted_loss: one extra lookup per protected resource
  - revisit_when: grant evaluation becomes a measured bottleneck
- `D03` History tables snapshot models, tools and functions on each write
  - because: NF03 requires every write to be reversible through history
  - rejected: full event-sourcing audit log
  - accepted_loss: duplicated snapshot storage
  - revisit_when: history retention policy changes
- `D04` Tools, functions and pipelines stored as admin-managed code rows with valves
  - because: Upstream treats them as first-class configurable resources editable from the UI
  - rejected: external plugin binaries only
  - accepted_loss: code stored in the database; mitigated by admin-only writes
  - revisit_when: sandboxing requirements tighten

## Data model
- **User**: id, name, email, role, profileImageUrl, oauth, status, lastActiveAt, updatedAt
  - userIds -> Group (many-to-many)
- **Group**: id, name, description, permissions, userIds, createdAt
  - userIds -> User (many-to-many)
- **AccessGrant**: id, resourceType, resourceId, principalType, principalId, permission
  - principalId -> User (many-to-one)
- **Chat**: id, userId, title, chat, shareId, shareMode, archived, pinned, folderId, tags, createdAt, updatedAt
  - userId -> User (many-to-one)
  - folderId -> Folder (many-to-one)
  - chatId -> ChatMessage (one-to-many)
  - shareId -> SharedChat (one-to-one)
- **ChatMessage**: id, chatId, parentId, role, content, status, timestamp
  - chatId -> Chat (many-to-one)
  - parentId -> ChatMessage (many-to-one)
- **SharedChat**: id, chatId, userId, shareMode, createdAt
  - chatId -> Chat (many-to-one)
  - userId -> User (many-to-one)
- **Folder**: id, userId, name, parentId
  - userId -> User (many-to-one)
  - parentId -> Folder (many-to-one)
- **File**: id, userId, name, filename, path, data, meta, collectionName, createdAt, updatedAt
  - userId -> User (many-to-one)
- **FileAccessGrant**: resourceType, resourceId, principalType, principalId, permission
  - principalId -> User (many-to-one)
- **Knowledge**: id, userId, name, description, data, fileIds, accessGrants, createdAt, updatedAt
  - userId -> User (many-to-one)
  - fileIds -> File (many-to-many)
  - fileIds -> KnowledgeFile (one-to-many)
  - parentId -> KnowledgeDirectory (one-to-many)
- **KnowledgeFile**: id, knowledgeId, fileId, name, status, createdAt
  - knowledgeId -> Knowledge (many-to-one)
  - fileId -> File (many-to-one)
- **KnowledgeDirectory**: id, knowledgeId, parentId, name
  - knowledgeId -> Knowledge (many-to-one)
  - parentId -> KnowledgeDirectory (many-to-one)
- **Model**: id, userId, name, baseModelId, params, meta, accessGrants, isActive, versionId, createdAt, updatedAt
  - userId -> User (many-to-one)
  - baseModelId -> Model (many-to-one)
  - versionId -> ModelHistory (many-to-one)
  - models -> ModelTag (many-to-many)
- **ModelHistory**: id, modelId, snapshot, userId, commitMessage, createdAt
  - modelId -> Model (many-to-one)
  - userId -> User (many-to-one)
- **ModelTag**: id, name, models
  - models -> Model (many-to-many)
- **Tool**: id, userId, name, type, content, meta, accessGrants, isActive, isGlobal, valves, createdAt, updatedAt
  - userId -> User (many-to-one)
- **Function**: id, userId, name, type, content, meta, isActive, isGlobal, valves, createdAt
  - userId -> User (many-to-one)
- **Pipeline**: id, userId, name, content, isActive, valves, createdAt
  - userId -> User (many-to-one)
- **ToolHistory**: id, toolId, snapshot, userId, commitMessage, createdAt
  - toolId -> Tool (many-to-one)
  - userId -> User (many-to-one)

## Contracts
- Contract `llm_completion` [http] OpenAI-compatible LLM provider -> models -> chats (MDL-R01, CHT-R01)
  - idempotency: provider-side request id; retries may duplicate completions
- Contract `rag_retrieval` [http] knowledge -> chats -> models (KNW-R01, CHT-R02)
  - idempotency: read-only retrieval; same query returns same chunks while knowledge is unchanged
- Contract `file_access` [http] files -> knowledge -> chats (FIL-R01, KNW-R05)
  - idempotency: file content addressed by id; re-reads are side-effect free
- Contract `chat_stream` [http] chats -> Web client (CHT-R04, CHT-R05)
  - idempotency: websocket stream; reconnect resumes from last message id

---
Gate status: OK
