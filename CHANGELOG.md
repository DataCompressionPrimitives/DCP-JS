# Changelog

All notable changes to DCP-JS are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [0.3.0] - 2026

### Added
- Complete fixture-backed examples ported from the Java reference: DNA,
  PNG decode/write, JPEG, JPEG 2000, LVQ, MP3 audio, MP4/VVC/next-gen video,
  audio/radio, shared-dictionary telemetry, codec showcase, teapot mesh/splat/
  graph/fountain, event-camera Morton, tensor-train and SIREN.
- Public dataset fixtures copied to `examples/resources/public/`, with
  attribution README.
- Example TypeScript compilation to `dist/examples` and fixture-backed tests
  under `test/examples_*.test.ts`; all 250 tests pass.

## [0.2.0] - 2026

### Added
- Complete TypeScript port of the remaining DCP library surface: entropy
  models, all statistical and dictionary/columnar codecs, containers,
  symbols/tries, succinct structures, transforms, integrity and the signal,
  lossy, specialized, graphics, video, audio and radio packages.
- Missing library classes: Morse/Smaz/Varicode/VariableName codecs,
  `BoldiVignaInteger`, `SeekableChunkCodec`, and runtime-neutral
  `ChannelBitInputStream`/`ChannelBitOutputStream` adapters.
- `Mix64Util` exact pure-JS 64-bit helpers with no native `BigInt` dependency.
- All `scripts/` and `test/` sources are now TypeScript compiled to
  `build/scripts` and `build/test`; `rollup.config.ts` moved under `scripts/`.
- 214 tests at 97.12% lines, 95.06% branches and 97.09% functions coverage.
- Sizeable test coverage for Java wire-format vectors across entropy, codecs,
  containers and all domain packages.

### Changed
- README, DEVELOP, CHANGELOG and documentation site updated to describe the
  full library surface, TypeScript-only tooling, and the develop-first release
  workflow (`develop` ? validated build ? squash/version ? `develop`/`main` ?
  release tag).
- `github-pages` environment now allows `v*.*.*` tag deployments; Pages deploys
  from `main` and tags.

### Fixed
- TypeScript test compilation now rewrites relative `dist` imports for the
  compiled test output; runtime smoke tests run as TypeScript on Bun/Deno and
  compiled JavaScript on Node.


### Added
- Phase 1: all non-decimal integer primitives, `Decimal`/`BigDecimal`/
  `BigInteger`/`BigUnsignedInteger`, `EntropyUtil`, `BitUtil`, `ZigZagUtil`,
  numeric helpers and expanded `BitStreamCodecSupport` helpers.
- Expanded test suite to 68 tests; coverage is now 98.92% lines / 98.07%
  branches with the existing 97/94 gate.
- GitHub Packages npm publication as `@DataCompressionPrimitives/dcp-js`
  (`npm.pkg.github.com`) via the release workflow, alongside the unscoped
  npm-compatible release tarball.
- Documentation website (`site/`) with a custom layout, installation,
  development, implementation-status and license pages, plus TypeDoc API
  reference generated to `site/api` and deployed by `.github/workflows/pages.yml`.
- Release workflow now attaches the ES5 UMD `dcp.js` browser bundle and source
  map to GitHub Releases alongside the npm tarball and checksums.

### Changed
- README now documents GitHub Packages registry configuration, release tarball
  installation, local build/pack/publish, and browser usage. Removed the
  `unpkg`/`jsDelivr` package fields and instructions because those services only
  serve the official npmjs registry; the UMD bundle is served from GitHub Pages
  and GitHub Releases instead.

## [0.1.0] - 2026

### Added

- Initial TypeScript project scaffold with dual ESM/CommonJS builds, an ES5 UMD
  browser bundle, declaration files and a Node test suite.
- Core bit primitives and streams: `Bit`, `BitBuffer`, `BitStreamMetrics`,
  `BitInputStream`, `BitOutputStream`, `ByteArrayBitInputStream`,
  `ByteArrayBitOutputStream`, `MockBitInputStream`, `MockBitOutputStream`.
- `ProgressiveHint`, core codec interfaces and DCP error classes.
- CI matrix for Node 18–26, Bun, and Deno, plus UMD/CommonJS smoke tests.
