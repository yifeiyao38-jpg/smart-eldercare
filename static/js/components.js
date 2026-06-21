/* components.js —— Bootstrap 通用 UI 组件 */

var _appModal = null;
var _bootstrapReady = typeof bootstrap !== "undefined";
document.addEventListener("DOMContentLoaded", function(){
  var el = document.getElementById("appModal");
  if (el && _bootstrapReady) _appModal = new bootstrap.Modal(el);
});

/* ---- Toast 通知 ---- */
function showToast(msg, type){
  var bg = type === "error" || type === "danger" ? "bg-danger text-white" :
           type === "success" ? "bg-success text-white" :
           type === "warn" ? "bg-warning" : "bg-body";
  var icon = type === "error" || type === "danger" ? "bi-x-circle" :
             type === "success" ? "bi-check-circle" :
             type === "warn" ? "bi-exclamation-triangle" : "bi-info-circle";
  var wrap = document.getElementById("toastWrap");
  var id = "t" + Date.now() + Math.random().toString(36).slice(2,6);
  var html = '<div id="' + id + '" class="toast align-items-center border-0 ' + bg + '" role="alert">' +
    '<div class="d-flex"><div class="toast-body"><i class="bi ' + icon + ' me-2"></i>' + escapeHtml(msg) + '</div>' +
    '<button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button></div></div>';
  wrap.insertAdjacentHTML("beforeend", html);
  var el = document.getElementById(id);
  if (typeof bootstrap !== "undefined" && bootstrap.Toast) {
    var t = bootstrap.Toast.getOrCreateInstance(el, {delay: 3000, autohide: true});
    t.show();
  }
  el.addEventListener("hidden.bs.toast", function(){ el.remove(); });
  setTimeout(function(){ el.remove(); }, 4000);
}

function escapeHtml(s){
  if (s === null || s === undefined) return "";
  return String(s).replace(/[&<>"']/g, function(c){
    return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];
  });
}

/* ---- 状态徽章 (Bootstrap) ---- */
function careLevelBadge(level){
  var bg = level === "全护理" ? "bg-care-full" : (level === "半护理" ? "bg-care-half" : "bg-care-self");
  return '<span class="badge ' + bg + '">' + escapeHtml(level) + '</span>';
}
function elderStatusBadge(status){
  return '<span class="badge ' + (status === "在住" ? "bg-success" : "bg-secondary") + '">' + escapeHtml(status) + '</span>';
}
function deviceStatusBadge(status){
  var cls = status === "正常" ? "bg-success" : (status === "离线" ? "bg-secondary" : "bg-danger");
  return '<span class="badge ' + cls + '">' + escapeHtml(status) + '</span>';
}
function alertStatusBadge(status){
  var cls = status === "待处理" ? "bg-danger" : (status === "已响应" ? "bg-success" : "bg-secondary");
  return '<span class="badge ' + cls + '">' + escapeHtml(status) + '</span>';
}
function reportStatusBadge(status){
  return '<span class="badge ' + (status === "未查阅" ? "bg-warning text-dark" : "bg-success") + '">' + escapeHtml(status) + '</span>';
}
function batteryPip(b){
  if (b === null || b === undefined) return "—";
  var cls = b < 20 ? "bg-danger" : (b < 50 ? "bg-warning text-dark" : "bg-success");
  return '<span class="badge ' + cls + '">' + b + '%</span>';
}

/* ---- Bootstrap Modal 封装 ---- */
var Modal = {
  open: function(title, bodyHtml, footButtons){
    document.getElementById("modalTitle").textContent = title;
    document.getElementById("modalBody").innerHTML = bodyHtml;
    var foot = document.getElementById("modalFoot");
    foot.innerHTML = "";
    (footButtons || []).forEach(function(b){
      var btn = document.createElement("button");
      btn.className = "btn " + (b.cls || "btn-outline-secondary") + " btn-sm";
      btn.textContent = b.label;
      btn.addEventListener("click", b.onClick);
      foot.appendChild(btn);
    });
    if (_appModal) _appModal.show();
  },
  close: function(){
    if (_appModal) _appModal.hide();
  },
  showFormError: function(msg){
    var modalBody = document.getElementById("modalBody");
    if (!modalBody) return;
    var box = modalBody.querySelector(".form-error");
    if (box) { box.textContent = msg; box.style.display = "block"; }
    else { showToast(msg, "error"); }
  }
};

/* ---- 确认弹窗 ---- */
function confirmModal(title, message, onConfirm){
  Modal.open(title, '<p class="text-secondary" style="font-size:.9rem;">' + escapeHtml(message) + '</p>', [
    {label:"取消", cls:"btn-outline-secondary", onClick: Modal.close},
    {label:"确认", cls:"btn-danger", onClick: function(){ Modal.close(); onConfirm(); }},
  ]);
}

/* ---- 空状态 ---- */
function emptyState(text){
  return '<div class="empty-state"><div class="big">· 暂无数据 ·</div>' + escapeHtml(text || "") + '</div>';
}

/* ---- 时间格式化 ---- */
function fmtTime(t){
  if (!t) return "—";
  return String(t).replace("T", " ");
}
