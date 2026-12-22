/**
 * Local Firebase Emulator helper to provision an Admin Dashboard user
 * (Super Admin, Moderator, Support, or Analyst).
 *
 * Strictly restricted to local Firebase Emulators (refuses to run against live projects).
 * Usage:
 *   node scripts/seed-local-admin.cjs --email you@example.com --password YourPassword123! --role super_admin --name "Super Admin"
 */

const path = require('node:path');
const { createRequire } = require('node:module');

const functionsRequire = createRequire(
  path.join(__dirname, '../functions/package.json')
);
const { initializeApp } = functionsRequire('firebase-admin/app');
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

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.email || !args.password) {
    console.log(
      'Usage: node scripts/seed-local-admin.cjs --email <email> --password <min6chars> [--role super_admin|moderator|support|analyst] [--name "Display Name"]'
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

  // Enforce local emulator hosts only — never touch live Firebase from this helper
  process.env.FIREBASE_AUTH_EMULATOR_HOST =
    process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
  process.env.FIRESTORE_EMULATOR_HOST =
    process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';

  if (
    !process.env.FIREBASE_AUTH_EMULATOR_HOST.includes('127.0.0.1') &&
    !process.env.FIREBASE_AUTH_EMULATOR_HOST.includes('localhost')
  ) {
    console.error('Refusing to run: only local emulator hosts are permitted.');
    process.exit(1);
  }

  const app = initializeApp({ projectId: 'demo-eternal-week1' });
  const auth = getAuth(app);
  const db = getFirestore(app);

  let userRecord;
  try {
    userRecord = await auth.getUserByEmail(email);
    userRecord = await auth.updateUser(userRecord.uid, {
      password,
      displayName,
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
        permissions: role === 'super_admin' ? ['*'] : [],
        isActive: true,
        updatedAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

  console.log(`Local emulator admin provisioned successfully:`);
  console.log(`  UID:   ${userRecord.uid}`);
  console.log(`  Email: ${email}`);
  console.log(`  Role:  ${role}`);
}

main().catch((err) => {
  console.error('Failed to provision local admin:', err.message || err);
  console.error('Make sure Firebase Emulators are running first: npm start');
  process.exit(1);
});
