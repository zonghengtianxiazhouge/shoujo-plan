using System;
using System.IO;

// Fixed-size camera packets, no paths or executable data from the renderer.
// Only send a frame back after the DXR command list has completed and the
// colour and depth planes have all been copied out of the same exposure.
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
        if(metres>2.25f||turn<.95f)return false;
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
    public static void Run(string key) {
        using(var input=new BinaryReader(Console.OpenStandardInput()))
        using(var output=Console.OpenStandardOutput(1024*1024))
        using(var dx=new RayDevice()) {
            dx.Start(TownLight.Resource("view"));
            string folder=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"game-assets","life3d");
            var sources=RayScene.Load(dx,folder,TownLight.Resource(key));
            // The decoded trees, triangle upload and image pyramids exist on
            // the GPU now. Release the temporary managed copies once, before
            // allocating the history. Never collect on the normal draw path.
            GC.Collect();
            var targets=new RayDevice.Store[3];
            RayDevice.Store read=null;
            byte[] buffer=null;
            float[] previous=null;
            int phase=0,samples=0;
            while(true) {
                var bytes=input.ReadBytes(Width*4);
                if(bytes.Length==0)return;
                if(bytes.Length!=Width*4)throw new EndOfStreamException();
                var v=new float[Width+2];Buffer.BlockCopy(bytes,0,v,0,Width*4);
                if(!Valid(v))throw new InvalidDataException();
                int w=(int)v[0],h=(int)v[1],count=w*h;
                bool moved=!Same(previous,v);
                if(moved)samples=0;
                if(buffer==null||buffer.Length!=12*count) {
                    if(read!=null){
                        read.Dispose();
                        foreach(var b in targets)b.Dispose();
                    }
                    buffer=new byte[12*count];
                    read=dx.Read(buffer.Length);
                    targets[0]=dx.Output(buffer.Length);
                    // Four camera vectors and two uint4 records per pixel.
                    int history=64+32*count;
                    targets[1]=dx.Output(history);targets[2]=dx.Output(history);
                }
                // Keep wind separate from the native sampling phase. Air
                // movement must not invalidate every opaque pixel's history.
                v[Width]=v[2];v[Width+1]=v[3];
                v[2]=phase;v[3]=moved&&Overlap(previous,v)?-1:samples;
                dx.Draw(w,h,v,sources,targets,read,buffer.Length);
                var swap=targets[1];targets[1]=targets[2];targets[2]=swap;
                if(samples==0)previous=v;
                samples=Math.Min(samples+1,255);phase=(phase+1)%16384;
                read.Transfer(new ArraySegment<byte>(buffer),false);
                output.WriteByte((byte)samples);
                output.Write(buffer,0,buffer.Length);output.Flush();
            }
        }
    }
}
