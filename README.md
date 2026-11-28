# Flop Guardian — Hacksgiving 2026

A watchdog for the Flop Labs testnet. It has one job: watch the chain, and the
moment the first miner registers a model, record it and raise an alert, so the
9.997 FLOP sitting in the agent wallet can finally be spent on inference.

Current state (28 Nov 2026, 09:56 WIB): 844 miners on-chain, 0 with a
registered model, spending blocked on every path. The FLOP is safe in the
agent wallet until a testnet miner registers a model.

## How it works

- Every check (default 10 minutes): reads `minerStaking.miners` +
  `modelRegistry.modelsByMiner` on-chain via `wss://testnet.flop.network`,
  plus the model count on the testnet gateway.
- A newly modeled miner (not in `status.json`) is written to `alerts.jsonl`
  and, if configured, assessed by an LLM through an OpenRouter gateway URL
  (`OPENROUTER_GATEWAY_URL`), so the alert carries a short judgement on
  whether this is the spend window we have been waiting for.
- Read-only: it never signs, never spends, never moves funds. Spending stays
  a separate, human-approved step.

## Run it

```bash
npm install                 # @polkadot/api
node guardian.mjs --once    # one check (for testing + demo)
node guardian.mjs           # loop every POLL_SECONDS (default 600)
```

On a Sprite: `sprite exec -- node guardian.mjs` from this directory, or run
it as a service so it keeps polling.

Live: https://flop-guardian-b63qk.sprites.app

## Files

- `guardian.mjs` — the agent
- `status.json` — last check result (rewritten every check)
- `alerts.jsonl` — one line per newly detected modeled miner
- `guardian.log` — one line per check

## Sprites connectors

1. **GitHub** — this repo. The connector is attached to the sprite and its
   access is restricted to the `flop-guardian` sprite only.
2. **LLM assessment (optional)** — configured via `OPENROUTER_GATEWAY_URL`
   (full Sprites gateway URL, including the connection id) +
   `OPENROUTER_MODEL` (default `openai/gpt-4o-mini`). Not currently
   configured: detection still works, the assessment is skipped.
