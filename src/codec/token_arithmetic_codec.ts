import { Bit } from "../bit/bit.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import { writeUnsigned } from "../bit/bit_stream_codec_support.js";
import { normalizeBytes } from "./huffman_codec.js";
import type { BitStreamCodec } from "../bit/codec.js";

const SCALE_BITS = 12;
const TOTAL = 1 << SCALE_BITS;
const MODULUS = 4294967296;
const HALF = 2147483648;
const QUARTER = 1073741824;
const THREE_QUARTERS = 3221225472;

/** Caller-supplied token probability model. */
export interface TokenDistribution {
  /** Returns the unnormalized probability of a token at a sequence position. */
  probability(position: number, token: number): number;
}

/** Immutable token coding hint supplying token count, alphabet size and model. */
export class TokenArithmeticHint {
  private readonly tokenCountValue: number;
  private readonly alphabetSizeValue: number;
  private readonly distributionValue: TokenDistribution;

  /** Creates a token coding hint after validating its parameters. */
  constructor(tokenCount: number, alphabetSize: number, distribution: TokenDistribution) {
    if (
      tokenCount < 0 ||
      Math.floor(tokenCount) !== tokenCount ||
      !isFinite(tokenCount)
    ) {
      throw new InvalidArgumentError("Token count must be non-negative: " + tokenCount);
    }
    if (
      alphabetSize < 1 ||
      alphabetSize > 256 ||
      Math.floor(alphabetSize) !== alphabetSize
    ) {
      throw new InvalidArgumentError("Alphabet size must be in range 1-256: " + alphabetSize);
    }
    if (distribution === null || distribution === undefined) {
      throw new InvalidArgumentError("Token distribution must not be null.");
    }
    this.tokenCountValue = tokenCount;
    this.alphabetSizeValue = alphabetSize;
    this.distributionValue = distribution;
  }

  /** Returns the number of tokens. */
  public tokenCount(): number {
    return this.tokenCountValue;
  }

  /** Returns the alphabet size. */
  public alphabetSize(): number {
    return this.alphabetSizeValue;
  }

  /** Returns the token probability model. */
  public distribution(): TokenDistribution {
    return this.distributionValue;
  }
}

/** 32-bit arithmetic coding encoder mirroring the Java engine. */
class ArithmeticEncoder {
  private readonly output: BitOutputStream;
  private low = 0;
  private high = MODULUS - 1;
  private pendingBits = 0;

  constructor(output: BitOutputStream) {
    this.output = output;
  }

  public encode(symbolLow: number, symbolHigh: number, total: number): void {
    const range = this.high - this.low + 1;
    const newLow = this.low + Math.floor((range * symbolLow) / total);
    const newHigh = this.low + Math.floor((range * symbolHigh) / total) - 1;
    this.low = newLow;
    this.high = newHigh;
    for (;;) {
      if (this.high < HALF) {
        this.outputBit(false);
        this.outputPendingBits(true);
      } else if (this.low >= HALF) {
        this.outputBit(true);
        this.outputPendingBits(false);
        this.low -= HALF;
        this.high -= HALF;
      } else if (this.low >= QUARTER && this.high < THREE_QUARTERS) {
        this.pendingBits++;
        this.low -= QUARTER;
        this.high -= QUARTER;
      } else {
        break;
      }
      this.low = (this.low * 2) % MODULUS;
      this.high = (this.high * 2 + 1) % MODULUS;
    }
  }

  public finish(): void {
    this.pendingBits++;
    if (this.low < QUARTER) {
      this.outputBit(false);
      this.outputPendingBits(true);
    } else {
      this.outputBit(true);
      this.outputPendingBits(false);
    }
  }

  private outputPendingBits(bitValue: boolean): void {
    for (let pending = 0; pending < this.pendingBits; pending++) {
      this.outputBit(bitValue);
    }
    this.pendingBits = 0;
  }

  private outputBit(bitValue: boolean): void {
    this.output.writeBit(bitValue ? Bit.TRUE : Bit.FALSE);
  }
}

/** 32-bit arithmetic coding decoder mirroring the Java engine. */
class ArithmeticDecoder {
  private readonly input: BitInputStream;
  private low = 0;
  private high = MODULUS - 1;
  private code = 0;

  constructor(input: BitInputStream) {
    this.input = input;
    for (let bitIter = 0; bitIter < 32; bitIter++) {
      this.code =
        (this.code * 2 + this.input.readBit().intValue()) % MODULUS;
    }
  }

  public value(total: number): number {
    const range = this.high - this.low + 1;
    return Math.floor((((this.code - this.low + 1) * total) - 1) / range);
  }

  public update(symbolLow: number, symbolHigh: number, total: number): void {
    const range = this.high - this.low + 1;
    const newLow = this.low + Math.floor((range * symbolLow) / total);
    const newHigh = this.low + Math.floor((range * symbolHigh) / total) - 1;
    this.low = newLow;
    this.high = newHigh;
    for (;;) {
      if (this.high < HALF) {
        // No offset adjustment needed.
      } else if (this.low >= HALF) {
        this.low -= HALF;
        this.high -= HALF;
        this.code -= HALF;
      } else if (this.low >= QUARTER && this.high < THREE_QUARTERS) {
        this.low -= QUARTER;
        this.high -= QUARTER;
        this.code -= QUARTER;
      } else {
        break;
      }
      this.low = (this.low * 2) % MODULUS;
      this.high = (this.high * 2 + 1) % MODULUS;
      this.code =
        (this.code * 2 + this.input.readBit().intValue()) % MODULUS;
    }
  }
}

/** Arithmetic token coder accepting caller-supplied per-position probability models. */
export class TokenArithmeticCodec implements BitStreamCodec<TokenArithmeticHint> {
  /** Convenience alias for the hint class, mirroring the Java nested Hint type. */
  public static readonly Hint = TokenArithmeticHint;

  /** Creates a token arithmetic codec. */
  constructor() {}

  /** Encodes tokens using the caller supplied per-position distributions. */
  public encodeTo(
    output: BitOutputStream,
    input: BitInputStream,
    hint: TokenArithmeticHint | null
  ): void {
    TokenArithmeticCodec.validate(output, input, hint);
    const resolvedHint = hint as TokenArithmeticHint;
    if (resolvedHint.tokenCount() === 0) return;
    const encoder = new ArithmeticEncoder(output);
    for (let position = 0; position < resolvedHint.tokenCount(); position++) {
      const token = input.readByte() & 0xff;
      if (token >= resolvedHint.alphabetSize()) {
        throw new InvalidArgumentError(
          "Token " + token + " exceeds alphabet size " + resolvedHint.alphabetSize()
        );
      }
      const table = TokenArithmeticCodec.buildTable(resolvedHint, position);
      const cumulative = table[0];
      const frequencies = table[1];
      if (frequencies[token] === 0) {
        throw new InvalidArgumentError(
          "Token " + token + " has zero probability at position " + position
        );
      }
      encoder.encode(
        cumulative[token],
        cumulative[token] + frequencies[token],
        TOTAL
      );
    }
    encoder.finish();
    writeUnsigned(output, 0, 32);
  }

  /** Decodes tokens using the caller supplied per-position distributions. */
  public decodeFrom(
    input: BitInputStream,
    output: BitOutputStream,
    hint: TokenArithmeticHint | null
  ): void {
    TokenArithmeticCodec.validate(output, input, hint);
    const resolvedHint = hint as TokenArithmeticHint;
    if (resolvedHint.tokenCount() === 0) return;
    const decoder = new ArithmeticDecoder(input);
    for (let position = 0; position < resolvedHint.tokenCount(); position++) {
      const table = TokenArithmeticCodec.buildTable(resolvedHint, position);
      const cumulative = table[0];
      const frequencies = table[1];
      const value = decoder.value(TOTAL);
      let token = 0;
      while (
        token < resolvedHint.alphabetSize() - 1 &&
        value >= cumulative[token] + frequencies[token]
      ) {
        token++;
      }
      if (frequencies[token] === 0) {
        throw new InvalidArgumentError("Token arithmetic table has no symbol for value.");
      }
      decoder.update(
        cumulative[token],
        cumulative[token] + frequencies[token],
        TOTAL
      );
      output.writeByte(token);
    }
  }

  /** Encodes bytes, defaulting to no hint when omitted (which is rejected). */
  public encode(
    data: Uint8Array | number[] | string,
    hint?: TokenArithmeticHint | null
  ): Uint8Array {
    const bytes = normalizeBytes(data, "Data");
    const output = new ByteArrayBitOutputStream();
    this.encodeTo(
      output,
      new ByteArrayBitInputStream(bytes),
      hint === undefined ? null : hint
    );
    return output.toBytes();
  }

  /** Decodes bytes of the hinted token count. */
  public decode(
    data: Uint8Array | number[] | string,
    hint?: TokenArithmeticHint | null
  ): Uint8Array {
    const bytes = normalizeBytes(data, "Encoded data");
    const output = new ByteArrayBitOutputStream();
    this.decodeFrom(
      new ByteArrayBitInputStream(bytes),
      output,
      hint === undefined ? null : hint
    );
    return output.toBytes();
  }

  private static buildTable(hint: TokenArithmeticHint, position: number): number[][] {
    const alphabetSize = hint.alphabetSize();
    const probabilities: number[] = [];
    let sum = 0.0;
    for (let token = 0; token < alphabetSize; token++) {
      const probability = hint.distribution().probability(position, token);
      if (!isFinite(probability) || probability < 0.0) {
        throw new InvalidArgumentError(
          "Invalid token probability at position " +
            position +
            " token " +
            token +
            ": " +
            probability
        );
      }
      probabilities.push(probability);
      sum += probability;
    }
    if (!(sum > 0.0)) {
      throw new InvalidArgumentError("Token distribution has zero total mass.");
    }
    const frequencies: number[] = [];
    for (let token = 0; token < alphabetSize; token++) frequencies.push(0);
    let total = 0;
    for (let token = 0; token < alphabetSize; token++) {
      if (probabilities[token] > 0.0) {
        frequencies[token] = Math.max(
          1,
          Math.round((probabilities[token] / sum) * TOTAL)
        );
        total += frequencies[token];
      }
    }
    while (total > TOTAL) {
      let largest = 0;
      for (let token = 1; token < alphabetSize; token++) {
        if (frequencies[token] > frequencies[largest]) largest = token;
      }
      if (frequencies[largest] <= 1) {
        throw new InvalidArgumentError("Unable to normalize token distribution.");
      }
      frequencies[largest]--;
      total--;
    }
    while (total < TOTAL) {
      let largest = 0;
      for (let token = 1; token < alphabetSize; token++) {
        if (frequencies[token] > frequencies[largest]) largest = token;
      }
      if (frequencies[largest] === 0) {
        frequencies[largest] = 1;
      } else {
        frequencies[largest]++;
      }
      total++;
    }
    const cumulative: number[] = [];
    let running = 0;
    for (let token = 0; token < alphabetSize; token++) {
      cumulative.push(running);
      running += frequencies[token];
    }
    return [cumulative, frequencies];
  }

  private static validate(
    output: BitOutputStream,
    input: BitInputStream,
    hint: TokenArithmeticHint | null
  ): void {
    if (output === null || output === undefined || input === null || input === undefined) {
      throw new InvalidArgumentError("Output and input streams must not be null.");
    }
    if (hint === null || hint === undefined) {
      throw new InvalidArgumentError("Token arithmetic hint must not be null.");
    }
  }
}

export default TokenArithmeticCodec;
