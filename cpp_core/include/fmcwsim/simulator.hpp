#pragma once
#include "geometry.hpp"
#include "imu_simulator.hpp"
#include "scan_pattern.hpp"

namespace fmcwsim {
class Simulator {
public:
    explicit Simulator(SimConfig config = {});
    // Inputs must remain immutable during a call. All trajectory evaluations
    // must be thread-safe. Thread count 0 means OpenMP runtime default.
    Frame simulate(const Scene& scene, const ITrajectorySE3& body, const ScanTable& table,
                   double t_k, std::uint64_t frame_id, int threads = 0) const;
    static int maxThreads() noexcept;
private:
    SimConfig cfg_;
};
}  // namespace fmcwsim
