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
      ['sakura', 3780, -100, 170],
    ],
    hints: [
      {
        x: 150, y: 444, title: '⛩ Goal',
        ja: '右の鳥居で ACT を押せばクリア！ お宝を5つ集めるとパーフェクト。',
        en: 'Head right and use ACT or E at the gate. All 5 treasures earn a perfect clear.',
      },
      {
        x: 1190, y: 444, title: '🌸 Magic Mirror',
        ja: '花びらの上で3回ジャンプ！ 鏡を取ると岩を壊せるよ。',
        en: 'Jump 3 times on the petals. Collect the mirror to smash rocks.',
      },
      {
        x: 1690, y: 444, title: '🔑 Shrine Key',
        ja: 'すぐ右のすき間から橋の下へ。金色のブロックのクイズで鍵を手に入れよう。',
        en: 'Drop through the gap on the right. Solve the gold quiz block below the bridge for a key.',
      },
      {
        x: 2000, y: 660, title: '🔒 Sun Magatama',
        ja: '鍵を取ったら右のすき間から地上へ。上の木の足場で金色の錠前を叩こう。',
        en: 'Exit up the right shaft. Hit the gold lock above the wooden platform with your key.',
      },
      {
        x: 3160, y: 444, title: '☁ Sky Sanctuary',
        ja: '空中でもう一度ジャンプを押すと飛行ON！スティックや方向キーで自由に飛べるよ。女神になると空の封印を壊せるよ。',
        en: 'Tap jump again in midair to toggle flight ON, then steer freely in any direction! The Goddess can break the sky seal.',
      },
    ],
    riddles: [
      {
        id: 'riddle-sakura-jump',
        kind: 'jump-in-zone',
        zone: { x: 1150, y: 260, w: 270, h: 200 },
        requiredCount: 3,
        reward: { itemId: 'relic-mirror', x: 1320, y: 360 },
        banner: '🌸 鏡が出たよ！ / Grab the mirror!',
      },
    ],
    breakables: [
      {
        id: 'brk-crate-1',
        kind: 'crate',
        x: 235,
        y: 396,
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
      { id: 'blk-02', x: 1440, y: 276, questionId: 'n5-amida-01', reward: { itemId: 'heal-dango' } },
      { id: 'blk-03', x: 1560, y: 276, questionId: 'n5-order-01', reward: { itemId: 'relic-mirror', fallbackItemId: 'heal-dango' } },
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
        lockHint: '🔑 橋の下の金色の？へ / Find the gold ? below the bridge',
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
      { id: 'en-pink-1', enemyTypeId: 'kegare-pink', x: 470, y: 444, minX: 350, maxX: 490 },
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

export const TEST_STAGE = {
  id: 'stage-feel-lab',
  isTestStage: true,
  name: 'Game Feel Test Gym',
  jaName: '操作感テストステージ',
  subtitle: 'Test accel, skid brake, variable jump, coyote/buffer, air control & combat feel',
  length: 4240,
  minY: -220,
  maxY: 700,
  pitY: 690,
  spawn: { x: 80, y: 444 },
  goal: { x: 4060, y: 444 },
  checkpoints: [
    { id: 'lab-cp-start', x: 80, y: 444 },
    { id: 'lab-cp-jump', x: 1020, y: 444 },
    { id: 'lab-cp-coyote', x: 1730, y: 444 },
    { id: 'lab-cp-combat', x: 3160, y: 444 },
  ],
  // [x, top, width, height, style?]
  terrain: [
    // Zone 1: Flat Accel / Decel / Turn-Brake Runway
    [0, 444, 960, 180, 'stone'],
    // Zone 2: Variable Jump Height Staircase (+56, +100, +144)
    [960, 444, 740, 180, 'stone'],
    [1080, 388, 120, 22, 'wood'],
    [1250, 344, 130, 22, 'wood'],
    [1430, 300, 150, 22, 'wood'],
    // High drop platform to test heavy landing squash & dust
    [1480, 190, 130, 22, 'wood'],
    // Zone 3: Coyote Time & Jump Buffer Gap Gauntlet (with safe recovery floor below)
    [1700, 444, 160, 180, 'stone'],
    [1980, 444, 140, 36, 'wood'],
    [2255, 444, 140, 36, 'wood'],
    [2545, 444, 160, 180, 'stone'],
    [1860, 560, 685, 80, 'stone'],
    [2475, 502, 70, 20, 'wood'],
    // Zone 4: Air Control & Flight Pillar Course
    [2705, 444, 420, 180, 'stone'],
    [2770, 336, 110, 22, 'wood'],
    [2930, 244, 120, 22, 'wood'],
    [2770, 144, 130, 22, 'cloud'],
    [2960, 56, 180, 24, 'cloud'],
    // Zone 5: Combat Feel Arena (Hitstop / Knockback / Screen Shake / All Forms)
    [3125, 444, 1115, 180, 'stone'],
    [3250, 352, 130, 22, 'wood'],
    [3450, 352, 130, 22, 'wood'],
  ],
  decor: [
    ['andon', 200, 444, 72],
    ['andon', 400, 444, 72],
    ['andon', 600, 444, 72],
    ['andon', 800, 444, 72],
    ['sakura', 1620, 444, 180],
    ['kasa-cloud', 2840, 146, 84],
    ['balloon', 3050, 58, 86],
    ['andon', 3200, 444, 76],
    ['andon', 3920, 444, 76],
  ],
  hints: [
    {
      id: 'lab-hint-run',
      x: 150,
      y: 444,
      title: '1. 移動・慣性・急停止ブレーキ',
      ja: '左右に走って急反転してみよう！加速・減速・切り返しブレーキと砂埃を確認。',
      en: 'Run & reverse quickly to feel acceleration, deceleration inertia, skid braking, and dust!',
    },
    {
      id: 'lab-hint-jump',
      x: 1020,
      y: 444,
      title: '2. 可変ジャンプ・着地演出',
      ja: '短押し小ジャンプと長押し大ジャンプを打ち分けよう！高所着地の伸縮も確認。',
      en: 'Compare short tap vs full hold jump heights, apex hang-time, and squash/stretch landings!',
    },
    {
      id: 'lab-hint-coyote',
      x: 1780,
      y: 444,
      title: '3. コヨーテタイム & 先行入力',
      ja: '足場の端を飛び出した直後のジャンプと、着地直前の先行入力を試そう！',
      en: 'Test jumping just after leaving a ledge (coyote time) and pressing Jump just before landing (buffer)!',
    },
    {
      id: 'lab-hint-combat',
      x: 3180,
      y: 444,
      title: '4. 戦闘手応えアリーナ',
      ja: '攻撃でヒットストップ・ノックバック・画面振動を確認！上の足場で覚醒形態も試せます。',
      en: 'Test hitstop, enemy knockback, and screen shake! Grab relics above or open ⚙ Tune to switch forms & respawn enemies.',
    },
  ],
  riddles: [],
  breakables: [
    { id: 'lab-brk-crate', kind: 'crate', x: 3680, y: 396, w: 48, h: 48, requiredBreakPower: 1, requiredHint: 'Attack (J / ATK)' },
    { id: 'lab-brk-rock', kind: 'rock', x: 3760, y: 384, w: 52, h: 60, requiredBreakPower: 2, requiredHint: 'Amaterasu or higher' },
    { id: 'lab-brk-seal', kind: 'seal', x: 3845, y: 378, w: 54, h: 66, requiredBreakPower: 3, requiredHint: 'Goddess Amaterasu' },
  ],
  blocks: [],
  // Relics placed on low platforms for instant form testing (no collectibles so save isn't polluted)
  collections: [],
  testPickups: [
    { id: 'lab-pk-mirror', itemId: 'relic-mirror', x: 3315, y: 314 },
    { id: 'lab-pk-magatama', itemId: 'relic-magatama', x: 3515, y: 314 },
    { id: 'lab-pk-dango', itemId: 'heal-dango', x: 3220, y: 406 },
  ],
  enemies: [
    { id: 'lab-en-oni-1', enemyTypeId: 'oni', x: 3340, y: 444, minX: 3230, maxX: 3540 },
    { id: 'lab-en-flame-1', enemyTypeId: 'kegare-flame', x: 3480, y: 444, minX: 3320, maxX: 3640 },
    { id: 'lab-en-kara-1', enemyTypeId: 'karakasa', x: 3560, y: 444, minX: 3420, maxX: 3660 },
    { id: 'lab-en-horn-1', enemyTypeId: 'kegare-horn', x: 3610, y: 444, minX: 3350, maxX: 3670 },
    { id: 'lab-en-hito-1', enemyTypeId: 'hitodama', x: 3460, y: 260, minX: 3280, maxX: 3660 },
  ],
}

export const ALL_STAGES = [...STAGES, TEST_STAGE]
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
