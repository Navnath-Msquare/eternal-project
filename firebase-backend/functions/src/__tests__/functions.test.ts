import { describe, expect, it } from 'vitest';
import { getFirebaseAdmin } from '../config/firebaseAdmin';
import { healthCheck, registeredModules } from '../index';

describe('Cloud Functions Week 1 Foundation', () => {
  it('initializes Firebase Admin once without duplicate app errors', () => {
    const firstApp = getFirebaseAdmin();
    const secondApp = getFirebaseAdmin();
    expect(firstApp).toBe(secondApp);
    expect(firstApp.name).toBe('[DEFAULT]');
  });

  it('registers all 8 domain modules and exports healthCheck handler', () => {
    const domains = registeredModules.map((m) => m.domain);
    expect(domains).toEqual([
      'users',
      'swipes',
      'matches',
      'messages',
      'reports',
      'notifications',
      'subscriptions',
      'admin',
    ]);
    expect(typeof healthCheck).toBe('function');
  });
});
