import { CubeGeometry, SphereGeometry, TorusKnotGeometry } from '@pixi/3d';
import type { Geometry3D } from '@pixi/3d';

export type ObjectShape = 'cube' | 'sphere' | 'knot';

export function isObjectShape(value: string): value is ObjectShape {
  return value === 'cube' || value === 'sphere' || value === 'knot';
}

/** Shared, low-detail primitives with an approximately unit-sized footprint. */
export function createObjectGeometry(shape: ObjectShape): Geometry3D {
  switch (shape) {
    case 'cube':
      return new CubeGeometry();
    case 'sphere':
      return new SphereGeometry({ radius: 0.5, widthSegments: 8, heightSegments: 6 });
    case 'knot':
      return new TorusKnotGeometry({
        radius: 0.28,
        tube: 0.08,
        tubularSegments: 24,
        radialSegments: 6,
      });
  }
}
