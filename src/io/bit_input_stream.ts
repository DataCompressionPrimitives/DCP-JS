import { Bit } from "../bit/bit.js";
import { BitStreamMetrics } from "../bit/metrics.js";
import { IndexOutOfBoundsError } from "../errors.js";

/** Streaming bit and byte input abstraction with metrics. */
export abstract class BitInputStream {
  public abstract readBit(): Bit;

/** Reads byte from the input. */
  public readByte(): number {
    let value = 0;
    for (let bitIter = 0; bitIter < 8; bitIter++) {
      value = ((value << 1) | this.readBit().intValue()) & 0xff;
    }
    return value;
  }

/** Reads bytes from the input. */
  public readBytes(destination: Uint8Array, offset?: number, length?: number): void {
    const start = offset === undefined ? 0 : offset;
    const count = length === undefined ? destination.length - start : length;
    if (start < 0 || count < 0 || start + count > destination.length) {
      throw new IndexOutOfBoundsError("Invalid read range.");
    }
    for (let index = 0; index < count; index++) {
      destination[start + index] = this.readByte();
    }
  }

/** Reads bits from the input. */
  public readBits(toRead: number): Bit[] {
    const values: Bit[] = [];
    for (let index = 0; index < toRead; index++) {
      values.push(this.readBit());
    }
    return values;
  }

/** Provides the skipBits operation. */
  public skipBits(toRead: number): void {
    for (let index = 0; index < toRead; index++) {
      this.readBit();
    }
  }

/** Provides the metrics operation. */
  public metrics(): BitStreamMetrics {
    return BitStreamMetrics.EMPTY;
  }
}
