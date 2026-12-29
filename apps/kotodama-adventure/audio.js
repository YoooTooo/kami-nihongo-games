const SE_ROOT = '../../asset/audio/SE/'
const FILES = {
  click: ['click.mp3', 0.42],
  jump: ['jump.mp3', 0.38],
  land: ['landing.mp3', 0.22],
  correct: ['correct_answer.mp3', 0.52],
  wrong: ['kurai.mp3', 0.34],
  hurt: ['kurai.mp3', 0.42],
  fall: ['kurai.mp3', 0.30],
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
  hurt: () => playFile('hurt'),
  fall: () => playFile('fall'),
  bump: () => tone([[330, 0.06, 0.09, 'square'], [523, 0.08, 0.09, 'triangle']]),
  skid: () => tone([[210, 0.035, 0.045, 'sawtooth'], [155, 0.04, 0.035, 'triangle']]),
  landHard: () => tone([[125, 0.06, 0.09, 'triangle'], [85, 0.08, 0.08, 'sine']]),
  hitImpact: () => tone([[190, 0.045, 0.11, 'square'], [110, 0.07, 0.1, 'sawtooth']]),
  attack: () => tone([[480, 0.05, 0.07, 'sawtooth'], [320, 0.06, 0.05, 'triangle']]),
  special: () => tone([[523, 0.07, 0.09, 'triangle'], [784, 0.09, 0.09, 'sine'], [1046, 0.14, 0.08, 'triangle']]),
  stomp: () => tone([[280, 0.05, 0.09, 'square'], [560, 0.09, 0.08, 'triangle']]),
  purify: () => tone([[587, 0.07, 0.08], [880, 0.11, 0.09], [1175, 0.14, 0.08]]),
  breakObj: () => tone([[180, 0.07, 0.12, 'sawtooth'], [120, 0.09, 0.1, 'square']]),
  lock: () => tone([[240, 0.08, 0.08, 'square'], [190, 0.12, 0.08, 'square']]),
  collect: () => tone([[659, 0.08, 0.09], [880, 0.09, 0.09], [1318, 0.18, 0.1]]),
  heal: () => tone([[523, 0.08, 0.08], [659, 0.08, 0.08], [1046, 0.16, 0.09]]),
  awaken: () => tone([[392, 0.09, 0.09], [523, 0.09, 0.09], [659, 0.1, 0.09], [784, 0.12, 0.1], [1046, 0.3, 0.11]]),
  checkpoint: () => tone([[523, 0.08, 0.08], [659, 0.08, 0.08], [784, 0.16, 0.09]]),
  riddle: () => tone([[440, 0.09, 0.08], [554, 0.09, 0.08], [659, 0.09, 0.08], [880, 0.24, 0.1]]),
  clear: () => tone([[523, 0.1, 0.09], [659, 0.1, 0.09], [784, 0.1, 0.09], [1046, 0.28, 0.11]]),
  speak(text){
    if(muted || !text || !('speechSynthesis' in window)) return
    try{
      window.speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(text)
      u.lang = 'ja-JP'
      u.rate = 0.92
      window.speechSynthesis.speak(u)
    }catch{}
  },
}
