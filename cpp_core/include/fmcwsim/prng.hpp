#pragma once
#include "types.hpp"

namespace fmcwsim::prng {

// SplitMix64's finalizer. All wraps are defined unsigned arithmetic.
// The lane identifies independent draws within the same logical stream.
inline std::uint64_t mix(std::uint64_t x) noexcept {
    x += 0x9e3779b97f4a7c15ULL;
    x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9ULL;
    x = (x ^ (x >> 27)) * 0x94d049bb133111ebULL;
    return x ^ (x >> 31);
}

struct Counter {
    std::uint64_t global_seed, stream_id, frame_id, ray_id;

    std::uint64_t bits(std::uint64_t lane = 0) const noexcept {
        const auto stream = mix(mix(global_seed) ^ stream_id);
        return mix(mix(mix(stream ^ frame_id) ^ ray_id) ^ lane);
    }
    double uniform(std::uint64_t lane = 0) const noexcept {
        // Exactly representable midpoints in (0,1), never log(0) or 1.
        return (static_cast<double>(bits(lane) >> 12) + 0.5) * 0x1.0p-52;
    }
    double normal() const noexcept {
        return std::sqrt(-2.0 * std::log(uniform(0))) * std::cos(2.0 * kPi * uniform(1));
    }
};

}  // namespace fmcwsim::prng
