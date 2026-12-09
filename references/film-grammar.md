# Film Grammar

This grammar was derived by breaking down a 29-second short film in the "3D without Blender" style, frame by frame and sound by sound. The method rests on observation; how that film was produced is not known. Adapt the structure to new subjects; do not copy the scene or the text.

## How to break down a reference video

An MP4 carries compressed pixels and audio; it does not carry code or scene data. So it is worked out by observation and measurement, not with reverse-engineering tools:

1. **Contact sheet:** Extract a frame every half second and look at all of them (`fps=2`, `tile`). Do not work from a single frame.
2. **Frames up close:** Open the wide shots and the close-ups at the highest resolution.
3. **Inventory:** List every visible object and its parts. Compare the reference with your own scene in a two-column table and mark what is missing.
4. **Sound:** Produce a spectrogram (`showspectrumpic`) and look at the rhythm of the speech and the effects. Get the transcript with timestamps.
5. **Read the light:** Which surface receives which light? What looks like a single light is often several lights with separate jobs.
6. **Measure and compare:** Measure the tones with `look-stats.mjs`, put the same moments side by side, fix the biggest difference, repeat.

## Adapting the example scene to a subject

Structure and techniques carry over; objects do not. In the chip film test, these points stood out:

- **The subject sets the scale:** If a macro object is built at real scale, the focus blur looks macro on its own. But `fstop`, `shake`, point size and bubble size must also come down to the same scale. At centimeter scale, `fstop` 7–16 and `shake` 0.0002 are the starting point.
- **Hide the scale change with a flash:** Go from one world to another (the top of the board, the inside of the chip) with a whip and an exposure burst. On the next frame, move the camera to the new world.
- **Use the space's own logic:** The "room" is not a room for every subject. Inside the chip, metal layers and columns give the depth instead of a window, and the data flow carries the light.
- **The ban on flat boxes applies here too:** Printed circuitry on the walls of the blocks, light flow along the traces. On a repeating object, detail comes from texture.
- **The story skeleton stays the same:** Hook, crowd, ordinary look, transformation, explanation, labels, wireframe, badge. The words and objects change with the subject.

## Structure

In one sentence: raise curiosity, show the ordinary result, let the viewer experience the transformation, explain why, close.

| Time | Beat | What goes through the viewer's mind | Technique |
|---|---|---|---|
| 0–10% | **Hook:** Low-angle glide, light shaft, the space appears | "What is this?" | Wide lens, visible shaft |
| 10–20% | **Claim:** Move in on the hero, claim on screen | "Really?" | Silhouette flash, on-screen text and strikethrough |
| 20–25% | **Social proof:** Floating bubbles, elements opening in mid-air | "Everyone is asking" | 3D planes, pop effect, depth of field |
| 25–32% | **Ordinary input:** Dive into the screen, a lazy prompt is typed | "That is how I write too" | Screen fills the frame, key sounds |
| 32–40% | **Ordinary result:** Gray, flat scene | "Yes, this is what comes out" | All cinema settings off |
| 40–45% | **Joke and transition:** A detail in close-up | A smile | Whip, camera roll |
| 45–55% | **Transformation:** Same space, full image | "Wow" | Exposure burst, impact sound, widest shot |
| 55–63% | **Cause:** The object behind the secret, in close-up | "What is it?" | Low pass, focus on the object |
| 63–75% | **Explanation:** Progress on screen, level-up | "Got it" | Bar fills, check marks, badge + impact |
| 75–88% | **Components:** Words appear in the scene | "So there is this much to it" | REC viewfinder, chrome labels, sound rings |
| 88–93% | **Behind the scenes:** Wireframe band | "So it really is code" | `film.wire` |
| 93–100% | **Close:** Badge, call to action | Action | Final whip, pop + impact, fade to black |

If the duration changes, keep the proportions. In a 15-second film, drop the social proof and the behind-the-scenes.

## Camera

- **Do not use hard cuts.** Transitions are a whip, a dive into the screen, or a pass alongside an object.
- **Alternate movement and stillness.** Long glide (2–3 s) → 0.4 s whip → short, nearly still hold (1–2 s) → repeat.
- **Whip:** 0.35–0.5 s, `inOutQuint`. Motion blur takes the place of the cut.
- **Some travel in every shot**, even at the calmest moment. Roll (`roll`) is 4–8° in close-ups, 1–2° in wide shots.
- **Dive into the screen:** The lens does not change; the camera moves toward the screen. The screen should not fill the frame completely; leave the bezel or the top bar at the edge.
- **Lens math:** In 16:9 with a 40mm lens, the field width is 0.875 times the distance and the height is 0.49 times. Calculate this first to fit the object in the frame.

## Space

The hero is where the eye goes, but its surroundings are what convey quality.

Depth comes from layers; every wide shot should have four layers:

- **Foreground:** Dark objects close to the camera: a bookshelf, a curtain. Most of it stays in darkness and frames the shot.
- **Midground:** The hero and the desk. The space under the desk is visible too: a drawer, a trash can, a cable.
- **Background:** The wall shelf and the things on it, folders, a pen holder. Their shadows form blocks on the wall.
- **Exterior:** The sky and building silhouettes seen through the window, a roller blind, a windowsill.
- **Camera position:** Keep the hero small; pull back to see the room. The hero can be about 15% of the frame.
- **The hero's parts:** Build an object that will go into close-up with its real parts: drive bays, feet, vents, screen bezel, a real key layout, two key colors.
- **Desk surface:** The hero + 6–10 small objects. Each one can be used once in the story.
- Objects that will later be taken into close-up (phone, floppy disk) should be placed and detailed from the very start.
- The screen must always be live; it must not be blank at any moment. The story also advances through the screen.

## Look

The values were taken from the final state in `scene.js` and are starting points:

- **Light is three jobs, coming from the same direction:** an unpatterned key light on the hero (`heroKey`), large soft blocks on the walls (`slats` 7, `soft` 18), and thin lines only on the desk, as painted shadow. If the lines fall across the hero, the image looks like prison bars.
- On cream plastic, dark burnt shadows with orange edges at the contact points (`burn`).
- For glossy surfaces, `bakeEnvironment`: the desk's polish reflects its own room.
- The wall is neutral beige; the light supplies the warmth. The desk is a saturated dark red.
- `blackPoint` 0.012, `contrast` 1.2: Shadows really go to black.
- `midTint` warm, `highlightTint` cool: The cream surface is orange, the brightest areas bluish white.
- Bloom threshold 0.95, halo color orange: Bright edges look as if they are burning.
- `vignette` 0.6, `grain` 0.03, `aberration` 0.0024.

- **Hazy opening, hard transformation:** Before the transformation, the blacks are slightly lifted and bloom is high (`look.lift`, low `contrast`). At the transformation, the blacks are crushed and the contrast rises.

## Details missed in the comparison

These go unnoticed on the contact sheet and show up in tightly spaced frames. Inspect the fast moments every 0.1 seconds.

- **Style stutter:** At the moment of the claim, successive styles of 0.1 s each: blue negative, edge lines on black, pale wash, silhouette on a gradient, red tint (`look.stylize` 1–4, `camera.layers` for the silhouette). Meanwhile the on-screen text runs in garbled letters, then becomes sharp, then is struck through.
- **A bad render is not clay:** The colors look washed out (`saturation` 0.42), the light has no direction, the wall has plain stripes, the screen is a torn black shape. The viewer reads this as "a broken default result", and reads a clay model as "work not finished yet".
- **The object takes part in the story:** The floppy disk does not sit on the desk; it lifts off, turns its label to the camera and goes into the drive. Give an event to every object taken into close-up.
- **Screens are real interfaces even when small:** The phone screen has a status bar, a title, a sender, a speech bubble, a clock and soft keys. The body must be lighter in color than the desk, and the screen must sit inside a distinct black bezel; otherwise its edge disappears and the screen looks as if it has overflowed.
- **The lamp shade is bright inside:** To a camera looking from below it looks like a bright ball; to a camera looking from above, dark green. The same object gives two different silhouettes.
- **The wireframe band is filled with color:** Not just lines: dark lines over a bright green fill.
- **The wall shadow can be painted:** Instead of chasing the desired diagonal shadow bars with light, put a soft transparent layer on the wall.

## Sound

Measured reference (`earshot`): tech house music from start to finish, about 115 BPM, −14.1 LUFS, narrow loudness range (3.5 LU), music and speech in every 5-second window. What carries the film is continuous voiceover over continuous music. Effects are added on top of that.

- The music plays from the start of the film to the end; a downbeat is aligned with the moment of the transformation.
- Voiceover from start to finish, in short sentences, with gaps of at most 1 s. At least 9 dB above the music.
- Thin out the music on the closing sentence: the last word is the one most easily masked.
- A very short, quiet `tick` on every caption word.
- A `whoosh` on every whip. Its peak should land on the transition; it should start about 0.4 s earlier.
- A `riser` before the transformation, a `thud` exactly at the transformation.
- `pop` for things that newly appear, `blip` for screen events, `click` for typing.

## Captions

- Top center, no more than two lines. It can move down to the bottom on the explanation beat.
- Word by word from blurred to sharp, at the same moment as the audio.
- Keyword in gold, body text white with a blue halo.
- The line stays until the voiceover ends and a little after, then fades out fast.
