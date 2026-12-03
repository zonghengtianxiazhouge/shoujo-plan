# Run from the clean PR #33 checkout, not the acceptance branch.
import base64
import re
import hashlib
import json
import struct
import subprocess
import sys
import zipfile
from pathlib import Path

source = "332b683d68062b6efe875dd8789d33508863d6c0"
assert subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip() == source
models = Path("assets/life3d")
places = json.loads((models / "places.json").read_text("utf-8"))["places"]
scenes = {p["file"] for p in places.values()}
assert len(scenes) == 17
if sys.argv[1] == "check":
    for f in ["mio.glb", *sorted(scenes)]:
        data = (models / f).read_bytes()
        assert struct.unpack("<4sII", data[:12]) == (b"glTF", 2, len(data)), f
        oid = hashlib.sha256(data).hexdigest()
        pointer = subprocess.check_output(["git", "show", f"HEAD:assets/life3d/{f}"]).decode()
        assert f"oid sha256:{oid}" in pointer.splitlines(), f
        print(f, len(data), oid)
elif sys.argv[1] == "zip":
    root = Path("dist/少女计划")
    out = Path("dist/acceptance")
    out.mkdir(exist_ok=True)
    archive = out / ("shoujo-pr33-" + source[:7] + ".zip")
    files = sorted([f for f in root.rglob("*") if f.is_file()], key=lambda p:p.as_posix())
    assert len(files) == 28 and sum(f.suffix == ".glb" for f in files) == 18
    sums = []
    with zipfile.ZipFile(archive, "w") as z:
        # Store unchanged bytes; Actions compresses the outer download.
        for f in files:
            name = f.relative_to(root.parent).as_posix()
            info = zipfile.ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            data = f.read_bytes()
            if f.suffix == ".glb":
                assert data == (models / f.relative_to(root / "dist/life3d")).read_bytes()
            if f.name == "打开3D.html":
                resources = set()
                for m in re.finditer(rb'<script type="application/octet-stream" id="life3d:([^"]+)">([^<]+)</script>', data):
                    resource = m[1].decode()
                    assert resource not in resources
                    assert base64.b64decode(m[2], validate=True) == (models / resource).read_bytes(), resource
                    resources.add(resource)
                assert resources == {"mio.glb", "motions.json", "places.json", *scenes}
            z.writestr(info, data)
            sums.append(hashlib.sha256(data).hexdigest() + "  " + name)
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    (out / "SHA256SUMS.txt").write_bytes(("\n".join([digest + "  " + archive.name, *sums])+"\n").encode())
    (out / "SOURCE.txt").write_bytes((source+"\n").encode())
    with zipfile.ZipFile(archive) as z:
        z.extractall("dist/unpacked")
    print(archive, archive.stat().st_size, digest)
else:
    raise ValueError(sys.argv[1])
