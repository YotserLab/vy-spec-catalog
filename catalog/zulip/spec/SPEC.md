# Spec (generated; do not edit)

**Multi-tenant team chat where realm members talk in channels organized by topic or in direct messages, with group-based permissions, retention policies and per-user read state.**  (size M)

**Users:** realm_owner: User with the owner role who controls organization settings, billing group permissions and irreversible actions; admin: User with the administrator role who manages users, channels and realm settings short of owner-only actions; moderator: User with the moderator role who can be granted management powers between admin and member; member: Regular realm user who joins channels, sends messages and manages own subscriptions; guest: Restricted user who only sees subscribed channels and a limited set of users; bot: Non-interactive user owned by a member, acting via API keys or webhook integrations

**Scope:** realm provisioning, subdomain identification, org-level policies expressed as user-group settings, invites and plan limits; channel lifecycle, privacy policies, per-channel group permissions, subscriptions, default channels and retention overrides; message sending to channels and direct conversations, editing, moving, deleting, resolving topics, scheduling and retention archiving; per-user message flags for unread tracking, starring and collapsing, topic and user muting, and mark-as-read operations; user roles, guests, bots, user groups, deactivation and profile fields relevant to messaging behavior; notification eligibility for email and mobile push, muting effects, missed-message email batching and presence status

**Out of scope:** authentication backends, SSO, social login and session mechanics beyond account states; the integrations catalog, webhook service implementations and the push-notification bouncer internals; web/desktop/mobile client rendering, compose box behavior and frontend state management; billing internals, Stripe flows and analytics pipelines beyond plan-limit effects recorded here; uploads pipeline, thumbnail generation and attachment serving beyond quota limits; data import/export tools, migrations tooling, development environment and deployment tooling

## realms (RLM) - Organization (realm) provisioning, subdomain identity, org-wide group-permission settings, invite limits, plan gates and time-limit policies.
- **Realm**: id, name, description, string_id, org_type, plan_type, invite_required, date_created, deactivated, scheduled_deletion_date, default_language, waiting_period_threshold, message_content_edit_limit_seconds, message_content_delete_limit_seconds, move_messages_within_stream_limit_seconds, move_messages_between_streams_limit_seconds, message_retention_days, message_edit_history_visibility_policy, topics_policy, message_content_allowed_in_email_notifications, enable_spectator_access, push_notifications_enabled, direct_message_permission_group_id, direct_message_initiator_group_id, can_access_all_users_group_id
- **RealmDomain**: realm_id, domain, allow_subdomains
- **PreregistrationUser**: id, email, realm_id, referred_by_id, invited_as, status, multiuse_invite_id
- **MultiuseInvite**: id, referred_by_id, invited_as, realm_id, status
- **RealmAuditLog**: id, realm_id, acting_user_id, modified_user_id, event_type, event_time, extra_data
- States PreregistrationUser: pending -> confirmed -> used | revoked | expired
- States MultiuseInvite: active -> used | revoked | expired
- States Realm: active -> deactivated -> reactivated | scheduled_for_deletion
- `RLM-R01` A realm is identified by a unique string_id of at most 40 characters; its host is string_id plus the server's external host, and the empty string_id maps to the root domain.
- `RLM-R02` Realm policy settings are stored as user-group references resolved through system groups (owners, administrators, moderators, members, full members, everyone, nobody) rather than fixed role enums.
- `RLM-R03` Group settings flagged require_system_group, such as can_access_all_users_group and can_create_web_public_channel_group, accept only named system groups and reject custom or anonymous groups.
- `RLM-R04` Legacy enum policies map to system groups so old API clients see a fixed policy id while the backend stores a group setting.
- `RLM-R05` Web-public channels can only be created when the server enables the feature, the realm is not on a limited plan, and spectator access is enabled; creation is restricted to the can_create_web_public_channel_group, defaulting to owners.
- `RLM-R06` Invite links created by PreregistrationUser or MultiuseInvite expire after the configured validity window (10 days by default) and can be revoked by setting their status.
- `RLM-R07` A standard realm is limited to 3000 invited users per day; the limit can be waived per realm by server administrators.
- `RLM-R08` The invited_as field on an invite fixes the role the new user receives on signup, and creating invites requires membership in the realm's invite permission group.
- `RLM-R09` Deactivating a realm sets a scheduled deletion date and stores an optional redirect URL shown to visitors; reactivation happens through a confirmation record.
- `RLM-R10` Edit, delete and move time limits are stored as seconds with default 600 for editing content, 600 for deleting content and 7 days for moving messages, and the special value null means unlimited.
- `RLM-R11` The realm message_retention_days default is -1 meaning unlimited retention; a channel override of null inherits this realm policy and -1 disables retention for that channel.
- `RLM-R12` The plan type gates upload quotas: a limited plan gets a flat 5 GB total and at most 10 MB per file, while standard plans get the greater of seats times per-user quota or the free tier.
- `RLM-R13` Administrative changes to users, realm settings and channels are recorded in a realm audit log keyed by realm, acting user, event type and event time.
- `RLM-R14` When message_content_allowed_in_email_notifications is disabled, email notifications must not include message content.
- `RLM-R15` A realm-level topics_policy chooses whether the empty topic is allowed or disabled, and channels can override it with allow, disable, empty-topic-only or inherit.

**Stories:**
- `RLM-UC01` [P1] Admin configures organization-wide message editing and retention policy (RLM-R02, RLM-R10, RLM-R11, RLM-R15)
  - Given a realm with default settings, when a member edits a message older than 600 seconds, then the edit is rejected as past the time limit
  - Given the delete limit set to unlimited, when a member deletes an old own message, then the request passes the deadline check
  - Given a channel with null retention override, when retention runs, then the realm's retention days apply
- `RLM-UC02` [P1] Member invites a new user to the organization (RLM-R06, RLM-R07, RLM-R08)
  - Given a member in the invite permission group, when they send an invite, then a pending invite link valid for 10 days is created
  - Given a realm that already sent 3000 invites today, when another invite is requested, then it is rejected by the daily limit
  - Given a revoked invite link, when the invited user opens it, then registration is refused
- `RLM-UC03` [P2] Owner deactivates a realm (RLM-R09, RLM-R13)
  - Given an active realm, when an owner deactivates it, then the realm is marked deactivated and a scheduled deletion date is recorded
  - Given the deactivation, when the audit log is queried, then an entry names the acting user and the deactivation event type
- `RLM-UC04` [P2] Server enables web-public channels for a qualifying realm (RLM-R05)
  - Given a realm on a limited plan, when an owner tries to create a web-public channel, then creation is rejected by the plan gate
  - Given a realm with spectator access disabled, when web-public creation is attempted, then it is rejected
- `RLM-UC05` [P3] Billing plan determines storage quota (RLM-R12)
  - Given a limited-plan realm, when a member uploads a file larger than 10 MB, then the upload is rejected by the file size cap
  - Given a standard-plan realm, when quota is computed, then it is the maximum of seats times per-user quota and the free-tier quota

## streams (STM) - Channel lifecycle, privacy policies, per-channel group permissions, subscriptions, default channels and topic policies.
- **Stream**: id, name, realm_id, description, rendered_description, date_created, creator_id, deactivated, invite_only, is_web_public, history_public_to_subscribers, message_retention_days, subscriber_count, first_message_id, is_recently_active, topics_policy, folder_id, recipient_id, can_send_message_group_id, can_add_subscribers_group_id, can_remove_subscribers_group_id, can_administer_channel_group_id, can_subscribe_group_id, can_create_topic_group_id, can_resolve_topics_group_id, can_delete_any_message_group_id, can_delete_own_message_group_id, can_move_messages_within_channel_group_id, can_move_messages_out_of_channel_group_id
- **Subscription**: id, user_profile_id, recipient_id, active, is_user_active, is_muted, color, pin_to_top, desktop_notifications, audible_notifications, push_notifications, email_notifications, wildcard_mentions_notify
- **DefaultStream**: realm_id, stream_id
- States Stream: active -> deactivated -> reactivated
- States Subscription: active -> inactive | active
- `STM-R01` A channel name is at most 60 characters and its description at most 1024; names are matched case-insensitively within a realm and duplicates are rejected on creation and rename.
- `STM-R02` Channel privacy is one of four fixed policies combining invite_only, is_web_public and history_public_to_subscribers: web-public, public, private with shared history, and private with protected history.
- `STM-R03` A private channel defaults to protected history, so new subscribers cannot read messages sent before they subscribed; a public channel always shares history.
- `STM-R04` Posting to a channel requires membership in its can_send_message_group, and access rules allow any non-guest to post to public channels, only subscribers to post to private channels, and even guests to post to web-public channels.
- `STM-R05` A deactivated channel rejects new messages from regular users, is filtered out of API listings, and keeps its recipient for history.
- `STM-R06` Sending to a channel of another realm is always rejected except for server-level cross-realm bots.
- `STM-R07` Each channel carries eleven group permission settings (send, subscribe, add/remove subscribers, administer, create topic, resolve topics, delete any/own message, move messages within/out of channel), each with a default system group.
- `STM-R08` A subscription row is unique per user and recipient; unsubscribing flips active to false while preserving color, pin and notification overrides for a later resubscription.
- `STM-R09` Per-channel notification overrides on a subscription are nullable and a null value means inherit the user's account-level default.
- `STM-R10` A channel marked as a realm default channel must not be private, and new users are auto-subscribed to the realm's default channels.
- `STM-R11` A channel-level message_retention_days of null inherits the realm policy, -1 disables retention for the channel, and any other value archives messages older than that many days.
- `STM-R12` A channel's topics_policy can inherit the realm policy, allow the empty topic, disable it, or require empty-topic-only messages.
- `STM-R13` A muted subscription (is_muted) hides the channel from the default view, and a per-topic unmuted override can restore visibility inside a muted channel.
- `STM-R14` A bot may send to a private channel when its bot owner is subscribed, and a user flagged can_forge_sender may send to any channel in the realm.
- `STM-R15` subscriber_count is maintained as a denormalized count of non-deactivated subscribed users and is never allowed to go negative at the database level.

**Stories:**
- `STM-UC01` [P1] Member creates a channel with a privacy policy (STM-R01, STM-R02, STM-R03, STM-R07)
  - Given a valid unique name and the private policy, when a member creates a channel, then invite_only is set and history is protected by default
  - Given a name matching an existing channel case-insensitively, when creation is attempted, then it is rejected as a duplicate
  - Given a channel created by a member, when permission groups are initialized, then the administering group defaults to the channel creator
- `STM-UC02` [P1] Member subscribes to and later resubscribes to a channel (STM-R08, STM-R09)
  - Given an active subscription with a custom color, when the user unsubscribes then resubscribes, then the subscription is reactivated with the color preserved
  - Given a subscription with null push override, when notifications are computed, then the user's account-level default applies
- `STM-UC03` [P1] User posts to channels under different privacy policies (STM-R04, STM-R05, STM-R06)
  - Given a public channel, when a non-guest member posts, then the send succeeds without a subscription check
  - Given a private channel the sender is not subscribed to, when they post, then the send is rejected
  - Given a web-public channel, when a guest posts, then the send is allowed
  - Given a deactivated channel, when any user posts, then the send is rejected
- `STM-UC04` [P2] Admin marks channels as default for new users (STM-R10)
  - Given a private channel, when an admin tries to make it a default channel, then the action is rejected
  - Given a new user signup, when the account is created, then they are subscribed to all default channels
- `STM-UC05` [P2] Channel-level retention overrides realm policy (STM-R11)
  - Given a channel with retention set to -1, when the retention job runs, then its messages are never archived by policy
  - Given a channel with retention null, when the realm policy is 30 days, then messages older than 30 days are archived
- `STM-UC06` [P3] Member mutes a channel but unmutes one topic (STM-R13)
  - Given a muted channel, when the user marks one topic unmuted, then that topic behaves as if the channel were unmuted

## messages (MSG) - Message sending to channels and direct conversations, editing, moving, deleting, resolving topics, scheduled delivery and retention archiving.
- **Message**: id, sender_id, recipient_id, realm_id, type, subject, content, rendered_content, rendered_content_version, date_sent, last_edit_time, edit_history, sending_client_id, is_channel_message, has_attachment, has_image, has_link
- **ArchivedMessage**: id, sender_id, recipient_id, realm_id, subject, content, archive_transaction_id
- **ArchiveTransaction**: id, timestamp, restored, protect_from_deletion, type, realm_id
- **Reaction**: id, user_profile_id, message_id, emoji_name, emoji_code, reaction_type
- **ScheduledMessage**: id, sender_id, recipient_id, realm_id, subject, content, rendered_content, scheduled_timestamp, delivery_type, delivered, failed, reminder_target_message_id
- States Message: sent -> edited | moved -> deleted -> archived -> purged
- States ScheduledMessage: pending -> delivered | failed
- States Reaction: added -> removed
- `MSG-R01` Message content is normalized and truncated to 10000 characters with a truncation marker, and topics are truncated to 60 characters, rather than rejected.
- `MSG-R02` Channel messages require a topic honoring the effective topics policy: the empty topic is rejected when the policy disables it, and non-empty topics are rejected under empty-topic-only.
- `MSG-R03` Direct messages store a non-printable control character as their database topic, never an empty string, and a group conversation reuses the same immutable recipient for the participant set.
- `MSG-R04` A direct message send must pass the realm's direct message permission group, and starting a brand-new group conversation additionally requires membership in the initiator group; bots and conversations among only bots or self are exempt.
- `MSG-R05` A sender cannot send a direct message to a recipient they are not permitted to access under the realm's user-access policy.
- `MSG-R06` Only the original sender can edit message content, editing is disabled realm-wide when allow_message_editing is off, and edits beyond the realm's content edit limit are rejected.
- `MSG-R07` Every content, topic or channel change appends an entry to the message's JSON edit history with the previous values, timestamp and acting user, and sets last_edit_time.
- `MSG-R08` Moving messages is gated by channel and realm move-permission groups; propagating an edit across a topic is limited to messages younger than the applicable within-channel or between-channels move limit, using the stricter limit when both apply.
- `MSG-R09` Deleting a message requires membership in a realm or channel delete-any group, or ownership of the message (or of the bot that sent it) plus the delete-own permission, and own-message deletion is refused after the realm's delete limit.
- `MSG-R10` Resolving a topic prepends a checkmark prefix and sends a resolve-topic notification from a system bot; undoing the resolve within a 60-second grace period deletes the notification instead of sending a new one.
- `MSG-R11` Stream wildcard mentions are allowed when the channel has at most 15 subscribers, otherwise the sender must belong to the realm's mention-many group; topic wildcards apply the same threshold to the topic's participant count.
- `MSG-R12` Mentioning a named user group requires the sender to be in that group's can_mention_group.
- `MSG-R13` Deleted messages are first copied with their reactions, submessages and user-message rows into archive tables inside an archive transaction, and archived data is permanently vacuumed about 30 days later unless the transaction is protected.
- `MSG-R14` Scheduled messages with delivery type send-later or remind are sent at their scheduled timestamp; a delivery failure sets the failed flag instead of silently dropping the entry, and reminders are delivered as direct messages to the requester.
- `MSG-R15` A reaction is unique per user, message, reaction type and emoji code, and the emoji code distinguishes the glyph independently of the user-chosen emoji name.

**Stories:**
- `MSG-UC01` [P1] Member sends a message to a channel topic (MSG-R01, MSG-R02, MSG-R11, MSG-R12)
  - Given a channel that requires topics, when a member sends with an empty topic, then the send is rejected
  - Given content longer than 10000 characters, when it is sent, then it is stored truncated with a marker
  - Given a channel with more than 15 subscribers and a sender outside the mention-many group, when the message uses a channel wildcard mention, then the send is rejected
- `MSG-UC02` [P1] User starts or continues a direct message conversation (MSG-R03, MSG-R04, MSG-R05)
  - Given an existing group DM recipient set, when any participant sends, then the immutable recipient row is reused
  - Given a sender outside the initiator group, when they start a new group conversation, then the send is rejected
  - Given a recipient the sender cannot access, when they send a DM, then the send is rejected
- `MSG-UC03` [P1] Sender edits a message within the allowed window (MSG-R06, MSG-R07)
  - Given the sender and a message within the edit limit, when they change content, then content, rendered content and edit history are updated
  - Given a different user, when they try to edit the content, then the edit is rejected
  - Given a realm with editing disabled, when any edit is attempted, then it is rejected
- `MSG-UC04` [P1] User deletes a message (MSG-R09, MSG-R13)
  - Given a member with channel delete-any permission, when they delete another's message, then the message is archived and removed
  - Given an own message older than the realm delete limit, when the sender deletes it, then the request is rejected
  - Given a deleted message, when the archive is queried, then the message and its reactions exist in the archive tables
- `MSG-UC05` [P2] Moderator moves messages between topics and channels (MSG-R08)
  - Given messages older than the between-channels move limit, when a full propagation move is requested, then the old messages are left unmoved
  - Given a user without the move permission group, when they move a message, then the move is rejected
- `MSG-UC06` [P2] Participant resolves a topic and quickly undoes it (MSG-R10)
  - Given a topic, when a permitted user resolves it, then its name gains the checkmark prefix and a system-bot notification is posted
  - Given a resolve done 30 seconds ago, when the same user unresolves, then the previous notification message is deleted
- `MSG-UC07` [P2] Member schedules a message for later delivery (MSG-R14)
  - Given a scheduled message, when its timestamp arrives, then the worker delivers it as a normal message
  - Given a delivery failure, when the worker runs, then the scheduled entry is marked failed and remains listed
- `MSG-UC08` [P3] User reacts to a message with an emoji (MSG-R15)
  - Given an existing reaction with the same user, message, type and emoji code, when the user reacts again, then the duplicate is rejected

## unreads (UNR) - Per-user message flags, unread tracking, mark-as-read operations, topic and user muting, and soft-deactivation of idle users.
- **UserMessage**: id, user_profile_id, message_id, flags
- **UserTopic**: id, user_profile_id, stream_id, recipient_id, topic_name, visibility_policy, last_updated
- **MutedUser**: id, user_profile_id, muted_user_id, date_muted
- **OnboardingUserMessage**: id, realm_id, message_id, flags
- States UserTopic: inherit -> muted | unmuted | followed
- States UserMessage: unread -> read -> unread
- `UNR-R01` When a message is sent, a UserMessage row is created for every subscribed non-idle recipient, and the row is unique per user and message.
- `UNR-R02` Flags is a bitfield with read, starred, collapsed, mentioned, stream/topic wildcard mentioned, group mentioned, has alert word, historical, is private, active mobile push notification and hide link previews.
- `UNR-R03` The flags is_private and active_mobile_push_notification are internal bookkeeping and are never exposed through the API.
- `UNR-R04` Mention, wildcard, group-mention, alert-word and historical flags are assigned only at message send time and cannot be changed through the update-flags API.
- `UNR-R05` Updating flags accepts only operations add and remove, and requests naming an unknown flag or a non-editable flag are rejected.
- `UNR-R06` Marking a channel message as unread requires the user to hold an active subscription to that channel.
- `UNR-R07` Updating a flag on a message that has no UserMessage row creates a historical row so the message is not counted as newly unread; marking such a message read stores the read and historical flags together.
- `UNR-R08` Marking a message as read clears its active mobile push notification flag and pushes a revocation so devices retract the notification.
- `UNR-R09` Mark all as read iterates the user's unread rows in batches within a time budget and then emits a single event flagged as mark-all.
- `UNR-R10` A muted channel keeps producing UserMessage rows and mention flags normally, while muting a topic hides its unreads and mutes its notifications.
- `UNR-R11` A UserTopic row is unique per user, channel and topic matched case-insensitively, with visibility policies muted, unmuted or followed; absent a row the topic inherits the channel's muting.
- `UNR-R12` The unmuted visibility policy restores normal behavior for a topic inside a muted channel, and the followed policy additionally enables followed-topic notifications.
- `UNR-R13` Muting a user immediately marks all of that user's unread messages to the muter as read.
- `UNR-R14` Long-term-idle users are soft-deactivated: new messages create UserMessage rows for them only when the message would carry a nonzero flag such as a mention or alert word.
- `UNR-R15` When a user subscribes to a channel with shared history, older messages are backfilled into their view through historical UserMessage flags so they are not counted as fresh unreads.

**Stories:**
- `UNR-UC01` [P1] Member marks messages as read and unread (UNR-R05, UNR-R06, UNR-R08)
  - Given unread messages, when the user marks them read, then their read flag is set and pending mobile pushes are revoked
  - Given a channel message whose channel the user left, when they mark it unread, then the update is rejected by the subscription invariant
  - Given an unknown flag name, when the update is sent, then it is rejected as invalid
- `UNR-UC02` [P1] User mutes a noisy topic (UNR-R10, UNR-R11)
  - Given a muted topic, when new messages arrive in it, then they do not appear in the user's unread counts and trigger no notifications
  - Given the same topic name with different casing, when it is muted again, then the existing row is matched rather than duplicated
- `UNR-UC03` [P1] User mutes another user (UNR-R13)
  - Given unread messages from a user, when the user is muted, then those messages are marked read and future notifications are suppressed
- `UNR-UC04` [P2] User stars a message they saw via search (UNR-R07)
  - Given a message with no UserMessage row, when the user stars it, then a row is created carrying both starred and historical flags
- `UNR-UC05` [P2] User unmuted one topic inside a muted channel (UNR-R12)
  - Given a muted channel with an unmuted topic, when messages arrive in that topic, then they count as unread like an unmuted channel
- `UNR-UC06` [P3] System handles an idle user's mentions (UNR-R14)
  - Given a long-term-idle subscriber, when a plain message is sent, then no UserMessage row is created for them
  - Given a long-term-idle subscriber, when a message mentions them, then a UserMessage row with the mention flag is created

## users (USR) - User roles, guest access restrictions, bots, user groups, API credentials, deactivation and profile limits relevant to messaging.
- **UserProfile**: id, realm_id, email, delivery_email, full_name, date_joined, role, is_active, is_deleted, is_bot, bot_type, bot_owner_id, is_staff, is_mirror_dummy, long_term_idle, last_active_message_id, api_key, uuid, tos_version, timezone, avatar_source, presence_enabled, can_forge_sender, can_create_users, can_change_user_emails, rate_limits, resolved_topic_notice_auto_read_policy, email_notifications_batching_period_seconds
- **NamedUserGroup**: id, usergroup_ptr_id, realm_id, name, description, is_system_group, deactivated, creator_id, can_add_members_group_id, can_remove_members_group_id, can_join_group_id, can_leave_group_id, can_manage_group_id, can_mention_group_id
- States UserProfile: active -> deactivated | deleted ; active -> long_term_idle -> active
- States NamedUserGroup: active -> deactivated
- `USR-R01` Roles are owner, administrator, moderator, member and guest, ordered so that each role holds a superset of the next role's permissions.
- `USR-R02` Guests only see channels they are subscribed to and, unless the realm's can_access_all_users_group is Everyone, can only see users who share a channel with them.
- `USR-R03` Visibility of a user's real email address is governed by the realm's email visibility setting intersected with a fixed role hierarchy table.
- `USR-R04` Deactivating a user sets is_active false and revokes access; deleting a user additionally scrubs metadata with is_deleted and is irreversible, and is_deleted implies is_active is false.
- `USR-R05` An active user inactive for weeks is soft-deactivated as long_term_idle to skip per-recipient message bookkeeping until they return.
- `USR-R06` Each user has a unique api_key used for API authentication; server-level flags can_forge_sender, can_create_users and can_change_user_emails gate privileged API operations.
- `USR-R07` Bots come in four types: generic, incoming webhook, outgoing webhook and embedded, where embedded bots exist only when the server enables the feature.
- `USR-R08` Active bot names must be unique within a realm, and reactivating a bot whose name was taken by another active bot is rejected.
- `USR-R09` A bot may send anywhere its bot owner can send, and deactivating the owner deactivates the bot.
- `USR-R10` A per-user rate_limits field overrides the default API rate limit rules with a comma-separated list of range to maximum pairs.
- `USR-R11` Permission group settings accept named user groups, anonymous groups or system groups, and a group referenced by a realm or channel setting cannot be deleted.
- `USR-R12` Named groups carry their own permission groups for adding members, removing members, joining, leaving, managing and mentioning the group.
- `USR-R13` Mirror dummy users are inactive fake profiles used to display messages imported from other products or left behind by deleted users.
- `USR-R14` A full name is at most 100 characters, the timezone must be a tzdata name of at most 40 characters, and the avatar source is one of gravatar, generated or uploaded.
- `USR-R15` New members are subject to the realm's waiting_period_threshold in days before gaining privileges restricted to full members.

**Stories:**
- `USR-UC01` [P1] Admin deactivates a user (USR-R04, USR-R09)
  - Given an active user, when an admin deactivates them, then is_active is false and their bots are deactivated
  - Given a deactivated user, when an admin deletes them, then the account is scrubbed and cannot be reactivated
- `USR-UC02` [P1] Guest user browses the organization (USR-R02, USR-R03)
  - Given a guest in a restricted realm, when they list users, then only users sharing a channel with them appear
  - Given a realm where everyone can access all users, when a guest lists users, then all members appear
- `USR-UC03` [P1] Member creates a bot (USR-R07, USR-R08)
  - Given a member with bot creation permission, when they create a generic bot, then it gets an api key and the member becomes bot owner
  - Given an existing active bot name, when a second bot is created with that name, then creation is rejected
- `USR-UC04` [P2] Admin grants a scoped permission via a user group (USR-R11, USR-R12)
  - Given a named group assigned to a channel permission setting, when an admin tries to delete the group, then deletion is rejected
  - Given a system-group-only setting, when a custom group is submitted, then the update is rejected
- `USR-UC05` [P2] Member authenticates to the API (USR-R06)
  - Given an api key, when the user calls the API, then requests are rate limited by the user's configured limits or the 200-per-minute default
  - Given a user without can_forge_sender, when they send with the forged flag, then the request is rejected
- `USR-UC06` [P3] Idle user returns after weeks away (USR-R05)
  - Given a long_term_idle user, when they log in again, then they are reactivated and message bookkeeping resumes

## notifications (NTF) - Per-user notification eligibility for email and mobile push, muting effects, missed-message email batching, push revocation and presence status.
- **NotificationData**: user_id, dm_email_notify, dm_push_notify, mention_email_notify, mention_push_notify, stream_push_notify, stream_email_notify, topic_wildcard_mention_email_notify, stream_wildcard_mention_push_notify, followed_topic_push_notify, followed_topic_email_notify, online_push_enabled, sender_is_muted, disable_external_notifications
- **PushDeviceToken**: id, user_profile_id, kind, token
- **ScheduledMessageNotificationEmail**: id, user_profile_id, scheduled_timestamp
- **UserPresence**: id, user_profile_id, realm_id, last_active_time, last_connected_time, last_update_id
- States UserPresence: active -> idle -> offline ; offline -> active
- `NTF-R01` Notification eligibility is computed per user per message from the user's flags and settings: direct messages, mentions, stream and topic wildcards, channel-level overrides and followed topics each map to separate email and push toggles.
- `NTF-R02` A user is never notified about their own action, a muted sender suppresses every notification to the muter, and the disable-external-notifications flag suppresses all email and push for the send.
- `NTF-R03` Mobile push notifications are sent only to users with a registered push device, and the online-push option additionally notifies users who are currently online.
- `NTF-R04` Missed-message emails are batched per recipient with a per-user batching period (default 120 seconds), and new events join the existing pending email's scheduled timestamp.
- `NTF-R05` Email notification bodies omit message content when the realm disables message content in email notifications.
- `NTF-R06` Wildcard mention notifications are gated by the user's wildcard_mentions_notify setting, which may be overridden per channel.
- `NTF-R07` Resolve-topic system messages are marked unread only for users whose resolved-topic auto-read policy requires it (never auto-read, or auto-read except for followed topics).
- `NTF-R08` Alert words set the has_alert_word flag at send time, marking the message for the recipient's alert-word view; the flag cannot be changed afterward.
- `NTF-R09` Presence reports a user as active, idle or offline: clients ping every 60 seconds and a user silent for more than 200 seconds is treated as offline.
- `NTF-R10` A user can disable presence sharing entirely, and presence update events are only broadcast in realms below a size limit (100 users) to control fanout.
- `NTF-R11` A realm's mobile push is gated by push_notifications_enabled with an optional end timestamp, after which pushes stop being sent for that realm.
- `NTF-R12` When a message is marked read or deleted, its active-mobile-push flag is cleared and a revocation event is sent so mobile clients retract the notification.
- `NTF-R13` Followed-topic users get notifications for every message in that topic, including wildcard mentions inside it, per their followed-topic settings.
- `NTF-R14` A muted user produces no notifications for the muter even for direct messages and mentions.
- `NTF-R15` Per-channel subscription overrides for desktop, audible, push, email and wildcard notifications are stored as nullable booleans where null inherits the account default.

**Stories:**
- `NTF-UC01` [P1] Offline user receives a missed-message email (NTF-R01, NTF-R04, NTF-R05)
  - Given an offline user mentioned in a channel, when the batching period passes, then one email is sent for the batch
  - Given two events in quick succession, when the second arrives, then it reuses the pending email's scheduled timestamp
  - Given a realm disabling content in emails, when the email is sent, then it contains no message body
- `NTF-UC02` [P1] Mentioned user gets a mobile push notification (NTF-R01, NTF-R03)
  - Given a user with a registered device and mention push enabled, when they are mentioned, then a push is sent
  - Given a user with no registered device, when they are mentioned, then no push is attempted
- `NTF-UC03` [P1] Sender's own messages never notify the sender (NTF-R02)
  - Given a user who messages themselves or acts on their own message, when notification eligibility is computed, then the acting user is excluded
  - Given a sender muted by the recipient, when they send a DM, then no email or push is produced for the muter
- `NTF-UC04` [P2] User reads a message on one device and the push disappears elsewhere (NTF-R12)
  - Given a message with an active mobile push flag, when the user marks it read, then the flag is cleared and a revocation event is emitted
- `NTF-UC05` [P2] Member follows a topic to catch every update (NTF-R13)
  - Given a followed topic, when any message is posted to it, then the follower is eligible for followed-topic push and email per their settings
- `NTF-UC06` [P3] Client reports presence (NTF-R09, NTF-R10)
  - Given a user pinging every 60 seconds, when silence exceeds 200 seconds, then they are reported offline
  - Given a user who disabled presence, when clients query presence, then their status is not shared

## Non-functional
- `NF01` Every message delivery is recorded per recipient in a UserMessage row carrying a bitfield of flags, so unread and mention queries are per-user lookups rather than per-conversation scans.
- `NF02` Bulk flag updates lock UserMessage rows in a consistent message-id order to avoid deadlocks between concurrent bulk update transactions.
- `NF03` Deletion is two-phase: live rows are copied into parallel archive tables inside an archive transaction and only vacuumed after a retention delay, so deletions are recoverable.
- `NF04` Realm data is isolated per tenant: channels, users, groups and messages all carry a realm reference and cross-realm sending is rejected except for server-level cross-realm bots.
- `NF05` Rate limits are token-bucket rules per authenticated user (200 requests/minute by default) and per IP for unauthenticated requests, configurable per user.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream zulip/zulip at commit aed614f4592e9f0e609fc2974770cc2172d3b65b on branch main.
- `A02` Numeric defaults (limits, thresholds, batching periods) describe stock configuration; self-hosted servers can change them in settings.
- `A03` Plan-type effects on upload quotas and web-public channels are recorded at the level visible in the realm model; payment processing is out of scope.

## Constraints
- **team**: Single extractor writing a read-only spec; no upstream code changes
- **deadline**: na: catalog extraction, no deadline
- **budget_monthly**: na: no budget
- **infra_allowed**: ['read-only clone of the upstream repository', 'local dev server per upstream provisioning docs (PostgreSQL, RabbitMQ, Redis)']
- **infra_forbidden**: ['writing inside the upstream repository', 'committing vendored source', 'provisioning Zulip Cloud infrastructure']

## Technical plan
- **backend**: Python/Django monolith (zerver/) with models, REST API (zerver/views) and management commands
- **realtime**: Tornado server (zerver/tornado) consuming a RabbitMQ event queue to push events to web and mobile clients
- **database**: PostgreSQL with per-recipient UserMessage rows and full-text search; Redis/Memcached for caching
- **frontend**: TypeScript web app and mobile apps calling the JSON REST API
- **tenancy**: Realm-scoped data isolation; every entity carries realm_id and cross-realm sends are rejected (NF04)
- `D01` Django monolith plus a Tornado push tier fed by a RabbitMQ event queue
  - because: NF01 requires per-recipient unread rows written at send time; the event queue decouples Django request handling from long-lived client connections
  - rejected: Websockets inside Django workers; request workers cannot hold persistent connections at chat scale
  - accepted_loss: Two runtime processes (Django + Tornado) plus the queue must be deployed and monitored together
  - revisit_when: Event queue throughput or fan-out outgrows a single RabbitMQ cluster
- `D02` Denormalized per-user state (UserMessage flags, UserTopic, Subscription overrides) instead of computing unread state at read time
  - because: NF01 makes unread/mention queries per-user lookups; computing them per conversation would scan all subscribers per message
  - rejected: Read-time aggregation over messages; cost grows with channel size and message history
  - accepted_loss: Every send writes N UserMessage rows and flag updates must lock rows in consistent order (NF02)
  - revisit_when: Fan-out cost per message exceeds what batched inserts can sustain
- `D03` Realm as the tenant boundary with realm_id on every entity and system-group-based permissions
  - because: NF04 requires hard tenant isolation; RLM-R02/RLM-R03 store policies as user-group references so legacy enum policies keep working
  - rejected: Shared-schema tenancy without realm scoping; cross-tenant leaks would be possible
  - accepted_loss: Every query must carry realm filtering; missing a scope leaks or hides data
  - revisit_when: A deployment model needs isolation stronger than row-level realm scoping

## Data model
- **Realm**: id, name, description, string_id, org_type, plan_type, invite_required, date_created, deactivated, scheduled_deletion_date, default_language, waiting_period_threshold, message_content_edit_limit_seconds, message_content_delete_limit_seconds, move_messages_within_stream_limit_seconds, move_messages_between_streams_limit_seconds, message_retention_days, message_edit_history_visibility_policy, topics_policy, message_content_allowed_in_email_notifications, enable_spectator_access, push_notifications_enabled, direct_message_permission_group_id, direct_message_initiator_group_id, can_access_all_users_group_id
  - id -> RealmDomain (one-to-many)
  - id -> UserProfile (one-to-many)
  - id -> Stream (one-to-many)
  - realm_id -> Message (one-to-many)
  - realm_id -> PreregistrationUser (one-to-many)
  - realm_id -> MultiuseInvite (one-to-many)
  - realm_id -> RealmAuditLog (one-to-many)
  - realm_id -> DefaultStream (one-to-many)
- **RealmDomain**: realm_id, domain, allow_subdomains
  - realm_id -> Realm (many-to-one)
- **PreregistrationUser**: id, email, realm_id, referred_by_id, invited_as, status, multiuse_invite_id
  - realm_id -> Realm (many-to-one)
  - referred_by_id -> UserProfile (many-to-one)
  - multiuse_invite_id -> MultiuseInvite (many-to-one)
- **MultiuseInvite**: id, referred_by_id, invited_as, realm_id, status
  - realm_id -> Realm (many-to-one)
  - referred_by_id -> UserProfile (many-to-one)
- **RealmAuditLog**: id, realm_id, acting_user_id, modified_user_id, event_type, event_time, extra_data
  - realm_id -> Realm (many-to-one)
  - acting_user_id -> UserProfile (many-to-one)
  - modified_user_id -> UserProfile (many-to-one)
- **UserProfile**: id, realm_id, email, delivery_email, full_name, date_joined, role, is_active, is_deleted, is_bot, bot_type, bot_owner_id, is_staff, is_mirror_dummy, long_term_idle, last_active_message_id, api_key, uuid, tos_version, timezone, avatar_source, presence_enabled, can_forge_sender, can_create_users, can_change_user_emails, rate_limits, resolved_topic_notice_auto_read_policy, email_notifications_batching_period_seconds
  - realm_id -> Realm (many-to-one)
  - sender_id -> Message (one-to-many)
  - user_profile_id -> UserMessage (one-to-many)
  - user_profile_id -> Subscription (one-to-many)
  - user_profile_id -> Reaction (one-to-many)
  - user_id -> NotificationData (one-to-one)
  - user_profile_id -> PushDeviceToken (one-to-many)
  - user_profile_id -> UserPresence (one-to-one)
  - creator_id -> NamedUserGroup (one-to-many)
  - bot_owner_id -> UserProfile (many-to-one)
- **NamedUserGroup**: id, usergroup_ptr_id, realm_id, name, description, is_system_group, deactivated, creator_id, can_add_members_group_id, can_remove_members_group_id, can_join_group_id, can_leave_group_id, can_manage_group_id, can_mention_group_id
  - realm_id -> Realm (many-to-one)
  - creator_id -> UserProfile (many-to-one)
- **Stream**: id, name, realm_id, description, rendered_description, date_created, creator_id, deactivated, invite_only, is_web_public, history_public_to_subscribers, message_retention_days, subscriber_count, first_message_id, is_recently_active, topics_policy, folder_id, recipient_id, can_send_message_group_id, can_add_subscribers_group_id, can_remove_subscribers_group_id, can_administer_channel_group_id, can_subscribe_group_id, can_create_topic_group_id, can_resolve_topics_group_id, can_delete_any_message_group_id, can_delete_own_message_group_id, can_move_messages_within_channel_group_id, can_move_messages_out_of_channel_group_id
  - realm_id -> Realm (many-to-one)
  - creator_id -> UserProfile (many-to-one)
  - recipient_id -> Message (one-to-many)
  - recipient_id -> Subscription (one-to-many)
  - stream_id -> DefaultStream (one-to-many)
  - stream_id -> UserTopic (one-to-many)
- **Subscription**: id, user_profile_id, recipient_id, active, is_user_active, is_muted, color, pin_to_top, desktop_notifications, audible_notifications, push_notifications, email_notifications, wildcard_mentions_notify
  - user_profile_id -> UserProfile (many-to-one)
  - recipient_id -> Stream (many-to-one)
- **DefaultStream**: realm_id, stream_id
  - realm_id -> Realm (many-to-one)
  - stream_id -> Stream (many-to-one)
- **Message**: id, sender_id, recipient_id, realm_id, type, subject, content, rendered_content, rendered_content_version, date_sent, last_edit_time, edit_history, sending_client_id, is_channel_message, has_attachment, has_image, has_link
  - sender_id -> UserProfile (many-to-one)
  - recipient_id -> Stream (many-to-one)
  - realm_id -> Realm (many-to-one)
  - message_id -> Reaction (one-to-many)
  - message_id -> UserMessage (one-to-many)
  - reminder_target_message_id -> ScheduledMessage (one-to-one)
- **ArchivedMessage**: id, sender_id, recipient_id, realm_id, subject, content, archive_transaction_id
  - archive_transaction_id -> ArchiveTransaction (many-to-one)
  - realm_id -> Realm (many-to-one)
- **ArchiveTransaction**: id, timestamp, restored, protect_from_deletion, type, realm_id
  - realm_id -> Realm (many-to-one)
  - id -> ArchivedMessage (one-to-many)
- **Reaction**: id, user_profile_id, message_id, emoji_name, emoji_code, reaction_type
  - user_profile_id -> UserProfile (many-to-one)
  - message_id -> Message (many-to-one)
- **ScheduledMessage**: id, sender_id, recipient_id, realm_id, subject, content, rendered_content, scheduled_timestamp, delivery_type, delivered, failed, reminder_target_message_id
  - sender_id -> UserProfile (many-to-one)
  - realm_id -> Realm (many-to-one)
  - reminder_target_message_id -> Message (many-to-one)
- **NotificationData**: user_id, dm_email_notify, dm_push_notify, mention_email_notify, mention_push_notify, stream_push_notify, stream_email_notify, topic_wildcard_mention_email_notify, stream_wildcard_mention_push_notify, followed_topic_push_notify, followed_topic_email_notify, online_push_enabled, sender_is_muted, disable_external_notifications
  - user_id -> UserProfile (one-to-one)
- **PushDeviceToken**: id, user_profile_id, kind, token
  - user_profile_id -> UserProfile (many-to-one)
- **ScheduledMessageNotificationEmail**: id, user_profile_id, scheduled_timestamp
  - user_profile_id -> UserProfile (many-to-one)
- **UserPresence**: id, user_profile_id, realm_id, last_active_time, last_connected_time, last_update_id
  - user_profile_id -> UserProfile (many-to-one)
  - realm_id -> Realm (many-to-one)
- **UserMessage**: id, user_profile_id, message_id, flags
  - user_profile_id -> UserProfile (many-to-one)
  - message_id -> Message (many-to-one)
- **UserTopic**: id, user_profile_id, stream_id, recipient_id, topic_name, visibility_policy, last_updated
  - user_profile_id -> UserProfile (many-to-one)
  - stream_id -> Stream (many-to-one)
- **MutedUser**: id, user_profile_id, muted_user_id, date_muted
  - user_profile_id -> UserProfile (many-to-one)
  - muted_user_id -> UserProfile (many-to-one)
- **OnboardingUserMessage**: id, realm_id, message_id, flags
  - realm_id -> Realm (many-to-one)
  - message_id -> Message (many-to-one)

## Contracts
- Contract `message_send_api` [http] API client -> messages -> streams -> users -> unreads -> notifications (MSG-R01, MSG-R02, MSG-R04, MSG-R06, STM-R04, UNR-R01)
  - idempotency: Message ids are server-assigned; retries create new messages, edits are append-only in edit_history (MSG-R07)
  - on_failure: na: synchronous REST response; validation errors return 400 with the failing rule
- Contract `realtime_event_push` [event] messages -> chat client -> unreads (UNR-R01, NTF-R09, NTF-R10, MSG-R10)
  - idempotency: Each event carries a per-user update id; clients resume from last_update_id without gaps (UNR-R01, NTF-R09)
  - on_failure: Disconnected clients miss pushes but recover state via the REST API on reconnect; presence events are ephemeral (NTF-R10)
- Contract `outgoing_webhook` [event] messages -> outgoing webhook bot (USR-R07, USR-R09, MSG-R04)
  - idempotency: Each outgoing webhook message is delivered once per configured trigger; bots are realm-scoped users (USR-R07, USR-R09)
  - on_failure: Failed webhook deliveries are logged and dropped; the message itself is unaffected
- Contract `mobile_push` [job] notifications -> push service (NTF-R03, NTF-R11, NTF-R12, UNR-R08)
  - idempotency: Push is gated per user and realm; marking a message read clears the active-mobile-push flag and sends a revocation (NTF-R12, NTF-R11)
  - on_failure: Push delivery failures do not affect message state; tokens are per-device and revoked on failure
- Contract `email_notification` [job] notifications -> SMTP server (NTF-R04, NTF-R05, NTF-R13)
  - idempotency: Missed-message emails are batched per recipient with a per-user batching period (NTF-R04)
  - on_failure: Email failures are retried by the queue; content is omitted entirely when the realm disables it (NTF-R05)
- Contract `scheduled_message_delivery` [job] messages -> messages (MSG-R14)
  - idempotency: Delivered/failed flags make delivery single-shot; reminders target an existing message id (MSG-R14)
  - on_failure: Failed scheduled messages set failed=true and notify the sender instead of retrying silently (MSG-R14)

---
Gate status: OK
