#!/usr/bin/env node
// Fails the plan when a component does not declare what it contains.
//
// `orun plan --changed` selects a component when a file under its own path
// changes, and then every component that has it in `dependsOn` with
// `input: true`. An edge without `input: true` only orders deploys: a change to
// packages/contracts then deploys nothing, and every service goes on running
// the old copy it was built with, while every check is green.
//
// So: whatever workspace package a component names in its package.json must be
// reachable from its component.yaml through `input: true` edges. It runs in the
// plan job, on every change, before anything is installed: Node.js alone.
//
//   node tooling/ci/check-inputs.mjs [root]
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** The name, path and dependencies of a component.yaml, or an error where it is written in another way. */
export function parseComponent(text, file) {
  const name = /^ {2}name:\s*(\S+)/m.exec(text)?.[1];
  const path = /^ {2}path:\s*(\S+)/m.exec(text)?.[1] ?? dirname(file);
  const lines = text.split("\n");
  const start = lines.findIndex((l) => /^ {2}dependsOn:/.test(l));
  const deps = [];
  if (start >= 0 && !/^ {2}dependsOn:\s*(\[\s*\])?\s*(#.*)?$/.test(lines[start])) throw new Error(`${file}: write dependsOn as a list, one item to a line`);
  for (const line of start < 0 ? [] : lines.slice(start + 1)) {
    if (/^ {0,3}[^\s#]/.test(line)) break;
    const item = /^ {4}- component:\s*(\S+)/.exec(line)?.[1];
    if (item) deps.push({ component: item, input: false });
    else if (/^ {4}-/.test(line)) throw new Error(`${file}: begin each dependsOn item with "- component:"`);
    else if (/^ {6}input:\s*true\b/.test(line)) deps.at(-1).input = true;
  }
  if (!name) throw new Error(`${file}: no name`);
  return { name, path, file, deps };
}

/** What is missing, as `{ from, to }`. `packageOf` gives a component's package.json by its path. */
export function missingInputs(components, packageOf) {
  const byName = new Map(components.map((c) => [c.name, c]));
  // A package belongs to the component in its directory. Two components may share one, as the parts of a test suite do.
  const owner = new Map();
  for (const c of components) {
    const pkg = packageOf(c.path)?.name;
    if (pkg && !owner.has(pkg)) owner.set(pkg, c);
  }
  const missing = [];
  for (const c of components) {
    const reached = new Set();
    const next = [c];
    while (next.length) {
      for (const d of next.pop().deps) {
        if (!d.input || reached.has(d.component)) continue;
        reached.add(d.component);
        const target = byName.get(d.component);
        if (target) next.push(target);
      }
    }
    const pkg = packageOf(c.path) ?? {};
    for (const name of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
      const target = owner.get(name);
      if (target && target.path !== c.path && !reached.has(target.name)) missing.push({ from: c, to: target.name });
    }
  }
  return missing;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.argv[2] ?? process.cwd();
  const read = (p) => readFileSync(join(root, p), "utf8");
  const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "*component.yaml"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
  // A test suite says what it runs on in `change.inputs`, which reaches further than its imports.
  const components = files.map((f) => parseComponent(read(f), f));
  const shipped = components.filter((c) => !c.file.startsWith("tests/"));
  const missing = missingInputs(shipped, (p) => (existsSync(join(root, p, "package.json")) ? JSON.parse(read(`${p}/package.json`)) : undefined));
  for (const { from, to } of missing) console.error(`::error file=${from.file}::${from.name} contains ${to}, but a change to ${to} would not deploy it. Add "- component: ${to}" with "input: true" to its dependsOn.`);
  if (missing.length) process.exit(1);
  console.log(`inputs: ${shipped.length} components declare every package they contain`);
}
