import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync,mkdirSync,cpSync,lstatSync,realpathSync} from 'node:fs';
import {dirname,resolve,join,basename,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

export function assemble(patch,read) {
 const files={};
 for(const c of patch.changes) {
  let s=files[c.path]??read(c.path);
  if(typeof s!=='string')throw Error('Falta '+c.path);
  if(c.start){
   const rows=s.split('\n');
   if(!rows[c.start-1]?.startsWith(c.before)||!rows[c.end-1]?.endsWith(c.after))throw Error('Rango cambiado en '+c.path+' '+c.start);
   rows.splice(c.start-1,c.end-c.start+1,c.to);
   s=rows.join('\n');
  }else{
   const chunks=s.split(c.from);
   if(!c.from||chunks.length-1!==(c.occurrences||1))throw Error('Coincidencias en '+c.path+' '+c.from.slice(0,40)+' = '+(chunks.length-1));
   s=chunks.join(c.to);
  }
  files[c.path]=s;
 }
 if(Object.keys(patch.tests).length){
   const path='tests/tests.json',tests=JSON.parse(read(path));
   for(const [index,edit] of Object.entries(patch.tests)){
    if(tests[index]?.name!==edit.original)throw Error('Prueba desplazada '+index);
    tests[index]={...tests[index],...edit.data};
   }
   files[path]=JSON.stringify(tests,null,2)+'\n';
 }
 return files;
}

const hash=(f,s)=>createHash('sha256').update(f==='tests/tests.json'?JSON.stringify(JSON.parse(s)):s.replace(/\r\n/g,'\n').replace(/\n$/,'')).digest('hex');
if(process.argv[1]&&realpathSync(process.argv[1])===fileURLToPath(import.meta.url)){
 const [input,version,output]=process.argv.slice(2);
 const patch=JSON.parse(readFileSync(new URL('cambios.json',import.meta.url),'utf8'));
 if(!input||version!==patch.base)throw Error('Se requiere la carpeta privada de la versión '+patch.base+' y su número');
 const src=realpathSync(input);
 function read(f){
   const file=realpathSync(join(src,f));
   if(!file.startsWith(src+sep))throw Error('Ruta fuera del origen');
   const original=readFileSync(file,'utf8');
   if(hash(f,original)!==patch.hashes[f]?.original)throw Error('Cambio de base en '+f);
   return original;
 }
 const merged=assemble(patch,read);
 if(Object.keys(merged).length!==Object.keys(patch.hashes).length)throw Error('Paquete incompleto');
 for(const [f,s] of Object.entries(merged)){
   if(hash(f,s)!==patch.hashes[f].result)throw Error('Resultado inesperado en '+f);
   console.log('OK',f);
 }
 if(output){
   const out=join(realpathSync(dirname(resolve(output))),basename(resolve(output)));
   if(existsSync(out)||out.startsWith(src+sep))throw Error('Se requiere destino nuevo, fuera del origen');
   for(let d=dirname(out);d!==dirname(d);d=dirname(d))if(existsSync(join(d,'.git')))throw Error('El destino debe quedar fuera de Git');
   mkdirSync(out,{mode:0o700});
   cpSync(src,out,{recursive:true,force:false,errorOnExist:true,filter:p=>{
     if(['.git','node_modules','dist','.cache','.npmrc'].includes(basename(p))||basename(p).startsWith('.env'))return false;
     if(lstatSync(p).isSymbolicLink())throw Error('Enlace simbólico en la exportación');
     return true;
   }});
   for(const [f,s] of Object.entries(merged))writeFileSync(join(out,f),s,{mode:0o600});
   console.log('Copia privada preparada. El original se conserva intacto.');
 }else console.log('Validación en memoria sin escrituras.');
}
