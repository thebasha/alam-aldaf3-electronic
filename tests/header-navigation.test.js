import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const html=readFileSync("index.html","utf8");
const js=readFileSync("kulshi-header-shell-fix.js","utf8");
const css=readFileSync("kulshi-header-shell-fix.css","utf8");
test("the canonical header script and stylesheet are loaded by the web entry point",()=>{
 assert.match(html,/kulshi-header-shell-fix\.css/);
 assert.match(html,/kulshi-header-shell-fix\.js/);
});
test("the header places the side menu and back control in the right action group",()=>{
 assert.match(js,/kulshi-header-actions/);
 assert.match(js,/bashaSideTools/);
 assert.match(js,/kulshiHeaderBack/);
 assert.match(js,/window\.goBackPage/);
 assert.match(css,/direction:rtl!important/);
});
test("the homepage retains exactly nineteen section launchers",()=>{
 const start=html.indexOf('id="kulshiHomeCategoryGrid"');
 const end=html.indexOf("</div>",start);
 assert.ok(start>=0&&end>start);
 const grid=html.slice(start,end);
 assert.equal((grid.match(/class="phone-section-icon"/g)||[]).length,19);
});
test("the main sections page remains a directory pointer, preventing duplicate section grids",()=>{
 const start=html.indexOf('<section id="mainSectionsPage"');
 const end=html.indexOf("</section>",start);
 assert.ok(start>=0&&end>start);
 assert.doesNotMatch(html.slice(start,end),/class="phone-section-icon"/);
});

test("game and app top-up services expose selectable subcategories",()=>{
 for(const id of ['games','apps','google','apple']) assert.ok(html.includes('id:"'+id+'",icon:'));
 assert.match(html,/id:"games",icon:"🎮",subs:/);
 assert.match(html,/id:"apps",icon:"📲",subs:/);
 assert.match(html,/id:"google",icon:"▶️",subs:/);
 assert.match(html,/id:"apple",icon:"🍎",subs:/);
});

test("verified messenger entry remains available from the top header",()=>{
 assert.match(js,/kulshiMessengerEntry/);
 assert.match(js,/async function openMessenger/);
 assert.match(js,/fresh\.phoneNumber/);
 assert.match(js,/accountStatus/);
});

test("the side-menu button is anchored in the visible top header beside the app logo and name",()=>{
 assert.match(css,/\.toprow\{[\s\S]*?direction:rtl!important/);
 assert.match(css,/#bashaSideTools\.kulshi-header-menu/);
 assert.match(css,/#bashaMenuToggle\.kulshi-header-menu-button/);
 assert.match(css,/\.kulshi-brand-name/);
});
test("the login interface is expanded and responsive instead of constrained to the old narrow shell",()=>{
 assert.match(css,/max-width:920px!important/);
 assert.match(css,/max-width:860px!important/);
 assert.match(css,/min-height:58px!important/);
 assert.match(css,/@media\(max-width:600px\)/);
});

test("the private drawer and app header actions stay out of the standalone login screen",()=>{
 assert.match(css,/body:has\(#loginView:not\(\.hidden\)\) #bashaSideTools/);
 assert.match(css,/body:has\(#loginView:not\(\.hidden\)\) #bashaDrawer/);
 assert.match(css,/body:has\(#loginView:not\(\.hidden\)\) \.kulshi-header-actions/);
});

test("the side drawer has one placement owner and is not moved into competing header containers",()=>{
 assert.doesNotMatch(js,/actions\.appendChild\(menu\)/);
 const frame=readFileSync("kulshi-home-frame.js","utf8");
 assert.doesNotMatch(frame,/menuSlot\.appendChild\(menu\)/);
 assert.match(html,/tools\.parentElement!==top\)top\.insertBefore\(tools,top\.firstChild\)/);
});
