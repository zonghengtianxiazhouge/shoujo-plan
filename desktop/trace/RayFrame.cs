using System;
using System.IO;

// Fixed-size camera packets, no paths or executable data from the renderer.
// The player receives a completion token for a shared texture. The diagnostic
// command instead inspects the pre-filter colour and depth planes.
static class RayFrame {
    const int Width=44;
    static bool Same(float[] previous,float[] now) {
        if(previous==null)return false;
        for(int i=0;i<Width;i++) {
            if(i==2||i==3)continue;
            if(Math.Abs(previous[i]-now[i])>(i<20?.00002f:.004f))return false;
        }
        return true;
    }
    // On a small movement only the overlapping, depth-tested world points
    // may keep their history. The GPU receives an explicit reset on a cut,
    // a projection/room change, a new lamp setting or a weather change.
    static bool Overlap(float[] previous,float[] now) {
        if(previous==null||previous[0]!=now[0]||previous[1]!=now[1])return false;
        for(int i=7;i<20;i+=4)if(previous[i]!=now[i])return false;
        for(int i=20;i<Width;i++)
            if(Math.Abs(previous[i]-now[i])>(i%4==3?.0005f:.004f))return false;
        float metres=0,turn=0;
        for(int i=0;i<3;i++) {
            float delta=previous[i+4]-now[i+4];
            metres+=delta*delta;
            turn+=previous[i+16]*now[i+16];
        }
        // The projection kernel checks identity, normals and depth per hit.
        // A pan can retain a substantial overlap beyond the old 18° cutoff.
        if(metres>16f||turn<.20f)return false;
        for(int i=8;i<16;i+=4) {
            float a=0,b=0;
            for(int j=i;j<i+3;j++) {
                a+=previous[j]*previous[j];
                b+=now[j]*now[j];
            }
            if(Math.Abs(a-b)>.00008f)return false;
        }
        return true;
    }
    static bool Valid(float[] v) {
        foreach(float value in v) if(!(Math.Abs(value)<=8192))return false;
        int width=(int)v[0],height=(int)v[1];
        if(width!=v[0]||height!=v[1]||width<1||height<1||width*height>9437184)return false;
        for(int i=8;i<24;i+=4) {
            double q=v[i]*v[i]+v[i+1]*v[i+1]+v[i+2]*v[i+2];
            if(q<.00000001||q>4096)return false;
        }
        return true;
    }
    // A world capture must not reset the full-resolution camera history.
    // Geometry, textures and scratch space are shared by the two integrations.
    sealed class History {
        public float[] previous;
        public int phase,samples;
        public RayDevice.Store[] targets=new RayDevice.Store[3];
        public void Prepare(RayDevice dx,int count,RayDevice.Store signal) {
            targets[0]=signal;
            int bytes=64+32*count;
            if(targets[1]!=null&&targets[1].size==bytes)return;
            for(int i=1;i<=2;i++){
                if(targets[i]!=null)targets[i].Dispose();
                targets[i]=dx.Output(bytes);
            }
            previous=null;
        }
        public void Accumulate(float[] v,bool surround,bool shared) {
            bool moved=!Same(previous,v);
            if(moved)samples=0;
            v[Width]=v[2];v[Width+1]=v[3];
            v[Width+2]=surround?1:0;
            v[Width+3]=shared?1:0;
            v[2]=phase;
            v[3]=moved&&!surround&&Overlap(previous,v)?-1:samples;
            if(samples==0)previous=v;
            samples=Math.Min(samples+1,255);phase=(phase+1)%16384;
        }
        public void Swap(){
            var swap=targets[1];targets[1]=targets[2];targets[2]=swap;
        }
    }

    public static void Run(string key,bool shared=false) {
        using(var input=new BinaryReader(Console.OpenStandardInput()))
        using(var output=new BinaryWriter(Console.OpenStandardOutput()))
        using(var dx=new RayDevice()) {
            dx.Start(TownLight.Resource("view"),shared?TownLight.Resource("filter"):null);
#if DEVELOPMENT_ASSETS
            // The dev executable lives in desktop/.stage. Release builds
            // have no workspace lookup or fallback to editable source files.
            string folder=Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"..","..","assets","life3d"));
#else
            string folder=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"game-assets","life3d");
#endif
            var sources=RayScene.Load(dx,folder,TownLight.Resource(key));
            GC.Collect();
            var camera=new History();
            var world=new History();
            var diagonal=new History();
            var slots=new RayDevice.Presentation[4];
            RayDevice.Presentation published=null;
            RayDevice.Store read=null,signal=null,scratch=null;
            byte[] verification=null;
            try{
                int length=(Width+(shared?1:0))*4;
                while(true) {
                    var bytes=input.ReadBytes(length);
                    // A new request is also the acknowledgement of import. The
                    // host serializes requests and holds its own native reference.
                    // Retire our temporary exports before starting GPU work.
                    if(published!=null){published.Unpublish();published=null;}
                    if(bytes.Length==0)return;
                    if(bytes.Length!=length)throw new EndOfStreamException();
                    int slot=shared?BitConverter.ToInt32(bytes,0):0;
                    bool surround=slot>=2;
                    var v=new float[Width+5];
                    Buffer.BlockCopy(bytes,shared?4:0,v,0,Width*4);
                    if(!Valid(v)||slot<0||slot>=slots.Length)throw new InvalidDataException();
                    int w=(int)v[0],h=(int)v[1],count=w*h;
                    if(surround&&(w!=3072||h!=2048))throw new InvalidDataException("Cube layout");
                    int capacity=shared?Math.Max(20*count,RayDevice.Presentation.Capacity(3*count)):12*count;
                    if(signal==null||signal.size<capacity){
                        if(signal!=null)signal.Dispose();
                        if(scratch!=null)scratch.Dispose();
                        signal=dx.Output(capacity);
                        if(shared)scratch=dx.Output(capacity);
                    }
                    if(shared) {
                        if(slots[slot]==null||!slots[slot].Fits(3*count)) {
                            if(slots[slot]!=null)slots[slot].Dispose();
                            slots[slot]=new RayDevice.Presentation(dx,3*count);
                        }
                    }else if(verification==null||verification.Length!=12*count) {
                        if(read!=null)read.Dispose();
                        verification=new byte[12*count];
                        read=dx.Read(verification.Length);
                    }
                    // up.y selects the companion ring in a surround packet.
                    // Its own history is allocated only if this view is needed.
                    var history=!surround?camera:v[13]<0?diagonal:world;
                    history.Prepare(dx,count,signal);
                    history.Accumulate(v,surround,shared);
                    dx.Draw(w,h,v,sources,history.targets,read,slots[slot],scratch,history.samples);
                    history.Swap();
                    output.Write((byte)history.samples);
                    if(shared) {
                        published=slots[slot];
                        published.Publish(output);
                    }else{
                        // The offline conformance tool only. No GPU readback
                        // allocation or Map call occurs in the player.
                        read.Transfer(new ArraySegment<byte>(verification),false);
                        output.Write(verification);
                    }
                    output.Flush();
                }
            }finally{
                foreach(var surface in slots)if(surface!=null)surface.Dispose();
            }
        }
    }
}
