# Spec (generated; do not edit)

**Local-first outliner where a single user organizes pages, blocks, journals, properties and classes in a portable entity graph with queries and soft-delete recycle.**  (size L)

**Users:** user: Local user who owns the graph and performs all content operations; system: Internal processes such as importers, migrations, reindexers, sync and query executors

**Scope:** entity graph model where pages, blocks, journals, tags, properties and classes are datom entities typed by class tags; outliner block operations with fractional ordering, indent/outdent, move and subtree semantics; journal pages with configurable title formats and protected today journal; typed property system with closed values, defaults, built-in properties and class-provided schemas; simple query DSL and advanced Datalog queries over the graph; soft delete into a hidden Recycle page with restore, permanent delete and 30-day garbage collection; page creation, namespaces, aliases, duplicate rules and class/property page conversions

**Out of scope:** authentication, accounts, teams and multi-user collaboration (single-user local graphs); file-based (markdown) graph storage details; spec describes the DB graph model; sync protocol internals, E2EE and conflict resolution of db-sync; publishing/export rendering details and plugin API surface; UI components, themes, mobile shells and editor keybindings; flashcards/SRS, graph view layout and whiteboards; backups, CLI commands and deployment configuration

## graph (GRP) - Local-first entity graph where pages, blocks, journals, tags, properties and classes are datom entities addressed by UUID, typed by class tags and ordered by fractional keys.
- **Graph**: id, schema_version, storage_backend
- **Entity**: uuid, entity_type, name, title, tags, parent, page, order, created_at, updated_at
- **JournalEntity**: uuid, journal_day, title_format
- **FileEntity**: path, content, size, last_modified_at
- `GRP-R01` Each graph is a self-contained entity store; every content entity has a unique block uuid used as its identity across the graph.
- `GRP-R02` Pages and blocks share one entity model; an entity's type is determined by the classes linked through its tags attribute.
- `GRP-R03` Built-in entity types are class, property, journal and page, mapped from the corresponding system class idents.
- `GRP-R04` A page has a lowercase normalized name for lookup and an original-cased title for display.
- `GRP-R05` A journal entity carries an integer journal-day attribute identifying the calendar day it represents.
- `GRP-R06` Sibling ordering is stored as fractional-indexing string keys generated between the neighbor keys, so inserts and moves never renumber siblings.
- `GRP-R07` An entity marked built-in cannot be modified or deleted through the outliner save path.
- `GRP-R08` An entity is hidden when it or any ancestor carries the hide flag or a deletion timestamp.
- `GRP-R09` Entity references are stored as many-valued refs for linked references and a single link ref for embeds and tag attachments.
- `GRP-R10` The graph records a major.minor schema version and migrations are gated by it.
- `GRP-R11` Namespace page names use the slash separator, and creating a namespaced page materializes its parent namespace pages.
- `GRP-R12` Entity timestamps record creation and last update, and property-history entries keep per-property change trails.

**Stories:**
- `GRP-UC01` [P1] User opens a graph and sees pages and blocks as typed entities (GRP-R01, GRP-R02, GRP-R03)
  - Given a graph with a page and a block, when entities are loaded, then each resolves to its type from class tags
  - Given a journal page, when it is classified, then it is typed as journal
- `GRP-UC02` [P1] User reorders blocks without touching siblings (GRP-R06)
  - Given three ordered siblings, when a new block is inserted between two, then its order key sorts between them
  - Given an existing order key, when the entity is moved, then a new key is generated between the new neighbors
- `GRP-UC03` [P2] Internal importer migrates an older graph (GRP-R10, GRP-R12)
  - Given a graph with an older schema version, when migration runs, then versioned upgrades apply in order

## outliner (OUT) - Outliner operations on blocks — insert, save, move, indent/outdent and delete — with hierarchy, ordering and immutability rules enforced transactionally.
- **Block**: uuid, title, content, parent, page, order, collapsed, created_from_property
- **PageBlock**: uuid, title, parent, order
- `OUT-R01` Saving a block that does not exist fails; every save targets an entity identified by uuid or id.
- `OUT-R02` A built-in entity cannot be modified through save-block and throws an error.
- `OUT-R03` Indenting a block moves it under its left sibling, expanding that sibling first when it is collapsed.
- `OUT-R04` Outdenting a block places it after its parent and re-nests the following right siblings under it.
- `OUT-R05` A property value block cannot be outdented because it is owned by its property.
- `OUT-R06` A block cannot be moved to a parentless target or under a non-page node; a page cannot become a child of a block.
- `OUT-R07` The Library page only accepts normal pages as direct children; other entity types are rejected.
- `OUT-R08` Moving a block to another page reassigns the block page of its whole subtree.
- `OUT-R09` Moving a block updates page updated-at timestamps for both source and target pages.
- `OUT-R10` Non-consecutive multi-block selections are reduced to their top-level blocks before an operation.
- `OUT-R11` Block order keys for inserts and moves are generated between the target neighbors, never by renumbering.
- `OUT-R12` Deleting blocks expands the transaction to retract descendants left without a path to a page.
- `OUT-R13` Block edits remove orphaned references and rewrite tag attributes when the title changes.
- `OUT-R14` Inserting ordered-list blocks propagates the list-type property from the insertion neighbor.
- `OUT-R15` Comment blocks restrict which sources and targets may receive moves to keep comment threads intact.

**Stories:**
- `OUT-UC01` [P1] User indents and outdents blocks to shape the outline (OUT-R03, OUT-R04, OUT-R05)
  - Given a block with a left sibling, when the user indents it, then it becomes the last child of that sibling
  - Given an indented block with following siblings, when the user outdents it, then it lands after its parent and the siblings nest under it
- `OUT-UC02` [P1] User moves blocks across pages (OUT-R06, OUT-R08, OUT-R09)
  - Given a block on page A, when it is moved under a block on page B, then the subtree follows and both pages are touched
  - Given a page block, when the user tries to nest it under a content block, then the move is rejected
- `OUT-UC03` [P2] User deletes a subtree and references are cleaned (OUT-R12, OUT-R13)
  - Given a block with children, when it is deleted, then descendants without another page path are retracted

## journals (JRN) - Journal pages represent calendar days, carry a journal-day integer, get titles from a configurable format and protect today's journal from deletion.
- **JournalPage**: uuid, journal_day, title, name, blocks
- **JournalClass**: uuid, title_format
- `JRN-R01` A journal is a page entity tagged with the journal class and carrying an integer journal-day value.
- `JRN-R02` The journal title and lowercase name are derived from the journal-day using the configured title format.
- `JRN-R03` The default journal title format is "MMM do, yyyy" when no format is configured.
- `JRN-R04` Accepted title formats are limited to the configured formatter, the default, yyyy-MM-dd and yyyy_MM_dd.
- `JRN-R05` Changing the journal title format regenerates titles and names for affected journal pages.
- `JRN-R06` Deleting today's journal page is refused; instead its blocks are truncated and the page stays.
- `JRN-R07` Query date filters resolve journal pages through their journal-day, not their display title.
- `JRN-R08` A journal page cannot be renamed into a journal name collision; journal identity comes from journal-day.
- `JRN-R09` Journal pages participate in page creation deduplication by matching the formatted title.

**Stories:**
- `JRN-UC01` [P1] User opens today's journal and captures a note (JRN-R01, JRN-R02, JRN-R06)
  - Given no journal for today, when the user opens the journal view, then a journal page with today's journal-day is created
  - Given today's journal exists, when the user deletes it, then only its blocks are cleared
- `JRN-UC02` [P2] Admin customizes the journal title format (JRN-R03, JRN-R04, JRN-R05)
  - Given a custom format configured, when journals are loaded, then titles render in that format
  - Given an unsupported format, when it is applied, then parsing falls back to the safe formatter list
- `JRN-UC03` [P2] User queries blocks across a date range (JRN-R07)
  - Given journals for several days, when a between filter is applied, then only blocks on journals inside the day range match

## properties (PRP) - Properties are first-class entities with typed schemas, closed values and defaults; values are stored as child entities linked to the owning block or page.
- **Property**: uuid, ident, title, type, cardinality, public, hide, view_context, closed_values, default_value, classes
- **PropertyValue**: uuid, value, title, created_from_property, order
- `PRP-R01` User-facing property types are default, number, date, datetime, checkbox, url, node and asset; internal types exist for system use.
- `PRP-R02` A property value is validated against its type schema; mismatched values are rejected.
- `PRP-R03` Property types default, number and url support closed values, an ordered list of allowed choices stored as child entities.
- `PRP-R04` Types default, number, url, date, node and asset support changing cardinality between single and many.
- `PRP-R05` A property value is stored either in the value attribute for typed values or in the title for text-like values.
- `PRP-R06` Built-in properties are predeclared with schema metadata; only properties flagged public are usable by users for editing and simple queries.
- `PRP-R07` Database-attribute properties that are not public are hidden from users and cannot be set as content properties.
- `PRP-R08` Certain built-in property values are read-only and cannot be edited.
- `PRP-R09` Properties provided by a class through its class-properties list are inherited by instances of that class.
- `PRP-R10` Setting status, scheduled or deadline on a block adds the task tag unless an attached class already provides that property.
- `PRP-R11` A property can declare a default value used when the owner has no explicit value.
- `PRP-R12` Required properties cannot be removed from an entity that requires them.
- `PRP-R13` Protected properties provided by built-in classes or properties cannot be deleted.
- `PRP-R14` Deleting a property validates batch removal across all entities that carry it.

**Stories:**
- `PRP-UC01` [P1] User defines a property and sets typed values (PRP-R01, PRP-R02, PRP-R05)
  - Given a number property, when the user sets a numeric value, then it is stored as a typed value entity
  - Given a url property, when the user sets a non-url string, then validation rejects it
- `PRP-UC02` [P1] User picks from closed values (PRP-R03, PRP-R04)
  - Given a property with closed values, when the user sets a value, then only declared choices are accepted
  - Given a many-cardinality property, when several values are set, then all are kept as ordered children
- `PRP-UC03` [P2] Class defines a reusable property schema (PRP-R09, PRP-R10)
  - Given a class providing a status property, when a block is tagged with it, then the property appears without manual setup
  - Given a plain block given a status property, when saved, then the task tag is added automatically

## queries (QRY) - Two query layers — a simple text DSL compiled to Datalog rules, and full advanced Datalog queries against the entity graph.
- **Query**: id, title, query, collapsed, result_count
- **SimpleQueryRule**: operator, operands, datalog_rule
- `QRY-R01` Simple queries use a parenthesized DSL supporting and, or, not plus filters for page, tags, property, task, priority, page-ref, self-ref, block content, between and sample.
- `QRY-R02` The tags operator matches a block when it carries the tag or any structured child class of that tag.
- `QRY-R03` The page operator matches blocks whose containing page has the given normalized name.
- `QRY-R04` The property operator only resolves properties flagged public; private variants serve internal features.
- `QRY-R05` Property values in queries resolve through the stored typed value or the entity title.
- `QRY-R06` A missing property falls back to the property's configured default value when the query uses the default-aware variant.
- `QRY-R07` The between operator filters journal pages by journal-day for two arguments, and created-at or updated-at timestamps for three arguments.
- `QRY-R08` The task operator requires the task class and matches status against its closed values, treating matching case-insensitively and including the default Todo.
- `QRY-R09` The priority operator matches the priority property without requiring the task class.
- `QRY-R10` Advanced queries are full Datalog executed against the graph with custom rules for parent chains, references, class inheritance, aliases and property values.
- `QRY-R11` The sample operator limits result count as a post-processing step rather than a query predicate.
- `QRY-R12` Template placeholders in saved queries are resolved against context such as today, yesterday and the current page before execution.

**Stories:**
- `QRY-UC01` [P1] User runs a simple query to list tasks (QRY-R01, QRY-R08, QRY-R09)
  - Given blocks tagged Task with status Doing, when a task query for that status runs, then matching blocks are returned
  - Given a block with priority High but no Task tag, when a priority query runs, then it still matches
- `QRY-UC02` [P1] User filters by tags inherited through classes (QRY-R02)
  - Given a block tagged with a subclass of book, when the tags query asks for book, then the block matches
- `QRY-UC03` [P2] User queries a journal date range (QRY-R07, JRN-R07)
  - Given journals across a week, when "between -7d today" runs, then only blocks on journals inside the range match
- `QRY-UC04` [P2] Power user writes an advanced Datalog query (QRY-R10)
  - Given a saved advanced query, when it runs, then arbitrary Datalog over entities, refs and properties returns results

## recycle (REC) - Soft deletion moves pages and blocks under a hidden built-in Recycle page with original-location metadata; restore reattaches them and a 30-day garbage collection purges them permanently.
- **Entity**: uuid, deleted_at, deleted_by_ref, original_parent, original_page, original_order
- **RecyclePage**: uuid, title, hidden, built_in
- States Entity: live -> recycled -> purged
- `REC-R01` Deleting a normal page or block set marks each root entity with a deletion timestamp and reparents it under the Recycle page, keeping subtree page membership consistent.
- `REC-R02` The Recycle page is hidden and built-in; it cannot itself be deleted.
- `REC-R03` A recycled entity records its original parent, original page and original order for later restore.
- `REC-R04` Hidden or built-in pages cannot be deleted; the operation fails with an error.
- `REC-R05` Restoring an entity reattaches it to its recorded original parent and order when that parent is still live, otherwise it falls back to the original page.
- `REC-R06` Restoring a page reattaches live children whose recorded original parent was that page.
- `REC-R07` Permanently deleting a recycled entity retracts its entire subtree including all descendants.
- `REC-R08` Recycled entities older than 30 days are permanently purged by garbage collection running on a daily interval.
- `REC-R09` When content is deleted, surviving blocks that referenced it have their titles rewritten so embeds and block references resolve to the deleted block title.
- `REC-R10` Deleting a page rewrites references pointing to it before moving it to the Recycle page.
- `REC-R11` Class and property definition pages are hard-retracted on delete instead of being recycled.
- `REC-R12` Today's journal page cannot be deleted; only its blocks are truncated.

**Stories:**
- `REC-UC01` [P1] User deletes a page and restores it later (REC-R01, REC-R03, REC-R05)
  - Given a page with blocks, when the user deletes it, then the page moves under Recycle marked with deleted-at
  - Given the page still sits in Recycle, when the user restores it, then it returns to its original parent and order
- `REC-UC02` [P2] Garbage collection purges old deletions (REC-R08, REC-R07)
  - Given an entity deleted more than 30 days ago, when GC runs, then the entity and its subtree are permanently retracted
- `REC-UC03` [P2] References survive deletion gracefully (REC-R09, REC-R10)
  - Given a block referenced by an embed elsewhere, when the block is deleted, then the embed text is rewritten to the deleted block title

## pages (PAG) - Pages are named entities that hold top-level blocks; creation deduplicates by name and class tags, namespaces materialize parents and deletion follows typed rules.
- **Page**: uuid, title, name, parent, order, journal_day, alias, tags
- **NamespacePage**: uuid, title, parent
- `PAG-R01` A page title cannot be blank and cannot contain the characters "#" or "/".
- `PAG-R02` Page lookup uses a lowercase normalized name while the original title preserves casing.
- `PAG-R03` Creating a page whose name and class-tag set already exist returns the existing page instead of duplicating it.
- `PAG-R04` Referencing a page that does not exist in content creates the page lazily.
- `PAG-R05` A title containing the namespace separator creates or reuses the parent namespace pages.
- `PAG-R06` A page cannot be renamed to a journal day name because journal identity comes from journal-day.
- `PAG-R07` Duplicate validation compares the title together with its tag set, so the same title under different tags can coexist.
- `PAG-R08` Deleting a normal page moves it to the Recycle page; deleting a class or property page retracts it; today's journal is only truncated; hidden and built-in pages cannot be deleted.
- `PAG-R09` Page aliases are bidirectional links that resolve queries and references to the same page.
- `PAG-R10` Page order among siblings uses the same fractional-indexing keys as blocks.
- `PAG-R11` Tagging an existing internal page with a class converts it into a class page in place.
- `PAG-R12` Creating a page with built-in private tags is rejected.
- `PAG-R13` Page deletion rewrites references pointing to the page so links keep resolving.

**Stories:**
- `PAG-UC01` [P1] User follows a link to a page that does not exist yet (PAG-R04, PAG-R02)
  - Given content containing [[New Page]], when the reference is resolved, then a page named New Page is created
- `PAG-UC02` [P1] User creates a namespaced page (PAG-R05, PAG-R01)
  - Given the title "projects/logseq", when the page is created, then parent namespace pages are materialized
  - Given a title containing "/" as part of the name itself, when validated, then it is rejected
- `PAG-UC03` [P2] User deletes a page (PAG-R08, PAG-R13)
  - Given a normal page, when deleted, then it moves to Recycle and inbound references are rewritten
  - Given today's journal, when deleted, then only its blocks are removed

## classes (CLS) - Tags are class entities; classes extend each other, provide property schemas to instances and are constrained by built-in and private tag rules.
- **Class**: uuid, title, extends, properties, built_in, private
- **TagAttachment**: entity, class, tags
- `CLS-R01` A tag is an entity of the tag class; attaching it to an entity makes the entity an instance of that class.
- `CLS-R02` A class can extend other classes through the extends property, and instance checks traverse the extension chain transitively.
- `CLS-R03` Extends cycles are rejected when saving class properties.
- `CLS-R04` Built-in classes cannot have their extends property changed.
- `CLS-R05` Private built-in tags cannot be removed from entities that carry them.
- `CLS-R06` Entities cannot be tagged with built-in pages that are not tags.
- `CLS-R07` A class declares the properties its instances provide through its class-properties list.
- `CLS-R08` When two live classes share a title, the display title of one is disambiguated by prefixing its extends title.
- `CLS-R09` Namespaced pages cannot be converted into properties.
- `CLS-R10` A class that is extended from a non-tag page is rejected; extends only accepts class entities.
- `CLS-R11` Removing a tag from a block follows the same private-tag protection as deleting it.

**Stories:**
- `CLS-UC01` [P1] User defines a class with properties and tags blocks (CLS-R01, CLS-R02, CLS-R07)
  - Given a class Book providing a rating property, when a block is tagged Book, then the rating property is available on it
  - Given a subclass of Book, when an instance check runs for Book, then the subclass instance matches
- `CLS-UC02` [P2] User prevents invalid class hierarchies (CLS-R03, CLS-R04, CLS-R10)
  - Given class A extends B, when setting A extends to a descendant of A, then the cycle is rejected
  - Given a built-in class, when its extends is changed, then the change is rejected

## Non-functional
- `NF01` All entity mutations are applied as atomic transactions so a failed operation leaves no partial state.
- `NF02` Sibling order uses fractional-indexing keys so inserts and moves never renumber existing siblings.
- `NF03` Query execution compiles the DSL into Datalog rules evaluated against the entity graph.
- `NF04` Schema migrations are gated by a major.minor version stored in the graph.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream logseq/logseq at commit 1614bddaa3c32398db0e10de080c71b16b6f2a9b on the master branch, focusing on the DB graph model in deps/db and deps/outliner.
- `A02` The product is single-user per graph; there is no account or permission system to model.
- `A03` Legacy file-graph behavior is out of scope; rules describe the DB graph implementation.

## Constraints
- **team**: Logseq open-source community (Tienson Qin and contributors)
- **deadline**: na: volunteer-driven open-source project with continuous releases
- **budget_monthly**: na: local-first desktop/mobile app; no mandatory hosted service
- **infra_allowed**: ['local-first Electron/Capacitor app', 'in-memory datascript entity graph', 'markdown file storage', 'optional self-hosted sync server', 'Cloudflare worker + D1 for optional db-sync']
- **infra_forbidden**: ['mandatory cloud account for core features', 'multi-tenant server-side hosting as core dependency']

## Technical plan
- **core**: Clojure/ClojureScript deps/ modules implementing the entity graph as datoms on a datascript fork
- **frontend**: React UI (Reagent/Hiccup) inside Electron desktop and Capacitor mobile shells
- **database**: in-memory datom store (datascript fork); optional persistence via db-sync worker and D1
- **sync**: optional self-hosted Logseq Sync server for multi-device replication
- **storage**: markdown files for file-graph compatibility and graph database files
- `D01` Pages, blocks, journals, properties and classes are stored as datom entities in one polymorphic entity model
  - because: every content type shares the same refs, ordering and class-tag mechanics, so a single store serves pages, queries and properties (GRP-R01, GRP-R02, NF03)
  - rejected: a normalized relational schema with per-type tables
  - accepted_loss: queries must be compiled to Datalog instead of plain SQL
  - revisit_when: Datalog evaluation becomes the bottleneck on large graphs
- `D02` Sibling order uses fractional-indexing string keys generated between neighbors
  - because: inserts and moves never renumber existing siblings, keeping concurrent edits cheap (NF02, OUT-R11)
  - rejected: integer positions with bulk reordering on every move
  - accepted_loss: order keys are opaque strings that cannot be compared numerically
  - revisit_when: ordering collisions or key-length growth are observed
- `D03` The graph is local-first and owned by the local user; sync is an optional replication layer
  - because: privacy and offline use are core product values; no account system gates content (A02)
  - rejected: mandatory server-side accounts and hosted databases
  - accepted_loss: conflict resolution is deferred to the sync layer
  - revisit_when: multi-device conflict reports become frequent
- `D04` Schema migrations are gated by a major.minor version stored inside the graph
  - because: each graph upgrades independently and offline devices cannot be reached for coordinated migration (NF04, GRP-R10)
  - rejected: external migration registry coupled to app releases
  - accepted_loss: migration code must ship inside every graph copy
  - revisit_when: graph formats diverge across released versions

## Data model
- **Graph**: id, schema_version, storage_backend
  - uuid -> Entity (one-to-many)
- **Entity**: uuid, entity_type, name, title, tags, parent, page, order, created_at, updated_at, deleted_at, deleted_by_ref, original_parent, original_page, original_order
  - page -> Page (many-to-one)
  - parent -> Entity (many-to-one)
  - deleted_by_ref -> RecyclePage (many-to-one)
- **JournalEntity**: uuid, journal_day, title_format
  - uuid -> Entity (one-to-one)
- **FileEntity**: path, content, size, last_modified_at
- **Class**: uuid, title, extends, properties, built_in, private
  - class -> TagAttachment (one-to-many)
  - classes -> Property (one-to-many)
- **TagAttachment**: entity, class, tags
  - entity -> Entity (many-to-one)
  - class -> Class (many-to-one)
- **Page**: uuid, title, name, parent, order, journal_day, alias, tags
  - parent -> Page (many-to-one)
  - page -> Block (one-to-many)
  - parent -> NamespacePage (one-to-many)
  - uuid -> Entity (one-to-one)
- **NamespacePage**: uuid, title, parent
  - parent -> Page (many-to-one)
- **Block**: uuid, title, content, parent, page, order, collapsed, created_from_property
  - parent -> Block (many-to-one)
  - page -> Page (many-to-one)
  - created_from_property -> Property (many-to-one)
  - uuid -> PageBlock (one-to-one)
- **PageBlock**: uuid, title, parent, order
  - parent -> PageBlock (many-to-one)
- **JournalPage**: uuid, journal_day, title, name, blocks
  - uuid -> Page (one-to-one)
  - blocks -> Block (many-to-many)
- **JournalClass**: uuid, title_format
  - uuid -> Class (one-to-one)
- **Property**: uuid, ident, title, type, cardinality, public, hide, view_context, closed_values, default_value, classes
  - classes -> Class (many-to-many)
  - uuid -> PropertyValue (one-to-many)
  - created_from_property -> Block (one-to-many)
- **PropertyValue**: uuid, value, title, created_from_property, order
  - created_from_property -> Property (many-to-one)
- **Query**: id, title, query, collapsed, result_count
  - id -> SimpleQueryRule (one-to-many)
- **SimpleQueryRule**: operator, operands, datalog_rule
- **RecyclePage**: uuid, title, hidden, built_in
  - deleted_by_ref -> Entity (one-to-many)

## Contracts
- Contract `datalog_query_pipeline` [http] queries -> graph -> outliner -> pages (QRY-R01, QRY-R04, QRY-R10, QRY-R11)
  - idempotency: queries are read-only evaluations; identical DSL/Datalog input yields identical results (QRY-R10)
- Contract `simple_query_dsl` [http] queries -> graph (QRY-R02, QRY-R03, QRY-R05, QRY-R06, QRY-R07)
  - idempotency: DSL filters compile deterministically into datom rules, so re-evaluation is side-effect free (QRY-R02, QRY-R05, NF03)
- Contract `outliner_transactions` [http] outliner -> graph (OUT-R01, OUT-R08, OUT-R09, OUT-R12, GRP-R09)
  - idempotency: each save applies as one atomic transaction; retries on the same uuid are rejected, not duplicated (OUT-R01, NF01)
- Contract `graph_sync_replication` [event] graph -> db_sync (GRP-R01, GRP-R09, GRP-R12)
  - idempotency: datom-level ops carry uuids and timestamps so replays converge to the same graph state (GRP-R12)
  - on_failure: failed sync pushes are retried on reconnect; unresolved conflicts surface as divergent entity versions for manual resolution (GRP-R09)
- Contract `graph_migrations` [job] graph -> graph (GRP-R10, GRP-R12)
  - idempotency: migrations are gated by the stored major.minor version and apply at most once per version step (NF04, GRP-R10)
  - on_failure: a failed migration leaves the graph at its previous version so the next open retries the same step (GRP-R10)

---
Gate status: OK
