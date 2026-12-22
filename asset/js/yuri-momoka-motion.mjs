const catalogUrl = new URL("../charactor/motions.json", import.meta.url);

async function loadAttack(clip) {
  const image = new Image();
  image.src = new URL(clip.image, catalogUrl).href;
  await image.decode();
  return { image, frames: clip.frames };
}

function drawAttack(ctx, attack, frameIndex, x, y, scale, flip) {
  const frame = attack.frames[frameIndex];
  if (!frame) throw new RangeError(`Invalid bag attack frame: ${frameIndex}`);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flip ? -scale : scale, scale);
  ctx.drawImage(
    attack.image, frame.x, frame.y, frame.w, frame.h,
    -frame.originX, -frame.originY, frame.w, frame.h
  );
  ctx.restore();
}

export async function loadDoubleBagAttack() {
  const response = await fetch(catalogUrl);
  if (!response.ok) {
    throw new Error(`Could not load the motion catalog (${response.status})`);
  }
  const { characters } = await response.json();
  const [yuri, momoka] = await Promise.all([
    loadAttack(characters.yuri["bag-attack"]),
    loadAttack(characters.momoka["bag-attack"]),
  ]);

  return {
    frameCount: yuri.frames.length,
    draw(ctx, { frameIndex, enemyX, groundY, scale = 1, separation = 112 * scale }) {
      drawAttack(ctx, yuri, frameIndex, enemyX - separation, groundY, scale, false);
      drawAttack(ctx, momoka, frameIndex, enemyX + separation, groundY, scale, true);
    },
  };
}
