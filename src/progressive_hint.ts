import { InvalidArgumentError } from "./errors.js";

/** Provides the UNBOUNDED_BITS operation. */
export const UNBOUNDED_BITS = -1;
/** Provides the UNBOUNDED_QUALITY_LAYER operation. */
export const UNBOUNDED_QUALITY_LAYER = -1;

/** Provides the ProgressiveHintOptions operation. */
export interface ProgressiveHintOptions {
  maxBitsToRead?: number | null;
  maxQualityLayer?: number | null;
}

/** Immutable hint for progressive decoders: logical unit count plus optional cutoffs. */
export class ProgressiveHint {
  public readonly logicalUnitCount: number;
  public readonly maxBitsToRead: number;
  public readonly maxQualityLayer: number;

  constructor(logicalUnitCount: number, maxBitsToRead?: number | null, maxQualityLayer?: number | null) {
    if (typeof logicalUnitCount !== "number" || logicalUnitCount < 0 || Math.floor(logicalUnitCount) !== logicalUnitCount) {
      throw new InvalidArgumentError("Logical unit count must be a non-negative integer: " + logicalUnitCount);
    }
    if (maxBitsToRead !== undefined && maxBitsToRead !== null && (maxBitsToRead < 0 || Math.floor(maxBitsToRead) !== maxBitsToRead)) {
      throw new InvalidArgumentError("Max bits to read must be non-negative: " + maxBitsToRead);
    }
    if (maxQualityLayer !== undefined && maxQualityLayer !== null && (maxQualityLayer < 0 || Math.floor(maxQualityLayer) !== maxQualityLayer)) {
      throw new InvalidArgumentError("Max quality layer must be non-negative: " + maxQualityLayer);
    }
    this.logicalUnitCount = logicalUnitCount;
    this.maxBitsToRead = maxBitsToRead === undefined || maxBitsToRead === null ? UNBOUNDED_BITS : maxBitsToRead;
    this.maxQualityLayer = maxQualityLayer === undefined || maxQualityLayer === null ? UNBOUNDED_QUALITY_LAYER : maxQualityLayer;
    if (Object.freeze) Object.freeze(this);
  }

/** Creates a value configured with limits. */
  public static withLimits(logicalUnitCount: number, maxBitsToRead?: number | null, maxQualityLayer?: number | null): ProgressiveHint {
    return new ProgressiveHint(logicalUnitCount, maxBitsToRead, maxQualityLayer);
  }

/** Creates a value from options. */
  public static fromOptions(logicalUnitCount: number, options?: ProgressiveHintOptions): ProgressiveHint {
    const opts = options || {};
    return new ProgressiveHint(logicalUnitCount, opts.maxBitsToRead, opts.maxQualityLayer);
  }

/** Reports whether the max bits to read value is present or enabled. */
  public hasMaxBitsToRead(): boolean { return this.maxBitsToRead >= 0; }
/** Reports whether the max quality layer value is present or enabled. */
  public hasMaxQualityLayer(): boolean { return this.maxQualityLayer >= 0; }

/** Provides the allowsQualityLayer operation. */
  public allowsQualityLayer(qualityLayer: number): boolean {
    if (qualityLayer < 0) throw new InvalidArgumentError("Quality layer must be non-negative: " + qualityLayer);
    return !this.hasMaxQualityLayer() || qualityLayer <= this.maxQualityLayer;
  }

/** Provides the bitLimitReached operation. */
  public bitLimitReached(bitsRead: number): boolean {
    if (bitsRead < 0) throw new InvalidArgumentError("Bits read must be non-negative: " + bitsRead);
    return this.hasMaxBitsToRead() && bitsRead >= this.maxBitsToRead;
  }

/** Provides the remainingBits operation. */
  public remainingBits(bitsRead: number): number {
    if (bitsRead < 0) throw new InvalidArgumentError("Bits read must be non-negative: " + bitsRead);
    if (!this.hasMaxBitsToRead()) return UNBOUNDED_BITS;
    return Math.max(0, this.maxBitsToRead - bitsRead);
  }

/** Reports whether this value equals another value. */
  public equals(other: unknown): boolean {
    if (!(other instanceof ProgressiveHint)) return false;
    return this.logicalUnitCount === other.logicalUnitCount &&
      this.maxBitsToRead === other.maxBitsToRead &&
      this.maxQualityLayer === other.maxQualityLayer;
  }

/** Reports whether the h code value is present or enabled. */
  public hashCode(): number {
    let hash = 17;
    hash = 31 * hash + this.logicalUnitCount;
    hash = 31 * hash + this.maxBitsToRead;
    hash = 31 * hash + this.maxQualityLayer;
    return hash | 0;
  }

  toString(): string {
    return "ProgressiveHint{logicalUnitCount=" + this.logicalUnitCount +
      ", maxBitsToRead=" + this.maxBitsToRead +
      ", maxQualityLayer=" + this.maxQualityLayer + "}";
  }
}
