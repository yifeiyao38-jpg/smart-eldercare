/* views_alerts.js —— 预警中心（专业版） */

function renderAlerts(container){
  var u = AppState.user;
  var canHandle = u.role === "medical_staff";

  container.innerHTML =
    '<div id="alertStatsRow" class="row g-2 mb-3"></div>' +
    '<div class="row g-3 mb-3">' +
      '<div class="col-lg-7"><div class="card card-dash"><div class="card-body">' +
        '<h6 class="card-subtitle mb-2 text-secondary" style="font-size:.8rem;">近 7 日预警趋势<span class="text-secondary ms-2" style="font-weight:400;font-size:.72rem;">悬浮可看详情</span></h6>' +
        '<div id="alertTrendChart" style="height:200px;width:100%;"></div>' +
      '</div></div></div>' +
      '<div class="col-lg-5"><div class="card card-dash"><div class="card-body">' +
        '<h6 class="card-subtitle mb-2 text-secondary" style="font-size:.8rem;">预警类型分布</h6>' +
        '<div id="alertTypePie" style="height:200px;width:100%;"></div>' +
      '</div></div></div>' +
    '</div>' +
    '<div class="card card-dash"><div class="card-body">' +
    '<div class="table-toolbar">' +
      '<select id="alertStatusFilter" class="form-select form-select-sm" style="width:auto;min-width:140px;">' +
        '<option value="">全部状态</option>' +
        '<option value="待处理" selected>待处理</option>' +
        '<option value="已响应">已响应</option>' +
        '<option value="误报">误报</option>' +
      '</select>' +
      '<input class="form-control form-control-sm" style="max-width:180px;margin-left:auto;" id="alertSearch" placeholder="搜索老人姓名...">' +
      '<span class="text-secondary" style="font-size:.75rem;">每 8 秒自动刷新</span>' +
    '</div>' +
    '<div id="alertsTableWrap"><div class="empty-state">加载中...</div></div>' +
    '</div></div>';

  function load(){
    var status = document.getElementById("alertStatusFilter").value;
    var url = "/api/alerts" + (status ? "?status=" + encodeURIComponent(status) : "");
    Promise.all([
      Api.get(url),
      Api.get("/api/alerts").catch(function(){ return []; }),
    ]).then(function(res){
      var rows = res[0], allAlerts = res[1];
      var q = (document.getElementById("alertSearch")||{}).value || "";
      if (q) {
        q = q.trim().toLowerCase();
        rows = rows.filter(function(a){ return a.elderly_name && a.elderly_name.toLowerCase().indexOf(q) >= 0; });
      }
      renderAlertsTable(rows, canHandle);

      // 统计卡片
      var nTotal = allAlerts.length;
      var nPending = allAlerts.filter(function(a){return a.status==="待处理";}).length;
      var nHandled = allAlerts.filter(function(a){return a.status==="已响应";}).length;
      var nFalse = allAlerts.filter(function(a){return a.false_alarm;}).length;
      var durations = allAlerts.filter(function(a){return a.response_duration != null && a.response_duration > 0;}).map(function(a){return a.response_duration;});
      var avgTime = durations.length ? Math.round(durations.reduce(function(a,b){return a+b;},0)/durations.length) : 0;
      var handleRate = nTotal ? Math.round((nHandled+nFalse)/nTotal*100) : 0;
      var falseRate = (nHandled+nFalse) ? Math.round(nFalse/(nHandled+nFalse)*100) : 0;

      var statsRow = document.getElementById("alertStatsRow");
      if (statsRow) statsRow.innerHTML =
        '<div class="col"><div class="card card-dash"><div class="card-body text-center py-2">' +
          '<div class="text-secondary" style="font-size:.68rem;">总预警</div><div style="font-size:1.25rem;font-weight:700;">' + nTotal + '</div></div></div></div>' +
        '<div class="col"><div class="card card-dash"><div class="card-body text-center py-2">' +
          '<div class="text-secondary" style="font-size:.68rem;">待处理</div><div style="font-size:1.25rem;font-weight:700;color:' + (nPending>0?'#dc3545':'#198754') + ';">' + nPending + '</div></div></div></div>' +
        '<div class="col"><div class="card card-dash"><div class="card-body text-center py-2">' +
          '<div class="text-secondary" style="font-size:.68rem;">处置率</div><div style="font-size:1.25rem;font-weight:700;">' + handleRate + '%</div></div></div></div>' +
        '<div class="col"><div class="card card-dash"><div class="card-body text-center py-2">' +
          '<div class="text-secondary" style="font-size:.68rem;">误报率</div><div style="font-size:1.25rem;font-weight:700;">' + falseRate + '%</div></div></div></div>' +
        '<div class="col"><div class="card card-dash"><div class="card-body text-center py-2">' +
          '<div class="text-secondary" style="font-size:.68rem;">平均响应</div><div style="font-size:1.25rem;font-weight:700;">' + (avgTime<60 ? avgTime+'秒' : Math.round(avgTime/60)+'分') + '</div></div></div></div>' +
        '<div class="col"><div class="card card-dash"><div class="card-body text-center py-2">' +
          '<div class="text-secondary" style="font-size:.68rem;">已处置</div><div style="font-size:1.25rem;font-weight:700;">' + (nHandled+nFalse) + '</div></div></div></div>';

      // 渲染图表
      renderAlertTrend("alertTrendChart", allAlerts);
      renderAlertTypePie("alertTypePie", allAlerts);
    }).catch(function(e){
      var wrap = document.getElementById("alertsTableWrap");
      if (wrap) wrap.innerHTML = emptyState(e.message);
    });
  }

  document.getElementById("alertStatusFilter").addEventListener("change", load);
  document.getElementById("alertSearch").addEventListener("input", function(){
    // 简单降抖
    clearTimeout(window._alertSearchTimer);
    window._alertSearchTimer = setTimeout(load, 300);
  });
  load();
  AppState.activeInterval = setInterval(load, 8000);
}

function renderAlertsTable(rows, canHandle){
  var wrap = document.getElementById("alertsTableWrap");
  if (!wrap) return;
  if (rows.length === 0) { wrap.innerHTML = emptyState("没有符合条件的预警记录"); return; }
  var html = '<div class="table-responsive"><table class="table table-hover table-striped table-sm align-middle mb-0">' +
    '<thead class="table-light"><tr><th>老人</th><th>房间</th><th>护理</th><th>预警类型</th>' +
    '<th>异常描述</th><th>触发时间</th><th>状态</th>' +
    (canHandle ? '<th>操作</th>' : '<th>处置说明</th>') + '</tr></thead><tbody>';
  rows.forEach(function(a){
    var iconMap = {"心率异常":"❤","血氧异常":"🫁","血压异常":"🩺","离床异常":"🛏"};
    html += '<tr><td style="font-weight:500;">' + escapeHtml(a.elderly_name) + '</td><td class="text-secondary" style="font-size:.78rem;">' + escapeHtml(a.room_no) + '</td>' +
      '<td>' + careLevelBadge(a.care_level) + '</td>' +
      '<td><span class="badge bg-danger bg-opacity-10 text-danger">' + (iconMap[a.alert_type]||"") + ' ' + escapeHtml(a.alert_type) + '</span></td>' +
      '<td style="max-width:200px;font-size:.83rem;">' + escapeHtml(a.abnormal_value) + '</td>' +
      '<td class="text-secondary" style="font-size:.8rem;">' + fmtTime(a.trigger_time) + '</td><td>' + alertStatusBadge(a.status) + '</td>';
    if (canHandle) {
      html += '<td>' + (a.status === "待处理"
        ? '<button class="btn btn-sm btn-outline-danger" data-handle="' + a.id + '"><i class="bi bi-check2 me-1"></i>处置</button>'
        : '<span class="text-secondary" style="font-size:.78rem;">' + alertStatusBadge(a.status) + '</span>') + '</td>';
    } else {
      html += '<td class="text-secondary" style="font-size:.78rem;">' + escapeHtml(a.handle_desc || "—") + '</td>';
    }
    html += '</tr>';
  });
  html += '</tbody></table></div>';
  wrap.innerHTML = html;

  if (canHandle) {
    wrap.querySelectorAll("[data-handle]").forEach(function(btn){
      btn.addEventListener("click", function(){ openHandleModal(btn.dataset.handle); });
    });
  }
}

function openHandleModal(alertId){
  var bodyHtml = '<div class="form-error"></div><div class="form-grid">' +
    '<div class="full"><label class="form-label" style="font-size:.82rem;">处置描述</label>' +
    '<textarea class="form-control form-control-sm" id="handleDesc" rows="3" placeholder="例如：已到场查看，老人情况稳定，已安抚..."></textarea></div>' +
    '<div class="full"><div class="form-check">' +
    '<input class="form-check-input" type="checkbox" id="handleFalseAlarm">' +
    '<label class="form-check-label" style="font-size:.85rem;" for="handleFalseAlarm">标记为误报（设备误差/无实际异常）</label></div>' +
    '</div></div>';
  Modal.open("处置预警 #" + alertId, bodyHtml, [
    {label:"取消", cls:"btn-ghost", onClick: Modal.close},
    {label:"提交处置", cls:"btn-primary", onClick: function(){
      var data = {
        handle_desc: document.getElementById("handleDesc").value.trim(),
        false_alarm: document.getElementById("handleFalseAlarm").checked,
      };
      Api.post("/api/alerts/" + alertId + "/handle", data).then(function(){
        Modal.close();
        showToast("预警已处置 ✓", "success");
        var wrap = document.getElementById("alertsTableWrap");
        if (wrap) { var sel = document.getElementById("alertStatusFilter"); if (sel) sel.dispatchEvent(new Event("change")); }
      }).catch(function(e){ Modal.showFormError(e.message); });
    }},
  ]);
}
