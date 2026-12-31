import { Bit } from "../../bit/bit.js";
import { BitStreamMetrics } from "../../bit/metrics.js";
import { IndexOutOfBoundsError, InvalidArgumentError, InvalidStateError } from "../../errors.js";
import { BitOutputStream } from "../bit_output_stream.js";

/** Minimal runtime-neutral writable byte channel used by ChannelBitOutputStream. */
export interface WritableByteChannel {
  /** Writes bytes from source; returns the number written (> 0). */
  write(source: Uint8Array): number;
}

/** Buffered channel-backed bit output stream with aligned byte fast paths. */
export class ChannelBitOutputStream extends BitOutputStream {
  private static readonly FIRST_BIT = 128;
  private static readonly LAST_BIT = 1;
  private static readonly WRITE_BUFFER_SIZE = 8192;

  private readonly byteChannel: WritableByteChannel;
  private readonly buffer = new Uint8Array(ChannelBitOutputStream.WRITE_BUFFER_SIZE);
  private readonly counters = new BitStreamMetrics();
  private bufferPosition = 0;
  private mask = ChannelBitOutputStream.FIRST_BIT;
  private current = 0;

  constructor(byteChannel: WritableByteChannel) {
    super();
    if (byteChannel === null || byteChannel === undefined) {
      throw new InvalidArgumentError("Writable byte channel must not be null.");
    }
    this.byteChannel = byteChannel;
  }

  private flushBuffer(): void {
    let offset = 0;
    while (offset < this.bufferPosition) {
      const remaining = this.buffer.subarray(offset, this.bufferPosition);
      const written = this.byteChannel.write(remaining);
      if (written === null || written === undefined || written < 1) {
        throw new InvalidStateError("Unable to write to WritableByteChannel.");
      }
      offset += written;
    }
    this.bufferPosition = 0;
  }

  private writeChannelByte(value: number): void {
    if (this.bufferPosition >= this.buffer.length) this.flushBuffer();
    this.buffer[this.bufferPosition++] = value & 0xff;
  }

  override writeBit(bit: Bit): void {
    this.counters.recordBitWrite();
    if (bit.value()) this.current |= this.mask;
    if (this.mask !== ChannelBitOutputStream.LAST_BIT) {
      this.mask >>>= 1;
    } else {
      this.writeChannelByte(this.current);
      this.mask = ChannelBitOutputStream.FIRST_BIT;
      this.current = 0;
    }
  }

  override writeByte(value: number): void {
    if (this.mask === ChannelBitOutputStream.FIRST_BIT) {
      this.writeChannelByte(value);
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
    if (this.mask !== ChannelBitOutputStream.FIRST_BIT) {
      super.writeBytes(data, start, count);
      return;
    }
    let remaining = count;
    let dataOffset = start;
    while (remaining > 0) {
      if (this.bufferPosition >= this.buffer.length) this.flushBuffer();
      const chunk = Math.min(remaining, this.buffer.length - this.bufferPosition);
      for (let index = 0; index < chunk; index++) {
        this.buffer[this.bufferPosition + index] = data[dataOffset + index];
      }
      this.bufferPosition += chunk;
      this.counters.recordBytesWritten(chunk);
      dataOffset += chunk;
      remaining -= chunk;
    }
  }

  override flushBits(): void {
    if (this.mask !== ChannelBitOutputStream.FIRST_BIT) {
      this.writeChannelByte(this.current);
      this.mask = ChannelBitOutputStream.FIRST_BIT;
      this.current = 0;
    }
    this.flushBuffer();
    this.counters.recordFlush();
  }

  override metrics(): BitStreamMetrics {
    return this.counters;
  }
}

export default ChannelBitOutputStream;
