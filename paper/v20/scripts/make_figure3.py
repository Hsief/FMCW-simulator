#!/usr/bin/env python3
"""Draw the external-algorithm data paths, without implying a SLAM back end."""
from pathlib import Path
import argparse
import subprocess

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.font_manager import FontProperties
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch


def make(language: str, output: Path):
    width, height = 515.905517578125, 177.73228454589844
    family = 'Liberation Serif' if language == 'EN' else 'Noto Serif CJK SC'
    fontfile = subprocess.check_output(['fc-match', '-f', '%{file}', family], text=True).strip()
    font = FontProperties(fname=fontfile)
    fig = plt.figure(figsize=(width / 72, height / 72))
    ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(0, width); ax.set_ylim(0, height); ax.axis('off')
    ink = '#18202a'

    def box(x, y, w, h, lines, color, size=8.0):
        ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle='round,pad=0.35,rounding_size=3',
                                   linewidth=.8, facecolor=color, edgecolor=ink))
        step = size * 1.32
        start = y + h/2 + (len(lines)-1)*step/2
        for i, line in enumerate(lines):
            ax.text(x+w/2, start-i*step, line, ha='center', va='center', color=ink,
                    fontproperties=font, fontsize=size)

    def arrow(points):
        for a, b in zip(points[:-2], points[1:-1]):
            ax.plot([a[0], b[0]], [a[1], b[1]], color=ink, lw=.8)
        ax.add_patch(FancyArrowPatch(points[-2], points[-1], arrowstyle='-|>',
                                    mutation_scale=8, linewidth=.8, color=ink,
                                    shrinkA=0, shrinkB=1.5))

    if language == 'EN':
        labels = {
            'source': ['Browser / native', 'LiDAR + IMU', 'observations'],
            'ndjson': ['NDJSON worker'], 'ros': ['Offline ROS bag', 'conversion + replay'],
            'icp': ['DICP (Open3D 0.19)', 'Dynamic-ICP (authors)'],
            'lio': ['FMCW-LIO', 'pinned ROS1 adapter'],
            'outputs': ['Odometry outputs', 'Estimated TUM poses', 'Estimated-pose', 'PLY map'],
            'truth': ['Separate references'], 'evaluation': ['Post-run evaluation'],
        }
    else:
        labels = {
            'source': ['浏览器 / 原生端', '激光雷达与 IMU', '观测数据'],
            'ndjson': ['NDJSON 工作进程'], 'ros': ['离线 ROS bag', '转换与回放'],
            'icp': ['DICP（Open3D 0.19）', 'Dynamic-ICP（作者实现）'],
            'lio': ['FMCW-LIO', '固定版本 ROS1 适配'],
            'outputs': ['里程计输出', 'TUM 估计位姿', '按估计位姿累积', 'PLY 点云地图'],
            'truth': ['独立参考真值'], 'evaluation': ['运行结束后评价'],
        }
    box(4, 60, 87, 108, labels['source'], '#e9f2f8')
    box(107, 120, 96, 48, labels['ndjson'], '#fff6e2')
    box(107, 60, 96, 48, labels['ros'], '#fff6e2')
    box(219, 120, 167, 48, labels['icp'], '#edf5e8')
    box(219, 60, 167, 48, labels['lio'], '#edf5e8')
    box(402, 60, 109, 108, labels['outputs'], '#e9f2f8')
    box(107, 8, 112, 28, labels['truth'], '#fff6e2', 8)
    box(303, 8, 129, 28, labels['evaluation'], '#edf5e8', 8)
    for y in (144, 84):
        arrow([(91, y), (107, y)]); arrow([(203, y), (219, y)]); arrow([(386, y), (402, y)])
    arrow([(219, 22), (303, 22)])
    arrow([(457, 60), (457, 22), (432, 22)])
    output.mkdir(parents=True, exist_ok=True)
    fig.savefig(output / f'Fig3-{language}.pdf', metadata={'Title': 'FMCW-Sim external odometry adapters'})
    fig.savefig(output / f'Fig3-{language}.png', dpi=300)
    plt.close(fig)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(); parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    for language in ['EN', 'CN']: make(language, args.output)
