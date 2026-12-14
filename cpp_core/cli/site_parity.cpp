// Static metric mesh + moving sensor verification driver. See docs/SITE_PARITY.md.
#include "fmcwsim/simulator.hpp"
#include "fmcwsim/site_io.hpp"
#include <iomanip>
#include <iostream>
#include <locale>
#include <string>

using fmcwsim::site_io::require;

int main(int argc, char** argv) {
    using namespace fmcwsim;
    try {
        require(argc==2,"usage: fmcw_site_parity scene.ply < scans.txt");
        Scene scene;
        scene.mesh = SAHBVH(loadSiteMesh(argv[1]));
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
