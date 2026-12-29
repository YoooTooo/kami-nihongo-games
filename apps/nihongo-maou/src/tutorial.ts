// Amaterasu Runner-style 5-language guided battle tutorial for Nihongo Maou.
// Shares the repo-wide 'amaterasu-language-v2' language preference and persists completion.

export type TutorialLang = 'en' | 'ja' | 'es' | 'zh' | 'ko';
export type TutorialTargetKey = 'party' | 'ep' | 'command' | 'stage';

export interface TutorialStepCopy {
  readonly badge: string;
  readonly title: string;
  readonly body: string;
  readonly target: TutorialTargetKey;
  /** Where to position the modal during battle so it avoids covering the spotlight target. */
  readonly panelPosition: 'top' | 'bottom';
}

export interface TutorialLanguagePack {
  readonly label: string;
  readonly back: string;
  readonly next: string;
  readonly done: string;
  readonly skip: string;
  readonly steps: readonly TutorialStepCopy[];
}

const LANG_KEY = 'amaterasu-language-v2';
const GUIDED_SEEN_KEY = 'kami-nihongo-maou:guided-tutorial-v1';
export const SUPPORTED_TUTORIAL_LANGS: readonly TutorialLang[] = ['en', 'ja', 'es', 'zh', 'ko'];

export const TUTORIAL_LANG_LABELS: Record<TutorialLang, string> = {
  en: 'EN',
  ja: '日本語',
  es: 'ES',
  zh: '中文',
  ko: '한국어',
};

export const TUTORIAL_COPY: Record<TutorialLang, TutorialLanguagePack> = {
  ja: {
    label: '日本語',
    back: 'もどる',
    next: 'つぎへ',
    done: '戦闘スタート！',
    skip: 'スキップ',
    steps: [
      {
        badge: 'STEP 1 · 行動ゲージ（Act）',
        title: '行動ゲージがたまったら行動！',
        body: '戦闘が始まると、下のパーティ4人の「行動」ゲージが自動でたまります。満タンになった味方からコマンドを選べます！',
        target: 'party',
        panelPosition: 'top',
      },
      {
        badge: 'STEP 2 · 読解 & 技ポイント',
        title: '読解に答えて技ポイントをためよう',
        body: '「📜」マークの敵が攻撃する直前に読解問題が出題されます。正解で⚡技ポイントが +15〜20（不正解でも +5）獲得！制限時間はなく、早く答えるほど高ボーナスです。',
        target: 'ep',
        panelPosition: 'top',
      },
      {
        badge: 'STEP 3 · コマンド2択',
        title: '通常攻撃 と 特殊技 を使い分け',
        body: '行動は「通常攻撃（消費 0）」か「特殊技」の2択！共有の技ポイントで強力な攻撃・回復・変身・影分身を発動できます。ジェリンネの「ダークドレイン（消費 0）」で技ポイント補給も可能です。',
        target: 'command',
        panelPosition: 'top',
      },
      {
        badge: 'STEP 4 · 3Wave討伐 & 復習',
        title: '敵タップで攻撃・全3Wave突破へ！',
        body: '行動時に敵を直接タップしても攻撃できます。全3Wave（最後は日本語魔王・六臂言魔）を撃破しよう！戦闘後は間違えた問題の復習・解き直しもできます。',
        target: 'stage',
        panelPosition: 'bottom',
      },
    ],
  },
  en: {
    label: 'EN',
    back: 'BACK',
    next: 'NEXT',
    done: 'START BATTLE!',
    skip: 'SKIP',
    steps: [
      {
        badge: 'STEP 1 · ACTION GAUGE (ACT)',
        title: 'ACT WHEN YOUR GAUGE FILLS',
        body: "Once battle begins, each ally's Action (Act) gauge fills automatically. When a gauge reaches full, that ally can act!",
        target: 'party',
        panelPosition: 'top',
      },
      {
        badge: 'STEP 2 · READING & SKILL POINTS',
        title: 'SOLVE READING TO EARN SKILL POINTS',
        body: 'Right before a "📜" marked enemy attacks, a Japanese reading question appears. Correct answers earn +15–20 Skill Points (+5 even if wrong). No time limit — faster answers earn more!',
        target: 'ep',
        panelPosition: 'top',
      },
      {
        badge: 'STEP 3 · TWO COMMANDS',
        title: 'NORMAL ATTACK OR SPECIAL SKILL',
        body: "Choose Normal Attack (0 cost) or a Special Skill! Spend shared Skill Points on heavy attacks, healing, transformations, or clones. Jelrinne's Dark Drain (0 cost) also restores Skill Points!",
        target: 'command',
        panelPosition: 'top',
      },
      {
        badge: 'STEP 4 · 3 WAVES & REVIEW',
        title: 'TAP ENEMIES & CLEAR ALL 3 WAVES',
        body: 'You can also tap enemies directly to attack. Defeat all 3 waves — ending with the Japanese Demon Lord — then review or retry any missed questions afterward!',
        target: 'stage',
        panelPosition: 'bottom',
      },
    ],
  },
  es: {
    label: 'ES',
    back: 'ATRÁS',
    next: 'SIGUIENTE',
    done: '¡A LUCHAR!',
    skip: 'OMITIR',
    steps: [
      {
        badge: 'PASO 1 · BARRA DE ACCIÓN (ACT)',
        title: 'ACTÚA AL LLENARSE LA BARRA',
        body: 'Al iniciar el combate, las barras de Acción (Act) del equipo se llenan solas. ¡Cuando un aliado llega al máximo, puede actuar!',
        target: 'party',
        panelPosition: 'top',
      },
      {
        badge: 'PASO 2 · LECTURA Y PUNTOS DE HABILIDAD',
        title: 'LEE PARA GANAR PUNTOS DE HABILIDAD',
        body: 'Justo antes de que ataque un enemigo con "📜", sale una lectura en japonés. Acertar da +15–20 puntos (+5 si fallas). Sin límite de tiempo: cuanto más rápido, más puntos.',
        target: 'ep',
        panelPosition: 'top',
      },
      {
        badge: 'PASO 3 · 2 COMANDOS',
        title: 'ATAQUE NORMAL O HABILIDAD',
        body: 'Elige entre Ataque Normal (coste 0) o Habilidad Especial para atacar fuerte, curar o transformarte. ¡Dark Drain de Jelrinne (coste 0) también recupera puntos!',
        target: 'command',
        panelPosition: 'top',
      },
      {
        badge: 'PASO 4 · 3 OLEADAS Y REPASO',
        title: '¡SUPERA LAS 3 OLEADAS!',
        body: 'También puedes tocar al enemigo directamente para atacar. Vence las 3 oleadas hasta el Rey Demonio y repasa o repite al final las preguntas falladas.',
        target: 'stage',
        panelPosition: 'bottom',
      },
    ],
  },
  zh: {
    label: '中文',
    back: '返回',
    next: '下一步',
    done: '开始战斗！',
    skip: '跳过',
    steps: [
      {
        badge: '第 1 步 · 行动条（Act）',
        title: '行动条满即可出手',
        body: '战斗开始后，下方 4 名伙伴的「行动（Act）」条会自动积蓄。蓄满的伙伴就能立刻选择指令行动！',
        target: 'party',
        panelPosition: 'top',
      },
      {
        badge: '第 2 步 · 阅读与技能点数',
        title: '答题积蓄技能点数',
        body: '带有「📜」标记的敌人攻击前会弹出日语阅读题！答对可获得 +15〜20 技能点数（答错也有 +5）。没有时间限制，答得越快奖励越高。',
        target: 'ep',
        panelPosition: 'top',
      },
      {
        badge: '第 3 步 · 两种指令',
        title: '普通攻击 与 特殊技',
        body: '行动时只需在「普通攻击（消耗 0）」和「特殊技」中二选一！消耗共享技能点数施放强力攻击、治疗、变身或影分身；杰琳涅的「暗黑汲取（消耗 0）」还能补充技能点数。',
        target: 'command',
        panelPosition: 'top',
      },
      {
        badge: '第 4 步 · 突破 3 波与复习',
        title: '点击敌人攻击，挑战 3 波强敌！',
        body: '行动时也可以直接点击敌人发动攻击。突破全部 3 波（最终 BOSS 为日语魔王·六臂言魔），战后还能复习并重做错题！',
        target: 'stage',
        panelPosition: 'bottom',
      },
    ],
  },
  ko: {
    label: '한국어',
    back: '이전',
    next: '다음',
    done: '전투 시작!',
    skip: '건너뛰기',
    steps: [
      {
        badge: '1단계 · 행동 게이지(Act)',
        title: '게이지가 차면 행동!',
        body: '전투가 시작되면 아래 파티 4명의「행동(Act)」게이지가 자동으로 찹니다. 가득 찬 동료부터 커맨드를 선택할 수 있어요!',
        target: 'party',
        panelPosition: 'top',
      },
      {
        badge: '2단계 · 독해 & 스킬 포인트',
        title: '독해 문제로 스킬 포인트 획득',
        body: '「📜」 표시가 있는 적이 공격하기 직전에 일본어 독해 문제가 나옵니다. 정답 시 ⚡스킬 포인트 +15~20(오답도 +5)! 시간 제한은 없으며 빠를수록 보너스가 커요.',
        target: 'ep',
        panelPosition: 'top',
      },
      {
        badge: '3단계 · 2가지 커맨드',
        title: '일반 공격과 특수기 선택',
        body: '행동 시「일반 공격(소비 0)」과「특수기」중 선택하세요! 공유 스킬 포인트로 강력한 공격·회복·변신·분신을 쓸 수 있고, 젤린네의「다크 드레인(소비 0)」으로 스킬 포인트 보급도 가능합니다.',
        target: 'command',
        panelPosition: 'top',
      },
      {
        badge: '4단계 · 3웨이브 & 복습',
        title: '적을 탭해 공격·3웨이브 돌파!',
        body: '행동할 때 적을 직접 탭해서 공격할 수도 있어요. 총 3웨이브(최종 보스 일본어 마왕)를 돌파하고, 전투 후 틀린 문제를 복습·다시 풀기 해보세요!',
        target: 'stage',
        panelPosition: 'bottom',
      },
    ],
  },
};

export function detectInitialTutorialLang(): TutorialLang {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved && (SUPPORTED_TUTORIAL_LANGS as readonly string[]).includes(saved)) {
      return saved as TutorialLang;
    }
  } catch {
    // Ignore storage read errors.
  }
  if (typeof navigator !== 'undefined' && navigator.language) {
    const code = navigator.language.slice(0, 2).toLowerCase();
    if ((SUPPORTED_TUTORIAL_LANGS as readonly string[]).includes(code)) {
      return code as TutorialLang;
    }
  }
  return 'ja';
}

export function saveTutorialLang(lang: TutorialLang): void {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // Ignore storage write errors.
  }
}

export function hasSeenGuidedTutorial(): boolean {
  try {
    return localStorage.getItem(GUIDED_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markGuidedTutorialSeen(): void {
  try {
    localStorage.setItem(GUIDED_SEEN_KEY, '1');
  } catch {
    // Ignore storage write errors.
  }
}
