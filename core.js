/* Aktivo core – ren logikk uten DOM/kart, slik at den kan enhetstestes i Node. */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.AktivoCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {

  const TYPE_NO = {
    tennis:'Tennisbane', padel:'Padelbane', basketball:'Basketballbane', volleyball:'Volleyballbane',
    beachvolleyball:'Sandvolleyballbane', handball:'Håndballbane', team_handball:'Håndballbane',
    cricket:'Cricketbane', baseball:'Baseballbane', table_tennis:'Bordtennisbord', boules:'Boulebane',
    chess:'Utendørs sjakk', disc_golf:'Discgolfbane', disc_golf_course:'Discgolfbane',
    skateboard:'Skatepark', kitesurfing:'Kitespot', free_flying:'Paragliding-takeoff',
    equestrian:'Rideanlegg', horse_riding:'Rideanlegg', archery:'Bueskytterbane',
    shooting:'Skytebane', shooting_range:'Skytebane', motor:'Motorbane', motocross:'Motocrossbane',
    bmx:'BMX-bane', athletics:'Friidrettsanlegg', parkour:'Parkourpark', cliff_diving:'Stupeklippe',
    golf:'Golfbane', golf_course:'Golfbane', ski_jumping:'Hoppbakke', toboggan:'Akebakke',
    biathlon:'Skiskytteranlegg', swimming:'Svømming', swimming_area:'Badeplass',
    fitness:'Treningspark', fitness_station:'Treningspark', fitness_centre:'Treningssenter',
    climbing:'Klatring', climbing_adventure:'Klatrepark', '10pin':'Bowlinghall',
    bowling:'Bowlinghall', bowling_alley:'Bowlinghall', escape_game:'Escape room',
    trampoline_park:'Trampolinepark', ice_rink:'Ishall/skøytebane', water_park:'Vannpark',
    miniature_golf:'Minigolf', dance:'Dansesal', gymnastics:'Turnhall', martial_arts:'Kampsport',
    multi:'Flerbrukshall', sports_centre:'Idrettsanlegg', stadium:'Stadion', pitch:'Bane',
    marina:'Båthavn', track:'Bane', rowing:'Roklubb', yoga:'Yogastudio', sport:'Idrettsklubb',
    scout:'Speidergruppe', model_aerodrome:'Modellflyplass', parachuting:'Fallskjermfelt',
    horse_racing:'Travbane', harness_racing:'Travbane', ice_hockey:'Ishall', running:'Løpebane',
    american_football:'Amerikansk fotball', rugby_union:'Rugbybane', dodgeball:'Kanonballbane',
    ice_skating:'Skøytebane', soccer:'Fotballbane', bandy:'Bandybane', ski:'Skianlegg'
  };

  const CATS = {
    'ball og racket':              { label: 'Ball og racket',  color: '#ffb020' },
    'utendørs':                    { label: 'Utendørs',        color: '#34c98b' },
    'haller og organisert idrett': { label: 'Haller og idrett',color: '#6e8bff' },
    'innendørs og opplevelser':    { label: 'Innendørs',       color: '#e660a8' },
    'båtliv':                      { label: 'Båtliv',          color: '#41c7e0' },
    'annet':                       { label: 'Annet',           color: '#9aa0aa' }
  };

  function typeLabel(t) {
    if (!t) return 'Aktivitet';
    return TYPE_NO[t] || t.replace(/_/g, ' ');
  }

  function norm(s) {
    return (s || '').toLowerCase().trim();
  }

  /* Forhåndsberegnet søkenøkkel per venue – kalles én gang ved lasting. */
  function searchKey(v) {
    return norm([v.name, typeLabel(v.type), v.type, v.operator].filter(Boolean).join(' '));
  }

  function searchVenues(venues, query, limit) {
    const q = norm(query);
    if (q.length < 2) return [];
    const starts = [], contains = [];
    for (const v of venues) {
      const k = v._key || (v._key = searchKey(v));
      const i = k.indexOf(q);
      if (i === 0) starts.push(v);
      else if (i > 0) contains.push(v);
      if (starts.length >= limit) break;
    }
    return starts.concat(contains).slice(0, limit || 8);
  }

  function haversineM(lat1, lon1, lat2, lon2) {
    const R = 6371000, r = Math.PI / 180;
    const dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
    const a = Math.sin(dLat / 2) ** 2 +
              Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }

  function nearest(venues, lat, lon, filterFn, n) {
    const out = [];
    for (const v of venues) {
      if (filterFn && !filterFn(v)) continue;
      out.push([haversineM(lat, lon, v.lat, v.lon), v]);
    }
    out.sort((a, b) => a[0] - b[0]);
    return out.slice(0, n || 15).map(([d, v]) => ({ dist: d, venue: v }));
  }

  function fmtDist(m) {
    return m < 950 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km';
  }

  /* bbox = [minLon, minLat, maxLon, maxLat] */
  function bboxIntersects(a, b) {
    return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
  }

  function regionsForView(regions, viewBbox) {
    return regions.filter(r => bboxIntersects(r.bbox, viewBbox));
  }

  return { TYPE_NO, CATS, typeLabel, norm, searchKey, searchVenues,
           haversineM, nearest, fmtDist, bboxIntersects, regionsForView };
});
