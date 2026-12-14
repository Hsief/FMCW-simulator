# Troubleshooting

Start with the symptom below. The [installation table](getting-started.md) distinguishes the browser, the official Windows or Ubuntu release, and a source checkout. macOS can use the browser or build the web frontend; the official release does not include a native macOS executable.

## Before changing a setting

- **Blank packaged web page:** unpack all files, run `start.cmd` or `python3 start.py`, and open the address the launcher prints. A `file://` URL is for the manual, not the simulator. Use Python 3.11+.
- **My scene or recording is missing after opening a different address:** browser data is separated by profile, scheme, hostname, and port. Return to the original origin and export the project or recording before clearing browser data. See [storage and recovery](datasets.md).
- **A project imports but there are no frames:** a `.fmcwproj.json` restores scene and settings only. Import the full `.fmcw4d.json` into Dataset Center. Verify the recording reached a nonzero frame count before exporting.


## 1. WebGL Performance or Low Frame Rate

- **Symptom:** Stuttering viewport or slow frame stepping in large worlds.
- **Fix:**
  1. Lower the **Visual Quality Tier** in the World sidebar from `ultra` / `high` to `medium` or `low` and verify that it is the rendering workload you are changing. For a sensor comparison, keep the scan settings fixed and record their actual coverage..
  2. In the **Sensor Designer**, check the **Point Rate Budget** badge — profiles exceeding ~100k pts/s in-browser are better suited for offline step capture than 60 FPS manual driving.
  3. Ensure hardware acceleration is enabled in Chrome/Edge (`chrome://settings/system`) and that the browser is not falling back to software WebGL (SwiftShader).

## 2. Local Bridge Connection Refused or `401 Unauthorized`

- **Symptom:** Clicking **Connect** in the **Bridge** tab fails with `Failed to fetch`, `401`, or `403`.
- **Checks:**
  1. Confirm `python3 bridge/bridge_server.py --port 8765` is running in a terminal. Open its `/health` endpoint on the local machine before testing the workbench.
  2. Copy the exact `FMCW_BRIDGE_TOKEN` printed at startup into the **Bearer Token** input field in the Bridge tab.
  3. Confirm you opened FMCW-Sim on an allowlisted local origin (`http://localhost:3000`, `http://127.0.0.1:3000`, `http://localhost:5173`, or `http://127.0.0.1:5173`). Custom origins are rejected with HTTP `403` by default for security; pass `--allowed-origin http://localhost:<port>` if running on a custom local port.

## 3. Windows + WSL2 Bridge Networking

- **Symptom:** The browser runs on Windows while `bridge_server.py` runs inside WSL2 Ubuntu, and `http://127.0.0.1:8765` does not respond.
- **Fix:**
  - Modern Windows 11 with WSL2 localhost forwarding automatically routes `127.0.0.1:8765` between Windows and WSL2.
  - If disabled on your machine, check `.wslconfig` (`localhostForwarding=true`) and restart WSL (`wsl --shutdown`), or query the WSL2 interface IP via `hostname -I` inside Ubuntu.

## 4. External Subprocess Rejected at Registration (`400 Bad Request`)

- **Symptom:** Bridge returns `Disallowed shell metacharacters in command` or `Executable is outside allowed directory`.
- **Cause:** `bridge_server.py` enforces `shell=False` and restricts executed scripts/binaries to `--exec-dir` (default: repository root).
- **Fix:** Remove pipes/redirects (`|`, `&&`, `;`) from the launch command and place your script or compiled binary inside the workspace (or pass `--exec-dir /path/to/your/slam/dir` when launching `bridge_server.py`).

## 5. `ATE / RPE` Displays `N/A` on Uploaded Datasets

- **Cause:** This is expected behavior when a real dataset is imported without an accompanying TUM ground-truth trajectory (`groundTruthSource === 'none'`). FMCW-Sim never fabricates ground truth to display artificial error numbers.
- **Fix:** Import a matching `.tum` reference trajectory in the **Datasets** tab if it uses the same time base and pose convention. Check the matched frames and alignment separately. A short trajectory may still have no valid RPE pairs.

## 6. Doppler Velocity Is `0.0 m/s` on Every Point

- **Cause:** Either a **ToF LiDAR preset** (`modality: 'tof'`) is active in the Sensor Designer, or an imported real dataset lacks a radial velocity column (`hasDoppler: false`).
- **Fix:** Switch to an **FMCW (4D Doppler)** preset in the **Sensors** workspace and click **Apply to 3D Simulation**.

## 7. Gamepad Not Responding in Drive Mode

- **Fix:** Click inside the 3D viewport and press any button on your controller first (browsers keep the HTML5 Gamepad API inactive until a physical button press occurs after page load).
