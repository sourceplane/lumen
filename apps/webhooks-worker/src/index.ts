import type { Env } from "./env.js";
import { route } from "./router.js";
import { runDeliveryPass } from "./delivery-pass.js";
import { TICKER_ENSURE_PATH, ensureTicker } from "./ticker.js";

// The delivery pass runs every minute on this Durable Object's alarm, not a
// cron trigger (./ticker.ts). Exported here so the runtime can instantiate it.
export { TickerDO } from "./ticker.js";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname === TICKER_ENSURE_PATH && request.method === "POST") {
      return ensureTicker(env.TICKER);
    }
    return route(request, env);
  },

  // Kept so a cron still drives the same pass where one is configured.
  async scheduled(_controller: ScheduledController, env: Env, _ctx: ExecutionContext): Promise<void> {
    await runDeliveryPass(env);
  },
} satisfies ExportedHandler<Env>;

// perf(db): the per-request DB client is deliberate, not an oversight.
// Cross-request socket reuse is forbidden on Workers — a module-scoped pool
// fails with "Cannot perform I/O on behalf of a different request", and when
// it was tried it broke membership (500) and billing (flaky 503) on stage.
// It is also unnecessary: Hyperdrive pools the upstream connection, so this
// client talks to a local socket. Do not retry without a stage canary.
// See specs/epics/saas-performance/risks-and-open-questions.md.
