# Stars and the Milky Way

## Nearby stars

Stars come from the [HYG database](https://github.com/astronexus/HYG-Database) (CC BY-SA 4.0). The 108,000 or so with a parallax distance within 3,000 light years are placed in 3D (`field.bin`), and the shader works out each one's magnitude from wherever the camera is, so from inside the Solar System they make up the night sky and further out they spread into the real neighbourhood. Out there the stars are brightened like a long exposure, or almost none would show. The catalogue is only complete for stars bright enough to measure from Earth, so the field looks thicker around the Sun than it is; the star-field card says so. The few hundred naked-eye stars without a usable distance stay on a sky sphere at infinity and fade out once the camera leaves the Sun. Clusters and nebulae are entries in `regions.yaml` with `at` (RA, Dec, light years); the nebula glows are simple stand-ins.

## The Milky Way

Nobody has seen the Milky Way from outside, so it's a model built from points (`src/scene/galaxy.ts`), drawn the same way as Andromeda and Triangulum: a bar, an exponential disk and five spiral arms. The parts that are measured are its size, the Sun's distance from the centre (8.18 kpc, GRAVITY 2019) and height above the plane, the tilt of the plane on our sky (the IAU galactic frame), and the arms on our side, which follow the log-spiral fits to maser parallaxes in Reid et al. 2014. The far side, hidden by dust, is the same spirals carried on. The Galaxy's card says all this. Sgr A* and the Magellanic Clouds are placed at their real positions and distances.

Views and fly-tos to the Galaxy end above its plane (`tilt` in `views.yaml`), because edge on the whole disk piles into one bright line.

## The timeline out in the Galaxy

The timeline only shows where it means something: on the Solar System out to the Oort cloud, and on the Galaxy and beyond. Close on a nebula or a star there is nothing it can run, so it goes away and anything playing stops. Past 6,000 light years out, days stand still, so the timeline switches to ±250 million years (`deep` in `src/store.ts`) while the Solar System keeps its date. The Sun goes round at the circular speed (233 km/s) and bobs through the plane every 70 million years or so; the spiral pattern, painting and points together, turns as a whole at 20 km/s/kpc, a pattern speed still argued over. The stars themselves go round at the speed of a near-flat rotation curve, so the inner disk laps the arms and the outer disk falls behind them. Blue stars and glowing gas are born in the arms and drift off as they age, fading within 40 and 10 million years, which is why the arms keep their shape while the stars in them move on. The bar stays with the pattern. The scene stays centred on the Sun, so the Galaxy and everything fixed to it move past it instead. Zooming back in turns the Galaxy back to the present.
