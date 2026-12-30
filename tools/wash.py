"""Run in Blender 5.3 with the supplied SiC membrane hall as input."""
import bpy as b, math, os, json
from pathlib import Path
from mathutils import Vector
from math import pi, sin, cos
root=Path(__file__).resolve().parents[1]
b.ops.wm.open_mainfile(filepath=str(root/'blender/SiC_Membrane_Hall.blend'),use_scripts=False)
s=b.context.scene
s.use_nodes=False
s.render.use_compositing=False
s.render.use_sequencer=False
s.render.use_border=False
s.render.resolution_percentage=100
s.render.engine='CYCLES'
s.cycles.samples=8
s.cycles.max_bounces=4
s.cycles.use_denoising=True
s.cycles.use_adaptive_sampling=True
s.view_settings.view_transform='AgX'
s.view_settings.look='AgX - Medium High Contrast'
s.view_settings.exposure=0
s.render.film_transparent=True
s.render.image_settings.file_format='PNG'
s.render.image_settings.color_mode='RGBA'
w=b.data.worlds.new('日光'); w.use_nodes=True;s.world=w
w.node_tree.nodes.get('Background').inputs[0].default_value=(.69,.82,1,1)
w.node_tree.nodes.get('Background').inputs[1].default_value=.65
font=next(f for f in b.data.fonts if f.packed_file)
# Retain both original membrane banks and service gallery. The front wall is sectioned.
kill=[]
for o in list(s.objects):
 c=o.users_collection[0].name
 if c.startswith(('02A','A21')):
  o.hide_render=True;o.hide_viewport=True;continue
 if c.startswith(('08','09','07','04')) or (c.startswith('01') and (o.name.startswith(('地面','环氧','对拉孔')) or max(o.dimensions)>10 or o.location.y < -1.22 and abs(o.location.x)<2.3)):kill.append(o)
b.data.batch_remove(kill)
def group(name):
 global col
 col=b.data.collections.new(name);s.collection.children.link(col)
def obj(n,d,loc):
 o=b.data.objects.new(n,d);col.objects.link(o);o.location=loc;return o
group('10 · 补齐运行膜塔')
for x in (-.49,.49):
 o=obj('就位 · 48 m²',None,(x,-.48,-1.8));o.instance_type='COLLECTION';o.instance_collection=b.data.collections['构件库 · 八层膜塔']
def mat(n,h,m=0,r=.34,e=0):
 a=b.data.materials.new('CW '+n);a.use_nodes=True;bs=a.node_tree.nodes.get('Principled BSDF')
 rgba=tuple((int(h[i:i+2],16)/255)**2.2 for i in [0,2,4])+(1,)
 a.diffuse_color=rgba
 for k,v in [('Base Color',rgba),('Metallic',m),('Roughness',r),('Emission Color',rgba),('Emission Strength',e)]:bs.inputs[k].default_value=v
 return a
white=mat('瓷白','e4edf5',.22);blue=mat('深海','154379',.35);ocean=mat('车身蓝','127ace',.34,.24);teal=mat('回用水','00b9b8',.24);steel=mat('拉丝钢','aec1d0',.77,.26);slab=mat('混凝土','a4b3c5',0,.58);dark=mat('钢架','263950',.42);black=mat('橡胶','111c28',0,.55);glass=mat('前挡玻璃','173347',.48,.12);yellow=mat('警戒','ffae22');red=mat('工程车','ef5429',.26,.23);lamp=mat('灯带','d2faff',.1,.25,2);mist=mat('天窗','9ac7de',.15,.2,.42);sea=mat('储水','219cba',.08,.17);gold=mat('排泥','ac7742');lilac=mat('废液','8456bd')
cache={}
def part(n,p,d,m,k=0,r=0,rot=(0,0,0)):
 key=(d,m,k)
 if key not in cache:
  a=b.data.meshes.new(m.name)
  x,y,z=[v/2 for v in d]
  if k:
   vs=[(x*cos(2*pi*i/k),y*sin(2*pi*i/k),h) for h in [-z,z] for i in range(k)]
   fs=[list(reversed(range(k))),list(range(k,k*2))]+[(i,(i+1)%k,(i+1)%k+k,k+i) for i in range(k)]
  else:
   vs=[(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)]
   fs=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
  a.from_pydata(vs,[],fs);a.materials.append(m);a.update()
  if k:
   for f in list(a.polygons)[2:]:f.use_smooth=True
  cache[key]=a
 o=obj(n,cache[key],p);o.rotation_euler=rot
 if r:
  mod=o.modifiers.new('倒角','BEVEL');mod.width=r;mod.segments=3;mod.harden_normals=True
 return o
def box(n,p,d,m,r=0,rot=(0,0,0)):return part(n,p,d,m,0,r,rot)
def tube(n,a,bp,r,m,k=16):
 v=Vector(bp)-Vector(a)
 return part(n,(Vector(bp)+Vector(a))/2,(r*2,r*2,v.length),m,k,0,v.to_track_quat('Z','Y').to_euler())
def path(n,pts,r,m):
 for a,bp in zip(pts,pts[1:]):tube(n,a,bp,r,m)
 for x,y,z in pts[1:-1]:box('弯接',(x,y,z),(r*2.25,)*3,m,r*.78)
def label(st,p,h,m):
 a=b.data.curves.new('标记','FONT');a.font=font;a.body=st;a.align_x='CENTER';a.align_y='CENTER';a.size=h*1.7;a.extrude=.005;a.materials.append(m)
 o=obj(st,a,p);o.rotation_euler.x=pi/2
def disk(n,x,y,z,r,h,m):
 return part(n,(x,y,z),(r*2,r*2,h),m,48,.014)
group('11 · 双层检修平台')
box('地下基础',(0,2.6,-2.57),(14.8,9.7,.45),dark,.12)
box('地下地面',(0,2.6,-2.35),(14.55,9.5,.13),slab,.04)
box('后墙',(0,7.1,.32),(14.4,.22,5.45),white)
for i in [-1,1]:
 box('机房地坪',(4.86*i,2.58,-.12),(4.82,9.3,.24),slab,.025)
 for y in [-1.55,2.8,6.9]:
  box('立柱',(7*i,y,.45),(.24,.27,5.45),steel,.03)
  box('柱脚',(7*i,y,-1.9),(.45,.45,.85),dark,.03)
 for j in range(3):box('检修踏板',(i*2.83,1.86+j*1.62,0),(.8,1.6,.06),steel)
box('后平台',(0,6.25,-.12),(5,1.46,.24),slab)
box('层间钢梁',(0,-1.89,2.73),(14.6,.22,.43),dark,.03)
for y in [0,2,4,6]: box('主梁',(0,y,2.75),(14.2,.16,.4),steel)
for x in (-5.8,-3.9,0,3.9,5.8):box('顶灯',(x,.24,2.59),(1.6,.32,.05),lamp)
for i in [-1,1]:
 box('泵房基座',(4.8*i,1.8,-1.24),(4.65,6.91,2.13),slab,.04)
 for j in range(8):box('基础饰缝',((2.62+j*.6)*i,-1.666,-1.24),(.022,.015,2.08),steel)
 box('基础踢脚',(4.8*i,-1.69,-2.13),(4.63,.04,.26),dark)
group('12 · 斜板沉淀与溶气气浮')
for x,tag in [(-5.82,'01    斜板沉淀'),(-3.91,'02    气浮除油')]:
 box('反应槽',(x,-.08,.62),(1.78,2.56,1.24),blue,.06)
 box('不锈钢沿口',(x,-.08,1.23),(1.82,2.59,.11),steel,.02)
 box('液面',(x,-.08,1.29),(1.63,2.43,.03),gold if x<-5 else sea)
 for j in range(4):box('竖向加强筋',(x-.84+j*.56,-1.38,.56),(.055,.07,1.1),steel)
 box('铭板',(x,-1.43,.76),(1.62,.05,.42),white,.016);label(tag,(x,-1.47,.76),.225,blue)
 if x<-5:
  for j in range(10):box('斜板',(x,-1.05+j*.2,1.46),(1.54,.035,.47),steel,.008,(.56,0,0))
 else:
  for i in [-1,1]:tube('刮渣导轨',(x+.7*i,-1,1.46),(x+.7*i,1,1.46),.05,steel)
  box('刮板',(x,-.2,1.48),(1.62,.3,.17),teal,.02)
  disk('溶气罐',x,1.81,1,.41,2,steel)
box('叠螺脱水机底架',(-5.28,3.3,.43),(2.7,1.45,.85),blue,.05)
for j in range(34):tube('叠螺环片',(-6.45+j*.06,3.2,1+j*.02),(-6.41+j*.06,3.2,1.014+j*.02),.35,steel)
path('排泥管',[(-5.85,1,.35),(-5.85,2.1,.35),(-6.4,2.1,.35),(-6.4,2.1,1),(-6.4,3.2,1)],.065,gold)
group('13 · 紫外消毒、反洗和回用')
for x,y,r in [(5.64,.1,1.04),(5.64,3.42,1.04),(4.02,3.27,.53)]:
 disk('回用箱' if r>1 else '清洗废液独立收集',x,y,1.04,r,2.05,steel if r>1 else lilac)
 for z in [.08,.31,1.85,2.04]:disk('罐体包箍',x,y,z,r+.035,.055,blue)
 disk('检修口',x,y,2.14,.35,.12,dark)
 disk('罐顶盖',x,y,2.23,.4,.07,steel)
tube('紫外反应器',(3.92,-1.15,.26),(3.92,-1.15,1.78),.27,steel,36)
for z in [.26,.5,1.5,1.78]:disk('UV法兰',3.92,-1.15,z,.32,.08,blue)
box('UV铭板',(3.92,-1.43,1.0),(.51,.05,.31),blue);label('UV',(3.92,-1.47,1.0),.22,white)
box('水箱铭板',(5.64,-.98,1.41),(1.7,.06,.39),teal,.02);label('04    回用水箱',(5.64,-1.025,1.41),.23,white)
box('膜池标题',(0,-1.54,.17),(3.72,.1,.39),blue,.02);label('03    SiC   平板膜过滤',(0,-1.61,.18),.25,white)
for x in [3.94,5.25,6.4]:
 box('水泵基座',(x,.84,.1),(.64,1.2,.2),dark)
 tube('泵体',(x,.34,.42),(x,1.32,.42),.23,ocean)
 for j in range(9):tube('电机鳍片',(x,.79+j*.052,.42),(x,.81+j*.052,.42),.256,blue)
box('控制柜',(4.16,5.4,1.04),(1.53,.82,2.08),white,.035)
box('屏幕',(4.16,4.97,1.48),(.86,.07,.58),glass)
group('14 · 双工位冲洗车间')
z=3.18
box('车道基板',(0,2.68,z-.19),(14.72,9.63,.38),slab,.055)
box('导向色带',(0,-2.14,z-.16),(14.58,.035,.12),teal)
box('后墙',(0,7.31,5.72),(14.55,.19,5.15),white)
for i in range(18):
 box('采光窗',(-6.8+.8*i,7.18,6.34),(.74,.09,2.55),mist,.021)
for x in [-7,0,7]:
 for y in [-1.52,2.56,7]:
  box('门式钢柱',(x,y,5.73),(.24,.27,5.1),blue,.018)
  for k in range(6):box('防撞保护',(x,y,3.29+k*.17),(.32,.35,.17),yellow if k%2 else dark)
 box('屋架',(x,3.02,8.24),(.28,8.58,.24),steel,.033)
for side in [-1,1]:
 x=7.12*side
 box('侧墙',(x,3,4.1),(.13,8.2,1.86),white)
 for i in range(8):
  box('百叶',(x,3.04,5.12+i*.32),(.13,8.18,.19),steel,.02)
 box('屋面收边',(side*6.14,2.69,8.37),(2.1,9.55,.14),white,.04)
 for y in [-.95,2.4,5.9]:box('工业照明',(side*5.64,y,8.22),(.18,2.2,.12),lamp)
box('前梁',(0,-1.58,8.02),(14.63,.36,.75),blue,.045)
box('门楣灯带',(0,-1.79,7.74),(14.49,.04,.055),lamp)
label('SmarTer     /     洗车废水回用系统',(0,-1.78,8.08),.44,white)
for i in [-1,1]:
 x=i*3.52
 label('0'+('1' if i<0 else '2'),(x*1.7,-1.78,8.08),.55,white)
 for side in [-1,1]:
  u=x+side*1.67
  box('标线',(u,2.53,3.197),(.095,9.25,.026),yellow)
  box('集水沟',(u+side*.32,2.53,3.201),(.36,9.24,.032),dark)
  for j in range(68):box('排水篦子',(u+side*.32,-1.99+j*.135,3.227),(.34,.055,.03),steel)
  for y in [-.32,3.7]:
   box('喷淋架',(x+side*2.35,y,5.25),(.22,.32,4.1),ocean,.048)
   box('喷淋立管',(x+side*2.21,y,5.25),(.088,.17,3.98),steel)
   for j in range(6):tube('喷头',(x+side*2.19,y,3.6+j*.57),(x+side*2.03,y,3.6+j*.57),.057,yellow)
 for y in [-.32,3.7]:
  box('喷淋横梁',(x,y,7.29),(4.94,.34,.25),ocean,.04)
  box('灯条',(x,y-.18,7.26),(4.19,.041,.07),lamp)
 box('横向格栅',(x,-1.41,3.197),(3.86,.42,.024),dark)
 for j in range(49):box('横格栅条',(x-1.91+j*.08,-1.41,3.217),(.036,.4,.023),steel)

group('15 · 工程自卸车和厢式物流车')
for sign in [-1,1]:
 x=sign*3.52; paint=red if sign<0 else white
 def truck(n,y,z,w,d,h,m,r=.02,dx=0):box(n,(x+dx,y,z+3.18),(w,d,h),m,r)
 truck('底盘',2.62,.77,2.14,6.87,.45,dark,.06)
 truck('驾驶室',.19,1.76,2.41,2.14,2.31,paint,.145)
 truck('风挡',-.854,2.25,2.22,.15,.96,glass,.071)
 truck('遮阳板',-.94,2.76,2.37,.29,.09,dark)
 truck('车顶',.21,2.97,2.29,1.8,.22,paint,.1)
 truck('格栅',-.89,1.28,1.54,.11,.72,black,.054)
 for j in range(5):truck('格栅饰条',-.957,1.05+.123*j,1.48,.045,.022,steel)
 truck('保险杠',-.935,.72,2.49,.27,.35,dark,.065)
 truck('号牌',-1.082,.7,.58,.028,.18,yellow)
 truck('车标',-.982,1.4,.25,.025,.13,steel)
 for i in [-1,1]:
  truck('大灯',-.924,1.14,.38,.08,.2,lamp,.025,1*i)
  truck('转向灯',-.931,1.33,.36,.09,.088,yellow,.02,1*i)
  truck('侧窗',.03,2.24,.065,1.57,.89,glass,.027,i*1.198)
  truck('镜臂',-.62,2.5,.42,.06,.06,black,.01,i*1.31)
  truck('反光镜',-.61,2.25,.16,.32,.58,dark,.062,i*1.49)
  truck('踏板',.87,.59,.32,.73,.16,steel,.026,i*1.11)
  truck('油箱',2.09,.63,.54,1.34,.69,steel,.055,i*.96)
  for y in [.17,4.11,5.39]:
   for dr,r,h,m in [(.99,.534,.45,black),(1.213,.35,.064,steel),(1.247,.246,.04,dark),(1.27,.145,.045,steel)]:
    tube('车轮',(x+i*(dr-h/2),y,3.72),(x+i*(dr+h/2),y,3.72),r,m,40)
   for j in range(8):
    a=j*pi/4;tube('紧固件',(x+i*1.26,y+.19*cos(a),3.72+.19*sin(a)),(x+i*1.29,y+.19*cos(a),3.72+.19*sin(a)),.027,steel,8)
 if sign<0:
  truck('货斗底',3.83,1.26,2.51,4.91,.31,red)
  for i in [-1,1]:
   truck('自卸斗',3.83,2.15,.16,4.93,1.78,red,.035,1.16*i)
   for j in range(8):truck('加强筋',1.58+j*.64,2.15,.14,.1,1.84,red,.012,1.25*i)
   truck('斗壁',3.83+i*2.4,2.15,2.51,.15,1.78,red)
  truck('防护顶',1.26,3.27,2.56,1.62,.17,red)
 else:
  truck('物流厢体',3.95,2.37,2.48,5.07,2.56,white,.078)
  for i in [-1,1]:
   for j in range(15):truck('箱筋',1.57+j*.326,2.4,.038,.065,2.4,steel,.008,i*1.25)
   truck('蓝带',3.95,1.56,.05,5,.26,ocean,.01,i*1.27)
group('16 · 回用循环管道')
lines={
'feed':[[-5.49,-1.42,3.17],[-5.49,-1.42,2.28],[-6.47,-1.42,2.28],[-6.47,-.83,2.28],[-6.47,-.83,1.41]],
'separate':[[-5.08,-1.1,1.54],[-4.66,-1.1,1.54],[-4.66,-1.1,1.31]],
'inlet':[[-3.75,-1.39,.38],[-3.75,-1.66,.38],[-2.08,-1.66,.38],[-2.08,-1.16,.38],[-2.08,-1.16,-1.4]],
'air':[[-3.02,.72,1],[-2.72,.72,1],[-2.72,-1.75,1],[-2.72,-1.75,-1.94],[1.82,-1.75,-1.94]],
'product':[[1.53,-1.08,-.84],[1.53,-1.08,.75],[2.63,-1.08,.75],[2.63,-1.76,.75],[3.92,-1.76,.75],[3.92,-1.15,.75]],
'uv':[[3.92,-1.15,1.65],[3.92,-1.15,2.18],[5.36,-1.15,2.18],[5.36,-.57,2.18],[5.36,-.57,1.86]],
'spray':[[6.58,-.2,.44],[6.8,-.2,.44],[6.8,-.2,7.53],[-5.87,-.2,7.53],[-5.87,-.32,7.1]],
'backwash':[[5.55,-.92,.29],[5.55,-1.94,.29],[2.01,-1.94,.29],[2.01,-.86,.29],[2.01,-.86,-1.38]],
'drain':[[0,-1.5,-2.03],[-3.34,-1.5,-2.03],[-3.34,2.69,-2.03],[-3.34,2.69,.87],[-5,2.69,.87]],
'cip':[[2.15,.81,-1.47],[2.15,.81,.43],[2.15,3.29,.43],[4,3.29,.43]],
'vent':[[-.8,.88,.1],[-.8,.88,1.74],[-.44,.88,1.74]]}
for k,pts in lines.items():path(k,pts,.064,dict(air=steel,spray=teal,uv=teal,product=ocean,drain=gold,feed=gold,cip=lilac).get(k,blue))
for x in (-5.87,-1.17,1.17,5.87):path('喷淋分配管',[(x,-.32,7.28),(x,-.32,7.53),(x,3.7,7.53),(x,3.7,7.28)],.056,teal)
for x,y,h in [(-2.94,-1.66,.38),(-2.72,-1.75,.94),(3.31,-1.76,.75),(4.67,-1.94,.29),(6.8,-.2,1.67),(-1.18,-1.5,-2.03),(3.94,3.29,.43),(-.8,.88,1.41)]:
 disk('阀体',x,y,h,.14,.19,steel)
 disk('阀杆',x,y,h+.15,.035,.23,steel)
 box('电动头',(x,y,h+.28),(.26,.2,.18),yellow,.035)
group('17 · 机位和灯光')
def area(p,t,size,power,color):
 a=b.data.lights.new('柔光','AREA');a.energy=power;a.shape='DISK';a.size=size;a.color=color
 o=obj('柔光',a,p);o.rotation_euler=(Vector(t)-Vector(p)).to_track_quat('-Z','Y').to_euler()
area((-6,-6,14),(0,0,2),8,2350,(1,.89,.78))
area((7,-8,7),(0,0,3),7,1700,(.76,.87,1))
area((0,6,11),(0,0,3),7,2100,(.73,.9,1))
area((0,-5,1),(0,0,-.2),5,470,(.75,.9,1))
for x in (-4.5,.1,4.5):area((x,.24,2.47),(x,0,-1),2,113,(.68,.86,1))
views={'all':[(0,1.82,2.84),(7,-25,7.2),20,1600,1240],'bay':[(0,1.6,5.42),(-9,-23,7.4),18.6,1600,970],'plant':[(0,.35,.03),(3,-26,4.3),16.9,1600,790],'film':[(0,-.33,-.45),(-4,-16,5.9),7.7,1350,940]}
cams={}
for k,(p,delta,scale,width,height) in views.items():
 c=b.data.cameras.new(k);c.type='ORTHO';c.ortho_scale=scale
 o=obj(k,c,Vector(p)+Vector(delta));o.rotation_euler=(-Vector(delta)).to_track_quat('-Z','Y').to_euler();cams[k]=o
s.camera=cams['all'];s.render.resolution_x=1600;s.render.resolution_y=1240
for a in b.context.screen.areas:
 if a.type=='VIEW_3D':a.spaces.active.region_3d.view_perspective='CAMERA';a.spaces.active.overlay.show_overlays=False
group('18 · 喷淋与液位动画 · 240 帧')
s.frame_start=1;s.frame_end=240;s.render.fps=24
for x in [-3.52,3.52]:
 for side in [-1,1]:
  for j in range(6):
   for i in [-1,0,1]:
    h=3.6+j*.57
    jet=tube('冲洗水柱',(x+side*2.03,-.32,h),(x+side*1.14,-.32+i*.14,h-.32),.009, lamp,6)
    for frame,a in [(1,.001),(20,1),(70,.65),(110,1),(140,.001),(240,.001)]:
     jet.scale=(a,a,a);jet.keyframe_insert(data_path='scale',frame=frame)
surface=box('随动膜池液面',(0,0,-1.5),(4.39,2.54,.025),sea)
for frame,h in [(1,-1.72),(145,-.28),(240,-1.72)]:
 surface.location.z=h;surface.keyframe_insert(data_path='location',frame=frame)
s.frame_set(64)
s.render.filepath='//wash.png'
b.context.preferences.filepaths.save_version=0
b.ops.wm.save_as_mainfile(filepath=str(root/'blender/SmarTer_Wash.blend'),compress=True)
(root/'web/assets/geometry.json').write_text(json.dumps({'views':views,'lines':lines}))
col.hide_render=True
for k in os.getenv('SHOTS','all').split(','):
 if k not in views:continue
 factor=float(os.getenv('SIZE','1'));s.cycles.samples=int(os.getenv('SPP','8'))
 for c in b.data.collections:
  if c.name.startswith(('14','15')):c.hide_render=k in ('film','plant')
 s.camera=cams[k];s.render.resolution_x=int(views[k][3]*factor);s.render.resolution_y=int(views[k][4]*factor)
 s.render.filepath=str(root/('renders/'+k+'.png'))
 b.ops.render.render(write_still=True)
