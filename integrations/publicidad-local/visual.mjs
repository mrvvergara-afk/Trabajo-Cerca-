// Ejecutar solo con una copia local. No abre el sitio ni envía solicitudes comerciales.
import {createRequire} from 'node:module';
import {resolve,join} from 'node:path';
import {readFileSync,mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const [root,photo,logo,out]=process.argv.slice(2);
if(!out)throw Error('Uso: node visual.mjs copia-local foto.jpg logo.png capturas-nuevas');
const require=createRequire(join(resolve(root),'package.json'));
const {createServer}=await import(pathToFileURL(require.resolve('vite')));
const {chromium,webkit}=require('playwright');
const media=[photo,logo].map(p=>{
  const ext=p.split('.').pop().toLowerCase().replace('jpg','jpeg');
  if(!['jpeg','webp','png'].includes(ext))throw Error('Formato de prueba');
  return 'data:image/'+ext+';base64,'+readFileSync(p).toString('base64');
});
mkdirSync(out);
const server=await createServer({root:resolve(root),configFile:false,server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{
  name:'local-test',
  configureServer(server){
    server.middlewares.use('/local-test.html',(_req,res)=>{
      res.setHeader('Content-Type','text/html;charset=utf-8');
      res.end('<meta name="viewport" content="width=device-width,initial-scale=1"><div id="app"></div><script type="module" src="/local-test.js"></script>');
    });
  },
  resolveId(id){if(id==='/local-test.js')return id},
  load(id){if(id==='/local-test.js')return `
    import React from 'react';
    import {createRoot} from 'react-dom/client';
    import {LocalCard} from '/src/local-card.jsx';
    import {LocalEditor} from '/src/local-editor.jsx';
    import '/src/index.css';
    const [photo,logo]=window.testMedia;
    const common={businessName:'Frutero Mininco',category:'Frutería',headline:'Mensaje de ensayo',detail:'Solo para ensayo local',
      commune:'Collipulli',locality:'Mininco',photos:[{src:photo}],whatsapp:'+56987654321',authorized:true,
      hours:{mode:'weekly',week:Array.from({length:7},(_,i)=>i===6?[]:[['09:00','19:00']])}};
    const h=React.createElement;
    const root=createRoot(document.getElementById('app'));
    window.showForm=admin=>root.render(h(LocalEditor,{key:String(admin),initialCommune:'Mininco',onClose:()=>{},onSaved:()=>{},
      lead:admin?{status:'new',commune:'Mininco',businessName:'Ferretería Mininco'}:null}));
    root.render(h('main',null,h(LocalCard,{data:common}),h(LocalCard,{data:{...common,businessName:'Ferretería Mininco',
      category:'Ferretería',logo:{src:logo},photos:[{src:'/missing.png'},{src:photo}],whatsapp:'',authorized:false}})));
  `}
}]});
await server.listen();
const origin=server.resolvedUrls.local[0];
try{
  for(const engine of [chromium,webkit]){
    const browser=await engine.launch();
    try{
      for(const width of [320,360,390,430,768]){
        const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
        await page.route('**/*',r=>r.request().url().startsWith(origin)&&!r.request().url().includes('/api/')?r.continue():r.abort());
        await page.addInitScript(media=>{window.testMedia=media},media);
        const name=join(out,engine.name()+'-'+width);
        const check=async()=>{
          const problems=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('.tcxAd,.tcxModal,fieldset,label,.tcxCopy,.tcxButtons')].filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+1).map(el=>el.className||el.nodeName));
          if(problems.length)throw Error(name+' desborde '+problems);
        };
        await page.goto(origin+'local-test.html');
        await page.waitForFunction(()=>document.querySelectorAll('.tcxAd img').length===3&&[...document.querySelectorAll('.tcxAd img')].every(i=>i.naturalWidth>0));
        await check();
        const wa=page.locator('.tcxAd a');
        if(await wa.count()!==1||await wa.getAttribute('href')!=='https://wa.me/56987654321')throw Error('WhatsApp');
        await page.screenshot({path:name+'-fichas.png',fullPage:true});
        await page.getByText('Ver detalle').first().click();
        await page.getByText('Solo para ensayo local').waitFor();
        await page.getByText('Cerrar').click();
        for(const admin of [false,true]){
          await page.evaluate(a=>window.showForm(a),admin);
          await page.getByText(admin?'Revisión publicitaria':'Publicita con nosotros',{exact:true}).first().waitFor();
          if(await page.locator('fieldset').count()!==8)throw Error('Secciones');
          await check();
          for(let i=0;i<8;i++){
            await page.locator('fieldset').nth(i).scrollIntoViewIfNeeded();
            await page.screenshot({path:name+(admin?'-admin-':'-publico-')+i+'.png'});
          }
        }
        await page.close();
      }
    }finally{await browser.close()}
  }
}finally{await server.close()}
