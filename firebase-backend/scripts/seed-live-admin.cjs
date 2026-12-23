/**
 * Live Firebase Spark/Free helper to provision an Admin Dashboard user
 * (Super Admin, Moderator, Support, or Analyst) in production Firebase.
 *
 * Requires either:
 *   - FIREBASE_SERVICE_ACCOUNT_JSON env var, OR
 *   - GOOGLE_APPLICATION_CREDENTIALS pointing to your downloaded Firebase serviceAccountKey.json
 *
 * Usage:
 *   $env:GOOGLE_APPLICATION_CREDENTIALS="D:\path\to\serviceAccountKey.json"
 *   node scripts/seed-live-admin.cjs --email admin@yourdomain.com --password StrongPass123! --role super_admin --name "Super Admin"
 */

const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

const functionsRequire = createRequire(
  path.join(__dirname, '../functions/package.json')
);
const { cert, initializeApp } = functionsRequire('firebase-admin/app');
const { getAuth } = functionsRequire('firebase-admin/auth');
const { FieldValue, getFirestore } = functionsRequire('firebase-admin/firestore');

const VALID_ROLES = ['super_admin', 'moderator', 'support', 'analyst'];

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : 'true';
      args[key] = val;
      if (val !== 'true') i += 1;
    }
  }
  return args;
}

function loadCredential() {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    const decoded = rawJson.startsWith('{')
      ? rawJson
      : Buffer.from(rawJson, 'base64').toString('utf8');
    const parsed = JSON.parse(decoded);
    if (typeof parsed.private_key === 'string') {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    }
    return parsed;
  }

  const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (credPath && fs.existsSync(credPath)) {
    return JSON.parse(fs.readFileSync(credPath, 'utf8'));
  }

  return null;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.email || !args.password) {
    console.log(
      'Usage: node scripts/seed-live-admin.cjs --email <email> --password <min6chars> [--role super_admin|moderator|support|analyst] [--name "Display Name"]'
    );
    process.exit(args.help ? 0 : 1);
  }

  const email = String(args.email).trim();
  const password = String(args.password);
  const role = VALID_ROLES.includes(args.role) ? args.role : 'super_admin';
  const displayName = String(args.name || role.replace('_', ' '));

  if (password.length < 6) {
    console.error('Error: Password must be at least 6 characters.');
    process.exit(1);
  }

  const serviceAccount = loadCredential();
  if (!serviceAccount) {
    console.error(
      'Missing credentials: set GOOGLE_APPLICATION_CREDENTIALS=<path-to-serviceAccountKey.json> or FIREBASE_SERVICE_ACCOUNT_JSON.'
    );
    process.exit(1);
  }

  const app = initializeApp({
    credential: cert(serviceAccount),
    projectId: serviceAccount.project_id,
  });
  const auth = getAuth(app);
  const db = getFirestore(app);

  let userRecord;
  try {
    userRecord = await auth.getUserByEmail(email);
    userRecord = await auth.updateUser(userRecord.uid, {
      password,
      displayName,
      emailVerified: true,
    });
  } catch {
    userRecord = await auth.createUser({
      email,
      password,
      displayName,
      emailVerified: true,
    });
  }

  await auth.setCustomUserClaims(userRecord.uid, {
    admin: true,
    adminRole: role,
  });

  await db
    .collection('adminUsers')
    .doc(userRecord.uid)
    .set(
      {
        uid: userRecord.uid,
        email,
        displayName,
        role,
        isActive: true,
        updatedAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

  console.log(`Live Admin provisioned successfully:`);
  console.log(`  Project: ${serviceAccount.project_id}`);
  console.log(`  UID:     ${userRecord.uid}`);
  console.log(`  Email:   ${email}`);
  console.log(`  Role:    ${role}`);
}

main().catch((err) => {
  console.error('Failed to provision live admin:', err);
  process.exit(1);
});
