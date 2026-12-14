#include "fmcwsim/simulator.hpp"
#include <gtest/gtest.h>
#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstring>
#include <iomanip>
#include <iostream>
#ifdef _OPENMP
#include <omp.h>
#endif

namespace fmcwsim {
namespace {
using Motion = AnalyticTrajectorySE3;

Mat3 rot(double theta, Vec3 axis) {
    return Eigen::AngleAxisd(theta, axis.normalized()).toRotationMatrix();
}

Scene wall(double x) {
    TriangleMesh mesh;
    mesh.addQuad({x,-80,-80},{x,80,-80},{x,80,80},{x,-80,80},11);
    Scene s;
    s.mesh = SAHBVH(mesh);
    return s;
}

void metric(const char* name, double value) {
    std::cout << std::scientific << std::setprecision(12) << name << "=" << value << "\n";
}

TEST(P1, StaticPlaneAndSphereRange) {
    auto s = wall(27.25);
    const Vec3 center(12.0,1.4,0.7);
    constexpr double radius = 2.5;
    s.spheres.push_back({center,radius,12});
    const auto fixed = Motion::constantVelocity(Vec3::Zero(),Vec3::Zero());
    const auto table = SolidStateGrid(0.1,101,39,1.02,0.55);
    const auto f = Simulator().simulate(s,fixed,table,0,0,1);
    ASSERT_EQ(f.truth.size(),table.rays().size());
    ASSERT_EQ(f.points.size(),f.truth.size());
    std::size_t spheres = 0, planes = 0;
    double gt = 0, wire = 0;
    for (std::size_t i=0; i<f.truth.size(); ++i) {
        const auto& u = table.rays()[i].u_L;
        // Independent quadratic discriminant vs the implementation's closest-point test.
        const double b = center.dot(u);
        const double disc = b*b - (center.squaredNorm()-radius*radius);
        const double r = disc >= 0 ? b-std::sqrt(disc) : 27.25/u.x();
        if (disc >= 0) ++spheres; else ++planes;
        ASSERT_EQ(f.truth[i].object_id,disc >= 0 ? 12u : 11u);
        ASSERT_EQ(f.truth[i].is_dynamic,0u);
        ASSERT_EQ(f.truth[i].ray_id,i);
        ASSERT_EQ(f.points[i].ring,table.rays()[i].ring);
        ASSERT_EQ(f.truth[i].doppler,0.0);
        ASSERT_TRUE(std::isfinite(f.truth[i].range) && f.truth[i].point_L().allFinite());
        const auto& p = f.points[i];
        ASSERT_TRUE(std::isfinite(p.range) && Vec3(p.x,p.y,p.z).allFinite());
        gt = std::max({gt,std::abs(f.truth[i].range-r),(f.truth[i].point_L()-r*u).norm()});
        wire = std::max({wire,std::abs(double(p.range)-r),(Vec3(p.x,p.y,p.z)-r*u).norm()});
    }
    ASSERT_GT(spheres,100u);
    ASSERT_GT(planes,100u);
    metric("range_max_fp64_m",gt);
    metric("range_max_fp32_m",wire);
    EXPECT_LT(gt,1e-10);
    EXPECT_LT(wire,1e-5);
}

TEST(P1, PureTranslationStaticDoppler) {
    const Vec3 velocity(4.1,-1.8,0.4);
    const Mat3 R = rot(0.19,{1,2,3});
    const auto motion = Motion::constantVelocity({0,1,0},velocity,R);
    const auto rays = SolidStateGrid(0.1,37,15,1.2,0.49);
    SimConfig c;
    c.T_BL.R_BL = rot(-0.31,{0.2,0.5,1});
    c.T_BL.p_BL = {1.2,0.15,0.05};
    ASSERT_EQ(c.sign,1.0);
    const Vec3 v_L = c.T_BL.R_BL.transpose()*(R.transpose()*velocity);
    double worst = 0;
    for (double sign : {1.0,-1.0}) {
        c.sign = sign;
        const auto f = Simulator(c).simulate(wall(16),motion,rays,0.21,9,1);
        ASSERT_EQ(f.truth.size(),rays.rays().size());
        for (const auto& hit : f.truth) {
            const double expected = -sign*v_L.dot(rays.rays()[hit.ray_id].u_L);
            worst = std::max(worst,std::abs(hit.doppler-expected));
            ASSERT_LT(sign*hit.doppler,0);
        }
    }
    metric("translation_max_mps",worst);
    EXPECT_LT(worst,1e-10);
}

TEST(P1, PureRotationLeverArmDoppler) {
    const Vec3 w(0.25,-0.4,1.5);
    const auto motion = Motion::pureRotation({1,2,0},w,rot(0.23,{1,0,0}));
    const auto rays = NonRepetitiveRisley(0.12,811,0.1);
    SimConfig c;
    c.T_BL.p_BL = {0.71,0.37,0.16};
    c.T_BL.R_BL = rot(-0.39,{1,2,3});
    const auto f = Simulator(c).simulate(wall(18),motion,rays,0.1,2,1);
    ASSERT_EQ(f.truth.size(),rays.rays().size());
    const Vec3 lever_velocity_L = c.T_BL.R_BL.transpose()*w.cross(c.T_BL.p_BL);
    double worst = 0, peak = 0;
    for (const auto& hit : f.truth) {
        ASSERT_TRUE(std::isfinite(hit.doppler));
        const double expected = -lever_velocity_L.dot(rays.rays()[hit.ray_id].u_L);
        worst = std::max(worst,std::abs(hit.doppler-expected));
        peak = std::max(peak,std::abs(expected));
    }
    ASSERT_GT(peak,0.1);
    metric("lever_arm_max_mps",worst);
    EXPECT_LT(worst,1e-10);
    c.T_BL.p_BL.setZero();
    const auto centered = Simulator(c).simulate(wall(18),motion,rays,0.1,2,1);
    ASSERT_EQ(centered.truth.size(),f.truth.size());
    for (const auto& h : centered.truth) EXPECT_LT(std::abs(h.doppler),1e-10);
}

TEST(P1, DynamicRotatingRigidTarget) {
    const Vec3 p0(9,-0.8,0.3), v(1.2,0.6,-0.22), w(0,0,1.85);
    const Vec3 extent(1.5,2.0,1.25);
    const Mat3 R0 = rot(0.38,{1,0,0});
    TriangleMesh local;
    local.addBox(-extent,extent);
    auto s = wall(32);
    s.objects.emplace_back(71,std::make_shared<SAHBVH>(local),
        std::make_shared<Motion>(Motion::constantTwist(p0,v,w,R0)));
    SimConfig c;
    c.dt_sync = 0.017;
    const auto table = SolidStateGrid(0.16,85,47,0.88,0.62);
    const double t0 = 0.24;
    const auto body = Motion::constantVelocity(Vec3::Zero(),Vec3::Zero());
    const auto f = Simulator(c).simulate(s,body,table,t0,3,1);
    ASSERT_EQ(f.truth.size(),table.rays().size());
    std::size_t dynamic_count = 0;
    double max_r = 0, max_v = 0, max_radial = 0, rotation_effect = 0;
    for (std::size_t i=0; i<f.truth.size(); ++i) {
        const auto& h = f.truth[i];
        const auto& ray = table.rays()[i];
        const double t = t0+ray.dt_scan+c.dt_sync;
        const Vec3 center = p0 + t*v;
        const Vec3 d = ray.u_L;
        const Mat3 R = R0*rot(w.z()*t,Vec3::UnitZ());
        // Intersect six supporting half-spaces in W, independent of the local triangle BVH.
        double enter = 0.0, leave = c.max_range;
        for (int j=0; j<3; ++j) {
            const double slope = R.col(j).dot(d), offset = R.col(j).dot(center);
            if (std::abs(slope) < 1e-15) {
                if (std::abs(offset) > extent[j]) leave = -1;
                continue;
            }
            const double r1 = (offset-extent[j])/slope, r2 = (offset+extent[j])/slope;
            enter = std::max(enter,std::min(r1,r2));
            leave = std::min(leave,std::max(r1,r2));
        }
        const bool moving = enter <= leave;
        ASSERT_EQ(h.is_dynamic,moving ? 1u : 0u);
        ASSERT_EQ(h.object_id,moving ? 71u : 11u);
        EXPECT_DOUBLE_EQ(h.t_emit,t);
        const double r = moving ? enter : 32/d.x();
        Vec3 target = Vec3::Zero();
        if (moving) {
            ++dynamic_count;
            target = v+(R0*w).cross(r*d-center);
            rotation_effect = std::max(rotation_effect,std::abs((target-v).dot(d)));
        }
        ASSERT_TRUE(std::isfinite(h.range) && std::isfinite(h.doppler) && h.targetVelocity_W().allFinite());
        max_r = std::max(max_r,std::abs(h.range-r));
        max_v = std::max(max_v,(h.targetVelocity_W()-target).norm());
        max_radial = std::max(max_radial,std::abs(h.doppler-target.dot(d)));
    }
    ASSERT_GT(dynamic_count,100u);
    ASSERT_LT(dynamic_count,f.truth.size());
    ASSERT_GT(rotation_effect,0.1);
    metric("box_range_max_m",max_r);
    metric("box_velocity_max_mps",max_v);
    metric("box_doppler_max_mps",max_radial);
    EXPECT_LT(max_r,1e-10);
    EXPECT_LT(max_v,1e-10);
    EXPECT_LT(max_radial,1e-10);
}

TEST(P1, ContinuousTimeRollingShutterConsistency) {
    SimConfig c;
    c.dt_sync = -0.00375;
    c.T_BL.p_BL = {0.4,-0.25,0.1};
    c.T_BL.R_BL = rot(0.1,{0,1,0});
    const Vec3 v(4.2,0.1,-0.2);
    const auto body = Motion::constantTwist(Vec3::Zero(),v,{0,0,0.83});
    const auto table = SolidStateGrid(0.1,100,13,0.74,0.26);
    const double t0 = 0.37;
    const auto f = Simulator(c).simulate(wall(19.5),body,table,t0,5,1);
    ASSERT_EQ(f.truth.size(),table.rays().size());
    double max_corrected = 0, max_naive = 0;
    for (const auto& h : f.truth) {
        ASSERT_TRUE(h.point_L().allFinite() && h.hit_W().allFinite());
        const Vec3 b = c.T_BL.R_BL*h.point_L()+c.T_BL.p_BL;
        auto x = [&](double t){ return v.x()*t + std::cos(0.83*t)*b.x() - std::sin(0.83*t)*b.y(); };
        const double t = t0+table.rays()[h.ray_id].dt_scan+c.dt_sync;
        ASSERT_DOUBLE_EQ(h.t_emit,t);
        max_corrected = std::max(max_corrected,std::abs(x(t)-19.5));
        max_naive = std::max(max_naive,std::abs(x(t0)-19.5));
    }
    metric("rolling_corrected_max_m",max_corrected);
    metric("rolling_frame_start_max_m",max_naive);
    EXPECT_LT(max_corrected,1e-10);
    EXPECT_GT(max_naive,0.1);
}

// Classical RK4 on the coupled strapdown ODE. Integrate all nine rotation
// entries as state variables. No true pose/velocity updates after t=0.
struct Strapdown {
    Mat3 R;
    Vec3 p, v;
    Strapdown plus(double h, const Strapdown& k) const {
        return {R+h*k.R,p+h*k.p,v+h*k.v};
    }
};
Strapdown derivative(const Strapdown& x, const ImuSample& u) {
    const Vec3& w = u.angular_rate_B;
    Mat3 W;
    W << 0,-w.z(),w.y(), w.z(),0,-w.x(), -w.y(),w.x(),0;
    return {x.R*W,x.v,x.R*u.specific_force_B+Vec3(0,0,-9.80665)};
}

TEST(P1, AnalyticalIMURK4Convergence) {
    const auto motion = Motion::sinusoidal();
    const auto start = motion.evaluate(0), end = motion.evaluate(5.0);
    constexpr std::array<double,3> steps{0.01,0.005,0.0025};
    double errors[3]{};
    for (int j=0; j<3; ++j) {
        const double h = steps[j];
        Strapdown x{start.R_WB,start.p_WB,start.v_WB_W};
        const int n = static_cast<int>(std::llround(5.0/h));
        for (int i=0; i<n; ++i) {
            const double t = i*h;
            const auto mid = ImuSimulator::sample(motion,t+h/2);
            const auto k1 = derivative(x,ImuSimulator::sample(motion,t));
            const auto k2 = derivative(x.plus(h/2,k1),mid);
            const auto k3 = derivative(x.plus(h/2,k2),mid);
            const auto k4 = derivative(x.plus(h,k3),ImuSimulator::sample(motion,(i+1)*h));
            x = x.plus(h/6,k1).plus(h/3,k2).plus(h/3,k3).plus(h/6,k4);
        }
        errors[j] = (x.p-end.p_WB).norm();
        std::cout << std::scientific << std::setprecision(12) << "RK4 h=" << h
                  << " position_m=" << errors[j] << " velocity_mps=" << (x.v-end.v_WB_W).norm()
                  << " rotation_frobenius=" << (x.R-end.R_WB).norm() << "\n";
        ASSERT_GT(errors[j],0.0);
        if (j) {
            const double order = std::log2(errors[j-1]/errors[j]);
            metric("observed_order",order);
            EXPECT_GE(order,3.8);
        }
    }
    EXPECT_LT(errors[2],1e-5);
}

// Observe the team that really evaluated the rays, including constrained
// runtimes where a requested thread count can silently be reduced.
class TeamProbe final : public ITrajectorySE3 {
public:
    StateSE3 evaluate(double t) const override {
#ifdef _OPENMP
        if (omp_in_parallel()) {
            team.store(omp_get_num_threads(),std::memory_order_relaxed);
            workers.fetch_or(1u << (omp_get_thread_num()%32),std::memory_order_relaxed);
        }
#endif
        return body.evaluate(t);
    }
    const Motion body = Motion::sinusoidal();
    mutable std::atomic<int> team{1};
    mutable std::atomic<unsigned> workers{0};
};

TEST(P1, SamePlatformThreadDeterminism) {
#ifndef _OPENMP
    FAIL() << "P1 thread verification requires an OpenMP build";
#else
    omp_set_dynamic(0);
    const int n = std::max(2,std::min(8,Simulator::maxThreads()));
    SimConfig cfg;
    cfg.global_seed = 0x1234567812345678ULL;
    cfg.test_prng_hook = true;
    auto s = wall(18.0);
    s.spheres.push_back({{7,1,0},1.5,28});
    const auto table = RotatingMultiBeam(0.1,2000,{-0.11,0.03,0.21,0.32});
    const TeamProbe motion;
    const auto a = Simulator(cfg).simulate(s,motion,table,0.21,117,1);
    ASSERT_EQ(motion.team.load(),1);
    const auto b = Simulator(cfg).simulate(s,motion,table,0.21,117,n);
    ASSERT_EQ(motion.team.load(),n);
    ASSERT_EQ(motion.workers.load(),(1u<<n)-1);
    ASSERT_GT(a.points.size(),1000u);
    ASSERT_LT(a.points.size(),table.rays().size());
    ASSERT_EQ(a.points.size(),a.truth.size());
    ASSERT_EQ(a.points.size(),b.points.size());
    ASSERT_EQ(a.truth.size(),b.truth.size());
    const auto measured = a.points.size()*sizeof(Point4D), exact = a.truth.size()*sizeof(Point4DGT);
    EXPECT_EQ(std::memcmp(a.points.data(),b.points.data(),measured),0);
    EXPECT_EQ(std::memcmp(a.truth.data(),b.truth.data(),exact),0);
    cfg.test_prng_hook = false;
    const auto ideal = Simulator(cfg).simulate(s,motion,table,0.21,117,1);
    ASSERT_EQ(a.truth.size(),ideal.truth.size());
    ASSERT_EQ(a.points.size(),ideal.points.size());
    EXPECT_NE(std::memcmp(a.points.data(),ideal.points.data(),measured),0);
    EXPECT_EQ(std::memcmp(a.truth.data(),ideal.truth.data(),exact),0);
    std::cout << "team=1/" << n << " hits=" << a.points.size() << " point_bytes=" << measured
              << " truth_bytes=" << exact << "\n";
#endif
}

}  // namespace
}  // namespace fmcwsim
