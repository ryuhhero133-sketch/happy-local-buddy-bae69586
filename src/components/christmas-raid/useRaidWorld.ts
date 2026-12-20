import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import "./raid.css";

export const RAID_MAP = "christmas_boss_line";
export type RaidMode = "public" | "solo" | "party";
export type Ground = { id:string; kind:string; x:number; y:number };
export type RaidMob = { id:number; sp:string; hp:number; max:number; x:number; y:number; variant?:"ancestral"|"black_mitic"; surprise?:boolean; metal_drop?:boolean };
export type RaidEvent = { seq?:number; kind?:string; name?:string; damage?:number; target?:string; ult?:boolean; resist?:boolean; skill?:string; hits?:{name:string;hp:number}[]; at?:string };
export type RaidState = {admitted:boolean;now:string;server_version:number;items:Record<string,number>;
 room?:{id:string;stage_at:string;wave:number;black:boolean;hp:number;kills:number;revision:number;drops:Ground[];weather?:string;weather_until?:string|null;mobs?:RaidMob[];aim_right:boolean;last_ultimate?:string;notice?:string|null;expires_at?:string;skill_until?:string|null;skill_x?:number;skill_y?:number;skill_radius?:number;skill_name?:string;skill_seq?:number;skill_event?:RaidEvent|null;combat_event?:RaidEvent|null};
 score:number;x:number;y:number;hit?:string;ult?:string;self_hp?:number;self_skill_seq?:number;players?:{name:string;score:number;x:number;y:number;hp?:number;avatar?:string;leader?:string}[];ranking?:{name:string;score:number}[];
 weekly?:{rank:number;score:number;rewards:Record<string,number>}|null;
 reward?:{item:string;qty:number;label?:string}};
export const raidNames:Record<string,string>={knowledge_fruit:"Fruta do Conhecimento",fibra:"Fibra",cr_red:"Cristal Vermelho",chest:"Baú Roxo (Épico)",chest_green:"Baú Verde",ferro:"Ferro (metal)",pedra:"Pedra",lenha:"Lenha"};
export const raidError=(e:unknown)=>{
 const raw=String(e??"").trim();
 const friendly=Object.entries({
 insufficient_crystals:"Cristais Vermelhos insuficientes. Cada entrada custa 300 Cristais Vermelhos.",party_required:"Forme um grupo para entrar nessa modalidade.",
 outside_schedule:"O evento abre das 17h às 18h, das 20h às 21h e das 22h às 23h (horário de Brasília).",
 daily_limit:"Limite de 3 entradas por dia atingido. Volte depois da meia-noite de Brasília.",
 team_required:"Coloque um Pokémon no time.",season_closed:"A temporada terminou.",already_taken:"Outro treinador recolheu este prêmio.",
 move_closer:"Chegue mais perto do prêmio.",inventory_full:"Mochila cheia.",room_finished:"A sala já terminou.",
 weekly_cooldown:"Você já resgatou a recompensa dos últimos 7 dias.",
 stale:"Seu save mudou em outra aba. Recarregue antes de tentar novamente.",
 save_conflict:"Seu save mudou em outra aba. Recarregue antes de tentar novamente.",
 save_unavailable:"O save ainda não está pronto. Aguarde carregar e tente novamente.",
 save_failed:"Não foi possível salvar o progresso antes de entrar. Tente novamente.",
 checkpoint_unavailable:"Não foi possível confirmar o save. Recarregue e tente novamente.",
 confirmation_unknown:"Não foi possível confirmar a ação no servidor. Recarregue antes de repetir.",
 mutation_failed:"Não foi possível concluir a ação no servidor. Tente novamente.",
 entry_required:"Você precisa entrar no evento para fazer isso.",
 invalid_mode:"Modalidade inválida. Escolha Pública, Meu grupo ou Solo.",
 invalid_action:"Ação inválida no evento.", invalid_target:"Esse inimigo já foi derrotado.",
 not_fighting:"A luta não está ativa agora.",
 unauthenticated:"Entre na sua conta para participar do evento.",
 save_incomplete:"Seu save na nuvem está incompleto. Jogue um pouco e tente novamente.",
 missing_raid_receipt:"Resposta incompleta do servidor. Recarregue e tente novamente.",
 invalid_raid_receipt:"Resposta inválida do servidor. Recarregue e tente novamente.",
 }).find(([k])=>raw.includes(k))?.[1];
 if(friendly)return friendly;
 const detail=raw.replace(/^Error:\s*/i,"").trim();
 if(detail&&detail.length<=90&&/^[a-z0-9_ .:-]+$/i.test(detail)){
   return `Não foi possível sincronizar a ilha (${detail.replaceAll("_"," ")}). Tente novamente.`;
 }
 return "Não foi possível sincronizar a ilha. Tente novamente.";
};
async function rpc(action:string,arg=""):Promise<RaidState>{
 const {data,error}=await (supabase as any).rpc("christmas_raid",{p_action:action,p_arg:arg});
 if(error||!data?.ok)throw Error(error?.message??data?.reason);return data;
}
export function useRaidWorld(active:boolean,position:()=>{x:number;y:number},onExpired:()=>void){
 const [state,setState]=useState<RaidState|null>(null),[time,clock]=useState(Date.now);
 const callbacks=useRef({position,onExpired});callbacks.current={position,onExpired};
 const live=useRef<RaidState|null>(null),offset=useRef(0),epoch=useRef(0),nextHit=useRef(0),pendingHit=useRef(false);
 function accept(s:RaidState){
   if(live.current?.room&&s.room?.id===live.current.room.id&&s.room.revision<live.current.room.revision)return;
   const t=Date.parse(s.now);offset.current=t-Date.now();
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
   void refresh();const poll=setInterval(refresh,1500);
   const step=setInterval(async()=>{if(stopped)return;clock(Date.now()+offset.current);
     if(!live.current?.room||moving)return;const p=callbacks.current.position();const key=`${p.x},${p.y}`;
     if(key===last)return;moving=true;
     try{const s=await rpc("move",key);if(!stopped){accept(s);last=key;}}catch{}finally{moving=false;}
   },1050);
   return()=>{stopped=true;++epoch.current;clearTimeout(refreshTimer);clearInterval(poll);clearInterval(step);if(ch)void supabase.removeChannel(ch);live.current=null;setState(null);nextHit.current=0;};
 },[active]);
 async function strike(id:number){
   const s=live.current,t=Date.now()+offset.current;
   if(!s?.room||!s.room.mobs?.some(m=>Number(m.id)===id)||pendingHit.current||t<nextHit.current||t<Date.parse(s.room.stage_at)||s.room.wave<1||s.room.wave>4||s.room.hp<=0)return;
   const generation=epoch.current;pendingHit.current=true;nextHit.current=t+3050;
   try{const ult=!s.ult||t-Date.parse(s.ult)>=30500;const result=await rpc(ult?"ultimate":"hit",String(id));
     if(generation===epoch.current){accept(result);return {damage:result.score-s.score,ult};}
   }catch{/* The next status reconciles cooldowns and competing hits. */}finally{pendingHit.current=false;}
 }
 const room=state?.room;const wait=room?Math.max(0,Math.ceil((Date.parse(room.stage_at)-time)/1000)):0;
 return {state,room,time,wait,accept,strike};
}
