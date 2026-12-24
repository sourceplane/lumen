#!/usr/bin/env node
// Starts the console that was just built, and asks it for two pages.
//
// A build can succeed and leave a Worker that fails on its first request: the
// adapter patches the framework's output, and what it misses shows only when
// the code runs. So this runs it, in the same runtime that Cloudflare uses,
// before anything is deployed. No account and no network are needed.
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const APP_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8799;
const at = (path) => `http://127.0.0.1:${PORT}${path}`;

const server = spawn("pnpm", ["exec", "wrangler", "dev", "--ip", "127.0.0.1", "--port", String(PORT), "--show-interactive-dev-session=false"], {
  cwd: APP_DIR,
  // A group of its own, so that the runtime it starts ends with it.
  detached: true,
  stdio: ["ignore", "pipe", "pipe"],
  env: { ...process.env, CI: "true" },
});
let log = "";
for (const stream of [server.stdout, server.stderr]) stream.on("data", (d) => (log += d));

let problem = "it did not start in a minute";
try {
  for (let i = 0; i < 120 && server.exitCode === null; i++) {
    if (await fetch(at("/login"), { redirect: "manual" }).then((r) => r.body?.cancel().then(() => true), () => false)) {
      problem = await ask();
      break;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
} finally {
  try {
    process.kill(-server.pid, "SIGKILL");
  } catch {}
}
if (problem) {
  console.error(`check-console-answers: ${problem}\n${log.slice(-4000)}`);
  process.exit(1);
}
console.log("check-console-answers: the built console serves its sign-in page and its redirects");

/** What is wrong, or nothing. */
async function ask() {
  const login = await fetch(at("/login"));
  const html = await login.text();
  if (login.status !== 200 || !/<title>[^<]* Console<\/title>/.test(html)) return `/login answered ${login.status} without the console's title`;
  // A server page that reads the organization from its address.
  const old = await fetch(at("/orgs/acme/members"), { redirect: "manual" });
  const to = old.headers.get("location") ?? "";
  const body = await old.text();
  if (!`${to}${body}`.includes("/orgs/acme/settings/members")) return `/orgs/acme/members answered ${old.status} and did not send on to the settings`;
}
