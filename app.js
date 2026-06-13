/* Aktivo app – kart og UI. All ren logikk bor i core.js. */
'use strict';
const C = AktivoCore;

const state = {
  cats: new Set(Object.keys(C.CATS).filter(c => c !== 'båtliv' && c !== 'annet')),
  showWeak: false,
  venues: [],                 // alle lastede venues (på tvers av regioner)
  loaded: new Set(),          // region-id-er som er lastet
  regions: [],                // fra data/index.json
  userPos: null
};

/* ---------- hjelpere ---------- */
const $ = id => document.getElementById(id);
function toast(msg){ const t=$('toast'); t.textContent=msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t=setTimeout(()=>t.classList.remove('show'), 2600); }
function visible(v){ return state.cats.has(v.category) && (state.showWeak || v.quality !== 'svak'); }

function toGeoJSON(){
  return { type:'FeatureCollection', features: state.venues.filter(visible).map(v => ({
    type:'Feature', geometry:{type:'Point', coordinates:[v.lon, v.lat]},
    properties:{ idx:v._i, name:v.name || C.typeLabel(v.type),
                 color:(C.CATS[v.category]||C.CATS.annet).color } })) };
}

function refresh(){
  const gj = toGeoJSON();
  const src = map.getSource('venues'); if (src) src.setData(gj);
  $('n').textContent = gj.features.length;
}

/* ---------- datalasting ---------- */
async function loadIndex(){
  try{
    const r = await fetch('data/index.json'); state.regions = (await r.json()).regions;
  }catch(e){ toast('Klarte ikke å laste regionoversikten.'); state.regions=[]; }
  const sel = $('region');
  sel.innerHTML = '<option value="">Hopp til fylke…</option>' +
    state.regions.map(r => `<option value="${r.id}">${r.name} (${r.count})</option>`).join('');
}

async function loadRegion(id, fly){
  const r = state.regions.find(x => x.id === id);
  if (!r || state.loaded.has(id)) { if (r && fly) fitRegion(r); return; }
  state.loaded.add(id);
  try{
    const resp = await fetch('data/' + r.file);
    const d = await resp.json();
    for (const v of d.venues){ v._i = state.venues.length; v._key = C.searchKey(v); state.venues.push(v); }
    refresh();
    if (fly) fitRegion(r);
  }catch(e){ state.loaded.delete(id); toast('Klarte ikke å laste ' + r.name + '.'); }
}

function fitRegion(r){
  map.fitBounds([[r.bbox[0], r.bbox[1]],[r.bbox[2], r.bbox[3]]], {padding:48, duration:700});
}

/* Last automatisk regioner som overlapper kartutsnittet. */
function loadVisibleRegions(){
  const b = map.getBounds();
  const view = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  for (const r of C.regionsForView(state.regions, view)) loadRegion(r.id, false);
}

/* ---------- kart ---------- */
const map = new maplibregl.Map({
  container:'map',
  style:{ version:8, sources:{ carto:{ type:'raster',
      tiles:['https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
             'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png'],
      tileSize:256, attribution:'© OpenStreetMap © CARTO' } },
    layers:[{ id:'carto', type:'raster', source:'carto' }] },
  center:[10.3, 59.27], zoom:9, attributionControl:{compact:true}
});
map.addControl(new maplibregl.NavigationControl({showCompass:false}), 'top-right');
const geo = new maplibregl.GeolocateControl({positionOptions:{enableHighAccuracy:true}, trackUserLocation:true});
map.addControl(geo, 'top-right');
geo.on('geolocate', e => { state.userPos = {lat:e.coords.latitude, lon:e.coords.longitude}; });

map.on('load', async () => {
  map.addSource('venues', { type:'geojson', data:{type:'FeatureCollection',features:[]},
    cluster:true, clusterRadius:46, clusterMaxZoom:13 });
  map.addLayer({ id:'clusters', type:'circle', source:'venues', filter:['has','point_count'],
    paint:{ 'circle-color':'#262a31', 'circle-stroke-color':'#ff6b1a', 'circle-stroke-width':1.6,
      'circle-radius':['step',['get','point_count'], 15, 10, 19, 40, 24, 100, 30] } });
  map.addLayer({ id:'cluster-count', type:'symbol', source:'venues', filter:['has','point_count'],
    layout:{ 'text-field':'{point_count_abbreviated}', 'text-size':12 }, paint:{ 'text-color':'#ecedef' } });
  map.addLayer({ id:'points', type:'circle', source:'venues', filter:['!',['has','point_count']],
    paint:{ 'circle-color':['get','color'], 'circle-radius':7,
            'circle-stroke-color':'#14161a', 'circle-stroke-width':1.6 } });
  map.addLayer({ id:'labels', type:'symbol', source:'venues', filter:['!',['has','point_count']], minzoom:12.5,
    layout:{ 'text-field':'{name}', 'text-size':11, 'text-offset':[0,1.1], 'text-anchor':'top', 'text-optional':true },
    paint:{ 'text-color':'#c9cdd4', 'text-halo-color':'#14161a', 'text-halo-width':1.2 } });

  map.on('click','clusters', e => {
    const f = map.queryRenderedFeatures(e.point, {layers:['clusters']})[0];
    map.getSource('venues').getClusterExpansionZoom(f.properties.cluster_id)
      .then(z => map.easeTo({center:f.geometry.coordinates, zoom:z+0.4}));
  });
  map.on('click','points', e => openSheet(state.venues[e.features[0].properties.idx]));
  for (const l of ['clusters','points']){
    map.on('mouseenter', l, () => map.getCanvas().style.cursor='pointer');
    map.on('mouseleave', l, () => map.getCanvas().style.cursor='');
  }
  map.on('click', e => {
    if (!map.queryRenderedFeatures(e.point, {layers:['points','clusters']}).length) closeSheets();
  });
  map.on('moveend', loadVisibleRegions);

  await loadIndex();
  if (state.regions.length){
    const u = state.regions.reduce((a, r) => [
      Math.min(a[0], r.bbox[0]), Math.min(a[1], r.bbox[1]),
      Math.max(a[2], r.bbox[2]), Math.max(a[3], r.bbox[3])
    ], [180, 90, -180, -90]);
    map.fitBounds([[u[0], u[1]], [u[2], u[3]]], {padding: 40, duration: 0});
  }
  loadVisibleRegions();
});

/* ---------- chips ---------- */
const chips = $('chips');
const nearBtn = document.createElement('button');
nearBtn.className = 'chip near'; nearBtn.textContent = 'Nær meg';
nearBtn.onclick = openNear;
chips.appendChild(nearBtn);
for (const [key, c] of Object.entries(C.CATS)){
  if (key === 'annet') continue;
  const b = document.createElement('button');
  b.className = 'chip' + (state.cats.has(key) ? '' : ' off');
  b.style.setProperty('--dot', c.color);
  b.innerHTML = `<span class="dot"></span>${c.label}`;
  b.onclick = () => { state.cats.has(key) ? state.cats.delete(key) : state.cats.add(key);
    b.classList.toggle('off'); refresh(); };
  chips.appendChild(b);
}
const weakBtn = document.createElement('button');
weakBtn.className = 'chip util'; weakBtn.textContent = '+ anonyme anlegg';
weakBtn.onclick = () => { state.showWeak = !state.showWeak; weakBtn.classList.toggle('on'); refresh(); };
chips.appendChild(weakBtn);

/* ---------- søk ---------- */
const searchEl = $('search'), resEl = $('results');
let debounce;
searchEl.addEventListener('input', () => {
  clearTimeout(debounce);
  debounce = setTimeout(() => {
    const hits = C.searchVenues(state.venues, searchEl.value, 8);
    resEl.innerHTML = '';
    if (!hits.length){ resEl.classList.remove('open'); return; }
    for (const v of hits){
      const c = C.CATS[v.category] || C.CATS.annet;
      const b = document.createElement('button');
      b.setAttribute('role','option');
      b.innerHTML = `<span class="dot" style="background:${c.color}"></span>
        <span><div class="nm">${v.name || C.typeLabel(v.type)}</div>
        <div class="ty">${C.typeLabel(v.type)}</div></span>`;
      b.onclick = () => { resEl.classList.remove('open'); searchEl.value = '';
        map.easeTo({center:[v.lon, v.lat], zoom:14, offset:[0,-90]}); openSheet(v); };
      resEl.appendChild(b);
    }
    resEl.classList.add('open');
  }, 120);
});
searchEl.addEventListener('keydown', e => { if (e.key === 'Escape'){ resEl.classList.remove('open'); searchEl.blur(); } });
document.addEventListener('click', e => { if (!e.target.closest('#searchwrap')) resEl.classList.remove('open'); });

/* ---------- regionvelger ---------- */
$('region').addEventListener('change', e => { if (e.target.value) loadRegion(e.target.value, true); e.target.blur(); });

/* ---------- detaljpanel ---------- */
function closeSheets(){ $('sheet').classList.remove('open'); $('near').classList.remove('open'); }
document.querySelectorAll('.sheet .close').forEach(b => b.onclick = closeSheets);

function openSheet(v){
  $('near').classList.remove('open');
  const c = C.CATS[v.category] || C.CATS.annet;
  $('s-dot').style.background = c.color;
  $('s-cat').textContent = c.label;
  $('s-name').textContent = v.name || C.typeLabel(v.type);
  $('s-type').textContent = C.typeLabel(v.type) + (v.private ? ' · privat' : '');
  const rows = $('s-rows'); rows.innerHTML = '';
  if (v.operator) rows.insertAdjacentHTML('beforeend', `<div>Drives av <span>${v.operator}</span></div>`);
  if (v.opening_hours) rows.insertAdjacentHTML('beforeend', `<div>Åpningstider: <span>${v.opening_hours}</span></div>`);
  if (state.userPos) rows.insertAdjacentHTML('beforeend',
    `<div>Avstand: <span>${C.fmtDist(C.haversineM(state.userPos.lat, state.userPos.lon, v.lat, v.lon))}</span></div>`);
  if (!v.operator && !v.opening_hours) rows.insertAdjacentHTML('beforeend',
    `<div>Lite informasjon registrert ennå – kjenner du stedet? Det kan oppdateres på OpenStreetMap.</div>`);
  const acts = $('s-actions'); acts.innerHTML = '';
  acts.insertAdjacentHTML('beforeend',
    `<a class="primary" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${v.lat},${v.lon}">Veibeskrivelse</a>`);
  if (v.website){
    const url = v.website.startsWith('http') ? v.website : 'https://' + v.website;
    acts.insertAdjacentHTML('beforeend', `<a target="_blank" rel="noopener" href="${url}">Nettside</a>`);
  }
  if (v.phone) acts.insertAdjacentHTML('beforeend', `<a href="tel:${v.phone.replace(/\s/g,'')}">Ring</a>`);
  if (v.email) acts.insertAdjacentHTML('beforeend', `<a href="mailto:${v.email}">E-post</a>`);
  $('sheet').classList.add('open');
  map.easeTo({center:[v.lon, v.lat], offset:[0,-110]});
}

/* ---------- nær meg ---------- */
function renderNear(){
  const list = $('nearlist'); list.innerHTML = '';
  const hits = C.nearest(state.venues, state.userPos.lat, state.userPos.lon, visible, 15);
  if (!hits.length){ list.innerHTML = '<div class="sub" style="padding:8px 0">Ingen steder i de valgte kategoriene ennå – prøv å slå på flere filtre.</div>'; }
  for (const {dist, venue:v} of hits){
    const c = C.CATS[v.category] || C.CATS.annet;
    const b = document.createElement('button');
    b.innerHTML = `<span class="dot" style="background:${c.color}"></span>
      <span><div class="nm">${v.name || C.typeLabel(v.type)}</div>
      <div class="ty">${C.typeLabel(v.type)}</div></span>
      <span class="di">${C.fmtDist(dist)}</span>`;
    b.onclick = () => openSheet(v);
    list.appendChild(b);
  }
  $('sheet').classList.remove('open');
  $('near').classList.add('open');
}

function openNear(){
  if (state.userPos) return renderNear();
  toast('Henter posisjonen din …');
  navigator.geolocation.getCurrentPosition(
    p => { state.userPos = {lat:p.coords.latitude, lon:p.coords.longitude}; renderNear(); },
    () => toast('Fikk ikke posisjon – sjekk at stedstjenester er på.'),
    { enableHighAccuracy:true, timeout:8000 }
  );
}
