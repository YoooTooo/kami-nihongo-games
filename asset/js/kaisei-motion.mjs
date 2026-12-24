const catalogUrl = new URL("../charactor/motions.json", import.meta.url);

export async function loadKaiseiMotion(motion, facing, form = "ninja") {
  if (facing !== "left" && facing !== "right") {
    throw new RangeError("Kaisei must face left or right");
  }
  const formId = { normal: "kaisei", ninja: "kaisei-ninja", god: "kaisei-god" }[form];
  if (!formId || typeof formId !== "string") throw new RangeError(`Unknown Kaisei form: ${form}`);

  const response = await fetch(catalogUrl);
  if (!response.ok) throw new Error(`Could not load the motion catalog (${response.status})`);
  const { characters } = await response.json();
  const clips = characters[formId];
  const sequence = [];

  function append(clip, role = "actor", actorFrame) {
    if (!clip) throw new RangeError(`Unknown Kaisei motion for ${form}: ${motion}`);
    for (const frame of clip.frames) {
      const layer = { image: clip.image, frame, role };
      sequence.push(actorFrame ? [actorFrame, layer] : [layer]);
    }
  }

  if (motion === "shadow-return-claw") {
    const returning = clips["shadow-return"];
    append(returning);
    append(characters["kaisei-god"]["shadow-claw"], "claw", sequence.at(-1)[0]);
  } else if (motion === "shadow-clone") {
    append(clips["hand-signs"]);
    const teleport = clips["teleport-return"];
    append(teleport, "clone", {
      image: teleport.image,
      frame: teleport.frames.at(-1),
      role: "actor",
    });
  } else {
    append(Object.hasOwn(clips, motion) ? clips[motion] : undefined);
  }

  const paths = new Set(sequence.flat().map(layer => layer.image));
  const images = new Map(await Promise.all(Array.from(paths, async path => {
    const image = new Image();
    image.src = new URL(path, catalogUrl).href;
    await image.decode();
    return [path, image];
  })));
  const direction = facing === "left" ? -1 : 1;

  return {
    frameCount: sequence.length,
    draw(ctx, { frameIndex, x, y, scale = 1, cloneX = x + direction * 120 * scale, targetX = x + direction * 150 * scale }) {
      const layers = sequence[frameIndex];
      if (!Array.isArray(layers)) throw new RangeError(`Invalid Kaisei frame: ${frameIndex}`);
      for (const { image, frame, role } of layers) {
        const { x: sx, y: sy, w, h, originX, originY } = frame;
        const drawX = role === "clone" ? cloneX : role === "claw" ? targetX : x;
        ctx.save();
        ctx.translate(drawX, y);
        ctx.scale(direction * scale, scale);
        ctx.drawImage(images.get(image), sx, sy, w, h, -originX, -originY, w, h);
        ctx.restore();
      }
    },
  };
}
