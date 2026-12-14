// Only supply framework-owned labels and internal identifiers. Never log a request or exception.
export function logOperation(origin:string|undefined,operation:string,outcome:string,
  {actorId,plugin,phase,next}:{actorId?:string;plugin?:string;phase?:string;next?:string}={}) {
  const site=origin?new URL(origin).host:'primary'
  console.error(JSON.stringify({time:new Date().toISOString(),site,operation,outcome,actorId,plugin,phase,next}))
}
