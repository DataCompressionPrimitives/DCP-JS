import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";

export { ProgressiveHint } from "../progressive_hint.js";
export type { ProgressiveHintOptions } from "../progressive_hint.js";

/** Contract for values serialized to and from DCP bit streams. */
export interface BitStreamSerializable<T extends BitStreamSerializable<T>> {
  readFrom(bitInputStream: BitInputStream): T;
  writeTo(bitOutputStream: BitOutputStream): void;
}

/** Streaming codec between a bit input stream and a bit output stream. */
export interface BitStreamCodec<H> {
  encodeTo(bitOutputStream: BitOutputStream, bitInputStream: BitInputStream, hint: H): void;
  decodeFrom(bitInputStream: BitInputStream, bitOutputStream: BitOutputStream, hint: H): void;
}

/** Marker interface for codecs that buffer their input during encoding. */
export interface BufferingBitStreamCodec {
  isBufferingCodec(): boolean;
}

/** Byte-oriented codec convenience contract. */
export interface ByteCodec {
  encode(data: Uint8Array | number[] | string, hint?: number | null): Uint8Array;
  decode(data: Uint8Array | number[] | string, hint?: number | null): Uint8Array;
}

export type { Bit, BitInputStream, BitOutputStream };
