// Compare stereo power before downmixing: opposite phase can erase speech.
globalThis.speechChannel=function(buffer){
  const a=buffer.getChannelData(0)
  if(buffer.numberOfChannels===1) return a
  const b=buffer.getChannelData(1), mix=new Float32Array(a.length)
  let l=0,r=0,m=0
  for(let i=0;i<a.length;i++){
    mix[i]=(a[i]+b[i])/2
    l+=a[i]**2
    r+=b[i]**2
    m+=mix[i]**2
  }
  return m<.3*Math.max(l,r)?(l>=r?a:b):mix
}
