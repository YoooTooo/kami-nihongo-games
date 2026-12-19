const catalogUrl = new URL("../charactor/motions.json", import.meta.url);

function loadImage(path) {
  const image = new Image();
  image.src = new URL(path, catalogUrl).href;
  return image.decode().then(() => image);
}

function drawFrame(ctx, image, frame, x, y, scale, flip = false) {
  const { x: sx, y: sy, w, h, originX, originY } = frame;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flip ? -scale : scale, scale);
  ctx.drawImage(image, sx, sy, w, h, -originX, -originY, w, h);
  ctx.restore();
}

export async function loadRinneMotion(motion, facing, form = "rinne", { loopRepeats = 0 } = {}) {
  if (facing !== "left" && facing !== "right") {
    throw new RangeError("Rinne must face left or right");
  }
  if (form !== "rinne" && form !== "jelrinne") {
    throw new RangeError(`Unknown Rinne form: ${form}`);
  }
  const response = await fetch(catalogUrl);
  if (!response.ok) {
    throw new Error(`Could not load the motion catalog (${response.status})`);
  }
  const { characters } = await response.json();
  const motions = characters[form];
  const bag = characters.rinne.bag;
  const carry = motion === "stand" || motion === "walk";
  const clip = motions[carry ? `${motion}-${facing}` : motion];
  if (!clip || motion === "bag" || (!carry && /^(stand|walk)-/.test(motion))) {
    throw new RangeError(`Unknown Rinne motion: ${motion}`);
  }
  const loop = clip.loop;
  if (!Number.isSafeInteger(loopRepeats) || loopRepeats < 0 || (loopRepeats > 0 && !loop)) {
    throw new RangeError("Invalid motion loop repeat count");
  }
  const loopLength = loop ? loop.endFrame - loop.startFrame + 1 : 0;
  const extraFrames = loopLength * loopRepeats;
  const frameCount = clip.frames.length + extraFrames;
  if (!Number.isSafeInteger(frameCount)) throw new RangeError("Motion is too long");

  const dropBag = !carry && motion !== "bag-hammer" && motion !== "dark-hammer";
  const [actorImage, bagImage] = await Promise.all([
    loadImage(clip.image),
    dropBag ? loadImage(bag.image) : null,
  ]);
  const left = facing === "left";

  return {
    frameCount,
    draw(ctx, { frameIndex, x, y, scale = 1, attackStart }) {
      if (!Number.isInteger(frameIndex) || frameIndex < 0 || frameIndex >= frameCount) {
        throw new RangeError(`Invalid Rinne frame: ${frameIndex}`);
      }
      let sourceIndex = frameIndex;
      if (loop && frameIndex > loop.endFrame) {
        sourceIndex = frameIndex <= loop.endFrame + extraFrames
          ? loop.startFrame + (frameIndex - loop.startFrame) % loopLength
          : frameIndex - extraFrames;
      }
      const frame = clip.frames[sourceIndex];
      if (dropBag && !attackStart) {
        throw new TypeError("A grounded bag needs the attack's starting position");
      }
      const drawBag = () => {
        const bagX = attackStart.x + (left ? 42 : -42) * scale;
        drawFrame(ctx, bagImage, bag.frames[0], bagX, attackStart.y, scale);
      };
      if (dropBag && left) drawBag();
      drawFrame(ctx, actorImage, frame, x, y, scale, left && !carry);
      if (dropBag && !left) drawBag();
    },
  };
}
