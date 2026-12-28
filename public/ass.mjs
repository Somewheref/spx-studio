import {validate, stamp} from './project.mjs'

// ASS uses centiseconds and BGR colors. Split on real boundaries so a silent
// gap doesn't keep the previous character lit.
const clock = ms => stamp(Math.round(ms/10)*10,true).slice(1,-1)
const safe = text => text.replaceAll('{','｛').replaceAll('}','｝')
  .replaceAll('\\','＼').replace(/\r?\n/g,'\\N')
export function ass(rows,duration,{font,color,karaoke,aspect}) {
  validate(rows,duration)
  const h=Math.round(1280/aspect)
  const bgr=color.slice(1).match(/../g).reverse().join('').toUpperCase()
  const lines=[
    '[Script Info]','ScriptType: v4.00+','PlayResX: 1280','PlayResY: '+h,
    'ScaledBorderAndShadow: yes','WrapStyle: 0','','[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: SPX,Microsoft YaHei,'+Math.round(font*2.2)+',&H00FFFFFF,&H00FFFFFF,&H60000000,&H70000000,-1,0,0,0,100,100,0,0,1,1.5,1,2,50,50,'+Math.round(h*.09)+',1',
    '','[Events]','Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'
  ]
  for(const r of rows){
    const emit=(a,b,text)=>{
      if(clock(a)!==clock(b))lines.push('Dialogue: 0,'+clock(a)+','+clock(b)+',SPX,,0,0,0,,'+text)
    }
    let pos=r.s
    if(karaoke)for(const w of r.w){
      if(pos<w.s)emit(pos,w.s,safe(r.t))
      const text=safe(r.t.slice(0,w.a))+'{\\1c&H'+bgr+'&}'+safe(w.t)+'{\\r}'+safe(r.t.slice(w.b))
      emit(w.s,w.e,text)
      pos=w.e
    }
    if(pos<r.e)emit(pos,r.e,safe(r.t))
  }
  return '\ufeff'+lines.join('\n')+'\n'
}
