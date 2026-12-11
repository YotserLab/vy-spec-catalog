# Spec (generated; do not edit)

**Group scheduling app where an organizer creates a poll of candidate time slots and participants vote on the ones they can attend.**  (size S)

**Users:** organizer: Person who creates and manages the poll, may be a guest or a registered user in a space; participant: Invitee who votes on options, usually without an account; api_client: Integration acting as the space through an API key

**Scope:** create date or time polls with multiple candidate options; vote yes, no or if-need-be on options as a participant; poll lifecycle: open, close, schedule, cancel, soft delete; open-poll limits per tier with transaction-safe enforcement; per-participant edit tokens and per-invitee invite links

**Out of scope:** authentication providers and account management; spaces, teams and seat-based billing; calendar integrations and conferencing provider OAuth; comments, notifications and email delivery; licensing and self-hosted instance administration

## polls (PLL) - Lifecycle of scheduling polls and their candidate time options.
- **Poll**: id, title, description, location, conferencing, timeZone, displayTimeZone, floating, status, closedReason, kind, deadline, deleted, deletedAt, hideParticipants, hideScores, disableComments, requireParticipantEmail, allowTentativeVotes, muted, userId, spaceId, scheduledEventId, createdAt, updatedAt
- **Option**: id, startTime, duration, pollId, createdAt
- **ScheduledEvent**: id, pollId, start, end, timeZone, conferencing
- States Poll: open -> closed -> scheduled | canceled; deleted is a soft-delete flag orthogonal to status
- `PLL-R01` The poll kind is derived from its options, never chosen directly — if any option has duration greater than zero the poll is a time poll, otherwise it is a date poll.
- `PLL-R02` Timezone fields only apply to time polls — timeZone defaults to UTC when not provided, displayTimeZone is always null on date polls.
- `PLL-R03` Closing a poll is idempotent — closing an already closed poll returns it unchanged without overwriting closedReason, and a scheduled poll is final and never changes back.
- `PLL-R04` A poll with closedReason "auto" was closed by the scheduler, one closed manually keeps closedReason "manual" even if closed again later.
- `PLL-R05` Open polls auto-close when every option has ended — the end of an option is its startTime plus duration, or plus 24 hours for date options with zero duration.
- `PLL-R06` The auto-close scan never updates the poll updatedAt timestamp, so closing does not reset the inactivity clock used by inactive-poll deletion.
- `PLL-R07` Open-poll limits per tier apply only when billing is enabled — guest organizers get 1 open poll, hobby spaces get the free tier limit, pro spaces are unlimited.
- `PLL-R08` The limit check takes a transaction-scoped advisory lock keyed by user and space, so two concurrent creates can never both grab the last open-poll slot.
- `PLL-R09` Adopting guest polls into a space on sign-up is never blocked by the limit, so an organizer can end up over the limit but never loses existing polls.
- `PLL-R10` Deleting a poll is a soft delete that sets the deleted flag and deletedAt; the conditional update ensures two concurrent deletes record exactly one deletion event.
- `PLL-R11` Every lifecycle event (create, close, delete, schedule) writes a poll activity record and schedules a webhook dispatch in the same transaction.
- `PLL-R12` Finalizing a poll picks one winning option, optionally mints a conferencing link with the chosen provider, creates the scheduled event and moves the poll to the final scheduled status.

**Stories:**
- `PLL-UC01` [P1] Organizer creates a date poll with several candidate days (PLL-R01, PLL-R11)
  - Given options with zero duration, when the organizer creates the poll, then the poll kind is date and it appears as open
  - Given any option with a positive duration, when the poll is created, then the kind is time and timeZone defaults to UTC
- `PLL-UC02` [P1] Organizer closes a poll manually once voting is done (PLL-R03, PLL-R04)
  - Given an open poll, when the organizer closes it, then the status is closed with closedReason manual
  - Given an already closed poll, when close is called again, then nothing changes and the original closedReason is kept
- `PLL-UC03` [P1] Scheduler auto-closes polls whose options have all passed (PLL-R05, PLL-R06)
  - Given an open poll whose latest option ended yesterday, when the auto-close job runs, then the poll is closed with closedReason auto
  - Given a poll that still has one future option, when the job runs, then the poll stays open
- `PLL-UC04` [P2] Guest organizer hits the open-poll limit and is asked to upgrade (PLL-R07, PLL-R08)
  - Given a guest with one open poll, when they create another, then creation fails with the open poll limit error
  - Given two concurrent create requests for the last slot, when both commit, then exactly one succeeds
- `PLL-UC05` [P2] Organizer finalizes the poll picking the winning option (PLL-R12, PLL-R03)
  - Given a closed poll, when the organizer finalizes an option, then a scheduled event is created and the poll becomes scheduled
  - Given a scheduled poll, when anyone tries to close or reopen it, then the poll is returned unchanged
- `PLL-UC06` [P3] Organizer deletes a poll and concurrent deletes do not duplicate events (PLL-R10)
  - Given two simultaneous delete requests, when both finish, then exactly one deletion activity is recorded

## participation (PRT) - Participants, their votes on poll options, invites and response edit tokens.
- **Participant**: id, name, email, note, token, userId, pollId, locale, timeZone, createdAt
- **Vote**: id, participantId, optionId, pollId, type, createdAt, updatedAt
- **PollInvite**: id, pollId, email, name, token, openedAt, remindedAt, revokedAt, participantId, createdAt
- States PollInvite: pending -> opened -> responded | revoked -> reactivated (token rotated)
- `PRT-R01` Vote types are yes, no and ifNeedBe; the tentative ifNeedBe vote can only be cast when the poll has allowTentativeVotes enabled.
- `PRT-R02` Disabling tentative votes only blocks new tentative votes — existing ifNeedBe votes are kept and stay visible.
- `PRT-R03` Every participant write is rejected unless the poll status is open, enforced inside the transaction on the locked poll row — never only in the client.
- `PRT-R04` Each response gets a unique edit token of at least 32 CSPRNG alphanumeric characters minted by the application; the token alone grants edit access to that response without a session.
- `PRT-R05` A response created through an emailed invite takes the invite token, so the same link keeps working for edits.
- `PRT-R06` Invite revocation is always explicit when the host removes a pending invite — closing, scheduling or reopening the poll never revokes invites as a side effect.
- `PRT-R07` Deleting a response hard-deletes the participant row, which reverts the invite to pending with its token intact so the link can be used again.
- `PRT-R08` Re-inviting a revoked invitee reactivates the invite and rotates the token, so a leaked revoked token never regains access.
- `PRT-R09` An invite is only linked to a response when the invitee responds through their personal token link — a response through the generic poll link never claims the invite because a typed email is unverified.
- `PRT-R10` When requireParticipantEmail is enabled, participants must provide an email to submit a response; hideParticipants and hideScores control what voters can see of each other.

**Stories:**
- `PRT-UC01` [P1] Invitee votes on the options they can attend without creating an account (PRT-R01, PRT-R03, PRT-R04)
  - Given an open poll, when the invitee submits yes and no votes with their name, then a participant with an edit token is created
  - Given a closed poll, when the invitee tries to vote, then the write is rejected even if the form was open in their browser
- `PRT-UC02` [P1] Participant edits their response later through their personal link (PRT-R04, PRT-R05)
  - Given a response created through an invite, when the participant reopens the invite link, then they can edit their votes with the same token
- `PRT-UC03` [P2] Organizer disables tentative votes mid-poll (PRT-R01, PRT-R02)
  - Given a poll with existing ifNeedBe votes, when the organizer disables tentative votes, then old tentative votes remain visible but new ones are rejected
- `PRT-UC04` [P2] Organizer revokes an invite and later re-invites the same person (PRT-R06, PRT-R08)
  - Given a revoked invite, when the organizer re-invites the same email, then the invite is reactivated with a fresh rotated token
  - Given a revoked token, when someone opens the old link, then access is denied
- `PRT-UC05` [P3] Organizer deletes a bogus response and the invite becomes pending again (PRT-R07)
  - Given a responded invite, when the organizer deletes the response, then the invite returns to pending and its link works for a new response

## Non-functional
- `NF01` Voting writes lock the poll row inside the transaction, so a close or delete committing concurrently can never be overwritten by a vote.
- `NF02` Participant and invite tokens are application-minted CSPRNG alphanumeric strings of at least 32 characters, never database defaults.
- `NF03` Auto-close runs in small batches inside a time budget and re-checks the due condition per batch, so a reopened poll is never closed by a stale scan.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 4ce538c on main; coverage is partial (poll and voting core only).
- `A02` Tier names (guest, hobby, pro) are treated as opaque; exact pricing is out of scope.

## Constraints
- **team**: na: upstream open-source project (lukevella/rallly); no delivery team
- **deadline**: na: upstream open-source project; no delivery deadline
- **budget_monthly**: na: upstream open-source project; no hosting budget
- **infra_allowed**: ['Node.js hosting via Docker or serverless (upstream ships Vercel config)', 'PostgreSQL as the primary database through Prisma', 'Redis-compatible store (Upstash or self-hosted) for rate limiting', 'S3-compatible storage for uploaded assets']
- **infra_forbidden**: ['non-PostgreSQL primary database']

## Technical plan
- **framework**: Next.js App Router with tRPC procedures and React Query on the client
- **orm**: Prisma over PostgreSQL (driver adapter pg)
- **auth**: better-auth for user accounts, sessions and space API keys
- **cache**: Upstash Redis or self-hosted Redis for rate limiting (hono-rate-limiter)
- **storage**: S3-compatible object storage for user-uploaded assets
- **jobs**: email queue package for invite/notification mail; scheduled endpoint for auto-close
- `D01` Store polls, options, participants, votes and invites in PostgreSQL via Prisma, minting participant and invite tokens in application code.
  - because: NF02 and PRT-R04 require CSPRNG tokens of at least 32 chars that the database cannot default; constraints.infra_forbidden bans a non-PostgreSQL primary store.
  - rejected: Database-generated tokens or a separate session/token store
  - accepted_loss: Token entropy depends on application code correctness.
  - revisit_when: If authentication moves to a dedicated identity service.
- `D02` Enforce the open-poll write rule inside a row-locking transaction instead of client-side checks.
  - because: PRT-R03 and NF01 require every participant write to re-check poll status under concurrency.
  - rejected: Optimistic client-side status checks only
  - accepted_loss: Vote write throughput is bounded by row lock contention per poll.
  - revisit_when: If polls scale to vote rates where row locking becomes a bottleneck.
- `D03` Run auto-close as a batched scheduled scan that re-checks the due condition per batch.
  - because: PLL-R05, PLL-R06 and NF03 require bounded batches that never close a reopened poll from a stale scan.
  - rejected: A single unbounded sweep or one timer per poll
  - accepted_loss: Close latency is up to one scan interval.
  - revisit_when: If near-real-time close latency becomes a requirement.

## Data model
- **Poll**: id, title, description, location, conferencing, timeZone, displayTimeZone, floating, status, closedReason, kind, deadline, deleted, deletedAt, hideParticipants, hideScores, disableComments, requireParticipantEmail, allowTentativeVotes, muted, userId, spaceId, scheduledEventId, createdAt, updatedAt
  - pollId -> Option (one-to-many)
  - pollId -> Participant (one-to-many)
  - pollId -> PollInvite (one-to-many)
  - scheduledEventId -> ScheduledEvent (one-to-one)
- **Option**: id, startTime, duration, pollId, createdAt
  - pollId -> Poll (many-to-one)
  - optionId -> Vote (one-to-many)
- **ScheduledEvent**: id, pollId, start, end, timeZone, conferencing
  - pollId -> Poll (one-to-one)
- **Participant**: id, name, email, note, token, userId, pollId, locale, timeZone, createdAt
  - pollId -> Poll (many-to-one)
  - participantId -> Vote (one-to-many)
- **Vote**: id, participantId, optionId, pollId, type, createdAt, updatedAt
  - participantId -> Participant (many-to-one)
  - optionId -> Option (many-to-one)
  - pollId -> Poll (many-to-one)
- **PollInvite**: id, pollId, email, name, token, openedAt, remindedAt, revokedAt, participantId, createdAt
  - pollId -> Poll (many-to-one)
  - participantId -> Participant (many-to-one)

## Contracts
- Contract `vote-submission` [http] participation -> polls (PRT-R01, PRT-R02, PRT-R03, PRT-R04, PRT-R10)
  - idempotency: Votes upsert per participant/option under the poll row lock; edits reuse the same edit token (PRT-R04)
- Contract `poll-lifecycle-webhooks` [event] polls -> Webhook consumers (PLL-R03, PLL-R04, PLL-R10, PLL-R11)
  - idempotency: Each lifecycle event writes one activity record and schedules one webhook dispatch in the same transaction (PLL-R11)
  - on_failure: Webhook dispatch retries via the queue; poll state is already committed (PLL-R11)
- Contract `auto-close-scan` [job] Cron scheduler -> polls (PLL-R05, PLL-R06)
  - idempotency: Each batch re-checks the due condition; closedReason 'auto' marks scheduler closes (PLL-R04, PLL-R06)
  - on_failure: A failed batch aborts and the next scheduled run resumes; reopened polls are never closed by a stale scan (PLL-R06)
- Contract `invite-emails` [queue] participation -> Email provider (PRT-R05, PRT-R06, PRT-R07, PRT-R08, PRT-R09)
  - idempotency: Invite links are single-token; revocation and re-invite rotate the token (PRT-R06, PRT-R08)
  - on_failure: Email queue retries failed sends; invite state persists independently of delivery (PRT-R05)
- Contract `poll-finalization` [http] polls -> Conferencing provider (PLL-R03, PLL-R12)
  - idempotency: Finalizing is terminal; a scheduled poll never reopens (PLL-R03, PLL-R12)
- Contract `vote-screen` [screen] Voting web page -> participation -> polls (PRT-R03, PLL-R01, PLL-R07)

---
Gate status: OK
