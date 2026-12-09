// Checks the compiled model in Node: resting values, each control, and natural variability on/off.
// Usage: node shm_probe.js SHM_SeidelThesisFull.js SHM_SeidelThesisFull.xml
const fs=require('fs'),path=require('path');
const [,,jsFile,xmlFile]=process.argv;
const xml=fs.readFileSync(xmlFile,'utf8'); const guid=xml.match(/guid="([^"]*)"/)[1]; const name=xml.match(/modelIdentifier="([^"]*)"/)[1];
const vr=n=>{const m=xml.match(new RegExp('<ScalarVariable[^>]*name="'+n.replace(/[.[\]]/g,'\\$&')+'"[^>]*valueReference="(\\d+)"'));if(!m)throw n;return +m[1]};
const st=n=>{const m=xml.match(new RegExp('name="'+n.replace(/[.[\]]/g,'\\$&')+'"[\\s\\S]*?start="([^"]*)"'));return m&&+m[1]};
(async()=>{
 const M=await require(path.resolve(jsFile))({print:()=>{},printErr:()=>{}});
 const cb=M._createFmi2CallbackFunctions(M.addFunction(()=>{},'viiiiii'));
 const s=t=>{const n=M.lengthBytesUTF8(t)+1,p=M._malloc(n);M.stringToUTF8(t,p,n);return p};
 const inst=M._fmi2Instantiate(s(name),1,s(guid),s('file:///'),cb,0,0);
 const init=()=>{M._fmi2SetupExperiment(inst,0,0,0,0,0);M._fmi2EnterInitializationMode(inst);M._fmi2ExitInitializationMode(inst)};init();
 const vrp=M._malloc(4),vp=M._malloc(8);
 const get=v=>{M.setValue(vrp,v,'i32');M._fmi2GetReal(inst,vrp,1,vp);return M.getValue(vp,'double')};
 const set=(v,x)=>{M.setValue(vrp,v,'i32');M.setValue(vp,x,'double');return M._fmi2SetReal(inst,vrp,1,vp)};
 const getB=v=>{M.setValue(vrp,v,'i32');M._fmi2GetBoolean(inst,vrp,1,vp);return M.getValue(vp,'i32')};
 const V={P:vr('blood.vessel.pressure'),sys:vr('heart.systole'),T:vr('heart.contraction.T'),Tp:vr('heart.contraction.T_passed'),prog:vr('heart.progress'),sym:vr('sym.signal.activation'),para:vr('para.signal.activation'),baro:vr('baro.signal.activation'),lung:vr('lung.signal.activation'),lphase:vr('lung.resp.phase')};
 let t=0;const dt=0.05;
 const run=(dur,trace)=>{const T=t+dur;let beats=0,last=0,pmin=1e9,pmax=0,a={sym:0,para:0,baro:0,lung:[1e9,-1e9]},n=0;while(t<T-1e-9){M._fmi2DoStep(inst,t,dt,1);t+=dt;const b=getB(V.sys);if(b&&!last)beats++;last=b;const p=get(V.P);pmin=Math.min(pmin,p);pmax=Math.max(pmax,p);a.sym+=get(V.sym);a.para+=get(V.para);a.baro+=get(V.baro);const l=get(V.lung);a.lung=[Math.min(a.lung[0],l),Math.max(a.lung[1],l)];n++;if(trace)trace.push([t.toFixed(2),b,get(V.Tp).toFixed(2),get(V.prog).toFixed(2),get(V.lphase).toFixed(2)].join(','))}
   return `HR ${(beats*60/dur).toFixed(0)} BP ${pmax.toFixed(0)}/${pmin.toFixed(0)} sym ${(a.sym/n).toFixed(0)} para ${(a.para/n).toFixed(0)} baro ${(a.baro/n).toFixed(0)} lung ${a.lung.map(x=>x.toFixed(2))}`};

 const hrsd=(dur)=>{const T=t+dur;const per=[];let last=0;while(t<T-1e-9){M._fmi2DoStep(inst,t,dt,1);t+=dt;const b=getB(V.sys);if(b&&!last)per.push(get(V.T));last=b}const hr=per.map(p=>60/p);const m=hr.reduce((a,b)=>a+b)/hr.length;return 'HR '+m.toFixed(1)+' sd '+Math.sqrt(hr.reduce((a,b)=>a+(b-m)**2,0)/hr.length).toFixed(2)};
 const lungsd=(dur)=>{const T=t+dur;let last=get(V.lphase),lt=t;const ps=[];while(t<T-1e-9){M._fmi2DoStep(inst,t,dt,1);t+=dt;const p=get(V.lphase);if(last<0&&p>=0){ps.push(t-lt);lt=t}last=p}ps.shift();const m=ps.reduce((a,b)=>a+b,0)/ps.length;return 'breath period '+m.toFixed(2)+' sd '+Math.sqrt(ps.reduce((a,b)=>a+(b-m)**2,0)/ps.length).toFixed(3)};
 run(20);console.log('noise on :',hrsd(120),lungsd(120));
 console.log('sigmas',get(vr('sinus_sigma_T_0')),get(vr('lung_sigma_T_r')));
 set(vr('sinus_sigma_T_0'),0);set(vr('lung_sigma_T_r'),0);run(20);console.log('noise off:',hrsd(120),lungsd(120));
 set(vr('sinus_sigma_T_0'),0.02);set(vr('lung_sigma_T_r'),get(vr('lung_sigma_T_r'))||0);
})();
