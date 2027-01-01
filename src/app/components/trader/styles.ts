/** Shared Vending Trader button and card styles (site tokens only). */
const BUTTON = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-3 text-center font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-primary";

export const PRIMARY = `${BUTTON} bg-green-primary text-navy hover:bg-green-hover`;
export const NAVY = `${BUTTON} bg-navy text-white hover:bg-navy-800`;
export const OUTLINE = `${BUTTON} border border-gray-300 bg-white text-navy hover:bg-navy-50`;
export const ON_DARK = `${BUTTON} text-white ring-1 ring-white/30 hover:bg-white/10`;
export const CARD = "rounded-2xl border border-gray-200 bg-white";
export const FIELD_LABEL = "mb-1 block text-sm font-semibold text-navy";
/** 16px text on phones keeps iOS from zooming into a focused field. */
export const FIELD = "min-h-11 text-base! sm:text-sm!";
