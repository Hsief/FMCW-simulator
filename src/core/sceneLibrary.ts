import type { ProjectSnapshotFile } from './export';
import { createPedestrianObject, createVehicleObject } from './scenes';
import { sampleTrack, validTrack, type Track } from './timedTrack';
import type { SceneObject } from './types';

export function trackedActor(id: string, kind: 'vehicle' | 'pedestrian', name: string, keys: Track): SceneObject {
  if (!validTrack(keys)) throw Error('Invalid trajectory');
  const start = sampleTrack(keys, 0);
  const actor = kind === 'vehicle'
    ? createVehicleObject(id, name, start.pose.position, 0, start.linearVelocityWorld, 'timed_track')
    : createPedestrianObject(id, name, start.pose.position, start.linearVelocityWorld, 'timed_track');
  actor.rotationEuler.z = keys[0].yaw * Math.PI / 180;
  actor.angularVelocity = start.angularVelocityWorld;
  return { ...actor, isDynamic:true, timedTrack:keys };
}

export function withTrack(actor: SceneObject, keys: Track): SceneObject {
  const start = sampleTrack(keys, 0);
  return {...actor, timedTrack:keys, position:start.pose.position,
    rotationEuler:{x:0,y:0,z:keys[0].yaw*Math.PI/180},
    velocity:start.linearVelocityWorld, angularVelocity:start.angularVelocityWorld};
}

// Separate from recordings and from preview builds. Opening a file never executes code.
const dbName = import.meta.env?.VITE_FMCW_PREVIEW === 'true' ? 'fmcw-scenes-next' : 'fmcw-scenes';
async function useStore<T>(write: boolean, op: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('scenes', {keyPath:'sceneName'});
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('scenes', write ? 'readwrite' : 'readonly');
      tx.onabort = () => reject(tx.error);
      const request = op(tx.objectStore('scenes'));
      tx.oncomplete = () => resolve(request.result);
    });
  } finally { db.close(); }
}
export const sceneNames = async () => (await useStore(false, s => s.getAllKeys())).map(String);
export const readScene = (name: string): Promise<ProjectSnapshotFile | undefined> => useStore(false, s => s.get(name));
export function saveScene(snapshot: ProjectSnapshotFile, replace = false) {
  if (!snapshot.sceneName?.trim()) throw Error('Missing scene name');
  return useStore(true, s => replace ? s.put(snapshot) : s.add(snapshot));
}
export const deleteScene = (name: string) => useStore(true, s => s.delete(name));
