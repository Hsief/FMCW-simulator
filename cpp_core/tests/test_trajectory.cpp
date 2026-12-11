#include "fmcwsim/trajectory.hpp"

#include <gtest/gtest.h>

#include <algorithm>
#include <cmath>
#include <iomanip>
#include <sstream>
#include <limits>
#include <stdexcept>

namespace fmcwsim {
namespace {

using Pose = Eigen::Isometry3d;
using Mat4 = Eigen::Matrix4d;

std::vector<Pose> nonCommutingControls() {
    const auto path = AnalyticTrajectorySE3::sinusoidal();
    std::vector<Pose> controls;
    for (int i = 0; i < 9; ++i) {
        const auto sample = path.evaluate(0.34 * i);
        Pose pose = Pose::Identity();
        pose.translation() = sample.p_WB;
        pose.linear() = sample.R_WB;
        controls.push_back(pose);
    }
    return controls;
}

TEST(Trajectory, CubicSplineCentralDifferences) {
    const CubicBSplineSE3 spline(-1.0, 0.5, nonCommutingControls());
    double max_first = 0.0, max_second = 0.0;
    // Three interior points per segment, each with three step sizes. Compare all entries
    // (including rotational acceleration) without differencing the twist.
    for (int i = 0; i < 6; ++i) {
        for (double u : {0.22, 0.53, 0.83}) {
            const double t = -1.0 + 0.5 * (i + u);
            const auto mid = spline.evaluateDerivatives(t);
            const StateSE3 s = spline.evaluate(t);
            double last_first = 0.0, last_second = 0.0;
            for (double h : {0.001, 0.0005, 0.00025}) {
                const Mat4 left = spline.evaluateDerivatives(t - h).T;
                const Mat4 right = spline.evaluateDerivatives(t + h).T;
                const Mat4 d = (right - left) / (2.0 * h);
                const Mat4 dd = (right - 2.0 * mid.T + left) / (h * h);
                const double first = (d - mid.dT).norm();
                const double second = (dd - mid.ddT).norm();
                EXPECT_LT(first, 20.0 * h * h);
                EXPECT_LT(second, 50.0 * h * h);
                if (last_first > 0.0) { EXPECT_LT(first, 0.27 * last_first); }
                if (last_second > 0.0) { EXPECT_LT(second, 0.31 * last_second); }
                last_first = first;
                last_second = second;
                const Mat3 W = s.R_WB.transpose() * d.topLeftCorner<3, 3>();
                const Vec3 w(W(2,1), W(0,2), W(1,0));
                EXPECT_LT((s.omega_WB_B - w).norm(), 20.0 * h * h);
                EXPECT_LT((s.v_WB_W - d.topRightCorner<3, 1>()).norm(), 20.0 * h * h);
                EXPECT_LT((s.a_WB_W - dd.topRightCorner<3, 1>()).norm(), 50.0 * h * h);
            }
            max_first = std::max(max_first, last_first);
            max_second = std::max(max_second, last_second);
        }
    }
    const auto scientific = [](double value) {
        std::ostringstream out;
        out << std::scientific << std::setprecision(10) << value;
        return out.str();
    };
    RecordProperty("max_dT_error_at_h_0_00025", scientific(max_first));
    RecordProperty("max_ddT_error_at_h_0_00025", scientific(max_second));
}

// Exact screw motion with nonzero pitch. Interpolating XYZ separately
// would shrink the circle and fail even with a perfect SO(3) spline.
TEST(Trajectory, CubicSplineScrewAndSmallAngles) {
    for (double angle : {0.0, 1e-11, 0.71, kPi - 1e-6}) {
        std::vector<Pose> controls;
        const auto pose = [angle](double s) {
            const double a = angle * s;
            Pose T = Pose::Identity();
            T.linear() = Eigen::AngleAxisd(a, Vec3::UnitZ()).toRotationMatrix();
            T.translation() = Vec3(1.2 * std::cos(a), 1.2 * std::sin(a), 0.4 * s);
            return T;
        };
        for (int i = 0; i < 8; ++i) controls.push_back(pose(i));
        const CubicBSplineSE3 spline(1.0, 0.5, controls);
        for (double t : {1.0, 1.08, 1.5, 2.14, 2.5, 3.24, 3.5}) {
            const Pose expected = pose(1.0 + (t - 1.0) / 0.5);
            const Vec3 p = expected.translation();
            const Vec3 w(0.0, 0.0, 2.0 * angle);
            const Vec3 v = w.cross(p) + 0.8 * Vec3::UnitZ();
            const auto s = spline.evaluate(t);
            EXPECT_LT((s.R_WB - expected.linear()).norm(), 1e-12);
            EXPECT_LT((s.p_WB - p).norm(), 1e-12);
            EXPECT_LT((s.v_WB_W - v).norm(), 1e-12);
            EXPECT_LT((s.a_WB_W - w.cross(v)).norm(), 1e-12);
            EXPECT_LT((s.omega_WB_B - w).norm(), 1e-12);
        }
    }
}

TEST(Trajectory, CubicSplineKnotsAndSupport) {
    auto controls = nonCommutingControls();
    const CubicBSplineSE3 spline(-1.0, 0.5, controls);
    EXPECT_DOUBLE_EQ(spline.startTime(), -1.0);
    EXPECT_DOUBLE_EQ(spline.endTime(), 2.0);
    EXPECT_NO_THROW(spline.evaluate(spline.startTime()));
    EXPECT_NO_THROW(spline.evaluate(spline.endTime()));
    EXPECT_THROW(spline.evaluate(std::nextafter(-1.0, -2.0)), std::out_of_range);
    EXPECT_THROW(spline.evaluate(std::nextafter(2.0, 3.0)), std::out_of_range);
    EXPECT_THROW(spline.evaluate(std::numeric_limits<double>::quiet_NaN()), std::out_of_range);
    for (int i = 1; i < 6; ++i) {
        const double t = -1.0 + i * 0.5;
        const auto left = spline.evaluateDerivatives(t - 1e-12);
        const auto right = spline.evaluateDerivatives(t + 1e-12);
        EXPECT_LT((left.T - right.T).norm(), 2e-11);
        EXPECT_LT((left.dT - right.dT).norm(), 1e-10);
        EXPECT_LT((left.ddT - right.ddT).norm(), 1e-9);
    }
    EXPECT_THROW(CubicBSplineSE3(0.0, 0.0, controls), std::invalid_argument);
    controls.resize(4);
    EXPECT_NO_THROW(CubicBSplineSE3(0.0, 0.1, controls).evaluate(0.1));
    controls[0].linear().col(0) *= -1.0;
    EXPECT_THROW(CubicBSplineSE3(0.0, 0.1, controls), std::invalid_argument);
    controls.resize(3);
    EXPECT_THROW(CubicBSplineSE3(0.0, 0.1, controls), std::invalid_argument);
}

TEST(Trajectory, SinusoidalBodyRateAndAcceleration) {
    const auto path = AnalyticTrajectorySE3::sinusoidal();
    for (double t : {-0.25, 0.0, 0.75, 1.34, 4.2}) {
        constexpr double h = 1e-6;
        const auto c = path.evaluate(t), m = path.evaluate(t - h), p = path.evaluate(t + h);
        const Mat3 W = c.R_WB.transpose() * (p.R_WB - m.R_WB) / (2.0 * h);
        const Vec3 w(W(2,1), W(0,2), W(1,0));
        EXPECT_LT((w - c.omega_WB_B).norm(), 2e-9);
        EXPECT_LT(((p.p_WB - m.p_WB) / (2.0 * h) - c.v_WB_W).norm(), 2e-9);
        EXPECT_LT(((p.v_WB_W - m.v_WB_W) / (2.0 * h) - c.a_WB_W).norm(), 1e-8);
    }
}

}  // namespace
}  // namespace fmcwsim
