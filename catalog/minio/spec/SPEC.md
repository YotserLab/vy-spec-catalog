# Spec (generated; do not edit)

**S3-compatible object storage server that stores files as versioned objects in buckets, distributed across disks with erasure coding, governed by IAM policies, bucket policies and WORM retention.**  (size L)

**Users:** root_admin: Deployment owner holding root credentials that bypass all policy checks and run admin operations; iam_user: Authenticated principal whose permissions come from attached user and group policies; service_account: Scoped child credential derived from a parent user that can never exceed parent permissions; anonymous: Unauthenticated client allowed only by bucket policies

**Scope:** bucket lifecycle and bucket-level configuration (versioning, lifecycle rules, quotas, notifications, replication config); object operations including versioning, delete markers, multipart uploads, object lock and conditional requests; IAM users, groups, policies, service accounts, STS credentials and the request authorization pipeline; erasure-coded storage, checksum verification, quorum reads and automatic healing

**Out of scope:** server administration API details (users CRUD, config keys, metrics endpoints); site replication runtime internals beyond the metadata propagation hook; KMS encryption details and SSE-S3/SSE-KMS key management; gateway mode (S3 to filesystem/other backends) and object lambda; client SDKs, mc CLI and Docker/Helm packaging

## buckets (BKT) - Bucket lifecycle and bucket-level configuration (versioning, lifecycle, quotas, replication, notifications) in an S3-compatible object store.
- **Bucket**: name, region, createdAt, versioning, objectLock, quota
- **BucketVersioning**: bucket, status, prefixRules
- **LifecycleRule**: id, prefix, enabled, expiration, noncurrentVersionExpiration, transitions, deleteMarkerExpiration
- **ReplicationRule**: id, prefix, destination, status, existingObjectReplication
- **BucketNotification**: bucket, targetType, targetEndpoint, events
- States Bucket: active -> deleted
- States BucketVersioning: Suspended -> Enabled ; Enabled -> Suspended
- States ReplicationRule: Enabled -> Disabled | Paused
- `BKT-R01` Bucket names must be 3-63 characters of lowercase letters, digits, dots and hyphens split into labels that never start or end with a hyphen, and must not look like an IPv4 address.
- `BKT-R02` The bucket namespace is shared across the whole deployment, so a taken name is rejected for every other principal regardless of ownership.
- `BKT-R03` DeleteBucket succeeds only when the bucket contains no objects and no versions or delete markers; a non-empty bucket is rejected with BucketNotEmpty.
- `BKT-R04` Creating an already-existing bucket owned by the same deployment is idempotent (success without change) while names reserved elsewhere are rejected.
- `BKT-R05` Bucket configuration documents (policy, versioning, lifecycle, notification, replication) are stored as per-bucket metadata and rejected when the bucket does not exist.
- `BKT-R06` A bucket policy document is limited to 20 KiB, requires a non-empty Version field, and malformed content is rejected with 400 MalformedPolicy or PolicyInvalidVersion.
- `BKT-R07` Versioning configuration accepts only Enabled or Suspended status and its payload is capped at 1 MiB.
- `BKT-R08` Suspending bucket versioning is rejected with InvalidBucketState when site replication is enabled on the site, when object lock is configured on the bucket, or when a replication configuration exists.
- `BKT-R09` Lifecycle rules expire current objects after N days, expire noncurrent versions separately, transition objects to colder storage tiers, and optionally remove delete markers once all versions expired.
- `BKT-R10` Lifecycle ExpiredObjectAllVersions deletes every version of matching objects, while ExpiredObjectDeleteMarker removes only the delete marker when no current version remains.
- `BKT-R11` A bucket quota caps total stored bytes and rejects writes that would exceed it.
- `BKT-R12` Bucket-level notification rules subscribe a target (Kafka, NATS, webhook, AMQP, MQTT) to selected object event types such as created, removed and tagging.
- `BKT-R13` Bucket metadata changes made through the S3 API (policy, versioning) are propagated to peer sites when site replication is enabled.

**Stories:**
- `BKT-UC01` [P1] Admin creates a bucket and stores objects in it (BKT-R01, BKT-R02, BKT-R04, BKT-R05)
  - Given a valid unused name, when CreateBucket is called, then the bucket is created and objects can be PUT into it
  - Given a name already used by another tenant, when CreateBucket is called, then it is rejected because the namespace is shared
- `BKT-UC02` [P1] Admin deletes an empty bucket (BKT-R03)
  - Given a bucket containing one object version, when DeleteBucket is called, then it fails with BucketNotEmpty
- `BKT-UC03` [P1] Admin enables versioning then suspends it under allowed conditions (BKT-R07, BKT-R08)
  - Given a plain bucket, when versioning is set to Suspended, then the change succeeds
  - Given object lock enabled on the bucket, when versioning is suspended, then InvalidBucketState is returned
- `BKT-UC04` [P2] Admin configures a lifecycle rule expiring old objects and noncurrent versions (BKT-R09, BKT-R10)
  - Given a lifecycle rule with expiration of 30 days, when objects age past 30 days, then they are expired by the ILM service
  - Given ExpiredObjectAllVersions set, when the rule fires, then every version of matching objects is removed
- `BKT-UC05` [P2] Admin attaches a bucket policy under size and schema constraints (BKT-R05, BKT-R06)
  - Given a policy of 25 KiB, when PutBucketPolicy is called, then it is rejected with PolicyTooLarge
  - Given a policy missing Version, when PutBucketPolicy is called, then it is rejected with PolicyInvalidVersion
- `BKT-UC06` [P3] Admin sets a bucket quota and a notification target (BKT-R11, BKT-R12)
  - Given quota of 1 GiB and 900 MiB stored, when a 200 MiB object is PUT, then it is rejected

## objects (OBJ) - Object read/write/delete, versioning semantics, multipart uploads, object lock and conditional requests.
- **Object**: bucket, name, etag, size, contentType, metadata, versionId, deleteMarker
- **ObjectVersion**: versionId, isLatest, deleteMarker, size, modTime, retention, legalHold
- **MultipartUpload**: id, bucket, object, initiatedAt, partsCount, checksumType
- **ObjectPart**: uploadId, partNumber, etag, size, checksum
- **ObjectRetention**: mode, retainUntilDate
- **LegalHold**: status
- States ObjectVersion: latest -> noncurrent ; latest -> deleted (delete marker) ; deleted -> purged
- States MultipartUpload: initiated -> completed | aborted
- `OBJ-R01` GET or HEAD on a missing object returns NoSuchKey with HTTP 404, on a missing versionId returns VersionNotFound, and on a missing bucket returns NoSuchBucket.
- `OBJ-R02` With versioning enabled, every PUT creates a new version and DELETE without versionId adds a delete marker that hides all prior versions until they are purged.
- `OBJ-R03` DELETE with an explicit versionId permanently removes that single version; once every version and delete marker is gone the object disappears from listings.
- `OBJ-R04` With versioning suspended, a new PUT overwrites the current version in place and is stored under the reserved versionId "null" while older versions are retained.
- `OBJ-R05` Multipart upload parts are numbered from 1 to 10000 and each part is at most 5 GiB except the last; CompleteMultipartUpload assembles parts in ascending part-number order.
- `OBJ-R06` The ETag of a multipart-completed object is derived from part checksums with a "-N" suffix and does not equal the MD5 of the whole object.
- `OBJ-R07` Multipart uploads support Create, UploadPart, UploadPartCopy, Complete, Abort and List operations; aborted uploads disappear from ListMultipartUploads but their parts may linger until lifecycle expiry.
- `OBJ-R08` Object retention mode Compliance forbids overwrite or delete by any principal, including the root user, until RetainUntilDate, and the mode and retention period can never be shortened.
- `OBJ-R09` Object retention mode Governance allows early delete or overwrite only when the request carries the governance-bypass header and the caller holds the BypassGovernanceRetention permission; without bypass the retention cannot be shortened.
- `OBJ-R10` Legal hold ON blocks overwrite and delete of that version regardless of retention until an authorized caller sets it OFF, and setting it requires the PutObjectLegalHold permission.
- `OBJ-R11` Setting object retention requires object lock to be enabled on the bucket and the PutObjectRetention permission; objects may inherit the bucket default retention and legal hold unless overridden.
- `OBJ-R12` Conditional headers If-Match, If-None-Match and If-Modified-Since on GET/HEAD and the PUT precondition variants reject the request with 412 PreconditionFailed when the ETag or timestamp does not match.
- `OBJ-R13` Presigned URLs embed the credential signature and expiry in the query string; requests outside the signed parameters or after expiry fail authentication.
- `OBJ-R14` Object metadata directives on copy: REPLACE resets user metadata and system headers, COPY preserves them, and the stored ETag differs from the source unless explicitly preserved.
- `OBJ-R15` GET supports HTTP Range requests returning 206 Partial Content for the requested byte range.

**Stories:**
- `OBJ-UC01` [P1] Client uploads and downloads an object (OBJ-R01, OBJ-R15)
  - Given an existing object, when GET with a Range header is sent, then only that byte range is returned with 206
  - Given a missing object, when GET is sent, then NoSuchKey with 404 is returned
- `OBJ-UC02` [P1] Client performs a multipart upload of a large file (OBJ-R05, OBJ-R06, OBJ-R07)
  - Given 3 parts uploaded under one uploadId, when CompleteMultipartUpload is called with ascending part numbers, then a single object is assembled
  - Given a part number greater than 10000, when UploadPart is called, then it is rejected
- `OBJ-UC03` [P1] Client deletes objects in a versioned bucket (OBJ-R02, OBJ-R03, OBJ-R04)
  - Given versioning enabled and an object with 2 versions, when DELETE without versionId is called, then a delete marker is added and GET returns 404
  - Given a specific versionId, when DELETE is called with it, then only that version is permanently removed
- `OBJ-UC04` [P1] Client stores an object under compliance retention (OBJ-R08, OBJ-R10, OBJ-R11)
  - Given an object in Compliance mode before RetainUntilDate, when DELETE is attempted by root, then it is rejected with ObjectLocked
  - Given legal hold ON, when DELETE is attempted after retention expiry, then it is still rejected
- `OBJ-UC05` [P2] Client overwrites a governance-locked object with bypass (OBJ-R09)
  - Given Governance retention not yet expired, when PUT carries the bypass header and caller has the permission, then the overwrite succeeds
  - Given the same request without the bypass permission, when the overwrite is attempted, then it is rejected with access denied
- `OBJ-UC06` [P2] Client uses presigned URLs and conditional GETs (OBJ-R12, OBJ-R13)
  - Given a presigned URL past its expiry, when GET is sent, then authentication fails
  - Given If-None-Match matching the current ETag, when GET is sent, then 412 is returned

## access-control (IAM) - Identity and access management - users, groups, policies, service accounts, STS credentials and request authorization.
- **User**: accessKey, secretKey, status, policyNames, memberOfGroups
- **Group**: name, members, policyNames
- **Policy**: name, document, isBuiltin
- **ServiceAccount**: name, parentUser, accessKey, secretKey, policyNames, expiresAt
- **STSCredential**: accessKey, secretKey, sessionToken, parentUser, policies, expiresAt
- **BucketPolicy**: bucket, document
- States User: enabled -> disabled
- States STSCredential: issued -> expired | revoked
- States ServiceAccount: active -> deleted
- `IAM-R01` Root credentials configured via environment bypass every policy check, so the owner principal is allowed all actions.
- `IAM-R02` Every non-root request must carry a valid AWS Signature V4, V2 or presigned signature; missing or invalid signatures are rejected before authorization runs.
- `IAM-R03` Authorization for an authenticated user evaluates the union of policies attached to the user and to every group it belongs to; a request is allowed when any evaluated policy allows the action and none denies it.
- `IAM-R04` Explicit Deny statements in any evaluated policy take precedence over Allow statements.
- `IAM-R05` Anonymous requests (no credentials) are evaluated only against bucket policies; IAM identity policies never apply, and actions other than ListBuckets require an Allow in a bucket policy.
- `IAM-R06` Bucket policies are stored per bucket (max 20 KiB, mandatory Version) and can grant or deny actions to specific principals including anonymous users.
- `IAM-R07` Service accounts are child credentials of a parent user that can never exceed the parent user's effective permissions.
- `IAM-R08` STS temporary credentials are issued with a session policy that is intersected with the role or parent user's policies, so the result is always a subset of the parent permissions.
- `IAM-R09` Managed policies can be created, attached and detached from users, groups, service accounts and roles; built-in policies cannot be deleted.
- `IAM-R10` A disabled user cannot authenticate; enabling restores access with the same credentials.
- `IAM-R11` The admin API accepts only signed requests from admin credentials and automatically rejects anonymous, presigned, JWT and session-token requests.
- `IAM-R12` Policy Condition blocks are evaluated against request context values such as source IP, secure-transport flag, time and object-lock attributes.
- `IAM-R13` Policy document size and structure are validated on write; malformed JSON/XML is rejected before storage.

**Stories:**
- `IAM-UC01` [P1] Admin creates a user and grants object access via policy (IAM-R01, IAM-R03, IAM-R09)
  - Given a user with an attached read-only policy, when the user GETs an allowed object, then the request succeeds
  - Given the same user tries a DELETE, when the request is authorized, then it is rejected with AccessDenied because no policy allows it
- `IAM-UC02` [P1] Anonymous client reads a public bucket via bucket policy (IAM-R05, IAM-R06)
  - Given a bucket policy allowing s3:GetObject to *, when an unauthenticated GET is sent, then it succeeds
  - Given no bucket policy grants the action, when an unauthenticated PUT is sent, then it is rejected
- `IAM-UC03` [P1] App uses a service account scoped to one bucket (IAM-R07)
  - Given a service account whose parent can access bucket A and B, when its policy only allows bucket A, then access to bucket B is denied
- `IAM-UC04` [P2] Admin issues short-lived STS credentials for a role (IAM-R08)
  - Given a session policy narrower than the role policy, when temporary credentials call an action outside the session policy, then it is denied
- `IAM-UC05` [P2] Admin disables a compromised user (IAM-R10)
  - Given a disabled user, when it sends a signed request, then authentication fails
- `IAM-UC06` [P2] Bucket policy explicit deny overrides user allow (IAM-R03, IAM-R04)
  - Given a bucket policy Deny on s3:DeleteObject for principal X, when user X deletes, then it is denied even though its IAM policy allows delete

## healing (HEAL) - Erasure-coded storage integrity - disk pools, quorum reads, checksum verification, automatic healing of lost or corrupt objects.
- **ErasureSet**: id, disks, parityBlocks, dataBlocks
- **Disk**: endpoint, state, format, capacity, usedSpace
- **ObjectShard**: bucket, object, versionId, partIndex, disk, checksum, size
- **HealTask**: id, bucket, object, status, startedAt, finishedAt
- **DiskFormat**: version, compatible
- States Disk: ok -> degraded -> failed -> offline
- States HealTask: queued -> running -> completed | failed
- States ObjectShard: written -> missing | corrupt -> healed
- `HEAL-R01` Objects are stored as data and parity shards spread across the disks of an erasure set; reads succeed when a quorum of shards is available and missing shards are reconstructed on the fly.
- `HEAL-R02` Every object version carries xl.meta metadata listing each part with its size and checksum, so integrity can be verified per part.
- `HEAL-R03` A checksum mismatch detected during read or scan marks the shard corrupt and triggers healing that rewrites it from surviving shards.
- `HEAL-R04` When a disk goes offline, its shards are treated as missing; objects remain readable until the number of available shards drops below the erasure quorum.
- `HEAL-R05` A disk whose format version is incompatible with the server cannot join the pool and is rejected with a format error instead of risking data corruption.
- `HEAL-R06` Healing runs automatically in the background and can also be triggered per bucket/object by an admin; heal status reports not started, running, stopped or finished.
- `HEAL-R07` A heal sequence is aborted when its results are not consumed for 24 hours, and its state is retained for 10 minutes after completion.
- `HEAL-R08` The background scanner walks buckets in randomized order and skips disks currently being healed, so no single set is always scanned first.
- `HEAL-R09` Disks are classified as online, offline, read-only or healing; read operations prefer online disks over disks being scanned or healed.
- `HEAL-R10` When all disks of an erasure set are unavailable, objects in that set return errors instead of partial data.

**Stories:**
- `HEAL-UC01` [P1] Object remains readable after one disk fails (HEAL-R01, HEAL-R04)
  - Given an object striped across 4 disks with parity, when one disk goes offline, then GET still succeeds by reconstructing the missing shard
  - Given enough disks offline that quorum is lost, when GET is attempted, then it fails with an erasure/read-quorum error
- `HEAL-UC02` [P1] Corrupt shard is detected and healed automatically (HEAL-R02, HEAL-R03, HEAL-R06)
  - Given a bit-flipped shard, when a read verifies checksums, then the object is flagged and the healer rewrites the shard from parity
- `HEAL-UC03` [P2] Admin inspects healing progress (HEAL-R06, HEAL-R07)
  - Given a running heal, when heal status is queried, then it reports running with per-object results
  - Given no status consumption for 24h, when the timeout hits, then the sequence is aborted
- `HEAL-UC04` [P2] Admin replaces a failed disk with a new one (HEAL-R05, HEAL-R09)
  - Given a new disk formatted with an incompatible version, when it joins the pool, then it is rejected
  - Given a healthy replacement disk, when it is added, then missing shards are rebuilt onto it

## Non-functional
- `NF01` Every object version stores xl.meta metadata per disk with per-part size and checksum so integrity is verifiable on every read and write.
- `NF02` Erasure-coded objects remain readable while a quorum of shards per erasure set is available; below quorum reads fail instead of returning partial data.
- `NF03` All mutating S3 requests require a valid AWS signature (V4 preferred, V2 and presigned accepted); admin endpoints accept only signed admin credentials.
- `NF04` Bucket-scoped config payloads are size-capped (policy 20 KiB, versioning 1 MiB) and validated before storage.
- `NF05` Healing runs continuously in the background with randomized bucket scan order and skips disks already being healed.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 7aac2a2 on master; coverage is partial (bucket config, objects, IAM, healing).
- `A02` Bucket/site replication is described only at the configuration and metadata-propagation level, not the replication engine.

## Constraints
- **team**: na: upstream open-source project (minio/minio); no product team behind this spec
- **deadline**: na: spec documents existing upstream behavior, no delivery deadline
- **budget_monthly**: na: self-hosted open-source software, no recurring budget
- **infra_allowed**: ['single Go binary', 'filesystem-backed disks', 'OCI/Docker container', 'erasure set spread across multiple hosts']
- **infra_forbidden**: ['kubernetes', 'kafka']

## Technical plan
- **language**: Go (single binary, go 1.24+)
- **api**: S3 REST API over HTTP/HTTPS plus gRPC admin API
- **storage**: erasure-coded objects striped across filesystem disks with per-disk xl.meta metadata
- **authn**: AWS Signature V4/V2 and presigned URLs; admin API accepts only signed admin credentials
- **authz**: IAM policies (user, group, bucket, service account, STS) evaluated per request
- **persistence**: filesystem volumes only; no external database or broker
- **deployment**: single binary or OCI container; scale-out via erasure sets across hosts
- `D01` Store per-disk xl.meta metadata next to each object part
  - because: enables checksum verification and quorum reads on every disk without a central catalog (NF01, NF02)
  - rejected: central metadata database
  - accepted_loss: metadata writes multiply by disk count and complicate upgrades
  - revisit_when: metadata overhead becomes measurable at small-object scale
- `D02` Authorize every request by evaluating IAM policy documents with explicit Deny precedence
  - because: S3-compatible clients expect policy semantics; union of user and group policies covers all principals (IAM-R03)
  - rejected: role-only access model without policies
  - accepted_loss: policy evaluation cost on each request
  - revisit_when: per-request policy evaluation latency becomes unacceptable
- `D03` Use quorum-based erasure coding instead of full replication for multi-disk setups
  - because: survives disk loss with less storage overhead and fails reads cleanly below quorum (NF02)
  - rejected: full replication of every object
  - accepted_loss: shard management and rebuild complexity
  - revisit_when: workloads require cross-site durability beyond erasure sets
- `D04` Run healing as an in-process background scanner over buckets
  - because: self-healing must work without external schedulers and skips disks already healing (HEAL rules, NF05)
  - rejected: external job queue or cron dependency
  - accepted_loss: heal work shares daemon CPU and IO
  - revisit_when: cluster sizes need dedicated heal workers

## Data model
- **User**: accessKey, secretKey, status, policyNames, memberOfGroups
  - memberOfGroups -> Group (many-to-many)
  - policyNames -> Policy (many-to-many)
- **Group**: name, members, policyNames
  - members -> User (many-to-many)
  - policyNames -> Policy (many-to-many)
- **Policy**: name, document, isBuiltin
- **ServiceAccount**: name, parentUser, accessKey, secretKey, policyNames, expiresAt
  - parentUser -> User (many-to-one)
  - policyNames -> Policy (many-to-many)
- **STSCredential**: accessKey, secretKey, sessionToken, parentUser, policies, expiresAt
  - parentUser -> User (many-to-one)
- **BucketPolicy**: bucket, document
  - bucket -> Bucket (many-to-one)
- **Bucket**: name, region, createdAt, versioning, objectLock, quota
- **BucketVersioning**: bucket, status, prefixRules
  - bucket -> Bucket (one-to-one)
- **LifecycleRule**: id, prefix, enabled, expiration, noncurrentVersionExpiration, transitions, deleteMarkerExpiration
  - bucket -> Bucket (many-to-one)
- **ReplicationRule**: id, prefix, destination, status, existingObjectReplication
  - bucket -> Bucket (many-to-one)
- **BucketNotification**: bucket, targetType, targetEndpoint, events
  - bucket -> Bucket (many-to-one)
- **ErasureSet**: id, disks, parityBlocks, dataBlocks
  - disks -> Disk (many-to-many)
- **Disk**: endpoint, state, format, capacity, usedSpace
  - disks -> ErasureSet (many-to-many)
- **ObjectShard**: bucket, object, versionId, partIndex, disk, checksum, size
  - disk -> Disk (many-to-one)
  - bucket+object+versionId -> ObjectVersion (many-to-one)
- **HealTask**: id, bucket, object, status, startedAt, finishedAt
  - bucket+object -> Object (many-to-one)
- **DiskFormat**: version, compatible
- **Object**: bucket, name, etag, size, contentType, metadata, versionId, deleteMarker
  - bucket -> Bucket (many-to-one)
  - name -> ObjectVersion (one-to-many)
- **ObjectVersion**: versionId, isLatest, deleteMarker, size, modTime, retention, legalHold
  - versionId -> ObjectRetention (one-to-one)
  - versionId -> LegalHold (one-to-one)
- **MultipartUpload**: id, bucket, object, initiatedAt, partsCount, checksumType
  - bucket -> Bucket (many-to-one)
  - bucket+object -> Object (many-to-one)
- **ObjectPart**: uploadId, partNumber, etag, size, checksum
  - uploadId -> MultipartUpload (many-to-one)
- **ObjectRetention**: mode, retainUntilDate
  - versionId -> ObjectVersion (one-to-one)
- **LegalHold**: status

## Contracts
- Contract `s3_data_plane` [http] objects -> S3 client (OBJ-R01, OBJ-R02, OBJ-R05, OBJ-R08)
  - idempotency: object PUT/DELETE converge per key and version; multipart complete is keyed by uploadId
- Contract `bucket_admin_api` [http] buckets -> S3 client -> mc CLI (BKT-R01, BKT-R04, BKT-R07, BKT-R09)
  - idempotency: bucket config PUTs are declarative documents validated before storage
- Contract `authorization_pipeline` [http] access-control -> objects -> buckets (IAM-R02, IAM-R03, IAM-R04, IAM-R05)
  - idempotency: policy evaluation is pure; identical requests yield identical allow/deny
- Contract `background_healing` [job] healing -> objects (HEAL-R01, HEAL-R04, HEAL-R06)
  - idempotency: heal rewrites shards to canonical checksums, safe to rerun on the next scan
  - on_failure: failed heal tasks are recorded on HealTask and retried by later scan cycles

---
Gate status: OK
