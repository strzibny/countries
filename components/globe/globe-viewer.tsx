"use client"

import { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import { Plus, Minus, RotateCcw, Pause, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { buildCountryMeshes, countryAt, type CountryMeshes, type GeoJSON } from './globe-geometry'
import { GLOBE, colorForCountry, hoverColor } from './globe-theme'

function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas')
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'))
  } catch {
    return false
  }
}

interface CountryColorMap {
  [countryCode: string]: string
}

interface GlobeViewerProps {
  selectedCountries: string[]
  countryColors?: CountryColorMap
  onCountryClick: (countryCode: string, countryName: string) => void
  className?: string
  readOnly?: boolean
}

// Module-level GeoJSON cache — survives across mounts/navigations
let geoJsonCache: GeoJSON | null = null
let geoJsonPromise: Promise<GeoJSON> | null = null

function fetchGeoJson(): Promise<GeoJSON> {
  if (geoJsonCache) return Promise.resolve(geoJsonCache)
  if (!geoJsonPromise) {
    geoJsonPromise = fetch(GLOBE.dataUrl)
      .then(res => res.json())
      .then(data => { geoJsonCache = data; return data })
  }
  return geoJsonPromise
}

const DEFAULT_DISTANCE = 300
const MIN_DISTANCE = 150
const MAX_DISTANCE = 500

/**
 * Performance notes (see globe-geometry.ts):
 * - All countries are ONE merged mesh with per-vertex colors, all borders ONE line mesh,
 *   so a frame is ~5 draw calls. Selecting a country rewrites its slice of the color
 *   buffer instead of rebuilding geometry.
 * - Hover/click picking raycasts a single sphere, then does a bbox + point-in-polygon
 *   lookup on the lat/lng, instead of raycasting thousands of polygon meshes.
 * - The scene only re-renders when something changed (rotation, camera move, hover,
 *   selection, resize).
 */
export function GlobeViewer({ selectedCountries, countryColors = {}, onCountryClick, className = '', readOnly = false }: GlobeViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [countries, setCountries] = useState<GeoJSON | null>(null)
  const [isRotating, setIsRotating] = useState(true)
  const [webGLSupported, setWebGLSupported] = useState(true)
  const [isReady, setIsReady] = useState(false)

  // three.js objects live in refs; they're created in the init effect
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cameraRef = useRef<any>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const controlsRef = useRef<any>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sceneGroupRef = useRef<any>(null)
  const meshesRef = useRef<CountryMeshes | null>(null)
  const requestRenderRef = useRef<() => void>(() => {})
  const hoverCodeRef = useRef<string | null>(null)

  const onCountryClickRef = useRef(onCountryClick)
  const countryColorsRef = useRef(countryColors)
  const isRotatingRef = useRef(isRotating)
  const readOnlyRef = useRef(readOnly)

  const selectedKey = selectedCountries.join(',')
  const selectedSet = useMemo(() => new Set(selectedKey ? selectedKey.split(',') : []), [selectedKey])
  const selectedSetRef = useRef(selectedSet)

  // Keep refs in sync
  useEffect(() => { onCountryClickRef.current = onCountryClick }, [onCountryClick])
  useEffect(() => { countryColorsRef.current = countryColors }, [countryColors])
  useEffect(() => { isRotatingRef.current = isRotating }, [isRotating])
  useEffect(() => { readOnlyRef.current = readOnly }, [readOnly])
  useEffect(() => { selectedSetRef.current = selectedSet }, [selectedSet])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time capability check
    setWebGLSupported(isWebGLAvailable())
    const saved = sessionStorage.getItem('globe-rotating')
    if (saved !== null) {
      setIsRotating(saved === 'true')
    }
  }, [])

  // Load country data (module-level cache avoids re-fetching across navigations)
  useEffect(() => {
    fetchGeoJson()
      .then(data => setCountries(data))
      .catch(err => console.error('Error loading country data:', err))
  }, [])

  // Scene setup: renderer, camera, ocean, atmosphere, stars, controls, events
  useEffect(() => {
    if (!containerRef.current) return
    let cancelled = false
    let cleanup: (() => void) | null = null

    async function init() {
      const [THREE, { OrbitControls }] = await Promise.all([
        import('three'),
        import('three/addons/controls/OrbitControls.js'),
      ])
      if (cancelled || !containerRef.current) return

      const container = containerRef.current
      const width = container.clientWidth || 800
      const height = container.clientHeight || 600

      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
      renderer.setSize(width, height)
      renderer.outputColorSpace = THREE.SRGBColorSpace
      container.appendChild(renderer.domElement)

      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(75, width / height, 0.1, 3000)
      camera.position.z = DEFAULT_DISTANCE
      cameraRef.current = camera

      // Light follows the camera, so the side facing the viewer is always lit
      scene.add(new THREE.AmbientLight(0xffffff, GLOBE.ambientLight))
      const sun = new THREE.DirectionalLight(0xffffff, GLOBE.sunLight)
      sun.position.set(-0.6, 0.5, 1)
      camera.add(sun)
      scene.add(camera)

      // Everything geographic goes in this group
      const group = new THREE.Group()
      scene.add(group)
      sceneGroupRef.current = group

      // Ocean
      const ocean = new THREE.Mesh(
        new THREE.SphereGeometry(GLOBE.radius, 96, 64),
        new THREE.MeshPhongMaterial({
          color: GLOBE.ocean,
          specular: GLOBE.oceanSpecular,
          shininess: 10,
        }),
      )
      group.add(ocean)

      // Atmosphere: fresnel glow on a slightly bigger back-facing sphere
      const atmosphere = new THREE.Mesh(
        new THREE.SphereGeometry(GLOBE.radius * 1.12, 64, 48),
        new THREE.ShaderMaterial({
          uniforms: { glowColor: { value: new THREE.Color(GLOBE.atmosphere) } },
          vertexShader: `
            varying vec3 vNormal;
            void main() {
              vNormal = normalize(normalMatrix * normal);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
          fragmentShader: `
            uniform vec3 glowColor;
            varying vec3 vNormal;
            void main() {
              float intensity = pow(0.72 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.0);
              gl_FragColor = vec4(glowColor, 1.0) * intensity;
            }`,
          side: THREE.BackSide,
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
        }),
      )
      scene.add(atmosphere) // not in `group`: the glow is view-dependent, not geographic

      // Stars: one Points draw call, fixed in the background
      const starCount = 1800
      const starPositions = new Float32Array(starCount * 3)
      const starColors = new Float32Array(starCount * 3)
      for (let i = 0; i < starCount; i++) {
        const u = Math.random() * 2 - 1
        const t = Math.random() * Math.PI * 2
        const r = 1200 + Math.random() * 600
        const s = Math.sqrt(1 - u * u)
        starPositions.set([r * s * Math.cos(t), r * u, r * s * Math.sin(t)], i * 3)
        const b = 0.35 + Math.random() * 0.65
        starColors.set([b, b, b * (0.9 + Math.random() * 0.1)], i * 3)
      }
      const starGeometry = new THREE.BufferGeometry()
      starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3))
      starGeometry.setAttribute('color', new THREE.BufferAttribute(starColors, 3))
      const stars = new THREE.Points(
        starGeometry,
        new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false }),
      )
      scene.add(stars)

      // Controls
      const controls = new OrbitControls(camera, renderer.domElement)
      controls.autoRotate = isRotatingRef.current
      controls.autoRotateSpeed = 0.5
      controls.minDistance = MIN_DISTANCE
      controls.maxDistance = MAX_DISTANCE
      controls.enableDamping = true
      controls.enablePan = false
      controlsRef.current = controls

      // ---- render on demand. The rAF loop itself only runs while something moves
      // (auto-rotate, drag, damping) or a render is pending: an always-on rAF loop
      // keeps Chrome's compositor and GPU process busy even when nothing is drawn.
      let needsRender = true
      let frameId = 0
      function tick() {
        frameId = 0
        const moved = controls.update() // true while rotating/damping; emits 'change'
        if (needsRender) {
          needsRender = false
          renderer.render(scene, camera)
        }
        if (moved || controls.autoRotate || needsRender) schedule()
      }
      function schedule() {
        if (!frameId) frameId = requestAnimationFrame(tick)
      }
      const requestRender = () => { needsRender = true; schedule() }
      requestRenderRef.current = requestRender
      controls.addEventListener('change', requestRender)
      controls.addEventListener('start', schedule)

      // ---- tooltip
      const tooltip = document.createElement('div')
      tooltip.style.position = 'absolute'
      tooltip.style.pointerEvents = 'none'
      tooltip.style.display = 'none'
      tooltip.style.zIndex = '50'
      container.appendChild(tooltip)

      // ---- picking: ray -> ocean sphere -> lat/lng -> country
      const raycaster = new THREE.Raycaster()
      const pointer = new THREE.Vector2()
      const canvas = renderer.domElement
      let pendingMove: PointerEvent | null = null

      function setHover(code: string | null) {
        const meshes = meshesRef.current
        if (!meshes || code === hoverCodeRef.current) return
        const prev = hoverCodeRef.current
        hoverCodeRef.current = code
        if (prev) meshes.setColor(prev, colorForCountry(prev, selectedSetRef.current, countryColorsRef.current))
        if (code) meshes.setColor(code, hoverColor(colorForCountry(code, selectedSetRef.current, countryColorsRef.current)))
        meshes.commitColors()
        requestRender()
      }

      function pick(clientX: number, clientY: number) {
        const meshes = meshesRef.current
        if (!meshes) return null
        const rect = canvas.getBoundingClientRect()
        pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
        pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1
        raycaster.setFromCamera(pointer, camera)
        const hit = raycaster.intersectObject(ocean, false)[0]
        if (!hit) return null
        const local = group.worldToLocal(hit.point.clone())
        return countryAt(meshes, local.x, local.y, local.z)
      }

      function processMove() {
        const event = pendingMove
        pendingMove = null
        if (!event || readOnlyRef.current) return
        const country = pick(event.clientX, event.clientY)
        setHover(country?.code ?? null)
        if (country) {
          const isSelected = selectedSetRef.current.has(country.code)
          tooltip.innerHTML = `
            <div class="bg-gray-900/95 text-white px-3 py-2 rounded-lg shadow-lg">
              <div class="font-medium">${country.name}</div>
              <div class="text-xs text-gray-400">${country.code}</div>
              ${isSelected ? '<div class="text-xs text-blue-300 mt-1">Selected</div>' : ''}
            </div>`
          const rect = canvas.getBoundingClientRect()
          tooltip.style.display = 'block'
          tooltip.style.left = (event.clientX - rect.left + 15) + 'px'
          tooltip.style.top = (event.clientY - rect.top + 15) + 'px'
          canvas.style.cursor = 'pointer'
        } else {
          tooltip.style.display = 'none'
          canvas.style.cursor = 'grab'
        }
      }

      // Coalesce pointer moves: at most one pick per animation frame
      const onPointerMove = (event: PointerEvent) => {
        if (readOnlyRef.current) return
        if (!pendingMove) requestAnimationFrame(processMove)
        pendingMove = event
      }
      const onPointerLeave = () => {
        pendingMove = null
        setHover(null)
        tooltip.style.display = 'none'
      }
      let pointerDownPos = { x: 0, y: 0 }
      const onPointerDown = (event: PointerEvent) => { pointerDownPos = { x: event.clientX, y: event.clientY } }
      const onClick = (event: MouseEvent) => {
        if (readOnlyRef.current) return
        const dx = event.clientX - pointerDownPos.x
        const dy = event.clientY - pointerDownPos.y
        if (dx * dx + dy * dy > 9) return // >3px moved = drag, not click
        const country = pick(event.clientX, event.clientY)
        if (country && country.code && country.code !== '-99') {
          onCountryClickRef.current(country.code, country.name)
        }
      }
      canvas.addEventListener('pointermove', onPointerMove)
      canvas.addEventListener('pointerleave', onPointerLeave)
      canvas.addEventListener('pointerdown', onPointerDown)
      canvas.addEventListener('click', onClick)

      schedule()

      const resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width: w, height: h } = entry.contentRect
          if (w > 0 && h > 0) {
            renderer.setSize(w, h)
            camera.aspect = w / h
            camera.updateProjectionMatrix()
            requestRender()
          }
        }
      })
      resizeObserver.observe(container)

      setIsReady(true)

      cleanup = () => {
        cancelAnimationFrame(frameId)
        resizeObserver.disconnect()
        canvas.removeEventListener('pointermove', onPointerMove)
        canvas.removeEventListener('pointerleave', onPointerLeave)
        canvas.removeEventListener('pointerdown', onPointerDown)
        canvas.removeEventListener('click', onClick)
        controls.dispose()
        meshesRef.current?.dispose()
        meshesRef.current = null
        scene.traverse((obj) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const o = obj as any
          o.geometry?.dispose?.()
          if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: { dispose: () => void }) => m.dispose())
        })
        renderer.dispose()
        canvas.remove()
        tooltip.remove()
      }
    }

    init()

    return () => {
      cancelled = true
      cleanup?.()
    }
  }, [])

  // Build the merged country meshes once both the scene and the data are ready
  useEffect(() => {
    const group = sceneGroupRef.current
    if (!isReady || !countries || !group || meshesRef.current) return
    let cancelled = false
    buildCountryMeshes(countries).then((meshes) => {
      if (cancelled || !sceneGroupRef.current) { meshes.dispose(); return }
      meshesRef.current = meshes
      group.add(meshes.land, meshes.borders)
      for (const code of meshes.codes()) {
        meshes.setColor(code, colorForCountry(code, selectedSetRef.current, countryColorsRef.current))
        meshes.setRaised(code, selectedSetRef.current.has(code))
      }
      meshes.commitColors()
      meshes.commitPositions()
      requestRenderRef.current()
    })
    return () => { cancelled = true }
  }, [isReady, countries])

  // Selection / colors changed: rewrite only the color + altitude buffers
  useEffect(() => {
    const meshes = meshesRef.current
    if (!meshes) return
    const hover = hoverCodeRef.current
    for (const code of meshes.codes()) {
      const color = colorForCountry(code, selectedSet, countryColors)
      meshes.setColor(code, code === hover ? hoverColor(color) : color)
      meshes.setRaised(code, selectedSet.has(code))
    }
    meshes.commitColors()
    meshes.commitPositions()
    requestRenderRef.current()
  }, [selectedSet, countryColors])

  // Update rotation when isRotating changes
  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.autoRotate = isRotating
      requestRenderRef.current() // restart the loop when rotation resumes
    }
  }, [isRotating])

  const handleToggleRotation = useCallback(() => {
    setIsRotating(prev => {
      const newValue = !prev
      sessionStorage.setItem('globe-rotating', String(newValue))
      if (controlsRef.current) {
        controlsRef.current.autoRotate = newValue
      }
      return newValue
    })
  }, [])

  // Toggle rotation with spacebar
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)) {
        e.preventDefault()
        handleToggleRotation()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleToggleRotation])

  const zoomTo = useCallback((distance: (current: number) => number) => {
    const camera = cameraRef.current
    if (!camera) return
    const current = camera.position.length()
    const next = Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, distance(current)))
    camera.position.multiplyScalar(next / current)
    requestRenderRef.current()
  }, [])

  const handleZoomIn = useCallback(() => zoomTo((d) => d * 0.8), [zoomTo])
  const handleZoomOut = useCallback(() => zoomTo((d) => d * 1.25), [zoomTo])
  const handleResetView = useCallback(() => zoomTo(() => DEFAULT_DISTANCE), [zoomTo])

  if (!webGLSupported) {
    return (
      <div className={`w-full h-full flex items-center justify-center bg-gray-900 rounded-lg ${className}`}>
        <div className="text-center text-white px-6">
          <p className="text-lg font-medium">WebGL is not available</p>
          <p className="text-sm text-gray-400 mt-2">
            Your browser or device does not support WebGL, which is required to display the 3D globe.
            Try enabling hardware acceleration in your browser settings or using a different browser.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div ref={containerRef} className={`w-full h-full relative ${className}`}>
      {!isReady && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-900 rounded-lg z-10">
          <div className="text-white">Loading globe...</div>
        </div>
      )}

      {/* Globe Controls */}
      <div className="absolute bottom-6 left-6 flex flex-col gap-2">
        <Button
          variant="outline"
          size="icon"
          className="h-10 w-10 bg-white/90 hover:bg-white border-gray-200 shadow-lg"
          onClick={handleToggleRotation}
          title={isRotating ? "Pause rotation (Space)" : "Resume rotation (Space)"}
        >
          {isRotating ? (
            <Pause className="h-4 w-4 text-gray-700" />
          ) : (
            <Play className="h-4 w-4 text-gray-700" />
          )}
        </Button>
        <div className="h-px bg-gray-300 mx-2" />
        <Button
          variant="outline"
          size="icon"
          className="h-10 w-10 bg-white/90 hover:bg-white border-gray-200 shadow-lg"
          onClick={handleZoomIn}
          title="Zoom in"
        >
          <Plus className="h-5 w-5 text-gray-700" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="h-10 w-10 bg-white/90 hover:bg-white border-gray-200 shadow-lg"
          onClick={handleZoomOut}
          title="Zoom out"
        >
          <Minus className="h-5 w-5 text-gray-700" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="h-10 w-10 bg-white/90 hover:bg-white border-gray-200 shadow-lg"
          onClick={handleResetView}
          title="Reset view"
        >
          <RotateCcw className="h-4 w-4 text-gray-700" />
        </Button>
      </div>
    </div>
  )
}
