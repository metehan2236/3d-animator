# Sound

Real recordings make the biggest difference. In measurement, code-generated sounds stayed at a `p_real` of 0.5–0.6, while real recordings came out at 0.87–0.99.

## Finding sources

Get the user's permission to download. State the file name, the source and the approximate size.

1. **Code fallback:** `make-sfx.mjs` and `make-music.mjs` run without downloading anything. If there is no permission or no internet, use them and state their limits.
2. **Effects and ambience:** Freesound, with the CC0 filter only:
   `https://freesound.org/search/?q=<query>&f=license%3A%22Creative+Commons+0%22&s=Rating+%28highest+first%29`
   Wait a few seconds between results; the site rejects rapid requests.
3. **Verify the license on the file's own page:** `https://freesound.org/s/<id>/` must contain `creativecommons.org/publicdomain/zero`. Download the `-hq.ogg` or `-hq.mp3` preview on the page. Do not just trust the filter and move on.
4. **Music:** Mixkit (`https://assets.mixkit.co/music/<id>/<id>.mp3`). The Stock Music Free License is free for social media, advertising and YouTube, and does not require attribution. TV, radio, video games, CD/DVD, re-release as music and registration in a rights-management system are prohibited. The license can change; read it at `https://mixkit.co/license/` for every project and tell the user.
5. **Source log:** For every file, write the source, owner, license and page URL into `assets/raw/sources.json`, and hand over the list at delivery.

## Finding the right moment

Most recordings are long and have dead air at the start. If `earshot` is installed:

```python
from earshot import api
api.find("run.mp3", "fast footsteps running", top=3)      # start, end and quality
api.realness("run.mp3")
```

A `z` above 3 is a strong match. Do not use a clip that comes back as "no match". Set `trim` according to the moment used.

## `script.json`

```json
{
  "music": { "file": "assets/raw/track.mp3", "offset": 4, "gain": 0.24, "duck": 0.55, "stops": [18.72], "silence": [[18.72, 25.38]] },
  "beds": [{ "file": "raw/city.mp3", "trim": [2, 58], "gain": 0.36, "from": 0, "to": 30 }],
  "sfx": [{ "file": "raw/skid.mp3", "trim": [6.2, 7.8], "at": 18.72, "gain": 1, "pan": 0, "rate": 1, "fade": [0.01, 0.25] }]
}
```

- `beds`: Continuous bed. Real ambient sound instead of a gap of silence.
- `silence`: Cuts the music completely. The quietest moment of the film has the biggest impact.
- `rate`: Raises or lowers the pitch of the sound. For a small ball, speed up a large-ball recording by 1.1–1.2.
- `pan`: −1 left, 1 right. It should match the position in the image.

## Placement

- Every sound should come from a cause in the image and sit on the same frame. Take the ball contact times from the code.
- Leave silence after the hit. At the moment of braking, cut the music and let the ambient sound stay.
- Not every cut needs an effect. Too many hits sound cheap.
- The voiceover should be at least 9 dB above the music (`voiceToMusicDb`).
- The whole mix is automatically brought to −14 LUFS and below −1 dBTP true peak.

## If only the sound changed in a revision

Do not re-render the image:

```bash
ffmpeg -y -i final.mp4 -i assets/soundtrack.wav -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -b:a 256k -shortest final-mix.mp4
```
