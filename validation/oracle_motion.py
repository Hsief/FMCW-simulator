"""Sensor kinematics without reading saved simulator poses or echo records."""
import numpy as np
from scipy.interpolate import CubicSpline

ARM = np.array([0., 0., 1.65])


def beams(cfg, frames, custom):
    n, period = cfg["rays_per_frame"], 1 / cfg["rate"]
    ray = np.tile(np.arange(n), len(frames))
    f = np.repeat(frames, n)
    kind = cfg["pattern"]
    if kind == "custom":
        dt, ux, uy, uz, ring = custom[ray].T
        return f, ray, ring, dt, np.column_stack((ux, uy, uz))
    if kind == "rotating":
        ring = ray % 16
        phase = (ray // 16) / cfg["columns"]
        az, el = 2*np.pi*phase, np.deg2rad(-15+2*ring)
        dt = period * phase
    else:
        dt = period * ray / n
        if kind == "risley":
            # Sum two complex phasors in the transverse plane.
            phase = 2*np.pi*37*(period*f+dt)
            u = np.tan(.16) * (np.exp(1j*phase)+np.exp(-1j*np.sqrt(2.)*phase))
            v = np.column_stack([np.ones_like(dt),u.real,u.imag])
            return f, ray, np.zeros_like(ray), dt, v / np.linalg.norm(v,axis=1)[:,None]
        ring, col = np.divmod(ray, cfg["columns"])
        az = np.deg2rad(120)*((col+.5)/cfg["columns"]-.5)
        el = np.deg2rad(30)*((ring+.5)/16-.5)
    return f, ray, ring, dt, np.column_stack((np.cos(az)*np.cos(el), np.sin(az)*np.cos(el), np.sin(el)))


def unit(a):
    # Holomorphic extension near real unit vectors for complex-step derivatives.
    return a / np.sqrt(np.sum(a*a, axis=1))[:,None]


def rotation(q):
    x, y, z, w = unit(q).T
    return np.stack((1-2*(y*y+z*z), 2*(x*y-w*z), 2*(x*z+w*y),
                     2*(x*y+w*z), 1-2*(x*x+z*z), 2*(y*z-w*x),
                     2*(x*z-w*y), 2*(y*z+w*x), 1-2*(x*x+y*y)), axis=1).reshape(-1,3,3)


def slalom_axes(t):
    # Unit tangent, horizontally perpendicular left axis, then bank about tangent.
    forward = unit(np.column_stack((np.full(len(t),5.), .9*np.sin(t), .279*np.sin(.93*t))))
    level = unit(np.cross([0.,0.,1.], forward))
    bank = .055*np.sin(.83*t[:,None])
    left = level*np.cos(bank)+np.cross(forward,level)*np.sin(bank)
    return np.stack((forward,left,np.cross(forward,left)),axis=2)


def make_motion(kind, poses=None):
    if kind == "pose_csv":
        q = poses[:,4:].copy()
        if len(q)<2 or np.any(abs(np.linalg.norm(q,axis=1)-1)>1e-5):
            raise ValueError("invalid track quaternion data")
        q = unit(q)
        for i in range(1,len(q)):
            d = q[i-1]@q[i]
            if abs(d) < 1e-10:
                raise ValueError("ambiguous half turn")
            if d<0:
                q[i]*=-1
        track = CubicSpline(poses[:,0],np.column_stack([poses[:,1:4],q]),
                            bc_type="natural",extrapolate=False)

    def at(t):
        # Differentiate the complete rotation, including quaternion normalization.
        h = 1.e-20
        if kind == "pose_csv":
            val, deriv = track(t), track(t,1)
            p,v,a = val[:,:3], deriv[:,:3], track(t,2)[:,:3]
            rc = rotation(val[:,3:]+1j*h*deriv[:,3:])
        elif kind=="slalom":
            p = np.column_stack((5*t,.9*(1-np.cos(t)),.3*(1-np.cos(.93*t))))
            v = np.column_stack((np.full(len(t),5.),.9*np.sin(t),.279*np.sin(.93*t)))
            a = np.column_stack((np.zeros(len(t)),.9*np.cos(t),.279*.93*np.cos(.93*t)))
            rc = slalom_axes(t+1j*h)
        else:
            p = np.outer(t,[5.,0.,0.])
            v = np.broadcast_to([5.,0.,0.],p.shape)
            a = np.zeros_like(p)
            rc = np.broadcast_to(np.eye(3),(len(t),3,3))
        r, rd = rc.real, rc.imag/h
        if not all(np.isfinite(x).all() for x in (p,r,v,a,rd)):
            raise ValueError("trajectory outside support or singular")
        return p,r,v,a,rd
    return at


def inertial(at, t):
    _,r,_,a,rd = at(t)
    skew = np.swapaxes(r,1,2) @ rd
    return (np.einsum("nji,nj->ni",r,a+[0.,0.,9.80665]),
            skew[:,[2,0,1],[1,2,0]])


def optical(at, t, u):
    times, index = np.unique(t,return_inverse=True)
    p,r,v,_,rd = at(times)
    origins = (p + r @ ARM)[index]
    directions = np.einsum("nij,nj->ni",r[index],u)
    return origins, directions, (v + rd @ ARM)[index]
