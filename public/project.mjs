import {t as msg} from './i18n.mjs'

// The editor uses integer milliseconds. SPX exchanges seconds.
export const clamp = (x, min, max) => Math.max(min, Math.min(max, x))
export const pad = n => String(n).padStart(2, '0')
export function stamp(ms, full = false, sep = '.') {
  const sec = Math.floor(ms / 1000)
  return (full || sec >= 3600 ? pad(Math.floor(sec / 3600)) + ':' : '') +
    pad(Math.floor(sec / 60) % 60) + ':' + pad(sec % 60) + sep + String(ms % 1000).padStart(3, '0')
}
export function parseTime(value) {
  const m = /^(?:(\d+):)?(?:(\d{1,2}):)?(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(value.trim())
  if (!m || +m[3] >= 60 || +m[2] >= 60) return NaN
  return ((+m[1] || 0) * (m[2] == null ? 60 : 3600) + (+m[2] || 0) * 60 + +m[3]) * 1000 +
    Number((m[4] || '').padEnd(3, '0'))
}
export function locate(t, words) {
  // Match in order, allowing spaces and punctuation, but never invent a word time.
  const norm = x => x.replaceAll('’', "'").toLowerCase()
  let from = 0
  const content = norm(t)
  const result = []
  for (const w of words) {
    const a = content.indexOf(norm(w.t), from)
    if (a < 0 || /[\p{L}\p{N}]/u.test(t.slice(from, a))) return []
    from = a + w.t.length
    result.push({...w, t:t.slice(a,from), a, b:from})
  }
  return /[\p{L}\p{N}]/u.test(t.slice(from)) ? [] : result
}
export function fromSPX(data, duration) {
  const text = data.text.trim()
  const words = locate(text, data.words.map(x => ({t:x.word, s:Math.round(x.start*1000), e:Math.min(duration,Math.round(x.end*1000))})))
  if (!words.length) throw Error(msg('mismatch'))
  const rows = []
  let start = 0, pos = 0
  words.forEach((w,i) => {
    const next = words[i+1]
    const end = next?.a ?? text.length
    const gap = text.slice(w.b, end)
    const sentence = /[。！？!?；;\n]/.test(gap) || /\.\s/.test(gap)
    if (next && !sentence && next.s-w.e < 580 && next.e-words[start].s < 5500 && end-pos < 38) return
    const raw = text.slice(pos,end).trim()
    const part = words.slice(start,i+1)
    rows.push({s:part[0].s, e:w.e, t:raw, w:locate(raw,part)})
    start=i+1
    pos=end
  })
  validate(rows, duration)
  return rows
}
export function validate(rows, duration) {
  if (!Array.isArray(rows) || rows.length > 10000 || !Number.isFinite(duration)) throw Error(msg('projectData'))
  let end = 0
  for (const row of rows) {
    if (!Number.isInteger(row.s) || !Number.isInteger(row.e) || row.s < end || row.e <= row.s ||
        row.e > duration || typeof row.t !== 'string' || !row.t.trim() || !Array.isArray(row.w))
      throw Error(msg('invalidCue'))
    let prev = row.s
    for (const w of row.w) {
      if (!Number.isInteger(w.s) || !Number.isInteger(w.e) || w.s < prev || w.e <= w.s ||
          w.e > row.e || !Number.isInteger(w.a) || !Number.isInteger(w.b) || !w.t || row.t.slice(w.a,w.b) !== w.t)
        throw Error(msg('invalidWord'))
      prev=w.e
    }
    end=row.e
  }
}
export function editEdge(rows, i, side, value, duration) {
  const row=rows[i], first=row.w[0], last=row.w.at(-1)
  const lo=rows[i-1]?.e ?? 0, hi=rows[i+1]?.s ?? duration
  if (side==='move') {
    const delta=clamp(value-row.s,lo-row.s,hi-row.e)
    for (const unit of [row,...row.w]) {unit.s+=delta; unit.e+=delta}
  } else if (side==='s') {
    row.s=clamp(value,lo,(first?.e ?? row.e)-1)
    if (first) first.s=Math.max(first.s,row.s)
  } else {
    row.e=clamp(value,(last?.s ?? row.s)+1,hi)
    if (last) last.e=Math.min(last.e,row.e)
  }
}
export function editWord(row, i, edge, value) {
  const x=row.w[i], left=row.w[i-1], right=row.w[i+1]
  if (edge==='s') {
    const join=left && left.e===x.s
    x.s=clamp(value,join?left.s+1:(left?.e??row.s),x.e-1)
    if (join) left.e=x.s
  } else {
    const join=right && right.s===x.e
    x.e=clamp(value,x.s+1,join?right.e-1:(right?.s??row.e))
    if (join) right.s=x.e
  }
}
export function split(rows, i, at) {
  const r=rows[i]
  if (!r || at<=r.s || at>=r.e) throw Error(msg('splitInside'))
  let cut, time, l=[], h=[]
  if (r.w.length) {
    if (r.w.length<2) throw Error(msg('singleWord'))
    let k=1
    for (let j=2;j<r.w.length;j++)
      if (Math.abs(r.w[j].s-at)<Math.abs(r.w[k].s-at)) k=j
    time=r.w[k].s
    cut=r.w[k].a
    l=r.w.slice(0,k)
    h=r.w.slice(k)
  } else {
    const letters=Array.from(r.t)
    if (letters.length<2) throw Error(msg('tooShort'))
    cut=letters.slice(0,clamp(Math.round(letters.length*(at-r.s)/(r.e-r.s)),1,letters.length-1)).join('').length
    time=at
  }
  const a=r.t.slice(0,cut).trim(), b=r.t.slice(cut).trim()
  rows.splice(i,1,{s:r.s,e:time,t:a,w:locate(a,l)},{s:time,e:r.e,t:b,w:locate(b,h)})
  return time
}
export function merge(rows,i) {
  const a=rows[i], b=rows[i+1]
  if (!b) throw Error(msg('noNext'))
  const t = a.t + (/[a-z0-9.,!?]$/i.test(a.t) && /^[a-z0-9]/i.test(b.t)?' ':'') + b.t
  rows.splice(i,2,{s:a.s,e:b.e,t,w:locate(t,[...a.w,...b.w])})
}
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
export function serialize(rows, format, duration) {
  validate(rows,duration)
  if (format==='json') {
    const cues=rows.map(r=>({start:r.s/1000,end:r.e/1000,text:r.t,
      words:r.w.map(w=>({word:w.t,start:w.s/1000,end:w.e/1000})),needsAlignment:!r.w.length}))
    return JSON.stringify({seconds:duration/1000,text:rows.map(r=>r.t).join('\n'),
      words:cues.flatMap(c=>c.words),cues},null,2)
  }
  const vtt=format==='vtt', fmt=t=>stamp(t,true,vtt?'.':',')
  return (vtt?'WEBVTT\n\n':'') + rows.map((r,i)=>
    (vtt?'':(i+1)+'\n')+fmt(r.s)+' --> '+fmt(r.e)+'\n'+escape(r.t)+'\n\n').join('')
}
