import { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';

export default function App() {
  const [activeTab, setActiveTab] = useState('itinerary');
  const [itinerary, setItinerary] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [packing, setPacking] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Estados para nuevo elemento de itinerario
  const [dayNumber, setDayNumber] = useState(1);
  const [city, setCity] = useState('');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');

  // Estados para nuevo gasto
  const [concept, setConcept] = useState('');
  const [category, setCategory] = useState('Transporte');
  const [amount, setAmount] = useState('');

  // Estados para nuevo ítem de maleta
  const [itemName, setItemName] = useState('');
  const [packCategory, setPackCategory] = useState('Ropa');

  async function loadAllData() {
    setLoading(true);
    setErrorMsg('');

    const [itinRes, expRes, packRes] = await Promise.all([
      supabase.from('itinerary').select('*').order('day_number', { ascending: true }).order('id', { ascending: true }),
      supabase.from('expenses').select('*').order('id', { ascending: false }),
      supabase.from('packing_items').select('*').order('id', { ascending: true }),
    ]);

    if (itinRes.error || expRes.error || packRes.error) {
      setErrorMsg(
        itinRes.error?.message ||
          expRes.error?.message ||
          packRes.error?.message ||
          'Error al conectar con Supabase'
      );
    } else {
      setItinerary(itinRes.data || []);
      setExpenses(expRes.data || []);
      setPacking(packRes.data || []);
    }

    setLoading(false);
  }

  useEffect(() => {
    loadAllData();
  }, []);

  async function addItineraryItem(e) {
    e.preventDefault();
    if (!city.trim() || !title.trim()) return;

    const { data, error } = await supabase
      .from('itinerary')
      .insert([{
        day_number: Number(dayNumber) || 1,
        city: city.trim(),
        title: title.trim(),
        notes: notes.trim() || null,
      }])
      .select()
      .single();

    if (error) {
      setErrorMsg(error.message);
      return;
    }

    setItinerary((prev) => [...prev, data]);
    setCity('');
    setTitle('');
    setNotes('');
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

  const totalBudget = expenses.reduce((acc, row) => acc + Number(row.amount || 0), 0);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Japoners — Planificador de Viaje</h1>
            <p className="text-sm text-slate-400">Conectado a Supabase · Itinerario, presupuesto y maleta</p>
          </div>
          <div className="text-right">
            <span className="text-xs uppercase text-slate-400 block">Presupuesto total</span>
            <span className="text-xl font-semibold text-emerald-400">{totalBudget.toFixed(2)} €</span>
          </div>
        </header>

        {errorMsg && (
          <div className="rounded-lg border border-red-500/40 bg-red-950/50 px-4 py-3 text-sm text-red-200">
            {errorMsg}
          </div>
        )}

        <nav className="flex gap-2">
          <button
            onClick={() => setActiveTab('itinerary')}
            className={`px-4 py-2 rounded-lg text-sm font-medium ${
              activeTab === 'itinerary' ? 'bg-indigo-600 text-white' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            Itinerario ({itinerary.length})
          </button>
          <button
            onClick={() => setActiveTab('expenses')}
            className={`px-4 py-2 rounded-lg text-sm font-medium ${
              activeTab === 'expenses' ? 'bg-indigo-600 text-white' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            Gastos ({expenses.length})
          </button>
          <button
            onClick={() => setActiveTab('packing')}
            className={`px-4 py-2 rounded-lg text-sm font-medium ${
              activeTab === 'packing' ? 'bg-indigo-600 text-white' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            Maleta ({packing.length})
          </button>
        </nav>

        {loading ? (
          <p className="text-slate-400 text-sm">Cargando datos desde Supabase...</p>
        ) : activeTab === 'itinerary' ? (
          <section className="space-y-4">
            <form onSubmit={addItineraryItem} className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-900 p-4 rounded-xl border border-slate-800">
              <input
                type="number"
                min="1"
                value={dayNumber}
                onChange={(e) => setDayNumber(e.target.value)}
                placeholder="Día"
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Ciudad (ej. Kioto)"
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Actividad o visita"
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-sm font-medium text-white"
              >
                Añadir
              </button>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notas opcionales (horarios, reservas...)"
                className="sm:col-span-4 rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
              />
            </form>

            <div className="space-y-2">
              {itinerary.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-4 bg-slate-900/80 border border-slate-800 rounded-xl p-4"
                >
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(item.completed)}
                      onChange={() => toggleItineraryDone(item)}
                      className="mt-1 h-4 w-4"
                    />
                    <div>
                      <div className={`font-medium ${item.completed ? 'line-through text-slate-500' : ''}`}>
                        Día {item.day_number} · {item.city} — {item.title}
                      </div>
                      {item.notes && <p className="text-xs text-slate-400 mt-1">{item.notes}</p>}
                    </div>
                  </label>
                </div>
              ))}
            </div>
          </section>
        ) : activeTab === 'expenses' ? (
          <section className="space-y-4">
            <form onSubmit={addExpense} className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-900 p-4 rounded-xl border border-slate-800">
              <input
                type="text"
                value={concept}
                onChange={(e) => setConcept(e.target.value)}
                placeholder="Concepto (ej. Hotel Shinjuku)"
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
              >
                <option value="Transporte">Transporte</option>
                <option value="Alojamiento">Alojamiento</option>
                <option value="Comida">Comida</option>
                <option value="Actividades">Actividades</option>
                <option value="General">General</option>
              </select>
              <input
                type="number"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Importe (€)"
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-sm font-medium text-white"
              >
                Añadir gasto
              </button>
            </form>

            <div className="space-y-2">
              {expenses.map((exp) => (
                <div
                  key={exp.id}
                  className="flex items-center justify-between gap-4 bg-slate-900/80 border border-slate-800 rounded-xl p-4"
                >
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(exp.paid)}
                      onChange={() => toggleExpensePaid(exp)}
                      className="h-4 w-4"
                    />
                    <div>
                      <span className={`font-medium ${exp.paid ? 'line-through text-slate-500' : ''}`}>
                        {exp.concept}
                      </span>
                      <span className="ml-2 text-xs text-slate-400">({exp.category})</span>
                    </div>
                  </label>
                  <span className="font-semibold text-slate-200">{Number(exp.amount).toFixed(2)} €</span>
                </div>
              ))}
            </div>
          </section>
        ) : (
          <section className="space-y-4">
            <form onSubmit={addPackingItem} className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-900 p-4 rounded-xl border border-slate-800">
              <input
                type="text"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="Objeto (ej. Zapatillas cómodas)"
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
              />
              <select
                value={packCategory}
                onChange={(e) => setPackCategory(e.target.value)}
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
              >
                <option value="Ropa">Ropa</option>
                <option value="Electrónica">Electrónica</option>
                <option value="Documentación">Documentación</option>
                <option value="Higiene">Higiene</option>
              </select>
              <button
                type="submit"
                className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-sm font-medium text-white"
              >
                Añadir a maleta
              </button>
            </form>

            <div className="space-y-2">
              {packing.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-4 bg-slate-900/80 border border-slate-800 rounded-xl p-4"
                >
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(item.packed)}
                      onChange={() => togglePacked(item)}
                      className="h-4 w-4"
                    />
                    <span className={item.packed ? 'line-through text-slate-500' : ''}>
                      {item.item_name}
                    </span>
                  </label>
                  <span className="text-xs text-slate-400">{item.category}</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
