import { BITS_IN_A_BYTE } from "../../constants.js";
import { Bit } from "../../bit/bit.js";
import { BitOutputStream } from "../bit_output_stream.js";

/** Bit output stream recording written bits as a string. */
export class MockBitOutputStream extends BitOutputStream {
  private readonly bitString: string[] = [];

  constructor(_size?: number) {
    super();
  }

  override writeBit(bit: Bit): void {
    this.bitString.push(bit.value() ? "1" : "0");
  }

  override flushBits(): void {
    let remaining = this.bitString.length % BITS_IN_A_BYTE;
    if (remaining === 0) return;
    remaining = BITS_IN_A_BYTE - remaining;
    while (remaining > 0) {
      this.writeBit(Bit.FALSE);
      remaining--;
    }
  }

/** Provides the length operation. */
  public length(): number {
    return this.bitString.length;
  }

/** Converts the value to bit string. */
  public toBitString(): string {
    return this.bitString.join("");
  }

  override toString(): string {
    return this.toBitString();
  }
}
