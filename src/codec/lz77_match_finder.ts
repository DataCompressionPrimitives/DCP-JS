import { InvalidArgumentError } from "../errors.js";
import { imul32 } from "./codec_support.js";

const HASH_BITS = 16;
const HASH_SIZE = 1 << HASH_BITS;
const HASH_MULTIPLIER = 0x1e35a7bd;

/** A match found by the LZ77 sliding-window match finder. */
export class Lz77Match {
  public static readonly NONE = new Lz77Match(0, 0);

  public readonly length: number;
  public readonly distance: number;

  constructor(length: number, distance: number) {
    this.length = length;
    this.distance = distance;
  }

  /** Reports whether a non-empty match was found. */
  public found(): boolean {
    return this.length > 0;
  }
}

/** Readable LZ77 sliding-window match finder using 3-byte hash chains. */
export class Lz77MatchFinder {
  public static readonly Match = Lz77Match;

  private readonly input: Uint8Array;
  private readonly windowSize: number;
  private readonly minimumMatch: number;
  private readonly maximumMatch: number;
  private readonly chainLimit: number;
  private readonly head: number[];
  private readonly previous: number[];

  constructor(
    input: Uint8Array | null | undefined,
    windowSize: number,
    minimumMatch: number,
    maximumMatch: number,
    chainLimit?: number
  ) {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("Input must not be null.");
    }
    const limit = chainLimit === undefined ? 64 : chainLimit;
    if (windowSize < 1 || minimumMatch < 1 || maximumMatch < minimumMatch || limit < 1) {
      throw new InvalidArgumentError("Invalid LZ77 match finder parameters.");
    }
    this.input = input;
    this.windowSize = windowSize;
    this.minimumMatch = minimumMatch;
    this.maximumMatch = maximumMatch;
    this.chainLimit = limit;
    this.head = [];
    for (let index = 0; index < HASH_SIZE; index++) this.head.push(-1);
    this.previous = [];
    for (let index = 0; index < input.length; index++) this.previous.push(0);
  }

  /** Finds the longest earlier match for the supplied position. */
  public findLongestMatch(position: number): Lz77Match {
    if (position < 0 || position >= this.input.length) {
      throw new InvalidArgumentError("Position out of range: " + position);
    }
    if (position + 3 > this.input.length) return Lz77Match.NONE;
    const maximumLength = Math.min(this.maximumMatch, this.input.length - position);
    let bestLength = 0;
    let bestDistance = 0;
    let candidate = this.head[this.hash(position)];
    let chain = 0;
    while (candidate >= 0 && chain < this.chainLimit) {
      if (candidate < position && position - candidate <= this.windowSize) {
        if (this.input[candidate + bestLength] === this.input[position + bestLength]) {
          let length = 0;
          while (length < maximumLength &&
            this.input[candidate + length] === this.input[position + length]) {
            length++;
          }
          if (length > bestLength) {
            bestLength = length;
            bestDistance = position - candidate;
            if (length === maximumLength) break;
          }
        }
      }
      candidate = this.previous[candidate];
      chain++;
    }
    return bestLength >= this.minimumMatch
      ? new Lz77Match(bestLength, bestDistance)
      : Lz77Match.NONE;
  }

  /** Inserts a position into the hash chains. */
  public insert(position: number): void {
    if (position < 0 || position >= this.input.length) {
      throw new InvalidArgumentError("Position out of range: " + position);
    }
    if (position + 3 > this.input.length) return;
    const hash = this.hash(position);
    this.previous[position] = this.head[hash];
    this.head[hash] = position;
  }

  private hash(position: number): number {
    const value = ((this.input[position] & 0xff) << 16) |
      ((this.input[position + 1] & 0xff) << 8) |
      (this.input[position + 2] & 0xff);
    return imul32(value, HASH_MULTIPLIER) >>> (32 - HASH_BITS);
  }
}

export default Lz77MatchFinder;
