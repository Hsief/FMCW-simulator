"""Render two independent simulator experiments. Inputs are included verbatim."""
from pathlib import Path
import os, json, base64, zlib, hashlib, csv
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.font_manager import FontProperties
from matplotlib.patches import Rectangle
import numpy as np
root = Path(__file__).resolve().parent
out = root/'figure-assets'
out.mkdir(exist_ok=True)
def read(name, sha):
    data = (root/'inputs'/name).read_bytes()
    assert hashlib.sha256(data).hexdigest() == sha
    return json.loads(data)
street = read('street-ideal.json','81cd17eeca167848b619b27b6e79285d357ccfaae98d6e9ad78acc8f9193bbb5')
audit = read('audit-urban.json','61b0a725592522a2557941b2f2e7d78e9131b950da93a5908dbec80d8dd0c32b')
def decode(key):
    arm = street['report']['arms'][key]
    assert arm['success'] and arm['alignment']=='first body pose'
    assert arm['plot_columns']=='t,distance,x,y,z,est_x,est_y,est_z,error'
    a = np.frombuffer(zlib.decompress(base64.b64decode(street['series'][key])),dtype='<f4').reshape(-1,9)
    assert np.isfinite(a).all() and np.all(np.diff(a[:,0])>0)
    np.testing.assert_allclose(np.linalg.norm(a[:,2:5]-a[:,5:8],axis=1),a[:,8],atol=7e-5,rtol=0)
    np.testing.assert_allclose(a[-1,8], arm['endpoint_error_m'], atol=1e-6)
    return a
on, off = decode('true'), decode('false')
arms = street['report']['arms']
assert arms['true']['wire']==arms['false']['wire'] and np.array_equal(on[:,:5],off[:,:5])
assert len(on)==121 and all(arms[k]['poses']==1193 for k in ['true','false'])
assert audit['preset']=='urbanTraffic' and audit['seed']==917
objects = audit['visible']
frames = audit['frames']
assert [f['frameIndex'] for f in frames]==list(range(12))
assert [o['id'] for o in objects]==['ut_car_26','ut_car_45','ut_ped_20','ut_ped_60']
hits = np.array([o['hits'] for o in objects],dtype=int)
assert hits.shape==(4,12) and (hits>=0).all()
for j,f in enumerate(frames):
    for kind in ('vehicle','pedestrian'):
        assert sum(o['hits'][j] for o in objects if o['kind']==kind)==f[kind]
    assert f['returns']==f['static']+f['vehicle']+f['pedestrian']
for k,n in audit['totals'].items():
    assert n==sum(f[k] for f in frames)
for name,header,rows in [
    ('street-errors.csv',['time_s','doppler_on_m','doppler_off_m'],zip(on[:,0],on[:,8],off[:,8])),
    ('urban-hits.csv',['object_id']+[f'frame_{i}' for i in range(12)],[[o['id']]+o['hits'] for o in objects])]:
    with (out/name).open('w',newline='') as fp:
        w=csv.writer(fp);w.writerow(header);w.writerows(rows)
fnt=os.environ.get('CJK_FONT','/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc')
ink='#102332'; blue='#006B91'; rust='#B54A1D'
plt.rcParams.update({'font.family':'DejaVu Sans','font.size':9,'axes.unicode_minus':False,
                     'text.color':ink,'axes.labelcolor':ink,'xtick.color':ink,'ytick.color':ink})
for zh in (False,True):
    plt.rcParams['pdf.fonttype']=3 if zh else 42
    lang='CN' if zh else 'EN'
    def L(c,e): return c if zh else e
    def F(size): return FontProperties(fname=fnt,size=size) if zh else FontProperties(family='DejaVu Sans',size=size)
    fig=plt.figure(figsize=(7.48,2.36))
    a=fig.add_axes([.086,.230,.342,.59])
    b=fig.add_axes([.568,.230,.425,.59])
    fig.text(.229,.920,L('(a) 街道序列：FMCW-LIO 位置误差','(a) Street: FMCW-LIO replay'),fontproperties=F(10.5),ha='center',va='center')
    fig.text(.743,.920,L('(b) 都市交通走廊：实例参考回波数','(b) Urban corridor: reference hits per instance'),fontproperties=F(10.0),ha='center',va='center')
    a.spines[['right','top']].set_visible(False)
    a.spines[['left','bottom']].set_color(ink)
    a.grid(axis='y',color='#D1DCE2',lw=.6)
    a.set_axisbelow(True)
    a.plot(on[:,0],on[:,8],color=blue,lw=1.55,label=L('启用多普勒','Doppler on'))
    a.plot(off[:,0],off[:,8],color=rust,lw=1.5,ls=(0,(4,2)),label=L('关闭多普勒','Doppler off'))
    a.set_xlim(0,120);a.set_ylim(0,1.1)
    a.set_xticks([0,30,60,90,120]);a.set_yticks([0,.25,.5,.75,1],['0','0.25','0.50','0.75','1.00'])
    a.tick_params(labelsize=8.4,pad=2,length=2.2)
    a.set_ylabel(L('位置误差 (m)','Position error (m)'),fontproperties=F(9),labelpad=3)
    a.set_xlabel(L('时间 (s)','Time (s)'),fontproperties=F(9),labelpad=3)
    a.legend(loc='upper left',frameon=True,facecolor='white',edgecolor='none',framealpha=1,borderaxespad=.22,prop=F(8.6),handlelength=2.0,handletextpad=.5,labelspacing=.3)
    b.set_xlim(0,12);b.set_ylim(4,0)
    b.spines[:].set_visible(False)
    b.set_xticks(np.arange(12)+.5,[str(i) for i in range(12)])
    b.set_yticks(np.arange(4)+.5,[L('车辆 26','Car 26'),L('车辆 45','Car 45'),L('行人 20','Ped. 20'),L('行人 60','Ped. 60')],fontproperties=F(8.7))
    b.tick_params(axis='x',length=0,pad=4.2,labelsize=8.4)
    b.tick_params(axis='y',length=0,pad=4)
    b.set_xlabel(L('扫描帧序号','Scan index'),fontproperties=F(9),labelpad=3)
    for (i,j),v in np.ndenumerate(hits):
        # Equal count -> equal fill. All values are printed, including zero.
        col='#FFFFFF' if v==0 else '#D9EFF3' if v<5 else '#A6D6E0' if v<20 else '#478FAC' if v<50 else '#146785' if v<100 else '#083F60'
        b.add_patch(Rectangle((j+.018,i+.015),.964,.97,facecolor=col,edgecolor=('#C0CCD2' if not v else 'white'),lw=.6))
        b.text(j+.5,i+.5,str(v),ha='center',va='center',fontsize=8.0,color='white' if v>=50 else '#071927')
    fig.savefig(out/f'Fig6-{lang}.pdf',metadata={'Title':'FMCW-Sim: independent street odometry and urban instance-reference cases','CreationDate':None,'ModDate':None})
    fig.savefig(out/f'Fig6-{lang}.png',dpi=450)
    plt.close(fig)
