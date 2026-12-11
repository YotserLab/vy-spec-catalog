# Spec (generated; do not edit)

**Open-source ERP covering the full commercial cycle: quotes, sales, purchases, stock ledger and financial entries.**  (size L)

**Users:** admin: System Manager and Administrator who configure companies, accounts, warehouses and permissions; sales_user: Selling user who manages quotations, sales orders, delivery notes and sales invoices for their company; purchase_user: Buying user who manages supplier quotations, purchase orders, receipts and purchase invoices; stock_user: Stock user who moves stock between warehouses and manages items, batches and serial numbers; accounts_user: Accounts user who posts journal entries, payment entries and reconciles outstanding invoices; production_user: Manufacturing user who plans production, consumes raw materials and receives finished goods; portal_user: External customer or supplier who sees only their own quotations, orders and invoices through the portal; system: Background jobs and posting services that update statuses, run daily overdue checks and create ledger entries

**Scope:** sales cycle: quotations, sales orders, delivery notes, sales invoices, status derivation and credit-limit checks; buying cycle: supplier quotations, purchase orders, purchase receipts, purchase invoices and material requests; inventory: item master, warehouse tree, perpetual stock ledger, negative-stock and back-dating guards; accounting: account tree, journal entries, payment entries and frozen-account controls; manufacturing: bill of materials and work order lifecycle

**Out of scope:** POS and retail; CRM leads and opportunities; projects and HR; e-commerce website; quality management; regional compliance packs; portal UI behavior; reporting dashboards; scheduled job internals; subcontracting

## selling (SEL) - Selling cycle from quotation to sales order to delivery note and sales invoice, including derived statuses, credit limits and returns.
- **Quotation**: name, quotation_to, party_name, transaction_date, valid_till, status, docstatus, items, grand_total, company
- **SalesOrder**: name, customer, transaction_date, delivery_date, status, delivery_status, billing_status, advance_payment_status, per_delivered, per_billed, grand_total, company, coupon_code
- **SalesOrderItem**: item_code, qty, delivered_qty, billed_amt, sales_order, delivery_date, warehouse, sales_invoice
- **DeliveryNote**: name, customer, posting_date, status, per_billed, is_return, return_against, items, grand_total, company
- **SalesInvoice**: name, customer, posting_date, due_date, status, outstanding_amount, grand_total, is_return, update_stock, company
- States Quotation: Draft -> Open | Partially Ordered | Ordered | Lost | Cancelled
- States SalesOrder: Draft -> On Hold | To Pay | To Deliver and Bill | To Bill | To Deliver | Completed | Closed | Cancelled
- States DeliveryNote: Draft -> To Bill | Partially Billed | Completed | Return | Return Issued | Closed | Cancelled
- States SalesInvoice: Draft -> Submitted | Paid | Partly Paid | Unpaid | Overdue | Return | Credit Note Issued | Cancelled
- `SEL-R01` Every selling document follows the docstatus lifecycle draft -> submitted -> cancelled; only draft documents can be deleted and cancelled documents keep their ledger history.
- `SEL-R02` Sales Order status is derived, not stored manually: Completed when delivered and billed percentages both reach 100 percent, Cancelled when docstatus is 2, On Hold only via explicit update_status, and otherwise the To Pay/To Deliver and Bill/To Bill/To Deliver combination from per_delivered, per_billed and advance_payment_status.
- `SEL-R03` A submitted Sales Order cannot be cancelled while it is Closed; the order must first be unclosed through the status endpoint restricted to Draft, On Hold and Closed.
- `SEL-R04` On Sales Order submit the customer credit limit is validated and stock reservation entries are created when reserve_stock is set, unless the order is subcontracted.
- `SEL-R05` Ordered quantities are written back to the source Quotation Item rows and the Quotation status is recomputed to Partially Ordered or Ordered from ordered versus requested quantities.
- `SEL-R06` A Sales Order row delivered by supplier must name the supplier, and cancelling an order is blocked while draft Sales Invoices still reference it.
- `SEL-R07` Delivery Note status is derived from per_billed: To Bill at zero billed, Partially Billed below 100 percent, Completed at 100 percent, Return Issued when the linked return fully returns it, and Return while an is_return document awaits billing.
- `SEL-R08` Delivery Note and Sales Invoice may be created as returns only against a submitted original document via is_return and return_against, and use the dedicated return naming series.
- `SEL-R09` Sales Invoice status moves from Draft to Submitted on submit, to Paid, Partly Paid or Unpaid according to outstanding_amount versus grand_total, and a daily job flips unpaid or partly paid invoices past their payment schedule due date to Overdue.
- `SEL-R10` A Sales Invoice may skip stock movement entirely when update_stock is off and skip_delivery_note suppresses delivery tracking on the source Sales Order.
- `SEL-R11` Item prices are resolved through price lists and item price rules at document time, taxes and charges are computed by the taxes-and-totals engine, and discounts may apply on Net Total or Grand Total per document setting.
- `SEL-R12` Maximum discount limits per customer and item group are validated on selling documents, and coupon codes track used and cancelled counters on submit and cancel.
- `SEL-R13` Authorization Control validates approving authority on Sales Order and Delivery Note submit when the company configures an approval limit on the document grand total.
- `SEL-R14` Closing a Sales Order in bulk only applies to submitted documents with per_delivered and per_billed below 100 percent, and each document is permission-checked against the acting user's company scope.
- `SEL-R15` Single-document and bulk status updates fetch each document with the submit permission so user permissions scoped to a company are enforced before any status change.

**Stories:**
- `SEL-UC01` [P1] Sales user quotes a customer and converts the quotation to a sales order (SEL-R05, SEL-R11)
  - Given an Open quotation with items, when a sales order is created from it, then ordered quantities are written back to the quotation items
  - Given a fully ordered quotation, when statuses are recomputed, then the quotation status becomes Ordered
- `SEL-UC02` [P1] Sales user delivers goods and bills them against a sales order (SEL-R02, SEL-R07, SEL-R09)
  - Given a submitted sales order with delivered and billed percentages at 100, when status is recomputed, then the status becomes Completed
  - Given a submitted delivery note with 40 percent billed, when the invoice is submitted, then the delivery note status becomes Partially Billed
  - Given a submitted sales invoice with outstanding amount equal to grand total, when statuses update, then the invoice status becomes Unpaid
- `SEL-UC03` [P1] Sales user returns delivered goods (SEL-R08)
  - Given a submitted delivery note, when a return delivery note is created with is_return and return_against set, then the original note is referenced and the return uses the return series
- `SEL-UC04` [P2] Accounts user collects payment and invoice becomes paid (SEL-R09)
  - Given a partly paid sales invoice, when a payment fully covers the outstanding amount, then the invoice status becomes Paid
  - Given an unpaid invoice whose payment schedule due date passed, when the daily job runs, then the status becomes Overdue
- `SEL-UC05` [P2] Sales user honours credit limit and approval thresholds (SEL-R04, SEL-R13)
  - Given a customer over its credit limit, when a sales order is submitted, then submission is rejected unless the credit check is bypassed
  - Given an order above the configured approval limit, when submitted, then approving authority validation runs

## buying (BUY) - Buying cycle from supplier quotation to purchase order to purchase receipt and purchase invoice, including derived statuses, advance payments and returns.
- **SupplierQuotation**: name, supplier, transaction_date, valid_till, status, docstatus, items, grand_total, company
- **PurchaseOrder**: name, supplier, transaction_date, schedule_date, status, per_received, per_billed, advance_payment_status, grand_total, company
- **PurchaseReceipt**: name, supplier, posting_date, status, per_billed, is_return, return_against, items, grand_total, update_stock, company
- **PurchaseInvoice**: name, supplier, posting_date, due_date, status, outstanding_amount, grand_total, is_return, update_stock, company
- States SupplierQuotation: Draft -> Submitted | Expired | Stopped | Partially Ordered | Ordered | Cancelled
- States PurchaseOrder: Draft -> On Hold | To Pay | To Receive and Bill | To Bill | To Receive | Completed | Delivered | Closed | Cancelled
- States PurchaseReceipt: Draft -> To Bill | Partly Billed | Completed | Return | Return Issued | Closed | Cancelled
- States PurchaseInvoice: Draft -> Submitted | Paid | Partly Paid | Unpaid | Overdue | Return | Debit Note Issued | Cancelled
- `BUY-R01` Every buying document follows the docstatus lifecycle draft -> submitted -> cancelled; only drafts can be deleted and cancelled documents keep their ledger history.
- `BUY-R02` Purchase Order status is derived from per_received, per_billed and advance_payment_status: Completed at 100 percent received and billed, To Pay when an advance payment is initiated, Cancelled when docstatus is 2, and On Hold or Closed only through explicit status updates on a submitted order.
- `BUY-R03` A submitted Purchase Order cannot be cancelled while a draft purchase document still references it, and cancelling the order cancels linked stock reservations and reopens requested quantities on material requests.
- `BUY-R04` On Purchase Order submit, ordered quantities are written back to the source material request or quotation rows, requested quantities are recalculated, and the budget check plus approval authority validation run before the document is accepted.
- `BUY-R05` Purchase Receipt submit updates the previous document status, posts stock ledger and GL entries, reserves received stock and marks the receipt Completed only when per_billed reaches 100 percent or billing is not applicable.
- `BUY-R06` Purchase Invoice may update stock directly when update_stock is set, posting stock ledger entries itself instead of relying on a purchase receipt, and a return invoice updates the linked purchase order billed amounts unless the bypass flag is set.
- `BUY-R07` Purchase Invoice status is derived like the sales side: Paid, Partly Paid or Unpaid from outstanding_amount, Overdue when scheduled payment amounts fall due, and a daily job flips unpaid invoices to Overdue.
- `BUY-R08` Purchase and sales returns are separate documents flagged is_return with return_against pointing to the original; return series are used and billed-amount tracking on the original is adjusted accordingly.
- `BUY-R09` Supplier Quotation expires automatically: a submitted quotation whose valid_till date is before today is reported as Expired, and ordered quantities drive Partially Ordered or Ordered statuses.
- `BUY-R10` Advance payment status on purchase documents progresses Not Initiated -> Initiated -> Partially Paid -> Fully Paid as advance payment entries are allocated against the order.
- `BUY-R11` Taxes and charges, landed-cost style additional charges and supplier currency conversion follow the same taxes-and-totals engine as selling documents, with base-currency equivalents stored alongside transaction currency.
- `BUY-R12` Authorization Control validates approving authority on Purchase Order, Purchase Receipt and Purchase Invoice submit when the company configures an approval limit on the document grand total.
- `BUY-R13` Inter-company purchase and sales documents are linked so that the counterpart document is updated or unlinked on submit and cancel without duplicating ledger postings.
- `BUY-R14` Purchase documents reference the requesting material request so ordered and received percentages feed back into the request's own status.
- `BUY-R15` When Buying Settings enable maintain_same_rate, purchase receipts and invoices must keep the same item rate as the referenced purchase order or receipt instead of repricing, and this check is skipped for returns.

**Stories:**
- `BUY-UC01` [P1] Purchase user orders from a supplier against a material request (BUY-R03, BUY-R04, BUY-R14)
  - Given a submitted material request, when a purchase order is created and submitted, then ordered quantity is written back to the request items
  - Given a purchase order with draft invoices linked, when the order is cancelled, then cancellation is rejected
- `BUY-UC02` [P1] Purchase user receives goods and bills the supplier (BUY-R05, BUY-R06, BUY-R07)
  - Given a submitted purchase order, when a purchase receipt is submitted, then stock ledger entries are posted and previous document status is updated
  - Given a purchase invoice with update_stock enabled, when submitted, then stock ledger entries are posted by the invoice itself
  - Given a fully billed and received purchase order, when statuses recompute, then the order becomes Completed
- `BUY-UC03` [P2] Purchase user returns goods to the supplier (BUY-R08)
  - Given a submitted purchase receipt, when a return receipt is created with is_return and return_against, then the return uses the return series and the original billed amounts adjust
- `BUY-UC04` [P2] Purchase user pays an advance against a purchase order (BUY-R02, BUY-R10)
  - Given a submitted purchase order, when an advance payment is allocated, then advance_payment_status moves to Initiated and later to Partially Paid or Fully Paid
  - Given an order with initiated advance payment and incomplete receipt, when status recomputes, then the status can become To Pay
- `BUY-UC05` [P3] Purchase user works with expired supplier quotations (BUY-R09)
  - Given a submitted supplier quotation past valid_till, when status is recomputed, then the status becomes Expired

## inventory (INV) - Item master, warehouse hierarchy, perpetual stock ledger with valuation and serial/batch tracking, and material requests driving replenishment.
- **Item**: item_code, item_name, item_group, stock_uom, is_stock_item, has_variants, variant_of, is_purchase_item, is_sales_item, is_customer_provided_item, has_serial_no, has_batch_no, valuation_method, opening_stock, valuation_rate, company
- **ItemUOM**: uom, conversion_factor
- **Warehouse**: name, warehouse_name, parent_warehouse, is_group, warehouse_type, company, account, default_in_transit_warehouse, disabled
- **StockLedgerEntry**: item_code, warehouse, posting_date, posting_time, actual_qty, qty_after_transaction, valuation_rate, stock_value, stock_value_difference, voucher_type, voucher_no, is_cancelled, batch_no, serial_no, serial_and_batch_bundle
- **MaterialRequest**: name, material_request_type, transaction_date, schedule_date, status, transfer_status, per_ordered, per_received, items, company
- States MaterialRequest: Draft -> Stopped | Cancelled | Pending | Partially Ordered | Ordered | Transferred | Issued | Received | Partially Received
- `INV-R01` Item code is required, unique, becomes the document name and is stripped of whitespace; item group and stock unit of measure are mandatory on every item.
- `INV-R02` The is_stock_item flag separates stock-tracked items from service or description-only items; only stock items post stock ledger entries.
- `INV-R03` Valuation method is one of FIFO, Moving Average, LIFO or Standard Cost per item and company, and the current valuation rate is recomputed from ledger postings.
- `INV-R04` Each item lists its usable units of measure with positive conversion factors; the stock UOM must have conversion factor exactly 1 and is auto-added when missing.
- `INV-R05` Opening stock requires a stock item with positive quantity, a valuation rate and a default warehouse resolved from Item Default or the company default; a stock ledger entry is posted on save.
- `INV-R06` A customer-provided item cannot be marked as a purchase item and cannot carry a valuation rate.
- `INV-R07` Item templates with has_variants cannot hold stock; variant items generated from the template carry the stock fields and their item code is derived from template and attribute values.
- `INV-R08` Warehouses form a tree through parent_warehouse where the parent must be a group in the same company, and a warehouse with existing stock ledger entries cannot be converted to a group nor have children removed.
- `INV-R09` A warehouse cannot be disabled while it holds stock, and a default in-transit warehouse must be of type Transit, non-group and belong to the same company.
- `INV-R10` Every stock movement posts an immutable Stock Ledger Entry carrying actual quantity sign, running qty_after_transaction, valuation rate, stock value difference and voucher reference; an individual ledger entry cannot be cancelled, only its source voucher.
- `INV-R11` Ledger posting date must fall inside the company's fiscal year, and back-dated postings before the last transaction for the same item and warehouse are rejected unless the acting user holds the Stock Settings role allowed for back-dated transactions.
- `INV-R12` Outward stock movements for serial- or batch-tracked items must reference the serial/batch through a bundle, and serial numbers validate that their last inward inventory dimensions match the transaction dimensions.
- `INV-R13` Negative stock is rejected when the transaction would drive the warehouse balance below zero, unless the Stock Settings allow_negative_stock flag permits it; group warehouses never accept direct postings.
- `INV-R14` Material Request types are Purchase, Material Transfer, Material Issue, Manufacture, Subcontracting and Customer Provided, and its status derives from per_ordered and per_received: Pending, Partially Ordered, Ordered, Partially Received, Received, Transferred or Issued.
- `INV-R15` Purchase-type material requests cannot be submitted for items without a default supplier, stopped requests reject new order quantities, and transfer status progresses Not Started -> In Transit -> Completed for material transfers.

**Stories:**
- `INV-UC01` [P1] Stock user receives stock and the ledger reflects it (INV-R02, INV-R10)
  - Given a submitted purchase receipt for a stock item, when the stock ledger is posted, then an entry with positive actual_qty and updated qty_after_transaction exists
  - Given an attempt to cancel a single Stock Ledger Entry, when submitted, then the operation is rejected and the voucher must be cancelled
- `INV-UC02` [P1] Stock user cannot oversell stock (INV-R13)
  - Given 5 units on hand and allow_negative_stock disabled, when a delivery of 6 units posts, then the transaction is rejected
  - Given a group warehouse, when a stock entry targets it, then the posting is blocked
- `INV-UC03` [P1] Stock user tracks serial numbers on outward movement (INV-R12)
  - Given a serial-tracked item delivered without a serial and batch bundle, when the delivery note is submitted, then validation fails
  - Given a serial whose last inward dimension differs from the selected warehouse dimension, when posting, then the entry is rejected
- `INV-UC04` [P2] Purchase user raises a material request that drives ordering (INV-R14, INV-R15)
  - Given a Purchase material request for an item without default supplier, when submitted, then validation fails
  - Given a submitted purchase request partially ordered, when status recomputes, then it becomes Partially Ordered
- `INV-UC05` [P2] Admin structures warehouses and items (INV-R01, INV-R08, INV-R09)
  - Given a warehouse with stock ledger entries, when converting it to a group, then the operation is rejected
  - Given a leaf warehouse with a stock balance, when disabling it, then validation fails

## accounting (ACC) - Chart of accounts hierarchy, double-entry journal entries, payment entries with invoice allocation, and frozen-account and credit-limit guards.
- **Account**: name, account_name, account_number, parent_account, is_group, root_type, account_type, account_currency, freeze_account, disabled, company
- **JournalEntry**: name, voucher_type, posting_date, company, total_debit, total_credit, accounts, user_remark
- **JournalEntryAccount**: account, party_type, party, debit, debit_in_account_currency, credit, credit_in_account_currency, cost_center
- **PaymentEntry**: name, payment_type, party_type, party, paid_from, paid_to, paid_amount, source_exchange_rate, target_exchange_rate, references, company
- **PaymentEntryReference**: reference_doctype, reference_name, total_amount, outstanding_amount, allocated_amount
- States JournalEntry: Draft -> Submitted | Cancelled
- States PaymentEntry: Draft -> Submitted | Cancelled
- `ACC-R01` Accounts form a tree rooted at one immutable root per company; a group account cannot be converted to a ledger while it has children or transactions, and a ledger with transactions cannot become a group.
- `ACC-R02` Only ledger accounts accept transactions, the root account cannot be edited, and disabling an account requires that it is not referenced as a default account in company settings.
- `ACC-R03` Each account carries an account_type such as Receivable, Payable, Bank, Cash, Tax, Cost of Goods Sold or Stock that drives party validation and report grouping.
- `ACC-R04` A frozen account rejects new GL postings unless the acting user holds the company-configured role_allowed_for_frozen_entries role.
- `ACC-R05` Every financial voucher posts balanced GL Entry rows on submit and reversal entries on cancel; entries are never edited, only marked is_cancelled, and store debit, credit and their account-currency equivalents.
- `ACC-R06` Journal Entry rows must balance: total debit must equal total credit before submit, each row names an account and either a debit or a credit amount, and party_type must be a valid party kind with an existing party.
- `ACC-R07` Journal Entry voucher_type is restricted to a fixed list including Journal Entry, Bank Entry, Cash Entry, Credit Note, Debit Note, Contra Entry, Opening Entry, Exchange Gain Or Loss and Deferred Revenue or Expense.
- `ACC-R08` A journal entry that debits a customer's receivable account runs the same credit-limit check as sales documents.
- `ACC-R09` Payment Entry type Receive books party money in: paid_from is the receivable account and paid_to the bank or cash account; Pay reverses the direction; Internal Transfer requires no party and moves money between two own accounts.
- `ACC-R10` Payment Entry references allocate the paid amount against outstanding sales or purchase invoices; allocation beyond the invoice outstanding amount is rejected and the invoice outstanding and status are updated.
- `ACC-R11` Payment Entry submit posts GL entries and payment ledger entries, and reconciliation of invoice payments may create or cancel an exchange gain/loss journal for foreign-currency differences.
- `ACC-R12` Multi-currency documents capture source and target exchange rates on the payment entry and store both transaction-currency and company-currency amounts on every GL row.
- `ACC-R13` Advance payments are tracked in an advance payment ledger and only convert into invoice allocation when explicitly applied through references.
- `ACC-R14` Duplicate payment entries for the same party, amount and period are rejected when the duplicate-entry check applies.
- `ACC-R15` Inter-company journal entries must mirror the linked counterpart entry so that debits equal the counterpart credits within currency precision.

**Stories:**
- `ACC-UC01` [P1] Accounts user posts a balanced journal entry (ACC-R05, ACC-R06, ACC-R07)
  - Given a journal entry whose total debit differs from total credit, when submitted, then submission is rejected
  - Given a submitted journal entry, when cancelled, then reversal GL entries are posted and the original entries are marked cancelled
- `ACC-UC02` [P1] Accounts user receives customer payment against invoices (ACC-R09, ACC-R10, ACC-R11)
  - Given an unpaid sales invoice, when a Receive payment entry allocates the full outstanding amount, then the invoice becomes Paid and GL rows are posted
  - Given an allocation exceeding the invoice outstanding amount, when validated, then the entry is rejected
- `ACC-UC03` [P1] Accounts user moves money between own accounts (ACC-R09)
  - Given a Payment Entry of type Internal Transfer with paid_from bank A and paid_to bank B, when submitted, then balanced GL rows post without a party
- `ACC-UC04` [P2] Admin freezes an account for period close (ACC-R01, ACC-R04)
  - Given an account frozen by admin, when a journal entry posts to it as a regular user, then posting is rejected
  - Given a user with the allowed frozen-entries role, when posting to the frozen account, then the entry is accepted
- `ACC-UC05` [P2] Accounts user handles foreign-currency settlement (ACC-R11, ACC-R12)
  - Given an invoice paid at a different exchange rate, when payments are reconciled, then an exchange gain or loss journal is generated

## manufacturing (MFG) - Bill of materials defining finished goods and component quantities, and work orders that consume raw materials, track operations and produce finished goods.
- **BillOfMaterials**: name, item, item_name, quantity, uom, company, is_active, is_default, with_operations, raw_material_cost, cost_allocation_per, exploded_items, docstatus
- **BOMItem**: item_code, item_name, qty, uom, rate, source_warehouse, is_phantom_item
- **WorkOrder**: name, production_item, bom_no, qty, produced_qty, item_code, sales_order, planned_start_date, planned_end_date, actual_start_date, actual_end_date, status, wip_warehouse, fg_warehouse, batch_size, docstatus
- **WorkOrderOperation**: operation, workstation, time_in_mins, completed_qty, status
- **JobCard**: work_order, operation, workstation, expected_start_date, expected_end_date, status
- States BillOfMaterials: Draft -> Submitted | Cancelled
- States WorkOrder: Draft -> Submitted | Not Started -> In Process | Stock Reserved | Stock Partially Reserved -> Completed | Stopped -> Closed | Cancelled
- `MFG-R01` A Bill of Materials requires a finished-goods item, positive output quantity, unit of measure and company, and component rows with item, quantity and rate or valuation source.
- `MFG-R02` Only one submitted, active BOM is the default for an item at a time; submitting a BOM without an explicit default makes it default when it is the only active one, and cancelling deactivates it and promotes the next default.
- `MFG-R03` BOM explosion expands phantom sub-assemblies into their own components so downstream documents see the full raw-material requirement, unless do_not_explode is set.
- `MFG-R04` Finished-goods cost allocation between the main item and secondary items must total exactly 100 percent, and secondary items cost cannot exceed raw material cost.
- `MFG-R05` A submitted Work Order cannot be raised against an item template, quantity to manufacture must be greater than zero, and batch size cannot be negative.
- `MFG-R06` Work Order submit requires work-in-progress and finished-goods target warehouses and planned dates where the planned end cannot precede the planned start nor the actual end the actual start.
- `MFG-R07` Work Order status is derived: Submitted orders start Not Started, move to In Process or Stock Reserved/Stock Partially Reserved as materials are transferred, become Completed when produced quantity meets the completion rule, and can be Stopped, Closed or Cancelled only through explicit transitions.
- `MFG-R08` Completion may be measured as Manufactured Qty plus Process Loss Qty or Manufactured Qty alone, per the work order setting complete_work_order_based_on.
- `MFG-R09` Materials are transferred against either the Work Order or individual Job Cards per transfer_material_against, and raw-material consumption posts stock ledger entries against the WIP warehouse.
- `MFG-R10` Finished goods requiring batch or serial numbers cannot be produced until the item settings enable batch creation or a serial number series.
- `MFG-R11` A Stopped Work Order cannot be cancelled until it is resumed, and a Closed Work Order cannot be stopped or reopened.
- `MFG-R12` Work Order operations require a positive operation time, and Job Cards track time logs per workstation for labor costing.
- `MFG-R13` A Work Order linked to a sales order updates the order's production linkage, and manufacture-type material requests must be submitted before work orders can be raised from them.
- `MFG-R14` Component quantities in a BOM can be set as percentages of output when the formulation option is enabled, except when producing per operation where rows derive from operation BOMs.
- `MFG-R15` Subcontracted or customer-provided items flagged on BOM rows are excluded from normal raw-material valuation cost allocation.

**Stories:**
- `MFG-UC01` [P1] Production user defines a BOM for a finished good (MFG-R01, MFG-R04)
  - Given a BOM with zero output quantity, when submitted, then validation fails
  - Given secondary items whose cost allocation does not total 100 percent, when validated, then submission is rejected
- `MFG-UC02` [P1] Production user creates and completes a work order (MFG-R05, MFG-R06, MFG-R07, MFG-R08)
  - Given a work order without WIP and FG warehouses, when submitted, then submission is rejected
  - Given produced quantity meeting the completion rule, when status recomputes, then the work order becomes Completed
- `MFG-UC03` [P1] Production user transfers raw materials to the work order (MFG-R09, MFG-R13)
  - Given a submitted work order, when material is transferred against it, then stock ledger entries consume components into the WIP warehouse
- `MFG-UC04` [P2] Production user manages BOM defaults (MFG-R02, MFG-R03)
  - Given two active BOMs for one item, when one is submitted as default, then the other loses default and the item's default_bom points to it
  - Given a BOM with a phantom sub-assembly, when exploded, then component requirements include the sub-assembly's own components
- `MFG-UC05` [P3] Production user stops and resumes a work order (MFG-R11)
  - Given a stopped work order, when cancelled, then cancellation is rejected until the order is resumed

## Non-functional
- `NF01` Financial vouchers post double-entry GL rows on submit and reverse them on cancel; ledger entries are immutable and marked is_cancelled instead of deleted.
- `NF02` Every stock movement posts a Stock Ledger Entry that carries item, warehouse, posting datetime, actual quantity, running quantity-after-transaction, valuation rate and stock value difference.
- `NF03` All monetary amounts are stored in transaction currency plus base company currency fields and converted through the exchange rate captured on the document.
- `NF04` Documents use a three-state lifecycle (docstatus draft, submitted, cancelled) combined with business status fields recomputed from linked quantities and payments.
- `NF05` Authorization is role- and permission-based per company; operations on another company's documents are denied by user permissions.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 60bf98a on the develop branch; coverage is partial and focused on core transactional domains.
- `A02` Frappe framework internals (authentication mechanics, REST API versioning, file storage) are treated as platform services outside the business rules.

## Constraints
- **team**: Frappe Technologies plus the ERPNext open-source community
- **deadline**: na: continuous-release open-source project without fixed deadlines
- **budget_monthly**: na: self-hosted open-source ERP; operators fund their own infrastructure
- **infra_allowed**: ['single server or VM running Python/Frappe with MariaDB', 'Redis for cache, queue and socketio', 'background workers via RQ/RQ Scheduler', 'Node toolchain only for frontend asset builds']
- **infra_forbidden**: ['kubernetes', 'kafka', 'microservices']

## Technical plan
- **backend**: Python application on the Frappe framework (ERPNext as a Frappe app)
- **database**: MariaDB
- **cache_and_queue**: Redis with RQ background workers
- **frontend**: Frappe Desk web client, print formats and portal pages
- **integration**: REST API plus document lifecycle hooks
- `D01` Metadata-driven DocType architecture inside one Frappe app
  - because: NF02 and NF05: fields, permissions and validations are declared per DocType and enforced uniformly per company
  - rejected: hand-written per-entity services
  - accepted_loss: custom behavior needs hooks and client scripts
  - revisit_when: a domain outgrows DocType metadata and needs bespoke storage
- `D02` Immutable ledger and stock entries posted on submit and reversed on cancel
  - because: NF01 and NF02 require auditable GL and SLE rows; nothing is updated in place
  - rejected: mutable balances updated directly
  - accepted_loss: every correction is a reversal plus a new entry
  - revisit_when: never; auditability is a hard requirement
- `D03` Three-state docstatus (draft, submitted, cancelled) plus derived business status
  - because: NF04 separates document state from workflow status recomputed from linked quantities and payments
  - rejected: single free-form status field
  - accepted_loss: status must be recomputed on every linked change
  - revisit_when: a document type needs states outside the docstatus model
- `D04` Role- and permission-based authorization scoped per company
  - because: NF05 denies operations on documents of companies the user cannot access
  - rejected: global role checks without company scoping
  - accepted_loss: every query must filter by permitted companies
  - revisit_when: multi-company deployments need finer grants

## Data model
- **Account**: name: string unique, account_name: string, account_number: string, parent_account: string FK Account, is_group: bool, root_type: enum, account_type: enum, account_currency: string, freeze_account: date, disabled: bool, company: string
  - parent_account -> Account (many-to-one)
  - account -> JournalEntryAccount (one-to-many)
  - account -> Warehouse (one-to-many)
- **JournalEntry**: name: string, voucher_type: enum, posting_date: date, company: string, total_debit: currency, total_credit: currency, accounts: child table, user_remark: text
  - accounts -> JournalEntryAccount (one-to-many)
- **JournalEntryAccount**: account: string FK Account, party_type: string, party: string, debit: currency, debit_in_account_currency: currency, credit: currency, credit_in_account_currency: currency, cost_center: string
  - account -> Account (many-to-one)
  - accounts -> JournalEntry (many-to-one)
- **PaymentEntry**: name: string, payment_type: enum, party_type: string, party: string, paid_from: string, paid_to: string, paid_amount: currency, source_exchange_rate: float, target_exchange_rate: float, references: child table, company: string
  - references -> PaymentEntryReference (one-to-many)
- **PaymentEntryReference**: reference_doctype: string, reference_name: string, total_amount: currency, outstanding_amount: currency, allocated_amount: currency
  - references -> PaymentEntry (many-to-one)
- **SupplierQuotation**: name: string, supplier: string, transaction_date: date, valid_till: date, status: enum, docstatus: int, items: child table, grand_total: currency, company: string
- **PurchaseOrder**: name: string, supplier: string, transaction_date: date, schedule_date: date, status: enum, per_received: percent, per_billed: percent, advance_payment_status: enum, grand_total: currency, company: string
- **PurchaseReceipt**: name: string, supplier: string, posting_date: date, status: enum, per_billed: percent, is_return: bool, return_against: string, items: child table, grand_total: currency, update_stock: bool, company: string
  - return_against -> PurchaseInvoice (many-to-one)
- **PurchaseInvoice**: name: string, supplier: string, posting_date: date, due_date: date, status: enum, outstanding_amount: currency, grand_total: currency, is_return: bool, update_stock: bool, company: string
- **Item**: item_code: string unique, item_name: string, item_group: string, stock_uom: string, is_stock_item: bool, has_variants: bool, variant_of: string FK Item, is_purchase_item: bool, is_sales_item: bool, is_customer_provided_item: bool, has_serial_no: bool, has_batch_no: bool, valuation_method: enum, opening_stock: float, valuation_rate: currency, company: string
  - variant_of -> Item (many-to-one)
  - item_code -> StockLedgerEntry (one-to-many)
  - item_code -> SalesOrderItem (one-to-many)
  - item_code -> BOMItem (one-to-many)
  - item -> BillOfMaterials (one-to-many)
  - item_code -> WorkOrder (one-to-many)
- **ItemUOM**: uom: string, conversion_factor: float
- **Warehouse**: name: string unique, warehouse_name: string, parent_warehouse: string FK Warehouse, is_group: bool, warehouse_type: enum, company: string, account: string FK Account, default_in_transit_warehouse: string, disabled: bool
  - parent_warehouse -> Warehouse (many-to-one)
  - account -> Account (many-to-one)
  - warehouse -> StockLedgerEntry (one-to-many)
- **StockLedgerEntry**: item_code: string FK Item, warehouse: string FK Warehouse, posting_date: datetime, posting_time: time, actual_qty: float, qty_after_transaction: float, valuation_rate: currency, stock_value: currency, stock_value_difference: currency, voucher_type: string, voucher_no: string, is_cancelled: bool, batch_no: string, serial_no: string, serial_and_batch_bundle: string
  - item_code -> Item (many-to-one)
  - warehouse -> Warehouse (many-to-one)
- **MaterialRequest**: name: string, material_request_type: enum, transaction_date: date, schedule_date: date, status: enum, transfer_status: enum, per_ordered: percent, per_received: percent, items: child table, company: string
- **BillOfMaterials**: name: string, item: string FK Item, item_name: string, quantity: float, uom: string, company: string, is_active: bool, is_default: bool, with_operations: bool, raw_material_cost: currency, cost_allocation_per: enum, exploded_items: json, docstatus: int
  - item -> Item (many-to-one)
  - exploded_items -> BOMItem (one-to-many)
  - bom_no -> WorkOrder (one-to-many)
- **BOMItem**: item_code: string FK Item, item_name: string, qty: float, uom: string, rate: currency, source_warehouse: string FK Warehouse, is_phantom_item: bool
  - item_code -> Item (many-to-one)
  - exploded_items -> BillOfMaterials (many-to-one)
- **WorkOrder**: name: string, production_item: string FK Item, bom_no: string FK BillOfMaterials, qty: float, produced_qty: float, item_code: string, sales_order: string FK SalesOrder, planned_start_date: datetime, planned_end_date: datetime, actual_start_date: datetime, actual_end_date: datetime, status: enum, wip_warehouse: string, fg_warehouse: string, batch_size: int, docstatus: int
  - production_item -> Item (many-to-one)
  - bom_no -> BillOfMaterials (many-to-one)
  - sales_order -> SalesOrder (many-to-one)
  - operations -> WorkOrderOperation (one-to-many)
  - work_order -> JobCard (one-to-many)
- **WorkOrderOperation**: operation: string, workstation: string, time_in_mins: float, completed_qty: float, status: enum
  - operations -> WorkOrder (many-to-one)
  - operation -> JobCard (one-to-many)
- **JobCard**: work_order: string FK WorkOrder, operation: string, workstation: string, expected_start_date: datetime, expected_end_date: datetime, status: enum
  - work_order -> WorkOrder (many-to-one)
  - operation -> WorkOrderOperation (many-to-one)
- **Quotation**: name: string, quotation_to: string, party_name: string, transaction_date: date, valid_till: date, status: enum, docstatus: int, items: child table, grand_total: currency, company: string
- **SalesOrder**: name: string, customer: string, transaction_date: date, delivery_date: date, status: enum, delivery_status: enum, billing_status: enum, advance_payment_status: enum, per_delivered: percent, per_billed: percent, grand_total: currency, company: string, coupon_code: string
  - items -> SalesOrderItem (one-to-many)
  - sales_order -> WorkOrder (one-to-many)
- **SalesOrderItem**: item_code: string FK Item, qty: float, delivered_qty: float, billed_amt: currency, sales_order: string FK SalesOrder, delivery_date: date, warehouse: string FK Warehouse, sales_invoice: string
  - sales_order -> SalesOrder (many-to-one)
  - item_code -> Item (many-to-one)
  - warehouse -> Warehouse (many-to-one)
  - sales_invoice -> SalesInvoice (many-to-one)
- **DeliveryNote**: name: string, customer: string, posting_date: date, status: enum, per_billed: percent, is_return: bool, return_against: string, items: child table, grand_total: currency, company: string
  - return_against -> SalesInvoice (many-to-one)
- **SalesInvoice**: name: string, customer: string, posting_date: date, due_date: date, status: enum, outstanding_amount: currency, grand_total: currency, is_return: bool, update_stock: bool, company: string
  - sales_invoice -> SalesOrderItem (one-to-many)

## Contracts
- Contract `document_submit_event` [event] selling -> accounting -> inventory (SEL-R01, SEL-R02, SEL-R03, INV-R01, INV-R02, ACC-R01, ACC-R02)
  - idempotency: submit posts GL and SLE rows once; cancel posts reversal entries marked is_cancelled (NF01, NF02)
  - on_failure: posting failure rolls back the document transaction; nothing is partially posted
- Contract `stock_valuation_job` [job] inventory -> accounting (INV-R03, INV-R04, INV-R05, ACC-R03, ACC-R04)
  - idempotency: SLE rows carry qty_after_transaction and stock_value_difference; recomputation is deterministic
  - on_failure: failed valuation leaves the voucher unsubmitted and retries on next job run
- Contract `payment_allocation_job` [job] accounting -> selling -> buying (ACC-R05, ACC-R06, ACC-R07, SEL-R08, BUY-R08)
  - idempotency: PaymentEntryReference allocated amounts are validated against outstanding_amount before posting
  - on_failure: over-allocation is rejected and the payment entry stays in draft
- Contract `production_order_event` [event] manufacturing -> inventory -> accounting (MFG-R01, MFG-R02, MFG-R03, MFG-R04, INV-R06)
  - idempotency: work order consumption and production post stock entries once per operation completion
  - on_failure: failed material issue blocks the job card until stock is reconciled
- Contract `desk_rest_api` [http] selling -> Frappe Desk client -> Customer portal (SEL-R09, SEL-R10, SEL-R11, SEL-R12)
  - idempotency: REST reads are idempotent; document writes go through the docstatus lifecycle
- Contract `overdue_check_job` [job] selling -> Email server (SEL-R13, SEL-R14, SEL-R15)
  - idempotency: daily overdue scan recomputes status and sends each reminder once per due date
  - on_failure: failed email leaves the status update committed; reminder retries next run

---
Gate status: OK
