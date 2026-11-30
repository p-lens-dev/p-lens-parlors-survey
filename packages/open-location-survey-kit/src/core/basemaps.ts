/**
 * A raster basemap a pin may be placed on. Only basemaps whose terms let what
 * is traced or placed on them be published freely belong here: Google Maps and
 * other proprietary maps never do.
 */
export interface Basemap {
  readonly id: string
  readonly tiles: string
  readonly maxZoom: number
  /** HTML, as MapLibre shows attributions. */
  readonly attribution: string
  /** HTML naming what else the basemap is drawn from, where its terms ask for that to be named too and not where: shown on the page of licences. */
  readonly derivedFrom: readonly string[]
}

const GSI_ATTRIBUTION = '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noreferrer">出典：国土地理院</a>'

/** What 地理院タイル's small-scale maps, shown at zooms 5 to 8, ask to have named besides 国土地理院. */
const GSI_SHORELINE =
  'Shoreline data is derived from: United States. National Imagery and Mapping Agency. "Vector Map Level 0 (VMAP0)." Bethesda, MD: Denver, CO: The Agency; USGS Information Services, 1997.'

const GSI_BATHYMETRY =
  'The bathymetric contours are derived from those contained within the GEBCO Digital Atlas, published by the BODC on behalf of IOC and IHO (2003) (<a href="https://www.gebco.net" target="_blank" rel="noreferrer">https://www.gebco.net</a>)'

const GSI_COAST_GUARD = "海上保安庁許可第292502号（水路業務法第25条に基づく類似刊行物）"

/** 地理院タイル 淡色地図: Japan, light, good under pins. */
export const GSI_PALE: Basemap = { id: "gsi-pale", tiles: "https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png", maxZoom: 18, attribution: GSI_ATTRIBUTION, derivedFrom: [GSI_SHORELINE] }

/** 地理院タイル 標準地図. */
export const GSI_STANDARD: Basemap = { id: "gsi-std", tiles: "https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png", maxZoom: 18, attribution: GSI_ATTRIBUTION, derivedFrom: [GSI_BATHYMETRY, GSI_COAST_GUARD, GSI_SHORELINE] }

/** 地理院タイル 全国最新写真（シームレス）: aerial photographs, for finding an entrance. */
export const GSI_PHOTO: Basemap = { id: "gsi-photo", tiles: "https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg", maxZoom: 18, attribution: GSI_ATTRIBUTION, derivedFrom: [] }
