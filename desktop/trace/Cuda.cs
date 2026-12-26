using System;
using System.Runtime.InteropServices;

[assembly:DefaultDllImportSearchPaths(DllImportSearchPath.System32)]

// CUDA Driver API only. No SDK, NVRTC, third-party runtime or PATH search.
// The dedicated process owns one context, one program and three buffers.
sealed class Cuda : IDisposable {
    const string Driver = "nvcuda.dll";
    [DllImport(Driver)] static extern int cuInit(uint flags);
    [DllImport(Driver)] static extern int cuDeviceGet(out int device, int ordinal);
    [DllImport(Driver)] static extern int cuCtxCreate_v2(out IntPtr context, uint flags, int device);
    [DllImport(Driver)] static extern int cuCtxDestroy_v2(IntPtr context);
    [DllImport(Driver)] static extern int cuModuleLoadData(out IntPtr module, byte[] source);
    [DllImport(Driver)] static extern int cuModuleGetFunction(out IntPtr fn, IntPtr module, string name);
    [DllImport(Driver)] static extern int cuMemAlloc_v2(out ulong pointer, long size);
    [DllImport(Driver)] static extern int cuMemcpyHtoD_v2(ulong dst, byte[] src, long size);
    [DllImport(Driver)] static extern int cuMemcpyHtoD_v2(ulong dst, ulong[] src, long size);
    [DllImport(Driver)] static extern int cuMemcpyDtoH_v2([Out] byte[] dst, ulong src, long size);
    [DllImport(Driver)] static extern int cuLaunchKernel(IntPtr fn, uint gx,uint gy,uint gz,uint bx,uint by,uint bz,
        uint shared, IntPtr stream, IntPtr[] args, IntPtr extra);

    IntPtr context, fn;
    readonly ulong[] buffers = new ulong[3];
    readonly IntPtr[] args = new IntPtr[3];
    GCHandle handle;
    static void Check(int result) {
        if (result != 0) throw new InvalidOperationException("CUDA: " + result);
    }
    public void Start(int size, int[] paths, int count) {
        Check(cuInit(0));
        int device;
        Check(cuDeviceGet(out device,0));
        Check(cuCtxCreate_v2(out context,4,device)); // blocking sync, no spin while waiting
        var code = TownLight.Resource("sky");
        Array.Resize(ref code, code.Length+1);
        IntPtr module;
        Check(cuModuleLoadData(out module,code));
        Check(cuModuleGetFunction(out fn,module,"sky"));
        var table = new byte[paths.Length * 4];
        Buffer.BlockCopy(paths,0,table,0,table.Length);
        Check(cuMemAlloc_v2(out buffers[0],size));
        Check(cuMemAlloc_v2(out buffers[1],table.Length));
        Check(cuMemAlloc_v2(out buffers[2],count));
        Check(cuMemcpyHtoD_v2(buffers[1],table,table.Length));
        handle = GCHandle.Alloc(buffers,GCHandleType.Pinned);
        for (int i = 0; i < args.Length; i++) args[i] = handle.AddrOfPinnedObject()+8*i;
    }
    public void Run(ulong[] solid, byte[] light) {
        Check(cuMemcpyHtoD_v2(buffers[0],solid,Buffer.ByteLength(solid)));
        // Two 32-column blocks per row, 8 warps per block.
        Check(cuLaunchKernel(fn,128,1,1,256,1,1,0,IntPtr.Zero,args,IntPtr.Zero));
        Check(cuMemcpyDtoH_v2(light,buffers[2],light.Length));
    }
    public void Dispose() {
        if (handle.IsAllocated) handle.Free();
        if (context != IntPtr.Zero) cuCtxDestroy_v2(context);
        context = IntPtr.Zero;
    }
}
