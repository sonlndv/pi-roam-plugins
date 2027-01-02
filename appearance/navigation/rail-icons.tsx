import type { SVGProps } from 'react';

/* One set with Pi's own rail icons: a 20 unit box, 1.5 unit lines, 14 unit squares.
   The Projects heading uses Pi's FolderIcon, the folder of its rows. */
const Line = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" {...props} />
);

export const ChatIcon = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true" fill="currentColor">
    <path d="M3 17V4.5A1.5 1.5 0 0 1 4.5 3h11A1.5 1.5 0 0 1 17 4.5v8a1.5 1.5 0 0 1-1.5 1.5H6Zm1.5-3.62.88-.88H15.5v-8h-11Z" />
  </svg>
);

/** Rows to put in order. */
export const ArrangeIcon = () => (
  <Line>
    <path d="M3 5.75h14M3 10h9.5M3 14.25h5" />
  </Line>
);

export const SlidersIcon = () => (
  <Line>
    <path d="M3 6.25h7.25m5 0H17M3 13.75h1.75m5 0H17" />
    <circle cx="12.75" cy="6.25" r="2.25" />
    <circle cx="7.25" cy="13.75" r="2.25" />
  </Line>
);
