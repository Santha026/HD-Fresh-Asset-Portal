import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const headers = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json'};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
Deno.serve(async(req)=>{
 if(req.method==='OPTIONS')return new Response(null,{headers});
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 try{
  const url=Deno.env.get('SUPABASE_URL')!, anon=Deno.env.get('SUPABASE_ANON_KEY')!, service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  if(!url||!anon||!service)return reply({error:'Missing server environment settings'},500);
  const jwt=req.headers.get('Authorization')?.replace(/^Bearer\s+/i,'');
  if(!jwt)return reply({error:'Authentication required'},401);
  const auth=createClient(url,anon,{global:{headers:{Authorization:'Bearer '+jwt}},auth:{persistSession:false}});
  const {data:caller,error:authError}=await auth.auth.getUser(jwt);
  if(authError||!caller.user)return reply({error:'Invalid or expired session'},401);
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:actor,error:profileError}=await admin.from('profiles').select('user_id,role,active').eq('user_id',caller.user.id).single();
  if(profileError||!actor?.active||!['main_admin','additional_admin','admin'].includes(actor.role))return reply({error:'Admin role required'},403);
  const input=await req.json();const action=String(input.action||'');
  const canGrantAdmin=actor.role==='main_admin';
  if(action==='list'){
   const {data,error}=await admin.from('profiles').select('user_id,email,role,active,created_at').order('created_at',{ascending:false}).limit(1000);
   if(error)throw error;return reply({users:data});
  }
  if(action==='create'){
   const email=String(input.email||'').trim().toLowerCase(), password=String(input.password||''),role=String(input.role||'sales');
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return reply({error:'Invalid email'},400);
   if(password.length<12)return reply({error:'Password must contain at least 12 characters'},400);
   if(!['sales','additional_admin'].includes(role)||(role==='additional_admin'&&!canGrantAdmin))return reply({error:'Role not permitted'},403);
   const {data:created,error:createError}=await admin.auth.admin.createUser({email,password,email_confirm:true});
   if(createError||!created.user)return reply({error:createError?.message||'Unable to create user'},400);
   const {error:insertError}=await admin.from('profiles').upsert({user_id:created.user.id,email,role,active:true},{onConflict:'user_id'});
   if(insertError){await admin.auth.admin.deleteUser(created.user.id);return reply({error:'Profile creation failed; Auth account rolled back: '+insertError.message},500);}
   return reply({ok:true,user_id:created.user.id});
  }
  if(action==='update'){
   const userId=String(input.user_id||'');
   if(!/^[0-9a-f-]{36}$/i.test(userId))return reply({error:'Invalid user ID'},400);
   const {data:target,error:targetError}=await admin.from('profiles').select('user_id,role,active').eq('user_id',userId).single();
   if(targetError||!target)return reply({error:'User profile not found'},404);
   if(target.user_id===actor.user_id)return reply({error:'You cannot change your own role or status'},403);
   if(target.role==='main_admin')return reply({error:'Main Admin is protected'},403);
   if(!canGrantAdmin&&target.role!=='sales')return reply({error:'Only Main Admin can manage admin accounts'},403);
   const patch:Record<string,unknown>={};
   if(typeof input.active==='boolean')patch.active=input.active;
   if(input.role!==undefined){const role=String(input.role);if(!['sales','additional_admin'].includes(role)||(role==='additional_admin'&&!canGrantAdmin))return reply({error:'Role not permitted'},403);patch.role=role;}
   if(!Object.keys(patch).length)return reply({error:'No changes supplied'},400);
   const {error}=await admin.from('profiles').update(patch).eq('user_id',userId);
   if(error)throw error;return reply({ok:true});
  }
  return reply({error:'Unknown action'},400);
 }catch(e){console.error('manage-users error',e);return reply({error:e instanceof Error?e.message:'Unexpected server error'},500);}
});
