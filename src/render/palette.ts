/** Per-world art direction. Functional colours are shared so players learn them once. */
export const FN = {
  interact: 0x38e1ff, // cyan: things you can use
  hazard: 0xffa630,   // amber: things that hurt
  mystery: 0xa070ff,  // violet: fields, cores, the unknown
  success: 0x4dff9a,  // green: solved / exit open
};

export interface WorldPalette {
  sky: [number, number];  // zenith, horizon
  fog: number; fogDensity: number;
  panel: number; dark: number; trim: number;
  hemiSky: number; hemiGround: number; sun: number; sunIntensity: number;
  mote: number;
}

export const PALETTES: WorldPalette[] = [
  { sky: [0x050a16, 0x18304f], fog: 0x0d1a2e, fogDensity: 0.016, panel: 0xc9d4e3, dark: 0x1d2a40, trim: FN.interact, hemiSky: 0x9fc4ff, hemiGround: 0x101826, sun: 0xeaf1ff, sunIntensity: 2.2, mote: 0x8fdcff },
  { sky: [0x03111a, 0x0f3a46], fog: 0x0a2129, fogDensity: 0.015, panel: 0xc2d8d6, dark: 0x13323a, trim: 0x3cf0d8, hemiSky: 0x9ff5ea, hemiGround: 0x0b1a1d, sun: 0xe8fffb, sunIntensity: 2.1, mote: 0x7ff0e0 },
  { sky: [0x0b0b0e, 0x2a2a30], fog: 0x18181d, fogDensity: 0.014, panel: 0xdcd6cc, dark: 0x2b2a30, trim: FN.interact, hemiSky: 0xfff1de, hemiGround: 0x141316, sun: 0xfff3e2, sunIntensity: 2.4, mote: 0xffe2b0 },
  { sky: [0x0d0510, 0x3a1838], fog: 0x1c0d20, fogDensity: 0.017, panel: 0xd3c8d8, dark: 0x2c1832, trim: FN.hazard, hemiSky: 0xffb3e6, hemiGround: 0x120814, sun: 0xffe0d0, sunIntensity: 2.0, mote: 0xd49cff },
  { sky: [0x020207, 0x1c1530], fog: 0x0b0914, fogDensity: 0.013, panel: 0xe8e6f2, dark: 0x16121f, trim: FN.mystery, hemiSky: 0xcbb8ff, hemiGround: 0x0a0812, sun: 0xffffff, sunIntensity: 2.3, mote: 0xc8b6ff },
];
