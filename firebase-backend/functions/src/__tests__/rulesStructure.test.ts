import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';

const backendRoot = path.resolve(__dirname, '../../..');
const firestoreRules = fs.readFileSync(path.join(backendRoot, 'firestore.rules'), 'utf8');
const storageRules = fs.readFileSync(path.join(backendRoot, 'storage.rules'), 'utf8');

describe('Firestore & Storage Rules Static Policy Verification', () => {
  it('defines rules_version = 2 and default deny catch-all in both rules files', () => {
    expect(firestoreRules).toContain("rules_version = '2';");
    expect(firestoreRules).toMatch(/match \/\{document=\*\*\}[\s\S]*allow read, write: if false;/);

    expect(storageRules).toContain("rules_version = '2';");
    expect(storageRules).toMatch(/match \/\{allPaths=\*\*\}[\s\S]*allow read, write: if false;/);
  });

  it('covers all 13 required Firestore collections', () => {
    const collections = [
      'users',
      'userPreferences',
      'swipes',
      'matches',
      'messages',
      'reports',
      'blocks',
      'verifications',
      'subscriptions',
      'orders',
      'notifications',
      'adminUsers',
      'adminLogs',
      'appSettings',
    ];

    for (const collection of collections) {
      expect(firestoreRules).toContain(`match /${collection}/`);
    }
  });

  it('blocks client writes to adminUsers, adminLogs, verifications, subscriptions, and users create', () => {
    expect(firestoreRules).toMatch(/match \/users\/\{userId\}[\s\S]*allow create: if false;/);
    expect(firestoreRules).toMatch(/match \/phoneRegistrations\/\{phoneKey\}[\s\S]*allow read, write: if false;/);
    expect(firestoreRules).toMatch(/match \/adminUsers\/\{adminId\}[\s\S]*allow write: if false;/);
    expect(firestoreRules).toMatch(/match \/adminLogs\/\{logId\}[\s\S]*allow write: if false;/);
    expect(firestoreRules).toMatch(/match \/verifications\/\{verificationId\}[\s\S]*allow write: if false;/);
    expect(firestoreRules).toMatch(/match \/subscriptions\/\{subscriptionId\}[\s\S]*allow write: if false;/);
    expect(firestoreRules).toMatch(/match \/orders\/\{orderId\}[\s\S]*allow write: if false;/);
  });

  it('keeps storage files private and prevents unauthenticated public reads', () => {
    expect(storageRules).not.toMatch(/allow read:\s*if true/);
    expect(storageRules).not.toMatch(/allow write:\s*if true/);
    expect(storageRules).toContain('match /verifications/{userId}/{allPaths=**}');
  });
});
