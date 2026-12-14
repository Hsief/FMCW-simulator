from pathlib import Path
import gzip,json
import os
root=Path(__file__).resolve().parent
os.environ['MPLCONFIGDIR']=str(root/'mplconfig')
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.font_manager import FontProperties,findfont
from matplotlib.lines import Line2D
from matplotlib.colors import TwoSlopeNorm, LinearSegmentedColormap
from PIL import Image
import numpy as np
p=root/'urban-frame.json'
if p.exists(): data=json.loads(p.read_text())
else:
 with gzip.open(root/'urban-frame.json.gz','rt') as f:data=json.load(f)
x=np.array([t['x'] for t in data['scan']]);y=np.array([t['y'] for t in data['scan']])
doppler=np.array([np.nan if t.get('doppler') is None else t['doppler'] for t in data['scan']]);assert np.isfinite(doppler).all()
k=np.array([t['kind'] for t in data['scan']])
assert (k=='vehicle').sum()==data['row']['vehicle'] and (k=='pedestrian').sum()==data['row']['pedestrian']
assert data['preset']=='urbanTraffic' and data['row']['frameIndex']==0
screen=root/'final/urban-traffic.png'
if not screen.exists():screen=root/'urban-traffic.png'
im=Image.open(screen).convert('RGB')
assert im.size==(1600,940)
# Keep the original screenshot beside this script; only remove interface margins in the figure.
scene=im.crop((0,47,1600,500))
cn=FontProperties(fname='/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc')
legc=FontProperties(fname=cn.get_file(),size=8.2)
lege=FontProperties(family='DejaVu Sans',size=8.2)
matplotlib.rcParams.update({'font.family':'DejaVu Sans','font.size':9,'axes.unicode_minus':False})
for ch in (False,True):
 matplotlib.rcParams['pdf.fonttype']=3 if ch else 42
 z=lambda a,b:a if ch else b
 kw={'fontproperties':cn} if ch else {}
 fig=plt.figure(figsize=(7.45,4.7))
 gs=fig.add_gridspec(2,2,height_ratios=[1.08,1],hspace=.36,wspace=.38,left=.10,right=.945,bottom=.21,top=.91)
 top=fig.add_subplot(gs[0,:]);a=fig.add_subplot(gs[1,0]);b=fig.add_subplot(gs[1,1])
 top.imshow(scene);top.axis('off')
 top.set_title(z('(a) 都市交通走廊：浏览器实录','(a) Urban traffic corridor: browser capture'),fontweight='bold',fontsize=11,**kw)
 clip=np.abs(doppler)<=6
 im0=a.scatter(x,y,c=doppler, s=4,cmap=LinearSegmentedColormap.from_list('velocity',['#075090','#9da9b2','#a32337']),norm=TwoSlopeNorm(vmin=-6,vcenter=0,vmax=6),linewidths=0,alpha=.83,rasterized=True)
 a.set_title(z('(b) 测量点：有符号径向速度','(b) Measured points: signed Doppler'),fontsize=10,**kw)
 b.scatter(x[k=='static'],y[k=='static'],c='#929fa7',s=2.2,lw=0,alpha=.58,rasterized=True)
 b.scatter(x[k=='vehicle'],y[k=='vehicle'],s=22,c='#c04a27',marker='s',lw=.42,edgecolors='white',label=z('车辆','Vehicle'))
 b.scatter(x[k=='pedestrian'],y[k=='pedestrian'],s=25,c='#0a68a0',marker='^',lw=.42,edgecolors='white',label=z('行人','Pedestrian'))
 b.set_title(z('(c) 同一帧：物体归属参考','(c) Same frame: object reference'),fontsize=10,**kw)
 for ax in (a,b):
  ax.set_xlim(-35,60);ax.set_ylim(-28,28);ax.set_xticks([-30,0,30,60]);ax.set_yticks([-20,0,20]);ax.grid(alpha=.16,lw=.45)
  ax.set_xlabel(z('前向坐标（m）','Forward (m)'),**kw)
  ax.set_ylabel(z('左向坐标（m）','Left (m)'),**kw)
  ax.tick_params(labelsize=8)
 h0=Line2D([0],[0],marker='o',color='none',markerfacecolor='#929fa7',markeredgecolor='none',markersize=4,label=z('静态','Static'))
 h1,v1=b.get_legend_handles_labels()
 b.legend(handles=[h0,*h1],loc='upper right',frameon=True,framealpha=.95,facecolor='white',edgecolor='none',prop=legc if ch else lege)
 bb=a.get_position()
 cax=fig.add_axes([bb.x0+.03,.082,bb.width-.06,.015])
 cb=fig.colorbar(im0,cax=cax,orientation='horizontal',ticks=[-6,0,6],extend='both')
 cb.set_label(z('径向速度（m/s）','Radial velocity (m/s)'),fontsize=8,**kw)
 cb.ax.tick_params(labelsize=8,pad=1)
 fig.savefig(root/f"Fig5-{'CN' if ch else 'EN'}.pdf",metadata={'Title':'FMCW-Sim urban scene and linked scan evidence'})
 fig.savefig(root/f"Fig5-{'CN' if ch else 'EN'}.png",dpi=205)
 plt.close(fig)
