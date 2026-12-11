# Spec (generated; do not edit)

**Self-hosted kanban where teams organize work into boards of lists and swimlanes, track cards with checklists and comments, and control access through board roles and visibility.**  (size M)

**Users:** site_admin: Instance administrator who can manage global settings and recover boards left without admins; board_admin: Active board member with isAdmin who manages members, labels, WIP limits, board settings and archives; normal_member: Active board member with write access who creates, moves and edits cards, lists and swimlanes; comment_only_member: Board member allowed to view and comment but not create or edit content; no_comments_member: Board member allowed full write access except posting comments; worker_member: Restricted member who may only move cards or assign themselves; read_only_member: Board member with read access only; assigned_only_member: Member whose visibility is limited to cards assigned to them; public_visitor: Unauthenticated reader of boards whose permission is public

**Scope:** board lifecycle, visibility modes, labels, members and board-level roles; list lifecycle, ordering, archive cascade and WIP limit configuration; card lifecycle, positioning, archiving, subtasks, copy and cross-board move rules; swimlanes as board layout rows bound to lists and cards; checklists and checklist items with completion, scheduling, reset intervals and subtask conversion; card comments with authorship rules, replies and emoji reactions; permission enforcement on client writes versus server methods

**Out of scope:** user authentication providers, account lifecycle, sessions, invites by email and password recovery; REST API contract, import/export formats and third-party sync integrations; attachments, whiteboards, custom fields administration and card cover media; Scrum events, sprints, releases, triggers and automation rules; notifications delivery, email, activity feed presentation and real-time transport details

## boards (BRD) - Board lifecycle, visibility modes, labels, members, roles and board administration.
- **Board**: id, title, slug, type, archived, archivedAt, permission, members, labels, sort, stars, orgs, teams, domains, subtasksDefaultBoardId, allowsInstanceEditing, wipLimitGroups, personWipLimit
- **BoardMember**: userId, isActive, isAdmin, isWorker, isCommentOnly, isNoComments, isNormalAssignedOnly, isCommentAssignedOnly, isReadOnly, isReadAssignedOnly, role, grantedBy
- **Label**: _id, name, color, sharedLabelId, dueAt
- States Board: active -> archived -> active | active -> deleted
- `BRD-R01` Board permission is exactly private, instance or public; private is readable only by active members and org/team/domain shares, instance by every signed-in user, and public by anyone.
- `BRD-R02` A client board insert naming members other than the creator is refused, and a new board's only member is the creator as active admin.
- `BRD-R03` Board update and remove require board admin or site admin, except updates touching only sort or sameWidthForAllListsValue which any board member may write.
- `BRD-R04` A client board update that adds a member is refused; membership changes must go through the invite method.
- `BRD-R05` Removing the last active admin member is refused, including via a wholesale members array rewrite that keeps no active admin.
- `BRD-R06` Setting a board background to an attachment that does not belong to the same board is refused.
- `BRD-R07` Org, team and domain links on a board are writable only by dedicated methods, and a board admin may link only organizations and teams they belong to.
- `BRD-R08` When the instance setting allowPrivateOnly is enabled, creating a board or changing its permission to public or instance is refused.
- `BRD-R09` Labels are matched by trimmed name and color, so padded or duplicate name-plus-color labels resolve to the existing label.
- `BRD-R10` Archiving a board sets archived and archivedAt; permanently deleting archived boards requires site admin plus an explicit delete setting.
- `BRD-R11` An active member resolves to board-admin when isAdmin, otherwise to the first matching restriction flag among worker, comment-only, no-comments, assigned-only and read-only, with a custom role mapping to built-in capabilities.
- `BRD-R12` A site admin may edit or delete a board without being a member, covering boards whose creator left as the only admin.
- `BRD-R13` The board stars counter is managed by trusted code and any client write to it is denied.
- `BRD-R14` Template boards and template containers restrict sharing to org/team/domain groups and show only the creator as individual member.

**Stories:**
- `BRD-UC01` [P1] User creates a private board and becomes its only admin (BRD-R01, BRD-R02, BRD-R03)
  - Given a signed-in user, when they create a board, then they are stored as the sole active admin member
  - Given a client insert naming another user as member, when it is submitted, then it is refused
  - Given a board with permission private, when an anonymous visitor requests it, then it is not readable
- `BRD-UC02` [P1] Board admin invites members and assigns restricted roles (BRD-R04, BRD-R05, BRD-R11)
  - Given a board with one admin, when a member write tries to add a user directly, then it is refused and must go through invite
  - Given the last active admin is removed, when the update is submitted, then it is refused
  - Given a member flagged isReadOnly, when they try to update a card, then write access is denied
- `BRD-UC03` [P2] Member reorders boards on the all-boards page (BRD-R03)
  - Given a board member, when they drag a board to change only its sort, then the update is allowed
  - Given the same update also changes title, when submitted, then it is refused for non-admins
- `BRD-UC04` [P2] Admin archives a board and later permanently deletes it (BRD-R10, BRD-R12)
  - Given an active board, when a board admin archives it, then archived and archivedAt are set and it leaves active listings
  - Given an archived board, when a site admin deletes it with the delete setting enabled, then it is permanently removed
  - Given an archived board and the setting disabled, when delete is attempted, then it is refused
- `BRD-UC05` [P3] Instance enforces private-only visibility (BRD-R08)
  - Given allowPrivateOnly enabled, when a user creates a public board, then creation is refused
  - Given allowPrivateOnly enabled, when a board permission changes to instance, then the update is denied

## lists (LST) - Board lists, their ordering, WIP limits, archive cascade and cross-board move rules.
- **List**: id, boardId, title, sort, archived, archivedAt, collapsed, swimlaneId, wipLimit, entryRequirements, cardsUseListColor
- **WipLimit**: value, enabled, soft
- **WipLimitGroup**: id, name, listIds, limit, enabled
- States List: active -> archived -> active
- `LST-R01` Creating, updating or removing a list requires an active board member with write access; read-only and comment-only members are refused.
- `LST-R02` The wipLimit field of a list may only be written by a board admin; direct member updates to it are denied.
- `LST-R03` applyWipLimit requires a signed-in board admin and normalizes a non-finite or below-1 limit to 1.
- `LST-R04` A list WIP limit has value, enabled and soft flags; an enabled soft limit only warns while an enabled hard limit blocks entry once the list holds at least value cards.
- `LST-R05` Restoring an archived card into a list is blocked when the list has an enabled non-soft WIP limit and its current card count is greater than or equal to the limit value.
- `LST-R06` Board-level wipLimitGroups share one limit across two or more lists; the combined card count of the grouped lists decides whether the group is over limit.
- `LST-R07` Moving a list to another board requires write access on the destination board; the source-board check alone is insufficient.
- `LST-R08` List ordering uses a fractional sort value; moving a list writes the midpoint between its new neighbors rather than renumbering.
- `LST-R09` Archiving a list stamps archived and archivedAt and the server archives its cards with it; restoring restores the cards archived together with it.
- `LST-R10` entryRequirements on a list are writable only through a dedicated method that validates board ownership of each custom field id.
- `LST-R11` A list bound to a swimlaneId shows only cards of that swimlane while an unbound list shows cards across swimlanes.
- `LST-R12` Deleting a board deletes its lists; a list cannot outlive its board.

**Stories:**
- `LST-UC01` [P1] Board admin configures a hard WIP limit on a list (LST-R02, LST-R03, LST-R04)
  - Given a board admin, when applyWipLimit sets value 3 and enables it, then the list stores wipLimit value 3 enabled
  - Given a non-admin member, when they update wipLimit directly, then the write is denied
  - Given limit 0 or negative input, when applyWipLimit runs, then the stored value becomes 1
- `LST-UC02` [P1] Member tries to move a card into a full hard-limited list (LST-R04, LST-R05)
  - Given a list at its hard WIP limit, when a card is restored into it, then the restore is blocked
  - Given a soft-limited list at its limit, when a card enters, then entry is allowed with a warning state
  - Given a hard limit lowered below the current count, when restoring, then the list is still over limit and the restore is blocked
- `LST-UC03` [P2] Admin groups two lists under a shared WIP limit (LST-R06)
  - Given two lists in one wipLimitGroup with limit 5, when their combined cards reach 5, then the group reports over limit
  - Given the combined count is 4, when a card enters either list, then the group stays within limit
- `LST-UC04` [P2] Member archives a list and restores it later (LST-R09)
  - Given a list with cards, when it is archived, then the list and its cards are marked archived with timestamps
  - Given the list was archived, when it is restored, then the cards archived with it return to active
- `LST-UC05` [P3] Member reorders lists on the board (LST-R01, LST-R08)
  - Given three lists, when one is moved between two others, then its sort becomes the midpoint of the neighbors
  - Given a read-only member, when they try to reorder, then the update is refused

## cards (CRD) - Card lifecycle, positioning, archiving, subtasks, copying and cross-board move restrictions.
- **Card**: id, boardId, listId, swimlaneId, title, description, sort, archived, archivedAt, deletedAt, parentId, parentIds, assignees, labelIds, members, dueAt, startAt, dueComplete, spentTime, estimatedHours, vote, customFields, type, linkedId, recurrenceInterval
- **Vote**: positive, negative, allowNonBoardMembers, end
- States Card: active -> archived -> active | active -> deleted
- `CRD-R01` Creating, updating or removing a card requires an active board member with write access; read-only members are refused.
- `CRD-R02` A worker member may update a card only by moving it or adding themselves to assignees; any other field write is refused.
- `CRD-R03` Direct client writes to vote or poker fields are denied; voting must go through the cards.vote method.
- `CRD-R04` cards.vote requires a signed-in user who is a board member or may edit the card, unless the card enables vote.allowNonBoardMembers; a vote is mutually exclusive positive or negative and re-voting toggles it off.
- `CRD-R05` Moving a card to another board requires write access on the destination board, and creating a card that names another board's list or swimlane is refused.
- `CRD-R06` A card's parentId or parentIds may only reference cards on boards the writer can see; references to invisible parents are denied.
- `CRD-R07` Archiving a card sets archived and archivedAt, archives its subtasks, and records an archivedCard activity with the title; restoring clears archived and restores subtasks.
- `CRD-R08` A card counts as finished when it is archived or marked dueComplete; subtask completion derives from these two states.
- `CRD-R09` Copying a card to another board remaps its labels by name and color, pre-creating missing destination labels, and linked card copies preserve their link target.
- `CRD-R10` Non-admin members cannot write the value of an admin-only custom field, whether through the field method or a direct collection update.
- `CRD-R11` Card position is a fractional sort computed within its list and swimlane; inserting at top or bottom uses boundary sort values.
- `CRD-R12` A card of type cardType-linkedCard may only link to a card on a board where the writer has write access.
- `CRD-R13` Checklist items converted to subtasks record a one-way linkedCardId reference that is set once and never kept in sync afterwards.

**Stories:**
- `CRD-UC01` [P1] Member moves a card between lists on the same board (CRD-R01, CRD-R11)
  - Given a card in list A, when a member moves it to list B, then its sort is set between the neighbors in list B
  - Given a read-only member, when they try to move the card, then the update is refused
- `CRD-UC02` [P1] Member votes on a card through the vote method (CRD-R03, CRD-R04)
  - Given a board member, when they vote positive twice, then the second vote removes their vote entirely
  - Given a non-member and allowNonBoardMembers disabled, when they vote, then not-authorized is raised
  - Given a direct update writing vote.positive, when submitted, then it is denied as a canary attempt
- `CRD-UC03` [P1] Member archives a card with subtasks (CRD-R07, CRD-R08)
  - Given a card with two subtasks, when it is archived, then the card and both subtasks are marked archived with timestamps
  - Given an archived subtask, when counting finished subtasks, then it counts as finished
  - Given the card is restored, when restore runs, then the subtasks archived with it return to active
- `CRD-UC04` [P2] Member copies a card to another board (CRD-R05, CRD-R09, CRD-R12)
  - Given a card with labels missing on the destination board, when copied, then the labels are recreated by name and color and reassigned
  - Given a destination board the user cannot write, when copy is attempted, then it is refused
  - Given a linked card type pointing at an invisible board, when written, then it is denied
- `CRD-UC05` [P2] Worker moves a card and assigns themselves (CRD-R02, CRD-R11)
  - Given a worker member, when they move a card to another list, then the update is allowed
  - Given the same worker, when they edit the card title, then the update is refused
  - Given the worker adds only their own userId to assignees, when submitted, then it is allowed

## swimlanes (SWM) - Swimlanes as board layout rows, their binding to lists and cards, archive cascade and label-aware copy.
- **Swimlane**: id, boardId, title, sort, color, archived, archivedAt, createdAt, modifiedAt
- States Swimlane: active -> archived -> active
- `SWM-R01` Creating, updating or removing a swimlane requires an active board member with write access; read-only and comment-only members are refused.
- `SWM-R02` Moving a swimlane to another board requires write access on the destination board, and a moved swimlane loses the sprint and release metadata it had on the source board.
- `SWM-R03` Removing a swimlane removes its bound lists when fewer than two non-archived lists remain, otherwise it removes the cards still bound to the swimlane.
- `SWM-R04` Archiving a swimlane stamps archived and archivedAt and archives the cards archived together with it; restoring returns exactly those cards.
- `SWM-R05` Cards and lists may be unbound from any swimlane via the empty swimlaneId, which makes them visible across all swimlanes of the board.
- `SWM-R06` A swimlane color accepts a named palette color or a custom hex value; unsupported values normalize to none.
- `SWM-R07` Copying a swimlane to another board pre-creates destination labels by name and color for every label referenced by the copied cards, so card label assignments survive.
- `SWM-R08` A swimlane bound list repair detects lists wrongly bound to a swimlane so they disappeared from other swimlane views, and only a board admin may run the repair.

**Stories:**
- `SWM-UC01` [P1] Member creates and orders swimlanes on a board (SWM-R01, SWM-R06)
  - Given a member with write access, when they create a swimlane, then it is stored on the board with a sort value
  - Given a read-only member, when they try to create one, then it is refused
  - Given a custom hex color, when set on the swimlane, then it is stored; an unsupported value normalizes to none
- `SWM-UC02` [P1] Member archives a swimlane and restores it (SWM-R04)
  - Given a swimlane with cards, when it is archived, then the swimlane and its cards are marked archived with the same archivedAt basis
  - Given the swimlane was archived, when restored, then only the cards archived with it return; individually archived cards stay archived
- `SWM-UC03` [P2] Member deletes a swimlane (SWM-R03, SWM-R01)
  - Given a swimlane with fewer than two non-archived lists, when it is removed, then its lists are removed
  - Given a swimlane with two or more lists, when it is removed, then cards bound to it are removed and lists survive
  - Given a read-only member, when they try to remove it, then it is refused
- `SWM-UC04` [P2] Admin copies a swimlane to another board keeping labels (SWM-R07, SWM-R02)
  - Given a swimlane whose cards use labels absent on the destination, when copied, then the missing labels are created by name and color first
  - Given a destination board the user cannot write, when the copy is attempted, then it is refused

## checklists (CHK) - Card checklists and items with completion state, scheduling, periodic reset and subtask conversion.
- **Checklist**: id, cardId, boardId, title, sort, dueAt, resetInterval, lastResetAt, isFinished
- **ChecklistItem**: id, checklistId, cardId, boardId, title, isFinished, dueAt, assigneeId, linkedCardId, sort
- States ChecklistItem: open -> finished -> open
- `CHK-R01` Creating, updating or removing a checklist requires write access on the board of its card; read-only members are refused.
- `CHK-R02` Creating, updating or removing a checklist item requires write access on the board of its card.
- `CHK-R03` A worker member without write access may toggle isFinished on a checklist item but cannot edit or delete any other item field.
- `CHK-R04` A checklist item's completion state is the isFinished flag; checking sets it true and unchecking sets it false.
- `CHK-R05` A checklist resetInterval is one of none, daily, weekly or monthly; a scheduled job resets finished items at the computed next reset time and none never resets.
- `CHK-R06` A checklist item may carry a dueAt date and an assigneeId, and the assignee must be an active member of the item's board.
- `CHK-R07` Converting a checklist item to a subtask records the created card id in linkedCardId once; the reference is never kept in sync afterwards.
- `CHK-R08` Moving a checklist or item to a card on a board the writer cannot write is refused, including forged boardId or cardId stamps on insert.
- `CHK-R09` A checklist has its own dueAt independent of item deadlines, and its title defaults to Checklist.
- `CHK-R10` Checklist and checklist item documents denormalize boardId from their card so board publications serve them with one cursor.

**Stories:**
- `CHK-UC01` [P1] Member builds a checklist and ticks items off (CHK-R01, CHK-R02, CHK-R04)
  - Given a card, when a member adds a checklist with three items, then all are stored unfinished on the card's board
  - Given an item, when a member toggles it, then isFinished flips and stays flipped on reload
  - Given a read-only member, when they try to add an item, then it is refused
- `CHK-UC02` [P1] Worker checks off a checklist item without edit rights (CHK-R03, CHK-R04)
  - Given a worker member, when they toggle isFinished on an item, then the update is allowed
  - Given the same worker, when they rename the item, then the update is refused
- `CHK-UC03` [P2] Checklist resets daily for recurring tasks (CHK-R05)
  - Given a checklist with resetInterval daily, when the scheduled reset runs at the next due time, then finished items return to open
  - Given resetInterval none, when the job runs, then no items are reset
- `CHK-UC04` [P2] Member assigns a checklist item and converts it to a subtask (CHK-R06, CHK-R07)
  - Given an item, when an active board member is set as assigneeId, then it is stored; a non-member assignee is refused
  - Given an item converted to a subtask, when linkedCardId is recorded, then it is set once and later card changes do not sync back
- `CHK-UC05` [P3] Member moves a checklist item to another checklist (CHK-R02, CHK-R08)
  - Given two checklists on the same card, when an item moves, then its checklistId, cardId and sort update together
  - Given a destination card on a private board the user cannot write, when the move is attempted, then it is denied

## comments (COM) - Card comments with authorship, reply threading, role-gated editing and emoji reactions.
- **CardComment**: id, boardId, cardId, userId, text, parentId, createdAt, modifiedAt
- **CardCommentReaction**: cardCommentId, cardId, boardId, reactions
- `COM-R01` Posting a comment requires an active board member whose role allows commenting; comment-only members may post while read-only members may not.
- `COM-R02` A comment's boardId must match its card's board and client writes that rebind cardId or boardId are refused.
- `COM-R03` The comment author may always edit or delete their own comment; a board admin may edit or delete others' comments unless the board restricts comment editing.
- `COM-R04` Comment update and remove are allowed only for the author or a board admin of the comment's board.
- `COM-R05` A member restricted to assigned-only visibility may comment only on cards assigned to them.
- `COM-R06` A reply's parentId resolves to the top-level comment, so threads are flattened to one level of nesting.
- `COM-R07` Comment reactions are stored per emoji codepoint with a list of user ids; reacting adds the user and reacting again removes them, dropping empty reactions.
- `COM-R08` Reaction codepoints are sanitized text and a reaction toggled by a user who never reacted adds them to the codepoint's user list.

**Stories:**
- `COM-UC01` [P1] Member comments on a card and replies to a comment (COM-R01, COM-R02, COM-R06)
  - Given a member with comment permission, when they post a comment on a card, then it is stored with boardId matching the card's board
  - Given an existing comment, when a member replies to a reply, then parentId resolves to the top-level comment
  - Given a read-only member, when they try to comment, then it is refused
- `COM-UC02` [P1] Author edits their comment; admin edits another's (COM-R03, COM-R04)
  - Given a comment, when its author edits the text, then the update is allowed
  - Given another member's comment and unrestricted editing, when a board admin edits it, then it is allowed
  - Given the board restricts comment editing, when an admin edits another's comment, then it is refused
  - Given a non-author non-admin member, when they try to delete the comment, then it is refused
- `COM-UC03` [P2] Member reacts to a comment with an emoji (COM-R07, COM-R08)
  - Given a comment without reactions, when a user reacts with an emoji, then a reaction entry is created containing their user id
  - Given the user already reacted, when they react again, then their id is removed and an emptied reaction entry is dropped
- `COM-UC04` [P2] Assigned-only member comments on their card (COM-R05)
  - Given an assigned-only member, when they comment on a card assigned to them, then it is allowed
  - Given the same member, when they comment on a card not assigned to them, then it is refused and recorded as a security event

## Non-functional
- `NF01` Child documents denormalize boardId (and cardId where applicable) so board-scoped publications serve them with a single reactive cursor.
- `NF02` Ordering uses fractional sort values; a move writes the midpoint between neighbors instead of renumbering siblings.
- `NF03` Client writes pass through collection allow/deny rules and privileged operations go through methods that re-check membership server-side.
- `NF04` Board permission (private, instance, public) is evaluated on every read path, including unauthenticated and link-preview responses.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream wekan/wekan at commit d903f34b8f7a5b4b23379b111db0f388c04cd05b on the main branch.
- `A02` Coverage targets the collection models, DDP allow/deny rules and Meteor methods for boards, lists, cards, swimlanes, checklists and comments; REST compatibility endpoints and integrations are out of scope.
- `A03` Meteor-specific DDP reactivity, publications and method latency compensation are noted as transport details rather than business rules.

## Constraints
- **team**: na: upstream open-source project maintained by the Wekan community
- **deadline**: na: rolling upstream releases on main; no project deadline
- **budget_monthly**: na: open-source project without a project budget
- **infra_allowed**: ['self-hosted Node.js runtime via Meteor', 'MongoDB 7 or a FerretDB-backed Mongo-compatible store', 'Docker deployment']

## Technical plan
- **runtime**: Meteor (Node.js) application; DDP over websocket plus HTTP endpoints
- **database**: MongoDB 7 via Meteor collection API, or a FerretDB Mongo-compatible store
- **client**: React frontend; direct collection writes guarded by allow/deny rules
- **ordering**: fractional sort values on lists, cards, swimlanes and checklist items
- **permissions**: per-board member flags (isAdmin, isWorker, isCommentOnly, isNoComments, isReadOnly, assigned-only) re-checked server-side
- **deployment**: Docker image or meteor build; optional Sandstorm packaging
- `D01` Denormalize boardId (and cardId where applicable) onto every child document
  - because: NF01: board-scoped publications must serve children with a single reactive cursor without joining back to the board
  - rejected: Normalized per-collection queries resolved through the board on every read
  - accepted_loss: Denormalized fields must be maintained on every cross-board move (CHK-R08, COM-R02)
  - revisit_when: Cross-board moves make denormalized stamps drift
- `D02` Order siblings with fractional sort values instead of integer positions
  - because: NF02: a move writes the midpoint between neighbors instead of renumbering every sibling
  - rejected: Integer positions plus a reorder pass on each insert
  - accepted_loss: Sort values degrade in precision over many edits and may need periodic rebalance
  - revisit_when: Float precision issues appear in production boards
- `D03` Dual write path: client collection writes pass allow/deny rules while privileged operations go through Meteor methods that re-check membership
  - because: NF03: cheap client writes stay reactive while sensitive operations get authoritative server checks
  - rejected: Methods-only API with no direct collection writes
  - accepted_loss: Two enforcement layers must stay consistent
  - revisit_when: The allow/deny layer is removed upstream
- `D04` Board permission (private, instance, public) is evaluated on every read path including unauthenticated and link-preview responses
  - because: NF04: a board's visibility must hold even where no session exists
  - rejected: Checking permission only on writes and member reads
  - accepted_loss: Every publication and method must carry the permission check
  - revisit_when: A centralized authorization layer replaces per-path checks

## Data model
- **Board**: id: string, title: string, slug: string, type: enum, archived: boolean, archivedAt: timestamp, permission: enum, members: list, labels: list, sort: float, stars: integer, orgs: list, teams: list, domains: list, subtasksDefaultBoardId: string, allowsInstanceEditing: boolean, wipLimitGroups: list, personWipLimit: integer
  - boardId -> List (one-to-many)
  - boardId -> Card (one-to-many)
  - boardId -> Swimlane (one-to-many)
  - members -> BoardMember (one-to-many)
  - labels -> Label (one-to-many)
- **BoardMember**: userId: string, isActive: boolean, isAdmin: boolean, isWorker: boolean, isCommentOnly: boolean, isNoComments: boolean, isNormalAssignedOnly: boolean, isCommentAssignedOnly: boolean, isReadOnly: boolean, isReadAssignedOnly: boolean, role: string, grantedBy: string
  - members -> Board (many-to-one)
- **Label**: _id: string, name: string, color: string, sharedLabelId: string, dueAt: timestamp
  - labels -> Board (many-to-one)
- **Card**: id: string, boardId: string, listId: string, swimlaneId: string, title: string, description: string, sort: float, archived: boolean, archivedAt: timestamp, deletedAt: timestamp, parentId: string, parentIds: list, assignees: list, labelIds: list, members: list, dueAt: timestamp, startAt: timestamp, dueComplete: boolean, spentTime: integer, estimatedHours: float, vote: Vote, customFields: json, type: string, linkedId: string, recurrenceInterval: string
  - boardId -> Board (many-to-one)
  - listId -> List (many-to-one)
  - swimlaneId -> Swimlane (many-to-one)
  - parentId -> Card (many-to-one)
  - vote -> Vote (one-to-one)
  - cardId -> Checklist (one-to-many)
  - cardId -> CardComment (one-to-many)
- **Vote**: positive: list, negative: list, allowNonBoardMembers: boolean, end: timestamp
  - vote -> Card (one-to-one)
- **Checklist**: id: string, cardId: string, boardId: string, title: string, sort: float, dueAt: timestamp, resetInterval: enum, lastResetAt: timestamp, isFinished: boolean
  - cardId -> Card (many-to-one)
  - checklistId -> ChecklistItem (one-to-many)
- **ChecklistItem**: id: string, checklistId: string, cardId: string, boardId: string, title: string, isFinished: boolean, dueAt: timestamp, assigneeId: string, linkedCardId: string, sort: float
  - checklistId -> Checklist (many-to-one)
  - cardId -> Card (many-to-one)
- **CardComment**: id: string, boardId: string, cardId: string, userId: string, text: string, parentId: string, createdAt: timestamp, modifiedAt: timestamp
  - cardId -> Card (many-to-one)
  - parentId -> CardComment (many-to-one)
  - cardCommentId -> CardCommentReaction (one-to-many)
- **CardCommentReaction**: cardCommentId: string, cardId: string, boardId: string, reactions: json
  - cardCommentId -> CardComment (many-to-one)
- **List**: id: string, boardId: string, title: string, sort: float, archived: boolean, archivedAt: timestamp, collapsed: boolean, swimlaneId: string, wipLimit: WipLimit, entryRequirements: list, cardsUseListColor: boolean
  - boardId -> Board (many-to-one)
  - swimlaneId -> Swimlane (many-to-one)
  - wipLimit -> WipLimit (one-to-one)
  - listId -> Card (one-to-many)
- **WipLimit**: value: integer, enabled: boolean, soft: boolean
- **WipLimitGroup**: id: string, name: string, listIds: list, limit: integer, enabled: boolean
  - listIds -> List (many-to-many)
- **Swimlane**: id: string, boardId: string, title: string, sort: float, color: string, archived: boolean, archivedAt: timestamp, createdAt: timestamp, modifiedAt: timestamp
  - boardId -> Board (many-to-one)
  - swimlaneId -> List (one-to-many)
  - swimlaneId -> Card (one-to-many)

## Contracts
- Contract `board-publication` [event] boards -> wekan-client (BRD-R01, BRD-R11)
  - idempotency: Reactive publications re-serve current state on resubscribe; no event ordering guarantee (NF01)
  - on_failure: na: DDP publications have no failure channel; clients reconnect and re-subscribe
- Contract `board-methods` [http] boards -> wekan-client (BRD-R02, BRD-R04, BRD-R05, BRD-R07, BRD-R08)
  - idempotency: Membership and permission methods re-check server-side; repeated calls converge to the same member state (BRD-R05)
- Contract `card-publication` [event] cards -> checklists -> comments -> wekan-client (CRD-R01, CRD-R11, CHK-R10)
  - idempotency: Card-scoped publications serve denormalized children with one cursor; resubscribe replays current state (NF01)
  - on_failure: na: DDP publications have no failure channel; clients reconnect and re-subscribe
- Contract `card-methods` [http] cards -> wekan-client (CRD-R02, CRD-R04, CRD-R05, CRD-R09, CRD-R13)
  - idempotency: Vote toggles are self-inverse; copy and move remap references deterministically (CRD-R04, CRD-R09)
- Contract `list-methods` [http] lists -> wekan-client (LST-R02, LST-R03, LST-R04, LST-R06, LST-R08, LST-R09)
  - idempotency: WIP limit application is idempotent per card count; fractional sort writes converge (LST-R04, LST-R08)
- Contract `checklist-reset-job` [job] checklists -> wekan-server (CHK-R05)
  - idempotency: Reset is keyed by lastResetAt; re-running before the next interval is a no-op (CHK-R05)
  - on_failure: A failed reset leaves lastResetAt unchanged and retries on the next scheduled run
- Contract `comments-publication` [event] comments -> wekan-client (COM-R01, COM-R06, COM-R07)
  - idempotency: Comment and reaction lists are re-served whole on resubscribe; reactions toggle symmetrically (COM-R07)
  - on_failure: na: DDP publications have no failure channel; clients reconnect and re-subscribe
- Contract `swimlane-methods` [http] swimlanes -> wekan-client (SWM-R02, SWM-R03, SWM-R07, SWM-R08)
  - idempotency: Swimlane move and repair are admin-gated and converge list bindings to the repaired state (SWM-R02, SWM-R08)

---
Gate status: OK
