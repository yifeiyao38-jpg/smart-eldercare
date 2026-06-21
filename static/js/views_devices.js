/* views_devices.js —— 设备管理 */

function renderDevices(container){
  container.innerHTML = '<div class="empty-state">加载中...</div>';
  var u = AppState.user;
  var canEdit = u.role === "admin_staff";

  Api.get("/api/devices").then(function(list){
    // 统计
    var types = {}; list.forEach(function(d){ types[d.device_type] = (types[d.device_type]||0)+1; });
    var bound = list.filter(function(d){return d.elderly_id;}).length;
    var health = { "正常":0, "离线":0, "故障":0 };
    list.forEach(function(d){ health[d.device_status] = (health[d.device_status]||0)+1; });

    var html = '<div class="row g-2 mb-3">' +
      '<div class="col-md-4"><div class="card"><div class="card-body pb-1"><h6 class="card-subtitle mb-1 text-secondary" style="font-size:.75rem;">设备类型分布</h6><div id="devTypePie" style="height:120px;"></div></div></div></div>' +
      '<div class="col-md-4"><div class="card"><div class="card-body pb-1"><h6 class="card-subtitle mb-1 text-secondary" style="font-size:.75rem;">设备状态</h6><div id="devStatusPie" style="height:120px;"></div></div></div></div>' +
      '<div class="col-md-4"><div class="card"><div class="card-body text-center" style="padding-top:1rem;"><h6 class="card-subtitle mb-1 text-secondary" style="font-size:.75rem;">绑定率</h6><div style="font-size:2rem;font-weight:700;color:#198754;">' + Math.round(bound/list.length*100) + '%</div><div class="text-secondary" style="font-size:.8rem;">' + bound + '/' + list.length + ' 台已绑定</div></div></div></div>' +
      '</div>';

    html += '<div class="card"><div class="card-body">';
    html += '<div class="table-toolbar"><span class="text-secondary" style="font-size:.85rem;">共 ' + list.length + ' 台设备</span>' +
      (canEdit ? '<button class="btn btn-primary btn-sm" id="addDeviceBtn"><i class="bi bi-plus-lg me-1"></i>新增设备</button>' : '') + '</div>';
    if (list.length === 0) {
      html += emptyState("暂无设备记录");
    } else {
      html += '<div class="table-responsive"><table class="table table-hover table-striped table-sm align-middle mb-0"><thead class="table-light"><tr><th>设备编号</th><th>类型</th><th>MAC地址</th>' +
        '<th>状态</th><th>电量</th><th>绑定老人</th><th>最后上报</th>' + (canEdit ? '<th>操作</th>' : '') + '</tr></thead><tbody>';
      list.forEach(function(d){
        html += '<tr><td class="text-secondary" style="font-size:.82rem;">' + d.id + '</td><td>' + escapeHtml(d.device_type) + '</td><td><code style="font-size:.78rem;">' + escapeHtml(d.mac_address) + '</code></td>' +
          '<td>' + deviceStatusBadge(d.device_status) + '</td><td>' + batteryPip(d.battery) + '</td>' +
          '<td>' + (d.elderly_name ? escapeHtml(d.elderly_name) + "（" + d.room_no + "）" : '<span class="badge bg-secondary">未绑定</span>') + '</td>' +
          '<td>' + fmtTime(d.last_report_time) + '</td>';
        if (canEdit) {
          html += '<td>' + (d.elderly_id
            ? '<button class="link-btn" data-unbind="' + d.id + '">解绑</button>'
            : '<button class="link-btn" data-bind="' + d.id + '">绑定老人</button>') + '</td>';
        }
        html += '</tr>';
      });
      html += '</tbody></table></div>';
    }
    html += '</div></div>';
    container.innerHTML = html;

    // 渲染统计图表
    renderSimplePie("devTypePie", Object.keys(types).map(function(k){return {name:k,value:types[k]};}));
    renderSimplePie("devStatusPie", Object.keys(health).filter(function(k){return health[k]>0;}).map(function(k){return {name:k,value:health[k]};}), {});

    if (canEdit) {
      document.getElementById("addDeviceBtn").addEventListener("click", openDeviceForm);
      container.querySelectorAll("[data-bind]").forEach(function(btn){
        btn.addEventListener("click", function(){ openBindModal(btn.dataset.bind); });
      });
      container.querySelectorAll("[data-unbind]").forEach(function(btn){
        btn.addEventListener("click", function(){
          confirmModal("确认解绑", "确认要解除该设备与老人的绑定关系吗？", function(){
            Api.post("/api/devices/" + btn.dataset.unbind + "/unbind").then(function(){
              showToast("已解绑", "success");
              renderDevices(container);
            }).catch(function(e){ showToast(e.message, "error"); });
          });
        });
      });
    }
  }).catch(function(e){ container.innerHTML = emptyState(e.message); });
}

function openDeviceForm(){
  var bodyHtml = '<div class="form-error"></div><div class="form-grid">' +
    field("设备类型", selectHtml("d_type", ["智能手环","床位传感器"], "智能手环")) +
    field("MAC地址", '<input class="form-control form-control-sm" id="d_mac" placeholder="AA:BB:CC:00:00:0X">') +
    field("固件版本", '<input class="form-control form-control-sm" id="d_firmware" value="v1.0.0">') +
    field("生产日期", '<input class="form-control form-control-sm" id="d_produce_date" type="date" value="' + new Date().toISOString().slice(0,10) + '">') +
    '</div>';
  Modal.open("新增设备", bodyHtml, [
    {label:"取消", cls:"btn-ghost", onClick: Modal.close},
    {label:"创建", cls:"btn-primary", onClick: function(){
      var data = {
        device_type: document.getElementById("d_type").value,
        mac_address: document.getElementById("d_mac").value.trim(),
        firmware: document.getElementById("d_firmware").value.trim(),
        produce_date: document.getElementById("d_produce_date").value,
      };
      Api.post("/api/devices", data).then(function(){
        Modal.close();
        showToast("设备已创建", "success");
        renderDevices(document.getElementById("content"));
      }).catch(function(e){ Modal.showFormError(e.message); });
    }},
  ]);
}

function openBindModal(deviceId){
  Api.get("/api/elderly").then(function(elders){
    var candidates = elders.filter(function(e){ return e.status === "在住"; });
    if (candidates.length === 0) {
      Modal.open("绑定老人", emptyState("没有可绑定的在住老人"), [{label:"关闭", cls:"btn-ghost", onClick: Modal.close}]);
      return;
    }
    var optionsHtml = candidates.map(function(e){
      return '<option value="' + e.id + '">' + e.id + " · " + escapeHtml(e.name) + "（" + e.room_no + "）" + '</option>';
    }).join("");
    var bodyHtml = '<div class="form-error"></div><div class="form-grid"><div class="full">' +
      '<label class="form-label" style="font-size:.82rem;">选择要绑定的老人</label><select class="form-select form-select-sm" id="bindElderlySelect">' + optionsHtml + '</select>' +
      '<p class="text-secondary mt-2" style="font-size:.78rem;">注：若该老人已绑定其他设备，系统会提示先解绑。</p>' +
      '</div></div>';
    Modal.open("绑定设备 " + deviceId, bodyHtml, [
      {label:"取消", cls:"btn-ghost", onClick: Modal.close},
      {label:"确认绑定", cls:"btn-primary", onClick: function(){
        var eid = document.getElementById("bindElderlySelect").value;
        Api.post("/api/devices/" + deviceId + "/bind", {elderly_id: eid}).then(function(){
          Modal.close();
          showToast("绑定成功", "success");
          renderDevices(document.getElementById("content"));
        }).catch(function(e){ Modal.showFormError(e.message); });
      }},
    ]);
  });
}
