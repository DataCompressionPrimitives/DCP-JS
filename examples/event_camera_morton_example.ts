import {
  Base128Varint,
  Bit,
  ByteArrayBitOutputStream,
  EventCameraQuadtree,
  Morton3D,
  javaRound
} from "dcp-js";

/** Sensor parameters for the synthetic event-camera stream. */
export const EVENT_CAMERA_WIDTH = 64;
export const EVENT_CAMERA_HEIGHT = 64;
export const EVENT_CAMERA_EVENT_COUNT = 512;
export const EVENT_CAMERA_PREFIX_EVENTS = 64;
export const EVENT_CAMERA_MINIMUM_BLOCK = 4;
export const EVENT_CAMERA_MAXIMUM_BLOCK = 32;
export const EVENT_CAMERA_TIME_RESOLUTION_BITS = 10;
export const EVENT_CAMERA_RAW_BYTES_PER_EVENT = 4 * 2 + 8 + 1;
export const EVENT_CAMERA_EVENT_CLUSTERS = 4;
export const EVENT_CAMERA_CLUSTER_SPACING = 12;
export const EVENT_CAMERA_CLUSTER_JITTER = 3;
export const EVENT_CAMERA_TIME_STEP = 4;

/** Summary of Morton ordering and quadtree encoding for synthetic events. */
export interface EventCameraMortonResult {
  eventCount: number;
  blockCount: number;
  temporalPrefixDistance: number;
  mortonPrefixDistance: number;
  rawBytes: number;
  encodedBytes: number;
  roundTrip: boolean;
}

function clamp(value: number, minimum: number, maximum: number): number {
  if (value < minimum) return minimum;
  if (value > maximum) return maximum;
  return value;
}

function sortedCopy(events: EventCameraQuadtree.Event[]): EventCameraQuadtree.Event[] {
  const copy = events.slice(0);
  for (let index = 1; index < copy.length; index++) {
    const current = copy[index];
    let position = index - 1;
    while (position >= 0) {
      const previous = copy[position];
      const after =
        previous.timestamp > current.timestamp ||
        (previous.timestamp === current.timestamp &&
          (previous.x > current.x ||
            (previous.x === current.x && previous.y > current.y)));
      if (!after) break;
      copy[position + 1] = previous;
      position--;
    }
    copy[position + 1] = current;
  }
  return copy;
}

function temporalSort(events: EventCameraQuadtree.Event[]): EventCameraQuadtree.Event[] {
  const copy = events.slice(0);
  for (let index = 1; index < copy.length; index++) {
    const current = copy[index];
    let position = index - 1;
    while (position >= 0 && copy[position].timestamp > current.timestamp) {
      copy[position + 1] = copy[position];
      position--;
    }
    copy[position + 1] = current;
  }
  return copy;
}

/** Sparse event-camera temporal stream with Morton ordering and quadtree deltas. */
export class EventCameraMortonExample {
  private constructor() {}

  /** Generates a deterministic sparse event stream with moving clusters. */
  public static generateEvents(): EventCameraQuadtree.Event[] {
    const events: EventCameraQuadtree.Event[] = [];
    const jitter = EVENT_CAMERA_CLUSTER_JITTER * 2 + 1;
    for (let index = 0; index < EVENT_CAMERA_EVENT_COUNT; index++) {
      const cluster = index % EVENT_CAMERA_EVENT_CLUSTERS;
      const drift = Math.floor(index / 32);
      const centerX =
        (EVENT_CAMERA_CLUSTER_SPACING +
          cluster * EVENT_CAMERA_CLUSTER_SPACING +
          drift) %
        EVENT_CAMERA_WIDTH;
      const centerY =
        (18 +
          ((cluster * 11) % 24) +
          Math.floor(drift / 2)) %
        EVENT_CAMERA_HEIGHT;
      const x = clamp(
        centerX +
          ((index * 7) % jitter) -
          EVENT_CAMERA_CLUSTER_JITTER,
        0,
        EVENT_CAMERA_WIDTH - 1
      );
      const y = clamp(
        centerY +
          ((index * 11) % jitter) -
          EVENT_CAMERA_CLUSTER_JITTER,
        0,
        EVENT_CAMERA_HEIGHT - 1
      );
      const timestamp =
        index * EVENT_CAMERA_TIME_STEP + ((index * 13) % 5);
      events.push(
        new EventCameraQuadtree.Event(x, y, timestamp, (index & 1) === 0)
      );
    }
    return events;
  }

  /** Orders events by the Morton code of quantized (x, y, time) coordinates. */
  public static mortonOrder(
    events: EventCameraQuadtree.Event[]
  ): EventCameraQuadtree.Event[] {
    let maximumTimestamp = 0;
    for (let index = 0; index < events.length; index++) {
      if (events[index].timestamp > maximumTimestamp) {
        maximumTimestamp = events[index].timestamp;
      }
    }
    const timeMaximum = (1 << EVENT_CAMERA_TIME_RESOLUTION_BITS) - 1;
    const x: number[] = [];
    const y: number[] = [];
    const time: number[] = [];
    for (let index = 0; index < events.length; index++) {
      const event = events[index];
      x.push(event.x);
      y.push(event.y);
      time.push(
        maximumTimestamp === 0
          ? 0
          : javaRound(
              (event.timestamp / maximumTimestamp) * timeMaximum
            )
      );
    }
    const order = Morton3D.sortOrder(x, y, time);
    const sorted: EventCameraQuadtree.Event[] = [];
    for (let index = 0; index < order.length; index++) {
      sorted.push(events[order[index]]);
    }
    return sorted;
  }

  /** Average Manhattan spatial step over the first events. */
  public static averagePrefixDistance(
    events: EventCameraQuadtree.Event[] | null | undefined
  ): number {
    if (events === null || events === undefined) return 0.0;
    const limit = Math.min(EVENT_CAMERA_PREFIX_EVENTS, events.length);
    if (limit < 2) return 0.0;
    let total = 0.0;
    for (let index = 1; index < limit; index++) {
      total +=
        Math.abs(events[index].x - events[index - 1].x) +
        Math.abs(events[index].y - events[index - 1].y);
    }
    return total / (limit - 1);
  }

  /** Reports whether two event sequences contain the same events. */
  public static sameEventMultiset(
    expected: EventCameraQuadtree.Event[],
    actual: EventCameraQuadtree.Event[]
  ): boolean {
    if (expected.length !== actual.length) return false;
    const left = sortedCopy(expected);
    const right = sortedCopy(actual);
    for (let index = 0; index < left.length; index++) {
      if (
        left[index].x !== right[index].x ||
        left[index].y !== right[index].y ||
        left[index].timestamp !== right[index].timestamp ||
        left[index].polarity !== right[index].polarity
      ) {
        return false;
      }
    }
    return true;
  }

  /** Estimates the serialized size of a quadtree result with base-128 varints. */
  public static estimateSerializedBytes(
    result: EventCameraQuadtree.Result
  ): number {
    const output = new ByteArrayBitOutputStream();
    Base128Varint.writeUnsigned(output, result.width());
    Base128Varint.writeUnsigned(output, result.height());
    Base128Varint.writeUnsigned(output, result.minimumBlockSize());
    Base128Varint.writeUnsigned(output, result.maximumBlockSize());
    Base128Varint.writeUnsigned(output, result.blockCount());
    Base128Varint.writeUnsigned(output, result.eventCount());
    const blockX = result.blockX();
    const blockY = result.blockY();
    const blockSize = result.blockSize();
    const counts = result.blockEventCounts();
    const firstTimestamps = result.blockFirstTimestamp();
    for (let block = 0; block < result.blockCount(); block++) {
      Base128Varint.writeUnsigned(output, blockX[block]);
      Base128Varint.writeUnsigned(output, blockY[block]);
      Base128Varint.writeUnsigned(output, blockSize[block]);
      Base128Varint.writeUnsigned(output, counts[block]);
      Base128Varint.writeUnsigned(output, firstTimestamps[block]);
    }
    const eventX = result.eventX();
    const eventY = result.eventY();
    const deltas = result.timestampDeltas();
    const polarities = result.polarity();
    for (let index = 0; index < result.eventCount(); index++) {
      Base128Varint.writeUnsigned(output, eventX[index]);
      Base128Varint.writeUnsigned(output, eventY[index]);
      Base128Varint.writeUnsigned(output, deltas[index]);
      output.writeBit(polarities[index] ? Bit.TRUE : Bit.FALSE);
    }
    output.flushBits();
    return output.toByteArray().length;
  }

  /** Runs the event-camera Morton coherence and quadtree round-trip demo. */
  public static run(): EventCameraMortonResult {
    const events = EventCameraMortonExample.generateEvents();
    const temporal = temporalSort(events);
    const temporalPrefixDistance =
      EventCameraMortonExample.averagePrefixDistance(temporal);
    const morton = EventCameraMortonExample.mortonOrder(events);
    const mortonPrefixDistance =
      EventCameraMortonExample.averagePrefixDistance(morton);
    const encoded = EventCameraQuadtree.encode(
      morton,
      EVENT_CAMERA_WIDTH,
      EVENT_CAMERA_HEIGHT,
      EVENT_CAMERA_MINIMUM_BLOCK,
      EVENT_CAMERA_MAXIMUM_BLOCK
    );
    const decoded = EventCameraQuadtree.decode(encoded);
    const roundTrip = EventCameraMortonExample.sameEventMultiset(events, decoded);
    const encodedBytes = EventCameraMortonExample.estimateSerializedBytes(encoded);
    return {
      eventCount: events.length,
      blockCount: encoded.blockCount(),
      temporalPrefixDistance: temporalPrefixDistance,
      mortonPrefixDistance: mortonPrefixDistance,
      rawBytes: events.length * EVENT_CAMERA_RAW_BYTES_PER_EVENT,
      encodedBytes: encodedBytes,
      roundTrip: roundTrip
    };
  }
}

/** Convenience alias mirroring EventCameraMortonExample.generateEvents. */
export function generateEventCameraEvents(): EventCameraQuadtree.Event[] {
  return EventCameraMortonExample.generateEvents();
}

/** Convenience wrapper mirroring EventCameraMortonExample.run. */
export function runEventCameraMorton(): EventCameraMortonResult {
  return EventCameraMortonExample.run();
}

export default EventCameraMortonExample;
