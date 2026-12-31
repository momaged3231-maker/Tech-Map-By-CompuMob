/**
 * Where a customer is, read out of what a person pasted.
 *
 * No Google API key is involved, and none is needed: a Maps link already carries the place,
 * and when it carries coordinates they are lifted out of the URL. Four shapes cover what the
 * share button actually produces, plus a plain "lat,lng" a person types themselves:
 *
 *   https://www.google.com/maps/@24.7136,46.6753,17z          (the @ pair)
 *   https://maps.google.com/?q=24.7136,46.6753                (q= or query=)
 *   https://www.google.com/maps/place/...!3d24.7136!4d46.6753 (the data pair)
 *   https://maps.app.goo.gl/xxxx                              (a short link: no coordinates)
 *   24.7136, 46.6753                                          (typed by hand)
 *
 * A short link is kept as text and nothing else: resolving it would mean a network call from
 * the API to Google on somebody else's request, which this does not do.
 */
export interface Coordinates {
  latitude: number;
  longitude: number;
}

/** A latitude and a longitude that are on the planet. */
function valid(latitude: number, longitude: number): Coordinates | null {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90) return null;
  if (longitude < -180 || longitude > 180) return null;
  // 0,0 is the Atlantic, and it is what a broken link parses to far more often than it is a
  // customer. Refuse it rather than putting a pin in the sea.
  if (latitude === 0 && longitude === 0) return null;
  return { latitude, longitude };
}

const PAIRS: RegExp[] = [
  // !3dLAT!4dLNG in a place URL, most specific first.
  /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
  // @LAT,LNG,zoom
  /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
  // ?q=LAT,LNG or &query=LAT,LNG or ?ll=LAT,LNG
  /[?&](?:q|query|ll|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
  // A bare "LAT,LNG", which is what somebody types when they copy from Maps' own box.
  /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/,
];

export function coordinatesFrom(locationText: string | null | undefined): Coordinates | null {
  if (!locationText) return null;
  for (const pattern of PAIRS) {
    const match = pattern.exec(locationText);
    if (match?.[1] && match[2]) {
      const found = valid(Number(match[1]), Number(match[2]));
      if (found) return found;
    }
  }
  return null;
}
