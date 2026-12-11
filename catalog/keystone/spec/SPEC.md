# Spec (generated; do not edit)

**Headless TypeScript CMS framework that turns declarative list and field config into a Prisma database schema, a GraphQL API and a React admin UI.**  (size M)

**Users:** developer: Engineer who defines lists, fields, access rules, hooks and auth in the Keystone config; end_user: Authenticated item (for example a user or member) identified by session and item id; api_client: External consumer calling the auto-generated GraphQL API with queries and mutations; admin_user: Authenticated user operating the generated admin UI within their access rules

**Scope:** declarative list and field configuration generating Prisma schema, GraphQL types and admin metadata; list, item and field level access control evaluated against request context; auto-generated GraphQL queries and mutations with filters, ordering, pagination and nested relationship mutations; authentication via password identity field and JWT or stored session strategies; database layer supporting sqlite, postgresql and mysql providers through Prisma

**Out of scope:** the generated React admin UI internals beyond its metadata contract; cloudinary and document-renderer satellite packages; Keystone Cloud hosting, telemetry service and commercial offerings; authentication providers other than the built-in password/session flow; multi-tenancy, billing and marketplace features

## lists-fields (KEY) - Declarative list and field configuration that generates database schema, GraphQL types and admin metadata for a Keystone application.
- **List**: key, fields, hooks, access, graphql, db, ui, isSingleton, isDisabled
- **Field**: path, type, validation, dbField, graphql, access, hooks, isIndexed, isUnique
- **Relationship**: list, ref, many, manyRelation
- **Database**: provider, url, schema
- States List: configured -> initialised -> disabled
- States Field: configured -> db-bound
- `KEY-R01` Each list has a unique key and a field map where each field path declares a type plus optional validation, db, graphql, access, hooks and ui configuration.
- `KEY-R02` Field types cover scalars, select and multiselect, relationships, virtual fields, password and custom field implementations, each mapped to a database field kind.
- `KEY-R03` Input validation runs before persistence on create and update operations; required constraints and custom validate functions produce per-field errors.
- `KEY-R04` List and field hooks run at defined lifecycle points around operations, validation and resolution.
- `KEY-R05` Relationship fields connect two lists through a ref and store foreign keys; many-valued relations use join semantics and can be bidirectional.
- `KEY-R06` Virtual fields compute values without a database column and may read other field values or the item context.
- `KEY-R07` A singleton list is restricted to a single record addressed by a fixed id.
- `KEY-R08` Lists and fields can be excluded from the GraphQL API and admin UI while remaining available through the internal DB API.
- `KEY-R09` UI configuration controls the label field, list columns, default sort, search fields, page size and description shown in the admin.
- `KEY-R10` Field-level isIndexed and isUnique flags translate into database indexes and unique constraints in the generated schema.
- `KEY-R11` Select and multiselect fields validate submitted values against their configured options.
- `KEY-R12` The admin UI receives list and field metadata through an admin-meta GraphQL endpoint that drives form and list rendering.
- `KEY-R13` Timestamp and audit-style fields are provided through dedicated field types rather than implicit columns.
- `KEY-R14` Custom fields implement a field-type contract covering schema printing, GraphQL input/output, validation, filters and admin components.
- `KEY-R15` Field-level access and hooks may be extended per field without modifying the list definition.

**Stories:**
- `KEY-UC01` [P1] Developer defines a list with fields and validation (KEY-R01, KEY-R02, KEY-R03, KEY-R10)
  - Given a list config with a required text field marked unique, when the schema initializes, then a unique database column and GraphQL input validation exist
  - Given an update missing a required field, when the mutation runs, then validation fails with a field-level error before persistence
- `KEY-UC02` [P1] Developer connects two lists with a relationship (KEY-R05, KEY-R06)
  - Given a post list with a many relation to tags, when posts are queried, then related tag items resolve through the relationship field
- `KEY-UC03` [P2] Developer exposes only part of a list to the API (KEY-R08, KEY-R09, KEY-R12)
  - Given a list disabled in graphql config, when the schema is generated, then no query or mutation types exist for it but the DB API still works
  - Given ui.searchFields configured, when the admin list renders, then search is limited to those fields
- `KEY-UC04` [P2] Developer uses a singleton list for site settings (KEY-R07)
  - Given a singleton list, when queried, then exactly one record with the fixed id is addressed regardless of create attempts
- `KEY-UC05` [P3] Developer implements a custom field type (KEY-R14, KEY-R15)
  - Given a custom field implementing the field contract, when a list uses it, then db column, GraphQL types, filters and admin component all come from the field implementation

## access-control (ACC) - Declarative access control evaluated at list, item, field, filter and order levels using the request context and authenticated session.
- **AccessRule**: scope, operation, result, filter
- **Context**: prisma, graphql, session, item
- **Session**: token, item_id, strategy
- `ACC-R01` Access control is declared per list for operations create, read, update, delete and query, and each rule may return a boolean or a where-filter.
- `ACC-R02` Item-level access rules are evaluated per record with the item and request context and can allow, deny or return a filter.
- `ACC-R03` Field-level access rules control read, create and update independently per field, optionally receiving the item being operated on.
- `ACC-R04` Access functions that return a where-filter constrain list queries so only matching items are visible.
- `ACC-R05` User-supplied where filters and orderBy fields are checked against field-level filter and order access before execution; violations raise errors.
- `ACC-R06` A denied query returns an empty result set and a denied mutation returns an access error rather than leaking whether the item exists.
- `ACC-R07` Access functions receive the Keystone context including the authenticated session item used to decide permissions.
- `ACC-R08` Fields declare isFilterable and isOrderable flags that gate whether they may appear in where and orderBy inputs.
- `ACC-R09` Filters traversing relationships enforce the related list's access control so inaccessible related items cannot be reached indirectly.
- `ACC-R10` Access rule evaluation results are cached per request to avoid recomputation across nested resolvers.
- `ACC-R11` An access rule may be asynchronous and may query the database through the context to make its decision.
- `ACC-R12` When no access rule is defined for an operation, the default behavior is determined by the list configuration rather than an implicit deny.

**Stories:**
- `ACC-UC01` [P1] API client queries only items they are allowed to see (ACC-R01, ACC-R04, ACC-R06, ACC-R07)
  - Given a list whose query access returns a filter on owner, when a user queries, then only their own items are returned
  - Given access denied for an item, when it is queried by id, then the result is empty or null without revealing existence
- `ACC-UC02` [P1] Field-level restrictions hide sensitive fields (ACC-R03, ACC-R05)
  - Given a salary field readable only by admins, when a non-admin queries the list, then the field is omitted or errors on explicit selection
  - Given a non-filterable field used in where, when the query runs, then a user input error is raised before hitting the database
- `ACC-UC03` [P2] Relationship traversal respects related-list access (ACC-R09)
  - Given posts related to a private author list, when posts are queried with author filters, then the related access rules still apply
- `ACC-UC04` [P3] Developer writes async access rules using context (ACC-R07, ACC-R10, ACC-R11)
  - Given an access function that queries the database, when multiple fields check access in one request, then results are cached and shared

## graphql-api (GQL) - Auto-generated GraphQL schema exposing typed queries and mutations per list with filtering, ordering, pagination and nested relationship mutations.
- **GraphQLOperation**: name, kind, args, return_type
- **FindManyArgs**: where, orderBy, take, skip, cursor
- **MutationInput**: data, where, nested_relations
- `GQL-R01` Each list enabled for GraphQL generates findMany, findOne, create, update and delete operations with typed inputs and outputs.
- `GQL-R02` findMany accepts where filters, orderBy, take, skip and cursor arguments; findOne accepts a unique where input.
- `GQL-R03` The take argument is bounded by the list's configurable maxTake; exceeding it raises a limits-exceeded error.
- `GQL-R04` The absolute value of take is compared against maxTake so negative page sizes cannot bypass the limit.
- `GQL-R05` Cursor pagination requires a unique where input and rejects relationship fields inside the cursor.
- `GQL-R06` When a cursor is used with access filters, the cursor item's visibility is verified and a hidden cursor discards the page rather than leaking position.
- `GQL-R07` Create, update and delete mutations run input validation, hooks and access control before and after persistence.
- `GQL-R08` Relationship inputs inside mutations resolve as nested mutations that connect or disconnect related items within the same operation.
- `GQL-R09` Query resolvers combine user-supplied filters with access-control filters using logical AND before executing.
- `GQL-R10` Filter inputs are generated per field type with operators such as equals, in, gt, gte, lt, lte and contains and are coerced and validated as GraphQL input.
- `GQL-R11` findOne returns null when the item does not exist or is not accessible.
- `GQL-R12` Custom GraphQL schema extensions can be composed onto the generated schema via extendGraphqlSchema.
- `GQL-R13` Operation and type names are customizable per list through graphql name configuration.

**Stories:**
- `GQL-UC01` [P1] API client lists items with filters, sort and pagination (GQL-R01, GQL-R02, GQL-R03, GQL-R09, GQL-R10)
  - Given a posts list, when queried with where, orderBy and take, then matching sorted items are returned
  - Given take above maxTake, when the query runs, then a limits-exceeded error is returned
- `GQL-UC02` [P1] API client creates and updates items through mutations (GQL-R07, GQL-R08, KEY-R03)
  - Given valid create input, when the mutation runs, then the item is persisted and returned
  - Given relationship ids in the input, when the mutation runs, then related items are connected in the same operation
- `GQL-UC03` [P2] API client paginates with cursor (GQL-R05, GQL-R06)
  - Given a cursor built from unique fields, when the next page is requested, then items after the cursor are returned
  - Given a cursor pointing to an item hidden by access control, when requested, then the page is discarded safely
- `GQL-UC04` [P3] Developer extends the generated schema (GQL-R12, GQL-R13)
  - Given an extendGraphqlSchema function, when the schema builds, then custom queries compose with the auto-generated operations

## auth-sessions (AUT) - Authentication via a password identity field and pluggable session strategies (JWT or stored) that power admin access and context.item.
- **AuthList**: list_key, identity_field, password_field, session_strategy
- **Session**: token, item_id, issued_at, expires_at, strategy
- **PasswordField**: hash, salt_cost
- States Session: issued -> valid -> expired | ended
- `AUT-R01` createAuth requires a configured getSession function, an existing list, an identity field and a password field; missing pieces throw configuration errors.
- `AUT-R02` withAuth composes the config by adding GraphQL auth mutations, a generated signin admin page and page middleware that redirects unauthorized admin access to signin.
- `AUT-R03` The password field hashes secrets with bcrypt at cost 10 and rejects secrets longer than bcrypt's 72-byte truncation limit.
- `AUT-R04` Passwords are stored only as hashes; plaintext is never persisted.
- `AUT-R05` jwtSessions issues HS256 JWTs containing the session payload with issued-at and expiration claims; the default lifetime is 8 hours.
- `AUT-R06` The session secret must be at least 32 characters or bytes and is required for JWT signing and verification.
- `AUT-R07` Session tokens are read from an Authorization Bearer header or the session cookie; invalid or expired tokens are treated as unauthenticated.
- `AUT-R08` Ending a session clears the cookie with httpOnly, secure-in-production and sameSite flags; starting a session rejects payloads that already contain iat or exp.
- `AUT-R09` storedSessions delegates session persistence to a configurable SessionStore instead of stateless JWTs.
- `AUT-R10` Authentication maps session data to a list item through the configured getAuthenticatedItemId resolver, exposed as context.item.
- `AUT-R11` The generated signin page is always public so unauthenticated users can reach it.
- `AUT-R12` Admin page middleware only redirects when access was not already allowed, preserving explicitly public admin pages.

**Stories:**
- `AUT-UC01` [P1] End user signs in with identity and password (AUT-R01, AUT-R02, AUT-R03, AUT-R04, AUT-R10)
  - Given a user list with identity and password fields, when valid credentials are submitted through the auth mutation, then a session is issued and context.item resolves to that user
  - Given an invalid password, when sign-in is attempted, then authentication fails without revealing which field was wrong
- `AUT-UC02` [P1] Visitor accesses the admin without a session (AUT-R02, AUT-R11, AUT-R12)
  - Given no valid session, when an admin page is requested, then the user is redirected to the generated signin page
  - Given the signin page itself, when requested, then it is served without redirect
- `AUT-UC03` [P2] API client uses a JWT bearer token (AUT-R05, AUT-R06, AUT-R07, AUT-R08)
  - Given a signed JWT with valid iat and exp, when sent as Bearer token, then the session resolves; when expired or malformed, then the request is unauthenticated
  - Given sign-out, when the session ends, then the cookie is cleared with secure flags
- `AUT-UC04` [P3] Developer chooses stored sessions for revocation (AUT-R09)
  - Given storedSessions configured with a SessionStore, when a session starts, then the token is persisted server-side and can be revoked by the store

## data-layer (DAT) - Database abstraction that prints a Prisma schema from list definitions, supports sqlite/postgresql/mysql providers and exposes a typed DB API to resolvers.
- **Database**: provider, url, schema_name
- **PrismaSchema**: models, enums, relations
- **DbAPI**: list_key, delegate
- States Database: configured -> schema-printed -> migrated -> ready
- `DAT-R01` The db.provider config must be one of sqlite, postgresql or mysql; any other value fails configuration with a type error.
- `DAT-R02` Keystone generates a Prisma schema by printing models, enums and relations derived from the initialized lists and fields.
- `DAT-R03` Relationship fields translate into Prisma relation fields with referential actions determined by the relationship configuration.
- `DAT-R04` Schema changes are applied through the Prisma CLI migrate or db push flow driven by the printed schema.
- `DAT-R05` The context exposes a typed DB API (context.db) with per-list delegates used internally by resolvers and access control.
- `DAT-R06` Database connectivity is configured through provider plus a connection url or datasource options in the Keystone config.
- `DAT-R07` Field db configuration can override the column name and native type mapping for a field.
- `DAT-R08` Multi-valued relationships use join tables generated from the relationship definitions.
- `DAT-R09` The same list configuration produces equivalent schemas across all supported providers, abstracting provider-specific types.

**Stories:**
- `DAT-UC01` [P1] Developer configures a database provider and initializes the schema (DAT-R01, DAT-R02, DAT-R06)
  - Given db.provider sqlite and a url, when Keystone initializes, then a Prisma schema is printed and the database is reachable
  - Given an unsupported provider, when config loads, then a type error is raised
- `DAT-UC02` [P1] Schema evolves as lists change (DAT-R02, DAT-R04, DAT-R08)
  - Given a new field added to a list, when migrations run, then the printed schema includes the column and the migration applies it
  - Given a many relationship, when the schema prints, then a join table is generated
- `DAT-UC03` [P2] Internal code uses the DB API directly (DAT-R05)
  - Given an access function needing related data, when it queries context.db, then it uses the same Prisma-backed delegate as resolvers

## Non-functional
- `NF01` GraphQL take is bounded by a configurable maxTake to prevent unbounded result sets.
- `NF02` Access rule evaluation results are cached per request to avoid repeated computation.
- `NF03` Session secrets must be at least 32 characters or bytes for JWT signing.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 286ddd812e7868091c1b7b2de57e4d1b1e846fcc on branch main of the keystonejs/keystone monorepo; coverage is partial.
- `A02` Only packages/core and packages/auth were extracted; satellite packages like cloudinary and document-renderer are out of scope.
- `A03` Keystone 6 treats the database as single-provider per deployment; no multi-database or multi-tenant isolation is modeled.

## Constraints
- **team**: keystonejs/keystone upstream community
- **deadline**: na: continuously developed framework on the main branch
- **budget_monthly**: na: open-source framework without a hosting budget
- **infra_allowed**: ['single Node.js process serving the generated GraphQL API and admin UI', 'SQLite, PostgreSQL or MySQL database via Prisma', 'any host that can run a long-lived Node.js server']
- **infra_forbidden**: ['multi-database or multi-tenant isolation beyond access rules', 'serverless execution without a persistent database connection']

## Technical plan
- **backend**: Node.js/TypeScript monorepo; packages/core builds config, GraphQL schema and resolvers; packages/auth adds password/session auth
- **api**: GraphQL served over Express (@apollo/server + @as-integrations/express5) with generated queries and mutations per list
- **orm**: Prisma schema generated at runtime from list/field config; context.db exposes typed per-list delegates
- **database**: SQLite, PostgreSQL or MySQL selected via db.provider and a Prisma connection url
- **admin_ui**: React admin application driven by the admin-meta GraphQL endpoint (out of extraction scope)
- `D01` Generate the Prisma schema and the GraphQL schema from the same declarative list/field configuration
  - because: DAT-R02 and GQL-R01 require one source of truth so database columns, GraphQL types and admin metadata cannot drift apart
  - rejected: hand-written per-list database models and GraphQL resolvers
  - accepted_loss: schema changes depend on the Prisma migrate/db push flow rather than incremental DDL (DAT-R04)
  - revisit_when: a provider or ORM other than Prisma is required
- `D02` Enforce access control inside generated resolvers by AND-combining user filters with access-rule where-filters before execution
  - because: ACC-R04, ACC-R09 and GQL-R09 require denied items to be invisible even when callers supply their own where/orderBy inputs
  - rejected: post-fetch filtering in resolvers or relying on clients to respect permissions
  - accepted_loss: access functions may issue extra queries; mitigated by per-request caching (ACC-R10)
  - revisit_when: filter pushdown cannot express a required rule for a supported provider
- `D03` Support two session strategies: stateless HS256 JWTs and a pluggable stored SessionStore
  - because: AUT-R05 and AUT-R09 reflect the upstream dual model where jwtSessions and storedSessions share the same auth surface
  - rejected: a single session persistence mechanism for all deployments
  - accepted_loss: operators must choose and configure one strategy; tokens are opaque to the server in stored mode
  - revisit_when: a third session backend (for example Redis-backed) is added upstream
- `D04` Hash passwords with bcrypt at cost 10 and never persist plaintext
  - because: AUT-R03 and AUT-R04 require salted slow hashing compatible with existing hash verification
  - rejected: storing reversible encrypted passwords or using a faster unsalted hash
  - accepted_loss: bcrypt's 72-byte input limit truncates longer secrets
  - revisit_when: a password KDF migration (argon2) is adopted upstream

## Data model
- **List**: key, fields, hooks, access, graphql, db, ui, isSingleton, isDisabled
  - fields -> Field (one-to-many)
  - fields -> Relationship (one-to-many)
- **Field**: path, type, validation, dbField, graphql, access, hooks, isIndexed, isUnique
- **Relationship**: list, ref, many, manyRelation
  - list -> List (many-to-one)
  - ref -> List (many-to-one)
- **AccessRule**: scope, operation, result, filter
- **Context**: prisma, graphql, session, item
- **Session**: token, item_id, strategy, issued_at, expires_at
- **AuthList**: list_key, identity_field, password_field, session_strategy
  - list_key -> List (many-to-one)
- **PasswordField**: hash, salt_cost
- **Database**: provider, url, schema_name, schema
- **PrismaSchema**: models, enums, relations
- **DbAPI**: list_key, delegate
  - list_key -> List (many-to-one)
- **GraphQLOperation**: name, kind, args, return_type
- **FindManyArgs**: where, orderBy, take, skip, cursor
- **MutationInput**: data, where, nested_relations

## Contracts
- Contract `generated-graphql-api` [http] graphql-api -> external API clients (G, Q, L, -, R, 0, 1,  , G, Q, L, -, R, 0, 2,  , G, Q, L, -, R, 0, 3,  , G, Q, L, -, R, 0, 7,  , G, Q, L, -, R, 0, 9,  , G, Q, L, -, R, 1, 1)
  - idempotency: na: queries are read-only; mutations apply caller-supplied input once per request
- Contract `session-authentication` [http] auth-sessions -> external API clients (A, U, T, -, R, 0, 5,  , A, U, T, -, R, 0, 6,  , A, U, T, -, R, 0, 7,  , A, U, T, -, R, 0, 8,  , A, U, T, -, R, 1, 0)
  - idempotency: na: stateless JWT or stored-session lookup per request; no replay semantics
- Contract `admin-ui-metadata` [screen] lists-fields -> admin browser UI (K, E, Y, -, R, 0, 9,  , K, E, Y, -, R, 1, 2,  , G, Q, L, -, R, 1, 3)
  - idempotency: na: metadata is regenerated per request from list config
- Contract `prisma-schema-generation` [job] data-layer -> Prisma CLI (D, A, T, -, R, 0, 2,  , D, A, T, -, R, 0, 3,  , D, A, T, -, R, 0, 4,  , D, A, T, -, R, 0, 8)
  - idempotency: schema printing is deterministic for identical list config; migrate applies pending diffs once
  - on_failure: migrate/db push exits non-zero and the deployment keeps the previous schema until rerun

---
Gate status: OK
