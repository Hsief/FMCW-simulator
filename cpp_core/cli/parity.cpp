// Narrow, deterministic fixture exporter for scripts/parity.ts.
// The web and native engines compute geometry, motion and Doppler independently.
#include "fmcwsim/simulator.hpp"
#include <iomanip>
#include <iostream>
#include <locale>
#include <memory>

namespace {
using namespace fmcwsim;
using Motion = AnalyticTrajectorySE3;
constexpr double period = 0.1;

void emitPoints(const Frame& frame, unsigned first, bool& comma) {
    for (std::size_t i = 0; i < frame.truth.size(); ++i) {
        if (comma) std::cout << ',';
        comma = true;
        const auto& h = frame.truth[i];
        const auto& p = frame.points.at(i);
        std::cout << "{\"id\":" << first + h.ray_id << ",\"ring\":" << h.ring
                  << ",\"object\":" << h.object_id << ",\"dynamic\":" << h.is_dynamic
                  << ",\"time\":" << h.t_emit << ",\"dt\":" << h.dt_scan
                  << ",\"range\":" << h.range << ",\"doppler\":" << h.doppler
                  << ",\"local\":[" << h.x << ',' << h.y << ',' << h.z
                  << "],\"world\":[" << h.hit_x_W << ',' << h.hit_y_W << ',' << h.hit_z_W
                  << "],\"wire\":[" << p.x << ',' << p.y << ',' << p.z << ','
                  << p.range << ',' << p.doppler << ',' << p.dt_scan << "]}";
    }
}

void fixture(bool moving_box, double sign) {
    Scene scene;
    TriangleMesh wall;
    wall.addBox({19.5,-50,0},{20.5,50,30},1);
    scene.mesh = SAHBVH(wall);
    const auto body = Motion::constantTwist({0,0,2},{4,0,0},{0,0,1.2});
    SimConfig cfg;
    cfg.sign = sign;
    cfg.min_range = 0.1;
    cfg.max_range = 100;
    std::vector<Ray> rays;
    if (moving_box) {
        cfg.T_BL.p_BL = {0.7,0.25,0.1};
        cfg.T_BL.R_BL = Eigen::AngleAxisd(0.07, Vec3::UnitZ()).toRotationMatrix();
        TriangleMesh target;
        target.addBox({-0.75,-1.5,-1.5},{0.75,1.5,1.5});
        scene.objects.emplace_back(2, std::make_shared<SAHBVH>(target),
            std::make_shared<Motion>(Motion::constantTwist({9,0,2},{0.5,-0.4,0.3},{0,0,1.3})));
        for (unsigned i = 0; i < 257; ++i) {
            const double az = (i % 17 == 0 ? 180.0 : -24.0 + 48.0*i/256.0)*kPi/180.0;
            const double el = (-3.0 + 2.0*(i%4))*kPi/180.0;
            rays.push_back({{std::cos(el)*std::cos(az),std::cos(el)*std::sin(az),std::sin(el)},
                            period*(i/257.0),i%4});
        }
    } else {
        for (unsigned i = 0; i < 96; ++i)
            rays.push_back({Vec3::UnitX(),period*(i/96.0),0});
    }
    const Simulator sim(cfg);
    const auto frame = sim.simulate(scene,body,ScanTable(period,rays),0,0,1);
    std::cout << "{\"points\":[";
    bool comma = false;
    emitPoints(frame,0,comma);
    if (!moving_box) {
        // The web fixture requests its final ray exactly at T. Native offsets
        // are in [0,T), so evaluate the same physical instant in frame 1.
        const ScanTable boundary(period,{{Vec3::UnitX(),0,0}});
        emitPoints(sim.simulate(scene,body,boundary,period,1,1),96,comma);
    }
    std::cout << "],\"imu\":[";
    comma = false;
    for (const auto& u : frame.imu) {
        if (comma) std::cout << ',';
        comma = true;
        const auto& f = u.specific_force_B;
        const auto& w = u.angular_rate_B;
        std::cout << '[' << u.t << ',' << f.x() << ',' << f.y() << ',' << f.z()
                  << ',' << w.x() << ',' << w.y() << ',' << w.z() << ']';
    }
    std::cout << "]}";
}
}  // namespace

int main() {
    try {
        std::cout.imbue(std::locale::classic());
        std::cout << std::setprecision(std::numeric_limits<double>::max_digits10)
                  << "{\"schema\":\"fmcw-parity-v1\",\"plane\":";
        fixture(false,1);
        std::cout << ",\"moving\":";
        fixture(true,1);
        std::cout << ",\"reversed\":";
        fixture(true,-1);
        std::cout << "}\n";
        return std::cout ? 0 : 1;
    } catch (const std::exception& e) {
        std::cerr << "Parity fixture failed: " << e.what() << '\n';
        return 1;
    }
}
