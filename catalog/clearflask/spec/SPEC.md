# Spec (generated; do not edit)

**Open-source feedback management platform where each project board collects ideas with votes, expressions, credit funding, threaded comments and configurable workflows.**  (size L)

**Users:** anonymous: Unauthenticated visitor of a public project; user: Signed-up project member who creates ideas, votes, funds and comments; moderator: Project member flagged isMod who can moderate content, merge posts and manage statuses; admin: Account owner or project admin who controls configuration, billing and deletion; super_admin: ClearFlask operator with cross-account administrative access

**Scope:** ideas with categories, statuses, tags, merging, visibility and drafts; votes, emoji expressions and credit funding with decay-based trending; threaded comments with votes and anonymized deletion; project configuration: workflow statuses, tag groups, onboarding, boards and integrations; project members, sessions, roles and notification preferences; per-user credit ledger and funding of ideas; billing accounts, subscriptions, plans and project ownership; notifications, webhook listeners and third-party integrations

**Out of scope:** frontend rendering and Connect SSR details; LLM agent features and internal admin tooling; storage backend specifics (DynamoDB, Elasticsearch, MySQL) beyond observable behavior; mobile push provider internals

## ideas (IDE) - Feedback ideas with categories, workflow statuses, tags, merging, private visibility, drafts and admin management.
- **Idea**: idea_id, project_id, author_user_id, title, description, category_id, status_id, tag_ids, response, response_author_user_id, response_edited, vote_value, expressions_value, funded, fund_goal, order, cover_img, visibility, admin_notes, merged_to_post_id, merged_post_ids, created
- **IdeaDraft**: draft_id, project_id, title, description, category_id, tag_ids, last_saved
- States Idea: active -> merged (merged_to_post_id set) -> unmerged ; active -> deleted (hard delete by author or staff)
- `IDE-R01` Only authenticated project users can create ideas; the author auto-upvotes when the category allows voting at creation.
- `IDE-R02` User-created ideas are always public; private visibility can only be set by moderators and admins through the admin update path.
- `IDE-R03` New ideas receive the entry status of their category workflow.
- `IDE-R04` Idea identifiers are derived deterministically from the title; imports from GitHub and GitLab use deterministic IDs so re-imports deduplicate.
- `IDE-R05` Authors can edit only title, description and external URL of their own idea; status, response, tags, order, cover image, visibility and admin notes require moderator role.
- `IDE-R06` The author can delete their own idea which also deletes all its comments; merged ideas cannot be deleted through the user path.
- `IDE-R07` Admin and moderator deletion also removes ideas already merged into others and supports bulk deletion by search.
- `IDE-R08` The idea author may merge their idea into another only when the source category declares the target category as user-mergeable; moderators may merge any pair.
- `IDE-R09` Merging is rejected when either side is already merged, cannot merge into itself, and moves votes, expressions and funding to the parent while recording mergedToPostId.
- `IDE-R10` Merged ideas are excluded from normal interactions and listings; moderators can undo a merge restoring the child's own aggregates.
- `IDE-R11` Private ideas return not found for anyone who is not a moderator or admin on every read and write path.
- `IDE-R12` Admin updates can set status, response text and responder, tags, funding goal, order, cover image, visibility and private admin notes; a suppressNotifications flag skips subscriber notifications.
- `IDE-R13` Status and response changes notify subscribers and emit webhook events unless explicitly suppressed.
- `IDE-R14` Idea search supports sort orders Trending, Top, New, Random and DragAndDrop plus filters by category, status, tag, author and text with cursor pagination.
- `IDE-R15` Drafts let moderators save unpublished idea content with a last-saved timestamp and optional delete-after-create.

**Stories:**
- `IDE-UC01` [P1] User submits a new idea (IDE-R01, IDE-R02, IDE-R03)
  - Given a signed-in user, when creating an idea in a category with voting enabled, then the idea is created public with entry status and an automatic upvote
  - Given a category without voting, when creating an idea, then no auto-upvote is recorded
- `IDE-UC02` [P1] User merges duplicate ideas (IDE-R08, IDE-R09, IDE-R10)
  - Given the author owns the source idea and the category allows merging into the target category, when merging, then votes expressions and funding move to the parent and the child is marked merged
  - Given either idea is already merged, when merging, then it is rejected
- `IDE-UC03` [P1] Moderator marks an idea as planned with a response (IDE-R05, IDE-R12, IDE-R13)
  - Given a moderator, when updating status and response, then status, response text, responder and timestamp are stored and subscribers notified
  - Given suppressNotifications true, when updating status, then no notifications are sent
- `IDE-UC04` [P2] Moderator hides an idea from public view (IDE-R02, IDE-R11)
  - Given a moderator, when setting visibility private, then regular users get not found on reads and writes
  - Given a user-created idea, when the author tries to set private visibility, then it is forbidden
- `IDE-UC05` [P2] Author deletes own idea (IDE-R06, IDE-R07)
  - Given the author deleting a non-merged idea, when confirmed, then the idea and all its comments are removed
  - Given an admin deleting a merged idea, when confirmed, then the idea is removed through the admin path that also handles merged children
- `IDE-UC06` [P3] Visitor searches the public board (IDE-R14)
  - Given a public project, when an anonymous visitor searches with category and status filters, then matching ideas are returned sorted by the chosen order with a cursor

## voting (VOT) - Up/down votes, emoji expressions and credit funding with non-negative balances, freeze flags and decay-based trending.
- **Vote**: project_id, user_id, target_id, value, tenant_scope
- **Expression**: project_id, user_id, target_id, expression, weight
- **Fund**: project_id, user_id, target_id, fund_amount
- States Vote: none(0) -> upvote(+1) | downvote(-1) -> none(0)
- `VOT-R01` A vote has exactly three values - upvote +1, downvote -1 and none 0 - with at most one vote per user per target.
- `VOT-R02` Downvotes are rejected unless the idea's category enables them.
- `VOT-R03` Voting, expressing and funding are rejected when the target idea is merged or when the idea status disables the respective action.
- `VOT-R04` Funding requires the category to support funding and the status to allow it; the amount moves credits between user balance and idea funding.
- `VOT-R05` A user balance can never go negative; attempts to fund beyond the balance fail with not enough credits.
- `VOT-R06` Per-target funding can never go negative; refunds are limited to the amount previously funded on that idea.
- `VOT-R07` Funding is two-phase ordered - adding funds debits the user balance before crediting the idea, while refunds credit the user before debiting the idea.
- `VOT-R08` Expressions are emoji from a configured set with per-category weights summed into expressionsValue; a per-idea limit may restrict users to a single expression.
- `VOT-R09` Moderators and admins can set votes on behalf of any user through the admin vote endpoint.
- `VOT-R10` The trend score applies exponential decay over a 7-day period to vote, expression and funding activity.
- `VOT-R11` Sort orders map to aggregate fields - Trending uses trendScore first, Top uses funded then voteValue then expressionsValue, New and DragAndDrop use creation order variants.
- `VOT-R12` Merging transfers each voter's vote, expressions and funding from child to parent, adjusting parent aggregates by the diffs.
- `VOT-R13` Comment votes share the same up/down/none semantics and adjust the comment's upvotes and downvotes counters.

**Stories:**
- `VOT-UC01` [P1] User upvotes an idea (VOT-R01, VOT-R03)
  - Given an active idea in a votable category, when the user upvotes, then voteValue increases by 1 and the user's vote is stored
  - Given the idea is merged, when voting, then it is rejected
  - Given the status disables voting, when voting, then it is rejected
- `VOT-UC02` [P1] User funds an idea with credits (VOT-R04, VOT-R05, VOT-R06, VOT-R07)
  - Given sufficient balance, when funding 50 credits, then balance decreases by 50, idea funded increases by 50 and a Vote transaction is recorded
  - Given balance below the amount, when funding, then it fails with not enough credits
  - Given prior funding of 30 on the idea, when refunding 50, then it is rejected because per-target funding cannot go negative
- `VOT-UC03` [P2] User changes vote from up to down (VOT-R01, VOT-R02)
  - Given an upvoted idea in a category with downvotes enabled, when switching to downvote, then voteValue decreases by 2 net
  - Given a category without downvotes, when downvoting, then it is rejected
- `VOT-UC04` [P2] Moderator votes on behalf of a user (VOT-R09)
  - Given a moderator, when submitting a vote with voterUserId, then the vote is recorded for that user
- `VOT-UC05` [P3] Board sorts by trending (VOT-R10, VOT-R11)
  - Given recent voting activity, when sorting Trending, then ideas rank by decayed trendScore ahead of funded and voteValue

## comments (CMT) - Threaded comments on ideas with auto-upvote, edits, anonymized soft deletion, comment votes and merged-post attachment.
- **Comment**: comment_id, project_id, idea_id, parent_comment_ids, parent_comment_id_count, author_user_id, author_name, content, created, edited, vote_value, upvotes, downvotes, merged_post_id
- States Comment: active -> edited (edited timestamp set) -> deleted (author and content removed, edited reused as deletion time)
- `CMT-R01` Comments are threaded through parentCommentId chains; the parent path and depth are stored on each comment.
- `CMT-R02` Creating a comment automatically records an upvote by the author.
- `CMT-R03` Comment identifiers are derived deterministically from the plaintext content; rich HTML content is sanitized before storage and display.
- `CMT-R04` Comments may target a mergedPostId so they attach to the canonical parent idea instead of the merged child.
- `CMT-R05` Only the comment author can edit content; edits set the edited timestamp.
- `CMT-R06` Deleting a comment anonymizes it - author fields and content are removed and the edited field marks the deletion time - preserving the thread structure.
- `CMT-R07` Moderators and admins can delete any comment; deleting an idea deletes all of its comments.
- `CMT-R08` Admins and moderators can create comments on behalf of a specified author user.
- `CMT-R09` Comment votes use the same up/down/none values as idea votes and adjust the comment's upvotes and downvotes counters.
- `CMT-R10` Comment search is cursor-paginated with page size limited to 50 and can filter by author.
- `CMT-R11` Comments on private ideas are only visible to moderators and admins through the same visibility gate as the parent idea.

**Stories:**
- `CMT-UC01` [P1] User comments on an idea (CMT-R02, CMT-R03, CMT-R04)
  - Given an active idea, when a user posts a comment, then the comment is created with the author's automatic upvote
  - Given a mergedPostId target, when commenting, then the comment attaches to the parent idea
- `CMT-UC02` [P1] User replies in a thread (CMT-R01)
  - Given an existing comment, when replying with parentCommentId, then the reply stores the full parent path and depth
- `CMT-UC03` [P2] Author deletes own comment (CMT-R06, CMT-R07)
  - Given the comment author deleting their comment, when confirmed, then author and content are removed while the comment node remains in the thread
  - Given a moderator deleting another user's comment, when confirmed, then the same anonymization applies
- `CMT-UC04` [P2] User edits own comment (CMT-R05)
  - Given the comment author, when updating content, then content changes and edited is set
  - Given a different user, when editing, then it is forbidden
- `CMT-UC05` [P3] Moderator posts as another user (CMT-R08)
  - Given a moderator, when creating a comment with authorUserId, then the comment is authored by that user

## projects (PRJ) - Project boards with versioned configuration - categories, workflow statuses, tag groups, onboarding, boards and integrations.
- **Project**: project_id, account_id, slug, versioned_config, search_engine, created
- **Category**: category_id, name, color, user_creatable, user_mergeable_category_ids, workflow, support, tagging, visibility
- **IdeaStatus**: status_id, name, color, next_status_ids, disable_funding, disable_voting, disable_expressions, disable_idea_edits, disable_comments, disable_public_display
- **Tag**: tag_id, name, color
- **TagGroup**: tag_group_id, name, min_required, max_required, user_settable, tag_ids
- **Board**: title, panels
- States Project: active -> deleted (hard delete by account owner)
- `PRJ-R01` Each project belongs to a billing account and is addressed by projectId in every API path.
- `PRJ-R02` Configuration is versioned; clients receive HTTP 412 Precondition Failed when the config changed and must reload.
- `PRJ-R03` Content categories define userCreatable, userMergeableCategoryIds, workflow, support (vote, express, fund), tagging and visibility.
- `PRJ-R04` Workflow statuses declare nextStatusIds transitions, colors and per-status freeze flags for funding, voting, expressions, author edits, comments and public display.
- `PRJ-R05` Tag groups enforce minRequired, maxRequired and userSettable on user-created ideas; violations reject creation.
- `PRJ-R06` Onboarding config controls project visibility Public or Private, allowed signup methods (anonymous, browser push, email with login-only or signup modes, OAuth) and required account fields.
- `PRJ-R07` Private projects require sign-in for all content; the PROJECT_ANON role only passes when visibility is Public or a session exists.
- `PRJ-R08` Boards define vertical panels of ideas typically used for roadmaps, with per-panel content filters.
- `PRJ-R09` Support settings per category enable or disable voting (with optional downvotes), expressions and funding independently.
- `PRJ-R10` Integrations config covers GitHub, GitLab, Jira and Slack plus analytics widgets; webhook listeners subscribe to idea, comment and user events.
- `PRJ-R11` Credit display formatting applies ordered range rules with multiplier, min/max decimals, prefix and suffix without altering stored amounts.
- `PRJ-R12` Signup can grant a configured amount of credits to new users and point them to an external purchase URL.
- `PRJ-R13` Only the account owner can delete a project; deletion triggers a confirmation email flow.
- `PRJ-R14` Projects can be created and fully enumerated only through admin endpoints scoped to the owning account.

**Stories:**
- `PRJ-UC01` [P1] Admin configures a feedback category (PRJ-R03, PRJ-R04, PRJ-R09)
  - Given an admin, when defining a category with voting enabled and downvotes disabled, then users can upvote but not downvote
  - Given a status with disableVoting, when an idea enters it, then votes are rejected until status changes
- `PRJ-UC02` [P1] User creates an idea respecting tag groups (PRJ-R05)
  - Given a tag group with maxRequired 2, when a user selects 3 tags from it, then creation is rejected
  - Given a group with userSettable false, when a user selects its tags, then creation is rejected
- `PRJ-UC03` [P1] Admin makes the project private (PRJ-R06, PRJ-R07)
  - Given an admin setting visibility Private, when an anonymous visitor requests content, then access requires sign-in
- `PRJ-UC04` [P2] Admin deletes a project (PRJ-R13, PRJ-R14)
  - Given the account owner, when deleting the project, then a deletion confirmation email is sent and the project is removed
- `PRJ-UC05` [P3] Client detects stale configuration (PRJ-R02)
  - Given a config update, when a client calls an endpoint, then it may receive HTTP 412 and must reload configuration

## members (MEM) - Project members with sessions bound to a project, moderator flags, admin-managed users, signup methods and notification preferences.
- **User**: user_id, project_id, name, email, is_mod, balance, pic, created, email_verified, notification_prefs, category_subscriptions
- **UserSession**: user_id, project_id, token, expires
- States User: active -> deleted (account-level removal) ; is_mod flag toggles moderator rights
- `MEM-R01` Every user session is bound to exactly one project; requests must present a session whose projectId matches the path projectId.
- `MEM-R02` Sessions can live up to 300 days with auto-renewal; moderator rights are re-validated against the live user record on every request so demotion takes effect immediately.
- `MEM-R03` Project users have a boolean isMod flag distinguishing moderators from regular members; only flagged users pass moderator roles.
- `MEM-R04` Signup methods are configurable per project - anonymous, browser push, email with login-only or signup-and-login modes, and OAuth providers.
- `MEM-R05` Email signup supports optional email verification and configurable required display name.
- `MEM-R06` Admins can create users on behalf of others including moderator flag and initial balance; user search and update are admin-only.
- `MEM-R07` Users can update their own name, email, password, avatar, push tokens and notification preferences.
- `MEM-R08` Notification preferences cover email, iOS push, Android push and browser push toggles plus per-category subscriptions.
- `MEM-R09` Users can delete their own account which removes their data from the project.
- `MEM-R10` Password reset uses a forgot-password flow issuing a reset token.
- `MEM-R11` Users authenticate to a single project at a time; there is no cross-project session switching.
- `MEM-R12` Author identity snapshot (name, isMod, pic) is denormalized onto created content at write time.

**Stories:**
- `MEM-UC01` [P1] Visitor signs up and starts posting (MEM-R01, MEM-R04, MEM-R05)
  - Given a public project allowing email signup, when a visitor registers and verifies, then a project-bound session is issued
  - Given login-only email mode, when a new email signs up, then it is rejected
- `MEM-UC02` [P1] Admin promotes a member to moderator (MEM-R03, MEM-R06)
  - Given an admin, when setting isMod on a user, then the user immediately gains moderator rights on next request
  - Given a demoted moderator with a live session, when calling a moderator endpoint, then it is rejected because rights are re-checked
- `MEM-UC03` [P2] User customizes notifications (MEM-R07, MEM-R08)
  - Given a user, when disabling email notify and subscribing to a category, then preferences persist per project
- `MEM-UC04` [P3] User deletes own account (MEM-R09)
  - Given a signed-in user, when deleting the account, then their user record and session are removed from the project

## credits (CRD) - Per-user virtual credit ledger funding ideas, with transaction types, signup grants, admin adjustments and display formatting.
- **Balance**: project_id, user_id, balance
- **Transaction**: transaction_id, project_id, user_id, created, amount, transaction_type, target_id, summary
- **Fund**: project_id, user_id, target_id, fund_amount
- States Transaction: created -> recorded (append-only ledger; entries are never modified or deleted)
- `CRD-R01` Every balance change is recorded as an immutable transaction with type vote, income or adjustment.
- `CRD-R02` Funding an idea creates a Vote transaction targeting the idea; admin credit changes create Adjustment transactions targeting the acting admin.
- `CRD-R03` Income transactions credit users from project settings or API integrations without a funding target.
- `CRD-R04` Signup can grant a configured credit amount recorded with a configurable summary.
- `CRD-R05` Admins can create credit adjustments with arbitrary positive or negative amounts and an optional summary.
- `CRD-R06` Balance updates are conditional writes that reject any change driving the balance below zero.
- `CRD-R07` Per-target funding records track how much each user funded each idea and cannot go below zero on refund.
- `CRD-R08` Transaction search filters by type, amount range, creation range, user and target with pagination.
- `CRD-R09` Display formatting is presentation-only - ordered range rules apply multiplier, decimal limits, prefix and suffix to stored integer amounts.
- `CRD-R10` Credit purchase is external - the project config only supplies a redirect URL and button title.
- `CRD-R11` Merging ideas transfers funding records between targets without creating new transactions.

**Stories:**
- `CRD-UC01` [P1] User views credit balance and history (CRD-R01, CRD-R08)
  - Given a user with transactions, when fetching balance and history, then the balance matches the ledger and transactions list newest first with filters
- `CRD-UC02` [P1] Admin grants credits to a user (CRD-R05, CRD-R06)
  - Given an admin, when creating an adjustment of 100 credits, then balance increases by 100 and an Adjustment transaction is recorded
  - Given an adjustment exceeding the balance on a negative amount, when applied, then it is rejected
- `CRD-UC03` [P2] New user receives signup credits (CRD-R04)
  - Given signup credits configured at 5, when a user registers, then an Income transaction grants 5 credits
- `CRD-UC04` [P3] User browses funding history of an idea (CRD-R02, CRD-R07)
  - Given an idea with funders, when listing funders, then each funder shows their funded amount on that idea

## billing (BIL) - Billing accounts owning projects, subscription statuses gating active features, plans, trials and project lifecycle.
- **Account**: account_id, email, status, project_ids, plan, created
- **Plan**: base_plan_id, title, period, pricing, perks, features
- **Subscription**: status, period_end, provider
- States Account: active statuses (Active, ActiveTrial, ActivePaymentRetry, ActiveNoRenewal) -> Limited | NoPaymentMethod | Blocked | Cancelled
- `BIL-R01` Every project belongs to exactly one billing account; account admins manage all projects of their account.
- `BIL-R02` Subscription status gates active roles - _ACTIVE endpoints require the account status to be one of the active enums.
- `BIL-R03` Plans define pricing per period, included admins, MAU units and feature perks.
- `BIL-R04` Billing integrates Stripe for checkout, customer portal, trials and webhooks; KillBill support exists in the codebase.
- `BIL-R05` Projects can only be created, listed and deleted through account-scoped admin endpoints.
- `BIL-R06` The account owner can delete a project which triggers an emailed confirmation before removal.
- `BIL-R07` Super admins can search accounts, impersonate login, swap project owners, adjust credits, reset Stripe trials and delete accounts.
- `BIL-R08` Account signup supports admin-assisted registration and SSO GUID binding.
- `BIL-R09` Usage of posts, votes, comments and deletions is recorded against the account for billing metering.
- `BIL-R10` Invoices are retrievable from the billing provider integration.

**Stories:**
- `BIL-UC01` [P1] Account owner creates a project (BIL-R01, BIL-R05)
  - Given an account admin, when creating a project, then the project is owned by that account and manageable via admin endpoints
- `BIL-UC02` [P1] Subscription lapse restricts admin actions (BIL-R02)
  - Given an account whose subscription is not active, when calling an _ACTIVE admin endpoint, then access is denied while public content may remain
- `BIL-UC03` [P2] Owner deletes a project (BIL-R06)
  - Given the account owner, when requesting project deletion, then a confirmation email is sent before the project is removed
- `BIL-UC04` [P3] Super admin assists a customer (BIL-R07)
  - Given a super admin, when adjusting account credits or resetting a trial, then the operation applies across the account's projects

## engagement (ENG) - In-app notifications, category subscriptions, webhook listeners and third-party integrations emitting content events.
- **Notification**: notification_id, project_id, user_id, related_idea_id, related_comment_id, created, description
- **SubscriptionListener**: listener_url, event_type, project_id
- **WebhookEvent**: event_type, payload, dedup_key
- States Notification: created -> cleared (single or all)
- `ENG-R01` Notifications are per-user records referencing an idea or comment, created on replies, mentions, status and response changes.
- `ENG-R02` Users can list notifications with cursor pagination and clear individual or all notifications.
- `ENG-R03` Category subscriptions let users opt in or out of notifications per content category.
- `ENG-R04` Notification channels are email, iOS push, Android push and browser push toggles stored per user.
- `ENG-R05` Idea webhook events cover NEW, VOTE_CHANGED, FUNDING_CHANGED, EXPRESSIONS_CHANGED, RESPONSE_CHANGED, STATUS_CHANGED and TAG_CHANGED; user events cover NEW.
- `ENG-R06` Webhook listeners are configured per project with a listener URL and event type; deliveries are deduplicated.
- `ENG-R07` Status or response changes emit notifications and integration events unless suppressNotifications is set on the admin update.
- `ENG-R08` New posts, comments, votes, merges and status changes propagate to configured GitHub, GitLab, Jira and Slack integrations asynchronously.
- `ENG-R09` The Connect API exposes content to external systems authenticated by a shared connect token.
- `ENG-R10` Comment creation triggers reply notifications to parent comment authors and subscribers.

**Stories:**
- `ENG-UC01` [P1] Subscriber is notified of a status change (ENG-R01, ENG-R07)
  - Given a subscriber, when a moderator changes an idea's status, then a notification is created unless suppressed
- `ENG-UC02` [P1] User manages notification preferences (ENG-R03, ENG-R04)
  - Given a user, when toggling email off and subscribing to a category, then future notifications respect both settings
- `ENG-UC03` [P2] External system receives webhook events (ENG-R05, ENG-R06)
  - Given a registered listener for STATUS_CHANGED, when an idea status changes, then an event payload is delivered once
- `ENG-UC04` [P3] Integration mirrors content to GitHub (ENG-R08, ENG-R09)
  - Given GitHub integration configured, when a post is created, then a corresponding issue sync is triggered asynchronously

## Non-functional
- `NF01` Search and listings are cursor-paginated; comment search limits page size to a maximum of 50.
- `NF02` Sensitive endpoints are rate limited, for example idea creation allows 30 permits with challenge after 20 and voting 10 permits with challenge after 50.
- `NF03` User sessions are bound to a single project and live up to 300 days with auto-renewal; moderator rights are re-checked against the live user record.
- `NF04` Content identifiers are derived from content text deterministically, and GitHub/GitLab imports use deterministic IDs for deduplication.
- `NF05` The trend score uses exponential decay with a 7-day period over voting and expression activity.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 3ff683d on master; coverage is partial (ideas, voting, comments, projects, members, credits, billing, engagement).
- `A02` Roles map to endpoint annotations: PROJECT_USER for members, moderator flags for isMod users, account/project admin roles for staff, and SUPER_ADMIN/ADMINISTRATOR for operators.
- `A03` Credit display formatting is configuration-driven (ranges, multiplier, decimals, prefix, suffix) and does not change stored amounts.
- `A04` Config is versioned; clients receive HTTP 412 when the app configuration changed and must reload.

## Constraints
- **team**: ClearFlask maintainers and self-hosting operators (open-source community project)
- **deadline**: na: continuous upstream project without a fixed delivery deadline
- **budget_monthly**: na: open-source software; infrastructure costs are borne by each operator
- **infra_allowed**: ['java-17', 'mysql', 'dynamodb', 'elasticsearch', 'aws', 'kubernetes', 'linux']
- **infra_forbidden**: []

## Technical plan
- **backend**: Java 17 server (clearflask-server) with clearflask-api module and Netty HTTP client
- **frontend**: clearflask-frontend web application
- **storage**: MySQL for relational state; DynamoDB and Elasticsearch for scale stores (upstream)
- **search**: Elasticsearch
- **orchestration**: Kubernetes via the upstream clearflask-helm chart (constraints.infra_allowed)
- `D01` Project-scoped sessions bound to a single projectId
  - because: MEM-R01/MEM-R11 and NF03 isolate every request to one project; rejected global cross-project sessions; accepted_loss: no cross-project SSO; revisit_when: multi-project identity is requested
  - rejected: global sessions shared across projects
  - accepted_loss: users hold one session per project
  - revisit_when: multi-project SSO becomes a requirement
- `D02` Deterministic content-derived identifiers for ideas and comments
  - because: IDE-R04 and NF04 make IDs stable for deduplication and idempotent GitHub/GitLab imports; rejected random UUIDs; accepted_loss: retitling an idea changes derived identity handling; revisit_when: import sources change
  - rejected: random UUID identifiers
  - accepted_loss: title edits interact with derived IDs
  - revisit_when: import sources or ID scheme change
- `D03` Deploy on Kubernetes through the upstream Helm chart
  - because: constraints.infra_allowed lists kubernetes and the repo ships clearflask-helm; rejected bare-metal-only deployment; accepted_loss: cluster operational overhead; revisit_when: self-host demand shifts to simpler packaging
  - rejected: bare-metal or VM-only deployment
  - accepted_loss: operators must run a cluster
  - revisit_when: simpler self-host packaging is prioritized
- `D04` Two-phase credit funding: debit user balance before crediting the idea
  - because: VOT-R07 ordering guarantees balances never go negative; rejected single-phase transfer; accepted_loss: partial failure needs compensation; revisit_when: funding model changes
  - rejected: single-phase balance transfer
  - accepted_loss: mid-flight failures need rollback handling
  - revisit_when: the credit ledger model changes

## Data model
- **Account**: account_id: uuid, email: string, status: enum, project_ids: uuid[], plan: string, created: timestamp
  - project_ids -> Project (one-to-many)
- **Plan**: base_plan_id: string, title: string, period: enum, pricing: map, perks: string[], features: map
- **Subscription**: status: enum, period_end: timestamp, provider: string
- **Comment**: comment_id: string, project_id: uuid, idea_id: uuid, parent_comment_ids: uuid[], parent_comment_id_count: int, author_user_id: uuid, author_name: string, content: string, created: timestamp, edited: timestamp, vote_value: int, upvotes: int, downvotes: int, merged_post_id: uuid
  - project_id -> Project (many-to-one)
  - idea_id -> Idea (many-to-one)
  - author_user_id -> User (many-to-one)
  - parent_comment_ids -> Comment (one-to-many)
- **Balance**: project_id: uuid, user_id: uuid, balance: decimal
  - project_id -> Project (many-to-one)
  - user_id -> User (many-to-one)
- **Transaction**: transaction_id: uuid, project_id: uuid, user_id: uuid, created: timestamp, amount: decimal, transaction_type: enum, target_id: uuid, summary: string
  - project_id -> Project (many-to-one)
  - user_id -> User (many-to-one)
  - target_id -> Idea (many-to-one)
- **Fund**: project_id: uuid, user_id: uuid, target_id: uuid, fund_amount: decimal
  - user_id -> User (many-to-one)
  - target_id -> Idea (many-to-one)
- **Notification**: notification_id: uuid, project_id: uuid, user_id: uuid, related_idea_id: uuid, related_comment_id: uuid, created: timestamp, description: string
  - project_id -> Project (many-to-one)
  - user_id -> User (many-to-one)
  - related_idea_id -> Idea (many-to-one)
  - related_comment_id -> Comment (many-to-one)
- **SubscriptionListener**: listener_url: string, event_type: enum, project_id: uuid
  - project_id -> Project (many-to-one)
- **WebhookEvent**: event_type: enum, payload: map, dedup_key: string
- **Idea**: idea_id: string, project_id: uuid, author_user_id: uuid, title: string, description: string, category_id: uuid, status_id: uuid, tag_ids: uuid[], response: string, response_author_user_id: uuid, response_edited: timestamp, vote_value: int, expressions_value: int, funded: decimal, fund_goal: decimal, order: int, cover_img: string, visibility: enum, admin_notes: string, merged_to_post_id: uuid, merged_post_ids: uuid[], created: timestamp
  - project_id -> Project (many-to-one)
  - author_user_id -> User (many-to-one)
  - category_id -> Category (many-to-one)
  - status_id -> IdeaStatus (many-to-one)
  - tag_ids -> Tag (many-to-many)
  - merged_to_post_id -> Idea (many-to-one)
- **IdeaDraft**: draft_id: uuid, project_id: uuid, title: string, description: string, category_id: uuid, tag_ids: uuid[], last_saved: timestamp
  - project_id -> Project (many-to-one)
  - category_id -> Category (many-to-one)
- **User**: user_id: uuid, project_id: uuid, name: string, email: string, is_mod: bool, balance: decimal, pic: string, created: timestamp, email_verified: bool, notification_prefs: map, category_subscriptions: uuid[]
  - project_id -> Project (many-to-one)
  - category_subscriptions -> Category (many-to-many)
- **UserSession**: user_id: uuid, project_id: uuid, token: string, expires: timestamp
  - user_id -> User (many-to-one)
  - project_id -> Project (many-to-one)
- **Project**: project_id: uuid, account_id: uuid, slug: string, versioned_config: map, search_engine: string, created: timestamp
  - account_id -> Account (many-to-one)
- **Category**: category_id: uuid, name: string, color: string, user_creatable: bool, user_mergeable_category_ids: uuid[], workflow: map, support: map, tagging: map, visibility: enum
  - user_mergeable_category_ids -> Category (many-to-many)
- **IdeaStatus**: status_id: uuid, name: string, color: string, next_status_ids: uuid[], disable_funding: bool, disable_voting: bool, disable_expressions: bool, disable_idea_edits: bool, disable_comments: bool, disable_public_display: bool
  - next_status_ids -> IdeaStatus (many-to-many)
- **Tag**: tag_id: uuid, name: string, color: string
- **TagGroup**: tag_group_id: uuid, name: string, min_required: int, max_required: int, user_settable: bool, tag_ids: uuid[]
  - tag_ids -> Tag (many-to-many)
- **Board**: title: string, panels: map[]
- **Vote**: project_id: uuid, user_id: uuid, target_id: uuid, value: int, tenant_scope: string
  - user_id -> User (many-to-one)
  - project_id -> Project (many-to-one)
- **Expression**: project_id: uuid, user_id: uuid, target_id: uuid, expression: string, weight: int
  - user_id -> User (many-to-one)
  - project_id -> Project (many-to-one)

## Contracts
- Contract `idea-content-api` [http] ideas -> members -> clearflask-frontend (I, D, E, -, R, 0, 1, ,,  , I, D, E, -, R, 0, 2, ,,  , I, D, E, -, R, 0, 5, ,,  , I, D, E, -, R, 1, 1, ,,  , I, D, E, -, R, 1, 4)
  - idempotency: deterministic idea identifiers (IDE-R04)
- Contract `comment-api` [http] comments -> ideas -> members (C, M, T, -, R, 0, 1, ,,  , C, M, T, -, R, 0, 5, ,,  , C, M, T, -, R, 0, 9, ,,  , C, M, T, -, R, 1, 0)
  - idempotency: deterministic comment identifiers from content (CMT-R03)
- Contract `voting-api` [http] voting -> ideas -> comments -> members (V, O, T, -, R, 0, 1, ,,  , V, O, T, -, R, 0, 2, ,,  , V, O, T, -, R, 0, 3, ,,  , V, O, T, -, R, 0, 5, ,,  , V, O, T, -, R, 1, 0)
  - idempotency: one vote per user per target (VOT-R01)
- Contract `credit-funding-api` [http] credits -> voting -> members (C, R, D, -, R, 0, 1, ,,  , C, R, D, -, R, 0, 6, ,,  , C, R, D, -, R, 0, 7, ,,  , V, O, T, -, R, 0, 4, ,,  , V, O, T, -, R, 0, 7)
  - idempotency: per-target funding records cannot go below zero (CRD-R07)
- Contract `webhook-delivery` [event] engagement -> webhook-listeners (E, N, G, -, R, 0, 5, ,,  , E, N, G, -, R, 0, 6, ,,  , E, N, G, -, R, 0, 7)
  - idempotency: deliveries deduplicated by dedup_key (ENG-R06)
  - on_failure: failed deliveries retried per listener configuration; events also emitted to integrations
- Contract `notifications` [job] engagement -> email-provider -> push-providers (E, N, G, -, R, 0, 1, ,,  , E, N, G, -, R, 0, 3, ,,  , E, N, G, -, R, 0, 4, ,,  , E, N, G, -, R, 1, 0)
  - idempotency: notifications are per-user records cleared individually or in bulk (ENG-R02)
  - on_failure: channel delivery failures do not block content writes; notifications remain listed
- Contract `billing-stripe` [http] billing -> stripe (B, I, L, -, R, 0, 4, ,,  , B, I, L, -, R, 0, 9, ,,  , B, I, L, -, R, 1, 0)
  - idempotency: webhook-driven subscription state; invoices retrievable from provider (BIL-R10)
- Contract `integration-propagation` [http] engagement -> github -> gitlab -> jira -> slack (E, N, G, -, R, 0, 8, ,,  , P, R, J, -, R, 1, 0)
  - idempotency: deterministic import IDs deduplicate propagated content (IDE-R04)
- Contract `connect-api` [http] engagement -> connect-clients (E, N, G, -, R, 0, 9)
  - idempotency: shared connect token authentication (ENG-R09)

---
Gate status: OK
