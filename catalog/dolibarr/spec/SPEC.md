# Spec (generated; do not edit)

**Modular PHP ERP/CRM where staff manage third parties and contacts, run quotes to orders to invoices, maintain products and stock, and operate under module-level user rights.**  (size M)

**Users:** admin: Administrator with the admin flag who bypasses module permission checks and manages users, groups and setup; staff: Employee using the web UI or REST API whose capabilities are limited to granted module rights; api_client: External integration authenticated with an API key that reads and writes business objects subject to the owning user's rights

**Scope:** third party and contact records with customer/supplier/prospect classification and mandatory/unique field validation; proposal lifecycle from draft through validation, signature decision and billed classification; order lifecycle from draft through validation, acceptance, closing and cancellation; invoice lifecycle from draft through validation, payments, partial/full closing and abandonment; product catalog with sellable/service types, customer and supplier price lists, warehouses and stock levels; users, groups, module permission rights and agenda events

**Out of scope:** supplier-side documents (supplier orders, supplier invoices, supplier proposals) beyond their existence as distinct modules; accounting, tax reports, bank reconciliation and chart-of-accounts posting; contracts, projects, tickets, HR, manufacturing and other business modules; web portal self-service, payment gateway provider integrations and POS; PDF layout, document templates and email campaign content; LDAP/SSO identity providers and two-factor authentication internals

## thirdparties (TPR) - Third party companies and contacts, their customer/supplier/prospect classification, linking types and validation rules.
- **Societe**: id, entity, name, ref_ext, client, fournisseur, code_client, code_fournisseur, tva_assuj, country_id, parent_id, status, statut, address, zip, town, phone, email
- **Contact**: id, entity, societe_id, civility, lastname, firstname, email, phones, prospect_level, no_email, priv, statut
- **SocieteContact**: id, societe_id, contact_id, contact_type_id
- States Societe: active -> ceased | inactive
- States Contact: enabled -> disabled
- `TPR-R01` Third party name is mandatory and trimmed before save; an empty name fails validation.
- `TPR-R02` The customer role flag accepts only values 0 (none), 1 (customer), 2 (prospect) or 3 (customer and prospect).
- `TPR-R03` When the supplier flag is set the third party is a supplier; the flag is independent from the customer role flag.
- `TPR-R04` A third party marked as customer requires a customer code that is unique per entity and passes the configured syntax check.
- `TPR-R05` A third party marked as supplier requires a supplier code unique per entity under the same syntax rules.
- `TPR-R06` Deleting a third party is refused while it is still referenced by other business objects such as invoices, orders or proposals.
- `TPR-R07` Setting a third party parent is rejected when it would create a cycle in the company hierarchy.
- `TPR-R08` Optional fields such as email, intra-community VAT and profession ids are only unique or mandatory when the matching global option is enabled, and profession checks apply mainly to companies.
- `TPR-R09` A contact must reference an existing third party and its link carries a contact type taken from the type dictionary.
- `TPR-R10` Contacts default to enabled status on creation and can be flagged private or excluded from email.
- `TPR-R11` Converting a prospect third party to customer preserves the prospect tag, producing customer flag value 3 when prospect status existed.
- `TPR-R12` Deleting a third party also removes its categories, extrafields and linked documents inside the same transaction.

**Stories:**
- `TPR-UC01` [P1] Staff creates a company that is both customer and supplier (TPR-R01, TPR-R02, TPR-R03, TPR-R04, TPR-R05)
  - Given a company name, when staff saves it as customer and supplier, then it requires both unique customer and supplier codes
  - Given an empty name, when saving, then validation fails with a required-name error
  - Given a customer code already used by another third party in the same entity, when saving, then validation fails as duplicate
- `TPR-UC02` [P1] Staff registers a contact person linked to a third party (TPR-R09, TPR-R10)
  - Given a third party, when a contact is added with a billing contact type, then the link records the type and the contact is enabled by default
  - Given a contact without a third party, when saving, then validation fails
- `TPR-UC03` [P2] Signed proposal converts prospect into customer (TPR-R11)
  - Given a third party flagged prospect only, when it is set as customer, then the customer flag becomes customer-and-prospect value 3
- `TPR-UC04` [P2] Staff attempts to delete an in-use third party (TPR-R06, TPR-R12)
  - Given a third party referenced by an invoice, when delete is requested, then the operation is blocked
  - Given an unused third party, when delete is confirmed, then its categories, extrafields and files are removed in one transaction

## proposals (PRP) - Customer proposals lifecycle, validation, signature decision, invoice creation and billed classification.
- **Propal**: id, entity, ref, societe_id, project_id, status, datep, fin_validite, date_valid, date_signature, date_cloture, total_ht, total_tva, total_ttc, remise_percent, remise_absolue, currency_id, user_signature_id
- **PropalLigne**: id, propal_id, product_id, description, qty, price, price_ttc, remise_percent, vat_rate, total_ht, total_ttc
- States Propal: draft -> validated -> signed | not_signed | billed | canceled
- `PRP-R01` Proposal statuses are exactly draft, validated, signed, not signed, billed and canceled.
- `PRP-R02` A draft proposal carries a temporary PROV-prefixed reference until validation assigns the final sequential number.
- `PRP-R03` Validation requires at least one line, generates the final reference through the numbering module and moves the proposal atomically from draft to validated.
- `PRP-R04` A validated proposal can be closed as signed or not signed; only the signed path records the signature date and signing user.
- `PRP-R05` Signing a proposal also classifies its third party as customer, preserving any existing prospect flag.
- `PRP-R06` A signed proposal can spawn a customer invoice unless the proposals-are-not-billable option disables invoice creation.
- `PRP-R07` Classifying a proposal as billed only succeeds from signed status and updates the row guarded by the signed status in the same statement.
- `PRP-R08` When the require-invoice workflow option is enabled, billed classification is refused unless at least one invoice already exists for the proposal.
- `PRP-R09` A proposal can be reset to draft before validation and canceled only from a non-draft status.
- `PRP-R10` Line totals on proposals apply quantity, unit price, line discount and VAT rate to produce HT and TTC amounts in the document currency.
- `PRP-R11` Every lifecycle transition writes audit fields such as validation user, signature user or closing user and fires named trigger hooks.

**Stories:**
- `PRP-UC01` [P1] Sales staff drafts and validates a proposal (PRP-R02, PRP-R03, PRP-R10)
  - Given a draft proposal with lines, when staff validates it, then it receives a final sequential reference and status validated
  - Given a proposal without lines, when validation is requested, then it is refused
  - Given a validated proposal, when validation is requested again, then it is refused as already validated
- `PRP-UC02` [P1] Customer accepts the proposal and it is marked signed (PRP-R04, PRP-R05)
  - Given a validated proposal, when staff closes it as signed, then signature date and user are recorded
  - Given a prospect-only third party on the proposal, when it is signed, then the third party keeps prospect status and becomes customer
- `PRP-UC03` [P1] Staff creates an invoice from a signed proposal (PRP-R06, PRP-R08)
  - Given a signed proposal, when staff creates an invoice, then a draft invoice is generated from its lines
  - Given the require-invoice option disabled, when classifying as billed without invoice, then classification is allowed
  - Given the require-invoice option enabled and no invoice, when classifying as billed, then it is refused
- `PRP-UC04` [P2] Staff marks proposal as billed after invoicing (PRP-R07, PRP-R11)
  - Given a signed proposal with an invoice, when staff classifies it billed, then status becomes billed with closing user and date recorded
  - Given a not-signed proposal, when billed classification is requested, then the status guard rejects it

## orders (ORD) - Customer orders lifecycle, validation, acceptance, closing, cancellation and stock effects.
- **Commande**: id, entity, ref, societe_id, project_id, status, date_commande, date_valid, date_cloture, signed_status, total_ht, total_tva, total_ttc, remise_percent, remise_absolue, currency_id, invoiced_flag
- **CommandeLigne**: id, commande_id, product_id, description, qty, price, price_ttc, remise_percent, vat_rate, total_ht, total_ttc
- States Commande: draft -> validated -> accepted | shipment_on_process -> closed | canceled
- `ORD-R01` Order statuses are exactly canceled, draft, validated, accepted or shipment-on-process, and closed.
- `ORD-R02` A draft order requires a third party; validation without a linked company is refused.
- `ORD-R03` Validation assigns the final sequential reference through the numbering module and moves the order atomically from draft to validated.
- `ORD-R04` When the stock-on-validate option is enabled, validation decrements stock for each product line in the target warehouse.
- `ORD-R05` Canceling an order is only possible from validated status and re-increments stock only for lines decremented by that same option.
- `ORD-R06` Returning an order to draft re-increments stock under the same stock-on-validate condition.
- `ORD-R07` Closing an order requires validated-or-later status and records closing user and date.
- `ORD-R08` An order tracks whether it was already invoiced so duplicate billing can be detected.
- `ORD-R09` Order line totals follow quantity, unit price, discount and VAT rate to produce HT and TTC in the order currency.
- `ORD-R10` Orders can be created from a proposal, copying third party, lines and commercial terms.
- `ORD-R11` Every order transition fires named trigger hooks and updates author, validator or closing user fields.

**Stories:**
- `ORD-UC01` [P1] Staff converts an accepted proposal into a customer order (ORD-R03, ORD-R10)
  - Given a signed proposal, when staff creates an order from it, then the order copies lines and terms with a draft status
  - Given an order draft, when validated, then it receives a sequential reference and becomes validated
- `ORD-UC02` [P1] Staff cancels a validated order and restores stock (ORD-R05, ORD-R06)
  - Given a validated order whose stock was decremented, when canceled, then stock is re-incremented at price zero so average cost is unchanged
  - Given a draft order, when cancel is requested, then the status guard rejects it
  - Given a validated order, when returned to draft, then it becomes editable and stock is restored under the same option
- `ORD-UC03` [P2] Staff closes a fulfilled order (ORD-R07)
  - Given a validated order, when staff closes it, then status becomes closed with closing user and date recorded
  - Given a draft order, when close is requested, then nothing happens
- `ORD-UC04` [P2] Stock-aware order validation (ORD-R04)
  - Given stock-on-validate enabled and an order with product lines, when validated, then each product stock decreases in the chosen warehouse
  - Given the option disabled, when validated, then no stock movement is created

## invoices (INV) - Customer invoices lifecycle, validation, payments, partial and full closing and abandonment.
- **Facture**: id, entity, ref, type, subtype, societe_id, status, datef, date_valid, paye, close_code, close_note, total_ht, total_tva, total_ttc, total_paid, remainder_to_pay, currency_id, multicurrency_code, multicurrency_rate
- **FactureLigne**: id, invoice_id, product_id, description, qty, price, remise_percent, vat_rate, total_ht, total_ttc
- **Paiement**: id, entity, ref, amount, multicurrency_amount, status, payment_method_id, bank_id, payment_date
- States Facture: draft -> validated -> closed | abandoned
- States Paiement: pending -> validated | rejected
- `INV-R01` Invoice statuses are exactly draft, validated, closed and abandoned.
- `INV-R02` Invoice types include standard, deposit, credit note, replacement and situation variants selected at creation.
- `INV-R03` Draft invoices carry a temporary PROV-prefixed reference; validation assigns the final sequential number through the numbering module.
- `INV-R04` Validation requires at least one line, a linked third party and the module create or advanced-validate right.
- `INV-R05` When the invoice-check-posterior-date option is enabled, validation is refused if a newer invoice of the same type already exists.
- `INV-R06` Point of tax date is mandatory at validation when configured and the invoice is not a deposit invoice.
- `INV-R07` Invoice totals sum line HT, VAT and local taxes into HT, TTC and remainder-to-pay fields in the document currency.
- `INV-R08` Payments are linked to invoices through a join table; a payment amount cannot exceed what is still owed when enforced by the entry form.
- `INV-R09` A payment record moves from pending to validated or rejected; only validated payments count toward invoice payment totals.
- `INV-R10` When the sum of validated payments covers the invoice total, the invoice is marked fully paid with paye=1 and status closed.
- `INV-R11` An invoice can be closed without full payment by recording a close code such as bad debt, discount, product return, bank charge, withholding tax or abandonment.
- `INV-R12` Abandonment moves a validated invoice to abandoned status without payment and keeps its close code for audit.
- `INV-R13` Draft invoices can be deleted; validated or closed invoices are removed only through credit-note or replacement flows.
- `INV-R14` An invoice can be created from an order, copying lines, third party and commercial terms into a draft.
- `INV-R15` Optional multicurrency fields store the foreign currency code, exchange rate and converted totals alongside company-currency amounts.

**Stories:**
- `INV-UC01` [P1] Staff validates a draft invoice to make it payable (INV-R03, INV-R04, INV-R07)
  - Given a draft invoice with lines, when staff validates it, then it receives a final reference and status validated
  - Given an invoice without lines, when validation is requested, then it is refused
  - Given a draft invoice, when validation runs twice concurrently, then only one transition succeeds because the update is guarded by draft status
- `INV-UC02` [P1] Accountant records a payment against a validated invoice (INV-R08, INV-R09, INV-R10)
  - Given a validated invoice, when a validated payment is recorded for the full amount, then paye becomes 1 and status becomes closed
  - Given a rejected payment record, when totals are computed, then it does not reduce the remainder
  - Given a partial payment, when recorded, then the remainder to pay decreases but the invoice stays validated
- `INV-UC03` [P1] Staff abandons an uncollectible validated invoice (INV-R11, INV-R12)
  - Given a validated unpaid invoice, when staff abandons it with a close code, then status becomes abandoned and the code is stored
  - Given a draft invoice, when abandon is requested, then it must first be validated
- `INV-UC04` [P2] Staff closes an invoice with a non-payment reason (INV-R11)
  - Given a validated invoice with a small remaining balance, when staff closes it with close code discount, then status becomes closed even though paye stays 0
  - Given a fully paid invoice, when closed, then close code stays null
- `INV-UC05` [P2] Sales staff creates an invoice from a customer order (INV-R14)
  - Given a validated order, when staff creates an invoice from it, then a draft invoice is generated copying its lines

## products (PRD) - Product catalog with sellable and service types, price lists, warehouses, stock levels and batches.
- **Product**: id, entity, ref, label, description, fk_product_type, tosell, tobuy, stockable_product, price, price_ttc, price_min, price_base_type, cost_price, default_vat_code, barcode, weight, length, width, height, seuil_stock_alerte, desiredstock, fk_default_warehouse, tobatch
- **ProductPrice**: id, product_id, price_level, price, price_min, quantity_min
- **ProductWarehouseStock**: id, product_id, warehouse_id, real_stock, theoretical_stock
- **ProductLot**: id, product_id, batch, eat_by_date, sell_by_date
- `PRD-R01` Products are either physical products or services selected by the product type flag.
- `PRD-R02` A product reference is mandatory on save; empty or whitespace-only references fail validation.
- `PRD-R03` Physical dimensions such as weight, width, height, length, surface and volume must never be negative.
- `PRD-R04` When the barcode module is enabled, the barcode must pass the configured barcode-type syntax check and be unique.
- `PRD-R05` Sellable and purchasable flags control whether a product can appear on sales or purchase documents.
- `PRD-R06` Price base type declares whether prices are stored excluding or including tax, with price_min as the minimum sell price.
- `PRD-R07` Customer-specific prices and supplier prices are stored as separate price records per third party and optional quantity threshold.
- `PRD-R08` Only products flagged stockable participate in warehouse stock movements; services are never stocked.
- `PRD-R09` Stock is tracked per warehouse as real and theoretical quantities, with an alert threshold and a desired replenishment level.
- `PRD-R10` Batch-tracked products require lot records with optional eat-by and sell-by dates.
- `PRD-R11` Deleting a product is refused while it is referenced by business objects; batch records are removed on product deletion.
- `PRD-R12` Product variants share a parent product and may carry their own barcode which must differ from siblings.

**Stories:**
- `PRD-UC01` [P1] Staff creates a sellable physical product with stock tracking (PRD-R01, PRD-R02, PRD-R05, PRD-R08, PRD-R09)
  - Given a product marked sellable and stockable, when saved, then it can be added to orders and its stock is tracked per warehouse
  - Given a service product, when saved, then no stock movement is expected for it
  - Given negative weight, when saving, then validation fails
- `PRD-UC02` [P1] Staff configures customer-specific pricing (PRD-R06, PRD-R07)
  - Given a product with a default price, when a customer price is added for a third party, then documents for that customer use the override
  - Given a quantity threshold price, when the ordered quantity reaches it, then the lower tier price applies
- `PRD-UC03` [P2] Warehouse staff monitors stock alerts (PRD-R09, PRD-R10)
  - Given a product whose real stock falls below the alert threshold, when stock is loaded, then it is flagged for replenishment
  - Given a batch product, when receiving stock, then a lot with dates must be recorded
- `PRD-UC04` [P2] Staff attempts to delete an in-use product (PRD-R11)
  - Given a product referenced by invoice lines, when delete is requested, then the operation is blocked

## access (ACC) - User accounts, group membership, module permission rights and agenda events.
- **User**: id, entity, login, lastname, firstname, email, admin, employee, api_key, status, entity_scope
- **UserGroup**: id, entity, name, parent_id, color, note
- **UserGroupRight**: id, group_id, right_id
- **UserGroupMember**: id, group_id, user_id
- **ActionComm**: id, ref, label, action_type_id, start_date, end_date, duration_minutes, done_percent, priority, transparency, visibility, full_day, recurring_until, societe_id, contact_id, project_id, owner_user_id, author_user_id, participant_ids
- States User: active -> disabled
- States ActionComm: pending -> in_progress -> finished
- `ACC-R01` Every user login is unique within its entity and users are scoped to an entity for multi-company isolation.
- `ACC-R02` The admin flag grants all module permissions without needing explicit rights records.
- `ACC-R03` Module rights are defined by module descriptors as permission ids grouped by rights class, permission name and action level.
- `ACC-R04` Effective user rights are the union of direct user rights and rights inherited through group membership, filtered by the current entity.
- `ACC-R05` An administrator cannot remove the critical user, self and group management rights from their own account.
- `ACC-R06` Users can belong to multiple groups and groups can be nested through a parent reference.
- `ACC-R07` Agenda events have a type from the action type dictionary, a start and optional end date, a duration and a completion percent.
- `ACC-R08` Event completion percent drives the pending, in-progress and finished lifecycle of agenda items.
- `ACC-R09` Events can be marked private through a transparency flag and restricted through a visibility level.
- `ACC-R10` Events link to third parties, contacts, projects and tasks via foreign keys, and participants are stored in a separate resources table.
- `ACC-R11` Recurring events repeat until an optional recurring-until date.
- `ACC-R12` API access uses an API key stored on the user record.

**Stories:**
- `ACC-UC01` [P1] Admin grants module rights to a staff user through a group (ACC-R02, ACC-R03, ACC-R04, ACC-R06)
  - Given a group with invoice create rights and a member user, when the user loads rights, then invoice creation is granted through the group
  - Given the admin flag set, when rights are checked, then all module permissions pass without explicit grants
  - Given a right defined only for another entity, when rights load, then it is not granted in the current entity
- `ACC-UC02` [P1] Staff schedules an agenda event linked to a third party (ACC-R07, ACC-R10)
  - Given a meeting type and a third party, when staff creates an event, then it stores type, dates and the third party link
  - Given an event with participants, when saved, then participants are stored in the resources table
- `ACC-UC03` [P2] Staff tracks event completion over time (ACC-R08, ACC-R11)
  - Given an event at percent 0, when progress is updated to 100, then the event counts as finished
  - Given a recurring event with a recurring-until date, when occurrences are generated, then none is created after that date
- `ACC-UC04` [P2] Admin protects own critical rights (ACC-R05)
  - Given an admin user, when removing their own user-management rights, then those rights are excluded from deletion

## Non-functional
- `NF01` Monetary document totals are stored as HT, TVA, local taxes, revenue stamp and TTC fields computed in the company currency, with optional multicurrency rate fields.
- `NF02` Multi-company isolation scopes most records and rights definitions by entity id, and permission loading filters rights by the current entity.
- `NF03` Every transactional state change runs inside a database transaction and fires named trigger hooks on success paths.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream Dolibarr/dolibarr at commit 9b7ecd7f2496b18903289e126b9cd892118cef92 on the develop branch.
- `A02` Coverage targets the core business objects; optional modules (stock movements, multicurrency, advanced permissions) are described only where they change default behavior.
- `A03` Web UI actions are treated as the contract for business transitions; REST API endpoints mirror the same model methods.
- `A04` Assumed a validated proposal cannot be canceled directly and must be reset to draft first; the code path was not fully traced.
- `A05` Assumed a fully paid invoice always has paye=1 and payments cannot exceed the invoice total; overpayment enforcement was not fully verified.
- `A06` Assumed negative stock balances are allowed when stock-on-validate is enabled; the guard was not verified.

## Constraints
- **team**: na: upstream open-source project maintained by a community; no fixed delivery team
- **deadline**: na: no fixed delivery deadline; continuous upstream development on the develop branch
- **budget_monthly**: na: no budget; deployments are self-hosted on customer infrastructure
- **infra_allowed**: ['shared hosting', 'apache or nginx', 'php-fpm', 'mysql or mariadb', 'postgresql', 'sqlite3', 'system cron']
- **infra_forbidden**: []

## Technical plan
- **backend**: PHP 8 class-per-module code under htdocs/<module>/ with Dolibarr API classes; no framework
- **database**: MySQL/MariaDB, PostgreSQL or SQLite3 through the DoliDB driver abstraction (mysqli/pgsql/sqlite3)
- **web**: Apache or nginx serving htdocs; REST API under htdocs/api authenticated by per-user API key (ACC-R12)
- **jobs**: scripts/cron/*.php invoked by system cron for scheduled tasks such as stock alerts and agenda reminders
- `D01` Each business capability is a Dolibarr module with its own directory, descriptor file and class files
  - because: modules are enabled per entity/company without code changes and share the core framework and database
  - rejected: a plugin marketplace or separate deployable service per capability
  - accepted_loss: cross-module coupling through shared tables and global trigger hooks
  - revisit_when: module isolation or independent scaling becomes a hard requirement
- `D02` Persistence goes through the DoliDB abstraction supporting mysqli, pgsql and sqlite3 drivers
  - because: deployments target shared hosting where the database engine is chosen by the customer
  - rejected: an ORM bound to a single engine such as Doctrine
  - accepted_loss: hand-written SQL and driver-specific edge cases
  - revisit_when: engine-specific features or query safety become bottlenecks
- `D03` Document lifecycles (proposal, order, invoice) are fixed per-module status machines enforced inside model validation with atomic transitions and sequential numbering
  - because: legal documents require strict draft-to-validated sequences and unique final references (PRP-R03, ORD-R03, INV-R03)
  - rejected: a generic configurable workflow engine for all documents
  - accepted_loss: status sets cannot be customized per company
  - revisit_when: customers demand configurable document workflows

## Data model
- **User**: id, entity, login, lastname, firstname, email, admin, employee, api_key, status, entity_scope
  - id -> UserGroupMember (one-to-many)
- **UserGroup**: id, entity, name, parent_id, color, note
  - parent_id -> UserGroup (many-to-one)
  - id -> UserGroupMember (one-to-many)
- **UserGroupRight**: id, group_id, right_id
  - group_id -> UserGroup (many-to-one)
- **UserGroupMember**: id, group_id, user_id
  - group_id -> UserGroup (many-to-one)
  - user_id -> User (many-to-one)
- **ActionComm**: id, ref, label, action_type_id, start_date, end_date, duration_minutes, done_percent, priority, transparency, visibility, full_day, recurring_until, societe_id, contact_id, project_id, owner_user_id, author_user_id, participant_ids
  - societe_id -> Societe (many-to-one)
  - contact_id -> Contact (many-to-one)
  - owner_user_id -> User (many-to-one)
- **Facture**: id, entity, ref, type, subtype, societe_id, status, datef, date_valid, paye, close_code, close_note, total_ht, total_tva, total_ttc, total_paid, remainder_to_pay, currency_id, multicurrency_code, multicurrency_rate
  - societe_id -> Societe (many-to-one)
  - id -> FactureLigne (one-to-many)
- **FactureLigne**: id, invoice_id, product_id, description, qty, price, remise_percent, vat_rate, total_ht, total_ttc
  - invoice_id -> Facture (many-to-one)
  - product_id -> Product (many-to-one)
- **Paiement**: id, entity, ref, amount, multicurrency_amount, status, payment_method_id, bank_id, payment_date
- **Commande**: id, entity, ref, societe_id, project_id, status, date_commande, date_valid, date_cloture, signed_status, total_ht, total_tva, total_ttc, remise_percent, remise_absolue, currency_id, invoiced_flag
  - societe_id -> Societe (many-to-one)
  - id -> CommandeLigne (one-to-many)
- **CommandeLigne**: id, commande_id, product_id, description, qty, price, price_ttc, remise_percent, vat_rate, total_ht, total_ttc
  - commande_id -> Commande (many-to-one)
  - product_id -> Product (many-to-one)
- **Product**: id, entity, ref, label, description, fk_product_type, tosell, tobuy, stockable_product, price, price_ttc, price_min, price_base_type, cost_price, default_vat_code, barcode, weight, length, width, height, seuil_stock_alerte, desiredstock, fk_default_warehouse, tobatch
  - id -> ProductPrice (one-to-many)
  - id -> ProductWarehouseStock (one-to-many)
  - id -> ProductLot (one-to-many)
- **ProductPrice**: id, product_id, price_level, price, price_min, quantity_min
  - product_id -> Product (many-to-one)
- **ProductWarehouseStock**: id, product_id, warehouse_id, real_stock, theoretical_stock
  - product_id -> Product (many-to-one)
- **ProductLot**: id, product_id, batch, eat_by_date, sell_by_date
  - product_id -> Product (many-to-one)
- **Propal**: id, entity, ref, societe_id, project_id, status, datep, fin_validite, date_valid, date_signature, date_cloture, total_ht, total_tva, total_ttc, remise_percent, remise_absolue, currency_id, user_signature_id
  - societe_id -> Societe (many-to-one)
  - id -> PropalLigne (one-to-many)
  - user_signature_id -> User (many-to-one)
- **PropalLigne**: id, propal_id, product_id, description, qty, price, price_ttc, remise_percent, vat_rate, total_ht, total_ttc
  - propal_id -> Propal (many-to-one)
  - product_id -> Product (many-to-one)
- **Societe**: id, entity, name, ref_ext, client, fournisseur, code_client, code_fournisseur, tva_assuj, country_id, parent_id, status, statut, address, zip, town, phone, email
  - parent_id -> Societe (many-to-one)
  - id -> Contact (one-to-many)
  - id -> SocieteContact (one-to-many)
  - id -> Facture (one-to-many)
  - id -> Commande (one-to-many)
  - id -> Propal (one-to-many)
- **Contact**: id, entity, societe_id, civility, lastname, firstname, email, phones, prospect_level, no_email, priv, statut
  - societe_id -> Societe (many-to-one)
- **SocieteContact**: id, societe_id, contact_id, contact_type_id
  - societe_id -> Societe (many-to-one)
  - contact_id -> Contact (many-to-one)

## Contracts
- Contract `rest_api` [http] access -> thirdparties -> proposals -> orders -> invoices -> products (ACC-R12, TPR-R04, PRP-R03, ORD-R03, INV-R04)
  - idempotency: read calls are idempotent; writes are guarded by document status and uniqueness rules
- Contract `proposal_billing_chain` [event] proposals -> orders -> invoices (PRP-R06, PRP-R08, ORD-R10, INV-R14)
  - idempotency: each transition is guarded by the current document status, so replayed events are rejected
  - on_failure: module trigger hooks run after commit; a failing hook does not roll back the document
- Contract `stock_on_order_validation` [http] orders -> products (ORD-R04, ORD-R05, ORD-R06, PRD-R08, PRD-R09)
  - idempotency: runs inside the validation transaction; a repeated validate is blocked by the status machine (ORD-R03)
- Contract `scheduled_reminders` [job] access -> smtp_gateway (ACC-R07, ACC-R08, ACC-R11)
  - idempotency: cron tasks are re-entrant; each run recomputes pending agenda events and due actions
  - on_failure: a failed cron run is logged and retried on the next scheduled invocation

---
Gate status: OK
