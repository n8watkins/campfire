# Camp Nightlong

**[Play it here](https://camp-nightlong.onrender.com)**

A campsite you walk around in with your friends, in the browser. Everyone controls their own character and talks with their own voice. Keep the fire up: the night doesn't end, and there's a bear.

![Six friends around a campfire at night, one playing guitar and one on a hand drum](public/assets/card.jpg)

There's nothing to install and no account to make. Open the link on a phone or a computer, choose a camper and walk in. Everybody who opens the same link is in the same camp.

## What you can do

- **Talk.** Your voice comes from where you're standing, and your character's mouth moves with it.
- **Show your face, if you want to.** Turn your camera on and your character copies your face and head. The video never leaves your device; only the movement is sent.
- **Look after the fire.** Fetch logs, chop more, put them on. A log every five minutes keeps it going well; leave it alone and it's out in about ten.
- **Toast marshmallows, make cocoa, skip stones, wave, dance, or just sit.**
- **Play music together.** New to it? Notes fall to the beat and every one you hit is in key, on guitar, banjo, hand drum or harmonica. Already a musician? Play and sing for real through your microphone.
- **Watch for the bear.** It wanders through now and then, and more often when the fire or the fun dies down. Stay by a good fire and it leaves you alone. Shouting, music, a fresh log and a torch in its eyes all send it away. If it gets you, you wake up by a tent and carry on.

Add `?camp=anything-you-like` to the address for a camp of your own.

## Controls

|                    | Phone                             | Computer                                                    |
| ------------------ | --------------------------------- | ----------------------------------------------------------- |
| Walk               | Left thumb                        | `W` `A` `S` `D` or the arrow keys, `Shift` to run           |
| Look around        | Drag anywhere else, pinch to zoom | Drag with the mouse, wheel to zoom                          |
| Do what's offered  | Tap the round button              | `E` or `Space` for the main one, `R` and `T` for the others |
| Torch              | "Do something"                    | `F`                                                         |
| Put something away | Tap its button                    | `Q`                                                         |
| Microphone         | Top right                         | `M`                                                         |
| Wave, dance, laugh | "Do something"                    | `G`, or `1` to `8`                                          |
| Play the notes     | Tap the strings                   | `D` `F` `J` `K` or the arrow keys                           |

## Run it yourself

You need [Node](https://nodejs.org) 20 or newer.

```bash
npm install
npm start
```

Then open http://localhost:8080. Browsers only allow the microphone and camera on `localhost` or over `https`, so to try it from a phone, put it online.

## Put it online

It's one small Node server that hands out the game and keeps every camp in step over WebSockets, so it needs a host that keeps a process running.

- Build: `npm install && npm run build`
- Start: `npm start`
- Health check: `/health`
- It listens on `PORT`
- Behind a proxy that names visitors in its own header, set `IP_HEADER` to that header, so one visitor's limits don't fall on everybody
- One internet address gets 500 MB of files and 1.5 GB of sound a day, and about 2.5 GB of everything together, so one visitor can't run up your bill. Change `FILES` and `DAY` in `server/index.js` to suit your host
- What it costs: eight friends round the fire for an evening use about 0.6 GB of traffic. It grows with the square of the crowd: a full camp of 24, all walking and six talking at once, uses 2.8 GB an hour

Camps live in memory. Restarting the server puts everyone back in camp a second later, with a fresh fire.

## How it's made

There's no game engine. The drawing, the walking, the sound and the network code are all in this repo, in plain JavaScript with no build tools.

| Where                                     | What                                                                             |
| ----------------------------------------- | -------------------------------------------------------------------------------- |
| `server/`                                 | Serves the files, and runs each camp: the fire, the woodpile, the song, the bear |
| `public/js/engine.js`, `shaders.js`       | The WebGL2 renderer                                                              |
| `public/js/fire.js`                       | The flames, simulated live                                                       |
| `public/js/world.js`, `sky.js`            | The campsite, the lake, the stars                                                |
| `public/js/people.js`, `face.js`          | Bodies, movement, faces, and copying your face from the camera                   |
| `public/js/voice.js`, `worklets.js`       | Live voice and live instruments                                                  |
| `public/js/jam.js`, `band.js`, `songs.js` | Playing together                                                                 |
| `public/js/rules.js`, `wire.js`           | Rules and messages shared by the browser and the server                          |
| `tools/`                                  | Scripts that made the models, textures and sound files in `public/assets`        |
| `test/`                                   | Drives real browsers against the real server, over imitation 5G and phone lines  |

## Tests

```bash
npm test
```

That checks the songs and the part that plays your friends' voices, plays through whole nights in a couple of seconds to see how long the fire lasts and when the bear comes, and tries the server's rules over real connections. The rest drive real browsers, so they need [Playwright](https://playwright.dev) with Chromium, and `ffmpeg`:

```bash
node test/play.mjs out test/scenes/drop.mjs
```

## Credits

The campers and their movement come from [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) (MIT). The guitar is adapted from [tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments) by Nicholaus P. Brosowsky ([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)), from recordings by the University of Iowa Electronic Music Studios. The banjo is adapted from Fluid (R3) SoundFont by Frank Wen, through [MIDI.js Soundfonts](https://github.com/gleitz/midi-js-soundfonts) by Benjamin Gleitzman ([CC BY 3.0 US](https://creativecommons.org/licenses/by/3.0/us/)). The harmonica and drums are from the [Versilian Community Sample Library](https://github.com/sgossner/VCSL) (CC0). Face tracking is Google's [MediaPipe](https://github.com/google-ai-edge/mediapipe) (Apache 2.0), and the lettering is [National Park](https://github.com/benhoepner/National-Park) (OFL 1.1).

What was changed, where the songs come from, and each licence or a link to it: [public/credits.txt](public/credits.txt). The files in `public/assets/people`, `public/assets/snd`, `public/fonts` and `public/vendor` keep their own licences.
