import type { FeatureCollection } from "geojson"
import { AttributionControl, MapLibreMap, NavigationControl, setWorkerUrl, type ExpressionFilterSpecification, type FilterSpecification, type GeoJSONSource, type MapLayerMouseEvent, type StyleSpecification } from "maplibre-gl"
import "maplibre-gl/dist/maplibre-gl.css"
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"
import { createEffect, onCleanup, onMount, Show, type JSX } from "solid-js"

import type { Basemap } from "../core/basemaps"
import type { ListedSubject } from "../core/listed"

export interface MapPoint {
  readonly latitude: number
  readonly longitude: number
}

/** Where the map should go, with a stamp so asking for the same place twice still moves it. */
export interface Focus {
  readonly point: MapPoint
  readonly zoom: number
  readonly stamp: number
}

/**
 * MapLibre 6 draws in a worker it loads from a file of its own, which a
 * bundler cannot follow; the worker is bundled here and its address handed over.
 */
setWorkerUrl(workerUrl)

const styleOf = (basemap: Basemap, attribution: string): StyleSpecification => ({
  version: 8,
  sources: { base: { type: "raster", tiles: [basemap.tiles], tileSize: 256, maxzoom: basemap.maxZoom, attribution: `${basemap.attribution} | ${attribution}` } },
  layers: [{ id: "base", type: "raster", source: "base" }],
})

const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

const featuresOf = (subjects: readonly ListedSubject[]): FeatureCollection => ({
  type: "FeatureCollection",
  features: subjects.flatMap((subject) => {
    const point = subject.position ?? subject.approximate
    return point === undefined
      ? []
      : [{ type: "Feature", properties: { id: subject.id, standing: subject.position === undefined ? "approximate" : "placed" }, geometry: { type: "Point", coordinates: [point.longitude, point.latitude] } }]
  }),
})

/** The sharpness an icon is drawn at, so it stays crisp on a phone. */
const ICON_RATIO = 3

const ICON_SIZE = 22

/** From this zoom on there is room for a pin to show its mark; further out it is a ring, too small to hold one. */
const MARKED_FROM_ZOOM = 9

/** A pin for a thing not known exactly where it is: a disc with a question mark. */
const questionPin = (fill: string, mark: string, outline: string): ImageData | undefined => {
  const canvas = document.createElement("canvas")
  canvas.width = ICON_SIZE * ICON_RATIO
  canvas.height = ICON_SIZE * ICON_RATIO
  const context = canvas.getContext("2d")
  if (context === null) return undefined
  const middle = canvas.width / 2
  context.beginPath()
  context.arc(middle, middle, middle - 1.5 * ICON_RATIO, 0, 2 * Math.PI)
  context.fillStyle = fill
  context.fill()
  context.lineWidth = 2 * ICON_RATIO
  context.strokeStyle = outline
  context.stroke()
  context.fillStyle = mark
  context.font = `bold ${14 * ICON_RATIO}px system-ui, sans-serif`
  context.textAlign = "center"
  context.textBaseline = "middle"
  context.fillText("?", middle, middle + ICON_RATIO / 2)
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

const addPin = (map: MapLibreMap, name: string, fill: string, mark: string): void => {
  const image = questionPin(token(fill), token(mark), token("--pin-outline"))
  if (image !== undefined) map.addImage(name, image, { pixelRatio: ICON_RATIO })
}

const IS_PLACED: FilterSpecification = ["==", ["get", "standing"], "placed"]
const IS_APPROXIMATE: FilterSpecification = ["==", ["get", "standing"], "approximate"]

const chosen = (standing: typeof IS_PLACED, id: string): FilterSpecification => ["all", standing as ExpressionFilterSpecification, ["==", ["get", "id"], id]]

/** The layers a thing is chosen from by pressing it. */
const PRESSED = ["subjects", "approximate", "approximate-far"]

const choose = (map: MapLibreMap, id: string): void => {
  map.setFilter("subjects-selected", chosen(IS_PLACED, id))
  map.setFilter("approximate-selected", chosen(IS_APPROXIMATE, id))
}

/**
 * A position is a filled dot; about where a thing is, a question mark, so that
 * what is not known is said by its shape and not its colour alone. Positions
 * are drawn over them.
 */
const addSubjectLayers = (map: MapLibreMap, subjects: readonly ListedSubject[], selectedId: string): void => {
  addPin(map, "question", "--pin-approximate", "--pin-approximate-mark")
  addPin(map, "question-selected", "--pin-selected", "--pin-outline")
  map.addSource("subjects", { type: "geojson", data: featuresOf(subjects) })
  map.addLayer({
    id: "approximate-far",
    type: "circle",
    source: "subjects",
    maxzoom: MARKED_FROM_ZOOM,
    filter: IS_APPROXIMATE,
    paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 2, 9, 3.5], "circle-color": token("--pin-outline"), "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 5, 1.5, 9, 2.5], "circle-stroke-color": token("--pin-approximate") },
  })
  map.addLayer({
    id: "approximate",
    type: "symbol",
    source: "subjects",
    minzoom: MARKED_FROM_ZOOM,
    filter: IS_APPROXIMATE,
    layout: { "icon-image": "question", "icon-size": ["interpolate", ["linear"], ["zoom"], 9, 0.6, 14, 1], "icon-allow-overlap": true, "icon-ignore-placement": true },
  })
  map.addLayer({
    id: "subjects",
    type: "circle",
    source: "subjects",
    filter: IS_PLACED,
    paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 3, 12, 6, 16, 9], "circle-color": token("--pin"), "circle-stroke-width": 1, "circle-stroke-color": token("--pin-outline") },
  })
  map.addLayer({
    id: "subjects-selected",
    type: "circle",
    source: "subjects",
    filter: chosen(IS_PLACED, selectedId),
    paint: { "circle-radius": 10, "circle-color": token("--pin-selected"), "circle-stroke-width": 2, "circle-stroke-color": token("--pin-outline") },
  })
  map.addLayer({
    id: "approximate-selected",
    type: "symbol",
    source: "subjects",
    filter: chosen(IS_APPROXIMATE, selectedId),
    layout: { "icon-image": "question-selected", "icon-size": 1.15, "icon-allow-overlap": true, "icon-ignore-placement": true },
  })
}

/**
 * Folds the attribution down to its icon. MapLibre does this itself when the
 * map is dragged but not when it is zoomed, and offers no call for it, so the
 * class it shows the text by is taken off.
 */
const foldAttribution = (map: MapLibreMap): void => map.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show")

/** The crosshair a position is placed under: the map moves, the point stays in the middle. */
const Crosshair = (): JSX.Element => (
  <div class="pointer-events-none absolute inset-0 flex items-center justify-center">
    <div class="relative h-10 w-10">
      <div class="absolute left-1/2 top-0 h-full w-0.5 -translate-x-1/2 bg-negative" />
      <div class="absolute left-0 top-1/2 h-0.5 w-full -translate-y-1/2 bg-negative" />
      <div class="absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-negative bg-surface-2" />
    </div>
  </div>
)

/** The map of listed things on a free basemap, which takes a position under its crosshair while placing. */
export const SurveyMap = (props: {
  readonly basemap: Basemap
  /** HTML naming where the listed things come from, shown beside the basemap's. */
  readonly attribution: string
  readonly start: Focus
  readonly subjects: readonly ListedSubject[]
  readonly selectedId: string | undefined
  readonly placing: boolean
  readonly focus: Focus | undefined
  readonly onSelect: (id: string) => void
  readonly onCenter: (point: MapPoint) => void
  /** When the person moves the map themselves, by dragging, zooming or its buttons, and not when the page takes it somewhere. */
  readonly onMoved: () => void
}): JSX.Element => {
  const held: { map: MapLibreMap | undefined; container: HTMLDivElement | undefined; watcher: ResizeObserver | undefined } = { map: undefined, container: undefined, watcher: undefined }

  onMount(() => {
    if (held.container === undefined) return
    const map = new MapLibreMap({
      container: held.container,
      style: styleOf(props.basemap, props.attribution),
      center: [props.start.point.longitude, props.start.point.latitude],
      zoom: props.start.zoom,
      maxZoom: props.basemap.maxZoom,
      attributionControl: false,
    })
    map.addControl(new AttributionControl({ compact: true }), "bottom-left")
    map.addControl(new NavigationControl({ showCompass: false }), "top-right")
    map.on("load", () => addSubjectLayers(map, props.subjects, props.selectedId ?? ""))
    map.on("click", PRESSED, (event: MapLayerMouseEvent) => {
      const id = event.features?.[0]?.properties?.["id"]
      if (typeof id === "string") props.onSelect(id)
    })
    map.on("mouseenter", PRESSED, () => map.getCanvas().style.setProperty("cursor", "pointer"))
    map.on("mouseleave", PRESSED, () => map.getCanvas().style.removeProperty("cursor"))
    map.on("zoomstart", () => foldAttribution(map))
    map.on("movestart", (event) => {
      if (event.originalEvent !== undefined) props.onMoved()
    })
    map.on("move", () => {
      const center = map.getCenter()
      props.onCenter({ latitude: center.lat, longitude: center.lng })
    })
    held.watcher = new ResizeObserver(() => map.resize())
    held.watcher.observe(held.container)
    held.map = map
  })

  createEffect(() => {
    const data = featuresOf(props.subjects)
    const source = held.map?.getSource("subjects") as GeoJSONSource | undefined
    source?.setData(data)
  })

  createEffect(() => {
    const id = props.selectedId ?? ""
    if (held.map?.getLayer("approximate-selected") !== undefined) choose(held.map, id)
  })

  createEffect(() => {
    const focus = props.focus
    if (focus !== undefined) held.map?.flyTo({ center: [focus.point.longitude, focus.point.latitude], zoom: focus.zoom, speed: 1.6 })
  })

  onCleanup(() => {
    held.watcher?.disconnect()
    held.map?.remove()
  })

  return (
    <div class="relative h-full w-full">
      <div ref={(element) => (held.container = element)} class="h-full w-full" />
      <Show when={props.placing}>
        <Crosshair />
      </Show>
    </div>
  )
}
