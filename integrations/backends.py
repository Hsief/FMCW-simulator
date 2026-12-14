"""Thin calls to real upstream estimators; no fallback odometry implementation."""

from contextlib import contextmanager, redirect_stdout
from dataclasses import asdict
from importlib import metadata
from pathlib import Path
import json
import os
import subprocess
import sys
from urllib.parse import unquote, urlparse

import numpy as np
from scipy.spatial.transform import Rotation

from .map_io import file_sha256, validate_transform

DYNAMIC_ICP_COMMIT = "4e01713e6c74df20dd1ce9c7bebad268f1f96168"
FMCW_LIO_COMMIT = "5c21d1bef29a63946c2ef556dc0882fb7868c57e"


@contextmanager
def backend_output_to_stderr():
    """Keep Python and C++ diagnostic output off the NDJSON response channel."""
    sys.stdout.flush()
    saved = os.dup(1)
    try:
        os.dup2(2, 1)
        with redirect_stdout(sys.stderr):
            yield
    finally:
        sys.stderr.flush()
        os.dup2(saved, 1)
        os.close(saved)


def dependency_error(name, error):
    return RuntimeError(f"{name} is unavailable: {error}. Activate the integration venv and run "
                        "GIT_LFS_SKIP_SMUDGE=1 python3 -m pip install -r integrations/requirements.txt. "
                        "No substitute algorithm will run.")


def positive(value, name):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not np.isfinite(value) or value <= 0:
        raise ValueError(f"{name} must be a positive finite number")
    return value


def integer(value, name, minimum=1):
    if isinstance(value, bool) or not isinstance(value, int) or value < minimum:
        raise ValueError(f"{name} must be an integer >= {minimum}")
    return value


def original_return_indices(points, voxel_size):
    # Preserve measured Doppler and LOS; never average them over a voxel.
    if voxel_size == 0:
        return np.arange(len(points))
    _, indices = np.unique(np.floor(points / voxel_size), axis=0, return_index=True)
    return np.sort(indices)


class DopplerICP:
    """Aeva DICP as merged into the official Open3D 0.19 tensor pipeline.

    Registration is done in the optical frame. The virtual vehicle frame is
    deliberately the optical frame too, so T_vehicle_sensor is identity and
    no unknown carrier twist or ground-truth calibration is introduced.
    """

    DEFAULTS = {
        "voxel_size": 0.15, "max_correspondence_distance": 0.3,
        "max_iterations": 100, "tolerance": 1e-6, "normal_radius": 10.0,
        "normal_max_nn": 30, "lambda_doppler": 0.01,
        "reject_dynamic_outliers": True, "doppler_outlier_threshold": 2.0,
        "outlier_rejection_min_iteration": 2, "geometric_robust_loss_min_iteration": 0,
        "doppler_robust_loss_min_iteration": 2, "geometric_k": 0.5, "doppler_k": 0.2,
    }

    def __init__(self, parameters):
        unknown = set(parameters) - self.DEFAULTS.keys()
        if unknown:
            raise ValueError(f"Unknown Doppler-ICP config keys: {sorted(unknown)}")
        self.config = {**self.DEFAULTS, **parameters}
        for name in ("max_iterations", "normal_max_nn"):
            integer(self.config[name], name)
        for name in ("outlier_rejection_min_iteration", "geometric_robust_loss_min_iteration",
                     "doppler_robust_loss_min_iteration"):
            integer(self.config[name], name, 0)
        for name in ("max_correspondence_distance", "tolerance", "normal_radius",
                     "doppler_outlier_threshold", "geometric_k", "doppler_k"):
            positive(self.config[name], name)
        if (not np.isfinite(self.config["voxel_size"]) or self.config["voxel_size"] < 0
                or not 0 < self.config["lambda_doppler"] < 1):
            raise ValueError("voxel_size must be nonnegative and lambda_doppler must be in (0,1)")
        if not isinstance(self.config["reject_dynamic_outliers"], bool):
            raise ValueError("reject_dynamic_outliers must be boolean")
        try:
            import open3d as o3d
        except Exception as error:
            raise dependency_error("Official Open3D 0.19", error) from error
        if o3d.__version__ != "0.19.0":
            raise dependency_error("Pinned Open3D", f"expected 0.19.0, found {o3d.__version__}")
        self.o3d = o3d
        self.registration = o3d.t.pipelines.registration
        if not hasattr(self.registration, "TransformationEstimationForDopplerICP"):
            raise dependency_error("Doppler ICP API", "the installed build has no Doppler estimator")
        o3d.utility.set_verbosity_level(o3d.utility.VerbosityLevel.Error)
        self.provenance = {
            "name": "DICP: Doppler Iterative Closest Point",
            "implementation": "Open3D official tensor registration",
            "repository": "https://github.com/isl-org/Open3D", "revision": "v0.19.0",
            "paperRepository": "https://github.com/aevainc/Doppler-ICP",
            "license": "MIT", "version": o3d.__version__,
            "entrypoint": "open3d.t.pipelines.registration.icp / TransformationEstimationForDopplerICP",
        }

    def cloud(self, observation, normals=False):
        o3d, config = self.o3d, self.config
        indices = original_return_indices(observation["xyz"], config["voxel_size"])
        if len(indices) < 6:
            raise ValueError("DICP requires at least six original returns after downsampling")
        xyz = observation["xyz"][indices].astype(np.float32)
        cloud = o3d.t.geometry.PointCloud(o3d.core.Tensor(xyz))
        cloud.point["dopplers"] = o3d.core.Tensor(observation["doppler"][indices, None].astype(np.float32))
        cloud.point["directions"] = o3d.core.Tensor(observation["los"][indices].astype(np.float32))
        if normals:
            cloud.estimate_normals(max_nn=config["normal_max_nn"], radius=config["normal_radius"])
        return cloud

    def register(self, source, target, dt, previous_transform=None, previous_dt=None):
        o3d, reg, c = self.o3d, self.registration, self.config
        initial = np.eye(4)
        if previous_transform is not None:
            ratio = dt / previous_dt
            initial[:3, :3] = Rotation.from_rotvec(
                Rotation.from_matrix(previous_transform[:3, :3]).as_rotvec() * ratio).as_matrix()
            initial[:3, 3] = previous_transform[:3, 3] * ratio
        robust = reg.robust_kernel
        geometric = robust.RobustKernel(robust.TukeyLoss, scaling_parameter=c["geometric_k"])
        doppler = robust.RobustKernel(robust.TukeyLoss, scaling_parameter=c["doppler_k"])
        estimator = reg.TransformationEstimationForDopplerICP(
            period=dt, lambda_doppler=c["lambda_doppler"],
            reject_dynamic_outliers=c["reject_dynamic_outliers"],
            doppler_outlier_threshold=c["doppler_outlier_threshold"],
            outlier_rejection_min_iteration=c["outlier_rejection_min_iteration"],
            geometric_robust_loss_min_iteration=c["geometric_robust_loss_min_iteration"],
            doppler_robust_loss_min_iteration=c["doppler_robust_loss_min_iteration"],
            # This misspelling is part of the upstream 0.19 Python API.
            goemetric_kernel=geometric, doppler_kernel=doppler,
            transform_vehicle_to_sensor=o3d.core.Tensor(np.eye(4)))
        result = reg.icp(self.cloud(source), self.cloud(target, normals=True),
                         c["max_correspondence_distance"], o3d.core.Tensor(initial), estimator,
                         reg.ICPConvergenceCriteria(relative_fitness=c["tolerance"],
                                                    relative_rmse=c["tolerance"],
                                                    max_iteration=c["max_iterations"]))
        transform = validate_transform(result.transformation.numpy())
        if result.fitness <= 0 or not np.isfinite(result.inlier_rmse):
            raise RuntimeError("Open3D DICP found no valid correspondences; no pose fallback")
        diagnostics = {"fitness": float(result.fitness), "inlier_rmse": float(result.inlier_rmse),
                       "iterations": int(result.num_iterations), "converged": bool(result.converged),
                       "status": "upstream_returned",
                       "convergenceNote": "Raw Open3D result flags; false alone is not classified as iteration exhaustion"}
        return transform, diagnostics


class DynamicICP:
    """Call the authors' pinned NumPy implementation without modifying it."""

    def __init__(self, parameters):
        try:
            import dynamic_icp
            import hdbscan  # Required even if one particular frame has no dynamic cluster.
        except Exception as error:
            raise dependency_error("Author Dynamic-ICP", error) from error
        distribution = metadata.distribution("dynamic-icp")
        direct_url = json.loads(distribution.read_text("direct_url.json") or "{}")
        revision = direct_url.get("vcs_info", {}).get("commit_id")
        if revision is None and direct_url.get("url", "").startswith("file:"):
            checkout = Path(unquote(urlparse(direct_url["url"]).path)).resolve()
            if not Path(dynamic_icp.__file__).resolve().is_relative_to(checkout):
                raise RuntimeError("Dynamic-ICP import does not match its installed source checkout")
            revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=checkout,
                                               text=True, stderr=subprocess.DEVNULL).strip()
            if subprocess.check_output(["git", "status", "--porcelain", "--", "dynamic_icp"],
                                       cwd=checkout, text=True).strip():
                raise RuntimeError("Dynamic-ICP source is modified; restore the pinned author code")
        if revision != DYNAMIC_ICP_COMMIT:
            raise RuntimeError(f"Dynamic-ICP must be installed from author commit {DYNAMIC_ICP_COMMIT}; "
                               f"found {revision or 'unverified source'}. See integrations/requirements.txt")
        if parameters.get("backend", "numpy") != "numpy":
            raise ValueError("This adapter validates the author's NumPy backend; use backend='numpy'")
        self.api = dynamic_icp
        self.options = dynamic_icp.Config(**parameters)
        if self.options.lambda_doppler <= 0 or self.options.ablation == "no_dr":
            raise ValueError("Dynamic-ICP integration requires the actual Doppler residual")
        self.config = asdict(self.options)
        core = Path(dynamic_icp.__file__).with_name("core.py")
        self.provenance = {
            "name": "Dynamic-ICP", "implementation": "Author NumPy backend",
            "repository": "https://github.com/JMUWRobotics/Dynamic-ICP",
            "revision": revision, "version": distribution.version, "license": "MIT",
            "entrypoint": "dynamic_icp.register", "sourceFileSha256": file_sha256(core),
        }

    def register(self, source, target, dt, previous_transform=None, previous_dt=None):
        def cloud(observation):
            return self.api.Scan(observation["xyz"], observation["doppler"],
                                 observation["los"], observation["time_offsets"])
        velocity, rotation = None, None
        if previous_transform is not None:
            velocity = -previous_transform[:3, 3] / previous_dt
            rotation = Rotation.from_rotvec(
                Rotation.from_matrix(previous_transform[:3, :3]).as_rotvec() * dt / previous_dt).as_matrix()
        result = self.api.register(cloud(source), cloud(target), dt, self.options,
                                   ego_prior=velocity, rotation_prior=rotation)
        if result.status not in ("converged", "max_iterations"):
            raise RuntimeError(f"Author Dynamic-ICP failed: {result.status}; no pose fallback")
        transform = validate_transform(result.transformation)
        if result.fitness <= 0 or not np.isfinite(result.inlier_rmse):
            raise RuntimeError("Author Dynamic-ICP returned no finite registration")
        return transform, {
            "status": result.status, "converged": bool(result.converged),
            "iterations": int(result.num_iterations), "fitness": float(result.fitness),
            "inlier_rmse": float(result.inlier_rmse),
            "source_ego_velocity_lidar": result.ego_velocity.tolist(), **result.statistics,
        }


def create_backend(name, parameters):
    if name == "doppler_icp":
        return DopplerICP(parameters)
    if name == "dynamic_icp":
        return DynamicICP(parameters)
    raise ValueError("FMCW-LIO requires asynchronous ROS/IMU replay. "
                     "Use integrations/run_fmcw_lio.py; it is not a synchronous NDJSON worker.")
