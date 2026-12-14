"use strict";

const app = document.querySelector("#app");
const origin = {
  id: "origin", code: "80000001", name: "赛乐林 罗红霉素胶囊", spec: "150mg*12粒",
  approvalNo: "演示准字 A01", barcode: "演示条码 001", manufacturer: "演示药业",
  prescription: "处方药", storage: "外用药品", storageCondition: "阴凉", drugId: "910001"
};
const candidates = [
  { ...origin, approvalNo:"演示准字", manufacturer:"演示厂家", id: "same", code: "DEMO-001", name: "罗红霉素胶囊", barcode: "演示条码 002" },
  { ...origin, approvalNo:"演示准字", manufacturer:"演示厂家", id: "different", code: "DEMO-002", name: "罗红霉素胶囊", prescription: "非处方药", barcode: "演示条码 003" },
  { ...origin, approvalNo:"演示准字", manufacturer:"演示厂家", id: "disabled", code: "DEMO-003", name: "罗红霉素胶囊", drugId: "" }
];
const originalBatch = {
  batchNo: "5C032224", productionDate: "2025-02-21", expiryDate: "2027-02-20", nearExpiry: true
};
const rows = ["row-1", "row-2", "row-3", "row-4"].map((id, index) => ({
  ...originalBatch, id, groupId: "g1", productId: origin.id,
  location: ["R-0401-06-07","R-0401-06-08","R-0402-03-02","R-0402-03-03"][index], available: 10, occupied: 2,
  batchIds: index === 3 ? ["batch-c", "batch-d"] : [["batch-a","batch-e","batch-b"][index]],
  allowedPrescription: "处方药", zoneStorage:"外用药品", zoneCondition:"阴凉"
}));
rows.forEach(row => {
  row.sources = row.batchIds.map((id,i)=>({id,available:row.batchIds.length===1?row.available:[6,4][i],occupied:row.occupied/row.batchIds.length}));
});
const returnable = row => row.sources.filter(line=>line.available>0);
const multiError = "货位上多个可采退批次，请提工单联系采购处理";
const state = {
  products: Object.fromEntries([origin, ...candidates].map(product => [product.id, { ...product }])),
  rows, jobs: [], tickets: [], operations: [], query: "999", currentRowId: null,
  modal: null, view: "select", issueType: null, selectedCandidateId: null,
  selectedStorage: "", selectedStorageCondition: "", busy: false, message: "", error: "", replacementError: "",
  batchError: "", traceError: "", batches: [], traceCodes: {},
  manualScreen: false, batchSeq:1, transfer:null,
  ticketType: "", ticketDescription: "", ticketPhotos: [], ticketBack: "issues"
};
const issueOptions = [
  ["product", "商品资料与实物不一致", "发现品牌、通用名、规格、准字、条码、处方分类错误"],
  ["batch", "批次信息与实物不一致", "发现批号、效期、产期错误"],
  ["location", "货区分类与实物不一致", "商品分类或存储条件与当前货区不符"],
  ["ticket", "其他异常提工单", "上述路径都无法解决时，提报工单"]
];
const esc = (value = "") => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
const rowFor = () => state.rows.find(row => row.id === state.currentRowId);
const currentTask = () => {
  const row = rowFor();
  return { row, remainingQty: row.available, product: { ...state.products[row.productId], ...row } };
};
const selectedCandidate = () => state.products[state.selectedCandidateId];
const mixed = () => state.batches.length > 1;
const batchSum = () => state.batches.reduce((sum, batch) => sum + Number(batch.qty), 0);
const traceSlots = () => state.batches.flatMap(batch =>
  Array.from({ length: Number(batch.qty) }, (_, index) => ({ key: `${batch.id}-${index}`, batch }))
);
const errorText = error => error ? `<p class="error" role="alert">${esc(error)}</p>` : "";
const button = (label, action, primary = false) =>
  `<button class="btn ${primary ? "btn-primary" : "btn-secondary"}" data-action="${action}">${label}</button>`;
const buttons = (back, confirm, label = "确定") =>
  `<div class="button-row">${button("返回上一步", back)}${button(label, confirm, true)}</div>`;
const option = (label, action, description, disabled = false) =>
  `<button class="issue-option" data-action="${action}" ${disabled ? "disabled" : ""}>
    <strong>${label}</strong><span>${description}</span></button>`;
const allowedCorrection = () => {
  const row = rowFor();
  if (row.available < 1) return "该货位没有可处理的可销库存";
  return "";
};

function list() {
  if(ticketUI.mode) return ticketsScreen();
  if(state.transfer) return transferPage();
  if (state.manualScreen) {
    return `<div class="device"><header class="pda-nav">
      <button class="nav-back" data-action="close-manual" aria-label="返回查货位"></button><h1>待上架</h1></header>
      ${state.jobs.map(job => `<article class="result-card" data-job="${job.id}"><h2>${esc(state.products[job.productId].name)}</h2>
        <p>批号：${esc(job.batchNo)} · 待上架：${job.available}</p>
        <p>请在上架任务中按商品分类选择可上架货位。</p></article>`).join("")}</div>`;
  }
  const query = state.query.trim().toLowerCase();
  const filtered = state.rows.filter(row => {
    const product = state.products[row.productId];
    return (!query || query === "999" || [product.name, product.code, row.batchNo, row.location]
      .some(value => value.toLowerCase().includes(query))) && row.available + row.occupied > 0;
  });
  const products = new Map();
  for (const row of filtered) {
    if (!products.has(row.productId)) products.set(row.productId, new Map());
    const groups = products.get(row.productId);
    if (!groups.has(row.groupId)) groups.set(row.groupId, []);
    groups.get(row.groupId).push(row);
  }
  const cards = Array.from(products, ([productId, groups]) => {
    const product = state.products[productId];
    return `<article class="result-card"><h2>${esc(product.name)} <small>(${esc(product.spec)})</small></h2>
    ${Array.from(groups.values(), group => `<section class="stock-group">
      <div class="batch-tags"><span class="batch-tag">批号: ${esc(group[0].batchNo)}</span>
        ${group[0].nearExpiry ? '<span class="expiry-tag">近效期</span>' : ""}</div>
      ${group.map(row => `<div class="stock-row" data-row="${row.id}">
        <span class="slot">${esc(row.location)}</span><span>可销/占用： ${row.available}/${row.occupied}</span>
        <button class="row-issue" data-action="open" data-row-id="${row.id}">有异常</button>
      </div>`).join("")}
    </section>`).join("")}</article>`;
  }).join("");
  return `<div class="device">
    <div id="main-screen" ${state.modal ? "inert" : ""}>
      <div class="pda-status"><span>9:30</span><div class="indicators" aria-hidden="true"><i class="wifi"></i><i class="signal"></i><i class="battery"></i></div></div>
      <header class="pda-nav"><button class="nav-back" data-action="reset-search" aria-label="返回查货位起始状态"></button><h1>查货位</h1><a class="t-entry" href="#pda">工单进度</a></header>
      <form class="search" id="search-form"><i class="magnifier" aria-hidden="true"></i>
        <input id="query" aria-label="搜索商品、批号或货位" placeholder="搜索商品、批号或货位" value="${esc(state.query)}">
        <button class="search-clear" data-action="clear-search" type="button" aria-label="清空搜索">×</button>
      </form>
      ${state.message ? `<div class="status-note${state.message.startsWith("无法") ? " manual-note" : ""}">
        <span role="status">${esc(state.message)}</span>
        ${state.message==="工单提报成功" ? `<br><a class="btn btn-link" href="#pda/${state.tickets[0].id}">查看工单</a>　<a class="btn btn-link" href="#pc/${state.tickets[0].id}">PC 责任人视角</a>` : ""}
        ${state.message.startsWith("无法") ? '<br><button class="btn btn-link workflow-link" data-action="open-manual">查看待上架任务</button>' : ""}
      </div>` : ""}
      <div id="results">${cards || '<p class="empty">未找到货位明细</p>'}</div>
    </div>
    ${modal()}
  </div>`;
}

function productHero() {
  const { row, product: p } = currentTask();
  return `<div class="product-hero" data-region="current-product">
    <strong>${esc(p.name)} ${esc(p.spec)}</strong>
    <p><b>商品分类</b> ${esc([p.storage,p.prescription,p.storageCondition].join("/"))}</p>
    <p><b>货位信息</b> ${esc(row.location)} ｜ ${esc([row.zoneStorage,row.allowedPrescription,row.zoneCondition].join("/"))}</p>
    <p><b>批次信息</b> ${esc(row.batchNo)} ｜ 效期 ${esc(row.expiryDate)}</p>
    <p class="current-scope">可销 ${row.available}　占用 ${row.occupied}</p>
  </div>`;
}

function issueMenu() {
  const blocked = allowedCorrection();
  return `${sheetHeader("你发现的异常是？")}<div class="sheet-body" data-screen-id="issue-menu">${productHero()}
    ${errorText(blocked)}
    ${errorText(state.error)}<div class="issue-list">
    ${issueOptions.map(([id, label, help]) => {
      const disabled = Boolean(blocked) && (id === "product" || id === "batch");
      return option(label, "issue-" + id, disabled ? "当前明细无法换品或修改批次" : help, disabled);
    }).join("")}</div></div>`;
}

function locationMenu() {
  const replacementBlock = allowedCorrection();
  return `${sheetHeader("货区分类与实物不一致", "back-to-issues")}<div class="sheet-body" data-screen-id="location-menu">${productHero()}
    ${errorText(state.error)}<div class="issue-list">
    ${option("商品分类没错，去调拨", "transfer", "调拨至符合商品分类和存储条件的货区")}
    ${option("存储分类错了，去改分类", "storage", "可修改商品的存储分类和存储条件")}
    ${option("处方分类错了，尝试替换品", "location-replacement",
      replacementBlock || "选择处方分类与实物一致的替换品", Boolean(replacementBlock))}
    </div></div>`;
}

function storageForm() {
  const { product } = currentTask();
  const storageCategories = [...new Set([product.storage, "内服药品","外用药品","医疗器械","食品","保健品","日用品","针剂","中药饮片","其他"])];
  const storageConditions = [...new Set([product.storageCondition, "阴凉", "常温", "冷藏","冷冻"])];
  return `${sheetHeader("修改商品分类", "back-to-location")}<div class="sheet-body" data-screen-id="storage-form">
    ${productHero()}
    ${storageSelect("storage", "存储分类", storageCategories, state.selectedStorage)}
    ${storageSelect("storage-condition", "存储条件", storageConditions, state.selectedStorageCondition)}
    <p class="help">修改后对整个商品生效</p>
    ${buttons("back-to-location", "confirm-storage")}</div>`;
}

function storageSelect(id, label, values, selected) {
  return `<div class="field"><label for="${id}">${label}</label><select id="${id}" class="control" data-action="${id}-change">
    ${values.map(value => `<option value="${esc(value)}" ${value === selected ? "selected" : ""}>${esc(value)}</option>`).join("")}
    </select></div>`;
}

function transferPage(){
  const {row,product:p}=currentTask(), m=state.transfer;
  return `<div class="device"><header class="pda-nav"><button class="nav-back" data-action="exit-transfer" aria-label="返回"></button><h1>调拨</h1></header>
    <article class="result-card move"><h2>${esc(p.name)} <small>${esc(p.spec)}</small></h2>
    <p>批号　${esc(row.batchNo)}　效期　${esc(row.expiryDate)}</p>
    <p>推荐合格区货位　<button class="btn-link" data-action="suggest-slot">R-0403-01-01</button></p>
    <p>原始货位　${esc(row.location)}</p><p>可调拨　${row.available}</p>
    <label>目标货位<input id="target" class="control" data-action="target" placeholder="请扫描或输入目标货位" value="${esc(m.target)}"></label>
    <label>调拨数量<input id="amount" class="control" type="number" min="1" max="${row.available}" data-action="amount" value="${esc(m.qty)}"></label>
    ${errorText(state.error)}${button("提交调拨","confirm-transfer",true)}</article>
    ${m.confirm?`<div class="scrim"><section class="sheet" role="dialog">${sheetHeader("确认提交调拨？")}
      <div class="sheet-body"><p>原始货位　${esc(row.location)}</p><p>目标货位　${esc(m.target)}</p><p>调拨数量　${m.qty}</p>
      <div class="button-row">${button("取消","move-cancel")}${button("确定","move-submit",true)}</div></div></section></div>`:""}</div>`;
}
function ticketForm() {
  return `${sheetHeader("异常提报", "ticket-back")}<div class="sheet-body native-form" data-screen-id="ticket-form">
    <div class="field"><label for="ticket-type"><em>*</em> 异常类型</label><select class="control" id="ticket-type"><option>架上盘点</option></select></div>
    <p class="help warning">请说明实物与系统的差异，拍下包装和批号便于核对。</p>
    <div class="field"><label for="ticket-description">异常描述</label><div class="t-hints">${ticketHints()}</div>
    <div class="desc-box"><textarea id="ticket-description" data-action="ticket-description" placeholder="请简要讲明差异点">${esc(state.ticketDescription)}</textarea>
    <button data-action="scan-text">⛶ 扫码</button></div></div>
    <div class="field"><span class="field-label">拍照上传</span><div class="t-files" data-ticket-photo-name>${photoNames()}
    ${state.ticketPhotos.length<6?' <label class="photo-box" for="photo">＋<span>额外补充图</span></label>':""}</div>
    <input id="photo" class="sr-only" type="file" accept="image/*" multiple data-action="ticket-photo"></div>
    ${errorText(state.error)}<div class="button-row">${button("取消","ticket-back")}${button("确定","submit-ticket",true)}</div></div>`;
}

function modal() {
  if (!state.modal) return "";
  const views = {
    issues: issueMenu, location: locationMenu, storage: storageForm, replacement, batch: batchEditor, ticket: ticketForm
  };
  return `<div class="scrim" data-layer="main-dialog"><section class="sheet" role="dialog" aria-modal="true"
    aria-labelledby="sheet-title" tabindex="-1">${views[state.modal]()}</section></div>`;
}

function productFacts(product) {
  return `商品名称：${esc(product.name)}<br>
    规格：${esc(product.spec)}<br>
    准字：${esc(product.approvalNo)}<br>
    条码：${esc(product.barcode)}<br>
    厂家：${esc(product.manufacturer)}<br>
    处方分类：${esc(product.prescription)}`;
}

function sheetHeader(title, backAction = "") {
  return `<header class="sheet-header">
    ${backAction ? `<button class="icon-btn" data-action="${backAction}" aria-label="返回">‹</button>` : ""}
    <h2 id="sheet-title">${esc(title)}</h2>
    ${state.busy ? "" : '<button class="icon-btn" data-action="close-modal" aria-label="关闭">×</button>'}
  </header>`;
}

function candidateCard(candidate) {
  const disabled = !candidate.drugId;
  return `<button class="candidate ${disabled ? "disabled" : ""}" data-action="select-candidate"
    data-candidate-id="${candidate.id}" ${disabled ? 'disabled aria-disabled="true"' : ""}>
    <span>
      <strong>${disabled?"【"+esc(candidate.code)+"】":""}${esc(candidate.name)}${disabled?"":" "+esc(candidate.spec)}</strong>
      ${disabled ? '<p class="risk">商品无drugid不可选择入库，请联系管理员处理</p>' :
        `<p>${esc([candidate.approvalNo,candidate.barcode,candidate.manufacturer,candidate.prescription].join(" · "))}</p>`}
    </span></button>`;
}

function replacement() {
  if (state.view === "confirm") return replacementConfirm();
  if (state.view === "loading") return loading();
  const back = state.issueType === "location" ? "back-to-location" : "back-to-issues";
  return `${sheetHeader("商品资料错误修正", back)}
    <div class="sheet-body" data-screen-id="replacement-select">${productHero()}
      <p class="help warning">请选择与实物一致的商品替换上架。</p>
      <div class="field">
        <div class="candidate-list">${[origin,...candidates].filter(c=>c.id!==rowFor().productId).map(c=>candidateCard(state.products[c.id])).join("")}</div></div>
      ${buttons(back, "replacement-ticket", "提报工单")}
    </div>`;
}

function replacementConfirm() {
  const before = currentTask().product;
  const after = selectedCandidate();
  return `${sheetHeader("继续替换？", "replacement-back")}
    <div class="sheet-body" data-screen-id="replacement-confirm">
      <p class="help warning">批号 ${esc(before.batchNo)}　处理可销 ${before.available} 件，保留占用 ${before.occupied} 件</p><p class="help warning">确认替换商品上架？请核实替换后商品与手上的实物完全一致。</p>
      <div class="compare">
        <div class="compare-card before"><small>替换前商品资料</small><strong>【${esc(before.code)}】${esc(before.name)}</strong><p>${productFacts(before)}</p></div>
        <div class="compare-card after"><small>替换后商品资料</small><strong>【${esc(after.code)}】${esc(after.name)}</strong><p>${productFacts(after)}</p></div>
      </div>
      ${state.replacementError ? `<p class="error" role="alert">${esc(state.replacementError)}</p>` : ""}
      <div class="button-row"><button class="btn btn-secondary" data-action="replacement-back">返回上一步</button><button class="btn btn-primary" data-action="confirm-replacement">确定</button></div>
    </div>`;
}

function loading() {
  return `${sheetHeader("处理中")}<div class="sheet-body loading-state" data-screen-id="operation-loading" aria-busy="true">
    <span class="spinner" aria-hidden="true"></span><strong>正在处理，请稍候</strong></div>`;
}

function batchCard(batch, index) {
  return `<section class="batch-card" data-batch-id="${batch.id}">
    <div class="batch-head"><strong>批次 ${index + 1}</strong>${mixed()?`<button class="delete-batch" data-action="delete-batch" data-id="${batch.id}">删除</button>`:""}</div>
    <div class="batch-grid">
      ${mixed() ? `<div><label for="qty-${batch.id}">数量</label><input class="control" id="qty-${batch.id}" type="number" min="1" value="${esc(batch.qty)}" data-action="batch-field" data-field="qty" data-batch-id="${batch.id}"></div>` : ""}
      <div class="${mixed() ? "" : "wide"}"><label for="no-${batch.id}">批号</label><input class="control" id="no-${batch.id}" value="${esc(batch.batchNo)}" data-action="batch-field" data-field="batchNo" data-batch-id="${batch.id}"></div>
      <div><label for="expiry-${batch.id}">效期</label><input class="control" id="expiry-${batch.id}" type="date" value="${esc(batch.expiryDate)}" data-action="batch-field" data-field="expiryDate" data-batch-id="${batch.id}"></div>
      <div><label for="production-${batch.id}">产期</label><input class="control" id="production-${batch.id}" type="date" value="${esc(batch.productionDate)}" data-action="batch-field" data-field="productionDate" data-batch-id="${batch.id}"></div>
    </div></section>`;
}

function batchEditor() {
  if (state.view === "trace") return traceEditor();
  if (state.view === "loading") return loading();
  return `${sheetHeader("批次信息错误修正", "back-to-issues")}
    <div class="sheet-body" data-screen-id="batch-editor">${productHero()}
      <p class="help warning">请如实填写实物的批号、效期、产期${mixed() ? "及每批数量" : ""}。</p>
      <div class="batch-list">${state.batches.map(batchCard).join("")}</div>
      <button class="btn btn-secondary" data-action="add-batch" style="width:100%;margin-top:10px">新增批次入库上架</button>
      ${state.batchError ? `<p class="error" role="alert">${esc(state.batchError)}</p>` : ""}
      <div class="button-row"><button class="btn btn-secondary" data-action="back-to-issues">返回上一步</button><button class="btn btn-primary" data-action="confirm-batches">确定</button></div>
    </div>`;
}

const codeClass = (value) => !value ? "" : value.length === 20 ? "valid" : "invalid";

function traceEditor() {
  const slots = traceSlots();
  return `${sheetHeader("补充追溯码", "trace-back")}
    <div class="sheet-body" data-screen-id="trace-code-editor">
      <p class="help warning">追溯码选填，按批次扫描或输入 20 位追溯码。</p>
      ${state.batches.map((batch, batchIndex) => {
        const own = slots.filter((slot) => slot.batch.id === batch.id);
        return `<section class="trace-group" data-batch-id="${batch.id}">
          <div class="trace-title"><strong>批号 ${esc(batch.batchNo)}</strong><span>数量 ${esc(batch.qty)}</span></div>
          ${own.map((slot, index) => {
            const value = state.traceCodes[slot.key] || "";
            return `<div class="trace-row"><span>${index + 1}</span>
              <label class="sr-only" for="trace-${slot.key}">批次 ${batchIndex + 1} 追溯码 ${index + 1}</label>
              <input id="trace-${slot.key}" class="trace-input ${codeClass(value)}" placeholder="扫描或输入追溯码" inputmode="numeric" autocomplete="off" value="${esc(value)}" data-action="trace-input" data-trace-key="${slot.key}">
              <button class="clear-btn" data-action="clear-code" data-trace-key="${slot.key}">清空</button></div>`;
          }).join("")}
        </section>`;
      }).join("")}
      ${state.traceError ? `<p class="error" role="alert">${esc(state.traceError)}</p>` : ""}
      ${state.traceError===multiError?button("提报工单","mixed-ticket",true):""}
      <div class="button-row"><button class="btn btn-secondary" data-action="trace-back">返回上一步</button><button class="btn btn-primary" data-action="confirm-trace">确定</button></div>
    </div>`;
}

function render(selector) {
  const scroll = app.querySelector(".sheet")?.scrollTop;
  app.innerHTML = list();
  const sheet = app.querySelector(".sheet");
  if (sheet && scroll) sheet.scrollTop = scroll;
  if(selector) app.querySelector(selector)?.focus({preventScroll:true});
  if(selector?.startsWith("#qty-")||selector?.startsWith("#trace-"))app.querySelector(selector)?.scrollIntoView({block:"nearest"});
  const save=app.querySelector('[data-action="confirm-storage"]');
  if(save)save.disabled=state.selectedStorage===currentTask().product.storage&&state.selectedStorageCondition===currentTask().product.storageCondition;
}

function show(modal, view = "select") {
  state.modal = modal;
  state.view = view;
  state.error = "";
  render(".sheet");
  app.querySelector(".sheet")?.scrollTo(0, 0);
}

function close(message = "") {
  if(state.modal==="ticket") clearDraftImages();
  const rowId = state.currentRowId;
  state.currentRowId = null;
  state.modal = null;
  state.error = "";
  state.message = message;
  render(`[data-row-id="${rowId}"]`);
}

function startCorrection(kind) {
  const error = allowedCorrection();
  if (error) {
    state.error = error;
    render();
    return;
  }
  state.batchError = "";
  state.replacementError = "";
  state.traceError = "";
  state.traceCodes = {};
  const row = rowFor();
  state.batchSeq=1;
  state.batches = [{ ...row, id: "batch-1", qty: row.available }];
  show(kind);
}

function finishCorrection(kind) {
  const error = allowedCorrection();
  if (error) {
    state.batchError = error;
    state.replacementError = error;
    state.traceError = error;
    render();
    return;
  }
  const row = rowFor();
  const product = kind === "replacement" ? selectedCandidate() : state.products[row.productId];
  const batches = kind === "batch" ? state.batches : [{ ...row, qty: row.available }];
  if (!product.drugId) return;
  state.busy = true;
  show(state.modal, "loading");
  setTimeout(() => {
    const operationId = state.operations.length + 1;
    const sources=returnable(row).map(({id,available})=>({id,qty:available}));
    const targets=batches.map(b=>({batchNo:b.batchNo,qty:Number(b.qty),
      codes:kind==="batch"?traceSlots().filter(slot=>slot.batch===b).map(slot=>state.traceCodes[slot.key]).filter(Boolean):[]}));
    state.operations.push({rowId:row.id, sources, targets, qty:row.available, kind});
    row.sources.forEach(s=>s.available=0);
    row.available = 0;
    const fits = row.allowedPrescription === product.prescription && row.zoneCondition===product.storageCondition && row.zoneStorage===product.storage;
    for (const [index, batch] of batches.entries()) {
      const id = `corrected-${operationId}-${index + 1}`;
      const lines=sources.map((src,i)=>({id:id+"-"+i,sourceId:src.id,available:sources.length===1?Number(batch.qty):src.qty,occupied:0}));
      const newRow = {
        ...row, id, groupId: id, productId: product.id, available: Number(batch.qty), occupied: 0,
        sources:lines, batchIds:lines.map(line=>line.id), batchNo: batch.batchNo, productionDate: batch.productionDate,
        expiryDate: batch.expiryDate, nearExpiry: kind === "replacement" && row.nearExpiry
      };
      const existing=state.rows.find(r=>r.location===row.location&&r.productId===product.id&&r.batchNo===batch.batchNo&&r.expiryDate===batch.expiryDate&&r.productionDate===batch.productionDate);
      if(fits&&existing){
        existing.available+=newRow.available;existing.sources.push(...lines);existing.batchIds=existing.sources.map(s=>s.id);
      }else if (fits) state.rows.push(newRow);
      else state.jobs.push({ ...newRow, status: "待上架" });
    }
    state.busy = false;
    close(fits ? "已自动上架成功！" : "无法上架至原货位，请重新完成上架任务");
  }, 500);
}

function confirmBatches() {
  const incomplete = state.batches.some(batch => !batch.batchNo.trim() || !batch.productionDate || !batch.expiryDate
    || (mixed() && (!Number.isInteger(Number(batch.qty)) || Number(batch.qty) < 1)));
  if (incomplete) state.batchError = "请完整填写每个批次信息";
  else if(state.batches.some(b=>b.productionDate>new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Shanghai"})||b.expiryDate<=b.productionDate))state.batchError="产期不能晚于今天，效期须晚于产期";
  else if (mixed() && batchSum() !== rowFor().available) state.batchError = "批次数量之和必须等于所选行的可销数量，请检查！";
  else if (new Set(state.batches.map(batch => batch.batchNo.trim())).size !== state.batches.length) {
    state.batchError = "不同批次之间批号不可相同，请检查！";
  } else {
    for (const batch of state.batches) batch.batchNo = batch.batchNo.trim();
    state.batchError = "";
    show("batch", "trace");
    return;
  }
  render();
}

function focusTrace() {
  const next = traceSlots().find(slot => (state.traceCodes[slot.key] || "").length < 20);
  render(next ? `#trace-${CSS.escape(next.key)}` : '[data-action="confirm-trace"]');
}

function duplicateTrace(key, code) {
  return traceSlots().some(slot => slot.key !== key && state.traceCodes[slot.key] === code);
}

function writeTrace(input, scan = false) {
  const key = input.dataset.traceKey;
  const value = input.value.replace(/\D/g, "").slice(0, 20);
  state.traceError = "";
  if ((scan && !/^\d{20}$/.test(input.value.trim())) || input.value!==value) {
    state.traceCodes[key]=input.value.trim();
    state.traceError = "请录入 20 位数字";
  } else if (value.length === 20 && duplicateTrace(key, value)) {
    state.traceError = "请勿录入相同追溯码";
    state.traceCodes[key] = value;
  } else {
    state.traceCodes[key] = value;
  }
  if (!state.traceError && value.length === 20) focusTrace();
  else render(`#trace-${CSS.escape(key)}`);
}

function openTicket(back) {
  state.ticketBack = back;
  state.ticketType = "架上盘点";
  state.ticketDescription = back==="batch"?"混批无法修正，"+multiError:"";
  clearDraftImages();
  show("ticket");
}

const actions = {
  "open-manual": () => { state.manualScreen = true; render(".nav-back"); },
  "close-manual": () => { state.manualScreen = false; render(".workflow-link"); },
  "reset-search": () => { state.query = "999"; state.message = ""; render(); },
  "clear-search": () => { state.query = ""; render("#query"); },
  open: control => {
    if (state.modal) return;
    state.currentRowId = control.dataset.rowId;
    state.message = "";
    show("issues");
  },
  "close-modal": () => state.transfer ? actions["move-cancel"]() : close(),
  "back-to-issues": () => show("issues"),
  "back-to-location": () => show("location"),
  "issue-product": () => { state.issueType = "product"; startCorrection("replacement"); },
  "issue-batch": () => startCorrection("batch"),
  "issue-location": () => show("location"),
  "issue-ticket": () => openTicket("issues"),
  "location-replacement": () => { state.issueType = "location"; startCorrection("replacement"); },
  "replacement-ticket": () => openTicket("replacement"),
  "mixed-ticket": () => openTicket("batch"),
  "ticket-back": () => {clearDraftImages();show(state.ticketBack,state.ticketBack==="batch"?"trace":"select");},
  "select-candidate": control => {
    state.selectedCandidateId = control.dataset.candidateId;
    show("replacement", "confirm");
  },
  "replacement-back": () => show("replacement"),
  "confirm-replacement": () => finishCorrection("replacement"),
  "add-batch": () => {
    if (!mixed()){state.batches[0].qty = "";state.traceCodes={};}
    const id = `batch-${++state.batchSeq}`;
    state.batches.push({ id, batchNo: "", productionDate: "", expiryDate: "", qty: "" });
    state.batchError = "";
    render(`#qty-${id}`);
  },
  "delete-batch": control=>{
    if(!mixed())return;
    state.batches=state.batches.filter(b=>b.id!==control.dataset.id);
    if(!mixed()){state.batches[0].qty=rowFor().available;state.traceCodes={};}
    state.batchError=state.traceError="";
    render();
  },
  "confirm-batches": confirmBatches,
  "trace-back": () => show("batch"),
  "clear-code": control => {
    state.traceCodes[control.dataset.traceKey] = "";
    state.traceError = "";
    render(`#trace-${CSS.escape(control.dataset.traceKey)}`);
  },
  "confirm-trace": () => {
    const filled=traceSlots().map(s=>state.traceCodes[s.key]).filter(Boolean);
    if(mixed()&&new Set(returnable(rowFor()).map(s=>s.id)).size>1)state.traceError=multiError;
    else if(filled.some(code=>!/^\d{20}$/.test(code)))state.traceError="已填写的追溯码须为 20 位数字，可清空后提交";
    else if(new Set(filled).size!==filled.length)state.traceError="请勿录入相同追溯码";
    else return finishCorrection("batch");
    render();
    app.querySelector(".error")?.scrollIntoView({block:"nearest"});
  },
  storage: () => {
    const { product } = currentTask();
    state.selectedStorage = product.storage;
    state.selectedStorageCondition = product.storageCondition;
    show("storage");
  },
  "confirm-storage": () => {
    const product = state.products[rowFor().productId];
    const categoryChanged = product.storage !== state.selectedStorage;
    const conditionChanged = product.storageCondition !== state.selectedStorageCondition;
    if (!categoryChanged && !conditionChanged) {
      show("location");
      return;
    }
    product.storage = state.selectedStorage;
    product.storageCondition = state.selectedStorageCondition;
    if (categoryChanged && conditionChanged) close("存储分类和存储条件修改成功，请调拨至符合要求的货区");
    else if (categoryChanged) close(`存储分类修改成功，请调拨至${product.storage}货位`);
    else close("存储条件修改成功，请调拨至符合存储条件的货区");
  },
  transfer: () => {state.transfer={target:"",qty:rowFor().available};show(null);},
  "exit-transfer":()=>{state.transfer=null;show("location");},
  "suggest-slot":()=>{state.transfer.target="R-0403-01-01";render("#amount");},
  "confirm-transfer":()=>{
    const m=state.transfer, row=rowFor();
    m.target=m.target.trim().toUpperCase();
    if(!m.target) state.error="请输入目标货位";
    else if(m.target===row.location)state.error="目标货位不能与原始货位相同";
    else if(!Number.isInteger(+m.qty)||+m.qty<1||+m.qty>row.available)state.error="请输入可调拨范围内的正整数";
    else {state.error="";m.confirm=true;}
    render();
  },
  "move-cancel":()=>{state.transfer.confirm=false;render();},
  "move-submit":()=>{
    const row=rowFor(),m=state.transfer;
    let left=Number(m.qty);
    const sources=[];
    for(const line of returnable(row)){
      if(!left)break;
      const available=Math.min(line.available,left);
      sources.push({id:line.id,occupied:0,available});
      line.available-=available; left-=available;
    }
    row.available-=Number(m.qty);
    const p=state.products[row.productId];
    const dest=state.rows.find(r=>r.productId===row.productId&&r.location===m.target&&r.batchNo===row.batchNo);
    if(dest){
      dest.available+=Number(m.qty);
      sources.forEach(line=>{
        const old=dest.sources.find(s=>s.id===line.id);
        if(old)old.available+=line.available;else dest.sources.push(line);
      });
      dest.batchIds=dest.sources.map(s=>s.id);
    }else state.rows.push({...row,location:m.target,id:"move-"+state.rows.length,available:Number(m.qty),occupied:0,
      sources,batchIds:sources.map(s=>s.id),zoneStorage:p.storage,zoneCondition:p.storageCondition,allowedPrescription:p.prescription});
    state.transfer=null;
    close("调拨成功");
  },
  "submit-ticket": () => {
    if (state.modal !== "ticket" || !rowFor()) return;
    state.tickets.unshift(makeReport(rowFor(),state.ticketType,state.ticketDescription.trim(),state.ticketPhotos.map(p=>p.url)));
    state.ticketPhotos=[];
    Object.assign(ticketUI,{query:"",filter:"",date:""});
    close("工单提报成功");
  }
};

app.addEventListener("click", event => {
  const control = event.target.closest("button[data-action]");
  if (control && !control.disabled && !state.busy) actions[control.dataset.action]?.(control);
});
app.addEventListener("submit", event => {
  if (event.target.id !== "search-form") return;
  event.preventDefault();
  state.query = app.querySelector("#query").value;
  render("#query");
});
app.addEventListener("input", event => {
  const target = event.target;
  switch (target.dataset.action) {
    case "storage-change": state.selectedStorage = target.value; render("#storage");break;
    case "storage-condition-change": state.selectedStorageCondition = target.value; render("#storage-condition");break;
    case "batch-field": {
      if(["batchNo","qty"].includes(target.dataset.field)){
        for(const key of Object.keys(state.traceCodes))if(key.startsWith(target.dataset.batchId+"-"))delete state.traceCodes[key];
      }
      state.traceError="";
      const batch = state.batches.find(item => item.id === target.dataset.batchId);
      batch[target.dataset.field] = target.value;
      break;
    }
    case "trace-input": writeTrace(target); break;
    case "target":state.transfer.target=target.value;break;
    case "amount":state.transfer.qty=target.value;break;
    case "ticket-description": state.ticketDescription = target.value; app.querySelector(".t-hints").innerHTML=ticketHints();break;
    case "ticket-photo": {
      const files=[...target.files];
      target.value="";
      if (files.length+state.ticketPhotos.length>6 || files.some(f=>!f.type.startsWith("image/"))) {
        state.error="请上传图片，最多 6 张";
      } else {
        state.error="";
        state.ticketPhotos.push(...files.map(f=>({name:f.name,url:URL.createObjectURL(f)})));
      }
      render("#photo");
      break;
    }
  }
});
app.addEventListener("paste", event => {
  if (event.target.dataset.action !== "trace-input") return;
  event.preventDefault();
  event.target.value = event.clipboardData.getData("text");
  writeTrace(event.target, true);
});
app.addEventListener("keydown", event => {
  if (event.key === "Escape" && state.modal && !state.busy) {
    close();
  }
  if (event.key !== "Tab" || !state.modal) return;
  const sheet = app.querySelector(".sheet");
  const controls = [...sheet.querySelectorAll("button:not(:disabled), input, select, textarea")];
  const first = controls[0], last = controls.at(-1);
  if (!first) return;
  if (event.shiftKey && (document.activeElement === first || document.activeElement === sheet)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

initReports();
