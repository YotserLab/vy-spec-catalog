# Spec (generated; do not edit)

**Local-first envelope budgeting app where users track accounts and transactions in a personal budget file that syncs CRDT-based across devices via an optional self-hostable sync server.**  (size L)

**Users:** owner: Budget file owner who manages accounts, budgets, transactions, rules and sharing; shared_user: User granted access to another user's budget file who can sync and edit within it; api_client: Programmatic client authenticating with a budget-scoped API key for sync and file endpoints

**Scope:** account lifecycle, balances, closing/reopening, off-budget flag and bank-sync linkage metadata; envelope and tracking budgets: category groups/categories, monthly budgeted amounts, carryover, buffering, goals, deletion transfers; transaction batch updates, splits, mirrored transfers, ordering and merge; import and bank-sync reconciliation matching by imported id and fuzzy criteria; transaction rules engine with ranked stages, conditions/actions and schedule linkage; CRDT sync protocol and sync-server file registry, encryption metadata, sharing and access control

**Out of scope:** desktop/web UI behavior, themes and i18n presentation; reports, charts, dashboard widgets and spreadsheet formulas beyond budget cells; schedules CRUD and bank-sync provider polling internals beyond linkage metadata; payee merge workflows, tags, notes and filters administration; user authentication internals on the sync server beyond file access rules; sync-server OpenID provider configuration and admin tooling

## accounts (ACC) - Budget-file accounts with balances derived from transactions, closing semantics, off-budget flag and bank-sync linkage.
- **Account**: id, name, offbudget, closed, sort_order, last_reconciled, account_group_id, bank, bank_id, bank_name, mask, official_name, balance_current, balance_available, balance_limit, account_sync_source, last_sync, bank_sync_status
- **AccountGroup**: id, name, hidden, sort_order
- States Account: open -> closed | deleted; closed -> open via reopen
- `ACC-R01` Account creation accepts name, optional opening balance, offBudget and closed flags; a nonzero balance inserts a cleared starting-balance transaction dated today.
- `ACC-R02` On-budget accounts with an opening balance also assign the starting-balance payee category; off-budget accounts leave the category empty.
- `ACC-R03` Every created or bank-linked account gets a dedicated transfer payee keyed by the account id so transfers resolve deterministically.
- `ACC-R04` Account balance is the sum of non-parent, non-tombstoned transaction amounts for the account, optionally cut off at a date; empty result is zero.
- `ACC-R05` Updateable account properties are limited to name, last reconciled date and account group; other fields are not writable through update.
- `ACC-R06` Closing an account first unlinks any bank-sync linkage because unlinking mutates the remote provider and is not undoable.
- `ACC-R07` Closing an account with zero transactions deletes it outright; closing a nonempty account without forced flag requires a different transfer account when balance is nonzero.
- `ACC-R08` A graceful close with nonzero balance posts a 'Closing account' transfer transaction for the negated balance to the chosen account, with optional category and today's date.
- `ACC-R09` Forced close deletes every transaction in the account, clears payee and transfer links on counterpart transactions, then deletes the account and its transfer payee.
- `ACC-R10` Closing to the same account being closed is rejected; a missing counterpart transfer payee aborts the close with an error.
- `ACC-R11` Reopening clears the closed flag; moving an account reorders it relative to a target id and optionally assigns an account group.
- `ACC-R12` Transactions on off-budget accounts and parent split transactions must never carry a category; the category is cleared on insert or update.
- `ACC-R13` Bank-linked accounts store provider identity fields (bank, mask, official name, sync source, remote account id) and honor starting date/balance when linked or upgraded.

**Stories:**
- `ACC-UC01` [P1] Owner creates an on-budget account with an opening balance (ACC-R01, ACC-R02, ACC-R03)
  - Given a name and nonzero balance, when the account is created, then a cleared starting-balance transaction with the starting-balance category is inserted
  - Given offBudget true, when the account is created with balance, then the starting transaction has no category
- `ACC-UC02` [P1] Owner closes an account holding a balance (ACC-R06, ACC-R07, ACC-R08, ACC-R10)
  - Given a nonzero balance and no transfer account, when close runs, then it fails asking for a transfer account
  - Given a valid transfer account, when close runs, then the account is marked closed and a negated-balance transfer transaction is posted
- `ACC-UC03` [P2] Owner reads account balances (ACC-R04)
  - Given transactions across dates, when balance is requested with a cutoff, then only non-parent live transactions on or before the cutoff are summed
- `ACC-UC04` [P2] Owner links a bank-synced account (ACC-R03, ACC-R13)
  - Given provider account data, when linking runs, then provider identity fields and a transfer payee are stored and an initial sync is triggered

## budgets (BUD) - Envelope and tracking monthly budgets over category groups, per-category budgeted amounts, carryover, buffering and deletion transfers.
- **CategoryGroup**: id, name, is_income, hidden, sort_order
- **Category**: id, name, cat_group, is_income, hidden, sort_order
- **BudgetAmount**: month, category, amount, goal, long_goal, carryover
- **BudgetMonthState**: month, buffered
- States CategoryGroup: active -> hidden | tombstoned(deleted); hidden -> active
- States Category: active -> hidden | tombstoned(deleted); hidden -> active
- `BUD-R01` Category groups and categories each carry is_income and hidden flags; categories must reference an existing non-tombstoned group on create or move.
- `BUD-R02` Category names are trimmed before save and uniqueness violations surface as a readable duplicate-name error.
- `BUD-R03` Deleting an expense category requires a transfer target when live transactions reference it or any created month has a nonzero budgeted amount; the transfer moves budgeted amounts and remaps transactions before deletion.
- `BUD-R04` Category and category-group deletion reject transfer targets that do not exist or cross the income/expense boundary.
- `BUD-R05` Deleting a category group transfers every member category's budgeted amounts to the target category when one is provided.
- `BUD-R06` Envelope leftover per category per month equals budgeted plus spent plus previous leftover when carryover is on, otherwise previous positive leftover only.
- `BUD-R07` Available funds equal total income plus previous month's to-budget plus buffered; to-budget equals available funds plus last-month overspent plus negated total budgeted minus selected buffered.
- `BUD-R08` Last-month overspent sums only negative previous leftovers of categories whose carryover is off.
- `BUD-R09` Buffered amounts only move in the positive direction: a change is clamped between minus current buffered and max(to-budget, 0); a nonzero manual buffer overrides the auto-computed buffer.
- `BUD-R10` Budget type preference selects the storage table: envelope uses zero_budgets, tracking uses reflect_budgets; tracking mode skips income categories in copy operations.
- `BUD-R11` Setting a category budget for a month upserts the (month, category) row keyed by month-and-category id.
- `BUD-R12` Copying the previous month's budget skips income categories in envelope mode and skips hidden categories and groups.
- `BUD-R13` Average-based budget actions (3, 6, 12 or N months) compute the category's average spending over its activity months and write it as the new budgeted amount.
- `BUD-R14` Hidden categories and groups are excluded from default category listings; callers must explicitly request hidden items.
- `BUD-R15` A category move between groups or a group/category deletion updates spreadsheet cell dependencies so group totals stay consistent across all created months.

**Stories:**
- `BUD-UC01` [P1] Owner budgets an envelope month (BUD-R06, BUD-R07, BUD-R11)
  - Given a category with prior leftover and carryover on, when the month is computed, then leftover includes the full previous leftover
  - Given income and budgeted amounts, when to-budget is computed, then it equals available funds plus overspent plus negated budgeted minus buffered
- `BUD-UC02` [P1] Owner deletes a category that has transactions (BUD-R03, BUD-R04)
  - Given transactions reference the category and a transfer target in the same income class, when delete runs, then budget amounts move and transactions are remapped before deletion
  - Given no transfer target and nonzero usage, when delete runs, then it fails requiring a transfer
- `BUD-UC03` [P2] Owner copies last month's budget forward (BUD-R10, BUD-R12)
  - Given hidden and income categories, when copy runs in envelope mode, then only visible expense categories are copied
- `BUD-UC04` [P2] Owner buffers money for next month (BUD-R07, BUD-R09)
  - Given to-budget of 100 and buffered 0, when buffering 150 is requested, then buffered becomes 100 and the rest stays unallocated
  - Given manual buffer set, when auto buffer would differ, then the manual value wins

## transactions (TRX) - Transaction CRUD via batched diffs, split parents/children, mirrored transfers between accounts, ordering and merge.
- **Transaction**: id, account, payee, category, amount, date, notes, cleared, reconciled, imported_id, imported_payee, is_parent, is_child, parent_id, transfer_id, sort_order, schedule, raw_synced_data, starting_balance_flag
- **Payee**: id, name, transfer_acct
- States Transaction: live -> tombstoned(deleted); parent <-> child via parent_id
- `TRX-R01` All transaction mutations accept added, updated and deleted diffs in one batch that is applied inside a single message group.
- `TRX-R02` Off-budget account transactions and parent split transactions always have their category cleared on insert or update.
- `TRX-R03` Deleting a transaction expands the deletion to include all its split children.
- `TRX-R04` A transaction whose payee maps to another account's transfer payee spawns a mirrored transfer transaction in that account with negated amount, same date, cleared false and reciprocal transfer_id.
- `TRX-R05` Transfer counterparts are updated in place when the source changes account, payee, notes, amount or schedule, and deleted when the source is deleted; a counterpart that is itself a split child is unlinked instead of deleted.
- `TRX-R06` Transfers between two on-budget or two off-budget accounts clear the category on both sides; mixed on/off-budget transfers keep the category.
- `TRX-R07` Parent split transactions never create transfers; transfers for splits are handled through the child transactions.
- `TRX-R08` Moving a transaction validates that the supplied account matches the transaction's real account, then reorders it among its parent's siblings or top-level rows.
- `TRX-R09` Merging two transactions produces a parent holding the combined amount with the kept transaction's fields and children derived from both sides; the merged parent carries no category.
- `TRX-R10` Amounts are stored as integer cents; API-facing decimal amounts are converted on input and back on output.
- `TRX-R11` When a payee update orphans previously used payees, the client is notified with the orphaned and updated payee ids so merges can be suggested.
- `TRX-R12` Rules applied during batch update may attach _ruleErrors to returned transactions without blocking the write.
- `TRX-R13` Imported transactions added by reconciliation receive descending sort_order values spaced by a fixed increment so newest-first ordering is preserved.

**Stories:**
- `TRX-UC01` [P1] Owner records an expense transaction (TRX-R01, TRX-R10)
  - Given account, payee, category and amount, when transaction-add runs, then the transaction is inserted with integer-cents amount
- `TRX-UC02` [P1] Owner moves money between two accounts via transfer payee (TRX-R04, TRX-R05, TRX-R06)
  - Given a transaction with the target account's transfer payee, when it is added, then a mirrored negated transaction appears in the target account
  - Given the source is updated, when batch update runs, then the counterpart account, amount and notes are synced
  - Given both accounts are on-budget, when the transfer runs, then category is cleared on both sides
- `TRX-UC03` [P1] Owner splits a transaction across categories (TRX-R02, TRX-R03, TRX-R07)
  - Given a parent with children, when the parent is inserted, then its category is null and no transfer is created for it
  - Given the parent is deleted, when batch update runs, then all children are deleted too
- `TRX-UC04` [P2] Owner merges two duplicate transactions (TRX-R09)
  - Given keep and drop transactions, when merge runs, then a parent transaction holds the combined amount and both originals' children are preserved under it

## reconciliation (REC) - Import and bank-sync reconciliation that matches incoming transactions to existing rows by imported id then fuzzy criteria, and merges or inserts accordingly.
- **Transaction**: id, account, amount, date, payee, imported_id, imported_payee, category, notes, cleared, reconciled, is_parent, parent_id, raw_synced_data
- **ImportedTransaction**: amount, date, payee_name, notes, imported_id, cleared, raw, subtransactions
- States Transaction: unmatched -> matched(merged) | inserted(new); matched rows stay live or tombstoned
- `REC-R01` Bank-sync normalization derives cleared from the provider booked flag, requires date and payee name, converts amount to integer cents and stores the raw payload as JSON.
- `REC-R02` Imported transactions carry an imported_id from the provider; cleared rows without one fall back to an account-prefixed internal id.
- `REC-R03` Matching precedence is exact imported_id within the same account first, then fuzzy candidates within plus or minus 7 days with equal amount in the same account.
- `REC-R04` Fuzzy matching runs in two passes: first preferring candidates with the same payee, then taking the first still-unmatched candidate; candidates are ranked by date distance with rows lacking imported_id preferred on ties.
- `REC-R05` Strict id checking skips fuzzy candidates when both the incoming and existing transaction carry different imported_ids.
- `REC-R06` A matched transaction updates only fields that are empty on the existing row; existing payee, category and notes always win over imported values.
- `REC-R07` Already reconciled (locked) transactions are never modified by reconciliation; they appear as ignored in previews.
- `REC-R08` Cleared or date changes on a matched parent propagate to all its split children.
- `REC-R09` Unmatched transactions insert as new rows, or as split parents with children when subtransactions are supplied; cleared defaults to the reconciliation option, normally true.
- `REC-R10` Tombstoned transactions are excluded from matching unless the per-account reimport-deleted preference allows reimport, which defaults to true.
- `REC-R11` Preview mode returns added ids, updated ids and per-transaction preview entries without writing any changes.
- `REC-R12` New payees referenced only by actually used transactions are created during reconciliation; unused candidate payees are dropped.
- `REC-R13` Transactions flagged skipTransaction still consume their position in match ordering but are neither imported nor merged.

**Stories:**
- `REC-UC01` [P1] Owner imports a bank statement file (REC-R03, REC-R04, REC-R09)
  - Given a transaction with an imported_id matching an existing row, when reconcile runs, then the existing row is updated instead of duplicated
  - Given no id match but same amount within 7 days, when reconcile runs, then the nearest-date candidate is merged
  - Given no candidate, when reconcile runs, then a new transaction is inserted with cleared true
- `REC-UC02` [P1] Owner previews an import before committing (REC-R07, REC-R11)
  - Given isPreview true, when reconcile runs, then added/updated ids and preview details are returned and no rows change
  - Given a matched reconciled transaction, when preview runs, then it is reported as ignored
- `REC-UC03` [P2] Bank sync feeds transactions continuously (REC-R01, REC-R02, REC-R05, REC-R12)
  - Given provider payloads, when normalization runs, then cleared follows booked, amounts are integer cents and raw data is preserved
  - Given two rows with conflicting imported_ids, when strict checking applies, then fuzzy matching is skipped for that pair

## rules (RUL) - Transaction rules engine with ranked conditions/actions, stages, schedule linkage and auto-learned category rules.
- **Rule**: id, stage, conditions_op, conditions, actions, tombstone
- States Rule: active -> tombstoned(deleted); stage pre | normal | post
- `RUL-R01` A rule consists of conditions combined by conditionsOp (only 'and' or 'or' accepted) plus a list of actions.
- `RUL-R02` Applicable rules are found through indexers on imported_payee (first character) and payee, then merged and ranked deterministically.
- `RUL-R03` Ranking orders rules by stage (pre, then normal, then post) and within a stage by an operator-specificity score; equal scores break ties by rule id.
- `RUL-R04` Every matching rule's actions are applied in sequence to the transaction, so later rules observe changes made by earlier ones.
- `RUL-R05` When a transaction carries a schedule, its own schedule rule bypasses condition checks while rules linked to other schedules are skipped; unscheduled rules still run normally.
- `RUL-R06` Rules belonging to completed schedules never apply to new transactions.
- `RUL-R07` Missing nullable fields are normalized to null for condition evaluation and removed again from the result so output shape matches input.
- `RUL-R08` A 'category is nothing' condition is expanded to also require the transaction is not a transfer and not a parent; 'is not nothing' still excludes parents.
- `RUL-R09` Running-balance actions compute the account balance lazily, at most once, and only when a matched rule actually references balance.
- `RUL-R10` Category edits on transactions can auto-create or update rules so future matching payees learn the same category.
- `RUL-R11` Rule conditions and actions referencing ids are remapped through id mappings when payees, categories, accounts or rules are merged or deleted.
- `RUL-R12` Rule execution failures surface as _ruleErrors attached to the transaction result rather than aborting the batch.

**Stories:**
- `RUL-UC01` [P1] Owner creates a rule that categorizes a payee (RUL-R01, RUL-R04)
  - Given a rule matching payee X setting category Y, when a new transaction with payee X arrives, then its category becomes Y
  - Given two matching rules, when both apply, then actions run in ranked order and the later rule sees earlier changes
- `RUL-UC02` [P2] Scheduled transaction runs its dedicated rule (RUL-R05, RUL-R06)
  - Given a transaction linked to a schedule, when rules run, then the schedule's own rule executes unconditionally and other schedule rules are skipped
  - Given a completed schedule, when a matching transaction arrives, then its rule does not fire
- `RUL-UC03` [P2] Owner merges payees and rules follow (RUL-R11)
  - Given rules referencing the merged payee id, when the merge completes, then rule conditions and actions point at the surviving id

## sync (SYN) - CRDT-based multi-device sync of budget files plus sync-server file registry, encryption-key metadata, sharing and access control.
- **BudgetFile**: id, name, group_id, owner, deleted, sync_version, encrypt_meta, encrypt_key_id, encrypt_salt, encrypt_test
- **FileAccess**: file_id, user_id
- **SyncMessage**: timestamp, is_encrypted, content
- States BudgetFile: active -> deleted(soft); group_id reassigned on sync reset
- `SYN-R01` Local mutations emit CRDT sync messages batched per sync group; each message carries a hybrid-logical timestamp.
- `SYN-R02` A sync request sends pending messages plus a 'since' timestamp; the server replies with a merkle trie and stored messages newer than 'since'.
- `SYN-R03` The server stores messages per group deduplicated by timestamp and maintains a pruned merkle trie for divergence detection.
- `SYN-R04` Messages with unparseable timestamps or timestamps more than 5 minutes in the future are rejected and roll back the whole batch.
- `SYN-R05` Budget files belong to an owner and may grant access to other users; the owner or a server admin manages the file while grantees can sync and download it.
- `SYN-R06` Uploading a new file atomically writes the payload and registers name, group id, sync format version and encryption metadata.
- `SYN-R07` Re-uploading without a group id (sync reset) generates a fresh group id, orphaning the previous sync history.
- `SYN-R08` Deleting a file is a soft delete that also revokes budget-scoped API keys and resets stored secrets for that file.
- `SYN-R09` Encryption key material (key id, salt, test content) is stored per file server-side and only the file owner may create or replace it.
- `SYN-R10` File download validates the resolved path stays inside the user-files directory and requires file access.
- `SYN-R11` Sync modes enabled, offline, disabled and import control whether local changes produce sync messages; leaving enabled mode clears the active sync group.
- `SYN-R12` Repair rebuilds the local merkle hash and reset clears local sync state; message count is exposed for diagnostics.
- `SYN-R13` Sync requests without a 'since' timestamp are rejected, and uploads whose fileId differs only by case from an existing file are refused.

**Stories:**
- `SYN-UC01` [P1] Owner syncs a budget across two devices (SYN-R01, SYN-R02, SYN-R03)
  - Given pending local messages, when sync runs, then the server stores them deduplicated by timestamp and returns newer remote messages plus the trie
  - Given identical timestamps from two devices, when messages arrive, then only the first insert counts
- `SYN-UC02` [P1] Owner uploads a budget file to the sync server (SYN-R05, SYN-R06, SYN-R10)
  - Given a new file upload, when it completes, then the file is registered with owner, fresh group id and returned to the owner only with access rights
  - Given a non-owner without grant, when download is attempted, then it is rejected with file-access-not-allowed
- `SYN-UC03` [P2] Shared user syncs a file granted by the owner (SYN-R05, SYN-R09)
  - Given a file access grant, when the shared user syncs or downloads, then it succeeds; when creating encryption keys, then it is rejected
- `SYN-UC04` [P2] Owner deletes a synced file (SYN-R08)
  - Given file ownership, when delete runs, then the file is marked deleted, budget API keys are revoked and secrets reset

## Non-functional
- `NF01` Monetary amounts are stored and computed as integer cents; API decimal amounts convert on the boundary.
- `NF02` Mutations that touch several entities apply inside one message group so sync stays consistent.
- `NF03` Budget-file data is scoped per file; sync-server access is enforced per file owner and explicit grants.
- `NF04` Sync is eventually consistent via CRDT messages deduplicated by hybrid-logical timestamp.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 44146e8124454362f589a9dcb8d03440f7bb8e30 on the default branch; coverage is partial.
- `A02` The budget file is the tenant boundary; users interact only through files they own or that are shared with them.
- `A03` Bank-sync provider credentials and polling loops are treated as integrations metadata, not modeled in detail.

## Constraints
- **team**: Actual Budget upstream community
- **deadline**: na: community project without a delivery deadline
- **budget_monthly**: na: local-first project; sync server is optional self-hosting
- **requires_postgres**: False
- **requires_redis**: False
- **infra_allowed**: ['local desktop/web client with embedded SQLite budget file', 'optional self-hosted Express sync server with better-sqlite3', 'CRDT message sync over HTTPS', 'Docker Compose for sync server']
- **infra_forbidden**: ['mandatory cloud-hosted backend', 'multi-tenant shared database', 'centralized relational schema as source of truth']

## Technical plan
- **budget_engine**: TypeScript loot-core running over an embedded SQLite budget file (better-sqlite3) inside Electron/web clients
- **crdt**: packages/crdt CRDT message layer with hybrid-logical timestamps and protobuf sync messages
- **sync_server**: Express 5 + better-sqlite3 self-hostable sync server owning file registry, encryption metadata and sharing
- **api**: budget-file REST API authenticated by file-scoped API keys
- **clients**: desktop (Electron), web and mobile clients applying CRDT messages locally
- `D01` Sync budget files with CRDT messages deduplicated by hybrid-logical timestamps instead of a central relational store
  - because: NF04: the app is local-first; CRDT sync lets offline clients merge changes without a server-side transaction log
  - rejected: central PostgreSQL database as the source of truth with client polling
  - accepted_loss: conflict resolution is automatic but field-level semantics live in the message layer
  - revisit_when: multi-user contention on the same file becomes common enough to need operational transforms
- `D02` Treat the budget file as the tenant boundary; sync-server access is enforced per file owner and explicit grants
  - because: NF03: there is no global user tenancy; each .zip budget file owns its data and access list
  - rejected: single shared database with row-level tenancy
  - accepted_loss: cross-file queries and admin tooling are impossible by design
  - revisit_when: a hosted multi-file management layer is introduced
- `D03` Store and compute all money as integer cents, converting decimals only at API boundaries
  - because: NF01 avoids float drift in balances, splits and budget amounts
  - rejected: float dollars end to end
  - accepted_loss: every boundary must remember to convert units
  - revisit_when: a currency without two decimals is supported
- `D04` Apply multi-entity mutations inside one CRDT message group so sync stays consistent
  - because: NF02: transaction splits, mirrored transfers and category moves must arrive atomically on remote clients
  - rejected: one message per row mutation
  - accepted_loss: message groups are larger and message application is all-or-nothing per group
  - revisit_when: group sizes exceed practical message limits

## Data model
- **Account**: id, name, offbudget, closed, sort_order, last_reconciled, account_group_id, bank, bank_id, bank_name, mask, official_name, balance_current, balance_available, balance_limit, account_sync_source, last_sync, bank_sync_status
  - account_group_id -> AccountGroup (many-to-one)
- **AccountGroup**: id, name, hidden, sort_order
- **CategoryGroup**: id, name, is_income, hidden, sort_order
- **Category**: id, name, cat_group, is_income, hidden, sort_order
  - cat_group -> CategoryGroup (many-to-one)
- **BudgetAmount**: month, category, amount, goal, long_goal, carryover
  - category -> Category (many-to-one)
- **BudgetMonthState**: month, buffered
- **Transaction**: id, account, payee, category, amount, date, notes, cleared, reconciled, imported_id, imported_payee, is_parent, is_child, parent_id, transfer_id, sort_order, schedule, raw_synced_data, starting_balance_flag
  - account -> Account (many-to-one)
  - payee -> Payee (many-to-one)
  - category -> Category (many-to-one)
  - parent_id -> Transaction (many-to-one)
  - transfer_id -> Transaction (many-to-one)
- **Payee**: id, name, transfer_acct
- **ImportedTransaction**: amount, date, payee_name, notes, imported_id, cleared, raw, subtransactions
- **Rule**: id, stage, conditions_op, conditions, actions, tombstone
- **BudgetFile**: id, name, group_id, owner, deleted, sync_version, encrypt_meta, encrypt_key_id, encrypt_salt, encrypt_test
- **FileAccess**: file_id, user_id
  - file_id -> BudgetFile (many-to-one)
- **SyncMessage**: timestamp, is_encrypted, content

## Contracts
- Contract `crdt_sync_push` [http] sync -> accounts -> budgets -> transactions -> reconciliation -> rules (SYN-R01, SYN-R02, SYN-R03, SYN-R04, SYN-R05, SYN-R06, SYN-R07, SYN-R08)
- Contract `crdt_message_stream` [event] sync -> sync (SYN-R09, SYN-R10, SYN-R11, SYN-R12, SYN-R13)
  - idempotency: messages deduplicated by hybrid-logical timestamp; replays are no-ops
  - on_failure: failed message groups are retried by the client; server rejects invalid payloads without touching state
- Contract `import_reconcile` [http] reconciliation -> transactions -> rules (REC-R01, REC-R02, REC-R03, REC-R04, REC-R05, REC-R06, REC-R07, REC-R08, TRX-R05, RUL-R01)
- Contract `rules_engine_apply` [job] transactions -> rules -> reconciliation (RUL-R01, RUL-R02, RUL-R03, RUL-R04, RUL-R05, RUL-R06, RUL-R07, RUL-R08, TRX-R07, TRX-R08)
  - on_failure: a failing rule leaves the transaction unchanged and surfaces the error to the user
- Contract `bank_sync_link` [http] accounts -> reconciliation -> transactions (ACC-R09, ACC-R10, ACC-R11, ACC-R12, REC-R09, REC-R10, REC-R11, REC-R12, REC-R13)

---
Gate status: OK
