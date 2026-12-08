// The categories the browse dialog lists everything under. Each is a built page too, at /<id>/, so the ids are URLs.
import type { Body, Region } from './data/schema';

export const CATEGORIES = [
  'planets',
  'moons',
  'dwarf-planets',
  'asteroids-comets',
  'spacecraft',
  'solar-system-regions',
  'stars',
  'star-clusters',
  'nebulae',
  'neutron-stars',
  'galaxies',
  'cosmic-voids',
  'superclusters',
  'events',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const isCategory = (id: string | null): id is Category => CATEGORIES.includes(id as Category);

const BODY: Record<Body['kind'], Category> = {
  star: 'stars',
  planet: 'planets',
  moon: 'moons',
  dwarf: 'dwarf-planets',
  asteroid: 'asteroids-comets',
  comet: 'asteroids-comets',
  interstellar: 'asteroids-comets',
  spacecraft: 'spacecraft',
};
// small bodies out past Neptune go with the dwarf planets
const FAR = new Set(['leleakuhonua', 'farfarout', 'arrokoth']);

const REGION: Record<NonNullable<Region['at']>['type'], Category> = {
  star: 'stars',
  planetary: 'stars',
  binary: 'stars',
  disk: 'stars',
  cluster: 'star-clusters',
  nebula: 'nebulae',
  pulsar: 'neutron-stars',
  galaxy: 'galaxies',
  agn: 'galaxies',
  quasar: 'galaxies',
  blackhole: 'galaxies',
  void: 'cosmic-voids',
  claimed: 'cosmic-voids',
  supercluster: 'superclusters',
};
// regions with no type of their own, and a claimed one that isn't a void
const REGION_BY_ID: Record<string, Category> = {
  'asteroid-belt': 'solar-system-regions',
  trojans: 'solar-system-regions',
  'kuiper-belt': 'solar-system-regions',
  heliosphere: 'solar-system-regions',
  'oort-cloud': 'solar-system-regions',
  'local-bubble': 'nebulae',
  'star-field': 'stars',
  'galaxy-field': 'galaxies',
  cmb: 'superclusters',
  'hercules-corona-borealis-wall': 'superclusters',
};

export const bodyCategory = (b: Body): Category => (FAR.has(b.id) ? 'dwarf-planets' : BODY[b.kind]);
export const regionCategory = (r: Region): Category | undefined =>
  REGION_BY_ID[r.id] ?? (r.at ? REGION[r.at.type] : undefined);
