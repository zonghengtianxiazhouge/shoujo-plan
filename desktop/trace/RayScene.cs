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
#if DEVELOPMENT_ASSETS
    // Compiled by the dev stage, never supplied by the renderer. Keep
    // verifying the original digest of every model slice and ray buffer.
    static readonly HashSet<string> PlayerModels = new HashSet<string>(
        Encoding.UTF8.GetString(TownLight.Resource("playerModels")).Split('\n'));
#endif
    static void Require(bool ok) { if(!ok)throw new InvalidDataException("Invalid light scene"); }
    static byte[] Read(string folder,string record) {
        string[] parts=record.Split(' ');
        Require(parts.Length==4 && Path.GetFileName(parts[0])==parts[0]);
        int offset=int.Parse(parts[1]),size=int.Parse(parts[2]);
        Require(offset>=0 && size>0 && size<=1073807392);
#if DEVELOPMENT_ASSETS
        if(PlayerModels.Contains(parts[0]))
            folder=Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,
                "..","release","win-unpacked","resources","game-assets","life3d"));
#endif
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
    // Same predicates as RayView.covers. A pane always passes a camera
    // or bounce query, and is absent from shadow queries. MASK / BLEND
    // and any inconsistent face still need the original candidate test.
    const int Solid=0, Pane=1, Cutout=2;
    static int Kind(int code) {
        return (code&0x22000000)!=0?Cutout:(code&0x04000000)!=0?Pane:Solid;
    }
    static void Geometry(RayDevice dx,byte[] data,int tiles,RayDevice.Store[] result) {
        int n=BitConverter.ToInt32(data,4),top=BitConverter.ToInt32(data,8);
        int faces=BitConverter.ToInt32(data,12),placed=BitConverter.ToInt32(data,16);
        int copies=BitConverter.ToInt32(data,20),count=BitConverter.ToInt32(data,24);
        Require(n>top && top>256 && 32+16L*n<=data.Length && faces>0 && faces<16777216 &&
                copies>=count && count>0 && copies<1048576);
        var placements=new int[copies];
        var roots=new SortedDictionary<int,List<int>>();
        int index=0;
        for(int p=top;p<n;) {
            int end=Word(data,p,3),root=Word(data,p+1,3);
            Require(end>p+2 && end<=n);
            if(root==0) {p+=2;continue;}
            Require(root>256 && root<top && end==p+5 && index<copies);
            if(!roots.ContainsKey(root))roots.Add(root,new List<int>(3));
            placements[index++]=p;
            p=end;
        }
        Require(roots.Count==count && index==copies);
        var triangles=new float[faces*12];
        var models=new List<RayDevice.Range>(count);
        var parts=new[]{new List<int>(),new List<int>(),new List<int>()};
        // Reserve one uint per possible TLAS instance in the records prefix.
        // Vertices start on a 16-byte boundary, independent of the split.
        int prefix=(3*copies+3)/4;
        int first=256,cursor=0,attributes=0;
        foreach(var pair in roots) {
            int root=pair.Key,limit=Word(data,root,3),pending=0;
            Require(first<root && limit<=top && limit>root+2);
            for(int p=root;p<limit;) {
                int end=Word(data,p,3),qty=Word(data,p+1,3);
                Require(end>p+2 && end<=limit);
                p+=2;
                if(qty==0) continue;
                Require(qty>0 && qty<=6 && end==p+qty*3 && cursor+pending+qty<=faces);
                pending+=qty;
                for(;p<end;p+=3) {
                    int kind=Solid;
                    for(int v=0;v<3;v++) {
                        int address=Word(data,p+v,3);
                        Require(address>=first && address<root);
                        int code=Word(data,address,3);
                        Require((code&255)<=tiles);
                        int corner=Kind(code);
                        kind=v==0||kind==corner?corner:Cutout;
                    }
                    parts[kind].Add(p);
                }
            }
            Require(pending>0);
            // Stable partition by whole triangles. Keep corner order even
            // for reflected instances. The BLAS and shader see the same rows.
            for(int kind=0;kind<parts.Length;kind++) {
                var rows=parts[kind];
                if(rows.Count==0)continue;
                pair.Value.Add(models.Count);
                models.Add(new RayDevice.Range{first=cursor,count=rows.Count,
                    opaque=kind!=Cutout,mask=kind==Pane?1:3});
                foreach(int p in rows) {
                    int target=cursor++*12;
                    for(int v=0;v<3;v++) {
                        int address=Word(data,p+v,3);
                        for(int j=0;j<3;j++)
                            triangles[target+4*v+j]=Real(data,p+v,j)+(v==0?0:triangles[target+j]);
                        // Fourth component is integer metadata, not a coordinate.
                        triangles[target+4*v+3]=new WordBits {index=prefix+attributes+address-first}.bits;
                    }
                }
                rows.Clear();
            }
            // DXR has built-in traversal. Only vertex attributes are
            // needed by the shader. Compact forward over finished trees
            // after all addresses in this mesh have been range-checked.
            Buffer.BlockCopy(data,32+16*first,data,16*attributes,16*(root-first));
            attributes+=root-first;
            first=limit;
        }
        Require(cursor==faces && first==top && 16L*(prefix+attributes)<=data.Length);
        int expanded=0;
        foreach(int p in placements)expanded+=roots[Word(data,p+1,3)].Count;
        Require(expanded>=copies && expanded<1<<24 && expanded<=prefix*4);
        var instances=new byte[expanded*64];
        var originals=new int[expanded];
        long total=0;
        index=0;
        for(int i=0;i<copies;i++) {
            int p=placements[i];
            foreach(int mesh in roots[Word(data,p+1,3)]) {
                Place(data,p+2,mesh,instances,64*index);
                originals[index++]=i;
                total+=models[mesh].count;
            }
        }
        Require(total==placed && index==expanded);
        // Keep the original temporal identity across a split. Move compacted
        // attributes only after all transforms have been consumed.
        Buffer.BlockCopy(data,0,data,16*prefix,16*attributes);
        Buffer.BlockCopy(originals,0,data,0,4*expanded);
        Array.Clear(data,4*expanded,16*prefix-4*expanded);
        // The BLAS and the hit shader both read this exact position buffer.
        result[1]=dx.Static(triangles);
        result[0]=dx.Scene(result[1],models.ToArray(),instances);
        result[2]=dx.Static(data,16*(prefix+attributes));
    }
    public static RayDevice.Store[] Load(RayDevice dx,string folder,byte[] catalog) {
        var rows=Encoding.ASCII.GetString(catalog).Trim().Split('\n');
        var result=new RayDevice.Store[4];
        Geometry(dx,Unpack(Read(folder,rows[0])),rows.Length-1,result);
        result[3]=Textures(dx,rows,folder);
        return result;
    }
}
