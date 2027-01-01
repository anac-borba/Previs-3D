# Previs 3D

[![Tests](https://github.com/anac-borba/Previs-3D/actions/workflows/testes.yml/badge.svg)](https://github.com/anac-borba/Previs-3D/actions/workflows/testes.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6)
![MIT license](https://img.shields.io/badge/license-MIT-555)

*Leia em português: [README.md](README.md)*

**Status:** stable and complete. From here on, fixes only.

A film previsualization tool that runs in the browser. You build the scene, place the camera and see the exact framing a real lens and sensor would give you. Every shot you save goes into a storyboard with its technical data.

**[Open the tool](https://anac-borba.github.io/Previs-3D/)** (interface in Portuguese)

![Previs 3D screen](docs/tela.png)


Part of **[The Lumière project](https://anac-borba.github.io/en/projeto-lumiere/)**: the four tools share a `.lumiere` project file and the [cor-cinema](https://github.com/anac-borba/Gerador-de-LUT/tree/main/pacote) color library. Portuguese and English interface, light and dark mode, works offline. Written in TypeScript.

## New in 2.8

- **Staging.** Room with real measurements, track, dolly and crane with path and height, camera moves with several points, and actors who walk during the shot.
- **Focus.** Aperture and focus distance for the chosen lens, with depth of field in meters and blur in the image.
- **Dialogue.** The line between two actors shows in the scene, with a warning when the camera crosses the 180° line. Full coverage (master, two over-the-shoulders and two close-ups) is set up at once.
- **Your own .glb models** in the scene, kept in the browser.
- **Phone as viewfinder.** On a phone, the virtual camera turns with the device.
- Sound in the Animatic, one track per project, also in the downloaded video.

## New in 2.7

- **Animatic.** Plays the saved shots in sequence, each with its own length and camera move, and downloads the result as a video.
- **Rebuild an existing shot.** The frame studied in the Analyzer shows up next to the set, with the estimated lens and aspect ratio already on the camera. Undo brings back the previous scene.

## Scene in USD

The **.usda** button exports the set, the actors, the lights and one animated camera per shot in Universal Scene Description, the format studios use to move scenes between programs. On every change, the official USD library opens the exported file, runs its validators and compares each camera with the project. Spotlight strength matches the page: on a white wall rendered in Blender the difference was 2%. The sun follows the USD spec, but Blender reads it four times stronger and twice as wide: the add-on's "Previs do Lumière em USD" option imports it right.

## Blender add-on

The `blender/` folder holds an add-on that imports a `.lumiere` project into Blender (3.6 or newer). It creates one camera per shot with the same lens, sensor and animated move, places the actors, props and the lighting plan's lights with the right color temperature and aim, and adds timeline markers that switch camera at each shot.

To install, download `lumiere-previs-blender.zip` from Previs itself, open Edit › Preferences › Add-ons › Install in Blender and pick the file. Then use File › Import › Lumière project.

The add-on is tested inside real Blender in CI (`blender/testes/testar_no_blender.py`): the test checks camera position and direction, lens, sensor, light color and aim, markers and animation.

![Add-on test render](blender/render-de-teste.png)

## New in 2.3

- Lighting plan: three-point, Rembrandt, side window and practical lamp with backlight setups, placed around the actor in frame and aimed at their face.
- Contrast ratio on the face, from the light reaching each side, and a top-down lighting diagram as .svg and .png.
- Shot list as .csv and a shooting order that groups shots sharing the same camera position and lighting.

## New in 2.2

- Summer light at high latitudes: Stockholm, Uppsala, Fårö and Reykjavík, with European summer time set from the date.
- Day summary: sunrise, sunset and solar noon, and a note when the night never gets fully dark, when there is a white night, midnight sun or polar night.
- Shortcuts to solar noon and late afternoon.

## New in 2.0

- **Real cameras and lenses.** A catalog with ARRI Alexa 35, Mini LF, Sony Venice 2, RED V-Raptor, Blackmagic and more, plus lens sets such as ARRI Signature, Cooke S4/i and Zeiss Supreme. The focal length snaps to the lenses that exist in the set, and 2x anamorphics double the horizontal field.
- **Sunlight.** Pick a place, date and time: the sun enters the scene at the right position, with golden and blue hour. The position was checked against pysolar (error below 0.5°).
- **Camera moves.** Set a start and an end, preview the move and save it with the shot.
- **PDF storyboard**, generated in the browser, with each shot's technical data.
- **Lumière project.** Shots (with their frame) go into the project and become references in the other tools.

## What it does

- **Camera with real optics.** The field of view comes from the focal length and the usable area of the sensor (Full Frame, ARRI Alexa 35, Super 35, Micro Four Thirds, Super 16), cropped to the chosen aspect ratio (2.39:1, 1.85:1, 16:9, 4:3), as in a real camera.
- **Automatic shot size.** The app finds the closest actor inside the frame, works out the frame height at that distance and tells you whether it is a close-up, medium shot, cowboy shot, wide shot and so on.
- **Lights with color temperature.** Spotlights with temperature in Kelvin, intensity, beam angle and shadows.
- **Storyboard.** Save shots, click one to return to its framing, and export the sheet as a PNG with the lens, sensor, height and tilt of each frame.
- **Project files.** The scene is saved in the browser and can be exported and opened as JSON.

## How it works

```mermaid
flowchart LR
  esc["Lens, sensor,<br/>aspect ratio and distance"] --> opt["optica.ts<br/>field of view and frame height"]
  opt --> cena["3D scene<br/>Three.js"]
  cena --> set["Set view<br/>view frustum"]
  cena --> cam["Camera view<br/>letterbox and rule-of-thirds grid"]
  cam --> sb["Storyboard as PNG"]
```

The core math is in [`src/optica.ts`](src/optica.ts):

- field of view: `2 · atan(sensor dimension / (2 · focal length))`;
- frame height at distance `d`: `2 · d · tan(vertical FOV / 2)`;
- the canvas camera sees slightly beyond the usable area, and the matte shows the exact crop without distorting the field.

The scene uses Three.js with two views: the set, showing the camera's view pyramid, and the camera, with a rule-of-thirds grid and data along the bottom.

## Run locally

```bash
npm ci
npm run build && python3 -m http.server 8000 -d site   # opens at http://localhost:8000
npm test                                                # unit tests, type check and an end-to-end test in Chrome
```

## License

MIT
