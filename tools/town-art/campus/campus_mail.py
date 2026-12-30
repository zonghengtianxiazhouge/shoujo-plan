"""Aoniwa High's existing enamel pillar box, on its original small footing."""
from math import cos,pi,sin,tau
from campus_stock import (
    BONE,BRASS,COPPER,DEEP,INK,SEAL,SLATE,STEEL,ZINC,
    Frame,axes,box,pin,pipe,rail,screw,surround,turn,
)

RED='c33f2d'
RIM='d55139'
LIP='822e26'


def pillar_box(m):
    f=Frame((49.686,0.,-80.712))
    # Cast iron pedestal with rolled rings, stone base and four anchor bolts.
    turn(m.cast,f.origin,f.y,[(-.012,.261),(.083,.261),(.097,.249),(.105,.226)],'a79f90',44)
    turn(m.paint,f.origin,f.y,[(.097,.218),(.126,.218),(.14,.203),(.144,.184),
         (.156,.17),(.19,.143),(.232,.132),(.348,.13),(.36,.137),
         (.377,.137),(.405,.166),(.437,.246)],'374349',40)
    for i in range(8):
        a=(i+.5)*tau/8
        pin(m.metal,f(.194*cos(a),.12,.194*sin(a)),f(.194*cos(a),.146,.194*sin(a)),.013,STEEL,6,smooth=False)
    turn(m.brass,f.origin,f.y,[(.382,.14),(.394,.152),(.404,.167)],'a87a4b',48,False)
    turn(m.enamel,f.origin,f.y,[(.417,.241),(.426,.273),(.438,.286),(.468,.286),(.478,.279),
         (.486,.266),(.491,.263),(1.266,.263),(1.276,.272),(1.291,.278),
         (1.308,.28),(1.317,.273),(1.329,.273)],RED,64)
    turn(m.enamel,f.origin,f.y,[(1.319,.294),(1.331,.306),(1.349,.306),
         (1.357,.291),(1.377,.283),(1.402,.264),(1.432,.222),
         (1.459,.16),(1.473,.098),(1.478,.041),(1.48,.018)],RIM,64)
    for h,r,c in ((.451,.287,RIM),(.493,.265,LIP),(1.269,.267,LIP),(1.314,.282,LIP)):
        turn(m.enamel,f.origin,f.y,[(h-.004,r-.004),(h,r+.001),
            (h+.007,r+.001),(h+.011,r-.004)],c,56,False)
    box(m.enamel,f,LIP,(0.,1.151,.235),(.342,.159,.142),.019)
    box(m.enamel,f,RED,(0.,1.161,.286),(.336,.139,.058),.013)
    box(m.trim,f,'281f1c',(0,1.135,.317),(.269,.063,.017),.004)
    rail(m.metal,axes(f,0,1.148,.327,0,.488),'9b7c65',(0,0,0),(.25,.022,.054),.004)
    box(m.enamel,f,RED,(0.,1.231,.287),(.377,.048,.173),.012)
    rail(m.enamel,f,RIM,(0.,1.215,.372),(.352,.033,.016),.006)
    for s in (-1.,1.):screw(m,f,.151*s,1.136,.316,.009,True)
    # Curve the original postal lettering around the barrel. Keep the old
    # office and number, without inventing a service time or destination.
    def wrap(u,h,d):
        r=.263+(d-.263)*.58
        return f(r*sin(u/.263),h,r*cos(u/.263))
    m.letters('mail',wrap,(-.098,.676,.253,.098,1.028,.279),'fff0da',batch=m.enamel)
    box(m.brass,f,'dcba77',(0,.586,.257),(.167,.086,.035),.006)
    m.letters('mail',f,(-.073,.561,.271,.073,.616,.292),'543e2a',batch=m.paint)
    for s in (-1.,1.):
        screw(m,f,s*.066,.587,.276,.005)
        g=axes(f,0,.868,0,s*pi/2)
        box(m.enamel,g,LIP,(0.,0.,.241),(.257,.553,.057),.022)
        box(m.enamel,g,RED,(0.,0.,.27),(.227,.526,.035),.015)
        surround(m.enamel,g,'ac3126',0,0,.29,.206,.5,.013,.01,.003)
        for y in (-.163,.163):
            pin(m.brass,g(.122*s,y-.053,.269),g(.122*s,y+.053,.269),.015,'8a5c42',16)
            pin(m.enamel,g(.122*s,y-.023,.27),g(.122*s,y+.023,.27),.018,RED,16)
        if s<0:
            box(m.metal,g,'cec6a9',(0,.022,.292),(.17,.249,.014),.004)
            for j in range(8):
                y=.111-j*.027
                rail(m.paint,g,'694e41' if j%4==0 else '5b6561',(0.,y,.301),(.136,.006,.006),0.)
                rail(m.paint,g,'695743',(-.019,y,.302),(.006,.021,.005),0.)
        else:
            pipe(m.enamel,[g(-.053,y,z) for y,z in ((-.073,.283),(-.059,.308),(.061,.308),(.075,.283))],
                 .009,'983729',8)
        turn(m.brass,g(-.05*s,-.165,.289),g.z,[(0.,.03),(.011,.029),(.016,.023)],COPPER,20)
        rail(m.trim,g,INK,(-.05*s,-.165,.305),(.014,.006,.005),0.)
