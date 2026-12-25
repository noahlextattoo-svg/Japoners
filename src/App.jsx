import AuthPasswordBox from './components/AuthPasswordBox.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './supabaseClient';

// SUSTITUYE PONER EMAIL POR TU CORREO (MANTENIENDO LAS COMILLAS SIMPLES)
const ADMIN_EMAIL = 'noahlexmoll@gmail.com';

const CITY_COORDS = {
  tokio: { lat: 35.6762, lng: 139.6503, label: 'Tokio', tz: 'Asia/Tokyo' },
  tokyo: { lat: 35.6762, lng: 139.6503, label: 'Tokio', tz: 'Asia/Tokyo' },
  kioto: { lat: 35.0116, lng: 135.7681, label: 'Kioto', tz: 'Asia/Tokyo' },
  kyoto: { lat: 35.0116, lng: 135.7681, label: 'Kioto', tz: 'Asia/Tokyo' },
  osaka: { lat: 34.6937, lng: 135.5023, label: 'Osaka', tz: 'Asia/Tokyo' },
  nara: { lat: 34.6851, lng: 135.8048, label: 'Nara', tz: 'Asia/Tokyo' },
  hiroshima: { lat: 34.3853, lng: 132.4553, label: 'Hiroshima', tz: 'Asia/Tokyo' },
  rovaniemi: { lat: 66.5039, lng: 25.7294, label: 'Rovaniemi', tz: 'Europe/Helsinki' },
  laponia: { lat: 66.5039, lng: 25.7294, label: 'Laponia', tz: 'Europe/Helsinki' },
  lapland: { lat: 66.5039, lng: 25.7294, label: 'Laponia', tz: 'Europe/Helsinki' },
  tromso: { lat: 69.6492, lng: 18.9553, label: 'Tromsø', tz: 'Europe/Oslo' },
  helsinki: { lat: 60.1699, lng: 24.9384, label: 'Helsinki', tz: 'Europe/Helsinki' },
  madrid: { lat: 40.4168, lng: -3.7038, label: 'Madrid', tz: 'Europe/Madrid' },
};

const TIMEZONE_PRESETS = [
  { label: 'Laponia / Finlandia', short: 'Helsinki', tz: 'Europe/Helsinki' },
  { label: 'España (Madrid)', short: 'Madrid', tz: 'Europe/Madrid' },
  { label: 'Noruega (Oslo)', short: 'Oslo', tz: 'Europe/Oslo' },
  { label: 'Japón (Tokio)', short: 'Tokio', tz: 'Asia/Tokyo' },
  { label: 'Reino Unido (Londres)', short: 'Londres', tz: 'Europe/London' },
  { label: 'Nueva York (EST)', short: 'N. York', tz: 'America/New_York' },
];

// Unidades de moneda por 1 EUR (ej. 1 EUR = 165 JPY)
const CURRENCY_OPTIONS = [
  { code: 'EUR', symbol: '€', label: 'EUR (€)', defaultPerEur: 1 },
  { code: 'JPY', symbol: '¥', label: 'JPY (¥)', defaultPerEur: 165 },
  { code: 'USD', symbol: '$', label: 'USD ($)', defaultPerEur: 1.08 },
  { code: 'GBP', symbol: '£', label: 'GBP (£)', defaultPerEur: 0.85 },
  { code: 'NOK', symbol: 'kr', label: 'NOK (kr)', defaultPerEur: 11.5 },
  { code: 'CHF', symbol: 'CHF', label: 'CHF', defaultPerEur: 0.95 },
];

function getCurrencyMeta(code) {
  return CURRENCY_OPTIONS.find((c) => c.code === code) || CURRENCY_OPTIONS[0];
}

function convertToEur(rawAmount, currencyCode, ratePerEur) {
  const num = Number(rawAmount);
  if (Number.isNaN(num)) return NaN;
  if (!currencyCode || currencyCode === 'EUR') return num;
  const rate = Number(ratePerEur);
  if (!rate || rate <= 0) return num;
  return Number((num / rate).toFixed(2));
}

function formatShortTimeInZone(date, tz) {
  try {
    return new Intl.DateTimeFormat('es-ES', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return '--:--';
  }
}

function getZoneOffsetMinutes(date, tz) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(date);

    const map = {};
    parts.forEach((p) => {
      if (p.type !== 'literal') map[p.type] = Number(p.value);
    });
    const utcEquivalent = Date.UTC(
      map.year,
      map.month - 1,
      map.day,
      map.hour === 24 ? 0 : map.hour,
      map.minute,
      map.second
    );
    return Math.round((utcEquivalent - date.getTime()) / 60000);
  } catch {
    return 0;
  }
}

function guessCoords(city, lat, lng) {
  const numLat = Number(lat);
  const numLng = Number(lng);
  if (!Number.isNaN(numLat) && !Number.isNaN(numLng) && lat !== '' && lng !== '' && (numLat !== 0 || numLng !== 0)) {
    return { lat: numLat, lng: numLng };
  }
  const normalized = (city || '').trim().toLowerCase();
  for (const key of Object.keys(CITY_COORDS)) {
    if (normalized.includes(key)) {
      return { lat: CITY_COORDS[key].lat, lng: CITY_COORDS[key].lng };
    }
  }
  return { lat: 66.5039, lng: 25.7294 };
}

function calculateSettlements(expenses, participants, payments = []) {
  if (!participants.length) {
    return { balances: [], transfers: [] };
  }

  const paidMap = {};
  const owedMap = {};
  participants.forEach((p) => {
    paidMap[p] = 0;
    owedMap[p] = 0;
  });

  expenses.forEach((exp) => {
    const amt = Number(exp.amount || 0);
    if (!amt) return;

    const payer = (exp.paid_by || participants[0]).trim();
    if (!(payer in paidMap)) {
      paidMap[payer] = 0;
      owedMap[payer] = 0;
    }
    paidMap[payer] += amt;

    const rawSplit = Array.isArray(exp.split_with) && exp.split_with.length > 0
      ? exp.split_with
      : participants;
    const validSplit = rawSplit.filter((person) => participants.includes(person));
    const splitList = validSplit.length > 0 ? validSplit : participants;

    const share = amt / splitList.length;
    splitList.forEach((person) => {
      owedMap[person] = (owedMap[person] || 0) + share;
    });
  });

  const settledPaidMap = { ...paidMap };
  payments.forEach((pay) => {
    const amt = Number(pay.amount || 0);
    if (!amt) return;
    if (pay.from_person in settledPaidMap) {
      settledPaidMap[pay.from_person] += amt;
    }
    if (pay.to_person in settledPaidMap) {
      settledPaidMap[pay.to_person] -= amt;
    }
  });

  const balances = participants.map((person) => {
    const paid = paidMap[person] || 0;
    const owed = owedMap[person] || 0;
    const settledNet = Number(((settledPaidMap[person] || 0) - owed).toFixed(2));
    return { person, paid, owed, net: settledNet };
  });

  const debtors = balances
    .filter((b) => b.net < -0.01)
    .map((b) => ({ person: b.person, amount: Math.abs(b.net) }))
    .sort((a, b) => b.amount - a.amount);

  const creditors = balances
    .filter((b) => b.net > 0.01)
    .map((b) => ({ person: b.person, amount: b.net }))
    .sort((a, b) => b.amount - a.amount);

  const transfers = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const payAmt = Math.min(debtors[i].amount, creditors[j].amount);
    if (payAmt > 0.01) {
      transfers.push({
        from: debtors[i].person,
        to: creditors[j].person,
        amount: Number(payAmt.toFixed(2)),
      });
    }
    debtors[i].amount -= payAmt;
    creditors[j].amount -= payAmt;
    if (debtors[i].amount <= 0.01) i++;
    if (creditors[j].amount <= 0.01) j++;
  }

  return { balances, transfers };
}

function TripLeafletMap({ items, searchedPin, onPickMapCoords, onSelectSearchedPlace }) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const layerGroupRef = useRef(null);
  const [mapReady, setMapReady] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchingPlace, setSearchingPlace] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const [searchError, setSearchError] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function initLeaflet() {
      if (!document.getElementById('leaflet-css-trip')) {
        const link = document.createElement('link');
        link.id = 'leaflet-css-trip';
        link.rel = 'stylesheet';
        link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        document.head.appendChild(link);
      }

      if (!window.L) {
        await new Promise((resolve, reject) => {
          const existing = document.getElementById('leaflet-js-trip');
          if (existing) {
            existing.addEventListener('load', resolve);
            existing.addEventListener('error', reject);
            return;
          }
          const script = document.createElement('script');
          script.id = 'leaflet-js-trip';
          script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
          script.async = true;
          script.onload = resolve;
          script.onerror = reject;
          document.body.appendChild(script);
        });
      }

      if (cancelled || !mapContainerRef.current || !window.L) return;

      if (!mapInstanceRef.current) {
        const map = window.L.map(mapContainerRef.current).setView([66.5039, 25.7294], 5);
        window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap',
          maxZoom: 18,
        }).addTo(map);

        map.on('click', (e) => {
          if (onPickMapCoords) {
            onPickMapCoords(e.latlng.lat.toFixed(6), e.latlng.lng.toFixed(6));
          }
        });

        mapInstanceRef.current = map;
        layerGroupRef.current = window.L.layerGroup().addTo(map);
        setMapReady(true);
      }
    }

    initLeaflet();
    return () => {
      cancelled = true;
    };
  }, [onPickMapCoords]);

  useEffect(() => {
    if (!mapReady || !mapInstanceRef.current || !layerGroupRef.current || !window.L) return;

    layerGroupRef.current.clearLayers();
    const coordsList = [];

    items.forEach((item) => {
      const coords = guessCoords(item.city, item.lat, item.lng);
      coordsList.push([coords.lat, coords.lng]);

      const marker = window.L.circleMarker([coords.lat, coords.lng], {
        radius: 8,
        color: '#9f1239',
        weight: 2,
        fillColor: item.completed ? '#059669' : '#e11d48',
        fillOpacity: 0.9,
      });

      marker.bindPopup(
        `<strong>Día ${item.day_number} · ${item.city}</strong><br/>${item.title}${
          item.time_slot ? `<br/><small>${item.time_slot}</small>` : ''
        }`
      );
      marker.addTo(layerGroupRef.current);
    });

    if (coordsList.length > 1) {
      window.L.polyline(coordsList, {
        color: '#be123c',
        weight: 3,
        dashArray: '6, 8',
        opacity: 0.75,
      }).addTo(layerGroupRef.current);
    }

    if (searchedPin) {
      const pinMarker = window.L.circleMarker([searchedPin.lat, searchedPin.lng], {
        radius: 10,
        color: '#1d4ed8',
        weight: 3,
        fillColor: '#3b82f6',
        fillOpacity: 0.85,
      });
      pinMarker.bindPopup(`<strong>${searchedPin.label}</strong>`).addTo(layerGroupRef.current).openPopup();
      mapInstanceRef.current.setView([searchedPin.lat, searchedPin.lng], 12);
    } else if (coordsList.length > 1) {
      mapInstanceRef.current.fitBounds(coordsList, { padding: [36, 36] });
    } else if (coordsList.length === 1) {
      mapInstanceRef.current.setView(coordsList[0], 11);
    }
  }, [items, searchedPin, mapReady]);

  async function handleSearchSubmit(e) {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;

    setSearchingPlace(true);
    setSearchError('');
    setSearchResults([]);

    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error('No se pudo buscar el lugar en el mapa.');
      const data = await res.json();
      if (!Array.isArray(data) || data.length === 0) {
        setSearchError('No se encontraron resultados para esa búsqueda.');
      } else {
        setSearchResults(data);
        const first = data[0];
        if (onSelectSearchedPlace) {
          onSelectSearchedPlace({
            lat: Number(first.lat).toFixed(6),
            lng: Number(first.lon).toFixed(6),
            label: first.display_name,
            shortName: first.name || q,
          });
        }
      }
    } catch (err) {
      setSearchError(err.message || 'Error al buscar en el mapa.');
    } finally {
      setSearchingPlace(false);
    }
  }

  function pickResult(place) {
    setSearchResults([]);
    if (onSelectSearchedPlace) {
      onSelectSearchedPlace({
        lat: Number(place.lat).toFixed(6),
        lng: Number(place.lon).toFixed(6),
        label: place.display_name,
        shortName: place.name || place.display_name.split(',')[0],
      });
    }
  }

  return (
    <div className="space-y-3">
      <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Buscar ciudad o sitio (ej. Rovaniemi, Santa Claus Village, Kioto...)"
          className="flex-1 rounded-xl border border-stone-300 px-3.5 py-2 text-sm focus:outline-none focus:border-rose-700"
        />
        <button
          type="submit"
          disabled={searchingPlace}
          className="rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white text-sm font-medium px-4 py-2"
        >
          {searchingPlace ? 'Buscando...' : 'Buscar en el mapa'}
        </button>
      </form>

      {searchError && <p className="text-xs text-rose-600">{searchError}</p>}

      {searchResults.length > 0 && (
        <div className="border border-stone-200 rounded-2xl divide-y divide-stone-100 bg-[#FAF8F5] overflow-hidden">
          {searchResults.map((place) => (
            <button
              key={place.place_id}
              type="button"
              onClick={() => pickResult(place)}
              className="w-full text-left px-4 py-2.5 text-xs hover:bg-white transition flex items-center justify-between gap-2"
            >
              <span className="text-stone-800 line-clamp-1">{place.display_name}</span>
              <span className="text-rose-700 font-semibold shrink-0">Ir aquí →</span>
            </button>
          ))}
        </div>
      )}

      <div
        ref={mapContainerRef}
        className="w-full h-[380px] rounded-2xl border border-stone-200 overflow-hidden z-0"
      />
      <p className="text-xs text-stone-500">
        Busca un sitio o haz clic en cualquier punto del mapa para seleccionar coordenadas para una nueva parada.
      </p>
    </div>
  );
}

function AvatarBadge({ name, avatarUrl, size = 'md' }) {
  const initial = (name || '?').trim().charAt(0).toUpperCase() || '?';
  const dim = size === 'lg' ? 'w-16 h-16 text-xl' : 'w-10 h-10 text-sm';

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name || 'Avatar'}
        className={`${dim} rounded-full object-cover border border-stone-200 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dim} rounded-full bg-rose-100 text-rose-800 font-bold flex items-center justify-center border border-rose-200/70 shrink-0`}
    >
      {initial}
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [members, setMembers] = useState([]);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState('login');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  const [resettingPassword, setResettingPassword] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
const [newPasswordInput, setNewPasswordInput] = useState('');
const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [profilePassword, setProfilePassword] = useState('');
const [profilePasswordConfirm, setProfilePasswordConfirm] = useState('');
const [profilePasswordMsg, setProfilePasswordMsg] = useState('');
const [updatingPassword, setUpdatingPassword] = useState(false);

  const [activeTab, setActiveTab] = useState('itinerary');
  const [itinerary, setItinerary] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [settlementPayments, setSettlementPayments] = useState([]);
  const [personalExpenses, setPersonalExpenses] = useState([]);
  const [packing, setPacking] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [checklist, setChecklist] = useState([]);
  const [checklistStatuses, setChecklistStatuses] = useState([]);
  const [loadingData, setLoadingData] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Perfil propio (nombre y foto)
  const [profileNameInput, setProfileNameInput] = useState('');
  const [profileAvatarUrl, setProfileAvatarUrl] = useState('');
  const [avatarFile, setAvatarFile] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSavedMsg, setProfileSavedMsg] = useState('');

  // Reloj y cambio horario compacto en tarjeta superior
  const [nowTick, setNowTick] = useState(() => new Date());
  const [homeTz] = useState('Europe/Madrid');
const [destTz, setDestTz] = useState('Asia/Tokyo');
  
  // Pin buscado en el mapa
  const [searchedPin, setSearchedPin] = useState(null);

  // Presupuesto personal del viaje
  const [budgetInput, setBudgetInput] = useState('2500');
  const [savingBudget, setSavingBudget] = useState(false);
  const [budgetSavedMsg, setBudgetSavedMsg] = useState('');

  // Cambio de moneda (unidades por 1 EUR, ej. 1 EUR = 165 JPY)
  const [selectedCurrency, setSelectedCurrency] = useState('EUR');
  const [ratePerEur, setRatePerEur] = useState('1');
  const [quickYen, setQuickYen] = useState('');
  
  
  // Itinerario
  const [dayNumber, setDayNumber] = useState(1);
  const [timeSlot, setTimeSlot] = useState('');
  const [city, setCity] = useState('');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [latInput, setLatInput] = useState('');
  const [lngInput, setLngInput] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({});

  // Gastos comunes
  const [concept, setConcept] = useState('');
  const [category, setCategory] = useState('Transporte');
  const [amount, setAmount] = useState('');
  const [paidBy, setPaidBy] = useState('');
  const [splitSelected, setSplitSelected] = useState([]);

  // Gastos individuales privados
  const [pConcept, setPConcept] = useState('');
  const [pCategory, setPCategory] = useState('Compras');
  const [pAmount, setPAmount] = useState('');
  const [pNotes, setPNotes] = useState('');

  // Maleta individual
  
  const [packingCategoryFilter, setPackingCategoryFilter] = useState('all');
  const [itemName, setItemName] = useState('');
  const [packCategory, setPackCategory] = useState('Ropa');

  // Documentos y checklist
  const [docTitle, setDocTitle] = useState('');
  const [docType, setDocType] = useState('Billete');
  const [docFile, setDocFile] = useState(null);
  const [docUrl, setDocUrl] = useState('');
  const [docNotes, setDocNotes] = useState('');
  const [docShared, setDocShared] = useState(true);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [editingDocId, setEditingDocId] = useState(null);
  const [editDocForm, setEditDocForm] = useState({});
  const [checkTitle, setCheckTitle] = useState('');
  const [checkNotes, setCheckNotes] = useState('');

  useEffect(() => {
    const timer = setInterval(() => setNowTick(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

 const diffBadgeText = useMemo(() => {
    const homeOffset = getZoneOffsetMinutes(nowTick, homeTz);
    const destOffset = getZoneOffsetMinutes(nowTick, destTz);
    const diffHours = (destOffset - homeOffset) / 60;
    if (diffHours === 0) return '0h';
    return `${diffHours > 0 ? '+' : ''}${diffHours}h`;
  }, [nowTick, homeTz, destTz]);

  function handleCurrencyChange(nextCode) {
    setSelectedCurrency(nextCode);
    const meta = getCurrencyMeta(nextCode);
    setRatePerEur(String(meta.defaultPerEur));
  }

  const activeCurrencyMeta = useMemo(
    () => getCurrencyMeta(selectedCurrency),
    [selectedCurrency]
  );

  const previewCommonEur = useMemo(() => {
    if (!amount.trim()) return null;
    const eur = convertToEur(amount, selectedCurrency, ratePerEur);
    return Number.isNaN(eur) ? null : eur;
  }, [amount, selectedCurrency, ratePerEur]);

  const previewPersonalEur = useMemo(() => {
    if (!pAmount.trim()) return null;
    const eur = convertToEur(pAmount, selectedCurrency, ratePerEur);
    return Number.isNaN(eur) ? null : eur;
  }, [pAmount, selectedCurrency, ratePerEur]);

  const isAdmin = useMemo(() => {
    if (!profile) return false;
    const targetEmail = ADMIN_EMAIL.trim().toLowerCase();
    const userEmail = (profile.email || '').trim().toLowerCase();
    return profile.role === 'admin' || (targetEmail !== 'poner email' && userEmail === targetEmail);
  }, [profile]);

  const isAuthorized = useMemo(() => {
    if (!session || !profile) return false;
    if (profile.status === 'blocked') return false;
    return isAdmin || profile.status === 'approved';
  }, [session, profile, isAdmin]);

  const approvedMembers = useMemo(() => {
    return members.filter((m) => m.status === 'approved' || m.role === 'admin');
  }, [members]);

  const participantNames = useMemo(() => {
    const names = approvedMembers
      .map((m) => (m.display_name || m.email || '').trim())
      .filter(Boolean);
    const unique = Array.from(new Set(names));
    if (unique.length > 0) return unique;
    if (profile) {
      return [(profile.display_name || profile.email).trim()];
    }
    return [];
  }, [approvedMembers, profile]);

  useEffect(() => {
    if (!participantNames.length) return;
    setSplitSelected((prev) => {
      const filtered = prev.filter((p) => participantNames.includes(p));
      return filtered.length > 0 ? filtered : participantNames;
    });
    setPaidBy((prev) => (prev && participantNames.includes(prev) ? prev : participantNames[0]));
  }, [participantNames]);

  useEffect(() => {
    if (profile) {
      if (profile.trip_budget !== undefined && profile.trip_budget !== null) {
        setBudgetInput(String(profile.trip_budget));
      }
      setProfileNameInput(profile.display_name || '');
      setProfileAvatarUrl(profile.avatar_url || '');
    }
  }, [profile]);

  async function ensureUserProfile(currentSession) {
    if (!currentSession?.user) {
      setProfile(null);
      return;
    }

    const user = currentSession.user;
    const normalizedEmail = (user.email || '').trim().toLowerCase();
    const targetAdmin = ADMIN_EMAIL.trim().toLowerCase();
    const shouldBeAdmin = targetAdmin !== 'poner email' && normalizedEmail === targetAdmin;

    const { data: existing, error: readErr } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (readErr) {
      setErrorMsg(readErr.message);
      return;
    }

    if (!existing) {
      const newProfile = {
        id: user.id,
        email: user.email,
        display_name: user.user_metadata?.display_name || user.email.split('@')[0],
        avatar_url: null,
        role: shouldBeAdmin ? 'admin' : 'member',
        status: shouldBeAdmin ? 'approved' : 'pending',
        trip_budget: 2500,
      };

      const { data: inserted, error: insertErr } = await supabase
        .from('profiles')
        .insert([newProfile])
        .select()
        .single();

      if (insertErr) {
        setErrorMsg(insertErr.message);
        return;
      }
      setProfile(inserted);
      return;
    }

    if (shouldBeAdmin && (existing.role !== 'admin' || existing.status !== 'approved')) {
      const { data: updated } = await supabase
        .from('profiles')
        .update({ role: 'admin', status: 'approved' })
        .eq('id', user.id)
        .select()
        .single();
      setProfile(updated || existing);
      return;
    }

    setProfile(existing);
  }

  async function loadWorkspaceData() {
    if (!session?.user) return;
    setLoadingData(true);
    setErrorMsg('');

    const [itinRes, expRes, payRes, pExpRes, packRes, docsRes, chkRes, stRes, profRes] = await Promise.all([
      supabase.from('itinerary').select('*').order('day_number', { ascending: true }).order('id', { ascending: true }),
      supabase.from('expenses').select('*').order('id', { ascending: false }),
      supabase.from('settlement_payments').select('*').order('id', { ascending: false }),
      supabase.from('personal_expenses').select('*').eq('user_id', session.user.id).order('id', { ascending: false }),
      supabase.from('packing_items').select('*').eq('user_id', session.user.id).order('id', { ascending: true }),
      supabase.from('trip_documents').select('*').order('id', { ascending: false }),
      supabase.from('document_checklist').select('*').order('id', { ascending: true }),
      supabase.from('document_checklist_status').select('*'),
      supabase.from('profiles').select('*').order('created_at', { ascending: true }),
    ]);

    const firstErr =
      itinRes.error ||
      expRes.error ||
      payRes.error ||
      pExpRes.error ||
      packRes.error ||
      docsRes.error ||
      chkRes.error ||
      stRes.error;

    if (firstErr) {
      setErrorMsg(firstErr.message);
    } else {
      setItinerary(itinRes.data || []);
      setExpenses(expRes.data || []);
      setSettlementPayments(payRes.data || []);
      setPersonalExpenses(pExpRes.data || []);
      setPacking(packRes.data || []);
      setDocuments(docsRes.data || []);
      setChecklist(chkRes.data || []);
      setChecklistStatuses(stRes.data || []);
    }

    if (!profRes.error) {
      setMembers(profRes.data || []);
    }

    setLoadingData(false);
  }

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      const currentSession = data?.session || null;
      setSession(currentSession);
      await ensureUserProfile(currentSession);
      setAuthLoading(false);
    });

   const { data: authListener } = supabase.auth.onAuthStateChange(async (event, nextSession) => {
  if (!mounted) return;
  if (event === 'PASSWORD_RECOVERY') {
    setRecoveryMode(true);
    setAuthMessage('Introduce tu nueva contraseña para acceder.');
  }
  setSession(nextSession);
  await ensureUserProfile(nextSession);
  setAuthLoading(false);
});

    return () => {
      mounted = false;
      authListener?.subscription?.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (isAuthorized) {
      loadWorkspaceData();
    }
  }, [isAuthorized]);

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthMessage('');
    setErrorMsg('');

    if (!emailInput.trim() || !passwordInput.trim()) {
      setAuthMessage('Escribe tu correo y contraseña.');
      return;
    }

    if (authMode === 'signup') {
      const { error } = await supabase.auth.signUp({
        email: emailInput.trim(),
        password: passwordInput,
        options: {
          data: { display_name: nameInput.trim() || emailInput.trim().split('@')[0] },
        },
      });
      if (error) {
        setAuthMessage(error.message);
      } else {
        setAuthMessage('Cuenta creada. Si no eres el administrador, espera a que el admin apruebe tu acceso.');
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({
        email: emailInput.trim(),
        password: passwordInput,
      });
      if (error) {
        setAuthMessage(error.message);
      }
    }
  }

  async function handleForgotPassword() {
    setAuthMessage('');
    const trimmedEmail = emailInput.trim();
    if (!trimmedEmail) {
      setAuthMessage('Escribe primero tu correo electrónico arriba y luego pulsa "¿Olvidaste tu contraseña?".');
      return;
    }

    setResettingPassword(true);
    const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
      redirectTo: window.location.origin,
    });
    setResettingPassword(false);

    if (error) {
      setAuthMessage(error.message);
    } else {
      setAuthMessage(`Te hemos enviado un correo a ${trimmedEmail} para restablecer tu contraseña.`);
    }
  }

  async function handleUpdatePassword(e) {
  e.preventDefault();
  setAuthMessage('');
  setErrorMsg('');

  if (newPasswordInput.length < 6) {
    setAuthMessage('La nueva contraseña debe tener al menos 6 caracteres.');
    return;
  }
  if (newPasswordInput !== confirmPasswordInput) {
    setAuthMessage('Las contraseñas no coinciden.');
    return;
  }

  const { error } = await supabase.auth.updateUser({ password: newPasswordInput });
  if (error) {
    setAuthMessage(error.message);
    return;
  }

  setNewPasswordInput('');
  setConfirmPasswordInput('');
  setRecoveryMode(false);
  setAuthMessage('Contraseña actualizada correctamente.');
}
  async function handleLogout() {
    await supabase.auth.signOut();
    setProfile(null);
    setItinerary([]);
    setExpenses([]);
    setSettlementPayments([]);
    setPersonalExpenses([]);
    setPacking([]);
    setDocuments([]);
  }

  const handleChangePasswordInProfile = async (e) => {
  e.preventDefault();
  setProfilePasswordMsg('');

  if (profilePassword.length < 6) {
    setProfilePasswordMsg('La contraseña debe tener al menos 6 caracteres.');
    return;
  }
  if (profilePassword !== profilePasswordConfirm) {
    setProfilePasswordMsg('Las contraseñas no coinciden.');
    return;
  }

  setUpdatingPassword(true);
  const { error } = await supabase.auth.updateUser({ password: profilePassword });
  setUpdatingPassword(false);

  if (error) {
    setProfilePasswordMsg(error.message || 'No se pudo actualizar la contraseña.');
    return;
  }

  setProfilePassword('');
  setProfilePasswordConfirm('');
  setProfilePasswordMsg('Contraseña actualizada correctamente.');
}

  async function handleSaveProfile(e) {
    e.preventDefault();
    if (!session?.user) return;
    const cleanName = profileNameInput.trim();
    if (!cleanName) return;

    setSavingProfile(true);
    setProfileSavedMsg('');
    setErrorMsg('');

    let finalAvatar = profileAvatarUrl.trim() || null;

    if (avatarFile) {
      const safeName = avatarFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const filePath = `avatars/${session.user.id}/${Date.now()}_${safeName}`;
      const { error: uploadErr } = await supabase.storage
        .from('trip-docs')
        .upload(filePath, avatarFile, { upsert: true });

      if (uploadErr) {
        setErrorMsg(`Error al subir la foto de perfil: ${uploadErr.message}`);
        setSavingProfile(false);
        return;
      }

      const { data: publicData } = supabase.storage.from('trip-docs').getPublicUrl(filePath);
      finalAvatar = publicData?.publicUrl || finalAvatar;
    }

    const { data, error } = await supabase
      .from('profiles')
      .update({
        display_name: cleanName,
        avatar_url: finalAvatar,
      })
      .eq('id', session.user.id)
      .select()
      .single();

    setSavingProfile(false);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setProfile(data);
    setProfileAvatarUrl(data.avatar_url || '');
    setAvatarFile(null);
    setMembers((prev) => prev.map((m) => (m.id === data.id ? data : m)));
    setProfileSavedMsg('Perfil guardado');
    setTimeout(() => setProfileSavedMsg(''), 2500);
  }

  async function handleSaveBudget(e) {
    e.preventDefault();
    const numericBudget = parseFloat(budgetInput);
    if (Number.isNaN(numericBudget) || numericBudget < 0 || !session?.user) return;

    setSavingBudget(true);
    setBudgetSavedMsg('');
    const { data, error } = await supabase
      .from('profiles')
      .update({ trip_budget: numericBudget })
      .eq('id', session.user.id)
      .select()
      .single();
    setSavingBudget(false);

    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setProfile(data);
    setBudgetSavedMsg('Presupuesto actualizado');
    setTimeout(() => setBudgetSavedMsg(''), 2500);
  }

  async function updateMemberStatus(memberId, nextStatus, nextRole) {
    const updates = { status: nextStatus };
    if (nextRole) updates.role = nextRole;

    const { data, error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', memberId)
      .select()
      .single();

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setMembers((prev) => prev.map((m) => (m.id === memberId ? data : m)));
  }

  async function deleteMemberProfile(memberId) {
    if (!memberId || memberId === session?.user?.id) return;
    setErrorMsg('');

    const { error } = await supabase.from('profiles').delete().eq('id', memberId);
    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setMembers((prev) => prev.filter((m) => m.id !== memberId));
  }

  // Itinerario
  async function addItineraryItem(e) {
    e.preventDefault();
    if (!city.trim() || !title.trim()) return;

    const coords = guessCoords(city, latInput, lngInput);
    const { data, error } = await supabase
      .from('itinerary')
      .insert([{
        day_number: Number(dayNumber) || 1,
        time_slot: timeSlot.trim() || null,
        city: city.trim(),
        title: title.trim(),
        notes: notes.trim() || null,
        photo_url: photoUrl.trim() || null,
        lat: coords.lat,
        lng: coords.lng,
        completed: false,
      }])
      .select()
      .single();

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setItinerary((prev) => [...prev, data]);
    setTimeSlot('');
    setCity('');
    setTitle('');
    setNotes('');
    setPhotoUrl('');
    setLatInput('');
    setLngInput('');
    setSearchedPin(null);
  }

  function startEditingItem(item) {
    setEditingId(item.id);
    setEditForm({
      day_number: item.day_number || 1,
      time_slot: item.time_slot || '',
      city: item.city || '',
      title: item.title || '',
      notes: item.notes || '',
      photo_url: item.photo_url || '',
      lat: item.lat ?? '',
      lng: item.lng ?? '',
    });
  }

  async function saveEditedItem(id) {
    if (!editForm.city.trim() || !editForm.title.trim()) return;
    const coords = guessCoords(editForm.city, editForm.lat, editForm.lng);

    const { data, error } = await supabase
      .from('itinerary')
      .update({
        day_number: Number(editForm.day_number) || 1,
        time_slot: editForm.time_slot.trim() || null,
        city: editForm.city.trim(),
        title: editForm.title.trim(),
        notes: editForm.notes.trim() || null,
        photo_url: editForm.photo_url.trim() || null,
        lat: coords.lat,
        lng: coords.lng,
      })
      .eq('id', id)
      .select()
      .single();

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setItinerary((prev) => prev.map((row) => (row.id === id ? data : row)));
    setEditingId(null);
  }

  async function toggleItineraryDone(item) {
    const { error } = await supabase
      .from('itinerary')
      .update({ completed: !item.completed })
      .eq('id', item.id);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setItinerary((prev) =>
      prev.map((row) => (row.id === item.id ? { ...row, completed: !row.completed } : row))
    );
  }

  async function deleteItineraryItem(id) {
    const { error } = await supabase.from('itinerary').delete().eq('id', id);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setItinerary((prev) => prev.filter((row) => row.id !== id));
  }

  // Gastos comunes y liquidación de deudas
  function toggleSplitPerson(person) {
    setSplitSelected((prev) => {
      if (prev.includes(person)) {
        return prev.length > 1 ? prev.filter((p) => p !== person) : prev;
      }
      return [...prev, person];
    });
  }

  async function addExpense(e) {
    e.preventDefault();
    const numericAmount = parseFloat(amount);
    if (!concept.trim() || Number.isNaN(numericAmount)) return;

    const eurAmount = convertToEur(numericAmount, selectedCurrency, ratePerEur);
    if (Number.isNaN(eurAmount)) return;

    const finalSplit = splitSelected.length ? splitSelected : participantNames;
    const payerName = paidBy && participantNames.includes(paidBy) ? paidBy : participantNames[0];
    const originalTag =
      selectedCurrency !== 'EUR'
        ? ` (${numericAmount} ${selectedCurrency} @ ${ratePerEur})`
        : '';

    const { data, error } = await supabase
      .from('expenses')
      .insert([{
        concept: `${concept.trim()}${originalTag}`,
        category,
        amount: eurAmount,
        currency: 'EUR',
        paid_by: payerName,
        split_with: finalSplit,
        paid: false,
      }])
      .select()
      .single();

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setExpenses((prev) => [data, ...prev]);
    setConcept('');
    setAmount('');
  }

  async function toggleExpensePaid(item) {
    const { error } = await supabase
      .from('expenses')
      .update({ paid: !item.paid })
      .eq('id', item.id);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setExpenses((prev) =>
      prev.map((row) => (row.id === item.id ? { ...row, paid: !row.paid } : row))
    );
  }

  async function deleteExpense(id) {
    const { error } = await supabase.from('expenses').delete().eq('id', id);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setExpenses((prev) => prev.filter((row) => row.id !== id));
  }

  async function markTransferAsPaid(transfer) {
    if (!transfer || !session?.user) return;
    setErrorMsg('');

    const { data, error } = await supabase
      .from('settlement_payments')
      .insert([{
        from_person: transfer.from,
        to_person: transfer.to,
        amount: Number(transfer.amount),
        paid_by_user_id: session.user.id,
      }])
      .select()
      .single();

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setSettlementPayments((prev) => [data, ...prev]);
  }

  async function undoSettlementPayment(paymentId) {
    setErrorMsg('');
    const { error } = await supabase.from('settlement_payments').delete().eq('id', paymentId);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setSettlementPayments((prev) => prev.filter((p) => p.id !== paymentId));
  }

  // Gastos individuales privados
 async function addPersonalExpense(e) {
    e.preventDefault();
    const numericAmount = parseFloat(pAmount);
    if (!pConcept.trim() || Number.isNaN(numericAmount) || !session?.user) return;

    const eurAmount = convertToEur(numericAmount, selectedCurrency, ratePerEur);
    if (Number.isNaN(eurAmount)) return;

    const currencyNote =
      selectedCurrency !== 'EUR'
        ? `Original: ${numericAmount} ${selectedCurrency} (cambio 1 € = ${ratePerEur} ${selectedCurrency})`
        : '';
    const mergedNotes = [currencyNote, pNotes.trim()].filter(Boolean).join(' · ') || null;

    const { data, error } = await supabase
      .from('personal_expenses')
      .insert([{
        user_id: session.user.id,
        concept: pConcept.trim(),
        category: pCategory,
        amount: eurAmount,
        currency: 'EUR',
        notes: mergedNotes,
      }])
      .select()
      .single();

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setPersonalExpenses((prev) => [data, ...prev]);
    setPConcept('');
    setPAmount('');
    setPNotes('');
  }

  async function deletePersonalExpense(id) {
    const { error } = await supabase.from('personal_expenses').delete().eq('id', id);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setPersonalExpenses((prev) => prev.filter((row) => row.id !== id));
  }

  // Maleta individual
  async function addPackingItem(e) {
    e.preventDefault();
    if (!itemName.trim() || !session?.user) return;

    const { data, error } = await supabase
      .from('packing_items')
      .insert([{
        user_id: session.user.id,
        item_name: itemName.trim(),
        category: packCategory,
        packed: false,
      }])
      .select()
      .single();

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setPacking((prev) => [...prev, data]);
    setItemName('');
  }

  async function togglePacked(item) {
    const { error } = await supabase
      .from('packing_items')
      .update({ packed: !item.packed })
      .eq('id', item.id);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setPacking((prev) =>
      prev.map((row) => (row.id === item.id ? { ...row, packed: !row.packed } : row))
    );
  }

  async function deletePackingItem(id) {
    const { error } = await supabase.from('packing_items').delete().eq('id', id);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setPacking((prev) => prev.filter((row) => row.id !== id));
  }

  // Documentos con subida real de archivo, edición, borrado + checklist
  async function addDocument(e) {
    e.preventDefault();
    if (!docTitle.trim() || !session?.user) return;

    setUploadingDoc(true);
    setErrorMsg('');

    let finalUrl = docUrl.trim() || null;

    if (docFile) {
      const safeName = docFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const filePath = `${session.user.id}/${Date.now()}_${safeName}`;

      const { error: uploadErr } = await supabase.storage
        .from('trip-docs')
        .upload(filePath, docFile, { upsert: false });

      if (uploadErr) {
        setErrorMsg(`Error al subir el archivo: ${uploadErr.message}`);
        setUploadingDoc(false);
        return;
      }

      const { data: publicData } = supabase.storage.from('trip-docs').getPublicUrl(filePath);
      finalUrl = publicData?.publicUrl || null;
    }

    const author = profile?.display_name || session.user.email;
    const { data, error } = await supabase
      .from('trip_documents')
      .insert([{
        user_id: session.user.id,
        author_name: author,
        title: docTitle.trim(),
        doc_type: docType,
        file_url: finalUrl,
        notes: docNotes.trim() || null,
        is_shared: docShared,
      }])
      .select()
      .single();

    setUploadingDoc(false);

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setDocuments((prev) => [data, ...prev]);
    setDocTitle('');
    setDocFile(null);
    setDocUrl('');
    setDocNotes('');
  }

  function startEditingDoc(doc) {
    setEditingDocId(doc.id);
    setEditDocForm({
      title: doc.title || '',
      doc_type: doc.doc_type || 'Billete',
      file_url: doc.file_url || '',
      notes: doc.notes || '',
      is_shared: Boolean(doc.is_shared),
    });
  }

  async function saveEditedDoc(id) {
    if (!editDocForm.title.trim()) return;
    setErrorMsg('');

    const { data, error } = await supabase
      .from('trip_documents')
      .update({
        title: editDocForm.title.trim(),
        doc_type: editDocForm.doc_type,
        file_url: editDocForm.file_url.trim() || null,
        notes: editDocForm.notes.trim() || null,
        is_shared: Boolean(editDocForm.is_shared),
      })
      .eq('id', id)
      .select()
      .single();

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setDocuments((prev) => prev.map((row) => (row.id === id ? data : row)));
    setEditingDocId(null);
  }

  async function deleteDocument(id) {
    setErrorMsg('');
    const { error } = await supabase.from('trip_documents').delete().eq('id', id);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setDocuments((prev) => prev.filter((row) => row.id !== id));
    if (editingDocId === id) setEditingDocId(null);
  }

  async function addChecklistItem(e) {
    e.preventDefault();
    if (!checkTitle.trim() || !session?.user) return;

    const { data, error } = await supabase
      .from('document_checklist')
      .insert([{
        title: checkTitle.trim(),
        notes: checkNotes.trim() || null,
        created_by: profile?.display_name || session.user.email,
      }])
      .select()
      .single();

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setChecklist((prev) => [...prev, data]);
    setCheckTitle('');
    setCheckNotes('');
  }

  async function deleteChecklistItem(id) {
    setErrorMsg('');
    await supabase.from('document_checklist_status').delete().eq('checklist_id', id);
    const { error } = await supabase.from('document_checklist').delete().eq('id', id);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setChecklist((prev) => prev.filter((row) => row.id !== id));
    setChecklistStatuses((prev) => prev.filter((st) => st.checklist_id !== id));
  }

  async function toggleMyChecklistItem(checklistId) {
    if (!session?.user) return;
    const current = checklistStatuses.find(
      (s) => s.checklist_id === checklistId && s.user_id === session.user.id
    );
    const nextChecked = !Boolean(current?.checked);

    const { data, error } = await supabase
      .from('document_checklist_status')
      .upsert(
        [{
          checklist_id: checklistId,
          user_id: session.user.id,
          checked: nextChecked,
          updated_at: new Date().toISOString(),
        }],
        { onConflict: 'checklist_id,user_id' }
      )
      .select()
      .single();

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setChecklistStatuses((prev) => {
      const exists = prev.some((s) => s.checklist_id === checklistId && s.user_id === session.user.id);
      if (exists) {
        return prev.map((s) =>
          s.checklist_id === checklistId && s.user_id === session.user.id ? data : s
        );
      }
      return [...prev, data];
    });
  }

  const totalCommonBudget = useMemo(
    () => expenses.reduce((acc, row) => acc + Number(row.amount || 0), 0),
    [expenses]
  );

  const totalPersonalBudget = useMemo(
    () => personalExpenses.reduce((acc, row) => acc + Number(row.amount || 0), 0),
    [personalExpenses]
  );

  const rawExpenseStats = useMemo(
    () => calculateSettlements(expenses, participantNames, []),
    [expenses, participantNames]
  );

  const settlements = useMemo(
    () => calculateSettlements(expenses, participantNames, settlementPayments),
    [expenses, participantNames, settlementPayments]
  );

  const myName = (profile?.display_name || profile?.email || '').trim();

  // Parte proporcional que te toca pagar en los gastos comunes
  const myGroupShare = useMemo(() => {
    if (!myName) return 0;
    const found = rawExpenseStats.balances.find((b) => b.person === myName);
    return found ? found.owed : 0;
  }, [rawExpenseStats, myName]);

  const myTripBudget = useMemo(() => {
    const val = parseFloat(budgetInput);
    if (!Number.isNaN(val) && val >= 0) return val;
    return Number(profile?.trip_budget ?? 2500);
  }, [budgetInput, profile]);

  const myTotalSpent = totalPersonalBudget + myGroupShare;
  const myRemainingBudget = myTripBudget - myTotalSpent;
  const budgetUsedPercent = useMemo(() => {
    if (myTripBudget <= 0) return myTotalSpent > 0 ? 100 : 0;
    return Math.min(100, Math.max(0, (myTotalSpent / myTripBudget) * 100));
  }, [myTripBudget, myTotalSpent]);

  const packedPercentage = useMemo(() => {
    if (!packing.length) return 0;
    const done = packing.filter((p) => p.packed).length;
    return Math.round((done / packing.length) * 100);
  }, [packing]);

  const completedStops = useMemo(
    () => itinerary.filter((i) => i.completed).length,
    [itinerary]
  );

  const visibleDocuments = useMemo(() => {
    if (!session?.user) return [];
    return documents.filter((d) => d.is_shared || d.user_id === session.user.id || isAdmin);
  }, [documents, session, isAdmin]);

  const navItems = useMemo(() => {
    const items = [
      { id: 'itinerary', label: 'Ruta', icon: '🗓️' },
      { id: 'map', label: 'Mapa', icon: '🗺️' },
      { id: 'expenses', label: 'Común', icon: '💸' },
      { id: 'personal', label: 'Mío', icon: '👛' },
      { id: 'packing', label: 'Maleta', icon: '🧳' },
      { id: 'docs', label: 'Docs', icon: '📄' },
      { id: 'profile', label: 'Perfil', icon: '👤' },
    ];
    if (isAdmin) {
      items.push({ id: 'admin', label: 'Admin', icon: '🛡️' });
    }
    return items;
  }, [isAdmin]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] text-stone-800 flex items-center justify-center p-6">
        <p className="text-sm tracking-wide text-stone-500">Cargando planificador de viajes...</p>
      </div>
    );
  }

if (!session || recoveryMode) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] text-stone-900 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-stone-200 rounded-3xl p-8 shadow-sm space-y-6">
          <div className="space-y-1">
            <span className="inline-block text-xs uppercase tracking-widest text-rose-700 font-semibold">
              Ruta & Viajes · Grupo Privado
            </span>
            <h1 className="text-3xl font-bold tracking-tight text-stone-900">Diario de Viajes</h1>
            <p className="text-sm text-stone-500">
              {recoveryMode
                ? 'Escribe tu nueva contraseña para recuperar el acceso.'
                : 'Inicia sesión con tu cuenta del grupo para organizar cualquier viaje.'}
            </p>
          </div>

          {recoveryMode ? (
            <form
              onSubmit={handleUpdatePassword}
              className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4"
            >
              <h3 className="text-sm font-bold text-stone-900">Crear nueva contraseña</h3>
              <input
                type="password"
                value={newPasswordInput}
                onChange={(e) => setNewPasswordInput(e.target.value)}
                placeholder="Nueva contraseña (mín. 6 caracteres)"
                className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-900 focus:outline-none focus:border-rose-700"
              />
              <input
                type="password"
                value={confirmPasswordInput}
                onChange={(e) => setConfirmPasswordInput(e.target.value)}
                placeholder="Repite la nueva contraseña"
                className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-900 focus:outline-none focus:border-rose-700"
              />
              {authMessage && (
                <p className="text-xs font-medium text-emerald-700">{authMessage}</p>
              )}
              <button
                type="submit"
                className="w-full rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white hover:bg-stone-800"
              >
                Guardar contraseña
              </button>
            </form>
          ) : (
            <>
              <div className="grid grid-cols-2 bg-stone-100 p-1 rounded-xl text-sm font-medium">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthMessage('');
                  }}
                  className={`py-2 rounded-lg transition ${
                    authMode === 'login' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500'
                  }`}
                >
                  Iniciar sesión
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signup');
                    setAuthMessage('');
                  }}
                  className={`py-2 rounded-lg transition ${
                    authMode === 'signup' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500'
                  }`}
                >
                  Crear cuenta
                </button>
              </div>

              <form onSubmit={handleAuthSubmit} className="space-y-4">
                {authMode === 'signup' && (
                  <div>
                    <label className="block text-xs font-medium text-stone-600 mb-1">Tu nombre</label>
                    <input
                      type="text"
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      placeholder="Ej. Lolo"
                      className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:border-rose-700"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">Correo electrónico</label>
                  <input
                    type="email"
                    required
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="tucorreo@ejemplo.com"
                    className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:border-rose-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">Contraseña</label>
                  <input
                    type="password"
                    required={authMode === 'signup'}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:border-rose-700"
                  />
                  {authMode === 'login' && (
                    <div className="flex justify-end mt-1.5">
                      <button
                        type="button"
                        disabled={resettingPassword}
                        onClick={handleForgotPassword}
                        className="text-xs font-medium text-rose-700 hover:underline disabled:opacity-50"
                      >
                        {resettingPassword ? 'Enviando enlace...' : '¿Olvidaste tu contraseña?'}
                      </button>
                    </div>
                  )}
                </div>

                {authMessage && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
                    {authMessage}
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-medium py-2.5 text-sm transition"
                >
                  {authMode === 'login' ? 'Entrar al viaje' : 'Solicitar acceso'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    const blocked = profile?.status === 'blocked';
    return (
      <div className="min-h-screen bg-[#FAF8F5] text-stone-900 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-stone-200 rounded-3xl p-8 shadow-sm text-center space-y-4">
          <span className="inline-block px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700">
            {blocked ? 'Acceso bloqueado' : 'Pendiente de aprobación'}
          </span>
          <h2 className="text-2xl font-bold">
            {blocked ? 'No tienes acceso a este grupo' : 'Tu cuenta está pendiente'}
          </h2>
          <p className="text-sm text-stone-600">
            {blocked
              ? 'El administrador del viaje ha restringido el acceso a este espacio.'
              : 'El administrador del grupo debe aprobar tu cuenta antes de que puedas ver el itinerario, gastos y mapa.'}
          </p>
          <p className="text-xs text-stone-400">Sesión iniciada como: {session.user.email}</p>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            Cerrar sesión
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-stone-900 pb-24">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        <header className="bg-white border border-stone-200/80 rounded-3xl p-5 sm:p-7 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className="text-left focus:outline-none"
              title="Editar perfil"
            >
                   <AvatarBadge
                name={profile?.display_name || session.user.email}
                avatarUrl={profile?.avatar_url}
                size="lg"
              />
            </button>
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200/60">
                  VIAJES · CUALQUIER DESTINO
                </span>
                {isAdmin && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-stone-900 text-amber-300">
                    ADMIN
                  </span>
                )}
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900">
                Diario & Planificador de Viajes
              </h1>
              <p className="text-xs sm:text-sm text-stone-500">
                Hola, <strong className="text-stone-700">{profile?.display_name || session.user.email}</strong> ·{' '}
                {participantNames.length} {participantNames.length === 1 ? 'miembro' : 'miembros'} en el grupo
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="bg-[#FAF8F5] border border-stone-200/80 rounded-2xl px-3.5 py-2.5">
              <span className="text-[10px] uppercase tracking-wider text-stone-400 block">Gasto común</span>
              <span className="text-base font-bold text-stone-900">{totalCommonBudget.toFixed(2)} €</span>
            </div>

            <div className="bg-[#FAF8F5] border border-stone-200/80 rounded-2xl px-3.5 py-2.5">
              <span className="text-[10px] uppercase tracking-wider text-stone-400 block">Me queda</span>
              <span className={`text-base font-bold ${myRemainingBudget < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                {myRemainingBudget.toFixed(2)} €
              </span>
            </div>

            <div className="bg-[#FAF8F5] border border-stone-200/80 rounded-2xl px-3.5 py-2.5">
              <span className="text-[10px] uppercase tracking-wider text-stone-400 block">Paradas</span>
              <span className="text-base font-bold text-stone-900">
                {completedStops}/{itinerary.length}
              </span>
            </div>

            <div className="bg-[#FAF8F5] border border-stone-200/80 rounded-2xl px-3.5 py-2.5">
              <span className="text-[10px] uppercase tracking-wider text-stone-400 block">Mi maleta</span>
              <span className="text-base font-bold text-emerald-700">{packedPercentage}%</span>
            </div>

            <div className="bg-[#FAF8F5] border border-stone-200/80 rounded-2xl px-3.5 py-2">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] uppercase tracking-wider text-stone-400">Hora destino</span>
                <span className="text-[10px] font-bold text-rose-700">{diffBadgeText}</span>
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-base font-bold text-stone-900">
                  {formatShortTimeInZone(nowTick, destTz)}
                </span>
                <select
                  aria-label="Zona horaria de destino"
                  value={destTz}
                  onChange={(e) => setDestTz(e.target.value)}
                  className="text-[11px] bg-white border border-stone-200 rounded-lg px-1.5 py-0.5 text-stone-700 focus:outline-none focus:border-rose-700"
                >
                  {TIMEZONE_PRESETS.map((preset) => (
                    <option key={preset.tz} value={preset.tz}>
                      {preset.short}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="bg-[#FAF8F5] border border-stone-200/80 rounded-2xl px-3.5 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] uppercase tracking-wider text-stone-400">Cambio rápido</span>
                <span className="text-[10px] font-bold text-indigo-700">
                  {quickYen && !Number.isNaN(Number(quickYen))
                    ? `${(Number(quickYen) / (selectedCurrency === 'JPY' && Number(ratePerEur) > 0 ? Number(ratePerEur) : 165)).toFixed(2)} €`
                    : '0.00 €'}
                </span>
              </div>
              <div className="flex items-center gap-1 mt-0.5">
                <input
                  type="number"
                  inputMode="decimal"
                  value={quickYen}
                  onChange={(e) => setQuickYen(e.target.value)}
                  placeholder="¥"
                  className="w-20 text-sm font-bold bg-white border border-stone-200 rounded-lg px-2 py-0.5 text-stone-900 focus:outline-none focus:border-rose-700"
                />
                <span className="text-[11px] text-stone-500 font-semibold">JPY</span>
              </div>
            </div>
          </div>
        </header>

        {errorMsg && (
          <div className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-center justify-between gap-4">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg('')} className="text-xs underline">
              Cerrar
            </button>
          </div>
        )}

        {loadingData ? (
          <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center text-sm text-stone-500">
            Sincronizando datos del viaje...
          </div>
        ) : activeTab === 'itinerary' ? (
          <section className="space-y-5">
            <div className="bg-white border border-stone-200 rounded-3xl p-4 space-y-3">
              <h2 className="text-base font-bold text-stone-900">Nuevo día del itinerario</h2>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={newDayTitle}
                  onChange={(e) => setNewDayTitle(e.target.value)}
                  placeholder="Ej: Día 1, Día 2..."
                  className="rounded-xl border border-stone-300 px-3 py-2 text-sm sm:w-36"
                />
                <input
                  type="text"
                  value={newDaySubtitle}
                  onChange={(e) => setNewDaySubtitle(e.target.value)}
                  placeholder="Resumen (ej: Centro y miradores)"
                  className="flex-1 rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={handleAddDay}
                  className="rounded-xl bg-rose-700 text-white font-medium px-4 py-2 text-sm"
                >
                  + Añadir día
                </button>
              </div>
            </div>

            {days.map((day, dayIndex) => {
              const draft = stopInputs[day.id] || { time: '', place: '', note: '' };
              return (
                <div
                  key={day.id}
                  className="bg-white border border-stone-200 rounded-3xl p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3 border-b border-stone-100 pb-3">
                    <div>
                      <span className="text-xs font-semibold uppercase tracking-wide text-rose-700">
                        Ruta · Día {dayIndex + 1}
                      </span>
                      <h3 className="text-lg font-bold text-stone-900">
                        {day.title || `Día ${dayIndex + 1}`}
                        {day.subtitle ? ` — ${day.subtitle}` : ''}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteDay(day.id)}
                      className="text-xs text-rose-600 hover:underline"
                    >
                      Borrar día
                    </button>
                  </div>

                  <ol className="relative border-l-2 border-rose-200 ml-3 space-y-3 pl-5">
                    {day.stops.map((stop, idx) => (
                      <li key={stop.id} className="relative bg-stone-50 rounded-2xl p-3 border border-stone-200/80">
                        <span className="absolute -left-[29px] top-3.5 h-5 w-5 rounded-full bg-rose-700 text-white text-[11px] font-bold flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-medium text-stone-500">
                              {stop.time ? `${stop.time} · ` : ''}Parada {idx + 1}
                            </div>
                            <div className="text-sm font-semibold text-stone-900">{stop.place}</div>
                            {stop.note && <div className="text-xs text-stone-600 mt-0.5">{stop.note}</div>}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleMoveStop(day.id, idx, -1)}
                              disabled={idx === 0}
                              className="px-2 py-1 text-xs rounded-lg border border-stone-300 bg-white disabled:opacity-30"
                              aria-label="Subir"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveStop(day.id, idx, 1)}
                              disabled={idx === day.stops.length - 1}
                              className="px-2 py-1 text-xs rounded-lg border border-stone-300 bg-white disabled:opacity-30"
                              aria-label="Bajar"
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteStop(day.id, stop.id)}
                              className="px-2 py-1 text-xs text-rose-600 hover:underline"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      </li>
                    ))}
                    {day.stops.length === 0 && (
                      <p className="text-xs text-stone-400 italic">Aún no hay sitios en este día.</p>
                    )}
                  </ol>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
                    <input
                      type="time"
                      value={draft.time}
                      onChange={(e) => updateStopDraft(day.id, 'time', e.target.value)}
                      className="sm:col-span-3 rounded-xl border border-stone-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      value={draft.place}
                      onChange={(e) => updateStopDraft(day.id, 'place', e.target.value)}
                      placeholder="Añadir sitio a este día..."
                      className="sm:col-span-6 rounded-xl border border-stone-300 px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddStop(day.id)}
                      className="sm:col-span-3 rounded-xl bg-stone-800 text-white font-medium px-3 py-2 text-sm"
                    >
                      + Sitio
                    </button>
                  </div>
                </div>
              );
            })}
          </section>

          


              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={photoUrl}
                  onChange={(e) => setPhotoUrl(e.target.value)}
                  placeholder="URL de foto de referencia (opcional, ej. https://...)"
                  className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Notas, reservas, recomendaciones..."
                  className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <input
                  type="text"
                  value={latInput}
                  onChange={(e) => setLatInput(e.target.value)}
                  placeholder="Latitud mapa (opcional)"
                  className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={lngInput}
                  onChange={(e) => setLngInput(e.target.value)}
                  placeholder="Longitud mapa (opcional)"
                  className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-medium py-2.5 px-4 text-sm transition"
                >
                  Guardar en itinerario
                </button>
              </div>
            </form>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {itinerary.map((item) => {
                const isEditing = editingId === item.id;
                const coords = guessCoords(item.city, item.lat, item.lng);
                const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`;

                return (
                  <article
                    key={item.id}
                    className="bg-white border border-stone-200/90 rounded-3xl overflow-hidden shadow-xs flex flex-col justify-between"
                  >
                    <div>
                      {item.photo_url && !isEditing && (
                        <img
                          src={item.photo_url}
                          alt={item.title}
                          className="w-full h-44 object-cover border-b border-stone-100"
                        />
                      )}

                      <div className="p-5 space-y-3">
                        {isEditing ? (
                          <div className="space-y-2.5">
                            <div className="grid grid-cols-3 gap-2">
                              <input
                                type="number"
                                min="1"
                                value={editForm.day_number}
                                onChange={(e) => setEditForm({ ...editForm, day_number: e.target.value })}
                                className="rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
                              />
                              <input
                                type="text"
                                value={editForm.time_slot}
                                onChange={(e) => setEditForm({ ...editForm, time_slot: e.target.value })}
                                placeholder="Hora"
                                className="rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
                              />
                              <input
                                type="text"
                                value={editForm.city}
                                onChange={(e) => setEditForm({ ...editForm, city: e.target.value })}
                                placeholder="Ciudad"
                                className="rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
                              />
                            </div>
                            <input
                              type="text"
                              value={editForm.title}
                              onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                              placeholder="Título"
                              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
                            />
                            <input
                              type="text"
                              value={editForm.photo_url}
                              onChange={(e) => setEditForm({ ...editForm, photo_url: e.target.value })}
                              placeholder="URL foto de referencia"
                              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
                            />
                            <textarea
                              rows="2"
                              value={editForm.notes}
                              onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                              placeholder="Notas"
                              className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
                            />
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="text"
                                value={editForm.lat}
                                onChange={(e) => setEditForm({ ...editForm, lat: e.target.value })}
                                placeholder="Latitud"
                                className="rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
                              />
                              <input
                                type="text"
                                value={editForm.lng}
                                onChange={(e) => setEditForm({ ...editForm, lng: e.target.value })}
                                placeholder="Longitud"
                                className="rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
                              />
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold uppercase tracking-wider text-rose-700 bg-rose-50 px-2.5 py-1 rounded-full">
                                Día {item.day_number} · {item.city}
                                {item.time_slot ? ` · ${item.time_slot}` : ''}
                              </span>
                              <label className="inline-flex items-center gap-1.5 text-xs text-stone-600 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(item.completed)}
                                  onChange={() => toggleItineraryDone(item)}
                                  className="h-4 w-4 accent-rose-700"
                                />
                                Hecho
                              </label>
                            </div>

                            <h3
                              className={`text-lg font-bold ${
                                item.completed ? 'line-through text-stone-400' : 'text-stone-900'
                              }`}
                            >
                              {item.title}
                            </h3>

                            {item.notes && <p className="text-sm text-stone-600">{item.notes}</p>}
                          </>
                        )}
                      </div>
                    </div>

                    <div className="px-5 py-3.5 bg-[#FAF8F5] border-t border-stone-100 flex items-center justify-between gap-2 text-xs">
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-rose-700 hover:underline"
                      >
                        Abrir en Google Maps ↗
                      </a>

                      <div className="flex items-center gap-3">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              onClick={() => saveEditedItem(item.id)}
                              className="font-semibold text-emerald-700 hover:underline"
                            >
                              Guardar
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="text-stone-500 hover:underline"
                            >
                              Cancelar
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => startEditingItem(item)}
                              className="font-medium text-stone-700 hover:underline"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteItineraryItem(item.id)}
                              className="font-medium text-rose-600 hover:underline"
                            >
                              Borrar
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ) : activeTab === 'map' ? (
          <section className="bg-white border border-stone-200 rounded-3xl p-6 shadow-xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold text-stone-900">Mapa interactivo y buscador de lugares</h2>
                <p className="text-sm text-stone-500">
                  Busca cualquier ciudad o sitio del mundo o haz clic en el mapa para guardar sus coordenadas.
                </p>
              </div>
              {latInput && lngInput && (
                <span className="text-xs bg-emerald-50 text-emerald-800 border border-emerald-200 px-3 py-1.5 rounded-full">
                  Coordenadas listas: {latInput}, {lngInput}
                </span>
              )}
            </div>

            <TripLeafletMap
              items={itinerary}
              searchedPin={searchedPin}
              onPickMapCoords={(latVal, lngVal) => {
                setLatInput(latVal);
                setLngInput(lngVal);
              }}
              onSelectSearchedPlace={(place) => {
                setLatInput(place.lat);
                setLngInput(place.lng);
                if (!title.trim()) setTitle(place.shortName);
                setSearchedPin({
                  lat: Number(place.lat),
                  lng: Number(place.lng),
                  label: place.label,
                });
              }}
            />
          </section>
        ) : activeTab === 'expenses' ? (
          <section className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-stone-200 rounded-3xl p-6 shadow-xs space-y-3">
                <h3 className="text-base font-bold text-stone-900">Quién ha pagado y balance pendiente</h3>
                <div className="space-y-2">
                  {settlements.balances.map((b) => (
                    <div
                      key={b.person}
                      className="flex items-center justify-between text-sm bg-[#FAF8F5] border border-stone-200/70 rounded-2xl px-4 py-2.5"
                    >
                      <div>
                        <span className="font-semibold text-stone-900">{b.person}</span>
                        <span className="text-xs text-stone-500 block">
                          Ha pagado: {b.paid.toFixed(2)} € · Le toca: {b.owed.toFixed(2)} €
                        </span>
                      </div>
                      <span
                        className={`font-bold text-sm ${
                          b.net > 0.01
                            ? 'text-emerald-700'
                            : b.net < -0.01
                            ? 'text-rose-700'
                            : 'text-stone-500'
                        }`}
                      >
                        {b.net > 0.01 ? `+${b.net.toFixed(2)} €` : `${b.net.toFixed(2)} €`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-stone-200 rounded-3xl p-6 shadow-xs space-y-4">
                <div className="space-y-2">
                  <h3 className="text-base font-bold text-stone-900">Quién tiene que darle qué a quién</h3>
                  {settlements.transfers.length === 0 ? (
                    <p className="text-sm text-stone-500">
                      No hay deudas pendientes entre los miembros.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {settlements.transfers.map((t, idx) => (
                        <div
                          key={idx}
                          className="flex flex-wrap items-center justify-between gap-2 text-sm bg-rose-50/70 border border-rose-200/70 rounded-2xl px-4 py-3"
                        >
                          <span className="text-stone-800">
                            <strong>{t.from}</strong> tiene que darle a <strong>{t.to}</strong>{' '}
                            <strong className="text-rose-800">{t.amount.toFixed(2)} €</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => markTransferAsPaid(t)}
                            className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium px-3 py-1.5"
                          >
                            Marcar pagado
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {settlementPayments.length > 0 && (
                  <div className="pt-3 border-t border-stone-100 space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                      Pagos de deuda ya saldados (no borran el gasto)
                    </h4>
                    <div className="space-y-1.5">
                      {settlementPayments.map((pay) => (
                        <div
                          key={pay.id}
                          className="flex items-center justify-between text-xs bg-emerald-50/60 border border-emerald-200/60 rounded-xl px-3.5 py-2"
                        >
                          <span className="text-stone-700">
                            <strong>{pay.from_person}</strong> pagó <strong>{Number(pay.amount).toFixed(2)} €</strong> a{' '}
                            <strong>{pay.to_person}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => undoSettlementPayment(pay.id)}
                            className="text-stone-500 hover:text-rose-700 underline"
                          >
                            Deshacer
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <form
              onSubmit={addExpense}
              className="bg-white border border-stone-200 rounded-3xl p-6 shadow-xs space-y-4"
            >
              <h2 className="text-lg font-bold text-stone-900">Añadir gasto común</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input
                  type="text"
                  value={concept}
                  onChange={(e) => setConcept(e.target.value)}
                  placeholder="Concepto (ej. Cena, Hotel, Transporte)"
                  className="lg:col-span-2 rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
                <div>
                  <label className="block text-[11px] text-stone-500 mb-1">¿Quién lo pagó?</label>
                  <select
                    value={paidBy}
                    onChange={(e) => setPaidBy(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  >
                    {participantNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-2">
                  <input
                    type="number"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder={`Importe ${activeCurrencyMeta.symbol}`}
                    className="w-28 rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  />
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="flex-1 rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  >
                    <option value="Comida">Comida</option>
                    <option value="Alojamiento">Alojamiento</option>
                    <option value="Transporte">Transporte</option>
                    <option value="Actividades">Actividades</option>
                    <option value="General">General</option>
                  </select>
                </div>
              </div>

                          {selectedCurrency !== 'EUR' && previewCommonEur !== null && (
              <p className="text-xs text-rose-700 font-medium">
                Equivale a {previewCommonEur.toFixed(2)} € (1 € = {ratePerEur} {selectedCurrency})
              </p>
            )}
              
              <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-stone-500">Se divide entre:</span>
                  {participantNames.map((person) => {
                    const active = splitSelected.includes(person);
                    return (
                      <button
                        key={person}
                        type="button"
                        onClick={() => toggleSplitPerson(person)}
                        className={`px-3 py-1 rounded-full text-xs font-medium border transition ${
                          active
                            ? 'bg-stone-900 text-white border-stone-900'
                            : 'bg-white text-stone-500 border-stone-300'
                        }`}
                      >
                        {person}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="submit"
                  className="rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-medium px-5 py-2 text-sm"
                >
                  Añadir gasto común
                </button>
              </div>
            </form>

            <div className="space-y-2.5">
              {expenses.map((exp) => {
                const rawSplit = Array.isArray(exp.split_with) && exp.split_with.length > 0
                  ? exp.split_with
                  : participantNames;
                const splitList = rawSplit.filter((p) => participantNames.includes(p));
                const displaySplit = splitList.length > 0 ? splitList : participantNames;
                return (
                  <div
                    key={exp.id}
                    className="bg-white border border-stone-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4"
                  >
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(exp.paid)}
                        onChange={() => toggleExpensePaid(exp)}
                        className="h-4 w-4 accent-rose-700"
                      />
                      <div>
                        <span className={`font-semibold ${exp.paid ? 'line-through text-stone-400' : 'text-stone-900'}`}>
                          {exp.concept}
                        </span>
                        <span className="ml-2 text-xs text-stone-500">
                          · {exp.category} · Pagó: <strong>{exp.paid_by}</strong> · Entre: {displaySplit.join(', ')}
                        </span>
                      </div>
                    </label>

                    <div className="flex items-center gap-4">
                      <span className="font-bold text-stone-900">{Number(exp.amount).toFixed(2)} €</span>
                      <button
                        type="button"
                        onClick={() => deleteExpense(exp.id)}
                        className="text-xs text-rose-600 hover:underline"
                      >
                        Borrar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : activeTab === 'personal' ? (
          <section className="space-y-6">
            <div className="bg-white border border-stone-200 rounded-3xl p-6 shadow-xs space-y-5">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-stone-900">Mi presupuesto de viaje (privado)</h2>
                  <p className="text-sm text-stone-500">
                    Suma tus compras individuales y tu parte proporcional de los gastos grupales.
                  </p>
                </div>

                <form onSubmit={handleSaveBudget} className="flex items-center gap-2">
                  <label className="text-xs text-stone-500">Presupuesto (€):</label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={budgetInput}
                    onChange={(e) => setBudgetInput(e.target.value)}
                    className="w-28 rounded-xl border border-stone-300 px-3 py-1.5 text-sm font-semibold"
                  />
                  <button
                    type="submit"
                    disabled={savingBudget}
                    className="rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-medium px-3.5 py-2"
                  >
                    {savingBudget ? 'Guardando...' : 'Guardar'}
                  </button>
                  {budgetSavedMsg && (
                    <span className="text-xs font-medium text-emerald-700">{budgetSavedMsg}</span>
                  )}
                </form>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <span>
                    Gastado: <strong className="text-stone-900">{myTotalSpent.toFixed(2)} €</strong>{' '}
                    <span className="text-xs text-stone-500">
                      ({totalPersonalBudget.toFixed(2)} € personal + {myGroupShare.toFixed(2)} € parte grupal)
                    </span>
                  </span>
                  <span className={`font-bold ${myRemainingBudget < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {myRemainingBudget >= 0
                      ? `Te quedan ${myRemainingBudget.toFixed(2)} € (${budgetUsedPercent.toFixed(1)}% usado)`
                      : `Te has pasado ${Math.abs(myRemainingBudget).toFixed(2)} €`}
                  </span>
                </div>

                <div className="w-full h-4 bg-stone-100 rounded-full overflow-hidden border border-stone-200/70">
                  <div
                    className={`h-full transition-all duration-300 ${
                      myRemainingBudget < 0 || budgetUsedPercent >= 90
                        ? 'bg-rose-600'
                        : budgetUsedPercent >= 70
                        ? 'bg-amber-500'
                        : 'bg-emerald-600'
                    }`}
                    style={{ width: `${budgetUsedPercent}%` }}
                  />
                </div>
              </div>

              <form onSubmit={addPersonalExpense} className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-stone-100">
                <input
                  type="text"
                  value={pConcept}
                  onChange={(e) => setPConcept(e.target.value)}
                  placeholder="Ej. Souvenir, café, capricho..."
                  className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
                <select
                  value={pCategory}
                  onChange={(e) => setPCategory(e.target.value)}
                  className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
                >
                  <option value="Compras">Compras</option>
                  <option value="Comida">Comida</option>
                  <option value="Transporte">Transporte</option>
                  <option value="General">General</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  value={pAmount}
                  onChange={(e) => setPAmount(e.target.value)}
                  placeholder="Importe (€)"
                  className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-medium px-4 py-2 text-sm"
                >
                  Guardar gasto privado
                </button>
                <input
                  type="text"
                  value={pNotes}
                  onChange={(e) => setPNotes(e.target.value)}
                  placeholder="Nota privada opcional..."
                  className="sm:col-span-4 rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </form>
            </div>

            <div className="space-y-2.5">
              {personalExpenses.map((pe) => (
                <div
                  key={pe.id}
                  className="bg-white border border-stone-200 rounded-2xl p-4 flex items-center justify-between gap-4"
                >
                  <div>
                    <p className="font-semibold text-stone-900">
                      {pe.concept} <span className="text-xs font-normal text-stone-500">({pe.category})</span>
                    </p>
                    {pe.notes && <p className="text-xs text-stone-500 mt-0.5">{pe.notes}</p>}
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-bold text-indigo-700">{Number(pe.amount).toFixed(2)} €</span>
                    <button
                      type="button"
                      onClick={() => deletePersonalExpense(pe.id)}
                      className="text-xs text-rose-600 hover:underline"
                    >
                      Borrar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : activeTab === 'packing' ? (
          <section className="space-y-6">
            <form
              onSubmit={addPackingItem}
              className="bg-white border border-stone-200 rounded-3xl p-6 shadow-xs grid grid-cols-1 sm:grid-cols-3 gap-3"
            >
              <div className="sm:col-span-3">
                <h2 className="text-lg font-bold text-stone-900">Mi maleta individual (privada)</h2>
                <p className="text-xs text-stone-500">Cada persona gestiona aquí solo su propia maleta.</p>
              </div>
              <input
                type="text"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="Objeto (ej. Ropa térmica, adaptador)"
                className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
              <select
                value={packCategory}
                onChange={(e) => setPackCategory(e.target.value)}
                className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
              >
                <option value="Ropa">Ropa</option>
                <option value="Electrónica">Electrónica</option>
                <option value="Documentación">Documentación</option>
                <option value="Higiene">Higiene</option>
              </select>
              <button
                type="submit"
                className="rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-medium px-4 py-2 text-sm"
              >
                Añadir a mi maleta
              </button>
            </form>

            <div className="flex flex-wrap gap-2 mt-4 mb-4">
              {['all', 'Ropa', 'Electrónica', 'Documentación', 'Higiene', 'Otros'].map((cat) => {
                const label = cat === 'all' ? 'Todas' : cat;
                const active = packingCategoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPackingCategoryFilter(cat)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                      active
                        ? 'bg-rose-700 text-white border-rose-700'
                        : 'bg-white text-stone-600 border-stone-300 hover:bg-stone-50'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>


                        <div className="space-y-2.5">
              {packing
                .filter(
                  (item) =>
                    packingCategoryFilter === 'all' ||
                    (item.category || 'Otros') === packingCategoryFilter
                )
                .map((item) => (
                  <div
                    key={item.id}
                    className="bg-white border border-stone-200 rounded-2xl p-4 flex items-center justify-between gap-4"
                  >
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(item.packed)}
                        onChange={() => togglePacked(item)}
                        className="h-4 w-4 accent-rose-700"
                      />
                      <span className={item.packed ? 'line-through text-stone-400' : 'text-stone-900 font-medium'}>
                        {item.item_name}
                      </span>
                      <span className="text-xs text-stone-400">({item.category})</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => deletePackingItem(item.id)}
                      className="text-xs text-rose-600 hover:underline"
                    >
                      Borrar
                    </button>
                  </div>
                ))}
            </div>

                      type="checkbox"
                      checked={Boolean(item.packed)}
                      onChange={() => togglePacked(item)}
                      className="h-4 w-4 accent-rose-700"
                    />
                    <span className={item.packed ? 'line-through text-stone-400' : 'text-stone-900 font-medium'}>
                      {item.item_name}
                    </span>
                    <span className="text-xs text-stone-400">({item.category})</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => deletePackingItem(item.id)}
                    className="text-xs text-rose-600 hover:underline"
                  >
                    Borrar
                  </button>
                </div>
              ))}
            </div>
          </section>
        ) : activeTab === 'docs' ? (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-stone-200 rounded-3xl p-6 shadow-xs space-y-5">
              <div>
                <h2 className="text-lg font-bold text-stone-900">Documentos que hacen falta</h2>
                <p className="text-sm text-stone-500">
                  Comentad qué documentos hacen falta y cada persona marca cuando ya lo tiene listo.
                </p>
              </div>

              <form onSubmit={addChecklistItem} className="space-y-2.5">
                <input
                  type="text"
                  value={checkTitle}
                  onChange={(e) => setCheckTitle(e.target.value)}
                  placeholder="Ej. Pasaporte / DNI, Seguro viaje, eSIM..."
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={checkNotes}
                    onChange={(e) => setCheckNotes(e.target.value)}
                    placeholder="Comentario o detalle..."
                    className="flex-1 rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-sm font-medium px-4 py-2"
                  >
                    Añadir
                  </button>
                </div>
              </form>

              <div className="space-y-2.5">
                {checklist.map((ch) => {
                  const myStatus = checklistStatuses.find(
                    (s) => s.checklist_id === ch.id && s.user_id === session.user.id
                  );
                  const checkedByNames = checklistStatuses
                    .filter((s) => s.checklist_id === ch.id && s.checked)
                    .map((s) => {
                      const found = members.find((m) => m.id === s.user_id);
                      return found?.display_name || found?.email || 'Miembro';
                    });

                  return (
                    <div
                      key={ch.id}
                      className="border border-stone-200 rounded-2xl p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <label className="flex items-start gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(myStatus?.checked)}
                            onChange={() => toggleMyChecklistItem(ch.id)}
                            className="mt-1 h-4 w-4 accent-emerald-600"
                          />
                          <div>
                            <p className={`font-semibold text-sm ${myStatus?.checked ? 'line-through text-stone-400' : 'text-stone-900'}`}>
                              {ch.title}
                            </p>
                            {ch.notes && <p className="text-xs text-stone-500">{ch.notes}</p>}
                          </div>
                        </label>
                        <button
                          type="button"
                          onClick={() => deleteChecklistItem(ch.id)}
                          className="text-xs text-rose-600 hover:underline shrink-0"
                        >
                          Borrar
                        </button>
                      </div>
                      <p className="text-[11px] text-stone-500 pl-6">
                        Lo tienen listo:{' '}
                        <strong className="text-emerald-700">
                          {checkedByNames.length ? checkedByNames.join(', ') : 'Nadie marcado aún'}
                        </strong>
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-white border border-stone-200 rounded-3xl p-6 shadow-xs space-y-5">
              <div>
                <h2 className="text-lg font-bold text-stone-900">Subir billetes, reservas y comentarios</h2>
                <p className="text-sm text-stone-500">
                  Sube archivos PDF o fotos de billetes/reservas, pega un enlace o deja comentarios.
                </p>
              </div>

              <form onSubmit={addDocument} className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    placeholder="Título (ej. Billete avión ida, Cabaña)"
                    className="sm:col-span-2 rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  />
                  <select
                    value={docType}
                    onChange={(e) => setDocType(e.target.value)}
                    className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  >
                    <option value="Billete">Billete</option>
                    <option value="Reserva">Reserva</option>
                    <option value="Seguro">Seguro</option>
                    <option value="Comentario">Comentario</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-stone-500 mb-1">
                    Subir archivo (PDF, imagen, etc.)
                  </label>
                  <input
                    type="file"
                    onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs bg-[#FAF8F5]"
                  />
                </div>

                <input
                  type="text"
                  value={docUrl}
                  onChange={(e) => setDocUrl(e.target.value)}
                  placeholder="O enlace directo si no subes archivo (opcional, https://...)"
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />

                <input
                  type="text"
                  value={docNotes}
                  onChange={(e) => setDocNotes(e.target.value)}
                  placeholder="Comentario o detalle (localizador, horarios, qué falta...)"
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />

                <div className="flex items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-stone-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={docShared}
                      onChange={(e) => setDocShared(e.target.checked)}
                      className="h-4 w-4 accent-rose-700"
                    />
                    Compartir con el grupo (desmarca si es solo tuyo)
                  </label>

                  <button
                    type="submit"
                    disabled={uploadingDoc}
                    className="rounded-xl bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white text-sm font-medium px-4 py-2"
                  >
                    {uploadingDoc ? 'Subiendo...' : 'Subir y guardar'}
                  </button>
                </div>
              </form>

              <div className="space-y-2.5">
                {visibleDocuments.map((doc) => {
                  const isEditingThisDoc = editingDocId === doc.id;
                  const canManageDoc = doc.user_id === session.user.id || isAdmin;

                  return (
                    <div
                      key={doc.id}
                      className="border border-stone-200 rounded-2xl p-4 space-y-2"
                    >
                      {isEditingThisDoc ? (
                        <div className="space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              type="text"
                              value={editDocForm.title}
                              onChange={(e) => setEditDocForm({ ...editDocForm, title: e.target.value })}
                              placeholder="Título"
                              className="sm:col-span-2 rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
                            />
                            <select
                              value={editDocForm.doc_type}
                              onChange={(e) => setEditDocForm({ ...editDocForm, doc_type: e.target.value })}
                              className="rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
                            >
                              <option value="Billete">Billete</option>
                              <option value="Reserva">Reserva</option>
                              <option value="Seguro">Seguro</option>
                              <option value="Comentario">Comentario</option>
                            </select>
                          </div>
                          <input
                            type="text"
                            value={editDocForm.file_url}
                            onChange={(e) => setEditDocForm({ ...editDocForm, file_url: e.target.value })}
                            placeholder="Enlace de archivo (https://...)"
                            className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
                          />
                          <input
                            type="text"
                            value={editDocForm.notes}
                            onChange={(e) => setEditDocForm({ ...editDocForm, notes: e.target.value })}
                            placeholder="Comentario o detalle"
                            className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-sm"
                          />
                          <div className="flex items-center justify-between pt-1">
                            <label className="inline-flex items-center gap-2 text-xs text-stone-600 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(editDocForm.is_shared)}
                                onChange={(e) => setEditDocForm({ ...editDocForm, is_shared: e.target.checked })}
                                className="h-4 w-4 accent-rose-700"
                              />
                              Compartir con el grupo
                            </label>
                            <div className="flex items-center gap-3 text-xs">
                              <button
                                type="button"
                                onClick={() => saveEditedDoc(doc.id)}
                                className="font-semibold text-emerald-700 hover:underline"
                              >
                                Guardar
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingDocId(null)}
                                className="text-stone-500 hover:underline"
                              >
                                Cancelar
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-700">
                              {doc.doc_type} · {doc.is_shared ? 'Grupo' : 'Privado'}
                            </span>
                            <span className="text-[11px] text-stone-400">Por {doc.author_name || 'Miembro'}</span>
                          </div>

                          <p className="font-semibold text-sm text-stone-900">{doc.title}</p>
                          {doc.notes && <p className="text-xs text-stone-600">{doc.notes}</p>}

                          <div className="flex items-center justify-between pt-1">
                            {doc.file_url ? (
                              <a
                                href={doc.file_url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs font-medium text-rose-700 hover:underline"
                              >
                                Ver / descargar archivo ↗
                              </a>
                            ) : (
                              <span />
                            )}

                            {canManageDoc && (
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => startEditingDoc(doc)}
                                  className="text-xs font-medium text-stone-700 hover:underline"
                                >
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteDocument(doc.id)}
                                  className="text-xs text-rose-600 hover:underline"
                                >
                                  Borrar
                                </button>
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
      ) : activeTab === 'profile' ? (
          <>
            <section className="max-w-xl mx-auto bg-white border border-stone-200 rounded-3xl p-6 shadow-xs space-y-5">
              <div className="flex items-center gap-4">
                <AvatarBadge
                  name={profileNameInput || profile?.display_name || session.user.email}
                  avatarUrl={profileAvatarUrl}
                  size="lg"
                />
                <div>
                  <h2 className="text-xl font-bold text-stone-900">Mi perfil</h2>
                  <p className="text-xs text-stone-500">{session.user.email}</p>
                </div>
              </div>

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">Nombre en el grupo</label>
                  <input
                    type="text"
                    required
                    value={profileNameInput}
                    onChange={(e) => setProfileNameInput(e.target.value)}
                    placeholder="Tu nombre"
                    className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm focus:outline-none focus:border-rose-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    Subir foto de perfil
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setAvatarFile(e.target.files?.[0] || null)}
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs bg-[#FAF8F5]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    O enlace de foto de perfil (opcional)
                  </label>
                  <input
                    type="text"
                    value={profileAvatarUrl}
                    onChange={(e) => setProfileAvatarUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm focus:outline-none focus:border-rose-700"
                  />
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="rounded-xl bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white text-sm font-medium px-5 py-2.5"
                  >
                    {savingProfile ? 'Guardando...' : 'Guardar perfil'}
                  </button>

                  <button
                    type="button"
                    onClick={handleLogout}
                    className="rounded-xl border border-stone-300 bg-white hover:bg-stone-50 px-4 py-2 text-xs font-medium text-stone-700"
                  >
                    Cerrar sesión
                  </button>
                </div>

                {profileSavedMsg && (
                  <p className="text-xs font-semibold text-emerald-700">{profileSavedMsg}</p>
                )}
              </form>

              <AuthPasswordBox supabase={supabase} mode="change" />
            </section>
          </>
        ) : (
          <section className="bg-white border border-stone-200 rounded-3xl p-6 shadow-xs space-y-5">
            <div>
              <h2 className="text-xl font-bold text-stone-900">Control de acceso y miembros del grupo</h2>
              <p className="text-sm text-stone-500">
                Aprueba miembros, bloquea el acceso para que no entren o borra un perfil para que desaparezca pero pueda volver a pedir acceso.
              </p>
            </div>

            <div className="space-y-3">
              {members.map((m) => {
                const isSelf = m.id === session.user.id;
                return (
                  <div
                    key={m.id}
                    className="border border-stone-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3">
                      <AvatarBadge name={m.display_name || m.email} avatarUrl={m.avatar_url} size="md" />
                      <div>
                        <p className="font-semibold text-stone-900">
                          {m.display_name || m.email}{' '}
                          <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-stone-100 text-stone-700">
                            {m.role}
                          </span>
                        </p>
                        <p className="text-xs text-stone-500">{m.email}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                          m.status === 'approved'
                            ? 'bg-emerald-50 text-emerald-700'
                            : m.status === 'blocked'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {m.status}
                      </span>

                      <button
                        type="button"
                        onClick={() => updateMemberStatus(m.id, 'approved')}
                        className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium px-3 py-1.5"
                      >
                        Aprobar
                      </button>
                      <button
                        type="button"
                        onClick={() => updateMemberStatus(m.id, 'blocked')}
                        className="rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium px-3 py-1.5"
                      >
                        Bloquear
                      </button>
                      {!isSelf && (
                        <button
                          type="button"
                          onClick={() => deleteMemberProfile(m.id)}
                          className="rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-medium px-3 py-1.5"
                        >
                          Borrar
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* Menú inferior estilo app nativa */}
      <nav
        aria-label="Navegación principal"
        className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-stone-200 px-2 py-1.5"
      >
        <div className="max-w-3xl mx-auto flex items-center justify-around gap-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center py-1.5 px-2.5 rounded-2xl transition min-w-[54px] ${
                  active
                    ? 'bg-rose-50 text-rose-700 font-semibold'
                    : 'text-stone-500 hover:text-stone-900 hover:bg-stone-50'
                }`}
              >
                <span className="text-lg leading-none mb-1" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="text-[11px] leading-tight">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
