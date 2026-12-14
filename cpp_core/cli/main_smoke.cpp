#include "fmcwsim/simulator.hpp"
#include <algorithm>
#include <chrono>
#include <cstdlib>
#include <iomanip>
#include <iostream>
#include <string>
#ifdef _OPENMP
#include <omp.h>
#endif

using namespace fmcwsim;

int main(int argc, char** argv) try {
    int threads = Simulator::maxThreads();
    int repeats = 11;
    for (int i = 1; i < argc; ++i) {
        const std::string arg(argv[i]);
        if (arg == "--threads" && i+1 < argc) {
            const std::string n(argv[++i]);
            threads = n == "max" ? Simulator::maxThreads() : std::stoi(n);
        } else if (arg == "--repeats" && i+1 < argc) repeats = std::stoi(argv[++i]);
        else throw std::invalid_argument("usage: main_smoke [--threads N|max] [--repeats N]");
    }
    if (threads <= 0 || threads > Simulator::maxThreads() || repeats < 1)
        throw std::invalid_argument("invalid thread or repetition count");
    int actual = 1;
#ifdef _OPENMP
    omp_set_dynamic(0);
#pragma omp parallel num_threads(threads)
    {
#pragma omp single
        actual = omp_get_num_threads();
    }
#endif
    if (actual != threads) throw std::runtime_error("OpenMP team smaller than requested");
    std::vector<double> elevations;
    for (int r = 0; r < 64; ++r) elevations.push_back((-20.0+40.0*r/63.0)*kPi/180);
    const auto table = RotatingMultiBeam(0.1,1000,elevations);
    TriangleMesh mesh;
    mesh.addBox({-44,-40,-2},{44,40,12},1);
    for (int x=-6; x<=6; ++x) for (int y=-5; y<=5; ++y) {
        if (x == 0 || y == 0) continue;
        const Vec3 p(6*x,6*y,0);
        mesh.addBox(p+Vec3(-0.6,-0.6,-2),p+Vec3(0.6,0.6,10),2);
    }
    Scene scene;
    scene.mesh = SAHBVH(mesh);
    TriangleMesh box;
    box.addBox({-1,-2,-1},{1,2,1});
    auto moving = std::make_shared<AnalyticTrajectorySE3>(AnalyticTrajectorySE3::constantTwist(
        {9,0,0},{0,0.66,0},{0,0,0.85}));
    scene.objects.emplace_back(3,std::make_shared<SAHBVH>(box),moving);
    const auto body = AnalyticTrajectorySE3::sinusoidal();
    SimConfig config;
    config.T_BL.p_BL = {0.3,-0.15,0.4};
    const Simulator sim(config);
    std::vector<double> elapsed;
    double checksum = 0;
    std::size_t hits = 0, nimu = 0, dynamic_hits = 0;
    for (int k=-2; k<repeats; ++k) {
        const auto begin = std::chrono::steady_clock::now();
        const auto frame = sim.simulate(scene,body,table,0.0,0,threads);
        const auto end = std::chrono::steady_clock::now();
        if (k >= 0) elapsed.push_back(std::chrono::duration<double>(end-begin).count());
        hits = frame.points.size();
        nimu = frame.imu.size();
        dynamic_hits = 0;
        double sum = 0;
        for (const auto& p : frame.truth) { sum += p.range + p.doppler; dynamic_hits += p.is_dynamic; }
        if (hits != 64000 || !dynamic_hits || nimu != 20 || !std::isfinite(sum) ||
            (k != -2 && sum != checksum)) throw std::runtime_error("inconsistent benchmark frame");
        checksum = sum;
    }
    std::sort(elapsed.begin(),elapsed.end());
    const double median = (elapsed[repeats/2] + elapsed[(repeats-1)/2])*0.5;
    std::cout << "threads=" << actual << " rays=" << table.rays().size()
              << " hits=" << hits << " dynamic_hits=" << dynamic_hits
              << " triangles=" << scene.mesh.triangleCount()+box.triangles.size()
              << " imu=" << nimu << " warmup=2 repeats=" << repeats
              << std::fixed << std::setprecision(6)
              << " median_ms=" << median*1000 << " throughput="
              << table.rays().size()/median/1e6 << " MRays/s"
              << " checksum=" << checksum << "\n";
    return EXIT_SUCCESS;
} catch (const std::exception& error) {
    std::cerr << error.what() << '\n';
    return EXIT_FAILURE;
}
