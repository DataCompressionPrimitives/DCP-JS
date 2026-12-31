import { InvalidArgumentError } from "../errors.js";
import { RollingHash } from "./rolling_hash.js";

/** Content-defined chunking using a polynomial rolling hash boundary condition. */
export class ContentDefinedChunker {
  private constructor() {}

  /** Splits data into deterministic chunks bounded by minimum and maximum sizes. */
  public static chunk(
    data: ArrayLike<number> | null | undefined,
    minimumChunkSize: number,
    maximumChunkSize: number,
    averageChunkSize: number,
    base: number
  ): ContentDefinedChunker.Chunk[] {
    if (data === null || data === undefined) {
      throw new InvalidArgumentError("Data must not be null.");
    }
    if (minimumChunkSize < 1 || maximumChunkSize < minimumChunkSize) {
      throw new InvalidArgumentError("Invalid content-defined chunk bounds.");
    }
    if (averageChunkSize < 1 || (averageChunkSize & (averageChunkSize - 1)) !== 0) {
      throw new InvalidArgumentError("Average chunk size must be a power of two.");
    }
    const mask = averageChunkSize - 1;
    const windowSize = Math.min(32, minimumChunkSize);
    const chunks: ContentDefinedChunker.Chunk[] = [];
    let start = 0;
    while (start < data.length) {
      const limit = Math.min(data.length, start + maximumChunkSize);
      const rolling = new RollingHash(windowSize, base);
      let end = limit;
      for (let position = start; position < limit; position++) {
        if (position - start < windowSize) {
          rolling.append(data[position]);
        } else {
          rolling.slide(data[position - windowSize], data[position]);
        }
        const length = position - start + 1;
        if (length >= minimumChunkSize &&
            ((rolling.lowBits() & mask) === 0 || length === maximumChunkSize)) {
          end = position + 1;
          break;
        }
      }
      chunks.push(new ContentDefinedChunker.Chunk(start, end - start));
      start = end;
    }
    return chunks;
  }
}

export namespace ContentDefinedChunker {
  /** Immutable offset-length chunk descriptor. */
  export class Chunk {
    public readonly offset: number;
    public readonly length: number;

    constructor(offset: number, length: number) {
      this.offset = offset;
      this.length = length;
    }
  }
}

export default ContentDefinedChunker;
