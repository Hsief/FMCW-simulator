/**
 * Signal-Level FMCW LiDAR Baseband Simulator (Single / Selected Echo Model).
 *
 * Scope transparency (scientific honesty):
 * - Models coherent triangular up-chirp / down-chirp linear frequency modulation (LFM),
 *   de-chirped baseband beat signals, range-Doppler coupling, ADC sampling, Hann windowing,
 *   real Radix-2 FFT magnitude spectrum, and parabolic peak estimation for a single/selected
 *   echo (e.g. target inspection in Sensor Designer).
 * - Does NOT claim full-scene coherent optical wave propagation or speckle interferometry
 *   across all rays in real time.
 */

import { SeededRandom } from './math';
import type { DopplerSignConvention, FmcwSignalConfig } from './types';

const SPEED_OF_LIGHT = 299_792_458; // m/s

export interface FmcwEchoSpectrumResult {
  trueRangeM: number;
  trueRadialVelocityMps: number;
  chirpSlopeHzPerSec: number;
  trueRangeBeatMHz: number;
  trueDopplerShiftMHz: number;
  expectedUpBeatMHz: number;
  expectedDownBeatMHz: number;
  maxNyquistRangeM: number;
  maxUnambiguousDopplerMps: number;
  rangeResolutionM: number;
  velocityResolutionMps: number;
  /** Time-domain ADC waveforms (normalized) */
  timeAxisUs: number[];
  upChirpBeatSignal: number[];
  downChirpBeatSignal: number[];
  /** Frequency-domain FFT spectra [0 .. fs/2] */
  freqAxisMHz: number[];
  upSpectrumDb: number[];
  downSpectrumDb: number[];
  /** Peak-estimated values from FFT */
  estimatedUpBeatMHz: number;
  estimatedDownBeatMHz: number;
  estimatedRangeM: number;
  estimatedRadialVelocityMps: number;
  rangeErrorM: number;
  velocityErrorMps: number;
}

/** Iterative in-place Cooley-Tukey Radix-2 FFT (real input -> magnitude spectrum for bins 0..N/2) */
export function computeRadix2FftMagnitude(signal: Float64Array): Float64Array {
  const n = signal.length;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = signal[i];

  // Bit-reversal permutation
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  // Butterfly stages
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const stepAngle = (-2 * Math.PI) / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const angle = stepAngle * k;
        const wr = Math.cos(angle);
        const wi = Math.sin(angle);
        const i0 = start + k;
        const i1 = i0 + half;
        const tRe = wr * re[i1] - wi * im[i1];
        const tIm = wr * im[i1] + wi * re[i1];
        re[i1] = re[i0] - tRe;
        im[i1] = im[i0] - tIm;
        re[i0] += tRe;
        im[i0] += tIm;
      }
    }
  }

  const halfBins = (n >> 1) + 1;
  const mag = new Float64Array(halfBins);
  const scale = 2.0 / n;
  for (let k = 0; k < halfBins; k++) {
    mag[k] = Math.hypot(re[k], im[k]) * scale;
  }
  return mag;
}

/** Parabolic interpolation around FFT peak bin for sub-bin frequency estimation */
function estimatePeakFrequencyHz(mag: Float64Array, sampleRateHz: number, fftSize: number): number {
  let bestIdx = 1;
  let bestVal = -1;
  for (let k = 1; k < mag.length - 1; k++) {
    if (mag[k] > bestVal) {
      bestVal = mag[k];
      bestIdx = k;
    }
  }
  const y0 = Math.log(Math.max(1e-12, mag[bestIdx - 1]));
  const y1 = Math.log(Math.max(1e-12, mag[bestIdx]));
  const y2 = Math.log(Math.max(1e-12, mag[bestIdx + 1]));
  const denom = y0 - 2 * y1 + y2;
  const delta = Math.abs(denom) > 1e-12 ? Math.max(-0.5, Math.min(0.5, 0.5 * (y0 - y2) / denom)) : 0;
  return ((bestIdx + delta) * sampleRateHz) / fftSize;
}

/**
 * Simulate triangular up-chirp / down-chirp FMCW baseband signals, ADC sampling,
 * Radix-2 FFT spectra, and range-Doppler decoupling for a single target echo.
 */
export function simulateFmcwEchoSignal(params: {
  rangeM: number;
  radialVelocityMps: number;
  config: FmcwSignalConfig;
  dopplerSignConvention?: DopplerSignConvention;
  seed?: number;
}): FmcwEchoSpectrumResult {
  const { rangeM, radialVelocityMps, config, dopplerSignConvention = 'approaching_negative', seed = 2026 } = params;
  const rng = new SeededRandom(seed);

  const lambdaM = Math.max(800, config.wavelengthNm) * 1e-9;
  const bandwidthHz = Math.max(0.05, config.chirpBandwidthGHz) * 1e9;
  const chirpDurationSec = Math.max(1.0, config.chirpDurationUs) * 1e-6;
  const slope = bandwidthHz / chirpDurationSec; // Hz / s

  // Ensure FFT size is a clean power of 2 in [64, 2048]
  const rawPow = Math.round(Math.log2(Math.max(64, Math.min(2048, config.fftSize || 256))));
  const fftSize = 1 << rawPow;
  const sampleRateHz = Math.max(10, config.adcSampleRateMHz) * 1e6;
  const dt = 1 / sampleRateHz;

  // True beat frequencies:
  // Range delay beat f_R = 2 * S * R / c
  // Optical Doppler shift f_D = -2 * v_r / lambda (for approaching_negative: receding +v decreases return freq)
  const signMult = dopplerSignConvention === 'approaching_positive' ? 1 : -1;
  const fRangeHz = (2 * slope * Math.max(0.1, rangeM)) / SPEED_OF_LIGHT;
  const fDopplerHz = (2 * signMult * radialVelocityMps) / lambdaM;

  // Triangular chirp coupling:
  //   f_up   = |f_R - f_D|  (up-chirp mixes tx increasing freq with rx shifted by +f_D)
  //   f_down = |f_R + f_D|  (down-chirp mixes tx decreasing freq with rx shifted by +f_D)
  const fUpHz = Math.abs(fRangeHz - fDopplerHz);
  const fDownHz = Math.abs(fRangeHz + fDopplerHz);

  // Calibrated AWGN from SNR (signal amplitude = 1.0 -> signal power = 0.5)
  const snrLin = Math.pow(10, Math.max(-5, Math.min(60, config.snrDb)) / 10);
  const noiseStd = Math.sqrt(0.5 / Math.max(1e-4, snrLin));

  const upWindowed = new Float64Array(fftSize);
  const downWindowed = new Float64Array(fftSize);
  const timeAxisUs: number[] = [];
  const upChirpBeatSignal: number[] = [];
  const downChirpBeatSignal: number[] = [];

  const phiUp = rng.range(0, Math.PI * 2);
  const phiDown = rng.range(0, Math.PI * 2);

  for (let n = 0; n < fftSize; n++) {
    const t = n * dt;
    const wHann = 0.5 * (1 - Math.cos((2 * Math.PI * n) / (fftSize - 1)));
    const sUp = Math.cos(2 * Math.PI * fUpHz * t + phiUp) + rng.gaussian(0, noiseStd);
    const sDown = Math.cos(2 * Math.PI * fDownHz * t + phiDown) + rng.gaussian(0, noiseStd);
    upWindowed[n] = sUp * wHann;
    downWindowed[n] = sDown * wHann;

    // Keep first 96 samples for clean waveform visualization
    if (n < 96) {
      timeAxisUs.push(t * 1e6);
      upChirpBeatSignal.push(sUp);
      downChirpBeatSignal.push(sDown);
    }
  }

  const upMag = computeRadix2FftMagnitude(upWindowed);
  const downMag = computeRadix2FftMagnitude(downWindowed);

  const estUpHz = estimatePeakFrequencyHz(upMag, sampleRateHz, fftSize);
  const estDownHz = estimatePeakFrequencyHz(downMag, sampleRateHz, fftSize);

  // Decouple range & radial velocity from up/down peaks (valid when f_R > |f_D|)
  const estFRangeHz = 0.5 * (estUpHz + estDownHz);
  const estFDopplerHz = 0.5 * (estDownHz - estUpHz);
  const estimatedRangeM = (estFRangeHz * SPEED_OF_LIGHT) / (2 * slope);
  const estimatedRadialVelocityMps = (estFDopplerHz * lambdaM) / (2 * signMult);

  const freqAxisMHz: number[] = [];
  const upSpectrumDb: number[] = [];
  const downSpectrumDb: number[] = [];
  for (let k = 0; k < upMag.length; k++) {
    freqAxisMHz.push(((k * sampleRateHz) / fftSize) * 1e-6);
    upSpectrumDb.push(20 * Math.log10(Math.max(1e-6, upMag[k])));
    downSpectrumDb.push(20 * Math.log10(Math.max(1e-6, downMag[k])));
  }

  const nyquistHz = sampleRateHz * 0.5;
  const maxNyquistRangeM = (nyquistHz * SPEED_OF_LIGHT) / (2 * slope);
  const rangeResolutionM = SPEED_OF_LIGHT / (2 * bandwidthHz);
  const velocityResolutionMps = lambdaM / (4 * chirpDurationSec);
  const maxUnambiguousDopplerMps = (nyquistHz * 0.25 * lambdaM) / 2;

  return {
    trueRangeM: rangeM,
    trueRadialVelocityMps: radialVelocityMps,
    chirpSlopeHzPerSec: slope,
    trueRangeBeatMHz: fRangeHz * 1e-6,
    trueDopplerShiftMHz: fDopplerHz * 1e-6,
    expectedUpBeatMHz: fUpHz * 1e-6,
    expectedDownBeatMHz: fDownHz * 1e-6,
    maxNyquistRangeM,
    maxUnambiguousDopplerMps,
    rangeResolutionM,
    velocityResolutionMps,
    timeAxisUs,
    upChirpBeatSignal,
    downChirpBeatSignal,
    freqAxisMHz,
    upSpectrumDb,
    downSpectrumDb,
    estimatedUpBeatMHz: estUpHz * 1e-6,
    estimatedDownBeatMHz: estDownHz * 1e-6,
    estimatedRangeM,
    estimatedRadialVelocityMps,
    rangeErrorM: estimatedRangeM - rangeM,
    velocityErrorMps: estimatedRadialVelocityMps - radialVelocityMps,
  };
}
