/** Live counters describing traffic through a bit stream implementation. */
export class BitStreamMetrics {
  public static readonly EMPTY = new BitStreamMetrics();

  private bitsRead = 0;
  private bitsWritten = 0;
  private bytesRead = 0;
  private bytesWritten = 0;
  private flushes = 0;

/** Returns the bits read value. */
  public getBitsRead(): number { return this.bitsRead; }
/** Returns the bits written value. */
  public getBitsWritten(): number { return this.bitsWritten; }
/** Returns the bytes read value. */
  public getBytesRead(): number { return this.bytesRead; }
/** Returns the bytes written value. */
  public getBytesWritten(): number { return this.bytesWritten; }
/** Returns the flushes value. */
  public getFlushes(): number { return this.flushes; }

/** Provides the recordBitRead operation. */
  public recordBitRead(): void { this.bitsRead++; }
/** Provides the recordBitsRead operation. */
  public recordBitsRead(count: number): void { this.bitsRead += count; }
/** Provides the recordByteRead operation. */
  public recordByteRead(): void { this.bytesRead++; this.bitsRead += 8; }
/** Provides the recordBytesRead operation. */
  public recordBytesRead(count: number): void { this.bytesRead += count; this.bitsRead += count * 8; }
/** Provides the recordBitWrite operation. */
  public recordBitWrite(): void { this.bitsWritten++; }
/** Provides the recordBitsWritten operation. */
  public recordBitsWritten(count: number): void { this.bitsWritten += count; }
/** Provides the recordByteWrite operation. */
  public recordByteWrite(): void { this.bytesWritten++; this.bitsWritten += 8; }
/** Provides the recordBytesWritten operation. */
  public recordBytesWritten(count: number): void { this.bytesWritten += count; this.bitsWritten += count * 8; }
/** Provides the recordFlush operation. */
  public recordFlush(): void { this.flushes++; }

/** Provides the reset operation. */
  public reset(): void {
    this.bitsRead = 0;
    this.bitsWritten = 0;
    this.bytesRead = 0;
    this.bytesWritten = 0;
    this.flushes = 0;
  }

  toString(): string {
    return "bitsRead=" + this.bitsRead + " bitsWritten=" + this.bitsWritten +
      " bytesRead=" + this.bytesRead + " bytesWritten=" + this.bytesWritten +
      " flushes=" + this.flushes;
  }
}
