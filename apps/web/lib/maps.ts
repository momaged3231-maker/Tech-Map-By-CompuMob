/**
 * The link that opens a customer's place in Google Maps.
 *
 * No API key, no embedded map, no billing: a plain maps URL opens the Maps app or site and
 * costs nothing. Coordinates win when the API lifted them out of a pasted link, because they
 * point at the pin rather than at whatever the text happens to say; otherwise the address or
 * the link the person pasted is the query.
 *
 * Free of framework imports so `tests/web/maps.test.mjs` can exercise it without booting Next.
 */

export interface CustomerPlace {
  locationText: string | null;
  latitude: number | null;
  longitude: number | null;
}

export function mapsHref(place: CustomerPlace): string | null {
  if (place.latitude !== null && place.longitude !== null) {
    return `https://www.google.com/maps?q=${place.latitude},${place.longitude}`;
  }
  const text = place.locationText?.trim();
  if (!text) return null;
  // A pasted Maps link opens as itself; anything else becomes a search for that address.
  if (/^https?:\/\//i.test(text)) return text;
  return `https://www.google.com/maps?q=${encodeURIComponent(text)}`;
}
