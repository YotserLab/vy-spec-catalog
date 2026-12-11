# Spec (generated; do not edit)

**Self-hosted, offline-first personal wiki where Markdown pages, a Lua scripting layer and an auto-maintained object index make notes queryable, programmable and shareable.**  (size L)

**Users:** owner: Space owner who writes Markdown pages, runs commands and Lua scripts, and configures sync, templates and libraries; reader: Anonymous visitor of a publicly shared space who can read files and rendered pages but cannot write or see history; editor: Authenticated user on a shared space with write access to files, revision and conflict APIs

**Scope:** page and document naming rules, uniqueness and case-insensitive link resolution; hashtag/tag scoping rules and frontmatter-driven user tags; object index extraction (pages, tasks, items, paragraphs, headers, tables, data blocks, documents, relations); Space Lua integrated queries (SLIQ) used to select, filter and render objects; page templates, slash templates and item templates; offline-first file sync between client and server with merge and in-editor conflicts; push/pull/sync sharing of pages to external destinations (HTTP, GitHub, other SilverBullet spaces); Space Lua scripts, commands, widgets and plugs as the extension mechanism

**Out of scope:** authentication provider internals (OIDC, OAuth, device code flows) beyond access-level outcomes; real-time collaborative editing protocol (Yjs-like) and CRDT merge internals; the CodeMirror editor UI, theming and workbench layout; plug build/distribution tooling and Deno runtime specifics; search engine ranking internals and indexing performance tuning; starter kits content and Library Manager package resolution details

## wiki (PG) - Pages and documents in a Space with strict naming rules, case-insensitive link resolution and hashtag scoping for tags.
- **Page**: name, frontmatter, tags, content
- **Document**: name, mime_type, size
- **Folder**: path
- `PG-R01` Page and document names must be non-empty and unique across the space; a page named X is stored as the file X.md.
- `PG-R02` Names cannot start with '.', '^' or '/', cannot contain '|', '@', '#', '[[' or ']]', cannot contain '//' and cannot end in '.md'.
- `PG-R03` Names cannot contain a '.' that is bounded on both sides by the start or end of the name or by '/'.
- `PG-R04` Names preserve case; a link resolves by exact match first, then falls back to case-insensitive match by name for bare links or by path suffix for qualified links.
- `PG-R05` Pages under Library/ are library pages holding configuration and implementation details; other pages are content pages navigated via the page picker.
- `PG-R06` The frontmatter tags attribute assigns user tags to the page object; a paragraph containing only hashtags applies them to the page.
- `PG-R07` Hashtag scope is positional: in an item it tags the item, in a task the task, in a paragraph the paragraph, in a heading the header and in a table row the table row.
- `PG-R08` Hashtags cannot contain whitespace or any of !@#$%^&*(),.?":{}|<>\ and cannot be digits only; wrapping the tag in angle brackets allows special characters.
- `PG-R09` A fenced code block whose language is a hashtag does not tag the block; the hashtag becomes the root tag of the data objects inside it.
- `PG-R10` Non-Markdown files become document objects derived from file metadata; their binary content is never parsed for objects.
- `PG-R11` Wiki links use double brackets, support an alias after a pipe and can point to a header on the same page.
- `PG-R12` Links to other pages render as navigation; transclusions embed the target page content inline.
- `PG-R13` Deleting a page removes its file and every indexed object derived from it; the index then reflects only remaining files.
- `PG-R14` Tags under the meta/ prefix and pages under Library/ are system pages used for configuration and are exempt from normal content browsing.

**Stories:**
- `PG-UC01` [P1] Owner creates a page with a valid name and navigates to it (PG-R01, PG-R02, PG-R05)
  - Given a valid name like 'Project Notes', when the owner creates the page, then file 'Project Notes.md' exists in the space
  - Given a name ending in '.md' or containing '//', when creation is attempted, then it is rejected
- `PG-UC02` [P1] Reader follows a wiki link to another page (PG-R04, PG-R11)
  - Given a page named 'Note', when another page links [[note]], then resolution falls back case-insensitively and opens 'Note'
  - Given a link [[Target|alias]], when rendered, then it displays 'alias' and navigates to Target
- `PG-UC03` [P1] Owner tags a task inline with a hashtag (PG-R07, PG-R08)
  - Given a task '- [ ] Buy milk #errands', when indexed, then the task object carries user tag 'errands'
  - Given a hashtag '#my tag' with a space, when parsed, then it is not recognized as a tag unless written #<my tag>
- `PG-UC04` [P2] Owner attaches frontmatter tags to a page (PG-R06)
  - Given a page with frontmatter 'tags: garden', when indexed, then the page object lists 'garden' among its user tags
- `PG-UC05` [P3] Owner opens a PDF stored in the space (PG-R10)
  - Given a file photo.pdf in the space, when opened, then a document object exists built from file metadata without parsing content

## index (IX) - Auto-maintained object index that extracts typed, queryable records (pages, tasks, items, relations) from every page in the space.
- **IndexedObject**: ref, tag, tags, itags, inComment, attributes
- **Relation**: from, to, type
- `IX-R01` Every object has exactly one root tag naming its kind (page, task, item, paragraph, header, table, data, document or relation) plus optional user tags.
- `IX-R02` An object's ref is its page name for page objects, page@position for inline objects, and an anchor name replaces the default ref when present.
- `IX-R03` Every object exposes tags (explicit user tags), itags (root tag, user tags and tags inherited from the containing page) and optional custom attributes.
- `IX-R04` Objects parsed from inside an HTML comment are flagged with inComment set to true.
- `IX-R05` Relation objects are derived automatically from links, mentions and typed attributes that appear in pages.
- `IX-R06` Space files are the source of truth; the index is derived and a reindex command rebuilds it completely.
- `IX-R07` Saving a page updates its indexed objects incrementally without requiring a full reindex.
- `IX-R08` Custom attributes on objects can be restricted by type and allowed values through tag schemas.
- `IX-R09` Task objects capture the checkbox completion state of list items; table objects are extracted one per row.
- `IX-R10` Data blocks are fenced code blocks whose language is a hashtag; each produces objects carrying that custom root tag.
- `IX-R11` Object refs are globally unique within the index; an anchor name intentionally replaces the positional ref of its object.
- `IX-R12` The graph view and X-Ray overlay read the same index to visualize objects and their relations.
- `IX-R13` Objects under meta/ system tags or Library pages are indexed like any other but drive configuration rather than content queries.

**Stories:**
- `IX-UC01` [P1] Owner queries all open tasks across the space (IX-R01, IX-R03, IX-R09)
  - Given tasks in several pages, when a query for tag 'task' with unchecked state runs, then all matching task objects are returned
  - Given a task tagged '#upnext', when queried by user tag 'upnext', then it is returned alongside its root tag 'task'
- `IX-UC02` [P1] Owner sees which pages link to a given page (IX-R05)
  - Given page A links to page B, when relations are inspected, then a relation object connects A to B
- `IX-UC03` [P2] Owner anchors an object and references it by name (IX-R02, IX-R11)
  - Given a task with anchor '$rent', when indexed, then its ref is 'rent' instead of page@position
- `IX-UC04` [P2] Owner rebuilds the index after suspected corruption (IX-R06)
  - Given stale index entries, when Space: Reindex runs, then the index is rebuilt purely from current space files
- `IX-UC05` [P3] Reader inspects objects inside a commented-out section (IX-R04)
  - Given a task inside an HTML comment, when indexed, then the object has inComment true and is excluded from normal results

## query (QY) - Space Lua integrated query syntax (SLIQ) for selecting, filtering, aggregating and rendering objects from any Lua collection.
- **Query**: from, where, group_by, having, order_by, limit, offset, select
- **QueryResult**: rows, rendered
- `QY-R01` Integrated queries use the syntax query[[ ... ]] which is valid Lua because [[...]] is a string literal and the call omits parentheses.
- `QY-R02` The from clause is the only mandatory clause; where, group by, having, order by, limit, offset and select may appear in any order.
- `QY-R03` Queries operate on any Lua collection, not only on the object index.
- `QY-R04` order by supports asc, desc, custom comparators via using and nulls first or last placement.
- `QY-R05` Aggregate functions accept an optional intra-aggregate order by and a filter (where ...) clause.
- `QY-R06` Queries embedded in page Markdown render live and refresh when the underlying index changes.
- `QY-R07` The standard library ships item templates (templates.pageItem, fullPageItem, taskItem, taskItemFull, itemItem, paragraphItem, tagItem) that render query rows as linked lists.
- `QY-R08` The index API exposes named collections such as index.tasks(), index.pages() and index.objects(tag) for use inside queries.
- `QY-R09` The select clause may call Space Lua functions to transform or compute values per row.

**Stories:**
- `QY-UC01` [P1] Owner embeds a live task list on a dashboard page (QY-R01, QY-R02, QY-R06, QY-R08)
  - Given a page with query[[from index.tasks() where ...]], when tasks change, then the rendered list updates without reloading
- `QY-UC02` [P1] Owner aggregates objects by tag with counts (QY-R05, QY-R09)
  - Given objects of several tags, when a query groups by tag and counts, then one row per tag with its count is returned
- `QY-UC03` [P2] Owner sorts results with null placement control (QY-R04)
  - Given rows with null sort keys, when order by uses nulls last, then null rows appear after non-null rows
- `QY-UC04` [P3] Reader views a page containing a query (QY-R06)
  - Given a public page with an embedded query, when a reader opens it, then the query result is rendered for them

## templates (TP) - Page templates, slash templates and item templates that generate new pages, insert text and render query rows using ${} placeholders.
- **PageTemplate**: page_name, suggestedName, confirmName, openIfExists, command, key, frontmatter, priority
- **SlashTemplate**: page_name, description, priority, contexts
- `TP-R01` A page tagged meta/template/page is a page template; its body becomes the new page's text and the marker |^| indicates where the cursor lands.
- `TP-R02` ${expression} placeholders in template bodies are evaluated by Space Lua at instantiation time.
- `TP-R03` The suggestedName frontmatter key proposes the name for the new page and may itself contain expressions such as a date.
- `TP-R04` confirmName defaults to true, meaning the user is asked to confirm the suggested name; when false the name is used directly.
- `TP-R05` openIfExists true makes instantiation open the existing page when the suggested name already exists instead of failing.
- `TP-R06` The command frontmatter key also registers the template as a named command; key and mac bind shortcuts but only take effect when command is set.
- `TP-R07` The frontmatter key injects frontmatter into the new page; a literal block (|) lets ${...} be evaluated while a nested mapping is copied unchanged.
- `TP-R08` The priority key orders template command creation, and a template declaring the same command name as a built-in overrides it.
- `TP-R09` A page tagged meta/template/slash defines a slash command named after the last segment of its page name.
- `TP-R10` Slash templates support description, priority, onlyContexts and exceptContexts frontmatter keys to control availability.
- `TP-R11` Item templates render each row of a query; the standard library provides pageItem, fullPageItem, taskItem, taskItemFull, itemItem, paragraphItem and tagItem.
- `TP-R12` Template and slash commands register when scripts load; because template pages contain no Space Lua, creating or renaming one requires a script reload to take effect.
- `TP-R13` Page templates can be triggered via the 'Page: From Template' command or via their registered command or keyboard shortcut.

**Stories:**
- `TP-UC01` [P1] Owner creates a meeting-notes page from a template (TP-R01, TP-R02, TP-R03, TP-R04)
  - Given a template tagged meta/template/page with suggestedName 'Meetings/', when triggered, then a new page is created with the template body and cursor at |^|
  - Given confirmName false, when the template runs, then the suggested name is used without prompting
- `TP-UC02` [P1] Owner inserts a checklist via a slash template (TP-R02, TP-R09)
  - Given a page 'Library/Slash Templates/action-items' tagged meta/template/slash, when the user types /action-items, then the body is inserted at the cursor with placeholders evaluated
- `TP-UC03` [P2] Owner registers a template as a command with a shortcut (TP-R06, TP-R08)
  - Given a template with command 'Garden: New Bed' and key binding, when scripts load, then the command appears and the shortcut triggers it
- `TP-UC04` [P2] Owner renders query rows with a custom item template (TP-R11)
  - Given a query selecting pages, when select uses templates.pageItem, then each row renders as a linked page item
- `TP-UC05` [P3] Owner reuses an existing page instead of duplicating it (TP-R05)
  - Given openIfExists true and the suggested name already exists, when the template runs, then the existing page opens

## sync (SY) - Offline-first synchronization of space files between client and server with throttled saves, gitignore-style ignores and server-side merge with in-editor conflicts.
- **SyncedFile**: path, local_hash, remote_hash, dirty
- **SyncConflict**: path, local_version, remote_version
- States SyncedFile: clean -> dirty -> synced | conflicted
- States SyncConflict: open -> resolved_local | resolved_remote
- `SY-R01` SilverBullet is offline-first; pages are cached locally (IndexedDB in the browser) and edits reconcile automatically when the server is reachable again.
- `SY-R02` Saves are throttled to about 2 seconds, after which the page is saved and synced immediately.
- `SY-R03` All pages sync by default; non-Markdown documents are fetched on demand and sync only when config sync.documents is set to true.
- `SY-R04` The sync.ignore option accepts a string or list of gitignore-style patterns; the space's own .gitignore file is never read.
- `SY-R05` Concurrent edits to the same file are merged server-side where safe; when both sides touched the same words an in-editor resolvable conflict is written and the user is notified.
- `SY-R06` In the browser, sync runs inside a service worker, so it only runs while a SilverBullet tab is active and may be delayed by browser background throttling.
- `SY-R07` A progress indicator appears in the top bar when a sync cycle takes longer than about one second.
- `SY-R08` Sync-related configuration must be set in the Library/Config page via config.set; the same settings elsewhere are ignored.
- `SY-R09` File reads use GET or HEAD and writes use PUT, PATCH or DELETE on the /.fs/ endpoint; paths containing dot-prefixed components are refused.
- `SY-R10` Server access levels classify routes: /.shell, /.proxy/, /.runtime/ and /.revisions require Write while /.revisions/_sync and _conflicts metadata are readable at Read level.
- `SY-R11` Publishing shares current content only; reading revision history requires Write access even though sync metadata is readable.

**Stories:**
- `SY-UC01` [P1] Owner edits a page offline and syncs on reconnect (SY-R01, SY-R02)
  - Given the server is unreachable, when the owner edits and saves a page, then the edit is cached locally
  - Given the connection returns, when the next sync cycle runs, then the cached edit is pushed and merged
- `SY-UC02` [P1] Two editors change the same file concurrently (SY-R05)
  - Given both sides edited different regions, when sync runs, then the server merges automatically
  - Given both sides edited the same words, when sync runs, then an in-editor conflict is created and the user is notified
- `SY-UC03` [P2] Owner excludes large files from sync (SY-R03, SY-R04, SY-R08)
  - Given config.sync.ignore lists '*.pdf', when sync runs, then PDF files are not transferred
  - Given sync.ignore is set outside Library/Config, when sync runs, then the setting has no effect
- `SY-UC04` [P3] Reader browses a public space without write access (SY-R10, SY-R11)
  - Given an anonymous reader, when they request revision history or /.shell, then access is denied
  - Given an authenticated reader, when they request /.revisions/_sync metadata, then it is readable

## sharing (SH) - Page sharing via frontmatter-declared shares with push/pull/sync modes, per-destination content transforms and pluggable providers.
- **Share**: uri, mode, hash, transform
- **ShareProvider**: name, supported_modes
- States Share: active -> removed
- `SH-R01` A share is declared by frontmatter keys share.uri (the external location as a URI) and share.mode which is one of push, pull or sync.
- `SH-R02` Pull and sync write a share.hash key recording the hash of text agreed with the remote; push needs no record because it compares the page with the remote directly.
- `SH-R03` In push mode share.* keys are always stripped and the page is transformed before publishing: wiki links to other pages become plain text, transclusions are removed and HTML comments are stripped except baked-section markers.
- `SH-R04` Baked sections (live content such as queries and templates) are evaluated and replaced by their current result when the destination cannot run them; SilverBullet destinations do not bake.
- `SH-R05` Default transforms per destination are links on and comments on for every provider, with bake off for SilverBullet spaces and bake on for GitHub files, gists and anything else.
- `SH-R06` share.transform set to false publishes the page unchanged apart from share.* keys; a table value toggles individual transform steps.
- `SH-R07` Library pages and pages tagged meta or meta/... are published as they are, except that their share.* keys are removed.
- `SH-R08` The 'Share: Unshare' command stops sharing, removes the share.* frontmatter keys and leaves the already-published copy in place.
- `SH-R09` Built-in providers are plain https URIs (pull only), GitHub repository files and gists (push and pull) and other SilverBullet spaces (push, pull and sync).
- `SH-R10` Push to GitHub requires signing in through a device code or a configured personal access token.
- `SH-R11` Content transforms apply only to push; pull and sync copy the page as it is minus the share.* keys.
- `SH-R12` Custom providers implement the share transform service and are selected through the 'Share: Page' command which lists enabled providers.

**Stories:**
- `SH-UC01` [P1] Owner pushes a page to a public https location in pull mode (SH-R01, SH-R09)
  - Given a page with share.uri https and mode pull, when Share: Page runs, then content is fetched and imported into the space
  - Given mode push on a plain https URI, when sharing is attempted, then it is not offered because https supports pull only
- `SH-UC02` [P1] Owner publishes a note to GitHub with links rewritten (SH-R03, SH-R05, SH-R10)
  - Given a page linking to [[Other Page]], when pushed to a GitHub file, then the published copy shows plain text instead of a dead link
  - Given no GitHub credentials, when push is attempted, then device-code sign-in or a personal token is required
- `SH-UC03` [P2] Owner syncs a page bidirectionally with another SilverBullet space (SH-R01, SH-R02, SH-R09)
  - Given a sync share, when the remote changes, then the next sync pulls it and updates share.hash
  - Given both sides changed since the last hash, when sync runs, then the conflict is detected via share.hash
- `SH-UC04` [P2] Owner stops sharing but keeps the published copy (SH-R08)
  - Given an active share, when Share: Unshare runs, then share.* keys are removed and the remote copy remains
- `SH-UC05` [P3] Owner publishes a page byte-identical (SH-R06)
  - Given share.transform false, when the page is pushed, then the remote content equals the source minus share.* keys

## extensions (LX) - Extensibility model: Space Lua scripts in Library pages, installable libraries, commands/widgets and lower-level TypeScript plugs.
- **SpaceLuaScript**: page, code_block, registrations
- **Command**: name, key, mac, source
- **Library**: name, contents
- **Plug**: bundle, capabilities
- States Library: installed -> updated -> removed
- `LX-R01` Space Lua scripts live in space-lua fenced code blocks on pages under Library/ and are active across the entire space.
- `LX-R02` Scripts can define functions, commands, widgets and event handlers that participate in the editor and index lifecycle.
- `LX-R03` Libraries are collections of Space Lua scripts, templates and pages distributed as SilverBullet spaces and installed through the Library Manager.
- `LX-R04` Commands can bind keyboard shortcuts through key and a mac-specific variant; bindings apply only when the command exists.
- `LX-R05` Plugs are TypeScript bundles compiled to .plug.js assets that run in web workers and expose lower-level integration points than scripts.
- `LX-R06` Commands, widgets and slash commands are (re)registered when scripts load; editing a script reloads its registrations.
- `LX-R07` New behavior should prefer libraries or Space Lua; plugs are reserved for integrations needing TypeScript or deeper hooks.
- `LX-R08` Libraries may provide virtual pages that serve generated content without a backing file in the space.

**Stories:**
- `LX-UC01` [P1] Owner installs a library to gain commands and templates (LX-R03, LX-R06)
  - Given a library space, when installed via the Library Manager, then its scripts, templates and commands become available
- `LX-UC02` [P1] Owner writes a Space Lua script that reacts to page saves (LX-R01, LX-R02)
  - Given a space-lua block under Library/Config registering an event handler, when a page is saved, then the handler runs
- `LX-UC03` [P2] Owner binds a command to a keyboard shortcut (LX-R04)
  - Given a command with key set, when the user presses it, then the command executes; the mac key applies only on macOS
- `LX-UC04` [P3] Developer ships a plug for a deep integration (LX-R05, LX-R07)
  - Given a TypeScript plug bundled as .plug.js, when loaded, then it runs in a web worker with access to plug APIs

## Non-functional
- `NF01` Page saves are throttled to about 2 seconds before syncing; edits reconcile when the connection returns.
- `NF02` Content of non-Markdown documents is never synced by default; pages always are, and documents sync only when explicitly enabled.
- `NF03` Sync ignore patterns use gitignore syntax and are read only from configuration, never from a .gitignore file in the space.
- `NF04` The object index is derived state that can always be rebuilt from space files via a reindex command.
- `NF05` Server write access to hidden dot-paths and history/shell/proxy/runtime endpoints is denied; file reads use GET/HEAD and writes PUT/DELETE/PATCH.
- `NF06` The object index flags objects originating inside HTML comments with inComment true and excludes them from normal query results unless requested.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 474653a on main; coverage is partial (wiki, index, query, templates, sync, sharing, extensions).
- `A02` SilverBullet runs as a personal single-space wiki; multi-user collaboration exists mainly through sharing and public spaces.
- `A03` Page names, not paths, are the canonical identity of a page; names may contain slashes but never end in .md.
- `A04` Space Lua is a Lua dialect; rules about it describe its query/template surface, not general Lua semantics.

## Constraints
- **team**: na: upstream is maintained by a single lead author (Zef Hemel) with community contributors; no fixed delivery team
- **deadline**: na: continuously released open-source project with no fixed delivery deadline
- **budget_monthly**: na: self-hosted single process; no dedicated infrastructure budget upstream
- **infra_allowed**: ['single Rust binary or Docker container', 'plain filesystem folder as space storage', 'git remote for revisions and sharing', 'headless Chrome runtime for server-side Lua']
- **infra_forbidden**: ['kubernetes', 'kafka', 'service-mesh', 'managed relational database', 'microservices']

## Technical plan
- **backend**: Rust server (server/) exposing HTTP file API, WebSocket sync, auth and SSR; serves the prebuilt client bundle
- **frontend**: TypeScript client on CodeMirror 6 + Preact, bundled with esbuild
- **scripting**: Space Lua plugs executed in a headless-Chrome/Deno runtime
- **storage**: plain filesystem folders holding Markdown files plus a git-backed revision store
- **sharing**: pluggable ShareProvider implementations over HTTPS, GitHub API and git remotes
- `D01` Keep space content as plain Markdown files in a folder as the canonical store
  - because: Offline-first requirement (NF01, SY-R01): files are the source of truth, the object index is derived state rebuildable via reindex (NF04)
  - rejected: Embedded database as canonical store
  - accepted_loss: No ad-hoc queries without the derived index; concurrent same-word edits need conflict UI (SY-R05)
  - revisit_when: Multi-writer collaboration needs finer-grained merge than file-level sync
- `D02` Sync via hashed file comparison over WebSocket/HTTP with ~2s save throttle
  - because: NF01 throttling and SY-R02/SY-R09 define the wire behavior; cheap to reconcile offline edits
  - rejected: Full operational-transform or CRDT sync protocol
  - accepted_loss: Same-word concurrent edits surface as in-editor conflicts instead of auto-merge (SY-R05)
  - revisit_when: Real-time multi-cursor editing becomes a requirement
- `D03` Extend the wiki with Space Lua plugs (commands, widgets, syscalls) instead of native plugins
  - because: Users script queries, templates and commands without recompiling; plugs are versioned space content (LX rules)
  - rejected: Closed set of built-in features only
  - accepted_loss: Lua dialect quirks and runtime sandbox limits (headless-Chrome runtime)
  - revisit_when: Plug sandbox escapes or performance ceilings block core features
- `D04` Share pages through pluggable providers (HTTPS pull, GitHub push/pull, other SilverBullet spaces) with content transforms
  - because: SH-R01/SH-R09: one share.uri/share.mode contract covers push, pull and sync destinations
  - rejected: Single hard-coded export format
  - accepted_loss: Transforms must strip wiki-only syntax per destination (SH-R03, SH-R05)
  - revisit_when: A provider needs bidirectional semantics beyond push/pull/sync

## Data model
- **Page**: name, frontmatter, tags, content
  - name -> Folder (many-to-one)
  - page_name -> PageTemplate (one-to-many)
- **Document**: name, mime_type, size
  - name -> Folder (many-to-one)
- **Folder**: path
- **IndexedObject**: ref, tag, tags, itags, inComment, attributes
  - ref -> Page (many-to-one)
- **Relation**: from, to, type
  - from -> IndexedObject (many-to-one)
- **Query**: from, where, group_by, having, order_by, limit, offset, select
- **QueryResult**: rows, rendered
  - query -> Query (many-to-one)
- **PageTemplate**: page_name, suggestedName, confirmName, openIfExists, command, key, frontmatter, priority
  - page_name -> Page (many-to-one)
- **SlashTemplate**: page_name, description, priority, contexts
- **SpaceLuaScript**: page, code_block, registrations
  - page -> Page (many-to-one)
- **Command**: name, key, mac, source
- **Library**: name, contents
- **Plug**: bundle, capabilities
- **Share**: uri, mode, hash, transform
  - uri -> ShareProvider (many-to-one)
- **ShareProvider**: name, supported_modes
  - uri -> Share (one-to-many)
- **SyncedFile**: path, local_hash, remote_hash, dirty
- **SyncConflict**: path, local_version, remote_version
  - path -> SyncedFile (many-to-one)

## Contracts
- Contract `file_api` [http] sync -> wiki -> index -> extensions (SY-R09, SY-R10, PG-R01)
  - idempotency: File reads GET/HEAD and writes PUT/PATCH/DELETE on /.fs/; path rules and dot-path denial per SY-R09/SY-R10
- Contract `realtime_sync` [event] sync -> sync -> wiki (SY-R01, SY-R02, SY-R05, SY-R06)
  - idempotency: Throttled ~2s saves; merge is hash/word based and conflicts are written as resolvable in-editor conflicts (SY-R05)
  - on_failure: Offline edits stay in IndexedDB and reconcile on reconnect; unresolved same-word conflicts surface to the user (SY-R01, SY-R05)
- Contract `share_push_pull` [http] sharing -> wiki -> GitHub -> remote SilverBullet space -> HTTPS endpoint (SH-R01, SH-R02, SH-R03, SH-R09, SH-R10)
  - idempotency: share.hash records agreed content for pull/sync; push compares against remote directly and strips share.* keys (SH-R02, SH-R03)
  - on_failure: Failed push leaves local page unchanged; share.* frontmatter can be removed via Unshare (SH-R08)
- Contract `github_auth` [http] sharing -> GitHub (SH-R10)
  - idempotency: Device-code or personal-access-token sign-in; token reuse per SH-R10
- Contract `lua_runtime` [job] extensions -> query -> index -> templates (QY-R01, IX-R04, LX-R01)
  - idempotency: Space Lua queries/templates are evaluated on demand against the derived index; reindex rebuilds state (NF04)
  - on_failure: A failing plug command/script logs an error and does not corrupt space files

---
Gate status: OK
