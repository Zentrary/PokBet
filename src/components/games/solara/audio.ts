/** Original, locally synthesized soundtrack. No third-party music or voice assets. */
export class SolaraAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private nodes = new Set<AudioScheduledSourceNode>();
  private music: ReturnType<typeof setInterval> | null = null;
  private enabled = false;
  private noteIndex = 0;
  private getContext() {
    if (!this.context) {
      this.context = new AudioContext();
      this.master = this.context.createGain();
      const compressor = this.context.createDynamicsCompressor();
      compressor.threshold.value = -22;
      this.master.gain.value = this.enabled ? 0.5 : 0;
      this.master.connect(compressor);
      compressor.connect(this.context.destination);
    }
    return this.context;
  }
  async unlock() {
    try {
      const c = this.getContext();
      if (c.state === "suspended") await c.resume();
    } catch {
      /* audio is optional */
    }
  }
  setEnabled(on: boolean) {
    this.enabled = on;
    if (this.master && this.context)
      this.master.gain.setTargetAtTime(
        on ? 0.5 : 0,
        this.context.currentTime,
        0.04,
      );
    if (!on) this.stopMusic();
  }
  private tone(
    frequency: number,
    duration: number,
    volume: number,
    offset = 0,
    type: OscillatorType = "sine",
  ) {
    if (
      !this.enabled ||
      !this.context ||
      !this.master ||
      this.context.state !== "running"
    )
      return;
    const c = this.context,
      start = c.currentTime + offset,
      osc = c.createOscillator(),
      gain = c.createGain();
    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
    this.nodes.add(osc);
    osc.onended = () => {
      this.nodes.delete(osc);
      gain.disconnect();
      osc.disconnect();
    };
  }
  click() {
    this.tone(680, 0.075, 0.12, 0, "triangle");
  }
  spin() {
    [110, 165, 220].forEach((n, i) =>
      this.tone(n, 0.2, 0.05, i * 0.055, "triangle"),
    );
  }
  stop(reel: number) {
    this.tone(160 + reel * 28, 0.11, 0.15, 0, "triangle");
    this.tone(900 + reel * 90, 0.07, 0.045, 0.015);
  }
  win(index = 0) {
    [523.25, 659.25, 783.99].forEach((n, i) =>
      this.tone(n * (1 + Math.min(index, 3) * 0.12), 0.55, 0.12, i * 0.08),
    );
  }
  bonus() {
    [261.63, 329.63, 392, 523.25, 659.25, 783.99].forEach((n, i) =>
      this.tone(n, 1.5, 0.12, i * 0.13, "triangle"),
    );
  }
  startMusic() {
    if (this.music || !this.enabled) return;
    const play = () => {
      if (document.hidden) return;
      const notes = [130.81, 164.81, 196, 146.83, 174.61, 220, 164.81, 196];
      const root = notes[this.noteIndex++ % notes.length];
      this.tone(root, 2.8, 0.025);
      this.tone(root * 2, 2.2, 0.012, 0.4);
      this.tone(root * 3, 1.1, 0.012, 0.9);
    };
    play();
    this.music = setInterval(play, 2200);
  }
  stopMusic() {
    if (this.music) clearInterval(this.music);
    this.music = null;
  }
  destroy() {
    this.stopMusic();
    for (const node of this.nodes) {
      try {
        node.stop();
      } catch {
        /* already stopped */
      }
    }
    this.nodes.clear();
    void this.context?.close();
    this.context = null;
    this.master = null;
  }
}
