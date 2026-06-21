/* views_thresholds.js —— 预警阈值配置（系统管理员） */

function renderThresholds(container){
  container.innerHTML = '<div class="empty-state">加载中...</div>';
  Api.get("/api/thresholds").then(function(rows){
    // 对比图
    var cl = rows.map(function(r){return r.care_level;});
    var html = '<div class="card mb-3"><div class="card-body"><h6 class="card-subtitle mb-2 text-secondary" style="font-size:.8rem;">各护理级别阈值对比</h6><div id="thresholdCompareChart" style="height:220px;width:100%;"></div></div></div>';
    html += '<div class="threshold-grid">' + rows.map(thresholdCardHtml).join("") + '</div>';
    container.innerHTML = html;

    // 对比图数据
    var metrics = [
      {key:"hr_upper", name:"心率上限", unit:""},
      {key:"hr_lower", name:"心率下限", unit:""},
      {key:"spo2_lower", name:"血氧下限", unit:"%"},
      {key:"sbp_upper", name:"收缩压上限", unit:""},
      {key:"sbp_lower", name:"收缩压下限", unit:""},
    ];
    var categories = rows.map(function(r){return r.care_level;});
    var seriesData = metrics.map(function(m){
      return { name: m.name, data: rows.map(function(r){return r[m.key];}) };
    });
    renderStatBar("thresholdCompareChart", categories, seriesData, {unit: ""});

    rows.forEach(function(row){
      var btn = document.getElementById("save_" + row.care_level);
      btn.addEventListener("click", function(){ saveThreshold(row.care_level); });
    });
  }).catch(function(e){ container.innerHTML = emptyState(e.message); });
}

function thresholdCardHtml(row){
  var cl = row.care_level;
  return '<div class="card"><div class="card-body">' +
    '<h6 class="card-subtitle mb-3">' + careLevelBadge(cl) + ' 阈值配置</h6>' +
    '<div class="form-error" id="err_' + cl + '" style="display:none;"></div>' +
    '<div class="form-grid" style="margin-bottom:.5rem;">' +
    numField(cl, "hr_upper", "心率上限（次/分）", row.hr_upper) +
    numField(cl, "hr_lower", "心率下限（次/分）", row.hr_lower) +
    numField(cl, "spo2_lower", "血氧下限（%）", row.spo2_lower) +
    numField(cl, "sbp_upper", "收缩压上限（mmHg）", row.sbp_upper) +
    numField(cl, "sbp_lower", "收缩压下限（mmHg）", row.sbp_lower) +
    numField(cl, "dbp_upper", "舒张压上限（mmHg）", row.dbp_upper) +
    numField(cl, "dbp_lower", "舒张压下限（mmHg）", row.dbp_lower) +
    numField(cl, "bed_pressure_threshold", "离床判定压力阈值（kg）", row.bed_pressure_threshold) +
    numField(cl, "duration_required", "触发所需连续异常次数", row.duration_required) +
    '</div>' +
    '<div class="text-secondary mb-2" style="font-size:.75rem;">上次更新：' + fmtTime(row.config_time) + '</div>' +
    '<button class="btn btn-primary btn-sm" id="save_' + cl + '">保存该级别配置</button>' +
    '</div></div>';
}

function numField(cl, key, label, value){
  return '<div><label class="form-label" style="font-size:.78rem;">' + escapeHtml(label) + '</label>' +
    '<input class="form-control form-control-sm" type="number" step="any" id="t_' + cl + "_" + key + '" value="' + value + '"></div>';
}

function saveThreshold(careLevel){
  var keys = ["hr_upper","hr_lower","spo2_lower","sbp_upper","sbp_lower","dbp_upper","dbp_lower","bed_pressure_threshold","duration_required"];
  var data = {};
  keys.forEach(function(k){ data[k] = document.getElementById("t_" + careLevel + "_" + k).value; });
  var errBox = document.getElementById("err_" + careLevel);
  errBox.style.display = "none";
  Api.put("/api/thresholds/" + encodeURIComponent(careLevel), data).then(function(){
    showToast(careLevel + " 阈值已更新", "success");
    renderThresholds(document.getElementById("content"));
  }).catch(function(e){
    errBox.textContent = e.message;
    errBox.style.display = "block";
  });
}
