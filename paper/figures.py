"""Render the three article figures from the public tables and IQ implementation."""
import csv
from pathlib import Path
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.lines import Line2D
import numpy as np

BASE=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(BASE))
from validation import chirps
out=BASE/"paper"
ink,green,orange,grey,blue="#152840","#007D72","#C05522","#8493a0","#205693"
plt.rcParams.update({"font.size":9,"font.family":"DejaVu Sans","text.color":ink,
    "axes.labelcolor":ink,"axes.titlecolor":ink,"axes.titlesize":10,"axes.titleweight":"bold",
    "axes.spines.top":False,"axes.spines.right":False,"axes.edgecolor":"#9daebb",
    "xtick.color":ink,"ytick.color":ink,"xtick.major.size":2.5,"ytick.major.size":2.5,
    "legend.frameon":False,"pdf.fonttype":42,"axes.axisbelow":True,
    "grid.linewidth":.55,"grid.color":"#dee5ea"})


def save(fig,name):
    fig.savefig(out/(name+".pdf"),bbox_inches="tight",pad_inches=.06,metadata={"CreationDate":None})
    fig.savefig(out/(name+".png"),bbox_inches="tight",pad_inches=.06,dpi=300)
    plt.close(fig)


def read(name):
    with (BASE/"docs/p0"/(name+".csv")).open(encoding="utf8",newline="") as f:
        return list(csv.DictReader(f))


def legend(fig,names,colors,markers):
    icons=[Line2D([],[],color=c,marker=m,linestyle="none",label=s,markersize=5.5)
           for s,c,m in zip(names,colors,markers,strict=True)]
    fig.legend(handles=icons,ncol=3,loc="upper center",bbox_to_anchor=(.53,-.09),fontsize=9)


fig,(a,b)=plt.subplots(1,2,figsize=(7.35,2.5),gridspec_kw={"wspace":.35})
a.set_title("(a)   Visibility along one ray",loc="left",pad=9)
a.grid()
a.set(xlim=(-1,28),ylim=(-3,10),xlabel="Forward (m)",ylabel="Left (m)",xticks=[0,5,10,15,20,25])
a.plot([0,14.55],[0,4.24375],color=green,lw=2)
a.plot([14.55,24.822857],[4.24375,7.24],"--",color=grey,lw=1.5)
a.plot([0],[0],">",color=ink,ms=7)
a.text(0,-1.95,"LiDAR",fontsize=8)
a.plot([14.55],[4.24375],"o",color=orange,ms=7)
a.plot([24.822857],[7.24],"s",color=blue,ms=6)
a.text(14.5,3.3,"Vehicle\n15.16 m",color=orange,va="top")
a.text(23.5,7.75,"Façade   25.86 m",color=blue,ha="right")
a.annotate("",(10.7,4.25),(13.8,4.25),arrowprops={"arrowstyle":"->","color":orange})
a.text(7.4,5.05,"−4 m/s",color=orange,fontsize=8.4)
a.annotate("",(4.8,0),(.6,0),arrowprops={"arrowstyle":"->","color":ink})
a.text(5.3,-1.1,"+5 m/s",fontsize=8.4)
b.set_title("(b)   Vehicle echo at 1,550 nm",loc="left",pad=9)
ramp=chirps.Ramp()
iq=chirps.synthesize(ramp,15.15625,-8.64,migration=True)
r,v,up,down=chirps.decode(ramp,iq)
assert up<0 and down<0 and abs(r-15.15625)<.001 and abs(v+8.64)<.0001
for y,c,label,peak in zip(iq,[green,orange],["Up","Down"],[up,down],strict=True):
    n=4*len(y)
    s=np.abs(np.fft.fftshift(np.fft.fft(y*np.hanning(len(y)),n=n)))
    x=np.fft.fftshift(np.fft.fftfreq(n,1/ramp.rate_hz))/1e6
    b.plot(x,20*np.log10(np.maximum(1e-6,s/s.max())),color=c,lw=1.35)
    b.text(peak/1e6,5,f"{label}\n{peak/1e6:.2f}",fontsize=8.7,ha="center",color=c)
b.set(xlim=(-18,-4),ylim=(-65,26),xticks=[-18,-15,-12,-9,-6],yticks=[-60,-40,-20,0],
      ylabel="Relative magnitude (dB)",xlabel="Signed beat frequency (MHz)")
b.grid()
save(fig,"optical")

fig,axes=plt.subplots(1,2,figsize=(7.35,2.27),sharey=True,gridspec_kw={"wspace":.14})
ys=np.arange(3)[::-1]
for j,(a,t) in enumerate(zip(axes,["original","matched"],strict=True)):
    records={r["source"]:r for r in read("dependence") if r["study"]==t}
    a.set_title(["(a)   Original blocks, 70% start","(b)   Matched blocks, 5% start"][j],loc="left",pad=9)
    a.set(yticks=ys,yticklabels=["Near","Far","Next scan"],ylim=(-.51,2.51),xlim=(0,1.01),
          xticks=[0,.25,.5,.75,1],xlabel="Conditional exceedance probability")
    a.grid(axis="x")
    sources=["real","block","spatial_shuffle"] if j==0 else ["real","matched4","matched4_spatial"]
    for i,(name,c) in enumerate(zip(sources,[ink,green,orange],strict=True)):
        values=[float(records[name][k]) for k in ("near","far","lag")]
        a.barh(ys+(1-i)*.23,values,height=.18,color=c)
    if j==0:
        a.legend(["Recorded","Resampled","Within-scan shuffle"],loc="center right",fontsize=7.6)
save(fig,"groups")

fig,(a,b)=plt.subplots(1,2,figsize=(7.35,3.03),sharey=True,gridspec_kw={"wspace":.12})
a.set_title("(a)   Effect of robust weighting",loc="left",pad=9)
b.set_title("(b)   Change in absolute gap",loc="left",pad=9)
ws=read("matched")
a.set(xlim=(-10,.45),xticks=[-10,-8,-6,-4,-2,0],yticks=range(7),
      yticklabels=[w["drive"].replace("-",":") for w in ws],ylim=(6.57,-.57),
      xlabel="Huber − OLS velocity RMSE (m/s)")
b.set(xlim=(-10,3),xticks=[-9,-6,-3,0,3],xlabel="Matched − original (m/s)")
for ax in (a,b):
    ax.grid(axis="x")
    ax.axvline(0,color=grey,lw=.9)
    ax.axhspan(4.5,6.57,color="#edf3f8",zorder=-2)
for i,w in enumerate(ws):
    a.plot([float(w[k]) for k in ("block","matched4")],[i,i],color="#bac6d2",lw=1.4)
    for k,c,m in zip(["real","block","matched4"],[ink,orange,green],"o^s",strict=True):
        a.plot(float(w[k]),i,m,color=c,ms=5.6,markeredgewidth=.5,markeredgecolor="white")
    b.plot([float(w["lo"]),float(w["hi"])],[i,i],color=green,lw=1.55)
    b.plot(float(w["change"]),i,"D",color=green,ms=4.7)
legend(fig,["Recorded","Original blocks","Speed-matched blocks"],[ink,orange,green],"o^s")
save(fig,"transfer")
