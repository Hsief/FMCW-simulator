import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileUp,
  Download,
  Save,
  Trash2,
  Layers,
  Play,
  ShieldCheck,
  Sliders,
  Sparkles,
} from 'lucide-react';
import {
  buildBuiltInSampleDataset,
  createDefaultCsvMapping,
  createDefaultPerturbationConfig,
  createPerturbedDataset,
  inspectDatasetIntegrity,
  parseBinaryLidar,
  hasFmcwBinaryHeader,
  parseFmcwBinary,
  parseCsvPointCloud,
  parseImuCsv,
  parsePcdAscii,
  parsePlyAscii,
  parseTumTrajectory,
  type CsvColumnMapping,
} from '../core/dataset';
import { computeDatasetSha256, downloadDatasetArchive, newArchiveId, parseSequenceArchive } from '../core/sequenceArchive';
import { datasetStorageEstimate, requestPersistentDatasetStorage, type StoredDatasetMetadata } from '../core/datasetStorage';
import { reconstructDatasetToSurfels } from '../core/reconstruction';
import type {
  ExperimentMode,
  ManagedDataset,
  PerturbationConfig,
  ReconstructedWorldSummary,
} from '../core/types';
import type { Locale } from '../i18n';

interface DatasetCenterViewProps {
  locale: Locale;
  datasets: ManagedDataset[];
  activeDatasetId: string | null;
  reconstructedWorld: ReconstructedWorldSummary | null;
  onAddDataset: (ds: ManagedDataset) => void;
  onSelectDataset: (id: string) => void;
  onSetReconstructedWorld: (world: ReconstructedWorldSummary) => void;
  onLaunchExperimentMode: (mode: ExperimentMode, datasetId: string) => void;
  persistedDatasets?: StoredDatasetMetadata[];
  onLoadPersistedDataset?: (id: string) => Promise<unknown> | void;
  onDeleteDataset?: (id: string) => Promise<unknown> | void;
  onPersistDataset?: (dataset: ManagedDataset) => Promise<unknown> | void;
  storageNotice?: string;
  recordingDatasetId?: string | null;
}

export const DatasetCenterView: React.FC<DatasetCenterViewProps> = ({
  locale,
  datasets,
  activeDatasetId,
  reconstructedWorld,
  onAddDataset,
  onSelectDataset,
  onSetReconstructedWorld,
  onLaunchExperimentMode,
  persistedDatasets = [],
  onLoadPersistedDataset,
  onDeleteDataset,
  onPersistDataset,
  storageNotice,
  recordingDatasetId = null,
}) => {
  const [csvMap, setCsvMap] = useState<CsvColumnMapping>(createDefaultCsvMapping);
  const [binFloats, setBinFloats] = useState<4 | 5 | 6>(6);
  const [pertCfg, setPertCfg] = useState<PerturbationConfig>(createDefaultPerturbationConfig);
  const [surfelVoxelM, setSurfelVoxelM] = useState<number>(1.1);
  const [uploadNotice, setUploadNotice] = useState<string>('');
  const [loadingSample, setLoadingSample] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [capacity, setCapacity] = useState<Awaited<ReturnType<typeof datasetStorageEstimate>> | null>(null);

  useEffect(() => {
    let active = true;
    void datasetStorageEstimate().then((estimate) => { if (active) setCapacity(estimate); }).catch(() => { if (active) setCapacity(null); });
    return () => { active = false; };
  }, [persistedDatasets.length, persistedDatasets[0]?.persistedAt]);

  const activeDs = datasets.find((d) => d.id === activeDatasetId) ?? datasets[0] ?? null;

  const handleLoadBuiltIn = (kind: 'fmcw_lio_sample' | 'boreas_rt_sample') => {
    setLoadingSample(kind);
    setTimeout(async () => {
      try {
        const ds = buildBuiltInSampleDataset(kind);
        ds.dataHash = await computeDatasetSha256(ds);
        onAddDataset(ds);
        onSelectDataset(ds.id);
        setUploadNotice(locale === 'zh'
          ? `已生成合成演示数据：${ds.name}（${ds.frameCount} 帧，${ds.totalPoints} 点）。这不是 FMCW-LIO/Boreas-RT 实测数据。`
          : `Generated synthetic demonstration: ${ds.name}. This is not a measured FMCW-LIO/Boreas-RT dataset.`);
      } catch (error) { setUploadNotice(error instanceof Error ? error.message : String(error)); }
      finally { setLoadingSample(null); }
    }, 20);
  };

  const runStorageAction = async (label: string, action: () => Promise<unknown> | void) => {
    setBusy(label);
    try { await action(); }
    catch (error) { setUploadNotice(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(null); }
  };

  const exportActiveDataset = async () => {
    if (!activeDs) return;
    await runStorageAction('export', async () => {
      const ds = { ...activeDs, dataHash: await computeDatasetSha256(activeDs) };
      downloadDatasetArchive(ds);
      setUploadNotice(`已请求下载完整 ${ds.frameCount} 帧、${ds.totalPoints.toLocaleString()} 点。请在浏览器下载列表确认文件保存结果。`);
    });
  };

  const requestRetention = () => runStorageAction('retention', async () => {
    const granted = await requestPersistentDatasetStorage();
    const fresh = await datasetStorageEstimate();
    setCapacity({ ...fresh, persistent: granted });
    setUploadNotice(granted
      ? '浏览器已允许长期保留此网站数据。手动清理网站数据仍会删除本地记录，重要数据请下载备份。'
      : '浏览器未批准长期保留。当前数据仍受浏览器空间回收策略限制，请下载文件备份。');
  });

  const handleFileUpload = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const files = ev.target.files;
    if (!files || files.length === 0) return;
    setBusy('import');

    try {
      const fileList = Array.from(files);
      const primary = fileList[0];
      const ext = primary.name.split('.').pop()?.toLowerCase() ?? '';

      if (ext === 'json') {
        const ds = await parseSequenceArchive(await primary.text(), primary.name);
        if (ds.id === recordingDatasetId) throw new Error('该 ID 正在录制，请先结束录制再导入同一个数据集。');
        const prior = persistedDatasets.find((record) => record.id === ds.id) ?? datasets.find((record) => record.id === ds.id);
        if (prior && prior.dataHash !== ds.dataHash) {
          // A portable archive can come from another browser. Never overwrite a
          // different local recording merely because an imported ID collided.
          ds.id = `ds_import_${newArchiveId()}`;
          ds.name = `${ds.name} (导入副本)`;
        }
        onAddDataset(ds);
        onSelectDataset(ds.id);
        setUploadNotice(`已校验完整序列：${ds.frameCount} 帧、${ds.totalPoints.toLocaleString()} 点；${ds.dataHash}`);
        return;
      }

      const csvText = ext === 'csv' ? await primary.text() : null;
      const isImu = csvText !== null && (/^\s*[^\r\n]*\b(?:ax_mps2|sensor_id|gx_rads)\b/i.test(csvText) || primary.name.toLowerCase().includes('imu'));
      if (isImu) {
        if (!activeDs) throw new Error('请先选择需要关联 IMU 的数据集。');
        const imus = parseImuCsv(csvText!).sort((a, b) => a.timestamp - b.timestamp);
        if (imus.length === 0) throw new Error('IMU 文件没有有效样本。');
        const period = activeDs.calibration?.scanPeriodSec ?? (activeDs.frames.length > 1 ? activeDs.frames[1].timestamp - activeDs.frames[0].timestamp : 0.1);
        let cursor = 0;
        let attached = 0;
        const frames = activeDs.frames.map((frame, i) => {
          const start = i ? activeDs.frames[i - 1].timestamp : frame.timestamp - period;
          while (cursor < imus.length && imus[cursor].timestamp <= start) cursor++;
          const samples = [] as typeof imus;
          while (cursor < imus.length && imus[cursor].timestamp <= frame.timestamp) samples.push(imus[cursor++]);
          attached += samples.length;
          return { ...frame, imuSamples: samples };
        });
        if (attached === 0) throw new Error('IMU 时间戳与帧区间没有重叠；请先统一时间基准。');
        const ds: ManagedDataset = { ...activeDs, id: `${activeDs.id}_imu_${Date.now()}`, name: `${activeDs.name} + IMU`, provenance: 'derived', frames,
          integrity: inspectDatasetIntegrity({ frames, hasIntensity: activeDs.integrity.hasIntensity, hasDoppler: activeDs.integrity.hasDoppler, hasPerPointTimestamp: activeDs.integrity.hasPerPointTimestamp, hasRing: activeDs.integrity.hasRing }) };
        ds.dataHash = await computeDatasetSha256(ds);
        onAddDataset(ds); onSelectDataset(ds.id);
        setUploadNotice(`已按时间区间关联 ${attached}/${imus.length} 条 IMU 样本。区间外 ${imus.length - attached} 条未挂载。`);
        return;
      }

      if (ext === 'pcd' || ext === 'ply' || ext === 'csv' || ext === 'bin' || ext === 'fmcwbin') {
        let points = [] as ReturnType<typeof parsePcdAscii>['points'];
        let hasIntensity = false;
        let hasDoppler = false;
        let hasTimestamp = false;
        let hasRing = false;
        let frameIndex = 0;
        let timestamp = 0;
        let timestampNs: string | undefined;
        let nativeBinary = false;

        if (ext === 'pcd') {
          const parsed = parsePcdAscii(await primary.text(), csvMap.dopplerSignFlip);
          points = parsed.points;
          hasIntensity = parsed.hasIntensity;
          hasDoppler = parsed.hasDoppler;
          hasTimestamp = parsed.hasTimestamp;
          hasRing = parsed.hasRing;
        } else if (ext === 'ply') {
          const parsed = parsePlyAscii(await primary.text(), csvMap.dopplerSignFlip);
          points = parsed.points;
          hasIntensity = parsed.hasIntensity;
          hasDoppler = parsed.hasDoppler;
          hasTimestamp = parsed.hasTimestamp;
          hasRing = parsed.hasRing;
        } else if (ext === 'csv') {
          const parsed = parseCsvPointCloud(csvText!, csvMap);
          points = parsed.points;
          hasIntensity = parsed.hasIntensity;
          hasDoppler = parsed.hasDoppler;
          hasTimestamp = parsed.hasTimestamp;
          hasRing = parsed.hasRing === true;
        } else {
          const buffer = await primary.arrayBuffer();
          nativeBinary = ext === 'fmcwbin' || hasFmcwBinaryHeader(buffer);
          if (nativeBinary) {
            const parsed = parseFmcwBinary(buffer, csvMap.dopplerSignFlip);
            ({ points, frameIndex, timestamp, timestampNs, hasIntensity, hasDoppler, hasTimestamp, hasRing } = parsed);
          } else {
            const parsed = parseBinaryLidar(buffer, binFloats, csvMap.dopplerSignFlip);
            points = parsed.points;
            hasIntensity = true;
            hasDoppler = parsed.hasDoppler;
            hasTimestamp = parsed.hasTimestamp;
          }
        }

        if (points.length === 0) throw new Error('文件中没有有效点。');
        if (!nativeBinary && hasTimestamp) timestamp = points.reduce((t, p) => Math.min(t, p.timestamp), Infinity);
        const frames = [{ frameIndex, timestamp, timestampNs, points, imuSamples: [] }];
        const integrity = inspectDatasetIntegrity({
          frames,
          hasIntensity,
          hasDoppler,
          hasPerPointTimestamp: hasTimestamp,
          hasRing,
        });
        const coords = new Float32Array(points.length * 3);
        for (let i = 0; i < points.length; i++) {
          coords[i * 3] = points[i].x;
          coords[i * 3 + 1] = points[i].y;
          coords[i * 3 + 2] = points[i].z;
        }
        const ds: ManagedDataset = {
          id: `ds_user_${Date.now()}`,
          name: primary.name,
          sourceFormat: nativeBinary ? 'fmcwbin' : ext as ManagedDataset['sourceFormat'],
          provenance: 'imported',
          createdAt: new Date().toISOString(),
          readOnly: true,
          dataHash: 'pending_full_sha256',
          frameCount: 1,
          totalPoints: points.length,
          durationSec: 0,
          integrity,
          frames,
          accumulatedPointsWorld: coords,
        };
        if (nativeBinary) ds.integrity.warnings.push('Native binary v1 stores one scan; frame start/timeOffset are referenced to the earliest point. IMU, calibration and poses require a full sequence archive.');
        ds.dataHash = await computeDatasetSha256(ds);
        onAddDataset(ds);
        onSelectDataset(ds.id);
        setUploadNotice(`成功解析 ${primary.name}：${points.length} 点（Doppler=${hasDoppler ? '有' : '缺失'}，Hash=${ds.dataHash}）`);
      } else if ((ext === 'txt' || ext === 'tum') && activeDs) {
        // Attach TUM reference trajectory to active dataset
        const poses = parseTumTrajectory(await primary.text());
        if (poses.length === 0) throw new Error('未解析到有效 TUM 位姿行 (timestamp tx ty tz qx qy qz qw)');
        poses.sort((a, b) => a.timestamp - b.timestamp);
        let nearest = 0;
        let matched = 0;
        const tolerance = Math.max(0.01, (activeDs.calibration?.scanPeriodSec ?? 0.1) / 2);
        const updatedFrames = activeDs.frames.map((f) => {
          while (nearest + 1 < poses.length && Math.abs(poses[nearest + 1].timestamp - f.timestamp) <= Math.abs(poses[nearest].timestamp - f.timestamp)) nearest++;
          const referencePose = Math.abs(poses[nearest].timestamp - f.timestamp) <= tolerance ? poses[nearest].pose : undefined;
          if (referencePose) matched++;
          return { ...f, referencePose, referenceVelocityWorld: undefined, groundTruthState: undefined,
            gtQuality: referencePose ? 'reference_traj' as const : 'no_gt' as const };
        });
        if (matched === 0) throw new Error(`TUM 与帧时间戳无匹配（容差 ${tolerance} 秒），请统一时间基准。`);
        const updated: ManagedDataset = {
          ...activeDs,
          id: `${activeDs.id}_tum_${newArchiveId()}`,
          name: `${activeDs.name} + TUM`,
          provenance: 'derived',
          frames: updatedFrames,
          integrity: inspectDatasetIntegrity({
            frames: updatedFrames,
            hasIntensity: activeDs.integrity.hasIntensity,
            hasDoppler: activeDs.integrity.hasDoppler,
            hasPerPointTimestamp: activeDs.integrity.hasPerPointTimestamp,
            hasRing: activeDs.integrity.hasRing,
          }),
        };
        updated.dataHash = await computeDatasetSha256(updated);
        onAddDataset(updated);
        onSelectDataset(updated.id);
        setUploadNotice(`已按时间戳匹配 ${matched}/${activeDs.frameCount} 帧 TUM 参考位姿（容差 ${tolerance} 秒）；不再按行号填充。`);
      } else {
        setUploadNotice(`不支持 .${ext}；请上传完整 .fmcw4d.json、单帧 .fmcwbin/.pcd/.ply/.csv/.bin 或 TUM .txt。`);
      }
    } catch (err) {
      setUploadNotice(`解析失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      ev.target.value = '';
      setBusy(null);
    }
  };

  const handleGeneratePerturbation = async () => {
    if (!activeDs) return;
    await runStorageAction('perturb', async () => {
      const derived = createPerturbedDataset(activeDs, pertCfg);
      derived.dataHash = await computeDatasetSha256(derived);
      onAddDataset(derived);
      onSelectDataset(derived.id);
      setUploadNotice(`已生成模式 B 非破坏性扰动副本：${derived.name}（原数据集保持只读未修改）`);
    });
  };

  const handleReconstructSurfels = () => {
    if (!activeDs) return;
    const world = reconstructDatasetToSurfels(activeDs, surfelVoxelM);
    onSetReconstructedWorld(world);
    setUploadNotice(
      `PCA Surfel 环境重建完成：总面元 ${world.totalSurfels}（真实观测 ${world.observedCount} / 稀疏推估 ${world.inferredCount} / 地面补全 ${world.completedCount}）`
    );
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-[#080B12] p-5 text-slate-200">
      <div className="mx-auto max-w-[1440px] space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-slate-100">
              <Database className="h-5 w-5 text-cyan-400" />
              {locale === 'zh' ? '数据集中心 · 仿真录制与本地导入' : 'Dataset Center · Recordings and Local Imports'}
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              {locale === 'zh'
                ? '完整序列支持导入、浏览器本地保存与下载；浏览器存储属于当前网址和浏览器，不会上传到 GitHub 或云端。下载文件可独立备份。'
                : 'Import, store and download full sequences. Browser storage belongs to this site and browser; it is not uploaded to GitHub or a cloud service.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loadingSample !== null || busy !== null}
              onClick={() => handleLoadBuiltIn('fmcw_lio_sample')}
              className="rounded border border-cyan-500/60 bg-cyan-950/60 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-900/70"
            >
              {loadingSample === 'fmcw_lio_sample' ? (locale === "en" ? "Generating…" : "生成中...") : (locale === "en" ? "Generate synthetic garage demo (45 frames)" : "生成合成地库演示 (45帧)")}
            </button>
            <button
              type="button"
              disabled={loadingSample !== null || busy !== null}
              onClick={() => handleLoadBuiltIn('boreas_rt_sample')}
              className="rounded border border-indigo-500/60 bg-indigo-950/60 px-3 py-1.5 text-xs font-medium text-indigo-200 hover:bg-indigo-900/70"
            >
              {loadingSample === 'boreas_rt_sample' ? (locale === "en" ? "Generating…" : "生成中...") : (locale === "en" ? "Generate synthetic urban demo (45 frames)" : "生成合成都市演示 (45帧)")}
            </button>
            <label className="flex cursor-pointer items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500">
              <FileUp className="h-3.5 w-3.5 text-cyan-400" />
              <span>{busy === 'import' ? (locale === "en" ? "Parsing and validating…" : "正在解析与校验...") : (locale === "en" ? "Import sequence / point cloud / IMU / TUM" : "导入完整序列 / 点云 / IMU / TUM")}</span>
              <input type="file" accept=".json,.fmcwbin,.pcd,.ply,.csv,.bin,.txt,.tum" disabled={busy !== null} onChange={handleFileUpload} className="hidden" />
            </label>
          </div>
        </div>

        {uploadNotice && (
          <div className="rounded border border-cyan-800/80 bg-cyan-950/40 px-3 py-2 font-mono text-xs text-cyan-200">
            {uploadNotice}
          </div>
        )}
        {storageNotice && (
          <div role="status" className="rounded border border-amber-800/80 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">{storageNotice}</div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Column: Dataset Library + CSV/BIN Import Mapping */}
          <div className="space-y-4 lg:col-span-4">
            <div className="space-y-2 rounded border border-slate-800 bg-[#0E131D] p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold text-slate-200">{(locale === "en" ? "Browser storage for this site" : "当前网站的浏览器存储")}</h2>
                <span className="text-[10px] text-slate-500">{(locale === "en" ? "IndexedDB · local" : "IndexedDB · 本机")}</span>
              </div>
              <div className="font-mono text-[11px] text-slate-300">
                {capacity?.usage != null && capacity?.quota != null
                  ? `已用约 ${(capacity.usage / 1048576).toFixed(1)} MiB / 配额约 ${(capacity.quota / 1073741824).toFixed(2)} GiB`
                  : (locale === "en" ? "Browser storage estimate unavailable" : "浏览器未提供可用的存储空间估算")}
              </div>
              {capacity?.usage != null && capacity?.quota != null && capacity.quota > 0 && (
                <progress className="h-1.5 w-full accent-cyan-400" value={capacity.usage} max={capacity.quota} aria-label={(locale === "en" ? "Site storage usage" : "网站存储使用量")} />
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">{capacity?.persistent === true ? (locale === "en" ? "Persistent storage granted" : "长期保留已获批准") : capacity?.persistent === false ? (locale === "en" ? "Best-effort storage; browser may clear it" : "普通存储，可能被浏览器回收") : (locale === "en" ? "Persistence status unavailable" : "长期保留状态不可用")}</span>
                {capacity?.persistent !== true && (
                  <button type="button" disabled={busy !== null || capacity?.canRequest !== true} onClick={() => void requestRetention()} className="rounded border border-cyan-800 px-2 py-1 text-[11px] text-cyan-300 disabled:opacity-50">
                    {capacity?.canRequest === false ? (locale === "en" ? "Persistent storage unsupported" : "当前浏览器不支持长期保留") : (locale === "en" ? "Request persistent storage" : "申请长期保留")}
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500">{(locale === "en" ? "The quota covers all data for this site, not free disk space. Clearing site data removes local records." : "配额包括此网站的全部存储，并非剩余磁盘空间。清理网站数据仍会移除记录。")}</p>
            </div>
            <div className="rounded border border-slate-800 bg-[#0E131D] p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  {locale === 'en' ? 'Loaded datasets' : '已加载数据集'} ({datasets.length})
                </h2>
                <span className="font-mono text-[10px] text-slate-500">READ-ONLY LOCKED</span>
              </div>
              {datasets.length === 0 ? (
                <div className="rounded border border-dashed border-slate-800 p-5 text-center text-xs text-slate-500">
                  {(locale === "en" ? "No data loaded. Generate a synthetic demo, import a full sequence, or open a locally saved dataset below." : "尚未加载数据。可生成合成演示、导入完整序列，或打开下方已保存的数据集。")}
                </div>
              ) : (
                <div className="space-y-2">
                  {datasets.map((ds) => {
                    const selected = activeDs?.id === ds.id;
                    return (
                      <button
                        key={ds.id}
                        type="button"
                        onClick={() => onSelectDataset(ds.id)}
                        className={`w-full rounded border p-3 text-left transition-colors ${
                          selected
                            ? 'border-cyan-500 bg-cyan-950/30'
                            : 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-slate-100">{ds.name}</span>
                          <span className="font-mono text-[10px] text-cyan-400">{ds.sourceFormat}</span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-slate-400">
                          <span>{locale === 'en' ? 'Frames' : '帧数'}: {ds.frameCount}</span>
                          <span>{locale === 'en' ? 'Points' : '总点数'}: {ds.totalPoints.toLocaleString()}</span>
                          <span>Doppler: {ds.integrity.hasDoppler ? 'YES' : 'NO'}</span>
                          <span>来源: {ds.provenance === 'synthetic' || ['fmcw_lio_sample', 'boreas_rt_sample'].includes(ds.sourceFormat) ? '合成演示' : ds.provenance === 'derived' ? '派生数据' : ds.provenance === 'recorded_simulation' || ds.sourceFormat === 'recorded_drive' ? '仿真录制' : '用户导入'}</span>
                          <span>{persistedDatasets.some((stored) => stored.id === ds.id && stored.dataHash === ds.dataHash) ? (locale === "en" ? "Saved in this browser" : "已保存到此浏览器") : (locale === "en" ? "In memory · save or download to retain" : "内存版本 · 请保存或下载")}</span>
                          <span className="break-all">Hash: {ds.dataHash}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
              {persistedDatasets.length > 0 && (
                <div className="mt-4 space-y-2 border-t border-slate-800 pt-3">
                  <h3 className="text-xs font-semibold text-slate-300">{locale === 'en' ? 'Saved in this browser' : '此浏览器已保存'} ({persistedDatasets.length})</h3>
                  <p className="text-[11px] text-slate-500">{(locale === "en" ? "Only the index is read here. Point clouds load when the dataset is opened. Records do not transfer to another browser or survive clearing site data." : "这里只读取目录；打开数据集时才加载点云。清理网站数据或更换浏览器不会保留这些记录。")}</p>
                  {persistedDatasets.map((stored) => (
                    <div key={stored.id} className="rounded border border-slate-800 p-2 text-xs">
                      <div className="truncate text-slate-200">{stored.name}</div>
                      <div className="mt-1 text-[10px] text-slate-400">{stored.frameCount} 帧 · {stored.totalPoints.toLocaleString()} 点 · {(stored.bytes / 1048576).toFixed(1)} MiB · {stored.id === recordingDatasetId ? '正在录制：此处显示已落盘帧' : stored.status === 'recording' ? '未结束录制：已落盘部分可恢复' : '完整保存'}</div>
                      <div className="mt-2 flex gap-2">
                        {onLoadPersistedDataset && <button type="button" disabled={busy !== null || stored.frameCount === 0 || stored.id === recordingDatasetId} onClick={() => void runStorageAction('load', () => onLoadPersistedDataset(stored.id))} className="rounded border border-cyan-800 px-2 py-1 text-cyan-300 disabled:opacity-50">{(locale === "en" ? "Open / restore" : "打开 / 恢复")}</button>}
                        {onDeleteDataset && <button type="button" disabled={busy !== null || stored.id === recordingDatasetId} onClick={() => void runStorageAction('delete', () => onDeleteDataset(stored.id))} className="rounded border border-rose-900 px-2 py-1 text-rose-300 disabled:opacity-50">{(locale === "en" ? "Delete local record" : "删除本地记录")}</button>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* CSV / BIN Field Mapping & Unit Converter */}
            <div className="rounded border border-slate-800 bg-[#0E131D] p-4">
              <h2 className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <Sliders className="h-3.5 w-3.5 text-cyan-400" />
                {(locale === "en" ? "Field mapping and coordinate conversion (CSV / BIN)" : "字段映射与坐标系转换 (CSV / BIN)")}
              </h2>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">{(locale === "en" ? "Coordinate conversion" : "坐标系转换")}</span>
                  <select
                    value={csvMap.coordinateTransform}
                    onChange={(e) => setCsvMap({ ...csvMap, coordinateTransform: e.target.value as CsvColumnMapping['coordinateTransform'] })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs"
                  >
                    <option value="ros_rep103">{(locale === "en" ? "ROS REP-103 (unchanged)" : "ROS REP-103 (原样)")}</option>
                    <option value="kitti_cam_to_ros">KITTI Cam → ROS</option>
                    <option value="z_up_flip_y">{(locale === "en" ? "Right-handed Y flip" : "右手系 Y 翻转")}</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">{(locale === "en" ? "Timestamp unit" : "时间戳单位")}</span>
                  <select
                    value={csvMap.timeUnitScale}
                    onChange={(e) => setCsvMap({ ...csvMap, timeUnitScale: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs"
                  >
                    <option value={1}>{(locale === "en" ? "Seconds (s)" : "秒 (s)")}</option>
                    <option value={1e-3}>{(locale === "en" ? "Milliseconds (ms)" : "毫秒 (ms)")}</option>
                    <option value={1e-6}>{(locale === "en" ? "Microseconds (µs)" : "微秒 (us)")}</option>
                    <option value={1e-9}>{(locale === "en" ? "Nanoseconds (ns)" : "纳秒 (ns)")}</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">{(locale === "en" ? "Doppler sign" : "Doppler 符号翻转")}</span>
                  <select
                    value={csvMap.dopplerSignFlip}
                    onChange={(e) => setCsvMap({ ...csvMap, dopplerSignFlip: Number(e.target.value) })}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs"
                  >
                    <option value={1}>{(locale === "en" ? "+1 (negative = approaching)" : "+1 (负值=接近)")}</option>
                    <option value={-1}>{(locale === "en" ? "−1 (invert sign)" : "-1 (符号翻转)")}</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">{(locale === "en" ? "Float32 values per BIN point" : "BIN 每点 Float32 数")}</span>
                  <select
                    value={binFloats}
                    onChange={(e) => setBinFloats(Number(e.target.value) as 4 | 5 | 6)}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs"
                  >
                    <option value={4}>4 (KITTI: x y z i)</option>
                    <option value={5}>5 (FMCW: x y z i v_d)</option>
                    <option value={6}>6 (Boreas: x y z i v_d t)</option>
                  </select>
                </label>
              </div>
              <p className="mt-2.5 text-[11px] text-slate-500">
                {(locale === "en" ? "Select .fmcw4d.json for a full recording. Native .fmcwbin headers are detected automatically. Float32 count applies only to headerless BIN files. Convert ROS bags locally." : "完整录制请选择 .fmcw4d.json。原生 .fmcwbin 自动识别文件头；每点 Float32 数只适用于无文件头的通用 BIN。ROS bag 需本地转换。")}
              </p>
            </div>
          </div>

          {/* Right Column: Integrity Audit + Mode A / B / C / D Workflows */}
          <div className="space-y-4 lg:col-span-8">
            {activeDs ? (
              <>
                {/* Integrity Audit Card */}
                <div className="rounded border border-slate-800 bg-[#0E131D] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div>
                      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                        <ShieldCheck className="h-4 w-4 text-emerald-400" />
                        {locale === 'en' ? 'Observation field integrity' : '字段完整性审计'} — {activeDs.name}
                      </h2>
                      <p className="font-mono text-[11px] text-slate-400">
                        <span className="break-all">Hash: {activeDs.dataHash}</span> · GT 状态: {activeDs.integrity.gtQuality} · {activeDs.integrity.dopplerSignHint}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onLaunchExperimentMode('real_replay', activeDs.id)}
                      className="flex items-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {(locale === "en" ? "Start Mode A: replay observations" : "启动模式 A：观测序列回放")}
                    </button>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" disabled={busy !== null} onClick={() => void exportActiveDataset()} className="flex items-center gap-1 rounded border border-cyan-700 px-3 py-1.5 text-xs text-cyan-200 disabled:opacity-50"><Download className="h-3.5 w-3.5" />{locale === 'en' ? 'Download full sequence' : '下载完整序列'} ({activeDs.frameCount} {locale === 'en' ? 'frames' : '帧'})</button>
                    {onPersistDataset && <button type="button" disabled={busy !== null || activeDs.id === recordingDatasetId} onClick={() => void runStorageAction('save', () => onPersistDataset(activeDs))} className="flex items-center gap-1 rounded border border-emerald-800 px-3 py-1.5 text-xs text-emerald-300 disabled:opacity-50"><Save className="h-3.5 w-3.5" />{(locale === "en" ? "Save in this browser" : "保存到此浏览器")}</button>}
                    {onDeleteDataset && <button type="button" disabled={busy !== null || activeDs.id === recordingDatasetId} onClick={() => void runStorageAction('delete', () => onDeleteDataset(activeDs.id))} className="flex items-center gap-1 rounded border border-rose-900 px-3 py-1.5 text-xs text-rose-300 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" />{(locale === "en" ? "Remove dataset" : "删除数据集")}</button>}
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7 font-mono text-[11px]">
                    {[
                      { label: 'XYZ', ok: activeDs.integrity.hasXyz },
                      { label: 'Intensity', ok: activeDs.integrity.hasIntensity },
                      { label: 'Doppler', ok: activeDs.integrity.hasDoppler },
                      { label: 'Timestamp', ok: activeDs.integrity.hasPerPointTimestamp },
                      { label: 'Ring', ok: activeDs.integrity.hasRing },
                      { label: 'IMU', ok: activeDs.integrity.hasImu },
                      { label: 'GT/Ref', ok: activeDs.integrity.hasGroundTruth },
                    ].map((f) => (
                      <div
                        key={f.label}
                        className={`flex items-center gap-1.5 rounded border px-2 py-1.5 ${
                          f.ok
                            ? 'border-emerald-800/80 bg-emerald-950/30 text-emerald-300'
                            : 'border-amber-800/80 bg-amber-950/30 text-amber-300'
                        }`}
                      >
                        {f.ok ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
                        <span>{f.label}</span>
                      </div>
                    ))}
                  </div>

                  {activeDs.integrity.warnings.length > 0 && (
                    <div className="mt-3 space-y-1 rounded border border-amber-800/70 bg-amber-950/25 p-2.5 text-xs text-amber-200">
                      {activeDs.integrity.warnings.map((w, i) => (
                        <div key={i} className="flex items-start gap-1.5">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                          <span>{w}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Mode B: Non-Destructive Perturbation */}
                <div className="rounded border border-slate-800 bg-[#0E131D] p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                        {(locale === "en" ? "Mode B · Non-destructive perturbation (new dataset revision)" : "模式 B · 真实数据非破坏性扰动（生成版本化派生数据集）")}
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        {(locale === "en" ? "The source is read-only. Inject controlled range/Doppler noise, velocity bias, timing offset, point dropout, IMU drift, or a sensor outage." : "原数据集保持只读锁定；注入可控测距/多普勒噪声、速度零偏、时间同步偏移、点云丢失、IMU 漂移与传感器失锁窗口。")}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleGeneratePerturbation}
                        className="rounded border border-amber-500/70 bg-amber-950/60 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-900/70"
                      >
                        {(locale === "en" ? "Create perturbed copy" : "生成扰动副本")}
                      </button>
                      <button
                        type="button"
                        onClick={() => onLaunchExperimentMode('real_perturbation', activeDs.id)}
                        className="rounded bg-amber-600 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-500"
                      >
                        {(locale === "en" ? "Start Mode B" : "启动模式 B")}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">{(locale === "en" ? "Added range noise σ (m)" : "附加测距噪声 σ (m)")}</span>
                      <input
                        type="number"
                        step={0.01}
                        value={pertCfg.addRangeNoiseStd}
                        onChange={(e) => setPertCfg({ ...pertCfg, addRangeNoiseStd: Number(e.target.value) })}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">{(locale === "en" ? "Added Doppler noise (m/s)" : "附加 Doppler 噪声 (m/s)")}</span>
                      <input
                        type="number"
                        step={0.02}
                        value={pertCfg.addDopplerNoiseStd}
                        onChange={(e) => setPertCfg({ ...pertCfg, addDopplerNoiseStd: Number(e.target.value) })}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">{(locale === "en" ? "Doppler bias (m/s)" : "Doppler 零偏 (m/s)")}</span>
                      <input
                        type="number"
                        step={0.05}
                        value={pertCfg.addDopplerBiasMps}
                        onChange={(e) => setPertCfg({ ...pertCfg, addDopplerBiasMps: Number(e.target.value) })}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">{(locale === "en" ? "Added dropout fraction" : "额外点云缺失率")}</span>
                      <input
                        type="number"
                        step={0.05}
                        min={0}
                        max={0.9}
                        value={pertCfg.extraDropoutRate}
                        onChange={(e) => setPertCfg({ ...pertCfg, extraDropoutRate: Number(e.target.value) })}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">{(locale === "en" ? "Time offset Δt (s)" : "时间偏移 Δt (s)")}</span>
                      <input
                        type="number"
                        step={0.005}
                        value={pertCfg.addTimeOffsetSec}
                        onChange={(e) => setPertCfg({ ...pertCfg, addTimeOffsetSec: Number(e.target.value) })}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">{(locale === "en" ? "Outage start frame (−1 disables)" : "失锁起始帧 (-1关)")}</span>
                      <input
                        type="number"
                        value={pertCfg.blackoutStartFrame}
                        onChange={(e) => setPertCfg({ ...pertCfg, blackoutStartFrame: Number(e.target.value) })}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">{(locale === "en" ? "Outage end frame" : "失锁结束帧")}</span>
                      <input
                        type="number"
                        value={pertCfg.blackoutEndFrame}
                        onChange={(e) => setPertCfg({ ...pertCfg, blackoutEndFrame: Number(e.target.value) })}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-400">{(locale === "en" ? "Revision label" : "版本标签")}</span>
                      <input
                        type="text"
                        value={pertCfg.versionTag}
                        onChange={(e) => setPertCfg({ ...pertCfg, versionTag: e.target.value })}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono"
                      />
                    </label>
                  </div>
                </div>

                {/* Mode C & Mode D: PCA Surfel Reconstruction & Mixed Reality */}
                <div className="rounded border border-slate-800 bg-[#0E131D] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                        <Layers className="h-3.5 w-3.5" />
                        {(locale === "en" ? "Modes C / D · PCA surfel reconstruction, new scan and mixed reality" : "模式 C / D · 真实点云 PCA Surfel 重建、新传感器重扫描与虚实融合")}
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        {(locale === "en" ? "Ray-intersectable surfels are fit using local voxel covariance PCA. Observed, inferred and completed regions are kept separate. Mode D adds simulated moving traffic with occlusion." : "通过局部体素协方差 PCA 拟合可射线求交的 Surfel 面元，严格区分真实观测区 / 稀疏推估区 / 地面补全区，并在模式 D 中叠加虚拟动态车流与真实遮挡。")}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1.5 text-xs text-slate-300">
                        <span>{(locale === "en" ? "Voxel size (m):" : "体素(m):")}</span>
                        <input
                          type="number"
                          step={0.1}
                          min={0.5}
                          max={3.0}
                          value={surfelVoxelM}
                          onChange={(e) => setSurfelVoxelM(Number(e.target.value))}
                          className="w-16 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={handleReconstructSurfels}
                        className="flex items-center gap-1.5 rounded bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-500"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {(locale === "en" ? "Reconstruct surfels" : "执行 Surfel 重建")}
                      </button>
                    </div>
                  </div>

                  {reconstructedWorld && (
                    <div className="mt-4 rounded border border-cyan-900/70 bg-slate-950/70 p-3">
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono text-xs">
                        <div>
                          <div className="text-[10px] text-slate-400">{(locale === "en" ? "Total surfels" : "总重建面元")}</div>
                          <div className="text-base font-bold text-slate-100">{reconstructedWorld.totalSurfels}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-cyan-400">{(locale === "en" ? "■ Observed" : "■ 真实观测区 (observed)")}</div>
                          <div className="text-base font-bold text-cyan-300">{reconstructedWorld.observedCount}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-amber-400">{(locale === "en" ? "■ Inferred" : "■ 稀疏推估区 (inferred)")}</div>
                          <div className="text-base font-bold text-amber-300">{reconstructedWorld.inferredCount}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-violet-400">{(locale === "en" ? "■ Completed ground" : "■ 地面补全区 (completed)")}</div>
                          <div className="text-base font-bold text-violet-300">{reconstructedWorld.completedCount}</div>
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => onLaunchExperimentMode('reconstruct_rescan', activeDs.id)}
                          className="rounded bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-500"
                        >
                          {(locale === "en" ? "Enter Mode C: rescan reconstructed scene" : "进入模式 C：重建环境重扫描")}
                        </button>
                        <button
                          type="button"
                          onClick={() => onLaunchExperimentMode('mixed_reality', activeDs.id)}
                          className="rounded bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500"
                        >
                          {(locale === "en" ? "Enter Mode D: add moving actors and occlusion" : "进入模式 D：虚实融合 (叠加虚拟动态目标 + 遮挡)")}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="flex h-64 items-center justify-center rounded border border-slate-800 bg-[#0E131D] text-sm text-slate-400">
                {(locale === "en" ? "Load a built-in sample or import a local point cloud first." : "请先在上方点击加载内置样本数据集，或导入本地点云文件。")}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
