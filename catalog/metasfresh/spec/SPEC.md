# Spec (generated; do not edit)

**metasfresh is an open-source ERP (ADempiere fork) for managing sales and purchase orders, invoicing, payments, procurement, products, business partners and stock movements for mid-size companies.**  (size L)

**Users:** admin: System administrator with full access to all documents, configuration and processes; sales_user: Staff creating and processing sales orders, deliveries and customer invoices; purchase_user: Staff managing purchase orders, vendors, receipts and supplier invoices; accountant: Staff managing invoices, payments, allocations, bank statements and accounting postings; warehouse_user: Staff handling material movements, physical inventory and stock reservations; business_partner: External customer or vendor interacting through generated documents, orders and payments; api_client: Integration calling REST API v1/v2 endpoints and service-layer processes

**Scope:** generic document lifecycle engine with statuses, actions, locking and posting hooks; sales and purchase orders with lines, pricing, discounts, payment terms, invoice rules and shipment scheduling; invoices, credit memos, verification sets, due dates, purchase invoice matching and document generation; payments with allocations, payment reservations, online processors, bank statement import and reconciliation; procurement with purchase candidates, requests for quotation, contracts and vendor pricing; product catalog with categories, attributes, price lists, UOM and conversions; business partners with roles, locations, contacts and credit limits; material movements, warehouses, locators and physical inventory

**Out of scope:** full general ledger reporting, tax engine internals, dunning and fixed assets details; manufacturing BOM production orders, work efforts and project management; web UI screens, frontend frameworks and report layouts; EDI formats, e-invoicing legal formats and specific carrier integrations; authentication, user sessions, roles administration internals and permission model details

## documents (DOC) - Generic document engine that drives every transactional document through a shared status machine, actions, locking and accounting posting.
- **IDocument**: docStatus, docAction, processed, posted, documentNo
- **DocumentTableFields**: tableName, docStatusColumn, docActionColumn
- **ILock**: recordRef, owner
- States IDocument: DR -> IP -> CO -> CL | VO | RE | AP | NA | IN | WP | WC
- `DOC-R01` Every transactional document implements the IDocument contract exposing docStatus, docAction, processed and posted flags plus document identifiers.
- `DOC-R02` Document statuses are the shared codes DR (Drafted), IP (In Progress), CO (Completed), CL (Closed), VO (Voided), RE (Reversed), AP (Approved), NA (Not Approved), IN (Invalid), WP (Waiting Payment) and WC (Waiting Confirmation).
- `DOC-R03` Available actions per document are Prepare, Complete, Close, UnClose, Void, ReverseCorrect, ReverseAccrual, ReActivate, Approve, Reject, Invalidate, Unlock and Post, configured per document type.
- `DOC-R04` Completing a document in Drafted or Invalid status first runs prepareIt to reach In Progress, then completeIt; Completed documents are posted when posting applies.
- `DOC-R05` Every processIt call acquires a record-level lock owned by the engine and fails if the document is already locked by another owner.
- `DOC-R06` prepareIt moves the document to In Progress and sets Processed; an invalid document can also be prepared.
- `DOC-R07` Approve and Reject actions set the status to Approved or Not Approved respectively.
- `DOC-R08` VoidIt sets the status to Voided; documents already Reversed follow a dedicated reversal path instead.
- `DOC-R09` ReverseCorrect and ReverseAccrual create reversal documents and mark the original Reversed.
- `DOC-R10` Close and UnClose toggle the Closed status used after completion; Void cannot be applied once Reversed.
- `DOC-R11` After a successful status change the engine posts accounting entries via the Post action or automatically on completion.
- `DOC-R12` ReActivate returns a completed or closed document to an editable state for corrections before reversing.
- `DOC-R13` The DocumentHandler abstraction lets each document type supply its own action implementations while sharing the status machine.

**Stories:**
- `DOC-UC01` [P1] User completes a drafted sales order end to end (DOC-R02, DOC-R04, DOC-R05, DOC-R11)
  - Given a Drafted order, when the user runs Complete, then the engine prepares it to In Progress, completes it and posts it
  - Given the order is already locked by another user, when Complete is requested, then processing fails instead of racing
- `DOC-UC02` [P1] Accountant reverses a completed invoice (DOC-R09, DOC-R10)
  - Given a Completed invoice, when ReverseCorrect is requested, then a reversal document is created and the original becomes Reversed
  - Given a Reversed invoice, when Void is requested, then the void path for reversed documents applies
- `DOC-UC03` [P2] User closes a completed order after deliveries (DOC-R10, DOC-R12)
  - Given a Completed order, when Close is requested, then its status becomes Closed and it can be reopened with UnClose

## orders (ORD) - Sales and purchase orders with lines, pricing, discounts, payment terms, invoice rules, shipment scheduling, order candidates and compensation groups.
- **C_Order**: c_order_id, c_bpartner_id, c_doc_type_id, doc_status, doc_sub_type, is_so_trx, date_ordered, date_promised, grand_total, total_lines, invoice_rule, payment_term_id, delivery_rule, c_payment_id
- **C_OrderLine**: c_orderline_id, c_order_id, m_product_id, qty_entered, qty_delivered, qty_invoiced, price_actual, discount, line_net_amt, qty_reserved, is_invoicable
- **C_OLCand**: c_olcand_id, c_bpartner_id, m_product_id, qty, date_ordered, processed
- **C_OrderSO**: c_orderso_id, c_order_id, description
- **C_CompensationGroup**: c_compensation_group_id, document_no, grand_total
- States C_Order: DR -> IP -> CO -> CL | VO | RE
- `ORD-R01` An order is either a sales order or a purchase order, discriminated by isSOTrx and typed by c_doc_type_id and doc_sub_type.
- `ORD-R02` Order lines carry product, quantities ordered, delivered and invoiced, actual price, discount and line net amount with UOM conversions.
- `ORD-R03` Order candidates (C_OLCand) are unprocessed demand rows that are converted into real orders through async processing.
- `ORD-R04` The invoice_rule field decides when invoices are generated from the order; options are Immediate, AfterDelivery, AfterPick, OrderCompletelyDelivered, CustomerScheduleAfterDelivery or Manual.
- `ORD-R05` Completing an order enqueues an async batch that creates missing shipment schedules for its lines.
- `ORD-R06` Payment terms on the order drive invoice due dates and payment schedules.
- `ORD-R07` A completed order can generate a C_OrderSO document for the customer and reserve quantities through shipment candidates.
- `ORD-R08` Order lines support separate invoicing flags, manual price overrides, manual discounts and per-line payment term overrides.
- `ORD-R09` Compensation group lines model discounts or write-offs grouped under a schema that is calibrated against the order total.
- `ORD-R10` Freight charges and delivery rules contribute additional amounts to the order total.
- `ORD-R11` Orders reference business partner, bill-to and drop-ship partners and locations, plus optional projects, campaigns and activities.
- `ORD-R12` Order totals grand_total and total_lines are maintained by document processing and must balance with their lines.
- `ORD-R13` Document numbers come from document sequences per client and document type.
- `ORD-R14` Orders can be copied or created from templates and purchase proposals through copy-from mechanics.
- `ORD-R15` Completed sales orders trigger downstream invoice candidates according to the invoice rule rather than invoicing immediately in all cases.

**Stories:**
- `ORD-UC01` [P1] Sales user creates and completes a sales order (ORD-R01, ORD-R02, ORD-R04, ORD-R05)
  - Given a drafted sales order with lines, when it is completed, then shipment schedules are enqueued asynchronously and invoice generation follows the order's invoice rule
  - Given a purchase order (isSOTrx false), when created, then it follows the purchase document type and procurement flow
- `ORD-UC02` [P1] Demand is captured as order candidates then converted to orders (ORD-R03)
  - Given unprocessed order candidates for a customer and product, when the async batch runs, then they are converted into sales orders and marked processed
- `ORD-UC03` [P2] User applies an order-level discount via compensation group (ORD-R09)
  - Given a completed order, when a compensation group schema is applied, then discount lines are created and the grand total reflects the calibrated amount
- `ORD-UC04` [P2] Customer receives the order confirmation document (ORD-R07, ORD-R15)
  - Given a completed sales order, when the C_OrderSO document is generated, then it reflects the order lines and the invoice schedule follows the invoice rule
- `ORD-UC05` [P3] User splits an order line for separate invoicing (ORD-R08)
  - Given an order line flagged for separate invoicing, when invoices are generated, then it can be billed independently of sibling lines

## invoices (INV) - Customer and vendor invoices with lines, taxes, payment terms, credit memos, verification sets, due-date handling and purchase invoice matching.
- **C_Invoice**: c_invoice_id, c_bpartner_id, c_doc_type_id, doc_status, is_so_trx, date_invoiced, date_acct, grand_total, total_lines, is_paid, is_partially_paid, due_date, c_payment_term_id, payment_term_id, date_promised, c_order_id, c_charge_id
- **C_InvoiceLine**: c_invoiceline_id, c_invoice_id, c_orderline_id, m_product_id, qty_entered, qty_invoiced, price_actual, line_net_amt, tax_amt, line_total_amt, invoicable_qty_based_on
- **M_MatchInv**: m_matchinv_id, c_invoice_id, c_order_id, match_inv_type
- **C_Invoice_Verification**: c_invoice_verification_id, c_invoice_id, verified
- States C_Invoice: DR -> IP -> CO -> CL | VO | RE
- `INV-R01` An invoice is a sales or purchase document discriminated by isSOTrx and typed by c_doc_type_id, and it links back to its source order and lines.
- `INV-R02` Invoice lines mirror order or delivery lines with product, quantity, price, discount, tax amount and net/total amounts.
- `INV-R03` Invoicable quantity can be based on delivered, ordered or received quantities depending on the line configuration.
- `INV-R04` Invoice due dates are derived from the payment term and promised dates, and can be overridden per invoice.
- `INV-R05` Credit memos are separate document types created from invoices with copied lines and linked via Ref_InvoiceLine_ID; their amounts reduce the customer's balance.
- `INV-R06` IsPaid and IsPartiallyPaid flags reflect allocation coverage of the invoice grand total by payments.
- `INV-R07` Purchase invoices can be matched against orders and receipts through MatchInv records of material or cost type.
- `INV-R08` Invoice verification sets group invoices pending accountant review before they are paid or posted.
- `INV-R09` Invoice totals total_lines and grand_total must equal the sum of lines plus charges and taxes.
- `INV-R10` Invoices support manual discounts, write-offs and adjustment charges applied at header level.
- `INV-R11` Completed invoices post accounting entries; reversing creates a reversal document rather than editing the original.
- `INV-R12` Partial invoicing is supported so an order or delivery can be billed in several invoices until fully invoiced.
- `INV-R13` Invoice candidates are generated automatically from deliveries or orders according to the source document's invoice rule.
- `INV-R14` Vendor invoices can trigger purchase price updates so later orders use the invoiced price.

**Stories:**
- `INV-UC01` [P1] Delivered order produces a customer invoice (INV-R01, INV-R02, INV-R13, ORD-R04)
  - Given a completed order with invoice rule AfterDelivery, when the delivery is completed, then an invoice candidate is created for the delivered quantities
  - Given the invoice candidate, when it is completed, then lines carry product, quantity, price and tax amounts
- `INV-UC02` [P1] Customer returns goods and receives a credit memo (INV-R05, INV-R06)
  - Given a completed sales invoice, when a credit memo is created from it, then lines are copied with a credit memo reason and linked to the original lines
  - Given payments allocated to the original invoice, when the credit memo is applied, then paid status reflects the net balance
- `INV-UC03` [P1] Accountant verifies pending invoices before payment (INV-R08, INV-R06)
  - Given invoices in a verification set, when the accountant marks them verified, then they become eligible for payment allocation
- `INV-UC04` [P2] Purchase user matches a vendor invoice to the order (INV-R07, PRC-R07)
  - Given a vendor invoice and its purchase order, when matching runs, then MatchInv records compare ordered, received and invoiced amounts for material and cost
- `INV-UC05` [P2] Order is invoiced in two partial invoices (INV-R12, INV-R03)
  - Given an order line with quantity 10, when two invoices bill 6 and 4 units, then invoiced quantities accumulate until fully billed

## payments (PMT) - Customer and vendor payments with allocations to invoices, payment reservations, online payment processors, bank statement import and reconciliation.
- **C_Payment**: c_payment_id, c_bpartner_id, c_currency_id, pay_amt, is_receipt, is_allocated, is_reconciled, is_prepayment, is_online, is_online_approved, over_under_amt, payment_reference, date_trx, date_acct, c_bankstatementline_id
- **C_PaymentAllocate**: c_paymentallocate_id, c_payment_id, c_invoice_id, amount, invoice_amt, remaining_amt, write_off_amt, discount_amt, over_under_amt
- **C_Payment_Reservation**: c_payment_reservation_id, payment_status, amount, reservation_date
- **C_BankStatementLine**: c_bankstatementline_id, c_bankstatement_id, stmtamt, trxtype, c_payment_id
- States C_Payment_Reservation: W -> A -> C | V
- `PMT-R01` A payment is a receipt from a customer or a payment to a vendor discriminated by isReceipt and the document type direction.
- `PMT-R02` Payment amounts pay_amt are stored in the payment currency with conversion rates applied where needed.
- `PMT-R03` Payments are allocated to invoices through C_PaymentAllocate rows carrying amount, invoice amount, remaining amount, write-off, discount and over/under amounts.
- `PMT-R04` IsAllocated, IsReconciled and IsPrepayment flags summarize the payment's allocation and reconciliation state.
- `PMT-R05` Over/under payments record the difference in over_under_amt and can be written off or carried as credit.
- `PMT-R06` Payment reservations follow WAITING_PAYER_APPROVAL -> APPROVED_BY_PAYER -> COMPLETED, or VOIDED when rejected.
- `PMT-R07` Online payments capture through payment processors (PayPal, SEPA, SumUp, Revolut, ESR) and carry authorization codes and online approval flags.
- `PMT-R08` Bank statement lines import external transactions and can be matched to payments for reconciliation.
- `PMT-R09` Payments can reference orders, invoices, payment batches, projects and campaigns for traceability.
- `PMT-R10` Payment allocation respects invoice direction; a receipt cannot be allocated to a purchase invoice of the opposite direction.
- `PMT-R11` Completed payments post accounting entries and can be reversed through the document engine.
- `PMT-R12` Payment terms and payment schedules on orders and invoices determine due dates and expected payment timing.
- `PMT-R13` Auto-allocation can distribute an incoming payment across open invoices of the same partner.

**Stories:**
- `PMT-UC01` [P1] Accountant records a customer payment and allocates it to invoices (PMT-R01, PMT-R03, PMT-R04, INV-R06)
  - Given an open customer invoice, when a receipt payment is created and allocated, then a C_PaymentAllocate row links payment to invoice and invoice paid flags update
  - Given a payment larger than the invoice, when allocated, then remaining amount stays available for other invoices or credit
- `PMT-UC02` [P1] Customer pays online through a payment processor (PMT-R06, PMT-R07)
  - Given a payment reservation waiting for payer approval, when the customer approves it, then it becomes APPROVED_BY_PAYER and the processor captures the payment
  - Given the payer rejects, when the reservation is processed, then it becomes VOIDED
- `PMT-UC03` [P1] Accountant imports a bank statement and reconciles payments (PMT-R08, PMT-R04)
  - Given an imported bank statement with lines, when lines are matched to payments, then the matched payments become reconciled
- `PMT-UC04` [P2] System auto-allocates an incoming payment across open invoices (PMT-R13, PMT-R10)
  - Given a customer with several open invoices, when auto-allocation runs, then the payment is distributed across them respecting document direction
- `PMT-UC05` [P2] Vendor payment is made against a purchase invoice (PMT-R01, PMT-R03, INV-R07)
  - Given an approved purchase invoice, when a vendor payment is allocated, then the invoice balance decreases and the payment posts to accounting

## procurement (PRC) - Procurement of goods and services through purchase candidates, aggregated purchase orders, requests for quotation, vendor contracts and price updates.
- **C_Order**: c_order_id, is_so_trx, c_bpartner_id, doc_status, grand_total
- **C_OrderLine**: c_orderline_id, c_order_id, m_product_id, qty_entered, price_actual, is_invoicable
- **PMM_PurchaseCandidate**: purchase_candidate_id, m_product_id, c_bpartner_id, qty, date_needed
- **C_RfQ**: c_rfq_id, c_bpartner_id, date_rfq, description
- **C_RfQLine**: c_rfqlined_id, c_rfq_id, m_product_id, qty
- **PMM_RfQResponse**: pmm_rfqresponse_id, c_rfq_id, price, lead_time
- **ProcurementContract**: procurement_contract_id, c_bpartner_id, m_product_id, valid_from, valid_to, price
- States C_Order: DR -> IP -> CO -> CL | VO | RE
- `PRC-R01` Purchase orders are C_Order documents with isSOTrx false, typed by purchase document sub types.
- `PRC-R02` Purchase candidates aggregate material demand per product and vendor into planned purchase quantities with needed-by dates.
- `PRC-R03` OrdersGenerator turns aggregated purchase candidates into purchase orders grouped by vendor and delivery constraints.
- `PRC-R04` Requests for quotation (C_RfQ/C_RfQLine) collect vendor offers which are published back as RfQ responses with prices and lead times.
- `PRC-R05` Procurement contracts bind a vendor, product and validity window to an agreed price used by later orders.
- `PRC-R06` Flatrate terms can be converted into procurement contracts covering recurring services or goods.
- `PRC-R07` Completed vendor invoices can update the vendor price for a product so future purchase orders use the invoiced price.
- `PRC-R08` Purchase order lines carry vendor-specific product references, quantities, prices and invoicing flags like sales orders.
- `PRC-R09` Vendor business partners are flagged IsVendor and carry payment terms and locations used by procurement documents.
- `PRC-R10` Purchase orders follow the same document engine lifecycle and locking rules as sales orders.
- `PRC-R11` Order candidates and purchase candidates share demand sources such as sales orders, forecasts and manual entries.
- `PRC-R12` Received quantities on purchase orders drive invoice matching and payment scheduling for vendor invoices.

**Stories:**
- `PRC-UC01` [P1] Buyer creates a purchase order for a vendor (PRC-R01, PRC-R08, ORD-R02)
  - Given a vendor flagged IsVendor, when a purchase order is created with lines, then it is a C_Order with isSOTrx false and normal order line fields
  - Given the order is completed, when fulfillment starts, then it follows the shared document lifecycle for receiving and invoicing
- `PRC-UC02` [P1] System aggregates demand into purchase candidates and generates orders (PRC-R02, PRC-R03)
  - Given material demand from sales orders and forecasts, when candidates are aggregated, then planned quantities per product and vendor are computed
  - Given candidates for one vendor, when orders are generated, then purchase orders group the lines by vendor and needed date
- `PRC-UC03` [P2] Buyer runs an RfQ and selects vendor responses (PRC-R04)
  - Given an RfQ with lines for several vendors, when responses arrive, then each response carries price and lead time for comparison
- `PRC-UC04` [P2] Buyer uses a procurement contract price on a new order (PRC-R05, PRC-R06)
  - Given an active contract for a vendor and product inside its validity window, when a purchase order is priced, then the contract price applies
- `PRC-UC05` [P3] Vendor invoice updates the product vendor price (PRC-R07)
  - Given a completed vendor invoice with a different price, when it posts, then the vendor price for that product is updated for future orders

## catalog (CAT) - Product master data with categories, attributes, price lists, UOM conversions, BOMs and vendor product links.
- **M_Product**: m_product_id, sku, name, description, c_uom_id, m_product_category_id, product_type, is_purchased, is_sold, is_stocked
- **M_Product_Category**: product_category_id, name, parent_id
- **M_PriceList**: m_pricelist_id, name, c_currency_id, is_so_price_list, is_pur_price_list
- **M_PriceList_Version**: m_pricelist_version_id, m_pricelist_id, valid_from, valid_to
- **M_ProductPrice**: m_productprice_id, m_pricelist_version_id, product_id, price
- **C_UOM**: c_uom_id, uom_type, std_precision
- **C_UOM_Conversion**: c_uom_id, c_uom_to_id, convert_rate
- **M_Attribute**: m_attribute_id, name
- **M_AttributeSetInstance**: m_attributesetinstance_id, m_attribute_set_id, description, lot
- `CAT-R01` Products carry a value (SKU), name, description, UOM and a product class distinguishing items, services and charges.
- `CAT-R02` Product categories form a tree through parent_id and feed accounting and tax category defaults.
- `CAT-R03` Products flag whether they are purchased, sold and stocked, controlling which documents they can appear in.
- `CAT-R04` Price lists are versioned by validity windows and flagged for sales or purchase use per currency.
- `CAT-R05` Product prices live inside a price list version and resolve per product for order and invoice pricing.
- `CAT-R06` UOM conversions define rates between units so quantities convert between product, business partner and order UOMs.
- `CAT-R07` Product attributes and attribute set instances model configurable variants such as size or color chosen at order or invoice line time.
- `CAT-R08` Vendor-specific product links map internal products to supplier product codes and prices.
- `CAT-R09` Bill of materials (M_Product_BOM) define component products and quantities used by manufacturing and kits.
- `CAT-R10` Product tax categories determine how VAT and sales tax apply on orders and invoices.
- `CAT-R11` Product flags control shipping, warranty, gift card and hierarchy behavior used by documents.
- `CAT-R12` Stock availability per product and warehouse is derived from completed material movements rather than stored on the product.

**Stories:**
- `CAT-UC01` [P1] Sales user sells a configured product variant (CAT-R01, CAT-R07)
  - Given a product with an attribute set, when a variant instance is selected, then the order line stores the attribute set instance
- `CAT-UC02` [P1] System prices an order line from the price list (CAT-R04, CAT-R05)
  - Given a product and a sales price list, when an order is priced inside a valid version window, then the version's price applies
- `CAT-UC03` [P2] Buyer maps a vendor product to internal product (CAT-R08, PRC-R08)
  - Given a vendor product code, when linked to an internal product, then purchase orders can reference both identifiers
- `CAT-UC04` [P2] User converts quantities between UOMs (CAT-R06)
  - Given a product UOM and an order UOM, when quantities are converted, then the conversion rate produces the ordered quantity
- `CAT-UC05` [P3] Planner views product availability (CAT-R12)
  - Given a product, when stock is queried, then on-hand quantities per warehouse reflect completed movements

## partners (PTY) - Business partners (customers, vendors, employees) with role flags, locations, contacts, addresses, payment terms and credit limits.
- **C_BPartner**: c_bpartner_id, name, name2, description, is_customer, is_vendor, is_employee, is_pay_to_user, is_user, c_credit_limit_id, c_tax_id_id, tax_id
- **C_BPartner_Location**: c_bpartner_location_id, c_bpartner_id, address1, address2, city, postal, country_id, c_region_id, c_country_id
- **C_BP_User**: c_bp_user_id, c_bpartner_id, ad_user_id, isvalidated
- **C_BPartner_Contact**: c_bpartner_contact_id, c_bpartner_id, name, email, phone
- **C_PaymentTerm**: c_paymentterm_id, name, num_days, discount_days, discount_percent
- `PTY-R01` A business partner is one record serving customer, vendor and employee roles through IsCustomer, IsVendor and IsEmployee flags.
- `PTY-R02` Partners have a name, optional second name, description and tax identifiers used on documents.
- `PTY-R03` Locations (C_BPartner_Location) store structured addresses per partner used for bill-to, ship-to and drop-ship.
- `PTY-R04` Contacts link partners to persons with name, email and phone for document communication.
- `PTY-R05` Payment terms per partner define net days, discount days and discount percent applied on invoices.
- `PTY-R06` Credit limits restrict how much open balance a customer partner may accumulate.
- `PTY-R07` Users can be linked to partners so a partner doubles as a login identity for self-service.
- `PTY-R08` Partner sales representative assignments route orders and commissions to sales staff.
- `PTY-R09` Partner tax ID and VAT identifiers determine tax calculation and reporting on invoices.
- `PTY-R10` Partner attributes store custom fields validated per partner role.
- `PTY-R11` Customer and vendor flags control which document types a partner can appear in on orders, invoices and payments.
- `PTY-R12` Partner hierarchies and groups allow consolidating addresses and payment terms across related entities.

**Stories:**
- `PTY-UC01` [P1] Sales user registers a new customer with addresses and terms (PTY-R01, PTY-R03, PTY-R05)
  - Given a new customer, when it is created with IsCustomer, then bill-to and ship-to locations can be attached for documents
  - Given the partner has net-30 payment terms, when invoices are issued, then due dates derive from those terms
- `PTY-UC02` [P1] Buyer registers a vendor for procurement (PTY-R01, PTY-R11, PRC-R09)
  - Given a new supplier, when it is flagged IsVendor, then it becomes selectable on purchase orders and vendor invoices
- `PTY-UC03` [P2] Customer logs in through linked user account (PTY-R07)
  - Given a partner with a linked validated user, when the user logs in, then self-service documents are visible for that partner
- `PTY-UC04` [P2] Accountant checks customer credit before approving large order (PTY-R06)
  - Given a customer near its credit limit, when a new order is evaluated, then open balance plus order total determines availability

## inventory (STK) - Warehouse and locator stock model with material movements, reservations, physical inventory counts and replenishment flags.
- **M_Movement**: m_movement_id, m_warehouse_id, m_locator_id, m_locator_to_id, m_inout_id, movement_date, doc_status, processed, posted
- **M_MovementLine**: m_movementline_id, m_movement_id, m_product_id, m_attributesetinstance_id, movement_qty, c_uom_id
- **M_Warehouse**: m_warehouse_id, name, is_issue_warehouse, is_picking_warehouse, is_drop_ship_warehouse, is_receive_as_source_hu
- **M_Locator**: m_locator_id, name, is_default
- **M_Inventory**: m_inventory_id, m_warehouse_id, date_last_inventory, is_default, doc_status
- **M_InventoryLine**: m_inventoryline_id, m_inventory_id, m_product_id, qty_on_hand, target_qty, confirmed_qty
- States M_Movement: DR -> IP -> CO | VO | RE
- `STK-R01` Material movements record stock changes per product between source and destination locators inside warehouses.
- `STK-R02` Movement lines carry product, attribute set instance, quantity and UOM for each moved item.
- `STK-R03` Movements link to their business source such as an in/out delivery, inventory count or manual adjustment.
- `STK-R04` Completing a movement posts quantities to stock; voiding reverses the effect without editing lines.
- `STK-R05` Warehouses are typed by purpose; issue, picking, drop-ship and quality return warehouses route stock differently.
- `STK-R06` Each warehouse has locators; the default locator receives unassigned stock.
- `STK-R07` Physical inventory counts (M_Inventory/M_InventoryLine) compare qty_on_hand with target_qty and record confirmed_qty.
- `STK-R08` Reservations hold quantities for orders and shipments so available stock excludes committed amounts.
- `STK-R09` Products flagged IsStocked require stock handling; services and charges bypass movements.
- `STK-R10` Drop-ship warehouses support direct vendor-to-customer flows without stocking goods.
- `STK-R11` Movement posting errors are captured in PostingError_Issue_ID for corrective action.
- `STK-R12` Serial numbers and attribute instances ensure traceability of specific stock units.

**Stories:**
- `STK-UC01` [P1] Warehouse user completes a goods receipt movement (STK-R01, STK-R02, STK-R04)
  - Given a receipt movement with lines, when it is completed, then stock quantities increase at the destination locator
  - Given the movement is voided, when the void is processed, then the stock effect is reversed
- `STK-UC02` [P1] Warehouse user counts physical inventory (STK-R07)
  - Given an inventory count document, when lines record on-hand and target quantities, then confirmed quantities drive adjustment movements
- `STK-UC03` [P2] Sales order reserves stock for picking (STK-R08, STK-R09)
  - Given an order for a stocked product, when quantities are reserved, then available stock decreases until shipment or release
- `STK-UC04` [P2] Drop-ship order bypasses warehouse stock (STK-R10)
  - Given a drop-ship product on an order, when fulfilled, then goods ship directly from vendor without entering stock
- `STK-UC05` [P3] Admin configures warehouse roles (STK-R05, STK-R06)
  - Given a new warehouse, when it is flagged as picking or drop-ship, then routing rules apply to its movements

## Non-functional
- `NF01` Monetary amounts are BigDecimal values in the document currency with per-line and header totals recomputed by document processes.
- `NF02` Every document action acquires a record lock and fails if the document is already locked, preventing concurrent processing.
- `NF03` Documents carry AD_Client_ID and AD_Org_ID for tenant and organization scoping on every transactional row.
- `NF04` Multi-record document operations run inside database transactions and rollback on failure.
- `NF05` Document status transitions are governed by DocAction options per document type; invalid actions are rejected by the engine.
- `NF06` Status codes are shared reference values (DR, IP, CO, CL, VO, RE, AP, NA, IN, WP, WC) reused across all document types.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream metasfresh/metasfresh at commit 730c3fe79f8d71a9426e6059846c38238ea3d5d0 on branch new_dawn_uat.
- `A02` Coverage is partial and targets the core business documents (orders, invoices, payments, procurement, products, partners, inventory); manufacturing, projects and GL reporting are out of scope.
- `A03` Status and DocAction values follow the shared ADempiere document engine; per-document-type allowed actions come from C_DocType configuration.

## Constraints
- **team**: na: open-source ERP maintained by metasfresh GmbH and community contributors
- **deadline**: na: continuous product releases, no fixed delivery deadline
- **budget_monthly**: na: on-premise/self-hosted ERP; infrastructure spend is customer-defined
- **infra_allowed**: ['postgresql', 'oracle database (adempiere heritage)', 'jvm application servers', 'rabbitmq for async processing', 'elasticsearch for search']
- **infra_forbidden**: []

## Technical plan
- **backend**: Java multi-module Maven build (de.metas.* modules) on a J2EE-style application server
- **database**: PostgreSQL primary; Oracle supported through ADempiere heritage
- **api**: REST API v1/v2 plus service-layer processes
- **async**: RabbitMQ-backed async processors and scheduled jobs for candidates and schedules
- **search**: Elasticsearch for full-text search
- **frontend**: Swing/ZK web UI (out of spec scope)
- `D01` One document engine drives all transactional documents through shared DocStatus codes and per-type DocActions
  - because: DOC-R01 to DOC-R13 and NF02/NF05 require uniform status, locking and posting behavior across orders, invoices, payments and movements.
  - rejected: Per-document bespoke state machines would duplicate locking, posting and reversal logic.
  - accepted_loss: The engine must accommodate every document type's quirks through the DocumentHandler abstraction.
  - revisit_when: A document type cannot be expressed through the DocumentHandler contract.
- `D02` Sales and purchase orders share C_Order discriminated by the isSOTrx flag
  - because: ORD-R01 and PRC-R01 unify both directions so lines, totals and document actions behave identically.
  - rejected: Separate SO and PO tables would fork the document engine behavior.
  - accepted_loss: Every order query must filter on the direction flag.
  - revisit_when: Reporting or compliance needs a cleaner directional separation.
- `D03` Order completion enqueues async work (shipment schedules, invoice candidates) instead of invoicing synchronously
  - because: ORD-R05 and INV-R13 decouple completion from downstream documents; the invoice_rule field controls timing.
  - rejected: Synchronous invoice creation on completion cannot express AfterDelivery or OrderCompletelyDelivered rules.
  - accepted_loss: Invoices appear eventually, not atomically with order completion.
  - revisit_when: A business flow requires guaranteed synchronous invoicing.
- `D04` Every transactional row carries AD_Client_ID and AD_Org_ID for tenant and organization scoping (NF03)

## Data model
- **M_Product**: m_product_id: int pk, sku: string unique, name: string, description: text, c_uom_id: int fk, m_product_category_id: int fk, product_type: enum item|service|charge, is_purchased: boolean, is_sold: boolean, is_stocked: boolean
  - m_product_category_id -> M_Product_Category (many-to-one)
  - c_uom_id -> C_UOM (many-to-one)
  - product_id -> M_ProductPrice (one-to-many)
  - m_product_id -> M_MovementLine (one-to-many)
  - m_product_id -> C_OrderLine (one-to-many)
  - m_product_id -> C_InvoiceLine (one-to-many)
  - m_product_id -> PMM_PurchaseCandidate (one-to-many)
- **M_Product_Category**: product_category_id: int pk, name: string, parent_id: int fk nullable
  - parent_id -> M_Product_Category (many-to-one)
  - m_product_category_id -> M_Product (one-to-many)
- **M_PriceList**: m_pricelist_id: int pk, name: string, c_currency_id: int fk, is_so_price_list: boolean, is_pur_price_list: boolean
  - m_pricelist_id -> M_PriceList_Version (one-to-many)
- **M_PriceList_Version**: m_pricelist_version_id: int pk, m_pricelist_id: int fk, valid_from: date, valid_to: date nullable
  - m_pricelist_id -> M_PriceList (many-to-one)
  - m_pricelist_version_id -> M_ProductPrice (one-to-many)
- **M_ProductPrice**: m_productprice_id: int pk, m_pricelist_version_id: int fk, product_id: int fk, price: decimal
  - m_pricelist_version_id -> M_PriceList_Version (many-to-one)
  - product_id -> M_Product (many-to-one)
- **C_UOM**: c_uom_id: int pk, uom_type: string, std_precision: int
  - c_uom_id -> M_Product (one-to-many)
  - c_uom_id -> C_UOM_Conversion (one-to-many)
  - c_uom_to_id -> C_UOM_Conversion (one-to-many)
- **C_UOM_Conversion**: c_uom_id: int fk, c_uom_to_id: int fk, convert_rate: decimal
  - c_uom_id -> C_UOM (many-to-one)
  - c_uom_to_id -> C_UOM (many-to-one)
- **M_Attribute**: m_attribute_id: int pk, name: string
  - m_attribute_set_id -> M_AttributeSetInstance (one-to-many)
- **M_AttributeSetInstance**: m_attributesetinstance_id: int pk, m_attribute_set_id: int fk, description: string, lot: string
  - m_attribute_set_id -> M_Attribute (many-to-one)
  - m_attributesetinstance_id -> M_MovementLine (one-to-many)
- **IDocument**: docStatus: enum, docAction: enum, processed: boolean, posted: boolean, documentNo: string
- **DocumentTableFields**: tableName: string, docStatusColumn: string, docActionColumn: string
- **ILock**: recordRef: string, owner: string
- **M_Movement**: m_movement_id: int pk, m_warehouse_id: int fk, m_locator_id: int fk, m_locator_to_id: int fk, m_inout_id: int fk, movement_date: date, doc_status: enum, processed: boolean, posted: boolean
  - m_warehouse_id -> M_Warehouse (many-to-one)
  - m_locator_id -> M_Locator (many-to-one)
  - m_locator_to_id -> M_Locator (many-to-one)
  - m_movement_id -> M_MovementLine (one-to-many)
- **M_MovementLine**: m_movementline_id: int pk, m_movement_id: int fk, m_product_id: int fk, m_attributesetinstance_id: int fk, movement_qty: decimal, c_uom_id: int fk
  - m_movement_id -> M_Movement (many-to-one)
  - m_product_id -> M_Product (many-to-one)
  - m_attributesetinstance_id -> M_AttributeSetInstance (many-to-one)
  - c_uom_id -> C_UOM (many-to-one)
- **M_Warehouse**: m_warehouse_id: int pk, name: string, is_issue_warehouse: boolean, is_picking_warehouse: boolean, is_drop_ship_warehouse: boolean, is_receive_as_source_hu: boolean
  - m_warehouse_id -> M_Movement (one-to-many)
  - m_warehouse_id -> M_Inventory (one-to-many)
- **M_Locator**: m_locator_id: int pk, name: string, is_default: boolean
  - m_locator_id -> M_Movement (one-to-many)
- **M_Inventory**: m_inventory_id: int pk, m_warehouse_id: int fk, date_last_inventory: date, is_default: boolean, doc_status: enum
  - m_warehouse_id -> M_Warehouse (many-to-one)
  - m_inventory_id -> M_InventoryLine (one-to-many)
- **M_InventoryLine**: m_inventoryline_id: int pk, m_inventory_id: int fk, m_product_id: int fk, qty_on_hand: decimal, target_qty: decimal, confirmed_qty: decimal
  - m_inventory_id -> M_Inventory (many-to-one)
  - m_product_id -> M_Product (many-to-one)
- **C_Invoice**: c_invoice_id: int pk, c_bpartner_id: int fk, c_doc_type_id: int fk, doc_status: enum, is_so_trx: boolean, date_invoiced: date, date_acct: date, grand_total: decimal, total_lines: decimal, is_paid: boolean, is_partially_paid: boolean, due_date: date, c_payment_term_id: int fk, payment_term_id: int fk, date_promised: date, c_order_id: int fk nullable, c_charge_id: int fk
  - c_bpartner_id -> C_BPartner (many-to-one)
  - payment_term_id -> C_PaymentTerm (many-to-one)
  - c_order_id -> C_Order (many-to-one)
  - c_invoice_id -> C_InvoiceLine (one-to-many)
  - c_invoice_id -> C_PaymentAllocate (one-to-many)
  - c_invoice_id -> M_MatchInv (one-to-many)
  - c_invoice_id -> C_Invoice_Verification (one-to-many)
- **C_InvoiceLine**: c_invoiceline_id: int pk, c_invoice_id: int fk, c_orderline_id: int fk, m_product_id: int fk, qty_entered: decimal, qty_invoiced: decimal, price_actual: decimal, line_net_amt: decimal, tax_amt: decimal, line_total_amt: decimal, invoicable_qty_based_on: string
  - c_invoice_id -> C_Invoice (many-to-one)
  - c_orderline_id -> C_OrderLine (many-to-one)
  - m_product_id -> M_Product (many-to-one)
- **M_MatchInv**: m_matchinv_id: int pk, c_invoice_id: int fk, c_order_id: int fk, match_inv_type: enum material|cost
  - c_invoice_id -> C_Invoice (many-to-one)
  - c_order_id -> C_Order (many-to-one)
- **C_Invoice_Verification**: c_invoice_verification_id: int pk, c_invoice_id: int fk, verified: boolean
  - c_invoice_id -> C_Invoice (many-to-one)
- **C_Order**: c_order_id: int pk, c_bpartner_id: int fk, c_doc_type_id: int fk, doc_status: enum, doc_sub_type: string, is_so_trx: boolean, date_ordered: date, date_promised: date, grand_total: decimal, total_lines: decimal, invoice_rule: enum, payment_term_id: int fk, delivery_rule: string, c_payment_id: int fk nullable
  - c_bpartner_id -> C_BPartner (many-to-one)
  - payment_term_id -> C_PaymentTerm (many-to-one)
  - c_payment_id -> C_Payment (many-to-one)
  - c_order_id -> C_OrderLine (one-to-many)
  - c_bpartner_id -> C_OLCand (one-to-many)
  - c_order_id -> C_Invoice (one-to-many)
  - c_order_id -> C_OrderSO (one-to-many)
- **C_OrderLine**: c_orderline_id: int pk, c_order_id: int fk, m_product_id: int fk, qty_entered: decimal, qty_delivered: decimal, qty_invoiced: decimal, price_actual: decimal, discount: decimal, line_net_amt: decimal, qty_reserved: decimal, is_invoicable: boolean
  - c_order_id -> C_Order (many-to-one)
  - m_product_id -> M_Product (many-to-one)
  - c_orderline_id -> C_InvoiceLine (one-to-many)
- **C_OLCand**: c_olcand_id: int pk, c_bpartner_id: int fk, m_product_id: int fk, qty: decimal, date_ordered: date, processed: boolean
  - c_bpartner_id -> C_BPartner (many-to-one)
  - m_product_id -> M_Product (many-to-one)
- **C_OrderSO**: c_orderso_id: int pk, c_order_id: int fk, description: string
  - c_order_id -> C_Order (many-to-one)
- **C_CompensationGroup**: c_compensation_group_id: int pk, document_no: string, grand_total: decimal
- **C_BPartner**: c_bpartner_id: int pk, name: string, name2: string, description: string, is_customer: boolean, is_vendor: boolean, is_employee: boolean, is_pay_to_user: boolean, is_user: boolean, c_credit_limit_id: int fk, c_tax_id_id: int fk, tax_id: string
  - c_bpartner_id -> C_BPartner_Location (one-to-many)
  - c_bpartner_id -> C_BP_User (one-to-many)
  - c_bpartner_id -> C_BPartner_Contact (one-to-many)
  - c_bpartner_id -> C_Order (one-to-many)
  - c_bpartner_id -> C_Invoice (one-to-many)
  - c_bpartner_id -> C_Payment (one-to-many)
  - c_bpartner_id -> PMM_PurchaseCandidate (one-to-many)
- **C_BPartner_Location**: c_bpartner_location_id: int pk, c_bpartner_id: int fk, address1: string, address2: string, city: string, postal: string, country_id: int fk, c_region_id: int fk, c_country_id: int fk
  - c_bpartner_id -> C_BPartner (many-to-one)
- **C_BP_User**: c_bp_user_id: int pk, c_bpartner_id: int fk, ad_user_id: int fk, isvalidated: boolean
  - c_bpartner_id -> C_BPartner (many-to-one)
- **C_BPartner_Contact**: c_bpartner_contact_id: int pk, c_bpartner_id: int fk, name: string, email: string, phone: string
  - c_bpartner_id -> C_BPartner (many-to-one)
- **C_PaymentTerm**: c_paymentterm_id: int pk, name: string, num_days: int, discount_days: int, discount_percent: decimal
  - payment_term_id -> C_Order (one-to-many)
  - payment_term_id -> C_Invoice (one-to-many)
- **C_Payment**: c_payment_id: int pk, c_bpartner_id: int fk, c_currency_id: int fk, pay_amt: decimal, is_receipt: boolean, is_allocated: boolean, is_reconciled: boolean, is_prepayment: boolean, is_online: boolean, is_online_approved: boolean, over_under_amt: decimal, payment_reference: string, date_trx: date, date_acct: date, c_bankstatementline_id: int fk nullable
  - c_bpartner_id -> C_BPartner (many-to-one)
  - c_bankstatementline_id -> C_BankStatementLine (many-to-one)
  - c_payment_id -> C_PaymentAllocate (one-to-many)
  - c_payment_id -> C_Order (one-to-many)
- **C_PaymentAllocate**: c_paymentallocate_id: int pk, c_payment_id: int fk, c_invoice_id: int fk, amount: decimal, invoice_amt: decimal, remaining_amt: decimal, write_off_amt: decimal, discount_amt: decimal, over_under_amt: decimal
  - c_payment_id -> C_Payment (many-to-one)
  - c_invoice_id -> C_Invoice (many-to-one)
- **C_Payment_Reservation**: c_payment_reservation_id: int pk, payment_status: enum, amount: decimal, reservation_date: date
- **C_BankStatementLine**: c_bankstatementline_id: int pk, c_bankstatement_id: int fk, stmtamt: decimal, trxtype: string, c_payment_id: int fk nullable
  - c_payment_id -> C_Payment (many-to-one)
- **PMM_PurchaseCandidate**: purchase_candidate_id: int pk, m_product_id: int fk, c_bpartner_id: int fk, qty: decimal
  - m_product_id -> M_Product (many-to-one)
  - c_bpartner_id -> C_BPartner (many-to-one)
- **C_RfQ**: c_rfq_id: int pk, c_bpartner_id: int fk, date_rfq: date, description: string
  - c_bpartner_id -> C_BPartner (many-to-one)
  - c_rfq_id -> C_RfQLine (one-to-many)
  - c_rfq_id -> PMM_RfQResponse (one-to-many)
- **C_RfQLine**: c_rfqlined_id: int pk, c_rfq_id: int fk, m_product_id: int fk, qty: decimal
  - c_rfq_id -> C_RfQ (many-to-one)
  - m_product_id -> M_Product (many-to-one)
- **PMM_RfQResponse**: pmm_rfqresponse_id: int pk, c_rfq_id: int fk, price: decimal, lead_time: int
  - c_rfq_id -> C_RfQ (many-to-one)
- **ProcurementContract**: procurement_contract_id: int pk, c_bpartner_id: int fk, m_product_id: int fk, valid_from: date, valid_to: date, price: decimal
  - c_bpartner_id -> C_BPartner (many-to-one)
  - m_product_id -> M_Product (many-to-one)

## Contracts
- Contract `document_processing` [http] documents -> orders -> invoices -> payments -> procurement -> inventory (DOC-R01, DOC-R02, DOC-R03, DOC-R04, DOC-R05, DOC-R06, DOC-R11, DOC-R13)
  - idempotency: Every processIt call acquires a record-level lock and fails when the document is already locked; repeated calls on a finalized document are rejected
- Contract `order_completion_async` [job] orders -> invoices -> inventory (ORD-R03, ORD-R04, ORD-R05, ORD-R15, INV-R13)
  - idempotency: Order candidates and shipment schedules are created idempotently per order line; completed orders are not reprocessed
  - on_failure: Failed async batches are recorded by the async processor and retried per configuration; order completion itself is not rolled back
- Contract `payment_allocation` [http] payments -> invoices (PMT-R03, PMT-R04, PMT-R10, PMT-R13, INV-R06)
  - idempotency: Allocations are rows with amount, invoice amount, remaining, write-off, discount and over/under components; paid flags derive from coverage
- Contract `online_payment_reservation` [http] payment-processors -> payments (PMT-R06, PMT-R07)
  - idempotency: Reservations follow WAITING_PAYER_APPROVAL to APPROVED_BY_PAYER to COMPLETED or VOIDED; online approvals carry authorization codes
- Contract `bank_statement_import` [http] bank-statements -> payments (PMT-R08, PMT-R13)
  - idempotency: Imported statement lines are matched to payments for reconciliation; matched lines link via c_payment_id
- Contract `purchase_demand_aggregation` [event] orders -> procurement (PRC-R02, PRC-R03, PRC-R11)
  - idempotency: Purchase candidates aggregate demand per product and vendor; re-aggregation updates planned quantities rather than duplicating orders
  - on_failure: Failed aggregation leaves candidates unprocessed until the next async run; no purchase order is created from partial demand
- Contract `movement_posting` [job] inventory -> catalog -> orders (STK-R01, STK-R04, STK-R08, STK-R11, CAT-R12)
  - idempotency: Completing a movement posts quantities once; voiding reverses the effect without editing lines
  - on_failure: Posting errors are captured in PostingError_Issue_ID for corrective action; the movement stays unposted until fixed

---
Gate status: OK
