#include "fmcwsim/optics.hpp"
#include "fmcwsim/simulator.hpp"
#include <gtest/gtest.h>
#include <numeric>

using namespace fmcwsim;
namespace {
Point4DGT echo(double range, double radial) {
    Point4DGT p{};
    p.x = p.range = range;
    p.doppler = radial;
    return p;
}

DiffuseSurface white(const Point4DGT&) { return {1., 1.}; }

Frame panels(const BeamFootprint& beam, double far, double speed = 0.) {
    TriangleMesh mesh;
    mesh.addQuad({10,.001,-1}, {10,.001,1}, {10,1,1}, {10,1,-1}, 1);
    if (far > 0.) mesh.addQuad({far,-1,-1}, {far,-1,1}, {far,1,1}, {far,1,-1}, 2);
    Scene scene;
    scene.mesh = SAHBVH(mesh);
    const auto body = AnalyticTrajectorySE3::constantVelocity(Vec3::Zero(), {speed,0,0});
    return Simulator().simulate(scene,body,beam.table,0.,0,1);
}

TEST(Optics, SignedComplexIFPreservesBothVelocityConventions) {
    const OpticalModel model;
    // Known delay 100 ns and optical shift +10 MHz at 1550 nm.
    for (double sign : {1., -1.}) {
        const auto p = echo(14.9896229, sign * 7.75);
        const auto f = model.dechirp(p, sign);
        EXPECT_NEAR(f.up_hz, 14e6, 1e-7);
        EXPECT_NEAR(f.down_hz, 6e6, 1e-7);
        const auto estimate = model.invert(f, sign);
        ASSERT_TRUE(estimate);
        EXPECT_NEAR(estimate->range_m, p.range, 1e-12);
        EXPECT_NEAR(estimate->doppler_mps, p.doppler, 1e-12);
        const auto approaching = model.dechirp(echo(p.range, -sign * 7.75),sign);
        EXPECT_NEAR(approaching.up_hz, -6e6, 1e-7);
        EXPECT_NEAR(approaching.down_hz, -14e6, 1e-7);
    }
}

TEST(Optics, RejectsAliasedWindowTurnaroundAndInvalidInputs) {
    OpticalConfig c;
    c.iq_rate_hz = 10e6;
    c.curvature_up = .5;
    const OpticalModel m(c);
    // Midpoint is in band. The end of the curved ramp is outside.
    const auto beat = m.dechirp(echo(14.9896229, 0.), 1.);
    EXPECT_LT(std::abs(beat.up_hz), 5e6);
    EXPECT_TRUE(beat.aliased);
    EXPECT_FALSE(m.invert(beat, 1.));
    EXPECT_FALSE(m.invert({5e6,-1e6,false,false}, 1.));
    const auto late = m.dechirp(echo(800.,0.),1.);
    EXPECT_TRUE(late.overlaps_turnaround);
    EXPECT_FALSE(m.invert(late, 1.));
    EXPECT_THROW(m.dechirp(echo(5.,0.), 0.), std::invalid_argument);
    EXPECT_THROW(m.dechirp(echo(0.,0.), 1.), std::invalid_argument);
    c.efficiency = std::numeric_limits<double>::quiet_NaN();
    EXPECT_THROW((void)OpticalModel(c), std::invalid_argument);
}

TEST(Optics, CurvatureBiasMatchesIntegratedRamp) {
    OpticalConfig c;
    c.curvature_up = .05;
    c.curvature_down = -.02;
    const OpticalModel model(c);
    const auto p = echo(14.9896229,0.);
    const auto beat = model.dechirp(p,1.);
    // Integral of the affine residual over normalized time [0.1,1],
    // given delay fraction 0.002. A linear decoder leaves both biases.
    const auto e = model.invert(beat,1.);
    ASSERT_TRUE(e);
    EXPECT_NEAR(e->range_m, p.range*(1.+.5*.098*(.05-.02)), 1e-12);
    EXPECT_NEAR(e->doppler_mps, .25 * 1550e-9 * 4e6 * .098 * (.05+.02), 1e-12);
}

TEST(Optics, FootprintUsesOpaqueFirstHitsAndMergesUnresolvedEdges) {
    const OpticalModel m;
    const auto beam = m.footprint({Vec3::UnitX(),.0,2},.1);
    ASSERT_EQ(beam.weights.size(),33u);
    EXPECT_NEAR(std::accumulate(beam.weights.begin(),beam.weights.end(),0.), 1., 1e-14);
    const auto frame = panels(beam,25.,3.);
    ASSERT_EQ(frame.truth.size(), beam.weights.size());
    for (const auto& p : frame.truth) {
        EXPECT_EQ(p.object_id, p.hit_y_W > .001 ? 1u : 2u);
        EXPECT_EQ(p.ring, 2u);
    }
    const auto resolved = m.detect(beam,frame,1.,white,0,0);
    ASSERT_EQ(resolved.returns.size(),2u);
    EXPECT_EQ(resolved.returns[0].contributors + resolved.returns[1].contributors, beam.weights.size());
    EXPECT_NEAR(resolved.returns[0].estimate.range_m,10.,.000021);
    EXPECT_NEAR(resolved.returns[1].estimate.range_m,25.,.000051);
    for (const auto& r : resolved.returns) EXPECT_NEAR(r.estimate.doppler_mps,-3.,7e-6);
    const auto blended = m.detect(beam,panels(beam,10.01),1.,white,0,0);
    ASSERT_EQ(blended.returns.size(),1u);
    EXPECT_GT(blended.returns.front().estimate.range_m,10.);
    EXPECT_LT(blended.returns.front().estimate.range_m,10.01);
    const auto partial = m.detect(beam,panels(beam,0.),1.,white,0,0);
    ASSERT_EQ(partial.returns.size(),1u);
    EXPECT_EQ(partial.missed, resolved.returns[1].contributors);
    EXPECT_DOUBLE_EQ(partial.returns[0].power_w, resolved.returns[0].power_w);
}

TEST(Optics, DiffusePowerAttenuatesAndMissingEnergyIsNotRedistributed) {
    OpticalConfig c;
    c.divergence_rad = 0.;
    c.extinction_per_m = .05;
    const OpticalModel m(c);
    const auto beam = m.footprint({Vec3::UnitX(),0.,0},.1);
    const auto surface = [](const Point4DGT&) { return DiffuseSurface{.4,.5}; };
    const auto frame = panels(beam,20.);
    const auto returns = m.detect(beam,frame,1.,surface,0,0);
    ASSERT_EQ(returns.returns.size(),1u);
    EXPECT_NEAR(returns.returns[0].power_w,.01*.5*.4*.5*.0005*.0005*std::exp(-2.), 1e-23);
    c.threshold_w = 1e-10;
    const auto gated = OpticalModel(c).detect(beam,frame,1.,surface,0,0);
    EXPECT_EQ(gated.below_threshold,1u);
    EXPECT_TRUE(gated.returns.empty());
    auto wrong = beam;
    wrong.weights[0] = .9;
    EXPECT_THROW(m.detect(wrong,frame,1.,white,0,0),std::invalid_argument);
    auto invalid = frame;
    invalid.truth[0].ray_id = 8;
    EXPECT_THROW(m.detect(beam,invalid,1.,white,0,0),std::invalid_argument);
}

TEST(Optics, SpeckleRepeatabilityMeanAndContrast) {
    OpticalConfig c;
    c.divergence_rad = 0.;
    const OpticalModel clear(c);
    const auto beam = clear.footprint({Vec3::UnitX(),0.,0},.1);
    const auto frame = panels(beam,20.);
    const double reference = clear.detect(beam,frame,1.,white,0,0).returns.at(0).power_w;
    c.speckle = true;
    const OpticalModel model(c);
    const auto draw = [&](unsigned i) {
        return model.detect(beam,frame,1.,white,i,17).returns.at(0).power_w / reference;
    };
    EXPECT_DOUBLE_EQ(draw(9),draw(9));
    EXPECT_NE(draw(9),draw(10));
    constexpr unsigned n = 50000;
    double sum = 0., sum2 = 0.;
    for (unsigned i=0; i<n; ++i) {
        const double x = draw(i);
        sum += x;
        sum2 += x*x;
    }
    const double mean = sum/n;
    EXPECT_NEAR(mean,1.,.02);
    EXPECT_NEAR(std::sqrt(sum2/n-mean*mean)/mean,1.,.03);
}
}  // namespace
