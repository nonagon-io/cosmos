import type { SystemSpec } from './planets';

const R_SUN_AU = 0.00465047;
const R_JUP_KM = 71492;
const BJD_TO_MJD = -2400000.5;

/**
 * 51 Pegasi: the first planet found round a star like the Sun, a hot Jupiter that goes round in 4.23 days, found
 * by the star's wobble. The orbit is Birkby et al. 2017's from 20 years of radial velocities, circular. It doesn't
 * transit; the tilt is the middle of their 70 to 82 degrees from the planet's own orbital speed, though a 2026
 * measurement puts it nearer 50, and which way the orbit lies on the sky is made up.
 */
export const PEG_51: SystemSpec = {
  id: '51-pegasi',
  starRadius: 1.02 * R_SUN_AU,
  // about 5,800 K, much as the Sun
  starCentre: [1.0, 0.93, 0.82],
  starEdge: [0.62, 0.36, 0.16],
  light: [1.0, 0.97, 0.92],
  // from V = 5.46 at Gaia DR3's 64.649 mas
  mv: 4.51,
  pointColor: '#fff4e0',
  planets: [
    {
      letter: 'b',
      orbit: {
        name: '51 Pegasi b',
        en: '51 Pegasi b',
        period: 4.2307869,
        a: 0.0528,
        e: 0,
        // orbitAt puts the companion in front of the star at t0, the time of conjunction
        omega: 90,
        t0: 2456326.9314 + BJD_TO_MJD,
        i: 76,
        node: 0,
        share: 0,
        // not measured: the size of a hot Jupiter of its mass, puffed up by the heat
        radiusKm: 1.2 * R_JUP_KM,
        // made up; hot Jupiters reflect little light
        color: '#6e5a52',
      },
    },
  ],
  // Kopparapu et al. 2013's conservative zone for a Sun-like star, 1.05 times the Sun's light
  zone: [Math.sqrt(1.05 / 1.04), Math.sqrt(1.05 / 0.35)],
  clockSpeed: 1,
  clockReach: 5,
  lookAbove: 30,
};
