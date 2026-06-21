/* views_monitor.js —— 实时监测大屏（专业版） */

function renderMonitor(container){
  container.innerHTML =
    '<div class="monitor-toolbar">' +
      '<div class="sim-status"><span class="sim-dot" id="simDot"></span><span id="simText">加载模拟器状态...</span></div>' +
      '<button class="btn btn-outline-secondary btn-sm" id="simToggleBtn"><i class="bi bi-play-pause me-1"></i>暂停/启动模拟</button>' +
      '<span class="text-secondary" style="font-size:.78rem;">数据每 4 秒自动刷新</span>' +
      '<span class="ms-auto text-secondary" id="monitorClock" style="font-size:.82rem;font-weight:500;"></span>' +
    '</div>' +
    '<div class="row g-2 mb-3" id="monitorSummary"></div>' +
    '<div class="monitor-grid" id="monitorGrid"><div class="empty-state"><div class="spinner-border spinner-border-sm text-secondary me-2"></div>加载监测数据...</div></div>';

  document.getElementById("simToggleBtn").addEventListener("click", function(){
    Api.post("/api/simulator/toggle").then(function(){ loadMonitor(); }).catch(function(e){ showToast(e.message, "error"); });
  });

  // 实时时钟
  function tickClock(){
    var el = document.getElementById("monitorClock");
    if (!el) return;
    var d = new Date();
    el.textContent = d.getHours().toString().padStart(2,"0") + ":" + d.getMinutes().toString().padStart(2,"0") + ":" + d.getSeconds().toString().padStart(2,"0");
  }
  tickClock();
  var clockTimer = setInterval(tickClock, 1000);

  function loadMonitor(){
    Promise.all([Api.get("/api/vitals/live"), Api.get("/api/simulator/status")]).then(function(res){
      renderMonitorGrid(res[0]);
      updateMonitorSummary(res[0]);
      var simDot = document.getElementById("simDot");
      var simText = document.getElementById("simText");
      if (simDot && simText) {
        simDot.classList.toggle("off", !res[1].running);
        simText.textContent = res[1].running ? "模拟器运行中（每 " + res[1].interval + " 秒）" : "模拟器已暂停";
      }
    }).catch(function(e){
      var grid = document.getElementById("monitorGrid");
      if (grid) grid.innerHTML = emptyState(e.message);
    });
  }

  loadMonitor();
  AppState.activeInterval = setInterval(loadMonitor, 4000);
}

function updateMonitorSummary(rows){
  var el = document.getElementById("monitorSummary");
  if (!el) return;
  var total = rows.length;
  var withDevice = rows.filter(function(r){ return r.device_id; }).length;
  var alerting = rows.filter(function(r){ return r.pending_alerts && r.pending_alerts.length > 0; }).length;
  var offline = rows.filter(function(r){ return r.device_status === "离线" || r.device_status === "故障"; }).length;
  el.innerHTML =
    '<div class="col"><div class="card card-dash"><div class="card-body text-center py-2">' +
      '<div class="text-secondary" style="font-size:.68rem;">监测总数</div><div style="font-size:1.3rem;font-weight:700;">' + total + '</div></div></div></div>' +
    '<div class="col"><div class="card card-dash"><div class="card-body text-center py-2">' +
      '<div class="text-secondary" style="font-size:.68rem;">已绑定设备</div><div style="font-size:1.3rem;font-weight:700;">' + withDevice + '</div></div></div></div>' +
    '<div class="col"><div class="card card-dash"><div class="card-body text-center py-2">' +
      '<div class="text-secondary" style="font-size:.68rem;">预警中</div><div style="font-size:1.3rem;font-weight:700;color:' + (alerting > 0 ? '#dc3545' : '#198754') + ';">' + alerting + '</div></div></div></div>' +
    '<div class="col"><div class="card card-dash"><div class="card-body text-center py-2">' +
      '<div class="text-secondary" style="font-size:.68rem;">离线/故障</div><div style="font-size:1.3rem;font-weight:700;color:' + (offline > 0 ? '#fd7e14' : '#198754') + ';">' + offline + '</div></div></div></div>';
}

function renderMonitorGrid(rows){
  var grid = document.getElementById("monitorGrid");
  if (!grid) return;
  if (rows.length === 0) {
    grid.innerHTML = emptyState("暂无在住老人或均未绑定设备");
    return;
  }
  grid.innerHTML = rows.map(function(r){
    var alerting = r.pending_alerts && r.pending_alerts.length > 0;
    var lv = r.latest_vital;

    var html = '<div class="vital-card' + (alerting ? ' alerting' : '') + '" id="vc-' + r.elderly_id + '">' +
      '<div class="vc-head"><div><div class="vc-room">' + escapeHtml(r.room_no) + ' 号房</div>' +
      '<div class="vc-name">' + escapeHtml(r.name) + '</div></div>' +
      '<div style="display:flex;align-items:center;gap:6px;">' + careLevelBadge(r.care_level) +
      (alerting ? '<span class="badge bg-danger" style="animation:pulse 1s infinite;">!</span>' : '') +
      '</div></div>';

    if (!r.device_id) {
      html += emptyState("未绑定设备");
    } else {
      html += '<div class="ecg-wrap">' + ecgWaveSvg(alerting) + '</div>';
      if (lv) {
        // 体征数值 + 迷你趋势 sparkline 占位
        html += '<div class="vc-metrics">' +
          metricBox("心率", lv.heart_rate, "次/分", alerting && r.pending_alerts.indexOf("心率异常") >= 0) +
          metricBox("血氧", lv.spo2, "%", alerting && r.pending_alerts.indexOf("血氧异常") >= 0) +
          metricBox("血压", lv.sbp + "/" + lv.dbp, "mmHg", alerting && r.pending_alerts.indexOf("血压异常") >= 0) +
          metricBox("床压", lv.bed_pressure, "kg", alerting && r.pending_alerts.indexOf("离床异常") >= 0) +
          '</div>';
      } else {
        html += '<div style="font-size:12px;color:var(--ink-soft);padding:8px 0;">等待首次上报数据...</div>';
      }
      if (alerting) {
        html += '<div class="tag-row" style="margin-top:8px;">' +
          r.pending_alerts.map(function(t){ return '<span class="badge bg-danger">' + escapeHtml(t) + '</span>'; }).join("") + '</div>';
      }
      html += '<div class="vc-foot"><span class="battery-pip"><i class="bi bi-battery' + (r.battery < 20 ? '' : (r.battery < 50 ? '-half' : '-full')) + ' me-1"></i>' + batteryPip(r.battery) + '</span>' +
        '<span>' + deviceStatusBadge(r.device_status) + '</span></div>';
      html += '<div class="vc-actions">' +
        '<select class="form-select form-select-sm" style="width:110px;" data-inject-type="' + r.elderly_id + '">' +
        ['心率异常','血氧异常','血压异常','离床异常'].map(function(t){ return '<option value="' + t + '">' + t + '</option>'; }).join("") +
        '</select>' +
        '<button class="btn btn-outline-danger btn-sm" data-inject-btn="' + r.elderly_id + '"><i class="bi bi-exclamation-triangle me-1"></i>模拟触发</button></div>';
    }
    html += '</div>';
    return html;
  }).join("");

  // 绑定模拟触发按钮
  grid.querySelectorAll("[data-inject-btn]").forEach(function(btn){
    btn.addEventListener("click", function(){
      var eid = btn.dataset.injectBtn;
      var sel = grid.querySelector('[data-inject-type="' + eid + '"]');
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>触发中...';
      Api.post("/api/simulator/inject", {elderly_id: eid, alert_type: sel.value}).then(function(res){
        btn.disabled = false;
        btn.innerHTML = '<i class="bi bi-exclamation-triangle me-1"></i>模拟触发';
        if (res.alert_created) {
          showToast("预警已生成！", "success");
        } else {
          showToast("异常数据已写入，可能需要再触发一次", "success");
        }
      }).catch(function(e){ showToast(e.message, "error"); btn.disabled = false; btn.innerHTML = '<i class="bi bi-exclamation-triangle me-1"></i>模拟触发'; });
    });
  });
}
