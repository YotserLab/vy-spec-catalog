# Spec (generated; do not edit)

**Tryton is a modular open-source ERP framework in Python covering parties, products, accounting, sales, purchasing and stock.**  (size L)

**Users:** administrator: Superuser who bypasses model access rights and manages companies, modules and configuration; accountant: Posts journal moves, validates and posts invoices, reconciles accounts and manages fiscal periods; salesperson: Creates, quotes and confirms sales orders and follows invoice and shipment states; purchaser: Creates, confirms and processes purchase orders and supplier invoices; stock_user: Executes stock moves, shipments, assignments and inventories in warehouses; user: Authenticated user whose permissions come from group-granted model access rights

**Scope:** core platform: model layer with per-model read/write/create/delete access rights granted to groups, company-scoped context, ir.sequence numbering and workflow transitions; parties: party master data, addresses, contact mechanisms, categories and tax identifiers; products: product templates, variants, types (goods/assets/service), units of measure, categories and standard identifiers; accounting: chart of accounts per company, journals, fiscal years and periods, journal moves and lines with balanced posting, cancellation by reversal and reconciliation; sales: sale orders with quotation/confirmation, invoice and shipment methods, invoice and shipment state tracking, expiration of quotations; purchases: purchase orders mirroring the sale lifecycle, supplier invoices and shipment states; stock: locations, stock moves with assign/done/cancel, incoming and outgoing shipments with pick/pack/ship flow, and stock inventories

**Out of scope:** payment providers, payment processing modules (Braintree, Stripe, SEPA, check) and online payment capture; report rendering internals (Genshi/fodt templates), web client (Sao) and desktop client (tryton) presentation details; web shop, e-commerce integrations (Shopify, Vue Storefront) and POS modules; authentication mechanics (passwords, sessions, LDAP) beyond group-based access rights; accounting localization tax rules per country, dunning letters, budgets and consolidation specifics

## parties (PRT) - Party master data with addresses, contact mechanisms, categories and tax identifiers, shared across companies.
- **Party**: id, name, code, code_readonly, code_alnum, code_digit, lang, tax_identifier, addresses, contact_mechanisms, categories, replaced_by, account_receivable_used, account_payable_used
- **Address**: id, party_id, street, city, zip, country, subdivision
- **ContactMechanism**: id, party_id, type, value
- **PartyCategory**: id, name, parent_id
- `PRT-R01` A party requires a name; code is optional free text whose alphanumeric and check-digit variants are derived read-only.
- `PRT-R02` A party can hold many addresses and contact mechanisms (phone, mobile, fax, email, website); each mechanism is typed and the main ones are exposed as party-level functions.
- `PRT-R03` A party can carry a tax identifier validated according to its country rules.
- `PRT-R04` Parties are organized into many-to-many categories forming a tree used for grouping and reporting.
- `PRT-R05` A party can be replaced by another party; replaced_by is read-only and marks the original as merged into the successor.
- `PRT-R06` Party records are global, not company-scoped, so the same party is shared by all companies of the database.
- `PRT-R07` Deleting a party that is still referenced by business documents is rejected by the reference protection of the related models.
- `PRT-R08` Accounting modules extend the party with receivable and payable account defaults resolved from party configuration or company fallback.

**Stories:**
- `PRT-UC01` [P1] Create a customer party with address, email and receivable account (PRT-R01, PRT-R02, PRT-R08)
  - Given a new party with name, address and email contact mechanism, when it is saved, then it can be selected as customer on a sale
  - Given a party without receivable account, when an invoice is created for it, then the company's default receivable account is used
- `PRT-UC02` [P2] Merge a duplicate party into a canonical one (PRT-R05, PRT-R07)
  - Given two duplicate parties, when one is replaced by the other, then replaced_by points to the canonical party and the duplicate becomes read-only
- `PRT-UC03` [P3] Classify parties into categories for reporting (PRT-R04)
  - Given a party and a category tree, when categories are assigned, then the party appears in category-based reports

## products (PRD) - Product templates and sellable variants with types, units of measure, categories, prices and standard identifiers.
- **ProductTemplate**: id, name, type, uom, categories, list_price, cost_price, cost_price_method, account_revenue_used, account_expense_used, active
- **Product**: id, template_id, code, list_price, cost_price, account_revenue_used, account_expense_used
- **ProductCategory**: id, name, parent_id, accounting
- **Uom**: id, name, symbol, category_id
- **ProductIdentifier**: id, product_id, type, code
- `PRD-R01` A product template requires a name and a type, one of goods, assets or service.
- `PRD-R02` A template generates one or more sellable product variants; the product, not the template, is the unit referenced by documents.
- `PRD-R03` Each product carries a list price and a cost price rounded to the configured price digits of the currency.
- `PRD-R04` The cost price method is fixed (manual) or average; the default comes from company configuration.
- `PRD-R05` Products belong to categories organized as a tree, optionally used for accounting assignment.
- `PRD-R06` Each product has a default unit of measure from the uom table; quantities on documents are expressed in that unit.
- `PRD-R07` Product identifiers declare a type (ean, isbn, isin and others) and their code is normalized and validated with the stdnum library for standard types.
- `PRD-R08` A product may be deactivated; deactivated products remain readable on historical documents but cannot be selected for new lines.

**Stories:**
- `PRD-UC01` [P1] Create a sellable product with price, unit and revenue account (PRD-R01, PRD-R03, PRD-R06, PRD-R08)
  - Given a goods template with name, list price and default unit, when saved, then a product variant exists and can be added to a sale line
  - Given an inactive product, when a new sale is created, then it is not selectable
- `PRD-UC02` [P2] Register a standard identifier for a product (PRD-R07)
  - Given a product and a valid EAN-13 code, when the identifier is saved, then the code is compacted and accepted
  - Given an invalid EAN-13 checksum, when saved, then validation fails
- `PRD-UC03` [P3] Organize products into accounting categories (PRD-R05)
  - Given a category flagged for accounting, when products are assigned, then their revenue and expense accounts can be derived from the category

## accounting (ACC) - Per-company chart of accounts, journals, fiscal years and periods, and balanced journal moves with posting, reversal and reconciliation.
- **Account**: id, code, name, type, company_id, reconcile, active
- **Journal**: id, name, code, type, state, period_id
- **FiscalYear**: id, name, company_id, state
- **Period**: id, name, fiscalyear_id, start_date, end_date, state, closed_by
- **Move**: id, journal_id, period_id, date, description, state, number, post_date, origin, company_id
- **MoveLine**: id, move_id, account_id, debit, credit, amount_second_currency, party_id, tax, reconciliation
- **Reconciliation**: id, number, lines
- States Move: draft -> posted | cancelled
- States Journal: open -> closed
- States Period: open -> closed
- States FiscalYear: opened -> closed
- `ACC-R01` Accounts belong to one company's chart and carry a type (receivable, payable, revenue, expense, asset, liability, equity) plus a reconcile flag.
- `ACC-R02` Journals are typed general, revenue, expense, cash, situation or write-off and move between open and closed; new moves require an open journal.
- `ACC-R03` Fiscal years contain periods that open or close; only open periods accept new moves and postings.
- `ACC-R04` A move starts in draft and transitions to posted; once posted it cannot be modified or deleted, an AccessError is raised.
- `ACC-R05` A move can only post when its lines balance: sum of debits equals sum of credits within the company currency rounding.
- `ACC-R06` Posting assigns a sequential number from the period's move sequence and sets post_date to the current date.
- `ACC-R07` Cancelling a posted move creates a reversal move linked by origin and posts it; a draft move is deleted instead.
- `ACC-R08` Each move line references an account, carries a debit or credit amount in company currency, optionally an amount in a second currency, a party, taxes and a reconciliation link.
- `ACC-R09` Reconciliation groups move lines sharing the same account and party on accounts flagged reconcile, creating a numbered reconciliation record.
- `ACC-R10` Move numbers are allocated per company through ir.sequence, so sequences restart per company and per period configuration.

**Stories:**
- `ACC-UC01` [P1] Post a balanced journal move for an expense (ACC-R02, ACC-R03, ACC-R04, ACC-R05, ACC-R06)
  - Given an open journal and open period, when a move with equal debit and credit lines is posted, then it receives a sequential number and state posted
  - Given a move whose debits exceed credits, when posting is attempted, then a post error is raised and the move stays draft
- `ACC-UC02` [P1] Cancel a posted invoice move by reversal (ACC-R04, ACC-R07)
  - Given a posted move in an open period, when cancelled, then a reversal move is created, linked by origin, and posted
  - Given the same move in a closed period, when cancelled, then a warning and a new open period are required
- `ACC-UC03` [P2] Reconcile customer receivable lines (ACC-R01, ACC-R09)
  - Given move lines on the same receivable account and party, when reconciled, then they share a reconciliation record with a number
- `ACC-UC04` [P2] Close a fiscal period at period end (ACC-R03)
  - Given a period with no pending moves, when closed, then new moves cannot be dated in it

## sales (SAL) - Sale orders from quotation to done, with configurable invoice and shipment methods and derived invoice and shipment states.
- **Sale**: id, number, party_id, invoice_party_id, shipment_party_id, invoice_address_id, shipment_address_id, currency_id, payment_term_id, warehouse_id, state, quotation_date, quotation_validity, quotation_expire, sale_date, invoice_method, invoice_state, shipment_method, shipment_state, to_invoice, to_ship, untaxed_amount_cache, tax_amount_cache, total_amount_cache
- **SaleLine**: id, sale_id, product_id, quantity, unit_price, taxes, invoice_lines, moves
- States Sale: draft -> quotation -> confirmed -> processing -> done | cancelled
- `SAL-R01` A sale starts in draft; quoting requires an invoice address and, for movable lines with positive quantity, a shipment address, warehouse and location.
- `SAL-R02` States flow draft to quotation to confirmed to processing to done, or to cancelled; a sale can only be deleted from draft or cancelled.
- `SAL-R03` Confirming a sale sets the sale date, stores amount caches and queues processing at the configured sale_process_after delay.
- `SAL-R04` The invoice method selects when invoices are generated: manual only on explicit action, on order processed, or on fulfillment.
- `SAL-R05` The shipment method selects when shipments are generated: manual, on order processed, or on invoice paid.
- `SAL-R06` invoice_state is derived from linked invoices as none, pending, awaiting payment, partially paid, paid or exception; shipment_state derives similarly from shipments.
- `SAL-R07` A sale is done when invoices are fully paid (or nothing to invoice and all lines invoiced) and shipments are sent (or nothing to ship and all lines shipped).
- `SAL-R08` Quotations carry a validity period; a scheduled job cancels quotations whose quotation_expire date has passed.
- `SAL-R09` Amount caches (untaxed, tax, total) are stored on the sale whenever it is quoted, confirmed or modified, using currency digits.
- `SAL-R10` Sale numbers come from a per-company sequence assigned at quoting time.

**Stories:**
- `SAL-UC01` [P1] Create a quotation and confirm it into an order (SAL-R01, SAL-R02, SAL-R03, SAL-R10)
  - Given a sale with party, lines and addresses, when quoted, then it gets a number and state quotation
  - Given a confirmed sale, when processing runs, then invoice and shipment methods decide what is generated
  - Given a sale missing shipment address with movable lines, when quoting, then a quotation error is raised
- `SAL-UC02` [P1] Track a sale until it is done (SAL-R04, SAL-R05, SAL-R06, SAL-R07)
  - Given a sale with invoice method on order and shipment method manual, when processing runs, then an invoice is created and no shipment is generated
  - Given the invoice fully paid and all lines shipped, when states are recomputed, then the sale reaches done
- `SAL-UC03` [P2] Expire an outdated quotation (SAL-R08)
  - Given a quotation whose expiry passed, when the expiration job runs, then the sale is cancelled

## purchases (PUR) - Purchase orders from quotation to done, generating supplier invoices and incoming stock moves, mirroring the sale lifecycle.
- **Purchase**: id, number, party_id, invoice_party_id, currency_id, payment_term_id, warehouse_id, state, quotation_date, purchase_date, invoice_method, invoice_state, shipment_state, to_invoice, to_ship, untaxed_amount_cache, tax_amount_cache, total_amount_cache
- **PurchaseLine**: id, purchase_id, product_id, quantity, unit_price, taxes, invoice_lines, moves
- States Purchase: draft -> quotation -> confirmed -> processing -> done | cancelled
- `PUR-R01` A purchase starts in draft; confirming sets the purchase date and queues processing at the configured purchase_process_after delay.
- `PUR-R02` States flow draft to quotation to confirmed to processing to done, or to cancelled; a purchase can only be deleted from draft or cancelled.
- `PUR-R03` The invoice method selects when supplier invoices are generated: manual only on explicit action, on order, or on fulfillment.
- `PUR-R04` Supplier invoices are created as account.invoice of type in with the supplier as party and the company's payable account.
- `PUR-R05` Processing creates incoming stock moves for movable lines grouped by planned date and warehouse; a purchase without stock moves has shipment_state none.
- `PUR-R06` invoice_state is derived from linked invoices as none, pending, awaiting payment, partially paid, paid or exception; shipment_state derives from incoming moves as none, waiting, partially shipped or received.
- `PUR-R07` A purchase is done when its invoice is paid (or nothing to invoice and all lines invoiced) and goods are received (or nothing to receive and all lines moved).
- `PUR-R08` Purchase numbers come from a per-company sequence assigned at quoting time.
- `PUR-R09` Amount caches (untaxed, tax, total) are stored with currency digits when the purchase is quoted or modified.

**Stories:**
- `PUR-UC01` [P1] Create a purchase order and process it (PUR-R01, PUR-R02, PUR-R03, PUR-R08)
  - Given a purchase with supplier, lines and warehouse, when confirmed and processed, then an invoice and incoming stock moves are generated per the methods
  - Given a purchase in confirmed state, when deleted, then an access error is raised
- `PUR-UC02` [P1] Track purchase to completion (PUR-R04, PUR-R06, PUR-R07)
  - Given a purchase with supplier invoice paid and all moves done, when states recompute, then the purchase reaches done
- `PUR-UC03` [P2] Receive goods partially across shipments (PUR-R05, PUR-R06)
  - Given a purchase with two lines in different warehouses, when processed, then separate incoming moves are created per warehouse

## stock (STK) - Warehouse stock control: locations, stock moves with assign and done transitions, incoming and outgoing shipments, and physical inventories.
- **Location**: id, name, type, parent_id, warehouse_id
- **Move**: id, product_id, quantity, uom, from_location_id, to_location_id, planned_date, effective_date, state, company_id, unit_price
- **ShipmentIn**: id, number, supplier_id, state, moves, warehouse_input_id, warehouse_storage_id
- **ShipmentOut**: id, number, customer_id, state, moves, warehouse_output_id, warehouse_storage_id
- **Inventory**: id, number, location_id, date, state, empty_quantity
- **InventoryLine**: id, inventory_id, product_id, expected_quantity, quantity, quantity_variation
- States Move: staging -> draft -> assigned -> done | cancelled
- States ShipmentIn: draft -> received -> done | cancelled
- States ShipmentOut: draft -> waiting -> assigned -> picked -> packed -> shipped -> done | cancelled
- States Inventory: draft -> done | cancelled
- `STK-R01` Stock moves carry product, quantity, unit, from/to locations, planned and effective dates, state and optional unit price, scoped to a company.
- `STK-R02` Locations are typed (supplier, customer, warehouse storage/input/output, production, inventory loss) and organized in trees.
- `STK-R03` Assigning a move reserves quantity from available stock at the source location; moves only reach done after assignment.
- `STK-R04` Doing a move sets its effective date, decrements source and increments destination quantities, and updates product cost price for average-cost products.
- `STK-R05` An incoming shipment runs draft to received to done; receiving executes its incoming moves and creates inventory adjustment moves.
- `STK-R06` An outgoing shipment runs draft, waiting, assigned, picked, packed, shipped to done; pick requires assigned moves and ship requires picked or packed state.
- `STK-R07` An inventory counts expected versus counted quantities per product at a location; lines without quantity are kept or emptied per the empty_quantity setting.
- `STK-R08` Completing an inventory generates adjustment moves reconciling expected and counted quantities.
- `STK-R09` Cancelling a shipment or move reverses its effect only while not done; done moves are corrected by new inverse moves.
- `STK-R10` Shipment numbers come from per-company sequences.

**Stories:**
- `STK-UC01` [P1] Receive a supplier shipment into the warehouse (STK-R03, STK-R05, STK-R09)
  - Given a draft incoming shipment with moves, when received, then moves execute and the shipment waits for done
  - Given a received shipment, when done, then quantities at the storage location increase
- `STK-UC02` [P1] Ship goods to a customer through pick and pack (STK-R03, STK-R04, STK-R06)
  - Given an assigned outgoing shipment, when picked then packed then shipped, then moves are done and stock decreases
  - Given a shipment with insufficient stock, when assigning, then it stays waiting or assigned partially
- `STK-UC03` [P2] Run a physical inventory and post differences (STK-R07, STK-R08)
  - Given an inventory at a location with counted quantities, when done, then adjustment moves reconcile the differences

## Non-functional
- `NF01` Monetary amounts use Numeric fields with currency digits and Decimal rounding; move balance checks tolerate only the currency rounding.
- `NF02` Model access rights (read/write/create/delete) are granted per model to res.group; the administrator bypasses checks and access is cached per user groups.
- `NF03` Business documents are company-scoped; all queries and writes are filtered by the company in the transaction context.
- `NF04` Document numbers come from ir.sequence configured per company, so numbering is sequential and gap-aware per company.
- `NF05` State changes go through named workflow transitions (draft/quotation/confirmed/...) enforced by @Workflow decorators, not free-form writes.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream tryton/tryton at commit 8a77b163be54e6597937f343fafb8ec3ff6c546b on branch main.
- `A02` Coverage is partial; only core module behavior (party, product, account, account_invoice, sale, purchase, stock, trytond platform) was extracted; the other 200+ modules are excluded.
- `A03` PostgreSQL is the only verified database backend; SQL-level details follow trytond's ORM.
- `A04` The spec abstracts client-side behavior; RPC/proteus transport is covered only at contract level.

## Constraints
- **team**: na: open-source ERP maintained by the Tryton community
- **deadline**: na: rolling upstream releases; no fixed deadline
- **budget_monthly**: na: free open-source ERP; only database hosting costs apply
- **infra_allowed**: ['PostgreSQL database (primary verified backend)', 'SQLite as secondary backend option', 'WSGI application server hosting trytond', 'local filestore directory for attachments', 'cron for scheduled jobs such as quotation expiration']
- **infra_forbidden**: ['kubernetes', 'kafka', 'microservices', 'service mesh']

## Technical plan
- **language**: Python; trytond server with a module pool and @Workflow state machines
- **database**: PostgreSQL via the trytond backend; SQLite as secondary option
- **modules**: installable functional modules (party, product, account, sale, purchase, stock) per database
- **api**: RPC over WSGI consumed by proteus clients; web and desktop clients out of scope
- **jobs**: cron for scheduled tasks such as quotation expiration
- **files**: filestore directory for attachments
- `D01` Business behavior ships as installable trytond modules sharing one model registry per database
  - because: An ERP needs optional functional coverage configured per deployment
  - rejected: a single monolithic schema covering everything
  - accepted_loss: module interdependency management
  - revisit_when: module count keeps growing without bound
- `D02` All business documents filter and validate by the company in the transaction context
  - because: NF03: multi-company ERP isolation is mandatory
  - rejected: global unscoped queries
  - accepted_loss: every query must carry the company context
  - revisit_when: never
- `D03` State changes go through named workflow transitions instead of free-form writes
  - because: NF05 keeps document lifecycles enforceable across modules
  - rejected: direct field updates on state fields
  - accepted_loss: rigid state machines that modules must extend
  - revisit_when: never
- `D04` Document numbers come from per-company ir.sequence rather than primary keys
  - because: NF04: sequential gap-aware numbering per company and period
  - rejected: exposing autoincrement ids as document numbers
  - accepted_loss: sequence configuration per company
  - revisit_when: never

## Data model
- **Account**: id, code, name, type, company_id, reconcile, active
- **Journal**: id, name, code, type, state, period_id
  - period_id -> Period (many-to-one)
- **FiscalYear**: id, name, company_id, state
- **Period**: id, name, fiscalyear_id, start_date, end_date, state, closed_by
  - fiscalyear_id -> FiscalYear (many-to-one)
- **Move**: id, journal_id, period_id, date, description, state, number, post_date, origin, company_id, product_id, quantity, uom, from_location_id, to_location_id, planned_date, effective_date, unit_price
  - journal_id -> Journal (many-to-one)
  - period_id -> Period (many-to-one)
  - product_id -> Product (many-to-one)
  - from_location_id -> Location (many-to-one)
  - to_location_id -> Location (many-to-one)
- **MoveLine**: id, move_id, account_id, debit, credit, amount_second_currency, party_id, tax, reconciliation
  - move_id -> Move (many-to-one)
  - account_id -> Account (many-to-one)
  - party_id -> Party (many-to-one)
  - reconciliation -> Reconciliation (many-to-one)
- **Reconciliation**: id, number, lines
  - lines -> MoveLine (one-to-many)
- **Party**: id, name, code, code_readonly, code_alnum, code_digit, lang, tax_identifier, addresses, contact_mechanisms, categories, replaced_by, account_receivable_used, account_payable_used
  - addresses -> Address (one-to-many)
  - contact_mechanisms -> ContactMechanism (one-to-many)
  - categories -> PartyCategory (many-to-many)
  - replaced_by -> Party (many-to-one)
- **Address**: id, party_id, street, city, zip, country, subdivision
  - party_id -> Party (many-to-one)
- **ContactMechanism**: id, party_id, type, value
  - party_id -> Party (many-to-one)
- **PartyCategory**: id, name, parent_id
  - parent_id -> PartyCategory (many-to-one)
- **ProductTemplate**: id, name, type, uom, categories, list_price, cost_price, cost_price_method, account_revenue_used, account_expense_used, active
  - uom -> Uom (many-to-one)
  - categories -> ProductCategory (many-to-many)
- **Product**: id, template_id, code, list_price, cost_price, account_revenue_used, account_expense_used
  - template_id -> ProductTemplate (many-to-one)
- **ProductCategory**: id, name, parent_id, accounting
  - parent_id -> ProductCategory (many-to-one)
- **Uom**: id, name, symbol, category_id
- **ProductIdentifier**: id, product_id, type, code
  - product_id -> Product (many-to-one)
- **Purchase**: id, number, party_id, invoice_party_id, currency_id, payment_term_id, warehouse_id, state, quotation_date, purchase_date, invoice_method, invoice_state, shipment_state, to_invoice, to_ship, untaxed_amount_cache, tax_amount_cache, total_amount_cache
  - party_id -> Party (many-to-one)
  - invoice_party_id -> Party (many-to-one)
- **PurchaseLine**: id, purchase_id, product_id, quantity, unit_price, taxes, invoice_lines, moves
  - purchase_id -> Purchase (many-to-one)
  - product_id -> Product (many-to-one)
- **Sale**: id, number, party_id, invoice_party_id, shipment_party_id, invoice_address_id, shipment_address_id, currency_id, payment_term_id, warehouse_id, state, quotation_date, quotation_validity, quotation_expire, sale_date, invoice_method, invoice_state, shipment_method, shipment_state, to_invoice, to_ship, untaxed_amount_cache, tax_amount_cache, total_amount_cache
  - party_id -> Party (many-to-one)
  - invoice_party_id -> Party (many-to-one)
  - shipment_party_id -> Party (many-to-one)
  - invoice_address_id -> Address (many-to-one)
  - shipment_address_id -> Address (many-to-one)
- **SaleLine**: id, sale_id, product_id, quantity, unit_price, taxes, invoice_lines, moves
  - sale_id -> Sale (many-to-one)
  - product_id -> Product (many-to-one)
- **Location**: id, name, type, parent_id, warehouse_id
  - parent_id -> Location (many-to-one)
- **ShipmentIn**: id, number, supplier_id, state, moves, warehouse_input_id, warehouse_storage_id
  - supplier_id -> Party (many-to-one)
  - moves -> Move (one-to-many)
- **ShipmentOut**: id, number, customer_id, state, moves, warehouse_output_id, warehouse_storage_id
  - customer_id -> Party (many-to-one)
  - moves -> Move (one-to-many)
- **Inventory**: id, number, location_id, date, state, empty_quantity
  - location_id -> Location (many-to-one)
- **InventoryLine**: id, inventory_id, product_id, expected_quantity, quantity, quantity_variation
  - inventory_id -> Inventory (many-to-one)
  - product_id -> Product (many-to-one)

## Contracts
- Contract `rpc_api` [http] rpc-clients -> parties -> products -> accounting -> sales -> purchases -> stock (P, R, T, -, R, 0, 6, ,,  , S, A, L, -, R, 0, 2, ,,  , P, U, R, -, R, 0, 2, ,,  , A, C, C, -, R, 0, 4)
  - idempotency: reads are idempotent; writes go through workflow transitions and company-scoped context (NF03, NF05)
- Contract `sale_fulfillment` [job] sales -> accounting -> stock (S, A, L, -, R, 0, 3, ,,  , S, A, L, -, R, 0, 4, ,,  , S, A, L, -, R, 0, 5, ,,  , S, A, L, -, R, 0, 6, ,,  , S, A, L, -, R, 0, 7)
  - idempotency: invoice and shipment methods gate generation; derived states prevent duplicate documents (SAL-R04, SAL-R05, SAL-R06)
  - on_failure: processing is queued at sale_process_after and retried by the job runner
- Contract `purchase_fulfillment` [job] purchases -> accounting -> stock (P, U, R, -, R, 0, 1, ,,  , P, U, R, -, R, 0, 3, ,,  , P, U, R, -, R, 0, 4, ,,  , P, U, R, -, R, 0, 5, ,,  , P, U, R, -, R, 0, 6)
  - idempotency: supplier invoices and incoming moves are created once per purchase method (PUR-R03, PUR-R05)
  - on_failure: processing is queued at purchase_process_after and retried by the job runner
- Contract `stock_adjustment` [job] stock -> stock (S, T, K, -, R, 0, 3, ,,  , S, T, K, -, R, 0, 4, ,,  , S, T, K, -, R, 0, 7, ,,  , S, T, K, -, R, 0, 8, ,,  , S, T, K, -, R, 0, 9)
  - idempotency: inventory completion generates adjustment moves reconciling expected and counted quantities once (STK-R07, STK-R08)
  - on_failure: done moves are corrected by new inverse moves, never edited (STK-R09)
- Contract `quotation_expiry` [job] sales -> sales (S, A, L, -, R, 0, 8)
  - idempotency: the expiry check is idempotent per quotation with a validity period (SAL-R08)
  - on_failure: a missed cron tick is caught on the next run; expiry only cancels lapsed quotations
- Contract `move_posting`: journal move posting enforces balanced debits/credits and reversal-based cancellation -> ACC-R05, ACC-R06, ACC-R07, ACC-R10

---
Gate status: OK
