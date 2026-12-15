/* Lojinha do Perigo — catálogo e vendas ligados à planilha do Google.
   Dados via js/api.js (window.LojinhaRT): planilha, fotos, imagens e downloads passam pelas rotas /api. */
{
const rt=window.LojinhaRT||{use:async()=>null};
const GS='Google Sheets';
let SHEET_URL='#';
const DEF_QR=location.origin+'/';
const DEF_LOGO='assets/logo-lojinha.png';
const PAYS=['Pix','Dinheiro','Cartão de crédito','Crediário da loja'];
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const brl=n=>'R$ '+Number(n||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
const num=s=>{if(typeof s==='number')return s;s=String(s??'').trim().replace(/[^\d,.-]/g,'');if(!s)return NaN;if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');const n=parseFloat(s);return isFinite(n)?n:NaN};
const pad=n=>String(n).padStart(2,'0');
const isoToday=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
const isoToBr=s=>{const [y,m,d]=String(s).split('-');return d&&m&&y?`${d}/${m}/${y}`:''};
const brToDate=s=>{const m=String(s).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);return m?new Date(+m[3],+m[2]-1,+m[1]):null};
const addMonths=(iso,k)=>{const [y,m,d]=iso.split('-').map(Number);const t=new Date(y,m-1+k,1);const last=new Date(t.getFullYear(),t.getMonth()+1,0).getDate();t.setDate(Math.min(d,last));return t.getFullYear()+'-'+pad(t.getMonth()+1)+'-'+pad(t.getDate())};
const colL=n=>{let s='';while(n){const r=(n-1)%26;s=String.fromCharCode(65+r)+s;n=Math.floor((n-1)/26)}return s};

let mcp=null,db=null,assets=null;
let vit=false;try{vit=localStorage.getItem('lp-vit')==='1'}catch(e){}
let clientes=[],msgCtx=null,cxCtx=null,stockRows={},edCur=null;
const digits=s=>String(s??'').replace(/\D/g,'');
function payload(res){let p=res&&res.payload;if(typeof p==='string'){try{p=JSON.parse(p)}catch(e){}}if(p&&p.content&&!Array.isArray(p.content))p=p.content;return p||{}}
let items=[],stock={},sales=[],rate={p2:.10,p3:.15,p4:.25},rateRows={},fotos={},appCfg={},cur=null,payCtx=null;
const st={q:'',brand:'',tipo:'',sort:'marca',vq:'',vf:''};
try{const s=JSON.parse(localStorage.getItem('lp-ui')||'{}');if(s.sort)st.sort=s.sort}catch(e){}
$('#sort').value=st.sort;
$('#pEdit').href=SHEET_URL;$('#cSheet').href=SHEET_URL;
rt.info&&rt.info().then(i=>{SHEET_URL='https://docs.google.com/spreadsheets/d/'+i.sid+'/edit';$('#pEdit').href=SHEET_URL;$('#cSheet').href=SHEET_URL}).catch(()=>{});

function toast(t){const e=$('#toast');e.textContent=t;e.style.display='block';clearTimeout(toast.t);toast.t=setTimeout(()=>e.style.display='none',2800)}
function mcpMsg(e){
  const c=e&&e.code;
  if(c==='unauthorized')return 'Senha incorreta. Recarregue a página e tente de novo.';
  if(c==='server_unavailable')return 'A planilha não respondeu agora'+(e.message?' ('+e.message+')':'')+'. Tente de novo em instantes.';
  return 'Não foi possível falar com a planilha'+(e&&e.message?': '+e.message:'.');
}
function vals(res){let p=res&&res.payload;if(typeof p==='string'){try{p=JSON.parse(p)}catch(e){}}if(p&&p.content&&!Array.isArray(p.content))p=p.content;return (p&&p.values)||[]}
async function getV(range){return vals(await mcp.callTool(GS,'get_values',{range},{cache:false}))}
async function setV(range,values){return mcp.callTool(GS,'update_values',{range,values})}

/* ---------- catalog ---------- */
function photo(p){const f=fotos[p.sku];return f&&/^(\/_blob\/|https:\/\/)/.test(String(f.img))?f.img:(/^https:\/\//.test(p.img||'')?p.img:'')}
function thumb(p){
  const u=photo(p);if(u)return `<img src="${esc(u)}" alt="" loading="lazy">`;
  const ini=String(p.marca||'?').split(/\s+/).map(w=>w[0]).join('').slice(0,2).toUpperCase();
  return `<div class="ini">${esc(ini)}<small>${esc(p.tipo)}</small></div>`;
}
// Valores parcelados vêm das colunas do Catálogo (Valor em 2x, 3x, A partir de 4x); se faltar, calcula pelo acréscimo
const pv=(p,v,k)=>isFinite(v)&&v>0?v:Math.round(p.preco*(1+rate[k])*100)/100;
const opts=p=>[['vista','À vista',p.preco,1],['2x','2x',pv(p,p.v2,'p2'),2],['3x','3x',pv(p,p.v3,'p3'),3],['4x','4x ou mais',pv(p,p.v4,'p4'),4]];
function stockOf(p){const s=stock[p.sku];return s==null||!isFinite(s)?null:s}
const indisp=p=>{const s=stockOf(p);return s!=null&&s<=0};
function filtered(){
  const w=norm(st.q).split(/\s+/).filter(Boolean);
  let v=items.filter(p=>!(vit&&(indisp(p)||p.semPreco||!p.ativo))&&(st.tipo==='__off'?!p.ativo:p.ativo&&(!st.tipo||p.tipo===st.tipo))&&(!st.brand||p.marca===st.brand)&&w.every(x=>p._h.includes(x)));
  const by=(a,b)=>a.marca.localeCompare(b.marca,'pt-BR')||a.linha.localeCompare(b.linha,'pt-BR');
  const f={menor:(a,b)=>a.preco-b.preco||by(a,b),maior:(a,b)=>b.preco-a.preco||by(a,b),estoque:(a,b)=>(stockOf(b)??-1)-(stockOf(a)??-1)||by(a,b)}[st.sort]||by;
  return v.sort((a,b)=>(indisp(a)-indisp(b))||f(a,b));
}
function renderCat(){
  const v=filtered();
  $('#list').innerHTML=v.map(p=>{
    const s=stockOf(p),o=opts(p);
    return `<button class="card${s!=null&&s<=0?' off':''}" type="button" data-sku="${esc(p.sku)}"><div class="ph">${thumb(p)}${s==null?'':`<span class="stk${s<=0?' z':''}">${s<=0?'Indisponível':s+' em estoque'}</span>`}</div>
    <div class="bd"><span class="mk">${esc(p.marca)}</span><span class="nm">${esc(p.linha)}</span><span class="tp">${esc(p.tipo)}${p.publico?' · '+esc(p.publico):''}</span>
    ${p.semPreco?'<span class="pr" style="font-size:17px;color:var(--bad)">Preço a definir</span><span class="pc">Confira a Tabela de Preços</span>':`<span class="pr">${brl(p.preco)}</span><span class="pc">${o.slice(1).map(([,k,t])=>`<b>${k==='4x ou mais'?'4x+':k}</b> ${brl(t)}`).join(' · ')}</span>`}</div></button>`}).join('');
  if(items.length){$('#mCat').hidden=!!v.length;$('#mCat').className='msg';$('#mCat').textContent='Nenhum produto encontrado para essa busca.'}
}
function renderFilters(){
  const ts=[...new Set(items.map(p=>p.tipo).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const bs=[...new Set(items.map(p=>p.marca).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  if(st.tipo&&st.tipo!=='__off'&&!ts.includes(st.tipo))st.tipo='';if(st.brand&&!bs.includes(st.brand))st.brand='';
  $('#chips').innerHTML=['',...ts].map(t=>`<button class="chip" type="button" data-t="${esc(t)}" aria-pressed="${t===st.tipo}">${t?esc(t):'Todos'}</button>`).join('')+(items.some(p=>!p.ativo)?`<button class="chip" type="button" data-t="__off" aria-pressed="${st.tipo==='__off'}">Desativados</button>`:'');
  $('#eMarcas').innerHTML=bs.map(b=>`<option value="${esc(b)}">`).join('');$('#eTipos').innerHTML=ts.map(b=>`<option value="${esc(b)}">`).join('');
  $('#eLojas').innerHTML=[...new Set(items.map(p=>p.loja).filter(Boolean))].map(b=>`<option value="${esc(b)}">`).join('');
  $('#brand').innerHTML='<option value="">Todas as marcas</option>'+bs.map(b=>`<option${b===st.brand?' selected':''} value="${esc(b)}">${esc(b)}</option>`).join('');
}
let qT;
$('#q').addEventListener('input',e=>{clearTimeout(qT);$('#clr').hidden=!e.target.value;qT=setTimeout(()=>{st.q=e.target.value;renderCat()},60)});
$('#clr').addEventListener('click',()=>{$('#q').value='';st.q='';$('#clr').hidden=true;renderCat();$('#q').focus()});
$('#brand').addEventListener('change',e=>{st.brand=e.target.value;renderCat()});
$('#sort').addEventListener('change',e=>{st.sort=e.target.value;try{localStorage.setItem('lp-ui',JSON.stringify({sort:st.sort}))}catch(x){}renderCat()});
$('#chips').addEventListener('click',e=>{const b=e.target.closest('.chip');if(!b)return;st.tipo=b.dataset.t;for(const c of document.querySelectorAll('.chip'))c.setAttribute('aria-pressed',c===b);renderCat()});

/* ---------- dialogs ---------- */
const openD=d=>{d.classList.add('on');document.body.style.overflow='hidden'};
const closeD=d=>{d.classList.remove('on');if(!document.querySelector('.dlg.on'))document.body.style.overflow=''};
for(const d of document.querySelectorAll('.dlg'))d.addEventListener('click',e=>{if(e.target===d||e.target.closest('[data-close]'))closeD(d)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){const o=[...document.querySelectorAll('.dlg.on')].pop();if(o)closeD(o)}});

function fillP(p){
  cur=p;
  $('#pT').textContent=`${p.marca} ${p.linha}`;
  $('#pImg').innerHTML=thumb(p);
  const o=opts(p);
  $('#pPr').innerHTML=`<div class="main"><span>À vista</span><b>${brl(p.preco)}</b></div>`+o.slice(1).map(([,k,t,n])=>`<div><span>${k}</span><b>${brl(t)}</b><em>${n}x de ${brl(t/n)}</em></div>`).join('');
  const s=stockOf(p);
  const info=[['SKU',p.sku],['Estoque',s==null?'—':String(s)],['Tipo',p.tipo],['Público',p.publico],['Código',p.codigo],['Cód. fabricante',p.cod],['Loja',p.loja]].filter(x=>x[1]);
  $('#pInfo').innerHTML=info.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
  $('#pPhoto').hidden=!assets||!db;$('#pRm').hidden=!photo(p);
  $('#pWa').href='https://wa.me/?text='+encodeURIComponent(prodTxt(p));
  if(vit)$('#pInfo').innerHTML=[['Tipo',p.tipo],['Público',p.publico]].filter(x=>x[1]).map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
  const off=indisp(p)||!p.ativo;$('#pSell').disabled=off||p.semPreco;$('#pEd').hidden=!mcp;$('#pSell').textContent=off?'Indisponível':'Registrar venda';
}
$('#list').addEventListener('click',e=>{const c=e.target.closest('.card');if(!c)return;const p=items.find(x=>x.sku===c.dataset.sku);if(p){fillP(p);openD($('#dP'))}});

/* photos */
function shrink(file,max){return new Promise((res,rej)=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{const s=Math.min(1,max/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.round(im.width*s);c.height=Math.round(im.height*s);const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);c.toBlob(b=>b?res(b):rej(new Error('blob')),'image/jpeg',.86)};im.onerror=()=>{URL.revokeObjectURL(u);rej(new Error('img'))};im.src=u})}
$('#pFile').addEventListener('change',async e=>{
  const f=e.target.files&&e.target.files[0];e.target.value='';if(!f||!cur)return;
  toast('Enviando foto…');
  try{const b=await shrink(f,1200);const a=await assets.upload(b);const old=fotos[cur.sku]&&fotos[cur.sku].imgId;await db.doc('fotos/'+cur.sku).set({img:a.url,imgId:a.id});if(old)assets.delete(old).catch(()=>{});toast('Foto salva')}
  catch(err){toast(err&&err.code==='unsupported_type'?err.message:'Não foi possível enviar a foto.')}
});
$('#pRm').addEventListener('click',async()=>{const old=fotos[cur.sku]&&fotos[cur.sku].imgId;try{await db.doc('fotos/'+cur.sku).delete();if(old)assets.delete(old).catch(()=>{});toast('Foto removida')}catch(e){toast('Não foi possível remover.')}});

/* ---------- sale ---------- */
function vState(){
  const f=$('#vF'),p=cur;const o=opts(p);
  const pay=(f.querySelector('input[name=pay]:checked')||{}).value||'';
  const parc=pay==='Cartão de crédito'||pay==='Crediário da loja';
  $('#vNL').hidden=!parc;
  const n=parc?Math.max(1,parseInt(f.elements.n.value)||1):1;
  const tierK=n>=4?'4x':n===3?'3x':n===2?'2x':'vista';
  const outro=(f.querySelector('input[name=pm]:checked')||{}).value==='outro';
  const cond=outro?'outro':tierK;
  $('#vOutroL').hidden=!outro;
  const tp=(o.find(x=>x[0]===tierK)||o[0]);
  const tl=$('#vTabL');if(tl)tl.innerHTML=`${tierK==='vista'?'Preço à vista':'Preço em '+(tierK==='4x'?'4x ou mais':tierK)}<small>${brl(tp[2])} / un.</small>`;
  let unit=outro?num(f.elements.outro.value):tp[2];
  const qtd=Math.max(1,parseInt(f.elements.qtd.value)||1);
  const total=isFinite(unit)?Math.round(unit*qtd*100)/100:NaN;
  $('#vDueL').hidden=pay!=='Crediário da loja';
  return {cond,unit,qtd,pay,n,total};
}
function renderDue(){
  const f=$('#vF'),s=vState(),box=$('#vDue');
  if(s.pay!=='Crediário da loja'){box.innerHTML='';return}
  const prev=[...box.querySelectorAll('input')].map(i=>i.value);
  const base=f.elements.data.value||isoToday();
  box.innerHTML=Array.from({length:s.n},(_,i)=>`<label class="fl">Parcela ${i+1}<input type="date" data-i="${i}" value="${esc(prev[i]||addMonths(base,i+1))}" style="height:48px;border-radius:10px;border:1.5px solid var(--line);background:var(--card);padding:0 10px;font-size:16px;color:var(--ink)"></label>`).join('');
}
function renderSum(){
  const s=vState();
  $('#vSum').textContent=isFinite(s.total)?brl(s.total):'—';
  $('#vSumL').textContent=s.n>1&&isFinite(s.total)?`Total · ${s.n}x de ${brl(s.total/s.n)}`:'Total';
  const stk=stockOf(cur);
  $('#vWarn').textContent=stk!=null&&s.qtd>stk?`Atenção: o estoque atual deste produto é ${stk}.`:'';
}
function openSale(p){
  cur=p;const f=$('#vF');f.reset();
  $('#vProd').innerHTML=`<b>${esc(p.marca)}</b> ${esc(p.linha)} · <span style="color:var(--mut)">${esc(p.sku)}</span>`;
  f.elements.data.value=isoToday();f.elements.qtd.value=1;
  $('#vOpts').innerHTML=`<label class="opt"><input type="radio" name="pm" value="tab" checked><span id="vTabL">Preço da tabela</span></label><label class="opt"><input type="radio" name="pm" value="outro"><span>Outro valor<small>combinado com o cliente</small></span></label>`;
  $('#cliList').innerHTML=clientes.map(c=>`<option value="${esc(c.nome)}">${esc(c.tel)}</option>`).join('');$('#vCliInfo').textContent='';
  $('#vPay').innerHTML=PAYS.map((x,i)=>`<label class="opt"><input type="radio" name="pay" value="${esc(x)}"${i===0?' checked':''}><span>${esc(x)}</span></label>`).join('');
  f.elements.n.innerHTML=Array.from({length:10},(_,i)=>`<option value="${i+1}">${i+1}x</option>`).join('');
  $('#vDue').innerHTML='';vState();renderSum();
  closeD($('#dP'));openD($('#dV'));setTimeout(()=>f.elements.cliente.focus(),50);
}
$('#pSell').addEventListener('click',()=>{if(!mcp){toast('Conecte o Google Sheets para registrar vendas.');return}if(cur&&cur.semPreco){toast('Este produto está sem preço na planilha.');return}openSale(cur)});
$('#vF').addEventListener('input',e=>{
  if(e.target.name==='data')for(const i of $('#vDue').querySelectorAll('input'))i.value='';
  if(e.target.name==='cliente'){const c=findCli(e.target.value,'');if(c){$('#vF').elements.tel.value=c.tel;$('#vCliInfo').textContent='Cliente já cadastrado'}else $('#vCliInfo').textContent=e.target.value.trim()?'Novo cliente: será cadastrado ao salvar':''}
  if(['cond','pay','n','data'].includes(e.target.name)||e.target.name==='n')renderDue();
  renderSum();
});
$('#vF').addEventListener('change',e=>{if(e.target.name==='n'||e.target.name==='pay'){renderDue();renderSum()}});
$('#vSave').addEventListener('click',async()=>{
  const f=$('#vF'),s=vState(),cli=f.elements.cliente.value.trim(),data=f.elements.data.value,tel=f.elements.tel.value.trim();
  if(!cli){toast('Informe o nome do cliente.');f.elements.cliente.focus();return}
  if(digits(tel).length<10){toast('Informe o telefone com DDD.');f.elements.tel.focus();return}
  const stk=stockOf(cur);if(stk!=null&&s.qtd>stk){toast(`Só há ${stk} em estoque.`);return}
  if(!data){toast('Informe a data da venda.');return}
  if(!(s.total>0)){toast('Informe um valor válido.');return}
  const due=s.pay==='Crediário da loja'?[...$('#vDue').querySelectorAll('input')].map(i=>isoToBr(i.value)):[];
  if(due.some(d=>!d)){toast('Preencha a data de todas as parcelas.');return}
  const d=new Date(),id='V'+d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())+pad(d.getHours())+pad(d.getMinutes())+pad(d.getSeconds())+'-'+Math.random().toString(36).slice(2,6).toUpperCase();
  const condL=s.cond==='vista'?'À vista':s.cond==='4x'?'4x ou mais':s.cond==='outro'?'Valor combinado':s.cond;
  const row=[id,isoToBr(data),cur.sku,cur.marca,cur.linha,s.qtd,cli,s.pay,condL,s.n,Math.round(s.unit*100)/100,s.total,Math.round(s.total/s.n*100)/100];
  for(let i=0;i<10;i++)row.push(due[i]||'');
  const b=$('#vSave');b.disabled=true;b.textContent='Salvando…';
  try{
    let c=findCli(cli,tel);
    if(!c){c={id:'C'+id.slice(1),nome:cli,tel,cad:isoToBr(isoToday())};await mcp.callTool(GS,'append_values',{range:'Clientes!A1:D1',values:[[c.id,c.nome,c.tel,c.cad]]});clientes.push(c)}
    else if(digits(c.tel)!==digits(tel)&&c.row){await setV(`Clientes!C${c.row}`,[[tel]]);c.tel=tel}
    const res=await mcp.callTool(GS,'append_values',{range:'Vendas!A1:W1',values:[row]});
    const ur=String((payload(res).updates||{}).updatedRange||'');const rn=(ur.match(/![A-Z]+(\d+)/)||[])[1];
    let rr=rn?+rn:0;
    if(!rr){const colA=await getV('Vendas!A1:A3000');rr=colA.findIndex(x=>x[0]===id)+1}
    if(rr>1)await setV(`Vendas!AJ${rr}:AL${rr}`,[[c.id,tel,'Ativa']]);
    closeD($('#dV'));toast('Venda registrada na planilha');
    const so=saleObj([...row,...Array(12).fill(''),c.id,tel,'Ativa'],rr-2);
    openMsg(so);
    loadSales();loadStock();
  }catch(e){toast(e&&e.code==='server_unavailable'||e&&e.code==='upstream_error'?'Não deu para confirmar se a venda foi salva. Confira em Vendas antes de tentar de novo.':mcpMsg(e))}
  b.disabled=false;b.textContent='Salvar venda';
});

/* ---------- sales view ---------- */
function saleObj(r,i){
  const g=k=>r[k]??'';
  const n=parseInt(g(9))||1,o={row:i+2,id:g(0),data:g(1),sku:g(2),marca:g(3),prod:g(4),qtd:num(g(5))||0,cli:g(6),pay:g(7),cond:g(8),n,unit:num(g(10)),total:num(g(11)),vp:num(g(12)),parc:[]};
  for(let k=0;k<n&&k<10;k++)o.parc.push({k,venc:g(13+k),pago:g(23+k)});
  o.cliId=g(35);o.tel=g(36);o.status=g(37)||'Ativa';o.cx=o.status==='Cancelada';
  o.aberto=!o.cx&&o.pay==='Crediário da loja'?o.parc.filter(p=>!p.pago).length*(o.vp||0):0;
  o._h=norm([o.cli,o.marca,o.prod,o.sku,o.pay,o.id,o.tel].join(' '));
  return o;
}
function renderSales(){
  const w=norm(st.vq).split(/\s+/).filter(Boolean);
  const v=sales.filter(s=>w.every(x=>s._h.includes(x))&&(!st.vf||(st.vf==='aberto'?s.aberto>0:s.pay===st.vf))).slice().reverse();
  const ok=sales.filter(s=>!s.cx);
  const tot=ok.reduce((a,s)=>a+(s.total||0),0),ab=ok.reduce((a,s)=>a+s.aberto,0),q=ok.reduce((a,s)=>a+s.qtd,0);
  $('#kpis').innerHTML=`<div class="kpi"><span>Total vendido</span><b>${brl(tot)}</b></div><div class="kpi k2"><span>Itens vendidos</span><b>${q}</b></div><div class="kpi k3"><span>A receber no crediário</span><b>${brl(ab)}</b></div>`;
  const today=new Date();today.setHours(0,0,0,0);
  $('#tVen tbody').innerHTML=v.map(s=>`<tr${s.cx?' class="cx"':''}>
    <td data-l="Data">${esc(s.data)}${s.cx?'<br><span class="tag x">Cancelada</span>':''}</td><td data-l="Cliente"><b>${esc(s.cli)}</b>${s.tel?`<br><span style="color:var(--mut);font-size:13px">${esc(s.tel)}</span>`:''}</td>
    <td data-l="Produto">${esc(s.marca)} ${esc(s.prod)}<br><span class="tag">${esc(s.sku)}</span></td>
    <td data-l="Qtd" class="n">${esc(s.qtd)}</td><td data-l="Valor" class="n">${brl(s.total)}${s.n>1?`<br><span style="font-weight:500;color:var(--mut);font-size:13px">${s.n}x ${brl(s.vp)}</span>`:''}</td>
    <td data-l="Pagamento">${esc(s.pay)}<br><span class="tag">${esc(s.cond)}</span></td>
    <td data-l="Parcelas">${s.pay==='Crediário da loja'?`<div class="pp">${s.parc.map(p=>{const d=brToDate(p.venc);const late=!p.pago&&d&&d<today;return `<button type="button" class="pq${p.pago?' ok':late?' late':''}" data-id="${esc(s.id)}" data-k="${p.k}">${p.k+1}ª ${p.pago?'paga':esc(p.venc.slice(0,5))}</button>`}).join('')}</div>`:''}</td>
    <td data-l="Ações">${s.cx?'':`<div class="acts"><button type="button" class="pq ok act" data-a="msg" data-id="${esc(s.id)}">Enviar mensagem</button><button type="button" class="pq late act" data-a="cx" data-id="${esc(s.id)}">Cancelar</button></div>`}</td></tr>`).join('');
  $('#mVen').hidden=!!v.length;$('#mVen').className='msg';$('#mVen').textContent=sales.length?'Nenhuma venda encontrada.':'Nenhuma venda registrada ainda. Abra um produto no catálogo e toque em “Registrar venda”.';
}
$('#vq').addEventListener('input',e=>{st.vq=e.target.value;renderSales()});
$('#vf').addEventListener('change',e=>{st.vf=e.target.value;renderSales()});
$('#tVen').addEventListener('click',e=>{
  const a=e.target.closest('.act');
  if(a){const s=sales.find(x=>x.id===a.dataset.id);if(!s)return;if(a.dataset.a==='msg')openMsg(s);else{cxCtx=s;$('#xTx').textContent=`${s.cli} · ${s.marca} ${s.prod} · ${brl(s.total)} · ${s.data}`;openD($('#dX'))}return}
  const b=e.target.closest('.pq');if(!b)return;
  const s=sales.find(x=>x.id===b.dataset.id);if(!s)return;const p=s.parc[+b.dataset.k];
  payCtx={s,p};
  $('#payT').textContent=`Parcela ${p.k+1} de ${s.n}`;
  $('#payTx').textContent=`${s.cli} · ${s.marca} ${s.prod} · ${brl(s.vp)} · vence ${p.venc||'—'}${p.pago?' · paga em '+p.pago:''}`;
  $('#payOk').hidden=!!p.pago;$('#payUndo').hidden=!p.pago;openD($('#dPay'));
});
async function setPaid(v){
  const {s,p}=payCtx;const c=colL(24+p.k);
  try{
    const chk=await getV(`Vendas!A${s.row}`);
    if(!chk[0]||chk[0][0]!==s.id){toast('A planilha mudou. Atualizando a lista…');loadSales();closeD($('#dPay'));return}
    await setV(`Vendas!${c}${s.row}`,[[v]]);closeD($('#dPay'));toast(v?'Parcela marcada como paga':'Pagamento desfeito');loadSales();
  }catch(e){toast(mcpMsg(e))}
}
$('#payOk').addEventListener('click',()=>{const d=new Date();setPaid(`${pad(d.getDate())}/${pad(d.getMonth()+1)}/${d.getFullYear()}`)});
$('#payUndo').addEventListener('click',()=>setPaid(''));

/* ---------- vitrine e catálogo em imagens ---------- */
function prodTxt(p){const o=opts(p);return `*${p.marca} ${p.linha}*${p.publico?' ('+p.publico+')':''}\nÀ vista: ${brl(p.preco)}\n2x de ${brl(o[1][2]/2)}\n3x de ${brl(o[2][2]/3)}\n4x de ${brl(o[3][2]/4)}`}
function setVit(on){vit=on;document.documentElement.classList.toggle('vit',on);$('#bVit').setAttribute('aria-pressed',on);$('#bVit').textContent=on?'Sair da vitrine':'Vitrine';try{localStorage.setItem('lp-vit',on?'1':'0')}catch(e){}if(on&&location.hash==='#vendas'){location.hash='catalogo';route()}renderCat()}
$('#bVit').addEventListener('click',()=>setVit(!vit));
let gFiles=[];
const loadImg=u=>new Promise(r=>{if(!u)return r(null);const im=new Image();im.crossOrigin='anonymous';im.onload=()=>r(im);im.onerror=()=>r(null);im.src=u});
function wrap(x,t,maxW,maxL){const w=String(t).split(/\s+/),L=[];let l='';for(const s of w){const n=l?l+' '+s:s;if(x.measureText(n).width>maxW&&l){L.push(l);l=s}else l=n}if(l)L.push(l);if(L.length>maxL){L.length=maxL;L[maxL-1]=L[maxL-1].replace(/\s*\S*$/,'')+'…'}return L}
function rr(x,X,Y,W,H,r){x.beginPath();x.roundRect?x.roundRect(X,Y,W,H,r):x.rect(X,Y,W,H)}
async function drawPage(list,pg,tot,tit,parc,logo){
  const W=1080,H=1600,c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');const F='Manrope,system-ui,sans-serif';
  x.fillStyle='#0b0d13';x.fillRect(0,0,W,H);
  x.fillStyle='#07080c';x.fillRect(0,0,W,170);x.fillStyle='#22d3ee';x.fillRect(0,170,W,6);x.fillStyle='#ffc93c';x.fillRect(0,176,W,4);
  let tx=48;if(logo){x.save();rr(x,40,35,100,100,18);x.clip();x.fillStyle='#fff';x.fillRect(40,35,100,100);x.drawImage(logo,40,35,100,100);x.restore();tx=170}
  x.fillStyle='#fff';x.font=`italic 60px 'Lilita One',${F}`;x.fillText(tit.toUpperCase(),tx,100);
  const d=new Date();x.fillStyle='#ffc93c';x.font=`600 26px ${F}`;x.fillText(`Preços válidos em ${pad(d.getDate())}/${pad(d.getMonth()+1)}/${d.getFullYear()} · sujeito a disponibilidade`,tx,142);
  const cw=(W-48*2-24)/2,ch=(H-210-80-3*20)/4;
  for(let i=0;i<list.length;i++){
    const p=list[i],X=48+(i%2)*(cw+24),Y=200+Math.floor(i/2)*(ch+20);
    x.fillStyle='#151824';rr(x,X,Y,cw,ch,22);x.fill();x.strokeStyle='rgba(34,211,238,.35)';x.lineWidth=2;x.stroke();
    const S=ch-24,ix=X+12,iy=Y+12;
    const im=await loadImg(photo(p));
    x.save();rr(x,ix,iy,S,S,16);x.clip();
    if(im){x.fillStyle='#fff';x.fillRect(ix,iy,S,S);const k=Math.min(S/im.width,S/im.height),w=im.width*k,h=im.height*k;x.drawImage(im,ix+(S-w)/2,iy+(S-h)/2,w,h)}
    else{x.fillStyle='#07080c';x.fillRect(ix,iy,S,S);x.fillStyle='#22d3ee';x.font=`800 64px ${F}`;x.textAlign='center';x.fillText(String(p.marca||'?').split(/\s+/).map(w=>w[0]).join('').slice(0,2).toUpperCase(),ix+S/2,iy+S/2+22);x.textAlign='left'}
    x.restore();
    const tx2=ix+S+18,tw=X+cw-tx2-14;
    x.fillStyle='#22d3ee';x.font=`700 24px ${F}`;x.fillText(wrap(x,p.marca,tw,1)[0],tx2,Y+48);
    x.fillStyle='#ffffff';x.font=`700 27px ${F}`;wrap(x,p.linha,tw,3).forEach((l,j)=>x.fillText(l,tx2,Y+86+j*33));
    x.fillStyle='#ffc93c';x.font=`800 38px ${F}`;x.fillText(brl(p.preco),tx2,Y+ch-(parc?58:26));
    if(parc){x.fillStyle='#9aa3b5';x.font=`600 22px ${F}`;x.fillText(`ou 4x de ${brl(opts(p)[3][2]/4)}`,tx2,Y+ch-24)}
  }
  x.fillStyle='#9aa3b5';x.font=`600 24px ${F}`;x.textAlign='center';x.fillText(`Página ${pg} de ${tot}`,W/2,H-34);x.textAlign='left';
  return new Promise(r=>c.toBlob(b=>r(b),'image/jpeg',.9));
}
$('#bGen').addEventListener('click',()=>{$('#gPrev').innerHTML='';$('#gAct').hidden=true;gFiles=[];openD($('#dG'))});
$('#gRun').addEventListener('click',async()=>{
  const f=$('#gF'),b=$('#gRun');
  const base=f.elements.esc.value==='tela'?filtered():items.slice().sort((a,b)=>a.marca.localeCompare(b.marca,'pt-BR')||a.linha.localeCompare(b.linha,'pt-BR'));
  const list=base.filter(p=>p.ativo&&!p.semPreco&&!indisp(p));
  if(!list.length){toast('Nenhum produto disponível para gerar.');return}
  b.disabled=true;b.textContent='Gerando…';$('#gPrev').innerHTML='';gFiles=[];
  try{
    await document.fonts.ready;const logo=await loadImg(appCfg.logo||DEF_LOGO);
    const tot=Math.ceil(list.length/8),tit=f.elements.tit.value.trim()||'Catálogo';
    for(let i=0;i<tot;i++){const bl=await drawPage(list.slice(i*8,i*8+8),i+1,tot,tit,f.elements.parc.checked,logo);if(!bl)throw new Error('img');const fl=new File([bl],`catalogo-${i+1}.jpg`,{type:'image/jpeg'});gFiles.push(fl);$('#gPrev').insertAdjacentHTML('beforeend',`<img alt="Página ${i+1}" src="${URL.createObjectURL(bl)}">`)}
    $('#gAct').hidden=false;$('#gShare').hidden=!(navigator.canShare&&navigator.canShare({files:gFiles}));
    toast(`${tot} imagem(ns) com ${list.length} produtos`);
  }catch(e){toast('Não foi possível gerar as imagens.')}
  b.disabled=false;b.textContent='Gerar imagens';
});
$('#gShare').addEventListener('click',async()=>{try{await navigator.share({files:gFiles,title:'Catálogo'})}catch(e){if(e&&e.name!=='AbortError')toast('Não foi possível compartilhar. Use Baixar imagens.')}});
let dls=null;rt.use('downloads').then(d=>{dls=d;$('#gDown').hidden=!d});$('#gDown').hidden=true;
$('#gDown').addEventListener('click',async()=>{if(!dls)return;for(const fl of gFiles){try{await dls.save({filename:fl.name,data:fl})}catch(e){toast('Download cancelado ou não permitido.');break}}});
setVit(vit);

/* ---------- cadastro de produtos ---------- */
const TP="'Tabela de Preços'";
async function setF(range,formulas){return mcp.callTool(GS,'update_formulas',{range,formulas})}
async function appendRow(range,row){const res=await mcp.callTool(GS,'append_values',{range,values:[row]});const ur=String((payload(res).updates||{}).updatedRange||'');const m=ur.match(/![A-Z]+(\d+)/);if(!m)throw {message:'não consegui confirmar a linha gravada'};return +m[1]}
function openEd(p){
  if(!mcp){toast('Conecte o Google Sheets para cadastrar produtos.');return}
  edCur=p||null;const f=$('#eF');f.reset();
  $('#eT').textContent=p?'Editar produto':'Novo produto';
  if(p){for(const k of ['marca','tipo','linha','publico','cod','loja'])f.elements[k].value=p[k]||'';f.elements.preco.value=p.semPreco?'':String(p.preco).replace('.',',');const s=stockOf(p);f.elements.qtd.value=s==null?0:s}
  else f.elements.qtd.value=1;
  $('#eOff').hidden=!p;$('#eOff').textContent=p&&!p.ativo?'Reativar':'Desativar';$('#eOff').className=p&&!p.ativo?'btn p':'btn d';
  $('#eNote').textContent=p?`SKU ${p.sku}. Desativar tira o produto do catálogo sem apagar o histórico de vendas.`:'O SKU é criado automaticamente. Os valores em 2x, 3x e 4x são calculados pela planilha.';
  closeD($('#dP'));openD($('#dE'));setTimeout(()=>f.elements.marca.focus(),50);
}
async function priceRow(orig){const rows=await getV(TP+'!B1:B1000');const i=rows.findIndex(r=>String(r[0]||'').trim()===orig.trim());return i>=0?i+1:0}
async function newPriceRow(loja,orig,preco){const r=await appendRow(TP+'!A1:C1',[loja,orig,preco]);await setF(`${TP}!D${r}:F${r}`,[[`=ROUNDUP(C${r}*(1+$I$2))/2`,`=ROUNDUP(C${r}*(1+$I$3))/3`,`=ROUNDUP(C${r}*(1+$I$4))/4`]]);return r}
async function newStockRow(sku,qtd){const r=await appendRow('Estoque!A1:A1',[sku]);await setF(`Estoque!B${r}:C${r}`,[[`=XLOOKUP(A${r};'Catálogo'!A:A;'Catálogo'!B:B;"")`,`=XLOOKUP(A${r};'Catálogo'!A:A;'Catálogo'!D:D;"")`]]);await setV(`Estoque!D${r}:E${r}`,[[qtd,0]]);await setF(`Estoque!F${r}:G${r}`,[[`=SUMIFS(Vendas!F:F;Vendas!C:C;A${r};Vendas!AL:AL;"<>Cancelada")`,`=D${r}+E${r}-F${r}`]])}
$('#eSave').addEventListener('click',async()=>{
  const f=$('#eF'),v=k=>f.elements[k].value.trim();
  const marca=v('marca'),linha=v('linha'),preco=num(v('preco')),qtd=parseInt(v('qtd'));
  if(!marca||!linha){toast('Informe marca e nome do produto.');return}
  if(!(preco>0)){toast('Informe o preço à vista.');f.elements.preco.focus();return}
  if(!(qtd>=0)){toast('Informe a quantidade em estoque.');return}
  const b=$('#eSave');b.disabled=true;b.textContent='Salvando…';
  const data=[marca,v('tipo'),linha,v('publico'),v('cod'),v('loja')];
  try{
    if(!edCur){
      const ns=items.map(p=>+((String(p.sku).match(/^PY-(\d+)$/)||[])[1]||0));const sku='PY-'+String(Math.max(0,...ns)+1).padStart(3,'0');
      const orig=`${marca} ${linha}`;
      if(!(await priceRow(orig)))await newPriceRow(v('loja'),orig,preco);
      const r=await appendRow("'Catálogo'!A1:H1",[sku,...data,orig]);
      await setF(`'Catálogo'!J${r}:M${r}`,[[`=XLOOKUP(H${r};${TP}!B:B;${TP}!C:C)`,`=J${r}*(1+XLOOKUP("2x";${TP}!H:H;${TP}!I:I))`,`=J${r}*(1+XLOOKUP("3x";${TP}!H:H;${TP}!I:I))`,`=J${r}*(1+XLOOKUP("4x ou mais";${TP}!H:H;${TP}!I:I))`]]);
      await setV(`'Catálogo'!O${r}`,[['S']]);
      await newStockRow(sku,qtd);
      toast('Produto cadastrado');
    }else{
      const p=edCur;
      await setV(`'Catálogo'!B${p.row}:G${p.row}`,[data]);
      if(p.preco!==preco||p.semPreco){const orig=p.orig||`${marca} ${linha}`;if(!p.orig)await setV(`'Catálogo'!H${p.row}`,[[orig]]);const tr=await priceRow(orig);if(tr)await setV(`${TP}!C${tr}`,[[preco]]);else await newPriceRow(v('loja'),orig,preco)}
      const sr=stockRows[p.sku],atual=stockOf(p);
      if(!sr)await newStockRow(p.sku,qtd);
      else if(qtd!==atual)await setV(`Estoque!E${sr.row}`,[[qtd-sr.d+sr.f]]);
      toast('Produto atualizado');
    }
    closeD($('#dE'));await loadCatalog();await loadStock();
  }catch(e){toast(mcpMsg(e))}
  b.disabled=false;b.textContent='Salvar produto';
});
$('#eOff').addEventListener('click',async()=>{
  const p=edCur;if(!p)return;const b=$('#eOff');b.disabled=true;
  try{await setV(`'Catálogo'!O${p.row}`,[[p.ativo?'N':'S']]);closeD($('#dE'));toast(p.ativo?'Produto desativado':'Produto reativado');await loadCatalog()}
  catch(e){toast(mcpMsg(e))}
  b.disabled=false;
});
$('#bNew').addEventListener('click',()=>openEd(null));
$('#pEd').addEventListener('click',()=>openEd(cur));

/* ---------- clientes, mensagem e cancelamento ---------- */
function findCli(nome,tel){const t=digits(tel),n=norm(nome).trim();return (t.length>=10&&clientes.find(c=>digits(c.tel)===t))||(n&&clientes.find(c=>norm(c.nome).trim()===n))||null}
async function loadClientes(){const rows=await getV('Clientes!A2:D3000');clientes=rows.map((r,i)=>({row:i+2,id:r[0]||'',nome:r[1]||'',tel:r[2]||'',cad:r[3]||''})).filter(c=>c.nome)}
function payTxt(s){if(s.pay==='Crediário da loja')return 'Parcelado direto com a loja';if(s.pay==='Cartão de crédito')return s.n>1?`Cartão de crédito em ${s.n}x`:'Cartão de crédito à vista';return s.pay}
function buildMsg(s){
  const nome=String(s.cli).trim().split(/\s+/)[0]||'';
  const L=[`Olá${nome?', '+nome:''}! Esperamos que esteja bem.`,'','Agradecemos a sua compra na *Lojinha do Perigo*.','','*Compra:*',`Produto: ${s.marca} ${s.prod}${s.qtd>1?` (${s.qtd} unidades)`:''}`,`Data: ${s.data}`,`Valor total: ${brl(s.total)}`,`Forma de pagamento: ${payTxt(s)}`];
  if(s.n>1)L.push(`${s.n}x parcelas de ${brl(s.vp)}`);
  if(s.pay==='Crediário da loja'&&s.parc.length){L.push('');for(const p of s.parc)L.push(`Parcela ${p.k+1} – vence ${p.venc||'—'}`,`${brl(s.vp)} (${p.pago?'Pago':'Pendente'})`,'')}
  else L.push('');
  L.push('Qualquer dúvida, estamos à disposição!');
  return L.join('\n');
}
function waNum(t){let d=digits(t);if(d.length===10||d.length===11)d='55'+d;return d}
function updWa(){const d=waNum(msgCtx&&msgCtx.tel);$('#mWa').href=(d?'https://wa.me/'+d:'https://wa.me/')+'?text='+encodeURIComponent($('#mTx').value)}
function openMsg(s){
  msgCtx=s;const c=s.tel?null:clientes.find(x=>x.id===s.cliId||norm(x.nome)===norm(s.cli));if(c)msgCtx={...s,tel:c.tel};
  $('#mTo').textContent=msgCtx.tel?`Para ${s.cli} · ${msgCtx.tel}`:`${s.cli} não tem telefone cadastrado: o WhatsApp vai pedir para escolher o contato.`;
  $('#mTx').value=buildMsg(s);updWa();openD($('#dM'));
}
$('#mTx').addEventListener('input',updWa);
$('#mCopy').addEventListener('click',()=>{navigator.clipboard.writeText($('#mTx').value).then(()=>toast('Texto copiado'),()=>toast('Não foi possível copiar.'))});
$('#xOk').addEventListener('click',async()=>{
  const s=cxCtx;if(!s)return;const b=$('#xOk');b.disabled=true;
  try{const chk=await getV(`Vendas!A${s.row}`);if(!chk[0]||chk[0][0]!==s.id){toast('A planilha mudou. Atualizando a lista…');loadSales();closeD($('#dX'));b.disabled=false;return}
    await setV(`Vendas!AL${s.row}`,[['Cancelada']]);closeD($('#dX'));toast('Venda cancelada e estoque devolvido');loadSales();loadStock()}
  catch(e){toast(mcpMsg(e))}
  b.disabled=false;
});

/* ---------- routing ---------- */
function route(){
  const v=location.hash==='#vendas'?'vendas':'catalogo';
  $('#vCat').hidden=v!=='catalogo';$('#barCat').hidden=v!=='catalogo';$('#vVen').hidden=v!=='vendas';
  for(const b of document.querySelectorAll('[data-go]'))b.setAttribute('aria-current',b.dataset.go===v?'page':'false');
}
for(const b of document.querySelectorAll('[data-go]'))b.addEventListener('click',()=>{location.hash=b.dataset.go==='vendas'?'vendas':'catalogo';route();window.scrollTo(0,0)});
addEventListener('hashchange',route);route();

/* ---------- QR & settings ---------- */
const qrUrl=()=>appCfg.qrUrl&&/^https:\/\//.test(appCfg.qrUrl)?appCfg.qrUrl:DEF_QR;
$('#bQr').addEventListener('click',()=>{
  const u=qrUrl();
  if(window.qrcode){const q=qrcode(0,'M');q.addData(u);q.make();$('#qrBox').innerHTML=q.createSvgTag({cellSize:6,margin:2,scalable:true})}else $('#qrBox').textContent='Não foi possível gerar o QR agora.';
  $('#qUrl').textContent=u;$('#qWa').href='https://wa.me/?text='+encodeURIComponent('Confira nosso catálogo: '+u);openD($('#dQ'));
});
$('#qCopy').addEventListener('click',()=>{navigator.clipboard.writeText(qrUrl()).then(()=>toast('Link copiado'),()=>toast('Não foi possível copiar.'))});
function renderLogo(){const l=appCfg.logo;$('#logo').innerHTML=l&&String(l).startsWith('/_blob/')?`<img src="${esc(l)}" alt="">`:`<img src="${DEF_LOGO}" alt="">`;$('#cLogoRm').hidden=!l}
$('#bCfg').addEventListener('click',()=>{
  const f=$('#cF');for(const k of ['p2','p3','p4'])f.elements[k].value=String(+(rate[k]*100).toFixed(2)).replace('.',',');
  f.elements.qr.value=qrUrl();$('#cLogoRow').hidden=!assets||!db;renderLogo();openD($('#dC'));
});
$('#cLogo').addEventListener('change',async e=>{
  const f=e.target.files&&e.target.files[0];e.target.value='';if(!f)return;toast('Enviando logomarca…');
  try{const b=f.type==='image/svg+xml'||f.type==='image/png'?f:await shrink(f,800);const a=await assets.upload(b);const old=appCfg.logoId;await db.doc('config/app').set({...appCfg,logo:a.url,logoId:a.id});if(old)assets.delete(old).catch(()=>{});toast('Logomarca salva')}
  catch(err){toast(err&&err.code==='unsupported_type'?err.message:'Não foi possível enviar a logomarca.')}
});
$('#cLogoRm').addEventListener('click',async()=>{const old=appCfg.logoId;try{await db.doc('config/app').set({...appCfg,logo:'',logoId:''});if(old)assets.delete(old).catch(()=>{});toast('Logomarca removida')}catch(e){toast('Não foi possível remover.')}});
$('#cSave').addEventListener('click',async()=>{
  const f=$('#cF'),nr={};for(const k of ['p2','p3','p4']){const n=num(f.elements[k].value);if(!(n>=0)){toast('Use só números nos percentuais, ex.: 10');return}nr[k]=n/100}
  const q=f.elements.qr.value.trim();if(q&&!/^https:\/\//.test(q)){toast('O link do QR precisa começar com https://');return}
  const b=$('#cSave');b.disabled=true;
  try{
    if(db&&q!==(appCfg.qrUrl||'')&&!(q===DEF_QR&&!appCfg.qrUrl))await db.doc('config/app').set({...appCfg,qrUrl:q});
    const ch=['p2','p3','p4'].filter(k=>Math.abs(nr[k]-rate[k])>1e-9);
    if(ch.length){
      if(!mcp)throw {code:'server_not_connected'};
      for(const k of ch){const r=rateRows[k];if(!r)throw {message:'não achei o quadro de acréscimos na Tabela de Preços'};await setV(`'Tabela de Preços'!I${r}`,[[+nr[k].toFixed(4)]])}
      await loadRates();await loadCatalog();
    }
    closeD($('#dC'));toast('Ajustes salvos');
  }catch(e){toast(mcpMsg(e))}
  b.disabled=false;
});

/* ---------- data loading ---------- */
async function loadCatalog(){
  const all=await getV("'Catálogo'!A1:O1000");
  const H=(all[0]||[]).map(h=>norm(h).trim());
  const ix=(n,def)=>{const i=H.indexOf(norm(n));return i>=0?i:def};
  const C={sku:ix('SKU',0),marca:ix('Marca',1),tipo:ix('Tipo',2),linha:ix('Linha / Nome',3),publico:ix('Público',4),cod:ix('Cód. fabricante',5),loja:ix('Loja',6),codigo:ix('Código',8),orig:ix('Produto original',7),img:ix('Imagem (URL)',13),ativo:ix('Ativo',14),preco:ix('Preço',9),v2:ix('Valor em 2x',10),v3:ix('Valor em 3x',11),v4:ix('A partir de 4x',12)};
  const cell=(r,k)=>{const v=String(r[C[k]]??'').trim();return v.startsWith('#')?'':v};
  items=all.slice(1).map((r,i)=>[r,i+2]).filter(([r])=>cell(r,'sku')&&cell(r,'linha')).map(([r,row])=>{const pr=num(cell(r,'preco'));const p={sku:cell(r,'sku'),marca:cell(r,'marca'),tipo:cell(r,'tipo'),linha:cell(r,'linha'),publico:cell(r,'publico'),cod:cell(r,'cod'),loja:cell(r,'loja'),codigo:cell(r,'codigo'),preco:pr>0?pr:0,semPreco:!(pr>0),v2:num(cell(r,'v2')),v3:num(cell(r,'v3')),v4:num(cell(r,'v4'))};p.row=row;p.ativo=cell(r,'ativo').toUpperCase()!=='N';p.orig=cell(r,'orig');p.img=cell(r,'img');p._h=norm([p.marca,p.linha,p.tipo,p.publico,p.sku,p.cod,p.codigo,p.loja].join(' '));return p});
  renderFilters();renderCat();
}
async function loadStock(){
  const rows=await getV('Estoque!A2:G1000');stock={};stockRows={};rows.forEach((r,i)=>{if(r[0]){stock[r[0]]=num(r[6]);stockRows[r[0]]={row:i+2,d:num(r[3])||0,e:num(r[4])||0,f:num(r[5])||0}}});
  renderCat();
}
async function loadRates(){
  const rows=await getV("'Tabela de Preços'!H1:I300");const m={'2x':'p2','3x':'p3','4x ou mais':'p4'};
  rows.forEach((r,i)=>{const k=m[String(r[0]||'').trim()];if(k){const n=num(r[1]);if(isFinite(n)){rate[k]=String(r[1]).includes('%')||n>1?n/100:n;rateRows[k]=i+1}}});
}
async function loadSales(){
  const rows=await getV('Vendas!A2:AL3000');sales=rows.map(saleObj).filter(s=>s.id);renderSales();
}
let loading=false;
async function loadAll(){
  if(!mcp||loading)return;loading=true;$('#bRef').disabled=true;
  try{
    await Promise.all([loadRates().catch(()=>{}),loadCatalog()]);renderCat();
    await Promise.all([loadClientes().catch(()=>{}),loadStock().catch(()=>{}),loadSales().catch(e=>{$('#mVen').textContent=mcpMsg(e)})]);
    const d=new Date();$('#sub').textContent=`${items.length} produtos · atualizado às ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    if(!items.length){$('#mCat').hidden=false;$('#mCat').textContent='A aba Catálogo está vazia.'}
  }catch(e){
    $('#mCat').hidden=false;$('#mCat').className='msg err';$('#mCat').textContent=mcpMsg(e);$('#sub').textContent='Sem conexão com a planilha';
  }
  loading=false;$('#bRef').disabled=false;
}
$('#bRef').addEventListener('click',loadAll);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&mcp)loadAll()});
setInterval(()=>{if(document.visibilityState==='visible')loadAll()},90000);

(async()=>{
  const t=setTimeout(()=>{if(!items.length){$('#mCat').textContent='A planilha está demorando para responder…'}},10000);
  mcp=await rt.use('mcp');
  if(!mcp){clearTimeout(t);$('#mCat').className='msg err';$('#mCat').textContent='Não foi possível iniciar a conexão com a planilha.';$('#sub').textContent='Sem conexão com a planilha';}
  else{await loadAll();clearTimeout(t)}
})();
(async()=>{
  db=await rt.use('db');if(!db)return;
  rt.use('assets').then(a=>{assets=a});
  db.collection('fotos').onSnapshot(s=>{fotos={};for(const d of s.docs)fotos[d.id]=d.data();renderCat();if(cur&&$('#dP').classList.contains('on'))fillP(cur)},()=>{});
  db.doc('config/app').onSnapshot(s=>{appCfg=s.exists?{...s.data()}:{};renderLogo()},()=>{});
})();
}
