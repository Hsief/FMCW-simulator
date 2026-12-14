"""Build a reproducible Windows x64 ZIP from a release build. Uses the standard library."""
import argparse
import hashlib
from pathlib import Path
import struct
import zipfile

ROOT = Path(__file__).resolve().parents[1]
PREFIX = "FMCW-Sim"
PROGRAMS = ("fmcw_dataset", "main_smoke", "fmcw_optics", "fmcw_parity", "fmcw_site_parity", "fmcw_imu_parity", "p1_verification")
LAUNCHER = r"""@echo off
setlocal EnableExtensions DisableDelayedExpansion
pushd "%~dp0" || exit /b 1
if not exist "runs" mkdir "runs"
if not exist "runs" goto failed
:choose
set "out=runs\example-%RANDOM%-%RANDOM%"
if exist "%out%" goto choose
mkdir "%out%" || goto failed
echo Generating 30 dynamic frames with Level 1 errors and seed 42...
"bin\fmcw_dataset.exe" --out "%out%\data" --frames 30 --scene dynamic --level 1 --seed 42 --threads 1 > "%out%\generate.log" 2>&1
if errorlevel 1 goto failed
echo Native dataset ready in "%CD%\%out%\data".
python -B -c "import sys,numpy; sys.exit(int(sys.version_info[:2] < (3,10) or numpy.lib.NumpyVersion(numpy.__version__) < '1.23.0'))" >nul 2>&1
if errorlevel 1 goto needs_python
echo Estimating Doppler trajectories and exporting point clouds...
python -B research\kit.py run "%out%\data" "%out%\results" --ablation --lag 10 > "%out%\evaluate.log" 2>&1
if errorlevel 1 goto failed
echo Finished. Open "%CD%\%out%\results\report.json".
set "result=0"
goto done
:needs_python
echo Data saved. For scoring, install Python 3.10+ on PATH and NumPy 1.23+.
echo Run python -m pip install numpy and then rerun the example.
set "result=2"
goto done
:failed
echo Example failed. Check write access, the Visual C++ x64 runtime and logs in "%out%".
if exist "%out%\generate.log" type "%out%\generate.log"
if exist "%out%\evaluate.log" type "%out%\evaluate.log"
set "result=1"
:done
popd
if /I not "%~1"=="--no-pause" pause
exit /b %result%
"""
NOTICES = """FMCW-Sim, MIT. See LICENSE.
Eigen headers are included unmodified at third_party/eigen/Eigen.
See third_party/eigen/COPYING.README, all accompanying COPYING.* texts,
and the individual file headers for licensing and copyright.
Upstream https://gitlab.com/libeigen/eigen
The p1_verification executable contains GoogleTest. Its license is
in third_party/googletest/LICENSE. Upstream https://github.com/google/googletest
The Microsoft Visual C++ runtime, Python, NumPy and SciPy are external
dependencies. No installers or runtime DLLs are bundled.
"""


def package(build, eigen, gtest, output):
    files = {}

    def put(name, data):
        if name in files:
            raise ValueError(f"Duplicate archive entry {name}")
        files[name] = data

    for tool in PROGRAMS:
        path = build / (tool + ".exe")
        data = path.read_bytes()
        offset = struct.unpack_from("<I", data, 60)[0]
        if data[:2] != b"MZ" or data[offset:offset+6] != b"PE\0\0\x64\x86":
            raise ValueError(f"Expected a Windows x64 PE executable at {path}")
        put("bin/" + path.name, data)
    lib = (build / "fmcwsim.lib").read_bytes()
    if not lib.startswith(b"!<arch>\n"):
        raise ValueError("Unexpected static library format")
    put("lib/fmcwsim.lib", lib)
    for name in ("LICENSE", "docs/WINDOWS.md", "scripts/package_native.py",
                 "cpp_core/cli/imu_start.csv", "cpp_core/cli/example_poses.csv",
                 "research/boreas_protocol.json", "scripts/replay_lio.sh", "scripts/build_lio.sh"):
        put(name, (ROOT / name).read_bytes())
    put("README.md", files["docs/WINDOWS.md"])
    put("run_example.cmd", LAUNCHER.replace("\n", "\r\n").encode("ascii"))
    put("NOTICE.txt", NOTICES.encode("ascii"))
    for path in (ROOT / "docs").glob("*.md"):
        if path.name != "WINDOWS.md":
            put("docs/" + path.name, path.read_bytes())
    for directory, extensions in [
        ("cpp_core", {".hpp", ".cpp", ".md", ".txt", ".py"}),
        ("research", {".py", ".csv"}),
        ("docs/examples", {".py"}),
        ("docs/controlled", {".csv"}),
        ("docs/real", {".csv", ".svg", ".json"}),
        ("docs/official", {".json", ".csv", ".svg"}),
    ]:
        for path in (ROOT / directory).rglob("*"):
            if (path.is_file() and path.suffix in extensions
                    and not any(p in {"build", "CMakeFiles", "_deps", "__pycache__"}
                                for p in path.relative_to(ROOT).parts)):
                put(path.relative_to(ROOT).as_posix(), path.read_bytes())
    for required in ("cpp_core/include/fmcwsim/simulator.hpp", "research/kit.py",
                     "research/example_rays.csv"):
        if required not in files:
            raise ValueError(f"Missing {required}")
    put("third_party/googletest/LICENSE", (gtest / "LICENSE").read_bytes())
    for suffix in ("APACHE", "BSD", "GPL", "LGPL", "MINPACK", "MPL2", "README"):
        name = "COPYING." + suffix
        put("third_party/eigen/" + name, (eigen / name).read_bytes())
    for name in ("Core", "Geometry"):
        if not (eigen / "Eigen" / name).is_file():
            raise ValueError("Supply an Eigen source directory including Eigen/ and COPYING.*")
    for path in (eigen / "Eigen").rglob("*"):
        if path.is_file():
            put("third_party/eigen/" + path.relative_to(eigen).as_posix(), path.read_bytes())
    manifest = "".join(f"{hashlib.sha256(files[name]).hexdigest()}  {name}\n"
                       for name in sorted(files))
    put("SHA256SUMS", manifest.encode("utf-8"))
    output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output, "x") as archive:
        for name in sorted(files):
            info = zipfile.ZipInfo(f"{PREFIX}/{name}")
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, files[name], compress_type=zipfile.ZIP_DEFLATED,
                             compresslevel=6)
    with zipfile.ZipFile(output) as archive:
        if archive.testzip() is not None:
            raise ValueError("Archive checksum failure")
    print(output.name, output.stat().st_size, "bytes", hashlib.sha256(output.read_bytes()).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build", required=True, type=Path, help="Release binary directory")
    parser.add_argument("--eigen", required=True, type=Path, help="Eigen source root used to build")
    parser.add_argument("--gtest", required=True, type=Path, help="GoogleTest source root used to build")
    parser.add_argument("--output", type=Path, default=Path("FMCW-Sim-Windows-x64.zip"))
    args = parser.parse_args()
    package(args.build, args.eigen, args.gtest, args.output)
