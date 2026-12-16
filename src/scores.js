{
const fmt=t=>{const m=Math.floor(t/60),x=t-m*60;return m+':'+(x<10?'0':'')+x.toFixed(1)};
// Shared high scores in Supabase. Empty URL = scores stay on this device.
const SB_URL='https://dbakfblsqnhuffpcrgpo.supabase.co',SB_KEY='sb_publishable_vjinkX8sbCxNylaPov28OA_aWorLdI5';
const SBH={apikey:SB_KEY,'Content-Type':'application/json'};if(SB_KEY.startsWith('eyJ'))SBH.Authorization='Bearer '+SB_KEY;
// Ranking: most apples first, then fastest time
const rank=(a,b)=>(b.a-a.a)||(a.t-b.t);
function loadLocal(){try{return JSON.parse(localStorage.getItem('elkHS')||'[]').map(r=>({...r,a:r.a||25})).sort(rank)}catch(e){return[]}}
const dstr=d=>d.getDate()+'/'+(d.getMonth()+1)+' '+d.getFullYear();
let online=false;
async function getScores(){if(SB_URL){try{const r=await fetch(SB_URL+'/rest/v1/scores?select=name,apples,time_s,created_at&order=apples.desc,time_s.asc&limit=10',{headers:SBH});
  if(r.ok){online=true;return(await r.json()).map(x=>({n:x.name,a:x.apples,t:x.time_s,d:dstr(new Date(x.created_at))}))}}catch(e){}}
 online=false;return loadLocal()}
async function renderHS(el,me){el.textContent='';const w=document.createElement('li');w.className='empty';w.textContent='Laddar topplistan…';el.append(w);
 const L=await getScores();el.textContent='';document.querySelectorAll('.where').forEach(n=>n.textContent=online?'Gemensam topplista för alla. Flest äpplen vinner, sedan snabbast tid.':'Resultaten sparas på den här enheten. Flest äpplen vinner, sedan snabbast tid.');
 if(!L.length){const li=document.createElement('li');li.className='empty';li.textContent='Inga rundor än. Ät några äpplen och bli först på listan.';el.append(li);return}
 let marked=false;L.slice(0,10).forEach((r,i)=>{const li=document.createElement('li');if(me&&!marked&&r.n===me.n&&r.a===me.a&&Math.abs(r.t-me.t)<.05){li.className='me';marked=true}
  [['r',i+1],['n',r.n],['a',r.a],['t',fmt(r.t)],['d',r.d]].forEach(([c,v])=>{const sp=document.createElement('span');sp.className=c;sp.textContent=v;li.append(sp)});el.append(li)})}
renderHS(document.getElementById('hs'));
function showWin(t,a,all){document.getElementById('wh').textContent=all?'25 äpplen uppätna!':'Rundan är slut';
 document.getElementById('wa').textContent=a;document.getElementById('wt').textContent=fmt(t);
 const nm=document.getElementById('nm');try{nm.value=localStorage.getItem('elkName')||''}catch(e){}
 renderHS(document.getElementById('hs2'));document.getElementById('win').classList.add('on');let busy=false;
 const save=async()=>{if(busy)return;busy=true;const n=(nm.value.trim()||'Anonym älg').slice(0,16);const rec={n,a,t:Math.round(t*10)/10,d:dstr(new Date())};
  const L=loadLocal();L.push(rec);L.sort(rank);try{localStorage.setItem('elkHS',JSON.stringify(L.slice(0,10)));localStorage.setItem('elkName',n)}catch(e){}
  if(SB_URL){try{await fetch(SB_URL+'/rest/v1/scores',{method:'POST',headers:{...SBH,Prefer:'return=minimal'},body:JSON.stringify({name:n,apples:a,time_s:rec.t})})}catch(e){}}
  document.getElementById('saveBox').style.display='none';renderHS(document.getElementById('hs2'),rec)};
 document.getElementById('save').onclick=save;nm.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')save()};nm.onkeyup=e=>e.stopPropagation()}
document.getElementById('again').addEventListener('click',()=>location.reload());
window.showWin=showWin;window.fmt=fmt;
}
