# Changelog

All notable changes to DCP-JS are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [Unreleased]

### Added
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
