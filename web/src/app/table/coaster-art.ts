interface Inks {
  paper: string;
  strong: string;
  soft: string;
  spark: string;
}

const inks: Inks[] = [
  { paper: '#ecd9ac', strong: '#1f5a3c', soft: '#4f8a63', spark: '#d98a1f' },
  { paper: '#1f5f9e', strong: '#f0e3c0', soft: '#7fb0d2', spark: '#e3a23a' },
  { paper: '#e3a23a', strong: '#17402b', soft: '#b56c14', spark: '#f5e6bd' },
  { paper: '#17402b', strong: '#ecd9ac', soft: '#3f7a56', spark: '#e3a23a' },
  { paper: '#dfeaf0', strong: '#1f5f9e', soft: '#7fb0d2', spark: '#d98a1f' },
];

const around = (count: number, draw: (angle: number, index: number) => string) =>
  Array.from({ length: count }, (_, index) => draw((index * 360) / count, index)).join('');

const spin = (angle: number, shape: string) => `<g transform="rotate(${angle} 100 100)">${shape}</g>`;

const motifs: ((ink: Inks) => string)[] = [
  ({ strong, spark }) =>
    around(16, (angle, index) =>
      spin(angle, `<path d="M100 100 90 30h20z" fill="${index % 2 ? spark : strong}"/>`),
    ) + `<circle cx="100" cy="100" r="24" fill="${strong}"/>`,
  ({ strong, soft, spark }) =>
    around(4, (angle) =>
      spin(
        angle,
        `<path d="M100 100q-34-32 0-70q34 38 0 70" fill="${strong}"/><path d="M100 100q-15-24 0-50q15 26 0 50" fill="${soft}"/>`,
      ),
    ) + around(4, (angle) => spin(angle + 45, `<path d="M100 100q-13-28 0-62q13 34 0 62" fill="${spark}"/>`)),
  ({ strong, soft }) =>
    [52, 82, 112, 142]
      .map(
        (y, index) =>
          `<path d="${index % 3 ? `M28 ${y}q18-24 36 0t36 0 36 0 36 0` : `M46 ${y}q18-24 36 0t36 0 36 0`}" fill="none" stroke="${index % 2 ? soft : strong}" stroke-width="13" stroke-linecap="round"/>`,
      )
      .join(''),
  ({ strong, soft, spark, paper }) =>
    `<path d="M34 94q44-46 96-6l34-24q-8 32 0 60l-34-22q-52 40-96-8z" fill="${strong}"/><path d="M78 72q14 24 0 46M94 68q14 28 0 54M110 72q12 22 0 44" fill="none" stroke="${soft}" stroke-width="5"/><circle cx="56" cy="90" r="6" fill="${paper}"/><path d="M40 148q14-14 28 0t28 0 28 0 28 0" fill="none" stroke="${spark}" stroke-width="7" stroke-linecap="round"/>`,
  ({ strong, spark, paper }) =>
    around(5, (angle) => spin(angle, `<path d="M100 100 82 74l18-46 18 46z" fill="${strong}"/>`)) +
    `<circle cx="100" cy="100" r="19" fill="${spark}"/><circle cx="100" cy="100" r="9" fill="${paper}"/>`,
  ({ strong, spark }) =>
    [-1, 1]
      .map((side) =>
        [44, 66, 88, 110]
          .map(
            (y) =>
              `<path d="M100 ${y + 22}q${side * 34}-2 ${side * 34}-30q${side * -34} 2 ${side * -34} 30" fill="${spark}"/>`,
          )
          .join(''),
      )
      .join('') +
    `<path d="M100 28v136" stroke="${strong}" stroke-width="6" stroke-linecap="round"/><path d="M100 46q-12-8 0-24q12 16 0 24" fill="${spark}"/>`,
  ({ strong, soft, paper }) =>
    `<circle cx="100" cy="100" r="68" fill="${strong}"/><circle cx="100" cy="100" r="58" fill="${paper}"/>` +
    around(8, (angle) => spin(angle, `<path d="M100 92 82 52q18-12 36 0z" fill="${soft}"/>`)),
  ({ strong, soft, spark }) =>
    `<path d="M100 48q-52 8-48 62q6 44 46 46q44-2 50-46q2-54-48-62" fill="${spark}"/><path d="M96 152q-20 26-4 30q24 0 16-30z" fill="${soft}"/><path d="M100 50q-6-22 22-26q2 22-22 26" fill="${strong}"/><path d="M70 90q4-18 18-22" fill="none" stroke="${strong}" stroke-width="5" stroke-linecap="round"/>`,
  ({ strong, soft, spark, paper }) =>
    `<circle cx="100" cy="100" r="68" fill="${strong}"/><circle cx="100" cy="100" r="50" fill="${paper}"/>` +
    around(6, (angle) =>
      spin(
        angle,
        `<circle cx="100" cy="41" r="10" fill="${spark}"/><circle cx="100" cy="41" r="4" fill="${strong}"/>`,
      ),
    ) +
    `<path d="M66 100h68M100 66v68" stroke="${soft}" stroke-width="5"/>`,
  ({ strong, soft, spark }) =>
    [0, 1, 2, 3, 4]
      .flatMap((row) =>
        [0, 1, 2, 3, 4].map((column) =>
          Math.hypot(row - 2, column - 2) < 2.4
            ? `<path d="M${100 + (column - 2) * 28} ${86 + (row - 2) * 28}l14 14-14 14-14-14z" fill="${[strong, soft, spark][(row * 2 + column) % 3]}"/>`
            : '',
        ),
      )
      .join(''),
];

export function coasterSvg(design: number): string {
  const ink = inks[(design + Math.floor(design / motifs.length)) % inks.length];
  const dots = around(28, (angle) => spin(angle, `<circle cx="100" cy="11.5" r="1.9" fill="${ink.soft}"/>`));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 200 200"><circle cx="100" cy="100" r="99" fill="${ink.paper}"/><circle cx="100" cy="100" r="94" fill="none" stroke="${ink.strong}" stroke-width="3"/>${dots}<circle cx="100" cy="100" r="82" fill="none" stroke="${ink.strong}" stroke-width="2"/>${motifs[design % motifs.length](ink)}</svg>`;
}

export const coasterUrl = (design: number) => `data:image/svg+xml,${encodeURIComponent(coasterSvg(design))}`;
