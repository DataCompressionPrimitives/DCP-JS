import { InvalidArgumentError } from "../errors.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { isInteger } from "../util/numeric.js";

/** Abstract base type for unique derivable symbols. */
export abstract class Symbol implements BitStreamSerializable<Symbol> {
  protected readonly index: number;
  protected occurences = 0;

  constructor(indexValue: number) {
    if (!isInteger(indexValue)) {
      throw new InvalidArgumentError("Symbol index must be an integer: " + indexValue);
    }
    this.index = indexValue;
  }

  /** Returns the immutable symbol index. */
  public indexValue(): number {
    return this.index;
  }

  /** Increments and returns the occurrence counter. */
  public incrementAndGet(): number {
    ++this.occurences;
    return this.occurences;
  }

  /** Returns the occurrence counter. */
  public numberOfOccurences(): number {
    return this.occurences;
  }

  /** Key identifying this symbol's distinct value within its type. */
  public key(): number {
    return this.index;
  }

  /** Reads a symbol payload from the stream. */
  public abstract readFrom(bitInputStream: BitInputStream): Symbol;

  /** Writes a symbol payload to the stream. */
  public abstract writeTo(bitOutputStream: BitOutputStream): void;
}

export default Symbol;

