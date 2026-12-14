# Sensor Designer & FMCW Signal Workbench

**Configuration sequence.** Select FMCW or ToF, set rate, field of view, sampling and mounting, then click **Apply to 3D Simulation**. Record those settings with the experiment. A chip waveform example is a separate calculation; changing its display does not by itself establish the output properties of a commercial device.

The **Sensors** workspace lets you design, visualize, inspect, and apply custom 4D FMCW or conventional ToF LiDAR configurations directly to the live 3D simulation.

## Sensor Presets (`Approximate Model` Policy)

FMCW-Sim includes **14 built-in presets** spanning automotive FMCW, spinning multi-beam, solid-state MEMS, Risley non-repetitive, and aerial UAV scanners.

> **Scientific Honesty Notice:** Commercial-inspired presets (such as *Aeva-Style FMCW*, *Ouster-Style OS1*, *Hesai-Style Pandar*, *Livox Avia-Style*, and *Livox MID-360-Style*) are explicitly tagged **`isApproximateModel: true`** (`Approximate Model`). They approximate publicly documented FOV, channel geometry, and scan topology for research experimentation and do not claim exact proprietary firmware replication.

### FMCW vs. ToF Modality Enforcement

- **FMCW (`modality: 'fmcw'`, 1550 nm):** Computes exact per-point radial Doppler velocity $v_r = \mathbf{u} \cdot (\mathbf{v}_{\text{target}} - \mathbf{v}_{\text{ego}})$ plus configurable Doppler Gaussian noise and outlier rate.
- **ToF (`modality: 'tof'`, 905 nm):** Strictly outputs `doppler = 0.0 m/s` on every return. FMCW-Sim never fabricates velocity channels for ToF hardware.

## Point-Rate Budget Accounting

The scan engine strictly enforces:

$$\text{Points / Second} = \text{Points / Frame} \times \text{Frame Rate (Hz)}$$

FMCW-Sim **never silently decimates rays** when a high-density configuration exceeds real-time browser compute budgets. Instead, the **Budget Monitor** displays exact `Rays / Frame`, `Point Rate (pts/s)`, `FOV Coverage`, and an explicit warning when a profile is better suited for step-by-step offline capture rather than 60 FPS live driving.

## Optical Material Reflectivity (1550 nm vs. 905 nm)

LiDAR intensity is decoupled from visual RGB albedo. Each scene object carries a `LidarMaterialClass` mapped to wavelength-specific reflectance tables (`src/core/sensor.ts`), combined with incidence-angle cosine attenuation and range falloff:

| Material Class | Typical 1550 nm (FMCW) Reflectance | Typical 905 nm (ToF) Reflectance |
|---|---|---|
| `asphalt` | Low (~0.10–0.15) | Low (~0.12–0.18) |
| `concrete` | Medium (~0.35) | Medium (~0.40) |
| `brick` | Medium (~0.40) | Medium (~0.45) |
| `glass` | Specular / grazing dropout | Specular / grazing dropout |
| `painted_metal` | Medium-High (~0.55) | Medium-High (~0.60) |
| `vegetation` | Medium (~0.30, moisture-sensitive) | High (~0.55, NIR foliage peak) |
| `retro_sign` | High (~0.90+) | High (~0.90+) |
| `human_clothing` | Medium (~0.35) | Medium (~0.40) |

## Noise, Motion Distortion & Multi-IMU Parameters

Configure realistic sensor impairments before clicking **Apply to 3D Simulation**:

- **Range & Doppler Noise:** Independent Gaussian $\sigma_r$ (m), $\sigma_v$ (m/s), random dropout probability, and outlier injection rate.
- **Intra-Frame Rolling Shutter:** Every ray carries an exact `int64` nanosecond firing offset; moving ego carriers and dynamic traffic are evaluated at each ray's timestamp to produce genuine motion skew.
- **IMU Simulation:** Configurable sample rate (e.g., 200 Hz), accelerometer & gyroscope white noise, bias instability / random walk, and 6-DOF LiDAR-IMU extrinsic lever arm + time offset.

## Single-Echo FMCW Chirp & Radix-2 FFT Workbench

At the bottom of the **Sensors** panel, the **FMCW Signal Workbench** (`src/core/fmcwSignal.ts`) simulates coherent triangular up-chirp / down-chirp beat waveforms for a selected target range $R$ and radial velocity $v_r$:

- Configurable **Wavelength** ($\lambda = 1550\,\text{nm}$), **Chirp Bandwidth** $B$ (GHz), **Chirp Duration** $T_c$ ($\mu\text{s}$), **ADC Sample Rate** (MHz), **FFT Size** (Radix-2), and **SNR** (dB).
- Visualizes the time-domain beat signal and frequency-domain up/down-chirp FFT peaks ($f_{\text{up}}, f_{\text{down}}$), demonstrating exact algebraic decoupling of range $R$ and Doppler velocity $v_r$.
- *Scope note:* The waveform FFT runs on single/selected echoes for signal-level inspection rather than per-ray full-frame ADC synthesis.

## Importing & Exporting Profiles

Click **Export JSON** to download your complete `FmcwLidarConfig` (including custom scan parameters and signal config) for version control, or **Import JSON** to restore a saved sensor profile.
