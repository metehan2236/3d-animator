// Word-by-word captions for a paused GSAP timeline. Input comes from build-audio.mjs.
// Each word arrives out of a blur on its spoken time; `hot` words take the accent colour.
export function addCaptions(tl, container, lines) {
  for (const line of lines) {
    const el = document.createElement("div");
    el.className = `caption caption-${line.place}`;
    el.style.opacity = "0";
    container.appendChild(el);
    tl.set(el, { opacity: 1 }, line.at);
    tl.to(el, { opacity: 0, duration: 0.14, ease: "power1.in" }, line.end);
    for (const word of line.words) {
      const span = document.createElement("span");
      span.className = word.hot ? "w hot" : "w";
      span.textContent = word.w;
      el.append(span, " ");
      tl.fromTo(span, { opacity: 0, filter: "blur(10px)", y: 6 }, { opacity: 1, filter: "blur(0px)", y: 0, duration: 0.18, ease: "power2.out" }, word.t);
    }
  }
}
