import { Bit } from "../../bit/bit.js";
import { InvalidArgumentError } from "../../errors.js";
import { BitInputStream } from "../bit_input_stream.js";

/** Bit input stream backed by an in-memory test bit string. */
export class MockBitInputStream extends BitInputStream {
  private readonly bitString: string;
  private bitIter = 0;

  constructor(bitString: string) {
    super();
    if (bitString === null || bitString === undefined) {
      throw new InvalidArgumentError("Given BitString is NULL.");
    }
    this.bitString = bitString;
  }

  override readBit(): Bit {
    const readChar = this.bitString.charAt(this.bitIter++);
    return Bit.valueOf(readChar);
  }

  override toString(): string {
    return this.bitString;
  }
}
