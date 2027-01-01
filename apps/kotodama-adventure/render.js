import { ALL_ITEMS, COLLECTIBLE_IDS, ENEMY_TYPES, FORMS, MOTIONS } from './data.js'

const ctx = document.querySelector('canvas').getContext('2d')

const imgCache = new Map()
function loadAsset(relPath){
  if(!relPath) return null
  let img = imgCache.get(relPath)
  if(!img){
    img = new Image()
    img.src = '../../asset/' + relPath
    imgCache.set(relPath, img)
  }
  return img
}

const shrineBg = loadAsset('background/1.webp')
loadAsset(MOTIONS.uppercut.src)
loadAsset(MOTIONS.cast.src)
loadAsset(MOTIONS.beamEffect.src)
const OBJECT_META = {
  torii: { path: 'object/optimized/depth/torii.webp', fw: 384, fh: 384, pad: 0.06 },
  kanban: { path: 'object/optimized/depth/kanban.webp', fw: 384, fh: 384, pad: 0.05 },
  sakura: { path: 'object/optimized/depth/sakura.webp', fw: 384, fh: 384, pad: 0.04 },
  take: { path: 'object/optimized/depth/take.webp', fw: 384, fh: 384, pad: 0.03 },
  andon: { path: 'object/optimized/stable/andon.webp', fw: 384, fh: 384, pad: 0 },
  jizou: { path: 'object/optimized/stable/jizou.webp', fw: 384, fh: 384, pad: 0.145 },
  kirikabu: { path: 'object/optimized/stable/kirikabu.webp', fw: 384, fh: 384, pad: 0 },
  kibako: { path: 'object/optimized/stable/kibako.webp', fw: 384, fh: 384, pad: 0.015 },
  'kasa-cloud': { path: 'object/optimized/animate/kasa-cloud.webp', fw: 256, fh: 256, frames: 2, pad: 0.18 },
  balloon: { path: 'object/optimized/animate/balloon.webp', fw: 256, fh: 256, frames: 2, pad: 0.1 },
}

function drawObj(name, x, y, size, frame = 0){
  const meta = OBJECT_META[name]
  if(!meta) return
  const img = loadAsset(meta.path)
  if(!img || !img.naturalWidth) return
  const f = meta.frames ? frame % meta.frames : frame
  const pad = Math.round((meta.pad || 0) * size)
  ctx.drawImage(img, meta.fw * f, 0, meta.fw, meta.fh, x - size / 2, y - size + pad, size, size)
}

function rect(c, x, y, w, h, color, r = 0){
  c.fillStyle = color
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fill()
}
function disc(c, x, y, r, color){
  c.fillStyle = color
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fill()
}
function label(c, str, x, y, size, color = '#fff6da', align = 'center'){
  c.fillStyle = color
  c.font = `bold ${size}px "BR Wakaisho", system-ui`
  c.textAlign = align
  c.fillText(str, x, y)
}

// Cache terrain tiles per stage
const terrainCache = new WeakMap()
function buildTerrainTile([x, y, w, h, style = 'stone']){
  const tile = document.createElement('canvas')
  tile.width = Math.ceil(w / 4)
  tile.height = Math.ceil(h / 4)
  const b = tile.getContext('2d')
  const fill = (l, t, tw, th, col) => { b.fillStyle = col; b.fillRect(l, t, tw, th) }

  if(style === 'wood'){
    fill(0, 0, tile.width, tile.height, '#3c211b')
    fill(0, 1, tile.width, tile.height - 2, '#7d4630')
    fill(0, 0, tile.width, 2, '#d89b63')
    for(let i = 0; i < tile.width; i += 8){
      fill(i, 2, 1, tile.height - 3, '#4f2b1f')
      fill(i + 2, 3, 4, 1, '#a0603e')
    }
    fill(0, tile.height - 1, tile.width, 1, '#261412')
    return { tile, x, y, w, h, style }
  }

  if(style === 'cloud'){
    fill(0, 1, tile.width, tile.height - 1, '#c8dff5')
    fill(1, 0, tile.width - 2, tile.height - 2, '#f5fbff')
    fill(2, 0, tile.width - 4, 1, '#ffffff')
    for(let i = 2; i < tile.width - 3; i += 7){
      fill(i, tile.height - 2, 4, 1, '#9abbe3')
    }
    fill(0, tile.height - 1, tile.width, 1, '#7898c9')
    return { tile, x, y, w, h, style }
  }

  // Mossy stone masonry
  fill(0, 0, tile.width, tile.height, '#343045')
  const shades = ['#78616a', '#896c67', '#67596a', '#97786b']
  for(let row = 0; row * 6 + 4 < tile.height; row++){
    const top = 4 + row * 6
    for(let left = 1 - (row % 2) * 6; left < tile.width; left += 12){
      const seed = Math.abs(left * 13 + row * 31 + x)
      fill(left, top, 11, 5, shades[seed % 4])
      fill(left + 1, top, 9, 1, '#b39982')
      fill(left, top + 4, 11, 1, '#554453')
      fill(left + 2 + (seed % 6), top + 2, 2, 1, '#594b5b')
    }
  }
  fill(0, 0, tile.width, 3, '#599049')
  fill(0, 0, tile.width, 1, '#d4ed88')
  for(let i = 0; i < tile.width; i += 5){
    fill(i, 1, 3, 1, '#95c653')
    fill(i, 3, 2, 1 + ((i + x) % 3), '#406b49')
  }
  fill(0, 3, 1, tile.height, '#323044')
  fill(tile.width - 1, 3, 1, tile.height, '#323044')
  return { tile, x, y, w, h, style }
}

function getTerrainTiles(st){
  let tiles = terrainCache.get(st)
  if(!tiles){
    tiles = st.terrain.map(buildTerrainTile)
    terrainCache.set(st, tiles)
  }
  return tiles
}

// Each row contains one catalog category, in COLLECTIBLE_IDS order.
const collectibles = new Image()
collectibles.src = new URL('./collectibles.webp', import.meta.url).href
try {
  await collectibles.decode()
} catch {
  // Use the procedural glyphs if the sheet cannot be loaded.
}

// Reusable miniature pixel-art icon painter (used both in-world and in Collection / Result UI)
export function drawItemGlyph(c, item, cx, cy, size = 32, silhouette = false){
  const index = COLLECTIBLE_IDS.indexOf(item.id)
  if(index >= 0 && collectibles.naturalWidth){
    const cell = collectibles.naturalWidth / 8
    c.save()
    c.imageSmoothingEnabled = true
    c.imageSmoothingQuality = 'high'
    c.drawImage(collectibles, index % 8 * cell, Math.floor(index / 8) * cell, cell, cell,
      cx - size / 2, cy - size / 2, size, size)
    c.restore()
    return
  }

  const col = silhouette ? '#12101e' : (item.color || '#ffc94a')
  const acc = silhouette ? '#1b182c' : (item.accent || '#fff4cd')
  const shape = item.shape || item.icon || 'charm'
  const r = size * 0.42

  c.save()
  c.translate(cx, cy)
  if(shape === 'mirror'){
    disc(c, 0, 0, r * 1.05, acc)
    disc(c, 0, 0, r * 0.78, col)
    if(!silhouette) disc(c, -r * 0.22, -r * 0.22, r * 0.22, '#ffffff')
  }else if(shape === 'magatama'){
    disc(c, -r * 0.1, -r * 0.12, r * 0.72, col)
    disc(c, r * 0.3, r * 0.35, r * 0.38, col)
    if(!silhouette) disc(c, -r * 0.15, -r * 0.18, r * 0.22, acc)
  }else if(shape === 'key'){
    disc(c, -r * 0.45, 0, r * 0.42, col)
    if(!silhouette) disc(c, -r * 0.45, 0, r * 0.18, '#171526')
    rect(c, -r * 0.08, -r * 0.16, r * 1.15, r * 0.32, col, 2)
    rect(c, r * 0.52, r * 0.14, r * 0.18, r * 0.34, col, 1)
    rect(c, r * 0.82, r * 0.14, r * 0.18, r * 0.28, col, 1)
  }else if(shape === 'dango'){
    rect(c, -2, -r * 0.95, 4, r * 1.9, acc, 1)
    disc(c, 0, -r * 0.55, r * 0.34, silhouette ? col : '#ff9ebb')
    disc(c, 0, 0, r * 0.34, silhouette ? col : '#ffffff')
    disc(c, 0, r * 0.52, r * 0.34, silhouette ? col : '#74e39a')
  }else if(shape === 'onigiri'){
    c.fillStyle = col
    c.beginPath()
    c.moveTo(0, -r)
    c.lineTo(r * 1.02, r * 0.82)
    c.lineTo(-r * 1.02, r * 0.82)
    c.closePath()
    c.fill()
    rect(c, -r * 0.42, r * 0.14, r * 0.84, r * 0.68, acc, 2)
  }else if(shape === 'daruma'){
    disc(c, 0, r * 0.05, r * 0.92, col)
    rect(c, -r * 0.55, -r * 0.42, r * 1.1, r * 0.52, acc, 5)
    if(!silhouette){
      disc(c, -r * 0.24, -r * 0.16, r * 0.13, '#171526')
      disc(c, r * 0.24, -r * 0.16, r * 0.13, '#171526')
    }
  }else if(shape === 'cat'){
    disc(c, 0, r * 0.1, r * 0.82, col)
    c.fillStyle = col
    c.beginPath(); c.moveTo(-r * 0.68, -r * 0.2); c.lineTo(-r * 0.45, -r * 0.95); c.lineTo(-r * 0.1, -r * 0.5); c.fill()
    c.beginPath(); c.moveTo(r * 0.68, -r * 0.2); c.lineTo(r * 0.45, -r * 0.95); c.lineTo(r * 0.1, -r * 0.5); c.fill()
    rect(c, -r * 0.5, r * 0.35, r, r * 0.22, acc, 3)
    if(!silhouette){
      disc(c, -r * 0.26, -r * 0.04, r * 0.1, '#171526')
      disc(c, r * 0.26, -r * 0.04, r * 0.1, '#171526')
      disc(c, 0, r * 0.48, r * 0.18, '#ffc94a')
    }
  }else if(shape === 'mask'){
    c.fillStyle = col
    c.beginPath()
    c.moveTo(0, r * 0.95)
    c.lineTo(r * 0.9, -r * 0.25)
    c.lineTo(r * 0.55, -r * 0.95)
    c.lineTo(0, -r * 0.45)
    c.lineTo(-r * 0.55, -r * 0.95)
    c.lineTo(-r * 0.9, -r * 0.25)
    c.closePath()
    c.fill()
    if(!silhouette){
      rect(c, -r * 0.48, -r * 0.16, r * 0.32, r * 0.14, acc, 2)
      rect(c, r * 0.16, -r * 0.16, r * 0.32, r * 0.14, acc, 2)
      disc(c, 0, r * 0.52, r * 0.12, '#171526')
    }
  }else if(shape === 'charm'){
    rect(c, -r * 0.68, -r * 0.8, r * 1.36, r * 1.65, col, 4)
    rect(c, -r * 0.45, -r * 0.48, r * 0.9, r * 0.2, acc, 2)
    rect(c, -r * 0.28, -r * 0.1, r * 0.56, r * 0.65, acc, 2)
  }else{
    rect(c, -r * 0.78, -r * 0.78, r * 1.56, r * 1.56, col, 6)
    disc(c, 0, 0, r * 0.42, acc)
  }
  c.restore()
}

const iconUrlCache = new Map()
export function getItemIconDataUrl(itemId, discovered = true){
  const key = `${itemId}:${discovered ? 1 : 0}`
  if(iconUrlCache.has(key)) return iconUrlCache.get(key)
  const item = ALL_ITEMS[itemId] || { color: '#ffc94a', accent: '#fff4cd', icon: 'charm' }
  const c = document.createElement('canvas')
  c.width = 48
  c.height = 48
  const g = c.getContext('2d')
  drawItemGlyph(g, item, 24, 24, 40, !discovered)
  if(!discovered && collectibles.naturalWidth && COLLECTIBLE_IDS.includes(itemId)){
    g.globalCompositeOperation = 'source-in'
    g.fillStyle = '#12101e'
    g.fillRect(0, 0, c.width, c.height)
  }
  const url = c.toDataURL()
  iconUrlCache.set(key, url)
  return url
}

function drawWorldPickup(p, time){
  const item = ALL_ITEMS[p.itemId]
  if(!item) return
  const bob = Math.sin(time / 240 + p.x * 0.02) * 5
  const cx = p.x
  const cy = p.y + bob

  ctx.save()
  if(item.category === 'relic'){
    const halo = 26 + Math.sin(time / 150) * 4
    ctx.globalAlpha = 0.35
    disc(ctx, cx, cy, halo, '#ffe478')
    ctx.globalAlpha = 1
    disc(ctx, cx, cy, 19, '#2b2042')
    ctx.strokeStyle = '#ffe478'
    ctx.lineWidth = 3
    ctx.beginPath(); ctx.arc(cx, cy, 19, 0, Math.PI * 2); ctx.stroke()
    drawItemGlyph(ctx, item, cx, cy, 30, false)
    label(ctx, 'RELIC', cx, cy - 25, 11, '#ffe478')
  }else if(item.category === 'key'){
    ctx.globalAlpha = 0.28
    disc(ctx, cx, cy, 22, '#ffd166')
    ctx.globalAlpha = 1
    drawItemGlyph(ctx, item, cx, cy, 32, false)
    label(ctx, 'KEY', cx, cy - 22, 11, '#ffd166')
  }else if(item.category === 'consumable'){
    // Distinct green-heart badge so healing items are never confused with collectibles
    ctx.globalAlpha = 0.25
    disc(ctx, cx, cy, 20, '#5ce697')
    ctx.globalAlpha = 1
    disc(ctx, cx, cy, 16, '#153a2b')
    drawItemGlyph(ctx, item, cx, cy, 26, false)
    label(ctx, '+♥', cx + 14, cy - 12, 12, '#7dffb3')
  }else{
    // Collectible treasure
    const pulse = 22 + Math.sin(time / 210) * 3
    ctx.globalAlpha = 0.26
    disc(ctx, cx, cy, pulse, '#ffe599')
    ctx.globalAlpha = 1
    rect(ctx, cx - 18, cy - 18, 36, 36, '#1d1832ee', 8)
    ctx.strokeStyle = '#ffe08a'
    ctx.lineWidth = 2.5
    ctx.strokeRect(cx - 18, cy - 18, 36, 36)
    drawItemGlyph(ctx, item, cx, cy, 30, false)
  }
  ctx.restore()
}

function drawEnemy(en, time){
  const spec = ENEMY_TYPES[en.enemyTypeId]
  if(!spec) return
  if(en.purified){
    if(!en.purifyStart || time - en.purifyStart >= (en.purifyDuration || 540)) return
  }
  const cx = en.x + en.w / 2
  const by = en.y + en.h

  ctx.save()
  ctx.translate(cx, by)
  if(en.dir < 0) ctx.scale(-1, 1)

  if(spec.sprite){
    const img = loadAsset(spec.sprite)
    if(img && img.naturalWidth){
      let frame = 0
      if(en.purified){
        const elapsed = time - en.purifyStart
        const dur = en.purifyDuration || 540
        const t = Math.min(0.999, Math.max(0, elapsed / dur))
        // Frame 4 (hit) -> Frame 5 (golden glow) -> Frame 6 (dissolve) -> Frame 7 (sparkles)
        frame = 4 + Math.floor(t * 4)
        if(t > 0.72) ctx.globalAlpha = Math.max(0, (1 - t) / 0.28)
      }else if(en.hitUntil > time){
        frame = 4
        if(en.hitUntil - time > 170) ctx.filter = 'brightness(2.2)'
      }else{
        const rate = en.chargeState === 'dash' ? 90 : en.chargeState === 'windup' ? 120 : 165
        frame = Math.floor(time / rate + en.seed) % (spec.frames || 4)
      }
      const size = spec.drawSize || 54
      ctx.drawImage(img, spec.fw * frame, 0, spec.fw, spec.fh, -size / 2, -size + 4, size, size)
      ctx.restore()
      if(!en.purified && en.chargeState === 'windup') label(ctx, '!', cx, en.y - 12, 22, '#ff4d6d')
      if(!en.purified && !spec.harmful) label(ctx, '♥', cx, en.y - 6, 12, '#ff99cc')
      return
    }
  }

  // Fallback procedural pixel draw while sprite image is loading
  if(en.purified){ ctx.restore(); return }
  const hitBlink = en.hitUntil > time && Math.floor(time / 45) % 2 === 0
  if(hitBlink) ctx.globalAlpha = 0.45
  const bounce = Math.abs(Math.sin(time / 140 + en.seed)) * 3
  disc(ctx, 0, -en.h / 2 - bounce, en.w * 0.48, spec.color)
  disc(ctx, 5, -en.h * 0.54 - bounce, 3, '#fff8df')
  disc(ctx, -4, -en.h * 0.54 - bounce, 3, '#fff8df')
  ctx.restore()
  if(en.chargeState === 'windup') label(ctx, '!', cx, en.y - 12, 22, '#ff4d6d')
  if(!spec.harmful) label(ctx, '♥', cx, en.y - 6, 12, '#ff99cc')
}

function drawBreakable(b, time){
  const shake = b.shakeUntil > time ? Math.sin(time * 0.09) * 4 : 0
  const x = b.x + shake
  if(b.kind === 'crate'){
    drawObj('kibako', x + b.w / 2, b.y + b.h + 4, b.w + 14)
    return
  }
  if(b.kind === 'rock'){
    rect(ctx, x, b.y, b.w, b.h, '#4a4359', 10)
    rect(ctx, x + 4, b.y + 4, b.w - 8, b.h - 10, '#6a5f78', 8)
    // Glowing cracks (Amaterasu Lv2)
    ctx.strokeStyle = '#ff9854'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(x + 12, b.y + 10)
    ctx.lineTo(x + b.w / 2, b.y + b.h / 2)
    ctx.lineTo(x + b.w - 10, b.y + b.h - 12)
    ctx.moveTo(x + b.w / 2, b.y + b.h / 2)
    ctx.lineTo(x + 14, b.y + b.h - 14)
    ctx.stroke()
    label(ctx, 'II', x + b.w / 2, b.y + 20, 12, '#ffe0a2')
    return
  }
  // Level-3 Goddess Seal
  const pulse = 0.65 + 0.35 * Math.sin(time / 150)
  ctx.save()
  rect(ctx, x, b.y, b.w, b.h, '#2b1942', 10)
  ctx.strokeStyle = `rgba(255, 222, 112, ${pulse})`
  ctx.lineWidth = 3.5
  ctx.strokeRect(x + 2, b.y + 2, b.w - 4, b.h - 4)
  label(ctx, '封', x + b.w / 2, b.y + b.h / 2 + 9, 26, '#ffe478')
  label(ctx, 'III', x + b.w / 2, b.y + 15, 11, '#a9f0ff')
  ctx.restore()
}

function drawCheckpoint(cp, active, time){
  rect(ctx, cp.x - 3, cp.y - 42, 6, 42, '#46354d', 2)
  rect(ctx, cp.x - 10, cp.y - 46, 20, 5, '#6b5270', 2)
  if(active){
    ctx.save()
    ctx.globalAlpha = 0.28
    disc(ctx, cp.x, cp.y - 56, 14 + Math.sin(time / 180) * 2, '#ffe27a')
    ctx.restore()
  }
  rect(ctx, cp.x - 8, cp.y - 68, 16, 22, active ? '#ffdc6b' : '#3c3a57', 5)
  rect(ctx, cp.x - 5, cp.y - 64, 10, 14, active ? '#fff7cc' : '#5c597d', 3)
}

function drawBurst(x, y, t, colorA = '#ffe05b', colorB = '#fffbea'){
  const radius = 22 + 54 * (1 - (1 - t) ** 3)
  ctx.save()
  ctx.globalAlpha = Math.min(1, (1 - t) * 2.8)
  for(let i = 0; i < 12; i++){
    const angle = (i * Math.PI) / 6
    const dist = radius * (i % 2 ? 1 : 0.78)
    const px = Math.round(x + Math.cos(angle) * dist)
    const py = Math.round(y + Math.sin(angle) * dist + 14 * t * t)
    const col = i % 2 ? colorA : colorB
    rect(ctx, px - 3, py - 8, 6, 16, col)
    rect(ctx, px - 8, py - 3, 16, 6, col)
  }
  ctx.restore()
}

function drawParticles(particles){
  if(!particles || !particles.length) return
  ctx.save()
  for(const pt of particles){
    const t = Math.max(0, Math.min(1, 1 - pt.life / pt.maxLife))
    ctx.globalAlpha = Math.max(0, (1 - t) * (pt.alpha ?? 0.9))
    if(pt.kind === 'spark'){
      ctx.strokeStyle = pt.color
      ctx.lineWidth = Math.max(1.5, pt.size * (1 - t * 0.5))
      ctx.beginPath()
      ctx.moveTo(pt.x, pt.y)
      ctx.lineTo(pt.x - pt.vx * 0.035, pt.y - pt.vy * 0.035)
      ctx.stroke()
    }else if(pt.kind === 'debris'){
      const s = pt.size * (1 - t * 0.35)
      ctx.fillStyle = pt.color
      ctx.fillRect(Math.round(pt.x - s / 2), Math.round(pt.y - s / 2), Math.round(s), Math.round(s))
    }else{
      // Dust puff (takeoff, landing, skid, footstep)
      const r = pt.size * (0.65 + t * 0.85)
      disc(ctx, pt.x, pt.y, r, pt.color)
    }
  }
  ctx.restore()
}

// Unified anatomical calibration so Amaterasu stays the same body size across
// every form (Lux / Amaterasu / Goddess) and every ground, aerial, and combat pose.
// refH is the equivalent standing height in source pixels (head/torso proportion),
// NOT the crouched or effect-padded bounding box.
const PLAYER_TARGET_HEIGHT = 58.75
const PLAYER_FEET_Y = 2
const PLAYER_AIR_CENTER_Y = -28

const BASE_POSES = {
  lux: {
    0:  { refH: 234, cx: 128, ay: 243, mode: 'feet' },
    1:  { refH: 220, cx: 124, ay: 238, mode: 'feet' },
    2:  { refH: 224, cx: 124, ay: 241, mode: 'feet' },
    3:  { refH: 220, cx: 124, ay: 237, mode: 'feet' },
    4:  { refH: 224, cx: 124, ay: 241, mode: 'feet' },
    5:  { refH: 220, cx: 126, ay: 128, mode: 'center' },
    6:  { refH: 220, cx: 130, ay: 240, mode: 'feet' },
    7:  { refH: 234, cx: 128, ay: 248, mode: 'feet' },
    9:  { refH: 194, cx: 128, ay: 232, mode: 'feet' },
    11: { refH: 220, cx: 128, ay: 126, mode: 'center' },
    12: { refH: 208, cx: 146, ay: 130, mode: 'center' },
  },
  amaterasu: {
    0:  { refH: 235, cx: 130, ay: 247, mode: 'feet' },
    1:  { refH: 216, cx: 126, ay: 236, mode: 'feet' },
    2:  { refH: 220, cx: 126, ay: 239, mode: 'feet' },
    3:  { refH: 216, cx: 126, ay: 236, mode: 'feet' },
    4:  { refH: 220, cx: 126, ay: 239, mode: 'feet' },
    5:  { refH: 214, cx: 128, ay: 120, mode: 'center' },
    6:  { refH: 212, cx: 130, ay: 231, mode: 'feet' },
    7:  { refH: 236, cx: 128, ay: 249, mode: 'feet' },
    9:  { refH: 186, cx: 128, ay: 230, mode: 'feet' },
    11: { refH: 204, cx: 130, ay: 124, mode: 'center' },
    // Clip stray pixels bleeding from frame 13 at x >= 246 on nomal.png.
    12: { refH: 182, cx: 154, ay: 134, mode: 'center', sw: 240 },
  },
  goddess: {
    0:  { refH: 235, cx: 130, ay: 247, mode: 'feet' },
    1:  { refH: 222, cx: 126, ay: 239, mode: 'feet' },
    2:  { refH: 220, cx: 126, ay: 239, mode: 'feet' },
    3:  { refH: 220, cx: 126, ay: 236, mode: 'feet' },
    4:  { refH: 220, cx: 126, ay: 239, mode: 'feet' },
    5:  { refH: 220, cx: 126, ay: 128, mode: 'center' },
    6:  { refH: 220, cx: 128, ay: 232, mode: 'feet' },
    7:  { refH: 236, cx: 128, ay: 249, mode: 'feet' },
    9:  { refH: 192, cx: 128, ay: 234, mode: 'feet' },
    11: { refH: 236, cx: 132, ay: 128, mode: 'center' },
    12: { refH: 214, cx: 146, ay: 130, mode: 'center' },
  },
}

const MOTION_POSES = {
  cutter: { refH: 236, cx: 132, ay: 244, mode: 'feet' },
  'god-speed': { refH: 230, cx: 132, ay: 233, mode: 'feet' },
  wave: { refH: 236, cx: 124, ay: 244, mode: 'feet' },
  uppercut: { refH: 204, cx: 136, ay: 140, mode: 'center' },
  'holy-ray': [
    { refH: 230, cx: 132, ay: 250, mode: 'feet', dyOff: 0 },
    { refH: 218, cx: 132, ay: 230, mode: 'feet', dyOff: -2 },
    { refH: 198, cx: 130, ay: 184, mode: 'feet', dyOff: -8 },
    { refH: 166, cx: 124, ay: 176, mode: 'feet', dyOff: -10 },
    { refH: 230, cx: 130, ay: 248, mode: 'feet', dyOff: 0 },
  ],
  // beam-cast frames 0-3 (h=240) and 4-7 (h=256) differ by 13 source pixels vertically.
  cast: [
    { refH: 224, cx: 124, ay: 125, mode: 'center' },
    { refH: 224, cx: 128, ay: 125, mode: 'center' },
    { refH: 224, cx: 128, ay: 125, mode: 'center' },
    { refH: 224, cx: 126, ay: 126, mode: 'center' },
    { refH: 224, cx: 122, ay: 139, mode: 'center' },
    { refH: 224, cx: 126, ay: 137, mode: 'center' },
    { refH: 224, cx: 128, ay: 137, mode: 'center' },
    { refH: 224, cx: 126, ay: 137, mode: 'center' },
  ],
}

// Weighted hover-cast timelines synchronized with projectile launch on frame 4.
const HOVER_CAST_FIRST = [
  { t: 0.035, frame: 1, tilt: -0.05, shiftX: -1.0, shiftY: 0.5, fx: -1 },
  { t: 0.070, frame: 2, tilt: -0.02, shiftX: 0.0,  shiftY: 0.0, fx: 0, fxScale: 0.15 },
  { t: 0.105, frame: 3, tilt: 0.03,  shiftX: 0.8,  shiftY: -0.5, fx: 1, fxScale: 0.21 },
  { t: 0.175, frame: 4, tilt: 0.07,  shiftX: 1.8,  shiftY: -1.0, fx: 2, fxScale: 0.24 },
  { t: 0.235, frame: 5, tilt: -0.05, shiftX: -1.5, shiftY: 0.0, fx: 10, fxScale: 0.22 },
  { t: 0.295, frame: 6, tilt: -0.02, shiftX: -0.6, shiftY: 0.5, fx: 11, fxScale: 0.19 },
  { t: 1.000, frame: 7, tilt: 0.0,   shiftX: 0.0,  shiftY: 0.2, fx: -1 },
]

const HOVER_CAST_CHAINED = [
  { t: 0.040, frame: 2, tilt: -0.02, shiftX: 0.0,  shiftY: 0.0, fx: 0, fxScale: 0.16 },
  { t: 0.080, frame: 3, tilt: 0.03,  shiftX: 0.8,  shiftY: -0.5, fx: 1, fxScale: 0.21 },
  { t: 0.150, frame: 4, tilt: 0.07,  shiftX: 1.8,  shiftY: -1.0, fx: 2, fxScale: 0.24 },
  { t: 0.210, frame: 5, tilt: -0.05, shiftX: -1.5, shiftY: 0.0, fx: 10, fxScale: 0.22 },
  { t: 0.270, frame: 6, tilt: -0.02, shiftX: -0.6, shiftY: 0.5, fx: 11, fxScale: 0.19 },
  { t: 1.000, frame: 7, tilt: 0.0,   shiftX: 0.0,  shiftY: 0.2, fx: -1 },
]

function drawBasePose(formId, baseImg, frame, dyExtra = 0){
  const table = BASE_POSES[formId] || BASE_POSES.lux
  const pose = table[frame] || table[0]
  const sw = pose.sw || 256
  const scale = PLAYER_TARGET_HEIGHT / pose.refH
  const anchorY = (pose.mode === 'feet' ? PLAYER_FEET_Y : PLAYER_AIR_CENTER_Y) + dyExtra
  ctx.drawImage(
    baseImg,
    frame * 256, 0, sw, 256,
    -pose.cx * scale, anchorY - pose.ay * scale, sw * scale, 256 * scale,
  )
}

function drawMotionFrame(key, frame, dyExtra = 0){
  const motion = MOTIONS[key]
  if(!motion) return false
  const img = loadAsset(motion.src)
  if(!img?.naturalWidth) return false
  const rectMeta = motion.frameRects ? motion.frameRects[frame] : { x: frame * motion.fw, y: 0, w: motion.fw, h: motion.fh }
  const poseTable = MOTION_POSES[key]
  const pose = Array.isArray(poseTable) ? poseTable[frame] : poseTable
  if(!rectMeta || !pose) return false
  const scale = PLAYER_TARGET_HEIGHT / pose.refH
  const anchorY = (pose.mode === 'feet' ? PLAYER_FEET_Y : PLAYER_AIR_CENTER_Y) + (pose.dyOff || 0) + dyExtra
  ctx.drawImage(
    img,
    rectMeta.x, rectMeta.y, rectMeta.w, rectMeta.h,
    -pose.cx * scale, anchorY - pose.ay * scale, rectMeta.w * scale, rectMeta.h * scale,
  )
  return true
}

function drawHoverMuzzleFx(fxFrame, fxScale, aimAngle, dyExtra = 0){
  if(fxFrame < 0) return
  const fx = MOTIONS.beamEffect
  const img = loadAsset(fx.src)
  if(!img?.naturalWidth) return
  const meta = fx.frameRects[fxFrame]
  if(!meta) return
  ctx.save()
  ctx.translate(22, -29 + dyExtra)
  if(aimAngle) ctx.rotate(aimAngle)
  ctx.drawImage(
    img,
    meta.x, meta.y, meta.w, meta.h,
    -meta.ox * fxScale, -meta.oy * fxScale, meta.w * fxScale, meta.h * fxScale,
  )
  ctx.restore()
}

function pickHoverCastStep(attack, time){
  const elapsed = Math.max(0, (time - attack.start) / 1000)
  const steps = attack.chained ? HOVER_CAST_CHAINED : HOVER_CAST_FIRST
  for(const s of steps){
    if(elapsed < s.t) return s
  }
  return steps[steps.length - 1]
}

function drawAttackPose(attack, time, dyExtra = 0){
  const key = attack.skill.motionKey
  const motion = MOTIONS[key]
  if(!motion) return false
  const progress = Math.max(0, Math.min(0.999, (time - attack.start) / (attack.end - attack.start)))
  // The character already jumps in world space. Skip uppercut wind-up and landing.
  let frame = Math.floor(progress * motion.frames)
  if(key === 'uppercut') frame = 4 + Math.floor(progress * 8)
  return drawMotionFrame(key, frame, dyExtra)
}

function drawPlayer(p, time, attackCharge){
  const form = FORMS[p.form] || FORMS.lux
  const baseImg = loadAsset(form.sprite)
  const blink = p.invulnUntil > time && Math.floor(time / 65) % 2 === 0
  const hoverBob = p.flying ? Math.sin(time / 185) * 2.4 : 0

  ctx.save()
  ctx.translate(p.x + p.w / 2, p.y + p.h)
  if(blink) ctx.globalAlpha = 0.45

  if(attackCharge > 0){
    rect(ctx, -27, -78, 54, 8, '#343047', 4)
    rect(ctx, -25, -76, 50 * attackCharge, 4, '#ffe478', 2)
    if(attackCharge >= 1){
      let lang = 'en'
      try{ lang = localStorage.getItem('amaterasu-language-v2') || 'en' }catch{}
      const release = { en: 'Release!', ja: 'はなす！', es: '¡Suelta!', zh: '松开！', ko: '놓으세요!' }
      label(ctx, release[lang] || release.en, 0, -91, 14, '#fff4a8')
    }
  }

  // Awakening aura pillar
  if(p.awakenUntil > time){
    const t = 1 - (p.awakenUntil - time) / 900
    ctx.save()
    ctx.globalAlpha = (1 - t) * 0.55
    rect(ctx, -38, -220, 76, 220, '#ffe885', 20)
    ctx.restore()
  }

  // Flight wing/aura shimmer + luminous buoyancy ring beneath feet
  if(p.flying){
    ctx.save()
    ctx.globalAlpha = 0.28 + 0.12 * Math.sin(time / 70)
    disc(ctx, 0, -28 + hoverBob, 28, form.badgeColor)
    ctx.globalAlpha = 0.36 + 0.14 * Math.sin(time / 95)
    ctx.strokeStyle = '#fff5bd'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.ellipse(0, 1 + hoverBob * 0.6, 17, 4.5, 0, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // Subtle lean on sprint / turnaround skid (feet pivot) or hover drift (body center pivot)
  const lean = p.flying ? (p.hoverLean || 0) : (p.lean || 0)
  if(Math.abs(lean) > 0.002){
    if(p.flying){
      ctx.translate(0, -28)
      ctx.rotate(lean)
      ctx.translate(0, 28)
    }else{
      ctx.rotate(lean)
    }
  }
  // Keep impact feedback subtle on animated attack sheets and flight.
  const stretch = p.attack || p.flying ? 0.25 : 1
  const sx = 1 + ((p.scaleX || 1) - 1) * stretch
  const sy = 1 + ((p.scaleY || 1) - 1) * stretch
  ctx.scale(p.right ? sx : -sx, sy)

  // Attack animation
  if(p.attack && time < p.attack.end){
    const skill = p.attack.skill
    if(p.attack.kind === 'hover'){
      const step = pickHoverCastStep(p.attack, time)
      const tilt = p.form === 'lux' ? step.tilt * 1.4 : step.tilt
      const bobY = hoverBob + step.shiftY
      ctx.save()
      ctx.translate(step.shiftX, -28 + bobY)
      if(Math.abs(tilt) > 0.001) ctx.rotate(tilt)
      ctx.translate(0, 28)
      if(p.form !== 'lux' && drawMotionFrame('cast', step.frame, 0)){
        drawHoverMuzzleFx(step.fx, step.fxScale || 0.2, p.attack.aimAngle || 0, 0)
      }else if(baseImg?.naturalWidth){
        drawBasePose(p.form, baseImg, 11, 0)
        drawHoverMuzzleFx(step.fx, step.fxScale || 0.2, p.attack.aimAngle || 0, 0)
      }
      ctx.restore()
      ctx.restore()
      return
    }
    if((p.form !== 'lux' || p.attack.kind === 'uppercut') && drawAttackPose(p.attack, time, hoverBob)){
      ctx.restore()
      return
    }
    const elapsed = (time - p.attack.start) / 1000
    // Lux slash visual (keeps calibrated Lux sprite + crisp golden crescent arc)
    if(baseImg && baseImg.naturalWidth){
      drawBasePose(p.form, baseImg, 5, 0)
    }
    const frac = Math.min(1, elapsed / skill.duration)
    ctx.strokeStyle = '#ffe07a'
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.arc(20, -28, 28, -1.1 + frac * 0.5, 0.9 + frac * 0.3)
    ctx.stroke()
    ctx.restore()
    return
  }

  let frame = 0
  if(p.awakenUntil > time) frame = 9
  else if(p.hurtUntil > time) frame = 7
  else if(p.flying){
    const fastFlight = Math.abs(p.vx) > 105 && time >= (p.hoverPoseUntil || 0)
    frame = fastFlight ? 12 : 11
  }
  else if(!p.standing) frame = 5
  else if(time < (p.landUntil || 0)) frame = 6
  else if(p.walk) frame = 1 + (Math.floor(time / 95) % 4)

  if(baseImg && baseImg.naturalWidth){
    drawBasePose(p.form, baseImg, frame, hoverBob)
  }else{
    rect(ctx, -16, -54, 32, 54, form.badgeColor, 8)
  }
  ctx.restore()
}

export function draw(world, time){
  const { stage, player, blocks, breakables, pickups, enemies, projectiles, effects, particles, camera, hud, prompt, attackCharge } = world
  const width = ctx.canvas.width
  const height = ctx.canvas.height
  ctx.imageSmoothingEnabled = false

  // Sky-to-earth gradient backdrop matching background/1.webp top sky (#438acd) seamlessly
  const shakeX = Math.round(camera.shakeX || 0)
  const shakeY = Math.round(camera.shakeY || 0)
  const bgY = Math.round(-camera.y * 0.65)
  const bg = ctx.createLinearGradient(0, 0, 0, Math.max(120, bgY + 12))
  bg.addColorStop(0, '#2a639c')
  bg.addColorStop(1, '#438acd')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, Math.max(0, bgY + 16))
  ctx.fillStyle = '#1b1629'
  ctx.fillRect(0, Math.max(0, bgY + 16), width, height)

  // Seamless mirror-tiled shrine backdrop anchored near main ground elevation
  const repeat = Math.round(540 * 1200 / 628)
  if(shrineBg && shrineBg.naturalWidth){
    const scroll = Math.round(camera.x * 0.42)
    const firstTile = Math.floor(scroll / repeat)
    for(let tileIndex = firstTile; ; tileIndex++){
      const drawX = tileIndex * repeat - scroll
      if(drawX >= width) break
      if(tileIndex % 2 === 0){
        ctx.drawImage(shrineBg, drawX, bgY, repeat + 1, 540)
      }else{
        ctx.save()
        ctx.translate(drawX + repeat + 1, bgY)
        ctx.scale(-1, 1)
        ctx.drawImage(shrineBg, 0, 0, repeat + 1, 540)
        ctx.restore()
      }
    }
    // Deep earth fill below main shrine horizon
    const earthTop = bgY + 538
    if(earthTop < height){
      ctx.fillStyle = '#1b1629'
      ctx.fillRect(0, earthTop, width, height - earthTop)
    }
  }

  // World-space draw (includes damped screen shake offset)
  ctx.save()
  ctx.translate(-Math.round(camera.x) + shakeX, -Math.round(camera.y) + shakeY)

  // Underground cellar cozy dark-stone wall framing (Stage 1 only)
  if(stage.id === 'stage-001'){
    rect(ctx, 1740, 482, 820, 184, '#1b162a')
    ctx.strokeStyle = '#473c63'
    ctx.lineWidth = 4
    ctx.strokeRect(1744, 484, 812, 178)
  }

  // Test Gym distance ruler & zone markers
  if(stage.isTestStage){
    ctx.save()
    for(let mx = 100; mx < stage.length; mx += 100){
      if(mx < camera.x - 40 || mx > camera.x + width + 40) continue
      ctx.fillStyle = mx % 500 === 0 ? '#ffe08a88' : '#ffffff33'
      ctx.fillRect(mx, 434, 2, 10)
      if(mx % 200 === 0) label(ctx, `${mx}`, mx, 430, 10, '#fff4cd99')
    }
    const zones = [
      [380, 260, 'ZONE 1 · 加速 / 慣性 / 切り返しブレーキ'],
      [1300, 162, 'ZONE 2 · 可変ジャンプ / 頂点滞空 / 着地演出'],
      [2120, 290, 'ZONE 3 · コヨーテタイム & 先行入力'],
      [2880, 24, 'ZONE 4 · 空中制御 & 飛行'],
      [3520, 220, 'ZONE 5 · 戦闘手応えアリーナ（ヒットストップ / ノックバック / 振動）'],
    ]
    for(const [zx, zy, zt] of zones){
      if(zx + 260 < camera.x || zx - 260 > camera.x + width) continue
      label(ctx, zt, zx, zy, 13, '#ffe89ecc')
    }
    ctx.restore()
  }

  // Terrain tiles
  for(const t of getTerrainTiles(stage)){
    if(t.x + t.w >= camera.x && t.x <= camera.x + width && t.y + t.h >= camera.y && t.y <= camera.y + height){
      ctx.drawImage(t.tile, t.x, t.y, t.w, t.h)
    }
  }

  // Decor sprites
  const animFrame = Math.floor(time / 240)
  for(const [name, x, y, size] of stage.decor){
    if(x + size >= camera.x && x - size <= camera.x + width){
      drawObj(name, x, y + 4, size, animFrame)
    }
  }

  // Hint signboards
  for(const h of stage.hints){
    if(h.x + 80 >= camera.x && h.x - 80 <= camera.x + width){
      drawObj('kanban', h.x, h.y + 4, 78, 0)
      if(stage.isTestStage) label(ctx, '読', h.x, h.y - 44, 15, '#ffe694')
    }
  }

  function guide(x, y, text, color = '#ffe694'){
    ctx.font = 'bold 17px "BR Wakaisho", system-ui'
    const w = ctx.measureText(text).width + 24
    rect(ctx, x - w / 2, y - 21, w, 30, '#171526ed', 10)
    label(ctx, text, x, y, 17, color)
  }

  for(const r of stage.riddles){
    if(r.kind !== 'jump-in-zone') continue
    if(r.zone.x > camera.x + width || r.zone.x + r.zone.w < camera.x) continue
    const count = hud.riddleCounts.get(r.id) || 0
    if(count >= r.requiredCount) continue
    const z = r.zone
    for(let i = 0; i < 28; i++){
      const x = z.x + (i + 0.5) * z.w / 28
      rect(ctx, x, z.y + z.h - 21 - (i * 7 % 9), 7, 4, i % 2 ? '#ffa5cb' : '#fff1f7', 2)
    }
    guide(z.x + z.w / 2, z.y - 12, `🌸 JUMP  ${count}/${r.requiredCount}`, '#ffcee3')
  }

  if(!stage.isTestStage){
    if(player.x < 330) guide(160, 244, '↑ JUMP')
    guide(1850, 365, '🔑 ↓')
    guide(2470, 514, '↑ EXIT')
  }

  // Checkpoints (except initial start)
  for(const cp of stage.checkpoints.slice(1)){
    if(cp.x + 30 >= camera.x && cp.x - 30 <= camera.x + width){
      drawCheckpoint(cp, hud.activatedCheckpoints.has(cp.id), time)
    }
  }

  // Goal Torii back pillar (frame 0 behind player)
  drawObj('torii', stage.goal.x, stage.goal.y + 16, 260, 0)
  label(ctx, '⛩ GOAL', stage.goal.x, stage.goal.y - 252, 22, '#ffe478')

  // ? Blocks
  for(const b of blocks){
    if(b.x + 64 < camera.x || b.x - 16 > camera.x + width) continue
    const t = b.hit === undefined ? 1 : Math.max(0, Math.min(1, (time - b.hit) / 320))
    const by = b.y - Math.round(16 * Math.sin(Math.PI * Math.min(1, t * 1.5)))
    if(t < 1) drawBurst(b.x + 24, by + 24, t)
    const isLocked = b.state === 'locked'
    const isSolved = b.state === 'solved'
    const key = b.reward?.itemId === 'key-shrine'
    const gold = key || b.requiredItem === 'key-shrine'
    if(key && !isSolved) guide(b.x + 24, by - 16, '🔑')
    const borderCol = t < 0.35 ? '#fff7ab' : gold ? '#ffcf54' : '#342e58'
    const fillCol = isSolved ? '#3e7f77' : b.hint ? '#19768b' : gold ? '#71411a' : '#7954bf'
    rect(ctx, b.x, by, 48, 48, borderCol, 10)
    rect(ctx, b.x + 2, by + 2, 44, 40, fillCol, 8)
    label(ctx, isSolved ? '✓' : b.hint ? '💬' : isLocked ? '🔒' : gold && !key ? '🔓' : '?', b.x + 24, by + 33, isLocked ? 22 : 30)
  }

  // Breakables
  for(const br of breakables){
    if(br.broken) continue
    drawBreakable(br, time)
    if(!stage.isTestStage && br.kind === 'crate') guide(br.x + br.w / 2, br.y - 14, '⚔ ATK / J')
    if(!stage.isTestStage && br.kind === 'rock') guide(br.x + br.w / 2, br.y - 16, '🪞 + ATK')
    if(!stage.isTestStage && br.kind === 'seal') guide(br.x + br.w / 2, br.y - 16, '☀ + ATK')
  }

  // Pickups (relics, keys, collectibles, healing)
  for(const pk of pickups){
    if(!pk.taken) drawWorldPickup(pk, time)
  }

  // Enemies (keep drawing purified enemies during their 4-frame damage -> purify animation)
  for(const en of enemies){
    drawEnemy(en, time)
  }

  // Player
  drawPlayer(player, time, attackCharge)

  // Projectiles
  for(const pr of projectiles){
    ctx.save()
    const angle = Math.atan2(pr.vy, pr.vx)
    ctx.translate(pr.x, pr.y)
    ctx.rotate(angle)
    ctx.globalAlpha = 0.32
    ctx.fillStyle = pr.color
    ctx.beginPath()
    ctx.ellipse(-pr.radius * 0.75, 0, pr.radius * 1.9, pr.radius * 0.85, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 0.42
    disc(ctx, 0, 0, pr.radius * 1.45, pr.color)
    ctx.globalAlpha = 1
    disc(ctx, 0, 0, pr.radius, pr.color)
    disc(ctx, 0, 0, pr.radius * 0.45, '#ffffff')
    ctx.restore()
  }

  // Goal Torii front pillar (frame 1 in front of player!)
  drawObj('torii', stage.goal.x, stage.goal.y + 16, 260, 1)

  // World-space particles (dust puffs, hit sparks, breakable debris)
  drawParticles(particles)

  // Transient particle effects
  for(const fx of effects){
    const t = Math.min(1, (time - fx.start) / fx.duration)
    drawBurst(fx.x, fx.y, t, fx.colorA, fx.colorB)
  }

  ctx.restore()

  // Respawn / hurt flash overlay
  if(hud.respawnFlash && time - hud.respawnFlash < 240){
    ctx.save()
    ctx.globalAlpha = (1 - (time - hud.respawnFlash) / 240) * 0.25
    ctx.fillStyle = '#ffe8a3'
    ctx.fillRect(0, 0, width, height)
    ctx.restore()
  }

  // HUD
  ctx.save()
  const scale = Math.min(1, width / 500)
  ctx.scale(scale, scale)
  rect(ctx, 14, 12, 412, 74, '#14192ce8', 16)
  ctx.strokeStyle = '#fff4cd66'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(14, 12, 412, 74, 16)
  ctx.stroke()

  // Row 1: Hearts + Form badge + Collectibles + Keys
  let hearts = ''
  for(let i = 0; i < hud.maxHearts; i++) hearts += i < hud.hearts ? '♥ ' : '♡ '
  label(ctx, hearts.trim(), 28, 41, 20, '#ff6b7a', 'left')

  const form = FORMS[player.form] || FORMS.lux
  rect(ctx, 118, 21, 134, 24, form.badgeColor, 12)
  label(ctx, form.name.replace(' Amaterasu', ''), 185, 38, 13, '#171526')

  if(stage.isTestStage){
    label(ctx, 'TEST GYM', 312, 40, 13, '#8ef5bd')
  }else{
    label(ctx, `✦ ${hud.collectedCount}/${hud.totalCollectibles}`, 296, 40, 17, '#ffe08a')
    if(hud.keys > 0){
      label(ctx, `🔑×${hud.keys}`, 376, 40, 16, '#ffd166')
    }
  }

  // Row 2: Flight Gauge
  label(ctx, 'FLY', 30, 72, 13, '#9fe8ff', 'left')
  rect(ctx, 64, 58, 224, 14, '#2a2844', 7)
  const pct = Math.max(0, Math.min(1, player.flightGauge / form.flightCapacity))
  if(pct > 0){
    rect(ctx, 66, 60, Math.max(6, Math.round(220 * pct)), 10, pFlightColor(pct, player.flying), 5)
  }
  label(ctx, `${player.flightGauge.toFixed(1)}s`, 300, 71, 13, '#d7f3ff', 'left')
  ctx.restore()

  // Context prompt (near Signboard or Goal Torii)
  if(prompt){
    ctx.save()
    ctx.translate(width / 2, height - 34)
    const pScale = Math.min(1, (width - 28) / 360)
    ctx.scale(pScale, pScale)
    rect(ctx, -175, -24, 350, 40, '#171526f0', 14)
    ctx.strokeStyle = '#ffc94a'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.roundRect(-175, -24, 350, 40, 14)
    ctx.stroke()
    label(ctx, prompt, 0, 2, 15, '#ffe89e')
    ctx.restore()
  }

  // Toast banner (awakening, collectible, checkpoint, locked hint, save error)
  if(hud.toast && time < hud.toast.until){
    const alpha = Math.min(1, (hud.toast.until - time) / 350)
    const tScale = Math.min(1, (width - 28) / 420)
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(width / 2, 0)
    ctx.scale(tScale, tScale)
    rect(ctx, -205, 96, 410, 42, '#171526f0', 14)
    label(ctx, hud.toast.text, 0, 122, 15, hud.toast.color || '#ffe27a')
    ctx.restore()
  }
}

function pFlightColor(pct, flying){
  if(pct < 0.25) return '#ff8b7b'
  return flying ? '#ffe478' : '#72e6ff'
}
