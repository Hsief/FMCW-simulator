#pragma once

#include "fmcwsim/trajectory.hpp"
#include <istream>

namespace fmcwsim {

// Smooth synthetic turn/climb fixture. The forward axis is tangent to the
// three-dimensional path, with a small independent body roll.
class SlalomTrajectory final : public ITrajectorySE3 {
public:
    StateSE3 evaluate(double t) const override;
};

// Interpolate time-stamped T_WB samples (unlike CubicBSplineSE3 controls).
// Translation and sign-continuous xyzw components use natural cubic splines.
// Normalize the latter before differentiating SO(3). No extrapolation.
class PoseTrack final : public ITrajectorySE3 {
public:
    explicit PoseTrack(std::istream& csv);
    double startTime() const noexcept { return times_.front(); }
    double endTime() const noexcept { return times_.back(); }
    std::size_t size() const noexcept { return times_.size(); }
    StateSE3 evaluate(double t) const override;
    void requireSupport(double duration, double sync) const;
private:
    using Sample = Eigen::Matrix<double, 7, 1>;
    std::vector<double> times_;
    std::vector<Sample> poses_, second_;
};

}  // namespace fmcwsim
