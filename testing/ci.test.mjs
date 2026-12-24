// The scripts in tooling/ci decide what a change deploys and what a pull
// request verifies, in every product. testing/ci.test.sh runs this.
import assert from "node:assert/strict";
import { test } from "node:test";
import { missingInputs, parseComponent } from "../tooling/ci/check-inputs.mjs";
import { reached } from "../tooling/ci/lockfile-reach.mjs";
import { verifiedOnce } from "../tooling/ci/pull-request-lanes.mjs";

const lock = `lockfileVersion: '9.0'

settings:
  autoInstallPeers: true

importers:

  .:
    devDependencies:
      turbo:
        specifier: ^2.0.0
        version: 2.0.0

  apps/one:
    dependencies:
      '@saas/db':
        specifier: workspace:*
        version: link:../../packages/db
      web:
        specifier: ^1.0.0
        version: 1.0.0(react@19.0.0)

  packages/db:
    dependencies:
      driver:
        specifier: ^3.0.0
        version: 3.0.0
      other-name:
        specifier: npm:real@^1.0.0
        version: real@1.0.0

packages:

  web@1.0.0:
    resolution: {integrity: x}

snapshots:

  driver@3.0.0: {}

  react@19.0.0: {}

  real@1.0.0:
    dependencies:
      deep: 1.0.0

  deep@1.0.0: {}

  turbo@2.0.0: {}

  web@1.0.0(react@19.0.0):
    dependencies:
      react: 19.0.0
`;

test("a lockfile change reaches the packages whose libraries changed, however deep", () => {
  assert.deepEqual(reached(lock, lock), []);
  assert.deepEqual(reached(lock, lock.replaceAll("react@19.0.0", "react@19.0.1").replace("react: 19.0.0", "react: 19.0.1")), ["apps/one"]);
  assert.deepEqual(reached(lock, lock.replace("version: 3.0.0", "version: 3.0.1")), ["packages/db"]);
  assert.deepEqual(reached(lock, lock.replaceAll("deep: 1.0.0", "deep: 1.0.1")), ["packages/db"]);
});

test("a change to the workspace's own tools or settings reaches every package", () => {
  const all = ["apps/one", "packages/db"];
  assert.deepEqual(reached(lock, lock.replaceAll("version: 2.0.0", "version: 2.0.1")), all);
  assert.deepEqual(reached(lock, lock.replace("autoInstallPeers: true", "autoInstallPeers: false")), all);
  assert.throws(() => reached(lock, lock.replace("'9.0'", "'10.0'")), /version 9/);
});

test("a component must reach what it contains through inputs, and not through order", () => {
  const packages = {
    "apps/one": { dependencies: { "@saas/db": "workspace:*", "@saas/mail": "workspace:*" } },
    "packages/db": { name: "@saas/db" },
    "packages/mail": { name: "@saas/mail" },
  };
  const component = (name, path, deps) =>
    parseComponent(`metadata:\n  name: ${name}\nspec:\n  path: ${path}\n${deps.length ? "  dependsOn:\n" : ""}${deps.map(([d, input]) => `    # why\n    - component: ${d}\n${input ? "      input: true\n" : "      mode: enforced\n"}`).join("")}  subscribe: {}\n`, `${path}/component.yaml`);
  const missing = (one, db) => missingInputs([component("one", "apps/one", one), component("db", "packages/db", db), component("mail", "packages/mail", [])], (p) => packages[p]).map((m) => m.to);
  assert.deepEqual(missing([["db", true]], [["mail", true]]), []);
  assert.deepEqual(missing([["db", true]], [["mail", false]]), ["mail"]);
  assert.deepEqual(missing([["db", false], ["mail", true]], []), ["db"]);
  assert.throws(() => parseComponent("metadata:\n  name: x\nspec:\n  dependsOn: [a]\n", "x"), /as a list/);
});

test("a pull request verifies once, and still plans what stage and prod alone have", () => {
  const job = (id, profile, dependsOn) => ({ id, component: id.split(".")[0], environment: id.split(".")[1], profile, ...(dependsOn && { dependsOn }) });
  const plan = {
    jobs: [
      job("one.dev", "worker.verify"),
      job("one.stage", "worker.verify", ["schema.stage"]),
      job("one.prod", "worker.verify", ["one.stage", "schema.prod"]),
      job("two.dev", "worker.verify"),
      job("two.stage", "worker.deploy", ["one.stage", "schema.stage"]),
      job("schema.stage", "migrate.verify"),
      job("schema.prod", "migrate.verify", ["schema.stage"]),
    ],
    lanes: [
      { id: "dev", jobs: ["one.dev", "two.dev"] },
      { id: "stage-1", jobs: ["one.stage"] },
      { id: "stage-2", jobs: ["two.stage", "schema.stage"], upstreamLanes: ["stage-1"], upstreamJobs: ["one.stage"] },
      { id: "prod", jobs: ["one.prod", "schema.prod"], upstreamLanes: ["stage-1", "stage-2"], upstreamJobs: ["one.stage", "schema.stage"] },
    ],
  };
  const once = verifiedOnce(plan);
  // A component with no dev job stays, and so does a job that does more than verify.
  assert.deepEqual(once.jobs.map((j) => j.id), ["one.dev", "two.dev", "two.stage", "schema.stage", "schema.prod"]);
  assert.deepEqual(once.jobs[2].dependsOn, ["schema.stage"]);
  assert.deepEqual(once.lanes, [
    { id: "dev", jobs: ["one.dev", "two.dev"] },
    { id: "stage-2", jobs: ["two.stage", "schema.stage"] },
    { id: "prod", jobs: ["schema.prod"], upstreamLanes: ["stage-2"], upstreamJobs: ["schema.stage"] },
  ]);
  assert.equal(verifiedOnce({ jobs: [job("schema.stage", "migrate.verify")] }).jobs.length, 1);
});
