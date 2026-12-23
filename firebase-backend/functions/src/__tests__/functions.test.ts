import type { AddressInfo } from 'node:net';
import { afterAll, describe, expect, it } from 'vitest';
import { getFirebaseAdmin } from '../config/firebaseAdmin';
import { healthCheck, registeredModules } from '../index';
import { createStandaloneServer } from '../server';

describe('Cloud Functions Week 1 Foundation & Standalone Render HTTP Server', () => {
  const serversToClose: ReturnType<typeof createStandaloneServer>[] = [];

  afterAll(async () => {
    await Promise.all(
      serversToClose.map(
        (srv) =>
          new Promise<void>((resolve) => {
            srv.closeAllConnections?.();
            srv.close(() => resolve());
          })
      )
    );
  });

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

  it('serves CORS preflight, 404 on unknown trigger, and Firebase callable errors on standalone HTTP server', async () => {
    const server = createStandaloneServer();
    serversToClose.push(server);

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const corsRes = await fetch(`${baseUrl}/getRegistrationStatus`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:5173' },
    });
    expect(corsRes.status).toBe(204);
    expect(corsRes.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');

    const missingRes = await fetch(`${baseUrl}/nonExistentTrigger`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: {} }),
    });
    expect(missingRes.status).toBe(404);

    const unauthRes = await fetch(`${baseUrl}/getRegistrationStatus`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: {} }),
    });
    expect(unauthRes.status).toBe(401);
    const unauthBody = (await unauthRes.json()) as { error?: { status?: string } };
    expect(unauthBody.error?.status).toBe('UNAUTHENTICATED');

    const uploadUnauthRes = await fetch(`${baseUrl}/uploadMedia`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storagePath: 'users/u1/photos/a.jpg', dataBase64: 'AA==' }),
    });
    expect(uploadUnauthRes.status).toBe(401);

    const mediaBadRes = await fetch(`${baseUrl}/media`);
    expect(mediaBadRes.status).toBe(400);
  }, 20000);
});
