#pragma once
#include "geometry.hpp"
#include <cstring>
#include <filesystem>
#include <fstream>
#include <stdexcept>
#include <string>

namespace fmcwsim {
namespace site_io {
static_assert(sizeof(float) == 4 && std::numeric_limits<float>::is_iec559,
              "Site vertices require IEEE binary32");
inline void require(bool condition, const char* message) {
    if (!condition) throw std::runtime_error(message);
}

// Strict binary little-endian PLY subset. Read scalars individually to avoid
// host-endian assumptions or unaligned loads after an uchar face length.
inline std::uint32_t word(std::istream& in) {
    unsigned char b[4];
    require(bool(in.read(reinterpret_cast<char*>(b),4)), "truncated PLY data");
    return b[0] | (std::uint32_t(b[1]) << 8) | (std::uint32_t(b[2]) << 16) |
           (std::uint32_t(b[3]) << 24);
}

inline TriangleMesh readPly(std::istream& in) {
    auto line = [&]() {
        std::string text;
        require(bool(std::getline(in,text)), "truncated PLY header");
        if (!text.empty() && text.back() == '\r') text.pop_back();
        return text;
    };
    auto count = [&](const std::string& prefix) {
        auto text = line();
        require(text.compare(0,prefix.size(),prefix) == 0, "invalid PLY element");
        auto value = text.substr(prefix.size());
        require(!value.empty() && value.find_first_not_of("0123456789") == std::string::npos,
                "invalid PLY count");
        auto n = std::stoull(value);
        require(n > 0 && n <= 2000000, "PLY count must be 1..2000000");
        return std::size_t(n);
    };
    require(line()=="ply" && line()=="format binary_little_endian 1.0" &&
            line()=="comment fmcw-site-v1 ENU metres", "expected fmcw-site-v1 PLY");
    const auto vertices = count("element vertex ");
    require(line()=="property float x" && line()=="property float y" && line()=="property float z",
            "expected XYZ vertices");
    const auto faces = count("element face ");
    require(line()=="property list uchar uint vertex_indices" && line()=="end_header",
            "expected indexed triangle faces");
    std::vector<Vec3> points(vertices);
    for (Vec3& p : points) {
        for (int k=0; k<3; ++k) {
            const auto bits = word(in);
            float x;
            std::memcpy(&x,&bits,sizeof(x));
            require(std::isfinite(x), "invalid PLY coordinate");
            p[k] = x;
        }
    }
    TriangleMesh mesh;
    mesh.triangles.reserve(faces);
    for (std::size_t i=0; i<faces; ++i) {
        require(in.get()==3, "expected triangle");
        const auto a=word(in), b=word(in), c=word(in);
        mesh.triangles.push_back({points.at(a),points.at(b),points.at(c),1});
    }
    require(in.peek()==std::char_traits<char>::eof(), "unexpected trailing PLY data");
    return mesh;
}
}  // namespace site_io

inline TriangleMesh loadSiteMesh(const std::filesystem::path& path) {
    std::ifstream file(path, std::ios::binary);
    if (!file) throw std::runtime_error("cannot open PLY file");
    return site_io::readPly(file);
}
}  // namespace fmcwsim
