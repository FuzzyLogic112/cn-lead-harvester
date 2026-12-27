const test = require('node:test');
const assert = require('node:assert/strict');
const store = require('../cn-lead-harvester/lib/store.js');

test('changed content returns to pending until a matching result arrives', async (t) => {
  const data = {};
  global.chrome = { storage: { local: {
    get(keys, cb) { cb(structuredClone(data)); },
    set(values, cb) { Object.assign(data, structuredClone(values)); cb(); }
  } } };
  t.after(() => { delete global.chrome; });
  const input = { url: 'https://example.org/post', title: 'Original', contentText: 'first' };
  const { lead } = await store.upsertLead(input);
  const result = { status: 'cleaned', fitScore: 5 };
  await store.setLeadAI(lead.id, result, lead.fingerprint);
  assert.equal(store.getStats(data.leads).cleaned, 1);
  assert.equal((await store.upsertLead(input, { auto: true })).action, 'skipped');
  const changed = await store.upsertLead({ ...input, title: 'Updated', contentText: 'second' });
  assert.equal(changed.action, 'updated');
  assert.equal(store.getStats(data.leads).pending, 1);
  assert.equal(store.getStats(data.leads).cleaned, 0);
  assert.equal(await store.setLeadAI(lead.id, result, lead.fingerprint), null);
  assert.equal(store.isCurrent(data.leads[0]), false);
  await store.setLeadAI(lead.id, result, changed.lead.fingerprint);
  assert.equal(store.isCurrent(data.leads[0]), true);
  assert.equal(store.getStats(data.leads).pending, 0);
});
