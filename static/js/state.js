/* state.js —— 当前用户状态 + 按角色的导航配置 */
var AppState = {
  user: null,
};

// 每个导航项：key 对应 hash 路由，render 由各 views_*.js 提供的全局渲染函数承担
var NAV_CONFIG = {
  admin_staff: [
    {key:"overview", label:"总览", icon:"home"},
    {key:"elderly", label:"老人档案", icon:"users"},
    {key:"devices", label:"设备管理", icon:"device"},
  ],
  medical_staff: [
    {key:"overview", label:"总览", icon:"home"},
    {key:"monitor", label:"监测大屏", icon:"pulse"},
    {key:"alerts", label:"预警中心", icon:"bell"},
    {key:"elderly", label:"老人档案", icon:"users"},
    {key:"reports", label:"健康报告", icon:"doc"},
  ],
  doctor: [
    {key:"overview", label:"总览", icon:"home"},
    {key:"reports", label:"健康报告与诊断", icon:"doc"},
    {key:"elderly", label:"老人档案", icon:"users"},
  ],
  system_admin: [
    {key:"overview", label:"总览", icon:"home"},
    {key:"thresholds", label:"预警阈值配置", icon:"slider"},
    {key:"devices", label:"设备管理", icon:"device"},
    {key:"elderly", label:"老人档案", icon:"users"},
  ],
  family_member: [
    {key:"overview", label:"总览", icon:"home"},
    {key:"alerts", label:"预警记录", icon:"bell"},
    {key:"reports", label:"健康报告", icon:"doc"},
  ],
};

var PAGE_TITLE = {
  overview:"总览", elderly:"老人档案管理", devices:"设备管理", monitor:"实时监测大屏",
  alerts:"预警中心", thresholds:"预警阈值配置", reports:"健康报告与诊断",
};

var ICONS = {
  home:'<path d="M3 10.5 10 4l7 6.5" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 9.5V16h10V9.5" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  users:'<circle cx="7" cy="6.5" r="2.6" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="M2.5 16c0-2.8 2-4.5 4.5-4.5s4.5 1.7 4.5 4.5" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round"/><circle cx="13.5" cy="7" r="2" stroke="currentColor" stroke-width="1.4" fill="none"/><path d="M12 11.7c1.9.2 3.5 1.7 3.5 4" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linecap="round"/>',
  device:'<rect x="6" y="2.5" width="7" height="14" rx="2" stroke="currentColor" stroke-width="1.5" fill="none"/><circle cx="9.5" cy="13.6" r=".9" fill="currentColor"/>',
  pulse:'<path d="M2 10h3l1.6-4 3 8 2-5.5 1.4 3h4" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  bell:'<path d="M9 2.5c-2.2 0-3.7 1.8-3.7 4v2.4c0 1-.4 2-1.1 2.8l-.6.6h11l-.6-.6c-.7-.8-1.1-1.8-1.1-2.8V6.5c0-2.2-1.6-4-3.9-4z" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linejoin="round"/><path d="M7 14.5a2 2 0 004 0" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linecap="round"/>',
  doc:'<path d="M5 2.5h6l3 3v9.5a1 1 0 01-1 1H5a1 1 0 01-1-1v-11.5a1 1 0 011-1z" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linejoin="round"/><path d="M6.5 8h5M6.5 11h5M6.5 5.5h2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>',
  slider:'<path d="M3 5h7M12 5h3M3 10h3M8 10h7M3 15h10M15 15h2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="9" cy="5" r="1.6" fill="currentColor"/><circle cx="6.5" cy="10" r="1.6" fill="currentColor"/><circle cx="13" cy="15" r="1.6" fill="currentColor"/>',
};
