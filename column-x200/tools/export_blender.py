"""Export X200 mesh groups in Z-up coordinates using Blender 5.3.1."""
import bpy, numpy as np, json, gzip, struct, collections
from pathlib import Path
out=Path(__file__).resolve().parents[1]/'web/assets/hall.bin'
scene=bpy.context.scene
dg=bpy.context.evaluated_depsgraph_get()
parts=collections.defaultdict(list);colors={}
target=-.177
def group(o):
 co=o.users_collection[0].name
 x,y,z=o.location
 n=o.name.split('.')[0]
 if co.startswith('08'):
  if n=='端盖内腔切削体':return
  return 'section'
 if co.startswith('05'):
  if n=='行车大梁' or (5.74<z<6.3 and abs(x)<.1):return 'bridge'
  if abs(x+4.86)<.01 and z>5.4:return 'car'
  if z<5.45 and not (4.8<z<5.4):return 'hook'
  if z<5.45:return
 if co.startswith('M01-2') and abs(y)<.012 and (abs(x+.354)<.025 or abs(x)<.025):return 'jointL' if x<-.15 else 'jointR'
 if co.startswith('M01-2') and abs(x-target)<.02:return 'tap'
 if co.startswith('M01-5'):
  if abs(x+3.85)<.005 and abs(y-.306)<.005 and o.dimensions.z>1:return 'feed'
  if abs(x-3.58)<.005 and abs(y-1.104)<.005 and o.dimensions.z>1:return 'clean'
 if co.startswith('04') and z>5.6:return 'roof'
 return 'fixed'
units=[o for o in scene.objects if o.instance_collection]
assert len(units)==16
proto=next(o for o in units if o.name.startswith('M01-04'))
def extract(obj,mat,g):
 if not g:return
 ev=obj.evaluated_get(dg)
 me=ev.to_mesh()
 if me is None:return
 if not len(me.polygons) or not me.materials:
  ev.to_mesh_clear();return
 def get(src,k,d,ty):
  a=np.empty(len(src)*d,ty);src.foreach_get(k,a);return a.reshape(-1,d)
 v=get(me.vertices,'co',3,'f')@mat[:3,:3].T+mat[:3,3]
 if g=='section':v-=np.array([-3.25,-5.012,1.38])
 me.calc_loop_triangles()
 vs=v[get(me.loop_triangles,'vertices',3,'i').ravel()]
 ns=get(me.corner_normals,'vector',3,'f')[get(me.loop_triangles,'loops',3,'i').ravel()]@mat[:3,:3].T
 ix=np.repeat(get(me.loop_triangles,'material_index',1,'i').ravel(),3) if len(me.materials)>1 else None
 for i,m in enumerate(me.materials):
  key=m.name
  if key not in colors:
   p=m.node_tree.nodes.get('Principled BSDF').inputs
   colors[key]=[round(c,5) for c in [*m.diffuse_color[:3],p['Metallic'].default_value,p['Roughness'].default_value,p['Emission Strength'].default_value]]
  if ix is None:parts[g,key].append(np.column_stack((vs,ns)))
  elif (ix==i).any():parts[g,key].append(np.column_stack((vs[ix==i],ns[ix==i])))
 ev.to_mesh_clear()
for o in [*scene.objects,*proto.instance_collection.objects]:
 if o.type=='CURVE':o.data.bevel_resolution=2
 for mod in o.modifiers:
  if mod.type=='BEVEL':
   mod.segments=1
   if mod.width<.002 and not o.users_collection[0].name.startswith("08"):mod.show_viewport=False
bpy.context.view_layer.update()
for o in scene.objects:
 if o.type not in ('MESH','CURVE','FONT'):continue
 if o.name.split('.')[0] in ('螺栓','螺帽','表盘分度') and o.location.y>2.1:continue
 extract(o,np.array(o.matrix_world),group(o))
for obj in dg.object_instances:
 if obj.is_instance and obj.parent and obj.parent.original==proto and obj.object.type in ('MESH','CURVE','FONT'):
  o=obj.object.original
  grp='brace' if o.name.split('.')[0] in ('抱箍座','壳体支撑箍','紧固件') or (abs(o.location.z-.807)<.001 or abs(o.location.z-1.842)<.001) else 'unit'
  mat=np.array(obj.matrix_world);mat[:3,3]-=np.array(proto.location)
  extract(o,mat,grp)
data=bytearray();groups=[]
for (g,k),a in parts.items():
 a=np.vstack(a);scale=20000 if g=='section' else 2000
 coords=np.rint(a[:,:3]*scale)
 if np.max(np.abs(coords))>32767 or not np.isfinite(coords).all():raise ValueError(g)
 data+=coords.astype('<i2').tobytes()
 data+=np.rint(a[:,3:]*126).astype('i1').tobytes()
 if len(data)%2:data+=b'\0'
 groups.append([g,k,len(a),scale])
head=json.dumps([colors,groups],ensure_ascii=False).encode()
names={x[0] for x in groups}
for g in sorted(names):
 arr=np.vstack([v for (n,k),lst in parts.items() if n==g for v in lst])
 print(g,len(arr)//3,np.round(arr[:,:3].min(axis=0),3),np.round(arr[:,:3].max(axis=0),3))
assert names.issuperset('unit brace fixed bridge hook car jointL jointR tap feed clean section'.split()),names
out.parent.mkdir(exist_ok=True,parents=True)
out.write_bytes(gzip.compress(struct.pack('<I',len(head))+head+data,compresslevel=7,mtime=0))
print(len(data),out.stat().st_size)
