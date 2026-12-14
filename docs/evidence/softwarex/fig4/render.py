"""Regenerate both panels from the bundled v1.0.0 native CSVs (no network)."""
import csv
import math
import os
from pathlib import Path
import matplotlib as mpl
mpl.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.font_manager import FontProperties

HERE = Path(__file__).resolve().parent
mpl.rcParams.update({'pdf.fonttype': 42, 'axes.unicode_minus': True,
                     'pdf.compression': 9, 'font.size': 9})
def rows(scene, file):
    with (HERE/'data'/scene/(file+'.csv')).open(encoding='utf-8') as f:
        return list(csv.DictReader(f))
def beam(scene, file, ray='1'):
    x, = (r for r in rows(scene, file) if r['frame']=='0' and r['ray_id']==ray)
    return x
s, d = (beam(scene,'truth') for scene in ['street','dynamic'])
ego, = rows('dynamic','poses')
car, = (r for r in rows('dynamic','actors') if r['object_id']==d['object_id'])
assert s['is_dynamic']=='0' and d['is_dynamic']=='1'
assert s['t_emit']==d['t_emit']==ego['t']==car['t']=='0'
assert s['object_id']=='188' and d['object_id']=='1000000'
for scene,row in [('street',s),('dynamic',d)]:
    obs=beam(scene,'obs')
    for k in ['range','doppler']:
        assert abs(float(obs[k])-float(row[k])) < 1e-6
    for k,u in zip('xyz',(.96,.28,0)):
        assert math.isclose(float(row[k]),u*float(row['range']),abs_tol=1e-10)
    rate=sum((float(row['v'+k])-float(ego['v'+k]))*u for k,u in zip('xyz',(.96,.28,0)))
    assert math.isclose(rate,float(row['doppler']),abs_tol=1e-10)
for ray in ['2','3']:
    assert beam('street','truth',ray)==beam('dynamic','truth',ray)
rs,rd = float(s['range']),float(d['range'])
assert math.isclose(rs,7.24/.28) and math.isclose(rd,(float(car['x'])-1.45)/.96)
cjk=os.getenv('CJK_FONT','/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc')
for lang in ['EN','CN']:
    zh=lang=='CN'
    fig=plt.figure(figsize=(3.46,1.83),facecolor='white')
    ax=fig.add_axes([.058,.216,.901,.761])
    ax.set(xlim=(-.5,27.2),ylim=(0,2.26))
    ax.set_xticks(range(0,26,5))
    ax.set_yticks([])
    for edge in ['left','right','top']: ax.spines[edge].set_visible(False)
    ax.tick_params(axis='x',labelsize=8.5,length=3,pad=2)
    ax.set_xlabel('沿光束的距离 (m)' if zh else 'Range along the beam (m)',
                  fontproperties=FontProperties(fname=cjk,size=9.6) if zh else FontProperties(size=9),labelpad=3)
    for x in range(0,26,5):
        ax.plot([x,x],[0,.21],lw=.5,color='#909baa',zorder=-2)
    ink='#101820'
    for y,row,title,col,marker in [
        (1.68,s,'静态建筑立面' if zh else 'Static façade','#005e8a','s'),
        (.42,d,'迎面驶来的车辆' if zh else 'Oncoming vehicle','#b34412','D')]:
        r=float(row['range'])
        ax.plot([0,r],[y,y],lw=2.25,color=col,solid_capstyle='butt',zorder=3)
        ax.plot(0,y,'o',ms=4,mec=ink,mfc='white',mew=1.2,zorder=4)
        ax.plot(r,y,marker,ms=5.6,mec=col,mfc=col,zorder=4)
        ax.text(0,y+.149,title,ha='left',va='bottom',color=ink,
                fontproperties=FontProperties(fname=cjk,size=10) if zh else FontProperties(weight='bold',size=8.8))
        value=f"{r:.3f} m   {float(row['doppler']):.2f} m/s".replace('-','−')
        ax.text(26.9,y+.149,value,ha='right',va='bottom',color=col,fontsize=8.55,weight='bold',
                bbox=dict(facecolor='white',edgecolor='none',pad=1.6))
    for r,y in [(rs,1.68),(rd,.42)]:
        ax.plot([r,r],[y,1.05],lw=.85,ls=(0,(2,2)),color=ink,zorder=1)
    ax.annotate('',xy=(rs,1.05),xytext=(rd,1.05),
        arrowprops=dict(arrowstyle='<->',color=ink,lw=.85,shrinkA=0,shrinkB=0,mutation_scale=8))
    ax.text((rs+rd)/2,1.148,f'{rs-rd:.3f} m',color=ink,ha='center',va='bottom',fontsize=8.5)
    for ext in ['pdf','png']:
        fig.savefig(HERE/f'Fig4-{lang}.{ext}',dpi=600)
    plt.close(fig)

