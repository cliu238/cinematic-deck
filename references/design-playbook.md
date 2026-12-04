# Design playbook

Read this before writing the storyboard. It covers how to turn a talk into scenes and what separates a cinematic deck from a pretty one.

## Contents

1. What the format is good at
2. From talk to storyboard
3. One idea per scene
4. Beats and pacing
5. Scene archetypes
6. Type
7. Colour and light
8. Motion
9. Sound
10. Things that make it look cheap
11. Storyboard template

## 1. What the format is good at

A slide in PowerPoint holds content. A scene here is a *moving picture* that makes one point, and the speaker talks over it. It suits keynotes, pitches, launch talks, lectures with one strong argument, and anything where the audience should remember an image. It suits dense reference material badly: tables of 30 numbers and pages of bullets belong in a document handed out afterwards.

## 2. From talk to storyboard

1. Get the content first: the user's outline, script or notes. If only a topic is given, draft the narrative (a sentence per scene plus the speaker notes) and let the user confirm it. The argument is theirs; every visual decision after that is yours.
2. Write the talk's spine in one sentence. Every scene should move that sentence forward.
3. Budget: about one scene per 1 to 2 minutes of talk, 2 to 4 beats per scene. A 20-minute talk is roughly 10 to 15 scenes.
4. For each scene decide, in this order: the point (one sentence), the picture that proves it, the beats that reveal it, the words on screen (as few as possible), the notes the speaker says.
5. Write all of it into `storyboard.md` in the deck folder before writing code (template in section 11).

## 3. One idea per scene

Each scene gets one visual metaphor taken from the subject itself, drawn large. Examples:

| Point | Picture |
|---|---|
| Growth is exponential | a curve that hugs the floor, then shoots up; then the axis turns logarithmic and it becomes a straight line |
| Small changes compound | a row of dominoes, each one larger than the last |
| Many agents, one result | thousands of instanced particles converging into a single shape |
| A deadline is close | a calendar whose pages tear away faster and faster |
| Two possible futures | the frame splits; each half plays its own version |
| Scale | zoom from one object out to a field of millions of the same object |
| Where we are now | a "you are here" marker riding a line that keeps extending past the frame |

The words on screen label the picture. They never repeat the speaker. A title of 2 to 8 words plus at most one supporting line is the norm; a scene with no text at all is often the strongest.

## 4. Beats and pacing

- A beat is one click. Use it to *reveal*: first the setup, then the turn, then the punchline. Three beats is the natural rhythm.
- Animation inside a beat lasts 0.8 to 3 s. Long builds (2.5 s+) only for the big moment.
- Stagger elements inside a beat with `s.k(i, a, b)` windows: axis 0 to 0.7, labels 0.4 to 0.9, title 0 to 0.6. Overlapping windows feel organic; strictly sequential ones feel robotic.
- Always give the eye something slow while the speaker talks: a breathing title (`sin(s.t * 0.6) * 4`), drifting noise, a slow camera orbit. A frozen frame looks broken on a big screen.
- The transition is part of the story: `dissolve` for a change of mood, `zoom` for going deeper into a topic, `flash` for a reveal or a hard cut to the conclusion, `wipe` or `push` for "next item in a sequence", `fade` when nothing should draw attention.

## 5. Scene archetypes

- **Title**: dark field with one light source (shader background), title rising in, a thin rule or subtitle on beat 2. Sound: shimmer, then pluck.
- **The number**: one huge figure counting up (`text.set` when the value changes), then the comparison that gives it meaning. Sound: riser into thud.
- **The chart**: axes draw, data draws, then one transformation that carries the insight (log scale, highlighted region, projection dashed into the future). Use `line.setPoints` to morph, `pointAt` for a riding dot.
- **The metaphor**: a 3D or particle scene that stands in for the idea (instanced meshes, closed-form motion). Text at most a corner caption.
- **The quote**: serif italic, large, on a light paper background (`tone` goes to 'none' automatically), wiped in line by line.
- **The list**: avoid. If you must, reveal items one per beat, each with its own small icon-picture, and dim the previous ones.
- **Questions / closing**: light, calm, one word large. No animation louder than a wipe.

## 6. Type

- Default roles: `display` for titles, `body` for captions, `mono` for numbers and code, `serif` for quotes.
- Sizes on the 1920×1080 frame: title 96 to 160, scene heading 48 to 64, caption 28 to 40, labels 20 to 24. Nothing under 20: projectors are blurry.
- Chinese: weights 600 to 700 for headings read best; keep CJK headings under about 14 characters per line; let `maxWidth` wrap long lines, the engine keeps punctuation off line starts.
- Use `[[accent]]` for the single word that carries the point, once per scene.
- Number formatting: thousands separators, tabular feeling by using the `mono` role for counters.
- For consistent rendering on other computers embed a subset of an OFL font (see qa-and-delivery.md). System fallbacks differ between Mac and Windows.

## 7. Colour and light

- Pick one background mood for the whole deck (deep near-black, or warm paper) and at most one or two scenes that break it for effect.
- One accent colour across the deck, used for "this is the point". A warm accent (amber, coral) on a cool dark field is the classic cinematic pairing.
- Light comes from somewhere: a glow band in the background, a key light in 3D, `glow` on the important element. Bloom only catches values above `threshold`, so push the important thing (glow > 1, boost > 1, emissive) and leave the rest below 1.
- Dark scenes: `tone: 'agx'` (the auto default) rolls highlights off softly. Light scenes: tone turns off so white stays white.
- Grain 0.03 to 0.05 and vignette 0.2 to 0.45 give the film feel. Chromatic aberration is seasoning: ≤ 0.0015 with text on screen.

## 8. Motion

- Ease everything. `inOutCubic` for moves, `outCubic` / `outExpo` for things arriving, `linear` only for reveals that already ease internally (text `reveal`).
- Objects arrive from where they belong: a chart line from the origin, a caption from slightly below, a 3D form from a scattered state.
- Camera moves are slow (orbit 0.05 to 0.1 rad/s) and change on beats, not constantly.
- Motion must be a pure function of `s` (scene-api.md section 14).

## 9. Sound

- Sound punctuates beats; it never plays music under the talk. Ambient beds stay quiet.
- Map: reveal → shimmer or pluck, growth → riser into thud, sequence → tick, conclusion → bell, glitch → glitch. One sound per beat, two at most.
- Silence on most text-only beats is fine.

## 10. Things that make it look cheap

- Bullet lists, centred text blocks of more than two lines, a title on every scene in the same spot.
- Many accent colours, rainbow gradients, neon on black everywhere.
- Every element animating at once with the same easing and duration.
- Glows on everything; bloom over 1 on text-heavy scenes; heavy chromatic aberration.
- Stock-photo images when a drawn picture would do. Every image adds a third of its size in base64.
- Hard edges where a glow or a large soft shape ends (the quad edge): fade every glow to exactly 0 at its boundary.
- Objects cut off by the frame edge unintentionally; text overlapping 3D geometry.

## 11. Storyboard template

```markdown
# <talk title>
Spine: <one sentence>
Length: <minutes> · Audience: <who> · Language: <zh/en>
Look: <background mood>, accent <hex>, fonts <roles>

## 01 open · 开场 · transition: — · ambient: drone
Point: …
Picture: …
Beats:
1. (2.4 s) … · sfx shimmer · notes: …
2. (1.2 s) … · sfx pluck · notes: …
On screen: "…"
```
