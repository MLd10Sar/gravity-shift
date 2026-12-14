export const CSS = `
:root{--cyan:#38e1ff;--amber:#ffa630;--violet:#a070ff;--green:#4dff9a;--ink:#e9eef6;--dim:#8a97ab;--glass:rgba(10,16,28,.72);--line:rgba(160,190,230,.16)}
*{box-sizing:border-box}
html,body{margin:0;height:100%;background:#05070d;color:var(--ink);font-family:'Space Grotesk',system-ui,-apple-system,Segoe UI,sans-serif;overflow:hidden;user-select:none;-webkit-user-select:none}
#game{position:fixed;inset:0;width:100%;height:100%;display:block;outline:none;touch-action:none}
#ui{position:fixed;inset:0;pointer-events:none}
#ui .screen{position:absolute;inset:0;display:none;pointer-events:auto}
#ui .screen.on{display:flex}
button{font:inherit;color:inherit}
.btn{pointer-events:auto;background:rgba(255,255,255,.04);border:1px solid var(--line);color:var(--ink);padding:12px 22px;border-radius:10px;font-size:15px;letter-spacing:.06em;cursor:pointer;transition:all .15s;text-align:left;min-width:240px}
.btn:hover,.btn:focus-visible{background:rgba(56,225,255,.12);border-color:rgba(56,225,255,.6);outline:none;transform:translateX(3px)}
.btn.primary{background:linear-gradient(90deg,rgba(56,225,255,.22),rgba(160,112,255,.16));border-color:rgba(56,225,255,.55)}
.btn[disabled]{opacity:.35;cursor:not-allowed;transform:none}
.btn small{display:block;color:var(--dim);font-size:11px;letter-spacing:.04em;margin-top:2px}
.panel{background:var(--glass);border:1px solid var(--line);border-radius:16px;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:0 30px 80px rgba(0,0,0,.45)}
h1,h2,h3{margin:0;font-weight:600}
.kicker{font-size:11px;letter-spacing:.32em;text-transform:uppercase;color:var(--cyan)}
#menu{align-items:center;padding:0 7vw;background:linear-gradient(90deg,rgba(3,6,12,.85) 0%,rgba(3,6,12,.35) 45%,rgba(3,6,12,0) 70%)}
.logo{font-size:clamp(44px,7vw,92px);line-height:.9;letter-spacing:.06em;font-weight:700}
.logo .g{display:block}
.logo .s{display:block;background:linear-gradient(90deg,var(--cyan),var(--violet));-webkit-background-clip:text;background-clip:text;color:transparent}
.logo .s span{display:inline-block;transform:rotate(180deg);transform-origin:50% 55%}
.tagline{margin:18px 0 34px;color:var(--dim);font-size:15px;letter-spacing:.12em}
.menu-col{display:flex;flex-direction:column;gap:10px}
.foot{position:absolute;bottom:22px;left:7vw;color:var(--dim);font-size:12px;letter-spacing:.08em}
.overlay{align-items:center;justify-content:center;background:rgba(3,6,12,.55)}
.card{padding:34px 38px;min-width:min(520px,92vw);max-width:94vw;max-height:90vh;overflow:auto}
.card h2{font-size:30px;margin:8px 0 18px}
.row{display:flex;gap:10px;flex-wrap:wrap;margin-top:22px}
.row .btn{min-width:0}
.worlds{display:flex;flex-direction:column;gap:16px;margin-top:8px}
.world h3{font-size:13px;letter-spacing:.2em;text-transform:uppercase;color:var(--dim);margin-bottom:8px}
.world h3 b{color:var(--ink);font-weight:600}
.lv{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.lvcard{pointer-events:auto;cursor:pointer;padding:14px;border-radius:12px;border:1px solid var(--line);background:rgba(255,255,255,.03);text-align:left;transition:all .15s;min-height:92px}
.lvcard:hover{border-color:var(--cyan);background:rgba(56,225,255,.08)}
.lvcard.locked{opacity:.35;cursor:not-allowed}
.lvcard .n{font-size:11px;color:var(--dim);letter-spacing:.15em}
.lvcard .t{font-size:16px;margin:4px 0 8px}
.lvcard .m{font-size:12px;color:var(--dim);display:flex;gap:10px;flex-wrap:wrap}
.stars{color:#ffd76a;letter-spacing:2px}
.stars i{color:#3a4252;font-style:normal}
.tabs{display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap}
.tab{pointer-events:auto;cursor:pointer;padding:8px 14px;border-radius:8px;border:1px solid var(--line);background:transparent;font-size:13px;letter-spacing:.08em}
.tab.on{border-color:var(--cyan);background:rgba(56,225,255,.12)}
.tab[disabled]{opacity:.35;cursor:not-allowed}
.set{display:grid;grid-template-columns:1fr 1.3fr;gap:12px 20px;align-items:center;font-size:14px}
.set label{color:var(--dim)}
.set input[type=range]{width:100%;accent-color:var(--cyan)}
.set select,.keybtn{pointer-events:auto;background:rgba(255,255,255,.05);border:1px solid var(--line);border-radius:8px;color:var(--ink);padding:6px 10px;font:inherit;font-size:13px}
.keybtn{cursor:pointer;min-width:90px}
.keybtn.wait{border-color:var(--amber);color:var(--amber)}
.sect{grid-column:1/-1;font-size:11px;letter-spacing:.25em;text-transform:uppercase;color:var(--cyan);margin-top:10px}
#hud{display:none;pointer-events:none;position:absolute;inset:0}
#hud.on{display:block}
.hud-tl{position:absolute;top:18px;left:20px;max-width:46vw}
.hud-tl .lvl{font-size:11px;letter-spacing:.28em;color:var(--dim);text-transform:uppercase}
.hud-tl .obj{font-size:16px;margin-top:4px;text-shadow:0 2px 12px rgba(0,0,0,.6)}
.hud-tr{position:absolute;top:16px;right:20px;display:flex;gap:10px;align-items:center;font-size:15px}
.chip{padding:6px 12px;border-radius:999px;background:rgba(6,10,18,.6);border:1px solid var(--line);display:flex;gap:6px;align-items:center;white-space:nowrap}
.chip .core{color:var(--violet)}
.chip.timer{font-variant-numeric:tabular-nums;min-width:78px;justify-content:center}
.iconbtn{pointer-events:auto;cursor:pointer;width:38px;height:38px;border-radius:10px;border:1px solid var(--line);background:rgba(6,10,18,.6);display:grid;place-items:center;font-size:14px}
.iconbtn:hover{border-color:var(--cyan)}
#gravlabel{position:absolute;right:14px;bottom:170px;width:150px;text-align:center;font-size:11px;letter-spacing:.24em;color:var(--dim);text-transform:uppercase}
#gravlabel b{display:block;color:var(--cyan);font-size:14px;letter-spacing:.18em;margin-top:2px}
.controls{position:absolute;left:18px;bottom:18px;padding:12px 14px;font-size:12px;color:var(--dim);line-height:1.75;border-radius:12px;background:rgba(6,10,18,.55);border:1px solid var(--line)}
.controls kbd{font-family:inherit;color:var(--ink);background:rgba(255,255,255,.07);border:1px solid var(--line);border-radius:5px;padding:0 6px;margin-right:4px;font-size:11px}
#prompt{position:absolute;left:50%;bottom:16%;transform:translateX(-50%);font-size:15px;padding:8px 16px;border-radius:999px;background:rgba(6,10,18,.7);border:1px solid rgba(56,225,255,.4);opacity:0;transition:opacity .2s}
#prompt.on{opacity:1}
#toast{position:absolute;left:50%;top:22%;transform:translateX(-50%);font-size:14px;letter-spacing:.06em;padding:8px 16px;border-radius:10px;color:var(--amber);background:rgba(20,12,4,.7);border:1px solid rgba(255,166,48,.35);opacity:0;transition:opacity .25s}
#toast.on{opacity:1}
#toast.good{color:var(--green);border-color:rgba(77,255,154,.35);background:rgba(4,20,12,.7)}
#hint{position:absolute;left:50%;top:70px;transform:translateX(-50%);max-width:min(620px,86vw);padding:12px 18px;font-size:14px;line-height:1.5;opacity:0;transition:opacity .3s;border-left:3px solid var(--violet)}
#hint.on{opacity:1}
#intro{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;opacity:0;transition:opacity .6s;pointer-events:none}
#intro.on{opacity:1}
#intro .w{font-size:12px;letter-spacing:.4em;color:var(--cyan);text-transform:uppercase}
#intro .t{font-size:clamp(34px,5vw,60px);margin:10px 0;font-weight:600;text-shadow:0 4px 30px rgba(0,0,0,.6)}
#intro .o{color:var(--dim);font-size:15px;letter-spacing:.06em}
#intro .q{margin-top:18px;font-style:italic;color:#c8d2e2}
#flash{position:fixed;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center,transparent 45%,var(--fc,rgba(56,225,255,.35)) 100%)}
#flash.go{animation:flash .5s ease-out}
@keyframes flash{0%{opacity:1}100%{opacity:0}}
#fade{position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity .35s}
#fade.on{opacity:1}
#debug{position:fixed;left:10px;top:90px;font:12px/1.5 ui-monospace,monospace;color:#9fe;background:rgba(0,0,0,.6);padding:8px 10px;border-radius:6px;white-space:pre;pointer-events:none;display:none}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:8px 0 4px}
.stat{padding:12px;border-radius:12px;border:1px solid var(--line);background:rgba(255,255,255,.03)}
.stat .k{font-size:11px;letter-spacing:.2em;color:var(--dim);text-transform:uppercase}
.stat .v{font-size:22px;margin-top:4px;font-variant-numeric:tabular-nums}
.bigstars{font-size:40px;letter-spacing:10px;color:#ffd76a;margin:6px 0 2px}
.bigstars i{color:#2c3344;font-style:normal}
.newbest{color:var(--green);font-size:12px;letter-spacing:.2em;min-height:16px}
#ending{align-items:center;justify-content:center;text-align:center;background:radial-gradient(ellipse at center,rgba(20,10,40,.6),rgba(0,0,0,.92))}
#ending .card{background:transparent;border:none;box-shadow:none;backdrop-filter:none}
#ending p{color:#c8d2e2;line-height:1.7;max-width:560px;margin:14px auto}
#touch{display:none;position:absolute;inset:0;pointer-events:none}
#touch.on{display:block}
.joy{position:absolute;left:24px;bottom:24px;width:150px;height:150px;border-radius:50%;border:1px solid var(--line);background:rgba(6,10,18,.35);pointer-events:auto;touch-action:none}
.joy .knob{position:absolute;left:50%;top:50%;width:62px;height:62px;margin:-31px;border-radius:50%;background:rgba(56,225,255,.25);border:1px solid rgba(56,225,255,.6)}
.tbtn{position:absolute;width:64px;height:64px;border-radius:50%;pointer-events:auto;touch-action:none;background:rgba(6,10,18,.5);border:1px solid var(--line);font-size:14px;display:grid;place-items:center}
.tbtn:active{background:rgba(56,225,255,.25)}
.gwheel{position:absolute;right:16px;bottom:110px;display:grid;grid-template-columns:repeat(3,44px);gap:6px;pointer-events:auto}
.gwheel button{height:40px;border-radius:9px;border:1px solid var(--line);background:rgba(6,10,18,.55);font-size:12px;touch-action:none}
.gwheel button.on{border-color:var(--cyan);color:var(--cyan)}
.gwheel button.off{opacity:.3}
@media (pointer:coarse){.controls{display:none}#gravlabel{top:176px;bottom:auto}}
@media (max-width:720px){.lv{grid-template-columns:1fr}.card{padding:22px}.btn{min-width:200px}}
`;
