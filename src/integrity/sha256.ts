import { InvalidArgumentError, IndexOutOfBoundsError, InvalidStateError } from "../errors.js";
import { isInteger } from "../util/numeric.js";
import { BitInputStream } from "../io/bit_input_stream.js";

const K: number[] = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
];

function rotr(value: number, bits: number): number {
  return ((value >>> bits) | (value << (32 - bits))) >>> 0;
}

class Sha256Hasher {
  private readonly state: number[] = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ];
  private readonly buffer = new Uint8Array(64);
  private bufferLength = 0;
  private totalBytes = 0;

  public update(data: ArrayLike<number>, offset: number, length: number): void {
    this.totalBytes += length;
    let position = 0;
    if (this.bufferLength > 0) {
      const take = Math.min(64 - this.bufferLength, length - position);
      for (let index = 0; index < take; index++) {
        this.buffer[this.bufferLength++] = data[offset + position++] & 0xff;
      }
      if (this.bufferLength === 64) {
        this.processBlock(this.buffer, 0);
        this.bufferLength = 0;
      }
    }
    while (position + 64 <= length) {
      this.processBlock(data, offset + position);
      position += 64;
    }
    while (position < length) {
      this.buffer[this.bufferLength++] = data[offset + position++] & 0xff;
    }
  }

  private processBlock(data: ArrayLike<number>, offset: number): void {
    const w: number[] = [];
    for (let index = 0; index < 16; index++) {
      const base = offset + index * 4;
      const word =
        ((data[base] & 0xff) << 24) |
        ((data[base + 1] & 0xff) << 16) |
        ((data[base + 2] & 0xff) << 8) |
        (data[base + 3] & 0xff);
      w.push(word >>> 0);
    }
    for (let index = 16; index < 64; index++) {
      const previous15 = w[index - 15];
      const previous2 = w[index - 2];
      const s0 = (rotr(previous15, 7) ^ rotr(previous15, 18) ^ (previous15 >>> 3)) >>> 0;
      const s1 = (rotr(previous2, 17) ^ rotr(previous2, 19) ^ (previous2 >>> 10)) >>> 0;
      w.push((w[index - 16] + s0 + w[index - 7] + s1) >>> 0);
    }
    let a = this.state[0];
    let b = this.state[1];
    let c = this.state[2];
    let d = this.state[3];
    let e = this.state[4];
    let f = this.state[5];
    let g = this.state[6];
    let h = this.state[7];
    for (let index = 0; index < 64; index++) {
      const s1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
      const ch = ((e & f) ^ (~e & g)) >>> 0;
      const temp1 = (h + s1 + ch + K[index] + w[index]) >>> 0;
      const s0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const temp2 = (s0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    this.state[0] = (this.state[0] + a) >>> 0;
    this.state[1] = (this.state[1] + b) >>> 0;
    this.state[2] = (this.state[2] + c) >>> 0;
    this.state[3] = (this.state[3] + d) >>> 0;
    this.state[4] = (this.state[4] + e) >>> 0;
    this.state[5] = (this.state[5] + f) >>> 0;
    this.state[6] = (this.state[6] + g) >>> 0;
    this.state[7] = (this.state[7] + h) >>> 0;
  }

  public finalize(): Uint8Array {
    const bitsLow = ((this.totalBytes % 536870912) * 8) >>> 0;
    const bitsHigh = Math.floor(this.totalBytes / 536870912) >>> 0;
    this.buffer[this.bufferLength++] = 0x80;
    if (this.bufferLength > 56) {
      while (this.bufferLength < 64) {
        this.buffer[this.bufferLength++] = 0;
      }
      this.processBlock(this.buffer, 0);
      this.bufferLength = 0;
    }
    while (this.bufferLength < 56) {
      this.buffer[this.bufferLength++] = 0;
    }
    this.buffer[56] = (bitsHigh >>> 24) & 0xff;
    this.buffer[57] = (bitsHigh >>> 16) & 0xff;
    this.buffer[58] = (bitsHigh >>> 8) & 0xff;
    this.buffer[59] = bitsHigh & 0xff;
    this.buffer[60] = (bitsLow >>> 24) & 0xff;
    this.buffer[61] = (bitsLow >>> 16) & 0xff;
    this.buffer[62] = (bitsLow >>> 8) & 0xff;
    this.buffer[63] = bitsLow & 0xff;
    this.processBlock(this.buffer, 0);
    const digest = new Uint8Array(32);
    for (let index = 0; index < 8; index++) {
      const word = this.state[index];
      digest[index * 4] = (word >>> 24) & 0xff;
      digest[index * 4 + 1] = (word >>> 16) & 0xff;
      digest[index * 4 + 2] = (word >>> 8) & 0xff;
      digest[index * 4 + 3] = word & 0xff;
    }
    return digest;
  }
}

/** Stateless SHA-256 helpers for byte arrays and bounded bit streams. */
export class Sha256 {
  public static readonly DIGEST_BYTES = 32;

  private constructor() {}

  /** Computes a SHA-256 digest over bytes, a byte range, or a bounded bit input stream. */
  public static digest(
    data: Uint8Array | ArrayLike<number> | BitInputStream | null | undefined,
    offsetOrLength?: number,
    length?: number
  ): Uint8Array {
    if (data === null || data === undefined) {
      throw new InvalidArgumentError("Data must not be null.");
    }
    if (data instanceof BitInputStream) {
      return Sha256.digestStream(data, offsetOrLength);
    }
    const bytes = data as ArrayLike<number>;
    const offset = offsetOrLength === undefined ? 0 : offsetOrLength;
    const count = length === undefined ? bytes.length - offset : length;
    if (
      !isInteger(offset) ||
      !isInteger(count) ||
      offset < 0 ||
      count < 0 ||
      offset > bytes.length - count
    ) {
      throw new IndexOutOfBoundsError(
        "Invalid SHA-256 range. Offset: " +
          offset +
          " Length: " +
          count +
          " Size: " +
          bytes.length
      );
    }
    const hasher = new Sha256Hasher();
    hasher.update(bytes, offset, count);
    return hasher.finalize();
  }

  private static digestStream(
    input: BitInputStream,
    length: number | undefined
  ): Uint8Array {
    if (length === undefined || !isInteger(length) || length < 0) {
      throw new InvalidArgumentError(
        "SHA-256 length must be non-negative: " + length
      );
    }
    const hasher = new Sha256Hasher();
    const buffer = new Uint8Array(4096);
    let remaining = length;
    while (remaining > 0) {
      const chunk = Math.min(buffer.length, remaining);
      try {
        input.readBytes(buffer, 0, chunk);
      } catch (error) {
        if (error instanceof InvalidStateError) {
          throw new InvalidArgumentError("Truncated input for SHA-256.");
        }
        throw error;
      }
      hasher.update(buffer, 0, chunk);
      remaining -= chunk;
    }
    return hasher.finalize();
  }

  /** Formats a digest as lowercase hexadecimal. */
  public static hex(digest: Uint8Array | ArrayLike<number> | null | undefined): string {
    if (digest === null || digest === undefined) {
      throw new InvalidArgumentError("Digest must not be null.");
    }
    let result = "";
    for (let index = 0; index < digest.length; index++) {
      const value = digest[index] & 0xff;
      result += ((value >>> 4) & 0xf).toString(16);
      result += (value & 0xf).toString(16);
    }
    return result;
  }

  /** Constant-time digest comparison. */
  public static matches(
    expected: Uint8Array | ArrayLike<number> | null | undefined,
    actual: Uint8Array | ArrayLike<number> | null | undefined
  ): boolean {
    if (expected === null || expected === undefined || actual === null || actual === undefined) {
      throw new InvalidArgumentError("Digests must not be null.");
    }
    if (expected.length !== actual.length) return false;
    let difference = 0;
    for (let index = 0; index < expected.length; index++) {
      difference |= (expected[index] & 0xff) ^ (actual[index] & 0xff);
    }
    return difference === 0;
  }
}

export default Sha256;
