// Amaterasu Runner-style 5-language guided tutorial for Kotodama Adventure.
// Shares the repo-wide 'amaterasu-language-v2' language preference and persists completion.

const LANG_KEY = 'amaterasu-language-v2'
const SEEN_KEY = 'kotodama-adventure:tutorial-seen-v1'
const SUPPORTED_LANGS = ['en', 'ja', 'es', 'zh', 'ko']

const COPY = {
  en: {
    back: 'BACK',
    next: 'NEXT',
    done: 'GOT IT!',
    skip: 'SKIP',
    steps: [
      {
        title: 'MOVE & PLATFORMS',
        touch: 'Hold ◀ ▶ to run. You can jump right up through wooden and cloud platforms from below!',
        kb: 'Use ← → (or A / D) to run. You can jump right up through wooden and cloud platforms from below!',
        target: 'move',
      },
      {
        title: 'JUMP & FLY',
        touch: 'Tap JUMP for a short hop, or hold for a high jump. Press and hold JUMP again in mid-air to Fly!',
        kb: 'Tap Space / W for a short hop, hold for a high jump. Hold Space / W again in mid-air to Fly!',
        target: 'jump',
      },
      {
        title: 'ATTACK & POWERS',
        touch: 'Tap ATK to slash enemies & crates. Move + ATK for a dash attack, or hold ATK after awakening for a Power Skill!',
        kb: 'Press J (or Z) to slash. Move + J to dash-attack, or hold J (or press K) after awakening for a Power Skill!',
        target: 'attack',
      },
      {
        title: 'PUZZLES & AWAKENING',
        touch: 'Bump ? blocks from below to solve Japanese puzzles, awaken stronger forms, collect treasures, and tap ACT at the Goal Torii!',
        kb: 'Bump ? blocks from below to solve Japanese puzzles, awaken stronger forms, collect treasures, and press E / ↑ at the Goal Torii!',
        target: null,
      },
    ],
  },
  ja: {
    back: 'もどる',
    next: 'つぎへ',
    done: 'わかった！',
    skip: 'スキップ',
    steps: [
      {
        title: 'いどう・すりぬけ床',
        touch: '◀ ▶ を長押しで走ります。木や雲の台は下からジャンプしてそのまま上に乗れます！',
        kb: '← →（または A / D）で走ります。木や雲の台は下からジャンプしてそのまま上に乗れます！',
        target: 'move',
      },
      {
        title: 'ジャンプ・飛行',
        touch: 'JUMP 短押しで小ジャンプ、長押しで大ジャンプ！空中で押し直して長押しすると飛べます。',
        kb: 'Space / W の短押しで小ジャンプ、長押しで大ジャンプ！空中で押し直して長押しすると飛べます。',
        target: 'jump',
      },
      {
        title: 'こうげき・必殺技',
        touch: 'ATK で敵や木箱を攻撃！移動しながらでダッシュ攻撃、覚醒後は長押しで必殺技が出ます。',
        kb: 'J（または Z）で攻撃！移動＋J でダッシュ攻撃、覚醒後は長押し（または K）で必殺技が出ます。',
        target: 'attack',
      },
      {
        title: '「?」ブロックと覚醒',
        touch: '「?」ブロックを下から叩いて日本語クイズに挑戦！神器で覚醒し、お宝を集めて鳥居で ACT を押そう。',
        kb: '「?」ブロックを下から叩いて日本語クイズに挑戦！神器で覚醒し、お宝を集めて鳥居で E / ↑ を押そう。',
        target: null,
      },
    ],
  },
  es: {
    back: 'ATRÁS',
    next: 'SIGUIENTE',
    done: '¡ENTENDIDO!',
    skip: 'OMITIR',
    steps: [
      {
        title: 'MOVERSE',
        touch: 'Mantén ◀ ▶ para correr. ¡Puedes saltar desde abajo para subir a las plataformas de madera y nubes!',
        kb: 'Usa ← → (o A / D) para correr. ¡Puedes saltar desde abajo para subir a plataformas de madera y nubes!',
        target: 'move',
      },
      {
        title: 'SALTAR Y VOLAR',
        touch: 'Toca JUMP para un salto corto o mantén para saltar alto. ¡Mantén JUMP en el aire para volar!',
        kb: 'Pulsa Space / W para salto corto o mantén para salto alto. ¡Mantén Space / W en el aire para volar!',
        target: 'jump',
      },
      {
        title: 'ATACAR',
        touch: 'Toca ATK para atacar enemigos y cajas. Muévete + ATK para embestir, o mantén ATK tras despertar para un poder especial.',
        kb: 'Pulsa J (o Z) para atacar. Muévete + J para embestir, o mantén J (o K) tras despertar para un poder especial.',
        target: 'attack',
      },
      {
        title: 'ACERTIJOS Y META',
        touch: 'Golpea bloques ? desde abajo para resolver retos de japonés, despertar poderes y tocar ACT en la puerta torii.',
        kb: 'Golpea bloques ? desde abajo para resolver retos de japonés, despertar poderes y pulsar E / ↑ en la puerta torii.',
        target: null,
      },
    ],
  },
  zh: {
    back: '返回',
    next: '下一步',
    done: '知道了！',
    skip: '跳过',
    steps: [
      {
        title: '移动与平台',
        touch: '按住 ◀ ▶ 奔跑。木台和云台可以从下方直接跳上去！',
        kb: '用 ← →（或 A / D）奔跑。木台和云台可以从下方直接跳上去！',
        target: 'move',
      },
      {
        title: '跳跃与飞行',
        touch: '轻点 JUMP 小跳，长按大跳！在空中再次按住 JUMP 即可飞行。',
        kb: '轻按 Space / W 小跳，长按大跳！在空中再次按住 Space / W 即可飞行。',
        target: 'jump',
      },
      {
        title: '攻击与必杀技',
        touch: '点按 ATK 攻击敌人与木箱；移动+ATK 冲刺斩，觉醒后长按 ATK 释放强力技能！',
        kb: '按 J（或 Z）攻击；移动+J 冲刺斩，觉醒后长按 J（或按 K）释放强力技能！',
        target: 'attack',
      },
      {
        title: '解谜与觉醒',
        touch: '从下方顶开 ? 方块解答日语谜题，获得神器觉醒并收集宝物，到终点鸟居点 ACT 通关！',
        kb: '从下方顶开 ? 方块解答日语谜题，获得神器觉醒并收集宝物，到终点鸟居按 E / ↑ 通关！',
        target: null,
      },
    ],
  },
  ko: {
    back: '이전',
    next: '다음',
    done: '알겠어요!',
    skip: '건너뛰기',
    steps: [
      {
        title: '이동과 발판',
        touch: '◀ ▶ 를 눌러 달리세요. 나무와 구름 발판은 아래에서 점프해 바로 올라탈 수 있어요!',
        kb: '← → (또는 A / D)로 달리세요. 나무와 구름 발판은 아래에서 점프해 바로 올라탈 수 있어요!',
        target: 'move',
      },
      {
        title: '점프와 비행',
        touch: 'JUMP를 짧게 누르면 낮은 점프, 길게 누르면 높은 점프! 공중에서 다시 길게 누르면 날 수 있어요.',
        kb: 'Space / W를 짧게 누르면 낮은 점프, 길게 누르면 높은 점프! 공중에서 다시 길게 누르면 날 수 있어요.',
        target: 'jump',
      },
      {
        title: '공격과 필살기',
        touch: 'ATK로 적과 상자를 공격하세요. 이동+ATK로 대시 공격, 각성 후 길게 누르면 필살기가 나갑니다!',
        kb: 'J(또는 Z)로 공격하세요. 이동+J로 대시 공격, 각성 후 길게 누르거나 K로 필살기가 나갑니다!',
        target: 'attack',
      },
      {
        title: '퀴즈와 각성',
        touch: '아래에서 ? 블록을 쳐서 일본어 퀴즈를 풀고 각성하세요. 보물을 모아 도리이에서 ACT를 누르면 클리어!',
        kb: '아래에서 ? 블록을 쳐서 일본어 퀴즈를 풀고 각성하세요. 보물을 모아 도리이에서 E / ↑ 로 클리어!',
        target: null,
      },
    ],
  },
}

function detectInitialLang(){
  try{
    const saved = localStorage.getItem(LANG_KEY)
    if(saved && SUPPORTED_LANGS.includes(saved)) return saved
  }catch{}
  const nav = (navigator.language || 'en').slice(0, 2).toLowerCase()
  return SUPPORTED_LANGS.includes(nav) ? nav : 'en'
}

export function createTutorial({ overlayEl, onOpen, onClose, sfx }){
  let lang = detectInitialLang()
  let stepIndex = 0
  let active = false
  let seen = false
  try{ seen = localStorage.getItem(SEEN_KEY) === '1' }catch{}

  const titleEl = overlayEl.querySelector('#tutorialTitle')
  const bodyEl = overlayEl.querySelector('#tutorialBody')
  const progressEl = overlayEl.querySelector('#tutorialProgress')
  const backBtn = overlayEl.querySelector('#tutorialBack')
  const nextBtn = overlayEl.querySelector('#tutorialNext')
  const skipBtn = overlayEl.querySelector('#tutorialSkip')
  const panelEl = overlayEl.querySelector('.tutorial-panel')
  const langButtons = [...overlayEl.querySelectorAll('.tutorial-language')]

  const focusTargets = {
    move: () => document.querySelector('#pad .pad-group'),
    jump: () => document.querySelector('#pad [data-action="jump"]'),
    attack: () => document.querySelector('#pad [data-action="attack"]'),
  }

  function clearFocus(){
    for(const getter of Object.values(focusTargets)){
      getter()?.classList.remove('tutorial-focus')
    }
  }

  function render(){
    const pack = COPY[lang] || COPY.en
    const step = pack.steps[stepIndex]
    const isTouch = matchMedia('(any-pointer:coarse)').matches

    clearFocus()
    const targetEl = step.target ? focusTargets[step.target]?.() : null
    if(isTouch && targetEl){
      targetEl.classList.add('tutorial-focus')
    }
    panelEl.classList.toggle('has-pointer', Boolean(isTouch && targetEl))

    titleEl.textContent = step.title
    bodyEl.textContent = isTouch ? step.touch : step.kb
    progressEl.textContent = `${stepIndex + 1} / ${pack.steps.length}`
    backBtn.textContent = pack.back
    backBtn.disabled = stepIndex === 0
    nextBtn.textContent = stepIndex === pack.steps.length - 1 ? pack.done : pack.next
    if(skipBtn) skipBtn.textContent = pack.skip

    for(const btn of langButtons){
      const isCur = btn.dataset.language === lang
      btn.classList.toggle('active', isCur)
      btn.setAttribute('aria-pressed', String(isCur))
    }
  }

  function open(){
    stepIndex = 0
    active = true
    overlayEl.classList.add('active')
    overlayEl.hidden = false
    overlayEl.parentElement?.classList.add('tutorial-open')
    onOpen?.()
    render()
    nextBtn.focus()
  }

  function close(){
    if(!active) return
    active = false
    seen = true
    try{ localStorage.setItem(SEEN_KEY, '1') }catch{}
    clearFocus()
    overlayEl.classList.remove('active')
    overlayEl.hidden = true
    overlayEl.parentElement?.classList.remove('tutorial-open')
    onClose?.()
  }

  function next(){
    sfx?.click()
    const pack = COPY[lang] || COPY.en
    if(stepIndex < pack.steps.length - 1){
      stepIndex++
      render()
    }else{
      close()
    }
  }

  function prev(){
    if(stepIndex <= 0) return
    sfx?.click()
    stepIndex--
    render()
  }

  for(const btn of langButtons){
    btn.onclick = () => {
      sfx?.click()
      lang = btn.dataset.language
      try{ localStorage.setItem(LANG_KEY, lang) }catch{}
      render()
    }
  }

  backBtn.onclick = prev
  nextBtn.onclick = next
  if(skipBtn) skipBtn.onclick = () => { sfx?.click(); close() }

  function handleKey(e){
    if(!active) return false
    if(e.code === 'ArrowRight' || e.code === 'Enter' || e.code === 'Space'){
      e.preventDefault(); next(); return true
    }
    if(e.code === 'ArrowLeft'){
      e.preventDefault(); prev(); return true
    }
    if(e.code === 'Escape'){
      e.preventDefault(); sfx?.click(); close(); return true
    }
    return false
  }

  return {
    isActive: () => active,
    hasSeen: () => seen,
    open,
    close,
    handleKey,
  }
}
