#include "fmcwsim/trajectory.hpp"

#include <algorithm>
#include <cmath>
#include <stdexcept>

namespace fmcwsim {
namespace {

using Mat4 = Eigen::Matrix4d;

Mat3 skew(const Vec3& w) {
    Mat3 K;
    K << 0.0, -w.z(), w.y(), w.z(), 0.0, -w.x(), -w.y(), w.x(), 0.0;
    return K;
}

void checkRotation(const Mat3& R) {
    if (!R.allFinite() || (R.transpose() * R - Mat3::Identity()).norm() > 1e-10 ||
        R.determinant() <= 0.0) {
        throw std::invalid_argument("Expected a proper SO(3) rotation");
    }
}

// Translation in the Lie algebra is J_l(phi)^(-1) p, not the raw relative
// position. The half-angle expression is well conditioned near pi.
Mat4 logSE3(const Eigen::Isometry3d& T, double& theta) {
    const Eigen::AngleAxisd aa(T.linear());
    theta = aa.angle();
    const double theta2 = theta * theta;
    const Mat3 W = skew(aa.axis() * theta);
    const double k = theta2 < 1e-6
        ? 1.0 / 12.0 + theta2 * (1.0 / 720.0 + theta2 / 30240.0)
        : (1.0 - 0.5 * theta / std::tan(0.5 * theta)) / theta2;
    Mat4 X = Mat4::Zero();
    X.topLeftCorner<3, 3>() = W;
    X.topRightCorner<3, 1>() = (Mat3::Identity() - 0.5 * W + k * W * W) * T.translation();
    return X;
}

// For an se(3) matrix X, X^4 = -theta^2 X^2. Reducing the exponential
// to I + b X + c2 b^2 X^2 + c3 b^3 X^3 keeps rotation and translation coupled.
Mat4 expScaled(const Mat4& X, const Mat4& X2, const Mat4& X3, double angle, double b) {
    const double z = b * angle;
    const double z2 = z * z;
    double c2, c3;
    if (z2 < 1e-4) {
        c2 = 0.5 + z2 * (-1.0 / 24.0 + z2 * (1.0 / 720.0 - z2 / 40320.0));
        c3 = 1.0 / 6.0 + z2 * (-1.0 / 120.0 + z2 * (1.0 / 5040.0 - z2 / 362880.0));
    } else {
        c2 = (1.0 - std::cos(z)) / z2;
        c3 = (z - std::sin(z)) / (z * z2);
    }
    return Mat4::Identity() + b * X + (c2 * b * b) * X2 + (c3 * b * b * b) * X3;
}

StateSE3 sinusoidalState(double t) {
    StateSE3 s;
    const Vec3 amplitude(1.7, 1.2, 0.65);
    const Vec3 frequency(2.3, 3.2, 4.3);
    const Vec3 angle_amplitude(0.32, 0.27, 0.56);
    const Vec3 angle_frequency(3.75, 4.25, 2.65);
    Vec3 angle, rate;
    for (int i = 0; i < 3; ++i) {
        const double w = frequency[i];
        s.p_WB[i] = amplitude[i] * std::sin(w * t);
        s.v_WB_W[i] = amplitude[i] * w * std::cos(w * t);
        s.a_WB_W[i] = -w * w * s.p_WB[i];
        const double f = angle_frequency[i];
        angle[i] = angle_amplitude[i] * std::sin(f * t);
        rate[i] = angle_amplitude[i] * f * std::cos(f * t);
    }
    const Mat3 Rx = Eigen::AngleAxisd(angle.x(), Vec3::UnitX()).toRotationMatrix();
    const Mat3 Ry = Eigen::AngleAxisd(angle.y(), Vec3::UnitY()).toRotationMatrix();
    const Mat3 Rz = Eigen::AngleAxisd(angle.z(), Vec3::UnitZ()).toRotationMatrix();
    s.R_WB = Rz * Ry * Rx;
    // Body rates are obtained by transporting each Euler axis into B.
    s.omega_WB_B = rate.x() * Vec3::UnitX() + Rx.transpose() *
        (rate.y() * Vec3::UnitY() + Ry.transpose() * (rate.z() * Vec3::UnitZ()));
    return s;
}

}  // namespace

AnalyticTrajectorySE3 AnalyticTrajectorySE3::constantVelocity(Vec3 p0, Vec3 v, Mat3 R0) {
    return constantTwist(p0, v, Vec3::Zero(), R0);
}

AnalyticTrajectorySE3 AnalyticTrajectorySE3::pureRotation(Vec3 p0, Vec3 omega, Mat3 R0) {
    return constantTwist(p0, Vec3::Zero(), omega, R0);
}

AnalyticTrajectorySE3 AnalyticTrajectorySE3::constantTwist(Vec3 p0, Vec3 v, Vec3 omega, Mat3 R0) {
    checkRotation(R0);
    if (!p0.allFinite() || !v.allFinite() || !omega.allFinite()) {
        throw std::invalid_argument("Non-finite initial state");
    }
    AnalyticTrajectorySE3 out;
    out.initial_.R_WB = R0;
    out.initial_.p_WB = p0;
    out.initial_.v_WB_W = v;
    out.initial_.omega_WB_B = omega;
    return out;
}

AnalyticTrajectorySE3 AnalyticTrajectorySE3::sinusoidal() {
    AnalyticTrajectorySE3 out;
    out.sinusoidal_ = true;
    return out;
}

StateSE3 AnalyticTrajectorySE3::evaluate(double t) const {
    if (!std::isfinite(t)) throw std::invalid_argument("Non-finite trajectory time");
    if (sinusoidal_) return sinusoidalState(t);
    StateSE3 s = initial_;
    s.p_WB += t * s.v_WB_W;
    const double rate = s.omega_WB_B.norm();
    if (rate > 0.0) {
        s.R_WB = initial_.R_WB * Eigen::AngleAxisd(rate * t, s.omega_WB_B / rate).toRotationMatrix();
    }
    return s;
}

CubicBSplineSE3::CubicBSplineSE3(double t0, double knot_dt,
                                 const std::vector<Eigen::Isometry3d>& controls)
    : t0_(t0), dt_(knot_dt), end_(t0) {
    if (controls.size() < 4 || !(dt_ > 0.0) || !std::isfinite(dt_) || !std::isfinite(t0_)) {
        throw std::invalid_argument("Uniform cubic spline needs N >= 4 and a finite, positive interval");
    }
    const std::size_t n_segments = controls.size() - 3;
    end_ += static_cast<double>(n_segments) * dt_;
    if (!std::isfinite(end_) || t0_ + dt_ <= t0_) {
        throw std::invalid_argument("Spline times exceed representable support");
    }
    bases_.reserve(n_segments);
    increments_.reserve(controls.size() - 1);
    for (std::size_t i = 0; i < controls.size(); ++i) {
        const auto& T = controls[i];
        checkRotation(T.linear());
        if (!T.matrix().allFinite() || !T.matrix().row(3).isApprox(Eigen::RowVector4d::UnitW(), 1e-12)) {
            throw std::invalid_argument("Invalid homogeneous control pose");
        }
        if (i < n_segments) bases_.push_back(T.matrix());
        if (i > 0) {
            Increment step;
            step.X = logSE3(controls[i - 1].inverse() * T, step.angle);
            step.X2 = step.X * step.X;
            step.X3 = step.X2 * step.X;
            increments_.push_back(step);
        }
    }
}

CubicBSplineSE3::Derivatives CubicBSplineSE3::evaluateDerivatives(double t) const {
    if (!(t >= t0_ && t <= end_)) throw std::out_of_range("Time outside spline support");
    const double s = (t - t0_) / dt_;
    const auto i = std::min(static_cast<std::size_t>(s), bases_.size() - 1);
    const double u = t == end_ ? 1.0 : std::min(1.0, s - static_cast<double>(i));
    const double a = 1.0 - u, inv = 1.0 / dt_;
    const double b[] = {1.0 - a*a*a/6.0, (1.0 + 3.0*u + 3.0*u*u - 2.0*u*u*u)/6.0, u*u*u/6.0};
    const double db[] = {0.5*a*a*inv, (0.5 + u - u*u)*inv, 0.5*u*u*inv};
    const double ddb[] = {-a*inv*inv, (1.0 - 2.0*u)*inv*inv, u*inv*inv};
    Derivatives jet{bases_[i], Mat4::Zero(), Mat4::Zero()};
    // Apply the product rule to T_i prod_j exp(b_j X_{i+j}).
    // X commutes with its own exponential but not with its neighbors.
    for (std::size_t j = 0; j < 3; ++j) {
        const auto& k = increments_[i + j];
        const Mat4 A = expScaled(k.X, k.X2, k.X3, k.angle, b[j]);
        const Mat4 dA = A * (k.X * db[j]);
        const Mat4 ddA = A * (k.X * ddb[j] + k.X2 * (db[j] * db[j]));
        jet.ddT = (jet.ddT * A + 2.0 * jet.dT * dA + jet.T * ddA).eval();
        jet.dT = (jet.dT * A + jet.T * dA).eval();
        jet.T *= A;
    }
    return jet;
}

StateSE3 CubicBSplineSE3::evaluate(double t) const {
    const auto jet = evaluateDerivatives(t);
    StateSE3 s;
    s.R_WB = jet.T.topLeftCorner<3, 3>();
    s.p_WB = jet.T.topRightCorner<3, 1>();
    s.v_WB_W = jet.dT.topRightCorner<3, 1>();
    s.a_WB_W = jet.ddT.topRightCorner<3, 1>();
    const Mat3 W = s.R_WB.transpose() * jet.dT.topLeftCorner<3, 3>();
    s.omega_WB_B = Vec3(W(2,1), W(0,2), W(1,0));
    return s;
}

}  // namespace fmcwsim
