import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../../../public/sw.js', import.meta.url), 'utf8');
const ORIGIN = 'https://froyek.com';
const DEMO = '/app/finance-v2/bisnis/laporan';
const VARIANTS = [DEMO, `${DEMO}/`, `${DEMO}/index.html`, `${DEMO}?x=1`, `${DEMO}/index.html?v=2`,
  '/app/finance-v2/bisnis/%6Caporan', '/app//finance-v2/bisnis/laporan'];
const CURRENT = 'froyek-estimator-v2';
const LEGACY = 'froyek-estimator-v1';

const abs = (input) => new URL(input.url ?? input, ORIGIN).href;
const quota = async () => { throw new DOMException('penuh', 'QuotaExceededError'); };

function load({ seed = {}, fail = {}, network } = {}) {
  const stores = new Map();
  const fetches = [];
  const listeners = {};
  const open = async (name) => {
    if (fail.open) await quota();
    if (!stores.has(name)) stores.set(name, new Map());
    const entries = stores.get(name);
    return {
      keys: async () => [...entries.keys()].map((url) => ({ url })),
      match: async (request) => entries.get(abs(request))?.clone(),
      put: async (request, response) => {
        if (fail.put) await quota();
        entries.set(abs(request), response);
      },
      delete: async (request) => {
        if (fail.delete) await quota();
        return entries.delete(abs(request));
      },
      addAll: async () => { if (fail.addAll) await quota(); }
    };
  };
  for (const [name, entries] of Object.entries(seed)) {
    stores.set(name, new Map(Object.entries(entries).map(([url, body]) => [abs(url), new Response(body)])));
  }
  let claimed = false;
  const self = {
    location: new URL(ORIGIN),
    clients: { claim: async () => { claimed = true; } },
    skipWaiting: () => {},
    addEventListener: (type, listener) => { listeners[type] = listener; }
  };
  const fetch = async (request, init) => {
    fetches.push({ url: request.url, init });
    if (!network) throw new TypeError('offline');
    return network(request);
  };
  const caches = { open, keys: async () => [...stores.keys()], delete: async (name) => stores.delete(name) };
  vm.runInNewContext(SOURCE, { self, caches, fetch, Response, URL });

  async function dispatch(type, request) {
    const waits = [];
    let response;
    listeners[type]({
      request,
      waitUntil: (promise) => waits.push(promise),
      respondWith: (promise) => { response = promise; }
    });
    const result = await response;
    await Promise.all(waits);
    return result;
  }

  return {
    stores,
    fetches,
    claimed: () => claimed,
    install: () => dispatch('install'),
    activate: () => dispatch('activate'),
    get: (path) => dispatch('fetch', { method: 'GET', url: abs(path) })
  };
}

const basic = (body) => () => {
  const response = new Response(body);
  Object.defineProperty(response, 'type', { value: 'basic' });
  return response;
};

test('demo offline selalu 503 walau tersimpan di semua cache dan purge gagal', async () => {
  const entries = Object.fromEntries(VARIANTS.map((path) => [path, 'DEMO']));
  const sw = load({ seed: { [CURRENT]: entries, [LEGACY]: entries, lain: entries }, fail: { delete: true, put: true } });
  await sw.activate();
  for (const path of VARIANTS) {
    const response = await sw.get(path);
    assert.equal(response.status, 503, path);
    assert.doesNotMatch(await response.text(), /DEMO/);
  }
  assert.ok(sw.fetches.every((call) => call.init.cache === 'no-store'));
  assert.ok(sw.claimed());
});

test('demo online diambil no-store dan tidak disimpan', async () => {
  const sw = load({ network: basic('asli') });
  for (const path of VARIANTS) assert.equal(await (await sw.get(path)).text(), 'asli');
  assert.ok(sw.fetches.every((call) => call.init.cache === 'no-store'));
  assert.equal(sw.stores.size, 0);
});

test('activate membuang demo, memigrasikan aset aman, dan menjaga cache lain', async () => {
  const sw = load({ seed: { [LEGACY]: { '/a.js': 'a', [DEMO]: 'DEMO' }, lain: { '/b.js': 'b', [DEMO]: 'DEMO' } } });
  await sw.activate();
  assert.deepEqual([...sw.stores.keys()].sort(), ['froyek-estimator-v2', 'lain']);
  assert.deepEqual([...sw.stores.get(CURRENT).keys()], [`${ORIGIN}/a.js`]);
  assert.deepEqual([...sw.stores.get('lain').keys()], [`${ORIGIN}/b.js`]);
});

test('kuota penuh saat migrasi mempertahankan cache lama dan tetap membuang demo', async () => {
  const sw = load({ seed: { [LEGACY]: { '/a.js': 'a', [DEMO]: 'DEMO' } }, fail: { put: true } });
  await sw.activate();
  assert.deepEqual([...sw.stores.get(LEGACY).keys()], [`${ORIGIN}/a.js`]);
  assert.equal(await (await sw.get('/a.js')).text(), 'a');
  assert.ok(sw.claimed());
});

test('kegagalan cache tidak membuang respons jaringan atau menggagalkan install', async () => {
  for (const fail of [{ put: true }, { open: true }, { addAll: true }]) {
    const sw = load({ fail, network: basic('baru') });
    await sw.install();
    assert.equal(await (await sw.get('/a.js')).text(), 'baru');
    await sw.activate();
  }
});

test('respons normal disimpan dan dipakai saat offline', async () => {
  let online = true;
  const sw = load({ network: () => { if (!online) throw new TypeError('offline'); return basic('baru')(); } });
  await sw.get('/a.js');
  online = false;
  assert.equal(await (await sw.get('/a.js')).text(), 'baru');
});

test('fallback mengutamakan cache saat ini, lalu legacy, tanpa cache aplikasi lain', async () => {
  const sw = load({
    seed: { lain: { '/a.js': 'lain', '/c.js': 'lain' }, [LEGACY]: { '/a.js': 'lama', '/b.js': 'lama' }, [CURRENT]: { '/a.js': 'kini' } }
  });
  assert.equal(await (await sw.get('/a.js')).text(), 'kini');
  assert.equal(await (await sw.get('/b.js')).text(), 'lama');
  assert.equal((await sw.get('/c.js')).type, 'error');
});

test('rute admin tidak diintersep', async () => {
  const sw = load();
  assert.equal(await sw.get('/admin/readiness'), undefined);
  assert.equal(sw.fetches.length, 0);
});
