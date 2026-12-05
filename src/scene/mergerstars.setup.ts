/** How each of the four galaxies' stars start, in the paper's order: the Milky Way, Andromeda, the LMC, Triangulum. */
export interface Setup {
  n: number;
  /** the disk's scale length and edge, kpc, and its stars' spread above and below */
  rd: number;
  cut: number;
  hz: number;
  /** the share of the stars in a bulge, and its Hernquist scale, kpc */
  bulge: number;
  ab: number;
  /** the stars and gas as one Hernquist sphere of scale `a`, its mass set by the circular speed `v` (km/s) at `r` */
  a: number;
  v: number;
  r: number;
}

// disks and bulges as quasar.ts and magellanic.ts draw them; circular speeds: the Milky Way's at the Sun (Eilers
// et al. 2019), Andromeda's 10.5 kpc out (Corbelli et al. 2010), the LMC's (van der Marel & Kallivayalil 2014),
// Triangulum's (Corbelli et al. 2014)
export const SETUPS: Setup[] = [
  { n: 16000, rd: 2.6, cut: 15, hz: 0.3, bulge: 0.15, ab: 0.34, a: 1.5, v: 233, r: 8.122 },
  { n: 20000, rd: 5.3, cut: 25, hz: 0.6, bulge: 0.25, ab: 0.55, a: 2.5, v: 248, r: 10.5 },
  { n: 3000, rd: 1.4, cut: 6, hz: 0.4, bulge: 0, ab: 0, a: 0.8, v: 76, r: 3 },
  { n: 5000, rd: 1.82, cut: 8.6, hz: 0.3, bulge: 0.05, ab: 0.19, a: 1, v: 120, r: 6 },
];
