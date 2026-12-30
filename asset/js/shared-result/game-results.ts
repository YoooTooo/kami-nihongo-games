import './shared-result.css';
import './share-card-renderer.js';
import './social-share-service.js';
import './shared-result-ui.js';
import './game-results-runtime.js';

type Metric = { label: string; value: string | number };
declare global {
  interface Window {
    KamiGameResults: {
      mount(details: HTMLElement, options: {
        gameName: string;
        gameId?: string;
        gameUrl?: string;
        language: string;
        primaryMetric: Metric;
        secondaryMetrics: Metric[];
        achievementMessage: string;
        brandLogoSrc?: string;
        backgroundAsset?: string;
        characterAsset: Array<{
          src: string;
          frameWidth: number;
          frameHeight: number;
          frameIndex?: number;
          stripWhiteBg: boolean;
        }>;
        retryButton: HTMLElement;
        titleButton: HTMLElement;
        showDetails?: boolean;
        onLanguageChange?: (language: string) => void;
      }): void;
    };
  }
}

const sharedResults = window.KamiGameResults;
const logo = new URL('../../brand/kamixnihongo.png', import.meta.url).href;
window.KamiGameResults = {
  mount(details, options) {
    sharedResults.mount(details, { ...options, brandLogoSrc: logo });
  },
};
