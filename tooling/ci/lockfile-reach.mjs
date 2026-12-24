#!/usr/bin/env node
// Which workspace packages a change to pnpm-lock.yaml reaches.
//
// The lockfile belongs to no component, so a change to it selects nothing: a
// new version of a library, a security fix included, would reach no service
// until something else changed there. Selecting everything instead would deploy
// the whole fleet each time one test gains a library. So this compares, for
// each workspace package, everything it resolves to before and after, and gives
// the package.json of those where that differs. The plan job adds them to the
// changed files. A change to the workspace's own tools or to its settings and
// overrides reaches every package.
//
// It runs before anything is installed, on Node.js alone, and reads the layout
// of lockfile version 9 line by line. Another version stops the plan.
//
//   node tooling/ci/lockfile-reach.mjs <old lockfile> <new lockfile>
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const bare = (s) => s.trim().replace(/^(['"])(.*)\1$/, "$2");

function parse(text) {
  if (!/^lockfileVersion: '9\./m.test(text)) throw new Error("tooling/ci/lockfile-reach.mjs reads lockfile version 9");
  const packages = new Map(); // directory → [name@version]
  const resolved = new Map(); // name@version → [name@version]
  let rest = ""; // settings, overrides and whatever else is said for all
  let section = "";
  let entry = [];
  let name = "";
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let m;
    if ((m = /^(\w+):/.exec(line))) section = m[1];
    if (section === "importers") {
      if ((m = /^ {2}(\S.*):$/.exec(line))) packages.set(bare(m[1]), (entry = []));
      else if ((m = /^ {6}(\S.*):$/.exec(line))) name = bare(m[1]);
      else if ((m = /^ {8}version: (.+)$/.exec(line))) entry.push(`${name}@${bare(m[1])}`);
    } else if (section === "snapshots") {
      if ((m = /^ {2}(\S.*?):(?: \{\})?$/.exec(line))) resolved.set(bare(m[1]), (entry = []));
      else if ((m = /^ {6}(\S.*?): (.+)$/.exec(line))) entry.push(`${bare(m[1])}@${bare(m[2])}`);
    } else if (section !== "packages") rest += `${line}\n`;
  }
  return { packages, resolved, rest };
}

/** Everything a package resolves to. Another workspace package is a link, and selects by its own files. */
function closure({ packages, resolved }, dir) {
  const seen = new Set();
  const next = [...(packages.get(dir) ?? [])];
  while (next.length) {
    const key = next.pop();
    if (seen.has(key) || key.includes("@link:")) continue;
    seen.add(key);
    // A library taken under another name is written `other: real@1.2.3`.
    next.push(...(resolved.get(key) ?? resolved.get(key.slice(key.indexOf("@", 1) + 1)) ?? []));
  }
  return [...seen].sort().join("\n");
}

/** The directories of the packages that a change from `before` to `after` reaches. */
export function reached(before, after) {
  const [a, b] = [parse(before), parse(after)];
  const everything = a.rest !== b.rest || closure(a, ".") !== closure(b, ".");
  return [...b.packages.keys()].filter((dir) => dir !== "." && (everything || closure(a, dir) !== closure(b, dir))).sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [before, after] = process.argv.slice(2).map((f) => readFileSync(f, "utf8"));
  for (const dir of reached(before, after)) console.log(`${dir}/package.json`);
}
