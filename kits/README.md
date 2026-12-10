# Kits

Reusable pieces that films have left behind: a creature, a vehicle, a prop, an effect, a set.
The skill looks here before modeling something new.

One folder per kit:

```
kits/<name>/
  <name>.js      export function build<Name>(options) -> { root, update(t) }
  README.md      what it is, options, real size, limits, how it was checked
  sheet.jpg      the turnaround sheet
```

Rules a kit follows are in `references/extending.md`: a pure function of time, real scale,
one module, checked alone in the turnaround studio (change its one import: `import { build<Name> as buildHero } from "./<name>.js";`).

Your own kits live only on your machine unless you send them upstream (`CONTRIBUTING.md`).
