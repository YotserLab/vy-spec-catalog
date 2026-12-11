# Spec (generated; do not edit)

**Publishing platform where staff create gated content and newsletters while members receive access through free, complimentary or paid subscriptions.**  (size M)

**Users:** staff_admin: Publication administrator who configures tiers, newsletters and member access; staff_editor: Editorial staff user who writes, publishes and schedules posts; member: Registered site member who reads gated content and manages subscriptions; visitor: Anonymous reader of public content; stripe_webhook: Stripe webhook or checkout callback that synchronizes subscription state

**Scope:** post drafting, publishing, scheduling, email-only sending and content gating; paid tier definition, pricing, trials, benefits and archiving; member subscription state, complimentary access, MRR and cancellation handling; newsletter configuration, sender verification, subscriptions and email recipient filtering

**Out of scope:** staff authentication, invitations, SSO and role administration; member magic-link authentication mechanics; theme rendering, editor UI and comment system; donation payments, offers, gifts and recommendation network; detailed Mailgun batch sending, bounce processing and deliverability infrastructure

## posts (PST) - Drafting, publishing, scheduling, access gating and revision behavior of posts and pages.
- **Post**: id, uuid, title, slug, status, type, visibility, published_at, published_by, newsletter_id, email_recipient_filter, lexical, html, plaintext, featured, created_at, updated_at
- **PostRevision**: id, post_id, lexical, title, custom_excerpt, feature_image, post_status, created_at
- **TierAccess**: post_id, tier_id, sort_order
- States Post: draft -> published -> draft; draft -> scheduled -> published | draft; email_only_published -> sent
- `PST-R01` A new post defaults to status draft, type post, featured false, email_recipient_filter all, and visibility from the publication default-content-visibility setting.
- `PST-R02` Public post queries are constrained to published posts; non-internal default queries also constrain type to post.
- `PST-R03` Changing a post directly from published to scheduled is rejected with a validation error telling the user the post is already published.
- `PST-R04` A scheduled post must have a valid published_at date; missing or invalid values are validation errors.
- `PST-R05` Scheduling or rescheduling through the public API rejects a published_at earlier than the configured threshold, whose default is two minutes before the current time; imports and internal contexts are exempt.
- `PST-R06` When a scheduled post within 2 minutes of publication is updated without material changes, the save is forcibly touched so the scheduler observes the update.
- `PST-R07` When a post first becomes published or sent without published_at, published_at is set to the current time and published_by to the acting user; later published_by changes are reverted except during imports.
- `PST-R08` newsletter_id is read-only in normal input and can only be assigned while publishing, scheduling or sending with a newsletter parameter matching an active newsletter slug.
- `PST-R09` An email_segment option is only applied when a newsletter is supplied in the same publish or schedule operation; otherwise email_recipient_filter is reset to all.
- `PST-R10` When a post returns to draft and no email has been sent for it, newsletter_id is cleared and email_recipient_filter resets to all.
- `PST-R11` An email-only post moving to published is stored as sent, while a non-email-only post moving to sent is coerced back to published.
- `PST-R12` Legacy visibility value status:-free normalizes to paid, and a visibility filter naming a member segment is rejected because access checks cannot evaluate segments in memory.
- `PST-R13` Public visibility permits everyone, members visibility permits any signed-in member, paid visibility requires member status other than free, and tiers visibility requires one of the post's tiers.
- `PST-R14` Post revisions are retained at most 25 per post and revision creation is throttled to one per 10 minutes per post.
- `PST-R15` Post slugs are generated from the requested slug or title and deduplicated across posts in every status, not only drafts.

**Stories:**
- `PST-UC01` [P1] Staff editor drafts a post and publishes it to the public site (PST-R01, PST-R02, PST-R07, PST-R15)
  - Given a draft post, when the editor publishes it without a date, then status becomes published and published_at is set to now
  - Given a published post, when a visitor queries the public content API, then the post is visible
- `PST-UC02` [P1] Staff editor schedules a post for future publication (PST-R03, PST-R04, PST-R05, PST-R06)
  - Given a draft with a valid future published_at, when the editor schedules it, then status becomes scheduled
  - Given a published post, when the editor tries to schedule it, then the transition is rejected
  - Given a scheduled post without published_at, when it is saved, then validation fails
- `PST-UC03` [P1] Staff editor publishes a post as a newsletter email to a segment (PST-R08, PST-R09, PST-R11)
  - Given an active newsletter slug, when the editor publishes with that newsletter, then newsletter_id is stored
  - Given an inactive newsletter slug, when the editor publishes with it, then the request is rejected
  - Given an email-only post, when it is published, then its stored status is sent
- `PST-UC04` [P1] Member accesses gated content according to visibility (PST-R12, PST-R13)
  - Given a public post, when a visitor opens it, then access is permitted
  - Given a members post and no signed-in member, when it is opened, then access is blocked
  - Given a tiers post, when a member holding one listed tier opens it, then access is permitted
- `PST-UC05` [P2] Staff editor unpublishes a post that was never emailed (PST-R10)
  - Given a published post with no email row, when it returns to draft, then newsletter linkage and recipient filtering are cleared
- `PST-UC06` [P2] Staff editor inspects recent revisions after repeated edits (PST-R14)
  - Given more than 25 revisions, when another revision is created, then older revisions outside the retention limit are not retained

## tiers (TIR) - Definition, validation, pricing, benefits and lifecycle of free and paid membership tiers.
- **Tier**: id, slug, name, description, welcome_page_url, status, visibility, type, trial_days, currency, monthly_price, yearly_price, created_at, updated_at
- **Benefit**: id, name, created_at, updated_at
- **StripePrice**: id, stripe_price_id, stripe_product_id, active, nickname, currency, amount, type, interval
- States Tier: active -> archived -> active
- `TIR-R01` Creating a tier with type free through the tiers API is rejected; new tiers created through that API are always type paid and status active.
- `TIR-R02` Tier status must be either active or archived; any other value is a validation error.
- `TIR-R03` Tier visibility must be either public or none; any other value is a validation error.
- `TIR-R04` Tier slug and name must be strings of at most 191 characters, and description must be a string of at most 191 characters when present.
- `TIR-R05` Paid-tier currency is required as a 3-letter code and is uppercased before saving; free tiers cannot have a currency.
- `TIR-R06` Paid-tier monthly and yearly prices must be non-negative safe integers in the smallest currency unit and may not exceed 9999999999.
- `TIR-R07` A paid tier without an explicit monthly price defaults to 500 minor units and without a yearly price defaults to 5000 minor units.
- `TIR-R08` Free tiers cannot have monthly price, yearly price or trial days; paid-tier trial days must be a safe integer greater than or equal to 0.
- `TIR-R09` Benefit names are trimmed, duplicates differing only by case are removed, and an existing benefit with the same case-insensitive name is reused instead of duplicated.
- `TIR-R10` Changing a tier to active emits a tier-activated domain event and changing it to archived emits a tier-archived domain event.
- `TIR-R11` Changing any part of paid-tier pricing emits one tier-price-change event only when currency, monthly price or yearly price actually changed.
- `TIR-R12` The default paid tier is read as the first active tier of type paid.

**Stories:**
- `TIR-UC01` [P1] Staff admin creates a paid tier with monthly and yearly prices (TIR-R01, TIR-R05, TIR-R06, TIR-R07)
  - Given currency usd and no explicit prices, when the admin creates a paid tier, then currency is USD and defaults are 500 monthly and 5000 yearly
  - Given a negative monthly price, when the admin creates the tier, then validation fails
- `TIR-UC02` [P1] Staff admin archives a tier that should no longer be sold (TIR-R02, TIR-R10)
  - Given an active tier, when the admin archives it, then status becomes archived and a tier-archived event is emitted
- `TIR-UC03` [P2] Staff admin configures a trial and benefits for a tier (TIR-R08, TIR-R09)
  - Given trialDays 14, when the admin saves a paid tier, then the trial length is 14 days
  - Given benefits 'Support' and 'support', when the tier is saved, then only one benefit remains
- `TIR-UC04` [P2] Staff admin updates pricing without touching unrelated fields (TIR-R06, TIR-R11)
  - Given only the monthly price changes, when the tier is saved, then one price-change event is emitted
  - Given identical pricing, when the tier is saved, then no price-change event is emitted
- `TIR-UC05` [P3] Staff admin attempts to create a free tier manually (TIR-R01)
  - Given type free in the create request, when the admin submits it, then the request is rejected

## memberships (MBR) - Member subscription state, paid access, complimentary tiers, MRR calculation and cancellation synchronization.
- **Member**: id, uuid, transient_id, email, status, email_disabled, email_count, email_opened_count, enable_comment_notifications, created_at, updated_at
- **MemberProduct**: id, member_id, product_id, expiry_at, sort_order
- **StripeCustomerSubscription**: id, customer_id, subscription_id, status, cancel_at_period_end, current_period_end, start_date, stripe_price_id, plan_interval, plan_amount, plan_currency, mrr, offer_id
- **MemberPaidSubscriptionEvent**: id, member_id, source, type, subscription_id, from_plan, to_plan, mrr_delta, created_at
- States Member: free -> paid | comped | gift; paid -> free; comped -> free; gift -> free
- States StripeCustomerSubscription: incomplete -> active | trialing | incomplete_expired; active -> past_due | unpaid | canceled; trialing -> active | canceled
- `MBR-R01` A new member defaults to status free, email_count 0, email_opened_count 0 and enable_comment_notifications true.
- `MBR-R02` Stripe subscription statuses active, trialing, unpaid and past_due grant the member access to the subscription's tier.
- `MBR-R03` A price whose nickname is Complimentary in any letter case gives the member comped status; any other active paid subscription gives paid status.
- `MBR-R04` When no active subscription or linked product remains, member status becomes free; linked products without an active paid subscription produce comped status.
- `MBR-R05` For paid-subscription event classification, Stripe status canceled maps to expired, cancel_at_period_end true maps to canceled, an access-granting status maps to active, and everything else maps to inactive.
- `MBR-R06` Subscription MRR is 0 while status is trialing, incomplete, incomplete_expired or canceled, and also whenever cancel_at_period_end is true.
- `MBR-R07` MRR uses the smallest currency unit: month prices count once, year prices use floor division by 12, week prices multiply by 4 and day prices multiply by 30.
- `MBR-R08` A discount that lasts forever reduces MRR by its amount or percentage, never below 0; temporary discounts do not reduce MRR.
- `MBR-R09` An incomplete checkout is not recorded as a paid conversion; when it first leaves incomplete, the created event is recorded only if no created event already exists for that subscription.
- `MBR-R10` A subscription changing from canceled to active records event type reactivated; other event types use the updated lifecycle classification.
- `MBR-R11` When a subscription moves from an access-granting classification to canceled or expired, a subscription-cancelled domain event is dispatched, with cancelNow true only for expired.
- `MBR-R12` An existing paid member cannot create another checkout for a subscription; the checkout is rejected with CANNOT_CHECKOUT_WITH_EXISTING_SUBSCRIPTION and an unauthenticated requester is sent a sign-in link.
- `MBR-R13` Expired complimentary member-product rows are deleted in one transaction; members still comped become free with a comped-to-free status event, while gift-member rows are left for gift cleanup.
- `MBR-R14` Member status, product links, subscription rows and paid-subscription events are written transactionally so retries do not persist half-applied subscription changes.

**Stories:**
- `MBR-UC01` [P1] Member completes checkout and gains paid access (MBR-R02, MBR-R03, MBR-R09, MBR-R14)
  - Given an incomplete Stripe subscription, when checkout completes and it becomes active, then the member gains paid status and one created event exists
  - Given an active subscription, when gated content checks access, then the subscription grants its tier
- `MBR-UC02` [P1] Existing paid member attempts to buy another subscription (MBR-R12)
  - Given a signed-in paid member, when they open checkout for another subscription, then checkout is rejected with CANNOT_CHECKOUT_WITH_EXISTING_SUBSCRIPTION
- `MBR-UC03` [P1] Stripe webhook synchronizes a cancellation at period end (MBR-R05, MBR-R06, MBR-R11)
  - Given an active subscription, when cancel_at_period_end becomes true, then event classification is canceled and MRR becomes 0
  - Given the subscription later becomes canceled, when the webhook is processed, then cancellation is treated as expired access
- `MBR-UC04` [P2] Staff admin grants a complimentary tier that later expires (MBR-R03, MBR-R04, MBR-R13)
  - Given a complimentary price, when it is linked, then the member status is comped
  - Given an expired comped product row, when cleanup runs, then the row is deleted and a still-comped member becomes free
- `MBR-UC05` [P2] Finance reporting derives recurring revenue from subscription cadence (MBR-R06, MBR-R07, MBR-R08)
  - Given a yearly price of 12000, when MRR is calculated, then it is 1000 minor units
  - Given a trialing subscription, when MRR is calculated, then it is 0
- `MBR-UC06` [P3] Member reactivates a canceled subscription (MBR-R10)
  - Given a subscription whose stored status is canceled, when Stripe updates it to active, then a reactivated paid-subscription event is recorded

## newsletters (NWS) - Newsletter configuration, member subscription assignment, sender verification and newsletter email sending lifecycle.
- **Newsletter**: id, uuid, name, description, slug, sender_name, sender_email, sender_reply_to, status, visibility, subscribe_on_signup, sort_order, feedback_enabled, created_at, updated_at
- **MemberNewsletter**: id, member_id, newsletter_id
- **Email**: id, uuid, post_id, newsletter_id, status, recipient_filter, track_opens, track_clicks, delivered_count, opened_count, failed_count, preflight_email_count, created_at, updated_at
- **EmailBatch**: id, email_id, member_segment, status, recipient_count, fallback_sending_domain, created_at, updated_at
- States Newsletter: active -> archived -> active
- States Email: pending -> submitting -> submitted | failed; failed -> pending -> submitting
- `NWS-R01` Newsletter name and slug are required, unique and at most 191 characters; status is limited to active or archived.
- `NWS-R02` A new newsletter defaults to active, sender_reply_to newsletter, visibility members, subscribe_on_signup true, sort_order 0 and feedback_enabled false.
- `NWS-R03` A newly created newsletter receives the next available active-newsletter sort_order, which is the current maximum plus 1 or 0 when none exists.
- `NWS-R04` Creating a newsletter with opt_in_existing subscribes every member already subscribed to an active newsletter in the same transaction and reports the opted-in member count in response metadata.
- `NWS-R05` A database uniqueness failure while creating or editing a newsletter is converted into a validation error on the name property.
- `NWS-R06` Creating an active newsletter or reactivating an archived one first checks the configured newsletters limit and rejects the operation when it would exceed the limit.
- `NWS-R07` Custom sender_email and custom sender_reply_to values are validated against the sending-domain policy; disallowed addresses are validation errors.
- `NWS-R08` A sender address requiring verification is not saved immediately; a verification email is sent and the token may update only sender_email or sender_reply_to.
- `NWS-R09` Newsletter verification tokens are valid for 24 hours from creation and for 10 minutes after first use.
- `NWS-R10` A new email defaults to status pending, recipient_filter status:-free, open and click tracking disabled, and delivered/opened/failed counts of 0.
- `NWS-R11` Legacy email recipient_filter values free and paid are normalized to status:free and status:-free on both read and write.
- `NWS-R12` A newsletter email can only start, resume or retry while its post status is published or sent; a pending email whose post is no longer sendable is marked failed.
- `NWS-R13` The sending job claims only a pending email inside a row lock; emails already submitting, submitted or failed are skipped as duplicate work.
- `NWS-R14` A send requested more than 86400000 milliseconds before a job starts is marked failed rather than started, while a send already under way is allowed to finish.
- `NWS-R15` Bulk email preparation uses a default maximum batch size of 1000 recipients and a default batch-creation concurrency of 2.

**Stories:**
- `NWS-UC01` [P1] Staff admin creates a newsletter and opts in existing subscribers (NWS-R01, NWS-R02, NWS-R03, NWS-R04)
  - Given members subscribed to an active newsletter, when the admin creates a newsletter with opt_in_existing, then those members are linked to the new newsletter in the same transaction
  - Given no active newsletters, when one is created, then its sort_order is 0
- `NWS-UC02` [P1] Staff admin configures a custom sender address (NWS-R07, NWS-R08, NWS-R09)
  - Given a custom sender requiring verification, when the admin saves the newsletter, then the address is withheld and a verification email is sent
  - Given a verification token for another property, when it is redeemed, then the update is rejected
- `NWS-UC03` [P1] Staff admin reactivates an archived newsletter within plan limits (NWS-R01, NWS-R06)
  - Given an archived newsletter and available newsletter capacity, when the admin activates it, then status becomes active
  - Given the newsletter limit is reached, when the admin activates another newsletter, then the operation is rejected
- `NWS-UC04` [P1] Published post email is prepared and submitted in batches (NWS-R10, NWS-R12, NWS-R13, NWS-R15)
  - Given a pending email for a published post, when the job runs, then the email becomes submitting under the row lock and batches are prepared
  - Given a second job for the same email after the claim, when it runs, then it skips because status is no longer pending
- `NWS-UC05` [P2] Staff admin retries a failed newsletter email (NWS-R12, NWS-R13)
  - Given a failed email whose post is still published, when retry starts, then status returns to pending before a new send job is scheduled
  - Given a failed email whose post is draft, when retry starts, then the retry is rejected
- `NWS-UC06` [P2] Legacy paid recipient filters remain compatible (NWS-R11)
  - Given a stored recipient_filter of paid, when the email is read or written, then it is represented as status:-free

## Non-functional
- `NF01` Public content queries only expose published posts by default; internal contexts may query other statuses.
- `NF02` Money amounts are stored as integers in the smallest currency unit and currencies are normalized to uppercase 3-letter codes.
- `NF03` Multi-row subscription and comped-cleanup writes are transactional so member status, tier links and events commit or roll back together.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit c5c429f on main; coverage is partial and limited to the stated focus.
- `A02` Staff roles are abstracted as staff_admin and staff_editor; exact Ghost role-to-permission matrix is outside the extraction focus.

## Constraints
- **team**: Ghost Foundation open-source community
- **deadline**: na: rolling community releases on the maintainer schedule
- **budget_monthly**: na: self-hosted Node.js application; optional managed services (mail, payments, storage) carry their own costs
- **infra_allowed**: ['single Node.js host running Ghost core with SQLite or MySQL', 'reverse proxy such as nginx or Caddy', 'optional Redis for multi-instance caching', 'SMTP relay or transactional email provider', 'S3-compatible object storage for media']
- **infra_forbidden**: ['mandatory multi-node cluster', 'mandatory Kubernetes deployment', 'mandatory proprietary database']

## Technical plan
- **web**: Node.js/TypeScript monorepo; Ghost core is an Express application served behind a reverse proxy (nginx or Caddy)
- **orm**: Bookshelf models over Knex query builder with knex-migrator migrations; MySQL in production, SQLite3 for simple installs
- **jobs**: in-process Ghost job queue for scheduled posts, email batches and webhook deliveries; optional Redis (cache-manager-ioredis) only for multi-instance setups
- **billing**: Stripe Checkout and webhooks synchronized into local subscription rows
- **mail**: transactional/bulk email through configured providers (SMTP or services such as Mailgun)
- **frontend**: Handlebars public themes plus shipped client apps (admin, portal) in the pnpm workspace
- `D01` Keep a single Node.js process owning the Express app, Bookshelf models and job queue
  - because: PST/NWS rules rely on in-process scheduled jobs and row locks; upstream runs one core process per instance
  - rejected: splitting jobs or API into separate deployables
  - accepted_loss: horizontal scale requires the optional shared Redis cache and load balancer
  - revisit_when: a deployment needs more than a handful of instances
- `D02` Store money as integers in the smallest currency unit and normalize currency codes to uppercase
  - because: NF02 and TIR/MBR rules require exact minor-unit arithmetic for prices and MRR
  - rejected: floating-point currency columns
  - accepted_loss: callers must convert major units at API boundaries
  - revisit_when: a currency without two decimals is supported
- `D03` Write member status, product links, subscription rows and paid-subscription events in one transaction
  - because: NF03 and MBR-R14 require membership state to commit or roll back atomically on Stripe callbacks
  - rejected: updating member status in a separate step after subscription sync
  - accepted_loss: comped cleanup and webhook retries must re-derive status idempotently
  - revisit_when: subscription sources beyond Stripe need different consistency rules
- `D04` Let staff gate posts by visibility expressions evaluated per member segment
  - because: PST-R12 and PST-R13 resolve paid, members and custom segment visibility at read time
  - rejected: duplicating posts per audience
  - accepted_loss: visibility evaluation adds per-request cost for gated content
  - revisit_when: gated-content traffic makes evaluation a bottleneck

## Data model
- **Member**: id, uuid, transient_id, email, status, email_disabled, email_count, email_opened_count, enable_comment_notifications, created_at, updated_at
  - member_id -> MemberProduct (one-to-many)
  - member_id -> MemberNewsletter (one-to-many)
  - member_id -> MemberPaidSubscriptionEvent (one-to-many)
- **MemberProduct**: id, member_id, product_id, expiry_at, sort_order
  - member_id -> Member (many-to-one)
  - product_id -> Tier (many-to-one)
- **StripeCustomerSubscription**: id, customer_id, subscription_id, status, cancel_at_period_end, current_period_end, start_date, stripe_price_id, plan_interval, plan_amount, plan_currency, mrr, offer_id
- **MemberPaidSubscriptionEvent**: id, member_id, source, type, subscription_id, from_plan, to_plan, mrr_delta, created_at
  - member_id -> Member (many-to-one)
- **Tier**: id, slug, name, description, welcome_page_url, status, visibility, type, trial_days, currency, monthly_price, yearly_price, created_at, updated_at
  - product_id -> MemberProduct (one-to-many)
  - tier_id -> TierAccess (one-to-many)
- **Benefit**: id, name, created_at, updated_at
- **StripePrice**: id, stripe_price_id, stripe_product_id, active, nickname, currency, amount, type, interval
- **Post**: id, uuid, title, slug, status, type, visibility, published_at, published_by, newsletter_id, email_recipient_filter, lexical, html, plaintext, featured, created_at, updated_at
  - post_id -> PostRevision (one-to-many)
  - post_id -> TierAccess (one-to-many)
  - newsletter_id -> Newsletter (many-to-one)
- **PostRevision**: id, post_id, lexical, title, custom_excerpt, feature_image, post_status, created_at
  - post_id -> Post (many-to-one)
- **TierAccess**: post_id, tier_id, sort_order
  - post_id -> Post (many-to-one)
  - tier_id -> Tier (many-to-one)
- **Newsletter**: id, uuid, name, description, slug, sender_name, sender_email, sender_reply_to, status, visibility, subscribe_on_signup, sort_order, feedback_enabled, created_at, updated_at
  - newsletter_id -> MemberNewsletter (one-to-many)
  - newsletter_id -> Email (one-to-many)
  - newsletter_id -> Post (one-to-many)
- **MemberNewsletter**: id, member_id, newsletter_id
  - member_id -> Member (many-to-one)
  - newsletter_id -> Newsletter (many-to-one)
- **Email**: id, uuid, post_id, newsletter_id, status, recipient_filter, track_opens, track_clicks, delivered_count, opened_count, failed_count, preflight_email_count, created_at, updated_at
  - post_id -> Post (many-to-one)
  - newsletter_id -> Newsletter (many-to-one)
  - email_id -> EmailBatch (one-to-many)
- **EmailBatch**: id, email_id, member_segment, status, recipient_count, fallback_sending_domain, created_at, updated_at
  - email_id -> Email (many-to-one)

## Contracts
- Contract `publishing_api` [http] posts -> tiers -> newsletters -> memberships (PST-R01, PST-R02, PST-R03, PST-R04, PST-R07, PST-R13, TIR-R12, MBR-R02)
- Contract `member_portal` [screen] memberships -> tiers -> newsletters -> posts (MBR-R01, MBR-R04, PST-R13, NWS-R11)
- Contract `stripe_webhook` [http] Stripe payments platform -> memberships -> tiers (MBR-R02, MBR-R03, MBR-R05, MBR-R09, MBR-R10, MBR-R11, MBR-R14)
- Contract `checkout_session` [http] memberships -> Stripe payments platform (MBR-R03, MBR-R06, MBR-R07, MBR-R08, MBR-R12)
- Contract `newsletter_send` [job] newsletters -> memberships -> posts (NWS-R10, NWS-R12, NWS-R13, NWS-R14, NWS-R15)
  - on_failure: emails stuck in submitting are reclaimed by the row lock; sends older than 24 hours are marked failed; batch preparation retries per segment

---
Gate status: OK
