"""Insert timing boundaries only into a throwaway copy of the production CLI."""
from pathlib import Path
import sys


def instrument(source):
    def edit(anchor, replacement):
        nonlocal source
        if source.count(anchor) != 1:
            raise RuntimeError(f"CLI changed, recheck timer position at {anchor!r}")
        source = source.replace(anchor, replacement)

    edit('namespace fs = std::filesystem;', '#include "probe.hpp"\nnamespace fs = std::filesystem;')
    edit('world.scene.mesh = SAHBVH(loadSiteMesh(c.siteMesh));',
         'profile::build(world.scene,loadSiteMesh(c.siteMesh));')
    edit('world.scene.mesh = SAHBVH(mesh);', 'profile::build(world.scene,mesh);')
    edit('const auto world = road(c);', '''const auto world = road(c);
    if (c.pattern!="rotating" || c.scene=="dynamic") throw std::runtime_error("unsupported benchmark");
    if (std::getenv("FMCW_BENCH_INTERSECT")) {
        profile::traversal(world.scene,body,table,c.sim,c.frames,c.threads);
        return 0;
    }
    double generation=0, noise=0, output=0;
    auto stamp=profile::Clock::now();''')
    edit('std::uint64_t hits = 0,', 'output+=profile::elapsed(stamp);\n    std::uint64_t hits = 0,')
    edit('const auto frame = sim.simulate', 'stamp=profile::Clock::now();\n        const auto frame = sim.simulate')
    edit('const auto measured = model.observe(frame,i);', '''generation+=profile::elapsed(stamp);
        stamp=profile::Clock::now();
        const auto measured = model.observe(frame,i);
        noise+=profile::elapsed(stamp);
        stamp=profile::Clock::now();''')
    edit('hits += frame.truth.size();', 'output+=profile::elapsed(stamp);\n        hits += frame.truth.size();')
    edit('for (auto file :', 'stamp=profile::Clock::now();\n    for (auto file :')
    edit('std::cout << "frames="', '''output+=profile::elapsed(stamp);
    std::cout << std::setprecision(17)
              << "triangles=" << world.scene.mesh.triangleCount()
              << " bvh_s=" << profile::buildSeconds << " scan_s=" << generation
              << " model_s=" << noise << " output_s=" << output << " peak_bytes=" << profile::peakBytes()
              << " eigen=" << EIGEN_WORLD_VERSION << "." << EIGEN_MAJOR_VERSION << "." << EIGEN_MINOR_VERSION
              << " openmp=" << _OPENMP
#ifdef _MSC_VER
              << " msvc=" << _MSC_FULL_VER
#endif
              << " frames="''')
    return source


if __name__ == "__main__":
    Path(sys.argv[2]).write_text(instrument(Path(sys.argv[1]).read_text(encoding="utf8")), encoding="utf8")
