import React, { useEffect, useMemo, useRef, useState } from "react";
import { Routes, Route, useNavigate, useParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { Music2, Radio, Plus, Play, Pause, SkipForward, Trash2, LogIn, LogOut, Search, Link as LinkIcon, Headphones, Users, ListMusic, Volume2, AlertCircle, CheckCircle2, RefreshCw } from "lucide-react";
import { supabase, isConfigured } from "./supabase";

const SCHOOL = "โรงเรียนเหนือคลองประชาบำรุง";
const ytId = (input) => {
  try {
    const u = new URL(input);
    if (u.hostname.includes("youtu.be")) return u.pathname.slice(1).split("/")[0];
    if (u.hostname.includes("youtube.com")) return u.searchParams.get("v") || u.pathname.split("/").filter(Boolean).pop();
  } catch {}
  return /^[\w-]{11}$/.test(input.trim()) ? input.trim() : null;
};
const videoUrl = id => `https://www.youtube.com/watch?v=${id}`;
const fmt = s => { if (!s) return "—"; const n=Math.max(0,Math.floor(s)); return `${Math.floor(n/60)}:${String(n%60).padStart(2,"0")}`; };

function SetupNotice(){return <div className="setup"><div className="setup-card"><Brand/><h2>เริ่มตั้งค่า NP MUSIC</h2><p>โปรเจกต์พร้อมใช้งานแล้ว แต่ยังไม่ได้เชื่อมต่อฐานข้อมูล Supabase</p><ol><li>สร้างโปรเจกต์ Supabase</li><li>คัดลอก <code>.env.example</code> เป็น <code>.env</code> แล้วใส่ Project URL และ anon key</li><li>เปิด SQL Editor แล้วรันไฟล์ <code>supabase/schema.sql</code></li><li>สร้างผู้ดูแลใน Authentication → Users แล้วเพิ่ม UUID ลงตาราง <code>admins</code></li></ol><p className="muted">ดูขั้นตอนแบบละเอียดใน README.md ภายในโปรเจกต์</p></div></div>}
function Brand(){return <div className="brand"><img src="/school-logo.png" alt="ตราโรงเรียน"/><div><b>NP <span>MUSIC</span></b><small>{SCHOOL}</small></div></div>}
function Header({sub}){return <header className="top"><Brand/><div className="top-right"><span className="live-dot"/> {sub || "ระบบเพลงส่วนกลาง"}</div></header>}
function ConfigGuard({children}){return isConfigured ? children : <SetupNotice/>}

function Login(){
  const [email,setEmail]=useState(""); const [password,setPassword]=useState(""); const [busy,setBusy]=useState(false); const [err,setErr]=useState("");
  const nav=useNavigate();
  async function submit(e){e.preventDefault();setBusy(true);setErr("");const {error}=await supabase.auth.signInWithPassword({email,password});setBusy(false);if(error)setErr(error.message);else nav("/admin");}
  return <div className="login-wrap"><Header sub="ADMIN ACCESS"/><form className="login-card" onSubmit={submit}><div className="icon-orb"><LogIn/></div><h1>เข้าสู่ระบบผู้ดูแล</h1><p>สำหรับเครื่องหลักและผู้ดูแลระบบเท่านั้น</p><label>อีเมล<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="admin@school.ac.th"/></label><label>รหัสผ่าน<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required placeholder="รหัสผ่าน"/></label>{err&&<div className="error">{err}</div>}<button className="btn primary full" disabled={busy}>{busy?"กำลังเข้าสู่ระบบ…":"เข้าสู่ระบบ"}</button><a className="back-link" href="/">กลับหน้าหลัก</a></form></div>
}
function AdminGate(){const [session,setSession]=useState(undefined);const [allowed,setAllowed]=useState(false);const nav=useNavigate();
 useEffect(()=>{let alive=true;supabase.auth.getSession().then(async({data})=>{if(!alive)return;setSession(data.session);if(data.session){const {data:row}=await supabase.from("admins").select("user_id").eq("user_id",data.session.user.id).maybeSingle();if(alive)setAllowed(!!row);} });const {data:sub}=supabase.auth.onAuthStateChange((_e,s)=>{setSession(s);if(!s)nav("/admin/login");});return()=>{alive=false;sub.subscription.unsubscribe();};},[]);
 if(session===undefined)return <div className="center">กำลังตรวจสอบสิทธิ์…</div>;
 if(!session)return <Login/>;
 if(!allowed)return <div className="center"><h2>บัญชีนี้ไม่มีสิทธิ์ผู้ดูแล</h2><button className="btn" onClick={()=>supabase.auth.signOut()}>ออกจากระบบ</button></div>;
 return <MainPlayer/>;
}

function MainPlayer(){
 const [room,setRoom]=useState(null),[queue,setQueue]=useState([]),[current,setCurrent]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[playing,setPlaying]=useState(false),[playerReady,setPlayerReady]=useState(false),[duration,setDuration]=useState(0),[elapsed,setElapsed]=useState(0);
 const player=useRef(null); const advancing=useRef(false); const navigate=useNavigate();
 const joinUrl=room?`${location.origin}/join/${room.id}`:"";
 async function load(){
   const {data:r,error:e}=await supabase.from("rooms").select("*").eq("active",true).order("created_at",{ascending:false}).limit(1).maybeSingle();
   if(e){setError(e.message);return;}
   if(!r){const {data:newRoom,error:ce}=await supabase.rpc("create_np_room");if(ce){setError(ce.message);return;}setRoom(newRoom);return;}
   setRoom(r);
 }
 async function loadQueue(roomId){const {data,error:e}=await supabase.from("queue").select("*").eq("room_id",roomId).in("status",["queued","playing"]).order("created_at");if(e){setError(e.message);return;}setQueue(data||[]);let now=(data||[]).find(x=>x.status==="playing");if(!now&&(data||[]).some(x=>x.status==="queued")&&!advancing.current){advancing.current=true;try{const {error:advanceError}=await supabase.rpc("admin_next_song",{p_room_id:roomId});if(advanceError){setError(advanceError.message);return;}const {data:refreshed}=await supabase.from("queue").select("*").eq("room_id",roomId).in("status",["queued","playing"]).order("created_at");setQueue(refreshed||[]);now=(refreshed||[]).find(x=>x.status==="playing");}finally{advancing.current=false;}}setCurrent(now||null);}
 useEffect(()=>{load();},[]);
 useEffect(()=>{if(!room)return;loadQueue(room.id);const ch=supabase.channel("main-"+room.id).on("postgres_changes",{event:"*",schema:"public",table:"queue",filter:`room_id=eq.${room.id}`},()=>loadQueue(room.id)).subscribe();return()=>supabase.removeChannel(ch);},[room?.id]);
 useEffect(()=>{
   if(!current)return;
   const start=()=>{if(!window.YT?.Player)return; if(player.current?.loadVideoById){player.current.loadVideoById(current.youtube_id);return;}
     player.current=new window.YT.Player("yt-player",{height:"203",width:"360",videoId:current.youtube_id,playerVars:{autoplay:1,controls:1,playsinline:1,rel:0},events:{onReady:e=>{setPlayerReady(true);e.target.playVideo();},onStateChange:e=>{setPlaying(e.data===1);if(e.data===0)nextSong();},onError:()=>setError("วิดีโอนี้ไม่สามารถเล่นแบบฝังได้")}});};
   if(window.YT?.Player)start();else{window.onYouTubeIframeAPIReady=start;if(!document.getElementById("yt-api")){const s=document.createElement("script");s.id="yt-api";s.src="https://www.youtube.com/iframe_api";document.body.appendChild(s);}}
 },[current?.id]);
 useEffect(()=>{const t=setInterval(()=>{if(player.current?.getCurrentTime){setElapsed(player.current.getCurrentTime()||0);setDuration(player.current.getDuration()||0);}},1000);return()=>clearInterval(t);},[]);
 async function nextSong(){if(busy)return;setBusy(true);const {error:e}=await supabase.rpc("admin_next_song",{p_room_id:room.id});if(e)setError(e.message);setBusy(false);}
 async function control(action){if(!player.current)return;if(action==="play")player.current.playVideo();if(action==="pause")player.current.pauseVideo();if(action==="next")await nextSong();}
 async function remove(id){const {error:e}=await supabase.from("queue").delete().eq("id",id);if(e)setError(e.message);}
 async function signout(){await supabase.auth.signOut();navigate("/admin/login");}
 const waiting=queue.filter(x=>x.status==="queued");
 return <div className="app-shell"><Header sub="MAIN PLAYER • ONLINE"/><main className="dashboard">
  <section className="hero-panel"><div className="hero-head"><div><span className="eyebrow"><Radio size={14}/> CENTRAL JUKEBOX</span><h1>เปิดเพลงไปด้วยกัน</h1><p>เครื่องนี้เป็นศูนย์กลางการเล่นเพลงของโรงเรียน</p></div><button className="btn ghost" onClick={signout}><LogOut size={16}/> ออกจากระบบ</button></div>
   <div className="hero-grid"><div className="now-card"><div className="section-title"><span className="live-dot"/> NOW PLAYING</div><div className="cover"><img src={current?.thumbnail || "/cover-default.svg"} onError={e=>e.currentTarget.src="/cover-default.svg"} alt="ปกเพลง"/><div className="cover-overlay"><Music2 size={42}/></div></div><h2>{current?.title||"ยังไม่มีเพลงกำลังเล่น"}</h2><p className="muted">{current?`ส่งโดย ${current.sender_name||"ไม่ระบุชื่อ"}`:"เพิ่มเพลงผ่าน QR Code เพื่อเริ่มฟังเพลง"}</p><div className="progress"><span style={{width:duration?`${Math.min(100,elapsed/duration*100)}%`:"0%"}}/></div><div className="time-row"><span>{fmt(elapsed)}</span><span>{fmt(duration)}</span></div><div className="controls"><button className="control-btn" onClick={()=>control(playing?"pause":"play")} disabled={!current}>{playing?<Pause/>:<Play/>}</button><button className="control-btn next" onClick={()=>control("next")} disabled={!current||busy}><SkipForward/></button></div><div className="yt-frame"><div id="yt-player"/></div></div>
    <div className="join-card"><div className="section-title"><Users size={16}/> SCAN TO REQUEST</div><p>สแกน QR Code เพื่อส่งเพลงเข้าคิว</p><div className="qr-wrap">{joinUrl?<QRCodeSVG value={joinUrl} size={210} level="H" includeMargin/>:<div className="qr-loading"><RefreshCw className="spin"/></div>}</div><div className="join-url">{joinUrl||"กำลังสร้างห้องเพลง…"}</div><div className="room-code">ROOM ID <b>{room?.id?.slice(0,8).toUpperCase()||"--------"}</b></div></div>
   </div>
  </section>
  <section className="queue-panel"><div className="queue-head"><div><span className="eyebrow"><ListMusic size={14}/> UP NEXT</span><h2>รายการเพลงที่รอเล่น <span className="count">{waiting.length}</span></h2></div><div className="queue-note"><Volume2 size={16}/> เล่นผ่านเครื่องหลักเท่านั้น</div></div>
   {waiting.length===0?<div className="empty"><Headphones size={34}/><b>ยังไม่มีเพลงในคิว</b><span>แชร์ QR Code ให้เพื่อน ๆ ส่งเพลงเข้ามาได้เลย</span></div>:<div className="queue-list">{waiting.map((song,i)=><div className="queue-item" key={song.id}><span className="track-no">{String(i+1).padStart(2,"0")}</span><img src={song.thumbnail||"/cover-default.svg"} onError={e=>e.currentTarget.src="/cover-default.svg"}/><div className="track-info"><b>{song.title||"YouTube video"}</b><small>ส่งโดย {song.sender_name||"ไม่ระบุชื่อ"}</small></div><button className="icon-btn danger" title="ลบเพลง" onClick={()=>remove(song.id)}><Trash2 size={17}/></button></div>)}</div>}
  </section>
 </main>{error&&<div className="toast error-toast" onClick={()=>setError("")}><AlertCircle size={17}/>{error} <span>×</span></div>}</div>
}

function Guest(){
 const {roomId}=useParams();const [room,setRoom]=useState(null),[queue,setQueue]=useState([]),[url,setUrl]=useState(""),[sender,setSender]=useState(""),[title,setTitle]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState(""),[query,setQuery]=useState(""),[results,setResults]=useState([]),[searching,setSearching]=useState(false);
 useEffect(()=>{supabase.from("rooms").select("id,name,active").eq("id",roomId).eq("active",true).maybeSingle().then(({data,error:e})=>{if(e)setError(e.message);setRoom(data);});const load=()=>supabase.from("queue").select("id,title,thumbnail,sender_name,status").eq("room_id",roomId).in("status",["queued","playing"]).order("created_at").then(({data})=>setQueue(data||[]));load();const ch=supabase.channel("guest-"+roomId).on("postgres_changes",{event:"*",schema:"public",table:"queue",filter:`room_id=eq.${roomId}`},load).subscribe();return()=>supabase.removeChannel(ch);},[roomId]);
 async function search(e){e.preventDefault();if(!query.trim())return;const key=import.meta.env.VITE_YOUTUBE_API_KEY;if(!key){setError("ยังไม่ได้ตั้งค่า YouTube API Key — สามารถวางลิงก์ YouTube เพื่อเพิ่มเพลงได้");return;}setSearching(true);setError("");try{const res=await fetch(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=8&q=${encodeURIComponent(query)}&key=${key}`);const data=await res.json();if(!res.ok)throw new Error(data.error?.message||"ค้นหาไม่สำเร็จ");setResults((data.items||[]).map(v=>({id:v.id.videoId,title:v.snippet.title,thumbnail:v.snippet.thumbnails?.medium?.url})));}catch(e){setError(e.message);}setSearching(false);}
 async function add(videoId,videoTitle,thumbnail){if(busy)return;setBusy(true);setError("");setMessage("");const tokenKey="np_guest_token";let token=localStorage.getItem(tokenKey);if(!token){token=crypto.randomUUID();localStorage.setItem(tokenKey,token);}const {error:e}=await supabase.rpc("guest_enqueue",{p_room_id:roomId,p_youtube_id:videoId,p_title:videoTitle||"YouTube video",p_thumbnail:thumbnail||`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,p_sender_name:sender.trim()||"ไม่ระบุชื่อ",p_guest_token:token});if(e)setError(e.message);else{setMessage("เพิ่มเพลงเข้าคิวเรียบร้อยแล้ว!");setUrl("");setResults([]);}setBusy(false);}
 async function addUrl(e){e.preventDefault();const id=ytId(url);if(!id){setError("ลิงก์ YouTube ไม่ถูกต้อง");return;}await add(id,"YouTube video");}
 if(!room&&!error)return <div className="center"><RefreshCw className="spin"/> กำลังเข้าห้องเพลง…</div>;
 if(!room)return <div className="guest-page"><Header/><div className="guest-card"><AlertCircle/><h2>ไม่พบห้องเพลงนี้</h2><p>QR Code อาจหมดอายุหรือห้องถูกปิดแล้ว</p></div></div>;
 return <div className="guest-page"><Header sub="SONG REQUEST"/><main className="guest-main"><div className="guest-welcome"><span className="eyebrow">WELCOME TO</span><h1>NP <span>MUSIC</span></h1><p>ส่งเพลงที่คุณชอบ ให้ทุกคนฟังด้วยกัน</p><div className="guest-pill"><span className="live-dot"/> ห้องเพลงออนไลน์</div></div>
 <section className="guest-card"><h2><Search/> ค้นหาเพลงจาก YouTube</h2><form className="search-row" onSubmit={search}><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="พิมพ์ชื่อเพลง / ศิลปิน…"/><button className="btn primary" disabled={searching}>{searching?"ค้นหา…":<Search size={18}/>}</button></form>
 {results.length>0&&<div className="results">{results.map(v=><div className="result" key={v.id}><img src={v.thumbnail}/><div><b>{v.title}</b><small>YouTube</small></div><button className="add-round" onClick={()=>add(v.id,v.title,v.thumbnail)} disabled={busy}><Plus/></button></div>)}</div>}
 <div className="or"><span>หรือวางลิงก์ YouTube</span></div><form className="url-form" onSubmit={addUrl}><div className="input-icon"><LinkIcon/><input value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://youtu.be/…"/></div><button className="btn secondary" disabled={busy}><Plus size={17}/> เพิ่มเพลง</button></form>
 <label className="sender-label">ชื่อผู้ส่งเพลง <span>(ไม่บังคับ)</span><input value={sender} onChange={e=>setSender(e.target.value)} maxLength={40} placeholder="เช่น ฟลุ๊ค"/></label>
 {message&&<div className="success"><CheckCircle2 size={17}/>{message}</div>}{error&&<div className="error"><AlertCircle size={17}/>{error}</div>}
 </section>
 <section className="guest-queue"><div className="queue-head"><div><span className="eyebrow">LIVE QUEUE</span><h2>เพลงที่รอเล่น <span className="count">{queue.filter(x=>x.status==="queued").length}</span></h2></div></div>{queue.length===0?<div className="empty"><Music2/><span>ยังไม่มีเพลงในคิว</span></div>:queue.map((v,i)=><div className="queue-item" key={v.id}><span className="track-no">{v.status==="playing"?"▶":String(i+1).padStart(2,"0")}</span><img src={v.thumbnail||"/cover-default.svg"}/><div className="track-info"><b>{v.title}</b><small>{v.status==="playing"?"กำลังเล่น":`ส่งโดย ${v.sender_name||"ไม่ระบุชื่อ"}`}</small></div></div>)}</section>
 <p className="guest-foot">เสียงเพลงจะเล่นผ่านเครื่องหลักของโรงเรียนเท่านั้น</p></main></div>
}
export default function App(){return <ConfigGuard><Routes><Route path="/" element={<div className="landing"><Header/><div className="landing-content"><div className="music-art"><div className="ring r1"/><div className="ring r2"/><Music2 size={74}/></div><span className="eyebrow">SCHOOL CENTRAL JUKEBOX</span><h1>NP <span>MUSIC</span></h1><p>{SCHOOL}</p><div className="landing-actions"><a className="btn primary" href="/admin/login"><LogIn size={17}/> เข้าสู่เครื่องหลัก</a><a className="btn ghost" href="/join/demo">หน้าเพิ่มเพลง</a></div></div></div>}/><Route path="/admin/login" element={<Login/>}/><Route path="/admin" element={<AdminGate/>}/><Route path="/join/:roomId" element={<Guest/>}/></Routes></ConfigGuard>}
