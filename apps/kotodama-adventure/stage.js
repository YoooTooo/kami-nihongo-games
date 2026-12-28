import { ALL_ITEMS, ENEMY_TYPES, FORMS } from './data.js'

export const config = {
  width: 960,
  height: 540,
  minViewWidth: 480,
  tile: 48,
  bodyWidth: 32,
  bodyHeight: 54,
  gravity: 1600,
  step: 1 / 120,
  coyoteTime: 0.1,
  jumpBuffer: 0.12,
  maxHearts: 3,
  invulnDuration: 1.25,
}

export const STAGES = [
  {
    id: 'stage-001',
    name: 'Sakura Shrine Sanctuary',
    jaName: '桜宮の聖域',
    subtitle: 'Normal route playable as Lux · Awaken to reach hidden treasures',
    length: 4320,
    minY: -280,
    maxY: 820,
    pitY: 810,
    spawn: { x: 100, y: 444 },
    goal: { x: 4100, y: 424 },
    checkpoints: [
      { id: 'cp-start', x: 100, y: 444 },
      { id: 'cp-sakura', x: 1120, y: 444 },
      { id: 'cp-cellar', x: 1920, y: 660 },
      { id: 'cp-mid', x: 2940, y: 444 },
      { id: 'cp-goal', x: 3850, y: 424 },
    ],
    // [x, top, width, height, style?]  style: 'stone' (default) | 'wood' | 'cloud'
    terrain: [
      // Zone 1: Entrance Shrine
      [0, 444, 720, 180, 'stone'],
      [200, 354, 150, 26, 'wood'],
      [510, 336, 200, 26, 'wood'],
      [720, 396, 260, 228, 'stone'],
      // Zone 2: Sakura Courtyard
      [1080, 444, 720, 180, 'stone'],
      // Zone 3: Main Bridge & Underground Cellar (enter at x=1800..1900, exit at x=2420..2520)
      [1900, 444, 520, 38, 'stone'],
      [1740, 660, 820, 160, 'stone'],
      [1802, 558, 96, 24, 'wood'],
      [2422, 552, 96, 24, 'wood'],
      // Zone 4: Mid Terrace, Awakening High Route & Sealed Ledge
      [2520, 396, 260, 228, 'stone'],
      [2890, 444, 600, 180, 'stone'],
      [2160, 260, 320, 28, 'wood'],
      [2640, 230, 360, 28, 'wood'],
      // Zone 5: Stepping Stone & Goal Shrine Terrace
      [3580, 392, 130, 30, 'wood'],
      [3800, 424, 520, 200, 'stone'],
      // Sky Sanctuary (Goddess Amaterasu 8s flight route)
      [3040, 70, 180, 24, 'cloud'],
      [3300, -40, 200, 24, 'cloud'],
      [3560, -100, 320, 28, 'cloud'],
    ],
    decor: [
      ['andon', 180, 444, 82],
      ['kirikabu', 810, 396, 72],
      ['sakura', 1320, 444, 210],
      ['jizou', 1640, 444, 94],
      ['andon', 2240, 660, 82],
      ['jizou', 2190, 260, 84],
      ['kirikabu', 2650, 396, 72],
      ['take', 3180, 444, 150],
      ['andon', 3890, 424, 84],
      ['kasa-cloud', 3130, 72, 92],
      ['balloon', 3400, -40, 96],
      ['sakura', 3780, -100, 170],
    ],
    hints: [
      {
        id: 'hint-tutorial',
        x: 150,
        y: 444,
        title: 'Shrine Guide',
        ja: '移動・ジャンプ・空中長押しで飛行・Jで攻撃！',
        en: 'Move ←→ · Space Jump · Hold Space in air to Fly · J Attack · Goal is open anytime!',
      },
      {
        id: 'hint-sakura-riddle',
        x: 1210,
        y: 444,
        title: '桜のなぞ (Sakura Riddle)',
        ja: '大きな桜の下で 3回ジャンプせよ',
        en: 'Hint: Jump 3 times under the big sakura tree to awaken a sacred relic!',
      },
      {
        id: 'hint-cellar-riddle',
        x: 2010,
        y: 660,
        title: '地下のなぞ (Cellar Riddle)',
        ja: '灯籠の右の岩を壊せ（アマテラスの力）',
        en: 'Hint: Break the cracked rock to the right of the lantern using Amaterasu’s power!',
      },
      {
        id: 'hint-sky-sanctuary',
        x: 3420,
        y: 444,
        title: '天空の聖域 (Sky Sanctuary)',
        ja: '女神の翼で雲の上へ',
        en: 'Hint: Unlock the sealed ? block above with the Shrine Key, awaken Goddess Amaterasu, and fly to the clouds!',
      },
    ],
    riddles: [
      {
        id: 'riddle-sakura-jump',
        kind: 'jump-in-zone',
        zone: { x: 1240, y: 260, w: 170, h: 200 },
        requiredCount: 3,
        reward: { itemId: 'relic-mirror', x: 1320, y: 336 },
        banner: '桜の封印が解けた！ Sacred Mirror appeared!',
      },
    ],
    breakables: [
      {
        id: 'brk-crate-1',
        kind: 'crate',
        x: 545,
        y: 288,
        w: 48,
        h: 48,
        requiredBreakPower: 1,
        requiredHint: 'Hit with Attack (J / ATK)',
      },
      {
        id: 'brk-rock-cellar',
        kind: 'rock',
        x: 2300,
        y: 600,
        w: 52,
        h: 60,
        requiredBreakPower: 2,
        requiredHint: 'Requires Amaterasu (Sacred Mirror)',
      },
      {
        id: 'brk-rock-high',
        kind: 'rock',
        x: 2270,
        y: 200,
        w: 52,
        h: 60,
        requiredBreakPower: 2,
        requiredHint: 'Requires Amaterasu (Sacred Mirror)',
      },
      {
        id: 'brk-seal-sky',
        kind: 'seal',
        x: 3630,
        y: -166,
        w: 54,
        h: 66,
        requiredBreakPower: 3,
        requiredHint: 'Requires Goddess Amaterasu (Sun Magatama)',
      },
    ],
    // 10 contemplative ? blocks spanning choice, amidakuji, sentence, item-order
    blocks: [
      { id: 'blk-01', x: 380, y: 276, questionId: 'n5-choice-01', reward: { itemId: 'heal-dango' } },
      { id: 'blk-02', x: 1150, y: 276, questionId: 'n5-amida-01', reward: { itemId: 'heal-dango' } },
      { id: 'blk-03', x: 1540, y: 276, questionId: 'n5-order-01', reward: { itemId: 'relic-mirror', fallbackItemId: 'heal-dango' } },
      { id: 'blk-04', x: 2100, y: 492, questionId: 'n5-items-01', reward: { itemId: 'key-shrine' } },
      { id: 'blk-05', x: 2050, y: 276, questionId: 'n5-choice-02', reward: { itemId: 'heal-dango' } },
      { id: 'blk-06', x: 3020, y: 276, questionId: 'n5-choice-03', reward: { itemId: 'heal-dango' } },
      {
        id: 'blk-07-locked',
        x: 2810,
        y: 62,
        questionId: 'n5-amida-02',
        requiredItem: 'key-shrine',
        consumeItemOnSolve: true,
        lockHint: 'Locked! Find the Shrine Key in the Underground Cellar.',
        reward: { itemId: 'relic-magatama' },
      },
      { id: 'blk-08', x: 3260, y: 276, questionId: 'n5-order-02', reward: { itemId: 'heal-dango' } },
      { id: 'blk-09', x: 3380, y: -204, questionId: 'n5-items-02', reward: { itemId: 'heal-dango' } },
      { id: 'blk-10', x: 3920, y: 256, questionId: 'n5-choice-04', reward: { itemId: 'heal-dango' } },
    ],
    // 5 Stage 1 Collectibles (REQUIRED for PERFECT, optional for CLEAR)
    collections: [
      { placementId: 's1-col-01', itemId: 'omamori', x: 275, y: 318, requiredForm: 'lux' },
      { placementId: 's1-col-02', itemId: 'daruma', x: 655, y: 300, requiredForm: 'lux' },
      { placementId: 's1-col-03', itemId: 'onigiri', x: 2410, y: 624, requiredForm: 'amaterasu' },
      { placementId: 's1-col-04', itemId: 'kitsune-mask', x: 2405, y: 224, requiredForm: 'amaterasu' },
      { placementId: 's1-col-05', itemId: 'maneki-neko', x: 3785, y: -136, requiredForm: 'goddess' },
    ],
    // Showcases all 4 enemy behaviors across Yokai & Chibi-Kegare families
    enemies: [
      { id: 'en-pink-1', enemyTypeId: 'kegare-pink', x: 290, y: 444, minX: 210, maxX: 460 },
      { id: 'en-oni-1', enemyTypeId: 'oni', x: 840, y: 396, minX: 735, maxX: 950 },
      { id: 'en-flame-1', enemyTypeId: 'kegare-flame', x: 1440, y: 444, minX: 1360, maxX: 1680 },
      { id: 'en-hito-1', enemyTypeId: 'hitodama', x: 1600, y: 330, minX: 1460, maxX: 1740 },
      { id: 'en-mark-1', enemyTypeId: 'kegare-mark', x: 2160, y: 660, minX: 2040, maxX: 2270 },
      { id: 'en-kara-1', enemyTypeId: 'karakasa', x: 2240, y: 444, minX: 2100, maxX: 2390 },
      { id: 'en-horn-1', enemyTypeId: 'kegare-horn', x: 3060, y: 444, minX: 2920, maxX: 3320 },
      { id: 'en-tail-1', enemyTypeId: 'kegare-tail', x: 2740, y: 230, minX: 2660, maxX: 2950 },
      { id: 'en-ears-1', enemyTypeId: 'kegare-ears', x: 3340, y: 444, minX: 3180, maxX: 3450 },
      { id: 'en-smoke-1', enemyTypeId: 'kegare-smoke', x: 3460, y: 20, minX: 3260, maxX: 3620 },
    ],
  },
]

export const stage = STAGES[0]

export function validateStage(st, questionsMap){
  const errors = []
  const checkUnique = (list, key, label) => {
    const seen = new Set()
    for(const item of list){
      const val = item[key]
      if(!val || seen.has(val)) errors.push(`Duplicate or missing ${label}: ${val}`)
      seen.add(val)
    }
  }
  checkUnique(st.checkpoints, 'id', 'checkpoint')
  checkUnique(st.blocks, 'id', 'block')
  checkUnique(st.breakables, 'id', 'breakable')
  checkUnique(st.collections, 'placementId', 'collection placement')
  checkUnique(st.enemies, 'id', 'enemy')

  for(const b of st.blocks){
    if(questionsMap && !questionsMap.has(b.questionId)) errors.push(`Missing question: ${b.questionId}`)
    if(b.requiredItem && !ALL_ITEMS[b.requiredItem]) errors.push(`Unknown requiredItem: ${b.requiredItem}`)
    if(b.reward?.itemId && !ALL_ITEMS[b.reward.itemId]) errors.push(`Unknown reward item: ${b.reward.itemId}`)
  }
  for(const c of st.collections){
    if(!ALL_ITEMS[c.itemId]) errors.push(`Unknown collectible item: ${c.itemId}`)
    if(c.requiredForm && !FORMS[c.requiredForm]) errors.push(`Unknown form: ${c.requiredForm}`)
  }
  for(const e of st.enemies){
    if(!ENEMY_TYPES[e.enemyTypeId]) errors.push(`Unknown enemyTypeId: ${e.enemyTypeId}`)
  }
  return errors
}
