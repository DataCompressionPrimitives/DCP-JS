import { InvalidArgumentError, InvalidStateError } from "../errors.js";
import { isInteger } from "../util/numeric.js";
import { ZigZagUtil } from "../util/zig_zag_util.js";
import { IteratorLike } from "./interleaving_iterator.js";

const DEFAULT_LIMIT = 9007199254740991;

/** Iterator over signed integers in ZigZag order: 0, -1, 1, -2, 2, -3, 3, ... */
export class ZigZagIterator implements IteratorLike<number> {
  private index = 0;
  private readonly limit: number;

  constructor(limit?: number) {
    const resolvedLimit = limit === undefined ? DEFAULT_LIMIT : limit;
    if (!isInteger(resolvedLimit) || resolvedLimit < 0) {
      throw new InvalidArgumentError("Limit cannot be negative. Limit: " + resolvedLimit);
    }
    this.limit = resolvedLimit;
  }

  /** Reports whether another value remains. */
  public hasNext(): boolean {
    return this.index < this.limit;
  }

  /** Returns the next ZigZag-decoded signed value. */
  public next(): number {
    if (!this.hasNext()) {
      throw new InvalidStateError("ZigZag iterator exhausted.");
    }
    const encoded = this.index++;
    return ZigZagUtil.zigzagDecode(encoded);
  }
}

export default ZigZagIterator;
