# Spec (generated; do not edit)

**End-to-end verifiable online voting server where ballots are encrypted on the voter's device and anyone allowed to see an election can verify that it was counted correctly.**  (size L)

**Users:** site_admin: Platform administrator flagged admin_p who can create elections when creation is restricted, feature elections, undelete them, set the site announcement and use the stats dashboard; election_admin: Creator or listed administrator of one election who configures it, manages voters, trustees and admins, runs the tally and releases results; voter: Registered participant of an election who casts an encrypted ballot, tracks it by hash and receives voter emails; trustee: Designated election key holder who logs in with a secret URL, submits a public key with proof of knowledge and later submits decryption factors with proofs; public_visitor: Unauthenticated visitor who can view public elections, audited ballots, ballot tracking, results after release and request email opt-out or opt-in

**Scope:** election creation, editing, scheduling, open registration, privacy, featured flag, archive, soft delete and copy; ballot definition as questions with answers, choice types, min/max and homomorphic tally type; voter roster via CSV/TSV upload, account-based and password voters, aliases, eligibility constraints and open self-registration; ballot casting with client-side encryption, asynchronous verification, invalidation, quarantine fields and vote history; trustee onboarding, proof-of-knowledge key upload, Helios trustee, partial decryption with zero-knowledge proofs and factor combination; encrypted tally computation, trustee decryption combination, winner computation and explicit result release; public verifiability surface: election JSON, ballot tracking by hash, audited ballots, ballot board and election log; voter email notifications with templates, opt-out and opt-in via confirmed signed links, password resend; site administration stats, task queue monitoring, site announcement and election undelete

**Out of scope:** cryptographic primitives internals (ElGamal, discrete log, zero-knowledge proof construction) beyond their server-side verification contract; the voting booth client application (heliosbooth) and the independent verifier app (heliosverifier) as separate deliverables; external identity provider implementations (OAuth, LDAP, CAS details) beyond the auth-system abstraction they plug into; email transport provider configuration and deliverability; deployment, hosting and infrastructure concerns; i18n of election content; the UI ships in English

## elections (ELE) - Election lifecycle: creation by authorized users, questions and schedule, trustee and voter prerequisites, atomic freeze, voting window adjustments, privacy, archive, soft delete and copy.
- **Election**: uuid, short_name, name, election_type, private_p, openreg, featured_p, use_voter_aliases, randomize_answer_order, questions, eligibility, voting_starts_at, voting_ends_at, voting_extended_until, frozen_at, archived_at, deleted_at, encrypted_tally, result, result_released_at
- **ElectionLog**: election, log, at
- **SiteAnnouncement**: text, updated_at
- States Election: created -> frozen -> voting_open -> voting_closed -> tallied -> results_released | archived | soft_deleted
- `ELE-R01` Creating an election requires a logged-in user allowed to create elections; the short name must be URL-safe and unique, the creator becomes admin and a Helios trustee keypair is generated automatically.
- `ELE-R02` Only unfrozen elections can be edited; editable fields are short name, name, description, type, privacy, aliases, answer randomization, schedule and help email.
- `ELE-R03` Freezing requires at least one question, at least one trustee with a public key, and at least one voter unless registration is open; freeze runs atomically, sets frozen_at and stores the product of all trustee public keys as the election public key.
- `ELE-R04` Questions, trustee keys and the election public key become immutable once frozen_at is set; trustee key upload re-checks frozen state under the same row lock freeze uses.
- `ELE-R05` Voting has started when the election is frozen and the current time is past the scheduled or forced start; it has stopped when past the ended, extended or scheduled end, or once an encrypted tally exists.
- `ELE-R06` The effective voting end is the scheduled end extended by voting_extended_until and capped by any forced voting_ended_at.
- `ELE-R07` Open registration can only be toggled on non-private elections and only before freeze; it controls whether eligible users may self-register.
- `ELE-R08` Private elections are visible only to their admins, trustees and registered voters; everyone else is redirected to the voter login.
- `ELE-R09` Deleting an election is a soft delete that hides it from all default queries and lists; only a site admin can undelete it from the stats area.
- `ELE-R10` Archiving sets or clears archived_at reversibly; only site admins can mark an election as featured.
- `ELE-R11` Copying an election creates a new unfrozen election with the same questions, eligibility and options, a fresh uuid and short name, and a new Helios trustee; voters, votes and results are not copied.
- `ELE-R12` Election admins can add and remove other admins by user email; the creator cannot be removed and nobody can remove themselves; additions and removals are logged.
- `ELE-R13` Saving questions rejects any answer_url that is non-empty and not an http or https URL.
- `ELE-R14` The election description is sanitized on output with an allowlist of HTML tags and attributes and only http, https and mailto link schemes.
- `ELE-R15` A single site-wide announcement banner can be set only by a site admin and is shown on every page.

**Stories:**
- `ELE-UC01` [P1] Authorized user creates and configures an election (ELE-R01, ELE-R02, ELE-R13)
  - Given a user allowed to create elections, when they submit the new election form with a unique URL-safe short name, then the election is created with the creator as admin and a Helios trustee
  - Given an existing short name, when the form is submitted again, then creation fails with a duplicate-name error
  - Given an answer_url that is not http or https, when questions are saved, then saving is rejected
- `ELE-UC02` [P1] Admin freezes the election once prerequisites are met (ELE-R03, ELE-R04)
  - Given an election with no questions, when the admin tries to freeze, then freeze is refused and the missing issues are listed
  - Given questions, a keyed trustee and voters, when the admin freezes, then frozen_at is set and the election public key is the combined trustee keys
  - Given a frozen election, when a trustee tries to upload a new public key, then the upload is forbidden
- `ELE-UC03` [P2] Admin manages the voting window and election visibility (ELE-R05, ELE-R06, ELE-R07, ELE-R08)
  - Given a frozen election before its scheduled start, when a voter opens the vote shortcut, then a not-started page is shown
  - Given voting ended, when the admin sets a later extension, then the effective end moves to the extension
  - Given a private election, when an anonymous visitor opens it, then they are redirected to voter login
- `ELE-UC04` [P2] Admin delegates administration and maintains the election after it ends (ELE-R09, ELE-R10, ELE-R11, ELE-R12)
  - Given an election admin, when they add a user by email who has logged in before, then that user gains equal admin rights and the event is logged
  - Given an election admin, when they delete the election, then it disappears from all lists and only a site admin can undelete it
  - Given any election, when an admin copies it, then a new unfrozen election exists with the same ballot but no voters or votes
- `ELE-UC05` [P3] Site admin curates featured elections and announcements (ELE-R10, ELE-R15)
  - Given a site admin, when they mark an election featured, then it appears in the featured list ordered by short name
  - Given a site admin, when they set announcement text, then the banner is shown on every page until changed

## voters (VOT) - Voter roster management: CSV/TSV voter file upload and background processing, account and password voters, aliases, eligibility rules, open registration, voter modification limits and voter listing.
- **Voter**: uuid, election, user, voter_login_id, voter_password, voter_name, voter_email, alias, vote, vote_hash, cast_at
- **VoterFile**: election, voter_file_content, uploaded_at, processing_started_at, processing_finished_at, num_voters, num_skipped
- States VoterFile: uploaded -> processing -> processed
- States Voter: registered -> voted -> removed
- `VOT-R01` A voter file is parsed as CSV or tab-separated text; each row needs at least an auth-system type in column one and a voter id in column two, with optional email in column three and display name in column four, and rows with fewer than two fields are skipped.
- `VOT-R02` Password-type voters get no user account and receive a randomly generated password; other voter types resolve or create a user keyed by auth system and user id.
- `VOT-R03` Rows already on the voter list, listed twice in the file, or skipped for opt-out are not added; num_voters counts only newly created voters and num_skipped counts the rest.
- `VOT-R04` A voter whose email is on the opt-out list is never added, and the skipped opted-out voters are reported to the election admin by email.
- `VOT-R05` When the election uses voter aliases, each new voter receives the next sequential alias of the form V plus a number, assigned under a row lock on the election.
- `VOT-R06` Voter uploads, single deletions and clearing the whole roster are forbidden once tallying has started or an encrypted tally exists.
- `VOT-R07` Deleting a voter who has cast a vote notifies that voter by email and writes an election log entry; deleting a voter who has not voted after freeze is only logged.
- `VOT-R08` Clearing voters deletes every voter of an unfrozen election and logs how many were removed.
- `VOT-R09` With open registration, an eligible logged-in user reaching ballot confirmation is registered automatically; password-type users can never self-register into an election.
- `VOT-R10` Eligibility is evaluated only while registration is open; a user is eligible when any eligibility case matches their auth system, and an election with no eligibility list admits any non-password user.
- `VOT-R11` Voter rosters, per-voter ballots and the cast-ballot list are exposed as JSON to anyone who can view the election, including anonymous visitors of public elections.
- `VOT-R12` A voter's current vote is replaced only by a cast vote with a later cast_at; older re-casts never overwrite it.
- `VOT-R13` A voter password is generated once from an unambiguous alphabet and can never be regenerated for the same voter.
- `VOT-R14` The voter CSV export is visible to anyone who can view the election; non-admins see name, voter type, alias, ballot tracker and cast time while login id and email columns appear only for admins, and an optional text query narrows the rows.
- `VOT-R15` The eligibility endpoint accepts POST only from election admins, refuses private elections, and maps closed, open or limited registration onto openreg plus an optional single auth-system constraint; unlike the dedicated registration toggle it does not check whether the election is frozen.

**Stories:**
- `VOT-UC01` [P1] Admin uploads a voter file and voters are created in bulk (VOT-R01, VOT-R02, VOT-R03, VOT-R04)
  - Given a valid CSV with auth type, id, email and name columns, when the admin confirms the upload, then a background task creates one voter per new row and reports the count to the admin
  - Given a row whose voter already exists in the election, when the file is processed, then the row is skipped and counted in num_skipped
  - Given a password voter row with an invalid email, when the file is previewed, then processing reports the file as unprocessable
- `VOT-UC02` [P1] Eligible users register themselves in an open election (VOT-R09, VOT-R10)
  - Given an open-registration election with no eligibility list, when a logged-in non-password user reaches ballot confirmation, then a voter record is created automatically
  - Given a closed-registration election, when a user tries to register, then the request is forbidden
  - Given a password-type user, when they try to self-register in another election, then registration is refused
- `VOT-UC03` [P2] Admin maintains the roster before tallying starts (VOT-R05, VOT-R06, VOT-R07, VOT-R08)
  - Given an unfrozen election with aliases enabled, when voters are added, then they receive sequential V-numbered aliases
  - Given tallying has started, when the admin tries to upload or delete voters, then the operation is denied
  - Given a voter who already voted, when the admin deletes them, then the voter is emailed that their vote was removed and the event is logged
- `VOT-UC04` [P2] Public observes who cast ballots in a public election (VOT-R11, VOT-R12)
  - Given a public frozen election, when an anonymous visitor lists cast ballots, then they see the last cast vote per voter ordered by cast time
  - Given a voter who cast twice, when their votes are listed, then both cast votes remain as history while only the latest counts

## ballots (BAL) - Ballot casting: client-side encrypted vote submission, voter identification, cast vote records with hashes and tinyhashes, asynchronous cryptographic verification, quarantine handling and vote history.
- **CastVote**: voter, vote, vote_hash, vote_tinyhash, cast_at, quarantined_p, released_from_quarantine_at, verified_at, invalidated_at, cast_ip
- States CastVote: cast -> verified | invalidated | quarantined -> released_from_quarantine -> verified
- `BAL-R01` The voting booth encrypts the ballot entirely on the voter's device; the server only receives the encrypted vote JSON, keeps it in the session and never sees plaintext choices.
- `BAL-R02` A ballot can only be cast while the election is frozen, voting has started and voting has not stopped; posts outside that window are rejected or redirected.
- `BAL-R03` Only a registered voter of the election can cast; a logged-in non-voter in an open-registration election is registered on the fly, and anonymous users are sent back to log in.
- `BAL-R04` Each cast creates a cast vote record with the vote hash and a unique short tinyhash derived from it, lengthening on collision; the client IP is stored from the first X-Forwarded-For hop or the remote address.
- `BAL-R05` Verification is asynchronous - the stored vote is checked cryptographically, marked verified_at on success or invalidated_at on failure, and only verified votes become the voter's current vote and enter the tally.
- `BAL-R06` A quarantined ballot cannot be verified or stored until released_from_quarantine_at is set, and quarantined votes are excluded from the pending-vote count.
- `BAL-R07` Re-casting keeps every cast vote as history; the voter's effective vote is replaced only when the new cast is later than the stored cast_at.
- `BAL-R08` No ballot can be cast once an encrypted tally exists or a result has been computed.
- `BAL-R09` An encrypted vote payload that is not parseable JSON at confirmation time is discarded with an error asking the voter to vote again, instead of failing the request.
- `BAL-R10` After a successful cast the session ballot is cleared, the voter sees a confirmation with the vote hash for tracking, and the voter session may be logged out depending on server configuration.
- `BAL-R11` The vote shortcut first verifies that cookies work and redirects through a test-cookie flow before reaching the booth.
- `BAL-R12` The confirmation page lists consistency issues such as a vote encrypted for a different election UUID, but these issues are warnings only and do not block casting.

**Stories:**
- `BAL-UC01` [P1] Registered voter casts an encrypted ballot (BAL-R01, BAL-R02, BAL-R03, BAL-R04, BAL-R05)
  - Given a frozen election inside the voting window, when a registered voter confirms their encrypted ballot, then a cast vote record is created and queued for verification
  - Given a verified ballot, when the background task completes, then verified_at is set and the vote becomes the voter's current vote
  - Given an anonymous visitor, when they try to confirm a ballot, then they are redirected to log in instead of casting
- `BAL-UC02` [P1] Voter changes their vote before the deadline (BAL-R07, BAL-R02)
  - Given a voter who already cast, when they cast a newer ballot, then both cast votes remain in history and only the latest becomes the effective vote
  - Given voting has stopped, when the voter tries to cast again, then the attempt is rejected
- `BAL-UC03` [P2] Voter tracks their cast ballot publicly (BAL-R04, BAL-R10)
  - Given a cast vote, when anyone opens its tinyhash or full-hash URL, then the encrypted vote JSON is shown for independent verification
  - Given a successful cast, when the confirmation page loads, then the vote hash is displayed for tracking
- `BAL-UC04` [P3] Complaint-period quarantined ballots are held out of the count (BAL-R06)
  - Given a quarantined cast vote, when verification runs, then it refuses to process until the quarantine is released
  - Given quarantined votes exist, when pending votes are counted, then they are excluded

## trustees (TRU) - Trustee management for tally decryption: adding trustees, secret-URL login, client-side key generation with proof of knowledge, Helios as automatic trustee, partial decryption with zero-knowledge proofs and factor upload.
- **Trustee**: uuid, election, name, email, secret, public_key, public_key_hash, secret_key, pok, decryption_factors, decryption_proofs
- States Trustee: registered -> key_submitted -> decrypted
- `TRU-R01` Admins add trustees by name and email before freeze; the email must be unique within the election and each trustee gets a random secret embedded in its login URL.
- `TRU-R02` A trustee logs in through a URL containing the election short name, trustee email and secret; the session then stores the trustee uuid for authorization.
- `TRU-R03` Trustee keypairs are generated in the trustee's browser; only the public key and a proof of knowledge of the secret key are uploaded, and the server verifies the proof before storing them.
- `TRU-R04` Trustee public keys, the Helios trustee and trustee deletion are all forbidden once the election is frozen.
- `TRU-R05` Helios can act as a trustee - an admin triggers generation of a full server-side keypair, and after the tally Helios automatically computes and stores its decryption factors and proofs.
- `TRU-R06` After the encrypted tally exists, a trustee decrypts its share client-side and uploads decryption factors with zero-knowledge proofs; the server verifies the proofs against the tally before storing them.
- `TRU-R07` The election public key fixed at freeze is the combined product of every trustee public key, so every trustee must submit decryption factors before results can be combined.
- `TRU-R08` The admin is emailed when a trustee uploads a public key or submits decryption factors; email failures are ignored.
- `TRU-R09` Malformed or unverifiable decryption uploads are rejected with a generic failure and nothing is stored.

**Stories:**
- `TRU-UC01` [P1] Admin adds trustees and each trustee submits a verified public key (TRU-R01, TRU-R02, TRU-R03)
  - Given an unfrozen election, when the admin adds a trustee by name and email, then a trustee record with a random secret is created and its login URL can be sent
  - Given a trustee with a valid keypair and proof, when they upload the public key, then it is stored and the admin is emailed
  - Given a public key whose proof of knowledge does not verify, when it is uploaded, then the upload fails and nothing is stored
- `TRU-UC02` [P1] Trustees decrypt their share of the tally (TRU-R06, TRU-R07, TRU-R09)
  - Given an encrypted tally exists, when a trustee uploads valid decryption factors and proofs, then they are verified and stored
  - Given factors that fail proof verification, when they are uploaded, then the upload fails and the stored factors are unchanged
  - Given any trustee has not submitted factors, when results are combined, then combination cannot produce a result
- `TRU-UC03` [P2] Helios acts as an automatic trustee (TRU-R05)
  - Given an admin adds the Helios trustee, when the tally is computed, then Helios automatically decrypts its share and notifies the admin
- `TRU-UC04` [P2] Admins manage the trustee list before freeze (TRU-R01, TRU-R04)
  - Given an unfrozen election, when the admin deletes a trustee, then the trustee record is removed
  - Given a frozen election, when the admin tries to add or delete trustees, then the operation is forbidden
  - Given two trustees with the same email, when the second is added, then the admin sees a duplicate-email error instead of a database failure

## tally (TAL) - Encrypted tally lifecycle: homomorphic summation of verified ballots, Helios trustee auto-decryption, combination of trustee decryption factors into plaintext counts, winner computation and explicit result release.
- **EncryptedTally**: election, ciphertexts
- **ElectionResult**: election, counts, result_proof, result_released_at
- States EncryptedTally: pending -> computed -> factors_combined
- `TAL-R01` Tally computation only proceeds when every question uses homomorphic tallying; elections with any other tally type cannot be tallied through this flow.
- `TAL-R02` The admin cannot start the tally while any cast vote is still pending verification, meaning unverified, non-invalidated and non-quarantined.
- `TAL-R03` Starting the tally records voting_ended_at and tallying_started_at, then queues an asynchronous task that homomorphically sums every verified cast vote without decrypting any ballot.
- `TAL-R04` When the election has a Helios trustee, its decryption share is computed automatically by a follow-up task after the tally.
- `TAL-R05` Combining decryptions gathers every trustee's factors, decrypts the tally and stores the result only when a count exists for every answer of every question; otherwise a decryption error is raised and nothing is stored.
- `TAL-R06` Results are publicly visible only after result_released_at is set; before release only election admins see them.
- `TAL-R07` Releasing results requires a complete decrypted result and sets result_released_at; the admin may optionally trigger a result notification email to voters.
- `TAL-R08` Winners are computed per question honoring the configured maximum number of winners, and ties for the last seat leave seats unfilled rather than picking arbitrarily.
- `TAL-R09` The number of pending votes used to gate tallying excludes quarantined ballots entirely.

**Stories:**
- `TAL-UC01` [P1] Admin computes the encrypted tally after voting ends (TAL-R01, TAL-R02, TAL-R03, TAL-R09)
  - Given verified votes and no pending votes, when the admin starts the tally, then voting_ended_at and tallying_started_at are set and an encrypted tally task is queued
  - Given a vote still awaiting verification, when the admin tries to tally, then the tally page shows the pending count and no tally is started
  - Given a question with a non-homomorphic tally type, when the admin tries to tally, then the request is redirected without tallying
- `TAL-UC02` [P1] Trustees decrypt and the admin combines shares into results (TAL-R04, TAL-R05)
  - Given an encrypted tally and a Helios trustee, when the tally task finishes, then the Helios decryption factors are stored automatically
  - Given all trustees submitted valid factors, when the admin combines decryptions, then the plaintext counts are stored as the election result
  - Given factors that do not decrypt the tally, when the admin combines, then a decryption failure is shown and no result is stored
- `TAL-UC03` [P1] Admin releases results and voters see winners (TAL-R06, TAL-R07, TAL-R08)
  - Given a complete result not yet released, when a public visitor requests it, then access is denied
  - Given a complete result, when the admin releases it, then result_released_at is set and the public can view counts and winners
  - Given a tie for the last available seat, when winners are computed, then the tied seat stays unfilled
- `TAL-UC04` [P2] Admin notifies voters when results are out (TAL-R07)
  - Given the admin releases results with the email option, when the redirect completes, then voter notification emails are queued with the result template

## audit (AUD) - Verifiability surface: audited ballots posted for public checking, ballot tracking by hash, public JSON representations for client-side verification, ballot board and the immutable election log.
- **AuditedBallot**: election, raw_vote, vote_hash, added_at
- **ElectionLog**: election, log, at
- States AuditedBallot: posted -> published
- `AUD-R01` Anyone who can view a frozen election can post an audited ballot as raw encrypted vote JSON; it is stored with its vote hash and is never counted in the tally.
- `AUD-R02` Audited ballots are publicly listable and individually retrievable by vote hash, returning the raw vote JSON so anyone can verify it independently.
- `AUD-R03` Every cast vote is reachable through a short tinyhash URL or a full vote-hash URL that exposes the encrypted vote JSON for ballot tracking.
- `AUD-R04` The election exposes its complete JSON representation and metadata for client-side verification, and the ballot list endpoint returns the last cast vote per voter ordered by cast time with cursor pagination.
- `AUD-R05` The election log records lifecycle events such as freezing, voter file uploads, decryption combination, deletion and admin changes with timestamps, and admins can download it as CSV.
- `AUD-R06` The ballot board lists voters' cast status for a frozen election with cursor pagination restricted to page sizes of 50, 100, 250 or 500.
- `AUD-R07` When voter aliases are enabled the ballot board orders and displays voters by alias instead of voter identity.
- `AUD-R08` A randomness endpoint returns server-generated random bytes intended to be mixed into the client-side encryption entropy pool.

**Stories:**
- `AUD-UC01` [P2] Voter audits a ballot instead of casting it (AUD-R01, AUD-R02)
  - Given a frozen election, when a voter posts their audited ballot JSON, then it is stored with its vote hash and appears in the public audited-ballot list
  - Given an audited ballot exists, when anyone requests it by vote hash, then the raw vote JSON is returned
- `AUD-UC02` [P2] Anyone verifies the election independently (AUD-R03, AUD-R04, AUD-R08)
  - Given a cast vote, when its tinyhash URL is opened, then the encrypted vote JSON is displayed
  - Given the election JSON endpoint, when a verifier fetches it, then the complete election data needed for verification is returned
  - Given the randomness endpoint, when the booth requests it, then fresh random bytes are returned to seed client-side entropy
- `AUD-UC03` [P3] Admin reviews the public ballot board and election log (AUD-R05, AUD-R06, AUD-R07)
  - Given a frozen election, when the ballot board is paged, then only allowed page sizes are honored and ordering follows aliases when enabled
  - Given election events occurred, when the admin downloads the log CSV, then each event appears with its timestamp

## comms (COM) - Outbound voter communication: queued templated emails to voters, password resend with anti-enumeration, status updates, and the confirmed-link email opt-out and opt-in mechanism.
- **EmailOptOut**: email_hash, opted_out_at, user_agent, ip_address
- States EmailOptOut: opted_out -> opted_in
- `COM-R01` Voter emails are only sent for frozen elections through queued per-voter background tasks, never synchronously inside the request.
- `COM-R02` Bulk voter email supports the templates vote, simple, info and result with a custom subject and body, and can target all voters, only voters who voted, or only voters who have not voted.
- `COM-R03` Submitted email subject and body are rejected when they contain preview placeholder tokens such as the voter name, login id, password or smart tracker fields.
- `COM-R04` Email opt-out requires a confirmation step - a signed code is emailed, and only after the link is confirmed is the SHA-256 hash of the lowercased email stored with user agent and IP.
- `COM-R05` Opted-out email addresses are skipped during voter file processing, refused at voter registration and skipped by every outbound voter email.
- `COM-R06` Opt-in uses the same confirmed-link flow and removes the opt-out record; requesting opt-in for an email that is not opted out shows a notice instead.
- `COM-R07` Voter emails can no longer be sent a configured number of weeks after tallying finished, defaulting to three weeks.
- `COM-R08` Password resend always shows a success page regardless of whether the voter id exists, and only actually emails password-type voters that have an email address.
- `COM-R09` Every voter email includes an unsubscribe link generated through the same signed confirmation code mechanism as manual opt-out.
- `COM-R10` A voter may optionally attach a status update message when casting, posted to their auth system's status channel only when that channel supports updates.

**Stories:**
- `COM-UC01` [P1] Voter opts out of Helios emails with confirmation (COM-R04, COM-R05)
  - Given a visitor submits an email on the opt-out form, when they confirm via the emailed signed link, then the hashed email is stored and future voter emails skip it
  - Given an invalid or tampered confirmation code, when the link is opened, then it fails with not found
  - Given an opted-out email, when a voter file is processed or an email batch runs, then no message is sent to that address
- `COM-UC02` [P2] Admin emails voters about the election (COM-R01, COM-R02, COM-R03, COM-R09)
  - Given a frozen election, when the admin sends the vote template to all voters, then one queued task per voter renders and sends the email with an unsubscribe link
  - Given the admin chooses only voters who voted, when the batch runs, then voters without a cast vote are excluded
  - Given a body containing a preview placeholder token, when the form is submitted, then validation rejects it
- `COM-UC03` [P2] Voter recovers their password login (COM-R08)
  - Given a voter forgot their password, when they request a resend with their voter id, then a success page is shown and the password email is queued only if the voter exists
  - Given an unknown voter id, when the resend is requested, then the same success page is shown with no email sent
- `COM-UC04` [P3] Voter opts back in (COM-R06)
  - Given an opted-out email, when the visitor confirms the opt-in link, then the opt-out record is removed
  - Given an email that is not opted out, when opt-in is requested, then a notice explains there is nothing to undo

## Non-functional
- `NF01` All election schedule timestamps are stored and compared in UTC.
- `NF02` Vote verification, voter file processing, tally computation and voter emails run as database-backed background tasks so requests stay fast and work survives restarts.
- `NF03` Ballot encryption happens on the client; the server stores only ciphertext and hashes, so plaintext votes never reach the backend.
- `NF04` Election descriptions are rendered through an HTML allowlist sanitizer and only http, https and mailto links survive.
- `NF05` Public list endpoints paginate with cursors and cap page sizes, keeping large elections browsable.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream benadida/helios-server at commit 4b5956d3953a680b1d6e66ddd389ccd226e408a2 on branch master; the task brief described a Go web crawler, but the canonical repository named in the catalog list is this Python/Django voting system.
- `A02` Coverage targets the Django server (helios app, helios_auth, stats views); the separate heliosbooth and heliosverifier client apps are out of scope.
- `A03` External auth systems are treated through the auth-system abstraction; provider-specific OAuth/LDAP behavior is not specified.
- `A04` Quarantined ballots and the complaint period exist in the data model and pending-count logic, but no admin UI or code path setting quarantined_p was found, so the feature is treated as latent.
- `A05` security.py references election.can_add_voters() and election.api_client, and one view references election.tally_type, none of which exist on the Election model; these are treated as dead code paths.

## Constraints
- **team**: Helios election-system maintainers and returning institution operators
- **deadline**: na: open-source project tied to election calendars of adopting institutions
- **budget_monthly**: na: self-hosted open-source deployment
- **infra_allowed**: ['PostgreSQL 9.5+', 'Django db_worker process for queued tasks', 'SMTP/SES email via anymail', 'Docker (upstream Dockerfile)', 'static JS voting booth and verifier']
- **infra_forbidden**: ['SQLite-only persistence', 'plaintext ballot storage']

## Technical plan
- **backend**: Django 5.2 (Python 3.13) modular monolith — helios, helios_auth, server_ui apps
- **database**: PostgreSQL 9.5+ via Django ORM; all election data scoped per election UUID
- **queue**: django-tasks with the django-tasks-db database backend; db_worker process drains the queue
- **crypto**: pycryptodome homomorphic encryption (ElGamal-style) computed in heliosbooth JS on the voter device
- **frontend**: heliosbooth (voting) and heliosverifier (ballot verification) static JS apps
- **email**: django-anymail with SMTP or django-ses backend
- **auth**: helios_auth pluggable backends: password, Google, Facebook, GitHub, LDAP, CAS
- `D01` Encrypt ballots client-side in heliosbooth; the server stores only ciphertexts and hashes
  - because: BAL/VOT rules require ballot privacy: the server must never see plaintext votes
  - rejected: server-side encryption of submitted plaintext ballots
  - accepted_loss: clients must run cryptographic code correctly; malformed ciphertexts need quarantine handling
  - revisit_when: client crypto failures exceed quarantine capacity
- `D02` Use a single Django application with PostgreSQL and a database-backed task queue (django-tasks-db)
  - because: ELE/TAL rules need transactional election state plus asynchronous jobs (emails, tally prep) without extra infrastructure
  - rejected: external broker-backed task queues (Celery/RabbitMQ)
  - accepted_loss: task throughput is bounded by the db_worker polling loop
  - revisit_when: email or tally job volume outgrows a single db_worker
- `D03` Tally by homomorphically combining encrypted votes, then have trustees submit decryption factors with zero-knowledge proofs
  - because: TAL/TRU rules require a result that is both private during counting and independently verifiable after release
  - rejected: trusted-dealer decryption of a central key
  - accepted_loss: tally correctness depends on enough honest trustees submitting valid proofs
  - revisit_when: a returning institution requires a different trust model
- `D04` Publish verifiability artifacts — vote hashes, tiny hashes, audited ballots, election log and result proofs — for public verification
  - because: AUD/ELE rules require anyone allowed to see the election to verify casting and counting
  - rejected: verification limited to election administrators
  - accepted_loss: publication endpoints must stay available for the audit retention period
  - revisit_when: privacy rules forbid publishing audited ballots
- `D05` Quarantine suspicious cast votes (by cast_ip and signals) instead of rejecting them outright
  - because: BAL rules require preserving evidence while protecting election integrity; quarantined votes can be released or invalidated
  - rejected: immediate deletion or hard rejection of flagged votes
  - accepted_loss: quarantined votes need manual or rule-based review before counting
  - revisit_when: quarantine review becomes an operational bottleneck

## Data model
- **Election**: uuid, short_name, name, election_type, private_p, openreg, featured_p, use_voter_aliases, randomize_answer_order, questions, eligibility, voting_starts_at, voting_ends_at, voting_extended_until, frozen_at, archived_at, deleted_at, encrypted_tally, result, result_released_at
  - election -> CastVote (one-to-many)
  - election -> Voter (one-to-many)
  - election -> Trustee (one-to-many)
  - election -> VoterFile (one-to-many)
  - election -> EncryptedTally (one-to-many)
  - election -> ElectionResult (one-to-many)
  - election -> AuditedBallot (one-to-many)
  - election -> ElectionLog (one-to-many)
- **ElectionLog**: election, log, at
  - election -> Election (many-to-one)
- **SiteAnnouncement**: text, updated_at
- **CastVote**: voter, vote, vote_hash, vote_tinyhash, cast_at, quarantined_p, released_from_quarantine_at, verified_at, invalidated_at, cast_ip
  - voter -> Voter (many-to-one)
- **AuditedBallot**: election, raw_vote, vote_hash, added_at
  - election -> Election (many-to-one)
- **EmailOptOut**: email_hash, opted_out_at, user_agent, ip_address
- **EncryptedTally**: election, ciphertexts
  - election -> Election (many-to-one)
- **ElectionResult**: election, counts, result_proof, result_released_at
  - election -> Election (many-to-one)
- **Trustee**: uuid, election, name, email, secret, public_key, public_key_hash, secret_key, pok, decryption_factors, decryption_proofs
  - election -> Election (many-to-one)
- **Voter**: uuid, election, user, voter_login_id, voter_password, voter_name, voter_email, alias, vote, vote_hash, cast_at
  - election -> Election (many-to-one)
  - vote -> CastVote (many-to-one)
- **VoterFile**: election, voter_file_content, uploaded_at, processing_started_at, processing_finished_at, num_voters, num_skipped
  - election -> Election (many-to-one)

## Contracts
- Contract `election_admin_api` [http] elections -> app clients (ELE-R01, ELE-R02, ELE-R03, ELE-R04, ELE-R05, ELE-R06, ELE-R07, ELE-R08, ELE-R09, ELE-R10, ELE-R11, ELE-R12, ELE-R13, ELE-R14, ELE-R15)
  - idempotency: admin updates are guarded by election state (frozen/deleted); repeated calls converge
- Contract `ballot_cast` [http] ballots -> voting booth clients (heliosbooth) -> tally -> audit -> voters (BAL-R01, BAL-R02, BAL-R03, BAL-R04, BAL-R05, BAL-R06, BAL-R07, BAL-R08, BAL-R09, BAL-R10, BAL-R11, BAL-R12, VOT-R01, VOT-R02, VOT-R03, VOT-R04, VOT-R05, VOT-R06, VOT-R07, VOT-R08, VOT-R09, VOT-R10, VOT-R11, VOT-R12, VOT-R13, VOT-R14, VOT-R15)
  - idempotency: each voter casts at most one ballot; resubmission is rejected by voter state and vote_hash dedupe
- Contract `trustee_portal` [http] trustees -> trustee clients -> tally (TRU-R01, TRU-R02, TRU-R03, TRU-R04, TRU-R05, TRU-R06, TRU-R07, TRU-R08, TRU-R09)
  - idempotency: key upload and decryption factor submission are single-shot per trustee secret
- Contract `tally_release` [job] tally -> public visitors (TAL-R01, TAL-R02, TAL-R03, TAL-R04, TAL-R05, TAL-R06, TAL-R07, TAL-R08, TAL-R09)
  - idempotency: result release is one-shot per election; result_released_at prevents double release
  - on_failure: a failed tally job leaves the election unreleased; election admins can rerun after fixing inputs
- Contract `voter_comms` [event] comms -> SMTP email server (COM-R01, COM-R02, COM-R03, COM-R04, COM-R05, COM-R06, COM-R07, COM-R08, COM-R09, COM-R10)
  - idempotency: each voter email is queued once per trigger; opt-out state is checked before send
  - on_failure: failed sends stay queued for db_worker retry; opt-outs are honored regardless of send outcome
- Contract `audit_publication` [http] audit -> public visitors -> ballot verifier clients (heliosverifier) (AUD-R01, AUD-R02, AUD-R03, AUD-R04, AUD-R05, AUD-R06, AUD-R07, AUD-R08)
  - idempotency: audit artifacts are append-only; repeated reads return identical published data

---
Gate status: OK
