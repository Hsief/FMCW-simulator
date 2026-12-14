#include "fmcwsim/measurement.hpp"
#include "fmcwsim/pose_track.hpp"
#include "fmcwsim/site_io.hpp"
#include <memory>
#include "fmcwsim/simulator.hpp"

#include <array>
#include <charconv>
#include <chrono>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <utility>

using namespace fmcwsim;
namespace fs = std::filesystem;
namespace {
constexpr unsigned rings = 16;
constexpr unsigned maxRays = 1048576;
constexpr auto usage =
    "fmcw_dataset --out NEW_DIR [--frames 30] [--scene street|tunnel|dynamic]\n"
    "  [--site-mesh FILE.ply instead of --scene] [--trajectory straight|slalom | --trajectory-csv FILE.csv]\n"
    "  Pose header t,x,y,z,qx,qy,qz,qw (world-from-body, relative seconds).\n"
    "  [--columns 180] [--pattern rotating|grid|risley] or [--rays FILE.csv]\n"
    "  [--rate 10] [--level 0|1] [--seed 42] [--threads 1] [--sync SECONDS]\n"
    "  Level 1: --range-sigma --doppler-sigma --correlation --dropout --outliers\n"
    "  --outlier-scale --range-step --doppler-step --velocity-limit\n"
    "  --accel-sigma --gyro-sigma --accel-walk --gyro-walk --imu-offset\n"
    "  CSV ray header: dt_scan,ux,uy,uz,ring. Use SI units throughout.\n";

template<class T>
T number(const std::string& s, const std::string& name) {
    T value{};
    const auto end = s.data() + s.size();
    const auto parsed = std::from_chars(s.data(), end, value);
    if (parsed.ec != std::errc{} || parsed.ptr != end || !std::isfinite(double(value)))
        throw std::invalid_argument("invalid number for " + name + ": " + s);
    return value;
}

struct Options {
    fs::path out, custom, track, siteMesh;
    std::string trajectory = "straight";
    std::string scene = "street", pattern = "rotating";
    unsigned frames = 30, columns = 180, level = 0;
    double rate = 10.0;
    int threads = 1;
    SimConfig sim;
    MeasurementConfig noise;
    std::map<std::string, double*> parameters() {
        return {{"--range-sigma", &noise.range_sigma}, {"--doppler-sigma", &noise.doppler_sigma},
                {"--correlation", &noise.correlation}, {"--dropout", &noise.dropout_probability},
                {"--outliers", &noise.outlier_probability}, {"--outlier-scale", &noise.outlier_scale},
                {"--range-step", &noise.range_step}, {"--doppler-step", &noise.doppler_step},
                {"--velocity-limit", &noise.velocity_limit}, {"--imu-offset", &noise.imu_time_offset},
                {"--accel-sigma", &noise.accel_sigma}, {"--gyro-sigma", &noise.gyro_sigma},
                {"--accel-walk", &noise.accel_walk}, {"--gyro-walk", &noise.gyro_walk}};
    }
};

Options parse(int argc, char** argv) {
    Options c;
    c.sim.T_BL.p_BL = {0, 0, 1.65};
    c.noise.min_range = c.sim.min_range;
    c.noise.max_range = c.sim.max_range;
    std::set<std::string> seen;
    std::map<std::string, double> values;
    const auto parameters = c.parameters();
    for (int i = 1; i < argc; i += 2) {
        const std::string key = argv[i];
        if (i + 1 == argc || !seen.emplace(key).second)
            throw std::invalid_argument("missing value or duplicate option: " + key);
        const std::string value = argv[i+1];
        if (value.empty() || value.rfind("--", 0) == 0)
            throw std::invalid_argument("missing value for " + key);
        if (key == "--out") c.out = value;
        else if (key == "--scene") c.scene = value;
        else if (key == "--trajectory") c.trajectory = value;
        else if (key == "--trajectory-csv") c.track = value;
        else if (key == "--site-mesh") c.siteMesh = value;
        else if (key == "--pattern") c.pattern = value;
        else if (key == "--rays") c.custom = value;
        else if (key == "--frames") c.frames = number<unsigned>(value, key);
        else if (key == "--rate") c.rate = number<double>(value, key);
        else if (key == "--columns") c.columns = number<unsigned>(value, key);
        else if (key == "--level") c.level = number<unsigned>(value, key);
        else if (key == "--threads") c.threads = number<int>(value, key);
        else if (key == "--seed") c.noise.seed = number<std::uint64_t>(value, key);
        else if (key == "--sync") c.sim.dt_sync = number<double>(value, key);
        else if (parameters.count(key)) values[key] = number<double>(value, key);
        else throw std::invalid_argument("unknown option: " + key);
    }
    if (c.out.empty() || fs::exists(c.out))
        throw std::invalid_argument("--out must name a new directory");
    if (c.scene != "street" && c.scene != "dynamic" && c.scene != "tunnel")
        throw std::invalid_argument("unknown scene");
    if (!c.siteMesh.empty()) {
        if (seen.count("--scene")) throw std::invalid_argument("--site-mesh replaces --scene");
        c.scene = "site_mesh";
    }
    if (!c.track.empty()) {
        if (seen.count("--trajectory")) throw std::invalid_argument("--trajectory-csv replaces --trajectory");
        c.trajectory = "pose_csv";
    } else if (c.trajectory != "straight" && c.trajectory != "slalom") {
        throw std::invalid_argument("unknown trajectory");
    }
    if (c.pattern != "rotating" && c.pattern != "grid" && c.pattern != "risley")
        throw std::invalid_argument("unknown scan pattern");
    if (!c.custom.empty()) {
        if (seen.count("--columns") || seen.count("--pattern"))
            throw std::invalid_argument("--rays replaces --columns and --pattern");
        c.pattern = "custom";
    }
    if (!c.frames || c.frames > 100000 || !c.columns || c.columns > maxRays/rings ||
        c.level > 1 || c.threads < 1 || c.threads > Simulator::maxThreads() ||
        std::abs(c.sim.dt_sync) > 1 || c.rate < 1 || c.rate > 120)
        throw std::invalid_argument("frames, rate, columns, level, threads or sync outside supported range");
    if (!c.level && !values.empty())
        throw std::invalid_argument("statistical options require --level 1");
    if (c.level) {
        c.noise.range_sigma = 0.02;
        c.noise.doppler_sigma = 0.05;
        c.noise.correlation = 0.25;
        c.noise.dropout_probability = 0.01;
        for (const auto& kv : values) *parameters.at(kv.first) = kv.second;
    }
    if (std::abs(c.noise.imu_time_offset) > 1)
        throw std::invalid_argument("IMU timestamp offset exceeds one second");
    c.sim.global_seed = c.noise.seed;
    return c;
}

ScanTable scanner(const Options& c) {
    const double period = 1.0/c.rate;
    if (c.pattern == "grid") return SolidStateGrid(period, c.columns, rings, 2*kPi/3, kPi/6);
    if (c.pattern == "risley") return NonRepetitiveRisley(period, c.columns*rings);
    if (c.pattern == "rotating") {
        std::vector<double> el;
        for (unsigned i = 0; i < rings; ++i) el.push_back((-15.0+2*i)*kPi/180);
        return RotatingMultiBeam(period, c.columns, el);
    }
    std::ifstream input(c.custom);
    std::string line;
    auto read = [&]() {
        if (!std::getline(input, line)) return false;
        if (!line.empty() && line.back() == '\r') line.pop_back();
        return true;
    };
    if (!read() || line != "dt_scan,ux,uy,uz,ring")
        throw std::invalid_argument("cannot read ray header dt_scan,ux,uy,uz,ring");
    std::vector<Ray> rays;
    while (read()) {
        if (rays.size() >= maxRays || line.empty() || line.back() == ',')
            throw std::invalid_argument("invalid or oversized ray table");
        std::istringstream row(line);
        std::array<std::string, 5> f;
        for (auto& field : f) if (!std::getline(row, field, ','))
            throw std::invalid_argument("missing ray field");
        if (!row.eof()) throw std::invalid_argument("extra ray field");
        rays.push_back({{number<double>(f[1], "ux"), number<double>(f[2], "uy"),
                         number<double>(f[3], "uz")}, number<double>(f[0], "dt_scan"),
                         number<std::uint32_t>(f[4], "ring")});
    }
    if (input.bad()) throw std::runtime_error("error reading ray table");
    return ScanTable(period, std::move(rays));
}

struct World {
    Scene scene;
    std::map<unsigned, std::shared_ptr<AnalyticTrajectorySE3>> actors;
};

// A metric fixture. All details are surfaces in the same LiDAR acceleration structure.
World road(const Options& c) {
    World world;
    if (!c.siteMesh.empty()) {
        world.scene.mesh = SAHBVH(loadSiteMesh(c.siteMesh));
        return world;
    }
    TriangleMesh mesh;
    const double left = -310, right = c.frames*5.0/c.rate + 310;
    mesh.addQuad({left,-12,0}, {right,-12,0}, {right,12,0}, {left,12,0}, 1);
    if (c.scene == "tunnel") {
        // Extruded horseshoe section. No axial landmarks within sensor range.
        for (int side : {-1,1}) {
            const double y = 5.5*side;
            mesh.addQuad({left,y,0},{right,y,0},{right,y,2.8},{left,y,2.8},2);
        }
        for (int i = 0; i < 24; ++i) {
            auto point = [](double x, int k) -> Vec3 {
                return {x, 5.5*std::cos(k*kPi/24), 2.8+3.4*std::sin(k*kPi/24)};
            };
            mesh.addQuad(point(left,i), point(right,i), point(right,i+1), point(left,i+1), 3);
        }
    } else {
        // Two lanes, recessed shop fronts, raised walks, projecting columns,
        // alternating canopies, light standards and stationary vehicles.
        unsigned id = 10;
        mesh.addBox({left,-8,0},{right,-3.6,.15},4);
        mesh.addBox({left,6.1,0},{right,9,.15},5);
        for (int side : {-1,1}) {
            const double y = side < 0 ? -6.5 : 8.3;
            for (int k = 0; ; ++k) {
                const double x = -312 + k*13.0 + (side > 0 ? 4 : 0);
                if (x > right) break;
                const double face = y + side * (.3*(k%3));
                const double height = 6.8 + 2.9*((k*7+1)%4);
                const unsigned building = id++;
                mesh.addBox({x,face-1.1,.15},{x+12,face+1.1,height},building);
                for (int bay = 0; bay < 4; ++bay) {
                    const double b = x + 3.8*bay, py = face - side*1.18;
                    mesh.addBox({b,py-.18,.15},{b+.45,py+.18,3.25},building);
                }
                const double cover = face - side*1.6;
                mesh.addBox({x,cover-.6,3.2},{x+12,cover+.6,3.45},building);
                const double lamp = side < 0 ? -3.94 : 6.45;
                mesh.addBox({x-.065,lamp-.065,.15},{x+.065,lamp+.065,5.5},id++);
                if (side < 0 && k%3 != 0) {
                    const unsigned vehicle = id++;
                    mesh.addBox({x+2,-3.43,.14},{x+6.4,-1.72,.94},vehicle);
                    mesh.addBox({x+2.8,-3.34,.94},{x+5.5,-1.81,1.52},vehicle);
                }
            }
        }
        if (c.scene == "dynamic") {
            TriangleMesh vehicle;
            vehicle.addBox({-2.25,-.9,.12},{2.25,.9,1.02});
            vehicle.addBox({-1.35,-.8,1.02},{1.45,.8,1.68});
            const auto blas = std::make_shared<SAHBVH>(vehicle);
            // Oncoming vehicle in the other lane and a faster leading vehicle.
            for (unsigned i : {0u, 1u}) {
                auto motion = std::make_shared<AnalyticTrajectorySE3>(
                    AnalyticTrajectorySE3::constantVelocity(
                        i ? Vec3(11,0,0) : Vec3(16,3.5,0), i ? Vec3(5.8,0,0) : Vec3(-4,0,0),
                        Eigen::AngleAxisd(i ? 0.0 : kPi, Vec3::UnitZ()).toRotationMatrix()));
                world.actors[1000000+i] = motion;
                world.scene.objects.emplace_back(1000000+i,blas,motion);
            }
        }
    }
    world.scene.mesh = SAHBVH(mesh);
    return world;
}

// Locale-independent round-trip decimal output, buffered per stream.
class Csv {
    std::ofstream file;
    template<class T> static char* field(char* p, char* end, T x) {
        // Preserve the exact fp32 observation value even for fp64 CSV readers.
        using Decimal = std::conditional_t<std::is_same_v<T,float>,double,T>;
        const auto encoded = std::to_chars(p, end, static_cast<Decimal>(x));
        if (encoded.ec != std::errc{} || encoded.ptr == end)
            throw std::runtime_error("CSV row overflow");
        *encoded.ptr = ',';
        return encoded.ptr + 1;
    }
public:
    Csv(const fs::path& path, const char* header) {
        file.exceptions(std::ios::failbit | std::ios::badbit);
        file.open(path, std::ios::binary);
        file << header << '\n';
    }
    template<class... T> void row(T... values) {
        char line[1024];
        char* p = line;
        ((p = field(p,line+sizeof(line),values)), ...);
        p[-1] = '\n';
        file.write(line,p-line);
    }
    void finish() { file.close(); }
};

void metadata(Options& c, const ScanTable& table) {
    std::ofstream out;
    out.exceptions(std::ios::failbit | std::ios::badbit);
    out.open(c.out / "config.json");
    out << std::setprecision(17)
        << "{\n  \"schema\": \"fmcwsim-native-v1\", \"scene\": \"" << c.scene
        << "\", \"pattern\": \"" << c.pattern << "\",\n"
        << "  \"frames\": " << c.frames << ", \"frame_period\": " << table.period()
        << ", \"rate\": " << c.rate
        << ", \"rays_per_frame\": " << table.rays().size()
        << ", \"columns\": " << (c.custom.empty() ? c.columns : 0) << ",\n"
        << "  \"level\": " << c.level << ", \"seed\": " << c.noise.seed
        << ", \"threads\": " << c.threads << ", \"sign\": 1,\n"
        << "  \"world\": \"ENU\", \"body\": \"FLU\", \"sensor\": \"FLU\",\n"
        << "  \"p_BL\": [0,0,1.65], \"R_BL\": [[1,0,0],[0,1,0],[0,0,1]],\n"
        << "  \"trajectory\": \"" << c.trajectory << "\",\n"
        << "  \"speed_mps\": " << (c.trajectory == "straight" ? "5" : "null")
        << ", \"imu_hz\": " << c.sim.imu_hz << ", \"dt_sync\": " << c.sim.dt_sync
        << ", \"min_range\": " << c.sim.min_range << ", \"max_range\": " << c.sim.max_range;
    for (const auto& entry : c.parameters())
        out << ",\n  \"" << entry.first.substr(2) << "\": " << *entry.second;
    out << "\n}\n";
    out.close();
}
}  // namespace

int main(int argc, char** argv) try {
    if (argc == 2 && std::string(argv[1]) == "--help") {
        std::cout << usage;
        return 0;
    }
    auto c = parse(argc,argv);
    const Simulator sim(c.sim);
    MeasurementModel model(c.noise);
    auto table = scanner(c);
    const double period = table.period();
    std::unique_ptr<ITrajectorySE3> motion;
    if (!c.track.empty()) {
        std::ifstream input(c.track,std::ios::binary);
        auto track = std::make_unique<PoseTrack>(input);
        track->requireSupport(c.frames/c.rate,c.sim.dt_sync);
        motion = std::move(track);
    } else if (c.trajectory == "slalom") {
        motion = std::make_unique<SlalomTrajectory>();
    } else {
        motion = std::make_unique<AnalyticTrajectorySE3>(
            AnalyticTrajectorySE3::constantVelocity(Vec3::Zero(),{5,0,0}));
    }
    const auto& body = *motion;
    const auto world = road(c);
    if (!fs::create_directories(c.out)) throw std::runtime_error("output directory already exists");
    if (!c.track.empty()) fs::copy_file(c.track,c.out/"trajectory.csv");
    Csv obs(c.out/"obs.csv","frame,ray_id,ring,dt_scan,x,y,z,range,doppler");
    Csv tof(c.out/"tof.csv","frame,ray_id,ring,dt_scan,x,y,z,range");
    Csv truth(c.out/"truth.csv","frame,ray_id,ring,dt_scan,t_emit,x,y,z,range,doppler,hit_x_W,hit_y_W,hit_z_W,object_id,is_dynamic,vx,vy,vz");
    Csv imu(c.out/"imu.csv","t,ax,ay,az,gx,gy,gz");
    Csv poses(c.out/"poses.csv","frame,t,x,y,z,qx,qy,qz,qw,vx,vy,vz");
    Csv actors(c.out/"actors.csv","frame,t,object_id,x,y,z,qx,qy,qz,qw,vx,vy,vz,wx,wy,wz");
    if (!c.custom.empty()) {
        Csv rays(c.out/"rays.csv","dt_scan,ux,uy,uz,ring");
        for (const auto& r : table.rays()) rays.row(r.dt_scan,r.u_L.x(),r.u_L.y(),r.u_L.z(),r.ring);
        rays.finish();
    }
    std::uint64_t hits = 0, kept = 0, dynamic = 0, samples = 0;
    const auto start = std::chrono::steady_clock::now();
    for (unsigned i = 0; i < c.frames; ++i) {
        const double t = i*period;
        if (i && c.pattern == "risley") table = NonRepetitiveRisley(period,c.columns*rings,t);
        const auto frame = sim.simulate(world.scene,body,table,t,i,c.threads);
        const auto measured = model.observe(frame,i);
        const auto state = body.evaluate(t);
        const Eigen::Quaterniond orientation(state.R_WB);
        poses.row(i,t,state.p_WB.x(),state.p_WB.y(),state.p_WB.z(),
                  orientation.x(),orientation.y(),orientation.z(),orientation.w(),
                  state.v_WB_W.x(),state.v_WB_W.y(),state.v_WB_W.z());
        for (const auto& actor : world.actors) {
            const auto s = actor.second->evaluate(t);
            const Eigen::Quaterniond q(s.R_WB);
            actors.row(i,t,actor.first,s.p_WB.x(),s.p_WB.y(),s.p_WB.z(),q.x(),q.y(),q.z(),q.w(),
                       s.v_WB_W.x(),s.v_WB_W.y(),s.v_WB_W.z(),
                       s.omega_WB_B.x(),s.omega_WB_B.y(),s.omega_WB_B.z());
        }
        for (const auto& p : frame.truth) {
            truth.row(i,p.ray_id,p.ring,p.dt_scan,p.t_emit,p.x,p.y,p.z,p.range,p.doppler,
                      p.hit_x_W,p.hit_y_W,p.hit_z_W,p.object_id,p.is_dynamic,
                      p.target_vx_W,p.target_vy_W,p.target_vz_W);
            dynamic += p.is_dynamic;
        }
        for (const auto& p : measured.points) {
            obs.row(i,p.ray_id,p.ring,p.dt_scan,p.x,p.y,p.z,p.range,p.doppler);
            tof.row(i,p.ray_id,p.ring,p.dt_scan,p.x,p.y,p.z,p.range);
        }
        for (const auto& m : measured.imu) {
            const auto& f = m.specific_force_B;
            const auto& w = m.angular_rate_B;
            imu.row(m.t,f.x(),f.y(),f.z(),w.x(),w.y(),w.z());
        }
        hits += frame.truth.size();
        kept += measured.points.size();
        samples += measured.imu.size();
    }
    for (auto file : {&obs,&tof,&truth,&imu,&poses,&actors}) file->finish();
    metadata(c,table); // written only after all CSV files close successfully
    const double seconds = std::chrono::duration<double>(std::chrono::steady_clock::now()-start).count();
    std::cout << "frames=" << c.frames << " rays=" << table.rays().size()*std::uint64_t(c.frames)
              << " ideal_hits=" << hits << " measured_hits=" << kept << " dynamic_hits=" << dynamic
              << " imu=" << samples << " elapsed_s_including_io=" << seconds << '\n';
    return 0;
} catch (const std::exception& e) {
    std::cerr << "fmcw_dataset: " << e.what() << "\n" << usage;
    return 1;
}
