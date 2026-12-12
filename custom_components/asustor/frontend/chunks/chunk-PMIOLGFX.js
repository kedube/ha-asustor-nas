var W1=["ok","busy","unknown","warning","error"];function Q2(H){let C="ok";for(let V of H)W1.indexOf(V)>W1.indexOf(C)&&(C=V);return C}var z2=new Set(["rebuilding","fsiniting","waiting"]),K2=new Set(["checking","resyncing","rebuilding","recovering","reshaping","appending","migrating","fsexpanding","fsiniting","creating"]),j2=new Set(["abnormal","faulty","faulty_spare","faulty_spare_rebuilding","removed"]),q2=new Set(["degraded","failed","inactive","corrupted","removed"]);function K(H){return H==null?null:H.trim().toLowerCase().split(/\s+/).join("_")||null}function D(H){let C=K(H.status);if(q(C))return"error";if(H.problem===!0){let V=H.error?.trim().toLowerCase();return K(H.smart_status)==="risky"&&!H.bad_blocks&&!H.critical_warning&&(!V||V==="none")?"warning":"error"}return C&&z2.has(C)?"busy":H.problem===!1||C?"ok":"unknown"}function q(H){let C=K(H);return C!==null&&j2.has(C)}function Y2(H){return q(H.status)?{message:"issue.disk",values:{bay:H.bay,state:H.status??""},entity:H.entities.disk_status}:H.smart_ok===!1&&H.smart_status?{message:"issue.disk_smart",values:{bay:H.bay,state:H.smart_status},entity:H.entities.disk_smart_status}:{message:"issue.disk_problem",values:{bay:H.bay}}}function G1(H){let C=K(H.status);return H.degraded===!0||C&&q2.has(C)?"error":C&&K2.has(C)?"busy":C?"ok":"unknown"}function Q5(H){return H.problem===!0?"error":H.status==="syncing"?"busy":H.problem===!1?"ok":"unknown"}function X2(H){switch(H.status){case"failed":case"aborted":return"error";case"warning":return"warning";case"running":return"busy";case"finished":return"ok";default:return"unknown"}}function J2(H){let C=[];H.online||C.push({level:"error",message:"issue.offline",page:"system/power"});for(let L of H.volumes)G1(L)==="error"&&C.push({level:"error",...L.status?{message:"issue.volume",values:{volume:L.name,state:L.status},entity:L.entities.volume_status}:{message:"issue.volume_problem",values:{volume:L.name}},page:"storage"});for(let L of H.disks){let M=D(L);(M==="error"||M==="warning")&&C.push({level:M,...Y2(L),page:`storage/${encodeURIComponent(L.key)}`})}H.ups?.on_battery&&C.push({level:"warning",message:"issue.ups",page:"system/power"});for(let L of H.sync_connections)L.problem&&C.push({level:"warning",message:"issue.sync",values:{connection:L.name},page:"backup"});for(let L of H.backups){let M=X2(L);(M==="error"||M==="warning")&&C.push({level:"warning",message:"issue.backup",values:{job:L.name},page:"backup"})}H.online&&H.snmp_standing_in.length&&C.push({level:"warning",message:"issue.snmp",page:"system/about"}),U1(H)&&C.push({level:"info",message:"issue.firmware",values:{version:U1(H)??""},page:"system/about"});let V=H.apps.filter(L=>L.update_available).length;return V&&C.push({level:"info",message:"issue.apps",values:{count:V},page:"apps"}),C}function Q1(H){if(!H.online)return"error";let C=[...H.disks.map(D),...H.volumes.map(G1)];for(let V of J2(H))V.level!=="info"&&C.push(V.level);return Q2(C)}function U1(H){let C=H.firmware?.latest_version??H.system.latest_adm_version,V=H.system.adm_version;return C&&V&&C!==V||H.system.update_available&&C?C:null}var a1=/\s*\(([^)]+)\)\s*$/;function z1(H){let C=new Map;for(let L of C5(H)){let M=a1.exec(L.bay)?.[1]??null,r=C.get(M)??[];r.push(L),C.set(M,r)}return[...C].map(([L,M])=>({name:L,disks:M})).sort((L,M)=>L.name===null?-1:M.name===null?1:0)}function K1(H){let C=H.replace(a1,""),V=/^Disk\s+(\S+)$/i.exec(C);return V?V[1]:C}function j(H){return/m\.2/i.test(H.bay)||/nvme/i.test(H.kind??"")}var o1=new Intl.Collator(void 0,{numeric:!0});function C5(H){let C=V=>a1.exec(V.bay)?.[1]??"";return[...H].sort((V,L)=>o1.compare(C(V),C(L))||Number(j(V))-Number(j(L))||o1.compare(V.bay,L.bay))}function z5(H){return[...H].sort((C,V)=>o1.compare(C.name,V.name))}function K5(H){return H?["spare","temperature","reliability","read_only","backup","persistent_memory"].filter((V,L)=>(H&1<<L)!==0):[]}function y(H,C){return C?H.states[C]:void 0}function f(H){return H!==void 0&&H.state!=="unavailable"&&H.state!=="unknown"}function j5(H,C){let V=y(H,C);if(!f(V))return;let L=Number(V.state);return Number.isFinite(L)?L:void 0}function q5(H){let C=Object.values(H.entities),V=[H.disks,H.volumes,H.interfaces,H.fans,H.cores,H.apps,H.backups,H.sync_connections];for(let L of V)for(let M of L)C.push(...Object.values(M.entities));return C}function Y5(H,C,V){if(!V)return H[0];let M=C.devices[V]?.via_device_id??V;return H.find(r=>r.device_id===V||r.device_id===M)??void 0}function X5(H,C=Date.now()){if(!H)return;let V=Date.parse(H);if(!Number.isNaN(V))return Math.max(0,Math.round((C-V)/1e3))}function H5(H){switch(H.number_format){case"comma_decimal":return["en-US","en"];case"decimal_comma":return["de","es","it"];case"space_comma":return["fr","sv","cs"];case"system":return;default:return H.language}}function s(H,C,V={}){return C.number_format==="none"?String(H):new Intl.NumberFormat(H5(C),V).format(H)}function A1(H){let C=Math.abs(H);return{maximumFractionDigits:C>=100||C===0?0:C>=10?1:2,minimumFractionDigits:0}}var j1=["B","kB","MB","GB","TB","PB"];function V5(H,C){let V=H,L=0;for(;Math.abs(V)>=1e3&&L<j1.length-1;)V/=1e3,L+=1;return`${s(V,C,A1(V))} ${j1[L]}`}var q1=["MiB","GiB","TiB"];function H3(H,C){let V=H,L=0;for(;Math.abs(V)>=1024&&L<q1.length-1;)V/=1024,L+=1;return`${s(V,C,A1(V))} ${q1[L]}`}function X1(H,C){return H==null?void 0:V5(H*1e9,C)}function V3(H,C){return H>=1e3?`${s(H/1e3,C,{maximumFractionDigits:1})} Gbit/s`:`${s(H,C)} Mbit/s`}function L3(H,C){return s(H/100,C,{style:"percent",maximumFractionDigits:H<10&&H>0?1:0})}function M3(H,C){let V=[[Math.floor(H/86400),"day"],[Math.floor(H%86400/3600),"hour"],[Math.floor(H%3600/60),"minute"]],L=V.findIndex(([M])=>M>0);return L===-1?Y1(Math.max(0,Math.round(H)),"second",C):V.slice(L,L+2).filter(([M])=>M>0).map(([M,r])=>Y1(M,r,C)).join(" ")}function Y1(H,C,V){return new Intl.NumberFormat(V.language,{style:"unit",unit:C,unitDisplay:"narrow"}).format(H)}var L5=[[60,"second"],[60,"minute"],[24,"hour"],[7,"day"],[4.35,"week"],[12,"month"],[Number.POSITIVE_INFINITY,"year"]];function r3(H,C,V=Date.now()){let L=(new Date(H).getTime()-V)/1e3,M=new Intl.RelativeTimeFormat(C.language,{numeric:"auto"});for(let[r,e]of L5){if(Math.abs(Math.round(L))<r)return M.format(Math.round(L),e);L/=r}return M.format(Math.round(L),"year")}function e3(H,C){return new Intl.DateTimeFormat(C.locale.language,{dateStyle:"medium",timeStyle:"short",hour12:J1(C.locale),timeZone:C2(C)}).format(new Date(H))}function t3(H,C){return new Intl.DateTimeFormat(C.locale.language,{hour:"numeric",minute:"2-digit",hour12:J1(C.locale),timeZone:C2(C)}).format(new Date(H))}function J1(H){if(H.time_format==="12")return!0;if(H.time_format==="24")return!1}function C2(H){return H.locale.time_zone==="local"?void 0:H.config.time_zone}function E(H,C){if(H.formatEntityState)return H.formatEntityState(C);let V=C.attributes.unit_of_measurement;return V?`${C.state} ${V}`:C.state}function H2(H,C){if(H.formatEntityStateToParts){let e=H.formatEntityStateToParts(C),i=e.filter(o=>o.type!=="unit").map(o=>o.value).join("").trim(),t=e.find(o=>o.type==="unit")?.value??"";return{value:i,unit:t}}let V=C.attributes.unit_of_measurement??"",L=Number(C.state);if(!f(C)||!Number.isFinite(L))return{value:E(H,C),unit:""};let M=H.entities[C.entity_id]?.display_precision,r=M===void 0?A1(L):{minimumFractionDigits:M,maximumFractionDigits:M};return{value:s(L,H.locale,r),unit:V}}var p1=class extends Error{},V2=new Map;function r2(H,C,V){let L=V2.get(H);if(L===void 0){try{L=M5(H)}catch{L=null}V2.set(H,L)}return L?e2(L,C,V):H}function e2(H,C,V,L){let M="";for(let r of H)if(r.kind==="text")M+=r.text;else if(r.kind==="number")M+=L??"#";else if(!(r.name in C))M+=`{${r.name}}`;else if(r.kind==="value")M+=L2(C[r.name],V);else{let e=C[r.name],i=typeof e=="number"?e:Number(e),t=r.forms.get(`=${i}`)??r.forms.get(V.plural(i))??r.forms.get("other")??[];M+=e2(t,C,V,L2(e,V))}return M}function L2(H,C){return typeof H=="number"?C.number(H):H}function M5(H){let C={text:H,at:0},V=t2(C,!1);return C.at<H.length&&w(C,'a "}" without its "{"'),V}function t2(H,C){let V=[],L="",M=()=>{L&&V.push({kind:"text",text:L}),L=""};for(;H.at<H.text.length;){let r=H.text[H.at];if(r==="}")break;r==="{"?(M(),H.at+=1,V.push(t5(H))):r==="#"&&C?(M(),V.push({kind:"number"}),H.at+=1):(L+=r,H.at+=1)}return M(),V}var r5=/\s*(\w+)\s*(?:,\s*(\w+)\s*,)?\s*/y,e5=/\s*(=\d+|\w+)?\s*/y;function t5(H){let C=M2(r5,H);C||w(H,"a value without a name");let[,V,L]=C;if(!L)return d1(H,"}"),{kind:"value",name:V};L!=="plural"&&w(H,`"${L}", where only "plural" is supported`);let M=new Map;for(;;){let r=M2(e5,H)?.[1];if(H.text[H.at]==="}")break;r||w(H,"a plural form without its name"),d1(H,"{"),M.set(r,t2(H,!0)),d1(H,"}")}return H.at+=1,M.has("other")||w(H,`{${V}, plural} without an "other" form`),{kind:"plural",name:V,forms:M}}function M2(H,C){H.lastIndex=C.at;let V=H.exec(C.text);return V&&(C.at=H.lastIndex),V}function d1(H,C){H.text[H.at]!==C&&w(H,`something other than "${C}"`),H.at+=1}function w(H,C){throw new p1(`Found ${C} at ${H.at} in: ${H.text}`)}var Y={"panel.title":"Asustor NAS","panel.menu":"Menu","panel.nas":"NAS","panel.loading":"Connecting to Home Assistant…","panel.none":"No Asustor NAS to show.","panel.none_hint":"Add one under Settings > Devices & services, or turn on Show in the sidebar panel in a NAS's options.","panel.not_found":"This NAS is no longer set up.","panel.open_adm":"Open ADM","panel.open_device":"Device in Home Assistant","nav.overview":"Overview","nav.storage":"Storage","nav.volumes":"Volumes and drives","nav.network":"Network","nav.system":"System","nav.about":"About this NAS","nav.hardware":"Hardware monitor","nav.power":"Power","nav.apps":"Apps","nav.backup":"Backup and sync","nav.backup_short":"Backup","level.ok":"Healthy","level.busy":"Working","level.unknown":"Unknown","level.warning":"Warning","level.error":"Needs attention","level.offline":"Offline","nas.status.ok":"All systems normal","nas.status.issues":"{count, plural, one {# needs attention} other {# need attention}}","nas.uptime":"Up {time}","nas.offline":"Home Assistant can't reach the NAS. The values shown are from the last time it answered.","issue.offline":"The NAS is not answering","issue.volume":"{volume}: {state}","issue.volume_problem":"{volume} reports a problem","issue.disk":"{bay}: {state}","issue.disk_smart":"{bay}: S.M.A.R.T. status is {state}","issue.disk_problem":"{bay} reports a problem","issue.ups":"The UPS is running on battery","issue.sync":"DataSync {connection} has a problem","issue.backup":"Backup {job} did not finish cleanly","issue.snmp":"ADM isn't answering; readings come over SNMP","issue.firmware":"ADM {version} is available","issue.apps":"{count, plural, one {Update for # app} other {Updates for # apps}}","issue.none":"No issues. Drives, volumes, backups and syncs are healthy.","led.power":"Power","led.status":"Status","led.network":"LAN","chassis.label":"Drive bays","chassis.empty":"No drives reported","chassis.vacant":"Empty","metric.cpu":"CPU","metric.memory":"Memory","metric.network":"Network","metric.temperature":"Temperature","metric.cores":"{count, plural, one {# core} other {# cores}}","metric.memory_of":"{used} of {total}","metric.last_hour":"Last hour","metric.download":"Download","metric.upload":"Upload","metric.cpu_temp":"CPU {value}","metric.system_temp":"System {value}","overview.storage":"Storage","overview.drives":"Drives","overview.health":"Health","overview.updates":"Updates","overview.facts":"System","overview.all_drives":"All drives","storage.volumes":"Volumes","storage.drives":"Drives","storage.no_volumes":"No volumes reported.","storage.used":"Used","storage.free":"Free","storage.total":"Capacity","storage.used_of":"{used} used of {total}","storage.sync":"{state}: {value}","storage.raid":"RAID","storage.file_system":"File system","storage.col.bay":"Bay","storage.col.model":"Model","storage.col.type":"Type","storage.col.capacity":"Capacity","storage.col.temperature":"Temperature","storage.col.status":"Status","storage.col.smart":"S.M.A.R.T.","storage.col.life":"Life left","drive.back":"Storage","drive.not_found":"This drive is no longer in the NAS.","drive.health":"Health","drive.status":"Status","drive.smart":"S.M.A.R.T.","drive.smart_state":"S.M.A.R.T.: {state}","drive.summary.ok":"The drive reports no problems.","drive.summary.bad":"The NAS reports this drive as {state}. Check it in ADM's Storage Manager and replace it if needed.","drive.summary.smart":"S.M.A.R.T. rates this drive as {state}. Back up its data and plan to replace it.","drive.summary.problem":"The drive reports a problem. Check its details in ADM's Storage Manager.","drive.bad_blocks":"Bad blocks","drive.error":"Last error","drive.nvme":"NVMe warnings","drive.none":"None","drive.yes":"Yes","drive.no":"No","drive.temperature":"Temperature","drive.temperature_range":"Low {min} · High {max} in the last 24 hours","drive.endurance":"Endurance","drive.life_left":"Life remaining","drive.written":"Data written","drive.info":"Drive information","drive.model":"Model","drive.manufacturer":"Manufacturer","drive.serial":"Serial number","drive.firmware":"Firmware","drive.type":"Type","drive.capacity":"Capacity","drive.bay":"Bay","drive.entities":"Entities","drive.nvme.spare":"Spare capacity low","drive.nvme.temperature":"Temperature out of range","drive.nvme.reliability":"Reliability degraded","drive.nvme.read_only":"Read-only","drive.nvme.backup":"Volatile memory backup failed","drive.nvme.persistent_memory":"Persistent memory read-only","network.no_ports":"No network ports reported.","network.connected":"Connected","network.disconnected":"Disconnected","network.speed":"Link speed","network.ipv4":"IPv4 address","network.ipv6":"IPv6 address","network.mac":"MAC address","network.received":"Received","network.sent":"Sent","network.totals_hint":"Totals since the NAS started; they need SNMP.","network.throughput":"Throughput, last hour","network.no_link":"No cable or no link partner","about.title":"About this NAS","about.name":"Name","about.model":"Model","about.serial":"Serial number","about.hostname":"Host name","about.cpu":"Processor","about.cores":"Processor cores","about.memory":"Memory","about.bios":"BIOS version","about.adm":"ADM version","about.last_boot":"Last boot","about.uptime":"Uptime","about.update":"ADM update","about.up_to_date":"Up to date","about.update_available":"Version {version} available","about.updating":"Updating… {progress}","about.install":"Update","about.release_notes":"Release notes","about.sources":"Data sources","about.sources_hint":"The integration reads ADM's web interface, and SNMP if you turned it on. SNMP stands in for ADM when ADM doesn't answer.","about.source.adm":"ADM","about.source.snmp":"SNMP","about.section.system":"System","about.section.resources":"Load and temperatures","about.section.disks":"Drives","about.section.volumes":"Volumes","about.section.interfaces":"Network ports","about.section.ups":"UPS","about.section.apps":"Apps","about.section.backups":"Backup jobs","about.section.sync_connections":"DataSync Center","about.section.firmware":"ADM updates","about.snmp_warning":"ADM isn't answering, so SNMP stands in for it ({sections}). Apps, backups, updates and the power buttons need ADM.","hardware.temperatures":"Temperatures","hardware.cpu_temperature":"CPU","hardware.system_temperature":"System","hardware.lan_chip_temperature":"Network chip","hardware.fans":"Fans","hardware.fan":"Fan {fan}","hardware.processor":"Processor","hardware.core":"Core {core}","hardware.memory":"Memory","hardware.memory_detail":"{used} used · {free} free · {total} installed","hardware.none":"The NAS reports no readings here.","hardware.history":"Last 24 hours","power.title":"Power","power.restart":"Restart","power.restart_hint":"Restarts ADM and the NAS. Shares and apps are unavailable for a few minutes.","power.shutdown":"Shut down","power.shutdown_hint":"Turns the NAS off. Turn it on with its power button, or with Wake if the NAS supports Wake-on-LAN.","power.sleep":"Sleep","power.sleep_hint":"Puts the NAS into sleep mode (S3). Wake it with Wake-on-LAN or its power button.","power.wake":"Wake","power.wake_hint":"Sends a Wake-on-LAN packet to turn on or wake the NAS.","power.disabled":"The {name} button is disabled in Home Assistant. Enable it to use this.","power.enable":"Enable","power.confirm_restart":"Restart {name}?","power.confirm_shutdown":"Shut down {name}?","power.confirm_sleep":"Put {name} to sleep?","power.confirm_text":"Anything using the NAS, such as shares, apps and backups, stops until it is back.","power.sent":"Sent to {name}","power.ups":"UPS","power.ups_battery":"Battery","power.ups_runtime":"Runtime","power.ups_status":"Status","power.ups_load":"Load","power.ups_on_battery":"On battery","power.ups_on_mains":"On mains power","apps.installed":"{count, plural, one {# app installed} other {# apps installed}}","apps.updates":"{count, plural, one {# update available} other {# updates available}}","apps.filter":"Search apps","apps.none":"No apps reported.","apps.no_match":"No apps match.","apps.enabled":"Running","apps.disabled":"Stopped","apps.version":"Version {version}","apps.update_to":"Update to {version}","apps.update":"Update","apps.installing":"Installing… {progress}","apps.control_off":"The switch entity for {app} is disabled in Home Assistant. Select to enable it.","apps.control_hint":"App switches start out disabled in Home Assistant. Select a dashed switch to enable it, then start and stop that app here.","apps.toggle":"Run {app}","backup.jobs":"Backup jobs","backup.none":"ADM's Backup & Restore has no backup jobs.","backup.last_run":"Last run","backup.next_run":"Next run","backup.never":"Never","backup.kind.internal":"Internal backup","backup.kind.rsync":"Remote sync (Rsync)","backup.kind.external":"External backup","backup.sync":"DataSync Center","backup.sync_none":"DataSync Center has no connections.","backup.unsynced":"{count, plural, one {# file not synced} other {# files not synced}}","backup.next_sync":"Next sync {time}","backup.service.ezsync":"EZ Sync","backup.service.baidu":"Baidu","backup.service.dropbox":"Dropbox","backup.service.googledrive":"Google Drive","backup.service.onedrive":"OneDrive","backup.service.yandex":"Yandex Disk","action.cancel":"Cancel","action.confirm":"Confirm","action.details":"Details","action.failed":"Didn't work: {error}","action.show":"Show","format.label_value":"{label}: {value}","card.name":"Asustor NAS","card.description":"Health, drive bays, load and storage of an Asustor NAS.","card.no_nas":"No Asustor NAS found. Set one up, or choose it in the card's settings.","card.loading":"Loading…","card.device":"NAS","card.title":"Name","card.show_drives":"Drive bays","card.show_resources":"Load","card.show_volumes":"Volumes","card.show_network":"Network","card.open_panel":"Open the Asustor NAS panel","card.more_issues":"+{count} more"};var m1={cs:()=>import("./cs-U2BSWRMJ.js"),da:()=>import("./da-IHM3HMYK.js"),de:()=>import("./de-UV6ARN7D.js"),es:()=>import("./es-EJWOC7JA.js"),fi:()=>import("./fi-OTOF6XLV.js"),fr:()=>import("./fr-B3HVAUX2.js"),hu:()=>import("./hu-R4UDPFM3.js"),it:()=>import("./it-7PUGVLZU.js"),nb:()=>import("./nb-7374EXFM.js"),nl:()=>import("./nl-ZF3VQJWM.js"),pl:()=>import("./pl-2VZYOQDS.js"),pt:()=>import("./pt-S54NRN32.js"),"pt-BR":()=>import("./pt-BR-ARUPAPQ3.js"),ro:()=>import("./ro-J2XZQPYA.js"),ru:()=>import("./ru-BI4IWV2A.js"),sv:()=>import("./sv-E77763UW.js"),uk:()=>import("./uk-GNNQKE3Y.js"),"zh-Hans":()=>import("./zh-Hans-UIAIQSDG.js"),"zh-Hant":()=>import("./zh-Hant-72CZKNQX.js")},o5=["en",...Object.keys(m1)],N=new Map([["en",Y]]),n1=new Map,l1=new Set;function a5(H){if(!H)return"en";let[C,...V]=H.split("-"),L=[H];return C==="zh"&&L.push(V.some(M=>/^(hant|tw|hk|mo)$/i.test(M))?"zh-Hant":"zh-Hans"),(C==="no"||C==="nn")&&L.push("nb"),L.push(C),L.find(M=>o5.includes(M))??"en"}function v1(H){return a5(H?.locale?.language??H?.language)}function A5(H){if(N.has(H))return Promise.resolve();let C=n1.get(H);if(!C){let V=Object.hasOwn(m1,H)?m1[H]:void 0;C=(V?V():Promise.resolve({default:{}})).then(L=>{N.set(H,L.default)},L=>{console.warn(`Asustor NAS: could not load the "${H}" translation`,L),N.set(H,{})}).finally(()=>{n1.delete(H);for(let L of l1)L()}),n1.set(H,C)}return C}var i2=new Map;function d5(H,C){let V=i2.get(H);return V||(V=new Intl.PluralRules(H==="pt"?"pt-PT":H),i2.set(H,V)),V.select(C)}function p5(H,C,V={},L){let M=N.get(H)?.[C]??Y[C]??C;return r2(M,V,{plural:r=>d5(H,r),number:r=>L?s(r,L):String(r)})}function x(H,C,V={}){return p5(v1(H),C,V,H?.locale)}function n3(H,C){return new Intl.ListFormat(v1(H),{style:"long",type:"conjunction"}).format(C)}var o2=class{constructor(C){this.refresh=()=>this.host.requestUpdate();this.host=C,C.addController(this)}hostConnected(){l1.add(this.refresh)}hostDisconnected(){l1.delete(this.refresh)}ready(){let C=v1(this.host.hass);return N.has(C)?!0:(A5(C),!1)}};function m3(H){return Object.hasOwn(Y,H)}var X=globalThis,J=X.ShadowRoot&&(X.ShadyCSS===void 0||X.ShadyCSS.nativeShadow)&&"adoptedStyleSheets"in Document.prototype&&"replace"in CSSStyleSheet.prototype,x1=Symbol(),a2=new WeakMap,_=class{constructor(C,V,L){if(this._$cssResult$=!0,L!==x1)throw Error("CSSResult is not constructable. Use `unsafeCSS` or `css` instead.");this.cssText=C,this.t=V}get styleSheet(){let C=this.o,V=this.t;if(J&&C===void 0){let L=V!==void 0&&V.length===1;L&&(C=a2.get(V)),C===void 0&&((this.o=C=new CSSStyleSheet).replaceSync(this.cssText),L&&a2.set(V,C))}return C}toString(){return this.cssText}},A2=H=>new _(typeof H=="string"?H:H+"",void 0,x1),u=(H,...C)=>{let V=H.length===1?H[0]:C.reduce((L,M,r)=>L+(e=>{if(e._$cssResult$===!0)return e.cssText;if(typeof e=="number")return e;throw Error("Value passed to 'css' function must be a 'css' function result: "+e+". Use 'unsafeCSS' to pass non-literal values, but take care to ensure page security.")})(M)+H[r+1],H[0]);return new _(V,H,x1)},d2=(H,C)=>{if(J)H.adoptedStyleSheets=C.map(V=>V instanceof CSSStyleSheet?V:V.styleSheet);else for(let V of C){let L=document.createElement("style"),M=X.litNonce;M!==void 0&&L.setAttribute("nonce",M),L.textContent=V.cssText,H.appendChild(L)}},Z1=J?H=>H:H=>H instanceof CSSStyleSheet?(C=>{let V="";for(let L of C.cssRules)V+=L.cssText;return A2(V)})(H):H;var{is:n5,defineProperty:m5,getOwnPropertyDescriptor:l5,getOwnPropertyNames:v5,getOwnPropertySymbols:x5,getPrototypeOf:Z5}=Object,C1=globalThis,p2=C1.trustedTypes,s5=p2?p2.emptyScript:"",u5=C1.reactiveElementPolyfillSupport,I=(H,C)=>H,s1={toAttribute(H,C){switch(C){case Boolean:H=H?s5:null;break;case Object:case Array:H=H==null?H:JSON.stringify(H)}return H},fromAttribute(H,C){let V=H;switch(C){case Boolean:V=H!==null;break;case Number:V=H===null?null:Number(H);break;case Object:case Array:try{V=JSON.parse(H)}catch{V=null}}return V}},m2=(H,C)=>!n5(H,C),n2={attribute:!0,type:String,converter:s1,reflect:!1,useDefault:!1,hasChanged:m2};Symbol.metadata??=Symbol("metadata"),C1.litPropertyMetadata??=new WeakMap;var c=class extends HTMLElement{static addInitializer(C){this._$Ei(),(this.l??=[]).push(C)}static get observedAttributes(){return this.finalize(),this._$Eh&&[...this._$Eh.keys()]}static createProperty(C,V=n2){if(V.state&&(V.attribute=!1),this._$Ei(),this.prototype.hasOwnProperty(C)&&((V=Object.create(V)).wrapped=!0),this.elementProperties.set(C,V),!V.noAccessor){let L=Symbol(),M=this.getPropertyDescriptor(C,L,V);M!==void 0&&m5(this.prototype,C,M)}}static getPropertyDescriptor(C,V,L){let{get:M,set:r}=l5(this.prototype,C)??{get(){return this[V]},set(e){this[V]=e}};return{get:M,set(e){let i=M?.call(this);r?.call(this,e),this.requestUpdate(C,i,L)},configurable:!0,enumerable:!0}}static getPropertyOptions(C){return this.elementProperties.get(C)??n2}static _$Ei(){if(this.hasOwnProperty(I("elementProperties")))return;let C=Z5(this);C.finalize(),C.l!==void 0&&(this.l=[...C.l]),this.elementProperties=new Map(C.elementProperties)}static finalize(){if(this.hasOwnProperty(I("finalized")))return;if(this.finalized=!0,this._$Ei(),this.hasOwnProperty(I("properties"))){let V=this.properties,L=[...v5(V),...x5(V)];for(let M of L)this.createProperty(M,V[M])}let C=this[Symbol.metadata];if(C!==null){let V=litPropertyMetadata.get(C);if(V!==void 0)for(let[L,M]of V)this.elementProperties.set(L,M)}this._$Eh=new Map;for(let[V,L]of this.elementProperties){let M=this._$Eu(V,L);M!==void 0&&this._$Eh.set(M,V)}this.elementStyles=this.finalizeStyles(this.styles)}static finalizeStyles(C){let V=[];if(Array.isArray(C)){let L=new Set(C.flat(1/0).reverse());for(let M of L)V.unshift(Z1(M))}else C!==void 0&&V.push(Z1(C));return V}static _$Eu(C,V){let L=V.attribute;return L===!1?void 0:typeof L=="string"?L:typeof C=="string"?C.toLowerCase():void 0}constructor(){super(),this._$Ep=void 0,this.isUpdatePending=!1,this.hasUpdated=!1,this._$Em=null,this._$Ev()}_$Ev(){this._$ES=new Promise(C=>this.enableUpdating=C),this._$AL=new Map,this._$E_(),this.requestUpdate(),this.constructor.l?.forEach(C=>C(this))}addController(C){(this._$EO??=new Set).add(C),this.renderRoot!==void 0&&this.isConnected&&C.hostConnected?.()}removeController(C){this._$EO?.delete(C)}_$E_(){let C=new Map,V=this.constructor.elementProperties;for(let L of V.keys())this.hasOwnProperty(L)&&(C.set(L,this[L]),delete this[L]);C.size>0&&(this._$Ep=C)}createRenderRoot(){let C=this.shadowRoot??this.attachShadow(this.constructor.shadowRootOptions);return d2(C,this.constructor.elementStyles),C}connectedCallback(){this.renderRoot??=this.createRenderRoot(),this.enableUpdating(!0),this._$EO?.forEach(C=>C.hostConnected?.())}enableUpdating(C){}disconnectedCallback(){this._$EO?.forEach(C=>C.hostDisconnected?.())}attributeChangedCallback(C,V,L){this._$AK(C,L)}_$ET(C,V){let L=this.constructor.elementProperties.get(C),M=this.constructor._$Eu(C,L);if(M!==void 0&&L.reflect===!0){let r=(L.converter?.toAttribute!==void 0?L.converter:s1).toAttribute(V,L.type);this._$Em=C,r==null?this.removeAttribute(M):this.setAttribute(M,r),this._$Em=null}}_$AK(C,V){let L=this.constructor,M=L._$Eh.get(C);if(M!==void 0&&this._$Em!==M){let r=L.getPropertyOptions(M),e=typeof r.converter=="function"?{fromAttribute:r.converter}:r.converter?.fromAttribute!==void 0?r.converter:s1;this._$Em=M;let i=e.fromAttribute(V,r.type);this[M]=i??this._$Ej?.get(M)??i,this._$Em=null}}requestUpdate(C,V,L,M=!1,r){if(C!==void 0){let e=this.constructor;if(M===!1&&(r=this[C]),L??=e.getPropertyOptions(C),!((L.hasChanged??m2)(r,V)||L.useDefault&&L.reflect&&r===this._$Ej?.get(C)&&!this.hasAttribute(e._$Eu(C,L))))return;this.C(C,V,L)}this.isUpdatePending===!1&&(this._$ES=this._$EP())}C(C,V,{useDefault:L,reflect:M,wrapped:r},e){L&&!(this._$Ej??=new Map).has(C)&&(this._$Ej.set(C,e??V??this[C]),r!==!0||e!==void 0)||(this._$AL.has(C)||(this.hasUpdated||L||(V=void 0),this._$AL.set(C,V)),M===!0&&this._$Em!==C&&(this._$Eq??=new Set).add(C))}async _$EP(){this.isUpdatePending=!0;try{await this._$ES}catch(V){Promise.reject(V)}let C=this.scheduleUpdate();return C!=null&&await C,!this.isUpdatePending}scheduleUpdate(){return this.performUpdate()}performUpdate(){if(!this.isUpdatePending)return;if(!this.hasUpdated){if(this.renderRoot??=this.createRenderRoot(),this._$Ep){for(let[M,r]of this._$Ep)this[M]=r;this._$Ep=void 0}let L=this.constructor.elementProperties;if(L.size>0)for(let[M,r]of L){let{wrapped:e}=r,i=this[M];e!==!0||this._$AL.has(M)||i===void 0||this.C(M,void 0,r,i)}}let C=!1,V=this._$AL;try{C=this.shouldUpdate(V),C?(this.willUpdate(V),this._$EO?.forEach(L=>L.hostUpdate?.()),this.update(V)):this._$EM()}catch(L){throw C=!1,this._$EM(),L}C&&this._$AE(V)}willUpdate(C){}_$AE(C){this._$EO?.forEach(V=>V.hostUpdated?.()),this.hasUpdated||(this.hasUpdated=!0,this.firstUpdated(C)),this.updated(C)}_$EM(){this._$AL=new Map,this.isUpdatePending=!1}get updateComplete(){return this.getUpdateComplete()}getUpdateComplete(){return this._$ES}shouldUpdate(C){return!0}update(C){this._$Eq&&=this._$Eq.forEach(V=>this._$ET(V,this[V])),this._$EM()}updated(C){}firstUpdated(C){}};c.elementStyles=[],c.shadowRootOptions={mode:"open"},c[I("elementProperties")]=new Map,c[I("finalized")]=new Map,u5?.({ReactiveElement:c}),(C1.reactiveElementVersions??=[]).push("2.1.2");var O1=globalThis,l2=H=>H,H1=O1.trustedTypes,v2=H1?H1.createPolicy("lit-html",{createHTML:H=>H}):void 0,c2="$lit$",g=`lit$${Math.random().toFixed(9).slice(2)}$`,h2="?"+g,S5=`<${h2}>`,k=document,W=()=>k.createComment(""),U=H=>H===null||typeof H!="object"&&typeof H!="function",b1=Array.isArray,c5=H=>b1(H)||typeof H?.[Symbol.iterator]=="function",u1=`[ 	
\f\r]`,$=/<(?:(!--|\/[^a-zA-Z])|(\/?[a-zA-Z][^>\s]*)|(\/?$))/g,x2=/-->/g,Z2=/>/g,O=RegExp(`>|${u1}(?:([^\\s"'>=/]+)(${u1}*=${u1}*(?:[^ 	
\f\r"'\`<>=]|("|')|))|$)`,"g"),s2=/'/g,u2=/"/g,f2=/^(?:script|style|textarea|title)$/i,k1=H=>(C,...V)=>({_$litType$:H,strings:C,values:V}),A=k1(1),v=k1(2),u3=k1(3),h=Symbol.for("lit-noChange"),n=Symbol.for("lit-nothing"),S2=new WeakMap,b=k.createTreeWalker(k,129);function g2(H,C){if(!b1(H)||!H.hasOwnProperty("raw"))throw Error("invalid template strings array");return v2!==void 0?v2.createHTML(C):C}var h5=(H,C)=>{let V=H.length-1,L=[],M,r=C===2?"<svg>":C===3?"<math>":"",e=$;for(let i=0;i<V;i++){let t=H[i],o,a,d=-1,p=0;for(;p<t.length&&(e.lastIndex=p,a=e.exec(t),a!==null);)p=e.lastIndex,e===$?a[1]==="!--"?e=x2:a[1]!==void 0?e=Z2:a[2]!==void 0?(f2.test(a[2])&&(M=RegExp("</"+a[2],"g")),e=O):a[3]!==void 0&&(e=O):e===O?a[0]===">"?(e=M??$,d=-1):a[1]===void 0?d=-2:(d=e.lastIndex-a[2].length,o=a[1],e=a[3]===void 0?O:a[3]==='"'?u2:s2):e===u2||e===s2?e=O:e===x2||e===Z2?e=$:(e=O,M=void 0);let l=e===O&&H[i+1].startsWith("/>")?" ":"";r+=e===$?t+S5:d>=0?(L.push(o),t.slice(0,d)+c2+t.slice(d)+g+l):t+g+(d===-2?i:l)}return[g2(H,r+(H[V]||"<?>")+(C===2?"</svg>":C===3?"</math>":"")),L]},G=class H{constructor({strings:C,_$litType$:V},L){let M;this.parts=[];let r=0,e=0,i=C.length-1,t=this.parts,[o,a]=h5(C,V);if(this.el=H.createElement(o,L),b.currentNode=this.el.content,V===2||V===3){let d=this.el.content.firstChild;d.replaceWith(...d.childNodes)}for(;(M=b.nextNode())!==null&&t.length<i;){if(M.nodeType===1){if(M.hasAttributes())for(let d of M.getAttributeNames())if(d.endsWith(c2)){let p=a[e++],l=M.getAttribute(d).split(g),S=/([.?@])?(.*)/.exec(p);t.push({type:1,index:r,name:S[2],strings:l,ctor:S[1]==="."?c1:S[1]==="?"?h1:S[1]==="@"?f1:P}),M.removeAttribute(d)}else d.startsWith(g)&&(t.push({type:6,index:r}),M.removeAttribute(d));if(f2.test(M.tagName)){let d=M.textContent.split(g),p=d.length-1;if(p>0){M.textContent=H1?H1.emptyScript:"";for(let l=0;l<p;l++)M.append(d[l],W()),b.nextNode(),t.push({type:2,index:++r});M.append(d[p],W())}}}else if(M.nodeType===8)if(M.data===h2)t.push({type:2,index:r});else{let d=-1;for(;(d=M.data.indexOf(g,d+1))!==-1;)t.push({type:7,index:r}),d+=g.length-1}r++}}static createElement(C,V){let L=k.createElement("template");return L.innerHTML=C,L}};function B(H,C,V=H,L){if(C===h)return C;let M=L!==void 0?V._$Co?.[L]:V._$Cl,r=U(C)?void 0:C._$litDirective$;return M?.constructor!==r&&(M?._$AO?.(!1),r===void 0?M=void 0:(M=new r(H),M._$AT(H,V,L)),L!==void 0?(V._$Co??=[])[L]=M:V._$Cl=M),M!==void 0&&(C=B(H,M._$AS(H,C.values),M,L)),C}var S1=class{constructor(C,V){this._$AV=[],this._$AN=void 0,this._$AD=C,this._$AM=V}get parentNode(){return this._$AM.parentNode}get _$AU(){return this._$AM._$AU}u(C){let{el:{content:V},parts:L}=this._$AD,M=(C?.creationScope??k).importNode(V,!0);b.currentNode=M;let r=b.nextNode(),e=0,i=0,t=L[0];for(;t!==void 0;){if(e===t.index){let o;t.type===2?o=new Q(r,r.nextSibling,this,C):t.type===1?o=new t.ctor(r,t.name,t.strings,this,C):t.type===6&&(o=new g1(r,this,C)),this._$AV.push(o),t=L[++i]}e!==t?.index&&(r=b.nextNode(),e++)}return b.currentNode=k,M}p(C){let V=0;for(let L of this._$AV)L!==void 0&&(L.strings!==void 0?(L._$AI(C,L,V),V+=L.strings.length-2):L._$AI(C[V])),V++}},Q=class H{get _$AU(){return this._$AM?._$AU??this._$Cv}constructor(C,V,L,M){this.type=2,this._$AH=n,this._$AN=void 0,this._$AA=C,this._$AB=V,this._$AM=L,this.options=M,this._$Cv=M?.isConnected??!0}get parentNode(){let C=this._$AA.parentNode,V=this._$AM;return V!==void 0&&C?.nodeType===11&&(C=V.parentNode),C}get startNode(){return this._$AA}get endNode(){return this._$AB}_$AI(C,V=this){C=B(this,C,V),U(C)?C===n||C==null||C===""?(this._$AH!==n&&this._$AR(),this._$AH=n):C!==this._$AH&&C!==h&&this._(C):C._$litType$!==void 0?this.$(C):C.nodeType!==void 0?this.T(C):c5(C)?this.k(C):this._(C)}O(C){return this._$AA.parentNode.insertBefore(C,this._$AB)}T(C){this._$AH!==C&&(this._$AR(),this._$AH=this.O(C))}_(C){this._$AH!==n&&U(this._$AH)?this._$AA.nextSibling.data=C:this.T(k.createTextNode(C)),this._$AH=C}$(C){let{values:V,_$litType$:L}=C,M=typeof L=="number"?this._$AC(C):(L.el===void 0&&(L.el=G.createElement(g2(L.h,L.h[0]),this.options)),L);if(this._$AH?._$AD===M)this._$AH.p(V);else{let r=new S1(M,this),e=r.u(this.options);r.p(V),this.T(e),this._$AH=r}}_$AC(C){let V=S2.get(C.strings);return V===void 0&&S2.set(C.strings,V=new G(C)),V}k(C){b1(this._$AH)||(this._$AH=[],this._$AR());let V=this._$AH,L,M=0;for(let r of C)M===V.length?V.push(L=new H(this.O(W()),this.O(W()),this,this.options)):L=V[M],L._$AI(r),M++;M<V.length&&(this._$AR(L&&L._$AB.nextSibling,M),V.length=M)}_$AR(C=this._$AA.nextSibling,V){for(this._$AP?.(!1,!0,V);C!==this._$AB;){let L=l2(C).nextSibling;l2(C).remove(),C=L}}setConnected(C){this._$AM===void 0&&(this._$Cv=C,this._$AP?.(C))}},P=class{get tagName(){return this.element.tagName}get _$AU(){return this._$AM._$AU}constructor(C,V,L,M,r){this.type=1,this._$AH=n,this._$AN=void 0,this.element=C,this.name=V,this._$AM=M,this.options=r,L.length>2||L[0]!==""||L[1]!==""?(this._$AH=Array(L.length-1).fill(new String),this.strings=L):this._$AH=n}_$AI(C,V=this,L,M){let r=this.strings,e=!1;if(r===void 0)C=B(this,C,V,0),e=!U(C)||C!==this._$AH&&C!==h,e&&(this._$AH=C);else{let i=C,t,o;for(C=r[0],t=0;t<r.length-1;t++)o=B(this,i[L+t],V,t),o===h&&(o=this._$AH[t]),e||=!U(o)||o!==this._$AH[t],o===n?C=n:C!==n&&(C+=(o??"")+r[t+1]),this._$AH[t]=o}e&&!M&&this.j(C)}j(C){C===n?this.element.removeAttribute(this.name):this.element.setAttribute(this.name,C??"")}},c1=class extends P{constructor(){super(...arguments),this.type=3}j(C){this.element[this.name]=C===n?void 0:C}},h1=class extends P{constructor(){super(...arguments),this.type=4}j(C){this.element.toggleAttribute(this.name,!!C&&C!==n)}},f1=class extends P{constructor(C,V,L,M,r){super(C,V,L,M,r),this.type=5}_$AI(C,V=this){if((C=B(this,C,V,0)??n)===h)return;let L=this._$AH,M=C===n&&L!==n||C.capture!==L.capture||C.once!==L.once||C.passive!==L.passive,r=C!==n&&(L===n||M);M&&this.element.removeEventListener(this.name,this,L),r&&this.element.addEventListener(this.name,this,C),this._$AH=C}handleEvent(C){typeof this._$AH=="function"?this._$AH.call(this.options?.host??this.element,C):this._$AH.handleEvent(C)}},g1=class{constructor(C,V,L){this.element=C,this.type=6,this._$AN=void 0,this._$AM=V,this.options=L}get _$AU(){return this._$AM._$AU}_$AI(C){B(this,C)}};var f5=O1.litHtmlPolyfillSupport;f5?.(G,Q),(O1.litHtmlVersions??=[]).push("3.3.3");var O2=(H,C,V)=>{let L=V?.renderBefore??C,M=L._$litPart$;if(M===void 0){let r=V?.renderBefore??null;L._$litPart$=M=new Q(C.insertBefore(W(),r),r,void 0,V??{})}return M._$AI(H),M};var y1=globalThis,Z=class extends c{constructor(){super(...arguments),this.renderOptions={host:this},this._$Do=void 0}createRenderRoot(){let C=super.createRenderRoot();return this.renderOptions.renderBefore??=C.firstChild,C}update(C){let V=this.render();this.hasUpdated||(this.renderOptions.isConnected=this.isConnected),super.update(C),this._$Do=O2(V,this.renderRoot,this.renderOptions)}connectedCallback(){super.connectedCallback(),this._$Do?.setConnected(!0)}disconnectedCallback(){super.disconnectedCallback(),this._$Do?.setConnected(!1)}render(){return h}};Z._$litElement$=!0,Z.finalized=!0,y1.litElementHydrateSupport?.({LitElement:Z});var g5=y1.litElementPolyfillSupport;g5?.({LitElement:Z});(y1.litElementVersions??=[]).push("4.2.2");var T3="M13 14H11V9H13M13 18H11V16H13M1 21H23L12 2L1 21Z";var F3="M13,13H11V7H13M13,17H11V15H13M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2Z";var R3="M16,20H20V16H16M16,14H20V10H16M10,8H14V4H10M16,8H20V4H16M10,14H14V10H10M4,14H8V10H4M4,20H8V16H4M10,20H14V16H10M4,8H8V4H4V8Z";var D3="M12,3A9,9 0 0,0 3,12H0L4,16L8,12H5A7,7 0 0,1 12,5A7,7 0 0,1 19,12A7,7 0 0,1 12,19C10.5,19 9.09,18.5 7.94,17.7L6.5,19.14C8.04,20.3 9.94,21 12,21A9,9 0 0,0 21,12A9,9 0 0,0 12,3M14,12A2,2 0 0,0 12,10A2,2 0 0,0 10,12A2,2 0 0,0 12,14A2,2 0 0,0 14,12Z";var E3="M16 20H8V6H16M16.67 4H15V2H9V4H7.33C6.6 4 6 4.6 6 5.33V20.67C6 21.4 6.6 22 7.33 22H16.67C17.41 22 18 21.41 18 20.67V5.33C18 4.6 17.4 4 16.67 4M15 16H9V19H15V16M15 7H9V10H15V7M15 11.5H9V14.5H15V11.5Z";var N3="M12 2C6.5 2 2 6.5 2 12S6.5 22 12 22 22 17.5 22 12 17.5 2 12 2M10 17L5 12L6.41 10.59L10 14.17L17.59 6.58L19 8L10 17Z";var _3="M15.41,16.58L10.83,12L15.41,7.41L14,6L8,12L14,18L15.41,16.58Z";var I3="M8.59,16.58L13.17,12L8.59,7.41L10,6L16,12L10,18L8.59,16.58Z";var $3="M6.5 20Q4.22 20 2.61 18.43 1 16.85 1 14.58 1 12.63 2.17 11.1 3.35 9.57 5.25 9.15 5.88 6.85 7.75 5.43 9.63 4 12 4 14.93 4 16.96 6.04 19 8.07 19 11 20.73 11.2 21.86 12.5 23 13.78 23 15.5 23 17.38 21.69 18.69 20.38 20 18.5 20M6.5 18H18.5Q19.55 18 20.27 17.27 21 16.55 21 15.5 21 14.45 20.27 13.73 19.55 13 18.5 13H17V11Q17 8.93 15.54 7.46 14.08 6 12 6 9.93 6 8.46 7.46 7 8.93 7 11H6.5Q5.05 11 4.03 12.03 3 13.05 3 14.5 3 15.95 4.03 17 5.05 18 6.5 18M12 12Z";var W3="M13 17.5C13 18.39 13.18 19.23 13.5 20H6.5C5 20 3.69 19.5 2.61 18.43C1.54 17.38 1 16.09 1 14.58C1 13.28 1.39 12.12 2.17 11.1S4 9.43 5.25 9.15C5.67 7.62 6.5 6.38 7.75 5.43S10.42 4 12 4C13.95 4 15.6 4.68 16.96 6.04C18.32 7.4 19 9.05 19 11C19.04 11 19.07 11 19.1 11C15.7 11.23 13 14.05 13 17.5M19 13.5V12L16.75 14.25L19 16.5V15C20.38 15 21.5 16.12 21.5 17.5C21.5 17.9 21.41 18.28 21.24 18.62L22.33 19.71C22.75 19.08 23 18.32 23 17.5C23 15.29 21.21 13.5 19 13.5M19 20C17.62 20 16.5 18.88 16.5 17.5C16.5 17.1 16.59 16.72 16.76 16.38L15.67 15.29C15.25 15.92 15 16.68 15 17.5C15 19.71 16.79 21.5 19 21.5V23L21.25 20.75L19 18.5V20Z";var U3="M9,3V5H7A2,2 0 0,0 5,7V9H3V11H5V13H3V15H5V17A2,2 0 0,0 7,19H9V21H11V19H13V21H15V19H17A2,2 0 0,0 19,17V15H21V13H19V11H21V9H19V7A2,2 0 0,0 17,5H15V3H13V5H11V3M8,9H11.5V10.5H8.5V11.25H10.5A1,1 0 0,1 11.5,12.25V14A1,1 0 0,1 10.5,15H8A1,1 0 0,1 7,14V10A1,1 0 0,1 8,9M12.5,9H14V11H15.5V9H17V15H15.5V12.5H12.5M8.5,12.75V13.5H10V12.75";var G3="M12,3C7.58,3 4,4.79 4,7C4,9.21 7.58,11 12,11C16.42,11 20,9.21 20,7C20,4.79 16.42,3 12,3M4,9V12C4,14.21 7.58,16 12,16C16.42,16 20,14.21 20,12V9C20,11.21 16.42,13 12,13C7.58,13 4,11.21 4,9M4,14V17C4,19.21 7.58,21 12,21C16.42,21 20,19.21 20,17V14C20,16.21 16.42,18 12,18C7.58,18 4,16.21 4,14Z";var Q3="M2 7H4.5V17H3V8.5H2M22 7V16H14V17H7V16H6V7M10 9H8V12H10M13 9H11V12H13M20 9H15V14H20V9Z";var z3="M12,11A1,1 0 0,0 11,12A1,1 0 0,0 12,13A1,1 0 0,0 13,12A1,1 0 0,0 12,11M12.5,2C17,2 17.11,5.57 14.75,6.75C13.76,7.24 13.32,8.29 13.13,9.22C13.61,9.42 14.03,9.73 14.35,10.13C18.05,8.13 22.03,8.92 22.03,12.5C22.03,17 18.46,17.1 17.28,14.73C16.78,13.74 15.72,13.3 14.79,13.11C14.59,13.59 14.28,14 13.88,14.34C15.87,18.03 15.08,22 11.5,22C7,22 6.91,18.42 9.27,17.24C10.25,16.75 10.69,15.71 10.89,14.79C10.4,14.59 9.97,14.27 9.65,13.87C5.96,15.85 2,15.07 2,11.5C2,7 5.56,6.89 6.74,9.26C7.24,10.25 8.29,10.68 9.22,10.87C9.41,10.39 9.73,9.97 10.14,9.65C8.15,5.96 8.94,2 12.5,2Z";var K3="M10,4L12,6H20A2,2 0 0,1 22,8V11.5C21.38,11.24 20.7,11.07 20,11V8H4V18H13C13.07,18.7 13.24,19.38 13.5,20H4C2.89,20 2,19.1 2,18V6C2,4.89 2.89,4 4,4H10M19,12V13.5A4,4 0 0,1 23,17.5C23,18.32 22.75,19.08 22.33,19.71L21.24,18.62C21.41,18.28 21.5,17.9 21.5,17.5A2.5,2.5 0 0,0 19,15V16.5L16.75,14.25L16.72,14.22C16.78,14.17 16.85,14.13 19,12M19,23V21.5A4,4 0 0,1 15,17.5C15,16.68 15.25,15.92 15.67,15.29L16.76,16.38C16.59,16.72 16.5,17.1 16.5,17.5A2.5,2.5 0 0,0 19,20V18.5L21.25,20.75L21.28,20.78C21.22,20.83 21.15,20.87 19,23Z";var j3="M6,2H18A2,2 0 0,1 20,4V20A2,2 0 0,1 18,22H6A2,2 0 0,1 4,20V4A2,2 0 0,1 6,2M12,4A6,6 0 0,0 6,10C6,13.31 8.69,16 12.1,16L11.22,13.77C10.95,13.29 11.11,12.68 11.59,12.4L12.45,11.9C12.93,11.63 13.54,11.79 13.82,12.27L15.74,14.69C17.12,13.59 18,11.9 18,10A6,6 0 0,0 12,4M12,9A1,1 0 0,1 13,10A1,1 0 0,1 12,11A1,1 0 0,1 11,10A1,1 0 0,1 12,9M7,18A1,1 0 0,0 6,19A1,1 0 0,0 7,20A1,1 0 0,0 8,19A1,1 0 0,0 7,18M12.09,13.27L14.58,19.58L17.17,18.08L12.95,12.77L12.09,13.27Z";var q3="M7.5,4A5.5,5.5 0 0,0 2,9.5C2,10 2.09,10.5 2.22,11H6.3L7.57,7.63C7.87,6.83 9.05,6.75 9.43,7.63L11.5,13L12.09,11.58C12.22,11.25 12.57,11 13,11H21.78C21.91,10.5 22,10 22,9.5A5.5,5.5 0 0,0 16.5,4C14.64,4 13,4.93 12,6.34C11,4.93 9.36,4 7.5,4V4M3,12.5A1,1 0 0,0 2,13.5A1,1 0 0,0 3,14.5H5.44L11,20C12,20.9 12,20.9 13,20L18.56,14.5H21A1,1 0 0,0 22,13.5A1,1 0 0,0 21,12.5H13.4L12.47,14.8C12.07,15.81 10.92,15.67 10.55,14.83L8.5,9.5L7.54,11.83C7.39,12.21 7.05,12.5 6.6,12.5H3Z";var Y3="M13,9H11V7H13M13,17H11V11H13M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2Z";var X3="M11,9H13V7H11M12,20C7.59,20 4,16.41 4,12C4,7.59 7.59,4 12,4C16.41,4 20,7.59 20,12C20,16.41 16.41,20 12,20M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2M11,17H13V11H11V17Z";var b2="M10,2C8.89,2 8,2.89 8,4V7C8,8.11 8.89,9 10,9H11V11H2V13H6V15H5C3.89,15 3,15.89 3,17V20C3,21.11 3.89,22 5,22H9C10.11,22 11,21.11 11,20V17C11,15.89 10.11,15 9,15H8V13H16V15H15C13.89,15 13,15.89 13,17V20C13,21.11 13.89,22 15,22H19C20.11,22 21,21.11 21,20V17C21,15.89 20.11,15 19,15H18V13H22V11H13V9H14C15.11,9 16,8.11 16,7V4C16,2.89 15.11,2 14,2H10M10,4H14V7H10V4M5,17H9V20H5V17M15,17H19V20H15V17Z";var J3="M4,1C2.89,1 2,1.89 2,3V7C2,8.11 2.89,9 4,9H1V11H13V9H10C11.11,9 12,8.11 12,7V3C12,1.89 11.11,1 10,1H4M4,3H10V7H4V3M3,13V18L3,20H10V18H5V13H3M14,13C12.89,13 12,13.89 12,15V19C12,20.11 12.89,21 14,21H11V23H23V21H20C21.11,21 22,20.11 22,19V15C22,13.89 21.11,13 20,13H14M14,15H20V19H14V15Z",C0="M4,1C2.89,1 2,1.89 2,3V7C2,8.11 2.89,9 4,9H1V11H13V9H10C11.11,9 12,8.11 12,7V3C12,1.89 11.11,1 10,1H4M4,3H10V7H4V3M14,13C12.89,13 12,13.89 12,15V19C12,20.11 12.89,21 14,21H11V23H23V21H20C21.11,21 22,20.11 22,19V15C22,13.89 21.11,13 20,13H14M3.88,13.46L2.46,14.88L4.59,17L2.46,19.12L3.88,20.54L6,18.41L8.12,20.54L9.54,19.12L7.41,17L9.54,14.88L8.12,13.46L6,15.59L3.88,13.46M14,15H20V19H14V15Z";var H0="M9.5,3A6.5,6.5 0 0,1 16,9.5C16,11.11 15.41,12.59 14.44,13.73L14.71,14H15.5L20.5,19L19,20.5L14,15.5V14.71L13.73,14.44C12.59,15.41 11.11,16 9.5,16A6.5,6.5 0 0,1 3,9.5A6.5,6.5 0 0,1 9.5,3M9.5,5C7,5 5,7 5,9.5C5,12 7,14 9.5,14C12,14 14,12 14,9.5C14,7 12,5 9.5,5Z";var V0="M17,17H7V7H17M21,11V9H19V7C19,5.89 18.1,5 17,5H15V3H13V5H11V3H9V5H7C5.89,5 5,5.89 5,7V9H3V11H5V13H3V15H5V17A2,2 0 0,0 7,19H9V21H11V19H13V21H15V19H17A2,2 0 0,0 19,17V15H21V13H19V11M13,13H11V11H13M15,9H9V15H15V9Z";var L0="M3,6H21V8H3V6M3,11H21V13H3V11M3,16H21V18H3V16Z";var M0="M4,5C2.89,5 2,5.89 2,7V17C2,18.11 2.89,19 4,19H20C21.11,19 22,18.11 22,17V7C22,5.89 21.11,5 20,5H4M4.5,7A1,1 0 0,1 5.5,8A1,1 0 0,1 4.5,9A1,1 0 0,1 3.5,8A1,1 0 0,1 4.5,7M7,7H20V17H7V7M8,8V16H11V8H8M12,8V16H15V8H12M16,8V16H19V8H16M9,9H10V10H9V9M13,9H14V10H13V9M17,9H18V10H17V9Z";var r0="M14,3V5H17.59L7.76,14.83L9.17,16.24L19,6.41V10H21V3M19,19H5V5H12V3H5C3.89,3 3,3.9 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V12H19V19Z";var k2="M16.56,5.44L15.11,6.89C16.84,7.94 18,9.83 18,12A6,6 0 0,1 12,18A6,6 0 0,1 6,12C6,9.83 7.16,7.94 8.88,6.88L7.44,5.44C5.36,6.88 4,9.28 4,12A8,8 0 0,0 12,20A8,8 0 0,0 20,12C20,9.28 18.64,6.88 16.56,5.44M13,3H11V13H13";var e0="M16,7V3H14V7H10V3H8V7H8C7,7 6,8 6,9V14.5L9.5,18V21H14.5V18L18,14.5V9C18,8 17,7 16,7Z";var t0="M18.73,18C15.4,21.69 9.71,22 6,18.64C2.33,15.31 2.04,9.62 5.37,5.93C6.9,4.25 9,3.2 11.27,3C7.96,6.7 8.27,12.39 12,15.71C13.63,17.19 15.78,18 18,18C18.25,18 18.5,18 18.73,18Z";var y2="M3,13H5.79L10.1,4.79L11.28,13.75L14.5,9.66L17.83,13H21V15H17L14.67,12.67L9.92,18.73L8.94,11.31L7,15H3V13Z";var i0="M12,4C14.1,4 16.1,4.8 17.6,6.3C20.7,9.4 20.7,14.5 17.6,17.6C15.8,19.5 13.3,20.2 10.9,19.9L11.4,17.9C13.1,18.1 14.9,17.5 16.2,16.2C18.5,13.9 18.5,10.1 16.2,7.7C15.1,6.6 13.5,6 12,6V10.6L7,5.6L12,0.6V4M6.3,17.6C3.7,15 3.3,11 5.1,7.9L6.6,9.4C5.5,11.6 5.9,14.4 7.8,16.2C8.3,16.7 8.9,17.1 9.6,17.4L9,19.4C8,19 7.1,18.4 6.3,17.6Z";var o0="M4,1H20A1,1 0 0,1 21,2V6A1,1 0 0,1 20,7H4A1,1 0 0,1 3,6V2A1,1 0 0,1 4,1M4,9H20A1,1 0 0,1 21,10V14A1,1 0 0,1 20,15H4A1,1 0 0,1 3,14V10A1,1 0 0,1 4,9M4,17H20A1,1 0 0,1 21,18V22A1,1 0 0,1 20,23H4A1,1 0 0,1 3,22V18A1,1 0 0,1 4,17M9,5H10V3H9V5M9,13H10V11H9V13M9,21H10V19H9V21M5,3V5H7V3H5M5,11V13H7V11H5M5,19V21H7V19H5Z";var a0="M21,11C21,16.55 17.16,21.74 12,23C6.84,21.74 3,16.55 3,11V5L12,1L21,5V11M12,21C15.75,20 19,15.54 19,11.22V6.3L12,3.18L5,6.3V11.22C5,15.54 8.25,20 12,21M10,17L6,13L7.41,11.59L10,14.17L16.59,7.58L18,9";var A0="M12,16A3,3 0 0,1 9,13C9,11.88 9.61,10.9 10.5,10.39L20.21,4.77L14.68,14.35C14.18,15.33 13.17,16 12,16M12,3C13.81,3 15.5,3.5 16.97,4.32L14.87,5.53C14,5.19 13,5 12,5A8,8 0 0,0 4,13C4,15.21 4.89,17.21 6.34,18.65H6.35C6.74,19.04 6.74,19.67 6.35,20.06C5.96,20.45 5.32,20.45 4.93,20.07V20.07C3.12,18.26 2,15.76 2,13A10,10 0 0,1 12,3M22,13C22,15.76 20.88,18.26 19.07,20.07V20.07C18.68,20.45 18.05,20.45 17.66,20.06C17.27,19.67 17.27,19.04 17.66,18.65V18.65C19.11,17.2 20,15.21 20,13C20,12 19.81,11 19.46,10.1L20.67,8C21.5,9.5 22,11.18 22,13Z";var d0="M9,3L5,7H8V14H10V7H13M16,17V10H14V17H11L15,21L19,17H16Z";var p0="M15 13V5A3 3 0 0 0 9 5V13A5 5 0 1 0 15 13M12 4A1 1 0 0 1 13 5V8H11V5A1 1 0 0 1 12 4Z";var n0="M3,17V19H9V17H3M3,5V7H13V5H3M13,21V19H21V17H13V15H11V21H13M7,9V11H3V13H7V15H9V9H7M21,13V11H11V13H21M15,9H17V7H21V5H17V3H15V9Z";var m0="M21,10.12H14.22L16.96,7.3C14.23,4.6 9.81,4.5 7.08,7.2C4.35,9.91 4.35,14.28 7.08,17C9.81,19.7 14.23,19.7 16.96,17C18.32,15.65 19,14.08 19,12.1H21C21,14.08 20.12,16.65 18.36,18.39C14.85,21.87 9.15,21.87 5.64,18.39C2.14,14.92 2.11,9.28 5.62,5.81C9.13,2.34 14.76,2.34 18.27,5.81L21,3V10.12M12.5,8V12.25L16,14.33L15.28,15.54L11,13V8H12.5Z";var l0="M19,5V7H15V5H19M9,5V11H5V5H9M19,13V19H15V13H19M9,17V19H5V17H9M21,3H13V9H21V3M11,3H3V13H11V3M21,11H13V21H21V11M11,15H3V21H11V15Z";function V1(H,C,V){H.dispatchEvent(new CustomEvent(C,{detail:V,bubbles:!0,composed:!0}))}function x0(H,C=!1){C?history.replaceState(null,"",H):history.pushState(null,"",H),V1(window,"location-changed",{replace:C})}function Z0(H,C){V1(H,"hass-more-info",{entityId:C})}function s0(H,C){V1(H,"hass-notification",{message:C})}function u0(H){V1(H,"hass-toggle-menu")}function S0(H,C,V){if(!H||H.locale!==C.locale||H.language!==C.language||H.themes!==C.themes||H.entities!==C.entities||H.devices!==C.devices)return!0;for(let L of V)if(H.states[L]!==C.states[L])return!0;return!1}var w2=class{constructor(C){this.series=new Map;this.spans=new Map;this.loading=new Set;this.lastUpdated=new Map;this.changed=C}request(C,V,L){let M=V.filter(e=>e!==void 0&&C.states[e]!==void 0&&!this.loading.has(e)&&(this.spans.get(e)??0)<L);if(!M.length)return;for(let e of M)this.loading.add(e);let r=Date.now();C.callWS({type:"history/history_during_period",start_time:new Date(r-L).toISOString(),entity_ids:M,minimal_response:!0,no_attributes:!0,significant_changes_only:!1}).then(e=>{for(let i of M){let t=[];for(let a of e[i]??[]){let d=Number(a.s),p=(a.lu??a.lc??0)*1e3;a.s!==""&&Number.isFinite(d)&&p&&t.push({t:p,v:d})}let o=(this.series.get(i)??[]).filter(a=>a.t>(t.at(-1)?.t??0));this.series.set(i,[...t,...o]),this.spans.set(i,L)}this.changed()}).catch(()=>{for(let e of M)this.spans.set(e,L)}).finally(()=>{for(let e of M)this.loading.delete(e)})}update(C){for(let[V,L]of this.spans){let M=C.states[V];if(!M||this.lastUpdated.get(V)===M.last_updated)continue;this.lastUpdated.set(V,M.last_updated);let r=Number(M.state);if(M.state===""||!Number.isFinite(r))continue;let e=Date.parse(M.last_updated),i=this.series.get(V)??[];if(i.length&&i[i.length-1].t>=e)continue;i.push({t:e,v:r});let t=Date.now()-L;for(;i.length>2&&i[1].t<t;)i.shift();this.series.set(V,i)}}points(C,V){if(!C)return[];let L=this.series.get(C)??[],M=Date.now()-V,r=L.findIndex(e=>e.t>=M);return r===-1?L.slice(-1):L.slice(Math.max(0,r-1))}};function h0(H){if(!H.length)return;let C=Number.POSITIVE_INFINITY,V=Number.NEGATIVE_INFINITY,L=0;for(let{v:M}of H)C=Math.min(C,M),V=Math.max(V,M),L+=M;return{min:C,max:V,mean:L/H.length}}var O0=u`
  :host {
    --nas-ok: var(--success-color, #43a047);
    --nas-busy: var(--info-color, #039be5);
    --nas-warning: var(--warning-color, #ffa600);
    --nas-error: var(--error-color, #db4437);
    --nas-unknown: var(--disabled-text-color, #9e9e9e);
    --nas-info: var(--info-color, #039be5);
    --nas-rx: var(--primary-color, #03a9f4);
    --nas-tx: var(--accent-color, #ff9800);
    /* Lines of charts that compare readings, apart from the status colors. */
    --nas-series-1: var(--primary-color, #03a9f4);
    --nas-series-2: #9c6ade;
    --nas-series-3: #26a69a;
    --nas-surface: var(--ha-card-background, var(--card-background-color, #fff));
    --nas-radius: var(--ha-card-border-radius, 12px);
    --nas-border-color: var(--ha-card-border-color, var(--divider-color, #e0e0e0));
    --nas-border: var(--ha-card-border-width, 1px) solid var(--nas-border-color);
    --nas-subtle: color-mix(in srgb, var(--primary-text-color, #212121) 5%, transparent);
    --nas-track: color-mix(in srgb, var(--primary-text-color, #212121) 10%, transparent);
    --nas-gap: 16px;
    font-family: var(--ha-font-family-body, Roboto, Noto, sans-serif);
    -webkit-font-smoothing: var(--ha-font-smoothing, antialiased);
    color: var(--primary-text-color);
  }
`,b0=u`
  .card {
    background: var(--nas-surface);
    border: var(--nas-border);
    border-radius: var(--nas-radius);
    box-shadow: var(--ha-card-box-shadow, none);
    padding: 16px;
    box-sizing: border-box;
    min-width: 0;
  }
  .card-header {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 12px;
    min-height: 28px;
  }
  .card-header h2,
  .card-header h3 {
    margin: 0;
    font-size: 16px;
    font-weight: 500;
    line-height: 24px;
    flex: 1;
    min-width: 0;
  }
  .card-header .icon-tile {
    flex: none;
  }
  .icon-tile {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 10px;
    color: var(--primary-color);
    background: color-mix(in srgb, var(--primary-color) 12%, transparent);
    --icon-size: 20px;
  }
  .grid {
    display: grid;
    gap: var(--nas-gap);
    grid-template-columns: repeat(auto-fill, minmax(var(--grid-min, 300px), 1fr));
  }
  .stack {
    display: flex;
    flex-direction: column;
    gap: var(--nas-gap);
  }
  .section-title {
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--secondary-text-color);
    margin: 8px 0 -4px;
  }
  .muted {
    color: var(--secondary-text-color);
  }
  .num {
    font-variant-numeric: tabular-nums;
  }
  .mono {
    font-family: var(--ha-font-family-code, ui-monospace, "SFMono-Regular", Menlo, monospace);
    font-size: 0.92em;
  }
  .ellipsis {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Status chip: a dot and a word, so status never rests on color alone. */
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 2px 10px 2px 8px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 500;
    line-height: 20px;
    white-space: nowrap;
    color: var(--badge-color, var(--secondary-text-color));
    background: color-mix(in srgb, var(--badge-color, var(--secondary-text-color)) 14%, transparent);
  }
  .badge::before {
    content: "";
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: currentColor;
    flex: none;
  }
  .badge.plain::before {
    display: none;
  }
  .badge.plain {
    padding: 2px 10px;
  }
  [data-level="ok"] {
    --badge-color: var(--nas-ok);
    --level-color: var(--nas-ok);
  }
  [data-level="busy"] {
    --badge-color: var(--nas-busy);
    --level-color: var(--nas-busy);
  }
  [data-level="warning"] {
    --badge-color: var(--nas-warning);
    --level-color: var(--nas-warning);
  }
  [data-level="error"] {
    --badge-color: var(--nas-error);
    --level-color: var(--nas-error);
  }
  [data-level="unknown"] {
    --badge-color: var(--nas-unknown);
    --level-color: var(--nas-unknown);
  }
  [data-level="info"] {
    --badge-color: var(--nas-info);
    --level-color: var(--nas-info);
  }
  .chip {
    display: inline-flex;
    align-items: center;
    padding: 0 8px;
    border-radius: 6px;
    font-size: 12px;
    line-height: 22px;
    font-weight: 500;
    color: var(--secondary-text-color);
    background: var(--nas-subtle);
    border: 1px solid var(--nas-border-color);
    white-space: nowrap;
  }

  /* Facts: label on the left, value on the right. */
  .facts {
    display: grid;
    grid-template-columns: minmax(120px, max-content) 1fr;
    gap: 10px 24px;
    margin: 0;
    font-size: 14px;
  }
  .facts dt {
    color: var(--secondary-text-color);
  }
  .facts dd {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  /* Usage bar */
  .bar {
    position: relative;
    height: var(--bar-height, 8px);
    border-radius: 999px;
    background: var(--nas-track);
    overflow: hidden;
  }
  .bar > span {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: inherit;
    background: var(--bar-color, var(--primary-color));
    transition: width 0.6s ease;
  }
  .bar[data-level="warning"] > span {
    background: var(--nas-warning);
  }
  .bar[data-level="error"] > span {
    background: var(--nas-error);
  }

  /* Buttons */
  button {
    font: inherit;
  }
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: 36px;
    padding: 0 16px;
    border-radius: 18px;
    border: 1px solid var(--nas-border-color);
    background: transparent;
    color: var(--primary-color);
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    --icon-size: 18px;
    text-decoration: none;
    box-sizing: border-box;
  }
  .btn:hover {
    background: color-mix(in srgb, var(--primary-color) 8%, transparent);
  }
  .btn.filled {
    background: var(--primary-color);
    border-color: var(--primary-color);
    color: var(--text-primary-color, #fff);
  }
  .btn.filled:hover {
    background: color-mix(in srgb, var(--primary-color) 88%, black);
  }
  .btn.danger {
    color: var(--nas-error);
  }
  .btn.danger:hover {
    background: color-mix(in srgb, var(--nas-error) 8%, transparent);
  }
  .btn.danger.filled {
    background: var(--nas-error);
    border-color: var(--nas-error);
    color: #fff;
  }
  .btn[disabled] {
    opacity: 0.5;
    cursor: default;
    pointer-events: none;
  }
  .icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    border: none;
    background: transparent;
    color: inherit;
    cursor: pointer;
    --icon-size: 24px;
  }
  .icon-btn:hover {
    background: var(--nas-subtle);
  }
  .link {
    color: var(--primary-color);
    text-decoration: none;
    cursor: pointer;
    background: none;
    border: none;
    padding: 0;
    font: inherit;
  }
  .link:hover {
    text-decoration: underline;
  }
  /* A value that opens its entity: plain text until pointed at. */
  .state-link {
    color: inherit;
    text-align: start;
    text-decoration: underline dotted transparent;
    text-underline-offset: 3px;
    cursor: pointer;
    background: none;
    border: none;
    padding: 0;
    font: inherit;
  }
  .state-link:hover {
    text-decoration-color: currentColor;
  }
  :focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
  }

  /* A row that can be clicked to open more. */
  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 8px;
    margin: 0 -8px;
    border-radius: 8px;
    color: inherit;
    text-decoration: none;
    background: none;
    border: none;
    width: calc(100% + 16px);
    box-sizing: border-box;
    text-align: start;
    cursor: pointer;
  }
  .row:hover {
    background: var(--nas-subtle);
  }
  .row + .row {
    border-top: 1px solid var(--nas-border-color);
    border-radius: 0;
  }

  .empty {
    color: var(--secondary-text-color);
    padding: 12px 0;
    font-size: 14px;
  }
  .banner {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    padding: 12px 16px;
    border-radius: var(--nas-radius);
    font-size: 14px;
    line-height: 20px;
    background: color-mix(in srgb, var(--level-color, var(--nas-info)) 12%, var(--nas-surface));
    border: 1px solid color-mix(in srgb, var(--level-color, var(--nas-info)) 35%, transparent);
    --icon-size: 20px;
  }
  .banner asustor-icon {
    color: var(--level-color, var(--nas-info));
    flex: none;
  }

  @media (prefers-reduced-motion: reduce) {
    * {
      transition: none !important;
      animation: none !important;
    }
  }
`,k0=u`
  .ring {
    position: relative;
    width: var(--ring-size, 96px);
    height: var(--ring-size, 96px);
    flex: none;
  }
  .ring svg {
    width: 100%;
    height: 100%;
    transform: rotate(-90deg);
  }
  .ring circle {
    fill: none;
    stroke-width: 9;
  }
  .ring .track {
    stroke: var(--nas-track);
  }
  .ring .value {
    stroke: var(--level-color, var(--primary-color));
    stroke-linecap: round;
    transition: stroke-dasharray 0.6s ease;
  }
  .ring-center {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: calc(var(--ring-size, 96px) * 0.2);
    font-weight: 500;
  }
`;var B2={ATTRIBUTE:1,CHILD:2,PROPERTY:3,BOOLEAN_ATTRIBUTE:4,EVENT:5,ELEMENT:6},P2=H=>(...C)=>({_$litDirective$:H,values:C}),L1=class{constructor(C){}get _$AU(){return this._$AM._$AU}_$AT(C,V,L){this._$Ct=C,this._$AM=V,this._$Ci=L}_$AS(C,V){return this.update(C,V)}update(C,V){return this.render(...V)}};var T2="important",O5=" !"+T2,F2=P2(class extends L1{constructor(H){if(super(H),H.type!==B2.ATTRIBUTE||H.name!=="style"||H.strings?.length>2)throw Error("The `styleMap` directive must be used in the `style` attribute and must be the only part in the attribute.")}render(H){return Object.keys(H).reduce((C,V)=>{let L=H[V];return L==null?C:C+`${V=V.includes("-")?V:V.replace(/(?:^(webkit|moz|ms|o)|)(?=[A-Z])/g,"-$&").toLowerCase()}:${L};`},"")}update(H,[C]){let{style:V}=H.element;if(this.ft===void 0)return this.ft=new Set(Object.keys(C)),this.render(C);for(let L of this.ft)C[L]==null&&(this.ft.delete(L),L.includes("-")?V.removeProperty(L):V[L]=null);for(let L in C){let M=C[L];if(M!=null){this.ft.add(L);let r=typeof M=="string"&&M.endsWith(O5);L.includes("-")||r?V.setProperty(L,r?M.slice(0,-11):M,r?T2:""):V[L]=M}}return h}});var w1=class extends Z{static{this.properties={path:{}}}static{this.styles=u`
    :host {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: var(--icon-size, 24px);
      height: var(--icon-size, 24px);
      flex: none;
      vertical-align: middle;
    }
    svg {
      width: 100%;
      height: 100%;
      fill: currentColor;
    }
  `}constructor(){super(),this.path=""}render(){return A`<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      ${v`<path d=${this.path}></path>`}
    </svg>`}};customElements.get("asustor-icon")||customElements.define("asustor-icon",w1);var b5=80,k5=90;function y5(H){return H==null?"unknown":H>=k5?"error":H>=b5?"warning":"ok"}function U0(H){return A`<asustor-icon .path=${H}></asustor-icon>`}function w5(H,C){return A`<span class="badge" data-level=${H}>${C}</span>`}function G0(H,C){return w5(C,x(H,`level.${C}`))}function Q0(H,C,V=y5(H)){let L=Math.min(100,Math.max(0,H??0));return A`<div
    class="bar"
    data-level=${V}
    role="progressbar"
    aria-label=${C}
    aria-valuemin="0"
    aria-valuemax="100"
    aria-valuenow=${H==null?n:Math.round(L)}
  >
    <span style=${F2({width:`${L}%`})}></span>
  </div>`}function z0(H,C,V,L="ok"){let M=Math.min(100,Math.max(0,H??0)),r=42,e=2*Math.PI*r;return A`<div class="ring" data-level=${L} role="img" aria-label=${`${C}: ${V}`}>
    <svg viewBox="0 0 100 100" aria-hidden="true">
      ${v`<circle class="track" cx="50" cy="50" r=${r}></circle>
        <circle class="value" cx="50" cy="50" r=${r}
          stroke-dasharray=${`${M/100*e} ${e}`}></circle>`}
    </svg>
    <span class="ring-center num">${V}</span>
  </div>`}function K0(H,C){return C==null||C===""?n:A`<dt>${H}</dt><dd>${C}</dd>`}function B1(H,C){return x(H,`level.${C}`)}function R2(H,C,V){let L=y(H,C);return f(L)?E(H,L):V??"—"}function B5(H,C,V){let L=y(H,C);if(f(L))return E(H,L);if(V!=null)return`${s(V,H.locale,{maximumFractionDigits:0})} °C`}var P5={cpu_temperature:"var(--nas-series-1)",system_temperature:"var(--nas-series-2)",lan_chip_temperature:"var(--nas-series-3)"};function J0(H){let C=M=>({kind:M,entityId:H.entities[M],raw:H.resources[M],color:P5[M]}),V=C("system_temperature"),L=C("cpu_temperature");return V.entityId?V:L.entityId?L:V.raw!=null?V:L}function T5(H,C){return B5(H,C.entities.disk_temperature,C.temperature)}function F5(H,C){return X1(C.size_gb,H.locale)}function C7(H,C){let V=D(C),L=R2(H,C.entities.disk_status,C.status??B1(H,V));return C.problem!==!0||q(C.status)?L:C.smart_ok===!1&&C.smart_status?x(H,"drive.smart_state",{state:R2(H,C.entities.disk_smart_status,C.smart_status)}):B1(H,V)}function H7(H,C){let V={...C.values},L=y(H,C.entity);return f(L)&&(V.state=E(H,L)),x(H,C.message,V)}function V7(H,C){return z1(C.disks).flatMap(V=>V.disks.map(L=>{let M=D(L);return{key:L.key,label:K1(L.bay),description:[L.bay,L.model,F5(H,L),T5(H,L),B1(H,M)].filter(Boolean).join(" · "),level:M,form:j(L)?"m2":"drive",enclosure:V.name}}))}function L7(H){return{power:H.online,status:H.online?Q1(H):"off",network:H.online&&H.interfaces.some(C=>C.link_up)}}function M7(H){return{power:x(H,"led.power"),status:x(H,"led.status"),network:x(H,"led.network"),empty:x(H,"chassis.empty"),vacant:x(H,"chassis.vacant"),bays:x(H,"chassis.label")}}function r7(H){let C=H.interfaces.find(V=>V.link_up&&V.ipv4)??H.interfaces.find(V=>V.ipv4);return[H.system.hostname??H.title,C?.ipv4??""].filter(Boolean)}function e7(H,C){let V=C.device_id?H.devices[C.device_id]:void 0;return V?.name_by_user||V?.name||C.title}function t7(H,C,V,L){let M=y(H,C);return f(M)?H2(H,M):V==null?{value:"—",unit:""}:{value:s(V,H.locale,{maximumFractionDigits:1}),unit:L}}function M1(H){let C=/^[a-z]{2}-?\d{1,2}(\d{2})(?![\d])/i.exec(H.trim());if(!C)return null;let V=Number(C[1]);return V>=1&&V<=24?V:null}function D2(H){let C=H.trim();return/^FS\d/i.test(C)?"flash":/^A[SX]-?\d{3,4}R/i.test(C)?"rack":"tower"}function R5(H){return/^AS(?:6[5-9]|7\d)\d{2}T/i.test(H.trim())&&(M1(H)??0)>=4}function T1(H){let C=/(?:^|[^.\d])(\d+)$/.exec(H);return C?Number(C[1]):null}function P1(H,C,V,L){let M=new Map,r=[];for(let t of H){let o=T1(t.label);o!==null&&o>=1&&o<=24&&!M.has(o)?M.set(o,t):r.push(t)}let e=Math.max(C??0,...M.keys(),0),i=[];for(let t=1;t<=e;t++)i.push({label:L?`M.2-${t}`:String(t),name:V(t),bay:M.get(t)??null});for(let t of r)i.push({label:t.label,name:t.label,bay:t});return i}function E2(H,C){let V=new Map([[null,[]]]);for(let M of H){let r=V.get(M.enclosure)??[];r.push(M),V.set(M.enclosure,r)}let L=[];for(let[M,r]of V)if(M===null){let e=r.filter(o=>o.form==="drive"),i=D2(C);i==="tower"&&!e.length&&r.length&&M1(C)===null&&(i="flash");let t=M1(C);i==="flash"?L.push({name:M,model:C,design:i,lcd:!1,slots:P1(r,t,o=>`M.2-${o}`,!0),internal:[]}):L.push({name:M,model:C,design:i,lcd:i==="tower"&&R5(C),slots:P1(e,t,o=>`Disk ${o}`,!1),internal:r.filter(o=>o.form==="m2")})}else{let e=M.replace(/-\d+$/,"");L.push({name:M,model:e,design:D2(e)==="rack"?"rack":"tower",lcd:!1,slots:P1(r,M1(e),i=>`Disk ${i} (${M})`,!1),internal:[]})}return L}var N2=v`
  <rect x="0.5" y="0.5" width="31" height="119" rx="2" fill="url(#ac-tray)" stroke="#000" stroke-opacity="0.75" />
  <path d="M2.6 1.3 H29.4" stroke="#fff" stroke-opacity="0.13" stroke-width="0.6" />
  <rect x="2" y="2" width="28" height="15" rx="1.2" fill="url(#ac-block)" />
  <path d="M2.4 17.3 H29.6" stroke="#000" stroke-opacity="0.85" stroke-width="0.8" />
  <rect x="17" y="40" width="12.5" height="64" fill="url(#ac-vent)" />
  <path
    d="M3.5 19.5 H28.5 V38 C28.5 53 16 55 16 68 V104 H3.5 Z"
    fill="url(#ac-lever)"
    stroke="#000"
    stroke-opacity="0.7"
    stroke-width="0.6"
  />
  <path d="M4.2 20.2 V103.4" stroke="#fff" stroke-opacity="0.09" stroke-width="0.6" />
  <path d="M4.2 20.1 H27.8" stroke="#fff" stroke-opacity="0.1" stroke-width="0.5" />
  <rect x="2" y="106" width="28" height="12" rx="1.2" fill="url(#ac-block)" />
  <rect x="4.5" y="108.5" width="8" height="7" rx="0.8" fill="#0f1012" stroke="#fff" stroke-opacity="0.05" stroke-width="0.4" />
  <circle cx="22" cy="112" r="3.8" fill="url(#ac-lock)" stroke="#000" stroke-opacity="0.7" stroke-width="0.5" />
  <path d="M22 109.7 V114.3" stroke="#08090a" stroke-width="1.1" stroke-linecap="round" />
`,D5=A`<svg viewBox="0 0 32 120" aria-hidden="true">${N2}</svg>`,E5=A`<svg viewBox="0 0 120 32" aria-hidden="true">
  <g transform="translate(120 0) rotate(90)">${N2}</g>
</svg>`,_2=v`
  <rect x="0" y="82" width="24" height="7.5" rx="1" fill="url(#ac-socket)" stroke="#fff" stroke-opacity="0.07" stroke-width="0.4" />
  <path d="M2 85.5 H22" stroke="#000" stroke-opacity="0.8" stroke-width="0.8" />
`,N5=v`
  <circle cx="12" cy="2.5" r="2.2" fill="url(#ac-screw)" stroke="#000" stroke-opacity="0.7" stroke-width="0.4" />
  <path d="M11.1 2.5 H12.9 M12 1.6 V3.4" stroke="#16181b" stroke-opacity="0.8" stroke-width="0.45" />
`,_5=A`<svg viewBox="0 0 24 90" aria-hidden="true">
  ${_2}
  <path
    d="M1.8 2.5 H10 A2 2 0 0 0 14 2.5 H22.2 Q23 2.5 23 3.3 V82.5 H1 V3.3 Q1 2.5 1.8 2.5 Z"
    fill="url(#ac-pcb)"
    stroke="#000"
    stroke-opacity="0.7"
    stroke-width="0.5"
  />
  <path d="M1.6 3 H9.6 M14.4 3 H22.4" stroke="#fff" stroke-opacity="0.08" stroke-width="0.4" />
  <rect x="2.4" y="13" width="19.2" height="39" rx="0.6" fill="url(#ac-label)" />
  <path d="M2.8 13.4 H21.2" stroke="#fff" stroke-opacity="0.12" stroke-width="0.4" />
  <path d="M5 18 H16 M5 21 H12.5 M5 24 H14" stroke="#fff" stroke-opacity="0.2" stroke-width="0.8" />
  <path d="M5 30.5 H19" stroke="#fff" stroke-opacity="0.07" stroke-width="0.4" />
  <rect x="5" y="41" width="9" height="6.5" fill="url(#ac-barcode)" />
  <rect x="15.5" y="41" width="4" height="4" rx="0.3" fill="#fff" fill-opacity="0.16" />
  <rect x="6.5" y="55" width="11" height="5.5" rx="0.5" fill="url(#ac-chip)" />
  <rect x="5" y="63.5" width="14" height="13" rx="0.7" fill="url(#ac-chip)" />
  <path d="M3 56 h1.6 M3 58.5 h1.6 M19.4 56 h1.6 M19.4 58.5 h1.6" stroke="#a08a5c" stroke-width="0.9" />
  <rect x="2" y="79" width="14.4" height="3.5" fill="url(#ac-gold)" />
  <rect x="17.6" y="79" width="4.4" height="3.5" fill="url(#ac-gold)" />
  ${N5}
</svg>`,I5=A`<svg viewBox="0 0 24 90" aria-hidden="true">
  <rect
    x="1.25"
    y="2.75"
    width="21.5"
    height="79.5"
    rx="0.8"
    fill="none"
    stroke="#fff"
    stroke-opacity="0.08"
    stroke-width="0.5"
    stroke-dasharray="1.5 1.5"
  />
  ${_2}
  <circle cx="12" cy="2.5" r="1.9" fill="url(#ac-screw)" stroke="#000" stroke-opacity="0.6" stroke-width="0.4" />
  <circle cx="12" cy="2.5" r="0.8" fill="#0b0c0e" />
</svg>`,$5=A`<svg class="defs" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="ac-tray" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2a2d32" />
      <stop offset="1" stop-color="#16181b" />
    </linearGradient>
    <linearGradient id="ac-block" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#34383e" />
      <stop offset="0.5" stop-color="#25282d" />
      <stop offset="1" stop-color="#1c1e22" />
    </linearGradient>
    <linearGradient id="ac-lever" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#33373d" />
      <stop offset="0.45" stop-color="#24272b" />
      <stop offset="1" stop-color="#1a1c1f" />
    </linearGradient>
    <pattern id="ac-vent" width="2.6" height="5" patternUnits="userSpaceOnUse">
      <rect width="2.6" height="5" fill="#15171a" />
      <rect x="0.7" y="0" width="1.2" height="4.2" rx="0.4" fill="#040505" />
    </pattern>
    <radialGradient id="ac-lock" cx="0.4" cy="0.35" r="0.75">
      <stop offset="0" stop-color="#5a5f66" />
      <stop offset="0.55" stop-color="#2c2f34" />
      <stop offset="1" stop-color="#16181b" />
    </radialGradient>
    <linearGradient id="ac-pcb" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#1a1e22" />
      <stop offset="0.5" stop-color="#20252a" />
      <stop offset="1" stop-color="#171a1e" />
    </linearGradient>
    <linearGradient id="ac-chip" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3a3e45" />
      <stop offset="0.12" stop-color="#2a2d33" />
      <stop offset="1" stop-color="#1e2125" />
    </linearGradient>
    <linearGradient id="ac-label" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#30343a" />
      <stop offset="1" stop-color="#25282d" />
    </linearGradient>
    <pattern id="ac-barcode" width="2.6" height="6.5" patternUnits="userSpaceOnUse">
      <rect x="0" width="0.5" height="6.5" fill="#fff" fill-opacity="0.22" />
      <rect x="0.9" width="0.9" height="6.5" fill="#fff" fill-opacity="0.22" />
      <rect x="2.1" width="0.3" height="6.5" fill="#fff" fill-opacity="0.22" />
    </pattern>
    <pattern id="ac-gold" width="1.1" height="4" patternUnits="userSpaceOnUse">
      <rect width="1.1" height="4" fill="#5a4a24" />
      <rect width="0.75" height="4" fill="#d9b765" />
    </pattern>
    <linearGradient id="ac-socket" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#26292e" />
      <stop offset="1" stop-color="#0d0e10" />
    </linearGradient>
    <radialGradient id="ac-screw" cx="0.4" cy="0.35" r="0.8">
      <stop offset="0" stop-color="#9a9fa6" />
      <stop offset="0.6" stop-color="#5c6168" />
      <stop offset="1" stop-color="#34373c" />
    </radialGradient>
  </defs>
</svg>`,W5=H=>A`<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true">${v`<path d=${H}></path>`}</svg>`,F1=class extends Z{static{this.properties={bays:{attribute:!1},leds:{attribute:!1},model:{},display:{attribute:!1},labels:{attribute:!1},selected:{},compact:{type:Boolean,reflect:!0},interactive:{type:Boolean}}}constructor(){super(),this.bays=[],this.leds={power:!1,status:"off",network:!1},this.model="",this.display=[],this.labels={power:"Power",status:"Status",network:"LAN",empty:"",vacant:"Empty",bays:""},this.compact=!1,this.interactive=!0}render(){let[C,...V]=E2(this.bays,this.model),L=this.bays.length?C:{...C,slots:[],internal:[]};return A`${$5}
      <div class="rack" role="group" aria-label=${this.labels.bays}>
        ${this.face(L,!0)} ${L.internal.length?this.board(L.internal):n}
        ${V.map(M=>this.face(M,!1))}
      </div>`}face(C,V){switch(C.design){case"flash":return this.flash(C);case"rack":return this.rackmount(C,V);default:return this.tower(C,V)}}lights(C,V){let L=this.leds,M=this.light(V,k2,L.power?"on":"off",this.labels.power);return C?A`${M}${this.light(V,y2,L.status,this.labels.status)}`:M}networkLight(C){return this.light(C,b2,this.leds.network?"on":"off",this.labels.network)}light(C,V,L,M){return A`<div class="light ${C}" title=${M}>
      <span class="lamp" data-level=${L}></span>
      ${this.compact?n:W5(V)}
    </div>`}tower(C,V){return A`<div class="device tower">
      <div class="body">
        <div class="column">
          ${this.lights(V,"bar")}
          <span class="fill"></span>
          ${V?A`${this.networkLight("bar")}<span class="usb"></span>`:n}
        </div>
        <div class="front">
          ${C.lcd?this.lcd():A`<div class="panel gloss">
                ${C.name?A`<span class="unit-name">${C.name}</span>`:n}
              </div>`}
          <div class="well">${C.slots.length?C.slots.map(L=>this.drive(L,"tray")):this.none()}</div>
          ${this.compact?n:A`<div class="badge">${V?this.model:""}</div>`}
        </div>
      </div>
      <div class="feet"></div>
    </div>`}lcd(){let C=this.compact?[]:this.display.filter(Boolean).slice(0,2);return A`<div class="panel lcd">
      <div class="screen">${C.map(V=>A`<span>${V}</span>`)}</div>
      <div class="keys"><i></i><i></i><i></i><i></i></div>
    </div>`}flash(C){return A`<div class="device flash">
      <div class="slab">
        <div class="ribs"></div>
        <div class="lid">
          <div class="window">${C.slots.length?C.slots.map(V=>this.drive(V,"stick")):this.none()}</div>
          <div class="lights">${this.lights(!0,"dash")}${this.networkLight("dash")}</div>
        </div>
        <div class="plate">${this.compact?n:A`<span class="badge">${this.model}</span>`}</div>
      </div>
    </div>`}rackmount(C,V){return A`<div class="device rackmount">
      <div class="ear">
        <span class="handle"></span>
        <div class="ear-lights">${this.lights(V,"dash")}${V?this.networkLight("dash"):n}</div>
      </div>
      <div class="well grid">
        ${C.slots.length?C.slots.map(L=>this.drive(L,"tray-side")):this.none()}
      </div>
      <div class="ear">
        <span class="handle"></span>
        ${this.compact?n:A`<span class="badge">${C.name??this.model}</span>`}
      </div>
    </div>`}board(C){return A`<div class="device board">
      <span class="board-name">M.2</span>
      <div class="window">
        ${C.map(V=>this.drive({label:V.label,name:V.label,bay:V},"stick"))}
      </div>
    </div>`}none(){return A`<div class="none">${this.labels.empty}</div>`}drive(C,V){let L=C.bay,M=V==="stick"?L?_5:I5:V==="tray"?D5:E5,r=V==="stick"?String(T1(C.label)??C.label):C.label,e=A`${M}<span class="led" data-level=${L?.level??"off"}></span
      ><span class="number">${r}</span>`;if(!L){let t=`${C.name} · ${this.labels.vacant}`;return A`<div class="bay ${V} empty" title=${t} role="img" aria-label=${t}>
        ${e}
      </div>`}let i=`bay ${V}${L.key===this.selected?" selected":""}`;return this.interactive?A`<button
      class=${i}
      title=${L.description}
      aria-label=${L.description}
      aria-current=${L.key===this.selected?"true":"false"}
      @click=${()=>this.dispatchEvent(new CustomEvent("bay-click",{detail:{key:L.key},bubbles:!0,composed:!0}))}
    >
      ${e}
    </button>`:A`<div class=${i} title=${L.description} role="img" aria-label=${L.description}>
        ${e}
      </div>`}static{this.styles=u`
    :host {
      display: block;
      --led-ok: #3ddc84;
      --led-busy: #4fc3f7;
      --led-warning: #ffb300;
      --led-error: #ff5252;
      --led-unknown: #6b7280;
      --led-on: #3d9bff;
      --led-off: #2a2e34;
      --tray-w: 32px;
      --tray-h: 120px;
      --tray-gap: 3px;
      --stick-w: 24px;
      --stick-h: 90px;
      --stick-gap: 8px;
      --column: 30px;
      --panel: 38px;
      --pad: 8px;
      --radius: 6px;
      --print: rgba(255, 255, 255, 0.42);
      /* Matte black plastic, faintly grainy. */
      --grain: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.05 0'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)'/%3E%3C/svg%3E");
      --matte: var(--grain), linear-gradient(180deg, #2a2d33 0%, #1e2024 10%, #191b1e 100%);
    }
    :host([compact]) {
      --tray-w: 16px;
      --tray-h: 60px;
      --tray-gap: 2px;
      --stick-w: 14px;
      --stick-h: 52.5px;
      --stick-gap: 4px;
      --column: 15px;
      --panel: 14px;
      --pad: 5px;
      --radius: 4px;
    }
    .defs {
      position: absolute;
      width: 0;
      height: 0;
      overflow: hidden;
    }
    /* The NAS, the M.2 drives inside it, and its expansion units, side by
       side; they scroll sideways rather than squeeze when there is no room. */
    .rack {
      display: flex;
      flex-wrap: wrap;
      /* "safe": when the rack is wider than the room, start at its left
         edge, so all of it can be scrolled to. */
      justify-content: center;
      justify-content: safe center;
      align-items: flex-end;
      gap: 14px;
      overflow-x: auto;
      isolation: isolate;
      /* Room for the shadows, which the scrolling would cut off. */
      padding: 6px 14px 16px;
      margin: -6px -14px -16px;
    }
    :host([compact]) .rack {
      gap: 8px;
    }
    .device {
      position: relative;
      flex: none;
    }
    /* Its shadow on what it stands on. */
    .device::after {
      content: "";
      position: absolute;
      z-index: -1;
      left: 4%;
      right: 4%;
      bottom: -7px;
      height: 14px;
      border-radius: 50%;
      background: radial-gradient(closest-side, rgba(0, 0, 0, 0.32), transparent);
    }
    .flash::after,
    .rackmount::after,
    .board::after {
      bottom: -5px;
    }
    .body,
    .slab,
    .rackmount,
    .board {
      border-radius: var(--radius);
      background: var(--matte);
      box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.11),
        inset 0 -1px 0 rgba(0, 0, 0, 0.6),
        inset 1px 0 0 rgba(255, 255, 255, 0.035),
        inset -1px 0 0 rgba(255, 255, 255, 0.035),
        0 0 0 1px rgba(0, 0, 0, 0.6),
        0 10px 22px -8px rgba(0, 0, 0, 0.5);
    }
    /* Tower. */
    .body {
      display: flex;
    }
    .column {
      width: var(--column);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 9px;
      padding: 16px 0 10px;
      border-inline-end: 1px solid rgba(0, 0, 0, 0.6);
      box-shadow: 1px 0 0 rgba(255, 255, 255, 0.03);
    }
    :host([compact]) .column {
      gap: 5px;
      padding: 8px 0 6px;
    }
    .fill {
      flex: 1;
    }
    .light {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
    }
    .glyph {
      width: 9px;
      height: 9px;
      fill: rgba(255, 255, 255, 0.3);
    }
    .lamp {
      display: block;
      background: var(--led-off);
      box-shadow: inset 0 1px 1px rgba(0, 0, 0, 0.6);
    }
    .bar .lamp {
      width: 16px;
      height: 3px;
      border-radius: 2px;
    }
    :host([compact]) .bar .lamp {
      width: 9px;
      height: 2px;
    }
    .dash .lamp {
      width: 2px;
      height: 8px;
      border-radius: 1px;
      transform: skewX(-28deg);
    }
    :host([compact]) .dash .lamp {
      height: 5px;
      width: 1.5px;
    }
    .usb {
      position: relative;
      width: 14px;
      height: 7px;
      border-radius: 1px;
      background: #08090a;
      box-shadow:
        inset 0 0 0 1px rgba(255, 255, 255, 0.09),
        0 1px 0 rgba(255, 255, 255, 0.04);
    }
    .usb::after {
      content: "";
      position: absolute;
      left: 2.5px;
      right: 2.5px;
      top: 2px;
      height: 2px;
      border-radius: 0.5px;
      background: #2a74d6;
    }
    :host([compact]) .usb {
      width: 8px;
      height: 4px;
    }
    :host([compact]) .usb::after {
      left: 1.5px;
      right: 1.5px;
      top: 1px;
      height: 1.5px;
    }
    .front {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: var(--pad);
    }
    :host([compact]) .front {
      gap: 4px;
    }
    .panel {
      position: relative;
      height: var(--panel);
      border-radius: 3px;
      overflow: hidden;
    }
    :host([compact]) .panel {
      border-radius: 2px;
    }
    /* Gloss black, catching the light. */
    .gloss {
      background: linear-gradient(170deg, #2b2e34 0%, #121316 42%, #08090b 100%);
      box-shadow:
        inset 0 0 0 1px rgba(255, 255, 255, 0.06),
        inset 0 1px 0 rgba(255, 255, 255, 0.14);
    }
    .gloss::before {
      content: "";
      position: absolute;
      inset: 0;
      background: linear-gradient(110deg, transparent 38%, rgba(255, 255, 255, 0.07) 39%, transparent 70%);
    }
    .unit-name {
      position: absolute;
      inset-inline-end: 7px;
      bottom: 5px;
      font-size: 8px;
      line-height: 1;
      letter-spacing: 0.16em;
      color: var(--print);
      white-space: nowrap;
    }
    :host([compact]) .unit-name {
      inset-inline-end: 3px;
      bottom: 3px;
      font-size: 6px;
      letter-spacing: 0.08em;
    }
    .lcd {
      display: flex;
      gap: 6px;
      overflow: visible;
    }
    :host([compact]) .lcd {
      gap: 3px;
    }
    .screen {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      justify-content: center;
      padding: 0 7px;
      border-radius: 2px;
      background:
        repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.25) 0 1px, transparent 1px 2px),
        linear-gradient(180deg, #0f1620 0%, #070a0e 100%);
      box-shadow:
        inset 0 0 0 1px rgba(255, 255, 255, 0.08),
        inset 0 2px 6px rgba(0, 0, 0, 0.85);
      font-family: var(--ha-font-family-code, ui-monospace, Menlo, monospace);
      font-size: 9px;
      line-height: 12px;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #c7e6ff;
      text-shadow: 0 0 4px rgba(110, 185, 255, 0.6);
    }
    .screen span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .keys {
      display: grid;
      grid-template-columns: repeat(2, 10px);
      grid-template-rows: repeat(2, 1fr);
      gap: 2px;
    }
    :host([compact]) .keys {
      grid-template-columns: repeat(2, 4px);
      gap: 1px;
    }
    .keys i {
      border-radius: 2px;
      background: linear-gradient(180deg, #30333a, #15171a);
      box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.1),
        0 0 0 0.5px #000;
    }
    :host([compact]) .keys i {
      border-radius: 1px;
    }
    /* The recess the trays slide into. */
    .well {
      display: flex;
      gap: var(--tray-gap);
      padding: 3px;
      border-radius: 3px;
      background: #08090a;
      box-shadow:
        inset 0 1px 3px rgba(0, 0, 0, 0.95),
        0 1px 0 rgba(255, 255, 255, 0.05);
    }
    :host([compact]) .well {
      padding: 2px;
      border-radius: 2px;
    }
    .badge {
      align-self: flex-end;
      height: 9px;
      margin-top: -1px;
      font-size: 7.5px;
      line-height: 9px;
      letter-spacing: 0.22em;
      color: var(--print);
      white-space: nowrap;
    }
    .feet {
      display: flex;
      justify-content: space-between;
      padding: 0 10%;
    }
    .feet::before,
    .feet::after {
      content: "";
      width: 20%;
      height: 4px;
      border-radius: 0 0 3px 3px;
      background: linear-gradient(180deg, #050506, #141518);
    }
    :host([compact]) .feet::before,
    :host([compact]) .feet::after {
      height: 3px;
    }
    /* Flashstor, from above: matte lid, ribbed edge, brushed plate. */
    .slab {
      display: flex;
      overflow: hidden;
      border-radius: calc(var(--radius) + 2px);
    }
    .ribs {
      width: 12px;
      background:
        linear-gradient(90deg, transparent 70%, rgba(0, 0, 0, 0.6)),
        repeating-linear-gradient(90deg, #24272c 0 1.5px, #0b0c0e 1.5px 3px);
    }
    :host([compact]) .ribs {
      width: 6px;
      background:
        linear-gradient(90deg, transparent 70%, rgba(0, 0, 0, 0.6)),
        repeating-linear-gradient(90deg, #24272c 0 1px, #0b0c0e 1px 2px);
    }
    .lid {
      display: flex;
      flex-direction: column;
      gap: 9px;
      padding: 14px 16px 10px;
    }
    :host([compact]) .lid {
      gap: 5px;
      padding: 7px 8px 5px;
    }
    .window {
      display: flex;
      align-items: flex-end;
      gap: var(--stick-gap);
      padding: 8px 10px 6px;
      border-radius: 4px;
      background:
        radial-gradient(120% 80% at 50% 0%, rgba(255, 255, 255, 0.035), transparent 60%),
        #0a0b0d;
      box-shadow:
        inset 0 2px 6px rgba(0, 0, 0, 0.9),
        inset 0 0 0 1px rgba(0, 0, 0, 0.85),
        0 1px 0 rgba(255, 255, 255, 0.06);
    }
    :host([compact]) .window {
      padding: 4px 5px 3px;
      border-radius: 2px;
    }
    .lights {
      display: flex;
      gap: 11px;
      padding-inline-start: 2px;
    }
    :host([compact]) .lights {
      gap: 5px;
    }
    .lights .light {
      flex-direction: column-reverse;
      gap: 3px;
    }
    .plate {
      position: relative;
      width: 132px;
      display: flex;
      align-items: flex-end;
      justify-content: flex-end;
      padding: 10px 12px;
      border-inline-start: 1px solid #000;
      background:
        repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.045) 0 1px, transparent 1px 2px),
        repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.28) 0 1px, transparent 1px 5px),
        repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.03) 0 1px, transparent 1px 7px),
        linear-gradient(170deg, #34373d 0%, #22252a 45%, #1a1c20 100%);
      box-shadow: inset 1px 0 0 rgba(255, 255, 255, 0.06);
    }
    :host([compact]) .plate {
      width: 52px;
      padding: 5px 6px;
    }
    .plate .badge {
      margin: 0;
    }
    /* Rackmount. */
    .rackmount {
      display: flex;
      align-items: stretch;
      border-radius: 3px;
    }
    .ear {
      width: 28px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 8px 0;
    }
    :host([compact]) .ear {
      width: 14px;
      gap: 4px;
      padding: 4px 0;
    }
    .ear .handle {
      width: 6px;
      flex: 1;
      max-height: 56px;
      border-radius: 4px;
      box-shadow:
        inset 0 0 0 2px #2c3035,
        inset 0 0 0 3px #0c0d0f;
    }
    :host([compact]) .ear .handle {
      width: 3px;
      box-shadow:
        inset 0 0 0 1px #2c3035,
        inset 0 0 0 1.5px #0c0d0f;
    }
    .ear-lights {
      display: flex;
      gap: 4px;
    }
    :host([compact]) .ear-lights {
      gap: 2px;
    }
    .ear-lights .light {
      flex-direction: column-reverse;
    }
    .ear-lights .glyph {
      display: none;
    }
    .ear .badge {
      writing-mode: vertical-rl;
      transform: rotate(180deg);
      height: auto;
      margin: 0;
      align-self: center;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(4, auto);
      align-self: center;
      margin: var(--pad) 0;
    }
    /* M.2 drives inside the NAS, on a board of their own. */
    .board {
      padding: 15px 6px 6px;
    }
    :host([compact]) .board {
      padding: 9px 3px 3px;
    }
    .board-name {
      position: absolute;
      top: 4px;
      inset-inline-start: 8px;
      font-size: 7.5px;
      line-height: 8px;
      letter-spacing: 0.18em;
      color: var(--print);
    }
    :host([compact]) .board-name {
      top: 2px;
      inset-inline-start: 4px;
      font-size: 6px;
      line-height: 6px;
      letter-spacing: 0.1em;
    }
    .board .window {
      background: #0b0d0c;
    }
    /* Lights. */
    [data-level="on"] {
      --led: var(--led-on);
    }
    [data-level="ok"] {
      --led: var(--led-ok);
    }
    [data-level="busy"] {
      --led: var(--led-busy);
    }
    [data-level="warning"] {
      --led: var(--led-warning);
    }
    [data-level="error"] {
      --led: var(--led-error);
    }
    [data-level="unknown"] {
      --led: var(--led-unknown);
    }
    .lamp[data-level]:not([data-level="off"]),
    .led[data-level]:not([data-level="off"]) {
      background: radial-gradient(closest-side, color-mix(in srgb, var(--led) 45%, white), var(--led));
      box-shadow:
        0 0 3px color-mix(in srgb, var(--led) 90%, transparent),
        0 0 8px 1px color-mix(in srgb, var(--led) 45%, transparent);
    }
    [data-level="unknown"] {
      box-shadow: none !important;
    }
    [data-level="busy"],
    [data-level="error"] {
      animation: blink 1.4s ease-in-out infinite;
    }
    @keyframes blink {
      50% {
        opacity: 0.35;
      }
    }
    /* Bays. */
    .bay {
      position: relative;
      flex: none;
      display: block;
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: 2px;
      background: none;
      color: inherit;
      font: inherit;
      transition:
        transform 0.15s ease,
        filter 0.15s ease;
    }
    .bay > svg {
      display: block;
      width: 100%;
      height: 100%;
      overflow: visible;
    }
    .tray {
      width: var(--tray-w);
      height: var(--tray-h);
    }
    .tray-side {
      width: var(--tray-h);
      height: var(--tray-w);
    }
    .stick {
      width: var(--stick-w);
      height: var(--stick-h);
    }
    button.bay {
      cursor: pointer;
    }
    button.bay:hover {
      transform: translateY(-2px);
      filter: brightness(1.3);
    }
    .bay:focus-visible {
      outline: 2px solid var(--primary-color, #03a9f4);
      outline-offset: 2px;
    }
    .bay.selected {
      outline: 2px solid var(--primary-color, #03a9f4);
      outline-offset: 1px;
      filter: brightness(1.25);
    }
    .bay.empty {
      filter: brightness(0.62);
    }
    .led {
      position: absolute;
      background: var(--led-off);
    }
    /* The light in a tray's latch, top left; in a rackmount's, top right. */
    .tray .led {
      left: 15.5%;
      top: 6.2%;
      width: 19%;
      height: 2.6%;
      border-radius: 1px;
    }
    :host([compact]) .tray .led {
      left: 3px;
      top: 3px;
      width: 4px;
      height: 2px;
    }
    .tray-side .led {
      right: 6.2%;
      top: 15.5%;
      width: 2.6%;
      height: 19%;
      border-radius: 1px;
    }
    :host([compact]) .tray-side .led {
      right: 3px;
      top: 3px;
      width: 2px;
      height: 4px;
    }
    /* On a stick, beside its screw. */
    .stick .led {
      left: 13%;
      top: 7.5%;
      width: 4px;
      height: 4px;
      border-radius: 50%;
    }
    :host([compact]) .stick .led {
      left: 1.5px;
      top: 3px;
      width: 3px;
      height: 3px;
    }
    .number {
      position: absolute;
      font-family: var(--ha-font-family-code, ui-monospace, Menlo, monospace);
      font-size: 8px;
      line-height: 1;
      color: rgba(255, 255, 255, 0.55);
      white-space: nowrap;
      pointer-events: none;
    }
    :host([compact]) .number {
      font-size: 6.5px;
    }
    .tray .number {
      right: 11%;
      top: 5%;
      max-width: 42%;
      overflow: hidden;
    }
    :host([compact]) .tray .number {
      right: 2px;
      top: 2px;
    }
    .tray-side .number {
      right: 6%;
      bottom: 14%;
    }
    .stick .number {
      right: 10%;
      top: 6.2%;
    }
    :host([compact]) .stick .number {
      right: 1px;
      top: 2.5px;
      font-size: 5.5px;
    }
    .none {
      align-self: center;
      padding: 8px 12px;
      font-size: 13px;
      color: #8d949e;
      white-space: nowrap;
    }
    :host([compact]) .none {
      padding: 4px 8px;
      font-size: 11px;
    }
    @media (prefers-reduced-motion: reduce) {
      [data-level] {
        animation: none !important;
      }
      .bay {
        transition: none;
      }
    }
  `}};customElements.get("asustor-chassis")||customElements.define("asustor-chassis",F1);function I2(H,C={}){let{min:V,max:L}=C,M=Number.POSITIVE_INFINITY,r=Number.NEGATIVE_INFINITY;for(let p of H)M=Math.min(M,p),r=Math.max(r,p);Number.isFinite(M)||(M=V??0,r=L??M+1),V!==void 0&&(M=Math.min(V,M)),L!==void 0&&(r=Math.max(L,r));let e=C.minSpan??(Math.abs(r)*.2||1);if(r-M<e){let p=(r+M)/2;M=p-e/2,r=p+e/2,V!==void 0&&M<V&&([M,r]=[V,V+e]),L!==void 0&&r>L&&([M,r]=[L-e,L])}if(!C.ticks){let p=(r-M)*.12;return{low:V??M-p,high:L??r+p,ticks:[]}}let i=(r-M)*.05,t=U5((L??r+i)-(V??M-i),4),o=V??Math.floor((M-i)/t)*t,a=L??Math.ceil((r+i)/t)*t,d=[];for(let p=Math.ceil(o/t)*t;p<=a+t/1e6;p+=t)d.push(Number(p.toPrecision(12)));return{low:o,high:a,ticks:d}}function U5(H,C){if(!(H>0))return 1;let V=H/C,L=10**Math.floor(Math.log10(V)),M=V/L;return(M>5?10:M>2?5:M>1?2:1)*L}function R1(H,C,V,L,M){if(H.length<2)return"";let r=C(Math.max(H[0].t,L)).toFixed(1),e=C(H[H.length-1].t).toFixed(1),i=H.map(t=>`${C(Math.max(t.t,L)).toFixed(1)},${V(t.v).toFixed(1)}`).join("L");return`M${r},${M}L${i}L${e},${M}Z`}function $2(H){if(H.length<3)return Number.POSITIVE_INFINITY;let C=H.slice(1).map((L,M)=>L.t-H[M].t).sort((L,M)=>L-M),V=C[Math.floor(C.length/2)];return Math.max(10*V,5*6e4)}function W2(H,C,V,L){let M=H.filter((p,l)=>p.t>=C||H[l+1]?.t>=C),r=Math.max(1,Math.floor(L/2));if(M.length<=r)return M;let e=(V-C)/r,i=[],t=-1,o=0,a=0,d=0;for(let p of M){let l=Math.floor((p.t-C)/e);l!==t&&a&&(i.push({t:d/a,v:o/a}),o=0,a=0,d=0),t=l,o+=p.v,d+=p.t,a+=1}return a&&i.push({t:d/a,v:o/a}),i}function U2(H,C){if(!H.length)return;let V=0,L=H.length-1;for(;V<L;){let e=V+L>>1;H[e].t<C?V=e+1:L=e}let M=H[Math.max(0,V-1)],r=H[V];return Math.abs(M.t-C)<Math.abs(r.t-C)?M:r}var G5=0,D1=class extends Z{constructor(){super();this.gradientId=`asustor-chart-${G5++}`;this.observer=new ResizeObserver(([V])=>{this._width=Math.round(V.contentRect.width)});this.onMove=V=>{let L=V.currentTarget.getBoundingClientRect(),M=V.clientX-L.left,r=Date.now(),i=r-this.span+M/this._width*this.span,{low:t,high:o}=this.scale(r),a=this.plotHeight,d=this.series.flatMap(p=>{let l=U2(p.points,i);if(!l||Math.abs(l.t-i)>this.span/8)return[];let S=a-2-(l.v-t)/(o-t)*(a-4);return[{label:p.label,color:p.color,value:l.v,y:S}]});this._hover=d.length?{x:M,time:i,values:d}:void 0};this.onLeave=()=>{this._hover=void 0};this.series=[],this.span=36e5,this.variant="spark",this.area=!0,this.label="",this._width=0,this.formatValue=V=>String(Math.round(V*10)/10),this.formatTime=V=>new Date(V).toLocaleTimeString()}static{this.properties={series:{attribute:!1},span:{type:Number},variant:{reflect:!0},min:{type:Number},max:{type:Number},minSpan:{type:Number},area:{type:Boolean},height:{type:Number},label:{},formatValue:{attribute:!1},formatTime:{attribute:!1},_width:{state:!0},_hover:{state:!0}}}connectedCallback(){super.connectedCallback(),this.hasUpdated&&this.observePlot()}disconnectedCallback(){super.disconnectedCallback(),this.observer.disconnect()}firstUpdated(){this.observePlot()}observePlot(){let V=this.renderRoot.querySelector(".plot");V&&this.observer.observe(V)}shouldUpdate(V){return this._width>0||!this.hasUpdated||!V.has("_width")}get plotHeight(){return this.height??(this.variant==="detail"?160:44)}scale(V){let L=[];for(let M of this.series)for(let r of M.points)r.t>=V-this.span&&L.push(r.v);return I2(L,{min:this.min,max:this.max,minSpan:this.minSpan,ticks:this.variant==="detail"})}render(){let V=this._width,L=this.plotHeight,M=Date.now(),r=M-this.span,{low:e,high:i,ticks:t}=this.scale(M),o=m=>(m-r)/this.span*V,a=m=>L-2-(m-e)/(i-e)*(L-4),d=this.series.map((m,z)=>{let E1=this.area&&z===0,T=W2(m.points,r,M,V);if(!T.length)return{series:m,line:"",area:""};let N1=T[T.length-1],F=M-N1.t<15*6e4?[...T,{t:M,v:N1.v}]:T,G2=$2(F),r1="",e1=0,t1="";return F.forEach((i1,R)=>{let _1=o(Math.max(i1.t,r)).toFixed(1),I1=a(i1.v).toFixed(1),$1=R>0&&i1.t-F[R-1].t>G2;R===0||$1?($1&&E1&&(t1+=R1(F.slice(e1,R),o,a,r,L)),e1=R,r1+=`M${_1},${I1}`):r1+=`L${_1},${I1}`}),E1&&(t1+=R1(F.slice(e1),o,a,r,L)),{series:m,line:r1,area:t1}}),p=this.variant==="detail",l=this._hover,S=this.series.map(m=>m.points.at(-1)).filter(m=>m!==void 0).map(m=>this.formatValue(m.v)).join(", ");return A`
      <div class="frame">
        ${p?A`<div class="y-labels num" aria-hidden="true" style="height: ${L}px">
              ${t.map(m=>A`<span style="margin-top: ${(a(m)-7).toFixed(1)}px">${this.formatValue(m)}</span>`)}
            </div>`:n}
        <div class="column">
          <div class="plot" style="height: ${L}px">
            ${V?A`<svg
                  width=${V}
                  height=${L}
                  viewBox="0 0 ${V} ${L}"
                  role="img"
                  aria-label=${S?`${this.label}: ${S}`:this.label}
                  @pointermove=${p?this.onMove:n}
                  @pointerleave=${p?this.onLeave:n}
                >
                  <defs>
                    ${v`<linearGradient id=${this.gradientId} x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" style="stop-color: ${d[0]?.series.color??"currentColor"}; stop-opacity: 0.28"></stop>
                      <stop offset="100%" style="stop-color: ${d[0]?.series.color??"currentColor"}; stop-opacity: 0"></stop>
                    </linearGradient>`}
                  </defs>
                  ${p?t.map(m=>v`<line class="grid" x1="0" x2=${V} y1=${a(m).toFixed(1)} y2=${a(m).toFixed(1)}></line>`):v`<line class="base" x1="0" x2=${V} y1=${L-1} y2=${L-1}></line>`}
                  ${d.map(({area:m})=>m?v`<path class="area" d=${m} fill="url(#${this.gradientId})"></path>`:n)}
                  ${d.map(({series:m,line:z})=>z?v`<path class="line" d=${z} style="stroke: ${m.color}"></path>`:n)}
                  ${l?v`<line class="cursor" x1=${l.x} x2=${l.x} y1="0" y2=${L}></line>
                        ${l.values.map(m=>v`<circle cx=${l.x} cy=${m.y} r="3.5" style="fill: ${m.color}"></circle>`)}`:n}
                </svg>`:n}
            ${l?A`<div class="tooltip" style="left: ${Math.min(Math.max(l.x,70),V-70)}px">
                  <div class="muted">${this.formatTime(l.time)}</div>
                  ${l.values.map(m=>A`<div class="tip-row">
                      <span class="swatch" style="background: ${m.color}"></span>
                      ${m.label?A`<span>${m.label}</span>`:n}
                      <b class="num">${this.formatValue(m.value)}</b>
                    </div>`)}
                </div>`:n}
          </div>
          ${p?A`<div class="x-labels num" aria-hidden="true">
                <span>${this.formatTime(r)}</span>
                <span>${this.formatTime(r+this.span/2)}</span>
                <span>${this.formatTime(M)}</span>
              </div>`:n}
        </div>
      </div>
    `}static{this.styles=u`
    :host {
      display: block;
      position: relative;
      color: var(--secondary-text-color);
      font-size: 11px;
    }
    .frame {
      display: flex;
      gap: 8px;
    }
    .column {
      flex: 1;
      min-width: 0;
    }
    .plot {
      position: relative;
    }
    svg {
      display: block;
      overflow: visible;
      touch-action: pan-y;
    }
    .line {
      fill: none;
      stroke-width: 1.75;
      stroke-linejoin: round;
      stroke-linecap: round;
      vector-effect: non-scaling-stroke;
    }
    .grid,
    .base {
      stroke: var(--divider-color, rgba(0, 0, 0, 0.12));
      stroke-width: 1;
    }
    .base {
      stroke-dasharray: 2 3;
    }
    .cursor {
      stroke: var(--secondary-text-color);
      stroke-width: 1;
      stroke-dasharray: 3 3;
    }
    /* Every label in one grid cell: as wide as the widest, each at its line. */
    .y-labels {
      display: grid;
      align-items: start;
      text-align: end;
      line-height: 14px;
      white-space: nowrap;
    }
    .y-labels span {
      grid-area: 1 / 1;
    }
    .x-labels {
      display: flex;
      justify-content: space-between;
      margin-top: 6px;
      white-space: nowrap;
    }
    .num {
      font-variant-numeric: tabular-nums;
    }
    .tooltip {
      position: absolute;
      top: -8px;
      transform: translate(-50%, -100%);
      background: var(--nas-surface, var(--card-background-color, #fff));
      color: var(--primary-text-color);
      border: 1px solid var(--divider-color, #e0e0e0);
      border-radius: 8px;
      padding: 6px 10px;
      font-size: 12px;
      line-height: 18px;
      white-space: nowrap;
      pointer-events: none;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      z-index: 1;
    }
    .muted {
      color: var(--secondary-text-color);
    }
    .tip-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .tip-row b {
      margin-inline-start: auto;
      padding-inline-start: 12px;
      font-weight: 500;
    }
    .swatch {
      width: 8px;
      height: 8px;
      border-radius: 2px;
    }
  `}};customElements.get("asustor-chart")||customElements.define("asustor-chart",D1);export{u as a,A as b,v as c,u3 as d,n as e,Z as f,T3 as g,F3 as h,R3 as i,D3 as j,E3 as k,N3 as l,_3 as m,I3 as n,$3 as o,W3 as p,U3 as q,G3 as r,Q3 as s,z3 as t,K3 as u,j3 as v,q3 as w,Y3 as x,X3 as y,b2 as z,J3 as A,C0 as B,H0 as C,V0 as D,L0 as E,M0 as F,r0 as G,k2 as H,e0 as I,t0 as J,i0 as K,o0 as L,a0 as M,A0 as N,d0 as O,p0 as P,n0 as Q,m0 as R,l0 as S,V1 as T,x0 as U,Z0 as V,s0 as W,u0 as X,S0 as Y,w2 as Z,h0 as _,D as $,q as aa,G1 as ba,Q5 as ca,X2 as da,J2 as ea,Q1 as fa,U1 as ga,j as ha,C5 as ia,z5 as ja,K5 as ka,y as la,f as ma,j5 as na,q5 as oa,Y5 as pa,X5 as qa,s as ra,V5 as sa,H3 as ta,X1 as ua,V3 as va,L3 as wa,M3 as xa,r3 as ya,e3 as za,t3 as Aa,E as Ba,a5 as Ca,A5 as Da,p5 as Ea,x as Fa,n3 as Ga,o2 as Ha,m3 as Ia,O0 as Ja,b0 as Ka,k0 as La,y5 as Ma,U0 as Na,w5 as Oa,G0 as Pa,Q0 as Qa,z0 as Ra,K0 as Sa,B1 as Ta,R2 as Ua,B5 as Va,P5 as Wa,J0 as Xa,T5 as Ya,F5 as Za,C7 as _a,H7 as $a,V7 as ab,L7 as bb,M7 as cb,r7 as db,e7 as eb,t7 as fb};
/*! Bundled license information:

@lit/reactive-element/css-tag.js:
  (**
   * @license
   * Copyright 2019 Google LLC
   * SPDX-License-Identifier: BSD-3-Clause
   *)

@lit/reactive-element/reactive-element.js:
lit-html/lit-html.js:
lit-element/lit-element.js:
lit-html/directive.js:
  (**
   * @license
   * Copyright 2017 Google LLC
   * SPDX-License-Identifier: BSD-3-Clause
   *)

lit-html/is-server.js:
  (**
   * @license
   * Copyright 2022 Google LLC
   * SPDX-License-Identifier: BSD-3-Clause
   *)

lit-html/directives/style-map.js:
  (**
   * @license
   * Copyright 2018 Google LLC
   * SPDX-License-Identifier: BSD-3-Clause
   *)
*/
