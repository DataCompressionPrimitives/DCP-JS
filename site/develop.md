---
layout: default
title: Developing DCP-JS
---
# Developing DCP-JS

## Architecture

DCP-JS mirrors the DCP streaming model in TypeScript:

1. **Everything is a bit stream.** Values implement `BitStreamSerializable` and
   codecs implement `BitStreamCodec<H>`.
2. **One streaming contract.** `encodeTo(output, input, hint)` and
   `decodeFrom(input, output, hint)` move data between caller-provided bit
   streams; convenience `encode`/`decode` methods wrap in-memory byte arrays.
3. **Portable core.** Source compiles with `target: ES5` and `lib: ["ES5"]`.
   Runtime code avoids `BigInt`, `TextEncoder`, `Buffer`, Node built-ins and
   ES2015+ APIs so the UMD bundle works in older browsers.

## Repository layout

```text
src/bit/          Bit, BitBuffer, metrics, codec contracts, support helpers
src/io/           BitInputStream/BitOutputStream and impl streams
src/entropy/      EntropyUtil (entropy models next)
src/codec/        HuffmanCodec and prefix-code support
src/primitives/   fixed/variable integer codes, decimal, big integers
src/util/         numeric, bit, ZigZag and Mix64 helpers
test/             Node test-runner tests: ESM, CJS, UMD, runtime smoke
site/             GitHub Pages documentation and TypeDoc API output
scripts/          build, staging and documentation helpers
```

## Build outputs

| Command | Output |
|---|---|
| `npm run build` | `dist/esm`, `dist/cjs`, `dist/umd/dcp.js`, `dist/types` |
| `npm test` | Builds and runs all Node tests |
| `npm run test:coverage` | c8 gate: 97% lines, 94% branches, 97% functions (current: 97.12% / 95.06%) |
| `npm run docs:api` | TypeDoc HTML in `site/api` |
| `npm run docs:site` | Builds packages, TypeDoc and copies UMD into `site/umd` |
| `npm run pack:github` | Stages `@DataCompressionPrimitives/dcp-js` for GitHub Packages |

## CI/CD

- `.github/workflows/ci.yml` runs Node 18/20/22/24/26, Bun, Deno, a dedicated
  coverage job and the UMD/CommonJS/browser-global tests.
- `.github/workflows/release.yml` runs on `v*.*.*` tags: tests, packs the npm
  tarball, publishes to GitHub Packages with `GITHUB_TOKEN` (`packages: write`),
  writes `checksums.txt` and creates a GitHub Release with the tarball plus the
  UMD `dcp.js` asset.
- `.github/workflows/pages.yml` builds TypeDoc and the Jekyll site and deploys
  it to GitHub Pages at `https://datacompressionprimitives.github.io/DCP-JS/`.

## Release checklist

1. Update `package.json` version and `CHANGELOG.md`.
2. Run `npm run build`, `npm test`, and `npm run test:coverage`.
3. Commit, push `main`, then tag `vX.Y.Z` and push the tag.
4. Confirm CI, Release and Pages workflows pass; confirm the GitHub Release
   assets and GitHub Packages version.
