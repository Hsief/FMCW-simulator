import React from 'react';
import { ExternalLink, Terminal } from 'lucide-react';
import { EXTERNAL_ALGORITHM_SETUPS } from '../core/algorithmRegistry';
import type { Locale } from '../i18n';

/** Instructions for real local code. Map files are not represented as browser map results. */
export function ExternalAlgorithmGuide({ pluginId, locale, compact = false }: {
  pluginId: string; locale: Locale; compact?: boolean;
}) {
  const setup = EXTERNAL_ALGORITHM_SETUPS[pluginId];
  if (!setup) return null;
  const zh = locale === 'zh';
  const content = <div className="space-y-2 text-[11px] leading-relaxed">
    <a href={setup.upstreamUrl} target="_blank" rel="noreferrer"
      className="inline-flex max-w-full items-center gap-1 break-all text-cyan-300 hover:underline">
      <ExternalLink className="h-3 w-3 shrink-0" />
      {zh ? '上游源码：' : 'Upstream source: '}{setup.upstreamRevision}
    </a>
    <p className="text-slate-400">{setup.requirements[locale]}</p>
    {setup.installCommand && <div>
      <p className="mb-1 text-slate-400">{zh ? '在仓库根目录安装本地依赖：' : 'Install local dependencies from the repository root:'}</p>
      <pre className="overflow-x-auto rounded border border-slate-800 bg-slate-950 p-2 font-mono text-[10px] text-slate-300">{setup.installCommand}</pre>
    </div>}
    <div>
      <p className="mb-1 flex items-center gap-1 text-cyan-300"><Terminal className="h-3 w-3" />
        {zh ? '下载完整归档后运行（将输入文件名替换为实际文件）：' : 'Run after downloading the full archive (replace the input filename):'}
      </p>
      <pre className="overflow-x-auto rounded border border-cyan-900 bg-slate-950 p-2 font-mono text-[10px] text-cyan-100">{setup.offlineCommand}</pre>
    </div>
    <p className="text-slate-300">{setup.outputs[locale]}</p>
    <p className="text-slate-400">{pluginId === 'external_fmcw_lio'
      ? zh ? '重复运行时，请选择新的 --output-dir，保留每次独立的 ROS 输出和估计结果。' : 'Choose a fresh --output-dir for another run to keep each ROS replay and estimate separate.'
      : zh ? '重复运行时，在参数文件中选择新的输出目录，并同步修改命令的 --output / --artifact 路径。适配器保留已有结果，不覆盖旧地图。' : 'For another run, choose a fresh output directory in the parameter file and update --output / --artifact paths. Existing maps are preserved.'}</p>
    <p className="text-slate-400">{zh ? '用“导入离线算法的估计轨迹”加载 TUM。地图与运行清单保留在上述本地输出目录。' : 'Use “Import estimated trajectory” to load the TUM. Maps and run manifests remain in the local output directory.'}</p>
    <a href="https://github.com/Hsief/FMCW-simulator/blob/main/integrations/README.md" target="_blank" rel="noreferrer"
      className="inline-flex items-center gap-1 text-cyan-300 hover:underline">
      {zh ? '完整安装、坐标约定与运行说明' : 'Full setup, coordinate conventions and run instructions'}<ExternalLink className="h-3 w-3" />
    </a>
  </div>;
  return compact
    ? <details className="mt-3 rounded border border-slate-800 bg-slate-950/30 p-2">
      <summary className="cursor-pointer text-[11px] text-cyan-300">{zh ? '上游来源、安装与离线运行' : 'Upstream, installation and offline run'}</summary>
      <div className="mt-2">{content}</div>
    </details>
    : <div className="rounded border border-slate-700 bg-slate-950/40 p-3">{content}</div>;
}
