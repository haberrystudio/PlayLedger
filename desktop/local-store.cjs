const { randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const derive = require('node:util').promisify(scrypt);
const fs = require('node:fs');
const path = require('node:path');

function localStore(db, file, safeStorage) {
  const encode = (obj) => safeStorage.encryptString(JSON.stringify(obj));
  const decode = (row) => row && JSON.parse(safeStorage.decryptString(Buffer.from(row.v)));
  const get = db.prepare('SELECT v FROM records WHERE k=?');
  const put = db.prepare('INSERT OR REPLACE INTO records VALUES (?,?)');
  function backup() {
    if (file === ':memory:') return;
    const dir = path.join(path.dirname(file), path.basename(file) + '.backups');
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, Date.now() + '.sqlite');
    db.prepare('VACUUM INTO ?').run(target);
    const files = fs
      .readdirSync(dir)
      .filter((n) => /^\d{13}\.sqlite$/.test(n))
      .sort()
      .reverse();
    const keep = new Set();
    for (const name of files) {
      const age = (Date.now() - Number(name.split('.')[0])) / 86400000;
      const bucket = age < 1 ? name : age < 8 ? 'd' + Math.floor(age) : 'w' + Math.floor(age / 7);
      if (age > 35 || keep.has(bucket)) fs.unlinkSync(path.join(dir, name));
      else keep.add(bucket);
    }
    return target;
  }
  if (db.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw Error('Counter database needs recovery');
  const version = db.prepare('PRAGMA user_version').get().user_version;
  if (version > 2) throw Error('Update PlayLedger before opening this database');
  if (version < 2 && db.prepare('SELECT 1 FROM records LIMIT 1').get()) backup();
  db.exec(
    'CREATE TABLE IF NOT EXISTS sync_outbox(seq INTEGER PRIMARY KEY, scope TEXT NOT NULL, event TEXT UNIQUE NOT NULL, v BLOB NOT NULL); CREATE INDEX IF NOT EXISTS pending_scope ON sync_outbox(scope,seq)',
  );
  const append = db.prepare('INSERT INTO sync_outbox(scope,event,v) VALUES(?,?,?)');
  const count = db.prepare('SELECT count(*) AS n FROM sync_outbox WHERE scope=?');
  const head = db.prepare('SELECT v FROM sync_outbox WHERE scope=? ORDER BY seq LIMIT 1');
  const remove = db.prepare('DELETE FROM sync_outbox WHERE scope=? AND event=?');
  const all = db.prepare('SELECT v FROM sync_outbox WHERE scope=? ORDER BY seq');
  function atomic(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      fn();
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  // Scope includes the server, operator and venue. Business fields stay encrypted.
  const tables = [
    'stations',
    'activeSessions',
    'recentSessions',
    'billingSlips',
    'products',
    'customers',
    'bookings',
    'expenses',
  ];
  const queries = new Map();
  for (const table of tables) {
    db.exec(
      'CREATE TABLE IF NOT EXISTS ' +
        table +
        '(scope TEXT NOT NULL, row_id TEXT NOT NULL, pos INTEGER NOT NULL, v BLOB NOT NULL, PRIMARY KEY(scope,row_id))',
    );
    queries.set(table, {
      keys: db.prepare('SELECT row_id FROM ' + table + ' WHERE scope=?'),
      rows: db.prepare('SELECT row_id,pos,v FROM ' + table + ' WHERE scope=? ORDER BY pos'),
      put: db.prepare('INSERT OR REPLACE INTO ' + table + ' VALUES(?,?,?,?)'),
      remove: db.prepare('DELETE FROM ' + table + ' WHERE scope=? AND row_id=?'),
    });
  }
  const original = new WeakMap();
  function persist(key, state) {
    const meta = { ...state, dashboard: { ...state.dashboard }, collections: [] };
    for (const [table, q] of queries) {
      const parent = table === 'expenses' ? meta : meta.dashboard;
      const list = parent[table];
      if (!Array.isArray(list)) continue;
      meta.collections.push(table);
      delete parent[table];
      const stale = new Set(q.keys.all(key).map((row) => row.row_id));
      const seen = new Set();
      list.forEach((item, pos) => {
        const id = String(item.id ?? 'index:' + pos);
        if (seen.has(id)) throw Error('Duplicate ' + table + ' record');
        seen.add(id);
        const prev = original.get(item);
        if (
          !prev ||
          prev.key !== key ||
          prev.table !== table ||
          prev.id !== id ||
          prev.pos !== pos ||
          prev.json !== JSON.stringify(item)
        )
          q.put.run(key, id, pos, encode(item));
        stale.delete(id);
      });
      for (const id of stale) q.remove.run(key, id);
    }
    put.run(key, encode(meta));
  }
  if (version < 2)
    atomic(() => {
      for (const { k, v } of db.prepare('SELECT k,v FROM records WHERE length(k)=64').all()) {
        const { queue, ...cache } = decode({ v });
        for (const item of queue || []) append.run(k, item.event.id, encode(item));
        persist(k, cache);
      }
      db.exec('PRAGMA user_version=2');
    });
  // Only load the head for replay. Queue changes commit with the business state.
  function queue(key) {
    let added, deleted;
    return {
      get length() {
        return count.get(key).n + Number(!!added) - Number(!!deleted);
      },
      get 0() {
        return decode(head.get(key));
      },
      map(fn) {
        return all.all(key).map(decode).map(fn);
      },
      push(item) {
        added = item;
      },
      shift() {
        deleted = this[0].event.id;
      },
      commit() {
        if (added) append.run(key, added.event.id, encode(added));
        if (deleted && remove.run(key, deleted).changes !== 1) throw Error('Outbox changed');
        added = deleted = undefined;
      },
    };
  }
  function read(key) {
    const data = decode(get.get(key));
    if (data?.dashboard) {
      for (const table of data.collections || []) {
        const parent = table === 'expenses' ? data : data.dashboard;
        parent[table] = queries
          .get(table)
          .rows.all(key)
          .map((row) => {
            const item = decode(row);
            original.set(item, { key, table, id: row.row_id, pos: row.pos, json: JSON.stringify(item) });
            return item;
          });
      }
      delete data.collections;
      data.queue = queue(key);
    }
    return data;
  }
  db.exec('CREATE TABLE IF NOT EXISTS local_receipts (op TEXT PRIMARY KEY, v BLOB NOT NULL)');
  const receipt = (op) => decode(db.prepare('SELECT v FROM local_receipts WHERE op=?').get(op));
  function save(key, data, operation) {
    if (!data?.dashboard) return put.run(key, encode(data));
    const { queue: pending, ...state } = data;
    atomic(() => {
      if (Array.isArray(pending)) {
        for (const item of pending) append.run(key, item.event.id, encode(item));
      } else pending.commit();
      persist(key, state);
      if (operation) db.prepare('INSERT INTO local_receipts VALUES(?,?)').run(operation.opKey, encode(operation));
    });
    if (Array.isArray(pending)) data.queue = queue(key);
  }
  return { read, save, backup, receipt };
}

function pinVault({ read, save }, id) {
  return {
    exists: () => !!read(id),
    async enroll(pin, auth, scope) {
      if (read(id) || !/^\d{6,12}$/.test(pin)) return false;
      const salt = randomBytes(16).toString('hex');
      const digest = (await derive(pin, salt, 32)).toString('hex');
      save(id, { salt, digest, auth, scope, tries: 0 });
      return true;
    },
    async unlock(pin) {
      const record = read(id);
      if (!record || record.until > Date.now() || !/^\d{6,12}$/.test(pin)) return;
      const digest = await derive(pin, record.salt, 32);
      const ok = timingSafeEqual(digest, Buffer.from(record.digest, 'hex'));
      record.tries = ok ? 0 : record.tries + 1;
      record.until = record.tries >= 5 ? Date.now() + Math.min(3600000, 30000 * 2 ** (record.tries - 5)) : 0;
      save(id, record);
      if (ok) return record.auth;
    },
  };
}
module.exports = { localStore, pinVault };
