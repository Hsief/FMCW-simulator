"""Rebuild two cpp_core revisions and compare their complete P1 smoke records.

Use the same CMake generator and compiler for both. The original source trees
remain read-only. A copy of main_smoke.cpp writes only the first measured frame
after its simulation timer has stopped. Never use those timings for performance.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

CMAKE = """cmake_minimum_required(VERSION 3.20)
project(check_smoke LANGUAGES CXX)
set(BUILD_TESTING OFF CACHE BOOL "" FORCE)
set(FMCWSIM_OPENMP ON CACHE BOOL "" FORCE)
add_subdirectory("${CORE}" core EXCLUDE_FROM_ALL)
add_executable(check_smoke probe.cpp)
target_link_libraries(check_smoke PRIVATE fmcwsim::fmcwsim)
file(GENERATE OUTPUT "${CMAKE_BINARY_DIR}/exe-$<CONFIG>.txt" CONTENT "$<TARGET_FILE:check_smoke>")
"""
MARKER = "if (k >= 0) elapsed.push_back"
SAVE = r"""
        if (k == 0) {
            std::ofstream out("records.bin",std::ios::binary);
            out.exceptions(std::ios::badbit|std::ios::failbit);
            out.write(reinterpret_cast<const char*>(frame.points.data()),frame.points.size()*sizeof(Point4D));
            out.write(reinterpret_cast<const char*>(frame.truth.data()),frame.truth.size()*sizeof(Point4DGT));
            for(const auto& i : frame.imu) {
                out.write(reinterpret_cast<const char*>(&i.t),sizeof(double));
                out.write(reinterpret_cast<const char*>(i.specific_force_B.data()),3*sizeof(double));
                out.write(reinterpret_cast<const char*>(i.angular_rate_B.data()),3*sizeof(double));
            }
            out.close();
        }
        """


def build(source, directory, fixture):
    directory.mkdir()
    build_dir = directory / "build"
    (directory / "CMakeLists.txt").write_text(CMAKE, encoding="utf-8")
    (directory / "probe.cpp").write_text(fixture, encoding="utf-8")
    subprocess.run(["cmake", "-S", str(directory), "-B", str(build_dir),
                    "-DCORE=" + source.as_posix(), "-DCMAKE_BUILD_TYPE=Release",
                    "-DCMAKE_TRY_COMPILE_CONFIGURATION=Release"], check=True)
    subprocess.run(["cmake", "--build", str(build_dir), "--config", "Release",
                    "--target", "check_smoke", "--parallel", "6"], check=True)
    return (build_dir / "exe-Release.txt").read_text(encoding="utf-8").strip()


def compare(before, after, threads, root):
    original, candidate = [(p / "cli/main_smoke.cpp").read_text(encoding="utf-8")
                           for p in (before, after)]
    if original != candidate or original.count(MARKER) != 1:
        raise ValueError("Expected matching P1 smoke fixtures and one timing marker")
    fixture = "#include <fstream>\n" + original.replace(MARKER, SAVE + MARKER)
    reference = None
    rows = []
    for label, source in [("before", before), ("after", after)]:
        wd = root / label
        exe = build(source, wd, fixture)
        for count in threads:
            path = wd / "records.bin"
            path.unlink(missing_ok=True)
            subprocess.run([exe, "--threads", str(count), "--repeats", "1"], cwd=wd, check=True)
            data = path.read_bytes()
            if len(data) != 64000 * (32 + 120) + 20 * 7 * 8:
                raise ValueError(f"Unexpected record size: {len(data)} bytes")
            if reference is None:
                reference = data
            if data != reference:
                i = next(i for i, (a, b) in enumerate(zip(reference, data)) if a != b)
                raise ValueError(f"{label}, threads={count}, first differing byte {i}")
            rows.append(dict(build=label, threads=count, bytes=len(data),
                             sha256=hashlib.sha256(data).hexdigest()))
    print(json.dumps(rows, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before", type=Path, help="baseline cpp_core directory")
    parser.add_argument("after", type=Path, help="candidate cpp_core directory")
    parser.add_argument("--threads", type=int, nargs="+", default=[1, 8])
    args = parser.parse_args()
    if any(n < 1 for n in args.threads):
        parser.error("thread counts must be positive")
    with tempfile.TemporaryDirectory(prefix="check-smoke-") as temp:
        compare(args.before.resolve(), args.after.resolve(), args.threads, Path(temp))
