# Spec (generated; do not edit)

**Local-first personal wiki where notes are immutable tiddlers of title plus fields, rendered from wikitext with transclusion, macros and filters.**  (size L)

**Users:** user: Wiki author working in a browser or Node.js edition against a local tiddler store; remote_user: Collaborator or service account reached through a sync adaptor such as TiddlyWeb or a Git forge

**Scope:** tiddler model, field types, title namespaces and drafts; wiki store, shadow tiddlers, plugin loading and safe mode; wikitext parsing: links, transclusion, macro calls, text references; filter language used by listings, tags, sync selection and search; syncer task queue, dirty tracking, login and read-only status from sync adaptors; saver handler and whole-wiki persistence through saver modules

**Out of scope:** widget and theme rendering details beyond parse-tree node types; individual sync adaptor implementations (TiddlyWeb, GitHub, GitLab, Gitea) internals; server editions and their HTTP API beyond the syncer contract; third-party plugins under editions/ and plugins/; mobile/desktop shells and browser chrome

## tiddlers (TID) - The tiddler - the atomic unit of a TiddlyWiki - its fields, title namespaces, drafts and lifecycle rules.
- **Tiddler**: title, text, type, tags, created, modified, creator, modifier, revision, draft.of, plugin-type, version
- `TID-R01` A tiddler is an immutable object keyed by a unique title; fields merge left-to-right when constructed from multiple field maps and undefined values delete earlier fields.
- `TID-R02` The title field is mandatory for a tiddler to enter the store; tiddlers without a title are ignored by addTiddler.
- `TID-R03` Tiddler fields are typed through registered field modules - tags and list parse as string arrays, created and modified parse as dates.
- `TID-R04` Tiddler objects and their field maps are frozen at construction; updates are expressed only by adding a new tiddler with the same title.
- `TID-R05` Titles starting with $:/ are system tiddlers, $:/temp/ are temporary tiddlers and $:/temp/volatile/ are volatile tiddlers.
- `TID-R06` created, creator, modified and modifier fields are stamped on writes unless the timestamp-disable configuration tiddler is set to yes.
- `TID-R07` A draft tiddler carries a draft.of field naming the tiddler it drafts; drafts are tracked separately from the main store.
- `TID-R08` generateNewTitle produces a unique title by appending an incrementing counter until no real tiddler, shadow tiddler or draft with that title exists.
- `TID-R09` The type field selects the content type; absence defaults to text/vnd.tiddlywiki and binary types are detected through contentTypeInfo encoding flags.
- `TID-R10` Tiddler equality compares all fields except explicitly excluded ones, treating strings, arrays and dates by value.
- `TID-R11` hasTag checks membership in the parsed tags array; isPlugin requires type application/json plus a plugin-type field.

**Stories:**
- `TID-UC01` [P1] User creates and edits a tiddler (TID-R01, TID-R02, TID-R06)
  - Given an empty store, when a tiddler with title and text is added, then it is retrievable by title
  - Given an existing tiddler, when it is saved again with new fields, then a new immutable tiddler replaces the old one under the same title
  - Given timestamp disable is yes, when a tiddler is written, then no created or modified fields are stamped
- `TID-UC02` [P1] System distinguishes content, binary and plugin tiddlers (TID-R09, TID-R11)
  - Given a tiddler with type application/json and a plugin-type field, when isPlugin is called, then it returns true
  - Given a tiddler whose content type is base64 encoded, when isBinaryTiddler is called, then it returns true
- `TID-UC03` [P2] User renames a tiddler keeping its fields (TID-R08, TID-R01)
  - Given a tiddler MyNote, when it is renamed to Renamed, then a tiddler with identical fields except title exists under the new name

## store (STR) - The wiki store - real vs shadow tiddlers, plugin registration, change events, indexes, safe mode and encryption.
- **WikiStore**: tiddlers, shadow_tiddlers, plugin_tiddlers, indexers
- **ShadowTiddler**: title, source, tiddler
- **PluginTiddler**: title, plugin-type, version, text
- `STR-R01` getTiddler resolves a title to the real tiddler when present, otherwise to the shadow tiddler; tiddlerExists reports only real tiddlers.
- `STR-R02` A real tiddler with the same title always shadows (overrides) its shadow counterpart for reads and listings.
- `STR-R03` Shadow tiddlers come from plugin/module sources; every shadow write also records its source for diagnostics.
- `STR-R04` addTiddler and deleteTiddler are the only mutators; each records old and new state, updates all registered indexers and queues a tiddler change event.
- `STR-R05` Change events are queued and flushed asynchronously so listeners observe a consistent sequence of store states.
- `STR-R06` Indexers subscribe to tiddler changes and can be selectively enabled at wiki construction via enableIndexers.
- `STR-R07` Plugin tiddlers are application/json tiddlers with plugin-type; their text is parsed as JSON into pluginInfo.
- `STR-R08` importTiddler rejects an incoming plugin tiddler whose version is older than the currently loaded plugin with the same title.
- `STR-R09` defineShadowModules registers module-type shadow tiddlers as code modules only when no real tiddler overrides them; shadow tiddlers with draft.of are rejected with a warning.
- `STR-R10` Safe mode deletes every real tiddler that overrides a shadow tiddler, renames it with a SAFE-prefix and points $:/DefaultTiddlers at a report tiddler.
- `STR-R11` The wiki can be encrypted with a user password through the crypto utility; the $:/isEncrypted status tiddler tracks the encryption state.
- `STR-R12` Tiddlers deserialize from typed text blocks into field maps using registered deserializer modules keyed by content type.
- `STR-R13` Registered upgrader modules migrate tiddlers with legacy formats at load time before they enter the store.

**Stories:**
- `STR-UC01` [P1] User edits a tiddler that overrides a shadow tiddler (STR-R01, STR-R02, STR-R04)
  - Given a shadow tiddler HelloThere, when a real tiddler with the same title is added, then getTiddler returns the real one and isShadowTiddler still reports true
  - Given a change, when listeners run, then they receive a change event after indexes are updated
- `STR-UC02` [P1] Wiki boots with plugins and shadow modules (STR-R03, STR-R07, STR-R09)
  - Given a plugin tiddler of type application/json, when the store loads, then its text is parsed into plugin info
  - Given a shadow module tiddler with no override, when shadow modules are defined, then it becomes a callable module
- `STR-UC03` [P2] User starts the wiki in safe mode (STR-R10)
  - Given a wiki with overriding tiddlers, when safe mode runs, then each override is renamed SAFE: title and a report tiddler is created
- `STR-UC04` [P2] Plugin upgrade import keeps the newer version (STR-R08)
  - Given an installed plugin at version 1.2.0, when a plugin tiddler at version 1.1.0 is imported, then the import is silently rejected

## content (CNT) - Wikitext content - parsing rules for links, transclusion, macro calls, text references and embedded tiddler data.
- **ParseTree**: type, attributes, children
- **TextReference**: title, field, index
- `CNT-R01` Wikitext is parsed into a parse tree of typed nodes (element, transclude, tiddler, link, macrocall, rule nodes) by registered wiki rules.
- `CNT-R02` A transclusion {{title}} embeds the referenced tiddler's content; {{title!!field}} embeds a named field and {{title!!field#index}} an indexed item.
- `CNT-R03` {{title||TemplateTitle}} renders the target through a template tiddler, and positional parameters after the second pipe become numbered attributes.
- `CNT-R04` Text references of the form title!!field#index are resolved by parseTextReference and used by links, transclusions and variables.
- `CNT-R05` Macro calls <<name arg1 arg2>> are parsed as transclusions of the macro definition tiddler with positional parameters.
- `CNT-R06` Wiki links [[target]] and pretty links create link nodes resolved against the current tiddler context; external links keep their URL.
- `CNT-R07` The tags field and [[tag[...]...]] syntax associate tiddlers with tags used by tag-based filters and listings.
- `CNT-R08` Filtered transclusions of the form triple-brace with a filter expression render each result through an optional template, with optional tooltip, style and class attributes.
- `CNT-R09` Missing transclusion targets render as the missing-text placeholder instead of failing the whole document.
- `CNT-R10` Tiddler data tiddlers (type application/x-tiddler-dictionary or JSON data fields) expose list fields consumed by variables and filters.
- `CNT-R11` Parser rules are ordered and each claims text via regex matches; inline and block rules are separate namespaces.

**Stories:**
- `CNT-UC01` [P1] User embeds one tiddler inside another (CNT-R02, CNT-R09)
  - Given tiddler A containing {{B}}, when A is rendered, then B's content appears in place
  - Given {{Missing}}, when rendered, then a missing-text indicator is shown and rendering continues
- `CNT-UC02` [P1] User transcludes a field with a template (CNT-R02, CNT-R03, CNT-R04)
  - Given {{Photo.jpg!!thumbnail||CardTemplate}}, when rendered, then the thumbnail field is rendered through CardTemplate
- `CNT-UC03` [P2] User invokes a macro with parameters (CNT-R05)
  - Given a macro definition tiddler, when <<MyMacro value>> appears, then it renders as a transclusion with the parameter bound

## filters (FLT) - The filter language - expressions that select and order tiddler titles, used by listings, tags, variables, sync selection and search.
- **FilterExpression**: source, operators, operand
- **FilterOperator**: name, prefix, operand
- `FLT-R01` A filter expression is bracketed stages; each stage applies an operator to the titles produced by the previous stage.
- `FLT-R02` Operators are named functions registered by module-type filteroperator; unknown operators produce an error result rather than throwing.
- `FLT-R03` A leading ! prefix on an operator negates or inverts its result, and + prefixes mark run prefixes in operands.
- `FLT-R04` Sort operators order results by a tiddler field; variants cover case sensitivity, numeric ordering and alphanumeric ordering.
- `FLT-R05` The list operator returns titles listed in another tiddler's list field, or its negation when prefixed with !.
- `FLT-R06` The tag operator selects tiddlers carrying a given tag; tagging operators aggregate tag usage across the store.
- `FLT-R07` The limit operator truncates results to a count or slice, and range/next/previous operators navigate ordered sequences.
- `FLT-R08` The search operator performs text matching over tiddler content and fields for listing and search widgets.
- `FLT-R09` The sortbylist operator orders titles according to a list stored in a tiddler, used for manual ordering.
- `FLT-R10` Filter expressions can be compiled once and reused; compilation happens through wiki.compileFilter.
- `FLT-R11` Operators receive the title stream lazily via an iterator callback so large stores are not materialized unnecessarily.
- `FLT-R12` The sync filter is itself a filter expression stored in a config tiddler and compiled by the syncer to select synced titles.

**Stories:**
- `FLT-UC01` [P1] User lists tiddlers by tag sorted by modified date (FLT-R01, FLT-R04, FLT-R06)
  - Given tiddlers tagged docs, when the filter tag[docs] + sort[-modified] runs, then results are newest-modified first
- `FLT-UC02` [P1] Syncer selects which tiddlers to synchronize (FLT-R12, FLT-R10)
  - Given a sync filter config tiddler, when the syncer starts, then only matching titles are tracked for sync
- `FLT-UC03` [P2] User applies manual ordering from a list tiddler (FLT-R09)
  - Given an ordering tiddler listing titles, when sortbylist runs, then results follow that list's order

## sync (SYN) - The syncer - change tracking against a sync adaptor, queued save/delete/load tasks, dirty detection, login and read-only status.
- **Syncer**: syncadaptor, tiddlerInfo, taskQueue
- **TiddlerInfo**: title, revision, adaptorInfo, changeCount
- **SyncTask**: type, title
- `SYN-R01` The syncer watches wiki change events and queues sync work only for titles matched by the compiled sync filter.
- `SYN-R02` For each synced title the syncer records revision, adaptorInfo and the local changeCount as of last server contact.
- `SYN-R03` The wiki is dirty when a synced tiddler's changeCount exceeds its recorded value, when a synced title is unknown to the server, or when a server-known title is missing locally.
- `SYN-R04` Work is executed as typed tasks - save tiddler, delete tiddler, load tiddler and sync-from-server - chosen from the queue by the task scheduler.
- `SYN-R05` Saves are throttled: tiddlers changed within the throttle interval defer their sync task.
- `SYN-R06` After an adaptor error the syncer retries on the error-retry interval, falling back to a longer interval for stale tasks.
- `SYN-R07` The syncer polls the adaptor periodically for remote changes and supports forced sync-from-server.
- `SYN-R08` Login, logout and refresh events are surfaced to the syncer, which re-reads status and can prompt for credentials.
- `SYN-R09` Adaptor status maps to status tiddlers - IsLoggedIn, IsAnonymous, IsReadOnly and UserName - that the UI reads to gate editing.
- `SYN-R10` A read-only or anonymous session still allows reading but the UI must treat writes as unavailable; enforcement detail lives in the adaptor.
- `SYN-R11` Tiddlers absent locally but present remotely are lazily loaded on demand when lazy loading is enabled.
- `SYN-R12` Before the window unloads, a dirty wiki triggers the browser beforeunload warning with the unsaved-changes message.
- `SYN-R13` Deletions of locally known titles still produce sync work even when the title no longer exists in the store.

**Stories:**
- `SYN-UC01` [P1] User edits a synced tiddler and it uploads (SYN-R01, SYN-R02, SYN-R04, SYN-R05)
  - Given a synced tiddler, when it is edited, then a save task is queued and executed after the throttle interval
  - Given a queued save task, when the adaptor confirms the save, then tiddlerInfo is updated with the new revision, adaptorInfo and changeCount
- `SYN-UC02` [P1] Remote collaborator changes a tiddler (SYN-R07, SYN-R04)
  - Given the adaptor reports an updated tiddler, when the sync-from-server task runs, then the tiddler is loaded into the store
- `SYN-UC03` [P2] User deletes a synced tiddler (SYN-R04, SYN-R13)
  - Given a synced tiddler, when it is deleted locally, then a delete task is sent to the adaptor
- `SYN-UC04` [P2] Anonymous read-only visitor browses a TiddlyWeb wiki (SYN-R08, SYN-R09, SYN-R10)
  - Given an adaptor reporting read-only, when status is read, then IsReadOnly is yes and IsLoggedIn reflects the session

## savers (SAV) - Whole-wiki persistence - the saver handler's dirty tracking and autosave, and saver modules that serialize the store to files, downloads or remote services.
- **SaverHandler**: wiki, dirtyTracking, numChanges, pendingAutoSave
- **SaverModule**: name, capabilities, wikiSaver
- `SAV-R01` The saver handler counts store changes matching the sync filter to compute numChanges; only normal (non-shadow) changes count.
- `SAV-R02` Autosave triggers on the tm-auto-save-wiki event only when no tiddler change events are outstanding and numChanges is positive; otherwise it defers via pendingAutoSave.
- `SAV-R03` Whole-wiki saves are delegated to registered saver modules that advertise save capabilities for the current platform.
- `SAV-R04` Saver modules cover browser download, filesystem via browser extensions, HTTP PUT, TiddlyWeb, and forge targets such as GitHub, GitLab and Gitea.
- `SAV-R05` A wiki save serializes tiddlers back into the edition format, preserving shadow tiddler overrides as ordinary tiddlers.
- `SAV-R06` Dirty status is exposed to the UI through the tc-dirty body class so unsaved work is visually indicated.
- `SAV-R07` Saver selection respects user preferences and falls back through the registered saver order when a saver cannot handle the request.

**Stories:**
- `SAV-UC01` [P1] User saves the whole wiki to a file (SAV-R01, SAV-R03, SAV-R05)
  - Given unsaved changes, when the user invokes save, then a saver module serializes all tiddlers to the target
- `SAV-UC02` [P2] Wiki autosaves after edits settle (SAV-R02, SAV-R06)
  - Given pending edits, when the change queue drains and autosave fires, then the wiki is saved once and tc-dirty clears

## Non-functional
- `NF01` Tiddlers are immutable value objects; any change produces a new tiddler instance and a queued change event, never an in-place mutation.
- `NF02` All persistent state is a flat map of title to tiddler fields; there is no relational schema or database engine in core.
- `NF03` created and modified fields store Date objects and are omitted entirely when the timestamp-disable config tiddler is set to yes.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream TiddlyWiki/TiddlyWiki5 at commit 4e396e0cefaff60b175358ab3d930f4e65cd032a on branch master, focused on boot/, core/ and the classic browser edition.
- `A02` Server editions, sync adaptor plugins and the plugin library are out of scope; sync behavior is described through the syncer contract only.
- `A03` TiddlyWiki is a single-author local-first tool; multi-user concerns appear only through sync adaptor status (login, read-only, anonymous).

## Constraints
- **team**: na: upstream open-source project (TiddlyWiki/TiddlyWiki5) maintained by Jeremy Ruston; no fixed delivery team
- **deadline**: na: no fixed delivery deadline; continuous upstream development on master
- **budget_monthly**: na: no budget; runs in the browser or a single Node.js process
- **infra_allowed**: ['browser edition', 'node.js edition', 'tiddlyweb server', 'filesystem saver modules', 'github/gitlab/gitea sync adaptors', 'http put saver']
- **infra_forbidden**: []

## Technical plan
- **runtime**: JavaScript in the browser (classic edition) and Node.js editions; no server required in core (NF02)
- **store**: in-memory flat map title -> tiddler fields, with shadow tiddlers from module sources and queued change events (STR-R01, STR-R04, NF02)
- **content**: wikitext parsed into typed parse-tree nodes by ordered regex-claimed rules; rendered to HTML/widgets (CNT-R01, CNT-R11)
- **queries**: bracketed filter language compiled via wiki.compileFilter with lazily streamed operators (FLT-R01, FLT-R10, FLT-R11)
- **persistence**: saver modules serialize the whole store to downloads, filesystem (browser extensions), HTTP PUT, TiddlyWeb or git forges (SAV-R03, SAV-R04)
- **sync**: syncer task queue (save/delete/load/sync-from-server) driven by a compiled sync filter against a pluggable sync adaptor (SYN-R01, SYN-R04)
- `D01` All persistent state is a flat title-to-fields map with no database engine or relational schema
  - because: tiddlers are the atomic unit and the local-first model must work fully offline in a browser (NF02, TID-R01)
  - rejected: a database or normalized entity model behind the store
  - accepted_loss: cross-tiddler queries run as filter expressions, not SQL joins
  - revisit_when: store size makes full-map scans too slow
- `D02` Tiddlers are immutable value objects; edits add a new tiddler with the same title and fields merge left-to-right
  - because: immutability makes change events and sync diffs trivially correct (TID-R01, TID-R04, NF01, STR-R04)
  - rejected: in-place field mutation
  - accepted_loss: every edit allocates a new tiddler and re-indexes dependents
  - revisit_when: memory pressure on very large wikis
- `D03` Shadow tiddlers ship with the code as defaults and real tiddlers override them by title, with safe mode able to strip overrides
  - because: plugins and core UI need overridable defaults without a separate layer (STR-R01, STR-R02, STR-R10)
  - rejected: a dedicated defaults table or config files
  - accepted_loss: every lookup must check real before shadow
  - revisit_when: override lookup cost becomes measurable
- `D04` Sync is pull-and-push through a pluggable adaptor with a throttle interval and typed task queue, not live replication
  - because: adaptors differ wildly (TiddlyWeb, git forges, HTTP PUT) and offline-first requires queued work (SYN-R04, SYN-R05, SYN-R06, constraints.infra_allowed)
  - rejected: server-side replication or websockets as the primary mechanism
  - accepted_loss: remote changes are seen only on poll intervals; conflicts resolve last-writer-wins per tiddler
  - revisit_when: collaborative editing demands real-time convergence

## Data model
- **Tiddler**: title, text, type, tags, created, modified, creator, modifier, revision, draft.of, plugin-type, version
  - title -> ShadowTiddler (one-to-one)
  - title -> SyncTask (one-to-many)
  - title -> TiddlerInfo (one-to-one)
- **ShadowTiddler**: title, source, tiddler
  - title -> Tiddler (one-to-one)
- **PluginTiddler**: title, plugin-type, version, text
  - title -> Tiddler (one-to-one)
- **WikiStore**: tiddlers, shadow_tiddlers, plugin_tiddlers, indexers
  - tiddlers -> Tiddler (one-to-many)
  - shadow_tiddlers -> ShadowTiddler (one-to-many)
  - plugin_tiddlers -> PluginTiddler (one-to-many)
- **ParseTree**: type, attributes, children
  - attributes -> Tiddler (many-to-one)
  - children -> TextReference (one-to-many)
- **TextReference**: title, field, index
  - title -> Tiddler (many-to-one)
- **FilterExpression**: source, operators, operand
  - operators -> FilterOperator (one-to-many)
  - source -> Tiddler (many-to-one)
- **FilterOperator**: name, prefix, operand
  - operators -> FilterExpression (many-to-one)
- **SaverHandler**: wiki, dirtyTracking, numChanges, pendingAutoSave
  - wiki -> SaverModule (one-to-many)
  - wiki -> WikiStore (one-to-one)
- **SaverModule**: name, capabilities, wikiSaver
  - name -> SaverHandler (many-to-one)
- **Syncer**: syncadaptor, tiddlerInfo, taskQueue
  - taskQueue -> SyncTask (one-to-many)
  - tiddlerInfo -> TiddlerInfo (one-to-many)
  - syncadaptor -> WikiStore (one-to-one)
- **TiddlerInfo**: title, revision, adaptorInfo, changeCount
  - title -> Tiddler (one-to-one)
  - title -> Syncer (many-to-one)
- **SyncTask**: type, title
  - type -> Syncer (many-to-one)
  - title -> Tiddler (many-to-one)

## Contracts
- Contract `wiki_rendering` [screen] content -> tiddlers -> store (CNT-R01, CNT-R02, CNT-R04, CNT-R05, CNT-R08, CNT-R09, CNT-R10)
  - idempotency: parse trees are rebuilt deterministically from tiddler fields on each render; missing targets render a placeholder (CNT-R01, CNT-R09)
- Contract `store_changes` [event] store -> savers -> sync -> filters (STR-R01, STR-R02, STR-R04, STR-R05, STR-R06, TID-R04)
  - idempotency: change events carry old and new tiddler state and are flushed in order, so listeners see a consistent sequence (STR-R04, STR-R05)
  - on_failure: queued change events retry on the next flush; indexers resubscribe to the event stream (STR-R05, STR-R06)
- Contract `whole_wiki_save` [http] savers -> save_targets (SAV-R01, SAV-R02, SAV-R03, SAV-R04, SAV-R05, SAV-R07)
  - idempotency: whole-wiki saves serialize the full store, so repeating a save overwrites the same target deterministically (SAV-R03, SAV-R05)
- Contract `sync_adaptor` [http] sync -> sync_adaptors (SYN-R01, SYN-R02, SYN-R03, SYN-R04, SYN-R05, SYN-R07, SYN-R08, SYN-R09)
  - idempotency: each synced title tracks revision and changeCount so unchanged tiddlers are not re-uploaded (SYN-R02, SYN-R03)
- Contract `filter_queries` [screen] filters -> content -> sync -> savers (FLT-R01, FLT-R02, FLT-R05, FLT-R06, FLT-R08, FLT-R10, FLT-R11, FLT-R12)
  - idempotency: compiled filters are pure functions over the store and can be reused safely (FLT-R10, FLT-R11, FLT-R12)

---
Gate status: OK
