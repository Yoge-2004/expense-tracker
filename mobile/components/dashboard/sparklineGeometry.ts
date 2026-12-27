/**
 * @file sparklineGeometry.ts
 * @description Smooth cubic-Bezier SVG path builder for dashboard cash-flow sparklines.
 */

export interface SparklineGeometry {
  line: string;
  area: string;
  last: { x: number; y: number };
}

/** Builds smooth cubic-Bezier SVG line and filled area paths for a cash-flow series. */
export function buildSmoothSparkPaths(
  points: number[],
  width: number,
  height: number,
  padY = 6
): SparklineGeometry | null {
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const usableH = height - padY * 2;
  const stepX = width / (points.length - 1);

  const coords = points.map((v, i) => ({
    x: i * stepX,
    y: padY + usableH - ((v - min) / span) * usableH,
  }));

  let line = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 1; i < coords.length; i++) {
    const prev = coords[i - 1];
    const curr = coords[i];
    const midX = (prev.x + curr.x) / 2;
    line += ` C ${midX.toFixed(1)} ${prev.y.toFixed(1)}, ${midX.toFixed(1)} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }
  const area = `${line} L ${coords[coords.length - 1].x.toFixed(1)} ${height} L ${coords[0].x.toFixed(1)} ${height} Z`;
  return { line, area, last: coords[coords.length - 1] };
}
