# Spec (generated; do not edit)

**No-code application platform where collections of typed fields become REST-exposed data APIs guarded by permission sets and record-level access rules.**  (size L)

**Users:** admin: User holding the root permission set who can administer users, permission sets and application configuration; member: Signed-in user assigned permission sets that determine what they can read and write; api_key_holder: Integration authenticating with a scoped or unscoped API key bound to a subject; anonymous: Unauthenticated visitor reaching public endpoints or shared resources

**Scope:** collection and field definitions, collection kinds and constraints; record CRUD, filtering, sorting, pagination, optimistic locking and idempotent mutations; user accounts, role scopes, invitations and session revocation; permission sets, subjects, grants and scoped API keys; record access policies plus default-access, restriction and sharing rules

**Out of scope:** frontend UI, pages, blocks and client-side rendering; workflow, scheduler and plugin marketplace behavior beyond core authorization; billing, licensing and commercial edition features; file storage internals and mail delivery internals; AI agent and knowledge-base plugins

## collections (COL) - Collection and field schema definitions with kinds, types, constraints and naming options.
- **Collection**: name, kind, title, description, naming, db, view, optimistic_lock
- **Field**: name, type, title, nullable, default_value, primary_key, unique, values
- **Constraint**: type, fields, foreign_key, referential_action
- **Index**: name, fields, unique
- States Collection: created -> altered -> renamed -> dropped
- States Field: added -> altered -> dropped
- States Constraint: added -> dropped
- `COL-R01` A collection has a kind of table, view or materializedView, and only table collections accept mutations.
- `COL-R02` Field types are a fixed set covering scalars (string, integer, decimal, date, datetimeTz, json, enum and others) plus relation types belongsTo, hasOne, hasMany and belongsToMany.
- `COL-R03` Naming options control physical naming with underscored names and an optional table prefix.
- `COL-R04` Constraints support primary keys, unique keys, foreign keys with referential actions (cascade, restrict, set null and others) and check constraints.
- `COL-R05` Fields carry metadata such as title, description, nullable, default value, length, precision and allowed values for enums.
- `COL-R06` Enum fields declare a stable list of allowed string values that validation enforces.
- `COL-R07` Relation fields reference a target collection and may declare a foreign key type for the join column.
- `COL-R08` Schema changes are expressed as alter operations adding, altering or dropping fields, indexes and constraints.
- `COL-R09` A collection may declare an optimistic-lock field using the increment strategy.
- `COL-R10` Materialized view collections expose an explicit refresh operation separate from normal reads.
- `COL-R11` Unique and primary constraints are enforced at the database level, not only in application code.
- `COL-R12` View collections are defined by a query rather than stored rows and are read-only for writes.

**Stories:**
- `COL-UC01` [P1] Admin defines a table collection with typed fields (COL-R01, COL-R02, COL-R05, COL-R11)
  - Given a new collection, when fields of scalar and relation types are declared, then the schema is created with constraints enforced
  - Given an enum field, when a value outside its list is written, then validation rejects it
- `COL-UC02` [P1] Admin alters a collection schema (COL-R08, COL-R09)
  - Given an existing collection, when a field is added or altered, then the physical schema is migrated
  - Given a collection with an optimistic-lock field, when that field is configured, then updates can check versions
- `COL-UC03` [P2] Admin creates a view collection (COL-R01, COL-R10, COL-R12)
  - Given a view definition, when the collection is created, then reads return query results
  - Given a materialized view, when refresh is invoked, then stored results are recomputed
  - Given a view collection, when a mutation is attempted, then it is rejected as read-only

## records (REC) - Record data operations exposed through repository endpoints with filtering, pagination, optimistic locking and idempotency.
- **Collection**: name, kind, optimistic_lock
- **Record**: id, fields, version
- **MutationReceipt**: key, principal, operation, input_digest, result
- States Record: created -> updated -> deleted
- States MutationReceipt: stored -> replayed_within_window
- `REC-R01` Data endpoints are POST requests to /api/{collection}/{action} where the action is one of findMany, findOne, count, aggregate, groupBy, exists, createOne, updateOne or deleteOne.
- `REC-R02` List endpoints default to a maximum page size of 100 records unless the exposure configures a different limit.
- `REC-R03` findMany supports filter trees, sort definitions, field selection, distinct, offset and cursor-based pagination.
- `REC-R04` findOne requires a filter or a non-empty sort so a single record is always deterministically chosen.
- `REC-R05` createOne validates incoming values against field definitions and the effective write policy before inserting.
- `REC-R06` updateOne accepts an ifVersion value that is only honored when the collection declares an optimistic-lock field; a stale version rejects the update.
- `REC-R07` deleteOne removes records matching a filter and returns the affected selection.
- `REC-R08` View and materialized-view collections reject createOne, updateOne and deleteOne as read-only.
- `REC-R09` Mutations accept an idempotency key scoped to the authenticated principal; a retry within 24 hours replays the stored result.
- `REC-R10` A replayed idempotent mutation still re-checks current permissions before returning the stored result.
- `REC-R11` Bulk mutations that return records require the collection to have a primary key.
- `REC-R12` Relation fields may be written through nested mutation inputs that connect, create, update or upsert related records.
- `REC-R13` aggregate and groupBy expose read-side computations over collections without materializing records.
- `REC-R14` A per-call write policy input can restrict which fields a mutation may touch; an explicit false denies the mutation.
- `REC-R15` API failures are raised as structured errors carrying an HTTP status, a machine-readable reason and a domain.

**Stories:**
- `REC-UC01` [P1] Member lists records with filter and pagination (REC-R01, REC-R02, REC-R03)
  - Given a collection exposure, when findMany is called with a filter, then matching records are returned up to the page limit
  - Given more records than the limit, when a cursor is supplied, then the next page is returned
- `REC-UC02` [P1] Member updates a record with optimistic locking (REC-R05, REC-R06)
  - Given a collection with an optimistic-lock field, when updateOne sends a stale ifVersion, then the update is rejected
  - Given the current version, when updateOne runs, then the record is updated and the version increments
- `REC-UC03` [P1] Client retries a create after a network failure (REC-R09, REC-R10)
  - Given the same idempotency key and input, when the request is retried within the window, then the stored result is replayed without duplicating the record
  - Given the caller lost permission since the first attempt, when the retry arrives, then it is denied
- `REC-UC04` [P2] Member deletes records by filter (REC-R07, REC-R08)
  - Given a table collection, when deleteOne runs with a filter, then matching records are removed
  - Given a view collection, when deleteOne is attempted, then it is rejected as read-only

## users (USR) - User account administration, role scopes, invitations and session lifecycle.
- **User**: id, email, status, role_scopes, sessions
- **UserInvitation**: id, email, token_hash, role_scopes, expires_at, status, accepted_user_id
- **RoleScope**: key, selection, required_on_create
- States User: active -> disabled -> deleted
- States UserInvitation: pending -> accepted | expired | revoked
- `USR-R01` User administration exposes the actions read, invite, create, update, disable, delete, enable, assign-role, reset-password and revoke-sessions.
- `USR-R02` A user cannot delete their own account; self-deletion is rejected with a conflict error.
- `USR-R03` Disabling a user asserts every permission-set constraint and removes the user subject from every permission set.
- `USR-R04` Disabling, enabling, password reset and role changes are serialized inside a transaction that locks the user row for administration.
- `USR-R05` Deleting a user requires every registered role scope to support the deletion hooks; otherwise the operation is rejected as not configured.
- `USR-R06` Invitation emails are trimmed, lower-cased, de-duplicated and format-validated, with at most 50 addresses per batch.
- `USR-R07` Only a SHA-256 hash of the invitation token is stored; the raw token travels only inside the invitation link.
- `USR-R08` An invitation stays valid for seven days and resending rotates the token and starts a new validity period.
- `USR-R09` Only a pending, unexpired invitation can be opened or accepted; accepted, revoked or expired ones are rejected.
- `USR-R10` An existing account must authenticate before accepting an invitation addressed to it.
- `USR-R11` Role scope values are validated per scope: single-selection scopes require a non-empty string and multi-selection scopes require unique non-empty strings.
- `USR-R12` Role scopes marked required on create must be supplied when creating a user.
- `USR-R13` Unknown user ids in administration calls return a not-found error.
- `USR-R14` Changing a user's role scopes notifies the permission-set service so cached authorizations are refreshed.
- `USR-R15` Sensitive account flows such as password reset issue single-use tokens and throttle repeated attempts per address.

**Stories:**
- `USR-UC01` [P1] Admin invites new users by email (USR-R06, USR-R07, USR-R08, USR-R09)
  - Given valid email addresses, when the admin invites, then invitations are created and links delivered
  - Given an expired invitation, when the invitee opens it, then acceptance is rejected
- `USR-UC02` [P1] Admin disables a user account (USR-R03, USR-R04)
  - Given an active user, when the admin disables them, then the account can no longer act and loses permission-set membership
  - Given a concurrent administration call, when it runs, then it waits on the user lock
- `USR-UC03` [P2] Admin assigns role scopes to a user (USR-R11, USR-R12, USR-R14)
  - Given a required role scope, when creating a user without it, then creation is rejected
  - Given a valid scope value, when it is replaced, then permission sets are notified of the change
- `USR-UC04` [P2] User accepts an invitation for an existing account (USR-R09, USR-R10)
  - Given a pending invitation for an email with an existing account, when the user is not signed in, then acceptance requires sign-in first
  - Given a signed-in matching account, when the invitation is accepted, then the role scopes are applied once

## permissions (PER) - Permission sets, subjects and grants that decide what each identity may do on each resource.
- **PermissionSet**: key, title, grants, revision
- **PermissionSetAssignment**: id, subject, permission_set
- **Subject**: type, id
- **KeyScope**: key_id, resource_actions, object_ids
- States PermissionSet: created -> updated -> deleted
- States PermissionSetAssignment: assigned -> revoked
- `PER-R01` A permission set is identified by a unique key and holds a list of grants plus optional display metadata.
- `PER-R02` The application configures a root permission set assignable only to user subjects and a default set applied to new members.
- `PER-R03` A grant pairs a resource reference (type and id) with one or more actions that may carry a resource-specific policy.
- `PER-R04` Subjects have a type and id; the built-in subject types include users and API keys.
- `PER-R05` Assignments link a subject to a permission set, and removing a subject is asserted before destructive user operations.
- `PER-R06` Access is resolved per principal plus its subjects against a resource and action, returning matching grants.
- `PER-R07` A grant service can be bound to one identity so repeated checks share cached reads.
- `PER-R08` A stored composite grant that no longer expands is reported once through an invalid-grant callback instead of silently granting.
- `PER-R09` Changes to a subject's assignments or a permission set notify listeners so dependent authorizations refresh.
- `PER-R10` A scoped credential's key scope only narrows access; effective permission is the intersection of the holder's grants and the scope, never a grant of its own.
- `PER-R11` A key scope lists which resource actions it covers and which record ids of a business it may reach; outside the scope is denied regardless of grants.
- `PER-R12` A key scope may supply a data policy that restricts record scopes such as ownership filters, applied on top of the identity's own restrictions.
- `PER-R13` Administrative and authentication actions emit audit entries that name the operation performed.

**Stories:**
- `PER-UC01` [P1] Admin creates a permission set and assigns it to a user (PER-R01, PER-R03, PER-R05, PER-R09)
  - Given a new permission set with grants, when it is assigned to a user subject, then the user gains those actions
  - Given the assignment changes, when caches refresh, then subsequent checks reflect the new grants
- `PER-UC02` [P1] Integration authenticates with a scoped API key (PER-R10, PER-R11, PER-R12)
  - Given a key scoped to one business's records, when it requests another business, then access is denied
  - Given a key scoped to owned records, when it lists records, then only in-scope records return
- `PER-UC03` [P2] System detects a corrupt stored grant (PER-R08)
  - Given a stored grant that fails to expand, when resolution runs, then it is reported once as invalid
- `PER-UC04` [P2] Admin revokes a subject's access (PER-R05, PER-R09)
  - Given an assignment to remove, when the subject is deleted or disabled, then removal is asserted and listeners are notified

## access-rules (RUL) - Record-level access policies and the default-access, restriction and sharing rule plugins that widen or narrow record visibility.
- **RecordAccessPolicy**: key, collections, personal, required_fields
- **AccessRule**: key, resource, actions, subjects, reason
- **FilterScope**: field, operator, value
- States AccessRule: created -> evaluated -> deleted
- States RecordAccessPolicy: registered -> resolved
- `RUL-R01` Default-access rules grant every identity extra record access for listed actions, in addition to permission-set grants.
- `RUL-R02` Sharing rules grant the listed subjects extra records for listed actions and never select all records.
- `RUL-R03` Restriction rules narrow what the listed subjects reach by intersecting every other access source.
- `RUL-R04` Sharing and restriction rules reject selections of all records; only default-access rules may select everything.
- `RUL-R05` Every rule requires a unique key, a resource with type and id, named actions and no duplicated action entries.
- `RUL-R06` Rule actions may carry a record selection that is validated before the rule is stored.
- `RUL-R07` A resolved record scope is a filter tree over the collection's own direct fields; relation traversal is rejected.
- `RUL-R08` Scope groups must be $and or $or groups containing at least one item.
- `RUL-R09` A scope must name a registered field of the collection and a supported operator; unknown fields or operators are rejected.
- `RUL-R10` Personal record access policies resolve against the user principal: recordsIOwn filters by ownerId and recordsICreated by createdById, with a configurable field.
- `RUL-R11` Personal policies require a user principal; other principal types are rejected when such a policy applies.
- `RUL-R12` A customFilter policy accepts a caller-supplied filter validated by the same scope rules as built-in policies.
- `RUL-R13` Rules may carry a human-readable reason and title for auditing why access was granted or narrowed.

**Stories:**
- `RUL-UC01` [P1] Member sees only own records via recordsIOwn (RUL-R10, RUL-R11, RUL-R07)
  - Given a grant with recordsIOwn, when the member lists records, then only rows whose ownerId equals the member id return
  - Given an API-key principal, when recordsIOwn applies, then resolution fails because no user principal exists
- `RUL-UC02` [P1] Admin shares extra records with a group via a sharing rule (RUL-R02, RUL-R04, RUL-R05)
  - Given a sharing rule for a subject, when that subject queries the resource, then the selected records are added to what grants allow
  - Given a sharing rule selecting all records, when it is created, then validation rejects it
- `RUL-UC03` [P1] Admin restricts a subject to a subset via a restriction rule (RUL-R03, RUL-R04, RUL-R07)
  - Given a restriction rule with a filter scope, when the subject queries, then results are intersected with the restriction
  - Given a scope traversing a relation, when the rule is evaluated, then it is rejected
- `RUL-UC04` [P2] Admin sets a default-access rule for all users (RUL-R01, RUL-R05)
  - Given a default-access rule, when any identity queries the resource, then the rule's actions apply in addition to grants

## Non-functional
- `NF01` Repository list endpoints default to a maximum page size of 100 records unless an exposure overrides it.
- `NF02` Mutation endpoints support idempotency keys so retried writes do not duplicate effects.
- `NF03` Write policies and record scopes are enforced inside the repository layer, not only at the route layer.
- `NF04` View and materialized-view collections are read-only through the repository mutation API.
- `NF05` Permission set changes notify affected subjects so cached authorizations are refreshed.
- `NF06` Every HTTP route is declared in the generated OpenAPI document; undeclared routes fail validation checks.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit b3c064c on branch v3, the repository default branch and current release line.
- `A02` Coverage is partial and centered on collections, records, users, permissions and access rules; plugin-specific behaviors are summarized only where they define core rules.

## Constraints
- **team**: na: upstream is a company-backed open-source project; the catalog entry documents existing behavior
- **deadline**: na: continuously released low-code platform with no delivery deadline
- **budget_monthly**: na: community edition has no license cost; self-hosting needs only app and database hosts
- **infra_allowed**: ['single Node.js process running the Koa server and React web client', 'PostgreSQL, MySQL, SQLite, MSSQL, Oracle or Snowflake via the database dialect packages', 'Redis or another broker through the message-broker library when plugins need it', 'plugin packages installed under packages/plugins']
- **infra_forbidden**: ['kafka']

## Technical plan
- **language_runtime**: TypeScript on Node.js
- **server**: Koa-based app server hosting plugins as first-class packages
- **client**: React web client served by the same deployment
- **datastore**: abstracted database layer with per-dialect packages for PostgreSQL, MySQL, SQLite, MSSQL, Oracle and Snowflake
- **authz**: permission sets, subjects, key scopes and record access rules resolved in the repository layer
- **extensibility**: plugin packages under packages/plugins adding apps and collections
- `D01` collection metadata drives both schema and REST exposure through one repository layer
  - because: COL and REC rules require typed collections whose fields, constraints and mutations are enforced consistently
  - rejected: hand-written per-table APIs and models
  - accepted_loss: dynamic metadata adds runtime validation cost to every request
  - revisit_when: static code generation can replace runtime interpretation cheaply
- `D02` authorization enforced inside the repository layer, not only at routes
  - because: NF03 requires write policies and record scopes to hold regardless of the entry point
  - rejected: route-level middleware as the only guard
  - accepted_loss: repository code carries access-rule complexity on every query
  - revisit_when: a second access path proves the repository layer insufficient
- `D03` idempotency keys scoped to the principal with stored results replayed within 24 hours
  - because: NF02 and REC-R09 to REC-R10 require retried mutations to replay safely after re-checking permissions
  - rejected: client-side deduplication only
  - accepted_loss: mutation receipts must be stored and pruned
  - revisit_when: mutation volumes make receipt storage a bottleneck
- `D04` plugin architecture where apps contribute collections, auth and workflows as packages
  - because: upstream ships plugins for authentication, authorization, mail, scheduler and file handling under packages/plugins
  - rejected: a single monolithic codebase without plugin boundaries
  - accepted_loss: core behavior depends on plugin loading order and compatibility
  - revisit_when: plugin overhead exceeds the flexibility it provides

## Data model
- **Collection**: name, kind, title, description, naming, db, view, optimistic_lock
  - collections -> RecordAccessPolicy (one-to-many)
  - fields -> Record (one-to-many)
- **Field**: name, type, title, nullable, default_value, primary_key, unique, values
- **Constraint**: type, fields, foreign_key, referential_action
  - fields -> Field (many-to-many)
  - foreign_key -> Field (many-to-one)
- **Index**: name, fields, unique
- **Record**: id, fields, version
- **MutationReceipt**: key, principal, operation, input_digest, result
- **PermissionSet**: key, title, grants, revision
  - permission_set -> PermissionSetAssignment (one-to-many)
- **PermissionSetAssignment**: id, subject, permission_set
  - subject -> Subject (many-to-one)
  - permission_set -> PermissionSet (many-to-one)
- **Subject**: type, id
- **KeyScope**: key_id, resource_actions, object_ids
- **RecordAccessPolicy**: key, collections, personal, required_fields
  - collections -> Collection (many-to-many)
  - required_fields -> Field (many-to-many)
- **AccessRule**: key, resource, actions, subjects, reason
  - subjects -> Subject (many-to-many)
- **FilterScope**: field, operator, value
  - field -> Field (many-to-one)
- **User**: id, email, status, role_scopes, sessions
  - role_scopes -> RoleScope (many-to-many)
  - accepted_user_id -> UserInvitation (one-to-many)
- **UserInvitation**: id, email, token_hash, role_scopes, expires_at, status, accepted_user_id
  - accepted_user_id -> User (many-to-one)
- **RoleScope**: key, selection, required_on_create

## Contracts
- Contract `collections_api` [http] api_client -> collections (COL-R01, COL-R02, COL-R04, COL-R07, COL-R08, COL-R11)
  - idempotency: collection administration is configuration CRUD over collection, field, constraint and index metadata
- Contract `records_api` [http] api_client -> records (REC-R01, REC-R02, REC-R03, REC-R05, REC-R06, REC-R08, REC-R09, REC-R10)
  - idempotency: mutations accept an idempotency key scoped to the principal; retries within 24 hours replay the stored result per REC-R09
- Contract `record_access_rules` [http] access-rules -> records (RUL-R01, RUL-R03, RUL-R04, RUL-R07, RUL-R09, RUL-R10, RUL-R12)
  - idempotency: resolved record scopes are filter trees evaluated per request; no stored effect to replay
- Contract `permission_resolution` [http] permissions -> records -> collections -> users (PER-R01, PER-R04, PER-R05, PER-R06, PER-R09, PER-R10, PER-R11)
  - idempotency: access is resolved per principal plus subjects per PER-R06 with cached reads per PER-R07
- Contract `user_admin` [http] api_client -> users (USR-R01, USR-R02, USR-R06, USR-R07, USR-R08, USR-R09)
  - idempotency: administration actions serialize inside a transaction locking the user row per USR-R04

---
Gate status: OK
