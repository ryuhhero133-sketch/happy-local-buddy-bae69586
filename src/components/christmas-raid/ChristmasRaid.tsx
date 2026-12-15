import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import redArena from "@/RED LINE.png";
import bossArena from "@/BOSSS LINE.png";
import egg from "@/ambiente/Egg selado ancestral.webp";
import mewtwo from "@/ambiente/MEWTWO ANCESTRAL.webp";
import lugia from "@/ambiente/ancestral/lugia-shiny-ancestral.webp";
import charizard from "@/assets/charizard-shiny.gif";
import "./raid.css";

type Ground = { id: string; kind: string; x: number; y: number };
export type RaidState = { admitted: boolean; fee?: number; now: string; server_version: number; items: Record<string,number>;
  room?: { id: string; wave: number; stage_at: string; hp: number; black: boolean; kills: number; revision: number; drops: Ground[]; aim_right:boolean;aim_name?:string;last_ultimate?:string };
  players?: { name: string; score: number; x: number; y: number }[]; score: number; x: number; y: number; hit?: string; ult?: string;
  reward?: {item:string;qty:number;label?:string} };
const names: Record<string,string>={fibra:"Fibra",knowledge_fruit:"Fruta do Conhecimento",cr_red:"Cristal Vermelho",chest:"Caixa épica"};
const icons:Record<string,string>={fibra:"🌿",knowledge_fruit:"🍇",cr_red:"💎",chest:"🎁"};
export const raidError=(s:string)=> Object.entries({
  insufficient_crystals:"Cristais Vermelhos insuficientes.", room_finished:"Esta sala já venceu hoje. Escolha outra modalidade.",
  cooldown:"Habilidade recarregando.", already_taken:"Outro treinador pegou este drop primeiro.", move_closer:"Toque no chão perto do prêmio e depois em Coletar.",
  party_required:"Forme um grupo antes de entrar.",team_required:"Coloque um Pokémon no time.",inventory_full:"Este item não cabe na mochila.",
  season_closed:"A temporada natalina terminou.",stale:"Recarregue o jogo para sincronizar a mochila.",save_conflict:"Recarregue para sincronizar o save.",
  confirmation_unknown:"Confirmação interrompida. Recarregue para consultar o save.",not_fighting:"Aguarde o início da batalha.",
}).find(([key])=>s.includes(key))?.[1]??"Não foi possível confirmar a ação no servidor.";
const clock=(n:number)=>`${Math.floor(n/60)}:${String(n%60).padStart(2,"0")}`;
export function ChristmasRaid({close,mutate}:{close:()=>void;mutate:(action:string,arg:string)=>Promise<RaidState>}) {
 const [s,set]=useState<RaidState|null>(null),[now,tick]=useState(Date.now()),[msg,note]=useState(""),[mode,choose]=useState("public"),[busy,wait]=useState(false),[selected,pick]=useState<Ground|null>(null),[receipt,show]=useState(""),[fx,blast]=useState(false);
 const offset=useRef(0),locked=useRef(false),mounted=useRef(true);
 const apply=useCallback((v:RaidState)=>{if(!mounted.current)return; offset.current=Date.parse(v.now)-Date.now(); set(old=>old?.room&&(!v.room||old.room.id===v.room.id&&old.room.revision>v.room.revision)?old:v);},[]);
 const rpc=useCallback(async(action:string,arg="")=>{const {data,error}=await (supabase as any).rpc("christmas_raid",{p_action:action,p_arg:arg});if(error||!data?.ok)throw Error(error?.message??data?.reason);return data as RaidState;},[]);
 const refresh=useCallback(()=>rpc("status").then(apply).catch(()=>{if(mounted.current)note("Sem conexão com a arena. Tentando reconectar…");}),[rpc,apply]);
 useEffect(()=>{mounted.current=true;void refresh();const t=setInterval(()=>tick(Date.now()),250),p=setInterval(refresh,5000);return()=>{mounted.current=false;clearInterval(t);clearInterval(p);};},[refresh]);
 const room=s?.room;
 useEffect(()=>{if(!room)return;let timer:ReturnType<typeof setTimeout>|undefined;
   const ch=supabase.channel(`christmas:${room.id}`).on("postgres_changes",{schema:"public",table:"christmas_raid_rooms",event:"UPDATE",filter:`id=eq.${room.id}`},()=>{if(!timer)timer=setTimeout(()=>{timer=undefined;void refresh();},150);}).subscribe();
   return()=>{clearTimeout(timer);void supabase.removeChannel(ch);};},[room?.id,refresh]);
 const act=async(action:string,arg="")=>{if(locked.current)return;locked.current=true;wait(true);note("");
   try{const v=action==="join"||action==="claim"?await mutate(action,arg):await rpc(action,arg);apply(v);
     if(action==="claim"&&v.reward){pick(null);show(v.reward.label??`${v.reward.qty} × ${names[v.reward.item]??v.reward.item}`);}
   }catch(e){note(raidError(String(e)));void refresh();}finally{locked.current=false;if(mounted.current)wait(false);}
 };
 const elapsed=room?Math.floor((now+offset.current-Date.parse(room.stage_at))/1000):0,beat=Math.max(0,elapsed)%18;
 const remain=(stamp:string|undefined,cd:number)=>stamp?Math.max(0,Math.ceil((Date.parse(stamp)+cd*1000-now-offset.current)/1000)):0;
 const enemy=room?.wave===3?"Mewtwo Ancestral":room?.black?"Charizard Black Mítico":room?.wave===2?"Lugia Ancestral":"Guardião da Geada";
 useEffect(()=>{if(room?.last_ultimate&&Date.now()+offset.current-Date.parse(room.last_ultimate)<1600)blast(true);},[room?.last_ultimate]);
 return <div className="xr-back"><section className="xr" role="dialog" aria-modal="true" aria-label="Ilha dos Boss Natalinos">
 <header><div><small>TEMPORADA DE NATAL · ATÉ 01 JAN UTC</small><h2>Ilha dos Boss Natalinos</h2></div><button onClick={close}>Fechar ×</button></header>
 {!room?<div className="xr-lobby" style={{backgroundImage:`linear-gradient(0deg,#100e28 4%,#100e28bb 65%,transparent),url("${bossArena}")`}}>
 <img src={egg} alt="Ovo ancestral flutuante"/><h3>Expedição à Boss Line</h3><p>Ondas de 5 minutos → Red Line → Mewtwo Ancestral. O dano e os prêmios no chão são compartilhados por todos na sala.</p>
 <label>Sala <select value={mode} onChange={e=>choose(e.target.value)}><option value="public">Pública · todos juntos</option><option value="party">Meu grupo</option><option value="solo">Solo</option></select></label>
 <button disabled={!s||busy} onClick={()=>act("join",mode)}>Confirmar entrada · {s?.fee??20} 💎 vermelhos</button>
 <small>Uma sala por dia UTC. Voltar à mesma sala não custa outra entrada.</small></div>:<>
 <div className="xr-stats"><b>{room.wave===1?"Onda 1 · Geada":room.wave===2?"Onda 2 · Red Line":room.wave===3?"Boss Line":"Vitória!"}</b><span>{elapsed<0?`Eclosão ${clock(-elapsed)}`:room.wave<=2?`Próxima onda ${clock(Math.max(0,300-elapsed))}`:`Tempo ${clock(elapsed)}`}</span><span>Score {s.score} · {room.kills} abates</span></div>
 <div className={`xr-field ${fx?"xr-ultimate":""}`} onAnimationEnd={e=>{if(e.target===e.currentTarget)blast(false);}} style={{backgroundImage:`url("${room.wave===2?redArena:bossArena}")`}}
 onClick={e=>{const b=e.currentTarget.getBoundingClientRect();void act("move",`${Math.max(8,Math.min(92,Math.round(100*(e.clientX-b.left)/b.width)))},${Math.max(30,Math.min(88,Math.round(100*(e.clientY-b.top)/b.height)))}`);}}>
 {room.wave<4&&<><div className="xr-hp"><b>{elapsed<0?"Ovos em incubação":enemy}</b><progress max={10000} value={room.hp}/></div>
 {elapsed>=0&&beat>=11&&<div className={`xr-warning ${room.aim_right?"right":""}`}>{beat<15?`⚠ Mira: ${room.aim_name??"treinador"}`:"✦ Contra-ataque"}</div>}
 <img className={`xr-enemy ${room.wave===3?"final":""}`} src={elapsed<0?egg:room.wave===3?mewtwo:room.wave===2&&!room.black?lugia:charizard} alt={elapsed<0?"Ovo ancestral":enemy}/></>}
 {s.players?.map((p,i)=><span key={i} className="xr-trainer" style={{left:p.x+"%",top:p.y+"%"}}>♦ {p.name}</span>)}
 {room.drops.map(o=><button key={o.id} className="xr-drop" style={{left:o.x+"%",top:o.y+"%"}} aria-label={names[o.kind]} onClick={e=>{e.stopPropagation();pick(o);}}>{icons[o.kind]}</button>)}
 </div><div className="xr-controls"><button disabled={busy||elapsed<0||room.wave===4||remain(s.hit,3)>0} onClick={()=>act("hit")}>Atacar {remain(s.hit,3)||""}</button>
 <button disabled={busy||elapsed<0||room.wave===4||remain(s.ult,30)>0||remain(s.hit,3)>0} onClick={()=>act("ultimate")}>✦ Ultimate {remain(s.ult,30)||""}</button>
 <small>Toque no chão para mover. Saia da área marcada antes da ultimate. Após 5:00, derrote o adversário para avançar.</small></div>
 {selected&&<div className="xr-controls"><b>{names[selected.kind]}</b><button disabled={busy} onClick={()=>act("move",`${selected.x},${selected.y}`)}>Aproximar</button><button disabled={busy} onClick={()=>act("claim",selected.id)}>Coletar</button><button onClick={()=>pick(null)}>×</button></div>}
 <details><summary>Placar da sala · {s.players?.length} treinador(es)</summary>{s.players?.map((p,i)=><div key={i}>{i+1}. {p.name} — {p.score}</div>)}</details></>}
 {msg&&<p role="status">{msg}</p>}{receipt&&<aside className="xr-receipt"><small>PRÊMIO COLETADO</small><h3>{receipt}</h3><p>Adicionado à sua mochila.</p><button onClick={()=>show("")}>Continuar</button></aside>}
 </section></div>;
}
