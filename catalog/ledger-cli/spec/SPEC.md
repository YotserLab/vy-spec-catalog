# Spec (generated; do not edit)

**Command-line double-entry accounting tool that reads plain-text journals and produces balance, register and audit reports with exact commodity-aware arithmetic.**  (size M)

**Users:** cli_user: Person or script invoking the ledger binary with journal files and report commands

**Scope:** plain-text journal parsing: dated transactions, postings, directives, comments and includes; double-entry finalization: balance enforcement, amount inference, costs, lots and virtual postings; commodity-aware amounts: precision, display formats, prices, conversion and valuation; report commands: balance, register, print, accounts, commodities, payees, tags, equity, prices, stats and alternate formats

**Out of scope:** database storage, multi-user access, authentication and network protocols; the optional Python bindings API surface beyond journal semantics; Emacs Lisp and XML output details beyond their command availability; market-data download mechanisms behind the nomarket directive

## journals (JNL) - Plain-text journal parsing - transactions, postings, directives, automated and periodic transactions, includes and metadata tags.
- **Journal**: files, accounts, commodities, payees, tags, xacts, auto_xacts, period_xacts, errors
- **Transaction**: date, aux_date, payee, state, postings, note, tags
- **Posting**: account, amount, cost, balance_assertion, state, note, tags, virtual_kind
- **Directive**: keyword, argument, scope
- **AutomatedTransaction**: predicate, template_postings, enabled
- **PeriodicTransaction**: period, template_postings
- States Posting: uncleared -> cleared | pending
- `JNL-R01` A journal is a plain-text file where a transaction starts with a date line carrying an optional auxiliary date and a payee, followed by indented posting lines.
- `JNL-R02` A posting line holds an optional status mark, an account name, an optional amount or value expression, an optional balance assignment/assertion and an optional note with metadata tags.
- `JNL-R03` Parenthesized accounts are virtual postings that need not balance; bracketed accounts are balanced virtual postings; angle-bracket accounts are deferred postings.
- `JNL-R04` Word directives declare or configure accounts, commodities, payees and tags, and attach sub-properties such as alias, default, note, format and nomarket.
- `JNL-R05` Scope directives apply account, tag, fixed, rate or year settings to subsequent entries until a matching end directive closes the scope.
- `JNL-R06` Include and import directives pull additional journal files into the parse in order; a line starting with '=' is an automated transaction, never a divider.
- `JNL-R07` A periodic transaction starts with '~' followed by a period interval and template postings; it is a template, not a finalized transaction.
- `JNL-R08` An automated transaction starts with '=' followed by a predicate expression and template postings whose amounts may be expressions evaluated against the matched posting.
- `JNL-R09` Directives can enable, disable or delete automated transactions by matching pattern, warning when no existing transaction matches.
- `JNL-R10` After a posting amount, '= AMOUNT' is a balance assertion verifying the running account balance, while '= AMOUNT' on a posting without amount is a balance assignment computing the needed amount.
- `JNL-R11` The year directive or apply year scope supplies the default year for dates written without one; dates are resolved in chronological journal order.
- `JNL-R12` Comments and notes carry metadata tags in :name: or (:name:) form, including value-carrying tags, and apply tag scopes attach tags to subsequent postings.
- `JNL-R13` Parse errors are collected with file and line context; any error aborts the run with an error count instead of producing partial reports.
- `JNL-R14` Single-character directives remain supported: A default bucket account, C conversion set, D default commodity, N nomarket, P price entry, Y year, o/O clock-out.

**Stories:**
- `JNL-UC01` [P1] User records a dated transaction with balanced postings (JNL-R01, JNL-R02, JNL-R03)
  - Given a date line and two indented postings, when the journal parses, then one transaction with two postings exists
  - Given a bracketed virtual posting, when the journal parses, then it is flagged as balanced virtual
- `JNL-UC02` [P1] User declares accounts, commodities and applies scoped settings (JNL-R04, JNL-R05, JNL-R12)
  - Given an apply account scope, when entries follow until end apply, then their settings inherit the scope
  - Given a note containing :tag:, when parsed, then the posting carries that metadata tag
- `JNL-UC03` [P2] User defines automated and periodic transactions (JNL-R06, JNL-R07, JNL-R08, JNL-R09)
  - Given a '~ Monthly' block, when parsed, then a periodic template is stored unfinalized
  - Given an '=' predicate block, when parsed, then an enabled automated transaction template is stored
- `JNL-UC04` [P2] User asserts running balances inline (JNL-R10)
  - Given a posting with amount and '= 100', when balance differs, then a balance error is raised
  - Given a posting without amount and '= 100', when parsed, then the posting amount is computed to reach 100

## transactions (TXN) - Double-entry finalization - balance enforcement per posting group, amount inference, costs, lots, gains and generated postings.
- **Transaction**: date, payee, state, postings, note
- **Posting**: account, amount, cost, state, flags, lot_annotations, note
- **Lot**: commodity, quantity, date, price, note
- **BalanceGroup**: kind, commodity_totals, null_posting
- States Posting: uncleared -> cleared | pending
- `TXN-R01` Every transaction must balance independently within two groups - real postings and balanced-virtual postings - each summing to zero per commodity; any nonzero remainder raises a balance error.
- `TXN-R02` Plain virtual postings in parentheses never participate in balance checks; only bracketed virtual postings join the balanced-virtual group.
- `TXN-R03` At most one posting per balance group may omit its amount; a second null-amount posting in the same group is an error suggesting a misspelled account.
- `TXN-R04` A null-amount posting is inferred as the negation of its group's balance; when the balance holds several commodities, one extra posting per additional commodity is generated.
- `TXN-R05` A transaction reduced to a single posting gains a balancing posting against the journal's configured default bucket account.
- `TXN-R06` When a balance group holds exactly two commodities and no explicit costs, the implied conversion rate is computed by dividing the commodity totals and applied as computed costs.
- `TXN-R07` Posting cost annotations control valuation: '@' marks a total cost, '@@' a per-unit cost, and '{=price}' fixates a price used to derive the cost.
- `TXN-R08` An unannotated negative posting is treated as a sale and matched against the account's lots in order, splitting the sale across lots while preserving each part's cost basis.
- `TXN-R09` Selling a lot at a price different from its cost basis generates capital gain or loss postings so every group's balance still resolves to zero.
- `TXN-R10` The permissive mode suppresses balance assertion failures only; balance assignments, structural errors and unbalanced transactions still fail.
- `TXN-R11` A posting without an explicit status mark inherits the transaction's cleared or pending state.
- `TXN-R12` An enabled automated transaction whose predicate matches a posting generates its template postings flagged as generated, with amounts evaluated as expressions of the matched posting.
- `TXN-R13` Periodic transaction templates expand into occurrences at each interval only for budget and forecast reporting; they are never finalized as real transactions.
- `TXN-R14` Generated postings from automated, periodic or equity sources carry a generated flag and stay out of normal reports unless the corresponding report option includes them.
- `TXN-R15` A transaction may carry an auxiliary date used by effective-date reporting while the primary date remains the posting date for normal reports.

**Stories:**
- `TXN-UC01` [P1] User enters an unbalanced-looking transaction that finalizes (TXN-R01, TXN-R03, TXN-R04)
  - Given Expenses $10 and Assets with no amount, when finalized, then Assets is inferred as -$10 and the transaction balances
  - Given two null-amount postings in the real group, when finalized, then an error is raised
- `TXN-UC02` [P1] User posts a multi-commodity conversion (TXN-R01, TXN-R06, TXN-R07)
  - Given $100 and -80 EUR with no costs, when finalized, then a computed rate of $1.25 per EUR is applied
  - Given a posting with '@@' per-unit cost, when finalized, then its total cost is amount times unit cost
- `TXN-UC03` [P1] User sells a commodity held in lots (TXN-R08, TXN-R09)
  - Given two lots bought at different prices, when an unannotated sale posts, then it splits across lots in order keeping cost basis
  - Given a sale price above cost basis, when finalized, then gain postings balance the transaction
- `TXN-UC04` [P2] User relies on virtual postings and single-post transactions (TXN-R02, TXN-R05, TXN-R14)
  - Given only bracketed virtual postings unbalanced, when finalized, then the real group still must balance and the virtual group errors independently
  - Given one real posting and a bucket account configured, when finalized, then a second posting to the bucket balances it
- `TXN-UC05` [P2] Automated transaction extends a matched posting (TXN-R12, TXN-R14)
  - Given --auto enabled and a matching predicate, when a real posting flows through, then generated template postings appear flagged generated

## amounts (AMT) - Commodity-aware exact amounts - precision, display formats, price directives, conversion and valuation.
- **Amount**: value, commodity, precision, display_flags
- **Commodity**: symbol, format, note, aliases, nomarket, style
- **Price**: date, commodity, price_commodity, amount
- **ConversionSet**: members, rate
- `AMT-R01` Amounts are stored as exact rational numbers with arbitrary precision; comparisons and arithmetic never use binary floating point.
- `AMT-R02` Each commodity carries a display precision and format learned from journal usage or declared by its commodity directive; amounts keep internal precision separate from display rounding.
- `AMT-R03` A commodity symbol may be a prefix or suffix with configurable spacing, and the commodity pool interns symbols so equal names share one commodity object.
- `AMT-R04` A price entry records date, commodity and price in another commodity; the nomarket directive excludes a commodity from automatic market-price lookups.
- `AMT-R05` Valuation converts amounts to a target commodity using the most recent price at or before the relevant date; historical valuation uses each posting's own date.
- `AMT-R06` The commodity directive format string controls decimal mark, thousands separator, symbol position and spacing in all textual output.
- `AMT-R07` The default commodity directive supplies the commodity assumed for amounts written without a symbol, notably in draft transaction entry.
- `AMT-R08` A conversion directive declares commodity equivalence sets so related commodities can be valued or aggregated through a defined rate.
- `AMT-R09` A parenthesized amount on a posting is a value expression evaluated by the expression engine rather than a literal number.
- `AMT-R10` Balance-style reports keep one total per commodity and never merge different commodities unless an explicit exchange or valuation option is given.
- `AMT-R11` Display output rounds to the commodity's precision while internal arithmetic stays exact; a small per-unit rounding remainder is tolerated during balance verification.
- `AMT-R12` Negative amounts represent credits and --invert swaps debit and credit presentation without changing stored signs.

**Stories:**
- `AMT-UC01` [P1] User posts amounts in multiple commodities (AMT-R01, AMT-R02, AMT-R03, AMT-R10)
  - Given $10.005 stored exactly, when balance displays at precision 2, then it shows rounded display while internal total stays exact
  - Given EUR and USD postings, when balance runs without valuation, then each commodity keeps its own total
- `AMT-UC02` [P1] User values the journal at market prices (AMT-R04, AMT-R05)
  - Given a P entry dated before today, when --market values EUR holdings, then the latest price at or before each date converts them
  - Given a nomarket commodity, when valuation runs, then that commodity is left unconverted
- `AMT-UC03` [P2] User controls display formatting (AMT-R02, AMT-R06, AMT-R12)
  - Given a commodity format '1.000,00 $', when amounts print, then thousands and decimal separators follow the declared style
  - Given --invert, when register prints, then debit and credit columns swap presentation
- `AMT-UC04` [P2] User writes a posting with an expression amount (AMT-R09)
  - Given a posting amount '(50%)' in an automated template, when extended, then the expression evaluates against the matched posting

## reports (RPT) - Report commands and options - balance, register, print and auxiliary listings with filters, sorting, formats and generated postings.
- **Report**: command, options, query, format, output
- **JournalQuery**: period, accounts, payees, states, tags, limit
- **OutputFormat**: columns, width, format_string
- `RPT-R01` The balance command prints hierarchical account totals per commodity; flat, depth and total-display options reshape the tree without changing amounts.
- `RPT-R02` The register command prints one row per posting with running totals, ordered by date and honoring cleared, pending and real-only filters.
- `RPT-R03` The print command re-emits transactions in journal syntax so its output can be parsed again as a valid journal.
- `RPT-R04` The accounts, commodities, payees and tags commands list the distinct values found in the journal.
- `RPT-R05` The prices, pricedb and pricemap commands report recorded price entries; the stats command reports journal-wide counts.
- `RPT-R06` The equity command synthesizes opening-balance transactions for current account balances, marked as generated so they stay distinguishable.
- `RPT-R07` Csv, Emacs Lisp and XML commands expose the same posting data in machine-oriented formats.
- `RPT-R08` Reports select postings through date periods, account and payee regular expressions, cleared or pending state, tag and note queries, and a result limit.
- `RPT-R09` Sort options reorder report rows by fields such as date, account, payee or amount, and format options customize columns and widths.
- `RPT-R10` Generated postings appear only when requested: --auto adds automated-transaction output, --budget adds periodic budget postings and --forecast adds future periodic occurrences.
- `RPT-R11` The entry, xact and draft commands compose a new transaction from arguments or standard input and write it to the journal in parseable form.
- `RPT-R12` Report amount expressions let users redefine computed columns such as the displayed amount or running total.
- `RPT-R13` Multiple journal files supplied with -f are parsed together as one journal before any report runs.
- `RPT-R14` The effective-date option filters and sorts by each transaction's auxiliary date instead of its primary date.

**Stories:**
- `RPT-UC01` [P1] User checks account balances (RPT-R01, RPT-R08, RPT-R09)
  - Given a journal with nested accounts, when balance runs, then totals roll up the hierarchy per commodity
  - Given --period 'last month', when balance runs, then only postings in that window contribute
- `RPT-UC02` [P1] User reviews the transaction register (RPT-R02, RPT-R08, RPT-R10)
  - Given cleared and pending postings, when register runs with --cleared, then only cleared rows appear with running totals
  - Given --auto, when register runs, then automated-transaction postings appear flagged generated
- `RPT-UC03` [P2] User exports journal data (RPT-R03, RPT-R07)
  - Given print output, when fed back as a journal, then it parses to equivalent transactions
  - Given csv command, when run, then postings export with configurable columns
- `RPT-UC04` [P2] User creates a transaction through the CLI (RPT-R11)
  - Given entry arguments, when the command runs, then a balanced transaction is appended to the journal
- `RPT-UC05` [P3] User compares budgeted versus actual spending (RPT-R10, AMT-R10)
  - Given periodic templates, when balance --budget runs, then generated budget postings join actuals per period

## Non-functional
- `NF01` Monetary values use exact rational arithmetic (GMP-backed), never binary floating point.
- `NF02` The whole journal is parsed and finalized before reports run; parse errors abort with an error count.
- `NF03` All dates are interpreted in a configurable time zone and year inference follows journal order.
- `NF04` Output is deterministic for a fixed journal, options and current date.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 81c26c7b97cb511a5d274dd4017a289ef820877b on the default branch; coverage is partial and focused on core accounting semantics.
- `A02` The tool is single-user and local; there is no notion of tenants, roles or sessions.
- `A03` Automated and periodic transactions are modeled as journal features; their report-side generation flags are summarized.

## Constraints
- **team**: na: upstream ledger/ledger maintained by a small core team; no fixed delivery team
- **deadline**: na: no fixed deadline; rolling releases from master
- **budget_monthly**: na: no budget; BSD-3-Clause C++ CLI
- **infra_allowed**: ['local filesystem', 'GMP library', 'C++ toolchain']
- **infra_forbidden**: ['network market-data feeds at report time', 'database or server storage']

## Technical plan
- **cli**: ledger binary (C++) parsing argv options and journal file paths
- **parser**: hand-written plain-text journal parser emitting Transaction, Posting and Directive records
- **engine**: finalization pass enforcing balance groups, amount inference, lots, costs and automated/periodic expansion
- **arithmetic**: GMP-backed exact rational arithmetic with per-commodity display formatting (NF01)
- **reports**: report commands (balance, register, print, accounts, ...) rendering text or machine formats to stdout
- `D01` All monetary arithmetic uses exact rational numbers backed by GMP; binary floating point is never used
  - because: accounting output must be exact and reproducible; rounding happens only at display time per commodity precision (NF01, AMT-R01, AMT-R11)
  - rejected: IEEE-754 double arithmetic with tolerance checks
  - accepted_loss: GMP dependency and slower arithmetic than native floats
  - revisit_when: a hardware decimal type becomes portable enough
- `D02` The whole journal is parsed and finalized before any report runs; parse errors abort with an error count
  - because: reports depend on globally finalized state (inferred amounts, lots, balances) so partial results would be wrong (NF02, JNL-R13)
  - rejected: streaming parse-and-report per transaction
  - accepted_loss: large journals pay full parse cost before first output
  - revisit_when: incremental reporting on huge journals becomes necessary
- `D03` The plain-text journal is the single source of truth; the print command re-emits transactions in parseable journal syntax
  - because: users version journals in git and scripts must round-trip data losslessly (JNL-R01, RPT-R03, NF04)
  - rejected: a binary or database store as canonical format
  - accepted_loss: journal syntax must stay stable forever for compatibility
  - revisit_when: a versioned binary journal format is adopted alongside text
- `D04` Amounts are commodity-aware: each commodity carries precision and format, and different commodities are never merged without explicit valuation
  - because: multi-currency books must not silently sum unlike units (AMT-R10, AMT-R05, AMT-R06)
  - rejected: a single global currency assumption or implicit FX conversion
  - accepted_loss: reports are wider and valuation must be requested explicitly
  - revisit_when: a single-currency mode becomes the default
- `D05` Automated and periodic transactions are templates expanded only when the report requests generated postings
  - because: budget and forecast views need hypothetical postings without polluting the canonical journal (JNL-R07, JNL-R08, TXN-R13, RPT-R10)
  - rejected: materializing generated transactions into the journal
  - accepted_loss: generated postings exist only per report invocation
  - revisit_when: users demand persisted generated transactions

## Data model
- **Journal**: files, accounts, commodities, payees, tags, xacts, auto_xacts, period_xacts, errors
  - xacts -> Transaction (one-to-many)
  - auto_xacts -> AutomatedTransaction (one-to-many)
  - period_xacts -> PeriodicTransaction (one-to-many)
  - directives -> Directive (one-to-many)
- **Transaction**: date, aux_date, payee, state, postings, note, tags
  - postings -> Posting (one-to-many)
  - balance_groups -> BalanceGroup (one-to-many)
- **Posting**: account, amount, cost, balance_assertion, state, note, tags, virtual_kind, flags, lot_annotations
  - transaction -> Transaction (many-to-one)
  - amount -> Amount (many-to-one)
  - lot_annotations -> Lot (many-to-one)
- **Directive**: keyword, argument, scope
  - argument -> Commodity (many-to-one)
- **AutomatedTransaction**: predicate, template_postings, enabled
  - template_postings -> Posting (one-to-many)
  - generated_xacts -> Transaction (one-to-many)
- **PeriodicTransaction**: period, template_postings
  - template_postings -> Posting (one-to-many)
- **Lot**: commodity, quantity, date, price, note
  - commodity -> Commodity (many-to-one)
  - price -> Price (many-to-one)
- **BalanceGroup**: kind, commodity_totals, null_posting
  - commodity_totals -> Commodity (many-to-many)
  - null_posting -> Posting (many-to-one)
- **Amount**: value, commodity, precision, display_flags
  - commodity -> Commodity (many-to-one)
- **Commodity**: symbol, format, note, aliases, nomarket, style
  - commodity -> Price (one-to-many)
  - commodity -> Amount (one-to-many)
  - members -> ConversionSet (many-to-many)
- **Price**: date, commodity, price_commodity, amount
  - commodity -> Commodity (many-to-one)
  - price_commodity -> Commodity (many-to-one)
  - amount -> Amount (many-to-one)
- **ConversionSet**: members, rate
  - members -> Commodity (many-to-many)
- **Report**: command, options, query, format, output
  - journal -> Journal (many-to-one)
  - query -> JournalQuery (many-to-one)
  - format -> OutputFormat (many-to-one)
- **JournalQuery**: period, accounts, payees, states, tags, limit
- **OutputFormat**: columns, width, format_string

## Contracts
- Contract `journal_ingest` [job] journal_files -> journals (JNL-R01, JNL-R04, JNL-R05, JNL-R06, JNL-R11, JNL-R13, RPT-R13)
  - idempotency: re-parsing the same files with the same options yields an identical journal (NF04); include/import pull files in order (JNL-R06)
  - on_failure: parse errors are collected with file and line context; any error aborts the run with an error count, no partial reports (JNL-R13)
- Contract `report_output` [job] reports -> stdout_consumers (RPT-R01, RPT-R02, RPT-R03, RPT-R04, RPT-R05, RPT-R06, RPT-R07, RPT-R08, RPT-R09, RPT-R10, RPT-R14)
  - idempotency: reports are deterministic for a fixed journal, options and current date (NF04); print output re-parses as a valid journal (RPT-R03)
  - on_failure: na: report failures exit non-zero with diagnostics on stderr; nothing partial is written to stdout
- Contract `entry_writeback` [job] reports -> journal_files (RPT-R11)
  - idempotency: entry, xact and draft commands compose a transaction from arguments or stdin and append it to the journal input (RPT-R11)
  - on_failure: na: write failures surface as command errors; the journal file is the only state touched
- Contract `market_prices` [http] amounts -> market_data_feeds (AMT-R04, AMT-R05)
  - idempotency: price entries record date, commodity and price commodity; the nomarket directive excludes a commodity from automatic fetches (AMT-R04)

---
Gate status: OK
