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
        touch: 'Tap ATK to slash. Double-tap a direction, hold the second tap and press ATK to dash. After awakening, hold ATK until charged and release for a Power Skill!',
        kb: 'Press J (or Z) to slash. Double-tap a direction, hold the second tap and press J to dash. After awakening, hold J until charged and release, or press K, for a Power Skill!',
        target: 'attack',
      },
      {
        title: 'PUZZLES & AWAKENING',
        touch: 'Hit 💬 from below for hints and ? for quizzes. At the gate, use ACT to finish. Find all 5 treasures for a perfect clear!',
        kb: 'Hit 💬 from below for hints and ? for quizzes. At the gate, use E / ↑ to finish. Find all 5 treasures for a perfect clear!',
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
        touch: 'ATKを押して離すと攻撃！左右どちらかを2回押し、2回目を押したままATKでダッシュ攻撃。覚醒後はATKを長押しして、光ったら離すと必殺技！',
        kb: 'J（またはZ）を押して離すと攻撃！左右どちらかを2回押し、2回目を押したままJでダッシュ攻撃。覚醒後はJを長押しして光ったら離すか、Kで必殺技！',
        target: 'attack',
      },
      {
        title: 'ヒント・クイズ・ゴール',
        touch: '下から叩こう！ 💬はヒント、？はクイズ。右の鳥居でACTを押すとクリア！ お宝5個でパーフェクト。',
        kb: '下から叩こう！ 💬はヒント、？はクイズ。右の鳥居でE / ↑を押すとクリア！ お宝5個でパーフェクト。',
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
        touch: 'Toca ATK para atacar. Pulsa dos veces una dirección y luego ATK para embestir. Tras despertar, mantén ATK hasta cargar y suelta para usar el poder especial.',
        kb: 'Pulsa J (o Z) para atacar. Pulsa dos veces una dirección y luego J para embestir. Tras despertar, mantén J hasta cargar y suelta, o pulsa K, para usar el poder especial.',
        target: 'attack',
      },
      {
        title: 'ACERTIJOS Y META',
        touch: 'Golpea 💬 desde abajo para ver pistas y ? para jugar. Usa ACT en el torii para terminar. ¡Consigue los 5 tesoros para un final perfecto!',
        kb: 'Golpea 💬 desde abajo para ver pistas y ? para jugar. Usa E / ↑ en el torii para terminar. ¡Consigue los 5 tesoros para un final perfecto!',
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
        touch: '点按 ATK 攻击；连按两次方向再按 ATK 冲刺斩。觉醒后长按 ATK 蓄力，蓄满后松开发动必杀技！',
        kb: '按 J（或 Z）攻击；连按两次方向再按 J 冲刺斩。觉醒后长按 J 蓄力并松开，或按 K 发动必杀技！',
        target: 'attack',
      },
      {
        title: '解谜与觉醒',
        touch: '从下方顶 💬 看提示，顶 ? 答题。在右边的鸟居按 ACT 即可通关，集齐5件宝物可完美通关！',
        kb: '从下方顶 💬 看提示，顶 ? 答题。在右边的鸟居按 E / ↑ 即可通关，集齐5件宝物可完美通关！',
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
        touch: 'ATK를 눌렀다 떼면 공격합니다. 방향을 두 번 누른 뒤 ATK로 대시 공격! 각성 후 ATK를 길게 눌러 충전하고 떼면 필살기!',
        kb: 'J(또는 Z)를 눌렀다 떼면 공격합니다. 방향을 두 번 누른 뒤 J로 대시 공격! 각성 후 J를 길게 눌러 충전하고 떼거나 K로 필살기!',
        target: 'attack',
      },
      {
        title: '퀴즈와 각성',
        touch: '아래에서 💬를 치면 힌트, ?를 치면 퀴즈가 나와요. 오른쪽 도리이에서 ACT 버튼을 누르면 클리어! 보물 5개를 모으면 퍼펙트!',
        kb: '아래에서 💬를 치면 힌트, ?를 치면 퀴즈가 나와요. 오른쪽 도리이에서 E / ↑ 버튼을 누르면 클리어! 보물 5개를 모으면 퍼펙트!',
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
