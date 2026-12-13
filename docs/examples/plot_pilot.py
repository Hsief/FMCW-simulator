"""Plot aggregate data only. Usage: python docs/examples/plot_pilot.py docs/real"""
import csv
import os
from pathlib import Path
import sys
import matplotlib as mpl
mpl.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

folder=Path(sys.argv[1])
mpl.rcParams.update({"font.family":"DejaVu Sans","font.size":10,"axes.spines.top":False,
                     "axes.spines.right":False,"axes.spines.left":False,"axes.spines.bottom":False,
                     "axes.axisbelow":True, "axes.labelcolor":"#304355","text.color":"#152d40",
                     "xtick.color":"#44596c","ytick.color":"#44596c","xtick.major.size":0,
                     "ytick.major.size":0,"svg.fonttype":"none","svg.hashsalt":"fmcw-sim-pilot"})
def read(p):
    with p.open(encoding="utf8") as f:
        return list(csv.DictReader(f))

def save(fig,name):
    fig.savefig(folder/(name+".svg"),metadata={"Date":None})
    if "FIGURE_CHECK" in os.environ:
        fig.savefig(Path(os.environ["FIGURE_CHECK"])/(name+".png"),dpi=100)
    plt.close(fig)

scores=read(folder/"scores.csv")
cdf=read(folder/"cdf.csv")
ids=list(dict.fromkeys(r['sequence'] for r in scores))
palette=["#142d43","#a7afbb","#c65f22","#008676"]
models=["real","fixed","gaussian","conditional"]
fig,axs=plt.subplots(2,2,figsize=(10.8,6.7),sharex=True,sharey=True)
fig.subplots_adjust(left=.087,right=.975,top=.86,bottom=.115,hspace=.33,wspace=.11)
for i,(s,ax) in enumerate(zip(ids,axs.flat,strict=True)):
    rows=[r for r in cdf if r["sequence"]==s and abs(float(r["x"]))<=.45]
    x=np.array([float(r['x']) for r in rows])
    for k,col,style,label in zip(models,palette,['-','--','-.','-'],
              ['Observed','Fixed Gaussian','Fitted Gaussian','Conditional'],strict=True):
        ax.plot(x,[float(r[k]) for r in rows],style,color=col,lw=2,label=label)
    ax.axvline(0,color="#ccd5dd",lw=.8,zorder=0)
    ax.grid(axis="y",color="#e2e8ec")
    ax.set_xticks([-.4,-.2,0,.2,.4])
    ax.set_yticks([0,.25,.5,.75,1])
    ax.set_xlim(-.45,.45)
    ax.set_ylim(-.015,1.015)
    ax.set_title(s[-5:]+"   /   "+("Highway, different day" if i<2 else "Tunnel collection, same day"),
                 loc="left",size=11,fontweight="bold",pad=9)
    if i in (0,2):
        ax.set_ylabel("Cumulative probability")
    if i>=2:
        ax.set_xlabel("Signed residual (m/s)",labelpad=5)
fig.legend(*axs[0,0].get_legend_handles_labels(),loc="upper center",ncol=4,frameon=False,bbox_to_anchor=(.52,.985))
save(fig,"distributions")

fig,axs=plt.subplots(1,3,figsize=(11.6,4.3))
fig.subplots_adjust(left=.076,right=.987,top=.78,bottom=.13,wspace=.34)
for j,(ax,stat,title) in enumerate(zip(axs,["w1","over_05","adjacent_frame_means"],
            ["Wasserstein distance (m/s)","|Residual| > 0.5 m/s (%)","Frame-mean lag-1 correlation"],strict=True)):
    y=np.arange(len(ids))
    ax.set_yticks(y,[s[-5:] for s in ids])
    ax.set_ylim(3.48,-.48)
    ax.axhline(1.5,color="#dce5ec",lw=.9)
    ax.grid(axis="x",color="#e2e8ec")
    for k,col,marker in zip(models,palette,['D','s','^','o'],strict=True):
        if j==0 and k=="real":
            continue
        vals=[]
        for s in ids:
            v=[float(r[stat]) for r in scores if r["sequence"]==s and r["variant"]==k]
            vals.append(np.mean(v)*(100 if j==1 else 1))
        ax.scatter(vals,y+(models.index(k)-1.5)*.138,color=col,marker=marker,s=44,linewidth=0)
    ax.set_title(title,size=10.7,loc="left",fontweight="bold",pad=13)
    ax.set_xlim(*[(0,.095),(-.08,2.65),(-.08,1)][j])
fig.legend(axs[1].collections,["Observed","Fixed Gaussian","Fitted Gaussian","Conditional"],
           loc="upper center",ncol=4,frameon=False,bbox_to_anchor=(.52,.995))
save(fig,"diagnostics")
