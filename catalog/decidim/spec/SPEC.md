# Spec (generated; do not edit)

**Decidim is an open-source participatory democracy framework where organizations run participatory spaces containing components for proposals, meetings, budgets, elections and more.**  (size L)

**Users:** visitor: Unauthenticated visitor who can read published public content; participant: Registered user who creates content, votes, comments, follows and joins spaces; space-moderator: User with the moderator role inside a participatory space who reviews reports and moderates components; space-admin: User with the admin or collaborator role inside a participatory space who manages settings, roles and publishes content; organization-admin: User with admin flag on the organization who manages users, spaces and global settings

**Scope:** participatory spaces (processes, assemblies, conferences, initiatives) with access modes, roles, phases and components; proposals component: coauthorship, amendments, statuses, votes with temporary threshold and withdrawal; meetings component: types, visibility, registration and waitlist; budgets component: projects, per-user orders and the three voting rules; elections component: census-gated anonymous voting with questions and results availability; moderation: polymorphic reports grouped into moderations, hiding and user blocking; core users: organization scoping, registration modes, verification handlers, follows, likes, notifications

**Out of scope:** debates, blogs, pages, surveys, accountability, collaborative texts and other secondary modules beyond cited rules; comments engine internals beyond notification triggers; admin UI screens, cells, presenters and frontend rendering; omniauth provider implementations, email delivery internals and push notification transport; search engine indexing internals and GraphQL schema details

## spaces (SPA) - Participatory spaces (processes, assemblies, conferences, initiatives), their access modes, roles, phases, components and visibility.
- **ParticipatoryProcess**: id, slug, title, subtitle, short_description, description, published_at, start_date, end_date, private_space, access_mode, is_transparent, hero_image, scope_id
- **Assembly**: id, title, slug, published_at, private_space, access_mode, is_transparent
- **Conference**: id, title, slug, published_at
- **Initiative**: id, title, state, signature_type, signature_start_date, signature_end_date, published_at
- **ParticipatorySpaceRole**: user_id, participatory_space_id, role
- **ParticipatoryProcessPhase**: participatory_process_id, title, position, active
- **Component**: participatory_space_id, manifest_name, published_at
- **Member**: user_id, participatory_space_id, published
- States ParticipatoryProcess: upcoming -> active -> past
- States Initiative: created -> validating -> open | rejected | accepted | discarded
- States ParticipatorySpaceRole: invited -> active
- `SPA-R01` Participatory spaces are only visible and searchable after publication (published_at set); unpublished spaces are hidden from listings and direct routes.
- `SPA-R02` Every space belongs to exactly one organization and the slug is unique within that organization.
- `SPA-R03` Spaces carry an access_mode of open, transparent or restricted; restricted spaces are visible only to members while transparent spaces are readable by everyone but require membership to act.
- `SPA-R04` Membership in a space is a unique (user, space) pair; private-space actions check membership rather than mere visibility.
- `SPA-R05` Space roles are one of admin, collaborator, moderator or evaluator per user per space, unique per (user, space) and the user must belong to the same organization.
- `SPA-R06` Participatory processes are composed of ordered phases with positions and at most one active phase per process.
- `SPA-R07` Each space owns components identified by a manifest name (proposals, meetings, budgets and others); components inherit the space's organization and publication state.
- `SPA-R08` Initiatives are created by participants in state created, move to open on publish with a signature window starting at the publish date, and end in accepted, rejected or discarded.
- `SPA-R09` Initiatives require a signature_type of online, offline or any and can only be signed while the current date is inside the signature window.
- `SPA-R10` Initiative signatures are counted separately for online and offline origins and support ordering totals them.
- `SPA-R11` Initiatives committee members (author plus promoters) are tracked separately and gate edit and administrative rights on the initiative.
- `SPA-R12` Processes, assemblies and conferences share the same access_mode enum so visibility semantics are consistent across space types.
- `SPA-R13` Deleting a space destroys its roles, members, components and categories; audit logs (action logs) are not cascaded.
- `SPA-R14` Process groups organize related processes hierarchically and a process may reference a parent group.

**Stories:**
- `SPA-UC01` [P1] Organization admin publishes a participatory process with phases and components (SPA-R02, SPA-R06, SPA-R07)
  - Given a draft process in an organization, when the admin sets published_at, adds ordered phases and mounts a proposals component, then the process is listed publicly and the component inherits its space and organization
  - Given a process with two phases, when one is marked active, then the other cannot also be active
- `SPA-UC02` [P1] Participant creates and publishes an initiative (SPA-R08, SPA-R09, SPA-R11)
  - Given a participant submits an initiative of type with online signature support, when it is validated and published, then its state becomes open and the signature window starts today
  - Given an initiative outside its signature dates, when a user tries to sign, then the signature is rejected
- `SPA-UC03` [P2] Members-only space restricts participation (SPA-R03, SPA-R04, SPA-R05)
  - Given a restricted space, when a non-member visitor browses it, then the space is hidden while members see it and can act
  - Given a transparent space, when a non-member reads it, then content is visible but actions requiring membership are denied
- `SPA-UC04` [P3] Space admin manages collaborators and moderators (SPA-R05)
  - Given a space, when the admin assigns the moderator role to a user of the same organization, then the user gains space moderation rights and a second role assignment for the same user is rejected

## proposals (PRP) - Proposal lifecycle in the proposals component - creation, coauthorship, amendments, statuses, votes and withdrawal.
- **Proposal**: id, title, body, component_id, published_at, status_published_at, withdrawn_at, proposal_status_id, proposal_votes_count, comments_count, likes_count, undecided
- **ProposalStatus**: token, name, component_id, gamified
- **ProposalVote**: proposal_id, author_id, temporary
- **Coauthorship**: user_id, resource_id, resource_type, coauthorable_type, coauthorable_id
- **ProposalNote**: proposal_id, author_id, body
- **Amendment**: id, state, decidim_amendable_id, decidim_emendation_id, decidim_user_id
- States Proposal: not_answered -> evaluating -> accepted | rejected
- States Amendment: draft -> evaluating -> accepted | rejected | withdrawn
- `PRP-R01` A proposal belongs to a component inside a participatory space and only becomes visible after publication.
- `PRP-R02` Proposal creation is coauthorable - the creator plus invited coauthors share ownership through coauthorship records tied to the same organization.
- `PRP-R03` Coauthor invitations can be accepted or rejected by the invitee and only accepted coauthors appear on the proposal.
- `PRP-R04` A user can vote a proposal at most once; the vote is unique per (proposal, author) and rejected proposals cannot receive votes.
- `PRP-R05` Votes are marked temporary until the author accumulates the component's minimum votes per user, at which point all that user's votes in the component become final.
- `PRP-R06` When a maximum votes per proposal threshold is configured, additional votes beyond it are rejected unless the accumulation setting allows exceeding the threshold.
- `PRP-R07` Proposal votes count only final votes in public tallies while temporary votes are hidden from results.
- `PRP-R08` A proposal's status is a token (accepted, rejected, evaluating, withdrawn or custom statuses) owned by a ProposalStatus record per component; unanswer status defaults to not_answered.
- `PRP-R09` A proposal status is only public once status_published_at is set; unpublished statuses are visible only to admins.
- `PRP-R10` The author can withdraw a proposal they authored that is not copied from another component and not already withdrawn; withdrawal sets withdrawn_at and removes it from open listings.
- `PRP-R11` Proposals can be amended through the generic amendment mechanism whose states run draft -> evaluating -> accepted | rejected | withdrawn; an emendation proposal exposes the amendment state instead of its own status.
- `PRP-R12` Collaborative drafts are stored as proposal notes authored by participants and attached to the proposal; administrators can mark proposals as collaborative drafts.
- `PRP-R13` Deleting a proposal removes its votes, coauthorships, amendments and notes within the component scope.
- `PRP-R14` Accepted and gamified statuses (per ProposalStatus.gamified) feed the gamification scoring of participants.

**Stories:**
- `PRP-UC01` [P1] Participant submits a proposal with coauthors (PRP-R01, PRP-R02, PRP-R03)
  - Given a participant in a proposals component, when they create a proposal and invite a coauthor who accepts, then both appear as coauthors on the published proposal
  - Given an invited coauthor declines, when the proposal publishes, then only the author and accepted coauthors are listed
- `PRP-UC02` [P1] Participants vote on proposals under component thresholds (PRP-R04, PRP-R05, PRP-R06, PRP-R07)
  - Given a minimum votes per user of 3, when a user casts their first vote, then the vote is stored as temporary and excluded from public counts until the third vote finalizes all of them
  - Given a user already voted a proposal, when they vote again, then the duplicate is rejected
  - Given a rejected proposal, when a user tries to vote, then the vote is rejected
- `PRP-UC03` [P2] Admin answers proposals with published statuses (PRP-R08, PRP-R09, PRP-R10)
  - Given an evaluating proposal, when an admin assigns the accepted status and publishes it, then visitors see accepted while unpublished status assignments stay hidden
  - Given a published proposal, when its author withdraws it, then it leaves open listings and shows as withdrawn
- `PRP-UC04` [P2] Proposal is amended by the community (PRP-R11)
  - Given an amendable proposal, when a participant submits an emendation, then the amendment moves draft -> evaluating -> accepted or rejected and the emendation reflects that state

## meetings (MTG) - Meetings in the meetings component - types, visibility, registration types, registration and waitlist, withdrawal.
- **Meeting**: id, title, description, start_time, end_time, type_of_meeting, registration_type, private_meeting, transparent, published_at, closed_at, withdrawn_at, closing_visible, attendees_count, location, online_url
- **Registration**: meeting_id, user_id, code, status, public_participation
- **Invite**: meeting_id, user_id
- **Agenda**: meeting_id, title, items
- States Meeting: open -> withdrawn
- States Registration: registered -> waiting_list
- `MTG-R01` Meetings belong to a meetings component inside a participatory space and are published only when published_at is set.
- `MTG-R02` type_of_meeting is one of in_person, online or hybrid and registration_type is one of registration_disabled, on_this_platform or on_different_platform.
- `MTG-R03` A private meeting without the transparent flag is excluded from public visibility scopes; transparent meetings are listed publicly.
- `MTG-R04` Registration on the platform requires a unique (user, meeting) pair and a generated code; duplicate registrations are rejected.
- `MTG-R05` When available slots are exhausted, further registrants are placed in waiting_list status ordered by creation time.
- `MTG-R06` Registrations can opt into public_participation which exposes the attendee in the public participants list.
- `MTG-R07` Meeting authors and admins can withdraw a meeting by setting withdrawn_at; withdrawn meetings are excluded from listings.
- `MTG-R08` Closing a meeting sets closed_at and optionally publishes the attendee count and closing report when closing_visible is enabled.
- `MTG-R09` Meetings carry an agenda and an optional poll; agenda items are managed separately from the meeting record.
- `MTG-R10` Online meetings can embed a live iframe whose access level is all, signed_in or registered depending on configuration.
- `MTG-R11` Meeting authors can invite users to register; invitations are tracked separately from registrations.
- `MTG-R12` Meeting times are instants (start_time/end_time) while location may be an address or online URL depending on type_of_meeting.

**Stories:**
- `MTG-UC01` [P1] Participant registers for a published meeting (MTG-R01, MTG-R04, MTG-R06)
  - Given a published online meeting with on_this_platform registration, when a signed-in user registers with public participation, then a Registration with a code is created and the user appears in public participants
  - Given the user already registered, when they register again, then the duplicate is rejected
- `MTG-UC02` [P1] Waitlist fills when capacity is reached (MTG-R05)
  - Given a meeting with remaining slots zero, when another user registers, then their registration is stored with waiting_list status ordered after existing waitlisted users
- `MTG-UC03` [P2] Admin closes a meeting and publishes the report (MTG-R08)
  - Given a meeting past its end time, when an admin closes it with closing_visible enabled, then closed_at is set and the attendee count plus closing report become public
- `MTG-UC04` [P2] Private meeting stays hidden (MTG-R03)
  - Given a private non-transparent meeting, when a visitor lists meetings, then the meeting is excluded while authorized users can still access it by link

## budgets (BDG) - Participatory budgets - budget resources with a total amount, projects with costs, and per-user orders (ballots) with three voting rules.
- **Budget**: id, title, description, weight, total_budget, decidim_component_id, scope_id, scope_type_id
- **Order**: budget_id, user_id, checked_out_at, total_projects, total_budget
- **Project**: budget_id, title, description, budget_amount, selected_at, comments_count, projects_count
- **LineItem**: order_id, project_id, amount
- States Budget: active -> archived
- States Order: pending -> finished
- States Project: open -> selected
- `BDG-R01` Budgets and projects belong to a budgets component inside a participatory space and inherit visibility from the component's publication state; budgets have no separate published flag.
- `BDG-R02` Each budget carries a total_budget amount and a weight used for ordering; projects carry a budget_amount cost.
- `BDG-R03` Each participant has at most one Order per budget (unique user per budget) and the order must belong to a user of the same organization.
- `BDG-R04` An Order links projects through LineItems and keeps computed totals: total_projects counts line items and total_budget sums the projects' budget_amount.
- `BDG-R05` The component voting_rule selects the ballot rule: threshold_percent (default), minimum_projects or selected_projects.
- `BDG-R06` Under threshold_percent the checked-out order's total_budget must be at least vote_threshold_percent of the budget total_budget (default 70%) and never exceed the total.
- `BDG-R07` Under minimum_projects the checked-out order must contain at least vote_minimum_budget_projects_number projects.
- `BDG-R08` Under selected_projects each project consumes one allocation unit and the checked-out total_projects must be between vote_selected_projects_minimum and maximum.
- `BDG-R09` Checkout validations only run once checked_out_at is set; pending orders can be edited freely.
- `BDG-R10` Projects can be marked selected via selected_at after evaluation; selected projects are exposed through the selected scope.
- `BDG-R11` Projects support comments, votes and follows through the generic decidim resource mechanisms.

**Stories:**
- `BDG-UC01` [P1] Participant builds and checks out a budget ballot (BDG-R03, BDG-R05, BDG-R06, BDG-R09)
  - Given a budget of 100000 with threshold_percent 70, when a user allocates projects totalling 80000 and checks out, then the order is finished
  - Given the same budget, when a user checks out with only 50000 allocated, then checkout fails the minimum threshold validation
- `BDG-UC02` [P1] Selected-projects ballot limits picks (BDG-R08)
  - Given voting_rule selected_projects with min 1 and max 5, when a user selects 6 projects and checks out, then the order is rejected while 3 projects succeed
- `BDG-UC03` [P2] Admin publishes winning projects (BDG-R10)
  - Given evaluated projects, when the admin marks some selected, then selected_at is set and only selected projects appear in the selected listing
- `BDG-UC04` [P3] Duplicate order per user prevented (BDG-R03)
  - Given a user with an existing order on a budget, when they attempt a second order, then the uniqueness validation rejects it

## elections (ELC) - Elections component - elections with questions and response options, census-verified anonymous voting and results availability.
- **Election**: id, title, description, component_id, published_at, start_at, end_at, published_results_at, results_availability, votes_count, allow_census_check_before_start, census_settings
- **Question**: election_id, body, question_type, max_votable_options
- **ResponseOption**: question_id, title, votes_count
- **Voter**: election_id, data
- **Vote**: question_id, response_option_id, voter_uid
- States Election: ongoing -> finished
- `ELC-R01` An election belongs to an elections component, requires a title and is only visible after publication.
- `ELC-R02` results_availability is one of real_time, per_question or after_end and controls when vote tallies are exposed.
- `ELC-R03` An election is scheduled when published with a future start or end; ongoing when started and not finished; finished when end_at passed or all questions published results under per_question mode.
- `ELC-R04` An election without start_at is manual_start and only becomes ongoing when an admin starts it; auto_start elections begin at start_at.
- `ELC-R05` Elections are editable only before they start when published, or anytime before any vote exists when unpublished.
- `ELC-R06` Each question has a type (single or multiple choice) and max_votable_options capping how many options one voter_uid may select.
- `ELC-R07` A vote is unique per (question, voter_uid, response_option) so the same voter cannot pick the same option twice on one question.
- `ELC-R08` Votes require voter_uid and the response option must belong to the vote's question; voter identity comes from the configured census.
- `ELC-R09` Votes cannot be destroyed once recorded; deletion raises a read-only error unless the election is still ongoing.
- `ELC-R10` Census manifests are pluggable providers (e.g. CSV census) configured per election through census_settings; participants may pre-check census membership only when allow_census_check_before_start is enabled.
- `ELC-R11` votes_count on the election and questions/options are maintained by counter caches updated on each vote.

**Stories:**
- `ELC-UC01` [P1] Verified participant votes in an ongoing election (ELC-R07, ELC-R08, ELC-R09)
  - Given an ongoing election with a single-choice question, when a census-verified voter selects one option, then one Vote row is created and votes_count increments
  - Given the same voter, when they submit the same option again, then uniqueness rejects the duplicate
- `ELC-UC02` [P1] Election lifecycle follows its dates (ELC-R03, ELC-R04)
  - Given a published election with start_at in the past and end_at in the future, when viewed, then it is ongoing; after end_at it becomes finished
  - Given an election without start_at, when no admin starts it, then it remains scheduled regardless of votes
- `ELC-UC03` [P2] Results respect availability mode (ELC-R02)
  - Given results_availability after_end, when the election is ongoing, then vote tallies are hidden until finished or published_results_at
- `ELC-UC04` [P2] Census-gated voting (ELC-R10)
  - Given an election with a CSV census, when a participant whose document is not in the census tries to vote, then the vote is rejected while census members can vote

## moderation (MOD) - Content moderation - polymorphic reports aggregated into moderations, hiding/unhiding, user blocking and report reasons.
- **Report**: id, user_id, decidim_moderation_id, reason
- **Moderation**: id, decidim_reportable_id, decidim_reportable_type, decidim_participatory_space_id, hidden_at, reported_content, report_count
- **UserModeration**: user_id, blocked
- **UserBlock**: user_id, blocked_user_id
- States Moderation: reported -> hidden -> unhidden
- States Report: filed -> resolved
- `MOD-R01` Any reportable resource (proposal, meeting, comment, user and others) can be reported; each user can file at most one Report per Moderation.
- `MOD-R02` Reports carry a reason from a fixed set (spam, offensive, does_not_belong, hidden_during_block, parent_hidden).
- `MOD-R03` A Moderation groups all reports for one reportable resource within its participatory space and organization and tracks report_count.
- `MOD-R04` Moderators can hide a reportable by setting hidden_at on its Moderation; hidden resources are excluded from public listings.
- `MOD-R05` Unhiding clears hidden_at and restores the resource to listings; the moderation record persists as history.
- `MOD-R06` Moderation and report must reference the same organization - cross-organization reports are rejected.
- `MOD-R07` Users can block other users; a blocked user's content can be hidden via the hidden_during_block or parent_hidden report reasons.
- `MOD-R08` User blocking prevents the blocked user from interacting with the blocker in scoped features such as comments and follows.
- `MOD-R09` Admins can mark users as blocked at the organization level through user moderation records.
- `MOD-R10` Moderation actions are logged through the action log/audit trail with the moderator, resource and timestamp.
- `MOD-R11` Reported content snapshot is stored on the moderation so reviewers see what was reported even if the resource changes.

**Stories:**
- `MOD-UC01` [P1] Participant reports abusive content (MOD-R01, MOD-R02, MOD-R03)
  - Given a published proposal, when two users report it for spam, then a single Moderation holds two Reports and report_count reflects them
  - Given a user already reported the proposal, when they report again, then the duplicate is rejected
- `MOD-UC02` [P1] Moderator hides reported content (MOD-R04, MOD-R05, MOD-R10)
  - Given a moderation with reports, when a moderator hides it, then hidden_at is set, the proposal disappears from public lists and the action is logged
  - Given hidden content, when the moderator unhides it, then it returns to listings with the moderation history preserved
- `MOD-UC03` [P2] User blocks another user (MOD-R07, MOD-R08)
  - Given two users, when user A blocks user B, then B can no longer interact with A's content in scoped features and B's related content can be reported with hidden_during_block

## users (USR) - Core users - organization-scoped accounts, registration modes, authorization handlers for verification, roles, follows, likes and notifications.
- **User**: id, email, name, nickname, admin, blocked, official, roles, decidim_organization_id, locale, tos_agreement, accepted_tos_version, invited_by_id, invitation_accepted_at, password_updated_at
- **Authorization**: user_id, name, metadata
- **Identity**: user_id, provider, uid
- **Follow**: user_id, followable_id, followable_type
- **Like**: user_id, likeable_id, likeable_type
- **Notification**: user_id, resource_id, resource_type, event_name
- States User: unverified -> verified
- States Notification: unread -> read
- `USR-R01` Every user belongs to exactly one organization; data isolation is enforced by organization-scoped queries and uniqueness checks.
- `USR-R02` Organization registration modes control sign-up: enabled allows registration and sign-in, existing allows only existing users, disable blocks both.
- `USR-R03` Users authenticate via email/password or omniauth providers; OAuth identities are stored per provider and uid.
- `USR-R04` User emails are unique per organization and nicknames follow a platform-wide format validated on write.
- `USR-R05` Organization admins have admin=true; space roles are stored separately per participatory space.
- `USR-R06` Users can follow and like polymorphic resources; follows and likes are unique per (user, resource).
- `USR-R07` Notifications are created per user per resource event (e.g. comment, proposal update) and marked read on view.
- `USR-R08` Users can be blocked at organization level which prevents their participation and hides their content from the blocker's view.
- `USR-R09` Authorization handlers (e.g. CSV census, ID documents) verify users asynchronously and store metadata; verification state derives from handler results.
- `USR-R10` Terms of service acceptance is tracked via tos_agreement and accepted_tos_version; users must accept current terms before acting.
- `USR-R11` Invitations to spaces are sent by space admins and the invited user must accept; invitation_accepted_at records acceptance.
- `USR-R12` Official users (public representatives) carry an official flag and position used for badges and disclosure.
- `USR-R13` User data exports (download your data) serialize the user's authored resources and personal data.

**Stories:**
- `USR-UC01` [P1] Visitor registers and accepts terms (USR-R02, USR-R04, USR-R10)
  - Given registration enabled, when a visitor signs up with a unique email and accepts the current ToS version, then a user is created in the organization and can participate
  - Given registration disabled, when a visitor tries to sign up, then registration is rejected while existing users can still sign in
- `USR-UC02` [P1] Participant follows a proposal and gets notified (USR-R06, USR-R07)
  - Given a published proposal, when a user follows it and another user comments, then a notification is created for the follower
- `USR-UC03` [P2] Admin blocks a disruptive user (USR-R08)
  - Given an organization admin, when they block a user, then the user cannot create content and their public content is hidden from listings
- `USR-UC04` [P2] User verifies identity via authorization handler (USR-R09)
  - Given a CSV census authorization handler, when the user submits valid data, then a verified Authorization record is stored and verification-gated features unlock

## Non-functional
- `NF01` Every record is scoped to an organization; cross-organization references are rejected by model validations.
- `NF02` Counter caches (votes_count, comments_count, report_count) are maintained by callbacks rather than computed per request.
- `NF03` Votes and orders use row-level locks (with_lock) during checkout/vote writes to prevent race conditions.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream decidim/decidim at commit 7a2cf822fc4e3cb0bd59953dd785295762c6c5ef on the develop branch, covering decidim-core and the proposals, meetings, budgets, elections, initiatives, assemblies and participatory_processes modules.
- `A02` Component settings such as vote thresholds, minimum votes per user and voting rules are per-component configuration whose concrete values vary per installation.
- `A03` Permissions are enforced through Decidim::Permissions chainable permission classes; the spec abstracts them as per-domain permission lists.

## Constraints
- **team**: Open-source community project (decidim/decidim) with foundation-backed governance.
- **deadline**: na: evergreen open-source framework without a fixed delivery deadline
- **budget_monthly**: na: self-hosted Rails application; infrastructure costs are borne by each installation
- **infra_allowed**: ['PostgreSQL database', 'Redis for caching and background jobs', 'SMTP email delivery', 'Elasticsearch for optional full-text search']
- **infra_forbidden**: ['non-relational primary datastore (organization scoping relies on relational integrity)', 'proprietary SaaS-only dependencies for core participatory features']

## Technical plan
- **backend**: Ruby on Rails monolith composed of decidim-* module engines sharing ActiveRecord models
- **database**: PostgreSQL
- **cache_queue**: Redis (optional) for caching and ActiveJob backends
- **frontend**: Webpack-built assets with ERB templates and Cells components
- **jobs**: ActiveJob with async or sidekiq adapters for notifications and imports
- `D01` One Rails monolith of decidim-* module engines sharing models and organization scoping
  - because: NF01 requires every record scoped to one organization; shared ActiveRecord models enforce that in one place and constraints.infra_allowed lists a single relational datastore
  - rejected: A separate deployable service per participatory component
  - accepted_loss: Modules couple through shared models, slowing independent releases
  - revisit_when: a single module needs independent scaling beyond the monolith
- `D02` PostgreSQL as the single datastore with counter caches and row-level locks on vote/order writes
  - because: NF02 counter caches and NF03 with_lock require transactional guarantees that constraints.infra_allowed provides through PostgreSQL
  - rejected: Denormalized read replicas or eventual-consistency counters for votes
  - accepted_loss: Vertical scaling ceiling on the primary database
  - revisit_when: vote or order throughput exceeds single-primary capacity under constraints.infra_allowed
- `D03` Participatory spaces modeled as sibling types sharing one access_mode enum and role/member tables
  - because: SPA-R12 requires identical visibility semantics across processes, assemblies and conferences
  - rejected: Separate hierarchies and permission models per space type
  - accepted_loss: Polymorphic space references complicate queries
  - revisit_when: space types diverge in access or lifecycle semantics
- `D04` Votes, orders and follows rely on database uniqueness plus row locks instead of application-level queues
  - because: NF03 mandates with_lock during checkout and vote writes; constraints forbid exotic infrastructure for core flows
  - rejected: Asynchronous vote aggregation pipelines
  - accepted_loss: Write contention surfaces as lock waits under spikes
  - revisit_when: lock contention becomes measurable in production traces

## Data model
- **ParticipatoryProcess**: id, slug, title, subtitle, short_description, description, published_at, start_date, end_date, private_space, access_mode, is_transparent, hero_image, scope_id
  - participatory_process_id -> ParticipatoryProcessPhase (one-to-many)
  - participatory_space_id -> Component (one-to-many)
  - participatory_space_id -> Member (one-to-many)
  - participatory_space_id -> ParticipatorySpaceRole (one-to-many)
- **Assembly**: id, title, slug, published_at, private_space, access_mode, is_transparent
  - participatory_space_id -> Component (one-to-many)
- **Conference**: id, title, slug, published_at
  - participatory_space_id -> Component (one-to-many)
- **Initiative**: id, title, state, signature_type, signature_start_date, signature_end_date, published_at
  - participatory_space_id -> Component (one-to-many)
  - participatory_space_id -> Member (one-to-many)
- **ParticipatorySpaceRole**: user_id, participatory_space_id, role
  - user_id -> User (many-to-one)
- **ParticipatoryProcessPhase**: participatory_process_id, title, position, active
  - participatory_process_id -> ParticipatoryProcess (many-to-one)
- **Component**: participatory_space_id, manifest_name, published_at
  - decidim_component_id -> Budget (one-to-many)
  - component_id -> Proposal (one-to-many)
  - component_id -> ProposalStatus (one-to-many)
  - component -> Meeting (one-to-many)
  - component_id -> Election (one-to-many)
- **Member**: user_id, participatory_space_id, published
  - user_id -> User (many-to-one)
- **Budget**: id, title, description, weight, total_budget, decidim_component_id, scope_id, scope_type_id
  - decidim_component_id -> Component (many-to-one)
  - budget_id -> Project (one-to-many)
  - budget_id -> Order (one-to-many)
- **Order**: budget_id, user_id, checked_out_at, total_projects, total_budget
  - budget_id -> Budget (many-to-one)
  - user_id -> User (many-to-one)
  - order_id -> LineItem (one-to-many)
- **Project**: budget_id, title, description, budget_amount, selected_at, comments_count, projects_count
  - budget_id -> Budget (many-to-one)
  - project_id -> LineItem (one-to-many)
- **LineItem**: order_id, project_id, amount
  - order_id -> Order (many-to-one)
  - project_id -> Project (many-to-one)
- **Election**: id, title, description, component_id, published_at, start_at, end_at, published_results_at, results_availability, votes_count, allow_census_check_before_start, census_settings
  - component_id -> Component (many-to-one)
  - election_id -> Question (one-to-many)
  - election_id -> Voter (one-to-many)
- **Question**: election_id, body, question_type, max_votable_options
  - election_id -> Election (many-to-one)
  - question_id -> ResponseOption (one-to-many)
  - question_id -> Vote (one-to-many)
- **ResponseOption**: question_id, title, votes_count
  - question_id -> Question (many-to-one)
  - response_option_id -> Vote (one-to-many)
- **Voter**: election_id, data
  - election_id -> Election (many-to-one)
- **Vote**: question_id, response_option_id, voter_uid
  - question_id -> Question (many-to-one)
  - response_option_id -> ResponseOption (many-to-one)
- **Meeting**: id, title, description, start_time, end_time, type_of_meeting, registration_type, private_meeting, transparent, published_at, closed_at, withdrawn_at, closing_visible, attendees_count, location, online_url
  - component -> Component (many-to-one)
  - meeting_id -> Registration (one-to-many)
  - meeting_id -> Invite (one-to-many)
  - meeting_id -> Agenda (one-to-one)
- **Registration**: meeting_id, user_id, code, status, public_participation
  - meeting_id -> Meeting (many-to-one)
  - user_id -> User (many-to-one)
- **Invite**: meeting_id, user_id
  - meeting_id -> Meeting (many-to-one)
  - user_id -> User (many-to-one)
- **Agenda**: meeting_id, title, items
  - meeting_id -> Meeting (many-to-one)
- **Report**: id, user_id, decidim_moderation_id, reason
  - decidim_moderation_id -> Moderation (many-to-one)
  - user_id -> User (many-to-one)
- **Moderation**: id, decidim_reportable_id, decidim_reportable_type, decidim_participatory_space_id, hidden_at, reported_content, report_count
  - decidim_moderation_id -> Report (one-to-many)
  - user_id -> UserModeration (one-to-many)
- **UserModeration**: user_id, blocked
  - user_id -> User (many-to-one)
- **UserBlock**: user_id, blocked_user_id
  - user_id -> User (many-to-one)
  - blocked_user_id -> User (many-to-one)
- **Proposal**: id, title, body, component_id, published_at, status_published_at, withdrawn_at, proposal_status_id, proposal_votes_count, comments_count, likes_count, undecided
  - component_id -> Component (many-to-one)
  - proposal_status_id -> ProposalStatus (many-to-one)
  - proposal_id -> ProposalVote (one-to-many)
  - proposal_id -> ProposalNote (one-to-many)
  - decidim_amendable_id -> Amendment (one-to-many)
- **ProposalStatus**: token, name, component_id, gamified
  - component_id -> Component (many-to-one)
  - proposal_status_id -> Proposal (one-to-many)
- **ProposalVote**: proposal_id, author_id, temporary
  - proposal_id -> Proposal (many-to-one)
  - author_id -> User (many-to-one)
- **Coauthorship**: user_id, resource_id, resource_type, coauthorable_type, coauthorable_id
  - user_id -> User (many-to-one)
  - coauthorable_id -> Proposal (many-to-one)
- **ProposalNote**: proposal_id, author_id, body
  - proposal_id -> Proposal (many-to-one)
  - author_id -> User (many-to-one)
- **Amendment**: id, state, decidim_amendable_id, decidim_emendation_id, decidim_user_id
  - decidim_user_id -> User (many-to-one)
- **User**: id, email, name, nickname, admin, blocked, official, roles, decidim_organization_id, locale, tos_agreement, accepted_tos_version, invited_by_id, invitation_accepted_at, password_updated_at
  - user_id -> Identity (one-to-many)
  - user_id -> Authorization (one-to-many)
  - user_id -> Notification (one-to-many)
  - user_id -> Follow (one-to-many)
  - user_id -> Like (one-to-many)
- **Authorization**: user_id, name, metadata
  - user_id -> User (many-to-one)
- **Identity**: user_id, provider, uid
  - user_id -> User (many-to-one)
- **Follow**: user_id, followable_id, followable_type
  - user_id -> User (many-to-one)
- **Like**: user_id, likeable_id, likeable_type
  - user_id -> User (many-to-one)
- **Notification**: user_id, resource_id, resource_type, event_name
  - user_id -> User (many-to-one)

## Contracts
- Contract `space-scoping` [http] spaces -> proposals -> meetings -> budgets -> elections (C, o, m, p, o, n, e, n, t, s,  , i, n, s, i, d, e,  , a,  , s, p, a, c, e,  , i, n, h, e, r, i, t,  , o, r, g, a, n, i, z, a, t, i, o, n,  , a, n, d,  , p, u, b, l, i, c, a, t, i, o, n,  , -, >,  , S, P, A, -, R, 0, 1, ,,  , S, P, A, -, R, 0, 3, ,,  , S, P, A, -, R, 0, 7, ,,  , P, R, P, -, R, 0, 1, ,,  , M, T, G, -, R, 0, 1, ,,  , B, D, G, -, R, 0, 1, ,,  , E, L, C, -, R, 0, 1)
  - idempotency: components inherit space publication and access_mode; reads repeat safely (SPA-R01, SPA-R03)
- Contract `content-reporting` [http] ['proposals', 'meetings', 'budgets', 'elections', 'users'] -> moderation (R, e, p, o, r, t, a, b, l, e,  , r, e, s, o, u, r, c, e, s,  , f, i, l, e,  , r, e, p, o, r, t, s,  , g, r, o, u, p, e, d,  , i, n, t, o,  , m, o, d, e, r, a, t, i, o, n, s,  , -, >,  , M, O, D, -, R, 0, 1, ,,  , M, O, D, -, R, 0, 2, ,,  , M, O, D, -, R, 0, 3, ,,  , M, O, D, -, R, 0, 6, ,,  , M, O, D, -, R, 1, 1)
  - idempotency: one report per user per moderation enforced by uniqueness (MOD-R01)
- Contract `moderation-hide` [http] moderation -> proposals -> meetings -> budgets -> elections -> users (H, i, d, d, e, n,  , r, e, s, o, u, r, c, e, s,  , a, r, e,  , e, x, c, l, u, d, e, d,  , f, r, o, m,  , l, i, s, t, i, n, g, s,  , u, n, t, i, l,  , u, n, h, i, d, d, e, n,  , -, >,  , M, O, D, -, R, 0, 4, ,,  , M, O, D, -, R, 0, 5, ,,  , M, O, D, -, R, 0, 7, ,,  , M, O, D, -, R, 0, 8, ,,  , M, O, D, -, R, 0, 9)
  - idempotency: hide/unhide only flips hidden_at; repeated calls are no-ops (MOD-R04, MOD-R05)
- Contract `event-notifications` [event] ['proposals', 'meetings', 'budgets', 'elections', 'moderation'] -> users (R, e, s, o, u, r, c, e,  , e, v, e, n, t, s,  , c, r, e, a, t, e,  , p, e, r, -, u, s, e, r,  , n, o, t, i, f, i, c, a, t, i, o, n, s,  , m, a, r, k, e, d,  , r, e, a, d,  , o, n,  , v, i, e, w,  , -, >,  , U, S, R, -, R, 0, 6, ,,  , U, S, R, -, R, 0, 7)
  - idempotency: one notification per user per resource event; re-fires create duplicates only if event repeats (USR-R07)
  - on_failure: notification write failure is logged and does not roll back the triggering content change (USR-R07)
- Contract `omniauth-login` [http] users -> OmniAuth identity providers (O, A, u, t, h,  , i, d, e, n, t, i, t, i, e, s,  , a, r, e,  , s, t, o, r, e, d,  , p, e, r,  , p, r, o, v, i, d, e, r,  , a, n, d,  , u, i, d,  , -, >,  , U, S, R, -, R, 0, 3, ,,  , U, S, R, -, R, 0, 9)
  - idempotency: identities keyed by provider+uid so re-login resolves the same user (USR-R03)
- Contract `census-check` [http] elections -> CSV census providers (C, e, n, s, u, s, -, g, a, t, e, d,  , a, n, o, n, y, m, o, u, s,  , v, o, t, i, n, g,  , r, e, s, o, l, v, e, s,  , v, o, t, e, r,  , i, d, e, n, t, i, t, y,  , -, >,  , E, L, C, -, R, 0, 8, ,,  , E, L, C, -, R, 1, 0)
  - idempotency: census manifests are pluggable providers read per election; repeated checks are read-only (ELC-R10)
- Contract `mail-delivery` [job] users -> SMTP mail server (N, o, t, i, f, i, c, a, t, i, o, n,  , p, r, e, f, e, r, e, n, c, e, s,  , g, a, t, e,  , e, m, a, i, l,  , d, e, l, i, v, e, r, y,  , p, e, r,  , t, y, p, e,  , -, >,  , U, S, R, -, R, 0, 7)
  - idempotency: each notification email is generated once per notification record
  - on_failure: failed sends are retried by the job backend; the notification record persists regardless (USR-R07)

---
Gate status: OK
