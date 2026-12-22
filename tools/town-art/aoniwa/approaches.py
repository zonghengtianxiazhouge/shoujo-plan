"""A threshold continues from the recessed gate to the public footpath.
Front parking strips, brick edges and stepping stones use the house's
actual alignment; there is no ring of generic turf around every block.
"""
yardSeed=random.getstate();random.seed(3129)
def apron(n,x,z,s,depth,key,drive):
 def lay(u,v,w,d,c,y=.015,a=0):
  flat(x+s*u,y,z+s*v,w,d,c,a)
 def bed(a,b,W,L,c):
  lay(a,b,W,L,c,.008)
  for v in [b-.5*L,b+.5*L]:lay(a,v,W,.06,'937d6d',.017)
  for u in [a-W*.5,a+W*.5]:lay(u,b,.047,L,'998676',.016)
 # +Z in yard space points to the kerb. The first 3.5 m already have paving.
 cur=3.516;L=depth-cur;v=cur+L*.5
 if n in households:
  index=list(households).index(n)
  bed(0,v,9.964,L,['bbb4a7','b2a78c','cec4b7','b1ac96'][index])
  lay(0,v,1.832,L,'8c8170',.014)
  if index==3:
   # Offset courses of terracotta, pale joints and a navy slate border.
   rows=round(L/.111)
   for j in range(rows):
    for k in range(8+j%2):
     w=.204;left=max(-.816,k*w-.816-j%2*w*.5);right=min(.816,(k+1)*w-.816-j%2*w*.5)
     lay(.5*(left+right),cur+(j+.5)*L/rows,right-left-.007,L/rows-.006,pick(['9e6551','b57e60','a57156','c48b6d']),.023)
  else:
   m=[2,1,3][index];M=round(L/[.48,.431,.533][index])
   for j in range(M):
    for k in range(m):
     u=(k-(m-1)*.5)*1.636/m
     c=pick(['c3bcae','b0a99c','b7aea1']) if index!=2 else ['d7afa2','ece0cf'][(j+k)%2]
     lay(u,cur+(j+.5)*L/M,1.636/m-.026,L/M-.022,c,.023)
  for q in [-1,1]:
   lay(q*.866,v,.083,L,iron if index==3 else '938a80',.024)
   # A scattering of little stones under the drip-line of the hedge.
   for k in range(68):
    lay((1.501+k*.05)*q,cur+.339+U(-.139,.169),U(.028,.094),U(.024,.061),pick(['978f83','b2a89c','a69e8b']),.028,U(-1,1))
   lay(q*3.316,depth-.163,3.309,.129,'8c8375',.014)
   for j in range(9):
    lay(q*(1.866+j*.361),depth-.163,.352,.116,'b4ad9f',.019)
  return
 if drive:
  bed(-2.152,v,6.133,L,pick(['a3a49d','bdb6a8','b9b9a7']))
  for U1 in [-2.051,-4.258]:
   lay(U1,v,.065,L,'817e6c',.019)
  for j in range(3):lay(-3.152,cur+L*(.01+.477*j),3.909,.015,'817e6c',.021)
 else:
  bed(0,v,2.138,L,pick(['a3a49d','bdb6a8','b9b9a7','8f9380']))
 count=round(L/(.431 if key%2 else .656))
 for j in range(count):
  t=cur+L*(j+.5)/count
  if key%3==0:lay(.058*(-1)**j,t,1.416,L/count-.069,pick(['b4ad9f','b8b1a3','b3ada2']),.021)
  elif key%3==1:
   for q in [-1,1]:lay(q*.387,t,.754,L/count-.024,pick(['b1a296','c7b8a5','a09787']),.022)
  else:lay(0,t,1.564,L/count-.019,'bdb6a8',.022)
 if key%3==0:
  for q in ([-1,1] if not drive else [1]):
   bed(q*3.003,v,3.778,L,'8c9e6a')
   for j in range(5):lay(q*(1.497+j*.758),depth-.156,.747,.226,'b6ab96',.016)

drives={(round(x),round(z)) for k,x,y,z,a in plan['items'] if k=='drive'}
courts=[(k,x,z,1 if abs(a)<1.57 else -1) for k,x,_,z,a in plan['items'] if k in households or k in infill or k.startswith('house')]
# These are flat, low surfaces like the existing roads: no shadow casters.
with model('roadAprons'):
 for key,(k,x,z,s) in enumerate(courts):
  depth=min(abs(v-z) for u,v,a,b in plan['streets'] if v==b and u<x<a and (v-z)*s>0)-5.148
  assert 4.441<depth<10,(k,x,z,depth)
  if k not in infill:apron(k,x,z,s,depth,key,(round(x-3.151*s),round(z)) in drives)
 for k,x,z,s in courts:
  if k=='familyGarden':
   flat(x,.014,z+s*.711,9.941,1.492,'856946')
   for j in range(3):flat(x+1.977,.021,z+s*(1.137+j*.574),1.173,.459,'ae9c80')
  elif k in infill:apronStone(x,z,*infill[k],s)
assert len(plots)==sum(1 for k,x,z,s in courts if k in infill)
place('roadAprons',0,0,0)
random.setstate(yardSeed)
