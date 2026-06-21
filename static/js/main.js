/* main.js —— 应用启动、路由、AdminLTE 导航适配 */

var RENDERERS = {
  overview: renderOverview,
  elderly: renderElderly,
  devices: renderDevices,
  monitor: renderMonitor,
  alerts: renderAlerts,
  thresholds: renderThresholds,
  reports: renderReports,
};

document.addEventListener("DOMContentLoaded", function(){
  Api.get("/api/me").then(function(res){
    AppState.user = res.user;
    try {
      initShell();
    } catch(e) {
      console.error("initShell error:", e);
      // 把错误发到服务器日志
      fetch("/api/log_error", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({error: e.message, stack: e.stack})});
      // 仍然跳转回登录
      window.location.href = "/";
    }
  }).catch(function(e){
    console.error("api/me failed:", e);
    window.location.href = "/";
  });
});

function initShell(){
  var u = AppState.user;
  var firstChar = u.name ? u.name.charAt(0) : "?";

  // 用户信息
  document.getElementById("userDisplayName").textContent = u.name;
  document.getElementById("userAvatar").textContent = firstChar;
  document.getElementById("userAvatarLarge").textContent = firstChar;
  document.getElementById("userMenuName").textContent = u.name;
  document.getElementById("userMenuRole").textContent = (u.role_cn || "") + (u.duty_status ? " · " + u.duty_status : "");

  // 构建导航
  var nav = NAV_CONFIG[u.role] || [];
  var navList = document.getElementById("navList");
  navList.innerHTML = nav.map(function(item){
    var iconMap = {
      "home": "bi-house-door",
      "users": "bi-people",
      "device": "bi-tablet",
      "pulse": "bi-activity",
      "bell": "bi-bell",
      "doc": "bi-file-text",
      "slider": "bi-sliders",
    };
    var icon = iconMap[item.icon] || "bi-circle";
    return '<li class="nav-item">' +
      '<a href="#' + item.key + '" class="nav-link" data-key="' + item.key + '">' +
        '<i class="nav-icon bi ' + icon + '"></i>' +
        '<p>' + item.label + '</p>' +
      '</a></li>';
  }).join("");

  // 导航点击路由
  navList.querySelectorAll(".nav-link").forEach(function(el){
    el.addEventListener("click", function(e){
      e.preventDefault();
      var key = el.dataset.key;
      if (key) {
        location.hash = key;
      }
    });
  });

  // 登出（两个入口：下拉菜单 + 头部快捷按钮）
  function doLogout(){
    Api.post("/api/logout").then(function(){
      // 用 replace 而非 href，避免登录页被存入 bfcache
      window.location.replace("/");
    });
  }
  document.getElementById("logoutBtn").addEventListener("click", doLogout);
  var qlb = document.getElementById("quickLogoutBtn");
  if (qlb) qlb.addEventListener("click", doLogout);

  // ECharts 窗口缩放自适应
  window.addEventListener("resize", function(){
    if (typeof echarts !== "undefined") {
      document.querySelectorAll("[_echarts_instance_]").forEach(function(dom){
        var chart = echarts.getInstanceByDom(dom);
        if (chart) chart.resize();
      });
    }
  });

  // 时钟
  startClock();
  // 预警角标
  refreshAlertBadge();
  setInterval(refreshAlertBadge, 6000);

  // hash 路由
  window.addEventListener("hashchange", route);
  var initialKey = (location.hash || "").replace("#", "") || (nav[0] ? nav[0].key : "overview");
  if (!nav.some(function(n){ return n.key === initialKey; })) initialKey = nav[0] ? nav[0].key : "overview";
  location.hash = initialKey;
  route();
}

function route(){
  var u = AppState.user;
  var nav = NAV_CONFIG[u.role] || [];
  var key = (location.hash || "").replace("#", "");
  if (!nav.some(function(n){ return n.key === key; })) {
    key = nav[0] ? nav[0].key : "overview";
  }

  // 更新导航高亮
  document.querySelectorAll("#navList .nav-link").forEach(function(el){
    el.classList.toggle("active", el.dataset.key === key);
  });

  // 页面标题
  var titles = {
    overview: "总览", elderly: "老人档案管理", devices: "设备管理",
    monitor: "实时监测大屏", alerts: "预警中心",
    thresholds: "预警阈值配置", reports: "健康报告与诊断",
  };
  document.getElementById("pageTitle").textContent = titles[key] || "";

  // 清除旧定时器
  if (AppState.activeInterval) {
    clearInterval(AppState.activeInterval);
    AppState.activeInterval = null;
  }

  var renderer = RENDERERS[key];
  var content = document.getElementById("content");
  if (renderer) {
    renderer(content);
  } else {
    content.innerHTML = emptyState("页面不存在");
  }
}

function startClock(){
  var weekdays = ["星期日","星期一","星期二","星期三","星期四","星期五","星期六"];
  function tick(){
    var d = new Date();
    var pad = function(n){ return n < 10 ? "0" + n : "" + n; };
    document.getElementById("clock").textContent =
      d.getFullYear() + "-" + pad(d.getMonth()+1) + "-" + pad(d.getDate()) + " " +
      pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()) + " " + weekdays[d.getDay()];
  }
  tick();
  setInterval(tick, 1000);
}

function refreshAlertBadge(){
  Api.get("/api/dashboard/stats").then(function(stats){
    var n = stats.pending_alerts || 0;
    var badge = document.getElementById("alertBadgeCount");
    var header = document.getElementById("alertDropHeader");
    if (badge) {
      badge.textContent = n;
      badge.style.display = n > 0 ? "inline" : "none";
    }
    if (header) {
      header.textContent = n > 0 ? "待处理预警 " + n + " 条" : "暂无待处理预警";
    }
  }).catch(function(){});
}
