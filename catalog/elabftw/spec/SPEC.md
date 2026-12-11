# Spec (generated; do not edit)

**eLabFTW is an open-source electronic lab notebook where research teams manage experiments, inventory items, chemical compounds and equipment bookings with fine-grained permissions.**  (size L)

**Users:** sysadmin: Instance superuser who manages configuration, users, teams and system-wide settings; admin: Team administrator who manages team members, entities and team settings; user: Validated team member who creates and edits experiments, items and compounds; unvalidated_user: Registered account awaiting admin validation; restricted capabilities; restricted_user: User flagged as restricted (e.g. student) limited to owned or explicitly shared content; anonymous: Unauthenticated visitor who can only see entities with public base permission

**Scope:** user accounts: registration, validation, credentials, MFA, API keys, sessions; teams: creation, membership, team admins, archived teams, team groups; permission model: five base permission levels, per-user/team/teamgroup ACLs, immutable ACLs, restricted users; experiments and templates: state machine, steps, categories, custom ids, tags, comments, links, ratings; inventory items and types: hierarchy, storage, custom ids, booking with approval workflow; compounds: chemical structures, fingerprints, GHS statements, reactions; uploads: file attachments, storage backends, body revisions, signatures and timestamps

**Out of scope:** sysadmin configuration panels, instance settings and upgrade mechanics; API v1/v2 legacy endpoints; only the current API contract is described; specific notification channel transports (SMTP, Matrix, webhook delivery internals); frontend screens, theming and i18n catalogs; third-party integrations internals (Bloxberg, ChemSpider, PubChem importers)

## accounts (ACC) - User accounts - registration, validation, credentials, MFA, API keys and sessions.
- **User**: userid, email, firstname, lastname, usergroup, validated, is_sysadmin, mfa_secret, orcid
- **ApiKey**: id, name, api_key, userid
- **ResetPasswordKey**: id, email, hash, expires
- States User: registered -> validated -> archived
- `ACC-R01` Registration requires email, password, firstname and lastname; the email must be valid and unique, and the password must satisfy the configured complexity rules.
- `ACC-R02` A new user joins the team chosen at signup or the default team; the first user of a fresh team becomes its admin.
- `ACC-R03` Each user has a usergroup level (sysadmin, admin, user) stored as bitmask permissions on the account.
- `ACC-R04` When admin validation is enabled, regular users start unvalidated and cannot use the app until an admin validates them.
- `ACC-R05` Users can enable TOTP-based MFA; secrets are stored per user and MFA attempts are rate-limited.
- `ACC-R06` API keys are per-user revocable tokens used to authenticate API requests.
- `ACC-R07` Password reset uses a single-use hashed token that expires after a configured period.
- `ACC-R08` Users can attach an ORCID iD and locale/language preferences to their profile.
- `ACC-R09` Only validated users may request access to additional teams; the request waits for team admin approval.
- `ACC-R10` An admin can archive or delete a user; archived users lose access but data is retained per configuration.
- `ACC-R11` Login supports the local password method and external authentication providers (SAML, OIDC, LDAP).
- `ACC-R12` Failed login attempts are tracked and can trigger lockout or rate limiting.

**Stories:**
- `ACC-UC01` [P1] A visitor registers and logs in (ACC-R01, ACC-R02, ACC-R04)
  - Given the signup form, when valid data is submitted, then an account is created in the chosen team
  - Given admin validation is on, when a regular user registers, then they stay unvalidated until an admin approves
- `ACC-UC02` [P1] A user enables MFA and uses an API key (ACC-R05, ACC-R06)
  - Given a logged-in user, when MFA is enabled, then subsequent logins require the TOTP code
  - Given an API key, when used on an API endpoint, then the request is authenticated as that user
- `ACC-UC03` [P2] A user recovers a forgotten password (ACC-R07)
  - Given a reset request, when the emailed token is used before expiry, then a new password can be set
  - Given an expired or reused token, when submitted, then the reset is rejected
- `ACC-UC04` [P2] A validated user requests access to another team (ACC-R09)
  - Given a validated user, when they request team access, then the request is queued for the team admin
  - Given an unvalidated user, when they try to request access, then it is refused

## teams (TMS) - Teams - the organizational unit that scopes users, entities and permissions.
- **Team**: id, name, org, archived, visibility
- **Users2Teams**: users_id, teams_id, is_admin, is_validated, is_archived
- **TeamGroups**: id, team, name
- **Users2TeamGroups**: userid, teamgroupid
- States Team: active -> archived -> active
- `TMS-R01` Anyone can create a team; the creator becomes its first admin and the team gets a default set of statuses.
- `TMS-R02` A user can belong to multiple teams through membership rows carrying is_admin and is_archived flags.
- `TMS-R03` Only team admins can add, remove or archive members and change a member's admin flag.
- `TMS-R04` Archiving a team removes its access grants; entities scoped to it become inaccessible until restored.
- `TMS-R05` Team groups (teamgroups) subgroup team members and can be used in entity ACLs for sharing.
- `TMS-R06` Each team maintains its own configurable status lists for experiments, items and resources.
- `TMS-R07` A user's effective team for new content is the team selected in session; entities store the team id at creation.
- `TMS-R08` Membership requests from users of other teams wait for approval by a team admin.
- `TMS-R09` Team admins cannot remove the last admin of a team.

**Stories:**
- `TMS-UC01` [P1] A user creates a team and invites members (TMS-R01, TMS-R02, TMS-R03)
  - Given a logged-in user, when they create a team, then they become its admin
  - Given a team admin, when they add a member, then the member can access team-scoped entities
- `TMS-UC02` [P1] A user from another team requests access (TMS-R08, TMS-R03)
  - Given a validated external user, when they request access, then a team admin can approve or reject
  - Given approval, when the user logs in, then they can switch to that team
- `TMS-UC03` [P2] An admin archives a team (TMS-R04)
  - Given a team with entities, when archived, then its members lose access to team-scoped content
  - Given an archived team, when restored, then access returns

## access (PER) - Permission model - five base levels plus per-entity ACLs, immutable ACLs, restricted users and entity locking.
- **AccessRule**: canread_base, canwrite_base, canbook_base, canread, canwrite, canbook
- **ExclusiveEditMode**: entity_id, locked_by, locked_at
- **AccessKey**: entity_id, key
- States ExclusiveEditMode: free -> locked -> free
- `PER-R01` Every shareable entity stores canread_base and canwrite_base chosen from five levels - full, organization, team, user, useronly - plus optional JSON ACLs.
- `PER-R02` Base levels resolve in order - restricted users bypass base entirely; full allows anonymous; organization allows any account; team allows same-team members; user allows owner and team admins; useronly allows only the owner.
- `PER-R03` Per-entity ACL JSON can grant read or write access separately to specific users, teams and teamgroups.
- `PER-R04` ACLs can be marked immutable so that non-admin users cannot widen or change them.
- `PER-R05` Restricted users ignore base permissions and team-wide sharing; only ownership or explicit user/teamgroup ACL entries grant access.
- `PER-R06` Bookable items carry a third permission axis (canbook) evaluated like read and write.
- `PER-R07` Locked entities refuse writes except by the locker or a team admin; exclusive edit mode blocks edits for up to 42 minutes before going stale.
- `PER-R08` Actions classified as read-only (pin, sign, timestamp, access key) require only read access.
- `PER-R09` Anonymous users can only access entities whose base permission is the public level.
- `PER-R10` Instance configuration decides which base levels are offered when creating entities; defaults come from user preferences.

**Stories:**
- `PER-UC01` [P1] An owner shares an experiment with specific users (PER-R01, PER-R03, PER-R04)
  - Given an owned experiment, when the owner adds users to the canread ACL, then those users can read it
  - Given an immutable ACL, when a non-admin tries to change it, then the change is refused
- `PER-UC02` [P1] A restricted user tries to read a team-visible experiment (PER-R02, PER-R05)
  - Given a team-base experiment, when a restricted non-member user opens it, then access is denied
  - Given the same experiment shared explicitly with the restricted user, when they open it, then access is granted
- `PER-UC03` [P2] A user locks an experiment for exclusive editing (PER-R07)
  - Given an edit session, when exclusive edit mode is enabled, then other users cannot modify the entity
  - Given a stale lock older than 42 minutes, when another user edits, then the lock no longer blocks

## experiments (EXP) - Experiments and their templates - the core lab notebook entries with steps, categories, tags and lifecycle.
- **Experiment**: id, elabid, title, body, date, category, status, state, custom_id, userid, team, rating, locked
- **ExperimentTemplate**: id, title, body, category, canread_base, canwrite_base
- **Step**: id, item_id, group_id, body, ordering, finished, finished_time
- **StepGroup**: id, entity_id, name, ordering
- **Comment**: id, entity_id, userid, body
- **Tag**: id, name
- States Experiment: normal -> archived -> normal | normal -> deleted -> normal
- States ExperimentTemplate: normal -> archived -> normal | normal -> deleted -> normal
- States Step: unfinished -> finished
- `EXP-R01` Creating an experiment requires a title (default 'Untitled'), optional body in HTML or Markdown, date, category, status, custom_id and tags.
- `EXP-R02` Every experiment gets a unique elabid public identifier and an auto-incremented custom_id scoped to its category.
- `EXP-R03` custom_id must be unique within its category among non-deleted entities; deletion clears the custom_id.
- `EXP-R04` Experiments move through normal, archived (hidden from default listings, restorable) and deleted (restorable) states.
- `EXP-R05` On archived entities only archive/unarchive actions are allowed; on deleted entities only restore and removing exclusive edit mode are allowed.
- `EXP-R06` Experiments contain ordered steps grouped in step groups; each step has a body, ordering and a finished flag with timestamp.
- `EXP-R07` Unfinished steps surface in the user's to-do list and can trigger deadline notifications.
- `EXP-R08` Templates prefill experiment fields and can force their use; experiments can be created from templates.
- `EXP-R09` Experiments can be duplicated with optional file copy and an optional link back to the original.
- `EXP-R10` Experiments link to other experiments, items, templates and compounds through typed link tables.
- `EXP-R11` Comments (including immutable comments), tags and a 0-5 rating attach to experiments.
- `EXP-R12` Every body edit keeps a revision so previous versions can be restored.
- `EXP-R13` Experiments can be digitally signed with a passphrase and timestamped via an external TSA.
- `EXP-R14` Users can file request actions (archive, review) that team admins approve or reject.

**Stories:**
- `EXP-UC01` [P1] A user creates an experiment with steps (EXP-R01, EXP-R02, EXP-R06)
  - Given the new experiment form, when the user saves a title and body, then an experiment with elabid and custom_id is created
  - Given the experiment, when steps are added and one is finished, then it leaves the to-do list
- `EXP-UC02` [P1] An owner archives and restores an experiment (EXP-R04, EXP-R05)
  - Given a normal experiment, when archived, then it disappears from default listings
  - Given an archived experiment, when any edit other than unarchive is attempted, then it is refused
- `EXP-UC03` [P2] A user duplicates an experiment linked to the original (EXP-R09, EXP-R10)
  - Given an experiment, when duplicated with link, then a new experiment titled '... I' exists linked to the source
- `EXP-UC04` [P2] A user signs and timestamps an experiment (EXP-R13)
  - Given write or read access, when the user signs, then a signature archive is produced and recorded
  - Given a configured TSA, when timestamp is requested, then the body hash is certified externally

## inventory (ITM) - Inventory items and types - stock entries organized in trees, with booking and approval workflow.
- **Item**: id, elabid, title, body, category, status, state, custom_id, userid, team, is_bookable, rating
- **ItemType**: id, title, team, canread_base, canwrite_base
- **ItemCategory**: id, title, team
- **BookingEvent**: id, item, userid, start, end, approval_status, recurrence_id
- **BookingApprover**: entity_id, userid
- States Item: normal -> archived -> normal | normal -> deleted -> normal
- States ItemType: normal -> archived -> normal | normal -> deleted -> normal
- States BookingEvent: slot_reserved -> approved | rejected | cancelled
- `ITM-R01` Items are inventory entries sharing the entity model - title, body, category, status, custom_id, elabid, tags, comments and rating.
- `ITM-R02` Items form a tree through parent links and track storage location; children inherit visibility constraints of parents.
- `ITM-R03` Item types are team-configurable templates (box, bottle, etc.) with their own statuses, fields and permissions.
- `ITM-R04` Deleting an item can recurse into its children; restoring brings the tree back.
- `ITM-R05` Bookable items expose time slots; a booking creates an event with start and end.
- `ITM-R06` Recurring bookings generate occurrence events sharing a recurrence_id; edits and decisions apply to all pending occurrences.
- `ITM-R07` When booking approval is required, a booking starts pending unless the booker is a designated approver, in which case it is auto-approved.
- `ITM-R08` Only designated approvers can approve or reject; a decision applies to every pending occurrence of the recurrence.
- `ITM-R09` Only rejected bookings free their time slot; no-approval, pending and approved bookings all block it.
- `ITM-R10` Booking approval settings and the approver list are saved atomically or rolled back together.
- `ITM-R11` Item categories organize items per team and scope the custom_id sequence.
- `ITM-R12` Item steps work like experiment steps for tracking work on the item.

**Stories:**
- `ITM-UC01` [P1] A user registers stock in a box hierarchy (ITM-R01, ITM-R02, ITM-R03, ITM-R04)
  - Given an item type, when the user creates items inside a parent box, then the tree reflects containment
  - Given a parent with children, when deleted recursively, then children are removed too
- `ITM-UC02` [P1] A user books a resource without approval (ITM-R05, ITM-R09)
  - Given a bookable item with a free slot, when the user books it, then the event is created and blocks the slot
  - Given an occupied slot, when another user books it, then the booking is refused
- `ITM-UC03` [P2] A booking requiring approval waits for an approver (ITM-R07, ITM-R08, ITM-R09, ITM-R10)
  - Given an item requiring approval, when a non-approver books, then the event is pending and notifies approvers
  - Given a pending recurring booking, when an approver rejects, then all pending occurrences are rejected and slots freed

## compounds (CMP) - Chemical compounds - molecular structures, fingerprints, safety statements, reactions and external import.
- **Compound**: id, elabid, name, smiles, inchi, cas, team, userid, state
- **CompoundFingerprint**: id, compound_id, type, value
- **GhsStatement**: id, compound_id, signal_word, statement
- **Reaction**: id, name, yield, conditions
- **ReactionComponent**: id, reaction_id, compound_id, role, quantity
- States Compound: normal -> archived -> normal | normal -> deleted -> normal
- `CMP-R01` A compound stores its chemical identity - name, SMILES, InChI, CAS number, synonyms, tags, comments and links to experiments and items.
- `CMP-R02` Compounds get fingerprints computed from their structure to enable similarity search.
- `CMP-R03` GHS hazard statements and signal words attach to compounds.
- `CMP-R04` Reactions link reactant and product compounds with quantities, yield and conditions.
- `CMP-R05` Compounds can be imported from external databases such as PubChem and exported in standard formats.
- `CMP-R06` Compounds share the common entity permission model and state machine.
- `CMP-R07` Molecular depictions are rendered from the stored structure for display.
- `CMP-R08` Compound fingerprints support multiple types so different similarity algorithms can be queried.

**Stories:**
- `CMP-UC01` [P1] A user registers a compound and links it to an experiment (CMP-R01, CMP-R02, CMP-R06)
  - Given a valid structure, when the user saves a compound, then fingerprints are computed and it can be linked
  - Given the compound, when searched by structure similarity, then matching compounds are returned
- `CMP-UC02` [P2] A user records a reaction (CMP-R04)
  - Given reactant and product compounds, when the user defines a reaction, then components and yield are stored
- `CMP-UC03` [P2] A user imports a compound from PubChem (CMP-R05)
  - Given a PubChem identifier, when imported, then a compound with structure and metadata is created

## uploads (UPL) - File uploads and attachments - storage backends, integrity checks, body revisions, signatures and timestamps.
- **Upload**: id, entity_id, long_name, hash, filesize, state, immutable, userid
- **UploadGroup**: id, entity_id, name
- **BodyRevision**: id, entity_id, body, userid, timestamp
- **StorageUnit**: id, name, quota
- States Upload: pending -> processing -> normal | error | archived
- `UPL-R01` Files attach to entities in upload groups; each upload stores filename, hash, filesize, immutable flag and processing state.
- `UPL-R02` Upload state progresses pending to processing to normal or error; failures surface to the user.
- `UPL-R03` Storage backends are pluggable (local filesystem, S3-compatible) and configured per instance.
- `UPL-R04` Downloading requires read access on the parent entity; access keys can expose a secret URL for anonymous read.
- `UPL-R05` Immutable uploads cannot be modified or deleted.
- `UPL-R06` Uploads can be packaged into archives per entity, including signature bundles for signed content.
- `UPL-R07` Every body edit stores a revision so previous versions can be listed and restored.
- `UPL-R08` An uploads checker verifies stored hash and filesize integrity and repairs missing metadata.
- `UPL-R09` Orphaned or expired uploads are cleaned by scheduled maintenance.

**Stories:**
- `UPL-UC01` [P1] A user attaches a file to an experiment (UPL-R01, UPL-R02, UPL-R04)
  - Given write access, when the user uploads a file, then it is stored and listed on the entity
  - Given only read access, when the user downloads, then the file is served
  - Given no access, when an anonymous user tries the file URL, then access is denied
- `UPL-UC02` [P2] A user enables an access key for anonymous download (UPL-R04)
  - Given read access, when the access key is toggled, then a secret URL grants anonymous read until revoked
- `UPL-UC03` [P2] A user restores a previous body version (UPL-R07)
  - Given several revisions, when the user picks an old one, then the body is restored as a new revision

## Non-functional
- `NF01` All business state lives in a single relational database accessed through PDO with parameter binding.
- `NF02` Every entity carries a unique elabid public identifier plus a per-category sequential custom_id.
- `NF03` Entity state is a small integer enum (Normal, Archived, Deleted, Pending, Processing, Error) shared across entity types.
- `NF04` All mutating actions are recorded in a changelog and sensitive actions in the audit log.
- `NF05` Entity body supports HTML or Markdown content types with sanitized storage.
- `NF06` Exclusive edit mode uses a database lock row with a 42-minute staleness window.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream elabftw/elabftw at commit c9eae5cca1e28f9893f39967cbb80d08c192e2a0 on branch master.
- `A02` Only core platform behavior is extracted; plugins, custom fields engine and third-party importers are described at contract level.
- `A03` The spec covers experiments, items, compounds, teams, users, permissions, uploads and bookings; visualization/reporting modules are excluded.

## Constraints
- **team**: eLabFTW open-source community: lead maintainer plus volunteer contributors
- **deadline**: na: community open-source project without release deadlines
- **budget_monthly**: na: self-hosted open-source software; operators fund their own infrastructure
- **infra_allowed**: ['single VM or container running Apache or nginx with PHP-FPM', 'relational database: MySQL/MariaDB, PostgreSQL or SQLite', 'cron for scheduled tasks and notifications', 'local filesystem or S3-compatible object storage for uploads']
- **infra_forbidden**: ['kubernetes', 'kafka', 'microservices']

## Technical plan
- **backend**: PHP 8.x application on Symfony components with Twig templates
- **database**: single relational database (MySQL/MariaDB, PostgreSQL or SQLite) via PDO
- **frontend**: server-rendered Twig pages plus ES module JavaScript bundles
- **storage**: local filesystem or S3-compatible object storage for uploads
- **async**: cron-triggered scheduled tasks for notifications and maintenance
- `D01` Single PHP/Symfony codebase deployed as one web application
  - because: eLabFTW targets simple self-hosting on a single VM or container; one deployable keeps installation and upgrades trivial (constraints.infra_allowed)
  - rejected: split services per domain
  - accepted_loss: all domains scale and deploy together
  - revisit_when: a deployment needs independent scaling of a single domain
- `D02` All business state in one relational database accessed through PDO with parameter binding
  - because: NF01 requires transactional integrity for changelog, audit and entity state
  - rejected: document store or per-domain databases
  - accepted_loss: schema changes touch shared tables
  - revisit_when: never under current infra constraints
- `D03` Shared integer state enum (Normal, Archived, Deleted, Pending, Processing, Error) across entity types
  - because: NF03 keeps state handling uniform for experiments, items and compounds
  - rejected: per-entity bespoke status machines
  - accepted_loss: states not meaningful for an entity are ignored
  - revisit_when: an entity needs a state outside the shared enum
- `D04` Uploads stored on local filesystem or S3-compatible storage behind a storage abstraction
  - because: constraints.infra_allowed permits both; operators choose per deployment
  - rejected: database blob storage only
  - accepted_loss: two storage backends to maintain
  - revisit_when: a third storage backend is required

## Data model
- **User**: userid: int unique, email: string unique, firstname: string, lastname: string, usergroup: int, validated: bool, is_sysadmin: bool, mfa_secret: string encrypted, orcid: string
  - userid -> ApiKey (one-to-many)
  - email -> ResetPasswordKey (one-to-many)
  - users_id -> Users2Teams (one-to-many)
  - userid -> Users2TeamGroups (one-to-many)
  - userid -> Experiment (one-to-many)
  - userid -> Item (one-to-many)
  - userid -> Compound (one-to-many)
  - userid -> Upload (one-to-many)
  - userid -> BodyRevision (one-to-many)
  - userid -> BookingEvent (one-to-many)
  - userid -> BookingApprover (one-to-many)
  - userid -> Comment (one-to-many)
  - locked_by -> ExclusiveEditMode (one-to-many)
- **ApiKey**: id: int, name: string, api_key: string secret, userid: int FK User
  - userid -> User (many-to-one)
- **ResetPasswordKey**: id: int, email: string, hash: string, expires: datetime
- **Team**: id: int, name: string, org: int, archived: bool, visibility: int
  - teams_id -> Users2Teams (one-to-many)
  - team -> TeamGroups (one-to-many)
  - team -> Experiment (one-to-many)
  - team -> Item (one-to-many)
  - team -> Compound (one-to-many)
  - team -> ItemType (one-to-many)
  - team -> ItemCategory (one-to-many)
- **Users2Teams**: users_id: int FK User, teams_id: int FK Team, is_admin: bool, is_validated: bool, is_archived: bool
  - users_id -> User (many-to-one)
  - teams_id -> Team (many-to-one)
- **TeamGroups**: id: int, team: int FK Team, name: string
  - team -> Team (many-to-one)
  - teamgroupid -> Users2TeamGroups (one-to-many)
- **Users2TeamGroups**: userid: int FK User, teamgroupid: int FK TeamGroups
  - userid -> User (many-to-one)
  - teamgroupid -> TeamGroups (many-to-one)
- **AccessRule**: canread_base: int, canwrite_base: int, canbook_base: int, canread: json ACL, canwrite: json ACL, canbook: json ACL
- **ExclusiveEditMode**: entity_id: int, locked_by: int FK User, locked_at: datetime
  - locked_by -> User (many-to-one)
- **AccessKey**: entity_id: int, key: string
- **Experiment**: id: int, elabid: string unique, title: string, body: text, date: datetime, category: int, status: int, state: int, custom_id: int, userid: int FK User, team: int FK Team, rating: int, locked: bool
  - userid -> User (many-to-one)
  - team -> Team (many-to-one)
  - entity_id -> StepGroup (one-to-many)
  - entity_id -> Comment (one-to-many)
  - entity_id -> UploadGroup (one-to-many)
  - entity_id -> BodyRevision (one-to-many)
  - entity_id -> AccessRule (one-to-one)
  - entity_id -> ExclusiveEditMode (one-to-one)
- **ExperimentTemplate**: id: int, title: string, body: text, category: int, canread_base: int, canwrite_base: int
- **Step**: id: int, item_id: int, group_id: int FK StepGroup, body: text, ordering: int, finished: bool, finished_time: datetime
  - group_id -> StepGroup (many-to-one)
- **StepGroup**: id: int, entity_id: int, name: string, ordering: int
  - group_id -> Step (one-to-many)
  - entity_id -> Experiment (many-to-one)
- **Comment**: id: int, entity_id: int, userid: int FK User, body: text
  - userid -> User (many-to-one)
  - entity_id -> Experiment (many-to-one)
- **Tag**: id: int, name: string
- **Item**: id: int, elabid: string unique, title: string, body: text, category: int, status: int, state: int, custom_id: int, userid: int FK User, team: int FK Team, is_bookable: bool, rating: int
  - userid -> User (many-to-one)
  - team -> Team (many-to-one)
  - category -> ItemCategory (many-to-one)
  - item -> BookingEvent (one-to-many)
  - entity_id -> StepGroup (one-to-many)
  - entity_id -> UploadGroup (one-to-many)
- **ItemType**: id: int, title: string, team: int FK Team, canread_base: int, canwrite_base: int
  - team -> Team (many-to-one)
- **ItemCategory**: id: int, title: string, team: int FK Team
  - team -> Team (many-to-one)
- **BookingEvent**: id: int, item: int FK Item, userid: int FK User, start: datetime, end: datetime, approval_status: int, recurrence_id: int
  - item -> Item (many-to-one)
  - userid -> User (many-to-one)
  - entity_id -> BookingApprover (one-to-many)
- **BookingApprover**: entity_id: int FK BookingEvent, userid: int FK User
  - entity_id -> BookingEvent (many-to-one)
  - userid -> User (many-to-one)
- **Compound**: id: int, elabid: string unique, name: string, smiles: string, inchi: string, cas: string, team: int FK Team, userid: int FK User, state: int
  - team -> Team (many-to-one)
  - userid -> User (many-to-one)
  - compound_id -> CompoundFingerprint (one-to-many)
  - compound_id -> GhsStatement (one-to-many)
  - compound_id -> ReactionComponent (one-to-many)
  - entity_id -> StepGroup (one-to-many)
- **CompoundFingerprint**: id: int, compound_id: int FK Compound, type: int, value: string
  - compound_id -> Compound (many-to-one)
- **GhsStatement**: id: int, compound_id: int FK Compound, signal_word: string, statement: string
  - compound_id -> Compound (many-to-one)
- **Reaction**: id: int, name: string, yield: float, conditions: text
  - reaction_id -> ReactionComponent (one-to-many)
- **ReactionComponent**: id: int, reaction_id: int FK Reaction, compound_id: int FK Compound, role: int, quantity: float
  - reaction_id -> Reaction (many-to-one)
  - compound_id -> Compound (many-to-one)
- **Upload**: id: int, entity_id: int, long_name: string, hash: string, filesize: int, state: int, immutable: bool, userid: int FK User
  - userid -> User (many-to-one)
- **UploadGroup**: id: int, entity_id: int, name: string
  - entity_id -> Upload (one-to-many)
  - entity_id -> Experiment (many-to-one)
- **BodyRevision**: id: int, entity_id: int, body: text, userid: int FK User, timestamp: datetime
  - userid -> User (many-to-one)
- **StorageUnit**: id: int, name: string, quota: int

## Contracts
- Contract `experiment_http_api` [http] experiments -> accounts -> access -> uploads (EXP-R01, EXP-R02, EXP-R03, EXP-R04, EXP-R05)
  - idempotency: GET reads are idempotent; entity mutations transition through the shared state enum
- Contract `item_booking_api` [http] inventory -> accounts -> teams -> access (ITM-R01, ITM-R02, ITM-R03, ITM-R04, ITM-R05)
  - idempotency: booking creation is guarded by canbook permission and approval workflow; repeated submissions create distinct BookingEvent rows
- Contract `compound_api` [http] compounds -> accounts -> teams (CMP-R01, CMP-R02, CMP-R03)
  - idempotency: compound creation is idempotent on CAS/INCHI identity checks
- Contract `upload_attachment_api` [http] uploads -> experiments -> inventory -> compounds (UPL-R01, UPL-R02, UPL-R03)
  - idempotency: uploads are immutable once stored; repeated upload calls create new Upload rows
- Contract `permission_check_screen` [screen] access -> accounts -> teams -> experiments -> inventory -> compounds (PER-R01, PER-R02, PER-R03, PER-R04, PER-R05)
- Contract `notification_job` [job] accounts -> SMTP server (ACC-R10, ACC-R11)
  - idempotency: cron sends each queued notification once; failures retry on next run
  - on_failure: notification remains queued and is retried by the next cron run
- Contract `team_membership_api` [http] teams -> accounts -> access (TMS-R01, TMS-R02, TMS-R03, TMS-R04)
  - idempotency: membership changes are validated transitions; re-adding an existing member is a no-op

---
Gate status: OK
