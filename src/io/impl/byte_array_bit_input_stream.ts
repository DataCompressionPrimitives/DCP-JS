import { Bit } from "../../bit/bit.js";
import { BitStreamMetrics } from "../../bit/metrics.js";
import { IndexOutOfBoundsError, InvalidArgumentError, InvalidStateError } from "../../errors.js";
import { BitInputStream } from "../bit_input_stream.js";

/** In-memory bit input stream backed directly by a byte array. */
export class ByteArrayBitInputStream extends BitInputStream {
  private static readonly FIRST_BIT = 128;
  private static readonly LAST_BIT = 1;

  private readonly data: Uint8Array;
  private readonly end: number;
  private position: number;
  private mask = ByteArrayBitInputStream.FIRST_BIT;
  private current = 0;
  private readonly counters = new BitStreamMetrics();

  constructor(data: Uint8Array, offset?: number, length?: number) {
    super();
    if (data === null || data === undefined) {
      throw new InvalidArgumentError("Data must not be null.");
    }
    const start = offset === undefined ? 0 : offset;
    const count = length === undefined ? data.length - start : length;
    if (start < 0 || count < 0 || start + count > data.length) {
      throw new IndexOutOfBoundsError("Invalid data range.");
    }
    this.data = data;
    this.position = start;
    this.end = start + count;
  }

  override readBit(): Bit {
    this.counters.recordBitRead();
    if (this.mask === ByteArrayBitInputStream.FIRST_BIT) {
      if (this.position >= this.end) {
        throw new InvalidStateError("No more bytes to read.");
      }
      this.current = this.data[this.position++];
    }
    const result = (this.current & this.mask) !== 0 ? Bit.TRUE : Bit.FALSE;
    if (this.mask !== ByteArrayBitInputStream.LAST_BIT) {
      this.mask >>>= 1;
    } else {
      this.mask = ByteArrayBitInputStream.FIRST_BIT;
    }
    return result;
  }

  override readByte(): number {
    if (this.mask === ByteArrayBitInputStream.FIRST_BIT) {
      if (this.position >= this.end) {
        throw new InvalidStateError("No more bytes to read.");
      }
      const value = this.data[this.position++];
      this.counters.recordByteRead();
      return value;
    }
    return super.readByte();
  }

  override readBytes(destination: Uint8Array, offset?: number, length?: number): void {
    const start = offset === undefined ? 0 : offset;
    const count = length === undefined ? destination.length - start : length;
    if (start < 0 || count < 0 || start + count > destination.length) {
      throw new IndexOutOfBoundsError("Invalid read range.");
    }
    if (this.mask !== ByteArrayBitInputStream.FIRST_BIT) {
      super.readBytes(destination, start, count);
      return;
    }
    if (this.position + count > this.end) {
      throw new InvalidStateError("No more bytes to read.");
    }
    for (let index = 0; index < count; index++) {
      destination[start + index] = this.data[this.position + index];
    }
    this.position += count;
    this.counters.recordBytesRead(count);
  }

/** Provides the available operation. */
  public available(): number {
    return this.end - this.position;
  }

  override metrics(): BitStreamMetrics {
    return this.counters;
  }
}
