// Normal Dark / Paper look for every website. One source for both:
//  - content.js (applies it while you browse), and
//  - tools/make-early-css.mjs, which writes early-dark.css / early-paper.css. The background registers that file so the
//    browser paints it BEFORE the page shows, so there's no flash of the white page.
// H is the selector for the page root. The early files use html:not(.so-early-off) so the page script can switch them off.
// eslint-disable-next-line no-unused-vars
var SO_MODES = {
  css(want, H = "html") {
    const FLIP = "invert(1) hue-rotate(180deg)";
    const UI = `${H}>#so-tldr,${H}>#so-label,${H}>#so-cover-layer,${H}>#so-update`;
    // (no <picture>: sites often give it display:contents, where a filter does nothing; its <img> is caught instead)
    const MEDIA = "img,video,canvas,iframe,embed,object,svg image,[style*='background-image']";
    if (want === "paper") return `${H}{filter:sepia(.3) brightness(.9) contrast(.92)!important}`;
    // Flip the page: white -> #333333 (the gray of Edge's dark toolbar, Angie's pick), black text -> #cccccc (contrast .6),
    // and every color a bit calmer (saturate .75) so harsh reds don't glow.
    // Pictures, videos and parts that were already dark get flipped back: normal colors, a little dimmer and calmer.
    return `${H}{background:#fff!important;filter:${FLIP} contrast(.6) saturate(.75)!important}` +
      `${H} :is(${MEDIA},[data-so-keep]):not(:is(${MEDIA},[data-so-keep]) *){filter:saturate(1.1) brightness(.88) contrast(1.2) ${FLIP}!important}` +
      `${UI}{filter:contrast(1.67) saturate(1.33) ${FLIP}!important}`;
  },
};
if (typeof module !== "undefined") module.exports = SO_MODES;
