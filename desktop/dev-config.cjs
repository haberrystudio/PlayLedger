const fs = require('node:fs');
const path = require('node:path');
const { homedir } = require('node:os');
const { parseEnv } = require('node:util');
const { createPrivateKey, createPublicKey } = require('node:crypto');

process.chdir(__dirname);
const keyFile = path.join(homedir(), 'playledger-counter.env');
if (!fs.existsSync(keyFile)) {
  if (fs.existsSync('config.json')) {
    throw Error('Restore the original playledger-counter.env before starting the counter.');
  }
  require('./keys.cjs');
} else {
  // A fresh clone may lack the ignored public config while the private key survives.
  const { DESKTOP_SIGNING_KEY } = parseEnv(fs.readFileSync(keyFile, 'utf8'));
  const key = createPrivateKey(Buffer.from(DESKTOP_SIGNING_KEY, 'base64'));
  const publicKey = createPublicKey(key).export({ type: 'spki', format: 'pem' });
  if (!fs.existsSync('config.json')) {
    const config = { api: 'http://127.0.0.1:5000', publicKey, updates: '' };
    fs.writeFileSync('config.json', JSON.stringify(config, null, 2), { flag: 'wx' });
  } else if (JSON.parse(fs.readFileSync('config.json', 'utf8')).publicKey !== publicKey) {
    throw Error('Desktop config and signing key do not match. Restore the matching development pair.');
  }
}
