# Developing DCP-JS

This document describes the architecture, repository layout, build and test
workflow, CI/CD, release process and documentation maintenance for DCP-JS.

## Architecture

DCP-JS is a TypeScript library compiled with `target: ES5` and `lib: ["ES5"]`
to JavaScript that runs in older browsers, modern browsers, Node.js, Bun,
Deno and other JavaScript runtimes.

1. **Everything is a bit stream.** Values implement `BitStreamSerializable`;
   codecs implement `BitStreamCodec<H>` with `encodeTo(output, input, hint)` and
   `decodeFrom(input, output, hint)`.
2. **One streaming contract.** Caller-provided `BitInputStream` and
   `BitOutputStream` instances carry the data. Byte codecs add convenience
   `encode(data, hint)` / `decode(data, hint)` methods for in-memory use.
3. **Portable core, no runtime dependencies.** The bundle uses no Node
   built-ins, `Buffer`, `TextEncoder`, `BigInt` or ES2015+ APIs. `Uint8Array`
   and `DataView` are the only binary primitives. Pure-JS helpers provide
   arbitrary-precision integer/bit storage and Java-compatible rounding.

### Layer map

```text
src/bit/          Bit, BitBuffer, metrics, codec contracts, BitStreamCodecSupport
src/io/           BitInputStream/BitOutputStream and byte-array/mock streams
src/entropy/      EntropyUtil, entropy models and latent codecs
src/primitives/   integer codes, Decimal, BigDecimal, BigInteger, BigUnsignedInteger
src/codec/        prefix support, statistical, dictionary and columnar codecs
src/util/         numeric, bit, ZigZag and Mix64 helpers
src/array/        Array, IndexedArray, SparseArray
src/object/       MapSerDe, ObjectSerDe
src/iterator/     Interleaving, Slurm and ZigZag iterators
src/symbol/       Symbol, tries, SymbolTable, SymbolSequenceCodec
src/succinct/     RankSelectBitVector, WaveletTree, CompressedQuerySupport
src/transform/    BitStreamTransform, ChainedBitStreamCodec, TransformGraphCodec
src/integrity/    Crc, Sha256
src/signal/       FFT, DCT, DWT, MDCT, Hadamard
src/lossy/        quantization, sketches, tensor-train and KV-cache primitives
src/specialized/  predictors, filters, chunkers and time-series primitives
src/graphics/     Morton3D, quaternions, octahedral normals, splats, meshes
src/video/        temporal latent conditioning and film-grain side channel
src/audio/        factorized/semantic RVQ and sinusoidal vocoder
src/radio/        APRS Base-91, FT8 CRC/LDPC and XOR fountain coding
examples/         runnable examples, fixtures and fixture-backed tests
site/             GitHub Pages documentation and TypeDoc API output
scripts/          build, staging and documentation helpers
test/             Node test-runner tests (ESM, CJS, UMD, runtime smoke)
```

## Build and test

```sh
npm ci
npm run build             # ESM, CommonJS, UMD and TypeScript declarations
npm test                  # build and run all Node tests
npm run test:coverage     # c8 coverage gate (97% lines, 94% branches, 97% functions)
npm run typecheck
npm run docs:site         # TypeDoc API + UMD bundle for the Pages site
```

Current coverage is 97.15% lines, 95.18% branches and 97.25% functions across 250 tests. Tests cover Node ESM,
CommonJS, the UMD browser global in a clean `vm` context and direct runtime
smoke tests. CI runs Node 18, 20, 22, 24 and 26 plus Bun and Deno.

## CI/CD

- `.github/workflows/ci.yml` runs on pushes to `main`/`develop`, pull requests
  and manual dispatch: Node 18–26 tests, Bun, Deno, coverage gate and UMD/CJS
  runtime smoke tests.
- `.github/workflows/release.yml` runs on `v*.*.*` tags and manual dispatch:
  tests with coverage, builds/packs the npm tarball, copies the ES5 UMD bundle
  (`dcp.js` + source map), generates `checksums.txt`, publishes
  `@DataCompressionPrimitives/dcp-js` to GitHub Packages (skipping when the
  version already exists) and creates the GitHub Release with all assets.
- `.github/workflows/pages.yml` builds TypeDoc and the Jekyll site and deploys
  it to GitHub Pages on `main` pushes, version tags and manual dispatch. The
  `github-pages` environment allows `main` and `v*.*.*` tag deployments.

## Branching and release workflow

DCP-JS follows the same flow as DCP-Java:

1. Create/switch to `develop` and implement changes there. Do not commit
   directly to `main` during development.
2. Push `develop` and wait for CI (Node matrix, Bun, Deno, coverage) to pass.
3. When preparing a release, update the version in `package.json`, `README.md`,
   `site/` docs and `CHANGELOG.md`.
4. Run `npm run typecheck`, `npm run test:coverage`, `npm run docs:site`.
5. Optionally squash the release history on `develop` with the version in the
   commit message, then force-push `develop`:
   ```sh
   git push --force-with-lease origin develop
   ```
6. Fast-forward (or force-update) `main` to the validated `develop` commit and
   push `main`:
   ```sh
   git checkout main && git merge --ff-only develop && git push origin main
   ```
7. Tag the release on `main` and push the tag:
   ```sh
   git tag -a vX.Y.Z -m "dcp-js X.Y.Z"
   git push origin vX.Y.Z
   ```
8. Watch CI, Pages and Release workflows. Verify:
   - GitHub Release assets: `dcp-js-X.Y.Z.tgz`, `dcp.js`, `dcp.js.map`,
     `checksums.txt`
   - GitHub Packages version `@DataCompressionPrimitives/dcp-js@X.Y.Z`
   - Documentation site and `/api/`, `/umd/dcp.js`
9. Search for stale version strings and update the site/README as needed.

Never force-push `main` without first validating the same commit on `develop`
unless recovering from a release mistake.

## Publishing and consuming

- Registry: GitHub Packages `https://npm.pkg.github.com` (no npmjs publishing).
- Scoped package: `@DataCompressionPrimitives/dcp-js`.
- Release tarball keeps the unscoped package name `dcp-js`.
- Consumers need `.npmrc` configuration:
  ```ini
  @DataCompressionPrimitives:registry=https://npm.pkg.github.com
  //npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}
  ```
- `unpkg` and `jsDelivr` only serve the official npmjs registry and therefore do
  not serve DCP-JS; the UMD bundle is served from GitHub Pages and GitHub
  Releases.

## Documentation maintenance

- Update `README.md` for public APIs, install/registry instructions, quick
  start examples, feature lists and release names.
- Update `site/index.md`, `site/install.md`, `site/develop.md` and
  `site/implementations.md` when features, compatibility or workflow change.
- Keep JSDoc/TSDoc comments on exported APIs current; TypeDoc is generated by
  `npm run docs:api`.
- Update `CHANGELOG.md` under `[Unreleased]` for every user-visible change.

## Scope and known limitations

- Java 64-bit/primitives beyond JavaScript safe integer range use pure-JS
  arbitrary-precision helpers where implemented; fixed-width helpers document
  their safe-integer widths.
- Full parity with DCP-Java is in progress; see `site/implementations.md` for
  the current status table.
