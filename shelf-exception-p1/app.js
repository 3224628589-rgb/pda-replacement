(() => {
  "use strict";

  const app = document.querySelector("#app");
  const deepClone = (value) => JSON.parse(JSON.stringify(value));

  const fixture = {
    orderNo: "CG260824018",
    remainingQty: 4,
    product: {
      code: "80000001",
      name: "999感冒灵颗粒",
      spec: "9g×10袋",
      approvalNo: "国药准字Z44021940",
      barcode: "6901339910327",
      manufacturer: "华润三九医药股份有限公司",
      prescription: "非处方药",
      storage: "常温",
      batchNo: "20241101",
      productionDate: "2024-11-01",
      expiryDate: "2026-10-31",
      location: "A01-01-02-01"
    },
    candidates: [
      {
        id: "candidate-valid",
        code: "80004123",
        name: "感冒灵颗粒",
        spec: "10g×9袋",
        approvalNo: "国药准字Z44020622",
        barcode: "6901070392017",
        manufacturer: "广州白云山和记黄埔中药有限公司",
        prescription: "非处方药",
        storage: "常温",
        active: true,
        drugId: "DRG-520184"
      },
      {
        id: "candidate-stale",
        code: "80007821",
        name: "复方感冒灵颗粒",
        spec: "14g×9袋",
        approvalNo: "国药准字Z44022068",
        barcode: "6901285391126",
        manufacturer: "广东一方制药有限公司",
        prescription: "非处方药",
        storage: "常温",
        active: false,
        drugId: ""
      }
    ]
  };

  const initialState = {
    modal: null,
    issueType: null,
    replacementStep: "select",
    selectedCandidateId: null,
    selectedStorage: fixture.product.storage,
    replacementError: "",
    pipelineStep: 0,
    pipelineMode: null,
    busy: false,
    product: deepClone(fixture.product),
    replacedFrom: null,
    refreshTime: null,
    generatedDocs: [],
    batches: [{ id: "batch-1", batchNo: fixture.product.batchNo, productionDate: fixture.product.productionDate, expiryDate: fixture.product.expiryDate, qty: fixture.remainingQty }],
    batchError: "",
    traceCodes: {},
    traceError: "",
    packageModal: false,
    packageBatchId: null,
    packageCode: "",
    packageError: "",
    ticketType: "找不到上架任务",
    ticketTags: [],
    ticketDescription: "",
    ticketPhoto: false,
    ticketSubmitted: false,
    toast: ""
  };

  let state = deepClone(initialState);
  let pipelineTimer = null;
  let toastTimer = null;

  const escapeHtml = (value = "") => String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

  const selectedCandidate = () => fixture.candidates.find(item => item.id === state.selectedCandidateId) || null;
  const isMixedBatch = () => state.batches.length > 1;
  const batchSum = () => state.batches.reduce((sum, batch) => sum + (Number(batch.qty) || 0), 0);
  const traceSlots = () => state.batches.flatMap(batch => Array.from({ length: Number(batch.qty) || 0 }, (_, index) => ({ key: `${batch.id}-${index}`, batch })));

  function toast(message) {
    state.toast = message;
    render();
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      state.toast = "";
      render();
    }, 1800);
  }

  function currentProductHero() {
    const p = state.product;
    return `
      <div class="product-hero" data-region="current-product">
        <p class="eyebrow">当前商品资料 · 剩余可上架 ${fixture.remainingQty}</p>
        <strong>【${escapeHtml(p.code)}】${escapeHtml(p.name)} ${escapeHtml(p.spec)}</strong>
        <p>${escapeHtml(p.manufacturer)}<br>${escapeHtml(p.approvalNo)} · ${escapeHtml(p.barcode)}<br>处方分类：${escapeHtml(p.prescription)}<br>批号 ${escapeHtml(p.batchNo)} · 效期 ${escapeHtml(p.expiryDate)}</p>
      </div>`;
  }

  function renderProductCard() {
    const p = state.product;
    const updated = Boolean(state.refreshTime);
    return `
      <article class="product-card ${updated ? "is-updated" : ""}" data-product-id="shelf-task-7295">
        <p class="alert-title">${updated ? "异常已处理，可继续上架" : "新商品待上架"}</p>
        <h2>${escapeHtml(p.name)}｜${escapeHtml(p.code)}</h2>
        <div class="tag-row">
          <span class="tag">批号：${escapeHtml(p.batchNo)}</span>
          <span class="tag gray">规格：${escapeHtml(p.spec)}</span>
          <span class="tag green">${escapeHtml(p.prescription)}</span>
        </div>
        <button class="btn btn-primary btn-mini card-action" data-action="open-exception" ${state.busy ? "disabled" : ""}>${updated ? "再报异常" : "提异常"}</button>
        <dl class="details">
          <dt>推荐货位</dt><dd>${escapeHtml(p.location)}</dd>
          <dt>生产企业</dt><dd>${escapeHtml(p.manufacturer)}</dd>
          <dt>存储分类</dt><dd>${escapeHtml(p.storage)}</dd>
          <dt>生产日期</dt><dd>${escapeHtml(p.productionDate)}</dd>
          <dt>有效期至</dt><dd>${escapeHtml(p.expiryDate)}</dd>
        </dl>
        ${state.replacedFrom ? `<p class="card-note">已由【${escapeHtml(state.replacedFrom.code)}】${escapeHtml(state.replacedFrom.name)} 替换，单据流已补足</p>` : ""}
      </article>`;
  }

  function renderList() {
    return `
      <main class="device" data-screen-id="shelf-list">
        <header class="topbar">
          <div class="brandline"><span class="brand">药师帮 · PDA 上架</span><span class="order-no">${fixture.orderNo}</span></div>
          <nav class="tabs" aria-label="上架任务状态">
            <button class="tab" aria-selected="true">待上架</button>
            <button class="tab" aria-selected="false" data-action="tab-placeholder">待分拣</button>
            <button class="tab" aria-selected="false" data-action="tab-placeholder">已取消</button>
            <button class="tab" aria-selected="false" data-action="tab-placeholder">待采退</button>
          </nav>
        </header>
        <section class="task-list" aria-label="待上架商品列表">
          ${renderProductCard()}
          <article class="product-card" data-product-id="shelf-task-7301">
            <p class="alert-title">商品分类异常，请检查</p>
            <h2>阿莫西林胶囊｜80001296</h2>
            <div class="tag-row"><span class="tag">批号：240726</span><span class="tag gray">规格：0.25g×24粒</span></div>
            <button class="btn btn-primary btn-mini card-action" data-action="open-exception">提异常</button>
            <p class="help">推荐货位 B03-02-01-04 · 剩余可上架 2</p>
          </article>
          <article class="product-card" data-product-id="shelf-task-7314">
            <p class="normal-title">处方分类：内服 OTC</p>
            <h2>布洛芬缓释胶囊｜80003145</h2>
            <div class="tag-row"><span class="tag">批号：241105</span><span class="tag gray">规格：0.3g×20粒</span></div>
            <button class="btn btn-primary btn-mini card-action" data-action="open-exception">提异常</button>
            <p class="help">推荐货位 A01-01-02-01 · 剩余可上架 1</p>
          </article>
        </section>
        ${renderModal()}
        ${state.toast ? `<div class="toast" role="status">${escapeHtml(state.toast)}</div>` : ""}
      </main>`;
  }

  function renderIssueMenu() {
    return `
      ${sheetHeader("你发现的异常是？")}
      <div class="sheet-body">
        ${currentProductHero()}
        <div class="issue-list" data-region="issue-options">
          <button class="issue-option" data-action="choose-issue" data-issue="location"><strong>推荐货位有问题，点击这里</strong><span>发现推荐至存储 / 处方分类不匹配的货位上架</span></button>
          <button class="issue-option" data-action="choose-issue" data-issue="product"><strong>商品资料有问题，点击这里</strong><span>发现品牌、通用名、规格、准字、条码错误</span></button>
          <button class="issue-option" data-action="choose-issue" data-issue="batch"><strong>批次信息有问题，点击这里</strong><span>发现批号、效期、产期、数量错误</span></button>
          <button class="issue-option" data-action="choose-issue" data-issue="ticket"><strong>其他异常提工单</strong><span>上述路径都无法解决问题时，提报工单反馈</span></button>
        </div>
      </div>`;
  }

  function sheetHeader(title, backAction = "") {
    return `<header class="sheet-header">
      ${backAction ? `<button class="icon-btn" data-action="${backAction}" aria-label="返回">‹</button>` : ""}
      <h2>${escapeHtml(title)}</h2>
      <button class="icon-btn" data-action="close-modal" aria-label="关闭">×</button>
    </header>`;
  }

  function renderReplacement() {
    if (state.replacementStep === "confirm") return renderReplacementConfirm();
    if (state.replacementStep === "pipeline") return renderPipeline();
    if (state.replacementStep === "result") return renderReplacementResult();
    const location = state.issueType === "location";
    return `
      ${sheetHeader(location ? "推荐货位错误修正" : "商品资料错误修正", "back-to-issues")}
      <div class="sheet-body" data-screen-id="replacement-select">
        ${currentProductHero()}
        ${location ? `<div class="field"><label for="storage-category">存储分类</label><select class="control" id="storage-category" data-action="storage-change"><option value="常温" ${state.selectedStorage === "常温" ? "selected" : ""}>常温</option><option value="阴凉" ${state.selectedStorage === "阴凉" ? "selected" : ""}>阴凉</option><option value="冷藏" ${state.selectedStorage === "冷藏" ? "selected" : ""}>冷藏</option></select><p class="help warning">若处方分类错误，请选择正确商品替换上架；无合适选择时返回提工单。</p></div>` : `<p class="help warning">请选择与手上实物完全一致的商品；无合适选择时返回提工单。</p>`}
        <div class="field"><span class="field-label">可替换商品（最多选 1 个）</span>
          <div class="candidate-list">
            ${fixture.candidates.map(candidate => `<button class="candidate ${state.selectedCandidateId === candidate.id ? "selected" : ""}" data-action="select-candidate" data-candidate-id="${candidate.id}" aria-pressed="${state.selectedCandidateId === candidate.id}"><span class="radio" aria-hidden="true"></span><span><strong>【${candidate.code}】${candidate.name} ${candidate.spec}</strong><p>${candidate.manufacturer}<br>${candidate.approvalNo} · ${candidate.prescription}</p>${candidate.active ? "" : `<p class="risk">演示异常分支：该资料状态可能已变化</p>`}</span></button>`).join("")}
          </div>
        </div>
        ${state.replacementError ? `<p class="error" role="alert">${escapeHtml(state.replacementError)}</p>` : ""}
        <div class="button-row"><button class="btn btn-secondary" data-action="back-to-issues">返回上一步</button><button class="btn btn-primary" data-action="replacement-next">确定</button></div>
      </div>`;
  }

  function renderReplacementConfirm() {
    const candidate = selectedCandidate();
    return `
      ${sheetHeader("继续替换？", "replacement-back")}
      <div class="sheet-body" data-screen-id="replacement-confirm">
        <p class="help warning">确认替换商品上架？请核实替换后商品与手上的实物完全一致。</p>
        <div class="compare">
          <div class="compare-card before"><small>替换前商品资料</small><strong>【${state.product.code}】${state.product.name} ${state.product.spec}</strong></div>
          <div class="compare-card after"><small>替换后商品资料</small><strong>【${candidate.code}】${candidate.name} ${candidate.spec}</strong></div>
        </div>
        ${state.issueType === "location" ? `<p class="success">同时将存储分类更正为「${escapeHtml(state.selectedStorage)}」，完成后刷新推荐货位。</p>` : ""}
        ${state.replacementError ? `<p class="error" role="alert">${escapeHtml(state.replacementError)}</p>` : ""}
        <div class="button-row"><button class="btn btn-secondary" data-action="replacement-back">返回上一步</button><button class="btn btn-primary" data-action="confirm-replacement" ${state.busy ? "disabled" : ""}>${state.busy ? "校验中…" : "确定替换"}</button></div>
      </div>`;
  }

  function renderPipeline() {
    const steps = [
      ["校验商品准入", "状态、drugid 与上架前提"],
      ["生成采退单", `采退批次 angle_id · 数量 ${fixture.remainingQty}`],
      ["生成采购单", "继承原采购头及原入库行信息"],
      ["提交一键入库", "自动完成掌店易入库"],
      ["刷新上架任务", "重新搜索并刷新推荐货位"]
    ];
    return `
      ${sheetHeader("系统自动补足单据流")}
      <div class="sheet-body" data-screen-id="document-pipeline" aria-busy="true">
        <p class="help">处理期间请勿重复提交或退出，本页会自动刷新结果。</p>
        <div class="pipeline">${steps.map((step, index) => `<div class="pipeline-row ${index < state.pipelineStep ? "done" : index === state.pipelineStep ? "current" : ""}"><span class="step-dot">${index < state.pipelineStep ? "✓" : index + 1}</span><div><strong>${step[0]}</strong><span>${step[1]}</span></div><span>${index < state.pipelineStep ? "完成" : index === state.pipelineStep ? "处理中" : "等待"}</span></div>`).join("")}</div>
        <button class="btn btn-secondary" disabled style="width:100%">处理中，已锁定重复操作</button>
      </div>`;
  }

  function renderReplacementResult() {
    const candidate = selectedCandidate();
    return `
      ${sheetHeader("替换完成")}
      <div class="sheet-body" data-screen-id="replacement-result">
        <p class="success">商品已替换，掌店易采退 → 采购 → 一键入库单据流已补足，上架任务已刷新。</p>
        <div class="compare-card after"><small>当前上架商品</small><strong>【${candidate.code}】${candidate.name} ${candidate.spec}</strong></div>
        <div class="pipeline">${state.generatedDocs.map((doc, index) => `<div class="pipeline-row done"><span class="step-dot">✓</span><div><strong>${escapeHtml(doc.type)}</strong><span>${escapeHtml(doc.no)}</span></div><span>已生成</span></div>`).join("")}</div>
        <div class="button-row single"><button class="btn btn-primary" data-action="finish-replacement">返回待上架列表</button></div>
      </div>`;
  }

  function renderBatch() {
    if (state.replacementStep === "trace") return renderTraceCodes();
    if (state.replacementStep === "pipeline") return renderPipeline();
    if (state.replacementStep === "batch-result") return renderBatchResult();
    return `
      ${sheetHeader("批次信息错误修正", "back-to-issues")}
      <div class="sheet-body" data-screen-id="batch-editor">
        ${currentProductHero()}
        <p class="help warning">请如实填写实物的批号、效期、产期${isMixedBatch() ? "及每批数量" : ""}。</p>
        <div class="batch-list">${state.batches.map((batch, index) => renderBatchCard(batch, index)).join("")}</div>
        <button class="btn btn-secondary" data-action="add-batch" style="width:100%;margin-top:10px">＋ 新增批次入库上架</button>
        <div class="sumline"><span>${isMixedBatch() ? "批次数量合计" : "当前为单批入库"}</span><strong>${isMixedBatch() ? `${batchSum()} / ${fixture.remainingQty}` : `剩余 ${fixture.remainingQty}`}</strong></div>
        ${state.batchError ? `<p class="error" role="alert">${escapeHtml(state.batchError)}</p>` : ""}
        <div class="button-row"><button class="btn btn-secondary" data-action="back-to-issues">返回上一步</button><button class="btn btn-primary" data-action="confirm-batches">确定</button></div>
      </div>`;
  }

  function renderBatchCard(batch, index) {
    return `<section class="batch-card" data-batch-id="${batch.id}">
      <div class="batch-head"><strong>批次 ${index + 1}</strong>${index > 0 ? `<button class="btn-link" data-action="remove-batch" data-batch-id="${batch.id}">删除</button>` : ""}</div>
      <div class="batch-grid">
        ${isMixedBatch() ? `<div><label for="qty-${batch.id}">数量</label><input class="control" id="qty-${batch.id}" type="number" min="1" max="${fixture.remainingQty}" value="${batch.qty}" data-action="batch-field" data-field="qty" data-batch-id="${batch.id}"></div>` : ""}
        <div class="${isMixedBatch() ? "" : "wide"}"><label for="no-${batch.id}">批号</label><input class="control" id="no-${batch.id}" value="${escapeHtml(batch.batchNo)}" data-action="batch-field" data-field="batchNo" data-batch-id="${batch.id}"></div>
        <div><label for="expiry-${batch.id}">效期</label><input class="control" id="expiry-${batch.id}" type="date" value="${batch.expiryDate}" data-action="batch-field" data-field="expiryDate" data-batch-id="${batch.id}"></div>
        <div><label for="production-${batch.id}">产期</label><input class="control" id="production-${batch.id}" type="date" value="${batch.productionDate}" data-action="batch-field" data-field="productionDate" data-batch-id="${batch.id}"></div>
      </div>
    </section>`;
  }

  function renderTraceCodes() {
    const slots = traceSlots();
    return `
      ${sheetHeader("补充追溯码", "trace-back")}
      <div class="sheet-body" data-screen-id="trace-code-editor">
        <p class="help warning">混批入库需按批次数量补足追溯码。追溯码必须为 20 位，输入满 20 位会自动跳到下一行。</p>
        ${state.batches.map((batch, batchIndex) => {
          const own = slots.filter(slot => slot.batch.id === batch.id);
          return `<section class="trace-group" data-batch-id="${batch.id}"><div class="trace-title"><strong>批次 ${batchIndex + 1} · ${escapeHtml(batch.batchNo)}</strong><span>${batch.qty} 个码</span></div>${own.map((slot, index) => { const value = state.traceCodes[slot.key] || ""; return `<div class="trace-row"><span>${index + 1}</span><label class="sr-only" for="trace-${slot.key}">批次 ${batchIndex + 1} 追溯码 ${index + 1}</label><input id="trace-${slot.key}" class="trace-input ${value.length === 20 ? "valid" : ""}" maxlength="20" inputmode="numeric" autocomplete="off" value="${escapeHtml(value)}" data-action="trace-input" data-trace-key="${slot.key}"><button class="clear-btn" data-action="clear-code" data-trace-key="${slot.key}" aria-label="清空追溯码">清空</button></div>`; }).join("")}<button class="btn btn-secondary package-btn" data-action="open-package" data-batch-id="${batch.id}">录入大中包装码</button></section>`;
        }).join("")}
        ${state.traceError ? `<p class="error" role="alert">${escapeHtml(state.traceError)}</p>` : ""}
        <div class="button-row"><button class="btn btn-secondary" data-action="trace-back">返回上一步</button><button class="btn btn-primary" data-action="confirm-trace">确定</button></div>
        ${state.packageModal ? renderPackageModal() : ""}
      </div>`;
  }

  function renderPackageModal() {
    const batchIndex = state.batches.findIndex(batch => batch.id === state.packageBatchId);
    return `<div class="scrim" data-layer="package-dialog"><section class="sheet" role="dialog" aria-modal="true" aria-labelledby="package-title" style="max-width:390px"><header class="sheet-header"><h2 id="package-title">批次 ${batchIndex + 1} · 录入大中包装码</h2><button class="icon-btn" data-action="close-package" aria-label="关闭">×</button></header><div class="sheet-body"><p class="help">系统将大中包装码上传至码上放心，获取的小包装追溯码仅填入当前批次。</p><div class="field"><label for="package-code">大中包装追溯码</label><input class="control" id="package-code" maxlength="20" inputmode="numeric" value="${escapeHtml(state.packageCode)}" data-action="package-input" placeholder="请输入 20 位追溯码"></div>${state.packageError ? `<p class="error" role="alert">${escapeHtml(state.packageError)}</p>` : ""}<div class="button-row"><button class="btn btn-secondary" data-action="close-package">取消</button><button class="btn btn-primary" data-action="confirm-package">确定</button></div></div></section></div>`;
  }

  function renderBatchResult() {
    return `
      ${sheetHeader("批次修正完成")}
      <div class="sheet-body" data-screen-id="batch-result">
        <p class="success">批次信息已更新，掌店易单据流已补足，上架任务已按最新批次刷新。</p>
        ${state.batches.map((batch, index) => `<div class="compare-card ${index ? "after" : "before"}" style="margin-bottom:8px"><small>批次 ${index + 1} · 数量 ${batch.qty}</small><strong>${escapeHtml(batch.batchNo)}｜${escapeHtml(batch.productionDate)} → ${escapeHtml(batch.expiryDate)}</strong></div>`).join("")}
        <div class="button-row single"><button class="btn btn-primary" data-action="finish-batch">返回待上架列表</button></div>
      </div>`;
  }

  function renderTicket() {
    if (state.ticketSubmitted) {
      return `${sheetHeader("工单已提交")}<div class="sheet-body" data-screen-id="ticket-result"><p class="success">异常工单 WO260824031 已提交，已关联采购单 ${fixture.orderNo} 与当前上架任务。</p><div class="button-row single"><button class="btn btn-primary" data-action="finish-ticket">返回待上架列表</button></div></div>`;
    }
    const tags = ["名称错了", "规格错了", "准字错了", "厂家错了", "实物是 OTC"];
    return `
      ${sheetHeader("异常提报", "back-to-issues")}
      <div class="sheet-body" data-screen-id="ticket-form">
        <div class="field"><label for="ticket-type">异常类型</label><select class="control" id="ticket-type" data-action="ticket-type"><option>找不到上架任务</option><option>商品资料异常</option><option>推荐货位异常</option><option>其他</option></select><p class="help">实物和美团、采购信息不一致时，优先提报与采购单不一致。</p></div>
        <div class="field"><span class="field-label">快捷描述</span><div class="chips">${tags.map(tag => `<button class="chip ${state.ticketTags.includes(tag) ? "active" : ""}" data-action="ticket-tag" data-tag="${tag}">${tag}</button>`).join("")}</div></div>
        <div class="field"><label for="ticket-description">异常描述</label><textarea class="control" id="ticket-description" data-action="ticket-description" placeholder="请简要描述异常场景">${escapeHtml(state.ticketDescription)}</textarea></div>
        <div class="field"><span class="field-label">拍照上传</span><button class="photo-slot" data-action="ticket-photo" style="width:100%">${state.ticketPhoto ? "已添加 1 张演示照片 · 点击移除" : "＋ 点击拍照上传"}</button></div>
        <div class="button-row"><button class="btn btn-secondary" data-action="back-to-issues">返回上一步</button><button class="btn btn-primary" data-action="submit-ticket">确定</button></div>
      </div>`;
  }

  function renderModal() {
    if (!state.modal) return "";
    let content = "";
    if (state.modal === "issues") content = renderIssueMenu();
    if (state.modal === "replacement") content = renderReplacement();
    if (state.modal === "batch") content = renderBatch();
    if (state.modal === "ticket") content = renderTicket();
    return `<div class="scrim" data-layer="main-dialog"><section class="sheet" role="dialog" aria-modal="true">${content}</section></div>`;
  }

  function render() {
    app.innerHTML = renderList();
  }

  function openIssues() {
    if (state.busy) return;
    state.modal = "issues";
    state.issueType = null;
    state.replacementStep = "select";
    state.replacementError = "";
    render();
  }

  function startPipeline(mode) {
    state.pipelineMode = mode;
    state.replacementStep = "pipeline";
    state.pipelineStep = 0;
    state.busy = true;
    render();
    clearInterval(pipelineTimer);
    pipelineTimer = setInterval(() => {
      state.pipelineStep += 1;
      if (state.pipelineStep >= 5) {
        clearInterval(pipelineTimer);
        state.busy = false;
        state.generatedDocs = [
          { type: "采退单", no: `CT${Date.now().toString().slice(-8)}` },
          { type: "采购单", no: `CG${Date.now().toString().slice(-8)}` },
          { type: "入库单", no: `RK${Date.now().toString().slice(-8)}` }
        ];
        if (mode === "replacement") applyReplacementResult();
        else applyBatchResult();
        return;
      }
      render();
    }, 420);
  }

  function applyReplacementResult() {
    const candidate = selectedCandidate();
    state.replacedFrom = deepClone(state.product);
    state.product = { ...state.product, ...deepClone(candidate), location: state.issueType === "location" ? "A01-02-03-01" : state.product.location, storage: state.selectedStorage, batchNo: state.product.batchNo, productionDate: state.product.productionDate, expiryDate: state.product.expiryDate };
    state.refreshTime = new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
    state.replacementStep = "result";
    render();
  }

  function applyBatchResult() {
    const first = state.batches[0];
    state.product.batchNo = state.batches.length > 1 ? `${first.batchNo} 等 ${state.batches.length} 批` : first.batchNo;
    state.product.productionDate = first.productionDate;
    state.product.expiryDate = first.expiryDate;
    state.refreshTime = new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
    state.replacementStep = "batch-result";
    render();
  }

  function handleTraceInput(input) {
    const key = input.dataset.traceKey;
    let value = input.value.replace(/\D/g, "").slice(0, 20);
    const currentBatchId = traceSlots().find(slot => slot.key === key)?.batch.id;
    const duplicate = traceSlots().some(slot => slot.key !== key && slot.batch.id === currentBatchId && (state.traceCodes[slot.key] || "") === value && value.length === 20);
    if (value.length === 20 && duplicate) {
      value = value.slice(0, 19);
      state.traceError = "请勿录入相同追溯码";
    } else {
      state.traceError = "";
    }
    state.traceCodes[key] = value;
    render();
    if (value.length === 20) {
      const keys = traceSlots().map(slot => slot.key);
      const nextKey = keys.slice(keys.indexOf(key) + 1).find(candidateKey => (state.traceCodes[candidateKey] || "").length < 20);
      if (nextKey) document.querySelector(`#trace-${CSS.escape(nextKey)}`)?.focus();
    } else {
      document.querySelector(`#trace-${CSS.escape(key)}`)?.focus();
    }
  }

  app.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    const action = target.dataset.action;

    if (action === "open-exception") openIssues();
    if (action === "close-modal") { if (!state.busy) { state.modal = null; state.packageModal = false; state.packageBatchId = null; render(); } }
    if (action === "back-to-issues") { state.modal = "issues"; state.replacementStep = "select"; state.batchError = ""; state.replacementError = ""; render(); }
    if (action === "choose-issue") {
      state.issueType = target.dataset.issue;
      state.replacementStep = "select";
      if (state.issueType === "location" || state.issueType === "product") state.modal = "replacement";
      if (state.issueType === "batch") state.modal = "batch";
      if (state.issueType === "ticket") state.modal = "ticket";
      render();
    }
    if (action === "select-candidate") { state.selectedCandidateId = target.dataset.candidateId; state.replacementError = ""; render(); }
    if (action === "replacement-next") {
      if (!selectedCandidate()) { state.replacementError = "请先选择一个与实物一致的可替换商品"; render(); return; }
      state.replacementError = "";
      state.replacementStep = "confirm";
      render();
    }
    if (action === "replacement-back") { state.replacementStep = "select"; state.replacementError = ""; render(); }
    if (action === "confirm-replacement") {
      const candidate = selectedCandidate();
      if (!candidate?.active || !candidate?.drugId) {
        state.replacementError = "该商品不满足替换前提，请提报工单说明异常";
        render();
        return;
      }
      startPipeline("replacement");
    }
    if (action === "finish-replacement") { state.modal = null; state.replacementStep = "select"; render(); }
    if (action === "add-batch") {
      if (state.batches.length >= 3) { state.batchError = "演示最多支持 3 个批次"; render(); return; }
      if (state.batches.length === 1) state.batches[0].qty = 2;
      const next = state.batches.length + 1;
      state.batches.push({ id: `batch-${next}`, batchNo: "", productionDate: "2025-01-10", expiryDate: "2027-01-09", qty: state.batches.length === 1 ? 2 : 1 });
      state.batchError = "";
      render();
    }
    if (action === "remove-batch") {
      state.batches = state.batches.filter(batch => batch.id !== target.dataset.batchId);
      if (state.batches.length === 1) state.batches[0].qty = fixture.remainingQty;
      state.batchError = "";
      render();
    }
    if (action === "confirm-batches") {
      const incomplete = state.batches.some(batch => !batch.batchNo || !batch.productionDate || !batch.expiryDate || (isMixedBatch() && (!Number.isInteger(Number(batch.qty)) || Number(batch.qty) < 1)));
      if (incomplete) { state.batchError = "请完整填写每个批次的批号、效期、产期和数量"; render(); return; }
      if (isMixedBatch() && batchSum() !== fixture.remainingQty) { state.batchError = "批次数量之和必须等于剩余待上架数量，请检查！"; render(); return; }
      state.batchError = "";
      if (isMixedBatch()) { state.replacementStep = "trace"; render(); }
      else startPipeline("batch");
    }
    if (action === "trace-back") { state.replacementStep = "select"; state.traceError = ""; render(); }
    if (action === "clear-code") {
      state.traceCodes[target.dataset.traceKey] = "";
      state.traceError = "";
      render();
      setTimeout(() => document.querySelector(`#trace-${CSS.escape(target.dataset.traceKey)}`)?.focus(), 0);
    }
    if (action === "open-package") { state.packageModal = true; state.packageBatchId = target.dataset.batchId; state.packageCode = ""; state.packageError = ""; render(); setTimeout(() => document.querySelector("#package-code")?.focus(), 0); }
    if (action === "close-package") { state.packageModal = false; state.packageBatchId = null; state.packageError = ""; render(); }
    if (action === "confirm-package") {
      if (state.packageCode.length !== 20) { state.packageError = "请输入 20 位追溯码"; render(); return; }
      const empty = traceSlots().filter(slot => slot.batch.id === state.packageBatchId && (state.traceCodes[slot.key] || "").length < 20);
      if (empty.length < 2) { state.packageError = "剩余可录入条码数量不够"; render(); return; }
      const children = ["69012345678123456001", "69012345678123456002"];
      const currentBatchCodes = traceSlots().filter(slot => slot.batch.id === state.packageBatchId).map(slot => state.traceCodes[slot.key] || "");
      if (children.some(code => currentBatchCodes.includes(code))) { state.packageError = "请勿录入相同追溯码"; render(); return; }
      state.traceCodes[empty[0].key] = children[0];
      state.traceCodes[empty[1].key] = children[1];
      state.packageModal = false;
      state.packageBatchId = null;
      state.packageCode = "";
      state.packageError = "";
      toast("已获取并填入当前批次的 2 个小包装追溯码");
    }
    if (action === "confirm-trace") {
      const incomplete = traceSlots().some(slot => (state.traceCodes[slot.key] || "").length !== 20);
      if (incomplete) { state.traceError = "每条追溯码必须完整录入 20 位"; render(); return; }
      state.traceError = "";
      startPipeline("batch");
    }
    if (action === "finish-batch") { state.modal = null; state.replacementStep = "select"; render(); }
    if (action === "ticket-tag") { const tag = target.dataset.tag; state.ticketTags = state.ticketTags.includes(tag) ? state.ticketTags.filter(item => item !== tag) : [...state.ticketTags, tag]; render(); }
    if (action === "ticket-photo") { state.ticketPhoto = !state.ticketPhoto; render(); }
    if (action === "submit-ticket") {
      if (!state.ticketDescription.trim() && state.ticketTags.length === 0) { toast("请补充异常描述或选择一个快捷描述"); return; }
      state.ticketSubmitted = true;
      render();
    }
    if (action === "finish-ticket") { state.modal = null; render(); }
    if (action === "tab-placeholder") toast("此 P1 Demo 仅演示待上架异常处理");
  });

  app.addEventListener("input", (event) => {
    const target = event.target;
    const action = target.dataset.action;
    if (action === "storage-change") { state.selectedStorage = target.value; }
    if (action === "batch-field") {
      const batch = state.batches.find(item => item.id === target.dataset.batchId);
      if (batch) batch[target.dataset.field] = target.dataset.field === "qty" ? Number(target.value) : target.value;
      state.batchError = "";
    }
    if (action === "trace-input") handleTraceInput(target);
    if (action === "package-input") { state.packageCode = target.value.replace(/\D/g, "").slice(0, 20); state.packageError = ""; }
    if (action === "ticket-description") state.ticketDescription = target.value;
    if (action === "ticket-type") state.ticketType = target.value;
  });

  window.__P1_DEMO__ = {
    getState: () => deepClone(state),
    reset: () => { clearInterval(pipelineTimer); state = deepClone(initialState); render(); },
    fixture: deepClone(fixture)
  };

  render();
})();
