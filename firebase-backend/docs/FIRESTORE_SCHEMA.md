# Firestore Database Schema – Week 1 Foundation

This document defines the initial Cloud Firestore schema for the Dating Application (`dating-platform`).
All collections enforce deny-by-default security rules in [firestore.rules](../firestore.rules). No fake production records or dummy business data are seeded.

---

## 1. `users`
- **Purpose:** Stores core user account metadata, profile fields, and server-managed status flags.
- **Document ID:** `uid` (matches Firebase Auth `user.uid`).
- **Important Fields:**
  - `uid`: `string` — Firebase Auth UID (immutable).
  - `email`: `string` — Account email (private).
  - `phoneNumber`: `string | null` — Verified phone number (private).
  - `displayName`: `string` — Public first/display name.
  - `bio`: `string` — Profile bio text.
  - `dateOfBirth`: `Timestamp` — Used for age calculation (private).
  - `gender`: `string` — User gender identity.
  - `photos`: `Array<{ id: string; url: string; storagePath: string; order: number }>` — Profile photo references.
  - `location`: `{ geohash: string; city: string; country: string; lat?: number; lng?: number }` — Coarse/discovery location.
  - `isVerified`: `boolean` — Server-managed identity verification flag.
  - `subscriptionStatus`: `'free' | 'plus' | 'gold'` — Server-managed entitlement state.
  - `accountStatus`: `'active' | 'paused' | 'suspended' | 'deleted'` — Server-managed account state.
  - `onboardingCompleted`: `boolean` — Profile setup completion flag.
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`
- **Relationships:**
  - 1:1 with `userPreferences/{uid}`.
  - 1:N with `swipes`, `verifications`, `subscriptions`, `notifications`, `blocks`, `reports`.
  - M:N via `matches` (`participantIds`).
- **Access Permissions:**
  - Read: Owner (`uid == request.auth.uid`) or active admin (`isActiveAdmin()`).
  - Create: Owner only; cannot inject `role`, `isAdmin`, `adminRole`, `isVerified`, or `subscriptionStatus`.
  - Update: Owner only; cannot mutate server-managed fields (`uid`, `role`, `isAdmin`, `adminRole`, `isVerified`, `subscriptionStatus`, `accountStatus`, `createdAt`).
  - Delete: Denied to clients (handled via server-side deletion workflow).

---

## 2. `userPreferences`
- **Purpose:** Stores discovery filters and notification preferences separated from public/core profile data.
- **Document ID:** `userId` (matches Firebase Auth `uid`).
- **Important Fields:**
  - `userId`: `string` — Owner UID.
  - `interestedIn`: `string[]` — Preferred gender identities.
  - `minAge`: `number` — Minimum preferred age (default `18`).
  - `maxAge`: `number` — Maximum preferred age.
  - `maxDistanceKm`: `number` — Discovery radius in kilometers.
  - `showMeInDiscovery`: `boolean` — Visibility toggle.
  - `pushNotificationsEnabled`: `boolean`
  - `emailNotificationsEnabled`: `boolean`
  - `updatedAt`: `Timestamp`
- **Relationships:**
  - 1:1 with `users/{userId}`.
- **Access Permissions:**
  - Read: Owner or active admin.
  - Create / Update: Owner only (`request.resource.data.userId == request.auth.uid`).
  - Delete: Denied to clients.

---

## 3. `swipes`
- **Purpose:** Records individual swipe actions (`like`, `pass`, `super_like`) to prevent duplicate impressions and trigger mutual match detection.
- **Document ID:** Deterministic `{swiperId}_{targetUserId}` or auto-generated ID.
- **Important Fields:**
  - `swipeId`: `string`
  - `swiperId`: `string` — UID of the user who swiped.
  - `targetUserId`: `string` — UID of the target user.
  - `action`: `'like' | 'pass' | 'super_like'`
  - `createdAt`: `Timestamp`
- **Relationships:**
  - References `users/{swiperId}` and `users/{targetUserId}`.
  - Triggers creation of a `matches` document on mutual like (Cloud Functions).
- **Access Permissions:**
  - Read: `swiperId == request.auth.uid` or active admin.
  - Write: Denied to clients in Week 1 (enforced server-side via Cloud Functions in future weeks).

---

## 4. `matches`
- **Purpose:** Represents a mutual match between two users and tracks conversation state.
- **Document ID:** Deterministic sorted pair `{uidA}_{uidB}` or auto-generated ID.
- **Important Fields:**
  - `matchId`: `string`
  - `participantIds`: `string[]` — Array of the two matched user UIDs.
  - `status`: `'active' | 'unmatched' | 'blocked'`
  - `initiatedBy`: `string` — UID of the user whose swipe completed the match.
  - `lastMessageText`: `string | null`
  - `lastMessageAt`: `Timestamp | null`
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`
- **Relationships:**
  - References two `users` documents via `participantIds`.
  - 1:N with `messages` (`matchId`).
- **Access Permissions:**
  - Read: Participants (`request.auth.uid in resource.data.participantIds`) or active admin.
  - Write: Denied to clients in Week 1 (managed via Cloud Functions).

---

## 5. `messages`
- **Purpose:** Stores chat messages belonging to an active match.
- **Document ID:** Auto-generated `messageId`.
- **Important Fields:**
  - `messageId`: `string`
  - `matchId`: `string` — Parent match ID.
  - `participantIds`: `string[]` — Denormalized `[uidA, uidB]` for security rule checks.
  - `senderId`: `string` — UID of sender.
  - `type`: `'text' | 'image' | 'icebreaker'`
  - `body`: `string` — Message content.
  - `mediaUrl`: `string | null`
  - `readBy`: `string[]` — UIDs who have read the message.
  - `createdAt`: `Timestamp`
- **Relationships:**
  - Belongs to `matches/{matchId}` and `users/{senderId}`.
- **Access Permissions:**
  - Read: Participants (`request.auth.uid in resource.data.participantIds`) or active admin.
  - Write: Denied to clients in Week 1 (chat messaging implemented in future weeks).

---

## 6. `reports`
- **Purpose:** Tracks user safety, abuse, spam, or inappropriate content reports for moderation review.
- **Document ID:** Auto-generated `reportId`.
- **Important Fields:**
  - `reportId`: `string`
  - `reporterId`: `string` — UID of reporting user.
  - `reportedUserId`: `string` — UID of reported user.
  - `reason`: `'harassment' | 'fake_profile' | 'inappropriate_content' | 'spam' | 'other'`
  - `details`: `string`
  - `evidencePaths`: `string[]` — Private Storage paths.
  - `status`: `'pending' | 'under_review' | 'resolved' | 'dismissed'`
  - `reviewedBy`: `string | null` — Admin UID.
  - `resolutionNote`: `string | null`
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`
- **Relationships:**
  - References `users/{reporterId}`, `users/{reportedUserId}`, and optionally `adminUsers/{reviewedBy}`.
- **Access Permissions:**
  - Read: Reporter (`reporterId == request.auth.uid`) or active admin.
  - Write: Denied to clients in Week 1.

---

## 7. `blocks`
- **Purpose:** Records user-to-user blocks to suppress discovery, matching, and messaging.
- **Document ID:** Deterministic `{blockerId}_{blockedUserId}`.
- **Important Fields:**
  - `blockId`: `string`
  - `blockerId`: `string` — UID of the user initiating the block.
  - `blockedUserId`: `string` — UID of the blocked user.
  - `reason`: `string | null`
  - `createdAt`: `Timestamp`
- **Relationships:**
  - References `users/{blockerId}` and `users/{blockedUserId}`.
- **Access Permissions:**
  - Read: Blocker (`blockerId == request.auth.uid`) or active admin.
  - Write: Denied to clients in Week 1.

---

## 8. `verifications`
- **Purpose:** Stores identity/selfie verification submissions and moderation outcomes.
- **Document ID:** Auto-generated `verificationId`.
- **Important Fields:**
  - `verificationId`: `string`
  - `userId`: `string` — Applicant UID.
  - `type`: `'selfie_pose' | 'government_id'`
  - `storagePath`: `string` — Private Firebase Storage path under `/verifications/{userId}/`.
  - `status`: `'pending' | 'approved' | 'rejected'`
  - `reviewedBy`: `string | null` — Admin UID.
  - `rejectionReason`: `string | null`
  - `submittedAt`: `Timestamp`
  - `reviewedAt`: `Timestamp | null`
- **Relationships:**
  - References `users/{userId}` and `adminUsers/{reviewedBy}`.
- **Access Permissions:**
  - Read: Owner (`userId == request.auth.uid`) or active admin.
  - Write: Denied to clients (verification submission/review handled via Cloud Functions & Admin SDK).

---

## 9. `subscriptions`
- **Purpose:** Stores user subscription entitlements, store receipts, and billing periods.
- **Document ID:** Auto-generated `subscriptionId` or provider transaction ID.
- **Important Fields:**
  - `subscriptionId`: `string`
  - `userId`: `string` — Subscriber UID.
  - `planId`: `'plus_monthly' | 'plus_yearly' | 'gold_monthly' | 'gold_yearly'`
  - `provider`: `'apple_iap' | 'google_play' | 'stripe'`
  - `status`: `'active' | 'canceled' | 'expired' | 'past_due'`
  - `currentPeriodStart`: `Timestamp`
  - `currentPeriodEnd`: `Timestamp`
  - `autoRenew`: `boolean`
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`
- **Relationships:**
  - References `users/{userId}`.
- **Access Permissions:**
  - Read: Owner (`userId == request.auth.uid`) or active admin.
  - Write: Strictly denied to clients (server-only via verified payment webhooks / Cloud Functions).

---

## 10. `notifications`
- **Purpose:** Stores in-app and push notification records for users.
- **Document ID:** Auto-generated `notificationId`.
- **Important Fields:**
  - `notificationId`: `string`
  - `userId`: `string` — Recipient UID.
  - `type`: `'new_match' | 'new_message' | 'verification_update' | 'system'`
  - `title`: `string`
  - `body`: `string`
  - `data`: `Record<string, string>` — Deep-link metadata.
  - `isRead`: `boolean`
  - `readAt`: `Timestamp | null`
  - `createdAt`: `Timestamp`
- **Relationships:**
  - References `users/{userId}`.
- **Access Permissions:**
  - Read: Owner (`userId == request.auth.uid`) or active admin.
  - Update: Owner may update only `isRead` and `readAt`.
  - Create / Delete: Denied to clients.

---

## 11. `adminUsers`
- **Purpose:** Authoritative allowlist of administrative accounts and their RBAC role assignments.
- **Document ID:** `adminId` (matches Firebase Auth `uid`).
- **Important Fields:**
  - `uid`: `string` — Firebase Auth UID.
  - `email`: `string`
  - `displayName`: `string`
  - `role`: `'super_admin' | 'moderator' | 'support' | 'analyst'`
  - `permissions`: `string[]`
  - `isActive`: `boolean`
  - `lastLoginAt`: `Timestamp | null`
  - `createdAt`: `Timestamp`
  - `updatedAt`: `Timestamp`
- **Relationships:**
  - Referenced by `isActiveAdmin()` in Security Rules, and by `adminLogs`, `reports`, `verifications`.
- **Access Permissions:**
  - Read: Only if `request.auth.token.admin == true && request.auth.uid == adminId`, or by another `isActiveAdmin()`.
  - Write: Strictly denied to all clients (provisioned only via Admin SDK / privileged Cloud Functions).

---

## 12. `adminLogs`
- **Purpose:** Immutable audit log of administrative actions (suspensions, verification decisions, role updates, settings changes).
- **Document ID:** Auto-generated `logId`.
- **Important Fields:**
  - `logId`: `string`
  - `adminId`: `string` — Acting admin UID.
  - `action`: `string` — Action identifier (e.g., `verification.approved`, `user.suspended`).
  - `targetCollection`: `string`
  - `targetId`: `string`
  - `metadata`: `Record<string, unknown>`
  - `createdAt`: `Timestamp`
- **Relationships:**
  - References `adminUsers/{adminId}`.
- **Access Permissions:**
  - Read: Active admin only.
  - Write: Strictly denied to clients (append-only via Cloud Functions).

---

## 13. `appSettings`
- **Purpose:** Stores global application configuration, feature flags, and non-sensitive client settings.
- **Document ID:** Named config document (e.g., `public`, `moderation`, `subscriptions`).
- **Important Fields:**
  - `settingId`: `string`
  - `maintenanceMode`: `boolean`
  - `minSupportedAppVersion`: `{ ios: string; android: string }`
  - `featureFlags`: `Record<string, boolean>`
  - `updatedBy`: `string | null` — Admin UID.
  - `updatedAt`: `Timestamp`
- **Relationships:**
  - `updatedBy` references `adminUsers/{uid}`.
- **Access Permissions:**
  - `appSettings/public`: Read allowed for authenticated users; write denied to clients.
  - All other `appSettings/{settingId}` documents: Read allowed for active admins only; write denied to clients.
