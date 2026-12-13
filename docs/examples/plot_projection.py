"""Draw aggregate-only diagnostics. python docs/examples/plot_projection.py docs/real"""
import csv
import os
from pathlib import Path
import sys

import matplotlib as mpl
mpl.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

folder=Path(sys.argv[1])
with (folder/"projection.csv").open(encoding="utf8") as file:
    rows=list(csv.DictReader(file))
ids=list(dict.fromkeys(r["sequence"] for r in rows))
mpl.rcParams.update({"font.family":"DejaVu Sans","font.size":10,"axes.spines.top":False,
                     "axes.spines.right":False,"axes.spines.left":False,"axes.spines.bottom":False,
                     "axes.axisbelow":True,"axes.labelcolor":"#304355","text.color":"#152d40",
                     "xtick.color":"#44596c","ytick.color":"#44596c","xtick.major.size":0,
                     "ytick.major.size":0,"svg.fonttype":"none","svg.hashsalt":"fmcw-projection"})
fig,axs=plt.subplots(1,3,figsize=(11.5,4.2))
fig.subplots_adjust(left=.071,right=.975,top=.77,bottom=.13,wspace=.31)
for j,(ax,field,title) in enumerate(zip(axs,["projected_energy_fraction","velocity_rms_mps","z_rms_mps"],
            ["Projected energy (%)","Equivalent 3D RMS (m/s)","Equivalent local z RMS (m/s)"],strict=True)):
    y=np.arange(len(ids))
    ax.set_yticks(y,[s[-5:] for s in ids])
    ax.set_ylim(3.48,-.48)
    ax.axhline(1.5,color="#dce5ec",lw=.9)
    ax.grid(axis="x",color="#e2e8ec")
    for offset,k,col,marker in zip([-.18,0,.18],["real","permuted","conditional"],
                    ["#142d43","#c65f22","#008676"],["D","s","o"],strict=True):
        values=[]
        for i,seq in enumerate(ids):
            v=np.array([float(r[field]) for r in rows if r["sequence"]==seq and r["variant"]==k])
            if j==0:
                v*=100
            if len(v)>1:
                ax.plot([min(v),max(v)],[i+offset]*2,color=col,lw=2)
            values.append(np.mean(v))
        ax.scatter(values,y+offset,color=col,marker=marker,s=40,linewidth=0,zorder=4)
    ax.set_title(title,size=10.8,loc="left",fontweight="bold",pad=12)
    ax.set_xlim(0,27 if j==0 else .52)
fig.legend(axs[0].collections,["Observed","Permuted within scan","Conditional resampling"],
           loc="upper center",ncol=3,frameon=False,bbox_to_anchor=(.52,.995))
fig.savefig(folder/"projection.svg",metadata={"Date":None})
if "FIGURE_CHECK" in os.environ:
    fig.savefig(Path(os.environ["FIGURE_CHECK"])/"projection.png",dpi=100)
