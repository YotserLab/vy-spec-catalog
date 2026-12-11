# Spec (generated; do not edit)

**Team boards where members organize cards across views (board, table, gallery, calendar) with typed properties, templates and shareable links.**  (size M)

**Users:** team_admin: Team or system administrator with elevated rights over every board of the team; board_admin: Board member whose scheme grants admin rights over that board; board_editor: Board member who can create and modify cards, views and content; board_commenter: Board member who can only add comments to cards; board_viewer: Board member who can read the board and its cards; team_member: User of the team without membership on the board; guest: Restricted user who cannot join boards or access templates

**Scope:** boards: types, categories, channel linking, deletion and undelete via history; cards and content blocks: creation, patching, ordering and batch operations; views: board/table/gallery/calendar configurations stored as blocks; board membership: roles, join/leave, last-admin protection, synthetic members; templates: built-in template initialization, template boards and duplication; card properties: typed property definitions and value resolution

**Out of scope:** user authentication, sessions and password management internals; Mattermost channel and team administration itself; real-time websocket protocol details; mobile and desktop clients; compliance/licensing exports and audit internals; file storage backends and virus scanning

## boards (BRD) - Board lifecycle, types, categories, channel linking, soft delete with undelete and board duplication.
- **Board**: id, team_id, channel_id, created_by, modified_by, type, minimum_role, title, description, icon, show_description, is_template, template_version, properties, card_properties, create_at, update_at, delete_at
- **Category**: id, name, team_id, user_id
- **CategoryBoard**: category_id, board_id, hidden
- States Board: active -> deleted -> active (deleteAt set on delete, cleared on undelete)
- `BRD-R01` A board type is either open ("O") or private ("P"); open boards are joinable by team members, private boards require an explicit member invitation.
- `BRD-R02` Creating an open board requires team permission to create public channels; creating a private board requires permission to create private channels.
- `BRD-R03` A new board cannot carry a client-supplied ID; the server always generates the ID.
- `BRD-R04` Non-template boards created by a user are automatically placed in that user's default category for the team.
- `BRD-R05` Board deletion is soft: deleteAt is set and the row stays in history; deleting an already-deleted or missing board is a no-op, not an error.
- `BRD-R06` Undelete restores the latest history version of a board and is only allowed to users with board delete permission.
- `BRD-R07` A board can be linked to a channel; linking or unlinking requires create-post permission on the channel and posts a message announcing the link.
- `BRD-R08` Duplicating a board copies every block, rewrites file attachment IDs, and places the copy in the same source category or the default category.
- `BRD-R09` Changing a template board between open and private broadcasts synthetic member changes to every non-member team user.
- `BRD-R10` Board search is scoped to boards the user can view plus optionally public boards, filterable by title or property name.
- `BRD-R11` Board metadata (first and last descendant update, creator, last modifier) is only exposed when the deployment license has compliance enabled.

**Stories:**
- `BRD-UC01` [P1] Team member creates a board on the team (BRD-R02, BRD-R03, BRD-R04)
  - Given a team member with public-channel permission, when creating an open board, then the board gets a server ID and lands in the default category
  - Given a request with a preset board ID, when creating, then the request is rejected
- `BRD-UC02` [P1] Member links a board to a channel (BRD-R07)
  - Given a board and a channel where the user can post, when linking, then the channel receives a link message and the board stores the channel ID
- `BRD-UC03` [P1] Admin deletes and later restores a board (BRD-R05, BRD-R06)
  - Given an active board, when deleted, then deleteAt is set and the board disappears from listings
  - Given a deleted board, when undeleted by an admin, then the board is active again from its history row
- `BRD-UC04` [P2] Member duplicates a board into another team (BRD-R08)
  - Given a board with cards and attachments, when duplicated to team B, then all blocks are copied, file IDs are rewritten and the copy appears in the default category of team B
- `BRD-UC05` [P2] Member searches boards by title (BRD-R10)
  - Given a user with access to two boards, when searching by a term matching one title, then only accessible boards are returned

## cards (CRD) - Cards as card-type blocks with ordered content blocks, patch semantics and batch operations.
- **Card**: id, board_id, created_by, modified_by, title, content_order, icon, is_template, properties, create_at, update_at, delete_at
- **Block**: id, parent_id, created_by, modified_by, schema, type, title, fields, create_at, update_at, delete_at, board_id
- States Card: active -> deleted -> active (soft delete via deleteAt, undelete restores from history)
- States Block: active -> deleted -> active (same soft-delete semantics as cards)
- `CRD-R01` A card is stored as a block of type card; its contentOrder lists child content block IDs and defines display order.
- `CRD-R02` Creating a card requires board card-management permission; the board ID in the body must be empty or equal to the path board ID.
- `CRD-R03` A card icon may contain at most one grapheme cluster; multi-character icons are rejected.
- `CRD-R04` Card patches merge updatedProperties into existing properties and replace title, contentOrder and icon only when present.
- `CRD-R05` Patching or deleting a card requires card-management permission on the card's board.
- `CRD-R06` Content blocks inside a card support the types text, checkbox, comment, image, attachment and divider.
- `CRD-R07` A batch insert of blocks is rejected if the blocks belong to more than one board.
- `CRD-R08` A batch patch can carry per-block updated and deleted field lists applied atomically per block.
- `CRD-R09` Content blocks must have type, createAt and updateAt >= 1 and a boardID matching the path board; missing type is a bad request.
- `CRD-R10` Comment-type blocks require comment permission while all other content requires card-management permission in a mixed batch.
- `CRD-R11` Deleting a block or card is idempotent: deleting a missing or already-deleted block succeeds without error.
- `CRD-R12` Every card or block change fires websocket, webhook and in-app notifications unless the caller disables notification.

**Stories:**
- `CRD-UC01` [P1] Editor creates a card with ordered content (CRD-R02, CRD-R03, CRD-R06)
  - Given a board where the user is editor, when creating a card with two text blocks, then the card stores contentOrder pointing to both blocks
  - Given an icon with two emoji, when creating the card, then the request is rejected
- `CRD-UC02` [P1] Commenter adds a comment without editing the card (CRD-R10, CRD-R12)
  - Given a commenter, when posting a comment block, then it is accepted while a text block in the same batch would be rejected
- `CRD-UC03` [P1] Editor reorders card content (CRD-R01, CRD-R04)
  - Given a card with content A then B, when patching contentOrder to [B, A], then the card displays B first
- `CRD-UC04` [P2] Editor moves a content block between positions (CRD-R09)
  - Given a content block, when moved before another block, then the target ordering is updated
- `CRD-UC05` [P2] Member deletes a card (CRD-R11)
  - Given an active card, when deleted twice, then both calls succeed and the card stays soft-deleted

## views (VW) - Saved views stored as view-type blocks on a board, each with type, ordering, filters, grouping and column settings.
- **View**: id, board_id, title, fields
- **ViewFields**: view_type, group_by_id, date_display_property_id, sort_options, visible_property_ids, visible_option_ids, hidden_option_ids, collapsed_option_ids, filter, card_order, column_widths, column_calculations, kanban_calculations, default_template_id
- States View: active -> deleted -> active (soft delete via shared block semantics)
- `VW-R01` A view is a block of type view parented to the board; a board can hold multiple views.
- `VW-R02` The view type is one of board, table, gallery or calendar; an unset type defaults to board.
- `VW-R03` The cardOrder field of a view lists card IDs in display order for board-type views.
- `VW-R04` Filters are stored as a filter group with an operation (and/or) and a list of conditions on card properties.
- `VW-R05` Sort options reference either the pseudo-property __title or a card property ID with a reversed flag.
- `VW-R06` Visible, hidden and collapsed option ID lists control which select-property options render.
- `VW-R07` Grouping uses groupById to select the property that splits cards into columns or groups.
- `VW-R08` Column widths and per-column calculations (sum, average, count, etc.) are stored per view.
- `VW-R09` A defaultTemplateId on a view marks which card template new cards start from in that view.
- `VW-R10` Views follow the same block permission model as cards: editing requires card-management permission, viewing requires view permission.

**Stories:**
- `VW-UC01` [P1] Editor creates a table view filtered by a property (VW-R02, VW-R04, VW-R05)
  - Given a board, when an editor adds a view of type table with a filter on status, then the view renders only matching cards
- `VW-UC02` [P1] Editor groups cards by a select property (VW-R07, VW-R06)
  - Given a board view grouped by priority, when options are collapsed, then those columns hide their cards
- `VW-UC03` [P2] Editor reorders cards inside a board view (VW-R03)
  - Given a board view, when cardOrder is patched, then cards render in the new manual order

## members (MBR) - Board membership with role schemes, join/leave flows, last-admin protection and synthetic members.
- **BoardMember**: board_id, user_id, scheme_admin, scheme_editor, scheme_commenter, scheme_viewer, synthetic
- States BoardMember: active -> removed -> active (removal deletes the row, re-adding recreates it)
- `MBR-R01` A member's effective role is the strongest true scheme flag: admin > editor > commenter > viewer.
- `MBR-R02` Team or system admins are automatically treated as board admins even when their stored member row has a lower role.
- `MBR-R03` Adding a member requires manage-roles permission, or manage-properties permission when the board is open.
- `MBR-R04` The user being added must have view-team permission on the board's team.
- `MBR-R05` Joining an open board grants the role from the board minimumRole; joining a private board is denied unless the caller is a team admin using allow_admin.
- `MBR-R06` Guests cannot join boards and cannot be added as members.
- `MBR-R07` Removing or demoting the last admin of a board is rejected with a last-admin error.
- `MBR-R08` Leaving a board removes the caller's own membership only.
- `MBR-R09` Synthetic members represent implicit access (open boards, channel members) and are recomputed rather than stored permanently.
- `MBR-R10` Listing board members requires view permission; listing all members of a user requires an authenticated session.

**Stories:**
- `MBR-UC01` [P1] Member joins an open board (MBR-R05, MBR-R04)
  - Given an open board with minimumRole editor, when a team member joins, then they become an editor member
  - Given a private board, when a non-admin member joins, then the request is denied
- `MBR-UC02` [P1] Admin promotes a viewer to editor (MBR-R01, MBR-R03)
  - Given a viewer member, when an admin sets scheme_editor, then the member gains card-management rights
- `MBR-UC03` [P1] Last admin cannot be removed (MBR-R07)
  - Given a board with a single admin, when that admin is removed or demoted, then the operation fails
- `MBR-UC04` [P2] Team admin manages a private board without membership (MBR-R02)
  - Given a team admin with no member row, when checking board permissions, then admin rights apply
- `MBR-UC05` [P3] Member leaves a board (MBR-R08)
  - Given a member, when leaving, then only their own membership is deleted

## templates (TPL) - Built-in template initialization, user template boards, card templates and board duplication as template.
- **TemplateBoard**: id, team_id, is_template, template_version, type, title
- **CardTemplate**: id, board_id, is_template, fields
- `TPL-R01` A template is a board flagged is_template; template boards are never auto-assigned to user categories.
- `TPL-R02` Built-in templates live under a global team ID and are created by the system user with a templateVersion number.
- `TPL-R03` On startup, if no built-in templates exist or any built-in template has an older templateVersion, all old built-in templates are removed and the archive is re-imported.
- `TPL-R04` Boards created from a template copy every block; file attachment IDs are rewritten to the new owner.
- `TPL-R05` A board can be duplicated as a template, which sets is_template on the copy and skips category placement.
- `TPL-R06` Card-level is_template flags mark blocks that act as card templates inside a board.
- `TPL-R07` The global templates endpoint returns template boards of the global team to any non-guest user.
- `TPL-R08` Template boards of type open broadcast synthetic viewer membership to all team users when their type changes.

**Stories:**
- `TPL-UC01` [P1] New installation seeds built-in templates (TPL-R02, TPL-R03)
  - Given an empty boards table, when the server initializes, then the default template archive is imported under the global team
  - Given a built-in template at version 5 and current version 6, when initializing, then old templates are replaced
- `TPL-UC02` [P1] Member creates a board from a template (TPL-R04, TPL-R05)
  - Given a template board, when duplicated as a real board, then all cards, views and properties are copied and attachments re-owned
- `TPL-UC03` [P2] Member saves a board as a template (TPL-R01, TPL-R05)
  - Given an existing board, when duplicated with as_template, then the copy has is_template set and no category assignment

## properties (PRP) - Typed card property definitions on boards and per-card property values with type-aware resolution.
- **PropDef**: id, index, name, type, options
- **PropDefOption**: id, index, color, value
- **BlockProp**: id, index, name, value
- `PRP-R01` Property definitions live on the board cardProperties list; each has id, index, name, type and typed options.
- `PRP-R02` Supported property types include select, multiSelect, date, person and multiPerson among others.
- `PRP-R03` A select value stores an option ID which resolves to the option's display value uppercased.
- `PRP-R04` A date value must be a valid date string parseable by the property type or it is rejected.
- `PRP-R05` A person value stores a user ID resolved to username; multiPerson stores a list of user IDs joined as usernames.
- `PRP-R06` A multiSelect value stores a list of option IDs rendered in order.
- `PRP-R07` Patching board properties requires the manage-board-properties permission, separate from card editing.
- `PRP-R08` Card property values are keyed by property ID inside the card's properties map and merge on patch.
- `PRP-R09` Property definitions and values that fail type validation return an invalid-property error rather than being silently dropped.

**Stories:**
- `PRP-UC01` [P1] Editor sets a select property on a card (PRP-R03, PRP-R08)
  - Given a status select property with option Done, when a card stores that option ID, then it displays as DONE
- `PRP-UC02` [P1] Admin redefines board property schema (PRP-R01, PRP-R07)
  - Given a board admin, when patching cardProperties, then new definitions replace the old set
  - Given an editor without admin rights, when patching cardProperties, then the request is denied
- `PRP-UC03` [P2] Member assigns people to a card (PRP-R05)
  - Given a multiPerson property, when two user IDs are stored, then both resolve to usernames in display order
- `PRP-UC04` [P3] Invalid property value is rejected (PRP-R09)
  - Given a select property, when a card stores an unknown option ID, then resolution fails with an invalid property value error

## Non-functional
- `NF01` All timestamps are stored as integer milliseconds since the epoch, not datetime types.
- `NF02` Every block mutation triggers websocket broadcasts, webhook notifications and in-app notifications unless explicitly disabled.
- `NF03` Deleting a board or block is a soft delete via deleteAt; the row remains in history tables for undelete and compliance.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit a84bbb6 on main; coverage is partial (boards, cards, views, members, templates, properties).
- `A02` Permission checks behave identically in local mode and Mattermost-integrated mode for the board role schemes described here.
- `A03` Share-link tokens have no verified expiration; sharing is treated as enabled/disabled per board only.

## Constraints
- **team**: Mattermost focalboard maintainers (open-source project)
- **deadline**: na: community-driven releases
- **budget_monthly**: na: open-source project without a dedicated budget
- **infra_allowed**: ['Go runtime', 'MySQL/PostgreSQL/SQLite', 'websocket server', 'S3-compatible file storage (optional)']
- **infra_forbidden**: ['Kafka', 'Elasticsearch']

## Technical plan
- **backend**: Go server (Mattermost focalboard fork): REST API plus websocket server over sqlstore
- **database**: MySQL, PostgreSQL or SQLite via sqlstore
- **realtime**: websocket broadcast on every block mutation (NF02)
- **frontend**: React webapp plus desktop and mobile clients (out of scope)
- **integrations**: optional Mattermost auth layer; webhooks and in-app notifications
- `D01` Store every entity type (card, view, comment, text block) in one blocks table with schema/fields JSON
  - because: views and content blocks share one lifecycle, ordering and permission model (CRD-R01, VW-R01)
  - rejected: normalized tables per entity type
  - accepted_loss: field validation moves to the application layer
  - revisit_when: block query performance degrades
- `D02` Soft-delete via deleteAt with history tables enabling undelete
  - because: NF03 requires compliance-grade history and BRD-R05/BRD-R06 implement undelete
  - rejected: hard deletes
  - accepted_loss: storage growth until retention purges run
  - revisit_when: retention policy requires physical deletion
- `D03` Fan out every block mutation to websocket, webhook and in-app notifications unless disabled
  - because: NF02 requires real-time collaboration across clients
  - rejected: polling-only clients
  - accepted_loss: notification fan-out cost on every write
  - revisit_when: write throughput makes fan-out dominant
- `D04` Resolve member role as the strongest scheme flag and recompute synthetic members for open boards
  - because: MBR-R01/MBR-R09 keep implicit access cheap without storing it permanently
  - rejected: persisting implicit memberships as rows
  - accepted_loss: recompute cost on every open-board access
  - revisit_when: open-board recompute latency grows

## Data model
- **Board**: id, team_id, channel_id, created_by, modified_by, type, minimum_role, title, description, icon, show_description, is_template, template_version, properties, card_properties, create_at, update_at, delete_at
- **Category**: id, name, team_id, user_id
- **CategoryBoard**: category_id, board_id, hidden
  - category_id -> Category (many-to-one)
  - board_id -> Board (many-to-one)
- **Card**: id, board_id, created_by, modified_by, title, content_order, icon, is_template, properties, create_at, update_at, delete_at
  - board_id -> Board (many-to-one)
- **Block**: id, parent_id, created_by, modified_by, schema, type, title, fields, create_at, update_at, delete_at, board_id
  - board_id -> Board (many-to-one)
  - parent_id -> Block (many-to-one)
- **BoardMember**: board_id, user_id, scheme_admin, scheme_editor, scheme_commenter, scheme_viewer, synthetic
  - board_id -> Board (many-to-one)
- **PropDef**: id, index, name, type, options
- **PropDefOption**: id, index, color, value
- **BlockProp**: id, index, name, value
- **TemplateBoard**: id, team_id, is_template, template_version, type, title
- **CardTemplate**: id, board_id, is_template, fields
  - board_id -> Board (many-to-one)
- **View**: id, board_id, title, fields
  - board_id -> Board (many-to-one)
- **ViewFields**: view_type, group_by_id, date_display_property_id, sort_options, visible_property_ids, visible_option_ids, hidden_option_ids, collapsed_option_ids, filter, card_order, column_widths, column_calculations, kanban_calculations, default_template_id

## Contracts
- Contract `board_api` [http] boards -> cards -> views -> members -> templates -> properties (BRD-R01, BRD-R02, BRD-R04, BRD-R05, BRD-R10)
  - idempotency: board create/delete are idempotent; deletes are soft and repeat-safe (BRD-R05)
- Contract `block_mutation_api` [http] cards -> views -> properties (CRD-R01, CRD-R04, CRD-R07, CRD-R08, CRD-R11, CRD-R12)
  - idempotency: block patch merges updated fields; delete of a missing block succeeds (CRD-R11)
- Contract `realtime_broadcast` [event] cards -> WebSocket clients (CRD-R12, VW-R10)
  - idempotency: each mutation emits one broadcast per subscribed client session
  - on_failure: broadcast failure does not roll back the committed mutation; clients reconcile on next load (CRD-R12)
- Contract `webhook_notify` [event] cards -> Webhook endpoints -> In-app notification service (CRD-R12, MBR-R10)
  - idempotency: one notification per mutation unless the caller disables notifications
  - on_failure: notification delivery failure is logged and does not fail the mutation; callers may disable notifications (CRD-R12)
- Contract `membership_enforcement` [http] members -> boards -> cards -> views (MBR-R01, MBR-R05, MBR-R07, MBR-R09, MBR-R10)
  - idempotency: role checks are pure reads over stored plus synthetic membership
- Contract `template_initialization` [job] templates -> boards (TPL-R01, TPL-R03, TPL-R04, TPL-R07)
  - idempotency: startup import removes outdated built-in templates and re-imports the archive once per version bump
  - on_failure: a failed import leaves previous built-in templates in place; the next boot retries (TPL-R03)

---
Gate status: OK
