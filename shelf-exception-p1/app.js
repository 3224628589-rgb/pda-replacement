(() => {
  "use strict";

  const app = document.querySelector("#app");
  const clone = (value) => JSON.parse(JSON.stringify(value));

  const fixture = {
    orderNo: "CG260824018",
    tasks: [
      {
        id: "shelf-task-7295", remainingQty: 4, alert: "新商品待上架", expanded: true,
        product: {
          code: "80000001", name: "999感冒灵颗粒", spec: "9g×10袋",
          approvalNo: "国药准字Z44021940", barcode: "6901339910327",
          manufacturer: "华润三九医药股份有限公司", prescription: "非处方药",
          storage: "常温", batchNo: "20241101", productionDate: "2024-11-01",
          expiryDate: "2026-10-31", location: "A01-01-02-01",
          active: true, drugId: "DRG-80000001"
        }
      },
      {
        id: "shelf-task-7301", remainingQty: 2, alert: "商品分类异常，请检查", expanded: false,
        product: {
          code: "80001296", name: "阿莫西林胶囊", spec: "0.25g×24粒",
          approvalNo: "国药准字H20003263", barcode: "6901234567012",
          manufacturer: "珠海联邦制药股份有限公司中山分公司", prescription: "处方药",
          storage: "常温", batchNo: "240726", productionDate: "2024-07-26",
          expiryDate: "2026-07-25", location: "B03-02-01-04",
          active: true, drugId: "DRG-80001296"
        }
      },
      {
        id: "shelf-task-7314", remainingQty: 1, alert: "处方分类：内服 OTC", expanded: false,
        product: {
          code: "80003145", name: "布洛芬缓释胶囊", spec: "0.3g×20粒",
          approvalNo: "国药准字H10900089", barcode: "6901234567319",
          manufacturer: "中美天津史克制药有限公司", prescription: "内服 OTC",
          storage: "常温", batchNo: "241105", productionDate: "2024-11-05",
          expiryDate: "2026-11-04", location: "A01-01-02-01",
          active: true, drugId: "DRG-80003145"
        }
      }
    ],
    candidates: [
      {
        id: "candidate-valid", code: "80004123", name: "感冒灵颗粒", spec: "10g×9袋",
        approvalNo: "国药准字Z44020622", barcode: "6901070392017",
        manufacturer: "广州白云山和记黄埔中药有限公司", prescription: "非处方药",
        storage: "常温", active: true, drugId: "DRG-520184"
      },
      {
        id: "candidate-no-drugid", code: "80007821", name: "复方感冒灵颗粒", spec: "14g×9袋",
        approvalNo: "国药准字Z44022068", barcode: "6901285391126",
        manufacturer: "广东一方制药有限公司", prescription: "非处方药",
        storage: "常温", active: true, drugId: ""
      }
    ]
  };

  const emptyBackend = () => ({
    taskLockedDuringOperation: false,
    eligibilityChecked: false,
    returnOrderGenerated: false,
    returnOrderPushedToWarehouse: false,
    oldShelfTaskOffset: false,
    purchaseOrderGenerated: false,
    oneClickInboundSubmitted: false,
    splitChecked: false,
    splitHandled: false,
    inboundOrderPushedToWarehouse: false,
    newShelfTaskGenerated: false,
    baseStorageUpdated: false,
    recommendationRefreshed: false,
    searchRefreshed: false
  });

  const initialState = {
    tasks: clone(fixture.tasks),
    currentTaskId: null,
    modal: null,
    issueType: null,
    view: "select",
    selectedCandidateId: null,
    selectedStorage: "",
    busy: false,
    replacementError: "",
    batchError: "",
    traceError: "",
    batches: [],
    traceCodes: {},
    packageModal: false,
    packageBatchId: null,
    packageCode: "",
    packageError: "",
    ticketType: "找不到上架任务",
    ticketTags: [],
    ticketDescription: "",
    ticketPhoto: false,
    ticketSubmitted: false,
    lastRefreshAt: null,
    lastOperation: null,
    backend: emptyBackend()
  };

  let state = clone(initialState);
  let processingTimer = null;

  const esc = (value = "") => String(value)
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#039;");
  const currentTask = () => state.tasks.find((task) => task.id === state.currentTaskId) || null;
  const selectedCandidate = () => fixture.candidates.find((item) => item.id === state.selectedCandidateId) || null;
  const mixed = () => state.batches.length > 1;
  const batchSum = () => state.batches.reduce((sum, batch) => sum + (Number(batch.qty) || 0), 0);
  const traceSlots = () => state.batches.flatMap((batch) =>
    Array.from({ length: Number(batch.qty) || 0 }, (_, index) => ({ key: `${batch.id}-${index}`, batch }))
  );

  function productFacts(product) {
    return `商品名称：${esc(product.name)}<br>
      规格：${esc(product.spec)}<br>
      准字：${esc(product.approvalNo)}<br>
      条码：${esc(product.barcode)}<br>
      厂家：${esc(product.manufacturer)}<br>
      处方分类：${esc(product.prescription)}`;
  }

  function productHero() {
    const task = currentTask();
    const p = task.product;
    return `
      <div class="product-hero" data-region="current-product">
        <p class="eyebrow">当前商品资料 · 剩余可上架 ${task.remainingQty}</p>
        <strong>【${esc(p.code)}】${esc(p.name)} ${esc(p.spec)}</strong>
        <p>准字：${esc(p.approvalNo)}<br>条码：${esc(p.barcode)}<br>
          厂家：${esc(p.manufacturer)}<br>处方分类：${esc(p.prescription)}<br>
          存储分类：${esc(p.storage)}<br>批号：${esc(p.batchNo)} · 效期：${esc(p.expiryDate)}</p>
      </div>`;
  }

  function taskCard(task) {
    const p = task.product;
    return `
      <article class="product-card" data-product-id="${task.id}">
        <p class="${task.alert.startsWith("处方分类") ? "normal-title" : "alert-title"}">${esc(task.alert)}</p>
        <h2>${esc(p.name)}｜${esc(p.code)}</h2>
        <div class="tag-row"><span class="tag">批号：${esc(p.batchNo)}</span>
          <span class="tag gray">规格：${esc(p.spec)}</span>
          <span class="tag green">${esc(p.prescription)}</span></div>
        <button class="btn btn-primary btn-mini card-action" data-action="open-exception"
          data-task-id="${task.id}" ${state.busy ? "disabled" : ""}>提异常</button>
        ${task.expanded ? `<dl class="details">
          <dt>推荐货位</dt><dd>${esc(p.location)}</dd>
          <dt>生产企业</dt><dd>${esc(p.manufacturer)}</dd>
          <dt>存储分类</dt><dd>${esc(p.storage)}</dd>
          <dt>生产日期</dt><dd>${esc(p.productionDate)}</dd>
          <dt>有效期至</dt><dd>${esc(p.expiryDate)}</dd>
        </dl>` : `<p class="help">推荐货位 ${esc(p.location)} · 剩余可上架 ${task.remainingQty}</p>`}
      </article>`;
  }

  function list() {
    return `
      <main class="device" data-screen-id="shelf-list">
        <header class="topbar">
          <div class="brandline"><span class="brand">药师帮 · PDA 上架</span><span class="order-no">${fixture.orderNo}</span></div>
          <nav class="tabs" aria-label="上架任务状态">
            <button class="tab" aria-selected="true" type="button">待上架</button>
            <button class="tab" aria-selected="false" type="button">待分拣</button>
            <button class="tab" aria-selected="false" type="button">已取消</button>
            <button class="tab" aria-selected="false" type="button">待采退</button>
          </nav>
        </header>
        <section class="task-list" aria-label="待上架商品列表">${state.tasks.map(taskCard).join("")}</section>
        ${modal()}
      </main>`;
  }

  function sheetHeader(title, backAction = "") {
    return `<header class="sheet-header">
      ${backAction ? `<button class="icon-btn" data-action="${backAction}" aria-label="返回">‹</button>` : ""}
      <h2>${esc(title)}</h2>
      ${state.busy ? "" : '<button class="icon-btn" data-action="close-modal" aria-label="关闭">×</button>'}
    </header>`;
  }

  function issueMenu() {
    return `${sheetHeader("你发现的异常是？")}
      <div class="sheet-body" data-screen-id="issue-menu">${productHero()}
        <div class="issue-list">
          <button class="issue-option" data-action="choose-issue" data-issue="location"><strong>推荐货位有问题，点击这里</strong><span>发现推荐至存储 / 处方分类不匹配的货位上架</span></button>
          <button class="issue-option" data-action="choose-issue" data-issue="product"><strong>商品资料有问题，点击这里</strong><span>发现品牌、通用名、规格、准字、条码错误</span></button>
          <button class="issue-option" data-action="choose-issue" data-issue="batch"><strong>批次信息有问题，点击这里</strong><span>发现批号、效期、产期、数量错误</span></button>
          <button class="issue-option" data-action="choose-issue" data-issue="ticket"><strong>其他异常提工单</strong><span>上述路径都无法解决问题时，提报工单反馈给我们</span></button>
        </div>
      </div>`;
  }

  function candidateCard(candidate) {
    const disabled = !candidate.drugId;
    return `<button class="candidate ${disabled ? "disabled" : ""}" data-action="select-candidate"
      data-candidate-id="${candidate.id}" ${disabled ? 'disabled aria-disabled="true"' : ""}>
      <span class="radio" aria-hidden="true"></span><span>
        <strong>【${esc(candidate.code)}】${esc(candidate.name)} ${esc(candidate.spec)}</strong>
        <p>准字：${esc(candidate.approvalNo)}<br>条码：${esc(candidate.barcode)}<br>
          厂家：${esc(candidate.manufacturer)}<br>处方分类：${esc(candidate.prescription)}</p>
        ${disabled ? '<p class="risk">商品无drugid不可选择入库，请联系管理员处理</p>' : ""}
      </span></button>`;
  }

  function replacement() {
    if (state.view === "confirm") return replacementConfirm();
    if (state.view === "loading") return loading();
    const location = state.issueType === "location";
    return `${sheetHeader(location ? "推荐货位错误修正" : "商品资料错误修正", "back-to-issues")}
      <div class="sheet-body" data-screen-id="replacement-select">${productHero()}
        ${location ? `<div class="field"><label for="storage-category">存储分类</label>
          <select class="control" id="storage-category" data-action="storage-change">
            <option value="常温" ${state.selectedStorage === "常温" ? "selected" : ""}>常温</option>
            <option value="阴凉" ${state.selectedStorage === "阴凉" ? "selected" : ""}>阴凉</option>
            <option value="冷藏" ${state.selectedStorage === "冷藏" ? "selected" : ""}>冷藏</option>
          </select><p class="help warning">若处方分类错误，请选择正确的商品替换上架，若无合适选择，请提报工单。</p></div>`
          : '<p class="help warning">请选择与实物一致的商品替换上架，若无合适选择，请提报工单。</p>'}
        <div class="field"><span class="field-label">可替换商品资料</span>
          <div class="candidate-list">${fixture.candidates.map(candidateCard).join("")}</div></div>
        ${state.replacementError ? `<p class="error" role="alert">${esc(state.replacementError)}</p>` : ""}
        ${location ? '<div class="button-row"><button class="btn btn-secondary" data-action="back-to-issues">返回上一步</button><button class="btn btn-primary" data-action="confirm-storage">确定</button></div>'
          : '<div class="button-row single"><button class="btn btn-secondary" data-action="back-to-issues">返回上一步</button></div>'}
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
      <header class="sheet-header"><h2>批次 ${index + 1} · 录入大中包装码</h2><button class="icon-btn" data-action="close-package">×</button></header>
      <div class="sheet-body"><div class="field"><label for="package-code">大中包装追溯码</label>
        <input class="control code-input ${codeClass(state.packageCode)}" id="package-code" maxlength="20" inputmode="numeric" value="${esc(state.packageCode)}" data-action="package-input" placeholder="请输入20位追溯码"></div>
        ${state.packageError ? `<p class="error" role="alert">${esc(state.packageError)}</p>` : ""}
        <div class="button-row"><button class="btn btn-secondary" data-action="close-package">取消</button><button class="btn btn-primary" data-action="confirm-package">确定</button></div>
      </div></section></div>`;
  }

  function ticketForm() {
    const tags = ["名称错了", "规格错了", "准字错了", "厂家错了", "实物是OTC"];
    return `${sheetHeader("异常提报", "back-to-issues")}<div class="sheet-body" data-screen-id="ticket-form">
      <div class="field"><label for="ticket-type">异常类型</label><select class="control" id="ticket-type" data-action="ticket-type">
        <option>找不到上架任务</option><option>商品资料异常</option><option>推荐货位异常</option><option>其他</option>
      </select><p class="help">实物和美团、采购信息不一致时，优先提报与采购单不一致。</p></div>
      <div class="field"><span class="field-label">快捷描述</span><div class="chips">${tags.map((tag) =>
        `<button class="chip ${state.ticketTags.includes(tag) ? "active" : ""}" data-action="ticket-tag" data-tag="${tag}">${tag}</button>`
      ).join("")}</div></div>
      <div class="field"><label for="ticket-description">异常描述</label><textarea class="control" id="ticket-description" data-action="ticket-description" placeholder="请简要描述异常场景">${esc(state.ticketDescription)}</textarea></div>
      <div class="field"><span class="field-label">拍照上传</span><button class="photo-slot" data-action="ticket-photo" style="width:100%">${state.ticketPhoto ? "已添加1张演示照片 · 点击移除" : "＋ 点击拍照上传"}</button></div>
      <div class="button-row"><button class="btn btn-secondary" data-action="back-to-issues">返回上一步</button><button class="btn btn-primary" data-action="submit-ticket">确定</button></div>
    </div>`;
  }

  function modal() {
    if (!state.modal) return "";
    const content = state.modal === "issues" ? issueMenu()
      : state.modal === "replacement" ? replacement()
      : state.modal === "batch" ? batchEditor()
      : ticketForm();
    return `<div class="scrim" data-layer="main-dialog"><section class="sheet" role="dialog" aria-modal="true">${content}</section></div>`;
  }

  const render = () => { app.innerHTML = list(); };

  function openIssues(taskId) {
    if (state.busy) return;
    const task = state.tasks.find((item) => item.id === taskId);
    if (!task) return;
    state.currentTaskId = taskId;
    state.modal = "issues";
    state.issueType = null;
    state.view = "select";
    state.selectedCandidateId = null;
    state.selectedStorage = task.product.storage;
    state.replacementError = "";
    render();
  }

  function eligibilityError(product, replacement = false) {
    if (product?.active && product?.drugId) return "";
    return replacement ? "该商品不满足替换前提，请提报工单说明异常"
      : "当前商品不再满足入库前提，请提报工单说明异常";
  }

  function startProcessing(mode) {
    const task = currentTask();
    state.busy = true;
    state.view = "loading";
    state.lastOperation = mode;
    state.backend = emptyBackend();
    state.backend.taskLockedDuringOperation = true;
    state.backend.eligibilityChecked = true;
    render();
    clearTimeout(processingTimer);
    processingTimer = setTimeout(() => {
      const product = task.product;
      if (mode === "replacement") {
        const candidate = selectedCandidate();
        const batch = { batchNo: product.batchNo, productionDate: product.productionDate, expiryDate: product.expiryDate };
        task.product = { ...clone(product), ...clone(candidate), ...batch };
        Object.assign(state.backend, {
          returnOrderGenerated: true, returnOrderPushedToWarehouse: true, oldShelfTaskOffset: true,
          purchaseOrderGenerated: true, oneClickInboundSubmitted: true, splitChecked: true,
          inboundOrderPushedToWarehouse: true, newShelfTaskGenerated: true
        });
      }
      if (mode === "storage") task.product.storage = state.selectedStorage;
      if ((mode === "replacement" || mode === "storage") && state.issueType === "location") {
        state.backend.baseStorageUpdated = true;
        state.backend.recommendationRefreshed = true;
        task.product.storage = state.selectedStorage;
        task.product.location = "A01-02-03-01";
      }
      if (mode === "batch") {
        const first = state.batches[0];
        task.product.batchNo = state.batches.length > 1 ? `${first.batchNo}等${state.batches.length}批` : first.batchNo;
        task.product.productionDate = first.productionDate;
        task.product.expiryDate = first.expiryDate;
        Object.assign(state.backend, {
          returnOrderGenerated: true, returnOrderPushedToWarehouse: true, oldShelfTaskOffset: true,
          purchaseOrderGenerated: true, oneClickInboundSubmitted: true, splitChecked: true,
          inboundOrderPushedToWarehouse: true, newShelfTaskGenerated: true
        });
      }
      state.backend.searchRefreshed = true;
      state.backend.taskLockedDuringOperation = false;
      state.lastRefreshAt = new Date().toISOString();
      state.busy = false;
      state.modal = null;
      state.currentTaskId = null;
      state.view = "select";
      render();
    }, 700);
  }

  function focusSmallestUnfinished() {
    const next = traceSlots().find((slot) => (state.traceCodes[slot.key] || "").length < 20);
    document.querySelector(next ? `#trace-${CSS.escape(next.key)}` : "body")?.focus();
  }

  function manualTrace(input) {
    const key = input.dataset.traceKey;
    let value = input.value.replace(/\D/g, "").slice(0, 20);
    const slot = traceSlots().find((item) => item.key === key);
    const duplicate = value.length === 20 && traceSlots().some((item) =>
      item.key !== key && item.batch.id === slot?.batch.id && (state.traceCodes[item.key] || "") === value
    );
    if (duplicate) {
      value = value.slice(0, 19);
      state.traceError = "请勿录入相同追溯码";
    } else state.traceError = "";
    state.traceCodes[key] = value;
    render();
    if (value.length === 20) focusSmallestUnfinished();
    else document.querySelector(`#trace-${CSS.escape(key)}`)?.focus();
  }

  function scanTrace(key, rawCode) {
    const slot = traceSlots().find((item) => item.key === key);
    if (!slot) return false;
    const code = String(rawCode || "").replace(/\D/g, "");
    if (code.length !== 20) {
      state.traceError = "请扫描追溯码录入";
      render();
      return false;
    }
    const duplicate = traceSlots().some((item) =>
      item.key !== key && item.batch.id === slot.batch.id && (state.traceCodes[item.key] || "") === code
    );
    if (duplicate) {
      state.traceError = "请勿录入相同追溯码";
      render();
      return false;
    }
    state.traceCodes[key] = code;
    state.traceError = "";
    render();
    focusSmallestUnfinished();
    return true;
  }

  app.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    const action = target.dataset.action;

    if (action === "open-exception") openIssues(target.dataset.taskId);
    if (action === "close-modal" && !state.busy) { state.modal = null; state.packageModal = false; render(); }
    if (action === "back-to-issues") { state.modal = "issues"; state.view = "select"; state.batchError = ""; state.replacementError = ""; render(); }
    if (action === "choose-issue") {
      state.issueType = target.dataset.issue;
      state.view = "select";
      if (["location", "product"].includes(state.issueType)) state.modal = "replacement";
      if (state.issueType === "batch") {
        const task = currentTask();
        state.modal = "batch";
        state.batches = [{
          id: "batch-1", batchNo: task.product.batchNo,
          productionDate: task.product.productionDate, expiryDate: task.product.expiryDate,
          qty: task.remainingQty
        }];
        state.traceCodes = {};
      }
      if (state.issueType === "ticket") state.modal = "ticket";
      render();
    }
    if (action === "select-candidate") {
      state.selectedCandidateId = target.dataset.candidateId;
      state.replacementError = "";
      state.view = "confirm";
      render();
    }
    if (action === "confirm-storage") startProcessing("storage");
    if (action === "replacement-back") { state.view = "select"; state.replacementError = ""; render(); }
    if (action === "confirm-replacement") {
      const error = eligibilityError(selectedCandidate(), true);
      if (error) { state.replacementError = error; render(); return; }
      startProcessing("replacement");
    }
    if (action === "add-batch") {
      if (state.batches.length === 1) state.batches[0].qty = "";
      state.batches.push({ id: `batch-${state.batches.length + 1}`, batchNo: "", productionDate: "", expiryDate: "", qty: "" });
      state.batchError = "";
      render();
    }
    if (action === "confirm-batches") {
      const incomplete = state.batches.some((batch) =>
        !batch.batchNo || !batch.productionDate || !batch.expiryDate ||
        (mixed() && (!Number.isInteger(Number(batch.qty)) || Number(batch.qty) < 1))
      );
      if (incomplete) { state.batchError = "请完整填写每个批次信息"; render(); return; }
      if (mixed() && batchSum() !== currentTask().remainingQty) {
        state.batchError = "批次数量之和必须等于剩余待上架数量，请检查！"; render(); return;
      }
      if (mixed() && new Set(state.batches.map((batch) => batch.batchNo.trim())).size !== state.batches.length) {
        state.batchError = "不同批次之间批号不可相同，请检查！"; render(); return;
      }
      const error = eligibilityError(currentTask().product);
      if (error) { state.batchError = error; render(); return; }
      state.batchError = "";
      if (mixed()) { state.view = "trace"; render(); }
      else startProcessing("batch");
    }
    if (action === "trace-back") { state.view = "select"; state.traceError = ""; render(); }
    if (action === "clear-code") {
      state.traceCodes[target.dataset.traceKey] = "";
      state.traceError = "";
      render();
      document.querySelector(`#trace-${CSS.escape(target.dataset.traceKey)}`)?.focus();
    }
    if (action === "open-package") {
      state.packageModal = true;
      state.packageBatchId = target.dataset.batchId;
      state.packageCode = "";
      state.packageError = "";
      render();
      document.querySelector("#package-code")?.focus();
    }
    if (action === "close-package") { state.packageModal = false; state.packageBatchId = null; state.packageError = ""; render(); }
    if (action === "confirm-package") {
      if (state.packageCode.length !== 20) { state.packageError = "请输入20位追溯码"; render(); return; }
      const empty = traceSlots().filter((slot) =>
        slot.batch.id === state.packageBatchId && (state.traceCodes[slot.key] || "").length < 20
      );
      if (empty.length < 2) { state.packageError = "剩余可录入条码数量不够"; render(); return; }
      const children = ["69012345678123456001", "69012345678123456002"];
      const existing = traceSlots().filter((slot) => slot.batch.id === state.packageBatchId)
        .map((slot) => state.traceCodes[slot.key] || "");
      if (children.some((code) => existing.includes(code))) { state.packageError = "请勿录入相同追溯码"; render(); return; }
      state.traceCodes[empty[0].key] = children[0];
      state.traceCodes[empty[1].key] = children[1];
      state.packageModal = false;
      state.packageBatchId = null;
      state.packageCode = "";
      state.packageError = "";
      render();
      focusSmallestUnfinished();
    }
    if (action === "confirm-trace") {
      if (traceSlots().some((slot) => (state.traceCodes[slot.key] || "").length !== 20)) {
        state.traceError = "每条追溯码必须完整录入20位"; render(); return;
      }
      const error = eligibilityError(currentTask().product);
      if (error) { state.traceError = error; render(); return; }
      state.traceError = "";
      startProcessing("batch");
    }
    if (action === "ticket-tag") {
      const tag = target.dataset.tag;
      state.ticketTags = state.ticketTags.includes(tag)
        ? state.ticketTags.filter((item) => item !== tag) : [...state.ticketTags, tag];
      render();
    }
    if (action === "ticket-photo") { state.ticketPhoto = !state.ticketPhoto; render(); }
    if (action === "submit-ticket") {
      state.ticketSubmitted = true;
      state.modal = null;
      state.currentTaskId = null;
      render();
    }
  });

  app.addEventListener("input", (event) => {
    const target = event.target;
    const action = target.dataset.action;
    if (action === "storage-change") state.selectedStorage = target.value;
    if (action === "batch-field") {
      const batch = state.batches.find((item) => item.id === target.dataset.batchId);
      if (batch) batch[target.dataset.field] = target.value;
      state.batchError = "";
    }
    if (action === "trace-input") manualTrace(target);
    if (action === "package-input") {
      state.packageCode = target.value.replace(/\D/g, "").slice(0, 20);
      state.packageError = "";
      render();
      document.querySelector("#package-code")?.focus();
    }
    if (action === "ticket-description") state.ticketDescription = target.value;
    if (action === "ticket-type") state.ticketType = target.value;
  });

  window.__P1_DEMO__ = {
    getState: () => clone(state),
    reset: () => { clearTimeout(processingTimer); state = clone(initialState); render(); },
    fixture: clone(fixture),
    scanTrace,
    setCurrentTaskEligibility: (active, drugId) => {
      const task = currentTask();
      if (!task) return false;
      task.product.active = Boolean(active);
      task.product.drugId = String(drugId || "");
      return true;
    }
  };

  render();
})();
