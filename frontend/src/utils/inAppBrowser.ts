const IN_APP_BROWSER =
  /FBAN|FBAV|FB_IAB|FBIOS|Instagram|MessengerLite|musical_ly|BytedanceWebview|Snapchat|; wv\)/i;

export function isInAppBrowser(userAgent = navigator.userAgent): boolean {
  return IN_APP_BROWSER.test(userAgent);
}
