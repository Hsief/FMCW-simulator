#include "fmcwsim/optics.hpp"
#include "fmcwsim/simulator.hpp"
#include <iomanip>
#include <iostream>
#include <string>

using namespace fmcwsim;

namespace {
double number(const char* text) {
    std::size_t n = 0;
    const double x = std::stod(text, &n);
    if (n != std::string(text).size() || !std::isfinite(x))
        throw std::invalid_argument("expected a finite decimal parameter");
    return x;
}
}  // namespace

int main(int argc, char** argv) try {
    OpticalConfig cfg;
    for (int i=1; i<argc; ++i) {
        const std::string key = argv[i];
        if (key == "--speckle") cfg.speckle = true;
        else if (key == "--extinction" && i+1 < argc) cfg.extinction_per_m = number(argv[++i]);
        else if (key == "--threshold" && i+1 < argc) cfg.threshold_w = number(argv[++i]);
        else if (key == "--curvature-up" && i+1 < argc) cfg.curvature_up = number(argv[++i]);
        else if (key == "--divergence" && i+1 < argc) cfg.divergence_rad = number(argv[++i]);
        else throw std::invalid_argument("usage: fmcw_optics [--speckle] [--extinction m^-1] "
                                         "[--threshold W] [--curvature-up E] [--divergence rad]");
    }
    const OpticalModel optics(cfg);
    const auto beam = optics.footprint({Vec3::UnitX(), 0., 0}, .1);
    // A near panel partially covers the far wall. Every sub-ray is opaque.
    TriangleMesh mesh;
    mesh.addQuad({10,.001,-1}, {10,.001,1}, {10,1,1}, {10,1,-1}, 1);
    mesh.addQuad({25,-5,-5}, {25,-5,5}, {25,5,5}, {25,5,-5}, 2);
    Scene scene;
    scene.mesh = SAHBVH(mesh);
    const auto body = AnalyticTrajectorySE3::constantVelocity(Vec3::Zero(), {3,0,0});
    const SimConfig simulation;
    const auto ideal = Simulator(simulation).simulate(scene, body, beam.table, 0., 0, 1);
    const auto material = [](const Point4DGT& h) {
        // Both panels face the sensor. Identity T_WL and normal -X here.
        return DiffuseSurface{h.object_id == 1 ? .35 : .65, h.x / h.range};
    };
    const auto result = optics.detect(beam, ideal, simulation.sign, material, 0, 0);
    std::cerr << "experimental_uncalibrated subrays=" << beam.weights.size()
              << " missed=" << result.missed << " invalid_band=" << result.invalid_band
              << " below_threshold=" << result.below_threshold << " returns=" << result.returns.size() << '\n';
    std::cout << "up_hz,down_hz,range_m,doppler_mps,power_w,contributors\n" << std::setprecision(16);
    for (const auto& r : result.returns)
        std::cout << r.beat.up_hz << ',' << r.beat.down_hz << ',' << r.estimate.range_m << ','
                  << r.estimate.doppler_mps << ',' << r.power_w << ',' << r.contributors << '\n';
    return 0;
} catch (const std::exception& e) {
    std::cerr << e.what() << '\n';
    return 1;
}
