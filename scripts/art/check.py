"""Rebuild artwork in an empty tree, never using the shipped assets as inputs."""
from hashlib import sha256
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
GENERATORS = ("actors", "controls", "features", "items", "terrain", "title")


FONTS = ROOT / "public/assets/fonts"
FONT = FONTS / "fusion-pixel-sc.woff2"
LICENSE = FONTS / "FusionPixel-LICENSE.txt"
STATIC = {ROOT / "public/assets/interfaces/ya-dungeon.svg", FONT, LICENSE}


def assets(root):
    return {p.relative_to(root) for p in (root / "public/assets").rglob("*")
            if p.is_file() and p not in STATIC}


if sha256(FONT.read_bytes()).hexdigest() != "043eae5e616b0d1e75dc746d3d687b4413f9f1c70c1a09bc4ebb705ef1cc8e32":
    sys.exit("Unexpected font: check its provenance and license.")
if "SIL OPEN FONT LICENSE Version 1.1" not in LICENSE.read_text(encoding="utf-8"):
    sys.exit("Missing font license.")

with TemporaryDirectory() as tmp:
    clean = Path(tmp)
    for name in GENERATORS:
        subprocess.run([sys.executable, "-B", HERE / (name + ".py")], cwd=clean, check=True)
    outputs = assets(clean)
    shipped = assets(ROOT)
    problems = []
    for path in sorted(shipped | outputs):
        if path not in outputs:
            problems.append(f"not generated: {path}")
        elif path not in shipped:
            problems.append(f"missing: {path}")
        elif (clean / path).read_bytes() != (ROOT / path).read_bytes():
            problems.append(f"different: {path}")
    if problems:
        sys.exit("\n".join(problems))
    print(f"Verified {len(outputs)} assets against an empty-tree rebuild.")
