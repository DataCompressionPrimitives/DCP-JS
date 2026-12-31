import { Bit } from "../bit/bit.js";
import { InvalidArgumentError, IndexOutOfBoundsError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { Sha256 } from "./sha256.js";
import { SharedDictionaryHint } from "./shared_dictionary_hint.js";
import type { BitStreamCodec } from "../bit/codec.js";

class PrefixedBitInputStream extends BitInputStream {
  private readonly prefix: Uint8Array;
  private prefixByte = 0;
  private prefixBit = 0;
  private readonly remainder: BitInputStream;

  constructor(prefix: Uint8Array, remainder: BitInputStream) {
    super();
    this.prefix = prefix;
    this.remainder = remainder;
  }

  public override readBit(): Bit {
    if (this.prefixByte < this.prefix.length) {
      const bit = (this.prefix[this.prefixByte] >>> (7 - this.prefixBit)) & 1;
      this.prefixBit++;
      if (this.prefixBit === 8) {
        this.prefixBit = 0;
        this.prefixByte++;
      }
      return bit !== 0 ? Bit.TRUE : Bit.FALSE;
    }
    return this.remainder.readBit();
  }

  public override readByte(): number {
    if (this.prefixBit === 0 && this.prefixByte < this.prefix.length) {
      return this.prefix[this.prefixByte++];
    }
    if (this.prefixByte < this.prefix.length) {
      let value = 0;
      for (let index = 0; index < 8; index++) {
        value = (value << 1) | this.readBit().intValue();
      }
      return value & 0xff;
    }
    return this.remainder.readByte();
  }

  public override readBytes(destination: Uint8Array, offset?: number, length?: number): void {
    const start = offset === undefined ? 0 : offset;
    const count = length === undefined ? destination.length - start : length;
    if (start < 0 || count < 0 || start + count > destination.length) {
      throw new IndexOutOfBoundsError("Invalid read range.");
    }
    let remaining = count;
    let destinationOffset = start;
    if (this.prefixBit === 0 && this.prefixByte < this.prefix.length) {
      const prefixCopy = Math.min(this.prefix.length - this.prefixByte, remaining);
      for (let index = 0; index < prefixCopy; index++) {
        destination[destinationOffset + index] = this.prefix[this.prefixByte + index];
      }
      this.prefixByte += prefixCopy;
      destinationOffset += prefixCopy;
      remaining -= prefixCopy;
    }
    while (remaining > 0 && this.prefixByte < this.prefix.length) {
      destination[destinationOffset] = this.readByte();
      destinationOffset++;
      remaining--;
    }
    if (remaining > 0) {
      this.remainder.readBytes(destination, destinationOffset, remaining);
    }
  }
}

/** Shared header, dictionary-prefix and verification logic for RFC 9842 codecs. */
export class DictionaryCodecSupport {
  private constructor() {}

  /** Writes magic and digest, then delegates dictionary-prefixed input encoding. */
  public static encode(
    output: BitOutputStream | null | undefined,
    input: BitInputStream | null | undefined,
    hint: SharedDictionaryHint | null | undefined,
    delegate: BitStreamCodec<number | null>,
    magic: ArrayLike<number>
  ): void {
    if (output === null || output === undefined || input === null || input === undefined) {
      throw new InvalidArgumentError("Output and input streams must not be null.");
    }
    DictionaryCodecSupport.validateHint(hint);
    const validHint = hint as SharedDictionaryHint;
    const totalLength = validHint.totalLength();
    for (let index = 0; index < magic.length; index++) {
      output.writeByte(magic[index] & 0xff);
    }
    const digest = validHint.digestInternal();
    output.writeBytes(digest, 0, digest.length);
    delegate.encodeTo(
      output,
      new PrefixedBitInputStream(validHint.dictionaryInternal(), input),
      totalLength
    );
  }

  /** Verifies magic and digest, delegates decoding and strips the dictionary prefix. */
  public static decode(
    input: BitInputStream | null | undefined,
    output: BitOutputStream | null | undefined,
    hint: SharedDictionaryHint | null | undefined,
    delegate: BitStreamCodec<number | null>,
    magic: ArrayLike<number>
  ): void {
    if (input === null || input === undefined || output === null || output === undefined) {
      throw new InvalidArgumentError("Input and output streams must not be null.");
    }
    DictionaryCodecSupport.validateHint(hint);
    const validHint = hint as SharedDictionaryHint;
    const actualMagic = new Uint8Array(magic.length);
    input.readBytes(actualMagic, 0, actualMagic.length);
    for (let index = 0; index < magic.length; index++) {
      if (actualMagic[index] !== (magic[index] & 0xff)) {
        throw new InvalidArgumentError("Invalid shared-dictionary stream magic.");
      }
    }
    const digest = new Uint8Array(Sha256.DIGEST_BYTES);
    input.readBytes(digest, 0, digest.length);
    if (!Sha256.matches(validHint.digestInternal(), digest)) {
      throw new InvalidArgumentError("Shared-dictionary SHA-256 digest mismatch.");
    }
    const totalLength = validHint.totalLength();
    const decodedOutput = new ByteArrayBitOutputStream();
    try {
      delegate.decodeFrom(input, decodedOutput, totalLength);
    } catch (error) {
      if (error instanceof InvalidArgumentError) throw error;
      throw new InvalidArgumentError("Shared-dictionary decoded prefix is truncated.");
    }
    const decoded = decodedOutput.toByteArray();
    const dictionary = validHint.dictionaryInternal();
    if (decoded.length < dictionary.length) {
      throw new InvalidArgumentError("Shared-dictionary decoded prefix is truncated.");
    }
    for (let index = 0; index < dictionary.length; index++) {
      if (decoded[index] !== dictionary[index]) {
        throw new InvalidArgumentError("Shared-dictionary decoded prefix does not match.");
      }
    }
    const contentLength = decoded.length - dictionary.length;
    if (contentLength !== validHint.contentLength()) {
      throw new InvalidArgumentError(
        "Shared-dictionary content length mismatch. Expected: " +
        validHint.contentLength() + " Actual: " + contentLength);
    }
    output.writeBytes(decoded, dictionary.length, contentLength);
  }

  private static validateHint(hint: SharedDictionaryHint | null | undefined): void {
    if (hint === null || hint === undefined) {
      throw new InvalidArgumentError("Shared-dictionary hint must not be null.");
    }
  }
}

export default DictionaryCodecSupport;
