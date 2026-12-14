/* Reels behavior: snap feed + play only the video currently in view. */
(function(){
 "use strict";
 const pageId="fridayMarketPage",feedId="fmPosts";
 let feed=null,intersection=null,mutation=null,scrollHandler=null;
 function pauseOthers(active){
  if(!feed)return;
  feed.querySelectorAll("video.fm-media").forEach(v=>{
   if(v!==active){try{v.pause()}catch(_){}}
  });
 }
 function activate(entry){
  const card=entry.target,video=card.querySelector("video.fm-media");
  feed.querySelectorAll(".fm-post.is-reels-active").forEach(el=>el.classList.remove("is-reels-active"));
  card.classList.add("is-reels-active");
  pauseOthers(video);
  if(video){
   video.setAttribute("playsinline","");
   video.muted=true;
   video.setAttribute("muted","");
   const p=video.play();
   if(p&&typeof p.catch==="function")p.catch(()=>{});
  }
 }
 function watchVideos(){
  if(!feed)return;
  feed.querySelectorAll(".fm-post").forEach(card=>{
   const video=card.querySelector("video.fm-media");
   if(video){video.setAttribute("playsinline","");video.muted=true;video.setAttribute("preload","metadata");}
   if(intersection)intersection.observe(card);
  });
 }
 function stop(){
  if(intersection){intersection.disconnect();intersection=null}
  if(mutation){mutation.disconnect();mutation=null}
  if(feed&&scrollHandler)feed.removeEventListener("scroll",scrollHandler);
  pauseOthers(null);feed=null;scrollHandler=null;
 }
 function attach(){
  const page=document.getElementById(pageId),root=document.getElementById(feedId);
  if(!page||!root||!page.classList.contains("active")){stop();return}
  if(feed===root){watchVideos();return}
  stop();feed=root;feed.classList.add("fm-reels-feed");
  if("IntersectionObserver" in window){
   intersection=new IntersectionObserver(entries=>{
    const visible=entries.filter(x=>x.isIntersecting).sort((a,b)=>b.intersectionRatio-a.intersectionRatio)[0];
    if(visible&&visible.intersectionRatio>=0.55)activate(visible);
   },{root:feed,threshold:[0.25,0.55,0.75]});
  }
  mutation=new MutationObserver(watchVideos);
  mutation.observe(feed,{childList:true,subtree:true});
  scrollHandler=()=>{if(!feed||!feed.contains(document.activeElement)){}};
  feed.addEventListener("scroll",scrollHandler,{passive:true});
  watchVideos();
  if(!intersection){
   const first=feed.querySelector(".fm-post");
   if(first)activate({target:first});
  }
 }
 const oldShow=window.showPage;
 if(typeof oldShow==="function")window.showPage=function(id){const result=oldShow.apply(this,arguments);if(id===pageId)requestAnimationFrame(attach);else stop();return result};
 document.addEventListener("DOMContentLoaded",()=>{attach();const page=document.getElementById(pageId);if(page)new MutationObserver(attach).observe(page,{attributes:true,attributeFilter:["class"]})},{once:true});
 document.addEventListener("visibilitychange",()=>{if(document.hidden)pauseOthers(null);else attach()});
 document.addEventListener("play",e=>{if(e.target&&e.target.matches&&e.target.matches("video.fm-media"))pauseOthers(e.target)},true);
 window.addEventListener("pagehide",()=>pauseOthers(null));
})();
