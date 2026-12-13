#pragma once
#include "trajectory.hpp"
#include <memory>
#include <optional>

namespace fmcwsim {

struct Triangle {
    Vec3 a, b, c;
    std::uint32_t object_id = 0;
};

struct TriangleMesh {
    std::vector<Triangle> triangles;
    void addQuad(const Vec3& a, const Vec3& b, const Vec3& c, const Vec3& d,
                 std::uint32_t object_id = 0);
    void addBox(const Vec3& lo, const Vec3& hi, std::uint32_t object_id = 0);
};

struct Hit {
    double range;
    std::uint32_t object_id;
    bool is_dynamic = false;
    Vec3 velocity_W = Vec3::Zero();
};

// All public intersectors take metric bounds and unit-length directions.
class SAHBVH {
public:
    explicit SAHBVH(const TriangleMesh& mesh = {});
    std::optional<Hit> intersect(const Vec3& origin, const Vec3& direction,
                                 double near, double far) const;
    std::size_t nodeCount() const noexcept { return nodes_.size(); }
    std::size_t triangleCount() const noexcept { return entries_.size(); }
private:
    struct Bounds {
        Vec3 lo = Vec3::Constant(std::numeric_limits<double>::infinity());
        Vec3 hi = Vec3::Constant(-std::numeric_limits<double>::infinity());
        void extend(const Vec3& v);
        void extend(const Bounds& b);
        double area() const;
        bool clips(const Vec3& origin, const Vec3& direction, double near, double far) const;
    };
    struct Node {
        Bounds box;
        // Leaf: first triangle and nonzero count. Interior: first child is
        // the next flat node, second child index in first, count == 0.
        std::uint32_t first = 0, count = 0, axis = 0;
    };
    struct Entry { Vec3 a, ab, ac; std::uint32_t id; };
    std::vector<Entry> entries_;
    std::vector<Node> nodes_;
    std::uint32_t build(std::uint32_t begin, std::uint32_t end, unsigned depth,
                        std::vector<Triangle>& triangles);
};

// Exact sphere primitive for closed-form surfaces without tessellation error.
struct Sphere {
    Vec3 center;
    double radius;
    std::uint32_t object_id;
    std::optional<Hit> intersect(const Vec3& o, const Vec3& d, double near, double far) const;
};

class DynamicRigidObject {
public:
    DynamicRigidObject(std::uint32_t object_id, std::shared_ptr<const SAHBVH> local_blas,
                       std::shared_ptr<const ITrajectorySE3> trajectory);
    std::optional<Hit> intersect(double t, const Vec3& o, const Vec3& d,
                                 double near, double far) const;
private:
    std::uint32_t id_;
    std::shared_ptr<const SAHBVH> blas_;
    std::shared_ptr<const ITrajectorySE3> trajectory_;
};

struct Scene {
    SAHBVH mesh;
    std::vector<Sphere> spheres;
    std::vector<DynamicRigidObject> objects;
    std::optional<Hit> intersect(double t, const Vec3& o, const Vec3& d,
                                 double near, double far) const;
};

}  // namespace fmcwsim
