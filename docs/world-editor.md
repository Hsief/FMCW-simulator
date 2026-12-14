# World Editor & 3D Environments

[Workbench](https://hsief.github.io/FMCW-simulator/?mode=research&lang=en) · [Save and reopen a scene](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html#ch-world-s1-7) · [Sensing experiments](FIRST_EXPERIMENTS.md)

The environment menu groups authored mesh sites, procedural worlds, and XL presets. Choose Bistro or P02 for a first check, the [Urban Traffic Corridor](URBAN_RESEARCH.md) for scripted vehicles and pedestrians, or a procedural world below for a geometric condition. These are simulated scenes, not measured maps.

## Selected procedural worlds

| World Preset | ID | Scale | Key Geometric & SLAM Features |
|---|---|---|---|
| **Large City** | `large_city` | 5×5 km | Multi-block road grid, glass/brick/office towers, passable overpass bridge, enterable multi-bay parking garage, streetlights, traffic |
| **Mountain Pass** | `mountain_terrain` | 10×10 km | Continuous analytical heightfield terrain, winding switchback roads, elevation changes, roadside rocks & trees |
| **Expressway** | `highway` | 10–30 km | Multi-lane high-speed highway, continuous guardrails, overhead sign gantries, high-velocity traffic (ideal for Doppler testing) |
| **Long Tunnel** | `tunnel` | 1–10 km | Hollow curved/sloped tunnel arch — classic longitudinal geometric degeneracy testbed |
| **Industrial Port** | `industrial_port` | 3×3 km | Warehouses, shipping container stacks, pipe racks, heavy trucks |
| **Forest** | `forest` | 2×2 km | Unstructured foliage, varied trunk densities, uneven terrain trails |
| **Airport / Open Field** | `airport_open` | 4×4 km | Long runway and sparse geometric landmarks for odometry & Doppler drift tests |
| **Underground Garage** | `underground_indoor` | Multi-bay | GNSS-denied indoor pillars, concrete ramps, parked vehicles |
| **UAV Airspace** | `uav_airspace` | 5×5 km | High-rise urban canyon & rooftop corridors tailored for 6-DOF aerial drones |

## Unified Visual, Physics & Raycast Consistency

Three consumers use geometry in distinct ways. Compare the same object across rendered geometry, colliders, and raycasting if exact agreement matters to an experiment:

1. **Three.js PBR Rendering:** Procedural high-resolution Albedo, Normal, Roughness, Metalness, and AO textures (plus optional external Poly Haven / ambientCG CC0 textures).
2. **Rapier3D 120Hz Physics:** Mesh and primitive colliders represent eligible objects. Use the collider overlay to inspect a particular bridge, tunnel, or garage rather than assuming every visual surface is a collider.
3. **`three-mesh-bvh` LiDAR Raycasting:** Ray tests use configured scene geometry. In the Urban Traffic Corridor and saved custom scenes, timed actor positions are scripted; they do not plan routes, yield, or react to traffic lights.

Use the **Colliders** toggle in the viewport toolbar to visually inspect physics shapes directly over rendered meshes.

## Importing Custom 3D Models (GLB / GLTF / OBJ)

You can place external 3D models directly into any world:

1. Open the **World** sidebar and locate the **Scene Objects / Custom Asset Import** section.
2. Upload a local `.glb`, `.gltf`, or `.obj` mesh file.
3. Prepare metre scale and orientation in the modelling application before importing. Use embedded GLB where possible: the UI selects one file and does not resolve arbitrary sidecar textures, external GLTF buffers, or OBJ materials. Adjust placement in the editor after import; material classification and automatic unit conversion are not part of this import step.
4. Inspect the imported object in scene, scan and collider views. A failed import is reported in the Console. Exported project settings do not carry the original external mesh bytes.

## OpenStreetMap GeoJSON helper (source API)

`src/core/world.ts` includes `importOsmGeoJsonToObjects` to extrude GeoJSON building footprints (`Polygon` / `MultiPolygon` with optional `height` or `building:levels` tags) into metric local coordinates (`+X` East, `+Y` North, `+Z` Up). This source helper is not a GeoJSON import button in the workbench.

## Visual Quality Tiers & Chunk Streaming

To maintain smooth frame rates across integrated GPUs and dedicated workstations, FMCW-Sim supports four quality tiers (`low`, `medium`, `high`, `ultra`) that adjust shadow map resolution, active chunk radius, and texture anisotropy for rendering. Record these settings when reporting performance; verify the scan profile, world extent and time range separately.

## Save a custom scene and a recording separately

Open **My scenes**, select the preset, add a vehicle or pedestrian, and enter timed positions and headings. Choose **Save and apply** to persist the named scene. **Apply only** does not save it in the library. Reopen the scene after refreshing to check it was saved. Export the project as `.fmcwproj.json` for another browser or device. Save `.fmcw4d.json` separately for the recorded points and IMU. See [section 4.7](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html#ch-world-s1-7) for the complete example.
