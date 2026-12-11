# Spec (generated; do not edit)

**Self-hosted CMS for publishing multilingual articles, menus, modules and extensions under a fine-grained ACL.**  (size L)

**Users:** guest: anonymous visitor browsing the public site; registered_user: logged-in visitor with the Registered group; content_author: editor allowed to create and edit own articles, possibly from the frontend; content_manager: administrator managing articles, categories, menus and modules; super_admin: root account that bypasses all permission checks

**Scope:** user accounts, groups, view levels and the asset-based ACL; articles and categories lifecycle, scheduling, featured flag and checkout locking; menu types and menu items with hierarchy, home item and access levels; module instances bound to template positions with access and assignment rules; extension types, install, update and uninstall flows

**Out of scope:** e-commerce, payments and billing components; template/theme design, only client (site vs administrator) assignment is covered; search engine index internals and SEF URL rewriting details; multilingual content translation workflow beyond language assignment fields; third-party extension manifests beyond the type-level installer contract

## content (CNT) - Articles and nested categories of the CMS - lifecycle states, scheduling, access levels, featured flag and checkout locking.
- **Article**: id, title, alias, introtext, fulltext, catid, state, featured, publish_up, publish_down, access, language, created_by, checked_out, checked_out_time, hits
- **Category**: id, title, alias, parent_id, state, access, language, lft, rgt, numarticles
- States Article: unpublished -> published | archived | trashed
- States Category: unpublished -> published | archived | trashed
- `CNT-R01` An article must have a non-empty title and a valid category; the alias is derived from the title, made URL-safe and must be unique within its category.
- `CNT-R02` Article state is one of published, unpublished, archived or trashed; archived and trashed items are excluded from front-end listings.
- `CNT-R03` publish_up and publish_down schedule visibility; outside the window the article behaves as unpublished, and publish_down earlier than publish_up is corrected by swapping them.
- `CNT-R04` Viewing an article requires both its access level and its category's access level to be among the viewer's authorised view levels.
- `CNT-R05` Editing an article requires core.edit on the article asset, or core.edit.own only when the user created it; changing state requires core.edit.state.
- `CNT-R06` Only one editor may hold a checkout lock on an item at a time; others see it as checked out until the lock expires or an administrator checks it in.
- `CNT-R07` A featured article appears in the featured view in addition to its category listing; the flag is independent of state.
- `CNT-R08` Categories form a nested tree; an article's visibility also depends on its category state and access level.
- `CNT-R09` Trashed articles can be restored to unpublished; permanent removal goes through the trash emptying flow.
- `CNT-R10` Article hit counters increment on front-end display and can be excluded per article configuration.
- `CNT-R11` Content versions are kept as a history per item so editors can restore previous revisions.
- `CNT-R12` Frontend editing reuses the same ACL and checkout rules as the backend; unauthorised save attempts are rejected server-side.

**Stories:**
- `CNT-UC01` [P1] Editor publishes a scheduled article (CNT-R01, CNT-R02, CNT-R03, CNT-R05)
  - Given a draft article with publish_up tomorrow, when an editor saves it as published, then it is stored but only becomes visible tomorrow
  - Given an article without title, when saved, then validation fails and nothing is stored
  - Given two articles in the same category with the same alias, when the second is saved, then it is rejected
- `CNT-UC02` [P1] Visitor reads published content while restricted content stays hidden (CNT-R02, CNT-R03, CNT-R04, CNT-R10)
  - Given a published article in a public category, when a guest opens it, then it renders and the hit counter increments
  - Given an article in a Registered-only category, when a guest opens it, then access is denied
  - Given an unpublished article, when anyone opens its URL, then it is not found
- `CNT-UC03` [P2] Two editors collaborate without overwriting each other (CNT-R05, CNT-R06, CNT-R11)
  - Given editor A checked out an article, when editor B tries to open it for editing, then B sees it locked
  - Given A's checkout expired, when B opens the article, then B may check it out and edit
  - Given an older revision, when an editor restores it, then the article content reverts and history is kept
- `CNT-UC04` [P3] Manager features an article on the home featured view (CNT-R07)
  - Given a published article, when a manager sets featured, then it appears in the featured listing
  - Given a featured but unpublished article, when the featured view renders, then the article is not listed

## users-acl (USR) - User accounts, nested groups, access levels and the asset-based permission system that gates every action.
- **User**: id, username, email, password, block, activation, lastvisitDate, params
- **UserGroup**: id, title, parent_id, lft, rgt
- **ViewLevel**: id, title, ordering
- **PermissionRule**: asset_id, group_id, action, value
- **AccessLevelMap**: content_id, access_level
- `USR-R01` User registration has three modes - disabled, admin approval or self-registration - controlled by component configuration.
- `USR-R02` A newly registered user is assigned to the configured default group and, when activation is required, stays blocked until the emailed token is used or an admin activates it.
- `USR-R03` Login requires an enabled (not blocked) account with valid credentials; blocked or pending-activation accounts cannot authenticate.
- `USR-R04` Password recovery sends a time-limited token by email; changing the password or email clears the activation token unless the account is still pending registration.
- `USR-R05` Users may belong to multiple nested groups; a permission granted to a group applies to all descendant groups.
- `USR-R06` Access levels (view levels) bundle groups; articles, menus, modules and categories declare exactly one access level that gates front-end visibility.
- `USR-R07` Permissions are granted per action on a specific asset (e.g. core.edit, core.edit.own, core.edit.state, core.create, core.delete, core.admin); child assets inherit rules from parents unless overridden.
- `USR-R08` core.edit.own authorizes editing only when the current user is the asset creator; otherwise core.edit is required.
- `USR-R09` The configured root user and any user holding core.admin on the root asset bypass all ACL checks.
- `USR-R10` Every state-changing request in both site and administrator is checked against the ACL on the server, not only hidden in the UI.
- `USR-R11` Multi-factor authentication can be enforced through authentication plugins; users may hold backup codes for recovery.
- `USR-R12` Guest sessions are treated as the Public view level only; privileged content never renders for guests.

**Stories:**
- `USR-UC01` [P1] Visitor registers and activates an account (USR-R01, USR-R02, USR-R03, USR-R04)
  - Given self-registration enabled, when a visitor submits the form, then the account is created blocked with an activation token emailed
  - Given a pending account, when the user clicks the activation link, then the account is unblocked and can log in
  - Given admin-approval mode, when a user registers, then an administrator must activate the account before first login
- `USR-UC02` [P1] Editor edits only own articles under ACL rules (USR-R05, USR-R07, USR-R08)
  - Given a user in a group granted core.edit.own on articles, when they open their own article, then they may edit it
  - Given the same user opens another author's article, when they try to save changes, then editing is denied
  - Given a user in a child group of an editor group, when they edit an article, then the inherited permission applies
- `USR-UC03` [P2] Administrator restricts content visibility via access levels (USR-R05, USR-R06)
  - Given an article assigned to the Registered access level, when a guest requests it, then it is not rendered
  - Given a logged-in registered user, when they request the same article, then it renders

## menus (MNU) - Menu containers (menu types) and menu items with types, hierarchy, home designation, scheduling and access levels.
- **MenuType**: id, title, description
- **MenuItem**: id, title, alias, menutype, type, link, parent_id, ordering, state, publish_up, publish_down, access, language, home, browserNav, template_style_id, lft, rgt
- States MenuItem: unpublished -> published | trashed
- `MNU-R01` Menu items belong to a menu type (e.g. main menu); each type is a named container rendered by the template.
- `MNU-R02` Item types are component link, URL, alias (redirect to another item), heading (non-clickable label) and separator.
- `MNU-R03` Menu items form a nested tree via parent_id; the root parent id is reserved and cannot be a real item.
- `MNU-R04` Item state is published, unpublished or trashed; unpublished and trashed items are excluded from front-end menus.
- `MNU-R05` publish_up and publish_down schedule when an item appears; items also respect the access level and language assignment.
- `MNU-R06` Each language may designate exactly one home item per menu type; setting a new home item clears the previous one.
- `MNU-R07` Alias (URL slug) must be unique among siblings under the same parent and client; component items get their alias from the linked content.
- `MNU-R08` Alias items redirect visitors to another menu item, optionally with preserved URL parameters.
- `MNU-R09` Items may open in the parent window, a new window with navigation, or a new window without navigation.
- `MNU-R10` Menu items can bind a template style so the target page uses a different template for that entry.
- `MNU-R11` Modules can be toggled as shown or hidden when a specific menu item is active, giving per-item module assignment.
- `MNU-R12` Only users with the menu management ACL action may create, reorder, publish or trash items in either site or administrator menus.

**Stories:**
- `MNU-UC01` [P1] Manager builds a nested navigation menu (MNU-R01, MNU-R02, MNU-R03, MNU-R04, MNU-R12)
  - Given a component menu item pointing to a category, when published, then it renders in the front-end menu and links to the category
  - Given a heading item, when rendered, then it displays as a non-clickable label
  - Given an unpublished child item, when the menu renders, then neither the item nor its children appear
- `MNU-UC02` [P1] Manager schedules and localizes menu entries (MNU-R05, MNU-R06)
  - Given an item with publish_up in the future, when the menu renders today, then the item is hidden
  - Given two languages enabled, when each designates a home item, then each language shows its own home link
- `MNU-UC03` [P2] Manager creates an alias redirect (MNU-R02, MNU-R08)
  - Given an alias item pointing to another item, when a visitor opens its URL, then they are redirected to the target

## modules (MOD) - Module instances bound to template positions, with publish state, scheduling, access level and menu-item assignment.
- **Module**: id, title, module, position, published, publish_up, publish_down, access, language, ordering, assignment, assigned, client_id, params
- States Module: unpublished -> published | trashed
- `MOD-R01` A module instance references a module type (e.g. menu, latest articles, custom HTML) and is placed in a named template position.
- `MOD-R02` Module published state is published, unpublished or trashed; only published modules render in the position.
- `MOD-R03` publish_up and publish_down schedule when the module appears; both fields are optional.
- `MOD-R04` Each module declares one access level; visitors outside it never see the module regardless of position.
- `MOD-R05` Modules are assigned to specific menu items or shown on all pages; assignment restricts rendering to the selected items.
- `MOD-R06` Module ordering within a position is explicit and preserved on render.
- `MOD-R07` Modules are client-specific: site modules render on the front end, administrator modules in the backend.
- `MOD-R08` Custom HTML modules store editor-filtered content that is escaped or sanitized before output.
- `MOD-R09` Modules carry per-instance params that override or extend the module type defaults.
- `MOD-R10` Only users with module management ACL may create, reorder, publish or trash instances.

**Stories:**
- `MOD-UC01` [P1] Manager places a module in the sidebar for selected pages (MOD-R01, MOD-R02, MOD-R05)
  - Given a published module assigned to two menu items, when a visitor opens one of them, then the module renders in its position
  - Given the same visitor opens an unassigned page, when the position renders, then the module does not appear
- `MOD-UC02` [P2] Manager schedules a promotional module (MOD-R02, MOD-R03, MOD-R04)
  - Given a module with publish_up tomorrow, when the site renders today, then the module is absent
  - Given a Registered-only module, when a guest browses, then the module is hidden
- `MOD-UC03` [P3] Manager orders modules within a position (MOD-R01, MOD-R06)
  - Given two modules in the same position, when the manager reorders them, then the front-end renders them in the new order

## extensions (EXT) - Extension registry and installer lifecycle - types, install, update, package nesting and protected core extensions.
- **Extension**: extension_id, type, element, folder, client_id, enabled, protected, manifest_cache
- **UpdateSite**: id, name, type, location, enabled
- States Extension: installed -> enabled | disabled | uninstalled
- `EXT-R01` Every installable component is registered as an extension of a type (component, module, plugin, template, language, library, package or file) identified by type, element, folder and client.
- `EXT-R02` Installation reads the extension manifest (XML), validates it, copies files to the right directories and runs manifest install scripts.
- `EXT-R03` A package extension nests multiple child extensions; installing or uninstalling the package applies the operation to all children.
- `EXT-R04` Extensions can be enabled or disabled without uninstalling; disabled extensions are registered but inactive.
- `EXT-R05` Protected core extensions cannot be uninstalled; they can only be disabled where allowed.
- `EXT-R06` Updates come from configured update sites that publish extension update metadata; an update installs the new version over the existing one.
- `EXT-R07` Uninstalling removes files, database entries and extension record; child extensions of a package are uninstalled with it.
- `EXT-R08` Language packs are extensions of type language tied to a content language and are installed per language.
- `EXT-R09` Only super administrators may install, update or uninstall extensions.
- `EXT-R10` Failed installs roll back partial file changes where the installer supports it and surface an error to the administrator.

**Stories:**
- `EXT-UC01` [P1] Super admin installs a third-party component (EXT-R01, EXT-R02, EXT-R04, EXT-R09)
  - Given a valid extension package, when the admin installs it, then the extension is registered and enabled
  - Given an invalid manifest, when installation runs, then it fails with an error and nothing is registered
- `EXT-UC02` [P2] Admin updates extensions from update sites (EXT-R06, EXT-R09)
  - Given an update site with a newer version, when the admin runs update, then the extension is upgraded in place
  - Given no update available, when the admin checks, then the extension is reported up to date
- `EXT-UC03` [P3] Admin tries to uninstall a protected core extension (EXT-R05, EXT-R07, EXT-R09)
  - Given a protected extension, when the admin requests uninstall, then the operation is rejected
  - Given a non-protected extension, when uninstalled, then its files and records are removed

## Non-functional
- `NF01` Front-end pages render from server-side caches or fresh queries with p95 under 800 ms on a typical LAMP stack.
- `NF02` All user-supplied text is filtered and escaped before storage or render; editor HTML is filtered by a defined text filter.
- `NF03` The application separates the public site (client_id 0) from the administrator backend (client_id 1).
- `NF04` Content supports UTF-8 and stores dates in the database time zone of the server.
- `NF05` Every state-changing admin action is guarded by an ACL check on the server side.
- `NF06` Runtime dependencies are pinned in lockfiles and security updates are delivered through the Joomla update component.

## Assumptions (assumed, not confirmed)
- `A01` Coverage is partial: core com_content, com_users, com_menus, com_modules and com_installer lifecycles are specified; bloat components (banners, contact, newsfeeds, finder) are excluded.
- `A02` Extension internals (plugin events, helpers) are described only at the installer/manifest type level.
- `A03` Database layer is driver-agnostic SQL via the Joomla Database API; the spec does not pin a concrete RDBMS.

## Constraints
- **team**: joomla/joomla-cms upstream community (Joomla! project, volunteer core team)
- **deadline**: na: continuously developed upstream project on the 6.2-dev branch
- **budget_monthly**: na: open-source project without a hosting or infrastructure budget
- **infra_allowed**: ['php_runtime', 'mysql_or_mariadb', 'postgresql_or_sqlserver', 'apache_or_nginx', 'docker']
- **infra_forbidden**: ['static_hosting_without_database', 'managed_saas_cms']

## Technical plan
- **language**: PHP 8.x server-side application with a component-model MVC layer
- **database**: Driver-agnostic SQL through the Joomla Database API (MySQL, MariaDB, PostgreSQL, SQL Server)
- **web**: Apache or Nginx serving two entry points: public site (client_id 0) and administrator (client_id 1)
- **content**: Articles and categories with alias-per-category uniqueness, scheduling windows and version history
- **acl**: Asset-based permissions evaluated per action with group nesting and view levels
- **menus**: Nested menu items bound to menu types with home-item, alias and template-style rules
- **modules**: Module instances placed in template positions with access, schedule and menu-assignment rules
- **extensions**: Typed extension records (component, module, plugin, template, language, library, package, file) with manifest-driven install
- `D01` Asset-based ACL evaluated per action instead of role-only checks.
  - because: Permissions must vary per article, category, menu and module asset with parent inheritance (USR-R07, CNT-R05).
  - rejected: A flat role matrix without per-asset grants.
  - accepted_loss: Every protected action pays an ACL evaluation cost; rules must be kept consistent across assets.
  - revisit_when: ACL evaluation becomes a measurable performance bottleneck.
- `D02` Checkout locking on editable items to prevent concurrent edits.
  - because: Two editors on one article corrupt content; the lock expires automatically (CNT-R06).
  - rejected: Last-write-wins editing without locks.
  - accepted_loss: A crashed editor session blocks the item until the lock expires or is checked in.
  - revisit_when: Real-time collaborative editing replaces the checkout model.
- `D03` Extension types registered as records with XML manifests driving install, update and uninstall.
  - because: A uniform manifest contract lets core and third parties extend the CMS identically (EXT-R01, EXT-R02).
  - rejected: Hard-coded per-type installers without a manifest contract.
  - accepted_loss: Manifest validation and rollback must be maintained for every extension type.
  - revisit_when: A package manager or signed extension registry replaces update sites.

## Data model
- **Article**: id, title, alias, introtext, fulltext, catid, state, featured, publish_up, publish_down, access, language, created_by, checked_out, checked_out_time, hits
  - catid -> Category (many-to-one)
  - created_by -> User (many-to-one)
  - access -> ViewLevel (many-to-one)
- **Category**: id, title, alias, parent_id, state, access, language, lft, rgt, numarticles
  - parent_id -> Category (many-to-one)
  - access -> ViewLevel (many-to-one)
- **Extension**: extension_id, type, element, folder, client_id, enabled, protected, manifest_cache
  - update_site -> UpdateSite (many-to-one)
- **UpdateSite**: id, name, type, location, enabled
  - location -> Extension (one-to-many)
- **MenuType**: id, title, description
  - menutype -> MenuItem (one-to-many)
- **MenuItem**: id, title, alias, menutype, type, link, parent_id, ordering, state, publish_up, publish_down, access, language, home, browserNav, template_style_id, lft, rgt
  - menutype -> MenuType (many-to-one)
  - parent_id -> MenuItem (many-to-one)
  - access -> ViewLevel (many-to-one)
- **Module**: id, title, module, position, published, publish_up, publish_down, access, language, ordering, assignment, assigned, client_id, params
  - access -> ViewLevel (many-to-one)
- **User**: id, username, email, password, block, activation, lastvisitDate, params
  - groups -> UserGroup (many-to-many)
- **UserGroup**: id, title, parent_id, lft, rgt
  - parent_id -> UserGroup (many-to-one)
  - group_id -> PermissionRule (one-to-many)
- **ViewLevel**: id, title, ordering
  - access_level -> AccessLevelMap (one-to-many)
- **PermissionRule**: asset_id, group_id, action, value
  - group_id -> UserGroup (many-to-one)
- **AccessLevelMap**: content_id, access_level
  - access_level -> ViewLevel (many-to-one)

## Contracts
- Contract `front_end_render` [screen] users-acl -> content -> menus -> modules (USR-R10, USR-R12, CNT-R04, MNU-R05, MOD-R04, MOD-R05)
  - idempotency: Every front-end request re-evaluates ACL and view levels server-side; guest sessions get the Public level only (USR-R10, USR-R12).
- Contract `acl_check` [http] users-acl -> content -> menus -> modules -> extensions (USR-R05, USR-R07, USR-R08, USR-R09, USR-R10, CNT-R05, EXT-R09)
  - idempotency: Permission checks are deterministic per asset, action and group nesting; root user and core.admin bypass all checks (USR-R09).
  - on_failure: na: synchronous check; a denied action aborts the request with an authorization error.
- Contract `checkout_lock` [job] content -> content (CNT-R06, CNT-R12)
  - idempotency: Only one editor holds a checkout lock per item; expired locks are released in bulk by com_checkin (CNT-R06).
  - on_failure: A crashed editor leaves the lock until expiry; others see the item as checked out rather than editing stale copies (CNT-R06).
- Contract `extension_install` [job] extensions -> extensions (EXT-R01, EXT-R02, EXT-R03, EXT-R04, EXT-R05, EXT-R09, EXT-R10)
  - idempotency: Installing an already-installed extension version is rejected by the manifest validation; packages apply child operations atomically (EXT-R02, EXT-R03).
  - on_failure: Failed installs roll back partial file changes where supported and surface the error to the administrator (EXT-R10).
- Contract `update_site_sync` [http] extensions -> Joomla update sites (extension repositories) (EXT-R06)
  - idempotency: Update metadata is fetched per configured update site; re-checking the same site yields the same available versions (EXT-R06).
  - on_failure: na: synchronous metadata fetch; an unreachable site leaves the current version installed.
- Contract `menu_render` [screen] menus -> modules -> content (MNU-R04, MNU-R05, MNU-R06, MNU-R07, MNU-R11, MOD-R05, MOD-R06)
  - idempotency: Menu state, publish window, access and language filter items identically on every render; one home item per language per menu type (MNU-R04, MNU-R05, MNU-R06).

---
Gate status: OK
