import type { V3 } from './math';

/** Inclusive cell box [x0,y0,z0,x1,y1,z1, kind]. kind 1 = light panel, 2 = dark structure, 3 = glowing trim. */
export type Box = [number, number, number, number, number, number, number?];

/** Plate on the face of solid cell(s) `cell`..`to`, facing direction `n`. */
export interface PlateDef { cell: V3; to?: V3; n: number; heavy?: boolean; latch?: boolean; sig: string }
/** Energy door filling inclusive cells min..max (carved from the static grid). */
export interface DoorDef { min: V3; max: V3; req: string[] }
/** Kinematic platform: cell-sized box `size`, min corner travels from `from` to `to`. */
export interface PlatformDef {
  from: V3; to: V3; size: V3;
  mode: 'loop' | 'signal' | 'gravity';
  speed?: number; pause?: number; req?: string[]; crusher?: boolean;
}
export interface CrateDef { p: V3 }
export interface CoreDef { p: V3 }
/** Laser emitter at point p shooting along dir. Active when req holds and (optionally) in the on-phase of period. */
export interface LaserDef { p: V3; dir: number; req?: string[]; period?: [on: number, off: number, phase: number] }
/** Gravity field over inclusive cells min..max with fixed direction. */
export interface FieldDef { min: V3; max: V3; dir: number }
/** Lever (toggles sig) or gravity device (sets global gravity to grav). n = surface normal it stands on. */
export interface SwitchDef { p: V3; n: number; sig?: string; grav?: number }
export interface CheckpointDef { p: V3; g: number }
export interface ExitDef { p: V3; n: number; req?: string[] }

export interface LevelDef {
  id: string;
  name: string;
  world: number; // 1..5
  objective: string;
  intro?: string;
  hints: [string, string, string];
  allow: number[];
  gravity?: number;
  spawn: V3;
  yaw?: number;
  boxes: Box[];
  carve?: Box[];
  plates?: PlateDef[];
  doors?: DoorDef[];
  platforms?: PlatformDef[];
  crates?: CrateDef[];
  cores?: CoreDef[];
  lasers?: LaserDef[];
  fields?: FieldDef[];
  switches?: SwitchDef[];
  checkpoints?: CheckpointDef[];
  exit: ExitDef;
  par: number; // seconds for the time star
}
