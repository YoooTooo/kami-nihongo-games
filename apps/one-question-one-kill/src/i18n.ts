export type AppLanguage = 'en' | 'ja' | 'es' | 'zh' | 'ko' | 'ar';

export const APP_LANGUAGES: Record<AppLanguage, string> = {
  en: 'EN',
  ja: '日本語',
  es: 'ES',
  zh: '中文',
  ko: '한국어',
  ar: 'العربية',
};

export const ALL_APP_LANGUAGES = Object.keys(APP_LANGUAGES) as AppLanguage[];

const STORAGE_KEY = 'amaterasu-language-v2';

function detectInitialLanguage(): AppLanguage {
  try {
    const stored = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (stored && Object.hasOwn(APP_LANGUAGES, stored)) {
      return stored as AppLanguage;
    }
    const nav = typeof navigator !== 'undefined' ? navigator.language.slice(0, 2).toLowerCase() : '';
    if (nav && Object.hasOwn(APP_LANGUAGES, nav)) {
      return nav as AppLanguage;
    }
  } catch {
    // Private browsing or non-DOM test environment
  }
  return 'en';
}

let currentLang: AppLanguage = detectInitialLanguage();

if (typeof document !== 'undefined') {
  document.documentElement.lang = currentLang;
}

export function isRtlLanguage(lang: AppLanguage): boolean {
  return lang === 'ar';
}

export function getAppLanguage(): AppLanguage {
  return currentLang;
}

export function setAppLanguage(lang: AppLanguage): void {
  if (!Object.hasOwn(APP_LANGUAGES, lang)) return;
  currentLang = lang;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, lang);
    }
  } catch {
    // Ignore storage write errors
  }
}

export function t(
  en: string,
  ja: string,
  es: string,
  zh: string,
  ko: string,
  ar: string,
  lang: AppLanguage = currentLang,
): string {
  switch (lang) {
    case 'ja': return ja;
    case 'es': return es;
    case 'zh': return zh;
    case 'ko': return ko;
    case 'ar': return ar;
    default: return en;
  }
}

export function duelLanguagePicker(activeLang: AppLanguage = currentLang): string {
  return `<nav class="study-languages duel-languages" aria-label="Language">${ALL_APP_LANGUAGES.map((code) =>
    `<button type="button" lang="${code}" dir="${isRtlLanguage(code) ? 'rtl' : 'ltr'}" data-locale="${code}" aria-pressed="${code === activeLang}">${APP_LANGUAGES[code]}</button>`,
  ).join('')}</nav>`;
}

export function bindDuelLanguage(onChange: (lang: AppLanguage) => void): void {
  if (typeof document === 'undefined') return;
  document.querySelectorAll<HTMLButtonElement>('[data-locale]').forEach((button) => {
    button.onclick = () => {
      const next = button.dataset.locale as AppLanguage;
      if (!Object.hasOwn(APP_LANGUAGES, next)) return;
      setAppLanguage(next);
      onChange(next);
    };
  });
}

export const duelLabels = {
  correct: (lang?: AppLanguage) => t('Correct', '正解', 'Correcto', '正确', '정답', 'صحيح', lang),
  accuracy: (lang?: AppLanguage) => t('Accuracy', '正答率', 'Precisión', '正确率', '정답률', 'الدقة', lang),
  picked: (lang?: AppLanguage) => t('Your answer', 'あなたの回答', 'Tu respuesta', '你的答案', '내 답', 'إجابتك', lang),
  skipped: (lang?: AppLanguage) => t('Timeout', '時間切れ', 'Sin respuesta', '超时', '시간 초과', 'انتهى الوقت', lang),
  menu: (lang?: AppLanguage) => t('Title', 'タイトルへ', 'Menú', '主菜单', '타이틀', 'القائمة', lang),
  again: (lang?: AppLanguage) => t('Play again', 'もう一度', 'Otra partida', '再玩一次', '다시 하기', 'العب مجددًا', lang),
  runner: (lang?: AppLanguage) => t('Amaterasu Runner', 'アマテラスランナーへ', 'Amaterasu Runner', '天照跑酷', '아마테라스 러너', 'عداء أماتيراسو', lang),
  copy: (lang?: AppLanguage) => t('Copy', 'コピー', 'Copiar', '复制', '복사', 'نسخ', lang),
  wrong: (lang?: AppLanguage) => t('Incorrect', '不正解', 'Incorrecto', '错误', '오답', 'خطأ', lang),
  timeUp: (lang?: AppLanguage) => t('Time up', '時間切れ', 'Tiempo agotado', '时间到', '시간 종료', 'انتهى الوقت', lang),
  confirmExit: (lang?: AppLanguage) => t('Exit?', '終了？', '¿Salir?', '退出？', '종료?', 'خروج؟', lang),
};
