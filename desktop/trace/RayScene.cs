using System;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Text;
using System.Collections.Generic;
using System.Security.Cryptography;

// QTR2 already contains every original face and instance. Convert that
// index once per area. Build GPU acceleration structures on the selected
// device and share the very same UVs, normals and base colours with WebGL.
static partial class RayScene {
    static void Require(bool ok) { if(!ok)throw new InvalidDataException("Invalid light scene"); }
    static byte[] Read(string folder,string record) {
        string[] parts=record.Split(' ');
        Require(parts.Length==4 && Path.GetFileName(parts[0])==parts[0]);
        int offset=int.Parse(parts[1]),size=int.Parse(parts[2]);
        Require(offset>=0 && size>0 && size<=1073807392);
        using(var input=File.OpenRead(Path.Combine(folder,parts[0])))
        using(var reader=new BinaryReader(input))
        using(var hash=SHA256.Create()) {
            Require(offset+(long)size<=input.Length);
            input.Position=offset;
            var bytes=reader.ReadBytes(size);
            var digest=BitConverter.ToString(hash.ComputeHash(bytes)).Replace("-","");
            Require(bytes.Length==size && digest.Equals(parts[3],StringComparison.OrdinalIgnoreCase));
            return bytes;
        }
    }
    static byte[] Unpack(byte[] source) {
        Require(source.Length>=52 && Encoding.ASCII.GetString(source,0,4)=="QTZ2");
        int count=BitConverter.ToInt32(source,4),tail=BitConverter.ToInt32(source,28);
        Require(count>256 && count<=4096*16384 && tail>=2 && tail<=65536 && tail<source.Length-50);
        int end=32+((count+4095)/4096)*65536;
        Require(BitConverter.ToInt32(source,source.Length-tail-4)==end-32);
        var result=new byte[end+tail];
        Buffer.BlockCopy(source,0,result,0,32);
        result[2]=(byte)'R';
        using(var input=new MemoryStream(source,32,source.Length-tail-32,false))
        using(var zip=new GZipStream(input,CompressionMode.Decompress)) {
            int offset=32;
            while(offset<end) {
                int n=zip.Read(result,offset,Math.Min(1048576,end-offset));
                Require(n>0);
                offset+=n;
            }
            Require(zip.ReadByte()==-1);
        }
        Buffer.BlockCopy(source,source.Length-tail,result,end,tail);
        return result;
    }
    static int Word(byte[] table,int address,int component) {
        return BitConverter.ToInt32(table,32+16*address+4*component);
    }
    static float Real(byte[] table,int address,int component) {
        float v=BitConverter.ToSingle(table,32+16*address+4*component);
        Require(!float.IsInfinity(v)&&!float.IsNaN(v));
        return v;
    }
    // Convert inverse linear transforms back to the DXR object-to-world
    // 3x4 ABI. Translation was kept in metres, outside the local basis.
    static void Place(byte[] data,int at,int mesh,byte[] instances,int begin) {
        double a=Real(data,at,0),b=Real(data,at,1),c=Real(data,at,2);
        double d=Real(data,at+1,0),e=Real(data,at+1,1),f=Real(data,at+1,2);
        double g=Real(data,at+2,0),h=Real(data,at+2,1),i=Real(data,at+2,2);
        double det=a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g);
        Require(Math.Abs(det)>1e-15);
        var tr=new float[]{
            (float)((e*i-f*h)/det),(float)((c*h-b*i)/det),(float)((b*f-c*e)/det),Real(data,at,3),
            (float)((f*g-d*i)/det),(float)((a*i-c*g)/det),(float)((c*d-a*f)/det),Real(data,at+1,3),
            (float)((d*h-e*g)/det),(float)((b*g-a*h)/det),(float)((a*e-b*d)/det),Real(data,at+2,3)
        };
        Buffer.BlockCopy(tr,0,instances,begin,48);
        Array.Copy(BitConverter.GetBytes(mesh),0,instances,begin+56,4);
    }
    [StructLayout(LayoutKind.Explicit)]
    struct WordBits {
        [FieldOffset(0)] public int index;
        [FieldOffset(0)] public float bits;
    }
    static void Geometry(RayDevice dx,byte[] data,int tiles,RayDevice.Store[] result) {
        int n=BitConverter.ToInt32(data,4),top=BitConverter.ToInt32(data,8);
        int faces=BitConverter.ToInt32(data,12),placed=BitConverter.ToInt32(data,16);
        int copies=BitConverter.ToInt32(data,20),count=BitConverter.ToInt32(data,24);
        Require(n>top && top>256 && 32+16L*n<=data.Length && faces>0 && faces<16777216 &&
                copies>=count && count>0 && copies<1048576);
        var instances=new byte[copies*64];
        var roots=new SortedDictionary<int,int>();
        int index=0;
        for(int p=top;p<n;) {
            int end=Word(data,p,3),root=Word(data,p+1,3);
            Require(end>p+2 && end<=n);
            if(root==0) {p+=2;continue;}
            Require(root>256 && root<top && end==p+5 && index<copies);
            if(!roots.ContainsKey(root))roots.Add(root,roots.Count);
            Place(data,p+2,roots[root],instances,64*index++);
            p=end;
        }
        Require(roots.Count==count && index==copies);
        var triangles=new float[faces*12];
        var models=new RayDevice.Range[count];
        int first=256,cursor=0,attributes=0;
        foreach(var pair in roots) {
            int root=pair.Key,limit=Word(data,root,3),start=cursor;
            Require(first<root && limit<=top && limit>root+2);
            bool opaque=true;
            for(int p=root;p<limit;) {
                int end=Word(data,p,3),qty=Word(data,p+1,3);
                Require(end>p+2 && end<=limit);
                p+=2;
                if(qty==0) continue;
                Require(qty>0 && qty<=6 && end==p+qty*3 && cursor+qty<=faces);
                for(;p<end;p+=3) {
                    int target=cursor++*12;
                    for(int v=0;v<3;v++) {
                        int address=Word(data,p+v,3);
                        Require(address>=first && address<root);
                        int code=Word(data,address,3);
                        Require((code&255)<=tiles);
                        if((code&0x26000000)!=0)opaque=false;
                        for(int j=0;j<3;j++)
                            triangles[target+4*v+j]=Real(data,p+v,j)+(v==0?0:triangles[target+j]);
                        // Fourth component is integer metadata, not a coordinate.
                        triangles[target+4*v+3]=new WordBits {index=attributes+address-first}.bits;
                    }
                }
            }
            models[pair.Value]=new RayDevice.Range{first=start,count=cursor-start,opaque=opaque};
            // DXR has built-in traversal. Only vertex attributes are
            // needed by the shader. Compact forward over finished trees
            // after all addresses in this mesh have been range-checked.
            Buffer.BlockCopy(data,32+16*first,data,16*attributes,16*(root-first));
            attributes+=root-first;
            first=limit;
        }
        Require(cursor==faces && first==top);
        long total=0;
        for(int i=0;i<copies;i++)total+=models[BitConverter.ToInt32(instances,i*64+56)].count;
        Require(total==placed);
        // The BLAS and the hit shader both read this exact position buffer.
        result[1]=dx.Static(triangles);
        result[0]=dx.Scene(result[1],models,instances);
        result[2]=dx.Static(data,16*attributes);
    }
    public static RayDevice.Store[] Load(RayDevice dx,string folder,byte[] catalog) {
        var rows=Encoding.ASCII.GetString(catalog).Trim().Split('\n');
        var result=new RayDevice.Store[4];
        Geometry(dx,Unpack(Read(folder,rows[0])),rows.Length-1,result);
        result[3]=Textures(dx,rows,folder);
        return result;
    }
}
