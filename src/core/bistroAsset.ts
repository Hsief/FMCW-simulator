import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshBvhRegistry } from './meshBvh';
import type { SceneObject } from './types';

/** Amazon Lumberyard Bistro / ORCA (CC BY 4.0), adapted for the web.
 * See public/assets/bistro/ATTRIBUTION.md for all sources and modifications.
 * A real textured 3D asset, not a real-world survey or calibrated LiDAR material model.
 */
export const BISTRO_ASSET_ID = 'bistro_exterior_web_v1';
type LoadedBistro = { root: THREE.Object3D; object: SceneObject };
let cachedBistro: Promise<LoadedBistro> | null = null;

/** Geometry in the packaged glTF is already in meters. The identity outer group
 * is intentional: both rendering and collision extraction use the +90° X child
 * transform from glTF Y-up into simulator Z-up, plus the road datum offset.
 */
export function loadBistroAsset(onProgress?: (label: string) => void): Promise<LoadedBistro> {
  if (cachedBistro) return cachedBistro;
  cachedBistro = (async () => {
    const manager = new THREE.LoadingManager();
    const missing: string[] = [];
    manager.onProgress = (_url, loaded, total) => onProgress?.(`Bistro · ${loaded}/${total}`);
    manager.onError = (url) => missing.push(url);
    onProgress?.('Bistro · glTF');
    const base = import.meta.env.BASE_URL;
    const gltf = await new GLTFLoader(manager).loadAsync(`${base}assets/bistro/bistro.gltf`);
    if (missing.length) throw new Error(`Bistro: ${missing.length} resource(s) missing: ${missing.slice(0, 3).join(', ')}`);
    const root = new THREE.Group();
    root.name = BISTRO_ASSET_ID;
    const model = gltf.scene;
    model.rotation.x = Math.PI / 2;
    model.position.z = -0.205;
    model.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;
    });
    root.add(model);
    root.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(root);
    const dimensions = bounds.getSize(new THREE.Vector3());
    if (![dimensions.x, dimensions.y, dimensions.z].every(Number.isFinite)
      || dimensions.x < 80 || dimensions.x > 140 || dimensions.y < 80 || dimensions.y > 150 || dimensions.z < 15 || dimensions.z > 45) {
      throw new Error(`Bistro: invalid scene bounds ${dimensions.toArray().join(', ')}`);
    }
    onProgress?.('Bistro · BVH');
    const { triMesh, bvhEntry } = MeshBvhRegistry.registerImportedObject3D(BISTRO_ASSET_ID, root, 0.68);
    if (!bvhEntry.triangleCount || !triMesh.indices.length) throw new Error('Bistro: missing collision geometry');
    const object: SceneObject = {
      id: BISTRO_ASSET_ID, name: 'Amazon Lumberyard Bistro · Exterior', kind: 'custom_mesh', layer: 'structures',
      isDynamic: false, position: { x: 0, y: 0, z: 0 }, rotationEuler: { x: 0, y: 0, z: 0 },
      dimensions: { x: dimensions.x, y: dimensions.y, z: dimensions.z },
      color: '#a3927e', reflectivity: 0.68, motionPattern: 'static',
      velocity: { x: 0, y: 0, z: 0 }, angularVelocity: { x: 0, y: 0, z: 0 },
      importedAssetId: BISTRO_ASSET_ID, triMeshData: triMesh, colliders: [],
    };
    return { root, object };
  })().catch((error) => { cachedBistro = null; throw error; });
  return cachedBistro;
}
