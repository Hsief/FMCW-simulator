"""Build a Windows x64 replay kit from a release binary and an offline relative-path site."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import struct
import subprocess
import sys
import tempfile
import zipfile

import verified_kit

BASE = Path(__file__).resolve().parents[1]
PREFIX = "FMCW-Sim"
SOURCES = [
    "LICENSE", "assets/manifest.json", "docs/VERIFIED_KIT.zh-CN.md", "docs/RESOURCES.md",
    "cpp_core/cli/imu_start.csv", "cpp_core/cli/example_poses.csv", "research/example_rays.csv",
    "research/estimate.py", "research/native_io.py", "research/evaluate.py",
    "validation/BLIND.md", "validation/SCENE.md", "validation/blind.py", "validation/check_native.py",
    "validation/verify.py", "validation/oracle_motion.py", "validation/oracle_noise.py",
    "validation/oracle_scene.py", "docs/reliability/hand_check.py", "docs/reliability/rays.csv",
    "validation/chirps.py", "validation/test_chirps.py", "docs/CHIRPS.md", "docs/INJECT.md", "research/realio.py",
    "docs/reliability/chirps.json", "docs/OPTICS.md", "validation/inject.py", "validation/blocks.py",
]
BAT = r"""@echo off
setlocal EnableExtensions DisableDelayedExpansion
pushd "%~dp0" || exit /b 1
python -B run.py ACTION
set "result=%errorlevel%"
if not "%result%"=="0" echo Error. See README.txt for Python and runtime requirements.
popd
if /I not "%~1"=="--no-pause" pause
exit /b %result%
"""
PUBLIC_WEB = re.compile(
    r"index\.html|assets/[\w.-]+\.(?:css|js|wasm)(?:\.LEGAL\.txt)?|"
    r"assets/(?:bistro|cache|carriers|hills|sites)/[\w./-]+\.(?:glb|gltf|bin|hdr|jpg|png|json|md|txt)"
)


def folder(root):
    if not root.is_dir():
        raise ValueError(f"Missing directory {root}")
    for p in sorted(root.rglob("*")):
        if p.is_symlink() or (hasattr(p, "is_junction") and p.is_junction()):
            raise ValueError(f"Unexpected link: {p}")
        if p.is_file():
            yield p.relative_to(root).as_posix(), p.read_bytes()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def package(build, site, eigen, licenses, output, web_build):
    files = {}

    def put(key, data):
        if key in files or key.startswith("/") or ".." in key.split("/") or "\\" in key:
            raise ValueError(f"Unsafe or duplicate archive member: {key}")
        files[key] = data

    def git(*args):
        return subprocess.check_output(["git", *args], cwd=BASE).decode("utf-8").strip()

    commit = git("rev-parse", "HEAD")
    sources = list(SOURCES)
    for scene in ("dynamic", "street"):
        sources += [f"docs/reliability/{scene}/{name}.csv" for name in ("rays", "imu", "obs", "tof")]
    for key in sources:
        put(key, (BASE / key).read_bytes())
    put("run.py", (BASE / "scripts/verified_kit.py").read_bytes())
    for name, action in [("1_CHECK", "check"), ("2_REPLAY", "replay"), ("3_WEB", "web")]:
        put(name + ".cmd", BAT.replace("ACTION", action).replace("\n", "\r\n").encode("ascii"))
    put("README.txt", b"\xef\xbb\xbf" + files["docs/VERIFIED_KIT.zh-CN.md"])
    exe = build / "fmcw_dataset.exe"
    for tool in (exe, build / "fmcw_optics.exe"):
        data = tool.read_bytes()
        offset = struct.unpack_from("<I", data, 60)[0]
        if data[:2] != b"MZ" or data[offset:offset+6] != b"PE\0\0\x64\x86":
            raise ValueError(f"Expected a Windows x64 release binary: {tool.name}")
        put("bin/" + tool.name, data)
    for suffix in ("APACHE", "BSD", "GPL", "LGPL", "MINPACK", "MPL2", "README"):
        name = "COPYING." + suffix
        put("third_party/eigen/" + name, (eigen / name).read_bytes())
    for name, data in folder(eigen / "Eigen"):
        if Path(name).suffix not in {"", ".h", ".hpp"}:
            raise ValueError(f"Unexpected Eigen member: {name}")
        put("third_party/eigen/Eigen/" + name, data)
    for key in ("carriers", "scenes"):
        with zipfile.ZipFile(BASE / f"asset_packs/FMCW-{key}.zip") as source:
            put(f"third_party/{key}/README.md", source.read(key + "/README.md"))

    for key, data in folder(site):
        if key.startswith("licenses/"):
            continue
        if not PUBLIC_WEB.fullmatch(key):
            raise ValueError(f"Unexpected website member: {key}")
        put("site/" + key, data)
    for key, data in folder(licenses):
        if not re.fullmatch(r"[@\w.+-]+\.txt", key):
            raise ValueError(f"Unexpected dependency notice: {key}")
        put("site/licenses/" + key, data)
    if b'src="./assets/' not in files["site/index.html"]:
        raise ValueError("Build the web target with a relative base")
    for key in ("bistro/ATTRIBUTION.md", "carriers/ATTRIBUTION.md", "sites/ATTRIBUTION.md",
                "hills/NOTICE.txt", "bistro/bistro.gltf", "carriers/wagon.glb", "sites/P02_Garage.glb"):
        if "site/assets/" + key not in files:
            raise ValueError(f"Missing model or notice {key}")
    for dep in ("react", "react-dom", "tailwindcss", "scheduler", "three", "lucide-react",
                "three-mesh-bvh", "@dimforge-rapier3d-compat"):
        if not any(re.fullmatch(r"site/licenses/" + dep + r"-\d.+\.txt", key) for key in files):
            raise ValueError(f"Missing versioned dependency notice for {dep}")

    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        dest = Path(tmp)
        verified_kit.generate(exe, dest, BASE / "validation")
        for key, data in folder(dest):
            put("sample/" + key, data)
    tracked = sources + ["scripts/package_verified.py", "scripts/verified_kit.py",
                         "asset_packs", "cpp_core", "src", "vite.config.ts", "index.html"]
    metadata = dict(schema="fmcwsim-windows-replay-v1", git_base=commit,
                    local_changes=bool(git("status", "--porcelain", "--", *tracked)),
                    source="https://github.com/Hsief/FMCW-simulator/tree/" + commit,
                    web_build=web_build, native_sha256=digest(files["bin/fmcw_dataset.exe"]),
                    generator_arguments=verified_kit.DEMO, synthetic_only=True,
                    build_python=sys.version.split()[0], build_numpy=sys.modules["numpy"].__version__,
                    build_scipy=sys.modules["scipy"].__version__)
    put("build.json", (json.dumps(metadata, sort_keys=True, indent=2) + "\n").encode("ascii"))
    manifest = "".join(f"{digest(files[k])}  {k}\n" for k in sorted(files))
    put("SHA256SUMS", manifest.encode("utf8"))
    for key, data in files.items():
        if re.search(rb"(?i)[A-Z]:[\\/]+users[\\/]+|github_pat_|ghp_[0-9a-z]{30,}", data):
            raise ValueError(f"Local path or sensitive marker in {key}")
    with zipfile.ZipFile(output, "x") as archive:
        for key in sorted(files):
            item = zipfile.ZipInfo(PREFIX + "/" + key)
            item.create_system = 3
            item.external_attr = 0o100644 << 16
            archive.writestr(item, files[key], compress_type=zipfile.ZIP_DEFLATED, compresslevel=6)
    with zipfile.ZipFile(output) as archive:
        if archive.testzip() is not None:
            raise ValueError("ZIP CRC failure")
    print(json.dumps(metadata, indent=2))
    print(digest(output.read_bytes()), output.name, output.stat().st_size, "bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build", type=Path, required=True, help="Release executable directory")
    parser.add_argument("--site", type=Path, required=True)
    parser.add_argument("--web-build", choices=["compat", "locked-vite"], required=True)
    parser.add_argument("--eigen", type=Path, required=True, help="Eigen source root with COPYING.*")
    parser.add_argument("--licenses", type=Path, help="Web dependency notices (default SITE/licenses)")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    package(args.build, args.site, args.eigen, args.licenses or args.site / "licenses",
            args.output, args.web_build)
