// Isolated versioned localStorage persistence for Kotodama Adventure v0.2
// Kept completely separate from gameplay state so it can be swapped for a shared save layer later.

const STORAGE_KEY = 'kotodama-adventure:save:v1'
const SCHEMA_VERSION = 1

function defaultSave(){
  return {
    schemaVersion: SCHEMA_VERSION,
    discoveredItemIds: [],
    stageRecords: {},
  }
}

function sanitizeSave(raw){
  const base = defaultSave()
  if(!raw || typeof raw !== 'object') return base
  if(Array.isArray(raw.discoveredItemIds)){
    base.discoveredItemIds = [...new Set(raw.discoveredItemIds.filter(id => typeof id === 'string' && id.length > 0))]
  }
  if(raw.stageRecords && typeof raw.stageRecords === 'object'){
    for(const [stageId, rec] of Object.entries(raw.stageRecords)){
      if(!rec || typeof rec !== 'object') continue
      base.stageRecords[stageId] = {
        cleared: Boolean(rec.cleared),
        perfect: Boolean(rec.perfect),
        bestCollected: Number.isFinite(rec.bestCollected) ? Math.max(0, Math.floor(rec.bestCollected)) : 0,
        totalCollectibles: Number.isFinite(rec.totalCollectibles) ? Math.max(0, Math.floor(rec.totalCollectibles)) : 0,
      }
    }
  }
  return base
}

export function createSaveStore(onError){
  let data = defaultSave()
  try{
    const raw = localStorage.getItem(STORAGE_KEY)
    if(raw) data = sanitizeSave(JSON.parse(raw))
  }catch{
    data = defaultSave()
  }

  function persist(){
    try{
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
      return true
    }catch{
      onError?.('Could not save progress to browser storage.')
      return false
    }
  }

  return {
    getSnapshot(){
      return {
        schemaVersion: data.schemaVersion,
        discoveredItemIds: [...data.discoveredItemIds],
        stageRecords: structuredClone(data.stageRecords),
      }
    },
    hasDiscovered(itemId){
      return data.discoveredItemIds.includes(itemId)
    },
    discoverItem(itemId){
      if(!itemId || data.discoveredItemIds.includes(itemId)) return false
      data.discoveredItemIds.push(itemId)
      persist()
      return true
    },
    getStageRecord(stageId){
      return data.stageRecords[stageId] || { cleared: false, perfect: false, bestCollected: 0, totalCollectibles: 0 }
    },
    recordStageClear({ stageId, perfect, collectedCount, totalCollectibles }){
      const prev = this.getStageRecord(stageId)
      data.stageRecords[stageId] = {
        cleared: true,
        perfect: Boolean(prev.perfect || perfect),
        bestCollected: Math.max(prev.bestCollected, collectedCount),
        totalCollectibles: Math.max(prev.totalCollectibles, totalCollectibles),
      }
      persist()
      return data.stageRecords[stageId]
    },
  }
}
