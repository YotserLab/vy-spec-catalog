# Spec (generated; do not edit)

**Self-hosted media portal where users upload videos and files, the system transcodes them, and content is published through configurable visibility states.**  (size L)

**Users:** viewer: Anonymous or registered visitor who browses, searches, watches and engages with public and unlisted media; uploader: Registered user allowed to upload media, organize playlists and channels, and comment; contributor: RBAC member with contributor role who can contribute media inside assigned categories; editor: MediaCMS editor (is_editor/is_manager/superuser) who reviews, features and moderates all content; admin: Superuser who manages users, roles, identity providers, encode profiles and portal settings; manager: MediaCMS manager flag holder who approves users and manages RBAC categories; member: RBAC group member with read access scoped to assigned categories; lti_platform: External LMS that embeds media through LTI launches and grants scoped access

**Scope:** media upload, type detection, metadata extraction and lifecycle states; encoding profiles, chunked transcoding pipeline, HLS packaging, previews, trimming and transcription; categories, tags, playlists, channels, search and listing rules; visibility states (private, unlisted, public) and per-media access control; RBAC groups and roles, per-media shares and nginx x-accel file authorization; comments, ratings, likes, dislikes, views, reports and notifications; user accounts, approval, roles, identity-provider SSO mappings and LTI integration

**Out of scope:** React frontend and Django template rendering details; ffmpeg/Bento4/whisper command internals beyond pipeline behavior; Moodle LMS plugin internals; SAML/OAuth provider configuration internals (django-allauth); deployment packaging, docker-compose and migration service internals; admin UI screens and i18n translation workflow

## media (MED) - Media asset lifecycle from upload through type detection, state transitions and listing eligibility.
- **Media**: uid, friendly_token, title, description, media_type, state, encoding_status, listable, is_reviewed, user, category, tags, channel, duration, views, likes, dislikes, reported_times, media_file, thumbnail, poster, sprites, hls_file, preview_file_path, allow_download, enable_comments, featured, user_featured, password, add_date, edit_date
- States Media: private -> public | unlisted -> private
- `MED-R01` On creation the media state defaults from the portal workflow setting: public workflow yields public, unlisted yields unlisted, private yields private, and private_verified yields unlisted only for advanced users.
- `MED-R02` listable is recomputed on every save and is true only when state is public, encoding_status is success and is_reviewed is true.
- `MED-R03` Image and PDF uploads get encoding_status success immediately; video and audio are probed for metadata, and files that fail probing get an empty media_type and encoding_status fail.
- `MED-R04` An uploaded file whose detected type is not in the allowed upload types is deleted; if it was public it is demoted to unlisted.
- `MED-R05` A media gets a unique UUID uid and a unique 9-character friendly_token generated on first save; the token is the public identifier in URLs.
- `MED-R06` Title and description are HTML-stripped on save, title is truncated to 100 characters, and an empty title falls back to the uploaded filename.
- `MED-R07` Replacing the media file triggers async reprocessing and thumbnail regeneration; changing thumbnail_time regenerates the thumbnail; toggling whisper flags on video or audio creates transcription requests.
- `MED-R08` Upload requires an authenticated user passing the CAN_ADD_MEDIA policy (all, verified email or advancedUser) and an optional per-user upload cap.
- `MED-R09` Non-editor users cannot set state to public unless the portal workflow is public, and under private or unlisted workflows their allowed targets are constrained by get_next_state.
- `MED-R10` Bulk state changes reject public for non-editors when the workflow is not public, and can optionally strip all sharing permissions and RBAC categories.
- `MED-R11` Media owner, editors and superusers may delete media; deletion cascades to encodings, comments, ratings, actions and shares.
- `MED-R12` Media text fields feed a Postgres full-text search vector built from title, description, author, tags, categories and subtitle text with stop words removed.
- `MED-R13` Per-media flags allow_download and enable_comments gate the download option and comment posting; featured and user_featured mark media for featured listings.
- `MED-R14` Media counters views, likes, dislikes and reported_times are only mutated through the recorded-action pipeline, never directly by clients.

**Stories:**
- `MED-UC01` [P1] User uploads a video (MED-R05, MED-R08, MED-R03)
  - Given an authenticated user allowed to upload, when a video file is submitted, then a Media row is created with uid, friendly_token and default workflow state
  - Given a disallowed file type, when upload completes, then the file is removed and a public media is demoted to unlisted
  - Given an unprobeable file, when media_init runs, then media_type is cleared and encoding_status becomes fail
- `MED-UC02` [P1] Media becomes listable only when fully ready (MED-R02, MED-R03)
  - Given a public reviewed video still encoding, when saved, then listable stays false until encoding_status is success
  - Given encoding finishes successfully, when post_encode_actions saves, then listable becomes true if state is public and reviewed
  - Given an image upload, when probed, then encoding_status is immediately success
- `MED-UC03` [P1] Non-editor respects workflow limits on publishing (MED-R01, MED-R09, MED-R10)
  - Given PORTAL_WORKFLOW is unlisted, when a regular user tries to set a media public, then the transition is rejected or clamped
  - Given an editor, when setting any of the three states, then the transition is always allowed
  - Given bulk set_state with remove_sharing, when applied, then MediaPermission rows and RBAC categories are stripped
- `MED-UC04` [P2] Owner edits media metadata (MED-R06, MED-R07, MED-R11)
  - Given HTML in the title, when saved, then tags are stripped and the title capped at 100 characters
  - Given a new media file on an existing media, when saved, then async reprocessing is scheduled
  - Given the owner deletes their media, when the delete runs, then encodings, comments and shares are removed by cascade

## catalog (CAT) - Categories, tags, playlists, channels and search/listing organization around media.
- **Category**: uid, title, description, user, is_global, is_rbac_category, identity_provider, is_lms_course, lti_platform, lti_context_id, media_count, thumbnail
- **Tag**: title, user, media_count, listings_thumbnail
- **Playlist**: uid, friendly_token, title, description, user, media
- **PlaylistMedia**: playlist, media, ordering
- **Channel**: title, description, user, subscribers, friendly_token, banner_logo
- **RatingCategory**: title, description, enabled
- `CAT-R01` Category title and description are HTML-stripped on save, and media_count counts every media in the category regardless of visibility.
- `CAT-R02` A category thumbnail resolves in order: processed thumbnail, listings_thumbnail, thumbnail of the most-viewed public media, then a default image.
- `CAT-R03` Tag titles are sanitized to alphanumeric characters and spaces, truncated to 100 characters and unique; tag media_count counts only public reviewed media.
- `CAT-R04` Toggling a category's is_rbac_category flag clears its listings_thumbnail and bumps the access-version cache so authorization caches invalidate.
- `CAT-R05` When identity-provider integration is enabled, adding an RBAC group to a category auto-creates the matching IdentityProviderCategoryMapping and removal deletes it.
- `CAT-R06` A playlist gets a unique 12-character friendly_token, its media_count counts only listable media, and items carry an explicit ordering value.
- `CAT-R07` Every registered user automatically receives a default Channel; channels hold subscribers and their own friendly_token.
- `CAT-R08` Text search runs against a Postgres tsvector built with the simple configuration over the aggregated media search field.
- `CAT-R09` Media listings support sorting by title, add_date, edit_date, views and likes in both directions, and filtering by category, tag, author and state.
- `CAT-R10` A category may be bound to an identity provider or flagged as an LMS course linked to an LTI platform and context id.

**Stories:**
- `CAT-UC01` [P1] Editor organizes media into categories and tags (CAT-R01, CAT-R03, CAT-R09)
  - Given HTML in a category title, when saved, then markup is stripped
  - Given a tag with punctuation, when saved, then only alphanumeric and spaces remain and length caps at 100
  - Given a search listing, when sorted by views descending, then only listable media appear ordered by views
- `CAT-UC02` [P1] User builds a playlist (CAT-R06)
  - Given a new playlist, when saved, then a unique 12-char friendly_token is generated
  - Given a private media added to a playlist, when counting, then media_count excludes non-listable items
  - Given reordered items, when ordering is set, then PlaylistMedia ordering reflects the new sequence
- `CAT-UC03` [P2] RBAC category syncs with identity provider (CAT-R04, CAT-R05)
  - Given USE_IDENTITY_PROVIDERS on, when a group is added to a category, then an IdentityProviderCategoryMapping row appears
  - Given the flag flipped off, when saved, then listings_thumbnail is cleared and access caches invalidate
- `CAT-UC04` [P3] User subscribes to a channel (CAT-R07, CAT-R10)
  - Given a new user registration, when the user is created, then a default channel exists for them
  - Given an LMS course category, when configured, then it links an LTI platform and context id

## encoding (ENC) - Transcoding profiles, chunked encoding pipeline, HLS packaging, previews, trimming and transcription.
- **EncodeProfile**: name, extension, resolution, codec, active, description
- **Encoding**: media, profile, status, progress, retries, chunk, chunk_file_path, chunks_info, task_id, worker, commands, logs
- **TranscriptionRequest**: media, status, translate_to_english, logs
- **VideoTrimRequest**: media, status, video_action, trim_style, timestamps
- **VideoChapterData**: media, data
- States Encoding: pending -> running -> success | fail
- States TranscriptionRequest: pending -> running -> success | fail
- States VideoTrimRequest: initial -> running -> success | fail
- `ENC-R01` Encoding a video creates one Encoding per active EncodeProfile; profiles whose resolution exceeds the source height are skipped unless listed in the minimum-resolutions-to-encode setting.
- `ENC-R02` Videos longer than the chunkize threshold are first remuxed into fixed-length MKV segments, then each chunk is encoded per profile; the preview profile always encodes the whole file first.
- `ENC-R03` If chunking fails to produce segments, the media falls back to normal per-profile encoding.
- `ENC-R04` When force is false, duplicate encodings for the same media and profile (or chunk file) are discarded and only one proceeds.
- `ENC-R05` Media encoding_status aggregates child encodings: success when any non-chunk mp4 or webm succeeded, running when any is running, otherwise fail or pending.
- `ENC-R06` HLS packaging runs Bento4 mp4hls over successful non-chunk h264 mp4 encodings into a per-media uid directory with 4-second segments and a master.m3u8, whose path is stored on the media.
- `ENC-R07` The preview profile produces a short preview clip stored as the media preview_file_path; a delete action clears it.
- `ENC-R08` An encoding task failure marks the Encoding fail, kills the ffmpeg process and triggers post-encode actions that refresh media encoding_status.
- `ENC-R09` Minimum-resolution profiles are encoded even for shorter sources and are scheduled with a different queue priority than regular profiles.
- `ENC-R10` Changing whisper transcription flags on video or audio creates TranscriptionRequest rows and schedules transcription tasks, deduplicated per translate flag.
- `ENC-R11` A video trim request moves initial to running, and its post-trim action fires after the last successful h264 encoding completes.
- `ENC-R12` Subtitle files must be WebVTT; conversion to SRT is done on demand and subtitle text feeds the media search vector.
- `ENC-R13` Chapter data is stored as JSON per media and normalized to entries with startTime, endTime and chapterTitle on read.

**Stories:**
- `ENC-UC01` [P1] Video upload fans out to encode profiles (ENC-R01, ENC-R04, ENC-R05)
  - Given three active profiles and a 1080p source, when encoding starts, then one Encoding row per eligible profile is created
  - Given a 360p source, when a 1080p profile is evaluated, then it is skipped unless it is a minimum-resolution profile
  - Given one mp4 encoding succeeds, when status is recomputed, then media encoding_status becomes success
- `ENC-UC02` [P1] Long video is chunked before encoding (ENC-R02, ENC-R03, ENC-R08)
  - Given a video over the chunkize threshold, when encoding starts, then the file is remuxed into segments and each chunk gets its own Encoding rows
  - Given chunking produces no segments, when the fallback runs, then normal per-profile encoding is queued
  - Given an encoding task crashes, when on_failure runs, then status is fail and ffmpeg is killed
- `ENC-UC03` [P2] HLS and preview artifacts are produced (ENC-R06, ENC-R07, ENC-R11)
  - Given successful h264 mp4 encodings, when create_hls runs, then a master.m3u8 and segments exist under the media uid directory
  - Given the preview profile completes, when post actions run, then preview_file_path points at the preview clip
  - Given a running trim request, when the last h264 encoding succeeds, then post_trim_action fires and the request becomes success
- `ENC-UC04` [P3] User requests transcription and subtitles (ENC-R10, ENC-R12, ENC-R13)
  - Given whisper flags enabled on a video, when saved, then TranscriptionRequest rows are created for each requested mode
  - Given a VTT subtitle upload, when converted, then an SRT copy is produced on demand
  - Given malformed chapter JSON, when read, then invalid entries are filtered out

## access (ACC) - Role flags, RBAC groups and categories, per-media shares and protected file authorization.
- **RBACGroup**: uid, name, description, identity_provider, categories
- **RBACMembership**: user, rbac_group, role, joined_at
- **MediaPermission**: owner_user, user, media, permission, source
- **UserFlags**: is_superuser, is_staff, is_editor, is_manager, advancedUser, is_approved
- `ACC-R01` A MediaCMS editor is a superuser, manager or editor flag holder; a manager is a superuser or manager flag holder; editors bypass most per-object checks.
- `ACC-R02` Media access resolves in tiers — owner, RBAC member-or-above via any media category, or explicit MediaPermission — with viewer allowing any access, editor/owner enabling contribution and owner enabling owner actions.
- `ACC-R03` Private media is hidden from anonymous users and non-members across media detail, comments, playlists and protected file serving.
- `ACC-R04` Unlisted media is reachable by direct link but never appears in listings because listable requires the public state.
- `ACC-R05` The x-accel authorization endpoint decides protected file access from the decoded path alone, resolves the owning media uid positionally or by stored path, caches decisions, and denies traversal or unresolvable paths.
- `ACC-R06` RBAC groups are unique per identity provider on uid and name; memberships are unique per user, group and role; roles rank member below contributor below manager.
- `ACC-R07` Category edits are allowed for managers always, and for RBAC categories only to managers of the owning group; contributors cannot rename categories.
- `ACC-R08` A media share is unique per user and media with levels viewer, editor or owner, and a source distinguishing LTI embed grants from explicit grants.
- `ACC-R09` Flipping a category's RBAC flag or changing group-category membership bumps the access-version counter that keys authorization caches.
- `ACC-R10` Non-editor media updates require contributor-level access; deletes are limited to owner, editors and superusers.
- `ACC-R11` Identity-provider group role mappings translate IdP group attributes into member, contributor or manager membership roles.

**Stories:**
- `ACC-UC01` [P1] Private media stays hidden from strangers (ACC-R03, ACC-R05)
  - Given private media, when an anonymous user requests its file or API detail, then access is denied
  - Given a member with a share, when they request the file, then the auth endpoint allows it
  - Given a path with .. segments, when the auth endpoint evaluates it, then it is denied
- `ACC-UC02` [P1] RBAC group grants category-scoped access (ACC-R02, ACC-R06, ACC-R11)
  - Given a user in a contributor membership of a group owning a category, when they access media in that category, then contributor checks pass
  - Given two groups with the same name under different IdPs, when created, then both are allowed because uniqueness is per provider
  - Given an IdP group attribute mapped to manager, when the user logs in via SSO, then their membership role becomes manager
- `ACC-UC03` [P2] Editor shares media explicitly (ACC-R08, ACC-R02)
  - Given a media, when an editor grants owner to a user, then that user passes owner-level checks for it
  - Given an existing share for the same user and media, when granted again, then uniqueness prevents a duplicate row
- `ACC-UC04` [P2] Access caches invalidate on permission changes (ACC-R05, ACC-R09)
  - Given a cached allow decision, when an RBAC category flag changes, then the access version bump makes the next request re-evaluate

## engagement (ENG) - Comments, ratings, user actions (like, dislike, watch, report) and email notifications.
- **Comment**: uid, media, parent, text, user, add_date
- **Rating**: user, media, rating_category, score, add_date
- **MediaAction**: user, session_key, action, extra_info, remote_ip, action_date
- **Notification**: user, action, notify, method
- **RatingCategory**: title, description, enabled
- `ENG-R01` Comments are rejected when the media has comments disabled; text is HTML-stripped and capped at the configured maximum length.
- `ENG-R02` Comments are threaded through a parent reference and ordered newest first.
- `ENG-R03` A comment can be deleted by its author, the media owner, or an editor, manager or admin.
- `ENG-R04` The global comment list exposes only comments on public media, paginated and filterable by author; per-media comments on private media require viewing access.
- `ENG-R05` Posting a comment notifies the media owner by email when enabled, and mentioned users are notified when mentions are enabled.
- `ENG-R06` Like, dislike, watch, report and rate are recorded as MediaAction rows keyed by user or session key plus remote IP; anonymous users may only perform actions in the allowed list.
- `ENG-R07` A repeated like, dislike or report by the same actor is rejected; a watch action only re-counts after the media duration has elapsed since the last watch.
- `ENG-R08` Watch increments views, like increments likes and dislike increments dislikes on the media counters.
- `ENG-R09` Each report increments reported_times with the reason stored on the action; reaching the configured threshold forces the media state to private.
- `ENG-R10` Only the media owner and editors can list report dates and reasons; only a superuser can reset the report counter and delete report actions.
- `ENG-R11` Ratings are unique per user, media and rating category with a score validated between 0 and 5.
- `ENG-R12` Email notifications are configurable per action for admins and users and are sent without blocking on failure.

**Stories:**
- `ENG-UC01` [P1] Viewer comments on public media (ENG-R01, ENG-R04, ENG-R05)
  - Given comments enabled, when a user posts, then the comment is stored stripped and capped and the owner is notified
  - Given comments disabled on the media, when posting, then the request is rejected
  - Given private media, when a stranger lists comments, then access is denied like viewing the media
- `ENG-UC02` [P1] Anonymous engagement actions (ENG-R06, ENG-R07, ENG-R08)
  - Given an anonymous session, when liking twice, then the second action is rejected as duplicate
  - Given a watch action, when repeated within the media duration, then the view counter does not increase again
  - Given an action outside the anonymous allowlist, when anonymous, then it is rejected
- `ENG-UC03` [P1] Reports can force media private (ENG-R09, ENG-R10)
  - Given reported_times below threshold, when another report arrives, then the counter increments and a notification may fire
  - Given the threshold is reached, when the report is recorded, then media state becomes private
  - Given a non-owner non-editor, when listing reports, then access is denied
- `ENG-UC04` [P2] User rates media by category (ENG-R11, ENG-R12)
  - Given a rating category attached to the media, when a user rates 4, then a unique rating row is stored
  - Given the same user rates the same category again, when saving, then uniqueness prevents a duplicate
  - Given score 6, when validating, then it is rejected

## accounts (USR) - User accounts, approval, roles, channels, identity-provider SSO mappings and LTI integration.
- **User**: username, email, name, advancedUser, is_approved, is_editor, is_manager, is_superuser, is_staff, logo
- **Channel**: title, description, user, subscribers, friendly_token
- **IdentityProviderUserLog**: identity_provider, user, created_at, logs
- **IdentityProviderGlobalRole**: identity_provider, name, map_to
- **IdentityProviderGroupRole**: identity_provider, name, map_to
- **IdentityProviderCategoryMapping**: identity_provider, name, map_to
- **LoginOption**: title, url, ordering, active
- `USR-R01` User text fields are HTML-stripped on save and usernames are validated by a configurable validator (ASCII or UTF-8-minus-filesystem-characters).
- `USR-R02` Registering a user automatically creates a default Channel owned by that user.
- `USR-R03` Users carry an is_approved flag; managers can approve or disapprove users through the user action endpoint.
- `USR-R04` Email verification status derives from the linked email address record and gates upload when the portal requires verified emails.
- `USR-R05` Portal roles map to flag combinations — advancedUser, editor, manager, admin — applied by set_role_from_mapping, where an unknown mapping clears all privilege flags.
- `USR-R06` SSO login goes through configured identity providers; per-provider global role mappings translate IdP role attributes into the portal flag set.
- `USR-R07` Per-provider group role mappings translate IdP group attributes into RBAC membership roles of member, contributor or manager.
- `USR-R08` Each SSO login may append an IdentityProviderUserLog entry with diagnostics for that user and provider.
- `USR-R09` Login options are ordered, toggleable entries pointing at external or internal login URLs.
- `USR-R10` LTI launches from external platforms can grant MediaPermission rows flagged as LTI-embed sourced.
- `USR-R11` Deleting a user cascades to their channels, RBAC memberships, media shares and owned media through foreign-key cascades.

**Stories:**
- `USR-UC01` [P1] New user registers and gets a channel (USR-R01, USR-R02)
  - Given a valid registration, when the user is created, then a default channel exists owned by them
  - Given HTML in the display name, when saved, then markup is stripped
  - Given a username with filesystem-reserved characters under the restrictive validator, when registering, then it is rejected
- `USR-UC02` [P1] Manager approves a pending user (USR-R03, USR-R04)
  - Given a user with is_approved false, when a manager approves them, then the flag flips and they pass approval-filtered listings
  - Given CAN_ADD_MEDIA requires verified email, when an unverified user uploads, then it is denied
- `USR-UC03` [P1] SSO user gets roles from IdP mappings (USR-R05, USR-R06, USR-R07)
  - Given an IdP global role mapping to editor, when the user logs in via SSO, then is_editor is set
  - Given an unmapped role attribute, when mapped, then all privilege flags are cleared
  - Given an IdP group mapped to contributor, when the user belongs to that group, then their RBAC membership role is contributor
- `USR-UC04` [P2] LTI embed shares media with learners (USR-R10)
  - Given an LTI launch for a course, when media is embedded, then a MediaPermission with source lti_embed grants access
  - Given the same user and media shared again, when granted, then the unique user-media pair prevents a duplicate share

## Non-functional
- `NF01` Media text fields are HTML-stripped on save and titles are capped at 100 characters; comment text is capped at the configured maximum.
- `NF02` Authorization decisions for protected files are cached briefly and keyed by an access-version counter invalidated on permission changes.
- `NF03` Encoding work runs on Celery queues (short_tasks, long_tasks) with per-profile priority and soft time limits.
- `NF04` Search relies on a Postgres tsvector column maintained per media with the simple text-search configuration.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream mediacms-io/mediacms at commit b4c0f7fcaacda6952f3dcd09b2b1e6388c543865 on the main branch.
- `A02` Coverage targets the Django backend and Celery task semantics; optional integrations (LTI, SAML, whisper) are modeled at their contract level.
- `A03` Settings defaults (PORTAL_WORKFLOW=public, CAN_ADD_MEDIA=all, thresholds) are treated as configuration, not fixed rules.

## Constraints
- **team**: na: community open-source project without a single accountable team
- **deadline**: na: continuously maintained open-source project
- **budget_monthly**: na: self-hosted Django app; no mandated infrastructure spend
- **infra_allowed**: ['postgresql', 'redis', 'celery workers', 'nginx reverse proxy with auth_request', 'ffmpeg, bento4 and whisper-cli media binaries', 'local filesystem media storage']
- **infra_forbidden**: ['proprietary transcoding saas']

## Technical plan
- **backend**: Django 5 + Django REST Framework modular monolith
- **database**: PostgreSQL with django-mptt trees and tsvector full-text search
- **task_queue**: Celery with Redis broker (short_tasks and long_tasks queues)
- **media_pipeline**: ffmpeg, Bento4 mp4hls and whisper.cpp binaries invoked by Celery tasks
- **file_serving**: nginx auth_request x-accel for protected media files
- **frontend**: Django templates plus React admin UI
- `D01` Long videos are remuxed into fixed-length MKV chunks, then each chunk is encoded per active EncodeProfile
  - because: NF03 queue priorities and bounded memory per task require chunked work units; the preview profile is exempt from chunking.
  - rejected: Single-pass whole-file transcoding cannot be retried per chunk and holds large inputs in memory.
  - accepted_loss: An extra remux step and temporary chunk storage on disk.
  - revisit_when: ffmpeg capabilities or storage constraints change.
- `D02` Protected files are served through an nginx auth_request endpoint backed by an access-version-keyed cache
  - because: NF02 requires authorization decisions to be cheap and invalidated on RBAC changes (ACC-R09).
  - rejected: Streaming every protected byte through Django would not scale.
  - accepted_loss: The deployment requires nginx in front of the app server.
  - revisit_when: A deployment without nginx becomes a supported target.
- `D03` listable is a derived flag recomputed on every save from state, encoding_status and is_reviewed (MED-R02)
- `D04` Engagement signals are append-only MediaAction rows deduplicated by user-or-session plus IP (ENG-R06)

## Data model
- **RBACGroup**: uid: string pk, name: string, description: text, identity_provider: string, categories: m2m Category
- **RBACMembership**: user: fk User, rbac_group: fk RBACGroup, role: enum member|contributor|manager, joined_at: timestamp
  - rbac_group -> RBACGroup (many-to-one)
  - user -> User (many-to-one)
- **MediaPermission**: owner_user: fk User, user: fk User, media: fk Media, permission: enum viewer|editor|owner, source: string
  - media -> Media (many-to-one)
  - user -> User (many-to-one)
- **UserFlags**: is_superuser: boolean, is_staff: boolean, is_editor: boolean, is_manager: boolean, advancedUser: boolean, is_approved: boolean
  - user -> User (one-to-one)
- **User**: username: string, email: string, name: string, advancedUser: boolean, is_approved: boolean, is_editor: boolean, is_manager: boolean, is_superuser: boolean, is_staff: boolean, logo: string
  - user -> Channel (one-to-many)
  - user -> Category (one-to-many)
  - user -> Media (one-to-many)
- **Channel**: title: string, description: text, user: fk User, subscribers: m2m User, friendly_token: string, banner_logo: string
  - user -> User (many-to-one)
  - channel -> Media (one-to-many)
- **IdentityProviderUserLog**: identity_provider: string, user: fk User, created_at: timestamp, logs: json
  - user -> User (many-to-one)
- **IdentityProviderGlobalRole**: identity_provider: string, name: string, map_to: string
- **IdentityProviderGroupRole**: identity_provider: string, name: string, map_to: string
- **IdentityProviderCategoryMapping**: identity_provider: string, name: string, map_to: string
  - map_to -> Category (many-to-one)
- **LoginOption**: title: string, url: string, ordering: int, active: boolean
- **Category**: uid: string pk, title: string, description: text, user: fk User, is_global: boolean, is_rbac_category: boolean, identity_provider: string, is_lms_course: boolean, lti_platform: string, lti_context_id: string, media_count: int, thumbnail: string
  - user -> User (many-to-one)
  - category -> Media (one-to-many)
  - categories -> RBACGroup (many-to-many)
- **Tag**: title: string, user: fk User, media_count: int, listings_thumbnail: string
  - user -> User (many-to-one)
  - tags -> Media (many-to-many)
- **Playlist**: uid: string pk, friendly_token: string, title: string, description: text, user: fk User, media: m2m Media
  - user -> User (many-to-one)
  - playlist -> PlaylistMedia (one-to-many)
- **PlaylistMedia**: playlist: fk Playlist, media: fk Media, ordering: int
  - playlist -> Playlist (many-to-one)
  - media -> Media (many-to-one)
- **RatingCategory**: title: string, description: text, enabled: boolean
  - rating_category -> Rating (one-to-many)
- **EncodeProfile**: name: string, extension: string, resolution: int, codec: string, active: boolean, description: text
  - profile -> Encoding (one-to-many)
- **Encoding**: media: fk Media, profile: fk EncodeProfile, status: enum, progress: int, retries: int, chunk: int, chunk_file_path: string, chunks_info: json, task_id: string, worker: string, commands: json, logs: text
  - media -> Media (many-to-one)
  - profile -> EncodeProfile (many-to-one)
- **TranscriptionRequest**: media: fk Media, status: enum, translate_to_english: boolean, logs: text
  - media -> Media (many-to-one)
- **VideoTrimRequest**: media: fk Media, status: enum, video_action: string, trim_style: string, timestamps: json
  - media -> Media (many-to-one)
- **VideoChapterData**: media: fk Media, data: json
  - media -> Media (many-to-one)
- **Comment**: uid: string pk, media: fk Media, parent: fk Comment nullable, text: text, user: fk User, add_date: timestamp
  - media -> Media (many-to-one)
  - parent -> Comment (many-to-one)
  - user -> User (many-to-one)
- **Rating**: user: fk User, media: fk Media, rating_category: fk RatingCategory, score: int, add_date: timestamp
  - user -> User (many-to-one)
  - media -> Media (many-to-one)
  - rating_category -> RatingCategory (many-to-one)
- **MediaAction**: user: fk User nullable, session_key: string, action: string, extra_info: json, remote_ip: string, action_date: timestamp
  - user -> User (many-to-one)
- **Notification**: user: fk User, action: string, notify: boolean, method: string
  - user -> User (many-to-one)
- **Media**: uid: string pk, friendly_token: string, title: string, description: text, media_type: string, state: enum, encoding_status: enum, listable: boolean, is_reviewed: boolean, user: fk User, category: fk Category, tags: m2m Tag, channel: fk Channel nullable, duration: int, views: int, likes: int, dislikes: int, reported_times: int, media_file: string, thumbnail: string, poster: string, sprites: string, hls_file: string, preview_file_path: string, allow_download: boolean, enable_comments: boolean, featured: boolean, user_featured: boolean, password: string, add_date: timestamp, edit_date: timestamp
  - user -> User (many-to-one)
  - category -> Category (many-to-one)
  - channel -> Channel (many-to-one)
  - tags -> Tag (many-to-many)
  - media -> Encoding (one-to-many)
  - media -> Comment (one-to-many)
  - media -> Rating (one-to-many)
  - media -> MediaPermission (one-to-many)
  - media -> PlaylistMedia (one-to-many)

## Contracts
- Contract `media_upload` [http] accounts -> media (MED-R03, MED-R04, MED-R08, USR-R04)
  - idempotency: Upload requires the CAN_ADD_MEDIA policy and per-user caps; detected disallowed types are deleted
- Contract `xaccel_authorization` [http] access -> nginx (ACC-R02, ACC-R05, ACC-R09)
  - idempotency: Decisions resolve the owning media uid from the decoded path and are cached keyed by the access-version counter
- Contract `encode_pipeline` [job] encoding -> media -> ffmpeg (ENC-R01, ENC-R02, ENC-R04, ENC-R05, ENC-R08)
  - idempotency: Duplicate encodings for the same media, profile and chunk are discarded when force is false
  - on_failure: A failed task marks the Encoding fail, kills the ffmpeg process and refreshes media encoding_status via post-encode actions
- Contract `hls_packaging` [job] encoding -> media -> bento4 (ENC-R06)
  - idempotency: HLS output is keyed by media uid; only successful non-chunk h264 mp4 encodings are packaged
  - on_failure: Packaging failures leave encoding_status reflecting the underlying encodings; no partial master.m3u8 is published
- Contract `engagement_events` [event] engagement -> media (ENG-R06, ENG-R07, ENG-R08, ENG-R09, MED-R14)
  - idempotency: Repeated like, dislike or report by the same actor is rejected; watch re-counts only after the media duration elapsed
  - on_failure: Email notifications are sent without blocking on failure; counters are only mutated through recorded actions
- Contract `sso_login` [http] identity-provider -> accounts -> access (USR-R06, USR-R07, USR-R08, ACC-R11)
  - idempotency: Per-provider global and group role mappings are re-applied on each login; user log entries are appended per login
- Contract `lti_launch` [http] lti-platform -> accounts -> access (USR-R10, ACC-R08)
  - idempotency: LTI launches grant MediaPermission rows flagged as LTI-embed sourced, unique per user and media

---
Gate status: OK
