import { InvalidArgumentError } from "../errors.js";

type AccelerationFunction = (step: number, dimension: number, positions: number[]) => number;
type AccelerationSource = SymplecticIntegrator.Acceleration | AccelerationFunction | null | undefined;

/** Symplectic Euler particle trajectory integrator with energy and momentum diagnostics. */
export class SymplecticIntegrator {
  private constructor() {}

  /** Integrates positions and velocities, returning immutable trajectory diagnostics. */
  public static simulate(
    initialPositions: ArrayLike<number> | null | undefined,
    initialVelocities: ArrayLike<number> | null | undefined,
    steps: number,
    timeStep: number,
    acceleration: AccelerationSource
  ): SymplecticIntegrator.Result {
    if (initialPositions === null || initialPositions === undefined ||
        initialVelocities === null || initialVelocities === undefined) {
      throw new InvalidArgumentError("Initial positions and velocities must not be null.");
    }
    if (initialPositions.length !== initialVelocities.length) {
      throw new InvalidArgumentError("Positions and velocities must have equal lengths.");
    }
    if (steps < 0) {
      throw new InvalidArgumentError("Steps must be non-negative.");
    }
    if (!(timeStep > 0.0) || !isFinite(timeStep)) {
      throw new InvalidArgumentError("Time step must be positive and finite.");
    }
    if (acceleration === null || acceleration === undefined) {
      throw new InvalidArgumentError("Acceleration must not be null.");
    }
    const dimensions = initialPositions.length;
    const positions: number[] = [];
    const velocities: number[] = [];
    for (let index = 0; index < dimensions; index++) {
      positions.push(initialPositions[index]);
      velocities.push(initialVelocities[index]);
    }
    const source = acceleration;
    const initialEnergy =
      SymplecticIntegrator.kineticEnergy(velocities) +
      SymplecticIntegrator.potentialEnergy(positions, source, 0);
    const initialMomentum = SymplecticIntegrator.momentum(velocities);
    for (let step = 0; step < steps; step++) {
      for (let dimension = 0; dimension < dimensions; dimension++) {
        velocities[dimension] +=
          SymplecticIntegrator.accelerate(source, step, dimension, positions) * timeStep;
      }
      for (let dimension = 0; dimension < dimensions; dimension++) {
        positions[dimension] += velocities[dimension] * timeStep;
      }
    }
    const finalEnergy =
      SymplecticIntegrator.kineticEnergy(velocities) +
      SymplecticIntegrator.potentialEnergy(positions, source, steps);
    const finalMomentum = SymplecticIntegrator.momentum(velocities);
    return new SymplecticIntegrator.Result(
      positions,
      velocities,
      initialEnergy,
      finalEnergy,
      initialMomentum,
      finalMomentum
    );
  }

  private static accelerate(
    acceleration: SymplecticIntegrator.Acceleration | AccelerationFunction,
    step: number,
    dimension: number,
    positions: number[]
  ): number {
    if (typeof acceleration === "function") {
      return acceleration(step, dimension, positions);
    }
    return acceleration.accelerate(step, dimension, positions);
  }

  private static kineticEnergy(velocities: number[]): number {
    let energy = 0.0;
    for (let index = 0; index < velocities.length; index++) {
      energy += 0.5 * velocities[index] * velocities[index];
    }
    return energy;
  }

  private static potentialEnergy(
    positions: number[],
    acceleration: SymplecticIntegrator.Acceleration | AccelerationFunction,
    step: number
  ): number {
    let energy = 0.0;
    for (let dimension = 0; dimension < positions.length; dimension++) {
      energy += -0.5 * positions[dimension] *
        SymplecticIntegrator.accelerate(acceleration, step, dimension, positions);
    }
    return energy;
  }

  private static momentum(velocities: number[]): number {
    let momentum = 0.0;
    for (let index = 0; index < velocities.length; index++) momentum += velocities[index];
    return momentum;
  }
}

export namespace SymplecticIntegrator {
  /** Position-dependent acceleration provider. */
  export interface Acceleration {
    accelerate(step: number, dimension: number, positions: number[]): number;
  }

  /** Immutable trajectory result. */
  export class Result {
    private readonly positionsValue: number[];
    private readonly velocitiesValue: number[];
    private readonly initialEnergyValue: number;
    private readonly finalEnergyValue: number;
    private readonly initialMomentumValue: number;
    private readonly finalMomentumValue: number;

    constructor(
      positions: number[],
      velocities: number[],
      initialEnergy: number,
      finalEnergy: number,
      initialMomentum: number,
      finalMomentum: number
    ) {
      this.positionsValue = SymplecticIntegrator.Result.copy(positions);
      this.velocitiesValue = SymplecticIntegrator.Result.copy(velocities);
      this.initialEnergyValue = initialEnergy;
      this.finalEnergyValue = finalEnergy;
      this.initialMomentumValue = initialMomentum;
      this.finalMomentumValue = finalMomentum;
    }

    positions(): number[] {
      return SymplecticIntegrator.Result.copy(this.positionsValue);
    }

    velocities(): number[] {
      return SymplecticIntegrator.Result.copy(this.velocitiesValue);
    }

    initialEnergy(): number { return this.initialEnergyValue; }
    finalEnergy(): number { return this.finalEnergyValue; }
    initialMomentum(): number { return this.initialMomentumValue; }
    finalMomentum(): number { return this.finalMomentumValue; }

    private static copy(source: number[]): number[] {
      const copy: number[] = [];
      for (let index = 0; index < source.length; index++) copy.push(source[index]);
      return copy;
    }
  }
}

export default SymplecticIntegrator;
