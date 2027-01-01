import { DEFAULT_CUBE_SPACING } from '../config';
import { all, createWorld, F32, I32, numericComponent } from '@forge-ecs/core';

export const CubePosition = numericComponent({ x: F32, y: F32, z: F32 });
export const CubeRotation = numericComponent({ x: F32, y: F32, z: F32 });
const Spin = numericComponent({ x: F32, y: F32, z: F32 });
const Phase = numericComponent({ value: F32 });
const Color = numericComponent({ index: I32 });

export const CUBE_RENDER_STRIDE = 7;
export const MAX_STEP_SECONDS = 0.05;
const FULL_TURN = Math.PI * 2;

const Position = CubePosition;
const Rotation = CubeRotation;

export interface CubeWorldLifecycle {
  beforeDispose(world: ReturnType<typeof createWorld>): void;
  ready(world: ReturnType<typeof createWorld>): void;
}

/** Owns deterministic cube state in Forge ECS and exposes a packed renderer snapshot. */
export class CubeSimulation {
  private world = createWorld();
  private elapsedSeconds = 0;
  private cubeSpacing = DEFAULT_CUBE_SPACING;
  private currentSeed: number;
  private randomState = 0;
  private currentCount: number;
  private packedTransforms: Float32Array;
  private worldLifecycle: CubeWorldLifecycle | undefined;

  /** CPU time spent in the most recent ECS simulation step, in milliseconds. */
  lastStepCpuMs = 0;

  /** Creates a simulation and fills a centered lattice with reproducible cube state. */
  constructor(count: number, seed = 1) {
    this.validateCount(count);
    this.validateSeed(seed);
    this.currentCount = count;
    this.currentSeed = seed;
    this.packedTransforms = new Float32Array(count * CUBE_RENDER_STRIDE);
    this.populateWorld();
  }

  /** Number of cubes represented in the current snapshot. */
  get count(): number {
    return this.currentCount;
  }

  /** Packed xyz position, xyz Euler rotation in radians, and palette index per cube. */
  get renderData(): Float32Array {
    return this.packedTransforms;
  }

  /** Возвращает текущий рабочий мир Forge ECS для подключаемых инструментов. */
  get actualWorld(): ReturnType<typeof createWorld> {
    return this.world;
  }

  /** Подписывает инструменты на готовность мира и его замену. */
  observeWorldLifecycle(observer: CubeWorldLifecycle): () => void {
    this.worldLifecycle = observer;
    observer.ready(this.world);
    return () => {
      if (this.worldLifecycle === observer) this.worldLifecycle = undefined;
    };
  }

  /** Advances the simulation, clamping unusually large frame deltas to 50 ms. */
  step(dtSeconds: number, speed: number): void {
    this.validateStepInput(dtSeconds, speed);

    if (dtSeconds === 0 || speed === 0 || this.currentCount === 0) {
      this.lastStepCpuMs = 0;
      return;
    }

    const startedAt = performance.now();
    const dt = Math.min(dtSeconds, MAX_STEP_SECONDS) * speed;
    const elapsed = this.elapsedSeconds + dt;

    if (!Number.isFinite(dt) || !Number.isFinite(elapsed)) {
      throw new RangeError('Simulation time increment exceeds the finite numeric range');
    }

    this.elapsedSeconds = elapsed;
    const output = this.packedTransforms;

    this.world
      .query(all(Position, Rotation, Spin, Phase, Color))
      .forEachColumns((ids, positions, rotations, spins, phases, colors) => {
        for (const id of ids) {
          const phase = phases.value[id]!;
          const positionOffset = id * CUBE_RENDER_STRIDE;
          const wave = elapsed + phase;

          const x = positions.x[id]! + Math.sin(wave * 0.73) * 0.16;
          const y = positions.y[id]! + Math.sin(wave * 0.91 + phase) * 0.13;
          const z = positions.z[id]! + Math.cos(wave * 0.61) * 0.16;
          const rx = (rotations.x[id]! + spins.x[id]! * dt) % FULL_TURN;
          const ry = (rotations.y[id]! + spins.y[id]! * dt) % FULL_TURN;
          const rz = (rotations.z[id]! + spins.z[id]! * dt) % FULL_TURN;

          rotations.x[id] = rx;
          rotations.y[id] = ry;
          rotations.z[id] = rz;
          output[positionOffset] = x;
          output[positionOffset + 1] = y;
          output[positionOffset + 2] = z;
          output[positionOffset + 3] = rx;
          output[positionOffset + 4] = ry;
          output[positionOffset + 5] = rz;
          output[positionOffset + 6] = colors.index[id]!;
        }
      });

    this.lastStepCpuMs = performance.now() - startedAt;
  }

  /** Changes lattice spacing without replacing the world, rotations or elapsed time. */
  setSpacing(spacing: number): void {
    if (!Number.isFinite(spacing) || spacing <= 0) {
      throw new RangeError('Cube spacing must be a positive finite number');
    }
    if (spacing === this.cubeSpacing) return;
    const ratio = spacing / this.cubeSpacing;
    const output = this.packedTransforms;
    this.world.query(all(Position)).forEachColumns((ids, positions) => {
      for (const id of ids) {
        const offset = id * CUBE_RENDER_STRIDE;
        const x = positions.x[id]!;
        const y = positions.y[id]!;
        const z = positions.z[id]!;
        positions.x[id] = x * ratio;
        positions.y[id] = y * ratio;
        positions.z[id] = z * ratio;
        output[offset] = output[offset]! + positions.x[id]! - x;
        output[offset + 1] = output[offset + 1]! + positions.y[id]! - y;
        output[offset + 2] = output[offset + 2]! + positions.z[id]! - z;
      }
    });
    this.cubeSpacing = spacing;
  }

  /** Recreates the world and returns every cube to its deterministic initial state. */
  reset(count = this.currentCount, seed = this.currentSeed): void {
    this.validateCount(count);
    this.validateSeed(seed);
    this.replaceWorld(count, seed);
  }

  /** Changes lattice size and resets elapsed time using the requested seed. */
  resize(count: number, seed = this.currentSeed): void {
    this.reset(count, seed);
  }

  /** Releases ECS-owned storage and invalidates the current render snapshot. */
  dispose(): void {
    this.worldLifecycle?.beforeDispose(this.world);
    this.worldLifecycle = undefined;
    this.world.dispose();
    this.packedTransforms = new Float32Array(0);
    this.currentCount = 0;
    this.lastStepCpuMs = 0;
  }

  /** Validates count before any allocation or ECS world mutation. */
  private validateCount(count: number): void {
    if (
      !Number.isSafeInteger(count) ||
      count < 0 ||
      count > Math.floor(0x7fffffff / CUBE_RENDER_STRIDE)
    ) {
      throw new RangeError(
        'Cube count must be a non-negative safe integer within the supported buffer range',
      );
    }
  }

  /** Validates the numeric seed accepted by the deterministic generator. */
  private validateSeed(seed: number): void {
    if (!Number.isSafeInteger(seed)) {
      throw new RangeError('Seed must be a safe integer');
    }
  }

  /** Rejects invalid timing and speed inputs before mutating simulation state. */
  private validateStepInput(dtSeconds: number, speed: number): void {
    if (!Number.isFinite(dtSeconds) || dtSeconds < 0) {
      throw new RangeError('Delta time must be finite and non-negative');
    }

    if (!Number.isFinite(speed) || speed < 0) {
      throw new RangeError('Speed must be finite and non-negative');
    }
  }

  /** Disposes old ECS storage before rebuilding components and deterministic entities. */
  private replaceWorld(count: number, seed: number): void {
    const countChanged = count !== this.currentCount;
    this.worldLifecycle?.beforeDispose(this.world);
    this.world.dispose();
    this.world = createWorld();
    this.currentCount = count;
    this.currentSeed = seed;
    this.elapsedSeconds = 0;
    this.lastStepCpuMs = 0;
    if (countChanged) {
      this.packedTransforms = new Float32Array(count * CUBE_RENDER_STRIDE);
    } else {
      this.packedTransforms.fill(0);
    }

    this.populateWorld();
    this.worldLifecycle?.ready(this.world);
  }

  /** Creates a centered 3D lattice and writes its initial packed renderer records. */
  private populateWorld(): void {
    this.world.types
      .component(Position)
      .component(Rotation)
      .component(Spin)
      .component(Phase)
      .component(Color);
    this.world.initialize();

    const side = Math.ceil(Math.cbrt(this.currentCount));
    const center = (side - 1) * this.cubeSpacing * 0.5;
    this.randomState = this.currentSeed >>> 0;

    for (let index = 0; index < this.currentCount; index++) {
      const x = (index % side) * this.cubeSpacing - center;
      const y = (Math.floor(index / side) % side) * this.cubeSpacing - center;
      const z = Math.floor(index / (side * side)) * this.cubeSpacing - center;
      const randomA = this.nextRandom();
      const randomB = this.nextRandom();
      const randomC = this.nextRandom();
      const phase = this.nextRandom() * Math.PI * 2;
      const rotationX = randomA * Math.PI * 2;
      const rotationY = randomB * Math.PI * 2;
      const rotationZ = randomC * Math.PI * 2;
      const spinX = (randomA - 0.5) * 1.8;
      const spinY = (randomB - 0.5) * 1.8;
      const spinZ = (randomC - 0.5) * 1.8;

      this.world
        .newEntity()
        .set(Position, { x, y, z })
        .set(Rotation, { x: rotationX, y: rotationY, z: rotationZ })
        .set(Spin, { x: spinX, y: spinY, z: spinZ })
        .set(Phase, { value: phase })
        .set(Color, { index: index % 8 });

      const offset = index * CUBE_RENDER_STRIDE;
      this.packedTransforms[offset] = x;
      this.packedTransforms[offset + 1] = y;
      this.packedTransforms[offset + 2] = z;
      this.packedTransforms[offset + 3] = rotationX;
      this.packedTransforms[offset + 4] = rotationY;
      this.packedTransforms[offset + 5] = rotationZ;
      this.packedTransforms[offset + 6] = index % 8;
    }
  }

  /** Advances a compact Mulberry-style generator without allocating per cube. */
  private nextRandom(): number {
    const next = (this.randomState + 0x6d2b79f5) >>> 0;
    this.randomState = next;
    let value = next;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }
}
