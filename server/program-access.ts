// @ts-nocheck
const PROGRAMS = {'scarab-heart':{name:'聖甲之心',url:'https://scarabheart2.onrender.com/'},'baccarat-helper':{name:'多桌百家',url:'https://mt-assistant-web-v3.onrender.com/'},autobac:{name:'自動下注',url:'https://autotable-o6a2.onrender.com/'}};
const IDS=Object.keys(PROGRAMS), jobs=new WeakMap();
const defaults=()=>Object.fromEntries(IDS.map(id=>[id,id==='scarab-heart']));
function grants(value,legacy=false){return Object.fromEntries(IDS.map(id=>[id,value==null?(legacy||id==='scarab-heart'):value[id]===true]));}
function validateGrants(value){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!IDS.includes(k))||Object.values(value).some(v=>typeof v!=='boolean'))throw Error('程式開關格式不正確');return grants(value);}
function validateLinks(value){
 if(typeof value==='string'){try{value=JSON.parse(value);}catch{throw Error('代理連結格式不正確');}}
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('代理連結格式不正確');
 const shared=value.shared||value['scarab-heart']||{};
 const out={shared:{}};
 for(const key of ['support','register','threads']){
  const raw=String(shared[key]||'').trim();
  if(!raw){out.shared[key]='';continue;}
  let u;try{u=new URL(raw);}catch{throw Error('請輸入完整 HTTPS 網址');}
  if(u.protocol!=='https:'||u.username||u.password||raw.length>2000)throw Error('代理連結必須使用 HTTPS');
  if(key==='support'&&!['line.me','lin.ee'].includes(u.hostname))throw Error('客服請使用 line.me 或 lin.ee 連結');
  if(key==='threads'&&!['threads.com','www.threads.com'].includes(u.hostname))throw Error('Threads 請使用 threads.com 連結');
  out.shared[key]=u.href;
 }
 const threadsName=String(shared.threadsName||'').trim();
 if(threadsName.length>80||/[<>\u0000-\u001f]/.test(threadsName))throw Error('Threads 顯示名稱最多 80 字且不可含控制字元');
 out.shared.threadsName=threadsName;
 return out;
}
function sharedLinks(agent){
 const links=agent?.program_links||{};
 const shared=links.shared||links['scarab-heart']||{};
 if(typeof shared.register!=='string')return shared;
 const register=shared.register.replace(/^(https:\/\/(?:[a-z0-9-]+\.)*tz6868)\.cc(?=[:/?#]|$)/i,'$1.com');
 return {...shared,register};
}
function agentSlug(agent){return agent?.login_username||agent?.ref_slug||'';}
async function ensureProgramSchema(db){if(jobs.has(db))return jobs.get(db);const job=(async()=>{await db.query(`CREATE TABLE IF NOT EXISTS scarab_agents(id BIGSERIAL PRIMARY KEY,name VARCHAR(80) NOT NULL,role VARCHAR(16) NOT NULL CHECK(role IN ('office','agent')),parent_id BIGINT REFERENCES scarab_agents(id),password_hash TEXT,permissions JSONB NOT NULL DEFAULT '{}',enabled BOOLEAN NOT NULL DEFAULT TRUE,version INTEGER NOT NULL DEFAULT 1,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(parent_id,name))`);await db.query(`ALTER TABLE scarab_agents ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;ALTER TABLE scarab_agents ADD COLUMN IF NOT EXISTS superadmin BOOLEAN NOT NULL DEFAULT FALSE;ALTER TABLE scarab_agents ADD COLUMN IF NOT EXISTS program_access JSONB NULL;ALTER TABLE scarab_agents ADD COLUMN IF NOT EXISTS program_links JSONB NOT NULL DEFAULT '{}';ALTER TABLE scarab_agents ADD COLUMN IF NOT EXISTS ref_slug TEXT NULL;ALTER TABLE scarab_agents ADD COLUMN IF NOT EXISTS login_username TEXT NULL;CREATE UNIQUE INDEX IF NOT EXISTS scarab_agent_ref_slug ON scarab_agents(ref_slug);CREATE UNIQUE INDEX IF NOT EXISTS scarab_agent_login_username ON scarab_agents(LOWER(login_username)) WHERE login_username IS NOT NULL;UPDATE scarab_agents SET login_username='agent'||id WHERE login_username IS NULL;ALTER TABLE tz_whitelist ADD COLUMN IF NOT EXISTS program_access JSONB NULL;ALTER TABLE tz_whitelist ADD COLUMN IF NOT EXISTS agent_id BIGINT REFERENCES scarab_agents(id);ALTER TABLE tz_whitelist ADD COLUMN IF NOT EXISTS office_id BIGINT REFERENCES scarab_agents(id);ALTER TABLE tz_whitelist ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ NULL`);})();jobs.set(db,job);try{return await job;}catch(e){jobs.delete(db);throw e;}}
async function programAllowed(db,row,appId){if(!IDS.includes(appId)||!grants(row.program_access,true)[appId])return false;if(!row.agent_id)return true;const a=(await db.query('SELECT * FROM scarab_agents WHERE id=$1',[row.agent_id])).rows[0];if(!a||!a.enabled||a.deleted_at||!a.superadmin&&!grants(a.program_access)[appId])return false;if(a.parent_id){const o=(await db.query('SELECT enabled,deleted_at,program_access FROM scarab_agents WHERE id=$1',[a.parent_id])).rows[0];if(!o?.enabled||o.deleted_at||!a.superadmin&&!grants(o.program_access)[appId])return false;}return true;}
async function checkProgram(db,username,platform,appId){await ensureProgramSchema(db);const row=(await db.query('SELECT * FROM tz_whitelist WHERE LOWER(username)=LOWER($1) AND UPPER(platform)=UPPER($2) LIMIT 1',[username,platform])).rows[0];return !!row&&row.enabled&&(!row.expires_at||new Date(row.expires_at)>new Date())&&await programAllowed(db,row,appId);}
function entryLinks(agent){if(agent.role!=='agent'||!agent.enabled||agent.deleted_at||!agentSlug(agent))return {};const links=sharedLinks(agent);if(!links.support||!links.register)return {};return Object.fromEntries(IDS.filter(id=>agent.superadmin||grants(agent.program_access)[id]).map(id=>[id,PROGRAMS[id].url+'?agent='+encodeURIComponent(agentSlug(agent))]));}
function registerAgentContext(app,{getPool,ensureWhitelist,appId}){app.get('/api/agent-context',async(req,res)=>{res.set('Cache-Control','no-store');const slug=String(req.query.agent||'');if(!slug)return res.json({active:false});if(!/^[a-zA-Z][a-zA-Z0-9_-]{2,39}$/.test(slug)&&!/^[a-f0-9-]{36}$/i.test(slug))return res.status(404).json({error:'找不到代理入口'});try{await ensureWhitelist();const db=getPool();if(!db)throw Error('database_unavailable');await ensureProgramSchema(db);const a=(await db.query("SELECT * FROM scarab_agents WHERE (LOWER(login_username)=LOWER($1) OR ref_slug=$1) AND role='agent'",[slug])).rows[0];if(!a?.enabled||a.deleted_at||!a.superadmin&&!grants(a.program_access)[appId])return res.status(403).json({error:'此代理尚未開放這套程式'});if(a.parent_id){const o=(await db.query('SELECT enabled,deleted_at,program_access FROM scarab_agents WHERE id=$1',[a.parent_id])).rows[0];if(!o?.enabled||o.deleted_at||!a.superadmin&&!grants(o.program_access)[appId])return res.status(403).json({error:'此代理入口已停用'});}if(!sharedLinks(a).support||!sharedLinks(a).register)return res.status(409).json({error:'此代理的客服與註冊連結尚未設定完成'});res.json({active:true,name:a.name,slug:agentSlug(a),program:appId,links:sharedLinks(a),entries:entryLinks(a)});}catch{res.status(503).json({error:'代理資料暫時無法讀取，請重試'});}});}
export {PROGRAMS,IDS,defaults,grants,validateGrants,validateLinks,sharedLinks,agentSlug,ensureProgramSchema,programAllowed,checkProgram,entryLinks,registerAgentContext};