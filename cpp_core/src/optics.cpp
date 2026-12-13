#include "fmcwsim/optics.hpp"
#include "fmcwsim/prng.hpp"
#include <algorithm>
#include <utility>

namespace fmcwsim {
namespace {
bool unit(double x) { return 0. <= x && x <= 1.; }
bool positive(double x) { return std::isfinite(x) && x > 0.; }
void requireSign(double sign) {
    if (sign != 1. && sign != -1.) throw std::invalid_argument("expected SimConfig.sign = +/-1");
}

// Keep both IF spans strictly below one Fourier bin, including after a merge.
struct Group {
    double up_min, up_max, down_min, down_max, up, down, power;
    std::size_t count;
    bool add(BeatPair f, double p, double bin) {
        const double ulo = std::min(up_min, f.up_hz), uhi = std::max(up_max, f.up_hz);
        const double dlo = std::min(down_min, f.down_hz), dhi = std::max(down_max, f.down_hz);
        if (uhi-ulo >= bin || dhi-dlo >= bin) return false;
        up_min = ulo; up_max = uhi;
        down_min = dlo; down_max = dhi;
        power += p;
        up += (p / power) * (f.up_hz - up);
        down += (p / power) * (f.down_hz - down);
        ++count;
        return true;
    }
};
}  // namespace

OpticalModel::OpticalModel(OpticalConfig config) : cfg_(config) {
    const auto& c = cfg_;
    if (!positive(c.wavelength_m) || !positive(c.bandwidth_hz) || !positive(c.ramp_s) ||
        !positive(c.iq_rate_hz) || !(c.blanking_fraction > 0. && c.blanking_fraction < 1.) ||
        !(std::abs(c.curvature_up) < 1. && std::abs(c.curvature_down) < 1.) ||
        !(0. <= c.divergence_rad && c.divergence_rad <= .05) ||
        c.rings < 1 || c.rings > 32 || c.sectors < 4 || c.sectors > 256 ||
        !positive(c.transmitted_w) || !positive(c.receiver_diameter_m) || !unit(c.efficiency) ||
        !(c.extinction_per_m >= 0.) || !std::isfinite(c.extinction_per_m) ||
        !(c.threshold_w >= 0.) || !std::isfinite(c.threshold_w) ||
        !positive(c.bandwidth_hz / c.ramp_s) || !positive(binHz()) ||
        c.iq_rate_hz / binHz() < 2.) {
        throw std::invalid_argument("invalid optical model or observation window");
    }
}

double OpticalModel::binHz() const {
    return 1. / (cfg_.ramp_s * (1. - cfg_.blanking_fraction));
}

BeatPair OpticalModel::dechirp(const Point4DGT& hit, double sign) const {
    requireSign(sign);
    if (!positive(hit.range) || !std::isfinite(hit.doppler))
        throw std::invalid_argument("invalid optical input hit");
    const double tau = (2. / c_mps) * hit.range;
    const double delay = tau / cfg_.ramp_s;
    const double fr = cfg_.bandwidth_hz * delay;
    const double fd = 2. * (sign * hit.doppler) / cfg_.wavelength_m;
    const double blank = cfg_.blanking_fraction;
    if (!std::isfinite(fd) || !std::isfinite(fr)) throw std::overflow_error("nonfinite optical frequency");
    // The delayed field is on the other ramp for part of this window.
    // Do not invent a same-ramp IF for those samples.
    if (delay > blank) return {0., 0., false, true};
    // With x=t/T and optical frequency offset +/-B[x + e(x^2-x)],
    // the difference from its delayed replica is affine over [blank,1].
    const auto beat = [&](double x, double slope, double e) {
        return slope * (1. + e * (2.*x - 1. - delay)) + fd;
    };
    const auto aliases = [&](double slope, double e) {
        return std::max(std::abs(beat(blank, slope, e)), std::abs(beat(1., slope, e)))
            >= .5 * cfg_.iq_rate_hz;
    };
    const double midpoint = .5 * (1. + blank);
    return {beat(midpoint, fr, cfg_.curvature_up), beat(midpoint, -fr, cfg_.curvature_down),
            aliases(fr, cfg_.curvature_up) || aliases(-fr, cfg_.curvature_down), false};
}

std::optional<OpticalEstimate> OpticalModel::invert(const BeatPair& pair, double sign) const {
    requireSign(sign);
    if (pair.aliased || pair.overlaps_turnaround ||
        !(std::abs(pair.up_hz) < .5*cfg_.iq_rate_hz && std::abs(pair.down_hz) < .5*cfg_.iq_rate_hz))
        return std::nullopt;
    // Deliberately assume a linear ramp, so slope distortion remains observable.
    const double r = (pair.up_hz - pair.down_hz) * (.25 * c_mps * cfg_.ramp_s / cfg_.bandwidth_hz);
    const double v = (pair.up_hz + pair.down_hz) * (.25 * sign * cfg_.wavelength_m);
    if (!positive(r) || !std::isfinite(v)) return std::nullopt;
    return OpticalEstimate{r, v};
}

BeamFootprint OpticalModel::footprint(const Ray& center, double period) const {
    const auto& u = center.u_L;
    if (!u.allFinite() || std::abs(u.squaredNorm()-1.) > 1e-12)
        throw std::invalid_argument("expected a unit beam direction");
    if (cfg_.divergence_rad == 0.) return {ScanTable(period, {center}), {1.}};
    const Vec3 a = u.unitOrthogonal(), b = u.cross(a);
    std::vector<Ray> rays{center};
    const double step = 2. / cfg_.rings;
    // Integrate Gaussian power over each annulus out to two beam radii.
    const auto enclosed = [](double r) { return -std::expm1(-2.*r*r) / -std::expm1(-8.); };
    std::vector<double> weights{enclosed(.5 * step)};
    for (unsigned i=1; i<=cfg_.rings; ++i) {
        const double r = i * step;
        const double theta = r * cfg_.divergence_rad;
        const double power = enclosed(std::min(2.,r+.5*step)) - enclosed(r-.5*step);
        for (unsigned j=0; j<cfg_.sectors; ++j) {
            const double phi = 2. * kPi * (j + .5 * (i%2)) / cfg_.sectors;
            const Vec3 d = std::cos(theta)*u + std::sin(theta)*(std::cos(phi)*a + std::sin(phi)*b);
            rays.push_back({d.normalized(), center.dt_scan, center.ring});
            weights.push_back(power / cfg_.sectors);
        }
    }
    return {ScanTable(period, std::move(rays)), std::move(weights)};
}

BeamResult OpticalModel::detect(const BeamFootprint& beam, const Frame& frame, double sign,
        const std::function<DiffuseSurface(const Point4DGT&)>& surface,
        std::uint64_t frame_id, std::uint32_t beam_id) const {
    requireSign(sign);
    const auto& rays = beam.table.rays();
    if (!surface || rays.size() != beam.weights.size() || frame.truth.size() > rays.size())
        throw std::invalid_argument("inconsistent optical footprint");
    double sum = 0.;
    for (double p : beam.weights) {
        if (!unit(p)) throw std::invalid_argument("invalid sub-ray power fraction");
        sum += p;
    }
    if (std::abs(sum - 1.) > 1e-11) throw std::invalid_argument("unnormalized footprint");
    BeamResult result;
    result.missed = rays.size() - frame.truth.size();
    std::vector<Group> groups;
    const auto& c = cfg_;
    std::size_t next = 0;
    for (const auto& hit : frame.truth) {
        const std::size_t id = hit.ray_id;
        if (id < next || id >= rays.size() || hit.dt_scan != rays[id].dt_scan ||
            hit.ring != rays[id].ring || !hit.point_L().isApprox(hit.range * rays[id].u_L, 1e-10))
            throw std::invalid_argument("expected ordered P1 hits from this footprint");
        next = id + 1;
        const auto beat = dechirp(hit, sign);
        if (!invert(beat, sign)) { ++result.invalid_band; continue; }
        const auto m = surface(hit);
        if (!unit(m.reflectance) || !unit(m.incidence_cosine))
            throw std::invalid_argument("invalid optical material or incidence cosine");
        const double ratio = .5 * c.receiver_diameter_m / hit.range;
        if (ratio > 1.) throw std::domain_error("range inside receiver aperture approximation");
        const double power = c.transmitted_w * beam.weights[id] * c.efficiency * m.reflectance
            * m.incidence_cosine * ratio * ratio * std::exp(-2. * c.extinction_per_m * hit.range);
        if (power == 0.) continue;
        bool merged = false;
        for (auto& group : groups) {
            if (group.add(beat, power, binHz())) { merged = true; break; }
        }
        if (!merged)
            groups.push_back({beat.up_hz,beat.up_hz,beat.down_hz,beat.down_hz,beat.up_hz,beat.down_hz,power,1});
    }
    // A single independent intensity draw per unresolved group keeps speckle
    // contrast independent of quadrature density for a single flat target.
    const prng::Counter random{c.seed, 30, frame_id, beam_id};
    for (std::size_t i=0; i<groups.size(); ++i) {
        const auto& group = groups[i];
        const double power = group.power * (c.speckle ? -std::log(random.uniform(i)) : 1.);
        if (!std::isfinite(power)) throw std::overflow_error("nonfinite optical power");
        if (power < c.threshold_w) { ++result.below_threshold; continue; }
        const BeatPair pair{group.up, group.down, false, false};
        const auto estimate = invert(pair, sign);
        if (!estimate) { ++result.invalid_band; continue; }
        result.returns.push_back({pair, *estimate, power, group.count});
    }
    std::stable_sort(result.returns.begin(), result.returns.end(), [](const auto& a, const auto& b) {
        return a.estimate.range_m < b.estimate.range_m;
    });
    return result;
}
}  // namespace fmcwsim
