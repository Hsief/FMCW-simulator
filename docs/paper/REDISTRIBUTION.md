# Redistribution and provenance review

The [project license](../../LICENSE) grants MIT terms for project code and documentation. Copyright is recorded as Hsief, 2026. The register below identifies separate sources, notices and checks for files used in the simulator or article. Preserve the license and component notices with each applicable distribution.

## Scene and model inputs

| Material | Evidence checked | Distribution action |
|---|---|---|
| Bistro exterior | [ORCA entry](https://developer.nvidia.com/orca/amazon-lumberyard-bistro) lists Amazon Lumberyard and [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Local [attribution](../../public/assets/bistro/ATTRIBUTION.md) documents changes and includes the MIT conversion notices from [niagara_bistro](https://github.com/zeux/niagara_bistro/blob/master/LICENSE) and [Ludicon](https://github.com/Ludicon/bistro-gltf/blob/main/LICENSE). All seven [payloads](../../public/assets/bistro/metadata.json) passed size and SHA-256 checks. | Carry the complete attribution, license link, changes and source metadata. Credit the adapted scene in any figure showing this street. |
| Poly Haven assets | The [asset license](https://polyhaven.com/license) covers the HDRIs, textures and models under CC0. The [manifest](../../assets/manifest.json) lists 11 top-level assets. Resolving the two glTF files brings this to 19 unique local files, including buffers and maps. All references resolved. | Preserve the manifest. The 11 source digest fields are null. The check covers file closure and local identity. No comparison with newly downloaded provider bytes was performed. The license relates to assets, distinct from website material and API access. |
| Mountain road plan views | The [upstream license](https://github.com/bacinger/f1-circuits/blob/fda4a2f74728fa033c81ba8d3b628966a4a095d2/LICENSE.md) credits Tomislav Bacinger under MIT. The [local notice](../../public/assets/hills/NOTICE.txt) identifies both GeoJSON inputs, their revision and plan-view changes. The [upstream README](https://github.com/bacinger/f1-circuits/blob/fda4a2f74728fa033c81ba8d3b628966a4a095d2/README.md) cites an initial map source. | Keep the route notice, including for standalone derived route packages. The simulator supplies synthetic elevation, banking and surroundings. No original map imagery was identified in these assets. Source history beyond the upstream record remains unaudited. |
| Six carrier models | The [carrier pack](../../asset_packs/FMCW-carriers.zip) identifies original geometry. Six display files and six simulation files are present. The loader extracts the six simulation models. All 19 internal checksum entries passed. | Retain pack README, source and attribution. Confirm the rightsholder and the intended grant for the GLBs, embedded materials and preview images before a standalone asset release. |
| P02, W01 and C03 | The [scene pack](../../asset_packs/FMCW-scenes.zip) identifies procedurally generated geometry and three Poly Haven texture sets. All 12 internal checksum entries passed. The README and three generation or validation source files are covered by the outer archive digest only. | Retain the source, README and material credits. Obtain the same explicit asset grant as for the carriers. Neither ZIP contains a separate license file declaring the scope for all model and preview files. |
| Other procedural content | [T04](../../src/core/galleryT04.ts) and the [native CLI](../../cpp_core/cli/dataset.cpp) generate metric geometry from code. The [model loader](../../scripts/prepare_models.mjs) verifies packed inputs. | Keep the project notice. Apply the corresponding texture or model entry whenever a procedural site references one of the above assets. |

Both ZIPs passed their [outer SHA-256 checks](../../asset_packs/SHA256SUMS) and CRC tests. The full article uses [six recorded browser captures](plates/manifest.json) from a local compatibility build. The capture manifest identifies urban, mountain and tunnel views. Preserve the originals, credit the plan-view source for the mountain panel and retain package notices. The manifest records an internal capture host. Refer readers to [the interactive site](https://hsief.github.io/FMCW-simulator/) or the archived application.

## Browser, native and external dependencies

The following component versions come from [bun.lock](../../bun.lock). The local compatibility build uses other versions. Final browser packages should carry the notices from the **actual installed packages**, including embedded notices for third-party contributions.

| Distribution | Terms and evidence | Check before release |
|---|---|---|
| Browser runtime | [React and React DOM](https://github.com/facebook/react/blob/main/LICENSE) 19.3.1 and Scheduler 0.28.0, [Three.js](https://github.com/mrdoob/three.js/blob/dev/LICENSE) 0.187.0, [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh/blob/master/LICENSE) 0.10.1 and [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss/blob/main/LICENSE) 4.3.5 use MIT. [Rapier JS](https://github.com/dimforge/rapier.js/blob/master/LICENSE) 0.21.0 uses Apache 2.0. [Lucide](https://github.com/lucide-icons/lucide/blob/main/LICENSE) React 0.546.0 carries ISC and Feather-derived MIT terms. | [Collect versioned notices](../../scripts/web_notices.py), preserve emitted legal files, and check the actual import graph after dependency changes. Audit transitive Rust components separately before independently repackaging Rapier WASM. |
| Windows candidate | The [packager](../../scripts/package_verified.py) checks eight versioned browser notice categories, scene attribution files and both pack READMEs. The [build](../../.github/workflows/verified-win.yml) uses Eigen 3.4.0 and excludes test binaries. | Retain the included Eigen sources and seven COPYING files. Microsoft runtime installation is external. The GoogleTest notice discussed for the earlier SDK in [resources](../RESOURCES.md) does not describe this smaller kit. |
| Standalone web archive | The original RC1 pipeline did not explicitly collect all versioned texts before packaging. The [integrated workflow change](https://github.com/Hsief/FMCW-simulator/commit/748c6d6) adds collection and byte comparison inside the ZIP. | Use the newly checked archive and its matching digest. This change does not modify files already attached to RC1. Recheck the final ZIP after copying it into any release. |
| Linux and WSL | The [packaging workflow](../../.github/workflows/next-validation.yml) includes project LICENSE and Ubuntu libeigen3-dev copyright information. [Eigen](https://gitlab.com/libeigen/eigen/-/blob/3.4.0/COPYING.README) includes MPL 2.0 and component-specific notices. [GoogleTest](https://github.com/google/googletest/blob/v1.15.2/LICENSE) is a test-time dependency under BSD terms. | Identify the exact distribution package revision, preserve the notices and provide corresponding Eigen source access for that build. Keep test dependencies out of runtime archives unless their own notices are included. |
| External estimators | [FMCW-LIO package.xml](https://github.com/IMRL/FMCW-LIO/blob/5c21d1bef29a63946c2ef556dc0882fb7868c57e/package.xml) declares MIT. No separate top-level license was found at this revision. [Livox driver](https://github.com/Livox-SDK/livox_ros_driver/blob/3d240d5666129e1a3052e78ee8487a04b08fdda3/LICENSE.txt) lists specific covered components. [KISS-ICP v1.3.0](https://github.com/PRBonn/kiss-icp/blob/v1.3.0/LICENSE) has an MIT notice. | The [workflow](../../.github/workflows/long-pairs.yml) obtains these separately. Distribute adapter code, input identifiers and result records. Keep ROS images, third-party source trees, wheels, models and compiled estimator binaries outside the simulator package. |
| Python and publishing tools | Python scientific packages and TeX are installed separately. The paper workflow compiles source and figures. | Supply version information and install instructions. Keep the typesetting system and font installers external. Check embedding terms for any replacement fonts. |

## Research files and release decision

Use the [provider instructions](https://github.com/utiasASRL/pyboreas/blob/8e100ff82ecd4992511da61b016398dbd230f205/DATA_RT_REFERENCE.md) and [Boreas Road Trip publication](https://doi.org/10.1177/02783649261479362). Access through the provider or its public bucket does not establish a blanket redistribution grant. Keep original scans, provider reference data, fitted donor banks, pointwise residuals and frame-level loss caches out of the public archives. The [public results](../p0/README.md) are aggregate statistics on recorded rays and simulated treatments. Label pure synthetic samples separately from any samples resynthesized with recorded residuals.

The source checks establish provenance and file identity for the listed inputs. The stand-alone model grant, full transitive runtime notice review, corresponding source access for the final Linux build and verification of the exact final archives remain release checks. A future formal release should record the authors' asset confirmation and keep a copy of the installed component notices alongside the manifest. The [historical candidate source](https://github.com/Hsief/FMCW-simulator/tree/7376dd87c1acb0fa507dc287caf0e49adbe332cc) is a separate fixed source revision. Follow [the stable release notes](../RELEASE-v1.0.0.md) for the current distribution.

## Repeat the source checks

Run from the repository root with Python 3.11 or later. The check needs only the standard library and the source checkout.

~~~python
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile
import json

def verify(data, digest):
    if sha256(data).hexdigest() != digest:
        raise ValueError(digest)

packs = Path("asset_packs")
for line in (packs/"SHA256SUMS").read_text().splitlines():
    digest, name = line.split(maxsplit=1)
    path = packs/name
    verify(path.read_bytes(), digest)
    with ZipFile(path) as z:
        if z.testzip() is not None:
            raise ValueError(name)
        root = path.stem.split("-")[-1] + "/"
        entries = z.read(root+"SHA256SUMS").decode().splitlines()
        for row in entries:
            digest, member = row.split(maxsplit=1)
            verify(z.read(root+member), digest)
        print(name, len(entries))

base = Path("public/assets/bistro")
files = json.loads((base/"metadata.json").read_text(encoding="utf8"))["files"]
for item in files:
    data = (base/item["filename"]).read_bytes()
    verify(data, item["sha256"])
    if item["bytes"] != len(data):
        raise ValueError(item["filename"])
print("Bistro", len(files))

assets = json.loads(Path("assets/manifest.json").read_text(encoding="utf8"))
cache = Path(assets["cacheDirectory"])
paths = {cache/a["file"] for a in assets["assets"]}
for p in list(paths):
    if p.suffix == ".gltf":
        g = json.loads(p.read_text(encoding="utf8"))
        paths.update(p.parent/e["uri"] for k in ("buffers", "images") for e in g[k])
if paths != {p for p in cache.rglob("*") if p.is_file()}:
    raise ValueError("cache closure")
print("Poly Haven", len(assets["assets"]), len(paths))

base = Path("docs/paper/plates")
shots = json.loads((base/"manifest.json").read_text(encoding="utf8"))["shots"]
for key, shot in shots.items():
    verify((base/(key+".jpg")).read_bytes(), shot["hash"])
print("Captures", len(shots))
~~~
