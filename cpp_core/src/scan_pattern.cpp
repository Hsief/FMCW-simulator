#include "fmcwsim/scan_pattern.hpp"
#include <utility>

namespace fmcwsim {
namespace {
Vec3 direction(double az, double el) {
    return {std::cos(el)*std::cos(az), std::cos(el)*std::sin(az), std::sin(el)};
}
std::size_t sizeOf(std::uint32_t n, std::size_t m) {
    if (!n || !m || m > std::numeric_limits<std::uint32_t>::max()/n)
        throw std::invalid_argument("invalid scan dimensions");
    return n*m;
}
}  // namespace

ScanTable::ScanTable(double period, std::vector<Ray> rays)
    : period_(period), rays_(std::move(rays)) {
    if (!(period > 0) || !std::isfinite(period) || rays_.empty() ||
        rays_.size() > std::numeric_limits<std::uint32_t>::max())
        throw std::invalid_argument("invalid period or empty/oversized ray table");
    for (const auto& r : rays_) {
        if (!(0 <= r.dt_scan && r.dt_scan < period) || !r.u_L.allFinite() ||
            std::abs(r.u_L.squaredNorm()-1.0) > 1e-12)
            throw std::invalid_argument("ray needs unit direction and offset in [0,period)");
    }
}

ScanTable RotatingMultiBeam(double period, std::uint32_t columns,
                            const std::vector<double>& elevations, double start) {
    std::vector<Ray> rays;
    rays.reserve(sizeOf(columns,elevations.size()));
    for (std::uint32_t j = 0; j < columns; ++j) {
        const double phase = double(j)/columns;
        for (std::uint32_t k = 0; k < elevations.size(); ++k)
            rays.push_back({direction(start+2*kPi*phase, elevations[k]), period*phase, k});
    }
    return {period,std::move(rays)};
}

ScanTable SolidStateGrid(double period, std::uint32_t cols, std::uint32_t rows,
                         double hfov, double vfov) {
    if (!(hfov > 0 && hfov <= 2*kPi && vfov > 0 && vfov <= kPi))
        throw std::invalid_argument("invalid raster field of view");
    std::vector<Ray> rays;
    const auto n = sizeOf(cols, rows);
    rays.reserve(n);
    for (std::uint32_t k = 0; k < rows; ++k)
        for (std::uint32_t j = 0; j < cols; ++j) {
            double az = hfov*((j+0.5)/cols - 0.5), el = vfov*((k+0.5)/rows - 0.5);
            rays.push_back({direction(az,el), period*double(rays.size())/double(n), k});
        }
    return {period,std::move(rays)};
}

ScanTable NonRepetitiveRisley(double period, std::uint32_t count, double frame_time,
                               double angle, double hz) {
    if (!(angle > 0 && angle < kPi/2 && hz > 0 && std::isfinite(hz)))
        throw std::invalid_argument("invalid Risley parameters");
    std::vector<Ray> rays;
    rays.reserve(sizeOf(count,1));
    const double a = std::tan(angle);
    for (std::uint32_t i=0; i<count; ++i) {
        const double dt = period*double(i)/count;
        const double p = 2*kPi*hz*(frame_time+dt), q = -std::sqrt(2.0)*p;
        const Vec3 u(1.0, a*(std::cos(p)+std::cos(q)), a*(std::sin(p)+std::sin(q)));
        rays.push_back({u.normalized(), dt, 0});
    }
    return {period,std::move(rays)};
}
}  // namespace fmcwsim
