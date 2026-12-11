#pragma once
#include "trajectory.hpp"

namespace fmcwsim {
class ImuSimulator {
public:
    static ImuSample sample(const ITrajectorySE3& body, double t);
    // Include the lower endpoint and exclude the upper endpoint. The grid
    // remains phase-locked to epoch, even for a nonintegral scan/IMU ratio.
    static std::vector<ImuSample> batch(const ITrajectorySE3& body, double begin,
                                        double end, double hz, double epoch = 0.0);
};
}  // namespace fmcwsim
