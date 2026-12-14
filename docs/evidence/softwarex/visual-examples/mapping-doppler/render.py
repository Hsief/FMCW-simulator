from pathlib import Path
import json,numpy as np,os,subprocess
from PIL import Image
import matplotlib
matplotlib.use('Agg')
from matplotlib import pyplot as plt
from matplotlib.colors import LinearSegmentedColormap,Normalize
from matplotlib.font_manager import FontProperties,fontManager
base=Path(__file__).resolve().parent
fonts=Path(os.getenv('TNR_DIR','.'))
fontManager.addfont(fonts/'times.ttf')
fontManager.addfont(fonts/'timesbd.ttf')
fontManager.addfont(fonts/'NotoSerifCJKSC-Regular.otf')
fontManager.addfont(fonts/'NotoSerifCJKSC-Bold.otf')
font=FontProperties(family=['Times New Roman','Noto Serif CJK SC'],weight='bold')
plt.rcParams['pdf.fonttype']=42
s=json.loads((base/'trajectory.json').read_text())
traj=np.array([[d['pose']['position'][k] for k in 'xyz'] for d in s['path']])
cm=LinearSegmentedColormap.from_list('signed_doppler',['#2284dc','#dce6ee','#ed5b3f'])
limit=12
norm=Normalize(-limit,limit,clip=True)
def project(points):
 x,y,z=(points-traj[45]).T
 a=np.deg2rad(21);b=np.deg2rad(42)
 return x*np.cos(a)-y*np.sin(a),(x*np.sin(a)+y*np.cos(a))*np.sin(b)+z*np.cos(b)
def view(ax,pts,velocity,one):
 ax.set_facecolor('#081521')
 for sp in ax.spines.values():sp.set_visible(False)
 ax.set_xticks([]);ax.set_yticks([])
 u,v=project(pts)
 ax.scatter(u,v,s=1.65 if one else .28,c=velocity,norm=norm,cmap=cm,alpha=.98 if one else .90,linewidths=0,rasterized=True)
 if not one:
  x,y=project(traj)
  ax.plot(x,y,lw=2.6,c='#101925');ax.plot(x,y,lw=1.6,c='white')
  ax.scatter([x[0],x[-1]],[y[0],y[-1]],color='white',edgecolor='#101925',linewidth=.6,s=18)
 ax.set(xlim=(-63,63) if one else (-86,86),ylim=(-38,38) if one else (-52,52))
 ax.set_aspect('equal')
for l in ['CN','EN']:
 fig=plt.figure(figsize=(7.4,2.93),dpi=360)
 for i,name in enumerate(['single','map']):
  x=.004+.503*i
  a=fig.add_axes([x,.13,.49,.75])
  pts=np.fromfile(base/(name+'.bin'),'<f4').reshape(-1,3)
  dop=np.fromfile(base/(name+'-doppler.bin'),'<f4')
  assert len(dop)==len(pts) and np.isfinite(dop).all()
  view(a,pts,dop,i==0)
  labels=['(a) 单帧点云','(b) 估计轨迹与累积点云'] if l=='CN' else ['(a) Single scan','(b) Estimated trajectory and accumulated scans']
  fig.text(x,.947,labels[i],fontproperties=font,fontsize=11,va='center')
 cax=fig.add_axes([.45,.069,.425,.029])
 cbar=fig.colorbar(plt.cm.ScalarMappable(norm=norm,cmap=cm),cax=cax,orientation='horizontal',ticks=[-limit,0,limit],extend='both')
 reg=FontProperties(family=['Times New Roman','Noto Serif CJK SC'],size=10)
 cbar.ax.set_xticklabels(['−12','0','+12'],fontproperties=reg)
 cbar.ax.tick_params(length=2,pad=1)
 cbar.outline.set_linewidth(.45)
 fig.text(.114,.074,'径向速度（m/s）' if l=='CN' else 'Radial velocity (m/s)',fontproperties=reg,va='center')
 fig.savefig(base/('FigMap-'+l+'.pdf'),dpi=360)
 fig.savefig(base/('FigMap-'+l+'.png'),dpi=420)
 plt.close(fig)
 if l=='CN':
  path=base/'FigMap-CN.pdf';subprocess.run(['pdftocairo','-pdf',str(path),str(base/'FigMap-CN-fixed.pdf')],check=True,stderr=subprocess.DEVNULL)
  (base/'FigMap-CN-fixed.pdf').replace(path)
 else:
  src=Image.open(base/'FigMap-EN.png').convert('RGB')
  src.thumbnail((1500,600),Image.Resampling.LANCZOS)
  src.save(base/'preview.jpg',quality=89,optimize=True)
cloud=np.fromfile(base/'sparse.bin','<f4').reshape(-1,3)
velocity=np.fromfile(base/'sparse-doppler.bin','<f4')
assert len(cloud)==len(velocity)
cloud=np.column_stack((cloud,velocity)).astype('<f4',copy=False)
with (base/'map-preview.ply').open('wb') as f:
 f.write(f'ply\nformat binary_little_endian 1.0\nelement vertex {len(cloud)}\nproperty float x\nproperty float y\nproperty float z\nproperty float doppler_mps\nend_header\n'.encode());f.write(cloud.tobytes())
