import type {ReactNode} from 'react';
export function LocalLauncher(props:{campaign?:unknown;lead?:unknown;reload:()=>unknown}):ReactNode;
export function LocalEditor(props:{initialCommune?:string;attribution?:unknown;onSaved:(data:any)=>void;onClose:()=>void}):ReactNode;
