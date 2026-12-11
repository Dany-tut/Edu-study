// Telegram owns the launch fragment, so the bot carries only ?tgcompose=1.
// A short-lived action survives OAuth; no Telegram identity/initData is stored.
export const TEACHER_COMPOSE_ROUTE='#/teacher/chat'
const KEY='iskra:tgClassCompose',TTL=15*60*1000
let launchedAt:number|null=null
export function rememberClassCompose(){
 launchedAt=Date.now()
 for(const name of ['sessionStorage','localStorage'] as const)try{window[name].setItem(KEY,String(launchedAt))}catch{/* WebView storage may be unavailable. */}
}
export function pendingClassCompose():boolean{
 const valid=(at:number)=>Number.isFinite(at)&&at>0&&at<=Date.now()+60000&&Date.now()-at<TTL
 if(launchedAt!==null&&valid(launchedAt))return true
 for(const name of ['sessionStorage','localStorage'] as const)try{
  const at=Number(window[name].getItem(KEY));if(valid(at)){launchedAt=at;return true}
 }catch{/* Memory remains usable. */}
 return false
}
export function captureClassCompose(loc:{pathname:string;search:string;hash:string}):string|null{
 const q=new URLSearchParams(loc.search)
 if(!['/','/index.html'].includes(loc.pathname))return null
 if(q.get('tgcompose')!=='1'||q.has('tgjoin'))return null
 // Keep auth callback fragments and explicit navigation intact.
 if(loc.hash.startsWith('#/')&&loc.hash!==TEACHER_COMPOSE_ROUTE)return null
 if(/(?:^#|&)access_token=|(?:^#|&)error=/.test(loc.hash))return null
 rememberClassCompose()
 return loc.pathname+loc.search+TEACHER_COMPOSE_ROUTE
}
export function classComposeReturn(hash:string):string|null{
 if(!pendingClassCompose())return null
 return ['', '#', '#/', '#/teacher'].includes(hash)?TEACHER_COMPOSE_ROUTE:null
}
export function clearClassCompose(){
 launchedAt=null
 for(const name of ['sessionStorage','localStorage'] as const)try{window[name].removeItem(KEY)}catch{/* no-op */}
 const url=new URL(window.location.href)
 if(url.searchParams.has('tgcompose')){
  url.searchParams.delete('tgcompose');window.history.replaceState(null,'',url.pathname+url.search+url.hash)
 }
}
