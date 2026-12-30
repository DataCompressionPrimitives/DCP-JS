---
layout: default
title: Implementations
---
# DCP-JS implementation status

DCP-JS is an active, incremental port of the Java reference implementation.
This page tracks the current status; the public API is exported from the
package root and documented in the [API Reference](api/).

| Area | Status | Notes |
|---|---|---|
| Core bit streams | Implemented | `Bit`, `BitBuffer`, `BitStreamMetrics`, byte-array and mock streams, errors |
| Core contracts | Implemented | `BitStreamCodec`, `BitStreamSerializable`, `ProgressiveHint` |
| Fixed-width integers | Partial | `UnsignedInteger` and `BitStreamCodecSupport` helpers (safe-integer widths) |
| Prefix codecs | Partial | `HuffmanCodec`, `PrefixCodecSupport`, `PrefixNode` |
| Variable-length integers | Planned | Elias, Golomb, Rice, Exponential Golomb, Fibonacci, Even-Rodeh, Levenshtein, Comma, Taboo, Escape, StartStop, Varint, Base-128, big integers |
| Statistical codecs | Planned | Canonical/adaptive Huffman, Shannon-Fano, Tunstall, Arithmetic, Range, ANS/tANS, ACB, CABAC, DMC, CTW, PPM, N-gram |
| Dictionary codecs | Planned | RLE, MTF, BPE, LZ77, LZW, Snappy, Zstandard, Brotli, BWT, Delta, ALP, FSST, Roaring |
| Containers and serializers | Planned | Arrays, sparse arrays, maps, objects, iterators, symbols, tries, succinct structures |
| Domain primitives | Planned | Entropy, integrity, transforms, signal, lossy, specialized, graphics, video, audio, radio |
| Runtime compatibility | Implemented | Node 18–26, Bun, Deno, ES5 UMD browsers, ESM and CommonJS |
