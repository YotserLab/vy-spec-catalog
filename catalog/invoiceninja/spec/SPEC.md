# Spec (generated; do not edit)

**Invoicing platform where company users bill clients, collect and refund payments, and automate recurring invoice generation.**  (size M)

**Users:** owner: Company user who configures clients, invoices, payments and recurring billing; staff_user: Company user who creates and manages invoices and payments within permissions; client_contact: Customer contact who receives invoice invitations and pays through the client portal; scheduler: System cron actor that generates recurring invoices and triggers automatic billing; api_client: External integration calling the REST API with company-scoped credentials

**Scope:** client settings, contacts and company-scoped financial balances; invoice calculation, numbering, lifecycle, cancellation and reversal; manual payment application, refunds, deletion and invoice balance side effects; recurring invoice scheduling, generation, auto-email and auto-bill behavior

**Out of scope:** user authentication, account registration, permissions implementation and hosted account licensing; quotes, credits, purchase orders, expenses, tasks, projects, products and inventory; payment gateway-specific implementations, card tokenization and inbound gateway webhooks; e-invoicing jurisdictional formats beyond rules explicitly affecting invoice mutation; report generation, documents, client portal UI and visual design

## clients (CLI) - Company-scoped client records, contacts, settings resolution and derived financial balances.
- **Client**: id, company_id, user_id, assigned_user_id, number, id_number, name, classification, country_id, shipping_country_id, group_settings_id, settings, balance, paid_to_date, payment_balance, credit_balance, is_deleted, deleted_at
- **ClientContact**: id, client_id, company_id, first_name, last_name, email, phone, is_primary, send_email, cc_only, can_sign, contact_key, is_locked, deleted_at
- States Client: active -> archived | deleted | restored
- `CLI-R01` A client number is optional, but when supplied it must be unique within the company.
- `CLI-R02` A client identification number is optional, but when supplied it must be unique within the company.
- `CLI-R03` Contact email addresses must be valid emails and distinct within the same client payload.
- `CLI-R04` A contact portal password must contain at least seven characters including one lowercase letter, one uppercase letter and one digit.
- `CLI-R05` Client currency is required after settings resolution; an omitted currency falls back to group settings and then to the company currency, while currency_code input is converted to the matching currency id.
- `CLI-R06` Client names are stripped of HTML tags before validation and persistence.
- `CLI-R07` Client balance can be recalculated as the sum of balances of non-deleted invoices in sent or partial status for that client.
- `CLI-R08` Client paid-to-date can be recalculated as the sum of paid_to_date over non-deleted, non-proforma invoices in partial or paid status.
- `CLI-R09` Client payment balance is recalculated as the sum of amount minus applied over non-deleted payments in pending, completed, partially refunded or refunded status.
- `CLI-R10` Incremental balance, paid-to-date and payment-balance updates reload the client inside a transaction with a row lock before saving.
- `CLI-R11` Invoice invitation creation includes only contacts marked send_email and not cc_only; if no invitation can sign, the primary contact invitation or first invitation is promoted to signer.
- `CLI-R12` If a client has no contact eligible for invitations, invoice invitation creation creates a blank primary contact rather than leaving the invoice without a portal invitation.

**Stories:**
- `CLI-UC01` [P1] Staff user creates a client with contacts and resolved settings (CLI-R01, CLI-R02, CLI-R03, CLI-R04, CLI-R05, CLI-R06)
  - Given no explicit currency, when the client is created, then group or company currency is assigned
  - Given duplicate contact emails in one payload, when validation runs, then creation is rejected
  - Given a number already used in the same company, when creation is attempted, then validation rejects it
- `CLI-UC02` [P1] System maintains client financial totals after invoice and payment activity (CLI-R07, CLI-R08, CLI-R09, CLI-R10)
  - Given sent and partial invoices, when balance recalculation runs, then only their non-deleted balances are summed
  - Given concurrent payment application, when client totals update, then the client row is locked inside the transaction
- `CLI-UC03` [P2] Invoice invitations are generated from eligible contacts (CLI-R11, CLI-R12)
  - Given one cc-only contact and one send_email contact, when invitations are created, then only the send_email contact receives an invitation
  - Given no eligible contact, when invitations are created, then a blank primary contact is created for the client

## invoices (INV) - Invoice validation, calculation, numbering, state transitions, cancellation and reversal.
- **Invoice**: id, client_id, company_id, user_id, status_id, number, discount, is_amount_discount, date, due_date, partial, partial_due_date, line_items, tax_name1, tax_rate1, tax_name2, tax_rate2, tax_name3, tax_rate3, uses_inclusive_taxes, custom_surcharge1, custom_surcharge2, custom_surcharge3, custom_surcharge4, amount, balance, paid_to_date, total_taxes, exchange_rate, auto_bill_enabled, is_deleted, deleted_at
- **InvoiceInvitation**: id, invoice_id, client_contact_id, key, sent_date, viewed_date, opened_date, can_sign
- States Invoice: draft -> sent | partial | paid; sent or partial -> cancelled | reversed; paid -> reversed; cancelled may be reversed through cancellation unwind
- `INV-R01` Invoice creation requires a non-deleted client in the same company, and invoice number must be unique within the company when supplied.
- `INV-R02` A create request with an identical payload hash is rejected as a duplicate request within a one-second atomic lock window.
- `INV-R03` Invoice creation forces amount and balance to zero before recalculation; client-supplied totals do not directly persist as trusted totals.
- `INV-R04` A normal line item totals cost times quantity; optional line items always contribute zero line total, tax amount and net cost.
- `INV-R05` Line discount is subtracted as a fixed amount when the invoice uses amount discount, otherwise as a percentage of the line total.
- `INV-R06` Invoice total calculation proceeds from line subtotal, subtracts invoice discount, calculates invoice-level taxes, adds custom surcharges and then adds total taxes.
- `INV-R07` If the client is tax exempt, all three invoice tax names are cleared, all three rates become zero and total taxes become zero.
- `INV-R08` Automatic tax calculation is skipped when the company setting is disabled, the hosted account is free, the invoice is tax-immutable, or the company country has no supported tax rule.
- `INV-R09` Paid, cancelled, reversed and self-billed invoices are tax immutable, so automatic tax calculation cannot silently mutate them.
- `INV-R10` A new invoice partial amount is clamped between zero and the calculated balance, rounded to two decimal places.
- `INV-R11` Transitioning draft to sent is claimed atomically by updating only rows still in draft; a concurrent sender that loses the claim returns without double-applying balance, number, due date or invitations.
- `INV-R12` Marking an invoice sent adds the invoice amount to invoice balance, client balance and ledger, then applies number, due date, reminders and invitation sent dates.
- `INV-R13` Invoice balance status is calculated as paid when rounded balance is zero, partial when balance is positive but below amount, and sent otherwise.
- `INV-R14` Only sent or partial invoices that are neither deleted nor soft-deleted can be cancelled; cancellation zeroes balance and stores enough prior adjustment and status data to reverse the cancellation.
- `INV-R15` Sent, partial, paid or cancelled invoices can be reversed when not deleted; reversal unwinds unrefunded payment applications, zeroes invoice balance and paid_to_date, marks the invoice reversed, and restores paid value as client credit.

**Stories:**
- `INV-UC01` [P1] Staff user creates and sends a valid invoice (INV-R01, INV-R02, INV-R03, INV-R04, INV-R05, INV-R06, INV-R11, INV-R12)
  - Given valid line items and a company client, when the invoice is created, then amount and balance are recalculated rather than trusted from input
  - Given a draft invoice, when it is marked sent, then its amount becomes open balance and invitations are marked sent
  - Given two concurrent send operations, when both run, then only one applies the draft-to-sent transition
- `INV-UC02` [P1] Client pays part or all of an invoice balance (INV-R13)
  - Given a payment smaller than balance, when it is applied, then the invoice becomes partial
  - Given a payment equal to balance, when it is applied, then the invoice becomes paid
- `INV-UC03` [P1] System calculates invoice totals with discounts, taxes and surcharges (INV-R04, INV-R05, INV-R06, INV-R07, INV-R08, INV-R09, INV-R10)
  - Given optional line items, when totals are calculated, then they contribute zero
  - Given a tax-exempt client, when totals are calculated, then invoice tax fields are cleared
  - Given Swiss rounding enabled, when totals are persisted, then amount, balance and total taxes round to the nearest 0.05
- `INV-UC04` [P2] Staff user cancels a sent invoice and later reverses the cancellation (INV-R14)
  - Given a sent non-deleted invoice, when cancellation runs, then balance becomes zero and status becomes cancelled
  - Given a draft or deleted invoice, when cancellation is requested, then the service leaves it unchanged
- `INV-UC05` [P2] Staff user reverses an incorrect invoice after payments (INV-R15)
  - Given a partially paid invoice, when reversal runs, then payment applications are unwound and invoice paid_to_date becomes zero
  - Given a reversed invoice, when payment deletion later runs, then paid-to-date deletion logic treats it specially and does not reopen it

## payments (PAY) - Manual and gateway payment application, refund allocation, cancellation and deletion side effects.
- **Payment**: id, company_id, client_id, user_id, number, status_id, amount, applied, refunded, currency_id, exchange_rate, exchange_currency_id, transaction_reference, date, type_id, is_manual, is_deleted, deleted_at
- **Paymentable**: id, payment_id, paymentable_type, paymentable_id, amount, refunded, created_at, deleted_at
- States Payment: pending -> completed | failed | cancelled; completed -> partially_refunded | refunded
- `PAY-R01` Payment status values are pending, cancelled, failed, completed, partially refunded and refunded; refund state is derived from cumulative refunded amount.
- `PAY-R02` Marking an invoice paid is idempotent for an already paid invoice and otherwise locks the invoice row inside a transaction before creating a completed manual payment.
- `PAY-R03` When a draft invoice is marked paid, it is first transitioned through sent semantics including invoice balance, number, due date, reminders and invitations before payment creation.
- `PAY-R04` Manual payment application creates a completed payment in the client currency, applies at most the invoice balance, attaches a paymentable row and uses manual_entry as reference when no reference is supplied.
- `PAY-R05` Applying an amount smaller than invoice balance makes the invoice partial, applying exactly the balance makes it paid, and overpayment is capped at invoice balance while excess remains unapplied on the payment.
- `PAY-R06` Payment and invoice exchange rates are filled only when client currency differs from company currency, using the payment or invoice date and recording the company currency as exchange currency.
- `PAY-R07` A refund total is the sum of explicit per-invoice refund amounts when present, otherwise the standalone refund amount supplied by the caller.
- `PAY-R08` A refund becomes refunded when the refund total equals payment amount or cumulative refunded equals amount; otherwise it becomes partially refunded.
- `PAY-R09` Per-invoice refunds consume paymentable rows oldest first and never beyond amount minus already refunded; a remaining unallocatable refund greater than a small cent-level tolerance raises an error.
- `PAY-R10` When a gateway voids a transaction, the refund operation rewrites allocation to reverse every invoice attached to the payment, preventing a partial refund after a full void.
- `PAY-R11` Refunding an invoice payment increases invoice balance, decreases invoice and client paid_to_date, sets invoice status sent if full amount is again open or partial otherwise, and disables future auto-billing for that invoice.
- `PAY-R12` If gateway refund processing reports failure, the refund workflow throws PaymentRefundFailed after recording the failure state rather than silently succeeding.
- `PAY-R13` Deleting a payment runs inside a transaction with the payment row locked, marks it cancelled and deleted, reverses credit and invoice allocations, deletes paymentables, and unlinks bank transactions back to unmatched status.
- `PAY-R14` Payment deletion restores each non-cancelled invoice balance by the non-refunded applied amount and reduces paid_to_date; for cancelled invoices it reduces paid_to_date without changing invoice balance.
- `PAY-R15` Reversed invoices linked to a deleted payment do not reopen and suppress the client paid-to-date adjustment for that payment allocation.

**Stories:**
- `PAY-UC01` [P1] Staff user marks an invoice fully paid manually (PAY-R02, PAY-R03, PAY-R04, PAY-R05, PAY-R06)
  - Given a sent invoice with balance 100, when marked paid, then a completed manual payment of 100 is attached and invoice balance becomes zero
  - Given the invoice is already paid, when marked paid again, then no second payment is created
- `PAY-UC02` [P1] Staff user applies a partial manual payment (PAY-R04, PAY-R05)
  - Given balance 100 and payment amount 40, when applied, then invoice balance is 60 and invoice status is partial
  - Given balance 100 and payment amount 140, when applied, then invoice application is capped at 100 and 40 remains unapplied
- `PAY-UC03` [P1] Staff user refunds part of a completed payment (PAY-R07, PAY-R08, PAY-R09, PAY-R11, PAY-R12)
  - Given a 100 payment and 25 invoice refund, when refund succeeds, then payment status is partially refunded and invoice balance increases by 25
  - Given a refund allocation larger than remaining payment applications, when refund runs, then allocation fails instead of over-refunding
  - Given the gateway rejects refund, when processing finishes, then PaymentRefundFailed is thrown
- `PAY-UC04` [P2] Operator deletes an incorrect payment (PAY-R13, PAY-R14, PAY-R15)
  - Given a payment applied to an active invoice, when deleted, then the invoice balance increases by the non-refunded applied amount
  - Given a payment applied to a cancelled invoice, when deleted, then the cancelled invoice balance remains zero while paid_to_date is reduced
- `PAY-UC05` [P2] Gateway void forces all linked invoices to reverse (PAY-R10, PAY-R11)
  - Given a partial refund request and a gateway void response, when allocation is calculated, then every linked invoice uses its full applied amount

## recurring-invoices (REC) - Recurring invoice lifecycle, due scheduling, invoice generation, auto-email and auto-bill orchestration.
- **RecurringInvoice**: id, client_id, company_id, status_id, frequency_id, next_send_date, next_send_date_client, last_sent_date, remaining_cycles, auto_bill, line_items, amount, balance, is_deleted, deleted_at
- **GeneratedInvoiceLink**: recurring_id, invoice_id
- States RecurringInvoice: draft -> active | paused; active -> paused | completed; paused -> active; active with a future send date is exposed as pending
- `REC-R01` Recurring invoice statuses are draft, active, paused and completed; pending is a derived display status for an active schedule whose next send date is in the future.
- `REC-R02` Starting a recurring invoice is a no-op when remaining cycles is zero or the record is deleted; otherwise a soft-deleted record is restored and status becomes active.
- `REC-R03` Stopping sets status to paused only when the current numeric status is below paused, so completed records are not reopened by stop.
- `REC-R04` The scheduler selects only active, non-deleted recurring invoices with nonzero remaining cycles and a due next_send_date, whose client and company are active and whose account is not flagged.
- `REC-R05` When company stop_on_unpaid_recurring is enabled, generation is skipped while a non-deleted generated invoice in sent or partial status still has positive balance.
- `REC-R06` Generation copies the recurring invoice into a standard invoice, sets invoice date in the client timezone, calculates due date from that date and stores the recurring invoice id on the generated invoice.
- `REC-R07` When client auto_email_invoice is enabled, the generated invoice is marked sent and numbered; otherwise it remains a draft filled with defaults.
- `REC-R08` Recurring auto_bill always enables auto-billing on generated invoices, off disables it, while optin and optout leave the generated invoice setting unchanged.
- `REC-R09` Generated invoice invitations are copied only from recurring invoice invitations, preserving the linked client contact and can_sign flag.
- `REC-R10` After generation, next send dates advance according to frequency using month-no-overflow arithmetic, remaining cycles decrement except endless minus one, and zero remaining cycles marks the schedule completed with no next send date.
- `REC-R11` Frequency support covers daily, weekly, two weeks, four weeks, monthly, two, three, four and six months, annually, two years and three years.
- `REC-R12` Auto-bill dispatch occurs only for generated non-draft invoices when auto-billing is enabled and either the setting is on_send_date or on_due_date with a due date reached.
- `REC-R13` Automatic recurring emails are skipped for clients using Peppol when skip_automatic_email_with_peppol is enabled.
- `REC-R14` Manual send_now can start a draft recurring invoice and generate immediately, but the triggered action path only permits send_now when the recurring invoice has no generated invoices yet.

**Stories:**
- `REC-UC01` [P1] Scheduler generates a due recurring invoice (REC-R04, REC-R06, REC-R07, REC-R09, REC-R10)
  - Given an active due schedule, when the cron runs, then a standard invoice linked by recurring_id is generated
  - Given auto_email enabled, when generation runs, then the invoice is marked sent and its contacts receive invitations
  - Given finite cycles, when generation completes, then remaining_cycles decrements and the next send date advances
- `REC-UC02` [P1] Scheduler pauses generation behind unpaid invoices (REC-R05)
  - Given stop_on_unpaid enabled and a prior sent invoice with positive balance, when the cron reaches the schedule, then no new invoice is generated
- `REC-UC03` [P1] Owner starts and stops a recurring schedule (REC-R01, REC-R02, REC-R03)
  - Given remaining cycles zero, when start is requested, then the schedule remains unchanged
  - Given an active schedule, when stop is requested, then status becomes paused
- `REC-UC04` [P2] Auto-billing follows recurring and client settings (REC-R07, REC-R08, REC-R12)
  - Given auto_bill always and on_send_date, when an invoice is generated and sent, then auto-bill dispatch is queued
  - Given auto_email disabled, when generation runs, then auto-bill is not dispatched because the invoice remains draft
- `REC-UC05` [P2] Monthly schedule crosses short months without date overflow (REC-R10, REC-R11)
  - Given a monthly schedule near month end, when next date is calculated, then month-no-overflow arithmetic is used

## Non-functional
- `NF01` Financial balance mutations that can race use database transactions and row locks on the affected client, invoice or payment.
- `NF02` Invoice and payment amounts are rounded to the client currency precision, with optional Swiss 0.05 rounding when enabled.
- `NF03` Company scope is part of uniqueness and existence validation for client, invoice and location references.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 40a67c46068791a36990b208e1f189a3cf83e392 on the default branch; coverage is partial.
- `A02` The application is multi-company; company is treated as the tenant boundary even though account and user management are out of scope.
- `A03` Negative invoices, credits and jurisdictional e-invoice correction documents are adjacent behavior not fully modeled in this extraction.

## Constraints
- **team**: na: open-source project; no fixed delivery team
- **deadline**: na: continuous upstream development, no release deadline
- **budget_monthly**: na: open-source, no budget data
- **infra_allowed**: ['php', 'laravel', 'mysql', 'postgresql', 'sqlite', 'redis', 'cron', 'docker']
- **infra_forbidden**: ['kubernetes', 'kafka']

## Technical plan
- **backend**: PHP 8.2+ Laravel 12 (Eloquent ORM, Livewire, Blade + Tailwind/Vite frontend)
- **database**: MySQL default; PostgreSQL and SQLite supported via config/database.php
- **queue**: Laravel queue workers (sync/database/redis via predis); cron scheduler for recurring and reminder jobs
- **frontend**: Laravel Blade + Livewire components served by Vite
- **deployment**: Single PHP app behind a web server; queue worker and cron required for scheduled jobs
- `D01` Wrap client balance, invoice balance and payment mutations in database transactions with row locks on the affected records
  - because: Concurrent payment application, refund and deletion can race on the same client or invoice rows (NF01, CLI-R10, INV-R11, PAY-R02, PAY-R13)
  - rejected: Optimistic locking or application-level counters
  - accepted_loss: Lock contention serializes hot financial rows under burst traffic
  - revisit_when: Deadlock or lock-timeout rates on financial endpoints become measurable
- `D02` Run recurring invoice generation, reminders and auto-bill dispatch through the Laravel cron scheduler with hourly, non-overlapping jobs
  - because: Upstream schedules RecurringInvoicesCron hourly with withoutOverlapping so generation cannot overlap itself (REC-R04, REC-R10, REC-R12)
  - rejected: Per-record timers or a dedicated always-on scheduler service
  - accepted_loss: Generation latency is bounded by the hourly schedule tick
  - revisit_when: Customers require sub-hourly recurring granularity
- `D03` Recompute invoice and client totals server-side; never trust client-supplied amounts
  - because: Invoice amount and balance are recalculated from line items, discounts, taxes and surcharges after forcing input totals to zero (INV-R03..INV-R10, CLI-R07..CLI-R09)
  - rejected: Persisting caller-provided totals with later correction
  - accepted_loss: Every save pays the cost of a full recalculation pass
  - revisit_when: Large invoices make recalculation measurably slow
- `D04` Attach payments to any payable entity through a polymorphic paymentables table
  - because: Payments must link to invoices today and other billable entities without schema changes (PAY-R04, PAY-R09)
  - rejected: A dedicated payment_invoice join table per payable type
  - accepted_loss: Polymorphic relations bypass some foreign-key guarantees
  - revisit_when: A second payable type needs referential integrity the polymorphic table cannot give

## Data model
- **Client**: id: uuid, company_id: fk, user_id: fk, assigned_user_id: fk, number: string unique per company, id_number: string unique per company, name: string, classification: enum, country_id: fk, shipping_country_id: fk, group_settings_id: fk, settings: json, balance: decimal, paid_to_date: decimal, payment_balance: decimal, credit_balance: decimal, is_deleted: bool, deleted_at: datetime
  - client_id -> ClientContact (one-to-many)
  - client_id -> Invoice (one-to-many)
  - client_id -> Payment (one-to-many)
  - client_id -> RecurringInvoice (one-to-many)
- **ClientContact**: id: uuid, client_id: fk Client, company_id: fk, first_name: string, last_name: string, email: email, phone: string, is_primary: bool, send_email: bool, cc_only: bool, can_sign: bool, contact_key: string, is_locked: bool, deleted_at: datetime
  - client_id -> Client (many-to-one)
  - client_contact_id -> InvoiceInvitation (one-to-many)
- **Invoice**: id: uuid, client_id: fk Client, company_id: fk, user_id: fk, status_id: enum, number: string unique per company, discount: decimal, is_amount_discount: bool, date: date, due_date: date, partial: decimal, partial_due_date: date, line_items: json, tax_name1..3: string, tax_rate1..3: decimal, uses_inclusive_taxes: bool, custom_surcharge1..4: decimal, amount: decimal, balance: decimal, paid_to_date: decimal, total_taxes: decimal, exchange_rate: decimal, auto_bill_enabled: bool, is_deleted: bool, deleted_at: datetime
  - client_id -> Client (many-to-one)
  - invoice_id -> InvoiceInvitation (one-to-many)
  - paymentable_id -> Paymentable (one-to-many)
- **InvoiceInvitation**: id: uuid, invoice_id: fk Invoice, client_contact_id: fk ClientContact, key: string, sent_date: datetime, viewed_date: datetime, opened_date: datetime, can_sign: bool
  - invoice_id -> Invoice (many-to-one)
  - client_contact_id -> ClientContact (many-to-one)
- **Payment**: id: uuid, company_id: fk, client_id: fk Client, user_id: fk, number: string, status_id: enum, amount: decimal, applied: decimal, refunded: decimal, currency_id: fk, exchange_rate: decimal, exchange_currency_id: fk, transaction_reference: string, date: date, type_id: enum, is_manual: bool, is_deleted: bool, deleted_at: datetime
  - client_id -> Client (many-to-one)
  - payment_id -> Paymentable (one-to-many)
- **Paymentable**: id: uuid, payment_id: fk Payment, paymentable_type: string polymorphic, paymentable_id: uuid, amount: decimal, refunded: decimal, created_at: datetime, deleted_at: datetime
  - payment_id -> Payment (many-to-one)
  - paymentable_id -> Invoice (many-to-one)
- **RecurringInvoice**: id: uuid, client_id: fk Client, company_id: fk, status_id: enum, frequency_id: enum, next_send_date: date, next_send_date_client: date, last_sent_date: date, remaining_cycles: int, auto_bill: enum, line_items: json, amount: decimal, balance: decimal, is_deleted: bool, deleted_at: datetime
  - client_id -> Client (many-to-one)
  - recurring_id -> Invoice (one-to-many)
  - recurring_id -> GeneratedInvoiceLink (one-to-many)
- **GeneratedInvoiceLink**: recurring_id: fk RecurringInvoice, invoice_id: fk Invoice
  - recurring_id -> RecurringInvoice (many-to-one)
  - invoice_id -> Invoice (many-to-one)

## Contracts
- Contract `recurring_cron` [job] ['recurring-invoices'] -> invoices (S, c, h, e, d, u, l, e, r,  , s, e, l, e, c, t, s,  , d, u, e,  , s, c, h, e, d, u, l, e, s, ,,  , g, e, n, e, r, a, t, e, s,  , i, n, v, o, i, c, e, s, ,,  , a, d, v, a, n, c, e, s,  , d, a, t, e, s,  , a, n, d,  , d, e, c, r, e, m, e, n, t, s,  , c, y, c, l, e, s,  , -, >,  , R, E, C, -, R, 0, 4, ,,  , R, E, C, -, R, 0, 6, ,,  , R, E, C, -, R, 0, 7, ,,  , R, E, C, -, R, 1, 0)
  - idempotency: Hourly withoutOverlapping schedule plus status guards prevent double generation; generated invoices link back via recurring_id (REC-R04, REC-R10)
  - on_failure: A failed run leaves next_send_date unchanged so the next cron tick retries the same due schedule
- Contract `invoice_rest_api` [http] ['clients', 'invoices', 'payments', 'recurring-invoices'] -> REST API clients (C, o, m, p, a, n, y, -, s, c, o, p, e, d,  , C, R, U, D,  , a, n, d,  , t, r, a, n, s, i, t, i, o, n, s,  , f, o, r,  , c, l, i, e, n, t, s, ,,  , i, n, v, o, i, c, e, s, ,,  , p, a, y, m, e, n, t, s,  , a, n, d,  , r, e, c, u, r, r, i, n, g,  , s, c, h, e, d, u, l, e, s,  , -, >,  , I, N, V, -, R, 0, 1, ,,  , P, A, Y, -, R, 0, 2, ,,  , R, E, C, -, R, 0, 2)
  - idempotency: Create requests carrying an identical payload hash are rejected inside a one-second atomic lock window (INV-R02); mark-paid is idempotent on paid invoices (PAY-R02)
- Contract `manual_payment_application` [http] ['payments'] -> invoices -> clients (M, a, n, u, a, l,  , p, a, y, m, e, n, t,  , a, p, p, l, i, c, a, t, i, o, n,  , u, p, d, a, t, e, s,  , i, n, v, o, i, c, e,  , b, a, l, a, n, c, e, /, s, t, a, t, u, s,  , a, n, d,  , c, l, i, e, n, t,  , t, o, t, a, l, s,  , -, >,  , P, A, Y, -, R, 0, 4, ,,  , P, A, Y, -, R, 0, 5, ,,  , P, A, Y, -, R, 0, 6, ,,  , I, N, V, -, R, 1, 3)
  - idempotency: Application is capped at invoice balance and mark-paid is a no-op on already paid invoices (PAY-R02, PAY-R05)
- Contract `client_portal_payment` [http] ['client portal'] -> payments -> invoices (P, o, r, t, a, l,  , p, a, y, m, e, n, t, s,  , c, o, m, p, l, e, t, e,  , i, n, v, o, i, c, e, s,  , t, h, r, o, u, g, h,  , p, a, y, m, e, n, t, a, b, l, e, s,  , a, l, l, o, c, a, t, i, o, n,  , -, >,  , P, A, Y, -, R, 0, 1, ,,  , P, A, Y, -, R, 0, 5, ,,  , P, A, Y, -, R, 0, 8)
  - idempotency: Gateway transaction references and payment status transitions prevent double application of the same portal payment (PAY-R01, PAY-R08)
- Contract `auto_bill_dispatch` [event] ['recurring-invoices'] -> payment gateways (A, u, t, o, -, b, i, l, l, i, n, g,  , f, o, l, l, o, w, s,  , r, e, c, u, r, r, i, n, g,  , a, u, t, o, _, b, i, l, l,  , a, n, d,  , o, n, _, s, e, n, d, _, d, a, t, e, /, o, n, _, d, u, e, _, d, a, t, e,  , s, e, t, t, i, n, g, s,  , -, >,  , R, E, C, -, R, 0, 8, ,,  , R, E, C, -, R, 1, 2, ,,  , P, A, Y, -, R, 1, 1)
  - idempotency: Dispatch only occurs once per generated non-draft invoice and is disabled again by refund side effects (REC-R12, PAY-R11)
  - on_failure: na: gateway rejection surfaces as PaymentRefundFailed/failed payment status for manual handling (PAY-R12)

---
Gate status: OK
