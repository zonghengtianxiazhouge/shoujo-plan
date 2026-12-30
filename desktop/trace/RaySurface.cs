using System;
using System.IO;
using System.Runtime.InteropServices;

// The D3D12 producer and the presentation device open the same local GPU
// allocation. Only the desktop parent can receive a ticket for this surface.
// The renderer never supplies a process, handle, pointer or resource name.
sealed partial class RayDevice {
    const int RGBA8=28, SharedHeap=1, RenderTarget=1, Simultaneous=32;
    delegate int MakeHandle(IntPtr device,IntPtr resource,IntPtr security,uint access,IntPtr name,out IntPtr handle);
    delegate void CopyRegion(IntPtr list,ref Location into,int x,int y,int z,ref Location from,IntPtr box);
    [StructLayout(LayoutKind.Sequential)]
    struct Location {
        public IntPtr resource;
        public int type;
        public long offset;
        public int format,width,height,depth,pitch;
    }
    [DllImport("kernel32.dll",SetLastError=true)]
    static extern bool GetNamedPipeServerProcessId(IntPtr pipe,out uint id);
    [DllImport("kernel32.dll")]
    static extern IntPtr GetStdHandle(int n);
    [DllImport("kernel32.dll")]
    static extern IntPtr GetCurrentProcess();
    [DllImport("kernel32.dll",SetLastError=true)]
    static extern IntPtr OpenProcess(uint rights,bool inherit,uint pid);
    [DllImport("kernel32.dll",SetLastError=true)]
    static extern bool DuplicateHandle(IntPtr source,IntPtr handle,IntPtr dest,out IntPtr copy,
                                       uint access,bool inherit,int options);
    [DllImport("kernel32.dll")]
    static extern bool CloseHandle(IntPtr handle);

    IntPtr filterRoot,filterPso;
    void Present(int width,int height,Store signal,Store scratch,Presentation display,int samples,float surround) {
        var bind=Method<Bind>(list,25);
        bind(list,filterPso);
        Method<Bind>(list,29)(list,filterRoot);
        var constants=Method<Constants>(list,35);
        var uav=Method<Descriptor>(list,41);
        var dispatch=Method<Dispatch>(list,14);
        float[] args={width,height,1,samples,surround};
        for(int scale=1;scale<=8;scale*=2) {
            args[2]=scale;
            constants(list,0,args.Length,args,0);
            uav(list,1,signal.address);
            uav(list,2,scratch.address);
            dispatch(list,(width+7)/8,(height+7)/8,1);
            Order();
            var tmp=signal;signal=scratch;scratch=tmp;
        }
        Change(signal,8,CopySource);
        display.CopyFrom(signal);
        Change(signal,CopySource,8);
        // Announce this slot only after the copy fence. The next camera
        // may use a different slot while Chromium still owns this one.
        Submit();
    }

    // Use power-of-two surfaces so texel centres survive the normalized
    // coordinates in Chromium's video import exactly. Beyond 4096 in either
    // direction the driver can filter adjacent bytes even with NEAREST.
    public sealed class Presentation : IDisposable {
        const int Row=4096,Page=Row*Row;
        readonly int texels;
        readonly Surface first,second;
        static int Rows(int n) {
            int rows=1;
            while(rows<Row && rows*Row<n)rows*=2;
            return rows;
        }
        public static int Capacity(int texels) {
            return 4*Row*(Rows(texels)+(texels>Page?Rows(texels-Page):0));
        }
        public Presentation(RayDevice dx,int n) {
            if(n<1||n>Page*2)throw new InvalidDataException("Frame allocation");
            texels=n;
            first=new Surface(dx,Row,Rows(n));
            try{
                if(n>Page)second=new Surface(dx,Row,Rows(n-Page));
            }catch{first.Dispose();throw;}
        }
        public bool Fits(int n){return n==texels;}
        public void CopyFrom(Store source) {
            first.CopyFrom(source,0);
            if(second!=null)second.CopyFrom(source,4*Page);
        }
        public void Publish(BinaryWriter output) {
            output.Write(first.Export());
            if(second!=null)output.Write(second.Export());
        }
        public void Unpublish(){
            first.Unpublish();
            if(second!=null)second.Unpublish();
        }
        public void Dispose(){
            first.Dispose();
            if(second!=null)second.Dispose();
        }
    }

    sealed class Surface : IDisposable {
        readonly RayDevice owner;
        readonly IntPtr texture;
        readonly int width,height;
        IntPtr local,parent,remote;
        public Surface(RayDevice dx,int w,int h) {
            if(w<1||h<1||w>8192||h>16384||Marshal.SizeOf(typeof(Location))!=48)
                throw new InvalidDataException("Texture dimensions");
            width=w;height=h;owner=dx;
            var desc=new Description {dimension=3,width=w,height=h,depth=1,levels=1,
                format=RGBA8,samples=1,flags=RenderTarget|Simultaneous};
            var id=Resource;
            dx.Keep(Method<MakeBuffer>(dx.dev,27)(dx.dev,new[]{1,0,0,1,1},SharedHeap,ref desc,
                    Common,IntPtr.Zero,ref id,out texture),texture);
            try {
                Check(Method<MakeHandle>(dx.dev,31)(dx.dev,texture,IntPtr.Zero,0x10000000,IntPtr.Zero,out local));
                uint writer,reader;
                if(!GetNamedPipeServerProcessId(GetStdHandle(-10),out writer)||
                   !GetNamedPipeServerProcessId(GetStdHandle(-11),out reader)||writer==0||reader!=writer)
                    throw new IOException("Missing desktop pipe");
                parent=OpenProcess(0x0040,false,writer); // PROCESS_DUP_HANDLE only
                if(parent==IntPtr.Zero)throw new IOException("No pipe owner");
            }catch{Dispose();throw;}
        }
        public long Export() {
            if(remote!=IntPtr.Zero||!DuplicateHandle(GetCurrentProcess(),local,parent,out remote,0,false,2))
                throw new IOException("Cannot share texture");
            return remote.ToInt64();
        }
        public void CopyFrom(Store source,int start) {
            var dst=new Location {resource=texture};
            var src=new Location {resource=source.buffer,type=1,offset=start,format=RGBA8,width=width,
                height=height,depth=1,pitch=(width*4+255)&~255};
            if(start+(long)src.pitch*height>source.size)throw new InvalidDataException("Texture footprint");
            // A simultaneous-access texture can promote from COMMON to COPY_DEST
            // and returns to COMMON at the completion of this command list.
            Method<CopyRegion>(owner.list,16)(owner.list,ref dst,0,0,0,ref src,IntPtr.Zero);
        }
        public void Unpublish() {
            if(remote!=IntPtr.Zero) {
                // Electron duplicates the parent handle on import. Close only
                // our own export, never a value received from the other side.
                IntPtr copy;
                if(DuplicateHandle(parent,remote,GetCurrentProcess(),out copy,0,false,3))CloseHandle(copy);
                remote=IntPtr.Zero;
            }
        }
        public void Dispose() {
            Unpublish();
            if(parent!=IntPtr.Zero){CloseHandle(parent);parent=IntPtr.Zero;}
            if(local!=IntPtr.Zero){CloseHandle(local);local=IntPtr.Zero;}
            owner.Release(texture);
        }
    }
}
