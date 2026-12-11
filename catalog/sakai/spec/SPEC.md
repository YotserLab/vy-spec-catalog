# Spec (generated; do not edit)

**Sakai is an open-source learning management system (LMS) kernel that lets institutions create sites (courses, projects, portfolios) with tools, users, groups and fine-grained role-based permissions.**  (size L)

**Users:** institution-admin: Person who manages the whole Sakai instance, creates sites and manages users at instance level.; site-maintainer: Person with maintain-level permission on a site who manages members, groups, pages and tools of that site.; participant: Person enrolled in or joined to a site with a participant-level role.; guest: Unauthenticated or non-member visitor of publicly visible content.

**Scope:** Sites and site pages/tools placement; Site visit, join and unjoin authorization rules; User directory, accounts and preferences (kernel); Authorization model: realms, roles, functions and members; Site groups/sections and membership management

**Out of scope:** Individual tool business logic (gradebook, assignments, assessments, samigo, etc.); Content hosting file storage and file lifecycle; Messaging, calendar scheduling internals; UI frameworks and frontend components

## sites (SIT) - Sites are the top-level containers in Sakai (courses, project sites, user workspaces); each site owns pages, tool placements, groups and members, and carries flags controlling publication, joinability and public visibility.
- **Site**: id, title, type, published, joinable, joinerRole, pubView, softDeleted, pages, groups, members
- **SitePage**: id, title, tools, layout, pageCategory, isHome
- **ToolConfiguration**: id, toolId, commonId, pageId, pageOrder
- States Site: none -> draft -> published -> archived | deleted
- `SIT-R01` Every site has a unique id, a title, a type (course, project, user workspace or other) and a skin; type drives creation permission.
- `SIT-R02` A site can be created as a normal site, a course site, a project site or a user workspace, each gated by a different instance-level permission.
- `SIT-R03` Site creation clones a type template when a template id is given, inheriting pages, tools, groups and members.
- `SIT-R04` A site holds an ordered list of pages; each page holds ordered tool placements identified by tool id.
- `SIT-R05` Exactly one page per site is the home page; the home page is used for site landing.
- `SIT-R06` Site tools are placed on pages with a page order and optional custom title per placement.
- `SIT-R07` The joinable flag plus a joiner role make a site open for self-service membership.
- `SIT-R08` The pubView flag exposes site content to unauthenticated visitors where tools allow it.
- `SIT-R09` Site removal can be soft (flagged softly deleted and access removed, recoverable) or hard (permanent) depending on configuration.
- `SIT-R10` Soft-deleted sites are hidden from listings until a privileged user restores or permanently removes them.
- `SIT-R11` Site properties (locale, term, contact info, math rendering flags) are stored as key-value pairs on the site.
- `SIT-R12` Sites can be exported and imported as archive packages, preserving pages, tools and membership structure.
- `SIT-R13` A site edit locks it against concurrent modification; editors must unlock before saving.
- `SIT-R14` Site type predicates (isType) let callers match sites by type, supporting heterogeneous site queries.
- `SIT-R15` A site belongs to an institution context and its id embeds that scope in multi-institution deployments.

**Stories:**
- `SIT-UC01` [P1] Admin creates a course site from a template (SIT-R02, SIT-R03, SIT-R04)
  - Given an admin with add_course_site permission, when a course site is created from a template, then it has cloned pages, tools and groups
- `SIT-UC02` [P1] User workspace site is created automatically (SIT-R02)
  - Given a new user without a workspace, when first accessed, then a user workspace site is provisioned
- `SIT-UC03` [P2] Maintainer adds a tool to a page (SIT-R04, SIT-R06)
  - Given a site maintainer, when a tool is placed on a page with a page order, then it appears in the site navigation
- `SIT-UC04` [P2] Admin soft-deletes then restores a site (SIT-R09, SIT-R10)
  - Given site.soft.deletion enabled, when a site is removed, then it is flagged deleted and hidden; a privileged user can restore it
- `SIT-UC05` [P3] Site archive export and import (SIT-R12)
  - Given a course site, when exported and imported, then structure and membership are recreated

## site-visit (VIS) - Controls who may enter a site, whether a visitor can join or leave it, and how unpublished or public-view sites are handled at request time.
- **VisitDecision**: userId, siteId, result, function, role
- **JoinRequest**: userId, siteId, joinerRole, joinerGroup
- `VIS-R01` Visiting a published site requires the site.visit function granted by the user's role in the site's authorization realm.
- `VIS-R02` Visiting an unpublished site requires the dedicated site.visit.unp permission; members without it are denied.
- `VIS-R03` A site configured with pubView allows unauthenticated public access to permitted tools.
- `VIS-R04` A joinable site lets any authenticated user add themselves using the configured joiner role.
- `VIS-R05` Join is rejected when the site is not joinable, has no joiner role, or the user's account type is not allowed.
- `VIS-R06` After joining, the user may optionally be placed into a configured joiner group.
- `VIS-R07` A join can trigger an optional notification email to the joiner.
- `VIS-R08` Unjoin is allowed only when the user has permission, the site is joinable and the user's role permits removal.
- `VIS-R09` Unjoining removes all role relationships of the user inside that site.
- `VIS-R10` The site browser lets users discover joinable sites they do not yet belong to.
- `VIS-R11` Site visit denial posts a site.visit.denied audit event.
- `VIS-R12` Role swap lets a user holding multiple roles in a realm temporarily activate one of them.
- `VIS-R13` The current user's effective role is resolved per request from realm membership and active role.
- `VIS-R14` Workspace sites of other users are never listed or visitable by non-members.
- `VIS-R15` A softly deleted site denies access to everyone until restored.

**Stories:**
- `VIS-UC01` [P1] Student enters a published course site (VIS-R01)
  - Given a published site where the student holds a role granting site.visit, when the student opens the site, then access is granted
- `VIS-UC02` [P1] User joins an open joinable site (VIS-R04, VIS-R05, VIS-R06)
  - Given a joinable site with a joiner role, when an authenticated user joins, then they become a member with that role
- `VIS-UC03` [P2] Maintainer previews an unpublished site (VIS-R02)
  - Given an unpublished site, when a user without site.visit.unp tries to enter, then access is denied
- `VIS-UC04` [P2] Member leaves a joinable site (VIS-R08, VIS-R09)
  - Given a member of a joinable site, when they unjoin, then all their role relationships in the site are removed
- `VIS-UC05` [P3] Anonymous visitor reads a public site (VIS-R03)
  - Given a pubView site, when an anonymous visitor opens it, then permitted tools render publicly

## users (USR) - User directory backed by pluggable providers (internal DB, LDAP, etc.): accounts, identities, passwords, preferences and search used by every other domain.
- **User**: id, eid, displayId, firstName, lastName, email, type, providerId
- **UserEdit**: userId, lockedFields, sessionUserId
- **UserPreferences**: userId, locale, timezone, type
- **AuthenticationEvidence**: type, principal, credentials
- `USR-R01` Each user has a unique internal id plus an eid and a display id used for login and display.
- `USR-R02` User data is resolved through a provider map so multiple identity sources (DbUserService, LDAP) can coexist.
- `USR-R03` Users carry a type (student, instructor, staff, etc.) and contact details such as first name, last name and email.
- `USR-R04` Authentication is evidence-based: password, external or trusted evidence authenticates a principal to a user id.
- `USR-R05` Password changes go through a configurable password policy provider.
- `USR-R06` User edits are session-bound; only one active edit session may modify a user at a time.
- `USR-R07` Users hold typed preferences including locale and timezone used for formatting.
- `USR-R08` The directory supports search by name, eid or display id with sortable results.
- `USR-R09` User ids are immutable once assigned; user records can be locked during maintenance.
- `USR-R10` Failed authentication attempts can be throttled via authentication exceptions.
- `USR-R11` A user may hold multiple authentication ids linking external identities to one internal user.
- `USR-R12` Directory providers may advertise external user search so the UI can pick users from external sources.
- `USR-R13` Superuser-level users are identified by id list and bypass membership checks.
- `USR-R14` New users may be provisioned automatically by directory providers on first login (JIT provisioning).
- `USR-R15` User removal deletes the directory record and detaches memberships.

**Stories:**
- `USR-UC01` [P1] User logs in with password evidence (USR-R04, USR-R05)
  - Given valid credentials matching the password policy, when a user authenticates, then a session is bound to their user id
- `USR-UC02` [P1] Admin creates a user account (USR-R01, USR-R03)
  - Given an admin, when a user is created with eid and names, then a directory record exists with unique ids
- `USR-UC03` [P2] External user first login via LDAP (USR-R02, USR-R11, USR-R14)
  - Given an LDAP-authenticated principal unknown to the directory, when they log in, then a user record is provisioned and linked
- `USR-UC04` [P2] User updates locale and timezone preferences (USR-R07)
  - Given a logged-in user, when preferences are saved, then locale and timezone are stored for formatting
- `USR-UC05` [P3] Admin searches directory for users to enroll (USR-R08, USR-R12)
  - Given an admin searching by name, when results return, then users from internal and external providers can be selected

## authz (AUT) - Authorization model: realms (authz groups) hold members with roles, roles grant functions, and every protected operation is checked as function-on-resource via security advisors.
- **AuthzGroup**: id, realmType, members, roles
- **Role**: id, realm, functions, description
- **Member**: userId, roleId, provider
- **SecurityAdvisor**: function, resource, decision
- States Member: absent -> member -> removed
- `AUT-R01` An authorization group (realm) is identified by an id such as /site/<siteId> and contains members mapped to roles.
- `AUT-R02` Members hold roles within a realm; the same user may hold different roles in different realms.
- `AUT-R03` Roles are defined per realm (or globally via providers) and map to sets of permission functions.
- `AUT-R04` A function is a permission string such as site.visit, site.visit.unp or content.read checked against a resource.
- `AUT-R05` Permission checks follow unlockCheck semantics: allowed, denied or requires-unlock decision per function and resource.
- `AUT-R06` Security advisors can temporarily extend or deny permissions on a resource during a transaction.
- `AUT-R07` The unlock/unlock2 pattern lets maintain-level access substitute for membership-level access where configured.
- `AUT-R08` Group already-defined, group-full and role-not-defined conditions raise typed exceptions.
- `AUT-R09` Members can join or leave a realm with a specific role id through joinGroup/leaveGroup.
- `AUT-R10` isAllowed evaluates whether a user holds a function on one resource or a collection of realms.
- `AUT-R11` Roles can be swapped so a user with multiple roles activates exactly one per request.
- `AUT-R12` Realms support nested membership via groups so section-level grants compose with site-level grants.
- `AUT-R13` Custom roles can be created and edited per realm by authorized maintainers.
- `AUT-R14` Permission functions are registered centrally at startup so typos fail fast.
- `AUT-R15` Authorization checks always resolve against the current session user; anonymous users get guest-level evaluation.

**Stories:**
- `AUT-UC01` [P1] Site visit check resolves member role (AUT-R01, AUT-R04, AUT-R10)
  - Given a user member of a site realm, when site.visit is checked, then the role's functions decide access
- `AUT-UC02` [P1] Maintainer updates group membership (AUT-R05, AUT-R07, AUT-R09)
  - Given a maintainer, when adding a member to a group, then membership is written after permission check passes
- `AUT-UC03` [P2] Custom role defined for a realm (AUT-R03, AUT-R13)
  - Given a site maintainer, when a custom role is created with selected functions, then members can be assigned it
- `AUT-UC04` [P2] Advisor temporarily grants a function (AUT-R06)
  - Given a security advisor registered for a resource, when a check runs inside its scope, then the advisor decision applies
- `AUT-UC05` [P3] User swaps active role (AUT-R11)
  - Given a user with two roles in a realm, when they swap, then subsequent checks use the newly active role

## membership (MEM) - Site membership administration: adding/removing members with roles, managing groups (sections), join groups and roster visibility.
- **SiteMember**: userId, roleId, siteId
- **SiteGroup**: id, siteId, title, members, roles
- **MembershipChange**: actorId, targetUserId, siteId, action
- States SiteMember: absent -> member -> removed
- `MEM-R01` Site membership is managed through the site's authorization realm; each member maps to a role id.
- `MEM-R02` Adding a member requires update_site_membership (or maintain) permission on the site.
- `MEM-R03` Removing a member deletes their role relationship in the site realm.
- `MEM-R04` Sites may contain groups (sections); a member can belong to one or more groups.
- `MEM-R05` Group membership changes require update_group_membership permission on the site or group.
- `MEM-R06` A member may hold different roles at site level and group level; effective access is the union.
- `MEM-R07` The roster (member list) is visible only with view roster permission.
- `MEM-R08` Bulk membership operations add or remove many users in one call, respecting the same permission checks.
- `MEM-R09` The join group option places self-joining users into a designated group.
- `MEM-R10` Membership events are tracked for audit (site.roleswap, membership updates).
- `MEM-R11` Member lists can be filtered by role or by group membership.
- `MEM-R12` Group ids and titles are unique within a site.
- `MEM-R13` Removing a group removes its membership records but not the users themselves.
- `MEM-R14` Users cannot be added to a group of a site they do not belong to.
- `MEM-R15` Direct (unmanaged) membership providers can supply member lists that are merged into the roster.

**Stories:**
- `MEM-UC01` [P1] Maintainer enrolls students into a course site (MEM-R01, MEM-R02)
  - Given a site maintainer, when students are added with a participant role, then they appear in the site realm
- `MEM-UC02` [P1] Instructor assigns students to a section group (MEM-R04, MEM-R05, MEM-R06)
  - Given group membership permission, when a student is added to a section, then group-scoped tools see them
- `MEM-UC03` [P2] Member views the site roster (MEM-R07)
  - Given view roster permission, when a member opens the roster, then member list with roles is shown
- `MEM-UC04` [P2] Self-join places user in join group (MEM-R09)
  - Given a joinable site with join group configured, when a user joins, then they are added to that group
- `MEM-UC05` [P3] Maintainer bulk-removes members (MEM-R03, MEM-R08)
  - Given a list of user ids, when bulk removal runs, then all memberships are removed after permission checks

## Non-functional
- `NF01` Site and authz data are cached (site cache, authz group cache) so repeated reads avoid database hits.
- `NF02` Authorization checks run on every request path via unlockCheck so permission evaluation is the hot path and must stay cheap.
- `NF03` Sakai supports pluggable storage and identity providers (DbUser, LDAP, etc.) behind common service interfaces.
- `NF04` Sessions identify the current user; permission checks are per-request and thread-safe without ThreadLocal leaks.

## Assumptions (assumed, not confirmed)
- `A01` Adopted coverage is the kernel core (site, authz, user directory, membership); tool-specific behavior is out of scope.
- `A02` Role names are deployment-configured; the spec describes function-level permissions, not a fixed role catalog.

## Constraints
- **team**: na: upstream open-source project; no delivery team constraint applies
- **deadline**: na: continuously released upstream software, no deadline
- **budget_monthly**: na: open-source ECL-2.0 project, no budget constraint
- **infra_allowed**: ['Apache Tomcat servlet container', 'Java 21 runtime', 'relational database (Oracle, PostgreSQL, MySQL or Derby) via Hibernate/JPA', 'LDAP directory as a user directory provider', 'SMTP server for email notifications', 'Sakai webcomponents frontend (Lit)']
- **infra_forbidden**: ['Kubernetes operators, CRDs or service mesh required', 'Kafka or external message broker required for core flows', 'NoSQL-only datastore as the primary persistence', 'Node.js-only runtime (kernel is Java)']

## Technical plan
- **language**: Java 21, Maven multi-module build
- **framework**: Spring (DI, MVC) + Hibernate/JPA; tools may add JSF, Wicket or Thymeleaf
- **runtime**: Apache Tomcat servlet container
- **data**: relational database via Hibernate (Oracle, PostgreSQL, MySQL, Derby supported)
- **frontend**: Lit webcomponents plus Bootstrap 5; legacy JSF/Wicket/Velocity in older tools
- **services**: kernel-api/kernel-impl service interfaces with pluggable providers
- `D01` Expose kernel capabilities (users, authz, sessions, email) as service interfaces with pluggable providers
  - because: NF03 requires DbUser, LDAP and other providers to coexist behind common interfaces.
  - rejected: Direct database access from tools and controllers
  - accepted_loss: provider indirection adds a lookup layer on hot paths
  - revisit_when: provider count outgrows the service registry
- `D02` Model authorization as realm-scoped AuthzGroup/Role/Member records evaluated per request via unlockCheck
  - because: NF02 makes permission evaluation the hot path; AUT-R05/AUT-R10 define allowed/denied/unlock semantics.
  - rejected: Static permission files or per-tool ad-hoc checks
  - accepted_loss: every request pays a permission evaluation cost
  - revisit_when: caching proves insufficient for large realms
- `D03` Represent sites as ordered pages with tool placements and exactly one home page
  - because: SIT-R04/R05 define the page/tool layout that all tools plug into.
  - rejected: Flat list of tools without page structure
  - accepted_loss: site layout is rigid compared to free-form dashboards
  - revisit_when: never: the page model is the LMS navigation backbone
- `D04` Pass request-scoped state explicitly through parameters and DTOs, never via ThreadLocal or singleton fields
  - because: NF04 requires thread-safe checks on pooled servlet threads; leaking state corrupts other requests.
  - rejected: ThreadLocal-bound user/site context
  - accepted_loss: service signatures carry more parameters
  - revisit_when: never: correctness on pooled threads is non-negotiable
- `D05` Back site membership with the site's authorization realm rather than a separate membership table
  - because: MEM-R01 makes realm membership the single source; group-level grants compose via nested realms (AUT-R12).
  - rejected: Parallel membership store synced with authz groups
  - accepted_loss: membership queries must go through the authz service
  - revisit_when: roster performance demands a denormalized view

## Data model
- **Site**: id: string, title: string, type: enum, published: bool, joinable: bool, joinerRole: string, pubView: bool, softDeleted: bool, pages: list, groups: list, members: list, properties: map
  - pages -> SitePage (one-to-many)
  - tools -> ToolConfiguration (one-to-many)
  - groups -> SiteGroup (one-to-many)
  - members -> SiteMember (one-to-many)
  - id -> AuthzGroup (one-to-one)
  - siteId -> VisitDecision (one-to-many)
  - siteId -> JoinRequest (one-to-many)
- **SitePage**: id: string, title: string, tools: list, layout: string, pageCategory: string, isHome: bool
  - site -> Site (many-to-one)
  - pageId -> ToolConfiguration (one-to-many)
- **ToolConfiguration**: id: string, toolId: string, commonId: string, pageId: string, pageOrder: int
  - pageId -> SitePage (many-to-one)
- **AuthzGroup**: id: string, realmType: enum, members: map, roles: map
  - roles -> Role (one-to-many)
  - members -> Member (one-to-many)
  - id -> Site (one-to-one)
  - resource -> SecurityAdvisor (one-to-many)
- **Role**: id: string, realm: string, functions: list, description: string
  - realm -> AuthzGroup (many-to-one)
  - roleId -> Member (one-to-many)
  - roleId -> SiteMember (one-to-many)
- **Member**: userId: string, roleId: string, provider: string
  - roleId -> Role (many-to-one)
  - userId -> User (many-to-one)
- **SecurityAdvisor**: function: string, resource: string, decision: enum
  - resource -> AuthzGroup (many-to-one)
- **SiteMember**: userId: string, roleId: string, siteId: string
  - siteId -> Site (many-to-one)
  - roleId -> Role (many-to-one)
  - userId -> User (many-to-one)
  - targetUserId -> MembershipChange (one-to-many)
- **SiteGroup**: id: string, siteId: string, title: string, members: list, roles: list
  - siteId -> Site (many-to-one)
  - members -> SiteMember (one-to-many)
  - roles -> Role (many-to-many)
- **MembershipChange**: actorId: string, targetUserId: string, siteId: string, action: string
  - siteId -> Site (many-to-one)
  - targetUserId -> User (many-to-one)
- **VisitDecision**: userId: string, siteId: string, result: enum, function: string, role: string
  - siteId -> Site (many-to-one)
  - userId -> User (many-to-one)
- **JoinRequest**: userId: string, siteId: string, joinerRole: string, joinerGroup: string
  - siteId -> Site (many-to-one)
  - userId -> User (many-to-one)
  - joinerGroup -> SiteGroup (many-to-one)
- **User**: id: string, eid: string, displayId: string, firstName: string, lastName: string, email: string, type: string, providerId: string
  - userId -> UserEdit (one-to-one)
  - userId -> UserPreferences (one-to-one)
  - userId -> SiteMember (one-to-many)
  - userId -> Member (one-to-many)
  - targetUserId -> MembershipChange (one-to-many)
- **UserEdit**: userId: string, lockedFields: list, sessionUserId: string
  - userId -> User (many-to-one)
- **UserPreferences**: userId: string, locale: string, timezone: string, type: string
  - userId -> User (many-to-one)
- **AuthenticationEvidence**: type: enum, principal: string, credentials: map
  - principal -> User (many-to-one)

## Contracts
- Contract `permission-evaluation` [http] authz -> sites -> site-visit -> membership -> users (AUT-R05, AUT-R10, VIS-R01, VIS-R02)
  - idempotency: checks are read-only evaluations per request; no side effects (AUT-R05, NF02)
- Contract `ldap-user-directory` [http] LDAP directory -> users (USR-R02, USR-R12, USR-R14)
  - idempotency: directory lookups are read-only; JIT provisioning creates the internal user once (USR-R14)
- Contract `membership-update` [event] membership -> authz -> sites (MEM-R01, MEM-R03, MEM-R10, AUT-R09)
  - idempotency: role assignment is atomic per realm; MembershipChange records actor, target and action
  - on_failure: a failed membership write rolls back so no partial role relationship remains
- Contract `site-join-flow` [event] site-visit -> membership (VIS-R04, VIS-R05, VIS-R08, MEM-R02)
  - idempotency: join assigns the configured joiner role once; re-join after unjoin starts fresh (VIS-R04, MEM-R08)
  - on_failure: join rolls back entirely; the user is not left half-joined
- Contract `site-creation` [http] sites -> membership -> authz -> site-visit (SIT-R03, SIT-R04, SIT-R07, SIT-R13)
  - idempotency: template cloning is deterministic per template id; edit lock prevents concurrent modification (SIT-R13)
- Contract `join-notification` [event] site-visit -> SMTP server (VIS-R07)
  - idempotency: notification is sent at most once per join event
  - on_failure: email failure does not roll back the join; it is logged and retried by policy
- Contract `audit-trail` [event] authz -> audit log (VIS-R11, MEM-R10, AUT-R05)
  - idempotency: denied visits and membership events append audit records keyed by user, site and function
  - on_failure: audit write failure is logged; the permission decision itself stands

---
Gate status: OK
