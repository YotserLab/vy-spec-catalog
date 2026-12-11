# Spec (generated; do not edit)

**Crowdsourcing and information-collection platform where deployments collect posts via surveys, SMS, Twitter, email and other data sources, then publish, categorize and map them through a REST API.**  (size L)

**Users:** admin: Deployment administrator with the admin role who manages posts, surveys, users and settings; moderator: User whose role grants Manage Posts or other permissions to curate content; contributor: Registered user who can create posts where surveys allow it and edit their own posts; viewer: Unauthenticated or low-privilege visitor who can read published content; reporter: External contact (SMS sender, tweeter, emailer) whose inbound message may become a post

**Scope:** posts: statuses, typed post values, translations, locks, author/time/location hiding, published_to role visibility and parent-child relations; surveys (forms): stages/tasks with typed fields, approval workflow, creation permissions per role, privacy flags and languages; ingestion: inbound messages from SMS, Twitter, IVR and email data sources with statuses, deduplication and contact linkage; access control: users, roles, role-permission grants, API keys and authorizer privilege checks per entity; multisite deployments: site-per-subdomain routing, deployment lifecycle statuses, per-deployment databases and maintenance mode; organization: categories tree, sets/saved searches, layers, media uploads, webhooks, notifications and exports

**Out of scope:** frontend client application (platform-client) screen behavior; payment/billing and deployment provisioning internals beyond site status rules; GIS rendering and map tile generation details; legacy V2/V3 module internals beyond what V5 depends on; translation management UI workflows

## posts (PST) - Posts - the core content entity with typed values, statuses, locks, translations, privacy flags and role-based visibility.
- **Post**: id, parent_id, form_id, status, user_id, type, title, slug, content, author_email, author_realname, contact_id, published_to, locale, post_date, hide_author, hide_time, hide_location
- **PostValue**: id, post_id, form_attribute_id, value
- **PostLock**: id, post_id, user_id, expires
- States Post: draft -> published | archived -> published | archived
- `PST-R01` Post statuses are draft, published and archived; transitions between different statuses are unrestricted at the model level.
- `PST-R02` A post requires a type and title (max 150 chars matching a regex) and, when created via API, references an existing survey via form_id.
- `PST-R03` Post content is stored as typed values per form attribute (varchar, text, int, decimal, datetime, geometry, point, markdown, media, relation, tag, phone); invalid values abort creation inside a transaction.
- `PST-R04` When the linked survey does not require approval, a new post is auto-published on creation if it can be published.
- `PST-R05` Publishing via a status transition is blocked while required survey tasks are incomplete for the post.
- `PST-R06` Only admins or users with Manage Posts permission may change a post's status or ownership; regular users can never change status through the API.
- `PST-R07` Non-admin users can only create posts for themselves or anonymously; they cannot create posts attributed to another user.
- `PST-R08` A published post is readable by users whose role is in published_to; an empty published_to means public to all roles.
- `PST-R09` Author, exact time and location visibility are controlled per survey hide flags; users with Manage Posts always see them, others see them only when the corresponding flag is not hidden (unstructured posts default to hidden).
- `PST-R10` A post can be locked by a user with an expiry; other users are blocked from editing while an unexpired lock exists, and the lock owner is exempt.
- `PST-R11` Posts support parent-child relations and translations keyed by language with a base language.
- `PST-R12` Comments can be attached to posts as a related collection.
- `PST-R13` Bulk operations (patch status, delete) validate per-item ids as existing and distinct posts.

**Stories:**
- `PST-UC01` [P1] Contributor submits a report through a survey (PST-R02, PST-R03, PST-R04, PST-R07)
  - Given a survey with require_approval disabled, when a user submits a valid post, then it is created and auto-published
  - Given a survey requiring approval, when a user submits, then the post stays in draft until a moderator publishes it
  - Given a post with an invalid field value, when submitted, then creation fails and no partial post is stored
- `PST-UC02` [P1] Moderator curates posts (PST-R01, PST-R05, PST-R06, PST-R08)
  - Given a draft post, when a moderator with Manage Posts sets it published, then it becomes visible to the roles in published_to
  - Given a regular contributor, when they try to change status, then the request is denied
- `PST-UC03` [P2] Two editors avoid clobbering each other (PST-R10)
  - Given user A holds an unexpired lock on a post, when user B tries to edit, then the edit is rejected with a locked error naming the owner
  - Given the lock expired, when user B edits, then the edit proceeds

## surveys (SRV) - Surveys (forms) - structured data collection templates made of ordered stages/tasks with typed fields, creation permissions and privacy flags.
- **Survey**: id, parent_id, name, description, type, disabled, require_approval, everyone_can_create, color, hide_author, hide_time, hide_location, targeted_survey, base_language
- **Stage**: id, form_id, label, priority, icon, required, type, show_when_published, task_is_internal_only
- **Attribute**: id, form_stage_id, key, label, input, type, required, default, options, cardinality, config, response_private
- **SurveyRole**: id, form_id, role_id
- `SRV-R01` A survey has a type (default report), name, optional description, color and a base language for translations; disabled surveys cannot be used.
- `SRV-R02` Surveys are organized as ordered stages (tasks) identified by priority, each with a label, optional icon, type, required flag, visibility flag (show_when_published) and internal-only flag (task_is_internal_only).
- `SRV-R03` Each stage owns typed attributes (fields) with key, label, input kind, type, required flag, default, options, cardinality and per-field config; tag-type attributes cannot be marked private.
- `SRV-R04` When require_approval is false, posts submitted to the survey auto-publish; the default is require_approval true.
- `SRV-R05` When everyone_can_create is false, only roles linked via SurveyRole may create posts for the survey; the default is everyone_can_create true.
- `SRV-R06` hide_author, hide_time and hide_location control whether post metadata is shown publicly; only users with Manage Posts bypass them.
- `SRV-R07` response_private on an attribute marks individual field responses as private to privileged viewers.
- `SRV-R08` Surveys support translations per entity and enabled languages derived from translation records.
- `SRV-R09` targeted_survey marks surveys intended for specific targeting rather than general publication.
- `SRV-R10` Surveys can nest via parent_id for grouped or derived forms.
- `SRV-R11` Survey statistics aggregate post counts and state for reporting.

**Stories:**
- `SRV-UC01` [P1] Admin designs a survey with stages and fields (SRV-R02, SRV-R03)
  - Given a new survey, when an admin adds an ordered stage with typed attributes, then posts can collect values per attribute
  - Given a field marked required, when a post omits its value, then submission validation fails
- `SRV-UC02` [P1] Admin restricts who can submit to a survey (SRV-R05, SRV-R04)
  - Given everyone_can_create false and a linked role, when a user of another role submits, then creation is denied; a linked-role user succeeds
  - Given require_approval false, when a permitted user submits, then the post is published immediately
- `SRV-UC03` [P2] Survey hides author identity publicly (SRV-R06, SRV-R07)
  - Given hide_author true, when a visitor views a post, then author fields are scrubbed; a moderator still sees them

## ingestion (ING) - Inbound data sources - messages arriving via SMS, Twitter, IVR and email are stored, deduplicated, linked to contacts and turned into posts.
- **Message**: id, parent_id, contact_id, post_id, data_source, data_source_message_id, title, message, datetime, type, status, user_id, direction, additional_data, notification_post_id
- **Contact**: id, contact_type, contact_value
- **DataSource**: id, name, service, enabled
- States Message: pending -> sent | received | expired | cancelled | failed | archived
- `ING-R01` Message types are sms, twitter, ivr and email; direction distinguishes inbound from outbound traffic.
- `ING-R02` Messages carry a data_source identifier and a data_source_message_id used for provider-side deduplication and post linkage.
- `ING-R03` Inbound polling fetches messages per enabled data source, optionally limited per run; sources can also receive pushed callbacks.
- `ING-R04` A message links to a Contact (sender identity) and, once processed, to a Post; the post records the originating message.
- `ING-R05` Message statuses follow pending, sent, received, expired, cancelled, failed, unknown and archived, with pending as the default.
- `ING-R06` Outgoing messages are sent through outgoing-capable data sources and track delivery status back onto the message.
- `ING-R07` Inbound field mapping normalizes provider payloads into the common message structure (title, body, datetime, contact, type).
- `ING-R08` Messages can carry additional_data payloads and a parent_id for threading replies.
- `ING-R09` A notification_post_id links a message to a post created for notification purposes.
- `ING-R10` Data sources are registered per deployment and can be enabled or disabled; only enabled sources are polled by default.

**Stories:**
- `ING-UC01` [P1] SMS report arrives and becomes a post (ING-R01, ING-R03, ING-R04, ING-R07)
  - Given an enabled SMS source, when the poller fetches new messages, then each is stored with type sms, linked to a contact and used to create or update a post
  - Given a disabled source, when polling runs without explicit selection, then it is skipped
- `ING-UC02` [P1] Outbound reply tracks delivery (ING-R05, ING-R06)
  - Given an outbound message queued as pending, when the provider confirms sending, then the message status becomes sent; on failure it becomes failed
- `ING-UC03` [P2] Duplicate provider message is handled (ING-R02, ING-R08)
  - Given the same data_source_message_id arrives twice, when stored, then deduplication prevents a duplicate post

## access (ACC) - Access control - users, roles, permission grants, API keys and the authorizer that decides privileges per entity and deployment.
- **User**: id, email, realname, role, password
- **Role**: id, name, description
- **RolePermission**: id, role_id, permission_id
- **Apikey**: id, api_key, client_id, client_secret
- `ACC-R01` Named permissions include Manage Posts, Manage Collections and Saved Searches, Manage Settings, Manage Users, Edit their own posts, Delete Posts and Delete Their Own Posts, plus bulk import/export permissions.
- `ACC-R02` Roles bundle permissions via role-permission grants; users belong to a role and effective permissions are the union of granted permissions.
- `ACC-R03` Users with Manage Posts can read, update, change status and delete any post and see private field values, unpublished posts and author/time/location data.
- `ACC-R04` A user with the admin role is allowed every privilege on every entity.
- `ACC-R05` Non-admin users cannot create posts attributed to another user; anonymous creation is only allowed for ownerless posts.
- `ACC-R06` Post creation or editing is denied when the target survey restricts creation to specific roles and the user's role is not linked.
- `ACC-R07` Only admins or Manage Posts holders can change post status or ownership; owners with Edit/Delete Their Own Posts permissions can update, lock or delete their own posts.
- `ACC-R08` Owners can always read their own posts regardless of publication state.
- `ACC-R09` A private deployment (feature flag plus site config) restricts all access to logged-in users only.
- `ACC-R10` Parent posts act as an access ceiling - if the parent denies a privilege, the child is denied even when publicly visible.
- `ACC-R11` API access uses OAuth-style client credentials issued as apikey records with api_key, client_id and client_secret per deployment.
- `ACC-R12` Password reset tokens are stored per user for account recovery.

**Stories:**
- `ACC-UC01` [P1] Moderator curates content via role permissions (ACC-R02, ACC-R03, ACC-R07)
  - Given a role granted Manage Posts, when a member updates any post status, then the change is allowed
  - Given a contributor without Manage Posts, when they try to delete another user's post, then it is denied
- `ACC-UC02` [P1] Deployment goes private (ACC-R09)
  - Given a deployment configured private with the feature enabled, when an anonymous visitor requests posts, then access is denied until they authenticate
- `ACC-UC03` [P2] API client authenticates (ACC-R11)
  - Given issued client credentials, when a client requests the API with them, then requests are scoped to that deployment's permissions

## deployments (DEP) - Multisite deployments - each customer deployment lives on its own subdomain with a dedicated database, lifecycle status and maintenance handling.
- **Site**: id, subdomain, domain, tier, status, deployed_date, expiration_date, extension_date, db_host, db_name, db_username
- States Site: pending -> deploying | migrating -> deployed | maintenance | suspended
- `DEP-R01` Each deployment is identified by subdomain plus domain; the request host is resolved to a site via subdomain/domain matching with a default site fallback.
- `DEP-R02` A site has a normalized status - pending for pre-deploy states like deploying or migrating without deployed_date, maintenance for post-deploy migrating, importing or maintenance, or its raw status otherwise.
- `DEP-R03` Each deployment uses its own database connection named deployment-<id>; the database is considered ready only when its schema contains the users table.
- `DEP-R04` Client and CDN URLs are derived from the subdomain and configured client domain, so each deployment gets isolated front-end and asset hosts.
- `DEP-R05` Demo or trial deployments carry expiration and extension dates checked by middleware that can block expired sites.
- `DEP-R06` A maintenance-mode middleware can take a deployment offline for visitors.
- `DEP-R07` Site email falls back to a multisite-level email when configured, otherwise the deployment's own email is used.
- `DEP-R08` Site records store tier information and database credentials used to build the per-deployment connection.

**Stories:**
- `DEP-UC01` [P1] Visitor reaches the right deployment by hostname (DEP-R01, DEP-R04)
  - Given a request to acme.platform.example, when routed, then the acme deployment site and its database are selected
  - Given an unknown host, when no site matches, then the default site serves the request
- `DEP-UC02` [P1] Deployment under maintenance (DEP-R02, DEP-R06)
  - Given a site in maintenance status, when a visitor requests it, then maintenance handling applies instead of normal content
  - Given a deployment still migrating before first deploy, when checked, then its normalized status is pending
- `DEP-UC03` [P2] Demo deployment expires (DEP-R05)
  - Given a demo deployment past its expiration date, when middleware runs, then the site is blocked or flagged for extension

## organization (ORG) - Organization resources - category trees, sets/saved searches, layers, media uploads, webhooks, notifications and data exports.
- **Category**: id, parent_id, name, slug
- **Set**: id, user_id, name, description, filter, view, view_options, role, search, featured
- **Layer**: id, name
- **Media**: id, user_id, mime, caption, o_filename, o_size, o_width, o_height
- **Webhook**: id, url, events, shared_secret
- **WebhookJob**: id, webhook_id, payload, status
- **ExportJob**: id, user_id, entity_type, filters, status, url, url_expiration, total_rows
- **Notification**: id, user_id, set_id
- States ExportJob: queued -> processing -> completed | failed
- States WebhookJob: pending -> sent | failed
- `ORG-R01` Categories form a tree via parent_id and carry a unique slug plus translations; posts are tagged to categories through a pivot.
- `ORG-R02` Sets (saved searches/collections) store a user owner, name, description, filter criteria, view options, target role, featured flag and search metadata; posts can be added to or removed from sets.
- `ORG-R03` Layers group map visualizations and are managed per deployment.
- `ORG-R04` Media uploads require a MIME value, an original filename, a positive size within a configured byte maximum, and optional numeric width/height; captions must match a restricted character pattern.
- `ORG-R05` Webhooks subscribe a URL to selected events with a shared secret used to sign outbound payloads; each delivery is recorded as a WebhookJob.
- `ORG-R06` WebhookJob deliveries track a status so retries and failures are visible.
- `ORG-R07` Notifications link a user to a set so subscribers are alerted about new matching content.
- `ORG-R08` Exports run as ExportJobs recording entity type, fields, filters, status, result URL with expiration, row and batch totals, and optional HXL metadata.
- `ORG-R09` Export results can be sent to the browser or pushed to HDX, and can include HXL heading rows for humanitarian data exchange.
- `ORG-R10` Comments can be attached to posts as user-generated annotations.

**Stories:**
- `ORG-UC01` [P1] Admin organizes posts into categories and sets (ORG-R01, ORG-R02)
  - Given a category tree, when posts are tagged, then they appear under the matching categories publicly
  - Given a saved search set, when a post matches its filter, then it can be collected into the set
- `ORG-UC02` [P1] External system receives post events (ORG-R05, ORG-R06)
  - Given a webhook subscribed to post events, when a post is created, then a signed payload job is queued and its delivery status tracked
- `ORG-UC03` [P2] User exports matching posts (ORG-R08, ORG-R09)
  - Given filters and fields, when an export job runs, then a time-limited URL serves the result file, optionally with HXL metadata

## Non-functional
- `NF01` Each multisite deployment has its own database; the platform routes by request host to the matching site configuration.
- `NF02` Post content is stored as typed values (varchar, text, int, decimal, datetime, geometry, point, markdown, media, relation, tag, phone) validated per field rules.
- `NF03` Post and survey translatable fields are stored as translation records keyed by language with a base language per entity.
- `NF04` API responses are JSON:API-style resources with sparse fieldsets and includes; bulk operations validate per-item rules.
- `NF05` Media uploads are restricted by MIME presence, positive size within a configured byte maximum and optional caption format.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream ushahidi/platform at commit 908f242de8759faed6341c05ba8031293653008a on branch develop, focusing on the V5 module API.
- `A02` V2/V3 modules are legacy compatibility layers; only behaviors consumed by V5 are described.
- `A03` Data source provider credentials and polling schedules are deployment configuration outside the business rules.

## Constraints
- **team**: na: upstream is maintained by Ushahidi; the catalog team maintains this spec
- **deadline**: na: ongoing catalog curation with no fixed deadline
- **budget_monthly**: na: self-hosted PHP/Laravel stack with per-deployment databases, no paid services required
- **infra_allowed**: ['PHP 7.4-8.x runtime with Laravel 8 and queue workers', 'MySQL/MariaDB database per multisite deployment (docker-compose ships mariadb:10.11)', 'cron or scheduler for data-source polling and webhook/export jobs', 'nginx or Apache web server with per-subdomain vhost routing', 'object storage or local disk for media uploads']
- **infra_forbidden**: ['single shared database for all multisite deployments', 'managed SaaS control plane as a requirement', 'mandatory external message broker']

## Technical plan
- **language**: PHP >=7.4 <8 with Laravel 8 framework
- **architecture**: modular monolith; business code under src/Ushahidi/Modules/V5 with CQRS-style command/query handlers
- **api**: REST JSON:API-style endpoints with sparse fieldsets and bulk operations
- **database**: MySQL/MariaDB, one database per multisite deployment resolved by request host
- **jobs**: Laravel scheduler/queue for data-source polling, webhook delivery and export jobs
- **frontend**: separate platform-client SPA (out of scope)
- `D01` Database-per-deployment multisite instead of row-level tenant columns
  - because: NF01 gives each deployment full data isolation; DEP-R03 resolves the deployment-<id> connection from the request host
  - rejected: Shared database with site_id columns on every table
  - accepted_loss: N databases to migrate and back up for N deployments
  - revisit_when: Deployment counts grow beyond what per-site databases can be operated
- `D02` CQRS-style command/query handlers inside a modular monolith for the V5 API
  - because: The V5 modules separate write commands from read queries, matching the JSON:API resource model of NF04
  - rejected: Anemic CRUD controllers over Eloquent models for everything
  - accepted_loss: Two handler paths per resource to keep consistent
  - revisit_when: Module boundaries need independent deployable services
- `D03` Inbound channels converge on a single messages table deduplicated by data_source_message_id
  - because: ING-R02/ING-R07 let SMS, Twitter, IVR and email providers share one ingestion pipeline
  - rejected: Per-channel tables or per-channel post creation paths
  - accepted_loss: Provider quirks must be normalized into the common message structure
  - revisit_when: A channel needs semantics the common structure cannot express
- `D04` Surveys (forms) as stage/attribute templates driving post validation and auto-publish
  - because: SRV rules plus PST-R04 make approval workflow and field typing data-driven rather than code-driven
  - rejected: Hard-coded post types per use case
  - accepted_loss: Complex surveys need careful stage/attribute modeling
  - revisit_when: Survey expressiveness demands a schema registry

## Data model
- **User**: id: integer pk, email: string unique, realname: string, role: fk Role, password: hashed
  - role -> Role (many-to-one)
  - user_id -> Post (one-to-many)
  - user_id -> PostLock (one-to-many)
  - user_id -> Set (one-to-many)
  - user_id -> Media (one-to-many)
  - user_id -> ExportJob (one-to-many)
  - user_id -> Notification (one-to-many)
- **Role**: id: integer pk, name: string, description: string
  - role -> User (one-to-many)
  - role_id -> RolePermission (one-to-many)
  - role_id -> SurveyRole (one-to-many)
- **RolePermission**: id: integer pk, role_id: fk Role, permission_id: fk Permission
  - role_id -> Role (many-to-one)
- **Apikey**: id: integer pk, api_key: string, client_id: string, client_secret: string hashed
- **Site**: id: integer pk, subdomain: string, domain: string, tier: string, status: enum, deployed_date: date, expiration_date: date, extension_date: date, db_host: string, db_name: string, db_username: string
- **Message**: id: integer pk, parent_id: fk Message, contact_id: fk Contact, post_id: fk Post, data_source: fk DataSource, data_source_message_id: string, title: string, message: text, datetime: timestamp, type: enum sms|twitter|ivr|email, status: enum, user_id: fk User, direction: enum inbound|outbound, additional_data: json, notification_post_id: fk Post
  - parent_id -> Message (many-to-one)
  - contact_id -> Contact (many-to-one)
  - post_id -> Post (many-to-one)
  - data_source -> DataSource (many-to-one)
  - user_id -> User (many-to-one)
- **Contact**: id: integer pk, contact_type: enum, contact_value: string
  - contact_id -> Message (one-to-many)
  - contact_id -> Post (one-to-many)
- **DataSource**: id: integer pk, name: string, service: enum, enabled: boolean
  - data_source -> Message (one-to-many)
- **Category**: id: integer pk, parent_id: fk Category, name: string, slug: string unique
  - parent_id -> Category (many-to-one)
  - parent_id -> Category (one-to-many)
- **Set**: id: integer pk, user_id: fk User, name: string, description: string, filter: json, view: string, view_options: json, role: fk Role, search: string, featured: boolean
  - user_id -> User (many-to-one)
  - role -> Role (many-to-one)
  - set_id -> Notification (one-to-many)
- **Layer**: id: integer pk, name: string
- **Media**: id: integer pk, user_id: fk User, mime: string, caption: string, o_filename: string, o_size: integer, o_width: integer, o_height: integer
  - user_id -> User (many-to-one)
- **Webhook**: id: integer pk, url: string, events: list, shared_secret: string
  - webhook_id -> WebhookJob (one-to-many)
- **WebhookJob**: id: integer pk, webhook_id: fk Webhook, payload: json, status: enum
  - webhook_id -> Webhook (many-to-one)
- **ExportJob**: id: integer pk, user_id: fk User, entity_type: string, filters: json, status: enum, url: string, url_expiration: timestamp, total_rows: integer, total_batches: integer
  - user_id -> User (many-to-one)
- **Notification**: id: integer pk, user_id: fk User, set_id: fk Set
  - user_id -> User (many-to-one)
  - set_id -> Set (many-to-one)
- **Post**: id: integer pk, parent_id: fk Post, form_id: fk Survey, status: enum draft|published|archived, user_id: fk User, type: string, title: string, slug: string, content: text, author_email: string, author_realname: string, contact_id: fk Contact, published_to: list roles, locale: string, post_date: timestamp, hide_author: boolean, hide_time: boolean, hide_location: boolean
  - parent_id -> Post (many-to-one)
  - form_id -> Survey (many-to-one)
  - user_id -> User (many-to-one)
  - contact_id -> Contact (many-to-one)
  - post_id -> PostValue (one-to-many)
  - post_id -> PostLock (one-to-many)
  - post_id -> Message (one-to-many)
- **PostValue**: id: integer pk, post_id: fk Post, form_attribute_id: fk Attribute, value: typed
  - post_id -> Post (many-to-one)
  - form_attribute_id -> Attribute (many-to-one)
- **PostLock**: id: integer pk, post_id: fk Post, user_id: fk User, expires: timestamp
  - post_id -> Post (many-to-one)
  - user_id -> User (many-to-one)
- **Survey**: id: integer pk, parent_id: fk Survey, name: string, description: string, type: enum, disabled: boolean, require_approval: boolean, everyone_can_create: boolean, color: string, hide_author: boolean, hide_time: boolean, hide_location: boolean, targeted_survey: boolean, base_language: string
  - parent_id -> Survey (many-to-one)
  - form_id -> Stage (one-to-many)
  - form_id -> SurveyRole (one-to-many)
  - form_id -> Post (one-to-many)
- **Stage**: id: integer pk, form_id: fk Survey, label: string, priority: integer, icon: string, required: boolean, type: enum, show_when_published: boolean, task_is_internal_only: boolean
  - form_id -> Survey (many-to-one)
  - form_stage_id -> Attribute (one-to-many)
- **Attribute**: id: integer pk, form_stage_id: fk Stage, key: string, label: string, input: string, type: enum, required: boolean, default: string, options: json, cardinality: enum, config: json, response_private: boolean
  - form_stage_id -> Stage (many-to-one)
  - form_attribute_id -> PostValue (one-to-many)
- **SurveyRole**: id: integer pk, form_id: fk Survey, role_id: fk Role
  - form_id -> Survey (many-to-one)
  - role_id -> Role (many-to-one)

## Contracts
- Contract `site_routing` [http] site_visitors -> deployments (DEP-R01, DEP-R03, DEP-R05)
  - idempotency: host-based site resolution is read-only; the default site fallback is deterministic per DEP-R01
- Contract `inbound_message_polling` [job] data_source_providers -> ingestion (ING-R02, ING-R03, ING-R05, ING-R07, ING-R10)
  - idempotency: data_source_message_id deduplicates provider retries (ING-R02); polling is per enabled source (ING-R10)
  - on_failure: failed provider fetch leaves the source enabled for the next poll; per-message status tracks failures (ING-R05)
- Contract `inbound_message_callback` [http] data_source_providers -> ingestion (ING-R03, ING-R07)
  - idempotency: callback payloads deduplicated by data_source_message_id (ING-R02)
- Contract `outbound_message_delivery` [job] ingestion -> messaging_providers (ING-R05, ING-R06)
  - idempotency: delivery status is tracked back onto the message (ING-R06)
  - on_failure: failed sends keep message status failed/unknown for retry or manual resend (ING-R05, ING-R06)
- Contract `webhook_delivery` [job] organization -> webhook_endpoints (ORG-R05, ORG-R06)
  - idempotency: each delivery is a WebhookJob row with its own status, so retries are per-job (ORG-R05, ORG-R06)
  - on_failure: failed deliveries stay visible as WebhookJob status for operator retry (ORG-R06)
- Contract `export_job` [job] organization -> hdx -> browser_downloads (ORG-R08, ORG-R09)
  - idempotency: export jobs are recorded rows; rerunning creates a new job rather than mutating results (ORG-R08)
  - on_failure: job status field exposes failure; result URL carries an expiration (ORG-R08)
- Contract `posts_api` [http] api_clients -> posts (PST-R02, PST-R03, PST-R04, PST-R06, PST-R08)
  - idempotency: post creation is transactional per PST-R03; status transitions are guarded by PST-R05/PST-R06
- Contract `access_api` [http] api_clients -> access (ACC-R02, ACC-R04, ACC-R07, ACC-R09)
  - idempotency: read-only permission evaluation; API keys authenticate per ACC rules

---
Gate status: OK
