import { Bit } from "../bit/bit.js";
import { BitStreamMetrics } from "../bit/metrics.js";
import { IndexOutOfBoundsError } from "../errors.js";

/** Streaming bit and byte output abstraction with metrics. */
export abstract class BitOutputStream {
  public abstract writeBit(bit: Bit): void;

/** Writes byte to the output. */
  public writeByte(value: number): void {
    const byteValue = value & 0xff;
    for (let bitIter = 7; bitIter >= 0; bitIter--) {
      this.writeBit((((byteValue >>> bitIter) & 1) !== 0) ? Bit.TRUE : Bit.FALSE);
    }
  }

/** Writes bytes to the output. */
  public writeBytes(data: Uint8Array, offset?: number, length?: number): void {
    const start = offset === undefined ? 0 : offset;
    const count = length === undefined ? data.length - start : length;
    if (start < 0 || count < 0 || start + count > data.length) {
      throw new IndexOutOfBoundsError("Invalid write range.");
    }
    for (let index = 0; index < count; index++) {
      this.writeByte(data[start + index] & 0xff);
    }
  }

/** Writes bits to the output. */
  public writeBits(bits: ArrayLike<Bit>): void {
    for (let index = 0; index < bits.length; index++) {
      this.writeBit(bits[index]);
    }
  }

/** Provides the close operation. */
  public close(): void {
    this.flushBits();
  }

  public abstract flushBits(): void;

/** Provides the metrics operation. */
  public metrics(): BitStreamMetrics {
    return BitStreamMetrics.EMPTY;
  }
}
