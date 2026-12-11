# Security Specification (`security_spec.md`)

## 1. Data Invariants

1. **Workspace Isolation & Ownership**:
   - Every user workspace lives at `/users/{userId}` with all domain subcollections nested under `/users/{userId}/{collection}/{docId}`.
   - `userId` and every document's `ownerId` MUST strictly equal `request.auth.uid`, and writes require `request.auth.token.email_verified == true`.
   - No user may read, list, create, update, or delete any document under another user's `{userId}` namespace.
2. **Relational & Parent Integrity**:
   - Every subcollection create requires the parent `/users/{userId}` document to exist (`existsAfter(...)` so atomic initial batch migrations succeed).
3. **Immutable Identifiers & Server Timestamps**:
   - Document IDs (`id`) and `ownerId` must match `^[a-zA-Z0-9_\\-]+$` (max 128 chars) and are immutable after creation.
   - `createdAt` must equal `request.time` on create and stay unchanged on update; `updatedAt` (or `syncedAt` for `ArchivedDocument` whose `updatedAt` holds display date string `'18 Jun 2026'`) must equal `request.time` on every write.
4. **Strict Keys & Bounded Sizes**:
   - Every entity validator enforces `keys().hasAll(required)` and `keys().hasOnly(allowed)` plus `.size()` bounds on every string, map, and array.
   - All updates enforce `affectedKeys().hasOnly(mutableFields)` so unknown/ghost fields and immutable identity/timestamp fields are rejected.
5. **Query Enforcement**:
   - Every `allow list` block explicitly evaluates `request.auth.uid == userId && resource.data.ownerId == request.auth.uid` so queries cannot bypass ownership enforcement.

## 2. Dirty Dozen Adversarial Payloads

| # | Attack Vector | Target Collection | Expected Outcome |
|---|---------------|-------------------|------------------|
| 1 | Unauthenticated read/list | `/users/u1/schools` | `PERMISSION_DENIED` |
| 2 | Cross-tenant read/write (`uid=u2` accessing `u1`) | `/users/u1/members/m-1` | `PERMISSION_DENIED` |
| 3 | Unverified email write (`email_verified: false`) | `/users/u1` | `PERMISSION_DENIED` |
| 4 | Owner spoofing on create (`ownerId: "u2"` while `uid="u1"`) | `/users/u1/schools/sch-1` | `PERMISSION_DENIED` |
| 5 | Document ID mismatch (`id: "wrong"` inside `/schools/sch-1`) | `/users/u1/schools/sch-1` | `PERMISSION_DENIED` |
| 6 | ID poisoning (>128 chars or invalid chars `../foo`) | `/users/u1/schools/...` | `PERMISSION_DENIED` |
| 7 | Ghost/shadow field injection (`isAdmin: true`) on create | `/users/u1` | `PERMISSION_DENIED` |
| 8 | Ghost/shadow field injection on update | `/users/u1/members/m-1` | `PERMISSION_DENIED` |
| 9 | Immutable `ownerId` / `createdAt` tampering on update | `/users/u1/schools/sch-1` | `PERMISSION_DENIED` |
| 10 | Forged client timestamp (`createdAt != request.time`) | `/users/u1/periods/2026-2027` | `PERMISSION_DENIED` |
| 11 | String resource exhaustion (e.g., `name` > 200 chars) | `/users/u1/members/m-1` | `PERMISSION_DENIED` |
| 12 | Blanket list query without `ownerId == uid` filter | `/users/u1/sessions` | `PERMISSION_DENIED` |
