#include "fmcwsim/imu_simulator.hpp"
#include <algorithm>

namespace fmcwsim {
namespace {
std::int64_t firstTick(double t, double hz, double epoch) {
    double k = (t-epoch)*hz;
    if (!std::isfinite(k) || std::abs(k) >= 0x1.0p52)
        throw std::invalid_argument("IMU tick outside exact integer range");
    // Reconcile endpoint round-off, e.g. (0.1 + 0.2)*200 versus 0.3*200.
    const double nearest = std::round(k);
    const double eps = std::min(0.125, 8*std::numeric_limits<double>::epsilon()*
        std::max({1.0,std::abs(k),std::abs(t)*hz,std::abs(epoch)*hz}));
    if (std::abs(k-nearest) <= eps) k = nearest;
    return static_cast<std::int64_t>(std::ceil(k));
}
}  // namespace

ImuSample ImuSimulator::sample(const ITrajectorySE3& body, double t) {
    const auto s = body.evaluate(t);
    const Vec3 gravity_W(0,0,-9.80665);
    return {t, s.R_WB.transpose()*(s.a_WB_W-gravity_W), s.omega_WB_B};
}

std::vector<ImuSample> ImuSimulator::batch(const ITrajectorySE3& body, double begin,
                                          double end, double hz, double epoch) {
    if (!(hz > 0 && end >= begin)) throw std::invalid_argument("invalid IMU interval/rate");
    const auto first = firstTick(begin,hz,epoch), stop = firstTick(end,hz,epoch);
    std::vector<ImuSample> samples;
    samples.reserve(static_cast<std::size_t>(stop-first));
    // The snapped lower tick can round just below begin (e.g. 0.3 vs
    // 0.1 + 0.2). Use the supplied boundary to stay inside spline support.
    for (auto k = first; k < stop; ++k)
        samples.push_back(sample(body,std::max(begin,epoch+double(k)/hz)));
    return samples;
}
}  // namespace fmcwsim
