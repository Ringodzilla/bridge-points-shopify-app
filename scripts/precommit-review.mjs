import { execFileSync, spawnSync } from "node:child_process";

function git(args, options = {}) {
  return execFileSync("git", args, {
    encoding: "utf8",
    stdio: options.stdio ?? ["ignore", "pipe", "pipe"],
  }).trim();
}

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit" });

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const stagedFiles = git(["diff", "--cached", "--name-status"]);

if (!stagedFiles) {
  console.log("pre-commit review: staged files are empty; skipping.");
  process.exit(0);
}

console.log("pre-commit review: staged changes");
console.log(stagedFiles);
console.log("");

run("git", ["diff", "--cached", "--check"]);

const lintableFiles = git([
  "diff",
  "--cached",
  "--name-only",
  "--diff-filter=ACMR",
  "--",
  "*.js",
  "*.jsx",
  "*.ts",
  "*.tsx",
])
  .split("\n")
  .filter(Boolean);

if (lintableFiles.length > 0) {
  run("npm", ["exec", "--", "eslint", "--no-cache", ...lintableFiles]);
}

console.log("pre-commit checks passed. Semantic review is handled in the PR.");
