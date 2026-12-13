#include "fmcwsim/pose_track.hpp"
#include "fmcwsim/simulator.hpp"
#include <gtest/gtest.h>
#include <iomanip>
#include <sstream>

namespace fmcwsim {
namespace {

const std::string header = "t,x,y,z,qx,qy,qz,qw\r\n";

PoseTrack readPoses(const std::string& contents) {
    std::istringstream csv(contents);
    return PoseTrack(csv);
}

TEST(PoseTrack, RejectsMalformedAmbiguousOrUnsupportedData) {
    const std::string first = header+"0,0,0,0,0,0,0,1\n";
    EXPECT_THROW(readPoses("time,x,y,z,qw,qx,qy,qz\n"),std::invalid_argument);
    EXPECT_THROW(readPoses(first),std::invalid_argument);
    for (const auto* bad : {
        "0,0,0,0,0,0,0,1", "-1,0,0,0,0,0,0,1", ".1,0,0,0,0,0,0,1,0",
        ".1,0,0,0,0,0,0,1,", ".1,0,0,0,0,0,1", ".1,0,0,0,0,0,0,nan",
        ".1,0,0,inf,0,0,0,1", ".1,0,0,0,0,0,0,2", ".1,0,0,0,0,0,0,0",
        ".1,0,0,0,0,1,0,0", ".1,0,0,0,0,0,0,1e-999"
    }) EXPECT_THROW(readPoses(first+bad),std::invalid_argument) << bad;
    const auto path = readPoses(first+"1,1,0,0,0,0,0,-1\n");
    EXPECT_NO_THROW(path.requireSupport(1,0));
    EXPECT_THROW(path.requireSupport(.8,-.01),std::invalid_argument);
    EXPECT_THROW(path.requireSupport(.99,.02),std::invalid_argument);
    EXPECT_THROW(path.evaluate(-1e-10),std::out_of_range);
    EXPECT_THROW(path.evaluate(1+1e-10),std::out_of_range);
    EXPECT_THROW(path.evaluate(std::numeric_limits<double>::quiet_NaN()),std::out_of_range);
    for (double t : {0.,.3,.5,1.}) {
        const auto s = path.evaluate(t);
        EXPECT_DOUBLE_EQ(s.p_WB.x(),t);
        EXPECT_DOUBLE_EQ(s.v_WB_W.x(),1);
        EXPECT_EQ(s.R_WB,Mat3::Identity());
        EXPECT_EQ(s.omega_WB_B,Vec3::Zero());
    }
}

TEST(PoseTrack, NonuniformInterpolationAndAnalyticRates) {
    const SlalomTrajectory route;
    std::ostringstream text;
    text << header << std::setprecision(17);
    const std::vector<double> times = {-.03,0.,.08,.23,.39,.4,.74,1.1,1.7};
    int sign = -1;
    for (double t : times) {
        const auto s = route.evaluate(t);
        const Eigen::Quaterniond q(s.R_WB);
        text << t << ',' << s.p_WB.x() << ',' << s.p_WB.y() << ',' << s.p_WB.z()
             << ',' << sign*q.x() << ',' << sign*q.y() << ',' << sign*q.z() << ',' << sign*q.w() << '\n';
        sign *= -1;
    }
    const auto path = readPoses(text.str());
    EXPECT_EQ(path.size(),times.size());
    for (double t : times) {
        const auto s = path.evaluate(t);
        const auto r = route.evaluate(t);
        EXPECT_LT((s.p_WB-r.p_WB).norm(),1e-13);
        EXPECT_LT((s.R_WB-r.R_WB).norm(),1e-13);
        EXPECT_LT((r.R_WB.col(0)-r.v_WB_W.normalized()).norm(),1e-13);
    }
    for (const ITrajectorySE3* motion : std::vector<const ITrajectorySE3*>{&route,&path}) {
        for (double t : {.021,.173,.271,.395,.564,.885,1.31}) {
            const double h = 1e-5;
            const auto a = motion->evaluate(t-h), b = motion->evaluate(t+h);
            const auto m = motion->evaluate(t);
            const Mat3 w = m.R_WB.transpose()*(b.R_WB-a.R_WB)/(2*h);
            EXPECT_LT((m.v_WB_W-(b.p_WB-a.p_WB)/(2*h)).norm(),5e-9);
            EXPECT_LT((m.a_WB_W-(b.v_WB_W-a.v_WB_W)/(2*h)).norm(),5e-9);
            EXPECT_LT((m.omega_WB_B-Vec3(w(2,1),w(0,2),w(1,0))).norm(),5e-9);
        }
    }
    for (double t : {.08,.23,.39,.4,.74}) {
        const auto a = path.evaluate(t-1e-9), b = path.evaluate(t+1e-9);
        EXPECT_LT((b.a_WB_W-a.a_WB_W).norm(),1e-6);
        EXPECT_LT((b.omega_WB_B-a.omega_WB_B).norm(),1e-7);
    }
}

TEST(PoseTrack, OpticalLeverDopplerAndBodyImuOnRotatingTrack) {
    // Two endpoints interpolate a normalized quaternion. At the midpoint
    // of a 90-degree turn in one second, yaw rate = 4 tan(pi / 8).
    auto path = readPoses(header+
        "0,0,0,0,0,0,0,1\n1,0,0,0,0,0,.7071067811865475,.7071067811865475\n");
    SimConfig cfg;
    cfg.T_BL.p_BL = Vec3(2,0,0);
    cfg.dt_sync = .01;
    TriangleMesh room;
    room.addBox({-10,-10,-10},{10,10,10},1);
    Scene scene;
    scene.mesh = SAHBVH(room);
    const auto frame = Simulator(cfg).simulate(scene,path,ScanTable(.1,{{Vec3::UnitY(),0,0}}),.49,0,1);
    ASSERT_EQ(frame.truth.size(),1u);
    EXPECT_DOUBLE_EQ(frame.truth.front().t_emit,.5);
    const double rate = 4*std::tan(kPi/8);
    EXPECT_NEAR(frame.truth.front().doppler,-2*rate,1e-13);
    ASSERT_EQ(frame.imu.size(),20u);
    EXPECT_DOUBLE_EQ(frame.imu.front().t,.5);
    EXPECT_NEAR(frame.imu.front().angular_rate_B.z(),rate,1e-13);
    EXPECT_LT((frame.imu.front().specific_force_B-Vec3(0,0,9.80665)).norm(),1e-13);
}

}  // namespace
}  // namespace fmcwsim
