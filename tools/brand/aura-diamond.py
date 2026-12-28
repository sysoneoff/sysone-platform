"""Blender 4.x: reproducible faceted extrusion of the official SysOne emblem."""
import bpy, math, json, sys, pathlib, bmesh, array
from mathutils import Vector
root=pathlib.Path(__file__).resolve().parents[2]
brand=root/'public/project-one/assets/brand'
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
# The original source path remains unchanged; no approximation via AI.
bpy.ops.import_curve.svg(filepath=str(brand/'aura-emblem.svg'))
curves=[o for o in bpy.context.scene.objects if o.type=='CURVE']
for o in curves:
    bpy.context.view_layer.objects.active=o
    o.select_set(True)
    o.data.resolution_u=10
    o.data.fill_mode='BOTH'
    o.data.extrude=.0022
    o.data.bevel_depth=.0016
    o.data.bevel_resolution=1
    o.select_set(False)
bpy.context.view_layer.update()
# SVG import uses metres at 90ppi. Normalize using world-space bounds.
points=[o.matrix_world@Vector(c) for o in curves for c in o.bound_box]
mn=Vector(tuple(min(v[i] for v in points) for i in range(3)))
mx=Vector(tuple(max(v[i] for v in points) for i in range(3)))
center=(mn+mx)/2; scale=2.8/max(mx.x-mn.x,mx.y-mn.y)
# Calibrate depth in source units for physically apparent sides.
for o in curves:
    o.data.extrude=.075/scale
    o.data.bevel_depth=.046/scale
    o.data.bevel_resolution=1
    o.data.resolution_u=12
bpy.context.view_layer.update()
# Use world coordinates to join and triangulate preserving material grouping.
verts=[]; norms=[]; colors=[]
dg=bpy.context.evaluated_depsgraph_get()
scene=bpy.context.scene
for i,o in enumerate(curves):
    eva=o.evaluated_get(dg); mesh=eva.to_mesh(); mesh.calc_loop_triangles(); print(o.name,o.data.materials[0].diffuse_color[:],len(mesh.loop_triangles))
    # Official blue circular component is the second path.
    blue=bool(o.data.materials and o.data.materials[0].diffuse_color[2]>o.data.materials[0].diffuse_color[0]+.1)
    for tri in mesh.loop_triangles:
        n=tuple((eva.matrix_world.to_3x3()@tri.normal).normalized())
        for vi in tri.vertices:
            p=(eva.matrix_world@mesh.vertices[vi].co-center)*scale
            verts.extend(round(float(v),5) for v in p)
            norms.extend(round(float(v),4) for v in n)
        colors.append(1 if blue else 0)
    eva.to_mesh_clear()
buf=array.array('f')
for i in range(len(verts)//3):
    buf.extend(verts[3*i:3*i+3]+norms[3*i:3*i+3]+[float(colors[i//3])])
if sys.byteorder!='little': buf.byteswap()
(brand/'aura-diamond.mesh.bin').write_bytes(buf.tobytes())
# Reproduce sculptural transparent render; sky gradient and large colored softboxes.
for o in curves: bpy.data.objects.remove(o,do_unlink=True)
for material_id in (0,1):
    vv=[]; ff=[]
    for i,m in enumerate(colors):
        if m!=material_id:continue
        idx=len(vv);vv.extend([verts[i*9+j:i*9+j+3] for j in (0,3,6)]);ff.append((idx,idx+1,idx+2))
    mesh=bpy.data.meshes.new('AURA crystal faces');mesh.from_pydata(vv,[],ff);mesh.update()
    o=bpy.data.objects.new('AURA crystal',mesh);scene.collection.objects.link(o)
    mat=bpy.data.materials.new('Blue crystal' if material_id else 'Diamond')
    mat.diffuse_color=(.012,.12,.62,1) if material_id else (.75,.89,1,1)
    mat.use_nodes=True
    bs=mat.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=mat.diffuse_color
    bs.inputs['Metallic'].default_value=.20
    bs.inputs['Roughness'].default_value=.11
    bs.inputs['Transmission Weight'].default_value=.72
    bs.inputs['Coat Weight'].default_value=.72
    bs.inputs['IOR'].default_value=1.72
    o.data.materials.append(mat)
def aim(o,at=(0,0,0)):
    o.rotation_euler=(Vector(at)-o.location).to_track_quat('-Z','Y').to_euler()
def light(name,location,color,power,size):
    d=bpy.data.lights.new(name,'AREA');d.energy=power;d.color=color;d.shape='DISK';d.size=size
    o=bpy.data.objects.new(name,d);scene.collection.objects.link(o);o.location=location;aim(o)
light('Cold key',(-2,3,4),(.54,.79,1),850,3)
light('Violet edge',(3,1,1),(.48,.25,1),900,2)
light('Blue rim',(1,-3,3),(.03,.39,1),1000,2)
light('White glint',(-3,-1,2),(1,.94,.86),450,1)
scene.world.color=(.045,.065,.13)
cam=bpy.data.cameras.new('Camera');co=bpy.data.objects.new('Camera',cam);scene.collection.objects.link(co);co.location=(0,0,6);co.rotation_euler=(0,0,0);cam.type='ORTHO';cam.ortho_scale=3.55;scene.camera=co
scene.render.engine='CYCLES';scene.cycles.samples=64;scene.cycles.use_denoising=False
scene.render.resolution_x=800;scene.render.resolution_y=800;scene.render.resolution_percentage=100;scene.render.film_transparent=True
scene.render.image_settings.file_format='PNG';scene.render.filepath=str(brand/'aura-diamond.png')
bpy.ops.render.render(write_still=True)
# Native 3D asset for future use; export GLB only if requested, geometry source already included.
print('AURA mesh triangles',len(verts)//9)
