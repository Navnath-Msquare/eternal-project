import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { ref, uploadString, getBytes } from 'firebase/storage';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const PROJECT_ID = 'demo-eternal-week1';

const hasFirestoreEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const hasStorageEmulator = Boolean(process.env.FIREBASE_STORAGE_EMULATOR_HOST);

describe.skipIf(!hasFirestoreEmulator)('Firestore & Storage Security Rules (Emulator)', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    const backendRoot = path.resolve(__dirname, '../../..');
    const firestoreRules = fs.readFileSync(path.join(backendRoot, 'firestore.rules'), 'utf8');
    const storageRules = fs.readFileSync(path.join(backendRoot, 'storage.rules'), 'utf8');

    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { rules: firestoreRules },
      storage: hasStorageEmulator ? { rules: storageRules } : undefined,
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await setDoc(doc(db, 'adminUsers', 'admin-1'), {
        uid: 'admin-1',
        email: 'admin@eternal.test',
        role: 'super_admin',
        isActive: true,
      });
      await setDoc(doc(db, 'users', 'user-1'), {
        uid: 'user-1',
        displayName: 'User One',
        isVerified: false,
        subscriptionStatus: 'free',
      });
      await setDoc(doc(db, 'verifications', 'ver-1'), {
        verificationId: 'ver-1',
        userId: 'user-1',
        status: 'pending',
      });
      await setDoc(doc(db, 'subscriptions', 'sub-1'), {
        subscriptionId: 'sub-1',
        userId: 'user-1',
        status: 'active',
      });
      await setDoc(doc(db, 'adminLogs', 'log-1'), {
        logId: 'log-1',
        adminId: 'admin-1',
        action: 'system.init',
      });
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  it('denies unauthenticated reads and writes by default', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anonDb, 'users', 'user-1')));
    await assertFails(getDoc(doc(anonDb, 'adminUsers', 'admin-1')));
    await assertFails(setDoc(doc(anonDb, 'users', 'anon'), { uid: 'anon' }));
  });

  it('allows users to read own safe profile but blocks client user creation and self-assigning admin/verified flags', async () => {
    const user2Db = testEnv.authenticatedContext('user-2').firestore();
    await assertFails(getDoc(doc(user2Db, 'users', 'user-1')));
    await assertFails(
      setDoc(doc(user2Db, 'users', 'user-2'), {
        uid: 'user-2',
        isAdmin: true,
      })
    );
    await assertFails(
      setDoc(doc(user2Db, 'users', 'user-2'), {
        uid: 'user-2',
        displayName: 'User Two',
      })
    );

    const user1Db = testEnv.authenticatedContext('user-1').firestore();
    await assertSucceeds(getDoc(doc(user1Db, 'users', 'user-1')));
    await assertFails(
      updateDoc(doc(user1Db, 'users', 'user-1'), {
        isVerified: true,
      })
    );
  });

  it('prevents normal users from writing adminUsers, adminLogs, verifications, or subscriptions', async () => {
    const user1Db = testEnv.authenticatedContext('user-1').firestore();
    await assertFails(
      setDoc(doc(user1Db, 'adminUsers', 'user-1'), {
        uid: 'user-1',
        role: 'super_admin',
        isActive: true,
      })
    );
    await assertFails(getDoc(doc(user1Db, 'adminLogs', 'log-1')));
    await assertFails(
      setDoc(doc(user1Db, 'subscriptions', 'sub-1'), {
        userId: 'user-1',
        status: 'active',
      })
    );
    await assertFails(
      setDoc(doc(user1Db, 'verifications', 'ver-1'), {
        userId: 'user-1',
        status: 'approved',
      })
    );
  });

  it('allows active admins with custom claim + adminUsers doc to read protected admin resources', async () => {
    const adminDb = testEnv.authenticatedContext('admin-1', { admin: true }).firestore();
    await assertSucceeds(getDoc(doc(adminDb, 'adminLogs', 'log-1')));
    await assertSucceeds(getDoc(doc(adminDb, 'verifications', 'ver-1')));
    await assertSucceeds(getDoc(doc(adminDb, 'subscriptions', 'sub-1')));

    // Forged claim without adminUsers doc must still fail
    const fakeAdminDb = testEnv.authenticatedContext('fake-admin', { admin: true }).firestore();
    await assertFails(getDoc(doc(fakeAdminDb, 'adminLogs', 'log-1')));
  });

  it.skipIf(!hasStorageEmulator)('blocks public storage reads and protects private verification files', async () => {
    const anonStorage = testEnv.unauthenticatedContext().storage();
    await assertFails(getBytes(ref(anonStorage, 'users/user-1/photos/avatar.jpg')));
    await assertFails(getBytes(ref(anonStorage, 'verifications/user-1/id.jpg')));

    const user1Storage = testEnv.authenticatedContext('user-1').storage();
    await assertFails(uploadString(ref(user1Storage, 'verifications/user-1/id.jpg'), 'fake-image'));

    const user2Storage = testEnv.authenticatedContext('user-2').storage();
    await assertFails(getBytes(ref(user2Storage, 'verifications/user-1/id.jpg')));
  });
});
