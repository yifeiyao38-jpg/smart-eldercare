/* views_elderly.js —— 老人档案管理 */

var _elderlyCache = [];

function renderElderly(container){
  container.innerHTML = '<div class="empty-state">加载中...</div>';
  var u = AppState.user;
  var canEdit = u.role === "admin_staff";

  Api.get("/api/elderly").then(function(list){
    _elderlyCache = list;

    // 统计卡片
    var careLevels = {}; list.forEach(function(e){ careLevels[e.care_level] = (careLevels[e.care_level]||0)+1; });
    var genders = {}; list.forEach(function(e){ genders[e.gender] = (genders[e.gender]||0)+1; });
    var ageGroups = { "60-69":0, "70-79":0, "80-89":0, "90+":0 };
    list.forEach(function(e){ var a=e.age; if(a<70)ageGroups["60-69"]++; else if(a<80)ageGroups["70-79"]++; else if(a<90)ageGroups["80-89"]++; else ageGroups["90+"]++; });

    var html = '<div class="row g-2 mb-3">' +
      '<div class="col-md-4"><div class="card"><div class="card-body pb-1"><h6 class="card-subtitle mb-1 text-secondary" style="font-size:.75rem;">护理级别分布</h6><div id="elderCareLevelPie" style="height:130px;"></div></div></div></div>' +
      '<div class="col-md-4"><div class="card"><div class="card-body pb-1"><h6 class="card-subtitle mb-1 text-secondary" style="font-size:.75rem;">性别分布</h6><div id="elderGenderPie" style="height:130px;"></div></div></div></div>' +
      '<div class="col-md-4"><div class="card"><div class="card-body pb-1"><h6 class="card-subtitle mb-1 text-secondary" style="font-size:.75rem;">年龄分布</h6><div id="elderAgeBar" style="height:130px;"></div></div></div></div>' +
      '</div>';

    html += '<div class="card"><div class="card-body">';
    html += '<div class="table-toolbar">' +
      '<input class="form-control form-control-sm" style="max-width:220px;" id="elderSearch" placeholder="按姓名或房间号搜索...">' +
      (canEdit ? '<button class="btn btn-primary btn-sm" id="addElderBtn"><i class="bi bi-plus-lg me-1"></i>新建老人档案</button>' : '') +
      '</div>';
    html += '<div id="elderTableWrap"></div></div></div>';
    container.innerHTML = html;

    // 渲染统计图表
    renderSimplePie("elderCareLevelPie", Object.keys(careLevels).map(function(k){return {name:k,value:careLevels[k]};}), {colors:["#198754","#fd7e14","#dc3545"]});
    renderSimplePie("elderGenderPie", Object.keys(genders).map(function(k){return {name:k,value:genders[k]};}), {colors:["#0d6efd","#dc3545"]});
    renderStatBar("elderAgeBar", Object.keys(ageGroups), Object.keys(ageGroups).map(function(k){return ageGroups[k];}), {});

    renderElderTable(list, canEdit);

    document.getElementById("elderSearch").addEventListener("input", function(e){
      var q = e.target.value.trim().toLowerCase();
      var filtered = _elderlyCache.filter(function(el){
        return el.name.toLowerCase().indexOf(q) >= 0 || el.room_no.toLowerCase().indexOf(q) >= 0;
      });
      renderElderTable(filtered, canEdit);
    });

    if (canEdit) {
      document.getElementById("addElderBtn").addEventListener("click", function(){
        openElderForm(null);
      });
    }
  }).catch(function(e){ container.innerHTML = emptyState(e.message); });
}

function renderElderTable(list, canEdit){
  var wrap = document.getElementById("elderTableWrap");
  if (list.length === 0) { wrap.innerHTML = emptyState("没有找到匹配的老人档案"); return; }
  var html = '<div class="table-responsive"><table class="table table-hover table-striped table-sm align-middle mb-0"><thead class="table-light"><tr><th>编号</th><th>姓名</th><th>性别</th><th>年龄</th><th>房间</th>' +
    '<th>护理级别</th><th>入住状态</th><th>紧急联系人</th><th>操作</th></tr></thead><tbody>';
  list.forEach(function(e){
    html += '<tr>' +
      '<td class="text-secondary" style="font-size:.82rem;">' + e.id + '</td><td>' + escapeHtml(e.name) + '</td><td>' + escapeHtml(e.gender) + '</td>' +
      '<td>' + e.age + '</td><td>' + escapeHtml(e.room_no) + '</td>' +
      '<td>' + careLevelBadge(e.care_level) + '</td><td>' + elderStatusBadge(e.status) + '</td>' +
      '<td>' + escapeHtml(e.emergency_contact) + '</td>' +
      '<td>' +
      '<button class="link-btn" data-view="' + e.id + '">查看</button>' +
      (canEdit ? ' <span class="text-secondary mx-1">|</span> <button class="link-btn" data-edit="' + e.id + '">编辑</button>' +
        (e.status === "在住" ? ' <span class="text-secondary mx-1">|</span> <button class="link-btn text-danger" data-checkout="' + e.id + '">退住</button>' : '') : '') +
      '</td></tr>';
  });
  html += '</tbody></table></div>';
  wrap.innerHTML = html;

  wrap.querySelectorAll("[data-view]").forEach(function(btn){
    btn.addEventListener("click", function(){ openElderDetail(btn.dataset.view); });
  });
  wrap.querySelectorAll("[data-edit]").forEach(function(btn){
    btn.addEventListener("click", function(){
      var e = _elderlyCache.find(function(x){ return x.id === btn.dataset.edit; });
      openElderForm(e);
    });
  });
  wrap.querySelectorAll("[data-checkout]").forEach(function(btn){
    btn.addEventListener("click", function(){
      var id = btn.dataset.checkout;
      confirmModal("确认退住", "确认要将该老人标记为退住吗？退住后会自动解绑其穿戴设备。", function(){
        Api.post("/api/elderly/" + id + "/checkout").then(function(){
          showToast("已办理退住", "success");
          renderElderly(document.getElementById("content"));
        }).catch(function(e){ showToast(e.message, "error"); });
      });
    });
  });
}

function openElderDetail(id){
  Modal.open("老人档案详情", '<div class="empty-state">加载中...</div>', [
    {label:"关闭", cls:"btn-ghost", onClick: Modal.close},
  ]);
  Promise.all([
    Api.get("/api/elderly/" + id),
    Api.get("/api/vitals/" + id + "/recent?limit=20").catch(function(){ return []; }),
  ]).then(function(res){
    var d = res[0], recent = res[1];
    var e = d.elder, dev = d.device, lv = d.latest_vital;
    var html = '<div class="kv-list" style="margin-bottom:16px;">' +
      kv("编号", e.id) + kv("姓名", e.name) + kv("性别", e.gender) + kv("年龄", e.age + " 岁") +
      kv("房间号", e.room_no) + kv("护理级别", careLevelBadge(e.care_level)) +
      kv("入住状态", elderStatusBadge(e.status)) + kv("入住日期", e.admit_date) +
      kv("既往病史", e.history || "无") + kv("过敏史", e.allergy || "无") +
      kv("紧急联系人", e.emergency_contact) + kv("联系电话", e.contact_phone) +
      '</div>';
    html += '<h6 class="text-secondary" style="font-size:.8rem;margin-bottom:.5rem;">穿戴设备 / 最新体征</h6>';
    if (!dev) {
      html += emptyState("尚未绑定穿戴设备");
    } else {
      html += '<div class="kv-list" style="margin-bottom:10px;">' +
        kv("设备编号", dev.id) + kv("设备状态", deviceStatusBadge(dev.device_status)) +
        kv("电量", batteryPip(dev.battery)) + kv("最后上报", fmtTime(dev.last_report_time)) + '</div>';
      if (lv) {
        html += '<div class="vc-metrics">' +
          metricBox("心率", lv.heart_rate, "次/分") + metricBox("血氧", lv.spo2, "%") +
          metricBox("血压", lv.sbp + "/" + lv.dbp, "mmHg") + metricBox("床位压力", lv.bed_pressure, "kg") +
          '</div>';
      }
    }
    if (recent.length > 1) {
      html += '<h6 class="text-secondary" style="font-size:.8rem;margin:.75rem 0 .35rem;">最近心率趋势</h6>' +
        '<div class="chart-box">' + buildLineChart(recent.map(function(r){ return r.heart_rate; }), {color:"#198754", unit:"次/分"}) + '</div>';
    }
    document.getElementById("modalBody").innerHTML = html;
  }).catch(function(e){
    document.getElementById("modalBody").innerHTML = emptyState(e.message);
  });
}

function openElderForm(existing){
  var isEdit = !!existing;
  var f = existing || {gender:"男", care_level:"自理", admit_date: new Date().toISOString().slice(0,10)};
  var bodyHtml = '<div class="form-error"></div><div class="form-grid">' +
    field("姓名", '<input class="form-control form-control-sm" id="f_name" value="' + escapeHtml(f.name||"") + '">') +
    field("身份证号", '<input class="form-control form-control-sm" id="f_id_card" value="' + escapeHtml(f.id_card||"") + '">') +
    field("性别", selectHtml("f_gender", ["男","女"], f.gender)) +
    field("年龄", '<input class="form-control form-control-sm" id="f_age" type="number" min="0" value="' + (f.age||"") + '">') +
    field("房间号", '<input class="form-control form-control-sm" id="f_room_no" value="' + escapeHtml(f.room_no||"") + '">') +
    field("护理级别", selectHtml("f_care_level", ["自理","半护理","全护理"], f.care_level)) +
    field("入住日期", '<input class="form-control form-control-sm" id="f_admit_date" type="date" value="' + (f.admit_date||"") + '">') +
    field("紧急联系人", '<input class="form-control form-control-sm" id="f_emergency_contact" value="' + escapeHtml(f.emergency_contact||"") + '">') +
    field("联系电话", '<input class="form-control form-control-sm" id="f_contact_phone" value="' + escapeHtml(f.contact_phone||"") + '">') +
    field("既往病史", '<textarea class="form-control form-control-sm" id="f_history" rows="2">' + escapeHtml(f.history||"") + '</textarea>', true) +
    field("过敏史", '<textarea class="form-control form-control-sm" id="f_allergy" rows="2">' + escapeHtml(f.allergy||"") + '</textarea>', true) +
    '</div>';

  Modal.open(isEdit ? "编辑老人档案 · " + f.id : "新建老人档案", bodyHtml, [
    {label:"取消", cls:"btn-ghost", onClick: Modal.close},
    {label: isEdit ? "保存修改" : "创建档案", cls:"btn-primary", onClick: function(){ submitElderForm(isEdit, existing); }},
  ]);
}

function field(label, inputHtml, full){
  return '<div class="' + (full ? "full" : "") + '"><label class="form-label" style="font-size:.82rem;">' + escapeHtml(label) + '</label>' + inputHtml + '</div>';
}
function selectHtml(id, options, current){
  return '<select class="form-select form-select-sm" id="' + id + '">' + options.map(function(o){
    return '<option value="' + o + '"' + (o === current ? " selected" : "") + '>' + o + '</option>';
  }).join("") + '</select>';
}

function submitElderForm(isEdit, existing){
  var data = {
    name: document.getElementById("f_name").value.trim(),
    id_card: document.getElementById("f_id_card").value.trim(),
    gender: document.getElementById("f_gender").value,
    age: document.getElementById("f_age").value,
    room_no: document.getElementById("f_room_no").value.trim(),
    care_level: document.getElementById("f_care_level").value,
    admit_date: document.getElementById("f_admit_date").value,
    emergency_contact: document.getElementById("f_emergency_contact").value.trim(),
    contact_phone: document.getElementById("f_contact_phone").value.trim(),
    history: document.getElementById("f_history").value.trim(),
    allergy: document.getElementById("f_allergy").value.trim(),
  };
  var req = isEdit ? Api.put("/api/elderly/" + existing.id, data) : Api.post("/api/elderly", data);
  req.then(function(){
    Modal.close();
    showToast(isEdit ? "已保存修改" : "档案创建成功", "success");
    renderElderly(document.getElementById("content"));
  }).catch(function(e){ Modal.showFormError(e.message); });
}
