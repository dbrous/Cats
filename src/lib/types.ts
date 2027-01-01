export type LatLng = { lat: number; lng: number };
export type HazardKind = 'bunker' | 'water';
export type Hazard = { kind: HazardKind; poly: LatLng[] };

export type Hole = {
  number: number;
  par: number;
  si: number;
  /** Playing line from tee to green, first point is the tee. */
  path: LatLng[];
  /** Outline of the green when it is known. */
  green: LatLng[];
  /** Points saved by standing on the green, used when there is no outline. */
  front?: LatLng;
  middle?: LatLng;
  back?: LatLng;
  hazards: Hazard[];
  /** How far to move the photo so it fits the marks, in metres east and north. */
  photo?: { x: number; y: number };
};

export type Course = {
  id: string;
  name: string;
  holes: Hole[];
  tee: string;
  /** Null until the player copies them from the scorecard. */
  rating: number | null;
  slope: number | null;
  aed: string;
  /** The latest photo fit, used for holes that have not been fitted yet. */
  photo?: { x: number; y: number };
  source: 'osm' | 'manual' | 'demo';
  /** True when par or stroke index was guessed and should be checked. */
  needsCheck: boolean;
};

export type ClubKind = 'wood' | 'hybrid' | 'iron' | 'wedge' | 'putter';
export type Club = {
  id: string;
  name: string;
  kind: ClubKind;
  /** Distance the player entered, in metres. Null for a putter. */
  distance: number | null;
  /** Measured shots, in metres, newest last. */
  shots: number[];
  inBag: boolean;
};

export type Fairway = 'hit' | 'left' | 'right';
export type HoleScore = {
  strokes: number;
  putts?: number;
  penalties?: number;
  fairway?: Fairway;
};

export type Player = { id: string; name: string; index: number | null };
export type Shot = { hole: number; clubId: string; from: LatLng; to: LatLng; metres: number };
export type Games = { stableford: boolean; skins: boolean; nassau: boolean; net: boolean };

export type Round = {
  id: string;
  date: string;
  /** Copy of the course as it was played, so later edits do not change history. */
  course: Course;
  players: Player[];
  scores: Record<string, (HoleScore | null)[]>;
  games: Games;
  hole: number;
  shots: Shot[];
  /** Every place the player marked their ball, in order. */
  balls: { hole: number; at: LatLng }[];
  /** A measured shot waiting for the player to say which club it was. */
  unnamed: Omit<Shot, 'clubId'> | null;
  /** Uphill is positive, in metres, one entry per hole. */
  slopeUp: number[];
  demoPos: LatLng | null;
  /** Plain distances only: no wind, slope or club advice. */
  competition: boolean;
  finished: boolean;
};

/** Wind direction is where the wind comes from, in degrees from north. */
export type Conditions = { windMph: number; windFrom: number; tempC: number };

export type Settings = {
  name: string;
  units: 'yd' | 'm';
  officialIndex: number | null;
  keepAwake: boolean;
  satellite: boolean;
};

export type Data = {
  version: 1;
  settings: Settings;
  conditions: Conditions;
  courses: Course[];
  clubs: Club[];
  rounds: Round[];
  activeId: string | null;
};
