/** A point on the earth, in degrees. */
export interface Point {
  readonly latitude: number
  readonly longitude: number
}

const EARTH_RADIUS_METRES = 6_371_000

const radians = (degrees: number): number => (degrees * Math.PI) / 180

/** How far apart two points are, in metres, as near as streets need: the earth between them taken as flat. */
export const metresBetween = (left: Point, right: Point): number => {
  const x = radians(right.longitude - left.longitude) * Math.cos(radians((left.latitude + right.latitude) / 2))
  const y = radians(right.latitude - left.latitude)
  return Math.hypot(x, y) * EARTH_RADIUS_METRES
}
