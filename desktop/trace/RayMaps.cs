using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;

// The texture heap and its resources stay immutable for the entire area.
// A single SRV table uses the final DWORD of the ray root signature.
sealed partial class RayDevice {
    const int BgraSrgb=91, RgUnorm=49;
    static readonly Guid DescriptorHeap=new Guid("8efb471d-616c-4f49-90f7-127bb763fa51");
    delegate int MakeHeap(IntPtr device,int[] desc,ref Guid iid,out IntPtr heap);
    delegate int Increment(IntPtr device,int type);
    // The Windows x64 COM ABI returns both 8-byte handle structs by pointer.
    delegate IntPtr HeapStart(IntPtr heap,out long handle);
    delegate void MakeView(IntPtr device,IntPtr texture,IntPtr desc,long handle);
    delegate void SetHeaps(IntPtr list,int count,ref IntPtr heap);
    IntPtr mapHeap;
    long mapStart;

    void SealMaps(List<IntPtr> textures) {
        if(mapHeap!=IntPtr.Zero||textures.Count==0)throw new InvalidDataException("Texture table");
        var id=DescriptorHeap;
        // D3D12_DESCRIPTOR_HEAP_TYPE_CBV_SRV_UAV, shader-visible.
        Keep(Method<MakeHeap>(dev,14)(dev,new[]{0,textures.Count+1,1,0},ref id,out mapHeap),mapHeap);
        int stride=Method<Increment>(dev,15)(dev,0);
        long cpu;
        Method<HeapStart>(mapHeap,9)(mapHeap,out cpu);
        Method<HeapStart>(mapHeap,10)(mapHeap,out mapStart);
        if(stride<=0||cpu==0||mapStart==0)throw new InvalidOperationException("Descriptor heap");
        var view=Method<MakeView>(dev,18);
        // Zero is the no-map sentinel. Initialise it with a valid descriptor
        // too. Null pDesc exposes the full typed texture including all mips.
        view(dev,textures[0],IntPtr.Zero,cpu);
        foreach(var texture in textures) {
            cpu+=stride;
            view(dev,texture,IntPtr.Zero,cpu);
        }
    }
    void BindMaps() {
        Method<SetHeaps>(list,28)(list,1,ref mapHeap);
        Method<Descriptor>(list,31)(list,8,mapStart);
    }

    // Upload groups of textures through one reusable buffer. The only
    // permanent copy of any level is its native Texture2D subresource.
    public sealed class MapUpload : IDisposable {
        readonly RayDevice dx;
        readonly List<IntPtr> textures=new List<IntPtr>();
        Store upload;
        IntPtr mapped;
        int used;
        public MapUpload(RayDevice device) {dx=device;}
        void Flush() {
            if(used>0)dx.Submit();
            used=0;
        }
        void Reserve(int bytes) {
            if(upload!=null&&bytes<=upload.size-used)return;
            Flush();
            if(upload!=null&&upload.size>=bytes)return;
            Dispose();
            upload=dx.Buffer(Math.Max(32*1024*1024,bytes),Upload,0,GenericRead);
            Check(Method<MapBuffer>(upload.buffer,8)(upload.buffer,0,IntPtr.Zero,out mapped));
        }
        static int Pitch(int row) {return (row+255)&~255;}
        static int Aligned(int bytes) {return (bytes+511)&~511;}
        void Chain(int width,int height,int kind,List<byte[]> levels,int begin,int end) {
            int bpp=kind==0?4:2,format=kind==0?BgraSrgb:RgUnorm;
            int size=0;
            for(int i=0;i<end-begin;i++)
                size=checked(size+Aligned(Pitch(Math.Max(1,width>>i)*bpp)*Math.Max(1,height>>i)));
            Reserve(size);
            var desc=new Description{dimension=3,width=width,height=height,depth=1,
                levels=(short)(end-begin),format=format,samples=1};
            var id=Resource;
            IntPtr texture;
            dx.Keep(Method<MakeBuffer>(dx.dev,27)(dx.dev,new[]{1,0,0,1,1},0,ref desc,
                     CopyDest,IntPtr.Zero,ref id,out texture),texture);
            textures.Add(texture);
            var copy=Method<CopyRegion>(dx.list,16);
            for(int i=begin;i<end;i++) {
                int row=width*bpp,pitch=Pitch(row);
                byte[] bytes=levels[i];
                if(bytes.Length!=((row*height+3)&~3))throw new InvalidDataException("Map dimensions");
                if(pitch==row)Marshal.Copy(bytes,0,IntPtr.Add(mapped,used),row*height);
                else for(int y=0;y<height;y++)
                    Marshal.Copy(bytes,y*row,IntPtr.Add(mapped,used+y*pitch),row);
                // Location.offset is the union's subresource index for
                // type 0, or its 512-byte-aligned upload offset for type 1.
                var into=new Location{resource=texture,offset=i-begin};
                var from=new Location{resource=upload.buffer,type=1,offset=used,format=format,
                    width=width,height=height,depth=1,pitch=pitch};
                copy(dx.list,ref into,0,0,0,ref from,IntPtr.Zero);
                used+=Aligned(pitch*height);
                width=Math.Max(1,width/2);height=Math.Max(1,height/2);
            }
            var dep=new Dependency{resource=texture,subresource=-1,before=CopyDest,after=NonPixelShader};
            Method<Barrier>(dx.list,26)(dx.list,1,ref dep);
        }
        public int[] Add(int width,int height,int kind,List<byte[]> levels) {
            int first=textures.Count+1,cuts=0;
            int start=0,w=width,h=height;
            // QTZ rounds a reduced odd dimension up, while Texture2D mips
            // round down. Start an adjacent descriptor only at that boundary.
            for(int i=0;i<levels.Count;i++) {
                bool odd=(w>1&&(w&1)!=0)||(h>1&&(h&1)!=0);
                if(odd||i==levels.Count-1) {
                    if(odd)cuts|=1<<i;
                    Chain(Math.Max(1,(width+(1<<start)-1)>>start),Math.Max(1,(height+(1<<start)-1)>>start),
                          kind,levels,start,i+1);
                    start=i+1;
                }
                w=(w+1)/2;h=(h+1)/2;
            }
            return new[]{first,width,height,(cuts<<4)|(levels.Count-1)};
        }
        public void Finish() {
            if(textures.Count==0)Add(1,1,0,new List<byte[]>{new byte[]{255,255,255,255}});
            Flush();
            dx.SealMaps(textures);
        }
        public void Dispose() {
            if(upload==null)return;
            if(mapped!=IntPtr.Zero)Method<UnmapBuffer>(upload.buffer,9)(upload.buffer,0,IntPtr.Zero);
            mapped=IntPtr.Zero;
            upload.Dispose();
            upload=null;
        }
    }
}
