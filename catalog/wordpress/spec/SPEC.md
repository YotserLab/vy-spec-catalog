# Spec (generated; do not edit)

**Self-hosted web publishing platform where users create posts and pages, organize them with taxonomies, moderate comments and extend the system with plugins and themes.**  (size L)

**Users:** administrator: Site owner with all capabilities, including managing users, plugins, themes and options; editor: Content manager who can publish, edit and delete any post and moderate comments; author: Writer who can publish and edit their own posts but not others'; contributor: Writer who can draft posts but cannot publish them; subscriber: Registered user who can only read content and manage their profile; visitor: Anonymous request with no account; sees only public content and may submit comments; plugin_code: Plugin or theme code executing in-process via hooks; can intercept filters and observe actions on every write

**Scope:** post types, post statuses, slug uniqueness, trash/restore and revisions for posts, pages and custom post types; hierarchical and flat taxonomies, term uniqueness rules and term-to-object assignment; users, roles, capability resolution including meta capabilities and the five built-in roles; comment submission, approval states, threading, duplicate and flood detection, trash and spam; plugin and theme activation, the hook system (actions and filters), options, transients, WP-Cron and rewrite flushing; the WP REST API route registration and permission callback contract

**Out of scope:** wp-admin screen rendering, block editor internals and the customizer; multisite network administration beyond noting where network options diverge; WooCommerce and other third-party plugin business logic; translation/i18n internals, media library UI and image editing pipelines; HTTP request authentication cookies internals beyond capability checks; full REST endpoint catalog; only the registration and permission contract is specified

## content (CNT) - Posts, pages and custom post types — status lifecycle, slug uniqueness, trash/restore, revisions, categories and attachments.
- **Post**: ID, post_type, post_status, post_title, post_name, post_author, post_parent, post_date, post_password, comment_status, ping_status
- **Revision**: ID, post_parent, post_name
- **Attachment**: ID, post_parent, post_mime_type, guid
- States Post: auto-draft -> draft -> pending -> publish | future | private | trash
- `CNT-R01` wp_insert_post defaults post_status to draft and post_type to post; a post type that is not registered causes the write to fail.
- `CNT-R02` Saving with status publish and a post_date_gmt more than one minute in the future stores status future; a future post whose date has passed is stored as publish.
- `CNT-R03` post_name is sanitized through sanitize_title; when empty it is generated from the title for any status except draft, pending and auto-draft, which may keep an empty slug.
- `CNT-R04` post_name must be unique within its post type and status scope; collisions receive a numeric -N suffix and trashed posts get a __trashed suffix so their slug is freed.
- `CNT-R05` The built-in post type requires at least one category unless status is auto-draft; an empty selection falls back to the default_category option.
- `CNT-R06` A user lacking the publish capability cannot set the post slug while the post is pending review; the slug is cleared before the write.
- `CNT-R07` Attachments always store post_status inherit or one of private, trash, auto-draft; any other requested status is coerced to inherit.
- `CNT-R08` A post whose title, content and excerpt are all empty is rejected through the wp_insert_post_empty_content filter before writing.
- `CNT-R09` Trashing a post stores the previous status in the _wp_trash_meta_status meta; untrashing restores it and force delete removes the row permanently.
- `CNT-R10` EMPTY_TRASH_DAYS (default 30) bounds how long trashed posts are kept before automatic purge; a value of zero makes trashing delete immediately.
- `CNT-R11` Saving a post in a non-auto-draft status creates a revision copy linked by post_parent; revisions cannot be published independently.
- `CNT-R12` An unresolvable post_date/post_date_gmt pair fails the write; when only a local date is given the GMT counterpart is derived from the site timezone.
- `CNT-R13` post_parent on hierarchical post types builds a tree, and the default post_parent loop check resets a parent that would create a cycle.
- `CNT-R14` A non-empty post_password marks the post as password protected; revisions and attachments inherit the parent's password protection.
- `CNT-R15` guid is generated once on creation as the post permalink and preserved unchanged on every subsequent update.

**Stories:**
- `CNT-UC01` [P1] Author writes a post and publishes it (CNT-R01, CNT-R02, CNT-R03, CNT-R05)
  - Given an author with publish_posts, when they save a titled post with status publish, then a published post with a sanitized unique slug is stored
  - Given a post_date_gmt one hour in the future, when status publish is saved, then the stored status is future
- `CNT-UC02` [P1] Editor trashes and later restores a post (CNT-R09, CNT-R10, CNT-R04)
  - Given a published post, when it is trashed, then its status becomes trash and its slug gains a __trashed suffix
  - Given a trashed post, when it is restored, then the previous status from _wp_trash_meta_status is reinstated
- `CNT-UC03` [P2] Contributor submits a post for review (CNT-R01, CNT-R06)
  - Given a contributor, when they submit a post, then status pending is stored and the slug is cleared
  - Given an editor approving it, when they publish, then the slug is generated from the title
- `CNT-UC04` [P2] Media attachment follows its parent post (CNT-R07, CNT-R14)
  - Given an attachment uploaded to a password-protected post, when it is viewed, then it inherits the parent's protection
  - Given an attachment save with status publish, when the write completes, then the stored status is inherit
- `CNT-UC05` [P3] Page hierarchy prevents loops (CNT-R13)
  - Given page A with child B, when B is set as parent of A, then the parent is reset to avoid a cycle

## taxonomy (TAX) - Taxonomies bound to post types and their terms — hierarchical or flat, with uniqueness, alias merging and term-to-object assignment rules.
- **Taxonomy**: taxonomy, object_type, hierarchical, capabilities, rewrite_base
- **Term**: term_id, name, slug, description, parent, term_group, count
- **TermRelationship**: object_id, term_taxonomy_id
- `TAX-R01` A taxonomy is registered against one or more object types; term assignment only works for objects whose type is bound to the taxonomy.
- `TAX-R02` A term requires a non-empty name; when slug is not provided it is derived via sanitize_title and must be unique within the taxonomy.
- `TAX-R03` Hierarchical taxonomies accept a parent term that must exist in the same taxonomy; the default term parent filter resets any parent that would create a hierarchy loop.
- `TAX-R04` A duplicate name at the same level and parent is rejected unless an explicitly provided unique slug is given; without one the existing term is returned instead of creating a duplicate.
- `TAX-R05` The alias_of argument merges a new term into an existing term's term_group, which is how term merging keeps relationships on the surviving term.
- `TAX-R06` wp_set_object_terms replaces the object's terms for that taxonomy by default; the append flag adds terms without removing existing ones.
- `TAX-R07` Assigning terms through post tax_input requires the taxonomy's assign_terms capability; without it the input is silently skipped.
- `TAX-R08` Deleting a term removes its object relationships or reassigns them to a chosen term; children of a hierarchical term are reparented to the deleted term's parent.
- `TAX-R09` The built-in category taxonomy is hierarchical and post_tag is not; posts fall back to the default_category option when no category is chosen.
- `TAX-R10` Term count is a cached denormalized value recomputed from object relationships whenever relationships change.
- `TAX-R11` Ancestor and descendant lookups are derived by walking parent chains in memory, not stored as closure tables.
- `TAX-R12` Term meta is stored per term and follows the same add/get/update/delete API as post meta.

**Stories:**
- `TAX-UC01` [P1] Author categorizes a post (TAX-R01, TAX-R06, TAX-R07, TAX-R09)
  - Given a post bound to category, when terms are assigned, then the post's term relationships are replaced with the chosen set
  - Given a contributor without assign_terms, when tax_input is submitted, then the terms are not assigned
- `TAX-UC02` [P1] Editor merges duplicate tags (TAX-R04, TAX-R05)
  - Given two tags with the same name, when the second is created with alias_of the first, then both share a term_group and relationships consolidate
- `TAX-UC03` [P2] Editor builds a category tree (TAX-R03, TAX-R08)
  - Given category Parent with child Child, when Parent is deleted and children are reassigned to its parent, then Child moves up one level
  - Given a term whose new parent is its own descendant, when saved, then the parent is reset to avoid a loop
- `TAX-UC04` [P3] Plugin registers a custom taxonomy (TAX-R01, TAX-R12)
  - Given a plugin calling register_taxonomy for post, when a post is saved with terms for it, then relationships are stored under that taxonomy

## users (USR) - User accounts, roles and the capability system — login uniqueness, password handling, meta capabilities and the five built-in roles.
- **User**: ID, user_login, user_pass, user_email, user_nicename, user_registered, roles
- **Role**: name, label, capabilities
- **UserMeta**: user_id, meta_key, meta_value
- `USR-R01` user_login is required, sanitized to printable characters, limited to 60 characters and must be unique across all users.
- `USR-R02` user_nicename is limited to 50 characters and auto-uniquified with a -N suffix; user_email must be unique across users on create and on change.
- `USR-R03` user_pass is required when creating a user; it is hashed before storage and an empty password triggers a warning and forces a password reset before login.
- `USR-R04` Roles are stored in the wp_capabilities user meta; a user can hold multiple roles and effective capabilities are the union of role capabilities plus per-user capabilities.
- `USR-R05` The built-in roles escalate as subscriber (read only), contributor (write posts, no publish), author (publish own posts), editor (publish and edit others' content) and administrator (all capabilities).
- `USR-R06` current_user_can resolves meta capabilities such as edit_post, delete_post and read_post against the specific object and its author before falling back to primitive capabilities.
- `USR-R07` Users who can publish posts but not others' posts get their own posts' meta capabilities granted through author matching in the meta capability map.
- `USR-R08` wp_create_user creates a user with the site default_role option; wp_insert_user accepts an explicit role argument that overrides it.
- `USR-R09` Self-registration only works when users_can_register is enabled and assigns the default_role; visitors carry no role and only receive public capabilities.
- `USR-R10` Deleting a user requires choosing the fate of their content: reassign posts to another user or delete the content along with the account.
- `USR-R11` Password reset keys expire after a filterable period defaulting to one day; an expired or mismatched key is rejected by check_password_reset_key.
- `USR-R12` User meta follows the same add/get/update/delete API as post meta, with single-row enforcement when the unique flag is set.

**Stories:**
- `USR-UC01` [P1] Administrator creates an editor account (USR-R01, USR-R02, USR-R03, USR-R08)
  - Given an administrator, when they create a user with login, email and role editor, then the account exists with hashed password and editor capabilities
  - Given a login already taken, when creation is attempted, then it fails with existing_user_login
- `USR-UC02` [P1] Contributor edits only their own pending post (USR-R05, USR-R06, USR-R07)
  - Given a contributor, when they call current_user_can(edit_post) on their own post, then it is allowed
  - Given the same contributor on another user's post, when they call edit_post, then it is denied
- `USR-UC03` [P2] User resets a forgotten password (USR-R11)
  - Given a valid reset key, when it is checked within one day, then the password can be changed
  - Given a key older than one day, when checked, then it is rejected
- `USR-UC04` [P2] Administrator deletes a user and reassigns content (USR-R10)
  - Given a user with posts, when deleted with a reassignment target, then the posts belong to the target user

## comments (CMT) - Comment submission and moderation — approval states, threading, duplicate and flood detection, trash and spam handling.
- **Comment**: comment_ID, comment_post_ID, comment_parent, comment_author, comment_author_email, comment_content, comment_approved, comment_type, comment_date_gmt, user_id
- States Comment: pending -> approved | spam | trash; approved -> pending | spam | trash; spam -> approved | trash; trash -> approved | spam
- `CMT-R01` A comment requires an existing comment_post_ID and non-empty comment_content; anonymous commenters must supply author name and email while logged-in users inherit their profile.
- `CMT-R02` comment_approved stores 1 for approved, 0 for pending, spam or trash; the comment_moderation option forces every new comment to pending regardless of other checks.
- `CMT-R03` With comment_previously_approved enabled, a commenter whose email already has an approved comment and who does not match moderation keys is auto-approved.
- `CMT-R04` Comments are rejected when the target post has comments closed, is in trash, or when ping_status forbids the comment type.
- `CMT-R05` Replies nest through comment_parent up to the thread_comments_depth option (default 5); deeper replies attach at the maximum depth.
- `CMT-R06` An exact duplicate — same post, parent, author, email and content on a non-trashed comment — is rejected before insertion.
- `CMT-R07` A comment from the same IP or email less than 15 seconds after the previous one is rejected as flood unless the user can moderate comments.
- `CMT-R08` Content matching disallowed_keys is forced to spam or trash; matching moderation_keys forces pending approval.
- `CMT-R09` Trashing or spamming a comment stores its prior approval state in _wp_trash_meta_status meta; restoring reads that meta to reinstate the status.
- `CMT-R10` Permanently deleting a comment removes its row and reparents its children to top level.
- `CMT-R11` wp_update_comment_count recomputes the approved comment count stored on each post.
- `CMT-R12` comment_type distinguishes comment, pingback and trackback; the pre_comment_approved filter can override the computed approval for any type.

**Stories:**
- `CMT-UC01` [P1] Visitor submits a comment on a published post (CMT-R01, CMT-R02, CMT-R04, CMT-R08)
  - Given an open post and a valid comment, when submitted, then it is stored with approved, pending, spam or trash per the moderation rules
  - Given a post with comments closed, when a comment is submitted, then it is rejected
- `CMT-UC02` [P1] Returning commenter is auto-approved (CMT-R03)
  - Given a commenter email with a prior approved comment, when they comment again without moderation keys, then the comment is approved immediately
- `CMT-UC03` [P2] Editor moderates the queue (CMT-R02, CMT-R09)
  - Given a pending comment, when the editor approves it, then comment_approved becomes 1 and the post count updates
  - Given a spam comment, when restored, then its previous approval status from meta is reinstated
- `CMT-UC04` [P3] Threaded replies respect depth limit (CMT-R05)
  - Given a comment chain five levels deep, when another reply is added, then it attaches at the maximum depth

## extensions (EXT) - Plugin and theme activation, the action/filter hook system, options and transients, WP-Cron scheduling and rewrite flushing.
- **Plugin**: plugin_basename, plugin_file, network_active
- **Theme**: stylesheet, template, status
- **Option**: option_name, option_value, autoload, expiration
- **CronEvent**: hook, timestamp, schedule
- **RewriteRule**: match, query
- States Plugin: inactive -> active -> network_active
- States CronEvent: scheduled -> running -> completed | rescheduled
- `EXT-R01` Plugins are PHP files under wp-content/plugins or wp-content/mu-plugins; activation validates the file exists and carries a plugin header, and must-use plugins are always loaded and cannot be deactivated.
- `EXT-R02` The active plugin list is stored in the active_plugins option and the active theme in the template and stylesheet options; changes take effect on the next request.
- `EXT-R03` add_action/do_action and add_filter/apply_filters implement the hook system; callbacks run in priority order defaulting to 10, filters return a value and actions return nothing.
- `EXT-R04` Post, term, user and comment writes each fire a fixed sequence of pre_* filters, the database write and post_* actions so extensions can intercept or observe every write.
- `EXT-R05` add_shortcode registers a [tag] handler rendered on the_content; shortcode output is inserted without additional escaping.
- `EXT-R06` add_option stores a value with an autoload flag; get_option serves autoloaded values from a single-query runtime cache and update_option creates the option when absent.
- `EXT-R07` Transients are options carrying an expiration timestamp; once expired they are treated as absent and cleaned up lazily.
- `EXT-R08` WP-Cron events live in the cron option; wp-cron.php runs due events on incoming requests unless DISABLE_WP_CRON is defined, and a missed event runs once on the next trigger.
- `EXT-R09` Rewrite rules are stored in the rewrite_rules option and flushed via flush_rewrite_rules when permalink structure or plugin/theme state changes.
- `EXT-R10` wp_enqueue_script and wp_enqueue_style register frontend assets that wp_head and wp_footer print on the page.
- `EXT-R11` The user_has_cap and map_meta_cap filters let extensions grant or revoke capabilities dynamically per request.

**Stories:**
- `EXT-UC01` [P1] Administrator activates a plugin (EXT-R01, EXT-R02, EXT-R09)
  - Given a valid plugin file, when activated, then its basename is added to active_plugins and rewrite rules are flushed
  - Given an invalid plugin path, when activation is attempted, then it fails validation
- `EXT-UC02` [P1] Plugin extends post saving via hooks (EXT-R03, EXT-R04)
  - Given a filter on save_post, when a post is saved, then the callback runs after the database write
  - Given two callbacks at priorities 5 and 20, when the hook fires, then they run in priority order
- `EXT-UC03` [P2] Plugin stores temporary data (EXT-R07)
  - Given a transient set with a one-hour expiry, when read after expiry, then it is absent
- `EXT-UC04` [P3] Scheduled cleanup runs via WP-Cron (EXT-R08)
  - Given a scheduled event whose time passed, when any page request triggers wp-cron, then the event runs once

## rest (RST) - The WP REST API — route registration, permission callbacks, argument validation and JSON responses.
- **RestRoute**: namespace, route, methods, args, permission_callback, callback
- **RestRequest**: method, params, headers
- **RestResponse**: data, status, headers
- `RST-R01` Extensions register REST routes via register_rest_route with a namespace such as wp/v2 and a route path; each route declares HTTP methods and a callback per handler.
- `RST-R02` Every route handler must declare a permission_callback since 5.5; omitting it triggers doing_it_wrong and the route is treated as public.
- `RST-R03` Route args support type, required, default, sanitize_callback and validate_callback; validation failures return a WP_Error mapped to a 400 response.
- `RST-R04` Handlers return WP_REST_Response or WP_Error; successful responses are JSON envelopes with data, status and headers.
- `RST-R05` All registered routes merge into a single server route table exposed at /wp-json/ and the index endpoint lists available namespaces and routes.
- `RST-R06` Core content endpoints for posts, users and terms delegate to the same underlying entities and capability checks as the admin write paths.
- `RST-R07` Route matching picks the most specific registered pattern; unmatched requests return a 404 rest_no_route error.
- `RST-R08` The rest_pre_dispatch filter can short-circuit a request before route matching; rest_post_dispatch can alter the final response.

**Stories:**
- `RST-UC01` [P1] Plugin exposes a custom endpoint (RST-R01, RST-R02, RST-R04)
  - Given a registered route with permission_callback, when a permitted request arrives, then the callback's WP_REST_Response is returned as JSON
  - Given a route without permission_callback, when registered, then a doing_it_wrong notice is emitted
- `RST-UC02` [P2] Client reads posts through the API (RST-R05, RST-R06)
  - Given the wp/v2 namespace, when GET /wp-json/wp/v2/posts is called, then published posts are returned respecting visibility rules
- `RST-UC03` [P3] Invalid arguments are rejected (RST-R03)
  - Given a route arg declared integer, when a non-numeric value is sent, then the response is a 400 rest_invalid_param error

## Non-functional
- `NF01` Every write path (post, term, user, comment) fires a fixed sequence of pre_* filters, the database write and post_* actions so extensions can intercept or observe it.
- `NF02` Options marked autoload are loaded in a single query per request and served from a runtime cache; autoload is the default for new options.
- `NF03` Capability checks run per request through current_user_can and are filterable, so plugins can grant or revoke access dynamically.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream WordPress/WordPress at commit aec18fbd66f0b3d05383408e8a4b0de2c77659da on branch master.
- `A02` Coverage targets wp-includes core behavior; wp-admin UI flows are represented only through the functions they call.
- `A03` Multisite is treated as a deployment variant; network-only divergences are noted but not fully specified.

## Constraints
- **team**: na: upstream is maintained by the WordPress open-source project; the catalog team maintains this spec
- **deadline**: na: ongoing catalog curation with no fixed deadline
- **budget_monthly**: na: runs on any PHP web host; only hosting and a MySQL/MariaDB database apply
- **infra_allowed**: ['PHP web server hosting the WordPress core files (wp-includes, wp-admin)', 'MySQL or MariaDB database accessed through the wpdb abstraction', 'HTTPS endpoint serving wp-json REST routes and wp-login.php', 'filesystem write access to wp-content uploads and plugin/theme directories', 'outbound HTTP for plugin/theme updates, oEmbed, pingbacks and cron triggers', 'wp-cron.php triggered by incoming requests or an external cron hitting the site']
- **infra_forbidden**: ['mandatory external queue, cache, search or object store service (drop-in caches are optional)', 'Kubernetes or container orchestration as a requirement', 'external identity provider or SSO as a requirement (authentication is pluggable)', 'centralized multi-site control plane']

## Technical plan
- **language**: PHP (procedural core functions plus classes in wp-includes)
- **runtime**: WordPress request lifecycle: wp-settings bootstrap, hooks, then template or REST dispatch
- **storage**: MySQL/MariaDB through wpdb: posts table for content, plus options, postmeta, usermeta, termmeta tables
- **extension_model**: in-process plugin/theme code via add_action/do_action and add_filter/apply_filters hooks
- **api**: WP REST API route table served at /wp-json/ with per-route permission_callback
- **scheduling**: WP-Cron events stored in the cron option and fired by wp-cron.php on incoming requests
- `D01` Monolithic PHP core with an in-process hook system instead of an external plugin API or event bus
  - because: EXT-R03/R04 and NF01 require every write to fire a fixed pre_*/post_* sequence synchronously in the same request; constraints.infra_forbidden bars a mandatory queue or service mesh
  - rejected: Decoupled plugin runtime, message bus or gRPC extension interface
  - accepted_loss: Plugins share the PHP process and can crash or slow the whole request
  - revisit_when: Plugin isolation (separate runtime, sandboxing) becomes a security requirement
- `D02` All persistent state in five core tables (posts, options, postmeta, usermeta, termmeta) with generic meta APIs
  - because: CNT-R11 revisions, USR-R04/R12 capabilities and TAX-R12 term meta all ride the same post_parent/user_id/term_id meta pattern on MySQL/MariaDB
  - rejected: Normalized per-feature tables or an external datastore
  - accepted_loss: Schema flexibility comes at the cost of query joins through meta key/value rows
  - revisit_when: Meta-table query volume outgrows indexing strategies on large sites
- `D03` Capability checks resolved per request through current_user_can with filterable meta capabilities
  - because: USR-R04..R07 and NF03 let plugins grant or revoke access dynamically; no session-level permission snapshot exists
  - rejected: Cached role snapshot at login or external authorization service
  - accepted_loss: Every request re-resolves capabilities, adding per-request query cost
  - revisit_when: High-traffic sites need persistent permission caching with invalidation guarantees
- `D04` Slug uniqueness and trash handled by suffixed post_name values instead of separate slug tables
  - because: CNT-R04 appends -N and __trashed suffixes inside the post_type+status scope, keeping lookups on the existing posts index
  - rejected: Dedicated slug registry table enforcing global uniqueness
  - accepted_loss: Slug rules are per post type and status scope, not globally unique
  - revisit_when: A post type requires globally unique slugs across statuses

## Data model
- **Post**: ID, post_type, post_status, post_title, post_name, post_author, post_parent, post_date, post_password, comment_status, ping_status
  - post_parent -> Post (many-to-one)
  - post_author -> User (many-to-one)
  - post_parent -> Revision (one-to-many)
  - comment_post_ID -> Comment (one-to-many)
  - post_parent -> Attachment (one-to-many)
  - object_id -> TermRelationship (one-to-many)
- **Revision**: ID, post_parent, post_name
  - post_parent -> Post (many-to-one)
- **Attachment**: ID, post_parent, post_mime_type, guid
  - post_parent -> Post (many-to-one)
- **Comment**: comment_ID, comment_post_ID, comment_parent, comment_author, comment_author_email, comment_content, comment_approved, comment_type, comment_date_gmt, user_id
  - comment_post_ID -> Post (many-to-one)
  - comment_parent -> Comment (many-to-one)
  - user_id -> User (many-to-one)
- **Taxonomy**: taxonomy, object_type, hierarchical, capabilities, rewrite_base
  - taxonomy -> Term (one-to-many)
- **Term**: term_id, name, slug, description, parent, term_group, count
  - parent -> Term (many-to-one)
  - term_taxonomy_id -> TermRelationship (one-to-many)
- **TermRelationship**: object_id, term_taxonomy_id
  - term_taxonomy_id -> Term (many-to-one)
  - object_id -> Post (many-to-one)
- **User**: ID, user_login, user_pass, user_email, user_nicename, user_registered, roles
  - roles -> Role (many-to-many)
  - user_id -> UserMeta (one-to-many)
  - post_author -> Post (one-to-many)
  - user_id -> Comment (one-to-many)
- **Role**: name, label, capabilities
  - roles -> User (many-to-many)
- **UserMeta**: user_id, meta_key, meta_value
  - user_id -> User (many-to-one)
- **Plugin**: plugin_basename, plugin_file, network_active
- **Theme**: stylesheet, template, status
- **Option**: option_name, option_value, autoload, expiration
  - cron -> CronEvent (one-to-many)
- **CronEvent**: hook, timestamp, schedule
  - cron -> Option (many-to-one)
- **RewriteRule**: match, query
- **RestRoute**: namespace, route, methods, args, permission_callback, callback
  - callback -> RestResponse (one-to-many)
- **RestRequest**: method, params, headers
- **RestResponse**: data, status, headers
  - route -> RestRoute (many-to-one)

## Contracts
- Contract `rest_api` [http] rest_api_clients -> rest (RST-R01, RST-R02, RST-R03, RST-R04, RST-R05, RST-R06, RST-R07, RST-R08)
  - idempotency: route matching picks the most specific pattern; unmatched requests return rest_no_route 404; handlers may declare no idempotency beyond method semantics (RST-R07)
- Contract `hook_dispatch` [event] content -> extensions (CNT-R08, CNT-R11, EXT-R03, EXT-R04, EXT-R05)
  - idempotency: every write fires the fixed pre_*/post_* sequence in priority order; filters return values, actions return nothing (EXT-R03, EXT-R04, NF01)
  - on_failure: a fatal in plugin code aborts the request; there is no isolation or retry (accepted_loss of D01)
- Contract `cron_dispatch` [job] extensions -> extensions (EXT-R07, EXT-R08)
  - idempotency: due cron events run once per wp-cron.php trigger; a missed event runs once on the next trigger (EXT-R08)
  - on_failure: DISABLE_WP_CRON moves scheduling to external triggers; failed events are retried on the next due check
- Contract `comment_submit` [http] site_visitors -> comments (CMT-R01, CMT-R02, CMT-R04, CMT-R05, CMT-R06, CMT-R07, CMT-R08, CMT-R12)
  - idempotency: exact duplicates and <15s flood repeats are rejected before insertion; comment_moderation forces pending (CMT-R02, CMT-R06, CMT-R07)
- Contract `user_lifecycle` [http] site_visitors -> users (USR-R01, USR-R02, USR-R03, USR-R04, USR-R09, USR-R10, USR-R11)
  - idempotency: user_login and user_email are unique; password reset keys expire after a filterable default of one day (USR-R01, USR-R02, USR-R11)

---
Gate status: OK
