import { InvalidArgumentError } from "../errors.js";
import type { BitStreamCodec } from "../bit/codec.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { BitStreamTransform } from "./bit_stream_transform.js";
import { ChainedBitStreamCodec } from "./chained_bit_stream_codec.js";
import { decodeUtf8, encodeUtf8 } from "../object/text_codec.js";

const MAGIC = new Uint8Array([0x44, 0x47, 0x50, 0x48]);
const MAGIC_BYTES = MAGIC.length;
const VERSION = 1;
const MAXIMUM_NODES = 1024;

function writeUnsignedShort(output: BitOutputStream, value: number): void {
  output.writeByte((value >>> 8) & 0xff);
  output.writeByte(value & 0xff);
}

function readUnsignedShort(input: BitInputStream): number {
  return ((input.readByte() & 0xff) << 8) | (input.readByte() & 0xff);
}

/** Self-describing DAG frame codec for transform pipelines. */
export class TransformGraphCodec<H> implements BitStreamCodec<H> {
  private readonly terminal: BitStreamCodec<H>;
  private readonly nodes: TransformGraphCodec.Node<H>[];

  /** Creates a graph codec. The node list is the encode pipeline order and decode registry. */
  constructor(
    terminal: BitStreamCodec<H>,
    nodes: TransformGraphCodec.Node<H>[] | null | undefined
  ) {
    if (terminal === null || terminal === undefined) {
      throw new InvalidArgumentError("Terminal codec must not be null.");
    }
    if (nodes === null || nodes === undefined) {
      throw new InvalidArgumentError("Node list must not be null.");
    }
    if (nodes.length > MAXIMUM_NODES) {
      throw new InvalidArgumentError(
        "Graph node count exceeds maximum: " + MAXIMUM_NODES
      );
    }
    const copy: TransformGraphCodec.Node<H>[] = [];
    const registry: { [key: string]: boolean } = Object.create(null) as {
      [key: string]: boolean;
    };
    for (let index = 0; index < nodes.length; index++) {
      const node = nodes[index];
      if (node === null || node === undefined) {
        throw new InvalidArgumentError("Graph node must not be null.");
      }
      const nodeId = node.id();
      if (Object.prototype.hasOwnProperty.call(registry, nodeId)) {
        throw new InvalidArgumentError("Duplicate graph node id: " + nodeId);
      }
      registry[nodeId] = true;
      copy.push(node);
    }
    this.terminal = terminal;
    this.nodes = copy;
  }

  /** Returns the number of registered graph nodes. */
  public nodeCount(): number {
    return this.nodes.length;
  }

  /** Writes the graph header followed by the chained encoded bit stream. */
  public encodeTo(
    output: BitOutputStream,
    input: BitInputStream,
    hint: H
  ): void {
    if (output === null || output === undefined || input === null || input === undefined) {
      throw new InvalidArgumentError("Output and input streams must not be null.");
    }
    this.writeHeader(output);
    const chain = new ChainedBitStreamCodec<H>(
      this.terminal,
      this.nodeTransforms(this.nodes)
    );
    chain.encodeTo(output, input, hint);
  }

  /** Reads the graph header and decodes the chained bit stream. */
  public decodeFrom(
    input: BitInputStream,
    output: BitOutputStream,
    hint: H
  ): void {
    if (input === null || input === undefined || output === null || output === undefined) {
      throw new InvalidArgumentError("Input and output streams must not be null.");
    }
    const decodedNodes = this.readHeader(input);
    const chain = new ChainedBitStreamCodec<H>(
      this.terminal,
      this.nodeTransforms(decodedNodes)
    );
    chain.decodeFrom(input, output, hint);
  }

  private writeHeader(output: BitOutputStream): void {
    output.writeBytes(MAGIC, 0, MAGIC_BYTES);
    output.writeByte(VERSION);
    writeUnsignedShort(output, this.nodes.length);
    writeUnsignedShort(output, Math.max(0, this.nodes.length - 1));
    for (let index = 0; index < this.nodes.length; index++) {
      const idBytes = encodeUtf8(this.nodes[index].id());
      writeUnsignedShort(output, idBytes.length);
      output.writeBytes(idBytes, 0, idBytes.length);
    }
    for (let index = 0; index + 1 < this.nodes.length; index++) {
      writeUnsignedShort(output, index);
      writeUnsignedShort(output, index + 1);
    }
  }

  private readHeader(input: BitInputStream): TransformGraphCodec.Node<H>[] {
    const magic = new Uint8Array(MAGIC_BYTES);
    input.readBytes(magic, 0, magic.length);
    for (let index = 0; index < MAGIC_BYTES; index++) {
      if (magic[index] !== MAGIC[index]) {
        throw new InvalidArgumentError("Invalid transform graph magic.");
      }
    }
    const version = input.readByte() & 0xff;
    if (version !== VERSION) {
      throw new InvalidArgumentError(
        "Unsupported transform graph version: " + version
      );
    }
    const nodeCount = readUnsignedShort(input);
    if (nodeCount < 0 || nodeCount > MAXIMUM_NODES) {
      throw new InvalidArgumentError(
        "Transform graph node count out of range: " + nodeCount
      );
    }
    const edgeCount = readUnsignedShort(input);
    const expectedEdges = nodeCount === 0 ? 0 : nodeCount - 1;
    if (edgeCount !== expectedEdges) {
      throw new InvalidArgumentError(
        "Transform graph must contain " +
          expectedEdges +
          " edges for " +
          nodeCount +
          " nodes. Edges: " +
          edgeCount
      );
    }
    if (nodeCount === 0) {
      return [];
    }
    const ids: string[] = [];
    for (let index = 0; index < nodeCount; index++) {
      const idLength = readUnsignedShort(input);
      if (idLength <= 0) {
        throw new InvalidArgumentError("Transform graph node id is empty.");
      }
      const idBytes = new Uint8Array(idLength);
      input.readBytes(idBytes, 0, idLength);
      const id = decodeUtf8(idBytes);
      if (ids.indexOf(id) >= 0) {
        throw new InvalidArgumentError("Duplicate transform graph node id: " + id);
      }
      ids.push(id);
    }
    const next: number[] = [];
    const inDegree: number[] = [];
    for (let index = 0; index < nodeCount; index++) {
      next.push(-1);
      inDegree.push(0);
    }
    for (let index = 0; index < edgeCount; index++) {
      const from = readUnsignedShort(input);
      const to = readUnsignedShort(input);
      if (
        from < 0 ||
        from >= nodeCount ||
        to < 0 ||
        to >= nodeCount ||
        from === to
      ) {
        throw new InvalidArgumentError("Transform graph edge index is invalid.");
      }
      if (next[from] !== -1) {
        throw new InvalidArgumentError(
          "Transform graph node has multiple outgoing edges."
        );
      }
      next[from] = to;
      inDegree[to]++;
      if (inDegree[to] > 1) {
        throw new InvalidArgumentError(
          "Transform graph node has multiple incoming edges."
        );
      }
    }
    let start = -1;
    for (let index = 0; index < nodeCount; index++) {
      if (inDegree[index] === 0) {
        if (start !== -1) {
          throw new InvalidArgumentError("Transform graph is disconnected.");
        }
        start = index;
      }
    }
    if (start === -1) {
      throw new InvalidArgumentError("Transform graph has no start node.");
    }
    const visited: boolean[] = [];
    for (let index = 0; index < nodeCount; index++) visited.push(false);
    const ordered: TransformGraphCodec.Node<H>[] = [];
    let current = start;
    for (let index = 0; index < nodeCount; index++) {
      if (current < 0 || current >= nodeCount || visited[current]) {
        throw new InvalidArgumentError(
          "Transform graph is not a single acyclic path."
        );
      }
      visited[current] = true;
      const node = this.findNodeById(ids[current]);
      if (node === null) {
        throw new InvalidArgumentError(
          "Decoder registry does not contain transform node id: " + ids[current]
        );
      }
      ordered.push(node);
      current = next[current];
    }
    if (current !== -1) {
      throw new InvalidArgumentError(
        "Transform graph does not terminate at one node."
      );
    }
    return ordered;
  }

  private findNodeById(id: string): TransformGraphCodec.Node<H> | null {
    for (let index = 0; index < this.nodes.length; index++) {
      if (this.nodes[index].id() === id) {
        return this.nodes[index];
      }
    }
    return null;
  }

  private nodeTransforms(
    nodes: TransformGraphCodec.Node<H>[]
  ): BitStreamTransform<H>[] {
    const result: BitStreamTransform<H>[] = [];
    for (let index = 0; index < nodes.length; index++) {
      result.push(nodes[index].transform());
    }
    return result;
  }
}

/** Nested named transform node type matching Java's TransformGraphCodec.Node. */
export namespace TransformGraphCodec {
  /** Named transform node. */
  export class Node<H> {
    private readonly nodeId: string;
    private readonly nodeTransform: BitStreamTransform<H>;

    constructor(id: string, transform: BitStreamTransform<H>) {
      if (id === null || id === undefined || typeof id !== "string" || id.length === 0) {
        throw new InvalidArgumentError("Node id must not be null or empty.");
      }
      if (transform === null || transform === undefined) {
        throw new InvalidArgumentError("Node transform must not be null.");
      }
      if (encodeUtf8(id).length > 0xffff) {
        throw new InvalidArgumentError("Node id is too long for the graph header.");
      }
      this.nodeId = id;
      this.nodeTransform = transform;
    }

    /** Returns the node id. */
    public id(): string {
      return this.nodeId;
    }

    /** Returns the node transform. */
    public transform(): BitStreamTransform<H> {
      return this.nodeTransform;
    }
  }
}

export default TransformGraphCodec;
