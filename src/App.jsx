import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './supabaseClient';

// SUSTITUYE PONER EMAIL POR TU CORREO (MANTENIENDO LAS COMILLAS SIMPLES)
const ADMIN_EMAIL = 'noahlexmoll@gmail.com';

const JAPAN_CITY_COORDS = {
  tokio: { lat: 35.6762, lng: 139.6503, label: 'Tokio' },
  tokyo: { lat: 35.6762, lng: 139.6503, label: 'Tokio' },
  kioto: { lat: 35.0116, lng: 135.7681, label: 'Kioto' },
  kyoto: { lat: 35.0116, lng: 135.7681, label: 'Kioto' },
  osaka: { lat: 34.6937, lng: 135.5023, label: 'Osaka' },
  nara: { lat: 34.6851, lng: 135.8048, label: 'Nara' },
  hiroshima: { lat: 34.3853, lng: 132.4553, label: 'Hiroshima' },
  hakone: { lat: 35.2324, lng: 139.1069, label: 'Hakone' },
  kanazawa: { lat: 36.5613, lng: 136.6562, label: 'Kanazawa' },
  sapporo: { lat: 43.0618, lng: 141.3545, label: 'Sapporo' },
};

function guessCoords(city, lat, lng) {
  const numLat = Number(lat);
  const numLng = Number(lng);
  if (!Number.isNaN(numLat) && !Number.isNaN(numLng) && lat !== '' && lng !== '' && (numLat !== 0 || numLng !== 0)) {
    return { lat: numLat, lng: numLng };
  }
  const normalized = (city || '').trim().toLowerCase();
  for (const key of Object.keys(JAPAN_CITY_COORDS)) {
    if (normalized.includes(key)) {
      return { lat: JAPAN_CITY_COORDS[key].lat, lng: JAPAN_CITY_COORDS[key].lng };
    }
  }
  return { lat: 35.6762, lng: 139.6503 };
}

function JapanLeafletMap({ items, onPickMapCoords }) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const layerGroupRef = useRef(null);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function initLeaflet() {
      if (!document.getElementById('leaflet-css-japoners')) {
        const link = document.createElement('link');
        link.id = 'leaflet-css-japoners';
        link.rel = 'stylesheet';
        link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        document.head.appendChild(link);
      }

      if (!window.L) {
        await new Promise((resolve, reject) => {
          const existing = document.getElementById('leaflet-js-japoners');
          if (existing) {
            existing.addEventListener('load', resolve);
            existing.addEventListener('error', reject);
            return;
          }
          const script = document.createElement('script');
          script.id = 'leaflet-js-japoners';
          script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
          script.async = true;
          script.onload = resolve;
          script.onerror = reject;
          document.body.appendChild(script);
        });
      }

      if (cancelled || !mapContainerRef.current || !window.L) return;

      if (!mapInstanceRef.current) {
        const map = window.L.map(mapContainerRef.current).setView([35.6762, 139.6503], 5);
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
      mapInstanceRef.current.fitBounds(coordsList, { padding: [36, 36] });
    } else if (coordsList.length === 1) {
      mapInstanceRef.current.setView(coordsList[0], 11);
    }
  }, [items, mapReady]);

  return (
    <div className="space-y-2">
      <div
        ref={mapContainerRef}
        className="w-full h-[380px] rounded-2xl border border-stone-200 overflow-hidden z-0"
      />
      <p className="text-xs text-stone-500">
        Consejo: haz clic en cualquier punto del mapa para rellenar automáticamente la latitud y longitud de una parada.
      </p>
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

  const [activeTab, setActiveTab] = useState('itinerary');
  const [itinerary, setItinerary] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [packing, setPacking] = useState([]);
  const [loadingData, setLoadingData] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Formulario nuevo itinerario
  const [dayNumber, setDayNumber] = useState(1);
  const [timeSlot, setTimeSlot] = useState('');
  const [city, setCity] = useState('');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [latInput, setLatInput] = useState('');
  const [lngInput, setLngInput] = useState('');

  // Edición de actividad existente
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({
    day_number: 1,
    time_slot: '',
    city: '',
    title: '',
    notes: '',
    photo_url: '',
    lat: '',
    lng: '',
  });

  // Formulario nuevo gasto común
  const [concept, setConcept] = useState('');
  const [category, setCategory] = useState('Transporte');
  const [amount, setAmount] = useState('');
  const [paidBy, setPaidBy] = useState('');

  // Formulario maleta
  const [itemName, setItemName] = useState('');
  const [packCategory, setPackCategory] = useState('Ropa');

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
        role: shouldBeAdmin ? 'admin' : 'member',
        status: shouldBeAdmin ? 'approved' : 'pending',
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
      setPaidBy(inserted.display_name || inserted.email);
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
      setPaidBy((updated || existing).display_name || existing.email);
      return;
    }

    setProfile(existing);
    setPaidBy(existing.display_name || existing.email);
  }

  async function loadWorkspaceData() {
    setLoadingData(true);
    setErrorMsg('');

    const [itinRes, expRes, packRes, profRes] = await Promise.all([
      supabase.from('itinerary').select('*').order('day_number', { ascending: true }).order('id', { ascending: true }),
      supabase.from('expenses').select('*').order('id', { ascending: false }),
      supabase.from('packing_items').select('*').order('id', { ascending: true }),
      supabase.from('profiles').select('*').order('created_at', { ascending: true }),
    ]);

    if (itinRes.error || expRes.error || packRes.error) {
      setErrorMsg(itinRes.error?.message || expRes.error?.message || packRes.error?.message);
    } else {
      setItinerary(itinRes.data || []);
      setExpenses(expRes.data || []);
      setPacking(packRes.data || []);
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

    const { data: authListener } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      if (!mounted) return;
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

  async function handleLogout() {
    await supabase.auth.signOut();
    setProfile(null);
    setItinerary([]);
    setExpenses([]);
    setPacking([]);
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

    const payload = {
      day_number: Number(editForm.day_number) || 1,
      time_slot: editForm.time_slot.trim() || null,
      city: editForm.city.trim(),
      title: editForm.title.trim(),
      notes: editForm.notes.trim() || null,
      photo_url: editForm.photo_url.trim() || null,
      lat: coords.lat,
      lng: coords.lng,
    };

    const { data, error } = await supabase
      .from('itinerary')
      .update(payload)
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

  async function addExpense(e) {
    e.preventDefault();
    const numericAmount = parseFloat(amount);
    if (!concept.trim() || Number.isNaN(numericAmount)) return;

    const { data, error } = await supabase
      .from('expenses')
      .insert([{
        concept: concept.trim(),
        category,
        amount: numericAmount,
        currency: 'EUR',
        paid_by: paidBy.trim() || profile?.display_name || 'Grupo',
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

  async function addPackingItem(e) {
    e.preventDefault();
    if (!itemName.trim()) return;

    const { data, error } = await supabase
      .from('packing_items')
      .insert([{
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

  const totalBudget = useMemo(
    () => expenses.reduce((acc, row) => acc + Number(row.amount || 0), 0),
    [expenses]
  );

  const approvedCount = useMemo(() => {
    const count = members.filter((m) => m.status === 'approved' || m.role === 'admin').length;
    return Math.max(count, 1);
  }, [members]);

  const perPersonShare = totalBudget / approvedCount;

  const packedPercentage = useMemo(() => {
    if (!packing.length) return 0;
    const done = packing.filter((p) => p.packed).length;
    return Math.round((done / packing.length) * 100);
  }, [packing]);

  const completedStops = useMemo(
    () => itinerary.filter((i) => i.completed).length,
    [itinerary]
  );

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] text-stone-800 flex items-center justify-center p-6">
        <p className="text-sm tracking-wide text-stone-500">Cargando Japoners...</p>
      </div>
    );
  }

  // Pantalla de inicio de sesión / registro
  if (!session) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] text-stone-900 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-stone-200 rounded-3xl p-8 shadow-sm space-y-6">
          <div className="space-y-1">
            <span className="inline-block text-xs uppercase tracking-widest text-rose-700 font-semibold">
              Japón · Grupo Privado
            </span>
            <h1 className="text-3xl font-bold tracking-tight text-stone-900">Japoners</h1>
            <p className="text-sm text-stone-500">
              Inicia sesión con tu cuenta del grupo para ver y organizar el viaje.
            </p>
          </div>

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
                  placeholder="Ej. Álvaro"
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
                required
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:border-rose-700"
              />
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
        </div>
      </div>
    );
  }

  // Bloqueo si el usuario no está aprobado o está bloqueado por el admin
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
    <div className="min-h-screen bg-[#FAF8F5] text-stone-900">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Cabecera editorial */}
        <header className="bg-white border border-stone-200/80 rounded-3xl p-6 sm:p-8 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200/60">
                JAPONERS · RUTA
              </span>
              {isAdmin && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-stone-900 text-amber-300">
                  ADMIN
                </span>
              )}
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-stone-900">
              Diario & Planificador de Japón
            </h1>
            <p className="text-sm text-stone-500">
              Hola, <strong className="text-stone-700">{profile?.display_name || session.user.email}</strong> ·{' '}
              {approvedCount} {approvedCount === 1 ? 'miembro aprobado' : 'miembros aprobados'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="bg-[#FAF8F5] border border-stone-200/80 rounded-2xl px-4 py-3">
              <span className="text-[11px] uppercase tracking-wider text-stone-400 block">Gasto común</span>
              <span className="text-lg font-bold text-stone-900">{totalBudget.toFixed(2)} €</span>
              <span className="text-xs text-rose-700 block">~{perPersonShare.toFixed(2)} € / persona</span>
            </div>

            <div className="bg-[#FAF8F5] border border-stone-200/80 rounded-2xl px-4 py-3">
              <span className="text-[11px] uppercase tracking-wider text-stone-400 block">Paradas</span>
              <span className="text-lg font-bold text-stone-900">
                {completedStops}/{itinerary.length}
              </span>
              <span className="text-xs text-stone-500 block">completadas</span>
            </div>

            <div className="bg-[#FAF8F5] border border-stone-200/80 rounded-2xl px-4 py-3">
              <span className="text-[11px] uppercase tracking-wider text-stone-400 block">Maleta</span>
              <span className="text-lg font-bold text-emerald-700">{packedPercentage}%</span>
              <span className="text-xs text-stone-500 block">preparada</span>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="rounded-xl border border-stone-300 bg-white hover:bg-stone-50 px-3.5 py-2.5 text-xs font-medium text-stone-700"
            >
              Salir
            </button>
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

        {/* Navegación principal */}
        <nav className="flex flex-wrap gap-2">
          {[
            { id: 'itinerary', label: `Itinerario (${itinerary.length})` },
            { id: 'map', label: 'Mapa de ruta' },
            { id: 'expenses', label: `Gastos comunes (${expenses.length})` },
            { id: 'packing', label: `Maleta (${packing.length})` },
            ...(isAdmin ? [{ id: 'admin', label: `Grupo y Admin (${members.length})` }] : []),
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2.5 rounded-xl text-sm font-medium transition ${
                activeTab === tab.id
                  ? 'bg-rose-700 text-white shadow-xs'
                  : 'bg-white text-stone-700 border border-stone-200 hover:bg-stone-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {loadingData ? (
          <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center text-sm text-stone-500">
            Sincronizando datos del viaje...
          </div>
        ) : activeTab === 'itinerary' ? (
          <section className="space-y-6">
            <form
              onSubmit={addItineraryItem}
              className="bg-white border border-stone-200 rounded-3xl p-6 shadow-xs space-y-4"
            >
              <h2 className="text-lg font-bold text-stone-900">Añadir parada o actividad</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div>
                  <label className="block text-xs text-stone-500 mb-1">Día</label>
                  <input
                    type="number"
                    min="1"
                    value={dayNumber}
                    onChange={(e) => setDayNumber(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-stone-500 mb-1">Hora (opcional)</label>
                  <input
                    type="text"
                    value={timeSlot}
                    onChange={(e) => setTimeSlot(e.target.value)}
                    placeholder="09:30"
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-stone-500 mb-1">Ciudad *</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Ej. Kioto"
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="lg:col-span-2">
                  <label className="block text-xs text-stone-500 mb-1">Actividad / visita *</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ej. Fushimi Inari Taisha"
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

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
                <h2 className="text-xl font-bold text-stone-900">Mapa de ruta por Japón</h2>
                <p className="text-sm text-stone-500">
                  Visualiza tus paradas ordenadas por día y selecciona coordenadas para nuevas actividades.
                </p>
              </div>
              {latInput && lngInput && (
                <span className="text-xs bg-emerald-50 text-emerald-800 border border-emerald-200 px-3 py-1.5 rounded-full">
                  Coordenadas seleccionadas: {latInput}, {lngInput}
                </span>
              )}
            </div>

            <JapanLeafletMap
              items={itinerary}
              onPickMapCoords={(latVal, lngVal) => {
                setLatInput(latVal);
                setLngInput(lngVal);
              }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {itinerary.map((stop) => {
                const coords = guessCoords(stop.city, stop.lat, stop.lng);
                return (
                  <div
                    key={stop.id}
                    className="border border-stone-200 rounded-2xl p-3.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-xs font-semibold text-rose-700">
                        Día {stop.day_number} · {stop.city}
                      </p>
                      <p className="text-sm font-medium text-stone-900">{stop.title}</p>
                    </div>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-medium text-stone-700 underline shrink-0"
                    >
                      Maps
                    </a>
                  </div>
                );
              })}
            </div>
          </section>
        ) : activeTab === 'expenses' ? (
          <section className="space-y-6">
            <div className="bg-white border border-stone-200 rounded-3xl p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-stone-900">Gastos comunes del grupo</h2>
                  <p className="text-sm text-stone-500">
                    Total acumulado: <strong>{totalBudget.toFixed(2)} €</strong> · Estimación por persona (
                    {approvedCount}): <strong className="text-rose-700">{perPersonShare.toFixed(2)} €</strong>
                  </p>
                </div>
              </div>

              <form onSubmit={addExpense} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <input
                  type="text"
                  value={concept}
                  onChange={(e) => setConcept(e.target.value)}
                  placeholder="Concepto (ej. Shinkansen)"
                  className="lg:col-span-2 rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={paidBy}
                  onChange={(e) => setPaidBy(e.target.value)}
                  placeholder="Pagado por..."
                  className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
                >
                  <option value="Transporte">Transporte</option>
                  <option value="Alojamiento">Alojamiento</option>
                  <option value="Comida">Comida</option>
                  <option value="Actividades">Actividades</option>
                  <option value="General">General</option>
                </select>
                <div className="flex gap-2">
                  <input
                    type="number"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="€"
                    className="w-24 rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="flex-1 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-medium px-3 py-2 text-sm"
                  >
                    Añadir
                  </button>
                </div>
              </form>
            </div>

            <div className="space-y-2.5">
              {expenses.map((exp) => (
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
                        · {exp.category} · Pagó: <strong>{exp.paid_by || 'Grupo'}</strong>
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
              ))}
            </div>
          </section>
        ) : activeTab === 'packing' ? (
          <section className="space-y-6">
            <form
              onSubmit={addPackingItem}
              className="bg-white border border-stone-200 rounded-3xl p-6 shadow-xs grid grid-cols-1 sm:grid-cols-3 gap-3"
            >
              <input
                type="text"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="Objeto (ej. Adaptador de enchufe)"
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
                Añadir a la maleta
              </button>
            </form>

            <div className="space-y-2.5">
              {packing.map((item) => (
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
          </section>
        ) : (
          // Panel de administración para aprobar o bloquear miembros
          <section className="bg-white border border-stone-200 rounded-3xl p-6 shadow-xs space-y-5">
            <div>
              <h2 className="text-xl font-bold text-stone-900">Control de acceso y miembros del grupo</h2>
              <p className="text-sm text-stone-500">
                Aprueba a los miembros de tu viaje o bloquea a cualquier persona que no deba entrar.
              </p>
            </div>

            <div className="space-y-3">
              {members.map((m) => (
                <div
                  key={m.id}
                  className="border border-stone-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <p className="font-semibold text-stone-900">
                      {m.display_name || m.email}{' '}
                      <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-stone-100 text-stone-700">
                        {m.role}
                      </span>
                    </p>
                    <p className="text-xs text-stone-500">{m.email}</p>
                  </div>

                  <div className="flex items-center gap-2">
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
                      className="rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-medium px-3 py-1.5"
                    >
                      Bloquear
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
