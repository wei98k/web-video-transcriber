export function clock(t, srt = false) {
  const n = Math.max(0, Math.round(t * 1000))
  const parts = [Math.floor(n/3600000), Math.floor(n/60000)%60, Math.floor(n/1000)%60]
  return parts.map(v => String(v).padStart(2,'0')).join(':') +
    (srt ? ',' + String(n%1000).padStart(3,'0') : '')
}

export function estimate(seconds) {
  return clock(Math.ceil(Math.max(0,seconds)))
}

export function format(rows, srt = false) {
  return rows.map(({start,end,text}, i) => srt
    ? (i+1)+'\n'+clock(start,true)+' --> '+clock(Math.max(end,start+.01),true)+'\n'+text.trim().replace(/\s*\n+\s*/g,' ')
    : text).join(srt ? '\n\n' : '\n')
}

export function group(words, base) {
  const rows = []
  for (const w of words) {
    if (!w.text.trim()) continue
    let r = rows.at(-1)
    const span=r?w.start+base-r.start:0
    const pause=r?w.start+base-r.end:0
    if (!r || pause>=.75 || span>=12 ||
        (span>=2 && (pause>=.38 || /[。！？.!?]$/.test(r.text)))) {
      r = {start:base+w.start,text:''}
      rows.push(r)
    }
    r.text += (r.text && !w.join ? ' ' : '') + w.text
    r.end = base + (w.end ?? w.start+.4)
  }
  return rows
}
