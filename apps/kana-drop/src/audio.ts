import type { GameModeId } from './data/types.js';
import type { AudioSettings } from './storage.js';

type SoundEffectId =
  | 'click'
  | 'correct'
  | 'wrong'
  | 'miss'
  | 'combo3'
  | 'combo5'
  | 'combo10'
  | 'combo20';

type BgmTrackId = 'title' | 'play1' | 'play2';

const SE_URLS: Record<SoundEffectId, string> = {
  click: new URL('../../../asset/audio/SE/click.mp3', import.meta.url).href,
  correct: new URL('../../../asset/audio/SE/correct_answer.mp3', import.meta.url).href,
  wrong: new URL('../../../asset/audio/SE/kurai.mp3', import.meta.url).href,
  miss: new URL('../../../asset/audio/SE/landing.mp3', import.meta.url).href,
  combo3: new URL('../../../asset/correct/levelUpLv1.mp3', import.meta.url).href,
  combo5: new URL('../../../asset/correct/levelUpLv2.mp3', import.meta.url).href,
  combo10: new URL('../../../asset/correct/levelUpLv3.mp3', import.meta.url).href,
  combo20: new URL('../../../asset/correct/levelUpLv4.mp3', import.meta.url).href,
};

const COUNTDOWN_URL = new URL('../../../asset/audio/SE/timer.mp3', import.meta.url).href;

const BGM_URLS: Record<BgmTrackId, string> = {
  title: new URL('../../../asset/audio/BGM/title.mp3', import.meta.url).href,
  play1: new URL('../../../asset/audio/BGM/stage1.mp3', import.meta.url).href,
  play2: new URL('../../../asset/audio/BGM/stage2.mp3', import.meta.url).href,
};

/**
 * Lazy-loading audio controller.
 * Keeps BGM mute independent from SE mute (matching Kami x Nihongo audio rules).
 * Countdown uses a single non-cloned HTMLAudioElement so timer.mp3 never overlaps itself.
 */
export class AudioManager {
  private settings: AudioSettings;
  private readonly bgmCache = new Map<BgmTrackId, HTMLAudioElement>();
  private readonly seCache = new Map<SoundEffectId, HTMLAudioElement>();
  private countdownAudio: HTMLAudioElement | null = null;
  private activeBgmId: BgmTrackId | null = null;
  private activeBgm: HTMLAudioElement | null = null;
  private unlocked = false;
  private suspendedByVisibility = false;

  constructor(initialSettings: AudioSettings) {
    this.settings = { ...initialSettings };
  }

  getSettings(): AudioSettings {
    return { ...this.settings };
  }

  updateSettings(next: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...next };
    if (this.settings.seMuted) {
      this.stopCountdownSound();
    }
    if (this.activeBgm) {
      this.activeBgm.volume = this.settings.bgmVolume;
      if (this.settings.bgmMuted) {
        this.activeBgm.pause();
      } else if (this.unlocked && !this.suspendedByVisibility) {
        void this.activeBgm.play().catch(() => {});
      }
    }
  }

  unlock(): void {
    this.unlocked = true;
    if (this.activeBgm && !this.settings.bgmMuted && !this.suspendedByVisibility) {
      void this.activeBgm.play().catch(() => {});
    }
  }

  playTitleBgm(): void {
    this.playBgm('title');
  }

  playModeBgm(mode: GameModeId): void {
    const track: BgmTrackId = mode === 'katakana' || mode === 'words' ? 'play2' : 'play1';
    this.playBgm(track);
  }

  stopBgm(): void {
    if (this.activeBgm) {
      this.activeBgm.pause();
      this.activeBgm.currentTime = 0;
    }
    this.activeBgm = null;
    this.activeBgmId = null;
  }

  pauseBgmForBackground(): void {
    this.suspendedByVisibility = true;
    this.stopCountdownSound();
    if (this.activeBgm && !this.activeBgm.paused) {
      this.activeBgm.pause();
    }
  }

  resumeBgmFromBackground(): void {
    this.suspendedByVisibility = false;
    if (this.activeBgm && this.unlocked && !this.settings.bgmMuted) {
      void this.activeBgm.play().catch(() => {});
    }
  }

  playCountdownSound(): void {
    if (this.settings.seMuted || this.settings.seVolume <= 0) return;
    if (!this.countdownAudio) {
      this.countdownAudio = new Audio(COUNTDOWN_URL);
      this.countdownAudio.preload = 'none';
    }
    this.countdownAudio.pause();
    this.countdownAudio.currentTime = 0;
    this.countdownAudio.volume = Math.min(0.32, Math.max(0, this.settings.seVolume * 0.55));
    void this.countdownAudio.play().catch(() => {});
  }

  stopCountdownSound(): void {
    if (!this.countdownAudio) return;
    this.countdownAudio.pause();
    this.countdownAudio.currentTime = 0;
  }

  playSe(id: SoundEffectId): void {
    if (this.settings.seMuted || this.settings.seVolume <= 0) return;
    const base = this.getOrCreateSe(id);
    try {
      const node = base.cloneNode(true) as HTMLAudioElement;
      node.volume = Math.min(1, Math.max(0, this.settings.seVolume));
      void node.play().catch(() => {});
    } catch {
      base.currentTime = 0;
      base.volume = Math.min(1, Math.max(0, this.settings.seVolume));
      void base.play().catch(() => {});
    }
  }

  private playBgm(id: BgmTrackId): void {
    if (this.activeBgmId === id && this.activeBgm) {
      if (this.unlocked && !this.settings.bgmMuted && !this.suspendedByVisibility && this.activeBgm.paused) {
        void this.activeBgm.play().catch(() => {});
      }
      return;
    }

    if (this.activeBgm) {
      this.activeBgm.pause();
      this.activeBgm.currentTime = 0;
    }

    const audio = this.getOrCreateBgm(id);
    audio.volume = this.settings.bgmVolume;
    this.activeBgmId = id;
    this.activeBgm = audio;

    if (this.unlocked && !this.settings.bgmMuted && !this.suspendedByVisibility) {
      void audio.play().catch(() => {});
    }
  }

  private getOrCreateBgm(id: BgmTrackId): HTMLAudioElement {
    let audio = this.bgmCache.get(id);
    if (!audio) {
      audio = new Audio(BGM_URLS[id]);
      audio.loop = true;
      audio.preload = 'none';
      this.bgmCache.set(id, audio);
    }
    return audio;
  }

  private getOrCreateSe(id: SoundEffectId): HTMLAudioElement {
    let audio = this.seCache.get(id);
    if (!audio) {
      audio = new Audio(SE_URLS[id]);
      audio.preload = 'none';
      this.seCache.set(id, audio);
    }
    return audio;
  }
}
