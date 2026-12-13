#pragma once
#include "types.hpp"

namespace fmcwsim {
struct Ray {
    Vec3 u_L;
    double dt_scan;
    std::uint32_t ring;
};

class ScanTable {
public:
    ScanTable(double period, std::vector<Ray> rays);
    double period() const noexcept { return period_; }
    const std::vector<Ray>& rays() const noexcept { return rays_; }
private:
    double period_;
    std::vector<Ray> rays_;
};

// Angles are radians. Azimuth zero looks along +X, positive turns toward +Y.
// All rings in a rotating column share an emission time.
ScanTable RotatingMultiBeam(double period, std::uint32_t columns,
                            const std::vector<double>& elevations, double azimuth_start = 0.0);
// Row-major sequential raster, sampling pixel centres.
ScanTable SolidStateGrid(double period, std::uint32_t cols, std::uint32_t rows,
                         double horizontal_fov, double vertical_fov);
// Two counter-rotating angular deflectors, evaluated in the tangent plane.
// Provide absolute frame time to continue the pattern across frame boundaries.
ScanTable NonRepetitiveRisley(double period, std::uint32_t count, double frame_time = 0.0,
                               double prism_angle = 0.16, double frequency_hz = 37.0);
}  // namespace fmcwsim
