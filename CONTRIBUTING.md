# Contributing

The skill grows by the pieces films leave behind. Three kinds of contribution are welcome.

**A kit** (a creature, vehicle, prop, effect or set). Add `kits/<name>/` as described in `kits/README.md`, with:
- the module, obeying the rules in `references/extending.md`;
- a README stating real size, options and what it cannot do;
- its turnaround sheet from `assets/turnaround/`, and for anything that walks, the measured foot slip.

**A fix or a new building block in `assets/rig/`.** Keep every example rendering: run the four examples from a fresh clone as `SKILL.md` describes, and look at the frames. Say in the pull request what you rendered and what you saw.

**A correction to the documentation.** The most useful test is to give the skill, with no other help, to a fresh Claude session and ask for a film of something the kit does not ship. Every place it had to read the source instead of the docs is a documentation bug.

No sound, music, model or film files in the repository: link the source and its license instead.
