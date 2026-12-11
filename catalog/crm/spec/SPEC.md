# Spec (generated; do not edit)

**Open-source CRM where sales teams capture leads, convert them to deals, log calls and activities, and manage territories, statuses, SLAs and integrations on the Frappe framework.**  (size L)

**Users:** sales_user: Front-line salesperson who creates and works leads and deals within permission scope; sales_manager: Sales manager with broader record visibility and delete rights, subject to hierarchy; system_manager: Administrator who manages doctypes, statuses, SLA rules, settings and integrations; integration: External systems (telephony providers, Facebook lead sync, WhatsApp, ERPNext) acting through verified server-side APIs

**Scope:** CRM Lead lifecycle - statuses, ownership, assignment, sharing, lost reasons and conversion to Deal; CRM Deal lifecycle - pipeline statuses with probability, forecasting fields, products and contacts; Activities - call logs, notes, tasks and the merged timeline with SLA and communication tracking; CRM Organization, Contact and contact linking with fill-empty enrichment propagation; CRM Territory and sales hierarchy trees driving record-level permission scoping; Master data - lead/deal/communication statuses, sources, industries, lost reasons, products, service level agreements and status change log; Integrations - Facebook lead sync, Twilio/Exotel telephony, WhatsApp messaging, ERPNext customer creation and automation event emission

**Out of scope:** Frappe framework internals (DocType engine, RBAC core, scheduler, desk UI chrome); Booking pages, calendar events and video meetings beyond their CRM linkage; Insights dashboards, reports and workbook internals; Vue frontend implementation details, frappe-ui components and form scripts; ERPNext accounting logic beyond the customer-creation hook; WhatsApp Business API transport internals

## leads (LEA) - CRM Lead lifecycle - naming, validation, ownership, status logging, SLA and conversion to Deal.
- **CRMLead**: lead_name, first_name, middle_name, last_name, salutation, organization, email, mobile_no, phone, website, source, status, lead_owner, territory, industry, lost_reason, lost_notes, converted, lead_temperature, lead_score, products, total, net_total, sla, sla_status, communication_status, last_inbound_at, last_outbound_at, awaiting_reply_since, status_change_log
- **CRMLeadStatus**: lead_status, type, position, color
- States CRMLead: New -> Contacted -> Nurture -> Qualified -> Converted | Unqualified | Junk
- `LEA-R01` A new lead without a status defaults to "New" or, failing that, the first status whose type is Open.
- `LEA-R02` lead_name is composed from salutation, first, middle and last name; when empty it falls back to organization, then the email local part, then "Unnamed Lead"; title is organization or lead_name.
- `LEA-R03` A lead requires either a person's name or an organization unless the mandatory-check flag is bypassed, as during data import.
- `LEA-R04` Email must be a valid address format and the lead owner cannot equal the lead email.
- `LEA-R05` Any field configured as unique in the DocType metadata cannot hold a value already used by another lead.
- `LEA-R06` Moving a lead to a Lost-type status requires lost_reason, and reason "Other" additionally requires lost_notes.
- `LEA-R07` Every status change appends a status change log row recording from/to status and type, timestamps, the acting user and the elapsed duration; the first row backfills the previous status.
- `LEA-R08` Changing lead_owner shares the document with the new owner, removes shares from other users and assigns the new owner as an assignee.
- `LEA-R09` Before save, an enabled SLA matching the doctype, inside its date window and priority is selected; the default SLA is evaluated last and its safe-eval condition must pass.
- `LEA-R10` Product rows compute amount as qty times rate, discount as percentage of amount and net amount as the remainder; lead total and net_total are the row sums.
- `LEA-R11` Conversion requires write permission on the lead and serializes concurrent conversions with a row lock; a lead whose status type is Lost cannot be converted.
- `LEA-R12` Conversion creates or reuses a Contact matched by email and a CRM Organization matched by name, creates a Deal copying mapped fields with lead_owner mapped to deal_owner, sets converted and the Qualified status, carries SLA response fields, reassigns lead assignees and emits the lead-converted automation event.
- `LEA-R13` The if_converted mode decides repeat behavior - "Create" always makes a new deal, "Return Existing" replays the first deal for idempotent retries and "Fail" raises an error.
- `LEA-R14` Web form submissions are enriched with source and contact data before insert, and duplicate custom-field values are matched by label, fieldtype and uniqueness.

**Stories:**
- `LEA-UC01` [P1] Sales user captures a new lead from a web form or manually (LEA-R01, LEA-R02, LEA-R03, LEA-R04, LEA-R05, LEA-R14)
  - Given no status, when a lead is inserted, then it defaults to New or the first Open status
  - Given only an email, when saved, then lead_name becomes the email local part
  - Given a duplicate unique field value, when saved, then validation fails
- `LEA-UC02` [P1] Sales user works the lead through statuses and loses it with a reason (LEA-R06, LEA-R07, LEA-R08, LEA-R09)
  - Given status set to Unqualified without lost_reason, when saved, then validation fails
  - Given a status change, when saved, then a status change log row records from/to and duration
  - Given lead_owner changed, when saved, then the doc is shared with and assigned to the new owner
- `LEA-UC03` [P1] Sales user converts a qualified lead into a deal (LEA-R11, LEA-R12, LEA-R13)
  - Given a qualified lead, when converted, then a Deal is created with mapped fields and the lead is marked converted
  - Given an already converted lead and mode Return Existing, when converted again, then the same deal is returned
  - Given a Lost lead, when converted, then it fails

## deals (DEA) - CRM Deal pipeline - statuses with probability, forecasting, products, contacts and ownership.
- **CRMDeal**: deal_name, organization, organization_name, contact, contacts, lead, status, deal_owner, deal_value, expected_deal_value, expected_closure_date, closed_date, probability, currency, exchange_rate, annual_revenue, industry, territory, source, next_step, lost_reason, lost_notes, products, total, net_total, sla, sla_status, communication_status, status_change_log
- **CRMDealStatus**: deal_status, type, probability, position, color
- **CRMContacts**: contact, is_primary, full_name, email, mobile_no, phone
- States CRMDeal: Qualification -> Demo/Making -> Proposal/Quotation -> Negotiation -> Ready to Close -> Won | Lost
- `DEA-R01` A new deal without a status defaults to "Qualification" or, failing that, the first status whose type is Open.
- `DEA-R02` At most one CRM Contacts row may be primary; the primary contact supplies the deal email, mobile and phone, and more than one primary contact fails validation.
- `DEA-R03` Every status change appends a status change log row with from/to status and type, timestamps, acting user and duration; reaching a Won-type status sets closed_date to today.
- `DEA-R04` Moving a deal to a Lost-type status requires lost_reason, and reason "Other" additionally requires lost_notes.
- `DEA-R05` When probability is unset or zero it defaults to the probability configured on the deal status master.
- `DEA-R06` With auto_update_expected_deal_value enabled, expected_deal_value is set from net_total or total whenever either changes.
- `DEA-R07` With forecasting enabled, saving a deal requires a non-zero expected_deal_value and an expected_closure_date.
- `DEA-R08` When currency changes or exchange_rate is missing, exchange_rate is recomputed against the FCRM Settings system currency, defaulting to 1 for the system currency itself.
- `DEA-R09` Setting or changing organization copies enrichment fields from the linked CRM Organization on a fill-empty basis, preserving user-entered values.
- `DEA-R10` Changing deal_owner shares the document with the new owner, removes other shares and assigns the owner; after insert the owner is assigned even when different from the session user.
- `DEA-R11` A deal created from a lead carries the lead's SLA response fields and its timeline shows the lead's activity rows alongside its own.
- `DEA-R12` Product rows compute amount, discount and net amount; deal total and net_total are the row sums, matching the lead calculation.
- `DEA-R13` Deal status masters carry type (Open, Ongoing, On Hold, Won, Lost), probability percent and kanban position used for ordering.

**Stories:**
- `DEA-UC01` [P1] Sales user creates a deal linked to an organization and contacts (DEA-R01, DEA-R02, DEA-R09, DEA-R10)
  - Given a single contact row, when saved, then it becomes primary and supplies email and phone
  - Given an enriched organization, when linked, then empty deal fields are filled from it
  - Given deal_owner set, when inserted, then the owner is assigned and shared
- `DEA-UC02` [P1] Sales user moves a deal through the pipeline to Won (DEA-R03, DEA-R05, DEA-R13)
  - Given status Negotiation, when probability unset, then it defaults to 70 from the status master
  - Given status changed to Won, when saved, then closed_date is set and a log row records the transition
- `DEA-UC03` [P1] Sales user loses a deal with a reason and forecasting data is enforced (DEA-R04, DEA-R06, DEA-R07)
  - Given status Lost without lost_reason, when saved, then validation fails
  - Given forecasting enabled and missing expected_closure_date, when saved, then validation fails
  - Given net_total set, when auto-update enabled, then expected_deal_value follows it

## activities (ACT) - Calls, notes, tasks and the merged activity timeline with communication and SLA tracking.
- **CRMCallLog**: id, caller, receiver, type, status, duration, from_number, to, start_time, end_time, note, recording_url, medium, telephony_medium, reference_doctype, reference_docname, links
- **CRMTask**: reference_doctype, reference_docname, allocated_to, status, date
- **FCRMNote**: reference_doctype, reference_docname, content
- **Communication**: communication_medium, sent_or_received, subject
- States CRMCallLog: Initiated -> Ringing -> In Progress -> Completed | Failed | Busy | No Answer | Queued | Canceled
- States CRMTask: Open -> Closed | Cancelled
- `ACT-R01` A call log without an id gets a 12-character generated hash and telephony_medium defaults to Manual when unset.
- `ACT-R02` Call status is one of Initiated, Ringing, In Progress, Completed, Failed, Busy, No Answer, Queued or Canceled; type is Incoming or Outgoing.
- `ACT-R03` A completed outgoing call records an Outbound interaction on every linked CRM record at its end time, falling back to start time then creation time.
- `ACT-R04` Calls attach to CRM records through the reference doctype/name pair and the dynamic links child table; only CRM Lead and CRM Deal references produce interactions.
- `ACT-R05` Only a provider-verified call - never a webhook body - counts as an SLA response, and only when it is outgoing, completed and its talk time meets the configured minimum seconds.
- `ACT-R06` A qualifying call is matched to a record by normalized phone number against the record's phones plus, for deals, all linked contacts' phones.
- `ACT-R07` Communication timestamps only move forward - a newer inbound sets last_inbound_at and awaiting_reply_since, a newer outbound sets last_outbound_at, and stale events are ignored.
- `ACT-R08` Status side effects are gated by FCRM Settings - auto_reopen_on_new_communication reopens on inbound and auto_mark_replied_on_response marks Replied on outbound or qualifying call - and an older message never overrides a newer status.
- `ACT-R09` An inbound reply triggers reply alerts to the record's assignees.
- `ACT-R10` The record timeline merges calls, notes, tasks, SLA events, emails, comments and field changes, and a converted lead's rows also appear on its deal.

**Stories:**
- `ACT-UC01` [P1] Sales user logs a completed outgoing call against a lead (ACT-R01, ACT-R02, ACT-R03, ACT-R04)
  - Given a call log saved as Completed outgoing, when updated, then an Outbound interaction is recorded on the lead
  - Given no id, when inserted, then a 12-char hash id is generated
- `ACT-UC02` [P1] Telephony integration credits a verified call toward SLA response (ACT-R05, ACT-R06, ACT-R07, ACT-R08)
  - Given an outgoing completed call above the minimum seconds, when verified, then communication_status becomes Replied
  - Given a call to an unknown number, when verified, then no record is credited
  - Given an older inbound arriving late, when recorded, then it does not change newer timestamps
- `ACT-UC03` [P2] Sales user reviews the unified timeline of calls, notes, tasks and SLA events (ACT-R09, ACT-R10)
  - Given a converted lead, when viewing its deal timeline, then the lead's activity rows appear too
  - Given an inbound reply, when recorded, then assignees are alerted

## accounts (ACC) - CRM Organization and Contact records - identity matching, enrichment propagation and linking.
- **CRMOrganization**: organization_name, website, industry, territory, currency, exchange_rate, annual_revenue, no_of_employees, organization_logo, address
- **Contact**: first_name, last_name, email_id, mobile_no, phone, company_name
- **CRMContacts**: contact, is_primary, full_name, email, mobile_no, phone
- `ACC-R01` A CRM Organization is identified by organization_name and carries website, industry, territory, currency, annual_revenue and employee-count band fields.
- `ACC-R02` When an organization's currency changes or exchange_rate is missing, exchange_rate is recomputed against the FCRM Settings system currency.
- `ACC-R03` Inserting an organization with a website triggers a best-effort background domain enrichment job that fills fields from public data.
- `ACC-R04` Contact identity is matched by email; lead conversion reuses an existing Contact found by email and a manual contact creation aborts when the email already exists.
- `ACC-R05` A deal links people through the CRM Contacts child table, which caches each contact's full name, email, mobile and phone for display and matching.
- `ACC-R06` Enrichment fields copied from an organization onto a lead or deal are fill-empty only, so user-entered values are never overwritten.
- `ACC-R07` Changing an organization's logo propagates the new attachment to fetched copies on linked records.
- `ACC-R08` When a Contact linked as primary on a deal changes email or mobile, the deal's cached fields are updated and a Version timeline entry records the change.
- `ACC-R09` During lead conversion the contact is created with name, salutation, gender, job title, company, image, primary email and primary phone fields mapped from the lead.

**Stories:**
- `ACC-UC01` [P1] Sales user creates an organization and it gets enriched automatically (ACC-R01, ACC-R03)
  - Given an organization with website, when inserted, then a background enrichment job is queued
  - Given enrichment results, when applied, then empty fields are filled and entered data kept
- `ACC-UC02` [P1] Lead conversion links an existing contact instead of duplicating it (ACC-R04, ACC-R05, ACC-R09)
  - Given a contact with the lead's email, when converting, then the existing contact is reused
  - Given no matching contact, when converting, then a Contact is created with mapped fields
- `ACC-UC03` [P2] Sales user manages deal contacts with a single primary (ACC-R05)
  - Given multiple contacts on a deal, when one is marked primary, then it supplies deal email and phone

## territories (TER) - CRM Territory and sales hierarchy trees that scope record visibility by ownership.
- **CRMTerritory**: territory_name, parent_crm_territory, is_group, territory_manager, lft, rgt
- **CRMSalesHierarchy**: user, reports_to, is_group, enabled, full_name, lft, rgt
- `TER-R01` CRM Territory is a nested-set tree ordered by lft/rgt through parent_crm_territory.
- `TER-R02` A territory cannot be its own parent, and a parent must be a group territory; only group nodes may have children.
- `TER-R03` CRM Sales Hierarchy maps each user to at most one node; assigning reports_to to a non-group parent automatically marks that parent as a group.
- `TER-R04` Hierarchy subtree lookups are cached and the cache is invalidated on every hierarchy update or delete.
- `TER-R05` When enable_sales_hierarchy is on and the user belongs to the tree, visible leads and deals are those owned by the user or any subtree member, plus records assigned to them or subtree members through non-cancelled ToDos.
- `TER-R06` A Sales Manager outside the hierarchy tree retains unrestricted visibility; inside the tree they are scoped like any member.
- `TER-R07` Without hierarchy, a Sales User sees records they own plus records directly assigned to them via non-cancelled ToDos; Administrator and System Manager bypass scoping entirely.
- `TER-R08` Record creation is never restricted by hierarchy or ownership scoping.
- `TER-R09` Document-level permission checks apply the same query conditions, so a record outside the scope cannot be read, written or deleted even by direct link.

**Stories:**
- `TER-UC01` [P1] Admin builds a territory tree and assigns a manager (TER-R01, TER-R02)
  - Given a non-group parent, when adding a child, then validation fails
  - Given a valid group parent, when saved, then lft/rgt keep the tree ordered
- `TER-UC02` [P1] Sales rep sees only own and assigned leads and deals (TER-R05, TER-R07, TER-R08, TER-R09)
  - Given hierarchy enabled and user in tree, when listing leads, then subtree-owned and assigned records appear
  - Given a record outside scope, when opened by link, then permission is denied
  - Given any user, when creating a lead, then hierarchy does not block creation
- `TER-UC03` [P2] Manager outside the tree oversees the whole pipeline (TER-R06)
  - Given Sales Manager not in hierarchy, when listing deals, then all records are visible

## masters (MAS) - Master data - statuses, sources, lost reasons, industries, products, SLAs and status log.
- **CRMLeadStatus**: lead_status, type, position, color
- **CRMDealStatus**: deal_status, type, probability, position, color
- **CRMCommunicationStatus**: status
- **CRMLostReason**: lost_reason, description
- **CRMLeadSource**: source_name, details
- **CRMIndustry**: industry
- **CRMProduct**: product_name, product_code, standard_rate
- **CRMServiceLevelAgreement**: name, apply_on, enabled, condition, start_date, end_date, default
- **CRMServiceLevelPriority**: priority, parent
- **CRMStatusChangeLog**: parent, parenttype, from_status, to_status, from_type, to_type, from_date, to_date, duration, log_owner
- `MAS-R01` Lead and deal status masters define a unique name, display color, kanban position and a type of Open, Ongoing, On Hold, Won or Lost; deal statuses additionally carry a probability percent.
- `MAS-R02` Default seeds create lead statuses New, Contacted, Nurture, Qualified, Converted, Unqualified and Junk; deal statuses Qualification through Ready to Close plus Won and Lost with probabilities 10 to 100; communication statuses Open and Replied.
- `MAS-R03` A Lost-type status on either record requires lost_reason at validation time, with "Other" additionally requiring lost_notes.
- `MAS-R04` An SLA applies to CRM Lead or CRM Deal, must be enabled and inside its optional start/end date window, matches a communication-status priority through its child table and must pass its safe-eval condition; the default SLA is evaluated last.
- `MAS-R05` Product rate lookup returns the contextual rate from the linked ERPNext item price list when available, otherwise the product's standard_rate.
- `MAS-R06` Each status transition appends a status change log child row with from/to status and type, transition timestamps, the acting user and the computed duration.
- `MAS-R07` Simple masters - industry, lead source, lost reason and communication status - are unique name records with optional description details.
- `MAS-R08` Service level priorities are child rows of an SLA that restrict it to records whose communication_status matches the priority value.

**Stories:**
- `MAS-UC01` [P1] Admin configures the deal pipeline statuses and probabilities (MAS-R01, MAS-R02)
  - Given a new CRM Deal Status with type Ongoing, when saved, then it appears in kanban order by position
  - Given defaults seeded, when listing statuses, then Qualification..Won/Lost exist with probabilities
- `MAS-UC02` [P1] System picks the right SLA for an inbound lead (MAS-R04, MAS-R08)
  - Given two enabled SLAs, when one matches priority and condition, then it is selected over the default
  - Given an SLA outside its date window, when evaluated, then it is skipped
- `MAS-UC03` [P2] Every status change is auditable in the timeline (MAS-R03, MAS-R06)
  - Given a status change, when saved, then the log row records from/to, owner and duration

## integrations (INT) - External integrations - Facebook lead sync, telephony providers, WhatsApp and ERPNext hooks.
- **LeadSyncSource**: type, enabled, access_token, facebook_lead_form, facebook_page, background_sync_frequency, last_synced_at
- **FailedLeadSyncLog**: lead_sync_source, lead_data, type, traceback
- **CRMBooking**: reference_doctype, reference_docname
- `INT-R01` Lead sync sources currently support Facebook only; the access token is stored as a Password field and pages are fetched on insert.
- `INT-R02` Only one enabled sync source may exist per Facebook lead form.
- `INT-R03` Sync runs on a configured frequency - Every 5, 10 or 15 Minutes, Hourly, Daily or Monthly - via scheduled jobs, plus a manual sync that enqueues a background job outside developer mode.
- `INT-R04` Facebook form questions are mapped to lead fields through a question mapping; synced leads get source "Facebook" plus facebook_lead_id and facebook_form_id.
- `INT-R05` A lead is skipped when its facebook_lead_id already exists or when mapped field values match another lead from the same form; failures are written to Failed Lead Sync Log with the lead payload and traceback.
- `INT-R06` Telephony providers Twilio and Exotel create call logs; only calls verified through the provider API - never webhook payloads - feed SLA response recording.
- `INT-R07` WhatsApp features are restricted to System Manager, Sales Manager and Sales User roles, and messages on CRM Lead and CRM Deal are managed doctypes whose recipient changes require confirmation.
- `INT-R08` Lead and deal updates emit automation events, deal updates may create an ERPNext Customer when configured, and automation flows enforce author limits.
- `INT-R09` Domain enrichment runs as a best-effort background job on organization and deal creation and never blocks the save.

**Stories:**
- `INT-UC01` [P1] Facebook leads flow into CRM automatically on schedule (INT-R02, INT-R03, INT-R04, INT-R05)
  - Given an enabled daily source, when the scheduler runs, then new form leads become CRM Leads
  - Given a duplicate facebook_lead_id, when syncing, then the lead is skipped and logged
  - Given a second enabled source for the same form, when saved, then validation fails
- `INT-UC02` [P1] Verified Twilio call updates lead SLA status (INT-R06)
  - Given a provider-verified completed outgoing call, when processed, then matching records are credited
  - Given a webhook-only call claim, when processed, then it is not trusted
- `INT-UC03` [P2] Sales user messages a lead over WhatsApp (INT-R07)
  - Given a non-sales role, when calling WhatsApp endpoints, then access is denied
  - Given a recipient phone change, when saving the message, then confirmation is required

## Non-functional
- `NF01` Statuses are master data (CRM Lead Status, CRM Deal Status) with a type of Open, Ongoing, On Hold, Won or Lost; deal statuses additionally carry a probability percent.
- `NF02` Every status change on a lead or deal appends a CRM Status Change Log row with from/to status and type, timestamps, owner and duration.
- `NF03` Lead and deal reads are permission-scoped to owned records plus ToDo-assigned records, or to the sales-hierarchy subtree when enabled; create is never restricted by hierarchy.
- `NF04` Communication timestamps (last_inbound_at, last_outbound_at, awaiting_reply_since) only move forward; older messages synced late never overwrite newer state.
- `NF05` SLA selection prefers priority-matched enabled SLAs within their date window and evaluates a safe-eval condition per SLA, trying the default SLA last.
- `NF06` Product rows compute amount, discount and net amounts from qty, rate and discount percentage; parent total and net_total are sums of the rows.
- `NF07` Exchange rates are stored per organization and deal relative to the FCRM Settings system currency and recomputed when currency changes.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream frappe/crm at commit 71412cea4bcc4957c94bd6e120393262eb9b9521 on branch develop.
- `A02` Only the Frappe app backend (crm/ Python package, doctypes, hooks, permissions, integrations) is extracted; the Vue 3 frontend, frappe-ui and e2e tests are excluded.
- `A03` Contact, ToDo, Communication, Comment and User are Frappe core doctypes referenced by CRM; only CRM-side rules are specified.
- `A04` Seeded status names come from crm/install.py defaults; sites may customize them, so rules reference status types and the documented defaults.

## Constraints
- **team**: na: community-maintained open-source project, no single owning team
- **deadline**: na: no fixed deadline; releases follow the Frappe framework cadence
- **budget_monthly**: na: self-hosted Frappe app with no mandatory SaaS spend
- **infra_allowed**: ['frappe', 'python', 'mariadb', 'redis', 'node', 'vue', 'docker']
- **infra_forbidden**: ['kubernetes', 'kafka', 'microservices']

## Technical plan
- **framework**: Frappe Framework v15 (Python) with DocType-per-entity data model
- **database**: MariaDB via Frappe ORM
- **cache_queue**: Redis with RQ background workers for sync, SLA and enrichment jobs
- **frontend**: Vue 3 CRM frontend and Frappe Desk
- **integrations**: Server-side adapters for Facebook Lead Ads, Twilio/Exotel telephony, WhatsApp and ERPNext
- `D01` Every business entity is a Frappe DocType with controllers, permissions and hooks rather than a bespoke schema
  - because: constraints allow the Frappe/MariaDB stack; DocTypes give CRUD, permissions, comments and timeline for free
  - rejected: Custom relational schema or a separate ORM layer
  - accepted_loss: DocType metadata drives behavior, so rules are scattered across hooks and controllers
  - revisit_when: DocType overhead or metadata-driven behavior becomes a bottleneck
- `D02` Territories and sales hierarchy are nested-set trees ordered by lft/rgt with cached subtree lookups invalidated on write
  - because: TER-R01 through TER-R06 require efficient subtree visibility for permission scoping
  - rejected: Adjacency-list parent pointers only, or materialized path strings
  - accepted_loss: Every hierarchy write must renumber lft/rgt ranges and drop cached subtrees
  - revisit_when: Trees grow deep enough that range updates become a contention point
- `D03` Lead conversion runs as a serialized server-side transaction that creates or reuses Contact and CRM Organization before the Deal
  - because: LEA-R11 forbids duplicate conversion under concurrency and LEA-R12 defines the reuse matching rules
  - rejected: Client-orchestrated multi-step conversion
  - accepted_loss: Conversion is all-or-nothing; partial progress is rolled back
  - revisit_when: Incremental or resumable conversion becomes a product requirement
- `D04` Only provider-verified telephony callbacks count as SLA responses; webhook bodies alone never qualify
  - because: ACT-R05 and INT-R06 prevent spoofed webhooks from closing SLA clocks
  - rejected: Trusting caller-supplied call status in webhook payloads
  - accepted_loss: Legitimate calls without provider verification do not count toward SLA
  - revisit_when: A provider offers a verifiable callback signature scheme
- `D05` Lead, deal and communication statuses are configurable master data with type and probability, not hard-coded enums
  - because: MAS-R01 and MAS-R02 seed tenant-customizable pipelines; Lost-type statuses drive lost_reason validation
  - rejected: Fixed status enum in code
  - accepted_loss: Status semantics depend on master data being correctly configured
  - revisit_when: Pipeline semantics need stronger type guarantees

## Data model
- **CRMOrganization**: organization_name, website, industry, territory, currency, exchange_rate, annual_revenue, no_of_employees, organization_logo, address
  - territory -> CRMTerritory (many-to-one)
- **Contact**: first_name, last_name, email_id, mobile_no, phone, company_name
- **CRMContacts**: contact, is_primary, full_name, email, mobile_no, phone
  - contact -> Contact (many-to-one)
- **CRMCallLog**: id, caller, receiver, type, status, duration, from_number, to, start_time, end_time, note, recording_url, medium, telephony_medium, reference_doctype, reference_docname, links
- **CRMTask**: reference_doctype, reference_docname, allocated_to, status, date
- **FCRMNote**: reference_doctype, reference_docname, content
- **Communication**: communication_medium, sent_or_received, subject
- **CRMDeal**: deal_name, organization, organization_name, contact, contacts, lead, status, deal_owner, deal_value, expected_deal_value, expected_closure_date, closed_date, probability, currency, exchange_rate, annual_revenue, industry, territory, source, next_step, lost_reason, lost_notes, products, total, net_total, sla, sla_status, communication_status, status_change_log
  - organization -> CRMOrganization (many-to-one)
  - contact -> Contact (many-to-one)
  - lead -> CRMLead (many-to-one)
  - status -> CRMDealStatus (many-to-one)
  - territory -> CRMTerritory (many-to-one)
  - contacts -> CRMContacts (one-to-many)
  - status_change_log -> CRMStatusChangeLog (one-to-many)
- **CRMDealStatus**: deal_status, type, probability, position, color
- **CRMLead**: lead_name, first_name, middle_name, last_name, salutation, organization, email, mobile_no, phone, website, source, status, lead_owner, territory, industry, lost_reason, lost_notes, converted, lead_temperature, lead_score, products, total, net_total, sla, sla_status, communication_status, last_inbound_at, last_outbound_at, awaiting_reply_since, status_change_log
  - organization -> CRMOrganization (many-to-one)
  - status -> CRMLeadStatus (many-to-one)
  - territory -> CRMTerritory (many-to-one)
  - status_change_log -> CRMStatusChangeLog (one-to-many)
- **CRMLeadStatus**: lead_status, type, position, color
- **CRMCommunicationStatus**: status
- **CRMLostReason**: lost_reason, description
- **CRMLeadSource**: source_name, details
- **CRMIndustry**: industry
- **CRMProduct**: product_name, product_code, standard_rate
- **CRMServiceLevelAgreement**: name, apply_on, enabled, condition, start_date, end_date, default
  - priority -> CRMServiceLevelPriority (one-to-many)
- **CRMServiceLevelPriority**: priority, parent
  - parent -> CRMServiceLevelAgreement (many-to-one)
- **CRMStatusChangeLog**: parent, parenttype, from_status, to_status, from_type, to_type, from_date, to_date, duration, log_owner
- **CRMTerritory**: territory_name, parent_crm_territory, is_group, territory_manager, lft, rgt
  - parent_crm_territory -> CRMTerritory (many-to-one)
- **CRMSalesHierarchy**: user, reports_to, is_group, enabled, full_name, lft, rgt
  - reports_to -> CRMSalesHierarchy (many-to-one)
- **LeadSyncSource**: type, enabled, access_token, facebook_lead_form, facebook_page, background_sync_frequency, last_synced_at
- **FailedLeadSyncLog**: lead_sync_source, lead_data, type, traceback
  - lead_sync_source -> LeadSyncSource (many-to-one)
- **CRMBooking**: reference_doctype, reference_docname

## Contracts
- Contract `website-lead-capture` [http] Website Forms -> leads (LEA-R14, INT-R04)
  - idempotency: Submissions are enriched then inserted; duplicates handled by upstream form source markers (LEA-R14)
- Contract `facebook-lead-sync` [job] integrations -> leads (INT-R01, INT-R02, INT-R03, INT-R04, INT-R05)
  - idempotency: A lead whose facebook_lead_id already exists is skipped (INT-R05)
  - on_failure: Failed pulls write a FailedLeadSyncLog row with the traceback; the next scheduled run retries the window
- Contract `lead-conversion` [job] leads -> accounts -> deals (LEA-R11, LEA-R12, LEA-R13, LEA-R14)
  - idempotency: Conversion is serialized and repeat conversions follow the if_converted mode (LEA-R11, LEA-R13)
  - on_failure: The transaction rolls back; the lead stays unconverted and the error surfaces to the user
- Contract `telephony-call-webhook` [http] Twilio -> activities (INT-R06, ACT-R05, ACT-R06, ACT-R07)
  - idempotency: Verified callbacks deduplicate by call id; unmatched numbers create no records (ACT-R06)
- Contract `sla-evaluation` [job] masters -> leads -> deals (LEA-R09, MAS-R04, MAS-R08, ACT-R05)
  - idempotency: SLA selection prefers priority matches inside the date window and the default last (LEA-R09, MAS-R04)
  - on_failure: A failed evaluation leaves the previous sla_status; the next save or tick re-evaluates
- Contract `erpnext-customer-sync` [event] deals -> ERPNext (INT-R08)
  - idempotency: Automation events deduplicate by deal id on the ERPNext side (INT-R08)
  - on_failure: Failed ERPNext customer creation is retried by the automation runner; the deal save is not blocked
- Contract `territory-visibility-scope` [http] territories -> leads -> deals -> accounts (TER-R05, TER-R06, TER-R07, TER-R08, TER-R09)
  - idempotency: Read scoping is deterministic: hierarchy subtree when enabled, ownership otherwise (TER-R05..TER-R09)
- Contract `activity-timeline` [screen] activities -> Frappe Desk UI (ACT-R03, ACT-R04, ACT-R10)
  - idempotency: Timeline merge is read-only over calls, notes, tasks, SLA events, emails and comments (ACT-R10)

---
Gate status: OK
