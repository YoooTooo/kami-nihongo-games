import { ALL_ITEMS } from './data.js'
import { sfx } from './audio.js'

// Deterministic Amidakuji trace shared between visual SVG rendering and answer validation
export function traceAmidakuji(rungs, startIndex){
  const sorted = [...rungs].sort((a, b) => a.row - b.row)
  let col = startIndex
  for(const rung of sorted){
    if(rung.col === col) col += 1
    else if(rung.col === col - 1) col -= 1
  }
  return col
}

// Render any contemplative v0.2 puzzle type (choice | amidakuji | sentence | item-order)
// Zero penalties for wrong answers; unlimited retries; can close back to exploration anytime.
export function renderPuzzleModal({ question, bodyEl, feedbackEl, continueBtn, closeBtn, onSolved, onClose }){
  let solved = false
  let busy = false

  feedbackEl.textContent = ''
  feedbackEl.className = ''
  continueBtn.hidden = true
  closeBtn.hidden = false
  bodyEl.replaceChildren()

  function markSolved(){
    if(solved || busy) return
    solved = true
    busy = true
    sfx.correct()
    if(question.speech) sfx.speak(question.speech)
    feedbackEl.className = 'ok'
    feedbackEl.textContent = `Correct! ${question.explanation}`
    continueBtn.hidden = false
    closeBtn.hidden = true
    onSolved(question)
  }

  function markWrong(hint){
    if(solved) return
    sfx.wrong()
    feedbackEl.className = 'ng'
    feedbackEl.textContent = hint || `Not quite! ${question.explanation} — Try again or return to explore.`
  }

  // 1. 4-Choice Quiz
  if(question.type === 'choice'){
    const grid = document.createElement('div')
    grid.className = 'puz-grid'
    question.choices.forEach((choice, idx) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'puz-btn'
      btn.dataset.keyIndex = String(idx)
      btn.textContent = `${idx + 1} · ${choice.text}`
      btn.onclick = () => {
        if(solved || btn.disabled) return
        if(choice.id === question.correctChoiceId){
          for(const b of grid.children) b.disabled = true
          btn.classList.add('correct')
          markSolved()
        }else{
          btn.classList.add('wrong')
          btn.disabled = true
          markWrong(`Not quite! ${question.explanation}`)
        }
      }
      grid.appendChild(btn)
    })
    bodyEl.appendChild(grid)
    return {
      handleKey(e){
        if(!solved && /^[1-4]$/.test(e.key)){
          const btn = grid.children[Number(e.key) - 1]
          if(btn && !btn.disabled) btn.click()
          return true
        }
        return false
      },
    }
  }

  // 2. Japanese Amidakuji (visual ladder + exact trace validation)
  if(question.type === 'amidakuji'){
    const cols = question.starts.length
    const rows = 5
    const correctExitIndex = traceAmidakuji(question.rungs, question.correctStartIndex)
    const wrap = document.createElement('div')
    wrap.className = 'amida-wrap'

    const w = 320, h = 156, padX = 40, topY = 24, botY = 132
    const colX = i => padX + (i * (w - padX * 2)) / (cols - 1)
    const rowY = r => topY + ((r + 0.65) * (botY - topY)) / (rows + 0.3)

    const svgNS = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(svgNS, 'svg')
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
    svg.classList.add('amida-svg')

    // Start labels
    question.starts.forEach((st, i) => {
      const x = colX(i)
      const txt = document.createElementNS(svgNS, 'text')
      txt.setAttribute('x', x)
      txt.setAttribute('y', 16)
      txt.setAttribute('text-anchor', 'middle')
      txt.setAttribute('fill', '#ffe0a2')
      txt.setAttribute('font-size', '14')
      txt.setAttribute('font-weight', 'bold')
      txt.textContent = st.label
      svg.appendChild(txt)

      const line = document.createElementNS(svgNS, 'line')
      line.setAttribute('x1', x)
      line.setAttribute('y1', topY)
      line.setAttribute('x2', x)
      line.setAttribute('y2', botY)
      line.setAttribute('stroke', '#8c80ad')
      line.setAttribute('stroke-width', '4')
      line.setAttribute('stroke-linecap', 'round')
      svg.appendChild(line)
    })

    // Rungs
    for(const rung of question.rungs){
      const y = rowY(rung.row)
      const line = document.createElementNS(svgNS, 'line')
      line.setAttribute('x1', colX(rung.col))
      line.setAttribute('y1', y)
      line.setAttribute('x2', colX(rung.col + 1))
      line.setAttribute('y2', y)
      line.setAttribute('stroke', '#ffcf66')
      line.setAttribute('stroke-width', '4')
      line.setAttribute('stroke-linecap', 'round')
      svg.appendChild(line)
    }

    // Exit labels
    question.exits.forEach((label, i) => {
      const txt = document.createElementNS(svgNS, 'text')
      txt.setAttribute('x', colX(i))
      txt.setAttribute('y', h - 5)
      txt.setAttribute('text-anchor', 'middle')
      txt.setAttribute('fill', '#fff8df')
      txt.setAttribute('font-size', '15')
      txt.setAttribute('font-weight', 'bold')
      txt.textContent = label
      svg.appendChild(txt)
    })

    // Highlighted solution path (revealed on solve)
    const pathEl = document.createElementNS(svgNS, 'polyline')
    pathEl.setAttribute('fill', 'none')
    pathEl.setAttribute('stroke', '#54e39a')
    pathEl.setAttribute('stroke-width', '5')
    pathEl.setAttribute('stroke-linejoin', 'round')
    pathEl.setAttribute('stroke-linecap', 'round')
    pathEl.style.display = 'none'
    const sorted = [...question.rungs].sort((a, b) => a.row - b.row)
    let cur = question.correctStartIndex
    const pts = [`${colX(cur)},${topY}`]
    for(const rung of sorted){
      const y = rowY(rung.row)
      if(rung.col === cur){
        pts.push(`${colX(cur)},${y}`, `${colX(cur + 1)},${y}`)
        cur += 1
      }else if(rung.col === cur - 1){
        pts.push(`${colX(cur)},${y}`, `${colX(cur - 1)},${y}`)
        cur -= 1
      }
    }
    pts.push(`${colX(cur)},${botY}`)
    pathEl.setAttribute('points', pts.join(' '))
    svg.appendChild(pathEl)

    wrap.appendChild(svg)

    const grid = document.createElement('div')
    grid.className = 'puz-grid puz-grid-4'
    question.exits.forEach((exitLabel, i) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'puz-btn'
      btn.textContent = `${i + 1} · ${exitLabel}`
      btn.onclick = () => {
        if(solved || btn.disabled) return
        if(i === correctExitIndex){
          for(const b of grid.children) b.disabled = true
          btn.classList.add('correct')
          pathEl.style.display = ''
          markSolved()
        }else{
          btn.classList.add('wrong')
          btn.disabled = true
          markWrong(`Not exit ${exitLabel}. Trace from "${question.starts[question.correctStartIndex].label}"!`)
        }
      }
      grid.appendChild(btn)
    })
    wrap.appendChild(grid)
    bodyEl.appendChild(wrap)

    return {
      handleKey(e){
        if(!solved && /^[1-4]$/.test(e.key)){
          const btn = grid.children[Number(e.key) - 1]
          if(btn && !btn.disabled) btn.click()
          return true
        }
        return false
      },
    }
  }

  // 3. Sentence Builder (tap tiles in natural Japanese order)
  if(question.type === 'sentence'){
    const selected = []
    const slots = document.createElement('div')
    slots.className = 'sentence-slots'
    const bank = document.createElement('div')
    bank.className = 'sentence-bank'
    const actions = document.createElement('div')
    actions.className = 'sentence-actions'

    const checkBtn = document.createElement('button')
    checkBtn.type = 'button'
    checkBtn.className = 'puz-btn puz-submit'
    checkBtn.textContent = 'Check Answer'
    const resetBtn = document.createElement('button')
    resetBtn.type = 'button'
    resetBtn.className = 'puz-btn puz-reset'
    resetBtn.textContent = 'Reset'

    function sync(){
      slots.replaceChildren()
      if(!selected.length){
        const ph = document.createElement('span')
        ph.className = 'slot-placeholder'
        ph.textContent = 'Tap words below in order…'
        slots.appendChild(ph)
      }else{
        selected.forEach((tok, idx) => {
          const pill = document.createElement('button')
          pill.type = 'button'
          pill.className = 'word-pill selected'
          pill.textContent = tok.text
          pill.disabled = solved
          pill.onclick = () => {
            if(solved) return
            sfx.click()
            selected.splice(idx, 1)
            sync()
          }
          slots.appendChild(pill)
        })
      }
      for(const btn of bank.children){
        btn.disabled = solved || selected.some(t => t.id === btn.dataset.tokenId)
      }
      checkBtn.disabled = solved || selected.length !== question.tokens.length
    }

    question.tokens.forEach((tok, i) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'word-pill'
      btn.dataset.tokenId = tok.id
      btn.textContent = `${i + 1} · ${tok.text}`
      btn.onclick = () => {
        if(solved || btn.disabled) return
        sfx.click()
        selected.push(tok)
        sync()
      }
      bank.appendChild(btn)
    })

    resetBtn.onclick = () => {
      if(solved) return
      sfx.click()
      selected.length = 0
      feedbackEl.textContent = ''
      sync()
    }
    checkBtn.onclick = () => {
      if(solved || selected.length !== question.tokens.length) return
      const picked = selected.map(t => t.id)
      const ok = question.acceptedOrders.some(order =>
        order.length === picked.length && order.every((id, i) => id === picked[i]),
      )
      if(ok){
        markSolved()
        sync()
      }else{
        markWrong(`Try another order! Hint: ${question.explanation}`)
        selected.length = 0
        sync()
      }
    }

    actions.append(resetBtn, checkBtn)
    bodyEl.append(slots, bank, actions)
    sync()

    return {
      handleKey(e){
        if(solved) return false
        if(/^[1-9]$/.test(e.key)){
          const btn = bank.children[Number(e.key) - 1]
          if(btn && !btn.disabled) btn.click()
          return true
        }
        if(e.code === 'Backspace' && selected.length){
          selected.pop()
          sync()
          return true
        }
        if(e.code === 'Enter' && !checkBtn.disabled){
          checkBtn.click()
          return true
        }
        return false
      },
    }
  }

  // 4. Item Sequence Selection (pick cultural items in the instructed Japanese order)
  if(question.type === 'item-order'){
    const picked = []
    const statusBar = document.createElement('div')
    statusBar.className = 'sentence-slots'
    const grid = document.createElement('div')
    grid.className = 'puz-grid'
    const resetBtn = document.createElement('button')
    resetBtn.type = 'button'
    resetBtn.className = 'puz-btn puz-reset'
    resetBtn.textContent = 'Reset Selection'

    function sync(){
      statusBar.replaceChildren()
      for(let i = 0; i < question.expectedIds.length; i++){
        const slot = document.createElement('span')
        slot.className = 'order-slot' + (picked[i] ? ' filled' : '')
        const item = picked[i] ? ALL_ITEMS[picked[i]] : null
        slot.textContent = item ? `${i + 1}. ${item.ja}` : `${i + 1}. ?`
        statusBar.appendChild(slot)
      }
      for(const btn of grid.children){
        const id = btn.dataset.itemId
        btn.classList.toggle('picked', picked.includes(id))
        btn.disabled = solved || picked.includes(id)
      }
    }

    question.candidates.forEach((itemId, idx) => {
      const item = ALL_ITEMS[itemId] || { ja: itemId, en: itemId, color: '#ffc94a' }
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'puz-btn item-choice-btn'
      btn.dataset.itemId = itemId
      btn.innerHTML = `<span class="item-swatch" style="background:${item.color}"></span><span>${idx + 1} · ${item.ja}<small>${item.en}</small></span>`
      btn.onclick = () => {
        if(solved || btn.disabled) return
        sfx.click()
        picked.push(itemId)
        sync()
        if(picked.length === question.expectedIds.length){
          const ok = question.expectedIds.every((id, i) => picked[i] === id)
          if(ok){
            for(const b of grid.children) b.disabled = true
            markSolved()
          }else{
            markWrong(`Order didn’t match! ${question.explanation}`)
            setTimeout(() => {
              if(!solved){
                picked.length = 0
                sync()
              }
            }, 650)
          }
        }
      }
      grid.appendChild(btn)
    })

    resetBtn.onclick = () => {
      if(solved) return
      sfx.click()
      picked.length = 0
      feedbackEl.textContent = ''
      sync()
    }

    bodyEl.append(statusBar, grid, resetBtn)
    sync()

    return {
      handleKey(e){
        if(!solved && /^[1-4]$/.test(e.key)){
          const btn = grid.children[Number(e.key) - 1]
          if(btn && !btn.disabled) btn.click()
          return true
        }
        return false
      },
    }
  }

  return { handleKey: () => false }
}
