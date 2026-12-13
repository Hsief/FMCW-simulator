#include "fmcwsim/simulator.hpp"
#include <gtest/gtest.h>
#include <atomic>
#include <cstring>

namespace fmcwsim {
namespace {
class CountedBody final : public ITrajectorySE3 {
public:
    StateSE3 evaluate(double t) const override {
        ++calls;
        return trajectory.evaluate(t);
    }
    mutable std::atomic<unsigned> calls{0};
    const AnalyticTrajectorySE3 trajectory = AnalyticTrajectorySE3::sinusoidal();
};

TEST(Emission, SimultaneousRingsMatchInterleavedRaysByteForByte) {
    // Same rays and times. Column-major groups 17 simultaneous returns,
    // ring-major forces a fresh evaluation for each (including wraparound).
    constexpr unsigned cols = 43, rings = 17;
    std::vector<double> elevations;
    for (unsigned j=0; j<rings; ++j) elevations.push_back((int(j)-8) * 0.05);
    const auto table = RotatingMultiBeam(0.1,cols,elevations);
    std::vector<Ray> interleaved;
    for (unsigned j=0; j<rings; ++j)
        for (unsigned i=0; i<cols; ++i) interleaved.push_back(table.rays()[i*rings+j]);
    TriangleMesh room, target;
    room.addBox({-15,-15,-10},{15,15,10},1);
    target.addBox({-1,-2,-2},{1,2,2});
    Scene scene;
    scene.mesh = SAHBVH(room);
    scene.objects.emplace_back(2, std::make_shared<SAHBVH>(target),
        std::make_shared<AnalyticTrajectorySE3>(AnalyticTrajectorySE3::constantTwist(
            {6,0,0}, {0,1,0}, {0.3,0.1,0.9})));
    SimConfig cfg;
    cfg.T_BL.p_BL = {0.51,-0.31,0.24};
    cfg.T_BL.R_BL = Eigen::AngleAxisd(0.27,Vec3::UnitZ()).toRotationMatrix();
    cfg.dt_sync = -0.0037;
    const Simulator sim(cfg);
    CountedBody grouped, separated;
    const auto a = sim.simulate(scene,grouped,table,0.23,37,1);
    const auto b = sim.simulate(scene,separated,ScanTable(0.1,interleaved),0.23,37,1);
    ASSERT_EQ(a.points.size(),cols*rings);
    ASSERT_EQ(b.points.size(),a.points.size());
    ASSERT_EQ(a.truth.size(),a.points.size());
    ASSERT_EQ(b.truth.size(),a.truth.size());
    EXPECT_EQ(grouped.calls.load(),cols+a.imu.size());
    EXPECT_EQ(separated.calls.load(),cols*rings+b.imu.size());
    unsigned moving = 0;
    for (unsigned i=0; i<cols*rings; ++i) {
        const auto j = (i%rings)*cols+i/rings;
        auto point = b.points[j];
        auto truth = b.truth[j];
        ASSERT_EQ(point.ray_id,j);
        ASSERT_EQ(truth.ray_id,j);
        point.ray_id = truth.ray_id = i;
        ASSERT_EQ(0,std::memcmp(&point,&a.points[i],sizeof(point))) << i;
        ASSERT_EQ(0,std::memcmp(&truth,&a.truth[i],sizeof(truth))) << i;
        moving += truth.is_dynamic;
    }
    EXPECT_GT(moving,0u);
    EXPECT_LT(moving,cols*rings);
}

TEST(Emission, ConsecutiveRepresentableTimesAreNotMerged) {
    const double a = 0.03125, b = std::nextafter(a,1.);
    const ScanTable table(0.1,{{Vec3::UnitX(),a,0},{Vec3::UnitY(),a,1},
                               {Vec3::UnitX(),b,0},{Vec3::UnitY(),b,1},
                               {Vec3::UnitX(),a,0}});
    CountedBody body;
    Scene scene;
    const auto frame = Simulator().simulate(scene,body,table,0.,0,1);
    EXPECT_EQ(body.calls.load(),3+frame.imu.size());
    EXPECT_TRUE(frame.points.empty());
}
}  // namespace
}  // namespace fmcwsim
