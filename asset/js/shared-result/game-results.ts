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
        backgroundAsset?: string;
        retryButton: HTMLElement;
        titleButton: HTMLElement;
        showDetails?: boolean;
        onLanguageChange?: (language: string) => void;
      }): void;
    };
  }
}
