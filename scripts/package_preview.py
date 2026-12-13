"""Package a relative-path Vite build as a standalone local browser preview."""

import argparse
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]

START = '''"""Serve only the bundled static site on this computer."""
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread


class Handler(SimpleHTTPRequestHandler):
    # Windows registry MIME associations sometimes break ES modules.
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm"}


if __name__ == "__main__":
    site = Path(__file__).resolve().parent / "site"
    if not (site / "index.html").is_file():
        raise SystemExit("Extract the full ZIP before starting the preview.")
    try:
        server = ThreadingHTTPServer(("127.0.0.1", 3000), partial(Handler, directory=str(site)))
    except OSError as error:
        raise SystemExit(f"Cannot listen on 127.0.0.1:3000. Check for another server. {error}")
    with server:
        url = "http://127.0.0.1:3000/"
        print(f"FMCW-Sim  {url}  (Ctrl+C to stop)", flush=True)
        Thread(target=webbrowser.open, args=(url,), daemon=True).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
'''

WINDOWS = r'''@echo off
cd /d "%~dp0"
where py >nul 2>&1
if errorlevel 1 (
    python start.py
) else (
    py -3 start.py
)
if errorlevel 1 (
    echo Install Python 3.8+ and check that port 3000 is available.
    pause
)
'''

README = """FMCW-Sim 离线预览

请解压整个 ZIP。需要 Python 3.8 或更新版本，无需安装 Node.js 或额外的 Python 包。
Windows 双击 start.cmd。macOS 和 Linux 在解压目录中执行 python3 start.py。
浏览器会自动打开 http://127.0.0.1:3000/ ，也可手动访问该地址。
如端口已占用，请先停止占用该端口的程序。保留终端窗口，按 Ctrl+C 停止服务。
请通过本地服务访问，直接打开 index.html 会影响模块及资产加载。

默认打开 Bistro 街区。Alt+K 打开快速操作，可导出原生扫描表并查看实验结果。
架空线与退化廊道 http://127.0.0.1:3000/?scene=gallery_t04&carrier=quadruped
停车场和移动机器人 http://127.0.0.1:3000/?scene=garage_p02&carrier=mobile_robot
顶部两个菜单可切换场景与载体。
仓库和背包 http://127.0.0.1:3000/?scene=warehouse_w01&carrier=backpack
货场和四足机器人 http://127.0.0.1:3000/?scene=freight_c03&carrier=quadruped
原始街区 http://127.0.0.1:3000/

体验模式用 W/A/S/D 驾驶，科研模式可直接打开 http://127.0.0.1:3000/?mode=research 。
录制后请到“数据集”下载完整序列，保存为 .fmcw4d.json 文件。
浏览器自动保存的序列仅在同一浏览器配置和站点地址下可用。清除站点数据将丢失本地记录。
此包提供前端和内置算法。外部算法桥接服务请另行从源码仓库启动。

网页使用现有仿真引擎。独立的 C++ 物理核心未在此包中运行。
六个载体为设备模型，手持与背包未包含操作员。机器人使用简化刚体动力学。
新增场景采用合成网格，反射率未经过传感器实测标定。
模型来源见 site/assets/sites/ATTRIBUTION.md 和 site/assets/carriers/ATTRIBUTION.md。
项目源码与更新 https://github.com/Hsief/FMCW-simulator/tree/feat/next-gen-fmcw-simulator
代码许可见 LICENSE。Bistro 街区由 Amazon Lumberyard 提供，采用 CC BY 4.0 许可。
衍生作品及署名详见 site/assets/bistro/ATTRIBUTION.md。Poly Haven 资产的 CC0 清单见 manifest.json。
"""


def package(site: Path, output: Path) -> None:
    index = site / "index.html"
    if not index.is_file() or 'src="./assets/' not in index.read_text(encoding="utf-8"):
        raise SystemExit("Run npm run build first (relative base, not build:pages).")
    if site == output or site in output.parents:
        raise SystemExit("Choose an output path outside dist/.")
    files = {
        "start.py": START.encode(),
        "start.cmd": WINDOWS.replace("\n", "\r\n").encode("ascii"),
        "README.txt": README.encode("utf-8-sig"),
        "LICENSE": (ROOT / "LICENSE").read_bytes(),
        "manifest.json": (ROOT / "assets/manifest.json").read_bytes(),
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=output.parent, delete=False) as tmp:
        path = Path(tmp.name)
    try:
        with ZipFile(path, "w") as archive:
            # ZipInfo supplies a fixed timestamp, independent of build and checkout times.
            for name, data in files.items():
                archive.writestr(ZipInfo(name), data, compress_type=ZIP_DEFLATED)
            for file in sorted(site.rglob("*")):
                if file.is_symlink():
                    raise ValueError(f"Unexpected symlink in distribution: {file}")
                if file.is_file():
                    name = "site/" + file.relative_to(site).as_posix()
                    archive.writestr(ZipInfo(name), file.read_bytes(), compress_type=ZIP_DEFLATED)
        with ZipFile(path) as archive:
            archive.getinfo("site/assets/bistro/ATTRIBUTION.md")
            for model in ("rover", "scanner", "pack", "quadruped", "wagon", "hex"):
                archive.getinfo(f"site/assets/carriers/{model}.glb")
            for site_id in ("P02_Garage", "W01_Logistics", "C03_Freight"):
                archive.getinfo(f"site/assets/sites/{site_id}.glb")
            corrupt = archive.testzip()
            if corrupt:
                raise ValueError(f"CRC failure: {corrupt}")
        path.replace(output)
    finally:
        path.unlink(missing_ok=True)
    print(f"{output}  ({output.stat().st_size:,} bytes)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="ZIP path outside dist/")
    args = parser.parse_args()
    if args.output.suffix.lower() != ".zip":
        parser.error("Output must have a .zip extension.")
    package(ROOT / "dist", args.output.resolve())
