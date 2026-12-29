import {
  DEFAULT_PHYSICS,
  PHYSICS_GROUPS,
  PHYSICS_PRESETS,
  resetPhysicsState,
  savePhysicsState,
} from './physics.js'

function formatVal(val, unit){
  const rounded = Math.abs(val) < 10 && !Number.isInteger(val) ? val.toFixed(2) : String(Math.round(val * 100) / 100)
  return unit ? `${rounded}${unit}` : rounded
}

export function createDevPanel({ panelEl, toggleBtn, physics, actions }){
  const inputs = new Map()
  const valueEls = new Map()
  let telemetryEl = null
  let stageStatusEl = null
  let open = false

  function syncSliders(){
    for(const [key, input] of inputs){
      const val = physics[key]
      input.value = String(val)
      const badge = valueEls.get(key)
      if(badge) badge.textContent = formatVal(val, input.dataset.unit || '')
    }
  }

  function setOpen(next){
    open = Boolean(next)
    panelEl.hidden = !open
    toggleBtn.setAttribute('aria-pressed', String(open))
    toggleBtn.classList.toggle('active', open)
    if(open) syncSliders()
  }

  function build(){
    panelEl.innerHTML = ''

    const header = document.createElement('div')
    header.className = 'dev-head'
    header.innerHTML = `
      <strong>⚙ Game Feel Tuner</strong>
      <div class="dev-head-actions">
        <button type="button" class="dev-mini" data-dev="copy">JSON</button>
        <button type="button" class="dev-mini" data-dev="reset">Reset</button>
        <button type="button" class="dev-mini" data-dev="close">✕</button>
      </div>
    `
    panelEl.appendChild(header)

    telemetryEl = document.createElement('div')
    telemetryEl.className = 'dev-telemetry'
    telemetryEl.textContent = 'vx: 0 | vy: 0 | GROUND'
    panelEl.appendChild(telemetryEl)

    // Stage & Test Gym controls
    const tools = document.createElement('div')
    tools.className = 'dev-tools'
    stageStatusEl = document.createElement('div')
    stageStatusEl.className = 'dev-stage-bar'
    tools.appendChild(stageStatusEl)

    const row1 = document.createElement('div')
    row1.className = 'dev-btn-row'
    row1.innerHTML = `
      <button type="button" class="dev-chip" data-dev="stage-main">Stage 1</button>
      <button type="button" class="dev-chip" data-dev="stage-lab">🧪 Test Gym</button>
      <button type="button" class="dev-chip" data-dev="respawn-enemies">敵リスポーン</button>
      <button type="button" class="dev-chip" data-dev="warp-combat">戦闘エリアへ</button>
    `
    tools.appendChild(row1)

    const row2 = document.createElement('div')
    row2.className = 'dev-btn-row'
    row2.innerHTML = `
      <span class="dev-inline-label">形態(Lab):</span>
      <button type="button" class="dev-chip" data-dev-form="lux">Lux</button>
      <button type="button" class="dev-chip" data-dev-form="amaterasu">Amaterasu</button>
      <button type="button" class="dev-chip" data-dev-form="goddess">Goddess</button>
    `
    tools.appendChild(row2)

    const presetRow = document.createElement('div')
    presetRow.className = 'dev-btn-row'
    for(const [id, preset] of Object.entries(PHYSICS_PRESETS)){
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'dev-chip preset'
      btn.textContent = preset.label
      btn.onclick = () => {
        resetPhysicsState(physics, id)
        syncSliders()
        actions.notify?.(`Preset: ${preset.label}`)
      }
      presetRow.appendChild(btn)
    }
    tools.appendChild(presetRow)
    panelEl.appendChild(tools)

    // Scrollable slider groups
    const body = document.createElement('div')
    body.className = 'dev-body'
    for(const group of PHYSICS_GROUPS){
      const details = document.createElement('details')
      details.open = group.id === 'ground' || group.id === 'jump' || group.id === 'combat'
      const summary = document.createElement('summary')
      summary.textContent = group.title
      details.appendChild(summary)

      for(const p of group.params){
        const row = document.createElement('label')
        row.className = 'dev-slider-row'

        const top = document.createElement('div')
        top.className = 'dev-slider-top'
        const nameSpan = document.createElement('span')
        nameSpan.textContent = p.label
        const valSpan = document.createElement('span')
        valSpan.className = 'dev-slider-val'
        valSpan.textContent = formatVal(physics[p.key], p.unit)
        top.append(nameSpan, valSpan)

        const input = document.createElement('input')
        input.type = 'range'
        input.min = String(p.min)
        input.max = String(p.max)
        input.step = String(p.step)
        input.value = String(physics[p.key])
        input.dataset.unit = p.unit
        input.oninput = () => {
          const next = Number(input.value)
          if(Number.isFinite(next)){
            physics[p.key] = next
            valSpan.textContent = formatVal(next, p.unit)
            savePhysicsState(physics)
          }
        }
        // Prevent arrow keys on range sliders from fighting player movement keys
        input.onkeydown = e => e.stopPropagation()

        inputs.set(p.key, input)
        valueEls.set(p.key, valSpan)
        row.append(top, input)
        details.appendChild(row)
      }
      body.appendChild(details)
    }
    panelEl.appendChild(body)

    // Wire header & tool buttons
    panelEl.querySelector('[data-dev="close"]').onclick = () => setOpen(false)
    panelEl.querySelector('[data-dev="reset"]').onclick = () => {
      resetPhysicsState(physics, 'balanced')
      syncSliders()
      actions.notify?.('Physics reset to Balanced defaults')
    }
    panelEl.querySelector('[data-dev="copy"]').onclick = async () => {
      const json = JSON.stringify(physics, null, 2)
      try{
        await navigator.clipboard?.writeText(json)
        actions.notify?.('Copied physics JSON to clipboard!')
      }catch{
        console.info('Kotodama Adventure Physics JSON:\n' + json)
        actions.notify?.('Logged physics JSON to console')
      }
    }
    panelEl.querySelector('[data-dev="stage-main"]').onclick = () => actions.selectStage('stage-001')
    panelEl.querySelector('[data-dev="stage-lab"]').onclick = () => actions.selectStage('stage-feel-lab')
    panelEl.querySelector('[data-dev="respawn-enemies"]').onclick = () => actions.respawnEnemies()
    panelEl.querySelector('[data-dev="warp-combat"]').onclick = () => actions.warpCombatArena()
    panelEl.querySelectorAll('[data-dev-form]').forEach(btn => {
      btn.onclick = () => actions.setTestForm(btn.dataset.devForm)
    })

    // Stop pointer events inside dev panel from bubbling to canvas
    panelEl.addEventListener('pointerdown', e => e.stopPropagation())
  }

  build()
  toggleBtn.onclick = () => {
    setOpen(!open)
    toggleBtn.blur()
  }

  return {
    isOpen: () => open,
    setOpen,
    toggle: () => setOpen(!open),
    updateTelemetry(info){
      if(!open || !telemetryEl) return
      telemetryEl.textContent =
        `vx:${String(Math.round(info.vx)).padStart(4)} vy:${String(Math.round(info.vy)).padStart(4)} ` +
        `| ${info.state} | coy:${Math.round(info.coyote * 1000)}ms buf:${Math.round(info.jumpBuffer * 1000)}ms`
      if(stageStatusEl){
        stageStatusEl.textContent = `Stage: ${info.stageName} · Form: ${info.form}`
      }
    },
    getDefaults: () => ({ ...DEFAULT_PHYSICS }),
  }
}
