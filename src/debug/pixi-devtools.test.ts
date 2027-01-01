import { BatchedMesh3D, Container3D, CubeGeometry, Matrix4 } from '@pixi/3d';
import { describe, expect, it, vi } from 'vitest';
import { createPixi3DProvider } from '@forge-ecs/devtools-pixi/pixi-3d';

vi.mock('@forge-ecs/devtools-pixi/pixi-3d', { spy: true });
import { attachCubeDevtools, createCubeRendererProvider } from './pixi-devtools';
import { CubeSimulation } from '../simulation/cube-simulation';
import type { CubeInspectionSource } from '../render/PixiCubeRenderer';

function fixture() {
  const simulation = new CubeSimulation(3);
  const root = new Container3D();
  const batch = new BatchedMesh3D({ size: 4 });
  const geometry = new CubeGeometry();
  root.addChild(batch);
  for (let index = 0; index < 3; index++) {
    batch.setGeometryAt(index, geometry);
    const matrix = new Matrix4();
    matrix.elements[12] = index * 10;
    batch.setMatrixAt(index, matrix);
  }
  let count = 3;
  const source: CubeInspectionSource = {
    root,
    batch,
    geometry,
    visibleCount: () => count,
  };
  return {
    simulation,
    source,
    hideLast() {
      count = 2;
    },
    dispose() {
      simulation.dispose();
      root.destroy({ children: true });
      geometry.destroy();
    },
  };
}

describe('Cubes Pixi inspection', () => {
  it('wires a lazy slot outline without changing or owning gameplay resources', async () => {
    const f = fixture();
    createCubeRendererProvider(f.simulation.actualWorld, 'outline-test', f.source);
    const context = vi.mocked(createPixi3DProvider).mock.calls.at(-1)![3];
    expect(f.source.root.children).toHaveLength(1);
    const controller = await context.createInspectionHighlight!();
    const matrices = Array.from(f.source.batch.matrices.data);
    let target: Parameters<typeof controller.update>[0] | undefined;
    context.eachSlot(f.simulation.actualWorld, (_entity, lease) => {
      target ??= { kind: 'slot', lease };
    });
    try {
      expect(target).toBeDefined();
      expect(controller.update(target!)).toBe(true);
      expect(f.source.root.children.some((node) => node.label === 'DevTools outline')).toBe(true);
      expect(Array.from(f.source.batch.matrices.data)).toEqual(matrices);
      controller.clear();
      expect(f.source.root.children).toHaveLength(1);
      expect(f.source.batch.destroyed).toBe(false);
    } finally {
      controller.dispose();
      f.dispose();
    }
  });

  it('links each rendered matrix slot to its real entity and invalidates hidden slots', () => {
    const f = fixture();
    const provider = createCubeRendererProvider(f.simulation.actualWorld, 'cubes-test', f.source);
    const session = provider.beginSession('test');
    try {
      const batch = session.children().items[0]!;
      const slots = session.children(batch.target.nodeId);
      expect(slots.total).toBe(3);
      expect(slots.items.map((slot) => slot.target.entity?.id)).toEqual([0, 1, 2]);
      const last = slots.items[2]!;
      const view = session.resolve(last.target.nodeId)!;
      expect(view.details).toMatchObject({
        sceneWorldMatrix: expect.any(Array),
        slot: { index: 2, current: true },
      });
      expect((view.details as { sceneWorldMatrix: number[] }).sceneWorldMatrix[12]).toBe(20);
      expect(session.inspectViews(last.target.entity!)).toHaveLength(1);
      f.hideLast();
      expect(session.resolve(last.target.nodeId)).toBeNull();
      f.simulation.reset(3);
      expect(() => session.children()).toThrow('no longer live');
    } finally {
      session.dispose();
      f.dispose();
    }
  });

  it('discovers a renderer that initializes after DevTools and releases the old world', () => {
    const f = fixture();
    let ready = false;
    const connection = attachCubeDevtools(f.simulation.actualWorld, {
      inspectionSource: () => (ready ? f.source : undefined),
    });
    const worldId = connection.worldId(f.simulation.actualWorld)!;
    const discover = () =>
      connection.request({ v: 1, id: 'discover', op: 'renderer.discover', worldId });
    try {
      expect(discover()).toMatchObject({ ok: true, data: [] });
      ready = true;
      expect(discover()).toMatchObject({
        ok: true,
        data: [{ id: 'cubes-pixi-3d', capabilities: { batch: true } }],
      });
    } finally {
      connection.dispose();
      f.dispose();
    }
  });
});
