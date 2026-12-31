import { javaRound } from "dcp-js";

const SIREN_HIDDEN = 16;
const SIREN_EPOCHS = 1500;
const SIREN_LEARNING_RATE = 0.05;
const SIREN_TRAIN_SAMPLES = 65;

function sirenLoss(
  inputWeights: number[],
  inputBiases: number[],
  outputWeights: number[],
  inputs: number[],
  targets: number[]
): number {
  let loss = 0.0;
  for (let sample = 0; sample < inputs.length; sample++) {
    let prediction = 0.0;
    for (let neuron = 0; neuron < SIREN_HIDDEN; neuron++) {
      prediction += outputWeights[neuron] *
        Math.sin(inputWeights[neuron] * inputs[sample] + inputBiases[neuron]);
    }
    const error = prediction - targets[sample];
    loss += error * error;
  }
  return loss / inputs.length;
}

function sirenQuantize(value: number): number {
  let clamped = value;
  if (clamped < -1.5) {
    clamped = -1.5;
  }
  if (clamped > 1.5) {
    clamped = 1.5;
  }
  const rounded = javaRound((clamped + 1.5) / 3.0 * 255.0 - 128.0);
  return rounded & 0xff;
}

function sirenDequantize(value: number): number {
  return (((value & 0xff) + 128.0) / 255.0) * 3.0 - 1.5;
}

function sirenPackQuantized(values: number[]): Uint8Array {
  const result = new Uint8Array(values.length);
  for (let index = 0; index < values.length; index++) {
    result[index] = sirenQuantize(values[index]);
  }
  return result;
}

/** Byte-quantized trained coordinate model. */
export class SirenCoordinateModel {
  public readonly inputWeights: Uint8Array;
  public readonly inputBiases: Uint8Array;
  public readonly outputWeights: Uint8Array;
  public readonly initialLossValue: number;
  public readonly finalLossValue: number;

  constructor(
    inputWeights: Uint8Array,
    inputBiases: Uint8Array,
    outputWeights: Uint8Array,
    initialLoss: number,
    finalLoss: number
  ) {
    this.inputWeights = new Uint8Array(inputWeights);
    this.inputBiases = new Uint8Array(inputBiases);
    this.outputWeights = new Uint8Array(outputWeights);
    this.initialLossValue = initialLoss;
    this.finalLossValue = finalLoss;
  }

  /** Evaluates the quantized sinusoidal network at coordinate x. */
  public evaluate(x: number): number {
    let sum = 0.0;
    for (let neuron = 0; neuron < SIREN_HIDDEN; neuron++) {
      sum += sirenDequantize(this.outputWeights[neuron]) * Math.sin(
        sirenDequantize(this.inputWeights[neuron]) * x +
          sirenDequantize(this.inputBiases[neuron])
      );
    }
    return sum;
  }

  /** Returns the initial training loss. */
  public initialLoss(): number {
    return this.initialLossValue;
  }

  /** Returns the final training loss. */
  public finalLoss(): number {
    return this.finalLossValue;
  }

  /** Returns the number of byte-quantized model parameters. */
  public parameterCount(): number {
    return this.inputWeights.length + this.inputBiases.length + this.outputWeights.length;
  }
}

export interface SirenSummary {
  parameters: number;
  initialLoss: number;
  finalLoss: number;
  sample: number;
  target: number;
}

/** Small quantized SIREN-style coordinate network demo. */
export class SirenCoordinateExample {
  public static readonly HIDDEN = SIREN_HIDDEN;
  public static readonly EPOCHS = SIREN_EPOCHS;
  public static readonly LEARNING_RATE = SIREN_LEARNING_RATE;
  public static readonly TRAIN_SAMPLES = SIREN_TRAIN_SAMPLES;
  public static readonly Model = SirenCoordinateModel;

  private constructor() {}

  /** Trains the sinusoidal coordinate network and returns its quantized model. */
  public static train(): SirenCoordinateModel {
    const inputWeights: number[] = [];
    const inputBiases: number[] = [];
    const outputWeights: number[] = [];
    for (let neuron = 0; neuron < SIREN_HIDDEN; neuron++) {
      inputWeights.push(Math.PI * (1.0 + (neuron % 4) * 0.5));
      inputBiases.push(Math.sin(neuron * 1.7) * 0.5);
      outputWeights.push(Math.cos(neuron * 0.9) / SIREN_HIDDEN);
    }
    const inputs: number[] = [];
    const targets: number[] = [];
    for (let sample = 0; sample < SIREN_TRAIN_SAMPLES; sample++) {
      const value = -1.0 + 2.0 * sample / (SIREN_TRAIN_SAMPLES - 1);
      inputs.push(value);
      targets.push(Math.sin(Math.PI * value));
    }
    const initialLoss = sirenLoss(inputWeights, inputBiases, outputWeights, inputs, targets);
    const inputGradient: number[] = [];
    const biasGradient: number[] = [];
    const outputGradient: number[] = [];
    const activations: number[] = [];
    for (let neuron = 0; neuron < SIREN_HIDDEN; neuron++) {
      inputGradient.push(0.0);
      biasGradient.push(0.0);
      outputGradient.push(0.0);
      activations.push(0.0);
    }
    for (let epoch = 0; epoch < SIREN_EPOCHS; epoch++) {
      for (let neuron = 0; neuron < SIREN_HIDDEN; neuron++) {
        inputGradient[neuron] = 0.0;
        biasGradient[neuron] = 0.0;
        outputGradient[neuron] = 0.0;
      }
      for (let sample = 0; sample < SIREN_TRAIN_SAMPLES; sample++) {
        const x = inputs[sample];
        let prediction = 0.0;
        for (let neuron = 0; neuron < SIREN_HIDDEN; neuron++) {
          const preActivation = inputWeights[neuron] * x + inputBiases[neuron];
          activations[neuron] = Math.sin(preActivation);
          prediction += outputWeights[neuron] * activations[neuron];
        }
        const error = prediction - targets[sample];
        for (let neuron = 0; neuron < SIREN_HIDDEN; neuron++) {
          outputGradient[neuron] += error * activations[neuron];
          const derivative = outputWeights[neuron] *
            Math.cos(inputWeights[neuron] * x + inputBiases[neuron]);
          inputGradient[neuron] += error * derivative * x;
          biasGradient[neuron] += error * derivative;
        }
      }
      const scale = SIREN_LEARNING_RATE / SIREN_TRAIN_SAMPLES;
      for (let neuron = 0; neuron < SIREN_HIDDEN; neuron++) {
        outputWeights[neuron] -= scale * outputGradient[neuron];
        inputWeights[neuron] -= scale * inputGradient[neuron];
        inputBiases[neuron] -= scale * biasGradient[neuron];
      }
    }
    const finalLoss = sirenLoss(inputWeights, inputBiases, outputWeights, inputs, targets);
    return new SirenCoordinateModel(
      sirenPackQuantized(inputWeights),
      sirenPackQuantized(inputBiases),
      sirenPackQuantized(outputWeights),
      initialLoss,
      finalLoss
    );
  }

  /** Trains the SIREN coordinate model and summarizes a sample evaluation. */
  public static run(): SirenSummary {
    const model = SirenCoordinateExample.train();
    const sample = model.evaluate(0.25);
    const target = Math.sin(Math.PI * 0.25);
    return {
      parameters: model.parameterCount(),
      initialLoss: model.initialLoss(),
      finalLoss: model.finalLoss(),
      sample: sample,
      target: target
    };
  }

  public static main(_args?: string[]): void {
    const summary = SirenCoordinateExample.run();
    console.log(
      "SIREN coordinate demo: parameters=" + summary.parameters +
        " loss " + summary.initialLoss.toFixed(6) + " -> " + summary.finalLoss.toFixed(6) +
        " f(0.25)=" + summary.sample.toFixed(6) + " target=" + summary.target.toFixed(6)
    );
  }
}

export { SirenCoordinateModel as SirenModel };

export function trainSiren(): SirenCoordinateModel {
  return SirenCoordinateExample.train();
}

export function runSiren(): SirenSummary {
  return SirenCoordinateExample.run();
}

export default SirenCoordinateExample;
