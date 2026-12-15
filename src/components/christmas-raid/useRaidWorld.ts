import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import "./raid.css";

export const RAID_MAP = "christmas_boss_line";
export type RaidMode = "public" | "solo" | "party";
export type Ground = { id:string; kind:string; x:number; y:number };
export type RaidState = {admitted:boolean;now:string;server_version:number;items:Record<string,number>;
 room?:{id:string;stage_at:string;wave:number;black:boolean;hp:number;kills:number;revision:number;drops:Ground[];aim_right:boolean;last_ultimate?:string};
 score:number;x:number;y:number;hit?:string;ult?:string;players?:{name:string;score:number;x:number;y:number}[];
 reward?:{item:string;qty:number;label?:string}};
export const raidNames:Record<string,string>={knowledge_fruit:"Fruta do Conhecimento",fibra:"Fibra",cr_red:"Cristal Vermelho",chest:"Caixa épica"};
export const raidError=(e:unknown)=>Object.entries({
 insufficient_crystals:"São necessários 20 Cristais Vermelhos.",party_required:"Forme um grupo para entrar nessa modalidade.",
 team_required:"Coloque um Pokémon no time.",season_closed:"A temporada terminou.",already_taken:"Outro treinador recolheu este prêmio.",
 move_closer:"Chegue mais perto do prêmio.",inventory_full:"Mochila cheia.",room_finished:"A sala já terminou.",
 stale:"Seu save mudou. Recarregue antes de tentar novamente.",
}).find(([k])=>String(e).includes(k))?.[1]??"Não foi possível sincronizar a ilha. Tente novamente.";
async function rpc(action:string,arg=""):Promise<RaidState>{
 const {data,error}=await (supabase as any).rpc("christmas_raid",{p_action:action,p_arg:arg});
 if(error||!data?.ok)throw Error(error?.message??data?.reason);return data;
}
export function useRaidWorld(active:boolean,position:()=>{x:number;y:number},onExpired:()=>void){
 const [state,setState]=useState<RaidState|null>(null),[time,clock]=useState(Date.now);
 const callbacks=useRef({position,onExpired});callbacks.current={position,onExpired};
 const live=useRef<RaidState|null>(null),offset=useRef(0),epoch=useRef(0),nextHit=useRef(0),pendingHit=useRef(false),spawnAt=useRef(0);
 function accept(s:RaidState){
   if(live.current?.room&&s.room?.id===live.current.room.id&&s.room.revision<live.current.room.revision)return;
   const t=Date.parse(s.now);offset.current=t-Date.now();
   if(s.room&&live.current?.room?.id===s.room.id&&s.room.kills>live.current.room.kills)spawnAt.current=t+1800;
   live.current=s;setState(s);clock(t);
 }
 useEffect(()=>{
   if(!active)return;
   let stopped=false,reading=false,moving=false,last="",refreshTimer:ReturnType<typeof setTimeout>|undefined;
   let ch:ReturnType<typeof supabase.channel>|undefined;
   const refresh=async()=>{if(stopped||reading)return;reading=true;
     try{const s=await rpc("status");if(stopped)return;if(!s.room){callbacks.current.onExpired();return;}accept(s);
       if(!ch){ch=supabase.channel(`world-raid:${s.room.id}`).on("postgres_changes",{event:"UPDATE",schema:"public",table:"christmas_raid_rooms",filter:`id=eq.${s.room.id}`},()=>{
         if(!refreshTimer)refreshTimer=setTimeout(()=>{refreshTimer=undefined;void refresh();},120);
       }).subscribe();}
     }catch{/* periodic resync */}finally{reading=false;}
   };
   void refresh();const poll=setInterval(refresh,3500);
   const step=setInterval(async()=>{if(stopped)return;clock(Date.now()+offset.current);
     if(!live.current?.room||moving)return;const p=callbacks.current.position();const key=`${p.x},${p.y}`;
     if(key===last)return;moving=true;
     try{const s=await rpc("move",key);if(!stopped){accept(s);last=key;}}catch{}finally{moving=false;}
   },1050);
   return()=>{stopped=true;++epoch.current;clearTimeout(refreshTimer);clearInterval(poll);clearInterval(step);if(ch)void supabase.removeChannel(ch);live.current=null;setState(null);nextHit.current=0;spawnAt.current=0;};
 },[active]);
 async function strike(id:number){
   const s=live.current,t=Date.now()+offset.current;
   if(!s?.room||id!==-1-(s.room.kills*10+s.room.wave)||pendingHit.current||t<nextHit.current||t<spawnAt.current||t<Date.parse(s.room.stage_at)||s.room.wave===4||s.room.hp<=0)return;
   const generation=epoch.current;pendingHit.current=true;nextHit.current=t+3050;
   try{const ult=!s.ult||t-Date.parse(s.ult)>=30500;const result=await rpc(ult?"ultimate":"hit");
     if(generation===epoch.current){accept(result);return {damage:result.score-s.score,ult};}
   }catch{/* The next status reconciles cooldowns and competing hits. */}finally{pendingHit.current=false;}
 }
 const room=state?.room;const wait=room?Math.max(0,Math.ceil((Math.max(Date.parse(room.stage_at),spawnAt.current)-time)/1000)):0;
 return {state,room,time,wait,accept,strike};
}
