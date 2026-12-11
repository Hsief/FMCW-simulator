#include "fmcwsim/simulator.hpp"
#include "fmcwsim/prng.hpp"
#include <gtest/gtest.h>
#include <array>
#include <set>

namespace fmcwsim {
namespace {
using Path = AnalyticTrajectorySE3;

TEST(Contract, ImuGridAndSplineLowerBound) {
    const double start = 0.1 + 0.2;
    const std::vector<Eigen::Isometry3d> controls(5, Eigen::Isometry3d::Identity());
    const CubicBSplineSE3 spline(start, 0.1, controls);
    const auto frame = Simulator().simulate(Scene(), spline,
        SolidStateGrid(0.1, 10, 3, 0.3, 0.2), start, 0, 1);
    ASSERT_TRUE(frame.points.empty());
    ASSERT_EQ(frame.imu.size(), 20u);
    EXPECT_GE(frame.imu.front().t, start);
    EXPECT_LT(frame.imu.back().t, start + 0.1);
    EXPECT_LT((frame.imu.front().specific_force_B - Vec3(0,0,9.80665)).norm(), 1e-13);
    EXPECT_EQ(frame.imu.front().angular_rate_B.norm(), 0);
    // Ten adjacent frames, a fractional number of ticks per frame and nonzero sync.
    const auto fixed = Path::constantVelocity(Vec3::Zero(), Vec3::Zero());
    SimConfig cfg;
    cfg.imu_hz = 137.0;
    cfg.dt_sync = -0.013;
    cfg.imu_epoch = -0.05;
    const auto table = RotatingMultiBeam(0.1, 5, {0.0});
    const auto all = ImuSimulator::batch(fixed,cfg.dt_sync,1.0+cfg.dt_sync,cfg.imu_hz,cfg.imu_epoch);
    std::size_t k = 0;
    for (int j = 0; j < 10; ++j) {
        const auto batch = Simulator(cfg).simulate(Scene(), fixed, table, j*0.1, j, 1);
        for (const auto& sample : batch.imu) {
            ASSERT_LT(k,all.size());
            EXPECT_DOUBLE_EQ(sample.t,all[k++].t);
        }
    }
    EXPECT_EQ(k,137u);
    EXPECT_EQ(k,all.size());
}

TEST(Contract, BVHBoundaryVisibilityAndClipping) {
    TriangleMesh mesh;
    mesh.addQuad({2,0,-1},{2,27,-1},{2,27,1},{2,0,1},8);
    for (int j = 1; j < 30; ++j)
        mesh.addBox({3.0*j,-1,-1},{3.0*j+1,1,1},100+j);
    const SAHBVH bvh(mesh);
    ASSERT_GT(bvh.nodeCount(), 1u);
    const Vec3 edge(2,27,0);
    const auto grazing = bvh.intersect(Vec3::Zero(),edge.normalized(),0,30);
    ASSERT_TRUE(grazing);
    EXPECT_EQ(grazing->object_id,8u);
    EXPECT_LT(std::abs(grazing->range - edge.norm()),1e-10);
    EXPECT_FALSE(bvh.intersect(Vec3::Zero(),Vec3::UnitX(),0,std::nextafter(2.0,0.0)));
    const auto second = bvh.intersect(Vec3::Zero(), Vec3::UnitX(),2.5,3.0);
    ASSERT_TRUE(second);
    EXPECT_DOUBLE_EQ(second->range,3);
    EXPECT_EQ(second->object_id,101u);
    EXPECT_FALSE(bvh.intersect(Vec3::Zero(),-Vec3::UnitX(),0,30));
}

TEST(Contract, CounterAndScanTables) {
    std::set<std::uint64_t> draws;
    for (auto c : std::array<prng::Counter,5>{{{1,2,3,4},{2,2,3,4},{1,3,3,4},{1,2,4,4},{1,2,3,5}}}) {
        EXPECT_TRUE(std::isfinite(c.normal()));
        for (unsigned lane=0; lane<64; ++lane) {
            EXPECT_TRUE(draws.insert(c.bits(lane)).second);
            EXPECT_GT(c.uniform(lane),0);
            EXPECT_LT(c.uniform(lane),1);
        }
    }
    auto multi = RotatingMultiBeam(0.1,4,{-0.1,0.0});
    ASSERT_EQ(multi.rays().size(),8u);
    EXPECT_EQ(multi.rays()[3].ring,1u);
    EXPECT_LT((multi.rays()[3].u_L-Vec3::UnitY()).norm(),1e-14);
    EXPECT_DOUBLE_EQ(multi.rays()[3].dt_scan,0.025);
    const auto a = NonRepetitiveRisley(0.2,200);
    const auto b = NonRepetitiveRisley(0.1,100,0.1);
    for (unsigned i=0; i<100; ++i)
        EXPECT_LT((a.rays()[100+i].u_L-b.rays()[i].u_L).norm(),1e-12);
    EXPECT_THROW(ScanTable(0.1,{{Vec3::UnitX(),-1e-6,0}}),std::invalid_argument);
    EXPECT_THROW(ScanTable(0.1,{{Vec3::UnitX(),0.1,0}}),std::invalid_argument);
    EXPECT_THROW(ScanTable(0.1,{{Vec3::Zero(),0.0,0}}),std::invalid_argument);
    SimConfig cfg;
    cfg.sign = 0.0;
    EXPECT_THROW((void)Simulator(cfg),std::invalid_argument);
    cfg.sign = -1.0;
    cfg.T_BL.R_BL(1,1) = -1.0;
    EXPECT_THROW((void)Simulator(cfg),std::invalid_argument);
}

TEST(Contract, OutOfSupportRayPropagatesException) {
    const std::vector<Eigen::Isometry3d> controls(4, Eigen::Isometry3d::Identity());
    CubicBSplineSE3 spline(0.0,0.1,controls);
    const auto table = SolidStateGrid(0.1,12,8,0.9,0.3);
    EXPECT_THROW(Simulator().simulate(Scene(),spline,table,0.05,0,
                 std::min(2,Simulator::maxThreads())), std::out_of_range);
}
} // namespace
} // namespace fmcwsim
