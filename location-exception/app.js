"use strict";

const app = document.querySelector("#app");
const origin = {
  id: "origin", code: "DEMO-999", name: "赛乐林 罗红霉素胶囊", spec: "150mg*12粒",
  approvalNo: "演示准字 A01", barcode: "演示条码 001", manufacturer: "演示药业",
  prescription: "处方药", storage: "外用", storageCondition: "常温", drugId: "demo-original"
};
const candidates = [
  { ...origin, id: "same", code: "DEMO-001", name: "罗红霉素胶囊", barcode: "演示条码 002" },
  { ...origin, id: "different", code: "DEMO-002", name: "罗红霉素胶囊（处方分类不同）", prescription: "非处方药", barcode: "演示条码 003" },
  { ...origin, id: "disabled", code: "DEMO-003", name: "罗红霉素胶囊（资料待补）", drugId: "" }
];
const originalBatch = {
  batchNo: "5C032224", productionDate: "2025-02-21", expiryDate: "2027-02-20", nearExpiry: true
};
const rows = ["row-1", "row-2", "row-3", "row-4"].map((id, index) => ({
  ...originalBatch, id, groupId: index < 2 ? "g1" : "g2", productId: origin.id,
  location: ["R-0401-06-07","R-0401-06-08","R-0402-03-02","R-0402-03-03"][index], available: 10, occupied: 2,
  batchIds: index === 3 ? ["batch-c", "batch-d"] : [["batch-a","batch-e","batch-b"][index]],
  allowedPrescription: "处方药"
}));
const state = {
  products: Object.fromEntries([origin, ...candidates].map(product => [product.id, { ...product }])),
  rows, jobs: [], tickets: [], operations: [], query: "999", currentRowId: null,
  modal: null, view: "select", issueType: null, selectedCandidateId: null,
  selectedStorage: "", selectedStorageCondition: "", busy: false, message: "", error: "", replacementError: "",
  batchError: "", traceError: "", batches: [], traceCodes: {},
  manualScreen: false, packageModal: false, packageBatchId: null, packageCode: "", packageError: "",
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
  if (row.batchIds.length !== 1) return "该货位同批号对应多个批次，无法确定采退批次";
  if (row.available < 1) return "该货位没有可处理的可销库存";
  return "";
};

function list() {
  if(ticketUI.mode) return ticketsScreen();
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
      <header class="pda-nav"><button class="nav-back" data-action="reset-search" aria-label="返回查货位起始状态"></button><h1>查货位</h1><a class="t-entry" href="#pda">工单协作</a></header>
      <form class="search" id="search-form"><i class="magnifier" aria-hidden="true"></i>
        <input id="query" aria-label="搜索商品、批号或货位" placeholder="搜索商品、批号或货位" value="${esc(state.query)}">
        <button class="search-clear" data-action="clear-search" type="button" aria-label="清空搜索">×</button>
      </form>
      ${state.message ? `<div class="status-note${state.message==="工单提报成功" ? `<br><a class="btn btn-link" href="#pda/${state.tickets[0].id}">查看工单</a>　<a class="btn btn-link" href="#pc/${state.tickets[0].id}">PC 责任人视角</a>` : ""}
        ${state.message.startsWith("无法") ? " manual-note" : ""}">
        <span role="status">${esc(state.message)}</span>
        ${state.message==="工单提报成功" ? `<br><a class="btn btn-link" href="#pda/${state.tickets[0].id}">查看工单</a>　<a class="btn btn-link" href="#pc/${state.tickets[0].id}">PC 责任人视角</a>` : ""}
        ${state.message.startsWith("无法") ? '<br><button class="btn btn-link workflow-link" data-action="open-manual">查看待上架任务</button>' : ""}
      </div>` : ""}
      <div id="results">${cards || '<p class="empty">未找到货位明细</p>'}</div>
    </div>
    ${modal()}
  </div>`;
}

function productHero(compact = false) {
  const { row, product: p } = currentTask();
  return `<div class="product-hero" data-region="current-product">
    <strong>${esc(p.name)} ${esc(p.spec)}</strong>
    ${compact ? "" : `<p>准字 ${esc(p.approvalNo)}　条码 ${esc(p.barcode)}<br>
      厂家 ${esc(p.manufacturer)}　处方分类 ${esc(p.prescription)}<br>
      存储分类 ${esc(p.storage)}　效期 ${esc(p.expiryDate)}</p>`}
    <p class="current-batch">批号 ${esc(row.batchNo)}　货位 ${esc(row.location)}</p>
    <p class="current-scope">可销 ${row.available}　占用 ${row.occupied}</p>
  </div>`;
}

function issueMenu() {
  const blocked = allowedCorrection();
  return `${sheetHeader("你发现的异常是？")}<div class="sheet-body" data-screen-id="issue-menu">${productHero(Boolean(blocked))}
    ${errorText(blocked)}
    ${errorText(state.error)}<div class="issue-list">
    ${issueOptions.map(([id, label, help]) => {
      const disabled = Boolean(blocked) && (id === "product" || id === "batch");
      return option(label, "issue-" + id, disabled ? "当前明细无法换品或修改批次" : help, disabled);
    }).join("")}</div></div>`;
}

function locationMenu() {
  const replacementBlock = allowedCorrection();
  return `${sheetHeader("货区分类与实物不一致", "back-to-issues")}<div class="sheet-body" data-screen-id="location-menu">${productHero(true)}
    ${errorText(state.error)}<div class="issue-list">
    ${option("商品分类没错，去调拨", "transfer", "调拨至符合商品分类和存储条件的货区")}
    ${option("存储分类或存储条件错了，改分类", "storage", "可修改商品的存储分类和存储条件")}
    ${option("处方分类错了，尝试替换品", "location-replacement",
      replacementBlock || "选择处方分类与实物一致的替换品", Boolean(replacementBlock))}
    </div></div>`;
}

function storageForm() {
  const { product } = currentTask();
  const storageCategories = [...new Set([product.storage, "外用", "内服otc", "内服处方药"])];
  const storageConditions = [...new Set([product.storageCondition, "常温", "冷藏"])];
  return `${sheetHeader("修改商品分类", "back-to-location")}<div class="sheet-body" data-screen-id="storage-form">
    ${productHero(true)}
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

function transferGuide() {
  const { product } = currentTask();
  return `${sheetHeader("去调拨", "back-to-location")}<div class="sheet-body" data-screen-id="transfer-guide">
    ${productHero(true)}<p class="help">请选择符合商品分类和存储条件的目标货区。</p>
    <p class="help">存储分类 ${esc(product.storage)}　存储条件 ${esc(product.storageCondition)}</p>
    ${buttons("back-to-location", "confirm-transfer", "去调拨")}</div>`;
}

function ticketForm() {
  return `${sheetHeader("异常提报", "ticket-back")}<div class="sheet-body" data-screen-id="ticket-form">
    ${productHero(true)}
    <div class="field"><label for="ticket-type">异常类型</label><select class="control" id="ticket-type" data-action="ticket-type">
    <option value="" disabled ${state.ticketType ? "" : "selected"}>请选择异常类型</option>
    ${["其他", "商品资料异常", "批次信息异常", "货区分类异常", "库存数量异常"].map(type =>
      `<option ${type === state.ticketType ? "selected" : ""}>${type}</option>`).join("")}</select></div>
    <div class="field"><label for="ticket-description">异常描述</label><div class="t-hints">${ticketHints()}</div><textarea class="control" id="ticket-description" data-action="ticket-description" placeholder="请简要讲明差异点">${esc(state.ticketDescription)}</textarea></div>
    <div class="field"><label for="photo">拍照上传（选填，最多 6 张）</label><input id="photo" type="file" accept="image/*" multiple data-action="ticket-photo">
    <div class="t-files" data-ticket-photo-name aria-live="polite">${photoNames()}</div></div>
    ${errorText(state.error)}${buttons("ticket-back", "submit-ticket")}</div>`;
}

function modal() {
  if (!state.modal) return "";
  const views = {
    issues: issueMenu, location: locationMenu, storage: storageForm, replacement, batch: batchEditor, ticket: ticketForm,
    transfer: transferGuide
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
      <strong>【${esc(candidate.code)}】${esc(candidate.name)} ${esc(candidate.spec)}</strong>
      <p>准字：${esc(candidate.approvalNo)}<br>条码：${esc(candidate.barcode)}<br>
        厂家：${esc(candidate.manufacturer)}<br>处方分类：${esc(candidate.prescription)}</p>
      ${disabled ? '<p class="risk">商品无drugid不可选择入库，请联系管理员处理</p>' : ""}
    </span></button>`;
}

function replacement() {
  if (state.view === "confirm") return replacementConfirm();
  if (state.view === "loading") return loading();
  const back = state.issueType === "location" ? "back-to-location" : "back-to-issues";
  return `${sheetHeader("商品资料错误修正", back)}
    <div class="sheet-body" data-screen-id="replacement-select">${productHero()}
      <p class="help warning">请选择与实物一致的商品替换上架，若无合适选择，请提报工单。</p>
      <div class="field"><span class="field-label">可替换商品资料</span>
        <div class="candidate-list">${candidates.map(candidateCard).join("")}</div></div>
      ${buttons(back, "replacement-ticket", "提报工单")}
    </div>`;
}

function replacementConfirm() {
  const before = currentTask().product;
  const after = selectedCandidate();
  return `${sheetHeader("继续替换？", "replacement-back")}
    <div class="sheet-body" data-screen-id="replacement-confirm">
      <p class="help warning">确认替换商品上架？请核实替换后商品与手上的实物完全一致。</p>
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
    <div class="batch-head"><strong>批次 ${index + 1}</strong></div>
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
    <div class="sheet-body" data-screen-id="batch-editor">${productHero(true)}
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
      <p class="help warning">如有必要请重新扫描追溯码。追溯码必须为20位。</p>
      ${state.batches.map((batch, batchIndex) => {
        const own = slots.filter((slot) => slot.batch.id === batch.id);
        return `<section class="trace-group" data-batch-id="${batch.id}">
          <div class="trace-title"><strong>批次 ${batchIndex + 1} · ${esc(batch.batchNo)}</strong><span>数量 ${esc(batch.qty)}</span></div>
          ${own.map((slot, index) => {
            const value = state.traceCodes[slot.key] || "";
            return `<div class="trace-row"><span>${index + 1}</span>
              <label class="sr-only" for="trace-${slot.key}">批次 ${batchIndex + 1} 追溯码 ${index + 1}</label>
              <input id="trace-${slot.key}" class="trace-input ${codeClass(value)}" maxlength="20" inputmode="numeric" autocomplete="off" value="${esc(value)}" data-action="trace-input" data-trace-key="${slot.key}">
              <button class="clear-btn" data-action="clear-code" data-trace-key="${slot.key}">清空</button></div>`;
          }).join("")}
          <button class="btn btn-secondary package-btn" data-action="open-package" data-batch-id="${batch.id}">录入大中包装码</button>
        </section>`;
      }).join("")}
      ${state.traceError ? `<p class="error" role="alert">${esc(state.traceError)}</p>` : ""}
      <div class="button-row"><button class="btn btn-secondary" data-action="trace-back">返回上一步</button><button class="btn btn-primary" data-action="confirm-trace">确定</button></div>
      ${state.packageModal ? packageDialog() : ""}
    </div>`;
}

function packageDialog() {
  const index = state.batches.findIndex((batch) => batch.id === state.packageBatchId);
  return `<div class="scrim nested" data-layer="package-dialog"><section class="sheet package-sheet" role="dialog" aria-modal="true">
    <header class="sheet-header"><h2>批次 ${index + 1} · 录入大中包装码</h2><button class="icon-btn" data-action="close-package" aria-label="关闭包装码">×</button></header>
    <div class="sheet-body"><div class="field"><label for="package-code">大中包装追溯码</label>
      <input class="control code-input ${codeClass(state.packageCode)}" id="package-code" maxlength="20" inputmode="numeric" value="${esc(state.packageCode)}" data-action="package-input" placeholder="请输入20位追溯码"></div>
      ${state.packageError ? `<p class="error" role="alert">${esc(state.packageError)}</p>` : ""}
      <div class="button-row"><button class="btn btn-secondary" data-action="close-package">取消</button><button class="btn btn-primary" data-action="confirm-package">确定</button></div>
    </div></section></div>`;
}


function render(selector) {
  const scroll = app.querySelector(".sheet")?.scrollTop;
  app.innerHTML = list();
  const sheet = app.querySelector(".sheet");
  if (sheet && scroll) sheet.scrollTop = scroll;
  if (selector) app.querySelector(selector)?.focus({ preventScroll: true });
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
  state.packageModal = false;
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
    state.operations.push({ rowId: row.id, batchId: row.batchIds[0], qty: row.available, kind });
    row.available = 0;
    const fits = row.allowedPrescription === product.prescription;
    for (const [index, batch] of batches.entries()) {
      const id = `corrected-${operationId}-${index + 1}`;
      const newRow = {
        ...row, id, groupId: id, productId: product.id, available: Number(batch.qty), occupied: 0,
        batchIds: [id], batchNo: batch.batchNo, productionDate: batch.productionDate,
        expiryDate: batch.expiryDate, nearExpiry: kind === "replacement" && row.nearExpiry
      };
      if (fits) state.rows.push(newRow);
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
  else if (mixed() && batchSum() !== rowFor().available) state.batchError = "批次数量之和必须等于所选行的可销数量，请检查！";
  else if (new Set(state.batches.map(batch => batch.batchNo.trim())).size !== state.batches.length) {
    state.batchError = "不同批次之间批号不可相同，请检查！";
  } else {
    for (const batch of state.batches) batch.batchNo = batch.batchNo.trim();
    state.batchError = "";
    if (mixed()) show("batch", "trace");
    else finishCorrection("batch");
    return;
  }
  render();
}

function focusTrace() {
  const next = traceSlots().find(slot => (state.traceCodes[slot.key] || "").length < 20);
  render(next ? `#trace-${CSS.escape(next.key)}` : '[data-action="confirm-trace"]');
}

function duplicateTrace(key, code) {
  const current = traceSlots().find(slot => slot.key === key);
  return traceSlots().some(slot => slot.key !== key && slot.batch.id === current?.batch.id && state.traceCodes[slot.key] === code);
}

function writeTrace(input, scan = false) {
  const key = input.dataset.traceKey;
  const value = input.value.replace(/\D/g, "").slice(0, 20);
  state.traceError = "";
  if (scan && !/^\d{20}$/.test(input.value.trim())) {
    state.traceError = "请扫描追溯码录入";
  } else if (value.length === 20 && duplicateTrace(key, value)) {
    state.traceError = "请勿录入相同追溯码";
    if (!scan) state.traceCodes[key] = value.slice(0, 19);
  } else {
    state.traceCodes[key] = value;
  }
  if (!state.traceError && value.length === 20) focusTrace();
  else render(`#trace-${CSS.escape(key)}`);
}

function confirmPackage() {
  const slots = traceSlots().filter(slot => slot.batch.id === state.packageBatchId);
  const empty = slots.filter(slot => (state.traceCodes[slot.key] || "").length < 20);
  const children = ["90000000000000000001", "90000000000000000002"];
  if (state.packageCode.length !== 20) state.packageError = "请输入20位追溯码";
  else if (empty.length < children.length) state.packageError = "剩余可录入条码数量不够";
  else if (children.some(code => slots.some(slot => state.traceCodes[slot.key] === code))) {
    state.packageError = "请勿录入相同追溯码";
  } else {
    children.forEach((code, index) => { state.traceCodes[empty[index].key] = code; });
    state.packageModal = false;
    state.traceError = "";
    focusTrace();
    return;
  }
  render("#package-code");
}

function openTicket(back) {
  state.ticketBack = back;
  state.ticketType = back==="replacement"?"商品资料异常":"";
  state.ticketDescription = "";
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
  "close-modal": () => close(),
  "back-to-issues": () => show("issues"),
  "back-to-location": () => show("location"),
  "issue-product": () => { state.issueType = "product"; startCorrection("replacement"); },
  "issue-batch": () => startCorrection("batch"),
  "issue-location": () => show("location"),
  "issue-ticket": () => openTicket("issues"),
  "location-replacement": () => { state.issueType = "location"; startCorrection("replacement"); },
  "replacement-ticket": () => openTicket("replacement"),
  "ticket-back": () => show(state.ticketBack),
  "select-candidate": control => {
    state.selectedCandidateId = control.dataset.candidateId;
    show("replacement", "confirm");
  },
  "replacement-back": () => show("replacement"),
  "confirm-replacement": () => finishCorrection("replacement"),
  "add-batch": () => {
    if (!mixed()) state.batches[0].qty = "";
    const id = `batch-${state.batches.length + 1}`;
    state.batches.push({ id, batchNo: "", productionDate: "", expiryDate: "", qty: "" });
    state.batchError = "";
    render(`#qty-${id}`);
  },
  "confirm-batches": confirmBatches,
  "trace-back": () => show("batch"),
  "clear-code": control => {
    state.traceCodes[control.dataset.traceKey] = "";
    state.traceError = "";
    render(`#trace-${CSS.escape(control.dataset.traceKey)}`);
  },
  "open-package": control => {
    state.packageBatchId = control.dataset.batchId;
    state.packageCode = "";
    state.packageError = "";
    state.packageModal = true;
    render("#package-code");
  },
  "close-package": () => { state.packageModal = false; render(".package-btn"); },
  "confirm-package": confirmPackage,
  "confirm-trace": () => {
    if (traceSlots().some(slot => (state.traceCodes[slot.key] || "").length !== 20)) {
      state.traceError = "每条追溯码必须完整录入20位";
      render();
    } else finishCorrection("batch");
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
  transfer: () => show("transfer"),
  "confirm-transfer": () => {
    const { product } = currentTask();
    close(`请选择符合「${product.storage} · ${product.storageCondition}」的目标货区`);
  },
  "submit-ticket": () => {
    if (!state.ticketType) {
      state.error = "请选择异常类型";
      render("#ticket-type");
      return;
    }
    if (!state.ticketDescription.trim()) {
      state.error = "请填写异常描述";
      render("#ticket-description");
      return;
    }
    if (state.modal !== "ticket" || !rowFor()) return;
    state.tickets.unshift(makeReport(rowFor(),state.ticketType,state.ticketDescription.trim(),state.ticketPhotos.map(p=>p.url)));
    state.ticketPhotos=[];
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
    case "storage-change": state.selectedStorage = target.value; break;
    case "storage-condition-change": state.selectedStorageCondition = target.value; break;
    case "batch-field": {
      const batch = state.batches.find(item => item.id === target.dataset.batchId);
      batch[target.dataset.field] = target.value;
      break;
    }
    case "trace-input": writeTrace(target); break;
    case "package-input": {
      state.packageCode = target.value.replace(/\D/g, "").slice(0, 20);
      target.value = state.packageCode;
      target.classList.toggle("valid", state.packageCode.length === 20);
      target.classList.toggle("invalid", !!state.packageCode && state.packageCode.length < 20);
      break;
    }
    case "ticket-type": state.ticketType = target.value; app.querySelector(".t-hints").innerHTML=ticketHints(); break;
    case "ticket-description": state.ticketDescription = target.value; break;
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
    if (state.packageModal) actions["close-package"]();
    else close();
  }
  if (event.key !== "Tab" || !state.modal) return;
  const sheet = app.querySelector(state.packageModal ? ".package-sheet" : ".sheet");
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
