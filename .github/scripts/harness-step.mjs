#!/usr/bin/env node
// Runs commands from .harness.json, so CI, the /js-harness:done check and Claude's
// local stop gate always run exactly the same checks.
//   node .github/scripts/harness-step.mjs install         one named command
//   node .github/scripts/harness-step.mjs --done-gates    every command in `doneGates`
//        [--only a,b] [--skip a,b]                       … filtered by name
// A gate without a matching command is skipped, and so is one that isn't set up yet
// (e.g. typecheck with no tsconfig; see `requires`). --done-gates runs every gate, even
// after a failure, then exits non-zero if any failed.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";

// Keep in sync with PROFILES and DEFAULT_REQUIRES in the plugin's scripts/lib.mjs.
const DEFAULT_DONE_GATES = {
  full: ["lint", "typecheck", "test", "build", { command: "e2e", when: "ui" }, "audit"],
  lean: ["lint", "typecheck", "test"],
};
const DEFAULT_REQUIRES = {
  typecheck: ["tsconfig*.json"],
  lint: ["package.json"],
  test: ["package.json"],
  e2e: ["playwright.config.*"],
};

const config = JSON.parse(readFileSync(".harness.json", "utf8"));
const commands = config.commands ?? {};
const args = process.argv.slice(2);
let files; // project files, listed on first use
const skipped = new Set();
const list = (flag) => {
  const i = args.indexOf(flag);
  return i === -1 ? null : (args[i + 1] ?? "").split(",").filter(Boolean);
};

if (!args.includes("--done-gates")) {
  process.exit(run(args[0]));
}

const only = list("--only");
const skip = list("--skip") ?? [];
// `when` conditions (e.g. "ui") only narrow the local done check; CI runs every gate.
const gates = (config.doneGates ?? DEFAULT_DONE_GATES[config.profile] ?? DEFAULT_DONE_GATES.full)
  .map((g) => (typeof g === "string" ? g : g.command))
  .filter((name) => (!only || only.includes(name)) && !skip.includes(name));

const results = gates.map((name) => [name, run(name)]);
const failed = results.filter(([, code]) => code !== 0).map(([name]) => name);
const status = (name, code) => (skipped.has(name) ? "skipped" : code === 0 ? "ok" : "FAILED");
console.log(
  `\nGates: ${results.map(([name, code]) => `${name} ${status(name, code)}`).join(", ") || "none"}`
);
process.exit(failed.length ? 1 : 0);

function run(name) {
  const entry = commands[name];
  // A command is a string or { run, requires }.
  const cmd = typeof entry === "string" ? entry : entry?.run;
  if (!cmd) {
    console.log(`No "${name}" command in .harness.json — skipping.`);
    skipped.add(name);
    return 0;
  }
  const missing = (entry?.requires ?? DEFAULT_REQUIRES[name] ?? []).filter(
    (glob) => !projectFiles().some((f) => globToRegExp(glob).test(f))
  );
  if (missing.length) {
    console.log(`"${name}" isn't set up yet (no ${missing.join(", ")}) — skipping.`);
    skipped.add(name);
    return 0;
  }
  const group = process.env.GITHUB_ACTIONS === "true";
  console.log(group ? `::group::${name}: ${cmd}` : `$ ${cmd}`);
  const res = spawnSync(cmd, { shell: true, stdio: "inherit" });
  if (group) console.log("::endgroup::");
  return res.status ?? 1;
}

function projectFiles() {
  if (!files) {
    const res = spawnSync("git", ["ls-files", "-co", "--exclude-standard"], { encoding: "utf8" });
    files = res.status === 0 ? res.stdout.split("\n").filter(Boolean) : readdirSync(".");
  }
  return files;
}

/** Minimal glob → RegExp (**, *, ?); a glob without a slash matches anywhere, like .gitignore. */
function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      i++;
      if (glob[i + 1] === "/") {
        i++;
        re += "(?:.*/)?";
      } else re += ".*";
    } else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^$()|[\]\\{}]/g, "\\$&");
  }
  return glob.includes("/") ? new RegExp(`^${re}$`) : new RegExp(`(?:^|/)${re}$`);
}
