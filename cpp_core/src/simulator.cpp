#include "fmcwsim/simulator.hpp"
#include "fmcwsim/prng.hpp"
#include <exception>
#ifdef _OPENMP
#include <omp.h>
#endif

namespace fmcwsim {
Simulator::Simulator(SimConfig config) : cfg_(config) {
    const Mat3& R = cfg_.T_BL.R_BL;
    if (!(cfg_.sign == 1.0 || cfg_.sign == -1.0) ||
        !(cfg_.min_range >= 0.0 && cfg_.max_range > cfg_.min_range &&
          cfg_.max_range <= std::numeric_limits<float>::max()) ||
        !std::isfinite(cfg_.dt_sync) || !(cfg_.imu_hz > 0.0) ||
        !std::isfinite(cfg_.imu_hz) || !std::isfinite(cfg_.imu_epoch) ||
        !cfg_.T_BL.p_BL.allFinite() || !R.allFinite() ||
        !(R.transpose()*R).isApprox(Mat3::Identity(),1e-12) ||
        std::abs(R.determinant()-1.0) > 1e-12)
        throw std::invalid_argument("invalid simulation configuration or T_BL");
}

int Simulator::maxThreads() noexcept {
#ifdef _OPENMP
    return omp_get_max_threads();
#else
    return 1;
#endif
}

Frame Simulator::simulate(const Scene& scene, const ITrajectorySE3& body, const ScanTable& table,
                          double t_k, std::uint64_t frame_id, int threads) const {
    if (threads < 0 || !std::isfinite(t_k)) throw std::invalid_argument("invalid frame parameters");
    if (!threads) threads = maxThreads();
#ifndef _OPENMP
    if (threads != 1) throw std::invalid_argument("parallel scan requires OpenMP");
#endif
    const auto& rays = table.rays();
    const auto n = rays.size();
    Frame out;
    out.points.resize(n);
    out.truth.resize(n);
    std::vector<unsigned char> valid(n,0);
    std::exception_ptr error;
    const auto& T = cfg_.T_BL;

    // Rotating heads can fire many rings simultaneously. Reuse only an
    // identical emission instant on the same worker. No interpolation,
    // quantization, or cross-frame state. Each ray still traces its own
    // moving targets, visibility, Doppler and indexed random stream.
    struct LaserPose {
        double time = std::numeric_limits<double>::quiet_NaN();
        Mat3 R_WB;
        Vec3 o, v;
    } pose;

    // No reductions or shared random state. Each task owns its input slot,
    // including misses. The serial stable compaction below is independent
    // of scheduling and the size of the actual OpenMP team.
#ifdef _OPENMP
#pragma omp parallel for schedule(static) num_threads(threads) if(threads > 1) private(pose)
#endif
    for (std::int64_t i = 0; i < static_cast<std::int64_t>(n); ++i) {
        try {
            const auto& ray = rays[i];
            const double t = t_k + ray.dt_scan + cfg_.dt_sync;
            if (pose.time != t || (t == 0.0 && std::signbit(t) != std::signbit(pose.time))) {
                const auto s = body.evaluate(t);
                pose.o = s.p_WB + s.R_WB*T.p_BL;
                pose.v = s.v_WB_W + s.R_WB*s.omega_WB_B.cross(T.p_BL);
                pose.R_WB = s.R_WB;
                pose.time = t;
            }
            const Vec3& o = pose.o;
            const Vec3& v = pose.v;
            const Vec3 d = pose.R_WB*(T.R_BL*ray.u_L);
            const auto h = scene.intersect(t,o,d,cfg_.min_range,cfg_.max_range);
            if (!h) continue;
            const Vec3 p = h->range*ray.u_L, q = o+h->range*d;
            const double radial = cfg_.sign * (h->velocity_W-v).dot(d);
            const auto id = static_cast<std::uint32_t>(i);
            out.truth[i] = {p.x(),p.y(),p.z(),h->range,radial,ray.dt_scan,t,
                            q.x(),q.y(),q.z(),h->velocity_W.x(),h->velocity_W.y(),h->velocity_W.z(),
                            id,ray.ring,h->object_id,std::uint32_t(h->is_dynamic)};
            double measured = radial;
            if (cfg_.test_prng_hook)
                measured += 0.01 * prng::Counter{cfg_.global_seed,1,frame_id,id}.normal();
            out.points[i] = {float(p.x()),float(p.y()),float(p.z()),float(h->range),
                             float(measured),float(ray.dt_scan),id,ray.ring};
            valid[i] = 1;
        } catch (...) {
            // Exceptions cannot escape an OpenMP structured block.
#ifdef _OPENMP
#pragma omp critical(fmcwsim_ray_error)
#endif
            { if (!error) error = std::current_exception(); }
        }
    }
    if (error) std::rethrow_exception(error);
    std::size_t count = 0;
    for (std::size_t i=0; i<n; ++i) {
        if (!valid[i]) continue;
        if (count != i) {
            out.truth[count] = out.truth[i];
            out.points[count] = out.points[i];
        }
        ++count;
    }
    out.truth.resize(count);
    out.points.resize(count);
    const double start = t_k+cfg_.dt_sync;
    out.imu = ImuSimulator::batch(body,start,start+table.period(),cfg_.imu_hz,cfg_.imu_epoch);
    return out;
}
}  // namespace fmcwsim
