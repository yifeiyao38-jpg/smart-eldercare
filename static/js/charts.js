/* charts.js —— SVG + ECharts 图表函数 */

/* ========= 手写 SVG 图表（兼容保留，离线也能用） ========= */

/**
 * 生成一条简单折线图 SVG。
 * points: 数字数组
 * opts: {width,height,color,labels,unit,padTop,padBottom}
 */
function buildLineChart(points, opts){
  opts = opts || {};
  var W = opts.width || 320, H = opts.height || 150;
  var padL = 6, padR = 6, padT = opts.padTop || 18, padB = opts.padBottom || 22;
  var color = opts.color || "var(--pine)";
  if (!points || points.length === 0) {
    return '<svg viewBox="0 0 ' + W + ' ' + H + '"><text x="50%" y="50%" text-anchor="middle" font-size="12" fill="var(--ink-soft)">暂无数据</text></svg>';
  }
  var vals = points.filter(function(v){ return v !== null && v !== undefined; });
  var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
  if (min === max) { min -= 1; max += 1; }
  var span = max - min;
  var innerW = W - padL - padR, innerH = H - padT - padB;
  var stepX = points.length > 1 ? innerW / (points.length - 1) : 0;

  function xAt(i){ return padL + i * stepX; }
  function yAt(v){ return padT + innerH - ((v - min) / span) * innerH; }

  var coords = points.map(function(v, i){ return [xAt(i), yAt(v)]; });
  var pathD = coords.map(function(c, i){ return (i === 0 ? "M" : "L") + c[0].toFixed(1) + "," + c[1].toFixed(1); }).join(" ");
  var areaD = pathD + " L" + coords[coords.length-1][0].toFixed(1) + "," + (padT+innerH) +
              " L" + coords[0][0].toFixed(1) + "," + (padT+innerH) + " Z";

  var dots = coords.map(function(c, i){
    var isLast = i === coords.length - 1;
    return '<circle cx="' + c[0].toFixed(1) + '" cy="' + c[1].toFixed(1) + '" r="' + (isLast ? 3.4 : 2.2) +
           '" fill="' + color + '"' + (isLast ? ' stroke="#fff" stroke-width="1.2"' : ' opacity="0.55"') + '/>';
  }).join("");

  var labelsHtml = "";
  if (opts.labels && opts.labels.length === points.length) {
    var showEvery = Math.ceil(points.length / 6);
    labelsHtml = coords.map(function(c, i){
      if (i % showEvery !== 0 && i !== coords.length - 1) return "";
      return '<text x="' + c[0].toFixed(1) + '" y="' + (H - 6) + '" font-size="10" text-anchor="middle" fill="var(--ink-soft)">' +
             escapeHtml(opts.labels[i]) + '</text>';
    }).join("");
  }

  var lastVal = vals[vals.length - 1];
  var topLabel = '<text x="' + padL + '" y="13" font-size="11" fill="' + color + '" font-weight="700">' +
                 lastVal + (opts.unit || "") + '</text>';

  var gradId = "grad" + Math.random().toString(36).slice(2, 8);
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' +
    '<defs><linearGradient id="' + gradId + '" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0%" stop-color="' + color + '" stop-opacity="0.22"/>' +
    '<stop offset="100%" stop-color="' + color + '" stop-opacity="0"/></linearGradient></defs>' +
    '<path d="' + areaD + '" fill="url(#' + gradId + ')" stroke="none"/>' +
    '<path d="' + pathD + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
    dots + labelsHtml + topLabel +
    '</svg>';
}

/**
 * 监测大屏卡片上的"心电"动效：纯装饰性的连续波形滚动，表示"数据正在实时采集中"。
 * 通过把两段相同波形拼接后用 CSS 动画整体左移 50%，实现无缝循环滚动。
 */
function ecgWaveSvg(alerting){
  var unit = "M0,13 L8,13 L11,5 L15,13 L18,21 L21,9 L24,13 L40,13 L48,13 L51,5 L55,13 L58,21 L61,9 L64,13 L80,13";
  var color = alerting ? "var(--coral)" : "var(--pine)";
  return '<svg viewBox="0 0 160 26" preserveAspectRatio="none">' +
    '<g class="ecg-scroll">' +
    '<path class="ecg-line" d="' + unit + '" style="stroke:' + color + '"/>' +
    '<path class="ecg-line" d="' + unit + '" transform="translate(80,0)" style="stroke:' + color + '"/>' +
    '</g></svg>';
}

/* ========= ECharts 交互图表（支持异步加载排队） ========= */

function _echarts(fn){
  if (typeof echarts !== "undefined") { try{ fn(); }catch(e){} }
  else if (window._echartsQueue) { window._echartsQueue.push(fn); }
}

/**
 * 渲染预警每日趋势折线图
 * @param {string} domId 容器元素 ID
 * @param {Array} alerts 预警记录数组
 * @param {number} days 回溯天数
 */
function renderAlertTrend(domId, alerts, days){
  _echarts(function(){
    days = days || 7;
    var dateList = [];
    for (var i = days - 1; i >= 0; i--) {
      var d = new Date();
      d.setDate(d.getDate() - i);
      var m = String(d.getMonth() + 1).padStart(2, "0");
      var day = String(d.getDate()).padStart(2, "0");
      dateList.push(d.getFullYear() + "-" + m + "-" + day);
    }
    var counts = dateList.map(function(dateStr){
      return (alerts || []).filter(function(a){
        return a.trigger_time && a.trigger_time.indexOf(dateStr) === 0;
      }).length;
    });
    var labels = dateList.map(function(d){ return d.slice(5); });

    var dom = document.getElementById(domId);
    if (!dom) return;
    dom.innerHTML = "";

    var chart = echarts.getInstanceByDom(dom) || echarts.init(dom);
    chart.setOption({
      tooltip: { trigger: "axis", formatter: function(params){ var p=params[0]; return p.axisValue+"<br/>预警次数：<b>"+p.value+"</b>"; } },
      grid: { left: 40, right: 16, top: 28, bottom: 24 },
      xAxis: { type: "category", data: labels, axisLabel: { fontSize: 11, color: "#6c757d" }, axisLine: { lineStyle: { color: "#dee2e6" } } },
      yAxis: { type: "value", minInterval: 1, axisLabel: { fontSize: 11, color: "#6c757d" }, splitLine: { lineStyle: { color: "#f0f0f0", type: "dashed" } } },
      series: [{ type: "line", data: counts, smooth: true, areaStyle: { color: "rgba(25,135,84,0.12)" }, lineStyle: { color: "#198754", width: 2.5 }, itemStyle: { color: "#198754" }, symbol: "circle", symbolSize: 6 }]
    });
  });
}

/**
 * 渲染预警类型分布饼图
 * @param {string} domId 容器元素 ID
 * @param {Array} alerts 预警记录数组
 */
function renderAlertTypePie(domId, alerts){
  _echarts(function(){
    var typeMap = {};
    (alerts || []).forEach(function(a){ typeMap[a.alert_type] = (typeMap[a.alert_type] || 0) + 1; });
    var data = Object.keys(typeMap).map(function(k){ return { name: k, value: typeMap[k] }; });
    if (data.length === 0) data = [{ name: "暂无数据", value: 1 }];
    var dom = document.getElementById(domId);
    if (!dom) return;
    dom.innerHTML = "";
    var chart = echarts.getInstanceByDom(dom) || echarts.init(dom);
    chart.setOption({
      tooltip: { trigger: "item", formatter: function(p){ return p.name + "<br/>" + p.value + " 次"; } },
      series: [{
        type: "pie", radius: ["38%", "62%"], center: ["50%", "50%"],
        avoidLabelOverlap: true,
        label: { show: true, formatter: "{b}：{c}次", fontSize: 11, color: "#495057" },
        emphasis: { label: { show: true, fontSize: 13, fontWeight: "bold" }, itemStyle: { shadowBlur: 10, shadowColor: "rgba(0,0,0,0.15)" } },
        data: data,
        color: ["#dc3545", "#fd7e14", "#198754", "#0d6efd", "#6f42c1"],
      }]
    });
  });
}

/**
 * 渲染体征趋势图（可多指标叠加）
 * @param {string} domId 容器元素 ID
 * @param {Array} vitalsList 体征记录列表（含 heart_rate, spo2, sbp, dbp 等字段）
 * @param {Object} opts 选项 { metrics: ["heart_rate"], labels: [], colors: {}, units: {} }
 */
function renderVitalsTrend(domId, vitalsList, opts){
  _echarts(function(){
    if (!vitalsList || vitalsList.length < 2) return;
    opts = opts || {};
    var metrics = opts.metrics || ["heart_rate"];
    var unitMap = opts.units || {};
    var colorMap = opts.colors || {};
    var rev = vitalsList.slice().reverse();
    var dom = document.getElementById(domId);
    if (!dom) return;
    dom.innerHTML = "";
    var chart = echarts.getInstanceByDom(dom) || echarts.init(dom);
    var series = metrics.map(function(m, idx){
      var nameMap = { heart_rate: "心率", spo2: "血氧", sbp: "收缩压", dbp: "舒张压" };
      var defaultColor = ["#198754", "#0d6efd", "#dc3545", "#fd7e14"];
      return { name: nameMap[m] || m, type: "line", smooth: true, data: rev.map(function(r){ return r[m]; }), symbol: "circle", symbolSize: 4, lineStyle: { width: 2, color: colorMap[m] || defaultColor[idx % 4] }, itemStyle: { color: colorMap[m] || defaultColor[idx % 4] } };
    });
    var labels = rev.map(function(r){ var t=r.collect_time||""; return t.length>16 ? t.slice(11,16) : t; });
    chart.setOption({
      tooltip: { trigger: "axis", formatter: function(params){ var t=params[0]?params[0].axisValue:""; return t+"<br/>"+params.map(function(p){ return p.marker+" "+p.seriesName+": <b>"+p.value+"</b> "+(unitMap[p.seriesName]||""); }).join("<br/>"); } },
      legend: { show: series.length > 1, bottom: 0, textStyle: { fontSize: 11 } },
      grid: { left: 40, right: 12, top: 24, bottom: series.length > 1 ? 32 : 20 },
      xAxis: { type: "category", data: labels, axisLabel: { fontSize: 10, color: "#6c757d" } },
      yAxis: { type: "value", axisLabel: { fontSize: 10, color: "#6c757d" }, splitLine: { lineStyle: { color: "#f0f0f0", type: "dashed" } } },
      series: series,
    });
  });
}

/* ========= 通用统计图表 ========= */

function renderSimplePie(domId, data, opts){
  _echarts(function(){
    if (!data || data.length === 0) return;
    opts = opts || {};
    var dom = document.getElementById(domId);
    if (!dom) return;
    dom.innerHTML = "";
    var chart = echarts.getInstanceByDom(dom) || echarts.init(dom);
    chart.setOption({
      tooltip: { trigger: "item", formatter: function(p){ return p.name + "<br/>" + p.value + " 例"; } },
      series: [{
        type: "pie", radius: ["35%", "62%"], center: ["50%", "50%"],
        avoidLabelOverlap: true,
        label: { show: true, formatter: "{b}\n{d}%", fontSize: 11, color: "#495057" },
        emphasis: { label: { show: true, fontSize: 13, fontWeight: "bold" } },
        data: data,
        color: opts.colors || ["#198754","#fd7e14","#dc3545","#0d6efd","#6f42c1","#20c997"],
      }]
    });
  });
}

function renderStatBar(domId, categories, seriesData, opts){
  _echarts(function(){
    if (!categories || categories.length === 0) return;
    opts = opts || {};
    var dom = document.getElementById(domId);
    if (!dom) return;
    dom.innerHTML = "";
    var chart = echarts.getInstanceByDom(dom) || echarts.init(dom);
    if (Array.isArray(seriesData) && typeof seriesData[0] === "number") {
      seriesData = [{ name: "", data: seriesData }];
    }
    var series = seriesData.map(function(s, i){
      var defaultColors = ["#198754","#0d6efd","#fd7e14","#dc3545","#6f42c1"];
      return {
        name: s.name || "",
        type: "bar",
        data: s.data,
        barWidth: "60%",
        itemStyle: { color: s.color || defaultColors[i % defaultColors.length], borderRadius: [4,4,0,0] },
      };
    });
    var option = {
      tooltip: { trigger: "axis", formatter: function(params){ return params.map(function(p){ return (p.seriesName?p.seriesName+": ":"") + "<b>" + p.value + "</b>" + (opts.unit||""); }).join("<br/>"); } },
      grid: { left: 36, right: 12, top: 12, bottom: 24 },
      xAxis: { type: "category", data: categories, axisLabel: { fontSize: 10, color: "#6c757d", interval: 0, rotate: categories.length > 5 ? 35 : 0 } },
      yAxis: { type: "value", axisLabel: { fontSize: 10, color: "#6c757d" }, splitLine: { lineStyle: { color: "#f0f0f0", type: "dashed" } } },
      series: series,
    };
    if (series.length > 1) option.legend = { show: true, bottom: 0, textStyle: { fontSize: 10 } };
    chart.setOption(option);
  });
}
