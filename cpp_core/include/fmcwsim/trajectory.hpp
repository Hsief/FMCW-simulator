#pragma once

#include "fmcwsim/types.hpp"

#include <Eigen/Geometry>
#include <vector>

namespace fmcwsim {

// Implementations are immutable during a scan. Times are in seconds on the
// trajectory clock, including any LiDAR sync correction made by the caller.
class ITrajectorySE3 {
public:
    virtual ~ITrajectorySE3() = default;
    virtual StateSE3 evaluate(double t) const = 0;
};

class AnalyticTrajectorySE3 final : public ITrajectorySE3 {
public:
    static AnalyticTrajectorySE3 constantVelocity(Vec3 p0, Vec3 v_world,
                                                  Mat3 R0 = Mat3::Identity());
    static AnalyticTrajectorySE3 pureRotation(Vec3 p0, Vec3 omega_body,
                                              Mat3 R0 = Mat3::Identity());

    // Constant world linear velocity and body angular rate, with pose at t=0.
    static AnalyticTrajectorySE3 constantTwist(Vec3 p0, Vec3 v_world, Vec3 omega_body,
                                               Mat3 R0 = Mat3::Identity());
    // Noncommuting ZYX attitude and 3-axis position oscillations.
    static AnalyticTrajectorySE3 sinusoidal();
    StateSE3 evaluate(double t) const override;

private:
    AnalyticTrajectorySE3() = default;
    StateSE3 initial_{};
    bool sinusoidal_ = false;
};

// Cumulative uniform cubic spline on SE(3). Four consecutive controls
// define each segment. Control poses generally do not lie on the spline.
// The logarithm uses the principal relative rotation (increments < pi
// are recommended to avoid the ambiguity at exactly half a turn).
class CubicBSplineSE3 final : public ITrajectorySE3 {
public:
    struct Derivatives {
        Eigen::Matrix4d T, dT, ddT;  // T_WB and derivatives w.r.t. seconds
    };

    CubicBSplineSE3(double t0, double knot_dt, const std::vector<Eigen::Isometry3d>& controls);

    // Closed support [t0, t0 + (N - 3) * knot_dt]. No extrapolation.
    double startTime() const noexcept { return t0_; }
    double endTime() const noexcept { return end_; }
    Derivatives evaluateDerivatives(double t) const;
    StateSE3 evaluate(double t) const override;

private:
    struct Increment {
        Eigen::Matrix4d X, X2, X3;
        double angle;
    };

    double t0_, dt_, end_;
    std::vector<Eigen::Matrix4d> bases_;
    std::vector<Increment> increments_;
};

}  // namespace fmcwsim
