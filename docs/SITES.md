# T04 tunnel and suspended cable course

**Choose T04 if** the question requires a fixed geometric passage and hard-to-observe structures. Keep the site ID, carrier path and scan settings in the run record. Read [site parity](SITE_PARITY.md) before assuming the native representation reproduces the browser scene.

Start the web build with `?scene=gallery_t04` or select **T04** in the scene picker. The course needs no remote model, texture download, or asset extraction. The six original carriers use the existing physical or path-following modes. The west and east route endpoints are 138 m apart. Start with the vehicle at 2 m/s, or use the multirotor at the default 3 m body altitude. Keep the aircraft under 5 m along the centreline. The engineering course is static by design. For traffic, use the existing city, highway or tunnel worlds.

## Scientific uses

The full site measures 160 m along X and 44 m along Y. The deck top is Z = 0. The covered section extends from X = −36 m to +36 m. The loading yards include roll-up doors, canopies, windows, safety posts, ventilation ducts, lane markings and suspended spans. The tunnel adds cross-members, longitudinal conduits, lighting channels, raised walkways and asymmetric service cabinets. Different material batches share geometry with the ray and collision engines.

### Point-to-plane observability

At Z = 1.8 m, cast 360 horizontal rays one degree apart from each of (0, 0) and (17, 0). Limit range to 10 m and compare the sum of squared X components of the hit normals. This is the X-translation diagonal term of the unweighted point-to-plane normal matrix with correspondences held fixed. The central zone is invariant along X over that footprint. The offset position exposes transverse surfaces. The regression checks over 200 returns at each location, a zero central term within 1e−12, and a term above 1 in the offset section. Longer ranges, re-association, moving actors, inertial data and Doppler can change observability. The test does not establish full estimator rank or trajectory accuracy.

### Thin surfaces

Each cable runs across Y from −8 to +8 m. At ordinate y the centre height in metres is 8 − sag × (1 − (y/8)²). Probe vertically upward from (X, 0, 1.8) and then repeat with an X offset equal to the cable radius plus 2 mm. These are targeted regression rays. An arbitrary scan pattern can miss a cable entirely.

| X (m) | Diameter (mm) | Sag (m) | Expected first hit (m) |
| ---: | ---: | ---: | ---: |
| −59 | 24 | 1.2 | 4.988 |
| −55 | 48 | 0.8 | 5.376 |
| 56 | 80 | 1.5 | 4.660 |

The 64 equal Y intervals per span bound centreline chord error by 0.367 mm vertically for the largest sag. A 12-sided ring has up to 1.364 mm radial faceting at 40 mm radius. These are separate geometric effects, not a general bound on measured range at grazing incidence. The cable is a static parabolic approximation without wind, tension or beam-footprint modelling.

## Implementation and limits

The model is authored in `src/core/galleryT04.ts`. Physical units are metres, Z up. Each material bucket is merged before registration. The 49,752 rendered triangles in 14 mesh batches are also extracted for Rapier trimesh collision and the LiDAR mesh BVH. The asset identifier is `gallery_t04_web_v1`. The full structure is one static instance. Geometry is float32 in this browser path. The software viewport and top-down maps are display approximations. Maps cut away roofs for legibility. Shadows and light sources add no geometry. Contact handling and mesh edge tolerances can differ from ray hits.

The service buildings close both ends of the course. A horizontal beam at Z = 1.8 m looking outward from either endpoint hits the door 9.90 m away. The side yards contain storage silos, pipework, braced utility frames and raised planters. Tree trunks and branches are polygonal cylinders. Each tree crown and shrub is a deterministic group of opaque lobes. This approximation does not simulate leaf penetration, wind or seasonal change. The relief lettering protrudes 55 mm above the plate. A paired ray test distinguishes the top of the zero from its opening. Asphalt wheel wear is albedo only.

The image uses synthetic rough concrete and asphalt albedo, metallic finishes and emissive channels. Glazing is opaque. Fixed lights are for display. The same nominal 0.56 return coefficient applies across the site, independent of colour, weather and material. No sensor calibration, measured optical response, structural survey or real utility design is implied. T04 uses the outdoor sky for the yards and the covered section shares the outdoor weather settings.

Run `node --import tsx --test src/core/galleryT04.test.ts` from the repository root after installing dependencies. The tests check route and altitude, mesh counts, paired true hits and misses, the point-to-plane contrast, repeated observation hashes and a physical drive into the end barrier. They use the actual geometry without a flat ground fallback.

Run `node --import tsx scripts/benchmark_gallery.ts` to compare a full local vertex reduction with cached BVH bounds for 1,000 moving poses. This measures only the broad-phase bounding-box computation. The fast path requires the exact vertex buffer registered for the immutable mesh. Replacing its buffer triggers the original reduction. Do not edit geometry in place after registration.

## Source and licensing

T04 dimensions, mesh generator and deterministic albedo texture are original FMCW-Sim work under the repository MIT license. The generator uses Three.js primitives and its BufferGeometryUtils and TubeGeometry APIs (MIT). No extra model file or third-party image is distributed for this site. Existing sources and terms are retained separately in [asset pack notes](../asset_packs/README.md), [Bistro attribution](../public/assets/bistro/ATTRIBUTION.md) and [cached assets](../assets/manifest.json).
