#pragma once
#include "scan_pattern.hpp"
#include <functional>
#include <optional>

namespace fmcwsim {

// Experimental optical forward model. L0 geometry and truth remain immutable.
struct OpticalConfig {
    double wavelength_m = 1550e-9;
    double bandwidth_hz = 2e9;
    double ramp_s = 50e-6;                // Duration of ONE half of the triangle
    double iq_rate_hz = 250e6;
    double blanking_fraction = 0.1;       // Discard the start of either ramp
    double curvature_up = 0;              // Signed fractional slope distortion
    double curvature_down = 0;
    double divergence_rad = .001;         // Gaussian 1/e^2 intensity half-angle
    unsigned rings = 4, sectors = 8;
    double transmitted_w = .01;
    double receiver_diameter_m = .02;
    double efficiency = .5;
    double extinction_per_m = 0;
    double threshold_w = 0;                // After unresolved components are merged
    bool speckle = false;
    std::uint64_t seed = 42;
};

struct BeatPair {
    double up_hz, down_hz;                 // Signed complex LO * conj(received)
    bool aliased;                          // Includes either end of the usable window
    bool overlaps_turnaround;
};

struct OpticalEstimate {
    double range_m, doppler_mps;           // Velocity sign selected by caller
};

struct BeamFootprint {
    ScanTable table;
    std::vector<double> weights;           // Indexed by P1 ray_id, including misses
};

struct DiffuseSurface {
    double reflectance;                    // Hemispherical fraction at the wavelength
    double incidence_cosine;               // Front-facing cosine in [0,1]
};

struct OpticalReturn {
    BeatPair beat;
    OpticalEstimate estimate;
    double power_w;
    std::size_t contributors;
};

struct BeamResult {
    std::vector<OpticalReturn> returns;     // Nearest first
    std::size_t missed = 0;
    std::size_t invalid_band = 0;          // Aliased or outside the same-ramp window
    std::size_t below_threshold = 0;        // Count of rejected merged groups
};

class OpticalModel {
public:
    explicit OpticalModel(OpticalConfig config = {});
    static constexpr double c_mps = 299792458.;
    // Both directions require the actual SimConfig::sign. No absolute IF folding.
    BeatPair dechirp(const Point4DGT& hit, double sign) const;
    std::optional<OpticalEstimate> invert(const BeatPair& pair, double sign) const;
    double binHz() const;
    BeamFootprint footprint(const Ray& center, double period_s) const;
    // Accept a single beam from Simulator::simulate(..., footprint.table, ...).
    // Surface parameters must be supplied independently of visual RGB colours.
    BeamResult detect(const BeamFootprint& footprint, const Frame& frame, double sign,
                      const std::function<DiffuseSurface(const Point4DGT&)>& surface,
                      std::uint64_t frame_id, std::uint32_t beam_id) const;

private:
    OpticalConfig cfg_;
};

}  // namespace fmcwsim
