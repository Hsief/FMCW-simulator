# Physics-Based World & Collision Dynamics

[Scene editor](world-editor.md) · [Carrier and timing](CARRIERS.md) · [Measurement contract](SPEC_CONTRACT.md)

The browser contains a nominal fixed-step Rapier carrier and collision path. Research also offers prescribed trajectories and scripted actors. These paths have different meanings: choosing a prescribed pose or a timed pedestrian does not make its motion a result of contact forces. The native C++ generator evaluates the declared trajectory at each emission time and is not a replay of the live browser rigid-body solver.

## What to inspect before recording

- **Drive and collision:** choose the intended carrier and driving mode, then inspect position, speed and collider overlays. A ramp, wall or contact observation verifies that configuration, not every model or speed.
- **Scene and traffic:** authored mesh patches, procedural geometry, simple collision primitives and scripted actor paths may be represented differently. The [Urban Traffic Corridor](URBAN_RESEARCH.md) uses scripted vehicles and pedestrians.
- **LiDAR and IMU:** the scan and IMU have their own configured clocks. Negative radial speed means decreasing range under the default convention. Consider motion, noise, surface orientation and actor state when interpreting the colour. Do not assume an IMU is set to 200 Hz; read the current configuration.
- **Evidence:** the captures below illustrate particular browser interactions. Keep their settings and recorded diagnostics when reproducing them; use the independent [measurement checks](reliability/README.md) for numerical claims.

## 3D Geometry Consistency Architecture

Every scene object in FMCW-Sim is defined once and projected into **three spatially locked representations** — ensuring what you see on screen, what your vehicle collides with, and what the FMCW LiDAR scans are always 100% consistent:

<div align="center">
  <img src="media/geometry-consistency.svg" alt="3D Geometry Consistency and Sensor-Physics Synchronization Diagram" width="100%" />
</div>

| Representation | Engine / Module | Purpose & Synchronization Guarantee |
|---|---|---|
| **Render Mesh** | Three.js PBR (`Viewport3D.tsx`, `pbrAssets.ts`) | Albedo, Normal, Roughness, Metalness, dynamic shadows, and weather lighting. Shares exact world transform `T_world`. |
| **Collision Mesh** | Rapier3D (`physics.ts`) | Exact OBB colliders, exact `TriMeshData` colliders (`overpass_bridge`, `hollow_tunnel`, `enterable_garage`), and `56 × 56` terrain heightfield patches. Automatically rebuilt when scene objects are edited or streamed. |
| **LiDAR Mesh** | `three-mesh-bvh` (`meshBvh.ts`, `sensor.ts`) | Triangle-level BVH raycasting over the identical scene geometry with 1550 nm / 905 nm optical reflectivity tables and per-ray Doppler velocity. |

---

## Live-Captured Physics Verification Gallery (nine recorded scenarios)

> **Authenticity Guarantee:** Every GIF below was captured directly from the live running FMCW-Sim WebGL2 + Rapier3D engine via automated Playwright verification (`scripts/record_physics_demos.sh`). No collisions or telemetry overlays are mocked or post-processed.

### 1. Frontal Wall Collision (`wall-collision.gif`)
A ground vehicle accelerates straight into a concrete wall (`wall_1`, 1.5 m thick) placed across the city avenue. Rapier3D resolves the frontal contact manifold with zero tunneling (`pen = 0.0 cm`), brings vehicle speed to a halt, displays live impulse telemetry (`imp = 115.4 N·s`) and rose-red contact points, while the 4D FMCW scan cleanly illuminates the wall face.

<div align="center">
  <img src="media/physics/wall-collision.gif" alt="Frontal Wall Collision Demo" width="85%" />
</div>

---

### 2. High-Speed Thin-Wall CCD Anti-Tunneling (`high-speed-ccd.gif`)
With **Physics Colliders (`Phys`)** visualization enabled, vehicles impact a razor-thin `0.25 m` concrete barrier (`Dimension X = 0.25 m`) at speed. Rapier3D Continuous Collision Detection (CCD) intercepts the swept trajectory across substeps (`pen = 0.0 cm`), preventing any body from tunneling through the thin wall.

<div align="center">
  <img src="media/physics/high-speed-ccd.gif" alt="High-Speed Thin Wall CCD Anti-Tunneling Demo" width="85%" />
</div>

---

### 3. Dynamic Vehicle-to-Vehicle Collision (`vehicle-collision.gif`)
Ego vehicle collides head-on with an oncoming dynamic vehicle (`veh_1`) traveling in the opposite direction. Rapier3D computes real rigid-body impulse exchange (`imp = 4661.4 N·s`, `pen = 0.0 cm`) and velocity change while the right-hand SLAM metrics panel remains well-posed.

<div align="center">
  <img src="media/physics/vehicle-collision.gif" alt="Dynamic Vehicle-to-Vehicle Collision Demo" width="85%" />
</div>

---

### 4. Expressway Guardrail Lateral Contact (`guardrail-collision.gif`)
At highway cruising speed (~58 km/h) in the **Expressway (10–30 km)** world, steering into the median guardrail triggers realistic lateral contact scraping (`imp = 1.5 N·s`, `pen = 0.0 cm`) that redirects the vehicle along the barrier without crossing or clipping through it.

<div align="center">
  <img src="media/physics/guardrail-collision.gif" alt="Expressway Guardrail Lateral Contact Demo" width="85%" />
</div>

---

### 5. Passable Overpass Bridge — Driving Over & Under (`bridge-driving.gif`)
Demonstrates exact **non-convex Trimesh collision** rather than crude bounding boxes: the ego vehicle smoothly climbs the city overpass ramp (`pitch = -11°`, `Pos Z = 3.37 m`, `Col: 0`) across the elevated bridge deck, and then drives cleanly **underneath** the bridge span at ground level (`42.9 km/h`, `Col: 0`).

<div align="center">
  <img src="media/physics/bridge-driving.gif" alt="Passable Overpass Bridge Over and Under Demo" width="85%" />
</div>

---

### 6. Mountain Pass Terrain & Slope Driving (`terrain-driving.gif`)
In the **Mountain Pass (10×10 km)** world, the vehicle traverses continuous sloped terrain (`Pos Z = 2.54 m`, dynamic chassis pitch/roll adaptation `-1° / -4°`, `Col: 0`) supported by the live `56 × 56` Rapier3D terrain Trimesh patch.

<div align="center">
  <img src="media/physics/terrain-driving.gif" alt="Mountain Pass Continuous Terrain Driving Demo" width="85%" />
</div>

---

### 7. 6-DOF UAV Aerial Obstacle Collision (`uav-collision.gif`)
Operating in **6-DOF UAV** mode at 22 m altitude (`city_uav_pad`), the aerial drone flies directly into an urban high-rise facade (`bldg_1`) while scanning it with 4D FMCW Doppler returns. Rapier3D resolves the airborne collision cleanly (`COLLISION: bldg_1 · imp = 0.5 N·s · pen = 0.0 cm`, `UAV SPEED = 0.0 km/h`, `Pos Z = 21.99 m`) with visible rotor-facade contact points and instantaneous Doppler snap to zero velocity.

<div align="center">
  <img src="media/physics/uav-collision.gif" alt="6-DOF UAV Aerial Collision Demo" width="85%" />
</div>

---

### 8. Live Physics Collider & Contact Point Debug Overlay (`collision-debug.gif`)
Toggling **`Phys`** in the 3D viewport toolbar overlays exact live Rapier3D collision primitives: cyan ego OBB wireframe, green static obstacle OBBs, **exact emerald Trimesh triangles** on complex structures (overpass ramps & parapets), and glowing **rose-red contact point spheres** at every active wheel-ground or impact manifold.

<div align="center">
  <img src="media/physics/collision-debug.gif" alt="Live Physics Collider Wireframe and Contact Points Debug Demo" width="85%" />
</div>

---

### 9. Synchronized 4D FMCW Doppler & SLAM Response (`doppler-response.gif`)
In **Triple-Viewport (`3-View`)** mode, accelerating toward a wall fills the top-right **Live 4D FMCW Doppler Scan** with blue approaching (`-v`) and orange receding (`+v`) radial velocity returns. Upon hard braking / stopping (`0.0 km/h`), all static returns instantaneously snap to pure white (`0.0 m/s` zero Doppler) while moving traffic remains segmented (`Dyn = 15`), illustrating the expected change in this recorded scenario. Independently verify timing and sign before interpreting another setup.

<div align="center">
  <img src="media/physics/doppler-response.gif" alt="Synchronized 4D FMCW Doppler and SLAM Response Demo" width="85%" />
</div>

---

## Real Physics Audit & Defects Fixed During Verification

During live Playwright + Rapier3D stress-testing of these 9 scenarios, we audited the physics-to-visual pipeline and resolved four real defects:

1. **Scene Inspector Collider Rebuild Synchronization (`physics.ts`, `App.tsx`)**: Editing an object's position, yaw, or dimensions in the World Editor previously updated visual Three.js geometry without immediately rebuilding its Rapier3D static collider. Fixed via canonical `staticObjSignature` change tracking and automatic `rebuildCollidersForObject` triggers.
2. **Overpass Ramp Corridor Obstruction (`world.ts`)**: Procedural sidewalk curbs and roadside props in `large_city` chunks `(1,0)` and `(1,-1)` previously overlapped the overpass bridge approach ramp (`x ∈ [166, 194], y ∈ [-58, 58]`). Cleared the ramp corridor and verified unobstructed climb & underpass driving.
3. **Substep Contact Point Preservation (`physics.ts`, `Viewport3D.tsx`)**: Brief CCD impact contacts occurring on intermediate 120 Hz substeps could clear before frame telemetry readback. Added per-frame contact accumulation (`beginFrameWindow()`) and exact Trimesh wireframe debug rendering (`THREE.EdgesGeometry`).
4. **Terrain Spawn Elevation Sync (`physics.ts`, `App.tsx`)**: Teleporting to sloped terrain spawn points now synchronously builds the `56 × 56` Rapier3D heightfield patch *before* placing the rigid body, eliminating initial ground-contact drop jitter.

---

## Reproducing Physics Tests & Recordings

Run the automated Rapier3D physics unit test suite (10 tests covering frontal wall impact, thin-wall CCD anti-tunneling, guardrail contact, passable bridge over/under, terrain slope driving, UAV collision policies, and Doppler synchronization):

```bash
npx tsx --test src/core/physics.test.ts
```

Re-record all 9 live physics verification GIFs directly against a running local dev server:

```bash
npm run dev
# In another terminal:
bash scripts/record_physics_demos.sh http://localhost:3000 all
```
