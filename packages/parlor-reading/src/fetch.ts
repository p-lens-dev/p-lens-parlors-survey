import { FILES, SOURCES } from "open-location-survey-kit/reading/train"

/**
 * Fetches the dictionaries a parlor's reading model is built from into
 * `raw/`. KEN_ALL is not fetched: Japan Post's site turns automated
 * downloads away, so `utf_ken_all.zip` is downloaded by hand into `raw/`.
 */
const RAW = new URL("../raw/", import.meta.url)

const fetched = await Promise.all(
  SOURCES.map(async ({ url, file }) => {
    const response = await fetch(url)
    if (!response.ok) return `${url} answered ${String(response.status)}`
    await Bun.write(new URL(file, RAW), await response.arrayBuffer())
    return `${file} fetched`
  }),
)
fetched.forEach((line) => console.log(line))
console.log(`${FILES.kenAll} is to be downloaded by hand from Japan Post into raw/`)
