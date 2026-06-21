# -*- coding: utf-8 -*-
"""
app.py
医养结合"智慧康养"——老人生命体征监测与预警系统  后端主程序

技术栈：Python Flask + SQLite（B/S 架构中的 Server 端：业务逻辑 + 数据库）
前端：原生 HTML/CSS/JS，通过 fetch 调用下面的 REST API（B/S 架构中的 Browser 端）

启动方式：
    pip install flask
    python app.py
浏览器打开 http://127.0.0.1:5000 即可使用。
"""
import json
import functools
import datetime
import random

from flask import Flask, request, jsonify, session, send_from_directory

import db as dbm
import rules
import simulator

app = Flask(__name__, static_folder="static", static_url_path="/static")
app.secret_key = "smart-eldercare-course-demo-secret-key"  # 课程演示用，生产环境需用随机密钥并保密

ROLE_TABLE = {
    "admin_staff": "admin_staff",
    "medical_staff": "medical_staff",
    "doctor": "doctor",
    "system_admin": "system_admin",
    "family_member": "family_member",
}

ROLE_NAME_CN = {
    "admin_staff": "行政人员",
    "medical_staff": "医护人员",
    "doctor": "医生",
    "system_admin": "系统管理员",
    "family_member": "家属",
}


# ---------------------------------------------------------------------------
# 鉴权工具
# ---------------------------------------------------------------------------
def current_user():
    return session.get("user")


def require_role(*roles):
    def deco(fn):
        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            u = current_user()
            if not u:
                return jsonify({"error": "未登录"}), 401
            if roles and u["role"] not in roles:
                return jsonify({"error": "无权限访问该功能"}), 403
            return fn(*args, **kwargs)
        return wrapper
    return deco


def require_login(fn):
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        if not current_user():
            return jsonify({"error": "未登录"}), 401
        return fn(*args, **kwargs)
    return wrapper


# ---------------------------------------------------------------------------
# 页面路由（静态前端）
# ---------------------------------------------------------------------------
@app.route("/")
def serve_login():
    return send_from_directory("static", "login.html")


@app.route("/app")
def serve_app():
    return send_from_directory("static", "index.html")


# ---------------------------------------------------------------------------
# 登录 / 登出
# ---------------------------------------------------------------------------
@app.route("/api/login", methods=["POST"])
def api_login():
    data = request.get_json(force=True) or {}
    account = (data.get("account") or "").strip()
    password = data.get("password") or ""
    if not account or not password:
        return jsonify({"error": "请输入账号和密码"}), 400
    pw_hash = dbm.hash_pw(password)
    conn = dbm.get_conn()
    for role, table in ROLE_TABLE.items():
        row = conn.execute(
            f"SELECT * FROM {table} WHERE login_account=?", (account,)
        ).fetchone()
        if row:
            if row["password"] != pw_hash:
                conn.close()
                return jsonify({"error": "账号或密码错误"}), 401
            if row["status"] not in ("在职", "正常"):
                conn.close()
                return jsonify({"error": "该账号已停用，请联系管理员"}), 403
            user = dict(row)
            user.pop("password", None)
            user["role"] = role
            user["role_cn"] = ROLE_NAME_CN[role]
            session["user"] = user
            dbm.log_action(conn, role, user["id"], user["name"], "登录系统")
            conn.commit()
            conn.close()
            return jsonify({"user": user})
    conn.close()
    return jsonify({"error": "账号不存在"}), 401


@app.route("/api/logout", methods=["POST"])
def api_logout():
    session.pop("user", None)
    return jsonify({"ok": True})


@app.route("/api/me")
def api_me():
    u = current_user()
    if not u:
        return jsonify({"error": "未登录"}), 401
    return jsonify({"user": u})


# ---------------------------------------------------------------------------
# 总览统计
# ---------------------------------------------------------------------------
@app.route("/api/dashboard/stats")
@require_login
def api_dashboard_stats():
    conn = dbm.get_conn()
    u = current_user()
    if u["role"] == "family_member":
        eid = u.get("elderly_id")
        elder_count = 1 if eid else 0
        pending = conn.execute(
            "SELECT COUNT(*) c FROM alert_log WHERE elderly_id=? AND status='待处理'", (eid,)
        ).fetchone()["c"] if eid else 0
        today_alerts = conn.execute(
            "SELECT COUNT(*) c FROM alert_log WHERE elderly_id=? AND trigger_time LIKE ?",
            (eid, dbm.today_str() + "%"),
        ).fetchone()["c"] if eid else 0
        unread_reports = conn.execute(
            "SELECT COUNT(*) c FROM health_report WHERE elderly_id=? AND read_status='未查阅'", (eid,)
        ).fetchone()["c"] if eid else 0
        conn.close()
        return jsonify({
            "elder_count": elder_count, "device_online": None,
            "pending_alerts": pending, "today_alerts": today_alerts,
            "unread_reports": unread_reports,
        })

    elder_count = conn.execute("SELECT COUNT(*) c FROM elderly WHERE status='在住'").fetchone()["c"]
    device_total = conn.execute("SELECT COUNT(*) c FROM wearable_device").fetchone()["c"]
    device_bound = conn.execute("SELECT COUNT(*) c FROM wearable_device WHERE elderly_id IS NOT NULL").fetchone()["c"]
    pending = conn.execute("SELECT COUNT(*) c FROM alert_log WHERE status='待处理'").fetchone()["c"]
    today_alerts = conn.execute(
        "SELECT COUNT(*) c FROM alert_log WHERE trigger_time LIKE ?", (dbm.today_str() + "%",)
    ).fetchone()["c"]
    unread_reports = conn.execute("SELECT COUNT(*) c FROM health_report WHERE read_status='未查阅'").fetchone()["c"]
    low_battery = conn.execute("SELECT COUNT(*) c FROM wearable_device WHERE battery < 20").fetchone()["c"]
    conn.close()
    return jsonify({
        "elder_count": elder_count, "device_total": device_total, "device_bound": device_bound,
        "pending_alerts": pending, "today_alerts": today_alerts,
        "unread_reports": unread_reports, "low_battery": low_battery,
    })


# ---------------------------------------------------------------------------
# 老人档案管理（对应报告 P1）
# ---------------------------------------------------------------------------
def elder_to_dict(row):
    d = dict(row)
    return d


@app.route("/api/elderly", methods=["GET"])
@require_login
def api_elderly_list():
    u = current_user()
    conn = dbm.get_conn()
    if u["role"] == "family_member":
        rows = conn.execute("SELECT * FROM elderly WHERE id=?", (u.get("elderly_id"),)).fetchall()
    else:
        rows = conn.execute("SELECT * FROM elderly ORDER BY id").fetchall()
    conn.close()
    return jsonify([elder_to_dict(r) for r in rows])


@app.route("/api/elderly/<eid>", methods=["GET"])
@require_login
def api_elderly_detail(eid):
    u = current_user()
    if u["role"] == "family_member" and u.get("elderly_id") != eid:
        return jsonify({"error": "无权查看该老人信息"}), 403
    conn = dbm.get_conn()
    row = conn.execute("SELECT * FROM elderly WHERE id=?", (eid,)).fetchone()
    if not row:
        conn.close()
        return jsonify({"error": "老人不存在"}), 404
    device = conn.execute("SELECT * FROM wearable_device WHERE elderly_id=?", (eid,)).fetchone()
    latest_vital = conn.execute(
        "SELECT * FROM vitals_log WHERE elderly_id=? ORDER BY id DESC LIMIT 1", (eid,)
    ).fetchone()
    pending_alerts = conn.execute(
        "SELECT COUNT(*) c FROM alert_log WHERE elderly_id=? AND status='待处理'", (eid,)
    ).fetchone()["c"]
    conn.close()
    return jsonify({
        "elder": elder_to_dict(row),
        "device": dict(device) if device else None,
        "latest_vital": dict(latest_vital) if latest_vital else None,
        "pending_alerts": pending_alerts,
    })


REQUIRED_ELDER_FIELDS = ["name", "id_card", "gender", "age", "room_no", "care_level",
                          "emergency_contact", "contact_phone", "admit_date"]


@app.route("/api/elderly", methods=["POST"])
@require_role("admin_staff")
def api_elderly_create():
    data = request.get_json(force=True) or {}
    missing = [f for f in REQUIRED_ELDER_FIELDS if not str(data.get(f, "")).strip()]
    if missing:
        return jsonify({"error": f"以下字段不能为空：{', '.join(missing)}"}), 400
    if data["care_level"] not in ("自理", "半护理", "全护理"):
        return jsonify({"error": "护理级别取值必须为：自理/半护理/全护理"}), 400
    conn = dbm.get_conn()
    new_id = dbm.gen_id(conn, "elderly")
    u = current_user()
    conn.execute(
        "INSERT INTO elderly (id,name,id_card,gender,age,room_no,care_level,history,allergy,"
        "emergency_contact,contact_phone,admit_date,status,created_by,created_at) "
        "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (new_id, data["name"], data["id_card"], data["gender"], int(data["age"]), data["room_no"],
         data["care_level"], data.get("history", ""), data.get("allergy", ""),
         data["emergency_contact"], data["contact_phone"], data["admit_date"], "在住",
         u["id"], dbm.now_str()),
    )
    dbm.log_action(conn, u["role"], u["id"], u["name"], "新建老人档案", new_id)
    conn.commit()
    conn.close()
    return jsonify({"ok": True, "id": new_id})


@app.route("/api/elderly/<eid>", methods=["PUT"])
@require_role("admin_staff")
def api_elderly_update(eid):
    data = request.get_json(force=True) or {}
    if "care_level" in data and data["care_level"] not in ("自理", "半护理", "全护理"):
        return jsonify({"error": "护理级别取值必须为：自理/半护理/全护理"}), 400
    fields = ["name", "id_card", "gender", "age", "room_no", "care_level", "history",
              "allergy", "emergency_contact", "contact_phone", "admit_date"]
    sets, vals = [], []
    for f in fields:
        if f in data:
            sets.append(f"{f}=?")
            vals.append(data[f])
    if not sets:
        return jsonify({"error": "没有可更新的字段"}), 400
    conn = dbm.get_conn()
    exists = conn.execute("SELECT id FROM elderly WHERE id=?", (eid,)).fetchone()
    if not exists:
        conn.close()
        return jsonify({"error": "老人不存在"}), 404
    vals.append(eid)
    conn.execute(f"UPDATE elderly SET {', '.join(sets)} WHERE id=?", vals)
    u = current_user()
    dbm.log_action(conn, u["role"], u["id"], u["name"], "编辑老人档案", eid)
    conn.commit()
    conn.close()
    return jsonify({"ok": True})


@app.route("/api/elderly/<eid>/checkout", methods=["POST"])
@require_role("admin_staff")
def api_elderly_checkout(eid):
    conn = dbm.get_conn()
    conn.execute("UPDATE elderly SET status='退住' WHERE id=?", (eid,))
    conn.execute("UPDATE wearable_device SET elderly_id=NULL, bind_time=NULL WHERE elderly_id=?", (eid,))
    u = current_user()
    dbm.log_action(conn, u["role"], u["id"], u["name"], "老人退住", eid)
    conn.commit()
    conn.close()
    return jsonify({"ok": True})


# ---------------------------------------------------------------------------
# 设备管理（对应报告 P1 设备绑定管理）
# ---------------------------------------------------------------------------
@app.route("/api/devices", methods=["GET"])
@require_role("admin_staff", "system_admin", "medical_staff")
def api_devices_list():
    conn = dbm.get_conn()
    rows = conn.execute(
        "SELECT d.*, e.name as elderly_name, e.room_no as room_no FROM wearable_device d "
        "LEFT JOIN elderly e ON e.id = d.elderly_id ORDER BY d.id"
    ).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


@app.route("/api/devices", methods=["POST"])
@require_role("admin_staff")
def api_devices_create():
    data = request.get_json(force=True) or {}
    if not data.get("mac_address") or not data.get("device_type"):
        return jsonify({"error": "设备类型和MAC地址不能为空"}), 400
    conn = dbm.get_conn()
    dup = conn.execute("SELECT id FROM wearable_device WHERE mac_address=?", (data["mac_address"],)).fetchone()
    if dup:
        conn.close()
        return jsonify({"error": "该MAC地址已存在，设备重复"}), 400
    new_id = dbm.gen_id(conn, "wearable_device")
    conn.execute(
        "INSERT INTO wearable_device (id,device_type,mac_address,device_status,battery,"
        "last_report_time,firmware,produce_date,elderly_id,bind_time) VALUES (?,?,?,?,?,?,?,?,?,?)",
        (new_id, data["device_type"], data["mac_address"], "正常", 100, None,
         data.get("firmware", "v1.0.0"), data.get("produce_date", dbm.today_str()), None, None),
    )
    u = current_user()
    dbm.log_action(conn, u["role"], u["id"], u["name"], "新增设备", new_id)
    conn.commit()
    conn.close()
    return jsonify({"ok": True, "id": new_id})


@app.route("/api/devices/<did>/bind", methods=["POST"])
@require_role("admin_staff")
def api_devices_bind(did):
    data = request.get_json(force=True) or {}
    eid = data.get("elderly_id")
    if not eid:
        return jsonify({"error": "请指定要绑定的老人编号"}), 400
    conn = dbm.get_conn()
    device = conn.execute("SELECT * FROM wearable_device WHERE id=?", (did,)).fetchone()
    if not device:
        conn.close()
        return jsonify({"error": "设备不存在"}), 404
    if device["elderly_id"]:
        conn.close()
        return jsonify({"error": f"该设备已绑定老人 {device['elderly_id']}，请先解绑"}), 400
    elder = conn.execute("SELECT id FROM elderly WHERE id=?", (eid,)).fetchone()
    if not elder:
        conn.close()
        return jsonify({"error": "老人不存在"}), 404
    already = conn.execute("SELECT id FROM wearable_device WHERE elderly_id=?", (eid,)).fetchone()
    if already:
        conn.close()
        return jsonify({"error": "该老人已绑定其他设备，一位老人只能绑定一台设备"}), 400
    conn.execute(
        "UPDATE wearable_device SET elderly_id=?, bind_time=? WHERE id=?", (eid, dbm.now_str(), did)
    )
    u = current_user()
    dbm.log_action(conn, u["role"], u["id"], u["name"], "设备绑定", f"{did} -> {eid}")
    conn.commit()
    conn.close()
    return jsonify({"ok": True})


@app.route("/api/devices/<did>/unbind", methods=["POST"])
@require_role("admin_staff")
def api_devices_unbind(did):
    conn = dbm.get_conn()
    conn.execute("UPDATE wearable_device SET elderly_id=NULL, bind_time=NULL WHERE id=?", (did,))
    u = current_user()
    dbm.log_action(conn, u["role"], u["id"], u["name"], "设备解绑", did)
    conn.commit()
    conn.close()
    return jsonify({"ok": True})


# ---------------------------------------------------------------------------
# 实时体征 / 监测大屏（对应报告 P2 + 值班护士大屏需求）
# ---------------------------------------------------------------------------
@app.route("/api/vitals/live")
@require_role("admin_staff", "system_admin", "medical_staff", "doctor")
def api_vitals_live():
    conn = dbm.get_conn()
    rows = conn.execute(
        "SELECT e.id, e.name, e.room_no, e.care_level, e.status, d.id as device_id, "
        "d.device_status, d.battery FROM elderly e LEFT JOIN wearable_device d ON d.elderly_id = e.id "
        "WHERE e.status='在住' ORDER BY e.room_no"
    ).fetchall()
    result = []
    for r in rows:
        latest = conn.execute(
            "SELECT * FROM vitals_log WHERE elderly_id=? ORDER BY id DESC LIMIT 1", (r["id"],)
        ).fetchone()
        pending = conn.execute(
            "SELECT alert_type FROM alert_log WHERE elderly_id=? AND status='待处理' ORDER BY id DESC",
            (r["id"],),
        ).fetchall()
        result.append({
            "elderly_id": r["id"], "name": r["name"], "room_no": r["room_no"],
            "care_level": r["care_level"], "device_id": r["device_id"],
            "device_status": r["device_status"], "battery": r["battery"],
            "latest_vital": dict(latest) if latest else None,
            "pending_alerts": [p["alert_type"] for p in pending],
        })
    conn.close()
    return jsonify(result)


@app.route("/api/vitals/<eid>/recent")
@require_login
def api_vitals_recent(eid):
    u = current_user()
    if u["role"] == "family_member" and u.get("elderly_id") != eid:
        return jsonify({"error": "无权查看"}), 403
    limit = int(request.args.get("limit", 30))
    conn = dbm.get_conn()
    rows = conn.execute(
        "SELECT * FROM vitals_log WHERE elderly_id=? ORDER BY id DESC LIMIT ?", (eid, limit)
    ).fetchall()
    conn.close()
    data = [dict(r) for r in rows]
    data.reverse()
    return jsonify(data)


@app.route("/api/vitals/<eid>/daily")
@require_login
def api_vitals_daily(eid):
    u = current_user()
    if u["role"] == "family_member" and u.get("elderly_id") != eid:
        return jsonify({"error": "无权查看"}), 403
    days = int(request.args.get("days", 7))
    conn = dbm.get_conn()
    rows = conn.execute(
        "SELECT * FROM vitals_daily_summary WHERE elderly_id=? ORDER BY stat_date DESC LIMIT ?",
        (eid, days),
    ).fetchall()
    conn.close()
    data = [dict(r) for r in rows]
    data.reverse()
    return jsonify(data)


# ---------------------------------------------------------------------------
# 模拟器控制（课堂演示用：启动/暂停模拟、手动注入异常）
# ---------------------------------------------------------------------------
@app.route("/api/simulator/status")
@require_login
def api_simulator_status():
    return jsonify(simulator.STATE)


@app.route("/api/simulator/toggle", methods=["POST"])
@require_role("admin_staff", "system_admin", "medical_staff")
def api_simulator_toggle():
    simulator.STATE["running"] = not simulator.STATE["running"]
    return jsonify(simulator.STATE)


@app.route("/api/simulator/inject", methods=["POST"])
@require_role("admin_staff", "system_admin", "medical_staff")
def api_simulator_inject():
    data = request.get_json(force=True) or {}
    eid = data.get("elderly_id")
    atype = data.get("alert_type", "心率异常")
    conn = dbm.get_conn()
    device = conn.execute("SELECT id FROM wearable_device WHERE elderly_id=?", (eid,)).fetchone()
    if not device:
        conn.close()
        return jsonify({"error": "该老人尚未绑定设备，无法上报数据"}), 400
    # 立即同步生成一段异常读数序列并跑一次规则引擎，方便演示时立刻看到效果
    # 心率异常需要固定同一方向（持续偏高或偏低），否则每次读数随机摆动会导致凑不齐"连续N次"的判定条件
    variant = random.choice(["high", "low"]) if atype == "心率异常" else None
    for _ in range(3):
        hr, spo2, sbp, dbp, bed = rules.anomaly_reading(atype, variant)
        rules.insert_vitals(conn, eid, device["id"], hr, spo2, sbp, dbp, bed)
    created = rules.check_and_trigger_alert(conn, eid)
    conn.commit()
    conn.close()
    return jsonify({"ok": True, "alert_created": created})


# ---------------------------------------------------------------------------
# 预警中心（对应报告 P3 + P4）
# ---------------------------------------------------------------------------
@app.route("/api/alerts")
@require_login
def api_alerts_list():
    u = current_user()
    status = request.args.get("status")
    conn = dbm.get_conn()
    sql = ("SELECT a.*, e.name as elderly_name, e.room_no, e.care_level FROM alert_log a "
           "JOIN elderly e ON e.id = a.elderly_id WHERE 1=1")
    params = []
    if u["role"] == "family_member":
        sql += " AND a.elderly_id=?"
        params.append(u.get("elderly_id"))
    if status:
        sql += " AND a.status=?"
        params.append(status)
    eid_filter = request.args.get("elderly_id")
    if eid_filter:
        sql += " AND a.elderly_id=?"
        params.append(eid_filter)
    sql += " ORDER BY a.trigger_time DESC LIMIT 200"
    rows = conn.execute(sql, params).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


@app.route("/api/alerts/<int:aid>/handle", methods=["POST"])
@require_role("medical_staff")
def api_alerts_handle(aid):
    data = request.get_json(force=True) or {}
    desc = (data.get("handle_desc") or "").strip()
    false_alarm = bool(data.get("false_alarm"))
    if not desc:
        return jsonify({"error": "请填写处置描述"}), 400
    conn = dbm.get_conn()
    row = conn.execute("SELECT * FROM alert_log WHERE id=?", (aid,)).fetchone()
    if not row:
        conn.close()
        return jsonify({"error": "预警记录不存在"}), 404
    if row["status"] != "待处理":
        conn.close()
        return jsonify({"error": "该预警已被处理"}), 400
    trigger_time = datetime.datetime.strptime(row["trigger_time"], "%Y-%m-%d %H:%M:%S")
    now = datetime.datetime.now()
    duration = int((now - trigger_time).total_seconds())
    new_status = "误报" if false_alarm else "已响应"
    u = current_user()
    conn.execute(
        "UPDATE alert_log SET status=?, handle_desc=?, handler_id=?, handle_time=?, "
        "response_duration=?, false_alarm=? WHERE id=?",
        (new_status, desc, u["id"], dbm.now_str(), duration, 1 if false_alarm else 0, aid),
    )
    dbm.log_action(conn, u["role"], u["id"], u["name"], "处置预警", f"#{aid} -> {new_status}")
    conn.commit()
    conn.close()
    return jsonify({"ok": True})


# ---------------------------------------------------------------------------
# 预警阈值配置（对应报告 P6，仅系统管理员可改，其余角色只读）
# ---------------------------------------------------------------------------
@app.route("/api/thresholds")
@require_login
def api_thresholds_list():
    conn = dbm.get_conn()
    rows = conn.execute("SELECT * FROM alert_threshold_config ORDER BY care_level").fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


NUM_FIELDS = ["hr_upper", "hr_lower", "spo2_lower", "sbp_upper", "sbp_lower",
              "dbp_upper", "dbp_lower", "bed_pressure_threshold", "duration_required"]


@app.route("/api/thresholds/<care_level>", methods=["PUT"])
@require_role("system_admin")
def api_thresholds_update(care_level):
    data = request.get_json(force=True) or {}
    conn = dbm.get_conn()
    row = conn.execute("SELECT * FROM alert_threshold_config WHERE care_level=?", (care_level,)).fetchone()
    if not row:
        conn.close()
        return jsonify({"error": "护理级别不存在"}), 404
    merged = dict(row)
    for f in NUM_FIELDS:
        if f in data:
            try:
                merged[f] = float(data[f]) if f in ("spo2_lower", "bed_pressure_threshold") else int(data[f])
            except (TypeError, ValueError):
                conn.close()
                return jsonify({"error": f"{f} 必须是数字"}), 400
    # 合法性校验：下限不得大于上限
    if merged["hr_lower"] > merged["hr_upper"]:
        conn.close()
        return jsonify({"error": "心率下限不得大于心率上限"}), 400
    if merged["sbp_lower"] > merged["sbp_upper"]:
        conn.close()
        return jsonify({"error": "收缩压下限不得大于收缩压上限"}), 400
    if merged["dbp_lower"] > merged["dbp_upper"]:
        conn.close()
        return jsonify({"error": "舒张压下限不得大于舒张压上限"}), 400
    if merged["duration_required"] < 1:
        conn.close()
        return jsonify({"error": "持续次数要求不得小于1"}), 400
    u = current_user()
    conn.execute(
        "UPDATE alert_threshold_config SET hr_upper=?, hr_lower=?, spo2_lower=?, sbp_upper=?, "
        "sbp_lower=?, dbp_upper=?, dbp_lower=?, bed_pressure_threshold=?, duration_required=?, "
        "config_time=?, admin_id=? WHERE care_level=?",
        (merged["hr_upper"], merged["hr_lower"], merged["spo2_lower"], merged["sbp_upper"],
         merged["sbp_lower"], merged["dbp_upper"], merged["dbp_lower"], merged["bed_pressure_threshold"],
         merged["duration_required"], dbm.now_str(), u["id"], care_level),
    )
    dbm.log_action(conn, u["role"], u["id"], u["name"], "修改预警阈值配置", care_level)
    conn.commit()
    conn.close()
    return jsonify({"ok": True})


# ---------------------------------------------------------------------------
# 健康报告与诊断（对应报告 P5）
# ---------------------------------------------------------------------------
@app.route("/api/reports")
@require_login
def api_reports_list():
    u = current_user()
    conn = dbm.get_conn()
    sql = ("SELECT r.*, e.name as elderly_name, e.room_no FROM health_report r "
           "JOIN elderly e ON e.id = r.elderly_id WHERE 1=1")
    params = []
    if u["role"] == "family_member":
        sql += " AND r.elderly_id=?"
        params.append(u.get("elderly_id"))
    eid_filter = request.args.get("elderly_id")
    if eid_filter:
        sql += " AND r.elderly_id=?"
        params.append(eid_filter)
    status = request.args.get("read_status")
    if status:
        sql += " AND r.read_status=?"
        params.append(status)
    sql += " ORDER BY r.generate_time DESC"
    rows = conn.execute(sql, params).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


@app.route("/api/reports/generate", methods=["POST"])
@require_role("doctor", "admin_staff", "system_admin")
def api_reports_generate():
    data = request.get_json(force=True) or {}
    eid = data.get("elderly_id")
    if not eid:
        return jsonify({"error": "请指定老人编号"}), 400
    conn = dbm.get_conn()
    elder = conn.execute("SELECT * FROM elderly WHERE id=?", (eid,)).fetchone()
    if not elder:
        conn.close()
        return jsonify({"error": "老人不存在"}), 404
    end = datetime.date.today()
    start = end - datetime.timedelta(days=6)
    # 先按需补齐这段时间内每一天的体征日汇总（不依赖后台模拟器恰好已经跑过聚合周期），
    # recompute_daily_summary 在某天完全没有原始记录时不会写入任何内容，调用是安全的
    d = start
    while d <= end:
        rules.recompute_daily_summary(conn, eid, d.isoformat())
        d += datetime.timedelta(days=1)
    conn.commit()
    days = conn.execute(
        "SELECT * FROM vitals_daily_summary WHERE elderly_id=? AND stat_date BETWEEN ? AND ? "
        "ORDER BY stat_date", (eid, start.isoformat(), end.isoformat()),
    ).fetchall()
    if not days:
        conn.close()
        return jsonify({"error": "该老人本周暂无体征汇总数据，无法生成报告（可先在监测大屏运行模拟器积累数据）"}), 400
    alert_count = conn.execute(
        "SELECT COUNT(*) c FROM alert_log WHERE elderly_id=? AND trigger_time BETWEEN ? AND ?",
        (eid, start.isoformat() + " 00:00:00", end.isoformat() + " 23:59:59"),
    ).fetchone()["c"]
    hr_vals = [d["hr_avg"] for d in days]
    spo2_vals = [d["spo2_avg"] for d in days]
    sbp_vals = [d["sbp_avg"] for d in days]
    dbp_vals = [d["dbp_avg"] for d in days]
    summary = {
        "days": [dict(d) for d in days],
        "hr_week_avg": round(sum(hr_vals) / len(hr_vals), 1),
        "spo2_week_avg": round(sum(spo2_vals) / len(spo2_vals), 1),
        "sbp_week_avg": round(sum(sbp_vals) / len(sbp_vals), 1),
        "dbp_week_avg": round(sum(dbp_vals) / len(dbp_vals), 1),
    }
    cur = conn.execute(
        "INSERT INTO health_report (elderly_id, period_start, period_end, alert_count, "
        "read_status, generate_time, summary_json) VALUES (?,?,?,?,?,?,?)",
        (eid, start.isoformat(), end.isoformat(), alert_count, "未查阅", dbm.now_str(),
         json.dumps(summary, ensure_ascii=False)),
    )
    u = current_user()
    dbm.log_action(conn, u["role"], u["id"], u["name"], "生成健康报告", eid)
    conn.commit()
    rid = cur.lastrowid
    conn.close()
    return jsonify({"ok": True, "id": rid})


@app.route("/api/reports/<int:rid>")
@require_login
def api_reports_detail(rid):
    u = current_user()
    conn = dbm.get_conn()
    row = conn.execute(
        "SELECT r.*, e.name as elderly_name, e.room_no, e.care_level FROM health_report r "
        "JOIN elderly e ON e.id = r.elderly_id WHERE r.id=?", (rid,)
    ).fetchone()
    if not row:
        conn.close()
        return jsonify({"error": "报告不存在"}), 404
    if u["role"] == "family_member" and u.get("elderly_id") != row["elderly_id"]:
        conn.close()
        return jsonify({"error": "无权查看"}), 403
    if u["role"] == "doctor" and row["read_status"] == "未查阅":
        conn.execute("UPDATE health_report SET read_status='已查阅' WHERE id=?", (rid,))
        conn.commit()
    diagnoses = conn.execute(
        "SELECT d.*, doc.name as doctor_name FROM diagnosis_record d "
        "JOIN doctor doc ON doc.id = d.doctor_id WHERE d.report_id=? ORDER BY d.diagnosis_time DESC",
        (rid,),
    ).fetchall()
    conn.close()
    result = dict(row)
    result["summary"] = json.loads(result["summary_json"]) if result["summary_json"] else None
    result["diagnoses"] = [dict(d) for d in diagnoses]
    return jsonify(result)


@app.route("/api/diagnosis", methods=["POST"])
@require_role("doctor")
def api_diagnosis_create():
    data = request.get_json(force=True) or {}
    report_id = data.get("report_id")
    suggestion = (data.get("suggestion") or "").strip()
    if not report_id or not suggestion:
        return jsonify({"error": "报告编号和诊断建议不能为空"}), 400
    conn = dbm.get_conn()
    report = conn.execute("SELECT id FROM health_report WHERE id=?", (report_id,)).fetchone()
    if not report:
        conn.close()
        return jsonify({"error": "报告不存在"}), 404
    u = current_user()
    conn.execute(
        "INSERT INTO diagnosis_record (report_id, doctor_id, suggestion, prescription, "
        "next_visit_date, diagnosis_time) VALUES (?,?,?,?,?,?)",
        (report_id, u["id"], suggestion, data.get("prescription", ""),
         data.get("next_visit_date"), dbm.now_str()),
    )
    dbm.log_action(conn, u["role"], u["id"], u["name"], "录入诊断记录", f"报告#{report_id}")
    conn.commit()
    conn.close()
    return jsonify({"ok": True})


# ---------------------------------------------------------------------------
# 前端错误日志（调试用）
# ---------------------------------------------------------------------------
@app.route("/api/log_error", methods=["POST"])
def api_log_error():
    data = request.get_json(force=True) or {}
    import sys
    print("[前端错误]", data.get("error"), file=sys.stderr)
    if data.get("stack"):
        for line in data["stack"].split("\n")[:5]:
            print("   ", line, file=sys.stderr)
    return jsonify({"ok": True})


# ---------------------------------------------------------------------------
# 启动
# ---------------------------------------------------------------------------
# 重要：init_db 必须放在模块级别（而非 __main__ 内部），
# 否则 gunicorn 导入 app 时不会执行建表/种子数据，Render 云部署会报"网络错误"
dbm.init_db()

if __name__ == "__main__":
    simulator.start_background_thread()
    print("=" * 60)
    print(" 智慧康养系统已启动，请在浏览器打开 http://127.0.0.1:5000")
    print("=" * 60)
    app.run(host="0.0.0.0", port=5000, debug=False, use_reloader=False)
