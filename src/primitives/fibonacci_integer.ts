import { InvalidArgumentError } from "../errors.js";
import { Bit } from "../bit/bit.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamSerializable } from "../bit/codec.js";
import {
  MAX_SAFE_INTEGER_VALUE,
  MAX_SAFE_PLUS_ONE,
  requireNonNegativeSafeInteger
} from "./golomb_util.js";

const FIBONACCI_NUMBERS: number[] = (function buildFibonacciNumbers(): number[] {
  const numbers: number[] = [1, 2];
  while (true) {
    const lastValue = numbers[numbers.length - 1];
    const previousValue = numbers[numbers.length - 2];
    if (lastValue > MAX_SAFE_INTEGER_VALUE - previousValue) break;
    numbers.push(lastValue + previousValue);
  }
  return numbers;
})();

/**
 * Fibonacci (C1, order 2) coded non-negative integer.
 *
 * Value v is represented as v + 1 using Zeckendorf's theorem over Fibonacci numbers
 * 1, 2, 3, 5, 8, ... The digits are written from the lowest Fibonacci position and followed by
 * a terminating one bit, so every codeword ends in 11.
 */
export class FibonacciInteger implements BitStreamSerializable<FibonacciInteger> {
  private readonly integralValue: number;

  /** Creates a Fibonacci-coded integer (default 0). */
  constructor(integralValue: number = 0) {
    requireNonNegativeSafeInteger(integralValue);
    this.integralValue = integralValue;
  }

  private static shiftedUnsignedValue(value: number): number {
    return value + 1;
  }

  private static highestIndex(shiftedValue: number): number {
    for (let index = FIBONACCI_NUMBERS.length - 1; index >= 0; index--) {
      if (shiftedValue >= FIBONACCI_NUMBERS[index]) {
        return index;
      }
    }
    return -1;
  }

  /** Returns the encoded length of value in bits. */
  public static sizeInBitsForValue(value: number): number {
    requireNonNegativeSafeInteger(value);
    const shiftedValue = FibonacciInteger.shiftedUnsignedValue(value);
    const highest = FibonacciInteger.highestIndex(shiftedValue);
    return highest + 2;
  }

  /** Returns the integral value. */
  public value(): number {
    return this.integralValue;
  }

  /** Returns the encoded length in bits. */
  public getSizeInBits(): number {
    return FibonacciInteger.sizeInBitsForValue(this.integralValue);
  }

  /** Reads a Fibonacci-coded value from the input stream. */
  public readFrom(bitInputStream: BitInputStream): FibonacciInteger {
    let shiftedValue = 0;
    let previousBitSet = false;
    let fibonacciIndex = 0;
    while (true) {
      if (fibonacciIndex > FIBONACCI_NUMBERS.length + 1) {
        throw new InvalidArgumentError("Fibonacci value out of range.");
      }
      const currentBitSet = bitInputStream.readBit().value();
      if (currentBitSet) {
        if (previousBitSet) {
          break;
        }
        if (fibonacciIndex >= FIBONACCI_NUMBERS.length) {
          throw new InvalidArgumentError("Fibonacci value out of range.");
        }
        const fib = FIBONACCI_NUMBERS[fibonacciIndex];
        if (shiftedValue > MAX_SAFE_PLUS_ONE - fib) {
          throw new InvalidArgumentError("Fibonacci value out of range.");
        }
        shiftedValue += fib;
        previousBitSet = true;
      } else {
        previousBitSet = false;
      }
      fibonacciIndex++;
    }
    return new FibonacciInteger(shiftedValue - 1);
  }

  /** Writes the Fibonacci code to the output stream. */
  public writeTo(bitOutputStream: BitOutputStream): void {
    const shiftedValue = FibonacciInteger.shiftedUnsignedValue(this.integralValue);
    const highest = FibonacciInteger.highestIndex(shiftedValue);
    const digitBits: boolean[] = [];
    for (let index = 0; index <= highest; index++) {
      digitBits.push(false);
    }
    let remaining = shiftedValue;
    for (let index = highest; index >= 0; index--) {
      if (remaining >= FIBONACCI_NUMBERS[index]) {
        digitBits[index] = true;
        remaining -= FIBONACCI_NUMBERS[index];
      }
    }
    for (let index = 0; index <= highest; index++) {
      bitOutputStream.writeBit(digitBits[index] ? Bit.TRUE : Bit.FALSE);
    }
    bitOutputStream.writeBit(Bit.TRUE);
  }

  /** Compares this value with another FibonacciInteger or number. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (other === null || other === undefined) return false;
    if (other instanceof FibonacciInteger) return other.value() === this.value();
    if (typeof other === "number") return this.value() === other;
    return false;
  }

  /** Returns the decimal string representation of the value. */
  toString(): string {
    return String(this.integralValue);
  }
}
