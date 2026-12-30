import { InvalidArgumentError } from "../errors.js";

/** A single immutable bit value with boolean and numeric helpers. */
export class Bit {
  public static readonly FALSE = new Bit(false);
  public static readonly TRUE = new Bit(true);

  private readonly bitValue: boolean;

  private constructor(bitValue: boolean) {
    this.bitValue = bitValue;
  }

/** Provides the valueOf operation. */
  public static valueOf(value: boolean | number | string): Bit {
    if (typeof value === "boolean") {
      return value ? Bit.TRUE : Bit.FALSE;
    }
    if (typeof value === "number") {
      if (value === 0) return Bit.FALSE;
      if (value === 1) return Bit.TRUE;
      throw new InvalidArgumentError("Value should be 0 or 1. Value: " + value);
    }
    if (value === "0") return Bit.FALSE;
    if (value === "1") return Bit.TRUE;
    throw new InvalidArgumentError("Value should be 0 or 1. Value: " + value);
  }

/** Creates a value from boolean. */
  public static fromBoolean(value: boolean): Bit {
    return Bit.valueOf(value);
  }

/** Provides the value operation. */
  public value(): boolean {
    return this.bitValue;
  }

/** Provides the intValue operation. */
  public intValue(): number {
    return this.bitValue ? 1 : 0;
  }

/** Provides the i operation. */
  public i(): number {
    return this.intValue();
  }

  toString(): string {
    return this.bitValue ? "1" : "0";
  }
}
