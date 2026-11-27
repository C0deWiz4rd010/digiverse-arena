/** Gate Run (roguelite) state types. */

export type NodeKind = 'battle' | 'elite' | 'event' | 'rest' | 'shop' | 'egg' | 'boss';
export type RunMode = 'standard' | 'daily' | 'weekly';

export interface RunNode {
  id: string;
  act: number;
  row: number;
  /** Horizontal position 0..1 for map layout. */
  x: number;
  kind: NodeKind;
  next: string[];
}

export interface RunMember {
  key: string;
  dexId: number;
  level: number;
  xp: number;
  hp: number;
  /** Owned Digimon this member represents (null for wild recruits). */
  ownedUid: string | null;
}

export interface RunState {
  id: string;
  seed: number;
  mode: RunMode;
  act: number;
  /** Field (biome) id per act. */
  fieldIds: number[];
  nodes: RunNode[];
  currentId: string | null;
  visited: string[];
  squad: RunMember[];
  chips: string[];
  /** Run currency ("Data"), spent in Data Shops. */
  data: number;
  disks: number;
  /** Dex ids defeated — converted to fragments at run end. */
  defeated: number[];
  digivolved: number;
  status: 'active' | 'won' | 'lost';
  startedAt: number;
  /** Squad average stage/level at run start — enemies scale from these. */
  baseTier: number;
  baseLevel: number;
}

export interface ChipDef {
  id: string;
  name: string;
  icon: string;
  description: string;
  price: number;
}
