"""Render archived benchmark evidence from public tables and the IQ implementation."""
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
import argparse
import hashlib
import json
from matplotlib.patches import Rectangle
parser=argparse.ArgumentParser()
parser.add_argument("--out",type=Path,default=BASE/"outputs"/"evidence-figures")
parser.add_argument("--preview",action="store_true",help="Draw only figures independent of long runs")
args=parser.parse_args()
out=args.out
out.mkdir(exist_ok=True,parents=True)
evidence=BASE/"docs/paper"
ink,green,orange,grey,blue="#152840","#007D72","#C05522","#8493a0","#205693"
plt.rcParams.update({"font.size":9,"font.family":"STIXGeneral","mathtext.fontset":"stix","text.color":ink,
    "axes.labelcolor":ink,"axes.titlecolor":ink,"axes.titlesize":10,"axes.titleweight":"bold",
    "axes.spines.top":False,"axes.spines.right":False,"axes.edgecolor":"#9daebb",
    "xtick.color":ink,"ytick.color":ink,"xtick.major.size":2.5,"ytick.major.size":2.5,
    "legend.frameon":False,"pdf.fonttype":42,"axes.axisbelow":True,
    "grid.linewidth":.55,"grid.color":"#dee5ea"})


def save(fig,name):
    fig.savefig(out/(name+".pdf"),bbox_inches="tight",pad_inches=.06,metadata={"CreationDate":None})
    fig.savefig(out/(name+".png"),bbox_inches="tight",pad_inches=.06,dpi=400)
    plt.close(fig)


def read(name):
    with (BASE/"docs/p0"/(name+".csv")).open(encoding="utf8",newline="") as f:
        return list(csv.DictReader(f))



def read_file(rel):
    with (evidence/rel).open(encoding='utf8',newline='') as f:
        return list(csv.DictReader(f))


def title(a,s):
    a.set_title(s,loc='left',pad=7,fontsize=10)


# Figure 1. The arrows are interfaces. There is no web-to-native execution edge.
fig,a=plt.subplots(figsize=(7.5,3.0))
a.axis('off')
a.set_xlim(0,100)
a.set_ylim(0,48)
def block(x,y,w,line,desc,c=ink):
    a.add_patch(Rectangle((x,y),w,10,fc='white',ec=c,lw=1))
    a.text(x+w/2,y+6.9,line,color=c,weight='bold',ha='center',va='center',fontsize=9.1)
    a.text(x+w/2,y+2.9,desc,ha='center',va='center',fontsize=8.5)
def arrow(x,y,u,v,style='-',c=ink):
    a.annotate('',xy=(u,v),xytext=(x,y),arrowprops=dict(arrowstyle='-|>',shrinkA=0,
        shrinkB=.4,color=c,linestyle=style,lw=.95))
block(0,36,29,'Browser  /  TypeScript','Scene, carrier, scan design',blue)
block(35,36,29,'Portable inputs','Mesh, poses, firing table',blue)
block(70,36,29,'Recorded-ray branch','Resample Doppler residuals',blue)
block(0,19,29,'Signal experiment','Selected hits → IQ → FFT',green)
block(35,19,29,'Native  /  C++17','Motion, BVH, surface speed',green)
block(70,19,29,'Observations','LiDAR, IMU, calibration',green)
block(0,2,29,'Independent verifier','Ray and clock reconstruction')
block(35,2,29,'Evaluation  /  Python','Pose, velocity and coverage')
block(70,2,29,'External estimator','Observation input only')
arrow(29,41,35,41,c=blue)
arrow(49.5,36,49.5,29,c=blue)
arrow(35,24,29,24,c=green)
arrow(64,24,70,24,c=green)
arrow(84.5,36,84.5,29,c=blue)
arrow(84.5,19,84.5,12)
arrow(70,7,64,7)
arrow(29,7,35,7)
arrow(49.5,19,49.5,12,'--',orange)
a.text(51,15.5,'Reference',color=orange,va='center',fontsize=8.2)
a.plot([39,39,14.5],[19,15.5,15.5],'--',color=orange,lw=.95)
arrow(14.5,15.5,14.5,12,'--',orange)
a.text(22,16.5,'Audit bundle',fontsize=8.2,color=orange)
save(fig,'architecture')

# The six unmodified JPEGs are genuine browser captures.
fig,axs=plt.subplots(3,2,figsize=(7.65,7.0),gridspec_kw={'wspace':.055,'hspace':.23})
plates=evidence/'plates'
meta=json.loads((plates/'manifest.json').read_text(encoding='utf8'))
for a,key,label in zip(axs.flat,['workbench-dense','uav','alpine','passage','doppler-dense','map-dense'],
        ['(a)   Urban research workspace','(b)   Aerial view from the UAV scene',
        '(c)   Alpine Pass','(d)   Long tunnel','(e)   Per-return Doppler','(f)   Top-down SLAM view'],strict=True):
    path=plates/(key+'.jpg')
    if hashlib.sha256(path.read_bytes()).hexdigest()!=meta['shots'][key]['hash']:
        raise ValueError('wrong capture '+key)
    a.imshow(plt.imread(path),interpolation='none')
    a.axis('off')
    title(a,label)
save(fig,'workbench')

fig,(a,b)=plt.subplots(1,2,figsize=(7.35,2.5),gridspec_kw={"wspace":.35})
a.set_title("(a)   Visibility along one ray",loc="left",pad=9)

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
    b.plot(x,20*np.log10(np.maximum(1e-6,s/s.max())),color=c,lw=1.35,ls="-" if label=="Up" else "--")
    b.text(peak/1e6,5,f"{label}\n{peak/1e6:.2f}",fontsize=8.7,ha="center",color=c)
b.set(xlim=(-18,-4),ylim=(-65,26),xticks=[-18,-15,-12,-9,-6],yticks=[-60,-40,-20,0],
      ylabel="Relative magnitude (dB)",xlabel="Signed beat frequency (MHz)")

save(fig,"optical")


fig,axs=plt.subplots(2,2,figsize=(7.6,4.9),gridspec_kw={'wspace':.41,'hspace':.64})
a,b,d,e=axs.flat
labels=['Recorded','Independent','Matched','Shuffled']
sources=['real','conditional','matched4','matched4_spatial']
colors=[ink,grey,green,orange]
windows=json.loads((BASE/'docs/p0/matched/results.json').read_text())['windows']
summary={r['source']:r for r in read('dependence') if r['study']=='matched'}
title(a,'(a)   Absolute residual quantiles')
for i,(src,c,m) in enumerate(zip(sources,colors,['o','^','s','x'],strict=True)):
    vals=[w[src]['metrics' if i==0 else 'means'] for w in windows]
    q=[np.median([v[k] for v in vals]) for k in ['p99_abs','p999_abs']]
    a.plot([0,1],q,marker=m,ms=5,lw=1.1,ls=['-','--','-.',':'][i],color=c,label=labels[i])
a.set(xticks=[0,1],xticklabels=['99%','99.9%'],xlim=(-.08,1.18),ylabel='Absolute residual (m/s)')
a.legend(fontsize=7.5,loc='upper left',ncol=1,handlelength=1.25,labelspacing=.25)
title(b,'(b)   Clustering above 0.5 m/s')
for i,(src,c) in enumerate(zip(['real','matched4','matched4_spatial'],[ink,green,orange],strict=True)):
    vals=[float(summary[src][k]) for k in ['near','far','lag']]
    b.bar(np.arange(3)+(i-1)*.24,vals,width=.214,color=c,edgecolor='white',lw=.35,
          hatch=['','///','xx'][i],label=['Recorded','Matched','Shuffled'][i])
b.set(xticks=range(3),xticklabels=['Near','Far','Next scan'],ylim=(0,1.05),ylabel='Conditional probability')
b.legend(fontsize=7.5,ncol=3,loc='upper center',columnspacing=.6,handlelength=1.3)
data=read('matched')
y=np.arange(len(data))[::-1]
title(d,'(c)   Huber minus OLS velocity RMSE')
title(e,'(d)   Change in absolute transfer gap')
for ax in (d,e):
    ax.set(yticks=y,yticklabels=[r['drive'] for r in data],ylim=(-.65,6.7))
    ax.axvline(0,c=grey,lw=.85)
for row,j in zip(data,y,strict=True):
    d.plot([float(row[k]) for k in ['block','real']],[j,j],c=grey,lw=.75)
    e.plot([float(row['lo']),float(row['hi'])],[j,j],c=green,lw=1.2)
    e.plot(float(row['change']),j,'D',ms=4,c=green)
for k,name,c,m in zip(['real','block','matched4'],['Recorded','Original','Matched'],[ink,orange,green],['o','^','s'],strict=True):
    d.scatter([float(r[k]) for r in data],y,c=c,marker=m,s=14,label=name,zorder=3)
d.set(xlabel='Velocity RMSE difference (m/s)',xlim=(-10,1))
d.legend(loc='lower center',bbox_to_anchor=(.5,-.58),ncol=3,fontsize=8.3,columnspacing=.45,handletextpad=.1)
e.set(xlabel='Matched minus original (m/s)')
save(fig,'residuals')

records=read_file('performance/summary.csv')
fig,axs=plt.subplots(2,2,figsize=(7.6,4.1),gridspec_kw={'wspace':.39,'hspace':.58})
for a,(col,den,cap,ylab) in zip(axs.flat,[
    ('queries_s',1e6,'(a)   Intersection only','Million rays/s'),
    ('emitted_s',1e6,'(b)   End-to-end generation','Million rays/s'),
    ('wall_s',1,'(c)   Wall time for 120 frames','Seconds'),
    ('peak_MiB',1,'(d)   Peak working set','MiB')],strict=True):
    title(a,cap)
    for j,(k,nt) in enumerate([(60,1),(60,4),(180,1),(180,4)]):
        values=[float(next(r for r in records if r['scene']==scene and
            int(r['threads'])==nt and int(r['columns'])==k)[col])/den for scene in ('street','tunnel','alpine_pass')]
        a.bar(np.arange(3)+(j-1.5)*.194,values,width=.178,color=[blue,blue,green,green][j],
              edgecolor='white',lw=.25,hatch=['','///','..','xx'][j],label=f'{16*k:,} rays, {nt} thread'+('s' if nt>1 else ''))
    a.set(xticks=range(3),xticklabels=['Street','Tunnel','Alpine Pass'],ylabel=ylab)
fig.legend(*axs[0,0].get_legend_handles_labels(),loc='upper center',bbox_to_anchor=(.52,-.003),ncol=4,fontsize=8.4,
    handlelength=1.5,columnspacing=1)
save(fig,'performance')
if args.preview:
    raise SystemExit(0)

import base64
import zlib

def case(scene,trial):
    bundle=json.loads((evidence/'long'/(scene+'-'+trial+'.json')).read_text('utf8'))
    series={k:np.frombuffer(zlib.decompress(base64.b64decode(v)),dtype='<f4').reshape(-1,9)
            for k,v in bundle['series'].items()}
    return series,bundle['report']['arms']


def legendline(a,ncol=2):
    a.legend(ncol=ncol,fontsize=7.8,loc='best',handlelength=1.6,columnspacing=1.1)


style={'false':('Doppler off',orange,'--'),'true':('Doppler on',green,'-'),'kiss':('KISS-ICP',blue,':')}
def draw_line(a,x,y,key):
    label,c,ls=style[key]
    a.plot(x,y,ls,color=c,label=label,lw=1.15)


fig,axs=plt.subplots(2,2,figsize=(7.6,5.3),gridspec_kw={'wspace':.41,'hspace':.65})
a,b,d,e=axs.flat
title(a,'(a)   Local geometric spectrum')
title(b,'(b)   Axial velocity sensitivity')
geo=read_file('geometry/summary.csv')
for j,(sc,lab,c,m) in enumerate([('street','Street',ink,'o'),('tunnel','Tunnel',green,'s')]):
    row=next(r for r in geo if r['scene']==sc and r['view']=='full')
    a.plot(np.arange(1,7),[float(row['lambda_g'+str(i)]) for i in range(1,7)],
           label=lab,color=c,marker=m,lw=1.2,ms=4,ls=['-','--'][j])
    vals=[float(next(r['d_x'] for r in geo if r['scene']==sc and r['view']==v))
          for v in ('full','forward60','side8')]
    b.bar(np.arange(3)+(j-.5)*.32,vals,.30,label=lab,color=c,ec='white',hatch=['','///'][j])
a.set(xticks=range(1,7),xlabel='Ascending mode index',ylabel='Median eigenvalue')
b.set(xticks=range(3),xticklabels=['Full','Forward','Lateral'],ylabel=r'Median $(H_d)_{xx}$',ylim=(0,1.15))
legendline(a,1)
legendline(b)
series,arms=case('alpine','17')
title(d,'(c)   Alpine Pass, noisy trial')
title(e,'(d)   Alpine position error')
r=series['true']
d.plot(r[:,2]-r[0,2],r[:,3]-r[0,3],color=ink,lw=2.2,label='Reference')
for key in ('true','false'):
    l=series[key]
    draw_line(d,l[:,5]-r[0,2],l[:,6]-r[0,3],key)
    draw_line(e,l[:,1],l[:,8],key)
d.set(xlabel='East displacement (m)',ylabel='North displacement (m)')
d.set_aspect('equal',adjustable='datalim')
e.set(xlabel='Distance along reference (m)',ylabel='Position error (m)')
legendline(e,1)
fig.legend(*d.get_legend_handles_labels(),loc='upper center',bbox_to_anchor=(.29,-.001),fontsize=8,ncol=3,
           columnspacing=.7,handlelength=1.2)
save(fig,'long')

# Full gallery. Scoring uses the native 10 Hz epoch grid, drawing uses every tenth pose.
for scene in ('street','tunnel','alpine'):
    for trial in ('ideal','17'):
        series,arms=case(scene,trial)
        fig=plt.figure(figsize=(10,8))
        grid=fig.add_gridspec(3,2,wspace=.33,hspace=.61)
        ax=fig.add_subplot(grid[0,0],projection='3d')
        xy=fig.add_subplot(grid[0,1])
        z=fig.add_subplot(grid[1,0])
        time=fig.add_subplot(grid[1,1])
        dist=fig.add_subplot(grid[2,0])
        stats=fig.add_subplot(grid[2,1])
        r=next(iter(series.values()))
        ax.plot(*r[:,2:5].T,color=ink,lw=2,label='Reference')
        xy.plot(r[:,2],r[:,3],color=ink,lw=2,label='Reference')
        z.plot(r[:,0],r[:,4],color=ink,lw=2,label='Reference')
        for k in style:
            if k not in series:
                continue
            l=series[k]
            lab,c,ls=style[k]
            ax.plot(*l[:,5:8].T,color=c,lw=1.1,label=lab,ls=ls)
            draw_line(xy,l[:,5],l[:,6],k)
            draw_line(z,l[:,0],l[:,7],k)
            draw_line(time,l[:,0],l[:,8],k)
            draw_line(dist,l[:,1],l[:,8],k)
        ax.set(xlabel='E (m)',ylabel='N (m)',zlabel='Up (m)')
        ax.tick_params(labelsize=7,pad=0)
        ax.set_box_aspect((1.55,1,.75),zoom=.9)
        xy.set(xlabel='Easting (m)',ylabel='Northing (m)')
        z.set(xlabel='Time (s)',ylabel='Height (m)')
        time.set(xlabel='Time (s)',ylabel='3D error (m)')
        dist.set(xlabel='Reference path length (m)',ylabel='3D error (m)')
        for y in [time,dist]:
            y.set_yscale('symlog',linthresh=.01)
        stats.axis('off')
        labels=['1 s (m)','10 s (m)','1 s (deg)','10 s (deg)']
        metrics=['rpe_rmse_m','rpe10_m','rpe_rmse_deg','rpe10_deg']
        cells=[[style[k][0]]+[f'{arms[k][m]:.4g}' if arms[k]['success'] else 'failed' for m in metrics] for k in style]
        tab=stats.table(cellText=cells,colLabels=['Method',*labels],cellLoc='center',loc='center')
        tab.auto_set_font_size(False)
        tab.set_fontsize(8.1)
        tab.scale(1.15,1.38)
        for cell in tab.get_celld().values():
            cell.set_linewidth(.45)
            cell.set_edgecolor(grey)
        for loc,cap in zip([ax,xy,z,time,dist,stats],['3D path','Plan view','Elevation','Error over time',
                             'Error along the route','Relative pose RMSE'],strict=True):
            title(loc,cap)
        fig.suptitle(scene.title()+'   /   '+('Ideal input' if trial=='ideal' else 'Noisy input, seed 17'),
                     fontsize=15,weight='bold',y=1.015)
        fig.legend(*xy.get_legend_handles_labels(),loc='upper center',bbox_to_anchor=(.51,.975),ncol=4)
        save(fig,scene+'-'+trial)


# Independent full circuit at a different angular resolution.
lap=np.loadtxt(evidence/'long/lap.csv',delimiter=',',skiprows=1)
m=json.loads((evidence/'long/lap.json').read_text(encoding='utf8'))
assert abs(lap[-1,-1]-m['endpoint_error_m'])<1e-5
fig=plt.figure(figsize=(10,8))
g=fig.add_gridspec(3,2,wspace=.34,hspace=.62)
ax=fig.add_subplot(g[0,0],projection='3d')
xy,z,t,d,stats=[fig.add_subplot(g[i//2,i%2]) for i in range(1,6)]
for i,c,lab,ls in [(2,ink,'Reference','-'),(5,blue,'KISS-ICP','--')]:
    x,y,h=lap[:,i:i+3].T
    ax.plot(x,y,h,color=c,label=lab,ls=ls,lw=1.2)
    xy.plot(x,y,color=c,label=lab,ls=ls,lw=1.2)
    z.plot(lap[:,0],h,color=c,label=lab,ls=ls,lw=1.2)
ax.set(xlabel='E (m)',ylabel='N (m)',zlabel='Up (m)')
ax.tick_params(labelsize=7,pad=0)
ax.set_box_aspect((1.55,1,.75),zoom=.9)
xy.set(xlabel='Easting (m)',ylabel='Northing (m)')
z.set(xlabel='Time (s)',ylabel='Height (m)')
t.plot(lap[:,0],lap[:,8],color=blue)
d.plot(lap[:,1],lap[:,8],color=blue)
t.set(xlabel='Time (s)',ylabel='3D error (m)')
d.set(xlabel='Reference path length (m)',ylabel='3D error (m)')
stats.axis('off')
cells=[[f"{m[k]:.4g}" for k in ['rpe_rmse_m','rpe10_m','rpe_rmse_deg','rpe10_deg']]]
table=stats.table(cellText=cells,colLabels=['1 s (m)','10 s (m)','1 s (deg)','10 s (deg)'],cellLoc='center',loc='center')
table.scale(1,1.5)
for loc,cap in zip([ax,xy,z,t,d,stats],['3D path','Plan view','Elevation','Error over time','Error along the route','Relative pose RMSE'],strict=True):
    title(loc,cap)
fig.suptitle('Full Alpine circuit   /   16 rings, 96 columns',fontsize=15,weight='bold',y=1.015)
fig.legend(*xy.get_legend_handles_labels(),loc='upper center',bbox_to_anchor=(.51,.975),ncol=2)
save(fig,'lap')
