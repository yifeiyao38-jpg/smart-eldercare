# -*- coding: utf-8 -*-
"""
rules.py
对应报告 "P3 异常检测与预警推送" 的规则引擎实现，以及体征数据的生成逻辑（模拟穿戴设备上报）。

判定逻辑（已根据演示场景做了"调速"简化，思路与报告一致）：
- 心率异常：最近 duration_required 次读数全部高于上限或全部低于下限
- 血氧异常：最近 2 次读数都低于血氧下限（报告原文："持续两分钟"，演示中用"连续2次"近似）
- 血压异常：最新一次读数收缩压或舒张压超出对应上下限
- 离床异常（疑似摔倒）：最近 duration_required 次读数床位压力都低于阈值
触发后若该老人已存在同类型"待处理"预警，则不会重复生成，避免刷屏。
"""
import json
import random
import datetime

import db as dbm

ALERT_TYPES = ["心率异常", "血氧异常", "血压异常", "离床异常"]


def get_threshold(conn, care_level):
    row = conn.execute(
        "SELECT * FROM alert_threshold_config WHERE care_level=? AND status='启用'", (care_level,)
    ).fetchone()
    return row


def normal_reading(prev=None):
    """生成一条健康范围内的体征读数，带一点随机波动，让曲线看起来更自然。"""
    base_hr = prev["heart_rate"] if prev else 75
    base_spo2 = prev["spo2"] if prev else 97.5
    base_sbp = prev["sbp"] if prev else 120
    base_dbp = prev["dbp"] if prev else 78
    hr = max(58, min(95, base_hr + random.randint(-3, 3)))
    spo2 = max(95.0, min(99.5, round(base_spo2 + random.uniform(-0.4, 0.4), 1)))
    sbp = max(105, min(138, base_sbp + random.randint(-3, 3)))
    dbp = max(65, min(88, base_dbp + random.randint(-2, 2)))
    bed_pressure = round(random.uniform(35, 65), 1)
    return hr, spo2, sbp, dbp, bed_pressure


def anomaly_reading(alert_type, variant=None):
    """根据异常类型生成一条会触发预警的体征读数。
    variant 仅用于心率异常，取值 'high'/'low'：同一次异常事件（无论是模拟器自动触发还是
    手动注入）都应该保持同一方向的持续偏高或偏低，否则"连续N次超出上/下限"的判定逻辑
    会因为每次读数方向随机而经常凑不齐，导致预警迟迟不触发。"""
    hr, spo2, sbp, dbp, bed_pressure = normal_reading()
    if alert_type == "心率异常":
        v = variant or random.choice(["high", "low"])
        hr = random.randint(135, 170) if v == "high" else random.randint(35, 42)
    elif alert_type == "血氧异常":
        spo2 = round(random.uniform(80.0, 88.0), 1)
    elif alert_type == "血压异常":
        sbp = random.randint(165, 195)
        dbp = random.randint(95, 115)
    elif alert_type == "离床异常":
        bed_pressure = 0.0
    return hr, spo2, sbp, dbp, bed_pressure


def insert_vitals(conn, elderly_id, device_id, hr, spo2, sbp, dbp, bed_pressure, collect_time=None):
    collect_time = collect_time or dbm.now_str()
    conn.execute(
        "INSERT INTO vitals_log (elderly_id, device_id, heart_rate, spo2, sbp, dbp, bed_pressure, "
        "collect_time, quality_flag) VALUES (?,?,?,?,?,?,?,?,?)",
        (elderly_id, device_id, hr, spo2, sbp, dbp, bed_pressure, collect_time, "正常"),
    )
    if device_id:
        conn.execute(
            "UPDATE wearable_device SET last_report_time=?, battery=MAX(5, battery - ?) WHERE id=?",
            (collect_time, random.choice([0, 0, 0, 1]), device_id),
        )


def check_and_trigger_alert(conn, elderly_id):
    """读取该老人最近若干条体征记录，结合护理级别对应阈值，判断是否需要生成新预警。"""
    elder = conn.execute("SELECT * FROM elderly WHERE id=?", (elderly_id,)).fetchone()
    if not elder or elder["status"] != "在住":
        return None
    th = get_threshold(conn, elder["care_level"])
    if not th:
        return None
    n = th["duration_required"]
    rows = conn.execute(
        "SELECT * FROM vitals_log WHERE elderly_id=? ORDER BY id DESC LIMIT ?", (elderly_id, max(n, 2))
    ).fetchall()
    if not rows:
        return None
    latest = rows[0]

    def already_pending(alert_type):
        r = conn.execute(
            "SELECT id FROM alert_log WHERE elderly_id=? AND alert_type=? AND status='待处理'",
            (elderly_id, alert_type),
        ).fetchone()
        return r is not None

    triggered = None
    snapshot = json.dumps(dict(th), ensure_ascii=False)

    # 心率异常：最近 n 次全部超过上限 或 全部低于下限
    if len(rows) >= n:
        recent_hr = [r["heart_rate"] for r in rows[:n]]
        if all(v >= th["hr_upper"] for v in recent_hr) and not already_pending("心率异常"):
            triggered = ("心率异常", f"心率连续{n}次超过上限({th['hr_upper']}次/分)，最新值{latest['heart_rate']}次/分")
        elif all(v <= th["hr_lower"] for v in recent_hr) and not already_pending("心率异常"):
            triggered = ("心率异常", f"心率连续{n}次低于下限({th['hr_lower']}次/分)，最新值{latest['heart_rate']}次/分")

    # 血氧异常：最近2次都低于下限
    if not triggered and len(rows) >= 2:
        recent_spo2 = [r["spo2"] for r in rows[:2]]
        if all(v < th["spo2_lower"] for v in recent_spo2) and not already_pending("血氧异常"):
            triggered = ("血氧异常", f"血氧饱和度连续2次低于{th['spo2_lower']}%，最新值{latest['spo2']}%")

    # 血压异常：最新一次超出范围即触发
    if not triggered:
        if (latest["sbp"] > th["sbp_upper"] or latest["sbp"] < th["sbp_lower"]
                or latest["dbp"] > th["dbp_upper"] or latest["dbp"] < th["dbp_lower"]):
            if not already_pending("血压异常"):
                triggered = ("血压异常", f"血压{latest['sbp']}/{latest['dbp']}mmHg 超出正常范围"
                                          f"({th['sbp_lower']}-{th['sbp_upper']}/{th['dbp_lower']}-{th['dbp_upper']})")

    # 离床异常（疑似摔倒）：最近 n 次床位压力都低于阈值
    if not triggered and len(rows) >= n:
        recent_bed = [r["bed_pressure"] for r in rows[:n]]
        if all(v < th["bed_pressure_threshold"] for v in recent_bed) and not already_pending("离床异常"):
            triggered = ("离床异常", f"床位压力连续{n}次低于{th['bed_pressure_threshold']}kg，疑似离床/摔倒")

    if triggered:
        alert_type, abnormal_value = triggered
        conn.execute(
            "INSERT INTO alert_log (elderly_id, alert_type, abnormal_value, threshold_snapshot, "
            "trigger_time, status, false_alarm) VALUES (?,?,?,?,?,?,0)",
            (elderly_id, alert_type, abnormal_value, snapshot, dbm.now_str(), "待处理"),
        )
        return alert_type
    return None


def recompute_daily_summary(conn, elderly_id, stat_date=None):
    """对某老人某天的体征记录做聚合统计，写入/更新体征日汇总表（对应报告 F04）。"""
    stat_date = stat_date or dbm.today_str()
    row = conn.execute(
        "SELECT AVG(heart_rate) hr_avg, MAX(heart_rate) hr_max, MIN(heart_rate) hr_min, "
        "AVG(spo2) spo2_avg, MAX(spo2) spo2_max, MIN(spo2) spo2_min, "
        "AVG(sbp) sbp_avg, AVG(dbp) dbp_avg, COUNT(*) cnt "
        "FROM vitals_log WHERE elderly_id=? AND collect_time LIKE ?",
        (elderly_id, stat_date + "%"),
    ).fetchone()
    if not row or row["cnt"] == 0:
        return False
    exists = conn.execute(
        "SELECT id FROM vitals_daily_summary WHERE elderly_id=? AND stat_date=?", (elderly_id, stat_date)
    ).fetchone()
    if exists:
        conn.execute(
            "UPDATE vitals_daily_summary SET hr_avg=?,hr_max=?,hr_min=?,spo2_avg=?,spo2_max=?,spo2_min=?,"
            "sbp_avg=?,dbp_avg=?,updated_at=? WHERE id=?",
            (round(row["hr_avg"], 1), row["hr_max"], row["hr_min"], round(row["spo2_avg"], 1),
             row["spo2_max"], row["spo2_min"], round(row["sbp_avg"], 1), round(row["dbp_avg"], 1),
             dbm.now_str(), exists["id"]),
        )
    else:
        conn.execute(
            "INSERT INTO vitals_daily_summary (elderly_id, stat_date, hr_avg, hr_max, hr_min, spo2_avg, "
            "spo2_max, spo2_min, sbp_avg, dbp_avg, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (elderly_id, stat_date, round(row["hr_avg"], 1), row["hr_max"], row["hr_min"],
             round(row["spo2_avg"], 1), row["spo2_max"], row["spo2_min"],
             round(row["sbp_avg"], 1), round(row["dbp_avg"], 1), dbm.now_str()),
        )
    return True
