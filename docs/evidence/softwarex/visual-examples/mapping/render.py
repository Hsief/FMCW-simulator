from pathlib import Path
import json,numpy as np,os
import matplotlib
matplotlib.use('Agg')
from matplotlib import pyplot as plt
from matplotlib.colors import LinearSegmentedColormap,Normalize
from matplotlib.font_manager import FontProperties,fontManager
base=Path(__file__).resolve().parent
fonts=Path(os.getenv('TNR_DIR','.'))
fontManager.addfont(fonts/'timesbd.ttf')
fontManager.addfont(fonts/'NotoSerifCJKSC-Bold.otf')
font=FontProperties(family=['Times New Roman','Noto Serif CJK SC'],weight='bold')
plt.rcParams['pdf.fonttype']=42
s=json.loads((base/'trajectory.json').read_text())
traj=np.array([[d['pose']['position'][k] for k in 'xyz'] for d in s['path']])
cm=LinearSegmentedColormap.from_list('elevation',['#486997','#2987b7','#13bebe','#88dd9a','#f6cb5e','#ff7252'])
def project(points):
 x,y,z=(points-traj[45]).T
 a=np.deg2rad(21);b=np.deg2rad(42)
 return x*np.cos(a)-y*np.sin(a),(x*np.sin(a)+y*np.cos(a))*np.sin(b)+z*np.cos(b)
def view(ax,pts,one):
 ax.set_facecolor('#081521')
 for sp in ax.spines.values():sp.set_visible(False)
 ax.set_xticks([]);ax.set_yticks([])
 u,v=project(pts)
 ax.scatter(u,v,s=1.45 if one else .27,c=pts[:,2],norm=Normalize(-.6,9),cmap=cm,alpha=.98 if one else .89,linewidths=0,rasterized=True)
 if not one:
  x,y=project(traj)
  ax.plot(x,y,lw=2.6,c='#101925');ax.plot(x,y,lw=1.6,c='white')
  ax.scatter([x[0],x[-1]],[y[0],y[-1]],color='white',edgecolor='#101925',linewidth=.6,s=18)
 ax.set(xlim=(-63,63) if one else (-86,86),ylim=(-38,38) if one else (-52,52))
 ax.set_aspect('equal')
for l in ['CN','EN']:
 fig=plt.figure(figsize=(7.4,2.57),dpi=360)
 for i,name in enumerate(['single','map']):
  x=.004+.503*i
  a=fig.add_axes([x,.016,.49,.85])
  pts=np.fromfile(base/(name+'.bin'),'<f4').reshape(-1,3)
  view(a,pts,i==0)
  labels=['(a) 单帧点云','(b) 估计轨迹与累积点云'] if l=='CN' else ['(a) Single scan','(b) Estimated trajectory and accumulated scans']
  fig.text(x,.947,labels[i],fontproperties=font,fontsize=11,va='center')
 fig.savefig(base/('FigMap-'+l+'.pdf'),dpi=420)
 fig.savefig(base/('FigMap-'+l+'.png'),dpi=420)
 plt.close(fig)
cloud=np.fromfile(base/'sparse.bin','<f4').reshape(-1,3)
with (base/'map-preview.ply').open('wb') as f:
 f.write(f'ply\nformat binary_little_endian 1.0\nelement vertex {len(cloud)}\nproperty float x\nproperty float y\nproperty float z\nend_header\n'.encode());f.write(cloud.tobytes())
