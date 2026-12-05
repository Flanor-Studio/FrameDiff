# Visual history workflow pilots

The pilot runner invoked the public CLI on Linux on November 21, 2026. Each project used a fresh artifact store. The two game inputs came from existing production-adapter runs in the named project checkouts. Chromium rendered and navigated the browser workflow during this run.

| Target | Input and checks | Observed result |
| --- | --- | --- |
| Kashi Kari, LÖVE | Native lossless captures from `gameplay_720p`, bundle `cap_0010_87978`, project build `18a47eeb8ed314fa5f12cc685ed76d8f0b232c5acfb1e27fcff11dd1db02dc81` | The menu, settings, atlas and level study screens became four distinct 1280 × 720 Persian-language observations in the start-level flow. CI reported four new observations needing a reference and zero unassigned files. |
| Social Game, Three.js/WebGL | The first segment of the keyboard-driven `country_walk` checkpoint capture, bundle `cap_0017_714583`. Video SHA-256 `58e0a817b2719430c7b15120df7cc55b482b480befe7ebd8a4d022296d8e54f4` | The reset and first walking checkpoint at simulation 0 and 2,600 ms mapped to encoded 0 and 3,000 ms. The half-open span held three native frames. Thirteen other markers entered the inbox. The archive revision is identified by capture ID because this producer supplied no source hash for the walk. |
| Browser, Python module documentation | Chromium 155.0.8059.84 followed the `json.decoder` link from the rendered `json` module page. WebDriver captured both pages. An intentionally misleading label on the second capture exercised correction. | The proposed index match scored 0.88. The pilot accepted it, then assigned the same observation to the decoder page on a child revision. Both assignments were readable at their respective revisions. |

The Social Game run recorded a test review decision for the walk and added a separate locally authored observation of the spawn. A full pack reopened in a second empty project directory with three records and two original objects. A second import added zero records and zero objects. The local mark, CI observation, visual digest and branch decision retained their IDs or hashes. The restored store generated a 124,433-byte MP4 for the selected walk interval using only its own contents. Both stores ran on the same host. The automated review exercised decision persistence. Human assessment of game quality is outside these measurements.

## Repeat

Install the package and make FFmpeg, Chromium and its matching `chromedriver` available. Point the runner at these archived inputs and choose a fresh output directory. It reads the source bundles and writes all stores, browser inputs, captures, pack and JSON receipts under the output directory.

```sh
python tests/pilots/history_workflows.py /tmp/framediff-workflow-pilots \
  --kashi-capture ../kashi-kari/.game-observer/captures/cap_0010_87978 \
  --social-capture ../social-game-3d/.game-observer/captures/cap_0017_714583
```

The runner asserts the source clock mapping, candidate and corrected subject assignment, restored evidence and decision identity, and offline clip rendering. The output contains `pilot-results.json` and `offline-walk.mp4`. The checked-in authoring regression tests use small generated or repository fixtures and run independently of the external pilot inputs. [Pilot runner](../tests/pilots/history_workflows.py) · [Authoring regression tests](../tests/test_history_authoring.py)
