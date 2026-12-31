import { Bit } from "../../bit/bit.js";
import { BitStreamMetrics } from "../../bit/metrics.js";
import { IndexOutOfBoundsError, InvalidArgumentError, InvalidStateError } from "../../errors.js";
import { BitInputStream } from "../bit_input_stream.js";

/** Minimal runtime-neutral readable byte channel used by ChannelBitInputStream. */
export interface ReadableByteChannel {
  /** Reads up to target.length bytes; returns the number read, or <= 0 at end of stream. */
  read(target: Uint8Array): number;
}

/** Buffered channel-backed bit input stream with aligned byte fast paths. */
export class ChannelBitInputStream extends BitInputStream {
  private static readonly FIRST_BIT = 128;
  private static readonly LAST_BIT = 1;
  private static readonly READ_BUFFER_SIZE = 8192;

  private readonly byteChannel: ReadableByteChannel;
  private readonly buffer = new Uint8Array(ChannelBitInputStream.READ_BUFFER_SIZE);
  private readonly counters = new BitStreamMetrics();
  private bufferPosition = 0;
  private bufferLimit = 0;
  private mask = ChannelBitInputStream.FIRST_BIT;
  private current = 0;

  constructor(byteChannel: ReadableByteChannel) {
    super();
    if (byteChannel === null || byteChannel === undefined) {
      throw new InvalidArgumentError("Readable byte channel must not be null.");
    }
    this.byteChannel = byteChannel;
  }

  private readChannelByte(): number {
    if (this.bufferPosition >= this.bufferLimit) {
      const count = this.byteChannel.read(this.buffer);
      if (count === null || count === undefined || count < 1) {
        throw new InvalidStateError("Unable to read from ReadableByteChannel.");
      }
      this.bufferPosition = 0;
      this.bufferLimit = Math.min(count, this.buffer.length);
    }
    return this.buffer[this.bufferPosition++];
  }

  override readByte(): number {
    if (this.mask === ChannelBitInputStream.FIRST_BIT) {
      const value = this.readChannelByte();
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
    if (this.mask !== ChannelBitInputStream.FIRST_BIT) {
      super.readBytes(destination, start, count);
      return;
    }
    let remaining = count;
    let destinationOffset = start;
    while (remaining > 0) {
      if (this.bufferPosition >= this.bufferLimit) {
        const readCount = this.byteChannel.read(this.buffer);
        if (readCount === null || readCount === undefined || readCount < 1) {
          throw new InvalidStateError("Unable to read from ReadableByteChannel.");
        }
        this.bufferPosition = 0;
        this.bufferLimit = Math.min(readCount, this.buffer.length);
      }
      const chunk = Math.min(remaining, this.bufferLimit - this.bufferPosition);
      for (let index = 0; index < chunk; index++) {
        destination[destinationOffset + index] = this.buffer[this.bufferPosition + index];
      }
      this.counters.recordBytesRead(chunk);
      this.bufferPosition += chunk;
      destinationOffset += chunk;
      remaining -= chunk;
    }
  }

  override readBit(): Bit {
    this.counters.recordBitRead();
    if (this.mask === ChannelBitInputStream.FIRST_BIT) {
      this.current = this.readChannelByte();
    }
    const result = (this.current & this.mask) !== 0 ? Bit.TRUE : Bit.FALSE;
    if (this.mask !== ChannelBitInputStream.LAST_BIT) {
      this.mask >>>= 1;
    } else {
      this.mask = ChannelBitInputStream.FIRST_BIT;
    }
    return result;
  }

  override metrics(): BitStreamMetrics {
    return this.counters;
  }
}

export default ChannelBitInputStream;
