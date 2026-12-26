import React,{useEffect,useRef,useState} from 'react';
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
function Gallery({items,alt,logo=false,large=false}){
  const [failed,fail]=useState([]);
  const [current,select]=useState('');
  const [pause,stop]=useState(false);
  const valid=items.map(m=>({...m,url:[m.src,m.fallback].find(url=>url&&!failed.includes(url)&&(/^(data:image\/(jpeg|webp|png);base64,|blob:)/.test(url)||safeAdImage(url)))})).filter(m=>m.url);
  useEffect(()=>{
    if(!large&&!logo&&valid.length>1){
      for(const {url} of valid.slice(1)){const image=new Image();image.src=url}
    }
  },[items.map(m=>m.src).join('|'),large,logo]);
  const index=Math.max(0,valid.findIndex(m=>m.url===current));
  const item=valid[index],next=valid[(index+1)%valid.length]?.url;
  useEffect(()=>{
    if(pause||large||valid.length<2)return;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    const timer=setInterval(()=>{if(!reduced.matches&&!document.hidden)select(next)},7500);
    return ()=>clearInterval(timer);
  },[next,valid.length,pause,large]);
  if(!item)return logo?null:<div className="tcxEmpty" aria-label="Sin fotografía"><Megaphone aria-hidden="true"/>Sin fotografía</div>;
  const {fit,x,y}=frame(item);
  return <div data-fit={fit} className={logo?'tcxLogo':large?'tcxLarge':'tcxGallery'} onPointerEnter={e=>{if(e.pointerType==='mouse')stop(true)}}>
    <img key={item.url} src={item.url} alt={alt} style={{objectFit:logo||large?'contain':fit,objectPosition:logo||large?'center':x+'% '+y+'%'}}
      onError={()=>fail(list=>list.concat(item.url))}/>
    {!logo&&!large&&<Curve/>}
    {valid.length>1&&<div className="tcxDots">{valid.map((m,i)=><button key={i} type="button"
      aria-label={'Fotografía '+(i+1)} aria-pressed={i===index} onClick={()=>{stop(true);select(m.url)}}/>)}
      {!large&&<button type="button" aria-label={pause?'Reanudar':'Pausar'} onClick={()=>stop(!pause)}><span aria-hidden="true" className={pause?'tcxPlay':'tcxPause'}/></button>}</div>}
  </div>;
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
  const photos=d.photos||[],logo=d.logo&&<Gallery logo items={[d.logo]} alt={'Logo de '+d.businessName}/>;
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
      <h3>{d.businessName}</h3><p>{d.headline}</p></div>
      {photos.length?<Gallery items={photos} alt={d.businessName}/>:logo?<div className="tcxBrand"><Curve/>{logo}</div>:<div className="tcxEmpty"><Megaphone/>Sin fotografía</div>}</div>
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
