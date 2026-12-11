# Spec (generated; do not edit)

**Open-source all-in-one business suite where companies quote and sell products, purchase from vendors, move stock between warehouses, post balanced accounting entries and manage sales pipelines.**  (size L)

**Users:** admin: Administrator who configures companies, journals, warehouses, stages and permissions; sales_user: Sales user who creates quotations, confirms sales orders and invoices customers; purchase_user: Purchase user who manages requests for quotation, purchase orders and vendor bills; stock_user: Inventory user who confirms transfers, reserves products and validates deliveries; accountant: Accounting user who posts journal entries, registers payments and reconciles invoices; sales_manager: Sales manager who approves discounts, manages stages and oversees team pipelines; purchase_manager: Purchase manager who approves purchase orders above limits; warehouse_manager: Warehouse manager who configures picking types and inventory adjustments; crm_user: CRM user who manages leads, opportunities, stages and pipeline forecasts; portal_user: External customer who views quotations, orders and invoices through the portal; system: Automated processes that reserve stock, create transfers, compute taxes and post entries

**Scope:** sales cycle: quotations, sales orders, order lines, invoicing and delivery demand; purchasing cycle: requests for quotation, purchase orders, receipts and vendor bills; inventory: pickings, stock moves, quants reservation, backorders and picking types; accounting: journal entries, customer invoices and credit notes, vendor bills, payments and reconciliation; CRM: leads and opportunities with team stages, probability and revenue forecast

**Out of scope:** POS; e-commerce website; HR payroll; manufacturing; project management; helpdesk; email marketing campaigns; reporting dashboards; multi-company consolidation; web layer and OWL frontend

## sales (SAL) - Sales cycle from quotation through sales order confirmation to customer invoicing, delivery tracking and cancellation.
- **SaleOrder**: name, partner_id, company_id, state, locked, date_order, commitment_date, origin, payment_term_id, invoice_status, delivery_status, amount_untaxed, amount_total, invoice_ids, currency_id
- **SaleOrderLine**: order_id, product_id, product_uom_qty, qty_delivered, qty_invoiced, qty_to_invoice, price_unit, discount, tax_ids, display_type, customer_lead
- **SaleOrderLineInvoice**: sale_line_ids, move_id
- States SaleOrder: Quotation -> Quotation Sent -> Sales Order | Cancelled
- `SAL-R01` A sale order moves through Quotation, Quotation Sent and Sales Order states; only draft or sent quotations can be confirmed, and confirmation sets state to sale and stamps the confirmation date.
- `SAL-R02` Confirmed sales orders cannot return to quotation; a cancelled order cannot be confirmed again, and a database constraint requires a confirmation date on every confirmed order.
- `SAL-R03` Orders may be locked after confirmation when the auto-lock feature is enabled; locked orders are read-only and cannot be modified or cancelled until unlocked.
- `SAL-R04` Cancelling a sales order cancels its draft invoices and sets state to cancel; cancellation of a locked order is rejected until it is unlocked.
- `SAL-R05` Order lines carry product, quantity, unit of measure, unit price, discount and taxes; prices and discounts are computed from the customer pricelist and section or note lines carry no product and zero amounts.
- `SAL-R06` Each order line tracks delivered and invoiced quantities plus the quantity still to invoice; delivery status is computed as Not Delivered, Partially Delivered or Fully Delivered from delivered versus ordered quantities.
- `SAL-R07` Confirming an order generates downstream demand through the procurement rules: stock pickings for delivered products and invoice demand according to each line's invoice policy.
- `SAL-R08` Invoices are created from the order as customer invoices carrying the order reference, fiscal position, payment terms and currency, and lines link back to the originating order lines.
- `SAL-R09` Partial invoicing is supported per line through qty_to_invoice, and the order-level invoice_status is computed as upselling, invoiced, to invoice or no from the per-line statuses; a manually invoicing-closed order counts as fully invoiced.
- `SAL-R10` When every order line is already invoiced or still eligible for upselling, the order-level invoice_status becomes upselling so sales can offer additional products.
- `SAL-R11` Sale warnings for restricted partners or products are computed and displayed on the order before confirmation.
- `SAL-R12` Portal customers can view and confirm their own quotations; access is limited to documents linked to their partner record.
- `SAL-R13` Down payments and advance payments can be invoiced on the order before delivery through payment-term and advance-payment configuration.
- `SAL-R14` Taxes are computed per line from the fiscal position and tax configuration, and untaxed and total amounts are stored in order currency with company-currency equivalents.
- `SAL-R15` A committed delivery date on the order overrides product lead times when scheduling the generated transfers.

**Stories:**
- `SAL-UC01` [P1] Sales user quotes a customer and confirms the order (SAL-R01, SAL-R02)
  - Given a quotation in draft, when confirmed, then state becomes sale and date_order is stamped
  - Given a cancelled order, when confirm is attempted, then the action raises an error
- `SAL-UC02` [P1] Sales user invoices a confirmed order (SAL-R08, SAL-R09)
  - Given a confirmed order with qty_to_invoice on lines, when invoiced, then a customer invoice is created linked to the order
  - Given an order marked manually closed for invoicing, when quantities are recomputed, then it counts as fully invoiced
- `SAL-UC03` [P1] Sales user delivers ordered products (SAL-R06, SAL-R07, SAL-R15)
  - Given a confirmed order for a storable product, when procurement runs, then a delivery picking is created
  - Given a commitment date on the order, when the transfer is scheduled, then it uses the promised date rather than lead times
- `SAL-UC04` [P2] Sales user cancels an order with draft invoices (SAL-R04)
  - Given a confirmed order with a draft invoice, when the order is cancelled, then the draft invoice is cancelled and the order state becomes cancel
  - Given a locked order, when cancel is attempted, then the action is rejected
- `SAL-UC05` [P2] Customer confirms their own quotation via the portal (SAL-R12)
  - Given a quotation linked to the customer's partner, when the portal user confirms it, then the order state becomes sale

## purchasing (PUR) - Buying cycle from request for quotation through purchase order confirmation to goods receipts and vendor billing.
- **PurchaseOrder**: name, partner_id, company_id, state, locked, date_order, date_approve, invoice_status, amount_untaxed, amount_total, currency_id, order_line
- **PurchaseOrderLine**: order_id, product_id, product_qty, qty_received, qty_invoiced, price_unit, discount, tax_ids, date_planned, selected_seller_id
- **PurchaseOrderLineInvoice**: line_ids, move_id
- States PurchaseOrder: RFQ -> RFQ Sent -> To Approve -> Purchase Order | Cancelled
- `PUR-R01` A purchase order moves through RFQ, RFQ Sent, To Approve and Purchase Order states; confirming is only allowed from RFQ or RFQ Sent and stamps the order date.
- `PUR-R02` When the user lacks approval rights for the order amount, confirmation parks the order in To Approve until an approver confirms it, which sets state to purchase and stamps the approval date.
- `PUR-R03` Locked purchase orders cannot be modified or cancelled, and cancellation is rejected while any related vendor bill is not cancelled or draft.
- `PUR-R04` Purchase order lines carry product, ordered quantity, unit price, discount, taxes and planned date; vendor prices come from supplier info records and analytic distribution is validated on confirmation.
- `PUR-R05` Confirming a purchase order generates receipt demand through procurement rules, creating stock pickings for received products scheduled on each line's planned date.
- `PUR-R06` Receipt progress is tracked per line as qty_received against ordered quantity, and the order-level receipt state reflects not received, started or fully received.
- `PUR-R07` Vendor bills are created from the order as vendor bills linked to the order lines, and the order-level invoice_status is computed as to invoice, invoiced or no from billed versus ordered quantities.
- `PUR-R08` Lines whose received quantity method is manual can have received quantities edited directly; otherwise quantities come from validated receipts.
- `PUR-R09` Order lines may be grouped or merged across purchase orders with the same vendor, and blank lines are cleaned when saving drafts.
- `PUR-R10` Fiscal positions and taxes are applied per line so vendor bills inherit the correct tax mapping from the order.
- `PUR-R11` Purchase orders reference the requesting activity or source document via origin, and expected arrival is recomputed from the latest line planned dates.
- `PUR-R12` Multi-quantity partial receipts and bills are supported because qty_received and qty_invoiced are tracked independently per line.
- `PUR-R13` Confirmed purchase orders can be locked by company policy so confirmed orders become read-only after approval.
- `PUR-R14` Cancel of an unlocked order with no posted vendor bills sets state to cancel; bills must be cancelled first when they exist.
- `PUR-R15` Portal vendors and internal users see only orders and bills belonging to their company and partner relationships.

**Stories:**
- `PUR-UC01` [P1] Purchase user sends an RFQ and confirms the purchase order (PUR-R01, PUR-R02)
  - Given an RFQ in draft, when confirmed by an approver, then state becomes purchase and date_approve is stamped
  - Given a confirmer without approval rights, when confirming, then the order moves to To Approve instead
- `PUR-UC02` [P1] Purchase user receives goods against the order (PUR-R05, PUR-R06, PUR-R08)
  - Given a confirmed order for a storable product, when procurement runs, then a receipt picking is created
  - Given a manual-received-quantity line, when the received quantity is edited, then qty_received updates without a picking
- `PUR-UC03` [P1] Purchase user bills the vendor for received goods (PUR-R07, PUR-R12)
  - Given a confirmed order with billed quantity pending, when a bill is created, then a vendor bill links back to the order lines
  - Given a fully billed order, when invoice_status recomputes, then it becomes invoiced
- `PUR-UC04` [P2] Purchase manager approves a parked order (PUR-R02, PUR-R03, PUR-R13)
  - Given an order in To Approve, when an approver confirms it, then state becomes purchase
  - Given a locked order, when cancel is attempted, then the action is rejected
  - Given an order with a posted vendor bill, when cancel is attempted, then the action is rejected
- `PUR-UC05` [P3] Purchase user tracks partial deliveries and bills (PUR-R06, PUR-R12)
  - Given an order half received and half billed, when statuses recompute, then receipt and billing statuses reflect the partial progress independently

## inventory (STK) - Warehouse operations: transfers between locations, stock moves with reservation, quants availability, lots and backorders.
- **StockPicking**: name, picking_type_id, location_id, location_dest_id, state, move_ids, move_line_ids, scheduled_date, date_done, partner_id, origin
- **StockMove**: picking_id, product_id, product_uom_qty, quantity, state, location_id, location_dest_id, product_uom, lot_ids, package_id, origin_returned_move_id
- **StockMoveLine**: move_id, product_id, qty_done, location_id, location_dest_id, lot_id, package_id, result_package_id, owner_id
- **StockQuant**: product_id, location_id, lot_id, package_id, owner_id, quantity, reserved_quantity, inventory_quantity
- **StockLot**: name, product_id, ref, expiration_date
- States StockPicking: Draft -> Waiting -> Waiting Another Operation | Confirmed Waiting -> Ready -> Done | Cancelled
- States StockMove: New -> Waiting Another Move | Waiting -> Partially Available -> Available -> Done | Cancelled
- `STK-R01` A stock picking moves through Draft, Waiting, Confirmed, Assigned and Done states computed from its moves; cancelled is terminal and done pickings are immutable.
- `STK-R02` Confirming a picking creates the stock moves demanded by its source document (sale order, purchase order or manual operation) with product, quantity, unit of measure and source and destination locations.
- `STK-R03` Assignment reserves available quantities in stock quants per product, location, lot, package and owner; reservation reduces available quantity without removing stock.
- `STK-R04` A picking becomes Ready when reservation policy allows: all products reserved for wait-all policies or at least one for as-soon-as-possible policies.
- `STK-R05` Validating a picking sets each move's done quantity, posts the stock valuation and accounting entries, and marks the picking done; zero done quantities default to the demanded quantity.
- `STK-R06` When only part of the demand is fulfilled, a backorder picking is created for the remaining quantity unless the picking type forbids backorders.
- `STK-R07` Each stock move tracks demand quantity versus done quantity and progresses New, Waiting, Partially Available, Available and Done independently of sibling moves.
- `STK-R08` Lot-tracked and serial-tracked products require lot or serial selection on move lines; picking types decide whether new lots are created during the operation or only existing lots may be used.
- `STK-R09` Picking types define operation kinds such as receipts, deliveries and internal transfers with default source and destination locations, reservation method and backorder policy.
- `STK-R10` Internal transfers create paired moves between warehouses, and return pickings link back to the original transfer through return move references.
- `STK-R11` Inventory adjustments and scrap operations post quant corrections through dedicated picking or adjustment flows rather than editing quants directly.
- `STK-R12` Validation sanity checks reject empty pickings and pickings where all moves have zero done quantity, and require lot or serial numbers on move lines when the picking type uses lots.
- `STK-R13` Owner and package dimensions isolate consigned or packaged stock so reservation only counts quantities available under matching dimensions.
- `STK-R14` Multi-step routes can chain pickings so one operation's output feeds the next operation's input through intermediate locations.
- `STK-R15` Transfers linked to sales or purchase orders update the order line delivered or received quantities, which feed the document-level delivery and receipt statuses.

**Stories:**
- `STK-UC01` [P1] Stock user ships a customer delivery (STK-R02, STK-R03, STK-R05, STK-R15)
  - Given a confirmed sale order, when the delivery picking is confirmed and assigned, then quantities are reserved in quants
  - Given a ready picking with done quantities, when validated, then the picking becomes done and delivered quantities update the order
- `STK-UC02` [P1] Stock user partially ships an order (STK-R06)
  - Given a picking where only half the demand is done, when validated with backorders enabled, then a backorder picking is created for the remainder
  - Given a picking type with create_backorder never, when partially validated, then no backorder is created
- `STK-UC03` [P1] Stock user receives a vendor shipment (STK-R02, STK-R10)
  - Given a confirmed purchase order, when the receipt picking is validated, then received quantities update the order lines
- `STK-UC04` [P2] Stock user handles lot-tracked products (STK-R08, STK-R13)
  - Given a lot-tracked product move without lot selection, when validated, then validation fails
  - Given consigned stock under a different owner, when reserving for an internal delivery, then the consigned quantity is not reserved
- `STK-UC05` [P2] Stock user transfers stock between warehouses (STK-R09, STK-R10, STK-R14)
  - Given an internal transfer picking type, when a transfer is confirmed, then paired moves link source and destination locations

## accounting (ACC) - Journal entries and invoices posting balanced debit-credit lines, payment registration and reconciliation.
- **AccountMove**: name, move_type, state, journal_id, partner_id, invoice_date, date, amount_untaxed, amount_tax, amount_total, amount_residual, payment_state, currency_id, line_ids, company_id
- **AccountMoveLine**: move_id, account_id, partner_id, debit, credit, balance, currency_id, amount_currency, date_maturity, reconciled, tax_ids
- **AccountPayment**: name, payment_type, partner_type, partner_id, amount, currency_id, state, journal_id, destination_account_id, reconciled_invoice_ids
- **AccountPartialReconcile**: debit_move_id, credit_move_id, amount, full_reconcile_id
- States AccountMove: Draft -> Posted | Cancelled
- States AccountPayment: Draft -> Paid -> Reconciled | Canceled | Rejected
- `ACC-R01` Every accounting document is an account.move in draft, posted or cancelled state, typed as journal entry, customer invoice, customer credit note, vendor bill, vendor credit note, sales receipt or purchase receipt.
- `ACC-R02` Posting an entry requires total debits equal total credits in company currency; unbalanced entries are rejected, and each posted entry receives an immutable sequence name within its journal.
- `ACC-R03` Invoice payment status is computed from reconciled amounts and cycles through not_paid, in_payment, partial, paid, reversed and blocked.
- `ACC-R04` Credit notes reverse an original invoice through the reverse move type mapping and keep the link to the source document.
- `ACC-R05` Registering a payment creates an account.payment in draft with inbound or outbound type and non-negative amount, which on posting generates the journal entry against the outstanding receivable or payable account.
- `ACC-R06` Payments move through draft, paid and reconciled states; rejected and canceled are terminal states reachable only before or instead of reconciliation.
- `ACC-R07` Reconciliation creates partial reconcile records between invoice and payment journal items up to the outstanding amount, and fully reconciled items mark the invoice paid.
- `ACC-R08` Invoice lines carry tax amounts computed from the product taxes and fiscal position, and amount_untaxed, amount_tax and amount_total are stored per document.
- `ACC-R09` Documents in foreign currency store both the document currency amount and the company currency equivalent converted at the document rate.
- `ACC-R10` Entries dated inside locked fiscal periods cannot be posted unless the user holds the lock-date bypass permission.
- `ACC-R11` Journal entries and invoices share the same balanced-entry machinery, so manual adjustments follow the same debit-equals-credit rule as invoices.
- `ACC-R12` Posted entries can be reset to draft only when they are not locked by sequence gaps or reconciled payment state, and cancelling posts reversal lines instead of deleting history.
- `ACC-R13` Payment matching suggests outstanding invoices for a payment, and reconciliation can be partial across multiple invoices and credit notes.
- `ACC-R14` Duplicate invoices or bills for the same partner and date are flagged by dedicated indexes to warn users before posting.
- `ACC-R15` Down payment invoices and advances are tracked as dedicated journal items that later reconcile against the final invoice.

**Stories:**
- `ACC-UC01` [P1] Accountant posts a customer invoice (ACC-R01, ACC-R02, ACC-R08)
  - Given a draft customer invoice, when posted, then it receives a journal sequence name and balanced lines
  - Given an invoice whose debits differ from credits, when posted, then the action raises an unbalanced error
- `ACC-UC02` [P1] Accountant registers and reconciles a customer payment (ACC-R05, ACC-R06, ACC-R07)
  - Given an unpaid invoice, when an inbound payment is registered and posted, then a journal entry is created against the receivable account
  - Given a paid payment allocated to the invoice, when reconciled, then the invoice payment_state becomes paid
- `ACC-UC03` [P1] Accountant issues a credit note (ACC-R04)
  - Given a posted customer invoice, when a credit note is created from it, then the move type is out_refund and the source link is kept
- `ACC-UC04` [P2] Accountant handles partial payments across invoices (ACC-R07, ACC-R13)
  - Given one payment covering two invoices partially, when reconciled, then partial reconcile records link each pair and invoice statuses update
- `ACC-UC05` [P2] Accountant posts in a locked period (ACC-R10)
  - Given an entry dated inside a locked period, when posted by a regular user, then posting is rejected

## crm (CRM) - Lead and opportunity pipeline with team-based stages, win probability, revenue forecast and quotation linkage.
- **CrmLead**: name, type, partner_id, contact_name, partner_name, email_from, phone, user_id, team_id, stage_id, priority, expected_revenue, recurring_revenue, probability, date_deadline, won_status, active, campaign_id, medium_id, source_id
- **CrmStage**: name, sequence, team_ids, is_won, is_lost, fold, requirements
- **CrmTeam**: name, user_id, member_ids, use_leads
- States CrmLead: Open pipeline -> Won | Lost
- `CRM-R01` A CRM record is either a Lead or an Opportunity; the type is fixed at creation and defaults to Opportunity when the user lacks the use-leads group.
- `CRM-R02` Stages belong to one or more sales teams and are ordered by sequence; a lead only sees stages of its team or shared stages.
- `CRM-R03` A stage flagged is_won requires the lead probability to be exactly 100, and setting a stage as won forces probability to 100 on its leads.
- `CRM-R04` Probability is constrained between 0 and 100 percent, and prorated revenue equals expected revenue times probability divided by 100.
- `CRM-R05` Expected revenue, recurring revenue, expected closing date and priority are tracked on each lead for pipeline forecasting.
- `CRM-R06` Won and lost outcomes set won_status and record the closing date; moving a won record back requires changing stage before outcome flags update.
- `CRM-R07` Leads carry a salesperson and sales team assignment, and pipeline visibility is restricted to the record's team members.
- `CRM-R08` Marketing attribution fields campaign, medium and source plus UTM parameters link the lead to acquisition channels.
- `CRM-R09` Lead contact details can sync from the linked partner, and email and phone quality flags track data validity.
- `CRM-R10` A lead links to its customer partner and can spawn quotations or sales orders through the sales integration.
- `CRM-R11` Stages support folding in the kanban view when empty, and stage requirements can gate moving a lead forward.
- `CRM-R12` Automated probability is computed from historical win rates per stage and can override the manual probability while the values stay in sync.
- `CRM-R13` Recurring revenue plans define monthly recurring amounts that feed expected MRR and prorated MRR fields on the lead.
- `CRM-R14` Lost reasons and won statuses are tracked for pipeline analysis, and leads can be archived via the active flag without deletion.
- `CRM-R15` Leads assigned to a team inherit the team's members and default salesperson, and unassigned leads appear in the teamless pool.

**Stories:**
- `CRM-UC01` [P1] Sales rep qualifies a lead into an opportunity (CRM-R01, CRM-R02, CRM-R07)
  - Given a lead assigned to a sales team, when moved to a team stage, then only that team's stages are selectable
  - Given a user without the use-leads group, when creating a record, then it defaults to Opportunity
- `CRM-UC02` [P1] Sales rep wins a deal (CRM-R03, CRM-R06)
  - Given a lead in a won stage, when probability is set below 100, then validation fails
  - Given a lead moved to a won stage, when saved, then won_status becomes won and the closing date is recorded
- `CRM-UC03` [P1] Sales manager forecasts the pipeline (CRM-R04, CRM-R05, CRM-R13)
  - Given a lead with expected revenue 1000 and probability 40, when prorated revenue computes, then it equals 400
  - Given a lead with recurring revenue plan, when MRR fields compute, then expected and prorated MRR reflect the probability
- `CRM-UC04` [P2] Sales rep loses a deal with reason (CRM-R06, CRM-R14)
  - Given an open opportunity, when marked lost with a reason, then won_status becomes lost and the reason is stored
- `CRM-UC05` [P2] Marketing team analyzes acquisition sources (CRM-R08)
  - Given a lead created from a campaign link, when saved, then campaign, medium and source fields are populated

## Non-functional
- `NF01` Every posted accounting entry must balance debit equals credit in company currency, and posted entries carry an immutable journal-assigned name.
- `NF02` Stock moves are created from confirmed demand documents and tracked per product, quantity, UOM, source and destination location with lot, package and owner dimensions.
- `NF03` Invoice payment status is computed from reconciled amounts and cycles through not_paid, in_payment, partial, paid and reversed.
- `NF04` Business documents use explicit state machines (draft, sent, confirmed, done, cancel) with guards that block invalid transitions such as cancelling locked or invoiced records.
- `NF05` Access is enforced server-side through record rules and groups; portal customers only see documents linked to their partner.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 8cfea38 on the 20.0 branch; coverage is partial and focused on core transactional domains.
- `A02` Framework infrastructure (ORM, web controllers, OWL UI, mail gateway) is treated as platform services outside the business rules.

## Constraints
- **team**: Odoo SA open-source community edition
- **deadline**: na: community edition without a delivery deadline
- **budget_monthly**: na: self-hosted community edition without hosting budget
- **infra_allowed**: ['Python 3 Odoo server', 'PostgreSQL database', 'single-node or clustered deployment', 'OWL/JavaScript web client', 'module-based app installation']
- **infra_forbidden**: ['MySQL as primary datastore', 'mandatory kubernetes runtime', 'microservices split of core apps']

## Technical plan
- **core**: Python 3 Odoo server with a modular app registry (sales, purchase, stock, account, crm modules installed per company)
- **db**: PostgreSQL as the only supported datastore; record rules, groups and multi-company scoping enforced server-side (NF05)
- **orm**: Odoo ORM models with explicit state machines, computed stored fields and audit-friendly write guards (NF04)
- **documents**: sale/purchase orders and invoices share balanced-entry machinery; invoices post immutable journal-assigned names (ACC-R02)
- **stock**: demand-driven inventory: confirmed orders create pickings and moves; availability is reserved on quants per product/location/lot/package/owner (STK rules)
- **frontend**: OWL/JavaScript web client and portal, treated as platform services outside the extracted business rules (A02)
- `D01` Keep sales, purchasing, inventory, accounting and CRM as modules of one Odoo server sharing a single ORM and database
  - because: the cross-domain flows (order confirm creates pickings and invoice demand, STK-R02/SAL-R07/PUR-R05) require shared models and transactions
  - rejected: splitting each domain into a separate service
  - accepted_loss: module coupling means a schema change can touch several apps at once
  - revisit_when: deployment scale demands independent scaling per domain
- `D02` Enforce record rules, groups and company scoping in the ORM so every query is filtered server-side
  - because: NF05 requires portal customers and users to only see documents linked to their partner/company
  - rejected: relying on UI-level filtering or per-endpoint checks
  - accepted_loss: every model must declare correct record rules or data leaks across companies
  - revisit_when: a domain needs row-level security the ORM rules cannot express
- `D03` Model stock availability as quants with reserved quantities updated by assignment, and derive picking/move states from their children
  - because: STK-R01/R03/R04 require reservation without moving stock and readiness computed from move states
  - rejected: computing availability on the fly per request or storing a single stock level per product/location
  - accepted_loss: quant rows multiply with lot/package/owner dimensions and need periodic reconciliation
  - revisit_when: quant cardinality makes reservation queries too slow
- `D04` Generate invoices and journal entries from confirmed orders through dedicated link entities (SaleOrderLineInvoice, PurchaseOrderLineInvoice) instead of copying lines
  - because: SAL-R08/R09 and PUR-R07 require partial invoicing tracked per line with order-level status recomputation
  - rejected: duplicating order lines into invoice lines without provenance
  - accepted_loss: invoice edits must reconcile against the originating order lines
  - revisit_when: invoicing flows need line edits decoupled from the source order
- `D05` Post every accounting document as balanced debit-equals-credit journal items with an immutable sequence name per journal
  - because: NF01 and ACC-R02 require balanced posted entries and immutable numbering
  - rejected: allowing unbalanced or renumberable posted entries
  - accepted_loss: draft entries must be validated before posting and resets need reversal entries instead of edits
  - revisit_when: a jurisdiction requires different numbering or balancing rules

## Data model
- **AccountMove**: name, move_type, state, journal_id, partner_id, invoice_date, date, amount_untaxed, amount_tax, amount_total, amount_residual, payment_state, currency_id, line_ids, company_id
  - line_ids -> AccountMoveLine (one-to-many)
  - reconciled_invoice_ids -> AccountPayment (many-to-many)
- **AccountMoveLine**: move_id, account_id, partner_id, debit, credit, balance, currency_id, amount_currency, date_maturity, reconciled, tax_ids
  - move_id -> AccountMove (many-to-one)
  - debit_move_id -> AccountPartialReconcile (one-to-many)
- **AccountPayment**: name, payment_type, partner_type, partner_id, amount, currency_id, state, journal_id, destination_account_id, reconciled_invoice_ids
  - reconciled_invoice_ids -> AccountMove (many-to-many)
- **AccountPartialReconcile**: debit_move_id, credit_move_id, amount, full_reconcile_id
  - debit_move_id -> AccountMoveLine (many-to-one)
  - credit_move_id -> AccountMoveLine (many-to-one)
- **CrmLead**: name, type, partner_id, contact_name, partner_name, email_from, phone, user_id, team_id, stage_id, priority, expected_revenue, recurring_revenue, probability, date_deadline, won_status, active, campaign_id, medium_id, source_id
  - stage_id -> CrmStage (many-to-one)
  - team_id -> CrmTeam (many-to-one)
- **CrmStage**: name, sequence, team_ids, is_won, is_lost, fold, requirements
  - team_ids -> CrmTeam (many-to-many)
  - stage_id -> CrmLead (one-to-many)
- **CrmTeam**: name, user_id, member_ids, use_leads
  - team_id -> CrmLead (one-to-many)
- **StockPicking**: name, picking_type_id, location_id, location_dest_id, state, move_ids, move_line_ids, scheduled_date, date_done, partner_id, origin
  - move_ids -> StockMove (one-to-many)
  - move_line_ids -> StockMoveLine (one-to-many)
- **StockMove**: picking_id, product_id, product_uom_qty, quantity, state, location_id, location_dest_id, product_uom, lot_ids, package_id, origin_returned_move_id
  - picking_id -> StockPicking (many-to-one)
  - move_id -> StockMoveLine (one-to-many)
  - lot_ids -> StockLot (many-to-many)
  - origin_returned_move_id -> StockMove (many-to-one)
- **StockMoveLine**: move_id, product_id, qty_done, location_id, location_dest_id, lot_id, package_id, result_package_id, owner_id
  - move_id -> StockMove (many-to-one)
  - lot_id -> StockLot (many-to-one)
- **StockQuant**: product_id, location_id, lot_id, package_id, owner_id, quantity, reserved_quantity, inventory_quantity
  - lot_id -> StockLot (many-to-one)
- **StockLot**: name, product_id, ref, expiration_date
- **PurchaseOrder**: name, partner_id, company_id, state, locked, date_order, date_approve, invoice_status, amount_untaxed, amount_total, currency_id, order_line
  - order_line -> PurchaseOrderLine (one-to-many)
- **PurchaseOrderLine**: order_id, product_id, product_qty, qty_received, qty_invoiced, price_unit, discount, tax_ids, date_planned, selected_seller_id
  - order_id -> PurchaseOrder (many-to-one)
- **PurchaseOrderLineInvoice**: line_ids, move_id
  - line_ids -> PurchaseOrderLine (many-to-many)
  - move_id -> AccountMove (many-to-one)
- **SaleOrder**: name, partner_id, company_id, state, locked, date_order, commitment_date, origin, payment_term_id, invoice_status, delivery_status, amount_untaxed, amount_total, invoice_ids, currency_id
  - order_id -> SaleOrderLine (one-to-many)
  - invoice_ids -> AccountMove (many-to-many)
- **SaleOrderLine**: order_id, product_id, product_uom_qty, qty_delivered, qty_invoiced, qty_to_invoice, price_unit, discount, tax_ids, display_type, customer_lead
  - order_id -> SaleOrder (many-to-one)
- **SaleOrderLineInvoice**: sale_line_ids, move_id
  - sale_line_ids -> SaleOrderLine (many-to-many)
  - move_id -> AccountMove (many-to-one)

## Contracts
- Contract `sales_confirm` [event] sales -> inventory -> accounting (SAL-R01, SAL-R02, SAL-R07, STK-R02, ACC-R08)
  - idempotency: confirming an order twice is rejected by the state machine (SAL-R02), so downstream demand is created exactly once
  - on_failure: a failed demand creation rolls back the confirmation so the order stays in quotation state for retry
- Contract `purchase_confirm` [event] purchasing -> inventory -> accounting (PUR-R01, PUR-R02, PUR-R05, PUR-R06, PUR-R07)
  - idempotency: confirmation is guarded by the RFQ/To-Approve states (PUR-R01/R02), so receipt demand is generated once per order
  - on_failure: approval-pending orders park in To Approve instead of generating demand, keeping the operation retryable
- Contract `picking_validate` [event] inventory -> sales -> purchasing -> accounting (STK-R01, STK-R05, STK-R06, STK-R12, STK-R15, PUR-R06)
  - idempotency: validation is terminal for the picking (STK-R01); done pickings cannot be revalidated, preventing duplicate stock postings
  - on_failure: validation sanity checks reject empty or incomplete pickings before any quant or accounting write (STK-R12)
- Contract `crm_to_sales` [http] crm -> sales (CRM-R10)
- Contract `portal_documents` [http] portal customers -> sales (SAL-R12, NF05)
  - idempotency: portal reads are scoped to documents linked to the customer partner (SAL-R12); writes reuse the same order state machine
  - on_failure: unauthorized access is denied by record rules rather than leaking document existence (NF05)
- Contract `payment_register` [http] accounting users -> accounting (ACC-R05, ACC-R06, ACC-R07, ACC-R13)
  - idempotency: payment registration is keyed by payment name and partner; duplicate registration is prevented by the draft->paid state machine (ACC-R06)
  - on_failure: invalid amounts or types are rejected at draft creation; posting failures leave the payment in draft for correction

---
Gate status: OK
