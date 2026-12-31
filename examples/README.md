# DCP-JS examples

Runnable TypeScript examples and fixture-backed tests live in `examples/` and
`test/examples_*.test.ts`. Example source imports the library through the
`dcp-js` package entry, and fixture-backed tests read files from
`examples/resources/public/`.

## Inventory

| Example | TypeScript entry point | Notes |
|---|---|---|
| DNA | `DnaCompressionExample` | Real TP53 fragment `NM_000546.6:1-500`; DNA symbols via `SymbolMultiton`/`SymbolIterator` and `SymbolSequenceCodec` |
| PNG decode/write | `PngDecoder`, `PngWriter`, `PngDecodingExample` | Non-interlaced 8-bit grayscale/RGB/RGBA; CRC, filters and pure-JS zlib inflate/deflate |
| JPEG encode | `JpegEncoder`, `JpegEncodingExample` | Baseline grayscale JPEG with DCT, quantization, standard Huffman tables and bit stuffing |
| JPEG 2000 | `Jpeg2000Encoder`, `Jpeg2000Example` | Simplified `DCPJ2K` wavelet codec with CDF 9/7 lifting, quantization and range coding |
| LVQ image | `LvqImageExample` | Adaptive LVQ codebook and packed index stream |
| MP3 audio | `Mp3AudioExample` | Simplified 576-sample-granule DCT/quantization/range-coding pipeline; 8/16-bit PCM WAV reader |
| MP4 video | `Mp4BpFrameExample` | I/B/P GOP with motion prediction, LZ/range residuals and display/coding order |
| VVC video | `VvcFrameCodec`, `VvcFrameExample` | Simplified VVC-style intra frame with quadtree, prediction, DCT quantization and deblocking |
| Next-gen video | `NextGenVideoExample` | MP4 B/P + VVC intra with latent temporal conditioning, blended refresh and film grain |
| Audio/radio | `NextGenRadioAudioExample` | Factorized/semantic RVQ, progressive hints, sinusoidal vocoder, APRS Base-91, FT8 CRC/LDPC and XOR fountain |
| Shared-dictionary telemetry | `SharedDictionaryTelemetryExample` | Baseline dictionary + sparse residual frames through RFC 9842 DCZ/DCB framing |
| Codec showcase | `CodecShowcaseExample` | Core and extended byte codecs on synthetic/public payloads and fixture bytes |
| Teapot mesh | `TeapotMeshCompressionExample` | Utah teapot OBJ parse, Morton ordering and frame-of-reference compression |
| Teapot splat LOD | `TeapotSplatLodExample` | Teapot vertices as Gaussian splats: clusters, residuals and attribute atlas |
| Teapot graph | `TeapotGraphCompressionExample` | Composable graph compression on teapot faces: CSR adjacency and varints |
| Splat fountain LOD | `TeapotSplatFountainExample` | Teapot splat parents/residuals as progressive fountain symbols |
| Event-camera Morton | `EventCameraMortonExample` | Sparse event stream, 3D Morton ordering and quadtree timestamp deltas |
| Tensor-train coordinate | `TensorTrainCoordinateExample` | Quantized TT cores, packing and contraction queries |
| SIREN coordinate | `SirenCoordinateExample` | Quantized SIREN coordinate model training/evaluation |

Shared helpers: `examples/support.ts`, `examples/example_streams.ts`,
`examples/example_metrics.ts`, `examples/image_support.ts` and
`examples/video_support.ts`.

## Run and test

```sh
npm run build             # compiles dist/esm, dist/cjs, dist/examples and UMD
npm run test:compile      # compiles TypeScript tests to build/test
node build/scripts/run-tests.js
```

Fixture-backed tests run as part of `npm test` and `npm run test:coverage`.

## Public fixtures

Fixtures under `examples/resources/public/` mirror the other DCP
implementations: PNGSuite `basn2c08.png`, libjpeg-turbo `testorig.jpg`, OpenJPEG
`gray.j2k`, Google Speech Commands `bed.wav`, PhotoPrism `90rotation.mp4` and
`bbb_360p.vvc`, and the Utah teapot OBJ. See
`examples/resources/public/README.md` for attribution.

## Scope

Examples are realistic, testable DCP demonstrations rather than production
format SDKs: JPEG is baseline grayscale, JPEG 2000 is the simplified `DCPJ2K`
pipeline, PNG decoding covers non-interlaced 8-bit grayscale/RGB/RGBA, and
MP3/VVC/MP4 are simplified DCP pipelines using library primitives.
