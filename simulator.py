# -*- coding: utf-8 -*-
"""
simulator.py
后台模拟线程：模拟穿戴设备每隔几秒上报一次体征数据（演示中把"每分钟"加速为"每几秒"，
便于课堂演示能立刻看到监测大屏和预警的变化），并驱动规则引擎检测异常。

真实生产环境中，这部分数据应来自设备厂商的物联网网关推送（MQTT/HTTP 上报），
本模拟器只是替代硬件，用于在没有真实手环的情况下演示完整的"采集-处理-预警"链路。
"""
import threading
import time
import random

import db as dbm
import rules

STATE = {
    "running": True,
    "interval": 4,       # 模拟节奏：每隔几秒生成一轮数据
    "tick_count": 0,
}

# 记录每位老人当前是否处于"异常事件"模拟中：{elderly_id: {"type":..., "remaining": n}}
ANOMALY_STATE = {}

_lock = threading.Lock()


def inject_anomaly(elderly_id, alert_type, rounds=3):
    """供 API 调用：手动为某老人注入一段异常读数序列，立即用于演示预警触发。"""
    with _lock:
        ANOMALY_STATE[elderly_id] = {"type": alert_type, "remaining": rounds}


def _one_round(conn):
    elders = conn.execute(
        "SELECT e.id as eid, e.care_level, d.id as did FROM elderly e "
        "LEFT JOIN wearable_device d ON d.elderly_id = e.id "
        "WHERE e.status='在住'"
    ).fetchall()
    for row in elders:
        eid, did = row["eid"], row["did"]
        if did is None:
            continue  # 没有绑定设备，不会有数据上报
        anomaly = ANOMALY_STATE.get(eid)
        if anomaly and anomaly["remaining"] > 0:
            hr, spo2, sbp, dbp, bed = rules.anomaly_reading(anomaly["type"], anomaly.get("variant"))
            anomaly["remaining"] -= 1
            if anomaly["remaining"] <= 0:
                ANOMALY_STATE.pop(eid, None)
        else:
            # 小概率随机进入一次异常事件，让监测大屏在长时间演示中也会"自己"触发预警
            if random.random() < 0.015:
                atype = random.choice(rules.ALERT_TYPES)
                variant = random.choice(["high", "low"]) if atype == "心率异常" else None
                ANOMALY_STATE[eid] = {"type": atype, "remaining": 3, "variant": variant}
                hr, spo2, sbp, dbp, bed = rules.anomaly_reading(atype, variant)
            else:
                prev = conn.execute(
                    "SELECT heart_rate, spo2, sbp, dbp FROM vitals_log WHERE elderly_id=? "
                    "ORDER BY id DESC LIMIT 1", (eid,)
                ).fetchone()
                hr, spo2, sbp, dbp, bed = rules.normal_reading(prev)
        rules.insert_vitals(conn, eid, did, hr, spo2, sbp, dbp, bed)
        rules.check_and_trigger_alert(conn, eid)
    conn.commit()

    STATE["tick_count"] += 1
    if STATE["tick_count"] % 8 == 0:  # 每 8 轮自动做一次日汇总，方便健康报告随时有数据
        for row in elders:
            rules.recompute_daily_summary(conn, row["eid"])
        conn.commit()


def _loop():
    while True:
        try:
            if STATE["running"]:
                conn = dbm.get_conn()
                _one_round(conn)
                conn.close()
        except Exception as e:
            print("[simulator] tick error:", e)
        time.sleep(STATE["interval"])


def start_background_thread():
    t = threading.Thread(target=_loop, daemon=True)
    t.start()
    return t
