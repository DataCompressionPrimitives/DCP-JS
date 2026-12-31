import { InvalidArgumentError, InvalidStateError } from "../errors.js";

/** Shared normalized ANS frequency table and cumulative table helpers. */
export class AnsFrequencyTable {
  /** Number of byte symbols in a frequency table. */
  public static readonly SYMBOL_COUNT = 256;
  /** Number of bits in the normalized total frequency. */
  public static readonly SCALE_BITS = 12;
  /** Normalized total frequency. */
  public static readonly TOTAL_FREQUENCY = 4096;

  private constructor() {}

  private static validateCounts(counts: ArrayLike<number>, label: string): void {
    if (counts === null || counts === undefined) {
      throw new InvalidArgumentError(label + " must not be null.");
    }
    if (counts.length < AnsFrequencyTable.SYMBOL_COUNT) {
      throw new InvalidArgumentError(label + " must contain at least " + AnsFrequencyTable.SYMBOL_COUNT + " entries.");
    }
    for (let symbol = 0; symbol < AnsFrequencyTable.SYMBOL_COUNT; symbol++) {
      const value = counts[symbol];
      if (typeof value !== "number" || !isFinite(value) || Math.floor(value) !== value || value < 0) {
        throw new InvalidArgumentError(label + " must contain non-negative integers. Index: " + symbol);
      }
    }
  }

  /** Normalizes 256 symbol counts into frequencies summing to TOTAL_FREQUENCY. */
  public static normalize(counts: ArrayLike<number>, totalCount: number): number[] {
    AnsFrequencyTable.validateCounts(counts, "Counts");
    if (typeof totalCount !== "number" || !isFinite(totalCount)
        || Math.floor(totalCount) !== totalCount || totalCount <= 0) {
      throw new InvalidArgumentError("Total count must be positive. Total count: " + totalCount);
    }
    const frequencies: number[] = [];
    const presentSymbols: number[] = [];
    for (let symbol = 0; symbol < AnsFrequencyTable.SYMBOL_COUNT; symbol++) {
      frequencies.push(0);
      if (counts[symbol] > 0) presentSymbols.push(symbol);
    }
    if (presentSymbols.length === 0) {
      throw new InvalidArgumentError("At least one symbol count must be positive.");
    }
    if (presentSymbols.length === 1) {
      frequencies[presentSymbols[0]] = AnsFrequencyTable.TOTAL_FREQUENCY;
      return frequencies;
    }
    let sum = 0;
    for (let present = 0; present < presentSymbols.length; present++) {
      const symbol = presentSymbols[present];
      const quotient = (counts[symbol] * AnsFrequencyTable.TOTAL_FREQUENCY) / totalCount;
      frequencies[symbol] = Math.max(1, Math.floor(quotient));
      sum += frequencies[symbol];
    }
    while (sum < AnsFrequencyTable.TOTAL_FREQUENCY) {
      let bestSymbol = presentSymbols[0];
      for (let present = 0; present < presentSymbols.length; present++) {
        const symbol = presentSymbols[present];
        if (counts[symbol] > counts[bestSymbol]
            || (counts[symbol] === counts[bestSymbol] && symbol < bestSymbol)) {
          bestSymbol = symbol;
        }
      }
      frequencies[bestSymbol]++;
      sum++;
    }
    while (sum > AnsFrequencyTable.TOTAL_FREQUENCY) {
      let bestSymbol = -1;
      for (let present = 0; present < presentSymbols.length; present++) {
        const symbol = presentSymbols[present];
        if (frequencies[symbol] > 1
            && (bestSymbol === -1
                || frequencies[symbol] > frequencies[bestSymbol]
                || (frequencies[symbol] === frequencies[bestSymbol] && symbol < bestSymbol))) {
          bestSymbol = symbol;
        }
      }
      if (bestSymbol === -1) {
        throw new InvalidStateError("Unable to normalize ANS frequencies.");
      }
      frequencies[bestSymbol]--;
      sum--;
    }
    return frequencies;
  }

  /** Computes the starting cumulative frequency for each symbol. */
  public static cumulative(frequencies: ArrayLike<number>): number[] {
    if (frequencies === null || frequencies === undefined) {
      throw new InvalidArgumentError("Frequencies must not be null.");
    }
    if (frequencies.length < AnsFrequencyTable.SYMBOL_COUNT) {
      throw new InvalidArgumentError("Frequencies must contain at least " + AnsFrequencyTable.SYMBOL_COUNT + " entries.");
    }
    const cumulative: number[] = [];
    let sum = 0;
    for (let symbol = 0; symbol < AnsFrequencyTable.SYMBOL_COUNT; symbol++) {
      const value = frequencies[symbol];
      if (typeof value !== "number" || !isFinite(value) || Math.floor(value) !== value || value < 0) {
        throw new InvalidArgumentError("Frequencies must contain non-negative integers. Index: " + symbol);
      }
      cumulative.push(sum);
      sum += value;
    }
    return cumulative;
  }
}

export default AnsFrequencyTable;
