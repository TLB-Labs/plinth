// Count pending work immediately. Only successful or cancelled checks release
// their own reservation early. Each action and each site has its own window.
export function attemptWindow(perTarget=6,perSource=30) {
  const recent:{time:number;target:string;source:string}[]=[]
  return (target:string,source:string)=>{
    const now=Date.now()
    while(recent.length && recent[0].time<=now-60000) recent.shift()
    let targets=0,sources=0
    for(const item of recent) {
      if(item.target===target && ++targets>=perTarget) return
      if(item.source===source && ++sources>=perSource) return
    }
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
