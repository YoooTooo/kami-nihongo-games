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
        touch: 'Tap JUMP for a short hop, or hold for a high jump. Press and hold JUMP again in mid-air to Fly! In flight, tap ATK to hover and shoot at enemies ahead.',
        kb: 'Tap Space / W for a short hop, hold for a high jump. Hold Space / W again in mid-air to Fly! In flight, tap J to hover and shoot at enemies ahead.',
        target: 'jump',
      },
      {
        title: 'ATTACK & POWERS',
        touch: 'Tap ATK to slash. Hold left or right and tap ATK repeatedly to chain dashes. Press ATK and JUMP in either order for an uppercut! After awakening, hold and release ATK for a special!',
        kb: 'Tap J to slash. Hold left or right and tap J repeatedly to chain dashes. Press J and Space in either order for an uppercut! After awakening, hold and release J for a special!',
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
        touch: 'JUMP 短押しで小ジャンプ、長押しで大ジャンプ！空中で押し直して長押しすると飛べます。飛行中にATKで、高さを保って前の敵に光弾を撃ちます。',
        kb: 'Space / W の短押しで小ジャンプ、長押しで大ジャンプ！空中で押し直して長押しすると飛べます。飛行中にJで、高さを保って前の敵に光弾を撃ちます。',
        target: 'jump',
      },
      {
        title: 'こうげき・必殺技',
        touch: 'ATKで攻撃！ 左右を押したままATK連打で連続ダッシュ。ATKとJUMPを続けて押すと昇竜拳！ どちらが先でもOK。 覚醒後はATKが光るまで長押しして離すと必殺技。',
        kb: 'Jで攻撃！ 左右を押したままJ連打で連続ダッシュ。JとSpaceを続けて押すと昇竜拳！ どちらが先でもOK。 覚醒後はJが光るまで長押しして離すと必殺技。',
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
        touch: 'Toca JUMP para un salto corto o mantén para saltar alto. ¡Mantén JUMP en el aire para volar! En vuelo, pulsa ATK para mantener la altura y disparar hacia los enemigos de enfrente.',
        kb: 'Pulsa Space / W para salto corto o mantén para salto alto. ¡Mantén Space / W en el aire para volar! En vuelo, pulsa J para mantener la altura y disparar hacia los enemigos de enfrente.',
        target: 'jump',
      },
      {
        title: 'ATACAR',
        touch: 'Pulsa ATK para atacar. Mantén una dirección y pulsa ATK varias veces para encadenar embestidas. Pulsa ATK y JUMP en cualquier orden para un gancho. Tras despertar, carga ATK y suelta para el especial.',
        kb: 'Pulsa J para atacar. Mantén una dirección y pulsa J varias veces para encadenar embestidas. Pulsa J y Space en cualquier orden para un gancho. Tras despertar, carga J y suelta para el especial.',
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
        touch: '轻点 JUMP 小跳，长按大跳！在空中再次按住 JUMP 即可飞行。 飞行时轻按 ATK 悬停，向前方敌人发射光弹。',
        kb: '轻按 Space / W 小跳，长按大跳！在空中再次按住 Space / W 即可飞行。 飞行时轻按 J 悬停，向前方敌人发射光弹。',
        target: 'jump',
      },
      {
        title: '攻击与必杀技',
        touch: '轻按 ATK 攻击。按住左右方向并连点 ATK 可连续冲刺斩。连续按 ATK 和 JUMP 使出升龙拳，顺序不限！觉醒后长按 ATK 蓄满松开发动必杀技。',
        kb: '轻按 J 攻击。按住左右方向并连点 J 可连续冲刺斩。连续按 J 和 Space 使出升龙拳，顺序不限！觉醒后长按 J 蓄满松开发动必杀技。',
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
        touch: 'JUMP를 짧게 누르면 낮은 점프, 길게 누르면 높은 점프! 공중에서 다시 길게 누르면 날 수 있어요. 비행 중 ATK를 누르면 높이를 유지하며 앞에 있는 적에게 빛의 탄을 쏩니다.',
        kb: 'Space / W를 짧게 누르면 낮은 점프, 길게 누르면 높은 점프! 공중에서 다시 길게 누르면 날 수 있어요. 비행 중 J를 누르면 높이를 유지하며 앞에 있는 적에게 빛의 탄을 쏩니다.',
        target: 'jump',
      },
      {
        title: '공격과 필살기',
        touch: 'ATK로 공격! 좌우 방향을 누른 채 ATK를 연타하면 연속 돌진해요. ATK와 JUMP를 순서에 상관없이 연달아 누르면 올려치기! 각성 후 ATK를 길게 눌러 충전하고 떼면 필살기!',
        kb: 'J로 공격! 좌우 방향을 누른 채 J를 연타하면 연속 돌진해요. J와 Space를 순서에 상관없이 연달아 누르면 올려치기! 각성 후 J를 길게 눌러 충전하고 떼면 필살기!',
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
