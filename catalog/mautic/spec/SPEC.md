# Spec (generated; do not edit)

**Marketing automation platform where teams track and identify contacts, group them into dynamic segments, nurture them through campaign flows and emails, score engagement and capture data via forms.**  (size M)

**Users:** admin: Staff user with full permission sets who configures fields, segments, campaigns, emails, points and forms; marketer: Staff user with a limited role who manages contacts and marketing resources within own/other permission scopes; api_client: External integration authenticated against the REST API that manages contacts and marketing resources; contact: Anonymous or identified visitor tracked by device cookie or IP who submits forms and receives marketing emails

**Scope:** contact profile fields, unique-identifier deduplication, merging, tracking and DoNotContact management; segment filter definition, membership rebuild and manual add/remove overrides; campaign membership, event graph, decisions, conditions, actions and scheduling modes; template and broadcast emails, variants, translations, send gating, frequency rules and delivery stats; point actions, score adjustments, score groups and threshold triggers; standalone and campaign forms, mapped fields, post-submit actions and submissions

**Out of scope:** plugin system, marketplace and third-party integration bundle internals; visual builders (email/page/focus) and their UI internals; staff user login, password recovery, sessions, OAuth and SAML flows; landing pages, focus items, dynamic content, SMS, notifications, assets, reports and dashboards; webhook bundle internals, social login and monitoring inbox bounce parsing internals; themes, translations maintenance and installer/updater machinery

## contacts (CON) - Contact profiles built from flexible fields, unique-identifier deduplication, device/IP tracking, merging, DoNotContact and companies.
- **Contact**: id, owner_id, date_added, date_identified, date_modified, last_active, points, stage_id, fields, preferred_locale, timezone
- **ContactField**: id, alias, label, type, object, is_required, is_unique_identifier, is_publicly_updatable, default_value, properties
- **IpAddress**: id, ip_address, ip_details
- **LeadDevice**: id, lead_id, tracking_id, device, device_os, signature
- **DoNotContact**: id, lead_id, channel, channel_id, reason, comments, date_added
- **Company**: id, score, fields
- **CompanyMembership**: id, company_id, lead_id, is_primary, manually_added, manually_removed
- **Tag**: id, tag
- **MergeRecord**: id, merged_id, contact_id, date_added, name
- States Contact: anonymous -> identified -> merged_into_other | deleted
- States DoNotContact: contactable -> unsubscribed | bounced | manual -> contactable
- `CON-R01` Contact profile fields are admin-defined custom fields with a unique alias, a type and flags such as required, unique identifier and publicly updatable; non-publicly-updatable fields cannot be set from public tracking input.
- `CON-R02` When incoming contact data contains non-empty values for unique identifier fields and an existing contact matches, that contact is returned and updated instead of creating a duplicate.
- `CON-R03` A contact is anonymous while it has no name, email, company or social identity value, and date_identified records the moment a contact first became known.
- `CON-R04` An untrackable request (bot, anonymized IP, privacy opt-out or prefetch) creates no contact, stores no IP address and keeps only the page path plus UTM tags of the referer.
- `CON-R05` Without a tracked device, a new anonymous contact is created per trackable request; when track_contact_by_ip is enabled and the request IP is already linked to contacts, an existing contact is reused instead.
- `CON-R06` A DoNotContact entry is scoped to contact plus channel plus optional channel item with reason 0 contactable, 1 unsubscribed, 2 bounced or 3 manual, and any active entry blocks sends on that channel.
- `CON-R07` A delivery failure classified as a bad address records a bounced DoNotContact entry for the email channel so the contact is excluded from future sends.
- `CON-R08` An unsubscribe link is validated by the send stat id hash plus a secret hash of the recipient address, and a valid unsubscribe records an unsubscribed DoNotContact entry while resubscribe removes it.
- `CON-R09` Merging contacts keeps the winner id, resolves each profile field to the value from the most recently modified contact, sums points, unions IP history, tags and companies, and hard-deletes the loser.
- `CON-R10` A merge record maps the deleted loser id to the surviving contact so later lookups of the old id return the winner.
- `CON-R11` A user may view or edit a contact only inside their granted scope: own contacts they own, other contacts, or all with full permission.
- `CON-R12` A contact may belong to many companies but at most one membership is primary, and the primary company fields are merged into the contact profile for display and token resolution.
- `CON-R13` A contact can be assigned at most one stage at a time and every stage change is recorded in a stage change log.
- `CON-R14` Contact point totals are adjusted through atomic database-side increments so concurrent tracking requests never lose a point change even when the in-memory entity is stale.

**Stories:**
- `CON-UC01` [P1] A tracked visitor becomes an identified contact without creating a duplicate (CON-R02, CON-R04, CON-R05)
  - Given a visitor with a tracked device, when they submit identifying data with a unique identifier matching an existing contact, then the existing contact is updated instead of a new one being created
  - Given a bot or anonymized request, when tracking runs, then no contact and no IP record is created
- `CON-UC02` [P1] Marketer merges two duplicate contacts (CON-R09, CON-R10)
  - Given a loser edited more recently than the winner, when they merge, then the loser field values win per field while the winner id is preserved
  - Given a merged-away contact id, when it is looked up, then the surviving contact is returned
- `CON-UC03` [P1] Contact unsubscribes from a channel and is excluded from sends (CON-R06, CON-R07, CON-R08)
  - Given a valid stat id and secret hash, when the contact unsubscribes, then a DNC unsubscribed entry blocks future sends on that channel
  - Given a bounced delivery, when the send fails as a bad address, then a DNC bounced entry is recorded
- `CON-UC04` [P2] Staff permissions limit contact visibility by ownership (CON-R11)
  - Given a user with only own-scope permission, when they list contacts, then only contacts they own are visible
- `CON-UC05` [P2] Company data enriches a contact profile (CON-R12)
  - Given a contact with a primary company, when the profile is rendered, then primary company fields are merged into the contact profile

## segments (SEG) - Dynamic contact lists defined by filters, rebuilt in batches with manual membership overrides that automation cannot undo.
- **Segment**: id, name, alias, description, filters, is_global, is_preference_center, last_built_date, category_id
- **SegmentMembership**: id, leadlist_id, lead_id, date_added, manually_added, manually_removed
- **SegmentFilter**: field, object, type, operator, value, glue, properties
- States SegmentMembership: not_member -> member -> manually_added | manually_removed -> member
- `SEG-R01` A segment is defined by an ordered list of filters, each targeting a contact field, company field or behavior object with an operator and values, and the first filter glue is normalized to AND.
- `SEG-R02` Filter operators are limited to the defined set covering equality, comparisons, empty/not-empty, like, between, in, in-all, regexp, starts-with, ends-with, contains, date and relative last/next period.
- `SEG-R03` Each filter after the first declares an AND or OR glue that controls how it combines with the previous conditions when the segment query is compiled.
- `SEG-R04` A segment rebuild adds contacts matching the filters who are not yet members and removes member rows that no longer match, and it runs in batches bounded by a contact limiter.
- `SEG-R05` A membership flagged manually_added is never removed by a rebuild even when the contact stops matching the filters.
- `SEG-R06` A membership flagged manually_removed is never re-added by a rebuild even when the contact matches the filters again.
- `SEG-R07` A segment whose filters reference a deleted field, table or other segment is skipped during rebuild and the failure is logged instead of producing a partial result.
- `SEG-R08` A global segment is visible to every user; a non-global segment is restricted to its creator and permission holders.
- `SEG-R09` A segment flagged as preference center is exposed on the contact preference page as a subscription the contact can join or leave.
- `SEG-R10` Relative date filters such as in-last or in-next period are evaluated relative to the time the rebuild runs, so membership changes as time passes without editing the segment.
- `SEG-R11` Adding or removing a member updates the membership row timestamps and flags and records the change for timeline and campaign reactions.

**Stories:**
- `SEG-UC01` [P1] Marketer defines a dynamic segment and rebuilds membership (SEG-R01, SEG-R02, SEG-R03, SEG-R04)
  - Given a segment with two AND filters, when the rebuild runs, then exactly the contacts matching both filters become members
  - Given a member who no longer matches after a field change, when the rebuild runs, then that membership is removed
- `SEG-UC02` [P1] Manual membership decisions survive automated rebuilds (SEG-R05, SEG-R06)
  - Given a manually added member who no longer matches, when the rebuild runs, then the membership is kept
  - Given a manually removed contact who still matches, when the rebuild runs, then they are not re-added
- `SEG-UC03` [P2] Contact manages subscriptions through the preference center (SEG-R09)
  - Given a preference-center segment, when the contact visits the preference page, then they can join or leave that segment
- `SEG-UC04` [P2] Rebuild degrades safely on broken filter definitions (SEG-R07)
  - Given a segment filtering on a deleted field, when the rebuild runs, then the segment is skipped and an error is logged instead of rebuilding partially

## campaigns (CAM) - Drip campaign builder and execution engine with members sourced from segments or forms, decision/condition/action events and time-restricted scheduling.
- **Campaign**: id, name, description, publish_up, publish_down, is_published, allow_restart, republish_behavior, created_by
- **CampaignEvent**: id, campaign_id, parent_id, type, event_type, name, trigger_mode, trigger_date, trigger_interval, trigger_interval_unit, trigger_hour, trigger_restricted_start_hour, trigger_restricted_stop_hour, trigger_restricted_days_of_week, channel, channel_id, properties, decision_path
- **CampaignMember**: id, campaign_id, lead_id, date_added, manually_removed, date_last_exited, rotation
- **EventLog**: id, campaign_id, event_id, lead_id, rotation, trigger_date, is_scheduled, system_triggered, date_triggered, channel, channel_id, non_action_path_taken
- **FailedEventLog**: id, log_id, date_added, reason
- States Campaign: draft -> published -> unpublished -> republished
- States CampaignMember: member -> exited | manually_removed -> member
- States EventLog: scheduled -> executed | failed -> rescheduled
- `CAM-R01` A campaign adds members only from its attached segments during rebuild or from its attached forms on submission.
- `CAM-R02` Every campaign event is exactly one of decision, action or condition; a decision waits for contact behavior, a condition evaluates contact data, and an action performs work.
- `CAM-R03` Events form a graph linked through yes and no paths, and only events reachable on the executed path run for a given contact.
- `CAM-R04` A decision is evaluated when the tracked contact performs the matching behavior such as an email open, click, reply, page hit or form submit, which then executes its yes-path children.
- `CAM-R05` A decision the contact never satisfied fires its no-path children through the scheduled inaction pass once the parent event has executed.
- `CAM-R06` Trigger modes are immediate, interval, date and optimized; an interval event waits its configured number of units and a date event runs at its fixed datetime.
- `CAM-R07` An event restricted to an hour, an hour window or weekdays schedules in the contact timezone, falling back to the default timezone when the contact timezone is missing or invalid.
- `CAM-R08` A contact who exited a campaign is not re-added by the rebuild unless the campaign enables restart, which resets prior event logs and increments the member rotation.
- `CAM-R09` A member removed without the exit flag is marked manually_removed and can only be re-added by a manual action, while an exit removal leaves the member eligible for source-based re-adding.
- `CAM-R10` Every contact event execution writes a log row keyed to the member rotation, so a restarted contact has an isolated set of log rows and never skips events executed in a previous rotation.
- `CAM-R11` A failed event execution is stored in a failed log and retried by the scheduled campaign cron until it succeeds or the member leaves.
- `CAM-R12` Republish behavior controls how unpublished downtime affects interval waits: keep the original trigger date, restart the interval on publish, or count only time while published.
- `CAM-R13` Email open, click and reply decisions may only hang from an email send action of the same campaign.
- `CAM-R14` A jump-to-event action repositions the contact at another event in the same campaign, and negative-path branch membership still respects rotation and scheduling rules.

**Stories:**
- `CAM-UC01` [P1] Marketer builds a drip campaign that sends an email and branches on the open decision (CAM-R01, CAM-R02, CAM-R03, CAM-R04, CAM-R13)
  - Given a published campaign with a segment source, when the membership rebuild runs, then segment members become campaign members
  - Given a member who opens the sent email, when the open is tracked, then the decision yes-path children execute
  - Given an email-open decision not attached to a send action, when the campaign is saved, then the connection is rejected
- `CAM-UC02` [P1] Scheduled events fire at the right time for each contact (CAM-R06, CAM-R07, CAM-R10, CAM-R11)
  - Given an interval event of two days, when a member reaches it, then its execution is scheduled two days ahead in a log row
  - Given an event restricted to business hours, when scheduling computes the date, then it is resolved in the contact timezone
  - Given an event that throws during execution, when the cron reruns, then the failed log entry is retried
- `CAM-UC03` [P1] Inaction path fires for contacts who never took the decision (CAM-R05)
  - Given a member whose parent action executed but who never satisfied the decision, when the inaction pass runs, then the no-path children execute
- `CAM-UC04` [P2] Campaign membership removal and restart control re-entry (CAM-R08, CAM-R09)
  - Given a member removed manually, when the segment rebuild runs, then the contact is not re-added
  - Given a campaign with restart enabled, when an exited member is re-added, then their rotation increments and past events may execute again
- `CAM-UC05` [P2] Republishing an unpublished campaign handles pending waits consistently (CAM-R12)
  - Given restart-on-publish behavior, when the campaign is republished, then pending interval waits restart from the publish time

## emails (EML) - Marketing and transactional email delivery with template and broadcast types, variants, translations, DoNotContact gating, frequency rules and send stats.
- **Email**: id, name, subject, email_type, template, language, is_published, publish_up, publish_down, sent_count, read_count, variant_sent_count, variant_read_count, variant_start_date, variant_parent_id, translation_parent_id, unsubscribe_form_id, send_to_dnc
- **Stat**: id, email_id, lead_id, list_id, email_address, date_sent, is_read, date_read, retry_count, source, tokens, open_count, last_opened, tracking_hash
- **FrequencyRule**: id, lead_id, channel, channel_id, frequency_number, frequency_time, pause_from_date, pause_to_date, preferred_channel, date_added
- **EmailReply**: id, stat_id, message_id
- **MessageQueueEntry**: id, lead_id, channel, channel_id, date_published, max_attempts, attempts, success, status, last_attempt, date_sent, priority, scheduled_date
- States Stat: pending -> sent -> read | bounced | failed_deleted
- States MessageQueueEntry: queued -> sent | rescheduled -> sent | failed
- `EML-R01` An email has type template, usable repeatedly from campaigns, forms and the API, or list, a broadcast sent once to each member of its attached segments.
- `EML-R02` A list email sends only to published-state and computes pending leads as segment members who have not yet received that email or any of its variants; a final per-contact check skips already-sent contacts.
- `EML-R03` An unpublished email is never sent, and a broadcast attempted on an unpublished email returns zero sends.
- `EML-R04` Before sending, every contact with a DoNotContact entry on the email channel is removed from the recipients, unless the send explicitly overrides it or the email is flagged to send to DNC contacts.
- `EML-R05` When a contact hits the channel frequency cap or a pause window, the message is queued and rescheduled by one frequency-time unit instead of being dropped or sent.
- `EML-R06` A failed send deletes the stat row just created and decrements the email sent count, while a failure classified as bad address records a bounced DoNotContact entry.
- `EML-R07` Every accepted send creates a stat row carrying a tracking hash used to authenticate the public unsubscribe and tracking endpoints.
- `EML-R08` Opening the embedded tracking pixel marks the stat read and records open count and last opened date; link clicks are rewritten to tracked redirect URLs that record the click before redirecting.
- `EML-R09` Email variants each carry a traffic weight whose sum across siblings must not exceed 100 percent, and sends are chunked per contact by normalized weight.
- `EML-R10` A contact receives the published translation child matching their preferred locale, falling back to the closest same language translation and finally to the default parent email.
- `EML-R11` Unsubscribe and resubscribe links are valid only when the stat id hash and the secret hash of the recipient address both match, and a one-click List-Unsubscribe POST is supported.
- `EML-R12` Template tokens for contact and company fields are resolved per recipient immediately before the send.
- `EML-R13` Broadcast sends add bulk precedence headers and run through the same DNC, frequency and pending-lead gating as campaign sends.

**Stories:**
- `EML-UC01` [P1] Marketer broadcasts a segment email once per member (EML-R01, EML-R02, EML-R03, EML-R13)
  - Given a published list email on a segment, when the broadcast command runs, then each member receives the email once
  - Given a contact who already received the broadcast, when the command reruns, then the contact is skipped
  - Given an unpublished list email, when a broadcast is attempted, then nothing is sent
- `EML-UC02` [P1] Send pipeline excludes unsubscribed contacts and honors frequency caps (EML-R04, EML-R05, EML-R06)
  - Given a contact with an unsubscribed DNC entry, when a send runs, then the contact is dropped from recipients
  - Given a contact at the channel frequency cap, when a send runs, then the message is queued for the next window
  - Given a transport failure mid-batch, when the send is processed, then created stats are deleted and counts rolled back
- `EML-UC03` [P1] Contact unsubscribes through a signed link (EML-R07, EML-R11)
  - Given a valid stat hash and secret hash, when the contact opens the unsubscribe link, then a DNC entry is recorded
  - Given a tampered secret hash, when the contact opens the link, then the unsubscribe is rejected
- `EML-UC04` [P2] Variants and translations distribute and localize the send (EML-R09, EML-R10)
  - Given two variants with weights totaling 60 percent, when sends run, then contacts are chunked to variants by weight and the remainder gets the parent
  - Given a contact whose preferred locale has a translation child, when the send runs, then the translated email is sent
- `EML-UC05` [P2] Engagement is tracked through pixel and redirect clicks (EML-R07, EML-R08)
  - Given a sent email, when the tracking pixel loads, then the stat is marked read with open count incremented

## points (PTS) - Contact scoring with repeatable point actions on behavior, per-contact score groups, and threshold triggers that fire once per contact.
- **PointAction**: id, name, type, delta, repeatable, group_id, properties, is_published
- **PointGroup**: id, name, description
- **GroupContactScore**: id, contact_id, group_id, score
- **PointTrigger**: id, name, points, color, trigger_existing_leads, group_id, is_published
- **TriggerEvent**: id, trigger_id, type, name, properties, order
- **PointChangeLog**: id, point_id, lead_id, ip_address_id, date_fired, delta
- **TriggerLog**: id, event_id, lead_id, ip_address_id, date_fired
- States PointAction: unpublished -> published -> unpublished
- States PointTrigger: unpublished -> published -> unpublished
- States TriggerEvent: pending -> fired
- `PTS-R01` A point action binds a behavior type such as email open, page hit, URL hit, form submit or asset download to a signed integer delta applied to the firing contact.
- `PTS-R02` A non-repeatable action applies its delta to a contact only once ever, while a repeatable action applies on every firing.
- `PTS-R03` Every applied action writes a point change log row with the action, contact, IP and delta, and the log is what makes non-repeatable enforcement survive across requests.
- `PTS-R04` Point actions only fire for tracked contacts and are skipped for logged-in staff sessions, and an action fires at most once per browsing session even when repeatable.
- `PTS-R05` Score adjustments support add, subtract, multiply and divide operators and are persisted as atomic database-side arithmetic so concurrent point changes are never lost.
- `PTS-R06` A trigger defines a minimum score and fires its ordered trigger events once for each contact that reaches the threshold; each fired event is recorded in a trigger log so it never fires twice.
- `PTS-R07` A trigger flagged trigger-existing-leads applies its events once to all contacts already at or above the threshold who have not yet fired them.
- `PTS-R08` A point action or trigger assigned to a group reads and writes the contact score of that group instead of the main contact score.
- `PTS-R09` A campaign change-points action adjusts the main score or a named group score by a signed amount and records the change in the point log.
- `PTS-R10` Contact score and group scores are integers that may go negative; there is no floor enforced at write time.

**Stories:**
- `PTS-UC01` [P1] Contact earns points by opening an email or visiting a page (PTS-R01, PTS-R02, PTS-R03, PTS-R04)
  - Given a published non-repeatable email-open action with delta 5, when the contact opens the email twice, then the score increases by 5 only once
  - Given a logged-in staff session, when the page hit fires, then no points are applied
- `PTS-UC02` [P1] Trigger fires when a contact crosses the score threshold (PTS-R06, PTS-R07)
  - Given a trigger at 100 points, when a contact reaches 100, then its events fire once
  - Given trigger-existing enabled on a new trigger, when it is published, then already-qualified contacts fire its events
- `PTS-UC03` [P2] Parallel score groups track engagement per product line (PTS-R08, PTS-R09)
  - Given a group action with delta 3, when it fires, then only the group score changes and the main score is untouched
- `PTS-UC04` [P2] Concurrency keeps every point change (PTS-R05, PTS-R10)
  - Given two tracking hits arriving at once, when both adjust points, then the final score reflects both deltas and points may be negative

## forms (FRM) - Public forms with mapped contact fields, kiosk versus tracked submitter resolution, post-submit actions and submission results.
- **Form**: id, name, alias, form_type, description, post_action, post_action_property, in_kiosk_mode, render_style, no_index, is_published, publish_up, publish_down
- **FormField**: id, form_id, type, label, alias, order, is_required, mapped_field, mapped_object, validation, save_result, conditions
- **FormAction**: id, form_id, type, name, order, properties
- **Submission**: id, form_id, lead_id, tracking_id, date_submitted, referer, page_id, results, deleted_lead_id
- States Form: unpublished -> published -> unpublished
- States Submission: received -> validated -> stored -> processed
- `FRM-R01` A form is type standalone, embeddable publicly and running post-submit actions, or campaign, used as a campaign member source.
- `FRM-R02` The post-submit action is exactly one of show a message, redirect to a URL or hide the form, and each mode requires its own property value.
- `FRM-R03` A field optionally maps to a contact or company field alias, and a submitted value updates the resolved contact profile through that mapping.
- `FRM-R04` In kiosk mode or on an untrackable request the submission resolves a contact only by unique identifiers and never merges with the tracked device contact.
- `FRM-R05` When submitted unique identifiers match a different contact than the tracked one and other identifiers conflict, the submission attaches to the found contact without merging.
- `FRM-R06` When a tracked submission finds the identified contact by unique identifiers, the anonymous tracked contact is merged into the identified one so the survivor keeps its id.
- `FRM-R07` A submission for an untracked visitor stores neither the IP address nor the full referer query string, keeping only the page path and UTM tags.
- `FRM-R08` A submission records form, contact, tracking id, referer, page and flattened results, and deleting the contact later keeps the row with the former contact id in deleted_lead_id.
- `FRM-R09` Required and per-type validation runs server-side, and fields hidden by conditional logic at render time have their validation errors removed on submit.
- `FRM-R10` Configured post-submit actions run in their order for standalone forms, covering behaviors such as adjusting points, sending an email or pushing to an integration.
- `FRM-R11` A field flagged not to save results is validated and mapped to the contact profile but its submitted value is excluded from the stored submission results.

**Stories:**
- `FRM-UC01` [P1] Tracked visitor submits a form and is identified without a duplicate (FRM-R03, FRM-R04, FRM-R05, FRM-R06)
  - Given a tracked anonymous visitor submitting their real email, when a contact already owns that unique identifier, then the anonymous contact merges into the identified contact
  - Given a kiosk-mode submission matching an existing contact, when it is processed, then no merge with the tracked device contact happens
- `FRM-UC02` [P1] Form processes a validated submission and runs post-submit actions (FRM-R02, FRM-R09, FRM-R10)
  - Given a missing required field, when the form is submitted, then the submission is rejected with field errors
  - Given a valid submission on a standalone form, when it is stored, then configured actions run in order and the message, redirect or hide action answers the request
- `FRM-UC03` [P2] Privacy-preserving submissions for untracked visitors (FRM-R07)
  - Given an untracked submitter, when the submission is stored, then no IP and no full referer query string is persisted
- `FRM-UC04` [P2] Deleted contacts keep their submission history (FRM-R08)
  - Given a contact later deleted, when their submissions are queried, then the rows survive with deleted_lead_id set and no contact relation

## Non-functional
- `NF01` Segment rebuilds, campaign membership builds and event executions run in batches bounded by a contact limiter and are driven by CLI cron commands, so a single run never has to process the whole database.
- `NF02` Stored datetimes are UTC; contact-facing event scheduling resolves restricted hours and weekdays in the contact timezone, falling back to the configured default timezone.
- `NF03` Permissions are role-based per bundle with own, other and full levels; own-level access is gated by record ownership.
- `NF04` Contact behavior is only tracked for trackable requests; bots, anonymized IPs, privacy opt-outs and prefetch requests produce no contact, no IP row and no full referer.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream mautic/mautic at commit 87f3b7784571cffc737bb1ca20cbc42f3b6e4250 on the 7.x development branch.
- `A02` Coverage targets the Lead, Campaign, Email, Channel, Form and Point core bundles; all other bundles are treated as integration surface and remain out of scope.
- `A03` One Mautic installation serves one organization, so tenant isolation behavior is not applicable.

## Constraints
- **team**: na: small core team with plugin and agency contributor community
- **deadline**: na: continuous upstream development on the 7.x line
- **budget_monthly**: na: self-hosted open-source project without dedicated infrastructure budget
- **infra_allowed**: ['PHP-FPM application server', 'MySQL/MariaDB database', 'Redis as optional cache', 'SMTP or ESP relay for email delivery', 'cron workers for campaign, segment and queue processing']
- **infra_forbidden**: ['Kafka as a hard dependency', 'Kubernetes as a hard runtime requirement']

## Technical plan
- **backend**: PHP Symfony monolith (Mautic bundles) serving admin UI and REST API
- **database**: MySQL/MariaDB via Doctrine ORM; all marketing entities in one schema
- **queue**: Symfony Messenger transports with configurable DSN plus a database-backed message queue for sends
- **scheduler**: CLI cron commands processing campaigns, segments and the email message queue in bounded batches
- **mail**: Symfony Mailer transports to SMTP relays or ESP APIs
- **tracking**: matomo.js-style tracking endpoint resolving or creating contacts per request
- **frontend**: server-rendered Twig/JS admin UI (out of spec scope)
- `D01` One Symfony monolith keeps contacts, campaigns, emails, forms, points and segments in a single MySQL schema.
  - because: Campaign membership, event logs and send stats need transactional joins across these entities (CAM-R01, EML-R07).
  - rejected: Separate data stores per marketing channel.
  - accepted_loss: Large installs must rely on batched cron runs (NF01) rather than isolated scaling.
  - revisit_when: Contact volume outgrows single-database write capacity.
- `D02` Campaigns, segment rebuilds and message sends are driven by CLI cron commands over queued database records.
  - because: NF01 bounds each run by a contact limiter, so no always-on broker is required for correctness.
  - rejected: Real-time stream processing for every tracked behavior.
  - accepted_loss: Marketing actions lag until the next cron tick.
  - revisit_when: Sub-minute campaign or send latency becomes a requirement.
- `D03` One Mautic instance serves one organization; access control is role-based per bundle with own/other/full levels.
  - because: A03 and NF03 scope permissions by record ownership without tenant isolation.
  - rejected: Multi-tenant schema-per-organization deployment.
  - accepted_loss: Agencies must run separate installs per client.
  - revisit_when: Multi-tenant hosting becomes a product goal.
- `D04` Contacts deduplicate on admin-defined unique identifier fields resolved during tracking and form submission.
  - because: CON-R01 and CON-R09 merge and identify contacts through configurable identifier fields.
  - rejected: A single fixed email-as-primary-key model.
  - accepted_loss: Identifier configuration is per-install and must be maintained by admins.
  - revisit_when: Identity resolution needs cross-channel probabilistic stitching.

## Data model
- **Campaign**: id, name, description, publish_up, publish_down, is_published, allow_restart, republish_behavior, created_by
  - campaign_id -> CampaignEvent (one-to-many)
  - campaign_id -> CampaignMember (one-to-many)
  - campaign_id -> EventLog (one-to-many)
- **CampaignEvent**: id, campaign_id, parent_id, type, event_type, name, trigger_mode, trigger_date, trigger_interval, trigger_interval_unit, trigger_hour, trigger_restricted_start_hour, trigger_restricted_stop_hour, trigger_restricted_days_of_week, channel, channel_id, properties, decision_path
  - campaign_id -> Campaign (many-to-one)
  - parent_id -> CampaignEvent (many-to-one)
- **CampaignMember**: id, campaign_id, lead_id, date_added, manually_removed, date_last_exited, rotation
  - campaign_id -> Campaign (many-to-one)
  - lead_id -> Contact (many-to-one)
- **EventLog**: id, campaign_id, event_id, lead_id, rotation, trigger_date, is_scheduled, system_triggered, date_triggered, channel, channel_id, non_action_path_taken
  - campaign_id -> Campaign (many-to-one)
  - event_id -> CampaignEvent (many-to-one)
  - lead_id -> Contact (many-to-one)
- **FailedEventLog**: id, log_id, date_added, reason
  - log_id -> EventLog (many-to-one)
- **Contact**: id, owner_id, date_added, date_identified, date_modified, last_active, points, stage_id, fields, preferred_locale, timezone
  - lead_id -> LeadDevice (one-to-many)
  - lead_id -> DoNotContact (one-to-many)
  - lead_id -> CompanyMembership (one-to-many)
  - merged_id -> MergeRecord (one-to-many)
  - contact_id -> MergeRecord (one-to-many)
  - lead_id -> Stat (one-to-many)
  - lead_id -> FrequencyRule (one-to-many)
  - lead_id -> MessageQueueEntry (one-to-many)
  - lead_id -> Submission (one-to-many)
  - contact_id -> GroupContactScore (one-to-many)
  - lead_id -> PointChangeLog (one-to-many)
  - lead_id -> TriggerLog (one-to-many)
  - lead_id -> SegmentMembership (one-to-many)
- **ContactField**: id, alias, label, type, object, is_required, is_unique_identifier, is_publicly_updatable, default_value, properties
- **IpAddress**: id, ip_address, ip_details
  - ip_address_id -> PointChangeLog (one-to-many)
  - ip_address_id -> TriggerLog (one-to-many)
- **LeadDevice**: id, lead_id, tracking_id, device, device_os, signature
  - lead_id -> Contact (many-to-one)
- **DoNotContact**: id, lead_id, channel, channel_id, reason, comments, date_added
  - lead_id -> Contact (many-to-one)
- **Company**: id, score, fields
  - company_id -> CompanyMembership (one-to-many)
- **CompanyMembership**: id, company_id, lead_id, is_primary, manually_added, manually_removed
  - company_id -> Company (many-to-one)
  - lead_id -> Contact (many-to-one)
- **Tag**: id, tag
- **MergeRecord**: id, merged_id, contact_id, date_added, name
  - merged_id -> Contact (many-to-one)
  - contact_id -> Contact (many-to-one)
- **Email**: id, name, subject, email_type, template, language, is_published, publish_up, publish_down, sent_count, read_count, variant_sent_count, variant_read_count, variant_start_date, variant_parent_id, translation_parent_id, unsubscribe_form_id, send_to_dnc
  - variant_parent_id -> Email (many-to-one)
  - translation_parent_id -> Email (many-to-one)
  - unsubscribe_form_id -> Form (many-to-one)
  - email_id -> Stat (one-to-many)
- **Stat**: id, email_id, lead_id, list_id, email_address, date_sent, is_read, date_read, retry_count, source, tokens, open_count, last_opened, tracking_hash
  - email_id -> Email (many-to-one)
  - lead_id -> Contact (many-to-one)
  - list_id -> Segment (many-to-one)
  - stat_id -> EmailReply (one-to-many)
- **FrequencyRule**: id, lead_id, channel, channel_id, frequency_number, frequency_time, pause_from_date, pause_to_date, preferred_channel, date_added
  - lead_id -> Contact (many-to-one)
- **EmailReply**: id, stat_id, message_id
  - stat_id -> Stat (many-to-one)
- **MessageQueueEntry**: id, lead_id, channel, channel_id, date_published, max_attempts, attempts, success, status, last_attempt, date_sent, priority, scheduled_date
  - lead_id -> Contact (many-to-one)
- **Form**: id, name, alias, form_type, description, post_action, post_action_property, in_kiosk_mode, render_style, no_index, is_published, publish_up, publish_down
  - form_id -> FormField (one-to-many)
  - form_id -> FormAction (one-to-many)
  - form_id -> Submission (one-to-many)
- **FormField**: id, form_id, type, label, alias, order, is_required, mapped_field, mapped_object, validation, save_result, conditions
  - form_id -> Form (many-to-one)
- **FormAction**: id, form_id, type, name, order, properties
  - form_id -> Form (many-to-one)
- **Submission**: id, form_id, lead_id, tracking_id, date_submitted, referer, page_id, results, deleted_lead_id
  - form_id -> Form (many-to-one)
  - lead_id -> Contact (many-to-one)
  - deleted_lead_id -> Contact (many-to-one)
- **PointAction**: id, name, type, delta, repeatable, group_id, properties, is_published
  - group_id -> PointGroup (many-to-one)
  - point_id -> PointChangeLog (one-to-many)
- **PointGroup**: id, name, description
  - group_id -> GroupContactScore (one-to-many)
  - group_id -> PointTrigger (one-to-many)
- **GroupContactScore**: id, contact_id, group_id, score
  - contact_id -> Contact (many-to-one)
  - group_id -> PointGroup (many-to-one)
- **PointTrigger**: id, name, points, color, trigger_existing_leads, group_id, is_published
  - group_id -> PointGroup (many-to-one)
  - trigger_id -> TriggerEvent (one-to-many)
- **TriggerEvent**: id, trigger_id, type, name, properties, order
  - trigger_id -> PointTrigger (many-to-one)
  - event_id -> TriggerLog (one-to-many)
- **PointChangeLog**: id, point_id, lead_id, ip_address_id, date_fired, delta
  - point_id -> PointAction (many-to-one)
  - lead_id -> Contact (many-to-one)
  - ip_address_id -> IpAddress (many-to-one)
- **TriggerLog**: id, event_id, lead_id, ip_address_id, date_fired
  - event_id -> TriggerEvent (many-to-one)
  - lead_id -> Contact (many-to-one)
  - ip_address_id -> IpAddress (many-to-one)
- **Segment**: id, name, alias, description, filters, is_global, is_preference_center, last_built_date, category_id
  - leadlist_id -> SegmentMembership (one-to-many)
- **SegmentMembership**: id, leadlist_id, lead_id, date_added, manually_added, manually_removed
  - leadlist_id -> Segment (many-to-one)
  - lead_id -> Contact (many-to-one)
- **SegmentFilter**: field, object, type, operator, value, glue, properties

## Contracts
- Contract `tracking_hit` [http] Tracked website -> contacts (CON-R04, CON-R05, CON-R14)
  - idempotency: untrackable requests create no contact and no IP row; repeatable hits resolve the same device-tracked contact
- Contract `form_submission` [http] Public visitor -> forms -> contacts (FRM-R01, FRM-R04, FRM-R08)
  - idempotency: submissions resolve the contact by unique identifiers and merge anonymous tracked contacts deterministically
- Contract `campaign_event_dispatch` [job] campaigns -> emails -> points (CAM-R02, CAM-R05, CAM-R11, PTS-R09)
  - idempotency: event executions are keyed by campaign, event, lead and rotation so reruns do not double-fire actions
  - on_failure: failed event executions are stored in the failed log and retried by the scheduled campaign cron
- Contract `message_queue_send` [queue] emails -> SMTP/ESP transport (EML-R05, EML-R06, EML-R07)
  - idempotency: each queue entry tracks attempts up to max_attempts and sends once per scheduled date
  - on_failure: a failed send deletes the just-created stat row and decrements sent count; queue retries honor max_attempts
- Contract `segment_rebuild` [job] segments -> segments (SEG-R04, SEG-R07)
  - idempotency: rebuild adds only non-member matches and removes stale member rows, so reruns converge
  - on_failure: segments referencing deleted fields, tables or segments are skipped and the failure recorded
- Contract `email_tracking_pixel` [http] Email recipient -> emails (EML-R07, EML-R08, CON-R08)
  - idempotency: the tracking hash authenticates each hit so repeated pixel loads update the same stat row

---
Gate status: OK
