import { ALL_ITEMS, COLLECTIBLE_CATALOG, COLLECTIBLE_IDS, ENEMY_TYPES, FORMS } from './data.js'
import { config as c, STAGES, validateStage } from './stage.js'
import { draw, getItemIconDataUrl } from './render.js'
import { sfx } from './audio.js'
import { createSaveStore } from './save.js'
import { renderPuzzleModal } from './puzzles.js'

const el = id => document.getElementById(id)
const canvas = document.querySelector('canvas')
const held = new Map()
const questions = new Map()
const stage = STAGES[0]

let mode = 'title' // title | playing | impact | quiz | hint | clear | collection
let previousMode = 'title'
let player, blocks, breakables, pickups, enemies, projectiles, effects, solids
let camera = { x: 0, y: 0 }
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
let attackCooldownUntil = 0
let impactTimer = 0
let respawnFlash = 0
let toast = null
let activeContext = null // { type: 'hint'|'goal', data, label }

function showToast(text, color = '#ffe27a', durationMs = 2200){
  toast = { text, color, until: performance.now() + durationMs }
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
  if(player) player.flying = false
}

function setScreen(next){
  mode = next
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
  const terrainSolids = stage.terrain.map(([x, y, w, h]) => ({ x, y, w, h, kind: 'terrain' }))
  const activeBreakables = breakables.filter(b => !b.broken)
  solids = [...terrainSolids, ...blocks, ...activeBreakables]
}

function resetStage(targetMode = 'playing'){
  clearTimeout(impactTimer)
  impactTimer = 0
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
    walk: false,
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
  blocks = stage.blocks.map(b => ({
    ...b,
    w: c.tile,
    h: c.tile,
    kind: 'block',
    state: b.requiredItem ? 'locked' : 'available',
    hit: undefined,
  }))
  breakables = stage.breakables.map(b => ({ ...b, broken: false, shakeUntil: 0 }))
  pickups = stage.collections.map(col => ({
    id: col.placementId,
    placementId: col.placementId,
    itemId: col.itemId,
    x: col.x,
    y: col.y,
    taken: false,
  }))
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
  projectiles = []
  effects = []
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
  toast = null
  activeContext = null
  rebuildSolids()
  updateCamera(true)
  setScreen(targetMode)
}

function renderTitleStageList(){
  const rec = saveStore.getStageRecord(stage.id)
  const snap = saveStore.getSnapshot()
  const status = rec.perfect
    ? '<span class="badge perfect">★ PERFECT</span>'
    : rec.cleared
      ? '<span class="badge cleared">CLEAR</span>'
      : '<span class="badge">NEW</span>'
  el('stageMeta').innerHTML = `${stage.name} (${stage.jaName}) ${status} · Best ${rec.bestCollected}/${stage.collections.length} · Collection ${snap.discoveredItemIds.length}/${COLLECTIBLE_IDS.length}`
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
  effects.push({ x, y, start: performance.now(), duration, colorA, colorB })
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
    showToast(`🔑 Got ${item.en}! Locked ? block unlocked!`, '#ffd166', 2800)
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
        spawnPickup(rewardId, block.x + block.w / 2, block.y - 34)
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

function finishStage(){
  sfx.clear()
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
  setScreen('clear')
}

function startAttack(kind, now){
  if(mode !== 'playing' || now < attackCooldownUntil) return
  const form = FORMS[player.form]
  const skill = form.skills[kind] || form.skills.normal
  player.attack = {
    skill,
    start: now,
    end: now + skill.duration * 1000,
    hitIds: new Set(),
    firedProjectile: false,
  }
  attackCooldownUntil = now + skill.cooldown * 1000
  if(skill.dashSpeed) player.vx = (player.right ? 1 : -1) * skill.dashSpeed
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
  player.vx = (player.x + player.w / 2 < sourceX ? -1 : 1) * 240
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
    walk: false,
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
  if(power >= br.requiredBreakPower){
    br.broken = true
    rebuildSolids()
    sfx.breakObj()
    addEffect(br.x + br.w / 2, br.y + br.h / 2, '#ffd166', '#c4a8ff', 420)
    showToast('Path opened!', '#8ef5bd', 1400)
  }else{
    br.shakeUntil = now + 260
    sfx.lock()
    showToast(br.requiredHint, '#ffcf86', 2200)
  }
}

function damageEnemy(en, damage, now){
  if(en.purified) return
  en.hp -= damage
  en.hitUntil = now + 260
  if(en.hp <= 0){
    en.purified = true
    en.purifyStart = now
    sfx.purify()
    addEffect(en.x + en.w / 2, en.y + en.h / 2, '#8ef5bd', '#ffe89e', 420)
  }else{
    sfx.stomp()
  }
}

const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

function updateCamera(snap = false){
  const anchorX = canvas.width < 640 ? 0.30 : 0.40
  const targetX = Math.max(0, Math.min(stage.length - canvas.width, player.x - canvas.width * anchorX))
  const anchorY = 0.62
  const maxCamY = Math.max(stage.minY, stage.maxY - canvas.height)
  const targetY = Math.max(stage.minY, Math.min(maxCamY, player.y - canvas.height * anchorY))
  if(snap){
    camera.x = targetX
    camera.y = targetY
  }else{
    camera.x += (targetX - camera.x) * 0.16
    camera.y += (targetY - camera.y) * 0.14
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
        if(!awakenedForms.has(ALL_ITEMS[r.reward.itemId]?.targetForm)){
          spawnPickup(r.reward.itemId, r.reward.x, r.reward.y)
        }
        showToast(r.banner, '#ffe478', 3200)
      }else{
        showToast(`🌸 Sakura Riddle: ${next} / ${r.requiredCount} jumps!`, '#ffd1e3', 1200)
      }
    }
  }
}

function step(dt, now){
  const p = player
  const form = FORMS[p.form]
  const wasStanding = p.standing
  const actions = [...held.values()]
  const dir = Number(actions.includes('right')) - Number(actions.includes('left'))
  const holdingJump = actions.includes('jump')

  // Track coyote & jump buffer
  coyote = p.standing ? c.coyoteTime : Math.max(0, coyote - dt)
  jumpBuffer = Math.max(0, jumpBuffer - dt)

  // Ground jump
  if(jumpBuffer > 0 && coyote > 0){
    p.vy = -form.jump
    p.standing = false
    p.canFlyThisAir = false
    coyote = 0
    jumpBuffer = 0
    sfx.jump()
    checkJumpRiddles(now)
  }

  // Flight: after releasing jump once in air and pressing again, hold Jump to fly
  if(!p.standing && holdingJump && p.canFlyThisAir && p.flightGauge > 0){
    p.flying = true
    p.flightGauge = Math.max(0, p.flightGauge - dt)
    p.vy = Math.max(-form.flightRise, p.vy - (c.gravity + form.flightRise * 3.8) * dt)
    if(p.flightGauge <= 0) p.flying = false
  }else{
    p.flying = false
  }

  // Horizontal movement (smoothly decays dash/knockback velocity)
  if(Math.abs(p.vx) > 20){
    p.vx *= Math.pow(0.06, dt)
  }else{
    p.vx = 0
  }
  const moveSpeed = p.flying ? form.flightSpeed : form.speed
  p.walk = dir !== 0
  if(dir && !(p.hurtUntil > now)) p.right = dir > 0
  const dx = (dir * moveSpeed + p.vx) * dt
  p.x = Math.max(0, Math.min(stage.length - p.w, p.x + dx))
  for(const s of solids){
    if(overlap(p, s)){
      p.x = dx >= 0 ? s.x - p.w : s.x + s.w
      p.vx = 0
    }
  }

  // Vertical physics
  if(!p.flying) p.vy += c.gravity * dt
  p.vy = Math.min(p.vy, 760)
  p.y += p.vy * dt
  p.standing = false

  for(const s of solids){
    if(!overlap(p, s)) continue
    const rising = p.vy < 0
    p.y = rising ? s.y + s.h : s.y - p.h
    p.vy = 0
    if(!rising){
      // Only recharge flight gauge on safe terrain/solid tops (not wall contacts)
      p.standing = true
      p.flying = false
      p.canFlyThisAir = false
      p.flightGauge = Math.min(form.flightCapacity, p.flightGauge + form.flightCapacity * 2.4 * dt)
    }else if(s.kind === 'block'){
      triggerBlock(s, now)
      return
    }
    break
  }

  if(!wasStanding && p.standing){
    p.landUntil = now + 95
    sfx.land()
  }

  // Recharge gauge smoothly while standing on safe ground
  if(p.standing && p.flightGauge < form.flightCapacity){
    p.flightGauge = Math.min(form.flightCapacity, p.flightGauge + form.flightCapacity * 2.2 * dt)
  }

  // Active melee attack hitbox & special projectile spawn
  if(p.attack){
    if(now >= p.attack.end){
      p.attack = null
    }else{
      const elapsed = (now - p.attack.start) / 1000
      const sk = p.attack.skill
      if(elapsed >= sk.activeStart && elapsed <= sk.activeEnd){
        const hx = p.right ? p.x + p.w / 2 + sk.hitbox.x : p.x + p.w / 2 - sk.hitbox.x - sk.hitbox.w
        const hy = p.y + p.h + sk.hitbox.y
        const box = { x: hx, y: hy, w: sk.hitbox.w, h: sk.hitbox.h }
        for(const en of enemies){
          if(en.purified || p.attack.hitIds.has(en.id)) continue
          if(!ENEMY_TYPES[en.enemyTypeId].harmful) continue
          if(overlap(box, en)){
            p.attack.hitIds.add(en.id)
            damageEnemy(en, sk.damage, now)
          }
        }
        for(const br of breakables){
          if(br.broken || p.attack.hitIds.has(br.id)) continue
          if(overlap(box, br)){
            p.attack.hitIds.add(br.id)
            hitBreakable(br, sk.breakPower, now)
          }
        }
        if(sk.projectile && !p.attack.firedProjectile){
          p.attack.firedProjectile = true
          projectiles.push({
            x: p.x + p.w / 2 + (p.right ? 24 : -24),
            y: p.y + p.h * 0.45,
            vx: (p.right ? 1 : -1) * sk.projectile.speed,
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
    pr.life -= dt
    const pBox = { x: pr.x - pr.radius, y: pr.y - pr.radius, w: pr.radius * 2, h: pr.radius * 2 }
    let remove = pr.life <= 0
    for(const en of enemies){
      if(en.purified || pr.hitIds.has(en.id) || !ENEMY_TYPES[en.enemyTypeId].harmful) continue
      if(overlap(pBox, en)){
        pr.hitIds.add(en.id)
        damageEnemy(en, pr.damage, now)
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

  // Update enemies & player/enemy interactions (stomp vs contact damage)
  for(const en of enemies){
    if(en.purified) continue
    const spec = ENEMY_TYPES[en.enemyTypeId]

    if(spec.behavior === 'float'){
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
        en.vy += c.gravity * dt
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
        damageEnemy(en, 1, now)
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
  if(Math.abs((p.x + p.w / 2) - stage.goal.x) < 62 && Math.abs((p.y + p.h) - stage.goal.y) < 90){
    activeContext = { type: 'goal', label: '⛩ Press E / ↑ or tap ACT to Clear Stage!' }
  }else{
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

  updateCamera(false)
}

// Input handling (Keyboard + multi-touch Pointer Events)
function pressAction(key, action){
  if(mode !== 'playing') return
  held.set(key, action)
  const now = performance.now()
  if(action === 'jump'){
    if(player.standing || coyote > 0){
      jumpBuffer = c.jumpBuffer
    }else if(player.flightGauge > 0){
      player.canFlyThisAir = true
    }
  }else if(action === 'attack'){
    attackHeldSince = now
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
      player.flying = false
      if(player.vy < -FORMS[player.form].jump * 0.45) player.vy *= 0.55
    }
  }else if(action === 'attack' && held.get(key) === 'attack'){
    const now = performance.now()
    const heldMs = attackHeldSince ? now - attackHeldSince : 0
    attackHeldSince = 0
    if(mode === 'playing'){
      const form = FORMS[player.form]
      const actions = [...held.values()]
      const moving = actions.includes('left') || actions.includes('right')
      if(heldMs >= 260 && form.skills.special){
        startAttack('special', now)
      }else if(moving && form.skills.dash){
        startAttack('dash', now)
      }else{
        startAttack('normal', now)
      }
    }
  }
  held.delete(key)
}

const KEY_MAP = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'jump', KeyW: 'jump',
  KeyJ: 'attack', KeyZ: 'attack',
  KeyK: 'special', KeyX: 'special',
  KeyE: 'act', ArrowUp: 'act',
}

onkeydown = e => {
  if(e.repeat) return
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
  // ArrowUp acts as context interact when at signboard/goal, otherwise jump!
  let action = KEY_MAP[e.code]
  if(e.code === 'ArrowUp' && !activeContext) action = 'jump'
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
  if(shouldShow) clearInputs()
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

// Button wiring
el('play').onclick = el('retry').onclick = () => { sfx.click(); resetStage('playing') }
el('back').onclick = () => { sfx.click(); resetStage('title') }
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
  el('help').textContent = 'Hold ◀▶ Move · Tap JUMP (Hold in air to Fly) · Tap/Hold ATK · Tap ACT at Signs & Goal'
}

// Load & validate questions + stage data
resetStage('title')
fetch('questions.json')
  .then(r => r.json())
  .then(list => {
    for(const q of list) questions.set(q.id, q)
    const errs = validateStage(stage, questions)
    if(errs.length) throw Error(errs.join('; '))
    el('play').disabled = false
  })
  .catch(err => {
    console.error(err)
    el('help').textContent = 'Could not load stage data. Reload to retry.'
  })

// Fixed-timestep loop
let previous = performance.now(), remaining = 0
function loop(now){
  remaining += Math.min(0.08, (now - previous) / 1000)
  previous = now
  while(remaining >= c.step){
    if(mode === 'playing' && !rotatePaused) step(c.step, now)
    remaining -= c.step
  }
  const actions = [...held.values()]
  for(const button of el('pad').querySelectorAll('button')){
    button.classList.toggle('pressed', actions.includes(button.dataset.action))
  }
  draw({
    stage,
    player,
    blocks,
    breakables,
    pickups,
    enemies,
    projectiles,
    effects,
    camera,
    prompt: mode === 'playing' ? activeContext?.label : null,
    hud: {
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
