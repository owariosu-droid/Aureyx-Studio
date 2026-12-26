# Aureyx Studio

**0.2.0 · Noncommercial preview for Mac**

## First launch

Download **Aureyx-Studio-macOS.zip** from [GitHub Releases](https://github.com/owariosu-droid/Aureyx-Studio/releases/tag/v0.2.0).

1. Unzip the download and move **Aureyx Studio.app** to Applications. The app contains Intel and Apple Silicon code. Its deployment target is macOS 11 or later. The editor uses Apple’s built-in WebKit. It opens in the app window and runs offline.
2. Open the app in Finder. This preview is signed ad hoc and has no Apple notarization. Gatekeeper may block it. If you trust the build and macOS offers **Open Anyway**, look in System Settings → Privacy & Security. On older systems, look under System Preferences → Security & Privacy → General. Leave system-wide security protections enabled.
3. Press **Space** to hear *Nocturne*, the included eight-track project. The meters initially show measured peak RMS levels from the demo. They switch to live stereo readings during playback.
4. Choose **File → New project** to begin a blank session, or **Import** to continue an existing song.

The editor processes music locally. Save with **⌘S** before quitting. The first save after launch or opening a project asks for a destination. Subsequent saves reuse it for that session. **⇧⌘S** saves under a new name or to another folder. If the saved file is moved or modified externally, Aureyx asks for a destination again. Keep a backup of your original project and sample library.

## Import audio

1. Drop a recording on a track. The guide shows the target track and snapped time. Drop outside the track lanes to add a track. You can also use **Import → Choose files** or **Audio folder**.
2. For a batch, choose **Separate tracks** to line up stems or **Consecutive clips** to build a sequence. **Sort by name** puts take 2 before take 10. The arrows change the order. Choose the drop position, bar 1, loop start or current playhead.
3. Click **Import**. Cancel stops the batch before it changes the song. A report lists any skipped files. One **⌘Z** undoes a completed batch. Matching missing sample names relink first.
4. Find imported media under **Sounds → Project**. Click to audition, drag to place another clip, or double-click to use as the selected track’s sampler. Identical audio files share one source even if their names differ.
5. Double-click an audio clip to inspect duration, sample rate, channels and source peak. **Trim silence** shortens the edges of a recording below −60 dBFS, keeping the audible material in sync. **Normalize** adjusts clip gain toward a −1 dBFS source peak with up to 24 dB of boost. The original file is unchanged.

For synchronized stems, export all files from the same start time, then import them at **Bar 1**. A ZIP with an FLP opens as a project. An audio-only ZIP imports into your existing song.

The direct reader supports common uncompressed WAV, AIFF, AIFC and CAF files. Other encodings and compressed formats use the Mac’s installed decoder. Convert a file to standard PCM WAV if its codec is unavailable.

## Select and edit faster

| Action | Shortcut |
| --- | --- |
| Find a command, marker or track | ⌘F |
| Extend a selection | Shift-click to add or remove clips. Drag from empty space to draw a selection. |
| Select all arrangement clips or clear the selection | ⌘A or Esc |
| Nudge the selection one grid step or one bar | ← / → or Shift plus ← / → |
| Duplicate, split or mute the selection | ⌘D, ⌘K or ⌘U |
| Loop the selection | ⌘L |
| Fit the song or selection | ⌘0 or ⌘G |

Click a numeric slider value to type it. Click the number below a mixer fader to enter decibels. Hold Shift for fine knob adjustments. Toggle **Follow playhead** to edit away from the playback position. The app remembers follow mode and snap resolution.

## Continue an FL Studio project

For the best chance of finding all source audio, export a **Zipped loop package** from FL Studio and drop the ZIP into Aureyx. You can also drop an .flp with its sample files. For an exact synth or effects sound, render that part as a WAV stem starting at bar 1 in FL Studio, then import it at bar 1 and mute its substitute in Aureyx.

The import report lists missing media. Use **Relink files by name** or select a missing file to substitute another sample. Reopen the report via **Options → Project info**. Missing sample instruments use built-in sounds. Missing audio regions are silent until linked.

Aureyx imports the first playlist and groups notes by instrument channel. FL’s original playlist rows, extra arrangements, plug-in states, effects, routing, audio stretching, slide behavior and automation do not transfer. Basic note pitch, length, timing and velocity are editable. If a project only has patterns, Aureyx lays them out in sequence. Save the result as a new **.aureyx** project. There is no FLP writer.

## Make a pattern

- Click **+** beside the pattern picker. Toggle steps in **Channel rack**. Right-click a step for an accent. Use the arrows to switch bars.
- In **Piano roll**, click to draw notes. Drag to move, pull a right edge to resize, Shift-drag vertically to change velocity, or right-click to erase. Use the arrow keys to nudge a selected note and Shift with up or down to change octaves.
- Press **R** to record computer-keyboard notes into the current pattern. A W S E D F T G Y H U J K play chromatically. Z and X change octaves. Press R again to finish. For microphone input, click the red record button and choose **Record microphone**. The operating system may request permission. Use headphones and check the timing of each take.
- Select **Pattern** to loop your pattern. Click **To playlist** to place its instrument parts at the playhead. Switch to **Song** for the whole arrangement.

## Arrange and mix

- Drag audio onto the playlist. Drop onto a lane to use its mixer strip, or outside the lanes to create a new track. WAV is the most portable format. Other codecs depend on the system decoder.
- Click a sound in the Sounds panel to preview it, double-click to add a channel, or drag onto a track to change its note instrument. Drop one .vital, Serum 1 .fxp or Serum 2 .SerumPreset onto a track to translate it into the Aureyx synthesizer.
- Drag clips to move them. Drag an edge to trim. Option-drag to duplicate. Copies on the same channel share pattern edits. Right-click and choose **Make pattern unique** to edit one independently. Moving a pattern clip to a different channel makes an independent part.
- Click the ruler to seek. Shift-drag for a loop. Use 1 through 5 for select, draw, split, erase and volume automation. In automation mode, click to create a point and drag it to adjust gain. Right-click to remove it.
- Select a mixer channel to reach its EQ, compressor, saturation, delay, reverb and filter. Click a light to toggle an effect or its name to edit. Drag knobs vertically and double-click to reset. The **M** button mutes a track and **S** solos it.
- **F5** opens the playlist, **F6** the rack, **F7** the piano roll and **F9** the mixer. Try Fn if your Mac uses those keys for system controls. **Shortcuts** in the bottom bar lists the other commands.
- Click the moon in the bottom bar to change themes or enable **Low-power metering**.

## Save and render

**⌘S** saves editable patterns, arrangement, mixer settings, translated patches and referenced media to a portable .aureyx archive. **⌘E** exports 16- or 24-bit WAV at 44.1, 48 or 96 kHz, a ZIP of soloed WAV stems, or MIDI notes. Stem renders apply master processing individually and may sum differently from the stereo mix. MIDI omits audio and effects.

**Project info** estimates decoded audio memory including sources used by undo history. It excludes the application itself, effects, reverse buffers and export memory. The editor frees unreferenced audio after it leaves the undo history and clipboard. Save and reopen to release unused media sooner. Low-power metering defaults on when the system reports four or fewer logical processors. For older Macs, try 44.1 kHz, low-power metering and shorter export regions. This build limits expanded project archives to 512 MB, embedded media to 510 MB, stem exports to about 480 MB and each render to 12 minutes including its tail.

## Compatibility

The built-in synth approximates oscillator tuning, levels, envelopes and selected static wavetable frames. It does not run Vital, Serum, AU or VST plug-ins. Modulation, sample and granular engines, third-party FX and external wavetables may sound very different. Keep the source presets. Audio pitch and tempo edits use playback-rate and clip timing controls without elastic time stretching.

[Mac build checks](https://github.com/owariosu-droid/Aureyx-Studio/actions/runs/51932843430) passed on macOS 15 with Intel and macOS 26 with Apple Silicon. Both checks used the same archived app. Microphone permissions, physical recording latency, file dialogs and memory use on older Macs still need hands-on testing. Third-party licenses are included in the app’s Resources folder.
