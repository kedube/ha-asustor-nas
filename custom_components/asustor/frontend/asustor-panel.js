import{$ as z,$a as St,A as tt,Aa as P,B as Te,Ba as _t,C as st,D as ue,E as at,F as me,Fa as w,G as Q,Ga as kt,H as ze,Ha as Tt,I as it,Ia as Le,J as rt,Ja as j,K as nt,Ka as q,L as ot,La as zt,M as Se,Ma as G,N as lt,Na as l,O as ct,Oa as $,P as O,Pa as ae,Q as pt,Qa as A,R as dt,Ra as ie,S as ht,Sa as d,Ta as S,U as T,Ua as v,V as ut,Va as ye,W as ve,Wa as we,X as mt,Xa as Ie,Y as fe,Ya as re,Z as vt,Za as ne,_ as ft,_a as _e,a as g,aa as ge,ab as F,b as i,ba as Z,bb as W,c as je,ca as gt,cb as Y,d as qe,da as bt,db as J,e as p,ea as Re,eb as C,f as B,fa as be,fb as R,g as D,ga as xt,h as X,ha as Ce,i as Ge,ia as K,j as oe,ja as ee,k as Fe,ka as $t,l as le,la as b,m as We,ma as y,n as L,na as te,o as Ye,oa as xe,p as Je,q as ce,qa as $e,r as pe,ra as I,s as Xe,sa as Ee,t as ke,ta as M,u as Qe,ua as _,v as U,va as yt,w as Ze,wa as x,x as et,xa as se,y as de,ya as wt,z as he,za as Ne}from"./chunks/chunk-PMIOLGFX.js";var Ct=Symbol.for(""),Vt=h=>{if(h?.r===Ct)return h?._$litStatic$},Et=h=>({_$litStatic$:h,r:Ct});var Rt=new Map,Pe=h=>(s,...e)=>{let t=e.length,r,a,n=[],o=[],c,u=0,m=!1;for(;u<t;){for(c=s[u];u<t&&(a=e[u],(r=Vt(a))!==void 0);)c+=r+s[++u],m=!0;u!==t&&o.push(a),n.push(c),u++}if(u===t&&n.push(s[t]),m){let k=n.join("$$lit$$");(s=Rt.get(k))===void 0&&(n.raw=n,Rt.set(k,s=n)),e=o}return h(s,...e)},Nt=Pe(i),Ft=Pe(je),Wt=Pe(qe);var Ae=class extends B{static{this.properties={options:{attribute:!1}}}ask(s){return this.options=s,new Promise(e=>{this.resolve=e,this.updateComplete.then(()=>{this.renderRoot.querySelector("dialog")?.showModal(),this.renderRoot.querySelector(".cancel")?.focus()})})}close(s){this.renderRoot.querySelector("dialog")?.close(),this.resolve?.(s),this.resolve=void 0}render(){let s=this.options;return s?i`<dialog
      aria-labelledby="title"
      aria-describedby="text"
      @cancel=${e=>{e.preventDefault(),this.close(!1)}}
      @click=${e=>{e.target===e.currentTarget&&this.close(!1)}}
    >
      <div class="content">
        <h2 id="title">${s.title}</h2>
        <p id="text">${s.text}</p>
        <div class="actions">
          <button class="btn cancel" @click=${()=>this.close(!1)}>${s.cancel}</button>
          <button
            class="btn filled ${s.danger?"danger":""}"
            @click=${()=>this.close(!0)}
          >
            ${s.confirm}
          </button>
        </div>
      </div>
    </dialog>`:i``}static{this.styles=[j,q,g`
      dialog {
        border: none;
        padding: 0;
        border-radius: var(--ha-dialog-border-radius, 24px);
        background: var(--mdc-theme-surface, var(--nas-surface));
        color: var(--primary-text-color);
        width: min(420px, calc(100vw - 32px));
        box-shadow: 0 12px 40px rgba(0, 0, 0, 0.3);
      }
      dialog::backdrop {
        background: rgba(0, 0, 0, 0.45);
      }
      .content {
        padding: 24px;
      }
      h2 {
        margin: 0 0 12px;
        font-size: 22px;
        font-weight: 400;
        line-height: 28px;
      }
      p {
        margin: 0;
        color: var(--secondary-text-color);
        font-size: 14px;
        line-height: 20px;
      }
      .actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
        margin-top: 24px;
      }
    `]}};customElements.get("asustor-confirm")||customElements.define("asustor-confirm",Ae);async function Lt(h,s){let e=h.shadowRoot??h,t=e.querySelector("asustor-confirm");return t||(t=document.createElement("asustor-confirm"),e.appendChild(t)),t.ask(s)}var f=class extends B{constructor(){super();this.watched=[];this.narrow=!1,this.base=""}static{this.properties={hass:{attribute:!1},nas:{attribute:!1},history:{attribute:!1},version:{type:Number},narrow:{type:Boolean,reflect:!0},base:{},sub:{}}}willUpdate(e){e.has("nas")&&(this.watched=xe(this.nas))}shouldUpdate(e){if(e.size===1&&e.has("hass")){let t=e.get("hass");return fe(t,this.hass,this.watched)}return!0}t(e,t){return w(this.hass,e,t)}href(e){return`${this.base}/${e}`}go(e){T(this.href(e))}moreInfo(e){e&&ut(this,e)}async call(e,t,r,a={}){try{return await this.hass.callService(e,t,a,{entity_id:r}),!0}catch(n){let o=n?.message??String(n);return ve(this,this.t("action.failed",{error:o})),!1}}confirm(e){return Lt(this,{cancel:this.t("action.cancel"),...e})}static{this.styles=[j,q,zt,g`
      :host {
        display: block;
      }
      .page {
        display: flex;
        flex-direction: column;
        gap: var(--nas-gap);
      }
      .two {
        display: grid;
        gap: var(--nas-gap);
        grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
        align-items: start;
      }
      :host([narrow]) .two {
        grid-template-columns: 1fr;
      }
    `]}};function It(h,s){let e=s.unit??s.values[0]?.unit??"";return i`<section class="card tile ${s.wide?"wide":""}">
    <div class="tile-head">
      <span class="tile-icon">${l(s.icon)}</span>
      <span class="tile-label">${s.label}</span>
    </div>
    <div class="tile-values ${s.values.length>1?"pair":""}">
      ${s.values.map(t=>i`<div class="tile-value">
          ${t.label?i`<span class="tile-sub" style=${t.color?`color: ${t.color}`:""}
                >${t.label}</span
              >`:p}
          <span class="big num">${t.value}</span><span class="unit">${t.unit}</span>
        </div>`)}
    </div>
    <asustor-chart
      .series=${s.series}
      .span=${36e5}
      .min=${s.min}
      .max=${s.max}
      .minSpan=${s.minSpan}
      .label=${s.label}
      .formatValue=${t=>`${I(t,h.locale,{maximumFractionDigits:1})} ${e}`.trim()}
      .formatTime=${t=>P(t,h)}
    ></asustor-chart>
    ${s.footer?i`<div class="tile-foot muted ellipsis">${s.footer}</div>`:p}
  </section>`}function E(h,s,e,t){return{points:h.points(s,36e5),color:e,label:t}}function Pt(h,s){let e=b(h,s);return y(e)?_t(h,e):void 0}var At=g`
  .tiles {
    display: grid;
    gap: var(--nas-gap);
    grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  }
  /* Two to a row on phones; a wide one takes a whole row. */
  :host([narrow]) .tiles {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  :host([narrow]) .tile.wide {
    grid-column: span 2;
  }
  .tile {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 14px 16px 12px;
  }
  /* Charts line up along the bottom of a row of tiles. */
  .tile asustor-chart {
    margin-top: auto;
  }
  .tile-head {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--secondary-text-color);
    font-size: 13px;
    font-weight: 500;
    --icon-size: 18px;
  }
  .tile-icon {
    display: inline-flex;
    color: var(--primary-color);
  }
  .tile-values {
    display: flex;
    gap: 4px 16px;
    align-items: baseline;
    flex-wrap: wrap;
  }
  .pair .big {
    font-size: 22px;
  }
  .tile-value {
    display: flex;
    align-items: baseline;
    gap: 3px;
  }
  .tile-sub {
    font-size: 12px;
    font-weight: 500;
    margin-inline-end: 4px;
  }
  .big {
    font-size: 28px;
    line-height: 34px;
    font-weight: 400;
    letter-spacing: -0.01em;
  }
  .unit {
    font-size: 14px;
    color: var(--secondary-text-color);
  }
  .tile-foot {
    font-size: 12px;
  }
`;var De=class extends f{render(){let s=this.nas,e=this.mainPort();return this.history.request(this.hass,[s.entities.cpu_usage,s.entities.memory_usage,Ie(s).entityId,e?.entities.network_download,e?.entities.network_upload],36e5),i`<div class="page">
      ${s.online?p:i`<div class="banner" data-level="error">
        ${l(X)}<span>${this.t("nas.offline")}</span>
      </div>`}
      ${this.hero(s)}
      <div class="tiles">${this.tiles(s)}</div>
      <div class="grid" style="--grid-min: 320px">
        ${this.volumes(s)} ${this.drives(s)} ${this.health(s)}
      </div>
    </div>`}mainPort(){let s=this.nas.interfaces;return s.find(e=>e.link_up)??s[0]}hero(s){let e=be(s),t=$e(s.system.boot_time),r=Re(s).filter(a=>a.level!=="info").length;return i`<section class="card hero">
      <asustor-chassis
        ?compact=${this.narrow}
        .bays=${F(this.hass,s)}
        .leds=${W(s)}
        .labels=${Y(this.hass)}
        .display=${J(s)}
        .model=${s.system.model??""}
        @bay-click=${a=>this.go(`storage/${encodeURIComponent(a.detail.key)}`)}
      ></asustor-chassis>
      <div class="identity">
        <div class="name-row">
          <h2>${C(this.hass,s)}</h2>
          ${s.online?ae(this.hass,e):ae(this.hass,"error")}
        </div>
        <div class="muted">
          ${[s.system.model,s.system.adm_version&&`ADM ${s.system.adm_version}`].filter(Boolean).join(" · ")}
        </div>
        <p class="summary" data-level=${r?e:"ok"}>
          ${l(r?D:Se)}
          <span>
            ${r?this.t("nas.status.issues",{count:r}):this.t("nas.status.ok")}
          </span>
        </p>
        <dl class="facts">
          ${d(this.t("about.uptime"),t===void 0?void 0:se(t,this.hass.locale))}
          ${d(this.t("about.cpu"),s.system.cpu_model)}
          ${d(this.t("about.memory"),s.system.memory_total_mb||s.resources.memory_total_mb?M(s.system.memory_total_mb||s.resources.memory_total_mb||0,this.hass.locale):void 0)}
          ${d(this.t("about.serial"),i`<span class="mono">${s.system.serial}</span>`)}
        </dl>
      </div>
    </section>`}tiles(s){let e=this.hass,t=s.entities,r=s.cores.length,a=s.resources.memory_total_mb,n=s.resources.memory_free_mb,o=Ie(s),c=o.kind==="system_temperature"?Pt(e,t.cpu_temperature):void 0,u=this.mainPort(),m=[{label:this.t("metric.cpu"),icon:ce,values:[R(e,t.cpu_usage,s.resources.cpu_usage,"%")],series:[E(this.history,t.cpu_usage,"var(--nas-rx)")],min:0,max:100,footer:r?this.t("metric.cores",{count:r}):s.system.cpu_model??void 0},{label:this.t("metric.memory"),icon:ue,values:[R(e,t.memory_usage,s.resources.memory_used_percent,"%")],series:[E(this.history,t.memory_usage,"var(--nas-rx)")],min:0,max:100,footer:a&&n!=null?this.t("metric.memory_of",{used:M(a-n,e.locale),total:M(a,e.locale)}):void 0}];if(u){let N=R(e,u.entities.network_download,u.rx_rate,"B/s"),Mt=R(e,u.entities.network_upload,u.tx_rate,"B/s");m.push({label:this.t("metric.network"),icon:he,values:[{...N,label:"↓",color:"var(--nas-rx)"},{...Mt,label:"↑",color:"var(--nas-tx)"}],series:[E(this.history,u.entities.network_download,"var(--nas-rx)",this.t("metric.download")),E(this.history,u.entities.network_upload,"var(--nas-tx)",this.t("metric.upload"))],min:0,unit:N.unit,footer:u.name,wide:!0})}(o.entityId||o.raw!=null)&&m.push({label:this.t("metric.temperature"),icon:O,values:[R(e,o.entityId,o.raw,"°C")],series:[E(this.history,o.entityId,o.color)],minSpan:10,footer:c?this.t("metric.cpu_temp",{value:c}):void 0});let k=m.filter(N=>!N.wide);return k.length%2&&(k[k.length-1].wide=!0),m.map(N=>It(e,N))}volumes(s){return i`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${l(pe)}</span>
        <h3>${this.t("storage.volumes")}</h3>
        <a class="link" href=${this.href("storage")}>${this.t("action.details")}</a>
      </div>
      ${s.volumes.length?s.volumes.map(e=>{let t=e.used_percent;return i`<a class="volume" href=${this.href("storage")}>
              <div class="volume-head">
                <span class="volume-name">${e.name}</span>
                ${e.raid_level?i`<span class="chip">${e.raid_level}</span>`:p}
                <span class="grow"></span>
                ${$(Z(e),v(this.hass,e.entities.volume_status,e.status??S(this.hass,Z(e))))}
              </div>
              ${A(t,e.name,G(t))}
              <div class="volume-foot muted num">
                <span>
                  ${this.t("storage.used_of",{used:_(e.used_gb,this.hass.locale)??"—",total:_(e.total_gb,this.hass.locale)??"—"})}
                </span>
                <span>${t==null?"":x(t,this.hass.locale)}</span>
              </div>
            </a>`}):i`<div class="empty">${this.t("storage.no_volumes")}</div>`}
    </section>`}drives(s){return i`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${l(U)}</span>
        <h3>${this.t("overview.drives")}</h3>
        <a class="link" href=${this.href("storage")}>${this.t("action.details")}</a>
      </div>
      ${s.disks.length?K(s.disks).map(e=>{let t=z(e);return i`<a
              class="row drive-row"
              href=${this.href(`storage/${encodeURIComponent(e.key)}`)}
              title=${[e.bay,e.model].filter(Boolean).join(" · ")}
            >
              <span class="led" data-level=${t}></span>
              <span class="drive-bay ellipsis">${e.bay}</span>
              <span class="drive-size muted num">${ne(this.hass,e)??""}</span>
              <span class="drive-temp num">${re(this.hass,e)??""}</span>
              <span class="drive-state" data-level=${t}>${_e(this.hass,e)}</span>
              ${l(L)}
            </a>`}):i`<div class="empty">${this.t("chassis.empty")}</div>`}
    </section>`}health(s){let e=Re(s);return i`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${l(Se)}</span>
        <h3>${this.t("overview.health")}</h3>
      </div>
      ${e.length?e.map(t=>this.issue(t)):i`<div class="all-good">
            ${l(le)}<span>${this.t("issue.none")}</span>
          </div>`}
    </section>`}issue(s){let e=s.level==="info"?et:s.level==="error"?X:D;return i`<a class="row issue" href=${this.href(s.page)} data-level=${s.level}>
      ${l(e)}
      <span class="grow">${St(this.hass,s)}</span>
      ${l(L)}
    </a>`}static{this.styles=[f.styles,At,g`
      /* The NAS as wide as its drives need; its details beside it, or
         below when there is no room. */
      .hero {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 24px 40px;
        padding: 20px 24px;
      }
      .hero asustor-chassis {
        flex: 0 1 auto;
        min-width: 0;
        max-width: 100%;
      }
      :host([narrow]) .hero {
        padding: 12px;
      }
      .identity {
        flex: 1 1 280px;
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
      }
      .name-row {
        display: flex;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
      }
      .name-row h2 {
        margin: 0;
        font-size: 24px;
        font-weight: 400;
        line-height: 32px;
      }
      .summary {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 12px 0;
        font-size: 14px;
        --icon-size: 20px;
      }
      .summary asustor-icon {
        color: var(--level-color);
      }
      .identity .facts {
        font-size: 13px;
        gap: 6px 20px;
      }
      .volume {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px 0;
        color: inherit;
        text-decoration: none;
      }
      .volume + .volume {
        border-top: 1px solid var(--nas-border-color);
      }
      .volume-head {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .volume-name {
        font-weight: 500;
      }
      .volume-foot {
        display: flex;
        justify-content: space-between;
        font-size: 13px;
      }
      .grow {
        flex: 1;
      }
      .led {
        width: 10px;
        height: 10px;
        border-radius: 50%;
        flex: none;
        background: var(--level-color);
      }
      .row {
        font-size: 14px;
        --icon-size: 20px;
      }
      .row > asustor-icon:last-child {
        color: var(--secondary-text-color);
      }
      .drive-bay {
        font-weight: 500;
        min-width: 0;
      }
      .drive-row {
        gap: 10px;
      }
      .drive-size {
        flex: 1;
        white-space: nowrap;
      }
      .drive-temp {
        white-space: nowrap;
      }
      /* A long state, such as a S.M.A.R.T. warning in some languages, wraps
         rather than cutting the drive's name short: it gives way far sooner
         than the name does. */
      .drive-state {
        color: var(--level-color);
        font-size: 13px;
        text-align: end;
        flex-shrink: 1000;
      }
      .issue > asustor-icon:first-child {
        color: var(--level-color);
      }
      .all-good {
        display: flex;
        gap: 10px;
        align-items: center;
        color: var(--secondary-text-color);
        font-size: 14px;
        padding: 8px 0;
        --icon-size: 20px;
      }
      .all-good asustor-icon {
        color: var(--nas-ok);
      }
    `]}};customElements.get("asustor-page-overview")||customElements.define("asustor-page-overview",De);var Me=class extends f{render(){let s=this.nas;return i`<div class="page">
      <div class="section-title">${this.t("storage.volumes")}</div>
      ${s.volumes.length?i`<div class="grid" style="--grid-min: 340px">
            ${s.volumes.map(e=>this.volume(e))}
          </div>`:i`<div class="card empty">${this.t("storage.no_volumes")}</div>`}
      <div class="section-title">${this.t("storage.drives")}</div>
      <section class="card drives">
        <asustor-chassis
          ?compact=${this.narrow}
          .bays=${F(this.hass,s)}
          .leds=${W(s)}
          .labels=${Y(this.hass)}
          .display=${J(s)}
          .model=${s.system.model??""}
          @bay-click=${e=>this.go(`storage/${encodeURIComponent(e.detail.key)}`)}
        ></asustor-chassis>
        ${s.disks.length?this.table(K(s.disks)):p}
      </section>
    </div>`}volume(s){let e=s.used_percent,t=Z(s),r=this.hass.locale,a=s.entities,n=s.sync_progress!=null&&t==="busy",o=v(this.hass,a.volume_status,s.status??S(this.hass,t));return i`<section class="card volume">
      <div class="card-header">
        <span class="icon-tile">${l(pe)}</span>
        <h3>${s.name}</h3>
        <button class="badge-btn" @click=${()=>this.moreInfo(a.volume_status)}>
          ${$(t,o)}
        </button>
      </div>
      <div class="chips">
        ${s.raid_level?i`<span class="chip">${s.raid_level}</span>`:p}
        ${s.file_system?i`<span class="chip">${s.file_system}</span>`:p}
      </div>
      <div class="usage">
        <span class="big num">${e==null?"—":x(e,r)}</span>
        <span class="muted">${this.t("storage.used")}</span>
      </div>
      ${A(e,s.name,G(e))}
      ${n?i`<div class="sync muted">
            ${this.t("storage.sync",{state:o,value:x(s.sync_progress??0,r)})}
            ${A(s.sync_progress,o,"busy")}
          </div>`:p}
      <dl class="sizes num">
        <div>
          <dt>${this.t("storage.used")}</dt>
          <dd>${_(s.used_gb,r)??"—"}</dd>
        </div>
        <div>
          <dt>${this.t("storage.free")}</dt>
          <dd>${_(s.free_gb,r)??"—"}</dd>
        </div>
        <div>
          <dt>${this.t("storage.total")}</dt>
          <dd>${_(s.total_gb,r)??"—"}</dd>
        </div>
      </dl>
    </section>`}table(s){return this.narrow?i`<div class="list">
        ${s.map(e=>{let t=z(e);return i`<a class="row" href=${this.href(`storage/${encodeURIComponent(e.key)}`)}>
            <span class="led" data-level=${t}></span>
            <span class="list-main">
              <span class="strong">${e.bay}</span>
              <span class="muted ellipsis">${[e.model,ne(this.hass,e)].filter(Boolean).join(" · ")}</span>
            </span>
            ${t==="ok"?i`<span class="num">${re(this.hass,e)??""}</span>`:i`<span class="state small" data-level=${t}>${_e(this.hass,e)}</span>`}
            ${l(L)}
          </a>`})}
      </div>`:i`<table>
      <thead>
        <tr>
          <th>${this.t("storage.col.bay")}</th>
          <th>${this.t("storage.col.model")}</th>
          <th>${this.t("storage.col.type")}</th>
          <th class="end">${this.t("storage.col.capacity")}</th>
          <th class="end">${this.t("storage.col.temperature")}</th>
          <th>${this.t("storage.col.status")}</th>
          <th>${this.t("storage.col.smart")}</th>
          <th class="end">${this.t("storage.col.life")}</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        ${s.map(e=>{let t=z(e),r=e.entities,a=this.href(`storage/${encodeURIComponent(e.key)}`);return i`<tr
            @click=${n=>{n.target.closest("a")||this.go(`storage/${encodeURIComponent(e.key)}`)}}
          >
            <td>
              <a class="bay-link" href=${a}>
                <span class="led" data-level=${t}></span>${e.bay}
              </a>
            </td>
            <td class="ellipsis model">${e.model??"—"}</td>
            <td class="muted">${e.kind??"—"}</td>
            <td class="end num">${ne(this.hass,e)??"—"}</td>
            <td class="end num">${re(this.hass,e)??"—"}</td>
            <td>
              <span class="state" data-level=${Ht(e,t)}>
                ${v(this.hass,r.disk_status,e.status??S(this.hass,t))}
              </span>
            </td>
            <td>
              <span class="state" data-level=${e.smart_ok===!1?t==="error"?"error":"warning":""}>
                ${v(this.hass,r.disk_smart_status,e.smart_status)}
              </span>
            </td>
            <td class="end num">${v(this.hass,r.disk_life_left,e.life_left==null?null:`${e.life_left} %`)}</td>
            <td class="end chevron">${l(L)}</td>
          </tr>`})}
      </tbody>
    </table>`}static{this.styles=[f.styles,g`
      .volume {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .volume .card-header {
        margin-bottom: 0;
      }
      .badge-btn {
        border: none;
        background: none;
        padding: 0;
        cursor: pointer;
      }
      .chips {
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
      }
      .usage {
        display: flex;
        align-items: baseline;
        gap: 8px;
        margin-top: 4px;
      }
      .big {
        font-size: 32px;
        line-height: 38px;
      }
      .volume .bar {
        --bar-height: 10px;
      }
      .sync {
        display: flex;
        flex-direction: column;
        gap: 6px;
        font-size: 13px;
      }
      .sizes {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 8px;
        margin: 4px 0 0;
      }
      .sizes dt {
        font-size: 12px;
        color: var(--secondary-text-color);
      }
      .sizes dd {
        margin: 2px 0 0;
        font-size: 15px;
      }
      .drives {
        display: flex;
        flex-direction: column;
        gap: 20px;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        font-size: 14px;
      }
      th {
        text-align: start;
        font-weight: 500;
        font-size: 12px;
        color: var(--secondary-text-color);
        padding: 8px;
        border-bottom: 1px solid var(--nas-border-color);
        white-space: nowrap;
      }
      td {
        padding: 10px 8px;
        border-bottom: 1px solid var(--nas-border-color);
        white-space: nowrap;
      }
      tbody tr {
        cursor: pointer;
      }
      tbody tr:hover {
        background: var(--nas-subtle);
      }
      tbody tr:last-child td {
        border-bottom: none;
      }
      .end {
        text-align: end;
      }
      .model {
        max-width: 280px;
      }
      .bay-link {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        color: inherit;
        text-decoration: none;
        font-weight: 500;
      }
      .led {
        width: 10px;
        height: 10px;
        border-radius: 50%;
        flex: none;
        background: var(--level-color);
      }
      .state {
        color: var(--level-color, inherit);
      }
      .small {
        font-size: 13px;
        white-space: nowrap;
      }
      .chevron {
        width: 24px;
        color: var(--secondary-text-color);
        --icon-size: 20px;
      }
      .list-main {
        display: flex;
        flex-direction: column;
        flex: 1;
        min-width: 0;
      }
      .strong {
        font-weight: 500;
      }
      .row {
        --icon-size: 20px;
      }
    `]}};function Ht(h,s){return ge(h.status)?"error":s==="busy"||s==="ok"?s:h.status?"ok":""}customElements.get("asustor-page-storage")||customElements.define("asustor-page-storage",Me);var Ve=class extends f{constructor(){super(...arguments);this.toDevice=e=>{e.metaKey||e.ctrlKey||e.shiftKey||(e.preventDefault(),T(e.currentTarget.pathname))}}get disk(){return this.nas.disks.find(e=>e.key===this.sub)}render(){let e=this.disk,t=i`<a class="back" href=${this.href("storage")}>
      ${l(We)}${this.t("drive.back")}
    </a>`;if(!e)return i`<div class="page">${t}<div class="card empty">${this.t("drive.not_found")}</div></div>`;this.history.request(this.hass,[e.entities.disk_temperature],864e5);let r=z(e),a=e.device_id?this.hass.devices[e.device_id]:void 0,n=a?.manufacturer&&!e.model?.toLowerCase().startsWith(a.manufacturer.toLowerCase())?a.manufacturer:void 0;return i`<div class="page">
      ${t}
      <section class="card head">
        <div class="head-main">
          <span class="icon-tile big-tile">${l(Ce(e)?Xe:U)}</span>
          <div class="titles">
            <div class="title-row">
              <h2>${e.bay}</h2>
              ${ae(this.hass,r)}
            </div>
            <div class="muted">
              ${[n,e.model,_(e.size_gb,this.hass.locale)].filter(Boolean).join(" · ")}
            </div>
          </div>
        </div>
        <asustor-chassis
          compact
          .bays=${F(this.hass,this.nas)}
          .leds=${W(this.nas)}
          .labels=${Y(this.hass)}
          .model=${this.nas.system.model??""}
          .display=${J(this.nas)}
          .selected=${e.key}
          @bay-click=${o=>this.go(`storage/${encodeURIComponent(o.detail.key)}`)}
        ></asustor-chassis>
      </section>
      <div class="columns">
        <div class="stack">${this.health(e)} ${this.temperature(e)}</div>
        <div class="stack">${this.endurance(e)} ${this.info(e)} ${this.entities(e)}</div>
      </div>
    </div>`}yesNo(e){if(e!=null)return this.t(e?"drive.yes":"drive.no")}verdict(e){let t=z(e),r;if(ge(e.status))r=this.t("drive.summary.bad",{state:v(this.hass,e.entities.disk_status,e.status)});else if(e.problem&&e.smart_ok===!1)r=this.t("drive.summary.smart",{state:v(this.hass,e.entities.disk_smart_status,e.smart_status)});else if(e.problem)r=this.t("drive.summary.problem");else if(t==="ok")r=this.t("drive.summary.ok");else return i``;return i`<p class="verdict" data-level=${t}>${l(t==="error"?X:t==="warning"?D:le)}<span>${r}</span></p>`}health(e){let t=e.entities,r=$t(e.critical_warning),a=e.error&&e.error.trim().toLowerCase()!=="none"?e.error:null;return i`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${l(Ze)}</span>
        <h3>${this.t("drive.health")}</h3>
      </div>
      ${this.verdict(e)}
      <dl class="facts">
        ${d(this.t("drive.status"),this.stateLink(t.disk_status,e.status))}
        ${d(this.t("drive.smart"),this.stateLink(t.disk_smart_status,e.smart_status))}
        ${d(this.t("drive.bad_blocks"),this.yesNo(e.bad_blocks))}
        ${d(this.t("drive.error"),a??(e.error==null?void 0:this.t("drive.none")))}
        ${e.critical_warning==null?p:d(this.t("drive.nvme"),r.length?i`${r.map(n=>i`<div class="warn">${this.t(`drive.nvme.${n}`)}</div>`)}`:this.t("drive.none"))}
      </dl>
    </section>`}stateLink(e,t){let r=v(this.hass,e,t);return!e||!this.hass.states[e]?r:i`<button class="state-link" @click=${()=>this.moreInfo(e)}>${r}</button>`}temperature(e){let t=e.entities.disk_temperature,a=b(this.hass,t)?.attributes.unit_of_measurement??"°C",n=this.history.points(t,864e5),o=ft(n),c=m=>`${I(m,this.hass.locale,{maximumFractionDigits:1})} ${a}`,u=ye(this.hass,t,e.temperature);return i`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${l(O)}</span>
        <h3>${this.t("drive.temperature")}</h3>
        <span class="big num">${u??"—"}</span>
      </div>
      ${t?i`<asustor-chart
            variant="detail"
            .series=${[{points:n,color:"var(--nas-series-1)",label:this.t("drive.temperature")}]}
            .span=${864e5}
            .minSpan=${10}
            .label=${this.t("drive.temperature")}
            .formatValue=${c}
            .formatTime=${m=>P(m,this.hass)}
          ></asustor-chart>`:p}
      ${o?i`<div class="muted small">
            ${this.t("drive.temperature_range",{min:c(o.min),max:c(o.max)})}
          </div>`:p}
    </section>`}endurance(e){let t=e.entities,r=b(this.hass,t.disk_life_left),a=y(r)?Number(r.state):e.life_left;if(a==null&&e.written_gb==null)return p;let n=a==null?"unknown":a<=10?"warning":"ok";return i`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${l(lt)}</span>
        <h3>${this.t("drive.endurance")}</h3>
      </div>
      <div class="endurance">
        ${a==null?p:ie(a,this.t("drive.life_left"),x(a,this.hass.locale),n)}
        <dl class="facts">
          ${d(this.t("drive.life_left"),a==null?void 0:this.stateLink(t.disk_life_left,x(a,this.hass.locale)))}
          ${d(this.t("drive.written"),e.written_gb==null&&!t.disk_written?void 0:this.stateLink(t.disk_written,_(e.written_gb,this.hass.locale)))}
        </dl>
      </div>
    </section>`}info(e){let t=e.device_id?this.hass.devices[e.device_id]:void 0;return i`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${l(de)}</span>
        <h3>${this.t("drive.info")}</h3>
      </div>
      <dl class="facts">
        ${d(this.t("drive.model"),e.model)}
        ${d(this.t("drive.manufacturer"),t?.manufacturer)}
        ${d(this.t("drive.serial"),e.serial?i`<span class="mono">${e.serial}</span>`:void 0)}
        ${d(this.t("drive.firmware"),e.firmware)}
        ${d(this.t("drive.type"),e.kind??(Ce(e)?"M.2":void 0))}
        ${d(this.t("drive.capacity"),_(e.size_gb,this.hass.locale))}
        ${d(this.t("drive.bay"),e.bay)}
      </dl>
      ${e.device_id&&this.hass.user?.is_admin?i`<a class="btn device" href="/config/devices/device/${e.device_id}" @click=${this.toDevice}>
            ${this.t("panel.open_device")}
          </a>`:p}
    </section>`}entities(e){let t=Object.values(e.entities).filter(n=>this.hass.states[n]),r=e.device_id?this.hass.devices[e.device_id]:void 0,a=r?.name_by_user||r?.name;return i`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${l(pt)}</span>
        <h3>${this.t("drive.entities")}</h3>
      </div>
      ${t.map(n=>{let c=this.hass.states[n].attributes.friendly_name??n;return a&&c.startsWith(`${a} `)&&(c=c.slice(a.length+1)),i`<button class="row" @click=${()=>this.moreInfo(n)}>
          <span class="grow ellipsis">${c.charAt(0).toUpperCase()}${c.slice(1)}</span>
          <span class="muted num">${v(this.hass,n)}</span>
          ${l(L)}
        </button>`})}
    </section>`}static{this.styles=[f.styles,g`
      .back {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        align-self: flex-start;
        color: var(--primary-color);
        text-decoration: none;
        font-size: 14px;
        font-weight: 500;
        margin: -4px 0 -4px -6px;
        --icon-size: 20px;
      }
      .head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px 24px;
        flex-wrap: wrap;
      }
      .head-main {
        display: flex;
        align-items: center;
        gap: 16px;
        min-width: 0;
      }
      .head asustor-chassis {
        max-width: 100%;
      }
      .big-tile {
        width: 56px;
        height: 56px;
        border-radius: 14px;
        --icon-size: 30px;
      }
      .title-row {
        display: flex;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
      }
      .title-row h2 {
        margin: 0;
        font-size: 22px;
        font-weight: 400;
      }
      /* Two columns of cards, one on narrow screens. */
      .columns {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr));
        gap: var(--nas-gap);
        align-items: start;
      }
      .big {
        font-size: 22px;
        font-weight: 400;
      }
      .small {
        font-size: 13px;
        margin-top: 8px;
      }
      .verdict {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        margin: 0 0 16px;
        padding: 10px 12px;
        border-radius: 10px;
        background: color-mix(in srgb, var(--level-color) 10%, transparent);
        font-size: 14px;
        line-height: 20px;
        --icon-size: 20px;
      }
      .verdict asustor-icon {
        color: var(--level-color);
        flex: none;
      }
      .warn {
        color: var(--nas-warning);
      }
      .endurance {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 16px 32px;
        --ring-size: 104px;
      }
      .device {
        margin-top: 16px;
      }
      .row {
        font-size: 14px;
        --icon-size: 20px;
      }
      .row > asustor-icon {
        color: var(--secondary-text-color);
      }
      .grow {
        flex: 1;
        min-width: 0;
      }
    `]}};customElements.get("asustor-page-drive")||customElements.define("asustor-page-drive",Ve);var He=class extends f{render(){let s=this.nas.interfaces;return this.history.request(this.hass,s.flatMap(e=>[e.entities.network_download,e.entities.network_upload]),36e5),i`<div class="page">
      ${s.length?i`<div class="grid ports" style="--grid-min: 420px">${s.map(e=>this.port(e))}</div>`:i`<div class="card empty">${this.t("network.no_ports")}</div>`}
    </div>`}port(s){let e=s.entities,t=this.hass,r=b(t,e.network_link),a=y(r)?r.state==="on":s.link_up,n=R(t,e.network_download,s.rx_rate,"B/s"),o=R(t,e.network_upload,s.tx_rate,"B/s"),c=b(t,e.network_download)?.attributes.unit_of_measurement??"B/s",u=s.speed_mbps?yt(s.speed_mbps,t.locale):void 0,m=e.network_received||e.network_sent||s.rx_bytes!=null;return i`<section class="card port">
      <div class="card-header">
        <span class="icon-tile" data-level=${a?"ok":"unknown"}>
          ${l(a===!1?Te:tt)}
        </span>
        <h3>${s.name}</h3>
        ${a==null?p:$(a?"ok":"unknown",a?[this.t("network.connected"),u].filter(Boolean).join(" · "):this.t("network.disconnected"))}
      </div>
      ${a===!1?i`<div class="no-link">${l(Te)}<span>${this.t("network.no_link")}</span></div>`:this.traffic(s,n,o,c)}
      <dl class="facts">
        ${d(this.t("network.speed"),u??(e.network_link_speed?v(t,e.network_link_speed):void 0))}
        ${d(this.t("network.ipv4"),s.ipv4?i`<span class="mono">${s.ipv4}</span>`:void 0)}
        ${d(this.t("network.ipv6"),s.ipv6?i`<span class="mono">${s.ipv6}</span>`:void 0)}
        ${d(this.t("network.mac"),s.mac?i`<span class="mono">${s.mac.toUpperCase()}</span>`:void 0)}
        ${m?i`${d(this.t("network.received"),v(t,e.network_received,s.rx_bytes==null?null:Ee(s.rx_bytes,t.locale)))}
            ${d(this.t("network.sent"),v(t,e.network_sent,s.tx_bytes==null?null:Ee(s.tx_bytes,t.locale)))}`:p}
      </dl>
      ${m?p:i`<div class="muted small">${this.t("network.totals_hint")}</div>`}
    </section>`}traffic(s,e,t,r){let a=s.entities,n=this.hass;return i`<div class="rates">
      <div class="rate">
        <span class="arrow rx">↓</span>
        <span class="big num">${e.value}</span><span class="unit">${e.unit}</span>
        <span class="muted label">${this.t("metric.download")}</span>
      </div>
      <div class="rate">
        <span class="arrow tx">↑</span>
        <span class="big num">${t.value}</span><span class="unit">${t.unit}</span>
        <span class="muted label">${this.t("metric.upload")}</span>
      </div>
    </div>
    <div class="muted small">${this.t("network.throughput")}</div>
    <asustor-chart
      variant="detail"
      .series=${[E(this.history,a.network_download,"var(--nas-rx)",this.t("metric.download")),E(this.history,a.network_upload,"var(--nas-tx)",this.t("metric.upload"))]}
      .span=${36e5}
      .min=${0}
      .label=${this.t("network.throughput")}
      .formatValue=${o=>`${I(o,n.locale,{maximumFractionDigits:1})} ${r}`}
      .formatTime=${o=>P(o,n)}
    ></asustor-chart>`}static{this.styles=[f.styles,g`
      /* A port without a link is a short card; it need not match its neighbour. */
      .ports {
        align-items: start;
      }
      .port {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .port .card-header {
        margin-bottom: 0;
      }
      .icon-tile[data-level="unknown"] {
        color: var(--secondary-text-color);
        background: var(--nas-subtle);
      }
      .no-link {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 14px 16px;
        border-radius: 10px;
        background: var(--nas-subtle);
        color: var(--secondary-text-color);
        font-size: 14px;
        --icon-size: 20px;
      }
      .rates {
        display: flex;
        gap: 32px;
        flex-wrap: wrap;
      }
      .rate {
        display: grid;
        grid-template-columns: auto auto 1fr;
        align-items: baseline;
        column-gap: 4px;
      }
      .rate .label {
        grid-column: 2 / 4;
        font-size: 12px;
      }
      .arrow {
        font-size: 18px;
        font-weight: 500;
      }
      .arrow.rx {
        color: var(--nas-rx);
      }
      .arrow.tx {
        color: var(--nas-tx);
      }
      .big {
        font-size: 26px;
        line-height: 32px;
      }
      .unit {
        color: var(--secondary-text-color);
        font-size: 14px;
      }
      .small {
        font-size: 12px;
      }
      .facts {
        margin-top: 4px;
        font-size: 13px;
      }
    `]}};customElements.get("asustor-page-network")||customElements.define("asustor-page-network",He);var Bt=[["cpu_temperature","hardware.cpu_temperature",we.cpu_temperature],["system_temperature","hardware.system_temperature",we.system_temperature],["lan_chip_temperature","hardware.lan_chip_temperature",we.lan_chip_temperature]],Ut=[["reboot","power.restart","power.restart_hint",nt,"power.confirm_restart"],["shutdown","power.shutdown","power.shutdown_hint",ze,"power.confirm_shutdown"],["sleep","power.sleep","power.sleep_hint",rt,"power.confirm_sleep"],["wake","power.wake","power.wake_hint",it,null]],Be=class extends f{constructor(){super(...arguments);this.toHomeAssistant=e=>{e.metaKey||e.ctrlKey||e.shiftKey||(e.preventDefault(),T(e.currentTarget.pathname))}}render(){switch(this.sub){case"hardware":return this.hardware(this.nas);case"power":return this.power(this.nas);default:return this.about(this.nas)}}about(e){let t=e.system,r=$e(t.boot_time),a=t.memory_total_mb||e.resources.memory_total_mb,n=e.entities.last_boot;return i`<div class="page">
      ${e.snmp_standing_in.length?i`<div class="banner" data-level="warning">
            ${l(D)}
            <span>
              ${this.t("about.snmp_warning",{sections:kt(this.hass,e.snmp_standing_in.map(o=>this.t(`about.section.${o}`)))})}
            </span>
          </div>`:p}
      <div class="two">
        <section class="card">
          <div class="card-header">
            <span class="icon-tile">${l(me)}</span>
            <h3>${this.t("about.title")}</h3>
          </div>
          <dl class="facts">
            ${d(this.t("about.name"),C(this.hass,e))}
            ${d(this.t("about.model"),t.model)}
            ${d(this.t("about.serial"),i`<span class="mono">${t.serial}</span>`)}
            ${d(this.t("about.hostname"),t.hostname)}
            ${d(this.t("about.cpu"),t.cpu_model)}
            ${d(this.t("about.cores"),e.cores.length?String(e.cores.length):void 0)}
            ${d(this.t("about.memory"),a?M(a,this.hass.locale):void 0)}
            ${d(this.t("about.bios"),t.bios_version)}
            ${d(this.t("about.adm"),t.adm_version)}
            ${d(this.t("about.last_boot"),t.boot_time?y(b(this.hass,n))?i`<button class="state-link" @click=${()=>this.moreInfo(n)}>
                      ${Ne(b(this.hass,n).state,this.hass)}
                    </button>`:Ne(t.boot_time,this.hass):void 0)}
            ${d(this.t("about.uptime"),r===void 0?void 0:se(r,this.hass.locale))}
          </dl>
          <div class="actions">
            <a class="btn" href=${e.configuration_url} target="_blank" rel="noreferrer">
              ${l(Q)}${this.t("panel.open_adm")}
            </a>
            ${e.device_id&&this.hass.user?.is_admin?i`<a class="btn" href="/config/devices/device/${e.device_id}" @click=${this.toHomeAssistant}>
                  ${this.t("panel.open_device")}
                </a>`:p}
          </div>
        </section>
        <div class="stack">${this.firmware(e)} ${this.sources(e)}</div>
      </div>
    </div>`}firmware(e){let t=e.entities.firmware,r=b(this.hass,t),a=xt(e),n=e.firmware?.updating||r?.attributes.in_progress===!0,o=e.firmware?.update_progress??r?.attributes.update_percentage,c=n?"busy":a?"info":"ok",u=n?this.t("about.updating",{progress:o==null?"":x(o,this.hass.locale)}):a?this.t("about.update_available",{version:a}):this.t("about.up_to_date");return i`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${l(dt)}</span>
        <h3>${this.t("about.update")}</h3>
        ${$(c,u)}
      </div>
      <dl class="facts">
        ${d(this.t("about.adm"),e.system.adm_version)}
      </dl>
      ${n&&o!=null?i`<div class="spaced">${A(o,u,"busy")}</div>`:p}
      <div class="actions">
        ${a&&t&&this.hass.states[t]?i`<button class="btn filled" @click=${()=>this.moreInfo(t)}>${this.t("about.install")}</button>`:p}
        ${e.firmware?.release_url?i`<a class="btn" href=${e.firmware.release_url} target="_blank" rel="noreferrer">
              ${l(Q)}${this.t("about.release_notes")}
            </a>`:p}
      </div>
    </section>`}sources(e){let t=Object.entries(e.sources);return i`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${l(ct)}</span>
        <h3>${this.t("about.sources")}</h3>
      </div>
      <p class="muted hint">${this.t("about.sources_hint")}</p>
      <dl class="facts">
        ${t.map(([r,a])=>d(this.t(`about.section.${r}`),i`<span
              class="chip"
              data-level=${e.snmp_standing_in.includes(r)?"warning":"ok"}
              >${this.t(`about.source.${a}`)}</span
            >`))}
      </dl>
    </section>`}hardware(e){let t=Bt.filter(([r])=>e.entities[r]||e.resources[r]!=null);return this.history.request(this.hass,t.map(([r])=>e.entities[r]),864e5),i`<div class="page">
      <section class="card">
        <div class="card-header">
          <span class="icon-tile">${l(O)}</span>
          <h3>${this.t("hardware.temperatures")}</h3>
          <span class="muted small">${this.t("hardware.history")}</span>
        </div>
        ${t.length?this.temperatures(e,t):i`<div class="empty">${this.t("hardware.none")}</div>`}
      </section>
      <div class="two">${this.processor(e)} ${this.memory(e)}</div>
      ${e.fans.length?this.fans(e):p}
    </div>`}temperatures(e,t){let r=b(this.hass,e.entities[t[0][0]])?.attributes.unit_of_measurement??"°C";return i`
      <div class="legend">
        ${t.map(([a,n,o])=>i`<button class="legend-item" @click=${()=>this.moreInfo(e.entities[a])}>
            <span class="swatch" style="background: ${o}"></span>
            <span class="muted">${this.t(n)}</span>
            <span class="value num">${ye(this.hass,e.entities[a],e.resources[a])??"—"}</span>
          </button>`)}
      </div>
      <asustor-chart
        variant="detail"
        .series=${t.map(([a,n,o])=>({points:this.history.points(e.entities[a],864e5),color:o,label:this.t(n)}))}
        .span=${864e5}
        .minSpan=${10}
        .area=${!1}
        .label=${this.t("hardware.temperatures")}
        .formatValue=${a=>`${I(a,this.hass.locale,{maximumFractionDigits:1})} ${r}`}
        .formatTime=${a=>P(a,this.hass)}
      ></asustor-chart>
    `}processor(e){let t=te(this.hass,e.entities.cpu_usage)??e.resources.cpu_usage;return i`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${l(ce)}</span>
        <h3>${this.t("hardware.processor")}</h3>
        <button class="state-link big num" @click=${()=>this.moreInfo(e.entities.cpu_usage)}>
          ${v(this.hass,e.entities.cpu_usage,t==null?null:x(t,this.hass.locale))}
        </button>
      </div>
      ${e.system.cpu_model?i`<div class="muted small spaced">${e.system.cpu_model}</div>`:p}
      ${e.cores.length?i`<div class="cores">
            ${e.cores.map(r=>{let a=te(this.hass,r.entities.cpu_core_usage)??r.usage,n=this.t("hardware.core",{core:r.key});return i`<div class="core">
                <span class="muted">${n}</span>
                ${A(a,n,"ok")}
                <span class="num">${x(a,this.hass.locale)}</span>
              </div>`})}
          </div>`:p}
    </section>`}memory(e){let t=te(this.hass,e.entities.memory_usage)??e.resources.memory_used_percent,r=e.resources.memory_total_mb,a=e.resources.memory_free_mb,n=o=>M(o,this.hass.locale);return i`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${l(ue)}</span>
        <h3>${this.t("hardware.memory")}</h3>
      </div>
      <div class="memory">
        ${ie(t,this.t("hardware.memory"),t==null?"—":x(t,this.hass.locale),G(t))}
        <div class="muted">
          ${r&&a!=null?this.t("hardware.memory_detail",{used:n(r-a),free:n(a),total:n(r)}):p}
        </div>
      </div>
    </section>`}fans(e){return i`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${l(ke)}</span>
        <h3>${this.t("hardware.fans")}</h3>
      </div>
      <div class="fans">
        ${e.fans.map(t=>i`<button class="fan" @click=${()=>this.moreInfo(t.entities.fan_speed)}>
            <span class="spin" style="--rpm: ${t.rpm}">${l(ke)}</span>
            <span class="muted">${this.t("hardware.fan",{fan:t.key})}</span>
            <span class="num value">${v(this.hass,t.entities.fan_speed,`${t.rpm} rpm`)}</span>
          </button>`)}
      </div>
    </section>`}power(e){let t=C(this.hass,e),r=Ut.filter(([a])=>e.entities[a]);return i`<div class="page">
      <section class="card">
        <div class="card-header">
          <span class="icon-tile">${l(ze)}</span>
          <h3>${this.t("power.title")}</h3>
        </div>
        ${r.map(([a,n,o,c,u])=>{let m=e.entities[a],k=!!this.hass.states[m],N=k&&this.hass.states[m].state!=="unavailable";return i`<div class="power-row">
            <span class="power-icon ${a}">${l(c)}</span>
            <div class="grow">
              <div class="strong">${this.t(n)}</div>
              <div class="muted small">
                ${k?this.t(o):this.t("power.disabled",{name:this.t(n)})}
              </div>
            </div>
            ${k?i`<button
                  class="btn ${a==="shutdown"?"danger":""}"
                  ?disabled=${!N}
                  @click=${()=>this.press(m,n,u,t)}
                >
                  ${this.t(n)}
                </button>`:i`<button class="btn" @click=${()=>this.moreInfo(m)}>${this.t("power.enable")}</button>`}
          </div>`})}
      </section>
      ${e.ups?this.ups(e):p}
    </div>`}async press(e,t,r,a){r&&!await this.confirm({title:this.t(r,{name:a}),text:this.t("power.confirm_text"),confirm:this.t(t),danger:!0})||await this.call("button","press",e)&&ve(this,this.t("power.sent",{name:a}))}ups(e){let t=e.ups,r=e.entities,a=te(this.hass,r.ups_battery)??t.battery_charge,n=b(this.hass,r.ups_on_battery),o=y(n)?n.state==="on":t.on_battery;return i`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${l(Fe)}</span>
        <h3>${this.t("power.ups")}</h3>
        ${o==null?p:$(o?"warning":"ok",this.t(o?"power.ups_on_battery":"power.ups_on_mains"))}
      </div>
      <div class="memory">
        ${a==null?p:ie(a,this.t("power.ups_battery"),x(a,this.hass.locale),a<30?"warning":"ok")}
        <dl class="facts">
          ${d(this.t("power.ups_battery"),v(this.hass,r.ups_battery,a==null?null:x(a,this.hass.locale)))}
          ${d(this.t("power.ups_runtime"),r.ups_runtime?v(this.hass,r.ups_runtime):t.runtime_seconds==null?void 0:se(t.runtime_seconds,this.hass.locale))}
          ${d(this.t("power.ups_load"),t.load_percent==null?void 0:x(t.load_percent,this.hass.locale))}
          ${d(this.t("power.ups_status"),t.status)}
          ${d(this.t("drive.model"),[t.manufacturer,t.model].filter(Boolean).join(" ")||void 0)}
        </dl>
      </div>
    </section>`}static{this.styles=[f.styles,g`
      .actions {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
        margin-top: 16px;
      }
      .hint {
        margin: 0 0 12px;
        font-size: 13px;
        line-height: 18px;
      }
      .small {
        font-size: 13px;
      }
      .spaced {
        margin: 0 0 12px;
      }
      .big {
        font-size: 20px;
      }
      .legend {
        display: flex;
        gap: 8px 24px;
        flex-wrap: wrap;
        margin-bottom: 12px;
      }
      .legend-item {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        border: none;
        background: none;
        padding: 4px 0;
        color: inherit;
        cursor: pointer;
        font-size: 14px;
      }
      .legend-item .value {
        font-size: 18px;
      }
      .swatch {
        width: 10px;
        height: 10px;
        border-radius: 3px;
      }
      .cores {
        display: grid;
        gap: 10px 20px;
        grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
      }
      .core {
        display: grid;
        grid-template-columns: 64px 1fr 48px;
        align-items: center;
        gap: 10px;
        font-size: 13px;
      }
      .core .num {
        text-align: end;
      }
      .memory {
        display: flex;
        align-items: center;
        gap: 24px;
        flex-wrap: wrap;
        --ring-size: 112px;
      }
      .fans {
        display: grid;
        gap: 12px;
        grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
      }
      .fan {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px;
        border-radius: 10px;
        border: 1px solid var(--nas-border-color);
        background: none;
        color: inherit;
        cursor: pointer;
        text-align: start;
        font-size: 14px;
      }
      .fan .value {
        margin-inline-start: auto;
      }
      .spin {
        display: inline-flex;
        color: var(--primary-color);
      }
      .power-row {
        display: flex;
        align-items: center;
        gap: 16px;
        padding: 14px 0;
      }
      .power-row + .power-row {
        border-top: 1px solid var(--nas-border-color);
      }
      .power-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 40px;
        height: 40px;
        border-radius: 50%;
        background: var(--nas-subtle);
        color: var(--secondary-text-color);
        flex: none;
      }
      .power-icon.shutdown {
        color: var(--nas-error);
        background: color-mix(in srgb, var(--nas-error) 10%, transparent);
      }
      .grow {
        flex: 1;
        min-width: 0;
      }
      .strong {
        font-weight: 500;
      }
      .chip[data-level="warning"] {
        color: var(--nas-warning);
        border-color: color-mix(in srgb, var(--nas-warning) 50%, transparent);
      }
    `]}};customElements.get("asustor-page-system")||customElements.define("asustor-page-system",Be);var Ot=new Set(["queue","downloading","installing"]),Ue=class extends f{static{this.properties={...f.properties,_filter:{state:!0}}}constructor(){super(),this._filter=""}render(){let s=this.nas.apps,e=s.filter(n=>n.update_available).length,t=this._filter.trim().toLowerCase(),r=s.some(n=>n.entities.app&&!this.hass.states[n.entities.app]),a=ee(s).filter(n=>!t||n.name.toLowerCase().includes(t)||n.package.includes(t)).sort((n,o)=>Number(o.update_available)-Number(n.update_available));return i`<div class="page">
      <div class="top">
        <div>
          <div class="count">${this.t("apps.installed",{count:s.length})}</div>
          ${e?i`<div class="muted">${this.t("apps.updates",{count:e})}</div>`:p}
        </div>
        <label class="search">
          ${l(st)}
          <input
            type="search"
            placeholder=${this.t("apps.filter")}
            aria-label=${this.t("apps.filter")}
            .value=${this._filter}
            @input=${n=>{this._filter=n.target.value}}
          />
        </label>
      </div>
      ${r?i`<p class="hint">${l(de)}<span>${this.t("apps.control_hint")}</span></p>`:p}
      <section class="card list">
        ${a.length?a.map(n=>this.app(n)):i`<div class="empty">${this.t(s.length?"apps.no_match":"apps.none")}</div>`}
      </section>
    </div>`}app(s){let e=s.entities,t=b(this.hass,e.app),r=b(this.hass,e.app_update),a=y(t)?t.state==="on":s.enabled,n=Ot.has(s.status??"")||r?.attributes.in_progress===!0,o=s.progress??r?.attributes.update_percentage;return i`<div class="app">
      <span class="avatar" style="--hue: ${jt(s.name)}" aria-hidden="true">${Kt(s.name)}</span>
      <div class="main">
        <div class="name">${s.name}</div>
        <div class="muted small ${s.update_available&&s.latest_version?"versions":""}">
          ${s.update_available&&s.latest_version?i`<span>${s.installed_version} →</span> <b>${s.latest_version}</b>`:s.installed_version?this.t("apps.version",{version:s.installed_version}):s.package}
        </div>
      </div>
      <span class="action">
        ${n?$("busy",this.t("apps.installing",{progress:o==null?"":x(o,this.hass.locale)})):s.update_available&&e.app_update&&this.hass.states[e.app_update]?i`<button class="btn filled small-btn" @click=${()=>this.moreInfo(e.app_update)}>
                ${this.t("apps.update")}
              </button>`:p}
      </span>
      <span class="state ${a?"on":""}">
        ${a==null?"":this.t(a?"apps.enabled":"apps.disabled")}
      </span>
      ${this.toggle(s,a)}
    </div>`}toggle(s,e){let t=s.entities.app;if(!t)return i`<span></span>`;let r=this.hass.states[t];if(!r){let n=this.t("apps.control_off",{app:s.name});return i`<button class="switch ghost ${e?"on":""}" title=${n} aria-label=${n} @click=${()=>this.moreInfo(t)}>
        <span class="knob"></span>
      </button>`}let a=e===!0;return i`<button
      class="switch ${a?"on":""}"
      role="switch"
      aria-checked=${a?"true":"false"}
      aria-label=${this.t("apps.toggle",{app:s.name})}
      ?disabled=${r.state==="unavailable"}
      @click=${()=>this.call("switch",a?"turn_off":"turn_on",t)}
    >
      <span class="knob"></span>
    </button>`}static{this.styles=[f.styles,g`
      .top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        flex-wrap: wrap;
      }
      .count {
        font-size: 18px;
      }
      .search {
        display: flex;
        align-items: center;
        gap: 8px;
        height: 40px;
        padding: 0 12px;
        border-radius: 20px;
        border: var(--nas-border);
        background: var(--nas-surface);
        color: var(--secondary-text-color);
        min-width: min(280px, 100%);
        box-sizing: border-box;
        --icon-size: 20px;
      }
      .search input {
        border: none;
        outline: none;
        background: none;
        color: var(--primary-text-color);
        font: inherit;
        font-size: 14px;
        flex: 1;
        min-width: 0;
      }
      .hint {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        margin: 0;
        color: var(--secondary-text-color);
        font-size: 13px;
        line-height: 18px;
        --icon-size: 18px;
      }
      .hint asustor-icon {
        flex: none;
        color: var(--nas-info);
      }
      .list {
        padding: 4px 16px;
      }
      /* Avatar, name, update, state and switch, in columns. The state takes
         the room its word needs, which some languages need more of. */
      .app {
        display: grid;
        grid-template-columns: 40px minmax(0, 1fr) auto minmax(64px, max-content) 40px;
        align-items: center;
        gap: 14px;
        padding: 12px 0;
      }
      :host([narrow]) .app {
        grid-template-columns: 36px minmax(0, 1fr) auto 40px;
        gap: 12px;
      }
      .app + .app {
        border-top: 1px solid var(--nas-border-color);
      }
      .avatar {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 40px;
        height: 40px;
        border-radius: 10px;
        background: color-mix(in srgb, hsl(var(--hue) 45% 50%) 16%, transparent);
        color: color-mix(in srgb, hsl(var(--hue) 50% 45%) 75%, var(--primary-text-color));
        font-size: 15px;
        font-weight: 600;
        letter-spacing: 0.02em;
      }
      :host([narrow]) .avatar {
        width: 36px;
        height: 36px;
        font-size: 14px;
      }
      .main {
        min-width: 0;
      }
      .name {
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .small {
        font-size: 13px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      /* An update's two versions: the new one moves under the old one when
         the row has no room for both, rather than being cut short. */
      .versions {
        white-space: normal;
      }
      .versions > * {
        white-space: nowrap;
      }
      .small-btn {
        height: 32px;
        padding: 0 14px;
        font-size: 13px;
      }
      .state {
        font-size: 13px;
        color: var(--secondary-text-color);
        text-align: end;
        white-space: nowrap;
      }
      .state.on {
        color: var(--nas-ok);
      }
      :host([narrow]) .state {
        display: none;
      }
      /* Home Assistant's switch: a thin track under a round knob. */
      .switch {
        position: relative;
        width: 36px;
        height: 20px;
        border: none;
        padding: 0;
        background: none;
        cursor: pointer;
        justify-self: end;
      }
      .switch::before {
        content: "";
        position: absolute;
        inset: 3px 2px;
        border-radius: 7px;
        background: var(--switch-unchecked-track-color, #000);
        opacity: 0.38;
        transition: background 0.2s ease, opacity 0.2s ease;
      }
      .switch .knob {
        position: absolute;
        top: 0;
        left: 0;
        width: 20px;
        height: 20px;
        border-radius: 50%;
        background: var(--switch-unchecked-button-color, #fafafa);
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
        transition: transform 0.2s ease, background 0.2s ease;
      }
      .switch.on::before {
        background: var(--switch-checked-track-color, var(--primary-color));
        opacity: 0.54;
      }
      .switch.on .knob {
        transform: translateX(16px);
        background: var(--switch-checked-button-color, var(--primary-color));
      }
      .switch[disabled] {
        opacity: 0.5;
        cursor: default;
      }
      /* No switch entity: the switch's outline only. */
      .switch.ghost::before {
        background: none;
        border: 1px dashed var(--secondary-text-color);
        opacity: 0.6;
      }
      .switch.ghost .knob {
        background: var(--nas-surface);
        border: 1px dashed var(--secondary-text-color);
        box-shadow: none;
        box-sizing: border-box;
        opacity: 0.8;
      }
    `]}};function Kt(h){return h.split(/[\s_-]+/).filter(e=>/^[\p{L}\p{N}]/u.test(e)).slice(0,2).map(e=>e[0].toUpperCase()).join("")}function jt(h){let s=0;for(let e of h)s=(s*31+e.charCodeAt(0))%360;return s}customElements.get("asustor-page-apps")||customElements.define("asustor-page-apps",Ue);var Oe=class extends f{render(){let s=ee(this.nas.backups),e=ee(this.nas.sync_connections);return i`<div class="page">
      <section class="card">
        <div class="card-header">
          <span class="icon-tile">${l(oe)}</span>
          <h3>${this.t("backup.jobs")}</h3>
        </div>
        ${s.length?s.map(t=>this.job(t)):i`<div class="empty">${this.t("backup.none")}</div>`}
      </section>
      <section class="card">
        <div class="card-header">
          <span class="icon-tile">${l(Je)}</span>
          <h3>${this.t("backup.sync")}</h3>
        </div>
        ${e.length?e.map(t=>this.sync(t)):i`<div class="empty">${this.t("backup.sync_none")}</div>`}
      </section>
    </div>`}when(s,e){let t=b(this.hass,s),r=y(t)?t.state:e;return r?wt(r,this.hass.locale):void 0}job(s){let e=s.entities,t=bt(s),r=`backup.kind.${s.kind}`,a=this.when(e.backup_last_run,s.last_run),n=this.when(e.backup_next_run,s.next_run);return i`<button class="row item" @click=${()=>this.moreInfo(e.backup_status)}>
      <span class="avatar">${l(Qe)}</span>
      <span class="main">
        <span class="name">${s.name}</span>
        <span class="muted small">
          ${[Le(r)?this.t(r):s.kind,this.t("format.label_value",{label:this.t("backup.last_run"),value:a??this.t("backup.never")}),n?this.t("format.label_value",{label:this.t("backup.next_run"),value:n}):void 0].filter(Boolean).join(" · ")}
        </span>
      </span>
      ${$(t,v(this.hass,e.backup_status,s.status??S(this.hass,t)))}
    </button>`}sync(s){let e=s.entities,t=gt(s),r=`backup.service.${s.service}`,a=s.unsynced_files,n=this.when(e.datasync_next_sync,s.next_sync);return i`<button class="row item" @click=${()=>this.moreInfo(e.datasync_status)}>
      <span class="avatar">${l(Ye)}</span>
      <span class="main">
        <span class="name">${s.name}</span>
        <span class="muted small">
          ${[s.service?Le(r)?this.t(r):s.service:void 0,a?this.t("backup.unsynced",{count:a}):void 0,n?this.t("backup.next_sync",{time:n}):void 0].filter(Boolean).join(" · ")}
        </span>
      </span>
      ${$(t,v(this.hass,e.datasync_status,s.status??S(this.hass,t)))}
    </button>`}static{this.styles=[f.styles,g`
      /* A long status moves under the job rather than squeezing its text. */
      .item {
        padding: 12px 8px;
        flex-wrap: wrap;
      }
      .item .badge {
        margin-inline-start: auto;
      }
      .avatar {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 40px;
        height: 40px;
        border-radius: 10px;
        background: var(--nas-subtle);
        color: var(--secondary-text-color);
        flex: none;
        --icon-size: 22px;
      }
      .main {
        display: flex;
        flex-direction: column;
        flex: 1 1 180px;
        min-width: 0;
        gap: 2px;
      }
      .name {
        font-weight: 500;
        font-size: 14px;
      }
      .small {
        font-size: 13px;
      }
    `]}};customElements.get("asustor-page-backup")||customElements.define("asustor-page-backup",Oe);var qt=["overview","storage","network","system","apps","backup"],Dt=["about","hardware","power"],Ke=class extends B{constructor(){super();this.historyVersion=0;this.history=new vt(()=>{this.historyVersion+=1,this.requestUpdate()});this.watched=[];this.language=new Tt(this);this.narrow=!1}static{this.properties={hass:{attribute:!1},narrow:{type:Boolean,reflect:!0},route:{attribute:!1},panel:{attribute:!1},_list:{state:!0}}}connectedCallback(){super.connectedCallback(),this.hass&&this.subscribe()}disconnectedCallback(){super.disconnectedCallback();let e=this.unsubscribe;this.unsubscribe=void 0,e?.then(t=>t()).catch(()=>{})}subscribe(){this.unsubscribe||!this.hass||(this.unsubscribe=this.hass.connection.subscribeMessage(e=>{this._list=e.nas.filter(t=>t.panel!==!1)},{type:"asustor/subscribe"}),this.unsubscribe.catch(()=>{this.unsubscribe=void 0,this._list=[]}))}get urlPath(){return this.panel?.url_path??"asustor"}get location(){let e=(this.route?.path??"").split("/").filter(Boolean);return[e[0],e[1]??"overview",e[2]?decodeURIComponent(e[2]):void 0]}get nas(){let[e]=this.location;return this._list?.find(t=>t.entry_id===e)}shouldUpdate(e){if(e.size===1&&e.has("hass")){let t=e.get("hass");return fe(t,this.hass,this.watched)}return!0}willUpdate(e){if(e.has("hass")&&(this.subscribe(),this.history.update(this.hass)),e.has("_list")||e.has("route")){let t=this.nas;this.watched=t?xe(t):[];let[r]=this.location,a=this._list?.[0];a&&(!r||!t)&&T(`/${this.urlPath}/${a.entry_id}/overview`,!0)}}nav(e){let t=a=>w(this.hass,a),r=e.apps.filter(a=>a.update_available).length;return[{page:"overview",label:t("nav.overview"),icon:ht},{page:"storage",label:t("nav.storage"),icon:U,children:[{page:"storage",label:t("nav.volumes")},...K(e.disks).map(a=>({page:`storage/${encodeURIComponent(a.key)}`,label:a.bay,level:z(a)}))]},{page:"network",label:t("nav.network"),icon:he},{page:"system",label:t("nav.system"),icon:ot,children:Dt.map(a=>({page:`system/${a}`,label:t(`nav.${a}`)}))},{page:"apps",label:t("nav.apps"),icon:Ge,count:r||void 0},{page:"backup",label:t("nav.backup"),short:t("nav.backup_short"),icon:oe}]}onClick(e){if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;let t=e.composedPath().find(a=>a instanceof HTMLAnchorElement);if(!t||t.target||!t.href)return;let r=new URL(t.href);r.origin!==location.origin||!r.pathname.startsWith(`/${this.urlPath}/`)||(e.preventDefault(),T(r.pathname))}render(){if(!this.language.ready())return p;let e=this._list,t=this.nas,r=w(this.hass,"panel.title");return i`
      <header class="toolbar">
        ${this.narrow?i`<button
              class="icon-btn"
              aria-label=${w(this.hass,"panel.menu")}
              @click=${()=>mt(this)}
            >
              ${l(at)}
            </button>`:p}
        <div class="title">${r}</div>
        ${e&&e.length>1?this.picker(e,t):p}
        <div class="spacer"></div>
        ${t?this.status(t):p}
        ${t&&this.hass.user?.is_admin!==!1?i`<a
              class="toolbar-btn"
              href=${t.configuration_url}
              target="_blank"
              rel="noreferrer"
              title=${w(this.hass,"panel.open_adm")}
            >
              ${l(Q)}
              ${this.narrow?p:i`<span>${w(this.hass,"panel.open_adm")}</span>`}
            </a>`:p}
      </header>
      ${this.body(e,t)}
    `}picker(e,t){let[,r]=this.location;return i`<select
      class="picker"
      aria-label=${w(this.hass,"panel.nas")}
      @change=${a=>{let n=a.target.value;T(`/${this.urlPath}/${n}/${r}`)}}
    >
      ${e.map(a=>i`<option value=${a.entry_id} ?selected=${a===t}>
          ${C(this.hass,a)}
        </option>`)}
    </select>`}status(e){let t=be(e),r=e.online?S(this.hass,t):w(this.hass,"level.offline");return i`<span class="status" data-level=${e.online?t:"error"} title=${r}>
      <span class="dot"></span><span class=${this.narrow?"hidden-text":""}>${r}</span>
    </span>`}body(e,t){if(!e)return i`<div class="message">${w(this.hass,"panel.loading")}</div>`;if(!e.length)return i`<div class="message">
        ${l(me)}
        <p>${w(this.hass,"panel.none")}</p>
        <p class="muted">${w(this.hass,"panel.none_hint")}</p>
      </div>`;if(!t)return i``;let[,r,a]=this.location,n=`/${this.urlPath}/${t.entry_id}`,o=this.nav(t);return i`
      <div class="body" @click=${this.onClick}>
        ${this.narrow?this.tabs(o,n,r,a):this.sidebar(o,t,n,r,a)}
        <main class="content">
          <div class="content-inner">${this.page(t,n,r,a)}</div>
        </main>
      </div>
    `}current(e,t){return e==="system"?`system/${t??"about"}`:t?`${e}/${encodeURIComponent(t)}`:e}sidebar(e,t,r,a,n){let o=this.current(a,n);return i`<nav class="nav" aria-label=${C(this.hass,t)}>
      <div class="nav-head">
        <div class="nav-name ellipsis">${C(this.hass,t)}</div>
        <div class="nav-model muted ellipsis">
          ${[t.system.model,t.system.adm_version&&`ADM ${t.system.adm_version}`].filter(Boolean).join(" · ")}
        </div>
      </div>
      <ul>
        ${e.map(c=>{let u=c.page===a;return i`<li>
            <a
              class="nav-item ${u?"active":""}"
              href="${r}/${c.page==="system"?"system/about":c.page}"
              aria-current=${u&&!c.children?"page":"false"}
            >
              ${l(c.icon??"")}
              <span class="label">${c.label}</span>
              ${c.count?i`<span class="count">${c.count}</span>`:p}
            </a>
            ${u&&c.children?i`<ul class="children">
                  ${c.children.map(m=>i`<li>
                      <a
                        class="nav-child ${m.page===o?"active":""}"
                        href="${r}/${m.page}"
                        aria-current=${m.page===o?"page":"false"}
                      >
                        ${m.level?i`<span class="led" data-level=${m.level}></span>`:p}
                        <span class="label ellipsis">${m.label}</span>
                      </a>
                    </li>`)}
                </ul>`:p}
          </li>`})}
      </ul>
    </nav>`}tabs(e,t,r,a){let n=e.find(c=>c.page===r),o=this.current(r,a);return i`<nav class="tabs-wrap">
      <div class="tabs" role="tablist">
        ${e.map(c=>i`<a
            class="tab ${c.page===r?"active":""}"
            role="tab"
            aria-selected=${c.page===r?"true":"false"}
            href="${t}/${c.page==="system"?"system/about":c.page}"
            title=${c.label}
          >
            <span class="tab-icon">
              ${l(c.icon??"")}
              ${c.count?i`<span class="count">${c.count}</span>`:p}
            </span>
            <span class="tab-label">${c.short??c.label}</span>
          </a>`)}
      </div>
      ${n?.children?i`<div class="subtabs">
            ${n.children.map(c=>i`<a
                class="subtab ${c.page===o?"active":""}"
                href="${t}/${c.page}"
              >
                ${c.level?i`<span class="led" data-level=${c.level}></span>`:p}
                ${c.label}
              </a>`)}
          </div>`:p}
    </nav>`}page(e,t,r,a){let n=qt.includes(r)?r:"overview",o=a;r==="storage"&&a&&(n="drive"),r==="system"&&(o=Dt.includes(a)?a:"about");let c=Et(`asustor-page-${n}`);return Nt`<${c}
      .hass=${this.hass}
      .nas=${e}
      .history=${this.history}
      .version=${this.historyVersion}
      .narrow=${this.narrow}
      .base=${t}
      .sub=${o}
    ></${c}>`}static{this.styles=[j,q,g`
      :host {
        display: flex;
        flex-direction: column;
        height: 100%;
        background: var(--primary-background-color);
        overflow: hidden;
      }
      .toolbar {
        display: flex;
        align-items: center;
        gap: 8px;
        height: var(--header-height, 56px);
        padding: 0 12px 0 16px;
        box-sizing: border-box;
        flex: none;
        background: var(--app-header-background-color, var(--primary-color));
        color: var(--app-header-text-color, #fff);
        border-bottom: var(--app-header-border-bottom, none);
      }
      :host([narrow]) .toolbar {
        padding-inline-start: 4px;
      }
      .title {
        font-size: 20px;
        font-weight: 400;
        white-space: nowrap;
      }
      .spacer {
        flex: 1;
      }
      .picker {
        margin-inline-start: 12px;
        height: 32px;
        padding: 0 8px;
        border-radius: 8px;
        border: 1px solid color-mix(in srgb, currentColor 35%, transparent);
        background: transparent;
        color: inherit;
        font: inherit;
        font-size: 14px;
        max-width: 40vw;
      }
      .picker option {
        color: var(--primary-text-color);
        background: var(--card-background-color, #fff);
      }
      .status {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        font-size: 14px;
        padding: 0 8px;
        white-space: nowrap;
      }
      .hidden-text {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
      .status .dot {
        width: 10px;
        height: 10px;
        border-radius: 50%;
        background: var(--level-color);
        box-shadow: 0 0 0 2px color-mix(in srgb, currentColor 25%, transparent);
      }
      .toolbar-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 36px;
        padding: 0 12px;
        border-radius: 18px;
        color: inherit;
        text-decoration: none;
        font-size: 14px;
        font-weight: 500;
        --icon-size: 18px;
      }
      .toolbar-btn:hover {
        background: color-mix(in srgb, currentColor 12%, transparent);
      }
      .body {
        flex: 1;
        display: flex;
        min-height: 0;
      }
      :host([narrow]) .body {
        flex-direction: column;
      }
      .nav {
        width: 248px;
        flex: none;
        overflow-y: auto;
        padding: 12px 8px 24px;
        box-sizing: border-box;
        border-inline-end: 1px solid var(--divider-color);
        background: var(--sidebar-background-color, var(--card-background-color));
      }
      .nav-head {
        padding: 8px 12px 16px;
      }
      .nav-name {
        font-size: 16px;
        font-weight: 500;
      }
      .nav-model {
        font-size: 13px;
        margin-top: 2px;
      }
      ul {
        list-style: none;
        margin: 0;
        padding: 0;
      }
      .nav-item {
        display: flex;
        align-items: center;
        gap: 16px;
        height: 44px;
        padding: 0 12px;
        border-radius: 22px;
        color: var(--sidebar-text-color, var(--primary-text-color));
        text-decoration: none;
        font-size: 14px;
        font-weight: 500;
        --icon-size: 22px;
      }
      .nav-item asustor-icon {
        color: var(--sidebar-icon-color, var(--secondary-text-color));
      }
      .nav-item:hover {
        background: var(--nas-subtle);
      }
      .nav-item.active {
        color: var(--sidebar-selected-text-color, var(--primary-color));
        background: color-mix(in srgb, var(--sidebar-selected-icon-color, var(--primary-color)) 12%, transparent);
      }
      .nav-item.active asustor-icon {
        color: var(--sidebar-selected-icon-color, var(--primary-color));
      }
      .nav-item .label {
        flex: 1;
      }
      .count {
        min-width: 20px;
        height: 20px;
        padding: 0 6px;
        box-sizing: border-box;
        border-radius: 10px;
        font-size: 12px;
        line-height: 20px;
        text-align: center;
        background: var(--accent-color, var(--primary-color));
        color: var(--text-accent-color, var(--text-primary-color, #fff));
      }
      .children {
        margin: 4px 0 8px;
      }
      .nav-child {
        display: flex;
        align-items: center;
        gap: 10px;
        height: 36px;
        padding: 0 12px 0 50px;
        border-radius: 18px;
        color: var(--secondary-text-color);
        text-decoration: none;
        font-size: 14px;
        position: relative;
      }
      .nav-child:hover {
        background: var(--nas-subtle);
        color: var(--primary-text-color);
      }
      .nav-child.active {
        color: var(--primary-color);
        font-weight: 500;
        background: color-mix(in srgb, var(--primary-color) 8%, transparent);
      }
      .led {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        flex: none;
        background: var(--level-color);
      }
      .content {
        flex: 1;
        min-width: 0;
        overflow-y: auto;
      }
      .content-inner {
        max-width: 1440px;
        margin: 0 auto;
        padding: 24px;
        box-sizing: border-box;
      }
      :host([narrow]) .content-inner {
        padding: 12px 12px 24px;
      }
      .tabs-wrap {
        flex: none;
        background: var(--card-background-color);
        border-bottom: 1px solid var(--divider-color);
      }
      /* Every page has a tab, and spare room is shared out equally. When the
         names do not all fit, the grid grows every tab equally until its
         name fits, so a short name stays whole and only the longest are
         cut short. */
      .tabs {
        display: grid;
        grid-auto-flow: column;
        grid-auto-columns: minmax(0, auto);
      }
      .tab {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        min-width: 0;
        padding: 8px 2px 6px;
        color: var(--secondary-text-color);
        text-decoration: none;
        font-size: 12px;
        border-bottom: 2px solid transparent;
        --icon-size: 20px;
      }
      .tab-icon {
        position: relative;
        display: inline-flex;
      }
      .tab-icon .count {
        position: absolute;
        top: -6px;
        inset-inline-start: 14px;
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        border-radius: 8px;
        font-size: 10px;
        line-height: 16px;
      }
      .tab-label {
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .tab.active {
        color: var(--primary-color);
        border-bottom-color: var(--primary-color);
      }
      .subtabs {
        display: flex;
        gap: 8px;
        overflow-x: auto;
        padding: 8px 12px;
        border-top: 1px solid var(--divider-color);
        scrollbar-width: none;
      }
      .subtab {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 32px;
        padding: 0 12px;
        border-radius: 16px;
        border: 1px solid var(--divider-color);
        color: var(--primary-text-color);
        text-decoration: none;
        font-size: 13px;
        white-space: nowrap;
      }
      .subtab.active {
        border-color: var(--primary-color);
        color: var(--primary-color);
        background: color-mix(in srgb, var(--primary-color) 10%, transparent);
      }
      .message {
        margin: auto;
        padding: 48px 24px;
        text-align: center;
        color: var(--primary-text-color);
        --icon-size: 48px;
      }
      .message asustor-icon {
        color: var(--secondary-text-color);
      }
    `]}};customElements.get("asustor-panel")||customElements.define("asustor-panel",Ke);
/*! Bundled license information:

lit-html/static.js:
  (**
   * @license
   * Copyright 2020 Google LLC
   * SPDX-License-Identifier: BSD-3-Clause
   *)
*/
