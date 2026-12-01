import type { AudioLevels } from "./types";

/**
 * Wraps a single <audio> element with a Web Audio AnalyserNode so the
 * hologram can react to the ACTUAL generated Ultron voice as it plays,
 * rather than to a synthetic/unrelated animation.
 *
 * Important browser constraint: `createMediaElementSource` may only be
 * called ONCE per <audio> element for its entire lifetime. This class is
 * therefore constructed once per element (the ConversationScreen keeps a
 * single <audio> tag across the whole session and just changes its `src`
 * for each new turn) rather than per message.
 */
export class AudioAnalyzer {
  private ctx: AudioContext;
  private analyser: AnalyserNode;
  private freqData: Uint8Array<ArrayBuffer>;
  private timeData: Uint8Array<ArrayBuffer>;

  constructor(audioEl: HTMLAudioElement) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    this.ctx = new Ctx();

    const source = this.ctx.createMediaElementSource(audioEl);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.75;

    source.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);

    this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    this.timeData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
  }

  /** Browsers start AudioContext in "suspended" state until a user
   * gesture resumes it -- call this from a click handler. */
  async resume(): Promise<void> {
    if (this.ctx.state === "suspended") {
      await this.ctx.resume();
    }
  }

  getLevels(): AudioLevels {
    this.analyser.getByteFrequencyData(this.freqData);
    this.analyser.getByteTimeDomainData(this.timeData);

    const n = this.freqData.length;
    // Rough perceptual bands over the 0..(sampleRate/2) frequency range.
    const bassEnd = Math.max(1, Math.floor(n * 0.12));
    const midEnd = Math.max(bassEnd + 1, Math.floor(n * 0.45));

    const avg = (from: number, to: number): number => {
      let sum = 0;
      for (let i = from; i < to; i++) sum += this.freqData[i];
      return sum / Math.max(1, to - from) / 255;
    };

    const bass = avg(0, bassEnd);
    const mid = avg(bassEnd, midEnd);
    const treble = avg(midEnd, n);

    // Time-domain RMS as an overall amplitude/energy signal (reacts faster
    // to transients than the smoothed frequency bins do).
    let sumSquares = 0;
    for (let i = 0; i < this.timeData.length; i++) {
      const v = (this.timeData[i] - 128) / 128;
      sumSquares += v * v;
    }
    const amplitude = Math.sqrt(sumSquares / this.timeData.length);

    return { bass, mid, treble, amplitude: Math.min(1, amplitude * 2.2) };
  }
}
