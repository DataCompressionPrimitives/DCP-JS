import { InvalidArgumentError } from "../errors.js";

/** Shared adaptive order-0 frequency model initialized uniformly over byte symbols. */
export class AdaptiveFrequencyModel {
  /** Number of byte symbols tracked by the model. */
  public static readonly SYMBOL_COUNT = 256;
  private static readonly RESCALE_THRESHOLD = 32768;

  private readonly frequencies: number[];
  private totalFrequency: number;

  /** Creates a model with frequency 1 for every byte symbol. */
  constructor() {
    this.frequencies = [];
    this.totalFrequency = 0;
    for (let symbol = 0; symbol < AdaptiveFrequencyModel.SYMBOL_COUNT; symbol++) {
      this.frequencies.push(1);
      this.totalFrequency += 1;
    }
  }

  private validateSymbol(symbol: number): void {
    if (typeof symbol !== "number" || !isFinite(symbol) || Math.floor(symbol) !== symbol
        || symbol < 0 || symbol >= AdaptiveFrequencyModel.SYMBOL_COUNT) {
      throw new InvalidArgumentError("Symbol out of range. Symbol: " + symbol);
    }
  }

  /** Returns the sum of all symbol frequencies. */
  public total(): number {
    return this.totalFrequency;
  }

  /** Returns the current frequency of a byte symbol. */
  public frequency(symbol: number): number {
    this.validateSymbol(symbol);
    return this.frequencies[symbol];
  }

  /** Returns the cumulative frequency of all symbols strictly below the given symbol. */
  public cumulative(symbol: number): number {
    this.validateSymbol(symbol);
    let cumulative = 0;
    for (let index = 0; index < symbol; index++) {
      cumulative += this.frequencies[index];
    }
    return cumulative;
  }

  /** Resolves a cumulative value in [0, total) to its byte symbol. */
  public symbolForValue(value: number): number {
    if (typeof value !== "number" || !isFinite(value) || Math.floor(value) !== value || value < 0) {
      throw new InvalidArgumentError("Adaptive model value out of range. Value: " + value);
    }
    let cumulative = 0;
    for (let symbol = 0; symbol < AdaptiveFrequencyModel.SYMBOL_COUNT; symbol++) {
      const next = cumulative + this.frequencies[symbol];
      if (value < next) return symbol;
      cumulative = next;
    }
    throw new InvalidArgumentError("Adaptive model value out of range. Value: " + value);
  }

  /** Increments a symbol's frequency, rescaling all frequencies when the threshold is reached. */
  public update(symbol: number): void {
    this.validateSymbol(symbol);
    this.frequencies[symbol]++;
    this.totalFrequency++;
    if (this.totalFrequency >= AdaptiveFrequencyModel.RESCALE_THRESHOLD) {
      this.totalFrequency = 0;
      for (let index = 0; index < AdaptiveFrequencyModel.SYMBOL_COUNT; index++) {
        this.frequencies[index] = Math.floor((this.frequencies[index] + 1) / 2);
        this.totalFrequency += this.frequencies[index];
      }
    }
  }
}

export default AdaptiveFrequencyModel;
