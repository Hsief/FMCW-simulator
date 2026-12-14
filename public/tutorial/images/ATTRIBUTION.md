# Amazon Lumberyard Bistro — exterior web derivative

**Amazon Lumberyard**, *Amazon Lumberyard Bistro, Open Research Content Archive (ORCA)*, July 2017.
[Original asset and requested citation](https://developer.nvidia.com/orca/amazon-lumberyard-bistro). The underlying scene is licensed under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).

Geometry source: [Arseny Kapoulkine / zeux/niagara_bistro](https://github.com/zeux/niagara_bistro) (bistro.gltf and bistro.bin, ultimately [NVIDIA RTXDI Assets](https://github.com/NVIDIA-RTX/RTXDI-Assets)).
PBR material/texture source: [Ludicon LLC / bistro-gltf](https://github.com/Ludicon/bistro-gltf) (bistro-avif.glb). The AVIF derivative's geometry was not used. Source file digests are in metadata.json.

Changes for FMCW simulator: exterior selection; removal of interior and small decorative props, cameras, lights and animation; mesh simplification and batching by material; baking world transforms; conversion and resizing of AVIF maps to WebP; multi-buffer glTF packing; Y-up to Z-up conversion and a 0.205 m road datum adjustment in the loader. An undecodable AVIF scooter albedo map was replaced by three explicit base colors for the body, rim, and tire. These are synthetic scene assets, not measured sensor data. The simulation's material reflectivity is a configurable approximation. No endorsement by the creators is implied.

The adapted scene remains available under CC BY 4.0. The simulator source-code license does not replace the scene license. Retain the following additional notices from the upstream conversions.

## NVIDIA GameWorks / niagara_bistro

MIT License

Copyright (c) 2023 NVIDIA GameWorks

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


## Ludicon LLC

MIT License

Copyright (c) 2026 Ludicon LLC

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
