import motionCatalogRaw from '../../../../asset/charactor/motions.json';

export interface SpriteFrameRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly originX: number;
  readonly originY: number;
}

export interface CharacterSpriteAsset {
  readonly imageUrl: string;
  readonly frames: readonly SpriteFrameRect[];
  /** Natural facing direction of the sprite frames. */
  readonly naturalFacing: 'left' | 'right';
  readonly auraColor?: string;
}

export interface EnemySpriteAsset {
  readonly imageUrl: string;
  readonly kind: 'strip8' | 'single';
  readonly frameWidth?: number;
  readonly frameHeight?: number;
  /**
   * Natural facing direction.
   * For images containing text (e.g., 六臂言魔), supply unmirrorRects so flipping faces the party
   * while keeping every kanji readable.
   */
  readonly naturalFacing: 'left' | 'right' | 'front';
  readonly lockOrientation?: boolean;
  readonly unmirrorRects?: readonly {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  }[];
  readonly scaleHint: number;
}

type MotionCatalog = {
  characters: Record<string, Record<string, { image: string; frames: SpriteFrameRect[] }>>;
};

const catalog = motionCatalogRaw as unknown as MotionCatalog;

function motionFrameList(charKey: string, clipKey: string): readonly SpriteFrameRect[] {
  return catalog.characters[charKey]?.[clipKey]?.frames ?? [];
}

/**
 * Asset URLs resolved statically so Vite bundles or rewrites them reliably
 * while keeping every asset replaceable through this resolver map.
 */
export const ALLY_IDLE_ASSETS: Record<string, CharacterSpriteAsset> = {
  jelrinne: {
    imageUrl: new URL('../../../../asset/charactor/jelrinne/motions/battle-ready.webp', import.meta.url).href,
    frames: motionFrameList('jelrinne', 'battle-ready'),
    naturalFacing: 'left',
  },
  rinne: {
    imageUrl: new URL('../../../../asset/charactor/rinne/motions/battle-ready.webp', import.meta.url).href,
    frames: motionFrameList('rinne', 'battle-ready'),
    naturalFacing: 'left',
    auraColor: '#ff7b9c',
  },
  amaterasu: {
    imageUrl: new URL('../../../../asset/charactor/amaterasu/motions/battle-ready.webp', import.meta.url).href,
    frames: motionFrameList('amaterasu', 'battle-ready'),
    naturalFacing: 'right',
  },
  amaterasu_awakened: {
    imageUrl: new URL('../../../../asset/charactor/amaterasu/motions/battle-ready.webp', import.meta.url).href,
    frames: motionFrameList('amaterasu', 'battle-ready'),
    naturalFacing: 'right',
    auraColor: '#ffd84d',
  },
  zora: {
    imageUrl: new URL('../../../../asset/charactor/zora/motions/battle-ready.webp', import.meta.url).href,
    frames: motionFrameList('zora', 'battle-ready'),
    naturalFacing: 'right',
  },
  kaisei: {
    imageUrl: new URL('../../../../asset/charactor/kaisei/motions/battle-ready.webp', import.meta.url).href,
    frames: motionFrameList('kaisei', 'battle-ready'),
    naturalFacing: 'right',
  },
  kaisei_god: {
    imageUrl: new URL('../../../../asset/charactor/kaisei-god/motions/battle-ready.webp', import.meta.url).href,
    frames: motionFrameList('kaisei-god', 'battle-ready'),
    naturalFacing: 'right',
    auraColor: '#56e8c3',
  },
  kaisei_ninja: {
    imageUrl: new URL('../../../../asset/charactor/kaisei-ninja/motions/battle-ready.webp', import.meta.url).href,
    frames: motionFrameList('kaisei-ninja', 'battle-ready'),
    naturalFacing: 'right',
    auraColor: '#ff5e7d',
  },
};

export const ALLY_ACTION_ASSETS: Record<string, CharacterSpriteAsset> = {
  'jelrinne/dark-hammer': {
    imageUrl: new URL('../../../../asset/charactor/jelrinne/motions/dark-hammer.webp', import.meta.url).href,
    frames: motionFrameList('jelrinne', 'dark-hammer'),
    naturalFacing: 'right',
  },
  'jelrinne/dark-mist': {
    imageUrl: new URL('../../../../asset/charactor/jelrinne/motions/dark-mist.webp', import.meta.url).href,
    frames: motionFrameList('jelrinne', 'dark-mist'),
    naturalFacing: 'right',
  },
  'jelrinne/taunt': {
    imageUrl: new URL('../../../../asset/charactor/jelrinne/motions/taunt.webp', import.meta.url).href,
    frames: motionFrameList('jelrinne', 'taunt'),
    naturalFacing: 'right',
  },
  'rinne/straight-punch': {
    imageUrl: new URL('../../../../asset/charactor/rinne/motions/straight-punch.webp', import.meta.url).href,
    frames: motionFrameList('rinne', 'straight-punch'),
    naturalFacing: 'right',
  },
  'rinne/rock-breaking-fist': {
    imageUrl: new URL('../../../../asset/charactor/rinne/motions/rock-breaking-fist.webp', import.meta.url).href,
    frames: motionFrameList('rinne', 'rock-breaking-fist'),
    naturalFacing: 'right',
  },
  'amaterasu/uppercut': {
    imageUrl: new URL('../../../../asset/charactor/amaterasu/motions/uppercut.webp', import.meta.url).href,
    frames: motionFrameList('amaterasu', 'uppercut'),
    naturalFacing: 'right',
  },
  'amaterasu/beam-cast': {
    imageUrl: new URL('../../../../asset/charactor/amaterasu/motions/beam-cast.webp', import.meta.url).href,
    frames: motionFrameList('amaterasu', 'beam-cast'),
    naturalFacing: 'right',
  },
  'amaterasu/holy-ray': {
    imageUrl: new URL('../../../../asset/charactor/amaterasu/motions/holy-ray.webp', import.meta.url).href,
    frames: motionFrameList('amaterasu', 'holy-ray'),
    naturalFacing: 'right',
  },
  'amaterasu/purification': {
    imageUrl: new URL('../../../../asset/charactor/amaterasu/motions/purification.webp', import.meta.url).href,
    frames: motionFrameList('amaterasu', 'purification'),
    naturalFacing: 'right',
  },
  'zora/water-gun-medium': {
    imageUrl: new URL('../../../../asset/charactor/zora/motions/water-gun-medium.webp', import.meta.url).href,
    frames: motionFrameList('zora', 'water-gun-medium'),
    naturalFacing: 'right',
  },
  'zora/water-gun-sniper': {
    imageUrl: new URL('../../../../asset/charactor/zora/motions/water-gun-sniper.webp', import.meta.url).href,
    frames: motionFrameList('zora', 'water-gun-sniper'),
    naturalFacing: 'right',
  },
  'zora/water-splash-large': {
    imageUrl: new URL('../../../../asset/charactor/zora/motions/water-gun-sniper.webp', import.meta.url).href,
    frames: motionFrameList('zora', 'water-gun-sniper'),
    naturalFacing: 'right',
  },
  'zora/fighting-pose': {
    imageUrl: new URL('../../../../asset/charactor/zora/motions/fighting-pose.webp', import.meta.url).href,
    frames: motionFrameList('zora', 'fighting-pose'),
    naturalFacing: 'right',
  },
  'kaisei-god/hand-signs': {
    imageUrl: new URL('../../../../asset/charactor/kaisei-god/motions/hand-signs.webp', import.meta.url).href,
    frames: motionFrameList('kaisei-god', 'hand-signs'),
    naturalFacing: 'right',
  },
  'kaisei-god/shadow-palm': {
    imageUrl: new URL('../../../../asset/charactor/kaisei-god/motions/shadow-palm.webp', import.meta.url).href,
    frames: motionFrameList('kaisei-god', 'shadow-palm'),
    naturalFacing: 'right',
  },
  'kaisei-ninja/hand-signs': {
    imageUrl: new URL('../../../../asset/charactor/kaisei-ninja/motions/hand-signs.webp', import.meta.url).href,
    frames: motionFrameList('kaisei-ninja', 'hand-signs'),
    naturalFacing: 'right',
  },
};

export const ENEMY_ASSETS: Record<string, EnemySpriteAsset> = {
  ko_oni: {
    imageUrl: new URL('../../../../asset/enemy/optimized/oni.webp', import.meta.url).href,
    kind: 'strip8',
    frameWidth: 128,
    frameHeight: 128,
    naturalFacing: 'right',
    scaleHint: 1.0,
  },
  karakasa: {
    imageUrl: new URL('../../../../asset/enemy/optimized/karakasa.webp', import.meta.url).href,
    kind: 'strip8',
    frameWidth: 128,
    frameHeight: 128,
    naturalFacing: 'right',
    scaleHint: 1.0,
  },
  hitodama: {
    imageUrl: new URL('../../../../asset/enemy/optimized/hitodama.webp', import.meta.url).href,
    kind: 'strip8',
    frameWidth: 128,
    frameHeight: 128,
    naturalFacing: 'right',
    scaleHint: 0.92,
  },
  o_oni: {
    imageUrl: new URL('../../../../asset/enemy/boss/kishin.png', import.meta.url).href,
    kind: 'single',
    naturalFacing: 'left',
    scaleHint: 1.65,
  },
  roppi_genma: {
    imageUrl: new URL('../../../../asset/enemy/boss/many-armed-storyteller.png', import.meta.url).href,
    kind: 'single',
    naturalFacing: 'left',
    // Keep kanji plaques ("語" on crown and "日本語" on book) readable when horizontally flipped right.
    unmirrorRects: [
      { x: 382, y: 130, w: 68, h: 72 },
      { x: 529, y: 424, w: 50, h: 138 },
    ],
    scaleHint: 2.15,
  },
};

export const BACKGROUND_URLS: Record<string, string> = {
  wave1: new URL('../../../../asset/background/1.webp', import.meta.url).href,
  wave2: new URL('../../../../asset/background/6.webp', import.meta.url).href,
  wave3: new URL('../../../../asset/background/7.webp', import.meta.url).href,
};

export const BGM_URLS: Record<string, string> = {
  title: new URL('../../../../asset/audio/BGM/title.mp3', import.meta.url).href,
  wave1: new URL('../../../../asset/audio/BGM/stage1.mp3', import.meta.url).href,
  wave2: new URL('../../../../asset/audio/BGM/stage6.mp3', import.meta.url).href,
  wave3: new URL('../../../../asset/audio/BGM/stage7.mp3', import.meta.url).href,
};

export const SE_URLS = {
  click: new URL('../../../../asset/audio/SE/click.mp3', import.meta.url).href,
  correct: new URL('../../../../asset/audio/SE/correct_answer.mp3', import.meta.url).href,
  hit: new URL('../../../../asset/audio/SE/kurai.mp3', import.meta.url).href,
  skill: new URL('../../../../asset/audio/SE/jump.mp3', import.meta.url).href,
  guard: new URL('../../../../asset/audio/SE/landing.mp3', import.meta.url).href,
  transform: new URL('../../../../asset/correct/levelUpLv3.mp3', import.meta.url).href,
  victory: new URL('../../../../asset/correct/levelUpLv4.mp3', import.meta.url).href,
} as const;

export type SeId = keyof typeof SE_URLS;
