# Google Play & Apple App Store Subscription Setup (Week 11)

## Subscription Product IDs
Configure these exact subscription IDs in both Google Play Console and App Store Connect:
- `plus_monthly`
- `plus_yearly`
- `gold_monthly`
- `gold_yearly`

---

## 1. Google Play Console Setup (Android)
1. Enable **Google Play Android Developer API** in Google Cloud Console linked to your Play Console account.
2. Create a Service Account with **View financial data, orders, and cancellation survey responses** + **Manage orders and subscriptions** permissions in Play Console -> Users and permissions.
3. Set the Cloud Functions secrets/env:
   - `ANDROID_PACKAGE_NAME=com.eternal.dating`
   - `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` (full service account JSON stored in Firebase Secret Manager, never in client code).
   - `PLAY_RTDN_VERIFICATION_TOKEN` (shared verification token for Pub/Sub push webhook).
4. Configure Real-Time Developer Notifications (RTDN) Pub/Sub topic to push to `https://<region>-<project>.cloudfunctions.net/googlePlayRtdnWebhook`.

---

## 2. App Store Connect Setup (iOS)
1. Create an In-App Purchase Subscription Group (`Eternal Premium`) and add the 4 product IDs.
2. Generate an **In-App Purchase API Key** (`.p8`) in App Store Connect -> Users and Access -> Integrations -> In-App Purchase.
3. Configure Cloud Functions secrets/env:
   - `IOS_BUNDLE_ID=com.eternal.dating`
   - `APPLE_IAP_ISSUER_ID`
   - `APPLE_IAP_KEY_ID`
   - `APPLE_IAP_PRIVATE_KEY` (stored in Firebase Secret Manager).
4. Configure App Store Server Notifications v2 URL to `https://<region>-<project>.cloudfunctions.net/appleServerNotificationWebhook` (Sandbox + Production).
