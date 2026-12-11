# Spec (generated; do not edit)

**Double-entry bookkeeping in plain text: users declare accounts, commodities and transactions in ledger files that are parsed, booked and validated.**  (size M)

**Users:** author: Person who writes and edits ledger text files by hand or via import tools; api_user: Program embedding Beancount through its Python API, plugins or scripts

**Scope:** ledger text directives: open, close, balance, pad, price, document, note, event, custom and plugin; account and commodity declaration rules, file inclusion and option directives; transaction postings, balancing, cost/price/lot annotations and balance assertions; lot booking methods, inventory matching and per-account inventory derivation; plugin pipeline, built-in validation checks and error reporting

**Out of scope:** BeanQL query language and reporting modules shipped in separate packages; frontend web applications, spreadsheets importers and third-party plugins; price or quote fetching from external services; prices are declared in-file; encrypted file helpers, directory utilities and development internals

## ledger (LDG) - Ledger text syntax and directives that declare accounts, commodities, balances, prices and metadata.
- **Account**: name, account_type, currencies, booking, open_date, close_date
- **Commodity**: symbol, quote, meta
- **Directive**: kind, date, meta, payload
- States Account: opened -> closed
- `LDG-R01` Account names are colon-separated components whose root is one of the configured account types (Assets, Liabilities, Equity, Income, Expenses by default).
- `LDG-R02` An account becomes usable through an Open directive carrying a date, a currency and optional currency constraints; each account may be opened at most once.
- `LDG-R03` A Close directive ends an account with a date strictly after its Open date, and each account may be closed at most once.
- `LDG-R04` After an account is closed, only Balance, Document and Note directives may still reference it.
- `LDG-R05` A Commodity directive declares a currency or unit with a symbol and quote flag; declaring the same commodity twice is an error.
- `LDG-R06` A Balance directive asserts that the computed account balance equals a given amount at a date, with an optional per-directive tolerance.
- `LDG-R07` A Pad directive declares automatic balancing padding for an account over a date range used to satisfy balance assertions.
- `LDG-R08` A Price directive records the unit price of one commodity denominated in another at a date; duplicate price declarations are errors.
- `LDG-R09` A Document directive attaches a file path to an account, and after resolution the path must be absolute.
- `LDG-R10` A Note directive attaches free text to an account at a date without affecting balances.
- `LDG-R11` Event and Custom directives carry names, descriptions or key-value pairs and have no effect on balances or accounts.
- `LDG-R12` An include directive pulls directives from another file, and relative include paths resolve against the including file's directory.
- `LDG-R13` A plugin directive registers a Python module whose exported plugin functions transform the entry stream during load.
- `LDG-R14` Every directive carries filename and line metadata, and syntax errors are collected per line with position instead of aborting the parse.
- `LDG-R15` Option directives set ledger-wide options such as title, account types and tolerances consumed by the parser and plugins.

**Stories:**
- `LDG-UC01` [P1] Author declares accounts and commodities and opens them for posting (LDG-R01, LDG-R02, LDG-R05)
  - Given a new account under a valid root type, when the author writes an Open directive with date and currency, then the account becomes usable
  - Given an account name with an unknown root type, when the file is parsed, then an error is reported
- `LDG-UC02` [P1] Author closes an account and keeps using allowed directives on it (LDG-R03, LDG-R04)
  - Given an opened account, when a Close directive with a later date is parsed, then the account becomes closed
  - Given a closed account, when a Transaction references it, then an error is reported, but a Note still succeeds
- `LDG-UC03` [P2] Author splits a ledger across multiple included files (LDG-R12, LDG-R14)
  - Given a main file with a relative include, when it is loaded, then directives from the included file appear with their own filename metadata
- `LDG-UC04` [P2] Author registers a plugin and sets ledger options (LDG-R13, LDG-R15)
  - Given a plugin directive naming a module, when the file loads in default mode, then the module's plugin functions run over the entries

## transactions (TXN) - Transactions and postings, amount inference, cost and price annotations, and balance assertion checks.
- **Transaction**: date, flag, payee, narration, tags, links, postings
- **Posting**: account, units, cost, price, lot, flag
- `TXN-R01` A transaction must contain at least two postings.
- `TXN-R02` The sum of posting amounts per currency must equal zero within the inferred per-currency tolerance.
- `TXN-R03` At most one posting per transaction may omit its amount; the omitted amount is filled with the residual needed to balance.
- `TXN-R04` A posting may carry a cost annotation recording the acquisition cost used for lot booking and gain computation.
- `TXN-R05` A posting may carry a unit price or total price annotation denominated in another commodity.
- `TXN-R06` A posting may carry a lot specifier by date or label restricting which existing lot the posting reduces.
- `TXN-R07` The balance tolerance per currency is inferred from the smallest fractional digit used, scaled by a configurable multiplier.
- `TXN-R08` Every posting must reference an account that was opened and is not invalidly closed at posting time.
- `TXN-R09` When an account declares currency constraints at open time, postings may only use those commodities.
- `TXN-R10` Balance directives are re-checked after all entries are processed, and mismatches are reported as errors with expected and actual amounts.
- `TXN-R11` A transaction narration may be empty but is never null; flags are single characters and tags and links are sets of strings.
- `TXN-R12` Balance assertions compare the total per commodity of the account inventory, independent of lot composition.

**Stories:**
- `TXN-UC01` [P1] Author records a balanced double-entry transaction (TXN-R01, TXN-R02, TXN-R08)
  - Given two postings whose amounts sum to zero per currency, when the transaction is loaded, then it is accepted
  - Given a transaction with a single posting, when it is parsed, then an error is reported
- `TXN-UC02` [P1] Author lets the system infer the missing posting amount (TXN-R02, TXN-R03, TXN-R07)
  - Given a transaction with one posting omitting its amount, when it is booked, then the residual amount is computed to balance
  - Given two postings omitting amounts, when it is booked, then an error is reported
- `TXN-UC03` [P2] Author annotates postings with cost, price and lot specifiers (TXN-R04, TXN-R05, TXN-R06)
  - Given a purchase at a stated cost, when booked, then the lot records that cost for later reduction
  - Given a sale referencing a lot by date, when booked, then only matching lots are eligible for reduction
- `TXN-UC04` [P2] Author asserts account balances and detects drift (TXN-R10, TXN-R12, TXN-R07)
  - Given a balance directive matching the computed inventory, when checked, then no error is produced
  - Given a balance directive off by more than tolerance, when checked, then an error reports expected versus actual

## booking (BKG) - Inventory lot booking - matching reductions to existing lots per account booking method.
- **Position**: account, commodity, units, cost, date, lot_label
- **Inventory**: account, commodity, positions
- `BKG-R01` Each account may declare a booking method at open time; accounts without one use the ledger default.
- `BKG-R02` When a posting reduces a commodity, matching lots are selected from the account's ante-inventory by the account's booking method.
- `BKG-R03` STRICT booking rejects ambiguous matches with an error unless the reduction exactly equals the sum of all candidate lots.
- `BKG-R04` STRICT_WITH_SIZE additionally selects a single ambiguous lot whose size exactly matches the reduction.
- `BKG-R05` FIFO selects the oldest matching lot, LIFO the newest, HIFO the highest-cost, and AVERAGE merges lots before and after matching.
- `BKG-R06` Booking method NONE disables lot matching and permits mixed-cost inventories for that account.
- `BKG-R07` A reduction larger than the available matched inventory produces a not-enough-lots error instead of silently creating negative lots.
- `BKG-R08` Reductions that leave an inventory with mixed positive and negative lots are rejected except under booking method NONE.
- `BKG-R09` A lot is identified by account, commodity, cost and optional date or label specifier on the reducing posting.
- `BKG-R10` Realized gain is computed when lots booked at one cost are reduced at a different effective price.
- `BKG-R11` Postings with a negative cost or zero units are rejected during booking.
- `BKG-R12` Inventory state may be seeded with initial balances so booking can run on top of an existing state.

**Stories:**
- `BKG-UC01` [P1] Author sells shares and the oldest lot is reduced under FIFO (BKG-R01, BKG-R02, BKG-R05)
  - Given two purchase lots in one account, when a partial sale is booked under FIFO, then the oldest lot's cost is used
  - Given an account with booking NONE, when the same sale is booked, then lots are not matched
- `BKG-UC02` [P1] Author hits ambiguous lots under strict booking (BKG-R03, BKG-R04)
  - Given two identical-cost lots and a partial reduction, when STRICT booking runs, then an ambiguous-match error is reported
  - Given the same setup under STRICT_WITH_SIZE and the reduction equals one lot, when booked, then that lot is selected
- `BKG-UC03` [P2] Author reduces more than the available inventory (BKG-R07, BKG-R08)
  - Given a sale larger than all matching lots, when booked, then a not-enough-lots error is reported
  - Given a reduction producing mixed-sign lots, when booked under STRICT, then an error is reported
- `BKG-UC04` [P3] Author computes realized gains on lot sales (BKG-R09, BKG-R10)
  - Given lots bought at different costs, when sold at a profit, then realized gain reflects the matched lot cost

## pipeline (PLG) - Load pipeline - parsing, plugin transformations, balance/pad synthesis and post-load validation.
- **Plugin**: module, config, entry_points
- **LoadError**: source, message, entry
- `PLG-R01` Loading a file parses it into directives, runs booking and plugins, then runs validation before serving entries.
- `PLG-R02` In default plugin mode, built-in pre plugins run before user plugins and post plugins run after them.
- `PLG-R03` A plugin is a Python module exposing functions listed in its plugins attribute; each receives entries, options and optional config and returns new entries plus errors.
- `PLG-R04` The plugin processing mode option selects default preset plugins or raw mode that skips them entirely.
- `PLG-R05` The --auto option enables an additional set of auto-generated convenience plugins.
- `PLG-R06` Pad and balance built-in plugins synthesize padding and flagged balance directives after user plugins run.
- `PLG-R07` Post-load validation always checks open/close integrity, active account references, currency constraints, duplicate balances and duplicate commodities.
- `PLG-R08` Transaction balance is re-validated after user plugins so plugins may fix unbalanced input but cannot leave residuals.
- `PLG-R09` User data problems surface as errors carrying filename and line metadata; the loader returns entries and errors rather than raising.
- `PLG-R10` Parsed files may be cached keyed by content hash and freshness, and the cache is bypassed or refreshed when options or inputs change.
- `PLG-R11` Extra validation functions may be appended by API consumers and run after the built-in validations.
- `PLG-R12` Renamed plugin modules produce warnings telling the user the new module name.

**Stories:**
- `PLG-UC01` [P1] Author loads a ledger file end to end (PLG-R01, PLG-R02, PLG-R07, PLG-R09)
  - Given a valid ledger file, when it is loaded in default mode, then entries are returned with any collected errors
  - Given a file with an unknown account reference, when loaded, then an error with filename and line is reported
- `PLG-UC02` [P1] api_user embeds a custom plugin that transforms entries (PLG-R03, PLG-R04, PLG-R08)
  - Given a plugin directive for a module, when loading in default mode, then the plugin runs between pre and post plugins
  - Given raw mode, when the same file loads, then preset plugins are skipped
- `PLG-UC03` [P2] Author relies on padding and balance checking plugins (PLG-R06, PLG-R08)
  - Given balance directives with gaps, when pad and balance plugins run, then padding transactions are synthesized and failing balances are flagged
- `PLG-UC04` [P3] api_user runs the file twice and benefits from caching (PLG-R10)
  - Given an unchanged file, when loaded again, then the cached parse is reused within the freshness threshold

## Non-functional
- `NF01` All amount arithmetic uses exact decimal arithmetic; no binary floating point is used for money values.
- `NF02` Loading returns an entry list plus an error list carrying filename and line metadata instead of raising on user data errors.
- `NF03` Entries are treated as immutable; plugins and validators produce new entry lists rather than mutating inputs.
- `NF04` Balance comparisons use per-currency inferred tolerances rather than exact equality.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit a8dfa67d85d93412a5873844789f7b619f9132e1 on master (version 3.2.3); coverage is partial.

## Constraints
- **team**: upstream community (beancount/beancount maintainers)
- **deadline**: na: library release cadence, no fixed delivery deadline
- **budget_monthly**: na: open-source project without hosted infrastructure budget
- **infra_allowed**: ['local filesystem', 'python library embedding', 'bean-check CLI']
- **infra_forbidden**: ['kubernetes', 'kafka', 'service-mesh', 'mongodb']

## Technical plan
- **language**: Python 3
- **packaging**: importable library plus bean-check CLI, built with meson
- **persistence**: none; plain-text ledger files are the source of truth
- **arithmetic**: decimal.Decimal for all amounts (NF01)
- **extensibility**: in-process Python plugin modules invoked by the loader pipeline
- `D01` Ledger state is plain-text directives parsed into immutable entries
  - because: files stay human-editable, diff-able and auditable
  - rejected: database or binary storage as source of truth
  - accepted_loss: no safe concurrent writers on the same file
  - revisit_when: multi-user or networked ledger editing is required
- `D02` Validation runs as a mandatory post-plugin pass that cannot be skipped
  - because: plugins may legitimately repair unbalanced input, so residuals are only knowable after plugins run (PLG-R08)
  - rejected: rejecting unbalanced transactions during parse
  - accepted_loss: balance errors surface late in the pipeline
  - revisit_when: plugins need transactional rollback semantics
- `D03` Balance tolerance is inferred per currency from the smallest fractional digit in use, scaled by a configurable multiplier
  - because: per-currency scale avoids binary floating point without a global epsilon (NF01, NF04)
  - rejected: a single fixed epsilon for all currencies
  - accepted_loss: tolerance depends on which amounts have been observed
  - revisit_when: a currency with an unusual or changing minor unit appears

## Data model
- **Account**: name: string colon-separated, account_type: enum, currencies: list, booking: enum, open_date: date, close_date: date
  - currencies -> Commodity (many-to-many)
  - account -> Posting (one-to-many)
  - account -> Position (one-to-many)
  - account -> Inventory (one-to-many)
- **Commodity**: symbol: string, quote: bool, meta: map
  - commodity -> Position (one-to-many)
  - commodity -> Inventory (one-to-many)
- **Directive**: kind: enum, date: date, meta: map, payload: any
- **Transaction**: date: date, flag: string, payee: string, narration: string, tags: list, links: list, postings: list
  - postings -> Posting (one-to-many)
- **Posting**: account: string, units: decimal, cost: annotation, price: annotation, lot: annotation, flag: string
  - account -> Account (many-to-one)
- **Position**: account: string, commodity: string, units: decimal, cost: decimal, date: date, lot_label: string
  - account -> Account (many-to-one)
  - commodity -> Commodity (many-to-one)
- **Inventory**: account: string, commodity: string, positions: list
  - account -> Account (many-to-one)
  - commodity -> Commodity (many-to-one)
  - positions -> Position (one-to-many)
- **Plugin**: module: string, config: map, entry_points: list
- **LoadError**: source: string, message: string, entry: ref
  - entry -> Directive (many-to-one)

## Contracts
- Contract `ledger_file_load` [job] ledger files -> pipeline (PLG-R01, LDG-R14)
  - idempotency: Same file and options yield the same entries and error list; results are cacheable by content hash (PLG-R10)
  - on_failure: Syntax and user-data problems are collected as LoadError records with filename and line metadata instead of aborting the load (LDG-R14, PLG-R09)
- Contract `plugin_transform` [job] python plugin modules -> pipeline (PLG-R02, PLG-R03, PLG-R08)
  - idempotency: Plugins return new entry lists; entries are immutable so reruns are deterministic (NF03)
  - on_failure: Plugin output is re-validated; residual imbalance after plugins is reported as an error rather than a crash (PLG-R08)
- Contract `load_result` [job] pipeline -> transactions -> booking (TXN-R02, BKG-R02, PLG-R07)
  - idempotency: Entries are immutable values; consumers can re-derive balances and inventories without side effects (NF03)
  - on_failure: na: synchronous in-process return of entries plus errors

---
Gate status: OK
