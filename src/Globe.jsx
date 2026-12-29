import React, { useEffect, useRef, useState } from 'react'
import createGlobe from 'cobe'

const cities = {
  London: [51.51, -0.13],
  Paris: [48.86, 2.35],
  Madrid: [40.42, -3.7],
  NewYork: [40.71, -74],
  SaoPaulo: [-23.55, -46.63],
  Singapore: [1.35, 103.82],
  Tokyo: [35.68, 139.65],
  Delhi: [28.61, 77.23],
  Dubai: [25.2, 55.27],
  Nairobi: [-1.29, 36.82],
  Lagos: [6.52, 3.38],
  Stockholm: [59.33, 18.07],
  CapeTown: [-33.92, 18.42],
  Sydney: [-33.87, 151.21],
  LosAngeles: [34.05, -118.24],
  MexicoCity: [19.43, -99.13],
  Seoul: [37.57, 126.98],
}
const routes = [
  ['London', 'NewYork'],
  ['London', 'Delhi'],
  ['Madrid', 'SaoPaulo'],
  ['Stockholm', 'Tokyo'],
  ['Paris', 'Dubai'],
  ['London', 'Lagos'],
  ['Dubai', 'Nairobi'],
  ['Singapore', 'Dubai'],
  ['Nairobi', 'CapeTown'],
  ['Lagos', 'SaoPaulo'],
  ['Delhi', 'Singapore'],
  ['Tokyo', 'Sydney'],
  ['NewYork', 'MexicoCity'],
  ['LosAngeles', 'Seoul'],
  ['NewYork', 'LosAngeles'],
]

export default function Globe() {
  const canvas = useRef(null)
  const globe = useRef(null)
  const angle = useRef(-2.05)
  const pointerX = useRef(0)
  const [interactive, setInteractive] = useState(false)
  useEffect(() => {
    const element = canvas.current
    if (!element.getContext('webgl2', { antialias: true, alpha: true })) return
    const instance = createGlobe(element, {
      width: 720,
      height: 720,
      devicePixelRatio: 1.5,
      phi: angle.current,
      theta: 0.55,
      dark: 1,
      diffuse: 1.3,
      mapSamples: 38000,
      mapBrightness: 3.2,
      baseColor: [0.22, 0.39, 0.72],
      glowColor: [0.14, 0.38, 0.8],
      markerColor: [1, 0.74, 0.29],
      markers: Object.values(cities).map((location) => ({ location, size: 0.035 })),
      arcs: routes.map(([from, to]) => ({ from: cities[from], to: cities[to] })),
      arcColor: [0.49, 0.72, 0.98],
      arcHeight: 0.27,
      arcWidth: 0.32,
      markerElevation: 0.025,
    })
    globe.current = instance
    setInteractive(true)
    return () => {
      instance.destroy()
      globe.current = null
    }
  }, [])
  function rotate(delta) {
    angle.current += delta
    globe.current?.update({ phi: angle.current })
  }
  return (
    <div className="globe">
      <canvas
        ref={canvas}
        role="img"
        tabIndex={interactive ? 0 : undefined}
        data-ready={interactive || undefined}
        aria-label={
          interactive
            ? 'World globe. Drag horizontally or use left and right arrow keys to rotate.'
            : 'Global advertising markets'
        }
        onPointerDown={(event) => {
          if (!interactive || !event.isPrimary) return
          pointerX.current = event.clientX
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
          rotate((pointerX.current - event.clientX) * 0.009)
          pointerX.current = event.clientX
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') rotate(0.22)
          if (event.key === 'ArrowRight') rotate(-0.22)
        }}
      />
    </div>
  )
}
