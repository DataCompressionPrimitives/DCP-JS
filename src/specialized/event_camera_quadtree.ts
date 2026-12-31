import { InvalidArgumentError } from "../errors.js";
import { Quadtree } from "./quadtree.js";

/** Event-camera quadtree grouping with per-block timestamp-delta compression. */
export class EventCameraQuadtree {
  private constructor() {}

  /** Groups events into quadtree blocks and encodes timestamps as per-block deltas. */
  public static encode(
    events: ArrayLike<EventCameraQuadtree.Event | null | undefined> | null | undefined,
    width: number,
    height: number,
    minimumBlockSize: number,
    maximumBlockSize: number
  ): EventCameraQuadtree.Result {
    if (events === null || events === undefined) {
      throw new InvalidArgumentError("Events must not be null.");
    }
    for (let index = 0; index < events.length; index++) {
      const event = events[index];
      if (event === null || event === undefined) {
        throw new InvalidArgumentError("Event must not be null.");
      }
      if (event.x < 0 || event.x >= width || event.y < 0 || event.y >= height) {
        throw new InvalidArgumentError("Event coordinates are outside the sensor.");
      }
    }
    const source = events as ArrayLike<EventCameraQuadtree.Event>;
    const blocks = Quadtree.partition(
      width,
      height,
      minimumBlockSize,
      maximumBlockSize,
      function (block: Quadtree.Block): boolean {
        return EventCameraQuadtree.containsEvent(source, block);
      }
    );
    const assigned: EventCameraQuadtree.Event[][] = [];
    for (let index = 0; index < blocks.length; index++) assigned.push([]);
    for (let index = 0; index < source.length; index++) {
      const event = source[index];
      const blockIndex = EventCameraQuadtree.findBlock(blocks, event.x, event.y);
      if (blockIndex < 0) {
        throw new InvalidArgumentError("No quadtree block contains an event.");
      }
      assigned[blockIndex].push(event);
    }
    const blockX: number[] = [];
    const blockY: number[] = [];
    const blockSize: number[] = [];
    const counts: number[] = [];
    const firstTimestamps: number[] = [];
    for (let block = 0; block < blocks.length; block++) {
      blockX.push(0);
      blockY.push(0);
      blockSize.push(0);
      counts.push(0);
      firstTimestamps.push(0);
    }
    const eventX: number[] = [];
    const eventY: number[] = [];
    const deltas: number[] = [];
    const polarities: boolean[] = [];
    let write = 0;
    for (let block = 0; block < blocks.length; block++) {
      const definition = blocks[block];
      blockX[block] = definition.x;
      blockY[block] = definition.y;
      blockSize[block] = definition.size;
      const blockEvents = assigned[block];
      EventCameraQuadtree.sortByTimestamp(blockEvents);
      counts[block] = blockEvents.length;
      if (blockEvents.length === 0) continue;
      firstTimestamps[block] = blockEvents[0].timestamp;
      let previous = 0;
      for (let index = 0; index < blockEvents.length; index++) {
        const event = blockEvents[index];
        eventX.push(event.x);
        eventY.push(event.y);
        deltas.push(event.timestamp - previous);
        polarities.push(event.polarity);
        previous = event.timestamp;
        write++;
      }
    }
    return new EventCameraQuadtree.Result(
      width,
      height,
      minimumBlockSize,
      maximumBlockSize,
      blockX,
      blockY,
      blockSize,
      counts,
      firstTimestamps,
      eventX,
      eventY,
      deltas,
      polarities
    );
  }

  /** Reconstructs block-grouped events from an encoded result. */
  public static decode(result: EventCameraQuadtree.Result | null | undefined): EventCameraQuadtree.Event[] {
    if (result === null || result === undefined) {
      throw new InvalidArgumentError("Result must not be null.");
    }
    const blockCounts = result.blockEventCounts();
    const deltas = result.timestampDeltas();
    const xs = result.eventX();
    const ys = result.eventY();
    const polarities = result.polarity();
    const events: EventCameraQuadtree.Event[] = [];
    let read = 0;
    for (let block = 0; block < result.blockCount(); block++) {
      let timestamp = 0;
      for (let index = 0; index < blockCounts[block]; index++) {
        timestamp += deltas[read];
        events.push(new EventCameraQuadtree.Event(xs[read], ys[read], timestamp, polarities[read]));
        read++;
      }
    }
    return events;
  }

  private static containsEvent(
    events: ArrayLike<EventCameraQuadtree.Event>,
    block: Quadtree.Block
  ): boolean {
    for (let index = 0; index < events.length; index++) {
      const event = events[index];
      if (event.x >= block.x &&
          event.x < block.x + block.size &&
          event.y >= block.y &&
          event.y < block.y + block.size) {
        return true;
      }
    }
    return false;
  }

  private static findBlock(blocks: Quadtree.Block[], x: number, y: number): number {
    for (let index = 0; index < blocks.length; index++) {
      const block = blocks[index];
      if (x >= block.x && x < block.x + block.size &&
          y >= block.y && y < block.y + block.size) {
        return index;
      }
    }
    return -1;
  }

  private static sortByTimestamp(events: EventCameraQuadtree.Event[]): void {
    for (let index = 1; index < events.length; index++) {
      const current = events[index];
      let position = index - 1;
      while (position >= 0 && events[position].timestamp > current.timestamp) {
        events[position + 1] = events[position];
        position--;
      }
      events[position + 1] = current;
    }
  }
}

export namespace EventCameraQuadtree {
  /** Immutable event-camera sample. */
  export class Event {
    public readonly x: number;
    public readonly y: number;
    public readonly timestamp: number;
    public readonly polarity: boolean;

    constructor(x: number, y: number, timestamp: number, polarity: boolean) {
      this.x = x;
      this.y = y;
      this.timestamp = timestamp;
      this.polarity = polarity;
    }
  }

  /** Immutable quadtree-grouped event stream. */
  export class Result {
    private readonly widthValue: number;
    private readonly heightValue: number;
    private readonly minimumBlockSizeValue: number;
    private readonly maximumBlockSizeValue: number;
    private readonly blockXValues: number[];
    private readonly blockYValues: number[];
    private readonly blockSizeValues: number[];
    private readonly blockEventCountValues: number[];
    private readonly blockFirstTimestampValues: number[];
    private readonly eventXValues: number[];
    private readonly eventYValues: number[];
    private readonly timestampDeltaValues: number[];
    private readonly polarityValues: boolean[];

    constructor(
      width: number,
      height: number,
      minimumBlockSize: number,
      maximumBlockSize: number,
      blockX: number[],
      blockY: number[],
      blockSize: number[],
      blockEventCounts: number[],
      blockFirstTimestamp: number[],
      eventX: number[],
      eventY: number[],
      timestampDeltas: number[],
      polarity: boolean[]
    ) {
      this.widthValue = width;
      this.heightValue = height;
      this.minimumBlockSizeValue = minimumBlockSize;
      this.maximumBlockSizeValue = maximumBlockSize;
      this.blockXValues = EventCameraQuadtree.Result.copyNumbers(blockX);
      this.blockYValues = EventCameraQuadtree.Result.copyNumbers(blockY);
      this.blockSizeValues = EventCameraQuadtree.Result.copyNumbers(blockSize);
      this.blockEventCountValues = EventCameraQuadtree.Result.copyNumbers(blockEventCounts);
      this.blockFirstTimestampValues = EventCameraQuadtree.Result.copyNumbers(blockFirstTimestamp);
      this.eventXValues = EventCameraQuadtree.Result.copyNumbers(eventX);
      this.eventYValues = EventCameraQuadtree.Result.copyNumbers(eventY);
      this.timestampDeltaValues = EventCameraQuadtree.Result.copyNumbers(timestampDeltas);
      this.polarityValues = EventCameraQuadtree.Result.copyBooleans(polarity);
    }

    width(): number { return this.widthValue; }
    height(): number { return this.heightValue; }
    minimumBlockSize(): number { return this.minimumBlockSizeValue; }
    maximumBlockSize(): number { return this.maximumBlockSizeValue; }
    blockCount(): number { return this.blockXValues.length; }
    eventCount(): number { return this.eventXValues.length; }
    blockX(): number[] { return EventCameraQuadtree.Result.copyNumbers(this.blockXValues); }
    blockY(): number[] { return EventCameraQuadtree.Result.copyNumbers(this.blockYValues); }
    blockSize(): number[] { return EventCameraQuadtree.Result.copyNumbers(this.blockSizeValues); }
    blockEventCounts(): number[] {
      return EventCameraQuadtree.Result.copyNumbers(this.blockEventCountValues);
    }
    blockFirstTimestamp(): number[] {
      return EventCameraQuadtree.Result.copyNumbers(this.blockFirstTimestampValues);
    }
    eventX(): number[] { return EventCameraQuadtree.Result.copyNumbers(this.eventXValues); }
    eventY(): number[] { return EventCameraQuadtree.Result.copyNumbers(this.eventYValues); }
    timestampDeltas(): number[] {
      return EventCameraQuadtree.Result.copyNumbers(this.timestampDeltaValues);
    }
    polarity(): boolean[] { return EventCameraQuadtree.Result.copyBooleans(this.polarityValues); }

    private static copyNumbers(source: number[]): number[] {
      const copy: number[] = [];
      for (let index = 0; index < source.length; index++) copy.push(source[index]);
      return copy;
    }

    private static copyBooleans(source: boolean[]): boolean[] {
      const copy: boolean[] = [];
      for (let index = 0; index < source.length; index++) copy.push(source[index]);
      return copy;
    }
  }
}

export default EventCameraQuadtree;
