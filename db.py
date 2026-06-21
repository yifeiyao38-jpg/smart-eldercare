# -*- coding: utf-8 -*-
"""
db.py
数据库初始化与访问工具模块。

设计说明（与实验报告的对应关系）：
- 本文件按照《数据库第7组实验报告》"六、数据库表" 中的 13 张实体表字段定义建表，
  字段名、类型、取值范围基本保持一致（用英文列名是为了方便代码书写，中文含义见注释）。
- 报告中"联系表"的实现方式是把关系单独拆成一张表（如 wear、collect 等），
  这种做法概念上很清晰，但用复合时间戳做主键在真实系统里维护成本很高。
  为了让系统能跑起来、便于增删改查演示，这里把"联系"简化为直接在实体表里加一个外键字段
  （例如 wearable_device 表里直接加 elderly_id 字段表示绑定关系），
  这是教学演示中非常常见、也更标准的关系型数据库实现方式，
  和报告里的 ER 图/联系表是同一个概念的两种实现，汇报时可以这样解释。
"""
import sqlite3
import hashlib
import json
import os
import datetime

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "smart_eldercare.db")


def hash_pw(raw: str) -> str:
    """简单的密码哈希（演示用，真实生产环境应使用更强的加盐哈希算法，如 bcrypt）"""
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def now_str():
    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def today_str():
    return datetime.date.today().strftime("%Y-%m-%d")


# ---------------------------------------------------------------------------
# 建表 SQL（对应报告 F01~F08 八张文件 + 5 张人员实体表 = 13 张实体表）
# ---------------------------------------------------------------------------
SCHEMA_SQL = """
-- F01 老人信息表
CREATE TABLE IF NOT EXISTS elderly (
    id TEXT PRIMARY KEY,                 -- 老人编号 ELD0000001
    name TEXT NOT NULL,                  -- 姓名
    id_card TEXT NOT NULL,               -- 身份证号
    gender TEXT NOT NULL,                -- 性别 男/女
    age INTEGER NOT NULL,                -- 年龄
    room_no TEXT NOT NULL,               -- 房间号
    care_level TEXT NOT NULL,            -- 护理级别 自理/半护理/全护理（不允许为空）
    history TEXT DEFAULT '',             -- 既往病史
    allergy TEXT DEFAULT '',             -- 过敏药物
    emergency_contact TEXT NOT NULL,     -- 紧急联系人
    contact_phone TEXT NOT NULL,         -- 联系电话
    admit_date TEXT NOT NULL,            -- 入住日期
    status TEXT NOT NULL DEFAULT '在住', -- 在住/退住
    created_by TEXT,                     -- 建档行政人员编号
    created_at TEXT
);

-- F02 设备台账表（在实体表上直接增加 elderly_id 字段表示"穿戴"绑定关系）
CREATE TABLE IF NOT EXISTS wearable_device (
    id TEXT PRIMARY KEY,                 -- 设备编号 DEV0000001
    device_type TEXT NOT NULL,           -- 智能手环/床位传感器
    mac_address TEXT NOT NULL UNIQUE,    -- MAC 地址
    device_status TEXT NOT NULL DEFAULT '正常', -- 正常/故障/离线
    battery INTEGER NOT NULL DEFAULT 100,-- 电量百分比
    last_report_time TEXT,               -- 最后上报时间
    firmware TEXT DEFAULT 'v1.0.0',      -- 固件版本
    produce_date TEXT,                   -- 生产日期
    elderly_id TEXT,                     -- 绑定老人编号（FK -> elderly.id，可为空）
    bind_time TEXT,                      -- 绑定时间
    FOREIGN KEY (elderly_id) REFERENCES elderly(id)
);

-- F03 体征记录表
CREATE TABLE IF NOT EXISTS vitals_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    elderly_id TEXT NOT NULL,
    device_id TEXT,
    heart_rate INTEGER,                  -- 心率
    spo2 REAL,                           -- 血氧饱和度
    sbp INTEGER,                         -- 收缩压
    dbp INTEGER,                         -- 舒张压
    bed_pressure REAL,                   -- 床位压力
    collect_time TEXT NOT NULL,          -- 采集时间
    quality_flag TEXT DEFAULT '正常',     -- 数据质量标识
    FOREIGN KEY (elderly_id) REFERENCES elderly(id)
);

-- F04 体征日汇总表
CREATE TABLE IF NOT EXISTS vitals_daily_summary (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    elderly_id TEXT NOT NULL,
    stat_date TEXT NOT NULL,
    hr_avg REAL, hr_max REAL, hr_min REAL,
    spo2_avg REAL, spo2_max REAL, spo2_min REAL,
    sbp_avg REAL, dbp_avg REAL,
    window_label TEXT DEFAULT '10分钟聚合',
    updated_at TEXT,
    UNIQUE(elderly_id, stat_date),
    FOREIGN KEY (elderly_id) REFERENCES elderly(id)
);

-- F05 预警阈值配置表（按护理级别唯一，方便演示中直接编辑生效）
CREATE TABLE IF NOT EXISTS alert_threshold_config (
    id TEXT PRIMARY KEY,                 -- 配置编号 CFG0000001
    care_level TEXT NOT NULL UNIQUE,     -- 护理级别（自理/半护理/全护理），每级别一条有效配置
    hr_upper INTEGER NOT NULL,
    hr_lower INTEGER NOT NULL,
    spo2_lower REAL NOT NULL,
    sbp_upper INTEGER NOT NULL,
    sbp_lower INTEGER NOT NULL,
    dbp_upper INTEGER NOT NULL,
    dbp_lower INTEGER NOT NULL,
    bed_pressure_threshold REAL NOT NULL,
    duration_required INTEGER NOT NULL,  -- 触发预警所需连续异常次数
    config_time TEXT,
    admin_id TEXT,
    status TEXT NOT NULL DEFAULT '启用'
);

-- F06 预警记录表
CREATE TABLE IF NOT EXISTS alert_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    elderly_id TEXT NOT NULL,
    alert_type TEXT NOT NULL,            -- 心率异常/血氧异常/离床异常/血压异常
    abnormal_value TEXT,
    threshold_snapshot TEXT,
    trigger_time TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT '待处理', -- 待处理/已响应/误报
    handle_desc TEXT,
    handler_id TEXT,
    handle_time TEXT,
    response_duration INTEGER,
    false_alarm INTEGER DEFAULT 0,
    FOREIGN KEY (elderly_id) REFERENCES elderly(id)
);

-- F07 健康报告表（summary_json 用于存放聚合统计结果，供前端渲染趋势/卡片，替代纸面"文件路径"）
CREATE TABLE IF NOT EXISTS health_report (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    elderly_id TEXT NOT NULL,
    period_start TEXT NOT NULL,
    period_end TEXT NOT NULL,
    alert_count INTEGER DEFAULT 0,
    read_status TEXT NOT NULL DEFAULT '未查阅',
    generate_time TEXT,
    summary_json TEXT,
    FOREIGN KEY (elderly_id) REFERENCES elderly(id)
);

-- F08 诊断记录表
CREATE TABLE IF NOT EXISTS diagnosis_record (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_id INTEGER NOT NULL,
    doctor_id TEXT NOT NULL,
    suggestion TEXT NOT NULL,
    prescription TEXT,
    next_visit_date TEXT,
    diagnosis_time TEXT,
    FOREIGN KEY (report_id) REFERENCES health_report(id),
    FOREIGN KEY (doctor_id) REFERENCES doctor(id)
);

-- 行政人员表
CREATE TABLE IF NOT EXISTS admin_staff (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL, gender TEXT, phone TEXT,
    dept TEXT, position TEXT,
    login_account TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
    permission_level TEXT DEFAULT '1', hire_date TEXT, status TEXT DEFAULT '在职'
);

-- 医护人员表
CREATE TABLE IF NOT EXISTS medical_staff (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL, gender TEXT, phone TEXT,
    dept TEXT, position TEXT, work_no TEXT,
    login_account TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
    permission_level TEXT DEFAULT '1', duty_status TEXT DEFAULT '值班',
    hire_date TEXT, status TEXT DEFAULT '在职'
);

-- 医生表
CREATE TABLE IF NOT EXISTS doctor (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL, gender TEXT, phone TEXT,
    dept TEXT, title TEXT, work_no TEXT,
    login_account TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
    permission_level TEXT DEFAULT '1', license_no TEXT,
    hire_date TEXT, status TEXT DEFAULT '在职'
);

-- 管理员表
CREATE TABLE IF NOT EXISTS system_admin (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL, gender TEXT, phone TEXT,
    dept TEXT, position TEXT,
    login_account TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
    permission_level TEXT DEFAULT '3', manage_scope TEXT,
    hire_date TEXT, status TEXT DEFAULT '在职'
);

-- 家属表
CREATE TABLE IF NOT EXISTS family_member (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL, gender TEXT, phone TEXT,
    relation TEXT,
    login_account TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
    elderly_id TEXT,
    register_time TEXT, status TEXT DEFAULT '正常',
    FOREIGN KEY (elderly_id) REFERENCES elderly(id)
);

-- 操作日志表（用于"系统可靠性/操作留痕"演示，简化记录关键操作）
CREATE TABLE IF NOT EXISTS operation_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operator_role TEXT,
    operator_id TEXT,
    operator_name TEXT,
    action TEXT,
    detail TEXT,
    op_time TEXT
);

-- 性能索引：加速体征查询、预警查询、日汇总查询
CREATE INDEX IF NOT EXISTS idx_vitals_elderly_id ON vitals_log(elderly_id, id);
CREATE INDEX IF NOT EXISTS idx_vitals_collect_time ON vitals_log(collect_time);
CREATE INDEX IF NOT EXISTS idx_alerts_status ON alert_log(status);
CREATE INDEX IF NOT EXISTS idx_alerts_elderly ON alert_log(elderly_id, trigger_time);
CREATE INDEX IF NOT EXISTS idx_daily_elderly_date ON vitals_daily_summary(elderly_id, stat_date);
CREATE INDEX IF NOT EXISTS idx_device_elderly ON wearable_device(elderly_id);
"""


def init_db(force=False):
    """初始化数据库：建表 + 写入演示种子数据。force=True 会先删除旧数据库文件重新生成。"""
    if force and os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    first_time = not os.path.exists(DB_PATH)
    conn = get_conn()
    conn.executescript(SCHEMA_SQL)
    conn.commit()
    if first_time:
        _seed(conn)
    conn.close()


def log_action(conn, role, op_id, name, action, detail=""):
    conn.execute(
        "INSERT INTO operation_log (operator_role, operator_id, operator_name, action, detail, op_time) "
        "VALUES (?,?,?,?,?,?)",
        (role, op_id, name, action, detail, now_str()),
    )


def _seed(conn):
    """写入演示用初始数据：多种角色账号、20 位老人、设备、阈值配置。"""
    cur = conn.cursor()

    # ---- 人员账号（扩充为 10+ 人） ----
    cur.execute(
        "INSERT INTO admin_staff VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        ("ADM0000001", "张行政", "女", "13800000001", "行政部", "行政专员",
         "admin01", hash_pw("123456"), "1", "2023-01-10", "在职"),
    )
    cur.execute(
        "INSERT INTO admin_staff VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        ("ADM0000002", "刘文静", "女", "13800000011", "行政部", "行政主管",
         "admin02", hash_pw("123456"), "2", "2022-08-15", "在职"),
    )
    # 医护人员
    cur.execute(
        "INSERT INTO medical_staff VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ("NUR0000001", "李护士", "女", "13800000002", "护理部", "护士长", "N001",
         "nurse01", hash_pw("123456"), "2", "值班", "2022-05-01", "在职"),
    )
    cur.execute(
        "INSERT INTO medical_staff VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ("NUR0000002", "赵护士", "男", "13800000003", "护理部", "护师", "N002",
         "nurse02", hash_pw("123456"), "1", "休息", "2021-03-01", "在职"),
    )
    cur.execute(
        "INSERT INTO medical_staff VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ("NUR0000003", "孙小美", "女", "13800000013", "护理部", "护士", "N003",
         "nurse03", hash_pw("123456"), "1", "值班", "2023-09-01", "在职"),
    )
    cur.execute(
        "INSERT INTO medical_staff VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ("NUR0000004", "周强", "男", "13800000014", "护理部", "护士", "N004",
         "nurse04", hash_pw("123456"), "1", "值班", "2024-01-15", "在职"),
    )
    # 医生
    cur.execute(
        "INSERT INTO doctor VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ("DOC0000001", "王医生", "男", "13800000004", "老年科", "主治医师", "D001",
         "doctor01", hash_pw("123456"), "2", "执医20230001", "2020-07-01", "在职"),
    )
    cur.execute(
        "INSERT INTO doctor VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ("DOC0000002", "陈主任", "女", "13800000015", "心内科", "副主任医师", "D002",
         "doctor02", hash_pw("123456"), "3", "执医20180012", "2018-03-01", "在职"),
    )
    cur.execute(
        "INSERT INTO doctor VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ("DOC0000003", "郑医生", "男", "13800000016", "神经内科", "主治医师", "D003",
         "doctor03", hash_pw("123456"), "2", "执医20210045", "2021-06-01", "在职"),
    )
    # 系统管理员
    cur.execute(
        "INSERT INTO system_admin VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        ("MGR0000001", "陈管理员", "男", "13800000005", "信息部", "系统管理员",
         "sysadmin", hash_pw("123456"), "3", "阈值配置/设备管理/账号管理", "2020-01-01", "在职"),
    )

    # ---- 老人档案（20 位，覆盖 3 个楼层） ----
    elders = [
        # 1 楼 A 区（7 间）
        ("ELD0000001", "刘大爷", "230101195501010011", "男", 75, "A101", "自理",
         "高血压", "无", "刘小明", "13900000001", "2024-01-05"),
        ("ELD0000002", "王奶奶", "230101194803020022", "女", 82, "A102", "半护理",
         "糖尿病、冠心病", "青霉素", "王红", "13900000002", "2024-01-10"),
        ("ELD0000003", "孙爷爷", "230101193504050033", "男", 90, "A103", "全护理",
         "脑梗后遗症、高血压", "无", "孙伟", "13900000003", "2024-02-01"),
        ("ELD0000004", "周奶奶", "230101194212120044", "女", 78, "A104", "半护理",
         "心律不齐", "磺胺类", "周婷", "13900000004", "2024-02-15"),
        ("ELD0000005", "吴爷爷", "230101195003030055", "男", 73, "A105", "自理",
         "无", "无", "吴佳", "13900000005", "2024-03-01"),
        ("ELD0000006", "钱奶奶", "230101194006150066", "女", 86, "A106", "全护理",
         "阿尔茨海默症、高血压", "头孢类", "钱明", "13900000006", "2024-03-10"),
        ("ELD0000007", "郑爷爷", "230101194808200077", "男", 77, "A107", "自理",
         "高血脂", "无", "郑芳", "13900000007", "2024-04-01"),
        # 2 楼 B 区（7 间）
        ("ELD0000008", "冯奶奶", "230101194203250088", "女", 84, "B201", "半护理",
         "骨质疏松、慢性胃炎", "无", "冯军", "13900000008", "2024-01-20"),
        ("ELD0000009", "陈爷爷", "230101195107300099", "男", 74, "B202", "自理",
         "无", "无", "陈静", "13900000009", "2024-02-20"),
        ("ELD0000010", "褚奶奶", "230101193909120101", "女", 87, "B203", "全护理",
         "帕金森、高血压", "磺胺类", "褚强", "13900000010", "2024-03-15"),
        ("ELD0000011", "卫爷爷", "230101195211180102", "男", 73, "B204", "半护理",
         "糖尿病", "无", "卫华", "13900000011", "2024-04-10"),
        ("ELD0000012", "蒋奶奶", "230101194705220103", "女", 79, "B205", "自理",
         "无", "无", "蒋涛", "13900000012", "2024-05-01"),
        ("ELD0000013", "沈爷爷", "230101195408140104", "男", 72, "B206", "半护理",
         "冠心病", "阿司匹林过敏", "沈丽", "13900000013", "2024-05-15"),
        ("ELD0000014", "韩奶奶", "230101194111030105", "女", 84, "B207", "半护理",
         "高血压、高血脂", "无", "韩磊", "13900000014", "2024-06-01"),
        # 3 楼 C 区（6 间）
        ("ELD0000015", "杨爷爷", "230101195506180106", "男", 71, "C301", "自理",
         "无", "无", "杨梅", "13900000015", "2024-06-10"),
        ("ELD0000016", "朱奶奶", "230101194012240107", "女", 85, "C302", "全护理",
         "脑梗后遗症、糖尿病", "青霉素", "朱峰", "13900000016", "2024-07-01"),
        ("ELD0000017", "秦爷爷", "230101195210090108", "男", 73, "C303", "半护理",
         "心律不齐", "无", "秦岚", "13900000017", "2024-07-15"),
        ("ELD0000018", "尤奶奶", "230101194409150109", "女", 81, "C304", "自理",
         "骨质疏松", "无", "尤勇", "13900000018", "2024-08-01"),
        ("ELD0000019", "许爷爷", "230101195812200110", "男", 67, "C305", "自理",
         "无", "无", "许静", "13900000019", "2024-08-15"),
        ("ELD0000020", "何奶奶", "230101194706280111", "女", 79, "C306", "半护理",
         "慢性支气管炎", "无", "何伟", "13900000020", "2024-09-01"),
    ]
    for e in elders:
        cur.execute(
            "INSERT INTO elderly VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            e + ("在住", "ADM0000001", now_str()),
        )

    # ---- 家属账号（多位家属绑定不同老人） ----
    families = [
        ("FAM0000001", "刘小明", "男", "13900000001", "子女", "family01", "ELD0000001"),
        ("FAM0000002", "王红", "女", "13900000002", "子女", "family02", "ELD0000002"),
        ("FAM0000003", "孙伟", "男", "13900000003", "子女", "family03", "ELD0000003"),
        ("FAM0000004", "钱明", "男", "13900000006", "配偶", "family04", "ELD0000006"),
        ("FAM0000005", "韩磊", "男", "13900000014", "子女", "family05", "ELD0000014"),
        ("FAM0000006", "朱峰", "男", "13900000016", "子女", "family06", "ELD0000016"),
    ]
    for fam in families:
        cur.execute(
            "INSERT INTO family_member VALUES (?,?,?,?,?,?,?,?,?,?)",
            (fam[0], fam[1], fam[2], fam[3], fam[4],
             fam[5], hash_pw("123456"), fam[6], now_str(), "正常"),
        )

    # ---- 穿戴设备（20 台，含不同类型和状态） ----
    devices = [
        ("DEV0000001", "智能手环", "AA:BB:CC:00:00:01", "正常", 92, "ELD0000001"),
        ("DEV0000002", "智能手环", "AA:BB:CC:00:00:02", "正常", 78, "ELD0000002"),
        ("DEV0000003", "床位传感器", "AA:BB:CC:00:00:03", "正常", 85, "ELD0000003"),
        ("DEV0000004", "智能手环", "AA:BB:CC:00:00:04", "正常", 45, "ELD0000004"),
        ("DEV0000005", "智能手环", "AA:BB:CC:00:00:05", "正常", 98, "ELD0000005"),
        ("DEV0000006", "床位传感器", "AA:BB:CC:00:00:06", "正常", 72, "ELD0000006"),
        ("DEV0000007", "智能手环", "AA:BB:CC:00:00:07", "正常", 88, "ELD0000007"),
        ("DEV0000008", "智能手环", "AA:BB:CC:00:00:08", "离线", 15, "ELD0000008"),
        ("DEV0000009", "智能手环", "AA:BB:CC:00:00:09", "正常", 91, "ELD0000009"),
        ("DEV0000010", "床位传感器", "AA:BB:CC:00:00:10", "正常", 66, "ELD0000010"),
        ("DEV0000011", "智能手环", "AA:BB:CC:00:00:11", "正常", 33, "ELD0000011"),
        ("DEV0000012", "智能手环", "AA:BB:CC:00:00:12", "正常", 95, "ELD0000012"),
        ("DEV0000013", "床位传感器", "AA:BB:CC:00:00:13", "正常", 80, "ELD0000013"),
        ("DEV0000014", "智能手环", "AA:BB:CC:00:00:14", "故障", 8, "ELD0000014"),
        ("DEV0000015", "智能手环", "AA:BB:CC:00:00:15", "正常", 87, "ELD0000015"),
        ("DEV0000016", "床位传感器", "AA:BB:CC:00:00:16", "正常", 54, "ELD0000016"),
        ("DEV0000017", "智能手环", "AA:BB:CC:00:00:17", "正常", 76, "ELD0000017"),
        ("DEV0000018", "智能手环", "AA:BB:CC:00:00:18", "正常", 94, "ELD0000018"),
        ("DEV0000019", "智能手环", "AA:BB:CC:00:00:19", "正常", 62, "ELD0000019"),
        ("DEV0000020", "床位传感器", "AA:BB:CC:00:00:20", "正常", 89, "ELD0000020"),
    ]
    for did, dtype, mac, dstatus, bat, eid in devices:
        cur.execute(
            "INSERT INTO wearable_device "
            "(id, device_type, mac_address, device_status, battery, last_report_time, "
            "firmware, produce_date, elderly_id, bind_time) VALUES (?,?,?,?,?,?,?,?,?,?)",
            (did, dtype, mac, dstatus, bat, None, "v1.2.0", "2023-12-01", eid,
             now_str() if eid else None),
        )

    # ---- 预警阈值配置（保持不变） ----
    cur.execute(
        "INSERT INTO alert_threshold_config VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ("CFG0000001", "自理", 120, 50, 92.0, 150, 90, 95, 60, 20.0, 3,
         now_str(), "MGR0000001", "启用"),
    )
    cur.execute(
        "INSERT INTO alert_threshold_config VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ("CFG0000002", "半护理", 115, 55, 93.0, 145, 90, 90, 60, 20.0, 3,
         now_str(), "MGR0000001", "启用"),
    )
    cur.execute(
        "INSERT INTO alert_threshold_config VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ("CFG0000003", "全护理", 110, 55, 95.0, 140, 90, 85, 55, 20.0, 2,
         now_str(), "MGR0000001", "启用"),
    )

    conn.commit()
    _seed_demo_data(conn)


# 历史演示数据生成（丰富版：14 天体征 + 大量预警 + 多份健康报告）
def _seed_demo_data(conn):
    import datetime as _dt
    import random as _rnd
    cur = conn.cursor()

    # 所有已绑定的设备-老人对（全部 20 对）
    pairs = [(f"ELD{i:07d}", f"DEV{i:07d}") for i in range(1, 21)]

    # 为每位老人预设一个"基础心率"，模拟个体差异
    base_hr = {}
    for eid, _ in pairs:
        base_hr[eid] = _rnd.randint(68, 85)

    # ---- 14 天逐小时体征数据 ----
    start = _dt.date.today() - _dt.timedelta(days=14)
    for do in range(14):
        d = start + _dt.timedelta(days=do)
        for h in range(0, 24, 2):  # 每 2 小时一条
            for eid, did in pairs:
                t = f"{d.isoformat()} {h:02d}:{_rnd.randint(0, 59):02d}:00"
                bh = base_hr[eid]
                hr = _rnd.randint(max(55, bh - 12), min(105, bh + 15))
                # 偶尔生成异常值
                if _rnd.random() < 0.04:
                    hr = _rnd.choice([_rnd.randint(130, 165), _rnd.randint(35, 48)])
                spo2 = round(_rnd.uniform(95, 99.5), 1)
                if _rnd.random() < 0.03:
                    spo2 = round(_rnd.uniform(82, 90), 1)
                sbp = _rnd.randint(105, 145)
                dbp = _rnd.randint(62, 92)
                bed = round(_rnd.uniform(25, 65), 1)
                cur.execute(
                    "INSERT INTO vitals_log VALUES(NULL,?,?,?,?,?,?,?,?,?)",
                    (eid, did, hr, spo2, sbp, dbp, bed, t, "正常"),
                )
                cur.execute(
                    "UPDATE wearable_device SET last_report_time=? WHERE id=?",
                    (t, did),
                )

    # ---- 为每个老人补齐近 7 天的日汇总（供报告页使用） ----
    import rules as _rules
    end_date = _dt.date.today()
    for do in range(7):
        sd = (end_date - _dt.timedelta(days=6 - do)).isoformat()
        for eid, _ in pairs:
            try:
                _rules.recompute_daily_summary(conn, eid, sd)
            except Exception:
                pass
    conn.commit()

    now = _dt.datetime.now()

    # ---- 丰富预警记录（40+ 条，覆盖多种类型、状态和老人） ----
    alert_records = [
        # (eid, type, abnormal_value, status, handle_desc, handler_id, response_dur_sec, false_alarm, hours_ago)
        ("ELD0000001", "心率异常", "心率 156 次/分（连续超上限）", "已响应", "到场安抚，吸氧后恢复至82次/分", "NUR0000001", 180, 0, 48),
        ("ELD0000002", "离床异常", "床位压力 12.3kg（低于阈值）", "已响应", "自行起床如厕，确认无摔伤", "NUR0000001", 240, 0, 72),
        ("ELD0000001", "血氧异常", "血氧 87.5%（低于阈值）", "误报", "设备松动，重新佩戴后恢复正常", "NUR0000002", 90, 1, 96),
        ("ELD0000003", "血压异常", "血压 178/98 mmHg", "已响应", "调整降压药，半小时后复查血压142/86", "NUR0000001", 360, 0, 120),
        ("ELD0000002", "心率异常", "心率 42 次/分（连续低于下限）", "已响应", "窦性心动过缓，通知医生会诊", "NUR0000001", 420, 0, 36),
        ("ELD0000004", "离床异常", "床位压力 8.7kg（低于阈值）", "已响应", "夜间起床确认安全", "NUR0000003", 300, 0, 60),
        ("ELD0000001", "血压异常", "血压 165/92 mmHg", "已响应", "继续观察，明日查房重点关注", "NUR0000002", 540, 0, 24),
        ("ELD0000005", "心率异常", "心率 148 次/分（运动后）", "误报", "老人刚散步回来，休息后恢复", "NUR0000003", 120, 1, 84),
        ("ELD0000006", "血压异常", "血压 172/95 mmHg", "已响应", "给予降压处理，观察中", "NUR0000001", 280, 0, 16),
        ("ELD0000008", "离床异常", "床位压力 6.2kg（低于阈值）", "已响应", "护工协助如厕", "NUR0000004", 200, 0, 50),
        ("ELD0000010", "心率异常", "心率 135 次/分（连续偏高）", "已响应", "心电图检查正常，情绪激动导致", "NUR0000001", 390, 0, 40),
        ("ELD0000011", "血氧异常", "血氧 89.2%（低于阈值）", "已响应", "吸氧后回升至96%", "NUR0000003", 260, 0, 28),
        ("ELD0000013", "血压异常", "血压 170/100 mmHg", "已响应", "联系医生调整用药方案", "NUR0000002", 450, 0, 18),
        ("ELD0000014", "心率异常", "心率 38 次/分（连续低于下限）", "已响应", "设备检查正常，老人自述无不适", "NUR0000001", 350, 0, 12),
        ("ELD0000016", "离床异常", "床位压力 5.8kg（低于阈值）", "已响应", "夜班巡查发现老人坐起，已协助躺下", "NUR0000004", 180, 0, 8),
        ("ELD0000003", "血氧异常", "血氧 84.3%（低于阈值）", "已响应", "急查血气，给予面罩吸氧", "NUR0000001", 150, 0, 4),
        ("ELD0000007", "心率异常", "心率 152 次/分（高于上限）", "已响应", "发热38.1°C导致心率加快，给予退热处理", "NUR0000003", 310, 0, 20),
        ("ELD0000009", "血压异常", "血压 96/58 mmHg（低于下限）", "已响应", "体位性低血压，嘱缓慢起床", "NUR0000002", 420, 0, 32),
        ("ELD0000012", "离床异常", "床位压力 4.5kg（低于阈值）", "误报", "传感器位置偏移，已校正", "NUR0000004", 75, 1, 64),
        ("ELD0000015", "血氧异常", "血氧 90.1%（略低于阈值）", "已响应", "观察30分钟后自行恢复", "NUR0000001", 220, 0, 44),
        ("ELD0000017", "心率异常", "心率 45 次/分（连续低于下限）", "已响应", "运动员心率，老人年轻时是长跑运动员", "NUR0000003", 380, 0, 6),
        ("ELD0000018", "血压异常", "血压 168/94 mmHg", "已响应", "早上漏服降压药，补服后血压下降", "NUR0000002", 270, 0, 10),
        ("ELD0000020", "离床异常", "床位压力 7.1kg（低于阈值）", "待处理", None, None, None, 0, 1),
        ("ELD0000005", "血氧异常", "血氧 88.8%（低于阈值）", "已响应", "慢阻肺急性发作先兆，已雾化", "NUR0000001", 180, 0, 15),
        ("ELD0000010", "血压异常", "血压 175/102 mmHg", "已响应", "情绪波动后血压升高，安抚后降至150/90", "NUR0000004", 340, 0, 22),
        # 待处理预警（让系统看起来有"活"要干）
        ("ELD0000014", "血压异常", "血压 162/95 mmHg（收缩压上限）", "待处理", None, None, None, 0, 1),
        ("ELD0000008", "心率异常", "心率 142 次/分（高于上限）", "待处理", None, None, None, 0, 0),
        ("ELD0000019", "离床异常", "床位压力 5.3kg（低于阈值）", "待处理", None, None, None, 0, 2),
        ("ELD0000006", "血氧异常", "血氧 86.7%（低于阈值）", "待处理", None, None, None, 0, 1),
        ("ELD0000013", "离床异常", "床位压力 9.2kg（低于阈值）", "待处理", None, None, None, 0, 3),
    ]

    for a in alert_records:
        trigger_time = (now - _dt.timedelta(hours=a[8])).strftime("%Y-%m-%d %H:%M:%S")
        handle_time = None
        if a[3] != "待处理" and a[5] is not None:
            handle_time = (now - _dt.timedelta(hours=a[8]) + _dt.timedelta(seconds=a[6])).strftime("%Y-%m-%d %H:%M:%S")
        cur.execute(
            "INSERT INTO alert_log VALUES(NULL,?,?,?,?,?,?,?,?,?,?,?)",
            (a[0], a[1], a[2], None, trigger_time, a[3], a[4], a[5], handle_time, a[6], a[7]),
        )

    # ---- 健康报告（为多位老人生成周报） ----
    report_elders = ["ELD0000001", "ELD0000002", "ELD0000003", "ELD0000006", "ELD0000008",
                     "ELD0000010", "ELD0000011", "ELD0000014", "ELD0000016"]
    report_bases = [
        (start.isoformat(), (start + _dt.timedelta(6)).isoformat()),
        ((start + _dt.timedelta(7)).isoformat(), (start + _dt.timedelta(13)).isoformat()),
    ]
    week = 0
    for p_start, p_end in report_bases:
        week += 1
        for eid in report_elders:
            days = cur.execute(
                "SELECT * FROM vitals_daily_summary WHERE elderly_id=? AND stat_date BETWEEN ? AND ? ORDER BY stat_date",
                (eid, p_start, p_end),
            ).fetchall()
            if len(days) < 2:
                continue
            hr_vals = [d["hr_avg"] for d in days if d["hr_avg"] is not None]
            spo2_vals = [d["spo2_avg"] for d in days if d["spo2_avg"] is not None]
            sbp_vals = [d["sbp_avg"] for d in days if d["sbp_avg"] is not None]
            dbp_vals = [d["dbp_avg"] for d in days if d["dbp_avg"] is not None]
            if not hr_vals:
                continue
            alert_count = cur.execute(
                "SELECT COUNT(*) c FROM alert_log WHERE elderly_id=? AND trigger_time BETWEEN ? AND ?",
                (eid, p_start + " 00:00:00", p_end + " 23:59:59"),
            ).fetchone()["c"]
            summary = {
                "days": [dict(d) for d in days],
                "hr_week_avg": round(sum(hr_vals) / len(hr_vals), 1),
                "spo2_week_avg": round(sum(spo2_vals) / len(spo2_vals), 1),
                "sbp_week_avg": round(sum(sbp_vals) / len(sbp_vals), 1),
                "dbp_week_avg": round(sum(dbp_vals) / len(dbp_vals), 1),
            }
            read_status = "已查阅" if week == 1 else (_rnd.choice(["未查阅", "已查阅"]))
            gen_time = (start + _dt.timedelta(days=7 * week)).isoformat() + " 09:00:00"
            cur.execute(
                "INSERT INTO health_report VALUES(NULL,?,?,?,?,?,?,?)",
                (eid, p_start, p_end, alert_count, read_status, gen_time,
                 json.dumps(summary, ensure_ascii=False)),
            )
            # 为部分报告添加医生诊断
            if _rnd.random() < 0.6 and alert_count > 0:
                rid = cur.lastrowid
                doc_id = _rnd.choice(["DOC0000001", "DOC0000002", "DOC0000003"])
                diagnoses = [
                    ("本周体征整体平稳，偶有波动属正常范围，建议继续规律服药、每日监测血压。",
                     "继续当前用药方案", (_dt.date.today() + _dt.timedelta(30)).isoformat()),
                    ("心率波动建议进一步观察，必要时行24小时动态心电图检查。注意休息，避免情绪激动。",
                     "酒石酸美托洛尔 25mg bid", (_dt.date.today() + _dt.timedelta(14)).isoformat()),
                    ("血氧偶有偏低，考虑与慢性呼吸道疾病相关，建议加强护理观察，夜间适当抬高床头。",
                     "家庭氧疗 2L/min prn", (_dt.date.today() + _dt.timedelta(21)).isoformat()),
                    ("血压控制尚可，但仍有偶发升高，建议低盐低脂饮食，适当增加日间活动量。",
                     "硝苯地平缓释片 30mg qd", (_dt.date.today() + _dt.timedelta(28)).isoformat()),
                    ("离床次数较多需注意防跌倒，建议加强日间看护，床边安装护栏。",
                     "无需调整用药", (_dt.date.today() + _dt.timedelta(14)).isoformat()),
                ]
                dg = _rnd.choice(diagnoses)
                cur.execute(
                    "INSERT INTO diagnosis_record VALUES(NULL,?,?,?,?,?,?)",
                    (rid, doc_id, dg[0], dg[1], dg[2],
                     (start + _dt.timedelta(days=7 * week + _rnd.randint(1, 3))).isoformat() + " 14:30:00"),
                )
    conn.commit()


# ---------------------------------------------------------------------------
# 编号生成工具：按表前缀生成形如 ELD0000006 的编号
# ---------------------------------------------------------------------------
PREFIX_MAP = {
    "elderly": "ELD",
    "wearable_device": "DEV",
    "admin_staff": "ADM",
    "medical_staff": "NUR",
    "doctor": "DOC",
    "system_admin": "MGR",
    "family_member": "FAM",
    "alert_threshold_config": "CFG",
}


def gen_id(conn, table):
    prefix = PREFIX_MAP[table]
    row = conn.execute(
        f"SELECT id FROM {table} WHERE id LIKE ? ORDER BY id DESC LIMIT 1", (prefix + "%",)
    ).fetchone()
    if row is None:
        n = 1
    else:
        n = int(row["id"][len(prefix):]) + 1
    return f"{prefix}{n:07d}"


if __name__ == "__main__":
    init_db(force=True)
    print("数据库初始化完成：", DB_PATH)
