import {writeFileSync} from 'node:fs';
import {loadModeledSite} from './src/core/modeledSites';
import {createDefaultEgoConfig,createDefaultImuConfig,createDefaultLidarConfig,createDefaultSlamParams} from './src/core/scenes';
import {createSlamAlgorithm} from './src/core/slam/algorithms';
import {generateLockedObservationSequence} from './src/core/experimentRunner';
import {vecAdd,quatRotateVec} from './src/core/math';
const scenePreset='urbanTraffic',seed=917;
const spec={scenePreset,seed,totalFrames:90,algorithmId:'doppler_ego',label:'Doppler-Vel',lidarConfig:{...createDefaultLidarConfig(),rings:16,azimuthSamples:360,maxRange:70},egoConfig:createDefaultEgoConfig(scenePreset),imuConfig:createDefaultImuConfig(),slamParams:createDefaultSlamParams()};
const obj=(await loadModeledSite(scenePreset)).object;
const seq=generateLockedObservationSequence(spec as any,obj);
const algo=createSlamAlgorithm('doppler_ego');
algo.initialize?.(seq.calibration,spec.slamParams);
algo.reset(seq.frames[0].truth.pose,spec.slamParams);
const points=[],path=[],selected=[],sparse=[],mapDoppler=[],singleDoppler=[],sparseDoppler=[]
for(const f of seq.frames){
 const {frameIndex,timestamp,dt,scan,imuSamples}=f;
 const out=algo.processFrame({frameIndex,timestamp,dt,scan,imuSamples,calibration:seq.calibration});
 const dop=out;
 const local=scan.filter((p,i)=>out.dynamicMask[i]===0);
 const dense=local.map(p=>vecAdd(out.pose.position,quatRotateVec(out.pose.quaternion,p)));
 const step=Math.ceil(dense.length/450);
 dense.forEach(({x,y,z},i)=>{if(i%step===0)for(let j=0;j<3;j++){if(Math.fround([x,y,z][j])!==out.mapPointsWorld![3*i/step+j])throw Error(JSON.stringify({frameIndex,i,j,x,y,z,actual:out.mapPointsWorld![3*i/step+j]}));}points.push(x,y,z);if(frameIndex===45)selected.push(x,y,z);});
 for(let i=0;i<local.length;i++){
  const v=local[i].doppler;
  if(typeof v!=='number'||!Number.isFinite(v)) throw Error('Missing signed Doppler');
  mapDoppler.push(v);
  if(frameIndex===45)singleDoppler.push(v);
  if(i%step===0)sparseDoppler.push(v);
 }
 sparse.push(...out.mapPointsWorld!);
 path.push({frameIndex,timestamp,pose:out.pose,n:scan.length,measuredVelocity:dop.velocityBody});
}
if (points.length!==3*mapDoppler.length || selected.length!==3*singleDoppler.length || sparse.length!==3*sparseDoppler.length) throw Error('Unaligned Doppler');
writeFileSync('map-doppler.bin',new Float32Array(mapDoppler));
writeFileSync('single-doppler.bin',new Float32Array(singleDoppler));
writeFileSync('sparse-doppler.bin',new Float32Array(sparseDoppler));
writeFileSync('map.bin',new Float32Array(points));
writeFileSync('single.bin',new Float32Array(selected));
writeFileSync('sparse.bin',new Float32Array(sparse));
writeFileSync('trajectory.json',JSON.stringify({spec,hash:seq.dataHash,path},null,2));
console.log(seq.dataHash,path[0],path.at(-1),points.length/3);
