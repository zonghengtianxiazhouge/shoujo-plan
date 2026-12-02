"""V3 shops. Run in Python with Pillow to typeset the print atlas.
The Blender exporter imports this module to add geometry and place the prints.
Coordinates are world-space, Y up, in metres.
"""
from collections import defaultdict
from contextlib import contextmanager
from math import sin, cos, pi, ceil
from pathlib import Path
from random import Random
import json
import os

import numpy as np

from detail import Draw, rgb, pot
from town import tree, house


CACHE = Path(__file__).resolve().parents[2] / "dist/shops"
NAVY, BLUE, MINT, PEACH, WHITE = "30415b","5777a7","437e76","ba5355","fff4dc"
WOOD, BROWN, GOLD, STEEL = "985c41","533139","ddad69","657586"
SHOPS = {
    "cafe": ("街角咖啡厅","COFFEE & CAKE", MINT),
    "cinema": ("小镇电影院","TOWN CINEMA", "773542"),
    "bookstore": ("镇上书店","BOOKS & PAPER","31375e"),
    "supermarket": ("小镇超市","FRESH MARKET","416a41"),
    "convenience": ("街角便利店","CORNER MART","327892"),
}
# Different shapes and print layouts for different departments.
PACKS = [
    ("精白米","RICE", "847754","grain"),("荞麦面","SOBA","477567","grain"),
    ("香米","RICE","b8663d","grain"),("米粉","NOODLES","416695","grain"),
    ("酱油","SOY","813931","cup"),("白味噌","MISO","cf8940","cup"),
    ("咖喱","CURRY","b54c36","grain"),("海盐","SALT","438a9f","grain"),
    ("芝士","CRACKERS","dd9136","snack"),("薯片","CHIPS","b34742","snack"),
    ("巧克力","CACAO","683849","snack"),("抹茶","MATCHA","71925e","snack"),
    ("红茶","TEA","925043","cup"),("柠檬","LEMON","af8626","fruit"),
    ("麦茶","BARLEY","bd7b45","cup"),("苏打","SODA","278990","fruit"),
    ("拉面","RAMEN","b13c3a","grain"),("汤面","RAMEN","388986","grain"),
    ("燕麦","OATS","9d6739","grain"),("海苔","NORI","3d6142","grain"),
    ("香皂","SOAP","468884","soap"),("纸巾","TISSUE","a9768e","soap"),
    ("洗发露","SHAMPOO","72679c","soap"),("洗衣液","WASH","4a76aa","soap"),
    ("牛奶","MILK","4e7cb1","cup"),("草莓","MILK","dc6980","fruit"),
    ("酸奶","YOGURT","687ca0","fruit"),("布丁","CUSTARD","b7733d","fruit"),
    ("便当","BENTO","863946","grain"),("饭团","RICE BALL","344763","grain"),
    ("三明治","SANDWICH","967052","grain"),("速冻","FROZEN","54819f","grain"),
]
AISLES = ["粮油干货","调味用品","点心零食","茶饮果汁","方便食品","居家日用"]
BOOKS = ["星历","来信","潮汐","远山","雾中小屋","月台的猫","谜底","仰望","沉默的线索",
         "群像","速写入门","橙子汽水","夏日回声","旧书店","第五月台","少年与海","光谱","山雀",
         "明日放映","城南散记","少年时","窗边","图解物理","概率","笔尖","回旋曲","钟声","杏雨"]
SPINES = [NAVY,WHITE,"813952","d6b279",MINT,"ecad92","ffedcb",BLUE,
          "dddad0","60406c","968594","f5e9db","ac876c","8ab59e"]
MOVIES = [("夜行线","THE LAST TRAIN"),("云有来处","THE WAY HOME"),("风起蓝湾","ON THE TIDE")]


def make_prints():
    from PIL import Image, ImageDraw, ImageFont
    from functools import lru_cache
    fonts=Path(os.environ.get("SHOP_FONTS",r"C:\Windows\Fonts"))
    @lru_cache(None)
    def font(px,style):
        return ImageFont.truetype(str(fonts/("Dengb.ttf","Deng.ttf","simsun.ttc","georgia.ttf")[style]),px)
    tiles={}
    cream,dark="#fff3da","#283951"
    def start(key,w,h,color):
        im=Image.new('RGB',(w,h),"#"+color)
        tiles[key]=im
        return ImageDraw.Draw(im)
    def text(x,y,msg,px,col=cream,style=0,align="mm"):
        paint.text((x,y),msg,fill=col,font=font(px,style),anchor=align)
    def dot(x,y,r,col):
        paint.ellipse((x-r,y-r,x+r,y+r),fill=col)

    # Three original theatrical posters; landscape illustrations also used as book jackets.
    palettes=[("141d4a","b77c95","fac27e","625693","353a71","192143"),
              ("de765d","f8c978","fffada","816887","503964","292447"),
              ("3daac5","b6ece0","ffedac","4986ae","315589","22325f")]
    for i,(cn,en) in enumerate(MOVIES):
        w,h=384,556
        top,horizon,sun,mist,blue,ink=palettes[i]
        paint=start("film"+str(i),w,h,ink)
        a,b=[np.array(list(bytes.fromhex(c)),dtype=float) for c in (top,horizon)]
        for y in range(370):
            color=tuple(np.uint8(a+(b-a)*(y/370)**1.8))
            paint.line([(0,y),(w,y)],color)
        rng=Random(i)
        dot(270,184,60 if i!=2 else 37,"#"+sun)
        if not i:
            for _ in range(65):dot(rng.randrange(w),rng.randrange(267),rng.choice([.7,1.3]),cream)
            for x,y in [(297,83),(157,215),(350,151)]:
                paint.line((x,y,x+34,y-36),cream,2)
                dot(x,y,2.4,cream)
        else:
            for x,y in [(40,268),(346,255),(285,220),(141,249)]:
                for j in range(6): dot(x+j*14,y,rng.randrange(5,16),cream)
                paint.ellipse((x-28,y+6,x+90,y+11),cream)
        for j,c in enumerate((mist,blue,ink)):
            ridge=[(x,320+38*j+32*sin(.017*x*(1-.20*j)+i+j)+rng.uniform(-4,4)) for x in range(0,400,10)]
            paint.polygon([(0,h),*ridge,(w,h)],"#"+c)
        if i==0:
            for j in range(3):
                x=j*107-31
                paint.rounded_rectangle((x,323,x+102,360),5,"#"+ink)
                paint.rectangle((x,344,x+102,348),"#a04f55")
                for k in range(7):paint.rectangle((x+8+k*13,330,x+16+k*13,340),"#"+sun)
            paint.rectangle((0,355,w,365),"#"+ink)
            for x in (71,294):
                paint.line((x,266,x,388),"#"+ink,4)
                paint.line((x-24,279,x+24,279),"#"+ink,4)
            paint.line([(x,279+10*sin(pi*(x-71)/223)**2) for x in range(390)],"#"+ink,2)
        elif i==1:
            for x,y in ((270,279),(140,327)):
                paint.polygon(((x-5,y+102),(x+7,y+102),(x+2,y),(x-2,y)),"#"+blue)
                for j in range(3):
                    t=1.52+j*pi*2/3
                    paint.polygon(((x-2,y),(x+2,y+1),(x+19*cos(t+.36),y+19*sin(t+.36)),
                                   (x+69*cos(t),y+69*sin(t))),"#"+blue)
                dot(x,y,3,"#"+ink)
        else:
            paint.rectangle((0,334,w,417),"#"+mist)
            for j in range(48):
                x,y=rng.randrange(185,361),rng.randrange(334,411)
                paint.line((x,y,x+rng.randrange(2,42),y),"#"+sun,1)
            paint.polygon(((96,371),(117,325),(117,372)),cream)
            paint.polygon(((120,372),(120,332),(135,370)),"#e39458")
            paint.polygon(((92,375),(139,375),(132,381),(101,381)),"#"+ink)
        for j,c in enumerate(cn):
            text(82,73+j*56,c,52,cream,2)
        text(192,467,en,23,cream,3)
        paint.line((143,493,241,493),"#"+sun,2)
        text(192,519,"★    小 镇 放 映 室    ★",15)
        im=tiles["film"+str(i)]
        for j in range(2):
            b=i+j*3
            paint=start("jacket"+str(b),192,278,SPINES[(3*b+2)%14])
            panel=im.crop((120 if j else 24,98 if j else 278,382,397)).resize((169,153))
            tiles["jacket"+str(b)].paste(panel,(11,11 if j else 111))
            ink=dark if int(SPINES[(3*b+2)%14][0],16)>10 else cream
            text(96,210 if j else 56,BOOKS[b],29,ink,2)
            text(96,249 if j else 91,"TOWN    EDITIONS",10,ink,1)
    for i,t in enumerate(BOOKS):
        color=SPINES[i%len(SPINES)]
        paint=start("spine"+str(i),40,232,color)
        ink=dark if int(color[0],16)>10 else cream
        if i%3!=1:
            paint.rectangle((0,159,39,191),ink)
            text(20,175,str(i+1).zfill(2),14,"#"+color,1)
        for j,c in enumerate(t): text(20,31+23*j,c,21,ink,i%2)
        dot(20,211,3,ink)
        paint.line((3,0,3,230),ink)
    for i,(name,en,col,family) in enumerate(PACKS):
        color='#'+col
        paint=start("product"+str(i),120,174,col)
        if family=="grain":
            paint.rectangle((9,11,110,163),cream)
            paint.rectangle((13,16,106,159),outline=color,width=1)
            for j,c in enumerate(name):text(59,48+j*32,c,32,color,2)
            text(60,142,en,12,color)
            dot(86,110,8,"#bf5149")
            for y in (54,66,78,90):paint.line((30,y,30,y+6),color,2)
        elif family=="snack":
            paint.polygon(((0,124),(120,93),(120,174),(0,174)),cream)
            for x,y in ((45,89),(67,103),(81,91)):
                dot(x,y,17,"#ca813f");dot(x-2,y-3,16,"#ffe8a9");dot(x-1,y,2,color)
            text(60,37,name,27)
            text(60,149,en,15,color)
        elif family=="soap":
            paint.rectangle((0,19,120,125),cream)
            text(60,67,name,29,color)
            text(60,94,en,12,color,1)
            for j in range(3):
                paint.arc((86-j*9,90-j*9,142+j*9,146+j*9),82,270,color,3)
            dot(25,145,7,cream)
        else:
            dot(60,105,43,cream)
            dot(60,108,21,color)
            if i==25:
                paint.polygon(((39,108),(60,137),(82,106)),color)
                for x,y in ((50,104),(66,104),(58,117)):dot(x,y,1.6,cream)
            paint.ellipse((55,79,76,90),"#91af50")
            text(60,42,name,28)
            text(60,158,en,13)
            paint.line((5,11,115,11),cream,3)
        paint=start("price"+str(i),98,41,"fff8e9")
        paint.rectangle((0,0,7,40),color)
        text(14,13,name,14,dark,0,"lm")
        price={0:7,20:7,24:5,25:5,27:6,28:15}.get(i,3+i%8)
        text(90,25,"¥"+str(price),19,"#963c30",0,"rm")
        for j in range(16):paint.line((14+j*2,26,14+j*2,36),dark,1+(j%5==1))

    def sign(key,title,small,background=NAVY):
        nonlocal paint
        paint=start(key,354,106,background)
        text(177,40,title,41 if len(title)<=7 else 32)
        text(177,83,small,15,cream,1)
        paint.line((9,16,9,92),"#f8bd61",4)
    for name,(title,en,c) in SHOPS.items():sign(name,title,en,c)
    for name,en in zip(("照相馆","文具店","鲜花","面包","杂货店","理发室"),
                       ("PHOTO","PAPER","FLOWERS","BAKERY","STORE","HAIR")):
        sign(name,name,en, [MINT,NAVY,PEACH][len(en)%3])
    for i,t in enumerate(AISLES):sign(t,t,"0"+str(i+1)+"   MARKET",MINT)
    for i,t in enumerate(("推理","小说","文学","杂志","学习资料","本周新书")):
        sign(t,t,("MYSTERY","FICTION","LITERATURE","MAGAZINES","STUDY","NEW ARRIVALS")[i],NAVY)
    for name,en in (("购票","TICKETS"),("饮品与小食","SNACKS"),("影厅 1","SCREEN 1"),("自助购票","TICKETS"),
                    ("员工通道","STAFF"),("收银","CHECKOUT"),("本周推荐","PICK OF THE WEEK"),("热食","FRESHLY BAKED"),
                    ("冷藏饮品","CHILLED DRINKS"),("便当 · 饭团","FRESH MEALS"),("冷冻食品","FROZEN"),
                    ("时令果蔬","SEASON'S BEST"),("扫码付款","SCAN TO PAY"),("欢迎光临","WELCOME")):
        sign(name,name,en,MINT if "冷" in name or name=="时令果蔬" else NAVY)
    for i,k in enumerate(("草莓牛奶","果蔬到店","本月精选","煮一杯时光")):
        paint=start(k,192,278,("e29992","64885a","364469","8f5742")[i])
        paint.rectangle((7,7,184,270),outline=cream,width=2)
        text(96,51,k,29)
        if i<2:
            for n,(x,y,r) in enumerate(((65,155,40),(124,155,41),(97,123,39))):
                c=("#eb755a","#f1b554","#cc4846")[n]
                dot(x,y,r,c)
                paint.ellipse((x,y-r-8,x+25,y-r+4),"#467654")
                dot(x-11,y-r*.58,4,cream)
            if i==0:
                tiles[k].paste(tiles["product25"].resize((59,83)),(68,127))
        elif i==2:
            for b in range(2):tiles[k].paste(tiles["jacket"+str(b)].resize((67,99)),(29+56*b,88+23*b))
        else:
            paint.ellipse((41,173,151,190),cream)
            paint.ellipse((121,115,153,151),outline=cream,width=6)
            paint.rounded_rectangle((53,112,133,176),22,cream)
            paint.ellipse((56,114,129,127),"#753944")
            for x in (88,99):paint.line((x,107,x+3,101,x,90),cream,2)
        text(96,236,("STRAWBERRY","FRESH","NEW BOOKS","HOUSE BLEND")[i],15,cream,1)
    paint=start("menu",448,256,"264645")
    paint.rectangle((7,7,440,248),outline="#e7be82",width=2)
    text(224,42,"COFFEE   &   CAKE",28,cream,3)
    for i,(cn,en) in enumerate((("手冲咖啡","Filter coffee"),("拿铁","Café latte"),("焦糖布丁","Pudding"),("草莓蛋糕","Shortcake"))):
        y=90+i*38
        text(32,y,cn,23,cream,0,"lm")
        text(175,y,en,17,cream,3,"lm")
        text(407,y,("20","20","12","18")[i],21,cream,3,"rm")
    paint=start("schedule",460,205,NAVY)
    text(29,31,"今日放映",24,cream,0,"lm")
    text(435,31,"SHOWTIMES",16,cream,1,"rm")
    for i,(cn,en) in enumerate(MOVIES):
        paint.line((20,56+i*45,440,56+i*45),"#7894a7",1)
        text(29,79+i*45,cn,20,cream,0,"lm")
        text(435,79+i*45,("11:10    17:00","13:05    18:50","15:00    20:35")[i],21,"#f5c677",0,"rm")
    for i in range(3):sign("lane"+str(i),str(i+1).zfill(2),"CHECKOUT",MINT)
    paint=start("register",243,136,"1f3951")
    text(15,19,"收银台",17,cream,0,"lm")
    text(229,19,"●  已连接",12,"#93eee4",0,"rm")
    paint.rounded_rectangle((11,39,139,125),5,fill="#375369")
    text(75,85,"欢迎光临",18,cream)
    for i in range(9):
        x,y=146+29*(i%3),39+23*(i//3)
        paint.rectangle((x,y,x+25,y+20),"#7993a3")
        text(x+12,y+10,str(i+1),13,cream)
    paint.rectangle((146,108,229,126),"#a5eedc")
    for i in range(5):
        for j in range(8):
            key="ABCDE"[i]+str(j+1)
            paint=start(key,55,35,"562d40")
            text(27,17,key,21,cream,3)

    # One atlas per GLB: the café has no need to upload a whole supermarket of labels.
    outside={"照相馆","文具店","鲜花","面包","杂货店","理发室","扫码付款"}
    till={"register","员工通道"}
    food=till|set(AISLES)|{"冷藏饮品","便当 · 饭团","欢迎光临","草莓牛奶","果蔬到店"}
    food.update(k for k in tiles if k.startswith(("price","product")))
    stock={
        "cafe":till|{"menu","草莓牛奶","煮一杯时光"},
        "cinema":{"schedule","饮品与小食","影厅 1","购票","自助购票","film0","film1","film2"}
                 |{row+str(i) for row in "ABCDE" for i in range(1,9)},
        "bookstore":till|{"本周新书","小说","文学","学习资料","推理","杂志","本周推荐","本月精选"}
                    |{k for k in tiles if k.startswith(("spine","jacket"))},
        "supermarket":food|{"时令果蔬","冷冻食品","lane0","lane1","lane2"},
        "convenience":food|{"热食","煮一杯时光"}
    }
    for place,keys in stock.items():
        keys=keys|outside|{place}
        pack_atlas(place,{k:v for k,v in tiles.items() if k in keys})


def pack_atlas(place,tiles):
    from PIL import Image
    # Eight pixels of edge bleed around every tile limit mip bleeding.
    w=1024 if place=="cafe" else 1576
    image=Image.new("RGB",(w,3072),"#7c7572")
    x=y=row=0
    rect={}
    for key,tile in sorted(tiles.items(),key=lambda t:-t[1].height):
        a,b=tile.size
        if x+a+16>w:
            x=0;y+=row;row=0
        pad=np.pad(np.asarray(tile),((8,8),(8,8),(0,0)),mode="edge")
        image.paste(Image.fromarray(pad),(x,y))
        rect[key]=(x+8,y+8,x+8+a,y+8+b)
        x+=a+16
        row=max(row,b+16)
    h=ceil((y+row)/8)*8
    assert h<=image.height
    CACHE.mkdir(parents=True,exist_ok=True)
    image.crop((0,0,w,h)).save(CACHE/(place+".jpg"),quality=90,subsampling=0)
    (CACHE/(place+".json")).write_text(json.dumps({k:[x/w,y/h,u/w,v/h] for k,(x,y,u,v) in rect.items()}))


# Build fixtures facing the customer (+Z), then seat them as a group.
FRONT,RIGHT,LEFT,BACK=0,pi/2,-pi/2,pi
UV={}
ROWS=[]


def mount(d, model, at, yaw):
    rot=np.array([[cos(yaw),0,-sin(yaw)],[0,1,0],[sin(yaw),0,cos(yaw)]],"f")
    for name,a in model.items():
        dest=a.copy()
        dest[:,:3] = a[:,:3]@rot + at
        dest[:,3:6] = a[:,3:6]@rot
        d.batches[name].append(dest)


@contextmanager
def face(d,at,yaw=0):
    child=Draw(defaultdict(list))
    yield child
    mount(d,{k:np.concatenate(v) for k,v in child.batches.items()},at,yaw)


def label(d,key,at,w,h,batch="Print",top=False):
    """Front or horizontal card; keep text left-to-right from the customer."""
    x0,y0,x1,y1=UV[key]
    p=np.asarray(at)
    r=np.array([.5*w,0,0])
    u=np.array([0,0,-.5*h] if top else [0,.5*h,0])
    a=np.ones((4,11),'f')
    a[:,:3]=[p-r-u,p+r-u,p+r+u,p-r+u]
    a[:,3:6]=[0,1,0] if top else [0,0,1]
    if key.startswith(("product","price","spine","jacket")):
        a[:,6:9]=.77
    a[:,9:]=[(x0,y1),(x1,y1),(x1,y0),(x0,y0)]
    d.batches[batch].append(a[[0,1,2,0,2,3]])


def sign(d,key,at,w,h,color=STEEL,batch="Print"):
    x,y,z=at
    border=max(.006,h*.04)
    d.box((x,y,z-.011),(w+border,h+border,.02),color)
    label(d,key,at,w,h,batch)


def tube(d,at,r,h,color,batch="Studio",cap=None,n=10,hollow=False):
    """Short cylinder or conical frustum, base Y; smooth side and flat rim."""
    x,y,z=at
    s= r if cap is None else cap
    t=(np.arange(n)+.5)*2*pi/n
    rays=np.column_stack([np.sin(t),np.zeros(n),np.cos(t)])
    bottom=np.array([x,y,z])+r*rays
    top=np.array([x,y+h,z])+s*rays
    normal=rays+[0,(r-s)/h,0];normal/=np.linalg.norm(normal[0])
    nxt=np.roll(np.arange(n),-1)
    def push(p,norm):
        v=np.empty((p.size//3,9),"f")
        v[:,:3]=p.reshape(-1,3)
        v[:,3:6]=norm
        v[:,6:]=rgb(color)
        d.batches[batch].append(v)
    sides=np.stack([bottom,bottom[nxt],top[nxt],bottom,top[nxt],top],axis=1)
    norm=np.stack([normal,normal[nxt],normal[nxt],normal,normal[nxt],normal],axis=1)
    push(sides,norm.reshape(-1,3))
    if not hollow:
        sel=np.column_stack((np.zeros(n-2,int),np.arange(1,n-1),np.arange(2,n)))
        push(top[sel],(0,1,0))


def bag(d,x,y,z,w=.22):
    d.box((x,y+w*.58,z),(w,1.16*w,.43*w),"e0b486")
    d.box((x,y+w*1.16,z),(w*.97,.002,.39*w),"684037")
    for side in (-.20,.20):
        d.line([(x+a*w,y+b*w,z+side*w) for a,b in ((-.23,1),(-.22,1.4),(-.14,1.46),
               (.14,1.46),(.22,1.4),(.23,1))],.006,BROWN)
    d.box((x,y+.53*w,z+.216*w),(w*.55,w*.27,.001),NAVY)


def payment(d,x,y,z):
    d.box((x,y+.006,z),(.125,.012,.094),NAVY)
    d.box((x,y+.059,z),(.025,.1,.025),STEEL,"Metal")
    d.soft((x,y+.112,z),(.175,.095,.028),NAVY)
    label(d,"扫码付款",(x,y+.116,z+.015),.151,.065,"LampPrint")
    d.box((x+.061,y+.075,z+.014),(.016,.004,.002),"55d3aa","Display")


def printer(d,x,y,z):
    d.soft((x,y+.059,z),(.132,.119,.151),STEEL)
    d.box((x,y+.119,z),(.095,.006,.024),NAVY)
    d.quad([(x-.037,y+.12,z),(x+.037,y+.12,z),(x+.037,y+.192,z+.021),
            (x-.037,y+.192,z+.021)],WHITE)
    d.box((x-.018,y+.08,z+.075),(.028,.007,.008),"acecdd","Display")


def lampshade(d,x,y,z,height=1.58):
    s=height/1.58
    tube(d,(x,y,z),.157*s,.025*s,BROWN,"Metal")
    tube(d,(x,y+.025*s,z),.013*s,height-.18*s,GOLD,"Metal")
    tube(d,(x,y+height-.31*s,z),.196*s,.30*s,"edc293","Lamp",.158*s,20)
    for dy,r in [(-.314,.197),(-.018,.16)]:
        tube(d,(x,y+height+dy*s,z),r*s,.014*s,WOOD,n=20,hollow=True)


def adjust(place,name,group,p):
    if group in ("Backdrop","Street view"):
        return False
    if place=="bookstore":
        if "books bay" in name or "face-out end displ" in name:
            ROWS.append((name,p.min(axis=0),p.max(axis=0)))
            return False
        if name.startswith(("Feature table","Featured jacket","Reading window bench")):
            return False
    if place=="cinema":
        if name.startswith(("Original_lobby_print","Tickets_raised_lettering","Door_label")):
            return False
        if "Seat_curved_back" in name:
            ROWS.append((name,p.min(axis=0),p.max(axis=0)))
        if name.startswith(("Ticket_counter","Ticket_terminal","Ticket_reader","Scanner_glass")):
            p[:,1] -= .09*np.clip((p[:,1]-.167)/.84,0,1)
    if place=="cafe" and name.startswith(("Coffee menu","Cafe | dining","Freestanding two-top")):
        return False
    if place in {"convenience","supermarket"}:
        if name.startswith(("Household wall shelf","Counter confectionery rack")) and "stock level" in name:
            ROWS.append((name,p.min(axis=0),p.max(axis=0)))
            return False
        if name.startswith(("Grocery aisle","Rice and pantry","Snacks and tea","Market aisle marker",
                            "Convenience | cold","Refrigerator | department","Market | dairy",
                            "Fresh meal case","Fresh meat and meals","Lane number")) or "refrigerated row" in name:
            return False
    if place=="convenience" and name.startswith("Street entrance | glazed"):
        return False
    if place=="convenience" and name.startswith("Counter | hot snack"):
        p[:,0]-=.12
        p[:,2]+=.448
    return True


def dress(place,d):
    UV.clear()
    UV.update(json.loads((CACHE/(place+".json")).read_text()))
    d.prints=(CACHE/(place+".jpg")).read_bytes()
    street(place,d)
    if place!="cinema":
        tills={"bookstore":[(2.705,1.122,1.684)],"cafe":[(2.83,1.226,-1.397)],
               "supermarket":[(x+.065,1.121,3.473) for x in (4.03,6.48,8.91)],
               "convenience":[(3.013,1.122,2.666)]}
        for p in tills[place]:
            with face(d,p,BACK if place=="cafe" else RIGHT) as f:
                label(f,"register",(0,0,0),.261,.148,"DisplayPrint")
    if place=="cinema":cinema(d)
    elif place=="bookstore":bookstore(d)
    elif place=="cafe":cafe(d)
    else:grocery(d,place=="supermarket")
    ROWS.clear()



def awning(d,x,y,z,w,tint):
    for i in range(19):
        u=x-w*.5+i*w/19
        col=tint if i%2==0 else "e8cfab"
        d.quad([(u,y,z+.86),(u+w/19,y,z+.86),(u+w/19,y+.34,z),(u,y+.34,z)],col,"Outside")
        d.box((u+w/38,y-.064,z+.855),(w/19,.13,.011),col,"Outside")
    for s in (-1,1):
        u=x+s*w*.44
        d.line([(u,y-.25,z),(u,y,z+.83),(u,y+.31,z)],.035,STEEL,"Outside")
    d.box((x,y+.32,z),(w+.08,.07,.1),BROWN,"Outside")


def bicycle(d,x,z,color):
    def line(points,r,c=STEEL):
        d.line([(x+a,b,z) for a,b in points],r,c,"Outside")
    for center in (-.53,.5):
        p=[(center+.324*sin(t*pi/12),.315+.324*cos(t*pi/12)) for t in range(25)]
        line(p,.027,NAVY)
        for j in range(8):line([p[j*3],(center,.315)],.004)
    line([(-.53,.315),(-.13,.31),(-.24,.77),(-.53,.315)],.031,color)
    line([(-.13,.31),(.35,.71),(-.24,.77)],.026,color)
    line([(.5,.315),(.32,.83),(.28,.96),(.16,.96)],.027)
    line([(-.24,.77),(-.25,.875)],.025)
    d.soft((x-.25,.87,z),(.23,.065,.15),BROWN,"Outside")
    d.box((x+.49,.767,z),(.226,.166,.26),"ac825f","Outside")
    d.line([(x-.13,.31,z),(x-.23,-.02,z+.14)],.012,STEEL,"Outside")


def road(d,half,seed,shops):
    # Origin is the window's sill line. The street lies outside it, towards -Z.
    span=2*half+4.5
    d.box((0,-.075,-1.18),(span,.11,2.16),"9a9290","Outside")
    d.box((0,-.075,-9.47),(span+15.4,.11,2.64),"bab1a4","Outside")
    for z in (-2.25,-8.18):
        d.box((0,-.069,z),(span,.124,.121),"d3c5ae","Outside")
    for z in (-2.53,-7.88):
        d.box((0,-.132,z),(span,.003,.044),WHITE,"Outside")
    for x in range(-13,14,4):
        d.box((x,-.132,-5.2),(2.4,.003,.073),"e2aa57","Outside")
    adverts=("面包","理发室","文具店","鲜花","杂货店","照相馆")
    for i in range(-3,4):
        j=i+seed
        x=6.1*i
        h=(6.6,9.5,6.9,6.22,8.85)[j%5]
        house(d,x,-.024,-13.72,5.72,h,6.04,j,near=abs(i)<=1)
        if abs(i)<=2 and shops:
            key=adverts[j%6]
            color=(MINT,PEACH,BLUE)[j%3]
            d.box((x+.50,2.7,-10.37),(2.08,.645,.14),BROWN,"Outside")
            label(d,key,(x+.50,2.7,-10.294),2.03,.607,"OutsidePrint")
            awning(d,x+1.02,1.99,-10.51,2.88,color)
    for x in (-half-1.0,half+.52):
        d.line([(x,-.02,-2.04),(x,7.65,-2.04)],.128,"645966","Outside")
        d.box((x,6.84,-2.04),(.14,.085,.95),"62667c","Outside")
        d.line([(x,3.75,-2.04),(x,4.19,-2.47),(x,4.19,-2.84)],.045,STEEL,"Outside")
        d.box((x,4.13,-2.76),(.31,.12,.45),"eedaba","LampCity")
    for offset in (-.32,.06,.39):
        d.line([(-half-1.+t*(2*half+1.52),6.91-.61*sin(t*pi),-2.04+offset)
                for t in np.linspace(0,1,9)],.023,NAVY,"Outside")
    for i,x in enumerate((-.96*half,.57*half)):
        tree(d,x,-.02,-8.64,4.45+i*.53,seed+i)
    if shops:
        tree(d,.23*half,-.022,-1.91,5.34,seed+4)
        bicycle(d,-.66*half,-9.78,PEACH)


def street(place,d):
    x,z={"convenience":(4.5,6),"bookstore":(4,5.5),"supermarket":(10,8),
         "cafe":(4.5,4.25),"cinema":(6,9)}[place]
    # Keep the cinema's sunken hall below the foyer entirely clear.
    d.box((0,-.18,22 if place=="cinema" else 0),(72,.092,25.8 if place=="cinema" else 72),"63687a","Outside")
    with face(d,(0,0,z),BACK) as f:road(f,x,51,True)
    if place!="cinema":
        with face(d,(-x,0,0),RIGHT) as f:road(f,z,38,True)
    if place in ("bookstore","supermarket","cafe"):
        with face(d,(x,0,0),LEFT) as f:road(f,z,16,False)
    if place=="cafe":
        with face(d,(0,0,-z)) as f:road(f,x,5,False)
    col=SHOPS[place][2]
    big=place in ("supermarket","cinema")
    y=3.55 if big else 2.986
    d.box((0,y,z+.14),(2*x,.87 if big else .548,.15),col,"Outside")
    label(d,place,(0,y,z+.218),3.92 if big else 2.31,.822 if big else .521,
          "LampPrint" if place in ("cinema","convenience","supermarket") else "OutsidePrint")
    if place=="cafe":
        awning(d,-2.65,2.45,z+.22,2.81,col)
        awning(d,2.14,2.45,z+.22,3.24,col)
    else:
        d.box((0,3.06 if big else 2.665,z+.58),(2*x,.081,1.03),NAVY,"Outside")
    bicycle(d,-x+1.1,z+.47,col)
    if place!="cinema":
        key={"cafe":"煮一杯时光","supermarket":"果蔬到店","bookstore":"本月精选","convenience":"草莓牛奶"}[place]
        with face(d,(1.47,0,z+.71),-.22) as f:
            for s in (-1,1):
                f.line([(s*.272,-.018,0),(s*.272,.98,0),(s*.272,-.018,-.37)],.026,WOOD,"Outside")
            sign(f,key,(0,.55,.018),.531,.777,BROWN,"OutsidePrint")



def banquette(d,width,color):
    d.box((0,.183,0),(width-.066,.35,.53),BROWN,"WoodX")
    n=max(1,round(width/.67))
    for i in range(n):
        x=(i-(n-1)/2)*width/n
        w=width/n-.006
        d.soft((x,.383,0),(w,.094,.563),color,"Fabric")
        d.soft((x,.644,-.259),(w,.51,.145),color,"Fabric")
        d.soft((x,.675,-.186),(w*.81,.009,.008),color)
        d.line([(x-.42*w,.39,.277),(x+.42*w,.39,.277)],.005,BROWN)
        for s in (-.24,.24):d.soft((x+s*w,.64,-.188),(.019,.019,.008),BROWN)


def rail(d,x,z,length):
    for a in (-.5,.5):
        tube(d,(x,0,z+length*a),.127,.018,STEEL,"Metal")
        tube(d,(x,.018,z+length*a),.024,.85,STEEL,"Metal")
        tube(d,(x,.844,z+length*a),.043,.091,NAVY)
    d.box((x,.887,z),(.012,.045,length),PEACH)


def popcorn(d,x,y,z):
    rng=Random(85)
    tube(d,(x,y,z),.057,.15,PEACH,cap=.081)
    for b in (.05,.13):
        tube(d,(x,y+b,z),.058+.16*b,.009,WHITE,cap=.061+.16*b,hollow=True)
    for i in range(23):
        t,r=i*2.399,.068*(1-i/24)**.5
        tube(d,(x+r*sin(t),y+.147+.024*i/23,z+r*cos(t)),
             .017,.022,rng.choice((WHITE,"efc76c","ffdd86")),cap=.011,n=5)


def cinema_bar(d):
    # Presented on both sides: heated display, soda taps and a row of take-away cups.
    d.box((0,.48,0),(2.79,.94,.705),"522334","WoodY")
    d.box((0,.97,0),(2.88,.041,.765),WOOD,"WoodX")
    sign(d,"饮品与小食",(0,.60,.378),.79,.236,GOLD)
    sign(d,"饮品与小食",(0,2.14,-1.205),1.47,.40,GOLD,"LampPrint")
    x=.85
    for h in (1.073,1.687):
        d.box((x,h,0),(.536,.146,.404),PEACH)
        d.box((x,h,.204),(.537,.018,.006),GOLD)
    d.box((x,1.38,0),(.512,.505,.382),"c7edff","Glass")
    for a in (-.253,.253):
        for b in (-.188,.188):d.box((x+a,1.384,b),(.016,.51,.016),GOLD,"Metal")
    tube(d,(x,1.39,0),.126,.108,STEEL,"Metal")
    tube(d,(x,1.498,0),.015,.121,NAVY)
    for a in (-.16,0,.16):
        for b in (-.085,.085):popcorn(d,x+a,1.122,b)
    payment(d,.08,.994,.14)
    printer(d,-.22,.993,.075)
    d.soft((-.95,1.229,-.06),(.667,.478,.245),NAVY)
    for i,col in enumerate([PEACH,GOLD,BLUE,MINT]):
        u=-1.16+.138*i
        d.box((u,1.305,.081),(.12,.146,.068),col)
        d.box((u,1.235,.115),(.04,.092,.023),NAVY)
        for j in range(5):tube(d,(u,1.00+j*.012,.21),.038,.106,WHITE if j else col,cap=.049)
    for j in range(2):
        d.box((0,1.085+j*.314,-1.15),(2.331,.022,.197),STEEL,"Metal")
        for i in range(12):
            x=(i-5.5)*.152
            d.box((x,1.20+j*.314,-1.095),(.138,.207,.08),(GOLD,MINT,NAVY,PEACH)[i//3])
            d.box((x,1.20+j*.314,-1.054),(.14,.09,.005),WHITE)


def cinema(d):
    for name,lo,hi in ROWS:
        i,j=int(name[4:6])-1,int(name[12:14])
        key="ABCDE"[i]+str(j)
        x,y,z=(lo+hi)*.5
        # Armrest cup, open at the top, smoked rubber lining under a brass rim.
        u=x+(.285 if x<0 else -.285)
        tube(d,(u,y-.192,z-.453),.051,.006,NAVY,n=14)
        tube(d,(u,y-.186,z-.453),.051,.072,NAVY,n=14,hollow=True)
        tube(d,(u,y-.12,z-.453),.052,.008,GOLD,n=14,hollow=True)
        d.box((u,y-.168,z-.399),(.046,.041,.031),STEEL,"Metal")
        sign(d,key,(x,y+.149,hi[2]+.002),.085,.055,GOLD)
        with face(d,(x,y+.126,lo[2]+.023),BACK) as f:sign(f,key,(0,0,0),.078,.05,BROWN)
    for s in (-1,1):
        for i in range(18):
            x=s*(4.23+i*.091)
            tube(d,(x,-.347,-8.66),.074,4.655,"692638","Fabric",n=8)
        for y in (.12,2.76):
            d.box((s*4.815,y,-7.92),(.572,.933,.428),NAVY)
            for b in (-.15,.247):
                d.soft((s*4.815,y+b,-7.70),(.382,.332,.037),"202131","Studio",1)
            if y>1:d.line([(s*4.815,5.1,-7.92),(s*4.815,y,-7.92)],.08,STEEL)
        for u in (-.805,.805):
            d.box((s*3.905+u,1.454,3.666),(.09,2.906,1.067),"452c42","Fabric")
        d.box((s*3.905,2.923,3.665),(1.702,.05,1.071),"452c42")
        sign(d,"影厅 1",(s*3.905,2.404,4.332),.878,.234,GOLD,"LampPrint")
    for i in range(3):
        label(d,"film"+str(i),(-.44+1.06*i,1.88,4.323),.67,.967,"LampPrint")
        sign(d,"film"+str(i),(-4.47+1.079*i,1.625,9.174),.81,1.188,GOLD,"LampPrint")
        with face(d,(-4.47+1.079*i,1.625,9.148),BACK) as f:
            sign(f,"film"+str(i),(0,0,0),.81,1.188,GOLD,"Print")
    with face(d,(-5.98,0,7.24),RIGHT) as f:sign(f,"cinema",(0,1.66,0),1.768,.474,GOLD)
    with face(d,(.68,1.196,5.714),BACK) as f:label(f,"schedule",(0,0,0),.301,.177,"LampPrint")
    sign(d,"购票",(1.15,.59,6.151),.902,.26,GOLD)
    sign(d,"schedule",(-2.,1.898,4.323),1.55,.696,STEEL,"LampPrint")
    payment(d,.34,.972,5.98)
    printer(d,1.96,.972,5.91)
    with face(d,(4.758,0,7.278),LEFT) as f:cinema_bar(f)
    for at,yaw in [((-5.556,0,7.34),RIGHT),((-2.664,0,8.51),BACK),((2.63,0,8.505),BACK)]:
        with face(d,at,yaw) as f:banquette(f,1.65,"854357")
    d.box((-2, .818,4.72),(.512,1.626,.38),"6b3c4a")
    sign(d,"自助购票",(-2,1.476,4.933),.459,.144,GOLD)
    sign(d,"schedule",(-2,1.202,4.936),.446,.244,STEEL,"LampPrint")
    d.box((-2,.897,4.94),(.196,.014,.03),NAVY)
    rail(d,-3.12,5.84,1.758)
    d.box((-4.51,.526,5.08),(.319,1.049,.323),STEEL,"Metal")
    d.box((-4.51,1.061,5.08),(.326,.033,.34),NAVY)
    d.box((-4.51,1.082,5.162),(.155,.009,.103),"88beb6","Display")
    pot(d,-5.421,.005,5.224,2)



def books(d,width,rng):
    # Each spine has its own thickness and cover colour. The page edges sit
    # slightly below the boards; stagger their faces so shelves catch shadows.
    x=-width*.5
    while x<width*.5-.026:
        w=min(rng.uniform(.023,.052),width*.5-x)
        n=rng.randrange(len(BOOKS))
        h=rng.choice((.193,.209,.222,.265))+.012*rng.random()
        depth=.67*h
        z=-rng.random()*.027
        d.box((x+w*.5,h*.5,z-depth/2),(w-.0015,h,depth),SPINES[n%len(SPINES)])
        label(d,"spine"+str(n),(x+w*.5,h*.5,z+.0006),w-.002,h)
        d.quad([(x+.004,h+.0007,z-.005),(x+w-.004,h+.0007,z-.005),
                (x+w-.004,h+.0007,z-depth),(x+.004,h+.0007,z-depth)],"e9dbbf")
        x+=w


def jacket(d,key,x,y,z,h=.24,flat=False):
    w=h*.685
    if flat:
        d.box((x,y+.012,z),(w,.024,h),SPINES[key])
        d.box((x,y+.012,z+h/2),(.95*w,.02,.001),WHITE)
        label(d,"jacket"+str(key),(x,y+.0248,z),w,h,top=True)
    else:
        d.box((x,y+h*.5,z),(w,h,.027),SPINES[key])
        label(d,"jacket"+str(key),(x,y+h*.5,z+.0142),w,h)
        d.box((x,y+h,z),(.961*w,.0008,.021),WHITE)


def shelf(d,width,height,n,side,title,rng):
    d.box((0,height/2,0),(width,height,.035),WOOD,"WoodY")
    for x in (-width/2,0,width/2):
        d.box((x,height/2,0 if side else .115),(.022,height,.5 if side else .27),WOOD,"WoodY")
    for j in range(n+1):
        y=.097+(height-.097)*j/n
        d.box((0,y,0 if side else .115),(width,.027,.511 if side else .282),WOOD,"WoodX")
        if j<n:
            for u in (-1,1):
                for s in ([1,-1] if side else [1]):
                    with face(d,(u*width/4,y+.014,s*.244),0 if s>0 else BACK) as f:
                        books(f,width/2-.03,rng)
    sign(d,title,(0,height+.086,.06),.477,.14,GOLD)


def bookstore(d):
    rng=Random(116)
    for name,lo,hi in ROWS:
        x,y,z=(hi+lo)/2
        if "face-out" in name:
            jacket(d,rng.randrange(6),x,lo[1],z,hi[1]-lo[1])
            continue
        if name.startswith("North"):
            with face(d,(x,lo[1],hi[2])) as f:books(f,hi[0]-lo[0],rng)
            continue
        for s in ((1,) if name.startswith("West") else (1,-1)):
            with face(d,(hi[0] if s==1 else lo[0],lo[1],z),RIGHT*s) as f:
                books(f,hi[2]-lo[2],rng)
    for x,z,y,title in [(-1.19,.072,1.455,"文学"),(1.19,-.593,1.412,"小说"),
                        (-2.13,-5.133,2.397,"推理"),(1.02,-5.13,2.397,"学习资料")]:
        sign(d,title,(x,y,z),.455,.136,GOLD)
    with face(d,(-2.18,.01,3.928),BACK) as f:shelf(f,1.993,1.109,3,True,"杂志",rng)
    with face(d,(3.943,.01,.469),LEFT) as f:shelf(f,1.221,2.112,6,False,"小说",rng)
    # New arrivals table and window display.
    for i,x in enumerate((-1.411,-1.042,-.68,-.324)):
        for u in (-.051,.051):d.line([(x+u,.782,1.868),(x+u,.945,1.887),(x+u,.78,1.723)],.008,GOLD)
        jacket(d,i,x,.78,1.907,.242)
        for j in range(2+i%2):jacket(d,i,x,.78+j*.025,2.32,.242,True)
        sign(d,"本周推荐",(x,.809,2.475),.187,.054,BROWN)
    sign(d,"本周新书",(-.81,.657,2.549),.596,.174,WOOD)
    d.box((-2.322,.429,5.25),(2.204,.837,.304),BROWN,"WoodY")
    for i in range(6):
        x=-3.26+.334*i
        jacket(d,i,x,.848,5.274,.285)
        with face(d,(x,.848,5.224),BACK) as f:jacket(f,i,0,0,0,.272)
    with face(d,(-3.641,1.735,2.208),RIGHT) as f:sign(f,"本月精选",(0,0,0),.504,.717,WOOD)
    with face(d,(3.46,0,-1.68),LEFT) as f:
        banquette(f,.732,"537f86")
        for s in (-1,1):
            f.soft((s*.343,.447,.014),(.095,.291,.513),"538088","Fabric")
            f.box((s*.344,.587,.008),(.068,.018,.424),WOOD,"WoodZ")
    lampshade(d,3.519,.01,-2.483)
    with face(d,(3.912,.01,-4.317),LEFT) as f:
        shelf(f,1.306,1.10,3,False,"本周推荐",rng)
        sign(f,"本月精选",(0,1.735,.04),.562,.793,WOOD)
    pot(d,3.528,.01,-.839,1.65)
    with face(d,(2.49,.901,2.24),LEFT) as f:
        payment(f,-.258,0,.011)
        printer(f,.264,0,-.231)
        bag(f,.691,0,-.224,.181)
        for i in range(3):jacket(f,4-i,.48,.025*i,.019,.195,True)
        f.box((.721,.034,.019),(.196,.068,.086),WOOD,"WoodX")
        for i in range(6):
            sign(f,"spine"+str(9+i),(.643+i*.031,.098,.046),.022,.131,GOLD)
    with face(d,(3.983,1.83,2.336),LEFT) as f:sign(f,"bookstore",(0,0,0),1.566,.435,GOLD)
    sign(d,"员工通道",(3.16,1.55,-5.514),.402,.115,GOLD)



def cafe_table(d,x,z,width):
    d.box((x,.708,z),(width,.043,.677),"744234","WoodX")
    for tx in (-width*.31,width*.31):
        tube(d,(x+tx,.01,z),.171,.018,BROWN,"Metal")
        tube(d,(x+tx,.029,z),.037,.655,GOLD,"Metal")


def settings(d):
    # The animated cup / dessert belongs to Mio. Keep the middle of the table clear.
    for x in (-.16,.16):tube(d,(x,.731,0),.052,.003,"bd8253",n=18)
    d.box((.10,.769,.188),(.126,.076,.082),"ba7959","WoodX")
    d.box((.10,.808,.188),(.078,.003,.008),BROWN)
    d.quad([(.065,.809,.186),(.135,.809,.186),(.132,.839,.185),(.062,.861,.201)],WHITE)
    lampshade(d,-.169,.731,.179,.213)
    d.box((-.026,.741,.215),(.098,.018,.046),BROWN,"WoodX")
    with face(d,(-.026,.806,.206),BACK) as f:sign(f,"煮一杯时光",(0,0,0),.091,.13,BROWN)
    label(d,"煮一杯时光",(-.026,.806,.229),.091,.13)


def pendant(d,x,z):
    tube(d,(x,2.20,z),.006,1.12,BROWN)
    tube(d,(x,2.00,z),.162,.20,"be8547","Metal",.058,n=20)
    tube(d,(x,2.014,z),.138,.015,"ffdb8b","Lamp",n=20)
    d.soft((x,2.027,z),(.09,.106,.09),"ffdaa3","Lamp",1)


def cafe(d):
    label(d,"menu",(1.87,2.132,-4.128),1.474,.829)
    sign(d,"员工通道",(3.578,1.58,-4.239),.39,.114,WOOD)
    for z in (-.13,1.64):
        with face(d,(-3.43,0,z)) as f:settings(f)
        pendant(d,-3.43,z)
    for z in (.926,2.963):
        for s in (-1,1):
            with face(d,(3.424,0,z+s*.68),BACK if s==1 else FRONT) as f:
                banquette(f,1.625,"376662")
        cafe_table(d,3.417,z,1.529)
        pendant(d,3.417,z)
        with face(d,(3.959,0,z),RIGHT) as f:settings(f)
    cafe_table(d,.611,2.344,1.406)
    with face(d,(1.013,0,2.344),RIGHT) as f:settings(f)
    pendant(d,.61,2.34)
    for x in (.276,.96):
        for s in (-1,1):
            with face(d,(x,0,2.34+s*.682),BACK if s==1 else FRONT) as f:
                f.soft((0,.402,0),(.449,.055,.435),"634441","WoodX")
                for a in (-.17,.17):
                    for b in (-.167,.167):
                        f.line([(a*1.09,.011,b*1.12),(a,.395,b)],.03,WOOD,"WoodY")
                    f.line([(a,.402,-.181),(a,.748,-.232)],.03,WOOD,"WoodY")
                f.soft((0,.73,-.23),(.433,.241,.05),"61908c","Fabric")
    # Display details and barista prep.
    payment(d,1.528,1.006,-1.128)
    printer(d,3.136,1.006,-1.457)
    for x in (-1.218,-1.08,-.94):
        tube(d,(x,1.041,-1.203),.042,.065,"ffc771",cap=.047)
        tube(d,(x,1.106,-1.203),.047,.013,"884427")
        tube(d,(x,1.118,-1.207),.026,.024,WHITE,cap=.007)
        d.soft((x+.018,1.129,-1.198),(.018,.019,.017),"da4947",power=1)
    for i in range(5):
        x=-.109+i*.139
        col=("973922","986739","799551","523127","d39549")[i]
        tube(d,(x,.891,-3.807),.051,.223,col)
        tube(d,(x,1.114,-3.807),.051,.061,col,cap=.014)
        tube(d,(x,1.175,-3.807),.013,.074,GOLD,"Metal")
        d.box((x-.014,1.251,-3.807),(.07,.014,.011),GOLD,"Metal")
        tube(d,(x,.954,-3.807),.052,.093,WHITE,hollow=True)
        tube(d,(x,1.019,-3.807),.0523,.017,col,hollow=True)
    with face(d,(-4.468,0,-2.573),RIGHT) as f:
        for i,k in enumerate(["煮一杯时光","草莓牛奶"]):
            sign(f,k,((i-.5)*.566,1.51,.011),.445,.629,WOOD)
        f.box((0,1.049,.093),(1.76,.035,.227),WOOD,"WoodX")
        for x in (-.72,.71):pot(f,x,1.069,.079,.695)
    with face(d,(4.479,0,-1.704),LEFT) as f:
        sign(f,"cafe",(0,1.93,.03),1.304,.379,GOLD)
        f.box((0,1.397,.099),(1.69,.026,.191),WOOD,"WoodX")
        for i in range(6):
            x=(i-2.51)*.182
            tube(f,(x,1.41,.094),.059,.193,WHITE if i%3 else PEACH)
            tube(f,(x,1.604,.094),.06,.021,GOLD,"Metal")
            label(f,"cafe",(x,1.483,.154),.081,.033)
    d.box((-1.10,.883,-3.553),(.646,.02,.399),STEEL,"Metal")
    d.box((-1.10,.895,-3.538),(.599,.008,.32),"415466")
    d.line([(-1.14,.9,-3.77),(-1.14,1.191,-3.77),(-1.14,1.237,-3.704),
            (-1.14,1.237,-3.583),(-1.14,1.186,-3.554)],.021,STEEL,"Metal")
    d.soft((-2.209,.464,-3.748),(.61,.90,.61),"8abeb4","Metal",.21)
    d.box((-2.421,.653,-3.424),(.044,.209,.043),STEEL,"Metal")
    pot(d,-2.207,.913,-3.718,.783)
    pot(d,-3.871,.01,3.142,2.24)



# Packages share templates so changes to a silhouette or label carry across aisles.
SIZE=[(.192,.245),(.076,.214),(.152,.227),(.112,.199),
      (.078,.218),(.116,.161),(.109,.157),(.099,.186),
      (.133,.199),(.169,.215),(.093,.163),(.102,.181),
      (.079,.182),(.09,.205),(.098,.218),(.079,.163),
      (.121,.145),(.123,.145),(.164,.221),(.145,.183),
      (.103,.151),(.196,.214),(.084,.192),(.15,.219),
      (.094,.225),(.073,.16),(.086,.127),(.092,.08),
      (.18,.066),(.104,.116),(.084,.118),(.15,.163)]


def package(d,i):
    w,h=SIZE[i]
    color=PACKS[i][2]
    art="product"+str(i)
    if i in (0,2,3,9,19):
        # Gusseted bag; tapered flaps are sealed above and below the body.
        depth=.047 if i<4 else .039
        d.box((0,h*.50,0),(w*.946,h*.85,depth*2),color)
        for s in (-1,1):
            for up in (-1,1):
                y=h*(.5+.425*up)
                t=h*(.5+.49*up)
                d.quad([(-w*.473,y,s*depth),(w*.473,y,s*depth),(w*.5,t,0),(-w*.5,t,0)],color)
                d.quad([(s*w*.473,y,-depth),(s*w*.473,y,depth),(s*w*.5,t,0),(s*w*.5,t,0)],color)
        d.quad([(-w*.5,h*.985,0),(w*.5,h*.985,0),(w*.5,h,0),(-w*.5,h,0)],WHITE)
        label(d,art,(0,h/2,depth+.0008),.936*w,.84*h)
    elif i in (4,13,14,15,22,23,26,27,16,17):
        r=w*.49
        tapered=i in (16,17,26,27)
        base=r*(.76 if tapered else 1)
        bottle=i in (4,13,14,22,23)
        mid=h*(.77 if bottle else .93)
        tube(d,(0,0,0),base,mid,color,cap=r,n=8,hollow=True)
        if bottle:
            tube(d,(0,mid,0),r,h*.13,color,cap=r*.38,n=8,hollow=True)
            tube(d,(0,h*.9,0),r*.42,h*.1,WHITE,n=8)
        else:
            tube(d,(0,mid,0),r*1.034,h-mid,STEEL if i==15 else WHITE,n=8)
        # Wrap one printed panel around the three facets facing the aisle.
        x0,y0,x1,y1=UV[art]
        v=np.ones((2,4,11),"f")
        for j,t in enumerate(np.linspace(-3*pi/8,3*pi/8,4)):
            for k,l in enumerate((.03,.97)):
                rad=base*(1-l)+r*l+.00065
                v[k,j,:3]=[rad*sin(t),l*mid,rad*cos(t)]
                v[k,j,3:6]=[sin(t),0,cos(t)]
                v[k,j,9:]=[x0+(x1-x0)*j/3,y0 if k else y1]
        for j in range(3):
            d.batches["Print"].append(v[[0,0,1,0,1,1],[j,j+1,j+1,j,j+1,j]])
    elif i==28:
        d.box((0,.021,0),(w,.04,.153),NAVY)
        d.box((0,.043,0),(w*.94,.011,.145),WHITE)
        for k,c in enumerate(("cb7347","719f55","d98a30","dcb764")):
            d.box((.049,.052,.048-.033*k),(.06,.012,.028),c)
        d.box((0,.056,0),(w,.018,.153),"dfecff","Glass")
        label(d,art,(-.026,.066,0),.046,.149,top=True)
        label(d,art,(-.026,.031,.077),.046,.063)
    elif i in (29,30):
        y=h-.008
        col=NAVY if i==29 else WHITE
        shape=[(-w/2,.002),(w/2,.002),(.012,y),(-.012,y)]
        for s in (-1,1):
            d.quad([(x,z,.039*s) for x,z in shape],col)
        for j,(x,z) in enumerate(shape):
            u,t=shape[j-1]
            d.quad([(x,z,-.039),(u,t,-.039),(u,t,.039),(x,z,.039)],col)
            if i==30:d.line([(x,z,0),(u,t,0)],.011,"e58651")
        d.box((0,h-.009,0),(.022,.017,.083),PEACH)
        label(d,art,(0,h*.334,.0396),w*.414,h*.568)
    else:
        carton=i in (12,24,25)
        depth=w if carton else min(w,.118)*(.67 if i!=10 else .304)
        y=h-(.039 if carton else 0)
        d.box((0,y/2,0),(w,y,depth),WHITE if carton else color)
        label(d,art,(0,y*.5,depth*.5+.0008),.977*w,.98*y)
        if carton:
            for s in (-1,1):
                d.quad([(-w*.5,y,s*w*.5),(w*.5,y,s*w*.5),(w*.5,h-.005,0),(-w*.5,h-.005,0)],color)
                d.quad([(s*w*.5,y,w*.5),(s*w*.5,y,-w*.5),(s*w*.5,h-.005,0),(s*w*.46,h-.012,.001)],WHITE)
            d.quad([(-w*.5,h-.006,0),(w*.5,h-.006,0),(w*.5,h,0),(-w*.5,h,0)],WHITE)


class Stock:
    def __init__(self):
        self.items=[]
        self.rng=Random(71)
        for i in range(len(PACKS)):
            d=Draw(defaultdict(list))
            package(d,i)
            self.items.append({k:np.concatenate(v) for k,v in d.batches.items()})

    def row(self,d,width,y,z,departments,price=True,stack=False,bulk=False):
        """Alternate runs of products, with a corresponding card on the lip."""
        x=-width*.5
        j=0
        while x<width*.5-.065:
            i=departments[j%len(departments)]
            w,h=SIZE[i]
            if bulk:w=.201+.034*(i%3)
            run=min(int((width*.5-x)/(w+.004)),self.rng.randint(2,4))
            if not run:break
            if price:label(d,"price"+str(i),(x+run*(w+.004)*.5,y-.021,z+.002),.091,.038)
            for k in range(run):
                dx=x+w*.5
                atz=z-.091-self.rng.uniform(0,.025)
                if bulk:
                    tint=PACKS[i][2]
                    d.box((dx,y+.116,atz-.042),(w,.232,.233),tint)
                    label(d,"product"+str(i),(dx,y+.116,atz+.076),w*.828,.228)
                else:
                    mount(d,self.items[i],(dx,y,atz),0)
                if stack and h<.096:
                    mount(d,self.items[i],(dx,y+h+.001,atz),0)
                x+=w+.006
            j+=1


def hung(d,key,x,y,z,ceiling,w):
    for s in (-1,1):
        d.line([(x+w*.365*s,ceiling,z),(x+w*.365*s,y+w*.14,z)],.011,STEEL)
    for s in (1,-1):
        with face(d,(x,y,z+s*.021),0 if s>0 else pi) as f:sign(f,key,(0,0,0),w,w*.299,GOLD)


def gondola(d,stock,x,z,wide,section):
    length,width=(5.74,.924) if wide else (3.81,.768)
    levels=6 if wide else 5
    height=.301*levels+.08
    top=z+length/2
    d.box((x,height/2,z),(.068,height,length),"e7dfcc")
    d.box((x,.077,z),(width-.096,.134,length-.046),NAVY)
    for u in np.linspace(z-length/2,top,6 if wide else 4):
        d.box((x,height*.5,u),(.151,height,.034),"b6b5a9","Metal")
    for i in range(levels+1):
        y=.168+.295*i
        depth=width-i*.011
        d.box((x,y-.021,z),(depth,.041,length),"ddd6be")
        d.box((x,y-.044,z),(depth+.003,.008,length+.004),MINT if wide else BLUE)
        if i==levels:continue
        for s in (1,-1):
            j=section if wide or s==-1 else (section+1)%6
            kinds=[4*j+(k+i+1)%4 for k in range(4)]
            with face(d,(x+s*depth*.5,y,z),RIGHT*s) as f:
                stock.row(f,length-.026,0,0,kinds,bulk=wide and i in (0,1,5))
    # The final bay is a shallow, fully stocked end cap, not a blank partition.
    d.box((x,height/2,top),(width,height,.03),NAVY)
    for i in range(levels-1):
        y=.177+.3*i
        d.box((x,y-.021,top+.115),(width,.042,.215),WHITE)
        with face(d,(x,y,top+.225)) as f:
            stock.row(f,width-.023,0,0,[4*section+(i+k+1)%4 for k in range(4)])
    sign(d,AISLES[section],(x,height-.066,top+.046),width*.90,width*.268,GOLD)
    if wide:hung(d,AISLES[section],x,2.582,top,4.29,1.19)


def meals(d,stock,width):
    d.box((0,1.055,-.311),(width,2.08,.158),STEEL,"Metal")
    for s in (-1,1):
        d.box((s*width/2,.978,0),(.046,1.924,.78),STEEL,"Metal")
        with face(d,(s*(width/2+.025),1.29,0),RIGHT*s) as f:
            label(f,"草莓牛奶" if s==1 else "果蔬到店",(0,0,0),.596,.842)
    d.box((0,.241,.011),(width,.433,.734),"738398")
    d.box((0,1.938,.011),(width,.271,.773),"477998")
    sign(d,"便当 · 饭团",(0,1.934,.402),.83,.231,GOLD,"LampPrint")
    for j in range(8):d.box((0,.123+.03*j,.384),(width-.191,.011,.005),NAVY)
    for i in range(5):
        y=.475+i*.267
        z=.393-.028*i
        d.box((0,y-.021,(z-.232)/2),(width-.056,.042,z+.232),WHITE)
        d.box((0,y+.212,-.206),(width-.091,.014,.039),"c6e6ff","Lamp")
        kinds=[(28,29,28),(30,28,30),(28,29,28,30),(29,30,29),(25,26,27)][i]
        stock.row(d,width-.088,y,z+.003,kinds,stack=True)
        stock.row(d,width-.088,y,z-.18,kinds,price=False,stack=True)


def cold(d,stock,wide):
    # Work within the original glazed cabinets and their individual door frames.
    x,z,width=(-.13,-7.474,10.637) if wide else (-.66,-5.464,6.367)
    sections=5 if wide else 3
    rows=((12,13,15,14),(24,24,25,27),(27,25,24,26),(26,24,27,25),(31,31,31,28))
    for i in range(sections):
        xx=x+(i-(sections-1)/2)*width/sections
        with face(d,(xx,0,z+.285)) as f:
            key="冷冻食品" if i==4 else "冷藏饮品"
            sign(f,key,(0,2.008,.119),.528,.155,STEEL,"LampPrint")
            for j in range(4):
                seq=rows[i]
                seq=seq[j:]+seq[:j]
                level=.342+j*.369
                f.box((0,level-.021,.009),(2.013,.042,.015),WHITE)
                stock.row(f,1.938,level,.018,seq,stack=True)
                f.box((0,level+.299,-.20),(1.949,.025,.043),"9bd3ff","Display")
    center=(-9.533,0,-3.732) if wide else (-4.053,0,-2.67)
    with face(d,center,RIGHT) as f:meals(f,stock,5.11 if wide else 3.64)



def baskets(d,x,z):
    for i in range(7):
        y=.01+.038*i
        width=.437
        d.box((x,y+.028,z),(width,.056,.328),MINT)
        for u in (-1,1):
            d.box((x+u*width/2,y+.133,z),(.019,.216,.33),MINT)
            d.box((x,y+.227,z+u*.163),(width,.035,.014),NAVY)
            for a in np.linspace(-.2,.2,14):
                d.box((x+a,y+.12,z+u*.16),(.014,.195,.008),MINT)
    d.line([(x-.107,.464,z-.16),(x-.218,.492,z-.11),
            (x-.218,.492,z+.11),(x-.107,.464,z+.16)],.016,NAVY)


def cartons(d,x,y,z,layers=1):
    for i in range(layers):
        b=y+.293*i
        d.box((x,b+.145,z),(.46,.291,.395),"bd8258")
        d.box((x,b+.289,z),(.039,.006,.396),"e0b579")
        d.box((x,b+.219,z+.199),(.038,.142,.003),"deb06f")
        label(d,"欢迎光临",(x-.126,b+.124,z+.20),.159,.051)


def produce(d):
    # V2 already has three wood-slat islands of plum, tomato, citrus and squash.
    # Add greens, squash and boxed gifts on the quieter street side.
    for x,z,w in [(-8.616,3.287,1.174),(-6.112,5.706,2.396)]:
        d.box((x,.404,z),(w,.782,.862),WOOD,"WoodX")
        for y in (.075,.158,.242,.325,.408,.491,.574,.658,.741,.824):
            for s in (-1,1):d.box((x,y,z+.434*s),(w,.071,.033),"ba8561","WoodX")
        for s in (-1,1):d.box((x+w*s*.495,.80,z),(.043,.121,.862),WOOD)
        sign(d,"时令果蔬",(x,.558,z+.47),.615,.184,WOOD)
    rng=Random(61)
    for i in range(5):
        for j in range(4):
            x,z=-8.996+.187*i,3.01+.187*j
            if j<2:
                d.soft((x,.885,z),(.18,.18,.185),"a2be65",power=.93)
                for k in range(7):
                    a,b=sin(k*2.4),cos(k*2.4)
                    d.quad([(x+.051*a,.806,z+.051*b),(x+.089*a-b*.034,.84,z+.089*b+a*.034),
                           (x+a*.087,.908+.039*rng.random(),z+b*.087),(x+a*.091+b*.033,.859,z+b*.091-a*.033)],
                           rng.choice(("779a4e","82ab60","526f42")))
            else:
                for k in range(8):
                    tube(d,(x+.041*sin(k*pi/4),.799,z+.041*cos(k*pi/4)),.026,.111,
                         "e69138" if j==2 else "63743d",cap=.046,n=7)
                tube(d,(x,.889,z),.051,.059,"705b32",cap=.014,n=6)
    for i in range(7):
        for j in range(3):
            x,z=-7.102+.33*i,5.461+j*.243
            d.box((x,.833,z),(.32,.072,.239),"ebce9e")
            for a in (-.10,0,.10):
                for b in (-.052,.052):
                    c=("bf453d","e89446","eab439")[i%3]
                    tube(d,(x+a,.864,z+b),.038,.043,c,cap=.05,n=9)
                    tube(d,(x+a,.907,z+b),.05,.042,c,cap=.022,n=9)
            label(d,"果蔬到店",(x,.951,z),.078,.107,top=True)
            d.box((x,.899,z),(.306,.12,.225),"deeaf5","Glass")
    # A loose top layer breaks up the rows. Stems and leaves remain visible
    # from above when the inspection camera follows the pointing hand.
    for xx,zz,base,col in [
        (-6.295,3.229,.828,"d44b38"),(-5.689,3.288,.866,"ebb233"),
        (-5.082,3.352,.862,"879c48"),(-6.249,2.79,.864,"a6b95a"),
        (-5.643,2.853,.866,"ffcc49"),(-2.53,2.669,.86,"cc452f"),
    ]:
        for i in range(5):
            a=i*2.41
            x,z=xx+.138*sin(a),zz+.077*cos(a)
            d.soft((x,base+.047,z),(.095,.097,.095),col,power=.93)
            d.line([(x,base+.09,z),(x+.008,base+.11,z)],.005,WOOD)
            stem=[x+.006,base+.104,z]
            tip=[x+.048,base+.115,z]
            mid=[x+.034,base+.118,z]
            for s in (-1,1):
                d.quad([stem,mid,tip,[x+.025,base+.113,z+s*.011]],"557548")
    hung(d,"时令果蔬",-6.02,2.53,3.087,4.32,1.43)
    for u in (-6.88,-3.143):
        sign(d,"时令果蔬",(u,1.009,2.645 if u<-5 else 2.522),.207,.068,GOLD)
    sign(d,"果蔬到店",(-7.931,1.548,-7.976),.74,1.06,GOLD)
    sign(d,"草莓牛奶",(-6.949,1.548,-7.976),.74,1.06,GOLD)
    with face(d,(-8.549,1.77,8.011),BACK) as f:sign(f,"果蔬到店",(0,0,0),.608,.874,GOLD)
    with face(d,(-9.983,1.71,1.31),RIGHT) as f:sign(f,"果蔬到店",(0,0,0),.82,1.179,GOLD)
    baskets(d,-1.255,7.188)
    baskets(d,-.79,7.188)
    for x in (6.124,6.59,7.056):cartons(d,x,.01,-7.695,2 if x>6.5 else 3)
    d.box((6.42,.154,-6.864),(.97,.078,.549),STEEL,"Metal")
    d.line([(6.87,.19,-6.65),(6.87,.888,-6.65),(6.87,.888,-7.085),(6.87,.18,-7.085)],.03,NAVY)
    cartons(d,6.194,.194,-6.871,2)
    for u in (-1,1):
        for v in (-1,1):d.soft((6.417+u*.392,.081,-6.864+v*.188),(.141,.141,.043),NAVY,power=.79)


def automatic_doors(d):
    # The game slides the leaves' frame and pane together by .80 m.
    # The guide rail sits behind the fixed sill, not through it.
    d.box((-.32,2.493,5.824),(3.608,.23,.126),NAVY,"Metal")
    d.box((-.32,2.512,5.756),(.146,.076,.04),"24293c")
    d.box((-.32,2.575,5.956),(1.878,.226,.17),STEEL)
    for i,name in ((1,"DoorEast"),(-1,"DoorWest")):
        x,z=-.32+.462*i,5.813
        for u in (-.445,.445):
            d.box((x+u,1.238,z),(.034,2.381,.051),STEEL,name)
        for y in (.057,2.373):
            d.box((x,y,z),(.90,.077,.06),STEEL,name)
        for y,h,c in [(.988,.063,"6cbda9"),(.937,.013,WHITE)]:
            d.box((x,y,z),(.881,h,.009),c,name)
        d.quad([(x-.44,.085,z),(x+.44,.085,z),(x+.44,2.348,z),(x-.44,2.348,z)],
               "c1ecf3","Glass"+name)
        d.box((-.32+i*.957,1.206,5.969),(.07,2.404,.235),STEEL,"Metal")


def grocery(d,wide):
    stock=Stock()
    cold(d,stock,wide)
    if wide:
        produce(d)
        for i in range(6):gondola(d,stock,-5.72+2.8*i,-2.55,True,i)
        for i,x in enumerate([4.03,6.48,8.91]):
            hung(d,"lane"+str(i),x,2.308,4.422,4.332,.708)
            rail(d,x-1.276,2.001,1.217)
            with face(d,(x-.181,.901,4.056),LEFT) as f:
                payment(f,-.255,0,.068)
                printer(f,-.130,0,-.375)
                f.box((.03,.009,0),(.206,.018,.193),NAVY)
                f.box((.03,.019,0),(.151,.005,.134),"789caa","Display")
                bag(f,-.884,0,-.12)
        sign(d,"员工通道",(8.554,1.57,-8.012),.463,.141,GOLD)
        with face(d,(9.983,1.58,1.72),LEFT) as f:sign(f,"草莓牛奶",(0,0,0),.624,.897,GOLD)
        return
    automatic_doors(d)
    for i,x in enumerate((-2,.138,2.28)):
        gondola(d,stock,x,-1.577,False,(2,4,0)[i])
    for name,lo,hi in ROWS:
        x,y,z=(hi+lo)/2
        level=int(name.split("level ")[1][:1])
        if name.startswith("Household"):
            with face(d,(3.954,lo[1],z),LEFT) as f:
                stock.row(f,3.934,0,0,[20+(level+j)%4 for j in range(4)])
        else:
            for i in (-1,1):
                with face(d,(x,lo[1],z+i*.317),FRONT if i>0 else BACK) as f:
                    stock.row(f,1.12,0,0,[8+(level+j)%4 for j in range(4)])
    with face(d,(2.912,.90,3.111),LEFT) as f:
        payment(f,-.152,0,.234)
        printer(f,.265,0,-.203)
        bag(f,-.739,0,.047,.195)
        f.box((.142,.021,.121),(.106,.033,.086),NAVY)
        f.line([(.142,.034,.108),(.142,.115,.073)],.021,STEEL,"Metal")
        f.soft((.143,.109,.083),(.038,.034,.081),NAVY)
        f.box((.143,.109,.13),(.036,.009,.006),PEACH,"Display")
        sign(f,"热食",(1.237,.474,.11),.262,.082,GOLD)
        with face(f,(1.237,.474,.086),BACK) as g:label(g,"热食",(0,0,0),.262,.082)
    with face(d,(4.475,0,3.18),LEFT) as f:
        sign(f,"convenience",(.18,2.216,0),1.699,.446,GOLD,"LampPrint")
        for u in (-1,1):
            sign(f,"草莓牛奶" if u==1 else "果蔬到店",(u*1.03,1.429,0),.402,.588,STEEL)
        f.box((0,.54,.09),(2.439,1.057,.181),"b0bfbc")
        f.box((0,1.368,.065),(1.278,.036,.149),STEEL,"Metal")
        stock.row(f,1.26,1.39,.162,[10,12,20,10],price=False)
        f.box((1.946,1.082,0),(.891,2.146,.058),"8a8981")
        sign(f,"员工通道",(1.947,1.421,.034),.325,.097,STEEL)
        f.box((1.613,1.078,.063),(.112,.015,.062),NAVY,"Metal")
    with face(d,(-3.37,0,2.056),RIGHT) as f:
        f.box((0,.42,0),(1.077,.819,.563),WOOD,"WoodY")
        stock.row(f,1.062,.831,.269,[18,10,8])
        stock.row(f,1.058,.831,.027,[18,10,8],price=False)
        sign(f,"草莓牛奶",(0,1.165,-.206),.436,.638,STEEL)
    with face(d,(-4.488,0,5.546),RIGHT) as f:sign(f,"草莓牛奶",(0,1.206,0),.369,.533,STEEL)
    with face(d,(-4.487,0,.34),RIGHT) as f:
        sign(f,"冷藏饮品",(0,1.80,0),1.311,.359,STEEL)
        f.box((0,.487,.221),(1.363,.949,.387),STEEL)
        for i in (0,1):stock.row(f,1.314,.963,.407-.169*i,[12,13,15],price=not i)
    d.box((-3.71,.779,5.644),(.155,.097,.117),WHITE)
    d.box((-3.71,.827,5.645),(.091,.005,.008),NAVY)
    d.quad([(-3.752,.832,5.644),(-3.664,.832,5.644),(-3.661,.891,5.623),(-3.745,.864,5.628)],WHITE)
    with face(d,(-3.754,.861,5.488),RIGHT) as f:sign(f,"煮一杯时光",(0,0,0),.152,.231,WOOD)
    sign(d,"员工通道",(3.414,1.57,-6.013),.392,.115,STEEL)
    cartons(d,4.119,.013,-4.877,2)


if __name__ == "__main__":
    make_prints()
