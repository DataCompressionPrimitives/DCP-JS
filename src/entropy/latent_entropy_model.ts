/** Minimal entropy-model interface for quantized latent residuals. */
export interface LatentEntropyModel {
  /** Returns the number of symbols supported by the model. */
  alphabetSize(): number;
  /** Returns the unnormalized probability of a symbol. */
  probability(symbol: number): number;
}

export default LatentEntropyModel;
