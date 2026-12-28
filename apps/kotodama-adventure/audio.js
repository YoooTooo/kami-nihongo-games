const SE_ROOT = '../../asset/audio/SE/'
const FILES = {
  click: ['click.mp3', 0.45],
  jump: ['jump.mp3', 0.42],
  land: ['landing.mp3', 0.25],
  correct: ['correct_answer.mp3', 0.55],
  wrong: ['kurai.mp3', 0.38],
  fall: ['kurai.mp3', 0.32]
}

const cache = new Map()
let muted = false
let audioCtx = null

function getAudio(name){
  let audio = cache.get(name)
  if(!audio){
    const [file, volume] = FILES[name]
    audio = new Audio(SE_ROOT + file)
    audio.volume = volume
    audio.preload = 'auto'
    cache.set(name, audio)
  }
  return audio
}

function playFile(name){
  if(muted || !FILES[name]) return
  try{
    const base = getAudio(name)
    const clip = base.paused ? base : base.cloneNode()
    clip.volume = FILES[name][1]
    clip.currentTime = 0
    clip.play().catch(()=>{})
  }catch{}
}

function tone(notes){
  if(muted) return
  try{
    const Ctx = window.AudioContext || window.webkitAudioContext
    if(!Ctx) return
    if(!audioCtx) audioCtx = new Ctx()
    if(audioCtx.state === 'suspended') audioCtx.resume().catch(()=>{})
    let start = audioCtx.currentTime
    for(const [freq, dur, gainVal = 0.08, type = 'triangle'] of notes){
      const osc = audioCtx.createOscillator()
      const gain = audioCtx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(freq, start)
      gain.gain.setValueAtTime(gainVal, start)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur)
      osc.connect(gain)
      gain.connect(audioCtx.destination)
      osc.start(start)
      osc.stop(start + dur)
      start += dur * 0.78
    }
  }catch{}
}

export const sfx = {
  isMuted: () => muted,
  toggleMute(){
    muted = !muted
    if(muted && 'speechSynthesis' in window) window.speechSynthesis.cancel()
    if(!muted) playFile('click')
    return muted
  },
  click: () => playFile('click'),
  jump: () => playFile('jump'),
  land: () => playFile('land'),
  correct: () => playFile('correct'),
  wrong: () => playFile('wrong'),
  fall: () => playFile('fall'),
  bump: () => tone([[330, 0.07, 0.1, 'square'], [523, 0.09, 0.09, 'triangle']]),
  checkpoint: () => tone([[523, 0.09, 0.08], [659, 0.09, 0.08], [784, 0.18, 0.09]]),
  clear: () => tone([[523, 0.1, 0.09], [659, 0.1, 0.09], [784, 0.1, 0.09], [1046, 0.28, 0.1]]),
  speak(text){
    if(muted || !text || !('speechSynthesis' in window)) return
    try{
      window.speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(text)
      u.lang = 'ja-JP'
      u.rate = 0.92
      window.speechSynthesis.speak(u)
    }catch{}
  }
}
