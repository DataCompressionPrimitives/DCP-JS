import { Bit } from "../../bit/bit.js";
import { BitStreamMetrics } from "../../bit/metrics.js";
import { IndexOutOfBoundsError } from "../../errors.js";
import { BitOutputStream } from "../bit_output_stream.js";

/** In-memory bit output stream backed directly by a growable byte array. */
export class ByteArrayBitOutputStream extends BitOutputStream {
  private static readonly FIRST_BIT = 128;
  private static readonly LAST_BIT = 1;

  private buffer: Uint8Array;
  private byteLength = 0;
  private mask = ByteArrayBitOutputStream.FIRST_BIT;
  private current = 0;
  private readonly counters = new BitStreamMetrics();

  constructor(initialCapacity?: number) {
    super();
    const capacity = initialCapacity === undefined ? 256 : initialCapacity;
    this.buffer = new Uint8Array(capacity > 0 ? capacity : 256);
  }

  private appendByte(value: number): void {
    if (this.byteLength === this.buffer.length) {
      const next = new Uint8Array(this.buffer.length * 2);
      next.set(this.buffer, 0);
      this.buffer = next;
    }
    this.buffer[this.byteLength++] = value & 0xff;
  }

  override writeBit(bit: Bit): void {
    this.counters.recordBitWrite();
    if (bit.value()) {
      this.current |= this.mask;
    }
    if (this.mask !== ByteArrayBitOutputStream.LAST_BIT) {
      this.mask >>>= 1;
    } else {
      this.appendByte(this.current);
      this.mask = ByteArrayBitOutputStream.FIRST_BIT;
      this.current = 0;
    }
  }

  override writeByte(value: number): void {
    if (this.mask === ByteArrayBitOutputStream.FIRST_BIT) {
      this.appendByte(value);
      this.counters.recordByteWrite();
      return;
    }
    super.writeByte(value);
  }

  override writeBytes(data: Uint8Array, offset?: number, length?: number): void {
    const start = offset === undefined ? 0 : offset;
    const count = length === undefined ? data.length - start : length;
    if (start < 0 || count < 0 || start + count > data.length) {
      throw new IndexOutOfBoundsError("Invalid write range.");
    }
    if (this.mask !== ByteArrayBitOutputStream.FIRST_BIT) {
      super.writeBytes(data, start, count);
      return;
    }
    const required = this.byteLength + count;
    if (required > this.buffer.length) {
      let newLength = this.buffer.length;
      while (newLength < required) newLength *= 2;
      const next = new Uint8Array(newLength);
      next.set(this.buffer, 0);
      this.buffer = next;
    }
    for (let index = 0; index < count; index++) {
      this.buffer[this.byteLength + index] = data[start + index];
    }
    this.byteLength += count;
    this.counters.recordBytesWritten(count);
  }

  override flushBits(): void {
    if (this.mask !== ByteArrayBitOutputStream.FIRST_BIT) {
      this.appendByte(this.current);
      this.mask = ByteArrayBitOutputStream.FIRST_BIT;
      this.current = 0;
    }
    this.counters.recordFlush();
  }

/** Provides the size operation. */
  public size(): number {
    return this.byteLength;
  }

/** Converts the value to byte array. */
  public toByteArray(): Uint8Array {
    if (this.mask !== ByteArrayBitOutputStream.FIRST_BIT) {
      this.flushBits();
    }
    const result = new Uint8Array(this.byteLength);
    result.set(this.buffer.subarray(0, this.byteLength), 0);
    return result;
  }

/** Converts the value to bytes. */
  public toBytes(): Uint8Array {
    return this.toByteArray();
  }

  override metrics(): BitStreamMetrics {
    return this.counters;
  }
}
