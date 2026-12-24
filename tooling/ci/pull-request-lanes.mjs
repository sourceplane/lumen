#!/usr/bin/env node
// Verifies a component once on a pull request, in dev.
//
// Stage and prod verify the same tree with the same commands that dev does, so
// on a pull request their lanes held runners for an answer that was already
// there. This takes a job out of the plan when its component is verified in dev
// by the same plan, and leaves every other one: what is applied to an
// environment (Terraform, the migrations) differs there, has no dev job, and
// keeps its stage and prod lanes. What a Worker does not share between
// environments is its section of the Wrangler file: dry-run.mjs checks that in
// the dev job.
//
// Only for pull requests. A merge runs its plan as orun wrote it.
//
//   node tooling/ci/pull-request-lanes.mjs plan.json
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** The plan without the jobs that repeat one in dev. */
export function verifiedOnce(plan) {
  const inDev = new Set(plan.jobs.filter((j) => j.environment === "dev").map((j) => j.component));
  // Only what verifies may go. A job that deploys or applies is never a repeat.
  const repeats = (j) => j.environment !== "dev" && inDev.has(j.component) && /\.verify$/.test(j.profile ?? "");
  const gone = new Set(plan.jobs.filter(repeats).map((j) => j.id));
  if (!gone.size) return plan;
  const kept = (ids) => ids?.filter((id) => !gone.has(id));
  const without = (item, ...lists) => {
    const copy = { ...item };
    for (const list of lists) {
      if (copy[list]) copy[list] = kept(copy[list]);
      if (copy[list] && !copy[list].length) delete copy[list];
    }
    return copy;
  };
  const jobs = plan.jobs.filter((j) => !gone.has(j.id)).map((j) => without(j, "dependsOn", "advisoryDependsOn"));
  if (!plan.lanes?.length) return { ...plan, jobs };
  const lanes = plan.lanes.map((l) => without(l, "jobs", "upstreamJobs")).filter((l) => l.jobs);
  const laneOf = new Map(lanes.flatMap((l) => l.jobs.map((id) => [id, l.id])));
  for (const lane of lanes) {
    if (lane.upstreamLanes) lane.upstreamLanes = [...new Set((lane.upstreamJobs ?? []).map((id) => laneOf.get(id)))].sort();
    if (!lane.upstreamLanes?.length) delete lane.upstreamLanes;
  }
  return { ...plan, jobs, lanes };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = process.argv[2];
  const plan = JSON.parse(readFileSync(file, "utf8"));
  const once = verifiedOnce(plan);
  writeFileSync(file, JSON.stringify(once, null, 2));
  console.log(`pull request: ${once.jobs.length} jobs of ${plan.jobs.length}, ${plan.jobs.length - once.jobs.length} repeat one in dev`);
}
