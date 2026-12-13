// Included only in the dedicated timing build.
#include <cstdlib>
#include <omp.h>
#ifdef _WIN32
#define NOMINMAX
#include <windows.h>
#include <psapi.h>
#else
#include <sys/resource.h>
#endif

namespace profile {
using Clock = std::chrono::steady_clock;
inline double elapsed(Clock::time_point start) {
    return std::chrono::duration<double>(Clock::now()-start).count();
}

inline std::uint64_t peakBytes() {
#ifdef _WIN32
    PROCESS_MEMORY_COUNTERS mem{};
    if (!GetProcessMemoryInfo(GetCurrentProcess(), &mem, sizeof mem))
        throw std::runtime_error("GetProcessMemoryInfo failed");
    return mem.PeakWorkingSetSize;
#else
    struct rusage mem{};
    if (getrusage(RUSAGE_SELF, &mem))
        throw std::runtime_error("getrusage failed");
#ifdef __APPLE__
    return mem.ru_maxrss;
#else
    return 1024ULL*mem.ru_maxrss;
#endif
#endif
}

double buildSeconds=0;
void build(Scene& scene, const TriangleMesh& mesh) {
    const auto start=Clock::now();
    scene.mesh=SAHBVH(mesh);
    buildSeconds=elapsed(start);
}

struct Query {
    double t;
    Vec3 origin, direction;
};

// One intersector call per ray in the CLI's original time order. The full
// output pipeline runs in a different process, without these query buffers.
void traversal(const Scene& scene, const ITrajectorySE3& body, const ScanTable& table,
               const SimConfig& cfg, unsigned frames, int threads) {
    const auto& T=cfg.T_BL;
    std::vector<Query> batch;
    batch.reserve(table.rays().size());
    std::vector<double> ranges(table.rays().size());
    double duration=0, total=0;
    std::size_t hits=0;
    for (unsigned i=0; i<frames; ++i) {
        batch.clear();
        for (const auto& ray : table.rays()) {
            const double t=i*table.period()+ray.dt_scan+cfg.dt_sync;
            const auto s=body.evaluate(t);
            batch.push_back({t, s.p_WB+s.R_WB*T.p_BL, s.R_WB*(T.R_BL*ray.u_L)});
        }
        const auto count=static_cast<int>(batch.size());
        const auto start=Clock::now();
#pragma omp parallel for schedule(static) num_threads(threads) if(threads > 1)
        for (int j=0; j<count; ++j) {
            const auto& q=batch[j];
            const auto h=scene.intersect(q.t,q.origin,q.direction,cfg.min_range,cfg.max_range);
            ranges[j]=h ? h->range : -1.;
        }
        duration+=elapsed(start);
        for (double r : ranges) {
            if (r<0) continue;
            ++hits;
            total+=r;
        }
    }
    std::cout << std::setprecision(17) << "intersect_s=" << duration << " query_hits=" << hits
              << " range_sum=" << total << '\n';
}
}  // namespace profile
