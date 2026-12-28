import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {editEdge, editWord, fromSPX, locate, merge, parseTime, serialize, split, stamp, validate} from '../public/project.mjs'
import {ass} from '../public/ass.mjs'
import {cueCount, messages, preferredLocale, setLocale, wordCount} from '../public/i18n.mjs'

const data = JSON.parse(readFileSync(new URL('../public/aurora.json',import.meta.url)))
const duration = 17571
const example = () => fromSPX(data,duration)
test('saved interface language takes priority, with an English fallback',()=>{
  assert.equal(preferredLocale(null,'zh-CN'),'zh')
  assert.equal(preferredLocale(null,'zh-Hant'),'zh')
  assert.equal(preferredLocale('zh','en-US'),'zh')
  assert.equal(preferredLocale('en','zh-CN'),'en')
  assert.equal(preferredLocale('other','de-DE'),'en')
})
test('both locales provide all labels, server errors and the same placeholders',()=>{
  for(const [key,[zh,en]] of Object.entries(messages)){
    assert.ok(zh && en,key)
    assert.doesNotMatch(en,/\p{Script=Han}/u,key)
    const tokens=s=>(s.match(/\{\w+\}/g)||[]).sort()
    assert.deepEqual(tokens(zh),tokens(en),key)
  }
  const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8')
  const server=readFileSync(new URL('../studio.py',import.meta.url),'utf8')
  for(const [,key] of html.matchAll(/data-(?:msg|tip|aria|placeholder)="(\w+)"/g))assert.ok(messages[key],key)
  for(const [,key] of server.matchAll(/(?:InputError\(|"code": )"(\w+)"/g))assert.ok(messages[key],key)
})
test('interface language changes counts and validation without changing exported text',()=>{
  const rows=example(),srt=serialize(rows,'srt',duration)
  try {
    setLocale('en')
    assert.equal(cueCount(1),'1 subtitle')
    assert.equal(wordCount(2),'2 words')
    assert.throws(()=>split(rows,0,0),/Move the playhead/)
    assert.equal(serialize(rows,'srt',duration),srt)
  } finally { setLocale('zh') }
  assert.equal(wordCount(2),'2 个字词')
  assert.throws(()=>split(rows,0,0),/播放头/)
})
test('English demo preserves each word and line of the spoken script',()=>{
  const en=JSON.parse(readFileSync(new URL('../public/aurora-en.json',import.meta.url)))
  const script=readFileSync(new URL('../public/aurora-en.txt',import.meta.url),'utf8').trim().replaceAll('\r','')
  const rows=fromSPX(en,duration)
  assert.equal(rows.length,7)
  assert.equal(rows.map(r=>r.t).join('\n'),script)
  assert.equal(rows.flatMap(r=>r.w).length,39)
  assert.equal(rows[1].w[2].t,'lights')
})
test('sample retains all spoken characters, line breaks and punctuation',()=>{
  const rows=example()
  assert.equal(rows.length,7)
  assert.equal(rows.map(r=>r.t).join('\n'),data.text.trim())
  assert.equal(rows.flatMap(r=>r.w).length,63)
  assert.equal(rows[1].s,2699)
})
test('cue moves preserve duration and respect neighbors',()=>{
  const rows=example()
  const delta=rows[0].e-rows[1].s
  const old=rows[1].w[2].s
  editEdge(rows,1,'move',0,duration)
  assert.equal(rows[1].s,rows[0].e)
  assert.equal(rows[1].w[2].s,old+delta)
  editEdge(rows,1,'e',duration,duration)
  assert.equal(rows[1].e,rows[2].s)
  validate(rows,duration)
})
test('word edits share one boundary and cannot invert the next interval',()=>{
  const r=example()[1]
  editWord(r,2,'e',3420)
  assert.equal(r.w[3].s,3420)
  editWord(r,2,'e',1e5)
  assert.equal(r.w[2].e,r.w[3].e-1)
  validate([r],duration)
})
test('split snaps to a spoken unit and merge restores the cue',()=>{
  const rows=example()
  const at=split(rows,1,3400)
  assert.equal(at,3368)
  assert.equal(rows[1].t,'南极光')
  assert.equal(rows[2].w[0].a,0)
  merge(rows,1)
  assert.deepEqual(rows,example())
})
test('punctuation changes preserve timings, unaligned words never inherit stale times',()=>{
  const w=example()[1].w
  assert.equal(locate('南极光，正在夜空中流动！',w).length,10)
  assert.equal(locate('南极光，正在夜空中飘动。',w).length,0)
  assert.equal(locate('Design，review!',[{t:'Design'},{t:'review'}])[1].a,7)
})
test('timecodes round trip at minute and hour boundaries',()=>{
  for(const t of [0,55,1000,59999,60000,3599999,3600000])assert.equal(parseTime(stamp(t)),t)
  assert.ok(Number.isNaN(parseTime('01:70.000')))
})
test('exports honor edited boundaries and keep cue and word data distinct',()=>{
  const rows=example()
  editEdge(rows,1,'e',5100,duration)
  assert.match(serialize(rows,'srt',duration),/00:00:02,699 --> 00:00:05,100/)
  assert.match(serialize(rows,'vtt',duration),/^WEBVTT\n\n00:00:00\.452/)
  const json=JSON.parse(serialize(rows,'json',duration))
  assert.equal(json.words.length,63)
  assert.equal(json.cues[1].end,5.1)
  assert.equal(json.cues[1].words.at(-1).end,4.932)
  const output=ass(rows,duration,{color:'#ffdb71',karaoke:true,font:22,aspect:16/9})
  assert.match(output,/\\1c&H71DBFF&/)
  assert.match(output,/0:00:04\.93,0:00:05\.10,SPX,,0,0,0,,南极光正在夜空中流动。/)
})
test('bad input is rejected before export',()=>{
  const rows=example()
  rows[1].s=0
  assert.throws(()=>serialize(rows,'srt',duration))
  assert.throws(()=>fromSPX({...data,text:'wrong'},duration))
})
