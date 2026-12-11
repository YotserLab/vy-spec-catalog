# Spec (generated; do not edit)

**Customer support platform where account teams connect omnichannel inboxes, assign and resolve conversations, enforce SLAs and delegate work to bots.**  (size M)

**Users:** administrator: Account administrator who configures inboxes, bots, SLA policies and team access; agent: Support agent who views assigned or accessible inboxes and replies to conversations; contact: End customer who sends and receives channel messages; agent_bot: Webhook bot that can be attached to inboxes or assigned to conversations; scheduler_job: Background scheduler that evaluates SLAs, auto assignment and webhook delivery

**Scope:** inbox channel configuration, business hours, greeting, email collection and auto assignment; conversation lifecycle, assignment, waiting time, first response and channel reply windows; SLA policy assignment, due dates, misses, hits and premium-feature gating; webhook agent bot attachment, event delivery, retries and failure handoff

**Out of scope:** user authentication, invitations, SSO and account signup; contact management, CRM custom attributes and segmentation outside conversations; channel-specific OAuth setup, template synchronization and provider onboarding; help-center portals, campaigns, CSAT surveys and voice calling; Chatwoot Cloud billing, subscriptions and plan administration

## inboxes (INB) - Omnichannel inbox configuration, business hours, automatic template messages and assignment eligibility.
- **Inbox**: id, account_id, channel_id, channel_type, name, enable_auto_assignment, greeting_enabled, greeting_message, working_hours_enabled, out_of_office_message, timezone, enable_email_collect, allow_messages_after_resolved, lock_to_single_conversation, created_at, updated_at
- **WorkingHour**: id, inbox_id, day_of_week, closed_all_day, open_all_day, open_hour, open_minutes, close_hour, close_minutes
- **InboxMember**: id, inbox_id, user_id, created_at, updated_at
- States Inbox: configured -> active -> reauthorization_required | destroyed
- States WorkingHour: closed_all_day -> open_hours | open_all_day
- `INB-R01` Inbox name and account_id are required, and timezone must be one of the TZInfo timezone identifiers.
- `INB-R02` Greeting and out-of-office messages may each be at most 10000 characters.
- `INB-R03` A new inbox defaults to auto assignment enabled, greeting disabled, working hours disabled, email collection enabled, allow_messages_after_resolved true, lock_to_single_conversation false and timezone UTC.
- `INB-R04` Creating an inbox also creates default working hours with Monday through Friday open 09:00-17:00 and Saturday and Sunday closed all day.
- `INB-R05` Assignable agents are the inbox members plus all administrators of the inbox account, deduplicated.
- `INB-R06` Only account administrators may create, update, destroy or attach an agent bot to an inbox.
- `INB-R07` When allow_messages_after_resolved is false, the widget message endpoint rejects a new message to a resolved conversation with status 403 even though the UI hides the reply box.
- `INB-R08` An out-of-office template is sent only for an incoming non-campaign non-tweet message when the inbox is outside working hours, has a message configured, no template was sent today, and no non-private outgoing message exists in the last 5 minutes.
- `INB-R09` A greeting template is sent only for the contact's first incoming message when there are no outgoing or template messages, greeting is enabled and the greeting text is present.
- `INB-R10` Email collection runs only for incoming web-widget conversations whose contact has no email and no previous input_email message; a row lock prevents duplicate template pairs.
- `INB-R11` Automatic template hooks are skipped for auto-reply emails and voice-call messages.
- `INB-R12` Legacy auto assignment considers only online account users who accept conversations and are allowed inbox members, or team members when the conversation has a team.
- `INB-R13` Legacy auto assignment runs when a conversation opens without a valid human assignee, and it is skipped while an agent-bot assignee exists.
- `INB-R14` Inbox display names used in email are sanitized by stripping control characters, leading/trailing punctuation and characters forbidden or spam-sensitive in mailbox display names.

**Stories:**
- `INB-UC01` [P1] Administrator configures a web widget inbox with business hours (INB-R01, INB-R03, INB-R04, INB-R06)
  - Given a valid inbox name and timezone, when the administrator creates the inbox, then default weekday working hours are created
  - Given an invalid timezone, when the administrator saves the inbox, then validation fails
- `INB-UC02` [P1] Contact messages a resolved conversation that forbids replies (INB-R07)
  - Given a resolved conversation in an inbox with allow_messages_after_resolved false, when the contact posts a message, then the response is 403
- `INB-UC03` [P1] Contact receives greeting, out-of-office and email collection templates at the right time (INB-R08, INB-R09, INB-R10, INB-R11)
  - Given the first incoming widget message and no contact email, when hooks run, then greeting and email collection templates are created at most once
  - Given an agent replied 2 minutes ago, when the inbox is outside hours, then no out-of-office template interrupts the conversation
- `INB-UC04` [P1] Open conversation is automatically assigned to an online inbox member (INB-R05, INB-R12, INB-R13)
  - Given two online members accepting conversations, when a conversation opens unassigned, then round robin chooses one allowed member
  - Given an active bot assignee, when the conversation changes, then legacy auto assignment does not replace it
- `INB-UC05` [P2] Administrator updates sender display name for email compatibility (INB-R14)
  - Given a name containing control characters and forbidden punctuation, when it is used as a display name, then those characters are removed or normalized

## conversations (CNV) - Conversation lifecycle, assignment, waiting time, first response tracking and channel-specific reply windows.
- **Conversation**: id, uuid, display_id, account_id, inbox_id, contact_id, contact_inbox_id, status, priority, assignee_id, assignee_agent_bot_id, ai_assignee_type, team_id, first_reply_created_at, waiting_since, snoozed_until, last_activity_at, last_message_at, status_changed_at, created_at, updated_at
- **Message**: id, account_id, inbox_id, conversation_id, message_type, content_type, content, processed_message_content, private, sender_type, sender_id, created_at, updated_at
- States Conversation: open -> resolved -> open; pending -> open | resolved; snoozed -> open | resolved
- States Message: incoming -> recorded; outgoing -> recorded | failed
- `CNV-R01` Conversation status is one of open, resolved, pending or snoozed; priority is one of low, medium, high or urgent.
- `CNV-R02` account_id, inbox_id and contact_id are required; uuid is globally unique and display_id is generated by a per-account database sequence.
- `CNV-R03` A conversation created for a blocked contact is immediately marked resolved.
- `CNV-R04` A conversation created in an inbox with an active bot starts pending, and an active agent-bot inbox assigns that bot when no human assignee is set.
- `CNV-R05` Assigning a human clears the AI assignee; assigning an agent bot clears the human assignee and forces status pending.
- `CNV-R06` Bot handoff is allowed only while the conversation is pending; it clears the AI assignee, opens the conversation and sets waiting_since when blank.
- `CNV-R07` Assigning a human over a bot-driven pending conversation also opens it and sets waiting_since when blank.
- `CNV-R08` snoozed_until is cleared on every save unless the conversation status is snoozed.
- `CNV-R09` status_changed_at is set when the conversation is created and whenever status changes.
- `CNV-R10` waiting_since starts at conversation creation, is set by an incoming customer message while blank, and is cleared by a non-private human or bot response.
- `CNV-R11` first_reply_created_at is set only once, by the first non-private non-forwarded outgoing human response that is not automation or campaign generated; it also clears waiting_since.
- `CNV-R12` Toggling an open conversation resolves it, while toggling a resolved, pending or snoozed conversation opens it.
- `CNV-R13` A message save is rejected when the conversation already has at least the configured per-minute message limit, whose default is 200 messages in one minute.
- `CNV-R14` processed_message_content is truncated to at most 150000 characters before saving.
- `CNV-R15` Channel reply windows are 24 hours for WhatsApp and Twilio WhatsApp, 48 hours for TikTok, 24 hours or 7 days for Facebook/Instagram depending on the human-agent setting, and the configured number of hours for API channels.

**Stories:**
- `CNV-UC01` [P1] Contact starts a conversation and an agent sends the first reply (CNV-R02, CNV-R10, CNV-R11)
  - Given a new conversation, when it is created, then waiting_since equals its creation time
  - Given the first human outgoing reply, when it is saved, then first_reply_created_at is set and waiting_since is cleared
- `CNV-UC02` [P1] Agent bot handles a conversation and hands it off to a human (CNV-R04, CNV-R05, CNV-R06, CNV-R07)
  - Given an active inbox bot, when the conversation is created, then status is pending and the bot is the AI assignee
  - Given a pending bot conversation, when handoff runs, then the bot is cleared and status becomes open
  - Given an open conversation, when handoff is attempted, then it returns false
- `CNV-UC03` [P1] Agent resolves and later reopens a conversation (CNV-R08, CNV-R09, CNV-R12)
  - Given an open conversation, when the agent toggles status, then it becomes resolved and status_changed_at is updated
  - Given a snoozed conversation, when the agent toggles status, then it becomes open and snoozed_until is cleared
- `CNV-UC04` [P1] Agent replies inside a provider messaging window (CNV-R15)
  - Given a WhatsApp incoming message 23 hours ago, when can_reply is evaluated, then replying is allowed
  - Given a WhatsApp incoming message 25 hours ago, when can_reply is evaluated, then replying is denied
- `CNV-UC05` [P2] System protects a conversation from message loops (CNV-R13)
  - Given 200 messages in the last minute, when another message is saved, then validation rejects it as too many messages
- `CNV-UC06` [P2] Very long message content is stored in bounded processed form (CNV-R14)
  - Given content longer than 150000 characters, when the message is saved, then processed_message_content is truncated

## slas (SLA) - SLA policy assignment, threshold deadlines, breach events, final hit or missed status and feature gating.
- **SlaPolicy**: id, account_id, name, description, first_response_time_threshold, next_response_time_threshold, resolution_time_threshold, only_during_business_hours, created_at, updated_at
- **AppliedSla**: id, account_id, conversation_id, sla_policy_id, sla_status, completed_at, created_at, updated_at
- **SlaEvent**: id, applied_sla_id, conversation_id, account_id, sla_policy_id, inbox_id, event_type, meta, created_at, updated_at
- States AppliedSla: active -> active_with_misses -> missed; active -> hit
- `SLA-R01` An SLA policy belongs to an account and requires a name; first-response, next-response and resolution thresholds are interpreted as seconds.
- `SLA-R02` A conversation cannot remove an SLA policy after one is assigned, cannot replace it with a different policy, and cannot receive one when its contact is blocked.
- `SLA-R03` A conversation cannot receive an SLA policy owned by a different account.
- `SLA-R04` Saving the first SLA policy assignment creates the applied SLA inside the same database transaction.
- `SLA-R05` Applied SLA uniqueness is enforced per account, SLA policy and conversation, and its initial status defaults to active.
- `SLA-R06` Applied SLA status is one of active, hit, missed or active_with_misses; reports treat both missed and active_with_misses as misses.
- `SLA-R07` Only accounts with the sla feature enabled are scheduled, and both the account-level and individual processing jobs re-check that feature before evaluation.
- `SLA-R08` First-response and resolution deadlines start at conversation creation; next-response deadline starts at the current waiting_since and is absent while waiting_since is blank.
- `SLA-R09` When only_during_business_hours is true, deadline calculation consumes only open hours in the inbox timezone; otherwise it adds the threshold seconds directly.
- `SLA-R10` Business-hours calculation skips closed days, moves time before opening to opening time, moves time after closing to the next open day, and falls back to elapsed seconds when working hours are disabled or all days are closed.
- `SLA-R11` A first-response miss is recorded when the due time has passed and the first reply is missing or later than the due time; next-response is evaluated only after a first reply exists and waiting_since is present.
- `SLA-R12` Resolution-time evaluation is skipped once the conversation is resolved; an unresolved conversation past its resolution deadline records an rt miss.
- `SLA-R13` A duplicate miss is suppressed when an SLA event with the same event type and metadata already exists; the first new miss moves the applied SLA to active_with_misses.
- `SLA-R14` When a conversation resolves, an active applied SLA becomes hit and an applied SLA with any prior miss becomes missed.
- `SLA-R15` The breached-conversation index returns 25 results per page and the hit-rate metric is 100% when there are no missed applied SLAs.

**Stories:**
- `SLA-UC01` [P1] Administrator assigns an SLA policy to an eligible conversation (SLA-R02, SLA-R03, SLA-R04, SLA-R05)
  - Given a conversation without a policy, when a same-account policy is assigned, then an active applied SLA is created transactionally
  - Given a conversation already assigned a policy, when another policy is assigned, then validation rejects the change
- `SLA-UC02` [P1] Scheduler evaluates first-response and resolution deadlines (SLA-R07, SLA-R08, SLA-R11, SLA-R12, SLA-R13)
  - Given an active applied SLA past its first-response due time without a reply, when evaluation runs, then one frt miss event exists
  - Given the same overdue condition evaluated twice, when no reply occurred, then no duplicate frt event is created
  - Given a resolved conversation, when evaluation runs, then resolution-time lateness is not evaluated
- `SLA-UC03` [P1] SLA finalizes when the conversation is resolved (SLA-R06, SLA-R14)
  - Given an active applied SLA, when the conversation resolves, then its final status is hit
  - Given an applied SLA with a prior miss, when the conversation resolves, then its final status is missed
- `SLA-UC04` [P2] Policy measures time only during business hours (SLA-R09, SLA-R10)
  - Given a 2-hour threshold started 30 minutes before closing, when business-hours calculation runs, then the deadline finishes 90 minutes after the next open day starts
  - Given working hours disabled, when calculation runs, then the deadline is start time plus the raw threshold
- `SLA-UC05` [P2] Administrator reviews breached conversations (SLA-R06, SLA-R15)
  - Given 26 missed applied SLAs, when the administrator opens page 1, then 25 results are returned
  - Given no misses, when metrics are calculated, then hit rate is 100%
- `SLA-UC06` [P2] Downgraded account stops SLA processing (SLA-R07)
  - Given an account without the sla feature and queued jobs, when jobs run, then evaluation is skipped

## bots (BOT) - Webhook agent bot registration, inbox attachment, event delivery, retries and failure handoff.
- **AgentBot**: id, account_id, name, description, bot_type, outgoing_url, secret, bot_config, created_at, updated_at
- **AgentBotInbox**: id, account_id, agent_bot_id, inbox_id, status, created_at, updated_at
- **WebhookDelivery**: url, payload, event, delivery_id, timestamp, signature
- States AgentBotInbox: active -> inactive -> active
- States WebhookDelivery: queued -> delivered | retrying -> delivered | failed
- `BOT-R01` AgentBot bot_type currently supports only webhook, and account_id is optional; a bot without an account is a system bot.
- `BOT-R02` A conversation can assign only a bot whose account_id is null or matches the conversation account.
- `BOT-R03` AgentBot outgoing_url may be at most 2048 characters, and no webhook job is queued while outgoing_url is blank.
- `BOT-R04` An AgentBotInbox link requires inbox and bot, copies account_id from its inbox, and has status active or inactive with active as default.
- `BOT-R05` Activating an agent-bot inbox link is rejected when a conflicting active bot provider already exists on the inbox, including Dialogflow; Dialogflow activation is likewise rejected when an agent bot is active.
- `BOT-R06` Conversation opened, resolved, status-changed and updated events are sent to the active inbox bot and to the assigned AgentBot, deduplicated when both are the same bot.
- `BOT-R07` Message-created and message-updated events are sent only when the message is webhook-sendable; webwidget_triggered sends contact-inbox data plus event_info.
- `BOT-R08` Bot webhook delivery posts JSON with Accept and Content-Type application/json; when delivery_id exists it is sent as X-Chatwoot-Delivery.
- `BOT-R09` When a bot secret exists, delivery sends X-Chatwoot-Timestamp and X-Chatwoot-Signature as sha256=HMAC-SHA256(secret, timestamp.body).
- `BOT-R10` Webhook open and read timeouts use the configured positive WEBHOOK_TIMEOUT value or 5 seconds by default.
- `BOT-R11` Agent-bot webhooks retry only HTTP 429 and HTTP 500 failures, using the high queue with 3 attempts and a 3-second wait between retries.
- `BOT-R12` After final webhook failure for a message-created or message-updated payload, a pending conversation is opened unless the account keeps pending on bot failure, and an error activity message is queued.
- `BOT-R13` Only account administrators may create, update, destroy or reset credentials of agent bots; agents may list and view them.

**Stories:**
- `BOT-UC01` [P1] Administrator attaches a webhook bot to an inbox (BOT-R02, BOT-R04, BOT-R05, BOT-R13)
  - Given an account-owned bot and no conflicting provider, when the administrator activates the link, then account_id is copied from the inbox
  - Given an active Dialogflow hook, when an agent-bot link is activated, then validation rejects it
- `BOT-UC02` [P1] Bot receives a signed message-created webhook (BOT-R06, BOT-R07, BOT-R08, BOT-R09)
  - Given a webhook-sendable incoming message, when it is created, then the active inbox bot receives a message_created JSON payload
  - Given a configured secret, when delivery is sent, then the signature header is the HMAC of timestamp dot body
- `BOT-UC03` [P1] Bot endpoint failure is retried and then handed off (BOT-R10, BOT-R11, BOT-R12)
  - Given the bot endpoint returns 429, when delivery runs, then the job is retried up to 3 attempts with 3-second waits
  - Given final failure on a pending bot conversation, when retries are exhausted, then the conversation opens and an error activity is queued unless keep-pending is enabled
  - Given the endpoint returns 404, when delivery runs, then no retry is scheduled
- `BOT-UC04` [P2] Bot without an outgoing URL is inert (BOT-R03)
  - Given a bot with blank outgoing_url, when a conversation event occurs, then no webhook job is queued
- `BOT-UC05` [P2] System bot is shared across accounts (BOT-R01, BOT-R02)
  - Given a bot with null account_id, when a conversation in any account assigns bots, then that bot is accessible

## Non-functional
- `NF01` Every inbox, conversation, SLA policy and applied SLA is scoped to an account; conversation display_id is unique per account and uuid is globally unique.
- `NF02` SLA processing re-checks the account sla feature in the scheduler, account job and individual applied-SLA job before doing work.
- `NF03` Assignment and bot-handoff writes use row locks or transactions so status, assignee and notification-visible changes commit together.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit ca93631 on develop; coverage is partial and limited to the stated focus.
- `A02` SLA behavior is extracted from the enterprise tree because that is where upstream implements it; licensing and cloud packaging are out of scope.

## Constraints
- **team**: chatwoot/chatwoot open-source community; commercial Chatwoot Cloud is a separate offering
- **deadline**: na: catalog extraction of an existing open-source project, no delivery deadline
- **budget_monthly**: na: self-hosted open-source product, no subscription budget
- **infra_allowed**: ['Ruby 3.x runtime', 'PostgreSQL database', 'Redis for cache and Sidekiq jobs', 'single-host or Docker Compose deployment']
- **infra_forbidden**: ['proprietary service required for core inbox features']

## Technical plan
- **backend**: Ruby on Rails 8.0 monolith (app/) with MVC controllers and service objects
- **datastore**: PostgreSQL via pg and pg_search
- **queue**: Redis with Sidekiq ~> 7.3 and sidekiq-cron for scheduled jobs
- **realtime**: ActionCable websockets for dashboard updates
- **frontend**: Vue 3.5 single-page dashboard built with Vite 6
- **api**: REST JSON APIs under /api plus inbound channel webhooks
- `D01` Ship inboxes, conversations, SLAs and bots as one Rails monolith
  - because: Upstream is a single Rails 8 app; docker-compose runs one app plus Postgres and Redis services
  - rejected: Splitting support domains into independently deployed services
  - accepted_loss: All domains share one deployable and one release cadence
  - revisit_when: Upstream extracts a domain into a separate service
- `D02` Run SLA evaluation, auto-assignment and webhook delivery as Sidekiq jobs
  - because: Upstream Gemfile pins sidekiq ~> 7.3 with sidekiq-cron; NF02 re-checks the sla feature inside scheduler, account and per-SLA jobs
  - rejected: Evaluating SLAs synchronously inside web requests
  - accepted_loss: SLA timing depends on worker throughput and scheduling latency
  - revisit_when: Upstream replaces Sidekiq or moves SLA evaluation inline
- `D03` Scope all support data to an account with per-account display_id and global uuid
  - because: NF01: every inbox, conversation, SLA policy and applied SLA carries account_id; display_id is unique per account and uuid globally
  - rejected: A separate database per account or workspace
  - accepted_loss: Every table carries an account_id column and scoped queries
  - revisit_when: Upstream introduces per-account schemas or sharding
- `D04` Serve the dashboard as a Vue 3 SPA over Rails JSON APIs
  - because: Upstream package.json pins vue ^3.5 and vite 6 with separate app/javascript entrypoints
  - rejected: Server-rendered Rails views for the agent dashboard
  - accepted_loss: Frontend and API versions must be released together
  - revisit_when: Upstream replaces the Vue dashboard or adopts a different frontend stack

## Data model
- **AgentBot**: id, account_id, name, description, bot_type, outgoing_url, secret, bot_config, created_at, updated_at
- **AgentBotInbox**: id, account_id, agent_bot_id, inbox_id, status, created_at, updated_at
  - agent_bot_id -> AgentBot (many-to-one)
  - inbox_id -> Inbox (many-to-one)
- **WebhookDelivery**: url, payload, event, delivery_id, timestamp, signature
- **Conversation**: id, uuid, display_id, account_id, inbox_id, contact_id, contact_inbox_id, status, priority, assignee_id, assignee_agent_bot_id, ai_assignee_type, team_id, first_reply_created_at, waiting_since, snoozed_until, last_activity_at, last_message_at, status_changed_at, created_at, updated_at
  - inbox_id -> Inbox (many-to-one)
  - assignee_agent_bot_id -> AgentBot (many-to-one)
- **Message**: id, account_id, inbox_id, conversation_id, message_type, content_type, content, processed_message_content, private, sender_type, sender_id, created_at, updated_at
  - conversation_id -> Conversation (many-to-one)
  - inbox_id -> Inbox (many-to-one)
- **Inbox**: id, account_id, channel_id, channel_type, name, enable_auto_assignment, greeting_enabled, greeting_message, working_hours_enabled, out_of_office_message, timezone, enable_email_collect, allow_messages_after_resolved, lock_to_single_conversation, created_at, updated_at
- **WorkingHour**: id, inbox_id, day_of_week, closed_all_day, open_all_day, open_hour, open_minutes, close_hour, close_minutes
  - inbox_id -> Inbox (many-to-one)
- **InboxMember**: id, inbox_id, user_id, created_at, updated_at
  - inbox_id -> Inbox (many-to-one)
- **SlaPolicy**: id, account_id, name, description, first_response_time_threshold, next_response_time_threshold, resolution_time_threshold, only_during_business_hours, created_at, updated_at
- **AppliedSla**: id, account_id, conversation_id, sla_policy_id, sla_status, completed_at, created_at, updated_at
  - conversation_id -> Conversation (many-to-one)
  - sla_policy_id -> SlaPolicy (many-to-one)
- **SlaEvent**: id, applied_sla_id, conversation_id, account_id, sla_policy_id, inbox_id, event_type, meta, created_at, updated_at
  - applied_sla_id -> AppliedSla (many-to-one)
  - conversation_id -> Conversation (many-to-one)
  - sla_policy_id -> SlaPolicy (many-to-one)
  - inbox_id -> Inbox (many-to-one)

## Contracts
- Contract `channel-inbound-webhook` [http] channel providers -> inboxes (INB-R01, INB-R02, INB-R03, INB-R04, INB-R05)
  - idempotency: Provider retries are deduplicated by channel message identifiers before creating conversations
- Contract `conversation-event-dispatch` [event] conversations -> bots -> agent bot webhook endpoints -> dashboard websocket clients (CNV-R01, CNV-R02, CNV-R03, BOT-R05, BOT-R06)
  - idempotency: Each event carries a delivery id so consumers and retries are idempotent
  - on_failure: Failed deliveries are retried with backoff, then handed off to an agent per bot rules
- Contract `webhook-delivery-job` [job] bots -> agent bot webhook endpoints (BOT-R07, BOT-R08, BOT-R09, BOT-R10)
  - idempotency: delivery_id plus HMAC signature let the receiver detect duplicates
  - on_failure: Sidekiq retries with backoff; after max attempts the conversation is reassigned to a human agent
- Contract `sla-evaluation-job` [job] slas -> conversations (SLA-R01, SLA-R02, SLA-R03, SLA-R04, SLA-R05)
  - idempotency: AppliedSla rows are evaluated once per due threshold; missed events are recorded idempotently
  - on_failure: The account sla feature is re-checked before every run (NF02); failures reschedule the job

---
Gate status: OK
