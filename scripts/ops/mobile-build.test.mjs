import test from 'node:test';
import assert from 'node:assert/strict';
import { notice, sendNotice } from './mobile-build.mjs';
const env = { APP_ENV: 'production', BUILD_PROFILE: 'production', BUILD_RESULT: 'success', BUILD_PLATFORM: 'ios', GITHUB_REF: 'refs/heads/main', GITHUB_REPOSITORY: 'ezeikel/cuurly', GITHUB_RUN_ID: '123', OPS_SLACK_BOT_TOKEN: 'test' };
test('requires explicit production profile, main and exact repository/run provenance', () => {
  for (const change of [{ APP_ENV: undefined }, { APP_ENV: 'preview' }, { BUILD_PROFILE: 'preview' }, { BUILD_PROFILE: 'beta' }, { GITHUB_REF: 'refs/heads/other' }, { GITHUB_REPOSITORY: 'other/cuurly' }, { GITHUB_RUN_ID: '<!channel>' }, { BUILD_RESULT: 'skipped' }, { BUILD_PLATFORM: 'unknown' }]) assert.equal(notice({ ...env, ...change }), null);
});
test('success/cancellation stay in builds, failures need action; no store publication claims', () => {
  assert.equal(notice(env).channel, 'C0CGWR50HM4');
  assert.equal(notice({ ...env, BUILD_RESULT: 'failure' }).channel, 'C0CGYBJBABC');
  assert.equal(notice({ ...env, BUILD_RESULT: 'cancelled' }).channel, 'C0CGWR50HM4');
  assert.doesNotMatch(notice(env).text, /available|published|submitted/i);
  assert.match(notice(env, 'failure').text, /VERIFICATION ONLY/);
});
test('verifies bot before posting; plain text disables user mention parsing', async () => {
  let calls = 0;
  const request = async (url, options) => {
    calls++; assert.ok(options.signal);
    if (url.endsWith('auth.test')) return { ok: true, json: async () => ({ ok: true, team_id: 'T086MG0D8DR', user_id: 'U0B3FUB5S05' }) };
    const body = JSON.parse(options.body); assert.equal(body.blocks[0].text.type, 'plain_text'); assert.equal(body.blocks[0].text.emoji, false); assert.equal(body.unfurl_links, false);
    return { ok: true, json: async () => ({ ok: true, ts: '1.1', channel: body.channel }) };
  };
  assert.equal((await sendNotice(notice(env), env, request)).status, 'posted'); assert.equal(calls, 2);
  assert.equal((await sendNotice(null, env, request)).status, 'not_configured'); assert.equal(calls, 2);
});
test('wrong bot refuses to send and ambiguous failures never automatically retry', async () => {
  let calls = 0;
  assert.equal((await sendNotice(notice(env), env, async () => { calls++; return { ok: true, json: async () => ({ ok: true, team_id: 'wrong' }) }; })).status, 'wrong_identity'); assert.equal(calls, 1);
  calls = 0; assert.equal((await sendNotice(notice(env), env, async () => { calls++; throw Error('network'); })).status, 'uncertain'); assert.equal(calls, 1);
});
