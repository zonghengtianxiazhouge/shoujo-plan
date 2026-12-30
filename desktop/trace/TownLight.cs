using System;
using System.IO;
using System.Threading.Tasks;

// X fastest, then Z, then height. 16 x 16 x 4 m of probes with a 4 m
// halo above and on every side of the voxel grid for off-camera blockers.
static class TownLight {
    const int Side = 192, Layer = Side * Side;
    const int Rays = 64, Steps = 64;
    // One 64-bit vertical occupancy mask per X/Z cell, not 64 bytes.
    static readonly ulong[] solid = new ulong[Layer];
    static readonly int[] paths = new int[Rays * Steps];
    static readonly byte[] light = new byte[64 * 64 * 16];
    static readonly ParallelOptions budget = new ParallelOptions {
        MaxDegreeOfParallelism = Math.Max(1, Math.Min(8, Environment.ProcessorCount / 2))
    };

    public static byte[] Resource(string key) {
        using (var file = typeof(TownLight).Assembly.GetManifestResourceStream(key))
        using (var reader = new BinaryReader(file)) return reader.ReadBytes((int)file.Length);
    }

    // All probes start at voxel centres. Traverse each hemisphere ray
    // once (3D DDA); reuse its exact cell sequence at every translated origin.
    // 18 bits of signed X/Z offset, 6 of height, 8 of distance falloff.
    static void Directions() {
        for (int ray = 0; ray < Rays; ray++) {
            double y = (ray + .5) / Rays, r = Math.Sqrt(1 - y*y);
            double x = r * Math.Cos(2.39996323 * ray), z = r * Math.Sin(2.39996323 * ray);
            double dx = 1 / Math.Abs(x), dy = 1 / y, dz = 1 / Math.Abs(z);
            double u = dx/2, v = dy/2, w = dz/2;
            int offset = 0, height = 0;
            for (int step = 0; step < Steps; step++) {
                double t = Math.Min(u, Math.Min(v,w));
                if (t >= 32) break;
                if (u == t) { offset += Math.Sign(x); u += dx; }
                if (v == t) { height++; v += dy; }
                if (w == t) { offset += Side * Math.Sign(z); w += dz; }
                int weight = (int)Math.Round(255 * Math.Pow(1-t/32, 2));
                if (weight == 0) break;
                // A zero sentinel must remain inside each ray for sky.ptx.
                if (step == Steps - 1) throw new InvalidDataException("Ray table overflow");
                paths[ray * Steps + step] = (offset << 14) | (height << 8) | weight;
            }
        }
    }

    static void Raster(float[] boxes, int x, int y, int z) {
        Array.Clear(solid, 0, solid.Length);
        for (int i = 0; i < boxes.Length; i += 7) {
            double cx = boxes[i]-x, cz = boxes[i+1]-z;
            double w = boxes[i+2]/2, d = boxes[i+3]/2;
            double bottom = boxes[i+4]-y, top = boxes[i+5]-y;
            if (bottom > 7.5 || top < -.5 || Math.Abs(cx) > 12+w+d || Math.Abs(cz) > 12+w+d) continue;
            double c = Math.Cos(boxes[i+6]), s = Math.Sin(boxes[i+6]);
            double a = Math.Abs(c)*w+Math.Abs(s)*d, b = Math.Abs(s)*w+Math.Abs(c)*d;
            int left = Math.Max(0,(int)Math.Floor(95+(cx-a)*8));
            int right = Math.Min(Side-1,(int)Math.Ceiling(95+(cx+a)*8));
            int back = Math.Max(0,(int)Math.Floor(95+(cz-b)*8));
            int front = Math.Min(Side-1,(int)Math.Ceiling(95+(cz+b)*8));
            int lo = Math.Max(0,(int)Math.Ceiling(3+bottom*8-.5));
            int hi = Math.Min(63,(int)Math.Floor(3+top*8+.5));
            if (hi < lo) continue;
            ulong span = (ulong.MaxValue << lo) & (ulong.MaxValue >> (63-hi));
            for (int row = back; row <= front; row++)
            for (int col = left; col <= right; col++) {
                double u = (col-95)*.125-cx, v = (row-95)*.125-cz;
                if (Math.Abs(c*u-s*v) > w+.0625 || Math.Abs(s*u+c*v) > d+.0625) continue;
                solid[col+Side*row] |= span;
            }
        }
    }

    // Same integer first-hit reduction as sky.ptx. No dependence on the
    // order in which rows are scheduled, or on the simulation's RNG.
    static void Cpu() {
        Parallel.For(0, 64, budget, row => {
            int start = 32 + Side * (32 + 2*row);
            int[] sums = new int[16];
            for (int x = 0; x < 64; x++) {
                int origin = start+2*x;
                Array.Clear(sums, 0, sums.Length);
                for (int ray = 0; ray < paths.Length; ray += Steps) {
                    // Probes are spaced by two voxels. A shifted column
                    // tests all 16 levels, then retires only the first hits.
                    uint open = 0x55555555;
                    for (int j = ray; j < ray+Steps; j++) {
                        int cell = paths[j];
                        if (cell == 0) break;
                        uint hits = (uint)(solid[origin+(cell >> 14)] >> ((cell >> 8) & 63)) & open;
                        if (hits == 0) continue;
                        open ^= hits;
                        for (int h = 0; hits != 0; h++, hits >>= 2)
                            if ((hits & 1) != 0) sums[h] += cell & 255;
                        if (open == 0) break;
                    }
                }
                for (int h = 0; h < 16; h++) light[row*64+x+4096*h] = (byte)((sums[h]+32)/64);
            }
        });
    }

    static void Main(string[] args) {
        if(args.Length==1 && (args[0]=="--gpu-campus" || args[0]=="--gpu-housing" || args[0]=="--gpu-mill")) {
            try { RayFrame.Run(args[0].Substring(6),true); }
            catch (Exception e) { Console.Error.WriteLine(e.GetType().Name);Environment.ExitCode=1; }
            return;
        }
        if (args.Length==1 && (args[0]=="--campus" || args[0]=="--housing" || args[0]=="--mill")) {
            try { RayFrame.Run(args[0].Substring(2)); }
            catch (Exception e) { Console.Error.WriteLine(e.GetType().Name);Environment.ExitCode=1; }
            return;
        }
        byte[] survey = Resource("survey");
        var boxes = new float[survey.Length / 4];
        Buffer.BlockCopy(survey, 0, boxes, 0, survey.Length);
        Directions();
        Cuda gpu = null;
        if (args.Length == 0) {
            try { gpu = new Cuda(); gpu.Start(Buffer.ByteLength(solid), paths, light.Length); }
            catch (Exception) { if (gpu != null) gpu.Dispose(); gpu = null; }
        }
        using (var input = new BinaryReader(Console.OpenStandardInput()))
        using (var output = new BinaryWriter(Console.OpenStandardOutput())) {
            try {
                while (true) {
                    int x = input.ReadInt32(), y = input.ReadInt32(), z = input.ReadInt32();
                    if (x < -2048 || x > 2048 || z < -2048 || z > 2048 || y < -32 || y > 64) break;
                    Raster(boxes,x,y,z);
                    if (gpu != null) {
                        try { gpu.Run(solid, light); }
                        catch (Exception) { gpu.Dispose(); gpu = null; }
                    }
                    if (gpu == null) Cpu();
                    output.Write((byte)(gpu == null ? 1 : 2));
                    output.Write(light);
                    output.Flush();
                }
            } catch (EndOfStreamException) { }
            finally { if (gpu != null) gpu.Dispose(); }
        }
    }
}
