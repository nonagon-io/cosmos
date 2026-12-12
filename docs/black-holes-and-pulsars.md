# Black holes and pulsars

## Sgr A*

Up close, Sgr A* (`src/scene/sgra.ts`) is a simulated accretion disk, ray traced in a shader: each pixel's ray is bent as light bends around a non-spinning black hole, so the far side of the disk shows over and under the shadow. The shadow is the real size (about 5.2 Schwarzschild radii, which matches the 51.8 µas ring the EHT measured), the gas moving toward us is brighter and bluer, and the disk is tilted so that from Earth it looks roughly like the EHT image. The real Sgr A* is fed so little gas that it has no bright thin disk like this; the card says it's a film-style simulation.

The gas turns at its real orbital speed with the timeline (about 33 minutes round the inner edge), so it stops when paused; at fast playback it fades into an even glow rather than strobing.

Flying to the hole itself, or to its shadow, ends with the disk nearly edge on, rising to the right, its brighter approaching side on the right, as in the film pictures; that takes turning the picture about the look direction (`roll` in `src/scene/camera.ts`), since the camera otherwise keeps ecliptic north up, and drags are turned to match. The roll eases back to level on the next flight.

### Lensing

What is behind the hole is bent too (`src/scene/lens.ts`): the finished frame is copied, then drawn again with each pixel read from where its ray, followed back past the hole, ends up pointing. Within 20 Schwarzschild radii the ray is stepped as in the disk shader; further out, and for the straight legs either side, the bend of a straight line past a mass is added up in closed form, with the next order term so the two meet without a seam.

Since only the frame is there to read from, light bent round from off screen or from behind the camera shows as empty sky, and stars between the camera and the hole would be bent as well. For the S-stars, their orbits and the nuclear cluster that is avoided: they are clipped at a plane through the hole across the line of sight, the far side drawn before the frame is bent and the near side after. The Galaxy's other stars are still bent wherever they are. It only runs while the hole is drawn at its real size, not grown to stay visible from far off.

### The S-stars

Eleven S-stars move on their measured orbits (Gillessen et al. 2017, S2 from GRAVITY 2019, S4711 and S4714 from Peißker et al. 2020), turned from sky-plane elements into the ecliptic frame. The disk and all these stars live in a group placed at Sgr A*, so the vertices are a few thousand AU at most; at 1.7 billion AU from the Sun, 32-bit floats couldn't hold the ring otherwise. The S-star views look along our line of sight, so the orbits look like the published plots.

### The nuclear star cluster

Around the hole is a model of the nuclear star cluster: 30,000 of its brighter stars, thickening inward as r^-1.5 and steepening to r^-3 past about 0.85 pc, the break picked so the density at 2 pc runs straight on into the bulge's (cut off there it showed from outside as a ball with an edge), on circular orbits tilted every way at the speed 4.3 million suns give, plus 120 young blue stars in one clockwise disk tilted as measured (Yelda et al. 2014).

Since the timeline is gone this close, the centre gets a play control of its own (`src/holeclock.ts`), from real time to ten years a second. It starts playing at a minute a second from the Solar System's date when the camera arrives, shows only the year from a year a second up, and stops when the camera leaves.

### The bulge

Past 2 pc the nuclear cluster carries on as one population through the bulge to 1.5 kpc, 130,000 stars thinning as r^-3 and flattening to the Galactic plane, since from inside the Galaxy model's few hundred thousand points leave the sky nearly empty. Its stars are drawn a fixed size, so from further than 2,500 light years each is dimmed as 1/d²: the whole keeps the same surface brightness on the way in, a bright speck in the Galaxy model's bulge that grows and breaks up into stars, without anything fading in or out. Small on screen it draws only as many stars as its size needs, and where the middle piles more than one onto a pixel only a share of them, each brighter, or 310,000 points on a few pixels would stall the GPU.

Most of the bulge's light though is a bar, 150,000 more stars in a Gaussian about 1.1 × 0.42 × 0.3 kpc, its near end at positive longitude 27° off our line of sight (after Dwek et al. 1995 and Wegg & Gerhard 2013), drawn brighter than the rest so it reads against the sky from here.

### The Galaxy's dust

Between the camera and every star of the cluster and bulge is dust: a layer along the Galactic plane thinning as exp(-|z|/100 pc), 1 magnitude per kpc in the plane and cut off 15 kpc from the centre. The path through it has a closed form, since height runs straight along a line, and the stars are dimmed by it and reddened (blue loses 1.3 times what visual does, red 0.75). That gives about 1.5 magnitudes at Baade's Window and 8 straight along the plane to the centre; the real figure there is nearer 30, but at 8 the middle is already black.

The dust is broken into clouds by noise fixed in space, looked up every 600 pc along the line of sight for the first 5 kpc and smooth beyond, so from the Solar System the bulge glows either side of a dark, ragged lane, as in photographs, and the clouds stay put as the camera moves, the near ones sliding across the far ones. The noise is baked once into a 128³ texture that repeats every 6.4 kpc (`cloudTexture` in `src/scene/textures.ts`), since working it out per star cost too much frame time.

The Galaxy model's own stars, which make the band across the sky from inside, are dimmed by the same dust (`EXTINCTION` in `src/scene/glsl.ts`), drawing half of them, each brighter, to pay for it. The clouds are made up, not mapped.

## Quasars: TON 618 and 3C 273

### TON 618

TON 618 (`src/scene/quasar.ts`) is a `quasar` region, placed by its RA/Dec at redshift 2.219 turned into a distance the same way as the survey points, so it sits among the Quaia quasars and moves with the expansion like them. Its disk is traced by the same shader as Sgr A*'s (`src/scene/hole.ts`), at the size 66 billion suns give it (Shemmer et al. 2004), but coloured by temperature instead of film orange: 20,000 K at the inner edge falling as r^-3/4, each bit seen at that temperature times its Doppler and gravitational shift.

Round it are the clouds of the broad-line region, at the 2.4 light years the radius-luminosity relation gives for its brightness (Bentz et al. 2013), and a ring of dust from 26 light years, where its light stops boiling dust away (Barvainis 1987); both are on Keplerian orbits, the dust's tipped a little every way, which is what keeps a ring of free clumps thick. Over the poles a fainter dust wind is blown out along cone walls 40° off the axis, as MIDI and MATISSE found round nearby Seyferts (Hönig 2019). All of it is made up beyond those sizes, as is the 20° tilt, since nobody has measured how it is turned.

Its clock runs the gas as we would see it, slowed 3.2 times by the redshift, so the inner edge laps in about three years.

### 3C 273

3C 273 is the same model with GRAVITY's numbers (2018): 260 million suns, its broad-line region a thick disk 145 light days in radius seen 12° off its axis, the axis along the jet at position angle 222°. Its disk runs past 40,000 K, so it is bluer.

Its jet streams out along that axis at nearly the speed of light, each particle running over its own stretch and starting again so the flow shows at every scale; it is made as long as it would have to be, tilted 12°, to reach the 22 arcseconds it shows in pictures, and each side is as bright as Doppler boosting makes it from wherever the camera is (the Doppler factor to the 2.7, relative to the view from Earth, with a Lorentz factor falling from 10 at the base to 3 at the end), so from Earth the counter-jet is some 10^5 times fainter and from the side both fade.

### Their galaxies

Round TON 618 is the hydrogen nebula Keck's KCWI mapped (Cai et al. 2019, more than 124 kpc across, a lower limit) and the gas-rich companion ALMA found (Li et al. 2023); its own galaxy has not been seen. 3C 273's galaxy is an E4 elliptical with a half-light radius of 2.3" (Bahcall et al. 1997, Martel et al. 2003), drawn as a Hernquist profile oriented at the 56° Ren et al. (2024) measure for its core. Both are point clouds with depth along our line of sight made up. The card says what is a model.

## Pulsars

The Crab Pulsar (`src/scene/pulsar.ts`) is a `pulsar` region at its measured place in the middle of the Crab Nebula. The star is its real 20 km across and turns at its real 29.6 times a second; since that is a turn every two frames, its clock runs at a thousandth, a hundredth or a tenth of real time, or real time, and shows the time to the millisecond. The turn is worked out in doubles from the date (some 2.5e10 turns since 2000, still good to a millionth of one).

Its spin axis is set from the torus Chandra sees round it (Ng & Romani 2004), the magnetic axis 60° off that, and the field is a plain dipole cut at the light cylinder, some 1,600 km out. The beams are the textbook polar cones, drawn as a glow of points, and the point the star shrinks to flashes when one sweeps past the camera. The inner ring, torus and jets of its wind are placed and sized after Chandra's pictures (Weisskopf et al. 2000).

It is 6,500 light years from the Sun and a few kilometres across, so its distance to the camera is taken from the focus plus the camera's offset, not from the camera's position, which at that range is only good to about 10 km. The clock, the pixel budget and the lensing pass go with whichever black hole or pulsar the camera is near.
