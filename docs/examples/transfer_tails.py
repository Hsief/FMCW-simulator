"""Post hoc concentration diagnostic only. The primary scoring still uses all frames."""
import csv
from pathlib import Path
import sys
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"validation"))
from transfer import NAMES, estimate


def audit(path):
    with np.load(path,allow_pickle=False) as data:
        if not data["valid"].all() or len(data["frame"])!=307200:
            raise ValueError("unexpected support for this study")
        u=np.column_stack([data[a] for a in "xyz"])/data["range"][:,None]
        v=np.column_stack([data["v"+a] for a in "xyz"])
        d=data["measured"]
    sol=np.array([estimate(x,y) for x,y in zip(u.reshape(300,1024,3),d.reshape(300,1024),strict=True)])
    err=np.linalg.norm(sol-v.reshape(300,1024,3).mean(axis=1)[:,None,:],axis=2)
    for i,method in enumerate(["ols","huber"]):
        e=err[:,i]
        yield [path.stem,method,*np.quantile(e,[.5,.95,.99,1]),np.sqrt(np.mean(e**2)),
               np.sum(np.sort(e)[-3:]**2)/np.sum(e**2),int(np.sum(e>5))]


if __name__=="__main__":
    with Path(sys.argv[2]).open("x",encoding="utf8",newline="") as file:
        writer=csv.writer(file,lineterminator="\n")
        writer.writerow(["window","method","median","p95","p99","max","rmse","largest_three_energy_share","over_5_mps"])
        for seq in NAMES[1:]:
            writer.writerows(audit(Path(sys.argv[1])/(seq+".npz")))
