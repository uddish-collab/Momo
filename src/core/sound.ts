// SoundEngine — port of SoundEngine.swift.
// The 29 WAVs are the macOS app's own files (see SOUNDS_DIR in vite.config.ts);
// they are served at /sounds/<name>.wav. Default volume 0.12, slider range 0–0.2,
// exactly like the Mac player, and several sounds may overlap.
// A file of the user's own in the sounds folder (src-tauri/src/sounds.rs)
// replaces a sound; one that doesn't decode falls back to the built-in one.

import { Bridge } from "./bridge";

/** Goes to the console and Momo's own log, so a silent greeting can be traced. */
const trace = (message: string) => {
  console.info(`sound: ${message}`);
  void Bridge.log(`sound: ${message}`);
};

export const SOUND_NAMES = [
  "peek", "open", "close", "hover", "blip", "slap", "annoyed", "dizzy", "greet",
  "work", "finish", "error", "approval", "question", "approve", "gulp", "tick",
  "send", "love", "pop", "proud", "wink", "yawn", "attach", "think", "search",
  "rate", "sleep", "greeting",
] as const;

export type SoundName = (typeof SOUND_NAMES)[number];

export type GameSfxKind =
  | "countdown"
  | "go"
  | "star"
  | "shootStar"
  | "splash"
  | "slice"
  | "combo"
  | "bounce"
  | "brick"
  | "powerup"
  | "laser"
  | "explode"
  | "beam"
  | "slide"
  | "merge"
  | "victory"
  | "gameover";

class SoundEngine {
  enabled = true;
  volume = 0.12;

  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loading: Promise<void> | null = null;
  private idleTimer: number | null = null;
  /** The sounds a file of the user's own replaces, as last loaded. */
  customized = new Set<string>();
  /** Sounds still playing, by name, so one can be faded out (the greeting). */
  private playing = new Map<string, Set<{ src: AudioBufferSourceNode; gain: GainNode }>>();
  /** True once the first decode pass is over, whether or not every file loaded. */
  private ready = false;
  /** Bumped by fadeOut(), so a play() still waiting for the decode is cancelled with it. */
  private generation = new Map<string, number>();
  /** Sounds already reported as undecodable, so the log isn't flooded. */
  private missing = new Set<string>();

  /** Creates the context and decodes every WAV. Safe to call more than once. */
  preload(): Promise<void> {
    if (this.loading) return this.loading;
    this.loading = (async () => {
      try {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        const ctx = new Ctor();
        this.ctx = ctx;
        const master = ctx.createGain();
        master.gain.value = this.volume;
        master.connect(ctx.destination);
        this.master = master;
        await this.loadAll(ctx);
      } catch (err) {
        // Never rejects: callers wait on this promise and sound is optional.
        trace(`preload failed: ${String(err)}`);
      } finally {
        this.ready = true;
      }
    })();
    return this.loading;
  }

  /** Reads the sounds folder again (Settings → Reload sounds). */
  async reload(): Promise<void> {
    await this.preload();
    if (this.ctx) await this.loadAll(this.ctx);
  }

  private async loadAll(ctx: AudioContext) {
    const own = new Set((await Bridge.customSounds(SOUND_NAMES)) ?? []);
    const customized = new Set<string>();
    await Promise.all(
      SOUND_NAMES.map(async (name) => {
        if (own.has(name)) {
          try {
            const bytes = await Bridge.customSound(name);
            if (bytes && bytes.byteLength > 0) {
              this.buffers.set(name, await ctx.decodeAudioData(bytes));
              customized.add(name);
              return;
            }
          } catch {
            /* not a format this webview decodes: the built-in sound stays */
          }
        }
        try {
          const res = await fetch(`/sounds/${name}.wav`);
          if (!res.ok) return;
          const buf = await ctx.decodeAudioData(await res.arrayBuffer());
          this.buffers.set(name, buf);
        } catch {
          /* a missing sound must never break the island */
        }
      }),
    );
    this.customized = customized;
  }

  /** WebView2 can hand us a suspended context; call after any user input. */
  resume() {
    if (this.idleTimer != null) {
      window.clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    void this.ctx?.resume();
  }

  /**
   * Called when the island goes quiet. A running AudioContext keeps an audio
   * thread and its render quantum alive even with nothing playing, which shows
   * up as a steady trickle of CPU on a machine that is supposed to be idle.
   *
   * The delay covers the tail of whatever just played — suspending mid-sound
   * would clip it — and `play()` resumes the context on its own.
   */
  idle() {
    if (!this.ctx || this.ctx.state !== "running" || this.idleTimer != null) return;
    this.idleTimer = window.setTimeout(() => {
      this.idleTimer = null;
      void this.ctx?.suspend();
    }, 1500);
  }

  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master) this.master.gain.value = this.volume;
  }

  setEnabled(on: boolean) {
    this.enabled = on;
  }

  play(name: SoundName | string) {
    if (!this.enabled) return;
    // At launch the greeting asks for its sound before the 29 WAVs have been
    // decoded, and skipping it silently is what made the startup sound vanish.
    // Wait for the first decode pass and play it then, unless fadeOut() cancelled
    // it in the meantime (the greeting was left early).
    if (!this.ready && this.loading && !this.buffers.has(name)) {
      const gen = this.generation.get(name) ?? 0;
      void this.loading.then(() => {
        if ((this.generation.get(name) ?? 0) === gen) this.play(name);
      });
      return;
    }
    this.start(name);
  }

  private start(name: string) {
    const ctx = this.ctx;
    const master = this.master;
    const buf = this.buffers.get(name);
    if (!ctx || !master || !buf) {
      if (!this.missing.has(name)) {
        this.missing.add(name);
        trace(`${name} not played: no decoded sound`);
      }
      return;
    }
    if (this.idleTimer != null) {
      window.clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (name === "greeting") trace(`greeting starts, audio context is ${ctx.state}`);
    if (ctx.state === "suspended") void ctx.resume();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    src.connect(gain);
    gain.connect(master);
    const voice = { src, gain };
    let voices = this.playing.get(name);
    if (!voices) this.playing.set(name, (voices = new Set()));
    voices.add(voice);
    src.onended = () => {
      voices.delete(voice);
      gain.disconnect();
    };
    src.start();
  }

  /** Fades every playing copy of `name` to silence over `seconds`, then stops it. */
  fadeOut(name: string, seconds: number) {
    // Also cancels a play() of this name that is still waiting for the decode.
    this.generation.set(name, (this.generation.get(name) ?? 0) + 1);
    const ctx = this.ctx;
    const voices = this.playing.get(name);
    if (!ctx || !voices) return;
    const t = ctx.currentTime;
    for (const { src, gain } of voices) {
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(gain.gain.value, t);
      gain.gain.linearRampToValueAtTime(0, t + seconds);
      try {
        src.stop(t + seconds);
      } catch {
        /* already stopped */
      }
    }
  }

  /** Synthesizes crisp procedural Web Audio SFX for mini-games. */
  playGameSfx(kind: GameSfxKind) {
    if (!this.enabled || this.volume <= 0) return;
    if (!this.ctx) void this.preload();
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    if (ctx.state === "suspended") void ctx.resume();

    const now = ctx.currentTime;
    const tone = (
      type: OscillatorType,
      fStart: number,
      fEnd: number,
      dur: number,
      gainPeak = 0.45,
      delay = 0,
    ) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      const t0 = now + delay;
      osc.frequency.setValueAtTime(fStart, t0);
      if (fEnd !== fStart) osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), t0 + dur);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(gainPeak, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      osc.connect(g);
      g.connect(master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.01);
    };

    switch (kind) {
      case "countdown":
        tone("sine", 520, 520, 0.09, 0.35);
        break;
      case "go":
        tone("triangle", 880, 1175, 0.16, 0.45);
        break;
      case "star":
        tone("sine", 880, 1320, 0.12, 0.4);
        break;
      case "shootStar":
        tone("sine", 784, 784, 0.08, 0.35, 0);
        tone("sine", 1046, 1046, 0.08, 0.38, 0.05);
        tone("sine", 1568, 1760, 0.14, 0.42, 0.1);
        break;
      case "splash":
        tone("sine", 420, 190, 0.1, 0.22);
        break;
      case "slice":
        tone("triangle", 760, 260, 0.075, 0.35);
        break;
      case "combo":
        tone("triangle", 523, 523, 0.08, 0.35, 0);
        tone("triangle", 659, 659, 0.08, 0.38, 0.055);
        tone("triangle", 784, 1046, 0.15, 0.45, 0.11);
        break;
      case "bounce":
        tone("sine", 360, 440, 0.055, 0.3);
        break;
      case "brick":
        tone("square", 620, 380, 0.07, 0.22);
        break;
      case "powerup":
        tone("sine", 440, 880, 0.12, 0.38, 0);
        tone("sine", 880, 1320, 0.15, 0.42, 0.09);
        break;
      case "laser":
        tone("triangle", 860, 320, 0.06, 0.16);
        break;
      case "explode":
        tone("sawtooth", 180, 48, 0.18, 0.28);
        break;
      case "beam":
        tone("sine", 260, 390, 0.18, 0.2);
        break;
      case "slide":
        tone("sine", 300, 220, 0.05, 0.22);
        break;
      case "merge":
        tone("triangle", 380, 570, 0.1, 0.35);
        break;
      case "victory":
        tone("triangle", 523, 523, 0.1, 0.38, 0);
        tone("triangle", 659, 659, 0.1, 0.38, 0.09);
        tone("triangle", 784, 784, 0.1, 0.4, 0.18);
        tone("triangle", 1046, 1046, 0.28, 0.48, 0.27);
        break;
      case "gameover":
        tone("triangle", 420, 330, 0.14, 0.4, 0);
        tone("triangle", 310, 210, 0.26, 0.42, 0.14);
        break;
    }
  }
}

export const Sound = new SoundEngine();