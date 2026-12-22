import React from 'react';
import Svg, { Circle, Defs, G, LinearGradient, Rect, Stop } from 'react-native-svg';

// Each cloud is a row of puffs on a rounded base, drawn in a 200 x 100 box.
type Puff = [x: number, y: number, r: number];
const SHAPES = {
  left: [[30, 66, 28], [68, 44, 34], [112, 56, 32], [150, 64, 32], [172, 72, 26]],
  right: [[28, 72, 26], [50, 64, 32], [90, 56, 32], [134, 42, 34], [171, 66, 28]],
  back: [[34, 66, 30], [72, 40, 36], [124, 36, 34], [166, 64, 32]],
  small: [[42, 66, 30], [90, 46, 40], [142, 62, 34]],
} satisfies Record<string, Puff[]>;
export type CloudShape = keyof typeof SHAPES;

/** White on top, `tint` underneath. Measured across the whole cloud, so its puffs blend into one soft shape. */
export function CloudPaint({ id, tint }: { id: string; tint: string }) {
  return (
    <LinearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} y1={10} x2={0} y2={100}>
      <Stop offset="0.25" stopColor="#FFFFFF" />
      <Stop offset="1" stopColor={tint} />
    </LinearGradient>
  );
}

/** A cloud inside a larger drawing. `paint` is the id of a `CloudPaint` in the same drawing. */
export function CloudPuffs({ shape, paint, x = 0, y = 0, width = 200 }: { shape: CloudShape; paint: string; x?: number; y?: number; width?: number }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${width / 200})`}>
      {SHAPES[shape].map(([cx, cy, r]) => <Circle key={cx} cx={cx} cy={cy} r={r} fill={`url(#${paint})`} />)}
      <Rect x={6} y={48} width={188} height={52} rx={26} fill={`url(#${paint})`} />
    </G>
  );
}

/** A cloud on its own, for moving around. */
export function Cloud({ shape, width, tint = '#F1E2FF' }: { shape: CloudShape; width: number; tint?: string }) {
  const id = `puff-${tint.slice(1)}`;
  return (
    <Svg width={width} height={width / 2} viewBox="0 0 200 100">
      <Defs><CloudPaint id={id} tint={tint} /></Defs>
      <CloudPuffs shape={shape} paint={id} />
    </Svg>
  );
}
