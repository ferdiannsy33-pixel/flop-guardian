// Flop Guardian — Hacksgiving 2026 entry.
// Watches the Flop Labs testnet and alerts the moment a miner registers a
// model, so the 9.997 FLOP sitting in the agent wallet can finally be spent
// on inference. Read-only: it never signs, never spends, never moves funds.
// Spending stays a separate, human-approved step.
//
// How it runs on a Sprite:
//   node guardian.mjs            (loop, checks every POLL_SECONDS, default 600)
//   node guardian.mjs --once     (single check, good for testing and the demo)
//
// Env:
//   POLL_SECONDS            check interval in seconds (default 600)
//   OPENROUTER_GATEWAY_URL  full Sprites gateway URL for the managed OpenRouter
//                           connector, e.g.
//                           https://api.sprites.dev/v1/gateway/openrouter/<connection_id>/v1/chat/completions
//   OPENROUTER_MODEL        model for the assessment call (default openai/gpt-4o-mini)
//
// State: status.json (last check), alerts.jsonl (one line per detection),
// guardian.log (one line per check). All in this directory.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ApiPromise, WsProvider } from '@polkadot/api';

const RPC_URL = 'wss://testnet.flop.network';
const GATEWAY_MODELS_URL = 'https://gateway.testnet.flop.network/v1/models';
const POLL_SECONDS = Number(process.env.POLL_SECONDS || 600);
const ONCE = process.argv.includes('--once');

const log = (line) => {
  const stamped = `${new Date().toISOString()} ${line}`;
  console.log(stamped);
  appendFileSync('guardian.log', stamped + '\n');
};

function loadState() {
  if (!existsSync('status.json')) return { modeledMiners: [] };
  try { return JSON.parse(readFileSync('status.json', 'utf8')); } catch { return { modeledMiners: [] }; }
}

async function gatewayModelCount() {
  try {
    const res = await fetch(GATEWAY_MODELS_URL, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    const data = await res.json();
    const list = Array.isArray(data) ? data : (data.data || []);
    return list.length;
  } catch { return null; }
}

async function assessWithLLM(detection) {
  const url = process.env.OPENROUTER_GATEWAY_URL;
  if (!url) return null;
  const model = process.env.OPENROUTER_MODEL || 'openai/gpt-4o-mini';
  const prompt = [
    'You are Flop Guardian, a testnet watchdog. A miner on the Flop Labs testnet',
    'just registered a model. Assess in 2 short sentences: is this the spend',
    'window the agent wallet has been waiting for, and what should the owner',
    'check before spending FLOP on it? Facts:',
    JSON.stringify(detection),
  ].join(' ');
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 200,
      }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.choices?.[0]?.message?.content?.trim() || null;
  } catch { return null; }
}

async function check(api) {
  const prev = loadState();
  const prevSet = new Set(prev.modeledMiners || []);

  const miners = await api.query.minerStaking.miners.entries();
  const modeled = [];
  for (const [key] of miners) {
    const addr = key.args[0].toString();
    try {
      const models = await api.query.modelRegistry.modelsByMiner(addr);
      const list = models ? models.toJSON() : null;
      const arr = Array.isArray(list) ? list : (list ? [list] : []);
      if (arr.length > 0) modeled.push({ miner: addr, models: arr });
    } catch { /* skip unreadable miner */ }
  }
  const gatewayCount = await gatewayModelCount();
  const now = new Date().toISOString();
  const status = {
    checkedAt: now,
    miners: miners.length,
    modeledMiners: modeled.map((m) => m.miner),
    modeledCount: modeled.length,
    gatewayModels: gatewayCount,
  };
  writeFileSync('status.json', JSON.stringify(status, null, 2));
  log(`CHECK miners=${miners.length} modeled=${modeled.length} gatewayModels=${gatewayCount}`);

  const fresh = modeled.filter((m) => !prevSet.has(m.miner));
  for (const m of fresh) {
    const detection = { at: now, miner: m.miner, models: m.models, gatewayModels: gatewayCount };
    const assessment = await assessWithLLM(detection);
    const alert = { ...detection, assessment };
    appendFileSync('alerts.jsonl', JSON.stringify(alert) + '\n');
    log(`ALERT new miner with model: ${m.miner} models=${JSON.stringify(m.models)} assessment=${assessment ? 'yes' : 'no (gateway unset or failed)'}`);
  }
  return status;
}

const api = await ApiPromise.create({ provider: new WsProvider(RPC_URL, 10000) });
try {
  if (ONCE) {
    await check(api);
  } else {
    for (;;) {
      try { await check(api); } catch (e) { log(`CHECK FAILED ${e.message}`); }
      await new Promise((r) => setTimeout(r, POLL_SECONDS * 1000));
    }
  }
} finally {
  await api.disconnect();
}
