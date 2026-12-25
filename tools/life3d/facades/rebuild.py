"""Rebuild the street-only geometry next to nothing by default; no edits to project sources without an explicit copy."""
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
import os
import sys

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
STREET_SHA = "176970f459fa241863b6a4fa23147e3a7cf4179f742c1bed2c2c767de7279133"


def main():
    cli = ArgumentParser(description="Survey the pinned game street GLB and rebuild the six-lot decoration.")
    cli.add_argument("--street", type=Path, default=REPO / "assets/life3d/places/street.glb")
    cli.add_argument("--fonts-dir", type=Path, default=Path("/usr/share/fonts/opentype/noto"))
    output = cli.add_mutually_exclusive_group(required=True)
    output.add_argument("--check", action="store_true", help="Compare to tracked packed-facades.ts (without writing).")
    output.add_argument("--output", type=Path, help="Write regenerated TS to a new file for review.")
    cli.add_argument("--summary", type=Path, help="Optionally write JSON geometry inventory to a new file.")
    cli.add_argument("--edit-base", action="store_true", help="Skip frozen original-R10d SHA for deliberate edits to build-facades.py; still verify the real street GLB.")
    opts = cli.parse_args()
    source = opts.street.resolve()
    if not source.is_file():
        cli.error(f"Missing official GLB: {source}")
    if sha256(source.read_bytes()).hexdigest() != STREET_SHA:
        cli.error("Wrong street GLB (or only an LFS pointer). Fetch the commit's real asset; do not retarget geometry blindly.")
    fonts = opts.fonts_dir.resolve()
    for name in ("NotoSansCJK-Bold.ttc", "NotoSerifCJK-Bold.ttc"):
        if not (fonts / name).is_file():
            cli.error(f"Missing {name}. Use --fonts-dir with the Noto CJK TTC files.")
    if opts.summary and opts.output and opts.summary.resolve() == opts.output.resolve():
        cli.error("Choose separate files for --output and --summary.")
    for dest in [opts.output, opts.summary]:
        if dest and (dest.exists() or dest.is_symlink()):
            cli.error(f"Refusing to overwrite {dest}. Use a new file.")
    env = {**os.environ, "SHOUJO_FACADE_FONTS": str(fonts), "SHOUJO_FACADE_BASE_EDIT": "1" if opts.edit_base else "0", "PYTHONDONTWRITEBYTECODE": "1"}
    with TemporaryDirectory(prefix="shoujo-six-facades-") as tmp:
        tt = Path(tmp)
        run([sys.executable, str(HERE / "build-night.py"), str(source), str(tt)], cwd=tt, env=env, check=True)
        data = (tt / "packed-facades.ts").read_bytes()
        if opts.check:
            tracked = REPO / "src/life3d/packed-facades.ts"
            if data != tracked.read_text(encoding="utf-8").encode("utf-8"):
                cli.error("Result differs. Check the Python and font versions or use --output to review a deliberate edit.")
        if opts.output:
            with opts.output.open("xb") as f:
                f.write(data)
        if opts.summary:
            with opts.summary.open("xb") as f:
                f.write((tt / "night-geometry.json").read_bytes())
    print("packed-facades.ts (LF) SHA-256:", sha256(data).hexdigest())


if __name__ == "__main__":
    main()
