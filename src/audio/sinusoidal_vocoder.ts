import { BITS_IN_A_BYTE, BITS_IN_A_SHORT, BITS_IN_AN_INT } from "../constants.js";
import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { isInteger, javaRound } from "../util/numeric.js";

/** A single sinusoidal component of a vocoder frame. */
export class SinusoidalVocoderSinusoid {
  private readonly amplitudeValue: number;
  private readonly frequencyHzValue: number;
  private readonly phaseRadiansValue: number;

  constructor(amplitude: number, frequencyHz: number, phaseRadians: number) {
    if (!(amplitude >= 0.0) || !isFinite(amplitude)) {
      throw new InvalidArgumentError("Amplitude must be finite and non-negative.");
    }
    if (!(frequencyHz >= 0.0) || !isFinite(frequencyHz)) {
      throw new InvalidArgumentError("Frequency must be finite and non-negative.");
    }
    if (!isFinite(phaseRadians)) {
      throw new InvalidArgumentError("Phase must be finite.");
    }
    this.amplitudeValue = amplitude;
    this.frequencyHzValue = frequencyHz;
    this.phaseRadiansValue = phaseRadians;
  }

  /** Returns the component amplitude in sample units. */
  public amplitude(): number {
    return this.amplitudeValue;
  }

  /** Returns the component frequency in Hz. */
  public frequencyHz(): number {
    return this.frequencyHzValue;
  }

  /** Returns the component phase in radians. */
  public phaseRadians(): number {
    return this.phaseRadiansValue;
  }
}

/** Analyzed or decoded sinusoidal vocoder frame. */
export class SinusoidalVocoderFrame {
  private readonly sampleRateValue: number;
  private readonly sampleCountValue: number;
  private readonly sinusoidValues: SinusoidalVocoderSinusoid[];

  constructor(
    sampleRate: number,
    sampleCount: number,
    sinusoids: Array<SinusoidalVocoderSinusoid | null | undefined> | null | undefined
  ) {
    if (
      !isInteger(sampleRate) ||
      sampleRate <= 0 ||
      sampleRate > SinusoidalVocoder.MAXIMUM_SAMPLE_RATE
    ) {
      throw new InvalidArgumentError(
        "Sample rate must be in range 1-" + SinusoidalVocoder.MAXIMUM_SAMPLE_RATE + " Hz."
      );
    }
    if (!isInteger(sampleCount) || sampleCount <= 0) {
      throw new InvalidArgumentError("Sample count must be positive.");
    }
    if (
      sinusoids === null ||
      sinusoids === undefined ||
      sinusoids.length > SinusoidalVocoder.MAXIMUM_SINUSOIDS
    ) {
      throw new InvalidArgumentError(
        "Sinusoid list must not be null or exceed " +
          SinusoidalVocoder.MAXIMUM_SINUSOIDS +
          " entries."
      );
    }
    const copy: SinusoidalVocoderSinusoid[] = [];
    for (let index = 0; index < sinusoids.length; index++) {
      const sinusoid = sinusoids[index];
      if (sinusoid === null || sinusoid === undefined) {
        throw new InvalidArgumentError("Sinusoid entries must not be null.");
      }
      copy.push(sinusoid);
    }
    this.sampleRateValue = sampleRate;
    this.sampleCountValue = sampleCount;
    this.sinusoidValues = copy;
  }

  /** Returns the sample rate in Hz. */
  public sampleRate(): number {
    return this.sampleRateValue;
  }

  /** Returns the frame sample count. */
  public sampleCount(): number {
    return this.sampleCountValue;
  }

  /** Returns a copy of the frame sinusoid list. */
  public sinusoids(): SinusoidalVocoderSinusoid[] {
    return this.sinusoidValues.slice(0);
  }
}

function stableHypot(first: number, second: number): number {
  const absFirst = Math.abs(first);
  const absSecond = Math.abs(second);
  const maximum = Math.max(absFirst, absSecond);
  if (maximum === 0) return 0;
  const ratio = Math.min(absFirst, absSecond) / maximum;
  return maximum * Math.sqrt(1.0 + ratio * ratio);
}

/**
 * Sinusoidal vocoder frame analysis, synthesis and compact parameter framing.
 *
 * <p>Each frame is modeled as a sum of sinusoids (amplitude, frequency in Hz, phase in radians).
 * Analysis picks the strongest spectral peaks from a real DFT; synthesis regenerates the waveform
 * from the coded parameters. Frame parameters are quantized into a small bitstream (16-bit
 * amplitude in sample units, 32-bit deci-Hertz frequency and 16-bit phase) for side-channel or
 * low-rate speech experiments.
 */
export class SinusoidalVocoder {
  /** Maximum number of sinusoids representable in one frame. */
  public static readonly MAXIMUM_SINUSOIDS = 64;
  /** Maximum supported sample rate in Hz. */
  public static readonly MAXIMUM_SAMPLE_RATE = 1000000;
  private static readonly AMPLITUDE_BITS = BITS_IN_A_SHORT;
  private static readonly FREQUENCY_BITS = BITS_IN_AN_INT;
  private static readonly PHASE_BITS = BITS_IN_A_SHORT;
  private static readonly COUNT_BITS = BITS_IN_A_BYTE;
  private static readonly AMPLITUDE_QUANTIZATION_MAX = (1 << BITS_IN_A_SHORT) - 1.0;
  private static readonly PHASE_QUANTIZATION_MAX = (1 << BITS_IN_A_SHORT) - 1.0;
  private static readonly DECIHERTZ_PER_HERTZ = 10.0;
  private static readonly FULL_TURN = 2.0 * Math.PI;

  private constructor() {}

  /** Analyzes samples into the strongest sinusoidal spectral peaks. */
  public static analyze(
    samples: ArrayLike<number> | null | undefined,
    sampleRate: number,
    sinusoidCount: number
  ): SinusoidalVocoderFrame {
    if (samples === null || samples === undefined || samples.length === 0) {
      throw new InvalidArgumentError("Samples must not be null or empty.");
    }
    if (
      !isInteger(sampleRate) ||
      sampleRate <= 0 ||
      sampleRate > SinusoidalVocoder.MAXIMUM_SAMPLE_RATE
    ) {
      throw new InvalidArgumentError(
        "Sample rate must be in range 1-" + SinusoidalVocoder.MAXIMUM_SAMPLE_RATE + " Hz."
      );
    }
    const maximumBins = Math.floor(samples.length / 2) + 1;
    if (
      !isInteger(sinusoidCount) ||
      sinusoidCount < 1 ||
      sinusoidCount > SinusoidalVocoder.MAXIMUM_SINUSOIDS ||
      sinusoidCount > maximumBins
    ) {
      throw new InvalidArgumentError("Invalid sinusoid count for the frame.");
    }
    const length = samples.length;
    const real: number[] = [];
    const imaginary: number[] = [];
    for (let bin = 0; bin < maximumBins; bin++) {
      let sumReal = 0.0;
      let sumImaginary = 0.0;
      for (let sample = 0; sample < length; sample++) {
        const angle = (-2.0 * Math.PI * bin * sample) / length;
        const value = samples[sample];
        sumReal += value * Math.cos(angle);
        sumImaginary += value * Math.sin(angle);
      }
      real.push(sumReal);
      imaginary.push(sumImaginary);
    }
    const magnitude: number[] = [];
    for (let bin = 0; bin < maximumBins; bin++) {
      magnitude.push(stableHypot(real[bin], imaginary[bin]));
    }
    const peaks: number[] = [];
    for (let bin = 0; bin < maximumBins; bin++) {
      const left = bin > 0 ? magnitude[bin - 1] : -1.0;
      const right = bin + 1 < maximumBins ? magnitude[bin + 1] : -1.0;
      if (magnitude[bin] > 0.0 && magnitude[bin] >= left && magnitude[bin] >= right) {
        peaks.push(bin);
      }
    }
    peaks.sort(function (first: number, second: number): number {
      const firstMagnitude = magnitude[first];
      const secondMagnitude = magnitude[second];
      if (firstMagnitude > secondMagnitude) return -1;
      if (firstMagnitude < secondMagnitude) return 1;
      return first - second;
    });
    const selected: number[] = [];
    for (let index = 0; index < peaks.length; index++) {
      if (selected.length >= sinusoidCount) break;
      const bin = peaks[index];
      let nearExisting = false;
      for (let existingIndex = 0; existingIndex < selected.length; existingIndex++) {
        if (Math.abs(selected[existingIndex] - bin) <= 1) {
          nearExisting = true;
          break;
        }
      }
      if (!nearExisting) selected.push(bin);
    }
    if (selected.length < sinusoidCount) {
      for (let index = 0; index < peaks.length; index++) {
        if (selected.length >= sinusoidCount) break;
        if (selected.indexOf(peaks[index]) < 0) selected.push(peaks[index]);
      }
    }
    const sinusoids: SinusoidalVocoderSinusoid[] = [];
    for (let index = 0; index < selected.length; index++) {
      const bin = selected[index];
      const scale =
        bin === 0 || bin === maximumBins - 1 ? 1.0 / length : 2.0 / length;
      const amplitude = magnitude[bin] * scale;
      const frequency = (bin * sampleRate) / length;
      const phase = Math.atan2(imaginary[bin], real[bin]);
      sinusoids.push(new SinusoidalVocoderSinusoid(amplitude, frequency, phase));
    }
    return new SinusoidalVocoderFrame(sampleRate, length, sinusoids);
  }

  /** Synthesizes samples from a frame of sinusoids. */
  public static synthesize(frame: SinusoidalVocoderFrame | null | undefined): number[] {
    if (frame === null || frame === undefined) {
      throw new InvalidArgumentError("Frame must not be null.");
    }
    const samples: number[] = [];
    const sinusoids = frame.sinusoids();
    const sampleRate = frame.sampleRate();
    const sampleCount = frame.sampleCount();
    for (let sample = 0; sample < sampleCount; sample++) {
      let value = 0.0;
      for (let index = 0; index < sinusoids.length; index++) {
        const sinusoid = sinusoids[index];
        const angle =
          (2.0 * Math.PI * sinusoid.frequencyHz() * sample) / sampleRate +
          sinusoid.phaseRadians();
        value += sinusoid.amplitude() * Math.cos(angle);
      }
      const rounded = javaRound(value);
      samples.push(Math.round(Math.max(-32768, Math.min(32767, rounded))));
    }
    return samples;
  }

  /** Writes a frame's quantized parameters to the output stream. */
  public static encodeTo(
    output: BitOutputStream | null | undefined,
    frame: SinusoidalVocoderFrame | null | undefined
  ): void {
    if (output === null || output === undefined) {
      throw new InvalidArgumentError("Output must not be null.");
    }
    if (frame === null || frame === undefined) {
      throw new InvalidArgumentError("Frame must not be null.");
    }
    new UnsignedInteger(frame.sampleRate(), BITS_IN_AN_INT).writeTo(output);
    new UnsignedInteger(frame.sampleCount(), BITS_IN_AN_INT).writeTo(output);
    const sinusoids = frame.sinusoids();
    new UnsignedInteger(sinusoids.length, SinusoidalVocoder.COUNT_BITS).writeTo(output);
    for (let index = 0; index < sinusoids.length; index++) {
      const sinusoid = sinusoids[index];
      const amplitude = javaRound(
        Math.min(SinusoidalVocoder.AMPLITUDE_QUANTIZATION_MAX, sinusoid.amplitude())
      );
      const frequency = javaRound(
        sinusoid.frequencyHz() * SinusoidalVocoder.DECIHERTZ_PER_HERTZ
      );
      const wrappedPhase =
        sinusoid.phaseRadians() -
        2.0 *
          Math.PI *
          Math.floor(
            (sinusoid.phaseRadians() + Math.PI) / (2.0 * Math.PI)
          );
      const phase =
        javaRound(
          ((wrappedPhase + Math.PI) / SinusoidalVocoder.FULL_TURN) *
            SinusoidalVocoder.PHASE_QUANTIZATION_MAX
        ) & 0xffff;
      new UnsignedInteger(amplitude, SinusoidalVocoder.AMPLITUDE_BITS).writeTo(output);
      new UnsignedInteger(frequency, SinusoidalVocoder.FREQUENCY_BITS).writeTo(output);
      new UnsignedInteger(phase, SinusoidalVocoder.PHASE_BITS).writeTo(output);
    }
  }

  /** Reads quantized frame parameters from the input stream. */
  public static decodeFrom(
    input: BitInputStream | null | undefined
  ): SinusoidalVocoderFrame {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("Input must not be null.");
    }
    const sampleRate = new UnsignedInteger(BITS_IN_AN_INT).readFrom(input).value();
    const sampleCount = new UnsignedInteger(BITS_IN_AN_INT).readFrom(input).value();
    const count = new UnsignedInteger(SinusoidalVocoder.COUNT_BITS).readFrom(input).value();
    if (count > SinusoidalVocoder.MAXIMUM_SINUSOIDS) {
      throw new InvalidArgumentError("Encoded sinusoid count exceeds the maximum.");
    }
    const sinusoids: SinusoidalVocoderSinusoid[] = [];
    for (let index = 0; index < count; index++) {
      const amplitude = new UnsignedInteger(SinusoidalVocoder.AMPLITUDE_BITS)
        .readFrom(input)
        .value();
      const frequency =
        new UnsignedInteger(SinusoidalVocoder.FREQUENCY_BITS).readFrom(input).value() /
        SinusoidalVocoder.DECIHERTZ_PER_HERTZ;
      const phaseValue = new UnsignedInteger(SinusoidalVocoder.PHASE_BITS)
        .readFrom(input)
        .value();
      const phase =
        (phaseValue * SinusoidalVocoder.FULL_TURN) /
          SinusoidalVocoder.PHASE_QUANTIZATION_MAX -
        Math.PI;
      sinusoids.push(new SinusoidalVocoderSinusoid(amplitude, frequency, phase));
    }
    return new SinusoidalVocoderFrame(sampleRate, sampleCount, sinusoids);
  }
}

export default SinusoidalVocoder;
