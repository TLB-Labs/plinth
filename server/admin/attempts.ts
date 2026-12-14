import {sourceGroup} from '../api/request-origin.ts'
import {check} from '../input.ts'

// Count pending work immediately. Only successful or cancelled checks release
// their own reservation early. Each action and each site has its own window.
export function attemptWindow(perTarget=6,perSource=30,reserved=0) {
  const recent:{time:number;target:string;source:string}[]=[]
  return (target:string,source:string)=>{
    const now=Date.now()
    while(recent.length && recent[0].time<=now-60000) recent.shift()
    let targets=0,sources=0
    for(const item of recent) {
      if(item.target===target && ++targets>=perTarget) return
      if(item.source===source && ++sources>=perSource) return
    }
    if(sources && targets>=perTarget-reserved) return
    // Bound memory even for many different addresses, without closing the site.
    if(recent.length>=4096) recent.shift()
    const attempt={time:now,target,source}
    recent.push(attempt)
    return ()=>{
      const index=recent.indexOf(attempt)
      if(index>=0) recent.splice(index,1)
    }
  }
}

// One process shares the same four scrypt workers across sites. Wait briefly
// for a worker, skipping any network already using its two slots. Two of the
// eight waiting places remain available for signed-in account checks.
const active:string[]=[]
const waiting:{group:string;signedIn:boolean;start:()=>void}[]=[]
const available=(group:string)=>active.length<4 && active.filter(key=>key===group).length<2
const busy='Too many simultaneous password checks. Try again shortly.'
export async function passwordSlot(source:string,signedIn=false) {
  const group=sourceGroup(source)
  if(available(group)) active.push(group)
  else {
    check(waiting.length<8 && (signedIn || waiting.filter(job=>!job.signedIn).length<6) &&
      !waiting.some(job=>job.group===group && job.signedIn===signedIn),busy,429)
    const admitted=await new Promise<boolean>(resolve=>{
      const job={group,signedIn,start(){
        clearTimeout(timer)
        active.push(group)
        resolve(true)
      }}
      const timer=setTimeout(()=>{
        waiting.splice(waiting.indexOf(job),1)
        resolve(false)
      },1000)
      waiting.push(job)
    })
    check(admitted,busy,429)
  }
  return ()=>{
    active.splice(active.indexOf(group),1)
    const next=waiting.findIndex(job=>available(job.group))
    if(next>=0) waiting.splice(next,1)[0].start()
  }
}
