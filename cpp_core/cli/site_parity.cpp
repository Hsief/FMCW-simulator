// Static metric mesh + moving sensor verification driver. See docs/SITE_PARITY.md.
#include "fmcwsim/simulator.hpp"
#include <cstring>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <locale>
#include <string>

namespace {
using namespace fmcwsim;
void require(bool condition, const char* message) {
    if (!condition) throw std::runtime_error(message);
}

// Strict binary little-endian PLY subset. Read scalars individually to avoid
// host-endian assumptions or unaligned loads after an uchar face length.
std::uint32_t word(std::istream& in) {
    unsigned char b[4];
    require(bool(in.read(reinterpret_cast<char*>(b),4)), "truncated PLY data");
    return b[0] | (std::uint32_t(b[1]) << 8) | (std::uint32_t(b[2]) << 16) |
           (std::uint32_t(b[3]) << 24);
}

TriangleMesh readPly(std::istream& in) {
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
}  // namespace

int main(int argc, char** argv) {
    using namespace fmcwsim;
    try {
        require(argc==2,"usage: fmcw_site_parity scene.ply < scans.txt");
        std::ifstream file(argv[1],std::ios::binary);
        require(bool(file),"cannot open PLY file");
        Scene scene;
        scene.mesh = SAHBVH(readPly(file));
        std::cin.imbue(std::locale::classic());
        std::cout.imbue(std::locale::classic());
        std::string version;
        unsigned scans;
        require(bool(std::cin >> version >> scans) && version=="fmcw-scans-v1" &&
                scans>0 && scans<=10000, "invalid scan header");
        std::cout << std::setprecision(std::numeric_limits<double>::max_digits10)
                  << "{\"triangles\":" << scene.mesh.triangleCount() << ",\"frames\":[";
        for (unsigned i=0; i<scans; ++i) {
            Vec3 p,v,w;
            double period;
            std::uint32_t n;
            SimConfig cfg;
            require(bool(std::cin >> n >> period >> cfg.min_range >> cfg.max_range
                         >> p.x() >> p.y() >> p.z() >> v.x() >> v.y() >> v.z()
                         >> w.x() >> w.y() >> w.z()) && n>0 && n<=1000000,
                         "invalid trajectory header");
            std::vector<Ray> rays(n);
            for (auto& r : rays) {
                require(bool(std::cin >> r.dt_scan >> r.ring >> r.u_L.x() >> r.u_L.y() >> r.u_L.z()),
                        "invalid ray");
            }
            auto pose = AnalyticTrajectorySE3::constantTwist(p,v,w);
            const auto frame = Simulator(cfg).simulate(scene,pose,ScanTable(period,std::move(rays)),0,i,1);
            std::cout << (i ? ",[" : "[");
            bool comma = false;
            for (const auto& h : frame.truth) {
                if (comma) std::cout << ',';
                comma = true;
                std::cout << '[' << h.ray_id << ',' << h.ring << ',' << h.t_emit << ','
                          << h.range << ',' << h.doppler << ',' << h.x << ',' << h.y << ','
                          << h.z << ',' << h.hit_x_W << ',' << h.hit_y_W << ',' << h.hit_z_W << ']';
            }
            std::cout << ']';
        }
        require(!(std::cin >> version), "unexpected trailing scan data");
        std::cout << "]}\n";
        return std::cout ? 0 : 1;
    } catch (const std::exception& e) {
        std::cerr << "Site parity failed: " << e.what() << '\n';
        return 1;
    }
}
