#!/usr/bin/env node
// README Lite — scan a repo and draft a README from real facts only.
//
// Usage:
//   node scripts/readme.mjs <repo-dir> [--out <dir>] [--name <display name>]
//
// Outputs (in --out dir, default: current directory):
//   readme-draft.md    — README draft built from facts found in the repo.
//                        Anything the repo does not prove is an explicit
//                        [BRACKETED PLACEHOLDER], never invented prose.
//   readme-report.json — facts found + 10-element completeness checklist
//                        scored against the generated draft.
//
// Zero dependencies. Node 22+. Deterministic: same repo in, same draft out.

import { readFile, writeFile, mkdir, readdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, join, resolve, relative, extname } from "node:path";

// ---------- args ----------
const args = process.argv.slice(2);
let repoDir = null;
let outDir = ".";
let displayName = null;
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--out") outDir = args[++i] || outDir;
  else if (a === "--name") displayName = (args[++i] || "").trim() || null;
  else if (a === "--help" || a === "-h") {
    console.log("Usage: node scripts/readme.mjs <repo-dir> [--out <dir>] [--name <display name>]");
    process.exit(0);
  } else if (!repoDir) repoDir = a;
}
if (!repoDir) {
  console.error("Usage: node scripts/readme.mjs <repo-dir> [--out <dir>] [--name <display name>]");
  process.exit(1);
}
repoDir = resolve(repoDir);
if (!existsSync(repoDir) || !(await stat(repoDir)).isDirectory()) {
  console.error(`Not a directory: ${repoDir}`);
  process.exit(2);
}

// ---------- helpers ----------
const EXCLUDE_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "out", ".next", ".turbo",
  "target", "__pycache__", ".venv", "venv", "coverage", ".cache", "vendor",
]);
const SOURCE_EXTS = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".py"]);

async function readText(p) {
  try { return await readFile(p, "utf8"); } catch { return null; }
}
async function listDir(p) {
  try { return await readdir(p, { withFileTypes: true }); } catch { return []; }
}
function titleCase(s) {
  return s.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim();
}
function firstMatch(text, re) {
  const m = text ? text.match(re) : null;
  return m ? m[1].trim() : null;
}

// ---------- package manifests ----------
const facts = {
  repoDir,
  name: null, description: null, version: null, private: false,
  scripts: {}, bin: null, engines: null, licenseField: null,
  repository: null, homepage: null,
  packageManager: null, installCommand: null, runPrefix: "npm run",
  entryPoints: [], modules: [], envVars: [], envSources: [],
  testCommand: null, testFiles: [],
  license: null, contributing: false,
  existingReadme: null, existingReadmeHeadings: [],
  structure: [], languages: [],
};

const pkgRaw = await readText(join(repoDir, "package.json"));
let pkg = null;
if (pkgRaw) {
  try { pkg = JSON.parse(pkgRaw); } catch { pkg = null; }
}
if (pkg) {
  facts.name = pkg.name || null;
  facts.description = (pkg.description || "").trim() || null;
  facts.version = pkg.version || null;
  facts.private = pkg.private === true;
  facts.scripts = pkg.scripts && typeof pkg.scripts === "object" ? pkg.scripts : {};
  facts.bin = pkg.bin || null;
  facts.engines = pkg.engines || null;
  facts.licenseField = typeof pkg.license === "string" ? pkg.license : null;
  facts.repository =
    typeof pkg.repository === "string" ? pkg.repository :
    pkg.repository && typeof pkg.repository.url === "string" ? pkg.repository.url : null;
  facts.homepage = pkg.homepage || null;
  if (pkg.packageManager) facts.packageManager = String(pkg.packageManager).split("@")[0];
  for (const key of ["main", "module", "types", "typings"]) {
    if (typeof pkg[key] === "string") facts.entryPoints.push(pkg[key]);
  }
  if (pkg.exports && typeof pkg.exports === "object") {
    const dot = pkg.exports["."];
    if (typeof dot === "string") facts.entryPoints.push(dot);
    else if (dot && typeof dot === "object") {
      for (const v of Object.values(dot)) if (typeof v === "string") facts.entryPoints.push(v);
    }
  }
  if (pkg.bin) {
    const bins = typeof pkg.bin === "string" ? [pkg.bin] : Object.values(pkg.bin);
    for (const b of bins) if (typeof b === "string") facts.entryPoints.push(b);
  }
}

const pyproject = await readText(join(repoDir, "pyproject.toml"));
if (pyproject) {
  facts.name = facts.name || firstMatch(pyproject, /^\s*name\s*=\s*"([^"]+)"/m);
  facts.description = facts.description || firstMatch(pyproject, /^\s*description\s*=\s*"([^"]+)"/m);
  facts.version = facts.version || firstMatch(pyproject, /^\s*version\s*=\s*"([^"]+)"/m);
}
const cargo = await readText(join(repoDir, "Cargo.toml"));
if (cargo) {
  facts.name = facts.name || firstMatch(cargo, /^\s*name\s*=\s*"([^"]+)"/m);
  facts.description = facts.description || firstMatch(cargo, /^\s*description\s*=\s*"([^"]+)"/m);
  facts.version = facts.version || firstMatch(cargo, /^\s*version\s*=\s*"([^"]+)"/m);
}

// ---------- package manager / install command ----------
const lockfiles = [
  ["pnpm-lock.yaml", "pnpm"], ["yarn.lock", "yarn"],
  ["bun.lockb", "bun"], ["bun.lock", "bun"], ["package-lock.json", "npm"],
];
if (!facts.packageManager) {
  for (const [file, pm] of lockfiles) {
    if (existsSync(join(repoDir, file))) { facts.packageManager = pm; break; }
  }
}
if (pkg) {
  const pm = facts.packageManager || "npm";
  facts.packageManager = pm;
  facts.installCommand = `${pm} install`;
  facts.runPrefix = pm === "npm" ? "npm run" : pm === "bun" ? "bun run" : pm;
} else if (pyproject) {
  facts.installCommand = existsSync(join(repoDir, "uv.lock")) ? "uv sync" : "pip install -e .";
  facts.runPrefix = "";
} else if (cargo) {
  facts.installCommand = "cargo build";
  facts.runPrefix = "";
}

// ---------- structure tree ----------
async function buildTree(dir, depth, prefix) {
  if (depth > 3) return;
  const entries = (await listDir(dir))
    .filter((e) => !EXCLUDE_DIRS.has(e.name) && !e.name.startsWith(".git"))
    .sort((a, b) => (a.isDirectory() === b.isDirectory() ? a.name.localeCompare(b.name) : a.isDirectory() ? -1 : 1))
    .slice(0, 40);
  for (const e of entries) {
    facts.structure.push(`${prefix}${e.name}${e.isDirectory() ? "/" : ""}`);
    if (e.isDirectory() && depth < 3) await buildTree(join(dir, e.name), depth + 1, prefix + "  ");
  }
}
await buildTree(repoDir, 1, "");

// ---------- source scan: modules/exports, env vars, tests ----------
const envSet = new Set();
const envSources = new Set();
async function scanSources(dir, depth) {
  if (depth > 4) return;
  for (const e of await listDir(dir)) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (!EXCLUDE_DIRS.has(e.name)) await scanSources(p, depth + 1);
      continue;
    }
    const rel = relative(repoDir, p);
    if (/\.(test|spec)\.[cm]?[jt]sx?$/.test(e.name) || /^test_.*\.py$/.test(e.name) || /_test\.py$/.test(e.name)) {
      facts.testFiles.push(rel);
    }
    if (!SOURCE_EXTS.has(extname(e.name))) continue;
    const text = await readText(p);
    if (!text) continue;
    // env var names only — values are never read or printed
    for (const m of text.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)) { envSet.add(m[1]); envSources.add(rel); }
    for (const m of text.matchAll(/import\.meta\.env\.([A-Z][A-Z0-9_]*)/g)) { envSet.add(m[1]); envSources.add(rel); }
    for (const m of text.matchAll(/os\.environ(?:\.get)?[\[(]\s*["']([A-Z][A-Z0-9_]*)["']/g)) { envSet.add(m[1]); envSources.add(rel); }
    // exports
    const exportsFound = [];
    if (extname(e.name) === ".py") {
      for (const m of text.matchAll(/^(?:def|class)\s+([A-Za-z_]\w*)/gm)) exportsFound.push(m[1]);
    } else {
      for (const m of text.matchAll(/export\s+(?:async\s+)?(?:function|const|let|var|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/g)) exportsFound.push(m[1]);
      for (const m of text.matchAll(/export\s*\{([^}]+)\}/g)) {
        for (const part of m[1].split(",")) {
          const name = part.trim().split(/\s+as\s+/).pop().trim();
          if (/^[A-Za-z_$][\w$]*$/.test(name)) exportsFound.push(name);
        }
      }
      if (/export\s+default/.test(text)) exportsFound.push("default");
    }
    const inSourceTree = /^(src|lib|app|packages)\//.test(rel) || !rel.includes("/");
    const isConfigFile = /\.config\.[cm]?[jt]sx?$/.test(e.name);
    if (exportsFound.length && inSourceTree && !isConfigFile && facts.modules.length < 25) {
      facts.modules.push({ path: rel, exports: [...new Set(exportsFound)].slice(0, 8) });
    }
  }
}
await scanSources(repoDir, 1);
facts.modules.sort((a, b) => a.path.localeCompare(b.path));
facts.testFiles.sort();

// .env.example keys (names only)
for (const envFile of [".env.example", ".env.sample", ".env.template"]) {
  const t = await readText(join(repoDir, envFile));
  if (!t) continue;
  for (const line of t.split("\n")) {
    const m = line.match(/^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=/);
    if (m) { envSet.add(m[1]); envSources.add(envFile); }
  }
}
facts.envVars = [...envSet].sort();
facts.envSources = [...envSources].sort();

// ---------- entry points fallback ----------
if (!facts.entryPoints.length) {
  for (const cand of ["src/index.ts", "src/index.tsx", "src/index.js", "src/index.mjs", "src/main.ts", "src/main.js", "index.js", "main.py", "src/main.py"]) {
    if (existsSync(join(repoDir, cand))) { facts.entryPoints.push(cand); break; }
  }
}
facts.entryPoints = [...new Set(facts.entryPoints)];

// ---------- tests ----------
if (facts.scripts.test) facts.testCommand = `${facts.runPrefix} test`.trim();
else if (cargo) facts.testCommand = "cargo test";
else if (pyproject && facts.testFiles.length) facts.testCommand = "pytest";

// ---------- license & contributing ----------
const topEntries = await listDir(repoDir);
const licenseFile = topEntries.find((e) => /^licen[cs]e(\..*)?$/i.test(e.name));
if (licenseFile) {
  const t = (await readText(join(repoDir, licenseFile.name))) || "";
  facts.license =
    /MIT License/i.test(t) ? "MIT" :
    /Apache License/i.test(t) ? "Apache-2.0" :
    /GNU GENERAL PUBLIC LICENSE/i.test(t) ? "GPL" :
    /BSD/i.test(t) ? "BSD" :
    /ISC License/i.test(t) ? "ISC" :
    /Mozilla Public License/i.test(t) ? "MPL-2.0" :
    `see ${licenseFile.name}`;
  facts.licenseFile = licenseFile.name;
} else if (facts.licenseField) {
  facts.license = facts.licenseField;
  facts.licenseFile = "package.json";
}
facts.contributing = topEntries.some((e) => /^contributing(\..*)?$/i.test(e.name)) ||
  existsSync(join(repoDir, ".github", "CONTRIBUTING.md"));

// ---------- existing README ----------
const readmeFile = topEntries.find((e) => /^readme(\..*)?$/i.test(e.name));
if (readmeFile) {
  facts.existingReadme = readmeFile.name;
  const t = (await readText(join(repoDir, readmeFile.name))) || "";
  facts.existingReadmeHeadings = [...t.matchAll(/^#{1,3}\s+(.+)$/gm)].map((m) => m[1].trim()).slice(0, 20);
}

// ---------- display name ----------
const rawName = (facts.name || basename(repoDir)).replace(/^@[^/]+\//, "");
const title = displayName || titleCase(rawName);

// ---------- completeness checklist (scored against the generated draft) ----------
const scriptNames = Object.keys(facts.scripts);
const usageScripts = scriptNames.filter((s) => ["dev", "start", "serve", "preview"].includes(s));
const hasLinks = Boolean(facts.repository || facts.homepage);
const checklist = [
  { element: "pitch", status: facts.description ? "present" : "placeholder",
    evidence: facts.description ? `description from manifest: "${facts.description}"` : "no description in package.json/pyproject/Cargo.toml" },
  { element: "install", status: facts.installCommand ? "present" : "missing",
    evidence: facts.installCommand ? `${facts.installCommand} (package manager: ${facts.packageManager || "detected"})` : "no package manifest found" },
  { element: "usage example", status: usageScripts.length || facts.bin ? "present" : "placeholder",
    evidence: facts.bin ? "bin entry in package.json" : usageScripts.length ? `scripts: ${usageScripts.join(", ")}` : "no dev/start script or bin found" },
  { element: "features", status: facts.modules.length ? "present" : "placeholder",
    evidence: facts.modules.length ? `${facts.modules.length} module(s) with exports found` : "no exported modules detected" },
  { element: "structure", status: facts.structure.length ? "present" : "missing",
    evidence: `${facts.structure.length} tree entries scanned` },
  { element: "config", status: "present",
    evidence: facts.envVars.length ? `${facts.envVars.length} env var name(s) documented` : "no env vars detected — section states this explicitly" },
  { element: "tests", status: facts.testCommand || facts.testFiles.length ? "present" : "placeholder",
    evidence: facts.testCommand ? `test command: ${facts.testCommand}` : facts.testFiles.length ? `${facts.testFiles.length} test file(s) found` : "no test script or test files found" },
  { element: "contributing", status: facts.contributing ? "present" : "placeholder",
    evidence: facts.contributing ? "CONTRIBUTING file present" : "no CONTRIBUTING file found" },
  { element: "license", status: facts.license ? "present" : "missing",
    evidence: facts.license ? `${facts.license} (${facts.licenseFile})` : "no LICENSE file or license field found" },
  { element: "badges/links", status: hasLinks ? "present" : "placeholder",
    evidence: hasLinks ? `repository/homepage in manifest` : "no repository or homepage URL in manifest" },
];
const presentCount = checklist.filter((c) => c.status === "present").length;
const score = { present: presentCount, total: checklist.length, percent: Math.round((presentCount / checklist.length) * 100) };

// ---------- generate draft ----------
const lines = [];
lines.push(`# ${title}`, "");
lines.push(facts.description || "[PITCH NEEDED: one sentence describing what this project does and who it is for]", "");

if (hasLinks) {
  const links = [];
  if (facts.repository) links.push(`[Repository](${facts.repository.replace(/^git\+/, "").replace(/\.git$/, "")})`);
  if (facts.homepage) links.push(`[Homepage](${facts.homepage})`);
  lines.push(links.join(" · "), "");
} else {
  lines.push("[LINKS NEEDED: repository URL and/or homepage]", "");
}

lines.push("## Installation", "");
if (facts.installCommand) {
  lines.push("```bash", facts.installCommand, "```", "");
  if (facts.private) lines.push("This is a private package (`\"private\": true` in package.json) — it is not published to a registry; clone the repository and install dependencies as above.", "");
  if (facts.engines) {
    const eng = Object.entries(facts.engines).map(([k, v]) => `${k} ${v}`).join(", ");
    lines.push(`Requires: ${eng} (from \`engines\` in package.json).`, "");
  }
} else {
  lines.push("[INSTALL NEEDED: no package manifest was found — add the real install steps]", "");
}

lines.push("## Usage", "");
if (facts.bin) {
  const binNames = typeof facts.bin === "string" ? [rawName] : Object.keys(facts.bin);
  lines.push("```bash", ...binNames.map((b) => `${b} --help`), "```", "");
}
if (usageScripts.length) {
  lines.push("```bash", ...usageScripts.map((s) => `${facts.runPrefix} ${s}`.trim()), "```", "");
  for (const s of usageScripts) lines.push(`- \`${facts.runPrefix} ${s}\` — \`${facts.scripts[s]}\``);
  lines.push("");
}
if (!facts.bin && !usageScripts.length) {
  lines.push("[USAGE NEEDED: add a runnable example — no dev/start script or CLI entry was found]", "");
}
const otherScripts = scriptNames.filter((s) => !usageScripts.includes(s) && s !== "test");
if (otherScripts.length) {
  lines.push("Other scripts (from package.json):", "");
  for (const s of otherScripts) lines.push(`- \`${facts.runPrefix} ${s}\` — \`${facts.scripts[s]}\``);
  lines.push("");
}

lines.push("## Features", "");
if (facts.modules.length) {
  lines.push("Modules found in the codebase (exports detected by scan):", "");
  for (const m of facts.modules) lines.push(`- \`${m.path}\` — exports: ${m.exports.map((e) => `\`${e}\``).join(", ")}`);
  lines.push("");
} else {
  lines.push("[FEATURES NEEDED: describe what the project does — no exported modules were detected by the scan]", "");
}

lines.push("## Project structure", "", "```", ...facts.structure, "```", "");
if (facts.entryPoints.length) {
  lines.push(`Entry point(s): ${facts.entryPoints.map((e) => `\`${e}\``).join(", ")}`, "");
}

lines.push("## Configuration", "");
if (facts.envVars.length) {
  lines.push("Environment variables used by the code (names only — set real values in your own `.env`, never commit secrets):", "");
  lines.push("| Variable | Required |", "| --- | --- |");
  for (const v of facts.envVars) lines.push(`| \`${v}\` | [set if needed] |`);
  lines.push("", `Detected in: ${facts.envSources.map((s) => `\`${s}\``).join(", ")}`, "");
} else {
  lines.push("No environment variables were detected in the code or in an `.env.example` file.", "");
}

lines.push("## Testing", "");
if (facts.testCommand) {
  lines.push("```bash", facts.testCommand, "```", "");
  if (facts.testFiles.length) lines.push(`Test files found: ${facts.testFiles.slice(0, 10).map((t) => `\`${t}\``).join(", ")}${facts.testFiles.length > 10 ? ` and ${facts.testFiles.length - 10} more` : ""}.`, "");
} else if (facts.testFiles.length) {
  lines.push(`Test files exist (${facts.testFiles.slice(0, 10).map((t) => `\`${t}\``).join(", ")}) but no test command was found in the manifest. [TEST COMMAND NEEDED]`, "");
} else {
  lines.push("[TESTS NEEDED: no test script or test files were found — add how to run the test suite, or state that there is none yet]", "");
}

lines.push("## Contributing", "");
lines.push(facts.contributing
  ? "See [CONTRIBUTING.md](CONTRIBUTING.md) for contribution guidelines."
  : "[CONTRIBUTING NEEDED: how should people report issues and submit changes?]", "");

lines.push("## License", "");
lines.push(facts.license
  ? facts.licenseFile && facts.licenseFile !== "package.json"
    ? `${facts.license} — see [${facts.licenseFile}](${facts.licenseFile}).`
    : `${facts.license} (declared in package.json).`
  : "[LICENSE NEEDED: no license file or license field was found — add one so others know how they may use this code]", "");

const draft = lines.join("\n");

// ---------- write outputs ----------
await mkdir(resolve(outDir), { recursive: true });
await writeFile(join(resolve(outDir), "readme-draft.md"), draft);
const report = {
  tool: "README Lite",
  repo: repoDir,
  title,
  facts: {
    name: facts.name, description: facts.description, version: facts.version,
    private: facts.private, packageManager: facts.packageManager,
    installCommand: facts.installCommand, scripts: facts.scripts,
    entryPoints: facts.entryPoints,
    modules: facts.modules,
    envVars: facts.envVars, envSources: facts.envSources,
    testCommand: facts.testCommand, testFiles: facts.testFiles,
    license: facts.license, licenseFile: facts.licenseFile || null,
    contributing: facts.contributing,
    repository: facts.repository, homepage: facts.homepage,
    existingReadme: facts.existingReadme,
    existingReadmeHeadings: facts.existingReadmeHeadings,
  },
  checklist,
  score,
  placeholders: checklist.filter((c) => c.status !== "present").map((c) => `${c.element} (${c.status})`),
  notes: [
    facts.existingReadme
      ? `Existing ${facts.existingReadme} found — this draft was written separately and did NOT overwrite it. Review and merge by hand.`
      : "No existing README found.",
    "Every fact above comes from files in the repo. Bracketed placeholders mark what the repo does not prove — fill them, never guess them.",
  ],
};
await writeFile(join(resolve(outDir), "readme-report.json"), JSON.stringify(report, null, 2) + "\n");

console.log(`README Lite: ${title} (${repoDir})`);
console.log(`Completeness: ${score.present}/${score.total} (${score.percent}%)`);
for (const c of checklist) console.log(`  [${c.status === "present" ? "x" : " "}] ${c.element} — ${c.evidence}`);
console.log(`Wrote: ${join(resolve(outDir), "readme-draft.md")}, ${join(resolve(outDir), "readme-report.json")}`);
