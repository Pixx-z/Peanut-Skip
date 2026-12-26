# Peanut Skip

Skip the recurring helicopter sub celebration and Yoda scream in TheBurntPeanut’s YouTube replays. For sub celebrations, the default timing keeps the first **3 seconds** and then skips **25 seconds**. An alert detected at 12:00 skips from 12:03 to 12:28. Yoda skips from the detected start to **20 seconds** later. Updating applies these timings to existing matches without rescanning. This unofficial userscript runs locally in Brave with Tampermonkey.

[Install Peanut Skip](https://raw.githubusercontent.com/Pixx-z/Peanut-Skip/main/PeanutSkip.user.js) · [Read the source](./PeanutSkip.user.js) · [Open the training replay](https://www.youtube.com/watch?v=8D_LGwHqbac)

## Set up once

1. Install [Tampermonkey](https://www.tampermonkey.net/) in desktop Brave. In **Extensions → Manage extensions → Tampermonkey → Details**, turn on **Allow User Scripts** if prompted. Review scripts before installing them.
2. Open the **Install Peanut Skip** link above and choose **Install**. Reload any YouTube tabs you already had open.
3. Open the training replay above. Click **Learn and test both** in the player. Leave it open for about a minute. It samples 12:00 and 34:43 with the player muted, tests both at 4×, and returns to your position.
4. Once you see **Both detected**, play another [TheBurntPeanut replay](https://www.youtube.com/@TheBurntPeanut/streams). Use normal speed for best results. If the panel asks for audio access, click the player to start matching.

## Change skip times

Click **Peanut Skip** in the upper left of the video. Set **Wait** and **Skip** for each alert, then click **Save times**. Times apply immediately to new and saved matches across Peanut replays in this browser. No reload or rescan is needed.

- **Wait** keeps the first part of an alert. Increase this if the skip starts too early.
- **Skip** controls how many seconds to jump. **Ends at** shows how far into the alert playback resumes.
- Use whole seconds (0–120 for Wait and 1–120 for Skip). **Reset to defaults** followed by **Save times** restores Subs to 3 + 25 and Yoda to 0 + 20.

## While watching

Open **Peanut Skip** near the upper left of the player to see timestamps, play through a saved match or pause skipping. New sounds take a few seconds to recognize. The same timing applies to new and saved matches. A late detection still lands at the original end time.

| Control | Action |
| --- | --- |
| Undo or Alt + U | Replay the last skip within seven seconds |
| Alt + J | Jump immediately by the Subs skip length |
| Alt + K | Jump immediately by the Yoda skip length |
| Stop scan | Pause a background scan and save progress |

## Optional advance scan

In a **separate tab**, open the training replay and choose **Scan next 3**. Peanut Skip scans a fixed sample of three consecutive Tarkov replays after the training video, in [first](https://www.youtube.com/watch?v=RgCeVr_S9z4), [second](https://www.youtube.com/watch?v=v8qeC-e-AjU), [third](https://www.youtube.com/watch?v=ADAlZ9d-QXo) order. It does not follow your watch history.

The **Audio** time shows the last audio analyzed. If the audio disconnects, the scanner retries from its last checkpoint. The scanner requests **144p** in its own tab and displays the actual resolution beside the speed. It keeps YouTube’s quality preference separate by suppressing writes to that preference in the scan tab. If 144p is unavailable or YouTube changes the player, scanning continues at the available quality. Normal viewing tabs keep their own resolution.

Leave the scan tab open and the computer awake. You can watch in another tab. The queue plays muted at 4×, takes about 5½ hours plus buffering, uses bandwidth and may change your YouTube watch history and resume positions. Use **Stop scan** before closing the tab so **Resume scan** is available. If the tab closed unexpectedly, reopen the active replay with `#peanut-scan` appended to its URL.

## Limits and privacy

The detector compares audio patterns. It can miss quiet or changed alerts and can mistake similar sounds for a match. It cannot identify every donation or detect a silent animation. Only the two training timestamps are built in. Matching works on other replays without running the optional queue.

The script loads on www.youtube.com to handle YouTube navigation. It checks the channel before analyzing player audio. It uses no microphone and keeps frequency peaks, timestamps and scan progress in Tampermonkey. It makes no SponsorBlock submissions and includes no audio or video files. Disable it in the Tampermonkey dashboard at any time. Reinstall from the link above to update manually.
