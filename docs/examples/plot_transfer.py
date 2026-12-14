"""Build the figure from public window summaries. Optional --png writes a local proof."""
import argparse
import json
from pathlib import Path

import matplotlib as mpl
mpl.use("Agg")
import matplotlib.pyplot as plt

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("directory", type=Path)
parser.add_argument("--png", type=Path)
args=parser.parse_args()
rows=json.loads((args.directory/"transfer.json").read_text(encoding="utf8"))["drives"]
mpl.rcParams.update({
                    "font.family":"DejaVu Sans","font.size":10,"svg.fonttype":"none",
                    "svg.hashsalt":"fmcw-sim-transfer-v1","axes.spines.top":False,
                    "axes.spines.right":False,"axes.spines.left":False,"axes.spines.bottom":False,
                    "axes.axisbelow":True,"xtick.major.size":0,"ytick.major.size":0,
                    "text.color":"#1e3445","xtick.color":"#456177","ytick.color":"#456177"})
fig, (ax, gap) = plt.subplots(1,2,figsize=(11.8,5),gridspec_kw={"width_ratios":[1.16,1]})
fig.subplots_adjust(left=.085,right=.975,top=.73,bottom=.18,wspace=.32)
fig.text(.032,.925,"Does a change in the solver transfer to recorded Doppler?",weight="bold",size=15)
fig.text(.032,.86,"Effect = Huber RMSE minus OLS RMSE in m/s. Negative values favor Huber. Each row covers 300 scans.",size=10.8)
for panel in (ax,gap):
    panel.set_ylim(len(rows)-.45,-.6)
    panel.set_yticks(range(len(rows)),[r["sequence"][-5:] for r in rows])
    panel.grid(axis="y",color="#e3e9ee")
ax.set_title("Mean effect on velocity error (m/s)",loc="left",weight="bold",pad=13,size=11)
ax.set_xticks([])
ax.set_xlim(0,1)
for j,(label,k,color) in enumerate([("Recorded","real","#18314a"),("Fixed Gaussian","fixed","#84531e"),
                                    ("Conditional","conditional","#007962")]):
    x=.14+.33*j
    ax.text(x,-.39,label,ha="center",size=10,weight="bold",color=color)
    for i,r in enumerate(rows):
        ax.text(x,i,f'{r[k]["delta"]:+.5f}',color=color,ha="center",va="center",
                family="DejaVu Sans Mono",weight="bold",size=11,bbox=dict(fc="white",ec="none",pad=2))
gap.set_title("Conditional effect minus recorded effect (m/s)",loc="left",weight="bold",pad=13,size=11)
gap.set_xlim(-.35,8.55)
gap.axvline(0,color="#7a8c9b",lw=1,ls="--")
gap.set_xticks([0,2,4,6,8])
gap.grid(axis="x",color="#e3e9ee")
for i,r in enumerate(rows):
    arm = r["conditional"]
    lo,hi = arm["transfer_gap_interval"]
    gap.plot([lo,hi],[i,i],lw=2,color="#007962")
    gap.scatter([arm["transfer_gap"]],[i],s=48,color="#007962",zorder=4)
fig.text(.032,.052,"Bars show paired 95% resampling intervals within each window. The synthetic channels reuse the recorded ray geometry.",size=10,color="#436074")
dest=args.directory/"transfer.svg"
fig.savefig(dest,metadata={"Date":None})
dest.write_bytes(("\n".join(line.rstrip() for line in dest.read_text(encoding="utf8").splitlines())+"\n").encode())
if args.png:
    fig.savefig(args.png,dpi=110)
