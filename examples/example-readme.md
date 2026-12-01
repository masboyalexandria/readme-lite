# PredArena

[PITCH NEEDED: one sentence describing what this project does and who it is for]

[LINKS NEEDED: repository URL and/or homepage]

## Installation

```bash
pnpm install
```

This is a private package (`"private": true` in package.json) — it is not published to a registry; clone the repository and install dependencies as above.

## Usage

```bash
pnpm dev
pnpm start
```

- `pnpm dev` — `next dev`
- `pnpm start` — `next start`

Other scripts (from package.json):

- `pnpm build` — `next build`
- `pnpm lint` — `eslint`

## Features

Modules found in the codebase (exports detected by scan):

- `app/layout.tsx` — exports: `metadata`, `default`
- `app/page.tsx` — exports: `default`
- `src/lib/pm-amm-helpers.ts` — exports: `MarketState`, `marketState`, `SwapQuote`, `quoteSwap`, `minOutput`, `fetchMarkets`

## Project structure

```
app/
  favicon.ico
  globals.css
  layout.tsx
  page.tsx
public/
  file.svg
  globe.svg
  next.svg
  vercel.svg
  window.svg
src/
  lib/
    pm-amm-helpers.ts
eslint.config.mjs
next-env.d.ts
next.config.ts
package.json
pnpm-lock.yaml
pnpm-workspace.yaml
README.md
tsconfig.json
tsconfig.tsbuildinfo
```

## Configuration

No environment variables were detected in the code or in an `.env.example` file.

## Testing

[TESTS NEEDED: no test script or test files were found — add how to run the test suite, or state that there is none yet]

## Contributing

[CONTRIBUTING NEEDED: how should people report issues and submit changes?]

## License

[LICENSE NEEDED: no license file or license field was found — add one so others know how they may use this code]
