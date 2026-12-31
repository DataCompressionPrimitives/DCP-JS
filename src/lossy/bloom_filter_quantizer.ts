import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { Bit } from "../bit/bit.js";
import { InvalidArgumentError } from "../errors.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import {
  GAMMA,
  LongBits,
  addLongBits,
  multiplyLongBits,
  shiftRightUnsignedLongBits,
  toLongBits,
  unsignedRemainderLongBits,
  xorLongBits
} from "../util/mix64_util.js";
import { requireInput, requireOutput } from "./lossy_support.js";

const MURMUR_MULTIPLIER: LongBits = { hi: 0xff51afd7, lo: 0xed558ccd };

/** Bloom filter membership quantizer with serde of its bit table. */
export class BloomFilterQuantizer {
  private readonly bitCountValue: number;
  private readonly hashCountValue: number;
  private readonly bitsValue: Uint8Array;

  /** Creates a Bloom filter with the requested bit and hash counts. */
  constructor(bitCount: number, hashCount: number) {
    if (bitCount < 1) {
      throw new InvalidArgumentError("Bit count must be positive: " + bitCount);
    }
    if (hashCount < 1) {
      throw new InvalidArgumentError("Hash count must be positive: " + hashCount);
    }
    this.bitCountValue = bitCount;
    this.hashCountValue = hashCount;
    this.bitsValue = new Uint8Array(Math.floor((bitCount + 7) / 8));
  }

  private static position(value: LongBits | number, hashIter: number, bitCount: number): number {
    const offset = multiplyLongBits(GAMMA, toLongBits(hashIter + 1));
    let mixed = addLongBits(toLongBits(value), offset);
    mixed = xorLongBits(mixed, shiftRightUnsignedLongBits(mixed, 33));
    mixed = multiplyLongBits(mixed, MURMUR_MULTIPLIER);
    mixed = xorLongBits(mixed, shiftRightUnsignedLongBits(mixed, 33));
    return unsignedRemainderLongBits(mixed, bitCount);
  }

  /** Adds a 64-bit value (safe integer or LongBits) to the filter. */
  public add(value: LongBits | number): void {
    for (let hashIter = 0; hashIter < this.hashCountValue; hashIter++) {
      const position = BloomFilterQuantizer.position(value, hashIter, this.bitCountValue);
      const index = position >>> 3;
      this.bitsValue[index] = this.bitsValue[index] | (1 << (position & 7));
    }
  }

  /** Returns true when all hashed positions of the value are set. */
  public mightContain(value: LongBits | number): boolean {
    for (let hashIter = 0; hashIter < this.hashCountValue; hashIter++) {
      const position = BloomFilterQuantizer.position(value, hashIter, this.bitCountValue);
      if ((this.bitsValue[position >>> 3] & (1 << (position & 7))) === 0) {
        return false;
      }
    }
    return true;
  }

  /** Writes the bit count, hash count and bit table. */
  public writeTo(bitOutputStream: BitOutputStream | null | undefined): void {
    const out = requireOutput(bitOutputStream);
    new UnsignedInteger(this.bitCountValue, 32).writeTo(out);
    new UnsignedInteger(this.hashCountValue, 32).writeTo(out);
    for (let bitIndex = 0; bitIndex < this.bitCountValue; bitIndex++) {
      const bitValue = (this.bitsValue[bitIndex >>> 3] & (1 << (bitIndex & 7))) !== 0;
      out.writeBit(bitValue ? Bit.TRUE : Bit.FALSE);
    }
  }

  /** Reads a Bloom filter written by writeTo. */
  public static readFrom(bitInputStream: BitInputStream | null | undefined): BloomFilterQuantizer {
    const input = requireInput(bitInputStream);
    const bitCountLong = new UnsignedInteger(32).readFrom(input).value();
    const hashCountLong = new UnsignedInteger(32).readFrom(input).value();
    if (bitCountLong <= 0 || bitCountLong > 2147483647) {
      throw new InvalidArgumentError("Invalid Bloom filter bit count: " + bitCountLong);
    }
    if (hashCountLong <= 0 || hashCountLong > 2147483647) {
      throw new InvalidArgumentError("Invalid Bloom filter hash count: " + hashCountLong);
    }
    const bitCount = bitCountLong;
    const hashCount = hashCountLong;
    const decoded = new BloomFilterQuantizer(bitCount, hashCount);
    for (let bitIndex = 0; bitIndex < bitCount; bitIndex++) {
      if (input.readBit().value()) {
        const index = bitIndex >>> 3;
        decoded.bitsValue[index] = decoded.bitsValue[index] | (1 << (bitIndex & 7));
      }
    }
    return decoded;
  }

  /** Returns a defensive copy of the bit table bytes. */
  public bits(): Uint8Array {
    const copy = new Uint8Array(this.bitsValue.length);
    for (let index = 0; index < this.bitsValue.length; index++) {
      copy[index] = this.bitsValue[index];
    }
    return copy;
  }
}

export default BloomFilterQuantizer;
