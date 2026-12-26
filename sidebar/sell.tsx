// Pi 1.11's web API does not yet re-export SellIcon. Local React wrapper around
// the unchanged Material Symbols path in Elanor Icons React 0.1.0 dist/sell.js.
// Google Material Symbols, Apache-2.0. See ./ELANOR-ICON-NOTICE.md.
export function SellIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 -960 960 960" fill="currentColor">
      <path d="M843-399 562-117q-11 11-24 16t-27 5q-14 0-27-5t-24-16L116.7-460.3Q106-471 101-483.89T96-511v-281q0-29.7 21.15-50.85Q138.3-864 168-864h281q13.91 0 26.96 5 13.04 5 23.77 15.7L843-500q11 11 16 23.5t5 26.5q0 14-5.02 27.09Q853.96-409.83 843-399ZM511-168l281-281-343-343H168v281l343 343ZM264-636q25 0 42.5-17.5T324-696q0-25-17.5-42.5T264-756q-25 0-42.5 17.5T204-696q0 25 17.5 42.5T264-636Zm216 156Z" />
    </svg>
  );
}
