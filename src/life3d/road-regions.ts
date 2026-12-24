// Generated from qualified GLB mesh/face signatures; bounds are world metres.
export const roadRegions={
  "street.glb": {
    "slot": "Asphalt",
    "signature": [
      2400,
      3600,
      [
        -95.02999877929688,
        -0.07900000363588333,
        -39.5,
        95.02999877929688,
        4.167500019073486,
        49.0
      ]
    ],
    "sha256": "176970f459fa241863b6a4fa23147e3a7cf4179f742c1bed2c2c767de7279133",
    "mask": "vec4 rrClassify(vec3 pt,vec3 normalW,vec3 colour){\nif(abs(normalW.y)<.975)return vec4(0.);\nif(pt.y>=-0.0004800&&pt.y<=0.0004800&&pt.x>=-90.0060000&&pt.x<=90.0060000&&pt.z>=-2.8060000&&pt.z<=2.8060000&&rrColor(colour,vec3(28.0000000,39.0000000,51.0000000),vec3(28.0000000,39.0000000,51.0000000)))return vec4(0.0000000,pt.z-(0.0000000),2.8000000,1.);\nif(pt.y>=-0.0004800&&pt.y<=0.0004800&&pt.x>=-23.8060000&&pt.x<=-18.1940000&&pt.z>=2.7940000&&pt.z<=49.0060000&&rrColor(colour,vec3(17.0000000,20.0000000,34.0000000),vec3(17.0000000,20.0000000,34.0000000)))return vec4(1.0000000,pt.x-(-21.0000000),2.8000000,1.);\nif(pt.y>=-0.0014800&&pt.y<=-0.0005200&&pt.x>=-95.0360000&&pt.x<=-89.9040000&&pt.z>=-39.5060000&&pt.z<=39.5060000&&rrColor(colour,vec3(14.0000000,16.0000000,38.0000000),vec3(14.0000000,16.0000000,38.0000000)))return vec4(1.0000000,pt.x-(-92.4700000),2.5600000,1.);\nif(pt.y>=-0.0014800&&pt.y<=-0.0005200&&pt.x>=89.9040000&&pt.x<=95.0360000&&pt.z>=-39.5060000&&pt.z<=39.5060000&&rrColor(colour,vec3(14.0000000,16.0000000,38.0000000),vec3(14.0000000,16.0000000,38.0000000)))return vec4(1.0000000,pt.x-(92.4700000),2.5600000,1.);\nreturn vec4(0.);\n}"
  },
  "field.glb": {
    "slot": "Asphalt",
    "signature": [
      2528,
      5964,
      [
        -159.0,
        -0.08799999952316284,
        -124.05000305175781,
        159.0,
        1.940000057220459,
        119.75
      ]
    ],
    "sha256": "d7d9c61e567c65f45af2006a35ad2cedbdb0662fa71ba55b16f8568c59d21da8",
    "mask": "vec4 rrClassify(vec3 pt,vec3 normalW,vec3 colour){\nif(abs(normalW.y)<.975)return vec4(0.);\nif(pt.y>=-0.0574800&&pt.y<=-0.0565200&&pt.x>=-159.0060000&&pt.x<=159.0060000&&pt.z>=111.2940000&&pt.z<=117.9060000&&rrColor(colour,vec3(28.0000000,39.0000000,51.0000000),vec3(28.0000000,39.0000000,51.0000000)))return vec4(2.0000000,pt.z-(114.6000000),3.3000000,1.);\nif(pt.y>=-0.0574800&&pt.y<=-0.0565200&&pt.x>=-159.0060000&&pt.x<=159.0060000&&pt.z>=-122.2060000&&pt.z<=-115.5940000&&rrColor(colour,vec3(28.0000000,39.0000000,51.0000000),vec3(28.0000000,39.0000000,51.0000000)))return vec4(2.0000000,pt.z-(-118.9000000),3.3000000,1.);\nif(pt.y>=-0.0534800&&pt.y<=-0.0525200&&pt.x>=65.7940000&&pt.x<=72.2060000&&pt.z>=-114.0060000&&pt.z<=114.0060000&&rrColor(colour,vec3(28.0000000,39.0000000,51.0000000),vec3(28.0000000,39.0000000,51.0000000)))return vec4(2.0000000,pt.x-(69.0000000),3.2000000,1.);\nreturn vec4(0.);\n}"
  },
  "park.glb": {
    "slot": "Asphalt",
    "signature": [
      3224,
      10068,
      [
        -68.0,
        -0.05550000071525574,
        -42.36000061035156,
        68.0,
        1.3700000047683716,
        42.36000061035156
      ]
    ],
    "sha256": "561458e47c892e5d09d45189254567f7ca9afd6cfb9548c6bf5625b44643d831",
    "mask": "vec4 rrClassify(vec3 pt,vec3 normalW,vec3 colour){\nif(abs(normalW.y)<.975)return vec4(0.);\nif(pt.y>=-0.0049800&&pt.y<=-0.0040200&&pt.x>=-68.0060000&&pt.x<=68.0060000&&pt.z>=36.0540000&&pt.z<=42.3660000&&rrColor(colour,vec3(14.0000000,16.0000000,31.0000000),vec3(14.0000000,16.0000000,31.0000000)))return vec4(3.0000000,pt.z-(39.2100000),3.1500000,1.);\nif(pt.y>=-0.0049800&&pt.y<=-0.0040200&&pt.x>=-68.0060000&&pt.x<=68.0060000&&pt.z>=-42.3660000&&pt.z<=-36.0540000&&rrColor(colour,vec3(14.0000000,16.0000000,31.0000000),vec3(14.0000000,16.0000000,31.0000000)))return vec4(3.0000000,pt.z-(-39.2100000),3.1500000,1.);\nif(pt.y>=-0.0049800&&pt.y<=-0.0040200&&pt.x>=-51.2160000&&pt.x<=-45.0040000&&pt.z>=-35.9910000&&pt.z<=35.9910000&&rrColor(colour,vec3(17.0000000,20.0000000,32.0000000),vec3(17.0000000,20.0000000,32.0000000)))return vec4(3.0000000,pt.x-(-48.1100000),3.1000000,1.);\nif(pt.y>=-0.0049800&&pt.y<=-0.0040200&&pt.x>=45.0040000&&pt.x<=51.2160000&&pt.z>=-35.9910000&&pt.z<=35.9910000&&rrColor(colour,vec3(17.0000000,20.0000000,32.0000000),vec3(17.0000000,20.0000000,32.0000000)))return vec4(3.0000000,pt.x-(48.1100000),3.1000000,1.);\nreturn vec4(0.);\n}"
  },
  "river.glb": {
    "slot": "Asphalt",
    "signature": [
      3546,
      12072,
      [
        -145.0,
        0.9004999995231628,
        -82.28302001953125,
        145.0,
        3.884500026702881,
        63.67210006713867
      ]
    ],
    "sha256": "03e538a8b6ec1586d1d62f5f95132fa90c166c29ee2a7f566555997b61b64a74",
    "mask": "vec4 rrClassify(vec3 pt,vec3 normalW,vec3 colour){\nif(abs(normalW.y)<.975)return vec4(0.);\nif(pt.y>=0.9455200&&pt.y<=0.9464800&&pt.x>=-109.0060000&&pt.x<=54.0060000&&pt.z>=-125.0060000&&pt.z<=125.0060000&&rrColor(colour,vec3(14.0000000,17.0000000,23.0000000),vec3(18.0000000,21.0000000,26.0000000)))return vec4(4.0000000,pt.z-(0.0000000),3.0000000,1.);\nif(pt.y>=2.5695200&&pt.y<=2.5704800&&pt.x>=-109.0060000&&pt.x<=70.0060000&&pt.z>=-125.0060000&&pt.z<=125.0060000&&rrColor(colour,vec3(14.0000000,16.0000000,26.0000000),vec3(22.0000000,25.0000000,43.0000000)))return vec4(4.0000000,pt.z-(0.0000000),3.0000000,1.);\nif(pt.y>=3.8840200&&pt.y<=3.8849800&&pt.x>=71.0440000&&pt.x<=77.6560000&&pt.z>=-32.4105500&&pt.z<=11.6014500&&rrColor(colour,vec3(16.0000000,18.0000000,26.0000000),vec3(16.0000000,18.0000000,26.0000000)))return vec4(5.0000000,pt.x-(74.3500000),3.3000000,1.);\nif(pt.y>=0.9425200&&pt.y<=3.8844800&&pt.x>=70.6040000&&pt.x<=78.0960000&&pt.z>=-56.4105500&&pt.z<=-32.3985500&&rrColor(colour,vec3(20.0000000,22.0000000,35.0000000),vec3(20.0000000,22.0000000,35.0000000)))return vec4(5.0000000,pt.x-(74.3500000),3.7400000,1.);\nif(pt.y>=0.9425200&&pt.y<=3.8844800&&pt.x>=70.6040000&&pt.x<=78.0960000&&pt.z>=11.5894500&&pt.z<=35.6014500&&rrColor(colour,vec3(20.0000000,22.0000000,35.0000000),vec3(20.0000000,22.0000000,35.0000000)))return vec4(5.0000000,pt.x-(74.3500000),3.7400000,1.);\nreturn vec4(0.);\n}"
  },
  "room.glb": {
    "slot": "Outside",
    "signature": [
      63516,
      98832,
      [
        -83.0,
        -6.021999835968018,
        -114.0,
        83.0,
        13.429880142211914,
        71.0
      ]
    ],
    "sha256": "5c380a234e77ee3f7cefb63f958f9f6b15109b819a44c1ffc9f59a916ee0ddb2",
    "mask": "vec4 rrClassify(vec3 pt,vec3 normalW,vec3 colour){\nif(abs(normalW.y)<.975)return vec4(0.);\nif(pt.y>=-4.4304800&&pt.y<=-4.4295200&&pt.x>=-71.0060000&&pt.x<=71.0060000&&pt.z>=-9.7260000&&pt.z<=-5.1740000&&rrColor(colour,vec3(20.0000000,22.0000000,39.0000000),vec3(20.0000000,22.0000000,39.0000000)))return vec4(6.0000000,pt.z-(-7.4500000),2.2700000,1.);\nif(pt.y>=-4.4304800&&pt.y<=-4.4295200&&pt.x>=-68.0060000&&pt.x<=68.0060000&&pt.z>=-21.7560000&&pt.z<=-18.0440000&&rrColor(colour,vec3(36.0000000,43.0000000,56.0000000),vec3(36.0000000,43.0000000,56.0000000)))return vec4(6.0000000,pt.z-(-19.9000000),1.8500000,1.);\nreturn vec4(0.);\n}"
  },
  "cafe.glb": {
    "slot": "Outside",
    "signature": [
      59076,
      91578,
      [
        -36.0,
        -0.22599999606609344,
        -36.0,
        36.0,
        12.084600448608398,
        36.0
      ]
    ],
    "sha256": "56a16a6568b02ebe2db81270e494c1dd8fed041b01f641f5743ae3630c8719f1",
    "mask": "vec4 rrClassify(vec3 pt,vec3 normalW,vec3 colour){\nif(abs(normalW.y)<.975)return vec4(0.);\nif(abs(pt.y+.134)<.00048&&rrColor(colour,vec3(32.,35.,50.),vec3(32.,35.,50.))){\nfloat dpz=pt.z-4.2500000;\nfloat bpz=rrBox(dpz,2.31,8.12,.045)*(1.-smoothstep(13.85,16.4,abs(pt.x)));\nif(bpz>.002)return vec4(7.,dpz-5.215,2.905,bpz);\nfloat dnx=-pt.x-4.5000000;\nfloat bnx=rrBox(dnx,2.31,8.12,.045)*(1.-smoothstep(13.85,16.4,abs(pt.z)));\nif(bnx>.002)return vec4(7.,dnx-5.215,2.905,bnx);\nfloat dpx=pt.x-4.5000000;\nfloat bpx=rrBox(dpx,2.31,8.12,.045)*(1.-smoothstep(13.85,16.4,abs(pt.z)));\nif(bpx>.002)return vec4(7.,dpx-5.215,2.905,bpx);\nfloat dnz=-pt.z-4.2500000;\nfloat bnz=rrBox(dnz,2.31,8.12,.045)*(1.-smoothstep(13.85,16.4,abs(pt.x)));\nif(bnz>.002)return vec4(7.,dnz-5.215,2.905,bnz);\n}\nreturn vec4(0.);\n}"
  },
  "cinema.glb": {
    "slot": "Outside",
    "signature": [
      17708,
      28146,
      [
        -36.0,
        -0.22599999606609344,
        9.0649995803833,
        36.0,
        12.084600448608398,
        34.900001525878906
      ]
    ],
    "sha256": "e2812b5da6f51c022f1c6974651f71a4cb49223ff3cc930dcbff6312c8e6941e",
    "mask": "vec4 rrClassify(vec3 pt,vec3 normalW,vec3 colour){\nif(abs(normalW.y)<.975)return vec4(0.);\nif(abs(pt.y+.134)<.00048&&rrColor(colour,vec3(32.,35.,50.),vec3(32.,35.,50.))){\nfloat dpz=pt.z-9.0000000;\nfloat bpz=rrBox(dpz,2.31,8.12,.045)*(1.-smoothstep(13.85,16.4,abs(pt.x)));\nif(bpz>.002)return vec4(7.,dpz-5.215,2.905,bpz);\n}\nreturn vec4(0.);\n}"
  },
  "bookstore.glb": {
    "slot": "Outside",
    "signature": [
      46524,
      72492,
      [
        -36.0,
        -0.22599999606609344,
        -36.0,
        36.0,
        12.084600448608398,
        36.0
      ]
    ],
    "sha256": "278dece2cab4b6bc6f66baa68c9949acae0c125171c12cbfd96d6b10b8a216ee",
    "mask": "vec4 rrClassify(vec3 pt,vec3 normalW,vec3 colour){\nif(abs(normalW.y)<.975)return vec4(0.);\nif(abs(pt.y+.134)<.00048&&rrColor(colour,vec3(32.,35.,50.),vec3(32.,35.,50.))){\nfloat dpz=pt.z-5.5000000;\nfloat bpz=rrBox(dpz,2.31,8.12,.045)*(1.-smoothstep(13.85,16.4,abs(pt.x)));\nif(bpz>.002)return vec4(7.,dpz-5.215,2.905,bpz);\nfloat dnx=-pt.x-4.0000000;\nfloat bnx=rrBox(dnx,2.31,8.12,.045)*(1.-smoothstep(13.85,16.4,abs(pt.z)));\nif(bnx>.002)return vec4(7.,dnx-5.215,2.905,bnx);\nfloat dpx=pt.x-4.0000000;\nfloat bpx=rrBox(dpx,2.31,8.12,.045)*(1.-smoothstep(13.85,16.4,abs(pt.z)));\nif(bpx>.002)return vec4(7.,dpx-5.215,2.905,bpx);\n}\nreturn vec4(0.);\n}"
  },
  "convenience.glb": {
    "slot": "Outside",
    "signature": [
      34732,
      54582,
      [
        -36.0,
        -0.22599999606609344,
        -36.0,
        36.0,
        12.084600448608398,
        36.0
      ]
    ],
    "sha256": "997496b12bbd325ef0627fc713c4a1d51d47945c212336fc2e597fdaa2fb1fb7",
    "mask": "vec4 rrClassify(vec3 pt,vec3 normalW,vec3 colour){\nif(abs(normalW.y)<.975)return vec4(0.);\nif(abs(pt.y+.134)<.00048&&rrColor(colour,vec3(32.,35.,50.),vec3(32.,35.,50.))){\nfloat dpz=pt.z-6.0000000;\nfloat bpz=rrBox(dpz,2.31,8.12,.045)*(1.-smoothstep(13.85,16.4,abs(pt.x)));\nif(bpz>.002)return vec4(7.,dpz-5.215,2.905,bpz);\nfloat dnx=-pt.x-4.5000000;\nfloat bnx=rrBox(dnx,2.31,8.12,.045)*(1.-smoothstep(13.85,16.4,abs(pt.z)));\nif(bnx>.002)return vec4(7.,dnx-5.215,2.905,bnx);\n}\nreturn vec4(0.);\n}"
  },
  "supermarket.glb": {
    "slot": "Outside",
    "signature": [
      46524,
      72492,
      [
        -36.0,
        -0.22599999606609344,
        -36.0,
        36.0,
        12.084600448608398,
        36.0
      ]
    ],
    "sha256": "efec03cc3d6ffa10e0f74c3e11b3026b739a5695e597af6d6b139c148f234405",
    "mask": "vec4 rrClassify(vec3 pt,vec3 normalW,vec3 colour){\nif(abs(normalW.y)<.975)return vec4(0.);\nif(abs(pt.y+.134)<.00048&&rrColor(colour,vec3(32.,35.,50.),vec3(32.,35.,50.))){\nfloat dpz=pt.z-8.0000000;\nfloat bpz=rrBox(dpz,2.31,8.12,.045)*(1.-smoothstep(13.85,16.4,abs(pt.x)));\nif(bpz>.002)return vec4(7.,dpz-5.215,2.905,bpz);\nfloat dnx=-pt.x-10.0000000;\nfloat bnx=rrBox(dnx,2.31,8.12,.045)*(1.-smoothstep(13.85,16.4,abs(pt.z)));\nif(bnx>.002)return vec4(7.,dnx-5.215,2.905,bnx);\nfloat dpx=pt.x-10.0000000;\nfloat bpx=rrBox(dpx,2.31,8.12,.045)*(1.-smoothstep(13.85,16.4,abs(pt.z)));\nif(bpx>.002)return vec4(7.,dpx-5.215,2.905,bpx);\n}\nreturn vec4(0.);\n}"
  }
} as const;
