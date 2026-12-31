export { VERSION } from "./version.js";
export {
  BITS_IN_A_BYTE,
  BITS_IN_A_SHORT,
  BYTES_IN_A_SHORT,
  BITS_IN_AN_INT,
  BYTES_IN_AN_INT,
  BITS_IN_A_LONG,
  BYTES_IN_A_LONG,
  BYTES_IN_A_INTEGER,
  BITS_IN_A_INTEGER,
  BYTES_IN_A_SEGMENT,
  BITS_IN_A_SEGMENT,
  SYMBOL_COUNT,
  MAXIMUM_SYMBOL_VALUE,
  BYTES_IN_A_BUFFER,
  BITS_IN_A_BUFFER,
  INTEGER_MAX_VALUE,
  INTEGER_MIN_VALUE
} from "./constants.js";
export {
  DCPError,
  InvalidArgumentError,
  IndexOutOfBoundsError,
  InvalidStateError,
  invalidArgument,
  indexOutOfBounds,
  invalidState
} from "./errors.js";
export { Bit } from "./bit/bit.js";
export { BitBuffer, BitBufferIterator } from "./bit/bit_buffer.js";
export { BitStreamMetrics } from "./bit/metrics.js";
export { BitInputStream } from "./io/bit_input_stream.js";
export { BitOutputStream } from "./io/bit_output_stream.js";
export { ByteArrayBitInputStream } from "./io/impl/byte_array_bit_input_stream.js";
export { ByteArrayBitOutputStream } from "./io/impl/byte_array_bit_output_stream.js";
export { MockBitInputStream } from "./io/impl/mock_bit_input_stream.js";
export { MockBitOutputStream } from "./io/impl/mock_bit_output_stream.js";
export { UnsignedInteger, SAFE_INTEGER_BITS } from "./primitives/unsigned_integer.js";
export {
  checkedIntLength,
  readBytes,
  writeBytes,
  writeUnsigned,
  readUnsigned,
  writeUnsignedLong,
  readUnsignedLong,
  writeInt,
  readInt,
  writeLittleEndian,
  readLittleEndian,
  validateRange,
  validateIndexRange,
  writeSigned,
  readSigned,
  validateFixedWidth,
  writeFixedWidth,
  readFixedWidth,
  writeFixedWidthValues,
  readFixedWidthValues,
  writeDouble,
  readDouble,
  writeDoubles,
  readDoubles
} from "./bit/bit_stream_codec_support.js";
export { PrefixNode, PrefixCodecSupport } from "./codec/prefix_codec_support.js";
export { HuffmanCodec, normalizeBytes, utf8Encode } from "./codec/huffman_codec.js";
export { UnsignedInteger as UnsignedIntegerPrimitive } from "./primitives/unsigned_integer.js";
export {
  DCPBoolean,
  DCPBoolean as Boolean,
  Integer,
  VarUnsignedInteger,
  Base128Varint,
  UnaryInteger,
  CommaInteger,
  EliasDeltaInteger,
  EliasGammaInteger,
  EliasOmegaInteger,
  GolombInteger,
  GammaGolombInteger,
  RiceInteger,
  ExponentialGolombInteger,
  FibonacciInteger,
  EvenRodehInteger,
  LevensteinInteger,
  TabooInteger,
  EscapeInteger,
  StartStopInteger,
  AdaptiveRiceInteger
} from "./primitives/index.js";
export { GolombUtil } from "./primitives/golomb_util.js";
export { BigUnsignedInteger, parseUnsignedDecimalBits, bitsToUnsignedDecimal, bitLengthOfBits } from "./primitives/big_unsigned_integer.js";
export type { BigBits } from "./primitives/big_unsigned_integer.js";
export { BigInteger } from "./primitives/big_integer.js";
export { BigDecimal, decimalToPlainString } from "./primitives/big_decimal.js";
export { Decimal, DecimalFormat, DecimalIntegral, IntegralDecimal } from "./primitives/decimal.js";
export { EntropyUtil } from "./entropy/entropy_util.js";
export { BitUtil } from "./util/bit_util.js";
export { ZigZagUtil } from "./util/zig_zag_util.js";
export {
  javaRound,
  truncDiv,
  truncMod,
  isInteger,
  isSafeInteger,
  assertSafeInteger,
  toInt32,
  toUint32,
  uint32Hex,
  pow2,
  safeMultiply
} from "./util/numeric.js";

export {
  ProgressiveHint,
  UNBOUNDED_BITS,
  UNBOUNDED_QUALITY_LAYER
} from "./progressive_hint.js";
export type { ProgressiveHintOptions } from "./progressive_hint.js";
export type { BitStreamSerializable, BitStreamCodec, BufferingBitStreamCodec, ByteCodec } from "./bit/codec.js";

// Phase 2 exports: entropy
export { AdaptiveFrequencyModel } from "./entropy/adaptive_frequency_model.js";
export { AnsFrequencyTable } from "./entropy/ans_frequency_table.js";
export { ArithmeticCodingEngine } from "./entropy/arithmetic_coding_engine.js";
export type { LatentEntropyModel } from "./entropy/latent_entropy_model.js";
export { LaplaceLatentEntropyModel } from "./entropy/laplace_latent_entropy_model.js";
export { LatentHyperprior } from "./entropy/latent_hyperprior.js";
export { LatentResidualCodec } from "./entropy/latent_residual_codec.js";

// Phase 2 exports: codecs
export { AdaptiveHuffmanCodec } from "./codec/adaptive_huffman_codec.js";
export { CanonicalHuffman, CanonicalHuffmanTable, CanonicalHuffmanNode } from "./codec/canonical_huffman.js";
export { CanonicalHuffmanCodec } from "./codec/canonical_huffman_codec.js";
export { ShannonFanoCodec } from "./codec/shannon_fano_codec.js";
export { TunstallCodec } from "./codec/tunstall_codec.js";
export { BurrowsWheelerCodec, BurrowsWheelerResult } from "./codec/burrows_wheeler_codec.js";
export { TokenArithmeticCodec, TokenArithmeticHint } from "./codec/token_arithmetic_codec.js";
export type { TokenDistribution } from "./codec/token_arithmetic_codec.js";
export { ArithmeticCodec } from "./codec/arithmetic_codec.js";
export { RangeCodec } from "./codec/range_codec.js";
export { AnsCodec, decodeAnsStream } from "./codec/ans_codec.js";
export { InterleavedAnsCodec } from "./codec/interleaved_ans_codec.js";
export { TansCodec } from "./codec/tans_codec.js";
export type { TansSpreadMode } from "./codec/tans_codec.js";
export { AcbCodec } from "./codec/acb_codec.js";
export { CabacCodec } from "./codec/cabac_codec.js";
export { DmcCodec } from "./codec/dmc_codec.js";
export { CtwCodec } from "./codec/ctw_codec.js";
export { PpmCodec } from "./codec/ppm_codec.js";
export { NgramCodec } from "./codec/ngram_codec.js";
export { RunLengthCodec } from "./codec/run_length_codec.js";
export { MoveToFrontCodec } from "./codec/move_to_front_codec.js";
export { BpeCodec } from "./codec/bpe_codec.js";
export { Lz77MatchFinder, Lz77Match } from "./codec/lz77_match_finder.js";
export { LzCodec } from "./codec/lz_codec.js";
export { LzwCodec } from "./codec/lzw_codec.js";
export { SnappyCodec } from "./codec/snappy_codec.js";
export { ZstandardCodec } from "./codec/zstandard_codec.js";
export { BrotliCodec } from "./codec/brotli_codec.js";
export { DeltaCodec } from "./codec/delta_codec.js";
export { StreamDeltaEncoder } from "./codec/stream_delta_encoder.js";
export { AlpCodec } from "./codec/alp_codec.js";
export { FsstCodec } from "./codec/fsst_codec.js";
export { FrameOfReference } from "./codec/frame_of_reference.js";
export { ByteStreamSplit } from "./codec/byte_stream_split.js";
export { RoaringBitmap } from "./codec/roaring_bitmap.js";
export { SharedDictionaryHint } from "./codec/shared_dictionary_hint.js";
export { DcbCodec } from "./codec/dcb_codec.js";
export { DczCodec } from "./codec/dcz_codec.js";
export { DictionaryTransportSupport } from "./codec/dictionary_transport_support.js";
export { DictionaryCodecSupport } from "./codec/dictionary_codec_support.js";
export { base64Encode, base64Decode, copyBytes, concatBytes, bytesEqual } from "./codec/codec_support.js";

// Phase 2 exports: containers, symbols, succinct, transforms and integrity
export { DCPArray, ArrayIterator, IndexedArray, SparseArray, SparseArraySupport } from "./array/index.js";
export type { ArrayEntry, ArrayList } from "./array/index.js";
export { MapSerDe, ObjectSerDe, encodeUtf8, decodeUtf8 } from "./object/index.js";
export type { MapEntry } from "./object/index.js";
export { InterleavingIterator, SlurmIterator, ZigZagIterator } from "./iterator/index.js";
export type { IteratorLike, IterableLike, InterleavingSource } from "./iterator/index.js";
export { Symbol as SymbolValue, SymbolMultiton, SymbolIterator, Trie, StringTrie, SymbolTable, SymbolSequenceCodec } from "./symbol/index.js";
export { RankSelectBitVector, WaveletTree, CompressedQuerySupport } from "./succinct/index.js";
export type { RoaringBitmapLike } from "./succinct/index.js";
export type { BitStreamTransform } from "./transform/index.js";
export { ChainedBitStreamCodec, TransformGraphCodec } from "./transform/index.js";
export { Crc, Sha256 } from "./integrity/index.js";

// Phase 3 exports: domain packages
export { DiscreteCosineTransform, DiscreteWaveletTransform, FastFourierTransform, HadamardTransform, ModifiedDiscreteCosineTransform } from "./signal/index.js";
export { BackgroundValueFinder, ColorFormatConvertor, ContentDefinedChunker, EventCameraQuadtree, IntraPredictor, KeyframeDecimator, LoopFilter, MotionPredictor, PerceptualWeights, PredictiveFilter, Quadtree, RollingHash, ShapeBinner, SymplecticIntegrator, TimeSeriesCodec, WaveGenerator, XorRollbackDelta } from "./specialized/index.js";
export { BandingTransformer, BloomFilterQuantizer, ClusteringTransformer, DifferentialTransformer, DimensionalSampler, DynamicRangeTransformer, EigenvalueSampler, ExponentialRangeTransformer, FractalTransformer, Format, GroupWiseQuantized, GroupWiseQuantizer, HyperLogLog, JohnsonLindenstraussSketch, KvCacheDeltaCodec, KvCacheDeltaHint, KvCacheDeltaResult, MatryoshkaVectorQuantizer, OrthogonalBlockFloatCodec, OrthogonalBlockFloatHint, OrthogonalBlockFloatResult, PeriodicWaveTransformer, PolynomialEquationQuantizer, RegressionTransformer, ScalarQuantizer, TensorTrainPacking, TensorTrainPackingCore, TopKSparseDeltaCodec, TopKSparseDeltaResult, VectorQuantizer } from "./lossy/index.js";
export type { GroupWiseQuantizerFormat } from "./lossy/index.js";
export { Morton3D, SmallestThreeQuaternion, SmallestThreeQuaternionTransform, OctahedralNormal, OctahedralNormalTransform, QuaternionSpline, GaussianSplatLod, SplatAttributeAtlas, MeshletClusterPage, TextureBlockTranscoder, TextureBlockFormat, VirtualTextureMipDelta, PoseSpaceDeformation, BlendshapeMask, MotionMatchingIndex, SphericalHarmonicProbe } from "./graphics/index.js";
export type { MortonCode, TextureBlockFormatName } from "./graphics/index.js";
export { FilmGrainSideChannel, LatentTemporalConditioner } from "./video/index.js";
export { FactorizedRvq, FactorizedRvqResult, FACTORIZED_RVQ_SKIP, SemanticAudioRvq, SemanticAudioRvqFrame, SEMANTIC_AUDIO_RVQ_SKIP_TOKEN, SinusoidalVocoder, SinusoidalVocoderSinusoid, SinusoidalVocoderFrame } from "./audio/index.js";
export { AprsBase91, Ft8CrcFrame, Ft8Ldpc, XorFountainCodec, XorFountainSymbol, XorFountainDecoder, XorFountainHint, XorFountainStreamCodec } from "./radio/index.js";
export { GAMMA, Mix64Util, mix, unitDouble, boundedInt, longBitsFromWords, toLongBits, addLongBits, subtractLongBits, xorLongBits, andLongBits, orLongBits, notLongBits, multiplyLongBits, shiftLeftLongBits, shiftRightUnsignedLongBits, numberOfLeadingZeros32, numberOfLeadingZerosLongBits, unsignedRemainderLongBits } from "./util/mix64_util.js";
export type { LongBits } from "./util/mix64_util.js";

// Phase 4 exports: remaining primitive/codec/stream classes
export { MorseCodec } from "./codec/morse_codec.js";
export { SmazCodec } from "./codec/smaz_codec.js";
export { VariableNameCodec } from "./codec/variable_name_codec.js";
export { VaricodeCodec } from "./codec/varicode_codec.js";
export { BoldiVignaInteger } from "./primitives/boldi_vigna_integer.js";
export { SeekableChunkCodec, SeekableChunkHint } from "./bit/seekable_chunk_codec.js";
export type { SeekableChunkCodecHint, SeekableChunkExecutor, ChunkTaskExecutor, ChunkTaskFunction, ChunkTaskHandle } from "./bit/seekable_chunk_codec.js";
export { ChannelBitInputStream } from "./io/impl/channel_bit_input_stream.js";
export type { ReadableByteChannel } from "./io/impl/channel_bit_input_stream.js";
export { ChannelBitOutputStream } from "./io/impl/channel_bit_output_stream.js";
export type { WritableByteChannel } from "./io/impl/channel_bit_output_stream.js";
