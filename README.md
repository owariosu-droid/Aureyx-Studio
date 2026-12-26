# Aureyx Studio

[**Download Aureyx Studio for Mac**](https://github.com/owariosu-droid/Aureyx-Studio/releases/download/v0.2.0/Aureyx-Studio-macOS.zip) · [Release notes](https://github.com/owariosu-droid/Aureyx-Studio/releases/tag/v0.2.0) · [Quick start](QUICKSTART.md)

Aureyx Studio is a noncommercial digital audio workstation for Intel and Apple Silicon Macs. Arrange audio, program patterns, record takes and mix a song in one window. The Mac app includes its own editor and sounds. It runs offline using AppKit and the system WebKit framework. You can run the app without a browser, web server or Node.js.

![The Nocturne demo in Aureyx Studio with the arrangement, sound library and mixer open](docs/Aureyx-Studio.png)

## New in 0.2.0

- Drop an audio folder or a ZIP of stems into the arrangement. Stack files at a single beat or put them end to end. Sort, reorder, remove and cancel before committing the batch.
- Press **⌘F** to find a command, track or marker. Shift-click or drag across the grid to select clips, then move, duplicate, split, mute or loop them together.
- Check both channels of a waveform, trim edge silence, normalize clip gain and enter precise mixer levels. **⌘S** reuses a project destination after the first save. **⇧⌘S** opens Save As.
- The mixer and playlist draw the visible region plus a small margin. Playback looks up notes in the upcoming time window. Matching audio files share one decoded buffer.

## Install the Mac app

1. Download **Aureyx-Studio-macOS.zip** using the link above. GitHub’s green **Code → Download ZIP** button gives you the source files.
2. Unzip the file, drag **Aureyx Studio.app** into **Applications**, then double-click it in Finder.
3. This preview is signed ad hoc and has no Apple notarization. If macOS blocks it and you trust the download, go to **System Settings → Privacy & Security → Open Anyway**. Older Macs have this option in **System Preferences → Security & Privacy → General**.
4. Press **Space** to play the eight-track *Nocturne* demo. Use **⌘N** to start a project, **⌘O** to import and **⌘S** to save a portable `.aureyx` file.

[Mac release checks](https://github.com/owariosu-droid/Aureyx-Studio/actions/runs/51932843430) passed on Intel with macOS 15 and Apple Silicon with macOS 26. Both runners checked the signature, launched the same ZIP, verified the transport, mixer and demo arrangement, and imported a 48 kHz WAV through a simulated drop.

The app targets macOS 11 or later. Install the latest system WebKit updates available for your Mac. On older hardware, enable **Low-power metering** and use shorter render selections.

## What you can do

- Write patterns in the step sequencer or piano roll, play notes from the keyboard and drag audio onto the playlist.
- Arrange, trim, split, reverse and duplicate clips. Automate volume and mix with EQ, compression, saturation, delay, reverb and filtering.
- Export a stereo WAV, individual WAV stems or MIDI using **⌘E**.
- Bring in supported FL Studio patterns, notes, playlist clips and tempo. Supply matching samples to relink audio. The import report lists skipped content. FL mixer routing, plug-in state and automation do not transfer.
- Translate selected Vital, Serum 1 and Serum 2 preset parameters to the built-in synth. Sound reproduction is approximate. This build does not host AU or VST plug-ins.

Keep your original projects, presets and media. See the [quick start](QUICKSTART.md) for limits and shortcuts.

## Build from source on macOS

Install Apple Command Line Tools and Node.js 22.13 or newer. From the repository root, run

```sh
npm run build:mac
```

This installs the locked dependencies, compiles the local editor, builds the Universal 2 app with Apple's SDK, signs it ad hoc, checks the signature and writes `mac/build/Aureyx-Studio-macOS.zip`. Developer ID signing and notarization require separate credentials.

The alternative Linux cross-build uses mac/Studio.m with Zig 0.14.1, the minimal interface declarations in mac/cross, and rcodesign 0.29.0. To repeat the cross-build, run `npm ci` and `npm run build`, run `python3 mac/cross/build.py` with Zig on PATH, run `node scripts/bundle.mjs`, then `rcodesign sign "mac/build/Aureyx Studio.app"`. The cross-build does not redistribute an Apple SDK. Use the Mac build script on a Mac.

## Checks

The [Mac build workflow](https://github.com/owariosu-droid/Aureyx-Studio/actions/workflows/macos.yml) is also available from **Actions → Build and check the Mac app → Run workflow**. It builds a ZIP, extracts it, checks the bundle signature and both architectures, and launches the packaged app to verify the mixer, clips, transport and audio import. The Intel job downloads the same ZIP from the Apple Silicon build. It uploads the tested ZIP as a temporary artifact. The permanent public download is under **Releases**.

- `npm test` checks PCM sample values, stereo waveform analysis, duplicate detection, synchronized placement, range scheduling, clip slicing, envelopes, invalid files and preset translation.
- After `npm run build`, run `npm run test:desktop` for command search, clip selection, batch import, cancellation, saving and the 128-track session check. These tests use the same engine settings as the smoke tests below.
- `npm run smoke` tests the compiled editor in an isolated Chromium process with a simulated Mac file bridge. Run `npm run build` first. Set CHROME to the executable path if necessary. Set WEBKIT to a Playwright-compatible WebKit executable to test the file-based editor. `node tests/record.mjs` uses a synthetic microphone. After packaging the app, `node tests/bridge.mjs` checks the bundled editor and verifies each save chunk.
- For the additional file tests, point FIXTURES to a directory containing the test files below. They are not redistributed.
- `python3 scripts/verify-mac.py` validates both executable slices, ad-hoc code page digests, Info.plist, requirements and sealed resources of the cross-build. The ad-hoc build has no Developer ID certificate. The rcodesign CMS verifier reports an empty CMS signature in this mode. Only macOS can validate system launch policy.
- `node --experimental-strip-types scripts/waves.mjs` regenerates the compact waveform data. `node scripts/measure.mjs` measures the included demo's opening meter references using the offline audio renderer.

### External test inputs

| Local name | Public source |
| --- | --- |
| example.flp | [PyFLP, FL 20.8.4](https://github.com/demberto/PyFLP/blob/master/tests/assets/FL%2020.8.4.flp) |
| multi.flp | [PyFLP, multi-channel pattern](https://github.com/demberto/PyFLP/blob/master/tests/assets/patterns/multi-channel.flp) |
| 25.flp | [flpdiff, FL 25](https://github.com/dawhubapp/flpdiff/blob/main/tests/corpus/re_base/fl25/base_one_pattern.flp) |
| 26.flp | [flpdiff, FL 26](https://github.com/dawhubapp/flpdiff/blob/main/tests/corpus/re_base/fl26/automation_resaved.flp) |
| test.fxp | [Serum 1 fixture](https://github.com/iamkhalid2/serum-to-vital/blob/HEAD/DebugPresets/crafted/serum1/s1%20baseline%20level.fxp) |
| Temp.SerumPreset | [Serum 2 fixture](https://github.com/CharlesBT/node-serum2-preset-packager/blob/main/test/decode/temp1.SerumPreset) |
| actual.vital | [Qub1t, ba.001](https://github.com/jpriebe/qub1t-vital-presets/blob/HEAD/Presets/vol2/ba.001.vital) |

### Large session check

At 1280 × 800, the same synthetic 128-track project with 4,096 clips mounted 129 mixer strips, 130 meter views and 6,863 document elements in 0.1.0. Version 0.2.0 mounted 13 strips, 14 meter views and 2,644 elements. The test also scrolls to track 128 and resizes to 880 × 580. These are interface counts from a local editor test. CPU load, audio latency and total application memory depend on the Mac, effects and project media.

### Design notes

The FLP worker translates the flpdiff event model to a subset of the Aureyx song model. It terminates after importing. Immutable edits share unmodified data, and undo history excludes audio buffers. Repeated clips reference one source. The engine schedules a short horizon using the audio clock, reuses generated samples, suspends idle audio and limits meter updates to playback. A separate offline context uses the same signal path for WAV export. The Mac app loads the bundled HTML directly. File writes use an NSSavePanel-selected destination and a temporary sibling, with a final rename only after all chunks arrive.

The original demo and factory sounds are generated in src/model.ts and src/voices.ts. The library illustration was generated for this project. Third-party license texts are in NOTICES.txt.

Public references include the [FL Studio shortcut guide](https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/basics_shortcuts.htm), [playlist](https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/playlist.htm), [mixer](https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/mixer.htm), [flpdiff](https://github.com/dawhubapp/flpdiff), [format notes for Serum and Vital](https://github.com/iamkhalid2/serum-to-vital/blob/HEAD/docs/FORMATS.md) and the [Serum 2 container description](https://github.com/CharlesBT/node-serum2-preset-packager). Aureyx is independent of Image-Line, Xfer Records and Vital Audio.
