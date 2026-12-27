export type GameModeId = 'hiragana' | 'katakana' | 'words' | 'kanji';

export interface DropQuestion {
  readonly id: string;
  readonly prompt: string;
  readonly answer: string;
  readonly confusables: readonly string[];
  readonly reading?: string;
}

export interface ModeDefinition {
  readonly id: GameModeId;
  readonly title: string;
  readonly badge: string;
  readonly samplePrompt: string;
  readonly sampleAnswer: string;
  readonly subtitle: string;
  readonly accentColor: string;
  readonly wideTiles: boolean;
  readonly questions: readonly DropQuestion[];
}
