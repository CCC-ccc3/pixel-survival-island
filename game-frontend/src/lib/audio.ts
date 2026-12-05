/**
 * 像素生存岛 · 程序化音频引擎
 * ------------------------------------------------------------
 * 不引入任何音频文件：BGM 与音效全部用 Web Audio API 现场合成，
 * 风格对齐像素游戏（chiptune 方波琶音 + 三角波和弦垫 + 轻噪声海浪）。
 *
 *   - BGM：12 秒 AudioBuffer，AudioBufferSourceNode(loop=true) 无缝循环；
 *   - SFX：OscillatorNode + 增益包络，点击 / 选择 / 受伤 / 成功 / 夜晚 / 三档结局；
 *   - 浏览器自动播放策略：首次 pointerdown / keydown 才 resume + 起播，且所有
 *     Promise 都 catch，绝不会把 NotAllowedError 抛到控制台；
 *   - 静音与音量写入 localStorage，刷新后保持。
 *
 * 之所以不用 mp3/wav：仓库里所有素材本来就是代码生成的，音频也走同一套思路，
 * 部署到 GitHub Pages 子路径时不必担心静态资源 404 或跨域。
 */

export type SfxName =
  | 'click'
  | 'select'
  | 'hurt'
  | 'success'
  | 'night'
  | 'ending_good'
  | 'ending_regret'
  | 'ending_bad';

export interface AudioSnapshot {
  muted: boolean;
  /** 0 – 1 */
  volume: number;
  ready: boolean;
  /** BGM 的 loop source 是否已成功启动（供自动化验收读取） */
  playing: boolean;
}

const STORAGE_KEY = 'psi-audio-v1';
const DEFAULT_VOLUME = 0.6;
/** BGM 相对总音量再压一档，避免盖住剧情提示音 */
const BGM_LEVEL = 0.38;
const BGM_SECONDS = 12;

/** SSR 首帧与客户端首帧必须完全一致，否则 useSyncExternalStore 会报 hydration 警告 */
const SERVER_SNAPSHOT: AudioSnapshot = {
  muted: false,
  volume: DEFAULT_VOLUME,
  ready: false,
  playing: false,
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_VOLUME;
  return Math.min(1, Math.max(0, value));
}

/** 小型线性同余随机：比 Math.random() 快，且每次生成的 BGM 完全一致 */
function makeRandom(): () => number {
  let seed = 20261205;
  return () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return (seed / 0x7fffffff) * 2 - 1;
  };
}

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private bgmSource: AudioBufferSourceNode | null = null;
  private bgmBuffer: AudioBuffer | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private snapshot: AudioSnapshot = { ...SERVER_SNAPSHOT };
  private listeners = new Set<() => void>();
  private lastSfx = new Map<SfxName, number>();

  /* --------------------------- useSyncExternalStore 接口 --------------------------- */

  getSnapshot = (): AudioSnapshot => this.snapshot;

  getServerSnapshot = (): AudioSnapshot => SERVER_SNAPSHOT;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private set(patch: Partial<AudioSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }

  private persist(): void {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ muted: this.snapshot.muted, volume: this.snapshot.volume }),
      );
    } catch {
      /* 隐私模式下 localStorage 不可用，忽略即可 */
    }
  }

  /** 客户端挂载后读取用户上次的设置 */
  hydrate(): void {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { muted?: unknown; volume?: unknown };
        this.set({
          muted: typeof saved.muted === 'boolean' ? saved.muted : this.snapshot.muted,
          volume: typeof saved.volume === 'number' ? clamp01(saved.volume) : this.snapshot.volume,
        });
      }
    } catch {
      /* 解析失败就用默认值 */
    }
    this.set({ ready: true });
  }

  /* --------------------------------- 初始化 --------------------------------- */

  private ensure(): boolean {
    if (typeof window === 'undefined') return false;
    if (this.ctx) return true;
    try {
      const Ctor =
        window.AudioContext ??
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return false;
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = this.snapshot.muted ? 0 : this.snapshot.volume;
      master.connect(ctx.destination);
      const bgmGain = ctx.createGain();
      bgmGain.gain.value = BGM_LEVEL;
      bgmGain.connect(master);
      this.ctx = ctx;
      this.master = master;
      this.bgmGain = bgmGain;
      this.bgmBuffer = this.buildBgm(ctx);
      this.noiseBuffer = this.buildNoise(ctx);
      return true;
    } catch {
      return false;
    }
  }

  /** 首次用户手势调用：唤醒 AudioContext 并开始循环 BGM（幂等） */
  unlock(): void {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      const pending = ctx.resume();
      if (pending && typeof pending.catch === 'function') pending.catch(() => {});
    }
    this.startBgm();
    this.applyMaster();
  }

  private startBgm(): void {
    if (!this.ctx || !this.bgmGain || !this.bgmBuffer || this.bgmSource) return;
    try {
      const source = this.ctx.createBufferSource();
      source.buffer = this.bgmBuffer;
      source.loop = true;
      source.connect(this.bgmGain);
      source.start(0);
      this.bgmSource = source;
      // 暴露给 UI / 端到端断言：证明 BGM 确实在循环，而不是静默降级成无声
      this.set({ playing: true });
    } catch {
      /* 某些无音频设备的环境会抛错，静默降级为无声 */
    }
  }

  private applyMaster(): void {
    if (!this.ctx || !this.master) return;
    try {
      const target = this.snapshot.muted ? 0 : this.snapshot.volume;
      this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    } catch {
      /* 忽略 */
    }
  }

  /* --------------------------------- 控制 --------------------------------- */

  toggleMute(): void {
    const muted = !this.snapshot.muted;
    this.set({ muted });
    this.persist();
    if (!muted) this.unlock();
    this.applyMaster();
  }

  setVolume(value: number): void {
    const volume = clamp01(value);
    this.set({ volume });
    this.persist();
    if (volume > 0 && this.snapshot.muted) this.set({ muted: false });
    this.applyMaster();
  }

  /* --------------------------------- 音效 --------------------------------- */

  playSfx(name: SfxName): void {
    if (this.snapshot.muted || this.snapshot.volume <= 0) return;
    // 全局点击委托会连发，同名音效 35ms 内只播一次
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const last = this.lastSfx.get(name) ?? -Infinity;
    if (now - last < 35) return;
    this.lastSfx.set(name, now);
    if (!this.ensure()) return;
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      this.renderSfx(name);
    } catch {
      /* 音频不是主流程，任何失败都不影响游戏 */
    }
  }

  private renderSfx(name: SfxName): void {
    switch (name) {
      case 'click':
        this.tone(820, 0.045, 'square', 0.055);
        this.tone(1240, 0.032, 'sine', 0.03, 0.018);
        break;
      case 'select':
        this.tone(523, 0.09, 'triangle', 0.09);
        this.tone(784, 0.12, 'triangle', 0.085, 0.07);
        break;
      case 'hurt':
        this.tone(190, 0.26, 'sawtooth', 0.13, 0, 72);
        this.burst(0.13, 0.07);
        break;
      case 'success':
        [523, 659, 784].forEach((f, i) => this.tone(f, 0.15, 'triangle', 0.08, i * 0.09));
        break;
      case 'night':
        [220, 277, 330].forEach((f) => this.tone(f, 0.72, 'sine', 0.035));
        break;
      case 'ending_good':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.55, 'triangle', 0.09, i * 0.13));
        break;
      case 'ending_regret':
        [440, 392, 330].forEach((f, i) => this.tone(f, 0.44, 'triangle', 0.075, i * 0.2));
        break;
      case 'ending_bad':
        [196, 165, 131].forEach((f, i) => this.tone(f, 0.62, 'sawtooth', 0.065, i * 0.22));
        this.burst(0.5, 0.045, 0.1);
        break;
    }
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType,
    gain: number,
    delay = 0,
    endFreq?: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(env);
    env.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  private burst(dur: number, gain: number, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuffer) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const env = ctx.createGain();
    env.gain.setValueAtTime(Math.max(0.0002, gain), t0);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(env);
    env.connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  /* ------------------------------- BGM 合成 ------------------------------- */

  private buildNoise(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const buf = ctx.createBuffer(1, Math.floor(sr * 0.6), sr);
    const data = buf.getChannelData(0);
    const rand = makeRandom();
    for (let i = 0; i < data.length; i += 1) data[i] = rand();
    return buf;
  }

  /**
   * 12 秒循环：Am → F → C → G，每 3 秒一个和弦。
   * 三层叠加：三角波和弦垫、方波琶音、正弦低音，再加 hi-hat 与缓慢起伏的海浪底噪。
   * 首尾 20ms 淡入淡出，保证 loop 接点不爆音。
   */
  private buildBgm(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const buf = ctx.createBuffer(1, Math.floor(sr * BGM_SECONDS), sr);
    const data = buf.getChannelData(0);
    // A 小调 → F 大调 → C 大调 → G 大调（频率均为十二平均律）
    const chords: number[][] = [
      [220.0, 261.63, 329.63],
      [174.61, 220.0, 261.63],
      [261.63, 329.63, 392.0],
      [196.0, 246.94, 293.66],
    ];

    for (let c = 0; c < chords.length; c += 1) {
      const base = c * 3;
      const chord = chords[c];
      for (const f of chord) this.addTone(data, sr, base, 3.0, f, 0.05, 'tri', 0.35, 0.6);
      for (let b = 0; b < 3; b += 1) {
        this.addTone(data, sr, base + b, 0.85, chord[0] / 2, 0.1, 'sine', 0.02, 0.28);
      }
      for (let k = 0; k < 8; k += 1) {
        const f = chord[k % 3] * (k >= 4 ? 2 : 1);
        this.addTone(data, sr, base + k * 0.375, 0.26, f, 0.042, 'square', 0.008, 0.13);
      }
    }
    for (let i = 0; i < 24; i += 1) this.addNoise(data, sr, i * 0.5, 0.035, 0.02);

    const rand = makeRandom();
    for (let i = 0; i < data.length; i += 1) {
      const t = i / sr;
      const swell = 0.4 + 0.6 * Math.sin(2 * Math.PI * 0.09 * t) ** 2;
      data[i] += rand() * 0.008 * swell;
    }

    let peak = 0;
    for (let i = 0; i < data.length; i += 1) peak = Math.max(peak, Math.abs(data[i]));
    const scale = peak > 0.82 ? 0.82 / peak : 1;
    const fade = Math.floor(sr * 0.02);
    for (let i = 0; i < data.length; i += 1) {
      let v = data[i] * scale;
      if (i < fade) v *= i / fade;
      else if (i > data.length - fade) v *= (data.length - i) / fade;
      data[i] = v;
    }
    return buf;
  }

  private addTone(
    data: Float32Array,
    sr: number,
    start: number,
    dur: number,
    freq: number,
    amp: number,
    type: 'sine' | 'tri' | 'square',
    attack: number,
    release: number,
  ): void {
    const s0 = Math.max(0, Math.floor(start * sr));
    const n = Math.min(Math.floor(dur * sr), data.length - s0);
    for (let i = 0; i < n; i += 1) {
      const t = i / sr;
      let env = Math.min(1, t / attack);
      env = Math.min(env, (dur - t) / release);
      if (env <= 0) continue;
      const phase = 2 * Math.PI * freq * t;
      let v: number;
      if (type === 'sine') v = Math.sin(phase);
      else if (type === 'tri') v = (2 / Math.PI) * Math.asin(Math.sin(phase));
      else v = Math.tanh(Math.sin(phase) * 2.2) * 0.7; // 柔化方波，不刺耳
      data[s0 + i] += v * amp * env;
    }
  }

  private addNoise(data: Float32Array, sr: number, start: number, dur: number, amp: number): void {
    const s0 = Math.max(0, Math.floor(start * sr));
    const n = Math.min(Math.floor(dur * sr), data.length - s0);
    const rand = makeRandom();
    for (let i = 0; i < n; i += 1) data[s0 + i] += rand() * amp * (1 - i / n);
  }
}

/** 全站单例：Provider 与业务代码都从这里取，保证只有一条 BGM 在循环 */
export const audio = new AudioEngine();
