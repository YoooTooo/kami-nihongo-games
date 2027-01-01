import { ALL_ITEMS, COLLECTIBLE_CATALOG, COLLECTIBLE_IDS, ENEMY_TYPES, FORMS } from './data.js'
import { ALL_STAGES, config as c, STAGES, TEST_STAGE, validateStage } from './stage.js'
import { draw, getItemIconDataUrl } from './render.js'
import { sfx } from './audio.js'
import { createSaveStore } from './save.js'
import { renderPuzzleModal } from './puzzles.js'
import { createPhysicsState } from './physics.js'
import { createDevPanel } from './devpanel.js'
import { createTutorial } from './tutorial.js'

const el = id => document.getElementById(id)
const canvas = document.querySelector('canvas')
const held = new Map()
const questions = new Map()
const physics = createPhysicsState()
let stage = STAGES[0]

const pauseMenu = el('pauseMenu')
let pausedAt = 0
let pauseDuration = 0
function gameTime(now = performance.now()){
  return (pausedAt || now) - pauseDuration
}

let mode = 'title' // title | playing | impact | quiz | hint | clear | collection
let previousMode = 'title'
let player, blocks, breakables, pickups, enemies, projectiles, effects, particles, solids
let camera = { x: 0, y: 0, lookX: 0, focusY: 0, shakeX: 0, shakeY: 0 }
let shakeState = { remaining: 0, duration: 0, mag: 0 }
let hitstopRemaining = 0
let checkpoint = stage.checkpoints[0]
let activatedCheckpoints = new Set([stage.checkpoints[0].id])
let collectedPlacements = new Set()
let inventoryKeys = 0
let awakenedForms = new Set(['lux'])
let riddleCounts = new Map()
let solvedRiddles = new Set()
let activeBlock = null
let activePuzzle = null
let coyote = 0
let jumpBuffer = 0
let attackHeldSince = 0
let queuedAttack = null
const ATTACK_BUFFER_MS = 140
const SPECIAL_CHARGE_MS = 467
let attackCooldownUntil = 0
let downHoldTime = 0
const stick = { pointerId: null, x: 0, y: 0 }
const stickEl = el('stick')
const stickKnobEl = el('stickKnob')
const stickDirEls = stickEl ? {
  up: stickEl.querySelector('.vstick-dir.up'),
  down: stickEl.querySelector('.vstick-dir.down'),
  left: stickEl.querySelector('.vstick-dir.left'),
  right: stickEl.querySelector('.vstick-dir.right'),
} : null
const STICK_DEADZONE = 0.22
const STICK_UP_Y = -0.58
const STICK_DOWN_Y = 0.78
const STICK_DOWN_MAX_X = 0.40
const DROP_HOLD_STICK_SEC = 0.13
const DROP_HOLD_KEY_SEC = 0.08
let impactTimer = 0
let respawnFlash = 0
let lastSkidSfx = 0
let lastSkidDust = 0
let lastFootDust = 0
let toast = null
let activeContext = null // { type: 'hint'|'goal', data, label }
let devPanel = null
let tutorial = null
let pendingAutoTutorial = false

function showToast(text, color = '#ffe27a', durationMs = 2200){
  toast = { text, color, until: gameTime() + durationMs }
}

const saveStore = createSaveStore(msg => showToast(msg, '#ff9e9e', 3500))

function resize(){
  const cw = canvas.clientWidth, ch = canvas.clientHeight
  if(!cw || !ch) return
  const ratio = cw / ch
  if(c.height * ratio < c.minViewWidth){
    canvas.width = c.minViewWidth
    canvas.height = Math.round(c.minViewWidth / ratio)
  }else{
    canvas.width = Math.round(c.height * ratio)
    canvas.height = c.height
  }
  clearInputs()
}
new ResizeObserver(resize).observe(canvas)
resize()

function clearInputs(){
  held.clear()
  attackHeldSince = 0
  downHoldTime = 0
  queuedAttack = null
  resetStick()
  if(player) player.flying = false
}

function setScreen(next){
  mode = next
  el('pause').hidden = !['playing', 'quiz', 'hint'].includes(next)
  clearInputs()
  for(const id of ['title', 'quiz', 'hint', 'clear', 'collection']){
    el(id).hidden = id !== next
  }
  const pad = el('pad')
  pad.style.visibility = next === 'playing' ? 'visible' : 'hidden'
  pad.style.pointerEvents = next === 'playing' ? '' : 'none'
  if(next === 'title') renderTitleStageList()
}

function rebuildSolids(){
  const terrainSolids = stage.terrain.map(([x, y, w, h, style = 'stone']) => ({
    x,
    y,
    w,
    h,
    kind: 'terrain',
    style,
    oneWay: style === 'wood' || style === 'cloud',
  }))
  const activeBreakables = breakables.filter(b => !b.broken)
  solids = [...terrainSolids, ...blocks, ...activeBreakables]
}

function approach(current, target, maxDelta){
  if(current < target) return Math.min(target, current + maxDelta)
  if(current > target) return Math.max(target, current - maxDelta)
  return target
}

function triggerHitstop(ms){
  if(!ms || ms <= 0) return
  hitstopRemaining = Math.max(hitstopRemaining, ms / 1000)
}

function triggerShake(mag, durationMs = physics.shakeDurationMs){
  if(!mag || mag <= 0 || !durationMs || durationMs <= 0) return
  if(mag >= shakeState.mag || shakeState.remaining <= 0){
    shakeState.mag = mag
    shakeState.duration = durationMs / 1000
    shakeState.remaining = durationMs / 1000
  }
}

function applySquash(sx, sy){
  if(!player) return
  const strength = physics.squashStretch
  if(strength <= 0) return
  player.scaleX = 1 + (sx - 1) * strength
  player.scaleY = 1 + (sy - 1) * strength
}

function spawnDust(x, y, count, spreadVx, upVy, color = '#f2e8d2'){
  const mult = physics.dustIntensity
  if(mult <= 0) return
  const n = Math.max(1, Math.round(count * mult))
  for(let i = 0; i < n; i++){
    if(particles.length > 140) particles.shift()
    const life = 0.22 + Math.random() * 0.2
    particles.push({
      kind: 'dust',
      x: x + (Math.random() - 0.5) * 14,
      y: y - Math.random() * 4,
      vx: (Math.random() - 0.5) * spreadVx,
      vy: -Math.random() * upVy - 14,
      gravity: 160,
      drag: 4.5,
      size: 3.5 + Math.random() * 3.5,
      color,
      life,
      maxLife: life,
      alpha: 0.72,
    })
  }
}

function spawnLandingDust(x, y, strength){
  const mult = physics.dustIntensity
  if(mult <= 0) return
  const pairs = Math.max(1, Math.round((2 + strength * 4) * mult))
  for(let i = 0; i < pairs; i++){
    for(const side of [-1, 1]){
      if(particles.length > 140) particles.shift()
      const life = 0.22 + Math.random() * 0.2
      particles.push({
        kind: 'dust',
        x: x + side * (4 + Math.random() * 8),
        y: y - 2,
        vx: side * (55 + Math.random() * 95) * (0.6 + strength * 0.65),
        vy: -(20 + Math.random() * 55) * (0.5 + strength * 0.7),
        gravity: 200,
        drag: 5.5,
        size: 3.5 + strength * 3 + Math.random() * 2,
        color: '#f5ecd8',
        life,
        maxLife: life,
        alpha: 0.78,
      })
    }
  }
}

function spawnHitSparks(x, y, dir = 1, color = '#ffe885', count = 8){
  for(let i = 0; i < count; i++){
    if(particles.length > 140) particles.shift()
    const angle = (Math.random() - 0.5) * 1.6 + (dir >= 0 ? 0 : Math.PI)
    const speed = 150 + Math.random() * 240
    const life = 0.14 + Math.random() * 0.14
    particles.push({
      kind: 'spark',
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 35,
      gravity: 340,
      drag: 4,
      size: 2.5 + Math.random() * 2,
      color: i % 2 ? '#ffffff' : color,
      life,
      maxLife: life,
      alpha: 1,
    })
  }
}

function spawnDebris(x, y, colorA = '#c9935b', colorB = '#6a5f78', count = 10){
  for(let i = 0; i < count; i++){
    if(particles.length > 140) particles.shift()
    const life = 0.35 + Math.random() * 0.3
    particles.push({
      kind: 'debris',
      x: x + (Math.random() - 0.5) * 24,
      y: y + (Math.random() - 0.5) * 24,
      vx: (Math.random() - 0.5) * 260,
      vy: -120 - Math.random() * 220,
      gravity: 980,
      drag: 1.2,
      size: 5 + Math.random() * 5,
      color: i % 2 ? colorA : colorB,
      life,
      maxLife: life,
      alpha: 0.95,
    })
  }
}

function spawnStageEnemies(){
  enemies = stage.enemies.map((e, i) => {
    const spec = ENEMY_TYPES[e.enemyTypeId]
    return {
      ...e,
      w: spec.w,
      h: spec.h,
      x: e.x,
      y: spec.behavior === 'float' ? e.y : e.y - spec.h,
      baseY: e.y,
      vy: 0,
      kbVx: 0,
      kbVy: 0,
      dir: i % 2 ? -1 : 1,
      hp: spec.hp,
      purified: false,
      purifyStart: 0,
      purifyDuration: 540,
      hitUntil: 0,
      hopTimer: spec.hopDelay || 0.8,
      chargeState: 'patrol',
      chargeTimer: 0,
      seed: i * 1.37,
    }
  })
}

function resetStage(targetMode = 'playing', stageId = stage.id){
  const foundStage = ALL_STAGES.find(s => s.id === stageId)
  if(foundStage) stage = foundStage

  clearTimeout(impactTimer)
  impactTimer = 0
  hitstopRemaining = 0
  shakeState = { remaining: 0, duration: 0, mag: 0 }
  const lux = FORMS.lux
  player = {
    x: stage.spawn.x,
    y: stage.spawn.y - c.bodyHeight,
    w: c.bodyWidth,
    h: c.bodyHeight,
    vx: 0,
    vy: 0,
    right: true,
    standing: true,
    standingPlatform: null,
    dropPlatform: null,
    dropUntil: 0,
    dropNeedRelease: false,
    airUppercutUsed: false,
    walk: false,
    skidding: false,
    jumpedThisAir: false,
    moveState: 'GROUND',
    scaleX: 1,
    scaleY: 1,
    lean: 0,
    hoverLean: 0,
    hoverPoseUntil: 0,
    form: 'lux',
    hearts: c.maxHearts,
    flightGauge: lux.flightCapacity,
    flying: false,
    canFlyThisAir: false,
    landUntil: 0,
    hurtUntil: 0,
    invulnUntil: 0,
    awakenUntil: 0,
    attack: null,
  }
  const messages = stage.isTestStage ? [] : stage.hints.map(hint => ({
    x: hint.x - c.tile / 2, y: hint.y - 168, hint,
  }))
  blocks = [...stage.blocks, ...messages].map(b => ({
    ...b,
    w: c.tile,
    h: c.tile,
    kind: 'block',
    state: b.requiredItem ? 'locked' : 'available',
    hit: undefined,
  }))
  breakables = stage.breakables.map(b => ({ ...b, broken: false, shakeUntil: 0 }))
  pickups = [
    ...stage.collections.map(col => ({
      id: col.placementId,
      placementId: col.placementId,
      itemId: col.itemId,
      x: col.x,
      y: col.y,
      taken: false,
    })),
    ...(stage.testPickups || []).map(tp => ({
      id: tp.id,
      placementId: null,
      itemId: tp.itemId,
      x: tp.x,
      y: tp.y,
      taken: false,
    })),
  ]
  spawnStageEnemies()
  projectiles = []
  effects = []
  particles = []
  checkpoint = stage.checkpoints[0]
  activatedCheckpoints = new Set([checkpoint.id])
  collectedPlacements = new Set()
  inventoryKeys = 0
  awakenedForms = new Set(['lux'])
  riddleCounts = new Map()
  solvedRiddles = new Set()
  activeBlock = null
  activePuzzle = null
  coyote = jumpBuffer = attackCooldownUntil = respawnFlash = 0
  lastSkidSfx = lastSkidDust = lastFootDust = 0
  toast = null
  activeContext = null
  rebuildSolids()
  updateCamera(0, true)
  setScreen(targetMode)
}

function renderTitleStageList(){
  const mainStage = STAGES[0]
  const rec = saveStore.getStageRecord(mainStage.id)
  const snap = saveStore.getSnapshot()
  const status = rec.perfect
    ? '<span class="badge perfect">★ PERFECT</span>'
    : rec.cleared
      ? '<span class="badge cleared">CLEAR</span>'
      : '<span class="badge">NEW</span>'
  el('stageMeta').innerHTML = `${mainStage.name} (${mainStage.jaName}) ${status} · Best ${rec.bestCollected}/${mainStage.collections.length} · Collection ${snap.discoveredItemIds.length}/${COLLECTIBLE_IDS.length}`
}

function renderCollectionModal(){
  const snap = saveStore.getSnapshot()
  const discovered = new Set(snap.discoveredItemIds)
  el('colSummary').textContent = `Discovered ${discovered.size} / ${COLLECTIBLE_IDS.length} Japanese Treasures`
  const grid = el('colGrid')
  grid.replaceChildren()
  for(const itemId of COLLECTIBLE_IDS){
    const item = COLLECTIBLE_CATALOG[itemId]
    const found = discovered.has(itemId)
    const card = document.createElement('div')
    card.className = 'col-card' + (found ? ' found' : ' unknown')
    const icon = document.createElement('img')
    icon.src = getItemIconDataUrl(itemId, found)
    icon.alt = found ? item.en : 'Undiscovered'
    const title = document.createElement('strong')
    title.textContent = found ? `${item.ja} (${item.en})` : '???'
    const note = document.createElement('small')
    note.textContent = found ? item.note : item.category
    card.append(icon, title, note)
    grid.appendChild(card)
  }
}

function openCollection(){
  sfx.click()
  previousMode = mode
  renderCollectionModal()
  setScreen('collection')
}

// Spawn a dynamic pickup (from solved block or stage riddle)
function spawnPickup(itemId, x, y){
  pickups.push({
    id: `dyn-${Date.now()}-${Math.random()}`,
    placementId: null,
    itemId,
    x,
    y,
    taken: false,
  })
}

function addEffect(x, y, colorA = '#ffe05b', colorB = '#fffbea', duration = 360){
  effects.push({ x, y, start: gameTime(), duration, colorA, colorB })
}

function grantItem(pickup, now){
  const item = ALL_ITEMS[pickup.itemId]
  if(!item) return
  pickup.taken = true

  if(item.category === 'relic'){
    const target = item.targetForm
    if(awakenedForms.has(target)){
      showToast(`${item.en} already awakened!`, '#ffe27a')
      return
    }
    awakenedForms.add(target)
    player.form = target
    player.flightGauge = FORMS[target].flightCapacity
    player.awakenUntil = now + 900
    sfx.awaken()
    addEffect(player.x + player.w / 2, player.y + player.h / 2, '#ffe478', '#8af3ff', 600)
    showToast(`✦ AWAKENED: ${FORMS[target].name} (${FORMS[target].jaName})!`, '#ffe478', 3200)
    return
  }

  if(item.category === 'key'){
    inventoryKeys++
    for(const b of blocks){
      if(b.state === 'locked' && b.requiredItem === item.id) b.state = 'available'
    }
    sfx.collect()
    addEffect(pickup.x, pickup.y, '#ffd166', '#ffffff')
    showToast(`🔑 鍵を入手！右上の錠前へ / Find the lock above ↗`, '#ffd166', 2800)
    return
  }

  if(item.category === 'consumable'){
    const healed = player.hearts < c.maxHearts
    player.hearts = Math.min(c.maxHearts, player.hearts + (item.heal || 1))
    sfx.heal()
    addEffect(pickup.x, pickup.y, '#74e39a', '#ffffff')
    showToast(healed ? `♥ Restored Heart (${item.ja})` : `♥ Full Hearts! (${item.ja})`, '#8ef5bd', 1800)
    return
  }

  // Collectible treasure!
  if(pickup.placementId) collectedPlacements.add(pickup.placementId)
  const isNew = saveStore.discoverItem(item.id)
  sfx.collect()
  addEffect(pickup.x, pickup.y, '#ffe478', '#ff9ebb', 460)
  showToast(
    `${isNew ? '★ NEW! ' : '✦ '}${item.ja} (${item.en}) · ${collectedPlacements.size}/${stage.collections.length}`,
    '#ffe478',
    2600,
  )
}

function triggerBlock(block, now){
  if(mode !== 'playing') return
  if(block.state === 'solved' || block.state === 'answering') return
  block.hit = now

  if(block.hint){
    sfx.bump()
    openHint(block.hint)
    return
  }
  if(block.state === 'locked'){
    if(block.requiredItem === 'key-shrine' && inventoryKeys > 0){
      block.state = 'available'
    }else{
      sfx.lock()
      showToast(block.lockHint || '🔒 Locked! Find the required key.', '#ffcf86', 2600)
      return
    }
  }

  const q = questions.get(block.questionId)
  if(!q) return
  activeBlock = block
  block.state = 'answering'
  sfx.bump()
  setScreen('impact')
  impactTimer = setTimeout(() => openQuizModal(block, q), 220)
}

function openQuizModal(block, q){
  el('prompt').textContent = q.prompt
  el('promptSub').textContent = q.subtitle || ''
  activePuzzle = renderPuzzleModal({
    question: q,
    bodyEl: el('puzzleBody'),
    feedbackEl: el('feedback'),
    continueBtn: el('next'),
    closeBtn: el('quizClose'),
    onSolved: () => {
      if(block.state === 'solved') return
      block.state = 'solved'
      if(block.requiredItem === 'key-shrine' && block.consumeItemOnSolve && inventoryKeys > 0){
        inventoryKeys--
      }
      if(block.reward?.itemId){
        let rewardId = block.reward.itemId
        const spec = ALL_ITEMS[rewardId]
        if(spec?.category === 'relic' && awakenedForms.has(spec.targetForm) && block.reward.fallbackItemId){
          rewardId = block.reward.fallbackItemId
        }
        if(rewardId === 'key-shrine'){
          grantItem({ itemId: rewardId, x: player.x, y: player.y }, gameTime())
        }else{
          spawnPickup(rewardId, block.x + block.w / 2, block.y - 34)
        }
      }
    },
    onClose: closeQuiz,
  })
  setScreen('quiz')
}

function closeQuiz(){
  clearTimeout(impactTimer)
  if(activeBlock && activeBlock.state === 'answering'){
    activeBlock.state = (activeBlock.requiredItem && inventoryKeys <= 0) ? 'locked' : 'available'
  }
  activeBlock = null
  activePuzzle = null
  setScreen('playing')
}

function openHint(h){
  sfx.click()
  el('hintTitle').textContent = h.title
  el('hintJa').textContent = h.ja
  el('hintEn').textContent = h.en
  if(h.ja) sfx.speak(h.ja)
  setScreen('hint')
}

function showClearCard(){
  setScreen('clear')
  window.KamiGameResults.mount(el('clear'), {
    gameName: 'Kotodama Adventure',
    language: 'en',
    characterAsset: { src: new URL('../../asset/' + FORMS[player.form].sprite, import.meta.url).href, frameWidth: 256, frameHeight: 256, stripWhiteBg: false },
    primaryMetric: { label: 'Treasures', value: stage.isTestStage ? '—' : collectedPlacements.size + '/' + stage.collections.length },
    secondaryMetrics: [{ label: 'Final Form', value: FORMS[player.form].name }],
    achievementMessage: el('clearHeading').textContent,
    retryButton: el('retry'),
    titleButton: el('back'),
  })
}

function finishStage(){
  sfx.clear()
  if(stage.isTestStage){
    el('clearHeading').textContent = '🧪 TEST GYM COMPLETE!'
    el('score').textContent = `Final Form: ${FORMS[player.form].name} · Stage 1 save data is untouched`
    el('clearIcons').replaceChildren()
    showClearCard()
    return
  }

  const collectedIds = [...collectedPlacements]
  const total = stage.collections.length
  const perfect = collectedIds.length >= total
  const result = {
    gameId: 'kotodama-adventure',
    stageId: stage.id,
    cleared: true,
    perfect,
    collectedPlacementIds: collectedIds,
    collectedCount: collectedIds.length,
    totalCollectibles: total,
    finalForm: player.form,
  }
  saveStore.recordStageClear(result)

  el('clearHeading').textContent = perfect ? '★ PERFECT CLEAR! ★' : 'STAGE CLEAR!'
  el('score').textContent = `Treasures ${result.collectedCount} / ${result.totalCollectibles} · Final Form: ${FORMS[player.form].name}`
  const row = el('clearIcons')
  row.replaceChildren()
  for(const col of stage.collections){
    const got = collectedPlacements.has(col.placementId)
    const item = COLLECTIBLE_CATALOG[col.itemId]
    const slot = document.createElement('div')
    slot.className = 'clear-slot' + (got ? ' got' : '')
    const img = document.createElement('img')
    img.src = getItemIconDataUrl(col.itemId, got)
    img.alt = got ? item.en : 'Not collected'
    const cap = document.createElement('span')
    cap.textContent = got ? item.ja : '???'
    slot.append(img, cap)
    row.appendChild(slot)
  }
  showClearCard()
}

function startAttack(kind, now, direction = 0){
  if(mode !== 'playing') return
  // Jump can cancel a slash or dash immediately, but never a charged skill.
  const cancel = kind === 'uppercut' && (player.attack?.kind === 'normal' || player.attack?.kind === 'dash')
  if(now < attackCooldownUntil && !cancel){
    // Keep one recent tap so a slightly early press can chain into the next strike.
    if(attackCooldownUntil - now <= ATTACK_BUFFER_MS){
      queuedAttack = { kind, direction, expires: now + ATTACK_BUFFER_MS }
    }
    return
  }
  queuedAttack = null
  if(direction) player.right = direction > 0
  const form = FORMS[player.form]
  let skill = form.skills[kind] || form.skills.normal
  let chained = false
  let aimAngle = 0
  if(kind === 'uppercut'){
    skill = {
      ...form.skills.normal,
      motionKey: 'uppercut',
      activeStart: 0,
      activeEnd: 0.24,
      duration: 0.34,
      cooldown: 0.34,
      hitbox: { x: -26, y: -122, w: 100, h: 108 },
    }
  }else if(player.flying && (kind === 'normal' || kind === 'dash')){
    kind = 'hover'
    chained = now < (player.hoverPoseUntil || 0) || player.attack?.kind === 'hover'
    skill = {
      ...form.skills.normal,
      motionKey: 'cast',
      duration: chained ? 0.325 : 0.355,
      activeStart: chained ? 0.08 : 0.105,
      activeEnd: chained ? 0.21 : 0.24,
      cooldown: chained ? 0.26 : 0.27,
      projectile: { speed: 540, radius: 12, life: 0.62, pierce: false, color: form.badgeColor },
    }
    const facing = player.right ? 1 : -1
    aimAngle = hoverShotAngle(
      player.x + player.w / 2 + facing * 24,
      player.y + player.h - 29,
      facing,
      skill.projectile.speed * skill.projectile.life,
    )
    player.hoverPoseUntil = now + skill.duration * 1000 + 220
  }
  player.attack = {
    kind,
    skill,
    chained,
    aimAngle,
    start: now,
    end: now + skill.duration * 1000,
    hitIds: new Set(),
    firedProjectile: false,
  }
  attackCooldownUntil = now + skill.cooldown * 1000
  if(skill.dashSpeed){
    player.vx = (player.right ? 1 : -1) * skill.dashSpeed * physics.moveSpeedScale
    applySquash(1.16, 0.88)
    spawnDust(player.x + player.w / 2, player.y + player.h, 5, 90, 45, '#ffe89e')
  }else if(kind !== 'hover'){
    applySquash(1.08, 0.94)
  }
  if(kind === 'special') sfx.special()
  else sfx.attack()
}

function triggerContextAction(){
  if(mode !== 'playing' || !activeContext) return
  if(activeContext.type === 'hint') openHint(activeContext.data)
  else if(activeContext.type === 'goal') finishStage()
}

function hurtPlayer(sourceX, now){
  if(player.invulnUntil > now) return
  player.hearts = Math.max(0, player.hearts - 1)
  player.invulnUntil = now + c.invulnDuration * 1000
  player.hurtUntil = now + 260
  player.flying = false
  player.vy = -340
  player.vx = (player.x + player.w / 2 < sourceX ? -1 : 1) * 260
  applySquash(0.84, 1.18)
  triggerHitstop(Math.max(40, physics.hitstopMs * 1.1))
  triggerShake(physics.shakeIntensity * 1.35, physics.shakeDurationMs * 1.2)
  spawnHitSparks(player.x + player.w / 2, player.y + player.h / 2, player.vx >= 0 ? 1 : -1, '#ff7b89', 9)
  sfx.hurt()

  if(player.hearts <= 0){
    respawnAtCheckpoint(now, 'Returned to checkpoint (Awakening & items kept!)')
  }
}

function respawnAtCheckpoint(now, message){
  sfx.fall()
  const form = FORMS[player.form]
  Object.assign(player, {
    x: checkpoint.x,
    y: checkpoint.y - c.bodyHeight,
    vx: 0,
    vy: 0,
    standing: true,
    standingPlatform: null,
    dropPlatform: null,
    dropUntil: 0,
    dropNeedRelease: false,
    airUppercutUsed: false,
    walk: false,
    skidding: false,
    jumpedThisAir: false,
    scaleX: 1,
    scaleY: 1,
    lean: 0,
    hoverLean: 0,
    hoverPoseUntil: 0,
    flying: false,
    canFlyThisAir: false,
    hearts: c.maxHearts,
    flightGauge: form.flightCapacity,
    invulnUntil: now + 900,
    hurtUntil: 0,
    attack: null,
  })
  coyote = jumpBuffer = 0
  respawnFlash = now
  if(message) showToast(message, '#ffd89c', 2200)
}

function hitBreakable(br, power, now){
  if(br.broken) return
  const cx = br.x + br.w / 2
  const cy = br.y + br.h / 2
  if(power >= br.requiredBreakPower){
    br.broken = true
    rebuildSolids()
    sfx.breakObj()
    triggerHitstop(physics.hitstopMs * 1.35)
    triggerShake(physics.shakeIntensity * 1.35, physics.shakeDurationMs * 1.25)
    addEffect(cx, cy, '#ffd166', '#c4a8ff', 420)
    spawnDebris(cx, cy, br.kind === 'crate' ? '#c9884f' : '#8d819e', br.kind === 'seal' ? '#ffe478' : '#4a4359', 12)
    showToast('Path opened!', '#8ef5bd', 1400)
  }else{
    br.shakeUntil = now + 260
    triggerShake(Math.min(4, physics.shakeIntensity * 0.45), 90)
    sfx.lock()
    showToast(br.requiredHint, '#ffcf86', 2200)
  }
}

function damageEnemy(en, damage, now, opts = {}){
  if(en.purified) return
  en.hp -= damage
  en.hitUntil = now + 260

  const cx = en.x + en.w / 2
  const cy = en.y + en.h / 2
  const knockDir = opts.dir ?? (cx >= player.x + player.w / 2 ? 1 : -1)
  const knockScale = opts.knockScale ?? 1
  const spec = ENEMY_TYPES[en.enemyTypeId]

  // Apply knockback velocity to enemy
  en.kbVx = knockDir * physics.enemyKnockbackX * knockScale
  if(spec.behavior !== 'float'){
    en.kbVy = physics.enemyKnockbackY * knockScale
  }
  if(en.chargeState === 'windup'){
    en.chargeState = 'patrol'
    en.chargeTimer = 0
  }

  // Subtle melee recoil on attacker for crisp contact weight
  if(opts.melee && physics.attackerRecoilX > 0){
    player.vx = -knockDir * physics.attackerRecoilX
  }

  const killed = en.hp <= 0
  triggerHitstop(physics.hitstopMs * (killed ? 1.4 : 1.0))
  triggerShake(
    physics.shakeIntensity * (killed ? 1.25 : opts.heavy ? 1.25 : 1.0),
    physics.shakeDurationMs * (killed ? 1.15 : 1.0),
  )
  spawnHitSparks(cx, cy, knockDir, killed ? '#8ef5bd' : '#ffe885', killed ? 12 : 8)

  if(killed){
    en.purified = true
    en.purifyStart = now
    sfx.purify()
    addEffect(cx, cy, '#8ef5bd', '#ffe89e', 420)
  }else{
    sfx.hitImpact()
    sfx.stomp()
  }
}

const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

function updateShake(dt){
  if(shakeState.remaining > 0){
    shakeState.remaining = Math.max(0, shakeState.remaining - dt)
    const decay = shakeState.duration > 0 ? shakeState.remaining / shakeState.duration : 0
    const amp = shakeState.mag * decay * decay
    camera.shakeX = (Math.random() * 2 - 1) * amp
    camera.shakeY = (Math.random() * 2 - 1) * amp
  }else{
    camera.shakeX = 0
    camera.shakeY = 0
  }
}

function updateParticles(dt){
  for(let i = particles.length - 1; i >= 0; i--){
    const pt = particles[i]
    pt.life -= dt
    if(pt.life <= 0){
      particles.splice(i, 1)
      continue
    }
    pt.vx *= Math.exp(-(pt.drag || 0) * dt)
    pt.vy += (pt.gravity || 0) * dt
    pt.x += pt.vx * dt
    pt.y += pt.vy * dt
  }
}

function updateCamera(dt = 1 / 60, snap = false){
  const anchorX = canvas.width < 640 ? 0.34 : 0.42
  const desiredLook = (player.right ? 1 : -1) * physics.camLookaheadX
  if(snap){
    camera.lookX = desiredLook
  }else{
    const lookAlpha = 1 - Math.exp(-physics.camLookaheadSmooth * dt)
    camera.lookX += (desiredLook - camera.lookX) * lookAlpha
  }

  const rawTargetX = player.x + player.w / 2 + camera.lookX - canvas.width * anchorX
  const targetX = Math.max(0, Math.min(Math.max(0, stage.length - canvas.width), rawTargetX))

  const anchorY = 0.62
  const maxCamY = Math.max(stage.minY, stage.maxY - canvas.height)
  const playerFocusY = player.y - canvas.height * anchorY
  if(snap){
    camera.focusY = playerFocusY
  }else{
    const dy = playerFocusY - camera.focusY
    const dz = physics.camDeadzoneY
    if(Math.abs(dy) > dz){
      camera.focusY += dy > 0 ? dy - dz : dy + dz
    }
  }
  const targetY = Math.max(stage.minY, Math.min(maxCamY, camera.focusY))

  if(snap){
    camera.x = targetX
    camera.y = targetY
  }else{
    const alphaX = 1 - Math.exp(-physics.camSmoothX * dt)
    const alphaY = 1 - Math.exp(-physics.camSmoothY * dt)
    camera.x += (targetX - camera.x) * alphaX
    camera.y += (targetY - camera.y) * alphaY
  }
}

function checkJumpRiddles(now){
  for(const r of stage.riddles){
    if(solvedRiddles.has(r.id) || r.kind !== 'jump-in-zone') continue
    const z = r.zone
    const cx = player.x + player.w / 2
    const cy = player.y + player.h / 2
    if(cx >= z.x && cx <= z.x + z.w && cy >= z.y && cy <= z.y + z.h){
      const next = (riddleCounts.get(r.id) || 0) + 1
      riddleCounts.set(r.id, next)
      if(next >= r.requiredCount){
        solvedRiddles.add(r.id)
        sfx.riddle()
        addEffect(r.reward.x, r.reward.y, '#ffe478', '#ff9ebb', 600)
        const alreadyAwake = awakenedForms.has(ALL_ITEMS[r.reward.itemId]?.targetForm)
        if(!alreadyAwake) spawnPickup(r.reward.itemId, r.reward.x, r.reward.y)
        showToast(alreadyAwake ? '🌸 桜の封印が解けた！ / Sakura seal lifted!' : r.banner, '#ffe478', 3200)
      }
    }
  }
}

// Aim once at launch. Only targets inside the forward cone can bend a shot.
function hoverShotAngle(x, y, facing, range){
  let angle = 0
  let nearest = range
  for(const en of enemies){
    if(en.purified || !ENEMY_TYPES[en.enemyTypeId].harmful) continue
    const dx = (en.x + en.w / 2 - x) * facing
    const dy = en.y + en.h / 2 - y
    if(dx <= 0 || Math.abs(dy) > dx * 0.75) continue
    const distance = Math.hypot(dx, dy)
    if(distance < nearest){
      nearest = distance
      angle = Math.atan2(dy, dx)
    }
  }
  return angle
}

function step(dt, now){
  updateShake(dt)
  updateParticles(dt)

  // Hitstop freezes world physics briefly while keeping shake & sparks vibrant
  if(hitstopRemaining > 0){
    hitstopRemaining = Math.max(0, hitstopRemaining - dt)
    updateCamera(dt, false)
    return
  }

  const p = player
  const form = FORMS[p.form]
  const wasStanding = p.standing
  const { mx, my, dir, keyDown } = getMoveVector()
  const strictDown = isStrictDownInput()

  // Spring squash & stretch smoothly back to 1.0
  const spring = 1 - Math.exp(-16 * dt)
  p.scaleX += (1 - p.scaleX) * spring
  p.scaleY += (1 - p.scaleY) * spring

  // Track coyote & jump buffer (coyote never triggers after already jumping)
  if(p.standing){
    coyote = physics.coyoteTime
    p.jumpedThisAir = false
  }else{
    coyote = Math.max(0, coyote - dt)
  }
  jumpBuffer = Math.max(0, jumpBuffer - dt)

  // Drop through one-way wood/cloud platforms with deliberate straight-down input
  if(p.standing && p.standingPlatform?.oneWay){
    if(strictDown){
      if(!p.dropNeedRelease){
        downHoldTime += dt
        p.scaleX = approach(p.scaleX, 1.07, 1.8 * dt)
        p.scaleY = approach(p.scaleY, 0.91, 1.8 * dt)
        const requiredHold = keyDown ? DROP_HOLD_KEY_SEC : DROP_HOLD_STICK_SEC
        if(downHoldTime >= requiredHold){
          p.dropPlatform = p.standingPlatform
          p.dropUntil = now + 260
          p.dropNeedRelease = true
          p.y += 5
          p.vy = Math.max(p.vy, 110)
          p.standing = false
          p.standingPlatform = null
          p.canFlyThisAir = true
          coyote = 0
          downHoldTime = 0
          spawnDust(p.x + p.w / 2, p.y + p.h, 3, 70, 22, '#efe5cf')
        }
      }
    }else{
      downHoldTime = 0
      p.dropNeedRelease = false
    }
  }else{
    downHoldTime = 0
    if(!strictDown) p.dropNeedRelease = false
  }

  // Ground / Coyote / Buffered Jump
  if(jumpBuffer > 0 && coyote > 0 && !p.jumpedThisAir){
    p.vy = -form.jump * physics.jumpScale
    p.standing = false
    p.standingPlatform = null
    p.jumpedThisAir = true
    p.canFlyThisAir = false
    coyote = 0
    jumpBuffer = 0
    applySquash(0.84, 1.18)
    spawnDust(p.x + p.w / 2, p.y + p.h, 5, 110, 48)
    sfx.jump()
    checkJumpRiddles(now)
  }

  // Flight: once toggled ON in mid-air, steer freely in 2D with the stick/arrows (no need to hold JUMP)
  if(p.flying){
    if(p.standing || p.flightGauge <= 0){
      p.flying = false
    }else{
      p.flightGauge = Math.max(0, p.flightGauge - dt)
      if(p.flightGauge <= 0){
        p.flying = false
      }else{
        const inHoverShot = p.attack?.kind === 'hover' && now < p.attack.end
        if(Math.abs(my) > 0.05){
          const targetVy = my * form.flightRise * physics.moveSpeedScale * (inHoverShot ? 0.72 : 1)
          p.vy = approach(p.vy, targetVy, form.flightRise * 7.5 * dt)
        }else{
          p.vy *= Math.exp(-16 * dt)
        }
      }
    }
  }

  if(queuedAttack && now >= attackCooldownUntil){
    const next = queuedAttack
    queuedAttack = null
    if(now <= next.expires && (!next.direction || next.direction === dir)){
      startAttack(next.kind, now, next.direction)
    }
  }

  // Horizontal movement: acceleration, deceleration inertia, turnaround brake, ground vs air control
  const maxSpeed = (p.flying ? form.flightSpeed : form.speed) * physics.moveSpeedScale
  const inHurt = p.hurtUntil > now
  const inDash = Boolean(p.attack && p.attack.skill.dashSpeed && (now - p.attack.start) < p.attack.skill.duration * 620)
  p.skidding = false

  if(inHurt){
    // Hurt knockback smoothly bleeds off
    p.vx = approach(p.vx, 0, 900 * dt)
  }else if(inDash){
    // Preserve dash burst momentum with light drag
    p.vx = approach(p.vx, (p.right ? 1 : -1) * maxSpeed, 650 * dt)
  }else if(p.standing){
    if(dir !== 0){
      const reversing = dir * p.vx < 0 && Math.abs(p.vx) > 25
      if(reversing){
        if(Math.abs(p.vx) >= physics.skidThreshold){
          p.skidding = true
          if(now - lastSkidDust > 48){
            lastSkidDust = now
            spawnDust(p.x + p.w / 2 + (p.vx > 0 ? 8 : -8), p.y + p.h, 2, 70, 36, '#fff0c8')
          }
          if(now - lastSkidSfx > 190){
            lastSkidSfx = now
            sfx.skid()
          }
        }
        p.vx = approach(p.vx, dir * maxSpeed, physics.turnBrakeDecel * dt)
      }else{
        const target = dir * maxSpeed
        // If exceeding maxSpeed (e.g. post-dash), decelerate gently rather than hard clamping
        if(Math.abs(p.vx) > maxSpeed && Math.sign(p.vx) === dir){
          p.vx = approach(p.vx, target, physics.groundDecel * dt)
        }else{
          p.vx = approach(p.vx, target, physics.groundAccel * dt)
        }
      }
    }else{
      if(Math.abs(p.vx) >= physics.skidThreshold && now - lastSkidDust > 60){
        lastSkidDust = now
        spawnDust(p.x + p.w / 2, p.y + p.h, 1, 55, 25, '#eee4cc')
      }
      p.vx = approach(p.vx, 0, physics.groundDecel * dt)
    }
  }else if(p.flying){
    if(Math.abs(mx) > 0.05){
      p.vx = approach(p.vx, mx * maxSpeed, physics.airAccel * 1.65 * dt)
    }else{
      p.vx = approach(p.vx, 0, physics.airDecel * 2.4 * dt)
    }
  }else{
    // Airborne movement: distinct air accel / decel / air turnaround
    const airMax = maxSpeed * physics.airMaxSpeedScale
    if(dir !== 0){
      const reversing = dir * p.vx < 0 && Math.abs(p.vx) > 20
      const accel = reversing ? physics.airTurnDecel : physics.airAccel
      if(Math.abs(p.vx) > airMax && Math.sign(p.vx) === dir){
        p.vx = approach(p.vx, dir * airMax, physics.airDecel * dt)
      }else{
        p.vx = approach(p.vx, dir * airMax, accel * dt)
      }
    }else{
      p.vx = approach(p.vx, 0, physics.airDecel * dt)
    }
  }

  p.walk = Math.abs(p.vx) > 22
  if(dir && !inHurt && !inDash) p.right = dir > 0

  // Subtle lean on sprint / turnaround skid
  let targetLean = 0
  if(p.skidding){
    targetLean = p.vx > 0 ? -0.13 : 0.13
  }else if(p.standing && Math.abs(p.vx) > maxSpeed * 0.65){
    targetLean = (p.vx > 0 ? 1 : -1) * 0.045
  }
  p.lean += (targetLean - p.lean) * (1 - Math.exp(-14 * dt))

  const targetHoverLean = p.flying && !p.attack && (Math.abs(p.vx) <= 105 || now < (p.hoverPoseUntil || 0))
    ? Math.max(-1, Math.min(1, p.vx / 260)) * 0.14
    : 0
  p.hoverLean += (targetHoverLean - p.hoverLean) * (1 - Math.exp(-12 * dt))

  // Subtle running footstep dust at high ground speed
  if(p.standing && !p.skidding && Math.abs(p.vx) > maxSpeed * 0.78 && now - lastFootDust > 170){
    lastFootDust = now
    spawnDust(p.x + p.w / 2 - Math.sign(p.vx) * 10, p.y + p.h, 1, 35, 22, '#ebe0c9')
  }

  // Apply horizontal displacement & solid collision (one-way platforms don't block sides)
  const dx = p.vx * dt
  p.x = Math.max(0, Math.min(stage.length - p.w, p.x + dx))
  for(const s of solids){
    if(s.oneWay) continue
    if(overlap(p, s)){
      p.x = dx >= 0 ? s.x - p.w : s.x + s.w
      p.vx = 0
    }
  }

  // Vertical physics with apex hang-time & faster fall gravity
  if(!p.flying){
    let grav = physics.gravity
    if(Math.abs(p.vy) < physics.apexVyThreshold){
      grav *= physics.apexGravityMult
    }else if(p.vy > 0){
      grav *= physics.fallGravityMult
    }
    p.vy += grav * dt
  }
  p.vy = Math.min(p.vy, physics.maxFallSpeed)
  const preLandVy = p.vy
  const prevBottom = p.y + p.h
  p.y += p.vy * dt
  p.standing = false
  p.standingPlatform = null

  for(const s of solids){
    if(!overlap(p, s)) continue
    if(s.oneWay){
      // Pass freely upward/through from below, or downward when dropping / flying straight down
      if(p.vy < 0 || prevBottom > s.y + 4) continue
      if(p.dropPlatform === s && now < p.dropUntil) continue
      if(p.flying && strictDown) continue
      p.y = s.y - p.h
      p.vy = 0
      p.standing = true
      p.standingPlatform = s
      p.flying = false
      p.canFlyThisAir = false
      p.jumpedThisAir = false
      p.airUppercutUsed = false
      p.flightGauge = Math.min(form.flightCapacity, p.flightGauge + form.flightCapacity * 2.4 * dt)
      break
    }
    const rising = p.vy < 0
    p.y = rising ? s.y + s.h : s.y - p.h
    p.vy = 0
    if(!rising){
      // Only recharge flight gauge on safe terrain/solid tops (not wall contacts)
      p.standing = true
      p.standingPlatform = s
      p.flying = false
      p.canFlyThisAir = false
      p.jumpedThisAir = false
      p.airUppercutUsed = false
      p.flightGauge = Math.min(form.flightCapacity, p.flightGauge + form.flightCapacity * 2.4 * dt)
    }else if(s.kind === 'block'){
      triggerBlock(s, now)
      return
    }
    break
  }

  // Landing feedback: impact-scaled squash, radial dust puffs, heavy-drop thump
  if(!wasStanding && p.standing){
    const impact = Math.min(1, Math.max(0.18, preLandVy / 650))
    p.landUntil = now + 95
    applySquash(1 + 0.24 * impact, 1 - 0.22 * impact)
    spawnLandingDust(p.x + p.w / 2, p.y + p.h, impact)
    if(preLandVy > 540){
      triggerShake(Math.min(3.5, physics.shakeIntensity * 0.45), 95)
      sfx.landHard()
    }else{
      sfx.land()
    }
  }

  // Track telemetry state label
  if(p.flying) p.moveState = 'FLY'
  else if(!p.standing) p.moveState = Math.abs(p.vy) < physics.apexVyThreshold ? 'APEX' : p.vy < 0 ? 'RISE' : 'FALL'
  else if(p.skidding) p.moveState = 'SKID'
  else if(p.walk) p.moveState = 'RUN'
  else p.moveState = 'IDLE'

  // Recharge gauge smoothly while standing on safe ground
  if(p.standing && p.flightGauge < form.flightCapacity){
    p.flightGauge = Math.min(form.flightCapacity, p.flightGauge + form.flightCapacity * 2.2 * dt)
  }

  // Resolve melee strikes and launch ranged attacks.
  if(p.attack){
    if(now >= p.attack.end){
      p.attack = null
    }else{
      const elapsed = (now - p.attack.start) / 1000
      const sk = p.attack.skill
      if(elapsed >= sk.activeStart && elapsed <= sk.activeEnd){
        if(p.attack.kind !== 'hover'){
          const hx = p.right ? p.x + p.w / 2 + sk.hitbox.x : p.x + p.w / 2 - sk.hitbox.x - sk.hitbox.w
          const hy = p.y + p.h + sk.hitbox.y
          const box = { x: hx, y: hy, w: sk.hitbox.w, h: sk.hitbox.h }
          for(const en of enemies){
            if(en.purified || p.attack.hitIds.has(en.id)) continue
            if(!ENEMY_TYPES[en.enemyTypeId].harmful) continue
            if(overlap(box, en)){
              p.attack.hitIds.add(en.id)
              damageEnemy(en, sk.damage, now, {
                dir: p.right ? 1 : -1,
                melee: true,
                heavy: p.attack.kind !== 'normal',
                knockScale: p.attack.kind === 'special' ? 1.25 : p.attack.kind === 'dash' ? 1.15 : 1.0,
              })
            }
          }
          for(const br of breakables){
            if(br.broken || p.attack.hitIds.has(br.id)) continue
            if(overlap(box, br)){
              p.attack.hitIds.add(br.id)
              hitBreakable(br, sk.breakPower, now)
            }
          }
        }
        if(sk.projectile && !p.attack.firedProjectile){
          p.attack.firedProjectile = true
          const facing = p.right ? 1 : -1
          const x = p.x + p.w / 2 + facing * 24
          const y = p.attack.kind === 'hover' ? p.y + p.h - 29 : p.y + p.h * 0.45
          const speed = sk.projectile.speed
          const angle = p.attack.kind === 'hover' ? hoverShotAngle(x, y, facing, speed * sk.projectile.life) : 0
          p.attack.aimAngle = angle
          if(p.attack.kind === 'hover'){
            spawnHitSparks(x, y, facing, sk.projectile.color, 5)
          }
          projectiles.push({
            x, y,
            vx: facing * speed * Math.cos(angle),
            vy: speed * Math.sin(angle),
            radius: sk.projectile.radius,
            life: sk.projectile.life,
            pierce: sk.projectile.pierce,
            color: sk.projectile.color,
            damage: sk.damage,
            breakPower: sk.breakPower,
            hitIds: new Set(),
          })
        }
      }
    }
  }

  // Update projectiles
  for(let i = projectiles.length - 1; i >= 0; i--){
    const pr = projectiles[i]
    pr.x += pr.vx * dt
    pr.y += pr.vy * dt
    pr.life -= dt
    const pBox = { x: pr.x - pr.radius, y: pr.y - pr.radius, w: pr.radius * 2, h: pr.radius * 2 }
    let remove = pr.life <= 0
    for(const en of enemies){
      if(en.purified || pr.hitIds.has(en.id) || !ENEMY_TYPES[en.enemyTypeId].harmful) continue
      if(overlap(pBox, en)){
        pr.hitIds.add(en.id)
        damageEnemy(en, pr.damage, now, {
          dir: pr.vx >= 0 ? 1 : -1,
          melee: false,
          heavy: true,
          knockScale: 1.15,
        })
        if(!pr.pierce){ remove = true; break }
      }
    }
    if(!remove){
      for(const br of breakables){
        if(br.broken || pr.hitIds.has(br.id)) continue
        if(overlap(pBox, br)){
          pr.hitIds.add(br.id)
          hitBreakable(br, pr.breakPower, now)
          remove = true
          break
        }
      }
    }
    if(remove) projectiles.splice(i, 1)
  }

  // Update enemies & player/enemy interactions (stomp vs contact damage + knockback physics)
  for(const en of enemies){
    if(en.purified) continue
    const spec = ENEMY_TYPES[en.enemyTypeId]

    // Knockback slide & hop decay
    const hasKb = Math.abs(en.kbVx) > 8 || Math.abs(en.kbVy) > 8
    if(hasKb){
      en.x = Math.max(en.minX, Math.min(en.maxX - en.w, en.x + en.kbVx * dt))
      en.kbVx = approach(en.kbVx, 0, 1200 * dt)
      if(spec.behavior !== 'float'){
        en.kbVy += physics.gravity * dt
        en.y += en.kbVy * dt
        if(en.y + en.h >= en.baseY){
          en.y = en.baseY - en.h
          en.kbVy = 0
        }
      }
    }else if(spec.behavior === 'float'){
      en.x += en.dir * spec.speed * dt
      if(en.x <= en.minX){ en.x = en.minX; en.dir = 1 }
      if(en.x + en.w >= en.maxX){ en.x = en.maxX - en.w; en.dir = -1 }
      en.y = en.baseY + Math.sin(now / 320 + en.seed) * (spec.floatAmp || 24)
    }else if(spec.behavior === 'charge'){
      if(en.chargeState === 'patrol'){
        en.x += en.dir * spec.speed * dt
        if(en.x <= en.minX){ en.x = en.minX; en.dir = 1 }
        if(en.x + en.w >= en.maxX){ en.x = en.maxX - en.w; en.dir = -1 }
        const sameBand = Math.abs(p.y + p.h - (en.y + en.h)) < 48
        const dist = (p.x + p.w / 2) - (en.x + en.w / 2)
        if(sameBand && Math.abs(dist) < 220){
          en.dir = dist >= 0 ? 1 : -1
          en.chargeState = 'windup'
          en.chargeTimer = spec.windup || 0.55
        }
      }else if(en.chargeState === 'windup'){
        en.chargeTimer -= dt
        if(en.chargeTimer <= 0){
          en.chargeState = 'dash'
          en.chargeTimer = 0.65
        }
      }else{
        en.x += en.dir * (spec.chargeSpeed || 220) * dt
        en.chargeTimer -= dt
        if(en.x <= en.minX || en.x + en.w >= en.maxX || en.chargeTimer <= 0){
          en.x = Math.max(en.minX, Math.min(en.maxX - en.w, en.x))
          en.chargeState = 'patrol'
        }
      }
    }else{
      // Patrol or Hop
      en.x += en.dir * spec.speed * dt
      if(en.x <= en.minX){ en.x = en.minX; en.dir = 1 }
      if(en.x + en.w >= en.maxX){ en.x = en.maxX - en.w; en.dir = -1 }
      if(spec.behavior === 'hop'){
        en.vy += physics.gravity * dt
        en.y += en.vy * dt
        if(en.y + en.h >= en.baseY){
          en.y = en.baseY - en.h
          en.vy = 0
          en.hopTimer -= dt
          if(en.hopTimer <= 0){
            en.vy = -(spec.jump || 360)
            en.hopTimer = spec.hopDelay || 0.85
          }
        }
      }
    }

    // Check collision with player
    if(spec.harmful && overlap(p, en)){
      const falling = p.vy > 40
      const feetNearTop = (p.y + p.h) - en.y <= Math.max(20, en.h * 0.55)
      if(falling && feetNearTop && spec.stompable){
        p.vy = -440
        p.standing = false
        p.canFlyThisAir = true
        applySquash(0.84, 1.18)
        damageEnemy(en, 1, now, { knockScale: 0.6 })
      }else{
        hurtPlayer(en.x + en.w / 2, now)
      }
    }
  }

  // Pickups
  for(const pk of pickups){
    if(pk.taken) continue
    const box = { x: pk.x - 18, y: pk.y - 18, w: 36, h: 36 }
    if(overlap(p, box)) grantItem(pk, now)
  }

  // Checkpoints (activate cleanly by proximity, including underground cellar)
  for(const cp of stage.checkpoints){
    if(activatedCheckpoints.has(cp.id)) continue
    if(Math.abs(p.x - cp.x) < 60 && Math.abs((p.y + p.h) - cp.y) < 110){
      activatedCheckpoints.add(cp.id)
      checkpoint = cp
      sfx.checkpoint()
      showToast('✦ Checkpoint reached!', '#ffe27a', 1800)
    }
  }

  // Pit fall
  if(p.y > stage.pitY){
    respawnAtCheckpoint(now, 'Returned to checkpoint!')
  }

  // Context prompt (Signboards & Goal Torii — player chooses when to clear!)
  activeContext = null
  if(Math.abs((p.x + p.w / 2) - stage.goal.x) < 150 && Math.abs((p.y + p.h) - stage.goal.y) < 90){
    activeContext = { type: 'goal', label: '⛩ ACT / E でクリア · Finish' }
  }else if(stage.isTestStage){
    for(const h of stage.hints){
      if(Math.abs((p.x + p.w / 2) - h.x) < 52 && Math.abs((p.y + p.h) - h.y) < 70){
        activeContext = { type: 'hint', data: h, label: `📖 ${h.title} — Press E / ↑ or tap ACT` }
        break
      }
    }
  }
  const actBtn = el('actBtn')
  if(actBtn) actBtn.hidden = !activeContext

  // Prune finished particle effects
  for(let i = effects.length - 1; i >= 0; i--){
    if(now - effects[i].start >= effects[i].duration) effects.splice(i, 1)
  }

  updateCamera(dt, false)
}

// Unified directional input helpers (Virtual Stick + Keyboard)
function getMoveVector(){
  const actions = [...held.values()]
  const kx = Number(actions.includes('right')) - Number(actions.includes('left'))
  const ky = Number(actions.includes('down')) - Number(actions.includes('up'))
  const mx = kx || (Math.abs(stick.x) >= STICK_DEADZONE ? stick.x : 0)
  const my = ky || (Math.abs(stick.y) >= STICK_DEADZONE ? stick.y : 0)
  return {
    mx,
    my,
    dir: mx > 0.05 ? 1 : mx < -0.05 ? -1 : 0,
    keyDown: ky > 0,
    keyUp: ky < 0,
  }
}

function isUpInput(){
  const actions = [...held.values()]
  if(actions.includes('up')) return true
  return stick.y <= STICK_UP_Y && Math.abs(stick.y) > Math.abs(stick.x) * 1.15
}

function isStrictDownInput(){
  const actions = [...held.values()]
  if(actions.includes('down')) return true
  return stick.y >= STICK_DOWN_Y && Math.abs(stick.x) <= STICK_DOWN_MAX_X
}

function updateStickVisual(){
  if(!stickEl || !stickKnobEl) return
  const active = stick.pointerId !== null
  stickEl.classList.toggle('active', active)
  const maxR = Math.max(24, stickEl.clientWidth * 0.34)
  const px = Math.round(stick.x * maxR)
  const py = Math.round(stick.y * maxR)
  stickKnobEl.style.transform = `translate(calc(-50% + ${px}px), calc(-50% + ${py}px))`
  if(stickDirEls){
    stickDirEls.up?.classList.toggle('on', active && stick.y <= STICK_UP_Y && Math.abs(stick.y) > Math.abs(stick.x) * 1.15)
    stickDirEls.down?.classList.toggle('on', active && stick.y >= STICK_DOWN_Y && Math.abs(stick.x) <= STICK_DOWN_MAX_X)
    stickDirEls.left?.classList.toggle('on', active && stick.x <= -STICK_DEADZONE)
    stickDirEls.right?.classList.toggle('on', active && stick.x >= STICK_DEADZONE)
  }
}

function resetStick(){
  stick.pointerId = null
  stick.x = 0
  stick.y = 0
  updateStickVisual()
}

function updateStickFromEvent(e){
  if(!stickEl) return
  const rect = stickEl.getBoundingClientRect()
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  const maxR = Math.max(24, rect.width * 0.34)
  let dx = (e.clientX - cx) / maxR
  let dy = (e.clientY - cy) / maxR
  const mag = Math.hypot(dx, dy)
  if(mag > 1){
    dx /= mag
    dy /= mag
  }
  stick.x = dx
  stick.y = dy
  updateStickVisual()
}

if(stickEl){
  stickEl.onpointerdown = e => {
    if(mode !== 'playing') return
    e.preventDefault()
    stickEl.setPointerCapture(e.pointerId)
    stick.pointerId = e.pointerId
    updateStickFromEvent(e)
  }
  stickEl.onpointermove = e => {
    if(stick.pointerId !== e.pointerId) return
    e.preventDefault()
    updateStickFromEvent(e)
  }
  stickEl.onpointerup = stickEl.onpointercancel = stickEl.onlostpointercapture = e => {
    if(stick.pointerId !== e.pointerId) return
    resetStick()
  }
}

// Input handling (Keyboard + multi-touch Pointer Events)
function triggerUppercut(now){
  // Consume this press so releasing ATK cannot also fire a slash or special.
  attackHeldSince = 0
  const form = FORMS[player.form]
  const { dir } = getMoveVector()
  if(player.standing){
    player.vy = -form.jump * 0.86 * physics.jumpScale
    player.standing = false
    player.standingPlatform = null
    player.jumpedThisAir = true
    player.canFlyThisAir = true
    player.airUppercutUsed = true
    coyote = 0
    applySquash(0.84, 1.18)
    spawnDust(player.x + player.w / 2, player.y + player.h, 5, 110, 48)
    sfx.jump()
  }else if(player.flying){
    player.flying = false
    player.canFlyThisAir = true
    player.vy = -280
    player.airUppercutUsed = true
  }else if(!player.airUppercutUsed){
    player.vy = Math.min(player.vy, -340)
    player.airUppercutUsed = true
  }
  startAttack('uppercut', now, dir)
}

function pressAction(key, action){
  if(mode !== 'playing') return
  held.set(key, action)
  const now = gameTime()
  if(action === 'jump'){
    if(player.standing || coyote > 0){
      jumpBuffer = physics.jumpBuffer
    }else if(player.flying){
      // Tap JUMP while flying to drop cleanly
      player.flying = false
      player.canFlyThisAir = true
    }else if(player.flightGauge > 0){
      // Tap JUMP once in mid-air to engage stick-steered flight (no need to hold JUMP)
      player.flying = true
      player.canFlyThisAir = true
      player.vy = Math.min(player.vy, -80)
      player.hoverPoseUntil = now + 180
      applySquash(1.12, 0.9)
      spawnDust(player.x + player.w / 2, player.y + player.h, 4, 100, 30, '#ffe89e')
      sfx.jump()
    }else{
      jumpBuffer = physics.jumpBuffer
    }
  }else if(action === 'attack'){
    if(isUpInput()){
      triggerUppercut(now)
    }else{
      attackHeldSince = now
    }
  }else if(action === 'special'){
    const form = FORMS[player.form]
    startAttack(form.skills.special ? 'special' : 'normal', now)
  }else if(action === 'act'){
    triggerContextAction()
  }
}

function releaseAction(key, action){
  if(action === 'jump' && held.get(key) === 'jump'){
    if(mode === 'playing'){
      if(!player.standing) player.canFlyThisAir = true
      // Variable jump height: releasing early while ascending trims upward velocity cleanly (never cancels flight)
      if(!player.flying && player.vy < -120) player.vy *= physics.jumpCutMult
    }
  }else if(action === 'attack' && held.get(key) === 'attack' && attackHeldSince){
    const now = gameTime()
    const heldMs = now - attackHeldSince
    attackHeldSince = 0
    if(mode === 'playing'){
      const form = FORMS[player.form]
      const { dir } = getMoveVector()
      if(heldMs >= SPECIAL_CHARGE_MS && form.skills.special){
        startAttack('special', now)
      }else{
        startAttack(dir && form.skills.dash ? 'dash' : 'normal', now, dir)
      }
    }
  }
  held.delete(key)
}

const KEY_MAP = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  Space: 'jump',
  KeyJ: 'attack', KeyZ: 'attack',
  KeyK: 'special', KeyX: 'special',
  KeyE: 'act',
}

onkeydown = e => {
  if(e.repeat) return
  if(tutorial?.isActive()){
    tutorial.handleKey(e)
    return
  }
  if(e.code === 'Tab' || e.code === 'Backquote'){
    if(devPanel){ e.preventDefault(); devPanel.toggle() }
    return
  }
  if(pauseMenu.open) return
  if(e.code === 'Escape' && !el('pause').hidden){
    e.preventDefault()
    el('pause').click()
    return
  }
  if(e.target.closest('#siteHome, #pause')) return
  if(mode === 'title'){
    if(e.code === 'Enter' || e.code === 'Space'){
      if(!el('play').disabled){ e.preventDefault(); el('play').click() }
    }
    return
  }
  if(mode === 'collection'){
    if(e.code === 'Escape' || e.code === 'Enter'){ e.preventDefault(); el('colClose').click() }
    return
  }
  if(mode === 'hint'){
    if(e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space'){ e.preventDefault(); el('hintClose').click() }
    return
  }
  if(mode === 'clear'){
    if(el('clear').classList.contains('kami-covered') || e.target.closest('button,select,a')) return
    if(e.code === 'Enter' || e.code === 'Space'){ e.preventDefault(); el('retry').click() }
    else if(e.code === 'Escape'){ e.preventDefault(); el('back').click() }
    return
  }
  if(mode === 'quiz'){
    if(activePuzzle?.handleKey(e)){ e.preventDefault(); return }
    if((e.code === 'Enter' || e.code === 'Space') && !el('next').hidden){
      e.preventDefault(); el('next').click(); return
    }
    if(e.code === 'Escape' && !el('quizClose').hidden){
      e.preventDefault(); el('quizClose').click(); return
    }
    return
  }
  // At the Goal Torii, ArrowUp can also trigger Clear when not attacking; otherwise ArrowUp is Up!
  let action = KEY_MAP[e.code]
  if(e.code === 'ArrowUp' && activeContext?.type === 'goal' && player.standing && !attackHeldSince) action = 'act'
  if(!action || mode !== 'playing') return
  e.preventDefault()
  pressAction(e.code, action)
}

onkeyup = e => {
  const action = held.get(e.code)
  if(action) releaseAction(e.code, action)
}

for(const button of el('pad').querySelectorAll('button')){
  const action = button.dataset.action
  button.onpointerdown = e => {
    e.preventDefault()
    button.setPointerCapture(e.pointerId)
    pressAction(e.pointerId, action)
  }
  button.onlostpointercapture = button.onpointerup = e => {
    releaseAction(e.pointerId, action)
  }
}

const PORTRAIT_DISMISS_KEY = 'kotodama-adventure:portrait-dismissed'
const isCoarsePointer = matchMedia('(any-pointer:coarse)')
const isPortrait = matchMedia('(orientation:portrait)')
let portraitDismissed = false
try{ portraitDismissed = sessionStorage.getItem(PORTRAIT_DISMISS_KEY) === '1' }catch{}
let rotatePaused = false

function syncRotateOverlay(){
  const shouldShow = isCoarsePointer.matches && isPortrait.matches && !portraitDismissed
  rotatePaused = shouldShow
  el('rotateOverlay').hidden = !shouldShow
  if(shouldShow){
    clearInputs()
  }else if(pendingAutoTutorial && mode === 'playing' && tutorial && !tutorial.isActive()){
    pendingAutoTutorial = false
    tutorial.open()
  }
}

for(const evt of ['blur', 'orientationchange', 'resize', 'pointercancel', 'visibilitychange']){
  addEventListener(evt, () => { clearInputs(); syncRotateOverlay() })
}
isPortrait.addEventListener?.('change', syncRotateOverlay)
syncRotateOverlay()

el('portraitDismiss').onclick = () => {
  sfx.click()
  portraitDismissed = true
  try{ sessionStorage.setItem(PORTRAIT_DISMISS_KEY, '1') }catch{}
  syncRotateOverlay()
}

// Fullscreen toggle & 1-tap landscape switch (shown only where supported; gracefully hidden on iOS Safari)
const fsBtn = el('fullscreen')
const rotateLandscapeBtn = el('rotateLandscape')
const rotateHintEl = el('rotateHint')
if(document.fullscreenEnabled && document.documentElement.requestFullscreen){
  fsBtn.hidden = false
  if(rotateLandscapeBtn) rotateLandscapeBtn.hidden = false
  const syncFsIcon = () => { fsBtn.textContent = document.fullscreenElement ? '✕' : '⛶' }
  const enterLandscapeFullscreen = async () => {
    if(!document.fullscreenElement){
      await document.documentElement.requestFullscreen()
    }
    if(isCoarsePointer.matches && screen.orientation?.lock){
      await screen.orientation.lock('landscape')
    }
  }
  fsBtn.onclick = async () => {
    sfx.click()
    try{
      if(document.fullscreenElement){
        await document.exitFullscreen()
      }else{
        await enterLandscapeFullscreen()
      }
    }catch{}
    fsBtn.blur()
  }
  if(rotateLandscapeBtn){
    rotateLandscapeBtn.onclick = async () => {
      sfx.click()
      if(rotateHintEl) rotateHintEl.hidden = true
      try{
        await enterLandscapeFullscreen()
        resize()
        syncRotateOverlay()
      }catch{
        if(rotateHintEl){
          rotateHintEl.textContent = '自動切替できないブラウザです。端末の自動回転をONにして横向きにするか、このまま縦で遊べます。'
          rotateHintEl.hidden = false
        }
      }
      rotateLandscapeBtn.blur()
    }
  }
  document.addEventListener('fullscreenchange', () => { syncFsIcon(); resize(); syncRotateOverlay() })
  syncFsIcon()
}

// Developer Tuning Panel wiring (real-time physics tweaking & Test Gym helpers)
devPanel = createDevPanel({
  panelEl: el('devPanel'),
  toggleBtn: el('devToggle'),
  physics,
  actions: {
    notify: msg => showToast(msg, '#8ef5bd', 1800),
    selectStage: stageId => {
      sfx.click()
      resetStage('playing', stageId)
      showToast(stage.isTestStage ? '🧪 Feel Test Gym loaded!' : `▶ ${stage.name}`, '#ffe27a', 2000)
    },
    respawnEnemies: () => {
      sfx.click()
      spawnStageEnemies()
      breakables = stage.breakables.map(b => ({ ...b, broken: false, shakeUntil: 0 }))
      rebuildSolids()
      showToast('Training enemies & breakables respawned!', '#8ef5bd', 1600)
    },
    warpCombatArena: () => {
      sfx.click()
      if(!stage.isTestStage) resetStage('playing', TEST_STAGE.id)
      Object.assign(player, { x: 3180, y: 444 - c.bodyHeight, vx: 0, vy: 0, standing: true })
      updateCamera(0, true)
      showToast('⚔ Warped to Combat Feel Arena!', '#ffe27a', 1600)
    },
    setTestForm: formId => {
      if(!FORMS[formId]) return
      if(!stage.isTestStage){
        showToast('Switch to 🧪 Test Gym to freely swap forms!', '#ffcf86', 2200)
        return
      }
      sfx.awaken()
      awakenedForms.add(formId)
      player.form = formId
      player.flightGauge = FORMS[formId].flightCapacity
      showToast(`Form: ${FORMS[formId].name}`, '#ffe478', 1500)
    },
  },
})

// Guided tutorial (Amaterasu Runner style — 5 languages, spotlight focus, pauses physics while active)
tutorial = createTutorial({
  overlayEl: el('tutorial'),
  sfx,
  onOpen: () => {
    clearInputs()
    if(devPanel?.isOpen()) devPanel.setOpen(false)
  },
  onClose: () => {
    clearInputs()
  },
})

// Button wiring
el('play').onclick = () => {
  sfx.click()
  resetStage('playing', STAGES[0].id)
  if(!tutorial.hasSeen()){
    if(rotatePaused){
      pendingAutoTutorial = true
    }else{
      tutorial.open()
    }
  }
}
el('playLab').onclick = () => {
  sfx.click()
  pendingAutoTutorial = false
  resetStage('playing', TEST_STAGE.id)
  showToast('🧪 Feel Test Gym — Press ⚙ or Tab to tune physics live!', '#8ef5bd', 3200)
}
el('openHelp').onclick = () => { sfx.click(); tutorial.open() }
el('helpBtn').onclick = () => {
  sfx.click()
  if(tutorial.isActive()) tutorial.close()
  else tutorial.open()
  el('helpBtn').blur()
}
el('retry').onclick = () => { sfx.click(); resetStage('playing', stage.id) }
el('pause').onclick = () => {
  if(pauseMenu.open || tutorial.isActive()) return
  clearInputs()
  pausedAt = performance.now()
  pauseMenu.showModal()
}
pauseMenu.onclose = () => {
  pauseDuration += performance.now() - pausedAt
  pausedAt = 0
  el('pause').blur()
}
el('resume').onclick = () => pauseMenu.close()
el('retire').onclick = () => {
  if(!confirm('Retire and return to stage select?')) return
  pauseMenu.close()
  el('back').click()
}
el('back').onclick = () => { sfx.click(); resetStage('title', STAGES[0].id) }
el('openCol').onclick = el('clearCol').onclick = openCollection
el('colClose').onclick = () => { sfx.click(); setScreen(previousMode) }
el('next').onclick = () => { sfx.click(); closeQuiz() }
el('quizClose').onclick = () => { sfx.click(); closeQuiz() }
el('hintClose').onclick = () => { sfx.click(); setScreen('playing') }
el('mute').onclick = () => {
  const muted = sfx.toggleMute()
  el('mute').textContent = muted ? '🔇' : '🔊'
  el('mute').setAttribute('aria-pressed', String(muted))
  el('mute').blur()
}

if(matchMedia('(any-pointer:coarse)').matches){
  el('help').textContent = 'Stick: Move / Fly / ↓ Drop platform · JUMP: Jump & Mid-air Fly ON/OFF · ATK: Slash / ↑+ATK Uppercut / Hold Special'
}

// Load & validate questions + stage data
resetStage('title', STAGES[0].id)
fetch('questions.json')
  .then(r => r.json())
  .then(list => {
    for(const q of list) questions.set(q.id, q)
    for(const st of ALL_STAGES){
      const errs = validateStage(st, questions)
      if(errs.length) throw Error(`${st.id}: ${errs.join('; ')}`)
    }
    el('play').disabled = false
    el('playLab').disabled = false
  })
  .catch(err => {
    console.error(err)
    el('help').textContent = 'Could not load stage data. Reload to retry.'
  })

// Fixed-timestep loop
let previous = gameTime(), remaining = 0
function loop(timestamp){
  if(pauseMenu.open){
    requestAnimationFrame(loop)
    return
  }
  const now = gameTime(timestamp)
  remaining += Math.min(0.08, (now - previous) / 1000)
  previous = now
  while(remaining >= c.step){
    if(mode === 'playing' && !rotatePaused && !tutorial?.isActive()) step(c.step, now)
    remaining -= c.step
  }
  const actions = [...held.values()]
  for(const button of el('pad').querySelectorAll('button')){
    const act = button.dataset.action
    button.classList.toggle('pressed', actions.includes(act))
    if(act === 'jump'){
      button.classList.toggle('flying', Boolean(player?.flying))
      button.textContent = player?.flying ? 'FLY' : 'JUMP'
    }
  }
  devPanel?.updateTelemetry({
    vx: player.vx,
    vy: player.vy,
    state: player.moveState || 'IDLE',
    coyote,
    jumpBuffer,
    stageName: stage.name,
    form: FORMS[player.form]?.name || player.form,
  })
  draw({
    stage,
    player,
    blocks,
    breakables,
    pickups,
    enemies,
    projectiles,
    effects,
    particles,
    camera,
    attackCharge: mode === 'playing' && attackHeldSince && FORMS[player.form]?.skills.special
      ? Math.min(1, (now - attackHeldSince) / SPECIAL_CHARGE_MS)
      : 0,
    prompt: mode === 'playing' ? activeContext?.label : null,
    hud: {
      riddleCounts,
      hearts: player.hearts,
      maxHearts: c.maxHearts,
      collectedCount: collectedPlacements.size,
      totalCollectibles: stage.collections.length,
      keys: inventoryKeys,
      activatedCheckpoints,
      respawnFlash,
      toast,
    },
  }, now)
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)
