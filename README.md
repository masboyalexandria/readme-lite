<img src="logo.png" width="120" alt="README Lite logo">

# README Lite — Repo README in One Pass

**Point it at a repo and get a README drafted from real facts — correct install command for your package manager, real run scripts, modules with exports cited by path, env vars documented by name — scored against a 10-element completeness checklist, with every unprovable gap marked as an explicit placeholder instead of invented prose.**

**Free · Zero dependencies · Node 22+ · Fully local**

## Get it on Agensi (free)

README Lite is a free agent skill on Agensi — one-click install for Claude Code and other AI agents:

**👉 https://www.agensi.io/r/MASBOY?to=/creators/masboyalexandria**

Links to Agensi on this page are affiliate links — if you join through them, I earn a commission on purchases for 6 months at no extra cost to you.


*(The direct listing link will be added here as soon as the listing finishes review. This repo contains the full skill source — clone it and run it today.)*

## What it does

Most generated READMEs are template filler: "blazing fast", features that don't exist, `npm install` instructions for a pnpm repo, badges for services the project never used. README Lite works the other way around. It scans your actual repository first — manifest, lockfile, scripts, source modules, environment variables, license — and writes the README from what it finds. What it cannot prove, it marks: `[PITCH NEEDED: …]`, `[LICENSE NEEDED: …]`. You fill five honest placeholders instead of deleting twenty invented claims.

What the draft contains:

- **The correct install command** — package manager detected from the `packageManager` field or lockfile, so pnpm/yarn/bun repos are never told to run `npm install`. Private packages are documented as clone-and-install, not registry installs.
- **Real run commands** — your actual `dev`/`start`/`build` scripts with their real values, plus CLI usage from your `bin` entry when you have one.
- **A features list cited by path** — modules under `src/`, `lib/`, `app/` with their detected exports. Config files excluded. No feature is claimed that no file backs.
- **The real project tree** — depth-limited, build artifacts and `node_modules` excluded, entry points called out.
- **Configuration documented by name** — env vars from `.env.example` and code reads, in a table. Names only; values are never read, printed, or copied. When a repo uses no env vars, the section says exactly that.
- **Testing, contributing, license from real files** — test command and test files when they exist, license type detected from your `LICENSE` file's actual text. Missing pieces become placeholders with the reason they matter.
- **A completeness score** — 10 elements (pitch, install, usage example, features, structure, config, tests, contributing, license, badges/links), each scored present/placeholder/missing with the evidence in a JSON report. The placeholders are your to-do list; the score is never inflated with generic prose.

Hard rules baked into the skill: no invented facts, env names only, and it never overwrites an existing README — it writes a draft for you to review.

## Quick start

```sh
git clone https://github.com/masboyalexandria/readme-lite.git
cd readme-lite
node skills/readme-lite/scripts/readme.mjs <repo-dir> [--out <dir>] [--name <display name>]
```

Writes `readme-draft.md` and `readme-report.json`. Deterministic — same repo in, same draft out. No API key.

Try the bundled bare-repo example:

```sh
node skills/readme-lite/scripts/readme.mjs skills/readme-lite/examples/bare-repo
```

To use it as an agent skill, load `skills/readme-lite/SKILL.md` into your agent (Claude Code and other `SKILL.md`-compatible agents) — the agent runs the scan, reviews the draft against the score, and hands it over with the placeholders explained.

## Real example results

**Real-repo run — a Next.js app whose only README was the create-next-app template:**

- **Score: 5/10** — install, usage, features, structure, config present; pitch, tests, contributing, license, links placeholder
- Install detected as `pnpm install` (pnpm-lock.yaml + packageManager field), usage as `pnpm dev` / `pnpm start` with real script values (`next dev`, `next start`)
- 3 real modules with exports, including `src/lib/pm-amm-helpers.ts` (`MarketState`, `quoteSwap`, `minOutput`, `fetchMarkets`) — the project's actual core, found by scan
- Config section states plainly that no env vars were detected
- `[PITCH NEEDED]`, `[TESTS NEEDED]`, `[LICENSE NEEDED]` — the repo proves none of these, so the draft invents none of them

**Bare-repo run** (no README, no description, no license — bundled in `skills/readme-lite/examples/`): the draft still documents its real `npm run start`, its two modules' exports, and its `PORT` env var — five explicit placeholders mark the rest. Score 5/10.

## Honest limits

The scan reads files, it does not execute code — a broken script in `package.json` is documented as-is, so review before publishing. Export detection is regex-based and can miss dynamic exports; the Features list is a prunable starting point, not a full API reference. Monorepos: scan each package directory. The score measures presence of elements, not prose quality — a 6/10 draft with honest placeholders beats a padded 10/10.

## Pro version: Release Pack Pro ($12.99)

Documenting the repo is step one. **Release Pack Pro** takes it from there: split commits into a clean release, with the changelog and release notes generated from real git history. Find it on the creator profile: https://www.agensi.io/r/MASBOY?to=/creators/masboyalexandria

Pairs well with [Landing Page Builder](https://www.agensi.io/r/MASBOY?to=/skills/landing-page-builder-copy-design-in-one-file) ($12.74 deal, was $14.99) — turn the finished README's pitch and features into a one-file landing page: document the repo → ship the release → give it a public face.

## License

MIT — see [LICENSE](LICENSE). Free to use, fork, and ship.
