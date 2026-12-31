import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Polygon, Text as SvgText } from 'react-native-svg';
import { fromXY, greenMiddle, toXY, type XY } from '../lib/geo';
import type { Hole, LatLng } from '../lib/types';
import { C, F } from './theme';

/** Draws the hole with the green at the top. Tap to measure to a point. */
export function HoleMap({ hole, from, target, onTarget, label }: {
  hole: Hole; from: LatLng | null; target: LatLng | null;
  onTarget: (p: LatLng) => void; label: (metres: number) => string;
}) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const mid = greenMiddle(hole);
  const start = hole.path[0] ?? from;
  const body = () => {
    if (!mid || !start || size.w === 0) return null;
    const end = toXY(start, mid);
    const len = Math.hypot(end.x, end.y) || 1;
    const ux = end.x / len;
    const uy = end.y / len;
    // Turn so that tee to green runs up the screen.
    const turn = (p: LatLng): XY => {
      const q = toXY(start, p);
      return { x: q.x * uy - q.y * ux, y: q.x * ux + q.y * uy };
    };
    const shapes = [...hole.path, ...hole.green, ...hole.hazards.flatMap((h) => h.poly), mid, ...(from ? [from] : [])].map(turn);
    const xs = shapes.map((p) => p.x);
    const ys = shapes.map((p) => p.y);
    const pad = 24;
    const x0 = Math.min(...xs, -20);
    const x1 = Math.max(...xs, 20);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    const k = Math.min((size.w - pad * 2) / (x1 - x0), (size.h - pad * 2) / (y1 - y0 || 1));
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const px = (p: LatLng): XY => {
      const q = turn(p);
      return { x: size.w / 2 + (q.x - cx) * k, y: size.h / 2 - (q.y - cy) * k };
    };
    const back = (x: number, y: number): LatLng => {
      const qx = (x - size.w / 2) / k + cx;
      const qy = (size.h / 2 - y) / k + cy;
      return fromXY(start, { x: qx * uy + qy * ux, y: -qx * ux + qy * uy });
    };
    return { px, back, k };
  };
  const m = body();
  const pts = (poly: LatLng[]) => poly.map(m!.px).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const tag = (a: LatLng, b: LatLng) => {
    const p = m!.px(a);
    const q = m!.px(b);
    const o = toXY(a, b);
    const x = Math.max(28, Math.min(size.w - 28, (p.x + q.x) / 2));
    return (
      <SvgText x={x} y={(p.y + q.y) / 2 + 8} fontSize={24} fontFamily={F.num} fill={C.paper} stroke={C.ink} strokeWidth={0.6} textAnchor="middle">
        {label(Math.hypot(o.x, o.y))}
      </SvgText>
    );
  };

  return (
    <View style={{ flex: 1 }} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {m && mid ? (
        <Pressable
          accessibilityLabel="Hole map. Tap a spot to measure to it."
          style={{ flex: 1 }}
          onPress={(e) => {
            const n = e.nativeEvent as unknown as { locationX?: number; locationY?: number; offsetX?: number; offsetY?: number };
            onTarget(m.back(n.locationX ?? n.offsetX ?? 0, n.locationY ?? n.offsetY ?? 0));
          }}
        >
          <Svg width={size.w} height={size.h} pointerEvents="none">
            {hole.path.length > 1 ? (
              <Path
                d={hole.path.map(m.px).map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')}
                stroke={C.fairway} strokeWidth={Math.max(10, 30 * m.k)} strokeLinecap="round" strokeLinejoin="round" fill="none"
              />
            ) : null}
            {hole.green.length > 2 ? (
              <Polygon points={pts(hole.green)} fill={C.green} />
            ) : (
              <Circle cx={m.px(mid).x} cy={m.px(mid).y} r={Math.max(8, 12 * m.k)} fill={C.green} />
            )}
            {hole.hazards.map((h, i) => (
              <Polygon key={i} points={pts(h.poly)} fill={h.kind === 'water' ? C.water : C.sand} />
            ))}
            {from ? (
              <G>
                {target ? (
                  <>
                    <Line x1={m.px(from).x} y1={m.px(from).y} x2={m.px(target).x} y2={m.px(target).y} stroke={C.paper} strokeWidth={2} />
                    <Line x1={m.px(target).x} y1={m.px(target).y} x2={m.px(mid).x} y2={m.px(mid).y} stroke={C.paper} strokeWidth={2} strokeDasharray="6 5" />
                  </>
                ) : null}
                <Circle cx={m.px(from).x} cy={m.px(from).y} r={8} fill={C.gorse} stroke={C.ink} strokeWidth={3} />
              </G>
            ) : null}
            <Line x1={m.px(mid).x} y1={m.px(mid).y} x2={m.px(mid).x} y2={m.px(mid).y - 26} stroke={C.ink} strokeWidth={2.5} />
            <Polygon points={`${m.px(mid).x},${m.px(mid).y - 27} ${m.px(mid).x + 17},${m.px(mid).y - 20} ${m.px(mid).x},${m.px(mid).y - 13}`} fill={C.flag} />
            {target && from ? (
              <G>
                <Circle cx={m.px(target).x} cy={m.px(target).y} r={11} fill="none" stroke={C.paper} strokeWidth={3} />
                {tag(from, target)}
                {tag(target, mid)}
              </G>
            ) : null}
          </Svg>
        </Pressable>
      ) : null}
    </View>
  );
}
