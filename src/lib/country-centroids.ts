import { MAP_VIEWBOX } from "@/lib/map-locations";

/** Approximate geographic centers ("CODE lat lon"), public-domain values, 1-2 decimals. */
const RAW = `
AC -7.95 -14.36|AD 42.55 1.6|AE 23.4 53.8|AF 33.9 67.7|AG 17.06 -61.8|AI 18.22 -63.07|AL 41.15 20.17|AM 40.07 45.04
AO -11.2 17.9|AQ -80 0|AR -38.4 -63.6|AS -14.3 -170.7|AT 47.5 14.55|AU -25.3 133.8|AW 12.5 -69.97|AX 60.2 20
AZ 40.14 47.58|BA 43.9 17.7|BB 13.19 -59.54|BD 23.7 90.4|BE 50.5 4.5|BF 12.24 -1.56|BG 42.7 25.5|BH 26.07 50.56
BI -3.37 29.9|BJ 9.3 2.3|BL 17.9 -62.83|BM 32.3 -64.75|BN 4.5 114.7|BO -16.3 -63.6|BQ 12.2 -68.3|BR -14.2 -51.9
BS 25.03 -77.4|BT 27.5 90.4|BV -54.42 3.36|BW -22.3 24.7|BY 53.7 27.95|BZ 17.2 -88.5|CA 56.1 -106.3|CC -12.16 96.87
CD -4.04 21.76|CF 6.6 20.9|CG -0.23 15.8|CH 46.8 8.2|CI 7.54 -5.55|CK -21.24 -159.78|CL -35.7 -71.5|CM 7.4 12.35
CN 35.9 104.2|CO 4.57 -74.3|CR 9.75 -83.75|CU 21.5 -77.8|CV 16.0 -24.0|CW 12.17 -68.98|CX -10.5 105.7|CY 35.1 33.4
CZ 49.8 15.5|DE 51.2 10.45|DJ 11.8 42.6|DK 56.3 9.5|DM 15.4 -61.4|DO 18.7 -70.2|DZ 28.0 1.66|EC -1.8 -78.2
EE 58.6 25.0|EG 26.8 30.8|EH 24.2 -12.9|ER 15.2 39.8|ES 40.5 -3.7|ET 9.1 40.5|EU 50.1 9.0|FI 61.9 25.7
FJ -17.7 178.1|FK -51.8 -59.5|FM 6.9 158.2|FO 62.0 -6.8|FR 46.2 2.2|GA -0.8 11.6|GB 54.0 -2.5|GD 12.1 -61.7
GE 42.3 43.4|GF 3.9 -53.1|GG 49.46 -2.58|GH 7.95 -1.0|GI 36.14 -5.35|GL 71.7 -42.6|GM 13.4 -15.3|GN 9.9 -9.7
GP 16.25 -61.55|GQ 1.65 10.27|GR 39.07 21.8|GS -54.4 -36.6|GT 15.8 -90.2|GU 13.44 144.8|GW 11.8 -15.2|GY 4.86 -58.9
HK 22.3 114.2|HM -53.1 73.5|HN 15.2 -86.2|HR 45.1 15.2|HT 18.97 -72.3|HU 47.2 19.5|IC 28.3 -15.9|ID -0.8 113.9
IE 53.4 -8.2|IL 31.0 34.9|IM 54.24 -4.55|IN 20.6 78.96|IO -6.3 71.9|IQ 33.2 43.7|IR 32.4 53.7|IS 64.96 -19.0
IT 41.9 12.6|JE 49.2 -2.13|JM 18.1 -77.3|JO 30.6 36.2|JP 36.2 138.25|KE -0.02 37.9|KG 41.2 74.8|KH 12.6 104.99
KI 1.87 -157.4|KM -11.9 43.9|KN 17.36 -62.78|KP 40.3 127.5|KR 35.9 127.8|KW 29.3 47.5|KY 19.3 -81.25|KZ 48.0 66.9
LA 19.86 102.5|LB 33.85 35.86|LC 13.9 -60.97|LI 47.17 9.56|LK 7.9 80.8|LR 6.4 -9.4|LS -29.6 28.2|LT 55.2 23.9
LU 49.8 6.1|LV 56.9 24.6|LY 26.3 17.2|MA 31.8 -7.1|MC 43.74 7.4|MD 47.4 28.4|ME 42.7 19.4|MF 18.08 -63.05
MG -18.8 46.9|MH 7.1 171.2|MK 41.6 21.7|ML 17.6 -4.0|MM 21.9 95.96|MN 46.9 103.8|MO 22.2 113.55|MP 15.2 145.75
MQ 14.64 -61.0|MR 21.0 -10.9|MS 16.74 -62.2|MT 35.9 14.4|MU -20.3 57.55|MV 3.2 73.2|MW -13.25 34.3|MX 23.6 -102.5
MY 4.2 102.0|MZ -18.7 35.5|NA -22.96 18.5|NC -20.9 165.6|NE 17.6 8.1|NF -29.04 167.95|NG 9.1 8.7|NI 12.9 -85.2
NL 52.1 5.3|NO 60.5 8.5|NP 28.4 84.1|NR -0.52 166.93|NU -19.05 -169.87|NZ -40.9 174.9|OM 21.5 55.9|PA 8.54 -80.8
PE -9.2 -75.0|PF -17.7 -149.4|PG -6.3 143.96|PH 12.9 121.8|PK 30.4 69.3|PL 51.9 19.1|PM 46.94 -56.3|PN -24.4 -128.3
PR 18.2 -66.6|PS 31.95 35.2|PT 39.4 -8.2|PW 7.5 134.6|PY -23.4 -58.4|QA 25.35 51.2|RE -21.1 55.5|RO 45.9 24.97
RS 44.0 21.0|RU 61.5 105.3|RW -1.94 29.9|SA 23.9 45.1|SB -9.6 160.2|SC -4.7 55.5|SD 12.9 30.2|SE 60.1 18.6
SG 1.35 103.8|SH -15.95 -5.7|SI 46.15 14.99|SJ 77.6 15.6|SK 48.7 19.7|SL 8.46 -11.78|SM 43.94 12.46|SN 14.5 -14.45
SO 5.15 46.2|SR 3.9 -56.0|SS 6.9 31.3|ST 0.19 6.6|SV 13.8 -88.9|SX 18.04 -63.07|SY 34.8 39.0|SZ -26.5 31.5
TA -37.1 -12.3|TC 21.7 -71.8|TD 15.45 18.7|TF -49.3 69.3|TG 8.6 0.8|TH 15.9 100.99|TJ 38.9 71.3|TK -9.2 -171.85
TL -8.87 125.7|TM 38.97 59.56|TN 33.9 9.5|TO -21.2 -175.2|TR 38.96 35.2|TT 10.7 -61.2|TV -7.1 177.6|TW 23.7 121.0
TZ -6.4 34.9|UA 48.4 31.2|UG 1.4 32.3|UM 19.3 166.6|US 39.8 -98.6|UY -32.5 -55.8|UZ 41.4 64.6|VA 41.9 12.45
VC 12.98 -61.3|VE 6.4 -66.6|VG 18.4 -64.6|VI 18.34 -64.9|VN 14.1 108.3|VU -15.4 166.96|WF -13.77 -177.15|WS -13.76 -172.1
XK 42.6 20.9|YE 15.55 48.5|YT -12.8 45.2|ZA -30.6 22.9|ZM -13.1 27.85|ZW -19.0 29.15
`;

export const COUNTRY_CENTROIDS: Record<string, readonly [lat: number, lon: number]> =
  Object.fromEntries(
    RAW.split(/[|\n]/)
      .map((entry) => entry.trim().split(/\s+/))
      .filter((parts) => parts.length === 3)
      .map(([code, lat, lon]) => [code, [Number(lat), Number(lon)] as const])
  );

/** Robinson table: [lat deg, x factor, y factor]. */
const ROBINSON: readonly (readonly [number, number, number])[] = [
  [0, 1, 0], [5, 0.9986, 0.062], [10, 0.9954, 0.124], [15, 0.99, 0.186],
  [20, 0.9822, 0.248], [25, 0.973, 0.31], [30, 0.96, 0.372], [35, 0.9427, 0.434],
  [40, 0.9216, 0.4958], [45, 0.8962, 0.5571], [50, 0.8679, 0.6176], [55, 0.835, 0.6769],
  [60, 0.7986, 0.7346], [65, 0.7597, 0.7903], [70, 0.7186, 0.8435], [75, 0.6732, 0.8936],
  [80, 0.6213, 0.9394], [85, 0.5722, 0.9761], [90, 0.5322, 1],
];

function robinson(lat: number): [number, number] {
  const abs = Math.min(90, Math.abs(lat));
  const i = Math.min(Math.floor(abs / 5), 17);
  const f = (abs - ROBINSON[i][0]) / 5;
  const a = ROBINSON[i][1] + (ROBINSON[i + 1][1] - ROBINSON[i][1]) * f;
  const b = ROBINSON[i][2] + (ROBINSON[i + 1][2] - ROBINSON[i][2]) * f;
  return [a, Math.sign(lat) * b];
}

/**
 * Affine coefficients fitted (robust least squares, Robinson projection) against the
 * hand-placed locations in data/map-locations.json: median error ~15 px, so
 * this is a starting position the admin then drags into place.
 */
const FIT = { ax: 2.7244, bx: 358.93, ay: -236.272, by: 242.66 };

const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));

export function projectLatLon(lat: number, lon: number): { x: number; y: number } {
  const [a, b] = robinson(lat);
  return {
    x: clamp(Math.round((FIT.ax * lon * a + FIT.bx) * 100) / 100, MAP_VIEWBOX.width),
    y: clamp(Math.round((FIT.ay * b + FIT.by) * 100) / 100, MAP_VIEWBOX.height),
  };
}

export function defaultMapPosition(code: string): { x: number; y: number } | null {
  const c = COUNTRY_CENTROIDS[code];
  return c ? projectLatLon(c[0], c[1]) : null;
}
