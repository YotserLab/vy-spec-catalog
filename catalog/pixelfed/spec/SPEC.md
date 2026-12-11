# Spec (generated; do not edit)

**Federated photo-sharing server where local users post media albums and stories, build follow relationships and curate content across ActivityPub instances.**  (size M)

**Users:** user: Registered local account holder who posts, follows, filters and reports; admin: Local staff account flagged is_admin who moderates users, content and domains; remote_actor: Federated account on another instance whose actions arrive as signed ActivityPub activities; visitor: Unauthenticated reader of public content

**Scope:** post lifecycle: media albums, captions, visibility, replies, shares, edits and polls; stories: upload, compose canvas, 24 hour expiry, carousel distribution, views, replies and reactions; relationships: follows, follow requests, blocks, mutes and relationship counters; account lifecycle: registration modes, username and email rules, private profiles, deletion delay and migration; moderation: reports, modlog, domain blocks, shadow filters, media blocklist and hashtag curation; federation: signed inbox processing, outbound delivery circuit breaker and remote follow handshake

**Out of scope:** frontend screens for web and mobile apps; groups and circles beyond entity presence; direct message internals beyond report eligibility; import pipelines, export formats and OAuth client management beyond revocation on deletion; streaming, live video and loops beyond status type presence; trends ranking internals and recommendation algorithms beyond banned hashtag lists

## posts (PST) - Post lifecycle - media albums, captions, visibility, replies, shares, edits, polls and entity limits.
- **Status**: id, profile_id, caption, rendered, type, scope, visibility, in_reply_to_id, in_reply_to_profile_id, reblog_of_id, reply, is_nsfw, cw_summary, comments_disabled, likes_count, reblogs_count, reply_count, local, uri, object_url, edited_at, deleted_at
- **Media**: id, profile_id, status_id, mime, media_path, cdn_url, filter_class, caption, license, order, is_nsfw, processed_at
- **StatusEdit**: id, status_id, caption, created_at
- **Poll**: id, status_id, profile_id, poll_options, cached_tallies, multiple, hide_totals, expires_at, votes_count
- **PollVote**: id, poll_id, profile_id, choice
- **Like**: id, profile_id, status_id
- **Hashtag**: id, name, slug, is_banned, is_nsfw, can_trend
- States Status: published -> deleted
- States Media: uploaded -> processed -> attached
- States Poll: open -> expired
- `PST-R01` A post's visibility is one of public, unlisted, private or direct.
- `PST-R02` A post's type is one of text, photo, photo:album, video, video:album, photo:video:album, share, reply, story, story:reply, story:reaction, story:live or loop.
- `PST-R03` A post requires at least one media attachment and holds at most 4; every attachment must belong to the author, be unattached to another status and not bound to a direct message.
- `PST-R04` Each media file is limited to the configured photo size (default 15000KB), must match an allowed mime type (default jpeg, jpg, png, gif), and avatars are limited to 2000KB.
- `PST-R05` A caption is limited to 500 characters, a bio to 125 characters and a display name to 30 characters.
- `PST-R06` A post may carry at most 20 mentions, 60 hashtags and 5 links.
- `PST-R07` The combined mime types of an album must resolve to a supported composition such as photo, video or photo:album; an unresolvable mix is rejected with an invalid album error.
- `PST-R08` Replying to a post with comments disabled is rejected, and replying to a post whose author blocked the replier is rejected.
- `PST-R09` A reply's visibility is clamped so it is never more public than its parent's scope.
- `PST-R10` A share is a post of type share pointing at the original; creating it is idempotent per profile and target, and sharing a migrated author's post is rejected.
- `PST-R11` Only the author may edit or delete a post; deletion is a soft delete, each significant edit is stored as a status edit and stamps edited_at.
- `PST-R12` A post's public thumbnail is served only from non-sensitive media on public or unlisted posts; everything else resolves to a placeholder no-preview image.
- `PST-R13` Like, reblog and reply counters are denormalized onto the post row as likes_count, reblogs_count and reply_count.
- `PST-R14` A remote parent's reply reference uses its object id, never its permalink, so replies stay attached to the thread on other implementations.
- `PST-R15` A poll on a post records per-profile votes, supports single or multiple choice and hidden totals, and closes to new votes after its expiry.

**Stories:**
- `PST-UC01` [P1] User publishes a photo album post (PST-R03, PST-R04, PST-R05, PST-R07)
  - Given 3 owned unprocessed-to-processed media ids and a caption under the limit, when the user posts, then the album is saved as photo:album
  - Given 5 media ids, when the user posts, then only up to the album limit are attached or the request is rejected
  - Given a media id owned by another profile, when the user posts, then the request is rejected as invalid media
  - Given an attachment already bound to a status, when the user posts, then the request is rejected
- `PST-UC02` [P1] User replies to a post (PST-R08, PST-R09, PST-R14)
  - Given a public post, when the user replies with private visibility, then the reply is stored threaded under it
  - Given a post with comments disabled, when the user replies, then it is rejected with a comments-disabled error
  - Given a reply to a remote post, when it is saved, then the parent reference uses the parent's object id
  - Given the parent author blocked the replier, when they reply, then it is rejected
- `PST-UC03` [P1] User shares a post to followers (PST-R10)
  - Given a shareable post, when the user shares it twice, then a single share status exists and fan-out ran once
  - Given a post by a migrated account, when the user shares it, then the share is rejected
- `PST-UC04` [P2] Author edits a published post (PST-R11)
  - Given an owned post, when the author changes its caption, then a status edit is recorded and edited_at is stamped
  - Given another account, when they try to edit the post, then access is denied
- `PST-UC05` [P2] Reader sees media respecting sensitivity (PST-R12)
  - Given a public post with non-sensitive images, when its thumbnail is requested, then the media preview is served
  - Given a sensitive or private post, when its thumbnail is requested, then the no-preview placeholder is served
- `PST-UC06` [P3] User attaches a poll to a post (PST-R15)
  - Given a poll with options and an expiry, when the post publishes, then profiles can vote until the poll expires
  - Given an expired poll, when a profile votes, then the vote is rejected

## stories (STR) - Ephemeral stories - upload, composed canvas, 24 hour expiry, carousel distribution, views, replies and reactions.
- **Story**: id, profile_id, type, mime, path, duration, size, local, remote_url, active, can_reply, can_react, bearcap_token, expires_at
- **StoryView**: id, story_id, profile_id, created_at
- States Story: active -> expired | deleted
- `STR-R01` A story accepts jpeg or png images and mp4 video up to the configured photo size limit (default 15000KB), allows a duration of 0 to 30 seconds defaulting to 3, and expires 1440 minutes after creation.
- `STR-R02` A profile may hold at most 20 active unexpired stories; publishing a 21st is rejected.
- `STR-R03` A composed story canvas must be exactly 1080 by 1920 pixels and carries at most 4 overlays of type text, mention, url or hashtag with at most 250 characters of content each.
- `STR-R04` Publishing a story requires explicit can_reply and can_react flags that gate whether followers may reply or react to the story.
- `STR-R05` A viewer's story carousel lists active stories only from profiles they follow plus their own; unfollowing removes the author from the viewer's carousel index.
- `STR-R06` Fetching a story past its expiry returns 404 even to followers, and each view is recorded per profile.
- `STR-R07` Story media is served behind a per-story random access token so unpublished storage paths cannot be guessed.
- `STR-R08` Stories exist only while the instance stories flag is enabled; when disabled every story endpoint returns 404.
- `STR-R09` A published local story is fanned out to followers as a federated Story activity, and remote stories are stored with their declared published and expiresAt times.
- `STR-R10` Story replies and reactions on remote stories are delivered to the story author's inbox through the story pipelines.
- `STR-R11` The owner's own stories always appear seen in their carousel, and a viewer's seen flag is cached for 24 hours.

**Stories:**
- `STR-UC01` [P1] User publishes an ephemeral story (STR-R01, STR-R02, STR-R04)
  - Given a jpeg under the size limit, when the user publishes, then the story is active for 1440 minutes with the chosen duration
  - Given 20 active stories, when the user adds another, then the daily limit rejects it
  - Given a publish request without can_reply and can_react, when it is submitted, then validation fails
- `STR-UC02` [P1] Follower watches a story in the carousel (STR-R05, STR-R06, STR-R11)
  - Given the viewer follows the author, when the carousel loads, then the author's unexpired stories appear
  - Given an expired story, when the viewer opens it, then the request returns 404
  - Given the author's own view, when the carousel loads, then their stories are marked seen
- `STR-UC03` [P2] User composes a story with overlays (STR-R03)
  - Given a 1080 by 1920 canvas with 3 text overlays, when the user publishes, then the story is stored with the overlay metadata
  - Given 5 overlays, when the user publishes, then validation rejects the request
- `STR-UC04` [P2] Remote story is federated to followers (STR-R09, STR-R10)
  - Given a new local story, when fan-out runs, then a Story activity is delivered to follower inboxes
  - Given a remote story activity, when it is processed, then the story is stored with its declared expiry
- `STR-UC05` [P3] User replies to a story (STR-R04, STR-R10)
  - Given a story with can_reply enabled, when the follower replies, then the reply is delivered to the author
  - Given a story with can_reply disabled, when the follower replies, then the reply is rejected

## relationships (REL) - Follows, follow requests, blocks, mutes and the counters and filters derived from them.
- **Follower**: id, profile_id, following_id, local_profile
- **FollowRequest**: id, follower_id, following_id, activity
- **UserFilter**: id, user_id, filterable_id, filterable_type, filter_type
- **Relationship**: profile_id, target_profile_id, following, followed_by, blocking, muting
- States FollowRequest: pending -> accepted | removed
- `REL-R01` An account cannot follow itself, a deleted-status profile, a migrated account or a profile on an instance-banned domain, and following an account that blocked the actor is rejected.
- `REL-R02` Following a local public account creates a follower row immediately; following a private local account creates a follow request awaiting the target's approval.
- `REL-R03` Following any remote account creates a follow request that materializes into a follower row only when the remote sends an Accept.
- `REL-R04` A profile may hold at most 7500 outgoing follows; exceeding the cap rejects the follow.
- `REL-R05` Follows and follow requests are deduplicated per follower-following pair; re-following an existing relationship returns the current state without duplicating rows.
- `REL-R06` Unfollowing deletes the follower row, or the pending follow request when no follow exists, and a remote target additionally receives an Undo activity.
- `REL-R07` Blocking an account deletes follows in both directions, recounts both profiles' counters, removes the blocked account's notifications to the blocker and stores one user filter row for the pair.
- `REL-R08` An account cannot block or mute itself, a migrated account or an admin; an account holds at most 200 blocks and 500 mutes.
- `REL-R09` Muting stores a per-user filter that hides the muted account's content from the muter's feeds without notifying or unfollowing the target.
- `REL-R10` Blocks and mutes share a single filter table keyed by user, filterable and filter_type, so one pair can hold both a block and a mute.
- `REL-R11` Follower and following counters are denormalized on the profile rows and recounted whenever a relationship changes.
- `REL-R12` Follow, share and similar actions are gated by role permissions such as can-follow when the user carries role assignments.
- `REL-R13` Remote follows and unfollows send signed Follow or Undo activities to the target's shared inbox, falling back to its inbox, when remote follows are enabled.
- `REL-R14` An approved follow request converts into a follower row and the request is consumed; a rejected or un-followed request is simply removed.
- `REL-R15` A private account's followers list is populated only through its own approvals, and its profile audience resolves to private.

**Stories:**
- `REL-UC01` [P1] User follows another account (REL-R01, REL-R02, REL-R03, REL-R04, REL-R05)
  - Given a local public target, when the user follows, then a follower row is created and counts update
  - Given a local private target, when the user follows, then a follow request is created instead
  - Given a remote target, when the user follows, then a follow request waits for the remote Accept
  - Given the user already follows the target, when they follow again, then the existing relationship is returned
  - Given the target blocked the user, when the user tries to follow, then it is rejected
- `REL-UC02` [P1] Private account approves a follow request (REL-R02, REL-R14)
  - Given a pending request, when the target approves, then a follower row is created and the request is consumed
  - Given a pending request, when the source unfollows, then the request is removed
- `REL-UC03` [P1] User blocks a harassing account (REL-R07, REL-R08, REL-R11)
  - Given mutual follows, when the user blocks the target, then both follows are removed and counters are recounted
  - Given an admin target, when the user tries to block, then it is rejected
  - Given 200 existing blocks, when the user blocks one more, then the limit rejects it
- `REL-UC04` [P2] User mutes an account (REL-R08, REL-R09)
  - Given an account, when the user mutes it, then its content leaves the muter's feeds while follows remain
  - Given a migrated account, when the user tries to mute, then it is rejected
- `REL-UC05` [P2] Remote follow handshake completes (REL-R03, REL-R13, REL-R14)
  - Given a remote target and remote follows enabled, when the user follows, then a signed Follow is delivered to the target's shared inbox
  - Given a pending remote request, when the Accept arrives, then the request becomes a follower row
  - Given the user unfollows a remote target, when the action runs, then an Undo activity is delivered

## accounts (ACC) - Registration, username and email rules, profile fields, privacy flags, role permissions, deletion delay and migration.
- **User**: id, profile_id, username, name, email, email_verified_at, status, is_admin, has_roles, delete_after, deleted_at
- **Profile**: id, user_id, username, name, bio, domain, remote_url, inbox_url, sharedInbox, is_private, public_key, private_key, status, delete_after, moved_to_profile_id, followers_count, following_count, statuses_count
- **AdminInvite**: id, code, max_uses, uses, expires_at
- States User: unverified -> verified ; active -> delete -> deleted ; active -> suspended -> active
- `ACC-R01` A username is required, unique and 2 to 30 characters of alphanumerics with at most one dash, period or underscore; it must start and end alphanumeric, must not end in .php, .js or .css, and must not be restricted or registration-blocked.
- `ACC-R02` An email is required, unique, validated against RFC, DNS and spoof checks, and rejected when it is on a banned or registration-block list.
- `ACC-R03` A password must be at least the configured minimum length (default 8) and confirmed; the age acceptance is required and a captcha is enforced on registration when enabled.
- `ACC-R04` When email verification enforcement is on, unverified users are blocked from account actions until the address is verified.
- `ACC-R05` The open-registration flag gates public signups, a maximum-user cap is enforced when enabled, and curated registration mode parks new accounts behind an admin review or invite code.
- `ACC-R06` Profile fields limit the display name to 30 characters and the bio to 125 characters.
- `ACC-R07` A private-profile account requires its own approval for every follower, and its federated audience resolves to private.
- `ACC-R08` Self-deletion marks the user and profile status delete with a delete_after timestamp one month ahead, erases the email and password immediately and revokes OAuth access and refresh tokens.
- `ACC-R09` A user whose status is delete, deleted, suspend or suspended cannot authenticate.
- `ACC-R10` After the delete_after date the deferred purge pipeline removes the account's data; until then the account is marked deleted but recoverable by staff.
- `ACC-R11` A remote profile stores its remote_url, inbox_url or sharedInbox and public key, while a local profile holds a hidden private key used to sign outbound activities.
- `ACC-R12` A profile with moved_to_profile_id is migrated and refuses new follows, blocks and mutes.
- `ACC-R13` An account flagged is_admin cannot be blocked, deleted or otherwise moderated.
- `ACC-R14` When a user carries role assignments, each action is gated by the matching role permission such as can-follow or can-share.
- `ACC-R15` Follower, following and status counters are denormalized on the profile row and refreshed when relationships or content change.

**Stories:**
- `ACC-UC01` [P1] Visitor registers a local account (ACC-R01, ACC-R02, ACC-R03, ACC-R05)
  - Given open registration, a unique valid username and email and confirmed password, when the visitor signs up, then the user and profile are created
  - Given a username with two separators, when registration validates, then it is rejected
  - Given a banned email domain, when registration validates, then it is rejected
  - Given curated registration with an invite code, when the visitor signs up, then the account is parked for review
- `ACC-UC02` [P1] User deletes their own account (ACC-R08, ACC-R09, ACC-R10)
  - Given a confirmed deletion, when it is submitted, then status becomes delete, delete_after is one month out and tokens are revoked
  - Given a deleted-status user, when they try to sign in, then authentication is blocked
  - Given delete_after has passed, when the purge pipeline runs, then the account's data is removed
- `ACC-UC03` [P1] User makes their profile private (ACC-R07)
  - Given a private profile, when someone follows it, then a follow request is created awaiting approval
  - Given a private profile's post, when its audience is computed, then it resolves to private
- `ACC-UC04` [P2] User migrates to another profile (ACC-R12)
  - Given a moved_to marker, when another user tries to follow, block or mute the profile, then each action is rejected
- `ACC-UC05` [P2] Unverified user is gated (ACC-R04)
  - Given verification enforcement and an unverified email, when the user calls a gated endpoint, then they are redirected or rejected until verified
- `ACC-UC06` [P3] Admin issues an invite (ACC-R05)
  - Given closed registration, when an admin creates an invite, then a code with usage and expiry limits exists for signup

## moderation (MOD) - Reports, the admin modlog, domain blocks, shadow filters, media blocklist and hashtag curation.
- **Report**: id, profile_id, user_id, object_id, object_type, reported_profile_id, type, message, admin_seen, not_interested, spam, nsfw, abusive, meta
- **ModLog**: id, user_id, object_id, object_uid, object_type, action, message, access_level, created_at
- **AdminShadowFilter**: id, item_type, item_id, created_by
- **Instance**: id, domain, unlisted, banned, auto_nsfw, delivery_failures, delivery_next_after, delivery_down_since, delivery_failed_at
- **MediaBlocklist**: id, sha256, type, active
- **AccountInterstitial**: id, user_id, type, item_type, item_id, read_at
- States Report: open -> seen
- `MOD-R01` A report targets a post or comment status, a direct message (only when the reporter is a conversation participant), a user profile or a group.
- `MOD-R02` A report type is one of spam, sensitive, abusive, underage, copyright, impersonation, scam or terrorism, and the free-text message is limited to 150 characters and HTML-escaped on storage.
- `MOD-R03` A user can file only one report per object, cannot report their own content, and a duplicate or self-report is acknowledged without creating a new record.
- `MOD-R04` Admin report notification by email is opt-in and only dispatched when the instance enables it.
- `MOD-R05` Every staff moderation action is written to the modlog with the acting admin, object uid, object type, action name and access level.
- `MOD-R06` Admin accounts are exempt from moderation: deleting, blocking or acting on an admin is rejected.
- `MOD-R07` An admin deletion marks the user and profile deleted with a one-month purge delay and removes the profile from public and network timelines immediately.
- `MOD-R08` A domain block carries severity noop, silence or suspend mapped to unlisted and banned flags; inbound activities from banned domains are dropped before processing.
- `MOD-R09` A shadow filter hides a profile's or item's content silently, applying restrictions without a visible moderation notice to the target.
- `MOD-R10` A media blocklist stores hashes of banned media so reuploads of flagged content can be detected and refused.
- `MOD-R11` Banned, non-trending and nsfw hashtag lists keep curated tags off trending surfaces; banned tags are excluded from discovery entirely.
- `MOD-R12` An interstitial notice of type post.cw, post.unlist, post.removed or post.autospam attaches to a post and stays unread until the author acknowledges it.
- `MOD-R13` User-generated spam signals feed an autospam detector whose custom tokens flag suspicious accounts for review.
- `MOD-R14` An instance may auto-flag media from a domain as nsfw through the auto_nsfw domain flag.
- `MOD-R15` A not-interested flag on a report records negative preference feedback rather than a violation.

**Stories:**
- `MOD-UC01` [P1] User reports abusive content (MOD-R01, MOD-R02, MOD-R03)
  - Given a visible post and type abusive, when the user files the report, then a report row is stored with escaped message
  - Given a second report on the same object, when the user submits, then it is acknowledged without a new record
  - Given the user's own post, when they report it, then no report is created
  - Given a DM reported by a non-participant, when submitted, then it is rejected as not found
- `MOD-UC02` [P1] Admin deletes an abusive account (MOD-R05, MOD-R06, MOD-R07)
  - Given a non-admin user, when the admin deletes it, then status is delete, purge is scheduled one month out and the profile leaves public timelines
  - Given an admin target, when another admin tries to delete it, then the action is rejected
  - Given any moderation action, when it completes, then a modlog entry records actor, object and action
- `MOD-UC03` [P2] Admin blocks a hostile domain (MOD-R08)
  - Given severity suspend, when the admin creates the domain block, then the domain is banned and its inbound activities are dropped
  - Given severity silence, when the block is stored, then the domain is unlisted without being banned
- `MOD-UC04` [P2] Admin shadow-filters a spammer (MOD-R09)
  - Given a profile item, when the admin shadow-filters it, then its content is hidden without a visible notice to the target
- `MOD-UC05` [P2] Admin curates hashtag discovery (MOD-R11)
  - Given a hashtag marked banned, when trending is computed, then it is excluded from trending surfaces
  - Given a hashtag marked non-trending, when discovery runs, then it stays out of trending but remains usable
- `MOD-UC06` [P3] Flagged media cannot be reuploaded (MOD-R10)
  - Given a media hash on the blocklist, when a user uploads the same content, then the upload can be detected and refused

## federation (FED) - ActivityPub federation - signature-gated inboxes, typed processing queues, outbound delivery circuit breaker and remote follow handshake.
- **Instance**: id, domain, unlisted, banned, auto_nsfw, delivery_failures, delivery_timeout, delivery_next_after, delivery_down_since, delivery_failed_at
- **ActorKey**: id, profile_id, key_id, public_key
- **InstanceActor**: id, inbox_url, public_key
- States Instance: closed -> failing -> open -> half_open -> closed ; failing -> failed -> half_open
- `FED-R01` Inbox endpoints require federation enabled and a parsable HTTP signature; unsigned or unparsable requests answer 401 before any payload is read.
- `FED-R02` An inbound payload without an activity id is ignored, and activities whose id domain is instance-banned are dropped silently before dispatch.
- `FED-R03` Inbound work is dispatched onto typed queues by kind: Follow and Accept to the follow queue, Delete routed to inbox, delete or story queues by object type, and everything else to the high or shared queues.
- `FED-R04` A Delete activity fast-paths only when the target Person remote_url or Tombstone object id is already known locally; otherwise it is acknowledged without dispatch.
- `FED-R05` Outbound activities are delivered as signed POSTs to each recipient's shared inbox falling back to its inbox_url, signed by the local actor's private key.
- `FED-R06` Per-host delivery health counts consecutive failures; reaching 5 marks the host for exponential backoff doubling from 1 hour up to a 24 hour ceiling.
- `FED-R07` A host continuously down for over 7 days is marked permanently failed, and any response below HTTP 500, including 4xx, clears its failure state.
- `FED-R08` An inbound activity from a failed host revives it for a new probe at most once per 24 hours.
- `FED-R09` A host in backoff admits a single probe delivery so recovery can be detected before normal fan-out resumes.
- `FED-R10` Signed object fetches on protected endpoints are verified against the signing actor's stored or refetched public key.
- `FED-R11` A remote follow sends a signed Follow activity when remote follows are enabled, and a remote Accept converts the pending follow request into a follower row while an Undo removes it.
- `FED-R12` Webfinger and nodeinfo endpoints are toggleable and answer 404 when disabled.
- `FED-R13` Local actors keep a private key for signing outbound requests while remote profiles store the actor's public key for verification.
- `FED-R14` Local stories federate as Story activities, and remote story objects, views, replies and deletes travel on dedicated story pipelines.
- `FED-R15` A reply to a remote status references the parent's object id, never its permalink, so threading survives implementations that cannot resolve permalink URLs.

**Stories:**
- `FED-UC01` [P1] Remote instance delivers a signed activity (FED-R01, FED-R02, FED-R03)
  - Given a correctly signed Create activity, when it arrives at the inbox, then it is dispatched to the high queue
  - Given an unsigned request, when it arrives, then the inbox answers 401
  - Given a payload without an id, when it arrives, then it is ignored without dispatch
  - Given an activity from a banned domain, when it arrives, then it is dropped silently
- `FED-UC02` [P1] Local post fans out to remote followers (FED-R05, FED-R06)
  - Given followers on remote inboxes, when a post publishes, then one signed delivery is queued per inbox URL
  - Given a follower on a failing host, when the post publishes, then the delivery is skipped per the circuit breaker
- `FED-UC03` [P1] Delivery survives a flaky remote host (FED-R06, FED-R07, FED-R09)
  - Given 5 consecutive failures, when the next fan-out runs, then the host is skipped until its backoff expires
  - Given 7 days of continuous failure, when the tracker runs, then the host is marked permanently failed
  - Given a 4xx response, when delivery completes, then the failure state is cleared as a reachable answer
  - Given a host in backoff, when a probe slot opens, then one delivery may test the host
- `FED-UC04` [P1] Remote follow handshake completes (FED-R11, FED-R13)
  - Given remote follows enabled, when a local user follows a remote account, then a signed Follow goes to the target's shared inbox
  - Given a pending remote request, when the Accept arrives, then it becomes a follower row
  - Given the user unfollows, when the action runs, then an Undo is delivered
- `FED-UC05` [P2] Failed host revives on inbound traffic (FED-R08)
  - Given a permanently failed host, when a valid inbound activity arrives from it, then it is revived for a probe within its daily cooldown
- `FED-UC06` [P2] Remote story is delivered to followers (FED-R14)
  - Given a new local story, when fan-out runs, then a Story activity reaches follower inboxes
  - Given a remote story view or reply, when it arrives, then it is processed on the story pipeline

## Non-functional
- `NF01` Entity ids are Snowflake-style identifiers so id ordering doubles as chronological ordering.
- `NF02` Instance-tunable limits such as media size, album length, caption length and registration age live in cached configuration and can be changed by operators without code changes.
- `NF03` Federation work is dispatched onto typed queue channels (inbox, delete, story, follow, high, shared, low) so slow remote hosts do not block local processing.
- `NF04` Read-heavy projections such as accounts, statuses, relationships and story carousels are served through Redis-backed service caches invalidated on writes.
- `NF05` Outbound federation is bounded by a per-host circuit breaker that skips failing domains during fan-out.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream pixelfed/pixelfed at commit 665d9f9cc4fc63c842f7c89aa938befe212581ee on branch dev.
- `A02` Documented thresholds are the built-in defaults (15MB media, 4 per album, 500 character captions, 7500 follows, age 16); operators can tune most of them through environment variables.
- `A03` Coverage targets the Laravel backend and federation layer; client-facing endpoints are described as backend behavior, not app or web UI states.

## Constraints
- **team**: na: upstream community project maintained by Pixelfed contributors, no fixed delivery team
- **deadline**: na: continuous-release open-source project with no fixed deadline
- **budget_monthly**: na: self-hosted software; infrastructure cost is borne by each instance operator
- **infra_allowed**: ['MySQL/MariaDB database', 'Redis for cache and queues (database driver also supported)', 'local filesystem or S3-compatible storage for media', 'SMTP server for notifications and admin report emails', 'ActivityPub federation over HTTPS']
- **infra_forbidden**: ['databases other than MySQL/MariaDB', 'proprietary or SaaS-only dependencies']

## Technical plan
- **api**: Laravel PHP monolith with Eloquent models and API resources
- **db**: MySQL/MariaDB with Redis cache and database or Redis queue drivers via Horizon
- **federation**: ActivityPub over signed HTTPS inbox/outbox with per-host delivery health tracking
- **media**: local filesystem or S3-compatible storage with server-side image filters
- **ids**: Snowflake-style identifiers so id ordering doubles as chronological ordering (NF01)
- `D01` Single Laravel monolith covering API, federation and moderation
  - because: convention-over-config keeps a small team productive across many social features
  - rejected: microservices split per social domain
  - accepted_loss: all domains share one deployable unit and database
  - revisit_when: federation or media throughput requires dedicated workers
- `D02` Snowflake-style entity ids for chronological ordering
  - because: id ordering doubles as chronological ordering without a separate sort key (NF01)
  - rejected: auto-increment ids plus explicit created_at ordering
  - accepted_loss: ids are not gapless and embed timestamp bits
  - revisit_when: regulatory or UX needs require sequential public ids
- `D03` Federation fan-out with per-host delivery health and exponential backoff
  - because: remote instances are unreliable; consecutive failures back off and hosts down over 7 days are marked failed (FED-R06, FED-R07)
  - rejected: fire-and-forget delivery without health tracking
  - accepted_loss: failed hosts delay content propagation until recovery probes
  - revisit_when: federation scale demands a shared delivery network
- `D04` Laravel queues (database or Redis driver) for federation, media and notifications
  - because: fan-out and processing must not block web requests; Horizon supervises the workers
  - rejected: synchronous federation delivery inside the request cycle
  - accepted_loss: adds a queue worker process to every deployment
  - revisit_when: queue depth monitoring shows worker starvation

## Data model
- **User**: id, profile_id, username, name, email, email_verified_at, status, is_admin, has_roles, delete_after, deleted_at
  - profile_id -> Profile (one-to-one)
  - user_id -> ModLog (one-to-many)
  - user_id -> AccountInterstitial (one-to-many)
  - user_id -> UserFilter (one-to-many)
- **Profile**: id, user_id, username, name, bio, domain, remote_url, inbox_url, sharedInbox, is_private, public_key, private_key, status, delete_after, moved_to_profile_id, followers_count, following_count, statuses_count
  - user_id -> User (many-to-one)
  - moved_to_profile_id -> Profile (many-to-one)
  - profile_id -> Status (one-to-many)
  - profile_id -> Media (one-to-many)
  - profile_id -> Story (one-to-many)
  - profile_id -> Like (one-to-many)
  - profile_id -> PollVote (one-to-many)
  - profile_id -> StoryView (one-to-many)
  - profile_id -> Follower (one-to-many)
  - follower_id -> FollowRequest (one-to-many)
  - following_id -> FollowRequest (one-to-many)
  - profile_id -> ActorKey (one-to-many)
  - profile_id -> Relationship (one-to-many)
  - target_profile_id -> Relationship (one-to-many)
  - profile_id -> Report (one-to-many)
  - reported_profile_id -> Report (one-to-many)
- **AdminInvite**: id, code, max_uses, uses, expires_at
- **Instance**: id, domain, unlisted, banned, auto_nsfw, delivery_failures, delivery_timeout, delivery_next_after, delivery_down_since, delivery_failed_at
- **ActorKey**: id, profile_id, key_id, public_key
  - profile_id -> Profile (many-to-one)
- **InstanceActor**: id, inbox_url, public_key
- **Report**: id, profile_id, user_id, object_id, object_type, reported_profile_id, type, message, admin_seen, not_interested, spam, nsfw, abusive, meta
  - profile_id -> Profile (many-to-one)
  - reported_profile_id -> Profile (many-to-one)
- **ModLog**: id, user_id, object_id, object_uid, object_type, action, message, access_level, created_at
  - user_id -> User (many-to-one)
- **AdminShadowFilter**: id, item_type, item_id, created_by
  - created_by -> User (many-to-one)
- **MediaBlocklist**: id, sha256, type, active
- **AccountInterstitial**: id, user_id, type, item_type, item_id, read_at
  - user_id -> User (many-to-one)
- **Status**: id, profile_id, caption, rendered, type, scope, visibility, in_reply_to_id, in_reply_to_profile_id, reblog_of_id, reply, is_nsfw, cw_summary, comments_disabled, likes_count, reblogs_count, reply_count, local, uri, object_url, edited_at, deleted_at
  - profile_id -> Profile (many-to-one)
  - in_reply_to_id -> Status (many-to-one)
  - reblog_of_id -> Status (many-to-one)
  - status_id -> Media (one-to-many)
  - status_id -> StatusEdit (one-to-many)
  - status_id -> Poll (one-to-one)
  - status_id -> Like (one-to-many)
- **Media**: id, profile_id, status_id, mime, media_path, cdn_url, filter_class, caption, license, order, is_nsfw, processed_at
  - profile_id -> Profile (many-to-one)
  - status_id -> Status (many-to-one)
- **StatusEdit**: id, status_id, caption, created_at
  - status_id -> Status (many-to-one)
- **Poll**: id, status_id, profile_id, poll_options, cached_tallies, multiple, hide_totals, expires_at, votes_count
  - status_id -> Status (many-to-one)
  - profile_id -> Profile (many-to-one)
  - poll_id -> PollVote (one-to-many)
- **PollVote**: id, poll_id, profile_id, choice
  - poll_id -> Poll (many-to-one)
  - profile_id -> Profile (many-to-one)
- **Like**: id, profile_id, status_id
  - profile_id -> Profile (many-to-one)
  - status_id -> Status (many-to-one)
- **Hashtag**: id, name, slug, is_banned, is_nsfw, can_trend
- **Follower**: id, profile_id, following_id, local_profile
  - profile_id -> Profile (many-to-one)
  - following_id -> Profile (many-to-one)
- **FollowRequest**: id, follower_id, following_id, activity
  - follower_id -> Profile (many-to-one)
  - following_id -> Profile (many-to-one)
- **UserFilter**: id, user_id, filterable_id, filterable_type, filter_type
  - user_id -> User (many-to-one)
- **Relationship**: profile_id, target_profile_id, following, followed_by, blocking, muting
  - profile_id -> Profile (many-to-one)
  - target_profile_id -> Profile (many-to-one)
- **Story**: id, profile_id, type, mime, path, duration, size, local, remote_url, active, can_reply, can_react, bearcap_token, expires_at
  - profile_id -> Profile (many-to-one)
  - story_id -> StoryView (one-to-many)
- **StoryView**: id, story_id, profile_id, created_at
  - story_id -> Story (many-to-one)
  - profile_id -> Profile (many-to-one)

## Contracts
- Contract `api` [http] posts -> pixelfed web client -> pixelfed mobile apps (PST-R01, PST-R03, PST-R04, ACC-R05)
  - idempotency: creates validate unique constraints; share posts are idempotent per profile and target (PST-R10)
- Contract `activitypub-inbox` [http] remote ActivityPub instances -> federation (FED-R01, FED-R02, FED-R03, FED-R04)
  - idempotency: unsigned or unparsable requests are rejected; inbound work is deduplicated and dispatched onto typed queues (FED-R01, FED-R02, FED-R03)
- Contract `activitypub-outbox` [http] federation -> remote ActivityPub instances (FED-R05, FED-R06, FED-R07, FED-R08)
  - idempotency: signed POSTs target shared inbox with fallback; per-host delivery health gates retries (FED-R05)
- Contract `federation-delivery-queue` [queue] federation -> federation (FED-R03, FED-R06, FED-R07, FED-R09)
  - idempotency: activities are dispatched once per recipient host; failed hosts enter exponential backoff
  - on_failure: 5 consecutive failures mark the host for backoff; hosts down over 7 days are permanently failed (FED-R06, FED-R07)
- Contract `story-fanout` [queue] stories -> federation (STR-R06, STR-R09, STR-R10)
  - idempotency: a published local story fans out once as a Story activity; remote stories deduplicate by object id
  - on_failure: failed deliveries follow the federation backoff rules; expired stories return 404 (STR-R06, STR-R09)
- Contract `media-processing` [job] posts -> posts (PST-R04, PST-R07, PST-R12)
  - idempotency: processed_at marks completed media; reprocessing only happens for unprocessed attachments
  - on_failure: media failing validation is rejected before storage; processing errors leave processed_at unset for retry
- Contract `admin-report-email` [job] moderation -> SMTP server (MOD-R04, MOD-R05)
  - idempotency: one notification per report when admin email alerts are enabled (MOD-R04)
  - on_failure: mail failures are queued and retried; reports remain visible in the admin queue regardless

---
Gate status: OK
