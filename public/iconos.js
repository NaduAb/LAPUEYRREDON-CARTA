// Dibujos de cada sección (copiados del diseño de Claude Design).
// La clave es el "id" de la categoría en menu.js.
// destellos: true muestra las estrellitas a la izquierda del dibujo.
(function () {
  const V = "#803C44", C = "#F6EABA", R = "#FC4E48", M = "#78D2BA", W = "#fff", CR = "#FFF7DF";
  const S = `stroke="${V}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"`;

  const rodaja = (cx, cy, r, ri, len, fill) => {
    const d = Math.SQRT1_2 * len;
    const pts = [[len, 0], [d, d], [0, len], [-d, d], [-len, 0], [-d, -d], [0, -len], [d, -d]];
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" ${S}></circle>` +
      `<circle cx="${cx}" cy="${cy}" r="${ri}" fill="none" stroke="${C}" stroke-width="2"></circle>` +
      pts.map(([x, y]) => `<path d="M${cx} ${cy}L${(cx + x).toFixed(1)} ${(cy + y).toFixed(1)}" stroke="${C}" stroke-width="2"></path>`).join("");
  };

  window.ICONOS = {
    rodaja,
    S,
    tragos: {
      destellos: true,
      svg: `<g transform="rotate(10 60 60)">${rodaja(84, 24, 15, 11.4, 10.8, R)}
        <path d="M36 22H84C90 60 78 80 60 80C42 80 30 60 36 22Z" fill="${W}" ${S}></path>
        <path d="M35 44C48 36 70 50 85 43C85 64 76 75 60 75C44 75 35 64 35 44Z" fill="${R}" ${S}></path>
        <path d="M43 52C43 60 46 65 50 68" fill="none" stroke="${W}" stroke-width="2.5" stroke-linecap="round"></path>
        <path d="M60 80V106" ${S}></path><path d="M42 110Q60 99 78 110Z" fill="${W}" ${S}></path></g>`,
    },
    botellas: {
      destellos: false,
      svg: `<g transform="rotate(8 60 60)"><path d="M52 18H68V38C68 46 82 50 82 64V104Q82 110 76 110H44Q38 110 38 104V64C38 50 52 46 52 38Z" fill="${M}" ${S}></path>
        <rect x="50" y="8" width="20" height="12" rx="2" fill="${C}" ${S}></rect>
        <rect x="38" y="66" width="44" height="30" fill="${C}" ${S}></rect>
        <circle cx="60" cy="81" r="9" fill="${R}" ${S}></circle>
        <path d="M53 42V28" stroke="${W}" stroke-width="2.5" stroke-linecap="round"></path></g>`,
    },
    cervezas: {
      destellos: true,
      svg: `<g transform="rotate(8 60 60)"><path d="M36 54H26Q14 54 14 68V74Q14 90 28 90H38" fill="none" stroke="${V}" stroke-width="11"></path>
        <path d="M36 54H26Q14 54 14 68V74Q14 90 28 90H38" fill="none" stroke="${R}" stroke-width="7"></path>
        <path d="M34 40H86L82 108H38Z" fill="${R}" ${S}></path>
        <path d="M46 52L48 98M60 52V98M74 52L72 98" ${S}></path>
        <path d="M32 46C20 40 28 24 40 28C42 14 62 12 66 24C76 14 94 22 88 34C98 42 88 52 78 48C70 56 60 54 56 48C48 56 36 54 32 46Z" fill="${W}" ${S}></path></g>`,
    },
    "sin-alcohol": {
      destellos: true,
      svg: `<g transform="rotate(-10 60 60)"><path d="M36 14H84L78 108H42Z" fill="${W}" ${S}></path>
        <path d="M39.5 36H80.5L76.5 103H43.5Z" fill="${M}" ${S}></path>
        <rect x="46" y="42" width="17" height="17" fill="${C}" ${S} transform="rotate(18 54 50)"></rect>
        <rect x="58" y="60" width="17" height="17" fill="${C}" ${S} transform="rotate(-14 66 68)"></rect>
        <rect x="46" y="76" width="16" height="16" fill="${C}" ${S} transform="rotate(8 54 84)"></rect>
        <path d="M70 40L82 2" stroke="${V}" stroke-width="4" stroke-linecap="round"></path></g>`,
    },
    whisky: {
      destellos: true,
      svg: `<path d="M28 38H92L86 104H34Z" fill="${W}" ${S}></path>
        <path d="M31 62H89L85.5 99H34.5Z" fill="${R}" ${S}></path>
        <rect x="42" y="50" width="22" height="22" fill="${C}" ${S} transform="rotate(14 53 61)"></rect>
        <rect x="63" y="60" width="19" height="19" fill="${C}" ${S} transform="rotate(-16 72 69)"></rect>`,
    },
    picoteo: {
      destellos: true,
      svg: `<path d="M16 104L106 14" stroke="${V}" stroke-width="4" stroke-linecap="round"></path>
        <g ${S}><ellipse cx="44" cy="76" rx="20" ry="15" transform="rotate(-45 44 76)" fill="${M}"></ellipse>
        <ellipse cx="77" cy="43" rx="20" ry="15" transform="rotate(-45 77 43)" fill="${M}"></ellipse></g>
        <ellipse cx="54" cy="66" rx="5" ry="4" transform="rotate(45 54 66)" fill="${C}" ${S}></ellipse>
        <ellipse cx="87" cy="33" rx="5" ry="4" transform="rotate(45 87 33)" fill="${C}" ${S}></ellipse>`,
    },
    papas: {
      destellos: true,
      svg: [[30, 24, -12, 35, 52], [42, 12, -5, 47, 40], [55, 18, 2, 60, 46], [67, 8, 5, 72, 36], [79, 22, 12, 84, 50], [49, 28, -3, 54, 56], [63, 30, 6, 68, 58]]
        .map(([x, y, a, cx, cy]) => `<rect x="${x}" y="${y}" width="10" height="56" fill="${C}" ${S} transform="rotate(${a} ${cx} ${cy})"></rect>`).join("") +
        `<path d="M24 54Q60 70 96 54L86 110H34Z" fill="${R}" ${S}></path>
        <path d="M42 61L46 109M60 63V109M78 61L74 109" stroke="${C}" stroke-width="5"></path>
        <path d="M24 54Q60 70 96 54L86 110H34Z" fill="none" ${S}></path>`,
    },
    empanadas: {
      destellos: false,
      svg: [[15, 74], [20, 60], [29, 48], [40, 40], [53, 35], [67, 35], [80, 40], [91, 48], [100, 60], [105, 74]]
        .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="${C}" ${S}></circle>`).join("") +
        `<path d="M14 80C16 38 104 38 106 80Q60 98 14 80Z" fill="${C}" ${S}></path>
        <path d="M40 66L48 74M56 62L64 70M72 64L80 72" ${S}></path>`,
    },
    picadas: {
      destellos: true,
      svg: `<rect x="12" y="34" width="96" height="62" rx="12" fill="${R}" ${S}></rect>
        <circle cx="36" cy="54" r="14" fill="${CR}" ${S}></circle>
        <circle cx="54" cy="66" r="14" fill="${CR}" ${S}></circle>` +
        [[31, 50], [38, 48], [33, 59], [50, 62], [58, 60], [52, 72], [60, 70]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.4" fill="${V}"></circle>`).join("") +
        `<path d="M72 60L98 46V60L72 74Z" fill="${C}" ${S}></path>
        <path d="M72 60L98 46L80 44Z" fill="${W}" ${S}></path>
        <circle cx="84" cy="84" r="6" fill="${M}" ${S}></circle>
        <circle cx="30" cy="82" r="6" fill="${M}" ${S}></circle>`,
    },
    pizzas: {
      destellos: true,
      svg: `<g transform="rotate(12 60 60)"><path d="M60 114L22 38Q60 18 98 38Z" fill="${C}" ${S}></path>
        <path d="M16 38Q60 6 104 38Q106 46 98 46Q60 26 22 46Q14 46 16 38Z" fill="${W}" ${S}></path>
        <circle cx="48" cy="54" r="9" fill="${R}" ${S}></circle>
        <circle cx="74" cy="58" r="9" fill="${R}" ${S}></circle>
        <circle cx="60" cy="82" r="8" fill="${R}" ${S}></circle>
        <circle cx="62" cy="44" r="4" fill="${M}" ${S}></circle>
        <circle cx="60" cy="68" r="4" fill="${M}" ${S}></circle></g>`,
    },
    sandwiches: {
      destellos: false,
      svg: `<path d="M12 50L60 18L108 50V60H12Z" fill="${C}" ${S}></path>
        <path d="M10 62Q20 74 30 64T50 64T70 64T90 64T110 62V60H10Z" fill="${M}" ${S}></path>
        <path d="M12 70H108V80H12Z" fill="${R}" ${S}></path>
        <path d="M12 80H108V98Q108 102 104 102H16Q12 102 12 98Z" fill="${C}" ${S}></path>`,
    },
    hamburguesas: {
      destellos: false,
      svg: `<path d="M14 54C14 16 106 16 106 54Z" fill="${C}" ${S}></path>
        <path d="M42 36L46 34M58 30H62M74 36L78 38M52 44H56M68 44L72 45" ${S}></path>
        <path d="M10 58Q20 70 30 60T50 60T70 60T90 60T110 58V55H10Z" fill="${M}" ${S}></path>
        <rect x="14" y="66" width="92" height="14" rx="7" fill="${V}" ${S}></rect>
        <path d="M16 80H104V90Q104 100 92 100H28Q16 100 16 90Z" fill="${C}" ${S}></path>`,
    },
  };
})();
