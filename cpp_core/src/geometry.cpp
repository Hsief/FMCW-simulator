#include "fmcwsim/geometry.hpp"
#include <algorithm>
#include <array>

namespace fmcwsim {
namespace {
constexpr unsigned kBins = 16;
constexpr unsigned kMaxDepth = 48;
constexpr double kInf = std::numeric_limits<double>::infinity();

void consider(std::optional<Hit>& best, const Hit& h) {
    if (!best || h.range < best->range ||
        (h.range == best->range && h.object_id < best->object_id)) best = h;
}
Vec3 centroid(const Triangle& t) { return (t.a + t.b + t.c) / 3.0; }
}  // namespace

void TriangleMesh::addQuad(const Vec3& a, const Vec3& b, const Vec3& c, const Vec3& d,
                           std::uint32_t id) {
    triangles.push_back({a, b, c, id});
    triangles.push_back({a, c, d, id});
}

void TriangleMesh::addBox(const Vec3& lo, const Vec3& hi, std::uint32_t id) {
    if (!lo.allFinite() || !hi.allFinite() || (hi.array() <= lo.array()).any())
        throw std::invalid_argument("box must have positive finite extents");
    for (int axis = 0; axis < 3; ++axis) {
        const int j = (axis + 1) % 3, k = (axis + 2) % 3;
        const Vec3 a = Vec3::Unit(j) * (hi[j] - lo[j]);
        const Vec3 b = Vec3::Unit(k) * (hi[k] - lo[k]);
        addQuad(lo, lo+b, lo+a+b, lo+a, id);
        addQuad(hi, hi-a, hi-a-b, hi-b, id);
    }
}

void SAHBVH::Bounds::extend(const Vec3& v) {
    lo = lo.cwiseMin(v);
    hi = hi.cwiseMax(v);
}

void SAHBVH::Bounds::extend(const Bounds& b) {
    lo = lo.cwiseMin(b.lo);
    hi = hi.cwiseMax(b.hi);
}

double SAHBVH::Bounds::area() const {
    Vec3 e = hi - lo;
    return 2.0 * (e.x()*e.y() + e.y()*e.z() + e.z()*e.x());
}

bool SAHBVH::Bounds::clips(const Vec3& o, const Vec3& d, double near, double far) const {
    for (int i = 0; i < 3; ++i) {
        if (d[i] == 0.0) {
            if (o[i] < lo[i] || o[i] > hi[i]) return false;
            continue;
        }
        double a = (lo[i] - o[i]) / d[i], b = (hi[i] - o[i]) / d[i];
        if (a > b) std::swap(a,b);
        // Round slabs outwards to avoid rejecting a shared edge when two
        // independently divided endpoints differ by an ulp. Only the broad
        // phase is conservative. The primitive still checks the exact gate.
        constexpr double margin = 4 * std::numeric_limits<double>::epsilon();
        if (std::isfinite(a)) a -= std::abs(a) * margin;
        if (std::isfinite(b)) b += std::abs(b) * margin;
        near = std::max(near, a);
        far = std::min(far, b);
        if (far < near) return false;
    }
    return true;
}

SAHBVH::SAHBVH(const TriangleMesh& mesh) {
    if (mesh.triangles.empty()) return;
    if (mesh.triangles.size() > std::numeric_limits<std::uint32_t>::max()/2)
        throw std::length_error("mesh exceeds BVH index range");
    auto tris = mesh.triangles;
    for (const auto& f : tris)
        if (!f.a.allFinite() || !f.b.allFinite() || !f.c.allFinite())
            throw std::invalid_argument("non-finite vertex");
    nodes_.reserve(tris.size());
    build(0, static_cast<std::uint32_t>(tris.size()), 0, tris);
    entries_.reserve(tris.size());
    for (const auto& f : tris) entries_.push_back({f.a, f.b-f.a, f.c-f.a, f.object_id});
}

// Binned surface area heuristic. Cost is multiplied by parent surface area,
// so no division by a zero-area node is required.
std::uint32_t SAHBVH::build(std::uint32_t begin, std::uint32_t end, unsigned depth,
                            std::vector<Triangle>& tris) {
    const auto idx = static_cast<std::uint32_t>(nodes_.size());
    Bounds box, centers;
    for (auto i = begin; i < end; ++i) {
        const auto& f = tris[i];
        box.extend(f.a); box.extend(f.b); box.extend(f.c);
        centers.extend(centroid(f));
    }
    nodes_.push_back({box, begin, end-begin, 0});
    if (end-begin <= 4 || depth >= kMaxDepth || box.area() <= 0) return idx;
    struct Bin { Bounds bounds; unsigned n = 0; };
    auto binOf = [&](const Triangle& f, unsigned ax) {
        double u = (centroid(f)[ax] - centers.lo[ax]) / (centers.hi[ax] - centers.lo[ax]);
        return std::min(kBins-1, static_cast<unsigned>(u*kBins));
    };
    double cost = (end-begin) * box.area();
    unsigned split = 0, axis = 0;
    for (unsigned ax = 0; ax < 3; ++ax) {
        if (!(centers.hi[ax] > centers.lo[ax])) continue;
        std::array<Bin, kBins> bins{};
        for (auto i = begin; i < end; ++i) {
            const auto& f = tris[i];
            auto& bin = bins[binOf(f, ax)];
            bin.bounds.extend(f.a); bin.bounds.extend(f.b); bin.bounds.extend(f.c);
            ++bin.n;
        }
        std::array<double, kBins> right{};
        Bounds suffix;
        unsigned nr = 0;
        for (unsigned i = kBins-1; i > 0; --i) {
            nr += bins[i].n;
            suffix.extend(bins[i].bounds);
            right[i] = nr ? nr*suffix.area() : kInf;
        }
        Bounds prefix;
        unsigned nl = 0;
        for (unsigned i = 1; i < kBins; ++i) {
            nl += bins[i-1].n;
            prefix.extend(bins[i-1].bounds);
            if (!nl) continue;
            const double candidate = box.area() + nl*prefix.area() + right[i];
            if (candidate < cost) { cost = candidate; split = i; axis = ax; }
        }
    }
    if (!split) return idx;
    auto middle = std::partition(tris.begin()+begin, tris.begin()+end,
        [&](const Triangle& f) { return binOf(f, axis) < split; });
    const auto mid = static_cast<std::uint32_t>(middle - tris.begin());
    if (mid == begin || mid == end) return idx;
    build(begin, mid, depth+1, tris);
    const auto right = build(mid, end, depth+1, tris);
    nodes_[idx] = {box, right, 0, axis};
    return idx;
}

std::optional<Hit> SAHBVH::intersect(const Vec3& o, const Vec3& d,
                                     double near, double far) const {
    if (nodes_.empty()) return std::nullopt;
    std::array<std::uint32_t, kMaxDepth+1> stack;
    unsigned top = 0;
    stack[top++] = 0;
    std::optional<Hit> best;
    while (top) {
        auto i = stack[--top];
        const auto& node = nodes_[i];
        if (!node.box.clips(o,d,near,far)) continue;
        if (node.count == 0) {
            bool forward = d[node.axis] >= 0;
            stack[top++] = forward ? node.first : i+1;
            stack[top++] = forward ? i+1 : node.first;
            continue;
        }
        // Double-sided Möller-Trumbore, scaled parallelism tolerance.
        for (auto j = node.first; j < node.first+node.count; ++j) {
            const auto& e = entries_[j];
            Vec3 p = d.cross(e.ac);
            const double det = e.ab.dot(p);
            constexpr double eps = 8.0 * std::numeric_limits<double>::epsilon();
            if (det*det <= eps*eps*e.ab.squaredNorm()*p.squaredNorm()) continue;
            Vec3 a = o - e.a;
            const double u = a.dot(p)/det;
            if (u < -eps || u > 1.0+eps) continue;
            Vec3 q = a.cross(e.ab);
            const double v = d.dot(q)/det;
            if (v < -eps || u+v > 1.0+eps) continue;
            const double t = e.ac.dot(q)/det;
            if (t >= near && t <= far) {
                consider(best, Hit{t, e.id});
                far = best->range;
            }
        }
    }
    return best;
}

std::optional<Hit> Sphere::intersect(const Vec3& o, const Vec3& d, double near, double far) const {
    if (!(radius > 0.0) || !std::isfinite(radius) || !center.allFinite())
        throw std::invalid_argument("invalid sphere");
    const Vec3 line = center-o;
    const double a = d.squaredNorm();
    const double mid = line.dot(d)/a;
    const double gap = radius*radius - (line-mid*d).squaredNorm();
    if (gap < 0.0) return std::nullopt;
    const double half = std::sqrt(gap/a);
    for (double t : {mid-half, mid+half})
        if (t >= near && t <= far) return Hit{t, object_id};
    return std::nullopt;
}

DynamicRigidObject::DynamicRigidObject(std::uint32_t id, std::shared_ptr<const SAHBVH> blas,
                                       std::shared_ptr<const ITrajectorySE3> trajectory)
    : id_(id), blas_(std::move(blas)), trajectory_(std::move(trajectory)) {
    if (!blas_ || !trajectory_) throw std::invalid_argument("object needs geometry and motion");
}

std::optional<Hit> DynamicRigidObject::intersect(double t, const Vec3& o, const Vec3& d,
                                                double near, double far) const {
    const auto s = trajectory_->evaluate(t);
    const Mat3 inverse = s.R_WB.transpose();
    auto h = blas_->intersect(inverse*(o-s.p_WB), inverse*d, near, far);
    if (!h) return h;
    h->is_dynamic = true;
    h->object_id = id_;
    const Vec3 omega_W = s.R_WB*s.omega_WB_B;
    h->velocity_W = s.v_WB_W + omega_W.cross(o+h->range*d-s.p_WB);
    return h;
}

std::optional<Hit> Scene::intersect(double t, const Vec3& o, const Vec3& d,
                                    double near, double far) const {
    auto best = mesh.intersect(o,d,near,far);
    auto update = [&](const auto& h) { if (h) consider(best,*h); };
    for (const auto& sphere : spheres)
        update(sphere.intersect(o,d,near,best ? best->range : far));
    for (const auto& object : objects)
        update(object.intersect(t,o,d,near,best ? best->range : far));
    return best;
}

}  // namespace fmcwsim
