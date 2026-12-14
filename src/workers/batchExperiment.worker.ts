/**
 * Dedicated Web Worker for running multi-algorithm benchmarks, noise sweeps,
 * and ablation experiments off the main UI thread with locked shared observations.
 */

import { generateLockedObservationSequence, runSingleBatchSpec, type LockedObservationSequence } from '../core/experimentRunner';
import type { BatchRunResult, BatchRunSpec, SceneObject, ScenePresetId } from '../core/types';

export interface BatchWorkerRequest {
  type: 'run_batch';
  specs: BatchRunSpec[];
  /** Structured clone of the loaded measurement mesh; never a Three.js root or transferred source buffer. */
  sceneMeshes?: Partial<Record<ScenePresetId, SceneObject>>;
}

export type BatchWorkerResponse =
  | {
      type: 'progress';
      specIndex: number;
      totalSpecs: number;
      specLabel: string;
      frame: number;
      totalFrames: number;
    }
  | {
      type: 'spec_complete';
      specIndex: number;
      result: BatchRunResult;
    }
  | {
      type: 'all_complete';
      results: BatchRunResult[];
    }
  | {
      type: 'error';
      message: string;
    };

self.onmessage = (event: MessageEvent<BatchWorkerRequest>) => {
  const data = event.data;
  if (data.type !== 'run_batch') return;

  try {
    const results: BatchRunResult[] = [];
    const totalSpecs = data.specs.length;
    const lockedCache = new Map<string, LockedObservationSequence>();

    for (let i = 0; i < totalSpecs; i++) {
      const spec = data.specs[i];
      const obsKey = JSON.stringify({
        scenePreset: spec.scenePreset,
        seed: spec.seed,
        totalFrames: spec.totalFrames,
        lidarConfig: spec.lidarConfig,
        imuConfig: spec.imuConfig,
        egoConfig: spec.egoConfig,
        worldDims: spec.worldDims,
        extraDynamicVehicles: spec.extraDynamicVehicles ?? 0,
      });

      let lockedSeq = lockedCache.get(obsKey);
      if (!lockedSeq) {
        lockedSeq = generateLockedObservationSequence(spec, data.sceneMeshes?.[spec.scenePreset]);
        lockedCache.set(obsKey, lockedSeq);
      }

      const result = runSingleBatchSpec(
        spec,
        (frame, totalFrames) => {
          const msg: BatchWorkerResponse = {
            type: 'progress',
            specIndex: i,
            totalSpecs,
            specLabel: spec.label,
            frame,
            totalFrames,
          };
          self.postMessage(msg);
        },
        lockedSeq
      );
      results.push(result);
      const doneMsg: BatchWorkerResponse = {
        type: 'spec_complete',
        specIndex: i,
        result,
      };
      self.postMessage(doneMsg);
    }

    const finalMsg: BatchWorkerResponse = {
      type: 'all_complete',
      results,
    };
    self.postMessage(finalMsg);
  } catch (err) {
    const errMsg: BatchWorkerResponse = {
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(errMsg);
  }
};
