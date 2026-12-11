# Spec (generated; do not edit)

**Open platform for internal developer portals - a software catalog plus scaffolder templates and plugins - giving engineering orgs a single source of truth for their software.**  (size L)

**Users:** developer: Engineer who browses the catalog, reads docs and scaffolds new services from templates; catalog-admin: Maintainer who defines catalog-info descriptors, locations and ingestion sources; portal-admin: Operator who configures auth providers, permission policies and plugins

**Scope:** Catalog entities (Component, API, Resource, System, Domain, Group, User, Location) defined by catalog-info.yaml descriptors; Ingestion of descriptors from locations (git repos, URLs) via processors into the catalog database; Relations between entities (ownership, dependency, API provided/consumed); Software templates and the scaffolder that turns template parameters into new projects; Permission framework with policy rules controlling entity visibility and actions; Search across catalog entities backed by pluggable search backends

**Out of scope:** TechDocs documentation rendering internals; Kubernetes/deployment plugins and other domain-specific plugins; The example app's full UI design system; Commercial/backstage.io hosted services

## catalog (CAT) - Software catalog - entities defined by catalog-info.yaml, ingested from locations and stitched into a graph.
- **CatalogEntity**: kind, namespace, name, metadata, spec, relations, status
- **Location**: type, target, presence
- **Descriptor**: apiVersion, kind, metadata, spec
- States CatalogEntity: registered -> processed -> discoverable | failed
- `CAT-R01` Every catalog entity is identified by apiVersion, kind, namespace and metadata.name, forming a unique ref.
- `CAT-R02` Core kinds include Component, API, Resource, System, Domain, Group, User and Location; custom kinds are allowed via models.
- `CAT-R03` Entities are declared as YAML descriptors (catalog-info.yaml) in source repositories or remote locations.
- `CAT-R04` Locations are registered in the catalog and periodically ingested by the catalog backend.
- `CAT-R05` Ingestion runs processors that emit entities; the stitching step merges them into the catalog database.
- `CAT-R06` Entities carry relations (e.g., Component ownedBy Group, API providedBy Component) that form the catalog graph.
- `CAT-R07` An entity's processing status tracks success or failure; a failed entity keeps its last good state visible.
- `CAT-R08` Refreshing a location re-ingests its descriptors and updates or removes entities no longer emitted.
- `CAT-R09` Entities not emitted by any processor are garbage-collected from the catalog on the next full refresh.
- `CAT-R10` Entity metadata (name, description, tags, links, annotations) is validated against the kind's schema.
- `CAT-R11` Catalog entities can be read, edited and validated through the catalog API.
- `CAT-R12` Descriptors may reference external data (e.g., from files or APIs) resolved during processing.

**Stories:**
- `CAT-UC01` [P1] Developer defines a service in catalog-info.yaml and it appears in the portal (CAT-R01, CAT-R03, CAT-R04, CAT-R05, CAT-R06)
  - Given a repo with catalog-info.yaml declaring a Component owned by a Group, when the location is ingested, then the component appears linked to its owner
- `CAT-UC02` [P1] Catalog admin refreshes a location after descriptor changes (CAT-R08, CAT-R09)
  - Given a location whose descriptors changed, when it is refreshed, then entities are updated and stale ones removed
- `CAT-UC03` [P2] Developer edits an entity through the catalog (CAT-R10, CAT-R11)
  - Given an entity, when a permitted user edits its metadata, then the change is validated and persisted

## templates (TPL) - Software templates and scaffolder - parameterized project generation published to the catalog.
- **Template**: kind, namespace, name, spec_parameters, spec_steps, owner
- **ScaffolderAction**: id, template, inputs, outputs, integration
- **ScaffoldTask**: id, template, parameters, status, workspace
- States ScaffoldTask: created -> running -> succeeded | failed | cancelled
- `TPL-R01` A Template is a catalog entity describing parameterized steps that generate a new project.
- `TPL-R02` Template parameters declare name, type, description, required flag and default values; required params must be supplied.
- `TPL-R03` Scaffolding runs a sequence of registered actions (fetch template, render files, publish to git, register in catalog).
- `TPL-R04` Actions are pluggable integrations (GitHub, GitLab, cookiecutter, etc.) resolved by id at runtime.
- `TPL-R05` A dry-run executes the template without publishing side effects, letting users preview generated files.
- `TPL-R06` On success, generated content is pushed to a target repository and the new entity may be registered in the catalog.
- `TPL-R07` Scaffolder tasks run in isolated workspaces and stream step logs to the user.
- `TPL-R08` Tasks expose status transitions from creation through running to a terminal state.
- `TPL-R09` Template steps can be conditional on parameter values.
- `TPL-R10` Scaffolder actions receive parameters and secrets via templating; secrets are not exposed in logs.
- `TPL-R11` A failed task reports which step failed and preserves logs for debugging.
- `TPL-R12` Templates and tasks are namespaced like other catalog entities.

**Stories:**
- `TPL-UC01` [P1] Developer scaffolds a new service from a template (TPL-R01, TPL-R02, TPL-R03, TPL-R06)
  - Given a template with required parameters, when the developer submits valid values, then a new project is created in the target repo
- `TPL-UC02` [P1] Developer previews a template with dry-run (TPL-R05, TPL-R07)
  - Given a template, when the developer runs a dry-run, then generated files are shown without side effects
- `TPL-UC03` [P2] Failed scaffolding shows the failing step (TPL-R08, TPL-R11)
  - Given a template whose publish step fails, when the task ends, then the UI shows the failed step and logs

## permissions (PERM) - Authorization - permission framework with policy rules gating catalog and plugin actions per user.
- **PermissionPolicy**: plugin, resource_type, rule, effect
- **PermissionRule**: name, resource_type, apply_condition, queries
- **UserIdentity**: user_entity_ref, ownership_entity_refs
- `PERM-R01` Authorization decisions are made by permission policies contributed by plugins, not hardcoded checks.
- `PERM-R02` A policy maps rules to resources; each rule can allow or deny an action on a resource type.
- `PERM-R03` Rules can apply conditions over entity ownership (isEntityOwner, isEntityKind) and relations.
- `PERM-R04` Every protected backend endpoint evaluates the applicable permission rules server-side.
- `PERM-R05` Catalog read permission can be conditioned on entity kind, owner or namespace.
- `PERM-R06` Catalog write permission (create/update/delete entities and locations) is checked per operation.
- `PERM-R07` Users and groups are catalog entities, so policies can target them by entity ref.
- `PERM-R08` A user's ownership is derived from relations in the catalog graph (e.g., ownedBy, memberOf).
- `PERM-R09` When no policy allows an action, access is denied by default.
- `PERM-R10` Permission conditions can query the catalog graph to decide based on related entities.
- `PERM-R11` The UI hides or disables actions the user cannot perform, but the backend still enforces.
- `PERM-R12` Permission evaluation is per-request using the authenticated identity; guests have minimal rights.

**Stories:**
- `PERM-UC01` [P1] Developer sees only entities they are allowed to view (PERM-R01, PERM-R04, PERM-R05, PERM-R08)
  - Given a policy allowing catalog read only for owned entities, when a user browses the catalog, then only permitted entities are returned
- `PERM-UC02` [P1] Catalog admin restricts who can create locations (PERM-R02, PERM-R06, PERM-R09)
  - Given a location-create rule limited to admins, when a developer tries to register a location, then the request is denied
- `PERM-UC03` [P2] UI reflects permissions (PERM-R11)
  - Given a user without edit rights on an entity, when viewing its page, then edit actions are hidden or disabled

## search (SRCH) - Search - indexed catalog entities searchable through pluggable search backends and collators.
- **SearchDocument**: type, namespace, name, title, text, facets
- **SearchBackend**: type, index, collator
- **SearchQuery**: term, filters, pagination
- `SRCH-R01` Catalog entities are converted into search documents carrying title, text and facets.
- `SRCH-R02` Search is delegated to a configured search backend (PostgreSQL, Elasticsearch, etc.).
- `SRCH-R03` Queries support free-text terms plus filters on facets such as kind and namespace.
- `SRCH-R04` Results are paginated and can be sorted by relevance or fields.
- `SRCH-R05` Multiple sources can be collated into a single result set by a collator.
- `SRCH-R06` Search results respect catalog permissions; users only see entities they may read.
- `SRCH-R07` Documents are re-indexed when the underlying catalog entity changes.
- `SRCH-R08` Queries with no matches return an empty result set, not an error.
- `SRCH-R09` Search backends are pluggable modules configured at startup.
- `SRCH-R10` Facets expose filterable attributes like entity kind, namespace and owner.

**Stories:**
- `SRCH-UC01` [P1] Developer finds a service by name (SRCH-R01, SRCH-R02, SRCH-R03, SRCH-R04)
  - Given indexed catalog entities, when the developer searches 'payment', then matching components are listed with facets
- `SRCH-UC02` [P1] Search respects permissions (SRCH-R06)
  - Given a private entity, when an unauthorized user searches, then it does not appear in results
- `SRCH-UC03` [P2] Results combine multiple sources (SRCH-R05, SRCH-R08)
  - Given catalog and techdocs sources, when a query matches both, then results are merged in one list

## Non-functional
- `NF01` Catalog queries and entity pages respond interactively; the catalog backend serves thousands of entities per portal.
- `NF02` Ingestion is incremental and resumable; a failed location does not corrupt the rest of the catalog.
- `NF03` Permission checks run server-side on every protected catalog operation; the UI only reflects them.

## Assumptions (assumed, not confirmed)
- `A01` Coverage is partial - only core catalog, scaffolder, permissions and search are specified; the plugin ecosystem is summarized.
- `A02` Auth providers are pluggable (guest, GitHub, OIDC, etc.); only the provider contract is specified.

## Constraints
- **team**: upstream community (backstage/backstage), CNCF-incubating open-source project
- **deadline**: na: community project with no delivery deadline
- **budget_monthly**: na: free self-hosted software; no commercial budget
- **infra_allowed**: ['node.js backend with sqlite, postgres or mysql via knex', 'single-node docker deployment', 'git repositories and plain URLs as descriptor sources', 'optional elasticsearch search backend', 'optional kubernetes manifests for deployment']
- **infra_forbidden**: ['kafka', 'service-mesh']

## Technical plan
- **backend**: Node.js backend plugin system (backend-defaults) exposing catalog, scaffolder, search and permission APIs
- **database**: Knex migrations over SQLite, PostgreSQL or MySQL chosen at deploy time
- **catalog**: catalog-info.yaml descriptors ingested from registered Locations by processors plus a stitching step
- **search**: pluggable search backends; PostgreSQL default, optional Elasticsearch module
- **scaffolder**: isomorphic-git and filesystem actions executing template steps in isolated workspaces
- **auth**: pluggable auth providers (guest, GitHub, OIDC, SAML, etc.) resolved per deployment
- **permissions**: permission framework evaluating plugin-contributed policies server-side per request
- **frontend**: React SPA assembled from frontend plugins
- `D01` Everything ships as backend/frontend plugins over a minimal core
  - because: the plugin ecosystem is the product model and keeps the core deployable per constraints.infra_allowed
  - rejected: a monolithic fixed feature set
  - accepted_loss: a plugin compatibility matrix to maintain across versions
  - revisit_when: plugin API churn prevents ecosystem growth
- `D02` catalog-info.yaml descriptors in git repositories are the single source of truth, ingested incrementally
  - because: NF02 requires resumable ingestion and CAT-R03 fixes the descriptor format; git-native flow fits engineering orgs
  - rejected: UI-first catalog editing as the source of truth
  - accepted_loss: entities are only as fresh as the last ingest (CAT-R07)
  - revisit_when: near-real-time catalog freshness becomes a requirement
- `D03` Knex query builder over SQLite, PostgreSQL or MySQL instead of an opinionated ORM
  - because: backend-defaults DatabaseManager supports all three per constraints.infra_allowed
  - rejected: a single-database ORM
  - accepted_loss: schema migrations and raw SQL live in backend-defaults
  - revisit_when: one database backend is dropped upstream
- `D04` Search behind a pluggable backend interface with PostgreSQL as default and Elasticsearch optional
  - because: constraints.infra_allowed marks Elasticsearch optional; SRCH-R02/R09 require backend interchangeability
  - rejected: a hard dependency on Elasticsearch
  - accepted_loss: relevance and facet features vary per backend
  - revisit_when: Postgres search cannot meet relevance requirements

## Data model
- **CatalogEntity**: kind, namespace, name, metadata, spec, relations, status
  - descriptor -> Descriptor (many-to-one)
  - location -> Location (many-to-one)
  - relations -> CatalogEntity (many-to-many)
  - entityRef -> SearchDocument (one-to-many)
  - ownership_entity_refs -> UserIdentity (one-to-many)
- **Location**: type, target, presence
  - location -> CatalogEntity (one-to-many)
  - location -> Descriptor (one-to-many)
- **Descriptor**: apiVersion, kind, metadata, spec
  - entity -> CatalogEntity (one-to-one)
- **PermissionPolicy**: plugin, resource_type, rule, effect
  - rule -> PermissionRule (many-to-one)
- **PermissionRule**: name, resource_type, apply_condition, queries
- **UserIdentity**: user_entity_ref, ownership_entity_refs
  - user_entity_ref -> CatalogEntity (many-to-one)
  - ownership_entity_refs -> CatalogEntity (many-to-many)
- **SearchDocument**: type, namespace, name, title, text, facets
  - entityRef -> CatalogEntity (many-to-one)
  - backend -> SearchBackend (many-to-one)
- **SearchBackend**: type, index, collator
- **SearchQuery**: term, filters, pagination
- **Template**: kind, namespace, name, spec_parameters, spec_steps, owner
  - entity -> CatalogEntity (one-to-one)
  - template -> ScaffolderAction (one-to-many)
  - template -> ScaffoldTask (one-to-many)
- **ScaffolderAction**: id, template, inputs, outputs, integration
  - template -> Template (many-to-one)
- **ScaffoldTask**: id, template, parameters, status, workspace
  - template -> Template (many-to-one)

## Contracts
- Contract `catalog-ingestion` [job] catalog -> search (CAT-R04, CAT-R05, CAT-R07, CAT-R08, CAT-R09)
  - idempotency: re-ingesting a location updates or removes entities idempotently (CAT-R08, CAT-R09)
  - on_failure: a failed location keeps its last good entities and records processing status (CAT-R07, NF02)
- Contract `descriptor-fetch` [http] catalog -> git repositories (CAT-R03, CAT-R04, CAT-R12)
  - idempotency: location reads are repeatable fetches of descriptor files (CAT-R03, CAT-R12)
  - on_failure: fetch failure marks the location's entities with error status; other locations continue (NF02)
- Contract `catalog-api` [http] catalog -> permissions -> web browsers (CAT-R01, CAT-R10, CAT-R11)
  - idempotency: entity reads are idempotent; writes are validated then persisted (CAT-R10, CAT-R11)
- Contract `permission-evaluation` [http] permissions -> catalog -> templates -> search (PERM-R01, PERM-R04, PERM-R09, PERM-R11, PERM-R12)
  - idempotency: decisions are per-request evaluations over the authenticated identity (PERM-R04, PERM-R12)
- Contract `search-api` [http] search -> web browsers (SRCH-R02, SRCH-R03, SRCH-R04, SRCH-R06)
  - idempotency: queries are read-only with pagination; results filtered by read permission (SRCH-R03, SRCH-R06)
- Contract `search-indexing` [event] catalog -> search (SRCH-R01, SRCH-R07)
  - idempotency: documents re-indexed on entity change; repeat indexing converges to same document (SRCH-R07)
  - on_failure: indexing failure leaves stale documents until next entity change; queries still serve last index
- Contract `scaffolder-run` [job] templates -> git hosting providers (TPL-R03, TPL-R05, TPL-R06, TPL-R07, TPL-R08, TPL-R11)
  - idempotency: dry-run performs no side effects; real runs publish once per task (TPL-R05, TPL-R06)
  - on_failure: failed tasks preserve step logs and report the failing step (TPL-R11)
- Contract `auth-providers` [http] permissions -> OIDC/SAML identity providers (PERM-R12)
  - idempotency: sign-in flows are per-request; guest provider needs no external call

---
Gate status: OK
