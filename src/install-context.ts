/** Standalone takes precedence even if an embedded browser UA survives launch. */
export function installContext(
  userAgent: string,
  standalone: boolean,
  touchPoints = 0,
) {
  const apple =
    /iPhone|iPad|iPod/i.test(userAgent) ||
    (/Macintosh/i.test(userAgent) && touchPoints > 1);
  const android = /Android/i.test(userAgent);
  const embedded =
    /FBAN|FBAV|FB_IAB|Messenger|Instagram|WhatsApp|Gmail|GoogleMail|GSA\/|; wv\)/i.test(
      userAgent,
    ) ||
    (apple &&
      /AppleWebKit/i.test(userAgent) &&
      !/Safari|CriOS|FxiOS|EdgiOS/i.test(userAgent));
  return { apple, android, embedded: !standalone && embedded, standalone };
}

export const display = "(display-mode: standalone)";
export function browserContext() {
  if (typeof window === "undefined" || !window.matchMedia)
    return installContext("", true);
  return installContext(
    navigator.userAgent,
    !!(
      window.iwillbeInstalled ||
      window.matchMedia(display).matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone
    ),
    navigator.maxTouchPoints,
  );
}
