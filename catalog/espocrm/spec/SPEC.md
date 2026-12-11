# Spec (generated; do not edit)

**CRM platform where teams manage customer relationships, convert leads into revenue records, run campaigns, coordinate activities, resolve support cases and communicate over integrated email.**  (size L)

**Users:** admin: Administrator who configures metadata, permissions, roles, portals, integrations and application settings; sales_agent: CRM user who manages accounts, contacts, leads, opportunities and activities; support_agent: CRM user who manages cases, knowledge base articles and customer communication; marketing_agent: CRM user who manages campaigns, target lists, mass emails and lead capture forms; portal_user: External portal user linked to a contact who can follow non-internal cases and published knowledge base articles; system: Hooks, background jobs and services that synchronize links, timestamps, reminders, stream state, email fetching and queue processing

**Scope:** account and contact core fields plus primary-account and role synchronization; lead lifecycle, conversion access, duplicate checking, record creation and activity relinking; opportunity stages, probabilities, weighted amounts, close dates and contact synchronization; task, meeting and call lifecycle, parent denormalization, attendees, acceptance and reminders; case numbering, statuses, primary contact synchronization, portal follower visibility and internal cases; email composition, sending-account resolution, per-user folder and read state, IMAP fetching and inbound-email case creation; campaigns, target lists, mass email queues, sending throttling, tracking URLs, opt-out and campaign logging; users, teams, roles, scope and field level access control and assignment permission; portals, portal roles, account and contact level ownership and portal user isolation; stream notes, followers, notifications, mentions and assignment notification; documents, document folders, knowledge base articles, categories, portal publication and expiration; CSV import, update modes, duplicate checking, per-row errors, export jobs, webhooks, lead capture and currency conversion

**Out of scope:** workflow, BPM, advanced pack and other commercial extension behavior; reporting UI, dashboard layout composition, layout sets, themes and frontend rendering details; two-factor method internals, LDAP/OIDC provider plumbing and OAuth server operations; working-time calendar availability computation consumed only by calendar UI; SMS sending providers, websocket push transport and VOIP integrations; attachment storage backend drivers and file deduplication internals

## accounts_contacts (ACT) - Account and contact core data, personal-data markers, primary-account selection, many-to-many roles and bidirectional synchronization.
- **Account**: id, name, website, emailAddress, phoneNumber, type, industry, sicCode, billingAddress, shippingAddress, description, campaignId, isLocked, assignedUserId, createdAt, modifiedAt, deleted
- **Contact**: id, salutationName, firstName, lastName, accountId, title, description, emailAddress, phoneNumber, doNotCall, address, campaignId, assignedUserId, createdAt, modifiedAt, deleted
- **AccountContact**: accountId, contactId, role, isInactive, deleted
- States Account: created -> active | locked
- States Contact: created -> active
- `ACT-R01` Account name is required, audited, limited to 249 characters and constrained by the no-bad-characters pattern.
- `ACT-R02` Contact last name is required; contact first name and last name are each limited to 100 characters, and the composite name is marked as personal data.
- `ACT-R03` Account type defaults to empty and supports Customer, Investor, Partner and Reseller; industry is a sorted metadata enum whose shipped values include sectors such as Advertising, Banking, Healthcare, Software and Technology.
- `ACT-R04` Contact phone numbers default to type Mobile with types Mobile, Office, Home, Fax and Other; account phone numbers default to Office with types Office, Mobile, Fax and Other.
- `ACT-R05` Account and contact email addresses, contact phone numbers and person names are marked personal data in entity metadata.
- `ACT-R06` A contact may belong to many accounts through the accounts link, whose relationship columns are role and isInactive; the contact title is a non-storable projection of the primary account relationship role.
- `ACT-R07` If a contact has no primary account but has related accounts when account data is saved, the first related account becomes the primary account.
- `ACT-R08` When a primary account is present but missing from the accounts link while relationship columns are submitted, the primary account is restored to the link with a null role.
- `ACT-R09` Changing the primary account creates the missing account relationship using the contact title as role; changing the title updates the role column of the existing primary relationship, and clearing the primary account unrelates the previous primary account.
- `ACT-R10` Relating a contact to an account from the account side fills the contact primary account when it is empty; unrelating clears the primary account only when it points to that account.
- `ACT-R11` Relating a contact to an opportunity from the contact side fills the opportunity primary contact when empty; unrelating clears that primary contact only when it points to the contact.
- `ACT-R12` Accounts and contacts are ordered by createdAt descending in default collections, and text search covers name plus emailAddress and phoneNumber for both entity types.

**Stories:**
- `ACT-UC01` [P1] Sales agent maintains a contact's primary account and role (ACT-R06, ACT-R07, ACT-R08, ACT-R09)
  - Given a contact with related accounts but no primary account, when the contact is saved, then the first related account becomes primary
  - Given the primary account and a changed title, when the contact is saved, then the relationship role reflects the new title
- `ACT-UC02` [P1] Account sidebar relationship establishes primary contact account (ACT-R10)
  - Given a contact without a primary account, when the contact is related from the account, then the contact primary account becomes that account
  - Given a different primary account already exists, when the relation is removed, then the existing primary account is not cleared
- `ACT-UC03` [P2] Contact is linked to an opportunity (ACT-R11)
  - Given an opportunity without a primary contact, when it is related to a contact from the contact side, then the contact becomes its primary contact
- `ACT-UC04` [P2] Agent captures account and contact core data (ACT-R01, ACT-R02, ACT-R03, ACT-R04, ACT-R05)
  - Given an account without a name, when validation runs, then the record is rejected
  - Given a contact with a 101-character last name, when validation runs, then the record is rejected

## leads (LED) - Lead lifecycle, conversion preparation, duplicate prevention, creation of CRM records and relinking of existing engagement history.
- **Lead**: id, salutationName, firstName, lastName, title, status, source, industry, opportunityAmount, website, address, emailAddress, phoneNumber, doNotCall, description, convertedAt, accountName, assignedUserId, campaignId, createdAccountId, createdContactId, createdOpportunityId, createdAt, modifiedAt, deleted
- **ConversionValues**: accountValues, contactValues, opportunityValues
- **ConversionParams**: skipDuplicateCheck
- States Lead: New -> Assigned | In Process | Converted | Recycled | Dead
- `LED-R01` Lead status defaults to New and ships with the options New, Assigned, In Process, Converted, Recycled and Dead; Converted, Recycled and Dead are marked not-actual options and status changes are audited.
- `LED-R02` Lead first name and last name are limited to 100 characters, title is limited to 100 characters, and opportunityAmount is a non-negative audited currency value.
- `LED-R03` Only a user with edit access to the lead may convert it, and conversion can create only entity types for which the user has create access; missing create access for a requested Account, Contact or Opportunity is forbidden.
- `LED-R04` Conversion form values copy same-name fields only when the target entity has the field with the same type, apply metadata conversion overrides, omit audit/system attributes, copy file or image attachments as new attachment copies and copy multiple attachments with names and types.
- `LED-R05` Unless duplicate checking is skipped, prospective Account, Contact and Opportunity values are checked with their normal duplicate finders before creation and any matches abort conversion with a silent conflict carrying duplicate identities.
- `LED-R06` Created conversion records intentionally skip the create-time duplicate check after the preflight duplicate check has passed.
- `LED-R07` When both Account and Contact are created, the contact receives the new account as accountId and the lead title becomes the contact role column for that account relationship.
- `LED-R08` When an Opportunity is created, explicit Account and Contact ids are injected before creation and the created contact is also related to the opportunity's contacts collection.
- `LED-R09` If no Account values were supplied but the created contact resolves to an account that is not already linked to another original lead, that account becomes the lead's createdAccount.
- `LED-R10` Successful conversion sets lead status to Converted and stores createdAccountId, createdContactId and createdOpportunityId for whichever records were created.
- `LED-R11` The first transition of a lead to Converted sets convertedAt to the current time; later saves do not overwrite an existing convertedAt, and leaving Converted clears neither the field nor created record links by itself.
- `LED-R12` Lead meetings and calls are related to the created contact when present, and their parent is retargeted to the created opportunity when present otherwise to the created account; lead emails are retargeted the same way, and documents are related to the created account and opportunity.
- `LED-R13` If the converting user follows the lead in the stream, the same user is made a follower of every created account, contact and opportunity.

**Stories:**
- `LED-UC01` [P1] Sales agent converts a qualified lead into account, contact and opportunity (LED-R03, LED-R05, LED-R07, LED-R08, LED-R10, LED-R11)
  - Given edit access and create access for all three targets, when conversion succeeds, then the lead is Converted with convertedAt and links to the three created records
  - Given no create access for Account, when conversion includes account values, then conversion is forbidden before records are created
- `LED-UC02` [P1] Existing lead activity is preserved after conversion (LED-R12)
  - Given a lead meeting and an opportunity created during conversion, when conversion finishes, then the meeting parent becomes the opportunity and the created contact is an attendee relation
  - Given no opportunity but a created account, when conversion finishes, then lead emails and calls are retargeted to the account
- `LED-UC03` [P1] Duplicate CRM records stop conversion before creation (LED-R05, LED-R06)
  - Given contact values matching an existing contact, when conversion starts without skipDuplicateCheck, then a duplicate conflict is returned and no target records are created
  - Given skipDuplicateCheck is true, when conversion starts, then the preflight duplicate conflict is bypassed
- `LED-UC04` [P2] Conversion values inherit matching lead data (LED-R04)
  - Given Lead and Contact both define a same-name text field of the same type, when conversion values are built, then the lead value is prefilled for contact
  - Given the lead has an image field, when conversion values are built, then the value references a copied attachment rather than the original attachment id
- `LED-UC05` [P3] Converter keeps following created records (LED-R13)
  - Given the converting user follows the lead, when conversion creates an account, then the user also follows the created account

## opportunities (OPP) - Opportunity validation, sales stages, probability derivation, last-stage tracking, weighted amounts and primary-contact synchronization.
- **Opportunity**: id, name, amount, amountCurrency, amountConverted, amountWeightedConverted, accountId, contactId, stage, lastStage, probability, leadSource, closeDate, description, campaignId, originalLeadId, assignedUserId, createdAt, modifiedAt, deleted
- **ContactOpportunity**: contactId, opportunityId, role, deleted
- States Opportunity: Prospecting -> Qualification | Proposal | Negotiation | Closed Won | Closed Lost
- `OPP-R01` Opportunity name, amount and closeDate are required; amount is an audited non-negative currency value and probability is an integer constrained from 0 through 100.
- `OPP-R02` Shipped stages are Prospecting, Qualification, Proposal, Negotiation, Closed Won and Closed Lost, with default Prospecting and probability map 10, 20, 50, 80, 100 and 0 respectively.
- `OPP-R03` When a new opportunity has no explicit probability, before-save logic fills it from the configurable stage probability map, defaulting missing map values to zero; existing records and explicitly supplied probabilities are not overwritten.
- `OPP-R04` Weighted converted amount is a non-storable calculated value equal to amount multiplied by probability and amount currency rate divided by 100, and filtering or ordering uses the same SQL expression.
- `OPP-R05` When stage changes to a stage whose mapped probability is not zero and lastStage itself was not changed in the same save, lastStage is set to the new stage.
- `OPP-R06` When an opportunity is created directly in a zero-probability lost stage, lastStage becomes the lowest positive mapped probability stage that is neither zero nor 100, when such a stage exists.
- `OPP-R07` When an opportunity previously in a probability-100 stage changes to a zero-probability lost stage, lastStage is replaced by the highest positive mapped probability stage below 100, when such a stage exists.
- `OPP-R08` Setting a primary contact adds that contact to the contacts many-to-many relation when absent; clearing the primary contact unrelates the previously fetched primary contact if still related.
- `OPP-R09` The contacts relationship carries a role column whose shipped contact-side options are empty, Decision Maker, Evaluator and Influencer.
- `OPP-R10` Opportunity leadSource is an audited enum whose options reference Lead.source, and campaign, account and amount are audited relationship or value fields.
- `OPP-R11` Default opportunity ordering is createdAt descending, and indexes support stage, assigned user and created-at based access patterns.
- `OPP-R12` Sales pipeline and stage reports require read access to Opportunity plus field access to amount; stage pipeline reports exclude won and lost stages, while lead-source reports exclude lost stages and empty lead sources.

**Stories:**
- `OPP-UC01` [P1] Sales agent creates an opportunity with default probability (OPP-R01, OPP-R02, OPP-R03)
  - Given a new Prospecting opportunity without probability, when it is saved, then probability becomes 10
  - Given a new opportunity with explicit probability 35, when it is saved, then probability remains 35
- `OPP-UC02` [P1] Opportunity progresses through stages and preserves last meaningful stage (OPP-R05, OPP-R06, OPP-R07)
  - Given an opportunity moving from Proposal to Negotiation, when it is saved, then lastStage becomes Negotiation
  - Given an opportunity moving from Closed Won to Closed Lost, when it is saved, then lastStage is replaced with the highest positive non-won stage when available
- `OPP-UC03` [P1] Primary contact is synchronized with contact list (OPP-R08, OPP-R09)
  - Given a contact id not present in contactsIds, when the opportunity is saved, then that contact is related in the contacts collection
  - Given the primary contact is cleared, when the opportunity is saved, then the previous primary contact is unrelated if still present
- `OPP-UC04` [P2] Manager analyzes weighted pipeline by source (OPP-R04, OPP-R12)
  - Given amount 1000, rate 2 and probability 50, when weighted amount is evaluated, then the result is 1000 in converted units
  - Given a user without amount field access, when the stage report is requested, then access is forbidden

## activities (ATM) - Task, meeting and call lifecycle, attendee acceptance state, parent-to-account denormalization, reminders, UID generation and source-email linkage.
- **Task**: id, name, status, priority, dateStart, dateEnd, dateStartDate, dateEndDate, dateCompleted, isOverdue, reminders, description, parent, account, contact, originalEmail, emailId, assignedUserId, teams, collaborators, attachments, createdAt, modifiedAt, deleted
- **Meeting**: id, name, status, dateStart, dateEnd, isAllDay, duration, reminders, description, parent, account, uid, joinUrl, externalService, acceptanceStatus, users, contacts, leads, sourceEmail, assignedUserId, teams, createdAt, modifiedAt, deleted
- **Call**: id, name, status, dateStart, dateEnd, duration, direction, reminders, description, parent, account, uid, acceptanceStatus, users, contacts, leads, phoneNumbersMap, assignedUserId, teams, createdAt, modifiedAt, deleted
- **Reminder**: seconds, type
- States Task: Not Started -> Started | Completed | Canceled | Deferred
- States Meeting: Planned -> Held | Not Held
- States Call: Planned -> Held | Not Held
- `ATM-R01` Task status defaults to Not Started with options Not Started, Started, Completed, Canceled and Deferred, priority defaults to Normal with options Low, Normal, High and Urgent, and status, priority and dateEnd changes are audited.
- `ATM-R02` Meeting and Call status defaults to Planned with options Planned, Held and Not Held, dateStart and dateEnd are required and dateStart is audited with a default of current time plus 15 minutes; Meeting duration defaults to 3600 seconds and Call duration to 300 seconds.
- `ATM-R03` Call direction defaults to Outbound with options Outbound and Inbound, and per-contact phone numbers are stored in a phoneNumbersMap object.
- `ATM-R04` The first transition of a task to Completed sets dateCompleted to the current time, leaving Completed clears the field, and importing with an existing dateCompleted keeps the imported value.
- `ATM-R05` Each assigned user is automatically added to the users attendee relation on meetings and calls unless the eventAssignedUserIsAttendeeDisabled configuration is enabled.
- `ATM-R06` On creation of a meeting or call, if the acting user is in the users attendee relation without an explicit status, their attendee status is set to Accepted.
- `ATM-R07` Attendee acceptance is a relation-column status on the users, contacts and leads attendee collections with options None, Accepted, Tentative and Declined; the collections are audited.
- `ATM-R08` When the parent of a task, meeting or call changes, accountId is first reset and then denormalized from the new parent: an Account parent supplies its id, a Converted lead supplies createdAccountId, otherwise the parent's own accountId is copied, and accountName is loaded.
- `ATM-R09` A meeting or call uid is generated only at creation: the UID is taken from the sourceEmail ICS contents when present, otherwise a random UUID is generated.
- `ATM-R10` Each reminder entry requires a non-negative integer seconds value and a type from the Reminder type options; the reminder count is limited to the reminderMaxCount configuration or 10 by default.
- `ATM-R11` When a task carries an originalEmailId, the referenced email must exist and the user must have read access to it, after which the task's emailId link is set and the linkage is processed.
- `ATM-R12` Task, meeting and call records carry required assignedUser and name fields, use soft deletion, and follow NF03 optional-datetime validation and NF05 stream side effects.

**Stories:**
- `ATM-UC01` [P1] Sales agent completes a task and the completion time is recorded (ATM-R01, ATM-R04)
  - Given a task in Started status, when the user saves it as Completed, then dateCompleted is set to the current time
  - Given a Completed task, when the status is changed back to Started, then dateCompleted is cleared
- `ATM-UC02` [P1] Meeting keeps the assigned user as an accepted attendee (ATM-R05, ATM-R06, ATM-R07)
  - Given a new meeting with assignedUser U, when the record is saved, then U is present in the users attendee relation
  - Given the creating user is an attendee without status, when the meeting is created, then their attendee status becomes Accepted
- `ATM-UC03` [P1] Activity parent determines its account (ATM-R08)
  - Given a call parent set to an Account, when the call is saved, then accountId equals the parent account id
  - Given a meeting parent changed to a Converted lead, when saved, then accountId equals the lead's createdAccountId
  - Given an existing activity whose parentId changes, when saved, then accountId is recomputed from the new parent
- `ATM-UC04` [P2] Event reminders are validated before save (ATM-R10)
  - Given a reminder with negative seconds, when the record is saved, then validation fails
  - Given 11 reminders on a meeting, when saved with the default limit, then validation fails
- `ATM-UC05` [P2] Meeting created from an email inherits its calendar identity (ATM-R09)
  - Given a meeting created with a sourceEmail containing ICS contents, when saved, then uid equals the ICS UID
  - Given no sourceEmail, when the meeting is saved, then a random UUID uid is generated
- `ATM-UC06` [P3] Task linked to an email keeps an audited linkage (ATM-R11)
  - Given a task with an originalEmailId of an existing email and read access, when saved, then emailId is set
  - Given no read access to the email, when saved, then a Forbidden error is raised

## cases (CAS) - Support case numbering, lifecycle, portal-user origin prefill, primary contact synchronization, stream follower visibility and internal case isolation.
- **Case**: id, name, number, status, priority, type, description, account, lead, contact, contacts, inboundEmail, originalEmail, isInternal, assignedUserId, teams, collaborators, attachments, createdAt, modifiedAt, deleted
- States Case: New -> Assigned | Pending | Closed | Rejected | Duplicate
- `CAS-R01` Case number is an auto-increment read-only value assigned at creation; status defaults to New with options New, Assigned, Pending, Closed, Rejected and Duplicate, priority defaults to Normal with options Low, Normal, High and Urgent, and type has options empty, Question, Incident and Problem.
- `CAS-R02` Case name, account link and contacts collection changes are audited; status, priority, type, account and isInternal flags are audited as well.
- `CAS-R03` When a portal user creates a case without explicit links, the case account is prefilled from the portal user's contact account and contact is set to the portal user's contact.
- `CAS-R04` When a case is created with an originalEmailId, the original email's parent is retargeted to the case unless its parent is already an Account, Contact or Lead, and the same retargeting cascades through the email reply chain with bounded depth and per-level reply limits.
- `CAS-R05` When the case contact changes, the previous contact's active portal user loses its stream follow of the case; when the contact is cleared, the previous contact is removed from the contacts relation.
- `CAS-R06` When the new case contact resolves to an active portal user and the case is not internal, that portal user is made a stream follower of the case, which preserves portal visibility of non-internal cases.
- `CAS-R07` A case whose primary contact is not already in the contacts relation is added to the contacts collection when the primary contact is set.
- `CAS-R08` When an existing case is saved with isInternal true, all portal users are unfollowed from the case stream, which removes portal visibility from internal cases.

**Stories:**
- `CAS-UC01` [P1] Support case receives its number and audited lifecycle (CAS-R01, CAS-R02)
  - Given a new case saved by a support agent, when the record is created, then number holds the next auto-increment value and status is New
  - Given a case status change, when the record is saved, then the transition is recorded as audited
- `CAS-UC02` [P1] Portal-originated case inherits the portal identity (CAS-R03)
  - Given a portal user whose contact has an account, when they create a case without links, then account and contact are prefilled from their contact
  - Given a portal user with an explicit account set, when they create a case, then the explicit account is kept
- `CAS-UC03` [P1] Internal case loses portal visibility (CAS-R06, CAS-R08)
  - Given a case whose contact has an active portal user and isInternal false, when contact is set, then the portal user follows the case
  - Given a case followed by portal users, when isInternal is set to true and saved, then all portal users are unfollowed
- `CAS-UC04` [P2] Case-created email thread is consolidated under the case (CAS-R04)
  - Given a case created with an originalEmail whose parent is a Contact, when the case is created, then the email parent becomes the case
  - Given an email already parented to an Account, when a case is created from it, then the email keeps the Account parent
- `CAS-UC05` [P2] Primary contact change resynchronizes visibility and contacts (CAS-R05, CAS-R06, CAS-R07)
  - Given a case whose contact is changed from C1 to C2, when saved, then C1's portal user no longer follows the case and C2's portal user follows it when non-internal
  - Given the case contact is cleared, when saved, then the previous contact is removed from the contacts relation

## emails (EML) - Email composition, sending account resolution, per-user read and folder state, IMAP fetching with filters, inbound group email processing, auto-reply and case creation.
- **Email**: id, name, subject, fromAddress, fromName, to, cc, bcc, replyTo, body, bodyPlain, isHtml, status, messageId, messageIdInternal, inReplyTo, parent, folderId, groupFolder, isRead, isImportant, inTrash, inArchive, attachments, users, sentBy, assignedUserId, teams, createdAt, modifiedAt, deleted
- **EmailAccount**: id, name, emailAddress, status, host, port, username, security, monitoredFolders, fetchSince, keepOnServer, userId, createdAt, deleted
- **InboundEmail**: id, name, emailAddress, status, monitoredFolders, assignToUser, team, teams, addAllTeamUsers, createCase, caseDistribution, reply, replyEmailTemplate, replyFromAddress, replyToAddress, sentFolder, excludeFromReply, groupEmailFolder, createdAt, deleted
- **EmailFilter**: id, name, order, action, emailAccount, inboundEmail, isGlobal, parentType, parentId, createdAt, deleted
- **EmailFolder**: id, name, order, userId, createdAt, deleted
- **EmailTemplate**: id, name, subject, body, bodyPlain, isHtml, oneOff, attachments, parent, createdAt, modifiedAt, deleted
- **EmailAddress**: id, lower, name, invalid, optOut, createdAt, deleted
- States Email: Draft -> Sending -> Sent | Failed | Archived
- `EML-R01` Email status options are fixed as Draft, Sending, Sent, Archived and Failed with customization disabled, defaulting to Archived; sending an email whose status is Archived, Sent or Being-Imported is rejected.
- `EML-R02` Sending an email with an empty To address silently reverts the record to Draft and raises a bad-request error instead of attempting delivery.
- `EML-R03` The sending from-address is resolved in order: the user's personal email account when the address belongs to the user, then a group account permitting that address, then the shared system outbound address; sending from an address the user cannot use is forbidden.
- `EML-R04` Per-user email state is stored on the users link columns inTrash, inArchive, isRead and folderId, so one user can trash or file an email without affecting other users' copies.
- `EML-R05` Inbound messages are matched to existing threads through messageId, inReplyTo and reference headers; imported emails link replies and set the replied link on the original message.
- `EML-R06` An email account that is not active for fetching raises an error and is skipped, and each monitored IMAP folder name is converted from UTF-8 to UTF7-IMAP before selection.
- `EML-R07` Fetch data per account and folder stores uidValidity and last uid so a changed uidValidity or a reset fetch-since date refetches messages instead of skipping them.
- `EML-R08` Email filters are evaluated in order for each fetched message; matching filters can move the message to a folder, mark it read or important, or skip importing entirely, and global filters apply to personal accounts of all users.
- `EML-R09` When an inbound group account has createCase enabled and the fetched email is not already threaded under an existing case, a new case is created with the email as original email, distributed by caseDistribution: direct assignment to the configured user, round-robin or least-busy among team users.
- `EML-R10` When an inbound account has reply enabled, an auto-reply email built from replyEmailTemplate is sent once per sender thread using replyFromAddress and replyFromName, and the account can be excluded from reply recipient addresses.
- `EML-R11` Bounced mass-email deliveries are recognized from VERP envelope addresses encoding the queue item id and recorded as hard or soft bounces; hard-bounced email addresses are marked invalid on the shared EmailAddress record.
- `EML-R12` The shared EmailAddress record carries invalid and opt-out flags applied across all entities using that address, and email addresses are stored lowercase-normalized for matching.
- `EML-R13` Email templates render with parent record placeholders, and mass or template-driven sending copies template attachments onto the composed email.
- `EML-R14` Fetched group-account emails are distributed to team users through the users link when addAllTeamUsers is enabled, otherwise only to the assigned user, and group folders apply shared folder state.

**Stories:**
- `EML-UC01` [P1] Support agent sends a reply from the shared support address (EML-R01, EML-R02, EML-R03)
  - Given the support address is a group account the agent can use, when the agent sends, then the group account SMTP parameters are used
  - Given an empty To, when send is attempted, then the email is silently saved back as Draft and the request fails
- `EML-UC02` [P1] Group inbox email becomes a case distributed to the team (EML-R09, EML-R14)
  - Given createCase with Round-Robin distribution, when an unrelated new email arrives, then a case is created and assigned to the next team user in rotation
  - Given the email is threaded under an existing case, when it is fetched, then no new case is created
- `EML-UC03` [P1] Personal mailbox fetch applies user filters (EML-R06, EML-R07, EML-R08)
  - Given a filter that skips messages from a sender, when matching mail is fetched, then it is not imported into the CRM
  - Given unchanged uidValidity, when fetching repeats, then only messages after the last stored uid are imported
- `EML-UC04` [P2] Two users file the same group email independently (EML-R04)
  - Given a group email visible to two users, when one user moves it to trash, then the other user still sees it in their inbox
- `EML-UC05` [P2] Customer receives one auto-reply per thread (EML-R10)
  - Given reply enabled with a template, when the first email of a thread arrives, then exactly one auto-reply is sent

## campaigns (CMP) - Campaigns, target lists with per-target opt-out, mass email queue creation and throttled sending, tracking URLs, unsubscribe and campaign activity logging.
- **Campaign**: id, name, status, type, startDate, endDate, description, budget, targetLists, excludingTargetLists, assignedUserId, teams, createdAt, modifiedAt, deleted
- **MassEmail**: id, name, status, campaignId, emailTemplateId, targetLists, excludingTargetLists, fromAddress, replyToAddress, scheduledAt, createdAt, modifiedAt, deleted
- **EmailQueueItem**: id, massEmailId, targetId, targetType, status, emailAddress, isTest, attemptCount, sentAt, createdAt, deleted
- **TargetList**: id, name, type, description, targetStatus, assignedUserId, teams, entryCount, createdAt, modifiedAt, deleted
- **Target**: id, name, emailAddress, phoneNumber, optOut, deleted
- **CampaignTrackingUrl**: id, campaignId, name, url, action, message, isInternal, createdAt, deleted
- **CampaignLogRecord**: id, campaignId, parentType, parentId, action, actionDate, objectType, objectId, queueItemId, bouncedType, createdAt, deleted
- States Campaign: Planning -> Active | Inactive | Complete
- States MassEmail: Draft -> Pending -> In Process -> Complete | Failed
- States EmailQueueItem: Pending -> Sending -> Sent | Failed
- `CMP-R01` Campaign type is one of Email, Newsletter, Informational Email, Web, Television, Radio or Mail with customization disabled; informational campaigns are exempt from opt-out suppression and tracking URLs.
- `CMP-R02` Mass email queue creation requires status Pending for non-test runs and first deletes existing Pending and Failed queue items of that mass email, so re-queueing never duplicates or resurrects sent items.
- `CMP-R03` Queue creation skips targets without an email address, addresses erased with the ERASED: prefix, invalid email addresses, and opted-out addresses unless the campaign is informational; excluding target lists subtract their members from recipients.
- `CMP-R04` Sending is throttled by a per-hour cap defaulting to 10000 sent queue items per hour across the system plus an optional per-batch cap; hitting the cap defers remaining items to the next scheduled run.
- `CMP-R05` Each queue item can be attempted at most 3 times before it is marked Failed; a mass email becomes Complete only when no processable items remain, and missing email template marks it Failed with all pending items failed.
- `CMP-R06` Queue items transition Pending to Sending before dispatch and end as Sent with sentAt and the target email address, or Failed when the target is missing, lacks an address or the address is invalid or opted out for non-informational campaigns.
- `CMP-R07` When massEmailVerp is enabled the envelope sender is rewritten to encode the queue item id as a bounce return path so bounced deliveries can be attributed to the exact recipient.
- `CMP-R08` Opt-out is stored as an optedOut column on the target-list-to-target relation, so a contact can be opted out of one list while staying subscribed in another; cancellation restores the same relation column.
- `CMP-R09` The public unsubscribe entry point requires either a queue item id or an email address with a matching hash, both without authentication, and opting out through it marks the shared email address record as opted out.
- `CMP-R10` Tracking URLs rewrite links in mass emails through the campaign entry point; when the campaign type is Informational Email no tracking URLs are embedded at all.
- `CMP-R11` A tracking URL with action Redirect forwards to the target url while action Show Message renders the configured message instead; clicks are only logged when identifiers resolve.
- `CMP-R12` Every campaign action is logged as a CampaignLogRecord with types covering sent, opened, clicked, opted-in, opted-out, bounced with hard or soft sub-type and lead-created, and logging a click implicitly logs an open first.
- `CMP-R13` Opened tracking uses a one-pixel image entry point keyed by queue item id; it records the open once per queue item even if the image is loaded repeatedly.

**Stories:**
- `CMP-UC01` [P1] Marketing agent launches a newsletter mass email (CMP-R02, CMP-R03, CMP-R04, CMP-R05, CMP-R06)
  - Given a pending mass email over a target list, when the scheduled job runs, then queue items are created only for valid non-opted-out addresses
  - Given 10000 items already sent in the last hour, when the job runs again, then no further items are sent in that run
  - Given a queue item failing a third attempt, when the send finishes, then the item is Failed and no fourth retry occurs
- `CMP-UC02` [P1] Recipient unsubscribes from marketing email (CMP-R08, CMP-R09, CMP-R12)
  - Given a valid unsubscribe link hash, when the recipient confirms, then the email address becomes opted out and an opted-out log record is written
  - Given a recipient opted out of one target list, when a different list is mailed, then the per-list opt-out does not suppress the other list membership
- `CMP-UC03` [P2] Campaign manager measures engagement (CMP-R10, CMP-R11, CMP-R12, CMP-R13)
  - Given a clicked tracking url, when the entry point runs, then both an opened and a clicked log record exist for the queue item
  - Given an informational campaign, when emails are composed, then no tracking links are embedded
- `CMP-UC04` [P2] Bounce processing invalidates dead addresses (CMP-R07, CMP-R12)
  - Given VERP enabled and a hard bounce returned, when the bounce is recognized, then a bounced log record with hard type is written

## rbac (RBK) - Users, teams and roles with scope-action access levels, ownership-based evaluation, field-level restrictions and assignment permission controlling who can be assigned to records.
- **User**: id, type, userName, firstName, lastName, isActive, isAdmin, isPortalUser, emailAddress, teams, roles, defaultTeam, contact, portals, portalRoles, createdAt, modifiedAt, deleted
- **Team**: id, name, roles, layoutSet, workingTimeCalendar, createdAt, deleted
- **Role**: id, name, assignmentPermission, userPermission, messagePermission, data, fieldData, info, createdAt, deleted
- States User: active -> inactive
- `RBK-R01` Access levels are ordered yes, no, all, team and own for permission flags, and all, team, own, no for scope actions read, stream, edit, delete and create, where create uses only yes or no.
- `RBK-R02` A user belonging to multiple roles receives the most permissive merged level for every scope action and permission; roles are additive and never reduce each other's grants.
- `RBK-R03` Read, edit, delete and stream checks at team or own level are resolved through ownership checkers: own means the user is the assigned user, created-by or owner per entity-type ownership configuration, team means sharing at least one team with the record's teams.
- `RBK-R04` An administrator bypasses every scope, field and ownership check, while inactive users receive no access regardless of roles.
- `RBK-R05` Field-level restrictions from roles hide listed attributes: forbidden attributes are stripped from API output and writes to them are rejected, with the strictest field restriction winning across roles.
- `RBK-R06` The assignment permission levels all, team and no control whether a user may set other users as assigned user on records; team level restricts assignment to users of shared teams.
- `RBK-R07` User types are regular, admin, portal, system, super-admin and api; api and system users authenticate differently from interactive users and portal users are governed by portal roles rather than internal roles.
- `RBK-R08` A user's default team must be one of the teams the user belongs to, enforced by field validation.
- `RBK-R09` ACL maps are cached per user and invalidated when the user's roles, teams or role data change through a user-role-update event.
- `RBK-R10` Scope-level access data and field data are stored as JSON on the role record keyed by scope name, with not-set treated as no grant for permissions.
- `RBK-R11` Users without any role still retain the hard-coded minimal access the application grants by default, and scopes flagged acl-disabled in metadata skip access checks entirely.

**Stories:**
- `RBK-UC01` [P1] Sales agent edits only own or team opportunities (RBK-R01, RBK-R03)
  - Given read level team on Opportunity, when the agent opens a record sharing one of their teams, then access is granted
  - Given edit level own, when the agent edits an opportunity assigned to another user of their team, then access is denied
- `RBK-UC02` [P1] Two roles combine permissively (RBK-R02, RBK-R10)
  - Given role A granting Case read own and role B granting Case read team, when access is resolved, then the effective level is team
- `RBK-UC03` [P1] Sensitive field hidden from a role (RBK-R05)
  - Given a role forbidding the amount field, when the user reads an opportunity, then amount is absent from the response and saving amount is rejected
- `RBK-UC04` [P2] Manager reassigns a record within the team (RBK-R06)
  - Given assignment permission team, when the user assigns a record to a member of a shared team, then the assignment is allowed
  - Given assignment permission no, when the user assigns a record to anyone else, then the assignment is forbidden
- `RBK-UC05` [P2] Administrator is unrestricted (RBK-R04)
  - Given an admin user with no roles, when they delete any record, then access is granted

## portals (PRT) - Portals as isolated application instances with their own roles, account and contact level ownership, URL access, per-portal layout and knowledge base publication.
- **Portal**: id, name, customId, isActive, isDefault, portalRoles, tabList, quickCreateList, applicationName, theme, language, timeZone, dateFormat, timeFormat, defaultCurrency, dashboardLayout, createdAt, modifiedAt, deleted
- **PortalRole**: id, name, data, fieldData, createdAt, deleted
- **PortalUserContext**: userId, portalId, contactId, accountIds
- States Portal: active -> inactive
- `PRT-R01` Portal access levels extend the internal levels with account and contact: account level grants access to records related to any account linked to the portal user, contact level to records related to the user's contact.
- `PRT-R02` A portal user is a user of type portal linked to a contact and optionally to accounts, and portal users authenticate only through their portal, never through the main application login.
- `PRT-R03` Portal roles are separate from internal roles: portal users receive permissions only from portal roles attached to the portal or to the user, resolved by a dedicated portal ACL manager and table implementation.
- `PRT-R04` Ownership for portal users is evaluated by dedicated account and contact ownership checkers comparing the entity's account or contact links with the portal user's accounts and contact.
- `PRT-R05` Each portal is reached through its own URL derived from the portal id or custom id, and an inactive portal refuses access entirely.
- `PRT-R06` Portal records are visible internally through the portals link; knowledge base articles are published to a portal only when that portal is related in the article's portals list.
- `PRT-R07` Portal appearance and behavior are configured per portal through tab list, quick create list, application name, theme, language, time zone, formats, default currency and dashboard layout, falling back to system defaults when unset.
- `PRT-R08` A portal user's session token is bound to the portal it was issued for, so a token valid in one portal cannot be used against another portal or the main application.
- `PRT-R09` Internal stream notes marked as internal are never exposed to portal users, and unfollow operations can remove all portal users from a record's followers in one action.

**Stories:**
- `PRT-UC01` [P1] Customer sees only their account's cases in the portal (PRT-R01, PRT-R04)
  - Given portal role Case read account, when the user lists cases, then only cases linked to their accounts appear
  - Given a case of another account, when the user opens it directly, then access is denied
- `PRT-UC02` [P1] Portal user cannot enter the main application (PRT-R02, PRT-R08)
  - Given valid portal credentials, when used against the main application login, then authentication is rejected
- `PRT-UC03` [P2] Knowledge base article published to one portal only (PRT-R06)
  - Given an article linked to portal A, when a user of portal B browses the knowledge base, then the article is absent
- `PRT-UC04` [P2] Internal conversation stays invisible to customers (PRT-R09)
  - Given a case with internal stream notes, when the portal user views the case stream, then internal notes are not included

## stream_notifications (NTF) - Stream notes recording record history, follower subscriptions with ACL enforcement, notifications for followers, mentions and assignment events.
- **Note**: id, type, post, data, targetType, targetId, parentType, parentId, relatedType, relatedId, user, isInternal, number, createdAt, modifiedAt, deleted
- **Notification**: id, number, type, data, noteData, read, emailIsProcessed, user, message, related, relatedParent, actionId, createdAt, deleted
- **StreamSubscription**: userId, entityType, entityId, createdAt
- States Notification: read false -> true
- `NTF-R01` Note types are system-generated Create, Update, Assign, Relate, Unrelate, Create-Related, Email-Received and Email-Sent plus user Posts; update notes carry the list of changed audited fields with previous values.
- `NTF-R02` A user can follow an entity only when the entity type has the stream enabled in metadata and the user passes the stream access check; inactive users and the system user are silently dropped from mass-follow operations.
- `NTF-R03` Following replaces any existing subscription row for the same user and entity so duplicate subscriptions never accumulate.
- `NTF-R04` Record creation writes a Create note capturing the initial assigned user and status value; changing the assigned user writes an Assign note; relating and unrelating records writes Relate or Unrelate notes against the parent.
- `NTF-R05` Received and sent emails linked to a record produce Email-Received and Email-Sent notes on that record storing the email person details in note data.
- `NTF-R06` Notes created for a record generate a Notification of type note for every follower of that record except the acting user, marked unread with the note data attached.
- `NTF-R07` Notes can be marked internal; internal notes are filtered out of any stream visible to portal users.
- `NTF-R08` Assignment notifications are emitted through an assignment notificator when the assigned user changes, honoring per-user preference to disable assignment notifications and skipping self-assignment.
- `NTF-R09` Mentions in post text are parsed into a mention notification for each mentioned user independently of whether that user follows the record.
- `NTF-R10` Access to a note's stream is controlled by access control of the parent record: losing stream access to a record removes the user's ability to read its notes even if previously followed.
- `NTF-R11` Stream notes preserve the acting user as creator when known; when records are cascade-modified by the system, notes are attributed to the system user.

**Stories:**
- `NTF-UC01` [P1] Followers learn about a case update (NTF-R01, NTF-R06, NTF-R07)
  - Given two followers of a case, when a third user posts an update, then both followers receive unread note notifications and the poster receives none
  - Given an internal note on the case, when a portal follower reads the stream, then the internal note is hidden
- `NTF-UC02` [P1] User follows a record they can see in stream (NTF-R02, NTF-R03)
  - Given stream access, when the user follows twice, then exactly one subscription row exists
  - Given no stream access to the entity type, when follow is attempted, then no subscription is created
- `NTF-UC03` [P2] Reassignment alerts the new owner (NTF-R04, NTF-R08)
  - Given assignment notifications enabled, when a record is reassigned, then the new assigned user is notified
  - Given the user assigns the record to themselves, when saving, then no assignment notification is produced
- `NTF-UC04` [P2] Colleague mentioned in a post (NTF-R09)
  - Given a post mentioning a non-follower, when the post is saved, then the mentioned user receives a mention notification

## documents (DOC) - Document records wrapping files with lifecycle status, publication and expiration dates, folder categorization and template-based generation hooks.
- **Document**: id, name, file, status, type, publishDate, expirationDate, description, folder, accounts, contacts, opportunities, assignedUserId, teams, createdAt, modifiedAt, deleted
- **DocumentFolder**: id, name, parent, order, createdAt, deleted
- States Document: Draft -> Active | Canceled | Expired
- `DOC-R01` A document requires a file attachment; accepted file extensions are limited to office and document formats such as pdf, odt, ods, odp, docx, xlsx, pptx, doc and xls as declared in metadata.
- `DOC-R02` Document status options are Draft, Active, Canceled and Expired, and status changes are audited.
- `DOC-R03` publishDate is required and defaults to the current day; expirationDate is validated to be after publishDate by the field layer.
- `DOC-R04` Documents are organized in a folder category tree where each folder can nest under a parent folder, and moving a document between folders is audited.
- `DOC-R05` Documents can be related to accounts, contacts, opportunities and other parents; when a lead is converted its documents are related to the created account and opportunity.
- `DOC-R06` Document names are restricted to the no-bad-characters pattern consistent with other CRM file-backed records.
- `DOC-R07` Emails and knowledge base articles can source attachments from Document records, reusing the same underlying file instead of duplicating binary content.

**Stories:**
- `DOC-UC01` [P1] Sales agent files a signed contract (DOC-R01, DOC-R02, DOC-R03)
  - Given a docx file, when the document is saved, then the record becomes valid with default publishDate of today
  - Given expirationDate before publishDate, when saving, then validation rejects the record
- `DOC-UC02` [P2] Documents follow a converted lead (DOC-R05)
  - Given a lead with two related documents, when conversion creates account and opportunity, then both documents relate to account and opportunity
- `DOC-UC03` [P2] Team organizes files in folders (DOC-R04)
  - Given a nested folder, when a document is assigned to it, then the document appears under that folder in the tree

## knowledge_base (KNB) - Knowledge base articles with editorial lifecycle, category tree organization, per-portal publication, expiration-driven archiving and rich-text bodies with attachments.
- **KnowledgeBaseArticle**: id, name, status, language, type, portals, publishDate, expirationDate, order, description, body, bodyPlain, isHtml, attachments, categories, assignedUserId, teams, createdAt, modifiedAt, deleted
- **KnowledgeBaseCategory**: id, name, parent, order, createdAt, deleted
- States KnowledgeBaseArticle: Draft -> In Review | Published | Archived
- `KNB-R01` Article status options are Draft, In Review, Published and Archived, and the set of statuses considered publicly active is metadata-driven defaulting to Published only.
- `KNB-R02` A scheduled job archives articles whose expirationDate has passed while their status is in an active option, setting status to Archived without deleting the record.
- `KNB-R03` expirationDate is validated to be after publishDate, and both date changes are audited.
- `KNB-R04` Articles are published to specific portals through the portals link; an article without any portal link is not exposed to portal users, and internal users see it regardless.
- `KNB-R05` Articles are organized in a category tree of nested categories, and ordering within a category uses the integer order field.
- `KNB-R06` The article body is a wysiwyg field whose embedded images are stored in the attachments field, with a plain-text bodyPlain derivative maintained for search.
- `KNB-R07` The language of an article is an enum driven by the system language metadata rather than free text.
- `KNB-R08` Portal users can only read articles in a publicly active status published to their portal; draft and in-review articles never leak to portals.

**Stories:**
- `KNB-UC01` [P1] Support agent publishes a solution article (KNB-R01, KNB-R04, KNB-R08)
  - Given a published article linked to the customer portal, when a portal user searches, then the article is visible
  - Given the same article in In Review, when a portal user requests it, then access is denied
- `KNB-UC02` [P1] Expired article leaves publication automatically (KNB-R02, KNB-R03)
  - Given a published article with expirationDate yesterday, when the control job runs, then its status becomes Archived
  - Given an already archived article, when the job runs, then it is not modified again
- `KNB-UC03` [P2] Articles organized in a browsable tree (KNB-R05, KNB-R06)
  - Given nested categories, when articles are assigned, then portal and internal users browse them by category
  - Given a body with embedded images, when saved, then the images appear in attachments and bodyPlain contains the text

## import_export (IMP) - CSV import with create, update and create-and-update modes, idle background execution, duplicate detection, per-row error capture, and asynchronous export jobs producing file attachments.
- **Import**: id, entityType, status, file, params, importedCount, duplicateCount, updatedCount, errorCount, importedIds, duplicateIds, updatedIds, createdAt, createdBy, deleted
- **ImportError**: id, importId, rowIndex, type, exportLine, createdAt
- **Export**: id, status, params, notifyOnFinish, attachment, createdAt, createdBy
- States Export: Pending -> Running -> Success | Failed
- `IMP-R01` Import parses CSV with configurable delimiter, text qualifier, decimal mark, date and time formats defaulting to comma, double quote, dot, YYYY-MM-DD and HH:mm.
- `IMP-R02` Import actions are create, update and create-and-update; update modes match existing rows by the configured update-by fields instead of inserting.
- `IMP-R03` Unless duplicate checking is skipped, rows matching existing records by duplicate-finder rules are counted as duplicates with their ids collected and are not inserted.
- `IMP-R04` Rows that fail validation or processing do not abort the file: each failure is recorded as an ImportError with row index and error type while valid rows continue importing.
- `IMP-R05` Idle mode hands the import to a background job capturing the launching user's permission scopes so ACL enforcement inside the job matches the interactive user.
- `IMP-R06` Imported, updated and duplicate counts with their id lists are stored on the import record, enabling revert of the created records afterwards.
- `IMP-R07` Person-name columns are parsed into salutation, first and last name according to the configured person-name format, and phone values are normalized with the configured default country or format.
- `IMP-R08` Export runs as an asynchronous job with statuses Pending, Running, Success and Failed, producing a CSV stored as an attachment linked to the export record.
- `IMP-R09` Export parameters serialize the entity type, field list, search filters and format options; when notifyOnFinish is enabled the requesting user receives a notification with the resulting file.
- `IMP-R10` Fields marked import-disabled or export-disabled in metadata, such as certain relation columns, are excluded from column mapping and output.

**Stories:**
- `IMP-UC01` [P1] Sales operations imports a lead list (IMP-R01, IMP-R03, IMP-R04, IMP-R06)
  - Given a CSV with one duplicate and one invalid row, when the import finishes, then counts reflect created, duplicate and error outcomes and the error rows are listed
  - Given duplicate checking skipped, when the same file is imported, then duplicates are inserted as new records
- `IMP-UC02` [P1] Large import runs in background preserving permissions (IMP-R05)
  - Given idle mode, when the job executes, then row-level create access matches what the launching user could do interactively
- `IMP-UC03` [P2] Mass update of existing contacts by email (IMP-R02)
  - Given create-and-update keyed by emailAddress, when a row matches an existing contact, then the contact is updated instead of duplicated
- `IMP-UC04` [P2] User exports a filtered list (IMP-R08, IMP-R09, IMP-R10)
  - Given notifyOnFinish, when the export job completes, then the user is notified and the attachment contains only export-enabled fields

## jobs (JOB) - Cron-driven scheduling of recurring jobs, queue-based asynchronous job execution with statuses and groups, and execution logging.
- **Job**: id, name, status, queue, group, executeTime, startedAt, attempts, methodName, serviceName, className, data, targetType, targetId, createdAt, deleted
- **ScheduledJob**: id, name, job, status, scheduling, lastRun, isInternal, createdAt, modifiedAt, deleted
- **ScheduledJobLogRecord**: id, scheduledJobId, targetType, targetId, action, status, createdAt, deleted
- States Job: Pending -> Ready -> Running -> Success | Failed
- States ScheduledJob: Active -> Inactive
- `JOB-R01` Job statuses are Pending, Ready, Running, Success and Failed; a job enters the queue with a future executeTime and is only picked once that time is reached.
- `JOB-R02` Jobs are partitioned into named queues and groups so workers can process a specific queue or group with a portion limit instead of the whole backlog.
- `JOB-R03` Scheduled jobs define recurrence with a cron-style scheduling expression validated by a field validator, and inactive scheduled jobs are never materialized into runnable jobs.
- `JOB-R04` Active scheduled jobs are filtered each cron tick by evaluating their scheduling expression against the current time; matches create job rows and update lastRun.
- `JOB-R05` Internal scheduled jobs flagged isInternal are system-defined, not editable or removable by administrators, ensuring critical maintenance like cleanup always runs.
- `JOB-R06` Each scheduled run is recorded as a ScheduledJobLogRecord capturing the target, action and status so administrators can audit executions.
- `JOB-R07` A job executes either a class name, a service method or a job name resolved through metadata, carrying a serialized data payload and optional target linkage.
- `JOB-R08` Recurring system jobs orchestrate subsystem work: mass email processing, inbound email fetching, popup reminder submission, email reminder sending and knowledge base expiration each run as scheduled jobs.

**Stories:**
- `JOB-UC01` [P1] Administrator schedules a report cleanup (JOB-R03, JOB-R04, JOB-R06)
  - Given a valid cron expression, when the tick matches, then a runnable job is created and a log record written
  - Given an invalid scheduling string, when saving, then validation rejects the record
- `JOB-UC02` [P1] Future job is not executed early (JOB-R01, JOB-R02)
  - Given executeTime ten minutes ahead, when the queue processor runs now, then the job stays pending
  - Given a worker limited to queue q0, when jobs exist only in q1, then nothing is processed
- `JOB-UC03` [P2] Mass email runs unattended (JOB-R08)
  - Given a pending mass email, when its scheduled job fires, then pending queue items are sent within throttling limits

## webhooks (WBK) - Outbound webhooks subscribed to record events, queued delivery in batches with ACL-filtered payloads, HMAC signatures, retry with attempt counting and SSRF protection.
- **Webhook**: id, name, event, targetEntityType, url, secretKey, isActive, userId, createdAt, modifiedAt, deleted
- **WebhookEventQueueItem**: id, event, targetType, targetId, createdAt, deleted
- **WebhookQueueItem**: id, webhookId, number, status, data, processAt, attempts, createdAt, deleted
- States WebhookQueueItem: Pending -> Sent | Failed | deleted-on-success
- `WBK-R01` Webhook events follow entity-type and action combinations such as create, update and delete per target entity type; only active webhooks whose event matches receive queue items.
- `WBK-R02` System bookkeeping attributes including isFollowed, isStarred, followers, modifiedAt, modifiedBy, streamUpdatedAt and versionNumber never trigger update events by themselves.
- `WBK-R03` Event queue items are expanded into per-webhook queue items processed in batches sized by configuration, ordered by an auto-increment number and only when processAt is due.
- `WBK-R04` Payloads are filtered per the webhook owning user's field-level ACL: attributes forbidden to that user are stripped from the delivered data, and queue items for deleted webhooks or missing users are dropped.
- `WBK-R05` Requests carry HMAC signatures computed from the payload with the webhook secret key, using the current signature scheme plus a legacy signature header for backward compatibility.
- `WBK-R06` HTTP delivery uses bounded timeouts of 5 seconds to connect and 10 seconds overall, and destination addresses can be restricted to an allowed list to prevent SSRF.
- `WBK-R07` Failed deliveries increment the attempts counter and reschedule; reaching the configured maximum attempts marks the item failed permanently instead of retrying forever.
- `WBK-R08` The set of active webhook events is cached and invalidated across application instances through a global update event when webhooks change.

**Stories:**
- `WBK-UC01` [P1] External system mirrors opportunity updates (WBK-R01, WBK-R03, WBK-R05)
  - Given an active webhook for Opportunity update, when a user edits the stage, then a queue item is created and delivered with valid signature headers
  - Given only stream bookkeeping changed, when the save completes, then no webhook event is emitted
- `WBK-UC02` [P1] Payload never leaks forbidden fields (WBK-R04)
  - Given the webhook user cannot read the amount field, when the payload is built, then amount is absent
  - Given the webhook was deleted before processing, when the batch runs, then its pending items are dropped
- `WBK-UC03` [P2] Flaky receiver exhausts retries (WBK-R06, WBK-R07)
  - Given repeated 500 responses, when attempts reach the maximum, then the item is marked failed and not retried again
  - Given a private network URL not in the allowed list, when sending, then the request is blocked

## lead_capture (LCP) - Unauthenticated lead capture through API keys and embeddable forms, payload filtering, duplicate detection, double opt-in confirmation with expiry, target list subscription and campaign attribution.
- **LeadCapture**: id, name, campaignId, isActive, subscribeToTargetList, subscribeContactToTargetList, targetListId, fieldList, fieldParams, duplicateCheck, optInConfirmation, optInConfirmationEmailTemplateId, optInConfirmationLifetime, optInConfirmationSuccessMessage, createLeadBeforeOptInConfirmation, skipOptInConfirmationIfSubscribed, leadSource, pipelineId, apiKey, formId, formEnabled, formTitle, formTheme, formCaptcha, formSuccessRedirectUrl, formLanguage, formFrameAncestors, targetTeamId, createdAt, modifiedAt, deleted
- **LeadCaptureLogRecord**: id, leadCaptureId, targetType, targetId, data, isOptedIn, createdAt, deleted
- States LeadCapture: active -> inactive
- `LCP-R01` Capture endpoints are unauthenticated and authorize purely by the apiKey or formId embedded in the request; inactive lead captures reject submissions.
- `LCP-R02` The api key and form id are system-generated unique tokens that can be regenerated on demand, invalidating previously distributed values.
- `LCP-R03` Submitted payloads are filtered to the configured field list with per-field parameters, so values for fields not exposed on the form are silently discarded before lead creation.
- `LCP-R04` When duplicate check is enabled, submissions matching an existing lead or contact reuse that record as the target instead of creating a new lead.
- `LCP-R05` Without opt-in confirmation the lead proceeds immediately: it is created when new, attributed to the configured campaign and lead source, and subscribed to the target list when configured.
- `LCP-R06` With opt-in confirmation enabled a confirmation email built from the configured template is sent containing a unique-id link valid for the configured lifetime defaulting to 48 hours; no target list subscription happens before confirmation.
- `LCP-R07` Confirmation validates the unique id, applies it within the lifetime window, then completes the capture as if unconfirmed, logging the outcome as opted-in on the capture log record.
- `LCP-R08` When createLeadBeforeOptInConfirmation is enabled the lead row exists before confirmation but is not subscribed; when skipOptInConfirmationIfSubscribed is set, already-subscribed targets bypass the confirmation flow entirely.
- `LCP-R09` Every capture writes a log record carrying the target, raw payload data and whether it resulted in an opt-in, enabling audit of consent.
- `LCP-R10` Form-rendered captures can require captcha validation and restrict embedding through frame-ancestor origins, with customizable language, theme, success text and redirect.
- `LCP-R11` Captured leads can enter a sales pipeline and be distributed to a target team as configured on the lead capture.

**Stories:**
- `LCP-UC01` [P1] Website form creates a confirmed subscriber (LCP-R01, LCP-R03, LCP-R06, LCP-R07, LCP-R09)
  - Given opt-in enabled, when a visitor submits the form, then no target list subscription exists before the confirmation link is used
  - Given the confirmation link used within 48 hours, when validated, then the target is subscribed and an opted-in log record written
- `LCP-UC02` [P1] Duplicate submission does not multiply leads (LCP-R04, LCP-R08)
  - Given an existing contact with the submitted email, when capture runs, then the contact becomes the target and no new lead is created
  - Given the contact already subscribed and skipOptInConfirmationIfSubscribed, when capture runs, then no confirmation email is sent
- `LCP-UC03` [P2] Leaked api key is rotated (LCP-R02)
  - Given regeneration, when the old key is used afterwards, then capture is rejected
- `LCP-UC04` [P2] Form hardening against abuse (LCP-R10)
  - Given captcha enabled and no valid token, when the form is submitted, then validation fails before any record is written

## auth_users (AUT) - Interactive and token-based authentication, user types and activation, password lifecycle invalidating sessions, portal binding of tokens and optional two-factor verification.
- **AuthToken**: id, token, hash, secret, userId, portalId, ipAddress, isActive, passwordVersion, lastAccess, createdAt, deleted
- **UserSecurityContext**: userId, passwordHash, passwordVersion, auth2FA, auth2FAMethod
- States AuthToken: active -> inactive
- `AUT-R01` Authentication verifies the user exists, is active and matches the credential method; inactive or soft-deleted users can never authenticate even with correct credentials.
- `AUT-R02` A portal user is rejected at the main application login, and a non-portal user cannot authenticate inside a portal context; tokens carry the portal they were issued for.
- `AUT-R03` Auth tokens are stored hashed with a separate secret, bound to the user and optional portal, recording ip address and last access time.
- `AUT-R04` Changing or resetting a password increments the user's password version, which invalidates every previously issued token because tokens store the password version they were created under.
- `AUT-R05` Users with two-factor enabled complete a second verification step through their configured method before a token is issued; the method is resolved per user through a factory.
- `AUT-R06` User type distinguishes regular, admin, portal, system, super-admin and api accounts; api users authenticate per request with keys rather than interactive sessions, and system users never authenticate at all.
- `AUT-R07` Deactivating a token or user immediately ends access because every request re-validates the token's isActive flag and the owning user's active state.

**Stories:**
- `AUT-UC01` [P1] Password reset kills stolen sessions (AUT-R04, AUT-R07)
  - Given an issued token, when the user's password changes, then subsequent requests with that token are rejected
- `AUT-UC02` [P1] Portal customer stays inside the portal (AUT-R02)
  - Given valid portal user credentials, when used on the main login, then authentication fails
- `AUT-UC03` [P2] Protected account completes two-factor login (AUT-R05)
  - Given two-factor enabled, when the first factor passes, then no token is issued until the second factor verification succeeds

## currency (CUR) - Multi-currency amount representation, configurable exchange rates relative to a base currency, deterministic conversion math and conversion audit records.
- **CurrencyConfig**: baseCurrency, currencyList, defaultCurrency, rates
- **CurrencyRecord**: id, entityType, entityId, field, amount, currency, amountConverted, rate, createdAt, deleted
- `CUR-R01` The base currency always has rate 1.0 and every other enabled currency is configured with a rate expressing its value relative to the base currency.
- `CUR-R02` Converting an amount multiplies it by the source currency rate and divides by the target currency rate, using decimal string arithmetic to avoid floating point error.
- `CUR-R03` Conversion to an unknown or unconfigured currency code raises an error instead of silently assuming a rate.
- `CUR-R04` Record-level currency fields store the original amount and currency code plus converted amounts in the default currency, recomputed when amount, currency or rates change.
- `CUR-R05` Historical conversion records capture the rate applied to a specific entity field so past converted values remain explainable after rates change.
- `CUR-R06` The currency list restricting selectable currencies is configurable, and the default currency applies when a record or user does not specify one.

**Stories:**
- `CUR-UC01` [P1] Opportunity amounts aggregate across currencies (CUR-R01, CUR-R02, CUR-R04)
  - Given EUR rate 1.1 against base USD, when a 100 EUR amount converts, then the result uses deterministic decimal arithmetic without float artifacts
  - Given rates updated by admin, when an opportunity amount is edited, then its converted amount reflects the new rate
- `CUR-UC02` [P2] Auditor explains an old converted value (CUR-R05)
  - Given a conversion record stored at creation time, when rates later change, then the historical rate explains the original converted amount
- `CUR-UC03` [P2] Misconfigured currency is rejected loudly (CUR-R03)
  - Given a currency code absent from configuration, when conversion is requested, then an error is raised

## Non-functional
- `NF01` Currency amounts are non-negative and weighted opportunity amounts are computed as amount multiplied by probability and currency rate divided by 100.
- `NF02` Enum stages, statuses, probabilities, audited flags and validation constraints are metadata-driven and may be customized unless a rule explicitly fixes them.
- `NF03` Meeting, call and task date fields use datetime or optional-datetime domain types; date validation is enforced by the field layer.
- `NF04` Records use soft deletion and relation rows honor deleted flags in lookups unless a rule explicitly states hard deletion.
- `NF05` Stream notes and follower changes are side effects of the triggering record operation and preserve the acting user as note creator when known.
- `NF06` Queue-based work (jobs, mass email, webhooks, imports) must be resumable: a rerun after failure processes only unprocessed items and never duplicates effects already applied.
- `NF07` External entry points (unsubscribe, tracking URLs, lead capture, event confirmation) run without authentication and must validate signed or hashed identifiers instead of session state.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 71085ff on the master branch with full subsystem coverage of the open-source codebase.
- `A02` The default metadata options are described as shipped; administrators can customize many enum options, formulas, probability maps and scheduling expressions.
- `A03` Commercial extensions (advanced pack, workflow, BPM) are closed-source and therefore excluded, though hooks they attach to are part of core.
- `A04` IMAP/SMTP servers, cron and the operating environment are trusted infrastructure; credential storage details are outside extraction focus.

## Constraints
- **team**: EspoCRM open-source community with core maintainers
- **deadline**: na: community open-source project without fixed deadlines
- **budget_monthly**: na: self-hosted open-source CRM; operators fund their own infrastructure
- **infra_allowed**: ['single server or container running PHP with MySQL/MariaDB', 'web server (Apache/nginx) serving the PHP application', 'cron for scheduled jobs and email fetching', 'optional Elasticsearch for full-text search', 'Node.js toolchain only for frontend asset builds']
- **infra_forbidden**: ['kubernetes', 'kafka', 'microservices']

## Technical plan
- **backend**: PHP application with metadata-driven entity definitions
- **database**: MySQL/MariaDB
- **search**: optional Elasticsearch for full-text search
- **frontend**: Backbone.js/RequireJS single-page client built from entity metadata
- **jobs**: cron-driven command manager for scheduled work and email sync
- `D01` Metadata-driven entity model inside a single PHP application
  - because: NF02: stages, statuses, probabilities and validations are declared as metadata so administrators can customize them
  - rejected: hard-coded per-entity persistence and forms
  - accepted_loss: runtime metadata lookups on every request
  - revisit_when: metadata customization needs exceed the entity framework
- `D02` Soft deletion via deleted flags on records and relation rows
  - because: NF04 keeps referential history intact while hiding records from default lookups
  - rejected: hard delete with cascade
  - accepted_loss: queries must filter deleted rows everywhere
  - revisit_when: storage growth requires a purge job
- `D03` Backbone.js frontend rendered from the same entity metadata as the backend
  - because: NF02 keeps client and server field definitions consistent without a separate API schema
  - rejected: separate hand-maintained frontend models
  - accepted_loss: frontend is coupled to the metadata format
  - revisit_when: a new client stack is adopted
- `D04` Elasticsearch as an optional search backend, not a required dependency
  - because: constraints.infra_allowed lists it as optional; the app must run on plain MySQL alone
  - rejected: mandatory search cluster
  - accepted_loss: full-text search degrades without Elasticsearch
  - revisit_when: search quality becomes a hard requirement

## Data model
- **Account**: id: string, name: string, website: string, emailAddress: string, phoneNumber: string, type: enum, industry: string, sicCode: string, billingAddress: json, shippingAddress: json, description: text, campaignId: string, isLocked: bool, assignedUserId: string, createdAt: datetime, modifiedAt: datetime, deleted: bool
  - accountId -> Contact (one-to-many)
  - accountId -> AccountContact (one-to-many)
  - account -> Task (one-to-many)
  - account -> Meeting (one-to-many)
  - account -> Call (one-to-many)
  - account -> Case (one-to-many)
  - createdAccountId -> Lead (one-to-many)
  - accountId -> Opportunity (one-to-many)
- **Contact**: id: string, salutationName: string, firstName: string, lastName: string, accountId: string FK Account, title: string, description: text, emailAddress: string, phoneNumber: string, doNotCall: bool, address: json, campaignId: string, assignedUserId: string, createdAt: datetime, modifiedAt: datetime, deleted: bool
  - accountId -> Account (many-to-one)
  - contactId -> AccountContact (one-to-many)
  - contact -> Task (one-to-many)
  - contacts -> Meeting (one-to-many)
  - contacts -> Call (one-to-many)
  - contact -> Case (one-to-many)
  - createdContactId -> Lead (one-to-many)
  - contactId -> Opportunity (one-to-many)
  - contactId -> ContactOpportunity (one-to-many)
- **AccountContact**: accountId: string FK Account, contactId: string FK Contact, role: string, isInactive: bool, deleted: bool
  - accountId -> Account (many-to-one)
  - contactId -> Contact (many-to-one)
- **Task**: id: string, name: string, status: enum, priority: enum, dateStart: datetime, dateEnd: datetime, dateStartDate: date, dateEndDate: date, dateCompleted: datetime, isOverdue: bool, reminders: json, description: text, parent: string, account: string FK Account, contact: string FK Contact, originalEmail: string, emailId: string, assignedUserId: string, teams: json, collaborators: json, attachments: json, createdAt: datetime, modifiedAt: datetime, deleted: bool
  - account -> Account (many-to-one)
  - contact -> Contact (many-to-one)
  - reminders -> Reminder (one-to-many)
- **Meeting**: id: string, name: string, status: enum, dateStart: datetime, dateEnd: datetime, isAllDay: bool, duration: int, reminders: json, description: text, parent: string, account: string FK Account, uid: string, joinUrl: string, externalService: string, acceptanceStatus: enum, users: json, contacts: json, leads: json, sourceEmail: string, assignedUserId: string, teams: json, createdAt: datetime, modifiedAt: datetime, deleted: bool
  - account -> Account (many-to-one)
  - contacts -> Contact (many-to-many)
  - leads -> Lead (many-to-many)
- **Call**: id: string, name: string, status: enum, dateStart: datetime, dateEnd: datetime, duration: int, direction: enum, reminders: json, description: text, parent: string, account: string FK Account, uid: string, acceptanceStatus: enum, users: json, contacts: json, leads: json, phoneNumbersMap: json, assignedUserId: string, teams: json, createdAt: datetime, modifiedAt: datetime, deleted: bool
  - account -> Account (many-to-one)
  - contacts -> Contact (many-to-many)
  - leads -> Lead (many-to-many)
- **Reminder**: seconds: int, type: enum
  - reminders -> Task (many-to-one)
  - reminders -> Meeting (many-to-one)
  - reminders -> Call (many-to-one)
- **Case**: id: string, name: string, number: int, status: enum, priority: enum, type: enum, description: text, account: string FK Account, lead: string FK Lead, contact: string FK Contact, contacts: json, inboundEmail: string, originalEmail: string, isInternal: bool, assignedUserId: string, teams: json, collaborators: json, attachments: json, createdAt: datetime, modifiedAt: datetime, deleted: bool
  - account -> Account (many-to-one)
  - lead -> Lead (many-to-one)
  - contact -> Contact (many-to-one)
- **Lead**: id: string, salutationName: string, firstName: string, lastName: string, title: string, status: enum, source: string, industry: string, opportunityAmount: currency, website: string, address: json, emailAddress: string, phoneNumber: string, doNotCall: bool, description: text, convertedAt: datetime, accountName: string, assignedUserId: string, campaignId: string, createdAccountId: string FK Account, createdContactId: string FK Contact, createdOpportunityId: string FK Opportunity, createdAt: datetime, modifiedAt: datetime, deleted: bool
  - createdAccountId -> Account (many-to-one)
  - createdContactId -> Contact (many-to-one)
  - createdOpportunityId -> Opportunity (many-to-one)
  - lead -> Case (one-to-many)
- **ConversionValues**: accountValues: json, contactValues: json, opportunityValues: json
- **ConversionParams**: skipDuplicateCheck: bool
- **Opportunity**: id: string, name: string, amount: currency, amountCurrency: string, amountConverted: currency, amountWeightedConverted: currency, accountId: string FK Account, contactId: string FK Contact, stage: enum, lastStage: enum, probability: int, leadSource: string, closeDate: date, description: text, campaignId: string, originalLeadId: string FK Lead, assignedUserId: string, createdAt: datetime, modifiedAt: datetime, deleted: bool
  - accountId -> Account (many-to-one)
  - contactId -> Contact (many-to-one)
  - originalLeadId -> Lead (many-to-one)
  - opportunityId -> ContactOpportunity (one-to-many)
- **ContactOpportunity**: contactId: string FK Contact, opportunityId: string FK Opportunity, role: string, deleted: bool
  - contactId -> Contact (many-to-one)
  - opportunityId -> Opportunity (many-to-one)
- **AuthToken**: id: string, token: string, hash: string, secret: string, userId: string FK User, portalId: string FK Portal, ipAddress: string, isActive: bool, passwordVersion: int, lastAccess: datetime, createdAt: datetime, deleted: bool
  - userId -> User (many-to-one)
  - portalId -> Portal (many-to-one)
- **Campaign**: id: string, name: string, status: enum, type: enum, startDate: date, endDate: date, budget: currency, assignedUserId: string, teams: json, deleted: bool
  - targetLists -> TargetList (many-to-many)
  - campaignId -> MassEmail (one-to-many)
  - campaignId -> CampaignLogRecord (one-to-many)
  - campaignId -> CampaignTrackingUrl (one-to-many)
  - campaignId -> Lead (one-to-many)
  - campaignId -> Opportunity (one-to-many)
- **CampaignLogRecord**: id: string, campaignId: string FK Campaign, parentType: string, parentId: string, action: enum, actionDate: datetime, objectType: string, objectId: string, queueItemId: string, bouncedType: enum, deleted: bool
  - campaignId -> Campaign (many-to-one)
- **CampaignTrackingUrl**: id: string, campaignId: string FK Campaign, name: string, url: string, action: enum, message: text, isInternal: bool, deleted: bool
  - campaignId -> Campaign (many-to-one)
- **CurrencyConfig**: baseCurrency: string, currencyList: json, defaultCurrency: string, rates: json
- **CurrencyRecord**: id: string, entityType: string, entityId: string, field: string, amount: currency, currency: string, amountConverted: currency, rate: float, createdAt: datetime, deleted: bool
- **Document**: id: string, name: string, file: string, status: enum, type: enum, publishDate: date, expirationDate: date, folder: string FK DocumentFolder, assignedUserId: string, teams: json, deleted: bool
  - folder -> DocumentFolder (many-to-one)
  - accounts -> Account (many-to-many)
  - contacts -> Contact (many-to-many)
  - opportunities -> Opportunity (many-to-many)
- **DocumentFolder**: id: string, name: string, parent: string FK DocumentFolder, order: int, deleted: bool
- **Email**: id: string, subject: string, fromAddress: string, to: string, cc: string, bcc: string, body: text, isHtml: bool, status: enum, messageId: string, inReplyTo: string, parent: string, folderId: string, isRead: bool, inTrash: bool, inArchive: bool, sentBy: string, assignedUserId: string, createdAt: datetime, deleted: bool
  - parent -> Case (many-to-one)
  - parent -> Account (many-to-one)
  - template -> EmailTemplate (many-to-one)
- **EmailAccount**: id: string, emailAddress: string, status: enum, monitoredFolders: json, fetchSince: date, keepOnServer: bool, userId: string FK User, deleted: bool
  - userId -> User (many-to-one)
- **EmailAddress**: id: string, lower: string, name: string, invalid: bool, optOut: bool, deleted: bool
- **EmailFilter**: id: string, name: string, order: int, action: enum, emailAccount: string, inboundEmail: string, isGlobal: bool, parentType: string, parentId: string, deleted: bool
- **EmailFolder**: id: string, name: string, order: int, userId: string FK User, deleted: bool
  - userId -> User (many-to-one)
- **EmailQueueItem**: id: string, massEmailId: string FK MassEmail, targetId: string, targetType: string, status: enum, emailAddress: string, isTest: bool, attemptCount: int, sentAt: datetime, deleted: bool
  - massEmailId -> MassEmail (many-to-one)
- **EmailTemplate**: id: string, name: string, subject: string, body: text, isHtml: bool, oneOff: bool, parent: string, deleted: bool
- **Export**: id: string, status: enum, params: text, notifyOnFinish: bool, attachment: string, createdBy: string FK User, createdAt: datetime
  - createdBy -> User (many-to-one)
- **Import**: id: string, entityType: string, status: enum, file: string, params: json, importedCount: int, duplicateCount: int, updatedCount: int, errorCount: int, importedIds: json, duplicateIds: json, updatedIds: json, createdBy: string FK User, deleted: bool
  - importId -> ImportError (one-to-many)
  - createdBy -> User (many-to-one)
- **ImportError**: id: string, importId: string FK Import, rowIndex: int, type: string, exportLine: text, createdAt: datetime
  - importId -> Import (many-to-one)
- **InboundEmail**: id: string, emailAddress: string, status: enum, monitoredFolders: json, assignToUser: string FK User, team: string FK Team, createCase: bool, caseDistribution: enum, reply: bool, replyEmailTemplate: string FK EmailTemplate, groupEmailFolder: string, deleted: bool
  - assignToUser -> User (many-to-one)
  - team -> Team (many-to-one)
  - inboundEmail -> Case (one-to-many)
- **Job**: id: string, name: string, status: enum, queue: string, group: string, executeTime: datetime, startedAt: datetime, attempts: int, methodName: string, serviceName: string, className: string, data: json, targetType: string, targetId: string, deleted: bool
- **KnowledgeBaseArticle**: id: string, name: string, status: enum, language: enum, type: enum, publishDate: date, expirationDate: date, order: int, body: text, bodyPlain: text, isHtml: bool, assignedUserId: string, teams: json, deleted: bool
  - categories -> KnowledgeBaseCategory (many-to-many)
  - portals -> Portal (many-to-many)
- **KnowledgeBaseCategory**: id: string, name: string, parent: string FK KnowledgeBaseCategory, order: int, deleted: bool
- **LeadCapture**: id: string, name: string, campaignId: string FK Campaign, isActive: bool, subscribeToTargetList: bool, targetListId: string FK TargetList, fieldList: json, duplicateCheck: bool, optInConfirmation: bool, optInConfirmationLifetime: int, createLeadBeforeOptInConfirmation: bool, skipOptInConfirmationIfSubscribed: bool, leadSource: enum, pipelineId: string, apiKey: string, formId: string, formEnabled: bool, formCaptcha: bool, targetTeamId: string FK Team, deleted: bool
  - campaignId -> Campaign (many-to-one)
  - targetListId -> TargetList (many-to-one)
  - targetTeamId -> Team (many-to-one)
  - leadCaptureId -> LeadCaptureLogRecord (one-to-many)
- **LeadCaptureLogRecord**: id: string, leadCaptureId: string FK LeadCapture, targetType: string, targetId: string, data: json, isOptedIn: bool, createdAt: datetime
  - leadCaptureId -> LeadCapture (many-to-one)
- **MassEmail**: id: string, name: string, status: enum, campaignId: string FK Campaign, emailTemplateId: string FK EmailTemplate, fromAddress: string, replyToAddress: string, scheduledAt: datetime, deleted: bool
  - campaignId -> Campaign (many-to-one)
  - emailTemplateId -> EmailTemplate (many-to-one)
  - massEmailId -> EmailQueueItem (one-to-many)
- **Note**: id: string, number: int, type: enum, post: text, data: json, targetType: string, targetId: string, parentType: string, parentId: string, user: string FK User, isInternal: bool, createdAt: datetime, deleted: bool
  - user -> User (many-to-one)
  - related -> Notification (one-to-many)
- **Notification**: id: string, number: int, type: string, data: json, read: bool, emailIsProcessed: bool, user: string FK User, message: text, related: string, relatedParent: string, actionId: string, createdAt: datetime, deleted: bool
  - user -> User (many-to-one)
  - related -> Note (many-to-one)
- **Portal**: id: string, name: string, customId: string, isActive: bool, isDefault: bool, tabList: json, applicationName: string, theme: string, language: string, timeZone: string, defaultCurrency: string, dashboardLayout: json, deleted: bool
  - portalRoles -> PortalRole (many-to-many)
  - users -> User (many-to-many)
  - articles -> KnowledgeBaseArticle (many-to-many)
- **PortalRole**: id: string, name: string, data: json, fieldData: json, deleted: bool
- **PortalUserContext**: userId: string FK User, portalId: string FK Portal, contactId: string FK Contact, accountIds: json
  - userId -> User (many-to-one)
  - portalId -> Portal (many-to-one)
  - contactId -> Contact (many-to-one)
- **Role**: id: string, name: string, assignmentPermission: enum, userPermission: enum, messagePermission: enum, data: json, fieldData: json, deleted: bool
- **ScheduledJob**: id: string, name: string, job: string, status: enum, scheduling: string, lastRun: datetime, isInternal: bool, deleted: bool
  - scheduledJobId -> ScheduledJobLogRecord (one-to-many)
- **ScheduledJobLogRecord**: id: string, scheduledJobId: string FK ScheduledJob, targetType: string, targetId: string, action: string, status: string, createdAt: datetime, deleted: bool
  - scheduledJobId -> ScheduledJob (many-to-one)
- **StreamSubscription**: userId: string FK User, entityType: string, entityId: string, createdAt: datetime
  - userId -> User (many-to-one)
- **Target**: id: string, name: string, emailAddress: string, phoneNumber: string, optOut: bool, deleted: bool
- **TargetList**: id: string, name: string, type: enum, description: text, assignedUserId: string, teams: json, entryCount: int, deleted: bool
  - contacts -> Contact (many-to-many)
  - leads -> Lead (many-to-many)
  - accounts -> Account (many-to-many)
  - targets -> Target (many-to-many)
  - campaigns -> Campaign (many-to-many)
- **Team**: id: string, name: string, workingTimeCalendar: string, deleted: bool
  - roles -> Role (many-to-many)
  - users -> User (many-to-many)
- **User**: id: string, type: enum, userName: string, firstName: string, lastName: string, isActive: bool, isAdmin: bool, isPortalUser: bool, emailAddress: string, defaultTeam: string FK Team, contact: string FK Contact, createdAt: datetime, deleted: bool
  - teams -> Team (many-to-many)
  - roles -> Role (many-to-many)
  - portals -> Portal (many-to-many)
  - portalRoles -> PortalRole (many-to-many)
  - contact -> Contact (many-to-one)
  - userId -> AuthToken (one-to-many)
  - user -> Note (one-to-many)
- **UserSecurityContext**: userId: string FK User, passwordHash: string, passwordVersion: int, auth2FA: bool, auth2FAMethod: string
  - userId -> User (many-to-one)
- **Webhook**: id: string, name: string, event: string, targetEntityType: string, url: string, secretKey: string, isActive: bool, userId: string FK User, deleted: bool
  - userId -> User (many-to-one)
  - webhookId -> WebhookQueueItem (one-to-many)
- **WebhookEventQueueItem**: id: string, event: string, targetType: string, targetId: string, createdAt: datetime, deleted: bool
- **WebhookQueueItem**: id: string, webhookId: string FK Webhook, number: int, status: enum, data: json, processAt: datetime, attempts: int, deleted: bool
  - webhookId -> Webhook (many-to-one)

## Contracts
- Contract `account_contact_api` [http] accounts_contacts -> EspoCRM web client (ATM-R01, ATM-R02, ATM-R03, ATM-R04, ATM-R05)
  - idempotency: record writes are field-validated updates; relation sync keeps primary account and roles consistent
- Contract `lead_conversion_api` [http] leads -> accounts_contacts -> opportunities -> activities (LED-R01, LED-R02, LED-R03, LED-R04, LED-R05, LED-R06)
  - idempotency: conversion creates Account/Contact/Opportunity once; convertedAt guards re-conversion
- Contract `activity_api` [http] activities -> accounts_contacts -> cases -> opportunities (ACT-R01, ACT-R02, ACT-R03, ACT-R04, ACT-R05)
  - idempotency: activity updates are field-level; reminders and parent links are side effects of the save
- Contract `case_api` [http] cases -> accounts_contacts -> activities (CAS-R01, CAS-R02, CAS-R03, CAS-R04, CAS-R05)
  - idempotency: case numbering is sequential; internal cases stay hidden from portal followers
- Contract `opportunity_api` [http] opportunities -> accounts_contacts -> leads (OPP-R01, OPP-R02, OPP-R03, OPP-R04, OPP-R05)
  - idempotency: stage changes recompute probability and weighted amounts deterministically (NF01)
- Contract `email_sync_job` [job] cases -> IMAP mailbox (CAS-R06, CAS-R07, CAS-R08)
  - idempotency: each fetched message creates or links a case once via originalEmail/emailId
  - on_failure: fetch failure leaves messages unread; next cron run retries
- Contract `reminder_job` [job] activities -> SMTP server (ACT-R06, ACT-R07, ACT-R08)
  - idempotency: reminder timestamps mark sent reminders so each fires once
  - on_failure: failed send retries on next run without duplicating the reminder
- Contract `imap_fetch_job` [job] emails -> IMAP mailbox -> cases -> stream_notifications (EML-R06, EML-R07, EML-R08, EML-R09, EML-R14)
  - idempotency: uidValidity plus last-uid bookkeeping per folder prevents re-import of already fetched messages
  - on_failure: IMAP errors are logged per folder and retried on the next cron tick without partial import duplication
- Contract `smtp_dispatch` [job] emails -> SMTP server -> campaigns (EML-R01, EML-R02, EML-R03, CMP-R04, CMP-R05, CMP-R06)
  - idempotency: queue item status transitions Pending->Sending before dispatch prevent double-send on worker retry
  - on_failure: attempt counter increments and items fail permanently after 3 attempts
- Contract `campaign_tracking_entrypoints` [http] campaigns -> EspoCRM web client (CMP-R09, CMP-R10, CMP-R11, CMP-R12, CMP-R13)
  - idempotency: open tracking records once per queue item; clicks log once per click through hashed identifiers
- Contract `acl_resolution` [http] rbac -> portals -> accounts_contacts -> leads -> opportunities -> activities -> cases -> emails -> campaigns -> documents -> knowledge_base -> stream_notifications (RBK-R01, RBK-R02, RBK-R03, RBK-R05, RBK-R06)
  - idempotency: access resolution is a pure function of user, roles, teams and entity ownership
- Contract `portal_isolation` [http] portals -> cases -> knowledge_base -> stream_notifications -> auth_users (PRT-R01, PRT-R02, PRT-R03, PRT-R06, PRT-R08, PRT-R09)
  - idempotency: portal sessions and ACL tables are scoped per portal so cross-portal reuse is impossible
- Contract `stream_fanout` [event] stream_notifications -> accounts_contacts -> cases -> leads -> opportunities -> activities -> emails (NTF-R01, NTF-R04, NTF-R06, NTF-R08, NTF-R09)
  - idempotency: one notification per follower per note; acting user excluded
  - on_failure: notification failure does not roll back the triggering record save
- Contract `import_job` [job] import_export -> jobs (IMP-R02, IMP-R03, IMP-R04, IMP-R05, IMP-R06)
  - idempotency: update modes key on update-by fields; duplicates are detected instead of re-created
  - on_failure: row errors are captured per row without aborting the file
- Contract `cron_scheduler` [job] jobs -> emails -> campaigns -> activities -> knowledge_base -> webhooks -> import_export (JOB-R01, JOB-R03, JOB-R04, JOB-R08)
  - idempotency: scheduling expressions materialize one job per tick; lastRun tracks execution
  - on_failure: failed jobs remain Failed and do not block subsequent ticks
- Contract `webhook_delivery` [queue] webhooks -> External webhook receiver (WBK-R01, WBK-R03, WBK-R04, WBK-R05, WBK-R06, WBK-R07)
  - idempotency: queue items carry attempts and processAt so retries never duplicate a successful delivery
  - on_failure: items retry until max attempts then are marked failed permanently
- Contract `lead_capture_api` [http] lead_capture -> External web forms -> leads -> campaigns (LCP-R01, LCP-R03, LCP-R04, LCP-R06, LCP-R07, LCP-R09)
  - idempotency: duplicate check reuses existing lead or contact; opt-in unique id is single-purpose and time-limited
- Contract `session_auth` [http] auth_users -> rbac -> portals (AUT-R01, AUT-R02, AUT-R03, AUT-R04, AUT-R05, AUT-R07)
  - idempotency: tokens are hashed and versioned; password rotation invalidates all prior tokens deterministically
- Contract `currency_conversion` [http] currency -> opportunities -> leads -> campaigns (CUR-R01, CUR-R02, CUR-R03, CUR-R04)
  - idempotency: conversion is deterministic decimal arithmetic over configured rates
- Contract `document_library` [http] documents -> accounts_contacts -> opportunities -> leads -> emails -> knowledge_base (DOC-R01, DOC-R03, DOC-R05, DOC-R07)
  - idempotency: documents attach files by reference; conversion re-linking is a one-time relation update
- Contract `kb_publication` [job] knowledge_base -> portals (KNB-R01, KNB-R02, KNB-R04, KNB-R08)
  - idempotency: expiration job transitions active articles to Archived exactly once
  - on_failure: job reruns pick up still-expired active articles on the next tick

---
Gate status: OK
