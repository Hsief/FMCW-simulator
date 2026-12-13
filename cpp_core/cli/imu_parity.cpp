// Emits physical scan windows and measured IMU rows for scripts/imu_parity.ts.
// The independent TypeScript evaluator receives no poses or derivatives.
#include "fmcwsim/measurement.hpp"
#include "fmcwsim/simulator.hpp"

#include <iomanip>
#include <iostream>
#include <limits>
#include <locale>

using namespace fmcwsim;

int main() try {
    const auto body = AnalyticTrajectorySE3::sinusoidal();
    const Scene scene;
    struct Case { unsigned scan_hz, imu_hz; double epoch, sync, stamp_offset; };
    constexpr Case cases[] = {
        {5, 200, 0, 0, 0}, {10, 200, 0, 0, 0}, {20, 200, 0, 0, 0},
        {7, 137, -0.001, -0.012, 0.005}, {37, 211, 0.0007, 0.004, -0.002}
    };
    std::cout.imbue(std::locale::classic());
    std::cout << std::setprecision(std::numeric_limits<double>::max_digits10)
              << "scan_hz,imu_hz,epoch,sync,stamp_offset,frame,t,ax,ay,az,gx,gy,gz\n";
    for (const auto& spec : cases) {
        SimConfig cfg;
        cfg.imu_hz = spec.imu_hz;
        cfg.imu_epoch = spec.epoch;
        cfg.dt_sync = spec.sync;
        // Optical extrinsics must not move the IMU origin.
        cfg.T_BL.p_BL = {0.55, -0.4, 1.7};
        cfg.T_BL.R_BL = Eigen::AngleAxisd(0.2,Vec3::UnitY()).toRotationMatrix();
        const Simulator sim(cfg);
        MeasurementConfig noise;
        noise.imu_time_offset = spec.stamp_offset;
        MeasurementModel model(noise);
        const ScanTable scan(1.0 / spec.scan_hz, {{Vec3::UnitX(), 0.0, 0}});
        for (unsigned frame = 0; frame < 2 * spec.scan_hz; ++frame) {
            const auto ideal = sim.simulate(scene, body, scan, frame * scan.period(), frame, 1);
            const auto measured = model.observe(ideal, frame);
            for (const auto& row : measured.imu) {
                const auto& f = row.specific_force_B;
                const auto& w = row.angular_rate_B;
                std::cout << spec.scan_hz << ',' << spec.imu_hz << ',' << spec.epoch << ','
                          << spec.sync << ',' << spec.stamp_offset << ',' << frame << ','
                          << row.t << ',' << f.x() << ',' << f.y() << ',' << f.z() << ','
                          << w.x() << ',' << w.y() << ',' << w.z() << '\n';
            }
        }
    }
    return std::cout ? 0 : 1;
} catch (const std::exception& e) {
    std::cerr << "IMU parity fixture failed: " << e.what() << '\n';
    return 1;
}
