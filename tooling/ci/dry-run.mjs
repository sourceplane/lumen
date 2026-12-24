#!/usr/bin/env node
// Has Wrangler check a Worker as each environment would deploy it.
//
// A pull request verifies a component once, in dev (ci.yml, ONE VERIFY PER PULL
// REQUEST). What stage and prod do not share with it is their own section of
// the Wrangler file, and a mistake there must not wait for the merge. So the
// dev lane bundles the Worker for those too, which takes seconds. A lane that
// deploys does the same for real right after, and skips it.
//
//   node ../../tooling/ci/dry-run.mjs      # in the Worker's directory
import { spawnSync } from "node:child_process";

if (process.env.ORUN_ENVIRONMENT === "dev") {
  for (const env of ["stage", "prod"]) {
    const { status } = spawnSync("pnpm", ["exec", "wrangler", "deploy", "--dry-run", "--config", "wrangler.jsonc", "--env", env], { stdio: "inherit" });
    if (status) process.exit(status);
  }
}
