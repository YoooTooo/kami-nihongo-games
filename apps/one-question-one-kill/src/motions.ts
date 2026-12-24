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

export async function drawFighterMotion(canvas:HTMLCanvasElement,character:FighterCharacter,motion:FighterMotion,elapsedMs:number) {
  const id = motionId(character,motion);
  const clip = motionCatalog.characters[character]?.[id];
  const source = imageUrls[`${character}/${id}`];
  if (!clip || !source) return;
  const image = await imageFor(character,id);
  if (!canvas.isConnected) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const looping = motion === 'battle-ready';
  const frameMs = Math.min(75, (GAME_CONFIG.animationMs.battle - 50) / clip.frames.length);
  const frameIndex = looping
    ? Math.floor(elapsedMs / 150) % clip.frames.length
    : Math.min(clip.frames.length - 1,Math.floor(elapsedMs / frameMs));
  if (drawnFrames.get(canvas) === frameIndex) return;
  const frame = clip.frames[frameIndex]!;
  const scale = Math.min(canvas.width / 256,canvas.height / 256);
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2,canvas.height);
  // The actors face each other: Amaterasu faces right and Zora faces left.
  ctx.scale(character === 'zora' ? -scale : scale,scale);
  ctx.drawImage(image,frame.x,frame.y,frame.w,frame.h,-frame.originX,-frame.originY,frame.w,frame.h);
  ctx.restore();
  drawnFrames.set(canvas, frameIndex);
}

export async function drawBeamEffect(canvas:HTMLCanvasElement,elapsedMs:number) {
  const clip=motionCatalog.characters.amaterasu?.['beam-effect'];
  if(!clip)return;
  const image=await imageFor('amaterasu','beam-effect');
  if(!canvas.isConnected)return;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const frameIndex=Math.min(clip.frames.length-1,Math.floor(elapsedMs/80));
  const frame=clip.frames[frameIndex]!;
  const scale=Math.min(canvas.width/1041,canvas.height/256);
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(image,frame.x,frame.y,frame.w,frame.h,0,0,frame.w*scale,frame.h*scale);
}
