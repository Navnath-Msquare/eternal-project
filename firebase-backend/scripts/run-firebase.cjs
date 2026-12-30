const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

function findJdk21Home() {
  for (const base of [
    'C:\\Program Files\\Microsoft',
    'C:\\Program Files\\Java',
    'C:\\Program Files\\Eclipse Adoptium',
  ]) {
    if (!fs.existsSync(base)) continue;
    for (const entry of fs.readdirSync(base)) {
      if (/^jdk-2[1-9]/i.test(entry)) {
        return path.join(base, entry);
      }
    }
  }
  return null;
}

function cleanupOrphanedProjectEmulators() {
  if (process.platform !== 'win32') return;
  try {
    const psCommand = [
      'Get-CimInstance Win32_Process -Filter "Name = \'java.exe\'"',
      '| Where-Object { $_.CommandLine -match \'cloud-firestore-emulator|cloud-storage-rules-runtime\' -and $_.CommandLine -match \'eternal\' }',
      '| ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }',
    ].join(' ');
    execFileSync('powershell.exe', ['-NoProfile', '-Command', psCommand], {
      stdio: 'ignore',
    });
  } catch {
    // Ignore cleanup errors
  }
}

function checkPortOpen(host, port) {
  return new Promise((resolve) => {
    const req = http.request({ host, port, path: '/', method: 'GET', timeout: 800 }, () => {
      resolve(true);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.end();
  });
}

async function autoSeedLocalAdminsWhenReady() {
  for (let attempt = 0; attempt < 45; attempt += 1) {
    const [authReady, firestoreReady] = await Promise.all([
      checkPortOpen('127.0.0.1', 9099),
      checkPortOpen('127.0.0.1', 8080),
    ]);
    if (authReady && firestoreReady) {
      const seedScript = path.join(__dirname, 'seed-local-admin.cjs');
      const defaults = [
        ['admin@eternal.local', 'Admin@12345', 'super_admin', 'Super Admin'],
        ['moderator@eternal.local', 'Admin@12345', 'moderator', 'Moderator'],
        ['support@eternal.local', 'Admin@12345', 'support', 'Support Staff'],
      ];
      for (const [email, password, role, name] of defaults) {
        try {
          execFileSync(
            process.execPath,
            [seedScript, '--email', email, '--password', password, '--role', role, '--name', name],
            { stdio: 'ignore' }
          );
        } catch {
          // Ignore transient startup error
        }
      }
      console.log('[Local Emulator] Auto-seeded admin@eternal.local / Admin@12345 (super_admin)');
      // Pre-warm key Cloud Function workers sequentially so first UI calls do not hit cold-start timeouts
      void prewarmFunctionsWhenReady();
      return;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

async function prewarmFunctionsWhenReady() {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const fnReady = await checkPortOpen('127.0.0.1', 5001);
    if (fnReady) {
      const endpoints = [
        'healthCheck',
        'verifyAdminSession',
        'getAdminDashboardAnalytics',
        'verifyDevPhoneOtp',
      ];
      for (const name of endpoints) {
        try {
          await new Promise((resolve) => {
            const req = http.request(
              {
                host: '127.0.0.1',
                port: 5001,
                path: `/demo-eternal-week1/us-central1/${name}`,
                method: name === 'healthCheck' ? 'GET' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                timeout: 15000,
              },
              (res) => {
                res.resume();
                res.on('end', resolve);
              }
            );
            req.on('error', resolve);
            req.on('timeout', () => {
              req.destroy();
              resolve();
            });
            if (name !== 'healthCheck') {
              const payload = name === 'verifyDevPhoneOtp' ? { warmup: true } : {};
              req.write(JSON.stringify({ data: payload }));
            }
            req.end();
          });
        } catch {
          // Ignore warm-up errors
        }
      }
      return;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

const args = process.argv.slice(2);
const isEmulatorStart = args[0] === 'emulators:start';
if (isEmulatorStart || args[0] === 'emulators:exec') {
  cleanupOrphanedProjectEmulators();
}

const hasOnlyFlag = args.some((a) => a === '--only' || a.startsWith('--only='));
const effectiveArgs =
  isEmulatorStart && !hasOnlyFlag
    ? [...args, '--only', 'auth,firestore,storage,hosting']
    : args;

const env = {
  ...process.env,
  FUNCTIONS_DISCOVERY_TIMEOUT: process.env.FUNCTIONS_DISCOVERY_TIMEOUT || '60',
};
const jdk21 = findJdk21Home();
if (jdk21) {
  env.JAVA_HOME = jdk21;
  env.Path = `${path.join(jdk21, 'bin')};${env.Path || env.PATH || ''}`;
  env.PATH = env.Path;
}

const firebaseBin = require.resolve('firebase-tools/lib/bin/firebase.js');

const child = spawn(process.execPath, [firebaseBin, ...effectiveArgs], {
  stdio: 'inherit',
  env,
});

let functionsChild = null;
if (isEmulatorStart) {
  const functionsDir = path.join(__dirname, '../functions');
  const serverEntry = path.join(functionsDir, 'lib/server.js');
  functionsChild = spawn(process.execPath, [serverEntry], {
    cwd: functionsDir,
    stdio: 'inherit',
    env: {
      ...env,
      PORT: '5001',
      APP_ENVIRONMENT: 'local',
      FUNCTIONS_EMULATOR: 'true',
      GCLOUD_PROJECT: 'demo-eternal-week1',
      FIREBASE_PROJECT_ID: 'demo-eternal-week1',
      FIREBASE_STORAGE_BUCKET: 'demo-eternal-week1.firebasestorage.app',
      FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
      FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
      FIREBASE_STORAGE_EMULATOR_HOST: '127.0.0.1:9199',
    },
  });
  void autoSeedLocalAdminsWhenReady();
}

const forwardSignal = (signal) => {
  if (functionsChild && !functionsChild.killed) {
    functionsChild.kill(signal);
  }
  if (!child.killed) {
    child.kill(signal);
  }
};

process.on('SIGINT', () => forwardSignal('SIGINT'));
process.on('SIGTERM', () => forwardSignal('SIGTERM'));

child.on('exit', (code) => {
  if (functionsChild && !functionsChild.killed) {
    functionsChild.kill();
  }
  cleanupOrphanedProjectEmulators();
  process.exit(code ?? 0);
});
