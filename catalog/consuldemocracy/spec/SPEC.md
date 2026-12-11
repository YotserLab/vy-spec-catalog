# Spec (generated; do not edit)

**Consul Democracy is an open-source citizen participation platform where verified residents propose ideas, debate, vote in polls and participatory budgets, and organizations moderate content.**  (size L)

**Users:** visitor: Unauthenticated visitor who can read public published content; participant: Registered citizen who comments, proposes, votes and follows when verification level allows; moderator: Staff member who reviews flags, hides content, ignores flags and blocks users; administrator: Staff member who manages budgets, polls, phases, users, geozones and organizations; valuator: Assigned evaluator who reviews budget investments and writes valuation comments

**Scope:** proposals lifecycle: drafts, publishing, voting scores, editing limits, retirement; polls: online questions with geozone restrictions, physical booths, officers, ballots, recounts; budgets: phased process, investments, valuators, knapsack/approval ballots; comments: threaded voting comments with confidence score, valuation comments and hiding; participants: three-level civic verification, geozones, official positions, erasure; moderation: polymorphic flags, hide/restore, flag review, author blocking, activity log; organizations: verified multi-tenant lifecycle and per-tenant settings

**Out of scope:** debates, meetings, pages, documents, milestones detail and other secondary modules beyond cited shared concerns; legislation processes detail beyond commentable types; admin UI screens, cells, presenters and frontend rendering; census provider integrations internals and SMS/letter gateway transports; GraphQL schema details and email template rendering

## proposals (PRP) - Proposal lifecycle - drafts and published proposals, voting with confidence and hot scores, editing limits, retirement and notifications.
- **Proposal**: id, title, description, summary, author_id, responsible_name, geozone_id, published_at, retired_at, retired_reason, retired_explanation, hidden_at, cached_votes_up, cached_votes_down, cached_votes_total, confidence_score, hot_score, comments_count, selected, code
- States Proposal: visible -> hidden
- `PRP-R01` Proposals are soft-deleted via hidden_at (acts_as_paranoid); hidden proposals are excluded from public scopes but kept with_hidden for moderation.
- `PRP-R02` A proposal is a draft while published_at is nil and published once set; drafts are excluded from public listings.
- `PRP-R03` Proposal titles require a translation with length between 4 and title_max_length; description has a maximum length and summary is required.
- `PRP-R04` A responsible_name (6 to responsible_name_max_length characters) is required unless the skip_verification setting is enabled.
- `PRP-R05` Terms of service acceptance is validated on create and cannot be nil.
- `PRP-R06` Voting uses acts_as_votable up/down votes cached on the proposal; register_vote only accepts votes from level_two_or_three_verified users on non-archived proposals.
- `PRP-R07` Proposals older than the archived_proposals_date_limit setting are archived and no longer votable.
- `PRP-R08` confidence_score equals (up - down) * (up / total) * 100 and hot_score averages daily vote score over a configurable period; both are recalculated before save.
- `PRP-R09` A proposal is editable only by its author and only while total_votes is at most max_votes_for_proposal_edit.
- `PRP-R10` Authors can retire a published proposal by setting retired_at with a retired_reason from a fixed set (duplicated, started, unfeasible, done, other) and a translated retired_explanation.
- `PRP-R11` Retired proposals are listed under the retired scope and can be filtered by retired_reason; retired proposals keep their votes and comments.
- `PRP-R12` A proposal code is generated as prefix-YYYY-MM-id using the proposal_code_prefix setting.
- `PRP-R13` Proposal votes count towards success when cached_votes_up reaches votes_for_proposal_success; successful proposals are exposed via the successful scope.
- `PRP-R14` Proposals can be marked selected by administrators for featuring and carry geozone, tags, SDG relations, milestones and media through shared concerns.
- `PRP-R15` Creating or publishing a proposal notifies followers and subscribed users through Notifiable and ProposalNotification records.

**Stories:**
- `PRP-UC01` [P1] Verified participant publishes a proposal (PRP-R02, PRP-R03, PRP-R04, PRP-R05)
  - Given a level-two verified user, when they submit a proposal with title, summary, description, responsible_name and ToS acceptance, then it is created as draft until published_at is set
  - Given the same user without verification when skip_verification is disabled, when they omit responsible_name, then validation fails
- `PRP-UC02` [P1] Citizens vote on proposals (PRP-R06, PRP-R07, PRP-R08, PRP-R13)
  - Given a published non-archived proposal, when a level-two-or-three verified user votes up, then cached_votes_up increments and confidence_score and hot_score are recalculated
  - Given an unverified user, when they try to vote, then the vote is silently rejected
  - Given a proposal with cached_votes_up at votes_for_proposal_success, when listed, then it appears in the successful scope
- `PRP-UC03` [P2] Author retires a proposal (PRP-R10, PRP-R11)
  - Given an author with a published proposal, when they retire it with reason done and an explanation, then retired_at and retired_reason are set and it appears under the retired filter
  - Given a retired proposal, when visitors browse open proposals, then it is excluded from not_retired listings
- `PRP-UC04` [P2] Edit window closes after enough votes (PRP-R09)
  - Given a proposal with total_votes above max_votes_for_proposal_edit, when the author tries to edit, then editing is denied even for the author

## polls (POL) - Polls attached to any resource - online questions with geozone restrictions, physical booths with officers and shifts, ballots, recounts and results.
- **Poll**: id, name, summary, description, starts_at, ends_at, published, hidden_at, related_type, related_id, budget_id, geozone_restricted, author_id
- **Question**: poll_id, title, question_type
- **Answer**: question_id, title, answers_count
- **Booth**: name
- **BoothAssignment**: poll_id, booth_id
- **Officer**: name
- **OfficerAssignment**: booth_assignment_id, officer_id
- **Shift**: booth_assignment_id, starts_at, ends_at
- **Ballot**: booth_assignment_id
- **Voter**: poll_id, user_id, origin
- **WebVote**: poll_id, user_id, answers
- **Recount**: booth_assignment_id, confirmed_at
- States Poll: draft -> published
- States BoothAssignment: open -> closed
- `POL-R01` Polls are soft-deleted via hidden_at and translated (name, summary, description) with name required.
- `POL-R02` A poll requires starts_at and ends_at with starts_at <= ends_at; on create both must be in the future and started dates cannot be moved into the past.
- `POL-R03` Only one non-public (related-scoped) poll may overlap in time per related resource; public polls (no related) are exempt.
- `POL-R04` Poll lifecycle is derived from time: current when now is between starts_at and ends_at, expired after ends_at, recounting for one week after expiry.
- `POL-R05` answerable_by requires a level_two_or_three_verified user, a current poll and, when geozone_restricted, membership of one of the poll's geozones.
- `POL-R06` A user can vote a poll once; Poll::Voter records the vote origin as web or booth and duplicate votes are rejected via not_voted_by.
- `POL-R07` Budget polls cannot be answered online by users who already cast an offline budget ballot.
- `POL-R08` Poll questions have types (e.g. single/multiple choice) with answers belonging to each question and answer counts tracked.
- `POL-R09` Physical voting is organized in Booths linked to polls via BoothAssignments, each with Officers, Shifts and Ballots recording paper votes.
- `POL-R10` PartialResults per booth assignment feed poll results; Recounts are opened after expiry and confirmed after one month (recounts_confirmed).
- `POL-R11` Polls can be restricted to geozones through geozones_polls; restricted polls sort higher for eligible users in listings.
- `POL-R12` Polls support comments through the shared commentable mechanism and belong optionally to a Budget.

**Stories:**
- `POL-UC01` [P1] Verified citizen answers a poll online (POL-R05, POL-R06)
  - Given a current published poll open to all geozones, when a level-two verified user submits answers, then a Poll::Voter with origin web is recorded and a second attempt is rejected
  - Given a geozone-restricted poll, when a verified user outside the geozones answers, then the answer is rejected
- `POL-UC02` [P1] Admin runs a physical vote at booths (POL-R09, POL-R10)
  - Given a poll assigned to booths with officers and shifts, when ballots are cast at the booth, then partial results accumulate and after expiry a recount period opens lasting one week
- `POL-UC03` [P2] Overlapping polls on the same resource are prevented (POL-R03)
  - Given a debate with an active poll, when an admin creates another overlapping poll on the same debate, then validation fails while public polls remain allowed
- `POL-UC04` [P3] Budget poll excludes online double voting (POL-R07)
  - Given a budget poll and a user who already cast an offline budget ballot, when they try to answer online, then the vote is rejected

## budgets (BDG) - Participatory budgets - phased process (informing to finished), investments/projects evaluated by valuators, and online or booth ballots with knapsack or approval voting styles.
- **Budget**: id, name, description, published, phase, currency_symbol, voting_style, slug, related_type, related_id
- **Phase**: budget_id, kind, name, description, starts_at, ends_at, enabled, next_phase_id, prev_phase_id
- **Investment**: budget_id, title, description, price, feasibility, valuation_finished, selected, winner, comments_count
- **Group**: budget_id, name
- **Heading**: group_id, name, price
- **Ballot**: budget_id, user_id, heading_id, casted_offline, poll_ballot_id
- **BallotLine**: ballot_id, investment_id, heading_id
- States Budget: informing -> accepting -> reviewing -> selecting -> valuating -> publishing_prices -> balloting -> reviewing_ballots -> finished
- States Phase: disabled -> enabled
- States Investment: undecided -> feasible | unfeasible
- States Ballot: open -> casted_offline
- `BDG-R01` Budgets are translated (name, summary fields) with a required name, a slug matching lowercase pattern, a currency_symbol and a voting_style of knapsack or approval.
- `BDG-R02` Budget visibility requires published=true; unpublished budgets are drafting and hidden from public API scope.
- `BDG-R03` Budget phases are an ordered chain of kinds (informing, accepting, reviewing, selecting, valuating, publishing_prices, balloting, reviewing_ballots, finished) each with its own dates, description and enabled flag.
- `BDG-R04` Each phase links to next_phase and prev_phase; an enabled phase's end date propagates to the next enabled phase's start.
- `BDG-R05` Investments (projects) carry a price, belong to groups and headings, and can be marked feasible, unfeasible or undecided by valuators.
- `BDG-R06` Valuators are assigned to budgets or valuator groups and evaluate investments through valuation comments; valuation_finished gates selection.
- `BDG-R07` Each user has at most one Ballot per budget (unique user per budget); ballots can be cast offline at booths or online through a linked Poll::Ballot.
- `BDG-R08` Ballot lines link investments to the ballot and record the heading under which each investment was voted.
- `BDG-R09` Under the knapsack voting style an investment is ballotable only if its price fits the remaining amount available for its heading.
- `BDG-R10` Under the approval voting style an investment is ballotable only while the heading still has available votes (count-based rather than price-based).
- `BDG-R11` Ballot lines cannot cross headings of the same group nor budgets - valid_heading rejects lines whose heading belongs to a different budget or group assignment.
- `BDG-R12` Investments expose winners as feasible + selected + compatible and are votable by verified users like other resources.
- `BDG-R13` A budget can be linked to a geozone-restricted poll and to headings carrying their own price limits per group.

**Stories:**
- `BDG-UC01` [P1] Citizen casts an online budget ballot (BDG-R07, BDG-R09, BDG-R11)
  - Given a budget in balloting phase with knapsack style, when a user adds investments whose total price stays within each heading's amount, then ballot lines are created
  - Given an investment priced above the heading's remaining amount, when the user tries to add it, then it is rejected as not_enough_money
- `BDG-UC02` [P1] Valuator evaluates investments (BDG-R05, BDG-R06)
  - Given a valuator assigned to the budget, when they mark an investment feasible and write a valuation comment, then valuation_finished is set and the investment becomes selectable
- `BDG-UC03` [P2] Admin advances budget phases (BDG-R03, BDG-R04)
  - Given an enabled informing phase, when the admin enables accepting with dates, then the next phase start follows the previous phase end and the budget exposes the new phase
- `BDG-UC04` [P2] Approval-style ballot counts votes not money (BDG-R10)
  - Given approval voting style, when a heading exhausts its available votes, then further investments in that heading are rejected as not_enough_available_votes regardless of price

## comments (COM) - Threaded comments on proposals, debates, budgets, polls and legislation - voting, confidence score, valuation comments, hiding and author rules.
- **Comment**: id, commentable_type, commentable_id, user_id, parent_id, body, valuation, administrator_id, moderator_id, hidden_at, ignored_flag_at, confirmed_hide_at, flags_count, cached_votes_up, cached_votes_down, confidence_score, comments_count
- States Comment: root -> reply
- `COM-R01` Comments are threaded via ancestry (parent_id) and can attach to a fixed set of commentable types (Debate, Proposal, Budget::Investment, Poll, Topic, Legislation types).
- `COM-R02` Comment body is a required translation limited to comments_body_max_length characters.
- `COM-R03` Comments are soft-deleted via hidden_at; hiding resets the parent commentable's comments counter and restoring brings it back.
- `COM-R04` Comments are votable (up/down) and flaggable; confidence_score is recalculated before save using the shared score formula.
- `COM-R05` Sorting options include most_voted (confidence_score), newest, oldest and supports (cached_votes_up - cached_votes_down); descendants can be sorted independently.
- `COM-R06` Valuation comments (valuation=true) can only be created by users allowed to comment_valuation on the commentable, typically valuators and admins.
- `COM-R07` Comments written by administrators or moderators are marked via administrator_id/moderator_id and can be excluded from regular listings.
- `COM-R08` Flagged comments enter pending_flag_review until a moderator hides them or sets ignored_flag_at; hidden flagged comments leave the review scope.
- `COM-R09` Comments with hidden authors are filtered out of public comment scopes via with_visible_author.
- `COM-R10` After a comment is created, the commentable's after_commented hook runs (e.g. proposal cache update).
- `COM-R11` Comment notifications go to the commentable author and followers through the Notifiable concern.

**Stories:**
- `COM-UC01` [P1] Citizen comments on a proposal (COM-R01, COM-R02, COM-R10)
  - Given a published proposal, when a user posts a comment within the max length, then the comment is created, comments_count increments and the proposal's after_commented hook fires
  - Given a reply, when posted with parent_id, then it nests under the root comment
- `COM-UC02` [P1] Community moderates flagged comments (COM-R08, COM-R03)
  - Given a comment with flags_count above zero and no ignored_flag_at, when a moderator reviews it, then the moderator can hide it (hidden_at set) or ignore the flag (ignored_flag_at set)
- `COM-UC03` [P2] Valuator leaves evaluation comment (COM-R06)
  - Given a valuator assigned to a budget investment, when they post a valuation comment, then it is stored with valuation=true while regular users get a validation error
- `COM-UC04` [P3] Comments sorted by confidence (COM-R04, COM-R05)
  - Given comments with different vote totals, when sorted by most_voted, then higher confidence_score comments appear first

## participants (PAR) - Participants - user accounts with document identity, three-level civic verification (residence, SMS, letter), geozone membership, official positions and erasure.
- **User**: id, email, name, username, official_level, official_position, geozone_id, organization_id, confirmed_phone, unconfirmed_phone, residence_verified_at, level_two_verified_at, verified_at, erased_at, newsletter, email_digest, hidden_at
- **Identity**: user_id, provider, uid, email
- **VerifiedUser**: user_id, document_number, document_type
- **Geozone**: id, name, geojson, color
- **FailedCensusCall**: user_id, code
- States User: unconfirmed_phone -> confirmed_phone
- States Geozone: referenced -> deletable
- `PAR-R01` Users register with email, name and username; username is required unless the user is an organization account or erased, and email uniqueness is enforced.
- `PAR-R02` Users can belong to an Organization (tenant), hold staff roles (administrator, moderator, manager, sdg_manager) or be officials with official_level 1..5 and an official_position.
- `PAR-R03` Minimum participation age comes from the min_age_to_participate setting (default 16).
- `PAR-R04` Civic verification has three levels: level two requires residence verification plus SMS phone confirmation (or explicit level_two_verified_at), and level three requires verified_at from a stronger check such as letter verification.
- `PAR-R05` The skip_verification feature setting bypasses all verification requirements.
- `PAR-R06` Residence verification uses census calls against external census providers; failed calls are recorded as FailedCensusCall and may retry.
- `PAR-R07` SMS verification stores unconfirmed_phone plus a code and only sets confirmed_phone after the code is confirmed.
- `PAR-R08` Letter verification sends a physical letter with a code; letter_requested_at and letter_verification_code track the flow.
- `PAR-R09` Verified document identity is stored in VerifiedUser with document_number and document_type, and census responses can auto-assign the user's geozone by district code.
- `PAR-R10` Geozones are polygon areas (geojson) that group users, proposals, debates and budget headings; a geozone can only be destroyed when no associations reference it.
- `PAR-R11` Users can be erased (erased_at) which anonymizes them while keeping referential integrity; erased users are excluded from active scope.
- `PAR-R12` Users can subscribe to the newsletter and email digest via boolean flags controlling notification emails.
- `PAR-R13` OAuth sign-in reuses an existing account only when the provider reports a verified email matching a stored user.
- `PAR-R14` Welcome screen is shown only to unverified first-time users without organization or administrator role when verification is not skipped.

**Stories:**
- `PAR-UC01` [P1] Citizen completes level-two verification (PAR-R04, PAR-R06, PAR-R07)
  - Given a registered user, when their residence is verified via census and they confirm the SMS code on their phone, then they become level_two_verified and can vote and comment on verified features
  - Given a failed census call, when it is recorded, then the user is flagged for incomplete_verification and can retry
- `PAR-UC02` [P1] Official creates content with disclosure (PAR-R02)
  - Given a user, when an admin assigns official_level and official_position, then the user appears in the officials scope and official badges apply
- `PAR-UC03` [P2] Admin manages geozones (PAR-R10)
  - Given a geozone referenced by users, when an admin tries to destroy it, then destruction is refused until references are removed
- `PAR-UC04` [P2] User requests erasure (PAR-R11)
  - Given an active user, when they are erased, then erased_at is set, they leave the active scope and their content keeps referential integrity

## moderation (MOD) - Content moderation - polymorphic flags with counters, hide/restore via paranoid deleted_at, flag review states, author blocking and audit activity log.
- **Flag**: id, user_id, flaggable_type, flaggable_id
- **FlaggableResource**: flags_count, hidden_at, ignored_flag_at, confirmed_hide_at
- **Activity**: user_id, action, subject_type, subject_id
- States FlaggableResource: flagged -> flag_ignored
- `MOD-R01` Any Flaggable resource can be flagged by a user; Flag.flag creates a record only if the same user has not already flagged that resource.
- `MOD-R02` Flags are polymorphic (flaggable_type/flaggable_id) with a counter_cache on flags_count and touch on the resource.
- `MOD-R03` Flagged resources enter pending_flag_review while flags_count > 0 and neither ignored_flag_at nor hidden_at is set.
- `MOD-R04` Moderators can hide a resource which sets hidden_at (paranoid soft delete) and triggers after_hide hooks such as tag counter decrements.
- `MOD-R05` Hidden resources can be restored which clears hidden_at and triggers after_restore hooks; confirmed_hide_at tracks an additional confirmation step reset on restore.
- `MOD-R06` Moderators can ignore flags by setting ignored_flag_at, moving the resource to with_ignored_flag scope without hiding it.
- `MOD-R07` Moderation actions are authorized per resource via accessible_by(current_ability, :hide/:ignore_flag/:moderate/:block) so only permitted resources are processed in bulk.
- `MOD-R08` Bulk moderation accepts hide_resources, ignore_flags or block_authors actions applied to a selected id set.
- `MOD-R09` Blocking a user goes through user.block and is logged; blocked users are restricted by ability rules.
- `MOD-R10` Every moderation action writes an Activity log entry (hide, block, etc.) with the acting user and resource.
- `MOD-R11` Conflictive resources are detected when flags_count > 0 and cached_votes_up / flags_count < 5, surfacing contested content.

**Stories:**
- `MOD-UC01` [P1] Citizen flags abusive proposal (MOD-R01, MOD-R02, MOD-R03)
  - Given a published proposal, when a user flags it, then a Flag is created, flags_count increments and the proposal appears in pending_flag_review
  - Given the same user already flagged it, when they flag again, then flag() returns false
- `MOD-UC02` [P1] Moderator hides flagged content (MOD-R04, MOD-R05, MOD-R10)
  - Given resources pending review, when a moderator selects hide, then each accessible resource gets hidden_at set, after_hide hooks run and an Activity entry is logged
  - Given a hidden resource, when restored, then it reappears publicly and tag counters are restored
- `MOD-UC03` [P2] Moderator ignores false-positive flags (MOD-R06)
  - Given a flagged resource, when the moderator ignores the flag, then ignored_flag_at is set and the resource leaves pending_flag_review while staying visible
- `MOD-UC04` [P3] Detect conflictive content (MOD-R11)
  - Given a proposal with many flags and few upvotes, when conflictive? is evaluated, then it returns true for review prioritization

## organization (ORG) - Multi-tenant organizations - verified tenant lifecycle, per-organization settings and user scoping, newsletters and audit.
- **Organization**: id, name, verified_at, rejected_at, official_position_badge, badge_color, favicon
- **User**: organization_id
- **Setting**: name, value
- **Tenant**: id
- **Newsletter**: organization_id, title, body, recipients
- States Organization: pending -> verified | rejected
- States Newsletter: draft -> sent
- `ORG-R01` The installation can host multiple Organizations (tenants); users, content and settings are scoped per organization.
- `ORG-R02` An organization is pending while neither verified_at nor rejected_at is set; verified requires verified_at present and not superseded by a later rejected_at.
- `ORG-R03` Moderators can verify a pending organization (verify permission) which sets verified_at; rejection sets rejected_at.
- `ORG-R04` Re-verification is allowed: a rejected organization becomes verified again when verified_at is later than rejected_at.
- `ORG-R05` Site-wide configuration lives in Setting key/value records read at runtime (e.g. feature flags, thresholds, texts).
- `ORG-R06` Tenants represent deployable organization instances with their own admin area; tenant data is isolated per organization.
- `ORG-R07` Newsletters are per-organization broadcast records with title, body and recipient selection.
- `ORG-R08` Users can be linked to an organization for tenant membership while global administrators exist outside tenants.
- `ORG-R09` Organization-level features like official position badges and favicon are configurable per tenant.

**Stories:**
- `ORG-UC01` [P1] Moderator verifies a new organization (ORG-R02, ORG-R03)
  - Given a pending organization, when a moderator verifies it, then verified_at is set and the organization appears in the verified scope
  - Given a verified then rejected organization, when verified_at is updated to now, then it is verified again because verified_at > rejected_at
- `ORG-UC02` [P2] Admin sends newsletter to organization members (ORG-R07)
  - Given an organization newsletter, when sent to selected recipients, then each recipient gets the content through the notification pipeline
- `ORG-UC03` [P3] Runtime settings drive behavior (ORG-R05)
  - Given a Setting like feature.user.skip_verification, when present, then verification checks are bypassed across the application

## Non-functional
- `NF01` Soft deletion is centralized in acts_as_paranoid with hidden_at; hidden records stay queryable via with_hidden for moderation and audit.
- `NF02` Vote counters (cached_votes_up/down/total) and comments_count are maintained by counter caches and recalculated scores before save.
- `NF03` Moderation and voting writes run inside transactions with requires_new to survive outer rollbacks.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream consuldemocracy/consuldemocracy at commit 8359a1754c63c58702f01704bb266f377e328e8a on the master branch, covering app/models, app/controllers and app/lib.
- `A02` Verification levels, thresholds and feature flags are runtime Setting records whose concrete values vary per installation.
- `A03` Authorization is enforced by CanCanCan abilities per role; the spec abstracts them as per-domain permission lists.

## Constraints
- **team**: Consul Democracy maintainers and municipal or civil-society operators
- **deadline**: na: continuous upstream project without fixed deadlines
- **budget_monthly**: na: open-source AGPL project; each municipality funds its own hosting
- **infra_allowed**: ['ruby-on-rails', 'postgresql', 'puma', 'delayed-job', 'devise', 'linux']
- **infra_forbidden**: ['windows-host']

## Technical plan
- **backend**: Ruby on Rails 8 modular monolith
- **database**: PostgreSQL (pg gem) with acts_as_paranoid soft deletes
- **jobs**: delayed_job_active_record background jobs
- **auth**: Devise + OmniAuth sign-in, CanCanCan ability authorization
- **api**: REST controllers plus GraphQL endpoint
- **frontend**: server-rendered Rails views with external JS modules
- `D01` Single Rails monolith with PostgreSQL shared across tenants
  - because: ORG-R01 scopes all tenant data inside one database; rejected a service per tenant; accepted_loss: vertical scaling ceiling; revisit_when: tenant count or traffic demands sharding
  - rejected: per-tenant service splits
  - accepted_loss: all tenants share one database and deploy
  - revisit_when: tenant scale outgrows vertical scaling
- `D02` Soft-delete moderated content via acts_as_paranoid hidden_at
  - because: NF01, PRP-R01 and MOD-R04 keep hidden records recoverable for moderation and audit; rejected hard deletes; accepted_loss: storage growth; revisit_when: retention policy demands purging
  - rejected: hard deletion of moderated content
  - accepted_loss: hidden rows accumulate until purged
  - revisit_when: data-retention rules require physical deletion
- `D03` Counter-cached vote scores recalculated synchronously before save
  - because: NF02, PRP-R08 and COM-R04 keep confidence_score, hot_score and comments_count consistent on write; rejected async-only recounts; accepted_loss: write-time computation cost; revisit_when: vote volume makes recounts expensive
  - rejected: asynchronous-only score recomputation
  - accepted_loss: every vote write recomputes aggregates
  - revisit_when: write volume makes synchronous scoring costly
- `D04` Three-level civic verification via census providers, SMS and letter codes
  - because: PAR-R04 through PAR-R09 gate participation on residence, phone and document checks; rejected social-login-only identity; accepted_loss: dependency on external census and messaging providers; revisit_when: verification regulation changes
  - rejected: social-login-only identity verification
  - accepted_loss: verification depends on external providers
  - revisit_when: civic verification rules change

## Data model
- **Budget**: id: uuid, name: translated, description: translated, published: bool, phase: enum, currency_symbol: string, voting_style: enum, slug: string, related_type: string, related_id: uuid
  - budget_id -> Phase (one-to-many)
  - budget_id -> Investment (one-to-many)
  - budget_id -> Group (one-to-many)
  - budget_id -> Ballot (one-to-many)
  - budget_id -> Poll (one-to-many)
- **Phase**: budget_id: uuid, kind: enum, name: string, description: string, starts_at: timestamp, ends_at: timestamp, enabled: bool, next_phase_id: uuid, prev_phase_id: uuid
  - budget_id -> Budget (many-to-one)
  - next_phase_id -> Phase (many-to-one)
  - prev_phase_id -> Phase (many-to-one)
- **Investment**: budget_id: uuid, title: translated, description: translated, price: decimal, feasibility: enum, valuation_finished: bool, selected: bool, winner: bool, comments_count: int
  - budget_id -> Budget (many-to-one)
  - investment_id -> BallotLine (one-to-many)
  - commentable_id -> Comment (one-to-many)
- **Group**: budget_id: uuid, name: string
  - budget_id -> Budget (many-to-one)
  - group_id -> Heading (one-to-many)
- **Heading**: group_id: uuid, name: string, price: decimal
  - group_id -> Group (many-to-one)
  - heading_id -> BallotLine (one-to-many)
  - heading_id -> Ballot (one-to-many)
- **Ballot**: budget_id: uuid, user_id: uuid, heading_id: uuid, casted_offline: bool, poll_ballot_id: uuid, booth_assignment_id: uuid
  - budget_id -> Budget (many-to-one)
  - user_id -> User (many-to-one)
  - heading_id -> Heading (many-to-one)
  - booth_assignment_id -> BoothAssignment (many-to-one)
  - ballot_id -> BallotLine (one-to-many)
- **BallotLine**: ballot_id: uuid, investment_id: uuid, heading_id: uuid
  - ballot_id -> Ballot (many-to-one)
  - investment_id -> Investment (many-to-one)
  - heading_id -> Heading (many-to-one)
- **Comment**: id: uuid, commentable_type: string, commentable_id: uuid, user_id: uuid, parent_id: uuid, body: translated, valuation: bool, administrator_id: uuid, moderator_id: uuid, hidden_at: timestamp, ignored_flag_at: timestamp, confirmed_hide_at: timestamp, flags_count: int, cached_votes_up: int, cached_votes_down: int, confidence_score: decimal, comments_count: int
  - user_id -> User (many-to-one)
  - parent_id -> Comment (many-to-one)
  - flaggable_id -> Flag (one-to-many)
  - commentable_id -> Proposal (many-to-one)
  - commentable_id -> Poll (many-to-one)
- **Flag**: id: uuid, user_id: uuid, flaggable_type: string, flaggable_id: uuid
  - user_id -> User (many-to-one)
  - flaggable_id -> FlaggableResource (many-to-one)
- **FlaggableResource**: flags_count: int, hidden_at: timestamp, ignored_flag_at: timestamp, confirmed_hide_at: timestamp
  - flaggable_id -> Flag (one-to-many)
- **Activity**: user_id: uuid, action: enum, subject_type: string, subject_id: uuid
  - user_id -> User (many-to-one)
- **Organization**: id: uuid, name: string, verified_at: timestamp, rejected_at: timestamp, official_position_badge: string, badge_color: string, favicon: string
  - organization_id -> User (one-to-many)
  - organization_id -> Newsletter (one-to-many)
- **User**: id: uuid, email: string, name: string, username: string, official_level: int, official_position: string, geozone_id: uuid, organization_id: uuid, confirmed_phone: string, unconfirmed_phone: string, residence_verified_at: timestamp, level_two_verified_at: timestamp, verified_at: timestamp, erased_at: timestamp, newsletter: bool, email_digest: bool, hidden_at: timestamp
  - organization_id -> Organization (many-to-one)
  - geozone_id -> Geozone (many-to-one)
  - user_id -> Identity (one-to-many)
  - user_id -> VerifiedUser (one-to-one)
  - user_id -> FailedCensusCall (one-to-many)
  - user_id -> Comment (one-to-many)
  - user_id -> Ballot (one-to-many)
  - user_id -> Voter (one-to-many)
  - user_id -> WebVote (one-to-many)
  - user_id -> Flag (one-to-many)
  - user_id -> Activity (one-to-many)
- **Setting**: name: string, value: string
- **Tenant**: id: uuid
  - id -> Organization (one-to-one)
- **Newsletter**: organization_id: uuid, title: string, body: string, recipients: string[]
  - organization_id -> Organization (many-to-one)
- **Identity**: user_id: uuid, provider: string, uid: string, email: string
  - user_id -> User (many-to-one)
- **VerifiedUser**: user_id: uuid, document_number: string, document_type: string
  - user_id -> User (one-to-one)
- **Geozone**: id: uuid, name: string, geojson: map, color: string
  - geozone_id -> User (one-to-many)
  - geozone_id -> Proposal (one-to-many)
- **FailedCensusCall**: user_id: uuid, code: string
  - user_id -> User (many-to-one)
- **Poll**: id: uuid, name: translated, summary: translated, description: translated, starts_at: timestamp, ends_at: timestamp, published: bool, hidden_at: timestamp, related_type: string, related_id: uuid, budget_id: uuid, geozone_restricted: bool, author_id: uuid
  - budget_id -> Budget (many-to-one)
  - author_id -> User (many-to-one)
  - poll_id -> Question (one-to-many)
  - poll_id -> BoothAssignment (one-to-many)
  - poll_id -> Voter (one-to-many)
  - poll_id -> WebVote (one-to-many)
  - commentable_id -> Comment (one-to-many)
- **Question**: poll_id: uuid, title: string, question_type: enum
  - poll_id -> Poll (many-to-one)
  - question_id -> Answer (one-to-many)
- **Answer**: question_id: uuid, title: string, answers_count: int
  - question_id -> Question (many-to-one)
- **Booth**: name: string
  - booth_id -> BoothAssignment (one-to-many)
- **BoothAssignment**: poll_id: uuid, booth_id: uuid
  - poll_id -> Poll (many-to-one)
  - booth_id -> Booth (many-to-one)
  - booth_assignment_id -> OfficerAssignment (one-to-many)
  - booth_assignment_id -> Shift (one-to-many)
  - booth_assignment_id -> Ballot (one-to-many)
  - booth_assignment_id -> Recount (one-to-many)
- **Officer**: name: string
  - officer_id -> OfficerAssignment (one-to-many)
- **OfficerAssignment**: booth_assignment_id: uuid, officer_id: uuid
  - booth_assignment_id -> BoothAssignment (many-to-one)
  - officer_id -> Officer (many-to-one)
- **Shift**: booth_assignment_id: uuid, starts_at: timestamp, ends_at: timestamp
  - booth_assignment_id -> BoothAssignment (many-to-one)
- **Voter**: poll_id: uuid, user_id: uuid, origin: enum
  - poll_id -> Poll (many-to-one)
  - user_id -> User (many-to-one)
- **WebVote**: poll_id: uuid, user_id: uuid, answers: map
  - poll_id -> Poll (many-to-one)
  - user_id -> User (many-to-one)
- **Recount**: booth_assignment_id: uuid, confirmed_at: timestamp
  - booth_assignment_id -> BoothAssignment (many-to-one)
- **Proposal**: id: uuid, title: translated, description: translated, summary: translated, author_id: uuid, responsible_name: string, geozone_id: uuid, published_at: timestamp, retired_at: timestamp, retired_reason: enum, retired_explanation: translated, hidden_at: timestamp, cached_votes_up: int, cached_votes_down: int, cached_votes_total: int, confidence_score: decimal, hot_score: decimal, comments_count: int, selected: bool, code: string
  - author_id -> User (many-to-one)
  - geozone_id -> Geozone (many-to-one)
  - commentable_id -> Comment (one-to-many)
  - flaggable_id -> Flag (one-to-many)

## Contracts
- Contract `proposals-api` [http] proposals -> comments -> moderation -> consul-democracy-web -> graphql-clients (P, R, P, -, R, 0, 2, ,,  , P, R, P, -, R, 0, 6, ,,  , P, R, P, -, R, 0, 9, ,,  , P, R, P, -, R, 1, 0)
  - idempotency: draft vs published derives from published_at (PRP-R02)
- Contract `polls-api` [http] polls -> budgets -> comments -> moderation -> consul-democracy-web (P, O, L, -, R, 0, 4, ,,  , P, O, L, -, R, 0, 5, ,,  , P, O, L, -, R, 0, 6, ,,  , P, O, L, -, R, 0, 7, ,,  , P, O, L, -, R, 1, 1)
  - idempotency: one vote per user per poll; duplicate votes rejected (POL-R06)
- Contract `budget-ballots` [http] budgets -> polls -> consul-democracy-web (B, D, G, -, R, 0, 7, ,,  , B, D, G, -, R, 0, 8, ,,  , B, D, G, -, R, 0, 9, ,,  , B, D, G, -, R, 1, 0, ,,  , B, D, G, -, R, 1, 1)
  - idempotency: one ballot per user per budget (BDG-R07)
- Contract `booth-results` [job] polls -> budgets (P, O, L, -, R, 0, 9, ,,  , P, O, L, -, R, 1, 0, ,,  , B, D, G, -, R, 1, 3)
  - idempotency: partial results per booth assignment feed poll results (POL-R10)
  - on_failure: recounts opened after expiry and confirmed manually; offline ballots remain valid
- Contract `moderation-flags` [http] moderation -> comments -> proposals -> polls -> budgets -> organization (M, O, D, -, R, 0, 1, ,,  , M, O, D, -, R, 0, 3, ,,  , M, O, D, -, R, 0, 4, ,,  , M, O, D, -, R, 0, 5, ,,  , M, O, D, -, R, 0, 6, ,,  , M, O, D, -, R, 1, 0)
  - idempotency: one flag per user per resource (MOD-R01)
- Contract `census-verification` [http] participants -> census-providers (P, A, R, -, R, 0, 4, ,,  , P, A, R, -, R, 0, 6, ,,  , P, A, R, -, R, 0, 9)
  - idempotency: failed census calls recorded as FailedCensusCall (PAR-R06)
- Contract `sms-letter-verification` [job] participants -> sms-gateway -> postal-service (P, A, R, -, R, 0, 7, ,,  , P, A, R, -, R, 0, 8)
  - idempotency: unconfirmed phone keeps code until confirmed (PAR-R07)
  - on_failure: failed sends leave unconfirmed state; letter code tracked until verified
- Contract `notifications` [job] comments -> email-provider (C, O, M, -, R, 1, 1, ,,  , P, R, P, -, R, 1, 5, ,,  , P, A, R, -, R, 1, 2)
  - idempotency: notifications go to commentable author and followers (COM-R11)
  - on_failure: delivery failure does not roll back the comment; users keep notification flags
- Contract `tenancy-scoping` [http] organization -> proposals -> polls -> budgets -> comments -> participants -> moderation (O, R, G, -, R, 0, 1, ,,  , O, R, G, -, R, 0, 6, ,,  , P, A, R, -, R, 0, 2)
  - idempotency: all tenant data scoped per organization (ORG-R01)
- Contract `graphql-endpoint` [http] organization -> graphql-clients (O, R, G, -, R, 0, 1, ,,  , O, R, G, -, R, 0, 5)
  - idempotency: schema serves the same scoped models as REST (ORG-R01)

---
Gate status: OK
