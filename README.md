# TreadLab

**Turn treadmill runs and exercise bike rides into Strava-ready FIT files, with
elevation gain and your own heart rate.**

Treadmill runs normally reach Strava with zero elevation. In TreadLab you
rebuild the session from its speed and incline, add the heart rate your watch
recorded, and download one FIT file with the climb in it.

It runs in your browser and works offline. The app never sends your files
anywhere; you upload the result to Strava yourself.

## Open it

| Where | How |
| --- | --- |
| **Online, or on a phone** | Go to **https://mountainmm.github.io/treadlab/**. To install it, use **Share → Add to Home Screen** in Safari, or **Install app** in Chrome. After that it works with no signal. |
| **Any computer, offline** | Double-click **`TreadLab-any-computer.html`**. The whole app is in that one file and it only needs a web browser. It can't use a Bluetooth strap, and some browsers forget your plan when you reload. |
| **Windows, from this folder** | Double-click **`TreadLab.bat`**. |

**"Python was not found"?** `TreadLab.bat` needs Python, and a download from
GitHub does not include it. Use `TreadLab-any-computer.html` instead; there is
nothing to fix.

**Copied the whole folder to another drive?** `Verify.bat` checks that every
file arrived undamaged. It is meant for full copies: a GitHub download always
shows differences, because the Python files are not included.

## The three tabs

1. **Plan** - build the session as segments. Each one becomes a lap.
   - **by** sets what you type: time, distance, or both. With both, the speed is
     worked out for you, which is handy for "10 km in 65 minutes".
   - **hill** is either the incline in % or the total climb in metres.
   - **power** and **cad** are optional averages. Leave them blank and they are
     left out of the file.
   - To build intervals, tick some rows and press **duplicate**.
   - When it looks right, press **use this plan →**.
2. **Live run** - or record it as you go, changing speed and incline when the
   treadmill does. Keys: **Space** start/pause, **↑ ↓** speed, **← →** incline
   (hold **Shift** for bigger steps), **L** lap.
3. **Finish & export** - add heart rate, choose the activity type and download
   the FIT file.

**On a bike?** Make one segment with **by** set to `dist + time`, type the
averages from the console into **power** and **cad**, and choose **Virtual ride**
or **Indoor ride** when you export.

## Adding your heart rate

- **From a watch file (recommended).** On the Finish tab, load the `.fit` file
  your watch recorded during the same session. TreadLab copies its heart rate,
  plus cadence and temperature if they are there, and uses its real start time.
  If the lines on the chart don't match up, nudge them with the offset buttons.
- **Live, from a Bluetooth strap.** On the Live tab, press **connect strap**. This
  needs Chrome or Edge. Brave has it switched off until you enable Web Bluetooth
  in `brave://flags`, and iPhones don't support it.

## Uploading to Strava

1. Export as **Virtual run** or **Virtual ride**. Strava keeps the elevation for
   those; it may drop it for "Treadmill run".
2. Upload the file at **strava.com/upload**.
3. **Make your first upload private and check it.**
4. If your watch uploaded the same session, delete that copy so it isn't counted
   twice.

The **map loop** draws your route in empty ocean, far from any real road or
segment. Choose **no map** if you would rather not have one.

## Good to know

- Your plan is saved, but reloading the page clears an activity you haven't
  exported yet.
- Type cadence in steps per minute for a run and rpm for a ride.
- Power is a single average, so ignore Strava's normalised power and intensity.
- A plan can be up to 48 hours long. If you see that warning, you probably typed
  metres instead of kilometres.

## More

- [DEVELOPING.md](DEVELOPING.md) - publishing, hosting, tests and how the engine works
- [VERSIONS.md](VERSIONS.md) - what the project is made of
- [LICENSE](LICENSE)
