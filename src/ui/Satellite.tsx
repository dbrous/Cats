import { Image } from 'expo-image';
import { PixelRatio, StyleSheet, View } from 'react-native';
import type { XY } from '../lib/geo';
import { tileCorner, tilesFor, tileUrl } from '../lib/tiles';
import type { LatLng } from '../lib/types';

/**
 * Aerial photo tiles, each turned and scaled to line up with the hole drawing.
 * A tile that cannot load stays clear, so the drawing shows through.
 */
export function Satellite({ width, height, scale, project, unproject }: {
  width: number; height: number; scale: number;
  project: (p: LatLng) => XY; unproject: (x: number, y: number) => LatLng;
}) {
  const corners = [unproject(0, 0), unproject(width, 0), unproject(0, height), unproject(width, height)];
  const tiles = tilesFor(corners, scale * Math.min(2, PixelRatio.get()));
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      {tiles.map(({ z, x, y }) => {
        const a = project(tileCorner(z, x, y));
        const b = project(tileCorner(z, x + 1, y));
        const c = project(tileCorner(z, x + 1, y + 1));
        const side = Math.hypot(b.x - a.x, b.y - a.y);
        const size = side + 1; // One pixel of overlap hides the joins.
        const cx = (a.x + c.x) / 2;
        const cy = (a.y + c.y) / 2;
        const reach = side * 0.71;
        if (cx + reach < 0 || cx - reach > width || cy + reach < 0 || cy - reach > height) return null;
        return (
          <Image
            key={`${z}/${x}/${y}`}
            source={tileUrl(z, x, y)}
            contentFit="fill"
            accessible={false}
            style={{
              position: 'absolute', left: cx - size / 2, top: cy - size / 2, width: size, height: size,
              transform: [{ rotate: `${Math.atan2(b.y - a.y, b.x - a.x)}rad` }],
            }}
          />
        );
      })}
    </View>
  );
}
