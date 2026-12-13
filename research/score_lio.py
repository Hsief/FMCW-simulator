"""Post-run scoring of the fixed, stationary-start ROS 1 experiment only."""
import argparse
import json
from pathlib import Path

import numpy as np
from scipy.interpolate import CubicSpline
from scipy.spatial.transform import Rotation

from evaluate import pose_scores
from external_odometry import in_first_body
from kit import digest, save


def reference(path,t):
    # Same natural cubic used by PoseTrack. Evaluate reference at the
    # actual end-of-scan estimator timestamps, never nearest scan starts.
    data = np.loadtxt(path,delimiter=",",skiprows=1)
    q = data[:,4:8].copy()
    q /= np.linalg.norm(q,axis=1,keepdims=True)
    for i in range(1,len(q)):
        if q[i] @ q[i-1]<0:
            q[i]*=-1
    spline=CubicSpline(data[:,0],np.column_stack((data[:,1:4],q)),bc_type="natural",extrapolate=False)
    poses=spline(t)
    poses[:,3:] /= np.linalg.norm(poses[:,3:],axis=1,keepdims=True)
    return np.column_stack([np.arange(len(t)),t,poses,spline(t,1)[:,:3]])


def evaluate(path, estimate):
    poses=np.loadtxt(estimate,ndmin=2)
    if poses.shape[1]!=8 or len(poses)<11 or not np.isfinite(poses).all():
        raise ValueError("missing or non-finite TUM output")
    t=poses[:,0]
    if (t[0]<0 or t[0]>2.5 or t[-1]<19.79 or t[-1]>19.91
            or not np.all((.09<np.diff(t)) & (np.diff(t)<.11))):
        raise ValueError(f"incomplete 10 Hz coverage {len(t)} estimates over [{t[0]}, {t[-1]}]")
    if not np.allclose(np.linalg.norm(poses[:,4:],axis=1),1,rtol=0,atol=1e-6):
        raise ValueError("invalid quaternion")
    poses[:,4:]=Rotation.from_quat(poses[:,4:]).as_quat()
    table=np.column_stack([np.arange(len(t)),poses,np.gradient(poses[:,1:4],t,axis=0)])
    score=pose_scores(in_first_body(reference(path,t)),in_first_body(table),lag=10)
    score.update(alignment="first reported static body pose only",start=float(t[0]),end=float(t[-1]),
                 rpe_lag_seconds_range=[float(np.min(t[10:]-t[:-10])),float(np.max(t[10:]-t[:-10]))],
                 velocity="differentiate estimated position vs analytic reference",
                 trajectory_sha256=digest(path),estimated_sha256=digest(estimate))
    return score


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("track",type=Path)
    parser.add_argument("estimate",type=Path)
    parser.add_argument("out",type=Path)
    args=parser.parse_args()
    result=evaluate(args.track,args.estimate)
    save(args.out,result)
    print(json.dumps(result,allow_nan=False))
