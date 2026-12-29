import type { EnemyDefinition, WaveDefinition } from '../types.js';

export const ENEMY_DEFINITIONS: Record<string, EnemyDefinition> = {
  ko_oni: {
    enemyId: 'ko_oni',
    name: '小鬼',
    maxHp: 32,
    atk: 12,
    def: 7,
    spd: 3,
    targetCycleStartOffset: 0,
    actions: {
      strike: {
        actionId: 'strike',
        name: '小鬼の一撃',
        targetKind: 'ally_single',
        multiplier: 1.0,
        animationKey: 'enemy_strike',
      },
    },
    defaultPattern: ['strike'],
    assetKey: 'ko_oni',
    accentColor: '#ff6454',
  },
  karakasa: {
    enemyId: 'karakasa',
    name: 'からかさ小僧',
    maxHp: 28,
    atk: 10,
    def: 6,
    spd: 4,
    targetCycleStartOffset: 1,
    actions: {
      strike: {
        actionId: 'strike',
        name: '傘とびかかり',
        targetKind: 'ally_single',
        multiplier: 1.0,
        animationKey: 'enemy_strike',
      },
    },
    defaultPattern: ['strike'],
    assetKey: 'karakasa',
    accentColor: '#ffa347',
  },
  hitodama: {
    enemyId: 'hitodama',
    name: '人魂',
    maxHp: 24,
    atk: 9,
    def: 5,
    spd: 4,
    targetCycleStartOffset: 2,
    actions: {
      strike: {
        actionId: 'strike',
        name: '鬼火アタック',
        targetKind: 'ally_single',
        multiplier: 1.0,
        animationKey: 'enemy_strike',
      },
    },
    defaultPattern: ['strike'],
    assetKey: 'hitodama',
    accentColor: '#b77aff',
  },
  o_oni: {
    enemyId: 'o_oni',
    name: '大鬼',
    isBoss: true,
    maxHp: 145,
    atk: 23,
    def: 15,
    spd: 3,
    targetCycleStartOffset: 0,
    actions: {
      kanabo_slam: {
        actionId: 'kanabo_slam',
        name: '金棒叩きつけ',
        targetKind: 'ally_single',
        multiplier: 1.5,
        animationKey: 'boss_heavy',
      },
      oni_quake: {
        actionId: 'oni_quake',
        name: '鬼震撃',
        targetKind: 'ally_all',
        multiplier: 0.8,
        animationKey: 'boss_aoe',
      },
      oni_roar: {
        actionId: 'oni_roar',
        name: '鬼の咆哮',
        targetKind: 'ally_single',
        multiplier: 0.8,
        selfStatus: 'atk_up',
        animationKey: 'boss_roar',
      },
    },
    defaultPattern: ['kanabo_slam', 'oni_quake', 'oni_roar'],
    assetKey: 'o_oni',
    accentColor: '#ff4252',
  },
  roppi_genma: {
    enemyId: 'roppi_genma',
    name: '六臂言魔',
    isBoss: true,
    maxHp: 340,
    atk: 25,
    def: 18,
    spd: 3,
    targetCycleStartOffset: 0,
    actions: {
      kotodama_palm: {
        actionId: 'kotodama_palm',
        name: '言霊掌',
        targetKind: 'ally_single',
        multiplier: 1.2,
        animationKey: 'maou_palm',
      },
      ink_dragon: {
        actionId: 'ink_dragon',
        name: '墨龍',
        targetKind: 'ally_single',
        multiplier: 1.8,
        animationKey: 'maou_dragon',
      },
      hundred_glyphs: {
        actionId: 'hundred_glyphs',
        name: '百文字乱舞',
        targetKind: 'ally_all',
        multiplier: 0.8,
        animationKey: 'maou_aoe',
      },
      demon_bell: {
        actionId: 'demon_bell',
        name: '魔鐘',
        targetKind: 'ally_all',
        multiplier: 0.3,
        targetStatus: 'slow',
        animationKey: 'maou_bell',
      },
      language_mandala: {
        actionId: 'language_mandala',
        name: '言語曼荼羅',
        targetKind: 'ally_all',
        multiplier: 1.3,
        animationKey: 'maou_mandala',
      },
    },
    defaultPattern: ['kotodama_palm', 'ink_dragon'],
    phaseRules: [
      {
        phase: 1,
        minHpRatioExclusive: 0.7,
        maxHpRatioInclusive: 1.0,
        pattern: ['kotodama_palm', 'ink_dragon'],
        spdMultiplier: 1.0,
      },
      {
        phase: 2,
        minHpRatioExclusive: 0.3,
        maxHpRatioInclusive: 0.7,
        pattern: ['hundred_glyphs', 'kotodama_palm', 'demon_bell', 'ink_dragon'],
        spdMultiplier: 1.0,
      },
      {
        phase: 3,
        minHpRatioExclusive: 0,
        maxHpRatioInclusive: 0.3,
        pattern: ['language_mandala', 'kotodama_palm', 'hundred_glyphs', 'demon_bell'],
        spdMultiplier: 1.3,
      },
    ],
    assetKey: 'roppi_genma',
    accentColor: '#d977ff',
  },
};

export const WAVE_DEFINITIONS: readonly WaveDefinition[] = [
  {
    waveId: 'wave-1',
    waveNumber: 1,
    title: '第一波：神社参道の先陣',
    backgroundKey: 'wave1',
    bgmKey: 'wave1',
    enemySlots: [
      { slot: 0, enemyId: 'ko_oni', questionPriority: 1, initialAtb: 70 },
      { slot: 1, enemyId: 'karakasa', questionPriority: 2 },
      { slot: 2, enemyId: 'hitodama', questionPriority: 3 },
    ],
  },
  {
    waveId: 'wave-2',
    waveNumber: 2,
    title: '第二波：大鬼の門番',
    backgroundKey: 'wave2',
    bgmKey: 'wave2',
    enemySlots: [
      { slot: 0, enemyId: 'o_oni', questionPriority: 1 },
      { slot: 1, enemyId: 'ko_oni', questionPriority: 2 },
      { slot: 2, enemyId: 'hitodama', questionPriority: 3 },
    ],
  },
  {
    waveId: 'wave-3',
    waveNumber: 3,
    title: '最終波：日本語魔王・六臂言魔',
    backgroundKey: 'wave3',
    bgmKey: 'wave3',
    enemySlots: [
      { slot: 0, enemyId: 'roppi_genma', questionPriority: 1 },
    ],
  },
];

export function getEnemyDefinition(enemyId: string): EnemyDefinition {
  const def = ENEMY_DEFINITIONS[enemyId];
  if (!def) throw new Error(`Unknown enemyId: ${enemyId}`);
  return def;
}
