import type { Geometry3D } from '@pixi/3d';
import { createObjectGeometry, isObjectShape, type ObjectShape } from './object-geometry';
import { BatchedMesh3D, DirectionalLight, Material3D, RenderPassBit, View3D } from '@pixi/3d';
import { OrbitCamera } from '@pixi/3d/extras';
import { Application } from 'pixi.js';

import { DEFAULT_CUBE_SIZE, MAX_CUBE_COUNT } from '../config';

const CUBE_PALETTE = [
  0x78d9a8, 0xd7bd76, 0x69b9b1, 0x8db7d2, 0x9b9ad8, 0xd28f78, 0xa2c879, 0xb8a2cd,
];

export interface RendererStatus {
  backend: 'WebGPU' | 'WebGL2' | 'Unknown';
}

/** Public rendering references read on demand by the optional inspector. */
export interface CubeInspectionSource {
  readonly root: View3D['root'];
  readonly view?: View3D;
  readonly renderer?: Application['renderer'];
  readonly batch: BatchedMesh3D;
  readonly geometry: Geometry3D;
  visibleCount(): number;
}

export class PixiCubeRenderer {
  private readonly app = new Application();
  private readonly view = new View3D({
    autoResize: true,
    environment: {
      skyColor: 0xb9e8d1,
      groundColor: 0x22302a,
    },
  });
  private readonly geometries: Partial<Record<ObjectShape, Geometry3D>> = {};
  private shape: ObjectShape = 'cube';

  private get geometry(): Geometry3D {
    return (this.geometries[this.shape] ??= createObjectGeometry(this.shape));
  }
  private readonly materials = CUBE_PALETTE.map(
    (baseColor) => new Material3D({ baseColor, roughness: 0.58 }),
  );
  private readonly preventPageScroll = (event: WheelEvent): void => {
    event.preventDefault();
  };
  private orbit: OrbitCamera | null = null;
  private batch: BatchedMesh3D | null = null;
  private readonly retiredBatches: BatchedMesh3D[] = [];
  private cubeSize = DEFAULT_CUBE_SIZE;
  private visibleCount = 0;
  private initialized = false;
  private destroyed = false;

  public async initialize(host: HTMLElement): Promise<RendererStatus> {
    await this.app.init({
      preference: 'webgpu',
      background: '#0b1411',
      antialias: true,
      resizeTo: host,
      autoStart: false,
    });

    this.initialized = true;
    host.appendChild(this.app.canvas);
    // Pixi forwards wheel events passively; cancel native scrolling only over this canvas.
    this.app.canvas.addEventListener('wheel', this.preventPageScroll, { passive: false });

    const light = new DirectionalLight({ intensity: 3 });
    light.position.set(-5, 8, 6);
    light.lookAt({ x: 0, y: 0, z: 0 });
    this.view.root.addChild(light);
    this.view.camera.position.set(0, 7, 16);
    this.view.camera.lookAt({ x: 0, y: 0, z: 0 });
    this.app.stage.addChild(this.view);
    this.orbit = new OrbitCamera({
      view: this.view,
      target: { x: 0, y: 0, z: 0 },
      autoUpdate: false,
      enablePan: false,
      minDistance: 4,
      maxDistance: 500,
    });

    const rendererName = this.app.renderer.name.toLowerCase();
    const backend = rendererName.includes('webgpu')
      ? 'WebGPU'
      : rendererName.includes('webgl')
        ? 'WebGL2'
        : 'Unknown';

    return { backend };
  }

  public updateTransforms(snapshot: Float32Array, count: number): number {
    const startedAt = performance.now();

    if (!this.batch || count > this.batch.size) {
      const previous = this.batch;
      this.createBatch(snapshot, count);
      if (previous) {
        this.view.root.removeChild(previous);
        this.retiredBatches.push(previous);
      }
      return performance.now() - startedAt;
    }

    const previousCount = this.visibleCount;
    if (count > previousCount) {
      this.writeSnapshot(snapshot, count);
      for (let index = previousCount; index < count; index += 1) {
        this.batch.setVisibleAt(index, true);
      }
    } else {
      for (let index = count; index < previousCount; index += 1) {
        this.batch.setVisibleAt(index, false);
      }
      this.writeSnapshot(snapshot, count);
    }

    this.visibleCount = count;
    return performance.now() - startedAt;
  }

  /** Reuses the world, materials and matrices while replacing the shared primitive. */
  public setShape(shape: ObjectShape): void {
    if (!isObjectShape(shape)) throw new RangeError('Unsupported object shape');
    if (shape === this.shape) return;
    this.shape = shape;
    if (!this.batch) return;
    const geometry = this.geometry;
    for (let index = 0; index < this.batch.size; index += 1) {
      this.batch.setGeometryAt(index, geometry);
    }
  }

  /** Sets uniform cube size for the next transform upload. */
  public setCubeSize(size: number): void {
    if (!Number.isFinite(size) || size <= 0)
      throw new RangeError('Cube size must be positive and finite');
    this.cubeSize = size;
  }

  public updateCamera(): void {
    this.orbit?.update();
  }

  public renderFrame(): number {
    const startedAt = performance.now();
    this.app.render();
    if (this.retiredBatches.length > 0) {
      for (const batch of this.retiredBatches) batch.destroy({ geometry: false, material: false });
      this.retiredBatches.length = 0;
    }
    return performance.now() - startedAt;
  }

  public resetCamera(): void {
    this.orbit?.reset();
  }

  /** Exposes the existing batch without adding work to the rendering loop. */
  public inspectionSource(): CubeInspectionSource | undefined {
    if (!this.initialized || !this.batch) return undefined;
    const readGeometry = () => this.geometry;
    return {
      root: this.view.root,
      view: this.view,
      renderer: this.app.renderer,
      batch: this.batch,
      get geometry() {
        return readGeometry();
      },
      visibleCount: () => this.visibleCount,
    };
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    this.orbit?.destroy();
    if (this.initialized) this.app.canvas.removeEventListener('wheel', this.preventPageScroll);
    const batches = this.batch ? [this.batch, ...this.retiredBatches] : [...this.retiredBatches];
    for (const batch of batches) batch.removeFromParent();
    if (this.initialized) this.app.destroy(true, { children: true });
    else this.view.destroy({ children: true });
    for (const batch of batches) batch.destroy({ geometry: false, material: false });
    this.retiredBatches.length = 0;
    for (const material of this.materials) material.destroy();
    for (const geometry of Object.values(this.geometries)) geometry?.destroy();
    this.initialized = false;
  }

  private createBatch(snapshot: Float32Array, count: number): void {
    const capacity = Math.min(MAX_CUBE_COUNT, Math.max(10_000, count));
    const batch = new BatchedMesh3D({ size: capacity, label: 'ForgeECS cube transforms' });
    this.batch = batch;

    const geometry = this.geometry;
    for (let index = 0; index < capacity; index += 1) {
      const paletteIndex = index % this.materials.length;
      batch.setGeometryAt(index, geometry);
      batch.setMaterialAt(index, this.materials[paletteIndex]!);
      batch.setPassesAt(index, RenderPassBit.OPAQUE);
      if (index >= count) {
        batch.setVisibleAt(index, false);
      }
    }

    this.view.root.addChild(batch);
    this.visibleCount = count;
    this.writeSnapshot(snapshot, count);
  }

  private writeSnapshot(snapshot: Float32Array, count: number): void {
    if (!this.batch) {
      return;
    }

    const matrices = this.batch.matrices;
    const data = matrices.data;
    const { stride, offset } = matrices;

    for (let index = 0; index < count; index += 1) {
      const source = index * 7;
      const target = offset + index * stride;
      const x = snapshot[source] ?? 0;
      const y = snapshot[source + 1] ?? 0;
      const z = snapshot[source + 2] ?? 0;
      const rotationX = snapshot[source + 3] ?? 0;
      const rotationY = snapshot[source + 4] ?? 0;
      const rotationZ = snapshot[source + 5] ?? 0;
      const sinX = Math.sin(rotationX);
      const cosX = Math.cos(rotationX);
      const sinY = Math.sin(rotationY);
      const cosY = Math.cos(rotationY);
      const sinZ = Math.sin(rotationZ);
      const cosZ = Math.cos(rotationZ);

      data[target] = cosY * cosZ * this.cubeSize;
      data[target + 1] = (cosX * sinZ + sinX * sinY * cosZ) * this.cubeSize;
      data[target + 2] = (sinX * sinZ - cosX * sinY * cosZ) * this.cubeSize;
      data[target + 3] = 0;
      data[target + 4] = -cosY * sinZ * this.cubeSize;
      data[target + 5] = (cosX * cosZ - sinX * sinY * sinZ) * this.cubeSize;
      data[target + 6] = (sinX * cosZ + cosX * sinY * sinZ) * this.cubeSize;
      data[target + 7] = 0;
      data[target + 8] = sinY * this.cubeSize;
      data[target + 9] = -sinX * cosY * this.cubeSize;
      data[target + 10] = cosX * cosY * this.cubeSize;
      data[target + 11] = 0;
      data[target + 12] = x;
      data[target + 13] = y;
      data[target + 14] = z;
      data[target + 15] = 1;
    }

    matrices.update(0, count);
  }
}
