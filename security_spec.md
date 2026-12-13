# EmberPlate RMS — Firestore Security Specification

## 1. Data Invariants
1. Unauthenticated callers cannot read or write any operational or PII collection.
2. User profile documents (`/users/{userId}`) contain PII (`email`) and are readable only by the owning user or an admin; non-admins cannot self-assign or escalate `role` or `active`.
3. Every single-document path ID must satisfy `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
4. Order line items (`/orders/{orderId}/items/{itemId}`) require the parent `/orders/{orderId}` document to exist via `exists(...)` (or `existsAfter(...)` on batched creation).
5. Payments (`/payments/{paymentId}`) must reference an existing `/orders/{orderId}`, record `cashierUid == request.auth.uid`, and cannot be modified or deleted by non-admins once written.
6. Orders in terminal states (`PAID`, `VOIDED`) cannot be mutated by non-admin staff.
7. Audit logs (`/auditLogs/{logId}`) are append-only (`allow update, delete: if false`) and must record `actorUid == request.auth.uid`.
8. All `createdAt` and `updatedAt` timestamps must match `request.time`.

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated read on `/orders/ord-1040` -> DENIED.
2. Self-elevation on `/users/{uid}` setting `role: 'OWNER'` by non-admin -> DENIED.
3. Shadow field injection `{ name: 'Karahi', shadowFlag: true }` on `/menuItems/menu-1` -> DENIED via `hasOnly`.
4. Oversized document ID (`1500` chars) on `/tables/{tableId}` -> DENIED via `isValidId`.
5. Spoofed `createdByUid` on `/orders/{orderId}` (`createdByUid != request.auth.uid`) -> DENIED.
6. Spoofed timestamp (`createdAt: '2020-01-01'`) on `/orders/{orderId}` -> DENIED via `request.time`.
7. Mutating a `PAID` order as a Waiter -> DENIED via terminal state lock.
8. Orphaned `/orders/nonexistent/items/item-1` write -> DENIED via parent `exists`.
9. Deleting an audit log entry `/auditLogs/log-1` -> DENIED (`allow delete: if false`).
10. Unverified email trying to invoke admin override -> DENIED via `email_verified == true`.
11. Reading another staff member's `/users/{otherUid}` document as a Cashier -> DENIED.
12. Creating a negative payment (`amountRs: -500`) -> DENIED via numeric bounds check.
