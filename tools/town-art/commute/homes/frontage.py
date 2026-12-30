"""Secondary street elevations: shaped reveals around registered, coplanar glass."""
from math import sin
from model import tone


def picture_frame(p,w,h,style):
    # Off-white plaster bay over an aluminium drip. Deep sides shelter the large
    # upper light. Leave both panes coplanar with the other rooms for the mirror.
    trim,wood=style['trim'],style['wood']
    white=style['upper']
    p.rim(0,0,.036,w+.566,h+.514,.173,.106,tone(trim,.87),'metal',.006)
    p.rim(0,0,.147,w+.531,h+.47,.157,.282,white,'wall',.013)
    p.box(0,h/2+.237,.162,w+.585,.039,.346,trim,bevel=.005)
    p.box(0,-h/2-.221,.139,w+.497,.059,.317,tone(white,.89),'wall',bevel=.009)
    for s in (-1,1):
        p.box(s*(w/2+.092),0,.118,.037,h+.162,.24,wood,'wood',bevel=.004)
        p.box(s*(w/2+.064),0,.085,.018,h+.148,.179,tone(trim,1.06),bevel=.003)
    # Tapered privacy fins. They meet the underside of the head and the sill,
    # inside the guard, with deliberate open slots between the blades.
    for j in range(5):
        x=w/2-.019-j*.079
        p.yaw((x,.208,.121),.361).box(0,0,0,.031,h-.277,.089,
                 tone(wood,1.07+.094*sin(j*1.47)),'wood',bevel=.004)
    p.box(w/2-.143,-h/2+.343,.121,.482,.034,.117,trim,bevel=.004)
    p.box(w/2-.143,h/2+.054,.121,.482,.039,.12,trim,bevel=.004)
    # Hardwood soffit under the lintel, two discrete side fixings.
    p.box(0,h/2+.073,.141,w+.195,.027,.245,wood,'wood')
    for s in (-1,1):
        p.box(s*(w/2+.101),h/2+.047,.184,.057,.035,.103,trim)


def amado(p,w,h,style):
    # A sliding wooden storm shutter parked against the rear jamb. Housing and
    # matching sliding track, no false painted slats over a solid host shutter.
    trim,wood,c=style['trim'],style['wood'],style['frame']
    x=w/2+.419
    p.rim(x,0,.078,.594,h+.079,.056,.103,c,'wood',.006)
    p.rim(x,0,.045,.497,h-.023,.016,.027,tone(wood,1.22),'wood')
    p.box(x,0,.018,.541,h+.019,.029,tone(wood,.31),'wood')
    for j in range(7):
        p.box(x+.065*(j-3),0,.086,.043,h-.045,.073,tone(wood,1.09+.131*sin(j*2.4)),
              'wood',bevel=.004)
    for t in (-.29,.29):
        p.box(x,t*h,.053,.494,.043,.057,tone(wood,.79),'wood')
    p.box(x-.26,-.016,.132,.029,.143,.027,trim,bevel=.005)
    p.box(.333,-h/2-.062,.096,w+.911,.036,.178,c,'wood',bevel=.005)
    p.box(.333,h/2+.081,.098,w+.911,.055,.173,trim,bevel=.006)
    p.box(.333,-h/2-.042,.163,w+.87,.011,.018,tone(trim,1.48))
    hood=p.tilt((.337,h/2+.16,.0),.137)
    hood.box(0,0,.143,w+1.065,.066,.331,c,'wood',bevel=.005)
    hood.box(0,.039,.149,w+1.106,.017,.366,style['roof'])
    hood.box(0,.016,.321,w+1.127,.047,.036,trim,bevel=.005)
    for s in (-1,1):
        hood.box(s*(w+1.09)/2,.004,.151,.034,.062,.362,trim)


def timber_oriel(p,w,h,style):
    # Projecting little roof, hanging rails and carved knee brackets in amber
    # wood. The balcony is seated outside the front edge of the traditional sill.
    c,wood,roof=style['frame'],style['wood'],style['roof']
    for s in (-1,1):
        x=s*(w/2+.104)
        p.box(x,0,.081,.091,h+.369,.202,c,'wood',bevel=.008)
        p.box(x,h/2+.112,.173,.127,.085,.377,wood,'wood',bevel=.005)
        p.box(x,h/2+.068,.316,.148,.047,.114,c,'wood',bevel=.005)
        p.box(x,-h/2-.118,.163,.158,.102,.358,c,'wood',bevel=.007)
        p.pipe((x,-h/2-.28,.047),(x,-h/2-.144,.303),.033,wood,'wood',n=8)
        p.box(x,-h/2-.258,.041,.117,.153,.107,c,'wood')
    e=p.tilt((0,h/2+.198,0),.166)
    e.box(0,0,.196,w+.61,.073,.457,wood,'wood',bevel=.005)
    e.box(0,.046,.214,w+.689,.029,.491,roof,bevel=.004)
    e.box(0,.026,.456,w+.719,.063,.047,tone(roof,1.08),bevel=.003)
    for j in range(9):
        e.box((w+.576)*(j/8-.5),.064,.221,.023,.043,.458,tone(roof,1.17))
    p.box(0,-h/2-.139,.163,w+.411,.093,.367,wood,'wood',bevel=.004)
    p.box(0,-h/2-.113,.332,w+.471,.051,.054,c,'wood',bevel=.006)
    p.box(0,-h/2-.186,.129,w+.337,.035,.284,c,'wood')
