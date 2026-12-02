// Livro social — Guilda, Party, Amigos e Salas de Dungeon.
// Os dados continuam vindo por props/RPCs; esta tela só apresenta e chama os
// mesmos callbacks existentes. Salas e entrada em dungeon ainda são prévia.
import { useState } from "react";
import type { Guild, GuildElement } from "@/game/guild";
import { GUILD_ELEMENTS, bonusesFor } from "@/game/guild";
import { GUILD_MISSIONS, type GuildMission } from "@/game/guildMissions";
import type { GuildInvite } from "@/lib/guildApi";
import type { FriendEntry } from "@/game/guildMissions";
import type { PartyRow, PartyMemberRow, PartyInviteRow } from "@/game/party";
import { PARTY_MAX } from "@/game/party";
import { publicMapName } from "@/game/mapLabels";
import meadowImg from "@/assets/worldmap-meadow.webp";
import iceImg from "@/assets/worldmap-ice.webp";
import ruinsImg from "@/assets/worldmap-ruins.webp";
import "./guild-panel.css";

export type GuildSubTab = "missoes" | "membros" | "party" | "salas" | "amigos";

type Props = {
  guild: Guild | null;
  guildLoading: boolean;
  invites: GuildInvite[];
  friends: FriendEntry[];
  party: { party: PartyRow; members: PartyMemberRow[] } | null;
  partyInvites: PartyInviteRow[];
  partyOutgoingInvites: PartyInviteRow[];
  partyOnlineMemberCount: number;
  partyRewardMultiplier: number;
  missionProgress: Record<string, number>;
  claimedMissions: string[];
  myId: string;
  myName: string;
  myLevel: number;
  myGold: number;
  mySpecies: string | null;
  portraits?: Partial<Record<string, string>>;
  /** Foto do treinador por player_id; usa a skin real quando disponível. */
  profilePhotos?: Record<string, string>;
  initialSub?: GuildSubTab;
  /** Muda a cada abertura para o painel voltar à aba inicial. */
  openNonce?: number;
  onCreateGuild: (name: string, element: GuildElement) => void;
  onInviteUsername: (username: string) => void;
  onAcceptInvite: (inv: GuildInvite) => void;
  onDeclineInvite: (id: string) => void;
  onClaimMission: (m: GuildMission) => void;
  onAddFriend: (name: string) => void;
  onRemoveFriend: (name: string) => void;
  onPartyAdd: (target: { id: string; name: string }) => void;
  onPartyRemove: (targetId: string) => void;
  onAcceptPartyInvite: (inv: PartyInviteRow) => void;
  onDeclinePartyInvite: (id: string) => void;
  onCancelPartyInvite: (id: string) => void;
  onLeaveParty: () => void;
  onLeaveGuild: () => void;
  onKickMember: (memberId: string) => void;
  onRefresh: () => void;
};

const ROLE_LABEL: Record<string, string> = { leader: "LÍDER", vice: "VICE", member: "MEMBRO" };
const ROLE_COLOR: Record<string, string> = { leader: "#f5cf6b", vice: "#c084fc", member: "#8fb8dd" };
const safeFriends = (friends: FriendEntry[] | undefined) => friends ?? [];
const safePartyInvites = (partyInvites: PartyInviteRow[] | undefined) => partyInvites ?? [];
const safeGuildInvites = (invites: GuildInvite[] | undefined) => invites ?? [];
const isInParty = (party: Props["party"], name: string) =>
  party?.members.some((member) => member.player_name.toLowerCase() === name.toLowerCase()) ?? false;

const ROOMS = [
  {
    id: "hunters",
    tag: "HUNTERS",
    name: "Caçada dos Hunters",
    image: meadowImg,
    desc: "Selva de caçadores, rastros brilhantes e criaturas velozes.",
    reward: "Cristais · Ouro · XP",
  },
  {
    id: "tower",
    tag: "TORRE",
    name: "Torre de Cristal",
    image: iceImg,
    desc: "Andares gelados com guardiões de cristal e um chefe no topo.",
    reward: "Cristais · Pedras · Ouro",
  },
  {
    id: "ruins",
    tag: "HUNTERS",
    name: "Ruínas Ancestrais",
    image: ruinsImg,
    desc: "Salas esquecidas onde cada porta guarda uma memória.",
    reward: "Relíquias · Ouro · XP",
  },
];

function Portrait({ name, image, size = 48, online, ring = "#f5cf6b" }: {
  name: string; image?: string | null; size?: number; online?: boolean; ring?: string;
}) {
  return <span className="guild-avatar" style={{ "--guild-avatar-size": `${size}px`, "--guild-avatar-ring": ring } as React.CSSProperties}
    aria-label={`Foto de ${name}`}>
    {image ? <img src={image} alt="" loading="lazy" draggable={false} /> : <b>{name.slice(0, 1).toUpperCase()}</b>}
    {online != null && <i className={online ? "is-online" : ""} aria-label={online ? "Online" : "Ausente"} />}
  </span>;
}

export function GuildPanel(p: Props) {
  const [sub, setSub] = useState<GuildSubTab>(p.initialSub ?? "missoes");
  const [newGuildName, setNewGuildName] = useState("");
  const [newGuildEl, setNewGuildEl] = useState<GuildElement>("grass");
  const [inviteName, setInviteName] = useState("");
  const [friendName, setFriendName] = useState("");
  const [dungeonNotice, setDungeonNotice] = useState("");
  const g = p.guild;
  const isLeader = !!g && g.founderId === p.myId;
  const isPartyLeader = p.party?.party.leader_id === p.myId;
  const bonus = g ? bonusesFor(g.level) : null;
  const partyOnline = p.party ? p.partyOnlineMemberCount : 0;
  const memberPhoto = (member: { id: string; name: string; leaderSpecies?: string | null }) =>
    p.profilePhotos?.[member.id] ?? p.profilePhotos?.[member.name.toLowerCase()]
    ?? (member.leaderSpecies ? p.portraits?.[member.leaderSpecies] : null) ?? null;
  const partyPhoto = (member: PartyMemberRow) =>
    p.profilePhotos?.[member.player_id] ?? p.profilePhotos?.[member.player_name.toLowerCase()] ?? null;

  const inviteDungeon = (room: typeof ROOMS[number]) => {
    if (!p.party) { setDungeonNotice("Entre em uma party primeiro para convidar seus amigos."); return; }
    setDungeonNotice(`Convite para ${room.name} registrado para ${p.party.members.length} membro(s). A entrada será liberada em breve.`);
  };

  const friendActions = (name: string, isFriend: boolean) => (
    <div className="guild-actions">
      <button type="button" className="guild-btn guild-btn--green" onClick={() => p.onInviteUsername(name)}>+ GUILDA</button>
      {isInParty(p.party, name)
        ? <span className="guild-pill guild-pill--blue">⚔️ NA PARTY</span>
        : <button type="button" className="guild-btn guild-btn--blue" title="Clique no personagem do jogador no mapa para convidar" onClick={() => p.onPartyAdd({ id: "", name })}>+ PARTY</button>}
      <button type="button" className="guild-btn guild-btn--muted" disabled title="Troca em breve">🔒 TROCA</button>
      {isFriend
        ? <button type="button" className="guild-btn guild-btn--rose" onClick={() => p.onRemoveFriend(name)}>− AMIGO</button>
        : <button type="button" className="guild-btn guild-btn--gold" onClick={() => p.onAddFriend(name)}>+ AMIGO</button>}
    </div>
  );

  const tabs: { id: GuildSubTab; label: string; icon: string; badge?: string }[] = [
    { id: "missoes", label: "Missões", icon: "📜", badge: `${GUILD_MISSIONS.length}` },
    { id: "membros", label: "Membros", icon: "🌿", badge: g ? `${g.members.length}` : "0" },
    { id: "party", label: "Party", icon: "⚔️", badge: p.party ? `${p.party.members.length}/${PARTY_MAX}` : "—" },
    { id: "salas", label: "Salas", icon: "🗝️", badge: "3" },
    { id: "amigos", label: "Amigos", icon: "💚", badge: `${p.friends.length}` },
  ];

  return <div className="guild-book">
    <header className={`guild-hero${g ? " has-guild" : ""}`}>
      <div className="guild-hero__crest">
        {g ? <img src={GUILD_ELEMENTS.find((element) => element.id === g.element)?.image} alt="" />
          : <span aria-hidden="true">✦</span>}
      </div>
      <div className="guild-hero__copy">
        <span className="guild-eyebrow">✦ CÍRCULO DE TREINADORES ✦</span>
        <h2>{g ? g.name : "Sua guilda começa aqui"}</h2>
        {g ? <>
          <div className="guild-hero__meta"><span>Nível {g.level}</span><span>{g.members.length} membros</span><span>{p.party ? `Party ${p.party.members.length}/${PARTY_MAX}` : "Sem party"}</span></div>
          <div className="guild-xp"><i style={{ width: `${Math.min(100, (g.xp / Math.max(1, 50 * Math.pow(1.55, g.level - 1))) * 100)}%` }} /></div>
          <div className="guild-bonuses">
            {bonus && <><span>+{Math.round(bonus.xp * 100)}% XP</span><span>+{Math.round(bonus.gold * 100)}% Ouro</span><span>+{Math.round(bonus.capture * 100)}% Captura</span></>}
          </div>
        </> : <p>Crie uma guilda, convide amigos e desbloqueie bônus para todo o grupo.</p>}
      </div>
      {p.party && <div className="guild-hero__squad" aria-label={`Party ativa com ${p.party.members.length} membros`}>
        <span className="guild-hero__squad-label">PARTY ATIVA</span>
        <div className="guild-hero__squad-faces">
          {p.party.members.slice(0, 3).map((member) => <Portrait key={member.player_id} name={member.player_name} image={partyPhoto(member)} size={30} ring={member.player_id === p.party?.party.leader_id ? "#f5cf6b" : "#7dc4ff"} />)}
          {p.party.members.length > 3 && <b className="guild-hero__squad-more">+{p.party.members.length - 3}</b>}
        </div>
        <strong className={p.partyRewardMultiplier > 1 ? "is-on" : ""}>
          {p.partyRewardMultiplier > 1 ? `×${p.partyRewardMultiplier.toFixed(1).replace(".", ",")} Ouro e EXP` : "Bônus ao ficar online"}
        </strong>
      </div>}
      <button type="button" className="guild-refresh" onClick={p.onRefresh} title="Atualizar guilda e party" aria-label="Atualizar guilda e party">↻</button>
    </header>

    <nav className="guild-tabs" aria-label="Seções da guilda">
      {tabs.map((tab) => <button type="button" key={tab.id} className={sub === tab.id ? "is-on" : ""}
        aria-pressed={sub === tab.id} onClick={() => { setSub(tab.id); setDungeonNotice(""); }}>
        <span>{tab.icon}</span>{tab.label}<b>{tab.badge}</b>
      </button>)}
    </nav>

    <div className="guild-body">
      {!g && sub === "missoes" && (
        <section className="guild-found">
          <div className="guild-section-title"><span>🏰</span><h3>Fundar uma guilda</h3><small>5000 ouro</small></div>
          <input value={newGuildName} onChange={(event) => setNewGuildName(event.target.value)} placeholder="Nome da guilda" maxLength={18} />
          <div className="guild-elements">{GUILD_ELEMENTS.map((element) => <button type="button" key={element.id}
            className={newGuildEl === element.id ? "is-on" : ""} onClick={() => setNewGuildEl(element.id)} title={element.label}>
            <img src={element.image} alt={element.label} /></button>)}</div>
          <button type="button" className="guild-btn guild-btn--green guild-btn--wide"
            disabled={!newGuildName.trim()} onClick={() => { if (newGuildName.trim()) p.onCreateGuild(newGuildName.trim(), newGuildEl); }}>FUNDAR GUILDA</button>
          <p className="guild-note">Sem guilda? As missões contam do mesmo jeito — o XP de guilda entra quando você entrar em uma.</p>
        </section>
      )}

      {sub === "missoes" && <>
        <div className="guild-section-title"><span>📋</span><h3>Missões da guilda</h3><small>{p.claimedMissions.length}/{GUILD_MISSIONS.length} resgatadas</small></div>
        <div className="guild-missions">{GUILD_MISSIONS.map((mission) => {
          const current = Math.min(mission.target, p.missionProgress[mission.id] ?? 0);
          const done = current >= mission.target;
          const claimed = p.claimedMissions.includes(mission.id);
          return <article key={mission.id} className={`guild-mission${done ? " is-done" : ""}`}>
            <span className="guild-mission__icon">{mission.icon}</span>
            <div className="guild-mission__copy"><strong>{mission.title}</strong><small>{mission.desc}</small>
              <div className="guild-meter"><i style={{ width: `${(current / mission.target) * 100}%` }} /></div>
              <span>{current}/{mission.target} · +{mission.rewardGold} ouro{mission.rewardCrystals ? ` · +${mission.rewardCrystals} 💎` : ""} · +{mission.rewardGuildXp} XP</span>
            </div>
            <button type="button" className="guild-btn guild-btn--green" disabled={!done || claimed} onClick={() => p.onClaimMission(mission)}>
              {claimed ? "✓ RESGATADO" : done ? "RESGATAR" : "EM CURSO"}
            </button>
          </article>;
        })}</div>
      </>}

      {sub === "membros" && <>
        {safeGuildInvites(p.invites).length > 0 && <section className="guild-invite-box">
          <div className="guild-section-title"><span>🏰</span><h3>Convites de guilda</h3><small>{safeGuildInvites(p.invites).length}</small></div>
          {safeGuildInvites(p.invites).map((invite) => <div className="guild-invite-row" key={invite.id}>
            <span><b>{invite.guild_name}</b> <small>de {invite.from_username}</small></span>
            <button type="button" className="guild-btn guild-btn--green" onClick={() => p.onAcceptInvite(invite)}>ENTRAR</button>
            <button type="button" className="guild-btn guild-btn--muted" onClick={() => p.onDeclineInvite(invite.id)}>X</button>
          </div>)}
        </section>}
        {safePartyInvites(p.partyInvites).length > 0 && <section className="guild-invite-box">
          <div className="guild-section-title"><span>✉️</span><h3>Convites de party</h3></div>
          {safePartyInvites(p.partyInvites).map((invite) => <div className="guild-invite-row" key={invite.id}>
            <span><b>{invite.party_name}</b> <small>de {invite.from_name}</small></span>
            <button type="button" className="guild-btn guild-btn--green" onClick={() => p.onAcceptPartyInvite(invite)}>ACEITAR</button>
            <button type="button" className="guild-btn guild-btn--muted" onClick={() => p.onDeclinePartyInvite(invite.id)}>X</button>
          </div>)}
        </section>}
        {!g ? <div className="guild-empty">
          <span aria-hidden="true">🏰</span><strong>Sua guilda ainda não existe.</strong>
          <p>Crie uma guilda ou aceite um convite acima.</p>
          <button type="button" className="guild-btn guild-btn--green" onClick={() => setSub("missoes")}>CRIAR GUILDA</button>
        </div> : <>
          <div className="guild-input-row"><input value={inviteName} onChange={(event) => setInviteName(event.target.value)} placeholder="Username para convidar" />
            <button type="button" className="guild-btn guild-btn--green" onClick={() => { if (inviteName.trim()) { p.onInviteUsername(inviteName.trim()); setInviteName(""); } }}>CONVIDAR</button></div>
          <div className="guild-members">{g.members.map((member) => {
            const isMe = member.id === p.myId;
            const isFriend = safeFriends(p.friends).some((friend) => friend.name.toLowerCase() === member.name.toLowerCase());
            return <article key={member.id} className="guild-member">
              <Portrait name={member.name} image={memberPhoto(member)} size={52} ring={ROLE_COLOR[member.role ?? "member"]} />
              <div className="guild-member__copy"><strong>{member.name} {isMe && <small>(você)</small>}</strong>
                <span>Nv. {member.level} <i className="guild-role" style={{ color: ROLE_COLOR[member.role ?? "member"] }}>{ROLE_LABEL[member.role ?? "member"]}</i></span>
                {!isMe && friendActions(member.name, isFriend)}
              </div>
              {isLeader && !isMe && <button type="button" className="guild-btn guild-btn--rose" onClick={() => p.onKickMember(member.id)}>EXPULSAR</button>}
            </article>;
          })}</div>
          <button type="button" className="guild-btn guild-btn--muted guild-btn--wide" onClick={p.onLeaveGuild}>SAIR DA GUILDA</button>
        </>}
      </>}

      {sub === "party" && <section className="guild-party">
        <div className="guild-section-title"><span>⚔️</span><h3>{p.party?.party.name ?? "Sua party"}</h3><small>{p.party ? `${partyOnline}/${p.party.members.length} online` : "Até 5 treinadores"}</small></div>
        <div className={`guild-party-bonus${p.partyRewardMultiplier > 1 ? " is-on" : ""}`}>
          <span className="guild-party-bonus__icon">✦</span>
          <div><strong>{p.partyRewardMultiplier > 1 ? `Bônus ativo ×${p.partyRewardMultiplier.toFixed(1).replace(".", ",")}` : "Bônus de party"}</strong>
            <small>{p.partyRewardMultiplier > 1 ? "Ouro e EXP para todos os membros online." : "Com 2 membros online: ×1,5 Ouro e EXP. Com VIP: ×2,5."}</small></div>
        </div>
        {!p.party ? <div className="guild-empty">
          <span aria-hidden="true">🫧</span><strong>Sua party está esperando.</strong>
          <p>Clique em outro jogador no mapa e escolha <b>JUNTAR À PARTY</b>. Até 5 amigos podem entrar.</p>
        </div> : <>
          <div className="guild-party-list">{p.party.members.map((member) => {
            const online = Math.abs(Date.now() - new Date(member.last_seen).getTime()) < 90_000;
            const leader = member.player_id === p.party?.party.leader_id;
            return <article key={member.player_id} className="guild-party-member">
              <Portrait name={member.player_name} image={partyPhoto(member)} size={48} online={online} ring={leader ? "#f5cf6b" : "#7dc4ff"} />
              <div className="guild-party-member__copy"><strong>{leader ? "👑 " : ""}{member.player_name}{member.player_id === p.myId && <small> (você)</small>} <small>Nv. {member.level}</small></strong>
                <span>{online ? "● online" : "● ausente"}{member.map_id ? ` · ${publicMapName(member.map_id)}` : ""}</span></div>
              {isPartyLeader && member.player_id !== p.myId && <button type="button" className="guild-btn guild-btn--muted" onClick={() => p.onPartyRemove(member.player_id)}>TIRAR</button>}
            </article>;
          })}</div>
          {isPartyLeader && safePartyInvites(p.partyOutgoingInvites).length > 0 && <div className="guild-invite-box">
            <div className="guild-section-title"><span>✉️</span><h3>CONVITES ENVIADOS</h3><small>{safePartyInvites(p.partyOutgoingInvites).length}</small></div>
            {safePartyInvites(p.partyOutgoingInvites).map((invite) => <div className="guild-invite-row" key={invite.id}>
              <span>{invite.target_name}</span><button type="button" className="guild-btn guild-btn--rose" onClick={() => p.onCancelPartyInvite(invite.id)}>CANCELAR</button>
            </div>)}
            <p className="guild-note">Cada convite pendente reserva uma das 5 vagas.</p>
          </div>}
          <button type="button" className="guild-btn guild-btn--muted guild-btn--wide" onClick={p.onLeaveParty}>{isPartyLeader ? "DISSOLVER PARTY" : "SAIR DA PARTY"}</button>
        </>}
      </section>}

      {sub === "salas" && <section className="guild-dungeons">
        <div className="guild-section-title"><span>🗝️</span><h3>Salas da dungeon</h3><small>Mapa Mundi · em breve</small></div>
        <p className="guild-note">As salas farão parte do Mapa Mundi. Você já pode montar o convite da party; a entrada ainda está bloqueada.</p>
        <div className="guild-room-grid">{ROOMS.map((room) => <article className="guild-room" key={room.id}>
          <div className="guild-room__art"><img src={room.image} alt="" draggable={false} /><span>{room.tag}</span></div>
          <div className="guild-room__copy"><strong>{room.name}</strong><p>{room.desc}</p>
            <div className="guild-room__meta"><span>⏱ 30 min</span><span>⚡ 20 energia</span><span>✦ {room.reward}</span></div>
          </div>
          <div className="guild-room__actions">
            <button type="button" className="guild-btn guild-btn--blue" disabled={!p.party} onClick={() => inviteDungeon(room)}>CONVIDAR PARTY</button>
            <button type="button" className="guild-btn guild-btn--muted" disabled title="Entrada em breve">ENTRAR · EM BREVE</button>
          </div>
        </article>)}</div>
        {dungeonNotice && <p className="guild-dungeon-notice" role="status">✦ {dungeonNotice}</p>}
      </section>}

      {sub === "amigos" && <section className="guild-friends">
        <div className="guild-section-title"><span>💚</span><h3>Amigos</h3><small>{p.friends.length}</small></div>
        <div className="guild-input-row"><input value={friendName} onChange={(event) => setFriendName(event.target.value)} placeholder="Username do amigo" />
          <button type="button" className="guild-btn guild-btn--gold" onClick={() => { if (friendName.trim()) { p.onAddFriend(friendName.trim()); setFriendName(""); } }}>+ AMIGO</button></div>
        {safeFriends(p.friends).length === 0 ? <div className="guild-empty">Nenhum amigo ainda. Adicione pelo username e depois convide para a guilda ou party.</div>
          : <div className="guild-friends-list">{safeFriends(p.friends).map((friend) => <article key={friend.name.toLowerCase()} className="guild-friend">
            <Portrait name={friend.name} image={p.profilePhotos?.[friend.name.toLowerCase()]} size={42} ring={isInParty(p.party, friend.name) ? "#7dc4ff" : "#7dd87d"} />
            <div className="guild-friend__copy"><strong>💚 {friend.name}</strong>{isInParty(p.party, friend.name) && <small>⚔️ na party</small>}</div>
            {friendActions(friend.name, true)}
          </article>)}</div>}
      </section>}
    </div>
    <footer className="guild-footer"><span>✦ {p.myName} · Nv. {p.myLevel}</span><span>{g ? `${g.name} · ${g.members.length} membros` : "Sem guilda"} · {p.party ? "Party ativa" : "Sem party"}</span></footer>
  </div>;
}
