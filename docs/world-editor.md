# World Editor & 3D Environments

FMCW-Sim provides **9 procedural kilometer-scale PBR environments** backed by spatial chunk streaming, unified Rapier3D physics colliders, and `three-mesh-bvh` triangle raycasting.

## Built-In Worlds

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

Every structural object in FMCW-Sim shares a single geometric definition across:

1. **Three.js PBR Rendering:** Procedural high-resolution Albedo, Normal, Roughness, Metalness, and AO textures (plus optional external Poly Haven / ambientCG CC0 textures).
2. **Rapier3D 120Hz Physics:** Matching rigid-body trimesh/compound colliders so bridges are drivable, tunnels are hollow, and parking garages are enterable without invisible walls.
3. **`three-mesh-bvh` LiDAR Raycasting:** Triangle-level BVH acceleration structures synchronized with animated dynamic actors (vehicles, pedestrians, drones).

Use the **Colliders** toggle in the viewport toolbar to visually inspect physics shapes directly over rendered meshes.

## Importing Custom 3D Models (GLB / GLTF / OBJ)

You can place external 3D models directly into any world:

1. Open the **World** sidebar and locate the **Scene Objects / Custom Asset Import** section.
2. Upload a local `.glb`, `.gltf`, or `.obj` mesh file.
3. Configure placement (`position`, `yaw`, `scale`) and assign a **LiDAR Material Class** (`asphalt`, `concrete`, `brick`, `glass`, `painted_metal`, `vegetation`, `retro_sign`, `human_clothing`) so 1550 nm and 905 nm optical reflectivity tables remain physically accurate.
4. Imported meshes automatically generate a `TriMeshData` buffer for both `three-mesh-bvh` raycasting and Rapier3D collision.

## OpenStreetMap (OSM) GeoJSON Buildings *(Experimental)*

`src/core/world.ts` includes `importOsmGeoJsonToObjects` to extrude GeoJSON building footprints (`Polygon` / `MultiPolygon` with optional `height` or `building:levels` tags) directly into metric local coordinates (`+X` East, `+Y` North, `+Z` Up).

## Visual Quality Tiers & Chunk Streaming

To maintain smooth frame rates across integrated GPUs and dedicated workstations, FMCW-Sim supports four quality tiers (`low`, `medium`, `high`, `ultra`) that adjust shadow map resolution, active chunk radius, and texture anisotropy without altering LiDAR physics or raycast accuracy.
