# Production Deployment & Release Guide (Week 12)

## Pre-Deployment Checklist
1. Install **JDK 21+** and run Firebase Emulator rules tests:
   ```bash
   cd dating-platform/firebase-backend
   npx firebase emulators:exec --project demo-eternal-week1 --only firestore,storage "npm --prefix functions test"
   ```
2. Populate live `.env` values (uncomment Section 2 Live API, comment Section 1 Local Emulator) in:
   - `dating-platform/mobile-app/.env`
   - `dating-platform/admin-dashboard/.env`
   - `dating-platform/firebase-backend/.env` and `.firebaserc`
3. Configure Firebase Secrets for Cloud Functions:
   - `ENFORCE_APP_CHECK=true`
   - `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`, `PLAY_RTDN_VERIFICATION_TOKEN`
   - `APPLE_IAP_ISSUER_ID`, `APPLE_IAP_KEY_ID`, `APPLE_IAP_PRIVATE_KEY`

---

## Build & Deploy Steps (After User Approval)
1. **Build Admin Dashboard:**
   ```bash
   cd dating-platform/admin-dashboard
   npm run typecheck && npm run build && npm test
   ```
2. **Deploy Firebase Rules, Indexes, Functions & Admin Hosting:**
   ```bash
   cd dating-platform/firebase-backend
   npx firebase deploy --only firestore:rules,firestore:indexes,storage,functions,hosting
   ```
3. **Mobile EAS Production Builds (Android AAB & iOS IPA):**
   ```bash
   cd dating-platform/mobile-app
   npx eas build --platform android --profile production
   npx eas build --platform ios --profile production
   ```
