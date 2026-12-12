// The mail transport may send command output back to the sender. Never log
// the input, a secret, private entry data or an untrusted response body.
async function deliver() {
  const password=process.env.PLINTH_APP_PASSWORD
  const target=process.env.PLINTH_ORIGIN || 'http://127.0.0.1:'+(process.env.PORT||4090)
  const url=URL.parse(target)
  if(!password || !url || url.origin!==target ||
    (url.protocol!=='https:' && (url.protocol!=='http:' || !['localhost','127.0.0.1','[::1]'].includes(url.hostname)))) {
    console.error('Configure PLINTH_APP_PASSWORD and a loopback or HTTPS origin.')
    return 78
  }
  const chunks=[]
  let bytes=0
  for await(const part of process.stdin) {
    bytes+=part.length
    if(bytes>2*1024*1024) {
      console.error('The message exceeds 2 MiB.')
      return 65
    }
    chunks.push(part)
  }
  const response=await fetch(url.origin+'/api/v1/mail',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),
    headers:{'Content-Type':'message/rfc822',Authorization:'Bearer '+password},
    body:Buffer.concat(chunks)
  })
  if(!response.ok) {
    console.error('Plinth refused delivery (HTTP '+response.status+').')
    return response.status>=500 || [408,429].includes(response.status)?75:65
  }
  const result=await response.json()
  if(response.status===201 && result.pending===true) {
    console.log(result.omittedAttachments?'Draft submitted for review. Attachments were omitted.':'Draft submitted for review.')
    return 0
  }
  if(response.status===200 && result.duplicate===true) {
    console.log('Already delivered.')
    return 0
  }
  return 75
}
try {process.exitCode=await deliver()}
catch {
  console.error('Mail delivery to Plinth failed. Retry later.')
  process.exitCode=75
}
