/* HAP HD Fresh Asset Portal — coherent rebuild for schema 01 + 02. */
'use strict';
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => '₹ ' + Number(n || 0).toLocaleString('en-IN',{maximumFractionDigits:2});
const fmt = v => v ? new Date(v).toLocaleDateString('en-IN') : '—';
const config = window.HAP_CONFIG;
let db, me=null, current='overview', currentRows=[], currentTitle='', explicitLogin=false;
const capacities=['VC-350LTR','VC-200LTR Milk','HT-100LTR','HT-200LTR','HT-500LTR','VC-600LTR','GT-625LTR','HT-60LTR','VC-200LTR SLIM','VF-400LTR-WAIVER','VF-550LTR-WAIVER'];
const menu=[
 ['overview','Dashboard Overview','GENERAL'],['balance','HD Search & Balances','GENERAL'],['details','HD Complete Details','GENERAL'],['capacity','Capacity-wise Cooler Summary','GENERAL'],['assets','Asset Tag Details','GENERAL'],['negative','Negative HD Balance Alerts','GENERAL'],
 ['stock','CFA Stock & Request Calculator','SALES'],['requests','My Requests','SALES'],
 ['users','User & Role Management','ADMIN'],['upload','Admin Excel Master Uploads','ADMIN'],['approvals','Admin Approvals & FIFO','ADMIN'],['allocation','Allocation History','ADMIN'],['dispatch','Dispatch Pending & Ageing','ADMIN'],['stockcompare','Stock Upload Comparison','ADMIN'],['risk','Financial Risk Analyzer','ADMIN'],['performance','Approval Performance','ADMIN'],['reports','Management Reports','ADMIN'],['audit','Audit Log','ADMIN']
];
const isAdmin=()=>['main_admin','additional_admin','admin'].includes(me?.role);
const allowed=k=>!['users','upload','approvals','allocation','dispatch','stockcompare','risk','performance','reports','audit'].includes(k)||isAdmin();
const salesOnly=k=>['stock','requests'].includes(k);
function notice(t){$('loginError').textContent=t||'';}
function showAuth(on){
  const signedIn=Boolean(on && me);
  $('login').hidden=signedIn;
  $('app').hidden=!signedIn;
  $('app').style.display=signedIn?'flex':'none';
  if(!signedIn){ $('app').setAttribute('aria-hidden','true'); }
  else { $('app').removeAttribute('aria-hidden'); }
}
function authMode(mode){
  const modes=['loginForm','forgotForm','resetForm'];
  for(const id of modes) $(id).hidden=(id!==mode);
  $('login').hidden=false;
  $('app').hidden=true;
}
function authMessage(id,text){const el=$(id);if(el)el.textContent=text||'';}
async function requestReset(e){
  e.preventDefault();
  const button=$('resetRequestButton');button.disabled=true;
  try{
    const email=$('resetEmail').value.trim();
    const redirectTo=window.location.origin+window.location.pathname;
    const {error}=await db.auth.resetPasswordForEmail(email,{redirectTo});
    if(error)throw error;
    authMessage('forgotMessage','If this email is registered, a password reset link will be sent. Check your inbox and spam folder.');
  }catch(err){authMessage('forgotMessage','Password reset error: '+err.message);}
  finally{button.disabled=false;}
}
async function saveNewPassword(e){
  e.preventDefault();
  const password=$('newPassword').value;
  if(password.length<12){authMessage('resetMessage','Use at least 12 characters.');return;}
  $('savePasswordButton').disabled=true;
  try{
    const {error}=await db.auth.updateUser({password});
    if(error)throw error;
    await db.auth.signOut();
    me=null;showAuth(false);authMode('loginForm');
    notice('Password updated. Sign in with your new password.');
    if(window.location.hash)history.replaceState(null,'',window.location.pathname+window.location.search);
  }catch(err){authMessage('resetMessage','Unable to update password: '+err.message);}
  finally{$('savePasswordButton').disabled=false;}
}
function panel(t,body){return `<section class="panel"><h2>${esc(t)}</h2>${body}</section>`;}
function status(t,error=false){$('content').innerHTML=`<div class="panel ${error?'error-panel':''}">${esc(t)}</div>`;}
async function rows(table,fields='*',limit=250000,modifier=null){const result=[];for(let from=0;from<limit;from+=1000){let q=db.from(table).select(fields).range(from,Math.min(from+999,limit-1));if(modifier)q=modifier(q);const {data,error}=await q;if(error)throw new Error(`${table}: ${error.message}`);result.push(...data);if(data.length<1000)break;}return result;}
async function latestBatch(kind){const {data,error}=await db.from('import_batches').select('id,created_at,row_count').eq('kind',kind).eq('status','complete').order('created_at',{ascending:false}).limit(1).maybeSingle();if(error)throw error;return data;}
async function stockRows(){const batch=await latestBatch('stock');return batch?rows('stock_snapshots','*',250000,q=>q.eq('batch_id',batch.id)):[];}
function kpis(items){return `<div class="kpis">${items.map(([k,v])=>`<div class="kpi"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('')}</div>`;}
function table(data,cols,limit=40){if(!data.length)return '<p class="hint">No records available for your access.</p>';return `<div class="tablewrap"><table><thead><tr>${cols.map(c=>`<th>${esc(c[1])}</th>`).join('')}</tr></thead><tbody>${data.slice(0,limit).map(r=>`<tr>${cols.map(c=>`<td>${esc(r[c[0]])}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="hint">Showing ${Math.min(limit,data.length)} of ${data.length}. Export includes all loaded rows.</p>`;}
function cols(data,preferred=[]){return [...new Set([...preferred,...Object.keys(data[0]||{})])].map(k=>[k,k.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase())]);}
function excelExport(data,title){if(!data.length)return alert('No data to export');if(!window.XLSX)return alert('Excel library unavailable');const w=XLSX.utils.book_new();XLSX.utils.book_append_sheet(w,XLSX.utils.json_to_sheet(data),'Data');XLSX.writeFile(w,`${title.replace(/[^a-z0-9_-]/gi,'_')}_${new Date().toISOString().slice(0,10)}.xlsx`);}
function report(data,title,preferred=[],summary=''){currentRows=data;currentTitle=title;const c=cols(data,preferred);$('content').innerHTML=summary+panel(title,`<div class="toolbar"><input id="search" placeholder="Search any field"><button id="export">Download Excel</button></div><div id="result">${table(data,c)}</div>`);$('search').oninput=()=>{const q=$('search').value.toLowerCase();const filtered=data.filter(r=>Object.values(r).some(v=>String(v??'').toLowerCase().includes(q)));$('result').innerHTML=table(filtered,c);$('export').onclick=()=>excelExport(filtered,title);};$('export').onclick=()=>excelExport(data,title);}
function nav(){let last='';$('nav').innerHTML=menu.filter(([k,g,section])=>allowed(k)&&(!salesOnly(k)||!isAdmin())).map(([k,label,section])=>{let heading=section!==last?`<div class="group-title">${section}</div>`:'';last=section;return heading+`<button type="button" data-menu="${k}" class="${current===k?'active':''}">${esc(label)}</button>`;}).join('');$('nav').querySelectorAll('button').forEach(b=>b.onclick=()=>openPage(b.dataset.menu));}
async function signIn(e){e.preventDefault();const btn=$('signIn');btn.disabled=true;explicitLogin=false;me=null;showAuth(false);try{notice('Checking account…');const {error}=await db.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;explicitLogin=true;await boot();}catch(err){explicitLogin=false;console.error(err);notice('Login Error: '+err.message);}finally{btn.disabled=false;}}
async function boot(){if(!explicitLogin){me=null;showAuth(false);return;}try{const {data,error}=await db.auth.getUser();if(error)throw error;if(!data.user){me=null;showAuth(false);return;}if(!$('resetForm').hidden)return;notice('Loading profile…');const profile=await db.from('profiles').select('user_id,email,role,active').eq('user_id',data.user.id).maybeSingle();if(profile.error)throw new Error('Profile query failed: '+profile.error.message);if(!profile.data)throw new Error('Profile missing. Add your user_id to public.profiles.');if(!profile.data.active)throw new Error('Profile inactive. Contact Main Admin.');if(!['main_admin','additional_admin','admin','sales'].includes(profile.data.role))throw new Error('Unsupported role: '+profile.data.role);me={...profile.data,id:profile.data.user_id};$('identity').textContent=me.email;$('roleLabel').textContent=me.role.replaceAll('_',' ').toUpperCase();$('topIdentity').textContent=me.email;$('topRole').textContent=me.role.replaceAll('_',' ').toUpperCase();showAuth(true);notice('');await openPage('overview');}catch(err){console.error('Startup:',err);explicitLogin=false;me=null;showAuth(false);notice('Login Error: '+err.message);}}
async function openPage(k){balanceRequestId++;if(!me||!allowed(k)||(isAdmin()&&salesOnly(k)))return;current=k;nav();$('sidebar').classList.remove('open');$('pageTitle').textContent=menu.find(m=>m[0]===k)?.[1]||k;status('Loading '+k+'…');try{await render(k);}catch(err){console.error(err);status('Unable to load '+k+': '+err.message,true);}}
async function render(k){
 if(k==='users')return renderUserManagement();
 if(['overview','balance','details','negative','risk','reports'].includes(k)){
  return renderBalancePage(k);
 }
 if(k==='assets')return report(await rows('asset_master'),'Asset Tag Details',['tag','hd_code','cooler_capacity','asset_value']);
 if(k==='capacity'){const r=await rows('asset_master');const agg=new Map();for(const a of r){const key=a.cooler_capacity||'Unspecified';const x=agg.get(key)||{capacity:key,count:0,max_price:0,total_value:0};x.count++;x.max_price=Math.max(x.max_price,Number(a.asset_value||0));x.total_value+=Number(a.asset_value||0);agg.set(key,x);}return report([...agg.values()],'Capacity-wise Cooler Summary',['capacity','count','max_price','total_value']);}
 if(k==='stock'){const r=await stockRows();report(r,'CFA Available Stock',['tag','cooler_capacity','cfa_code','stock_status','allocation_status','receipt_date']);if(!isAdmin())renderCalculator(r);return;}
 if(k==='requests'){const r=await rows('cooler_requests','*',250000,q=>q.eq('requested_by',me.id));return report(r,'My Requests',['id','hd_code','cfa_code','capacity','quantity','status','created_at']);}
 if(k==='approvals'){const r=await rows('cooler_requests','*',250000,q=>q.order('created_at',{ascending:false}));report(r,'Admin Approvals',['id','hd_code','cfa_code','capacity','quantity','status','created_at']);$('content').insertAdjacentHTML('beforeend',panel('Review & FIFO Allocate',`<form id="approveForm" class="formgrid"><label>Request UUID<input name="request" required placeholder="Paste Request ID"></label><label>Decision<select name="decision"><option value="approve">Approve & FIFO allocate</option><option value="reject">Reject</option></select></label><button>Submit decision</button></form><p class="hint">Approval selects oldest eligible tags from the latest CFA stock upload, on the server.</p><p id="decisionResult"></p>`));$('approveForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);const fn=f.get('decision')==='approve'?'approve_fifo_request':'reject_cooler_request';const {data,error}=await db.rpc(fn,{p_request:f.get('request')});$('decisionResult').textContent=error?error.message:(data||'Updated');if(!error)await openPage('approvals');};return;}
 if(k==='allocation'||k==='dispatch'){let r=await rows('allocations');if(k==='dispatch')r=r.filter(x=>!x.dispatched_at).map(x=>({...x,pending_days:Math.max(0,Math.floor((Date.now()-new Date(x.approved_at))/86400000))}));return report(r,k==='allocation'?'Allocation History':'Dispatch Pending & Ageing',['tag','hd_code','cfa_code','capacity','approved_at','dispatched_at']);}
 if(k==='stockcompare'){const batches=await rows('import_batches','id,created_at,row_count',2,q=>q.eq('kind','stock').eq('status','complete').order('created_at',{ascending:false}));if(batches.length<2)return status('Upload at least two CFA stock snapshots to compare.');const a=await rows('stock_snapshots','tag,cfa_code',250000,q=>q.eq('batch_id',batches[0].id));const b=await rows('stock_snapshots','tag,cfa_code',250000,q=>q.eq('batch_id',batches[1].id));const old=new Set(b.map(x=>x.tag)),now=new Set(a.map(x=>x.tag));return report([...a.map(x=>({...x,change:old.has(x.tag)?'Common':'New'})),...b.filter(x=>!now.has(x.tag)).map(x=>({...x,change:'Missing from latest'}))],'Stock Upload Comparison',['tag','cfa_code','change']);}
 if(k==='performance'){const r=await rows('cooler_requests');return report(r.map(x=>({...x,decision_hours:x.decided_at?Math.round((new Date(x.decided_at)-new Date(x.created_at))/3600000):'Pending'})),'Approval Performance',['id','status','created_at','decided_at','decision_hours']);}
 if(k==='audit')return report(await rows('audit_log','*',250000,q=>q.order('created_at',{ascending:false})),'Audit Log');
 if(k==='upload')return renderUpload();
 status('Page is not configured.');
}

/* HD balances: small, ordered, server-side pages. Never request 250,000 computed rows. */
const BALANCE_PAGE_SIZE=50;
let balanceRequestId=0;
async function renderBalancePage(kind, page=0, searchCode=''){
  const requestId=++balanceRequestId;
  const exact=String(searchCode||'').trim();
  const negativeOnly=['negative','risk'].includes(kind);
  const title=({overview:'Dashboard Overview',balance:'HD Search & Balances',details:'HD Complete Details',negative:'Negative HD Balance Alerts',risk:'Financial Risk Analyzer',reports:'Management Reports'})[kind]||'HD Balances';
  const colsToShow=['hd_code','hd_name','cfa_code','total_deposit','security_deposit','existing_asset_value','original_balance','available_balance'];
  const from=page*BALANCE_PAGE_SIZE;
  let q=db.from('hd_balances').select('*',{count:'exact'}).order('hd_code',{ascending:true}).range(from,from+BALANCE_PAGE_SIZE-1);
  if(exact)q=q.eq('hd_code',exact);
  if(negativeOnly)q=q.lt('available_balance',0);
  const {data,error,count}=await q;
  if(requestId!==balanceRequestId||current!==kind)return;
  if(error)throw Error('hd_balances: '+error.message);
  const records=data||[];
  const total=Number.isFinite(count)?count:records.length;
  currentRows=records;currentTitle=title;
  const sum=(key)=>records.reduce((acc,x)=>acc+Number(x[key]||0),0);
  const summary=kpis([
    ['Matching HDs',total.toLocaleString('en-IN')],
    ['Page',String(page+1)],
    ['Page Deposits',money(sum('total_deposit'))],
    ['Page Available Balance',money(sum('available_balance'))]
  ]);
  const info='<p class="hint">Financial totals shown here are for the current page only, not the entire master. Search by exact HD Code for one HD. Use Download Excel to export the currently displayed page.</p>';
  const toolbar=`<div class="toolbar"><form id="hdBalanceSearch" class="formgrid"><label>Exact HD Code<input id="hdBalanceCode" placeholder="Enter HD Code" value="${esc(exact)}"></label><button type="submit">Search HD</button><button type="button" id="hdBalanceClear">Show All</button></form></div>`;
  const pager=`<div class="toolbar"><button id="balancePrev" ${page<=0?'disabled':''}>Previous 50</button><span>Page ${page+1} · ${records.length} shown · ${total.toLocaleString('en-IN')} matching HDs</span><button id="balanceNext" ${(from+records.length>=total||records.length===0)?'disabled':''}>Next 50</button><button id="balanceExport">Download Current Page</button></div>`;
  $('content').innerHTML=summary+panel(title,info+toolbar+table(records,cols(records,colsToShow),BALANCE_PAGE_SIZE)+pager);
  $('hdBalanceSearch').onsubmit=async e=>{e.preventDefault();const code=$('hdBalanceCode').value;status('Searching HD…');try{await renderBalancePage(kind,0,code);}catch(err){status('Unable to search HD: '+err.message,true);}};
  $('hdBalanceClear').onclick=async()=>{status('Loading HD balances…');try{await renderBalancePage(kind,0,'');}catch(err){status(err.message,true);}};
  $('balancePrev').onclick=async()=>{status('Loading previous page…');try{await renderBalancePage(kind,page-1,exact);}catch(err){status(err.message,true);}};
  $('balanceNext').onclick=async()=>{status('Loading next page…');try{await renderBalancePage(kind,page+1,exact);}catch(err){status(err.message,true);}};
  $('balanceExport').onclick=()=>excelExport(records,title+'_page_'+(page+1));
}

function renderCalculator(stock){$('content').insertAdjacentHTML('beforeend',panel('Cooler Request Calculator',`<p class="hint">Sales team: enter an assigned HD and CFA. Request price is derived from the maximum existing asset price for that capacity.</p><form id="requestForm" class="formgrid"><label>HD Code<input name="hd" required></label><label>CFA Code<input name="cfa" required></label><label>Capacity<select name="capacity">${capacities.map(c=>`<option>${esc(c)}</option>`).join('')}</select></label><label>Quantity<input name="quantity" type="number" min="1" step="1" required></label><button>Submit Request</button></form><p id="requestResult" aria-live="polite"></p>`));$('requestForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);const hd=String(f.get('hd')).trim(),cfa=String(f.get('cfa')).trim(),cap=String(f.get('capacity')),quantity=Number(f.get('quantity'));if(!Number.isSafeInteger(quantity)||quantity<1)return $('requestResult').textContent='Invalid quantity';const available=stock.filter(x=>String(x.cfa_code)===cfa&&x.cooler_capacity===cap&&String(x.stock_status).toLowerCase()==='available'&&String(x.allocation_status).toLowerCase()==='available').length;const {data,error}=await db.from('cooler_requests').insert({hd_code:hd,cfa_code:cfa,capacity:cap,quantity,requested_by:me.id}).select('id').single();$('requestResult').textContent=error?'Request failed: '+error.message:`Request submitted: ${data.id}. Currently visible available stock: ${available}. Admin approval is required.`;if(!error)e.target.reset();};}
const headers={hd:['HD Code','HD Name','Location','CFA Code','Total Deposit','Security Deposit','SDM Name','RSM Name','ZSM Name','DD Date','DD Number','DD Value','Block'],asset:['HD Code','Asset Tag Number','Cooler Capacity','Asset Value'],stock:['Asset Tag Number','Cooler Capacity','Asset Value','Stock Receipt Date','CFA Code','CFA Name','CFA Location','Stock Status','Allocation Status'],mapping:['HD Code','CFA Code','CFA Name','CFA Location','Requester Email','CFA Email','SDM Name','SDM Email','RSM Name','RSM Email','ZSM Name','ZSM Email']};
function excelDate(v){if(typeof v==='number'){const d=XLSX.SSF.parse_date_code(v);return d?`${d.y}-${String(d.m).padStart(2,'0')}-${String(d.d).padStart(2,'0')}`:'';}if(v instanceof Date)return v.toISOString().slice(0,10);if(!v)return '';const d=new Date(v);return Number.isNaN(+d)?String(v):d.toISOString().slice(0,10);}
function renderUpload(){$('content').innerHTML=panel('Admin Excel Master Upload',`<p class="hint">Uploads are staged first. Existing master data is replaced only after successful validation and finalization. Keep this page open until completed.</p><div class="formgrid"><label>Master<select id="kind"><option value="hd">HD Master</option><option value="asset">Asset Master</option><option value="stock">CFA Stock</option><option value="mapping">Mail Mapping</option></select></label><label>Excel file<input id="uploadFile" type="file" accept=".xlsx,.xls"></label><button id="preview">Preview & Validate</button></div><div id="uploadStatus" aria-live="polite"></div>`);$('preview').onclick=async()=>{try{if(!window.XLSX)throw Error('Excel library not loaded');const file=$('uploadFile').files[0];if(!file)throw Error('Select an Excel file');const kind=$('kind').value;const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});const raw=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{defval:'',raw:true});if(!raw.length)throw Error('Excel file is empty');const missing=headers[kind].filter(k=>!Object.hasOwn(raw[0],k));if(missing.length)throw Error('Missing columns: '+missing.join(', '));const idKey=['hd','mapping'].includes(kind)?'HD Code':'Asset Tag Number';const seen=new Set();for(let i=0;i<raw.length;i++){const id=String(raw[i][idKey]??'').trim();if(!id||seen.has(id))throw Error(`Row ${i+2}: missing/duplicate ${idKey} ${id}`);seen.add(id);}const converted=raw.map(row=>Object.fromEntries(headers[kind].map(key=>[key,key==='Stock Receipt Date'?excelDate(row[key]):String(row[key]??'').trim()])));$('uploadStatus').innerHTML=`<h3>Validated ${converted.length.toLocaleString('en-IN')} rows</h3><p class="hint">Master: ${esc(kind)}. Existing master rows will be replaced on confirmation.</p>${table(converted,headers[kind].map(k=>[k,k]),5)}<button id="commit">Confirm & Upload</button>`;$('commit').onclick=async()=>{if(!confirm(`Replace ${kind} master with ${converted.length} rows?`))return;const btn=$('commit');btn.disabled=true;try{const {data:batch,error:startError}=await db.rpc('begin_master_import',{p_kind:kind,p_filename:file.name});if(startError)throw startError;const chunkSize=Math.min(500,config.chunkSize||500);for(let i=0;i<converted.length;i+=chunkSize){const {error}=await db.rpc('append_master_import',{p_batch:batch,p_start:i+1,p_rows:converted.slice(i,i+chunkSize)});if(error)throw error;$('uploadStatus').querySelector('h3').textContent=`Uploaded ${Math.min(i+chunkSize,converted.length)} / ${converted.length} staged rows`;}const {data,error}=await db.rpc('finish_master_import',{p_batch:batch});if(error)throw error;$('uploadStatus').innerHTML=`<p class="success">Completed: ${esc(data)} records. Refresh reports to see updated data.</p>`;}catch(err){btn.disabled=false;$('uploadStatus').insertAdjacentHTML('beforeend',`<p class="error-panel">${esc(err.message)}</p>`);}};}catch(err){$('uploadStatus').textContent='Validation error: '+err.message;}};}
async function userAdminAction(action, payload={}) {
  const {data:sessionData,error:sessionError}=await db.auth.getSession();
  if(sessionError||!sessionData?.session?.access_token) throw Error('Session expired. Sign in again.');
  const endpoint=config.url.replace(/\/$/,'')+'/functions/v1/manage-users';
  const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','apikey':config.anonKey,'Authorization':'Bearer '+sessionData.session.access_token},body:JSON.stringify({action,...payload})});
  const body=await response.json().catch(()=>({error:'Invalid server response'}));
  if(!response.ok||body.error)throw Error(body.error||'User management failed ('+response.status+')');
  return body;
}
async function renderUserManagement(){
  if(!isAdmin())return status('Access denied',true);
  const adminCanCreateAdmin=me.role==='main_admin';
  const options='<option value="sales">Sales Team</option>'+(adminCanCreateAdmin?'<option value="additional_admin">Additional Admin</option>':'');
  $('content').innerHTML=panel('User & Role Management',`<p class="hint">Create a Supabase Auth user and linked active profile. New accounts default to Sales. Only Main Admin may grant Additional Admin. Never share temporary passwords in screenshots or email.</p>
    <form id="createUserForm" class="formgrid"><label>User email<input name="email" type="email" required autocomplete="off" placeholder="employee@company.com"></label><label>Temporary password<input name="password" type="password" minlength="12" required autocomplete="new-password" placeholder="Minimum 12 characters"></label><label>Role<select name="role">${options}</select></label><button type="submit">Create user</button></form><p id="userActionStatus" role="status"></p>
    <div class="toolbar"><button id="refreshUsers" type="button">Refresh users</button><span class="hint">Deactivate accounts to block portal access without deleting business history.</span></div><div id="usersGrid">Loading users…</div>`);
  const message=(t)=>$('userActionStatus').textContent=t;
  async function load(){try{const data=await userAdminAction('list');const records=data.users||[];const canEdit=(u)=>u.role!=='main_admin' && (adminCanCreateAdmin||u.role==='sales');$('usersGrid').innerHTML='<div class="tablewrap"><table><thead><tr><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody>'+records.map(u=>`<tr><td>${esc(u.email)}</td><td>${esc(u.role)}</td><td>${u.active?'Active':'Inactive'}</td><td>${canEdit(u)?`<select data-role="${esc(u.user_id)}"><option value="sales" ${u.role==='sales'?'selected':''}>Sales</option>${adminCanCreateAdmin?`<option value="additional_admin" ${u.role==='additional_admin'?'selected':''}>Additional Admin</option>`:''}</select> <button type="button" data-save="${esc(u.user_id)}">Save role</button> <button type="button" data-toggle="${esc(u.user_id)}" data-active="${u.active}">${u.active?'Deactivate':'Activate'}</button>`:'Protected account'}</td></tr>`).join('')+'</tbody></table></div>';
    $('usersGrid').querySelectorAll('[data-save]').forEach(b=>b.onclick=async()=>{try{message('Saving role…');const role=$('usersGrid').querySelector('[data-role="'+b.dataset.save+'"]').value;await userAdminAction('update',{user_id:b.dataset.save,role});message('Role updated.');await load();}catch(e){message('Error: '+e.message);}});
    $('usersGrid').querySelectorAll('[data-toggle]').forEach(b=>b.onclick=async()=>{try{message('Updating status…');await userAdminAction('update',{user_id:b.dataset.toggle,active:b.dataset.active!=='true'});message('Status updated.');await load();}catch(e){message('Error: '+e.message);}});
  }catch(e){$('usersGrid').textContent='Unable to load users: '+e.message;}}
  $('createUserForm').onsubmit=async e=>{e.preventDefault();const btn=e.target.querySelector('button');btn.disabled=true;try{const form=new FormData(e.target);message('Creating account…');await userAdminAction('create',{email:String(form.get('email')).trim(),password:String(form.get('password')),role:String(form.get('role'))});message('User created. Ask them to sign in and change their temporary password using Forgot Password.');e.target.reset();await load();}catch(err){message('Error: '+err.message);}finally{btn.disabled=false;}};
  $('refreshUsers').onclick=load;await load();
}
function initialize(){
  explicitLogin=false;me=null;showAuth(false);authMode('loginForm');
  $('loginForm').addEventListener('submit',signIn);
  $('forgotForm').addEventListener('submit',requestReset);
  $('resetForm').addEventListener('submit',saveNewPassword);
  $('forgotLink').onclick=()=>{authMessage('forgotMessage','');$('resetEmail').value=$('email').value;authMode('forgotForm');};
  $('backToLogin').onclick=()=>authMode('loginForm');
  $('resetBackToLogin').onclick=async()=>{await db?.auth.signOut();authMode('loginForm');};
  if(!config?.url||!config?.anonKey||config.url.includes('YOUR_PROJECT')){notice('Configure Supabase URL and publishable key in config.js first.');return;}
  if(!window.supabase){notice('Supabase JavaScript library did not load. Check internet connection.');return;}
  db=window.supabase.createClient(config.url,config.anonKey,{auth:{detectSessionInUrl:true,autoRefreshToken:true,persistSession:false}});
  db.auth.onAuthStateChange((event)=>{
    if(event==='PASSWORD_RECOVERY'){
      explicitLogin=false;me=null;showAuth(false);authMode('resetForm');
      authMessage('resetMessage','Enter a new password to complete recovery.');
    }
    if(event==='SIGNED_OUT'){
      explicitLogin=false;me=null;showAuth(false);
    }
  });
  $('topLogout').onclick=()=> $('logout').click();
  $('logout').onclick=async()=>{explicitLogin=false;await db.auth.signOut();me=null;showAuth(false);authMode('loginForm');$('password').value='';$('topIdentity').textContent='';$('topRole').textContent='';notice('Signed out.');};
  $('hamburger').onclick=()=>$('sidebar').classList.toggle('open');
  $('theme').onclick=()=>document.body.classList.toggle('dark');
  $('today').textContent=new Date().toLocaleDateString('en-IN',{dateStyle:'medium'});
  // Recovery links can establish a session; never open the dashboard during recovery.
  const recovery=window.location.hash.includes('type=recovery') || new URLSearchParams(window.location.search).get('type')==='recovery';
  if(recovery){authMode('resetForm');return;}
  // Deliberately do not restore a prior login on page load.
  // A successful Sign in click is required before the dashboard is visible.
}

if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initialize,{once:true});else initialize();
