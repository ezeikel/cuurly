import { pathToFileURL } from 'node:url';

export function notice(env, verificationKind) {
  if (env.APP_ENV !== 'production' || env.BUILD_PROFILE !== 'production' || env.GITHUB_REF !== 'refs/heads/main' || env.GITHUB_REPOSITORY?.toLowerCase() !== 'ezeikel/cuurly') return null;
  const kind = verificationKind ?? env.BUILD_RESULT;
  if (!['success', 'failure', 'cancelled'].includes(kind)) return null;
  if (!/^\d+$/.test(env.GITHUB_RUN_ID ?? '')) return null;
  const channel = kind === 'failure' ? 'C0CGYBJBABC' : 'C0CGWR50HM4';
  const run = `https://github.com/ezeikel/cuurly/actions/runs/${env.GITHUB_RUN_ID}`;
  if (verificationKind) return { channel, text: `Cuurly: VERIFICATION ONLY — production ${kind} build notification template. No EAS build or store submission was started.\n${run}` };
  if (!['ios', 'android', 'all'].includes(env.BUILD_PLATFORM)) return null;
  const description = { success: 'completed', failure: 'failed; action needed', cancelled: 'cancelled' }[kind];
  return { channel, text: `Cuurly: production mobile build ${description} (${env.BUILD_PLATFORM}).\n${run}` };
}

export async function sendNotice(message, env = process.env, request = fetch) {
  if (!message || !env.OPS_SLACK_BOT_TOKEN) return { status: 'not_configured' };
  const call = async (method, payload) => {
    const r = await request(`https://slack.com/api/${method}`, {
      method: 'POST', headers: { Authorization: `Bearer ${env.OPS_SLACK_BOT_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw new Error('Slack transport unavailable');
    return r.json();
  };
  try {
    const identity = await call('auth.test', {});
    if (!identity.ok || identity.team_id !== 'T086MG0D8DR' || identity.user_id !== 'U0B3FUB5S05') return { status: 'wrong_identity' };
    const r = await call('chat.postMessage', {
      ...message, blocks: [{ type: 'section', text: { type: 'plain_text', text: message.text, emoji: false } }],
      unfurl_links: false, unfurl_media: false,
    });
    return r.ok ? { status: 'posted', channel: r.channel, ts: r.ts } : { status: 'rejected' };
  } catch { return { status: 'uncertain' }; }
}

export async function main(env = process.env, args = process.argv.slice(2)) {
  const verify = args.length === 1 && args[0] === '--verify';
  const results = [];
  for (const kind of verify ? ['success', 'failure', 'cancelled'] : [undefined]) {
    const message = notice(env, kind);
    results.push({ kind: kind ?? env.BUILD_RESULT, ...await sendNotice(message, env) });
  }
  console.log(JSON.stringify({ verificationOnly: verify, receipts: results }));
  return results.every((r) => r.status === 'posted') ? 0 : 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main();
