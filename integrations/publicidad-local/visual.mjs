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
const server=await createServer({root:resolve(root),configFile:false,resolve:{alias:{'@appdeploy/client':'virtual:visual-api'}},server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{
  name:'local-test',
  configureServer(server){
    server.middlewares.use('/local-test.html',(_req,res)=>{
      res.setHeader('Content-Type','text/html;charset=utf-8');
      res.end('<style>body{margin:0}</style><meta name="viewport" content="width=device-width,initial-scale=1"><div id="app"></div><script type="module" src="/local-test.js"></script>');
    });
  },
  resolveId(id){if(id==='virtual:visual-api')return id;if(id==='/local-test.js')return id},
  load(id){if(id==='virtual:visual-api')return 'export const api={post:async(url,body)=>{window.lead=body;return {data:{id:1}}}}';if(id==='/local-test.js')return `
    import React from 'react';
    import {createRoot} from 'react-dom/client';
    import {LocalCard} from '/src/local-card.jsx';
    import {LocalEditor} from '/src/local-editor.jsx';
    import '/src/index.css';
    const [photo,logo]=window.testMedia;
    const common={businessName:'Frutero Mininco',category:'Comercio local',headline:'Frutas y verduras frescas de la zona',detail:'Solo para ensayo local',
      commune:'Collipulli',locality:'Mininco',photos:[{src:photo,fit:'cover',x:50,y:50}],whatsapp:'+56987654321',authorized:true,
      hours:{mode:'days',selected:[0,1,2,3,4,5]}};
    const h=React.createElement;
    const root=createRoot(document.getElementById('app'));
    window.showForm=admin=>root.render(h(LocalEditor,{key:String(admin),initialCommune:'Mininco',onClose:()=>{},onSaved:()=>{},
      lead:admin?{status:'new',commune:'Mininco',businessName:'Ferretería Mininco'}:null}));
    root.render(h('main',{style:{width:'93%',margin:'auto'}},h(LocalCard,{data:common}),h(LocalCard,{data:{...common,businessName:'Ferretería Mininco',
      category:'Ferretería',headline:'Ensayo de texto de ferretería',logo:{src:logo},photos:[{src:'/missing.png'},{src:photo}],whatsapp:'',authorized:false}})));
  `}
}]});
await server.listen();
const origin=server.resolvedUrls.local[0];
try{
  for(const engine of [chromium,webkit]){
    const browser=await engine.launch(engine===webkit?{executablePath:engine.executablePath()}:{});
    try{
      for(const width of [320,360,390,430,592,768]){
        const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
        await page.route('**/*',r=>r.request().url().startsWith(origin)&&!r.request().url().includes('/api/')?r.continue():r.abort());
        await page.addInitScript(media=>{window.testMedia=media},media);
        const name=join(out,engine.name()+'-'+width);
        const check=async()=>{
          const problems=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('.tcxAd,.tcxModal,fieldset,label,.tcxCopy,.tcxButtons')].filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+1).map(el=>el.className||el.nodeName));
          if(problems.length)throw Error(name+' desborde '+problems);
        };
        await page.goto(origin+'local-test.html');
        await page.waitForFunction(()=>document.querySelectorAll('.tcxAd img').length===3&&[...document.querySelectorAll('.tcxAd img')].every(i=>i.complete&&i.naturalWidth>0));
        await page.evaluate(()=>Promise.all([...document.images].map(img=>img.decode())));
        await check();
        const card=page.locator('.tcxAd').first();
        await card.getByText('Lun a Sáb',{exact:true}).waitFor();
        await card.getByText('Frutas y verduras frescas de la zona',{exact:true}).waitFor();
        if(width===592){
          const dims=await card.evaluate(el=>{
            const box=el.getBoundingClientRect();
            const photo=el.querySelector('.tcxGallery').getBoundingClientRect();
            const band=el.querySelector('.tcxBand span').getBoundingClientRect();
            const foot=el.querySelector('.tcxFoot').getBoundingClientRect();
            return [box.width,box.height,photo.width,photo.height,band.width,foot.height];
          });
          const target=[550,342,324,216,238,69];
          if(dims.some((x,i)=>Math.abs(x-target[i])>target[i]*.10))throw Error('Geometría respecto del boceto '+dims);
          await card.screenshot({path:name+'-referencia.png'});
        }
        const wa=page.locator('.tcxAd a');
        if(await wa.count()!==1||await wa.getAttribute('href')!=='https://wa.me/56987654321')throw Error('WhatsApp');
        await page.screenshot({path:name+'-fichas.png',fullPage:true});
        await page.getByText('Ver detalle').first().click();
        await page.getByText('Solo para ensayo local').waitFor();
        await page.getByText('Cerrar').click();
        for(const admin of [false,true]){
          await page.evaluate(a=>window.showForm(a),admin);
          await page.getByText(admin?'Revisión publicitaria':'Publicita con nosotros',{exact:true}).first().waitFor();
          if(admin&&await page.locator('fieldset').count()!==8)throw Error('Secciones');
          await check();
          for(let i=0;i<await page.locator('fieldset').count();i++){
            if(!await page.locator('fieldset').nth(i).isVisible())continue;
            await page.locator('fieldset').nth(i).scrollIntoViewIfNeeded();
            await page.screenshot({path:name+(admin?'-admin-':'-publico-')+i+'.png'});
          }
          if(!admin){
            const tag=engine.name()+'-'+width;
            const click=label=>page.getByText(label,{exact:true}).first().click();
            const field=key=>page.locator('[name="'+key+'"]').first();
            const check=async()=>{let broken=await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('.tcxAd,.tcxModal,fieldset,label,.tcxCopy,.tcxButtons,.tcxField')].filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+1).map(el=>el.className||el.nodeName));if(broken.length)throw Error(tag+JSON.stringify(broken))};
            if(await page.getByText('Recuperar borrador').isVisible())throw Error('draft open');
            await page.screenshot({path:name+'-simple.png'});
            if(await page.locator('[name=pages],[name=placements]').count())throw Error('admin settings');
            await page.locator('.tcxHint').first().click();
            await page.locator('.tcxTip:visible').waitFor();await check();
            for(const [k,v] of Object.entries({businessName:'Ensayo aislado',category:'Frutería',headline:'Texto de ensayo'}))await field(k).fill(v);
            await click('Borradores');await click('Guardar borrador local');
            await field('businessName').fill('Otra');await click('Recuperar borrador');
            if(await field('businessName').inputValue()!=='Ensayo aislado')throw Error('draft');
            await click('Borradores');await check();
            await field('commune').selectOption('Angol');
            if(!await page.getByText('Se mostrará en Angol').isVisible())throw Error('scope');
            await field('commune').selectOption('Collipulli');await field('locality').selectOption('Mininco');
            if(width===390||width===768){
            await click('Descripción y productos');await field('detail').fill('Más información');
            await click('Agregar horario');
            await field('hours').selectOption('weekly');await page.getByLabel('Lunes',{exact:true}).check();
            await field('hour-0-0-0').fill('08:30');await field('hour-0-0-1').fill('21:30');
            for(let name of ['Martes','Miércoles','Jueves','Viernes'])await page.getByLabel(name,{exact:true}).check();
            await click('Siguiente');await page.getByText(/Falta apertura/).waitFor();
            await page.getByRole('button',{name:/Copiar horario/}).click();
            if(await field('hour-4-0-1').inputValue()!=='21:30')throw Error('hours');
            }
            await click('Siguiente');
            await page.getByText(/Paso 2 de 3/).waitFor();await page.screenshot({path:name+'-contacto-simple.png'});
            for(const [k,v] of Object.entries({manager:'Privado',email:'test@example.invalid',contact:'09 1234 5678'}))await field(k).fill(v);
            if(width===390||width===768){
            const wa=field('whatsapp'),permission=field('authorized');
            await wa.fill('95');await click('Revisar anuncio');if(!await wa.isVisible())throw Error('invalid');
            await wa.fill('09 8765 4321');await click('Revisar anuncio');if(!await permission.isVisible())throw Error('consent');
            await permission.check();await wa.fill('+56 9 8765‑4321');
            if(!await permission.isChecked())throw Error('format cleared permission');
            await wa.fill('+56 9 8765 4322');if(await permission.isChecked())throw Error('wrong consent');
            if(width===390){await click('Continuar sin WhatsApp');if(await wa.inputValue())throw Error('wa')}
            {await wa.fill('0056 9 1111 1111');await permission.check()}
            await click('Fotos y logotipo');
            await page.locator("input[type=file]").first().setInputFiles(logo);
            await page.locator('.tcxAsset img').first().waitFor();
            await page.locator("input[type=file]").nth(1).setInputFiles(photo);await page.locator('.tcxAsset img').first().waitFor();
            await page.locator('.tcxAsset img').nth(1).waitFor();
            }
            await click('Revisar anuncio');await check();
            await page.locator('.tcxAd').waitFor();
            if(width===390||width===768){
            await page.getByText(/Lun a Sáb|Lunes a viernes/i).first().waitFor();
            const ok=await page.locator('.tcxAd').evaluate(el=>{const rect=s=>el.querySelector(s).getBoundingClientRect();return rect('.tcxLogo').top>=rect('.tcxBand').bottom-1&&rect('.tcxCopy p').bottom<=rect('.tcxFoot').top+1});
            if(!ok)throw Error('overlap');
            await page.locator('.tcxAd').screenshot({path:name+'-preview.png'});
            if(await page.locator('.tcxAd a[href="https://wa.me/56911111111"]').count()!==(width===320?0:1))throw Error('wrong preview')
            }
            for(let name of ['Acepto el aviso','Represento al negocio','He revisado'])await page.getByText(name).first().click();
            await click('Enviar solicitud');await page.waitForFunction(()=>window.lead);
            let body=await page.evaluate(()=>window.lead);
            if(body.submission.whatsapp!==(width===390||width===768?'+56911111111':''))throw Error('incorrect request');
            if(body.submission.detail!==(width===390||width===768?'Más información':'Texto de ensayo'))throw Error('description');
            if(body.submission.communes.join()!=='Mininco')throw Error('scope');
          }
        }
        await page.close();
      }
    }finally{await browser.close()}
  }
}finally{await server.close()}
