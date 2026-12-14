# Firestore Security Specification (Phase 0)

## Data Invariants
1. **Owner & Verified Identity**: Only email-verified authenticated users (`request.auth != null && request.auth.token.email_verified == true`) can create or mutate documents, and `uid` inside the payload must strictly match `request.auth.uid` and the path `{uid}`.
2. **PII Isolation**: Email addresses are isolated in `/students/{uid}/private/info` and cannot be stored on `/students/{uid}` or `/certificates/{certId}`.
3. **Parent Integrity (Master Gate)**: Subcollection documents under `/students/{uid}/attempts/{attemptId}`, `/students/{uid}/activity/{activityId}`, and `/students/{uid}/private/{docId}` cannot be created unless `/students/{uid}` exists.
4. **Immutable Certificates**: Once issued at `/certificates/{certId}`, students cannot alter `studentName`, `class10Completed`, or `issuedAt`. Public verification uses single-document `get` by exact ID, while `list` queries are strictly locked to owner or admin.
5. **Server Timestamps & Bounded Payloads**: Every `createdAt`, `updatedAt`, `issuedAt`, and `grantedAt` must equal `request.time`; all strings have regex and `.size()` caps; `wrongTopics` is bounded to `<= 15` items.

## Dirty Dozen Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Write**: Creating `/students/u1` without `request.auth`.
2. **Unverified Email Write**: Creating `/students/u1` with `email_verified: false`.
3. **UID Spoofing**: Authenticated as `u1`, writing `/students/u2` or setting `uid: "u2"` inside `/students/u1`.
4. **Ghost Field / Shadow Update**: Adding `isAdmin: true` or `role: "admin"` on `/students/u1`.
5. **PII Leak Attempt**: Writing `email: "a@b.com"` onto `/students/u1` (allowed only in `/students/{uid}/private/info`).
6. **Class Out-of-Bounds**: Setting `studentClass: 12` (outside 6..10) on `/students/u1`.
7. **ID Poisoning**: Creating `/students/..%2Fadmin` or a 500-char ID failing `isValidId()`.
8. **Orphaned Attempt**: Creating `/students/u1/attempts/a1` when `/students/u1` does not exist.
9. **Client Timestamp Forgery**: Setting `createdAt: "2020-01-01T00:00:00Z"` instead of server `request.time`.
10. **Unbounded Array Attack**: Submitting `wrongTopics` with 50 items or non-string first element.
11. **Certificate Tampering**: Non-admin attempting `update` or `delete` on `/certificates/PI-2026-ABCDEF`.
12. **Blanket List Scraping**: Non-admin running `list` on `/students` or `/certificates` without matching `resource.data.uid == request.auth.uid`.
