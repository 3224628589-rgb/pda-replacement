"use strict";

// Snapshot data is copied when the report is submitted. No live inventory joins in the views.
const ticketUI = { mode:"", id:"", filter:"", query:"" };
const reportHints = {
  商品资料异常:["包装条码不符","厂家不符","找不到替换品"],
  批次信息异常:["批号不符","效期不符","同批号有多个批次"],
  货区分类异常:["存储条件不符","处方分类不符"],
  库存数量异常:["实物比系统多","实物比系统少"],
  其他:[]
};
const timeText = () => new Date().toLocaleString("sv-SE",{timeZone:"Asia/Shanghai"});
const goodsViews = ["正面","背面"];
function makeReport(row,type,description,photos=[],sample=0) {
  const p = state.products[row.productId];
  const multi = row.batchIds.length > 1;
  const number = sample || state.tickets.length + 1;
  const no = "GD2612" + String(number).padStart(4,"0");
  const stamp = sample===1 ? "2026-12-12 09:12:18" : sample===2 ? "2026-12-12 09:36:42" : timeText();
  const sku = {origin:7101,same:7102,different:7103}[p.id];
  const slot = Number(row.location.slice(-2));
  const goods = { "商品 ID":sku, "主商品 ID":sku+12000, "商品名称":p.name, "商品规格":p.spec, "商品条码":p.barcode,
    "批准文号":p.approvalNo, "生产厂家":p.manufacturer, "处方分类":p.prescription, "存储分类":p.storage,
    "存储条件":p.storageCondition, "商品长度":"112 mm","商品宽度":"58 mm","商品高度":"18 mm","商品重量":"26 g","包装类型":"盒装" };
  const pharmacy = { "商品编码":p.code, "商品名称":p.name, "商品规格":p.spec, "商品条码":p.barcode,
    "批准文号":p.approvalNo, "生产厂家":p.manufacturer };
  const lines = row.batchIds.map((batch,i)=>{
    const n = ["batch-a","batch-e","batch-b","batch-c","batch-d"].indexOf(batch);
    const seq = n>=0 ? n+1 : 100+Number(row.id.split("-")[1])*10+Number(row.id.split("-")[2]);
    const av = multi ? [6,4][i] : row.available;
    const occ = multi ? 1 : row.occupied;
    return {"库存明细 ID":41000+seq,"内部批次 ID":82000+seq,"掌店易批次 ID":92000+seq,
      "批号":row.batchNo,"生产日期":row.productionDate,"有效期至":row.expiryDate,
      "库存数量":av+occ,"可销数量":av,"占用数量":occ,
      "供应商编码":"SUP-006","供应商名称":"示例医药配送有限公司",
      "采购单号":"CG2612"+(2000+seq),"入库单号":"RK2612"+(3000+seq),
      "采购单价":"¥8.60","采购数量":n>=0?[20,20,20,12,8][n]:av+occ};
  });
  const loc = {"门店 ID":1001,"门店名称":"示例门店 · 江南店","库区":"合格区","货位 ID":6300+slot,"货位":row.location,
    "存储分类":"外用","存储条件":"常温","处方分类":row.allowedPrescription,
    "批号":row.batchNo,"库存数量":row.available+row.occupied,"可销数量":row.available,"占用数量":row.occupied,"明细条数":lines.length};
  const single = key=>lines.every(l=>l[key]===lines[0][key]) ? lines[0][key] : "";
  const basic = {"工单编号":no,"提报场景":"查货位","提报入口":"货位明细异常","异常类型":type,
    "提报人":"店员小林","责任人":"小陈、店长小周","提报日期":stamp,"业务机构":loc.门店名称,
    "业务单据号":single("采购单号"),"业务商品码":p.code,"业务通信 ID":single("库存明细 ID")};
  return {id:no,rowId:row.id,type,description,photos:[...photos],basic,loc,goods,pharmacy,lines,
    images:[...goodsViews],status:"待接单",accepted:"",note:""};
}
function seedTickets(){
  state.tickets.push(
    makeReport(rows[3],"批次信息异常","实物效期是 2027-03-31，系统显示 2027-02-20。同一批号有两次入库，无法直接修正，请帮忙核对。",["效期"],2),
    makeReport(rows[0],"商品资料异常","包装条码与系统不符，替换品里没有相符的商品，请核对条码。",["条码"],1)
  );
}
const reportLink = (mode,id="") => "#"+mode+(id?"/"+id:"");
function navigateReport(){
  const [,mode,id] = location.hash.match(/^#(pc|pda)(?:\/(GD\d+))?$/) || [];
  if(!ticketUI.mode && !mode) return;
  if(mode!==ticketUI.mode) Object.assign(ticketUI,{query:"",filter:""});
  Object.assign(ticketUI,{mode:mode||"",id:id||""});
  state.modal=null;
  state.packageModal=false;
  render();
  window.scrollTo(0,0);
}
const fieldCell = (key,value) => `<div><dt>${esc(key)}</dt><dd>${value===""||value==null?"—":esc(value)}</dd></div>`;
const fields = (obj) => `<dl class="t-fields">${Object.entries(obj).map(([k,v])=>fieldCell(k,v)).join("")}</dl>`;
const reportStatus = t=>`<span class="t-badge ${t.accepted?"active":""}">${t.status}</span>`;
function photoArt(t,key) {
  if(key.startsWith("blob:"))return `<img src="${esc(key)}" alt="店员实拍">`;
  const side = key==="背面" || key==="条码";
  return `<span class="t-stage ${side?"rear":""}"><span class="t-box">
    <small>示例药业　·　包装示意</small>
    <b>${side?"商品条码":esc(t.goods.商品名称)}</b>
    <span>${side?'<i></i>':esc(t.goods.商品规格)}</span>
    <span>${side?(key==="条码"?"演示条码 899":esc(t.goods.商品条码)):"批号　"+esc(t.loc.批号)}</span>
    <span>有效期至　${key==="效期"?"2027-03-31":esc(t.lines[0].有效期至)}</span>
  </span></span>`;
}
function gallery(t,kind){
  return `<div class="t-photos">${t[kind].map((item,i)=>`<button type="button" data-action="view-image" data-kind="${kind}" data-index="${i}" aria-label="查看${kind==="images"?item:"提报照片 "+(i+1)}">${photoArt(t,item)}</button>`).join("")||'<span class="t-muted">暂无图片</span>'}</div>`;
}
function snapshot(t){
  const {loc,goods,pharmacy,lines}=t;
  return `<section><h3>货位库存 <small>提报时</small></h3>
    <div class="t-sku"><b>${esc(goods.商品名称)}</b> ${esc(goods.商品规格)}　·　${esc(pharmacy.商品编码)}</div>
    <div class="t-stock"><b>${esc(loc.货位)}</b><span>可销 <b>${loc.可销数量}</b></span><span>占用 <b>${loc.占用数量}</b></span></div>
    ${fields(Object.fromEntries(Object.entries(loc).filter(([k])=>!["货位","可销数量","占用数量"].includes(k))))}
  </section>
  <section><h3>批次入库溯源 <small>${lines.length} 条明细</small></h3>
   ${lines.length>1?'<p class="t-hint">同一批号有多条库存明细，展开入库单可查对应的采购单。</p>':""}
   ${lines.map((l,i)=>`<details class="t-line" ${lines.length===1?"open":""}><summary><b>${l.入库单号}</b><span>可销 ${l.可销数量}　占用 ${l.占用数量}</span></summary>${fields(l)}</details>`).join("")}
  </section>
  <section><h3>仓店商品资料</h3>${fields(goods)}</section>
  <section><h3>掌店易商品资料</h3>${fields(pharmacy)}</section>
  <section><h3>仓店实物图片</h3>${gallery(t,"images")}</section>`;
}
function reportDetail(t,pc){
  const basic={...t.basic,"工单状态":t.status};
  const info=`<section><h3>基本信息 ${reportStatus(t)}</h3>${fields(basic)}</section>`;
  const report=`<section class="t-submission"><h3>${pc?"提报内容":esc(t.type)} ${pc?"":reportStatus(t)}</h3>
    ${pc?"":`<span class="t-muted">${t.id}　·　${esc(t.basic.提报人)}</span>`}
    <p>${esc(t.description)}</p>${t.photos.length?gallery(t,"photos"):""}</section>`;
  const history=`<section><h3>处理记录</h3>
    ${t.note?`<div class="t-event"><b>小陈　回复</b><time>${t.replied}</time><p>${esc(t.note)}</p></div>`:""}
    ${t.accepted?`<div class="t-event"><b>小陈　接单</b><time>${t.accepted}</time></div>`:""}
    <div class="t-event"><b>${esc(t.basic.提报人)}　提报工单</b><time>${t.basic.提报日期}</time></div></section>`;
  const ops=`<section><h3>工单操作</h3>${t.accepted?(t.note?"已回复店员":`<form id="t-reply"><textarea class="control" aria-label="回复内容" required placeholder="输入给店员的回复"></textarea><button class="t-primary">回复店员</button></form>`):'<button class="t-primary" data-action="accept-ticket">接单</button>'}</section>`;
  return pc?`<div class="t-layout"><div>${info}${snapshot(t)}</div><aside>${ops}${report}${history}</aside></div>`:
    `<div class="t-stack">${report}${history}${snapshot(t)}<details class="t-more"><summary>工单基本信息</summary>${fields(basic)}</details></div>`;
}
function ticketList(pc){
  const tabs=pc?["待接单","待处理","待现场完成","已完结"]:["待完成","处理中","已完结"];
  const current=ticketUI.filter||tabs[pc?0:1];
  const which=t=>pc?(t.accepted?"待处理":"待接单"):"处理中";
  const hits=state.tickets.filter(t=>which(t)===current&&[t.id,t.type,t.loc.货位,t.loc.批号,t.pharmacy.商品编码,t.goods.商品条码,t.pharmacy.商品条码,t.goods.商品名称,t.description,...t.lines.map(l=>l.采购单号)].some(v=>v.toLowerCase().includes(ticketUI.query.trim().toLowerCase())));
  const search=`<form class="t-find" id="t-search"><input aria-label="搜索工单" placeholder="工单编号 / 商品条码 / 货位 / 批号" value="${esc(ticketUI.query)}"><button class="t-primary">查询</button><button type="button" data-action="t-clear">重置</button></form>`;
  const tabbar=`<div class="t-tabs">${tabs.map(label=>`<button data-action="t-tab" data-tab="${label}" aria-pressed="${label===current}">${label} <small>${state.tickets.filter(t=>which(t)===label).length}</small></button>`).join("")}</div>`;
  const result=hits.map(t=>{
    const link=reportLink(ticketUI.mode,t.id);
    const summary=`<strong>${esc(t.pharmacy.商品名称)}</strong><br>${esc(t.pharmacy.商品编码)}　·　批号 ${esc(t.loc.批号)}<br>${esc(t.loc.货位)}`;
    return pc?`<tr data-open="${link}"><td><a href="${link}">${t.id}</a><br>${reportStatus(t)}</td><td>查货位 / 货位明细异常<br><b>${t.type}</b></td><td>${t.basic.业务机构}<br>${t.basic.提报人}</td><td>${summary}</td><td>${esc(t.description)}</td><td>${t.basic.提报日期}<br><a href="${link}">查看详情</a></td></tr>`:
      `<a class="t-card" href="${link}"><h3>${t.type}${reportStatus(t)}</h3><small>${t.id} · 查货位</small><p>${esc(t.description)}</p><div>${summary}</div><small>${t.basic.提报人}　${t.basic.提报日期}</small></a>`;
  }).join("");
  return `<div class="t-list">${pc?search+tabbar:tabbar+search}${!hits.length?'<p class="empty">暂无符合条件的工单</p>':pc?`<div class="t-scroll"><table><thead><tr>${["工单编号","工单类型 / 异常类型","业务机构 / 提报人","业务快照信息","异常描述","提报日期 / 操作"].map(s=>"<th>"+s+"</th>").join("")}</tr></thead><tbody>${result}</tbody></table></div>`:result}</div>`;
}
const activeReport=()=>state.tickets.find(t=>t.id===ticketUI.id);
function ticketsScreen(){
  const t=activeReport(), pc=ticketUI.mode==="pc";
  const title=t?"工单详情":"工单协作";
  return `<div class="tickets ${pc?"t-pc":"t-pda"}"><header><a href="${t?reportLink(ticketUI.mode):"#"}">‹ ${t?"工单协作":"查货位"}</a><strong>${title}</strong><a class="t-switch" href="${reportLink(pc?"pda":"pc",t?.id)}">${pc?"PDA 店员":"PC 责任人"}</a></header>
    ${t?reportDetail(t,pc):ticketList(pc)}
    <footer>模拟数据 · 刷新后恢复示例　<a href="#">返回查货位</a></footer>
    <dialog id="photo-preview"><button data-action="hide-image" aria-label="关闭预览">×</button><div></div></dialog></div>`;
}

function ticketHints(){
  return (reportHints[state.ticketType]||[]).map(h=>`<button type="button" data-action="t-hint" data-hint="${h}">${h}</button>`).join("");
}
function photoNames(){
  return state.ticketPhotos.map((item,i)=>`<span><b>${esc(item.name)}</b><button class="t-remove" data-action="photo-delete" data-index="${i}">移除</button></span>`).join("");
}
function clearDraftImages(){
  state.ticketPhotos.forEach(p=>URL.revokeObjectURL(p.url));
  state.ticketPhotos=[];
}
function initReports(){
  seedTickets();
  Object.assign(actions,{
    "t-hint":b=>{
      const input=app.querySelector("#ticket-description");
      input.value=[input.value.trim(),b.dataset.hint].filter(Boolean).join("，");
      state.ticketDescription=input.value;
      input.focus();
    },
    "photo-delete":b=>{
      const [photo]=state.ticketPhotos.splice(Number(b.dataset.index),1);
      if(photo)URL.revokeObjectURL(photo.url);
      state.error="";
      render("#photo");
    },
    "t-tab":b=>{ticketUI.filter=b.dataset.tab;render();},
    "t-clear":()=>{ticketUI.query="";render("#t-search input");},
    "view-image":b=>{
      const t=activeReport();
      const modal=app.querySelector("dialog");
      modal.querySelector("div").innerHTML=photoArt(t,t[b.dataset.kind][b.dataset.index]);
      modal.showModal();
    },
    "hide-image":()=>app.querySelector("dialog").close(),
    "accept-ticket":()=>{
      const t=activeReport();
      if(ticketUI.mode!=="pc"||!t||t.accepted)return;
      t.status="处理中"; t.accepted=timeText();
      ticketUI.filter="待处理"; render("#t-reply textarea");
    }
  });
  app.addEventListener("click",e=>{
    const tr=e.target.closest("tr[data-open]");
    if(tr&&!e.target.closest("a"))location.hash=tr.dataset.open;
  });
  app.addEventListener("submit",e=>{
    if(e.target.id==="t-search"){
      e.preventDefault();
      ticketUI.query=e.target.querySelector("input").value;
      render("#t-search input");
    }
    if(e.target.id==="t-reply"){
      e.preventDefault();
      const t=activeReport(), field=e.target.querySelector("textarea");
      if(!t?.accepted||t.note||ticketUI.mode!=="pc")return;
      if(!field.value.trim()){field.value="";field.reportValidity();return;}
      t.replied=timeText(); t.note=field.value.trim(); render();
    }
  });
  window.addEventListener("hashchange",navigateReport);
  if (location.hash.startsWith("#pc") || location.hash.startsWith("#pda")) navigateReport();
  else render();
}
