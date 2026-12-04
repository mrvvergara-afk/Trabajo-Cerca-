
const assert=require('node:assert/strict'), vm=require('node:vm'),{stripTypeScriptTypes}=require('node:module');
const file=require('node:fs').readFileSync(process.argv[2],'utf8');
const src=file.match(/async function runNotificationSweep\(\) \{[\s\S]*?\n\}\n\nfunction projectFeedListing/)[0].replace(/\n\nfunction projectFeedListing$/,'');
const iso=new Date(Date.now()-2000).toISOString(), first=Date.parse(iso), prev=new Date(first-10000).toISOString(), activated=new Date(first-20000).toISOString();
const state={lastRunAt:prev,catalogueRevision:'test'}, checkpoints=new Map();
let pushes=0, throwAfterSend=false, firstSeen=first, activationSet=new Set();
const sandbox={
 Date,Map,Set,Error,Array,Boolean,Number,Math,
 NOTIFICATION_CATALOGUE_REVISION:'test',
 currentPublicFeedManifest:async()=>({manifestId:'m',manifest:{updatedAt:iso}}),
 readPublicFeedPage:async()=>({items:[{kind:'job_offer',id:'one',verified:true,workCommunes:['Angol'],tags:[],title:'Fixture',company:'S'}]}),
 notificationCatalogueKeys:x=>[x.id],observeNotifiedCatalogue:async()=>[firstSeen],notificationPreferenceMatches:()=>true,
 notificationActivationKeys:async()=>activationSet,isNewNotificationOffer:(a,s,k,keys,at)=>a!==null&&a>s&&a<=k&&!keys.some(key=>at.has(key)),
 notificationOfferUrl:async()=>"/?listing=one",
 notifications:{send:async req=>{pushes++;assert.equal(req.notification.url,'/?listing=one');return {sent:1,failed:0}}},
 db:{list:async table=>({items:table==='notification_dispatch_state'?[state]:[{userId:'test',active:true,alertsEnabledAt:activated,communes:['Angol']}]}),get:async(tab,ids)=>ids.map(id=>checkpoints.get(id)),add:async()=>[],tx:{update:async(tab,rows)=>{if(throwAfterSend){throwAfterSend=false;return[false]};for(const row of rows)checkpoints.set(row.id,row.record);return[true]}}},
 writeSingleRecord:async (tab,row)=>Object.assign(state,row),
};
vm.createContext(sandbox);
vm.runInContext(stripTypeScriptTypes(src)+";run=runNotificationSweep",sandbox);
(async()=>{
 activationSet=new Set(['one']);
 await sandbox.run();assert.equal(pushes,0);console.log('PASS old activation identity is not sent');
 activationSet=new Set();checkpoints.clear();state.lastRunAt=prev;
 await sandbox.run();assert.equal(pushes,1);
 await sandbox.run();assert.equal(pushes,1);console.log('PASS new offer normally sent once on successive sweeps');
 checkpoints.clear();state.lastRunAt=prev;pushes=0;throwAfterSend=true;
 await assert.rejects(sandbox.run(),/checkpoint failed/);assert.equal(pushes,1);
 await sandbox.run();assert.equal(pushes,2);console.log('REPRODUCED v99 duplicate on next sweep after accepted push and failed checkpoint');
})().catch(e=>{console.error(e);process.exitCode=1;});
