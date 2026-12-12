import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'

type Stream={codec_type:string;width?:number;height?:number;duration?:string}

function checkRecording(file:string) {
  const {streams}:{streams:Stream[]}=JSON.parse(execFileSync('ffprobe',[
    '-v','error','-show_entries','stream=codec_type,width,height,duration','-of','json',file
  ],{encoding:'utf8'}))
  const video=streams.find(stream=>stream.codec_type==='video')
  const audio=streams.find(stream=>stream.codec_type==='audio')
  assert.ok(video && video.width===1440 && video.height===988,'Expected 1440×900 capture plus 88px caption bar')
  assert.ok(audio,'Missing narration track')

  const captions=readFileSync(file.slice(0,-4)+'.vtt','utf8')
  const last=[...captions.matchAll(/ --> (\d\d):(\d\d):(\d\d\.\d{3})$/gm)].at(-1)
  assert.ok(last,'Missing caption end time')
  const end=Number(last[1])*3600+Number(last[2])*60+Number(last[3])
  for(const stream of [video,audio]) {
    assert.ok(Math.abs(Number(stream.duration)-end)<=1/24,
      stream.codec_type+' duration '+stream.duration+'s differs from final caption '+end+'s by more than one frame')
  }

  const frames=execFileSync('ffmpeg',[
    '-nostdin','-v','error','-xerror','-i',file,'-map','0:v:0',
    '-vf','crop=1440:900:0:0,scale=72:45:flags=area,format=rgb24','-f','rawvideo','-',
    '-map','0:a:0','-f','null','-'
  ],{maxBuffer:48*1024*1024})
  const size=72*45*3
  assert.ok(frames.length && frames.length%size===0,'No complete frames')
  // Each pixel covers 20×20 capture pixels. Ignore seams and the outer rim
  // when looking for grey padding around a 1280×720 browser viewport.
  for(let offset=0;offset<frames.length;offset+=size) {
    let grey=0,total=0
    for(let y=0;y<44;y++) for(let x=0;x<71;x++) {
      if(x<65 && y<37) continue
      const i=offset+(y*72+x)*3
      total++
      if(Math.abs(frames[i]-128)<3 && Math.abs(frames[i+1]-128)<3 && Math.abs(frames[i+2]-128)<3) grey++
    }
    assert.ok(grey<=total*.92,'Grey padding around a cropped viewport at frame '+offset/size)
  }
}

test('rejects wrong dimensions, padded captures and truncated narration',()=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-video-'))
  try {
    const file=join(dir,'chapter.mp4')
    writeFileSync(join(dir,'chapter.vtt'),'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nTest\n')
    function encode(filter:string,audio=1) {
      execFileSync('ffmpeg',['-nostdin','-v','error','-y','-f','lavfi','-i',filter,
        '-f','lavfi','-i','sine=duration='+audio,'-c:v','libx264','-c:a','aac',file])
    }
    const small='color=white:s=1280x720:r=24:d=1'
    encode(small)
    assert.throws(()=>checkRecording(file),/Expected 1440/)
    encode(small+',pad=1440:900:0:0:gray,pad=1440:988:0:0:black')
    assert.throws(()=>checkRecording(file),/Grey padding/)
    encode('color=white:s=1440x988:r=24:d=1',.5)
    assert.throws(()=>checkRecording(file),/audio duration/)
  } finally {
    rmSync(dir,{recursive:true})
  }
})

const directory=fileURLToPath(new URL('../content/videos/',import.meta.url))
const chapters=readdirSync(directory).filter(name=>name.endsWith('.mp4'))
assert.ok(chapters.length,'No workshop recordings found')
for(const name of chapters) test(name,()=>checkRecording(join(directory,name)))
