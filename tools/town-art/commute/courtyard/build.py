"""Domestic paths, the neighbourhood noticeboard, garden walls and a cycle port."""
import json
import os
import sys
from math import atan2, cos, hypot, pi, sin
from pathlib import Path
from random import Random

import shapely as sg
from PIL import Image, ImageDraw, ImageFont

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]
sys.path.insert(0,str(HERE.parent/'roads'))
from mesh import Frame, Model, Y, box, pin, pipe, tint, turn
from finishes import stone, encode
from pavement import read_lane
from cycle import cycle

IRON='485655'
SLATE='374549'
WOOD='906145'
SILVER='969c96'


class Court(Model):
    def __init__(self):
        super().__init__()
        self.walls=[]
        self.ground=self.batch('CourtPath',.87,0.,stone('Bluestone',False),.74)
        self.cast=self.batch('CourtMasonry',.83,0.,self.ground.maps,.54)
        self.steel=self.batch('CourtSteel',.43,.47)
        self.paint=self.batch('CourtEnamel',.44,.18)
        self.paint.material.update(doubleSided=True)
        self.ash=self.batch('CourtAsh',.78)
        self.glow=self.batch('LampOpal',.52,0.,glow=[.89,.665,.396])
        self.rubber=self.batch('CourtRubber',.82)
        self.panel=self.batch('CourtRoof',.49,.11)
        self.panel.material.update(alphaMode='BLEND',doubleSided=True)

    def block(self,f,u,z,w,d,lo,hi):
        x,_,v=f(u,0,z)
        self.walls.append([round(a,6) for a in (x,v,w,d,lo,hi,atan2(f.z[0],f.z[2]))])


def gate(m,x,z,a,length,high,wood=False):
    """Low stucco base with a narrow coping and an open upper screen."""
    f=Frame((x,0,z),a)
    base=.43 if wood else .57
    dark='726450' if wood else '646865'
    box(m.cast,f,'837f75',(0,.036,0),(length+.03,.18,.221),.008)
    box(m.cast,f,'b6ad99',(0,base/2+.041,0),(length,base-.09,.154),.007)
    n=round(length/.399)
    for j in range(n):
        u=length*((j+.5)/n-.5)
        col=tint('d9cfb7' if wood else 'd6d6cb',.94+.072*((j*17)%7)/7)
        box(m.cast,f,col,(u,base/2+.057,0),(length/n-.006,base-.15,.178),.005)
    box(m.cast,f,dark,(0,base+.019,0),(length+.028,.048,.207),.006)
    for i in (-1,1):
        box(m.steel,f,IRON,(i*(length*.5-.106),(base+high)*.5,0),(.056,high-base,.056),.003)
        pin(m.steel,f(i*(length*.5-.106),base+.05,0),f(i*(length*.5-.106),base+.09,0),.044,SILVER)
    for y in (high-.041,base+.129):
        box(m.steel,f,SLATE,(0,y,0),(length-.063,.043,.032),.004)
    if wood:
        n=round(length/.114)
        for j in range(n):
            u=(length-.046)*((j+.5)/n-.5)
            col=tint(WOOD,.77+.3*(j*17%11)/10)
            box(m.ash,f,col,(u,(base+high)*.5+.039,.041),(.084,high-base-.076,.026),.0032)
    else:
        n=max(2,round((high-base-.12)/.076))
        for j in range(n):
            y=base+.123+(j+.5)*(high-base-.141)/n
            box(m.steel,f,'56605f',(0,y,.032),(length-.02,.047,.019),.0035)
    m.block(f,0,0,length,.188,-.019,high)


def parcelbox(m,x,z,a,letter):
    """Painted lid and newspaper chute, bell grille and a recessed mail slot."""
    f=Frame((x,0,z),a)
    if letter is None:
        # The opposing pier carries a hooded gate light, not a second box.
        box(m.cast,f,'999b90',(0,.49,0),(.379,1.061,.337),.009)
        box(m.cast,f,'6c746a',(0,1.045,0),(.436,.059,.38),.006)
        box(m.steel,f,SLATE,(0,1.084,0),(.269,.043,.21),.005)
        box(m.glow,f,'e8e0c6',(0,1.177,0),(.219,.151,.157),.009)
        for i in (-1,1):
            for j in (-1,1):
                box(m.steel,f,IRON,(i*.109,1.177,j*.079),(.018,.153,.018),.003)
        box(m.steel,f,SLATE,(0,1.269,0),(.27,.041,.231),.006)
        m.block(f,0,0,.385,.347,-.033,1.291)
        return
    box(m.cast,f,'8e9088',(0,.98/2,0),(.488,1.058,.347),.014)
    box(m.cast,f,'adb0a7',(0,1.154,0),(.488,.286,.347),.008)
    box(m.cast,f,'687068',(0,1.336,0),(.53,.081,.39),.009)
    for s in (-1,1):
        box(m.paint,f,'575d59',(s*.209,.764,.175),(.015,.43,.027),.003)
    box(m.paint,f,letter,(0,.774,.228),(.4,.327,.121),.013)
    box(m.paint,f,'383d3e',(0,.804,.29),(.307,.031,.012),.004)
    box(m.paint,f,tint(letter,1.13),(0,.855,.31),(.364,.067,.067),.008)
    pin(m.steel,f(.136,.677,.284),f(.136,.677,.303),.017,SILVER,12)
    pin(m.steel,f(.136,.677,.304),f(.136,.677,.307),.006,SLATE,6)
    box(m.steel,f,'3f4b49',(-.104,1.155,.193),(.127,.207,.052),.007)
    pin(m.steel,f(-.104,1.191,.219),f(-.104,1.191,.224),.023,'a6aca8',16)
    pin(m.paint,f(-.104,1.191,.224),f(-.104,1.191,.226),.018,'233136',16)
    for j in range(3):
        box(m.steel,f,'838989',(-.104,1.158-j*.009,.221),(.064,.004,.005))
    box(m.steel,f,'ada797',(-.104,1.102,.223),(.069,.021,.007),.003)
    box(m.steel,f,SLATE,(.084,1.166,.18),(.19,.074,.026),.004)
    for u in (.009,.157):
        pin(m.steel,f(u,1.166,.191),f(u,1.166,.198),.006,SILVER,6)
    m.block(f,0,.042,.488,.437,-.026,1.377)


def posters():
    """Original screen-printed notices for the local gardening society."""
    img=Image.new('RGB',(1024,640),'#b3a183')
    d=ImageDraw.Draw(img)
    path=Path(os.environ.get('COMMUTE_FONTS','C:/Windows/Fonts'))/'NotoSansSC-VF.ttf'
    def text(x,y,value,size,color):
        face=ImageFont.truetype(str(path),size)
        face.set_variation_by_axes([650])
        d.text((x,y),value,fill=color,font=face,anchor='mm')
    navy='#254c4e'
    d.rectangle((0,0,1024,86),navy)
    text(512,39,'青 庭 町   ｜   町 内 会 掲 示 板',47,'#fcf5df')
    d.rectangle((32,116,368,609),'#ffefc6')
    text(198,185,'花 の 苗 交 換 会',36,navy)
    text(198,249,'土曜日　午前十時',23,'#8b4d32')
    for k in range(6):
        x=74+(k*137)%244
        y=319+k*36
        d.line((x,y,x+18,610),'#5f7b51',6)
        d.ellipse((x-31,y+31,x+4,y+47),'#649466')
        for i in range(6):
            a=i*pi/3
            u=x+cos(a)*21
            v=y+sin(a)*21
            d.ellipse((u-14,v-14,u+14,v+14),('#e67151','#f1ae43','#d17483')[k%3])
        d.ellipse((x-13,y-13,x+13,y+13),'#f6d986')
    d.rectangle((400,118,688,462),'#eaf0e8')
    text(545,178,'清掃のお知らせ',32,navy)
    d.line((428,224,660,224),navy,4)
    text(544,267,'毎月第一日曜日',25,navy)
    text(544,317,'午前 九 時 集合',23,navy)
    text(544,408,'風鈴坂 町内会',20,'#61725f')
    d.rectangle((721,137,991,556),'#467786')
    text(856,192,'夏の読書会',42,'#fff3db')
    d.ellipse((791,247,911,367),'#e9c778')
    d.polygon([(749,344),(821,369),(857,407),(896,369),(965,344),
               (968,445),(895,458),(857,485),(810,454),(749,442)],'#f4e7c8')
    d.line((857,405,857,482),'#a2946e',4)
    text(856,518,'青庭町 図書室',18,'#fff4d8')
    for x,y in [(64,139),(345,139),(420,138),(656,138),(744,155),(963,155)]:
        d.ellipse((x-9,y-8,x+8,y+9),'#735845')
        d.ellipse((x-7,y-10,x+6,y+5),'#b34c36')
    return {'baseColor':encode('Aoniwa neighbourhood',img,True)}


def notice(m):
    f=Frame((-215.26,0,-163.956),-.036)
    art=m.batch('CourtNotices',.78,0.,posters())
    for u in (-.69,.69):
        box(m.cast,f,'988e7e',(u,.095,0),(.221,.265,.235),.013)
        box(m.ash,f,'694633',(u,.983,0),(.102,1.83,.11),.005)
        box(m.steel,f,IRON,(u,.342,0),(.111,.252,.121),.004)
        for y in (.27,.415,1.763):
            pin(m.steel,f(u,y,.05),f(u,y,.072),.013,SILVER,8)
    box(m.ash,f,'694c3b',(0,1.264,0),(1.302,.868,.078),.009)
    for y in (.84,1.699):
        box(m.ash,f,'a8754a',(0,y,.038),(1.303,.052,.057),.005)
    art.face([f(-.626,.872,.044),f(.626,.872,.044),f(.626,1.654,.044),f(-.626,1.654,.044)],
             'ffffff',f.z,[(0,1),(1,1),(1,0),(0,0)])
    for s in (-1,1):
        roof=Frame(f(0,1.834,s*.128),-.036,s*.263)
        box(m.ash,roof,'815c40',(0,-.032,0),(1.727,.044,.273),.003)
        box(m.steel,roof,'38534f',(0,.004,0),(1.792,.034,.29),.005)
    box(m.steel,f,SLATE,(0,1.872,0),(1.818,.057,.061),.009)
    m.block(f,0,0,1.541,.144,0,1.92)


def approach(m,start,xend,half,yaw,rows,cols,road,rng):
    """Splayed paving, cut to the actual back of the street's border."""
    x,z=start
    def station(u,v,h):
        X=x+u*half*cos(yaw)
        Z=z-u*half*sin(yaw)
        end=xend+u*half*.94
        if road is not None:
            edge=sg.bounds(road.intersection(sg.LineString([(end,-172),(end,-159)])))[1]
            finish=edge-.85
        else:
            finish=-133.79-(end+207)*.009
        return X+(end-X)*v,h,Z+(finish-Z)*v
    def tile(u,v,U,V,y,col):
        face=[station(a,b,y) for a,b in [(u,v),(u,V),(U,V),(U,v)]]
        m.ground.face(face,col,Y,[(X/2.44,Z/2.44) for X,_,Z in face])
        for i in range(4):
            p,q=face[i-1],face[i]
            m.ground.face([p,(p[0],-.031,p[2]),(q[0],-.031,q[2]),q],tint(col,.71),
                          (p[2]-q[2],0,q[0]-p[0]))
    tile(-1,0,1,1,.008,'655f54')
    for i in range(cols):
        for j in range(rows):
            u=2*i/cols-1
            tile(u+.006,j/rows+.002,u+2/cols-.006,(j+1)/rows-.002,
                 .027+rng.uniform(0,.002),tint('c4bba8',rng.uniform(.91,1.08)))
    for s in (-1,1):
        for j in range(rows):
            u=.999 if s==1 else -1.122
            tile(u,j/rows+.001,u+.123,(j+1)/rows-.001,.023,'948b7d')


def port(m):
    """Roll-formed mono-pitch canopy, clear of both first floor windows."""
    a=-.059
    f=Frame((-207.71,0,-168.52),a)
    box(m.ground,f,'afa999',(0,.003,0),(2.665,.062,3.432),.011)
    for j in range(4):
        for i in range(3):
            box(m.ground,f,'c2bfb3',((i-1)*.847,.033,(j-1.5)*.812),(.839,.027,.805),.004)
    for x in (-1.146,1.146):
        for z in (-1.34,1.308):
            box(m.cast,f,'888985',(x,.096,z),(.194,.221,.213),.012)
            box(m.steel,f,IRON,(x,1.19,z),(.089,2.315,.085),.004)
            box(m.steel,f,'7c8882',(x,.217,z),(.121,.079,.121),.005)
            m.block(f,x,z,.12,.12,0,2.369)
            pin(m.steel,f(x,1.99,z),f(x*.742,2.27,z),.023,IRON,8)
            for y in (.304,2.162):
                pin(m.steel,f(x,y,z-.049),f(x,y,z+.049),.013,SILVER,8)
    # Slatted rear screen with a rain sill and dark horizontal stringers.
    for y in (.23,1.127,1.893):
        box(m.steel,f,SLATE,(0,y,-1.344),(2.235,.057,.048),.004)
    for j in range(17):
        x=(j-8)*.126
        box(m.ash,f,tint('926749',.77+((j*7)%17)*.021),(x,1.09,-1.295),(.101,1.815,.035),.004)
    box(m.cast,f,'999283',(0,.128,-1.321),(2.29,.187,.147),.008)
    m.block(f,0,-1.331,2.311,.122,.01,2.03)
    # A short side return away from the lamps leaves an open view of the rack.
    for x in (-1.146,1.146):
        box(m.steel,f,IRON,(x,2.235,0),(.094,.102,3.268),.005)
        box(m.steel,f,IRON,(x,1.063,-.591),(.055,.052,1.508),.004)
        for j in range(7):
            box(m.ash,f,tint(WOOD,.87+.033*j),(x,.419+j*.109,-.591),(.038,.083,1.408),.003)
        box(m.steel,f,IRON,(x,.636,.112),(.064,1.159,.066),.005)
        m.block(f,x,-.59,.073,1.486,0,1.18)
    for j in (-1,1):
        box(m.steel,f,IRON,(0,2.255,j*1.34),(2.425,.115,.086),.005)
    roof=Frame(f(0,2.442,0),a,-.076)
    for i in range(7):
        x=(i-3)*.437
        box(m.steel,roof,'586662',(x,.003,0),(.046,.079,3.591),.004)
        box(m.steel,roof,SILVER,(x,.042,0),(.028,.008,3.615),.003)
    for k in range(6):
        x=(k-3)*.437+.021
        m.panel.face([roof(x,.011,-1.77),roof(x,.011,1.77),roof(x+.396,.011,1.77),roof(x+.396,.011,-1.77)],
                     'bccbc8',roof.y,alpha=[.67]*4)
    for z in (-1.78,-.57,.57,1.78):
        box(m.steel,roof,IRON,(0,-.051,z),(2.699,.073,.056),.004)
    box(m.steel,roof,SLATE,(0,-.042,-1.832),(2.72,.105,.081),.013)
    pipe(m.steel,[roof(1.15,-.07,-1.831),roof(1.15,-.139,-1.831),f(1.196,2.114,-1.404),
                  f(1.196,.183,-1.404),f(1.231,.116,-1.472),f(1.231,.116,-1.583)],.022,IRON)
    m.block(f,0,0,2.693,3.63,2.18,2.616)
    for x,z,turn_angle,paint,leather,bag in [(-.595,-.012,.13,'a94d38','71402c',True),
                                            (.307,-.044,-.173,'467776','ab7146',False)]:
        g=Frame(f(x,.0465,z),a+turn_angle)
        cycle(m,g,paint,leather,bag)
        m.block(g,0,0,.336,1.712,.015,1.012)
        m.block(g,0,.208,.528,.268,1.,1.154)
        # Soft dark contact directly at both tyres.
        for z0 in (-.53,.535):
            box(m.rubber,g,'676861',(0,.001,z0),(.057,.003,.119))
    # An empty wheel stand and two anchors.
    x=.894
    for s in (-1,1):
        pipe(m.steel,[f(x+s*.056,y,z) for y,z in
                      [(.034,.719),(.152,.715),(.309,.639),(.363,.5),(.211,.307),(.034,.221)]],
             .013,SILVER)
    m.block(f,x,.463,.142,.503,.035,.381)


def build():
    m=Court()
    road,_=read_lane(ROOT/'assets/life3d/town.glb')
    rng=Random(842)
    port(m)
    approach(m,(-207.807,-166.776),-208.10,.81,-.059,8,4,road,rng)
    approach(m,(-211.5026,-165.0484),-212.278,.72,-.058,6,3,road,rng)
    approach(m,(-224.7359,-164.5636),-224.704,.903,.062,5,3,road,rng)
    approach(m,(-206.5807,-137.0738),-206.668,.713,.033,6,3,None,rng)
    approach(m,(-218.00,-166.58),-217.967,.705,-.058,8,4,road,rng)
    approach(m,(-201.621,-137.980),-201.405,.789,.033,8,3,None,rng)
    notice(m)
    gate(m,-216.478,-164.028,-.036,.834,.836)
    gate(m,-213.874,-163.914,-.036,1.15,.856)
    gate(m,-227.145,-163.783,.065,1.58,1.034,True)
    gate(m,-222.718,-164.254,.065,1.487,.852,True)
    gate(m,-210.315,-164.366,-.072,.87,.785)
    parcelbox(m,-213.009,-163.898,-.038,'345658')
    parcelbox(m,-226.064,-163.86,.065,'924d32')
    parcelbox(m,-210.999,-164.425,-.058,None)
    gate(m,-207.96,-135.379,.042,.816,1.119,True)
    gate(m,-205.025,-135.46,.042,.81,.903,True)
    parcelbox(m,-205.663,-135.407,.042,'4c5a61')
    gate(m,-199.984,-134.855,.056,1.075,1.037,True)
    parcelbox(m,-202.59,-134.936,.032,'345856')
    m.save(ROOT/'assets/life3d/commute-cycle.glb')
    (HERE/'cycle-walls.json').write_text('[\n  '+',\n  '.join(
        json.dumps(row,separators=(',',':')) for row in m.walls)+'\n]\n',encoding='utf-8')


if __name__=='__main__':
    build()
