import { all, type Entity, type World } from '@forge-ecs/core';
import { attachDevtools, type PixiDevtoolsConnection } from '@forge-ecs/devtools-pixi';
import { createPixi3DProvider } from '@forge-ecs/devtools-pixi/pixi-3d';
import type { RendererProvider } from '@forge-ecs/devtools';
import {
  createPixi3DInspectionHighlight,
  type Pixi3DBatchSlotLease,
  type Pixi3DRenderContext,
} from '@forge-ecs/pixi-3d';
import { Matrix4 } from '@pixi/3d';
import { CubePosition, CubeRotation } from '../simulation/cube-simulation';
import type { CubeInspectionSource, PixiCubeRenderer } from '../render/PixiCubeRenderer';

/** Connects inspection to the actual packed matrix slots, without owning them. */
export function createCubeRendererProvider(
  world: World,
  worldId: string,
  source: CubeInspectionSource,
): RendererProvider {
  const leases = new WeakMap<Entity, Pixi3DBatchSlotLease>();
  const leaseFor = (entity: Entity): Pixi3DBatchSlotLease => {
    const existing = leases.get(entity);
    if (existing) return existing;
    const index = entity.id;
    const current = (owner?: Entity['gid']) =>
      entity.isAlive &&
      !world.isDisposed &&
      world.resolve(entity.gid) === entity &&
      index < source.visibleCount() &&
      index < source.batch.size &&
      (owner === undefined || owner === entity.gid);
    // This is a read-only inspection lease. It never acquires, edits or releases
    // a gameplay slot; unsupported mutation operations explicitly return false.
    const lease: Pixi3DBatchSlotLease = {
      batch: source.batch,
      index,
      generation: Symbol('cube-inspection-slot'),
      isCurrent: current,
      bindOwner: () => false,
      unbindOwner: () => false,
      setGeometry: () => false,
      setMatrix: () => false,
      setVisible: () => false,
      release: () => false,
      readSnapshot(owner) {
        if (!current(owner)) return undefined;
        const { data, offset, stride } = source.batch.matrices;
        return {
          geometry: source.geometry,
          matrix: new Matrix4().fromArray(data, offset + index * stride),
          visible: true,
        };
      },
    };
    leases.set(entity, lease);
    return lease;
  };
  const context: Pixi3DRenderContext = {
    kind: 'pixi-3d',
    createInspectionHighlight: () => createPixi3DInspectionHighlight(source.root),
    parent: source.root,
    ...(source.view ? { view: source.view } : {}),
    ...(source.renderer ? { renderer: source.renderer } : {}),
    active: true,
    getAlpha: () => 1,
    mapPose: (pose) => ({ x: pose.x, y: pose.height ?? 0, z: pose.y }),
    readPose(entity) {
      if (!entity.has(CubePosition)) return undefined;
      const position = entity.read(CubePosition);
      const rotation = entity.read(CubeRotation);
      return {
        x: position.x,
        y: position.z,
        height: position.y,
        pitch: rotation.x,
        yaw: rotation.y,
        roll: rotation.z,
      };
    },
    viewFor: () => undefined,
    eachView: () => {},
    eachSlot(ecs, visit) {
      ecs.query(all(CubePosition, CubeRotation)).forEachEntityComponents((entity) => {
        const lease = leaseFor(entity);
        if (lease.isCurrent()) visit(entity, lease);
      });
    },
  };
  const provider = createPixi3DProvider(world, worldId, 'cubes-pixi-3d', context);
  return {
    ...provider,
    describe: () => ({ ...provider.describe(), label: 'Cubes · Pixi 3D instances' }),
  };
}

/** Discovers the initialized renderer lazily, including after a world reset. */
export function attachCubeDevtools(
  world: World,
  renderer: Pick<PixiCubeRenderer, 'inspectionSource'>,
): PixiDevtoolsConnection {
  let provider: RendererProvider | undefined;
  return attachDevtools(world, {
    label: 'Cubes',
    observeCore: true,
    rendererProviders(_world, worldId) {
      const source = renderer.inspectionSource();
      if (!source) return [];
      provider ??= createCubeRendererProvider(world, worldId, source);
      return [provider];
    },
  });
}
