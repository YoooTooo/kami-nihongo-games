import { BGM_URLS, SE_URLS, type SeId } from './data/assets.js';

export interface AudioState {
  bgmMuted: boolean;
  seMuted: boolean;
}

const BGM_VOLUME = 0.08;
const BGM_TITLE_VOLUME = 0.12;
const SE_VOLUME = 0.45;

/**
 * Lazy-loading audio controller for Nihongo Maou.
 * BGM mute is strictly independent from SE mute (Kami x Nihongo audio policy).
 */
export class BattleAudio {
  private bgmMuted: boolean;
  private seMuted: boolean;
  private unlocked = false;
  private hidden = false;
  private activeBgmKey: string | null = null;
  private activeBgm: HTMLAudioElement | null = null;
  private readonly bgmCache = new Map<string, HTMLAudioElement>();
  private readonly seCache = new Map<SeId, HTMLAudioElement>();

  constructor(initial: AudioState) {
    this.bgmMuted = initial.bgmMuted;
    this.seMuted = initial.seMuted;
  }

  getState(): AudioState {
    return { bgmMuted: this.bgmMuted, seMuted: this.seMuted };
  }

  unlock(): void {
    this.unlocked = true;
    if (this.activeBgm && !this.bgmMuted && !this.hidden) {
      void this.activeBgm.play().catch(() => {});
    }
  }

  setBgmMuted(muted: boolean): void {
    this.bgmMuted = muted;
    if (!this.activeBgm) return;
    if (muted) {
      this.activeBgm.pause();
    } else if (this.unlocked && !this.hidden) {
      void this.activeBgm.play().catch(() => {});
    }
  }

  setSeMuted(muted: boolean): void {
    this.seMuted = muted;
  }

  playBgm(key: string): void {
    const url = BGM_URLS[key];
    if (!url) return;

    if (this.activeBgmKey === key && this.activeBgm) {
      if (this.unlocked && !this.bgmMuted && !this.hidden && this.activeBgm.paused) {
        void this.activeBgm.play().catch(() => {});
      }
      return;
    }

    if (this.activeBgm) {
      this.activeBgm.pause();
      this.activeBgm.currentTime = 0;
    }

    let audio = this.bgmCache.get(key);
    if (!audio && typeof Audio !== 'undefined') {
      audio = new Audio(url);
      audio.loop = true;
      audio.preload = 'none';
      this.bgmCache.set(key, audio);
    }
    if (!audio) return;

    audio.volume = key === 'title' ? BGM_TITLE_VOLUME : BGM_VOLUME;
    this.activeBgmKey = key;
    this.activeBgm = audio;

    if (this.unlocked && !this.bgmMuted && !this.hidden) {
      void audio.play().catch(() => {});
    }
  }

  stopBgm(): void {
    if (this.activeBgm) {
      this.activeBgm.pause();
      this.activeBgm.currentTime = 0;
    }
    this.activeBgm = null;
    this.activeBgmKey = null;
  }

  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (!this.activeBgm) return;
    if (hidden) {
      this.activeBgm.pause();
    } else if (this.unlocked && !this.bgmMuted) {
      void this.activeBgm.play().catch(() => {});
    }
  }

  playSe(id: SeId): void {
    if (this.seMuted || typeof Audio === 'undefined') return;
    let base = this.seCache.get(id);
    if (!base) {
      base = new Audio(SE_URLS[id]);
      base.preload = 'none';
      base.volume = SE_VOLUME;
      this.seCache.set(id, base);
    }
    try {
      const clone = base.cloneNode(true) as HTMLAudioElement;
      clone.volume = SE_VOLUME;
      void clone.play().catch(() => {});
    } catch {
      base.currentTime = 0;
      base.volume = SE_VOLUME;
      void base.play().catch(() => {});
    }
  }
}
