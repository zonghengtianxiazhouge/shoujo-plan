"""UV atlas for Mio's new, moving skin, lids, irises, nails and mouth.
All colours are sRGB. The 8K source texture remains packed and unmodified.
"""
from pathlib import Path
import bpy
import numpy as np

CX = .00334
SKIN = (255, 229, 222)
SWATCH = {
    "lash": (43, 30, 44),
    "root": (65, 44, 54),
    "brow": (77, 60, 70),
    "crease": (159, 91, 91),
    "lower": (182, 111, 103),
    "lip": (141, 78, 78),
}


def skin_uv(v):
    return (.25 + 2.16*(v[0]-CX), min(.975, .75 + 2.35*(v[2]-1.285)))

def fringe_uv(co):
    return (.78125 + 2.52*(co.x-CX), .625 + 1.20*(co.z-1.379))


def iris_uv(sign, x, y):
    return (.75 + .125*sign + .11*x, .875 + .11*y)


def swatch(name):
    return ((.5 + list(SWATCH).index(name))/8., .375)


def mix(a,b,t):
    t = np.asarray(t)[...,None]
    return a*(1-t) + b*t


def soft(a,b,x):
    t = np.clip((x-a)/(b-a),0,1)
    return t*t*(3-2*t)


def ellipse(x,y,cx,cy,rx,ry):
    return np.sqrt(((x-cx)/rx)**2 + ((y-cy)/ry)**2)


def skin(u,v):
    x = abs((u-.25)/2.16)
    z = (v-.75)/2.35 + 1.285
    def glow(*args):
        return np.exp(-ellipse(x,z,*args)**2)
    shade = .15*soft(.040,.101,x) + .62*soft(1.300,1.361,z)
    c = mix(SKIN,(204,143,139),shade)
    flush = .32*glow(.052,1.273,.033,.014) + .18*glow(0,1.272,.012,.011)
    flush += .16*glow(0,1.240,.015,.0045)
    c = mix(c,(254,134,147),flush)
    # Soft, small cel accents help the nose and cheek read from the front.
    c = mix(c,(172,99,106),.48*glow(0,1.269,.00065,.00162))
    light = .47*glow(0,1.276,.002,.0024) + .30*glow(.056,1.279,.0015,.00088)
    return mix(c, (255,250,243),light)


def fringe(u,v):
    # The V1 fringe includes painted, immobile eyebrow lines and skin-coloured
    # streaks. Restore its flowing ink lines and soft lilac reflected light.
    x = (u-.78125)/2.52
    z = (v-.625)/1.20 + 1.379
    a = np.clip((1.473-z)/.182,0,1)
    scale = .14+.86*np.sin(np.pi*np.minimum(.5,.78*np.sqrt(a)))
    sweep = (x-.022*a**3)/scale
    luster = np.exp(-((z-1.392-.015*(x/.086)**2-.002*np.cos(315*sweep))/.010)**4)
    luster *= .67+.32*np.cos(997*sweep)*np.sin(254*sweep)
    glint = np.exp(-((z-1.45-.014*(x/.065)**2)/.005)**2)
    c = mix((90,82,99),(105,86,100),soft(.67,1.,a))
    c += ((47*luster+13*glint+1.5*np.sin(sweep*198))[...,None]*np.array([1.,.83,.9]))
    for tip,base,arc,opacity in [
        (-.074,-.011,-.024,.48),(-.056,-.008,-.015,.26),
        (-.045,-.009,-.012,.63),(-.010,-.006,-.016,.37),
        (.015,-.003,-.024,.64),(.015,.005,.012,.44),(.024,.002,.016,.61),
        (.078,.008,.008,.51),(.082,.017,.021,.3)
    ]:
        dx = x - (base*(1-a)+a*tip+arc*np.sin(np.pi*a))
        w = .00034+.00042*np.sin(a*np.pi)
        veil = opacity*soft(.01,.26,a)
        c = mix(c,(41,35,50),veil*np.exp(-(dx/w)**2))
        c += (13*veil*np.exp(-((dx+.0015)/.0008)**2))[...,None]
    return c


def iris(u,v,sign):
    x = (u-.75-.125*sign)/.11
    z = (v-.875)/.11
    r = np.hypot(x,z)
    if sign > 0:  # her left eye, by the clips
        rim, dusk, middle, pool = (51,42,70), (63,62,106), (109,148,211), (150,213,246)
        halo, glimmer = (173,173,251), (216,248,255)
    else:
        rim, dusk, middle, pool = (86,46,47), (122,68,44), (229,149,50), (255,219,106)
        halo, glimmer = (255,175,103), (255,249,206)
    # The upper lid shades a dark, round pupil; the bounced colour is a
    # crescent rather than a second full disk. Keep it legible at desk scale.
    c = mix(dusk,middle,soft(.34,-.27,z))
    c = mix(c,pool,soft(-.1,-.74,z))
    phi = np.arctan2(z,x)
    rays = 5*np.sin(28*phi+.81*np.sin(10*phi)) + 3*np.cos(53*phi)
    c += (rays*np.exp(-((r-.69)/.16)**2))[...,None]
    inner = ellipse(x,z,0,.04,.59,.62)
    c = mix(c,rim,.31*soft(1.0,.91,inner))
    c = mix(c,halo,.72*np.exp(-((inner-1.016)/.071)**2)*soft(.34,-.26,z))
    pupil = ellipse(x,z,0,.016,.319,.372)
    c = mix(c,rim,soft(1.16,.95,pupil))
    c = mix(c,(37,26,46),.89*soft(1.02,.94,pupil))
    c = mix(c,glimmer,.66*np.exp(-((r-.735)/.083)**2)*soft(-.15,-.71,z))
    c = mix(c,rim,soft(.793,.982,r))
    for dx,dy,rx,ry,opacity in [
        (-.352,.316,.228,.175,1.),(-.602,.072,.063,.059,.97),
        (.458,-.223,.097,.100,.99),(.595,-.37,.048,.044,.95),
        (-.216,-.631,.173,.049,.71)
    ]:
        e = ellipse(x+.29*(z-dy),z,dx,dy,rx,ry)
        c = mix(c,(255,255,254),opacity*(.84*soft(1.04,.91,e)+.16*soft(1.8,1.,e)))
    return c


def mouth(u,v):
    x, y = (u-.25)/.212,(v-.125)/.109
    light = soft(1.33,.73,ellipse(x,y,0,-.44,1.04,1.15))
    return mix((162,87,91),(242,152,145), light)


def nail(u,v):
    x, y = (u-.75)/.068, (v-.125)/.072
    r = (abs(x)**2.7 + abs(y)**2.7)**(1/2.7)
    c = mix((250,215,209),(232,179,176),.62*soft(1.11,.94,r))
    base = mix((254,215,211),(255,237,230),soft(.6,.87,y))
    base = mix(base,(255,247,239),.8*np.exp(-((x+.46)/.19)**2-((y-.12)/.79)**2))
    return mix(c,base,soft(1.01,.91,r))


def atlas(out: Path):
    n = 1024
    axis = (np.arange(n)+.5)/n
    u,v = np.meshgrid(axis,axis)
    rgba = np.ones((n,n,4),np.float32)
    def tile(left,bottom,width,height,paint):
        rect = np.s_[round(bottom*n):round((bottom+height)*n),
                     round(left*n):round((left+width)*n)]
        rgba[rect][:,:,:3] = np.clip(paint(u[rect],v[rect]),0,255)/255
    tile(0,.5,.5,.5,skin)
    for s in (1,-1):
        tile(.75 if s==1 else .5,.75,.25,.25,lambda u,v: iris(u,v,s))
    tile(.5,.5,.0625,.25,lambda u,v:mix((255,251,249),(208,189,197),soft(.625,.71,v)))
    tile(.5625,.5,.4375,.25,fringe)
    for i,colour in enumerate(SWATCH.values()):
        tile(i/8,.25,.125,.25,lambda u,v:colour)
    tile(.75,.25,.25,.25,lambda u,v:mix(SKIN,(250,215,209),soft(.28,.47,v)))
    tile(.5,0,.5,.25,nail)
    tile(0,0,.5,.25,mouth)
    bitmap = bpy.data.images.new("Mio • Details", n,n, alpha=False, float_buffer=False)
    bitmap.pixels.foreach_set(rgba.ravel())
    bitmap.filepath_raw = str(out / 'mio_details.png')
    bitmap.file_format = 'PNG'
    bitmap.save()
    bitmap.pack()
    bitmap.filepath = "//mio_details.png"
    mat = bpy.data.materials.new("Mio • Portrait")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = .87
    bsdf.inputs["Specular IOR Level"].default_value = .19
    node = nt.nodes.new("ShaderNodeTexImage")
    node.image = bitmap
    node.location = (-420,220)
    nt.nodes.active = node
    nt.links.new(node.outputs["Color"],bsdf.inputs["Base Color"])
    return mat
