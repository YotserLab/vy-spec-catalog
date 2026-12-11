# Spec (generated; do not edit)

**Self-hosted live customer support: embeddable chat widget and multi-channel inbox where agents reply, assign, close and archive conversations.**  (size M)

**Users:** account_admin: Workspace admin who manages users, inboxes, settings and billing plan; agent: Support agent (role user or admin) who views, replies to, assigns and closes conversations; customer: End customer who chats via the widget or reaches support by email, SMS or API; system_worker: Background jobs that update activity, send reminders and archive stale conversations

**Scope:** conversation lifecycle and assignment; customer identity resolution; inbox routing and membership; issue tracking linked to conversations and customers; workspace users and settings

**Out of scope:** user authentication and sessions; Stripe billing and plan administration; email/SMS/Slack provider integrations detail; chat widget frontend; file storage backend; API key management

## conversations (CNV) - Conversation and message lifecycle across channels, with read state, first-reply tracking, assignment, priority and archiving.
- **Conversation**: id, status, priority, source, subject, read, archived_at, first_replied_at, closed_at, last_activity_at, assignee_id, account_id, customer_id, inbox_id, metadata, inserted_at, updated_at
- **Message**: id, body, type, content_type, source, private, subject, sent_at, seen_at, conversation_id, account_id, customer_id, user_id, metadata
- States Conversation: open -> closed -> open
- `CNV-R01` Conversation status is one of open or closed, defaulting to open; priority is priority or not_priority, defaulting to not_priority.
- `CNV-R02` Conversation source is one of chat, slack, email, sms, api or sandbox, defaulting to chat.
- `CNV-R03` status, account_id and customer_id are required on a conversation; inbox_id is optional.
- `CNV-R04` When a conversation's status changes to closed, closed_at and last_activity_at are set to now; when it changes to open, closed_at is cleared.
- `CNV-R05` read defaults to false; an agent reply marks the conversation read, a customer reply marks it unread and reopens a closed conversation, and a bot message marks it unread.
- `CNV-R06` The first agent reply in a conversation (first message carrying a user_id) sets first_replied_at and assigns the conversation to that agent.
- `CNV-R07` find_or_create_by_customer reuses the latest non-archived conversation matching account, customer and filters, or creates one when none exists.
- `CNV-R08` Archiving sets archived_at and archived conversations are excluded from account lists, counts and the customer widget view.
- `CNV-R09` The customer widget returns at most 3 most recent open, non-archived, chat-source conversations for the customer, excluding private messages.
- `CNV-R10` Message type is one of reply, note or bot; message source is one of chat, slack, mattermost, email, sms, api or sandbox.
- `CNV-R11` content_type defaults to text and private defaults to false on a message.
- `CNV-R12` account_id and conversation_id are required on a message; customer_id and user_id are optional depending on the sender.
- `CNV-R13` Every created message enqueues a background job that updates the conversation's last_activity_at.
- `CNV-R14` Conversation lists support filtering by status, priority, read, assignee (empty means unassigned), customer, inbox, source, tag, mention seen state and message body text, ordered by most recent message.
- `CNV-R15` The free-tier archiving worker archives non-priority, non-archived conversations on starter-plan accounts when both the conversation and its latest message are older than 30 days.

**Stories:**
- `CNV-UC01` [P1] Customer starts a chat and an agent replies for the first time (CNV-R03, CNV-R05, CNV-R06)
  - Given a new chat conversation, when it is created, then status is open, read is false and source is chat
  - Given a conversation with no agent messages, when the first agent reply is saved, then first_replied_at is set and the agent becomes assignee
  - Given a closed conversation, when a customer sends a message, then status becomes open and read is false
- `CNV-UC02` [P1] Agent closes, reopens and archives a conversation (CNV-R01, CNV-R04, CNV-R08)
  - Given an open conversation, when status changes to closed, then closed_at and last_activity_at are set to now
  - Given a closed conversation, when status changes to open, then closed_at is cleared
  - Given an archived conversation, when the account list is queried, then it does not appear
- `CNV-UC03` [P1] Widget customer resumes an existing open chat (CNV-R07, CNV-R09)
  - Given an existing non-archived conversation for the customer, when find_or_create_by_customer runs, then the latest one is returned instead of creating a new one
  - Given more than 3 open conversations, when the widget list is fetched, then only the 3 most recent are returned and private messages are hidden
- `CNV-UC04` [P2] Agent triages conversations with priority, assignment and tags (CNV-R01, CNV-R14)
  - Given conversations with mixed priorities, when filtered by priority=priority, then only prioritized ones are returned
  - Given conversations with and without assignees, when filtered by empty assignee_id, then only unassigned ones are returned
- `CNV-UC05` [P2] System keeps conversation activity fresh and forgets stale threads (CNV-R13, CNV-R15)
  - Given a new message, when the background job runs, then the conversation last_activity_at is updated
  - Given a starter-plan account with an old non-priority conversation, when the archiving worker runs, then the conversation is archived
- `CNV-UC06` [P3] Customer message containing a GitHub issue link links the issue (CNV-R10, CNV-R11)
  - Given a non-bot message with a subscribed GitHub issue URL, when post-creation hooks run, then the issue is linked to the customer and a private bot confirmation is posted

## customers (CUS) - Customer identity resolution by email, phone or external id, with browsing metadata and links to issues.
- **Customer**: id, first_seen, last_seen_at, email, name, phone, external_id, profile_photo_url, browser, browser_version, browser_language, os, ip, current_url, host, pathname, screen_height, screen_width, lib, time_zone, metadata, account_id, company_id
- `CUS-R01` first_seen, last_seen_at and account_id are required on a customer; email, name, phone and external_id are optional.
- `CUS-R02` find_or_create_by_email requires a non-nil email and returns an error when it is missing; it finds the customer by account and email or creates one with default params.
- `CUS-R03` create_or_update_by_email updates an existing customer's attributes (including metadata, name and contact fields) or creates a new customer when none exists.
- `CUS-R04` find_or_create_by_external_id requires a non-nil external_id scoped to the account and returns an error when missing; it finds or creates the customer.
- `CUS-R05` find_or_create_by_phone requires a non-nil phone and follows the same find-or-create pattern per account.
- `CUS-R06` create_or_update_by_external_id upserts the customer by account and external_id, merging provided attributes.
- `CUS-R07` Customer metadata sanitization strips literal string values "null" and "undefined" from the email field before persisting.
- `CUS-R08` Browsing context fields (browser, os, ip, current_url, host, pathname, screen size, time_zone, lib) and freeform metadata are stored on the customer record.
- `CUS-R09` A customer can be linked to issues through customer_issues and to tags through customer_tags, both scoped by account_id.
- `CUS-R10` Customer lists filter by account, tag or set of tags, linked issue and free-text fields.
- `CUS-R11` A customer may belong to a company via company_id within the same account.

**Stories:**
- `CUS-UC01` [P1] Widget identifies a returning customer by email (CUS-R01, CUS-R02, CUS-R03)
  - Given no customer with that email in the account, when find_or_create_by_email runs, then a customer is created with default params
  - Given an existing customer, when create_or_update_by_email runs with new attributes, then the existing record is updated
  - Given a nil email, when find_or_create_by_email runs, then it returns an email_required error
- `CUS-UC02` [P1] Integration resolves a customer by external id (CUS-R04, CUS-R06)
  - Given an unknown external_id, when find_or_create_by_external_id runs, then a new customer is created for that account
  - Given a nil external_id, when the call runs, then it returns an external_id_required error
- `CUS-UC03` [P2] Agent reviews a customer's browsing context and linked issues (CUS-R08, CUS-R09, CUS-R10)
  - Given a customer with stored browser and url fields, when the agent views the customer, then the browsing metadata is available
  - Given customers linked to an issue, when the customer list is filtered by that issue, then only linked customers are returned
- `CUS-UC04` [P3] System stores sanitized customer metadata from the widget (CUS-R07, CUS-R08)
  - Given metadata containing the string "null" as email, when it is sanitized, then the email key is removed before saving

## inboxes (INB) - Inbox containers that group conversations per account, with a primary default and per-inbox member roles.
- **Inbox**: id, name, description, slug, is_primary, is_private, account_id, inserted_at, updated_at
- **InboxMember**: id, role, inbox_id, user_id, account_id, inserted_at, updated_at
- `INB-R01` name and account_id are required on an inbox; description, slug, is_primary and is_private are optional.
- `INB-R02` is_primary marks the account's default inbox; get_account_primary_inbox returns the inbox flagged is_primary for the account.
- `INB-R03` is_private distinguishes private inboxes from public ones and is stored as a boolean defaulting to false.
- `INB-R04` Every inbox member requires role, account_id, inbox_id and user_id.
- `INB-R05` Inbox membership links a user to an inbox within the same account and carries a role string.
- `INB-R06` When a conversation is created without inbox_id, the account's primary inbox id is assigned as the default.
- `INB-R07` Inbox listing and counting always filter by account_id.

**Stories:**
- `INB-UC01` [P1] Account routes new conversations to its primary inbox (INB-R01, INB-R02, INB-R06)
  - Given an account with a primary inbox, when a conversation is created without inbox_id, then it is assigned the primary inbox id
  - Given an account with no primary inbox, when get_account_primary_inbox runs, then it returns nil
- `INB-UC02` [P2] Admin manages inbox membership (INB-R04, INB-R05, INB-R07)
  - Given an inbox and a user of the same account, when a member is created with a role, then the membership is stored
  - Given a member record missing any required field, when it is validated, then the changeset is invalid

## issues (ISS) - Trackable issues that link conversations and customers, optionally synced from GitHub issue URLs.
- **Issue**: id, title, body, state, github_issue_url, finished_at, closed_at, metadata, account_id, creator_id, assignee_id
- **ConversationIssue**: id, conversation_id, issue_id, account_id
- **CustomerIssue**: id, customer_id, issue_id, account_id
- States Issue: unstarted -> in_progress -> in_review -> done -> closed
- `ISS-R01` title, state and account_id are required on an issue; body, github_issue_url, finished_at, closed_at and assignee_id are optional.
- `ISS-R02` Issue state is one of unstarted, in_progress, in_review, done or closed.
- `ISS-R03` An issue may be linked to conversations through conversation_issues and to customers through customer_issues, both scoped by account_id.
- `ISS-R04` find_or_create_by_github_url returns an existing issue for the account and URL, or creates one by fetching title, body and state from GitHub.
- `ISS-R05` GitHub issue state strings are mapped onto the internal five-state model when creating an issue from a GitHub URL.
- `ISS-R06` A non-bot message whose body contains GitHub issue links auto-links subscribed-repo issues to the conversation's customer and posts a private bot confirmation message.
- `ISS-R07` Already-linked issues are skipped during automatic GitHub link processing; only newly linked issues trigger the customer notification.
- `ISS-R08` Issue lists filter by account, state, title, github_issue_url, free-text q and linked customer.

**Stories:**
- `ISS-UC01` [P1] Agent tracks a bug reported in a conversation as an issue (ISS-R01, ISS-R02, ISS-R03)
  - Given a conversation and customer, when an issue is created and linked to both, then the links are stored with the account_id
  - Given an issue with an invalid state, when validated, then the changeset is rejected
- `ISS-UC02` [P1] Customer message with a GitHub link auto-links the issue (ISS-R04, ISS-R06, ISS-R07)
  - Given a customer message containing a subscribed GitHub issue URL, when post-creation hooks run, then the issue is created or reused and linked to the customer
  - Given the same message again, when hooks run, then no duplicate link or confirmation is created
  - Given a bot-type message, when hooks run, then no GitHub linking occurs
- `ISS-UC03` [P2] Agent searches and filters the issue list (ISS-R08)
  - Given issues with different states and titles, when filtered by state or q, then only matching issues are returned

## accounts (ACC) - Workspace accounts with users and roles, invitations, widget settings, canned responses and mention tracking.
- **Account**: id, company_name, company_logo_url, time_zone, subscription_plan, settings, working_hours
- **User**: id, email, role, disabled_at, archived_at, email_confirmed_at, account_id
- **UserInvitation**: id, account_id, expires_at
- **WidgetSetting**: id, account_id, title, subtitle, color, greeting, require_email_upfront, is_open_by_default, is_branding_hidden, away_message
- **CannedResponse**: id, name, content, account_id
- **Mention**: id, seen_at, account_id, conversation_id, message_id, user_id
- States UserInvitation: active -> expired
- States Mention: unseen -> seen
- `ACC-R01` company_name is required on an account; subscription_plan defaults to starter.
- `ACC-R02` A user requires account_id and has role user or admin, defaulting to user.
- `ACC-R03` Admin-only user management actions set role to admin; regular users get role user.
- `ACC-R04` A user can be archived or disabled via disabled_at and archived_at timestamps.
- `ACC-R05` A user invitation requires account_id and expires_at; new invitations default to expiring 3 days after creation.
- `ACC-R06` An invitation is expired when the current time is at or after expires_at; expiring sets expires_at to now.
- `ACC-R07` Widget settings require account_id and hold greeting, colors, placeholders, availability texts and behavior flags for the embeddable chat widget.
- `ACC-R08` require_email_upfront, is_open_by_default and is_branding_hidden are boolean widget flags controlling the customer chat experience.
- `ACC-R09` A canned response requires name, content and account_id, and name must be unique per account.
- `ACC-R10` A mention links a user to a conversation or message within an account and tracks seen_at.
- `ACC-R11` mark_mentions_seen sets seen_at on all unseen mentions of a user in a conversation at once.
- `ACC-R12` Conversation reminder settings (enabled flag, hours interval, max reminders) live in account settings; reminders are skipped outside configured working hours in the account time zone.
- `ACC-R13` The reminder worker processes at most 10 forgotten conversations per account per run and a conversation stops receiving reminders after the configured maximum count (default 3).

**Stories:**
- `ACC-UC01` [P1] Admin invites a teammate to the workspace (ACC-R02, ACC-R05, ACC-R06)
  - Given an account, when an invitation is created, then it gets an expires_at 3 days in the future
  - Given an invitation past its expires_at, when expired? is evaluated, then it returns true
- `ACC-UC02` [P1] Agent uses a canned response and mentions a colleague (ACC-R09, ACC-R10, ACC-R11)
  - Given two canned responses with the same name in one account, when the second is saved, then a uniqueness error is returned
  - Given unseen mentions for a user in a conversation, when the user views it, then all their mentions are marked seen
- `ACC-UC03` [P2] Admin configures the chat widget appearance and behavior (ACC-R07, ACC-R08)
  - Given widget settings for an account, when saved, then greeting, colors and behavior flags are stored per account
- `ACC-UC04` [P2] System nudges agents about forgotten conversations during working hours (ACC-R12, ACC-R13)
  - Given reminders enabled and inside working hours, when the worker runs, then forgotten conversations get reminder messages up to the max count
  - Given the current time is outside working hours, when the worker runs, then no reminders are sent

## Non-functional
- `NF01` Every conversation, message, customer, inbox, issue and note is scoped to an account_id and account-scoped queries always filter by it.
- `NF02` Customer-facing widget conversation lists exclude private messages and never expose agent-only notes.
- `NF03` Message-driven conversation updates (last activity, read state, first reply) are applied through changesets that only touch changed fields.
- `NF04` Side effects of new messages run asynchronously via background jobs rather than blocking the request.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 6a6f5ad on master; coverage is partial and limited to the stated focus.
- `A02` Auth (Pow), email/SMS/Slack sync and billing internals are excluded; rules cite only behavior visible in the extracted domains.

## Constraints
- **team**: na: upstream open-source project (MIT), community-maintained
- **deadline**: na: no deadline; self-hosted deployment
- **budget_monthly**: na: single Elixir node plus PostgreSQL and optional Redis; cost is operator infrastructure
- **infra_allowed**: ['Elixir/Phoenix on Erlang/OTP', 'PostgreSQL via Ecto/postgrex', 'Oban background jobs persisted in PostgreSQL', 'Redis for Phoenix.PubSub fan-out', 'SMTP or Mailgun outbound mail via Swoosh']
- **infra_forbidden**: ['Kubernetes orchestration', 'Kafka event streaming', 'microservices decomposition', 'service mesh']

## Technical plan
- **language**: Elixir on Phoenix 1.5 / Ecto
- **database**: PostgreSQL via postgrex
- **realtime**: Phoenix.PubSub with optional Redis adapter
- **background_jobs**: Oban workers persisted in PostgreSQL
- **mail**: Swoosh adapters (SMTP, Mailgun, local)
- **api**: REST documented with phoenix_swagger plus LiveView dashboard
- `D01` Scope every record to account_id and filter all queries by it
  - because: NF01 multi-tenant isolation is enforced in the contexts, not in the database schema
  - rejected: row-level security or per-tenant databases
  - accepted_loss: every query must remember the account filter; a missed scope leaks cross-tenant data
  - revisit_when: upstream adds database-level tenant isolation
- `D02` Run side effects (activity updates, reminders, archiving) as Oban background jobs
  - because: NF04 keeps message creation fast; Oban persists jobs in PostgreSQL so no extra broker is needed (constraints.infra_allowed)
  - rejected: synchronous in-request side effects or a separate broker such as RabbitMQ
  - accepted_loss: job latency delays last_activity_at and reminder delivery
  - revisit_when: Oban throughput becomes a bottleneck
- `D03` Resolve customer identity by email, phone or external_id scoped per account
  - because: the widget, email and API channels must converge on one customer record (constraints.infra_allowed)
  - rejected: one global customer table keyed only by email
  - accepted_loss: the same person across accounts stays as separate records
  - revisit_when: upstream adds cross-account identity

## Data model
- **Account**: id, company_name, company_logo_url, time_zone, subscription_plan, settings, working_hours
  - account_id -> User (one-to-many)
  - account_id -> Conversation (one-to-many)
  - account_id -> Inbox (one-to-many)
- **User**: id, email, role, disabled_at, archived_at, email_confirmed_at, account_id
  - account_id -> Account (many-to-one)
- **UserInvitation**: id, account_id, expires_at
  - account_id -> Account (many-to-one)
- **WidgetSetting**: id, account_id, title, subtitle, color, greeting, require_email_upfront, is_open_by_default, is_branding_hidden, away_message
  - account_id -> Account (one-to-one)
- **CannedResponse**: id, name, content, account_id
  - account_id -> Account (many-to-one)
- **Mention**: id, seen_at, account_id, conversation_id, message_id, user_id
  - account_id -> Account (many-to-one)
  - conversation_id -> Conversation (many-to-one)
  - message_id -> Message (many-to-one)
  - user_id -> User (many-to-one)
- **Conversation**: id, status, priority, source, subject, read, archived_at, first_replied_at, closed_at, last_activity_at, assignee_id, account_id, customer_id, inbox_id, metadata, inserted_at, updated_at
  - account_id -> Account (many-to-one)
  - customer_id -> Customer (many-to-one)
  - inbox_id -> Inbox (many-to-one)
  - assignee_id -> User (many-to-one)
- **Message**: id, body, type, content_type, source, private, subject, sent_at, seen_at, conversation_id, account_id, customer_id, user_id, metadata
  - account_id -> Account (many-to-one)
  - conversation_id -> Conversation (many-to-one)
  - customer_id -> Customer (many-to-one)
  - user_id -> User (many-to-one)
- **Customer**: id, first_seen, last_seen_at, email, name, phone, external_id, profile_photo_url, browser, browser_version, browser_language, os, ip, current_url, host, pathname, screen_height, screen_width, lib, time_zone, metadata, account_id, company_id
  - account_id -> Account (many-to-one)
- **Inbox**: id, name, description, slug, is_primary, is_private, account_id, inserted_at, updated_at
  - account_id -> Account (many-to-one)
- **InboxMember**: id, role, inbox_id, user_id, account_id, inserted_at, updated_at
  - account_id -> Account (many-to-one)
  - inbox_id -> Inbox (many-to-one)
  - user_id -> User (many-to-one)
- **Issue**: id, title, body, state, github_issue_url, finished_at, closed_at, metadata, account_id, creator_id, assignee_id
  - account_id -> Account (many-to-one)
  - creator_id -> User (many-to-one)
  - assignee_id -> User (many-to-one)
- **ConversationIssue**: id, conversation_id, issue_id, account_id
  - account_id -> Account (many-to-one)
  - conversation_id -> Conversation (many-to-one)
  - issue_id -> Issue (many-to-one)
- **CustomerIssue**: id, customer_id, issue_id, account_id
  - account_id -> Account (many-to-one)
  - customer_id -> Customer (many-to-one)
  - issue_id -> Issue (many-to-one)

## Contracts
- Contract `widget-conversation-api` [http] customers -> chat widget (CNV-R07, CNV-R09, CUS-R02, CUS-R04, CUS-R05)
  - idempotency: find_or_create_by_* converges repeated widget calls to one customer and conversation
- Contract `message-activity-job` [job] conversations -> conversations -> customers (CNV-R05, CNV-R13)
  - idempotency: job rewrites last_activity_at and read state from the message; replays converge
  - on_failure: Oban retries with backoff; the message itself is already persisted
- Contract `account-worker-jobs` [job] accounts -> conversations (ACC-R12, ACC-R13, CNV-R15)
  - idempotency: reminder and archiving workers are capped per run; sent reminders and archived flags prevent duplicates
  - on_failure: a failed run is retried by Oban; already-sent reminders are not duplicated
- Contract `github-issue-sync` [http] issues -> GitHub API (ISS-R04, ISS-R05, ISS-R06, ISS-R07)
  - idempotency: find_or_create_by_github_url returns the existing issue for the same URL

---
Gate status: OK
