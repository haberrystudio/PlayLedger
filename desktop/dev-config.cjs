const fs = require('node:fs');
const path = require('node:path');
const { homedir } = require('node:os');
const { parseEnv } = require('node:util');
const { createPrivateKey, createPublicKey } = require('node:crypto');

process.chdir(__dirname);
const keyFile = path.join(homedir(), 'playledger-counter.env');
const backendEnvPath = path.resolve('..', 'backend', '.env');
const backendGoogleClientId =
  process.env.GOOGLE_DESKTOP_CLIENT_ID?.trim() ||
  (fs.existsSync(backendEnvPath)
    ? (parseEnv(fs.readFileSync(backendEnvPath, 'utf8')).GOOGLE_DESKTOP_CLIENT_ID || '').trim()
    : '');
if (!fs.existsSync(keyFile)) {
  if (fs.existsSync('config.json')) {
    throw Error('Restore the original playledger-counter.env before starting the counter.');
  }
  require('./keys.cjs');
  if (backendGoogleClientId && fs.existsSync('config.json')) {
    const generated = JSON.parse(fs.readFileSync('config.json', 'utf8'));
    if (!generated.googleClientId) {
      generated.googleClientId = backendGoogleClientId;
      fs.writeFileSync('config.json', JSON.stringify(generated, null, 2));
    }
  }
} else {
  // A fresh clone may lack the ignored public config while the private key survives.
  const { DESKTOP_SIGNING_KEY } = parseEnv(fs.readFileSync(keyFile, 'utf8'));
  const key = createPrivateKey(Buffer.from(DESKTOP_SIGNING_KEY, 'base64'));
  const publicKey = createPublicKey(key).export({ type: 'spki', format: 'pem' });
  if (!fs.existsSync('config.json')) {
    const config = {
      api: 'http://127.0.0.1:5000',
      publicKey,
      updates: '',
      ...(backendGoogleClientId ? { googleClientId: backendGoogleClientId } : {}),
    };
    fs.writeFileSync('config.json', JSON.stringify(config, null, 2), { flag: 'wx' });
  } else {
    const existing = JSON.parse(fs.readFileSync('config.json', 'utf8'));
    if (existing.publicKey !== publicKey) {
      throw Error('Desktop config and signing key do not match. Restore the matching development pair.');
    }
    if (backendGoogleClientId && existing.googleClientId !== backendGoogleClientId) {
      existing.googleClientId = backendGoogleClientId;
      fs.writeFileSync('config.json', JSON.stringify(existing, null, 2));
    }
  }
}
