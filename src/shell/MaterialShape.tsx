import React from 'react';
import './shell.css';

export type MaterialShapeName =
  | 'Circle'
  | 'Square'
  | 'Pill'
  | 'Diamond'
  | 'SoftBurst'
  | 'Cookie6Sided'
  | 'Clover4Leaf'
  | 'Pentagon';

export const ACTIVE_WORKSPACE_SHAPES: readonly MaterialShapeName[] = [
  'Circle',
  'SoftBurst',
  'Cookie6Sided',
  'Clover4Leaf',
  'Pentagon',
  'Diamond',
  'Pill',
  'Square',
] as const;

const SEGMENTS = 60;
const CENTER = 50;

type Point2D = readonly [number, number];

function pointsToSmoothCubicPath(pts: readonly Point2D[]): string {
  const n = pts.length;
  const cmds: string[] = [`M ${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`];

  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];

    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;

    cmds.push(
      `C ${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`,
    );
  }

  cmds.push('Z');
  return cmds.join(' ');
}

function samplePolar(radiusAt: (theta: number) => number, rotation = 0): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i < SEGMENTS; i++) {
    const t = (2 * Math.PI * i) / SEGMENTS - Math.PI / 2;
    const r = radiusAt(t);
    const a = t + rotation;
    pts.push([CENTER + r * Math.cos(a), CENTER + r * Math.sin(a)]);
  }
  return pts;
}

function sampleRoundedPolygon(sides: number, apothem: number, sharpness: number, rotation = 0): Point2D[] {
  const normals: Point2D[] = [];
  for (let k = 0; k < sides; k++) {
    const ang = rotation + (2 * Math.PI * k) / sides - Math.PI / 2;
    normals.push([Math.cos(ang), Math.sin(ang)]);
  }

  const pts: Point2D[] = [];
  for (let i = 0; i < SEGMENTS; i++) {
    const t = (2 * Math.PI * i) / SEGMENTS - Math.PI / 2;
    const ux = Math.cos(t);
    const uy = Math.sin(t);

    let sum = 0;
    for (const [nx, ny] of normals) {
      const dot = ux * nx + uy * ny;
      if (dot > 0) {
        sum += Math.pow(dot, sharpness);
      }
    }

    const r = apothem / Math.pow(Math.max(sum, 1e-6), 1 / sharpness);
    pts.push([CENTER + r * ux, CENTER + r * uy]);
  }
  return pts;
}

function sampleCapsule(rx: number, ry: number, rotation: number): Point2D[] {
  const straight = rx - ry;
  const perim = 4 * straight + 2 * Math.PI * ry;
  const cosR = Math.cos(rotation);
  const sinR = Math.sin(rotation);
  const pts: Point2D[] = [];

  for (let i = 0; i < SEGMENTS; i++) {
    const s = (i / SEGMENTS) * perim;
    let x = 0;
    let y = 0;

    if (s < straight) {
      x = s;
      y = -ry;
    } else if (s < straight + Math.PI * ry) {
      const a = -Math.PI / 2 + (s - straight) / ry;
      x = straight + ry * Math.cos(a);
      y = ry * Math.sin(a);
    } else if (s < 3 * straight + Math.PI * ry) {
      x = straight - (s - (straight + Math.PI * ry));
      y = ry;
    } else if (s < 3 * straight + 2 * Math.PI * ry) {
      const a = Math.PI / 2 + (s - (3 * straight + Math.PI * ry)) / ry;
      x = -straight + ry * Math.cos(a);
      y = ry * Math.sin(a);
    } else {
      x = -straight + (s - (3 * straight + 2 * Math.PI * ry));
      y = -ry;
    }

    const xr = x * cosR - y * sinR;
    const yr = x * sinR + y * cosR;
    pts.push([CENTER + xr, CENTER + yr]);
  }

  return pts;
}

export const MATERIAL_SHAPE_PATHS: Record<MaterialShapeName, string> = {
  Circle: pointsToSmoothCubicPath(samplePolar(() => 44)),
  Square: pointsToSmoothCubicPath(sampleRoundedPolygon(4, 38, 10, 0)),
  Pill: pointsToSmoothCubicPath(sampleCapsule(45, 26, Math.PI / 4)),
  Diamond: pointsToSmoothCubicPath(sampleRoundedPolygon(4, 35, 10, Math.PI / 4)),
  SoftBurst: pointsToSmoothCubicPath(
    samplePolar((t) => 38 + 7.5 * Math.cos(10 * (t + Math.PI / 2))),
  ),
  Cookie6Sided: pointsToSmoothCubicPath(
    samplePolar((t) => 36 + 8.5 * Math.pow(Math.abs(Math.cos(3 * (t + Math.PI / 2))), 0.75)),
  ),
  Clover4Leaf: pointsToSmoothCubicPath(
    samplePolar((t) => 31 + 14 * Math.pow(Math.abs(Math.sin(2 * (t + Math.PI / 2))), 1.35)),
  ),
  Pentagon: pointsToSmoothCubicPath(sampleRoundedPolygon(5, 36, 12, Math.PI)),
};

export interface MaterialShapeProps {
  shape: MaterialShapeName;
  size?: number;
  color?: string;
  scale?: number;
  className?: string;
  style?: React.CSSProperties;
  'data-testid'?: string;
}

export const MaterialShape: React.FC<MaterialShapeProps> = ({
  shape,
  size = 34,
  color = 'currentColor',
  scale = 1,
  className,
  style,
  'data-testid': testId,
}) => {
  const path = MATERIAL_SHAPE_PATHS[shape] ?? MATERIAL_SHAPE_PATHS.Circle;

  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      aria-hidden="true"
      data-testid={testId}
      data-shape={shape}
      className={className ? `m3-shape ${className}` : 'm3-shape'}
      style={{
        transform: `scale(${scale})`,
        ...style,
      }}
    >
      <path
        className="m3-shape-path"
        d={path}
        fill={color}
        style={{ ['--m3-path' as string]: `path("${path}")` }}
      />
    </svg>
  );
};

export default MaterialShape;
