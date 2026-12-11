# Spec (generated; do not edit)

**Self-hosted shared inbox where support teams receive customer email in shared mailboxes, collaborate through replies and notes, and organize work by assignment, status and folders.**  (size M)

**Users:** admin: Administrator who can access and configure every mailbox and manage users; agent: Support user who works conversations in mailboxes explicitly granted to them; customer: External requester whose email creates or replies to conversations; system: Background fetcher, observers and queued jobs that import mail, update counters and send automated mail

**Scope:** mailbox access, delegated mailbox settings, aliases, credentials, archiving and folder provisioning; conversation numbering, status, state, priority, folder selection, assignment, moving, merging, forwarding and deletion; customer messages, agent replies, notes, line-item history, drafts, recipients, previews and reply timestamps; access policies for viewing, updating, deleting and editing conversations and threads; incoming email threading, duplicate suppression, customer switching, bounce handling and auto-reply loop protection

**Out of scope:** user authentication, invitations, profiles, password recovery and role administration; paid or external modules, including the Workflows module; the core repository only reserves commented workflow action-type constants; knowledge base, chat widgets, customer portal, custom fields, saved replies, tags and reporting modules; REST API endpoint contracts beyond model behavior shared by web and API creation paths; frontend rendering, localization, JavaScript interactions and visual design; SMTP server operation, IMAP server administration and deployment infrastructure

## mailboxes (MBX) - Shared mailbox configuration, access membership, delegated settings, credentials, aliases, archiving and folder provisioning.
- **Mailbox**: id, name, email, aliases, aliases_reply, auto_bcc, from_name, from_name_custom, ticket_status, ticket_assignee, before_reply, signature, out_method, out_server, out_username, out_password, out_port, out_encryption, in_server, in_port, in_username, in_password, in_protocol, in_encryption, in_validate_cert, auto_reply_enabled, auto_reply_subject, auto_reply_message, meta, created_at, updated_at
- **MailboxUser**: mailbox_id, user_id, after_send, hide, mute, access
- **Folder**: id, mailbox_id, user_id, type, active_count, total_count
- States Mailbox: active -> archived; archived -> active; invalid persisted states normalize to active
- States Folder: public -> personal | indirect
- `MBX-R01` Only an administrator may create or delete a mailbox.
- `MBX-R02` A mailbox email is required, must be a valid email address of at most 128 characters, must be unique among mailboxes and must not equal any user email.
- `MBX-R03` A mailbox name is required and limited to 40 characters; the custom From name is limited to 128 characters.
- `MBX-R04` Incoming and outgoing password setters encrypt non-empty values before storage, store empty input as an empty value, and readers return an empty string when stored ciphertext cannot be decrypted.
- `MBX-R05` Mailbox state is stored in metadata; only active and archived are valid and any other assigned state is normalized to active.
- `MBX-R06` An administrator has access to every mailbox; a regular user has access only when attached to the mailbox and the mailbox is active.
- `MBX-R07` Users having access are the union of active administrators and active attached mailbox users, deduplicated and sorted for assignment; users marked hidden in the mailbox pivot are excluded from assignable users unless hidden users are explicitly requested.
- `MBX-R08` Public folders created for a mailbox are Unassigned, Drafts, Assigned, Closed, Spam and Deleted; personal folders are Mine and Starred for each attached user and each administrator.
- `MBX-R09` Personal folder provisioning is idempotent: if any folder already exists for a user in the mailbox, no additional personal folders are created for that user by the synchronization routine.
- `MBX-R10` Delegated mailbox management is controlled by the pivot access list: edit allows settings, perm allows permissions, auto allows auto-reply settings, and sig or edit allows the email signature; every delegated capability is denied while the mailbox is archived.
- `MBX-R11` A non-administrator updating settings cannot change the mailbox name or email because those fields are forced back to the stored values before validation.
- `MBX-R12` The From address uses the mailbox email, while the display name is the mailbox name, the replying user's full name, or the custom template according to the from_name mode.
- `MBX-R13` A mailbox is incoming-active only when protocol, server, port, username and password are all configured; it is outgoing-active for PHP mail or sendmail without SMTP server requirements, while other methods require an outgoing server.
- `MBX-R14` Mailbox deletion permanently deletes its conversations and then deletes folders, pivot records and the mailbox itself.
- `MBX-R15` Mailbox aliases are comma-separated addresses returned together with the primary mailbox email; when alias replies are enabled, the alias that received the customer thread is preferred as the auto-reply sender.

**Stories:**
- `MBX-UC01` [P1] Administrator creates a usable shared mailbox (MBX-R01, MBX-R02, MBX-R08)
  - Given valid unique mailbox settings, when the administrator saves the mailbox, then public folders and personal folders for administrators are available
  - Given the mailbox email belongs to a user, when the administrator saves it, then validation rejects the mailbox
- `MBX-UC02` [P1] Regular agent accesses only assigned active mailboxes (MBX-R06, MBX-R07)
  - Given an agent attached to an active mailbox, when mailbox access is checked, then access is granted
  - Given the same mailbox is archived, when access is checked for that agent, then access is denied while an administrator retains access
- `MBX-UC03` [P2] Delegated agent maintains auto-reply settings but not connection credentials (MBX-R10, MBX-R11)
  - Given the agent pivot grants auto, when auto-reply settings are checked, then the agent may update them
  - Given no edit permission in the pivot, when general settings are checked, then the agent may not update them
- `MBX-UC04` [P2] Mailbox credentials survive storage without plaintext persistence (MBX-R04)
  - Given a non-empty incoming password, when the mailbox is saved, then the stored attribute is encrypted and the model reader returns the plaintext
  - Given corrupted ciphertext, when the credential is read, then an empty string is returned
- `MBX-UC05` [P3] Administrator archives and later deletes a mailbox (MBX-R05, MBX-R14)
  - Given an archived mailbox, when a regular member lists accessible mailboxes, then the mailbox is excluded
  - Given the administrator deletes the mailbox, when deletion finishes, then its conversations, folders and pivot membership are removed

## conversations (CON) - Conversation identity, lifecycle, statuses, priorities, folder placement, assignment, moving, merging, forwarding, restoration and permanent deletion.
- **Conversation**: id, number, type, mailbox_id, folder_id, user_id, customer_id, customer_email, subject, preview, status, state, priority, first, threads_count, has_attachments, cc, bcc, source_via, source_type, created_by_user_id, created_by_customer_id, last_reply_at, last_reply_from, user_updated_at, closed_at, closed_by_user_id, read_by_user, imported, channel, channel_id, meta, created_at, updated_at
- **ConversationFolder**: conversation_id, folder_id
- **Priority**: key, name, color
- **Customer**: id, first_name, last_name, status
- States Conversation: draft -> published -> deleted; deleted -> published when restored or when a customer reply arrives; status active | pending | closed | spam independently controls work state
- States Priority: unset or unknown configured level -> effective default priority level
- `CON-R01` Conversation number exposure depends on configuration: with custom numbering enabled the stored number is used, otherwise the conversation id is presented as its number; a pending next_ticket option is consumed once and is used only when it is at least the current maximum plus one and does not already exist, otherwise the number is current maximum plus one.
- `CON-R03` Conversation subjects are truncated to 998 characters on creation and update, and previews are capped at 255 characters.
- `CON-R04` Standard statuses are active, pending, closed and spam with codes 1 through 4; custom statuses of 10 or greater normalize to their first digit for main-status behavior.
- `CON-R05` Changing to an unknown status has no effect; when a user closes a conversation, closed_by_user_id and closed_at are recorded.
- `CON-R06` Primary folder selection is deterministic: draft state selects Drafts, deleted state selects Deleted, spam selects Spam, closed selects Closed, an assigned user selects Assigned, and otherwise the conversation is Unassigned.
- `CON-R07` Drafts and Starred are indirect folders linked through conversation_folder, while the primary folder field holds the lifecycle folder returned by folder selection.
- `CON-R08` Assigning user id -1 means unassigned; assigning a non-null user removes that user from the conversation followers if present, updates user_updated_at and recalculates the primary folder.
- `CON-R09` Every user-initiated status or assignee change creates a published line-item thread with the corresponding action type, using status nochange for assignee-only changes.
- `CON-R10` Priority levels come from configured key:name:color entries whose keys are integers 1 through 255 and whose colors must be six hexadecimal digits; invalid entries are ignored, fallback levels are Low, Normal, High and Urgent, a null or unknown stored priority behaves as the configured default or first configured priority, and changing to an unknown level fails without saving.
- `CON-R12` Moving to another mailbox unassigns the conversation when the current assignee cannot view the destination, removes indirect folder memberships, stores the original mailbox in metadata, changes mailbox_id, recreates equivalent indirect memberships only for users who can access the destination mailbox, and writes assignee-change plus moved-from-mailbox line items storing the previous mailbox id.
- `CON-R14` A conversation cannot merge into itself and drafts cannot participate as source or target; a successful merge moves all source threads, preserves their previous conversation metadata, transfers stars, writes merge line items to both conversations, propagates has_attachments and soft-deletes the source.
- `CON-R15` Deleting to folder sets state deleted, updates the Deleted primary folder, removes the conversation from Drafts and writes a deleted-ticket line item; restoring sets state published, recalculates the folder and writes a restore-ticket line item, while permanent deletion hard-deletes attachments, threads, followers, conversations and indirect folder links in chunks and recalculates affected folder counters.
- `CON-R17` Forwarding copies the conversation into a new email conversation addressed to the forward recipient, prefixes the subject with Fwd:, creates linked forward metadata in both conversations and optionally copies non-embedded attachments from prior replies.
- `CON-R18` A customer change requires the target email to resolve to an existing customer, stores both customer id and email, and writes a customer-changed line item only when the change was performed by a user.
- `CON-R19` Only published conversations appear in normal lifecycle folders; deleted conversations appear in Deleted, drafts use draft visibility rules, and users restricted to assigned work additionally see only conversations assigned to or created by them.

**Stories:**
- `CON-UC01` [P1] Agent assigns and closes a customer conversation (CON-R05, CON-R06, CON-R08, CON-R09)
  - Given an unassigned active conversation, when the agent assigns themselves, then the primary folder becomes Assigned and a line item records the assignee change
  - Given the assigned conversation, when the agent closes it, then closed metadata is recorded and the primary folder becomes Closed
- `CON-UC02` [P1] System derives the correct folder after state and assignment changes (CON-R06, CON-R07)
  - Given a published spam conversation with an assignee, when the folder is recalculated, then Spam takes precedence over Assigned
  - Given a draft conversation, when the folder is recalculated, then it is placed in Drafts
- `CON-UC03` [P1] Agent merges a duplicate into the main conversation (CON-R14)
  - Given two published conversations, when the duplicate is merged into the main conversation, then all duplicate threads belong to the main conversation and the duplicate becomes deleted
  - Given either side is a draft, when merge is attempted, then no threads are moved
- `CON-UC04` [P2] Agent moves a conversation to a mailbox the current assignee cannot access (CON-R12)
  - Given the assignee lacks access to the target mailbox, when the conversation is moved, then it becomes unassigned and the move history is preserved
  - Given a starred user also has access to the target mailbox, when the move completes, then that user's starred indirect membership is recreated
- `CON-UC05` [P2] Agent forwards a conversation with attachments (CON-R17)
  - Given a conversation with prior reply attachments, when the agent forwards it including attachments, then a new Fwd conversation contains a linked copied message thread and copied attachment records
- `CON-UC06` [P3] Administrator permanently deletes old conversations (CON-R15)
  - Given conversations already in Deleted, when permanent deletion runs, then their threads, attachments, followers and folder links are hard-deleted and folder counters are refreshed

## threads (THR) - Creation and maintenance of customer messages, agent replies, notes, drafts, line items, recipients, previews, timestamps and forwarding metadata.
- **Thread**: id, conversation_id, user_id, type, subtype, status, state, action_type, action_data, source_via, source_type, message_id, headers, from, to, cc, bcc, body, body_original, first, has_attachments, customer_id, created_by_user_id, created_by_customer_id, edited_by_user_id, edited_at, opened_at, send_status, imported, meta, created_at, updated_at
- **Attachment**: id, thread_id, file_name, mime_type, embedded, file_dir
- **LineItem**: id, conversation_id, action_type, action_data, status, state
- States Thread: draft -> published; published -> hidden; draft/review traffic states are not counted as normal published communication
- States LineItem: created -> published
- `THR-R01` Core thread types are customer, message, note and lineitem; chat exists as a type but is marked unused in the core model, custom module line-item action types are reserved from 100 through 1000, and workflow action constants exist only as comments with no core workflow line item produced.
- `THR-R02` Customer threads have source_via customer and created_by_customer_id; message and note threads have source_via user and require the creating user id in the extended creation path.
- `THR-R03` Extended thread creation fails when type or body is absent, when a customer thread has no customer, or when a message or note has no creating user.
- `THR-R04` Thread recipient lists are sanitized to plain email arrays, deduplicated and stored as JSON; display-name input can create the corresponding customer before the plain address is stored.
- `THR-R05` The first thread of a conversation is marked first, and the first extended thread also stamps the conversation creator and source according to whether it came from customer or user.
- `THR-R06` Published customer and message threads increment conversation threads_count; notes and line items do not increment that count.
- `THR-R07` Published customer or message threads, phone-conversation notes, and a note that is the only conversation thread update last_reply_at and last_reply_from from the thread time and source.
- `THR-R08` A customer reply without an explicit status makes a non-spam inactive conversation active; an agent reply without an explicit status makes it pending in the extended creation path.
- `THR-R09` A customer thread arriving in a deleted conversation restores the conversation to published before folder recalculation.
- `THR-R10` Non-note web replies copy the conversation CC and BCC onto the thread unless explicit values were supplied; notes do not receive that automatic recipient copying.
- `THR-R11` The latest published customer, message or note body becomes the conversation preview unless the thread is a forward wrapper; hidden, draft, review and line-item bodies do not update the preview.
- `THR-R12` A user-created conversation or reply emits a can-undo event immediately and emits its final created/replied event only after the 15-second undo timeout.
- `THR-R13` For imported threads with a supplied created_at, the timestamp is parsed as UTC and converted to the application timezone; non-imported threads use normal creation time.
- `THR-R14` Attachment input without a file name, or without either base64 data or a file URL, is skipped; base64 data that cannot be decoded is also skipped, while valid attachments set has_attachments on both thread and conversation.
- `THR-R15` Thread bodies are sanitized before rendering: plaintext with line breaks is converted to paragraphs, Outlook conditional markup is unwrapped or stripped, dangerous HTML is purified, and external links can receive target blank.

**Stories:**
- `THR-UC01` [P1] Customer reply reopens active work (THR-R06, THR-R07, THR-R08, THR-R09)
  - Given a pending published conversation, when a customer reply thread is created without explicit status, then the conversation becomes active and last_reply_from is customer
  - Given the conversation was deleted, when the customer reply is saved, then the conversation state becomes published before counters are updated
- `THR-UC02` [P1] Agent sends a reply and undo window is observed (THR-R08, THR-R10, THR-R12)
  - Given an active conversation with CC recipients, when the agent sends a web reply without overriding CC, then the thread copies the conversation CC and the conversation becomes pending
  - Given the reply has just been created, when the undo window has not elapsed, then the final user_replied automation event is not yet emitted
- `THR-UC03` [P1] Agent adds an internal note (THR-R02, THR-R06, THR-R10, THR-R11)
  - Given a valid agent note, when it is published, then it does not increment threads_count or copy conversation CC automatically
  - Given the note is the latest published content thread, when the observer runs, then the conversation preview reflects the note body
- `THR-UC04` [P2] API imports a historical thread with attachments (THR-R03, THR-R13, THR-R14)
  - Given imported thread data with a valid created_at and attachment data, when creation succeeds, then timestamps are converted from UTC and has_attachments is set
  - Given attachment input with neither data nor file_url, when creation runs, then that attachment is skipped without failing the thread
- `THR-UC05` [P2] System writes assignment history without content recipients (THR-R01)
  - Given an assignment or status action, when the conversation change is saved, then a published lineitem records the action type rather than a customer-visible message

## access (ACC) - Role, mailbox membership and per-mailbox permission checks governing mailbox, conversation and thread visibility and mutation.
- **User**: id, role, type, status, first_name, last_name, email, permissions, timezone, created_at, updated_at
- **MailboxUser**: mailbox_id, user_id, after_send, hide, mute, access
- **Conversation**: id, mailbox_id, user_id, created_by_user_id, state, status
- **Thread**: id, conversation_id, type, created_by_user_id, created_by_customer_id
- **AccessDecision**: allowed, reason
- States User: active -> disabled | deleted
- States AccessDecision: unchecked -> allowed | denied
- `ACC-R01` User roles are regular user and administrator; administrators bypass mailbox membership checks and can view or update all conversations and mailboxes.
- `ACC-R02` A regular user can view a mailbox only when attached to it and the mailbox is not archived; archived mailboxes remain visible to administrators.
- `ACC-R03` A regular user can view or update a conversation only when they have access to its mailbox, the mailbox is not archived, and the only-assigned restriction does not exclude the conversation.
- `ACC-R04` The only-assigned restriction applies only to non-administrators holding the dedicated user permission; it denies conversations neither assigned to the user nor created by the user.
- `ACC-R05` Conversation update uses the same authorization decision as conversation view.
- `ACC-R06` A non-administrator can delete a conversation only with the delete-conversations user permission plus mailbox access, non-archived mailbox state and only-assigned visibility; administrators do not need that extra permission.
- `ACC-R07` A user may move conversations when they can view more than one mailbox, or when the installation contains more than one mailbox even if the user cache reports only one.
- `ACC-R08` A user-created message or note can be edited by an administrator, or by its creator when the creator holds edit-conversations permission, still has mailbox access, the mailbox is not archived and only-assigned visibility passes.
- `ACC-R09` A customer-created thread can be edited by an administrator or by a regular user who has mailbox access, a non-archived mailbox and only-assigned visibility; unlike user-created threads, the regular user does not need edit-conversations permission.
- `ACC-R10` A thread can be deleted only by the user who created it, and even then deletion is denied when mailbox access, archive state or only-assigned visibility now fails; administrators cannot delete another user's thread through this policy.
- `ACC-R11` The permissions edit, perm, auto and sig are stored per user per mailbox in pivot access JSON; the separate asg restriction is not a delegated management capability but is derived from the user's global only-assigned permission.
- `ACC-R12` Deleting a user either reassigns each owned conversation to a per-mailbox replacement assignee or unassigns it; unassigned active or pending published conversations are explicitly moved to the Unassigned folder without firing assignment notifications.
- `ACC-R13` When a conversation mailbox or assignee changes, website notification caches for users who may have lost access are cleared, including the previous mailbox membership or previous assignee.

**Stories:**
- `ACC-UC01` [P1] Restricted agent sees only own assigned work (ACC-R03, ACC-R04)
  - Given a restricted agent assigned to a conversation in a member mailbox, when the conversation is viewed, then access is granted
  - Given a conversation assigned to another agent in the same mailbox, when the restricted agent views it and did not create it, then access is denied
- `ACC-UC02` [P1] Agent edits own reply after moving mailboxes (ACC-R08)
  - Given the agent created a message and holds edit-conversations permission, when mailbox access and archive checks pass, then edit is allowed
  - Given the agent lost access to the conversation mailbox, when edit is checked, then edit is denied even though the agent created the message
- `ACC-UC03` [P1] Administrator and regular agent delete conversations under different rules (ACC-R06)
  - Given an administrator without the delete-conversations user permission, when deletion is checked, then it is allowed
  - Given a regular agent without that permission, when deletion is checked, then it is denied even in a member mailbox
- `ACC-UC04` [P2] Archived mailbox disappears from regular users (ACC-R02, ACC-R03)
  - Given a regular member of an archived mailbox, when any conversation in it is viewed, then access is denied
  - Given an administrator, when the same conversation is viewed, then archive state does not by itself deny access
- `ACC-UC05` [P2] User deletion preserves ownership continuity (ACC-R12)
  - Given replacement assignees per mailbox, when a user is deleted, then owned conversations receive the configured replacement for their mailbox
  - Given no replacement for a mailbox, when the user is deleted, then active or pending conversations become unassigned and move to Unassigned
- `ACC-UC06` [P3] Assignment change invalidates stale notification visibility (ACC-R13)
  - Given a conversation assigned from agent A to agent B, when the update is saved, then notification cache for agent A is cleared

## automation (AUT) - Core email-fetching automation, threading and duplicate suppression, customer identity switching, email reply defaults, bounce linkage and auto-reply loop protection.
- **FetchCommand**: days, unseen, debug, identifier, mailboxes
- **SendLog**: id, thread_id, message_id, email, mail_type, status, customer_id, user_id, status_message, created_at
- **AutoReplyJob**: conversation, thread, mailbox, customer
- **Message**: message_id, in_reply_to, references, from, reply_to, to, cc, bcc, subject, body, attachments, headers, date
- **IncomingMessage**: message_id, mailbox_id, seen, imported
- **AutoReply**: conversation_id, customer_id, queued, status
- States IncomingMessage: unseen -> fetched -> marked seen; duplicate -> marked seen without import; processing error -> logged
- States AutoReply: eligible customer-created conversation -> queued -> accepted or send_error; suppressed -> no queued send
- `AUT-R01` The fetch command retrieves unread messages by default for the last three days, with unread/all choice, day window, mailbox subset and debugging controlled by options or configuration; the sender is normally the first valid Reply-To address, falling back to From when Reply-To is absent, malformed or ends in an unknown domain, while an agent reply is authenticated using the actual From header rather than Reply-To.
- `AUT-R03` A message without a usable From is logged as an error, marked seen and not imported.
- `AUT-R04` When Message-ID is absent, an artificial Message-ID is generated from sender and raw body; duplicate Message-IDs already stored on threads are marked seen without importing again, while legitimate new emails or multi-mailbox copies with the same Message-ID receive a mailbox-scoped artificial identifier and duplicate checking is repeated.
- `AUT-R06` Jira Message-IDs are normalized by removing the variable suffix so follow-ups from the same Jira issue thread into one conversation, but only when the normalized identifier is not already present.
- `AUT-R07` Previous-thread detection uses In-Reply-To, References and an embedded FreeScout message marker extracted from the HTML body.
- `AUT-R08` A customer email with no previous thread creates a published email conversation with type email, source email, customer creator, subject, preview, mailbox and customer identity; its first thread is marked first.
- `AUT-R09` If a reply arrives from an email different from the conversation customer, the conversation customer changes only when that sender has not previously participated as customer, alternate customer email, or in From, To, CC or BCC of prior customer or agent message threads; otherwise the original customer is restored after events.
- `AUT-R10` Customer replies update conversation CC from the incoming To and CC while excluding mailbox primary or alias addresses, keep existing BCC unless new BCC values are present, make non-spam inactive conversations active, and undelete deleted conversations.
- `AUT-R11` If saving the first customer thread fails after its new conversation was prepared, the new conversation is permanently deleted before the exception is rethrown.
- `AUT-R12` For an agent reply imported from email, the mailbox default assignee mode is applied in this order of modes: anyone forces unassigned, replying-if-unassigned assigns only when no assignee exists, replying always assigns the sender, and keep-current leaves assignment unchanged.
- `AUT-R13` For an agent reply imported from email, the mailbox default status after replying replaces the current status unless configured as keep-current; status-change hooks receive the changed-on-reply flag and the folder is recalculated.
- `AUT-R14` A delivery-status attachment marks the incoming thread as a bounce before customer-created or customer-replied events fire; when the bounced Message-ID identifies an earlier customer reply or auto-reply thread, the original thread is marked delivery error and linked to the bounce.
- `AUT-R15` Auto-replies are considered only for non-imported conversations in mailboxes with auto-reply enabled, and are suppressed for auto-responder threads, bounce threads, spam conversations, internal mailbox customer addresses, conversations with auto-reply disabled in metadata, or a module filter returning false.
- `AUT-R16` Auto-reply loop protection uses a rolling 180-minute window: at ten or more recent auto-replies to the customer no reply is sent, and at two or more no reply is sent when another conversation from the customer in that window has the same subject.
- `AUT-R17` Queued auto-replies are sent only when the customer has an email, include Auto-Submitted auto-replied plus In-Reply-To and References to the triggering thread when available, use a generated auto-reply Message-ID on the mailbox domain, prefer the receiving alias when alias replies are enabled, log each recipient as accepted or send error, and rethrow unexpected exceptions after activity and send-log recording.

**Stories:**
- `AUT-UC01` [P1] Fetcher creates a conversation from a new customer email (AUT-R01, AUT-R07, AUT-R08, AUT-R10)
  - Given a valid unseen email with no reply references, when fetching runs, then a published email conversation and first customer thread are created in the target mailbox
  - Given the message has no usable sender, when fetching runs, then the error is logged, the message is marked seen and no conversation is created
- `AUT-UC02` [P1] Fetcher suppresses duplicate mail without losing multi-mailbox copies (AUT-R04, AUT-R04)
  - Given a Message-ID already imported for the same mailbox copy, when fetching sees it again, then it is marked seen and skipped
  - Given the same message must be imported into another mailbox, when extra import is required, then a mailbox-scoped artificial Message-ID allows a distinct thread
- `AUT-UC03` [P1] Agent email reply applies mailbox defaults (AUT-R12, AUT-R13)
  - Given default assignee mode replying-if-unassigned and no current assignee, when the agent reply is imported, then the replying agent becomes assignee
  - Given default status keep-current, when the agent reply is imported, then the existing conversation status remains unchanged
- `AUT-UC04` [P1] Auto-reply is sent once for an eligible new customer conversation (AUT-R15, AUT-R17, AUT-R17)
  - Given auto-reply is enabled and no suppression condition applies, when a customer creates a conversation, then an auto-reply job is queued to the customer email
  - Given the queued send succeeds, when the job finishes, then a send log row records the auto-reply recipient as accepted
- `AUT-UC05` [P2] Auto-reply loop protection suppresses repeated replies (AUT-R15, AUT-R16)
  - Given ten auto-replies to the customer in the last 180 minutes, when another eligible conversation arrives, then no auto-reply is queued
  - Given two recent auto-replies and another same-subject conversation from that customer in the window, when a new conversation arrives, then no auto-reply is queued
- `AUT-UC06` [P2] Bounce marks the original outbound thread as failed (AUT-R14)
  - Given a delivery-status attachment references an earlier reply Message-ID, when the bounce is imported, then the new thread is marked bounce and the original thread send status becomes delivery error
- `AUT-UC07` [P3] Reply from a new participant preserves the original customer (AUT-R09)
  - Given the sender already appears in prior thread recipients, when the reply is processed, then the conversation keeps the original customer after events
  - Given the sender has never participated, when the reply is processed, then the conversation customer changes to the sender

## Non-functional
- `NF01` Mailbox incoming and outgoing passwords are encrypted before persistence and decryption failures return an empty credential rather than exposing ciphertext or stopping reads.
- `NF02` Conversation subjects are truncated to 998 characters and generated previews are limited to 255 characters.
- `NF03` HTML thread bodies are purified before display, including special handling for Outlook conditional markup and plaintext-to-HTML conversion.
- `NF04` Auto-reply sending is queued, uses a 120-second job timeout, records per-recipient send status and rethrows unexpected send exceptions after logging them.
- `NF05` Permanent deletion removes attachments, threads, followers, conversation-folder links and conversations in bounded chunks sized by the application IN_LIMIT.
- `NF06` Thread HTML output never copies literal upstream templates into the spec; rules describe only externally visible behavior and invariants.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit f54ca2f on the dist branch; coverage is partial and focused on core mailbox and conversation behavior.
- `A02` Module hooks can alter many behaviors through Eventy filters; the spec describes core behavior when no module overrides those hooks.
- `A03` Configuration options such as custom conversation numbers, priority definitions, use of mail dates and feature flags are instance configuration rather than fixed product behavior.

## Constraints
- **team**: freescout-helpdesk open-source community
- **deadline**: na: community-maintained open-source project without a fixed release deadline
- **budget_monthly**: na: self-hosted PHP application without hosted infrastructure
- **infra_allowed**: ['single PHP host with web server and PHP runtime', 'MySQL or MariaDB database', 'SMTP and IMAP/POP3 mailboxes reachable over the network', 'cron scheduler for schedule:run and optional Laravel queue worker']
- **infra_forbidden**: ['mandatory Redis or external cache requirement', 'mandatory object storage for attachments', 'multi-node or clustered deployment requirement']

## Technical plan
- **web**: Laravel 5.5 PHP application (dist branch) served by Apache or Nginx with PHP, Blade templates and jQuery assets
- **orm**: Eloquent ORM over MySQL/MariaDB with schema migrations and nwidart Laravel modules for extensions
- **jobs**: Laravel queue jobs (database, redis or SQS driver optional) plus cron schedule:run driving mailbox fetching and folder counters
- **mail**: Laravel Mail/Symfony Mailer over SMTP for outbound delivery; IMAP/POP3 polling per mailbox for inbound
- **security**: Laravel encryption for stored mailbox credentials and mews/purifier HTML sanitization before rendering
- `D01` Model conversations, threads and folders as flat Eloquent models with a ConversationFolder pivot and denormalized folder counters
  - because: CON and MBX rules keep folder counts and lifecycle state consistent inside the same relational transactions; NF05 bounds deletion work
  - rejected: event-sourced conversation store or separate counter service
  - accepted_loss: denormalized counters can drift and must be recomputed after bulk changes
  - revisit_when: folder counts prove unreliable under concurrent agent load
- `D02` Fetch inbound mail by polling each mailbox over IMAP/POP3 from a scheduled command instead of webhooks
  - because: AUT rules describe pull-based retrieval with a day window and unseen filter; customer mail servers offer no push channel
  - rejected: webhook or real-time push ingestion
  - accepted_loss: new mail is only imported on the cron interval, adding latency
  - revisit_when: mailbox providers offer authenticated push notifications
- `D03` Encrypt mailbox incoming/outgoing passwords at rest and decrypt lazily on use
  - because: NF01 requires ciphertext never to leak and decryption failures to yield empty credentials
  - rejected: storing credentials plaintext or in an external vault
  - accepted_loss: lost or rotated APP_KEY makes stored mailbox passwords unreadable
  - revisit_when: deployments need centralized secret management beyond APP_KEY
- `D04` Route every outbound path (replies, notes, auto-replies, alerts) through queued jobs that record a SendLog row
  - because: NF04 requires per-recipient send status and a 120-second timeout for auto-replies; THR rules require undo windows before events fire
  - rejected: synchronous SMTP sends inside the request
  - accepted_loss: send failures surface asynchronously and need SendLog inspection
  - revisit_when: SMTP latency makes the queue a bottleneck

## Data model
- **User**: id, role, type, status, first_name, last_name, email, permissions, timezone, created_at, updated_at
  - user_id -> MailboxUser (one-to-many)
- **MailboxUser**: mailbox_id, user_id, after_send, hide, mute, access
  - mailbox_id -> Mailbox (many-to-one)
  - user_id -> User (many-to-one)
- **Mailbox**: id, name, email, aliases, aliases_reply, auto_bcc, from_name, from_name_custom, ticket_status, ticket_assignee, before_reply, signature, out_method, out_server, out_username, out_password, out_port, out_encryption, in_server, in_port, in_username, in_password, in_protocol, in_encryption, in_validate_cert, auto_reply_enabled, auto_reply_subject, auto_reply_message, meta, created_at, updated_at
  - mailbox_id -> Folder (one-to-many)
- **Folder**: id, mailbox_id, user_id, type, active_count, total_count
  - mailbox_id -> Mailbox (many-to-one)
  - user_id -> User (many-to-one)
- **Conversation**: id, number, type, mailbox_id, folder_id, user_id, customer_id, customer_email, subject, preview, status, state, priority, first, threads_count, has_attachments, cc, bcc, source_via, source_type, created_by_user_id, created_by_customer_id, last_reply_at, last_reply_from, user_updated_at, closed_at, closed_by_user_id, read_by_user, imported, channel, channel_id, meta, created_at, updated_at
  - mailbox_id -> Mailbox (many-to-one)
  - folder_id -> Folder (many-to-one)
  - user_id -> User (many-to-one)
  - customer_id -> Customer (many-to-one)
  - conversation_id -> Thread (one-to-many)
  - conversation_id -> LineItem (one-to-many)
- **ConversationFolder**: conversation_id, folder_id
  - conversation_id -> Conversation (many-to-one)
  - folder_id -> Folder (many-to-one)
- **Thread**: id, conversation_id, user_id, type, subtype, status, state, action_type, action_data, source_via, source_type, message_id, headers, from, to, cc, bcc, body, body_original, first, has_attachments, customer_id, created_by_user_id, created_by_customer_id, edited_by_user_id, edited_at, opened_at, send_status, imported, meta, created_at, updated_at
  - conversation_id -> Conversation (many-to-one)
  - user_id -> User (many-to-one)
  - customer_id -> Customer (many-to-one)
  - thread_id -> Attachment (one-to-many)
  - thread_id -> SendLog (one-to-many)
- **Attachment**: id, thread_id, file_name, mime_type, embedded, file_dir
  - thread_id -> Thread (many-to-one)
- **LineItem**: id, conversation_id, action_type, action_data, status, state
  - conversation_id -> Conversation (many-to-one)
- **Customer**: id, first_name, last_name, status
  - customer_id -> Conversation (one-to-many)
- **Priority**: key, name, color
- **AccessDecision**: allowed, reason
- **FetchCommand**: days, unseen, debug, identifier, mailboxes
- **IncomingMessage**: message_id, mailbox_id, seen, imported
  - mailbox_id -> Mailbox (many-to-one)
- **Message**: message_id, in_reply_to, references, from, reply_to, to, cc, bcc, subject, body, attachments, headers, date
- **AutoReply**: conversation_id, customer_id, queued, status
  - conversation_id -> Conversation (many-to-one)
  - customer_id -> Customer (many-to-one)
- **AutoReplyJob**: conversation, thread, mailbox, customer
  - conversation -> Conversation (many-to-one)
  - thread -> Thread (many-to-one)
  - mailbox -> Mailbox (many-to-one)
  - customer -> Customer (many-to-one)
- **SendLog**: id, thread_id, message_id, email, mail_type, status, customer_id, user_id, status_message, created_at
  - thread_id -> Thread (many-to-one)
  - customer_id -> Customer (many-to-one)
  - user_id -> User (many-to-one)

## Contracts
- Contract `conversation_screen` [screen] conversations -> access -> threads (CON-R01, CON-R05, CON-R08, CON-R19, THR-R01, THR-R15)
- Contract `mailbox_admin` [screen] mailboxes -> access -> automation (MBX-R01, MBX-R10, MBX-R11, MBX-R13, MBX-R14, MBX-R15)
- Contract `inbound_mail_fetch` [job] automation -> mailboxes -> conversations -> threads (AUT-R01, AUT-R03, AUT-R04, AUT-R07, AUT-R08, AUT-R09, AUT-R11, AUT-R14)
  - on_failure: fetch errors are logged per mailbox and the message stays unseen for the next run; a failed first-thread save deletes the prepared conversation before retry
- Contract `outbound_send_queue` [queue] threads -> automation -> mailboxes (THR-R12, AUT-R15, AUT-R16, AUT-R17)
  - on_failure: unexpected send exceptions are rethrown after logging; SendLog keeps per-recipient status and failed sends are retried by the queue worker
- Contract `authorization_checks` [http] access -> mailboxes -> conversations -> threads (ACC-R01, ACC-R02, ACC-R03, ACC-R04, ACC-R06, ACC-R08, ACC-R10)

---
Gate status: OK
