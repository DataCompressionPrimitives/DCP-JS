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
  validateIndexRange
} from "./bit/bit_stream_codec_support.js";
export { PrefixNode, PrefixCodecSupport } from "./codec/prefix_codec_support.js";
export { HuffmanCodec, normalizeBytes, utf8Encode } from "./codec/huffman_codec.js";
export {
  ProgressiveHint,
  UNBOUNDED_BITS,
  UNBOUNDED_QUALITY_LAYER
} from "./progressive_hint.js";
export type { ProgressiveHintOptions } from "./progressive_hint.js";
export type { BitStreamSerializable, BitStreamCodec, BufferingBitStreamCodec, ByteCodec } from "./bit/codec.js";
