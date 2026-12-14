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

function calculateSettlements(expenses, participants) {
  if (!participants.length || !expenses.length) {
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

  const balances = participants.map((person) => {
    const paid = paidMap[person] || 0;
    const owed = owedMap[person] || 0;
    const net = Number((paid - owed).toFixed(2));
    return { person, paid, owed, net };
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
        Haz clic en cualquier punto del mapa para seleccionar coordenadas para una nueva parada.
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
  const [resettingPassword, setResettingPassword] = useState(false);

  const [activeTab, setActiveTab] = useState('itinerary');
  const [itinerary, setItinerary] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [personalExpenses, setPersonalExpenses] = useState([]);
  const [packing, setPacking] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [checklist, setChecklist] = useState([]);
  const [checklistStatuses, setChecklistStatuses] = useState([]);
  const [loadingData, setLoadingData] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Presupuesto personal del viaje
  const [budgetInput, setBudgetInput] = useState('2500');
  const [savingBudget, setSavingBudget] = useState(false);
  const [budgetSavedMsg, setBudgetSavedMsg] = useState('');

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
  const [checkTitle, setCheckTitle] = useState('');
  const [checkNotes, setCheckNotes] = useState('');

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
    if (profile && profile.trip_budget !== undefined && profile.trip_budget !== null) {
      setBudgetInput(String(profile.trip_budget));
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

    const [itinRes, expRes, pExpRes, packRes, docsRes, chkRes, stRes, profRes] = await Promise.all([
      supabase.from('itinerary').select('*').order('day_number', { ascending: true }).order('id', { ascending: true }),
      supabase.from('expenses').select('*').order('id', { ascending: false }),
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

  async function handleLogout() {
    await supabase.auth.signOut();
    setProfile(null);
    setItinerary([]);
    setExpenses([]);
    setPersonalExpenses([]);
    setPacking([]);
    setDocuments([]);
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

  // Gastos comunes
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

    const finalSplit = splitSelected.length ? splitSelected : participantNames;
    const payerName = paidBy && participantNames.includes(paidBy) ? paidBy : participantNames[0];

    const { data, error } = await supabase
      .from('expenses')
      .insert([{
        concept: concept.trim(),
        category,
        amount: numericAmount,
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

  // Gastos individuales privados
  async function addPersonalExpense(e) {
    e.preventDefault();
    const numericAmount = parseFloat(pAmount);
    if (!pConcept.trim() || Number.isNaN(numericAmount) || !session?.user) return;

    const { data, error } = await supabase
      .from('personal_expenses')
      .insert([{
        user_id: session.user.id,
        concept: pConcept.trim(),
        category: pCategory,
        amount: numericAmount,
        currency: 'EUR',
        notes: pNotes.trim() || null,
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

  // Documentos con subida real de archivo + checklist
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

  async function deleteDocument(id) {
    const { error } = await supabase.from('trip_documents').delete().eq('id', id);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setDocuments((prev) => prev.filter((row) => row.id !== id));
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

  const settlements = useMemo(
    () => calculateSettlements(expenses, participantNames),
    [expenses, participantNames]
  );

  const myGroupShare = useMemo(() => {
    const myName = (profile?.display_name || profile?.email || '').trim();
    if (!myName) return 0;
    const found = settlements.balances.find((b) => b.person === myName);
    return found ? found.owed : 0;
  }, [settlements, profile]);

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
    return documents.filter((d) => d.is_shared || d.user_id === session.user.id);
  }, [documents, session]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] text-stone-800 flex items-center justify-center p-6">
        <p className="text-sm tracking-wide text-stone-500">Cargando Japoners...</p>
      </div>
    );
  }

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
    <div className="min-h-screen bg-[#FAF8F5] text-stone-900">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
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
              {participantNames.length} {participantNames.length === 1 ? 'miembro' : 'miembros'} en el grupo
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="bg-[#FAF8F5] border border-stone-200/80 rounded-2xl px-4 py-3">
              <span className="text-[11px] uppercase tracking-wider text-stone-400 block">Gasto común</span>
              <span className="text-lg font-bold text-stone-900">{totalCommonBudget.toFixed(2)} €</span>
              <span className="text-xs text-stone-500 block">grupo</span>
            </div>

            <div className="bg-[#FAF8F5] border border-stone-200/80 rounded-2xl px-4 py-3">
              <span className="text-[11px] uppercase tracking-wider text-stone-400 block">Me queda</span>
              <span className={`text-lg font-bold ${myRemainingBudget < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                {myRemainingBudget.toFixed(2)} €
              </span>
              <span className="text-xs text-stone-500 block">de {myTripBudget.toFixed(0)} €</span>
            </div>

            <div className="bg-[#FAF8F5] border border-stone-200/80 rounded-2xl px-4 py-3">
              <span className="text-[11px] uppercase tracking-wider text-stone-400 block">Paradas</span>
              <span className="text-lg font-bold text-stone-900">
                {completedStops}/{itinerary.length}
              </span>
              <span className="text-xs text-stone-500 block">completadas</span>
            </div>

            <div className="bg-[#FAF8F5] border border-stone-200/80 rounded-2xl px-4 py-3">
              <span className="text-[11px] uppercase tracking-wider text-stone-400 block">Mi maleta</span>
              <span className="text-lg font-bold text-emerald-700">{packedPercentage}%</span>
              <span className="text-xs text-stone-500 block">individual</span>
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

        <nav className="flex flex-wrap gap-2">
          {[
            { id: 'itinerary', label: `Itinerario (${itinerary.length}) · Grupo` },
            { id: 'map', label: 'Mapa · Grupo' },
            { id: 'expenses', label: `Gastos comunes (${expenses.length}) · Grupo` },
            { id: 'personal', label: `Mis gastos (${personalExpenses.length}) · Privado` },
            { id: 'packing', label: `Mi maleta (${packing.length}) · Privado` },
            { id: 'docs', label: `Documentos y checklist (${visibleDocuments.length})` },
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
              <h2 className="text-lg font-bold text-stone-900">Añadir parada o actividad (común al grupo)</h2>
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
                <h2 className="text-xl font-bold text-stone-900">Mapa de ruta por Japón (común al grupo)</h2>
                <p className="text-sm text-stone-500">
                  Visualiza las paradas compartidas del viaje y haz clic para elegir coordenadas.
                </p>
              </div>
              {latInput && lngInput && (
                <span className="text-xs bg-emerald-50 text-emerald-800 border border-emerald-200 px-3 py-1.5 rounded-full">
                  Coordenadas: {latInput}, {lngInput}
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
          </section>
        ) : activeTab === 'expenses' ? (
          <section className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-stone-200 rounded-3xl p-6 shadow-xs space-y-3">
                <h3 className="text-base font-bold text-stone-900">Quién ha pagado y balance de cada uno</h3>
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

              <div className="bg-white border border-stone-200 rounded-3xl p-6 shadow-xs space-y-3">
                <h3 className="text-base font-bold text-stone-900">Quién tiene que darle qué a quién</h3>
                {settlements.transfers.length === 0 ? (
                  <p className="text-sm text-stone-500">
                    Añade gastos comunes indicando quién pagó para calcular las cuentas pendientes.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {settlements.transfers.map((t, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between text-sm bg-rose-50/70 border border-rose-200/70 rounded-2xl px-4 py-3"
                      >
                        <span className="text-stone-800">
                          <strong>{t.from}</strong> tiene que darle a <strong>{t.to}</strong>
                        </span>
                        <span className="font-bold text-rose-800">{t.amount.toFixed(2)} €</span>
                      </div>
                    ))}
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
                    placeholder="Importe €"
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
                    Suma tus compras individuales y tu parte de los gastos grupales frente al presupuesto que te hayas marcado.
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
                  placeholder="Ej. Figura anime, café, capricho..."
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
                Añadir a mi maleta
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
                  placeholder="Ej. Pasaporte en vigor (+6 meses), Seguro viaje, eSIM..."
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
                    placeholder="Título (ej. Billete avión ida, Hotel Kioto)"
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
                {visibleDocuments.map((doc) => (
                  <div
                    key={doc.id}
                    className="border border-stone-200 rounded-2xl p-4 space-y-1.5"
                  >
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

                      {doc.user_id === session.user.id && (
                        <button
                          type="button"
                          onClick={() => deleteDocument(doc.id)}
                          className="text-xs text-rose-600 hover:underline"
                        >
                          Borrar
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        ) : (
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
