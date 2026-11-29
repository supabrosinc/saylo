/**
 * Web Audio API synthesizer for outgoing call ringing tone and incoming call ringtones.
 * Works natively on Web and fallback without needing external audio asset files or extra native modules.
 */
import { Platform } from 'react-native';

class SoundSynthesizer {
  private audioCtx: any = null;
  private ringInterval: any = null;
  private isPlaying = false;
  private currentMode: 'outgoing' | 'incoming' | null = null;

  private getAudioContext() {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
    const AudioContextClass = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      this.audioCtx = new AudioContextClass();
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  /**
   * Standard North American / UK telecom outgoing ringback tone: 440Hz + 480Hz dual tone
   * Plays: 2s on, 4s off
   */
  public startOutgoingRingtone() {
    this.stop();
    this.isPlaying = true;
    this.currentMode = 'outgoing';

    const playPulse = () => {
      if (!this.isPlaying || this.currentMode !== 'outgoing') return;
      const ctx = this.getAudioContext();
      if (!ctx) return;

      try {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();

        osc1.type = 'sine';
        osc2.type = 'sine';
        osc1.frequency.setValueAtTime(440, ctx.currentTime);
        osc2.frequency.setValueAtTime(480, ctx.currentTime);

        gain.gain.setValueAtTime(0.001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.05);
        gain.gain.setValueAtTime(0.12, ctx.currentTime + 1.8);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 2.0);

        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);

        osc1.start(ctx.currentTime);
        osc2.start(ctx.currentTime);
        osc1.stop(ctx.currentTime + 2.05);
        osc2.stop(ctx.currentTime + 2.05);
      } catch (e) {
        console.warn('[SoundSynthesizer] outgoing sound error:', e);
      }
    };

    playPulse();
    this.ringInterval = setInterval(playPulse, 4000);
  }

  /**
   * Melodic, modern chime for incoming calls (e.g. Saylo chime: C5 -> E5 -> G5 -> B5 notes)
   */
  public startIncomingRingtone() {
    this.stop();
    this.isPlaying = true;
    this.currentMode = 'incoming';

    const notes = [
      { freq: 523.25, time: 0.0 },  // C5
      { freq: 659.25, time: 0.18 }, // E5
      { freq: 783.99, time: 0.36 }, // G5
      { freq: 987.77, time: 0.54 }, // B5
      { freq: 1046.50, time: 0.76 }, // C6
    ];

    const playIncomingSequence = () => {
      if (!this.isPlaying || this.currentMode !== 'incoming') return;
      const ctx = this.getAudioContext();
      if (!ctx) return;

      try {
        notes.forEach(({ freq, time }) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();

          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, ctx.currentTime + time);

          const start = ctx.currentTime + time;
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.2, start + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.35);

          osc.connect(gain);
          gain.connect(ctx.destination);

          osc.start(start);
          osc.stop(start + 0.38);
        });
      } catch (e) {
        console.warn('[SoundSynthesizer] incoming sound error:', e);
      }
    };

    playIncomingSequence();
    this.ringInterval = setInterval(playIncomingSequence, 2400);
  }

  /**
   * Quick sound on connect
   */
  public playConnectedChime() {
    this.stop();
    const ctx = this.getAudioContext();
    if (!ctx) return;

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15); // A5

      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.26);
    } catch (e) {
      console.warn('[SoundSynthesizer] connect chime error:', e);
    }
  }

  /**
   * Stop any active ringtones
   */
  public stop() {
    this.isPlaying = false;
    this.currentMode = null;
    if (this.ringInterval) {
      clearInterval(this.ringInterval);
      this.ringInterval = null;
    }
  }
}

export const ringtoneService = new SoundSynthesizer();
