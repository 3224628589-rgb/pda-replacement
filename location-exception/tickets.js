"use strict";

// Snapshot data is copied when the report is submitted. No live inventory joins in the views.
const ticketUI = { mode:"", id:"", filter:"", query:"" };
const reportHints = {架上盘点:["找不到替换品","批号不符","效期不符","混批无法修正","货区分类不符","库存数量不符"]};
const timeText = () => new Date().toLocaleString("sv-SE",{timeZone:"Asia/Shanghai"});
const goodsViews = ["正面","背面"];
function makeReport(row,type,description,photos=[],sample=0) {
  const p = state.products[row.productId];

  const number = sample || state.tickets.length + 1;
  const no = "GD2612" + String(number).padStart(4,"0");
  const stamp = sample===1 ? "2026-12-12 09:12:18" : sample===2 ? "2026-12-12 09:36:42" : timeText();
  const sku = {origin:7101,same:7102,different:7103}[p.id];
  const slot = state.rows.findIndex(r=>r.location===row.location);
  const goods = { "商品 ID":sku, "主商品 ID":sku+12000, "drugid":p.drugId,"商品名称":p.name, "商品规格":p.spec, "商品条码":p.barcode,
    "批准文号":p.approvalNo, "生产厂家":p.manufacturer, "处方分类":p.prescription, "存储分类":p.storage,
    "存储条件":p.storageCondition };
  const pharmacy = { "商品编码":p.code, "drugid":p.drugId,"商品名称":p.name, "商品规格":p.spec, "商品条码":p.barcode,
    "批准文号":p.approvalNo, "生产厂家":p.manufacturer,"处方分类":p.prescription };
  const lines = row.sources.filter(l=>l.available+l.occupied>0).map(({id:batch,available:av,occupied:occ})=>{
    const n = ["batch-a","batch-e","batch-b","batch-c","batch-d"].indexOf(batch);
    const seq = n>=0 ? n+1 : 100+Number(batch.split("-")[1])*100+Number(batch.split("-")[2])*10+Number(batch.split("-")[3]||0);
    return {"库存明细 ID":41000+seq,"内部批次 ID":82000+seq,"掌店易批次 ID":92000+seq,
      "批号":row.batchNo,"生产日期":row.productionDate,"有效期至":row.expiryDate,
      "库存数量":av+occ,"可销数量":av,"占用数量":occ,
      "供应商名称":"示例医药配送有限公司",
      "采购单号":"CG2612"+(2000+seq),"入库单号":"RK2612"+(3000+seq),
      "采购单价":"¥8.60","采购数量":n>=0?[20,20,20,12,8][n]:av+occ};
  });
  const loc = {"门店 ID":1001,"门店名称":"示例门店 · 江南店","库区":"合格区","货位 ID":6300+slot,"货位":row.location,
    "存储分类":row.zoneStorage,"存储条件":row.zoneCondition,"处方分类":row.allowedPrescription,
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
    makeReport(rows[3],"架上盘点","混批无法修正，实物 5C032224 有 3 盒，5C032227 有 7 盒。货位上多个可采退批次，请采购核对。",["混批"],2),
    makeReport(rows[0],"架上盘点","包装条码与系统不符，替换品里没有相符的商品，请核对条码。",["条码"],1)
  );
}
const reportLink = (mode,id="") => "#"+mode+(id?"/"+id:"");
function navigateReport(){
  const [,mode,id] = location.hash.match(/^#(pc|pda)(?:\/(GD\d+))?$/) || [];
  if(!ticketUI.mode && !mode) return;
  if(mode!==ticketUI.mode) Object.assign(ticketUI,{query:"",filter:"",date:""});
  state.transfer=null;
  Object.assign(ticketUI,{mode:mode||"",id:id||""});
  state.modal=null;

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
    <span>${side?(key==="条码"?"演示条码 899":esc(t.goods.商品条码)):"批号　"+(key==="混批"?"5C032227":esc(t.loc.批号))}</span>
    <span>有效期至　${key==="混批"?"2027-03-31":esc(t.lines[0].有效期至)}</span>
  </span></span>`;
}
function gallery(t,kind){
  return `<div class="t-photos">${t[kind].map((item,i)=>`<button type="button" data-action="view-image" data-kind="${kind}" data-index="${i}" aria-label="查看${kind==="images"?item:"提报照片 "+(i+1)}">${photoArt(t,item)}</button>`).join("")||'<span class="t-muted">暂无图片</span>'}</div>`;
}
function snapshot(t){
  const {loc,goods,pharmacy,lines}=t;
  return `<section><h3>货位信息</h3>
    ${fields({"门店名称":loc.门店名称,"库区":loc.库区,"货位编码":loc.货位,"存储分类":loc.存储分类,"存储条件":loc.存储条件,"处方分类":loc.处方分类})}</section>
  <section><h3>批次入库溯源 <small>${lines.length} 条明细</small></h3>
   ${lines.map(l=>`<div class="origin-line">${fields(l)}</div>`).join("")}
  </section>
  <section><h3>仓店商品资料</h3>${fields(goods)}</section>
  <section><h3>掌店易商品资料</h3>${fields(pharmacy)}</section>
  <section><h3>仓店实物图片</h3>${gallery(t,"images")}</section>`;
}
function reportDetail(t,pc){
  const b=t.basic,done=t.status==="已完结";
  const basic=Object.fromEntries(["工单编号","异常类型","提报人","责任人","提报日期","工单状态","业务机构","业务单据号","业务商品码"].map(k=>[k,k==="工单状态"?t.status:b[k]]));
  const history=[...(t.logs||[]),{action:"提报工单",user:b.提报人,time:b.提报日期,note:t.description,photos:t.photos}].map((l,i)=>
    `<section class="t-event"><b>${esc(l.action)}</b><time>${esc(l.user)}　${esc(l.time)}</time><p>${esc(l.note)}</p>
      ${l.photos?.length?gallery({...t,photos:l.photos},"photos").replaceAll('data-kind','data-log="'+i+'" data-kind'):""}</section>`).join("");
  if(pc)return `<div class="t-layout"><div><section><h3>基本信息</h3>${fields(basic)}</section>${snapshot(t)}</div>
    <aside><section><h3>工单操作</h3>${done?"已完结":(t.accepted?button("完结工单","finish-ticket"):button("接单","accept-ticket"))+" "+button("评论","comment")}</section>
    <section><h3>操作记录</h3>${history}</section></aside></div>`;
  return `<div class="t-stack"><section class="native-info"><h3>${t.type}</h3>
    <p>工单编号　${t.id}</p>${b.业务单据号?`<p>采购单号　${esc(b.业务单据号)}</p>`:""}<p>商品编号　${esc(b.业务商品码)}</p></section>
    ${done?"":`<section><form id="append"><h3>追加描述</h3><textarea class="control" placeholder="请简要描述" maxlength="500"></textarea>
    <p>拍照上传 <em>*</em></p><label class="more-photo"><input type="file" class="sr-only" multiple accept="image/*" required><span>＋ 拍照</span></label><p class="error"></p><button class="t-primary">追加描述</button></form></section>`}
    ${history}</div>`;
}
function ticketList(pc){
  const tabs=pc?["待接单","待处理","待现场完成","已完结"]:["待完成","处理中","已完结"];
  const current=ticketUI.filter||tabs[pc?0:1];
  const which=t=>t.status==="已完结"?"已完结":pc?(t.accepted?"待处理":"待接单"):"处理中";
  const hits=state.tickets.filter(t=>which(t)===current&&(!ticketUI.date||t.basic.提报日期.startsWith(ticketUI.date))&&[t.id,t.type,t.loc.货位,t.loc.批号,t.pharmacy.商品编码,t.goods.商品条码,t.pharmacy.商品条码,t.goods.商品名称,t.description,...t.lines.map(l=>l.采购单号)].some(v=>v.toLowerCase().includes(ticketUI.query.trim().toLowerCase())));
  const search=!pc?`<form class="t-find" id="t-search"><input aria-label="搜索工单" placeholder="69码/运单号/工单编号/异常类型" value="${esc(ticketUI.query)}"><button type="button" data-action="filter">筛选</button></form>`:`<form class="t-find" id="t-search"><input aria-label="搜索工单" placeholder="工单编号 / 商品条码 / 货位 / 批号" value="${esc(ticketUI.query)}"><button class="t-primary">查询</button><button type="button" data-action="t-clear">重置</button></form>`;
  const tabbar=`<div class="t-tabs">${tabs.map(label=>`<button data-action="t-tab" data-tab="${label}" aria-pressed="${label===current}">${label} <small>${state.tickets.filter(t=>which(t)===label).length}</small></button>`).join("")}</div>`;
  const result=hits.map(t=>{
    const link=reportLink(ticketUI.mode,t.id);
    const summary=`<strong>${esc(t.pharmacy.商品名称)}</strong><br>${esc(t.pharmacy.商品编码)}　·　批号 ${esc(t.loc.批号)}<br>${esc(t.loc.货位)}`;
    return pc?`<tr data-open="${link}"><td><a href="${link}">${t.id}</a><br>${reportStatus(t)}</td><td>查货位 / 货位明细异常<br><b>${t.type}</b></td><td>${t.basic.业务机构}<br>${t.basic.提报人}</td><td>${summary}</td><td>${esc(t.description)}</td><td>${t.basic.提报日期}<br><a href="${link}">查看详情</a></td></tr>`:
      `<a class="t-card" href="${link}"><div><h3>${t.type}</h3><span class="ticket-id">工单编号　${t.id}</span>
      <p>${esc(t.description)}</p><small>${t.basic.提报人} 于 ${t.basic.提报日期} 提报</small></div>
      ${t.photos.length?`<span class="thumb">${photoArt(t,t.photos[0])}</span>`:""}</a>`;
  }).join("");
  return `<div class="t-list">${pc?search+tabbar:tabbar+search}${!hits.length?'<p class="empty">暂无符合条件的工单</p>':pc?`<div class="t-scroll"><table><thead><tr>${["工单编号","工单类型 / 异常类型","业务机构 / 提报人","业务快照信息","异常描述","提报日期 / 操作"].map(s=>"<th>"+s+"</th>").join("")}</tr></thead><tbody>${result}</tbody></table></div>`:result}</div>`;
}
const activeReport=()=>state.tickets.find(t=>t.id===ticketUI.id);
function ticketsScreen(){
  const t=activeReport(), pc=ticketUI.mode==="pc";
  const title=t?"工单详情":pc?"工单协作":"工单进度";
  return `<div class="tickets ${pc?"t-pc":"t-pda"}"><header><a aria-label="返回" href="${t?reportLink(ticketUI.mode):"#"}">‹</a><strong>${title}</strong>
    ${!pc&&t&&t.status!=="已完结"?'<button class="manual-end" data-action="finish-ticket">手动完结</button>':""}</header>
    ${t?reportDetail(t,pc):ticketList(pc)}
    <footer>模拟数据　<a href="${reportLink(pc?"pda":"pc",t?.id)}">${pc?"PDA 店员":"PC 责任人"}</a>　<a href="#">返回查货位</a></footer>
    <dialog id="op"></dialog>
    <dialog id="photo-preview"><button data-action="hide-image" aria-label="关闭预览">×</button><div></div></dialog></div>`;
}

function ticketHints(){
  return (reportHints[state.ticketType]||[]).map(h=>`<button type="button" aria-pressed="${state.ticketDescription.split("，").includes(h)}" data-action="t-hint" data-hint="${h}">${h}</button>`).join("");
}
function photoNames(){
  return state.ticketPhotos.map((item,i)=>`<span><img src="${esc(item.url)}" alt="提报照片"><button class="t-remove" data-action="photo-delete" data-index="${i}">移除</button></span>`).join("");
}
function clearDraftImages(){
  state.ticketPhotos.forEach(p=>URL.revokeObjectURL(p.url));
  state.ticketPhotos=[];
}
function initReports(){
  seedTickets();
  Object.assign(actions,{
    "t-hint":b=>{
      const values=state.ticketDescription.split("，").filter(Boolean),hint=b.dataset.hint;
      state.ticketDescription=(values.includes(hint)?values.filter(x=>x!==hint):values.concat(hint)).join("，");
      render("#ticket-description");
    },
    "scan-text":()=>{state.ticketDescription=[state.ticketDescription,"6901234567892"].filter(Boolean).join("，");render("#ticket-description");},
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
      const list=b.dataset.log!==undefined?t.logs?.[Number(b.dataset.log)]?.photos||t.photos:t[b.dataset.kind];
      modal.querySelector("div").innerHTML=photoArt(t,list[b.dataset.index]);
      modal.showModal();
    },
    "hide-image":()=>app.querySelector("dialog").close(),
    "accept-ticket":()=>{
      const t=activeReport();
      t.status="处理中";t.accepted=timeText();ticketUI.filter="待处理";
      logAction("接单");
    },
    filter:()=>op("筛选",`提报日期<input class="control" type="date" value="${ticketUI.date||""}">提报场景<select class="control"><option>全部</option><option>查货位</option></select>`,"重置"),
    comment:()=>op("评论",'<textarea class="control" required placeholder="请输入评论内容"></textarea>'),
    "finish-ticket":()=>op(ticketUI.mode==="pc"?"完结工单":"手动完结",'<p>完结后责任人将收到完结通知</p><textarea class="control" maxlength="100" placeholder="请输入完结描述（选填）"></textarea>'),
    "cancel-op":()=>app.querySelector("#op").close(),
    "reset-filter":()=>{ticketUI.date="";render();}
  });
  function op(title,body,cancel="取消"){
    const box=app.querySelector("#op");
    box.innerHTML=`<form id="dialog-form"><h3>${title}</h3>${body}<p><button type="button" data-action="${cancel==="取消"?"cancel-op":"reset-filter"}">${cancel}</button> <button class="t-primary">确定</button></p></form>`;
    box.showModal();
  }
  function logAction(action,note="",photos=[]){
    const t=activeReport();
    (t.logs??=[]).unshift({action,note,photos,time:timeText(),user:ticketUI.mode==="pc"?"小陈":t.basic.提报人});
    render();
  }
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
    if(e.target.id==="dialog-form"){
      e.preventDefault();
      const title=e.target.querySelector("h3").textContent;
      if(title==="筛选"){ticketUI.date=e.target.querySelector("input").value;render();return;}
      if(title!=="评论"){activeReport().status="已完结";ticketUI.filter="已完结";}
      logAction(title,e.target.querySelector("textarea").value.trim());
    }
    if(e.target.id==="append"){
      e.preventDefault();
      const files=[...e.target.querySelector("input").files];
      if(files.some(f=>!f.type.startsWith("image/"))){e.target.querySelector(".error").textContent="请上传现场照片";return;}
      if(confirm("确认追加描述吗"))logAction("追加描述",e.target.querySelector("textarea").value.trim(),files.map(f=>URL.createObjectURL(f)));
    }
  });
  app.addEventListener("change",e=>{
    if(e.target.closest("#append")&&e.target.type==="file")e.target.nextElementSibling.textContent=e.target.files.length?"已选 "+e.target.files.length+" 张照片":"＋ 拍照";
  });
  window.addEventListener("hashchange",navigateReport);
  if (location.hash.startsWith("#pc") || location.hash.startsWith("#pda")) navigateReport();
  else render();
}
