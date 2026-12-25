import catalog from '../../../asset/charactor/motions.json';
import {GAME_CONFIG} from './config.js';

export type FighterMotion = 'battle-ready' | 'attack' | 'special' | 'guard' | 'dodge';
export type FighterCharacter = 'amaterasu' | 'zora';
type Frame = {x:number;y:number;w:number;h:number;originX:number;originY:number};
type Clip = {image:string;frames:Frame[]};
type Catalog = {characters:Record<string,Record<string,Clip>>};

const motionCatalog = catalog as Catalog;
const imageUrls: Record<string,string> = {
  'amaterasu/battle-ready': new URL('../../../asset/charactor/amaterasu/motions/battle-ready.webp', import.meta.url).href,
  'amaterasu/uppercut': new URL('../../../asset/charactor/amaterasu/motions/uppercut.webp', import.meta.url).href,
  'amaterasu/guard': new URL('../../../asset/charactor/amaterasu/motions/guard.webp', import.meta.url).href,
  'amaterasu/god-speed': new URL('../../../asset/charactor/amaterasu/motions/god-speed.webp', import.meta.url).href,
  'amaterasu/beam-cast': new URL('../../../asset/charactor/amaterasu/motions/beam-cast.webp', import.meta.url).href,
  'amaterasu/beam-effect': new URL('../../../asset/charactor/amaterasu/motions/beam-effect.webp', import.meta.url).href,
  'zora/battle-ready': new URL('../../../asset/charactor/zora/motions/battle-ready.webp', import.meta.url).href,
  'zora/paper-fan-slap-large': new URL('../../../asset/charactor/zora/motions/paper-fan-slap-large.webp', import.meta.url).href,
  'zora/paper-fan-dash': new URL('../../../asset/charactor/zora/motions/paper-fan-dash.webp', import.meta.url).href,
  'zora/fighting-pose': new URL('../../../asset/charactor/zora/motions/fighting-pose.webp', import.meta.url).href,
  'zora/water-shot-large': new URL('../../../asset/charactor/zora/motions/water-shot-large.webp', import.meta.url).href,
  'zora/water-gun-sniper': new URL('../../../asset/charactor/zora/motions/water-gun-sniper.webp', import.meta.url).href,
};
const imageCache = new Map<string, Promise<HTMLImageElement>>();
const drawnFrames = new WeakMap<HTMLCanvasElement, number>();

function motionId(character:FighterCharacter,motion:FighterMotion) {
  if (motion === 'battle-ready') return 'battle-ready';
  if (motion === 'attack') return character === 'amaterasu' ? 'uppercut' : 'paper-fan-slap-large';
  if (motion === 'special') return character === 'amaterasu' ? 'beam-cast' : 'water-gun-sniper';
  if (motion === 'dodge') return character === 'amaterasu' ? 'god-speed' : 'paper-fan-dash';
  return character === 'amaterasu' ? 'guard' : 'fighting-pose';
}

function imageFor(character:FighterCharacter,id:string) {
  const key = `${character}/${id}`;
  let image = imageCache.get(key);
  if (!image) {
    image = new Promise<HTMLImageElement>((resolve,reject) => {
      const next = new Image();
      next.onload = () => resolve(next);
      next.onerror = () => reject(new Error(`Could not load battle motion ${key}`));
      next.src = imageUrls[key]!;
    });
    imageCache.set(key,image);
  }
  return image;
}

// Measure the neutral pose once per strip, excluding weapons and effects.
// A fixed foot anchor preserves crouching and airborne movement.
const registration:Record<string,[number,number,number]> = {
  'amaterasu/battle-ready':[100,249,238], 'zora/battle-ready':[125,244,229],
  // Keep Amaterasu's face/body scale near her idle and Zora's attack scale;
  // the uppercut sheet also carries a tall flare on its impact frames.
  uppercut:[118,253,218], guard:[115,250,222], 'god-speed':[115,233,195],
  'beam-cast':[115,236,221], 'paper-fan-slap-large':[130,247,231],
  'fighting-pose':[117,255,254], 'paper-fan-dash':[85,238,213],
  'water-gun-sniper':[48,221,186],
};
export const impactMs = 480;
const duration = GAME_CONFIG.animationMs.battle;

export function prepareDuel() {
  for (const key of Object.keys(imageUrls)) {
    const [actor,id] = key.split('/');
    void imageFor(actor as FighterCharacter,id!).catch(() => imageCache.delete(key));
  }
}

function ease(t:number) {
  const x = Math.max(0,Math.min(1,t));
  return x*x*(3-2*x);
}

export async function drawFighterMotion(canvas:HTMLCanvasElement,character:FighterCharacter,motion:FighterMotion,elapsedMs:number) {
  const idle = motion === 'battle-ready' || elapsedMs >= duration;
  const id = motionId(character,idle ? 'battle-ready' : motion);
  const clip = motionCatalog.characters[character]?.[id];
  const source = imageUrls[`${character}/${id}`];
  if (!clip || !source) return;
  const image = await imageFor(character,id);
  if (!canvas.isConnected) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const stage = canvas.classList.contains('sprite');
  const facing = character === 'zora' ? -1 : 1;
  const approach = ease(elapsedMs/(impactMs-55))*ease((duration-elapsedMs)/(duration-impactMs-95));
  if (stage && motion !== 'battle-ready') {
    const fighter = canvas.parentElement!;
    const gap = Math.abs(fighter.parentElement!.clientWidth - 2*fighter.offsetLeft - fighter.offsetWidth);
    const reach = character === 'amaterasu' ? 174 : 126;
    const travel = motion === 'attack' ? Math.max(0,gap-reach*canvas.offsetWidth/256)
      : motion === 'dodge' ? -canvas.offsetWidth*.17 : 0;
    const lead = motion === 'attack' ? 12*(1-ease(elapsedMs/360)) : 0;
    canvas.style.translate = (facing*(travel*approach+lead))+'px 0';
  }
  const count = clip.frames.length;
  const contact = motion === 'attack' ? (character === 'amaterasu' ? 7 : 9) : Math.floor(count/2);
  const frameIndex = idle ? Math.floor(performance.now()/150)%count
    : elapsedMs < impactMs ? Math.floor(elapsedMs*contact/impactMs)
    : Math.min(count-1,contact+Math.floor((elapsedMs-impactMs)*(count-contact)/(duration-impactMs)));
  const brace = !idle && motion === 'guard' && count === 1;
  if (!brace && drawnFrames.get(canvas) === frameIndex && canvas.dataset.clip === id) return;
  canvas.dataset.clip = id;
  const frame = clip.frames[frameIndex]!;
  const [center,foot,height] = registration[id === 'battle-ready' ? character+'/'+id : id]!;
  const scale = 222/height;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2,stage ? canvas.height/2+116 : 244);
  // The actors face each other: Amaterasu faces right and Zora faces left.
  ctx.scale(facing*scale,scale);
  if (brace) ctx.rotate(.09*approach);
  ctx.drawImage(image,frame.x,frame.y,frame.w,frame.h,-center,-foot,frame.w,frame.h);
  // The flare touches the top edge of the two impact cels. Feather the
  // strip boundary without fading the fist or the fighter's face.
  if (id === 'uppercut' && (frameIndex === 7 || frameIndex === 8)) {
    const fade = ctx.createLinearGradient(0,-foot,0,24-foot);
    fade.addColorStop(0,'transparent');
    fade.addColorStop(1,'white');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = fade;
    ctx.fillRect(-center,-foot,frame.w,frame.h);
  }
  ctx.restore();
  drawnFrames.set(canvas, frameIndex);
}

export async function drawBeamEffect(canvas:HTMLCanvasElement,elapsedMs:number) {
  const water = canvas.dataset.source === 'cpu';
  const actor = water ? 'zora' : 'amaterasu';
  const id = water ? 'water-shot-large' : 'beam-effect';
  const clip = motionCatalog.characters[actor]?.[id];
  if (!clip) return;
  const image = await imageFor(actor,id);
  if (!canvas.isConnected) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const arena = canvas.parentElement!;
  if (canvas.width !== arena.clientWidth || canvas.height !== arena.clientHeight) {
    canvas.width = arena.clientWidth;
    canvas.height = arena.clientHeight;
  }
  ctx.clearRect(0,0,canvas.width,canvas.height);
  if (elapsedMs < 240 || elapsedMs >= 820) return;
  const caster = arena.querySelector<HTMLCanvasElement>('.'+canvas.dataset.source+' .sprite')!;
  const unit = caster.offsetWidth/256;
  const center = caster.parentElement!.offsetLeft+caster.offsetLeft+caster.offsetWidth/2;
  const muzzle = center+(water ? -92 : 80)*unit;
  const target = canvas.width - center;
  const length = Math.abs(target - muzzle);
  const y = caster.parentElement!.offsetTop+caster.offsetTop+caster.offsetHeight/2-12*unit;
  const frame = clip.frames[Math.min(clip.frames.length-1,Math.floor((elapsedMs-240)/45))]!;
  const progress = ease((elapsedMs-240)/(impactMs-240));
  const width = water ? length*progress : 20*unit + Math.max(8*unit,length*progress);
  const height = water ? Math.min(width/3,arena.clientHeight*.42) : unit*102;
  if(width<=0||height<=0)return;
  const x = water ? muzzle-width : muzzle-20*unit;
  ctx.globalAlpha = ease((820-elapsedMs)/220);
  ctx.drawImage(image,frame.x,frame.y,frame.w,frame.h,x,y-height/2,width,height);
}
