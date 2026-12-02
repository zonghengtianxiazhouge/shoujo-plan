"""Restrained three-value diffuse shading for the native Eevee scene.

Geometry and metallic/glass responses remain physical. glTF exports a separate
standard Principled fallback; this lighting graph is intentionally Blender-only.
"""
import bpy

def apply():
    excluded=('glass','screen','emissive','silver','brass','metal','water','Star_',
              'City_','Roof_','Sill_','Lived_','Cloud_','Day_sky','Night_sky')
    for mat in list(bpy.data.materials):
        if not mat.use_nodes or not mat.name.startswith('SP2_') or mat.get('native_toon'):continue
        if any(key in mat.name for key in excluded):continue
        ns=mat.node_tree.nodes;ls=mat.node_tree.links
        p=ns.get('Principled BSDF');out=next((n for n in ns if n.type=='OUTPUT_MATERIAL'),None)
        if not p or not out:continue
        if 'display_' in mat.name:
            em=ns.new('ShaderNodeEmission');em.inputs['Color'].default_value=p.inputs['Base Color'].default_value
            em.inputs['Strength'].default_value=.85
            for link in list(out.inputs['Surface'].links):ls.remove(link)
            ls.new(em.outputs[0],out.inputs['Surface']);mat['native_toon']='Self-lit monitor UI; independent of the desk lamp.'
            continue
        if p.inputs['Emission Strength'].default_value>.01:continue
        color_source=p.inputs['Base Color'].links[0].from_socket if p.inputs['Base Color'].is_linked else None
        dif=ns.new('ShaderNodeBsdfDiffuse');dif.name='Broad diffuse light';dif.inputs['Color'].default_value=(1,1,1,1)
        dif.inputs['Roughness'].default_value=.8
        rgb=ns.new('ShaderNodeShaderToRGB');ls.new(dif.outputs[0],rgb.inputs[0])
        lum=ns.new('ShaderNodeRGBToBW');ls.new(rgb.outputs[0],lum.inputs[0])
        ramp=ns.new('ShaderNodeValToRGB');ramp.name='Three broad light values'
        cr=ramp.color_ramp;cr.interpolation='CONSTANT'
        cr.elements[0].position=.0;cr.elements[0].color=(.025,.025,.025,1)
        cr.elements[1].position=.52;cr.elements[1].color=(.90,.90,.90,1)
        cr.elements.new(.055).color=(.22,.22,.22,1)
        cr.elements.new(.20).color=(.51,.51,.51,1)
        ls.new(lum.outputs[0],ramp.inputs[0])
        div=ns.new('ShaderNodeMath');div.operation='MAXIMUM';div.inputs[1].default_value=.025;ls.new(lum.outputs[0],div.inputs[0])
        inv=ns.new('ShaderNodeMath');inv.operation='DIVIDE';inv.inputs[0].default_value=1;ls.new(div.outputs[0],inv.inputs[1])
        norm=ns.new('ShaderNodeVectorMath');norm.operation='SCALE';ls.new(rgb.outputs[0],norm.inputs[0]);ls.new(inv.outputs[0],norm.inputs[3])
        tone=ns.new('ShaderNodeVectorMath');tone.operation='MULTIPLY';ls.new(norm.outputs[0],tone.inputs[0]);ls.new(ramp.outputs[0],tone.inputs[1])
        blend=.65 if any(k in mat.name for k in ('fabric','linen','curtain','leaf')) else .40
        if any(k in mat.name for k in ('plaster','paint_','paper','ceramic','tile')):blend=.02
        mix=ns.new('ShaderNodeMixRGB');mix.blend_type='MIX';mix.inputs[0].default_value=blend
        ls.new(rgb.outputs[0],mix.inputs[1]);ls.new(tone.outputs[0],mix.inputs[2])
        ambient=ns.new('ShaderNodeVectorMath');ambient.operation='ADD';ambient.inputs[1].default_value=(.018,.027,.05);ls.new(mix.outputs[0],ambient.inputs[0])
        mul=ns.new('ShaderNodeMixRGB');mul.blend_type='MULTIPLY';mul.inputs[0].default_value=1
        ls.new(ambient.outputs[0],mul.inputs[1])
        if color_source:ls.new(color_source,mul.inputs[2])
        else:mul.inputs[2].default_value=p.inputs['Base Color'].default_value
        em=ns.new('ShaderNodeEmission');ls.new(mul.outputs[0],em.inputs['Color']);em.inputs['Strength'].default_value=1.18
        for link in list(out.inputs['Surface'].links):ls.remove(link)
        ls.new(em.outputs[0],out.inputs['Surface'])
        mat['native_toon']='Eevee diffuse-light quantisation; metal/glass/screen keep their own shader. Export uses a separate PBR fallback.'
        # Keep the original Principled node as an explicit export reference.
        p.label='glTF base material (native diffuse uses graph above)'

if __name__=='__main__':apply()
