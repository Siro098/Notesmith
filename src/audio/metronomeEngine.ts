import { TimeSignature } from '../types';

export type MetronomeSound = 'wood' | 'digital' | 'mute';

export interface MetronomeState {
  isPlaying: boolean;
  bpm: number;
  timeSignature: TimeSignature;
  sound: MetronomeSound;
  subdivideEighths: boolean;
  currentBeat: number; // 0-based index of current beat, -1 when stopped
  beatsPerBar: number;
}

type Listener = (state: MetronomeState) => void;

function getBeatsPerBar(ts: TimeSignature): number {
  switch (ts) {
    case '4/4':
      return 4;
    case '3/4':
      return 3;
    case '2/4':
    case '2/2':
      return 2;
    case '6/8':
      return 6;
    case '5/4':
      return 5;
    case '1/4':
      return 1;
  }
}

export class MetronomeEngine {
  private audioCtx: AudioContext | null = null;
  private isPlaying = false;
  private bpm = 120;
  private timeSignature: TimeSignature = '4/4';
  private sound: MetronomeSound = 'wood';
  private subdivideEighths = false;

  private currentStep = 0;
  private currentBeat = -1;
  private nextNoteTime = 0;
  private timerId: number | null = null;
  private visualTimers: number[] = [];

  private readonly lookaheadMs = 25;
  private readonly scheduleAheadSec = 0.1;

  private tapTimes: number[] = [];
  private listeners = new Set<Listener>();

  public getState(): MetronomeState {
    return {
      isPlaying: this.isPlaying,
      bpm: this.bpm,
      timeSignature: this.timeSignature,
      sound: this.sound,
      subdivideEighths: this.subdivideEighths,
      currentBeat: this.currentBeat,
      beatsPerBar: getBeatsPerBar(this.timeSignature),
    };
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snapshot = this.getState();
    this.listeners.forEach((l) => l(snapshot));
  }

  public setBpm(bpm: number): void {
    const clamped = Math.max(30, Math.min(260, Math.round(bpm)));
    if (clamped !== this.bpm) {
      this.bpm = clamped;
      this.emit();
    }
  }

  public setTimeSignature(ts: TimeSignature): void {
    this.timeSignature = ts;
    this.currentStep = 0;
    this.emit();
  }

  public setSound(sound: MetronomeSound): void {
    this.sound = sound;
    this.emit();
  }

  public setSubdivideEighths(subdivide: boolean): void {
    this.subdivideEighths = subdivide;
    this.currentStep = 0;
    this.emit();
  }

  public applyScoreSettings(bpm?: number, ts?: TimeSignature): void {
    if (bpm && bpm >= 30 && bpm <= 260) {
      this.bpm = Math.round(bpm);
    }
    if (ts) {
      this.timeSignature = ts;
      this.currentStep = 0;
    }
    this.emit();
  }

  public tap(): number {
    const now = performance.now();
    // Reset tap history if pause > 2.2 seconds
    if (this.tapTimes.length > 0 && now - this.tapTimes[this.tapTimes.length - 1] > 2200) {
      this.tapTimes = [];
    }
    this.tapTimes.push(now);
    if (this.tapTimes.length > 5) {
      this.tapTimes.shift();
    }
    if (this.tapTimes.length >= 2) {
      let totalInterval = 0;
      for (let i = 1; i < this.tapTimes.length; i++) {
        totalInterval += this.tapTimes[i] - this.tapTimes[i - 1];
      }
      const avgMs = totalInterval / (this.tapTimes.length - 1);
      const calculatedBpm = Math.round(60000 / avgMs);
      this.setBpm(calculatedBpm);
    }
    return this.bpm;
  }

  public toggle(): void {
    if (this.isPlaying) {
      this.stop();
    } else {
      this.start();
    }
  }

  public start(): void {
    if (this.isPlaying) return;

    if (!this.audioCtx) {
      const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioContextClass();
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }

    this.isPlaying = true;
    this.currentStep = 0;
    this.nextNoteTime = this.audioCtx.currentTime + 0.04;

    this.timerId = window.setInterval(() => this.scheduler(), this.lookaheadMs);
    this.emit();
  }

  public stop(): void {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    for (const id of this.visualTimers) {
      window.clearTimeout(id);
    }
    this.visualTimers = [];
    this.currentBeat = -1;
    this.emit();
  }

  private scheduler(): void {
    if (!this.audioCtx) return;
    while (this.nextNoteTime < this.audioCtx.currentTime + this.scheduleAheadSec) {
      this.scheduleStep(this.currentStep, this.nextNoteTime);
      this.advanceStep();
    }
  }

  private advanceStep(): void {
    const beatsPerBar = getBeatsPerBar(this.timeSignature);
    const stepsPerBeat = this.subdivideEighths && this.timeSignature !== '6/8' ? 2 : 1;
    const secondsPerBeat = 60.0 / this.bpm;
    this.nextNoteTime += secondsPerBeat / stepsPerBeat;
    this.currentStep = (this.currentStep + 1) % (beatsPerBar * stepsPerBeat);
  }

  private scheduleStep(stepIndex: number, time: number): void {
    if (!this.audioCtx) return;

    const stepsPerBeat = this.subdivideEighths && this.timeSignature !== '6/8' ? 2 : 1;
    const isMainBeat = stepIndex % stepsPerBeat === 0;
    const beatIndex = Math.floor(stepIndex / stepsPerBeat);

    const isPrimaryAccent = isMainBeat && beatIndex === 0 && this.timeSignature !== '1/4';
    const isSecondaryAccent =
      isMainBeat && this.timeSignature === '6/8' && beatIndex === 3;

    if (this.sound !== 'mute') {
      this.playClick(time, isPrimaryAccent, isSecondaryAccent, !isMainBeat);
    }

    if (isMainBeat) {
      const delayMs = Math.max(0, (time - this.audioCtx.currentTime) * 1000);
      const tId = window.setTimeout(() => {
        if (!this.isPlaying) return;
        this.currentBeat = beatIndex;
        this.emit();
      }, delayMs);
      this.visualTimers.push(tId);
      if (this.visualTimers.length > 16) {
        this.visualTimers.shift();
      }
    }
  }

  private playClick(
    time: number,
    isPrimary: boolean,
    isSecondary: boolean,
    isSubdivision: boolean
  ): void {
    if (!this.audioCtx) return;
    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    if (this.sound === 'wood') {
      osc.type = 'triangle';
      const baseFreq = isPrimary ? 1180 : isSecondary ? 920 : isSubdivision ? 620 : 780;
      osc.frequency.setValueAtTime(baseFreq, time);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.45, time + 0.035);

      const peakGain = isPrimary ? 0.95 : isSecondary ? 0.7 : isSubdivision ? 0.28 : 0.6;
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(peakGain, time + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.042);

      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start(time);
      osc.stop(time + 0.045);
    } else {
      osc.type = 'sine';
      const freq = isPrimary ? 1567.98 : isSecondary ? 1174.66 : isSubdivision ? 783.99 : 1046.5;
      osc.frequency.setValueAtTime(freq, time);

      const peakGain = isPrimary ? 0.75 : isSecondary ? 0.5 : isSubdivision ? 0.22 : 0.45;
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(peakGain, time + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.055);

      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start(time);
      osc.stop(time + 0.06);
    }
  }
}

export const metronome = new MetronomeEngine();
