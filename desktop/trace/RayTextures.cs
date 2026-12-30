using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;

// Colour, tangent-space normal and surface response can all have different
// resolutions. Keep each source at native resolution and build a complete
// pyramid. Each channel is decoded from its verified range in the GLB.
static partial class RayScene {
    const int PaletteHeader=256*64;
    const int PaletteLimit=2000000000;
    static readonly int[] LightFromByte=Linearize();
    static readonly byte[] ByteFromLight=Encode();

    static int[] Linearize() {
        var table=new int[256];
        for(int i=0;i<table.Length;i++) {
            double c=i/255.0;
            table[i]=(int)Math.Round(4095*(c<=.04045?c/12.92:Math.Pow((c+.055)/1.055,2.4)));
        }
        return table;
    }
    static byte[] Encode() {
        var table=new byte[4095*4+1];
        for(int i=0;i<table.Length;i++) {
            double c=(double)i/(4095*4);
            table[i]=(byte)Math.Round(255.0*(c<=.0031308?12.92*c:1.055*Math.Pow(c,1/2.4)-.055));
        }
        return table;
    }
    static int Padded(int size) {return checked((size+3)&-4);}

    // Pairs use RG for normal XY. The blue channel follows from unit length.
    // For the glTF physical map the two bytes are G (roughness) and B (metal).
    static byte[] Pixels(Bitmap image,int kind) {
        int w=image.Width,h=image.Height;
        var area=image.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
        var data=new byte[4*w*h];
        try {
            if(area.Stride==4*w)Marshal.Copy(area.Scan0,data,0,data.Length);
            else for(int y=0;y<h;y++)Marshal.Copy(IntPtr.Add(area.Scan0,area.Stride*y),data,y*4*w,4*w);
        }finally{image.UnlockBits(area);}
        if(kind==0)return data;
        var packed=new byte[Padded(2*w*h)];
        int first=kind==1?2:1;
        for(int i=0,j=0;i<data.Length;i+=4,j+=2) {
            packed[j]=data[i+first];
            packed[j+1]=data[i+first-1];
        }
        return packed;
    }

    // Average albedo in linear light. The data textures are already linear.
    // Odd-sized chains use the final texel twice, including at 1xN levels.
    static byte[] Reduce(byte[] src,int width,int height,int kind) {
        int w=(width+1)/2,h=(height+1)/2,step=kind==0?4:2;
        var dst=new byte[Padded(w*h*step)];
        int at=0;
        for(int y=0;y<h;y++) {
            int line=2*y*width*step,below=2*y+1<height?width*step:0;
            for(int x=0;x<w;x++) {
                int a=line+2*x*step,b=2*x+1<width?a+step:a,c=a+below,d=b+below;
                if(kind==0) {
                    for(int k=0;k<3;k++)dst[at++]=ByteFromLight[
                        LightFromByte[src[a+k]]+LightFromByte[src[b+k]]+
                        LightFromByte[src[c+k]]+LightFromByte[src[d+k]]];
                    dst[at++]=(byte)((src[a+3]+src[b+3]+src[c+3]+src[d+3]+2)>>2);
                }else {
                    dst[at++]=(byte)((src[a]+src[b]+src[c]+src[d]+2)>>2);
                    dst[at++]=(byte)((src[a+1]+src[b+1]+src[c+1]+src[d+1]+2)>>2);
                }
            }
        }
        return dst;
    }

    sealed class Palette {
        readonly RayDevice.MapUpload maps;
        int bytes;
        public Palette(RayDevice.MapUpload upload) {maps=upload;}
        public readonly List<byte[]> parts=new List<byte[]>();
        readonly Dictionary<string,int[]> shared=new Dictionary<string,int[]>();
        public int size;
        public int Add(byte[] data) {
            int start=size;
            Require((data.Length&3)==0 && size<=PaletteLimit-bytes-data.Length);
            parts.Add(data);
            size+=data.Length;
            return start;
        }
        public int[] Map(string folder,string source,int kind) {
            if(source=="-")return new int[4];
            var key=kind+":"+source.Substring(source.LastIndexOf(' ')+1);
            int[] slot;
            if(shared.TryGetValue(key,out slot))return slot;
            byte[] pixels;
            int w,h;
            using(var stream=new MemoryStream(Read(folder,source)))
            using(var image=new Bitmap(stream)) {
                w=image.Width;h=image.Height;
                Require(w>=1&&h>=1&&w<=16384&&h<=16384&&w*(long)h<=67108864);
                pixels=Pixels(image,kind);
            }
            var levels=new List<byte[]>(16);
            int width=w,height=h;
            for(;;) {
                Require(levels.Count<16 && bytes<=PaletteLimit-size-pixels.Length);
                bytes+=pixels.Length;
                levels.Add(pixels);
                if(w==1&&h==1)break;
                pixels=Reduce(pixels,w,h,kind);
                w=(w+1)/2;h=(h+1)/2;
            }
            slot=maps.Add(width,height,kind,levels);
            shared.Add(key,slot);
            return slot;
        }
    }

    static RayDevice.Store Textures(RayDevice dx,string[] rows,string folder) {
        Require(rows.Length<=256);
        Palette bank;
        var layout=new byte[PaletteHeader];
        using(var upload=new RayDevice.MapUpload(dx)) {
            bank=new Palette(upload);
            bank.Add(layout);
            for(int i=1;i<rows.Length;i++) {
                string[] fields=rows[i].Split('|');
                Require(fields.Length==6&&fields[0]!="-");
                for(int k=0;k<3;k++) {
                    var slot=bank.Map(folder,fields[k],k);
                    Buffer.BlockCopy(slot,0,layout,64*i+16*k,16);
                }
                var info=new float[3];
                for(int k=0;k<3;k++)info[k]=float.Parse(fields[k+3],CultureInfo.InvariantCulture);
                Require(Math.Abs(info[0])<=32&&info[1]>=0&&info[1]<=1&&(info[2]==0||info[2]==1));
                Buffer.BlockCopy(info,0,layout,64*i+48,12);
            }
            upload.Finish();
        }
        // The first word of the unused tile points to the light grid.
        var lamps=TownLight.Resource("lamps");
        Require(lamps.Length>=16 && lamps.Length<=48*1024*1024);
        Array.Copy(BitConverter.GetBytes(bank.Add(lamps)),layout,4);
        return dx.Static(bank.parts,bank.size);
    }
}
