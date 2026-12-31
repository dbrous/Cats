import type { LatLng } from './types';

/** Esri World Imagery. Row comes before column in the address. */
export const tileUrl = (z: number, x: number, y: number) =>
  `https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;

export type Tile = { z: number; x: number; y: number };

/** Deeper levels are blank in some rural areas. */
const MAX_ZOOM = 18;
const MAX_TILES = 40;

const toTile = (p: LatLng, z: number) => {
  const n = 2 ** z;
  const lat = (p.lat * Math.PI) / 180;
  return {
    x: ((p.lng + 180) / 360) * n,
    y: ((1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2) * n,
  };
};

/** Top left corner of a tile. */
export const tileCorner = (z: number, x: number, y: number): LatLng => ({
  lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI,
  lng: (x / 2 ** z) * 360 - 180,
});

/** Tiles covering an area, sharp enough for `pxPerMetre` real pixels. */
export function tilesFor(corners: LatLng[], pxPerMetre: number): Tile[] {
  const lat = (corners[0].lat * Math.PI) / 180;
  const ideal = Math.log2(156543.034 * Math.cos(lat) * pxPerMetre);
  for (let z = Math.max(1, Math.min(MAX_ZOOM, Math.ceil(ideal))); ; z--) {
    const t = corners.map((c) => toTile(c, z));
    const x0 = Math.floor(Math.min(...t.map((p) => p.x)));
    const x1 = Math.floor(Math.max(...t.map((p) => p.x)));
    const y0 = Math.floor(Math.min(...t.map((p) => p.y)));
    const y1 = Math.floor(Math.max(...t.map((p) => p.y)));
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > MAX_TILES && z > 1) continue;
    const out: Tile[] = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push({ z, x, y });
    return out;
  }
}
