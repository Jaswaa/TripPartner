import assert from 'node:assert/strict'
import test from 'node:test'
import destinations from './destinations.js'
import { DESTINATION_CATALOGUE, hasCoverageForEveryIndianState } from '../server/destinationCatalogue.js'
import {
  clearDestinationImageCache,
  CURATED_PHOTOS,
  formatAttributionText,
  getCuratedDestinationImage,
  getScenicLandmarkCandidates,
  isAcceptableImageCandidate,
  loadDestinationImage,
  loadDestinationImageDetails,
  normalizeDestinationKey,
  resolveDestinationAlias,
} from './destinationImages.js'

test('every homepage destination has a verified curated scenic photo with attribution', () => {
  for (const place of destinations) {
    const photo = getCuratedDestinationImage(place.name, place.state)
    assert.ok(photo, `Missing curated photo for ${place.name}`)
    assert.match(photo.url, /^https:\/\//)
    assert.ok(photo.license, `Missing license for ${place.name}`)
    assert.ok(photo.sourceUrl, `Missing sourceUrl for ${place.name}`)
    assert.ok(isAcceptableImageCandidate(photo), `Curated photo failed quality check for ${place.name}`)
    assert.ok(formatAttributionText(photo).length > 0)
  }
})

test('required scenic examples resolve to accurate landmark imagery', () => {
  const expected = {
    Chikmagalur: /mullayanagiri/i,
    Munnar: /tea/i,
    Coorg: /mandalpatti/i,
    Ooty: /nilgiri|avalanche/i,
    Kodaikanal: /kodaikanal lake/i,
    Goa: /palolem beach/i,
    Mysore: /mysore palace/i,
    Jaipur: /hawa mahal/i,
    Manali: /solang valley/i,
    Alleppey: /alappuzha|houseboat|backwater/i,
    Kashmir: /dal lake/i,
    Madurai: /meenakshi/i,
    Valparai: /tea estates/i,
    Kumbakonam: /airavatesvara/i,
    Tiruchirappalli: /ranganathaswamy/i,
  }

  for (const [name, pattern] of Object.entries(expected)) {
    const photo = getCuratedDestinationImage(name)
    assert.ok(photo, `Missing photo for ${name}`)
    assert.match(`${photo.title} ${photo.alt}`, pattern)
  }
})

test('aliases and alternative spellings resolve consistently', () => {
  const pairs = [
    ['Chikkamagaluru', 'chikmagalur'],
    ['Chikmagaluru, Karnataka', 'chikmagalur'],
    ['Kodagu', 'coorg'],
    ['Udhagamandalam', 'ooty'],
    ['Alappuzha', 'alleppey'],
    ['Mysuru', 'mysore'],
    ['Bengaluru', 'bangalore'],
    ['Puducherry', 'pondicherry'],
    ['Srinagar', 'kashmir'],
    ['Port Blair', 'sri vijaya puram'],
    ['Havelock Island', 'swaraj dweep'],
    ['Banaras', 'varanasi'],
    ['Rann of Kutch', 'kutch'],
  ]

  for (const [input, expected] of pairs) {
    assert.equal(resolveDestinationAlias(input), expected, `Failed alias for ${input}`)
  }

  // State disambiguation keeps Udaipur, Tripura separate from Udaipur, Rajasthan.
  assert.equal(normalizeDestinationKey('Udaipur, Tripura'), 'udaipur::tripura')
  assert.equal(resolveDestinationAlias('Udaipur, Tripura'), 'udaipur::tripura')
  assert.equal(getCuratedDestinationImage('Udaipur, Tripura'), null)
  assert.deepEqual(
    getScenicLandmarkCandidates('Udaipur, Tripura').slice(0, 1),
    ['Tripura Sundari Temple'],
  )
  assert.equal(resolveDestinationAlias('Udaipur, Rajasthan'), 'udaipur')
  assert.ok(getCuratedDestinationImage('Udaipur, Rajasthan'))
})

test('every Indian state and UT destination in the catalogue has curated or landmark coverage', () => {
  assert.ok(hasCoverageForEveryIndianState())

  for (const place of DESTINATION_CATALOGUE) {
    const curated = getCuratedDestinationImage(place.name, place.state)
    const landmarks = getScenicLandmarkCandidates(place.name, place.state)
    assert.ok(
      curated || landmarks.length > 0,
      `No image strategy for ${place.name} (${place.state})`,
    )
  }
})

test('quality filter rejects maps, logos, SVGs, portraits, low-res, traffic, and non-free images', () => {
  const rejected = [
    { url: 'https://upload.wikimedia.org/a/India_map.png', width: 1200, height: 900 },
    { url: 'https://upload.wikimedia.org/a/logo.svg', mime: 'image/svg+xml', width: 1200, height: 900 },
    { url: 'https://upload.wikimedia.org/a/photo.gif', mime: 'image/gif', width: 1200, height: 900 },
    { url: 'https://upload.wikimedia.org/a/small.jpg', width: 300, height: 200 },
    { url: 'https://upload.wikimedia.org/a/portrait.jpg', width: 1200, height: 1800 },
    { url: 'https://upload.wikimedia.org/a/traffic.jpg', title: 'Heavy traffic on city road', width: 1200, height: 800 },
    { url: 'https://upload.wikimedia.org/a/fruit.jpg', fileTitle: 'DarjeelingTrainFruitshop_(2).jpg', width: 1200, height: 800 },
    { url: 'https://upload.wikimedia.org/a/space.jpg', fileTitle: 'ISS054-E-7809_-_View_of_Earth_(cropped).jpg', width: 1200, height: 800 },
    { url: 'https://upload.wikimedia.org/a/nonfree.jpg', license: 'Fair use', width: 1200, height: 800 },
    { url: 'http://example.com/a.jpg', width: 1200, height: 800, fileTitle: 'Chikmagalur_map.jpg' },
  ]

  for (const candidate of rejected) {
    assert.equal(isAcceptableImageCandidate(candidate), false, `Should reject ${JSON.stringify(candidate)}`)
  }

  assert.equal(isAcceptableImageCandidate({
    url: 'https://upload.wikimedia.org/a/hills.jpg',
    fileTitle: 'Misty_hills_landscape.jpg',
    mime: 'image/jpeg',
    width: 1600,
    height: 1000,
    license: 'CC BY-SA 4.0',
  }), true)
})

test('dynamic lookup falls back to Commons search and rejects unrelated images', async () => {
  clearDestinationImageCache()

  const calls = []
  const mockFetch = async (url) => {
    calls.push(String(url))
    if (String(url).includes('en.wikipedia.org')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          type: 'standard',
          title: 'Ziro',
          thumbnail: {
            source: 'https://upload.wikimedia.org/wikipedia/commons/z/Ziro_locator_map.png',
            width: 800,
            height: 600,
          },
        }),
      }
    }

    return {
      ok: true,
      status: 200,
      json: async () => ({
        query: {
          pages: {
            1: {
              title: 'File:Unrelated city bus.jpg',
              imageinfo: [{
                url: 'https://upload.wikimedia.org/wikipedia/commons/u/bus.jpg',
                mime: 'image/jpeg',
                width: 1600,
                height: 1000,
                extmetadata: { LicenseShortName: { value: 'CC BY 4.0' } },
              }],
            },
            2: {
              title: 'File:Ziro Valley green landscape.jpg',
              imageinfo: [{
                thumburl: 'https://thumb.wikimedia.org/wikipedia/commons/z/1280px-Ziro_Valley.jpg',
                descriptionurl: 'https://commons.wikimedia.org/wiki/File:Ziro_Valley_green_landscape.jpg',
                mime: 'image/jpeg',
                width: 2400,
                height: 1600,
                extmetadata: {
                  Artist: { value: '<a>Travel Photographer</a>' },
                  LicenseShortName: { value: 'CC BY-SA 4.0' },
                  LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' },
                },
              }],
            },
          },
        },
      }),
    }
  }

  const details = await loadDestinationImageDetails('Ziro', {
    state: 'Arunachal Pradesh',
    fetchImpl: mockFetch,
  })

  assert.ok(details)
  assert.equal(details.url, 'https://thumb.wikimedia.org/wikipedia/commons/z/1280px-Ziro_Valley.jpg')
  assert.equal(details.artist, 'Travel Photographer')
  assert.equal(details.license, 'CC BY-SA 4.0')
  assert.equal(details.source, 'wikimedia-commons-search')
  assert.ok(calls.some((u) => u.includes('commons.wikimedia.org')))
})

test('dynamic lookup returns null instead of unrelated photo when nothing matches', async () => {
  clearDestinationImageCache()

  const mockFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      query: {
        pages: {
          1: {
            title: 'File:Completely unrelated statue in Paris.jpg',
            imageinfo: [{
              url: 'https://upload.wikimedia.org/wikipedia/commons/p/paris.jpg',
              mime: 'image/jpeg',
              width: 1600,
              height: 1000,
              extmetadata: { LicenseShortName: { value: 'CC BY 4.0' } },
            }],
          },
        },
      },
    }),
  })

  const details = await loadDestinationImageDetails('Mystery Hidden Hamlet', {
    fetchImpl: mockFetch,
  })
  assert.equal(details, null)
  await assert.rejects(() => loadDestinationImage('Mystery Hidden Hamlet', { fetchImpl: mockFetch }))
})

test('curated photos count and load without network calls', async () => {
  assert.ok(Object.keys(CURATED_PHOTOS).length >= 50)
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => {
    throw new Error('Network should not be called for curated destinations')
  }
  try {
    const url = await loadDestinationImage('Chikmagalur')
    assert.match(url, /Mullay+anagiri/i)
  } finally {
    globalThis.fetch = originalFetch
  }
})
