# Spec (generated; do not edit)

**Federated microblogging server where local users post statuses with controlled visibility, build follow relationships and moderate content across ActivityPub instances.**  (size M)

**Users:** user: Registered local account holder who posts, follows, blocks and reports; moderator: Local staff member able to resolve reports and issue warnings; admin: Local staff member with full powers including suspensions, domain blocks and role management; remote_actor: Federated account on another instance whose actions arrive as signed ActivityPub activities; visitor: Unauthenticated reader of public content

**Scope:** status lifecycle: text and media limits, visibility levels, threads, reblogs, edits, polls and scheduling; relationships: follows, follow requests, blocks, mutes, per-user domain blocks, lists and pins; account lifecycle: registration modes, profile constraints, lock, silence, suspension, deletion delay and migration; moderation: reports, staff warnings, appeals, admin action log and domain-level blocks; federation: HTTP signature inbox, outbound delivery retries, domain availability tracking and allowlist mode

**Out of scope:** streaming API internals and real-time channel protocol; admin CLI tasks (tootctl), deployment tooling and chart configuration; React web UI screens and rendering behavior; ActivityPub wire schema details, JSON-LD framing and relay transport mechanics; trends ranking internals, search indexing and recommendation algorithms; backup export format, import pipelines and non-essential settings surface

## statuses (STS) - Status creation, visibility levels, threads, media attachments, reblogs, edit history, polls and scheduling.
- **Status**: id, account_id, text, spoiler_text, sensitive, visibility, language, reply, in_reply_to_id, in_reply_to_account_id, reblog_of_id, poll_id, conversation_id, uri, local, edited_at, deleted_at, ordered_media_attachment_ids, quote_approval_policy
- **StatusEdit**: id, status_id, account_id, text, spoiler_text, sensitive, poll_options, ordered_media_attachment_ids, media_descriptions, created_at
- **MediaAttachment**: id, account_id, status_id, type, file, thumbnail, remote_url, description, blurhash
- **Poll**: id, account_id, status_id, options, cached_tallies, multiple, hide_totals, expires_at, votes_count, voters_count
- **PollVote**: id, poll_id, account_id, choice
- **ScheduledStatus**: id, account_id, scheduled_at, params
- **StatusPin**: id, account_id, status_id
- States Status: published -> deleted
- States ScheduledStatus: scheduled -> published | canceled
- States MediaAttachment: uploaded -> processed -> attached
- States Poll: open -> expired
- `STS-R01` Status visibility is one of public, unlisted, private, direct or limited, and a reblog can never be direct or limited.
- `STS-R02` A local status requires text unless it carries media attachments, a quote or is a reblog.
- `STS-R03` A status carries at most 4 media attachments; images are limited to 16MB, video or audio to 99MB, and a video or audio file cannot be combined with any other attachment.
- `STS-R04` Only unattached, fully processed media owned by the posting account can be attached; referencing unknown, unprocessed or foreign media ids is rejected before the status is saved.
- `STS-R05` A status without explicit visibility falls back to the author's default privacy setting; a locked author defaults to private and a silenced author posting public is downgraded to unlisted.
- `STS-R06` Setting a spoiler text forces the sensitive flag on, and when the text is blank and no quote is attached the spoiler text is promoted into the status text.
- `STS-R07` Reblogging a reblog flattens it to the original status, an account holds at most one reblog of a given status, and repeating the boost returns the existing reblog.
- `STS-R08` A reply to a reblog attaches to the original status's thread and inherits its conversation, so threads never hang under a boost.
- `STS-R09` Only the author may edit or delete a status; the first edit snapshots the original version, every significant change stores a status edit record and bumps edited_at, and a no-change submission is rejected without recording.
- `STS-R10` Editing a poll's options or its multiple flag resets every recorded vote and tally to zero.
- `STS-R11` A local poll has 2 to 4 unique options of at most 50 grapheme clusters each, expires between 5 minutes and 1 month after creation, and the poll author is counted as already voted and cannot cast a vote.
- `STS-R12` A direct or limited status is visible only to its author and mentioned accounts, a private status additionally to the author's followers, and public or unlisted statuses are hidden from viewers the author blocked or domain-blocked and disappear when the author becomes unavailable.
- `STS-R13` A status can be reblogged only when it is not direct or limited, not someone else's private post, and the boosting account has not blocked the author.
- `STS-R14` Posting with an idempotency key returns the already-created status recorded for that key within a one-hour window per account instead of creating a duplicate.
- `STS-R15` A scheduled status must be at least 5 minutes in the future, an account holds at most 300 scheduled statuses and 25 per day, and a scheduled time in the past is silently cleared so the status posts immediately.

**Stories:**
- `STS-UC01` [P1] User publishes a status with text and media (STS-R02, STS-R03, STS-R04, STS-R05)
  - Given a local user posting public text within the limit, when the status is created, then it is persisted and distributed to followers
  - Given 5 media ids, when the user posts, then the request is rejected for exceeding the attachment limit
  - Given a media id owned by another account, when the user posts, then the request is rejected with a not-found validation error
- `STS-UC02` [P1] User replies inside an existing thread (STS-R08, STS-R12)
  - Given a public status, when the user replies, then the reply joins the same conversation and mentions the thread author
  - Given a reply to a reblog, when it is saved, then it threads under the original status, not the boost
- `STS-UC03` [P1] User boosts a status to their followers (STS-R07, STS-R13)
  - Given a public status, when the user boosts it twice, then only one reblog exists and the second call returns the first
  - Given a private status of another account, when the user tries to boost, then authorization fails
  - Given a reblog as boost target, when the user boosts it, then the resulting reblog points at the original status
- `STS-UC04` [P1] Author edits a published status (STS-R09, STS-R10)
  - Given an unedited status, when the author changes its text, then the original version is snapshotted and a new edit record is stored
  - Given a status with a poll, when the author changes poll options, then all recorded votes are reset to zero
  - Given identical content, when the author submits the edit, then it is rejected and no edit is recorded
- `STS-UC05` [P2] User attaches a poll to a status (STS-R11)
  - Given a poll with 2 options and 1 day expiry, when the status posts, then the poll is attached and voters can cast votes until expiry
  - Given a poll with 5 options, when the status is created, then validation fails
  - Given the poll author, when they try to vote, then the vote is rejected as already voted
- `STS-UC06` [P2] Reader opens a status respecting visibility (STS-R12)
  - Given a direct status mentioning another account, when a non-mentioned user fetches it, then access is denied
  - Given a private status, when a follower fetches it, then it is shown
  - Given a public status whose author blocked the viewer, when the viewer fetches it, then access is denied
- `STS-UC07` [P2] User schedules a status for later (STS-R14, STS-R15)
  - Given a scheduled time 1 hour ahead, when the user posts, then a scheduled status is stored instead of publishing
  - Given a scheduled time in the past, when the user posts, then the status publishes immediately
  - Given 300 scheduled statuses, when the user schedules one more, then the daily and total limits reject it
- `STS-UC08` [P3] Client retries a post with the same idempotency key (STS-R14)
  - Given an idempotency key already used within the hour, when the same account posts again, then the previous status is returned without duplication

## relationships (REL) - Follows, follow requests, blocks, mutes, per-user domain blocks, lists and profile pins between accounts.
- **Follow**: id, account_id, target_account_id, show_reblogs, notify, languages, uri
- **FollowRequest**: id, account_id, target_account_id, show_reblogs, notify, languages, uri
- **Block**: id, account_id, target_account_id, uri
- **Mute**: id, account_id, target_account_id, hide_notifications, expires_at
- **AccountDomainBlock**: id, account_id, domain
- **List**: id, account_id, title, replies_policy
- **ListAccount**: id, list_id, account_id, follow_id, follow_request_id
- **AccountPin**: id, account_id, target_account_id
- States FollowRequest: pending -> accepted | rejected
- States Mute: active -> expired | removed
- States ListAccount: member -> removed
- `REL-R01` An account cannot follow itself, an unavailable (suspended or deleted) account, an account that already moved, or a domain blocked by the user or the instance, and following is refused when either side blocks the other.
- `REL-R02` Following a locked account or a remote ActivityPub actor creates a follow request instead of a follow; the follow materializes only when the target authorizes the request or a federated Accept arrives.
- `REL-R03` A silenced account's follow attempt becomes a follow request even when the target account is unlocked.
- `REL-R04` A local account may follow at most 7500 accounts, and once past that threshold the cap becomes the greater of 7500 and the account's followers count multiplied by 1.1.
- `REL-R05` A source-target pair holds at most one follow and at most one follow request, and re-following an already followed or requested account only updates its reblogs, notify and languages options.
- `REL-R06` Authorizing a follow request converts it into a follow preserving the requested reblogs, notify and languages options and merges the author's statuses into the follower's home and list feeds; rejecting destroys the request.
- `REL-R07` Unfollowing an account removes the unfollower's endorsement pins of it and decrements the cached following and followers counters on both accounts.
- `REL-R08` Blocking an account removes follows in both directions, rejects the blocker's pending follow request coming from the target, disables the relay subscription when the target is a relay actor and sends a Block activity to a remote target.
- `REL-R09` An account cannot block or mute itself, and each source-target pair holds at most one block and one mute.
- `REL-R10` A mute may carry an expiry in seconds that schedules automatic unmuting, and a mute with hidden notifications removes the muted account's notifications instead of only filtering new ones.
- `REL-R11` Blocking a domain for oneself unfollows and rejects followers and pending requests from that domain, deletes its notifications and records the severed relationships, all scoped to the blocking account only.
- `REL-R12` An account owns at most 50 lists with required titles of at most 256 characters, and an account can be a list member only while the owner follows it or awaits an accepted follow request.
- `REL-R13` An account pins at most 5 of its own statuses, and reblogs and direct-visibility statuses cannot be pinned.
- `REL-R14` Follows, follow requests, blocks and mutes are unique per source-target pair; a duplicate insert is rejected by validation rather than merged silently.
- `REL-R15` A follow may carry a languages whitelist restricted to valid language codes so the followed account's posts in other languages are filtered out of the home feed.

**Stories:**
- `REL-UC01` [P1] User follows another account (REL-R01, REL-R02, REL-R04, REL-R05)
  - Given an unlocked local target, when the user follows, then a follow is created and both counters update
  - Given a locked target, when the user follows, then a follow request is created instead of a follow
  - Given the user already follows the target, when they follow again with notify off, then options update without a duplicate row
  - Given the target blocked the user, when the user tries to follow, then it is refused as not permitted
- `REL-UC02` [P1] Locked account reviews a follow request (REL-R02, REL-R06)
  - Given a pending request, when the target authorizes it, then it becomes a follow preserving notify and language options
  - Given a pending request, when the target rejects it, then the request is destroyed and no follow exists
- `REL-UC03` [P1] User blocks a harassing account (REL-R08, REL-R09)
  - Given both accounts follow each other, when the user blocks the target, then follows in both directions are removed and a block row exists
  - Given a remote target, when the user blocks it, then a Block activity is delivered to the target's inbox
- `REL-UC04` [P2] User mutes an account temporarily (REL-R09, REL-R10)
  - Given a mute with a 1 day expiry, when the duration passes, then the mute is removed automatically
  - Given a mute hiding notifications, when it is created, then existing notifications from the muted account are removed
- `REL-UC05` [P2] User blocks an entire domain for themselves (REL-R11)
  - Given follows to accounts on a domain, when the user blocks the domain, then the follows are severed and the severance is recorded
  - Given pending follow requests from the domain, when the domain block applies, then the requests are rejected
- `REL-UC06` [P3] User organizes followed accounts into lists (REL-R12)
  - Given a followed account, when the user adds it to a list, then the list gains a member entry
  - Given 50 existing lists, when the user creates another, then the limit validation rejects it

## accounts (ACC) - Local user registration and lifecycle, profile constraints, lock and silence flags, suspension, deletion delay and account migration.
- **Account**: id, username, domain, display_name, note, uri, url, inbox_url, locked, bot, silenced_at, suspended_at, suspension_origin, moved_to_account_id, protocol, memorial
- **User**: id, account_id, email, confirmed_at, unconfirmed_email, approved, disabled, role_id, invite_id, otp_required_for_login, webauthn_id
- **UserRole**: id, name, permissions, position, highlighted
- **AccountDeletionRequest**: id, account_id, created_at
- **AccountMigration**: id, account_id, target_account_id, followers_count, created_at
- **Invite**: id, user_id, code, uses, max_uses, expires_at, disabled
- States User: unconfirmed -> confirmed ; pending -> approved ; enabled -> disabled
- States Account: active -> silenced | suspended | deleted ; suspended -> active
- `ACC-R01` A local username is required, unique, matches only letters, digits and underscores, is at most 30 characters and must not collide with a reserved name; remote usernames allow dots and dashes up to 2048 characters.
- `ACC-R02` A local profile limits the display name to 40 characters, the note to 500 characters and at most 4 custom fields, while federated input is hard-capped at 2048 characters per name and 20 kilobytes per note.
- `ACC-R03` Registration requires accepting the server rules, a valid email whose MX record is checked when DNS validation is enabled, a date of birth when a minimum age is configured, and silently rejects submissions that fill the honeypot website or confirm-password fields.
- `ACC-R04` The registration mode is open, approved or none; in approved mode a new user stays pending until staff approval and the instance may require an invite request text.
- `ACC-R05` An unconfirmed user is asked to confirm email, a pending user waits for approval and a disabled user cannot sign in; a user created already-disabled is not sent a confirmation email.
- `ACC-R06` A user may protect sign-in with TOTP two-factor authentication plus backup codes or with a WebAuthn security key.
- `ACC-R07` Suspending an account stamps suspended_at with a local or remote origin, creates a deletion request, stores a canonical hash of its email to block re-registration and terminates its streaming sessions.
- `ACC-R08` A suspended account is temporary while its deletion request exists and permanent without one; unsuspending clears suspended_at and the deletion request.
- `ACC-R09` An account deletion request schedules irreversible deletion 30 days after its creation, giving a suspended or self-deleted account a grace window before purge.
- `ACC-R10` Silencing stamps silenced_at and removes the account from public surfaces; silenced authors post unlisted at best and their follow attempts become requests.
- `ACC-R11` A locked account requires manual approval of every follower, and its statuses default to private visibility.
- `ACC-R12` A remote account must carry a unique ActivityPub URI and an inbox URL, and its record is considered stale after 1 day with routine background re-resolution at most weekly and a 6 hour fetch deadline.
- `ACC-R13` A user role has an ordering position; assigning a role equal or above the operator's own position is rejected, and a user cannot change the position of their own role.
- `ACC-R14` Migrating an account marks the profile moved_to the target, re-points local followers to the target and distributes Update and Move activities; a moved account refuses new follows.
- `ACC-R15` A profile link is only marked verified when the linked page links back to the account with a rel-me attribute.

**Stories:**
- `ACC-UC01` [P1] Visitor registers a local account (ACC-R03, ACC-R04, ACC-R05)
  - Given open registrations and a valid email, when the visitor signs up, then the user is created unconfirmed and must confirm the email before full use
  - Given approved registration mode, when the visitor signs up, then the account stays pending until staff approves
  - Given a submission filling the honeypot website field, when registration runs, then it is rejected as spam
- `ACC-UC02` [P1] Admin suspends an abusive account (ACC-R07, ACC-R08, ACC-R09)
  - Given a local account, when the admin suspends it, then suspended_at is set, a deletion request and a canonical email block exist and streaming sessions are killed
  - Given a suspended account whose deletion request was removed, when inspected, then it counts as permanently suspended
  - Given a suspended account, when the admin unsuspends it, then suspended_at clears and the deletion request is destroyed
- `ACC-UC03` [P1] User locks their profile (ACC-R11)
  - Given a locked account, when someone follows it, then a follow request is created awaiting the owner's approval
  - Given a locked account posting without explicit visibility, when the status is saved, then it is private
- `ACC-UC04` [P2] User migrates to another account (ACC-R14)
  - Given a valid target account, when migration runs, then the source profile is marked moved and followers are re-pointed to the target
  - Given a moved account, when a user tries to follow it, then the follow is refused
- `ACC-UC05` [P2] Admin grants a staff role (ACC-R13)
  - Given a moderator-positioned operator, when they try to assign a higher-positioned role, then the assignment is rejected
- `ACC-UC06` [P2] Remote actor record is refreshed (ACC-R12)
  - Given a remote account last resolved 2 days ago, when a fresh signature needs its key, then the account is re-fetched from its origin
- `ACC-UC07` [P3] User verifies ownership of a profile link (ACC-R15)
  - Given a profile field linking to a page that links back with rel-me, when verification runs, then the field is marked verified

## moderation (MOD) - Reports, staff strikes, appeals, suspension side effects, domain blocks and the admin action log.
- **Report**: id, account_id, target_account_id, status_ids, comment, category, rule_ids, action_taken_at, action_taken_by_account_id, assigned_account_id, uri, forwarded
- **ReportNote**: id, report_id, account_id, content
- **AccountWarning**: id, account_id, target_account_id, report_id, action, text, status_ids, overruled_at
- **Appeal**: id, account_id, account_warning_id, text, approved_at, approved_by_account_id, rejected_at, rejected_by_account_id
- **DomainBlock**: id, domain, severity, reject_media, reject_reports, obfuscate, public_comment, private_comment
- **AdminActionLog**: id, account_id, action, target_type, target_id, recorded_changes, created_at
- States Report: unresolved -> resolved | reopened
- States Appeal: pending -> approved | rejected
- `MOD-R01` A report's category is other, spam, legal or violation; providing rule ids forces the violation category and a report in any other category must not carry rule ids.
- `MOD-R02` A local report's comment is limited to 1000 characters, every referenced rule id must exist, and reporting a suspended or deleted account is rejected as not found.
- `MOD-R03` Statuses attached to a local user's report are filtered through that reporter's visibility before being stored, so a report cannot pin statuses the reporter could not see.
- `MOD-R04` Staff are notified about a new report only when the target account has no other unresolved report, so duplicate reports do not re-ping moderators.
- `MOD-R05` Resolving a report stamps action_taken_at and the acting staff account; unresolving clears both and marks the report unresolved again.
- `MOD-R06` A report with the forward flag whose target is remote is delivered as a Flag activity to the target's home inbox and to remote inboxes of accounts the reported statuses replied to.
- `MOD-R07` Strike actions are none, disable, mark_statuses_as_sensitive, delete_statuses, sensitive, silence and suspend in ascending severity, and a strike may carry custom text and attached statuses.
- `MOD-R08` A strike can be appealed only once and only within 20 days of its creation; the appeal text is limited to 2000 characters and ends either approved or rejected by staff.
- `MOD-R09` Suspending an account marks it suspended, creates a deletion request, stores a canonical hash of its email so the address cannot register again and kills the account's streaming sessions.
- `MOD-R10` Suspending a remote account locally rejects its outbound follows back to their targets before local cleanup runs.
- `MOD-R11` Suspending an account privatizes its media attachments, deletes its trend entries and unmerges its statuses from followers' home and list timelines; unsuspending re-merges and re-publishes them.
- `MOD-R12` A domain block is unique per domain with severity silence, suspend or noop plus independent reject_media and reject_reports flags; a suspend-severity block suspends every known account of the domain.
- `MOD-R13` A domain block may only be replaced by a strictly stronger one: suspend outranks silence which outranks noop, and flag changes cannot weaken reject_media or reject_reports coverage.
- `MOD-R14` Every staff action is recorded in the admin action log with actor, action, target and timestamp, and a report's history unions the log entries of the report, the target account, reported statuses and issued warnings.
- `MOD-R15` Statuses attached to a report keep deleted rows visible to staff through the discarded scope, so moderation retains reported content even after the author removes it.

**Stories:**
- `MOD-UC01` [P1] User reports an abusive account (MOD-R01, MOD-R02, MOD-R03)
  - Given a visible status and category spam, when the user files the report, then it is stored with the status ids attached
  - Given rule ids and no explicit category, when the user reports, then the category is forced to violation
  - Given a suspended target account, when the user reports it, then the report is rejected
- `MOD-UC02` [P1] Moderator resolves a report with a strike (MOD-R04, MOD-R05, MOD-R07)
  - Given an unresolved report, when the moderator resolves it, then action_taken_at and the acting account are recorded
  - Given a second report on the same target while one is open, when it is created, then staff are not notified again
- `MOD-UC03` [P1] Admin suspends an account as a moderation action (MOD-R09, MOD-R11)
  - Given a local account, when the admin suspends it, then its media become private, trends are dropped and its statuses leave followers' feeds
  - Given the suspension is undone, when unsuspend runs, then timelines are re-merged and media are public again
- `MOD-UC04` [P2] Sanctioned user appeals a strike (MOD-R08)
  - Given a strike issued 5 days ago, when the user appeals with a justification, then a pending appeal exists for staff review
  - Given a strike older than 20 days, when the user tries to appeal, then the appeal is rejected as too late
  - Given an appeal already rejected, when the user appeals the same strike again, then uniqueness validation rejects it
- `MOD-UC05` [P2] Admin blocks a hostile domain (MOD-R12, MOD-R13)
  - Given no existing block, when the admin suspends a domain, then all its known accounts become suspended
  - Given a silence block, when the admin tries to replace it with noop, then the weaker severity is rejected
- `MOD-UC06` [P3] Report forwards to the remote origin instance (MOD-R06)
  - Given the reporter enabled forwarding and the target is remote, when the report is created, then a Flag activity is delivered to the target's home inbox

## federation (FED) - ActivityPub federation - signed inbound processing, outbound delivery with retries, domain availability tracking and allowlist mode.
- **Keypair**: id, actor_id, actor_type, private_key, public_key
- **DomainAllow**: id, domain
- **UnavailableDomain**: id, domain, created_at
- **Relay**: id, inbox_url, follow_activity_id, state, direction
- **Instance**: id, domain, accounts_count, statuses_count
- States Relay: idle -> pending -> accepted | rejected ; accepted -> idle
- States UnavailableDomain: available -> unavailable -> available
- `FED-R01` Every inbound activity must carry a valid HTTP signature; a missing or invalid signature answers 401, a malformed header answers 400 and an unreachable key source answers 503.
- `FED-R02` An inbound payload larger than 1 megabyte is rejected with 413 before processing, and a Delete or Update activity whose actor is unknown is skipped silently with 202.
- `FED-R03` Activities are processed asynchronously after signature checks, and payloads whose attributed actor differs from the HTTP signer are honored only when the inner document carries a verified LD signature or integrity proof.
- `FED-R04` An activity attributed to a suspended or local account, or without a resolvable actor, is ignored after signature verification.
- `FED-R05` Outgoing activities are delivered per recipient inbox URL through a retrying worker with 16 attempts and a circuit breaker that opens after 10 consecutive failures.
- `FED-R06` A host failing deliveries on 7 distinct days is recorded as an unavailable domain and removed from outbound targeting; any successful delivery clears the record immediately.
- `FED-R07` In limited federation mode only domains present in the allow list may federate; otherwise domains with a suspend-severity block are refused inbound and outbound.
- `FED-R08` In authorized-fetch or limited federation mode, fetching public ActivityPub representations also requires a valid HTTP signature from a known actor.
- `FED-R09` Local actors hold a generated RSA keypair whose private key signs outbound deliveries and fetches and whose public key is published on the actor document for remote verification.
- `FED-R10` A private status distribution carries a followers-synchronization digest header unless the author has 25000 or more followers, letting receivers reconcile their follower copies.
- `FED-R11` A remote account whose public key fails verification is re-fetched once for a key refresh before the inbound activity is rejected, and repeated fetch failures trip the stoplight for 5 minutes.
- `FED-R12` Deleting a local account or suspending it distributes a signed Delete or Update activity to every inbox the account could reach.
- `FED-R13` A relay subscription transitions idle to pending on subscribing and to accepted or rejected on the remote answer; a bidirectional relay receives and sends, a broadcast relay only receives.
- `FED-R14` Instance-level activities such as forwarded reports are signed by the dedicated instance actor account instead of a user key.
- `FED-R15` Remote objects and accounts are fetched through a dereferencer that validates scheme and content type, and remote statuses keep untrusted remote interaction counters separately from locally verified counts.

**Stories:**
- `FED-UC01` [P1] Remote instance delivers a signed activity (FED-R01, FED-R02, FED-R03, FED-R04)
  - Given a correctly signed Create activity, when it arrives at the inbox, then it is accepted and queued for processing
  - Given an unsigned activity, when it arrives, then the inbox answers 401
  - Given a 2 megabyte payload, when it arrives, then the inbox answers 413 without processing
  - Given a relayed activity signed only by the relay, when it arrives, then it is processed as the relay actor only if the inner proof verifies
- `FED-UC02` [P1] Local status is distributed to remote followers (FED-R05, FED-R09, FED-R10)
  - Given followers on three remote inboxes, when a status posts, then one signed delivery is queued per inbox
  - Given a private status by an author under 25000 followers, when it distributes, then a followers-synchronization header is attached
- `FED-UC03` [P1] Delivery survives a flaky remote host (FED-R05, FED-R06)
  - Given a delivery failure, when the worker retries, then up to 16 attempts are made before the job is dropped from the queue
  - Given failures on 7 distinct days, when the tracker runs, then the domain is marked unavailable and stops receiving deliveries
  - Given one successful delivery, when it lands, then the failure record for that domain is cleared
- `FED-UC04` [P2] Admin restricts federation to an allowlist (FED-R07, FED-R08)
  - Given limited federation mode, when an activity from a non-allowed domain arrives, then it is refused
  - Given limited federation mode, when an unsigned fetch of a public status arrives, then it requires a signature
- `FED-UC05` [P2] Instance subscribes to a relay (FED-R13)
  - Given an idle relay, when the admin subscribes, then a Follow activity is sent and the state becomes pending
  - Given the relay accepts, when the Accept arrives, then the state becomes accepted and content flows per its direction
- `FED-UC06` [P3] Inbound actor key needs refreshing (FED-R11)
  - Given a signature that fails with the stored key, when verification runs, then the actor's key is refetched once and verification retried
  - Given repeated fetch failures, when another activity arrives, then the stoplight returns 503 without a new fetch

## Non-functional
- `NF01` Status text is validated in grapheme clusters with URLs rewritten to a fixed 23-character placeholder and mentions counted by their local part, capped at 500 characters.
- `NF02` Per-action rate limits are enforced per account through Redis-backed families for posting, following and reporting, in addition to HTTP request throttles such as 1500 authenticated API calls per 5 minutes.
- `NF03` Home timelines are materialized by fan-out-on-write into per-account feeds; posts by suspended authors skip fan-out entirely.
- `NF04` Status counters (replies, reblogs, favourites) and account counters are denormalized onto separate stat rows and updated transactionally on create and destroy.
- `NF05` Federation delivery is asynchronous and eventually consistent, queued per inbox URL with retries and per-domain availability tracking.
- `NF06` Status ids are time-ordered Snowflake identifiers so id ordering doubles as chronological ordering for pagination.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream mastodon/mastodon at commit c89a650f2d2fd306b3ab5778fbd959a78a02530d on branch main.
- `A02` Documented thresholds are the built-in defaults (500 characters, 4 attachments, 7500 follow threshold); operators can tune several of them through environment variables.
- `A03` Coverage targets the Rails backend and federation layer; client-facing REST endpoints are described as backend behavior, not web UI states.

## Constraints
- **team**: na: small core team plus a large contributor community
- **deadline**: na: continuous upstream development with periodic feature releases
- **budget_monthly**: na: self-hosted open-source project without dedicated infrastructure budget
- **infra_allowed**: ['PostgreSQL database', 'Redis cache and job queue', 'SMTP relay for email', 'S3-compatible media storage', 'Elasticsearch for search']
- **infra_forbidden**: ['Kubernetes as a hard runtime requirement', 'Proprietary hosted-only dependencies']

## Technical plan
- **backend**: Ruby on Rails monolith (Puma) with Sidekiq workers on Redis
- **database**: PostgreSQL for all domain state
- **cache_queue**: Redis for cache, rate limits and Sidekiq job queues
- **realtime**: separate Node.js streaming server pushing updates over websockets
- **federation**: ActivityPub over HTTP with per-actor RSA keypair signatures
- **storage**: local filesystem for media; S3-compatible storage supported
- **mail**: SMTP via ActionMailer with preview/tracking through Sidekiq
- `D01` Federation uses ActivityPub activities delivered to remote inbox URLs, signed with per-actor RSA keypairs.
  - because: FED-R09 and FED-R12 require signed deliveries and fetches; the open protocol avoids vendor lock-in between instances.
  - rejected: A proprietary federation protocol or a central relay as the only path.
  - accepted_loss: Delivery is asynchronous and eventually consistent (NF05).
  - revisit_when: Federation reliability targets demand synchronous delivery semantics.
- `D02` One Rails monolith serves API, federation, moderation and streaming-adjacent logic, with Sidekiq for async work.
  - because: A single deployable keeps account, status and federation state transactional and simple to operate.
  - rejected: Splitting domains into separately deployed services.
  - accepted_loss: Horizontal scaling is vertical-first; hot paths rely on denormalized counters (NF03, NF04).
  - revisit_when: Instance scale exceeds what a single Rails deployment can serve.
- `D03` Home timelines are materialized by fan-out-on-write into per-account feeds.
  - because: NF03 keeps timeline reads cheap at the cost of write amplification on popular posts.
  - rejected: Computing timelines per request from raw statuses.
  - accepted_loss: Every post writes feed rows for all followers.
  - revisit_when: Write load makes fan-out cost exceed read savings.
- `D04` A separate Node.js streaming server holds websocket connections and receives fan-out notifications from Rails.
  - because: The Rails request cycle cannot efficiently hold thousands of long-lived connections.
  - rejected: Serving websockets directly from Puma workers.
  - accepted_loss: One extra process to deploy and monitor.
  - revisit_when: A Rails-native streaming path becomes production-viable.

## Data model
- **Account**: id, username, domain, display_name, note, uri, url, inbox_url, locked, bot, silenced_at, suspended_at, suspension_origin, moved_to_account_id, protocol, memorial
  - moved_to_account_id -> Account (many-to-one)
- **User**: id, account_id, email, confirmed_at, unconfirmed_email, approved, disabled, role_id, invite_id, otp_required_for_login, webauthn_id
  - account_id -> Account (one-to-one)
  - role_id -> UserRole (many-to-one)
  - invite_id -> Invite (many-to-one)
- **UserRole**: id, name, permissions, position, highlighted
- **AccountDeletionRequest**: id, account_id, created_at
  - account_id -> Account (many-to-one)
- **AccountMigration**: id, account_id, target_account_id, followers_count, created_at
  - account_id -> Account (many-to-one)
  - target_account_id -> Account (many-to-one)
- **Invite**: id, user_id, code, uses, max_uses, expires_at, disabled
  - user_id -> User (many-to-one)
- **Keypair**: id, actor_id, actor_type, private_key, public_key
  - actor_id -> Account (many-to-one)
- **DomainAllow**: id, domain
- **UnavailableDomain**: id, domain, created_at
- **Relay**: id, inbox_url, follow_activity_id, state, direction
- **Instance**: id, domain, accounts_count, statuses_count
- **Report**: id, account_id, target_account_id, status_ids, comment, category, rule_ids, action_taken_at, action_taken_by_account_id, assigned_account_id, uri, forwarded
  - account_id -> Account (many-to-one)
  - target_account_id -> Account (many-to-one)
  - assigned_account_id -> Account (many-to-one)
  - action_taken_by_account_id -> Account (many-to-one)
- **ReportNote**: id, report_id, account_id, content
  - report_id -> Report (many-to-one)
  - account_id -> Account (many-to-one)
- **AccountWarning**: id, account_id, target_account_id, report_id, action, text, status_ids, overruled_at
  - account_id -> Account (many-to-one)
  - target_account_id -> Account (many-to-one)
  - report_id -> Report (many-to-one)
- **Appeal**: id, account_id, account_warning_id, text, approved_at, approved_by_account_id, rejected_at, rejected_by_account_id
  - account_id -> Account (many-to-one)
  - account_warning_id -> AccountWarning (many-to-one)
  - approved_by_account_id -> Account (many-to-one)
  - rejected_by_account_id -> Account (many-to-one)
- **DomainBlock**: id, domain, severity, reject_media, reject_reports, obfuscate, public_comment, private_comment
- **AdminActionLog**: id, account_id, action, target_type, target_id, recorded_changes, created_at
  - account_id -> Account (many-to-one)
- **Follow**: id, account_id, target_account_id, show_reblogs, notify, languages, uri
  - account_id -> Account (many-to-one)
  - target_account_id -> Account (many-to-one)
- **FollowRequest**: id, account_id, target_account_id, show_reblogs, notify, languages, uri
  - account_id -> Account (many-to-one)
  - target_account_id -> Account (many-to-one)
- **Block**: id, account_id, target_account_id, uri
  - account_id -> Account (many-to-one)
  - target_account_id -> Account (many-to-one)
- **Mute**: id, account_id, target_account_id, hide_notifications, expires_at
  - account_id -> Account (many-to-one)
  - target_account_id -> Account (many-to-one)
- **AccountDomainBlock**: id, account_id, domain
  - account_id -> Account (many-to-one)
- **List**: id, account_id, title, replies_policy
  - account_id -> Account (many-to-one)
- **ListAccount**: id, list_id, account_id, follow_id, follow_request_id
  - list_id -> List (many-to-one)
  - account_id -> Account (many-to-one)
  - follow_id -> Follow (many-to-one)
  - follow_request_id -> FollowRequest (many-to-one)
- **AccountPin**: id, account_id, target_account_id
  - account_id -> Account (many-to-one)
  - target_account_id -> Account (many-to-one)
- **Status**: id, account_id, text, spoiler_text, sensitive, visibility, language, reply, in_reply_to_id, in_reply_to_account_id, reblog_of_id, poll_id, conversation_id, uri, local, edited_at, deleted_at, ordered_media_attachment_ids, quote_approval_policy
  - account_id -> Account (many-to-one)
  - in_reply_to_account_id -> Account (many-to-one)
  - in_reply_to_id -> Status (many-to-one)
  - reblog_of_id -> Status (many-to-one)
  - conversation_id -> Status (many-to-one)
  - poll_id -> Poll (many-to-one)
- **StatusEdit**: id, status_id, account_id, text, spoiler_text, sensitive, poll_options, ordered_media_attachment_ids, media_descriptions, created_at
  - status_id -> Status (many-to-one)
  - account_id -> Account (many-to-one)
- **MediaAttachment**: id, account_id, status_id, type, file, thumbnail, remote_url, description, blurhash
  - account_id -> Account (many-to-one)
  - status_id -> Status (many-to-one)
- **Poll**: id, account_id, status_id, options, cached_tallies, multiple, hide_totals, expires_at, votes_count, voters_count
  - account_id -> Account (many-to-one)
  - status_id -> Status (many-to-one)
- **PollVote**: id, poll_id, account_id, choice
  - poll_id -> Poll (many-to-one)
  - account_id -> Account (many-to-one)
- **ScheduledStatus**: id, account_id, scheduled_at, params
  - account_id -> Account (many-to-one)
- **StatusPin**: id, account_id, status_id
  - account_id -> Account (many-to-one)
  - status_id -> Status (many-to-one)

## Contracts
- Contract `activitypub_inbox` [http] Remote Mastodon instance -> federation (ACC-R12, FED-R07, FED-R08)
  - idempotency: inbound activities are deduplicated by their ActivityPub URI before processing
- Contract `outbound_delivery` [job] federation -> Remote Mastodon instance (FED-R05, FED-R06, FED-R14)
  - idempotency: deliveries are queued per inbox URL so retries never duplicate an activity in-flight
  - on_failure: a retrying worker makes bounded attempts; hosts failing on 7 distinct days become unavailable domains
- Contract `status_fanout` [job] statuses -> federation -> relationships (STS-R14, STS-R15, REL-R06)
  - idempotency: fan-out writes are keyed by status id so reposts do not duplicate feed entries
  - on_failure: delivery failures retry per inbox URL and never roll back the locally committed status
- Contract `scheduled_status_publish` [job] statuses -> statuses (STS-R15)
  - idempotency: each scheduled status publishes once at its scheduled_at instant
  - on_failure: missed schedules are skipped; failures are logged per scheduled status record
- Contract `report_flag_forward` [job] moderation -> Remote Mastodon instance (MOD-R05, MOD-R06)
  - idempotency: a flagged report is forwarded once per target inbox and tracked by the forwarded flag
  - on_failure: forwarding retries until resolved; unresolved failures keep the report open for staff
- Contract `domain_block_fetch` [http] federation -> Remote Mastodon instance (FED-R08, FED-R12)
  - idempotency: fetches are cached per actor URI within their freshness window

---
Gate status: OK
