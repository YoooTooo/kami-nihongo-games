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
        touch: 'Slide the stick left/right to run. Jump up through wood and cloud platforms, or hold straight down to drop back through them!',
        kb: 'Use ← → (or A / D) to run. Jump up through wood and cloud platforms, or hold ↓ (or S) to drop back through them!',
        target: 'move',
      },
      {
        title: 'JUMP & FLY',
        touch: 'Tap JUMP for a short hop, or hold for a high jump. Tap JUMP again in mid-air to Fly, then steer freely with the stick (tap JUMP again to drop)! Tap ATK while flying for hover shots.',
        kb: 'Tap Space for a short hop, or hold for a high jump. Tap Space again in mid-air to Fly, then steer with ↑↓←→ / WASD (tap Space again to drop)! Tap J while flying for hover shots.',
        target: 'jump',
      },
      {
        title: 'ATTACK & POWERS',
        touch: 'Tap ATK to slash, or slide left/right + ATK to chain dashes. Hold ↑ on the stick + ATK for an uppercut! After awakening, hold and release ATK for a special!',
        kb: 'Tap J to slash, or hold left/right + J to chain dashes. Hold ↑ (or W) + J for an uppercut! After awakening, hold and release J for a special!',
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
        touch: 'スティックを左右に倒して走ります。木や雲の台は下からジャンプで乗れて、真下に少し倒すと下に降りられます！',
        kb: '← →（または A / D）で走ります。木や雲の台は下からジャンプで乗れて、↓（または S）で下に降りられます！',
        target: 'move',
      },
      {
        title: 'ジャンプ・飛行',
        touch: 'JUMP短押しで小ジャンプ、長押しで大ジャンプ！ 空中でJUMPを1回押すと飛行ON（長押し不要）、スティックで上下左右に自由に飛べます。飛行中にATKでホバー光弾！',
        kb: 'Space短押しで小ジャンプ、長押しで大ジャンプ！ 空中でSpaceを1回押すと飛行ON（長押し不要）、↑↓←→ / WASDで自由に飛べます。飛行中にJでホバー光弾！',
        target: 'jump',
      },
      {
        title: 'こうげき・必殺技',
        touch: 'ATKで攻撃！ 左右＋ATK連打で連続ダッシュ。スティック上（↑）＋ATKで昇竜アッパー！ 覚醒後はATK長押しして離すと必殺技。',
        kb: 'Jで攻撃！ 左右＋J連打で連続ダッシュ。↑（またはW）＋Jで昇竜アッパー！ 覚醒後はJ長押しして離すと必殺技。',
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
        touch: 'Desliza el stick para correr. Salta desde abajo a las plataformas de madera y nubes, o mantén abajo recto para bajar.',
        kb: 'Usa ← → (o A / D) para correr. Salta desde abajo a plataformas de madera y nubes, o mantén ↓ (o S) para bajar.',
        target: 'move',
      },
      {
        title: 'SALTAR Y VOLAR',
        touch: 'Toca JUMP para saltar. ¡Toca JUMP de nuevo en el aire para volar y muévete libremente con el stick (toca JUMP otra vez para soltar)! En vuelo, pulsa ATK para disparar.',
        kb: 'Pulsa Space para saltar. ¡Pulsa Space de nuevo en el aire para volar y muévete con ↑↓←→ / WASD (pulsa Space otra vez para bajar)! En vuelo, pulsa J para disparar.',
        target: 'jump',
      },
      {
        title: 'ATACAR',
        touch: 'Pulsa ATK para atacar, o mantén izquierda/derecha + ATK para encadenar embestidas. ¡Mantén ↑ en el stick + ATK para el gancho ascendente! Tras despertar, carga ATK y suelta para el especial.',
        kb: 'Pulsa J para atacar, o mantén izquierda/derecha + J para encadenar embestidas. ¡Mantén ↑ (o W) + J para el gancho ascendente! Tras despertar, carga J y suelta para el especial.',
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
        touch: '滑动摇杆左右奔跑。木台和云台可以从下方跳上去，正向下推摇杆即可落回下层！',
        kb: '用 ← →（或 A / D）奔跑。木台和云台可以从下方跳上去，按住 ↓（或 S）即可落回下层！',
        target: 'move',
      },
      {
        title: '跳跃与飞行',
        touch: '轻点 JUMP 小跳，长按大跳！在空中再点一次 JUMP 开启飞行（无需长按），用摇杆自由上下左右移动；再点 JUMP 解除飞行。飞行时按 ATK 发射悬停光弹！',
        kb: '轻按 Space 小跳，长按大跳！在空中再按一次 Space 开启飞行（无需长按），用 ↑↓←→ / WASD 自由移动；再按 Space 解除飞行。飞行时按 J 发射悬停光弹！',
        target: 'jump',
      },
      {
        title: '攻击与必杀技',
        touch: '轻按 ATK 攻击，推左右连点 ATK 连续冲刺斩。摇杆向上（↑）＋ATK 使出升龙上挑！觉醒后长按 ATK 蓄满松开发动必杀技。',
        kb: '轻按 J 攻击，按左右连点 J 连续冲刺斩。按住 ↑（或 W）＋J 使出升龙上挑！觉醒后长按 J 蓄满松开发动必杀技。',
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
        touch: '스틱을 좌우로 밀어 달리세요. 나무와 구름 발판은 아래에서 점프로 올라가고, 정아래로 내리면 내려올 수 있어요!',
        kb: '← → (또는 A / D)로 달리세요. 나무와 구름 발판은 아래에서 점프로 올라가고, ↓ (또는 S)로 내려올 수 있어요!',
        target: 'move',
      },
      {
        title: '점프와 비행',
        touch: 'JUMP로 점프! 공중에서 JUMP를 한 번 더 누르면 비행 ON(길게 누를 필요 없음), 스틱으로 상하좌우 자유롭게 이동해요. 비행 중 ATK로 호버 광탄 발사!',
        kb: 'Space로 점프! 공중에서 Space를 한 번 더 누르면 비행 ON(길게 누를 필요 없음), ↑↓←→ / WASD로 자유롭게 이동해요. 비행 중 J로 호버 광탄 발사!',
        target: 'jump',
      },
      {
        title: '공격과 필살기',
        touch: 'ATK로 공격! 좌우＋ATK 연타로 연속 돌진해요. 스틱 위(↑)＋ATK로 올려치기! 각성 후 ATK를 길게 눌러 충전하고 떼면 필살기!',
        kb: 'J로 공격! 좌우＋J 연타로 연속 돌진해요. ↑(또는 W)＋J로 올려치기! 각성 후 J를 길게 눌러 충전하고 떼면 필살기!',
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
