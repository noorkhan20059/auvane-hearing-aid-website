/**
 * Procedural ambient chord synthesizer using the Web Audio API.
 * Five oscillators at 110, 164.81, 220.6, 277.18 and 329.63 Hz
 * through a low-pass filter (760 Hz default, 420 cafe, 1900 music).
 */

export type RoomMode = 'room' | 'cafe' | 'music';

const FREQUENCIES = [110, 164.81, 220.6, 277.18, 329.63];
const FILTER_CUTOFF: Record<RoomMode, number> = {
  room: 760,
  cafe: 420,
  music: 1900,
};

export class AuvaneAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private analyser: AnalyserNode | null = null;
  private dataArray: Uint8Array<ArrayBuffer> | null = null;
  private oscillators: OscillatorNode[] = [];
  private isOn = false;
  private volumeStep = 3; // 1..5, starts at 3
  private mode: RoomMode = 'room';
  private level = 0;
  private pausedByVisibility = false;

  private ensureContext(): boolean {
    if (this.ctx) return true;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return false;

    const ctx = new AudioCtx();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = FILTER_CUTOFF[this.mode];
    filter.Q.value = 0.7;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    const dataArray = new Uint8Array(analyser.frequencyBinCount);

    filter.connect(masterGain);
    masterGain.connect(analyser);
    analyser.connect(ctx.destination);

    const oscs: OscillatorNode[] = [];
    FREQUENCIES.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = freq;
      oscGain.gain.value = idx === 0 ? 0.24 : 0.14;
      osc.connect(oscGain);
      oscGain.connect(filter);
      osc.start();
      oscs.push(osc);
    });

    this.ctx = ctx;
    this.filter = filter;
    this.masterGain = masterGain;
    this.analyser = analyser;
    this.dataArray = dataArray;
    this.oscillators = oscs;
    return true;
  }

  private targetGain(): number {
    // Soft ambient level scaled by volume step 1..5
    return (this.volumeStep / 5) * 0.16;
  }

  toggle(): boolean {
    this.setEnabled(!this.isOn);
    return this.isOn;
  }

  setEnabled(on: boolean): void {
    this.isOn = on;
    if (on) {
      if (!this.ensureContext() || !this.ctx || !this.masterGain) {
        this.isOn = false;
        return;
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(this.targetGain(), now + 1.0);
    } else if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(0, now + 0.65);
    }
  }

  setVolumeStep(step: number): void {
    this.volumeStep = Math.max(1, Math.min(5, Math.round(step)));
    if (this.isOn && this.ctx && this.masterGain && !this.pausedByVisibility) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.targetGain(), now, 0.12);
    }
  }

  setMode(mode: RoomMode): void {
    this.mode = mode;
    if (this.ctx && this.filter) {
      const now = this.ctx.currentTime;
      this.filter.frequency.cancelScheduledValues(now);
      this.filter.frequency.setTargetAtTime(FILTER_CUTOFF[mode], now, 0.25);
    }
  }

  handleVisibilityChange(hidden: boolean): void {
    this.pausedByVisibility = hidden;
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (hidden) {
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0, now, 0.1);
    } else if (this.isOn) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.targetGain(), now, 0.35);
    }
  }

  getEnabled(): boolean {
    return this.isOn;
  }

  getLevel(dt: number): number {
    let raw = 0;
    if (this.isOn && !this.pausedByVisibility && this.analyser && this.dataArray) {
      this.analyser.getByteTimeDomainData(this.dataArray);
      let sum = 0;
      for (let i = 0; i < this.dataArray.length; i++) {
        const v = (this.dataArray[i] - 128) / 128;
        sum += v * v;
      }
      raw = Math.min(1, Math.sqrt(sum / this.dataArray.length) * 6.5);
    }
    const rate = 1 - Math.exp(-8 * dt);
    this.level += (raw - this.level) * rate;
    return this.level;
  }

  dispose(): void {
    this.oscillators.forEach((o) => {
      try {
        o.stop();
        o.disconnect();
      } catch {
        // already stopped
      }
    });
    this.oscillators = [];
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
