const timeout=6500;
const weatherMs=5*60_000;
const expiry=16*60_000;
const point='https://api.open-meteo.com/v1/forecast?latitude=44.8175&longitude=20.458&current=rain,showers,temperature_2m&timezone=UTC&timeformat=unixtime';

export function createBulletin({ clock=Date.now, request=fetch }={}) {
  let forecast, pending, retryAt=0, failed=false;
  async function refresh() {
    if (!pending && clock()>=retryAt) {
      retryAt=clock()+weatherMs;
      pending=request(point,{signal:AbortSignal.timeout(timeout)}).then(async response=>{
        if(!response.ok) throw new Error('Weather source unavailable');
        const {current}=await response.json();
        if(![current?.time,current?.rain,current?.showers,current?.temperature_2m].every(Number.isFinite)) {
          throw new Error('Weather report incomplete');
        }
        forecast={observed:current.time*1000,rain:current.rain+current.showers,temperature:current.temperature_2m};
        failed=false;
      }).catch(()=>{failed=true;}).finally(()=>{pending=undefined;});
    }
    if (pending) await pending;
    return current();
  }
  function current() {
    if (!forecast) return {status:'offline',wetJob:false};
    const age=clock()-forecast.observed;
    const status=failed || age>expiry || age < -15*60_000 ? 'stale' : 'live';
    return {...forecast,status,wetJob:status==='live' && forecast.rain>=2.5};
  }
  return {refresh,current};
}
