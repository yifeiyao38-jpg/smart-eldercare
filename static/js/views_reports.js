/* views_reports.js —— 健康报告与诊断 */

function renderReports(container){
  var u = AppState.user;
  var canGenerate = ["doctor", "admin_staff", "system_admin"].indexOf(u.role) >= 0;
  var canDiagnose = u.role === "doctor";

  container.innerHTML =
    '<div class="card"><div class="card-body">' +
    '<div class="table-toolbar">' +
      '<select id="reportStatusFilter" class="form-select form-select-sm" style="width:auto;min-width:140px;">' +
        '<option value="">全部状态</option><option value="未查阅">未查阅</option><option value="已查阅">已查阅</option>' +
      '</select>' +
      (canGenerate ? '<button class="btn btn-primary btn-sm" id="genReportBtn"><i class="bi bi-plus-lg me-1"></i>生成健康报告</button>' : '') +
    '</div>' +
    '<div id="reportsTableWrap"><div class="empty-state">加载中...</div></div>' +
    '</div></div>';

  function load(){
    var status = document.getElementById("reportStatusFilter").value;
    var url = "/api/reports" + (status ? "?read_status=" + encodeURIComponent(status) : "");
    Api.get(url).then(function(rows){ renderReportsTable(rows, canDiagnose); })
      .catch(function(e){ document.getElementById("reportsTableWrap").innerHTML = emptyState(e.message); });
  }
  document.getElementById("reportStatusFilter").addEventListener("change", load);
  if (canGenerate) document.getElementById("genReportBtn").addEventListener("click", openGenerateModal);
  load();
}

function renderReportsTable(rows, canDiagnose){
  var wrap = document.getElementById("reportsTableWrap");
  if (rows.length === 0) { wrap.innerHTML = emptyState("暂无健康报告，可点击右上方按钮生成"); return; }
  var html = '<div class="table-responsive"><table class="table table-hover table-striped table-sm align-middle mb-0"><thead class="table-light"><tr><th>老人</th><th>房间</th><th>统计周期</th><th>期间预警次数</th>' +
    '<th>查阅状态</th><th>生成时间</th><th>操作</th></tr></thead><tbody>';
  rows.forEach(function(r){
    html += '<tr><td>' + escapeHtml(r.elderly_name) + '</td><td>' + escapeHtml(r.room_no) + '</td>' +
      '<td class="text-secondary" style="font-size:.82rem;">' + r.period_start + ' ~ ' + r.period_end + '</td><td><span class="badge bg-secondary">' + r.alert_count + '</span></td>' +
      '<td>' + reportStatusBadge(r.read_status) + '</td><td class="text-secondary" style="font-size:.82rem;">' + fmtTime(r.generate_time) + '</td>' +
      '<td><button class="btn btn-sm btn-outline-primary" data-report="' + r.id + '"><i class="bi bi-eye me-1"></i>查看</button></td></tr>';
  });
  html += '</tbody></table></div>';
  wrap.innerHTML = html;
  wrap.querySelectorAll("[data-report]").forEach(function(btn){
    btn.addEventListener("click", function(){ openReportDetail(btn.dataset.report, canDiagnose); });
  });
}

function openGenerateModal(){
  Api.get("/api/elderly").then(function(elders){
    var living = elders.filter(function(e){ return e.status === "在住"; });
    var optionsHtml = living.map(function(e){
      return '<option value="' + e.id + '">' + e.id + " · " + escapeHtml(e.name) + "（" + e.room_no + "）" + '</option>';
    }).join("");
    var bodyHtml = '<div class="form-error"></div><div class="form-grid"><div class="full">' +
      '<label class="form-label" style="font-size:.82rem;">选择老人</label><select class="form-select form-select-sm" id="genElderlySelect">' + optionsHtml + '</select>' +
      '<p class="text-secondary mt-2" style="font-size:.78rem;">将汇总最近 7 天的体征日汇总数据生成本周健康报告。</p>' +
      '</div></div>';
    Modal.open("生成健康报告", bodyHtml, [
      {label:"取消", cls:"btn-ghost", onClick: Modal.close},
      {label:"生成", cls:"btn-primary", onClick: function(){
        var eid = document.getElementById("genElderlySelect").value;
        Api.post("/api/reports/generate", {elderly_id: eid}).then(function(){
          Modal.close();
          showToast("健康报告生成成功", "success");
          renderReports(document.getElementById("content"));
        }).catch(function(e){ Modal.showFormError(e.message); });
      }},
    ]);
  });
}

function openReportDetail(rid, canDiagnose){
  Modal.open("健康报告详情", '<div class="empty-state">加载中...</div>', [{label:"关闭", cls:"btn-ghost", onClick: Modal.close}]);
  Api.get("/api/reports/" + rid).then(function(r){
    var s = r.summary;
    var html = '<div class="kv-list" style="margin-bottom:14px;">' +
      kv("老人", r.elderly_name + "（" + r.room_no + "）") + kv("护理级别", careLevelBadge(r.care_level)) +
      kv("统计周期", r.period_start + " ~ " + r.period_end) + kv("期间预警次数", r.alert_count) +
      '</div>';
    if (s) {
      html += '<div class="vc-metrics" style="margin-bottom:14px;">' +
        metricBox("周均心率", s.hr_week_avg, "次/分") + metricBox("周均血氧", s.spo2_week_avg, "%") +
        metricBox("周均收缩压", s.sbp_week_avg, "mmHg") + metricBox("周均舒张压", s.dbp_week_avg, "mmHg") +
        '</div>';
      if (s.days && s.days.length > 1) {
        html += '<h6 class="text-secondary" style="font-size:.8rem;margin:.5rem 0 .35rem;">每日心率均值趋势</h6><div class="chart-box">' +
          buildLineChart(s.days.map(function(d){ return d.hr_avg; }), {
            color: "#198754", unit: "次/分",
            labels: s.days.map(function(d){ return d.stat_date.slice(5); }),
          }) + '</div>';
      }
    }
    html += '<h6 class="text-secondary" style="font-size:.8rem;margin:.75rem 0 .35rem;">医生诊断记录</h6>';
    if (r.diagnoses.length === 0) {
      html += emptyState("暂无诊断记录");
    } else {
      html += r.diagnoses.map(function(d){
        return '<div class="border rounded p-3 mb-2 bg-light bg-opacity-50">' +
          '<div class="text-secondary" style="font-size:.8rem;">' + escapeHtml(d.doctor_name) + ' · ' + fmtTime(d.diagnosis_time) + '</div>' +
          '<div class="mt-1" style="font-size:.88rem;">' + escapeHtml(d.suggestion) + '</div>' +
          (d.prescription ? '<div class="mt-1 text-secondary" style="font-size:.8rem;">用药/处置：' + escapeHtml(d.prescription) + '</div>' : '') +
          (d.next_visit_date ? '<div class="mt-1 text-secondary" style="font-size:.8rem;">建议复诊：' + escapeHtml(d.next_visit_date) + '</div>' : '') +
          '</div>';
      }).join("");
    }
    if (canDiagnose) {
      html += '<h6 class="text-secondary" style="font-size:.8rem;margin:.75rem 0 .35rem;">录入新诊断</h6>' +
        '<div class="form-error" id="diagErr" style="display:none;"></div>' +
        '<div class="form-grid">' +
        '<div class="full"><label class="form-label" style="font-size:.82rem;">诊断建议</label><textarea class="form-control form-control-sm" id="diagSuggestion" rows="2"></textarea></div>' +
        '<div><label class="form-label" style="font-size:.82rem;">用药/处置（可选）</label><input class="form-control form-control-sm" id="diagPrescription"></div>' +
        '<div><label class="form-label" style="font-size:.82rem;">建议复诊日期（可选）</label><input class="form-control form-control-sm" type="date" id="diagNextVisit"></div>' +
        '</div>' +
        '<button class="btn btn-primary btn-sm mt-2" id="submitDiagBtn"><i class="bi bi-send me-1"></i>提交诊断</button>';
    }
    document.getElementById("modalBody").innerHTML = html;
    if (canDiagnose) {
      document.getElementById("submitDiagBtn").addEventListener("click", function(){
        var data = {
          report_id: rid,
          suggestion: document.getElementById("diagSuggestion").value.trim(),
          prescription: document.getElementById("diagPrescription").value.trim(),
          next_visit_date: document.getElementById("diagNextVisit").value || null,
        };
        Api.post("/api/diagnosis", data).then(function(){
          showToast("诊断已提交", "success");
          openReportDetail(rid, canDiagnose);
        }).catch(function(e){
          var box = document.getElementById("diagErr");
          box.textContent = e.message; box.style.display = "block";
        });
      });
    }
  }).catch(function(e){ document.getElementById("modalBody").innerHTML = emptyState(e.message); });
}
