#include "fmcwsim/pose_track.hpp"
#include <algorithm>
#include <charconv>
#include <cmath>
#include <limits>
#include <stdexcept>
#include <string>

namespace fmcwsim {

StateSE3 SlalomTrajectory::evaluate(double t) const {
    if (!std::isfinite(t)) throw std::invalid_argument("Non-finite slalom time");
    StateSE3 s;
    constexpr double w = .93;
    s.p_WB = {5*t, .9*(1-std::cos(t)), .3*(1-std::cos(w*t))};
    s.v_WB_W = {5, .9*std::sin(t), .3*w*std::sin(w*t)};
    s.a_WB_W = {0, .9*std::cos(t), .3*w*w*std::cos(w*t)};
    const auto& v = s.v_WB_W;
    const auto& a = s.a_WB_W;
    const double horizontal = std::hypot(v.x(),v.y());
    const double roll = .055*std::sin(.83*t);
    const double pitch = -std::atan2(v.z(),horizontal);
    const double yaw = std::atan2(v.y(),v.x());
    const double droll = .055*.83*std::cos(.83*t);
    const double dpitch = (v.z()*v.y()*a.y()/horizontal-horizontal*a.z())/v.squaredNorm();
    const double dyaw = v.x()*a.y()/(horizontal*horizontal);
    const Mat3 rx = Eigen::AngleAxisd(roll,Vec3::UnitX()).toRotationMatrix();
    const Mat3 ry = Eigen::AngleAxisd(pitch,Vec3::UnitY()).toRotationMatrix();
    s.R_WB = Eigen::AngleAxisd(yaw,Vec3::UnitZ())*ry*rx;
    s.omega_WB_B = droll*Vec3::UnitX() + rx.transpose() *
        (dpitch*Vec3::UnitY() + ry.transpose()*(dyaw*Vec3::UnitZ()));
    return s;
}

PoseTrack::PoseTrack(std::istream& csv) {
    std::string line;
    auto read = [&] {
        if (!std::getline(csv, line)) return false;
        if (!line.empty() && line.back() == '\r') line.pop_back();
        return true;
    };
    if (!read() || line != "t,x,y,z,qx,qy,qz,qw")
        throw std::invalid_argument("Expected pose CSV header t,x,y,z,qx,qy,qz,qw");
    while (read()) {
        const auto error = [&](const char* why) {
            return std::invalid_argument("Pose CSV line " + std::to_string(times_.size()+2) + ": " + why);
        };
        if (times_.size() >= 1000000 || line.size() > 1024)
            throw error("pose file exceeds limits");
        double fields[8];
        const char* p = line.data();
        const char* end = p + line.size();
        for (unsigned i = 0; i < 8; ++i) {
            const auto parsed = std::from_chars(p,end,fields[i]);
            if (parsed.ec != std::errc{} || !std::isfinite(fields[i]) ||
                (i < 7 ? parsed.ptr == end || *parsed.ptr != ',' : parsed.ptr != end))
                throw error("expected exactly eight finite decimal numbers");
            p = parsed.ptr + (i < 7);
        }
        Sample pose = Eigen::Map<const Sample>(fields+1);
        auto q = pose.tail<4>();
        if (std::abs(q.norm()-1.0) > 1e-5) throw error("quaternion must be unit length");
        q.normalize();
        if (!times_.empty()) {
            const double h = fields[0]-times_.back();
            if (!(h > 0 && std::isfinite(h))) throw error("times must strictly increase");
            const double dot = q.dot(poses_.back().tail<4>());
            if (std::abs(dot) < 1e-10) throw error("ambiguous half-turn, supply intermediate samples");
            if (dot < 0) q *= -1;
        }
        times_.push_back(fields[0]);
        poses_.push_back(pose);
    }
    if (csv.bad() || size() < 2) throw std::invalid_argument("Need at least two readable poses");

    // Thomas elimination, solving seven right-hand sides in O(n).
    second_.resize(size(),Sample::Zero());
    std::vector<double> upper(size(),0);
    for (std::size_t i = 1; i+1 < size(); ++i) {
        const double h = times_[i]-times_[i-1], k = times_[i+1]-times_[i];
        const double pivot = 2*(h+k)-h*upper[i-1];
        if (!std::isfinite(pivot)) throw std::invalid_argument("Invalid spline intervals");
        upper[i] = k/pivot;
        second_[i] = (6*((poses_[i+1]-poses_[i])/k-(poses_[i]-poses_[i-1])/h)
            -h*second_[i-1])/pivot;
    }
    for (std::size_t i = size()-1; i-- > 1;)
        second_[i] -= upper[i]*second_[i+1];

    // The four Bezier controls of each unnormalized orientation segment
    // must lie on one side of a separating plane. By convexity the entire
    // segment then stays safely away from zero, even at irregular spacings.
    for (std::size_t i = 0; i+1 < size(); ++i) {
        const double h = times_[i+1]-times_[i];
        const double k = h*h/18;
        const Sample delta = poses_[i+1]-poses_[i];
        const Sample b1 = poses_[i]+delta/3-k*(2*second_[i]+second_[i+1]);
        const Sample b2 = poses_[i+1]-delta/3-k*(second_[i]+2*second_[i+1]);
        const Eigen::Vector4d axis = (poses_[i]+poses_[i+1]).tail<4>().normalized();
        if (!b1.allFinite() || !b2.allFinite() || !(delta/h).allFinite() ||
            b1.tail<4>().dot(axis) < 1e-3 || b2.tail<4>().dot(axis) < 1e-3)
            throw std::invalid_argument("Ill-conditioned pose segment " + std::to_string(i));
    }
}

void PoseTrack::requireSupport(double duration, double sync) const {
    if (!(duration > 0) || !std::isfinite(duration) || !std::isfinite(sync) ||
        startTime() > std::min(0.0,sync) || endTime() < duration+std::max(0.0,sync))
        throw std::invalid_argument("Pose track must cover both nominal and sync-shifted acquisition windows");
}

StateSE3 PoseTrack::evaluate(double t) const {
    if (!(t >= startTime() && t <= endTime())) throw std::out_of_range("Time outside pose track");
    const std::size_t i = t == endTime() ? size()-2 :
        std::size_t(std::upper_bound(times_.begin(), times_.end(),t)-times_.begin()-1);
    const double h = times_[i+1]-times_[i];
    const double b = (t-times_[i])/h, a = 1-b;
    const Sample p = a*poses_[i] + b*poses_[i+1] +
        (h*h/6)*((a*a*a-a)*second_[i] + (b*b*b-b)*second_[i+1]);
    const Sample v = (poses_[i+1]-poses_[i])/h +
        (h/6)*((1-3*a*a)*second_[i] + (3*b*b-1)*second_[i+1]);
    const Sample acc = a*second_[i] + b*second_[i+1];
    const double norm = p.tail<4>().norm();
    Eigen::Quaterniond q, dq;
    q.coeffs() = p.tail<4>()/norm;
    dq.coeffs() = (v.tail<4>()-q.coeffs()*q.coeffs().dot(v.tail<4>()))/norm;
    StateSE3 s;
    s.p_WB = p.head<3>();
    s.v_WB_W = v.head<3>();
    s.a_WB_W = acc.head<3>();
    s.R_WB = q.toRotationMatrix();
    s.omega_WB_B = 2*(q.conjugate()*dq).vec();
    if (!s.p_WB.allFinite() || !s.v_WB_W.allFinite() || !s.a_WB_W.allFinite() ||
        !s.R_WB.allFinite() || !s.omega_WB_B.allFinite())
        throw std::domain_error("Non-finite interpolated state");
    return s;
}

}  // namespace fmcwsim
