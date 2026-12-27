import React,{useLayoutEffect,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {MapPin,Clock3,Megaphone,Store,Phone} from 'lucide-react';
import {lines,phone,web,presented,frame} from '../shared/local-ad.js';
import {safeAdImage} from '../shared/ad-images';
import './local-ad.css';

export function Modal({title,close,children}){
  const ref=useRef(null);
  useEffect(()=>{
    const el=ref.current;
    el.showModal();
    return ()=>el.close();
  },[]);
  return createPortal(<dialog className="tcxModal" ref={ref} aria-label={title}
    onCancel={e=>{e.preventDefault();close()}}>
    <div className="tcxTop"><strong>{title}</strong><button type="button" onClick={close}>Cerrar</button></div>
    {children}
  </dialog>,document.body);
}

function Curve(){return <svg className="tcxCurve" viewBox="0 0 324 216" preserveAspectRatio="none" aria-hidden="true">
      <path fill="white" d="M0 0H125C9 32 57 137 0 216Z"/>
      <path fill="#75ac0b" d="M0 216C40 159 0 43 115 2C17 45 53 161 0 216Z"/>
      <path fill="#84bb12" d="M17 165C-12 161 -12 143 -27 132Q14 125 15 154Q4 143 -10 139Q10 149 17 165Z"/>
    </svg>}
// A pending photo stays transparent until the actual DOM image has decoded.
// Keep only decoded covers for the upcoming turn. A new campaign takes
// ownership of the actual element, even with HTTP caching disabled.
const covers=new Map();
function prepareCover(url){
  if(!url||covers.has(url))return;
  const img=new Image();
  img.fetchPriority='low';
  img.src=url;
  img.decode?.().then(()=>{
    if(!img.naturalWidth||covers.has(url))return;
    if(covers.size>=8)covers.delete(covers.keys().next().value);
    covers.set(url,img);
    setTimeout(()=>{if(covers.get(url)===img)covers.delete(url)},20000);
  }).catch(()=>{});
}
function Photo({item,mode,alt,large,logo,ready,failed}){
  const ref=useRef(null);
  const {fit,x,y}=frame(item);
  useLayoutEffect(()=>{
    const node=ref.current;
    const cached=covers.get(item.url);
    const img=cached||new Image();
    let active=true;
    const reject=()=>{if(active)failed(item.url)};
    const loaded=async()=>{
      try{
        if(!cached&&img.decode)await img.decode();
        if(active&&img.naturalWidth){if(mode==='pending')ready(img)}
        else reject();
      }catch{reject()}
    };
    if(cached)covers.delete(item.url);
    else {img.decoding='async';img.src=item.url}
    node.replaceChildren(img);
    if(img.complete)loaded();
    else {img.onload=loaded;img.onerror=reject}
    const deadline=setTimeout(()=>{if(!img.complete)reject()},15000);
    return ()=>{clearTimeout(deadline);active=false;img.onload=img.onerror=null};
  },[item.url]);
  useLayoutEffect(()=>{
    const img=ref.current.firstChild;
    img.alt=mode==='shown'?alt:'';
    img.setAttribute('aria-hidden',String(mode!=='shown'));
    img.style.objectFit=logo||large?'contain':fit;
    img.style.objectPosition=logo||large?'center':x+'% '+y+'%';
  },[item.url,mode,alt,logo,large,fit,x,y]);
  return <span ref={ref} className={'tcxLayer '+mode} data-fit={fit}/>;
}
function Gallery({items,alt,logo=false,large=false,suspended=false,nextCover,nextLogo,locks,turn}){
  const host=useRef(null);
  const [visible,observe]=useState(false);
  const [motion,allow]=useState(false);
  const [failed,fail]=useState([]);
  const [shown,show]=useState(()=>covers.has(items[0]?.src)?items[0].src:'');
  const [requested,request]=useState('');
  const [decoded,ready]=useState(null);
  const [prior,retain]=useState('');
  const [pause,stop]=useState(false);
  const [hover,point]=useState(false);
  const valid=items.map(m=>({...m,url:[m.src,m.fallback].find(url=>url&&!failed.includes(url)&&(/^(data:image\/(jpeg|webp|png);base64,|blob:)/.test(url)||safeAdImage(url)))}))
    .filter((m,i,all)=>m.url&&all.findIndex(x=>x.url===m.url)===i);
  const hasItems=valid.length>0;
  useEffect(()=>{
    if(!hasItems)return;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    let intersects=!window.IntersectionObserver;
    function update(){observe(intersects&&!document.hidden);allow(!reduced.matches)}
    const observer=window.IntersectionObserver&&new IntersectionObserver(entries=>{
      intersects=entries[entries.length-1].isIntersecting;update();
    });
    observer?.observe(host.current);
    update();
    document.addEventListener('visibilitychange',update);
    reduced.addEventListener?.('change',update);
    return ()=>{
      observer?.disconnect();
      document.removeEventListener('visibilitychange',update);
      reduced.removeEventListener?.('change',update);
    };
  },[hasItems]);
  useEffect(()=>{
    if(!visible||!motion||suspended||navigator.connection?.saveData||(!nextCover&&!nextLogo))return;
    const timer=setTimeout(()=>{
      if(document.hidden)return;
      for(const url of new Set([nextCover,nextLogo]))prepareCover(safeAdImage(url));
    },3500);
    return ()=>clearTimeout(timer);
  },[visible,motion,suspended,nextCover,nextLogo]);
  const current=valid.find(m=>m.url===shown);
  const previous=valid.find(m=>m.url===prior);
  const index=Math.max(0,valid.indexOf(current));
  const auto=visible&&motion&&!pause&&!hover&&!large&&!logo&&!suspended&&valid.length>1;
  const target=valid.find(m=>m.url===requested);
  const pending=visible&&!suspended&&!previous&&(
    target||(!current?valid[0]:auto&&!navigator.connection?.saveData&&valid[(index+1)%valid.length])
  );
  const next=pending?.url;
  const viewed=useRef(new Set());
  useLayoutEffect(()=>{viewed.current.clear()},[turn]);
  useLayoutEffect(()=>{
    if(!locks||!visible||!motion||!hasItems)return;
    const key=Symbol();
    const seen=viewed.current;
    const complete=()=>valid.every(item=>seen.has(item.url));
    if(!suspended&&!pause&&!hover&&complete())return;
    locks.add(key);
    let release;
    if(current&&!suspended&&!pause&&!hover){
      release=setTimeout(()=>{
        seen.add(current.url);
        if(complete())locks.delete(key);
      },4000);
    }
    return ()=>{clearTimeout(release);locks.delete(key)};
  },[locks,turn,visible,motion,hasItems,suspended,pause,hover,current?.url,valid.length]);
  useEffect(()=>{
    if(!auto||!current||target)return;
    const timer=setTimeout(()=>request(valid[(index+1)%valid.length].url),locks?4250:7500);
    return ()=>clearTimeout(timer);
  },[auto,locks,current?.url,valid[(index+1)%valid.length]?.url,target?.url]);
  useEffect(()=>{
    if(!next||next!==decoded?.getAttribute("src")||!decoded.isConnected||(current&&!target))return;
    if(motion&&current)retain(current.url);
    show(next);request('');ready(null);
  },[next,decoded,current?.url,target?.url,motion]);
  useEffect(()=>{
    if(!prior)return;
    const timer=setTimeout(()=>retain(''),260);
    return ()=>clearTimeout(timer);
  },[prior]);
  function reject(url){
    fail(list=>list.includes(url)?list:list.concat(url));
    request(old=>old===url?'':old);
  }
  if(!hasItems)return logo?null:<div className="tcxEmpty" aria-label="Sin fotografía"><Megaphone aria-hidden="true"/>Sin fotografía</div>;
  const layers=[previous,current,pending].filter(Boolean);
  return <div ref={host} data-fit={frame(current||valid[0]).fit} className={logo?'tcxLogo':large?'tcxLarge':'tcxGallery'}
    onPointerEnter={e=>{if(e.pointerType==='mouse')point(true)}} onPointerLeave={()=>point(false)}>
    {layers.map(item=><Photo key={item.url} item={item} mode={item===current?'shown':item===previous?'prior':'pending'}
      alt={alt} large={large} logo={logo} ready={ready} failed={reject}/>)}
    {!logo&&!large&&<Curve/>}
    {valid.length>1&&<div className="tcxDots">{valid.map((m,i)=><button key={i} type="button"
      aria-label={'Fotografía '+(i+1)} aria-pressed={i===index} onClick={()=>{stop(true);request(m===current?'':m.url)}}/>)}
      {!large&&<button type="button" aria-label={pause?'Reanudar':'Pausar'} onClick={()=>{stop(!pause);point(false)}}><span aria-hidden="true" className={pause?'tcxPlay':'tcxPause'}/></button>}</div>}
  </div>;
}

function BusinessName({name}){
  const title=useRef(null);
  useLayoutEffect(()=>{
    const el=title.current;
    let active=true,width=-1;
    function fit(force=false){
      if(!active||!el.clientWidth||(!force&&width===el.clientWidth))return;
      width=el.clientWidth;
      el.style.removeProperty('font-size');
      const size=parseFloat(getComputedStyle(el).fontSize);
      const probe=document.createElement('span');
      probe.style.cssText='position:absolute;visibility:hidden;white-space:nowrap;max-width:none;width:max-content;font:inherit;letter-spacing:inherit';
      el.appendChild(probe);
      let longest=0;
      for(const word of (name||'').split(/\s+/)){
        probe.textContent=word;
        longest=Math.max(longest,probe.getBoundingClientRect().width);
      }
      probe.remove();
      if(longest>width-1)el.style.fontSize=Math.max(14,Math.floor(size*(width-2)/longest*10)/10)+'px';
    }
    fit();
    let pending;
    const observer=window.ResizeObserver&&new ResizeObserver(()=>{
      cancelAnimationFrame(pending);
      pending=requestAnimationFrame(()=>fit());
    });
    observer?.observe(el);
    document.fonts?.ready.then(()=>fit(true));
    return ()=>{active=false;cancelAnimationFrame(pending);observer?.disconnect()};
  },[name]);
  return <h3 ref={title}>{name}</h3>;
}

export function LocalCard({ad,data,onAction,children}){
  const d=data||presented(ad);
  const [open,set]=useState(false);
  const where=[d.locality||d.sector,d.commune].filter(Boolean).join(', ');
  const location=[d.address,d.locality&&d.sector,where].filter(Boolean).join(' · ');
  const hours=lines(d.hours);
  if(!hours.length&&d.legacyHours)hours.push(d.legacyHours);
  const wa=d.authorized===true&&phone(d.whatsapp,true),tel=phone(d.tel),site=web(d.site);
  const contact=wa?<a href={'https://wa.me/'+wa} rel="noopener noreferrer" target="_blank" onClick={onAction}><Phone aria-hidden="true"/>WhatsApp</a>:null;
  const photos=d.photos||[],logo=d.logo&&<Gallery nextLogo={!photos.length?ad?.nextLogo:undefined} nextCover={!photos.length?ad?.nextCover:undefined} logo items={[d.logo]} alt={'Logo de '+d.businessName}/>;
  const info=<div className="tcxInfo">
    {location&&<div><MapPin/>{location}</div>}
    {hours.map(h=><div key={h}><Clock3/>{h}</div>)}
  </div>;
  const compactHours=d.hours?.mode==='days'?lines(d.hours,true):hours.map(h=>h.replace(/lunes a sábado/i,'Lun a Sáb'));
  const place=d.locality||d.sector||d.commune;
  return <article className="tcxAd">
    <div className="tcxBand"><span><Megaphone aria-hidden="true"/>Publicidad Local</span>{place&&<b>{place}<MapPin aria-hidden="true"/></b>}</div>
    <div className="tcxBody"><div className="tcxCopy">{photos.length>0&&logo}
      {d.category&&<small><Store aria-hidden="true"/>{d.category}</small>}
      <BusinessName name={d.businessName}/><p>{d.headline}</p></div>
      {photos.length?<Gallery locks={ad?.galleryLocks} turn={ad?.rotation} nextLogo={ad?.nextLogo} nextCover={ad?.nextCover} suspended={open} items={photos} alt={d.businessName}/>:logo?<div className="tcxBrand"><Curve/>{logo}</div>:<div className="tcxEmpty"><Megaphone/>Sin fotografía</div>}</div>
    <div className="tcxFoot">
      {(where||compactHours.length>0)&&<div className="tcxInfo">
        {where&&<div><MapPin aria-hidden="true"/>{where}</div>}
        {compactHours.length>0&&<div><Clock3 aria-hidden="true"/>{compactHours.join(' · ')}</div>}
      </div>}
      <div className="tcxButtons"><button type="button" onClick={()=>{set(true);onAction?.()}}>Ver detalle</button>{contact}</div>
    </div>
    {open&&<Modal title="Publicidad local" close={()=>set(false)}>
      <div className="tcxDetail">{logo}<small>{d.category}</small><h2>{d.businessName}</h2>
        {photos.length>0&&<Gallery large items={photos} alt={d.businessName}/>}
        <strong>{d.headline}</strong>{d.detail&&d.detail!==d.headline&&<p>{d.detail}</p>}
        {d.products&&<p><b>Productos y servicios</b><br/>{d.products}</p>}{info}
        <div className="tcxButtons">{contact}{tel&&<a href={'tel:+'+tel} onClick={onAction}>Llamar +{tel}</a>}
          {site&&<a href={site} target="_blank" rel="noopener noreferrer" onClick={onAction}>Sitio comercial</a>}</div>{children}
      </div></Modal>}
  </article>;
}
