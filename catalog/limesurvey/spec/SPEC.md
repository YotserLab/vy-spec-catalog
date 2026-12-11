# Spec (generated; do not edit)

**Self-hosted survey platform for building multilingual conditional surveys, managing participant access codes and collecting responses under layered permissions.**  (size L)

**Users:** superadmin: Global administrator with unlimited permissions including granting superadmin; global_admin: Installation user holding global permissions such as survey administration or participant panel; survey_admin: User holding per-survey permissions (content, activation, responses, quotas, statistics); participant: Person answering a survey, optionally identified by an access token; participant_owner: Participant-panel user who owns a set of participants and their tokens; anonymous: Unauthenticated visitor who may open public surveys or request access codes; system: Internal runtime, schedulers, plugin dispatcher and quota evaluator acting without an interactive user

**Scope:** survey creation, configuration, languages, groups and activation lifecycle; question, answer, condition and assessment authoring inside a survey; participant panel: participants, access tokens, invitations, reminders and blacklisting; response submission, save-and-resume, quota enforcement and token completion bookkeeping; statistics viewing and response export under permissions; global and per-survey permission model including superadmin

**Out of scope:** plugin internals beyond the event hooks they expose; themes/templates rendering details and frontend assets; database update/installer mechanics and backup tools; LDAP/SSO provider configuration internals; billing, cloud hosting and LimeSurvey SaaS specifics

## surveys (SRV) - Survey entities, their configuration flags, languages, groups and the activate/deactivate lifecycle.
- **Survey**: id, sid, gsid, active, language, additional_languages, format, access_mode, usetokens, allowregister, allowsave, allowprev, alloweditaftercompletion, tokenanswerspersistence, anonymized, datestamp, ipanonymize, startdate, expires
- **SurveyLanguageSetting**: id, surveyls_survey_id, language, title, introdutext, endtext
- **QuestionGroup**: id, sid, group_order, grelevance
- States Survey: draft -> active -> closed | deleted
- `SRV-R01` A survey belongs to a survey group and inherits unset properties from it when the inherit flag is used.
- `SRV-R02` Survey access is governed by access mode open or closed, token usage, public registration and start/expiry dates.
- `SRV-R03` An anonymized survey strips respondent identity; datestamp and IP-anonymize flags control which identifying data is kept.
- `SRV-R04` Surveys support save-and-resume, backward navigation and multiple submissions controlled by dedicated flags.
- `SRV-R05` Token-based response persistence links responses to tokens so unfinished answers can be resumed per token.
- `SRV-R06` Activating a survey dispatches before/after plugin events, creates its responses and timings tables, sets active to Y and clears the session cache.
- `SRV-R07` Activation in simulation mode returns the table definition without creating tables or flipping the active flag.
- `SRV-R08` A survey with existing tables can still be activated when a setting is invalid because table existence is verified first.
- `SRV-R09` Deactivating a survey fires before/after events and marks the survey inactive while keeping its tables.
- `SRV-R10` Surveys have a base language plus additional space-delimited languages, each with its own language settings row.
- `SRV-R11` Survey presentation format is all-in-one, group-by-group, question-by-question or inherited.
- `SRV-R12` Copying a survey produces a new survey with its structure and optionally its responses.
- `SRV-R13` Surveys can be imported and exported in standard survey file formats through admin and API facades.
- `SRV-R14` Question groups order the survey flow and each group carries its own relevance condition.

**Stories:**
- `SRV-UC01` [P1] Admin creates and activates a survey (SRV-R02, SRV-R06, SRV-R10)
  - Given a draft survey with questions, when an admin activates it, then response and timings tables exist and active is Y
  - Given an active survey, when it is deactivated, then participants can no longer enter but data remains
- `SRV-UC02` [P1] Admin configures access control for the survey (SRV-R02, SRV-R03, SRV-R04)
  - Given a closed survey using tokens, when a participant without a token opens it, then access is denied
  - Given an anonymized survey, when responses are stored, then no identity fields are kept
- `SRV-UC03` [P2] Admin adds a language to a survey (SRV-R10, SRV-R11)
  - Given a survey in English, when an admin adds French, then French language settings exist for all translatable entities
- `SRV-UC04` [P2] Admin copies a survey for reuse (SRV-R12, SRV-R13)
  - Given an existing survey, when it is copied with a new name, then a new draft survey with the same structure exists

## questions (QST) - Question groups, questions, answer options, relevance conditions and assessments inside a survey.
- **Question**: id, sid, gid, type, title, question, mandatory, relevancesession, same_survey_relevance
- **Condition**: id, cid, sid, type, cquestion, canswer
- **Assessment**: id, sid, grelevance, gname, gtype, sc0, dvg
- **Answer**: id, sid, gid, qid, code, answer
- `QST-R01` Questions belong to a question group inside a survey and have a type that determines their answer UI and storage.
- `QST-R02` Every question can be marked mandatory so submission fails until it is answered.
- `QST-R03` Questions and groups carry relevance equations that hide them unless their conditions evaluate true.
- `QST-R04` Conditions link a trigger question and answer to a target question, group or survey using typed condition rows.
- `QST-R05` Answer options belong to choice-type questions and carry codes used by conditions and quotas.
- `QST-R06` Subquestions extend a parent question into a grid where each row becomes an answerable item.
- `QST-R07` Assessments map answer patterns to scores and messages per survey, with global or question-level types.
- `QST-R08` Question attributes store type-specific configuration such as validation rules, hides and defaults.
- `QST-R09` Question order within a group and group order within the survey define the presentation sequence.
- `QST-R10` Questions can be imported and exported in standard survey file formats preserving structure.
- `QST-R11` A question's language variants are stored per survey language so each locale has its own text.
- `QST-R12` Hidden questions still exist for relevance computation even when not rendered to the participant.

**Stories:**
- `QST-UC01` [P1] Admin builds a survey with groups, questions and answers (QST-R01, QST-R05, QST-R09)
  - Given a survey group, when an admin adds a choice question with answers, then participants see the ordered options
  - Given a mandatory question left empty, when the participant submits, then validation blocks progress
- `QST-UC02` [P1] Admin makes questions conditional on earlier answers (QST-R03, QST-R04, QST-R12)
  - Given a trigger answer, when it matches the condition, then the target question becomes visible
  - Given a hidden question, when the survey is scored, then its relevance still evaluates
- `QST-UC03` [P2] Admin configures assessments to score responses (QST-R07)
  - Given assessment rules, when a response completes, then the matching assessment score is computed
- `QST-UC04` [P2] Admin imports a question bank entry (QST-R10)
  - Given a survey file fragment, when an admin imports a question, then it lands in the chosen group with its answers

## participants (PRT) - Participant panel identities and per-survey access tokens used to control who may answer.
- **Participant**: id, participant_id, owner_uid, firstname, lastname, email, blacklisted, language
- **SurveyLink**: id, survey_id, participant_id, token_id, date_created, date_completed
- **Token**: id, tid, participant_id, token, firstname, lastname, email, emailstatus, language, blacklisted, sent, remindersent, completed, usesleft, validfrom, validuntil
- **ParticipantAttribute**: id, participant_id, attribute, value
- States Token: unused -> in_progress -> completed | quota_exited | expired
- `PRT-R01` A participant is a panel-level identity owned by a participant-panel user and linked to surveys through survey links.
- `PRT-R02` Participant personal fields are stored encrypted and decrypted only for display or export.
- `PRT-R03` Each survey has its own token table whose rows are access codes bound to a participant.
- `PRT-R04` A token is usable only inside its valid-from/valid-until window, with uses left and not already completed.
- `PRT-R05` Allowing edit-after-completion lets a completed token re-enter the survey.
- `PRT-R06` Each final submit decrements usesleft; when it reaches zero the token is marked completed with a date or Y.
- `PRT-R07` A quota exit marks the token completed with Q instead of a date.
- `PRT-R08` Tokens can be blacklisted, carry bounced email status, and track sent and reminder-sent flags.
- `PRT-R09` Invitations and reminders can only be emailed to usable tokens with a non-completed status, OK email status and an email address.
- `PRT-R10` Participants can carry custom attributes used for token generation and filtering.
- `PRT-R11` Deleting participants cascades to their survey links, attributes and tokens across surveys.
- `PRT-R12` Token length is configurable between 5 and 36 characters.

**Stories:**
- `PRT-UC01` [P1] Admin generates tokens for a closed survey (PRT-R03, PRT-R04, PRT-R12)
  - Given a survey using tokens, when an admin adds participants, then each gets a token row in the survey token table
  - Given a token outside its validity window, when a participant opens it, then access is denied
- `PRT-UC02` [P1] Participant completes a single-use token (PRT-R06, PRT-R07)
  - Given a token with one use left, when the survey is submitted, then usesleft drops and completed is set
  - Given a quota exit, when the survey ends, then completed is Q
- `PRT-UC03` [P2] Admin sends invitations and reminders (PRT-R08, PRT-R09)
  - Given a usable token with email status OK, when a reminder is sent, then remindersent is recorded
  - Given a completed token, when an invitation is attempted, then it is skipped
- `PRT-UC04` [P2] Panel owner manages their participants (PRT-R01, PRT-R11)
  - Given a participant owner, when they delete a participant, then links, attributes and tokens are removed

## responses (RSP) - Response submission runtime, per-survey response storage, save/resume, assessments and export.
- **Response**: id, sid, token, submitdate, lastpage, startdate, ip, saved
- **Answer**: id, sid, response_id, fieldname, value
- **AssessmentResult**: id, sid, token, score
- States Response: in_progress -> submitted | saved
- `RSP-R01` Each survey stores responses in its own per-survey table created at activation.
- `RSP-R02` A response moves through pages; lastpage records progress for resume and submitdate marks completion.
- `RSP-R03` Mandatory questions and failed validation block progression until corrected.
- `RSP-R04` Save-and-resume persists a partial response flagged saved so the participant can continue later.
- `RSP-R05` Token-based response persistence reuses the response row matching the token so repeated visits continue the same response.
- `RSP-R06` Editing after completion is allowed only when the survey flag permits it.
- `RSP-R07` On final submit the token's usesleft is decremented and completion recorded per token rules.
- `RSP-R08` Quota-exited responses mark the token as quota-completed rather than normally completed.
- `RSP-R09` Relevance conditions and hidden questions are evaluated at runtime so only visible answers are required and stored meaningfully.
- `RSP-R10` Assessments compute scores and messages when a response completes.
- `RSP-R11` Anonymized surveys omit identity fields and IP anonymization strips address data per configuration.
- `RSP-R12` Responses can be exported in standard formats and statistics are computed from completed responses only.
- `RSP-R13` Manual data entry lets authorized admins create or edit responses on behalf of participants.
- `RSP-R14` Confirmation emails are sent after submit only when the survey enables sendconfirmation.

**Stories:**
- `RSP-UC01` [P1] Participant answers and submits a survey (RSP-R02, RSP-R03, RSP-R07, RSP-R14)
  - Given an active survey, when a participant answers all mandatory questions and submits, then a response row with submitdate is stored
  - Given sendconfirmation enabled, when submission completes, then a confirmation email is queued
- `RSP-UC02` [P1] Participant saves and resumes later (RSP-R04, RSP-R05)
  - Given allowsave enabled, when a participant saves mid-survey, then the partial response persists
  - Given token persistence, when the participant returns with the same token, then the same response continues
- `RSP-UC03` [P2] Participant hits a quota limit (RSP-R08, QTA-R06)
  - Given a matched quota, when the participant confirms exit, then the response ends and the token is quota-completed
- `RSP-UC04` [P2] Admin exports and reviews responses (RSP-R10, RSP-R11, RSP-R12, RSP-R13)
  - Given completed responses, when an admin exports them, then only completed rows appear in the chosen format
  - Given an anonymized survey, when responses are viewed, then no identity is exposed

## quotas (QTA) - Quota rules that terminate or reroute participants when answer patterns exceed defined limits.
- **Quota**: id, sid, name, qlimit, action, active
- **QuotaMember**: id, quota_id, question, answer
- **QuotaLanguageSetting**: id, quotals_quota_id, quotals_message, quotals_url
- States Quota: active -> inactive
- `QTA-R01` A quota belongs to a survey, requires a name and a non-negative integer limit, and has an action between 1 and 4.
- `QTA-R02` Quota members define the answer pattern; a quota matches only when every member's field value matches and the member's question is relevant.
- `QTA-R03` Only completed responses count toward the quota limit.
- `QTA-R04` Inactive quotas and quotas without members are skipped during evaluation.
- `QTA-R05` Quota action 1 terminates visible quota questions, action 2 soft-terminates them, action 3 terminates visible and hidden quota questions, and action 4 terminates all pages.
- `QTA-R06` When a quota is matched the participant sees a quota page and must confirm exit or return to the survey.
- `QTA-R07` Quota language settings provide per-language message, URL and URL description shown on the quota page.
- `QTA-R08` Quota evaluation runs once per response and caches matched quotas within the request.
- `QTA-R09` Quota limits can be changed only by users holding the quotas update permission on the survey.

**Stories:**
- `QTA-UC01` [P1] Admin caps responses matching an answer pattern (QTA-R01, QTA-R02, QTA-R03)
  - Given a quota of 100 on answer X, when the 101st matching response completes, then new matching participants are terminated
  - Given incomplete responses matching the pattern, when counting, then they do not count toward the limit
- `QTA-UC02` [P1] Participant encounters a matched quota (QTA-R05, QTA-R06, QTA-R07)
  - Given a matched quota with terminate-all action, when the participant confirms, then the survey ends with the localized quota message
  - Given the participant chooses to return from the quota page, when they resume, then the survey continues at the current page
- `QTA-UC03` [P2] Admin edits quota rules (QTA-R04, QTA-R09)
  - Given an inactive quota, when responses are submitted, then it is ignored
  - Given a user without quotas update permission, when they edit a quota, then the change is denied

## permissions (PER) - Layered permission model with global permissions, per-survey granular permissions and the superadmin grant.
- **Permission**: id, uid, entity, permission, create_p, read_p, update_p, delete_p, import_p, export_p
- **PermissionTemplate**: id, name, permissions
- `PER-R01` Every entity exposes base permissions create, read, update, delete, import and export that administrators can toggle per user.
- `PER-R02` Surveys add granular permissions for survey content, activation, responses, quotas, assessments, statistics, locales and themes.
- `PER-R03` Survey read permission is the minimal gate; any further survey permission requires read to be granted first.
- `PER-R04` The superadmin permission grants unlimited administration and can only be set or unset through the create flag path.
- `PER-R05` The internal database authentication permission controls whether a user may log in with local credentials.
- `PER-R06` Permission checks run server-side per entity and action; UI visibility is not the enforcement point.
- `PER-R07` Permission templates bundle permission sets that can be applied to users in bulk.
- `PER-R08` Non-superadmin users cannot grant the superadmin permission to others.
- `PER-R09` Global permissions cover installation areas such as survey administration, participant panel and settings.
- `PER-R10` API facades (RemoteControl session keys and REST) enforce the same permission checks as the web admin.

**Stories:**
- `PER-UC01` [P1] Superadmin grants a survey admin limited rights (PER-R01, PER-R02, PER-R03, PER-R04)
  - Given a user, when granted survey read plus responses export, then they can view and export responses but not edit content
  - Given a user without survey read, when granted responses update, then the grant is ineffective
- `PER-UC02` [P1] Admin restricts who can activate surveys (PER-R02, PER-R06)
  - Given a survey admin without surveyactivation permission, when they try to activate, then the action is denied server-side
- `PER-UC03` [P2] Admin applies a permission template (PER-R07, PER-R10)
  - Given a permission template, when applied to a user, then all bundled entity permissions are set

## Non-functional
- `NF01` Response and token tables are created per survey at activation time, isolating each survey's data physically.
- `NF02` Token personal data (names, emails) is stored encrypted and decrypted only when needed for display or export.
- `NF03` Session state for a running survey is kept server-side per survey id and cleared on activation.
- `NF04` Quota evaluation counts only completed responses whose member answers all match, and inactive quotas or memberless quotas are skipped.
- `NF05` IP anonymization and datestamp settings strip or omit respondent-identifying data when enabled.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream master at commit 250a44f; coverage is partial and centered on survey runtime, token handling, quotas and permissions.
- `A02` The legacy RemoteControl session-key API and the REST v1 routes are treated as two facades over the same permission checks.
- `A03` Plugin event hooks are described only at their dispatch points; plugin implementations are out of scope.

## Constraints
- **team**: na: upstream open-source project; no delivery team constraint verified
- **deadline**: na: no deadline; continuous upstream development on master
- **budget_monthly**: na: self-hosted PHP stack with no mandated cloud spend
- **infra_allowed**: ['single PHP host or VM running LimeSurvey with MySQL/MariaDB or PostgreSQL', 'web server serving admin, public survey pages and plugin/theme assets', 'SMTP relay for invitations, reminders and confirmation emails', 'cron/CLI scheduler for token reminders, quota expiry and plugin tasks']
- **infra_forbidden**: ['serverless or per-request platforms that cannot keep server-side survey session state and long-running activation jobs (NF01, NF03)', 'shared hosting without database DDL rights, since activation creates per-survey tables']

## Technical plan
- **language**: PHP on Yii 1.x (yiisoft/yii pinned dev-master for PHP 8.5), classic MVC under application/
- **db**: MySQL/MariaDB or PostgreSQL; per-survey responses/timings tables created at activation (NF01)
- **frontend**: server-rendered admin and public survey pages; plugins/themes extend via event hooks
- **api**: RemoteControl session-key API and REST facade enforcing the same permission checks (PER-R10)
- **background**: CLI/cron scheduler for token reminders, exports, quotas and plugin tasks
- `D01` Each survey gets physically separate response/timing tables created at activation instead of one shared responses table
  - because: NF01 isolates survey data physically; per-survey tables keep large installations fast and make export/drop per survey trivial
  - rejected: single normalized responses table for all surveys (rejected: NF01 mandates per-survey isolation; shared tables would need survey_id indexes on every query)
  - accepted_loss: schema operations per activation/deactivation; hundreds of surveys mean hundreds of tables
  - revisit_when: survey counts or DBs make table count or migration time prohibitive
- `D02` Token personal data is stored encrypted at rest and decrypted only for display/export
  - because: NF02 requires protecting participant PII; tokens are bearer credentials that can be emailed and forwarded
  - rejected: plaintext storage with access controls only (rejected: NF02 mandates encryption; a DB dump would otherwise leak participant identities)
  - accepted_loss: encrypted fields complicate SQL-level filtering and reporting on participant data
  - revisit_when: a requirement emerges for querying encrypted participant fields directly
- `D03` Permissions are per-entity/per-action flags evaluated server-side, with superadmin as an un-delegatable special permission
  - because: PER-R01..R10 require granular admin control and both admin UI and API facades share one check path
  - rejected: role-only or UI-only authorization (rejected: PER-R06 forbids UI enforcement; PER-R07 needs templates on top of flags)
  - accepted_loss: permission model is flag-heavy; users accumulate many boolean grants
  - revisit_when: permission administration becomes unmanageable at scale for operators
- `D04` Quota evaluation counts only completed responses matching all members, runs once per response, and skips inactive or memberless quotas
  - because: NF04 and QTA-R02..R04 define exactly this semantics; cached per-request evaluation avoids recounting on every page
  - rejected: live counting of in-progress responses or per-page re-evaluation (rejected: NF04 counts completed only; QTA-R08 caches per response)
  - accepted_loss: quota exits are decided at submit time, not mid-survey page by page
  - revisit_when: product needs mid-survey quota enforcement instead of exit-on-submit

## Data model
- **Survey**: id, sid, gsid, active, language, additional_languages, format, access_mode, usetokens, allowregister, allowsave, allowprev, alloweditaftercompletion, tokenanswerspersistence, anonymized, datestamp, ipanonymize, startdate, expires
  - surveyls_survey_id -> SurveyLanguageSetting (one-to-many)
  - sid -> QuestionGroup (one-to-many)
  - sid -> Question (one-to-many)
  - sid -> Response (one-to-many)
- **SurveyLanguageSetting**: id, surveyls_survey_id, language, title, introdutext, endtext
  - surveyls_survey_id -> Survey (many-to-one)
- **QuestionGroup**: id, sid, group_order, grelevance
  - sid -> Survey (many-to-one)
- **Question**: id, sid, gid, type, title, question, mandatory, relevancesession, same_survey_relevance
  - sid -> Survey (many-to-one)
  - gid -> QuestionGroup (many-to-one)
  - qid -> Answer (one-to-many)
- **Answer**: id, sid, gid, qid, code, answer, response_id, fieldname, value
  - sid -> Survey (many-to-one)
  - qid -> Question (many-to-one)
  - response_id -> Response (many-to-one)
- **Condition**: id, cid, sid, type, cquestion, canswer
  - sid -> Survey (many-to-one)
  - cid -> QuestionGroup (many-to-one)
  - cquestion -> Question (many-to-one)
- **Assessment**: id, sid, grelevance, gname, gtype, sc0, dvg
  - sid -> Survey (many-to-one)
- **Participant**: id, participant_id, owner_uid, firstname, lastname, email, blacklisted, language
  - participant_id -> ParticipantAttribute (one-to-many)
  - participant_id -> Token (one-to-many)
  - participant_id -> SurveyLink (one-to-many)
- **ParticipantAttribute**: id, participant_id, attribute, value
  - participant_id -> Participant (many-to-one)
- **Token**: id, tid, participant_id, token, firstname, lastname, email, emailstatus, language, blacklisted, sent, remindersent, completed, usesleft, validfrom, validuntil
  - participant_id -> Participant (many-to-one)
  - tid -> Survey (many-to-one)
  - token_id -> SurveyLink (one-to-many)
- **SurveyLink**: id, survey_id, participant_id, token_id, date_created, date_completed
  - survey_id -> Survey (many-to-one)
  - participant_id -> Participant (many-to-one)
  - token_id -> Token (many-to-one)
- **Permission**: id, uid, entity, permission, create_p, read_p, update_p, delete_p, import_p, export_p
- **PermissionTemplate**: id, name, permissions
- **Quota**: id, sid, name, qlimit, action, active
  - sid -> Survey (many-to-one)
  - quota_id -> QuotaMember (one-to-many)
  - quotals_quota_id -> QuotaLanguageSetting (one-to-many)
- **QuotaMember**: id, quota_id, question, answer
  - quota_id -> Quota (many-to-one)
- **QuotaLanguageSetting**: id, quotals_quota_id, quotals_message, quotals_url
  - quotals_quota_id -> Quota (many-to-one)
- **Response**: id, sid, token, submitdate, lastpage, startdate, ip, saved
  - sid -> Survey (many-to-one)
  - response_id -> Answer (one-to-many)
  - token -> AssessmentResult (one-to-many)
- **AssessmentResult**: id, sid, token, score
  - sid -> Survey (many-to-one)

## Contracts
- Contract `survey_runtime` [screen] surveys -> responses -> participant respondent -> anonymous visitor (SRV-R02, SRV-R03, SRV-R04, RSP-R02, RSP-R03, RSP-R04, RSP-R09, RSP-R11)
  - idempotency: page progression keyed by sid+response; save-and-resume persists partial response flagged saved (RSP-R04, RSP-R05)
- Contract `survey_activation` [job] surveys -> responses -> questions (SRV-R06, SRV-R07, SRV-R09, RSP-R01)
  - idempotency: activation is re-runnable; simulation mode returns DDL without side effects (SRV-R07)
  - on_failure: activation dispatches plugin events, creates per-survey tables and flips active atomically; a failure leaves the survey inactive (SRV-R06, RSP-R01)
- Contract `quota_evaluation` [job] quotas -> responses (QTA-R02, QTA-R03, QTA-R04, QTA-R05, QTA-R08)
  - idempotency: matched quotas are cached per response evaluation (QTA-R08); only completed responses count (QTA-R03)
  - on_failure: inactive or memberless quotas are skipped (QTA-R04); a quota miss never blocks response saving
- Contract `token_messaging` [job] participants -> SMTP relay (PRT-R04, PRT-R08, PRT-R09, PRT-R12)
  - idempotency: sent/remindersent flags prevent duplicate sends; invitations target only usable tokens (PRT-R09)
  - on_failure: bounced emails set emailstatus and block further sends; failed sends leave flags unset for retry (PRT-R08, PRT-R09)
- Contract `admin_api` [http] permissions -> LimeSurvey admin UI -> RemoteControl clients -> REST clients (PER-R01, PER-R03, PER-R06, PER-R08, PER-R10)
  - idempotency: permission checks are read-only per request; superadmin grants only via create flag path (PER-R04, PER-R08)
- Contract `response_submit` [http] responses -> quotas -> participants (RSP-R05, RSP-R06, RSP-R07, RSP-R08, RSP-R10, RSP-R14)
  - idempotency: token usesleft decrement and completion recording happen once per final submit (RSP-R07, PRT-R06)

---
Gate status: OK
