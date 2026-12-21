# Offline PWA & Synchronization Specification

## 1. Goal
Allow approved field workflows to continue during unreliable connectivity without losing work, duplicating mutations, or leaking cached data between users/tenants.

## 2. Client architecture
- Installable PWA with explicit offline capability indicators.
- IndexedDB for structured offline records and outbox.
- Cache only application shell/static assets and explicitly approved data.
- Namespace local records by authenticated user and tenant context.
- Clear or cryptographically isolate sensitive local data on logout/account switch according to the approved device policy.

## 3. Outbox operation
Each queued operation includes:
- `operationId` UUID generated once and retained across retries.
- tenant/user context identifiers for local partitioning (server still validates authority).
- entity type and entity ID.
- operation type and validated payload.
- base version/ETag where concurrency applies.
- creation time and retry metadata.
- dependency references for operations created offline in sequence.

## 4. Server processing
- Authenticate and authorize each operation at sync time.
- Validate payload against the same domain rules as online APIs.
- Enforce idempotency using a durable server-side ledger.
- Process atomic operations transactionally.
- Return per-operation status: accepted, duplicate/already applied, conflict, rejected, retryable failure.
- Never trust local tenant ID or local role claims.

## 5. Conflict policy
No universal last-write-wins policy.
- Independent additive records: merge only where semantics permit.
- Concurrent edits to the same important field: return conflict with base/server/client versions.
- Relationships and ownership changes: require explicit conflict resolution.
- Deletes/archives: do not silently override newer updates.
- User sees what changed, what is pending, and what needs a decision.

## 6. Dependency handling
If an offline-created site is referenced by an offline-created asset, the client preserves dependency ordering or temporary IDs and resolves server IDs safely. Failed parent creation blocks dependent operations with an actionable explanation.

## 7. User experience states
- Online / Offline.
- Pending changes count.
- Syncing.
- Synced.
- Conflict requiring action.
- Failed and retryable.
- Authentication expired; local work retained but cannot sync until re-authenticated.

## 8. Safety
- Do not cache secrets or device admin passwords.
- Prevent one user on a shared workstation from viewing another user's offline data.
- Do not report sync success until server acknowledgement is received.
- Provide export/recovery path for unsynced work where feasible.
- Test browser storage quota and eviction behavior.

## 9. Required tests
Offline create/edit, reload persistence, duplicate retry, interrupted sync, expired session, account switch, tenant switch, conflict, dependency failure, partial batch failure, and concurrent online/offline edits.
