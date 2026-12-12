import{$a as J,Aa as D,Ca as V,Da as j,Ea as v,F as E,Fa as d,Ha as u,Ja as F,Ka as K,Ma as G,Na as p,Pa as W,Qa as q,T as L,U as S,V as g,Xa as b,Y as I,Z as z,a as $,ab as Q,b as r,bb as X,cb as Y,db as Z,e as n,ea as A,eb as ee,f as c,fa as H,fb as h,g as C,n as k,na as R,oa as T,pa as N,qa as M,ra as O,ua as P,wa as U,xa as B}from"./chunks/chunk-PMIOLGFX.js";var ne=[{name:"device_id",selector:{device:{filter:{integration:"asustor",manufacturer:"ASUSTOR"}}}},{name:"name",selector:{text:{}}},{name:"",type:"grid",schema:[{name:"show_drives",selector:{boolean:{}}},{name:"show_resources",selector:{boolean:{}}},{name:"show_volumes",selector:{boolean:{}}},{name:"show_network",selector:{boolean:{}}}]}],se={device_id:"card.device",name:"card.title",show_drives:"card.show_drives",show_resources:"card.show_resources",show_volumes:"card.show_volumes",show_network:"card.show_network"},w=class extends c{constructor(){super();this.language=new u(this);this._ready=!!customElements.get("ha-form")}static{this.properties={hass:{attribute:!1},_config:{state:!0},_ready:{state:!0}}}connectedCallback(){super.connectedCallback(),this._ready||this.loadForm()}async loadForm(){try{await(await(await window.loadCardHelpers?.())?.createCardElement({type:"entities",entities:[]}))?.constructor.getConfigElement?.()}catch{}await customElements.whenDefined("ha-form"),this._ready=!0}setConfig(e){this._config=e}render(){if(!this.hass||!this._config||!this._ready||!this.language.ready())return n;let e={show_drives:!0,show_resources:!0,show_volumes:!0,show_network:!0,...this._config};return r`<ha-form
      .hass=${this.hass}
      .data=${e}
      .schema=${ne}
      .computeLabel=${s=>se[s.name]?d(this.hass,se[s.name]):""}
      @value-changed=${s=>{let t={...s.detail.value};for(let i of Object.keys(t))(t[i]===!0||t[i]===""||t[i]===void 0)&&delete t[i];L(this,"config-changed",{config:{...t,type:this._config.type}})}}
    ></ha-form>`}};customElements.get("asustor-nas-card-editor")||customElements.define("asustor-nas-card-editor",w);var ae="/asustor",_=class extends c{constructor(){super();this.watched=[];this.history=new z(()=>{this._version+=1});this.language=new u(this);this._version=0}static{this.properties={hass:{attribute:!1},_config:{state:!0},_list:{state:!0},_version:{state:!0}}}static getConfigElement(){return document.createElement("asustor-nas-card-editor")}static getStubConfig(e){let s=Object.values(e.devices).find(t=>!t.via_device_id&&t.identifiers.some(([i])=>i==="asustor"));return s?{device_id:s.id}:{}}setConfig(e){if(!e||typeof e!="object")throw new Error("Invalid configuration");this._config=e}getCardSize(){return 7}getGridOptions(){return{columns:12,min_columns:6,rows:"auto"}}connectedCallback(){super.connectedCallback(),this.hass&&this.subscribe()}disconnectedCallback(){super.disconnectedCallback();let e=this.unsubscribe;this.unsubscribe=void 0,e?.then(s=>s()).catch(()=>{})}subscribe(){this.unsubscribe||!this.hass||!this.isConnected||(this.unsubscribe=this.hass.connection.subscribeMessage(e=>{this._list=e.nas},{type:"asustor/subscribe"}),this.unsubscribe.catch(()=>{this._list=[]}))}get nas(){return this._list?N(this._list,this.hass,this._config?.device_id):void 0}shouldUpdate(e){return e.size===1&&e.has("hass")?I(e.get("hass"),this.hass,this.watched):!0}willUpdate(e){if(e.has("hass")&&(this.subscribe(),this.history.update(this.hass)),e.has("_list")||e.has("_config")){let s=this.nas;this.watched=s?T(s):[]}}t(e,s){return d(this.hass,e,s)}show(e){return this._config?.[e]!==!1}panelOpens(e){return this.hass.user?.is_admin===!0&&e.panel!==!1}open(e,s){let t=this.nas;t&&this.panelOpens(t)?S(`${ae}/${t.entry_id}/${e}`):s&&g(this,s)}render(){if(!this._config||!this.hass||!this.language.ready())return n;let e=this.nas;if(!e)return r`<ha-card>
        <div class="message">${this.t(this._list?"card.no_nas":"card.loading")}</div>
      </ha-card>`;this.history.request(this.hass,[e.entities.cpu_usage,e.entities.memory_usage,b(e).entityId],36e5);let s=H(e),t=M(e.system.boot_time),i=this.panelOpens(e);return r`<ha-card>
      <div class="content">
        <div
          class="header ${i?"clickable":""}"
          role=${i?"link":n}
          tabindex=${i?"0":n}
          title=${i?this.t("card.open_panel"):n}
          @click=${()=>this.open("overview")}
          @keydown=${o=>{o.key==="Enter"&&this.open("overview")}}
        >
          <span class="icon-tile">${p(E)}</span>
          <div class="titles">
            <div class="name">${this._config.name||ee(this.hass,e)}</div>
            <div class="muted sub">
              ${[e.system.model,e.system.adm_version&&`ADM ${e.system.adm_version}`,t===void 0?void 0:this.t("nas.uptime",{time:B(t,this.hass.locale).replaceAll(" "," ")})].filter(Boolean).map((o,a,l)=>r`${a?" ":n}<span>${o}${a<l.length-1?" ·":n}</span>`)}
            </div>
          </div>
          ${W(this.hass,e.online?s:"error")}
        </div>
        ${this.show("show_drives")?r`<asustor-chassis
              compact
              .bays=${Q(this.hass,e)}
              .leds=${X(e)}
              .labels=${Y(this.hass)}
              .model=${e.system.model??""}
              .display=${Z(e)}
              @bay-click=${o=>{let a=e.disks.find(l=>l.key===o.detail.key);this.open(`storage/${encodeURIComponent(o.detail.key)}`,a?.entities.disk_status)}}
            ></asustor-chassis>`:n}
        ${this.show("show_resources")?this.resources(e):n}
        ${this.show("show_volumes")?this.volumes(e):n}
        ${this.show("show_network")?this.network(e):n}
        ${this.issues(e)}
      </div>
    </ha-card>`}resources(e){let s=e.entities,t=b(e),i=a=>{let l=h(this.hass,a.entityId,a.raw,a.unit);return r`<button class="metric" @click=${()=>a.entityId&&g(this,a.entityId)}>
        <span class="muted label">${a.label}</span>
        <span><span class="value num">${l.value}</span><span class="unit">${l.unit}</span></span>
        ${a.entityId?r`<asustor-chart
              .series=${[{points:this.history.points(a.entityId,36e5),color:a.color}]}
              .span=${36e5}
              .min=${a.min}
              .max=${a.max}
              .minSpan=${a.minSpan}
              .height=${28}
              .label=${a.label}
              .formatValue=${f=>`${O(f,this.hass.locale,{maximumFractionDigits:1})} ${l.unit}`.trim()}
              .formatTime=${f=>D(f,this.hass)}
            ></asustor-chart>`:n}
      </button>`},o={unit:"%",color:"var(--nas-rx)",min:0,max:100};return r`<div class="metrics">
      ${i({...o,label:this.t("metric.cpu"),entityId:s.cpu_usage,raw:e.resources.cpu_usage})}
      ${i({...o,label:this.t("metric.memory"),entityId:s.memory_usage,raw:e.resources.memory_used_percent})}
      ${t.entityId||t.raw!=null?i({label:this.t("metric.temperature"),entityId:t.entityId,raw:t.raw,unit:"°C",color:t.color,minSpan:10}):n}
    </div>`}volumes(e){return e.volumes.length?r`<div class="volumes">
      ${e.volumes.map(s=>{let t=R(this.hass,s.entities.volume_used_percent)??s.used_percent,i=P(s.free_gb,this.hass.locale);return r`<button
          class="volume"
          @click=${()=>this.open("storage",s.entities.volume_used_percent)}
        >
          <div class="volume-line">
            <span class="volume-name">${s.name}</span>
            <span class="muted num">
              ${[t==null?void 0:U(t,this.hass.locale),i?`${i} ${this.t("storage.free").toLowerCase()}`:void 0].filter(Boolean).join(" · ")}
            </span>
          </div>
          ${q(t,s.name,G(t))}
        </button>`})}
    </div>`:n}network(e){let s=e.interfaces.find(o=>o.link_up)??e.interfaces[0];if(!s)return n;let t=h(this.hass,s.entities.network_download,s.rx_rate,"B/s"),i=h(this.hass,s.entities.network_upload,s.tx_rate,"B/s");return r`<button class="network" @click=${()=>this.open("network",s.entities.network_download)}>
      <span class="muted">${s.name}</span>
      <span class="rate"><span class="rx">↓</span> <span class="num">${t.value}</span> <span class="unit">${t.unit}</span></span>
      <span class="rate"><span class="tx">↑</span> <span class="num">${i.value}</span> <span class="unit">${i.unit}</span></span>
    </button>`}issues(e){let s=A(e).filter(o=>o.level!=="info");if(!s.length)return n;let t=s[0],i=this.panelOpens(e)||!!t.entity;return r`<button
      class="issue"
      data-level=${t.level}
      @click=${()=>this.open(t.page,t.entity)}
    >
      ${p(C)}
      <span class="grow">${J(this.hass,t)}</span>
      ${s.length>1?r`<span class="muted more">${this.t("card.more_issues",{count:s.length-1})}</span>`:n}
      ${i?p(k):n}
    </button>`}static{this.styles=[F,K,$`
      ha-card {
        height: 100%;
        overflow: hidden;
      }
      .content {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding: 16px;
      }
      .message {
        padding: 16px;
        color: var(--secondary-text-color);
      }
      .header {
        display: flex;
        align-items: center;
        gap: 12px;
        border-radius: 10px;
      }
      .header.clickable {
        cursor: pointer;
      }
      .titles {
        flex: 1;
        min-width: 0;
      }
      .name {
        font-size: 16px;
        font-weight: 500;
        line-height: 22px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      /* Model, ADM version and uptime. A part that does not fit moves to the
         next line whole, so a long language does not cut the uptime short;
         only a part too long for a line of its own wraps. */
      .sub {
        font-size: 12px;
      }
      .sub span {
        display: inline-block;
        max-width: 100%;
        overflow-wrap: anywhere;
      }
      button.metric,
      button.volume,
      button.network,
      button.issue {
        border: none;
        background: none;
        color: inherit;
        font: inherit;
        padding: 0;
        text-align: start;
        cursor: pointer;
      }
      .metrics {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
        gap: 12px;
      }
      .metric {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }
      .metric .label {
        font-size: 12px;
      }
      .value {
        font-size: 20px;
        line-height: 26px;
      }
      .unit {
        font-size: 13px;
        color: var(--secondary-text-color);
        margin-inline-start: 2px;
      }
      .volumes {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .volume {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .volume-line {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        font-size: 13px;
      }
      .volume-name {
        font-weight: 500;
      }
      .network {
        display: flex;
        align-items: baseline;
        gap: 16px;
        font-size: 13px;
        flex-wrap: wrap;
      }
      .rate .num {
        font-size: 15px;
      }
      .rx {
        color: var(--nas-rx);
        font-weight: 500;
      }
      .tx {
        color: var(--nas-tx);
        font-weight: 500;
      }
      .issue {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 12px;
        border-radius: 10px;
        font-size: 13px;
        background: color-mix(in srgb, var(--level-color) 12%, transparent);
        --icon-size: 18px;
      }
      .issue > asustor-icon:first-child {
        color: var(--level-color);
      }
      .grow {
        flex: 1;
      }
      .more {
        white-space: nowrap;
      }
    `]}};customElements.get("asustor-nas-card")||customElements.define("asustor-nas-card",_);function x(){return V(document.documentElement.lang)}var te=window.customCards??=[];te.some(m=>m.type==="asustor-nas-card")||(te.push({type:"asustor-nas-card",get name(){return v(x(),"card.name")},get description(){return v(x(),"card.description")},preview:!0,documentationURL:"https://github.com/kedube/ha-asustor-nas#dashboard-card"}),j(x()));
