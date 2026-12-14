"""Collect versioned notices for packages bundled into the offline site."""
import json
from pathlib import Path

dest = Path("dist/licenses")
dest.mkdir(exist_ok=True)
for name in ("react", "react-dom", "scheduler", "three", "lucide-react", "three-mesh-bvh",
             "@dimforge/rapier3d-compat", "tailwindcss"):
    root = Path("node_modules",name)
    if name=="scheduler" and not root.exists():
        root = Path("node_modules/react-dom").resolve() / "node_modules/scheduler"
    version = json.loads((root/"package.json").read_text(encoding="utf8"))["version"]
    candidates = [p for p in root.iterdir() if p.is_file() and p.name.lower().startswith(("license","licence","copying"))]
    if not candidates:
        raise ValueError(f"Missing license for {name} {version}")
    (dest/(name.replace("/","-")+"-"+version+".txt")).write_bytes(
        b"\n".join(p.read_bytes() for p in sorted(candidates)))
