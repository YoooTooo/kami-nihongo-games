/**
 * Procedural 16-bit pixel-art shrine card (木札・お守り風ドットカード) sprite generator
 * for KANA DROP falling tiles.
 *
 * Each sprite is drawn onto a 1:1 art-pixel offscreen canvas and blitted at an
 * exact integer pixel scale (`CARD_PIXEL_SCALE = 3`) with `imageSmoothingEnabled = false`
 * so every stepped corner, gold stud, hanging eyelet, and 3D wooden edge stays razor sharp.
 */

export const CARD_PIXEL_SCALE = 3;

export interface PixelCardPalette {
  readonly outline: string;
  readonly shadow: string;
  readonly frameLight: string;
  readonly frameMid: string;
  readonly frameDark: string;
  readonly goldLight: string;
  readonly goldMid: string;
  readonly goldDark: string;
  readonly paperTop: string;
  readonly paperBase: string;
  readonly paperGrain: string;
  readonly paperShadowTop: string;
  readonly paperShade: string;
  readonly inkShadow: string;
  readonly cornerAccent: string;
}

export const PIXEL_CARD_PALETTES: readonly PixelCardPalette[] = [
  // 0: 朱 (Vermilion shrine lacquer)
  {
    outline: '#1a1126',
    shadow: 'rgba(12, 8, 24, 0.50)',
    frameLight: '#ff907a',
    frameMid: '#e04b40',
    frameDark: '#942532',
    goldLight: '#fff5b3',
    goldMid: '#f0b83a',
    goldDark: '#a66a1e',
    paperTop: '#fffef5',
    paperBase: '#fff6db',
    paperGrain: '#f2e3b6',
    paperShadowTop: '#eddcac',
    paperShade: '#e0ca93',
    inkShadow: '#e6d7ad',
    cornerAccent: '#e6786a',
  },
  // 1: 藍 (Indigo / sky shrine lacquer)
  {
    outline: '#1a1126',
    shadow: 'rgba(12, 8, 24, 0.50)',
    frameLight: '#84dcf8',
    frameMid: '#2f8ec4',
    frameDark: '#1b507d',
    goldLight: '#fff5b3',
    goldMid: '#f0b83a',
    goldDark: '#a66a1e',
    paperTop: '#fffef5',
    paperBase: '#fff6db',
    paperGrain: '#f2e3b6',
    paperShadowTop: '#eddcac',
    paperShade: '#e0ca93',
    inkShadow: '#e6d7ad',
    cornerAccent: '#63b5dc',
  },
  // 2: 山吹 (Amber / gold shrine lacquer)
  {
    outline: '#1a1126',
    shadow: 'rgba(12, 8, 24, 0.50)',
    frameLight: '#ffea8a',
    frameMid: '#e39a22',
    frameDark: '#995516',
    goldLight: '#fffac9',
    goldMid: '#f5c747',
    goldDark: '#a66a1e',
    paperTop: '#fffef5',
    paperBase: '#fff6db',
    paperGrain: '#f2e3b6',
    paperShadowTop: '#eddcac',
    paperShade: '#e0ca93',
    inkShadow: '#e6d7ad',
    cornerAccent: '#e6ad49',
  },
  // 3: 翡翠 (Jade / matcha shrine lacquer)
  {
    outline: '#1a1126',
    shadow: 'rgba(12, 8, 24, 0.50)',
    frameLight: '#8fe9a0',
    frameMid: '#3ca360',
    frameDark: '#1f6142',
    goldLight: '#fff5b3',
    goldMid: '#f0b83a',
    goldDark: '#a66a1e',
    paperTop: '#fffef5',
    paperBase: '#fff6db',
    paperGrain: '#f2e3b6',
    paperShadowTop: '#eddcac',
    paperShade: '#e0ca93',
    inkShadow: '#e6d7ad',
    cornerAccent: '#68c284',
  },
] as const;

export interface PixelCardSprite {
  readonly canvas: HTMLCanvasElement;
  /** Art-pixel width of card body (excluding 1px right shadow). */
  readonly bodyArtW: number;
  /** Art-pixel height including top hanging eyelet (excluding 1px bottom shadow). */
  readonly bodyArtH: number;
  /** Total logical width when drawn at CARD_PIXEL_SCALE. */
  readonly drawW: number;
  /** Total logical height when drawn at CARD_PIXEL_SCALE. */
  readonly drawH: number;
  /** Logical X offset from top-left of sprite to card center. */
  readonly anchorX: number;
  /** Logical Y offset from top-left of sprite to card/paper center. */
  readonly anchorY: number;
  /** Maximum safe logical text width inside the inner washi paper. */
  readonly maxTextWidth: number;
  /** Palette used for this sprite. */
  readonly palette: PixelCardPalette;
}

const spriteCache = new Map<string, PixelCardSprite>();

function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  w = 1,
  h = 1,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function buildPixelCardSprite(
  wide: boolean,
  variant: number,
  swayDir: -1 | 0 | 1,
): PixelCardSprite {
  const palette = PIXEL_CARD_PALETTES[variant % PIXEL_CARD_PALETTES.length]!;
  // Odd widths so the top shrine eyelet & clasp sit dead center
  const W = wide ? 33 : 23;
  // Rows 0..1 = hanging brass eyelet, rows 2..23 = 22 art px (66 logical px) card body
  const H = 24;
  const cx = Math.floor(W / 2);

  const canvas = document.createElement('canvas');
  canvas.width = W + 1; // +1 art px right drop shadow
  canvas.height = H + 1; // +1 art px bottom drop shadow
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // 1. Stepped pixel drop shadow (+1 right, +1 down matching the chamfered card silhouette)
  px(ctx, 3, 24, palette.shadow, W - 4, 1);
  px(ctx, 2, 23, palette.shadow, W - 2, 1);
  px(ctx, W, 5, palette.shadow, 1, 18);

  // 2. Top hanging shrine brass ring / eyelet (sways 1 art px with breeze)
  const dx = swayDir;
  px(ctx, cx - 1 + dx, 0, palette.outline, 3, 1);
  px(ctx, cx - 2 + dx, 1, palette.outline, 1, 1);
  px(ctx, cx + 2 + dx, 1, palette.outline, 1, 1);
  px(ctx, cx - 1 + dx, 1, palette.goldLight, 1, 1);
  px(ctx, cx + dx, 1, palette.outline, 1, 1);
  px(ctx, cx + 1 + dx, 1, palette.goldMid, 1, 1);

  // 3. Outer dark ink silhouette with 1-art-px chamfered pixel corners
  px(ctx, 2, 2, palette.outline, W - 4, 1);
  px(ctx, 1, 3, palette.outline, 1, 1);
  px(ctx, W - 2, 3, palette.outline, 1, 1);
  px(ctx, 0, 4, palette.outline, 1, 18);
  px(ctx, W - 1, 4, palette.outline, 1, 18);
  px(ctx, 1, 22, palette.outline, 1, 1);
  px(ctx, W - 2, 22, palette.outline, 1, 1);
  px(ctx, 2, 23, palette.outline, W - 4, 1);

  // 4. Colored lacquer frame with 16-bit top-left highlight & bottom-right shading
  // Top sunlit bevel row (y = 3)
  px(ctx, 2, 3, palette.frameLight, W - 4, 1);
  // Corner gold studs on top chamfer
  px(ctx, 2, 3, palette.goldLight, 1, 1);
  px(ctx, W - 3, 3, palette.goldMid, 1, 1);
  // Center gold shrine clasp
  px(ctx, cx - 1, 3, palette.goldLight, 1, 1);
  px(ctx, cx, 3, palette.goldMid, 1, 1);
  px(ctx, cx + 1, 3, palette.goldDark, 1, 1);

  // Top lacquer body row (y = 4)
  px(ctx, 1, 4, palette.frameMid, W - 2, 1);
  px(ctx, 1, 4, palette.frameLight, 1, 1);
  px(ctx, 3, 4, palette.frameLight, 2, 1); // crisp specular gleam
  px(ctx, cx, 4, palette.goldMid, 1, 1); // clasp knot
  px(ctx, W - 2, 4, palette.frameDark, 1, 1);

  // Left lacquer border (x = 1, y = 5..20)
  px(ctx, 1, 5, palette.frameLight, 1, 4);
  px(ctx, 1, 9, palette.frameMid, 1, 12);
  // Right lacquer border (x = W - 2, y = 5..20)
  px(ctx, W - 2, 5, palette.frameMid, 1, 4);
  px(ctx, W - 2, 9, palette.frameDark, 1, 12);

  // Side pixel-stitch highlight at vertical midpoint
  px(ctx, 1, 12, palette.frameLight, 1, 2);
  px(ctx, W - 2, 12, palette.frameMid, 1, 2);

  // Bottom lacquer border (y = 21)
  px(ctx, 1, 21, palette.frameMid, W - 2, 1);
  px(ctx, 2, 21, palette.goldMid, 1, 1);
  px(ctx, W - 3, 21, palette.goldDark, 1, 1);
  px(ctx, W - 2, 21, palette.frameDark, 1, 1);

  // 3D wooden plaque bottom edge thickness (y = 22)
  px(ctx, 2, 22, palette.frameDark, W - 4, 1);
  px(ctx, 4, 22, palette.frameMid, 3, 1); // subtle reflected rim light

  // 5. Recessed washi / wooden card face (x = 2..W-3, y = 5..20 -> 16 art px = 48 logical px tall)
  const innerW = W - 4;
  px(ctx, 2, 5, palette.paperBase, innerW, 16);

  // Recessed top shadow under top lacquer border
  px(ctx, 3, 5, palette.paperShadowTop, innerW - 2, 1);
  // Bright washi top & left inner highlights
  px(ctx, 3, 6, palette.paperTop, innerW - 2, 1);
  px(ctx, 2, 6, palette.paperTop, 1, 14);
  // Shaded right & bottom inner paper bevel
  px(ctx, W - 3, 6, palette.paperShade, 1, 14);
  px(ctx, 3, 20, palette.paperShade, innerW - 2, 1);

  // 4 inner notched pixel corners (classic 16-bit Japanese plaque framing)
  px(ctx, 2, 5, palette.frameDark, 1, 1);
  px(ctx, W - 3, 5, palette.frameDark, 1, 1);
  px(ctx, 2, 20, palette.frameDark, 1, 1);
  px(ctx, W - 3, 20, palette.frameDark, 1, 1);

  // Tiny 1-art-px traditional corner ornaments tucked inside the notches
  px(ctx, 3, 6, palette.cornerAccent, 1, 1);
  px(ctx, W - 4, 6, palette.cornerAccent, 1, 1);
  px(ctx, 3, 19, palette.cornerAccent, 1, 1);
  px(ctx, W - 4, 19, palette.cornerAccent, 1, 1);

  // Subtle handmade washi / wood-grain pixel flecks near the outer edges only
  // (center stays completely clean for maximum kana/kanji legibility)
  const flecks: ReadonlyArray<readonly [number, number]> = wide
    ? [
        [4, 8],
        [5, 18],
        [W - 5, 9],
        [W - 6, 17],
        [10, 7],
        [W - 11, 18],
      ]
    : [
        [4, 8],
        [5, 18],
        [W - 5, 10],
        [W - 5, 17],
      ];
  for (const [fx, fy] of flecks) {
    px(ctx, fx, fy, palette.paperGrain, 1, 1);
  }

  return {
    canvas,
    bodyArtW: W,
    bodyArtH: H,
    drawW: canvas.width * CARD_PIXEL_SCALE,
    drawH: canvas.height * CARD_PIXEL_SCALE,
    anchorX: (W / 2) * CARD_PIXEL_SCALE,
    anchorY: 13 * CARD_PIXEL_SCALE, // exact center of both card body (2..23) and paper (5..20)
    maxTextWidth: (innerW - 2) * CARD_PIXEL_SCALE,
    palette,
  };
}

export function getPixelCardSprite(
  wide: boolean,
  variant: number,
  swayDir: -1 | 0 | 1,
): PixelCardSprite {
  const normalizedVariant =
    ((variant % PIXEL_CARD_PALETTES.length) + PIXEL_CARD_PALETTES.length) %
    PIXEL_CARD_PALETTES.length;
  const key = `${wide ? 'w' : 'k'}:${normalizedVariant}:${swayDir}`;
  let cached = spriteCache.get(key);
  if (!cached) {
    cached = buildPixelCardSprite(wide, normalizedVariant, swayDir);
    spriteCache.set(key, cached);
  }
  return cached;
}
