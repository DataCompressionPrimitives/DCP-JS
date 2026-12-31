import { BITS_IN_A_BYTE, BITS_IN_AN_INT } from "../constants.js";
import { InvalidArgumentError, InvalidStateError } from "../errors.js";
import { longFromSafeInteger } from "../codec/int64.js";
import { isInteger } from "../util/numeric.js";
import type { BitStreamCodec } from "../bit/codec.js";
import { readBytes, readUnsigned, writeUnsigned } from "../bit/bit_stream_codec_support.js";
import {
  GAMMA,
  addLongBits,
  boundedInt,
  mix,
  multiplyLongBits,
  shiftRightUnsignedLongBits,
  unitDouble,
  xorLongBits
} from "../util/mix64_util.js";
import type { LongBits } from "../util/mix64_util.js";

const DEGREE_ONE_THRESHOLD = 0.2;
const DEGREE_TWO_THRESHOLD = 0.5;
const DEGREE_THREE_THRESHOLD = 0.75;
const MAXIMUM_RANDOM_DEGREE = 8;
const DEGREE_ONE = 1;
const DEGREE_TWO = 2;
const DEGREE_THREE = 3;
const DEGREE_FOUR = 4;
const SEED_MASK = 0x7fffffff;
const SEED_SHIFT = 33;
const INTEGER_MAX_VALUE = 2147483647;
const MAGIC = new Uint8Array([68, 67, 80, 70, 79, 85, 78, 84]);
const VERSION = 1;

function copyBits(bits: LongBits): LongBits {
  return { hi: bits.hi >>> 0, lo: bits.lo >>> 0 };
}

function seedToBits(seed: number | LongBits): LongBits {
  if (typeof seed === "number") {
    if (!isInteger(seed) || Math.abs(seed) > 9007199254740991) {
      throw new InvalidArgumentError("Seed must be a safe integer. Value: " + seed);
    }
    return longFromSafeInteger(seed);
  }
  if (seed === null || seed === undefined || !isInteger(seed.hi) || !isInteger(seed.lo)) {
    throw new InvalidArgumentError("Seed must be a number or LongBits.");
  }
  return { hi: seed.hi >>> 0, lo: seed.lo >>> 0 };
}

function toBytes(
  data: Uint8Array | ArrayLike<number> | null | undefined,
  name: string
): Uint8Array {
  if (data === null || data === undefined) {
    throw new InvalidArgumentError(name + " must not be null.");
  }
  if (data instanceof Uint8Array) return data;
  const bytes = new Uint8Array(data.length);
  for (let index = 0; index < data.length; index++) {
    bytes[index] = data[index] & 0xff;
  }
  return bytes;
}

function copyBytes(source: Uint8Array): Uint8Array {
  const copy = new Uint8Array(source.length);
  for (let index = 0; index < source.length; index++) {
    copy[index] = source[index];
  }
  return copy;
}

function xorBytes(target: Uint8Array, source: Uint8Array): void {
  for (let index = 0; index < target.length; index++) {
    target[index] ^= source[index];
  }
}

function xorBooleans(target: boolean[], source: boolean[]): void {
  for (let index = 0; index < target.length; index++) {
    target[index] = target[index] !== source[index];
  }
}

function isZeroBytes(data: Uint8Array): boolean {
  for (let index = 0; index < data.length; index++) {
    if (data[index] !== 0) return false;
  }
  return true;
}

function nextSetBit(coefficients: boolean[], start: number): number {
  for (let column = start; column < coefficients.length; column++) {
    if (coefficients[column]) return column;
  }
  return -1;
}

function computeBlockCount(originalLength: number, blockSize: number): number {
  return Math.floor((originalLength - 1) / blockSize) + 1;
}

function intToBits(value: number): LongBits {
  return { hi: 0, lo: (value | 0) >>> 0 };
}

/** A single XOR fountain symbol (seed plus fixed-size payload). */
export class XorFountainSymbol {
  private readonly seedValue: number;
  private readonly dataValue: Uint8Array;

  constructor(seed: number, data: Uint8Array | ArrayLike<number> | null | undefined) {
    if (!isInteger(seed)) {
      throw new InvalidArgumentError("Symbol seed must be an integer.");
    }
    const bytes = toBytes(data, "Symbol data");
    this.seedValue = seed | 0;
    this.dataValue = copyBytes(bytes);
  }

  /** Returns the symbol seed. */
  public seed(): number {
    return this.seedValue;
  }

  /** Returns a copy of the symbol payload bytes. */
  public data(): Uint8Array {
    return copyBytes(this.dataValue);
  }
}

/** Incremental Gaussian-elimination decoder for XOR fountain symbols. */
export class XorFountainDecoder {
  private readonly blockCountValue: number;
  private readonly blockSizeValue: number;
  private readonly pivotPresent: boolean[];
  private readonly pivotCoefficients: boolean[][];
  private readonly pivotData: Uint8Array[];
  private rankValue = 0;

  constructor(blockCount: number, blockSize: number) {
    if (!isInteger(blockCount) || blockCount <= 0) {
      throw new InvalidArgumentError("Block count must be positive.");
    }
    if (!isInteger(blockSize) || blockSize <= 0) {
      throw new InvalidArgumentError("Block size must be positive.");
    }
    this.blockCountValue = blockCount;
    this.blockSizeValue = blockSize;
    this.pivotPresent = [];
    this.pivotCoefficients = [];
    this.pivotData = [];
    for (let column = 0; column < blockCount; column++) {
      this.pivotPresent.push(false);
      const coefficients: boolean[] = [];
      for (let other = 0; other < blockCount; other++) coefficients.push(false);
      this.pivotCoefficients.push(coefficients);
      this.pivotData.push(new Uint8Array(blockSize));
    }
  }

  /** Returns the expected source block count. */
  public blockCount(): number {
    return this.blockCountValue;
  }

  /** Returns the block payload size in bytes. */
  public blockSize(): number {
    return this.blockSizeValue;
  }

  /** Returns the current rank of accepted independent symbols. */
  public rank(): number {
    return this.rankValue;
  }

  /** Reports whether all source blocks are recoverable. */
  public isComplete(): boolean {
    return this.rankValue === this.blockCountValue;
  }

  /** Adds one symbol, returning whether it increased the decoder rank. */
  public addSymbol(symbol: XorFountainSymbol | null | undefined): boolean {
    if (symbol === null || symbol === undefined) {
      throw new InvalidArgumentError("Symbol must not be null.");
    }
    const data = symbol.data();
    if (data.length !== this.blockSizeValue) {
      throw new InvalidArgumentError("Symbol size does not match block size.");
    }
    const coefficients = XorFountainCodec.subsetForSymbol(
      this.blockCountValue,
      symbol.seed()
    );
    let column = nextSetBit(coefficients, 0);
    while (column >= 0) {
      if (!this.pivotPresent[column]) {
        this.pivotCoefficients[column] = coefficients;
        this.pivotData[column] = data;
        this.pivotPresent[column] = true;
        this.rankValue++;
        return true;
      }
      xorBooleans(coefficients, this.pivotCoefficients[column]);
      xorBytes(data, this.pivotData[column]);
      column = nextSetBit(coefficients, column + 1);
    }
    if (!isZeroBytes(data)) {
      throw new InvalidArgumentError("Inconsistent fountain symbols.");
    }
    return false;
  }

  /**
   * Reconstructs the source blocks recoverable from the accepted symbols. Positions not yet
   * recoverable are null, allowing progressive reconstruction before full rank is reached.
   */
  public decodePartial(): Array<Uint8Array | null> {
    const blocks: Array<Uint8Array | null> = [];
    for (let column = 0; column < this.blockCountValue; column++) blocks.push(null);
    for (let column = this.blockCountValue - 1; column >= 0; column--) {
      if (!this.pivotPresent[column]) continue;
      const data = copyBytes(this.pivotData[column]);
      let solvable = true;
      for (let other = column + 1; other < this.blockCountValue; other++) {
        if (this.pivotCoefficients[column][other]) {
          const otherBlock = blocks[other];
          if (otherBlock === null) {
            solvable = false;
            break;
          }
          xorBytes(data, otherBlock);
        }
      }
      if (solvable) blocks[column] = data;
    }
    return blocks;
  }

  /** Reconstructs all source blocks, throwing when full rank has not been reached. */
  public decode(): Uint8Array[];
  /** Reconstructs all source blocks and truncates to the original length. */
  public decode(originalLength: number): Uint8Array;
  public decode(originalLength?: number): Uint8Array[] | Uint8Array {
    if (originalLength === undefined) {
      if (!this.isComplete()) {
        throw new InvalidStateError("Not enough independent fountain symbols.");
      }
      const partial = this.decodePartial();
      const blocks: Uint8Array[] = [];
      for (let block = 0; block < this.blockCountValue; block++) {
        const value = partial[block];
        if (value === null) {
          throw new InvalidStateError("Not enough independent fountain symbols.");
        }
        blocks.push(value);
      }
      return blocks;
    }
    if (
      !isInteger(originalLength) ||
      originalLength < 0 ||
      originalLength > this.blockCountValue * this.blockSizeValue
    ) {
      throw new InvalidArgumentError("Original length is out of range.");
    }
    const blocks = this.decode();
    const joined = new Uint8Array(this.blockCountValue * this.blockSizeValue);
    for (let block = 0; block < this.blockCountValue; block++) {
      for (let offset = 0; offset < this.blockSizeValue; offset++) {
        joined[block * this.blockSizeValue + offset] = blocks[block][offset];
      }
    }
    const result = new Uint8Array(originalLength);
    for (let index = 0; index < originalLength; index++) {
      result[index] = joined[index];
    }
    return result;
  }
}

/** Immutable hint for {@link XorFountainStreamCodec}; parameters are validated at construction. */
export class XorFountainHint {
  private readonly blockSizeValue: number;
  private readonly originalLengthValue: number;
  private readonly symbolCountValue: number;
  private readonly seedValue: number | LongBits;
  private readonly blockCountValue: number;

  constructor(
    blockSize: number,
    originalLength: number,
    symbolCount: number,
    seed: number | LongBits
  ) {
    if (!isInteger(blockSize) || blockSize <= 0) {
      throw new InvalidArgumentError("Block size must be positive.");
    }
    if (!isInteger(originalLength) || originalLength <= 0) {
      throw new InvalidArgumentError("Original length must be positive.");
    }
    const blocks = computeBlockCount(originalLength, blockSize);
    if (!isInteger(symbolCount) || symbolCount < blocks) {
      throw new InvalidArgumentError("Need at least one symbol per source block.");
    }
    seedToBits(seed);
    this.blockSizeValue = blockSize;
    this.originalLengthValue = originalLength;
    this.symbolCountValue = symbolCount;
    this.seedValue = seed;
    this.blockCountValue = blocks;
  }

  /** Returns the source block payload size in bytes. */
  public blockSize(): number {
    return this.blockSizeValue;
  }

  /** Returns the original input byte length. */
  public originalLength(): number {
    return this.originalLengthValue;
  }

  /** Returns the number of fountain symbols carried by the stream. */
  public symbolCount(): number {
    return this.symbolCountValue;
  }

  /** Returns the seed used to generate non-systematic symbols. */
  public seed(): number | LongBits {
    if (typeof this.seedValue === "number") return this.seedValue;
    return copyBits(this.seedValue);
  }

  /** Returns the derived source block count. */
  public blockCount(): number {
    return this.blockCountValue;
  }
}

/** Streaming adapter for fountain symbols parameterized by an immutable hint. */
export class XorFountainStreamCodec implements BitStreamCodec<XorFountainHint> {
  constructor() {}

  /** Encodes input bytes as a magic/version header followed by fountain symbols. */
  public encodeTo(
    output: import("../io/bit_output_stream.js").BitOutputStream | null | undefined,
    input: import("../io/bit_input_stream.js").BitInputStream | null | undefined,
    hint: XorFountainHint | null | undefined
  ): void {
    if (output === null || output === undefined || input === null || input === undefined || hint === null || hint === undefined) {
      throw new InvalidArgumentError("Output, input and hint must not be null.");
    }
    const data = readBytes(input, hint.originalLength());
    const symbols = XorFountainCodec.encode(
      data,
      hint.blockSize(),
      hint.symbolCount(),
      hint.seed()
    );
    output.writeBytes(MAGIC, 0, MAGIC.length);
    writeUnsigned(output, VERSION, BITS_IN_A_BYTE);
    for (let index = 0; index < symbols.length; index++) {
      const symbol = symbols[index];
      writeUnsigned(output, symbol.seed(), BITS_IN_AN_INT);
      const payload = symbol.data();
      output.writeBytes(payload, 0, payload.length);
    }
  }

  /** Decodes a magic/version stream of fountain symbols back into original bytes. */
  public decodeFrom(
    input: import("../io/bit_input_stream.js").BitInputStream | null | undefined,
    output: import("../io/bit_output_stream.js").BitOutputStream | null | undefined,
    hint: XorFountainHint | null | undefined
  ): void {
    if (input === null || input === undefined || output === null || output === undefined || hint === null || hint === undefined) {
      throw new InvalidArgumentError("Input, output and hint must not be null.");
    }
    const magic = new Uint8Array(MAGIC.length);
    input.readBytes(magic, 0, magic.length);
    for (let index = 0; index < MAGIC.length; index++) {
      if (magic[index] !== MAGIC[index]) {
        throw new InvalidArgumentError("Invalid fountain stream magic.");
      }
    }
    const version = readUnsigned(input, BITS_IN_A_BYTE);
    if (version !== VERSION) {
      throw new InvalidArgumentError("Unsupported fountain stream version: " + version);
    }
    const decoder = new XorFountainDecoder(hint.blockCount(), hint.blockSize());
    for (let index = 0; index < hint.symbolCount(); index++) {
      const seed = readUnsigned(input, BITS_IN_AN_INT) | 0;
      const payload = readBytes(input, hint.blockSize());
      decoder.addSymbol(new XorFountainSymbol(seed, payload));
    }
    const decoded = decoder.decode(hint.originalLength());
    output.writeBytes(decoded, 0, decoded.length);
  }
}

/**
 * Systematic LT-style XOR fountain code with a Raptor-like systematic prefix.
 *
 * <p>Source data is split into fixed-size blocks. The first {@code blockCount} symbols are pure
 * systematic blocks; later symbols carry a pseudo-random XOR subset selected from a symbol seed by
 * a robust-soliton-inspired degree distribution. A Gaussian-elimination decoder reconstructs the
 * source from any full-rank set of symbols.
 *
 * <p>{@link XorFountainHint} and {@link XorFountainStreamCodec} provide a BitStreamCodec adapter
 * whose immutable hint carries block size, original length, symbol count and seed; the stream
 * header only carries a magic marker, version and the symbol payloads.
 */
export class XorFountainCodec {
  private constructor() {}

  /** Encodes data into systematic followed by pseudo-random XOR fountain symbols. */
  public static encode(
    data: Uint8Array | ArrayLike<number> | null | undefined,
    blockSize: number,
    symbolCount: number,
    seed: number | LongBits
  ): XorFountainSymbol[] {
    const bytes = toBytes(data, "Data");
    if (bytes.length === 0) {
      throw new InvalidArgumentError("Data must not be null or empty.");
    }
    if (!isInteger(blockSize) || blockSize <= 0) {
      throw new InvalidArgumentError("Block size must be positive.");
    }
    const blockCount = computeBlockCount(bytes.length, blockSize);
    if (!isInteger(symbolCount) || symbolCount < blockCount) {
      throw new InvalidArgumentError("Need at least one symbol per source block.");
    }
    const seedBits = seedToBits(seed);
    const blocks: Uint8Array[] = [];
    for (let block = 0; block < blockCount; block++) {
      const padded = new Uint8Array(blockSize);
      const offset = block * blockSize;
      const length = Math.min(blockSize, bytes.length - offset);
      for (let index = 0; index < length; index++) {
        padded[index] = bytes[offset + index];
      }
      blocks.push(padded);
    }
    const symbols: XorFountainSymbol[] = [];
    for (let index = 0; index < symbolCount; index++) {
      const symbolSeed =
        index < blockCount
          ? index
          : XorFountainCodec.randomSeed(blockCount, seedBits, index);
      const coefficients = XorFountainCodec.subsetForSymbol(blockCount, symbolSeed);
      const payload = new Uint8Array(blockSize);
      for (let block = 0; block < blockCount; block++) {
        if (coefficients[block]) xorBytes(payload, blocks[block]);
      }
      symbols.push(new XorFountainSymbol(symbolSeed, payload));
    }
    return symbols;
  }

  /** Selects the source block subset XORed into a symbol with the given seed. */
  public static subsetForSymbol(blockCount: number, symbolSeed: number): boolean[] {
    if (!isInteger(blockCount) || blockCount <= 0) {
      throw new InvalidArgumentError("Block count must be positive.");
    }
    if (!isInteger(symbolSeed)) {
      throw new InvalidArgumentError("Symbol seed must be an integer.");
    }
    const seedInt = symbolSeed | 0;
    if (seedInt >= 0 && seedInt < blockCount) {
      const systematic: boolean[] = [];
      for (let index = 0; index < blockCount; index++) {
        systematic.push(index === seedInt);
      }
      return systematic;
    }
    let state = mix(xorLongBits({ hi: 0, lo: seedInt >>> 0 }, GAMMA));
    const indices: number[] = [];
    for (let index = 0; index < blockCount; index++) indices.push(index);
    let degree: number;
    const selector = unitDouble(state);
    state = mix(addLongBits(state, { hi: 0, lo: 1 }));
    if (selector < DEGREE_ONE_THRESHOLD) {
      degree = DEGREE_ONE;
    } else if (selector < DEGREE_TWO_THRESHOLD) {
      degree = DEGREE_TWO;
    } else if (selector < DEGREE_THREE_THRESHOLD) {
      degree = DEGREE_THREE;
    } else {
      const maximum = Math.min(blockCount, MAXIMUM_RANDOM_DEGREE);
      degree =
        DEGREE_FOUR +
        (maximum > DEGREE_FOUR ? boundedInt(state, maximum - DEGREE_THREE) : 0);
    }
    degree = Math.max(DEGREE_ONE, Math.min(degree, blockCount));
    const currentState = state;
    for (let selected = 0; selected < degree; selected++) {
      const remaining = blockCount - selected;
      const swapState = mix(
        addLongBits(currentState, { hi: 0, lo: (selected + 1) >>> 0 })
      );
      const swap = selected + boundedInt(swapState, remaining);
      const temporary = indices[selected];
      indices[selected] = indices[swap];
      indices[swap] = temporary;
    }
    const result: boolean[] = [];
    for (let index = 0; index < blockCount; index++) result.push(false);
    for (let selected = 0; selected < degree; selected++) {
      result[indices[selected]] = true;
    }
    return result;
  }

  private static randomSeed(blockCount: number, seed: LongBits, index: number): number {
    const term = multiplyLongBits(intToBits(index), GAMMA);
    const mixed = mix(addLongBits(seed, term));
    const shifted = shiftRightUnsignedLongBits(mixed, SEED_SHIFT);
    const candidate = shifted.lo & SEED_MASK;
    const range = INTEGER_MAX_VALUE - blockCount;
    if (range <= 0) return Math.max(blockCount, candidate);
    return blockCount + (candidate % range);
  }
}

export default XorFountainCodec;
