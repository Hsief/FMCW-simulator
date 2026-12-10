/**
 * Bilingual (ZH / EN) internationalization dictionary for FMCW LiDAR Digital Twin & SLAM Research Studio.
 */

export type Locale = 'zh' | 'en';

export const I18N: Record<Locale, Record<string, string>> = {
  zh: {
    brand: 'FMCW-Sim',
    navWorkbench: '仿真工作台',
    navSensorDesigner: '传感器设计',
    navDataset: '数据集',
    navAlgorithms: '算法中心',
    navExperiments: '实验评估',
    navBridgeExport: '桥接导出',
    navDocs: '文档',
    runSim: '运行仿真',
    pauseSim: '暂停',
    stepFrame: '单步',
    resetSim: '重置',
    langSwitch: 'EN',
    // Modes A-E
    modeLabel: '实验模式',
    modeA: '模式 A · 真实数据回放',
    modeB: '模式 B · 真实数据扰动',
    modeC: '模式 C · 重建与重扫描',
    modeD: '模式 D · 虚实融合',
    modeE: '模式 E · 全合成仿真',
    // Left dock tabs
    tabWorld: '世界与场景',
    tabEditor: '场景编辑器',
    tabCarrier: '载体与轨迹',
    tabSensors: '多传感器',
    // Right dock tabs
    tabAlgo: '算法与参数',
    tabMetrics: '实时评价',
    tabInspector: '对象属性',
    // Camera modes
    camGod: '上帝视角',
    camFirst: '第一人称',
    camThird: '第三人称',
    camLidar: '雷达视角',
    camFree: '自由漫游',
    camTop: '俯视地图',
    // Layers
    layerScene: '原始世界',
    layerScan: '当前点云',
    layerMap: '累积地图',
    layerSurfels: '重建面元',
    layerRays: '扫描射线',
    layerDoppler: '多普勒场',
    layerDyn: '动态目标',
    layerGt: '真值轨迹',
    layerEst: '估计轨迹',
    measureTool: '点云测距',
    screenshotBtn: '截图 PNG',
    zenMode: '全屏视口',
    exitZen: '恢复面板',
  },
  en: {
    brand: 'FMCW-Sim',
    navWorkbench: 'Simulation',
    navSensorDesigner: 'Sensors',
    navDataset: 'Datasets',
    navAlgorithms: 'Algorithms',
    navExperiments: 'Benchmarks',
    navBridgeExport: 'Bridge',
    navDocs: 'Docs',
    runSim: 'Run',
    pauseSim: 'Pause',
    stepFrame: 'Step',
    resetSim: 'Reset',
    langSwitch: '中文',
    // Modes A-E
    modeLabel: 'Mode',
    modeA: 'Mode A · Real Replay',
    modeB: 'Mode B · Perturbation',
    modeC: 'Mode C · Reconstruct & Rescan',
    modeD: 'Mode D · Mixed Reality',
    modeE: 'Mode E · Full Synthetic',
    // Left dock tabs
    tabWorld: 'World',
    tabEditor: 'Editor',
    tabCarrier: 'Carrier',
    tabSensors: 'Sensors',
    // Right dock tabs
    tabAlgo: 'Algorithm',
    tabMetrics: 'Metrics',
    tabInspector: 'Inspector',
    // Camera modes
    camGod: 'God View',
    camFirst: '1st Person',
    camThird: '3rd Person',
    camLidar: 'LiDAR View',
    camFree: 'Free Fly',
    camTop: 'Top Map',
    // Layers
    layerScene: '3D World',
    layerScan: 'Live Scan',
    layerMap: 'Accum Map',
    layerSurfels: 'Surfels',
    layerRays: 'Scan Rays',
    layerDoppler: 'Doppler Field',
    layerDyn: 'Dynamic',
    layerGt: 'GT Path',
    layerEst: 'Est Path',
    measureTool: 'Measure',
    screenshotBtn: 'PNG Shot',
    zenMode: 'Fullscreen',
    exitZen: 'Restore UI',
  },
};

export function t(locale: Locale, key: string): string {
  return I18N[locale][key] ?? I18N.zh[key] ?? key;
}
