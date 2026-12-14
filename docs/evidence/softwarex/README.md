# FMCW-Sim: data and reproducibility examples

[简体中文](README.zh-CN.md) · [Workbench](https://hsief.github.io/FMCW-simulator/?lang=en&scene=urbanTraffic) · [Urban collection workflow](../../URBAN_RESEARCH.md)

The examples below answer different questions. The scene screenshot is an actual browser capture. The plots use simulator outputs rather than generated illustration. The supplied object references are not detector or tracker predictions.

| Example | What to inspect | Source and rerun |
|---|---|---|
| [Figure 4: first visible return](fig4/README.md) · [EN image](fig4/Fig4-EN.jpg) | The same beam reaches the wall or an oncoming vehicle. | Tagged six-beam fixture, original CSV and rendering script. |
| [Figure 5: urban acquisition](fig5/README.md) · [EN image](fig5/Fig5-EN.jpg) | Browser scene, measured Doppler and reference object membership. | Browser CI capture plus a separate deterministic, same-scene audit frame. |
| [Figure 6: localization and perception](fig6/README.txt) · [EN image](fig6/Fig6-EN.jpg) | Position error against reference; labelled returns by instance over 12 scans. | Archived upstream playback and repeatable urban scan audit. |

Open the example directories for data, code and test conditions. The two parts of Figure 6 are independent examples. Numerical agreement with simulations does not establish sensor accuracy on a real vehicle.
