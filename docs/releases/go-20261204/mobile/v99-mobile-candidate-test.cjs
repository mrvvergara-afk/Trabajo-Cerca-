
const {strict:assert}=require('node:assert'),vm=require('node:vm');
const SW=require('node:fs').readFileSync(process.argv[2],'utf8'), root='https://tc.local/';
function setup(windows=[]) {
 const h={}, cache=new Map(), shown=[], opened=[], fetches=[];
 class RelRequest extends Request {constructor(url,opts){super(new URL(url,root),opts)}}
 const key=x=>new URL(x.url||x,root).href;
 const cacheAPI={add:async x=>cache.set(key(x),new Response('SHELL')),put:async(x,y)=>cache.set(key(x),y),match:async x=>cache.get(key(x))};
 const self={registration:{scope:root,showNotification:async(...x)=>shown.push(x)},location:new URL(root),skipWaiting(){},clients:{matchAll:async()=>windows,claim:async()=>{},openWindow:async url=>opened.push(url)},addEventListener:(n,f)=>h[n]=f};
 vm.runInNewContext(SW,{self,caches:{open:async()=>cacheAPI,match:cacheAPI.match,keys:async()=>[]},URL,URLSearchParams,Date,Request:RelRequest,Response,fetch:async x=>{const s=x.url||x;fetches.push(s);return s==='./'?new Response('<script src="/assets/app.js"></script>'):new Response('no icon',{status:404})}});
 async function dispatch(name,event={}){let wait,result;h[name]({...event,waitUntil:p=>wait=p,respondWith:p=>result=p});await wait;return result?await result:undefined;}
 return {dispatch,shown,opened,cache,fetches};
}
(async()=>{
 const listing=root+'?listing=free-real-007';
 let ctx=setup();
 await ctx.dispatch('push',{data:{json:()=>({data:{url:'/?listing=free-real-007',kind:'new_verified_jobs'},messageId:'event-1',notification:{title:'Nueva oferta'}})}});
 assert.equal(ctx.shown.length,1);assert.equal(ctx.shown[0][1].data.url,listing);assert.equal(ctx.shown[0][1].tag,'tc-job-free-real-007');
 await ctx.dispatch('push',{data:{json:()=>({data:{url:'/?listing=free-real-007',kind:'new_verified_jobs'},messageId:'different-provider-id'})}});
 assert.equal(ctx.shown[1][1].tag,ctx.shown[0][1].tag);console.log('PASS retry preserves tag despite changed provider id');
 await ctx.dispatch('push',{data:{json:()=>({data:{url:'/?listing=free-other',kind:'new_verified_jobs'},messageId:'event-3'})}});
 assert.notEqual(ctx.shown[2][1].tag,ctx.shown[0][1].tag);console.log('PASS different listing is not collapsed');
 await ctx.dispatch('push',{data:{json:()=>({data:{url:'/',kind:'notification_test'},messageId:'event-test'})}});
 assert.equal(ctx.shown[3][1].tag,'tc-push-event-test');console.log('PASS test notification keeps provider tag');
 let closed=false;await ctx.dispatch('notificationclick',{notification:{data:ctx.shown[0][1].data,close:()=>{closed=true;}}});
 assert(closed);assert.deepEqual(ctx.opened,[listing]);console.log('PASS v99 push to exact listing with app closed');
 let nav,toFront=false,client={url:root,focus:async()=>{},navigate:async url=>{nav=url;return{focus:async()=>{toFront=true;}}}};
 ctx=setup([client]);await ctx.dispatch('notificationclick',{notification:{data:{url:'/?listing=free-real-007'},close(){}}});
 assert.equal(nav,listing);assert(toFront);assert.equal(ctx.opened.length,0);console.log('PASS v99 push navigates and focuses open app');
 ctx=setup();await ctx.dispatch('notificationclick',{notification:{data:{url:'https://external.test/'},close(){}}});assert.deepEqual(ctx.opened,[root]);console.log('PASS non-app URL is not used');
 ctx=setup(); await ctx.dispatch('install'); assert(ctx.cache.has(root));assert(ctx.cache.has(root+'assets/app.js'));assert(ctx.fetches.some(x=>x.includes('192.png')));console.log('PASS install accepts missing optional icons');
})().catch(e=>{console.error(e);process.exitCode=1});
