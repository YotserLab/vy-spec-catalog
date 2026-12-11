# Spec (generated; do not edit)

**Umbraco CMS is a self-hosted .NET content management platform that models the site as three typed trees (documents, media, members) governed by backoffice users, groups and granular permissions.**  (size L)

**Users:** admin: Super user or member of an admin user group who bypasses all permission checks; editor: Authenticated backoffice user whose rights come from user groups and per-node granular permissions; member: Front-end visitor authenticated as a site member through member credentials; guest: Anonymous visitor, including Delivery API consumers without credentials

**Scope:** content type hierarchy (document types, element types, media types, member types) with property types, property groups, compositions and template bindings; document tree lifecycle - create, edit, per-culture publish states, scheduled release and expiry, move, copy, trash to recycle bin and restore; media tree with media types, recycle bin and file management; member types, members, member groups and member login state (approval, lockout, failed attempts); backoffice users, user groups, granular entity permissions, user states and two-factor enrollment; languages, culture/segment variation on content, dictionary items and per-document domains

**Out of scope:** template, stylesheet, script and partial view editing beyond their role in document rendering; packages, migration plans, import/export bundles and data type management; Examine/Lucene search internals, caching layers, deployment and telemetry; Management API and Delivery API endpoint schemas; spec describes domain behavior only; package marketplace, Examine index rebuilds and health checks

## content-types (CTY) - Content type definitions (document types, element types, media types, member types) that declare property types, property groups, compositions, allowed children and templates.
- **ContentType**: id, key, name, alias, parent_id, allowed_as_root, is_element, supports_publishing, variations, default_template_id, allowed_templates, property_groups
- **ContentTypeSort**: content_type_id, allowed_content_type_id, sort_order
- **PropertyType**: id, alias, name, data_type_id, property_editor_alias, property_group_id, is_required, supports_variation
- `CTY-R01` Content types form a tree under a fixed container; each type has a unique alias normalized to Umbraco case and a parent that scopes it.
- `CTY-R02` A document type may be marked allowed as root so instances can be created at the tree top level; element types never are.
- `CTY-R03` Element types are content types flagged IsElement that cannot be created standalone and only exist inside a property value such as a block list or nested content.
- `CTY-R04` Media types and member types share the same content-type composition machinery but media types do not support culture variation and member types do not support publishing.
- `CTY-R05` A content type declares ordered property groups that each hold property types bound to a data type and a property editor; required property types must be filled before publishing.
- `CTY-R06` Content types can compose other types, adding their property groups and property types; a composition conflict throws when a property or group alias would collide inside the composed type.
- `CTY-R07` A composition already used by another type cannot itself compose further types, preventing recursive property duplication.
- `CTY-R08` Each content type maintains an ordered list of allowed child types; a new child type defaults to the end of the list and children sort by this declared order in the backoffice tree.
- `CTY-R09` A document type may bind a set of allowed templates plus one default template; removing the default from the allowed list clears the default binding.
- `CTY-R10` Content types declare a ContentVariation flag set (nothing, culture, segment or culture-and-segment) that determines which property values vary per culture and which values are invariant.
- `CTY-R11` Member types add per-property profile access flags controlling whether a member may view or edit the property on their own profile and whether the value is sensitive.
- `CTY-R12` Saving a content type validates the composition tree and publishes change notifications that refresh caches and dependent content schemas.

**Stories:**
- `CTY-UC01` [P1] Editor defines a document type with properties and allowed children (CTY-R01, CTY-R05, CTY-R08)
  - Given a new document type, when the editor adds a required textstring property inside a group, then the type stores the ordered property group and property type definitions
  - Given two allowed child types, when the editor reorders them, then the allowed-content-type sort order persists
- `CTY-UC02` [P1] Editor builds a type by composing shared property sets (CTY-R06, CTY-R07)
  - Given a base composition with a title property, when a document type composes it, then the composed type exposes the title property
  - Given a composition whose property alias collides with the composing type, when the save is attempted, then it is rejected with an InvalidComposition error listing every conflicting alias
- `CTY-UC03` [P2] Editor configures culture-varying properties on a document type (CTY-R10, CTY-R05)
  - Given a document type varying by culture, when the editor marks a property as culture-varying, then instances store separate values per culture
  - Given a member type, when the editor marks a property sensitive, then members cannot view or edit it on their profile per CTY-R11

## documents (DOC) - Document tree entities with draft/published versions per culture, scheduled publish and expiry, move/copy, recycle-bin trashing and version rollback.
- **Document**: id, key, name, parent_id, path, level, sort_order, content_type_id, template_id, trashed, published_version_id, publish_culture_infos, schedule, creator_id
- **ContentVersion**: id, document_id, version_date, user_id, culture_infos, values
- **ContentSchedule**: id, culture, date, action, include_invariant
- **DocumentBlueprint**: id, name, content_type_id, parent_id, property_values
- States Document: draft -> published | expired | trashed -> restored | permanently_deleted
- `DOC-R01` A document lives in a tree under a parent node, stores a materialized path plus level and sort order, and takes its allowed content type from the parent's allowed-child list.
- `DOC-R02` Each save stores a new content version carrying property values and culture infos; publishing applies the latest saved version rather than the object held in memory.
- `DOC-R03` A document can be published per culture; each published culture records its own name, URL segment and publish date in the publish culture infos.
- `DOC-R04` Publishing a document requires its path to be publishable, meaning the document is not trashed and every ancestor is published, except at the tree root.
- `DOC-R05` Publishing a branch propagates publication to descendants that were edited or force-republished; the include-unpublished flag controls whether never-published descendants are included.
- `DOC-R06` Scheduled actions release or expire a document per culture at a given date; a periodic task picks them up on a short aligned interval instead of running per request.
- `DOC-R07` Scheduling a release moves the document toward AwaitingRelease; scheduling an expiry moves a published culture toward Expired once the action executes.
- `DOC-R08` Moving a document to the recycle bin reparents it under the recycle-bin node without unpublishing it, so restore returns it intact; trashing is equivalent to sitting under an unpublished parent.
- `DOC-R09` Restoring from the recycle bin moves the document back to its recorded original parent, optionally leaving descendants in the bin as top-level items.
- `DOC-R10` Emptying the recycle bin permanently deletes top-level bin items unless a document is referenced by another entity and delete-when-referenced protection is enabled.
- `DOC-R11` Moving a published document republishes it under the new parent so its public URL follows the move; unpublished documents are only saved.
- `DOC-R12` Copying a document creates a new document of the same type under a chosen parent, optionally related to the original and recursively copying children.
- `DOC-R13` A blueprint is a document template stored under a blueprint node; creating a document from a blueprint clones its property values while new identity fields are reset.
- `DOC-R14` Each content type may carry history cleanup settings that prune old versions beyond a configured count.

**Stories:**
- `DOC-UC01` [P1] Editor creates a document under an allowed parent and publishes it (DOC-R01, DOC-R02, DOC-R03, DOC-R04)
  - Given a document type allowed under the home page, when the editor saves and publishes, then the document gets a published version and a publish culture info entry
  - Given an unpublished ancestor, when the editor tries to publish the child, then publishing is rejected because the path is not publishable
- `DOC-UC02` [P1] Editor trashes a document and later restores it (DOC-R08, DOC-R09)
  - Given a published document, when the editor moves it to the recycle bin, then its published state is kept and it disappears from the public site because its parent path is unpublished
  - Given a trashed document with children also trashed, when the editor restores only the root item, then children remain in the bin
- `DOC-UC03` [P2] Editor schedules a document release for a future date (DOC-R06, DOC-R07)
  - Given an unpublished document with a release schedule in the future, when the schedule date passes, then the periodic task publishes it for that culture
  - Given a published document with an expiry schedule, when the date passes, then the culture transitions to Expired
- `DOC-UC04` [P2] Editor moves a published document to a new parent (DOC-R11)
  - Given a published document, when the editor moves it under another published parent, then it is republished and its public URL reflects the new path while the old alias keeps resolving

## media (MED) - Media tree of folders and files typed by media types, with versioning, recycle bin and protected media delivery.
- **MediaItem**: id, key, name, parent_id, path, sort_order, media_type_id, trashed, creator_id
- **MediaType**: id, key, name, alias, property_types, allowed_content_types
- **MediaFile**: id, media_id, path, upload_date, extension
- States MediaItem: active -> trashed -> restored | permanently_deleted
- `MED-R01` Media items form a single tree rooted at the media root node; folders and files are both media items distinguished by their media type.
- `MED-R02` A media item takes its type from the parent's allowed media-type list, and media types define their own allowed child types just like document types.
- `MED-R03` Uploading a file to a media item creates or replaces its file entry storing the storage path, upload date and extension; the media item's property values reference the file.
- `MED-R04` Deleting a media item moves it to the media recycle bin keeping its subtree; emptying the bin permanently deletes the items and their stored files.
- `MED-R05` Media supports versioned files - deleting a specific file version removes that entry while keeping the media item.
- `MED-R06` Media has no per-item member protection; access to media through the delivery API is controlled by a global public-access setting, while member-based protection rules apply only to documents.
- `MED-R07` Media items do not support publishing states or culture variation; every saved change is immediately part of the current media record.
- `MED-R08` Moving media to a new parent rewrites its path and preserves descendants; the sort order among siblings is stored per node.
- `MED-R09` Deleting all media of a type moves matching items to the recycle bin and reparents descendants that are not of that type.

**Stories:**
- `MED-UC01` [P1] Editor uploads an image into a folder of the media library (MED-R01, MED-R02, MED-R03)
  - Given a folder allowing the image media type, when the editor uploads a file, then a media item of that type is created with a file entry and property values
  - Given a parent that does not allow the type, when the upload is attempted, then it is rejected
- `MED-UC02` [P1] Editor trashes media and restores or empties it (MED-R04, MED-R08)
  - Given media with children, when the editor moves it to the recycle bin, then the whole subtree is masked from the library listing
  - Given items in the recycle bin, when the editor empties it, then the items and their stored files are permanently deleted
- `MED-UC03` [P3] Anonymous visitor requests a media file through the delivery API (MED-R06)
  - Given media public access disabled, when an anonymous request asks for a media file, then access is denied regardless of which item is requested

## members (MEM) - Front-end members typed by member types, organized in member groups, with approval, lockout and password state plus member-based public access rules on documents.
- **Member**: id, key, name, username, email, member_type_id, is_approved, is_locked_out, failed_password_attempts, last_login_date, last_lockout_date, last_password_change_date, groups, security_stamp
- **MemberType**: id, alias, property_types, member_profile_access
- **MemberGroup**: id, name
- **PublicAccessEntry**: id, content_id, rules
- **PublicAccessRule**: access_entry_id, rule_type, rule_value
- States Member: active -> locked_out -> active | disabled
- `MEM-R01` A member belongs to a member type that defines its properties; standard properties include username, email, password value and comments stored as typed properties.
- `MEM-R02` Member types can restrict each property with profile flags deciding whether the member may view it, edit it on their own profile, or whether the value is marked sensitive.
- `MEM-R03` Members are organized into named member groups stored as name references on the member; groups are independent entities manageable separately from types.
- `MEM-R04` A member starts approved by default; unapproved members cannot complete login until approved.
- `MEM-R05` Failed password attempts are counted on the member; reaching the configured threshold locks the member out and records the lockout date until an unlock resets the counters.
- `MEM-R06` Password changes record the change date; password reset flows issue tokens tied to the member that are invalidated by later credential changes.
- `MEM-R07` Saving, deleting a member or changing its groups revokes issued authentication tokens so sessions do not outlive membership changes.
- `MEM-R08` Public access entries attach member-visibility rules to a document; each rule references either a member username or a member group name.
- `MEM-R09` A document with public access rules is hidden from anonymous visitors and shown only to members matching at least one rule of the entry.
- `MEM-R10` Member authentication tokens are scoped to the openid and offline_access scopes only.

**Stories:**
- `MEM-UC01` [P1] Visitor registers as a member and logs in (MEM-R01, MEM-R04, MEM-R05)
  - Given a member created under a member type, when credentials are submitted, then the member is approved and a login succeeds recording the login date
  - Given repeated wrong passwords, when the threshold is reached, then the member is locked out with a lockout date and cannot log in until unlocked
- `MEM-UC02` [P1] Editor restricts a document to members of a group (MEM-R08, MEM-R09)
  - Given a published document, when the editor adds a public access rule for group "Customers", then anonymous visitors no longer see it
  - Given a logged-in member of "Customers", when the document is requested, then it is served; a member outside the group is denied
- `MEM-UC03` [P2] Member edits their profile within allowed properties (MEM-R02, MEM-R03)
  - Given a member type marking an address property view-only, when the member edits their profile, then the address cannot be changed
  - Given a member assigned to two groups, when the editor removes one group, then issued tokens are revoked per MEM-R07

## users (USR) - Backoffice users and user groups with section permissions, language restrictions, per-node granular permissions and account states including two-factor enrollment.
- **User**: id, key, username, email, user_groups, state, kind, security_stamp, two_factor_providers, is_approved
- **UserGroup**: id, key, alias, name, permissions, allowed_sections, allowed_languages, has_access_to_all_languages, has_access_to_invariant, start_content_id, start_media_id, granular_permissions
- **UserInvitation**: id, email, user_group_keys, expiry
- States User: invited -> active | disabled | locked_out | inactive
- `USR-R01` Every backoffice user belongs to one or more user groups; an admin group grants unrestricted access while non-admin rights are the union of group rights.
- `USR-R02` A user group declares a set of section permissions plus an allowed-section list that controls which backoffice areas its members can open.
- `USR-R03` A user group can restrict member access to specific languages, with a flag granting access to all languages and a separate flag for invariant (non-varying) values.
- `USR-R04` A user group can define a start node per tree so members land on a chosen document, media item or blueprint instead of the tree root.
- `USR-R05` Granular permissions bind a group to a specific entity node and an action such as create, update, delete, publish, unpublish, move, copy, sort, restore, browse or rights; permission evaluation walks the node ancestors.
- `USR-R06` Property-level granular permissions can additionally restrict read or write access to individual document property values.
- `USR-R07` Users carry an account state of invited, active, disabled, locked out or inactive; only active users can sign in.
- `USR-R08` Non-admin users can only assign themselves user groups they already belong to; admin users can assign any group.
- `USR-R09` User invitations are issued per email with an expiry and the target groups; accepting creates the account in the invited state.
- `USR-R10` Users can enroll two-factor providers; two-factor login services exist for both backoffice users and members.
- `USR-R11` Password operations follow the same attempt-based result contract as other services, and password resets invalidate sessions through security stamp changes.
- `USR-R12` API-key users are a distinct user kind for machine access; default users are interactive accounts.

**Stories:**
- `USR-UC01` [P1] Admin creates an editor group limited to a branch of the content tree (USR-R01, USR-R04, USR-R05)
  - Given a user group with granular update permission on the "News" node, when an editor in that group edits a document outside the branch, then the change is denied
  - Given the same group configured with a start node, when a member signs in, then the tree opens at that node
- `USR-UC02` [P1] Admin invites a new backoffice user (USR-R07, USR-R09)
  - Given an invited user email with assigned groups, when the invite is accepted, then the account becomes active with those groups
  - Given a disabled user, when sign-in is attempted, then access is denied until the state returns to active
- `USR-UC03` [P2] Admin restricts a translator group to one language (USR-R03)
  - Given a user group allowed only for "da-DK", when a member edits content in "en-US", then the language is outside their rights
  - Given the same group with access to invariant values enabled, when editing shared properties, then those are permitted

## localization (LOC) - Languages with fallback chains, culture and segment variation on content properties, dictionary items and per-document domains binding hostnames to cultures.
- **Language**: id, iso_code, culture_name, is_default, is_mandatory, fallback_iso_code
- **DictionaryItem**: id, item_key, language_id, value
- **Domain**: id, domain_name, language_id, root_content_id, is_wildcard
- `LOC-R01` A language is identified by an ISO code with a culture name, a default flag and a mandatory flag; exactly one language is the default.
- `LOC-R02` A language may declare a fallback ISO code so missing translations resolve to another language before giving up.
- `LOC-R03` Content types declare culture and segment variation; properties marked culture-varying store one value per language while invariant properties store a single shared value.
- `LOC-R04` For culture-varying documents each culture tracks its own availability, published state, name and URL segment independently.
- `LOC-R05` Segment variation splits values by visitor segment within a culture, resolved through a variation context at render time.
- `LOC-R06` Dictionary items map a stable item key to a translated value per language; lookups fall back through the language fallback chain when a translation is missing.
- `LOC-R07` Domains bind a hostname, optionally a wildcard host, a language and a root document so requests on that host resolve content starting at the assigned root in the assigned culture.
- `LOC-R08` Publishing or unpublishing one culture of a variant document does not affect the other cultures of the same document.
- `LOC-R09` User groups can be restricted to a subset of languages, and groups without all-language access only see and edit content in their allowed languages plus invariant values when permitted.

**Stories:**
- `LOC-UC01` [P1] Editor publishes a document in two languages with different URL segments (LOC-R03, LOC-R04, LOC-R08)
  - Given a document type varying by culture and languages en-US and da-DK, when the editor publishes both cultures with different names, then each culture has its own published name and URL segment
  - Given only en-US published, when a request asks for the da-DK route, then that culture is not served
- `LOC-UC02` [P1] Editor adds a dictionary translation with fallback (LOC-R02, LOC-R06)
  - Given a dictionary key translated in en-US but missing in da-DK where da-DK falls back to en-US, when the key is rendered in da-DK, then the en-US value is used
- `LOC-UC03` [P2] Admin assigns a domain to a language and root document (LOC-R07)
  - Given a domain "example.dk" bound to da-DK and a root document, when a visitor opens the host, then content resolves under that root in Danish

## Non-functional
- `NF01` Every mutating operation runs inside a scoped unit of work that holds tree locks and commits atomically.
- `NF02` Tree writes publish notifications so caches, search indexes and webhook subscribers observe every change.
- `NF03` Mutating service calls return typed Attempt/OperationResult values instead of throwing for expected failures.
- `NF04` Published content is served from a cache built from published versions; unpublishing invalidates that cache.
- `NF05` Published document URLs are unique per culture and are tracked through a URL alias history that keeps old links resolving after rename.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream Umbraco-CMS at commit 9112ac131fa4734cd66d1b6662b7887564fa906c on the main branch, covering core domain services under Umbraco.Core.
- `A02` Granular permission semantics are described from the action-based permission model used by document, media and member trees; the Management API verb layer is treated as a projection of the same rights.
- `A03` Media and member trees follow the same entity-tree mechanics as documents; differences are called out only where verified in code.

## Constraints
- **team**: Umbraco HQ and open-source community contributors (umbraco/Umbraco-CMS)
- **deadline**: na: continuous open-source release cadence, no fixed deadline
- **budget_monthly**: na: self-hosted CMS; hosting cost belongs to the operator
- **infra_allowed**: ['sql server', 'postgresql', 'mysql', 'sqlite', 'dotnet runtime', 'filesystem media storage']
- **infra_forbidden**: ['database engines outside the supported EF Core providers', 'managed-only hosting without a self-host path']

## Technical plan
- **backend**: ASP.NET Core (.NET) modular monolith; domain services return typed Attempt/OperationResult values
- **database**: EF Core persistence with pluggable providers: SQL Server, PostgreSQL, MySQL or SQLite
- **search**: Examine index layer over Lucene for backoffice and delivery queries
- **storage**: Filesystem media storage with optional cloud blob providers
- **api**: Management API and Delivery API (OpenAPI) plus the backoffice web client
- `D01` Documents, media and members are modeled as three typed trees sharing one entity-tree mechanics (path, level, sort order, recycle bin)
  - because: All three trees need identical move, copy, trash and restore semantics; one mechanics avoids triplicating tree code (DOC-R01, MED-R01, MEM-R01)
  - rejected: Three unrelated storage models per tree
  - accepted_loss: Tree-specific differences must be expressed as flags on shared entities
  - revisit_when: A fourth tree type appears with incompatible lifecycle rules
- `D02` Content is stored as versions with per-culture publish states and scheduled release/expiry actions
  - because: Editors need draft/publish separation, variant content per language and timed publishing (DOC-R02, DOC-R03, DOC-R06, LOC-R04)
  - rejected: Single mutable row per document with no version history
  - accepted_loss: Every save writes a new ContentVersion row that must be pruned by history cleanup
  - revisit_when: Version storage volume makes cleanup policies insufficient
- `D03` Access is an action-based granular permission model bound to user groups and tree nodes, with admin-group bypass
  - because: Editors need per-node create/update/delete/publish rights without global roles (USR-R05, USR-R06, DOC publish checks)
  - rejected: Coarse role-only authorization
  - accepted_loss: Permission evaluation runs on every operation and must stay cache-friendly
  - revisit_when: Permission graphs grow deep enough to need a dedicated policy engine
- `D04` .NET/EF Core with multiple database providers instead of a single vendor database
  - because: Self-hosted operators choose their own database; the spec treats the supported providers as interchangeable (constraints.infra_allowed)
  - rejected: Binding the CMS to one database engine
  - accepted_loss: Provider-specific SQL and migration differences must be maintained
  - revisit_when: A provider gains features the others cannot express

## Data model
- **ContentType**: id, key, name, alias, parent_id, allowed_as_root, is_element, supports_publishing, variations, default_template_id, allowed_templates, property_groups
  - parent_id -> ContentType (many-to-one)
  - content_type_id -> Document (one-to-many)
  - content_type_id -> DocumentBlueprint (one-to-many)
- **ContentTypeSort**: content_type_id, allowed_content_type_id, sort_order
  - content_type_id -> ContentType (many-to-one)
  - allowed_content_type_id -> ContentType (many-to-one)
- **PropertyType**: id, alias, name, data_type_id, property_editor_alias, property_group_id, is_required, supports_variation
- **Document**: id, key, name, parent_id, path, level, sort_order, content_type_id, template_id, trashed, published_version_id, publish_culture_infos, schedule, creator_id
  - parent_id -> Document (many-to-one)
  - content_type_id -> ContentType (many-to-one)
  - published_version_id -> ContentVersion (many-to-one)
  - creator_id -> User (many-to-one)
  - schedule -> ContentSchedule (one-to-many)
  - id -> PublicAccessEntry (one-to-many)
- **ContentVersion**: id, document_id, version_date, user_id, culture_infos, values
  - document_id -> Document (many-to-one)
  - user_id -> User (many-to-one)
- **ContentSchedule**: id, culture, date, action, include_invariant
  - schedule -> Document (many-to-one)
- **DocumentBlueprint**: id, name, content_type_id, parent_id, property_values
  - content_type_id -> ContentType (many-to-one)
  - parent_id -> Document (many-to-one)
- **Language**: id, iso_code, culture_name, is_default, is_mandatory, fallback_iso_code
  - fallback_iso_code -> Language (many-to-one)
- **DictionaryItem**: id, item_key, language_id, value
  - language_id -> Language (many-to-one)
- **Domain**: id, domain_name, language_id, root_content_id, is_wildcard
  - language_id -> Language (many-to-one)
  - root_content_id -> Document (many-to-one)
- **MediaItem**: id, key, name, parent_id, path, sort_order, media_type_id, trashed, creator_id
  - parent_id -> MediaItem (many-to-one)
  - media_type_id -> MediaType (many-to-one)
  - media_id -> MediaFile (one-to-many)
  - creator_id -> User (many-to-one)
- **MediaType**: id, key, name, alias, property_types, allowed_content_types
  - property_types -> PropertyType (one-to-many)
- **MediaFile**: id, media_id, path, upload_date, extension
  - media_id -> MediaItem (many-to-one)
- **Member**: id, key, name, username, email, member_type_id, is_approved, is_locked_out, failed_password_attempts, last_login_date, last_lockout_date, last_password_change_date, groups, security_stamp
  - member_type_id -> MemberType (many-to-one)
  - groups -> MemberGroup (many-to-many)
- **MemberType**: id, alias, property_types, member_profile_access
  - property_types -> PropertyType (one-to-many)
- **MemberGroup**: id, name
  - groups -> Member (many-to-many)
- **PublicAccessEntry**: id, content_id, rules
  - content_id -> Document (many-to-one)
  - rules -> PublicAccessRule (one-to-many)
- **PublicAccessRule**: access_entry_id, rule_type, rule_value
  - access_entry_id -> PublicAccessEntry (many-to-one)
- **User**: id, key, username, email, user_groups, state, kind, security_stamp, two_factor_providers, is_approved
  - user_groups -> UserGroup (many-to-many)
  - user_id -> ContentVersion (one-to-many)
  - creator_id -> Document (one-to-many)
  - creator_id -> MediaItem (one-to-many)
- **UserGroup**: id, key, alias, name, permissions, allowed_sections, allowed_languages, has_access_to_all_languages, has_access_to_invariant, start_content_id, start_media_id, granular_permissions
  - user_groups -> User (many-to-many)
  - start_content_id -> Document (many-to-one)
  - start_media_id -> MediaItem (many-to-one)
- **UserInvitation**: id, email, user_group_keys, expiry
  - user_group_keys -> UserGroup (many-to-many)

## Contracts
- Contract `management_api` [http] Backoffice Client -> content-types -> documents -> media -> members -> users -> localization (T, r, e, e,  , w, r, i, t, e, s,  , r, u, n,  , i, n, s, i, d, e,  , a,  , s, c, o, p, e, d,  , u, n, i, t,  , o, f,  , w, o, r, k,  , -, >,  , D, O, C, -, R, 0, 2, ;,  , g, r, a, n, u, l, a, r,  , p, e, r, m, i, s, s, i, o, n, s,  , g, a, t, e,  , e, v, e, r, y,  , a, c, t, i, o, n,  , -, >,  , U, S, R, -, R, 0, 5)
  - idempotency: Mutations return Attempt/OperationResult and are scoped to a unit of work; retries see committed state only (NF01, NF03)
  - on_failure: na: synchronous http; expected failures return typed operation results instead of exceptions
- Contract `delivery_api` [http] Delivery API Client -> documents -> media -> localization (O, n, l, y,  , p, u, b, l, i, s, h, e, d,  , p, a, t, h, s,  , a, r, e,  , p, u, b, l, i, c, l, y,  , v, i, s, i, b, l, e,  , -, >,  , D, O, C, -, R, 0, 4, ;,  , d, o, m, a, i, n, s,  , b, i, n, d,  , h, o, s, t, n, a, m, e, s,  , t, o,  , l, a, n, g, u, a, g, e, s,  , a, n, d,  , r, o, o, t,  , d, o, c, u, m, e, n, t, s,  , -, >,  , L, O, C, -, R, 0, 7)
  - idempotency: Published content is served from cache built from published versions; reads never mutate state (NF04)
  - on_failure: na: synchronous http; unpublished or unauthorized content returns not-found
- Contract `scheduled_release_job` [job] documents -> documents (S, c, h, e, d, u, l, e, d,  , a, c, t, i, o, n, s,  , r, e, l, e, a, s, e,  , o, r,  , e, x, p, i, r, e,  , a,  , d, o, c, u, m, e, n, t,  , p, e, r,  , c, u, l, t, u, r, e,  , -, >,  , D, O, C, -, R, 0, 6, ;,  , s, c, h, e, d, u, l, i, n, g,  , d, r, i, v, e, s,  , A, w, a, i, t, i, n, g, R, e, l, e, a, s, e, /, E, x, p, i, r, e, d,  , s, t, a, t, e, s,  , -, >,  , D, O, C, -, R, 0, 7)
  - idempotency: Each scheduled action fires once per culture and date; executed actions are consumed
  - on_failure: A failed scheduled action is retried on the next aligned interval; the document keeps its previous publish state
- Contract `tree_change_notifications` [event] documents -> Examine search index -> Webhook subscribers (C, o, n, t, e, n, t,  , t, y, p, e,  , s, a, v, e, s,  , p, u, b, l, i, s, h,  , c, h, a, n, g, e,  , n, o, t, i, f, i, c, a, t, i, o, n, s,  , -, >,  , C, T, Y, -, R, 1, 2, ;,  , m, o, v, i, n, g,  , a,  , p, u, b, l, i, s, h, e, d,  , d, o, c, u, m, e, n, t,  , r, e, p, u, b, l, i, s, h, e, s,  , i, t,  , u, n, d, e, r,  , t, h, e,  , n, e, w,  , p, a, r, e, n, t,  , -, >,  , D, O, C, -, R, 1, 1)
  - idempotency: Every tree write publishes one notification batch per committed unit of work (NF02)
  - on_failure: Notification delivery failures are logged; the committed tree change is not rolled back
- Contract `member_authentication` [http] Site Member -> members (U, n, a, p, p, r, o, v, e, d,  , m, e, m, b, e, r, s,  , c, a, n, n, o, t,  , c, o, m, p, l, e, t, e,  , l, o, g, i, n,  , -, >,  , M, E, M, -, R, 0, 4, ;,  , m, e, m, b, e, r,  , t, o, k, e, n, s,  , a, r, e,  , s, c, o, p, e, d,  , t, o,  , o, p, e, n, i, d,  , a, n, d,  , o, f, f, l, i, n, e, _, a, c, c, e, s, s,  , -, >,  , M, E, M, -, R, 1, 0)
  - idempotency: Token issuance is scoped to openid and offline_access; credential changes revoke issued tokens (MEM-R07)
  - on_failure: na: synchronous http; failed logins increment the attempt counter toward lockout (MEM-R05)

---
Gate status: OK
