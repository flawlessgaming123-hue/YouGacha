import { Image, Animated, StyleSheet } from 'react-native';

interface Props {
  width?: number;
  height?: number;
  shakeAnim?: Animated.Value;
  accentColor?: string;
}

function buildPackSVG(accent: string): string {
  const W = 220;
  const H = 360;
  const TEETH = 22;
  const TOOTH_H = 11;
  const toothW = W / TEETH;

  // Serrated top path (teeth point upward)
  let topTeeth = `M0,${TOOTH_H} `;
  for (let i = 0; i < TEETH; i++) {
    topTeeth += `L${i * toothW + toothW / 2},0 L${(i + 1) * toothW},${TOOTH_H} `;
  }

  // Full pack clip path (serrated top + straight sides + serrated bottom)
  let clipPath = `M0,${TOOTH_H} `;
  for (let i = 0; i < TEETH; i++) {
    clipPath += `L${i * toothW + toothW / 2},0 L${(i + 1) * toothW},${TOOTH_H} `;
  }
  clipPath += `L${W},${TOOTH_H} L${W},${H - TOOTH_H} `;
  for (let i = TEETH; i > 0; i--) {
    clipPath += `L${i * toothW - toothW / 2},${H} L${(i - 1) * toothW},${H - TOOTH_H} `;
  }
  clipPath += `L0,${H - TOOTH_H} Z`;

  // YouTube button centred: rect at x=60 y=88 w=100 h=66 → centre = (110, 121)
  const BX = 60, BY = 88, BW = 100, BH = 66;
  const PX = BX + BW / 2 + 2;  // +2 optical rightward shift (matches real YT logo)
  const PY = BY + BH / 2;       // exactly vertical centre = 121
  const PS = 20;                 // triangle half-height
  const playPath = `M${PX - PS * 0.6},${PY - PS} L${PX + PS * 0.9},${PY} L${PX - PS * 0.6},${PY + PS} Z`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <!-- Base paper gradient - light source from upper-left -->
    <linearGradient id="paperGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%"   stop-color="#f9f8f3"/>
      <stop offset="35%"  stop-color="#f0ede4"/>
      <stop offset="70%"  stop-color="#e5e1d5"/>
      <stop offset="100%" stop-color="#d8d4c8"/>
    </linearGradient>

    <!-- Left-edge highlight -->
    <linearGradient id="leftShine" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%"   stop-color="white" stop-opacity="0.75"/>
      <stop offset="8%"   stop-color="white" stop-opacity="0.25"/>
      <stop offset="100%" stop-color="white" stop-opacity="0"/>
    </linearGradient>

    <!-- Right-edge shadow -->
    <linearGradient id="rightShadow" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%"   stop-color="black" stop-opacity="0"/>
      <stop offset="82%"  stop-color="black" stop-opacity="0"/>
      <stop offset="100%" stop-color="black" stop-opacity="0.18"/>
    </linearGradient>

    <!-- Diagonal holographic shimmer -->
    <linearGradient id="holo" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%"   stop-color="${accent}" stop-opacity="0"/>
      <stop offset="30%"  stop-color="${accent}" stop-opacity="0.06"/>
      <stop offset="50%"  stop-color="white"     stop-opacity="0.14"/>
      <stop offset="70%"  stop-color="${accent}" stop-opacity="0.06"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </linearGradient>

    <!-- Foil strip gradient - metallic -->
    <linearGradient id="foilGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%"   stop-color="${accent}aa"/>
      <stop offset="15%"  stop-color="${accent}"/>
      <stop offset="35%"  stop-color="#fff8" />
      <stop offset="50%"  stop-color="${accent}"/>
      <stop offset="70%"  stop-color="#fff5" />
      <stop offset="85%"  stop-color="${accent}"/>
      <stop offset="100%" stop-color="${accent}aa"/>
    </linearGradient>

    <!-- YouTube red button gradient -->
    <linearGradient id="ytRed" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%"   stop-color="#ff2d2d"/>
      <stop offset="100%" stop-color="#cc0000"/>
    </linearGradient>

    <!-- Drop shadow filter -->
    <filter id="packShadow" x="-8%" y="-4%" width="120%" height="116%">
      <feDropShadow dx="3" dy="6" stdDeviation="6" flood-color="rgba(0,0,0,0.45)"/>
    </filter>

    <!-- Subtle emboss for foil -->
    <filter id="emboss">
      <feGaussianBlur stdDeviation="1" result="blur"/>
      <feComposite in="SourceGraphic" in2="blur" operator="over"/>
    </filter>

    <clipPath id="packClip">
      <path d="${clipPath}"/>
    </clipPath>
  </defs>

  <!-- Drop shadow layer -->
  <path d="${clipPath}" fill="#0003" transform="translate(4,8)" filter="url(#packShadow)"/>

  <!-- === PACK BODY (clipped) === -->
  <g clip-path="url(#packClip)">

    <!-- Base paper -->
    <rect x="0" y="0" width="${W}" height="${H}" fill="url(#paperGrad)"/>

    <!-- Subtle vertical grain lines -->
    <line x1="73"  y1="0" x2="73"  y2="${H}" stroke="#0000000a" stroke-width="1"/>
    <line x1="147" y1="0" x2="147" y2="${H}" stroke="#0000000a" stroke-width="1"/>

    <!-- TOP foil band -->
    <rect x="0" y="${TOOTH_H}" width="${W}" height="22" fill="url(#foilGrad)" filter="url(#emboss)"/>
    <!-- foil inner highlight -->
    <rect x="0" y="${TOOTH_H + 1}" width="${W}" height="4"  fill="white" opacity="0.35"/>
    <rect x="0" y="${TOOTH_H + 18}" width="${W}" height="2" fill="black" opacity="0.08"/>

    <!-- BOTTOM foil band -->
    <rect x="0" y="${H - TOOTH_H - 22}" width="${W}" height="22" fill="url(#foilGrad)" filter="url(#emboss)"/>
    <rect x="0" y="${H - TOOTH_H - 22 + 1}" width="${W}" height="4"  fill="white" opacity="0.35"/>
    <rect x="0" y="${H - TOOTH_H - 4}" width="${W}" height="2"  fill="black" opacity="0.08"/>

    <!-- Thin accent line below top foil -->
    <rect x="0" y="${TOOTH_H + 22}" width="${W}" height="2" fill="${accent}" opacity="0.4"/>
    <!-- Thin accent line above bottom foil -->
    <rect x="0" y="${H - TOOTH_H - 24}" width="${W}" height="2" fill="${accent}" opacity="0.4"/>

    <!-- === CONTENT AREA === -->

    <!-- YouTube logo bg pill (shadow) -->
    <rect x="${BX+2}" y="${BY+3}" width="${BW}" height="${BH}" rx="14" ry="14" fill="rgba(0,0,0,0.18)"/>
    <!-- YouTube logo bg pill -->
    <rect x="${BX}" y="${BY}" width="${BW}" height="${BH}" rx="14" ry="14" fill="url(#ytRed)"/>
    <!-- YT logo inner top highlight (gives 3D pill effect) -->
    <rect x="${BX}" y="${BY}" width="${BW}" height="${BH/2}" rx="14" ry="14" fill="white" opacity="0.13"/>
    <!-- Play triangle -->
    <path d="${playPath}" fill="white" opacity="0.97"/>

    <!-- YouGacha wordmark -->
    <text x="${W / 2}" y="186"
      font-family="'Arial Black', 'Arial Bold', Arial, sans-serif"
      font-weight="900" font-size="24" fill="#1a1a1a"
      text-anchor="middle" letter-spacing="0.5">YouGacha</text>

    <!-- Tagline -->
    <text x="${W / 2}" y="203"
      font-family="Arial, sans-serif"
      font-size="9.5" fill="#666"
      text-anchor="middle" letter-spacing="1.2">YOUTUBE TRADING CARDS</text>

    <!-- Divider -->
    <line x1="30" y1="214" x2="${W - 30}" y2="214" stroke="${accent}" stroke-width="1.5" opacity="0.6"/>
    <line x1="30" y1="214" x2="${W - 30}" y2="214" stroke="white" stroke-width="0.5" opacity="0.4"/>

    <!-- Pack details -->
    <text x="${W / 2}" y="232"
      font-family="Arial, sans-serif"
      font-size="8.5" fill="#888"
      text-anchor="middle" letter-spacing="0.5">10 Cards · N / R / SR / UR / LM</text>

    <!-- Edition badge -->
    <rect x="${W/2 - 38}" y="242" width="76" height="16" rx="8" fill="${accent}" opacity="0.15"/>
    <text x="${W / 2}" y="253.5"
      font-family="'Arial Black', Arial, sans-serif"
      font-size="7.5" fill="${accent}"
      text-anchor="middle" font-weight="900" letter-spacing="1.5">STANDARD EDITION</text>

    <!-- Fine print -->
    <text x="${W / 2}" y="${H - TOOTH_H - 30}"
      font-family="Arial, sans-serif"
      font-size="6.5" fill="#bbb"
      text-anchor="middle">© YouGacha · Not affiliated with YouTube™</text>

    <!-- === LIGHTING OVERLAYS === -->
    <!-- Left highlight -->
    <rect x="0" y="0" width="${W}" height="${H}" fill="url(#leftShine)"/>
    <!-- Right shadow -->
    <rect x="0" y="0" width="${W}" height="${H}" fill="url(#rightShadow)"/>
    <!-- Holographic diagonal sheen -->
    <rect x="0" y="0" width="${W}" height="${H}" fill="url(#holo)"/>

    <!-- Top-left corner bright glint -->
    <ellipse cx="18" cy="${TOOTH_H + 28}" rx="12" ry="8"
      fill="white" opacity="0.28" transform="rotate(-20 18 ${TOOTH_H + 28})"/>

  </g>

  <!-- Serrated edge outline for crispness -->
  <path d="${clipPath}" fill="none" stroke="#c8c2b0" stroke-width="0.75"/>
</svg>`;
}

export default function BoosterPackSVG({ width = 220, height = 360, shakeAnim, accentColor = '#f5c542' }: Props) {
  const svg     = buildPackSVG(accentColor);
  const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

  const img = (
    <Image
      source={{ uri: dataUri }}
      style={[{ width, height }]}
      resizeMode="contain"
    />
  );

  if (!shakeAnim) return img;

  const translateX = shakeAnim.interpolate({ inputRange: [-1, 1], outputRange: [-14, 14] });
  const rotate     = shakeAnim.interpolate({ inputRange: [-1, 1], outputRange: ['-2deg', '2deg'] });

  return (
    <Animated.View style={{ transform: [{ translateX }, { rotate }] }}>
      {img}
    </Animated.View>
  );
}

const styles = StyleSheet.create({});
