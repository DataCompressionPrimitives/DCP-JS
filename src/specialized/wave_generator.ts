import { InvalidArgumentError } from "../errors.js";

/** Generates common periodic waveforms as double samples. */
export class WaveGenerator {
  private constructor() {}

  /** Generates a sine wave amplitude * sin(2*pi*f*n/fs). */
  public static generateSine(
    samples: number,
    frequency: number,
    sampleRate: number,
    amplitude: number
  ): number[] {
    WaveGenerator.validate(samples, frequency, sampleRate);
    const result: number[] = [];
    for (let index = 0; index < samples; index++) {
      result.push(amplitude * Math.sin(2.0 * Math.PI * frequency * index / sampleRate));
    }
    return result;
  }

  /** Generates a bipolar square wave with a 50 percent duty cycle. */
  public static generateSquare(
    samples: number,
    frequency: number,
    sampleRate: number,
    amplitude: number
  ): number[] {
    WaveGenerator.validate(samples, frequency, sampleRate);
    const result: number[] = [];
    for (let index = 0; index < samples; index++) {
      const phase =
        (frequency * index / sampleRate) - Math.floor(frequency * index / sampleRate);
      result.push(phase < 0.5 ? amplitude : -amplitude);
    }
    return result;
  }

  /** Generates a bipolar triangle wave with a range of -amplitude to amplitude. */
  public static generateTriangle(
    samples: number,
    frequency: number,
    sampleRate: number,
    amplitude: number
  ): number[] {
    WaveGenerator.validate(samples, frequency, sampleRate);
    const result: number[] = [];
    for (let index = 0; index < samples; index++) {
      let phase = (frequency * index / sampleRate) % 1.0;
      if (phase < 0.0) phase += 1.0;
      result.push(amplitude * (phase < 0.5 ? (4.0 * phase - 1.0) : (3.0 - 4.0 * phase)));
    }
    return result;
  }

  private static validate(samples: number, frequency: number, sampleRate: number): void {
    if (samples < 0) {
      throw new InvalidArgumentError("Samples cannot be negative: " + samples);
    }
    if (!(sampleRate > 0.0) || !isFinite(sampleRate)) {
      throw new InvalidArgumentError("Sample rate must be positive and finite.");
    }
    if (!isFinite(frequency)) {
      throw new InvalidArgumentError("Frequency must be finite.");
    }
  }
}

export default WaveGenerator;
