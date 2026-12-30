using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Collections.Generic;
using System.Threading;

// The x64 interfaces below are the small part of the D3D12 ABI used by the
// isolated lighting worker. No SDK, HLSL compiler or DLL from the game folder
// is loaded at run time. All COM pointers belong to this process.
sealed partial class RayDevice : IDisposable {
    // All native work is compute, including the inline ray queries and
    // denoiser. Keep it off the direct queue used by the main 3D scene.
    const int ComputeQueue = 2, WriteGPU = 4, Common = 0, Upload = 2, Readback = 3;
    const int CopySource = 2048, CopyDest = 1024, GenericRead = 0xAC3, Acceleration = 0x400000;
    const int FastTrace = 4, NonPixelShader = 64;
    static readonly Guid Device5 = new Guid("8b4f173b-2fea-4b80-8f58-4307191ab95d");
    static readonly Guid List4 = new Guid("8754318e-d3a9-4541-98cf-645b50dc4874");
    static readonly Guid Allocator = new Guid("6102dee4-af59-4b09-b999-b44d73f09b24");
    static readonly Guid Queue = new Guid("0ec870a6-5d7e-4c22-8cfc-5baae07616ed");
    static readonly Guid Resource = new Guid("696442be-a72e-4059-bc79-5b5c98040fad");
    static readonly Guid Fence = new Guid("0a753dcf-c4d8-4b91-adf6-be5a60d95a76");
    static readonly Guid Root = new Guid("c54a6b66-72df-4ee8-8be5-a946a1429214");
    static readonly Guid Pipeline = new Guid("765a30f3-f624-4c6f-a828-ace948622445");

    [DllImport("d3d12.dll")]
    static extern int D3D12CreateDevice(IntPtr adapter, uint feature, ref Guid iid, out IntPtr value);
    [DllImport("dxgi.dll")]
    static extern int CreateDXGIFactory2(uint flags,ref Guid iid,out IntPtr factory);
    delegate int EnumAdapter(IntPtr factory, int index, int preference, ref Guid iid, out IntPtr value);
    delegate int Features(IntPtr dev, int feature, [In,Out] int[] info, int size);
    delegate int MakeQueue(IntPtr dev, int[] desc, ref Guid iid, out IntPtr value);
    delegate int MakeAllocator(IntPtr dev, int type, ref Guid iid, out IntPtr value);
    delegate int MakeList(IntPtr dev, int mask, int type, IntPtr mem, IntPtr pso, ref Guid iid, out IntPtr value);
    delegate int MakeFence(IntPtr dev, long initial, int flags, ref Guid iid, out IntPtr value);
    delegate int MakeRoot(IntPtr dev, int mask, IntPtr code, long size, ref Guid iid, out IntPtr value);
    delegate int MakePipeline(IntPtr dev, ref Compute desc, ref Guid iid, out IntPtr value);
    delegate int MakeBuffer(IntPtr dev, int[] heap, int flags, ref Description desc, int state, IntPtr clear, ref Guid iid, out IntPtr value);
    delegate long AddressOf(IntPtr buffer);
    delegate int MapBuffer(IntPtr buffer, int id, IntPtr range, out IntPtr data);
    delegate void UnmapBuffer(IntPtr buffer, int id, IntPtr range);
    delegate void Prebuild(IntPtr dev, ref Inputs inputs, out Sizes sizes);
    delegate void Build(IntPtr list, ref BuildDesc desc, int count, IntPtr post);
    delegate void Barrier(IntPtr list, int n, ref Dependency dep);
    delegate void Copy(IntPtr list, IntPtr dest, long destAt, IntPtr src, long srcAt, long count);
    delegate void Bind(IntPtr list, IntPtr value);
    delegate void Constants(IntPtr list, int slot, int count, float[] data, int offset);
    delegate void Descriptor(IntPtr list, int slot, long address);
    delegate void Dispatch(IntPtr list, int x, int y, int z);
    delegate int Close(IntPtr list);
    delegate void Execute(IntPtr queue, int count, ref IntPtr list);
    delegate int Signal(IntPtr queue, IntPtr fence, long number);
    delegate int EventAt(IntPtr fence, long number, IntPtr handle);
    delegate int ResetList(IntPtr list, IntPtr mem, IntPtr pso);

    [StructLayout(LayoutKind.Sequential)]
    struct Description {
        public int dimension;
        public long alignment, width;
        public int height;
        public short depth, levels;
        public int format, samples, quality, layout, flags;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Compute {
        public IntPtr root, code;
        public long length;
        public int node;
        public IntPtr cache;
        public long size;
        public int flags;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Dependency {
        public int type, flags;
        public IntPtr resource;
        public int subresource, before, after;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Triangles {
        public int type, flags;
        public long transform;
        public int indexFormat, vertexFormat, indices, count;
        public long indexAddress, vertices, stride;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Inputs {
        public int type, flags, count, layout;
        public long address;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Sizes {public long result, scratch, update;}
    [StructLayout(LayoutKind.Sequential)]
    struct BuildDesc {public long destination; public Inputs inputs; public long original, scratch;}

    // Vtable slots include the inherited IUnknown and D3D12Object methods.
    static T Method<T>(IntPtr self, int slot) where T: class {
        IntPtr address = Marshal.ReadIntPtr(Marshal.ReadIntPtr(self),slot * IntPtr.Size);
        return (T)(object)Marshal.GetDelegateForFunctionPointer(address, typeof(T));
    }
    static void Check(int result) { if (result < 0) Marshal.ThrowExceptionForHR(result); }
    readonly List<IntPtr> objects = new List<IntPtr>();
    readonly AutoResetEvent done = new AutoResetEvent(false);
    IntPtr dev, queue, mem, list, fence, root, pso;
    long submitted;
    void Keep(int hr,IntPtr obj) {
        Check(hr);
        if (obj==IntPtr.Zero) throw new InvalidOperationException("Null D3D12 object");
        objects.Add(obj);
    }
    void Release(IntPtr obj) {
        if (objects.Remove(obj)) Marshal.Release(obj);
    }
    static IntPtr SelectDevice() {
        var factoryID = new Guid("c1b6694f-ff09-44a9-b03c-77900a0a1d17");
        var adapterID = new Guid("29038f61-3839-4626-91fd-086879011a05");
        var deviceID = Device5;
        IntPtr factory;
        Check(CreateDXGIFactory2(0,ref factoryID,out factory));
        try {
            var adapters = Method<EnumAdapter>(factory,29);
            for (int i=0;i<16;i++) {
                IntPtr adapter, candidate;
                if (adapters(factory,i,2,ref adapterID,out adapter)<0) break;
                try {
                    if (D3D12CreateDevice(adapter,0xc000,ref deviceID,out candidate)<0) continue;
                    int[] feature = new int[3]; // OPTIONS5. Inline ray queries need DXR 1.1.
                    if (Method<Features>(candidate,13)(candidate,27,feature,12)>=0 && feature[2]>=11)
                        return candidate;
                    Marshal.Release(candidate);
                } finally { Marshal.Release(adapter); }
            }
        } finally { Marshal.Release(factory); }
        throw new NotSupportedException("DXR 1.1");
    }
    public void Start(byte[] code,byte[] filter=null) {
        if (IntPtr.Size!=8 || Marshal.SizeOf(typeof(BuildDesc))!=48 || Marshal.SizeOf(typeof(Description))!=56)
            throw new PlatformNotSupportedException();
        dev=SelectDevice();objects.Add(dev);
        var id=Queue;
        Keep(Method<MakeQueue>(dev,8)(dev,new[]{ComputeQueue,0,0,0},ref id,out queue),queue);
        id=Allocator;
        Keep(Method<MakeAllocator>(dev,9)(dev,ComputeQueue,ref id,out mem),mem);
        id=List4;
        Keep(Method<MakeList>(dev,12)(dev,0,ComputeQueue,mem,IntPtr.Zero,ref id,out list),list);
        id=Fence;
        Keep(Method<MakeFence>(dev,36)(dev,0,0,ref id,out fence),fence);
        CreateProgram(code,out root,out pso);
        if(filter!=null)CreateProgram(filter,out filterRoot,out filterPso);
    }
    void CreateProgram(byte[] code,out IntPtr signature,out IntPtr program) {
        var shader=GCHandle.Alloc(code,GCHandleType.Pinned);
        try {
            var state=new Compute {code=shader.AddrOfPinnedObject(),length=code.Length};
            var id=Root;
            Keep(Method<MakeRoot>(dev,16)(dev,0,state.code,state.length,ref id,out signature),signature);
            id=Pipeline;
            state.root=signature;
            Keep(Method<MakePipeline>(dev,11)(dev,ref state,ref id,out program),program);
        } finally { shader.Free(); }
    }
    void Submit() {
        Check(Method<Close>(list,9)(list));
        Method<Execute>(queue,10)(queue,1,ref list);
        Check(Method<Signal>(queue,14)(queue,fence,++submitted));
        Check(Method<EventAt>(fence,9)(fence,submitted,done.SafeWaitHandle.DangerousGetHandle()));
        if (!done.WaitOne(15000)) throw new TimeoutException("Graphics fence");
        Check(Method<Close>(dev,37)(dev)); // GetDeviceRemovedReason
        Check(Method<Close>(mem,8)(mem));  // Reset allocator after completion
        Check(Method<ResetList>(list,10)(list,mem,pso));
    }
    public sealed class Store : IDisposable {
        readonly RayDevice owner;
        public readonly long address, size;
        public readonly IntPtr buffer;
        public Store(RayDevice owner,IntPtr buffer,long size) {
            this.owner=owner;this.buffer=buffer;this.size=size;
            address=Method<AddressOf>(buffer,11)(buffer);
        }
        public void Dispose() { owner.Release(buffer); }
        public void Transfer(ArraySegment<byte> bytes,bool write,int offset=0) {
            if (offset<0 || bytes.Count>size-offset) throw new InvalidDataException();
            IntPtr p;
            Check(Method<MapBuffer>(buffer,8)(buffer,0,IntPtr.Zero,out p));
            try {
                IntPtr start=IntPtr.Add(p,offset);
                if (write) Marshal.Copy(bytes.Array,bytes.Offset,start,bytes.Count);
                else Marshal.Copy(start,bytes.Array,bytes.Offset,bytes.Count);
            } finally { Method<UnmapBuffer>(buffer,9)(buffer,0,IntPtr.Zero); }
        }
    }
    Store Buffer(long bytes,int heap,int flags,int state) {
        if (bytes<=0 || bytes>2147483648L) throw new InvalidDataException("GPU buffer size");
        var info=new Description {dimension=1,width=bytes,height=1,depth=1,levels=1,samples=1,layout=1,flags=flags};
        var id=Resource;
        IntPtr b;
        Keep(Method<MakeBuffer>(dev,27)(dev,new[]{heap,0,0,1,1},0,ref info,state,IntPtr.Zero,ref id,out b),b);
        return new Store(this,b,bytes);
    }
    void Change(Store buffer,int from,int to) {
        var dep=new Dependency {resource=buffer.buffer,subresource=-1,before=from,after=to};
        Method<Barrier>(list,26)(list,1,ref dep);
    }
    void Order() {
        var dep=new Dependency {type=2};
        Method<Barrier>(list,26)(list,1,ref dep);
    }
    public Store Static(byte[] bytes,int length=-1) {
        if(length<0)length=bytes.Length;
        if(length>bytes.Length)throw new InvalidDataException();
        return UploadData(length,upload=>upload.Transfer(new ArraySegment<byte>(bytes,0,length),true));
    }
    public Store Static(float[] values) {
        int size=checked(values.Length*4);
        return UploadData(size,upload=>{
            IntPtr address;
            Check(Method<MapBuffer>(upload.buffer,8)(upload.buffer,0,IntPtr.Zero,out address));
            try { Marshal.Copy(values,0,address,values.Length); }
            finally { Method<UnmapBuffer>(upload.buffer,9)(upload.buffer,0,IntPtr.Zero); }
        });
    }
    Store UploadData(int length,Action<Store> write) {
        var resident=Buffer(length,1,0,CopyDest);
        using (Store upload=Buffer(length,Upload,0,GenericRead)) {
            write(upload);
            Method<Copy>(list,15)(list,resident.buffer,0,upload.buffer,0,length);
            Change(resident,CopyDest,NonPixelShader);
            Submit();
        }
        return resident;
    }
    public Store Static(IEnumerable<byte[]> parts,int length) {
        return UploadData(length,upload=>{
            int offset=0;
            foreach (var part in parts) {
                upload.Transfer(new ArraySegment<byte>(part),true,offset);
                offset=checked(offset+part.Length);
            }
            if (offset!=length)throw new InvalidDataException();
        });
    }
    public Store Output(long bytes) { return Buffer(bytes,1,WriteGPU,8); }
    public Store Read(long bytes) { return Buffer(bytes,Readback,0,CopyDest); }
    public struct Range {
        public int first, count, mask;
        public bool opaque;
    }
    static long Pad(long bytes) { return checked((bytes+255)&-256L); }
    // The input vertices retain the original glTF coordinates and a fourth
    // uint pointing at the material record. InstanceID is the first face of
    // its prototype. One bottom-level build per unique mesh, then one TLAS.
    public Store Scene(Store geometry,Range[] meshes,byte[] instances) {
        if (meshes.Length==0||instances.Length==0||instances.Length%64!=0||instances.Length/64>=1<<24)
            throw new InvalidDataException();
        var descs=new Triangles[meshes.Length];
        var pinned=GCHandle.Alloc(descs,GCHandleType.Pinned);
        try {
            var capacity=Method<Prebuild>(dev,63);
            var build=Method<Build>(list,72);
            var table=new BuildDesc[meshes.Length];
            long results=0, scratchSize=0;
            for (int i=0;i<meshes.Length;i++) {
                Range item=meshes[i];
                if(item.count<=0 || item.first<0 || item.first>=1<<24 ||
                    (item.mask!=3 && !(item.mask==1 && item.opaque)) || (item.first+(long)item.count)*48>geometry.size)
                    throw new InvalidDataException();
                descs[i]=new Triangles {flags=item.opaque?1:0,vertexFormat=6,count=item.count*3,
                    vertices=geometry.address+item.first*48L,stride=16};
                var input=new Inputs {type=1,flags=FastTrace,count=1,
                    address=pinned.AddrOfPinnedObject().ToInt64()+i*56L};
                Sizes sizes;
                capacity(dev,ref input,out sizes);
                if (sizes.result<=0) throw new InvalidOperationException("Invalid geometry");
                table[i]=new BuildDesc {destination=results,inputs=input};
                results+=Pad(sizes.result);
                scratchSize=Math.Max(scratchSize,sizes.scratch);
            }
            var top=new Inputs {type=0,flags=FastTrace,count=instances.Length/64};
            Sizes high;
            capacity(dev,ref top,out high);
            var trees=Buffer(results,1,WriteGPU,Acceleration);
            var rootTree=Buffer(high.result,1,WriteGPU,Acceleration);
            using (Store scratch=Output(Math.Max(scratchSize,high.scratch))) {
                for(int i=0;i<instances.Length;i+=64) {
                    int n=BitConverter.ToInt32(instances,i+56);
                    if(n<0||n>=table.Length) throw new InvalidDataException();
                    int header=meshes[n].first|(meshes[n].mask<<24);
                    Array.Copy(BitConverter.GetBytes(header),0,instances,i+48,4);
                    Array.Copy(BitConverter.GetBytes(trees.address+table[n].destination),0,instances,i+56,8);
                }
                using(Store copies=Static(instances)) {
                    for (int i=0;i<table.Length;i++) {
                        table[i].destination+=trees.address;
                        table[i].scratch=scratch.address;
                        build(list,ref table[i],0,IntPtr.Zero);
                        Order(); // The next build reuses the scratch storage.
                    }
                    top.address=copies.address;
                    var desc=new BuildDesc {inputs=top,scratch=scratch.address,destination=rootTree.address};
                    build(list,ref desc,0,IntPtr.Zero);
                    Order();
                    Submit();
                }
            }
            return rootTree;
        } finally { pinned.Free(); }
    }
    public void Draw(int width,int height,float[] values,Store[] sources,Store[] targets,Store read,
                     Presentation display,Store scratch,int samples) {
        int count=checked(width*height*12);
        if(width<1 || height<1 || width>8192 || height>8192 || values.Length!=49 ||
           sources.Length!=4 || targets.Length!=3 || count>targets[0].size ||
           (display==null ? count>read.size : (long)width*height*20>targets[0].size))
            throw new InvalidDataException();
        // Bound the GPU work between scheduling points. Every ray still
        // uses a global pixel coordinate, the same phase and the same scene.
        // Only the final fence exposes the completed image to the client.
        int rows=display==null?height:Math.Max(8,(163840/width)&~7);
        for(int y=0;y<height;y+=rows) {
            values[48]=y;
            Method<Bind>(list,25)(list,pso);
            Method<Bind>(list,29)(list,root);
            BindMaps();
            Method<Constants>(list,35)(list,0,values.Length,values,0);
            var srv=Method<Descriptor>(list,39);
            var uav=Method<Descriptor>(list,41);
            for (int i=0;i<sources.Length;i++)srv(list,1+i,sources[i].address);
            for (int i=0;i<targets.Length;i++)uav(list,1+sources.Length+i,targets[i].address);
            Method<Dispatch>(list,14)(list,(width+7)/8,(Math.Min(rows,height-y)+7)/8,1);
            Order();
            if(y+rows<height)Submit();
        }
        if(display!=null) {
            Present(width,height,targets[0],scratch,display,samples,values[46]);
            return;
        }
        Change(targets[0],8,CopySource);
        Method<Copy>(list,15)(list,read.buffer,0,targets[0].buffer,0,count);
        Change(targets[0],CopySource,8);
        Submit();
    }
    public void Dispose() {
        for(int i=objects.Count-1;i>=0;i--)Marshal.Release(objects[i]);
        objects.Clear();done.Dispose();
    }
}
