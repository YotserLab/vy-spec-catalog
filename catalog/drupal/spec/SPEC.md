# Spec (generated; do not edit)

**Open-source content management framework where administrators build sites from content types, vocabularies, roles and modules, and editors publish moderated content through configurable workflows.**  (size L)

**Users:** administrator: Site builder with the administrator role; granted every permission including module, theme, user and permission management; editor: Content role granted node and taxonomy permissions per content type and vocabulary, including workflow transitions; author: Content role that can create and edit own content but not publish or delete others'; anonymous: Visitor without an account; only public content and permissions granted to the anonymous role; authenticated: Any logged-in user; baseline role every account holds in addition to assigned roles; module_code: Enabled module code executing via Drupal's hook system; can implement hooks, alters and plugins in-process

**Scope:** nodes as fieldable entities, content types as bundles, publish flag, sticky/promoted flags, revisions and default revision handling; path aliases mapping source paths to SEO-friendly aliases per language; editorial workflows with named states, published/default_revision flags and named transitions plus per-transition permissions; vocabularies with three hierarchy modes and terms with parent, weight and description; user accounts with active/blocked status, roles as permission bundles, granular per-bundle permissions and four account cancellation methods; module enablement with dependency resolution, the hook/alter/plugin extension system, config entities with YAML sync and cron

**Out of scope:** rendering, themes, layouts and the admin interface (Claro/Gin) behavior; the Views module's query builder and listing UI internals; contrib modules (Scheduler, paragraphs, webform) and distribution specifics; JSON:API and REST resource schemas beyond their existence as API surfaces; update.php database update hooks and install profile details; media, file and image field pipelines beyond their entity status

## content (NOD) - Nodes as fieldable entities, content types as config bundles, publish/sticky/promoted flags, revision handling, node access grants and path aliases.
- **Node**: nid, vid, type, title, status, promote, sticky, uid, created, changed, revision_log
- **NodeType**: type, name, new_revision, preview_mode, display_submitted
- **PathAlias**: source, alias, langcode
- States Node: unpublished -> published -> unpublished
- `NOD-R01` Every node belongs to a content type, which is a config entity (bundle) carrying label, description, new_revision default and display settings.
- `NOD-R02` Node status is a boolean published flag; promote controls front-page listing and sticky controls pinned ordering, neither carries access meaning.
- `NOD-R03` A node save creates a new revision when the bundle's new_revision setting or the revision option is set; otherwise the existing revision is updated in place.
- `NOD-R04` Exactly one revision per node is the default revision, and it is the revision resolved by canonical URLs and listings.
- `NOD-R05` Any node view requires the 'access content' permission; unpublished nodes additionally need 'view own unpublished content' for the owner or 'view any unpublished content' for others.
- `NOD-R06` Revision view, update and delete are governed by per-bundle revision permissions such as 'view all revisions' or 'revert all revisions', with 'administer nodes' as override.
- `NOD-R07` Modules write per-bundle access rules into node_access grants; the 'bypass node access' permission skips grant checks but never revision permission checks.
- `NOD-R08` Creating a node of a bundle requires 'create <bundle> content'; editing requires 'edit own' or 'edit any <bundle> content' depending on ownership.
- `NOD-R09` Deleting a node requires 'delete own' or 'delete any <bundle> content' and removes its revisions with it.
- `NOD-R10` Path aliases are entities mapping an internal source path to an alias per language; the alias manager resolves incoming request paths back to source paths.
- `NOD-R11` The node author uid defaults to the current user and the revision author revision_uid defaults to the node owner when unset.
- `NOD-R12` Access checks are cached per user and per permissions hash; changing a user's roles invalidates the hash and rebuilds decisions.
- `NOD-R13` Node access grant tables can be rebuilt via node_access_rebuild after permission changes so stale grants do not linger.

**Stories:**
- `NOD-UC01` [P1] Editor publishes an article (NOD-R01, NOD-R02, NOD-R03, NOD-R08)
  - Given an editor with 'edit any article content', when they save a node of type article with status 1, then a published node and a new default revision are stored
  - Given a bundle without new_revision, when the node is edited, then the existing revision is updated rather than creating a new one
- `NOD-UC02` [P1] Anonymous visitor views published content only (NOD-R05, NOD-R07)
  - Given a published node, when an anonymous user requests it, then access is allowed via 'access content'
  - Given an unpublished node owned by someone else, when requested, then access is denied without 'view any unpublished content'
- `NOD-UC03` [P2] Author edits own draft while another drafts exist (NOD-R05, NOD-R08, NOD-R11)
  - Given an author, when they edit their own unpublished node, then 'view own unpublished content' and 'edit own' permissions allow it
  - Given the same author on another user's unpublished node, when they request it, then access is denied
- `NOD-UC04` [P3] SEO-friendly URL via path alias (NOD-R10)
  - Given a node at /node/42, when an alias /about-us is created, then requests to /about-us resolve to the node

## moderation (MOD) - Editorial workflows — configurable states with published and default_revision flags, named transitions and per-transition permission checks on moderated entities.
- **Workflow**: id, label, type, states, transitions, default_moderation_state
- **WorkflowState**: id, label, published, default_revision, weight
- **WorkflowTransition**: id, label, from_states, to_state, weight
- **ContentModerationState**: content_entity_type, content_entity_id, content_entity_revision_id, moderation_state, workflow
- States ContentModerationState: draft -> published | archived -> draft | published
- `MOD-R01` A workflow is a config entity of a workflow type plugin; the content_moderation type adds states carrying published and default_revision flags plus named transitions.
- `MOD-R02` Each workflow state declares a published flag deciding public visibility and a default_revision flag deciding which revision faces the public.
- `MOD-R03` Each transition declares a label, one or more from states and exactly one to state; transitions are the only permitted state changes.
- `MOD-R04` Every moderated entity revision gets a ContentModerationState record keyed by entity type, entity ID and revision ID.
- `MOD-R05` A workflow must retain at least one required state; removing the last one is rejected.
- `MOD-R06` A newly moderated entity starts in the workflow's default_moderation_state.
- `MOD-R07` Applying a transition requires the transition's own permission; state transition validation rejects users lacking it.
- `MOD-R08` The moderation state attached to the default revision drives the entity's published status; non-published states map to unpublished.
- `MOD-R09` Creating a new draft from a published state produces a non-default revision so the live version remains until the draft is published.
- `MOD-R10` The moderation_state base field on the entity mirrors the current state ID for querying and access checks.

**Stories:**
- `MOD-UC01` [P1] Editor moves an article through the editorial workflow (MOD-R03, MOD-R07, MOD-R08)
  - Given a node in draft state, when an editor applies the publish transition, then the moderation state becomes published and the node status becomes published
  - Given a user without the transition permission, when they attempt the same transition, then it is rejected
- `MOD-UC02` [P1] Author creates a new draft without disturbing the live page (MOD-R02, MOD-R09)
  - Given a published node, when a new draft revision is created, then the previous revision stays the default until the draft is published
- `MOD-UC03` [P2] Administrator defines a custom workflow (MOD-R01, MOD-R05)
  - Given a new workflow with custom states, when saved, then it can be attached to content types
  - Given a workflow whose last required state is removed, when saved, then it is rejected
- `MOD-UC04` [P3] Moderated content queue lists pending states (MOD-R04, MOD-R10)
  - Given moderated nodes, when the moderation view loads, then each row shows the state of its default revision

## taxonomy (TRM) - Vocabularies as config entities with three hierarchy modes and terms carrying name, description, parent and weight.
- **Vocabulary**: vid, name, description, weight, hierarchy
- **Term**: tid, vid, name, description, parent, weight
- `TRM-R01` A vocabulary is a config entity carrying name, description, weight and a hierarchy mode where 0 disables parents, 1 allows a single parent and 2 allows multiple parents.
- `TRM-R02` A term requires a name; description and weight are optional fields used for display and ordering.
- `TRM-R03` Terms without parents are stored as mandatory children of the virtual root with parent target_id 0.
- `TRM-R04` The vocabulary hierarchy mode constrains the parent field; modes below the configured level reject or ignore parent assignments.
- `TRM-R05` Deleting a term removes it from its children's parent lists; a child left with no parents is deleted as well.
- `TRM-R06` Term names are not unique; the same name may repeat inside a vocabulary and term identity is the numeric tid.
- `TRM-R07` Term weight controls ordering in selects and trees, and vocabulary weight orders vocabularies in administration lists.
- `TRM-R08` Vocabulary management generates per-vocabulary permissions such as 'create terms in <vid>', 'edit terms in <vid>' and 'delete terms in <vid>', plus revision permissions when revisions are enabled.
- `TRM-R09` 'administer taxonomy' grants full vocabulary and term management; 'access taxonomy overview' gates the overview page.
- `TRM-R10` Terms are fieldable: modules attach fields to the taxonomy_term entity and values are stored per term.

**Stories:**
- `TRM-UC01` [P1] Editor organizes content with a hierarchical vocabulary (TRM-R01, TRM-R04, TRM-R07)
  - Given a vocabulary with hierarchy 1, when a term is given one parent, then the parent reference is stored
  - Given the same vocabulary, when a term is given two parents, then the extra parents are rejected or ignored
- `TRM-UC02` [P1] Editor deletes a parent term (TRM-R05)
  - Given a term with children, when it is deleted, then children lose that parent and those left parentless are deleted too
- `TRM-UC03` [P2] Editor with per-vocabulary permissions manages one vocabulary only (TRM-R08, TRM-R09)
  - Given 'edit terms in tags' but not 'administer taxonomy', when editing a term in tags, then it is allowed while other vocabularies stay protected

## users (USR) - User accounts with active/blocked status, roles as permission bundles, granular per-module permissions, registration modes and four cancellation methods.
- **User**: uid, name, mail, status, timezone, langcode, roles, init
- **Role**: id, label, is_admin, permissions
- **UserSettings**: register, verify_mail, cancel_method, anonymous_name
- States User: active -> blocked
- `USR-R01` A user account requires a unique name of at most 60 characters and a valid unique email address.
- `USR-R02` The status field is boolean — 1 active, 0 blocked; blocked users cannot authenticate but their content attribution remains.
- `USR-R03` Every logged-in user implicitly holds the 'authenticated' role and logged-out requests are treated as 'anonymous'.
- `USR-R04` Roles are config entities bundling permission strings; a user can hold multiple roles and effective permissions are the union across them.
- `USR-R05` A role flagged is_admin (the administrator role) is granted every permission defined by all installed modules.
- `USR-R06` Permissions are declared per module in .permissions.yml as machine names such as 'edit any article content' and 'bypass node access'.
- `USR-R07` The registration setting offers administrators only, visitors self-register, or visitors pending administrative approval; visitor registration can require email verification via verify_mail.
- `USR-R08` Account cancellation supports four methods — block keeping content, block and unpublish content, delete account reassigning content to the anonymous user, or delete account and content (admin-only).
- `USR-R09` One-time login and password reset links are single-use tokens that expire; consuming one logs the user in directly.
- `USR-R10` Cancelling or deleting a user fires user_cancel hooks and applies the chosen method to owned content before removal.
- `USR-R11` 'administer users' gates user administration screens and the delete-account-and-content cancellation method.
- `USR-R12` A permissions hash derived from the user's roles is exposed so dynamic caches can vary per permission set.

**Stories:**
- `USR-UC01` [P1] Administrator creates an editor account (USR-R01, USR-R04, USR-R07)
  - Given 'administer users', when an account is created with the editor role, then the user can log in with the union of role permissions
  - Given a duplicate name or email, when creation is attempted, then validation rejects it
- `USR-UC02` [P1] Visitor self-registers and verifies email (USR-R07, USR-R09)
  - Given register=visitors and verify_mail enabled, when a visitor registers, then the account is inactive until the emailed link is used
  - Given administrative approval mode, when a visitor registers, then the account waits for an administrator decision
- `USR-UC03` [P2] User cancels own account keeping content (USR-R08, USR-R10)
  - Given the default block method, when the user cancels, then status becomes 0 and authored content stays attributed
  - Given the reassign method, when the user cancels, then content ownership moves to the anonymous user
- `USR-UC04` [P2] Administrator role bypasses granular checks (USR-R05, USR-R06)
  - Given a user with the administrator role, when any permission is checked, then it is granted regardless of explicit role entries

## platform (PLT) - Extensibility platform — module discovery and dependency resolution, the hook/alter/plugin systems, config entities with YAML sync, themes and cron.
- **Module**: name, info_yml, dependencies, status, weight
- **Theme**: name, status, default
- **ConfigEntity**: id, entity_type, data, sync_status
- **HookImplementation**: hook, module, weight
- **CronJob**: hook, scheduled
- States Module: discovered -> installed -> enabled -> disabled -> uninstalled
- States ConfigEntity: active -> sync_pending -> imported | deleted
- `PLT-R01` Modules are discovered through .info.yml files; enabling a module resolves its dependencies and requires the 'administer modules' permission.
- `PLT-R02` A module cannot be uninstalled while other enabled modules declare it as a dependency; dependency validation blocks the uninstall.
- `PLT-R03` The module handler invokes every enabled implementation of a hook in weight order; alter hooks receive data by reference and must return the modified value.
- `PLT-R04` Plugins such as blocks, field types and actions are discovered per plugin type via annotated classes whose IDs are namespaced by module.
- `PLT-R05` Config entities live as active config in the database and export to YAML files in the sync directory for review and import.
- `PLT-R06` Enabling a module lands its config/install defaults into active config and config/optional defaults only when no conflicting config exists.
- `PLT-R07` Themes are separate from modules; exactly one default theme and optionally one admin theme are active at a time.
- `PLT-R08` Cron invokes hook_cron implementations on a schedule; the automated_cron module can trigger cron from incoming requests.
- `PLT-R09` Sequential update hooks (hook_update_N) migrate schemas between core versions when update.php runs.
- `PLT-R10` The service container wires dependencies from *.services.yml files and allows per-environment service overrides.
- `PLT-R11` Cache items carry tags; entity saves invalidate their tags so listings and blocks refresh without manual cache clears.

**Stories:**
- `PLT-UC01` [P1] Administrator enables a module with dependencies (PLT-R01, PLT-R02)
  - Given a module requiring another disabled module, when enabling is attempted, then the dependency is resolved or the action is blocked with a message
  - Given an enabled dependent module, when uninstalling its dependency, then uninstall is rejected
- `PLT-UC02` [P1] Module extends node saving via hooks (PLT-R03, PLT-R04)
  - Given hook_node_presave implemented by two modules, when a node is saved, then both run in weight order and alters see prior modifications
- `PLT-UC03` [P2] Configuration change deployed via sync (PLT-R05, PLT-R06)
  - Given a changed view exported to the sync directory, when config import runs, then active config matches the YAML
  - Given a module providing config/optional that already exists, when enabled, then the existing config is not overwritten
- `PLT-UC04` [P3] Scheduled cron tasks run periodically (PLT-R08)
  - Given modules implementing hook_cron, when the cron threshold passes, then each implementation runs once per interval

## Non-functional
- `NF01` Access decisions run through per-entity access handlers that check granular permissions such as 'edit any <bundle> content' or 'administer nodes' on every operation.
- `NF02` Entities are revisionable: every save can create a revision and exactly one revision is the default revision shown publicly.
- `NF03` Configuration is stored as active config in the database with a YAML sync directory enabling export, review and import of changes.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream drupal/drupal at commit b287554016b138fe306ba517de3a726aa438ee42 on branch main.
- `A02` Coverage targets core modules node, taxonomy, user, content_moderation, workflows, path_alias, system and the entity/config APIs.
- `A03` Multilingual behavior is noted where entities carry langcode but translation workflows are out of scope.

## Constraints
- **team**: na: upstream open-source project maintained by the Drupal community and core committers; no fixed delivery team
- **deadline**: na: no fixed delivery deadline; continuous upstream development on the main branch
- **budget_monthly**: na: no budget; self-hosted PHP application on customer infrastructure
- **infra_allowed**: ['php 8.5+', 'mysql or mariadb', 'postgresql', 'sqlite', 'apache or nginx', 'cron for hook_cron']
- **infra_forbidden**: []

## Technical plan
- **backend**: PHP 8.5 with Symfony 8 components (http-kernel, dependency-injection, event-dispatcher) and a custom Drupal kernel
- **database**: MySQL/MariaDB, PostgreSQL or SQLite through the Drupal database abstraction layer
- **templating**: Twig for rendering; Claro/Gin admin themes (out of scope)
- **config**: active config stored in the database and exported as YAML to a sync directory (PLT-R05)
- **extensions**: hook/alter/plugin system discovered from enabled modules' .info.yml and annotated classes (PLT-R03, PLT-R04)
- `D01` Content types, vocabularies, workflows, roles and settings are config entities composed by site builders instead of bespoke tables per feature
  - because: site construction must not require code changes; fields and bundles are data (NOD-R01, TRM-R01, USR-R04)
  - rejected: a fixed schema with one table per business concept
  - accepted_loss: the entity/field/plugin APIs carry significant abstraction complexity
  - revisit_when: dynamic schemas become a measurable performance bottleneck
- `D02` Extensions run in-process through hooks, alters and plugins rather than external plugin processes
  - because: the contrib ecosystem depends on synchronous in-request interception of every layer
  - rejected: out-of-process plugins behind message queues or service boundaries
  - accepted_loss: a faulty module shares the request process and can break the whole site
  - revisit_when: multi-tenant or untrusted-module hosting demands sandboxing
- `D03` Configuration lives as active config in the database with YAML export/import for review
  - because: config changes need staging, review and deployment across environments (PLT-R05, NF03)
  - rejected: file-only configuration without a database copy
  - accepted_loss: sync drift between database and YAML files must be managed
  - revisit_when: config-as-code pipelines make YAML the single source
- `D04` Every content entity is revisionable with exactly one default revision driving canonical views
  - because: editorial workflows need drafts that never expose unfinished content (NOD-R03, NOD-R04, NF02)
  - rejected: single-version content with separate draft copies
  - accepted_loss: storage and query cost grow with revision count
  - revisit_when: revision pruning or archival becomes a performance requirement

## Data model
- **Node**: nid, vid, type, title, status, promote, sticky, uid, created, changed, revision_log
  - type -> NodeType (many-to-one)
  - uid -> User (many-to-one)
  - nid -> ContentModerationState (one-to-many)
  - nid -> PathAlias (one-to-many)
- **NodeType**: type, name, new_revision, preview_mode, display_submitted
  - type -> Node (one-to-many)
- **PathAlias**: source, alias, langcode
  - source -> Node (many-to-one)
- **Workflow**: id, label, type, states, transitions, default_moderation_state
  - states -> WorkflowState (many-to-many)
  - transitions -> WorkflowTransition (many-to-many)
  - default_moderation_state -> WorkflowState (many-to-one)
  - workflow -> ContentModerationState (one-to-many)
- **WorkflowState**: id, label, published, default_revision, weight
  - id -> Workflow (many-to-one)
  - to_state -> WorkflowTransition (one-to-many)
- **WorkflowTransition**: id, label, from_states, to_state, weight
  - id -> Workflow (many-to-one)
  - to_state -> WorkflowState (many-to-one)
- **ContentModerationState**: content_entity_type, content_entity_id, content_entity_revision_id, moderation_state, workflow
  - workflow -> Workflow (many-to-one)
  - moderation_state -> WorkflowState (many-to-one)
- **Module**: name, info_yml, dependencies, status, weight
  - dependencies -> Module (many-to-many)
  - module -> HookImplementation (one-to-many)
- **Theme**: name, status, default
- **ConfigEntity**: id, entity_type, data, sync_status
  - entity_type -> Module (many-to-one)
- **HookImplementation**: hook, module, weight
  - module -> Module (many-to-one)
- **CronJob**: hook, scheduled
  - hook -> Module (many-to-one)
- **Vocabulary**: vid, name, description, weight, hierarchy
  - vid -> Term (one-to-many)
- **Term**: tid, vid, name, description, parent, weight
  - vid -> Vocabulary (many-to-one)
  - parent -> Term (many-to-one)
- **User**: uid, name, mail, status, timezone, langcode, roles, init
  - roles -> Role (many-to-many)
  - uid -> Node (one-to-many)
- **Role**: id, label, is_admin, permissions
  - roles -> User (many-to-many)
- **UserSettings**: register, verify_mail, cancel_method, anonymous_name

## Contracts
- Contract `request_access_check` [http] users -> content -> moderation -> taxonomy (USR-R04, USR-R05, NOD-R05, MOD-R07, TRM-R08)
  - idempotency: access decisions are cached per user and permissions hash (NOD-R12, USR-R12); repeated checks converge
- Contract `cron_dispatch` [job] platform -> content -> moderation -> taxonomy -> users (PLT-R08, PLT-R11)
  - idempotency: hook_cron implementations are re-entrant; each scheduled run re-derives pending work (PLT-R08)
  - on_failure: a failing hook_cron is logged and the remaining implementations still run
- Contract `config_sync` [http] platform -> content -> moderation -> taxonomy -> users (PLT-R05, PLT-R06, MOD-R01)
  - idempotency: config import is declarative: re-importing the same YAML converges to the same active config (PLT-R05)
- Contract `moderation_state_persistence` [event] moderation -> content (MOD-R04, MOD-R07, MOD-R08, NOD-R03)
  - idempotency: ContentModerationState rows are keyed by entity type, entity id and revision id, so re-application is idempotent (MOD-R04)
  - on_failure: state writes happen inside the entity save transaction; a failure aborts the transition

---
Gate status: OK
