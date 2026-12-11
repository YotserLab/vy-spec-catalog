# Spec (generated; do not edit)

**Seafile sync client daemon that keeps local library worktrees continuously synchronized with a Seafile server, handling commits, merges, conflicts, locks, ignores and encrypted repos.**  (size L)

**Users:** user: Person running the daemon on their machine who edits files in synced worktrees; server: Remote Seafile server that stores repo objects and coordinates sync

**Scope:** repo model with branches, commits and worktree checkout; continuous sync state machine with auto-sync intervals, error threshold and status reporting; merge conflict detection with SFConflict files and case-conflict handling; file locking with server-side registration and worktree read-only marks; ignore rules from built-in patterns and seafile-ignore.txt; client-side repo encryption with password-derived keys

**Out of scope:** Seafile server core (seafile-server) and web UI (seahub) internals; desktop GUI client, mobile apps and WebDAV frontend; CDC block-level diff algorithm internals and object store layout details; selective sync UI and shared folder permissions model of the server

## repos (RE) - Synced library repositories composed of branches and commits, cloned into a local worktree managed by the daemon.
- **LibraryRepo**: repo_id, name, server_url, encrypted
- **Branch**: branch_id, repo_id, head_commit_id
- **Commit**: commit_id, branch_id, root_id, encrypted, parent_ids
- **Worktree**: path, repo_id, branch_id
- States LibraryRepo: active -> deleted_on_relay
- `RE-R01` A library repo is identified by a repo ID and a head commit ID on the server; local state tracks both.
- `RE-R02` Each repo has at least one branch; commits reference a root file-system tree and parent commits.
- `RE-R03` Cloning downloads the repo metadata and objects into the local repo store and checks out a worktree path.
- `RE-R04` The worktree path must not collide with the system directory or with an existing repo or clone path; conflicts get a suffix.
- `RE-R05` A repo deleted on the server is detected during sync and marked deleted_on_relay for cleanup.
- `RE-R06` Checking out a branch swaps the worktree contents to that branch's head commit.

**Stories:**
- `RE-UC01` [P1] User clones a library and gets a synced worktree (RE-R01, RE-R03, RE-R04)
  - Given a repo on the server, when the user clones it to ~/Seafile/lib, then files appear in the worktree
- `RE-UC02` [P2] Server-side repo deletion propagates locally (RE-R05)
  - Given a synced repo, when the server deletes it, then the next sync marks it deleted_on_relay

## sync (SY) - Continuous two-way synchronization between the worktree and the server through a state-machine of sync tasks.
- **SyncTask**: repo_id, state, error, tx_id
- **SyncInfo**: repo_id, head_commit, err_cnt, need_fetch, need_upload, need_merge
- States SyncTask: done -> commit -> init -> fetch -> merge -> upload -> done | error | canceled
- `SY-R01` Local file changes are committed periodically into a new commit and uploaded to the server.
- `SY-R02` A sync task progresses through states done, commit, init, fetch, merge and upload before finishing.
- `SY-R03` Repos default to auto-sync; sync_interval 0 means continuous sync, positive values mean periodic sync.
- `SY-R04` Three consecutive sync errors move a repo into the error state; successful syncs reset the counter.
- `SY-R05` Sync status is exposed per repo: none, syncing, error, ignored, synced, paused, readonly, locked or locked-by-me.
- `SY-R06` Upload and download bandwidth can be rate-limited per daemon configuration.
- `SY-R07` Merge conflicts during sync produce conflict files instead of failing the whole sync.
- `SY-R08` A repo whose server branch was deleted is flagged and its local data handled as deleted_on_relay.

**Stories:**
- `SY-UC01` [P1] Edit a file and have it uploaded automatically (SY-R01, SY-R02, SY-R03)
  - Given an auto-sync repo, when the user edits a file, then a commit is created and uploaded within the sync interval
- `SY-UC02` [P1] Repo enters error state after repeated failures (SY-R04, SY-R05)
  - Given 3 consecutive sync errors, when the next status is read, then the repo shows error status
- `SY-UC03` [P2] User pauses auto-sync (SY-R03, SY-R05)
  - Given an auto-sync repo, when the user disables auto-sync, then status becomes paused or manual

## conflicts (CF) - Handling of merge conflicts between local edits and remote changes, including conflict file naming and case-insensitive name clashes.
- **ConflictFile**: path, conflict_head_id, orig_path
- `CF-R01` When local and remote changes cannot be merged, the incoming version is written to a conflict file named with the SFConflict pattern.
- `CF-R02` The original conflicting path is recorded so the conflict can be traced back to the intended file.
- `CF-R03` Files differing only by case on case-insensitive filesystems are detected as case conflicts and renamed to avoid collision.
- `CF-R04` Office-suite lock files and temporary patterns are recognized separately from real conflicts.
- `CF-R05` The user resolves a conflict by editing or deleting the conflict file; the next sync treats it as a normal change.

**Stories:**
- `CF-UC01` [P1] Two users edit the same file concurrently (CF-R01, CF-R02)
  - Given local and remote edits to /doc.txt that cannot merge, when sync runs, then a conflict file with the remote version is created and the local edit is kept
- `CF-UC02` [P2] Files with case-only name differences sync safely (CF-R03)
  - Given /File.txt locally and /file.txt remotely, when syncing on a case-insensitive FS, then both are preserved without collision

## locking (LK) - File-level locking that prevents concurrent edits by marking files locked on the server and applying OS-level worktree locks.
- **FileLock**: repo_id, file_path, locked_by, reason, timestamp
- `LK-R01` A user can lock a file in a repo; the lock is registered on the server with repo, path and owner.
- `LK-R02` A file locked by another user cannot be edited until the lock is released or expires.
- `LK-R03` Locks can carry a reason such as 'editing' so other users understand why the file is locked.
- `LK-R04` Locked files get OS-level read-only marks on the worktree to prevent accidental writes.
- `LK-R05` Office lock patterns (tilde-dollar, dot-lock) are recognized to coordinate with office suites.
- `LK-R06` Unlocking removes both the server lock and the worktree lock mark.

**Stories:**
- `LK-UC01` [P1] User locks a file before editing (LK-R01, LK-R02, LK-R04)
  - Given file /a.docx, when user A locks it, then user B sees it locked and cannot modify it
- `LK-UC02` [P2] User unlocks after editing (LK-R06)
  - Given a locked file, when the owner unlocks it, then other users can edit it again

## ignore-rules (IG) - Rules that exclude files from sync via a built-in ignore table plus a per-repo seafile-ignore.txt pattern file.
- **IgnoreRule**: pattern, source
- `IG-R01` Built-in ignore patterns always exclude backup files (*~), Seafile backup files (*.sbak), editor temp files (#*#) and OS metadata files (Thumbs.db, .DS_Store, ._*).
- `IG-R02` A repo may contain a seafile-ignore.txt file whose patterns are added to the built-in ignores.
- `IG-R03` Ignore patterns use glob matching against the full path inside the worktree.
- `IG-R04` Symlinks are not followed into sync when the daemon is configured to ignore them.
- `IG-R05` File names with trailing spaces are ignored on Windows to avoid path normalization issues.

**Stories:**
- `IG-UC01` [P1] Temp files never get synced (IG-R01, IG-R02)
  - Given a file named report.txt~, when the worktree is scanned, then it is skipped and never committed
- `IG-UC02` [P2] User adds custom ignore patterns (IG-R02, IG-R03)
  - Given seafile-ignore.txt containing '*.log', when a file app.log appears, then it is excluded from sync

## encryption (EN) - Client-side encryption of repo content where the repo key is derived from the user password and stored encrypted on the server.
- **EncryptedRepo**: repo_id, enc_version, random_key, magic, repo_salt, enc_key
- `EN-R01` An encrypted repo stores a random key, magic value and repo salt in its commit metadata.
- `EN-R02` The file-encryption key is derived from the user password plus the repo salt and random key material.
- `EN-R03` Cloning an encrypted repo requires the repo password before checkout can proceed.
- `EN-R04` Without the correct password, encrypted blocks cannot be decrypted and sync fails with an authentication error.
- `EN-R05` The repo encryption key may be cached by the OS keyring after first unlock to avoid re-prompting.
- `EN-R06` Changing the repo password re-encrypts the stored key material with the new password.
- `EN-R07` Files in an encrypted repo are verified after download by reindexing and comparing file IDs.

**Stories:**
- `EN-UC01` [P1] User clones an encrypted library with its password (EN-R01, EN-R02, EN-R03)
  - Given an encrypted repo, when the user clones it and provides the password, then the worktree decrypts correctly
- `EN-UC02` [P1] Wrong password is rejected (EN-R04)
  - Given an encrypted repo, when cloning with a wrong password, then decryption fails and no plaintext is exposed

## Non-functional
- `NF01` A repo enters the error state after 3 consecutive sync failures.
- `NF02` Sync bandwidth can be capped by configured upload and download rate limits.
- `NF03` Conflict files are named with the literal pattern " (SFConflict ..." appended to the path.
- `NF04` Encrypted repos never expose plaintext without the repo password.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream haiwen/seafile at commit 5826a1330038420204ddde57973f575cff9184ea on branch master, which since v6.0 is the sync client daemon only.
- `A02` Server-side behavior (repo permissions, sharing, quotas) lives in haiwen/seafile-server and is out of scope.
- `A03` Coverage is partial and targets repos, sync, conflicts, locking, ignore rules and encryption.

## Constraints
- **team**: haiwen/seafile open-source community project
- **deadline**: na: catalog extraction of an existing open-source project, no delivery deadline
- **budget_monthly**: na: self-hosted open-source product, no subscription budget
- **infra_allowed**: ['C toolchain (autotools, gcc) for the sync daemon', 'Linux, macOS and Windows desktop hosts', 'HTTPS connection to a self-hosted or hosted Seafile server', 'local filesystem worktrees for synced libraries']
- **infra_forbidden**: ['proprietary sync server required for core sync', 'managed cloud account required for self-hosted use']

## Technical plan
- **client**: C sync daemon (seafile daemon) built with autotools; libseafile core plus seafile CLI
- **server_api**: HTTPS calls to a remote Seafile server (seafile-server + seahub), out of scope here
- **storage**: local repo store of git-like commits and objects plus per-repo worktree directories
- **crypto**: client-side repo encryption with password-derived keys and optional OS keyring cache
- **config**: ccnet-style INI configuration files for accounts, repos and sync intervals
- `D01` Implement sync as a standalone C daemon separate from any GUI
  - because: Upstream haiwen/seafile at this commit is the sync client daemon only; the GUI lives in separate repos (seafile-client, seadroid, seafile-iOS)
  - rejected: Bundling a desktop UI or mobile client into the sync core
  - accepted_loss: Users need a separate client to configure and monitor the daemon
  - revisit_when: Upstream merges GUI and daemon into one repository again
- `D02` Detect and resolve divergence by committing local changes and merging remote commits into SFConflict files
  - because: NF03 and CF-R01: unmergeable changes produce conflict files with the literal ' (SFConflict ...' pattern instead of failing sync
  - rejected: Last-writer-wins or timestamp-based conflict resolution
  - accepted_loss: Users must manually resolve conflict files in the worktree
  - revisit_when: Upstream adopts a different conflict representation
- `D03` Keep repo encryption client-side with keys derived from the user password and repo salt
  - because: NF04 and EN-R02: encrypted repos never expose plaintext without the repo password; EN-R05 allows OS keyring caching after first unlock
  - rejected: Server-side encryption where the server holds the key material
  - accepted_loss: Losing the password makes repo data unrecoverable; key management is the user's responsibility
  - revisit_when: Upstream adds server-assisted key escrow or changes the KDF
- `D04` Register file locks on the server and mirror them as OS read-only marks in the worktree
  - because: LK-R01 registers the lock server-side with repo, path and owner; LK-R04 marks the worktree file read-only to prevent accidental writes
  - rejected: Locking only locally or only on the server
  - accepted_loss: Lock enforcement depends on both server availability and filesystem permissions
  - revisit_when: Upstream moves lock state fully client-side or into a different service

## Data model
- **LibraryRepo**: repo_id, name, server_url, encrypted
  - repo_id -> Branch (one-to-many)
  - repo_id -> Worktree (one-to-many)
  - repo_id -> SyncTask (one-to-many)
  - repo_id -> SyncInfo (one-to-many)
  - repo_id -> FileLock (one-to-many)
  - repo_id -> EncryptedRepo (one-to-one)
- **Branch**: branch_id, repo_id, head_commit_id
  - repo_id -> LibraryRepo (many-to-one)
  - branch_id -> Commit (one-to-many)
  - branch_id -> Worktree (one-to-many)
- **Commit**: commit_id, branch_id, root_id, encrypted, parent_ids
  - branch_id -> Branch (many-to-one)
  - parent_ids -> Commit (many-to-many)
  - conflict_head_id -> ConflictFile (one-to-many)
- **Worktree**: path, repo_id, branch_id
  - repo_id -> LibraryRepo (many-to-one)
  - branch_id -> Branch (many-to-one)
- **SyncTask**: repo_id, state, error, tx_id
  - repo_id -> LibraryRepo (many-to-one)
- **SyncInfo**: repo_id, head_commit, err_cnt, need_fetch, need_upload, need_merge
  - repo_id -> LibraryRepo (many-to-one)
  - repo_id -> SyncTask (one-to-one)
- **ConflictFile**: path, conflict_head_id, orig_path
  - conflict_head_id -> Commit (many-to-one)
- **FileLock**: repo_id, file_path, locked_by, reason, timestamp
  - repo_id -> LibraryRepo (many-to-one)
- **IgnoreRule**: pattern, source
- **EncryptedRepo**: repo_id, enc_version, random_key, magic, repo_salt, enc_key
  - repo_id -> LibraryRepo (one-to-one)

## Contracts
- Contract `server_sync_api` [http] repos -> seafile_server (RE-R01, RE-R02, RE-R03, RE-R05, SY-R01, SY-R08)
  - idempotency: Commits are content-addressed and upload resumes interrupted transfers; server repo and head IDs are tracked locally (RE-R01, RE-R02)
- Contract `sync_scheduler` [job] sync -> repos -> conflicts -> locking -> encryption (SY-R01, SY-R02, SY-R03, SY-R04, SY-R05, SY-R06, SY-R07, SY-R08)
  - idempotency: SyncTask state machine is idempotent per repo: done, commit, init, fetch, merge, upload; err_cnt tracks consecutive failures (SY-R02, SY-R04)
  - on_failure: Three consecutive sync errors move the repo to the error state and status is exposed per repo (SY-R04, SY-R05); bandwidth caps bound retries (SY-R06)
- Contract `lock_coordination` [http] locking -> seafile_server (LK-R01, LK-R02, LK-R03, LK-R04, LK-R05, LK-R06)
  - idempotency: Locks are keyed by repo and file path with owner identity; unlock removes both server lock and worktree mark (LK-R01, LK-R06)
- Contract `encrypted_repo_sync` [http] encryption -> seafile_server (EN-R01, EN-R02, EN-R03, EN-R04, EN-R05, EN-R06, EN-R07)
  - idempotency: Encrypted blocks are verified after download by reindexing and comparing file IDs (EN-R07)
- Contract `worktree_conflicts` [screen] conflicts -> repos (CF-R01, CF-R02, CF-R03, CF-R04, CF-R05, SY-R07)
  - idempotency: Conflict files are deterministic given path and head commit; resolving by edit or delete makes the next sync treat them as normal changes (CF-R01, CF-R05)

---
Gate status: OK
