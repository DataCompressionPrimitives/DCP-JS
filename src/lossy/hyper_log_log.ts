import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { writeBytes } from "../bit/bit_stream_codec_support.js";
import {
  LongBits,
  multiplyLongBits,
  numberOfLeadingZerosLongBits,
  shiftLeftLongBits,
  shiftRightUnsignedLongBits,
  toLongBits,
  xorLongBits
} from "../util/mix64_util.js";
import { requireInput, requireOutput } from "./lossy_support.js";

const MURMUR_MULTIPLIER_1: LongBits = { hi: 0xff51afd7, lo: 0xed558ccd };
const MURMUR_MULTIPLIER_2: LongBits = { hi: 0xc4ceb9fe, lo: 0x1a85ec53 };

/** HyperLogLog cardinality estimator with register SerDe. */
export class HyperLogLog {
  private readonly precisionValue: number;
  private readonly registers: Uint8Array;

  /** Creates a HyperLogLog sketch with precision in the range 4-16. */
  constructor(precision: number) {
    if (precision < 4 || precision > 16) {
      throw new InvalidArgumentError("Precision must be in range 4-16: " + precision);
    }
    this.precisionValue = precision;
    this.registers = new Uint8Array(1 << precision);
  }

  private static mix64(value: LongBits | number): LongBits {
    let hashed = toLongBits(value);
    hashed = multiplyLongBits(
      xorLongBits(hashed, shiftRightUnsignedLongBits(hashed, 33)),
      MURMUR_MULTIPLIER_1
    );
    hashed = multiplyLongBits(
      xorLongBits(hashed, shiftRightUnsignedLongBits(hashed, 33)),
      MURMUR_MULTIPLIER_2
    );
    return xorLongBits(hashed, shiftRightUnsignedLongBits(hashed, 33));
  }

  /** Adds a 64-bit value (safe integer or LongBits) to the sketch. */
  public add(value: LongBits | number): void {
    const hashed = HyperLogLog.mix64(value);
    const index = shiftRightUnsignedLongBits(hashed, 64 - this.precisionValue).lo;
    const remaining = shiftLeftLongBits(hashed, this.precisionValue);
    const leadingZeros = remaining.hi === 0 && remaining.lo === 0
      ? 64 - this.precisionValue + 1
      : numberOfLeadingZerosLongBits(remaining) + 1;
    if (leadingZeros > (this.registers[index] & 0xff)) {
      this.registers[index] = Math.min(255, leadingZeros);
    }
  }

  /** Returns the HyperLogLog cardinality estimate. */
  public estimate(): number {
    const registerCount = this.registers.length;
    let alpha: number;
    if (registerCount === 16) {
      alpha = 0.673;
    } else if (registerCount === 32) {
      alpha = 0.697;
    } else if (registerCount === 64) {
      alpha = 0.709;
    } else {
      alpha = 0.7213 / (1.0 + 1.079 / registerCount);
    }
    let sum = 0.0;
    let zeroCount = 0;
    for (let index = 0; index < this.registers.length; index++) {
      const value = this.registers[index] & 0xff;
      const shift = value & 63;
      const divisor = shift === 63 ? -9223372036854775808 : Math.pow(2, shift);
      sum += 1.0 / divisor;
      if (value === 0) zeroCount++;
    }
    let estimate = alpha * registerCount * registerCount / sum;
    if (estimate <= 2.5 * registerCount && zeroCount > 0) {
      estimate = registerCount * Math.log(registerCount / zeroCount);
    }
    return estimate;
  }

  /** Writes the precision and register bytes. */
  public writeTo(output: BitOutputStream | null | undefined): void {
    const out = requireOutput(output);
    new UnsignedInteger(this.precisionValue, 16).writeTo(out);
    writeBytes(out, this.registers);
  }

  /** Reads a HyperLogLog sketch written by writeTo. */
  public static readFrom(input: BitInputStream | null | undefined): HyperLogLog {
    const source = requireInput(input);
    const precision = new UnsignedInteger(16).readFrom(source).value();
    const decoded = new HyperLogLog(precision);
    source.readBytes(decoded.registers, 0, decoded.registers.length);
    return decoded;
  }
}

export default HyperLogLog;
