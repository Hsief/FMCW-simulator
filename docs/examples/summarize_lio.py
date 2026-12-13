"""Audit and summarize the fixed study. Pass docs/official or a new directory containing paired.json."""
import csv
import json
import os
from pathlib import Path
import statistics as stats
import sys

import matplotlib as mpl
mpl.use("Agg")
import matplotlib.pyplot as plt

folder = Path(sys.argv[1])
data = json.loads((folder/"paired.json").read_text())["trials"]
scenes = ("street","tunnel")
seeds = ("ideal","17","43","113","271","997")
metrics = ("ate_rmse_m","rpe_rmse_m","rpe_rmse_deg","orientation_rmse_deg","velocity_rmse_mps","endpoint_error_per_path")
if sorted((row["scene"],row["seed"]) for row in data) != sorted((s,k) for s in scenes for k in seeds):
    raise ValueError("missing, duplicate or unexpected trial")
if len({row["messages_sha256"] for row in data}) != 12:
    raise ValueError("unexpected identical observation bundles")
if len({row[arm]["trajectory_sha256"] for row in data for arm in ("on","off")}) != 1:
    raise ValueError("trajectory mismatch")
for row in data:
    for arm in ("on","off"):
        r = row[arm]
        if (r["poses"],r["rpe_pairs"]) != (193,183) or (r["start"],r["end"]) != (0.69944444,19.89944444):
            raise ValueError("unexpected coverage")
summary = []
for scene in scenes:
    block = [x for x in data if x["scene"]==scene and x["seed"]!="ideal"]
    for m in metrics:
        on,off = [[x[arm][m] for x in block] for arm in ("on","off")]
        d = [a-b for a,b in zip(on,off,strict=True)]
        summary.append(dict(scene=scene,metric=m,off_mean=stats.mean(off),on_mean=stats.mean(on),
                            paired_delta=stats.mean(d),paired_sample_sd=stats.stdev(d),
                            lower_with_doppler=sum(x<0 for x in d),pairs=len(d)))
with (folder/"level1.csv").open("w",newline="",encoding="utf8") as f:
    writer=csv.DictWriter(f,fieldnames=summary[0],lineterminator="\n")
    writer.writeheader()
    writer.writerows(summary)

mpl.rcParams.update({"font.family":"DejaVu Sans","font.size":10,"axes.spines.top":False,
                     "axes.spines.right":False,"axes.spines.left":False,"axes.spines.bottom":False,
                     "axes.axisbelow":True,"text.color":"#152d40","xtick.color":"#44596c",
                     "ytick.color":"#44596c","xtick.major.size":0,"ytick.major.size":0,
                     "svg.fonttype":"none","svg.hashsalt":"fmcw-paired"})
fig,axs=plt.subplots(2,3,figsize=(11.2,6.3))
fig.subplots_adjust(left=.117,right=.975,top=.826,bottom=.087,hspace=.49,wspace=.305)
for i,scene in enumerate(scenes):
    for j,(field,title) in enumerate(zip(metrics[:3],["3D ATE (m)","1 s translation RPE (m)","1 s rotation RPE (deg)"],strict=True)):
        ax = axs[i,j]
        if not i:
            ax.set_title(title,loc="left",size=11,pad=13,fontweight="bold")
        for pos,seed in enumerate(seeds):
            row = next(x for x in data if x["scene"]==scene and x["seed"]==seed)
            x0,x1 = row["off"][field], row["on"][field]
            ax.plot([x0,x1],[pos,pos],color="#aebdc8",lw=1.7)
            ax.scatter(x0,pos,facecolor="white",edgecolor="#b34e17",s=50,lw=1.6,zorder=3,marker="s")
            ax.scatter(x1,pos,color="#007c74",s=31,lw=0,zorder=4)
        ax.set_ylim(5.5,-.5)
        ax.axhline(.5,color="#d5dfe6",lw=.8)
        ax.set_yticks(range(6),["Ideal",*seeds[1:]])
        if j==0:
            ax.set_ylabel(scene.title(),labelpad=12,fontsize=11,weight="bold")
        ax.grid(axis="x",color="#e6edf1")
        ax.locator_params(axis="x",nbins=5)
        ax.margins(x=.09)
fig.legend(axs[0,0].collections[:2],["Doppler off","Doppler on"],loc="upper center",ncol=2,frameon=False)
fig.savefig(folder/"paired.svg",metadata={"Date":None})
if "FIGURE_CHECK" in os.environ:
    fig.savefig(Path(os.environ["FIGURE_CHECK"])/"paired.png",dpi=100)
