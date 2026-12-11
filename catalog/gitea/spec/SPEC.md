# Spec (generated; do not edit)

**Self-hosted Git service where users and organizations host repositories, review pull requests, track issues and run CI through webhooks and actions runners.**  (size M)

**Users:** site_admin: Instance administrator who manages users, system and default webhooks, global runners and settings; org_owner: Member of an organization Owners team with full control over the org and all its repositories; org_member: Member of a non-owner organization team, limited by the team access mode and per-unit modes; repo_admin: User with admin access on a repository who configures protection rules, webhooks and settings; repo_writer: User with write access on a repository who pushes, triages issues and merges when allowed; repo_reader: User with read access who browses, clones, comments and opens issues and pull requests; api_client: External integration calling the REST API with a scoped access token

**Scope:** repository lifecycle, naming, visibility, units, forks, mirrors, templates, archives and transfer; branch and tag protection rules with whitelists, approvals, status checks and file patterns; pull request lifecycle, review and approval gates, merge styles, automerge and merge queue; issues, milestones, labels, dependencies, pinning, locking and tracked time; organizations, teams, per-unit permissions and collaborators; webhooks and actions runner registration, job dispatch and run lifecycle

**Out of scope:** user authentication, account settings, SSH and GPG key management beyond deploy keys; Git internals such as LFS storage and locking, packfiles, garbage collection and repository migration mechanics; package registries beyond the packages unit flag; wiki, releases, projects boards and code search beyond their permission and unit effects; SMTP, OAuth providers, LDAP and instance administration beyond the roles used in permissions; repository migration and federation features

## repositories (REP) - Repository lifecycle, naming and visibility rules, feature units, deploy keys, and branch and tag protection rules.
- **Repository**: id, owner_id, owner_name, lower_name, name, description, default_branch, is_private, is_empty, is_archived, is_mirror, is_fork, fork_id, is_template, template_id, status, trust_model, close_issues_via_commit_in_any_branch, object_format_name
- **RepoUnit**: repo_id, type, config
- **DeployKey**: id, key_id, repo_id, name, key_type, fingerprint, token_hash, mode
- **ProtectedBranch**: id, repo_id, rule_name, priority, config
- **ProtectedTag**: id, repo_id, name_pattern, config
- States Repository: being_migrated -> ready | pending_transfer | broken
- `REP-R01` A repository name must match [-._a-zA-Z0-9]+, must not contain two consecutive dots, and must not be a reserved name or end with .wiki, .git, .rss or .atom.
- `REP-R02` Repository names are unique per owner case-insensitively through the lower_name unique index.
- `REP-R03` Repository status is ready, being migrated, pending transfer or broken; ownership transfer requires the new owner to accept and stays pending until then.
- `REP-R04` Features are per-repository units of type code, issues, pulls, releases, wiki, external wiki, external tracker, projects, packages or actions, each of which can be disabled.
- `REP-R05` A private repository is readable only by its owner, explicit collaborators and organization team members whose unit mode grants read.
- `REP-R06` An archived repository is read-only and rejects pushes, new issues and new pull requests.
- `REP-R07` A branch protection rule matches either an exact branch name or a glob; the matching rule with the lowest priority number wins, with plain-name rules before glob rules at equal priority.
- `REP-R08` Push, force push and branch deletion on a protected branch are denied unless the rule allows it or the user is on the matching allowlist.
- `REP-R09` Merging into a protected branch requires code write access plus a place on the merge whitelist when one is enabled; admins may force merge unless the rule blocks admin override.
- `REP-R10` A protected branch can require named status check contexts to pass, a minimum number of approvals, signed commits, and can block on rejected reviews, official review requests, an outdated head branch, missing codeowner approvals or changed protected files.
- `REP-R11` A required approval counts only a non-dismissed official approval; stale approvals are excluded when the rule ignores them, and blocking on an outdated branch is skipped when a merge queue is required.
- `REP-R12` Tag protection rules match tag names by glob or regex pattern and restrict creation to allowlisted users and teams.
- `REP-R13` A deploy key grants per-repository SSH access in read or write mode (read by default); deploy tokens are stored as a SHA-256 hash of the secret.
- `REP-R14` The repository trust model selects who must have verified signatures for commits to count as signed: default, committer, collaborator or collaboratorcommitter.
- `REP-R15` A commit pushed to the default branch that references an issue with a closing keyword closes it only when the pusher is admin, owner, has write permission on that unit or is the issue poster; references from the merge commit of the referenced pull request are skipped.

**Stories:**
- `REP-UC01` [P1] Repo admin creates and configures a repository (REP-R01, REP-R02, REP-R04)
  - Given a valid name, when the repo is created, then it is stored with lower_name unique under the owner
  - Given a name ending with .git, when creation is attempted, then it is rejected as reserved
  - Given the issues unit disabled, when a visitor opens the issues tab, then the unit is unavailable
- `REP-UC02` [P1] Repo admin protects the default branch (REP-R07, REP-R08, REP-R09, REP-R10)
  - Given a plain-name rule for main and a glob rule for *, when main is matched, then the plain-name rule applies first
  - Given a protected branch without push whitelist, when a writer pushes directly, then the push is rejected
  - Given a merge whitelist enabled, when a non-whitelisted writer merges, then the merge is denied
- `REP-UC03` [P1] Protected branch enforces reviews and status checks (REP-R10, REP-R11)
  - Given two required approvals, when only one official non-dismissed approval exists, then merge is blocked
  - Given a stale approval and IgnoreStaleApprovals enabled, when approvals are counted, then the stale one is excluded
  - Given BlockOnOutdatedBranch without a merge queue, when the head is behind base, then merge is blocked
- `REP-UC04` [P2] Repo admin transfers or archives a repository (REP-R03, REP-R06)
  - Given a transfer request, when the new owner has not accepted, then the repository stays pending transfer
  - Given an archived repository, when a push or a new issue is attempted, then it is rejected
- `REP-UC05` [P2] CI authenticates with a deploy key (REP-R13)
  - Given a deploy key in read mode, when it pushes, then the push is denied while cloning works

## pull-requests (PUL) - Pull request lifecycle, review and approval gates, merge styles and permission checks, automerge and merge queue behavior.
- **PullRequest**: id, type, status, conflicted_files, commits_ahead, commits_behind, changed_protected_files, issue_id, index, head_repo_id, head_branch, base_repo_id, base_branch, merge_base, allow_maintainer_edit, has_merged, merged_commit_id, merger_id, flow
- **Review**: id, issue_id, reviewer_id, reviewer_team_id, type, official, dismissed, stale, commit_id
- **AutoMerge**: id, pull_id, doer_id, merge_style
- **MergeQueue**: protected_branch_id, merge_method
- States PullRequest: checking -> mergeable | conflict | error | manually_merged | merged
- `PUL-R01` A pull request is an issue flagged as pull plus a record binding head repo and branch to base repo and branch, with computed commits ahead, commits behind and merge base.
- `PUL-R02` A pull request is mergeable only when its status is not checking, conflict, error or unrelated and it is not marked work in progress.
- `PUL-R03` The allowed merge styles are merge, rebase, rebase-merge, squash, fast-forward-only, manually-merged and rebase-update-only, each enabled per repository pull unit, with a configurable default.
- `PUL-R04` Merging requires write access on the code unit and, on a protected branch, membership of the merge whitelist when one is enabled.
- `PUL-R05` Merge is denied when the pull request is already merged or closed, is work in progress, is not in a mergeable state, fails branch protections or has open blocking dependencies.
- `PUL-R06` A repository admin may force merge over failed branch protections unless the rule blocks admin override, and allowlisted users may bypass protection rules.
- `PUL-R07` Scheduled automerge tolerates conflict and checking states at request time and re-evaluates protections when it executes; a merge that fails keeps the pull request open.
- `PUL-R08` Review types are pending, approve, comment, reject and request; an unpublished pending review is invisible to others.
- `PUL-R09` Only the latest approval, rejection or review request of each reviewer is official; official requires the reviewer to be approvals-whitelisted or hold code write access.
- `PUL-R10` The official flag of all reviews and requests is recomputed whenever the pull request is retargeted to another base branch.
- `PUL-R11` The manually-merged style marks the pull request merged against a commit that must already exist in the base branch, without creating a merge commit.
- `PUL-R12` AGit-flow pull requests have no head branch and are created by pushing to a special ref instead of a branch.
- `PUL-R13` A merge queue can be required on a protected branch with a configured merge method; queued entries are tested against the latest base so an outdated head does not block.
- `PUL-R14` Head branch deletion after merge follows the pull unit default unless the merger overrides it per request.
- `PUL-R15` A pull request from a fork sets head_repo_id to the fork while base_repo_id stays the target repository, and allow_maintainer_edit permits base maintainers to push to the head branch.

**Stories:**
- `PUL-UC01` [P1] Writer opens a pull request and receives approvals (PUL-R01, PUL-R02, PUL-R08, PUL-R09)
  - Given a pushed branch, when the writer opens the pull request, then an issue and a pull record are created sharing the repo index sequence
  - Given a reviewer without code write who approves, when approvals are counted, then the review is not official unless whitelisted
  - Given a reviewer who approved then commented, when the latest review is checked, then only the approval stays official if it is the newest
- `PUL-UC02` [P1] Merger integrates a pull request with an allowed style (PUL-R03, PUL-R04, PUL-R05)
  - Given squash disabled on the repo, when a squash merge is requested, then it is rejected as an invalid merge style
  - Given a work-in-progress pull request, when merge is attempted, then it is denied
  - Given an issue with an open blocking dependency, when merge is attempted, then it is denied
- `PUL-UC03` [P1] Admin force merges over a failing protection check (PUL-R06)
  - Given failing status checks on a protected branch, when a repo admin force merges, then the merge proceeds
  - Given the same checks with admin override blocked by the rule, when force merge is attempted, then it is denied
- `PUL-UC04` [P2] User schedules an automerge while checks are still running (PUL-R07)
  - Given a pull request still in checking state, when the user schedules automerge, then the request is accepted and executed once checks settle
  - Given the scheduled merge whose protections fail at execution, when it runs, then the pull request stays open
- `PUL-UC05` [P2] Retargeting a pull request invalidates old approvals (PUL-R10)
  - Given official approvals on the old base branch, when the pull request is retargeted, then review official flags are recomputed and stale approvals no longer count
- `PUL-UC06` [P3] A contributor uses AGit flow without a head branch (PUL-R12)
  - Given a push to the AGit ref, when the pull request is created, then it has no head branch yet can be reviewed and merged

## issues (ISS) - Issue tracking with shared numbering, milestones, labels, dependencies, pinning, locking and tracked time.
- **Issue**: id, repo_id, index, poster_id, title, content, content_version, milestone_id, is_closed, is_pull, is_locked, num_comments, deadline_unix, closed_unix
- **Milestone**: id, repo_id, name, content, is_closed, num_issues, num_closed_issues, completeness, deadline_unix
- **Label**: id, repo_id, org_id, name, exclusive, exclusive_order, description, color, archived_unix
- **IssueDependency**: issue_id, dependency_id, type
- **IssuePin**: issue_id, repo_id, is_pull, pin_order
- **TrackedTime**: id, issue_id, user_id, time, created
- States Issue: open -> closed | open
- States Milestone: open -> closed | open
- `ISS-R01` Issues and pull requests share one per-repository index sequence allocated atomically inside the creation transaction, so numbering never collides between the two kinds.
- `ISS-R02` An issue can be closed or reopened by users with write permission on its unit, by the issue poster, or automatically by a closing-keyword commit pushed by a permitted user.
- `ISS-R03` An issue or pull request with unresolved blocking dependencies cannot be closed or merged until the blocking issues are closed.
- `ISS-R04` A milestone counts issues and closed issues; completeness is closed times 100 divided by total, and a closed milestone with zero issues reports 100 percent.
- `ISS-R05` Label names are not unique per repository, so a lookup by name can be ambiguous and is rejected, requiring the label id instead.
- `ISS-R06` Exclusive labels within a group can appear at most once on an issue; exclusive_order orders exclusive label groups.
- `ISS-R07` Pinned issues are capped by the instance maximum per repository and ordered per repository and issue kind.
- `ISS-R08` A locked issue accepts comments only from users with write access on the repository.
- `ISS-R09` Tracked time entries belong to a user and an issue; the issue total is the sum of its entries and stopwatches track live work per user.
- `ISS-R10` Dependencies are directional links of type blockedBy or blocking recorded as one row with a type.
- `ISS-R11` Editing the issue body increments content_version, which preserves content history and detects concurrent edits.
- `ISS-R12` Closing or reopening an issue records closed_unix and updates the repository open and closed issue counters.
- `ISS-R13` An issue pinned to a repository appears pinned only inside that repository and kind, ordered by pin_order.

**Stories:**
- `ISS-UC01` [P1] Reporter files an issue that gets triaged (ISS-R01, ISS-R02, ISS-R11)
  - Given a repository, when an issue and a pull request are created in order, then their indexes are consecutive from one sequence
  - Given the issue poster without write access, when they close their own issue, then it closes
  - Given two simultaneous edits of the body, when both save, then content_version prevents silently losing one
- `ISS-UC02` [P1] Maintainer manages milestones (ISS-R04)
  - Given a milestone with 4 issues where 2 are closed, when completeness is computed, then it reads 50
  - Given a closed milestone without issues, when completeness is computed, then it reads 100
- `ISS-UC03` [P1] A blocking issue prevents closing the dependent one (ISS-R03, ISS-R10)
  - Given issue B blocked by open issue A, when closing B is attempted, then it is rejected
  - Given A is closed, when closing B is attempted again, then it succeeds
- `ISS-UC04` [P2] Moderator locks a heated issue and pins another (ISS-R07, ISS-R08)
  - Given a locked issue, when a read-only user comments, then the comment is denied while a writer can still comment
  - Given the instance pin limit already reached, when another issue is pinned, then it is rejected
- `ISS-UC05` [P2] Duplicate label names require the id (ISS-R05)
  - Given two labels with the same name in a repository, when a lookup by name runs, then it fails as ambiguous and the caller uses the id

## organizations (ORG) - Organizations, teams with access modes and per-unit permissions, membership visibility and repository collaborators.
- **Organization**: id, lower_name, name, visibility, description
- **OrgUser**: org_id, uid, is_public
- **Team**: id, org_id, lower_name, name, description, access_mode, includes_all_repositories, can_create_org_repo, visibility
- **TeamUnit**: org_id, team_id, type, access_mode
- **TeamRepo**: org_id, team_id, repo_id
- **Collaboration**: id, repo_id, user_id, mode
- `ORG-R01` Creating an organization automatically creates an Owners team with owner access, includes all repositories and permission to create org repositories, and adds the creator as its first member.
- `ORG-R02` The effective access modes rank none, read, write, admin; the owner level exists only for the Owners team and grants full control including deleting the organization.
- `ORG-R03` A team grants access per repository unit type (code, issues, pulls, releases, wiki, external wiki, external tracker, projects, packages, actions), each with its own access mode.
- `ORG-R04` A team with includes_all_repositories covers every organization repository automatically; otherwise repositories are attached explicitly through team repo links.
- `ORG-R05` A member whose team allows creating organization repositories becomes admin of each repository it creates through a collaboration entry.
- `ORG-R06` A collaborator grants a user a direct access mode on a repository independent of team membership; the collaboration is unique per repository and user.
- `ORG-R07` Team visibility is public, limited or private and controls whether non-members can see the team metadata and membership.
- `ORG-R08` An organization member can mark membership public or private; non-members only see publicly listed members.
- `ORG-R09` The effective repository permission of an organization member is the strongest mode granted by any of its teams for that repository and unit.
- `ORG-R10` The Owners team cannot be renamed or have its access mode and all-repositories coverage reduced, it must remain listable to org members, and its last member cannot be removed.
- `ORG-R11` A user without a team granting a private repository still reaches it through a direct collaboration mode.
- `ORG-R12` Deleting a team removes its grants while repositories and historic references render the deleted team as a ghost team.

**Stories:**
- `ORG-UC01` [P1] Owner creates an organization with working defaults (ORG-R01, ORG-R02, ORG-R10)
  - Given a new organization, when it is persisted, then an Owners team exists with the creator inside and owner access over all repos
  - Given a repository added later, when an owner opens it, then the Owners team already covers it
- `ORG-UC02` [P1] Owner builds a restricted team for contractors (ORG-R03, ORG-R04, ORG-R09)
  - Given a team with read on issues and no repository attached, when its member opens an org repository, then it is not listed
  - Given two teams granting read and write on the code unit, when the member permission resolves, then write wins
- `ORG-UC03` [P1] Admin grants access to an outside collaborator (ORG-R05, ORG-R06, ORG-R11)
  - Given a private repository and an external user, when a collaboration with write mode is added, then the user can push without joining a team
  - Given the same user invited twice to the same repository, when the second collaboration is saved, then uniqueness rejects it
- `ORG-UC04` [P2] Members control the visibility of their membership (ORG-R07, ORG-R08)
  - Given a member marked private, when a non-member lists org members, then that member is hidden
  - Given a private team, when a non-member queries it, then its metadata is denied
- `ORG-UC05` [P2] Owner removes a deprecated team (ORG-R12)
  - Given a deleted team, when its historic review requests render, then they show the ghost team placeholder

## webhooks (WEB) - Outbound webhooks scoped to repositories, owners or the whole system, event subscriptions, signed deliveries and delivery history.
- **Webhook**: id, repo_id, owner_id, is_system_webhook, url, name, http_method, content_type, secret, events, is_active, type, meta, last_status, header_authorization_encrypted
- **HookTask**: id, hook_id, uuid, payload_content, payload_version, event_type, is_delivered, delivered, is_succeed, request_content, response_content
- States HookTask: waiting -> delivered | in_progress
- `WEB-R01` A webhook is scoped to a repository, to an owner or organization, or to the whole system; system webhooks fire for every repository and default webhooks are copied to newly created repositories.
- `WEB-R02` The hook type selects the target format among the gitea-compatible JSON hooks and the chat or registry integrations such as Slack, Discord, DingTalk, Telegram, Teams, Feishu, WeChat Work, Packagist and Matrix.
- `WEB-R03` Each webhook subscribes to a chosen subset of events such as push, issues, issue comments, pull requests, pull request reviews, releases, wiki, repository, package, status and workflow events; only subscribed events produce deliveries.
- `WEB-R04` When a secret is set, the delivery body is signed with HMAC SHA-256 in the X-Gitea-Signature header plus GitHub-compatible X-Hub-Signature SHA-1 and X-Hub-Signature-256 headers.
- `WEB-R05` Every delivery is recorded as a task with a UUID, the payload, the event type, delivery and success flags, and the captured request and response for inspection and redelivery.
- `WEB-R06` An inactive webhook receives no deliveries until reactivated; each delivery stores the latest status back onto the webhook.
- `WEB-R07` The optional HTTP authorization header is stored encrypted and sent on every delivery without being readable back through the API.
- `WEB-R08` A failed delivery can be redelivered manually, creating a new task with the same payload.
- `WEB-R09` Payload version 2 stores the original event and renders the body at delivery time so upgrades keep old queued tasks sendable.
- `WEB-R10` A task older than the configured delivery timeout without a recorded response counts as no longer in progress.

**Stories:**
- `WEB-UC01` [P1] Repo admin registers a push webhook (WEB-R01, WEB-R02, WEB-R03)
  - Given a webhook subscribed to push only, when an issue event fires, then no delivery is created
  - Given a push event, when the webhook is active, then a task with a unique uuid and the push payload is created
- `WEB-UC02` [P1] Signed deliveries let the receiver verify authenticity (WEB-R04)
  - Given a webhook with a secret, when the payload is delivered, then X-Gitea-Signature carries the HMAC SHA-256 and the GitHub-compatible headers are sent too
  - Given no secret configured, when the payload is delivered, then no signature headers are sent
- `WEB-UC03` [P1] Delivery history shows what was sent and received (WEB-R05, WEB-R06, WEB-R08)
  - Given a delivered task, when the history is read, then request and response contents are shown
  - Given a failed delivery, when the admin redelivers it, then a new task is queued with the same payload
  - Given an inactive webhook, when an event fires, then no delivery is attempted
- `WEB-UC04` [P2] System and default webhooks propagate to repositories (WEB-R01)
  - Given a default webhook, when a new repository is created, then a copy is attached to it
  - Given a system webhook, when any repository pushes, then the system webhook receives the delivery
- `WEB-UC05` [P2] Secret credentials for deliveries stay protected (WEB-R07)
  - Given an authorization header configured, when the webhook is read through the API, then the header value is not returned in plain text

## actions (ACT) - Actions workflow runs and jobs, runner registration and scoping, label-based dispatch, approvals for fork pull requests and scoped variables.
- **ActionRun**: id, repo_id, index, title, workflow_id, schedule_id, ref, commit_sha, trigger_user_id, is_fork_pull_request, need_approval, approved_by, event, event_payload, trigger_event, status, version, workflow_repo_id, workflow_commit_sha, workflow_ref, is_scoped_run, latest_attempt_id
- **ActionRunJob**: id, run_id, repo_id, job_id, runs_on, runs_on_group, status, task_id, started, stopped
- **ActionTask**: id, job_id, runner_id, status
- **ActionRunner**: id, uuid, name, owner_id, repo_id, description, base, repo_range, token_hash, agent_labels, group_id, ephemeral, is_disabled, last_online
- **ActionRunnerToken**: id, token, owner_id, repo_id, is_active
- **ActionRunnerGroup**: id, owner_id, name, includes_all_repositories
- **ActionVariable**: id, owner_id, repo_id, name, data
- States ActionRun: waiting -> running -> success | failure | cancelled | skipped | blocked
- `ACT-R01` A workflow run is created per trigger event with an index unique per repository, the triggering ref and commit, and the webhook event that caused it.
- `ACT-R02` Run and job status moves through waiting, running and blocked to a done state of success, failure, cancelled or skipped.
- `ACT-R03` Runs triggered by fork pull requests or untrusted users can be flagged as needing approval and run with limited permissions until a permitted user approves them.
- `ACT-R04` The run records which repository and commit its workflow file came from; a pull_request_target run reads the workflow from the default branch of the base repository.
- `ACT-R05` A job declares runs_on labels or a runner group; a job with neither a group nor labels matches no runner and is never dispatched.
- `ACT-R06` Runners are scoped to a repository, an owner or the whole instance; a registration token exists per scope and creating a new one deactivates all older tokens of that scope.
- `ACT-R07` A runner only picks waiting jobs in its scope whose labels are all satisfied by its agent labels; claiming is atomic so competing runners do not share a job.
- `ACT-R08` A disabled runner picks no jobs; an ephemeral runner gets at most one task and is deleted once that task finishes.
- `ACT-R09` A claimed job whose task payload fails to build or whose request is cancelled is released back to the waiting queue instead of staying claimed.
- `ACT-R10` When the repository Actions unit is disabled, waiting jobs of that repository are cancelled at claim time.
- `ACT-R11` Rerunning a run creates a new attempt and resets the run start and stop fields to mirror the latest attempt.
- `ACT-R12` Run status updates use a version field as an optimistic lock so concurrent updates cannot silently overwrite each other.
- `ACT-R13` Variables are scoped to the instance, an owner or a repository with the name unique within its scope; a variable must never set both owner and repository ids.
- `ACT-R14` Runner groups restrict which repositories a group of runners may serve, either through an all-repositories flag or explicit repo grants.
- `ACT-R15` A runner is treated as offline when its last heartbeat is older than one minute.

**Stories:**
- `ACT-UC01` [P1] Push triggers a workflow run with dispatchable jobs (ACT-R01, ACT-R02, ACT-R05)
  - Given a push to the repository, when the workflow event fires, then a run with the next per-repo index and its jobs is created
  - Given a job without runs_on labels and no group, when runners poll, then it is never dispatched
- `ACT-UC02` [P1] Runner registers and picks a labelled job (ACT-R06, ACT-R07)
  - Given a new registration token for a repository, when it is issued, then previous tokens of that scope are inactive
  - Given a runner whose labels satisfy the job runs_on list, when it polls, then it claims the job atomically
  - Given two runners polling the same job, when both claim, then only one wins and the other takes the next job
- `ACT-UC03` [P1] Fork pull request waits for approval (ACT-R03)
  - Given a run from a fork pull request flagged need approval, when nobody approves, then it stays blocked
  - Given a permitted user approving, when the run resumes, then approved_by records that user
- `ACT-UC04` [P2] Ephemeral runner executes exactly one task (ACT-R08, ACT-R09)
  - Given an ephemeral runner whose task finished, when it polls again, then it receives an error and is removed
  - Given a claimed task whose payload cannot be built, when dispatch fails, then the job returns to waiting
- `ACT-UC05` [P2] Scoped variables configure workflow environments (ACT-R13, ACT-R14)
  - Given an owner-level and a repo-level variable with the same name, when the job resolves variables, then the more specific scope wins without colliding in storage
  - Given a variable with both owner and repository set, when it is stored, then it is rejected

## Non-functional
- `NF01` Repository access resolves one effective permission combining ownership, collaborations and organization team unit modes; private repositories deny anonymous reads.
- `NF02` Shared numeric identifiers such as the issue index and the actions run index are allocated atomically inside the creation transaction to stay gap-free per repository.
- `NF03` Webhook authorization headers, runner tokens and deploy tokens are stored encrypted or hashed; raw secrets are only visible at creation.
- `NF04` Timestamps are stored as unix timestamps and durations as integer seconds or nanoseconds.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream go-gitea/gitea at commit c8c6590f540ecf1f88951b50145aab5bb624d26d on main; coverage is partial.
- `A02` Permission rules describe the collaborator and organization-team model; external identity sources such as LDAP are out of scope.
- `A03` Actions behavior follows the embedded runner protocol; the external act_runner implementation details are out of scope.

## Constraints
- **team**: Gitea open-source community
- **deadline**: na: rolling community releases on the maintainer schedule
- **budget_monthly**: na: self-hosted single-binary Go application without hosted infrastructure
- **infra_allowed**: ['single host running the Gitea binary', 'SQLite, PostgreSQL or MySQL database', 'local filesystem for repositories and attachments', 'optional Redis for cache and session', 'separate actions runner hosts polling for jobs']
- **infra_forbidden**: ['mandatory Kubernetes deployment', 'mandatory external message broker', 'mandatory object storage for repositories']

## Technical plan
- **web**: single Go binary (go-gitea/gitea) serving HTTP and Git Smart HTTP plus templates and API routes
- **orm**: XORM over SQLite, PostgreSQL or MySQL with migrations; unix timestamps stored as integers (NF04)
- **git**: on-disk bare repositories under the data directory; the git binary performs fetch/push/merge operations
- **jobs**: in-process queues plus cron-style schedulers for webhook delivery, action runs, mirrors and cleanup
- **actions**: pull-based job dispatch: external runner hosts poll for tasks and report status back
- **cache**: optional Redis for cache and session when running multiple instances
- `D01` Ship everything as one Go binary with an embedded template UI and REST API over one database
  - because: REP/ISS/ORG rules treat repos, issues and permissions as one transactional store; upstream targets single-host installs first
  - rejected: splitting git, API and UI into separate deployables
  - accepted_loss: very large instances must scale vertically or shard by deployment
  - revisit_when: a deployment exceeds single-host capacity
- `D02` Allocate shared per-repository numeric indexes (issues, action runs) atomically inside the creation transaction
  - because: NF02 requires gap-free indexes under concurrent creation
  - rejected: sequence-per-table or post-commit index assignment
  - accepted_loss: the index sequence serializes creation slightly per repository
  - revisit_when: index allocation shows up in write latency profiles
- `D03` Store webhook secrets, runner tokens and deploy keys encrypted or hashed; expose raw secrets only at creation
  - because: NF03 requires credentials to be unusable if the database leaks
  - rejected: plaintext token storage
  - accepted_loss: losing the encryption key invalidates stored credentials
  - revisit_when: a deployment moves to an external secret manager
- `D04` Resolve one effective permission per repository unit by combining ownership, collaborations and organization team modes
  - because: NF01 and ORG rules rank none/read/write/admin across units and teams
  - rejected: independent permission flags per feature
  - accepted_loss: permission resolution adds joins on every access check
  - revisit_when: permission checks dominate request latency
- `D05` Let actions runners poll the server for tasks instead of pushing jobs to runners
  - because: ACT rules describe registration tokens, task claiming and status reporting initiated by the runner
  - rejected: server-initiated push to runner endpoints
  - accepted_loss: runners behind NAT work, but dispatch latency depends on poll intervals
  - revisit_when: job pickup latency becomes a user-facing problem

## Data model
- **Repository**: id, owner_id, owner_name, lower_name, name, description, default_branch, is_private, is_empty, is_archived, is_mirror, is_fork, fork_id, is_template, template_id, status, trust_model, close_issues_via_commit_in_any_branch, object_format_name
  - repo_id -> RepoUnit (one-to-many)
  - repo_id -> DeployKey (one-to-many)
  - repo_id -> ProtectedBranch (one-to-many)
  - repo_id -> ProtectedTag (one-to-many)
  - repo_id -> Collaboration (one-to-many)
  - repo_id -> Issue (one-to-many)
  - base_repo_id -> PullRequest (one-to-many)
  - repo_id -> Webhook (one-to-many)
  - repo_id -> ActionRun (one-to-many)
- **RepoUnit**: repo_id, type, config
  - repo_id -> Repository (many-to-one)
- **DeployKey**: id, key_id, repo_id, name, key_type, fingerprint, token_hash, mode
  - repo_id -> Repository (many-to-one)
- **ProtectedBranch**: id, repo_id, rule_name, priority, config
  - repo_id -> Repository (many-to-one)
  - protected_branch_id -> MergeQueue (one-to-one)
- **ProtectedTag**: id, repo_id, name_pattern, config
  - repo_id -> Repository (many-to-one)
- **PullRequest**: id, type, status, conflicted_files, commits_ahead, commits_behind, changed_protected_files, issue_id, index, head_repo_id, head_branch, base_repo_id, base_branch, merge_base, allow_maintainer_edit, has_merged, merged_commit_id, merger_id, flow
  - issue_id -> Issue (many-to-one)
  - head_repo_id -> Repository (many-to-one)
  - base_repo_id -> Repository (many-to-one)
  - pull_id -> AutoMerge (one-to-one)
- **Review**: id, issue_id, reviewer_id, reviewer_team_id, type, official, dismissed, stale, commit_id
  - issue_id -> Issue (many-to-one)
- **AutoMerge**: id, pull_id, doer_id, merge_style
  - pull_id -> PullRequest (many-to-one)
- **MergeQueue**: protected_branch_id, merge_method
  - protected_branch_id -> ProtectedBranch (many-to-one)
- **Issue**: id, repo_id, index, poster_id, title, content, content_version, milestone_id, is_closed, is_pull, is_locked, num_comments, deadline_unix, closed_unix
  - repo_id -> Repository (many-to-one)
  - milestone_id -> Milestone (many-to-one)
  - issue_id -> PullRequest (one-to-one)
  - issue_id -> Review (one-to-many)
  - issue_id -> IssueDependency (one-to-many)
  - issue_id -> IssuePin (one-to-one)
  - issue_id -> TrackedTime (one-to-many)
- **Milestone**: id, repo_id, name, content, is_closed, num_issues, num_closed_issues, completeness, deadline_unix
  - repo_id -> Repository (many-to-one)
  - milestone_id -> Issue (one-to-many)
- **Label**: id, repo_id, org_id, name, exclusive, exclusive_order, description, color, archived_unix
  - repo_id -> Repository (many-to-one)
  - org_id -> Organization (many-to-one)
- **IssueDependency**: issue_id, dependency_id, type
  - issue_id -> Issue (many-to-one)
  - dependency_id -> Issue (many-to-one)
- **IssuePin**: issue_id, repo_id, is_pull, pin_order
  - issue_id -> Issue (many-to-one)
  - repo_id -> Repository (many-to-one)
- **TrackedTime**: id, issue_id, user_id, time, created
  - issue_id -> Issue (many-to-one)
- **Organization**: id, lower_name, name, visibility, description
  - org_id -> OrgUser (one-to-many)
  - org_id -> Team (one-to-many)
  - org_id -> Label (one-to-many)
- **OrgUser**: org_id, uid, is_public
  - org_id -> Organization (many-to-one)
- **Team**: id, org_id, lower_name, name, description, access_mode, includes_all_repositories, can_create_org_repo, visibility
  - org_id -> Organization (many-to-one)
  - team_id -> TeamUnit (one-to-many)
  - team_id -> TeamRepo (one-to-many)
- **TeamUnit**: org_id, team_id, type, access_mode
  - team_id -> Team (many-to-one)
  - org_id -> Organization (many-to-one)
- **TeamRepo**: org_id, team_id, repo_id
  - team_id -> Team (many-to-one)
  - repo_id -> Repository (many-to-one)
- **Collaboration**: id, repo_id, user_id, mode
  - repo_id -> Repository (many-to-one)
- **Webhook**: id, repo_id, owner_id, is_system_webhook, url, name, http_method, content_type, secret, events, is_active, type, meta, last_status, header_authorization_encrypted
  - repo_id -> Repository (many-to-one)
  - hook_id -> HookTask (one-to-many)
- **HookTask**: id, hook_id, uuid, payload_content, payload_version, event_type, is_delivered, delivered, is_succeed, request_content, response_content
  - hook_id -> Webhook (many-to-one)
- **ActionRun**: id, repo_id, index, title, workflow_id, schedule_id, ref, commit_sha, trigger_user_id, is_fork_pull_request, need_approval, approved_by, event, event_payload, trigger_event, status, version, workflow_repo_id, workflow_commit_sha, workflow_ref, is_scoped_run, latest_attempt_id
  - repo_id -> Repository (many-to-one)
  - workflow_repo_id -> Repository (many-to-one)
  - run_id -> ActionRunJob (one-to-many)
- **ActionRunJob**: id, run_id, repo_id, job_id, runs_on, runs_on_group, status, task_id, started, stopped
  - run_id -> ActionRun (many-to-one)
  - repo_id -> Repository (many-to-one)
  - task_id -> ActionTask (one-to-one)
- **ActionTask**: id, job_id, runner_id, status
  - job_id -> ActionRunJob (many-to-one)
  - runner_id -> ActionRunner (many-to-one)
- **ActionRunner**: id, uuid, name, owner_id, repo_id, description, base, repo_range, token_hash, agent_labels, group_id, ephemeral, is_disabled, last_online
  - repo_id -> Repository (many-to-one)
  - group_id -> ActionRunnerGroup (many-to-one)
  - runner_id -> ActionTask (one-to-many)
- **ActionRunnerToken**: id, token, owner_id, repo_id, is_active
  - repo_id -> Repository (many-to-one)
- **ActionRunnerGroup**: id, owner_id, name, includes_all_repositories
- **ActionVariable**: id, owner_id, repo_id, name, data
  - repo_id -> Repository (many-to-one)

## Contracts
- Contract `git_and_web_ui` [screen] repositories -> pull-requests -> issues -> organizations -> webhooks (REP-R01, REP-R02, REP-R03, REP-R04, ISS-R01, ORG-R01)
- Contract `pull_request_flow` [http] pull-requests -> issues -> repositories -> webhooks (PUL-R01, PUL-R02, PUL-R03, PUL-R04, PUL-R10, ISS-R03)
- Contract `permission_resolution` [http] organizations -> repositories -> pull-requests -> issues (ORG-R02, ORG-R03, ORG-R04, REP-R04, ISS-R02)
- Contract `webhook_delivery` [queue] webhooks -> webhook receiver endpoints (WEB-R01, WEB-R03, WEB-R04, WEB-R05, WEB-R10)
  - on_failure: failed deliveries are retried with backoff and recorded on the HookTask with request and response content; last_status surfaces the outcome
- Contract `actions_dispatch` [job] actions -> actions runner hosts (ACT-R01, ACT-R02, ACT-R03, ACT-R04, ACT-R05)
  - on_failure: unclaimed tasks expire and runs time out per workflow settings; runner disconnects mark tasks failed and runs are re-dispatched or cancelled

---
Gate status: OK
