"""Six-ray reference. Standard Python only. Do not use a recorded truth file to predict an echo."""
from pathlib import Path
import csv
import struct

BASE = Path(__file__).resolve().parent


def read(folder, name):
    with (folder/(name+".csv")).open(encoding="ascii") as f:
        return list(csv.DictReader(f))


def equal(actual, target, tol=0):
    if abs(float(actual)-target)<=tol:
        return
    raise ValueError(f"expected {target}, received {actual}")


def wire(value):
    return struct.unpack("<f",struct.pack("<f",value))[0]


def check(scene):
    folder=BASE/scene
    # Fixed geometry at t=0 and t=50 ms, FLU, target minus optical velocity.
    if (folder/"rays.csv").read_bytes()!=(BASE/"rays.csv").read_bytes():
        raise ValueError("unexpected firing table")
    rays=read(folder,"rays")
    directions=[(1,0,0),(.96,.28,0),(.6,0,-.8),(0,-1,0),(0,0,1),(1,0,0)]
    if len(rays)!=6:
        raise ValueError("expected six emissions")
    for i,row in enumerate(rays):
        equal(row["dt_scan"],.05 if i==5 else 0)
        equal(row["ring"],i if i<5 else 0)
        for key,x in zip(("ux","uy","uz"),directions[i]):
            equal(row[key],x)
    expected = {2:(1.65/.8,-5*.6),3:(3.94-.065,0)}
    if scene=="dynamic":
        lead=11-1.35
        expected.update({0:(lead,5.8-5),1:((16-1.45)/.96,(-4-5)*.96),
                         5:(lead+(5.8-5)*.05,5.8-5)})
    else:
        expected[1]=(7.24/.28,-5*.96)
    for stream in ("obs","tof"):
        hits=read(folder,stream)
        if [int(p["ray_id"]) for p in hits]!=sorted(expected):
            raise ValueError("wrong hit, miss, order or count")
        for p in hits:
            k=int(p["ray_id"])
            r,v=expected[k]
            equal(p["frame"],0)
            equal(p["ring"],k if k<5 else 0)
            equal(p["dt_scan"],wire(.05 if k==5 else 0))
            equal(p["range"],wire(r))
            for axis,component in zip("xyz",directions[k]):
                equal(p[axis],wire(r*component))
            if stream=="obs":
                equal(p["doppler"],wire(v))
            elif "doppler" in p:
                raise ValueError("unexpected velocity in geometry-only data")
    imu=read(folder,"imu")
    if len(imu)!=20:
        raise ValueError("invalid number of IMU ticks")
    for j,sample in enumerate(imu):
        equal(sample["t"],j/200,1e-15)
        for key in ("ax","ay","gx","gy","gz"):
            equal(sample[key],0)
        equal(sample["az"],9.80665)
    print(f"{scene}: 6 beams, {len(expected)} hits, {6-len(expected)} misses, 20 IMU ticks verified")


if __name__=="__main__":
    for label in ("street","dynamic"):
        check(label)
