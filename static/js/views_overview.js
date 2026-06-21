/* views_overview.js —— 总览仪表盘（专业版 · 稳健渲染） */

/* ========== 基础 UI 组件（此文件专属） ========== */
function kpiCard(label, value, foot, tone){
  return '<div class="kpi"><div class="label">' + escapeHtml(label) + '</div>' +
    '<div class="value' + (tone ? " " + tone : "") + '">' + value + '</div>' +
    (foot ? '<div class="foot">' + escapeHtml(foot) + '</div>' : '') + '</div>';
}
function flowStripHtml(){
  var steps = ["建档","绑定设备","实时监测","异常预警","处置","健康报告"];
  return steps.map(function(s, i){
    var node = '<div class="flow-node"><b>' + (i+1) + '</b>' + s + '</div>';
    return i < steps.length - 1 ? node + '<span class="flow-sep">→</span>' : node;
  }).join("");
}
function kv(k, v){
  return '<div><div class="k">' + escapeHtml(k) + '</div><div class="v">' + v + '</div></div>';
}
function metricBox(label, value, unit, bad){
  return '<div class="metric"><div class="m-label">' + escapeHtml(label) + '</div>' +
    '<div class="m-value' + (bad ? ' bad' : '') + '">' + (value === null || value === undefined ? "—" : value) + ' <span class="text-secondary" style="font-size:.65rem;font-weight:400;">' + (unit||"") + '</span></div></div>';
}

function renderOverview(container){
  var u = AppState.user;
  if (u.role === "family_member") { renderFamilyOverview(container, u); return; }

  // 骨架屏：先渲染占位框架，给用户即时反馈
  container.innerHTML =
    '<div class="kpi-row">' +
      '<div class="kpi skeleton"><div class="label">&nbsp;</div><div class="value skeleton-bar">&nbsp;</div></div>' +
      '<div class="kpi skeleton"><div class="label">&nbsp;</div><div class="value skeleton-bar">&nbsp;</div></div>' +
      '<div class="kpi skeleton"><div class="label">&nbsp;</div><div class="value skeleton-bar">&nbsp;</div></div>' +
      '<div class="kpi skeleton"><div class="label">&nbsp;</div><div class="value skeleton-bar">&nbsp;</div></div>' +
      '<div class="kpi skeleton"><div class="label">&nbsp;</div><div class="value skeleton-bar">&nbsp;</div></div>' +
      '<div class="kpi skeleton"><div class="label">&nbsp;</div><div class="value skeleton-bar">&nbsp;</div></div>' +
    '</div>' +
    '<div class="skeleton-block" style="height:260px;"></div>' +
    '<div class="skeleton-block" style="height:220px;margin-top:0.75rem;"></div>' +
    '<div class="skeleton-block" style="height:120px;margin-top:0.75rem;"></div>' +
    '<div class="skeleton-block" style="height:360px;margin-top:0.75rem;"></div>';

  var data = { stats: null, alerts: [], elders: [], vitals: [], devices: [] };

  // 先拿 stats（最快），KPI 立即渲染
  Api.get("/api/dashboard/stats").then(function(stats){
    data.stats = stats;
    // KPI 立即到位
    renderKPIs(container, stats, data.devices);
    // 其余 API 并行加载
    var p1 = Api.get("/api/alerts").then(function(v){ data.alerts = v; }).catch(function(){});
    var p2 = Api.get("/api/elderly").then(function(v){ data.elders = v; }).catch(function(){});
    var p3 = Api.get("/api/vitals/live").then(function(v){ data.vitals = v; }).catch(function(){});
    var p4 = Api.get("/api/devices").then(function(v){ data.devices = v; updateDeviceKPI(container, v); }).catch(function(){});
    return Promise.all([p1, p2, p3, p4]);
  }).then(function(){
    renderRemainder(container, data);
  }).catch(function(e){
    container.innerHTML = emptyState("仪表盘加载失败：" + (e && e.message || "未知错误"));
  });
}

// 立即渲染 KPI 行（stats 接口返回后第一时间到位）
function renderKPIs(container, stats, devices){
  devices = devices || [];
  var devOnline = 0, devTotal = devices.length;
  try { devOnline = devices.filter(function(d){ return d.device_status === "正常"; }).length; } catch(e){}
  var onlineRate = devTotal ? Math.round(devOnline / devTotal * 100) : 0;
  var kpiRow = container.querySelector('.kpi-row');
  if (!kpiRow) return;
  kpiRow.innerHTML =
    kpiCard("在住老人", stats.elder_count || 0, "", "") +
    kpiCard("设备在线率", onlineRate + "%", (devices.length ? devOnline + "/" + devTotal + " 在线" : "加载中..."), onlineRate < 80 ? "warn" : "") +
    kpiCard("待处理预警", stats.pending_alerts || 0, "需立即处置", (stats.pending_alerts||0) > 0 ? "danger" : "") +
    kpiCard("今日预警", stats.today_alerts || 0, "24小时内触发", "") +
    kpiCard("未查阅报告", stats.unread_reports || 0, "待查阅", (stats.unread_reports||0) > 0 ? "warn" : "") +
    kpiCard("低电量设备", stats.low_battery || 0, "电量&lt;20%", (stats.low_battery||0) > 0 ? "warn" : "");
}

// devices 接口返回后，更新设备在线率 KPI
function updateDeviceKPI(container, devices){
  // KPI 行已在 renderKPIs 中渲染，这里更新第二个 KPI 的设备数
  if (!devices || !devices.length) return;
  var devOnline = devices.filter(function(d){ return d.device_status === "正常"; }).length;
  var onlineRate = Math.round(devOnline / devices.length * 100);
  var kpis = container.querySelectorAll('.kpi');
  if (kpis.length >= 2) {
    kpis[1].querySelector('.value').textContent = onlineRate + '%';
    kpis[1].querySelector('.foot').textContent = devOnline + '/' + devices.length + ' 在线';
    if (onlineRate < 80) kpis[1].querySelector('.value').className = 'value warn';
  }
}

// 其余数据到位后，渲染图表、楼层图、体征表、预警动态
function renderRemainder(container, data){
  var stats = data.stats, alerts = data.alerts || [], elders = data.elders || [],
      vitals = data.vitals || [], devices = data.devices || [];

  var html = '';
  // ---- 预警趋势 + 类型分布 ----
  html += '<div class="row g-3 mb-3">' +
    '<div class="col-lg-7"><div class="card card-dash"><div class="card-body">' +
      '<h6 class="card-subtitle mb-2 text-secondary" style="font-size:.8rem;">近 7 日预警趋势<span class="ms-2" style="font-weight:400;font-size:.72rem;">悬浮可看详情</span></h6>' +
      '<div id="alertTrendChart" style="height:220px;width:100%;"></div>' +
    '</div></div></div>' +
    '<div class="col-lg-5"><div class="card card-dash"><div class="card-body">' +
      '<h6 class="card-subtitle mb-2 text-secondary" style="font-size:.8rem;">预警类型分布</h6>' +
      '<div id="alertTypePie" style="height:220px;width:100%;"></div>' +
    '</div></div></div></div>';

  // ---- 24h 时段 + 护理级别 + 设备状态 ----
  html += '<div class="row g-3 mb-3">' +
    '<div class="col-lg-6"><div class="card card-dash"><div class="card-body">' +
      '<h6 class="card-subtitle mb-2 text-secondary" style="font-size:.8rem;">24 小时预警时段分布</h6>' +
      '<div id="alertHourlyChart" style="height:200px;width:100%;"></div>' +
    '</div></div></div>' +
    '<div class="col-lg-3"><div class="card card-dash"><div class="card-body">' +
      '<h6 class="card-subtitle mb-2 text-secondary" style="font-size:.8rem;">护理级别分布</h6>' +
      '<div id="careLevelPie" style="height:200px;width:100%;"></div>' +
    '</div></div></div>' +
    '<div class="col-lg-3"><div class="card card-dash"><div class="card-body">' +
      '<h6 class="card-subtitle mb-2 text-secondary" style="font-size:.8rem;">设备状态概况</h6>' +
      '<div id="deviceStatusPie" style="height:200px;width:100%;"></div>' +
    '</div></div></div></div>';

  // ---- 楼层房间状态 ----
  try {
    html += '<div class="card card-dash mb-3"><div class="card-body">' +
      '<div class="d-flex justify-content-between align-items-center mb-2">' +
        '<h6 class="card-subtitle text-secondary" style="font-size:.8rem;">楼层房间状态一览</h6>' +
        '<div style="font-size:.68rem;color:#6c757d;">' +
          '<span class="room-dot ok"></span>正常 <span class="room-dot warn-d"></span>预警中 <span class="room-dot off-d"></span>离线 <span class="room-dot empty-d"></span>空置</div>' +
      '</div>' + buildFloorPlan(elders, vitals, devices) + '</div></div>';
  } catch(e) {}

  // ---- 体征快表 + 预警动态 ----
  html += '<div class="row g-3">' +
    '<div class="col-lg-6"><div class="card card-dash"><div class="card-body">' +
      '<h6 class="card-subtitle mb-2 text-secondary" style="font-size:.8rem;">在住老人实时体征一览</h6>' +
      buildVitalsQuickTable(vitals) + '</div></div></div>' +
    '<div class="col-lg-6"><div class="card card-dash"><div class="card-body">' +
      '<h6 class="card-subtitle mb-2 text-secondary" style="font-size:.8rem;">最近预警动态</h6>' +
      buildRecentAlerts((alerts || []).slice(0, 8)) + '</div></div></div></div>';

  // ---- 流程条 ----
  html += '<div class="card card-dash mt-3"><div class="card-body">' +
    '<h6 class="card-subtitle mb-2 text-secondary" style="font-size:.8rem;">系统闭环流程</h6>' +
    '<div class="flow-strip">' + flowStripHtml() + '</div></div></div>';

  // 替换骨架屏剩余部分（保留 KPI 行）
  var kpiRow = container.querySelector('.kpi-row');
  container.innerHTML = '';
  if (kpiRow) container.appendChild(kpiRow);
  var rest = document.createElement('div');
  rest.innerHTML = html;
  container.appendChild(rest);

  // 渲染图表
  try { renderAlertTrend("alertTrendChart", alerts); } catch(e) {}
  try { renderAlertTypePie("alertTypePie", alerts); } catch(e) {}
  try { renderAlertHourly("alertHourlyChart", alerts); } catch(e) {}
  try {
    var careMap = {}; elders.forEach(function(e){ careMap[e.care_level] = (careMap[e.care_level]||0)+1; });
    renderSimplePie("careLevelPie",
      [{name:"自理",value:careMap["自理"]||0},{name:"半护理",value:careMap["半护理"]||0},{name:"全护理",value:careMap["全护理"]||0}],
      {colors:["#198754","#fd7e14","#dc3545"]});
  } catch(e) {}
  try {
    var devSt = {正常:0,离线:0,故障:0};
    devices.forEach(function(d){ devSt[d.device_status] = (devSt[d.device_status]||0)+1; });
    renderSimplePie("deviceStatusPie",
      [{name:"正常",value:devSt["正常"]},{name:"离线",value:devSt["离线"]},{name:"故障",value:devSt["故障"]}],
      {colors:["#198754","#6c757d","#dc3545"]});
  } catch(e) {}
}


/* ========== 楼层房间状态图 ========== */
function buildFloorPlan(elders, vitals, devices){
  elders = elders || []; vitals = vitals || []; devices = devices || [];
  var floors = [
    {name:"1 楼 A 区", prefix:"A", rooms:["101","102","103","104","105","106","107"]},
    {name:"2 楼 B 区", prefix:"B", rooms:["201","202","203","204","205","206","207"]},
    {name:"3 楼 C 区", prefix:"C", rooms:["301","302","303","304","305","306"]},
  ];

  var elderMap = {}; elders.forEach(function(e){ if(e && e.room_no) elderMap[e.room_no] = e; });
  var vitalMap = {}; vitals.forEach(function(v){ if(v && v.elderly_id) vitalMap[v.elderly_id] = v; });
  var deviceMap = {}; devices.forEach(function(d){ if(d && d.elderly_id) deviceMap[d.elderly_id] = d; });

  function roomStatus(roomNo){
    var e = elderMap[roomNo];
    if (!e) return "empty";
    var v = vitalMap[e.id];
    var hasAlert = v && v.pending_alerts && v.pending_alerts.length > 0;
    if (hasAlert) return "alert";
    var dev = deviceMap[e.id];
    if (dev && (dev.device_status === "离线" || dev.device_status === "故障")) return "offline";
    return "ok";
  }

  function roomTitle(roomNo){
    var e = elderMap[roomNo];
    if (!e) return roomNo + "（空置）";
    var v = vitalMap[e.id], dev = deviceMap[e.id];
    var lines = [e.name + " · " + e.age + "岁 · " + e.care_level];
    if (v && v.latest_vital) {
      var lv = v.latest_vital;
      lines.push("心率:"+lv.heart_rate+" | 血氧:"+lv.spo2+"% | 血压:"+lv.sbp+"/"+lv.dbp);
    }
    if (dev) lines.push(dev.device_type+" | 电量:"+dev.battery+"% | "+dev.device_status);
    if (v && v.pending_alerts && v.pending_alerts.length > 0) lines.push("⚠ "+v.pending_alerts.join("、"));
    return lines.join("\n");
  }

  var html = '';
  floors.forEach(function(fl){
    html += '<div style="margin-bottom:14px;">' +
      '<div style="font-size:.75rem;color:#6c757d;margin-bottom:6px;font-weight:600;">' + fl.name + '</div>' +
      '<div class="room-row">';
    fl.rooms.forEach(function(rn){
      var roomNo = fl.prefix + rn, st = roomStatus(roomNo);
      var cls = st === "alert" ? "room-card alerting" : (st === "offline" ? "room-card offline" : (st === "empty" ? "room-card empty" : "room-card ok"));
      var e = elderMap[roomNo], label = e ? e.name.slice(0,3) : "空置";
      html += '<div class="' + cls + '" title="' + escapeHtml(roomTitle(roomNo)) + '">' +
        '<div class="room-label">' + roomNo + '</div><div class="room-name">' + label + '</div>' +
        (st === "alert" ? '<div class="room-alert-dot"></div>' : '') + '</div>';
    });
    html += '</div></div>';
  });
  return html || '<div class="text-secondary" style="font-size:.85rem;">暂无房间数据</div>';
}


/* ========== 实时体征快速一览表 ========== */
function buildVitalsQuickTable(vitals){
  if (!vitals || vitals.length === 0) return emptyState("暂无实时体征数据，请先在监测大屏启动模拟器");
  var rows = vitals.slice(0, 20);
  var html = '<div style="max-height:340px;overflow-y:auto;"><table class="table table-sm table-hover align-middle mb-0 vitals-quick-table">' +
    '<thead class="table-light sticky-top"><tr><th>房间</th><th>姓名</th><th>护理</th><th>心率</th><th>血氧</th><th>血压</th><th>设备</th><th>电量</th></tr></thead><tbody>';
  rows.forEach(function(r){
    var lv = r.latest_vital;
    var hr = (lv && lv.heart_rate != null) ? lv.heart_rate : "—";
    var spo2 = (lv && lv.spo2 != null) ? lv.spo2 : "—";
    var bp = (lv && lv.sbp != null) ? lv.sbp + "/" + lv.dbp : "—";
    var alerting = r.pending_alerts && r.pending_alerts.length > 0;
    var hrCls = "";
    if (typeof hr === "number") {
      if (hr > 120 || hr < 50) hrCls = "text-danger fw-bold";
      else if (hr > 100 || hr < 60) hrCls = "text-warning";
    }
    html += '<tr' + (alerting ? ' class="table-danger"' : '') + '>' +
      '<td class="text-secondary" style="font-size:.76rem;">' + escapeHtml(r.room_no || "—") + '</td>' +
      '<td style="font-weight:500;">' + escapeHtml(r.name || "—") + '</td>' +
      '<td>' + careLevelBadge(r.care_level || "") + '</td>' +
      '<td class="' + hrCls + '" style="font-weight:600;">' + hr + '</td>' +
      '<td>' + spo2 + '</td>' +
      '<td class="text-secondary" style="font-size:.8rem;">' + bp + '</td>' +
      '<td>' + deviceStatusBadge(r.device_status || "—") + '</td>' +
      '<td>' + batteryPip(r.battery) + '</td></tr>';
  });
  html += '</tbody></table></div>';
  return html;
}


/* ========== 最近预警动态 ========== */
function buildRecentAlerts(alerts){
  if (!alerts || alerts.length === 0) return '<div class="text-success" style="padding:1rem;text-align:center;font-size:.9rem;">✨ 近期无预警记录，系统运行平稳</div>';
  var icons = {"心率异常":"bi-heart-pulse","血氧异常":"bi-droplet","血压异常":"bi-activity","离床异常":"bi-box-arrow-right"};
  var html = '<div style="max-height:340px;overflow-y:auto;">';
  alerts.forEach(function(a){
    var icon = icons[a.alert_type] || "bi-exclamation-triangle";
    var tc = a.status === "待处理" ? "alert-item pending" : (a.false_alarm ? "alert-item false-alarm" : "alert-item resolved");
    html += '<div class="' + tc + '"><div class="d-flex align-items-start gap-2">' +
      '<i class="bi ' + icon + '" style="font-size:1.1rem;color:' + (a.status==="待处理"?"#dc3545":"#198754") + ';"></i>' +
      '<div class="flex-grow-1"><div><strong>' + escapeHtml(a.elderly_name) + '</strong> <span class="text-secondary" style="font-size:.73rem;">' + escapeHtml(a.room_no) + '</span></div>' +
      '<div style="font-size:.8rem;">' + escapeHtml(a.alert_type) + ' · ' + escapeHtml(a.abnormal_value) + '</div>' +
      '<div class="text-secondary" style="font-size:.7rem;">' + fmtTime(a.trigger_time) + ' · ' + alertStatusBadge(a.status) + '</div></div></div></div>';
  });
  html += '</div>';
  return html;
}


/* ========== 24h 预警时段分布 ========== */
function renderAlertHourly(domId, alerts){
  _echarts(function(){
    var hours = ["00","01","02","03","04","05","06","07","08","09","10","11","12","13","14","15","16","17","18","19","20","21","22","23"];
    var counts = hours.map(function(h, i){
      return (alerts || []).filter(function(a){
        if (!a || !a.trigger_time) return false;
        var t = a.trigger_time, hh = t.length >= 13 ? parseInt(t.slice(11,13)) : parseInt(t.slice(0,2));
        return hh === i;
      }).length;
    });
    var dom = document.getElementById(domId);
    if (!dom) return;
    dom.innerHTML = "";
    var chart = echarts.getInstanceByDom(dom) || echarts.init(dom);
    chart.setOption({
      tooltip: { trigger: "axis", formatter: function(p){ return (p[0]||{}).axisValue + "时<br/>预警：<b>" + (p[0]||{}).value + "</b> 次"; } },
      grid: { left: 36, right: 12, top: 12, bottom: 24 },
      xAxis: { type: "category", data: hours.map(function(h){ return h+":00"; }), axisLabel: { fontSize: 9, color: "#6c757d", interval: 2 } },
      yAxis: { type: "value", minInterval: 1, axisLabel: { fontSize: 10, color: "#6c757d" }, splitLine: { lineStyle: { color: "#f0f0f0", type: "dashed" } } },
      series: [{
        type: "bar", data: counts, barWidth: "70%",
        itemStyle: { color: "#dc3545", borderRadius: [4, 4, 0, 0] },
        emphasis: { itemStyle: { color: "#b02a37" } },
      }],
    });
  });
}


/* ========== 家属视图 ========== */
function renderFamilyOverview(container, u){
  var eid = u.elderly_id;
  if (!eid) { container.innerHTML = emptyState("当前家属账号尚未关联老人档案，请联系管理员绑定"); return; }
  container.innerHTML = '<div class="empty-state"><div class="spinner-border spinner-border-sm text-secondary me-2"></div>加载中...</div>';

  var p1 = Api.get("/api/dashboard/stats").catch(function(){ return {}; });
  var p2 = Api.get("/api/elderly/" + eid).catch(function(){ return {}; });
  var p3 = Api.get("/api/vitals/" + eid + "/recent?limit=48").catch(function(){ return []; });
  var p4 = Api.get("/api/alerts").catch(function(){ return []; });
  var p5 = Api.get("/api/vitals/" + eid + "/daily?days=14").catch(function(){ return []; });
  Promise.all([p1, p2, p3, p4, p5]).then(function(results){
    var stats = results[0] || {}, detail = results[1] || {},
        recent = results[2] || [], alerts = results[3] || [],
        daily = results[4] || [];

    var elder = detail.elder, device = detail.device, lv = detail.latest_vital;
    if (!elder) { container.innerHTML = emptyState("无法加载老人信息"); return; }

    var html = '<div class="kpi-row">' +
      kpiCard("待处理预警", stats.pending_alerts || 0, "", (stats.pending_alerts||0) > 0 ? "danger" : "") +
      kpiCard("今日预警", stats.today_alerts || 0, "次") +
      kpiCard("未查阅报告", stats.unread_reports || 0, "份", (stats.unread_reports||0) > 0 ? "warn" : "") +
      '</div>';

    html += '<div class="row g-3 mb-3">' +
      '<div class="col-lg-5"><div class="card card-dash"><div class="card-body">' +
        '<h6 class="card-subtitle mb-2 text-secondary" style="font-size:.8rem;">' + escapeHtml(elder.name) + ' 基本信息</h6>' +
        '<div class="kv-list">' +
          kv("房间号", elder.room_no) + kv("护理级别", careLevelBadge(elder.care_level)) +
          kv("年龄", elder.age + " 岁") + kv("性别", elder.gender) +
          kv("入住状态", elderStatusBadge(elder.status)) + kv("入住日期", elder.admit_date) +
          kv("既往病史", elder.history || "无") + kv("过敏史", elder.allergy || "无") +
          kv("紧急联系人", elder.emergency_contact) + kv("联系电话", elder.contact_phone) +
        '</div></div></div></div>' +
      '<div class="col-lg-7"><div class="card card-dash"><div class="card-body">' +
        '<h6 class="card-subtitle mb-2 text-secondary" style="font-size:.8rem;">设备与最新体征</h6>';
    if (!device) {
      html += emptyState("尚未绑定监测设备");
    } else {
      html += '<div class="kv-list mb-2">' +
        kv("设备编号", device.id) + kv("设备状态", deviceStatusBadge(device.device_status)) +
        kv("电量", batteryPip(device.battery)) + kv("设备类型", device.device_type) + '</div>';
      if (lv) {
        html += '<div class="vc-metrics">' +
          metricBox("心率", lv.heart_rate, "次/分") + metricBox("血氧", lv.spo2, "%") +
          metricBox("血压", lv.sbp + "/" + lv.dbp, "mmHg") + metricBox("床位压力", lv.bed_pressure, "kg") +
          '</div><div style="font-size:11px;color:var(--ink-soft);margin-top:8px;">采集时间：' + fmtTime(lv.collect_time) + '</div>';
      }
    }
    html += '</div></div></div></div>';

    if (daily && daily.length > 1) {
      html += '<div class="row g-3 mb-3"><div class="col-lg-8">' +
        '<div class="card card-dash"><div class="card-body">' +
          '<h6 class="card-subtitle mb-2 text-secondary" style="font-size:.8rem;">近 14 天体征趋势</h6>' +
          '<div id="familyDailyTrend" style="height:240px;width:100%;"></div>' +
        '</div></div></div>';
      if (alerts && alerts.length > 0) {
        html += '<div class="col-lg-4"><div class="card card-dash"><div class="card-body">' +
          '<h6 class="card-subtitle mb-2 text-secondary" style="font-size:.8rem;">预警类型分布</h6>' +
          '<div id="familyAlertPie" style="height:240px;width:100%;"></div>' +
        '</div></div></div>';
      }
      html += '</div>';
    }

    if (alerts && alerts.length > 0) {
      html += '<div class="card card-dash"><div class="card-body">' +
        '<h6 class="card-subtitle mb-2 text-secondary" style="font-size:.8rem;">最近预警记录</h6>' +
        buildRecentAlerts(alerts.slice(0, 6)) + '</div></div>';
    }

    container.innerHTML = html;

    try { if (daily && daily.length > 1) renderDailyVitalsTrend("familyDailyTrend", daily); } catch(e){}
    try { if (alerts && alerts.length > 0) renderAlertTypePie("familyAlertPie", alerts); } catch(e){}

  }).catch(function(e){
    container.innerHTML = emptyState("加载失败：" + (e && e.message || "未知错误"));
  });
}


/* ========== 日汇总多指标趋势图 ========== */
function renderDailyVitalsTrend(domId, dailyData){
  _echarts(function(){
    if (!dailyData || dailyData.length < 2) return;
    var dom = document.getElementById(domId);
    if (!dom) return;
    dom.innerHTML = "";
    var chart = echarts.getInstanceByDom(dom) || echarts.init(dom);
    var labels = dailyData.map(function(d){ return d.stat_date ? d.stat_date.slice(5) : ""; });
    chart.setOption({
      tooltip: { trigger: "axis" },
      legend: { bottom: 0, textStyle: { fontSize: 10 }, data: ["心率","血氧","收缩压","舒张压"] },
      grid: { left: 44, right: 12, top: 20, bottom: 30 },
      xAxis: { type: "category", data: labels, axisLabel: { fontSize: 10, color: "#6c757d" } },
      yAxis: [
        { type: "value", name: "次/分 / mmHg", axisLabel: { fontSize: 9, color: "#6c757d" }, splitLine: { lineStyle: { type: "dashed", color: "#f0f0f0" } } },
        { type: "value", name: "%", axisLabel: { fontSize: 9, color: "#6c757d" } },
      ],
      series: [
        { name: "心率", type: "line", smooth: true, data: dailyData.map(function(d){ return d.hr_avg; }), symbol: "circle", symbolSize: 4, lineStyle: { color: "#dc3545", width: 2 }, itemStyle: { color: "#dc3545" } },
        { name: "血氧", type: "line", smooth: true, yAxisIndex: 1, data: dailyData.map(function(d){ return d.spo2_avg; }), symbol: "circle", symbolSize: 4, lineStyle: { color: "#0d6efd", width: 2 }, itemStyle: { color: "#0d6efd" } },
        { name: "收缩压", type: "line", smooth: true, data: dailyData.map(function(d){ return d.sbp_avg; }), symbol: "diamond", symbolSize: 4, lineStyle: { color: "#fd7e14", width: 1.5, type: "dashed" }, itemStyle: { color: "#fd7e14" } },
        { name: "舒张压", type: "line", smooth: true, data: dailyData.map(function(d){ return d.dbp_avg; }), symbol: "diamond", symbolSize: 4, lineStyle: { color: "#6f42c1", width: 1.5, type: "dashed" }, itemStyle: { color: "#6f42c1" } },
      ],
    });
  });
}
