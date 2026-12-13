import { VehicleSpec } from '../types/game';

/**
 * Pure Web Audio API synthesizer for dynamic engine RPM, tire screech, and nitro boost.
 * Supports distinct engine pitch & harmonic profiles per vehicle spec.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  private oscPrimary: OscillatorNode | null = null;
  private oscSecondary: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;

  private nitroGain: GainNode | null = null;
  private nitroFilter: BiquadFilterNode | null = null;

  private initialized = false;
  private muted = false;
  private active = false;

  public init(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.35;
    master.connect(ctx.destination);
    this.masterGain = master;

    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 380;
    engineFilter.Q.value = 2.4;

    const engineGain = ctx.createGain();
    engineGain.gain.value = 0.0;

    engineFilter.connect(engineGain);
    engineGain.connect(master);

    const oscPrimary = ctx.createOscillator();
    oscPrimary.type = 'sawtooth';
    oscPrimary.frequency.value = 65;

    const oscSecondary = ctx.createOscillator();
    oscSecondary.type = 'triangle';
    oscSecondary.frequency.value = 130;

    const oscSub = ctx.createOscillator();
    oscSub.type = 'sine';
    oscSub.frequency.value = 32.5;

    const pGain = ctx.createGain();
    pGain.gain.value = 0.45;
    const sGain = ctx.createGain();
    sGain.gain.value = 0.35;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.3;

    oscPrimary.connect(pGain);
    oscSecondary.connect(sGain);
    oscSub.connect(subGain);

    pGain.connect(engineFilter);
    sGain.connect(engineFilter);
    subGain.connect(engineFilter);

    oscPrimary.start();
    oscSecondary.start();
    oscSub.start();

    this.oscPrimary = oscPrimary;
    this.oscSecondary = oscSecondary;
    this.oscSub = oscSub;
    this.engineFilter = engineFilter;
    this.engineGain = engineGain;

    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const screechSource = ctx.createBufferSource();
    screechSource.buffer = noiseBuffer;
    screechSource.loop = true;

    const screechFilter = ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.value = 1350;
    screechFilter.Q.value = 5.5;

    const screechGain = ctx.createGain();
    screechGain.gain.value = 0;

    screechSource.connect(screechFilter);
    screechFilter.connect(screechGain);
    screechGain.connect(master);
    screechSource.start();

    this.screechFilter = screechFilter;
    this.screechGain = screechGain;

    const nitroSource = ctx.createBufferSource();
    nitroSource.buffer = noiseBuffer;
    nitroSource.loop = true;

    const nitroFilter = ctx.createBiquadFilter();
    nitroFilter.type = 'bandpass';
    nitroFilter.frequency.value = 780;
    nitroFilter.Q.value = 1.6;

    const nitroGain = ctx.createGain();
    nitroGain.gain.value = 0;

    nitroSource.connect(nitroFilter);
    nitroFilter.connect(nitroGain);
    nitroGain.connect(master);
    nitroSource.start();

    this.nitroFilter = nitroFilter;
    this.nitroGain = nitroGain;

    this.initialized = true;
  }

  public setActive(active: boolean): void {
    this.active = active;
    if (!this.ctx || !this.engineGain || !this.screechGain || !this.nitroGain) return;
    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.screechGain.gain.setTargetAtTime(0, now, 0.05);
      this.nitroGain.gain.setTargetAtTime(0, now, 0.05);
    } else if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.35, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public update(params: {
    vehicleSpec: VehicleSpec;
    rpm: number;
    throttle: number;
    slipIntensity: number;
    isBoosting: boolean;
    speedKmh: number;
  }): void {
    if (!this.initialized || !this.active || !this.ctx) return;

    const now = this.ctx.currentTime;
    const rpm = Math.max(0.08, Math.min(1.05, params.rpm));
    const { baseFreqMin, baseFreqMax, harmonicRatio, cutoffMax } = params.vehicleSpec.audio;

    const primaryFreq = baseFreqMin + rpm * (baseFreqMax - baseFreqMin) + (params.isBoosting ? 24 : 0);

    this.oscPrimary?.frequency.setTargetAtTime(primaryFreq, now, 0.03);
    this.oscSecondary?.frequency.setTargetAtTime(primaryFreq * harmonicRatio, now, 0.03);
    this.oscSub?.frequency.setTargetAtTime(primaryFreq * 0.5, now, 0.03);

    const filterCutoff = 320 + rpm * cutoffMax + params.throttle * 420;
    this.engineFilter?.frequency.setTargetAtTime(filterCutoff, now, 0.04);

    const engineVol = 0.14 + rpm * 0.14 + params.throttle * 0.08;
    this.engineGain?.gain.setTargetAtTime(engineVol, now, 0.05);

    const screechAmount =
      params.speedKmh > 18 ? Math.min(1, Math.max(0, params.slipIntensity)) : 0;
    const screechPitch = 1150 + screechAmount * 520 + Math.min(400, params.speedKmh * 1.4);
    this.screechFilter?.frequency.setTargetAtTime(screechPitch, now, 0.03);
    this.screechGain?.gain.setTargetAtTime(screechAmount * 0.22, now, 0.04);

    const nitroVol = params.isBoosting ? 0.26 : 0;
    this.nitroFilter?.frequency.setTargetAtTime(
      params.isBoosting ? 900 + rpm * 700 : 600,
      now,
      0.05
    );
    this.nitroGain?.gain.setTargetAtTime(nitroVol, now, 0.05);
  }
}

export const soundEngine = new SoundEngine();
