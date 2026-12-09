import { useEffect, useState } from 'react';

function createConvexBevelMap(width: number, height: number, bevelPx: number): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(width, height);
  const data = img.data;
  const r = Math.min(width, height) / 2;
  const halfW = width / 2;
  const halfH = height / 2;
  const boxHalfW = Math.max(0, halfW - r);
  const boxHalfH = Math.max(0, halfH - r);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = x + 0.5 - halfW;
      const py = y + 0.5 - halfH;

      const qx = Math.abs(px) - boxHalfW;
      const qy = Math.abs(py) - boxHalfH;
      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const outsideLen = Math.hypot(ox, oy);
      const insideMax = Math.min(Math.max(qx, qy), 0);
      const sdf = outsideLen + insideMax - r;

      const distFromEdge = -sdf;
      let dx = 0;
      let dy = 0;

      if (distFromEdge >= 0 && distFromEdge < bevelPx) {

        let nx = 0;
        let ny = 0;
        if (outsideLen > 0.0001) {
          nx = (ox / outsideLen) * Math.sign(px || 1);
          ny = (oy / outsideLen) * Math.sign(py || 1);
        } else if (qx > qy) {
          nx = Math.sign(px || 1);
        } else {
          ny = Math.sign(py || 1);
        }

        const t = 1 - distFromEdge / bevelPx;
        const bend = Math.pow(t, 2.15);
        dx = nx * bend;
        dy = ny * bend;
      }

      const idx = (y * width + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(128 + dx * 126)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + dy * 126)));
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

export function LiquidGlassDefs() {
  const [maps, setMaps] = useState<{ capsule: string; orb: string }>({ capsule: '', orb: '' });

  useEffect(() => {
    const capsule = createConvexBevelMap(220, 110, 26);
    const orb = createConvexBevelMap(120, 120, 24);
    setMaps({ capsule, orb });
  }, []);

  if (!maps.capsule || !maps.orb) {
    return null;
  }

  return (
    <svg
      width="0"
      height="0"
      className="pointer-events-none fixed opacity-0"
      aria-hidden="true"
    >
      <defs>

        <filter
          id="kyant-capsule-lens-rest"
          x="0%"
          y="0%"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={maps.capsule}
            preserveAspectRatio="none"
            result="bevelMap"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="bevelMap"
            scale="8"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>

        <filter
          id="kyant-capsule-lens"
          x="0%"
          y="0%"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={maps.capsule}
            preserveAspectRatio="none"
            result="bevelMap"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="bevelMap"
            scale="16"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>

        <filter
          id="kyant-orb-lens"
          x="0%"
          y="0%"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={maps.orb}
            preserveAspectRatio="none"
            result="orbMap"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="orbMap"
            scale="10"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  );
}
