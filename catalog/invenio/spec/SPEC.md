# Spec (generated; do not edit)

**Turn-key research data management repository where depositors publish versioned records with files, organize them into communities with roles and requests, and admins moderate access and content.**  (size L)

**Users:** depositor: Researcher who creates record drafts, uploads files and publishes versioned research outputs; community_owner: Owns a community, manages its membership, settings, record inclusion and incoming requests; community_member: Member of a community who submits records and participates under community rules; admin: Site administrator or superuser who moderates records and users, manages domains, roles and requests; guest_requester: Anonymous or logged-in visitor who asks for access to restricted records or communities

**Scope:** record draft and publish lifecycle with persistent identifiers, versions and embargo; record file attachments with init, upload, commit and restricted access; communities as record roots with owner, member and reader roles, visibility and subcommunities; typed requests (submission, inclusion, invitation, deletion, access, moderation) with status lifecycle; user accounts, email domain administration, profiles and notification preferences; admin moderation queues for record and user requests

**Out of scope:** search engine and indexing internals (Elasticsearch/OpenSearch); OAI-PMH, DOI registration and other protocol integrations detail; theme and UI rendering specifics; billing, payments and multi-tenant deployments; plugin/module packaging internals of the Invenio framework itself

## records (REC) - Records are the published unit of research output; they start as drafts, go through schema-validated publish, carry persistent identifiers and versions, and can be embargoed or deleted.
- **Record**: id, metadata, revision_id, created, updated, links, access
- **Draft**: id, metadata, files, created, updated
- **PersistentIdentifier**: pid_type, pid_value, record_id, status
- **RecordVersion**: version_id, record_id, metadata
- States Record: draft -> published -> embargoed -> deleted
- States PersistentIdentifier: active -> redirected -> deleted
- `REC-R01` Records are created as drafts through the records API; a draft is only visible to its creator until published.
- `REC-R02` Publishing a draft converts it into a published record and removes the draft; the draft endpoint then returns not-found.
- `REC-R03` Draft metadata is validated against the configured JSON schema before creation and again on publish.
- `REC-R04` Published records carry persistent identifiers (recid, DOI and configured schemes) resolvable through pidstore.
- `REC-R05` A persistent identifier can be redirected to another identifier; resolving a redirected PID returns a permanent redirect to the target.
- `REC-R06` Deleting a published record makes it unavailable with a gone response instead of leaking content.
- `REC-R07` New versions of a published record are created as drafts linked to the previous version and published through the same flow.
- `REC-R08` Records under embargo exist but restrict access until a scheduled task lifts the embargo at the configured date.
- `REC-R09` Only users holding update permission on a record can edit its draft or publish new versions.
- `REC-R10` Published records are indexed for search while drafts never appear in public search results.
- `REC-R11` Records can declare relations to other records (reviewed-by, supplement-to and similar link types).
- `REC-R12` Access to a record is decided by the access-control policy, which can restrict visibility to community members or named users.

**Stories:**
- `REC-UC01` [P1] Depositor creates and publishes a research record (REC-R01, REC-R02, REC-R03)
  - Given a valid metadata payload, when the depositor posts a draft and publishes it, then the draft disappears and the record is readable by its PID
- `REC-UC02` [P1] Visitor resolves a record identifier (REC-R04, REC-R05, REC-R10)
  - Given a published record, when a visitor fetches its PID, then the record metadata is returned
  - Given a redirected PID, when a visitor fetches it, then a permanent redirect points to the new identifier
- `REC-UC03` [P1] Depositor uploads a new version (REC-R07, REC-R09)
  - Given a published record, when the owner creates a version draft and publishes it, then the new version replaces it as latest
- `REC-UC04` [P2] Admin moderates a record deletion request (REC-R06)
  - Given an approved deletion, when the record is removed, then reading it returns gone instead of content
- `REC-UC05` [P2] Depositor schedules an embargoed release (REC-R08)
  - Given an embargo date in the future, when the date passes, then the scheduled task lifts restrictions automatically

## files (FIL) - Record files live in a draft-scoped bucket following an init, upload, commit workflow; published files inherit record access rules and integrity is verified by scheduled checksum tasks.
- **FileEntry**: key, size, checksum, bucket_id, status
- **FileInstance**: uri, checksum, last_check, created
- **FileBucket**: record_id, draft, files
- States FileEntry: initialized -> uploaded -> committed -> deleted
- States FileInstance: unchecked -> verified -> unhealthy
- `FIL-R01` Files attach to a record draft through a bucket; the workflow is initialize the file entry, upload its content, then commit it.
- `FIL-R02` Raw bucket endpoints are hidden; files are only reachable through record-scoped draft or published file endpoints.
- `FIL-R03` File entries created in a draft become part of the record on publish; uncommitted entries do not survive as attachments.
- `FIL-R04` File access can be restricted independently of record visibility; restricted files require an explicit permission check.
- `FIL-R05` A scheduled task periodically verifies file checksums; unhealthy or missing files are emailed to administrators in a daily integrity report.
- `FIL-R06` File deletion goes through the record files API and requires update permission on the owning record.
- `FIL-R07` Each stored file keeps metadata such as key, size and checksum for integrity and display purposes.
- `FIL-R08` Draft file endpoints and published file endpoints are distinct; draft files are only accessible while the draft exists.

**Stories:**
- `FIL-UC01` [P1] Depositor attaches a dataset to a draft (FIL-R01, FIL-R03)
  - Given a draft, when the depositor initializes a file key, uploads content and commits it, then the entry is listed under the draft files
- `FIL-UC02` [P1] Visitor downloads a published file (FIL-R02, FIL-R04)
  - Given a published record with a public file, when the visitor requests it through the record endpoint, then the content is served
  - Given a direct bucket URL, when anyone requests it, then it returns not-found
- `FIL-UC03` [P2] System detects corrupted storage (FIL-R05)
  - Given a file whose checksum no longer matches, when verification runs, then the file is flagged and admins receive a report
- `FIL-UC04` [P3] Depositor replaces a file before publishing (FIL-R06, FIL-R08)
  - Given a committed draft file, when the owner deletes it, then the entry is removed and the draft reflects the change

## communities (COM) - Communities are records flagged as community roots, identified by slug, with owner/member/reader roles, public or hidden visibility, open or closed submissions and optional subcommunities.
- **Community**: slug, name, description, visibility, type, metadata
- **CommunityMember**: community_id, user_id, role
- **CommunityPage**: slug, title, content
- **SubCommunity**: parent_id, slug
- States Community: draft -> published -> hidden -> deleted
- States CommunityMember: invited -> active -> removed
- `COM-R01` A community is itself a record flagged as a community root and addressed by a unique slug in URLs.
- `COM-R02` Community membership carries roles owner, member and reader; only owners manage settings and membership.
- `COM-R03` Community visibility is public or hidden; hidden communities are not listed on public pages.
- `COM-R04` Communities control whether new record submissions are open or closed; closed communities reject submissions.
- `COM-R05` Owners can include existing published records into the community through an inclusion request flow.
- `COM-R06` Subcommunities can be created under a community through a dedicated request type approved by the parent owner.
- `COM-R07` Community invitations are typed requests that add a user to the community with a given role.
- `COM-R08` Communities can define static pages and a theme; an enabled theme renders a custom landing page with recent uploads.
- `COM-R09` Community record listings support search with facets such as access status, resource type and language.
- `COM-R10` A community detail page shows only content the requesting identity is allowed to read; members see more than anonymous visitors.

**Stories:**
- `COM-UC01` [P1] Depositor creates a public community (COM-R01, COM-R03)
  - Given a depositor, when they create a community with public visibility, then it appears in community listings by slug
- `COM-UC02` [P1] Owner invites a member (COM-R02, COM-R07)
  - Given an owner and an invitation request, when the invitee accepts, then they become a member with the invited role
- `COM-UC03` [P1] Member submits a record to an open community (COM-R04, COM-R02)
  - Given an open community and a member, when they submit a record, then the submission enters the requests flow for review
- `COM-UC04` [P2] Owner includes an existing record (COM-R05)
  - Given a published record and an owner, when the owner requests inclusion, then the record becomes part of the community collection
- `COM-UC05` [P3] Visitor browses a themed community home (COM-R08, COM-R10)
  - Given a community with an enabled theme, when a visitor opens its home, then the themed page shows recent uploads

## requests (REQ) - Requests are typed workflow objects carrying a topic, creator, receiver and payload; they move through pending, accepted, rejected, cancelled or expired states across user, community and admin dashboards.
- **Request**: id, type, topic, creator, receiver, status, data, created, updated
- **RequestPayload**: comment, reason, message, consent
- **AccessToken**: request_id, token, expires_at
- States Request: pending -> accepted | rejected | cancelled | expired
- States AccessToken: issued -> used -> expired
- `REQ-R01` Requests are typed objects covering record submission, record deletion, record inclusion, community invitation, community membership, user access, user moderation and subcommunity creation.
- `REQ-R02` Each request binds a topic (the affected record or user), a creator, a receiver and a typed payload with comments or reasons.
- `REQ-R03` Requests transition through pending to accepted, rejected, cancelled or expired, recording the outcome.
- `REQ-R04` A scheduled task cancels requests that pass their expiration time.
- `REQ-R05` Users see their own requests in a personal dashboard; owners see community requests in a community dashboard; admins see moderation queues.
- `REQ-R06` Accepting a record submission request publishes the underlying draft so it becomes a record.
- `REQ-R07` Rejecting a request stores the reviewer's reason and notifies the creator.
- `REQ-R08` Guest access requests require explicit consent to share personal data in their payload before they can be approved.
- `REQ-R09` Access tokens issued for approved guest requests expire and are cleaned by a scheduled task.
- `REQ-R10` Every request type declares its own permission rules through the requests permission policy, including the guest-access extension.

**Stories:**
- `REQ-UC01` [P1] Depositor submits a draft for review (REQ-R01, REQ-R06)
  - Given a draft and a submission request, when an owner accepts it, then the draft is published as a record
- `REQ-UC02` [P1] Owner reviews pending community requests (REQ-R05, REQ-R07)
  - Given pending requests in a community, when the owner rejects one with a reason, then the creator sees the rejection
- `REQ-UC03` [P1] Visitor requests access to a restricted record (REQ-R08, REQ-R09)
  - Given a restricted record, when a visitor files an access request with consent, then an admin can approve it and issue an expiring token
- `REQ-UC04` [P2] System expires stale requests (REQ-R04)
  - Given a pending request past its deadline, when the expiry task runs, then the request becomes expired and parties are notified
- `REQ-UC05` [P2] Owner deletes a record via request (REQ-R01, REQ-R06)
  - Given an owner deletion request, when approved, then the record is removed and unavailable

## users (USR) - User accounts are managed by the accounts service with email confirmation and domain rules; profiles, roles and notification preferences customize each account.
- **User**: id, email, profile, is_active, confirmed_at
- **EmailDomain**: domain, status
- **UserProfile**: full_name, affiliation, orcid, links
- **NotificationPreference**: channel, event_type, enabled
- States User: pending_confirmation -> active -> suspended -> deleted
- `USR-R01` Registration creates an account that requires email confirmation before the user can sign in.
- `USR-R02` Administrators can allow or deny whole email domains, controlling which domains may register accounts.
- `USR-R03` Site roles such as admin and superuser are assigned through the access-control system and bypass per-record checks.
- `USR-R04` User profiles store personal and professional data such as full name, affiliation, ORCID and external links, editable by the owner.
- `USR-R05` Users control notification preferences per event type and channel to opt in or out of emails.
- `USR-R06` Deactivated or deleted accounts lose access while their historical contributions remain attributed.
- `USR-R07` API access uses tokens issued by the instance's OAuth2 server scoped to the user's permissions.

**Stories:**
- `USR-UC01` [P1] New user registers and confirms email (USR-R01)
  - Given a registration form, when the user submits it, then an unconfirmed account exists until the email link is used
- `USR-UC02` [P1] Admin restricts a spam email domain (USR-R02)
  - Given a denied domain, when someone tries to register with it, then registration is refused
- `USR-UC03` [P2] User edits own profile and notification preferences (USR-R04, USR-R05)
  - Given a logged-in user, when they update their profile and preferences, then only their own data changes
- `USR-UC04` [P3] Admin grants superuser role (USR-R03)
  - Given an admin, when they assign the superuser role, then the user bypasses record-level permission checks

## moderation (MOD) - Administrators moderate records and users through dedicated queues that expose typed requests with search, filters and status aggregations, restricted to privileged roles.
- **ModerationQueue**: type, hits, aggregations
- **ModerationRequest**: id, type, topic, status, payload
- **AuditLogEntry**: action, actor, target, timestamp, details
- States ModerationRequest: pending -> approved | rejected
- States AuditLogEntry: recorded -> retained
- `MOD-R01` The moderation API lists requests of moderation types such as record deletion and user access, supporting search, filters and status aggregations.
- `MOD-R02` Only superusers or admins can read the moderation endpoints; regular users receive forbidden.
- `MOD-R03` Approving a record deletion moderation request removes the record; rejecting it keeps the record intact.
- `MOD-R04` The user moderation queue lists user-moderation requests with facets on user and email domain for admin review.
- `MOD-R05` Administrators manage email domains, roles and user records through administration resources.
- `MOD-R06` Sensitive administrative actions are recorded in audit logs with actor, target and timestamp.

**Stories:**
- `MOD-UC01` [P1] Admin reviews pending record deletions (MOD-R01, MOD-R02, MOD-R03)
  - Given pending deletion requests, when an admin lists the moderation queue, then only moderation types appear with status aggregations
  - Given a non-admin user, when they call the endpoint, then access is forbidden
- `MOD-UC02` [P1] Admin handles a user moderation request (MOD-R04, MOD-R05)
  - Given user-moderation requests, when the admin filters by email domain, then matching requests are listed for action
- `MOD-UC03` [P2] Admin audits a sensitive action (MOD-R06)
  - Given an admin approving a deletion, when the action completes, then an audit log entry records actor, target and time

## Non-functional
- `NF01` Access to every record, file and request is checked through the access-control permission policy before data is served.
- `NF02` Draft content is never exposed through published-record endpoints or public search; unpublished data requires draft-scoped access.
- `NF03` Scheduled tasks handle time-based transitions: draft cleanup, request expiry, embargo lift and file checksum verification.
- `NF04` Administrative actions on records and users are written to audit logs for accountability.

## Assumptions (assumed, not confirmed)
- `A01` The assigned repo inventiosoftware/invenio is a meta-package stub; the spec was extracted from inventio-app-rdm (the InvenioRDM product) and its module packages at the recorded commits.
- `A02` Coverage is partial: core RDM domains only; search internals, OAI-PMH and theme rendering are excluded.
- `A03` Request status names (pending, accepted, rejected, cancelled, expired) follow the inventio-requests convention; exact transition guards live in the module packages.

## Constraints
- **team**: na: catalog spec; upstream maintained by CERN and the Invenio open-source community
- **deadline**: na: catalog spec extracted from upstream, not a delivery project
- **budget_monthly**: na: open-source self-hosted; only infrastructure costs apply
- **infra_allowed**: ['single-host Docker deployment of InvenioRDM', 'PostgreSQL or MySQL relational database', 'Redis or RabbitMQ broker for Celery workers', 'Elasticsearch or OpenSearch for record search']
- **infra_forbidden**: ['Kafka', 'sharded multi-region deployment assumptions (one instance serves one repository)']

## Technical plan
- **backend**: Python Flask monolith composed of Invenio modules (invenio-app-rdm) with SQLAlchemy models
- **database**: PostgreSQL or MySQL via SQLAlchemy; JSON schemas validate record metadata
- **search**: Elasticsearch or OpenSearch index populated asynchronously for published records
- **queue**: Celery workers on Redis or RabbitMQ for indexing, files and scheduled tasks
- **files**: invenio-files object/multipart storage backends for record files
- **frontend**: Jinja templates with Vue 3 components; REST APIs via invenio-rest/Flask-RESTful
- `D01` Compose the product as a modular Flask monolith of Invenio extension modules
  - because: records, files, communities, requests, users and moderation share one access policy and database; upstream ships invenio-app-rdm as a module composition
  - rejected: splitting domains into separate services
  - accepted_loss: tight module coupling and one release cycle
  - revisit_when: constraints require independent scaling of search or file workloads
- `D02` Model content as drafts that publish into versioned records with persistent identifiers
  - because: REC-R01 to REC-R12 require a draft/publish lifecycle, PID resolution and embargo semantics
  - rejected: editing published records in place
  - accepted_loss: publish is a separate step and drafts must be cleaned up
  - revisit_when: draft retention or versioning rules change
- `D03` Decide all access through the invenio-access permission policy
  - because: NF01/NF02 require one check point for records, files and requests, including community-scoped visibility
  - rejected: per-endpoint ad-hoc permission checks
  - accepted_loss: every endpoint must declare actions and policies
  - revisit_when: fine-grained per-field permissions become necessary
- `D04` Index published records asynchronously via Celery while drafts never enter the index
  - because: REC-R10/NF02 forbid draft leakage; async indexing keeps publish fast
  - rejected: synchronous indexing inside the publish request
  - accepted_loss: a short window where a published record is not yet searchable
  - revisit_when: search freshness requirements demand synchronous indexing
- `D05` Validate all record metadata against configurable JSON schemas on create and publish
  - because: REC-R03 needs schema enforcement before data is accepted or published
  - rejected: free-form metadata without validation
  - accepted_loss: schema maintenance per community
  - revisit_when: communities need per-community schema overrides beyond configuration

## Data model
- **Record**: id, metadata, revision_id, created, updated, links, access
  - revision_id -> RecordVersion (many-to-one)
  - record_id -> PersistentIdentifier (one-to-many)
  - record_id -> RecordVersion (one-to-many)
  - record_id -> FileBucket (one-to-many)
- **Draft**: id, metadata, files, created, updated
- **RecordVersion**: version_id, record_id, metadata
  - record_id -> Record (many-to-one)
- **PersistentIdentifier**: pid_type, pid_value, record_id, status
  - record_id -> Record (many-to-one)
- **FileBucket**: record_id, draft, files
  - record_id -> Record (many-to-one)
  - bucket_id -> FileEntry (one-to-many)
- **FileEntry**: key, size, checksum, bucket_id, status
  - bucket_id -> FileBucket (many-to-one)
  - checksum -> FileInstance (many-to-one)
- **FileInstance**: uri, checksum, last_check, created
  - checksum -> FileEntry (one-to-many)
- **Community**: slug, name, description, visibility, type, metadata
  - community_id -> CommunityMember (one-to-many)
  - parent_id -> SubCommunity (one-to-many)
- **CommunityMember**: community_id, user_id, role
  - community_id -> Community (many-to-one)
  - user_id -> User (many-to-one)
- **CommunityPage**: slug, title, content
- **SubCommunity**: parent_id, slug
  - parent_id -> Community (many-to-one)
- **Request**: id, type, topic, creator, receiver, status, data, created, updated
  - request_id -> AccessToken (one-to-many)
  - id -> RequestPayload (one-to-one)
- **RequestPayload**: comment, reason, message, consent
- **AccessToken**: request_id, token, expires_at
  - request_id -> Request (many-to-one)
- **ModerationQueue**: type, hits, aggregations
- **ModerationRequest**: id, type, topic, status, payload
  - id -> Request (one-to-one)
- **AuditLogEntry**: action, actor, target, timestamp, details
- **User**: id, email, profile, is_active, confirmed_at
  - user_id -> UserProfile (one-to-one)
  - user_id -> NotificationPreference (one-to-many)
  - user_id -> CommunityMember (one-to-many)
- **EmailDomain**: domain, status
- **UserProfile**: full_name, affiliation, orcid, links
  - user_id -> User (one-to-one)
- **NotificationPreference**: channel, event_type, enabled
  - user_id -> User (many-to-one)

## Contracts
- Contract `records_rest_api` [http] records -> api_clients (REC-R01, REC-R02, REC-R03, REC-R09)
  - idempotency: draft creation and publish are idempotent per record revision; PIDs resolve stably (REC-R04, REC-R05)
- Contract `search_indexing` [queue] records -> search_engine (REC-R10)
  - idempotency: index operations are keyed by record revision and safe to replay
  - on_failure: failed index operations retry via Celery; the database remains the source of truth (REC-R10)
- Contract `files_api` [http] files -> api_clients (FIL-R01, FIL-R02, FIL-R04, FIL-R08)
  - idempotency: init-upload-commit flow makes retried uploads converge to one file entry (FIL-R01)
- Contract `requests_flow` [http] requests -> api_clients (REQ-R01, REQ-R02, REQ-R03, REQ-R06, REQ-R07)
  - idempotency: request status transitions are guarded; duplicate accepts are rejected (REQ-R03)
- Contract `community_request_flow` [http] requests -> communities (COM-R05, COM-R06, COM-R07, REQ-R06, REQ-R07)
  - idempotency: inclusion, invitation and subcommunity requests are typed and single-outcome (COM-R05, COM-R06, COM-R07)
- Contract `scheduled_request_cleanup` [job] requests -> requests (REQ-R04, REQ-R09)
  - idempotency: expiry and token cleanup are idempotent sweeps over status and expires_at
  - on_failure: failed sweeps rerun on the next schedule; expired items stay until processed
- Contract `scheduled_file_checks` [job] files -> files (FIL-R05)
  - idempotency: checksum verification recomputes and compares; reruns are read-only until repair
  - on_failure: unhealthy files are reported to admins in a daily digest; no automatic deletion (FIL-R05)
- Contract `record_embargo_lift` [job] records -> records (REC-R08)
  - idempotency: embargo lift is a one-way status transition guarded by the configured date (REC-R08)
  - on_failure: embargoed records stay restricted until the scheduled task succeeds; reruns are idempotent
- Contract `oauth_token_issuer` [http] users -> api_clients (USR-R07)
  - idempotency: tokens are issued per user session and scoped to user permissions (USR-R07)

---
Gate status: OK
