# Spec (generated; do not edit)

**Open-source constituent relationship management platform where staff manage contacts, relationships, donations, memberships and campaigns from a single database.**  (size L)

**Users:** admin: Administrator who configures option groups, custom fields, permissions, dedupe rules and extensions; staff: CRM user (authenticated backend or APIv3/APIv4 caller) who creates and edits contacts, contributions, memberships, campaigns and activities within granted permissions; anonymous: Unauthenticated web visitor who can submit contribution pages and event registrations but has no CRM write access; system: Hooks, scheduled jobs, payment processors and background workers that generate records, recalculate statuses and send receipts

**Scope:** contact core records, location entities (email, phone, address), dedupe rule groups, trash/restore and soft-delete semantics; directional relationships between typed contacts, household memberships and reserved relationship types; static and smart groups, group-contact status history, opt-out rows, group nesting and tags; contributions, financial types, payments, refunds, recurring contributions, soft credit and contribution pages; membership types, date-derived membership statuses, renewal and cancellation flows; campaign hierarchy, types, statuses, goals and campaign-contact links; activities, activity statuses, source/target contact links and email revision tracking

**Out of scope:** user accounts, role administration, ACL matrix and extension management UI; event and participant entities, pledge entities and case management (extracted separately); custom field definition internals beyond generic attachment to entities; payment processor gateway protocols (Stripe, PayPal, Authorize.net specifics); message template rendering details, mailing engine and CiviMail internals; frontend themes, AngularJS screens and administrative UI layout

## contacts (CON) - Contact core records for individuals, households and organizations, their location data, dedupe rules and trash/restore lifecycle.
- **Contact**: id, contact_type, contact_sub_type, display_name, first_name, last_name, legal_name, is_deleted, is_deceased, do_not_email, do_not_sms, do_not_phone, is_opt_out, source, created_date, created_id, modified_date
- **Address**: id, contact_id, is_primary, street_address, supplemental_address_1, city, postal_code, country_id, state_province_id, county_id
- **Email**: id, contact_id, email, is_primary, is_bulk_mail, on_hold, hold_date, reset_date, signature_text
- **Phone**: id, contact_id, phone, phone_numeric, is_primary, location_type_id, do_not_call
- States Contact: active -> trashed | active
- `CON-R01` Contacts are typed as Individual, Household or Organization; household members link to their household through relationships rather than a direct parent field.
- `CON-R02` Each contact keeps at most one primary record per location type (email, phone, address, IM, OpenID); setting a new primary clears the previous one.
- `CON-R03` Display name is derived per contact type (person name for individuals, organization name for organizations) and greetings such as email greeting default from addressee fields unless overridden.
- `CON-R04` Deleting a contact is a soft delete that sets is_deleted=1 and trashes related records such as activities, contributions, memberships and relationships in the same operation.
- `CON-R05` A trashed contact can be restored, which clears is_deleted and unties the cascade; restore requires the access deleted contacts permission.
- `CON-R06` The deceased flag (is_deceased) marks deceased contacts and participates in dedupe and display rules.
- `CON-R07` Communication suppression flags (do_not_email, do_not_sms, do_not_phone, is_opt_out, email on_hold) block outbound channels for the contact.
- `CON-R08` Dedupe rule groups are scoped per contact type (Individual, Household, Organization); each matched field adds its configured rule weight and a candidate pair qualifies when the sum reaches the group threshold.
- `CON-R09` Dedupe exceptions are persistent records that exclude a known pair of contacts from duplicate matching.
- `CON-R10` Supervised (reserved) rule groups drive blocking duplicate checks while unsupervised groups feed review queues for imports and forms.
- `CON-R11` Contact source records the originating channel (web form, import, API, event) at creation and is available for filtering and reporting.
- `CON-R12` Organization and household billing fields are back-filled from the contact's primary address when not explicitly provided.

**Stories:**
- `CON-UC01` [P1] Staff creates a contact with primary email, phone and address (CON-R01, CON-R02, CON-R03)
  - Given a new Individual contact with a primary email submitted, when the contact is saved, then the email row has is_primary=1
  - Given a second primary email for the same contact type, when it is saved, then the previous email loses its primary flag
- `CON-UC02` [P1] Staff trashes and later restores a contact (CON-R04, CON-R05)
  - Given an active contact, when it is deleted, then the contact and its child records are marked deleted rather than removed
  - Given a trashed contact and a user with access deleted contacts permission, when restore runs, then is_deleted is cleared
- `CON-UC03` [P1] Import detects a probable duplicate contact (CON-R08, CON-R09, CON-R10)
  - Given two contacts matching enough weighted dedupe fields to reach the rule group threshold, when duplicate detection runs, then the pair is reported as a duplicate candidate
  - Given a dedupe exception for that pair, when detection runs, then the pair is excluded
- `CON-UC04` [P2] Staff marks a contact as deceased and suppresses communications (CON-R06, CON-R07)
  - Given a contact flagged is_deceased, when communication lists are built, then the contact is excluded from mailings

## relationships (REL) - Directional typed relationships between contacts, including household membership types and validity windows.
- **RelationshipType**: id, name_a_b, name_b_a, contact_type_a, contact_type_b, contact_sub_type_a, contact_sub_type_b, is_active, is_reserved, is_contact_a_to_b, is_symmetric
- **Relationship**: id, contact_id_a, contact_id_b, relationship_type_id, start_date, end_date, is_active
- States Relationship: active -> inactive | active
- `REL-R01` Relationship types bind a source contact type (contact_type_a) to a target contact type (contact_type_b) and are directional: the same type renders name_a_b and name_b_a labels per side.
- `REL-R02` Creating a relationship validates that both endpoint contacts match the allowed contact types (and subtypes when defined) of the relationship type.
- `REL-R03` A relationship row stores contact_id_a and contact_id_b explicitly; searches can resolve either direction (a_b or b_a) through the stored orientation.
- `REL-R04` Reserved relationship types (such as household member links) are protected configuration rows that enforce household structure and cannot be freely repurposed.
- `REL-R05` Symmetric relationship types produce a single relationship row interpreted in both directions; asymmetric types keep one direction only.
- `REL-R06` Relationships carry optional start_date and end_date bounding when the link is valid; queries outside the window exclude the row.
- `REL-R07` Deleting or trashing a contact cascades to its relationship rows, deactivating them consistently with the contact's deletion state.
- `REL-R08` Relationship lookups are served by a denormalized relationship cache that keeps both directions indexed for fast contact queries.
- `REL-R09` Membership types may reference a relationship type and direction to require (or forbid) that members hold a specific link to an organization contact.

**Stories:**
- `REL-UC01` [P1] Staff links an individual to an organization with an employment relationship (REL-R01, REL-R02, REL-R03)
  - Given an Individual and an Organization contact and an 'Employee of' relationship type, when the relationship is created, then contact_id_a is the individual and contact_id_b the organization
  - Given a relationship type restricted to Organization targets, when applied to a Household contact, then creation is rejected
- `REL-UC02` [P1] Staff adds a household member (REL-R04, REL-R06)
  - Given a Household contact and an Individual, when the household member relationship is created with a start date, then the member appears in the household until end_date
- `REL-UC03` [P2] Staff ends a relationship (REL-R06, REL-R07)
  - Given an active relationship with an end_date in the past, when relationships are queried, then the row is inactive for reporting

## groups-tags (GRP) - Static and smart groups, mailing-list opt-outs, group nesting and polymorphic tags on contacts and other entities.
- **Group**: id, name, title, description, group_type_id, is_active, saved_search_id, parents, children, where
- **GroupContact**: id, contact_id, group_id, status, location_id, date_added
- **SubscriptionHistory**: id, contact_id, group_id, status, date
- **Tag**: id, name, parent_id, used_for_contact, used_for_activity, color
- **EntityTag**: id, entity_table, entity_id, tag_id
- States GroupContact: Added -> Removed | Deleted
- `GRP-R01` Groups are either static groups whose membership is stored explicitly in group_contact rows or smart groups whose membership is computed from a saved search.
- `GRP-R02` Group types distinguish Access Control groups (permission grouping) from Mailing List groups (bulk email targets).
- `GRP-R03` A contact joins a static group through a GroupContact row; unique contact+group pairs prevent duplicate membership.
- `GRP-R04` GroupContact status transitions are Added, Removed and Deleted; removing writes a SubscriptionHistory record preserving the transition date and actor.
- `GRP-R05` Mailing-list groups keep opt-out rows with a distinct status so that an explicit unsubscribe survives later group recalculation.
- `GRP-R06` Removing a contact from a mailing list marks the contact do-not-email semantics through the opt-out row rather than deleting membership history.
- `GRP-R07` Groups can nest: child groups inherit parent membership for access control evaluation while mailing lists treat nesting as reporting structure.
- `GRP-R08` Smart group membership is rebuilt when the saved search criteria or its referenced data changes; static membership is never recomputed.
- `GRP-R09` Tags are hierarchical (parent_id chains) and may be flagged for use on contacts, activities and other entity tables.
- `GRP-R10` Tagging is polymorphic: the entity_tag link table stores entity_table plus entity_id so the same tag can label contacts, activities, contributions and other records.

**Stories:**
- `GRP-UC01` [P1] Staff adds contacts to a mailing list and later unsubscribes one (GRP-R03, GRP-R04, GRP-R05)
  - Given a static mailing list, when a contact is added, then a GroupContact row with status Added exists
  - Given a member of the list, when they unsubscribe, then an opt-out row is recorded and history shows the Removed transition
- `GRP-UC02` [P1] Staff maintains a smart group for lapsed donors (GRP-R01, GRP-R08)
  - Given a saved search defining lapsed donors, when smart-group rebuild runs, then membership reflects the current search results
- `GRP-UC03` [P2] Staff tags a contribution-linked activity with a campaign tag (GRP-R09, GRP-R10)
  - Given a hierarchical tag, when it is applied to a contribution record, then an entity_tag row links tag_id to the contribution entity_table and id

## contributions (CTB) - Donations and payments: contributions, financial types, payment completion, refunds, recurring schedules, soft credit and contribution pages.
- **Contribution**: id, contact_id, financial_type_id, contribution_status_id, total_amount, net_amount, fee_amount, currency, receive_date, trxn_id, invoice_id, contribution_recur_id, payment_instrument_id, is_template, non_deductible_amount, honor_contact_id, campaign_id
- **FinancialType**: id, name, description, is_active, is_deductible, is_reserved
- **ContributionRecur**: id, contact_id, amount, frequency_unit, frequency_interval, contribution_status_id, start_date, next_scheduled_date, installment_number, payment_token_id, auto_renew
- **Payment**: id, contribution_id, financial_trxn_id, total_amount, currency, payment_date, is_completed, is_refunded, instrument_id
- **ContributionSoft**: id, contribution_id, contact_id, amount, soft_credit_type_id
- **LineItem**: id, contribution_id, price_field_value_id, label, qty, unit_price, line_total, tax_amount, line_total_inclusive
- States Contribution: Pending -> Completed | Cancelled | Failed | In Progress | Refunded | Partially paid | Pending refund | Chargeback
- States ContributionRecur: Pending -> Completed | Cancelled | Failed
- `CTB-R01` Contribution statuses are an option group with shipped values Completed, Pending, Cancelled, Failed, In Progress, Refunded, Partially paid, Pending refund, Chargeback and Template.
- `CTB-R02` A contribution requires a contact and a financial type; amounts are stored in the contribution currency with five-decimal comparison precision for payment math.
- `CTB-R03` Creating a contribution rejects duplicate transaction or invoice identifiers: a matching trxn_id or invoice_id on another record raises a duplicate-record error naming the existing ids.
- `CTB-R04` Financial types are organization-configurable categories (Donation, Member Dues, Event Fee and similar) with is_active, is_deductible and is_reserved flags; inactive types are hidden from new entries.
- `CTB-R05` A completed payment updates the related contribution to Completed when paid amounts cover the outstanding balance; partial coverage yields the Partially paid status.
- `CTB-R06` Refund flows move the contribution through Pending refund to Refunded, and chargebacks set the Chargeback status while keeping the audit trail of transactions.
- `CTB-R07` Recurring contributions schedule installments by frequency_unit and frequency_interval, track next_scheduled_date and installment_number, and carry their own status list (Completed, Pending, Cancelled, Failed).
- `CTB-R08` Soft credit records attribute part of a contribution to a different contact with an amount and a credit type such as pcp or honorary recognition.
- `CTB-R09` Contribution line items decompose the total into price-field items with quantities, unit prices, tax amounts and tax-inclusive totals; the non-deductible portion is stored separately.
- `CTB-R10` Contribution pages are public-facing forms with goals, premiums, membership options and thank-you receipt templates; submissions create pending contributions tied to the page.
- `CTB-R11` Each contribution receives a generated invoice_id used for payment processor reconciliation and receipt numbering.
- `CTB-R12` Template contributions backing recurring schedules carry is_template=1 (or status Template) so they are excluded from financial reports and member-facing lists.

**Stories:**
- `CTB-UC01` [P1] Staff records an offline donation (CTB-R02, CTB-R03, CTB-R04, CTB-R09)
  - Given a contact and an active financial type, when a contribution of 100 USD is saved, then line items, totals and currency are stored consistently
  - Given an existing contribution with trxn_id T-1, when another contribution reuses T-1, then creation fails with a duplicate-record error
- `CTB-UC02` [P1] Anonymous visitor donates through a contribution page (CTB-R10, CTB-R05)
  - Given a published contribution page, when a visitor submits payment, then a pending contribution is created and completion flips it to Completed
- `CTB-UC03` [P1] Staff sets up a monthly recurring donation (CTB-R07, CTB-R12)
  - Given a contact and monthly frequency, when the recurring contribution is created, then a template contribution and schedule exist with the next installment date
  - Given the schedule is cancelled, when the next scheduled run executes, then no new contribution is generated
- `CTB-UC04` [P2] Staff credits a donation to an honoree (CTB-R08)
  - Given a completed contribution, when soft credit is added for another contact with type pcp, then a ContributionSoft row records the credited amount

## memberships (MEM) - Membership types and memberships whose status is derived from join/start/end dates and status rules including grace periods and overrides.
- **MembershipType**: id, name, membership_type, financial_type_id, minimum_fee, duration_unit, duration_interval, period_type, fixed_period_start_day, fixed_period_rollover_day, auto_renew, relationship_type_id, relationship_direction, member_of_contact_id, domain_id, visibility, is_active
- **MembershipStatus**: id, name, label, is_current_member, is_admin, is_default, is_active, start_event, end_event, start_event_adjust_unit, start_event_adjust_interval, end_event_adjust_unit, end_event_adjust_interval
- **Membership**: id, contact_id, membership_type_id, status_id, join_date, start_date, end_date, is_override, is_pay_later, owner_membership_id, contribution_recur_id, campaign_id
- **MembershipLog**: id, membership_id, status_id, modified_id, modified_date
- **MembershipPayment**: id, membership_id, contribution_id
- States Membership: Pending -> New | Current | Grace | Expired | Cancelled | Deceased
- `MEM-R01` Membership types define name, financial type, minimum_fee, duration_unit/interval, period type (fixed dates or rolling), auto-renew flag and visibility.
- `MEM-R02` Membership status is derived from join_date, start_date and end_date against status rules: each status declares start/end events with optional adjust unit and interval, and the status whose adjusted window contains the reference date wins.
- `MEM-R03` Statuses flagged is_current_member count as active memberships; New, Current and Grace are the shipped current-member statuses while Expired, Cancelled, Pending and Deceased are not.
- `MEM-R04` An is_override flag on the membership freezes the manually set status so date recalculation does not overwrite the admin choice.
- `MEM-R05` Pending and Grace memberships generate scheduled membership-activity reminders until the status resolves to a non-pending state.
- `MEM-R06` Status changes write a MembershipLog row and a change-status activity recording previous and new status plus the acting user.
- `MEM-R07` Membership types may require members to hold a relationship to an organization contact (relationship_type_id plus direction and member_of_contact_id) before joining.
- `MEM-R08` Renewals extend start/end dates per the type duration; lifetime types have no end date and use the lifetime exception.
- `MEM-R09` Membership payments link memberships to contributions and recurring schedules so renewals post the configured financial type fee.
- `MEM-R10` Deleting a membership has a preserve-contribution option: by default the linked contribution is removed with it, otherwise it is kept for audit.
- `MEM-R11` Membership blocks record admin-imposed restrictions on a membership separate from its computed status.
- `MEM-R12` Membership domain_id scopes types to domains, and visibility controls which types appear on public forms.

**Stories:**
- `MEM-UC01` [P1] Staff enrolls a contact in an annual membership (MEM-R01, MEM-R02, MEM-R03, MEM-R08)
  - Given a membership type with 1-year duration and minimum fee, when a membership is created with join_date today, then start/end dates are computed and status resolves to New or Current
  - Given a membership whose end_date passes, when status recalculation runs, then status flips to Expired
- `MEM-UC02` [P1] Admin overrides a membership status manually (MEM-R04, MEM-R06)
  - Given a membership with is_override set and a manual status, when dates change, then the status is preserved and a log row records the change
- `MEM-UC03` [P2] Staff cancels a membership keeping its contribution (MEM-R10, MEM-R09)
  - Given a paid membership with linked contribution, when it is deleted with preserve contribution, then the contribution record remains while the membership is removed

## campaigns (CAM) - Campaigns as hierarchical marketing containers that link contacts, groups, activities and contributions for attribution and goal tracking.
- **Campaign**: id, name, title, description, campaign_type_id, status_id, parent_id, is_active, start_date, end_date, goal_revenue, goal_general, actual_revenue, actual_cost, expected_revenue, expected_cost, external_identifier, exposure, url, managers
- **CampaignGroup**: id, campaign_id, entity_table, entity_id, group_type
- States Campaign: Planned -> In Progress -> Completed | Cancelled
- `CAM-R01` Campaigns carry a type (such as petition, email blast or event), a status and are hierarchical via parent_id so sub-campaigns roll up to parents.
- `CAM-R02` Campaign status is an option group with shipped values Planned, In Progress, Completed and Cancelled.
- `CAM-R03` Campaigns define goals as goal_revenue and goal_general plus expected_revenue/expected_cost; actual_revenue and actual_cost are computed from attributed records.
- `CAM-R04` Attribution links any entity (contacts, groups, activities, contributions, memberships) to a campaign through campaign group rows storing entity_table and entity_id plus the campaign's group_type.
- `CAM-R05` Activating a campaign (is_active) makes it selectable in attribution dropdowns across components; inactive campaigns remain for historical reporting.
- `CAM-R06` Campaign date window (start_date/end_date) bounds reporting but does not block attribution outside the window.
- `CAM-R07` External identifier stores a third-party campaign key for matching imports and integrations.
- `CAM-R08` Campaign managers are contact references assigned to coordinate the campaign, distinct from the campaign's own contact linkage.

**Stories:**
- `CAM-UC01` [P1] Staff creates a fundraising campaign with a revenue goal (CAM-R01, CAM-R02, CAM-R03, CAM-R05)
  - Given a new campaign with goal_revenue 10000, when it is activated, then contributions attributed to it accumulate actual_revenue toward the goal
- `CAM-UC02` [P1] Staff attributes donations to a campaign (CAM-R04)
  - Given a contribution and an active campaign, when campaign_id is set on the contribution, then campaign reporting includes that contribution
- `CAM-UC03` [P2] Staff nests a sub-campaign under a parent drive (CAM-R01, CAM-R03)
  - Given a parent campaign, when a child campaign is created with parent_id, then child metrics roll up in parent reporting

## activities (ACT) - Activities (calls, meetings, emails, tasks) linking source and target contacts with statuses, types and revision tracking.
- **Activity**: id, activity_type_id, subject, details, activity_date_time, status_id, is_current_revision, source_contact_id, parent_id, campaign_id, contribution_id, membership_id, is_test, is_bulk_email, result
- **ActivityContact**: id, activity_id, contact_id, record_type_id
- **ActivityStatus**: id, name, label, is_reserved, is_default
- **ActivityType**: id, name, label, is_reserved, icon
- States Activity: Scheduled -> Completed | Cancelled | Left Message | Unreachable | Not Required | Available | No-show
- `ACT-R01` Activities require an activity_type_id and subject; shipped types include Call, Meeting, Email, Task, Phone Call and note-style records.
- `ACT-R02` Activity status is an option group with shipped values Scheduled, Completed, Cancelled, Left Message, Unreachable, Not Required, Available and No-show.
- `ACT-R03` Activities link to contacts through activity_contact rows with a record_type distinguishing source (with whom) from target (on behalf of) participants.
- `ACT-R04` Email activities are revisioned: a parent activity links child revisions and only one row carries is_current_revision=1 at a time.
- `ACT-R05` Activities may point at the entity that generated them (contribution_id, membership_id, event or case references) so financial and membership records keep an audit trail.
- `ACT-R06` Assignee (source_contact_id/assignee fields) drives reminder scheduling; activities in Pending or Scheduled states create follow-up reminders.
- `ACT-R07` Bulk email sends create one activity per recipient batch with is_bulk_email flagged and link back to the mailing.
- `ACT-R08` is_test marks activities created by test transactions so they are excluded from real reporting.
- `ACT-R09` Activity duration and result fields capture outcome notes for calls and meetings; result values are option-group driven.

**Stories:**
- `ACT-UC01` [P1] Staff logs a call with a contact (ACT-R01, ACT-R02, ACT-R03)
  - Given a contact, when staff creates a Phone Call activity with status Completed, then the activity links the contact as source and records subject, date and result
- `ACT-UC02` [P1] System sends an email and tracks revisions (ACT-R04, ACT-R07)
  - Given an email activity sent to a group, when a revision is created, then the previous revision loses is_current_revision and the new one holds it
- `ACT-UC03` [P2] Staff links a follow-up activity to a contribution (ACT-R05, ACT-R06)
  - Given a contribution, when staff schedules a thank-you call, then the activity stores the contribution reference and assignee for reminders

## Non-functional
- `NF01` Monetary amounts are stored per currency and compared with bcmath precision of 5 decimal places; payment completion checks compare amounts at that precision.
- `NF02` Most entities use soft delete (is_deleted flag) and restore flows; hard deletion is reserved for explicitly supported operations such as dedupe exceptions or custom values.
- `NF03` Status and type lists are option-group driven and extensible by administrators; shipped values are defaults, not closed enums, unless a rule states otherwise.
- `NF04` Multi-value entity writes (contact with addresses, contribution with line items) run inside database transactions so partial writes roll back together.
- `NF05` Permission checks run per entity/action in the backend layer for APIv3 and APIv4 calls; frontend hiding is not relied upon for authorization.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 2dc7a1f on the master branch; coverage is partial and focused on CRM core entities.
- `A02` API versioning follows CiviCRM conventions (APIv3 legacy plus APIv4 entity actions); versioning policy details were not fully extracted.

## Constraints
- **team**: civicrm/civicrm-core open-source community steered with CiviCRM LLC involvement
- **deadline**: na: catalog extraction of an existing open-source project, no delivery deadline
- **budget_monthly**: na: self-hosted open-source CRM, no subscription budget
- **infra_allowed**: ['PHP runtime provided by the CMS host', 'MySQL or MariaDB database', 'Apache or Nginx web server', 'cron for scheduled membership and contribution jobs']
- **infra_forbidden**: ['proprietary module required for core CRM entities']

## Technical plan
- **backend**: PHP application (civicrm-core) embedded in Drupal, WordPress or Backdrop CMS hosts
- **orm**: CiviCRM DAO layer over the host CMS database API
- **datastore**: MySQL/MariaDB single database per installation (multi-tenant discarded)
- **api**: APIv3 legacy actions plus APIv4 entity actions with per-entity permission checks (NF05)
- **frontend**: Smarty templates and AngularJS admin screens (out of scope)
- **jobs**: cron-triggered jobs for membership status recalculation and recurring contributions
- `D01` Run as PHP inside a host CMS (Drupal, WordPress or Backdrop) instead of standalone
  - because: Upstream civicrm-core ships CMS integration modules, settings and hooks; authentication and users are delegated to the host (discarded auth pack)
  - rejected: A standalone CRM application with its own user system
  - accepted_loss: Release cadence and bootstrap are coupled to the host CMS
  - revisit_when: Upstream ships a supported standalone runtime
- `D02` Keep all CRM entities in one relational database
  - because: Vision and schema share one database; multi-tenant isolation was verified absent (discarded multi-tenant pack)
  - rejected: Per-domain or per-campaign data stores
  - accepted_loss: One large shared schema serves every entity
  - revisit_when: Upstream introduces sharding or per-tenant databases
- `D03` Model statuses and types as extensible option groups, not closed enums
  - because: NF03: option-group values are administrator-extensible defaults, not closed enums
  - rejected: Fixed enum columns for statuses and financial types
  - accepted_loss: Referential integrity for option values is enforced in code, not the schema
  - revisit_when: Upstream makes any option group a closed set
- `D04` Use soft delete with restore flows for most entities
  - because: NF02: is_deleted flags and restore flows are the default; hard deletion is reserved for explicit operations
  - rejected: Hard deletes as the default removal mechanism
  - accepted_loss: Deleted rows persist and every query must respect is_deleted
  - revisit_when: Upstream changes the deletion model for core entities
- `D05` Store and compare monetary amounts with bcmath precision of 5 decimal places
  - because: NF01: amounts are per currency and payment completion compares at 5-decimal precision
  - rejected: Float or integer-cent storage for money
  - accepted_loss: Amount handling must consistently use bcmath helpers
  - revisit_when: Upstream adopts a different monetary precision contract

## Data model
- **Activity**: id, activity_type_id, subject, details, activity_date_time, status_id, is_current_revision, source_contact_id, parent_id, campaign_id, contribution_id, membership_id, is_test, is_bulk_email, result
  - activity_type_id -> ActivityType (many-to-one)
  - status_id -> ActivityStatus (many-to-one)
  - source_contact_id -> Contact (many-to-one)
  - parent_id -> Activity (many-to-one)
  - campaign_id -> Campaign (many-to-one)
  - contribution_id -> Contribution (many-to-one)
  - membership_id -> Membership (many-to-one)
- **ActivityContact**: id, activity_id, contact_id, record_type_id
  - activity_id -> Activity (many-to-one)
  - contact_id -> Contact (many-to-one)
- **ActivityStatus**: id, name, label, is_reserved, is_default
- **ActivityType**: id, name, label, is_reserved, icon
- **Campaign**: id, name, title, description, campaign_type_id, status_id, parent_id, is_active, start_date, end_date, goal_revenue, goal_general, actual_revenue, actual_cost, expected_revenue, expected_cost, external_identifier, exposure, url, managers
  - parent_id -> Campaign (many-to-one)
- **CampaignGroup**: id, campaign_id, entity_table, entity_id, group_type
  - campaign_id -> Campaign (many-to-one)
- **Contact**: id, contact_type, contact_sub_type, display_name, first_name, last_name, legal_name, is_deleted, is_deceased, do_not_email, do_not_sms, do_not_phone, is_opt_out, source, created_date, created_id, modified_date
- **Address**: id, contact_id, is_primary, street_address, supplemental_address_1, city, postal_code, country_id, state_province_id, county_id
  - contact_id -> Contact (many-to-one)
- **Email**: id, contact_id, email, is_primary, is_bulk_mail, on_hold, hold_date, reset_date, signature_text
  - contact_id -> Contact (many-to-one)
- **Phone**: id, contact_id, phone, phone_numeric, is_primary, location_type_id, do_not_call
  - contact_id -> Contact (many-to-one)
- **Contribution**: id, contact_id, financial_type_id, contribution_status_id, total_amount, net_amount, fee_amount, currency, receive_date, trxn_id, invoice_id, contribution_recur_id, payment_instrument_id, is_template, non_deductible_amount, honor_contact_id, campaign_id
  - contact_id -> Contact (many-to-one)
  - financial_type_id -> FinancialType (many-to-one)
  - contribution_recur_id -> ContributionRecur (many-to-one)
  - honor_contact_id -> Contact (many-to-one)
  - campaign_id -> Campaign (many-to-one)
- **FinancialType**: id, name, description, is_active, is_deductible, is_reserved
- **ContributionRecur**: id, contact_id, amount, frequency_unit, frequency_interval, contribution_status_id, start_date, next_scheduled_date, installment_number, payment_token_id, auto_renew
  - contact_id -> Contact (many-to-one)
- **Payment**: id, contribution_id, financial_trxn_id, total_amount, currency, payment_date, is_completed, is_refunded, instrument_id
  - contribution_id -> Contribution (many-to-one)
- **ContributionSoft**: id, contribution_id, contact_id, amount, soft_credit_type_id
  - contribution_id -> Contribution (many-to-one)
  - contact_id -> Contact (many-to-one)
- **LineItem**: id, contribution_id, price_field_value_id, label, qty, unit_price, line_total, tax_amount, line_total_inclusive
  - contribution_id -> Contribution (many-to-one)
- **Group**: id, name, title, description, group_type_id, is_active, saved_search_id, parents, children, where
  - parents -> Group (many-to-many)
- **GroupContact**: id, contact_id, group_id, status, location_id, date_added
  - contact_id -> Contact (many-to-one)
  - group_id -> Group (many-to-one)
- **SubscriptionHistory**: id, contact_id, group_id, status, date
  - contact_id -> Contact (many-to-one)
  - group_id -> Group (many-to-one)
- **Tag**: id, name, parent_id, used_for_contact, used_for_activity, color
  - parent_id -> Tag (many-to-one)
- **EntityTag**: id, entity_table, entity_id, tag_id
  - tag_id -> Tag (many-to-one)
- **MembershipType**: id, name, membership_type, financial_type_id, minimum_fee, duration_unit, duration_interval, period_type, fixed_period_start_day, fixed_period_rollover_day, auto_renew, relationship_type_id, relationship_direction, member_of_contact_id, domain_id, visibility, is_active
  - financial_type_id -> FinancialType (many-to-one)
  - relationship_type_id -> RelationshipType (many-to-one)
  - member_of_contact_id -> Contact (many-to-one)
- **MembershipStatus**: id, name, label, is_current_member, is_admin, is_default, is_active, start_event, end_event, start_event_adjust_unit, start_event_adjust_interval, end_event_adjust_unit, end_event_adjust_interval
- **Membership**: id, contact_id, membership_type_id, status_id, join_date, start_date, end_date, is_override, is_pay_later, owner_membership_id, contribution_recur_id, campaign_id
  - contact_id -> Contact (many-to-one)
  - membership_type_id -> MembershipType (many-to-one)
  - status_id -> MembershipStatus (many-to-one)
  - owner_membership_id -> Membership (many-to-one)
  - contribution_recur_id -> ContributionRecur (many-to-one)
  - campaign_id -> Campaign (many-to-one)
- **MembershipLog**: id, membership_id, status_id, modified_id, modified_date
  - membership_id -> Membership (many-to-one)
  - status_id -> MembershipStatus (many-to-one)
- **MembershipPayment**: id, membership_id, contribution_id
  - membership_id -> Membership (many-to-one)
  - contribution_id -> Contribution (many-to-one)
- **RelationshipType**: id, name_a_b, name_b_a, contact_type_a, contact_type_b, contact_sub_type_a, contact_sub_type_b, is_active, is_reserved, is_contact_a_to_b, is_symmetric
- **Relationship**: id, contact_id_a, contact_id_b, relationship_type_id, start_date, end_date, is_active
  - contact_id_a -> Contact (many-to-one)
  - contact_id_b -> Contact (many-to-one)
  - relationship_type_id -> RelationshipType (many-to-one)

## Contracts
- Contract `api-entity-actions` [http] contacts -> API clients (CON-R01, CON-R02, CTB-R01, MEM-R01, CAM-R01, ACT-R01)
  - idempotency: APIv4 entity actions are write-once per call; permission checks run per entity/action in the backend (NF05)
- Contract `contribution-page-submit` [http] CMS host -> contributions (CTB-R02, CTB-R03, CTB-R04, CTB-R05)
  - idempotency: Contribution page submissions deduplicate by transaction id where provided
- Contract `payment-processor-webhook` [http] payment processors -> contributions (CTB-R06, CTB-R07, CTB-R08, CTB-R09)
  - idempotency: trxn_id deduplicates processor notifications; amounts compare at 5-decimal bcmath precision (NF01)
- Contract `membership-status-job` [job] memberships -> contributions -> activities (MEM-R02, MEM-R03, MEM-R04, MEM-R05, MEM-R06)
  - idempotency: Status recalculation is date-derived and idempotent; re-runs produce the same statuses
  - on_failure: Failed runs retry on the next cron invocation; partial writes roll back per NF04

---
Gate status: OK
