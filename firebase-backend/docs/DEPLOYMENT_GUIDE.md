# Production Deployment & Release Guide

## Option A: 100% Free Deployment (No Credit Card Required)
Use **Render Free Web Service** (Backend) + **MongoDB Atlas M0 Free** + **Firebase Spark Plan (Free)** (Auth, Firestore, Storage, Hosting):

1. **Firebase Spark Project (Free, No Card):**
   - Create a project in Firebase Console → Enable **Authentication** (Email/Password + Phone; add Firebase Test Phone Numbers for free OTP testing without Blaze) and **Cloud Firestore**. *(Firebase Storage is optional: when using Render Free backend, photos & selfie media automatically store/serve via Render `/uploadMedia` & `/media` backed by MongoDB Atlas Free!)*
   - Register a Web App to get your 6 `firebaseConfig` values.
   - Generate a Service Account JSON key (**Project Settings → Service Accounts → Generate new private key**).
2. **Backend on Render Free (`render.yaml`):**
   - Connect your GitHub repo (`eternal-project`) on [render.com](https://render.com) → New Web Service (`rootDir: firebase-backend/functions`, Build: `npm install && npm run build`, Start: `npm start`).
   - Set environment variables: `APP_ENVIRONMENT=production`, `MONGODB_ENV=live`, `MONGODB_LIVE_DB=eternaldb`, `MONGODB_LIVE_URI`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `FIREBASE_STORAGE_BUCKET`.
   - Verify health at `https://<your-service>.onrender.com/healthCheck`.
3. **Seed Live Admin User & Deploy Firestore Rules:**
   ```bash
   cd dating-platform/firebase-backend
   $env:GOOGLE_APPLICATION_CREDENTIALS="D:\path\to\serviceAccountKey.json"
   node scripts/seed-live-admin.cjs --email admin@eternal.app --password YourStrongPassword123! --role super_admin
   npx firebase deploy --only firestore:rules,firestore:indexes
   ```
4. **Update `.env` in `mobile-app` and `admin-dashboard`:**
   - Set `EXPO_PUBLIC_USE_FIREBASE_EMULATOR=false` and `EXPO_PUBLIC_API_BASE_URL=https://<your-service>.onrender.com`.
   - Set `VITE_USE_FIREBASE_EMULATOR=false` and `VITE_API_BASE_URL=https://<your-service>.onrender.com`.
5. **Deploy Admin Dashboard Free (Render Static Site / Vercel / Firebase Hosting) & Build Android APK:**
   ```bash
   cd dating-platform/admin-dashboard && npm run build
   cd ../mobile-app && npx eas build --platform android --profile preview
   ```

---

## Option B: Firebase Blaze Plan (Cloud Functions) & Pre-Deployment Checklist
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
